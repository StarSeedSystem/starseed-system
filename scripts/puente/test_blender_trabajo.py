# -*- coding: utf-8 -*-
"""Pruebas de blender_trabajo.py (HGF1129Fb-d2).

Renderizado sin pantalla (``blender -b escena.blend -P guion.py``), selección de
nodo por capacidad y carga, distribución real del trabajo al nodo elegido y
seguridad del script generado. Sin Blender real: los comandos se sustituyen por
dobles. Incluye las tres regresiones de la reparación:

2. el nodo seleccionado ejecuta el render (no la máquina local) y
3. ninguna ruta del paquete puede inyectar código en el script de Blender.
"""
import json
import os
import sys
import tempfile
import unittest
from unittest import mock

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import blender_trabajo as BT  # noqa: E402


def _nodos(**extra):
    base = {
        "nodo-remoto": {
            "ram_libre_gb": 8.0,
            "cpu_nucleos": 8,
            "blender": {"version": "5.2.3", "motores": ["EEVEE", "CYCLES"]},
        }
    }
    base.update(extra)
    return base


def _resultado(nodo="nodo-remoto", estado="completado", archivos=None):
    return {"estado": estado, "nodo": nodo, "archivos": archivos or [], "duracion_seg": 0.0}


class SeleccionNodo(unittest.TestCase):
    """Selección por capacidad: Blender presente, RAM suficiente y GPU."""

    def test_elige_el_nodo_con_mas_ram_y_blender(self):
        nodos = {
            "a": {"ram_libre_gb": 2.0, "blender": {"version": "4.3.2"}},
            "b": {"ram_libre_gb": 8.0, "blender": {"version": "5.2.3"}},
            "c": {"ram_libre_gb": 16.0},
        }
        self.assertEqual(BT.seleccionar_nodo(nodos, ram_minima_gb=3.0), "b")

    def test_no_elige_nodos_sin_blender(self):
        nodos = {
            "sin": {"ram_libre_gb": 32.0, "cpu_nucleos": 16},
            "con": {"ram_libre_gb": 4.0, "blender": {"version": "4.3.2"}},
        }
        self.assertEqual(BT.seleccionar_nodo(nodos, ram_minima_gb=3.0), "con")

    def test_no_elige_si_la_ram_no_llega(self):
        nodos = {
            "a": {"ram_libre_gb": 1.5, "blender": {"version": "4.3.2"}},
            "b": {"ram_libre_gb": 2.0, "blender": {"version": "5.2.3"}},
        }
        self.assertIsNone(BT.seleccionar_nodo(nodos, ram_minima_gb=3.0))

    def test_prefiere_gpu_cuando_se_pide(self):
        nodos = {
            "mac": {"ram_libre_gb": 8.0, "so": "darwin", "gpu": "metal",
                    "blender": {"version": "5.2.3"}},
            "linux": {"ram_libre_gb": 16.0, "so": "linux", "gpu": "none",
                      "blender": {"version": "4.3.2"}},
        }
        self.assertEqual(
            BT.seleccionar_nodo(nodos, ram_minima_gb=3.0, preferir_gpu=True), "mac"
        )

    def test_registro_vacio_no_elige(self):
        self.assertIsNone(BT.seleccionar_nodo({}, ram_minima_gb=3.0))


