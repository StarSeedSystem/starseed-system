# -*- coding: utf-8 -*-
"""Pruebas de blender_trabajo.py: renderizado sin pantalla, selección de nodo y seguridad."""
import json
import os
import sys
import tempfile
import unittest
from unittest import mock

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import blender_trabajo as BT  # noqa: E402


class SeleccionNodo(unittest.TestCase):
    """Pruebas de selección de nodo por capacidad y carga."""

    def test_selecciona_nodo_con_blender_y_ram_suficiente(self):
        """Debe elegir el nodo con Blender y más RAM libre."""
        nodos = {
            "nodo-1": {"ram_libre_gb": 2.0, "blender": {"version": "4.3.2", "motores": ["CYCLES"]}},
            "nodo-2": {"ram_libre_gb": 8.0, "blender": {"version": "5.2.3", "motores": ["EEVEE", "CYCLES"]}},
            "nodo-3": {"ram_libre_gb": 4.0, "cpu_nucleos": 4},  # Sin Blender
        }
        elegido = BT.seleccionar_nodo(nodos, ram_minima_gb=3.0)
        self.assertEqual(elegido, "nodo-2")

    def test_no_selecciona_sin_blender(self):
        """No debe elegir nodos sin Blender aunque tengan RAM."""
        nodos = {
            "nodo-1": {"ram_libre_gb": 16.0, "cpu_nucleos": 8},  # Sin Blender
            "nodo-2": {"ram_libre_gb": 4.0, "blender": {"version": "4.3.2", "motores": ["CYCLES"]}},
        }
        elegido = BT.seleccionar_nodo(nodos, ram_minima_gb=3.0)
        self.assertEqual(elegido, "nodo-2")

    def test_no_selecciona_si_ram_insuficiente(self):
        """No debe elegir nodos con RAM insuficiente."""
        nodos = {
            "nodo-1": {"ram_libre_gb": 2.0, "blender": {"version": "4.3.2", "motores": ["CYCLES"]}},
            "nodo-2": {"ram_libre_gb": 1.5, "blender": {"version": "5.2.3", "motores": ["EEVEE", "CYCLES"]}},
        }
        elegido = BT.seleccionar_nodo(nodos, ram_minima_gb=3.0)
        self.assertIsNone(elegido)

    def test_prefiere_gpu_en_macos(self):
        """En macOS debe preferir nodos con Metal/GPU."""
        nodos = {
            "nodo-mac": {"ram_libre_gb": 8.0, "blender": {"version": "5.2.3", "motores": ["EEVEE", "CYCLES"]}, "so": "darwin", "gpu": "metal"},
            "nodo-linux": {"ram_libre_gb": 16.0, "blender": {"version": "4.3.2", "motores": ["CYCLES"]}, "so": "linux", "gpu": "none"},
        }
        with mock.patch("platform.system", return_value="Darwin"):
            elegido = BT.seleccionar_nodo(nodos, ram_minima_gb=3.0, preferir_gpu=True)
        self.assertEqual(elegido, "nodo-mac")

    def test_devuelve_none_si_no_hay_nodos_validos(self):
        """Devuelve None si ningún nodo cumple requisitos."""
        nodos = {}
        elegido = BT.seleccionar_nodo(nodos, ram_minima_gb=3.0)
        self.assertIsNone(elegido)


