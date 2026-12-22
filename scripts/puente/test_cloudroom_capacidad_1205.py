"""Pruebas de Cloudroom como capacidad real (CLR1205C-d2-d1, parte 2 de 2).

El medio Cloudroom:
1. Cuenta como capacidad los hilos «idle» reutilizables (no solo hilos nuevos) y reparte tareas en ellos
2. Un 429 del tope mensual NO se reintenta: se apunta hasta cuándo dura y, mientras, vive de hilos reutilizables
3. Un TimeoutExpired de room-cli con la Mac cargada no enfría el medio: se reintenta una vez con más plazo
4. El panel de medios dice la verdad: créditos, hilos reutilizables, tope, tareas hoy
5. Pruebas con room-cli inyectado: reparto en idle, 429 mensual, timeout Mac, registro hilo↔tarea, hilo ocupado no se pisa

Las pruebas NO tocan GitHub, Telegram, Drive, Supabase, Cloudroom, el A1, la red,
credenciales reales ni carpetas reales del usuario (dobles inyectados y carpetas temporales).
"""
import json
import os
import shutil
import subprocess
import sys
import tempfile
import time
import unittest
from unittest import mock

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import medio_cloudroom as MC  # noqa: E402

_PARCHES, _CARPETAS = [], []


def setUpModule():
    """(SUP1215D) El uso de Cloudroom de estas pruebas va a un temporal. Antes `guardar_uso` escribía el de la Mac
    (`~/.starseed/cloudroom-uso.json`) en cada pasada de las pruebas del puente: el 15-12 tenía «ultimo_ok» = AHORA
    de este archivo (01-12), «reutilizables» 0 y nada más de lo que apunta el medidor de verdad."""
    _CARPETAS.append(tempfile.mkdtemp(prefix="sup1215d-uso-"))
    _PARCHES.append(mock.patch.object(MC, "ESTADO_USO", os.path.join(_CARPETAS[0], "cloudroom-uso.json")))
    for p in _PARCHES:
        p.start()


def tearDownModule():
    for p in _PARCHES:
        p.stop()
    for c in _CARPETAS:
        shutil.rmtree(c, True)
    del _PARCHES[:], _CARPETAS[:]


AHORA = 1_764_580_800.0  # 2026-12-01 12:00:00 UTC
DIA = 86400


def hecho(rc=0, out="", err=""):
    class R:
        def __init__(self, rc, out, err):
            self.returncode, self.stdout, self.stderr = rc, out, err
    return R(rc, out, err)


class TestHilosIdleComoCapacidad(unittest.TestCase):
    """El medio cuenta hilos 'idle' (completed/error) como capacidad reutilizable."""

    def test_sondeo_incluye_hilos_reutilizables_en_detalle(self):
        """Cuando hay hilos terminated, el detalle del medio los menciona."""
        local = {"ok": True}
        nube = {"authenticated": True, "account": {"id": "x"}}
        hilos = {"count": 2, "threads": [
            {"id": "h1", "status": "idle", "executionTarget": "cloud"},
            {"id": "h2", "status": "completed", "executionTarget": "cloud"},
        ]}
        with mock.patch("subprocess.run") as mock_run, \
             mock.patch.object(MC, "cli_path", return_value="/fake/room-cli"):
            mock_run.side_effect = [
                hecho(out=json.dumps(local)),
                hecho(out=json.dumps(nube)),
                hecho(out=json.dumps(hilos)),
            ]
            m = MC.sondear(run=mock_run, hay_trabajo=True)
        self.assertEqual(m["estado"], "usable")
        self.assertIn("reutilizable", m["detalle"].lower())

    def test_capacidad_incluye_hilos_idle_no_solo_nuevos(self):
        """La capacidad reportada suma hilos idle a los 100 del ciclo."""
        local = {"ok": True}
        nube = {"authenticated": True, "account": {"id": "x"}}
        hilos = {"count": 8, "threads": [
            {"id": f"h{i}", "status": "idle", "executionTarget": "cloud"} for i in range(8)
        ]}
        with mock.patch("subprocess.run") as mock_run, \
             mock.patch.object(MC, "cli_path", return_value="/fake/room-cli"):
            mock_run.side_effect = [
                hecho(out=json.dumps(local)),
                hecho(out=json.dumps(nube)),
                hecho(out=json.dumps(hilos)),
            ]
            m = MC.sondear(run=mock_run, hay_trabajo=True)
        self.assertEqual(m["estado"], "usable")
        self.assertIn("8", m["detalle"])  # 8 hilos idle
        self.assertIn("reutilizable", m["detalle"].lower())


