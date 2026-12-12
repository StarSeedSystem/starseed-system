# -*- coding: utf-8 -*-
"""Reactivador de todos los directores (botón de arriba de Genesis, 2026-10-06)."""
import os
import subprocess
import sys
import unittest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import reactivar_mando as R  # noqa: E402

LAUNCHCTL = """PID\tStatus\tLabel
82229\t0\tcom.starseed.mando
-\t0\tcom.starseed.gobernador
-\t-15\tcom.starseed.vigilante
-\t1\tcom.starseed.needle.renovar
123\t0\tcom.apple.otro
"""


class Puras(unittest.TestCase):
    def test_parsear_launchctl_solo_starseed(self):
        d = R.parsear_launchctl(LAUNCHCTL)
        self.assertEqual(d["com.starseed.mando"], (82229, 0))
        self.assertEqual(d["com.starseed.vigilante"], (None, -15))
        self.assertNotIn("com.apple.otro", d)

    def test_persistente(self):
        self.assertTrue(R.es_persistente({"KeepAlive": True, "RunAtLoad": True}))
        self.assertTrue(R.es_persistente({"KeepAlive": {"SuccessfulExit": False}, "RunAtLoad": True}))
        self.assertFalse(R.es_persistente({"RunAtLoad": True, "StartInterval": 60}))
        self.assertFalse(R.es_persistente({"StartCalendarInterval": {"Hour": 3}}))
        self.assertTrue(R.es_persistente({"RunAtLoad": True}))
        self.assertFalse(R.es_persistente(None))

    def test_decidir_servicio(self):
        siempre = {"KeepAlive": True, "RunAtLoad": True}
        self.assertEqual(R.decidir_servicio("x", True, None, -15, siempre)[0], "relanzar")
        self.assertEqual(R.decidir_servicio("x", True, 10, 0, siempre)[0], "ok")
        self.assertEqual(R.decidir_servicio("x", False, None, None, siempre)[0], "avisar")
        periodico = {"StartInterval": 60, "RunAtLoad": True}
        self.assertEqual(R.decidir_servicio("x", True, None, 0, periodico)[0], "ok")
        self.assertEqual(R.decidir_servicio("x", True, None, 1, periodico)[0], "avisar")
        self.assertEqual(R.decidir_servicio("x", True, None, 0, {"_ilegible": True})[0], "avisar")

    def test_resumen(self):
        pasos = [{"estado": "reparado"}, {"estado": "ok"}, {"estado": "ok"}, {"estado": "aviso"}]
        self.assertEqual(R.resumen(pasos), "1 reparado(s) · 1 aviso(s) · 2 bien")
        self.assertEqual(R.resumen([]), "nada que revisar")

    def test_estado_autocuracion(self):
        self.assertEqual(R.estado_autocuracion({"responde": False, "hechos": []}), "fallo")
        self.assertEqual(R.estado_autocuracion({"responde": True, "hechos": ["traer la nube: pasada lanzada"]}), "ok")
        self.assertEqual(R.estado_autocuracion({"responde": True, "hechos": [
            "enjambre: MC1 esperaba(n) proveedor con google pudiendo escribir → orden de refrescar proveedores"]}),
            "reparado")
        self.assertEqual(R.estado_autocuracion({"responde": True, "hechos": ["no pude llenar los huecos: X"]}), "aviso")
        self.assertEqual(R.estado_autocuracion({"responde": True, "hechos": ["disco con 4.0 GB: limpiado npm-cache"]}),
                         "reparado")


class Hecho:
    def __init__(self, rc=0, out="", err=""):
        self.returncode, self.stdout, self.stderr = rc, out, err


class Servicios(unittest.TestCase):
    def test_relanza_el_persistente_caido_y_avisa_del_resto(self):
        ordenes = []

        def correr(orden, tope_s=30):
            ordenes.append(orden)
            return Hecho(out=LAUNCHCTL) if orden[:2] == ["launchctl", "list"] else Hecho()

        plists = {"com.starseed.mando": {"KeepAlive": True, "RunAtLoad": True},
                  "com.starseed.vigilante": {"KeepAlive": True, "RunAtLoad": True},
                  "com.starseed.gobernador": {"RunAtLoad": True, "StartInterval": 60},
                  "com.starseed.needle.renovar": {"StartInterval": 21600},
                  "com.starseed.astraura": {"KeepAlive": True, "RunAtLoad": True}}
        r = R.paso_servicios(correr=correr, plists_fn=lambda: plists)
        self.assertEqual(r["estado"], "reparado")
        kick = [o for o in ordenes if o[:2] == ["launchctl", "kickstart"]]
        self.assertEqual(len(kick), 1)
        self.assertTrue(kick[0][-1].endswith("/com.starseed.vigilante"))
        self.assertIn("needle.renovar", r["detalle"])
        self.assertIn("astraura: no está cargado", r["detalle"])


