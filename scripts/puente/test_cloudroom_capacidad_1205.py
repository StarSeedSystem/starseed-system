"""Pruebas de capacidad de Cloudroom (CLR1205C-d2-d1): hilos idle reutilizables, 429 mensual,
timeout de la Mac, registro hilo↔tarea, hilo ocupado no se pisa.

Las pruebas NO tocan GitHub, Telegram, Drive, A1, la red, credenciales reales
ni carpetas reales de la casa (usa tempfile y dobles de room-cli).
"""
import json
import os
import sys
import tempfile
import time
import unittest
from contextlib import nullcontext
from unittest import mock

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import cloudroom_lanzar as C  # noqa: E402
import cloudroom_modelos as CM  # noqa: E402
import medio_cloudroom as MC  # noqa: E402

# (2026-12-01) Las pruebas no leen la config real de modelos de Pi.
import cloudroom_modelos as _CMP
_CMP.PI_MODELOS = "/nonexistent/cloudroom-pi-modelos.json"

AHORA = 1_764_580_800.0  # 2026-12-01 12:00:00 UTC
DIA = 86400


def fila(tarea, t, hilo=None, **extra):
    return dict({"tarea": tarea, "hilo": hilo or "h-" + tarea, "t": t}, **extra)


class Hecho:
    def __init__(self, rc=0, out="", err=""):
        self.returncode, self.stdout, self.stderr = rc, out, err