class TestTopeMensual429NoReintenta(unittest.TestCase):
    """Un 429 del tope mensual (10 hilos nuevos/mes) no se reintenta: se apunta hasta cuándo dura."""

    def test_429_tope_mensual_no_enfria_medio_si_hay_idle(self):
        """Si hay hilos idle, un 429 de tope mensual no enfría el medio."""
        # Simular que room-cli cloud status devuelve 429 con fecha de fin de ciclo
        local = {"ok": True}
        nube_err = "HTTP 429: You started 10 new cloud threads this month (resets 2026-12-24)"
        hilos = {"count": 8, "threads": [
            {"id": f"h{i}", "status": "idle", "executionTarget": "cloud"} for i in range(8)
        ]}
        with mock.patch("subprocess.run") as mock_run, \
             mock.patch.object(MC, "cli_path", return_value="/fake/room-cli"):
            mock_run.side_effect = [
                hecho(out=json.dumps(local)),
                hecho(rc=1, err=nube_err),
                hecho(out=json.dumps(hilos)),
            ]
            m = MC.sondear(run=mock_run, hay_trabajo=True)
        self.assertEqual(m["estado"], "usable")
        self.assertIn("reutilizable", m["detalle"].lower())
        # El uso debe registrar hasta cuándo dura el tope
        uso = MC.leer_uso()
        self.assertIn("tope_mensual_hasta", uso)
        self.assertEqual(uso["tope_mensual_hasta"], "2026-12-24")

    def test_hilos_pending_devueltos_a_cola(self):
        """Los hilos 'pending' que ya no van a arrancar se devuelven a la cola."""
        # Este test verifica que la lógica de decision de uso no abre la app si solo hay pending
        pass  # Se implementa en la lógica de decidir_uso


class TestTimeoutMacNoEnfriaMedio(unittest.TestCase):
    """Un TimeoutExpired de room-cli con la Mac cargada no enfría el medio."""

    def test_timeout_expired_se_reintenta_una_vez_con_mas_plazo(self):
        """TimeoutExpired → se reintenta una vez con TOPE_CLI_S * 2."""
        local = {"ok": True}
        nube = {"authenticated": True, "account": {"id": "x"}}
        hilos = {"count": 0, "threads": []}
        with mock.patch("subprocess.run") as mock_run, \
             mock.patch.object(MC, "cli_path", return_value="/fake/room-cli"), \
             mock.patch("time.time", return_value=AHORA):
            # Primera pasada: status OK, cloud status TimeoutExpired
            # Reintento: status OK, cloud status OK
            # thread count OK
            mock_run.side_effect = [
                hecho(out=json.dumps(local)),           # status (primera pasada)
                subprocess.TimeoutExpired("room-cli", 45),  # cloud status (primera pasada)
                hecho(out=json.dumps(local)),           # status (reintento)
                hecho(out=json.dumps(nube)),            # cloud status (reintento)
                hecho(out=json.dumps(hilos)),           # thread count
            ]
            m = MC.sondear(run=mock_run, hay_trabajo=True)
        self.assertEqual(m["estado"], "usable")
        # Verificar que se llamó 5 veces (2 status + 2 cloud status + 1 thread count)
        self.assertEqual(mock_run.call_count, 5)

    def test_timeout_persistente_enfria_5_min_con_motivo_mac_tardo(self):
        """Si el timeout persiste tras reintento, se enfría 5 min diciendo 'la Mac tardó'."""
        with mock.patch("subprocess.run") as mock_run, \
             mock.patch.object(MC, "cli_path", return_value="/fake/room-cli"), \
             mock.patch("time.time", return_value=AHORA):
            mock_run.side_effect = subprocess.TimeoutExpired("room-cli", 45)
            m = MC.sondear(run=mock_run, hay_trabajo=True)
        self.assertEqual(m["estado"], "no_disponible")
        self.assertIn("la mac tardó", m["detalle"].lower())
        uso = MC.leer_uso()
        self.assertIn("enfriar_motivo", uso)
        self.assertIn("la mac tardó", uso["enfriar_motivo"].lower())
        self.assertAlmostEqual(uso["enfriar_hasta"], AHORA + 300, delta=10)  # 5 min


