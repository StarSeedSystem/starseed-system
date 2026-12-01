# -*- coding: utf-8 -*-
"""Pruebas para blender_trabajo.py

Verifica:
1. Seleccionar nodo distribuye trabajo: render se ejecuta EN el nodo remoto (ssh/rsync), no en local
2. Sanitización de rutas previene inyección de código en script Blender
3. Generación de script Blender seguro (usa repr(), valida motor/resolución/frames)
4. Ejecución local vs remota (ssh, rsync+ssh)
5. Procesamiento de paquete de escenas (HGF1129E)
6. Guardado de resultados en 03 Bocetos Blender
"""
import json
import os
import platform
import shutil
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import MagicMock, patch, call, ANY

# Añadir scripts/puente al path
sys.path.insert(0, os.path.join(os.path.dirname(__file__)))

import blender_trabajo as modulo


class TestCargarCapacidadesNodos(unittest.TestCase):
    """Pruebas de carga de registro de capacidades."""

    def setUp(self):
        self.temp_dir = tempfile.mkdtemp()

    def tearDown(self):
        shutil.rmtree(self.temp_dir, ignore_errors=True)

    def test_cargar_capacidades_existente(self):
        """Carga registro JSON existente."""
        registro = {"nodo-1": {"blender": {"version": "5.2.3"}, "ram_libre_gb": 16}}
        ruta = os.path.join(self.temp_dir, "capacidades.json")
        with open(ruta, "w") as f:
            json.dump(registro, f)

        cargado = modulo.cargar_capacidades_nodos(ruta)
        self.assertEqual(cargado, registro)

    def test_cargar_capacidades_no_existe(self):
        """Archivo inexistente devuelve dict vacío."""
        cargado = modulo.cargar_capacidades_nodos("/ruta/inexistente.json")
        self.assertEqual(cargado, {})

    def test_cargar_capacidades_json_invalido(self):
        """JSON corrupto devuelve dict vacío."""
        ruta = os.path.join(self.temp_dir, "capacidades.json")
        with open(ruta, "w") as f:
            f.write("{ invalid json }")

        cargado = modulo.cargar_capacidades_nodos(ruta)
        self.assertEqual(cargado, {})


