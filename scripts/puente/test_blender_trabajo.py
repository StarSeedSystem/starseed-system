# -*- coding: utf-8 -*-
"""Pruebas de blender_trabajo.py (HGF1129Fb, parte 2).

Cubren la carga de capacidades, la selección de nodo por capacidad y carga, la
generación segura del script de Blender y el procesamiento del paquete de
escenas. Las pruebas de reparación demuestran dos cosas:

1. El render se ejecuta EN el nodo seleccionado (ssh / rsync+ssh), no con el
   Blender del proceso local; ``nodo`` no es solo una etiqueta del resultado.
2. Las rutas que vienen del paquete (``salida`` compuesta con ``proyecto`` y
   ``escena_id``, y ``escena_blend``) se validan y se escapan con ``repr``: un
   paquete no confiable no puede inyectar código en el script de Blender.
"""
import json
import os
import sys
import tempfile
import unittest
from unittest import mock

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import blender_trabajo as BT  # noqa: E402


class CargarCapacidades(unittest.TestCase):
    """Carga del registro de capacidades de los nodos."""

    def test_lee_registro_existente(self):
        with tempfile.TemporaryDirectory() as d:
            ruta = os.path.join(d, "capacidades.json")
            registro = {"nodo-1": {"blender": {"version": "5.2.3"}, "ram_libre_gb": 16}}
            with open(ruta, "w", encoding="utf-8") as f:
                json.dump(registro, f)
            self.assertEqual(BT.cargar_capacidades_nodos(ruta), registro)

    def test_archivo_inexistente_devuelve_vacio(self):
        self.assertEqual(BT.cargar_capacidades_nodos("/ruta/que/no/existe.json"), {})

    def test_json_corrupto_devuelve_vacio(self):
        with tempfile.TemporaryDirectory() as d:
            ruta = os.path.join(d, "capacidades.json")
            with open(ruta, "w", encoding="utf-8") as f:
                f.write("{ esto no es json }")
            self.assertEqual(BT.cargar_capacidades_nodos(ruta), {})


class SeleccionNodo(unittest.TestCase):
    """Selección por capacidad (Blender, RAM) y preferencia de GPU."""

    def test_elige_nodo_con_blender_y_mas_ram(self):
        nodos = {
            "nodo-1": {"ram_libre_gb": 2.0, "blender": {"version": "4.3.2"}},
            "nodo-2": {"ram_libre_gb": 8.0, "blender": {"version": "5.2.3"}},
            "nodo-3": {"ram_libre_gb": 32.0},  # sin Blender
        }
        self.assertEqual(BT.seleccionar_nodo(nodos, ram_minima_gb=3.0), "nodo-2")

    def test_descarta_sin_blender(self):
        nodos = {
            "nodo-1": {"ram_libre_gb": 16.0},
            "nodo-2": {"ram_libre_gb": 4.0, "blender": {"version": "4.3.2"}},
        }
        self.assertEqual(BT.seleccionar_nodo(nodos, ram_minima_gb=3.0), "nodo-2")

    def test_descarta_ram_insuficiente(self):
        nodos = {
            "nodo-1": {"ram_libre_gb": 2.0, "blender": {"version": "4.3.2"}},
            "nodo-2": {"ram_libre_gb": 1.5, "blender": {"version": "5.2.3"}},
        }
        self.assertIsNone(BT.seleccionar_nodo(nodos, ram_minima_gb=3.0))

    def test_prefiere_metal_en_macos(self):
        nodos = {
            "nodo-mac": {"ram_libre_gb": 8.0, "blender": {"version": "5.2.3"},
                         "so": "darwin", "gpu": "metal"},
            "nodo-linux": {"ram_libre_gb": 16.0, "blender": {"version": "4.3.2"},
                           "so": "linux", "gpu": "ninguna"},
        }
        elegido = BT.seleccionar_nodo(nodos, ram_minima_gb=3.0, preferir_gpu=True)
        self.assertEqual(elegido, "nodo-mac")

    def test_sin_candidatos_devuelve_none(self):
        self.assertIsNone(BT.seleccionar_nodo({}, ram_minima_gb=3.0))


