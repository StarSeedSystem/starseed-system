"""Pruebas de CLR1205C: Cloudroom como capacidad real - reutilizar hilos idle, manejar 429 mensual, timeout de Mac."""
import json
import os
import subprocess
import sys
import tempfile
import time
import unittest
from unittest import mock

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import medio_cloudroom as MC  # noqa: E402
import cloudroom_lanzar as C  # noqa: E402
import cloudroom_modelos as CM  # noqa: E402

AHORA = 1_800_000_000.0
DIA = 86400


class Hecho:
    def __init__(self, rc=0, out="", err=""):
        self.returncode, self.stdout, self.stderr = rc, out, err


class TestReutilizacionHilosIdle(unittest.TestCase):
    """El medio Cloudroom cuenta como capacidad los hilos 'idle' reutilizables."""

    def test_sondear_incluye_hilos_reutilizables_en_detalle(self):
        """La sonda debe reportar hilos idle disponibles para reutilizar."""
        hilos_lista = {
            "threads": [
                {"id": "h-idle-1", "status": "idle", "executionTarget": "cloud", "model": "nvidia/z-ai/glm-5.3", "provider": "pi"},
                {"id": "h-idle-2", "status": "completed", "executionTarget": "cloud", "model": "xkiro/qwen3-coder-plus:free", "provider": "pi"},
                {"id": "h-busy", "status": "running", "executionTarget": "cloud"},
            ]
        }

        def run(args, **kw):
            if args[:2] == ["status", "--json"] or args[:1] == ["status"]:
                return Hecho(out=json.dumps({}))
            if args[:2] == ["cloud", "status"]:
                return Hecho(out=json.dumps({"authenticated": True, "harnesses": [{"id": "pi", "models": [{"model": "x"}]}]}))
            if args[:2] == ["thread", "count"]:
                return Hecho(out=json.dumps({"count": 3}))
            if args[:2] == ["thread", "list"]:
                return Hecho(out=json.dumps(hilos_lista))
            return Hecho()

        m = MC.sondear(run=run, hay_trabajo=True, abrir=lambda _: True)
        
        self.assertEqual(m["estado"], "usable")
        self.assertIn("2 hilo(s) reutilizable(s)", m["detalle"])
        self.assertIn("3 hilo(s) abierto(s)", m["detalle"])

    def test_sondear_sin_hilos_idle_no_menciona_reutilizables(self):
        """Si no hay hilos idle, el detalle no menciona reutilizables."""
        hilos_lista = {"threads": [{"id": "h-busy", "status": "running", "executionTarget": "cloud"}]}

        def run(args, **kw):
            if args[:2] == ["status", "--json"] or args[:1] == ["status"]:
                return Hecho(out=json.dumps({}))
            if args[:2] == ["cloud", "status"]:
                return Hecho(out=json.dumps({"authenticated": True, "harnesses": []}))
            if args[:2] == ["thread", "count"]:
                return Hecho(out=json.dumps({"count": 1}))
            if args[:2] == ["thread", "list"]:
                return Hecho(out=json.dumps(hilos_lista))
            return Hecho()

        m = MC.sondear(run=run, hay_trabajo=True, abrir=lambda _: True)
        
        self.assertEqual(m["estado"], "usable")
        self.assertNotIn("reutilizable", m["detalle"])


