"""Pruebas para cloudroom_config.py (CAP1119)."""
from __future__ import annotations

import json
import os
import tempfile
import unittest
import sys

sys.path.insert(0, os.path.dirname(__file__))
import cloudroom_config as CC


class TestCloudroomConfig(unittest.TestCase):
    def test_verificar_estado_invalido(self):
        res = CC.verificar_configuracion({})
        self.assertFalse(res["ok"])
        self.assertIn("activo", res["motivo"])

    def test_verificar_estado_valido(self):
        res = CC.verificar_configuracion({"activo": True, "modelo": "gpt-5.6-luna"})
        self.assertTrue(res["ok"])
        self.assertEqual(res["modelo"], "gpt-5.6-luna")

    def test_cargar_y_guardar_config(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = os.path.join(tmp, "config.json")
            orig = CC.CONFIG_PATH
            CC.CONFIG_PATH = path
            try:
                CC.guardar_config({"activo": True, "modelo": "gpt-6-luna"})
                cfg = CC.cargar_config()
                self.assertTrue(cfg["activo"])
                self.assertEqual(cfg["modelo"], "gpt-6-luna")
            finally:
                CC.CONFIG_PATH = orig

    def test_activar_crea_configuracion_valida(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = os.path.join(tmp, "config.json")
            orig = CC.CONFIG_PATH
            CC.CONFIG_PATH = path
            try:
                res = CC.activar("gpt-6-luna")
                self.assertTrue(res["ok"])
                self.assertEqual(res["modelo"], "gpt-6-luna")
                cfg = CC.cargar_config()
                self.assertTrue(cfg["activo"])
            finally:
                CC.CONFIG_PATH = orig

