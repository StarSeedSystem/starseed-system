"""(GEM1219A) La lista de escritores gratuitos de Gemini solo trae modelos de TEXTO.

Medido el 19-12 a las 04:37: dos tareas del enjambre «escribiendo/gemini-2.5-flash-preview-tts». `gemini_gratuitos` aceptaba
cualquier «flash» que dijera `generateContent`, y la API de Gemini lo dice también de los de voz (tts) y de imagen; el
renovador escribió en ~/.starseed/gemini-gratuitos.json «gemini-3.8-flash-tts», «gemini-3.1-flash-image-preview», etc.
Sin red."""
import os
import sys
import unittest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import pasarelas as P  # noqa: E402


def m(nombre):
    return {"name": "models/" + nombre, "supportedGenerationMethods": ["generateContent"]}


class SoloTexto(unittest.TestCase):
    def test_fuera_voz_imagen_audio_y_live(self):
        datos = {"models": [m(n) for n in (
            "gemini-3.8-flash-tts", "gemini-3.8-flash", "gemini-3.1-flash-tts-preview", "gemini-3.1-flash-image-preview",
            "gemini-3.1-flash-image", "gemini-2.5-flash-preview-tts", "gemini-2.5-flash-native-audio-dialog",
            "gemini-live-2.5-flash", "gemini-3.5-flash-lite", "gemini-3-flash-preview")]}
        r = P.gemini_gratuitos(datos)
        for malo in ("tts", "image", "audio", "live"):
            self.assertFalse([x for x in r if malo in x], (malo, r))
        self.assertIn("gemini-3.8-flash", r)
        self.assertIn("gemini-3.5-flash-lite", r)

    def test_es_modelo_de_texto(self):
        self.assertTrue(P.es_modelo_de_texto("gemini-3.7-flash"))
        self.assertFalse(P.es_modelo_de_texto("gemini-3.8-flash-tts"))
        self.assertFalse(P.es_modelo_de_texto("gemini-3.1-flash-image-preview"))
        self.assertFalse(P.es_modelo_de_texto("text-embedding-005"))


if __name__ == "__main__":
    unittest.main()
