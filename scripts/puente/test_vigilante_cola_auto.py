# -*- coding: utf-8 -*-
"""Pruebas de la cola auto: un solo archivo por día, sin duplicados, y modo --archivar."""

import json
import os
import sys
import tempfile
import time
import unittest
from datetime import datetime
from unittest import mock

DIRECTORIO = os.path.dirname(os.path.abspath(__file__))
if DIRECTORIO not in sys.path:
    sys.path.insert(0, DIRECTORIO)

from vigilante_enjambre import (  # noqa: E402
    nombre_cola_auto_diaria,
    filtrar_tareas_nuevas,
    archivar_colas_auto_terminales,
)


class NombreColaAutoDiariaTest(unittest.TestCase):
    """El nombre de la cola auto debe ser uno por día (YYYYMMDD), no por segundo."""

    def test_formato_yyyymmdd(self):
        # Simular una fecha fija
        nombre = nombre_cola_auto_diaria(ahora=datetime(2026, 11, 29, 15, 30, 45))
        self.assertEqual(nombre, "cola-auto-20261129.json")

    def test_mismo_dia_mismo_archivo(self):
        n1 = nombre_cola_auto_diaria(ahora=datetime(2026, 11, 29, 10, 0, 0))
        n2 = nombre_cola_auto_diaria(ahora=datetime(2026, 11, 29, 23, 59, 59))
        self.assertEqual(n1, n2)

    def test_dia_distinto_archivo_distinto(self):
        n1 = nombre_cola_auto_diaria(ahora=datetime(2026, 11, 29, 10, 0, 0))
        n2 = nombre_cola_auto_diaria(ahora=datetime(2026, 11, 30, 10, 0, 0))
        self.assertNotEqual(n1, n2)


class FiltrarTareasNuevasTest(unittest.TestCase):
    """No se re-encolan tareas que ya están en otra cola o tienen estado terminal."""

    def setUp(self):
        self.progreso = {
            "T1": {"estado": "commit"},
            "T2": {"estado": "integrada"},
            "T3": {"estado": "sustituida"},
            "T4": {"estado": "rechazada"},
            "T5": {"estado": "pendiente"},
            "T6": {"estado": "en_curso"},
            "T7": {"estado": "fallo"},
        }
        self.colas_existentes = {
            "cola-otra.json": [{"id": "T8"}, {"id": "T9"}],
        }

    def test_descarta_tareas_con_estado_terminal_commit(self):
        tareas = [{"id": "T1"}, {"id": "NUEVA1"}]
        nuevas = filtrar_tareas_nuevas(tareas, self.progreso, self.colas_existentes)
        self.assertEqual([t["id"] for t in nuevas], ["NUEVA1"])

    def test_descarta_tareas_con_estado_terminal_integrada(self):
        tareas = [{"id": "T2"}, {"id": "NUEVA2"}]
        nuevas = filtrar_tareas_nuevas(tareas, self.progreso, self.colas_existentes)
        self.assertEqual([t["id"] for t in nuevas], ["NUEVA2"])

    def test_descarta_tareas_con_estado_terminal_sustituida(self):
        tareas = [{"id": "T3"}, {"id": "NUEVA3"}]
        nuevas = filtrar_tareas_nuevas(tareas, self.progreso, self.colas_existentes)
        self.assertEqual([t["id"] for t in nuevas], ["NUEVA3"])

    def test_descarta_tareas_con_estado_terminal_rechazada(self):
        tareas = [{"id": "T4"}, {"id": "NUEVA4"}]
        nuevas = filtrar_tareas_nuevas(tareas, self.progreso, self.colas_existentes)
        self.assertEqual([t["id"] for t in nuevas], ["NUEVA4"])

    def test_no_descarta_tareas_pendientes(self):
        tareas = [{"id": "T5"}, {"id": "NUEVA5"}]
        nuevas = filtrar_tareas_nuevas(tareas, self.progreso, self.colas_existentes)
        self.assertEqual(sorted([t["id"] for t in nuevas]), ["NUEVA5", "T5"])

    def test_no_descarta_tareas_en_curso(self):
        tareas = [{"id": "T6"}, {"id": "NUEVA6"}]
        nuevas = filtrar_tareas_nuevas(tareas, self.progreso, self.colas_existentes)
        self.assertEqual(sorted([t["id"] for t in nuevas]), ["NUEVA6", "T6"])

    def test_no_descarta_tareas_fallo_que_se_pueden_reintentar(self):
        tareas = [{"id": "T7"}, {"id": "NUEVA7"}]
        nuevas = filtrar_tareas_nuevas(tareas, self.progreso, self.colas_existentes)
        self.assertEqual(sorted([t["id"] for t in nuevas]), ["NUEVA7", "T7"])

    def test_descarta_tareas_ya_en_otra_cola(self):
        tareas = [{"id": "T8"}, {"id": "T9"}, {"id": "NUEVA8"}]
        nuevas = filtrar_tareas_nuevas(tareas, self.progreso, self.colas_existentes)
        self.assertEqual([t["id"] for t in nuevas], ["NUEVA8"])

    def test_filtra_tareas_ya_en_la_misma_cola_diaria(self):
        colas_diarias = {"cola-auto-20261129.json": [{"id": "T10"}]}
        tareas = [{"id": "T10"}, {"id": "NUEVA10"}]
        nuevas = filtrar_tareas_nuevas(tareas, {}, colas_diarias)
        self.assertEqual([t["id"] for t in nuevas], ["NUEVA10"])

    def test_sin_colas_existentes_no_filtra_por_eso(self):
        tareas = [{"id": "T1"}, {"id": "NUEVA9"}]
        nuevas = filtrar_tareas_nuevas(tareas, self.progreso, {})
        self.assertEqual([t["id"] for t in nuevas], ["NUEVA9"])


