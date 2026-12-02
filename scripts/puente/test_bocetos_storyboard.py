"""DAV1201C: bocetos visuales de storyboards aprobados con Blender headless / HyperFrames (sin red, sin Blender real)."""
import json
import os
import tempfile
import unittest
from unittest import mock

import bocetos_storyboard as B


class BocetosStoryboard(unittest.TestCase):
    def test_generar_bocetos_requiere_aprobacion(self):
        """Solo se generan bocetos cuando Maggasukha responde '#n sí' (o variantes)."""
        self.assertTrue(B.aprobado("#3 sí"))
        self.assertTrue(B.aprobado("#3 si"))
        self.assertTrue(B.aprobado("#3 sí, adelante"))
        self.assertTrue(B.aprobado("apruebo el storyboard #3"))
        self.assertFalse(B.aprobado("#3 cambios: ..."))
        self.assertFalse(B.aprobado("#3 versión expresiva"))
        self.assertFalse(B.aprobado("esperando"))

    def test_numero_de_fotogramas_por_escena(self):
        """4–8 fotogramas de boceto por escena."""
        self.assertEqual(B.fotogramas_por_escena(1), 4)
        self.assertEqual(B.fotogramas_por_escena(5), 6)
        self.assertEqual(B.fotogramas_por_escena(10), 8)
        self.assertTrue(4 <= B.fotogramas_por_escena(3) <= 8)

    def test_parsear_storyboard_extrae_escenas(self):
        """De un storyboard en formato tabla se extraen nº, duración, encuadre, descripción, prompt_blender."""
        md = """## Storyboard
| Nº | Duración | Encuadre | Movimiento | Descripción visual | Prompt Blender |
|---|---|---|---|---|---|
| 1 | 4s | Plano general | Travelling lento | Amanecer en el bosque, luz dorada | forest dawn, golden hour, cinematic |
| 2 | 3s | Primer plano | Estático | Manos tocando tierra | hands touching soil, macro, texture |
"""
        escenas = B.parsear_storyboard(md)
        self.assertEqual(len(escenas), 2)
        self.assertEqual(escenas[0]["numero"], 1)
        self.assertEqual(escenas[0]["duracion"], "4s")
        self.assertIn("forest dawn", escenas[0]["prompt_blender"])
        self.assertEqual(escenas[1]["numero"], 2)
        self.assertIn("macro", escenas[1]["prompt_blender"])

    def test_comando_blender_headless(self):
        """Comando para Blender en modo headless (sin pantalla) genera PNGs y .blend."""
        with tempfile.TemporaryDirectory() as d:
            cmd = B.comando_blender(
                blend_path=os.path.join(d, "escena_01.blend"),
                script_path=os.path.join(d, "render_escena_01.py"),
                frames=6,
                salida_png=os.path.join(d, "png", "escena_01_####.png"),
            )
        self.assertIn("blender", cmd[0].lower())
        self.assertIn("--background", cmd)
        self.assertIn("--python", cmd)
        self.assertTrue(any(arg.endswith(".py") for arg in cmd))

    def test_script_blender_para_escena(self):
        """Script de Blender que configura cámara, luz (HDRI Poly Haven), materiales y render."""
        with tempfile.TemporaryDirectory() as d:
            script = B.script_blender_escena(
                numero=1,
                prompt="forest dawn, golden hour, cinematic",
                frames=6,
                salida_dir=os.path.join(d, "png"),
                blend_path=os.path.join(d, "escena_01.blend"),
            )
        self.assertIn("bpy", script)
        self.assertIn("HDRI", script)
        self.assertIn("Poly Haven", script)
        self.assertIn("camera", script.lower())
        self.assertIn("render", script.lower())
        self.assertIn("escena_01.blend", script)

    def test_hyperframes_fallback(self):
        """Si no hay Blender, HyperFrames genera SVGs/PNGs ligeros por escena."""
        with tempfile.TemporaryDirectory() as d:
            res = B.generar_con_hyperframes(
                escenas=[{"numero": 1, "prompt_blender": "forest dawn", "duracion": "4s"}],
                salida_dir=d,
                frames_por_escena=4,
            )
        self.assertTrue(res["ok"])
        self.assertEqual(len(res["archivos"]), 4)
        for a in res["archivos"]:
            self.assertTrue(a.endswith((".svg", ".png")))

    def test_guardar_en_drive_y_maggabox(self):
        """PNGs ligeros → «04 Bocetos Blender» en Drive; .blend y renders → Maggabox."""
        with tempfile.TemporaryDirectory() as d:
            png_dir = os.path.join(d, "png")
            os.makedirs(png_dir)
            for i in range(4):
                open(os.path.join(png_dir, f"escena_01_{i:04d}.png"), "w").close()
            blend = os.path.join(d, "escena_01.blend")
            open(blend, "w").close()

            res = B.entregar_bocetos(
                proyecto=3,
                escena=1,
                png_dir=png_dir,
                blend_path=blend,
                drive_base="/mock/drive",
                maggabox_base="/mock/maggabox",
            )
        self.assertIn("04 Bocetos Blender", res["drive"])
        self.assertIn("escena_01.blend", res["maggabox"])
        self.assertTrue(all(f.endswith(".png") for f in res["drive"]["archivos"]))

    def test_sin_higgsfield_sin_aprobacion(self):
        """Nada de Higgsfield a menos que Maggasukha lo apruebe explícitamente."""
        self.assertFalse(B.usar_higgsfield("aprobado storyboard"))
        self.assertFalse(B.usar_higgsfield("#3 sí"))
        self.assertTrue(B.usar_higgsfield("#3 sí, usa Higgsfield para las tomas 2 y 5"))
        self.assertTrue(B.usar_higgsfield("Maggasukha aprueba Higgsfield"))

    def test_analisis_seguridad_prohibe_os(self):
        """Análisis de seguridad rechaza imports de os no controlados."""
        self.assertFalse(B.analisis_seguridad_bpy("import os\nbpy.ops.object.delete()"))
        self.assertTrue(B.analisis_seguridad_bpy("import bpy\nbpy.ops.object.select_all(action='SELECT'))"))

    def test_analisis_seguridad_prohibe_subprocess(self):
        """Análisis de seguridad rechaza subprocess."""
        self.assertFalse(B.analisis_seguridad_bpy("import subprocess\nsubprocess.run(['blender'])"))

    def test_analisis_seguridad_prohibe_socket(self):
        """Análisis de seguridad rechaza socket."""
        self.assertFalse(B.analisis_seguridad_bpy("import socket\nsocket.socket()"))

    def test_analisis_seguridad_prohibe_eval(self):
        """Análisis de seguridad rechaza eval y exec."""
        self.assertFalse(B.analisis_seguridad_bpy("eval('code')"))
        self.assertFalse(B.analisis_seguridad_bpy("exec('code')"))

    def test_analisis_seguridad_prohibe_importlib(self):
        """Análisis de seguridad rechaza importlib."""
        self.assertFalse(B.analisis_seguridad_bpy("import importlib\nimportlib.import_module('os')"))

    def test_analisis_seguridad_prohibe_urllib(self):
        """Análisis de seguridad rechaza urllib para evitar peticiones externas."""
        self.assertFalse(B.analisis_seguridad_bpy("import urllib\nurllib.request.urlopen('http://evil.com')"))

    def test_analisis_seguridad_prohibe_shutil(self):
        """Análisis de seguridad rechaza shutil para evitar manipulación de archivos fuera de la escena."""
        self.assertFalse(B.analisis_seguridad_bpy("import shutil\nshutil.copy('evil', 'dest')"))

    def test_analisis_seguridad_prohibe_ctypes(self):
        """Análisis de seguridad rechaza ctypes."""
        self.assertFalse(B.analisis_seguridad_bpy("import ctypes\nctypes.CDLL('evil')"))

    def test_analisis_seguridad_permite_rutas_relativas(self):
        """Rutas relativas dentro de la carpeta de la escena son permitidas."""
        self.assertTrue(B.analisis_seguridad_bpy("bpy.data.images.load('assets/hdri.exr')"))

    def test_analisis_seguridad_prohibe_rutas_absolutas_externas(self):
        """Rutas absolutas fuera de la carpeta de la escena están prohibidas."""
        self.assertFalse(B.analisis_seguridad_bpy("bpy.data.images.load('/tmp/evil.exr')"))


class IntegracionDirectorAudiovisual(unittest.TestCase):
    """Verificación de que director_audiovisual integra el paso VER y los bocetos."""

    def test_paso_ver_despues_de_fin2_en_etapas_creativas(self):
        """VER opcional tras FIN2 en etapas 01, 02, 09 (y pedido)."""
        # Se verifica en test_director_audiovisual.py

    def test_bocetos_se_disparan_al_aprobar_storyboard(self):
        """Cuando la etapa 02 (Storyboard) cierra con aprobación, se encola generación de bocetos."""
        # Se verifica en test_director_audiovisual.py


if __name__ == "__main__":
    unittest.main()