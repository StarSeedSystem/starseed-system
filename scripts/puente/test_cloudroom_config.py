# -*- coding: utf-8 -*-
"""Pruebas de `cloudroom_config` (CAP1119): configuración y prueba de Cloudroom sin abrir la app
ni ejecutar `room-cli` de verdad. Todo se hace con un `run` de mentira."""
import json
import os
import sys
import tempfile
import unittest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import cloudroom_config as C  # noqa: E402


class Respuesta:
    def __init__(self, returncode=0, stdout="{}", stderr=""):
        self.returncode, self.stdout, self.stderr = returncode, stdout, stderr


class Run:
    """Un `subprocess.run` de mentira: apunta las órdenes y devuelve lo que se le da."""

    def __init__(self, *respuestas):
        self.respuestas, self.llamadas = list(respuestas), []

    def __call__(self, orden, **kw):
        self.llamadas.append((list(orden), kw))
        r = self.respuestas.pop(0)
        if isinstance(r, Exception):
            raise r
        return r


def entorno(*nombres):
    return Respuesta(0, json.dumps({"data": {"variables": [{"name": n} for n in nombres]}}))


def config_falsa(carpeta, claves):
    ruta = os.path.join(carpeta, "modelos.json")
    with open(ruta, "w", encoding="utf-8") as f:
        json.dump({"claves": claves}, f)
    return ruta


def setup_falso(carpeta, texto="mkdir -p x\n"):
    ruta = os.path.join(carpeta, "setup.sh")
    with open(ruta, "w", encoding="utf-8") as f:
        f.write(texto)
    return ruta


class DecisionesTest(unittest.TestCase):
    def test_claves_requeridas_sin_repetir_y_solo_nombres(self):
        datos = {"claves": {"nvidia": "NVIDIA_API_KEY", "xkiro": "XKIRO_API_KEY", "gemini": "NVIDIA_API_KEY"}}
        self.assertEqual(C.claves_requeridas(datos), ["NVIDIA_API_KEY", "XKIRO_API_KEY"])
        self.assertEqual(C.claves_requeridas({}), [])

    def test_nombres_env_lee_la_forma_de_room_cli(self):
        self.assertEqual(C.nombres_env({"variables": [{"name": "A"}]}), {"A"})
        self.assertEqual(C.nombres_env({"data": {"variables": [{"name": "B"}]}}), {"B"})
        self.assertIsNone(C.nombres_env({"otra": 1}))
        self.assertIsNone(C.nombres_env(None))

    def test_plan_dice_que_falta_sin_inventar_claves(self):
        p = C.plan("", True, ["A"], None)
        self.assertFalse(p["listo"])
        self.assertIn("room-cli", p["motivo"])
        p = C.plan("/bin/room-cli", False, ["A"], None)
        self.assertFalse(p["listo"])
        self.assertIn("setup-nube.sh", p["motivo"])
        p = C.plan("/bin/room-cli", True, ["A", "B"], {"A"})
        self.assertFalse(p["listo"])
        self.assertEqual(p["faltan"], ["B"])
        p = C.plan("/bin/room-cli", True, ["A", "B"], {"A", "B"})
        self.assertTrue(p["listo"] and p["faltan"] == [])


