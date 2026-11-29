# -*- coding: utf-8 -*-
"""Pruebas de opencode-zen_config: configuración pura, idempotente y sin claves."""
import importlib.util
import json
import os
import sys
import tempfile
import unittest

RUTA = os.path.join(os.path.dirname(os.path.abspath(__file__)), "opencode-zen_config.py")
ESPEC = importlib.util.spec_from_file_location("opencode_zen_config", RUTA)
assert ESPEC is not None and ESPEC.loader is not None
Z = importlib.util.module_from_spec(ESPEC)
sys.modules["opencode_zen_config"] = Z
ESPEC.loader.exec_module(Z)


class ConfigurarTest(unittest.TestCase):
    def test_crea_proveedor_opencode_con_los_cuatro_gratuitos(self):
        cfg = Z.configurar({})
        prov = cfg["provider"]["opencode"]
        for modelo in Z.MODELOS_ZEN:
            self.assertIn(modelo, prov["models"])

    def test_no_pisa_otros_proveedores_ni_modelos(self):
        original = {
            "provider": {
                "nvidia": {
                    "options": {"apiKey": "{env:NVIDIA_API_KEY}"},
                    "models": {"kimi": {"name": "kimi"}},
                }
            },
            "theme": "noche",
        }
        cfg = Z.configurar(original)
        self.assertEqual(cfg["provider"]["nvidia"], original["provider"]["nvidia"])
        self.assertEqual(cfg["theme"], "noche")
        self.assertIn("opencode", cfg["provider"])

    def test_es_idempotente(self):
        una = Z.configurar({})
        dos = Z.configurar(una)
        self.assertEqual(una, dos)

    def test_no_toca_el_dict_original(self):
        original = {}
        Z.configurar(original)
        self.assertEqual(original, {})

    def test_solo_modelos_gratuitos(self):
        modelos = Z.configurar({})["provider"]["opencode"]["models"]
        for modelo in modelos:
            self.assertTrue(modelo.endswith("-free") or modelo == "big-pickle", modelo)

    def test_no_escribe_claves_en_claro(self):
        texto = json.dumps(Z.configurar({}), ensure_ascii=False)
        self.assertNotIn("sk-", texto)
        self.assertNotIn("OPENCODE_API_KEY=", texto)


class VerificarTest(unittest.TestCase):
    def test_vacio_no_esta_configurado(self):
        r = Z.verificar({})
        self.assertFalse(r["configurado"])
        self.assertEqual(r["faltan"], list(Z.MODELOS_ZEN))

    def test_completo_esta_configurado(self):
        r = Z.verificar(Z.configurar({}))
        self.assertTrue(r["configurado"])
        self.assertEqual(r["faltan"], [])

    def test_detecta_un_modelo_que_falta(self):
        cfg = Z.configurar({})
        del cfg["provider"]["opencode"]["models"]["big-pickle"]
        r = Z.verificar(cfg)
        self.assertFalse(r["configurado"])
        self.assertEqual(r["faltan"], ["big-pickle"])


class ClaveTest(unittest.TestCase):
    def test_clave_por_entorno(self):
        self.assertTrue(Z.clave_disponible({"OPENCODE_API_KEY": "x"}, {}))
        self.assertFalse(Z.clave_disponible({"OPENCODE_API_KEY": "  "}, {}))

    def test_clave_por_auth_de_opencode(self):
        self.assertTrue(Z.clave_disponible({}, {"opencode": {"type": "api"}}))
        self.assertFalse(Z.clave_disponible({}, {"anthropic": {}}))


class ArchivoTest(unittest.TestCase):
    def test_leer_inexistente_es_vacio(self):
        with tempfile.TemporaryDirectory() as carpeta:
            self.assertEqual(Z.leer_archivo(os.path.join(carpeta, "no.json")), {})

    def test_leer_roto_es_none(self):
        with tempfile.TemporaryDirectory() as carpeta:
            ruta = os.path.join(carpeta, "opencode.json")
            with open(ruta, "w", encoding="utf-8") as f:
                f.write("{no es json")
            self.assertIsNone(Z.leer_archivo(ruta))

    def test_escribir_crea_directorios_y_se_lee(self):
        with tempfile.TemporaryDirectory() as carpeta:
            ruta = os.path.join(carpeta, "sub", "opencode.json")
            Z.escribir_atomico(ruta, Z.configurar({}))
            leido = Z.leer_archivo(ruta)
            self.assertIsNotNone(leido)
            self.assertTrue(Z.verificar(leido)["configurado"])


if __name__ == "__main__":
    unittest.main()
