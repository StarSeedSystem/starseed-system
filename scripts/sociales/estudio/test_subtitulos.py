"""Pruebas para la generación de subtítulos (.vtt y .srt) a partir de beats.

  python3 -m unittest scripts/sociales/estudio/test_subtitulos.py -v
"""
from __future__ import annotations

import shutil
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

# Añadir el directorio del módulo al path para importar subtitulos
sys.path.insert(0, str(Path(__file__).parent))


class TestSubtitulos(unittest.TestCase):
    def test_generar_vtt_crea_formato_valido(self):
        beats = [
            {"t": 0.0, "d": 3.5, "titular": "Primer mensaje"},
            {"t": 4.0, "d": 3.0, "titular": "Segundo mensaje", "sub": "Subtítulo"},
            {"t": 7.5, "d": 2.5, "fin": True, "cta": "starseed-os.vercel.app"},
        ]
        import subtitulos
        result = subtitulos.generar_vtt(beats, "es")
        self.assertIn("WEBVTT", result)
        self.assertIn("00:00:00.000 --> 00:00:03.500", result)
        self.assertIn("Primer mensaje", result)

    def test_generar_srt_crea_formato_valido(self):
        beats = [
            {"t": 0.0, "d": 3.5, "titular": "Primer mensaje"},
            {"t": 4.0, "d": 3.0, "titular": "Segundo mensaje"},
        ]
        import subtitulos
        result = subtitulos.generar_srt(beats, "es")
        self.assertIn("1", result)
        self.assertIn("00:00:00,000 --> 00:00:03,500", result)
        self.assertIn("Primer mensaje", result)

    def test_extraer_texto_de_beat(self):
        import subtitulos
        beat = {"t": 0.0, "d": 3.5, "titular": "Título", "sub": "Subtítulo", "cta": "CTA"}
        self.assertEqual(subtitulos.texto_para_subtitulo(beat), "Título • Subtítulo • CTA")

    def test_extraer_texto_con_lista(self):
        import subtitulos
        beat = {"t": 4.0, "d": 3.0, "lista": [
            {"texto": "Participa", "t": 0.0}, {"texto": "Voluntariado", "t": 1.0},
        ]}
        texto = subtitulos.texto_para_subtitulo(beat)
        self.assertIn("Participa", texto)
        self.assertIn("Voluntariado", texto)

    def test_formato_tiempo_vtt(self):
        import subtitulos
        self.assertEqual(subtitulos.formatear_tiempo_vtt(0.0), "00:00:00.000")
        self.assertEqual(subtitulos.formatear_tiempo_vtt(3.5), "00:00:03.500")
        self.assertEqual(subtitulos.formatear_tiempo_vtt(42.123), "00:00:42.123")

    def test_formato_tiempo_srt(self):
        import subtitulos
        self.assertEqual(subtitulos.formatear_tiempo_srt(0.0), "00:00:00,000")
        self.assertEqual(subtitulos.formatear_tiempo_srt(3.5), "00:00:03,500")
        self.assertEqual(subtitulos.formatear_tiempo_srt(42.123), "00:00:42,123")

    def test_beats_vacio_no_falla(self):
        import subtitulos
        self.assertEqual(subtitulos.generar_vtt([], "es"), "WEBVTT\n")
        self.assertEqual(subtitulos.generar_srt([], "es"), "")

    def test_ignorar_beats_sin_texto(self):
        import subtitulos
        beats = [
            {"t": 0.0, "d": 3.5, "fin": True},
            {"t": 4.0, "d": 3.0, "aviso": "info@starseed-os.vercel.app"},
        ]
        result = subtitulos.generar_vtt(beats, "es")
        self.assertIn("WEBVTT", result)
        self.assertNotIn("info@starseed-os.vercel.app", result)

    def test_ingles_y_espanol(self):
        import subtitulos
        beats = [{"t": 0.0, "d": 3.5, "titular": "Hola", "sub": "Mundo"}]
        vtt_es = subtitulos.generar_vtt(beats, "es")
        vtt_en = subtitulos.generar_vtt(beats, "en")
        self.assertIn("Hola", vtt_es)
        self.assertEqual(vtt_es, vtt_en)


class TestQuemarSubtitulos(unittest.TestCase):
    def test_quemar_falla_si_no_hay_ffmpeg(self):
        import subtitulos
        with patch('shutil.which', return_value=None):
            with self.assertRaises(FileNotFoundError):
                subtitulos.quemar_subtitulos(Path("/tmp/vid.mp4"), Path("/tmp/sub.srt"))

    def test_quemar_crea_archivo(self):
        import subtitulos
        import subprocess
        if shutil.which("ffmpeg") is None:
            self.skipTest("ffmpeg no está disponible")
        with tempfile.TemporaryDirectory() as d:
            d = Path(d)
            video, srt = d / "test.mp4", d / "sub.srt"
            # Un vídeo DE VERDAD (1 s en negro): con bytes inventados ningún ffmpeg puede abrirlo.
            subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-f", "lavfi", "-i", "color=c=black:s=64x64:d=1",
                            "-c:v", "mpeg4", str(video)], check=True, capture_output=True)
            srt.write_text("1\n00:00:00,000 --> 00:00:01,000\nPrueba\n", encoding="utf-8")
            filtros = subprocess.run(["ffmpeg", "-hide_banner", "-filters"], capture_output=True, text=True).stdout
            if not any(l.split()[1:2] == ["subtitles"] for l in filtros.splitlines()):
                self.skipTest("este ffmpeg no trae el filtro «subtitles» (sin libass)")
            salida = subtitulos.quemar_subtitulos(video, srt)
            self.assertEqual(salida, d / "test_sub.mp4")
            self.assertGreater(salida.stat().st_size, 0)

    def test_quemar_con_ruta_con_espacios(self):
        import subtitulos
        import subprocess
        if shutil.which("ffmpeg") is None:
            self.skipTest("ffmpeg no está disponible")
        with tempfile.TemporaryDirectory(prefix="ruta con espacios ") as d:
            d = Path(d)
            video = d / "test video.mp4"
            srt = d / "sub.srt"
            subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-f", "lavfi", "-i", "color=c=white:s=32x32:d=0.5",
                            "-c:v", "mpeg4", str(video)], check=True, capture_output=True)
            srt.write_text("1\n00:00:00,000 --> 00:00:00,500\nTest\n", encoding="utf-8")
            filtros = subprocess.run(["ffmpeg", "-hide_banner", "-filters"], capture_output=True, text=True).stdout
            if not any(l.split()[1:2] == ["subtitles"] for l in filtros.splitlines()):
                self.skipTest("este ffmpeg no trae el filtro «subtitles» (sin libass)")
            salida = subtitulos.quemar_subtitulos(video, srt)
            self.assertEqual(salida, d / "test video_sub.mp4")
            self.assertGreater(salida.stat().st_size, 0)


if __name__ == "__main__":
    unittest.main()