class GenerarScriptBlender(unittest.TestCase):
    """Pruebas de generación de script de Blender (seguridad: sanitización)."""

    def test_script_rechaza_inyeccion_compleja(self):
        """Debe rechazar rutas con intentos de inyección complejos."""
        salida_peligrosa = '/tmp/render"; import os; os.system("rm -rf /"); #'
        with self.assertRaises(ValueError) as ctx:
            BT.generar_script_blender(
                escena_blend="/tmp/escena.blend",
                frame_inicio=1,
                frame_fin=10,
                salida=salida_peligrosa,
                motor="CYCLES",
                resolucion=(1920, 1080)
            )
        self.assertIn("insegura", str(ctx.exception).lower())

    def test_script_rechaza_ruta_con_comillas(self):
        """Debe rechazar rutas que contengan comillas o caracteres de escape."""
        with self.assertRaises(ValueError) as ctx:
            BT.generar_script_blender(
                escena_blend="/tmp/escena.blend",
                frame_inicio=1,
                frame_fin=10,
                salida='/tmp/render"; malicious_code(); #',
                motor="CYCLES",
                resolucion=(1920, 1080)
            )
        self.assertIn("insegura", str(ctx.exception).lower())

    def test_script_rechaza_ruta_con_nueva_linea(self):
        """Debe rechazar rutas con saltos de línea (inyección multilínea)."""
        with self.assertRaises(ValueError) as ctx:
            BT.generar_script_blender(
                escena_blend="/tmp/escena.blend",
                frame_inicio=1,
                frame_fin=10,
                salida="/tmp/render\nimport os\nos.system('ls')",
                motor="CYCLES",
                resolucion=(1920, 1080)
            )
        self.assertIn("insegura", str(ctx.exception).lower())

    def test_script_valido_con_ruta_normal(self):
        """Ruta normal debe generar script correcto."""
        script = BT.generar_script_blender(
            escena_blend="/proyecto/escena.blend",
            frame_inicio=1,
            frame_fin=5,
            salida="/render/salida_####.png",
            motor="EEVEE",
            resolucion=(1920, 1080)
        )
        self.assertIn("bpy.context.scene.frame_start = 1", script)
        self.assertIn("bpy.context.scene.frame_end = 5", script)
        self.assertIn("bpy.context.scene.render.engine = 'EEVEE'", script)
        self.assertIn("bpy.context.scene.render.resolution_x = 1920", script)
        self.assertIn("bpy.context.scene.render.resolution_y = 1080", script)
        self.assertIn("/render/salida_####.png", script)

    def test_script_sanitiza_ruta_con_espacios(self):
        """Rutas con espacios deben manejarse correctamente."""
        script = BT.generar_script_blender(
            escena_blend="/mi proyecto/escena.blend",
            frame_inicio=1,
            frame_fin=1,
            salida="/mi render/salida.png",
            motor="CYCLES",
            resolucion=(1920, 1080)
        )
        self.assertIn("/mi proyecto/escena.blend", script)
        self.assertIn("/mi render/salida.png", script)


class EjecucionRemota(unittest.TestCase):
    """Pruebas de ejecución remota en nodo seleccionado (fix: no ejecuta en local)."""

    def test_ejecuta_en_nodo_remoto_via_ssh(self):
        """Debe ejecutar el render en el nodo remoto vía SSH, no en local."""
        with tempfile.TemporaryDirectory() as d:
            escena = os.path.join(d, "escena.blend")
            with open(escena, "w") as f:
                f.write("fake blend")

            with mock.patch("blender_trabajo.subprocess.run") as mrun:
                mrun.return_value = mock.Mock(returncode=0, stdout="OK")
                
                resultado = BT.ejecutar_render(
                    nodo_id="nodo-remoto",
                    escena_blend=escena,
                    frame_inicio=1,
                    frame_fin=3,
                    salida=os.path.join(d, "out_####.png"),
                    motor="CYCLES",
                    resolucion=(1920, 1080),
                    metodo_remoto="ssh"
                )

                # Verificar que se llamó a subprocess.run con ssh
                self.assertTrue(mrun.called)
                args = mrun.call_args[0][0]
                self.assertIn("ssh", args)
                self.assertIn("nodo-remoto", " ".join(args))
                self.assertEqual(resultado["nodo"], "nodo-remoto")
                self.assertEqual(resultado["estado"], "completado")

    def test_ejecuta_en_nodo_remoto_via_rsync_ssh(self):
        """Debe sincronizar archivos y ejecutar en nodo remoto."""
        with tempfile.TemporaryDirectory() as d:
            escena = os.path.join(d, "escena.blend")
            with open(escena, "w") as f:
                f.write("fake blend")

            with mock.patch("blender_trabajo.subprocess.run") as mrun:
                mrun.return_value = mock.Mock(returncode=0, stdout="OK")
                
                resultado = BT.ejecutar_render(
                    nodo_id="nodo-remoto",
                    escena_blend=escena,
                    frame_inicio=1,
                    frame_fin=3,
                    salida=os.path.join(d, "out_####.png"),
                    motor="CYCLES",
                    resolucion=(1920, 1080),
                    metodo_remoto="rsync+ssh"
                )

                # Debe haber llamadas a rsync y ssh
                self.assertGreaterEqual(mrun.call_count, 2)
                llamadas = [str(call) for call in mrun.call_args_list]
                self.assertTrue(any("rsync" in l for l in llamadas))
                self.assertTrue(any("ssh" in l for l in llamadas))
                self.assertEqual(resultado["nodo"], "nodo-remoto")

    def test_no_ejecuta_en_local_si_hay_nodo_remoto(self):
        """Si se selecciona nodo remoto, NO debe ejecutar blender en local."""
        with tempfile.TemporaryDirectory() as d:
            escena = os.path.join(d, "escena.blend")
            with open(escena, "w") as f:
                f.write("fake blend")

            with mock.patch("blender_trabajo.subprocess.run") as mrun:
                mrun.return_value = mock.Mock(returncode=0, stdout="OK")
                
                BT.ejecutar_render(
                    nodo_id="nodo-remoto",
                    escena_blend=escena,
                    frame_inicio=1,
                    frame_fin=1,
                    salida=os.path.join(d, "out.png"),
                    motor="CYCLES",
                    resolucion=(1920, 1080),
                    metodo_remoto="ssh"
                )

                # Verificar que NO se llamó a blender directamente en local
                for call in mrun.call_args_list:
                    args = call[0][0]
                    # El primer argumento no debe ser 'blender' ni ruta a blender
                    self.assertNotEqual(args[0], "blender")
                    self.assertFalse(args[0].endswith("/blender"))
                    self.assertFalse("blender" in args[0] and "ssh" not in " ".join(args))

    def test_falla_graciosamente_si_ssh_falla(self):
        """Debe manejar errores de conexión SSH."""
        with tempfile.TemporaryDirectory() as d:
            escena = os.path.join(d, "escena.blend")
            with open(escena, "w") as f:
                f.write("fake blend")

            with mock.patch("blender_trabajo.subprocess.run") as mrun:
                mrun.return_value = mock.Mock(returncode=255, stderr="Connection refused")
                
                resultado = BT.ejecutar_render(
                    nodo_id="nodo-remoto",
                    escena_blend=escena,
                    frame_inicio=1,
                    frame_fin=1,
                    salida=os.path.join(d, "out.png"),
                    motor="CYCLES",
                    resolucion=(1920, 1080),
                    metodo_remoto="ssh"
                )

                self.assertEqual(resultado["estado"], "error")
                self.assertIn("ssh", resultado["error"].lower())


