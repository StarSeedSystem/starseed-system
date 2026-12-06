#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Pruebas para módulo reserva_cuota.py.

Pruebas cubren: límite 0, valores negativos, justo en el borde de la reserva,
coste mayor que lo disponible, y resumen de varios papeles usando unittest.
"""
from __future__ import annotations
import unittest
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent.parent.parent / "scripts" / "puente"))
from reserva_cuota import disponible, puede_lanzar, resumen


class TestDisponible(unittest.TestCase):
    """Tests para la función disponible."""

    def test_limite_cero(self):
        """Cuando el límite es 0, la disponibilidad es 0."""
        result = disponible(limite=0, usado=0, reserva=0.20)
        self.assertEqual(result, 0.0)

    def test_valores_negativos(self):
        """Valores negativos deben lanzar ValueError."""
        with self.assertRaises(ValueError):
            disponible(limite=-1, usado=0)
        with self.assertRaises(ValueError):
            disponible(limite=10, usado=-1, reserva=0.20)
        with self.assertRaises(ValueError):
            disponible(limite=10, usado=0, reserva=-1)

    def test_justo_en_borde_reserva(self):
        """En el borde de la reserva, disponible calculado correctamente."""
        limite = 100
        usado = 80
        reserva = 0.20
        result = disponible(limite=limite, usado=usado, reserva=reserva)
        self.assertEqual(result, 0.0)

    def test_disponible_nunca_baja_de_cero(self):
        """Disponible nunca devuelve negativo."""
        result = disponible(limite=10, usado=9, reserva=0.20)
        self.assertGreaterEqual(result, 0.0)


class TestPuedeLanzar(unittest.TestCase):
    """Tests para la función puede_lanzar."""

    def test_coste_menor_que_disponible(self):
        """Coste menor que disponible devuelve True."""
        result, motivo = puede_lanzar(limite=100, usado=50, coste_estimado=20)
        self.assertTrue(result)
        self.assertIn("Se puede lanzar", motivo)

    def test_coste_mayor_que_disponible(self):
        """Coste mayor que disponible devuelve False con motivo."""
        result, motivo = puede_lanzar(limite=100, usado=85, coste_estimado=30)
        self.assertFalse(result)
        self.assertIn("excede disponible", motivo)

    def test_valores_negativos(self):
        """Valores negativos deben lanzar ValueError."""
        with self.assertRaises(ValueError):
            puede_lanzar(limite=-1, usado=0, coste_estimado=10)
        with self.assertRaises(ValueError):
            puede_lanzar(limite=10, usado=-1, coste_estimado=10)
        with self.assertRaises(ValueError):
            puede_lanzar(limite=10, usado=0, coste_estimado=-1)
        with self.assertRaises(ValueError):
            puede_lanzar(limite=10, usado=0, coste_estimado=5, reserva=-1)


class TestResumen(unittest.TestCase):
    """Tests para la función resumen."""

    def test_resumen_varios_papeles(self):
        """Resumen de varios papeles devuelve lista con datos correctos."""
        papeles = {"api": (100.0, 70.0), "almacen": (50.0, 45.0)}
        result = resumen(papeles)
        self.assertEqual(len(result), 2)
        api_data = next(p for p in result if p["papel"] == "api")
        self.assertEqual(api_data["limite"], 100.0)
        self.assertEqual(api_data["usado"], 70.0)
        self.assertEqual(api_data["disponible"], 10.0)
        self.assertAlmostEqual(api_data["porcentaje_usado"], 70.0, places=1)

    def test_resumen_aviso_bajo(self):
        """Aviso 'bajo' cuando disponible < 10% del límite."""
        papeles = {"api": (100.0, 89.0)}
        result = resumen(papeles)
        self.assertEqual(result[0]["aviso"], "bajo")

    def test_resumen_sin_aviso(self):
        """Sin aviso cuando disponible >= 10% del límite."""
        papeles = {"api": (100.0, 65.0)}
        result = resumen(papeles)
        self.assertIsNone(result[0]["aviso"])

    def test_resumen_limite_cero(self):
        """Resumen con límite 0 maneja división por cero."""
        papeles = {"api": (0.0, 0.0)}
        result = resumen(papeles)
        self.assertEqual(result[0]["porcentaje_usado"], 0.0)

    def test_resumen_valores_negativos(self):
        """Valores negativos deben lanzar ValueError."""
        with self.assertRaises(ValueError):
            resumen({"api": (-1.0, 0.0)})
        with self.assertRaises(ValueError):
            resumen({"api": (10.0, -1.0)})


if __name__ == "__main__":
    unittest.main()