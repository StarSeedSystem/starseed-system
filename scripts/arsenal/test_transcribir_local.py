"""Pruebas de transcribir_local (ARS1205G) · sin red, sin whisper real."""
import json
import os
import subprocess
import sys
import tempfile
import unittest
from unittest import mock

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

    def test_sin_dato_la_confianza_es_null_y_con_dato_se_conserva(self):
        palabras = T.palabras_desde_whisper(WHISPER_JSON)
        self.assertIsNone(palabras[0]["confidence"])
        alt = T.formato_deepgram(palabras)["results"]["channels"][0]["alternatives"][0]
        self.assertIsNone(alt["confidence"])
        palabras[0]["confidence"] = 0.5
        self.assertEqual(T.formato_deepgram(palabras)["results"]["utterances"][0]["confidence"], 0.5)

    def test_utterances_cortan_por_puntuacion_y_por_pausa(self):
        def p(w, a, b):
            return {"word": w, "start": a, "end": b, "confidence": None, "punctuated_word": w}
        palabras = [p("Hola", 0, .4), p("mundo.", .4, .9), p("Esto", 1, 1.2), p("sigue", 1.3, 1.6), p("luego", 3, 3.4)]
        u = T.formato_deepgram(palabras)["results"]["utterances"]
        self.assertEqual([x["transcript"] for x in u], ["Hola mundo.", "Esto sigue", "luego"])
        self.assertEqual([(x["start"], x["end"]) for x in u], [(0, .9), (1, 1.6), (3, 3.4)])
        self.assertEqual([w for x in u for w in x["words"]], palabras)
        self.assertEqual(T.formato_deepgram([])["results"]["utterances"], [])


class Ejecucion(unittest.TestCase):
    """Orden exacta a whisper.cpp y resultado, con ffmpeg y whisper dobles."""

    def _transcribir(self, datos, **k):
        ordenes = []

        def run(cmd, **_):
            ordenes.append(cmd)
            with open(cmd[cmd.index("-of") + 1] + ".json", "w", encoding="utf-8") as f:
                json.dump(datos, f)
            return subprocess.CompletedProcess(cmd, 0, "", "")

        with tempfile.TemporaryDirectory() as d:
            modelo = os.path.join(d, "ggml-small.bin")
            with open(modelo, "wb") as f:
                f.write(b"m")
            with mock.patch.object(T, "buscar_binario", return_value="whisper-cli"), \
                    mock.patch.object(T, "_extraer_audio", return_value={"ok": True, "ruta": "a.wav"}), \
                    mock.patch.object(T.subprocess, "run", side_effect=run):
                res = T.transcribir(modelo, dir_modelos=d, **k)
        return res, ordenes[0]

    def test_corta_por_palabra_y_en_espanol_por_defecto(self):
        res, cmd = self._transcribir(WHISPER_JSON)
        self.assertTrue(res["ok"])
        self.assertEqual(cmd[cmd.index("-ml"):cmd.index("-of")], ["-ml", "1", "-sow", "-l", "es"])

    def test_idioma_auto(self):
        _, cmd = self._transcribir(WHISPER_JSON, idioma="auto")
        self.assertEqual(cmd[cmd.index("-l") + 1], "auto")

    def test_sin_palabras_no_es_un_exito(self):
        blanco = {"transcription": [{"offsets": {"from": 0, "to": 900}, "text": " [BLANK_AUDIO]"}]}
        for datos in ({"transcription": []}, blanco):
            res, _ = self._transcribir(datos)
            self.assertFalse(res["ok"])
            self.assertIn("ninguna palabra", res["error"])


if __name__ == "__main__":
    unittest.main()