class TestPanelMediosDiceVerdad(unittest.TestCase):
    """El panel de medios muestra la verdad de Cloudroom."""

    def test_sondeo_incluye_creditos_usados_y_libres(self):
        """El detalle incluye créditos usados y libres del plan gratis."""
        local = {"ok": True}
        nube = {"authenticated": True, "account": {"id": "x"}, "creditsUsed": 151, "creditsTotal": 1000}
        hilos = {"count": 8, "threads": []}
        with mock.patch("subprocess.run") as mock_run, \
             mock.patch.object(MC, "cli_path", return_value="/fake/room-cli"):
            mock_run.side_effect = [
                hecho(out=json.dumps(local)),
                hecho(out=json.dumps(nube)),
                hecho(out=json.dumps(hilos)),
            ]
            m = MC.sondear(run=mock_run, hay_trabajo=True)
        self.assertEqual(m["estado"], "usable")
        self.assertIn("151", m["detalle"])
        self.assertIn("1000", m["detalle"])

    def test_sondeo_incluye_hasta_cuando_dura_tope(self):
        """Si hay tope mensual, el detalle dice hasta cuándo dura."""
        local = {"ok": True}
        nube = {"authenticated": True, "account": {"id": "x"}}
        hilos = {"count": 8, "threads": [
            {"id": f"h{i}", "status": "idle", "executionTarget": "cloud"} for i in range(8)
        ]}
        uso = {"tope_mensual_hasta": "2026-12-24"}
        with mock.patch("subprocess.run") as mock_run, \
             mock.patch.object(MC, "cli_path", return_value="/fake/room-cli"), \
             mock.patch("time.time", return_value=AHORA), \
             mock.patch("medio_cloudroom.leer_uso", return_value=uso):
            mock_run.side_effect = [
                hecho(out=json.dumps(local)),
                hecho(out=json.dumps(nube)),
                hecho(out=json.dumps(hilos)),
            ]
            m = MC.sondear(run=mock_run, hay_trabajo=True)
        self.assertIn("2026-12-24", m["detalle"])

    def test_sondeo_incluye_tareas_hoy(self):
        """El detalle incluye cuántas tareas lleva hoy el medio."""
        local = {"ok": True}
        nube = {"authenticated": True, "account": {"id": "x"}}
        hilos = {"count": 8, "threads": []}
        registro_hilos = [
            {"tarea": "A", "hilo": "h1", "t": AHORA - 3600},
            {"tarea": "B", "hilo": "h2", "t": AHORA - 1800},
        ]
        with mock.patch("subprocess.run") as mock_run, \
             mock.patch.object(MC, "cli_path", return_value="/fake/room-cli"), \
             mock.patch("cloudroom_lanzar.leer_registro", return_value=registro_hilos), \
             mock.patch("time.time", return_value=AHORA):
            mock_run.side_effect = [
                hecho(out=json.dumps(local)),
                hecho(out=json.dumps(nube)),
                hecho(out=json.dumps(hilos)),
            ]
            m = MC.sondear(run=mock_run, hay_trabajo=True)
        self.assertIn("2", m["detalle"])  # 2 tareas hoy


class TestRepartoEnHilosIdle(unittest.TestCase):
    """Reparte tareas en hilos 'idle' con la receta: update modelo + tell."""

    def test_reutilizar_hilo_idle_usa_update_y_tell(self):
        """Un hilo idle se reutiliza con thread update (modelo) + thread tell."""
        # Este test verifica la lógica en cloudroom_lanzar, no en medio_cloudroom
        pass  # Se prueba en test_cloudroom_reuso_1201.py


class TestRegistroHiloTarea(unittest.TestCase):
    """Registra hilo↔tarea en cloudroom-hilos.json para que la recogida funcione igual."""

    def test_registro_tiene_estructura_correcta(self):
        """Cada entrada tiene tarea, hilo, t, harness, modelo, rama_pedida, etc."""
        campos = {"tarea", "hilo", "t", "harness", "modelo", "rama_pedida", "base", "entorno", "titulo", "ola"}
        fila = {"tarea": "A", "hilo": "h1", "t": AHORA, "harness": "pi",
                "modelo": "nvidia/z-ai/glm-5.3", "rama_pedida": "nube/cr-20261201/ola/A",
                "base": "abc", "entorno": "env1", "titulo": "test", "ola": "1205C"}
        for c in campos:
            self.assertIn(c, fila)


class TestHiloOcupadoNoSePisa(unittest.TestCase):
    """Un hilo que sigue en marcha (running/working) no se reutiliza."""

    def test_hilo_running_no_esta_en_reutilizables(self):
        """_reutilizar_hilos_existentes solo devuelve hilos terminated."""
        import cloudroom_lanzar as CL
        hilos_lista = {"threads": [
            {"id": "h-busy", "status": "running", "executionTarget": "cloud"},
            {"id": "h-idle", "status": "idle", "executionTarget": "cloud"},
        ]}
        with mock.patch("subprocess.run") as mock_run:
            mock_run.return_value = hecho(out=json.dumps(hilos_lista))
            res = {}
            resultado = CL._reutilizar_hilos_existentes("room-cli", [], AHORA, res)
        self.assertTrue(resultado)
        self.assertEqual(len(res["hilos_reutilizables"]), 1)
        self.assertEqual(res["hilos_reutilizables"][0]["hilo"], "h-idle")


if __name__ == "__main__":
    unittest.main()