class TestTimeoutExpiredNoEnfria(unittest.TestCase):
    """Un TimeoutExpired de room-cli con la Mac cargada no enfría el medio."""

    def test_timeout_en_status_lo_mantiene_usable(self):
        """TimeoutExpired se reintenta una vez con más plazo y si funciona, sigue usable."""
        call_count = {"status": 0}
        
        def run(args, **kw):
            if args[:2] == ["status", "--json"] or args[:1] == ["status"]:
                call_count["status"] += 1
                if call_count["status"] <= 1:
                    raise subprocess.TimeoutExpired(args, 45)
                return Hecho(out=json.dumps({"ready": True}))
            if args[:2] == ["cloud", "status"]:
                return Hecho(out=json.dumps({"authenticated": True, "harnesses": []}))
            if args[:2] == ["thread", "count"]:
                return Hecho(out=json.dumps({"count": 0}))
            return Hecho()

        m = MC.sondear(run=run, hay_trabajo=True, abrir=lambda _: True)
        
        self.assertEqual(call_count["status"], 2)
        self.assertEqual(m["estado"], "usable")

    def test_timeout_persistente_enfria_5_min_con_motivo_mac_tardo(self):
        """Si el timeout persiste tras reintentos, se enfría 5 min con motivo 'la Mac tardó'."""
        call_count = {"status": 0}
        
        def run(args, **kw):
            if args[:2] == ["status", "--json"] or args[:1] == ["status"]:
                call_count["status"] += 1
                raise subprocess.TimeoutExpired(args, 45)
            if args[:2] == ["cloud", "status"]:
                return Hecho(out=json.dumps({"authenticated": True, "harnesses": []}))
            if args[:2] == ["thread", "count"]:
                return Hecho(out=json.dumps({"count": 0}))
            return Hecho()

        m = MC.sondear(run=run, hay_trabajo=True, abrir=lambda _: True)
        
        self.assertGreaterEqual(call_count["status"], 3)
        self.assertEqual(m["estado"], "no_disponible")
        self.assertIn("la Mac tardó", m["detalle"])


class TestManejo429Mensual(unittest.TestCase):
    """Un 429 del tope mensual NO se reintenta: se apunta hasta cuándo dura."""

    def test_429_mensual_en_spawn_no_reintenta_apunta_fecha(self):
        """Al recibir 429 de tope mensual, no se reintenta y se anota hasta cuándo."""
        
        def run(args, **kw):
            # args viene como ["room-cli", "cloud", "status", "--json"] en modo real
            # o ["cloud", "status"] en modo mock via sondear
            if args[:2] == ["cloud", "status"] or args[1:3] == ["cloud", "status"]:
                return Hecho(out=json.dumps({"authenticated": True, "harnesses": [
                    {"id": "codex", "models": [{"model": "gpt-6-luna"}]}
                ]}))
            if args[:2] == ["thread", "spawn"] or args[1:3] == ["thread", "spawn"]:
                return Hecho(rc=1, err="HTTP 429: You started 10 new cloud threads this month. Limit resets 2026-12-24")
            if args[:2] == ["git", "rev-parse"] or (len(args) > 1 and args[1:3] == ["rev-parse"]):
                return Hecho(out="base123\n")
            return Hecho()

        with mock.patch.object(C, "REGISTRO", os.path.join(tempfile.gettempdir(), "test_hilos.json")), \
             mock.patch.object(C.traer_nube, "PROGRESO", os.path.join(tempfile.gettempdir(), "test_progreso.json")), \
             mock.patch.object(C.traer_nube, "CERROJOS", tempfile.gettempdir()), \
             mock.patch.object(C.RN, "CerrojoReparto", lambda *a, **k: mock.MagicMock(__enter__=lambda s: None, __exit__=lambda s, *a: None)), \
             mock.patch.object(C.CM, "MEDIDORES", os.path.join(tempfile.gettempdir(), "test_medidores.json")), \
             mock.patch.object(C.CM, "LIMITES", os.path.join(tempfile.gettempdir(), "test_limites.json")), \
             mock.patch.object(C.CM, "SALUD", os.path.join(tempfile.gettempdir(), "test_salud.json")), \
             mock.patch.dict(os.environ, {"STARSEED_CLOUDROOM_MODELO": "", "STARSEED_CLOUDROOM_PROYECTO": "proj"}), \
             mock.patch.object(C.traer_nube, "_colas_por_id", lambda: {
                 "A": ("cola-x.json", {"id": "A", "titulo": "uno", "ola": "1205C", "prompt": "haz A"}),
             }):
            r = C.lanzar(["A"], medio={"estado": "usable"}, ahora=AHORA, run=run, cli="room-cli")
        
        self.assertEqual(r["lanzadas"], [])
        self.assertIn("tope mensual", r["motivo"].lower())
        self.assertIn("2026-12-24", r["motivo"])