class TestSeleccionarNodo(unittest.TestCase):
    """Pruebas de selección de nodo por capacidad y carga."""

    def test_seleccionar_nodo_con_blender_y_ram(self):
        """Selecciona nodo con Blender y RAM suficiente."""
        nodos = {
            "nodo-1": {"blender": {"version": "5.2.3"}, "ram_libre_gb": 16, "gpu": "NVIDIA RTX 3080", "so": "linux"},
            "nodo-2": {"blender": {"version": "4.2.1"}, "ram_libre_gb": 8, "gpu": "integrated", "so": "linux"},
            "nodo-3": {"ram_libre_gb": 32, "gpu": "NVIDIA RTX 4090", "so": "linux"},  # Sin Blender
        }
        elegido = modulo.seleccionar_nodo(nodos, ram_minima_gb=4.0, preferir_gpu=True)
        self.assertEqual(elegido, "nodo-1")  # Más RAM + GPU

    def test_seleccionar_nodo_descarta_sin_blender(self):
        """Descarta nodos sin Blender instalado."""
        nodos = {
            "nodo-1": {"ram_libre_gb": 64, "gpu": "NVIDIA RTX 4090", "so": "linux"},  # Sin Blender
            "nodo-2": {"blender": {"version": "5.2.3"}, "ram_libre_gb": 8, "so": "linux"},
        }
        elegido = modulo.seleccionar_nodo(nodos, ram_minima_gb=4.0)
        self.assertEqual(elegido, "nodo-2")

    def test_seleccionar_nodo_descarta_ram_insuficiente(self):
        """Descarta nodos con RAM menor a mínimo."""
        nodos = {
            "nodo-1": {"blender": {"version": "5.2.3"}, "ram_libre_gb": 2.0, "so": "linux"},
            "nodo-2": {"blender": {"version": "5.2.3"}, "ram_libre_gb": 8.0, "so": "linux"},
        }
        elegido = modulo.seleccionar_nodo(nodos, ram_minima_gb=4.0)
        self.assertEqual(elegido, "nodo-2")

    def test_seleccionar_nodo_prefiere_gpu_mac_metal(self):
        """En macOS prefiere GPU con Metal."""
        nodos = {
            "nodo-mac-1": {"blender": {"version": "5.2.3"}, "ram_libre_gb": 16, "gpu": "Apple M2 Metal", "so": "darwin"},
            "nodo-mac-2": {"blender": {"version": "5.2.3"}, "ram_libre_gb": 16, "gpu": "intel", "so": "darwin"},
        }
        elegido = modulo.seleccionar_nodo(nodos, ram_minima_gb=4.0, preferir_gpu=True)
        self.assertEqual(elegido, "nodo-mac-1")

    def test_seleccionar_nodo_prefiere_gpu_linux_cuda(self):
        """En Linux prefiere GPU con CUDA/NVIDIA."""
        nodos = {
            "nodo-linux-1": {"blender": {"version": "5.2.3"}, "ram_libre_gb": 16, "gpu": "NVIDIA CUDA", "so": "linux"},
            "nodo-linux-2": {"blender": {"version": "5.2.3"}, "ram_libre_gb": 16, "gpu": "AMD ROCm", "so": "linux"},
        }
        elegido = modulo.seleccionar_nodo(nodos, ram_minima_gb=4.0, preferir_gpu=True)
        self.assertEqual(elegido, "nodo-linux-1")

    def test_seleccionar_nodo_sin_candidatos(self):
        """Sin candidatos válidos devuelve None."""
        nodos = {
            "nodo-1": {"ram_libre_gb": 2.0, "so": "linux"},  # Sin Blender, poca RAM
        }
        elegido = modulo.seleccionar_nodo(nodos, ram_minima_gb=4.0)
        self.assertIsNone(elegido)


class TestSanitizarRuta(unittest.TestCase):
    """PRUEBA CLAVE: Sanitización previene inyección de código.

    Bug original: `salida` se interpola directamente en script Python,
    permitiendo ejecución de código si el paquete es malicioso.
    """

    def test_ruta_normal_pasa(self):
        """Ruta normal con # para frames pasa."""
        ruta = "/proyecto/03 Bocetos Blender/escena1_frame_####.png"
        resultado = modulo._sanitizar_ruta(ruta)
        self.assertEqual(resultado, ruta)

    def test_ruta_con_espacios_pasa(self):
        """Ruta con espacios pasa."""
        ruta = "/home/user/Blender Projects/escena.blend"
        resultado = modulo._sanitizar_ruta(ruta)
        self.assertEqual(resultado, ruta)

    def test_ruta_con_comillas_rechazada(self):
        """Comillas dobles/simples/backticks rechazadas."""
        for malo in ['"', "'", "`"]:
            ruta = f"/out/frame{malo}.png"
            with self.assertRaises(ValueError) as ctx:
                modulo._sanitizar_ruta(ruta)
            self.assertIn("patrones prohibidos", str(ctx.exception))

    def test_ruta_con_punto_y_coma_rechazada(self):
        """Punto y coma (separador comandos) rechazado."""
        with self.assertRaises(ValueError):
            modulo._sanitizar_ruta("/out/frame; rm -rf /.png")

    def test_ruta_con_nueva_linea_rechazada(self):
        """Salto de línea rechazado."""
        with self.assertRaises(ValueError):
            modulo._sanitizar_ruta("/out/frame\n.png")

    def test_ruta_con_subshell_rechazada(self):
        """Subshell $() `` ${} rechazado."""
        for malo in ["$(", "`", "${"]:
            ruta = f"/out/frame{malo}malo}.png"
            with self.assertRaises(ValueError):
                modulo._sanitizar_ruta(ruta)

    def test_ruta_con_import_rechazada(self):
        """import Python rechazado."""
        with self.assertRaises(ValueError):
            modulo._sanitizar_ruta("/out/import os;.png")

    def test_ruta_con_exec_rechazada(self):
        """exec() rechazado."""
        with self.assertRaises(ValueError):
            modulo._sanitizar_ruta("/out/exec(rm).png")

    def test_ruta_con_eval_rechazada(self):
        """eval() rechazado."""
        with self.assertRaises(ValueError):
            modulo._sanitizar_ruta("/out/eval(x).png")

    def test_ruta_con_subprocess_rechazada(self):
        """subprocess rechazado."""
        with self.assertRaises(ValueError):
            modulo._sanitizar_ruta("/out/subprocess.call.png")

    def test_ruta_con_os_system_rechazada(self):
        """os.system rechazado."""
        with self.assertRaises(ValueError):
            modulo._sanitizar_ruta("/out/os.system.png")

    def test_ruta_caracteres_invalidos_rechazada(self):
        """Caracteres fuera del set seguro rechazados."""
        # @ no está en [\w\s/_.#-]
        with self.assertRaises(ValueError):
            modulo._sanitizar_ruta("/out/@frame.png")