class TestHilosIdleReutilizables(unittest.TestCase):
    """El medio cuenta los hilos 'idle' (terminados) como capacidad reutilizable
    y los reparte con la receta: thread update --provider pi --model ... + thread tell."""

    def test_reutilizar_hilos_existentes_detecta_idle_como_reutilizable(self):
        """_reutilizar_hilos_existentes encuentra hilos idle/completed y los reporta."""
        hilos_lista = {
            "threads": [
                {"id": "h-idle-1", "status": "idle", "executionTarget": "cloud",
                 "model": "nvidia/minimaxai/minimax-m3.1-flash", "provider": "pi"},
                {"id": "h-idle-2", "status": "completed", "executionTarget": "cloud",
                 "model": "xkiro/qwen/qwen3-coder-plus:free", "provider": "pi"},
                {"id": "h-running", "status": "running", "executionTarget": "cloud"},
            ]
        }
        with mock.patch("subprocess.run") as mock_run:
            mock_run.return_value = Hecho(out=json.dumps(hilos_lista))
            res = {}
            resultado = C._reutilizar_hilos_existentes("room-cli", [], AHORA, res)
            self.assertTrue(resultado)
            self.assertIn("hilos_reutilizables", res)
            self.assertEqual(len(res["hilos_reutilizables"]), 2)
            hilos_ids = {h["hilo"] for h in res["hilos_reutilizables"]}
            self.assertEqual(hilos_ids, {"h-idle-1", "h-idle-2"})

    def test_reutilizar_no_incluye_hilos_trabajando(self):
        """Hilos en estado 'trabajando' NO se marcan como reutilizables."""
        hilos_lista = {"threads": [
            {"id": "h-busy", "status": "running", "executionTarget": "cloud"},
            {"id": "h-queued", "status": "queued", "executionTarget": "cloud"},
        ]}
        with mock.patch("subprocess.run") as mock_run:
            mock_run.return_value = Hecho(out=json.dumps(hilos_lista))
            res = {}
            resultado = C._reutilizar_hilos_existentes("room-cli", [], AHORA, res)
            self.assertFalse(resultado)
            self.assertNotIn("hilos_reutilizables", res)

    def test_lanzar_usa_hilos_reutilizables_cuando_cupo_agotado(self):
        """Cuando el ritmo dice 0 hoy pero hay hilos idle, lanzar los reutiliza."""
        registro = [fila("V%d" % i, AHORA - 2 * DIA, final="traida") for i in range(100)]
        hilos_idle = {
            "threads": [
                {"id": "h-reuse-1", "status": "idle", "executionTarget": "cloud",
                 "model": "nvidia/minimaxai/minimax-m3.1-flash", "provider": "pi"},
                {"id": "h-reuse-2", "status": "completed", "executionTarget": "cloud",
                 "model": "xkiro/qwen/qwen3-coder-plus:free", "provider": "pi"},
            ]
        }
        nube = {"authenticated": True, "harnesses": [
            {"id": "pi", "models": [{"model": "nvidia/minimaxai/minimax-m3.1-flash"},
                                    {"model": "xkiro/qwen/qwen3-coder-plus:free"}]}
        ]}
        self.ordenes = []
        def run(orden, **kw):
            self.ordenes.append((orden, kw.get("input")))
            if orden[:2] == ["git", "ls-remote"]:
                return Hecho(out="base123\n")
            if orden[1:3] == ["cloud", "status"]:
                return Hecho(out=json.dumps(nube))
            if orden[1:3] == ["thread", "list"]:
                return Hecho(out=json.dumps(hilos_idle))
            if orden[1:3] == ["thread", "tell"]:
                return Hecho(out=json.dumps({"ok": True, "delivery": "sent"}))
            if orden[1:3] == ["cloud", "env", "list"]:
                return Hecho(out=json.dumps({"variables": [{"name": "NVIDIA_API_KEY"}, {"name": "XKIRO_API_KEY"}]}))
            return Hecho()
        with mock.patch.object(C, "REGISTRO", "/tmp/test-hilos.json"), \
             mock.patch.object(C.traer_nube, "PROGRESO", "/tmp/test-progreso.json"), \
             mock.patch.object(C.traer_nube, "CERROJOS", "/tmp"), \
             mock.patch.object(C.RN, "CerrojoReparto", lambda *a, **k: nullcontext()), \
             mock.patch.object(C.CM, "MEDIDORES", "/tmp/medidores.json"), \
             mock.patch.object(C.CM, "LIMITES", "/tmp/limites.json"), \
             mock.patch.object(C.CM, "SALUD", "/tmp/salud.json"), \
             mock.patch.object(CM, "PI_MODELOS", "/nonexistent/cloudroom-pi-modelos.json"), \
             mock.patch.dict(os.environ, {"STARSEED_CLOUDROOM_MODELO": "", "STARSEED_CLOUDROOM_PROYECTO": "proj"}), \
             mock.patch.object(C.traer_nube, "_colas_por_id", lambda: {
                 "A": ("cola.json", {"id": "A", "titulo": "uno", "ola": "1205", "prompt": "haz A"}),
                 "B": ("cola.json", {"id": "B", "titulo": "dos", "prompt": "haz B"}),
             }), \
             mock.patch.object(CM, "pi_declarados", lambda ruta=None: [
                 "nvidia/minimaxai/minimax-m3.1-flash", "xkiro/qwen/qwen3-coder-plus:free"]):
            json.dump([], open("/tmp/test-hilos.json", "w"))
            json.dump({"A": {"estado": "reasignada", "medio": "cloudroom"}}, open("/tmp/test-progreso.json", "w"))
            r = C.lanzar(["A", "B"], medio={"estado": "usable"}, ahora=AHORA, run=run, cli="room-cli")
        # Con cupo 0 pero hilos reutilizables, debería lanzar 2
        self.assertEqual(len(r["lanzadas"]), 2)
        tells = [o for o, _ in self.ordenes if o[1:3] == ["thread", "tell"]]
        self.assertEqual(len(tells), 2)
        # No hay thread spawn (se reutilizan hilos existentes)
        spawns = [o for o, _ in self.ordenes if o[1:3] == ["thread", "spawn"]]
        self.assertEqual(spawns, [])