class ScriptBlenderSeguro(unittest.TestCase):
    """Reparación del punto 3: las rutas del paquete no pueden inyectar código.

    El fallo original interpolaba `salida` (y su ruta incorporaba `proyecto` y
    `escena_id` del JSON) directamente dentro de una cadena Python ejecutada por
    Blender. La reparación vale por dos caminos: rechazar la ruta insegura o
    escaparla con seguridad. En ningún caso el texto puede quedar como una línea
    ejecutable del guion.
    """

    MARCA = "__INYECTADO__ = 1"

    def _generar(self, **cambios):
        base = {
            "escena_blend": "/proyecto/escena.blend",
            "frame_inicio": 1,
            "frame_fin": 10,
            "salida": "/render/salida_####.png",
            "motor": "CYCLES",
            "resolucion": (1920, 1080),
        }
        base.update(cambios)
        return BT.generar_script_blender(**base)

    def _guion_o_rechazo(self, **cambios):
        """Devuelve el guion, o None si la ruta se rechazó con ValueError."""
        try:
            return self._generar(**cambios)
        except ValueError:
            return None

    def test_salida_con_comillas_y_codigo_no_queda_ejecutable(self):
        peligrosa = '/tmp/render"\n%s\nimport os\nos.system("rm -rf /")' % self.MARCA
        guion = self._guion_o_rechazo(salida=peligrosa)
        if guion is not None:
            self.assertNotIn("\n%s" % self.MARCA, guion)

    def test_salida_multilinea_no_queda_ejecutable(self):
        peligrosa = "/tmp/render\n%s\nimport os\nos.system('ls')" % self.MARCA
        guion = self._guion_o_rechazo(salida=peligrosa)
        if guion is not None:
            self.assertNotIn("\n%s" % self.MARCA, guion)

    def test_escena_con_intento_de_import_no_queda_ejecutable(self):
        peligrosa = "/tmp/escena.blend\n%s\nimport subprocess" % self.MARCA
        guion = self._guion_o_rechazo(escena_blend=peligrosa)
        if guion is not None:
            self.assertNotIn("\n%s" % self.MARCA, guion)

    def test_backticks_y_subshell_no_quedan_ejecutables(self):
        peligrosa = "/tmp/`touch /tmp/pwned`/render.png\n%s" % self.MARCA
        guion = self._guion_o_rechazo(salida=peligrosa)
        if guion is not None:
            self.assertNotIn("\n%s" % self.MARCA, guion)

    def test_guion_valido_no_interpola_salida_en_crudo(self):
        """La ruta debe llegar escapada (repr) y no abrir una cadena nueva."""
        guion = self._generar(salida="/render/salida_####.png")
        self.assertIn("bpy.context.scene.frame_start = 1", guion)
        self.assertIn("bpy.context.scene.frame_end = 10", guion)
        self.assertIn("bpy.context.scene.render.engine = 'CYCLES'", guion)
        self.assertIn("bpy.context.scene.render.resolution_x = 1920", guion)
        self.assertIn("bpy.context.scene.render.resolution_y = 1080", guion)
        self.assertIn("/render/salida_####.png", guion)
        self.assertNotIn('\nimport os\nos.system', guion)

    def test_permite_rutas_con_espacios(self):
        guion = self._generar(
            escena_blend="/mi proyecto/escena.blend",
            salida="/mi render/salida.png",
        )
        self.assertIn("/mi proyecto/escena.blend", guion)
        self.assertIn("/mi render/salida.png", guion)

    def test_rechaza_motor_no_conocido(self):
        with self.assertRaises(ValueError):
            self._generar(motor="MOTOR_INVENTADO")

    def test_rechaza_frames_invalidos(self):
        with self.assertRaises(ValueError):
            self._generar(frame_inicio=10, frame_fin=1)

    def test_rechaza_resolucion_fuera_de_rango(self):
        with self.assertRaises(ValueError):
            self._generar(resolucion=(1, 1))


class RenderEnNodoElegido(unittest.TestCase):
    """Reparación del punto 2: el render se ejecuta en el nodo seleccionado.

    El fallo original elegía un nodo pero ejecutaba con la ruta local de Blender,
    añadiendo `nodo` solo al resultado. Estas pruebas exigen que, si el nodo no
    es `local`, el comando salga por SSH/rsync y que nunca se invoque el Blender
    de la máquina local.
    """

    def _escena(self, d):
        ruta = os.path.join(d, "escena.blend")
        with open(ruta, "w", encoding="utf-8") as f:
            f.write("blend falso")
        return ruta

    def test_ssh_ejecuta_blender_sin_pantalla_en_el_nodo(self):
        with tempfile.TemporaryDirectory() as d:
            with mock.patch("subprocess.run") as mrun:
                mrun.return_value = mock.Mock(returncode=0, stdout="", stderr="")
                res = BT.ejecutar_render(
                    nodo_id="nodo-remoto",
                    escena_blend=self._escena(d),
                    frame_inicio=1,
                    frame_fin=3,
                    salida=os.path.join(d, "out_####.png"),
                    motor="CYCLES",
                    resolucion=(1920, 1080),
                    metodo_remoto="ssh",
                )
        self.assertEqual(res["nodo"], "nodo-remoto")
        self.assertEqual(res["estado"], "completado")
        comando = " ".join(mrun.call_args[0][0])
        self.assertIn("ssh", comando)
        self.assertIn("nodo-remoto", comando)
        self.assertIn("-b", comando)
        self.assertIn("-P", comando)

    def test_ssh_no_usa_el_blender_local(self):
        with tempfile.TemporaryDirectory() as d:
            with mock.patch("subprocess.run") as mrun:
                mrun.return_value = mock.Mock(returncode=0, stdout="", stderr="")
                BT.ejecutar_render(
                    nodo_id="nodo-remoto",
                    escena_blend=self._escena(d),
                    frame_inicio=1,
                    frame_fin=1,
                    salida=os.path.join(d, "out.png"),
                    motor="CYCLES",
                    resolucion=(1920, 1080),
                    metodo_remoto="ssh",
                )
                for llamada in mrun.call_args_list:
                    ejecutable = llamada[0][0][0]
                    self.assertEqual(ejecutable, "ssh")
                    self.assertNotEqual(ejecutable, "blender")
                    self.assertFalse(ejecutable.endswith("/blender"))

    def test_rsync_ssh_sincroniza_y_renderiza_en_el_nodo(self):
        with tempfile.TemporaryDirectory() as d:
            with mock.patch("subprocess.run") as mrun:
                mrun.return_value = mock.Mock(returncode=0, stdout="", stderr="")
                res = BT.ejecutar_render(
                    nodo_id="nodo-remoto",
                    escena_blend=self._escena(d),
                    frame_inicio=1,
                    frame_fin=2,
                    salida=os.path.join(d, "frame_####.png"),
                    motor="CYCLES",
                    resolucion=(1280, 720),
                    metodo_remoto="rsync+ssh",
                )
        self.assertEqual(res["nodo"], "nodo-remoto")
        self.assertGreaterEqual(mrun.call_count, 2)
        comandos = [" ".join(c[0][0]) for c in mrun.call_args_list]
        self.assertTrue(any("rsync" in c for c in comandos))
        self.assertTrue(any("ssh" in c for c in comandos))

    def test_fallo_ssh_se_reporta_como_error(self):
        with tempfile.TemporaryDirectory() as d:
            with mock.patch("subprocess.run") as mrun:
                mrun.return_value = mock.Mock(returncode=255, stdout="", stderr="Connection refused")
                res = BT.ejecutar_render(
                    nodo_id="nodo-remoto",
                    escena_blend=self._escena(d),
                    frame_inicio=1,
                    frame_fin=1,
                    salida=os.path.join(d, "out.png"),
                    motor="CYCLES",
                    resolucion=(1920, 1080),
                    metodo_remoto="ssh",
                )
        self.assertEqual(res["estado"], "error")
        self.assertIn("ssh", res["error"].lower())

    def test_metodo_remoto_desconocido_no_ejecuta(self):
        with tempfile.TemporaryDirectory() as d:
            with mock.patch("subprocess.run") as mrun:
                res = BT.ejecutar_render(
                    nodo_id="nodo-remoto",
                    escena_blend=self._escena(d),
                    frame_inicio=1,
                    frame_fin=1,
                    salida=os.path.join(d, "out.png"),
                    metodo_remoto="ftp",
                )
                mrun.assert_not_called()
        self.assertEqual(res["estado"], "error")


