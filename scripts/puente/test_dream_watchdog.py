#!/usr/bin/env python3
# -*- coding: utf-8 -*-
import json
import unittest
from unittest.mock import patch, MagicMock
import dream_watchdog as W

class TestDreamWatchdog(unittest.TestCase):
    def test_reordenar_por_salud(self):
        modelos = ["openrouter|nemotron-ultra", "apinex|glm-5.3"]
        informe = {
            "pasarelas": [
                {"clave": "openrouter", "estado": "sin_cupo"},
                {"clave": "apinex", "estado": "escribe"}
            ]
        }
        ordenados = W.reordenar_por_salud(modelos, informe)
        self.assertEqual(ordenados[0], "apinex|glm-5.3")
        self.assertEqual(ordenados[1], "openrouter|nemotron-ultra")

    def test_es_utilizable(self):
        self.assertTrue(W.es_utilizable("escribe"))
        self.assertTrue(W.es_utilizable("lenta"))
        self.assertFalse(W.es_utilizable("sin_cupo"))
        self.assertFalse(W.es_utilizable("caida"))

if __name__ == "__main__":
    unittest.main()
