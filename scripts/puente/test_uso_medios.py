# -*- coding: utf-8 -*-
"""AUD1217B-U1: el parte de uso por medio, con registros inyectados (sin red ni ~/.starseed de verdad)."""
import json
import os
import sys
import tempfile
import time
import unittest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import uso_medios as U  # noqa: E402

AHORA = time.mktime((2026, 12, 22, 12, 0, 0, 0, 0, -1))
H = 3600


def local(horas):
    """La fecha de hace `horas`, como la escribe el orquestador."""
    return time.strftime("%Y-%m-%d %H:%M:%S", time.localtime(AHORA - horas * H))


def sello(horas, forma="%Y%m%d-%H%M%S"):
    return time.strftime(forma, time.gmtime(AHORA - horas * H))


class SinDato(unittest.TestCase):
    def test_sin_ningun_registro_nada_es_cero(self):
        p = U.parte({}, AHORA)
        self.assertEqual(set(p), {"cloudroom:nube", "cloudroom:starseed-a1", "cloudroom:starseed-maggabox", "a1", "maggabox",
                                  "colab", "antigravity", "codex", "hermes", "notebooklm", "github", "flota"})
        self.assertEqual({(v["usos"], v["ultimo"]) for v in p.values()}, {(None, None)})
        self.assertIn("colab: sin dato · último: sin dato · freno: sin dato", U.texto(p))

    def test_cero_solo_con_todas_las_fuentes_leidas(self):
        self.assertEqual(U.parte({"colab-trabajos": []}, AHORA)["colab"]["usos"], 0)
        self.assertIsNone(U.parte({"cloudroom-hilos": []}, AHORA)["cloudroom:nube"]["usos"])
        self.assertEqual(U.parte({"cloudroom-hilos": [], "cloudroom-suenos": []}, AHORA)["cloudroom:nube"]["usos"], 0)
        self.assertIsNone(U.parte({"colab-trabajos": [{"tipo": "sin fecha"}]}, AHORA)["colab"]["usos"])