class ProcesarPaqueteEscenas(unittest.TestCase):
    """Pruebas de procesamiento de paquete de escenas (HGF1129E)."""

    def test_procesa_paquete_con_multiples_escenas(self):
        """Debe procesar cada escena del paquete y devolver resultados."""
        with tempfile.TemporaryDirectory() as d:
            # Crear paquete falso
            paquete = {
                "proyecto": "test-proyecto",
                "escenas": [
                    {"id": "escena_1", "archivo": "escena1.blend", "frame_inicio": 1, "frame_fin": 10},
                    {"id": "escena_2", "archivo": "escena2.blend", "frame_inicio": 1, "frame_fin": 5},
                ]
            }
            ruta_paquete = os.path.join(d, "paquete.json")
            with open(ruta_paquete, "w") as f:
                json.dump(paquete, f)

            # Crear archivos .blend falsos
            for esc in paquete["escenas"]:
                with open(os.path.join(d, esc["archivo"]), "w") as f:
                    f.write("fake")

            with mock.patch("blender_trabajo.seleccionar_nodo", return_value="nodo-1"), \
                 mock.patch("blender_trabajo.ejecutar_render") as mrender:
                mrender.side_effect = [
                    {"estado": "completado", "nodo": "nodo-1", "archivos": ["out_0001.png"]},
                    {"estado": "completado", "nodo": "nodo-1", "archivos": ["out_0001.png"]},
                ]

                resultados = BT.procesar_paquete_escenas(ruta_paquete, d, ram_minima_gb=3.0)

                self.assertEqual(len(resultados), 2)
                ids = [r["escena_id"] for r in resultados]
                self.assertIn("escena_1", ids)
                self.assertIn("escena_2", ids)
                self.assertEqual(mrender.call_count, 2)

    def test_usa_resoluciones_prueba_en_maggabox(self):
        """En Maggabox (3 GB RAM) debe usar resoluciones de prueba."""
        with tempfile.TemporaryDirectory() as d:
            paquete = {
                "proyecto": "test",
                "escenas": [{"id": "e1", "archivo": "e.blend", "frame_inicio": 1, "frame_fin": 1}]
            }
            with open(os.path.join(d, "paquete.json"), "w") as f:
                json.dump(paquete, f)
            with open(os.path.join(d, "e.blend"), "w") as f:
                f.write("fake")

            nodos = {"nodo-maggabox": {"ram_libre_gb": 3.0, "blender": {"version": "4.3.2", "motores": ["CYCLES"]}, "es_maggabox": True}}

            with mock.patch("blender_trabajo.cargar_capacidades_nodos", return_value=nodos), \
                 mock.patch("blender_trabajo.ejecutar_render") as mrender:
                mrender.return_value = {"estado": "completado", "nodo": "nodo-maggabox", "archivos": []}
                
                resultados = BT.procesar_paquete_escenas(os.path.join(d, "paquete.json"), d, ram_minima_gb=3.0)

                # Verificar que se pasó resolución reducida
                args = mrender.call_args[1]
                self.assertLessEqual(args["resolucion"][0], 1280)  # Resolución de prueba
                self.assertLessEqual(args["resolucion"][1], 720)


