# -*- coding: utf-8 -*-
"""Pruebas de la cola automática del vigilante (COL1201D).

Ninguna toca red, procesos, GitHub, Telegram, Drive ni credenciales: usa
carpetas temporales y nunca llama a `subprocess`. Se prueban las funciones
puras y las que escriben/mueven dentro de un directorio temporal.
"""

import importlib.util
import json
import os
import sys
import tempfile
import unittest

DIRECTORIO = os.path.dirname(os.path.abspath(__file__))
if DIRECTORIO not in sys.path:
    sys.path.insert(0, DIRECTORIO)

_spec = importlib.util.spec_from_file_location(
    "vigilante_enjambre_col1201d",
    os.path.join(DIRECTORIO, "vigilante-enjambre.py"),
)
V = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(V)


def _escribir(olas, nombre, tareas):
    with open(os.path.join(olas, nombre), "w", encoding="utf-8") as f:
        json.dump(tareas, f, ensure_ascii=False)


def _leer(olas, nombre):
    with open(os.path.join(olas, nombre), encoding="utf-8") as f:
        return json.load(f)


class TareaTerminalTest(unittest.TestCase):
    def test_estados_terminales(self):
        for estado in ("commit", "integrada", "sustituida", "rechazada"):
            prog = {"T1": {"estado": estado}}
            self.assertTrue(V.tarea_terminal({"id": "T1"}, prog, []), estado)

    def test_no_terminal(self):
        prog = {"T1": {"estado": "pendiente"}}
        self.assertFalse(V.tarea_terminal({"id": "T1"}, prog, []))

    def test_id_ya_en_main(self):
        asuntos = ["Ola 228 · NE3-1: algo"]
        self.assertTrue(V.tarea_terminal({"id": "NE3-1"}, {}, asuntos))

    def test_sin_id_es_terminal(self):
        self.assertTrue(V.tarea_terminal({}, {}, []))


class FiltrarDemandasTest(unittest.TestCase):
    def test_quita_ya_encoladas_y_terminales_y_duplicadas(self):
        tareas = [
            {"id": "A"},
            {"id": "B"},
            {"id": "A"},
            {"id": "C"},
            {"id": "D"},
        ]
        prog = {"C": {"estado": "commit"}}
        salida = V.filtrar_demandas(tareas, {"B"}, prog, [])
        self.assertEqual([t["id"] for t in salida], ["A", "D"])

    def test_sin_nada_que_filtrar(self):
        tareas = [{"id": "A"}, {"id": "B"}]
        self.assertEqual(V.filtrar_demandas(tareas, set(), {}, []), tareas)


class IdsEncoladosTest(unittest.TestCase):
    def test_lee_las_colas_y_excluye_la_del_dia(self):
        with tempfile.TemporaryDirectory() as olas:
            _escribir(olas, "cola-auto-1201.json", [{"id": "A"}])
            _escribir(olas, "cola-auto-1101.json", [{"id": "B"}, {"id": "C"}])
            _escribir(olas, "progreso.json", {})
            ids = V.ids_ya_encolados(olas, excluir="cola-auto-1201.json")
            self.assertEqual(ids, {"B", "C"})

    def test_ignora_archivos_rotos_y_no_colas(self):
        with tempfile.TemporaryDirectory() as olas:
            with open(os.path.join(olas, "cola-auto-1101.json"), "w") as f:
                f.write("{roto")
            _escribir(olas, "otro.json", [{"id": "Z"}])
            self.assertEqual(V.ids_ya_encolados(olas), set())

    def test_no_cuenta_las_colas_fuente(self):
        with tempfile.TemporaryDirectory() as olas:
            _escribir(olas, "cola-1201-120000.json", [{"id": "A"}])
            self.assertEqual(V.ids_ya_encolados(olas), set())


class EscribirColaDiaTest(unittest.TestCase):
    def test_un_solo_archivo_por_dia_y_filtra(self):
        with tempfile.TemporaryDirectory() as olas:
            _escribir(olas, "cola-auto-1101.json", [{"id": "B"}])
            prog = {"C": {"estado": "rechazada"}}
            nombre, escritas = V.escribir_cola_dia(
                [{"id": "A"}, {"id": "B"}, {"id": "C"}], olas, prog, []
            )
            self.assertEqual(nombre, "cola-auto-%s.json" % __import__("time").strftime("%m%d"))
            self.assertEqual([t["id"] for t in escritas], ["A"])
            self.assertEqual([t["id"] for t in _leer(olas, nombre)], ["A"])

    def test_actualiza_el_archivo_del_dia_sin_perder_lo_previo(self):
        with tempfile.TemporaryDirectory() as olas:
            nombre = "cola-auto-%s.json" % __import__("time").strftime("%m%d")
            _escribir(olas, nombre, [{"id": "A"}])
            _, escritas = V.escribir_cola_dia([{"id": "B"}], olas, {}, [])
            self.assertEqual([t["id"] for t in escritas], ["A", "B"])

    def test_la_demanda_de_la_cola_fuente_se_relanza(self):
        with tempfile.TemporaryDirectory() as olas:
            _escribir(olas, "cola-1201-120000.json", [{"id": "A"}])
            _, escritas = V.escribir_cola_dia([{"id": "A"}], olas, {}, [])
            self.assertEqual([t["id"] for t in escritas], ["A"])


class ArchivarTest(unittest.TestCase):
    def _preparar(self, olas):
        _escribir(olas, "cola-auto-1101.json", [{"id": "T1"}])
        _escribir(olas, "cola-auto-1102.json", [{"id": "T2"}])
        _escribir(olas, "cola-auto-1103.json", [{"id": "T3"}])
        prog = {"T1": {"estado": "commit"}, "T2": {"estado": "integrada"}}

    def test_mueve_solo_las_todas_terminales_y_no_borra(self):
        with tempfile.TemporaryDirectory() as olas:
            self._preparar(olas)
            prog = {"T1": {"estado": "commit"}, "T2": {"estado": "integrada"}}
            movidos = V.archivar(olas, prog, [], simular=False)
            self.assertEqual(sorted(movidos), ["cola-auto-1101.json", "cola-auto-1102.json"])
            self.assertFalse(os.path.exists(os.path.join(olas, "cola-auto-1101.json")))
            self.assertTrue(os.path.exists(os.path.join(olas, "cola-auto-1103.json")))
            archivo = os.path.join(olas, "archivo")
            self.assertEqual(
                _leer(archivo, "cola-auto-1101.json"), [{"id": "T1"}]
            )

    def test_simular_no_mueve(self):
        with tempfile.TemporaryDirectory() as olas:
            self._preparar(olas)
            movidos = V.archivar(olas, {"T1": {"estado": "commit"}}, [], simular=True)
            self.assertIn("cola-auto-1101.json", movidos)
            self.assertTrue(os.path.exists(os.path.join(olas, "cola-auto-1101.json")))
            self.assertFalse(os.path.isdir(os.path.join(olas, "archivo")))

    def test_ignora_colas_vacias(self):
        with tempfile.TemporaryDirectory() as olas:
            _escribir(olas, "cola-auto-1101.json", [])
            self.assertEqual(V.archivar(olas, {}, []), [])


if __name__ == "__main__":
    unittest.main()