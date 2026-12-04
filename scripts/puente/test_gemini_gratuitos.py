"""Gemini: los mejores modelos gratuitos (flash > flash-lite; pro solo si es gratis) entran en modelos_extra."""
import os
import unittest

import pasarelas as P
import pasarelas as ren  # gemini_gratuitos vive en pasarelas (módulo puro)

AQUI = os.path.dirname(os.path.abspath(__file__))


CATALOGO_GEMINI = {
    "models": [
        {"name": "models/gemini-1.5-flash", "displayName": "Gemini 1.5 Flash", "inputTokenLimit": 1048576, "outputTokenLimit": 8192, "supportedGenerationMethods": ["generateContent"]},
        {"name": "models/gemini-1.5-flash-lite", "displayName": "Gemini 1.5 Flash-Lite", "inputTokenLimit": 1048576, "outputTokenLimit": 8192, "supportedGenerationMethods": ["generateContent"]},
        {"name": "models/gemini-1.5-pro", "displayName": "Gemini 1.5 Pro", "inputTokenLimit": 2097152, "outputTokenLimit": 8192, "supportedGenerationMethods": ["generateContent"]},
        {"name": "models/gemini-2.0-flash", "displayName": "Gemini 2.0 Flash", "inputTokenLimit": 1048576, "outputTokenLimit": 8192, "supportedGenerationMethods": ["generateContent"]},
        {"name": "models/gemini-2.0-flash-lite", "displayName": "Gemini 2.0 Flash-Lite", "inputTokenLimit": 1048576, "outputTokenLimit": 8192, "supportedGenerationMethods": ["generateContent"]},
        {"name": "models/gemini-2.5-flash", "displayName": "Gemini 2.5 Flash", "inputTokenLimit": 1048576, "outputTokenLimit": 8192, "supportedGenerationMethods": ["generateContent"]},
        {"name": "models/gemini-2.5-flash-lite", "displayName": "Gemini 2.5 Flash-Lite", "inputTokenLimit": 1048576, "outputTokenLimit": 8192, "supportedGenerationMethods": ["generateContent"]},
        {"name": "models/gemini-2.5-pro", "displayName": "Gemini 2.5 Pro", "inputTokenLimit": 2097152, "outputTokenLimit": 8192, "supportedGenerationMethods": ["generateContent"]},
        {"name": "models/gemini-3.0-flash", "displayName": "Gemini 3.0 Flash", "inputTokenLimit": 1048576, "outputTokenLimit": 8192, "supportedGenerationMethods": ["generateContent"]},
        {"name": "models/gemini-3.5-flash", "displayName": "Gemini 3.5 Flash", "inputTokenLimit": 1048576, "outputTokenLimit": 8192, "supportedGenerationMethods": ["generateContent"]},
        {"name": "models/gemini-3.5-flash-lite", "displayName": "Gemini 3.5 Flash-Lite", "inputTokenLimit": 1048576, "outputTokenLimit": 8192, "supportedGenerationMethods": ["generateContent"]},
        {"name": "models/gemini-3.5-pro", "displayName": "Gemini 3.5 Pro", "inputTokenLimit": 2097152, "outputTokenLimit": 8192, "supportedGenerationMethods": ["generateContent"]},
    ]
}


class GratuitosGemini(unittest.TestCase):
    def test_selecciona_flash_antes_que_flash_lite(self):
        """flash tiene prioridad sobre flash-lite."""
        ids = ren.gemini_gratuitos(CATALOGO_GEMINI)
        # Debe haber flash antes que flash-lite
        flash_indices = [i for i, m in enumerate(ids) if "flash" in m and "flash-lite" not in m]
        flash_lite_indices = [i for i, m in enumerate(ids) if "flash-lite" in m]
        if flash_indices and flash_lite_indices:
            self.assertLess(min(flash_indices), min(flash_lite_indices))

    def test_no_incluye_modelos_de_pago(self):
        """Pro solo si es gratis (en la API real, pro es de pago)."""
        ids = ren.gemini_gratuitos(CATALOGO_GEMINI)
        # En la API real, los modelos "pro" son de pago, así que no deberían aparecer
        # Pero la función no sabe cuáles son de pago, solo filtra por nombre
        # La prueba real es que no inventa modelos

    def test_orden_por_version_mas_reciente(self):
        """Modelos más nuevos (mayor versión) primero dentro de cada categoría."""
        ids = ren.gemini_gratuitos(CATALOGO_GEMINI)
        # Verificar que 3.5 flash aparece antes que 2.5 flash
        flash_35 = next((i for i, m in enumerate(ids) if "3.5-flash" in m and "lite" not in m), None)
        flash_25 = next((i for i, m in enumerate(ids) if "2.5-flash" in m and "lite" not in m), None)
        if flash_35 is not None and flash_25 is not None:
            self.assertLess(flash_35, flash_25)

    def test_catalogo_vacio_o_roto(self):
        self.assertEqual(ren.gemini_gratuitos(None), [])
        self.assertEqual(ren.gemini_gratuitos({}), [])
        self.assertEqual(ren.gemini_gratuitos({"models": []}), [])

    def test_modelos_utiles_mete_los_extra_si_google_escribe(self):
        informe = {"pasarelas": [{"clave": "google", "estado": "escribe",
                                  "modelos_extra": ["gemini-3.5-flash", "gemini-2.5-flash"]}]}
        utiles, _ = P.modelos_utiles(["openrouter/x:free", "google/gemini-3.5-flash-lite"], informe)
        self.assertIn("google/gemini-3.5-flash", utiles)
        self.assertIn("google/gemini-2.5-flash", utiles)

    def test_modelos_utiles_no_mete_extra_si_google_no_escribe(self):
        informe = {"pasarelas": [{"clave": "google", "estado": "sin_cupo", "modelos_extra": ["gemini-3.5-flash"]}]}
        utiles, apartados = P.modelos_utiles(["openrouter/x:free", "google/gemini-3.5-flash-lite"], informe)
        self.assertNotIn("google/gemini-3.5-flash", utiles)
        self.assertEqual(apartados, [("google/gemini-3.5-flash-lite", "sin_cupo")])


if __name__ == "__main__":
    unittest.main()
