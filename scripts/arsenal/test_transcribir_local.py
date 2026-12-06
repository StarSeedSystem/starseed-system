"""Pruebas de transcribir_local (ARS1205G) · sin red, sin whisper real."""
import json
import os
import sys
import tempfile
import unittest

AQUI = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, AQUI)
import transcribir_local as T

# Ejemplo de salida JSON de whisper.cpp (-oj) con segmentos por palabra (--max-len 1)
WHISPER_JSON = {
    "systeminfo": "test",
    "model": {"type": "base"},
    "params": {"model": "ggml-base.bin"},
    "result": {"language": "es"},
    "transcription": [
        {"timestamps": {"from": "00:00:00,000", "to": "00:00:00,840"},
         "offsets": {"from": 0, "to": 840}, "text": " Hola"},
        {"timestamps": {"from": "00:00:00,840", "to": "00:00:01,500"},
         "offsets": {"from": 840, "to": 1500}, "text": " mundo."},
        {"timestamps": {"from": "00:00:02,000", "to": "00:00:02,600"},
         "offsets": {"from": 2000, "to": 2600}, "text": " Bien."},
    ],
}


class TranscribirLocal(unittest.TestCase):
    def test_palabras_desde_whisper_json(self):
        palabras = T.palabras_desde_whisper(WHISPER_JSON)
        self.assertEqual(len(palabras), 3)
        self.assertEqual(palabras[0]["word"], "Hola")
        self.assertAlmostEqual(palabras[0]["start"], 0.0)
        self.assertAlmostEqual(palabras[0]["end"], 0.84)
        self.assertIn("confidence", palabras[0])
        self.assertEqual(palabras[1]["word"], "mundo.")
        self.assertAlmostEqual(palabras[1]["start"], 0.84)
        self.assertAlmostEqual(palabras[2]["end"], 2.6)

    def test_formato_compatible_deepgram(self):
        palabras = T.palabras_desde_whisper(WHISPER_JSON)
        dg = T.formato_deepgram(palabras, modelo="ggml-base")
        canal = dg["results"]["channels"][0]["alternatives"][0]
        self.assertEqual(canal["words"][0]["word"], "Hola")
        self.assertIn("transcript", canal)
        self.assertIn("Hola", canal["transcript"])
        self.assertIn("mundo.", canal["transcript"])
        self.assertEqual(dg["metadata"]["source"], "whisper.cpp")

    def test_a_srt(self):
        palabras = T.palabras_desde_whisper(WHISPER_JSON)
        srt = T.a_srt(palabras)
        self.assertIn("1\n", srt)
        self.assertIn("00:00:00,000 --> 00:00:00,840", srt)
        self.assertIn("Hola", srt)
        self.assertIn("00:00:02,000 --> 00:00:02,600", srt)

    def test_a_vtt(self):
        palabras = T.palabras_desde_whisper(WHISPER_JSON)
        vtt = T.a_vtt(palabras)
        self.assertTrue(vtt.startswith("WEBVTT"))
        self.assertIn("00:00:00.000 --> 00:00:00.840", vtt)
        self.assertIn("Bien.", vtt)

    def test_modelo_faltante_indica_sin_descargar(self):
        with tempfile.TemporaryDirectory() as d:
            info = T.resolver_modelo(directorio=d, preferido="small")
            self.assertFalse(info["ok"])
            self.assertIn("no", info["error"].lower())
            # no debe haber descargado nada
            self.assertEqual(os.listdir(d), [])

    def test_modelo_presente_se_resuelve(self):
        with tempfile.TemporaryDirectory() as d:
            ruta = os.path.join(d, "ggml-small.bin")
            with open(ruta, "wb") as f:
                f.write(b"modelo")
            info = T.resolver_modelo(directorio=d, preferido="small")
        self.assertTrue(info["ok"])
        self.assertTrue(info["ruta"].endswith("ggml-small.bin"))

    def test_transcribir_sin_modelo_no_ejecuta(self):
        # sin modelo ni binario: debe devolver error claro, no lanzar excepción
        with tempfile.TemporaryDirectory() as d:
            res = T.transcribir("entrada.mp4", dir_modelos=d, binario="no-existe-whisper-cli")
        self.assertFalse(res["ok"])
        self.assertTrue(res["error"])


if __name__ == "__main__":
    unittest.main()
