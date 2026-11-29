# -*- coding: utf-8 -*-
"""Pruebas de opencode-zen_config: el proveedor Zen se añade sin pisar lo demás."""

import importlib.util
import json
import os
import sys
import unittest

RUTA = os.path.join(os.path.dirname(os.path.abspath(__file__)), "opencode-zen_config.py")
ESPEC = importlib.util.spec_from_file_location("opencode_zen_config", RUTA)
ZEN = importlib.util.module_from_spec(ESPEC)
sys.modules["opencode_zen_config"] = ZEN
ESPEC.loader.exec_module(ZEN)


class TestBloque(unittest.TestCase):
    def test_solo_modelos_gratuitos(self):
        for m in ZEN.MODELOS_ZEN_GRATIS:
            self.assertTrue(m.endswith("-free") or m == "big-pickle", m)

    def test_bloque_apunta_a_zen(self):
        self.assertEqual(ZEN.config_zen()["options"]["baseURL"], "https://opencode.ai/zen/v1")

    def test_clave_por_nombre_nunca_por_valor(self):
        self.assertEqual(ZEN.config_zen()["options"]["apiKey"], "{env:OPENCODE_API_KEY}")

    def test_incluye_todos_los_modelos(self):
        modelos = ZEN.config_zen()["models"]
        for m in ZEN.MODELOS_ZEN_GRATIS:
            self.assertIn(m, modelos)


class TestFusionar(unittest.TestCase):
    def test_config_vacia_estrena_proveedor(self):
        r = ZEN.fusionar({})
        self.assertIn("glm-5.3-flash-free", r["provider"]["opencode"]["models"])

    def test_no_pisa_otros_proveedores(self):
        base = {"provider": {"groq": {"options": {"apiKey": "{env:GROQ_API_KEY}"}}}}
        r = ZEN.fusionar(base)
        self.assertEqual(r["provider"]["groq"], base["provider"]["groq"])

    def test_no_muta_la_entrada(self):
        base = {"provider": {}}
        ZEN.fusionar(base)
        self.assertEqual(base, {"provider": {}})

    def test_es_idempotente(self):
        self.assertEqual(ZEN.fusionar(ZEN.fusionar({})), ZEN.fusionar({}))

    def test_respeta_modelos_que_ya_tenia(self):
        base = {"provider": {"opencode": {"models": {"propio": {"name": "Propio"}}}}}
        modelos = ZEN.fusionar(base)["provider"]["opencode"]["models"]
        self.assertIn("propio", modelos)
        self.assertIn("big-pickle", modelos)

    def test_respeta_la_clave_ya_puesta(self):
        base = {"provider": {"opencode": {"options": {"apiKey": "{env:OTRA_CLAVE}"}}}}
        r = ZEN.fusionar(base)
        self.assertEqual(r["provider"]["opencode"]["options"]["apiKey"], "{env:OTRA_CLAVE}")

    def test_json_serializable(self):
        json.dumps(ZEN.fusionar({}))


class TestEstado(unittest.TestCase):
    def test_vacio_no_esta_listo(self):
        e = ZEN.estado({})
        self.assertFalse(e["listo"])
        self.assertEqual(len(e["faltan"]), len(ZEN.MODELOS_ZEN_GRATIS))

    def test_tras_fusionar_esta_listo(self):
        e = ZEN.estado(ZEN.fusionar({}))
        self.assertTrue(e["listo"])
        self.assertEqual(e["faltan"], [])

    def test_detecta_proveedor_llamado_zen(self):
        self.assertTrue(ZEN.tiene_zen({"provider": {"zen": {}}}))

    def test_faltan_solo_las_que_no_estan(self):
        base = {"provider": {"opencode": {"models": {"big-pickle": {"name": "x"}}}}}
        faltan = ZEN.faltan_modelos(base)
        self.assertNotIn("big-pickle", faltan)
        self.assertIn("glm-5.3-flash-free", faltan)


if __name__ == "__main__":
    unittest.main()