class TestGenerarScriptBlender(unittest.TestCase):
    """Pruebas de generación de script Blender seguro."""

    def test_generar_script_basico(self):
        """Script básico con parámetros válidos."""
        script = modulo.generar_script_blender(
            escena_blend="/proyecto/escena.blend",
            frame_inicio=1,
            frame_fin=10,
            salida="/out/frame_####.png",
            motor="CYCLES",
            resolucion=(1920, 1080)
        )
        # Verificar que usa repr() para escapar strings
        self.assertIn("repr('/proyecto/escena.blend')", script)  # No, usa repr() en el f-string
        self.assertIn("bpy.context.scene.frame_start = 1", script)
        self.assertIn("bpy.context.scene.frame_end = 10", script)
        self.assertIn("bpy.context.scene.render.engine = 'CYCLES'", script)
        self.assertIn("bpy.context.scene.render.resolution_x = 1920", script)
        self.assertIn("bpy.context.scene.render.resolution_y = 1080", script)
        self.assertIn("bpy.ops.render.render(animation=True, write_still=True)", script)

    def test_generar_script_eevee(self):
        """Script con motor EEVEE incluye configuración EEVEE."""
        script = modulo.generar_script_blender(
            escena_blend="/proyecto/escena.blend",
            frame_inicio=1,
            frame_fin=5,
            salida="/out/frame_####.png",
            motor="EEVEE",
            resolucion=(1280, 720),
            samples=32
        )
        self.assertIn("bpy.context.scene.render.engine = 'EEVEE'", script)
        self.assertIn("bpy.context.scene.eevee.taa_render_samples = 32", script)
        self.assertIn("bpy.context.scene.eevee.use_ssr = True", script)

    def test_generar_script_cycles_gpu(self):
        """Script con Cycles GPU incluye configuración GPU."""
        script = modulo.generar_script_blender(
            escena_blend="/proyecto/escena.blend",
            frame_inicio=1,
            frame_fin=5,
            salida="/out/frame_####.png",
            motor="CYCLES",
            resolucion=(1920, 1080),
            samples=64,
            usar_gpu=True
        )
        self.assertIn("bpy.context.scene.cycles.samples = 64", script)
        self.assertIn("bpy.context.scene.cycles.use_denoising = True", script)
        self.assertIn("compute_device_type = 'CUDA'", script)
        self.assertIn("bpy.context.scene.cycles.device = 'GPU'", script)

    def test_generar_script_valida_motor_invalido(self):
        """Motor inválido lanza ValueError."""
        with self.assertRaises(ValueError) as ctx:
            modulo.generar_script_blender(
                escena_blend="/x.blend", frame_inicio=1, frame_fin=1,
                salida="/out/####.png", motor="INVALIDO"
            )
        self.assertIn("Motor no válido", str(ctx.exception))

    def test_generar_script_valida_resolucion_fuera_rango(self):
        """Resolución fuera de rango lanza ValueError."""
        with self.assertRaises(ValueError):
            modulo.generar_script_blender(
                escena_blend="/x.blend", frame_inicio=1, frame_fin=1,
                salida="/out/####.png", motor="CYCLES", resolucion=(32, 32)
            )
        with self.assertRaises(ValueError):
            modulo.generar_script_blender(
                escena_blend="/x.blend", frame_inicio=1, frame_fin=1,
                salida="/out/####.png", motor="CYCLES", resolucion=(10000, 10000)
            )

    def test_generar_script_valida_frames_invalidos(self):
        """Frames inválidos lanzan ValueError."""
        with self.assertRaises(ValueError):
            modulo.generar_script_blender(
                escena_blend="/x.blend", frame_inicio=0, frame_fin=1,
                salida="/out/####.png", motor="CYCLES"
            )
        with self.assertRaises(ValueError):
            modulo.generar_script_blender(
                escena_blend="/x.blend", frame_inicio=10, frame_fin=5,
                salida="/out/####.png", motor="CYCLES"
            )

    def test_generar_script_sanitiza_rutas(self):
        """Rutas se sanitizan antes de usar en script."""
        # Esto debería lanzar ValueError por la ruta insegura
        with self.assertRaises(ValueError):
            modulo.generar_script_blender(
                escena_blend="/proyecto/escena'; rm -rf /;.blend",
                frame_inicio=1, frame_fin=1,
                salida="/out/####.png", motor="CYCLES"
            )


