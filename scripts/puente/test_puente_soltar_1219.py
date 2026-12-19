# -*- coding: utf-8 -*-
"""(SUP1219B, 2026-12-19) `starseed-puente soltar` no corta una tarea que alguien está escribiendo.

Una pasada automática de Hermes, cada 5 min, soltaba la que llevara más de 300 s sin bytes: 107 cortes en una noche
(CAL1218A, NUB1218B, SAL1219B…), casi todos a escritores gratuitos que piensan 5-15 min antes de escribir. El
orquestador ya corta él solo la que de verdad se cuelga."""
import contextlib
import importlib.util
import io
import json
import os
import shutil
import tempfile
import time
import unittest
from unittest import mock

# Por ruta y con otro nombre: con pytest, `import puente` es la carpeta scripts/puente, no puente.py.
_ESPEC = importlib.util.spec_from_file_location(
    "puente_cli_soltar_1219", os.path.join(os.path.dirname(os.path.abspath(__file__)), "puente.py"))
puente = importlib.util.module_from_spec(_ESPEC)
_ESPEC.loader.exec_module(puente)


class SepararParaSoltar(unittest.TestCase):
    LATIDOS = {"V": {"fase": "escribiendo"}, "T": {"fase": "tsc"}, "H": {"fase": "hecho"},
               "E": {"fase": "esperando aprobación"}}

    def test_las_vivas_no_se_sueltan(self):
        self.assertEqual((["H", "E", "P"], ["V", "T"], []),
                         puente.separar_para_soltar(["V", "T", "H", "E", "P"], self.LATIDOS, {"P"}, 20))

    def test_un_latido_viejo_no_dice_que_este_viva(self):
        self.assertEqual((["V"], [], []), puente.separar_para_soltar(["V"], self.LATIDOS, {"V"}, 3600))
        self.assertEqual((["V"], [], []), puente.separar_para_soltar(["V"], self.LATIDOS, {"V"}, None))

    def test_lo_que_no_es_una_tarea_se_aparta(self):
        self.assertEqual((["P"], [], ["hermes", "cola"]),
                         puente.separar_para_soltar(["hermes", "P", "cola", "P"], {}, {"P"}, 20))

    def test_sin_poder_leer_el_progreso_no_se_aparta_ninguna(self):
        self.assertEqual((["X"], [], []), puente.separar_para_soltar(["X"], {}, None, 20))


class OrdenSoltar(unittest.TestCase):
    def setUp(self):
        self.dir = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, self.dir, True)
        latido = {"cola": "cola-x.json", "tareas": {"V": {"fase": "escribiendo", "modelo": "nvidia/lento"},
                                                    "H": {"fase": "hecho"}}}
        for p in (mock.patch.object(puente, "OLAS", self.dir),
                  mock.patch.object(puente, "cola_viva", lambda: ("cola-x.json", latido, time.time())),
                  mock.patch.object(puente, "decir", lambda *a, **k: {}),
                  mock.patch.dict(os.environ, {"STARSEED_IDE": "prueba"})):
            p.start()
            self.addCleanup(p.stop)
        with open(os.path.join(self.dir, "progreso.json"), "w", encoding="utf-8") as f:
            json.dump({"V": {"estado": "en_curso"}, "P": {"estado": "pendiente"}}, f)
        self.control = os.path.join(self.dir, "control-cola-x.json")

    def _soltar(self, *args):
        salida = io.StringIO()
        with contextlib.redirect_stdout(salida):
            rc = puente.cmd_soltar(list(args))
        ordenes = {}
        if os.path.exists(self.control):
            with open(self.control, encoding="utf-8") as f:
                ordenes = json.load(f)
        return rc, ordenes, salida.getvalue()

    def test_una_viva_no_escribe_la_orden_y_dice_por_que(self):
        rc, ordenes, salida = self._soltar("V")
        self.assertEqual((0, {}), (rc, ordenes))
        self.assertIn("V sigue viva (escribiendo, nvidia/lento): no la suelto.", salida)
        self.assertIn("No hace falta hacer nada", salida)
        self.assertNotIn("--forzar", salida)  # un agente haría caso a la pista

    def test_con_de_hermes_no_se_cuelan_palabras_como_tareas(self):
        rc, ordenes, _ = self._soltar("V", "P", "--de", "hermes")
        self.assertEqual((0, ["P"]), (rc, sorted(ordenes)))
        self.assertEqual(("soltar", "agentes-ia"), (ordenes["P"]["accion"], ordenes["P"]["donde"]))

    def test_forzar_corta_tambien_a_un_escritor_vivo(self):
        self.assertEqual(["V"], sorted(self._soltar("V", "--forzar")[1]))

    def test_agentes_ya_no_aconseja_soltar_las_quietas(self):
        salida = io.StringIO()
        with contextlib.redirect_stdout(salida):
            puente.cmd_agentes()
        self.assertNotIn("Suéltala", salida.getvalue())
        self.assertIn("ya corta él solo la que se cuelga", salida.getvalue())


if __name__ == "__main__":
    unittest.main()
