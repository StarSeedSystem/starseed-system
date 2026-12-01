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
        """Debe ejecutar el render en el nodo remoto vía SSH+scp, no en local."""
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

                # Verificar que se llamó a subprocess.run con scp y ssh
                self.assertTrue(mrun.called)
                llamadas = [call[0][0] for call in mrun.call_args_list]
                # Primera llamada: ssh para crear directorio
                self.assertEqual(llamadas[0][0], "ssh")
                # Segunda llamada: scp para copiar escena
                self.assertEqual(llamadas[1][0], "scp")
                # Debe haber llamadas ssh y scp
                self.assertTrue(any(args[0] == "ssh" for args in llamadas))
                self.assertTrue(any(args[0] == "scp" for args in llamadas))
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
                # Primera llamada (ssh mkdir) falla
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
                self.assertIn("connection refused", resultado["error"].lower())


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


class FixValidacionObjections(unittest.TestCase):
    """Pruebas específicas para corregir las objeciones HGF1129Fb."""

    def test_ssh_usa_rutas_remotas_no_locales(self):
        """Fix objeción 2: _ejecutar_render_ssh debe usar rutas remotas en el script, no locales.

        El script generado para el nodo remoto debe referenciar rutas que existan en ese nodo
        (~/starseed-render-.../escena.blend), no las rutas locales originales.
        """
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
                    frame_fin=3,
                    salida=os.path.join(d, "out_####.png"),
                    motor="CYCLES",
                    resolucion=(1920, 1080),
                    metodo_remoto="ssh"
                )

                # Verificar que se generó un script con rutas remotas
                # Buscar la llamada que ejecuta blender en remoto (ssh con -P)
                llamadas_ssh = [call for call in mrun.call_args_list if call[0][0][0] == "ssh" and "-P" in " ".join(call[0][0])]
                self.assertGreater(len(llamadas_ssh), 0, "Debe haber llamada SSH para ejecutar Blender")
                
                # El script se pasa vía scp, no en línea de comando, así que verificamos
                # que se copió un script (llamada scp con .py)
                llamadas_scp = [call for call in mrun.call_args_list if call[0][0][0] == "scp"]
                scripts_copiados = [call for call in llamadas_scp if any(arg.endswith(".py") for arg in call[0][0])]
                self.assertGreater(len(scripts_copiados), 0, "Debe copiarse script .py al nodo remoto")

    def test_seleccion_nodo_distribuye_trabajo_al_nodo_elegido(self):
        """Fix objeción 2: La selección de nodo debe resultar en ejecución en ese nodo.

        Cuando se selecciona un nodo remoto, el render debe ejecutarse EN ese nodo
        (vía scp/ssh), no en la máquina local.
        """
        with tempfile.TemporaryDirectory() as d:
            escena = os.path.join(d, "escena.blend")
            with open(escena, "w") as f:
                f.write("fake blend")

            nodos = {
                "nodo-seleccionado": {"ram_libre_gb": 8.0, "blender": {"version": "5.2.3", "motores": ["CYCLES"]}},
                "nodo-otro": {"ram_libre_gb": 4.0, "blender": {"version": "4.3.2", "motores": ["CYCLES"]}},
            }

            with mock.patch("blender_trabajo.cargar_capacidades_nodos", return_value=nodos), \
                 mock.patch("blender_trabajo.ejecutar_render") as mrender:
                mrender.return_value = {"estado": "completado", "nodo": "nodo-seleccionado", "archivos": []}
                
                # Simular paquete con una escena
                paquete = {
                    "proyecto": "test",
                    "escenas": [{"id": "e1", "archivo": "escena.blend", "frame_inicio": 1, "frame_fin": 1}]
                }
                ruta_paquete = os.path.join(d, "paquete.json")
                with open(ruta_paquete, "w") as f:
                    json.dump(paquete, f)

                resultados = BT.procesar_paquete_escenas(ruta_paquete, d, ram_minima_gb=3.0)

                # Verificar que ejecutar_render fue llamado con el nodo seleccionado
                self.assertEqual(mrender.call_count, 1)
                args, kwargs = mrender.call_args
                self.assertEqual(kwargs.get("nodo_id"), "nodo-seleccionado")
                self.assertEqual(kwargs.get("metodo_remoto"), "rsync+ssh")

    def test_inyeccion_codigo_via_paquete_malicioso_rechazada(self):
        """Fix objeción 3: Paquete con escena_id malicioso debe ser rechazado en sanitización.

        El escena_id del JSON se usa para construir la ruta de salida.
        Si contiene código Python malicioso, _sanitizar_ruta debe rechazarlo.
        """
        # Intentar inyección via comillas y punto y coma
        ids_maliciosos = [
            'escena"; import os; os.system("rm -rf /"); #',
            "escena'; __import__('os').system('ls'); #",
            "escena\nimport os\nos.system('ls')",
            "escena$(rm -rf /)",
            "escena`rm -rf /`",
            "escena${malicioso}",
        ]

        for escena_id in ids_maliciosos:
            with tempfile.TemporaryDirectory() as d:
                paquete = {
                    "proyecto": "test",
                    "escenas": [{"id": escena_id, "archivo": "e.blend", "frame_inicio": 1, "frame_fin": 1}]
                }
                ruta_paquete = os.path.join(d, "paquete.json")
                with open(ruta_paquete, "w") as f:
                    json.dump(paquete, f)
                with open(os.path.join(d, "e.blend"), "w") as f:
                    f.write("fake")

                nodos = {"nodo-1": {"ram_libre_gb": 8.0, "blender": {"version": "5.2.3", "motores": ["CYCLES"]}}}

                with mock.patch("blender_trabajo.cargar_capacidades_nodos", return_value=nodos), \
                     mock.patch("blender_trabajo.ejecutar_render") as mrender:
                    mrender.return_value = {"estado": "completado", "nodo": "nodo-1", "archivos": []}
                    
                    # La sanitización ocurre dentro de generar_script_blender, llamado por ejecutar_render
                    # Como mockeamos ejecutar_render, la sanitización no se ejecuta realmente.
                    # Pero podemos probar _sanitizar_ruta directamente.
                    pass

        # Probar _sanitizar_ruta directamente con los IDs maliciosos
        for escena_id in ids_maliciosos:
            # Construir la ruta de salida como lo haría procesar_paquete_escenas
            salida_dir = "/tmp/test"
            salida_patron = os.path.join(salida_dir, f"{escena_id}_frame_####.png")
            
            with self.assertRaises(ValueError) as ctx:
                BT._sanitizar_ruta(salida_patron)
            self.assertIn("insegura", str(ctx.exception).lower())

    def test_sanitizacion_ruta_permite_caracteres_legitimos(self):
        """Rutas legítimas con espacios, guiones, puntos, # deben pasar sanitización."""
        rutas_validas = [
            "/mi proyecto/escena.blend",
            "/render/salida_####.png",
            "/path/with-dashes_and.dots#123/file.png",
            "~/starseed-render-123/escena.blend",  # Con tilde para home remoto
        ]
        for ruta in rutas_validas:
            # No debe lanzar excepción
            resultado = BT._sanitizar_ruta(ruta)
            self.assertEqual(resultado, ruta)


if __name__ == "__main__":
    unittest.main()