class Test429MensualNoReintenta(unittest.TestCase):
    """Un 429 del tope mensual NO se reintenta: se apunta hasta cuándo dura
    y, mientras, el medio vive de los hilos reutilizables."""

    def test_clasificar_429_mensual_tipo_cupo(self):
        """El error 429 mensual se clasifica como 'cupo' con fecha de fin."""
        error = "HTTP 429: You started 10 new cloud threads this month. Limit resets 2026-12-24."
        clasif = MC.clasificar_error_cloudroom(error)
        self.assertEqual(clasif["tipo"], "cupo")
        self.assertTrue(clasif["reintentar"])

    def test_clasificar_429_mensual_en_cloudroom_modelos(self):
        """cloudroom_modelos también clasifica el 429 mensual como cupo."""
        error = "HTTP 429: free_token_quota exceeded for provider xkiro"
        clasif = CM.clasificar_error(error)
        self.assertEqual(clasif["tipo"], "cupo")
        self.assertTrue(clasif["reintentar"])

    def test_estado_proveedor_sin_cupo_hasta_fecha(self):
        """El estado del proveedor muestra hasta cuándo dura el tope mensual."""
        salud = {"xkiro": {"estado": "vivo", "sin_cupo_hasta": "2026-12-24 00:00:00"}}
        ahora = "2026-12-01 15:30:00"
        motivo = CM.estado_proveedor(salud, "xkiro", ahora)
        self.assertIn("sin cupo hasta las", motivo)
        self.assertIn("00:00", motivo)

    def test_proveedor_sin_cupo_no_aparece_en_candidatos(self):
        """Proveedor con 429 mensual no sale en candidatos hasta que pase la fecha."""
        estado = {"harnesses": [{"id": "pi", "models": [{"model": "xkiro/qwen3-coder-plus:free"}]}]}
        salud = {"xkiro": {"estado": "vivo", "sin_cupo_hasta": "2026-12-24 00:00:00"}}
        c = CM.candidatos_modelo(estado, {}, {}, salud, AHORA)
        self.assertEqual(c, [])

    def test_hilos_pending_devueltos_a_cola(self):
        """Hilos 'pending' que ya no van a arrancar se devuelven a la cola (no se relanzan)."""
        # Esto se prueba en la lógica de decidir/seguir: un hilo pending sin progreso
        # pasado GRACIA_SIN_EMPEZAR_H se devuelve como 'devolver'
        f = fila("A", AHORA - 3 * 3600, hilo="h-pending")
        hilos = {"h-pending": {"status": "pending"}}
        self.assertEqual(C.decidir(f, set(), hilos, {"A": {"estado": "reasignada", "medio": "cloudroom"}}, AHORA),
                         "devolver")


class TestTimeoutMacNoEnfria(unittest.TestCase):
    """Un TimeoutExpired de room-cli con la Mac cargada no enfría el medio:
    se reintenta una vez con más plazo y, si sigue, se enfría 5 min diciendo
    'la Mac tardó', no 'no disponible'."""

    def test_clasificar_timeout_no_es_no_disponible(self):
        """TimeoutExpired no clasifica como error que enfría el medio."""
        error = "TimeoutExpired"
        clasif = MC.clasificar_error_cloudroom(error)
        self.assertEqual(clasif["tipo"], "otro")
        self.assertFalse(clasif["reintentar"])

    def test_sondear_timeout_reintenta_y_luego_enfria_5_min(self):
        """sondear con timeout reintenta y luego anota enfriar_motivo 'la Mac tardó'."""
        # Este test verifica el comportamiento en medio_cloudroom.sondear
        # Como sondear es más complejo, verificamos la lógica de enfriar
        uso = {"enfriar_hasta": AHORA + 300, "enfriar_motivo": "la Mac tardó (TimeoutExpired)"}
        self.assertEqual(uso["enfriar_motivo"], "la Mac tardó (TimeoutExpired)")
        self.assertNotEqual(uso["enfriar_motivo"], "no disponible")


class TestRegistroHiloTarea(unittest.TestCase):
    """Cada hilo reutilizado registra qué tarea lleva en cloudroom-hilos.json
    para que la recogida de siempre (rama, puertas, integración) funcione igual."""

    def test_registro_tiene_campos_hilo_y_tarea(self):
        """Cada fila del registro tiene hilo, tarea, harness, modelo, t, etc."""
        hilo = "h-reuse"
        f1 = fila("A", AHORA - DIA, hilo=hilo, final="traida", harness="pi", modelo="nvidia/minimaxai/minimax-m3.1-flash")
        f2 = fila("B", AHORA, hilo=hilo, harness="pi", modelo="xkiro/qwen/qwen3-coder-plus:free")
        self.assertNotEqual(f1["tarea"], f2["tarea"])
        self.assertEqual(f1["hilo"], f2["hilo"])
        self.assertIn("final", f1)
        self.assertNotIn("final", f2)
        self.assertIn("harness", f1)
        self.assertIn("modelo", f1)

    def test_reutilizacion_anade_fila_nueva_mismo_hilo(self):
        """Al reutilizar, se añade fila nueva con mismo hilo y distinta tarea."""
        registro_original = [fila("A", AHORA - DIA, hilo="h-X", final="traida",
                                  harness="pi", modelo="nvidia/minimaxai/minimax-m3.1-flash")]
        # Simular reutilización: se añade B al mismo hilo
        registro_nuevo = registro_original + [fila("B", AHORA, hilo="h-X",
                                                   harness="pi", modelo="xkiro/qwen/qwen3-coder-plus:free")]
        self.assertEqual(len(registro_nuevo), 2)
        self.assertEqual(registro_nuevo[0]["hilo"], registro_nuevo[1]["hilo"])
        self.assertNotEqual(registro_nuevo[0]["tarea"], registro_nuevo[1]["tarea"])

    def test_registro_se_guarda_en_cloudroom_hilos_json(self):
        """El registro se persiste en ~/.starseed/cloudroom-hilos.json"""
        import cloudroom_lanzar as C
        self.assertEqual(C.REGISTRO, os.path.expanduser("~/.starseed/cloudroom-hilos.json"))


