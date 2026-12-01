"""DIR1201E: «visto» como texto no rompe la búsqueda de capacidad."""
import os
import sys
import time
import unittest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import buscar_capacidad as B  # noqa: E402


class TestEpoca(unittest.TestCase):
    def test_texto_con_fecha(self):
        t = B._epoca("2026-11-30 11:09:46")
        self.assertEqual(time.strftime("%Y-%m-%d %H:%M:%S", time.localtime(t)), "2026-11-30 11:09:46")

    def test_iso(self):
        self.assertGreater(B._epoca("2026-11-30T11:09:46"), 0)

    def test_numero_y_vacio(self):
        self.assertEqual(B._epoca(123.5), 123.5)
        self.assertEqual(B._epoca("123.5"), 123.5)
        self.assertEqual(B._epoca(None), 0.0)
        self.assertEqual(B._epoca("basura"), 0.0)


if __name__ == "__main__":
    unittest.main()


class TestCandado(unittest.TestCase):
    def test_constante_definida(self):
        self.assertGreater(B.RESULTADO_VIGENTE_S, 0)