class ArchivarColasAutoTest(unittest.TestCase):
    """Modo --archivar: mueve colas-auto cuyas tareas son todas terminales a olas/archivo/."""

    def setUp(self):
        self.tmpdir = tempfile.mkdtemp()
        self.olas = os.path.join(self.tmpdir, "olas")
        self.archivo = os.path.join(self.olas, "archivo")
        os.makedirs(self.olas, exist_ok=True)
        os.makedirs(self.archivo, exist_ok=True)

    def tearDown(self):
        import shutil
        shutil.rmtree(self.tmpdir, ignore_errors=True)

    def _escribir_cola(self, nombre, tareas):
        ruta = os.path.join(self.olas, nombre)
        with open(ruta, "w", encoding="utf-8") as f:
            json.dump({"tareas": tareas}, f, ensure_ascii=False, indent=1)

    def _escribir_progreso(self, progreso):
        ruta = os.path.join(self.olas, "progreso.json")
        with open(ruta, "w", encoding="utf-8") as f:
            json.dump(progreso, f, ensure_ascii=False, indent=1)

    def test_mueve_cola_auto_con_todas_terminales(self):
        self._escribir_cola("cola-auto-20261129.json", [
            {"id": "A1"}, {"id": "A2"}
        ])
        self._escribir_progreso({
            "A1": {"estado": "commit"},
            "A2": {"estado": "rechazada"},
        })
        movidas = archivar_colas_auto_terminales(self.olas, self.archivo)
        self.assertIn("cola-auto-20261129.json", movidas)
        self.assertTrue(os.path.exists(os.path.join(self.archivo, "cola-auto-20261129.json")))
        self.assertFalse(os.path.exists(os.path.join(self.olas, "cola-auto-20261129.json")))

    def test_no_mueve_cola_auto_con_algunas_no_terminales(self):
        self._escribir_cola("cola-auto-20261129.json", [
            {"id": "A1"}, {"id": "A2"}
        ])
        self._escribir_progreso({
            "A1": {"estado": "commit"},
            "A2": {"estado": "pendiente"},
        })
        movidas = archivar_colas_auto_terminales(self.olas, self.archivo)
        self.assertNotIn("cola-auto-20261129.json", movidas)
        self.assertTrue(os.path.exists(os.path.join(self.olas, "cola-auto-20261129.json")))

    def test_no_mueve_colas_fuente_no_auto(self):
        self._escribir_cola("cola-315.json", [{"id": "B1"}])
        self._escribir_progreso({"B1": {"estado": "commit"}})
        movidas = archivar_colas_auto_terminales(self.olas, self.archivo)
        self.assertNotIn("cola-315.json", movidas)
        self.assertTrue(os.path.exists(os.path.join(self.olas, "cola-315.json")))

    def test_no_mueve_cola_auto_sin_progreso(self):
        self._escribir_cola("cola-auto-20261129.json", [{"id": "C1"}])
        # Sin progreso.json, no se puede determinar si es terminal
        movidas = archivar_colas_auto_terminales(self.olas, self.archivo)
        self.assertNotIn("cola-auto-20261129.json", movidas)

    def test_mueve_multiples_colas_auto_terminales(self):
        self._escribir_cola("cola-auto-20261128.json", [{"id": "D1"}])
        self._escribir_cola("cola-auto-20261129.json", [{"id": "D2"}])
        self._escribir_progreso({
            "D1": {"estado": "rechazada"},
            "D2": {"estado": "sustituida"},
        })
        movidas = archivar_colas_auto_terminales(self.olas, self.archivo)
        self.assertEqual(sorted(movidas), ["cola-auto-20261128.json", "cola-auto-20261129.json"])
        for nombre in movidas:
            self.assertTrue(os.path.exists(os.path.join(self.archivo, nombre)))
            self.assertFalse(os.path.exists(os.path.join(self.olas, nombre)))

    def test_ignora_archivos_no_json(self):
        with open(os.path.join(self.olas, "cola-auto-20261129.txt"), "w") as f:
            f.write("basura")
        self._escribir_progreso({})
        movidas = archivar_colas_auto_terminales(self.olas, self.archivo)
        self.assertEqual(movidas, [])


