"""(CLR1212As) La sonda de Cloudroom recibe trabajo de verdad.

Medido el 12-12: 95 hilos «idle» reutilizables y 3 máquinas conectadas, pero la
sonda solo preguntaba `thread count` (sin detalle de hilos: nunca veía los
reutilizables) y `decidir_uso` no abría la app cuando el ritmo diario de hilos
NUEVOS era 0, aunque con el tope mensual de hilos nuevos agotado el trabajo sale
por hilos ociosos y máquinas propias sin gastar cupo (AG4).

Pruebas puras con `room-cli` inyectado: sin red, sin disco real del hogar.
"""
import json
import os
import sys
import tempfile
import unittest
from unittest import mock

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import medio_cloudroom as MC  # noqa: E402

AHORA = 1_800_000_000.0  # 2027-01-15 (UTC)


def hecho(rc=0, out="", err=""):
    class R:
        def __init__(self, rc, out, err):
            self.returncode, self.stdout, self.stderr = rc, out, err
    return R(rc, out, err)


class _Cr:
    """Doble de cloudroom_lanzar: solo lo que mira decidir_uso/tras_la_pasada."""

    def __init__(self, abiertos=0, hoy=2, motivo="caben 2"):
        self._abiertos, self._hoy, self._motivo = abiertos, hoy, motivo

    def leer_registro(self):
        return [{"tarea": "T%d" % i, "hilo": "h%d" % i} for i in range(self._abiertos)]

    def abiertos(self, registro):
        return list(registro)

    def pausa_por_medio(self, registro, ahora):
        return ""

    def ritmo(self, registro, ahora, potenciado=False):
        return {"hoy": self._hoy, "quedan": 50, "motivo": self._motivo}

    def _potenciado(self):
        return False


class TestSondaListaHilos(unittest.TestCase):
    def test_con_trabajo_lista_hilos_y_cuenta_reutilizables(self):
        """Con trabajo que darle, la sonda lista los hilos y el detalle los cuenta."""
        hilos = [{"id": "h1", "status": "idle", "executionTarget": "cloud"},
                 {"id": "h2", "status": "running", "executionTarget": "cloud"}]
        ordenes = []

        def falso(orden, timeout=None, capture_output=True, text=True):
            ordenes.append(list(orden))
            if orden[1:] == ["status", "--json"]:
                return hecho(out='{"ok": true}')
            if orden[1:] == ["cloud", "status", "--json"]:
                return hecho(out='{"authenticated": true, "account": {"id": "x"}, '
                                  '"creditsUsed": 151, "creditsTotal": 1000}')
            if orden[1:] == ["thread", "count", "--json"]:
                return hecho(out='{"count": 2}')
            if orden[1:3] == ["thread", "list"]:
                return hecho(out=json.dumps({"threads": hilos}))
            return hecho(rc=1, err="orden inesperada")

        with tempfile.TemporaryDirectory() as casa, \
                mock.patch.object(MC, "ESTADO_USO", os.path.join(casa, "uso.json")), \
                mock.patch.object(MC, "cli_path", return_value="/fake/room-cli"):
            m = MC.sondear(run=falso, hay_trabajo=True)
        self.assertEqual(m["estado"], "usable")
        self.assertIn("1 reutilizable", m["detalle"])
        self.assertIn("créditos 151/1000", m["detalle"])
        self.assertTrue(any(o[1:3] == ["thread", "list"] for o in ordenes))

    def test_sin_trabajo_no_lista_hilos(self):
        """Sin trabajo que darle no se gasta una orden más: solo count (la sonda ligera)."""
        ordenes = []

        def falso(orden, timeout=None, capture_output=True, text=True):
            ordenes.append(list(orden))
            if orden[1:] == ["status", "--json"]:
                return hecho(out='{"ok": true}')
            if orden[1:] == ["cloud", "status", "--json"]:
                return hecho(out='{"authenticated": true, "account": {"id": "x"}}')
            return hecho(out='{"count": 95}')

        with tempfile.TemporaryDirectory() as casa, \
                mock.patch.object(MC, "ESTADO_USO", os.path.join(casa, "uso.json")), \
                mock.patch.object(MC, "cli_path", return_value="/fake/room-cli"):
            m = MC.sondear(run=falso, hay_trabajo=False)
        self.assertEqual(m["estado"], "usable")
        self.assertFalse(any(o[1:3] == ["thread", "list"] for o in ordenes))

    def test_429_mensual_con_cuenta_y_reutilizables_es_usable(self):
        """429 mensual + cuenta conectada + hilos idle: usable (vive del reuso)."""
        hilos = [{"id": "h%d" % i, "status": "idle", "executionTarget": "cloud"} for i in range(3)]
        err429 = "HTTP 429: You started 10 new cloud threads this month (resets 2027-02-01)"

        def falso(orden, timeout=None, capture_output=True, text=True):
            if orden[1:] == ["status", "--json"]:
                return hecho(out='{"ok": true}')
            if orden[1:] == ["cloud", "status", "--json"]:
                return hecho(rc=1, err=err429)
            if orden[1:] == ["thread", "count", "--json"]:
                return hecho(out='{"count": 3}')
            if orden[1:3] == ["thread", "list"]:
                return hecho(out=json.dumps({"threads": hilos}))
            return hecho(rc=1, err="orden inesperada")

        with tempfile.TemporaryDirectory() as casa, \
                mock.patch.object(MC, "ESTADO_USO", os.path.join(casa, "uso.json")), \
                mock.patch.object(MC, "cli_path", return_value="/fake/room-cli"):
            m = MC.sondear(run=falso, hay_trabajo=True)
            uso = MC.leer_uso()
        self.assertEqual(m["estado"], "usable")
        self.assertIn("3 reutilizable", m["detalle"])
        self.assertIn("tope mensual hasta 2027-02-01", m["detalle"])
        self.assertEqual(uso.get("tope_mensual_hasta"), "2027-02-01")

    def test_interpretar_sin_hilos_no_infiere_reutilizables(self):
        """Con solo `count` (sin lista) el detalle no inventa reutilizables."""
        r = MC.interpretar({"ok": True}, {"authenticated": True}, {"count": 95})
        self.assertEqual(r["estado"], "usable")
        self.assertNotIn("reutilizable", r["detalle"])


class TestDecidirUsoConTopeMensual(unittest.TestCase):
    def test_abre_con_tope_mensual_aunque_ritmo_hoy_sea_cero(self):
        """Ritmo de hilos nuevos hoy=0 + tope mensual vigente: abrir (reuso/propias)."""
        uso = {"tope_mensual_hasta": "2027-02-01"}
        d = MC.decidir_uso(True, ["A"], AHORA, _Cr(hoy=0, motivo="sin cupo hoy"), uso=uso)
        self.assertTrue(d["abrir"], d)

    def test_sin_tope_mensual_y_sin_cupo_no_abre(self):
        """Sin tope vigente y con ritmo hoy=0 no se abre nada (como siempre)."""
        d = MC.decidir_uso(True, ["A"], AHORA, _Cr(hoy=0), uso={})
        self.assertFalse(d["abrir"], d)

    def test_tope_mensual_pasado_no_abre(self):
        """Un tope mensual ya pasado no cuenta: el de siempre manda."""
        uso = {"tope_mensual_hasta": "2026-01-01"}
        d = MC.decidir_uso(True, ["A"], AHORA, _Cr(hoy=0), uso=uso)
        self.assertFalse(d["abrir"], d)


if __name__ == "__main__":
    unittest.main()
