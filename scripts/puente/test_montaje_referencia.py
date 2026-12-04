"""Pruebas de montaje_referencia.py (sin red, sin ffmpeg real)."""
import os
import sys
import unittest
from unittest import mock

# Mock subprocess para evitar llamadas reales a ffmpeg/ffprobe
mock_subprocess = mock.MagicMock()
sys.modules['subprocess'] = mock_subprocess

import montaje_referencia as M
import taller_produccion as TP
import director_audiovisual as D


class MontajeReferencia(unittest.TestCase):
    def setUp(self):
        mock_subprocess.run.reset_mock()
        # Configurar mock por defecto para ffprobe
        mock_result = mock.MagicMock()
        mock_result.returncode = 0
        mock_result.stdout = "5.0\n"
        mock_result.stderr = ""
        mock_subprocess.run.return_value = mock_result

    def test_duracion_video_usa_ffprobe(self):
        """duracion_video llama a ffprobe y devuelve float."""
        dur = M.duracion_video("/fake/video.mp4")
        self.assertEqual(dur, 5.0)
        mock_subprocess.run.assert_called()
        args = mock_subprocess.run.call_args[0][0]
        self.assertIn("ffprobe", args)
        self.assertIn("-show_entries", args)
        self.assertIn("format=duration", args)

    def test_duracion_video_none_si_falla(self):
        """duracion_video devuelve None si ffprobe falla."""
        mock_subprocess.run.return_value.returncode = 1
        dur = M.duracion_video("/fake/video.mp4")
        self.assertIsNone(dur)

    def test_existe_archivo_true_si_existe_y_tiene_tamano(self):
        with mock.patch("os.path.exists", return_value=True):
            with mock.patch("os.path.getsize", return_value=1024):
                self.assertTrue(M.existe_archivo("/fake/video.mp4"))

    def test_existe_archivo_false_si_no_existe(self):
        with mock.patch("os.path.exists", return_value=False):
            self.assertFalse(M.existe_archivo("/fake/video.mp4"))

    def test_existe_archivo_false_si_vacio(self):
        with mock.patch("os.path.exists", return_value=True):
            with mock.patch("os.path.getsize", return_value=0):
                self.assertFalse(M.existe_archivo("/fake/video.mp4"))

    def test_buscar_intro_canonica_en_carpetas_conocidas(self):
        """Busca la intro en las rutas conocidas en orden."""
        # Mock D.CASA to control the path resolution
        with mock.patch.object(D, "CASA", "/fake/director-av"):
            with mock.patch("os.path.exists", side_effect=[False, False, True, False]):
                with mock.patch("os.path.getsize", return_value=1000):
                    with mock.patch("os.path.abspath", side_effect=lambda x: x):
                        with mock.patch("os.path.expanduser", side_effect=lambda x: x.replace("~", "/home/user")):
                            ruta = M.buscar_intro_canonica("/taller", "PAZ1202", 3)
                            # La tercera ruta (starseed_memory_root/identidad/intro/) es la que existe
                            self.assertIsNotNone(ruta)
                            if ruta:
                                self.assertIn("identidad/intro/escena1-v4.mp4", ruta)

    def test_recopilar_animaticas_04_lee_mp4_del_directorio(self):
        """Recopila animáticas MP4 de la carpeta 04/material/animaticas."""
        with mock.patch("os.path.isdir", return_value=True):
            with mock.patch("os.listdir", return_value=["esc01.mp4", "esc02_9x16.mp4", "thumb.jpg"]):
                with mock.patch("montaje_referencia.duracion_video", side_effect=[4.5, 6.0]):
                    clips = M.recopilar_animaticas_04("/taller", "PAZ1202", 3)
        self.assertEqual(len(clips), 2)
        self.assertEqual(clips[0]["escena"], "esc01")
        self.assertEqual(clips[0]["formato"], "16:9")
        self.assertEqual(clips[1]["escena"], "esc02_9x16")
        self.assertEqual(clips[1]["formato"], "9:16")

    def test_recopilar_tarjetas_rotulos_05_lee_png_de_ambas_carpetas(self):
        """Recopila tarjetas y rótulos PNG de 05/material/tarjetas y rotulos."""
        def isdir_side(path):
            return "tarjetas" in path or "rotulos" in path

        def listdir_side(path):
            if "tarjetas" in path:
                return ["R01_16x9.png", "R02_9x16.png"]
            return ["R01_rotulo.png"]

        with mock.patch("os.path.isdir", side_effect=isdir_side):
            with mock.patch("os.listdir", side_effect=listdir_side):
                clips = M.recopilar_tarjetas_rotulos_05("/taller", "PAZ1202", 3)
        self.assertEqual(len(clips), 3)
        tipos = {c["tipo"] for c in clips}
        self.assertEqual(tipos, {"tarjeta", "rotulo"})

    def test_leer_linea_tiempo_01_prueba_multiples_formatos(self):
        """Lee línea de tiempo desde JSON con claves bloques/escenas/linea_tiempo."""
        test_cases = [
            ({"bloques": [{"id": "b1"}]}, [{"id": "b1"}]),
            ({"escenas": [{"id": "e1"}]}, [{"id": "e1"}]),
            ({"linea_tiempo": [{"id": "lt1"}]}, [{"id": "lt1"}]),
            ([{"id": "lista1"}], [{"id": "lista1"}]),
        ]
        for data, expected in test_cases:
            with mock.patch("montaje_referencia.leer_json", return_value=data):
                result = M.leer_linea_tiempo_01("/taller", "PAZ1202", 3)
                self.assertEqual(result, expected)

    def test_construir_bloques_desde_guion_crea_bloques_con_clips(self):
        """Construye bloques con clips de animáticas y tarjetas, añade intro si ≥ 60s."""
        # Duraciones que suman > 60s: tarjeta(3) + anim1(30) + anim2(35) + rotulo(3) = 71s
        linea_tiempo = [
            {"id": "bloque1", "titulo": "Inicio", "escenas": ["esc01", "esc02"], "duracion_s": 70},
            {"id": "bloque2", "titulo": "Desarrollo", "escenas": ["esc03"], "duracion_s": 30},
        ]
        animaticas = [
            {"escena": "esc01", "ruta": "/a/esc01.mp4", "duracion_s": 30, "formato": "16:9"},
            {"escena": "esc02", "ruta": "/a/esc02.mp4", "duracion_s": 35, "formato": "16:9"},
            {"escena": "esc03", "ruta": "/a/esc03.mp4", "duracion_s": 20, "formato": "16:9"},
        ]
        tarjetas_rotulos = [
            {"escena": "bloque1", "ruta": "/t/R01.png", "tipo": "tarjeta"},
            {"escena": "bloque1_cierre", "ruta": "/t/R02.png", "tipo": "rotulo"},
        ]
        intro = "/intro.mp4"

        bloques = M.construir_bloques_desde_guion(linea_tiempo, animaticas, tarjetas_rotulos, intro)

        self.assertEqual(len(bloques), 2)
        # Bloque 1: ≥ 60s → con intro (3+30+35+3 = 71s)
        self.assertTrue(bloques[0].con_intro)
        self.assertEqual(bloques[0].formato, "16:9")
        # Debe tener clips: tarjeta apertura + 2 animáticas + rotulo cierre
        self.assertGreaterEqual(len(bloques[0].clips), 4)
        # Bloque 2: < 60s → sin intro (3+20+3 = 26s)
        self.assertFalse(bloques[1].con_intro)

    def test_construir_capsulas_9x16_maximo_tres(self):
        """Crea máximo 3 cápsulas 9:16 a partir de animáticas disponibles."""
        linea_tiempo = [{"id": "b1", "escenas": ["esc01", "esc02", "esc03", "esc04"]}]
        animaticas = [
            {"escena": "esc01", "ruta": "/a/esc01.mp4", "duracion_s": 20, "formato": "9:16"},
            {"escena": "esc02", "ruta": "/a/esc02.mp4", "duracion_s": 25, "formato": "9:16"},
            {"escena": "esc03", "ruta": "/a/esc03.mp4", "duracion_s": 15, "formato": "9:16"},
            {"escena": "esc04", "ruta": "/a/esc04.mp4", "duracion_s": 30, "formato": "9:16"},
        ]
        tarjetas_rotulos = []
        intro = "/intro.mp4"

        capsulas = M.construir_capsulas_9x16(linea_tiempo, animaticas, tarjetas_rotulos, intro)

        self.assertEqual(len(capsulas), 3)
        for c in capsulas:
            self.assertEqual(c.clips[0]["formato"], "9:16")

    def test_construir_capsulas_9x16_rellena_con_placeholders_si_faltan(self):
        """Si hay < 3 animáticas, rellena con placeholders vacíos."""
        linea_tiempo = [{"id": "b1", "escenas": ["esc01"]}]
        animaticas = [{"escena": "esc01", "ruta": "/a/esc01.mp4", "duracion_s": 10, "formato": "9:16"}]
        capsulas = M.construir_capsulas_9x16(linea_tiempo, animaticas, [], None)
        self.assertEqual(len(capsulas), 3)
        self.assertEqual(capsulas[1].clips, [])
        self.assertEqual(capsulas[2].clips, [])

    def test_guion_ffmpeg_concat_genera_comando_valido(self):
        """Genera script ffmpeg con filter_complex para concatenar clips."""
        clips = [
            {"ruta": "/a/clip1.mp4", "inicio_s": 0, "fin_s": 5, "tipo": "animatica", "escena": "e1", "formato": "16:9"},
            {"ruta": "/a/clip2.mp4", "inicio_s": 5, "fin_s": 10, "tipo": "animatica", "escena": "e2", "formato": "16:9"},
        ]
        with mock.patch("montaje_referencia.existe_archivo", return_value=True):
            guion = M.guion_ffmpeg_concat(clips, "/out/montaje.mp4", "/intro.mp4", con_intro=True, formato="16:9")
        self.assertIn("ffmpeg", guion)
        self.assertIn("filter_complex", guion)
        self.assertIn("concat=n=3", guion)  # intro + 2 clips
        self.assertIn("libx264", guion)
        self.assertIn("yuv420p", guion)

    def test_guion_ffmpeg_concat_formato_9x16_escala_correcta(self):
        """Para 9:16, escala a 1080x1920 con pad."""
        clips = [{"ruta": "/a/clip.mp4", "inicio_s": 0, "fin_s": 5, "tipo": "animatica", "escena": "e1", "formato": "9:16"}]
        with mock.patch("montaje_referencia.existe_archivo", return_value=True):
            guion = M.guion_ffmpeg_concat(clips, "/out/capsula.mp4", None, con_intro=False, formato="9:16")
        self.assertIn("scale=1080:1920", guion)
        self.assertIn("pad=1080:1920", guion)

    def test_guion_ffmpeg_concat_formato_16x9_escala_correcta(self):
        """Para 16:9, escala a 1920x1080 con pad."""
        clips = [{"ruta": "/a/clip.mp4", "inicio_s": 0, "fin_s": 5, "tipo": "animatica", "escena": "e1", "formato": "16:9"}]
        with mock.patch("montaje_referencia.existe_archivo", return_value=True):
            guion = M.guion_ffmpeg_concat(clips, "/out/montaje.mp4", None, con_intro=False, formato="16:9")
        self.assertIn("scale=1920:1080", guion)
        self.assertIn("pad=1920:1080", guion)

    def test_guion_ffmpeg_capsula_con_clips_genera_comando(self):
        """Genera comando para cápsula con clips reales."""
        capsula = M.Capsula(
            id="capsula_01",
            titulo="Cápsula 1",
            clips=[{"ruta": "/a/clip.mp4", "inicio_s": 0, "fin_s": 30, "tipo": "animatica", "escena": "e1", "formato": "9:16"}],
            duracion_total_s=30,
            con_intro=False,
            gancho_s=3.0,
        )
        guion = M.guion_ffmpeg_capsula(capsula, "/out/capsula.mp4", "/intro.mp4")
        self.assertIn("ffmpeg", guion)
        self.assertIn("filter_complex", guion)

    def test_guion_ffmpeg_capsula_sin_clips_genera_placeholder(self):
        """Si no hay clips, genera placeholder negro con texto."""
        capsula = M.Capsula(
            id="capsula_02",
            titulo="Cápsula vacía",
            clips=[],
            duracion_total_s=0,
            con_intro=False,
            gancho_s=0,
        )
        guion = M.guion_ffmpeg_capsula(capsula, "/out/capsula.mp4", None)
        self.assertIn("lavfi", guion)
        self.assertIn("color=c=black:s=1080x1920", guion)
        self.assertIn("drawtext", guion)
        self.assertIn("Cápsula vacía", guion)

    def test_producir_montaje_referencia_orquesta_todo(self):
        """Prueba de integración: produce_montaje_referencia llama a todos los pasos."""
        with mock.patch("montaje_referencia.buscar_intro_canonica", return_value="/intro.mp4"):
            with mock.patch("montaje_referencia.recopilar_animaticas_04",
                          return_value=[{"escena": "esc01", "ruta": "/a/e1.mp4", "duracion_s": 10, "formato": "16:9"}]):
                with mock.patch("montaje_referencia.recopilar_tarjetas_rotulos_05", return_value=[]):
                    with mock.patch("montaje_referencia.leer_linea_tiempo_01",
                                  return_value=[{"id": "b1", "titulo": "Bloque 1", "escenas": ["esc01"], "duracion_s": 20}]):
                        with mock.patch("montaje_referencia.ejecutar_guion_ffmpeg", return_value=True):
                            with mock.patch("os.makedirs"):
                                with mock.patch("montaje_referencia.escribir_json"):
                                    with mock.patch("pathlib.Path.write_text"):
                                        with mock.patch.object(TP, "log"):
                                            with mock.patch.object(D, "log"):
                                                resumen, indice = M.producir_montaje_referencia("PAZ1202", 3, "/taller", "/out")
        self.assertIn("bloques", resumen)
        self.assertIn("cápsulas", resumen)
        self.assertIn("Montaje de referencia", indice)
        self.assertIn("Cápsulas 9:16", indice)


if __name__ == "__main__":
    unittest.main()
