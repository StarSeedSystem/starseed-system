# -*- coding: utf-8 -*-
"""Pruebas de colas automáticas: un archivo por día y archivado de terminales."""

import json
import os
import sys
import tempfile
import time
import unittest
from datetime import datetime


DIRECTORIO = os.path.dirname(os.path.abspath(__file__))
if DIRECTORIO not in sys.path:
    sys.path.insert(0, DIRECTORIO)

from vigilante_enjambre import (  # noqa: E402
    cola_auto_del_dia,
    tareas_terminales,
    filtrar_tareas_nuevas,
    archivar_colas_auto,
)


class ColaAutoDelDiaTest(unittest.TestCase):
    """Un solo archivo por día que se actualiza, no uno por tanda."""

    def setUp(self):
        self.olas = tempfile.mkdtemp()

    def _escribir_cola(self, nombre, tareas):
        ruta = os.path.join(self.olas, nombre)
        with open(ruta, "w", encoding="utf-8") as f:
            json.dump(tareas, f, ensure_ascii=False, indent=1)

    def test_nombre_usa_fecha_no_hora(self):
        """El nombre es cola-auto-YYYYMMDD.json, no incluye hora/minuto/segundo."""
        nombre = cola_auto_del_dia(datetime(2026, 11, 29, 14, 30, 45))
        self.assertEqual(nombre, "cola-auto-20261129.json")

    def test_mismo_dia_mismo_archivo(self):
        """Dos llamadas el mismo día devuelven el mismo nombre."""
        n1 = cola_auto_del_dia(datetime(2026, 11, 29, 8, 0, 0))
        n2 = cola_auto_del_dia(datetime(2026, 11, 29, 23, 59, 59))
        self.assertEqual(n1, n2)

    def test_dia_distinto_archivo_distinto(self):
        """Días distintos devuelven nombres distintos."""
        n1 = cola_auto_del_dia(datetime(2026, 11, 29))
        n2 = cola_auto_del_dia(datetime(2026, 11, 30))
        self.assertNotEqual(n1, n2)

    def test_actualiza_archivo_existente(self):
        """Si el archivo ya existe, se le añaden tareas nuevas (no se sobrescribe)."""
        nombre = "cola-auto-20261129.json"
        self._escribir_cola(nombre, [{"id": "A1", "titulo": "vieja"}])

        # Simular actualización: leer, añadir, escribir
        ruta = os.path.join(self.olas, nombre)
        with open(ruta, encoding="utf-8") as f:
            existentes = json.load(f)
        existentes.append({"id": "B2", "titulo": "nueva"})
        with open(ruta, "w", encoding="utf-8") as f:
            json.dump(existentes, f, ensure_ascii=False, indent=1)

        with open(ruta, encoding="utf-8") as f:
            datos = json.load(f)
        self.assertEqual(len(datos), 2)
        ids = [t["id"] for t in datos]
        self.assertIn("A1", ids)
        self.assertIn("B2", ids)

    def test_no_duplica_ids_al_actualizar(self):
        """Al actualizar, no se duplican ids que ya estaban."""
        nombre = "cola-auto-20261129.json"
        self._escribir_cola(nombre, [{"id": "A1", "titulo": "vieja"}])

        ruta = os.path.join(self.olas, nombre)
        with open(ruta, encoding="utf-8") as f:
            existentes = json.load(f)
        # Intentar añadir A1 de nuevo
        existentes.append({"id": "A1", "titulo": "duplicada"})
        # Deduplicar por id (mantener la más reciente)
        vistos = set()
        deduplicados = []
        for t in reversed(existentes):
            tid = t["id"]
            if tid not in vistos:
                vistos.add(tid)
                deduplicados.append(t)
        deduplicados.reverse()
        with open(ruta, "w", encoding="utf-8") as f:
            json.dump(deduplicados, f, ensure_ascii=False, indent=1)

        with open(ruta, encoding="utf-8") as f:
            datos = json.load(f)
        self.assertEqual(len(datos), 1)
        self.assertEqual(datos[0]["id"], "A1")
        self.assertEqual(datos[0]["titulo"], "duplicada")


