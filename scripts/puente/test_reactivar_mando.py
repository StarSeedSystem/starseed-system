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


class NoInsistir(unittest.TestCase):
    """(DIR1212X) El 12-12: `flujo` (periódico) salía como caído y se relanzaba en cada revisión, y un agente
    de una sola ejecución que moría a los 4 s se relanzaba cada 3-5 min reiniciando el gateway de Hermes."""
    FLUJO = {"KeepAlive": {"SuccessfulExit": False}, "RunAtLoad": True, "StartInterval": 300}
    DE_UNA_VEZ = {"RunAtLoad": True}
    LISTA = "PID\tStatus\tLabel\n-\t0\tcom.starseed.flujo\n-\t1\tcom.starseed.reparacion-canal-hermes\n"

    def correr(self, ordenes):
        def _c(orden, tope_s=30):
            ordenes.append(orden)
            return Hecho(out=self.LISTA) if orden[:2] == ["launchctl", "list"] else Hecho()
        return _c

    def test_periodico_con_keepalive_solo_si_falla_no_es_siempre_vivo(self):
        self.assertTrue(R.solo_si_falla(self.FLUJO))
        self.assertFalse(R.solo_si_falla({"KeepAlive": True}))
        self.assertFalse(R.es_persistente(self.FLUJO))
        self.assertEqual(R.decidir_servicio("com.starseed.flujo", True, None, 0, self.FLUJO)[0], "ok")
        self.assertEqual(R.decidir_servicio("com.starseed.flujo", True, None, 1, self.FLUJO)[0], "avisar")
        # Sin intervalo sigue siendo un servicio de larga vida (com.starseed.nube): si no corre, se relanza.
        self.assertTrue(R.es_persistente({"KeepAlive": {"SuccessfulExit": False}, "RunAtLoad": True}))
        # Con intervalo y KeepAlive pleno, siempre vivo como antes.
        self.assertTrue(R.es_persistente({"KeepAlive": True, "StartInterval": 300}))

    def test_insistir_cuenta_solo_lo_reciente(self):
        ahora = 1_000_000.0
        self.assertTrue(R.insistir({}, "x", ahora))
        self.assertTrue(R.insistir({"x": [ahora - 60, ahora - 120]}, "x", ahora))
        self.assertFalse(R.insistir({"x": [ahora - 60, ahora - 120, ahora - 180]}, "x", ahora))
        viejo = ahora - R.VENTANA_RELANZOS_S - 1
        self.assertTrue(R.insistir({"x": [viejo, viejo, viejo, ahora - 60]}, "x", ahora))
        self.assertTrue(R.insistir({"x": "basura", "y": [ahora] * 9}, "x", ahora))
        self.assertEqual(R.relanzos_recientes({"x": [True, None, "a", ahora - 5]}, "x", ahora), [ahora - 5])

    def test_flujo_no_se_relanza_y_el_que_se_cae_al_arrancar_solo_tres_veces(self):
        plists = {"com.starseed.flujo": self.FLUJO, "com.starseed.reparacion-canal-hermes": self.DE_UNA_VEZ}
        historial, ahora, kicks = {}, 1_000_000.0, []
        for vuelta in range(6):  # seis revisiones seguidas, una cada 5 min
            ordenes = []
            r = R.paso_servicios(correr=self.correr(ordenes), plists_fn=lambda: plists,
                                 historial=historial, ahora=ahora + vuelta * 300)
            kicks.append([o[-1].rsplit("/", 1)[-1] for o in ordenes if o[:2] == ["launchctl", "kickstart"]])
        self.assertEqual(kicks[:3], [["com.starseed.reparacion-canal-hermes"]] * 3)
        self.assertEqual(kicks[3:], [[], [], []])  # a la cuarta ya no insiste
        self.assertNotIn("com.starseed.flujo", [k for vuelta in kicks for k in vuelta])
        self.assertEqual(r["estado"], "aviso")
        self.assertIn("reparacion-canal-hermes: se cae nada más arrancar (3 relanzamientos en 6 h", r["detalle"])
        # pasada la ventana vuelve a probar
        ordenes = []
        R.paso_servicios(correr=self.correr(ordenes), plists_fn=lambda: plists, historial=historial,
                         ahora=ahora + R.VENTANA_RELANZOS_S + 900)
        self.assertEqual(len([o for o in ordenes if o[:2] == ["launchctl", "kickstart"]]), 1)

    def test_las_pruebas_no_tocan_el_archivo_real(self):
        import tempfile
        from unittest import mock
        with tempfile.TemporaryDirectory() as d:
            ruta = os.path.join(d, "relanzos.json")
            with mock.patch.object(R, "RELANZOS", ruta):
                R.paso_servicios(correr=self.correr([]), plists_fn=lambda: {
                    "com.starseed.reparacion-canal-hermes": self.DE_UNA_VEZ})
                self.assertFalse(os.path.exists(ruta))  # con un `correr` de prueba no se escribe nada
                R._guardar_relanzos({"a": [10.0, 99_990.0], "b": [5.0]}, 100_000.0)
                self.assertEqual(R._leer_relanzos(), {"a": [99_990.0]})  # solo lo reciente