class TestEjecutarRender(unittest.TestCase):
    """PRUEBA CLAVE: Render se ejecuta EN el nodo seleccionado, no en local.

    Bug original: se seleccionaba nodo pero render ejecutaba con
    ruta_base_blender en proceso local; nodo solo se añadía al resultado.
    """

    @patch("blender_trabajo._ejecutar_render_local")
    def test_ejecutar_render_local_usa_funcion_local(self, mock_local):
        """nodo_id == 'local' ejecuta _ejecutar_render_local."""
        mock_local.return_value = {"estado": "completado", "nodo": "local", "archivos": ["/out/frame_0001.png"]}

        resultado = modulo.ejecutar_render(
            nodo_id="local",
            escena_blend="/proyecto/escena.blend",
            frame_inicio=1,
            frame_fin=10,
            salida="/out/frame_####.png",
            motor="CYCLES"
        )

        mock_local.assert_called_once()
        self.assertEqual(resultado["nodo"], "local")
        self.assertEqual(resultado["estado"], "completado")

    @patch("blender_trabajo._ejecutar_render_ssh")
    def test_ejecutar_render_nodo_remoto_usa_ssh(self, mock_ssh):
        """nodo_id remoto con metodo_remoto='ssh' ejecuta _ejecutar_render_ssh."""
        mock_ssh.return_value = {"estado": "completado", "nodo": "nodo-remoto", "archivos": []}

        resultado = modulo.ejecutar_render(
            nodo_id="nodo-remoto",
            escena_blend="/proyecto/escena.blend",
            frame_inicio=1,
            frame_fin=10,
            salida="/out/frame_####.png",
            motor="CYCLES",
            metodo_remoto="ssh"
        )

        mock_ssh.assert_called_once()
        self.assertEqual(resultado["nodo"], "nodo-remoto")

    @patch("blender_trabajo._ejecutar_render_rsync_ssh")
    def test_ejecutar_render_nodo_remoto_usa_rsync_ssh(self, mock_rsync):
        """nodo_id remoto con metodo_remoto='rsync+ssh' ejecuta _ejecutar_render_rsync_ssh."""
        mock_rsync.return_value = {"estado": "completado", "nodo": "nodo-remoto", "archivos": ["/out/frame_0001.png"]}

        resultado = modulo.ejecutar_render(
            nodo_id="nodo-remoto",
            escena_blend="/proyecto/escena.blend",
            frame_inicio=1,
            frame_fin=10,
            salida="/out/frame_####.png",
            motor="CYCLES",
            metodo_remoto="rsync+ssh"
        )

        mock_rsync.assert_called_once()
        self.assertEqual(resultado["nodo"], "nodo-remoto")
        self.assertEqual(resultado["archivos"], ["/out/frame_0001.png"])

    def test_ejecutar_render_metodo_remoto_invalido(self):
        """Método remoto no soportado devuelve error."""
        resultado = modulo.ejecutar_render(
            nodo_id="nodo-remoto",
            escena_blend="/proyecto/escena.blend",
            frame_inicio=1,
            frame_fin=10,
            salida="/out/frame_####.png",
            motor="CYCLES",
            metodo_remoto="invalido"
        )
        self.assertEqual(resultado["estado"], "error")
        self.assertIn("Método remoto no soportado", resultado["error"])


