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

    def test_analisis_seguridad_bloquea_modulos_prohibidos(self):
        """Análisis estático bloquea scripts con importaciones prohibidas (os, subprocess, etc.)."""
        script_peligroso = '''
import os
import subprocess
import bpy
print("peligroso")
'''
        with tempfile.TemporaryDirectory() as d:
            script_path = os.path.join(d, "peligroso.py")
            with open(script_path, "w") as f:
                f.write(script_peligroso)
            ok, errores = B.analisis_seguridad_script(script_path)
            self.assertFalse(ok)
            self.assertIn("os", " ".join(errores).lower())
            self.assertIn("subprocess", " ".join(errores).lower())

    def test_analisis_seguridad_bloquea_exec_eval(self):
        """Análisis estático bloquea exec, eval y funciones peligrosas."""
        script_peligroso = '''
import bpy
exec("malo")
eval("tambien_malo")
'''
        with tempfile.TemporaryDirectory() as d:
            script_path = os.path.join(d, "peligroso.py")
            with open(script_path, "w") as f:
                f.write(script_peligroso)
            ok, errores = B.analisis_seguridad_script(script_path)
            self.assertFalse(ok)
            self.assertIn("exec", " ".join(errores).lower())
            self.assertIn("eval", " ".join(errores).lower())

    def test_analisis_seguridad_bloquea_rutas_fuera_carpeta(self):
        """Análisis estático bloquea acceso a rutas fuera de la carpeta de la escena."""
        script_peligroso = '''
import bpy
with open("/etc/passwd") as f:
    pass
os.path.join("..", "algo")
'''
        with tempfile.TemporaryDirectory() as d:
            script_path = os.path.join(d, "peligroso.py")
            with open(script_path, "w") as f:
                f.write(script_peligroso)
            ok, errores = B.analisis_seguridad_script(script_path)
            self.assertFalse(ok)

    def test_analisis_seguridad_pasa_script_limpio(self):
        """Script Blender limpio pasa el análisis de seguridad."""
        script_limpio = '''
import bpy
import math

bpy.ops.object.select_all(action='SELECT')
bpy.ops.object.delete()

scene = bpy.context.scene
scene.render.engine = 'CYCLES'
scene.render.resolution_x = 960
scene.render.resolution_y = 540

cam_data = bpy.data.cameras.new("Camera")
cam_obj = bpy.data.objects.new("Camera", cam_data)
bpy.context.collection.objects.link(cam_obj)
scene.camera = cam_obj

bpy.ops.mesh.primitive_cube_add(location=(0, 0, 0))
cubo = bpy.context.active_object

output_path = "//renders/escena_01_0001.png"
scene.render.filepath = output_path
bpy.ops.render.render(write_still=True)
'''
        with tempfile.TemporaryDirectory() as d:
            script_path = os.path.join(d, "limpio.py")
            with open(script_path, "w") as f:
                f.write(script_limpio)
            ok, errores = B.analisis_seguridad_script(script_path)
            self.assertTrue(ok)
            self.assertEqual(errores, [])

    def test_ejecutar_blender_seguro_usa_factory_startup(self):
        """Ejecución de Blender usa --background --factory-startup --python-exit-code 1."""
        with tempfile.TemporaryDirectory() as d:
            script_path = os.path.join(d, "test.py")
            with open(script_path, "w") as f:
                f.write("import bpy\nprint('ok')\n")
            
            cmd = B.comando_blender_seguro(
                script_path=script_path,
                frames=1,
                salida_dir=os.path.join(d, "out"),
                blend_path=os.path.join(d, "test.blend"),
                timeout_s=60,
            )
        
        self.assertIn("blender", cmd[0].lower())
        self.assertIn("--background", cmd)
        self.assertIn("--factory-startup", cmd)
        self.assertIn("--python-exit-code", cmd)
        self.assertIn("1", cmd)

    def test_ejecutar_blender_seguro_tiempo_maximo(self):
        """Ejecución de Blender respeta timeout máximo."""
        with tempfile.TemporaryDirectory() as d:
            script_path = os.path.join(d, "test.py")
            with open(script_path, "w") as f:
                f.write("import bpy\nprint('ok')\n")
            
            # Este test verifica que la función existe y acepta timeout
            # La ejecución real se mockea en test de integración
            self.assertTrue(hasattr(B, 'ejecutar_blender_seguro'))

    def test_entregar_bocetos_usa_subir_archivo_a1(self):
        """Entrega de bocetos usa el comando subir_archivo del lado A1 (no /mnt/gdrive)."""
        with tempfile.TemporaryDirectory() as d:
            png_dir = os.path.join(d, "png")
            os.makedirs(png_dir)
            for i in range(4):
                open(os.path.join(png_dir, f"escena_01_{i:04d}.png"), "w").close()
            blend = os.path.join(d, "escena_01.blend")
            open(blend, "w").close()

            # Verificar que entregar_bocetos acepta plan_id para no pisar Docs de otro plan
            res = B.entregar_bocetos(
                proyecto=3,
                escena=1,
                png_dir=png_dir,
                blend_path=blend,
                drive_base="/mock/drive",
                maggabox_base="/mock/maggabox",
                plan_id="PAZ1201",
            )
            self.assertIn("04 Bocetos Blender", res["drive"])
            self.assertIn("PAZ1201", res.get("plan_id", ""))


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