class LanzarTest(unittest.TestCase):
    """(SUP1208B) `lanzar` arranca de verdad: las tareas pendientes SIEMPRE están ya en una cola fuente."""

    def setUp(self):
        import importlib.util

        spec = importlib.util.spec_from_file_location(
            "vigilante_guion_sup1208b", os.path.join(DIRECTORIO, "vigilante-enjambre.py"))
        self.vig = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(self.vig)
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.olas = tmp.name
        self.ordenes = []
        for nombre, valor in (("OLAS", self.olas), ):
            p = mock.patch.object(self.vig, nombre, valor)
            p.start()
            self.addCleanup(p.stop)
        p = mock.patch.object(self.vig.subprocess, "run", side_effect=lambda orden, **kw: self.ordenes.append(list(orden)))
        p.start()
        self.addCleanup(p.stop)

    def _escribir(self, nombre, dato):
        with open(os.path.join(self.olas, nombre), "w", encoding="utf-8") as f:
            json.dump(dato, f)

    def test_lanza_lo_pendiente_aunque_este_en_su_cola_fuente_y_en_otra_copia(self):
        self._escribir("cola-fuente-1208.json", {"tareas": [{"id": "A1208A"}, {"id": "A1208B"}]})
        self._escribir("cola-auto-1207-225437.json", [{"id": "A1208A"}])
        self._escribir("progreso.json", {"A1208A": {"estado": "pendiente"}, "A1208B": {"estado": "commit"}})
        nombre = self.vig.lanzar([{"id": "A1208A"}, {"id": "A1208B"}], 2)
        self.assertTrue(nombre)
        with open(os.path.join(self.olas, nombre), encoding="utf-8") as f:
            cola = json.load(f)
        cola = cola if isinstance(cola, list) else cola["tareas"]
        self.assertEqual([t["id"] for t in cola], ["A1208A"])
        self.assertEqual(len(self.ordenes), 1)
        self.assertIn(os.path.join("starseed_memory_root", "olas", nombre), self.ordenes[0])

    def test_sin_nada_pendiente_no_lanza(self):
        self._escribir("progreso.json", {"A1208B": {"estado": "commit"}})
        self.assertIsNone(self.vig.lanzar([{"id": "A1208B"}], 2))
        self.assertEqual(self.ordenes, [])


if __name__ == "__main__":
    unittest.main()
