"""Tests para la regla de reserva del 20%.

Tests TDD: primero se escribe una prueba que falle, luego se implementa.
"""
import importlib.util
import os
import unittest

DIR = os.path.dirname(os.path.abspath(__file__))


def _modulo():
    spec = importlib.util.spec_from_file_location(
        "reserve_cuota_mod", os.path.join(DIR, "reserva_cuota.py")
    )
    m = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(m)
    return m


class TestDisponible(unittest.TestCase):
    def test_devuelve_correcto_sin_reserva(self):
        m = _modulo()
        self.assertAlmostEqual(m.disponible(100, 20, 0), 80)

    def test_reserva_20_por_defecto(self):
        m = _modulo()
        self.assertAlmostEqual(m.disponible(100, 20, 0.20), 60)

    def test_nunca_baja_de_cero(self):
        m = _modulo()
        self.assertEqual(m.disponible(100, 10, 0.80), 10)
        self.assertEqual(m.disponible(10, 9.5, 0.80), 0)

    def test_limite_cero(self):
        m = _modulo()
        self.assertEqual(m.disponible(0, 0, 0), 0)

    def test_valores_negativos(self):
        m = _modulo()
        with self.assertRaises(ValueError):
            m.disponible(-10, 5)
        with self.assertRaises(ValueError):
            m.disponible(10, -5)
        with self.assertRaises(ValueError):
            m.disponible(10, 5, -0.1)


class TestPuede_lanzar(unittest.TestCase):
    def test_puede_lanzar_cuando_hay_hallaza(self):
        m = _modulo()
        puede, motivo = m.puede_lanzar(100, 20, 5)
        self.assertTrue(puede)

    def test_no_puede_lanzar_cuando_coste_excede_disponible(self):
        m = _modulo()
        puede, motivo = m.puede_lanzar(100, 20, 85)
        self.assertFalse(puede)
        self.assertIn("excede", motivo.lower())

    def test_justo_en_borde_de_reserva(self):
        m = _modulo()
        # Con límite 100, usado 20 y reserva del 20 %: disponible = 100 − 20 − 20 = 60.
        # Un coste IGUAL al disponible pasa (borde inclusivo); un céntimo más, no.
        puede, motivo = m.puede_lanzar(100, 20, 60)
        self.assertTrue(puede)
        puede, motivo = m.puede_lanzar(100, 20, 60.01)
        self.assertFalse(puede)

    def test_limite_cero(self):
        m = _modulo()
        puede, motivo = m.puede_lanzar(0, 0, 0)
        self.assertTrue(puede)

    def test_valores_negativos(self):
        m = _modulo()
        with self.assertRaises(ValueError):
            m.puede_lanzar(-100, 20, 10)


class TestResumen(unittest.TestCase):
    def test_resumen_varios_papeles(self):
        m = _modulo()
        papeles = {
            "vehiculos": (100.0, 20.0),
            "habitaciones": (50.0, 10.0),
        }
        r = m.resumen(papeles)
        self.assertEqual(len(r), 2)
        vehi = next(p for p in r if p["papel"] == "vehiculos")
        self.assertEqual(vehi["limite"], 100)
        self.assertEqual(vehi["usado"], 20)
        self.assertAlmostEqual(vehi["disponible"], 60)
        self.assertAlmostEqual(vehi["porcentaje_usado"], 20)

    def test_aviso_bajo_cuando_disponible_menor_del_10_porcento(self):
        m = _modulo()
        papeles = {"espacio": (100.0, 95.0)}
        r = m.resumen(papeles)
        self.assertEqual(r[0]["aviso"], "bajo")

    def test_sin_aviso_cuando_hay_capacidad_suficiente(self):
        m = _modulo()
        papeles = {"espacio": (100.0, 50.0)}
        r = m.resumen(papeles)
        self.assertIsNone(r[0]["aviso"])

    def test_valores_negativos(self):
        m = _modulo()
        with self.assertRaises(ValueError):
            m.resumen({"bad": (-10, 5)})


if __name__ == "__main__":
    unittest.main()