class ProcesarPaqueteEscenas(unittest.TestCase):
    """Paquete HGF1129E: una escena, un render en el nodo elegido."""

    def _paquete(self, d, escenas):
        paquete = {"proyecto": os.path.basename(d), "escenas": escenas}
        ruta = os.path.join(d, "paquete.json")
        with open(ruta, "w", encoding="utf-8") as f:
            json.dump(paquete, f)
        for escena in escenas:
            with open(os.path.join(d, escena["archivo"]), "w", encoding="utf-8") as f:
                f.write("blend falso")
        return ruta

    def test_selecciona_nodo_y_ejecuta_el_render_en_ese_nodo(self):
        """La selección debe distribuir el trabajo, no quedarse en el resultado."""
        with tempfile.TemporaryDirectory() as d:
            ruta = self._paquete(d, [{"id": "e1", "archivo": "e1.blend",
                                      "frame_inicio": 1, "frame_fin": 5}])
            with mock.patch.object(BT, "cargar_capacidades_nodos", return_value=_nodos()), \
                 mock.patch.object(BT, "seleccionar_nodo", return_value="nodo-remoto"), \
                 mock.patch.object(BT, "ejecutar_render", return_value=_resultado()) as mrender:
                resultados = BT.procesar_paquete_escenas(ruta, d, ram_minima_gb=3.0)
            self.assertEqual(len(resultados), 1)
            self.assertEqual(mrender.call_count, 1)
            kwargs = mrender.call_args[1]
            self.assertEqual(kwargs["nodo_id"], "nodo-remoto")
            self.assertNotEqual(kwargs["metodo_remoto"], "local")

    def test_procesa_varias_escenas_del_paquete(self):
        with tempfile.TemporaryDirectory() as d:
            ruta = self._paquete(d, [
                {"id": "e1", "archivo": "e1.blend", "frame_inicio": 1, "frame_fin": 10},
                {"id": "e2", "archivo": "e2.blend", "frame_inicio": 1, "frame_fin": 5},
            ])
            with mock.patch.object(BT, "cargar_capacidades_nodos", return_value=_nodos()), \
                 mock.patch.object(BT, "seleccionar_nodo", return_value="nodo-remoto"), \
                 mock.patch.object(BT, "ejecutar_render", side_effect=lambda **kw: _resultado()) as mrender:
                resultados = BT.procesar_paquete_escenas(ruta, d)
            self.assertEqual({r["escena_id"] for r in resultados}, {"e1", "e2"})
            self.assertEqual(mrender.call_count, 2)

    def test_maggabox_usa_resolucion_de_prueba(self):
        """La Maggabox tiene 3 GB de RAM: no se le piden 1920×1080."""
        nodos = {"nodo-maggabox": {"ram_libre_gb": 3.0, "es_maggabox": True,
                                   "blender": {"version": "4.3.2"}}}
        with tempfile.TemporaryDirectory() as d:
            ruta = self._paquete(d, [{"id": "e1", "archivo": "e1.blend",
                                      "frame_inicio": 1, "frame_fin": 1}])
            with mock.patch.object(BT, "cargar_capacidades_nodos", return_value=nodos), \
                 mock.patch.object(BT, "seleccionar_nodo", return_value="nodo-maggabox"), \
                 mock.patch.object(BT, "ejecutar_render", return_value=_resultado("nodo-maggabox")) as mrender:
                BT.procesar_paquete_escenas(ruta, d, ram_minima_gb=3.0)
            ancho, alto = mrender.call_args[1]["resolucion"]
            self.assertLessEqual(ancho, 1280)
            self.assertLessEqual(alto, 720)

    def test_sin_nodo_valido_cae_a_local(self):
        with tempfile.TemporaryDirectory() as d:
            ruta = self._paquete(d, [{"id": "e1", "archivo": "e1.blend",
                                      "frame_inicio": 1, "frame_fin": 1}])
            with mock.patch.object(BT, "cargar_capacidades_nodos", return_value={}), \
                 mock.patch.object(BT, "seleccionar_nodo", return_value=None), \
                 mock.patch.object(BT, "ejecutar_render", return_value=_resultado("local")) as mrender:
                BT.procesar_paquete_escenas(ruta, d)
            kwargs = mrender.call_args[1]
            self.assertEqual(kwargs["nodo_id"], "local")
            self.assertEqual(kwargs["metodo_remoto"], "local")

    def test_escena_sin_archivo_no_lanza_render(self):
        with tempfile.TemporaryDirectory() as d:
            ruta = os.path.join(d, "paquete.json")
            with open(ruta, "w", encoding="utf-8") as f:
                json.dump({"proyecto": os.path.basename(d), "escenas": [
                    {"id": "e1", "archivo": "no-existe.blend"}
                ]}, f)
            with mock.patch.object(BT, "ejecutar_render") as mrender:
                resultados = BT.procesar_paquete_escenas(ruta, d)
            self.assertEqual(resultados[0]["estado"], "error")
            mrender.assert_not_called()


