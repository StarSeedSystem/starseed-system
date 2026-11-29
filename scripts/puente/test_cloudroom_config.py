# -*- coding: utf-8 -*-
"""Pruebas de cloudroom_config: configuración y prueba de Cloudroom (CAP1119).
Todo puro: sin room-cli, sin red, sin disco real salvo tmp."""
import importlib.util
import json
import os
import sys
import tempfile
import unittest

RUTA = os.path.join(os.path.dirname(os.path.abspath(__file__)), "cloudroom_config.py")
ESPEC = importlib.util.spec_from_file_location("cloudroom_config", RUTA)
assert ESPEC is not None and ESPEC.loader is not None
CC = importlib.util.module_from_spec(ESPEC)
sys.modules["cloudroom_config"] = CC
ESPEC.loader.exec_module(CC)


class ConfiguracionPiTest(unittest.TestCase):
    """La config de modelos de Pi (config/cloudroom-pi-modelos.json)."""

    def test_crea_config_con_modelos_claves_y_simultaneos(self):
        cfg = CC.configurar_pi({})
        self.assertIn("modelos", cfg)
        self.assertIn("claves", cfg)
        self.assertIn("simultaneos", cfg)
        # Modelos esperados (de setup-nube.sh y CRM1024J/K)
        esperados = {
            "nvidia/z-ai/glm-5.3",
            "xkiro/qwen/qwen3-coder-plus:free",
            "xkiro/minimax/minimax-m3:free",
            "xkiro/qwen/qwen3.8-max:free",
            "gemini/gemini-3.6-flash",
            "mistral/devstral-medium-latest",
        }
        self.assertEqual(set(cfg["modelos"]), esperados)
        # Claves: solo nombres de variables de entorno
        self.assertEqual(cfg["claves"], {
            "nvidia": "NVIDIA_API_KEY",
            "xkiro": "XKIRO_API_KEY",
            "gemini": "GEMINI_API_KEY",
            "mistral": "MISTRAL_API_KEY",
        })
        # Simultaneos: topes por proveedor gratuito (CRM1024K)
        self.assertEqual(cfg["simultaneos"], {
            "nvidia": 2,
            "xkiro": 2,
            "gemini": 1,
            "mistral": 1,
        })

    def test_no_pisa_otros_campos(self):
        original = {"_nota": "mi nota", "modelos": ["viejo"], "extra": "campo"}
        cfg = CC.configurar_pi(original)
        self.assertEqual(cfg["_nota"], "mi nota")
        self.assertEqual(cfg["extra"], "campo")
        self.assertEqual(set(cfg["modelos"]), {
            "nvidia/z-ai/glm-5.3",
            "xkiro/qwen/qwen3-coder-plus:free",
            "xkiro/minimax/minimax-m3:free",
            "xkiro/qwen/qwen3.8-max:free",
            "gemini/gemini-3.6-flash",
            "mistral/devstral-medium-latest",
        })

    def test_es_idempotente(self):
        una = CC.configurar_pi({})
        dos = CC.configurar_pi(una)
        self.assertEqual(una, dos)

    def test_no_toca_el_dict_original(self):
        original = {}
        CC.configurar_pi(original)
        self.assertEqual(original, {})

    def test_no_escribe_claves_en_claro(self):
        texto = json.dumps(CC.configurar_pi({}), ensure_ascii=False)
        self.assertNotIn("sk-", texto)
        self.assertNotIn("NVIDIA_API_KEY=", texto)
        self.assertNotIn("XKIRO_API_KEY=", texto)
        self.assertNotIn("GEMINI_API_KEY=", texto)
        self.assertNotIn("MISTRAL_API_KEY=", texto)