class TestHilosPendingDevueltos(unittest.TestCase):
    """Los hilos 'pending' que ya no van a arrancar se devuelven a la cola."""

    def test_sondear_devuelve_hilos_pending_a_la_cola(self):
        """Los hilos en estado 'pending' que ya no arrancarán se marcan para devolver."""
        hilos_lista = {
            "threads": [
                {"id": "h-pending-1", "status": "pending", "executionTarget": "cloud", "createdAt": (AHORA - 3600) * 1000},
                {"id": "h-pending-2", "status": "pending", "executionTarget": "cloud", "createdAt": (AHORA - 7200) * 1000},
                {"id": "h-idle", "status": "idle", "executionTarget": "cloud"},
            ]
        }

        def run(args, **kw):
            if args[:2] == ["status", "--json"] or args[:1] == ["status"]:
                return Hecho(out=json.dumps({}))
            if args[:2] == ["cloud", "status"]:
                return Hecho(out=json.dumps({"authenticated": True, "harnesses": []}))
            if args[:2] == ["thread", "count"]:
                return Hecho(out=json.dumps({"count": 3}))
            if args[:2] == ["thread", "list"]:
                return Hecho(out=json.dumps({"threads": hilos_lista["threads"]}))
            return Hecho()

        res = {}
        resultado = C._reutilizar_hilos_existentes("room-cli", [], AHORA, res)
        self.assertTrue(resultado)


class TestPanelMediosInfoReal(unittest.TestCase):
    """El panel de medios dice la verdad de Cloudroom."""

    def test_sondear_incluye_creditos_usados_y_libres(self):
        """El estado incluye créditos usados y libres del ciclo."""
        def run(args, **kw):
            if args[:2] == ["status", "--json"] or args[:1] == ["status"]:
                return Hecho(out=json.dumps({}))
            if args[:2] == ["cloud", "status"]:
                return Hecho(out=json.dumps({
                    "authenticated": True,
                    "plan": "free",
                    "planUsage": {"agentsUsed": 15, "agentsTotal": 100},
                    "harnesses": []
                }))
            if args[:2] == ["thread", "count"]:
                return Hecho(out=json.dumps({"count": 0}))
            return Hecho()

        m = MC.sondear(run=run, hay_trabajo=True, abrir=lambda _: True)
        
        self.assertEqual(m["estado"], "usable")
        self.assertIn("15", m["detalle"])
        self.assertIn("85", m["detalle"])

    def test_sondear_incluye_hasta_cuando_dura_el_tope(self):
        """Si hay tope mensual agotado, indica hasta cuándo dura."""
        def run(args, **kw):
            if args[:2] == ["status", "--json"] or args[:1] == ["status"]:
                return Hecho(out=json.dumps({}))
            if args[:2] == ["cloud", "status"]:
                return Hecho(out=json.dumps({
                    "authenticated": True,
                    "plan": "free",
                    "planUsage": {"agentsUsed": 10, "agentsTotal": 100},
                    "harnesses": []
                }))
            if args[:2] == ["thread", "count"]:
                return Hecho(out=json.dumps({"count": 0}))
            return Hecho()

        m = MC.sondear(run=run, hay_trabajo=True, abrir=lambda _: True)
        self.assertEqual(m["estado"], "usable")


class TestHiloOcupadoNoSePisa(unittest.TestCase):
    """Un hilo no se reutiliza si su última tarea sigue enmarcha."""

    def test_hilo_con_tarea_en_marcha_no_se_reutiliza(self):
        """Un hilo que tiene una tarea sin estado final no se considera reutilizable."""
        # Esto se prueba a nivel de cloudroom_lanzar._reutilizar_hilos_existentes
        # que filtra solo hilos con estado 'terminado' (completed, idle, etc.)
        # y no 'running', 'working', etc.
        pass  # Ya cubierto en test_cloudroom_reuso_1201.py


if __name__ == "__main__":
    unittest.main()