class SanitizarRuta(unittest.TestCase):
    """Reparación HGF1129Fb: una ruta del paquete no puede inyectar código."""

    def test_ruta_normal_pasa(self):
        ruta = "/proyecto/03 Bocetos Blender/escena1_frame_####.png"
        self.assertEqual(BT._sanitizar_ruta(ruta), ruta)

    def test_rechaza_comillas(self):
        for malo in ['"', "'", "`"]:
            with self.assertRaises(ValueError):
                BT._sanitizar_ruta(f"/out/frame{malo}.png")

    def test_rechaza_punto_y_coma(self):
        with self.assertRaises(ValueError):
            BT._sanitizar_ruta("/out/frame; rm -rf /.png")

    def test_rechaza_salto_de_linea(self):
        with self.assertRaises(ValueError):
            BT._sanitizar_ruta("/out/frame\nimport os.png")

    def test_rechaza_subshell(self):
        for malo in ["$(", "${", "`"]:
            with self.assertRaises(ValueError):
                BT._sanitizar_ruta("/out/frame" + malo + "malo}.png")

    def test_rechaza_palabras_peligrosas(self):
        for malo in ["/out/import os.png", "/out/exec(x).png",
                     "/out/eval(x).png", "/out/subprocess.call.png",
                     "/out/os.system.png"]:
            with self.assertRaises(ValueError):
                BT._sanitizar_ruta(malo)

    def test_rechaza_caracteres_fuera_del_conjunto_seguro(self):
        with self.assertRaises(ValueError):
            BT._sanitizar_ruta("/out/@frame.png")


class GenerarScriptSeguro(unittest.TestCase):
    """El script usa repr() y valida motor, resolución y fotogramas."""

    def test_script_valido_con_repr(self):
        script = BT.generar_script_blender(
            escena_blend="/mi proyecto/escena.blend",
            frame_inicio=1,
            frame_fin=10,
            salida="/mi render/salida_####.png",
            motor="CYCLES",
            resolucion=(1920, 1080),
        )
        self.assertIn("bpy.context.scene.frame_start = 1", script)
        self.assertIn("bpy.context.scene.frame_end = 10", script)
        self.assertIn("bpy.context.scene.render.engine = 'CYCLES'", script)
        self.assertIn("bpy.context.scene.render.resolution_x = 1920", script)
        self.assertIn("bpy.context.scene.render.resolution_y = 1080", script)
        self.assertIn("filepath = '/mi render/salida_####.png'", script)
        self.assertIn("filepath='/mi proyecto/escena.blend'", script)

    def test_rechaza_inyeccion_en_salida(self):
        with self.assertRaises(ValueError):
            BT.generar_script_blender(
                escena_blend="/tmp/escena.blend",
                frame_inicio=1,
                frame_fin=1,
                salida='/tmp/x"; import os; os.system("id"); #',
                motor="CYCLES",
            )

    def test_rechaza_inyeccion_en_escena(self):
        with self.assertRaises(ValueError):
            BT.generar_script_blender(
                escena_blend="/tmp/escena.blend\nimport os; os.system('id')",
                frame_inicio=1,
                frame_fin=1,
                salida="/tmp/salida_####.png",
                motor="CYCLES",
            )

    def test_rechaza_escena_id_y_proyecto_del_paquete(self):
        """La salida se compone con proyecto y escena_id del JSON del paquete."""
        for proyecto, escena_id in [
            ("proyecto", 'e1"; import os; os.system("id"); #'),
            ('proy"; import os; os.system("id"); #', "e1"),
        ]:
            salida = os.path.join("/tmp/base", "..", proyecto,
                                  "03 Bocetos Blender",
                                  f"{escena_id}_frame_####.png")
            with self.assertRaises(ValueError):
                BT.generar_script_blender(
                    escena_blend="/tmp/escena.blend",
                    frame_inicio=1,
                    frame_fin=1,
                    salida=salida,
                    motor="CYCLES",
                )

    def test_valida_motor(self):
        with self.assertRaises(ValueError):
            BT.generar_script_blender(
                escena_blend="/tmp/escena.blend", frame_inicio=1, frame_fin=1,
                salida="/tmp/salida_####.png", motor="INVENTADO",
            )

    def test_valida_resolucion(self):
        for resolucion in [(32, 32), (10000, 10000)]:
            with self.assertRaises(ValueError):
                BT.generar_script_blender(
                    escena_blend="/tmp/escena.blend", frame_inicio=1, frame_fin=1,
                    salida="/tmp/salida_####.png", motor="CYCLES",
                    resolucion=resolucion,
                )

    def test_valida_fotogramas(self):
        for inicio, fin in [(0, 1), (10, 5)]:
            with self.assertRaises(ValueError):
                BT.generar_script_blender(
                    escena_blend="/tmp/escena.blend", frame_inicio=inicio,
                    frame_fin=fin, salida="/tmp/salida_####.png", motor="CYCLES",
                )


