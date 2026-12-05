"""Prueba de reuso de hilos en Cloudroom (CLR1201Q-d2 parte 2 de 2).
Prueba: clasificar errores 404/410/429/"No API key", actualizar modelo + tell.
Sin room-cli real, sin red, sin disco: todo puro con mocks.
"""
import json
import os
import sys
import unittest
from unittest.mock import MagicMock, patch

sys.path.insert(0, os.path.dirname(__file__))
import cloudroom_modelos as CM  # noqa: E402

AHORA = 1_800_000_000.0
DIA = 86400


class TestClasificarErrores(unittest.TestCase):
    """Pruebas de clasificación de errores (404, 410, 429, No API key) según hechos del 01-12."""

    def test_error_404_model_retired_mueve_a_retirados(self):
        """Error 404 model_retired → el modelo debe moverse a _retirados automáticamente."""
        err = "HTTP 404: model_retired - minimax-m3:free no longer available"
        r = CM.clasificar_error(err)
        self.assertEqual(r["tipo"], "retirado")
        self.assertTrue(r["reintentar"])
        self.assertIn("retirado", r["motivo"])

    def test_error_404_xkiro_minimax_mueve_a_retirados(self):
        """Error 404 de xkiro/minimax/minimax-m3:free → se mueve a _retirados."""
        err = 'xkiro 404 model_retired "free_token_quota" daily'
        r = CM.clasificar_error(err)
        self.assertEqual(r["tipo"], "retirado")

    def test_error_410_end_of_life_mueve_a_retirados(self):
        """Error 410 end of life → el modelo debe moverse a _retirados."""
        err = "HTTP 410: end of life - nvidia/z-ai/glm-5.3 retired"
        r = CM.clasificar_error(err)
        self.assertEqual(r["tipo"], "retirado")
        self.assertTrue(r["reintentar"])
        self.assertIn("fin de vida", r["motivo"])

    def test_error_410_nim_glm_5_3_mueve_a_retirados(self):
        """Error 410 de NIM glm-5.3 → se mueve a _retirados."""
        err = "NIM 410 end of life 2026-10-28 (visto 2026-12-01)"
        r = CM.clasificar_error(err)
        self.assertEqual(r["tipo"], "retirado")

    def test_error_429_free_token_quota_aparta_proveedor(self):
        """Error 429 free_token_quota → apartar ese proveedor hasta el día siguiente."""
        err = "HTTP 429: free_token_quota - daily limit reached for xkiro"
        r = CM.clasificar_error(err)
        self.assertEqual(r["tipo"], "cupo")
        self.assertTrue(r["reintentar"])
        self.assertIn("cupo", r["motivo"])

    def test_error_429_too_many_requests(self):
        """Error 429 Too Many Requests → clasificar como cupo."""
        err = "429 Too Many Requests"
        r = CM.clasificar_error(err)
        self.assertEqual(r["tipo"], "cupo")

    def test_error_no_api_key_found_aparta_proveedor(self):
        """'No API key found for gemini' → apartar el proveedor y avisar en el canal principal."""
        err = "Error: No API key found for gemini"
        r = CM.clasificar_error(err)
        self.assertEqual(r["tipo"], "clave")
        self.assertFalse(r["reintentar"])
        self.assertIn("clave", r["motivo"])

    def test_error_missing_or_malformed_api_key(self):
        """Error 401 Missing or malformed API key → clasificar como error de clave."""
        err = "HTTP 401: Missing or malformed API key"
        r = CM.clasificar_error(err)
        self.assertEqual(r["tipo"], "clave")
        self.assertFalse(r["reintentar"])

    def test_error_desconocido_no_reintenta(self):
        """Error desconocido no reintentar."""
        err = "TypeError: Cannot read property of undefined"
        r = CM.clasificar_error(err)
        self.assertEqual(r["tipo"], "otro")
        self.assertFalse(r["reintentar"])

    def test_error_timeout_no_reintenta(self):
        """TimeoutExpired no es un error de cupo/modelo, no se reintenta por eso."""
        err = "TimeoutExpired"
        r = CM.clasificar_error(err)
        self.assertEqual(r["tipo"], "otro")
        self.assertFalse(r["reintentar"])


class TestModelosRetiradosEnConfig(unittest.TestCase):
    """Verifica que los modelos retirados según hechos del 01-12 están en _retirados."""

    def test_minimax_m3_free_en_retirados(self):
        """xkiro/minimax/minimax-m3:free está retirado (404 model_retired 2026-12-01)."""
        config = CM._config_pi()
        self.assertIn("_retirados", config)
        self.assertIn("xkiro/minimax/minimax-m3:free", config["_retirados"])

    def test_nvidia_z_ai_glm_5_3_en_retirados(self):
        """nvidia/z-ai/glm-5.3 está retirado (NIM 410 fin de vida 2026-10-28)."""
        config = CM._config_pi()
        self.assertIn("_retirados", config)
        self.assertIn("nvidia/z-ai/glm-5.3", config["_retirados"])

    def test_nemotron_3_super_en_retirados(self):
        """nvidia/nvidia/nemotron-3-super-120b-a12b está retirado (404 Function not found)."""
        config = CM._config_pi()
        self.assertIn("_retirados", config)
        self.assertIn("nvidia/nvidia/nemotron-3-super-120b-a12b", config["_retirados"])

    def test_kimi_k3_en_retirados(self):
        """nvidia/moonshotai/kimi-k3 está retirado (NIM 410 fin de vida 2026-10-15)."""
        config = CM._config_pi()
        self.assertIn("_retirados", config)
        self.assertIn("nvidia/moonshotai/kimi-k3", config["_retirados"])


class TestModelosGratisDisponibles(unittest.TestCase):
    """Verifica que los modelos gratuitos disponibles están en la config."""

    def test_minimax_m3_1_flash_en_modelos(self):
        """nvidia/minimaxai/minimax-m3.1-flash está en modelos y probado."""
        config = CM._config_pi()
        self.assertIn("modelos", config)
        modelos = config["modelos"]
        # Verificar que minimax-m3.1-flash está en la lista
        self.assertTrue(any("minimax-m3.1-flash" in m for m in modelos))

    def test_estado_nube_disponible_para_probar(self):
        """Verifica que los modelos probados pueden ser usados cuando hay cupo."""
        config = CM._config_pi()
        probado = config.get("_probado", {})
        self.assertIn("nvidia/minimaxai/minimax-m3.1-flash", probado)


if __name__ == "__main__":
    unittest.main()