class ConfigurarTest(unittest.TestCase):
    def test_sube_el_setup_y_comprueba_las_claves(self):
        with tempfile.TemporaryDirectory() as carpeta:
            setup, modelos = setup_falso(carpeta), config_falsa(carpeta, {"nvidia": "NVIDIA_API_KEY"})
            run = Run(Respuesta(0, ""), entorno("NVIDIA_API_KEY"))
            informe = C.configurar(run=run, cli="/bin/room-cli", setup=setup, modelos=modelos)
            self.assertTrue(informe["listo"] and informe["aplicado"])
            self.assertEqual(run.llamadas[0][0], ["/bin/room-cli", "cloud", "setup", "set"])
            self.assertEqual(run.llamadas[0][1]["input"], "mkdir -p x\n")
            self.assertEqual(run.llamadas[1][0][-2:], ["list", "--json"])

    def test_dice_las_claves_que_faltan_por_nombre(self):
        with tempfile.TemporaryDirectory() as carpeta:
            setup, modelos = setup_falso(carpeta), config_falsa(carpeta, {"nvidia": "NVIDIA_API_KEY"})
            run = Run(Respuesta(0, ""), entorno())
            informe = C.configurar(run=run, cli="/bin/room-cli", setup=setup, modelos=modelos)
            self.assertFalse(informe["listo"])
            self.assertEqual(informe["faltan"], ["NVIDIA_API_KEY"])
            self.assertIn("NVIDIA_API_KEY", informe["motivo"])

    def test_sin_room_cli_no_ejecuta_nada(self):
        with tempfile.TemporaryDirectory() as carpeta:
            run = Run()
            informe = C.configurar(run=run, cli="", setup=setup_falso(carpeta), modelos=config_falsa(carpeta, {}))
            self.assertFalse(informe["listo"])
            self.assertEqual(run.llamadas, [])

    def test_si_el_setup_falla_no_lee_el_entorno(self):
        with tempfile.TemporaryDirectory() as carpeta:
            run = Run(Respuesta(1, "", "sin sesión"))
            informe = C.configurar(run=run, cli="/bin/room-cli", setup=setup_falso(carpeta),
                                   modelos=config_falsa(carpeta, {}))
            self.assertFalse(informe["listo"] or informe["aplicado"])
            self.assertIn("sin sesión", informe["motivo"])
            self.assertEqual(len(run.llamadas), 1)


class ProbarTest(unittest.TestCase):
    def test_todo_en_verde(self):
        with tempfile.TemporaryDirectory() as carpeta:
            modelos = config_falsa(carpeta, {"nvidia": "A"})
            run = Run(Respuesta(0, "{}"), Respuesta(0, json.dumps({"authenticated": True})),
                      Respuesta(0, json.dumps({"count": 2})), entorno("A"))
            informe = C.probar(run=run, cli="/bin/room-cli", modelos=modelos)
            self.assertTrue(informe["listo"])
            self.assertEqual(informe["estado"], "usable")
            self.assertIn("2 hilo", informe["detalle"])
            self.assertEqual([o[0][1:] for o in run.llamadas],
                             [["status", "--json"], ["cloud", "status", "--json"],
                              ["thread", "count", "--json"], ["cloud", "env", "list", "--json"]])

    def test_sin_sesion_lo_dice_y_no_es_listo(self):
        run = Run(Respuesta(0, "{}"), Respuesta(0, json.dumps({"authenticated": False})),
                  Respuesta(0, "{}"), entorno("A"))
        informe = C.probar(run=run, cli="/bin/room-cli", modelos=os.path.join(os.sep, "no-existe.json"))
        self.assertFalse(informe["listo"])
        self.assertEqual(informe["estado"], "requiere_alex")
        self.assertIn("sesión", informe["detalle"])

    def test_si_la_app_no_contesta_no_abre_nada(self):
        run = Run(Respuesta(1, "", "no server"))
        informe = C.probar(run=run, cli="/bin/room-cli")
        self.assertFalse(informe["listo"])
        self.assertEqual(informe["estado"], "no_disponible")
        self.assertEqual(run.llamadas[0][0], ["/bin/room-cli", "status", "--json"])

    def test_sin_leer_las_variables_no_se_da_por_usables(self):
        with tempfile.TemporaryDirectory() as carpeta:
            run = Run(Respuesta(0, "{}"), Respuesta(0, json.dumps({"authenticated": True})),
                      Respuesta(0, json.dumps({"count": 1})), Respuesta(1, "", "boom"))
            informe = C.probar(run=run, cli="/bin/room-cli", modelos=config_falsa(carpeta, {"nvidia": "A"}))
            self.assertFalse(informe["listo"])
            self.assertEqual(informe["estado"], "requiere_alex")
            self.assertIn("variables", informe["detalle"])


if __name__ == "__main__":
    unittest.main()