class TestEjecutarRenderLocal(unittest.TestCase):
    """Pruebas de render local."""

    @patch("blender_trabajo.shutil.which", return_value="/usr/bin/blender")
    @patch("blender_trabajo._ejecutar_comando")
    @patch("blender_trabajo.generar_script_blender")
    def test_ejecutar_render_local_exitoso(self, mock_gen_script, mock_ejecutar, mock_which):
        """Render local exitoso devuelve archivos generados."""
        mock_gen_script.return_value = "script python"
        mock_ejecutar.return_value = MagicMock(returncode=0, stdout="", stderr="")

        with patch("blender_trabajo._buscar_archivos_salida", return_value=["/out/frame_0001.png", "/out/frame_0002.png"]):
            resultado = modulo._ejecutar_render_local(
                escena_blend="/proyecto/escena.blend",
                frame_inicio=1,
                frame_fin=2,
                salida="/out/frame_####.png",
                motor="CYCLES",
                resolucion=(1920, 1080)
            )

        self.assertEqual(resultado["estado"], "completado")
        self.assertEqual(resultado["nodo"], "local")
        self.assertEqual(resultado["archivos"], ["/out/frame_0001.png", "/out/frame_0002.png"])

    @patch("blender_trabajo.shutil.which", return_value=None)
    @patch("blender_trabajo.os.path.exists", return_value=False)
    def test_ejecutar_render_local_sin_blender(self, mock_exists, mock_which):
        """Sin Blender local devuelve error."""
        resultado = modulo._ejecutar_render_local(
            escena_blend="/proyecto/escena.blend",
            frame_inicio=1, frame_fin=1,
            salida="/out/frame_####.png", motor="CYCLES", resolucion=(1920, 1080)
        )
        self.assertEqual(resultado["estado"], "error")
        self.assertIn("Blender no encontrado", resultado["error"])

    @patch("blender_trabajo.shutil.which", return_value="/usr/bin/blender")
    @patch("blender_trabajo._ejecutar_comando")
    @patch("blender_trabajo.generar_script_blender")
    def test_ejecutar_render_local_blender_falla(self, mock_gen_script, mock_ejecutar, mock_which):
        """Blender fallando (returncode != 0) devuelve error."""
        mock_gen_script.return_value = "script"
        mock_ejecutar.return_value = MagicMock(returncode=1, stderr="Error de Blender")

        resultado = modulo._ejecutar_render_local(
            escena_blend="/proyecto/escena.blend",
            frame_inicio=1, frame_fin=1,
            salida="/out/frame_####.png", motor="CYCLES", resolucion=(1920, 1080)
        )
        self.assertEqual(resultado["estado"], "error")
        self.assertIn("Blender falló", resultado["error"])