class ServiciosQueSeCuelgan(unittest.TestCase):
    """El cuelgue de UN `launchctl` (TimeoutExpired) no puede tumbar la pasada ni los demás servicios."""

    def test_un_kickstart_que_se_cuelga_no_aborta_la_pasada(self):
        lista = "PID\tStatus\tLabel\n82229\t0\tcom.starseed.mando\n-\t1\tcom.starseed.genesis-chats\n-\t0\tcom.starseed.vigilante\n"

        def correr(orden, tope_s=30):
            if orden[:2] == ["launchctl", "list"]:
                return Hecho(out=lista)
            if orden[-1].endswith("/com.starseed.genesis-chats"):
                raise subprocess.TimeoutExpired(orden, tope_s)
            return Hecho()

        plists = {"com.starseed.mando": {"KeepAlive": True, "RunAtLoad": True},
                  "com.starseed.genesis-chats": {"KeepAlive": True, "RunAtLoad": True},
                  "com.starseed.vigilante": {"KeepAlive": True, "RunAtLoad": True}}
        r = R.paso_servicios(correr=correr, plists_fn=lambda: plists)
        self.assertEqual(r["estado"], "fallo")
        self.assertIn("no pude relanzar", r["detalle"])
        self.assertIn("genesis-chats", r["detalle"])
        self.assertIn("relanzados: vigilante", r["detalle"])

    def test_correr_convierte_el_tiempo_agotado_en_fallo_124(self):
        from unittest import mock
        with mock.patch.object(R.subprocess, "run",
                               side_effect=subprocess.TimeoutExpired(["launchctl"], 5)):
            r = R._correr(["launchctl", "kickstart", "-k", "gui/501/x"], tope_s=5)
        self.assertEqual(r.returncode, 124)
        self.assertEqual(r.stdout, "")
        self.assertIn("5", r.stderr)


class Reactivar(unittest.TestCase):
    def test_un_paso_que_lanza_no_para_a_los_demas_y_se_publica(self):
        guardados, publicados = [], []

        def bien():
            return {"paso": "A", "estado": "ok", "detalle": "vivo"}

        def roto():
            raise RuntimeError("se cayó")

        def reparado():
            return {"paso": "C", "estado": "reparado", "detalle": "relanzado"}

        inf = R.reactivar("boton", pasos=(bien, roto, reparado),
                          guardar=lambda i: guardados.append(dict(i, pasos=list(i["pasos"]))),
                          publicar=publicados.append)
        self.assertFalse(inf["enMarcha"])
        self.assertEqual([p["estado"] for p in inf["pasos"]], ["ok", "fallo", "reparado"])
        self.assertIn("se cayó", inf["pasos"][1]["detalle"])
        self.assertTrue(guardados[0]["enMarcha"])
        self.assertEqual(len(guardados), 5)  # inicio + 3 pasos + final: el botón ve el avance
        self.assertIn("1 reparado(s)", publicados[0])
        self.assertIn("Reactivador de directores (boton)", publicados[0])


if __name__ == "__main__":
    unittest.main()


def test_1103_plist_con_guiones_en_comentario_se_lee_como_launchd(tmp_path):
    import os as _o, shutil as _sh, sys as _s
    import pytest as _pt
    if not _sh.which("plutil"):
        _pt.skip("sin plutil (no es macOS)")
    _s.path.insert(0, _o.path.dirname(_o.path.abspath(__file__)))
    import reactivar_mando as R
    p = tmp_path / "com.starseed.x.plist"
    p.write_text('<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" '
                 '"http://www.apple.com/DTDs/PropertyList-1.0.dtd">\n<!-- con --path y --no-watch -->\n'
                 '<plist version="1.0"><dict><key>Label</key><string>com.starseed.x</string>'
                 '<key>KeepAlive</key><true/></dict></plist>\n')
    d = R._leer_plist(str(p))
    assert d["Label"] == "com.starseed.x" and d.get("_comentario_estricto") is True
    assert R.decidir_servicio("com.starseed.x", True, 123, 0, d)[0] == "ok"