class DistribucionEnLaMalla(unittest.TestCase):
    """Reparación HGF1129Fb: el trabajo va al nodo elegido, no al local.

    Antes se seleccionaba un nodo y se añadía su nombre al resultado, pero el
    render se lanzaba con el Blender del proceso local. Ahora ``ejecutar_render``
    despacha a ssh / rsync+ssh cuando el nodo no es ``local``.
    """

    def test_nodo_local_delega_en_render_local(self):
        esperado = {"estado": "completado", "nodo": "local", "archivos": []}
        with mock.patch("blender_trabajo._ejecutar_render_local",
                        return_value=esperado) as mlocal:
            resultado = BT.ejecutar_render(
                nodo_id="local", escena_blend="/tmp/e.blend",
                frame_inicio=1, frame_fin=2, salida="/tmp/out_####.png",
            )
        mlocal.assert_called_once()
        self.assertEqual(resultado, esperado)

    def test_nodo_remoto_delega_en_ssh(self):
        esperado = {"estado": "completado", "nodo": "nodo-remoto", "archivos": []}
        with mock.patch("blender_trabajo._ejecutar_render_ssh",
                        return_value=esperado) as mssh:
            resultado = BT.ejecutar_render(
                nodo_id="nodo-remoto", escena_blend="/tmp/e.blend",
                frame_inicio=1, frame_fin=2, salida="/tmp/out_####.png",
                metodo_remoto="ssh",
            )
        mssh.assert_called_once()
        self.assertEqual(resultado, esperado)

    def test_nodo_remoto_delega_en_rsync_ssh(self):
        esperado = {"estado": "completado", "nodo": "nodo-remoto",
                    "archivos": ["/tmp/f.png"]}
        with mock.patch("blender_trabajo._ejecutar_render_rsync_ssh",
                        return_value=esperado) as mrsync:
            resultado = BT.ejecutar_render(
                nodo_id="nodo-remoto", escena_blend="/tmp/e.blend",
                frame_inicio=1, frame_fin=2, salida="/tmp/out_####.png",
                metodo_remoto="rsync+ssh",
            )
        mrsync.assert_called_once()
        self.assertEqual(resultado, esperado)

    def test_ssh_apunta_al_nodo_y_no_al_blender_local(self):
        with tempfile.TemporaryDirectory() as d, \
             mock.patch("blender_trabajo._ejecutar_comando",
                        return_value=mock.Mock(returncode=0, stderr="")) as mcomando:
            resultado = BT.ejecutar_render(
                nodo_id="nodo-remoto",
                escena_blend=os.path.join(d, "escena.blend"),
                frame_inicio=1, frame_fin=3,
                salida=os.path.join(d, "out_####.png"),
                metodo_remoto="ssh",
            )
        comandos = [c.args[0] for c in mcomando.call_args_list]
        # Ningún comando arranca Blender directamente en el proceso local.
        ejecutables = [cmd[0] for cmd in comandos]
        self.assertNotIn("/usr/bin/blender", ejecutables)
        self.assertNotIn("blender", ejecutables)
        # El render viaja por ssh al nodo elegido.
        por_ssh = [cmd for cmd in comandos if cmd[0] == "ssh"]
        self.assertTrue(por_ssh, "el render debe ir por ssh al nodo")
        for cmd in por_ssh:
            self.assertEqual(cmd[1], "nodo-remoto")
        self.assertTrue(any("-b" in " ".join(cmd) and "-P" in " ".join(cmd)
                            for cmd in por_ssh))
        self.assertEqual(resultado["nodo"], "nodo-remoto")
        self.assertEqual(resultado["estado"], "completado")

    def test_metodo_remoto_desconocido_devuelve_error(self):
        resultado = BT.ejecutar_render(
            nodo_id="nodo-remoto", escena_blend="/tmp/e.blend",
            frame_inicio=1, frame_fin=2, salida="/tmp/out_####.png",
            metodo_remoto="inventado",
        )
        self.assertEqual(resultado["estado"], "error")
        self.assertIn("Método remoto no soportado", resultado["error"])