class PorMedio(unittest.TestCase):
    def test_cloudroom_separa_la_nube_de_cada_maquina(self):
        p = U.parte({"cloudroom-hilos": [{"t": AHORA - H}, {"t": AHORA - 49 * H}, {"t": AHORA - 2 * H, "maquina": "starseed-a1"}],
                     "cloudroom-suenos": [{"t": AHORA - 3 * H, "medio": "nube", "maquina": ""}]}, AHORA)
        self.assertEqual([p["cloudroom:" + m]["usos"] for m in ("nube", "starseed-a1", "starseed-maggabox")], [2, 1, 0])
        self.assertEqual(p["cloudroom:nube"]["ultimo"], local(1)[:16])

    def test_uso_viejo_da_cero_y_dice_el_ultimo(self):
        colab = U.parte({"colab-trabajos": [{"t": AHORA - 72 * H}]}, AHORA)["colab"]
        self.assertEqual((colab["usos"], colab["ultimo"]), (0, local(72)[:16]))

    def test_a1_y_maggabox_por_sus_entregas(self):
        ramas = {"nube/a1-%s|T1" % sello(5): {}, "nube/a1-%s-T2|T2" % sello(5): {}, "nube/a1-%s|T3" % sello(90): {}}
        r = {"traer-nube": {"ramas": ramas, "anunciadas": ["nube/mg-%s-T4|T4" % sello(3)]}, "oracle": {"lanzamientos": []},
             "sucesos": [{"t": local(4), "que": "lanzar", "nodo": "maggabox"}, {"t": local(4), "que": "avisar", "nodo": "a1"}]}
        p = U.parte(r, AHORA)
        self.assertEqual((p["a1"]["usos"], p["a1"]["ultimo"], p["maggabox"]["usos"]), (1, local(5)[:16], 2))
        r["traer-nube"], r["oracle"] = {}, {"lanzamientos": [{"t": AHORA - H}, {"t": AHORA - 2 * H}]}
        self.assertEqual([U.parte(r, AHORA)["a1"][k] for k in ("usos", "minimo")], [1, True])

    def test_el_motor_de_cada_tarea_y_lo_ajeno_fuera(self):
        def tarea(modelo, **mas):
            return dict({"modelo": modelo, "estado": "commit", "t": local(2)}, **mas)
        prog = {"a": tarea("nim/kimi-k3"), "b": tarea("codex/x"), "c": tarea("agy/g"), "d": tarea("claude/opus"), "e": tarea(None),
                "f": tarea("nim/x", estado="pendiente"), "g": tarea("nim/x", nota="traída de la nube (nube/1)"), "h": tarea("xkiro/q")}
        p = U.parte({"progreso": prog, "antigravity-uso": {"g": [{"fecha": local(24)[:10], "llamadas": 4},
                                                                 {"fecha": "2026-12-10", "llamadas": 9}]}}, AHORA)
        self.assertEqual([p[m]["usos"] for m in ("flota", "codex", "antigravity")], [2, 1, 5])
        self.assertTrue(p["codex"]["minimo"])
        self.assertIn("codex: ≥1 usos", U.texto(p))

    def test_un_chat_recortado_no_da_cero(self):
        otros = {"general": [], "audiovisual": [], "progreso": {}}
        for horas, esperado in ((3, None), (60, 0)):
            chat = [{"t": local(horas), "de": "alex"}]
            self.assertEqual(U.parte(dict(otros, chat=chat), AHORA)["hermes"]["usos"], esperado)
        self.assertEqual(U.parte(dict(otros, chat=chat + [{"t": local(1), "de": "hermes"}]), AHORA)["hermes"]["usos"], 1)

    def test_github_y_notebooklm(self):
        cola = time.strftime("cola-nube-%Y%m%d-%H%M", time.localtime(AHORA - 6 * H))
        p = U.parte({"colas": [cola + ".json", cola + "-2.json", cola + "-3.json.no-lanzada", "cola-nube-20260919-2244.json"],
                     "comprobar-github": {"x": {"t": AHORA - H}},
                     "cola": [{"recibida": AHORA - H, "plan": {"artefactos": [1]}}, {"recibida": AHORA - H}]}, AHORA)
        self.assertEqual((p["github"]["usos"], p["notebooklm"]["usos"]), (3, 1))


class Frenos(unittest.TestCase):
    def test_freno_vigente_caducado_y_sin_registro(self):
        r = {"codex-cupo": {"hasta": AHORA + H, "motivo": "límite de uso"}, "nube-pausada": {"hasta": local(1), "motivo": "vieja"},
             "cloudroom-uso": {"enfriar_hasta": AHORA + H, "enfriar_motivo": "sin cupo sk-" + "a1b2" * 5},
             "salud-proveedores": {"nim": {"estado": "vivo"}, "xkiro": {"sin_cupo_hasta": local(-3)}},
             "colab-verificacion": {"ok": False, "motivo": "3 error(es) de tipos"}, "oracle": {"nodo": {"latido": AHORA - 2 * H}}}
        f = {k: v["freno"] for k, v in U.parte(r, AHORA).items()}
        self.assertEqual((f["codex"], f["github"], f["flota"]), ("límite de uso", "", "xkiro sin cupo o caído"))
        self.assertEqual((f["cloudroom:nube"], f["colab"], f["maggabox"]), ("sin cupo [oculto]", "", None))
        self.assertIn("sin latido", f["a1"])


class Leer(unittest.TestCase):
    def test_lee_lo_que_hay_y_calla_lo_roto(self):
        with tempfile.TemporaryDirectory() as d:
            for ruta, datos in (("casa/oracle.json", "{roto"), ("casa/cloudroom-hilos.json", "[]"),
                                ("starseed_memory_root/salud/colab-trabajos.jsonl", json.dumps({"t": 1}) + '\n{"t": 2')):
                os.makedirs(os.path.dirname(os.path.join(d, ruta)), exist_ok=True)
                with open(os.path.join(d, ruta), "w", encoding="utf-8") as f:
                    f.write(datos)
            self.assertEqual(U.leer(os.path.join(d, "casa"), d), {"cloudroom-hilos": [], "colab-trabajos": [{"t": 1}]})


if __name__ == "__main__":
    unittest.main()