class VerificarPiTest(unittest.TestCase):
    """Verificación de la config de Pi."""

    def test_vacio_no_esta_configurado(self):
        r = CC.verificar_pi({})
        self.assertFalse(r["configurado"])
        self.assertEqual(set(r["faltan_modelos"]), {
            "nvidia/z-ai/glm-5.3",
            "xkiro/qwen/qwen3-coder-plus:free",
            "xkiro/minimax/minimax-m3:free",
            "xkiro/qwen/qwen3.8-max:free",
            "gemini/gemini-3.6-flash",
            "mistral/devstral-medium-latest",
        })
        self.assertEqual(set(r["faltan_claves"]), {"NVIDIA_API_KEY", "XKIRO_API_KEY", "GEMINI_API_KEY", "MISTRAL_API_KEY"})

    def test_completo_esta_configurado(self):
        r = CC.verificar_pi(CC.configurar_pi({}))
        self.assertTrue(r["configurado"])
        self.assertEqual(r["faltan_modelos"], [])
        self.assertEqual(r["faltan_claves"], [])

    def test_detecta_modelo_que_falta(self):
        cfg = CC.configurar_pi({})
        cfg["modelos"].remove("nvidia/z-ai/glm-5.3")
        r = CC.verificar_pi(cfg)
        self.assertFalse(r["configurado"])
        self.assertIn("nvidia/z-ai/glm-5.3", r["faltan_modelos"])

    def test_detecta_clave_que_falta(self):
        cfg = CC.configurar_pi({})
        del cfg["claves"]["nvidia"]
        r = CC.verificar_pi(cfg)
        self.assertFalse(r["configurado"])
        self.assertIn("NVIDIA_API_KEY", r["faltan_claves"])


class ClavesTest(unittest.TestCase):
    """Comprobación de claves disponibles (solo nombres, nunca valores)."""

    def test_clave_por_entorno(self):
        env = {"NVIDIA_API_KEY": "valor", "XKIRO_API_KEY": "  "}
        self.assertTrue(CC.clave_disponible("NVIDIA_API_KEY", env))
        self.assertFalse(CC.clave_disponible("XKIRO_API_KEY", env))
        self.assertFalse(CC.clave_disponible("GEMINI_API_KEY", env))

    def test_claves_de_pi(self):
        cfg = CC.configurar_pi({})
        env = {"NVIDIA_API_KEY": "x", "XKIRO_API_KEY": "x", "GEMINI_API_KEY": "", "MISTRAL_API_KEY": "x"}
        faltan = CC.claves_faltantes_pi(cfg, env)
        self.assertEqual(faltan, ["GEMINI_API_KEY"])


class ArchivoTest(unittest.TestCase):
    """Lectura y escritura atómica de JSON."""

    def test_leer_inexistente_es_vacio(self):
        with tempfile.TemporaryDirectory() as carpeta:
            self.assertEqual(CC.leer_archivo(os.path.join(carpeta, "no.json")), {})

    def test_leer_roto_es_none(self):
        with tempfile.TemporaryDirectory() as carpeta:
            ruta = os.path.join(carpeta, "pi.json")
            with open(ruta, "w", encoding="utf-8") as f:
                f.write("{no es json")
            self.assertIsNone(CC.leer_archivo(ruta))

    def test_escribir_crea_directorios_y_se_lee(self):
        with tempfile.TemporaryDirectory() as carpeta:
            ruta = os.path.join(carpeta, "sub", "cloudroom-pi-modelos.json")
            CC.escribir_atomico(ruta, CC.configurar_pi({}))
            leido = CC.leer_archivo(ruta)
            self.assertIsNotNone(leido)
            self.assertTrue(CC.verificar_pi(leido)["configurado"])


class ConfiguracionCompletaTest(unittest.TestCase):
    """Configuración completa: Pi + validación de claves en la nube (simulada)."""

    def test_configurar_y_verificar_completo(self):
        """configurar() devuelve la config completa y verificar() la valida."""
        cfg = CC.configurar({})
        self.assertIn("pi", cfg)
        self.assertTrue(CC.verificar(cfg)["ok"])

    def test_configurar_es_idempotente(self):
        una = CC.configurar({})
        dos = CC.configurar(una)
        self.assertEqual(una, dos)


if __name__ == "__main__":
    unittest.main()