class KickstartLento(unittest.TestCase):
    """auto-80dc9c19b: un `kickstart` que no responde no tumba el paso de servicios."""
    PLISTS = {"com.starseed.mando": {"KeepAlive": True}, "com.starseed.vigilante": {"KeepAlive": True}}

    def correr(self, ordenes, arranca=()):
        def _c(orden, tope_s=30):
            ordenes.append((orden, tope_s))
            if orden[1] == "list":
                pedidos = [o[-1].rsplit("/", 1)[-1] for o, _ in ordenes if o[1] == "kickstart"]
                return Hecho(out="".join("%s\t0\t%s\n" % ("99" if e in arranca and e in pedidos else "-", e)
                                         for e in self.PLISTS))
            if orden[-1].endswith("com.starseed.mando"):
                raise subprocess.TimeoutExpired(orden, tope_s)
            return Hecho()
        return _c

    def test_sigue_con_los_demas_y_apunta_el_intento(self):
        ordenes, historial = [], {}
        r = R.paso_servicios(correr=self.correr(ordenes), plists_fn=lambda: self.PLISTS,
                             historial=historial, ahora=1000.0)
        self.assertEqual(r["estado"], "fallo")
        self.assertIn("relanzados: vigilante", r["detalle"])
        self.assertIn("mando (launchd no respondió en 60 s", r["detalle"])
        self.assertEqual(historial["com.starseed.mando"], [1000.0])
        kicks = [(o, t) for o, t in ordenes if o[1] == "kickstart"]
        self.assertEqual([t for _, t in kicks], [R.TOPE_KICKSTART_S] * 2)
        self.assertNotIn("-k", [x for o, _ in kicks for x in o])  # no corta lo que launchd ya levantó

    def test_si_arranco_pese_al_tope_cuenta_como_relanzado(self):
        r = R.paso_servicios(correr=self.correr([], arranca=("com.starseed.mando",)),
                             plists_fn=lambda: self.PLISTS, historial={}, ahora=1000.0)
        self.assertEqual(r["estado"], "reparado")
        self.assertIn("relanzados: mando, vigilante", r["detalle"])

    def test_con_matar_no_da_por_bueno_el_proceso_visto(self):
        ordenes = []
        r = R._kickstart(self.correr(ordenes), "com.starseed.mando", 501, matar=True)
        self.assertEqual(r.returncode, 124)
        self.assertEqual(ordenes[0][0], ["launchctl", "kickstart", "-k", "gui/501/com.starseed.mando"])
        self.assertEqual(len(ordenes), 1)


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