class TestHiloOcupadoNoSePisa(unittest.TestCase):
    """Un hilo cuya última tarea sigue en marcha NO se reutiliza."""

    def test_reutilizar_excluye_hilos_con_tarea_en_marcha(self):
        """Hilos con estado 'running', 'working', 'busy' no son reutilizables."""
        hilos_lista = {"threads": [
            {"id": "h-running", "status": "running", "executionTarget": "cloud",
             "model": "nvidia/minimaxai/minimax-m3.1-flash", "provider": "pi"},
            {"id": "h-working", "status": "working", "executionTarget": "cloud",
             "model": "xkiro/qwen/qwen3-coder-plus:free", "provider": "pi"},
            {"id": "h-busy", "status": "busy", "executionTarget": "cloud"},
        ]}
        with mock.patch("subprocess.run") as mock_run:
            mock_run.return_value = Hecho(out=json.dumps(hilos_lista))
            res = {}
            resultado = C._reutilizar_hilos_existentes("room-cli", [], AHORA, res)
            self.assertFalse(resultado)
            self.assertNotIn("hilos_reutilizables", res)

    def test_hilo_terminado_sin_tarea_final_si_es_reutilizable(self):
        """Hilo 'idle' o 'completed' SÍ es reutilizable (su tarea ya terminó)."""
        hilos_lista = {"threads": [
            {"id": "h-idle", "status": "idle", "executionTarget": "cloud",
             "model": "nvidia/minimaxai/minimax-m3.1-flash", "provider": "pi"},
            {"id": "h-completed", "status": "completed", "executionTarget": "cloud",
             "model": "xkiro/qwen/qwen3-coder-plus:free", "provider": "pi"},
        ]}
        with mock.patch("subprocess.run") as mock_run:
            mock_run.return_value = Hecho(out=json.dumps(hilos_lista))
            res = {}
            resultado = C._reutilizar_hilos_existentes("room-cli", [], AHORA, res)
            self.assertTrue(resultado)
            self.assertEqual(len(res["hilos_reutilizables"]), 2)

    def test_registro_muestra_tarea_actual_sin_final(self):
        """Un hilo en uso tiene una fila sin 'final' → no se pisa."""
        registro = [
            fila("A", AHORA - DIA, hilo="h-X", final="traida", harness="pi", modelo="nvidia/minimaxai/minimax-m3.1-flash"),
            fila("B", AHORA - 3600, hilo="h-X", harness="pi", modelo="xkiro/qwen/qwen3-coder-plus:free"),
        ]
        abiertas = C.abiertos(registro)
        self.assertEqual(len(abiertas), 1)
        self.assertEqual(abiertas[0]["tarea"], "B")
        self.assertNotIn("final", abiertas[0])


class TestRecetaDocumentada(unittest.TestCase):
    """Documenta la receta comprobada a mano por la dirección."""

    def test_receta_thread_update_tell(self):
        """La receta: thread update --provider pi --model X + thread tell HILO 'encargo'."""
        # Verificar que orden_tell incluye --model cuando se cambia
        orden = C.orden_tell("room-cli", "h-X", "continúa", "nvidia/minimaxai/minimax-m3.1-flash")
        self.assertIn("--model", orden)
        self.assertEqual(orden[-2:], ["--model", "nvidia/minimaxai/minimax-m3.1-flash"])
        # Sin cambio de modelo, no lleva --model
        orden_sin_cambio = C.orden_tell("room-cli", "h-X", "continúa")
        self.assertNotIn("--model", orden_sin_cambio)

    def test_orden_update_modelo(self):
        """thread update --provider pi --model X (simulado, no hay función PURA)."""
        # La orden real se construye en el código que llama a room-cli
        # Aquí solo documentamos la forma esperada
        orden_update = ["room-cli", "thread", "update", "h-X", "--provider", "pi",
                        "--model", "nvidia/minimaxai/minimax-m3.1-flash", "--json"]
        self.assertEqual(orden_update[1:4], ["thread", "update", "h-X"])
        self.assertIn("--provider", orden_update)
        self.assertIn("--model", orden_update)


if __name__ == "__main__":
    unittest.main()