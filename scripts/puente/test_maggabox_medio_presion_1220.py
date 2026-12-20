# -*- coding: utf-8 -*-
"""Pruebas puras de la presión de la Maggabox (SAL1220A). Sin red ni ssh real."""
import os
import sys
import unittest
from unittest import mock

sys.path.insert(0, os.path.dirname(__file__))
import maggabox_medio as M

PRESION = M.agentes_segun_presion


class TestAgentesSegunPresion(unittest.TestCase):
    def test_memoria_critica_cero(self):
        n, motivo = PRESION(173, 2560, 14.0, 4, 1)
        self.assertEqual(n, 0)
        self.assertIn("173 MB libres", motivo)
        self.assertIn("2,5 GB de intercambio", motivo)

    def test_intercambio_alto_cero(self):
        n, _ = PRESION(3000, 2100, 0.5, 4, 0)
        self.assertEqual(n, 0)

    def test_carga_alta_cero(self):
        n, motivo = PRESION(3000, 0, 8.5, 4, 0)
        self.assertEqual(n, 0)
        self.assertIn("carga", motivo)

    def test_justa_permite_uno_si_no_hay_ninguno(self):
        self.assertEqual(PRESION(2000, 0, 0.5, 4, 0)[0], 1)
        self.assertEqual(PRESION(3000, 1500, 0.5, 4, 0)[0], 1)

    def test_justa_no_arranca_segundo(self):
        n, _ = PRESION(2000, 0, 0.5, 4, 1)
        self.assertEqual(n, 0)

    def test_holgada_tope_dos(self):
        self.assertEqual(PRESION(3500, 100, 1.0, 4, 0)[0], 2)
        self.assertEqual(PRESION(3500, 100, 1.0, 4, 1)[0], 1)
        self.assertEqual(PRESION(3500, 100, 1.0, 4, 2)[0], 0)


class TestAgentesDisponiblesUsaPresion(unittest.TestCase):
    def test_ignora_cache_si_presion_manda_menos(self):
        def falso(args, timeout=15):
            if args[:1] == ["cat"] and "meminfo" in args[-1]:
                return 0, "MemAvailable:  177000 kB\nSwapTotal: 4194304 kB\nSwapFree: 1572864 kB\n"
            if args[:1] == ["cat"] and "loadavg" in args[-1]:
                return 0, "14.00 10.00 8.00 3/400 123\n"
            if args[:1] == ["cat"]:
                return 0, "2\n"
            if args[:1] == ["nproc"]:
                return 0, "4\n"
            if args[:1] == ["pgrep"]:
                return 0, "1\n"
            return 1, ""
        with mock.patch.object(M, "_ssh_cmd", falso):
            r = M.agentes_disponibles()
        self.assertEqual(r["disponibles"], 0)
        self.assertIn("va justa", r["motivo"])


if __name__ == "__main__":
    unittest.main()