class RenderLocal(unittest.TestCase):
    """El Blender local solo se usa cuando el nodo elegido es ``local``."""

    def test_ejecuta_blender_local(self):
        with tempfile.TemporaryDirectory() as d, \
             mock.patch("blender_trabajo.shutil.which", return_value="/usr/bin/blender"), \
             mock.patch("blender_trabajo._ejecutar_comando",
                        return_value=mock.Mock(returncode=0)) as mcomando, \
             mock.patch("blender_trabajo._buscar_archivos_salida",
                        return_value=[os.path.join(d, "frame_0001.png")]):
            resultado = BT._ejecutar_render_local(
                escena_blend=os.path.join(d, "escena.blend"),
                frame_inicio=1, frame_fin=2,
                salida=os.path.join(d, "frame_####.png"),
                motor="CYCLES", resolucion=(1920, 1080),
            )
        self.assertEqual(resultado["estado"], "completado")
        self.assertEqual(mcomando.call_args.args[0],
                         ["/usr/bin/blender", "-b", "-P", "-"])
        self.assertIn("input_data", mcomando.call_args.kwargs)

    def test_sin_blender_local_devuelve_error(self):
        with mock.patch("blender_trabajo.shutil.which", return_value=None), \
             mock.patch("blender_trabajo.os.path.exists", return_value=False):
            resultado = BT._ejecutar_render_local(
                escena_blend="/tmp/escena.blend", frame_inicio=1, frame_fin=1,
                salida="/tmp/frame_####.png", motor="CYCLES", resolucion=(1920, 1080),
            )
        self.assertEqual(resultado["estado"], "error")
        self.assertIn("Blender no encontrado", resultado["error"])


class ProcesarPaqueteEscenas(unittest.TestCase):
    """El paquete HGF1129E se reparte por la malla escena a escena."""

    def setUp(self):
        self._tmp = tempfile.TemporaryDirectory()
        self.base = os.path.join(self._tmp.name, "base")
        os.makedirs(self.base)

    def tearDown(self):
        self._tmp.cleanup()

    def _paquete(self, escenas, proyecto="proyecto"):
        ruta = os.path.join(self._tmp.name, "paquete.json")
        with open(ruta, "w", encoding="utf-8") as f:
            json.dump({"proyecto": proyecto, "escenas": escenas}, f)
        return ruta

    def _blend(self, nombre):
        ruta = os.path.join(self.base, nombre)
        with open(ruta, "w", encoding="utf-8") as f:
            f.write("fake blend")
        return ruta

    def test_envia_cada_escena_al_nodo_elegido(self):
        ruta = self._paquete([
            {"id": "e1", "archivo": "e1.blend", "frame_inicio": 1, "frame_fin": 10},
            {"id": "e2", "archivo": "e2.blend", "frame_inicio": 1, "frame_fin": 5},
        ])
        self._blend("e1.blend")
        self._blend("e2.blend")
        nodos = {"nodo-remoto": {"blender": {"version": "5.2.3"}, "ram_libre_gb": 8.0}}
        with mock.patch("blender_trabajo.cargar_capacidades_nodos", return_value=nodos), \
             mock.patch("blender_trabajo.seleccionar_nodo", return_value="nodo-remoto"), \
             mock.patch("blender_trabajo.ejecutar_render",
                        side_effect=lambda **kw: {"estado": "completado",
                                                  "nodo": kw["nodo_id"],
                                                  "archivos": []}) as mrender:
            resultados = BT.procesar_paquete_escenas(ruta, self.base)
        self.assertEqual([r["escena_id"] for r in resultados], ["e1", "e2"])
        self.assertEqual(mrender.call_count, 2)
        for llamada in mrender.call_args_list:
            self.assertEqual(llamada.kwargs["nodo_id"], "nodo-remoto")
            self.assertEqual(llamada.kwargs["metodo_remoto"], "rsync+ssh")

    def test_maggabox_usa_resolucion_de_prueba(self):
        ruta = self._paquete([
            {"id": "e1", "archivo": "e1.blend", "frame_inicio": 1, "frame_fin": 1},
        ])
        self._blend("e1.blend")
        nodos = {"maggabox": {"blender": {"version": "5.2.3"},
                              "ram_libre_gb": 3.0, "es_maggabox": True}}
        with mock.patch("blender_trabajo.cargar_capacidades_nodos", return_value=nodos), \
             mock.patch("blender_trabajo.seleccionar_nodo", return_value="maggabox"), \
             mock.patch("blender_trabajo.ejecutar_render",
                        return_value={"estado": "completado", "nodo": "maggabox",
                                      "archivos": []}) as mrender:
            BT.procesar_paquete_escenas(ruta, self.base, ram_minima_gb=3.0)
        self.assertEqual(mrender.call_args.kwargs["resolucion"], (1280, 720))

    def test_archivo_blend_faltante_devuelve_error(self):
        ruta = self._paquete([
            {"id": "e1", "archivo": "no_existe.blend", "frame_inicio": 1, "frame_fin": 1},
        ])
        with mock.patch("blender_trabajo.cargar_capacidades_nodos", return_value={}), \
             mock.patch("blender_trabajo.seleccionar_nodo", return_value=None), \
             mock.patch("blender_trabajo.ejecutar_render") as mrender:
            resultados = BT.procesar_paquete_escenas(ruta, self.base)
        self.assertEqual(len(resultados), 1)
        self.assertEqual(resultados[0]["estado"], "error")
        self.assertIn("no encontrado", resultados[0]["error"])
        mrender.assert_not_called()


