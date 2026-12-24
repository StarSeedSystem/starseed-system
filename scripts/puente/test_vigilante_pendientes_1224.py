# -*- coding: utf-8 -*-
"""SUP1224B · El vigilante pasa NOMBRES de cola (no archivos abiertos) al elegir pendientes.

24-12: `with open(...) as f` pisaba la variable del nombre de la cola; el vigilante caía en cada vuelta y el enjambre
llevaba desde las 23:47 del 23-12 sin relanzarse.
"""
import importlib.util
import json
import os
import tempfile
import unittest
from unittest import mock

_aqui = os.path.dirname(os.path.abspath(__file__))
_spec = importlib.util.spec_from_file_location("vigilante_sup1224b", os.path.join(_aqui, "vigilante-enjambre.py"))
V = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(V)


class PendientesConNombres(unittest.TestCase):
    def test_las_colas_llegan_con_su_nombre_y_sin_caer(self):
        with tempfile.TemporaryDirectory() as olas:
            with open(os.path.join(olas, "cola-prueba-1224.json"), "w", encoding="utf-8") as f:
                json.dump({"tareas": [{"id": "PRB1224A", "titulo": "prueba"}]}, f)
            with open(os.path.join(olas, "progreso.json"), "w", encoding="utf-8") as f:
                json.dump({}, f)
            visto = {}

            def capturar(colas, prog, asuntos, ahora=None):
                visto["colas"] = colas
                return []

            with mock.patch.object(V, "OLAS", olas), mock.patch.object(V, "seleccionar_pendientes", capturar):
                self.assertEqual(V._pendientes_sin_correcciones(), [])
        nombres = [n for n, _t in visto["colas"]]
        self.assertEqual(nombres, ["cola-prueba-1224.json"])
        self.assertTrue(all(isinstance(n, str) for n in nombres))
        self.assertEqual(visto["colas"][0][1][0]["id"], "PRB1224A")


if __name__ == "__main__":
    unittest.main()