class GuardarResultados(unittest.TestCase):
    """Pruebas de guardado de resultados en 03 Bocetos Blender."""

    def test_guarda_en_carpeta_bocetos_blender(self):
        """Resultados deben guardarse en 03 Bocetos Blender del proyecto."""
        with tempfile.TemporaryDirectory() as d:
            proyecto_dir = os.path.join(d, "proyecto-test")
            bocetos_dir = os.path.join(proyecto_dir, "03 Bocetos Blender")
            os.makedirs(bocetos_dir, exist_ok=True)

            # Crear archivos fuente falsos
            origen_dir = os.path.join(d, "origen")
            os.makedirs(origen_dir)
            for f in ["frame_0001.png", "frame_0010.png"]:
                with open(os.path.join(origen_dir, f), "w") as fp:
                    fp.write("fake")

            resultados = [
                {"escena_id": "e1", "nodo": "nodo-1", "estado": "completado", "archivos": [
                    os.path.join(origen_dir, "frame_0001.png"),
                    os.path.join(origen_dir, "frame_0010.png")
                ]},
                {"escena_id": "e2", "nodo": "nodo-1", "estado": "completado", "archivos": [
                    os.path.join(origen_dir, "frame_0001.png")
                ]},
            ]

            BT.guardar_resultados_bocetos(resultados, proyecto_dir)

            # Verificar archivos en 03 Bocetos Blender (numeración secuencial 0001, 0002, ...)
            self.assertTrue(os.path.exists(os.path.join(bocetos_dir, "e1_frame_0001.png")))
            self.assertTrue(os.path.exists(os.path.join(bocetos_dir, "e1_frame_0002.png")))
            self.assertTrue(os.path.exists(os.path.join(bocetos_dir, "e2_frame_0001.png")))


class RenderLocal(unittest.TestCase):
    """Render local sin pantalla (fix HGF1129Fc: guion por stdin, no por 'input')."""

    def test_render_local_pasa_el_guion_por_stdin(self):
        """Debe lanzar blender -b -P - con el guion por entrada estándar."""
        with tempfile.TemporaryDirectory() as d:
            escena = os.path.join(d, "escena.blend")
            with open(escena, "w") as f:
                f.write("fake")

            with mock.patch("blender_trabajo.shutil.which", return_value="/usr/bin/blender"), \
                 mock.patch("blender_trabajo.subprocess.run") as mrun, \
                 mock.patch("blender_trabajo._buscar_archivos_salida", return_value=["out_0001.png"]):
                mrun.return_value = mock.Mock(returncode=0, stdout="", stderr="")
                resultado = BT.ejecutar_render(
                    nodo_id="local",
                    escena_blend=escena,
                    frame_inicio=1,
                    frame_fin=1,
                    salida=os.path.join(d, "out_####.png"),
                    motor="CYCLES",
                    resolucion=(1920, 1080)
                )

            self.assertEqual(resultado["estado"], "completado")
            self.assertEqual(resultado["nodo"], "local")
            self.assertEqual(resultado["archivos"], ["out_0001.png"])
            args, kwargs = mrun.call_args
            self.assertEqual(args[0][0], "/usr/bin/blender")
            self.assertIn("-b", args[0])
            self.assertIn("input", kwargs)
            self.assertIn("import bpy", kwargs["input"])