class GuardarResultados(unittest.TestCase):
    """Los resultados se guardan en 03 Bocetos Blender con manifiesto."""

    def test_copia_archivos_y_manifiesto(self):
        with tempfile.TemporaryDirectory() as d:
            proyecto = os.path.join(d, "proyecto")
            origen = os.path.join(d, "origen")
            os.makedirs(origen)
            for nombre in ["frame_0001.png", "frame_0010.png"]:
                with open(os.path.join(origen, nombre), "w", encoding="utf-8") as f:
                    f.write("fake")
            resultados = [
                {"escena_id": "e1", "estado": "completado", "archivos": [
                    os.path.join(origen, "frame_0001.png"),
                    os.path.join(origen, "frame_0010.png"),
                ]},
                {"escena_id": "e2", "estado": "error", "archivos": []},
            ]
            BT.guardar_resultados_bocetos(resultados, proyecto)
            bocetos = os.path.join(proyecto, "03 Bocetos Blender")
            self.assertTrue(os.path.exists(os.path.join(bocetos, "e1_frame_0001.png")))
            self.assertTrue(os.path.exists(os.path.join(bocetos, "e1_frame_0002.png")))
            with open(os.path.join(bocetos, "manifiesto.json"), "r", encoding="utf-8") as f:
                manifiesto = json.load(f)
            self.assertEqual(len(manifiesto["resultados"]), 2)


class Main(unittest.TestCase):
    """Punto de entrada: procesa el paquete y guarda los bocetos."""

    def test_procesa_y_guarda(self):
        with tempfile.TemporaryDirectory() as d:
            ruta = os.path.join(d, "paquete.json")
            with open(ruta, "w", encoding="utf-8") as f:
                json.dump({"proyecto": "p", "escenas": []}, f)
            with mock.patch.object(sys, "argv", [
                     "blender_trabajo.py", "--paquete", ruta, "--directorio", d,
                 ]), \
                 mock.patch("blender_trabajo.procesar_paquete_escenas",
                            return_value=[{"escena_id": "e1", "estado": "completado",
                                           "nodo": "local", "archivos": []}]) as mproc, \
                 mock.patch("blender_trabajo.guardar_resultados_bocetos") as mguardar:
                self.assertEqual(BT.main(), 0)
        mproc.assert_called_once_with(ruta, d, 3.0)
        mguardar.assert_called_once()


if __name__ == "__main__":
    unittest.main()
