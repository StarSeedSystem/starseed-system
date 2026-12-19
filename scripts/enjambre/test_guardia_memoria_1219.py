# -*- coding: utf-8 -*-
"""(SUP1219M, 2026-12-19) Una prueba de Python desbocada se corta por memoria antes de ahogar la Mac.

Ese día la prueba de una tarea (time.sleep anulado con un Mock y el reloj de verdad) llegó a 7,1 GB en 80 s."""
import importlib.util
import os
import sys
import tempfile
import time
import unittest
from unittest import mock

AQUI = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, AQUI)

import guardia_memoria as G  # noqa: E402

ESPEC = importlib.util.spec_from_file_location("enjambre_memoria_1219", os.path.join(AQUI, "starseed-enjambre.py"))
enjambre = importlib.util.module_from_spec(ESPEC)
sys.modules["enjambre_memoria_1219"] = enjambre
ESPEC.loader.exec_module(enjambre)

DESBOCADA = """import time, unittest
class T(unittest.TestCase):
    def test_bucle(self):
        guardado = []
        fin = time.time() + 60
        while time.time() < fin:
            guardado.append(bytearray(b"x") * 4000000)
            time.sleep(0.01)
"""


class Medir(unittest.TestCase):
    def test_la_huella_de_un_proceso_de_verdad(self):
        antes = G.huella_bytes(os.getpid())
        lastre = bytearray(b"x") * 60_000_000
        self.assertGreater(antes, 1_000_000)
        self.assertGreater(G.huella_bytes(os.getpid()) - antes, 40_000_000)
        self.assertEqual(len(lastre), 60_000_000)
        self.assertEqual(G.huella_bytes(99_999_999), 0)

    def test_solo_las_pruebas_de_python(self):
        for si in (["python3", "-m", "unittest", "-q", "a.py"], ["env", "X=1", "/x/python3", "-m", "pytest", "-q"], "pytest -q"):
            self.assertTrue(G.es_prueba_de_python(si), si)
        for no in (["npx", "vitest", "run"], "bash scripts/enjambre/tsc-turno.sh", ["git", "log"], None):
            self.assertFalse(G.es_prueba_de_python(no), no)


class Vigia(unittest.TestCase):
    def test_suma_el_grupo_y_corta_una_vez_al_pasar_del_tope(self):
        cortes = []
        v = G.VigiaMemoria(7, matar=lambda: cortes.append(1), tope_gb=2, medir=lambda p: 0.9 * G.GB, grupo=lambda _g: [7, 8])
        self.assertFalse(v.comprobar())
        v.grupo = lambda _g: [7, 8, 9]
        self.assertTrue(v.comprobar())
        self.assertEqual((cortes, v.disparo["gb"]), ([1], 2.7))
        self.assertIn("tope 2.0 GB", v.disparo["motivo"])


class EnLaPuerta(unittest.TestCase):
    def test_una_prueba_desbocada_se_corta_y_se_dice_que_es_de_la_tarea(self):
        with tempfile.TemporaryDirectory() as d:
            with open(os.path.join(d, "test_desbocada.py"), "w", encoding="utf-8") as f:
                f.write(DESBOCADA)
            t = time.time()
            with mock.patch.object(G, "TOPE_GB", 0.3), mock.patch.object(G, "CADA_S", 0.2):
                rc, out = enjambre.sh([sys.executable, "-m", "unittest", "-q", "test_desbocada.py"], cwd=d, timeout=50)
        self.assertNotEqual(rc, 0)
        self.assertLess(time.time() - t, 30)
        self.assertTrue(out.startswith("MEMORIA-TAREA la prueba ocupaba"), out[:200])
        self.assertIn("ocupaba", enjambre._primera_linea_error(out))

    def test_una_prueba_normal_ni_se_entera(self):
        with tempfile.TemporaryDirectory() as d:
            with open(os.path.join(d, "test_bien.py"), "w", encoding="utf-8") as f:
                f.write("import unittest\nclass T(unittest.TestCase):\n    def test_a(self): self.assertTrue(True)\n")
            rc, out = enjambre.sh([sys.executable, "-m", "unittest", "-q", "test_bien.py"], cwd=d, timeout=50)
        self.assertEqual((rc, "MEMORIA" in out), (0, False))


if __name__ == "__main__":
    unittest.main()