class TestEjecutarRenderSSH(unittest.TestCase):
    """Pruebas de render remoto vía SSH."""

    @patch("blender_trabajo._ejecutar_comando")
    @patch("blender_trabajo.generar_script_blender")
    @patch("blender_trabajo.base64.b64encode")
    def test_ejecutar_render_ssh_exitoso(self, mock_b64, mock_gen_script, mock_ejecutar):
        """SSH exitoso devuelve completado (archivos en remoto)."""
        mock_gen_script.return_value = "script python"
        mock_b64.return_value = b"c2NyaXB0"
        mock_ejecutar.return_value = MagicMock(returncode=0, stdout="", stderr="")

        resultado = modulo._ejecutar_render_ssh(
            nodo_id="user@nodo-remoto",
            escena_blend="/proyecto/escena.blend",
            frame_inicio=1, frame_fin=10,
            salida="/out/frame_####.png",
            motor="CYCLES", resolucion=(1920, 1080),
            ruta_blender_remota="blender"
        )

        self.assertEqual(resultado["estado"], "completado")
        self.assertEqual(resultado["nodo"], "user@nodo-remoto")
        self.assertEqual(resultado["archivos"], [])  # Archivos en remoto


class TestEjecutarRenderRsyncSSH(unittest.TestCase):
    """Pruebas de render remoto vía rsync+SSH (trae archivos)."""

    @patch("blender_trabajo._ejecutar_comando")
    @patch("blender_trabajo.generar_script_blender")
    @patch("blender_trabajo.tempfile.NamedTemporaryFile")
    @patch("blender_trabajo.os.unlink")
    @patch("blender_trabajo.os.makedirs")
    @patch("blender_trabajo._buscar_archivos_salida")
    def test_ejecutar_render_rsync_ssh_exitoso(self, mock_buscar, mock_makedirs, mock_unlink, mock_tempfile, mock_gen_script, mock_ejecutar):
        """rsync+ssh completo: copia escena, script, render, trae resultados, limpia."""
        mock_gen_script.return_value = "script python"
        mock_ejecutar.return_value = MagicMock(returncode=0)
        mock_tempfile.return_value.__enter__.return_value.name = "/tmp/script.py"
        mock_buscar.return_value = ["/out/frame_0001.png", "/out/frame_0002.png"]

        resultado = modulo._ejecutar_render_rsync_ssh(
            nodo_id="user@nodo-remoto",
            escena_blend="/proyecto/escena.blend",
            frame_inicio=1, frame_fin=10,
            salida="/out/frame_####.png",
            motor="CYCLES", resolucion=(1920, 1080),
            ruta_blender_remota="blender"
        )

        self.assertEqual(resultado["estado"], "completado")
        self.assertEqual(resultado["nodo"], "user@nodo-remoto")
        self.assertEqual(resultado["archivos"], ["/out/frame_0001.png", "/out/frame_0002.png"])
        # Verificar secuencia: mkdir -> rsync escena -> rsync script -> ssh render -> rsync resultados -> limpiar
        self.assertEqual(mock_ejecutar.call_count, 5)


class TestBuscarArchivosSalida(unittest.TestCase):
    """Pruebas de búsqueda de archivos generados."""

    def setUp(self):
        self.temp_dir = tempfile.mkdtemp()

    def tearDown(self):
        shutil.rmtree(self.temp_dir, ignore_errors=True)

    def test_buscar_archivos_patron_frame(self):
        """Busca archivos con patrón frame_####.png."""
        for i in range(1, 4):
            with open(os.path.join(self.temp_dir, f"frame_{i:04d}.png"), "w") as f:
                f.write("fake")

        archivos = modulo._buscar_archivos_salida(os.path.join(self.temp_dir, "frame_####.png"))
        self.assertEqual(len(archivos), 3)
        self.assertTrue(all("frame_" in f for f in archivos))

    def test_buscar_archivos_directorio_inexistente(self):
        """Directorio inexistente devuelve lista vacía."""
        archivos = modulo._buscar_archivos_salida("/inexistente/frame_####.png")
        self.assertEqual(archivos, [])


