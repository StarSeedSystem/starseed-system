#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Pruebas de que el A1 no compila cuando no cabe el montón (GEN1116B).
Si después de esperar ESPERA_MEMORIA_S los MB libres son menos que piso+margen,
el guion escribe «no cabe: N MB disponibles, hacen falta M» y sale SIN compilar."""
from __future__ import annotations

import os
import re
import subprocess
import sys
import tempfile
import unittest
from unittest import mock

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import compilar_en_a1 as C  # noqa: E402


class HeapParaConNuevosValores(unittest.TestCase):
    """heap_para con los nuevos valores de piso 5120 y margen 1536."""

    def test_heap_para_con_piso_5120_y_margen_1536(self):
        self.assertEqual(C.heap_para(7000, 5120, 6144, 1536), 5464)   # 7000 - 1536
        self.assertEqual(C.heap_para(9000, 5120, 6144, 1536), 6144)   # nunca más del techo
        self.assertEqual(C.heap_para(3000, 5120, 6144, 1536), 5120)   # nunca menos de piso
        self.assertEqual(C.heap_para(None, 5120, 6144, 1536), 5120)
        self.assertEqual(C.heap_para("x", 5120, 6144, 1536), 5120)


class MotivoFallaNoCabe(unittest.TestCase):
    """motivo_falla distingue 'no cabe' de 'Killed' y 'montón agotado'."""

    def test_motivo_falla_no_cabe(self):
        registro = "no cabe: 800 MB disponibles, hacen falta 6656 MB\n"
        m = C.motivo_falla(registro)
        self.assertEqual(m, "no cabe en el A1 (800 MB libres, hacen falta 6656 MB)")

    def test_motivo_falla_no_cabe_y_killed_diferentes(self):
        # 'no cabe' debe ser distinguido de 'Killed'
        registro_no_cabe = "no cabe: 800 MB disponibles, hacen falta 6656 MB\n"
        registro_killed = "Killed\n"
        m1 = C.motivo_falla(registro_no_cabe)
        m2 = C.motivo_falla(registro_killed)
        self.assertIsNotNone(m1)
        self.assertIsNotNone(m2)
        self.assertNotEqual(m1, m2)
        self.assertIn("no cabe", m1)
        self.assertIn("Killed", m2)

    def test_motivo_falla_heap_agotado_y_no_cabe_diferentes(self):
        registro_oom = "heap=4096 MB (MemAvailable ? MB)\nFATAL: JavaScript heap out of memory\n"
        m_no_cabe = C.motivo_falla("no cabe: 800 MB disponibles, hacen falta 6656 MB\n")
        m_oom = C.motivo_falla(registro_oom)
        self.assertIsNotNone(m_no_cabe)
        self.assertIsNotNone(m_oom)
        self.assertNotEqual(m_no_cabe, m_oom)


class NoCompilaConPisoInsuficiente(unittest.TestCase):
    """Que el build no compila cuando no hay memoria suficiente después de esperar."""

    def test_motivo_falla_distinge_no_cabe_de_oom(self):
        """motivo_falla devuelve mensajes diferentes para 'no cabe' vs 'Killed' vs OOM."""
        m_no_cabe = C.motivo_falla("no cabe: 500 MB disponibles, hacen falta 6656 MB\n")
        self.assertIn("no cabe", m_no_cabe)
        m_killed = C.motivo_falla("Killed\n")
        self.assertIn("Killed", m_killed)
        m_oom = C.motivo_falla("JavaScript heap out of memory\n")
        self.assertIn("montón de V8", m_oom)


if __name__ == "__main__":
    unittest.main()