class Topes1221(unittest.TestCase):
    """(SUP1221C) Un paso colgado no deja el reactivador cogido para siempre."""

    def test_paso_colgado_se_corta_y_siguen_los_demas(self):
        import time as _t
        hechos = []

        def colgado():
            while True:
                try:
                    _t.sleep(0.05)
                except Exception:  # un paso que se traga Exception no se traga el corte
                    pass

        def siguiente():
            hechos.append(1)
            return {"paso": "siguiente", "estado": "ok", "detalle": ""}

        partes = []
        inf = R.reactivar("prueba", pasos=(colgado, siguiente), guardar=lambda i: partes.append(dict(i)),
                          publicar=lambda _t: None, correr_paso=lambda p: R._con_tope(p, 0.2))
        self.assertFalse(inf["enMarcha"])
        self.assertEqual(inf["pasos"][0]["estado"], "fallo")
        self.assertIn("se cortó", inf["pasos"][0]["detalle"])
        self.assertEqual(hechos, [1])

    def test_con_tope_no_deja_alarma_puesta(self):
        import signal
        self.assertEqual(R._con_tope(lambda: 7, 5), 7)
        self.assertEqual(signal.getitimer(signal.ITIMER_REAL), (0.0, 0.0))

    def test_cerrojo_ocupado_por_un_parte_viejo_se_ve_en_genesis(self):
        import time as _t
        ahora = _t.time()
        viejo = {"t": _t.strftime("%Y-%m-%d %H:%M:%S", _t.localtime(ahora - 3 * 3600)), "enMarcha": True,
                 "pasos": [], "resumen": "en marcha…"}
        nuevo = R.parte_del_cerrojo_ocupado(viejo, "12928", ahora)
        self.assertFalse(nuevo["enMarcha"])
        self.assertTrue(nuevo["colgado"])
        self.assertIn("12928", nuevo["resumen"])
        self.assertIn("180 min", nuevo["resumen"])

    def test_cerrojo_ocupado_por_uno_reciente_no_toca_el_parte(self):
        import time as _t
        ahora = _t.time()
        reciente = {"t": _t.strftime("%Y-%m-%d %H:%M:%S", _t.localtime(ahora - 60)), "enMarcha": True}
        self.assertIsNone(R.parte_del_cerrojo_ocupado(reciente, "1", ahora))
        self.assertIsNone(R.parte_del_cerrojo_ocupado({"t": "x", "enMarcha": False}, "1", ahora))


class DiscoFrena1222(unittest.TestCase):
    """(SUP1222B) Con el disco bajo el umbral del enjambre, el paso no dice «ok»."""

    def test_disco_bajo_es_aviso(self):
        self.assertEqual(R.estado_autocuracion({"responde": True, "hechos": [], "libre_gb": 4.6}, 6.0), "aviso")

    def test_disco_suficiente_es_ok(self):
        self.assertEqual(R.estado_autocuracion({"responde": True, "hechos": [], "libre_gb": 14.8}, 6.0), "ok")

    def test_sin_dato_de_disco_es_ok(self):
        self.assertEqual(R.estado_autocuracion({"responde": True, "hechos": []}, 6.0), "ok")

    def test_el_detalle_dice_por_que(self):
        import types
        falso = types.SimpleNamespace(revisar=lambda forzar=True: {"responde": True, "hechos": [], "libre_gb": 4.6,
                                                                    "enjambre": {"trabajando": 0, "esperando": 0}})
        previo = sys.modules.get("autocuracion_mando")
        sys.modules["autocuracion_mando"] = falso
        try:
            r = R.paso_autocuracion()
        finally:  # el de verdad vuelve a su sitio: borrarlo deja a las pruebas siguientes con otra copia
            if previo is None:
                del sys.modules["autocuracion_mando"]
            else:
                sys.modules["autocuracion_mando"] = previo
        self.assertEqual(r["estado"], "aviso")
        self.assertIn("no arranca tareas nuevas", r["detalle"])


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