class GuardarBocetosBlender(unittest.TestCase):
    """Los resultados se guardan en «03 Bocetos Blender» con manifiesto."""

    def test_copia_fotogramas_con_numeracion_secuencial(self):
        with tempfile.TemporaryDirectory() as d:
            origen = os.path.join(d, "origen")
            os.makedirs(origen)
            fotos = []
            for nombre in ("a.png", "b.png", "c.png"):
                ruta = os.path.join(origen, nombre)
                with open(ruta, "w", encoding="utf-8") as f:
                    f.write("png falso")
                fotos.append(ruta)
            resultados = [
                {"escena_id": "e1", "estado": "completado", "archivos": fotos[:2]},
                {"escena_id": "e2", "estado": "completado", "archivos": fotos[2:]},
            ]
            BT.guardar_resultados_bocetos(resultados, d)
            bocetos = os.path.join(d, "03 Bocetos Blender")
            self.assertTrue(os.path.exists(os.path.join(bocetos, "e1_frame_0001.png")))
            self.assertTrue(os.path.exists(os.path.join(bocetos, "e1_frame_0002.png")))
            self.assertTrue(os.path.exists(os.path.join(bocetos, "e2_frame_0001.png")))
            self.assertTrue(os.path.exists(os.path.join(bocetos, "manifiesto.json")))


class CargarCapacidades(unittest.TestCase):
    """Lectura tolerante del registro de capacidades de nodos."""

    def test_lee_registro_valido(self):
        with tempfile.TemporaryDirectory() as d:
            ruta = os.path.join(d, "capacidades-nodos.json")
            datos = {"nodo-1": {"ram_libre_gb": 8.0}}
            with open(ruta, "w", encoding="utf-8") as f:
                json.dump(datos, f)
            self.assertEqual(BT.cargar_capacidades_nodos(ruta), datos)

    def test_archivo_inexistente_devuelve_vacio(self):
        self.assertEqual(BT.cargar_capacidades_nodos("/ruta/que/no/existe.json"), {})

    def test_json_corrupto_devuelve_vacio(self):
        with tempfile.TemporaryDirectory() as d:
            ruta = os.path.join(d, "capacidades-nodos.json")
            with open(ruta, "w", encoding="utf-8") as f:
                f.write("{ roto")
            self.assertEqual(BT.cargar_capacidades_nodos(ruta), {})


if __name__ == "__main__":
    unittest.main()