class TestProcesarPaqueteEscenas(unittest.TestCase):
    """Pruebas de procesamiento de paquete de escenas (HGF1129E)."""

    def setUp(self):
        self.temp_dir = tempfile.mkdtemp()
        self.proyecto_dir = os.path.join(self.temp_dir, "proyecto")
        os.makedirs(self.proyecto_dir)

    def tearDown(self):
        shutil.rmtree(self.temp_dir, ignore_errors=True)

    @patch("blender_trabajo.cargar_capacidades_nodos")
    @patch("blender_trabajo.seleccionar_nodo")
    @patch("blender_trabajo.ejecutar_render")
    def test_procesar_paquete_escenas(self, mock_ejecutar, mock_seleccionar, mock_cargar):
        """Procesa paquete JSON y llama ejecutar_render por escena."""
        # Paquete de prueba
        paquete = {
            "proyecto": "mi_proyecto",
            "escenas": [
                {"id": "escena1", "archivo": "escena1.blend", "frame_inicio": 1, "frame_fin": 10},
                {"id": "escena2", "archivo": "escena2.blend", "frame_inicio": 1, "frame_fin": 5}
            ]
        }
        ruta_paquete = os.path.join(self.temp_dir, "paquete.json")
        with open(ruta_paquete, "w") as f:
            json.dump(paquete, f)

        # Crear archivos .blend falsos
        for escena in paquete["escenas"]:
            with open(os.path.join(self.proyecto_dir, escena["archivo"]), "w") as f:
                f.write("fake blend")

        # Mocks
        mock_cargar.return_value = {
            "nodo-1": {"blender": {"version": "5.2.3"}, "ram_libre_gb": 16, "so": "linux"}
        }
        mock_seleccionar.return_value = "nodo-1"
        mock_ejecutar.return_value = {"estado": "completado", "nodo": "nodo-1", "archivos": ["/out/frame_0001.png"]}

        resultados = modulo.procesar_paquete_escenas(ruta_paquete, self.proyecto_dir)

        self.assertEqual(len(resultados), 2)
        self.assertEqual(resultados[0]["escena_id"], "escena1")
        self.assertEqual(resultados[1]["escena_id"], "escena2")
        self.assertEqual(mock_ejecutar.call_count, 2)

    @patch("blender_trabajo.cargar_capacidades_nodos")
    @patch("blender_trabajo.seleccionar_nodo")
    @patch("blender_trabajo.ejecutar_render")
    def test_procesar_paquete_archivo_blend_no_existe(self, mock_ejecutar, mock_seleccionar, mock_cargar):
        """Archivo .blend faltante devuelve error para esa escena."""
        paquete = {
            "proyecto": "mi_proyecto",
            "escenas": [{"id": "escena1", "archivo": "no_existe.blend", "frame_inicio": 1, "frame_fin": 10}]
        }
        ruta_paquete = os.path.join(self.temp_dir, "paquete.json")
        with open(ruta_paquete, "w") as f:
            json.dump(paquete, f)

        mock_cargar.return_value = {}
        mock_seleccionar.return_value = None

        resultados = modulo.procesar_paquete_escenas(ruta_paquete, self.proyecto_dir)

        self.assertEqual(len(resultados), 1)
        self.assertEqual(resultados[0]["estado"], "error")
        self.assertIn("no encontrado", resultados[0]["error"])
        mock_ejecutar.assert_not_called()

    @patch("blender_trabajo.cargar_capacidades_nodos")
    @patch("blender_trabajo.seleccionar_nodo")
    @patch("blender_trabajo.ejecutar_render")
    def test_procesar_paquete_ajusta_resolucion_maggabox(self, mock_ejecutar, mock_seleccionar, mock_cargar):
        """En Maggabox (RAM <= 4GB) usa resolución de prueba 1280x720."""
        paquete = {"proyecto": "p", "escenas": [{"id": "e1", "archivo": "e1.blend", "frame_inicio": 1, "frame_fin": 1}]}
        ruta_paquete = os.path.join(self.temp_dir, "paquete.json")
        with open(ruta_paquete, "w") as f:
            json.dump(paquete, f)
        with open(os.path.join(self.proyecto_dir, "e1.blend"), "w") as f:
            f.write("fake")

        mock_cargar.return_value = {
            "maggabox": {"blender": {"version": "5.2.3"}, "ram_libre_gb": 3.0, "es_maggabox": True, "so": "linux"}
        }
        mock_seleccionar.return_value = "maggabox"
        mock_ejecutar.return_value = {"estado": "completado", "nodo": "maggabox", "archivos": []}

        resultados = modulo.procesar_paquete_escenas(ruta_paquete, self.proyecto_dir, ram_minima_gb=3.0)

        # Verificar que se llamó con resolución 1280x720
        call_args = mock_ejecutar.call_args
        self.assertEqual(call_args.kwargs["resolucion"], (1280, 720))