class TareasTerminalesTest(unittest.TestCase):
    """Detección de tareas con progreso terminal."""

    def test_estados_terminales_reconocidos(self):
        progreso = {
            "C1": {"estado": "commit"},
            "I1": {"estado": "integrada"},
            "S1": {"estado": "sustituida"},
            "R1": {"estado": "rechazada"},
            "P1": {"estado": "pendiente"},
            "E1": {"estado": "en_curso"},
        }
        terminales = tareas_terminales(progreso)
        self.assertEqual(set(terminales), {"C1", "I1", "S1", "R1"})

    def test_sin_progreso_no_hay_terminales(self):
        self.assertEqual(tareas_terminales({}), set())
        self.assertEqual(tareas_terminales(None), set())

    def test_entradas_no_dict_se_ignoran(self):
        progreso = {"A1": "no-es-dict", "B1": {"estado": "commit"}}
        self.assertEqual(tareas_terminales(progreso), {"B1"})


class FiltrarTareasNuevasTest(unittest.TestCase):
    """Filtra tareas que ya están en otra cola o tienen progreso terminal."""

    def setUp(self):
        self.olas = tempfile.mkdtemp()

    def _escribir_cola(self, nombre, tareas):
        ruta = os.path.join(self.olas, nombre)
        with open(ruta, "w", encoding="utf-8") as f:
            json.dump(tareas, f, ensure_ascii=False, indent=1)

    def test_excluye_tareas_en_otra_cola_fuente(self):
        """Tareas que ya están en una cola fuente no se vuelven a encolar."""
        self._escribir_cola("cola-315.json", [{"id": "A1"}, {"id": "A2"}])
        self._escribir_cola("cola-auto-20261129.json", [{"id": "B1"}])

        progreso = {}
        colas_fuente = [
            ("cola-315.json", [{"id": "A1"}, {"id": "A2"}]),
            ("cola-314.json", [{"id": "C1"}]),
        ]
        candidatas = [{"id": "A1"}, {"id": "B1"}, {"id": "C1"}, {"id": "D1"}]

        nuevas = filtrar_tareas_nuevas(candidatas, colas_fuente, progreso, self.olas, fecha=datetime(2026, 11, 29))
        ids = [t["id"] for t in nuevas]
        self.assertNotIn("A1", ids)  # en cola-315.json
        self.assertNotIn("C1", ids)  # en cola-314.json
        self.assertIn("D1", ids)     # nueva
        # B1 está en cola-auto pero no en cola fuente, se filtra por estar en cola-auto actual
        self.assertNotIn("B1", ids)

    def test_excluye_tareas_con_progreso_terminal(self):
        """Tareas con estado commit/integrada/sustituida/rechazada no se encolan."""
        progreso = {
            "C1": {"estado": "commit"},
            "I1": {"estado": "integrada"},
            "S1": {"estado": "sustituida"},
            "R1": {"estado": "rechazada"},
            "P1": {"estado": "pendiente"},
        }
        candidatas = [{"id": "C1"}, {"id": "I1"}, {"id": "S1"}, {"id": "R1"}, {"id": "P1"}, {"id": "N1"}]

        nuevas = filtrar_tareas_nuevas(candidatas, [], progreso, self.olas)
        ids = [t["id"] for t in nuevas]
        self.assertNotIn("C1", ids)
        self.assertNotIn("I1", ids)
        self.assertNotIn("S1", ids)
        self.assertNotIn("R1", ids)
        self.assertIn("P1", ids)
        self.assertIn("N1", ids)

    def test_excluye_tareas_en_cola_auto_actual(self):
        """Tareas ya en el cola-auto del día no se duplican."""
        self._escribir_cola("cola-auto-20261129.json", [{"id": "A1"}, {"id": "A2"}])

        candidatas = [{"id": "A1"}, {"id": "A2"}, {"id": "B1"}]
        nuevas = filtrar_tareas_nuevas(candidatas, [], {}, self.olas, fecha=datetime(2026, 11, 29))
        ids = [t["id"] for t in nuevas]
        self.assertNotIn("A1", ids)
        self.assertNotIn("A2", ids)
        self.assertIn("B1", ids)


