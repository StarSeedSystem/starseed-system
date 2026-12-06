#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Pruebas de la calculadora de reserva de cuota (CRC1202).

Regla de la flota (memory/orquestacion-economica.md §5bis): el 20 % de cada
cuota es reserva y nunca se gasta.
"""

import sys
import unittest
from pathlib import Path

RAIZ = Path(__file__).resolve().parents[2]
if str(RAIZ / "scripts" / "puente") not in sys.path:
    sys.path.insert(0, str(RAIZ / "scripts" / "puente"))

import reserva_cuota as RC  # noqa: E402


class TestReservaCuota(unittest.TestCase):
    """Pruebas del módulo puro reserva_cuota."""

    def test_justo_en_el_borde_de_la_reserva(self):
        """Al agotarse la parte gastable no queda nada disponible."""
        self.assertAlmostEqual(RC.disponible(100.0, 80.0), 0.0)
        self.assertAlmostEqual(RC.disponible(100.0, 79.0), 1.0)

    def test_coste_mayor_que_lo_disponible(self):
        """Un coste que no cabe se rechaza y no toca la reserva."""
        permite, motivo = RC.puede_lanzar(100.0, 80.0, 1.0)
        self.assertFalse(permite)
        self.assertIn("reserva", motivo)

    def test_coste_que_cabe(self):
        """Un coste menor que lo disponible se acepta con su motivo en español."""
        permite, motivo = RC.puede_lanzar(100.0, 20.0, 30.0)
        self.assertTrue(permite)
        self.assertIn("disponibles", motivo)

    def test_limite_cero(self):
        """Sin límite no hay nada que lanzar."""
        self.assertEqual(RC.disponible(0.0, 0.0), 0.0)
        permite, motivo = RC.puede_lanzar(0.0, 0.0, 0.0)
        self.assertFalse(permite)
        self.assertIn("límite", motivo)

    def test_lo_disponible_nunca_baja_de_cero(self):
        """Si se gastó más que el límite, lo disponible se queda en 0."""
        self.assertEqual(RC.disponible(100.0, 500.0), 0.0)

    def test_valores_negativos_levantan_value_error(self):
        """Las entradas negativas o una reserva inválida se rechazan."""
        with self.assertRaises(ValueError):
            RC.disponible(-1.0, 0.0)
        with self.assertRaises(ValueError):
            RC.disponible(100.0, -1.0)
        with self.assertRaises(ValueError):
            RC.disponible(100.0, 0.0, -0.1)
        with self.assertRaises(ValueError):
            RC.disponible(100.0, 0.0, 1.5)
        with self.assertRaises(ValueError):
            RC.puede_lanzar(100.0, 0.0, -1.0)

    def test_resumen_de_varios_papeles(self):
        """El resumen trae una fila por papel y avisa cuando lo disponible es bajo."""
        filas = RC.resumen(
            {
                "escritor": (100.0, 20.0),
                "revisor": (100.0, 95.0),
                "director": (100.0, 50.0),
            }
        )
        self.assertEqual(len(filas), 3)
        escritor, revisor, director = filas
        self.assertEqual(escritor["papel"], "escritor")
        self.assertAlmostEqual(escritor["limite"], 100.0)
        self.assertAlmostEqual(escritor["usado"], 20.0)
        self.assertAlmostEqual(escritor["disponible"], 60.0)
        self.assertAlmostEqual(escritor["porcentaje_usado"], 20.0)
        self.assertEqual(escritor["aviso"], "")
        self.assertAlmostEqual(revisor["disponible"], 0.0)
        self.assertAlmostEqual(revisor["porcentaje_usado"], 95.0)
        self.assertEqual(revisor["aviso"], "bajo")
        self.assertAlmostEqual(director["disponible"], 30.0)
        self.assertEqual(director["aviso"], "")

    def test_resumen_rechaza_entradas_negativas(self):
        """Un papel con números negativos no pasa el resumen."""
        with self.assertRaises(ValueError):
            RC.resumen({"escritor": (100.0, -1.0)})


if __name__ == "__main__":
    unittest.main()