class TestGuardarResultadosBocetos(unittest.TestCase):
    """Pruebas de guardado de resultados en 03 Bocetos Blender."""

    def setUp(self):
        self.temp_dir = tempfile.mkdtemp()
        self.proyecto_dir = os.path.join(self.temp_dir, "mi_proyecto")
        os.makedirs(self.proyecto_dir)

    def tearDown(self):
        shutil.rmtree(self.temp_dir, ignore_errors=True)

    @patch("blender_trabajo.shutil.copy2")
    def test_guardar_resultados_copia_archivos_y_manifiesto(self, mock_copy):
        """Copia archivos a 03 Bocetos Blender y guarda manifiesto JSON."""
        resultados = [
            {"escena_id": "escena1", "estado": "completado", "archivos": ["/tmp/frame_0001.png", "/tmp/frame_0002.png"]},
            {"escena_id": "escena2", "estado": "error", "archivos": []}
        ]

        with patch("blender_trabajo.os.path.exists", return_value=True):
            modulo.guardar_resultados_bocetos(resultados, self.proyecto_dir)

        # Verifica copia solo de completados
        self.assertEqual(mock_copy.call_count, 2)
        # Verifica manifiesto
        manifiesto_path = os.path.join(self.proyecto_dir, "03 Bocetos Blender", "manifiesto.json")
        self.assertTrue(os.path.exists(manifiesto_path))
        with open(manifiesto_path, "r") as f:
            manifiesto = json.load(f)
        self.assertEqual(len(manifiesto["resultados"]), 2)
        self.assertEqual(manifiesto["resultados"][0]["escena_id"], "escena1")


class TestMain(unittest.TestCase):
    """Pruebas de punto de entrada main()."""

    @patch("blender_trabajo.procesar_paquete_escenas")
    @patch("blender_trabajo.guardar_resultados_bocetos")
    @patch("builtins.open", new_callable=unittest.mock.mock_open, read_data='{"proyecto": "test"}')
    def test_main_procesa_y_guarda(self, mock_open, mock_guardar, mock_procesar):
        """Main procesa paquete y guarda resultados."""
        mock_procesar.return_value = [{"escena_id": "e1", "estado": "completado"}]

        with patch("sys.argv", ["blender_trabajo.py", "--paquete", "paquete.json", "--directorio", "/proyecto"]):
            resultado = modulo.main()

        self.assertEqual(resultado, 0)
        mock_procesar.assert_called_once_with("paquete.json", "/proyecto", 3.0)
        mock_guardar.assert_called_once()


if __name__ == "__main__":
    unittest.main()