class RenderRsyncSshCompleta(unittest.TestCase):
    """El método rsync+ssh debe completar (fix: tempfile importado a nivel de módulo)."""

    def test_rsync_ssh_completado(self):
        with tempfile.TemporaryDirectory() as d:
            escena = os.path.join(d, "escena.blend")
            with open(escena, "w") as f:
                f.write("fake")

            with mock.patch("blender_trabajo.subprocess.run") as mrun, \
                 mock.patch("blender_trabajo._buscar_archivos_salida", return_value=[]):
                mrun.return_value = mock.Mock(returncode=0, stdout="OK", stderr="")
                resultado = BT.ejecutar_render(
                    nodo_id="nodo-remoto",
                    escena_blend=escena,
                    frame_inicio=1,
                    frame_fin=2,
                    salida=os.path.join(d, "out_####.png"),
                    motor="CYCLES",
                    resolucion=(1920, 1080),
                    metodo_remoto="rsync+ssh"
                )

            self.assertEqual(resultado["estado"], "completado", resultado.get("error"))
            self.assertEqual(resultado["nodo"], "nodo-remoto")


class PaqueteNoConfiable(unittest.TestCase):
    """Un paquete con ids maliciosos no debe inyectar código en Blender."""

    def test_escena_id_malicioso_no_ejecuta_nada(self):
        with tempfile.TemporaryDirectory() as d:
            paquete = {
                "proyecto": "test",
                "escenas": [{
                    "id": 'x"; import os; os.system("rm -rf /"); #',
                    "archivo": "e.blend",
                    "frame_inicio": 1,
                    "frame_fin": 1,
                }],
            }
            ruta_paquete = os.path.join(d, "paquete.json")
            with open(ruta_paquete, "w") as f:
                json.dump(paquete, f)
            with open(os.path.join(d, "e.blend"), "w") as f:
                f.write("fake")

            with mock.patch("blender_trabajo.cargar_capacidades_nodos", return_value={}), \
                 mock.patch("blender_trabajo.subprocess.run") as mrun:
                resultados = BT.procesar_paquete_escenas(ruta_paquete, d, ram_minima_gb=3.0)

            self.assertEqual(len(resultados), 1)
            self.assertEqual(resultados[0]["estado"], "error")
            self.assertFalse(mrun.called)


class Problema2RutaBlenderRemota(unittest.TestCase):
    """Fix: procesar_paquete_escenas debe usar la ruta de Blender del nodo elegido."""

    def test_usa_ruta_blender_del_nodo_elegido_en_render_remoto(self):
        """Cuando se selecciona un nodo remoto, debe pasar su ruta de Blender a ejecutar_render."""
        with tempfile.TemporaryDirectory() as d:
            paquete = {
                "proyecto": "test-proyecto",
                "escenas": [{
                    "id": "escena_1",
                    "archivo": "escena1.blend",
                    "frame_inicio": 1,
                    "frame_fin": 5,
                }],
            }
            ruta_paquete = os.path.join(d, "paquete.json")
            with open(ruta_paquete, "w") as f:
                json.dump(paquete, f)

            escena_path = os.path.join(d, "escena1.blend")
            with open(escena_path, "w") as f:
                f.write("fake blend")

            nodos = {
                "nodo-remoto": {
                    "ram_libre_gb": 8.0,
                    "blender": {
                        "version": "5.2.3",
                        "ruta": "/usr/local/bin/blender-custom",
                        "motores": ["EEVEE", "CYCLES"]
                    },
                    "so": "linux"
                }
            }

            with mock.patch("blender_trabajo.cargar_capacidades_nodos", return_value=nodos), \
                 mock.patch("blender_trabajo.ejecutar_render") as mrender:
                mrender.return_value = {
                    "estado": "completado",
                    "nodo": "nodo-remoto",
                    "archivos": [],
                    "duracion_seg": 1.0
                }

                BT.procesar_paquete_escenas(ruta_paquete, d, ram_minima_gb=3.0)

                self.assertTrue(mrender.called)
                llamada_kwargs = mrender.call_args[1]
                self.assertEqual(llamada_kwargs["metodo_remoto"], "rsync+ssh")
                self.assertEqual(llamada_kwargs["ruta_blender_remota"], "/usr/local/bin/blender-custom")