class ArchivarColasAutoTest(unittest.TestCase):
    """Modo --archivar: mueve cola-auto cuyos tareas son todas terminales a olas/archivo/."""

    def setUp(self):
        self.olas = tempfile.mkdtemp()
        self.archivo = os.path.join(self.olas, "archivo")
        os.makedirs(self.archivo, exist_ok=True)

    def _escribir_cola(self, nombre, tareas):
        ruta = os.path.join(self.olas, nombre)
        with open(ruta, "w", encoding="utf-8") as f:
            json.dump(tareas, f, ensure_ascii=False, indent=1)

    def test_mueve_cola_con_todas_terminales(self):
        """Cola donde todas las tareas están en estado terminal se mueve a archivo/."""
        self._escribir_cola("cola-auto-20261128.json", [
            {"id": "C1"}, {"id": "C2"}, {"id": "C3"}
        ])
        progreso = {
            "C1": {"estado": "commit"},
            "C2": {"estado": "integrada"},
            "C3": {"estado": "rechazada"},
        }

        movidas = archivar_colas_auto(self.olas, self.archivo, progreso, simular=False)
        self.assertIn("cola-auto-20261128.json", movidas)

        # Verificar que se movió
        self.assertFalse(os.path.exists(os.path.join(self.olas, "cola-auto-20261128.json")))
        self.assertTrue(os.path.exists(os.path.join(self.archivo, "cola-auto-20261128.json")))

    def test_no_mueve_cola_con_tarea_viva(self):
        """Cola con al menos una tarea no terminal NO se mueve."""
        self._escribir_cola("cola-auto-20261128.json", [
            {"id": "C1"}, {"id": "P1"}
        ])
        progreso = {
            "C1": {"estado": "commit"},
            "P1": {"estado": "pendiente"},
        }

        movidas = archivar_colas_auto(self.olas, self.archivo, progreso, simular=False)
        self.assertNotIn("cola-auto-20261128.json", movidas)
        self.assertTrue(os.path.exists(os.path.join(self.olas, "cola-auto-20261128.json")))

    def test_modo_simular_no_mueve(self):
        """Con simular=True solo lista, no mueve."""
        self._escribir_cola("cola-auto-20261128.json", [{"id": "C1"}])
        progreso = {"C1": {"estado": "commit"}}

        movidas = archivar_colas_auto(self.olas, self.archivo, progreso, simular=True)
        self.assertIn("cola-auto-20261128.json", movidas)
        self.assertTrue(os.path.exists(os.path.join(self.olas, "cola-auto-20261128.json")))
        self.assertFalse(os.path.exists(os.path.join(self.archivo, "cola-auto-20261128.json")))

    def test_ignora_colas_no_auto(self):
        """Solo procesa archivos cola-auto-*.json, ignora colas fuente."""
        self._escribir_cola("cola-315.json", [{"id": "C1"}])
        self._escribir_cola("cola-auto-20261128.json", [{"id": "C2"}])
        progreso = {"C1": {"estado": "commit"}, "C2": {"estado": "commit"}}

        movidas = archivar_colas_auto(self.olas, self.archivo, progreso, simular=False)
        self.assertIn("cola-auto-20261128.json", movidas)
        self.assertNotIn("cola-315.json", movidas)
        self.assertTrue(os.path.exists(os.path.join(self.olas, "cola-315.json")))

    def test_cola_vacia_no_se_mueve(self):
        """Cola-auto vacía (sin tareas) no se considera terminal."""
        self._escribir_cola("cola-auto-20261128.json", [])
        progreso = {}

        movidas = archivar_colas_auto(self.olas, self.archivo, progreso, simular=False)
        self.assertNotIn("cola-auto-20261128.json", movidas)


if __name__ == "__main__":
    unittest.main()