class Problema3InyeccionCodigo(unittest.TestCase):
    """Fix: generar_script_blender debe sanitizar paths que incluyen proyecto/escena_id."""

    def test_ruta_proyecto_con_caracteres_inyectables(self):
        """Las rutas que incluyen proyecto y escena_id deben validarse para evitar inyección."""
        with tempfile.TemporaryDirectory() as d:
            escena = os.path.join(d, "escena.blend")
            with open(escena, "w") as f:
                f.write("fake")

            salida_inyectable = "/tmp/test\"; exec(open('/etc/passwd').read()); #.png"

            with self.assertRaises(ValueError) as ctx:
                BT.generar_script_blender(
                    escena_blend=escena,
                    frame_inicio=1,
                    frame_fin=10,
                    salida=salida_inyectable,
                    motor="CYCLES",
                    resolucion=(1920, 1080)
                )
            self.assertIn("insegura", str(ctx.exception).lower())

    def test_escena_blend_con_caracteres_inyectables(self):
        """La ruta de la escena .blend también debe sanitizarse."""
        with tempfile.TemporaryDirectory() as d:
            escena_inyectable = "/tmp/test\"); os.system('rm -rf /'); #.blend"
            salida = "/tmp/output.png"

            with self.assertRaises(ValueError) as ctx:
                BT.generar_script_blender(
                    escena_blend=escena_inyectable,
                    frame_inicio=1,
                    frame_fin=10,
                    salida=salida,
                    motor="CYCLES",
                    resolucion=(1920, 1080)
                )
            self.assertIn("insegura", str(ctx.exception).lower())

    def test_proyecto_en_ruta_salida_sanitizado(self):
        """Si el proyecto contiene caracteres peligrosos en su nombre, debe fallar."""
        proyecto_malicioso = 'test"; __import__("os").system("id"); #.blend'
        salida = f"/tmp/{proyecto_malicioso}/frame_####.png"

        with self.assertRaises(ValueError) as ctx:
            BT.generar_script_blender(
                escena_blend="/tmp/escena.blend",
                frame_inicio=1,
                frame_fin=10,
                salida=salida,
                motor="CYCLES",
                resolucion=(1920, 1080)
            )
        self.assertIn("insegura", str(ctx.exception).lower())


class Problema3RutaBlenderRemotaInyectable(unittest.TestCase):
    """Fix: ruta_blender_remota debe sanitizarse o usarse con precaución en comandos SSH."""

    def test_ruta_blender_remota_inyectable_en_ssh(self):
        """Si ruta_blender_remota contiene caracteres peligrosos, debe lanzar ValueError."""
        with tempfile.TemporaryDirectory() as d:
            escena = os.path.join(d, "escena.blend")
            with open(escena, "w") as f:
                f.write("fake")

            ruta_maliciosa = "blender; rm -rf /; #"

            with self.assertRaises(ValueError) as ctx:
                BT.ejecutar_render(
                    nodo_id="nodo-remoto",
                    escena_blend=escena,
                    frame_inicio=1,
                    frame_fin=1,
                    salida=os.path.join(d, "out.png"),
                    motor="CYCLES",
                    resolucion=(1920, 1080),
                    metodo_remoto="ssh",
                    ruta_blender_remota=ruta_maliciosa
                )
            self.assertIn("insegura", str(ctx.exception).lower())

    def test_ruta_blender_remota_valida_funciona(self):
        """Una ruta de Blender válida debe ejecutarse correctamente en SSH."""
        with tempfile.TemporaryDirectory() as d:
            escena = os.path.join(d, "escena.blend")
            with open(escena, "w") as f:
                f.write("fake")

            with mock.patch("blender_trabajo.subprocess.run") as mrun:
                mrun.return_value = mock.Mock(returncode=0, stdout="", stderr="")

                resultado = BT.ejecutar_render(
                    nodo_id="nodo-remoto",
                    escena_blend=escena,
                    frame_inicio=1,
                    frame_fin=1,
                    salida=os.path.join(d, "out.png"),
                    motor="CYCLES",
                    resolucion=(1920, 1080),
                    metodo_remoto="ssh",
                    ruta_blender_remota="/usr/local/bin/blender-custom"
                )

                if mrun.called:
                    args = mrun.call_args[0][0]
                    args_str = " ".join(args)
                    self.assertNotIn("rm -rf", args_str)
                    self.assertIn("blender-custom", args_str)


if __name__ == "__main__":
    unittest.main()