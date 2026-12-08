#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Pruebas para evitar duplicados en colas automáticas (COL1201D-d1c parte 1).

Reglas: pruebas automáticas NUNCA tocan red, GitHub, Telegram, Drive, A1 ni credenciales reales.
Sin claves en el repo.
"""
import json
import os
import sys
import tempfile
import unittest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import importlib.util
_spec = importlib.util.spec_from_file_location(
    "vigilante_enjambre",
    os.path.join(os.path.dirname(os.path.abspath(__file__)), "vigilante-enjambre.py")
)
VE = importlib.util.module_from_spec(_spec)  # type: ignore
_spec.loader.exec_module(VE)


class ColaAutoSinDuplicadosProgreso(unittest.TestCase):
    """Las tareas con estado terminal en progreso.json no deben volver a encolarse."""

    def setUp(self):
        self.dir = tempfile.mkdtemp()
        self.antes = (VE.OLAS, VE.RAIZ)
        VE.OLAS = self.dir
        VE.RAIZ = self.dir

    def tearDown(self):
        VE.OLAS, VE.RAIZ = self.antes
        import shutil
        shutil.rmtree(self.dir, ignore_errors=True)

    def _escribir_progreso(self, prog):
        with open(os.path.join(self.dir, "progreso.json"), "w", encoding="utf-8") as f:
            json.dump(prog, f)

    def _escribir_cola(self, nombre, tareas):
        with open(os.path.join(self.dir, nombre), "w", encoding="utf-8") as f:
            json.dump(tareas, f)

    def test_tarea_con_estado_commit_no_se_encola_denueva(self):
        """Una tarea con estado 'commit' en progreso.json no debe aparecer en pendientes."""
        self._escribir_progreso({"T1": {"estado": "commit"}})
        self._escribir_cola("cola-fuente.json", [{"id": "T1", "titulo": "Tarea 1"}])
        result = VE._pendientes_sin_correcciones()
        ids = [t["id"] for t in result]
        self.assertNotIn("T1", ids)

    def test_tarea_con_estado_integrada_no_se_encola_denueva(self):
        """Una tarea con estado 'integrada' en progreso.json no debe aparecer en pendientes."""
        self._escribir_progreso({"T1": {"estado": "integrada"}})
        self._escribir_cola("cola-fuente.json", [{"id": "T1", "titulo": "Tarea 1"}])
        result = VE._pendientes_sin_correcciones()
        ids = [t["id"] for t in result]
        self.assertNotIn("T1", ids)

    def test_tarea_con_estado_sustituida_no_se_encola_denueva(self):
        """Una tarea con estado 'sustituida' en progreso.json no debe aparecer en pendientes."""
        self._escribir_progreso({"T1": {"estado": "sustituida"}})
        self._escribir_cola("cola-fuente.json", [{"id": "T1", "titulo": "Tarea 1"}])
        result = VE._pendientes_sin_correcciones()
        ids = [t["id"] for t in result]
        self.assertNotIn("T1", ids)

    def test_tarea_con_estado_rechazada_no_se_encola_denueva(self):
        """Una tarea con estado 'rechazada' en progreso.json no debe aparecer en pendientes."""
        self._escribir_progreso({"T1": {"estado": "rechazada"}})
        self._escribir_cola("cola-fuente.json", [{"id": "T1", "titulo": "Tarea 1"}])
        result = VE._pendientes_sin_correcciones()
        ids = [t["id"] for t in result]
        self.assertNotIn("T1", ids)

    def test_tarea_con_estado_descartada_no_se_encola_denueva(self):
        """Una tarea con estado 'descartada' en progreso.json no debe aparecer en pendientes."""
        self._escribir_progreso({"T1": {"estado": "descartada"}})
        self._escribir_cola("cola-fuente.json", [{"id": "T1", "titulo": "Tarea 1"}])
        result = VE._pendientes_sin_correcciones()
        ids = [t["id"] for t in result]
        self.assertNotIn("T1", ids)

    def test_tarea_con_estado_informe_no_se_encola_denueva(self):
        """Una tarea con estado 'informe' en progreso.json no debe aparecer en pendientes."""
        self._escribir_progreso({"T1": {"estado": "informe"}})
        self._escribir_cola("cola-fuente.json", [{"id": "T1", "titulo": "Tarea 1"}])
        result = VE._pendientes_sin_correcciones()
        ids = [t["id"] for t in result]
        self.assertNotIn("T1", ids)

    def test_tarea_con_estado_no_aplica_no_se_encola_denueva(self):
        """Una tarea con estado 'no_aplica' en progreso.json no debe aparecer en pendientes."""
        self._escribir_progreso({"T1": {"estado": "no_aplica"}})
        self._escribir_cola("cola-fuente.json", [{"id": "T1", "titulo": "Tarea 1"}])
        result = VE._pendientes_sin_correcciones()
        ids = [t["id"] for t in result]
        self.assertNotIn("T1", ids)

    def test_tarea_con_estado_hecho_no_se_encola_denueva(self):
        """Una tarea con estado 'hecho' en progreso.json no debe aparecer en pendientes."""
        self._escribir_progreso({"T1": {"estado": "hecho"}})
        self._escribir_cola("cola-fuente.json", [{"id": "T1", "titulo": "Tarea 1"}])
        result = VE._pendientes_sin_correcciones()
        ids = [t["id"] for t in result]
        self.assertNotIn("T1", ids)

    def test_tarea_con_estado_sin_cambios_no_se_encola_denueva(self):
        """Una tarea con estado 'sin_cambios' en progreso.json no debe aparecer en pendientes."""
        self._escribir_progreso({"T1": {"estado": "sin_cambios"}})
        self._escribir_cola("cola-fuente.json", [{"id": "T1", "titulo": "Tarea 1"}])
        result = VE._pendientes_sin_correcciones()
        ids = [t["id"] for t in result]
        self.assertNotIn("T1", ids)


class ColaAutoSinDuplicadosIdenticos(unittest.TestCase):
    """Las tareas con el mismo ID en múltiples colas no deben duplicarse."""

    def setUp(self):
        self.dir = tempfile.mkdtemp()
        self.antes = (VE.OLAS, VE.RAIZ)
        VE.OLAS = self.dir
        VE.RAIZ = self.dir

    def tearDown(self):
        VE.OLAS, VE.RAIZ = self.antes
        import shutil
        shutil.rmtree(self.dir, ignore_errors=True)

    def _escribir_progreso(self, prog):
        with open(os.path.join(self.dir, "progreso.json"), "w", encoding="utf-8") as f:
            json.dump(prog, f)

    def _escribir_cola(self, nombre, tareas):
        with open(os.path.join(self.dir, nombre), "w", encoding="utf-8") as f:
            json.dump(tareas, f)

    def test_mismo_id_en_diferentes_colas_no_se_duplica(self):
        """El mismo ID en colas distintas solo aparece una vez en la salida."""
        self._escribir_progreso({})
        self._escribir_cola("cola-001.json", [{"id": "T1", "titulo": "Tarea única"}])
        self._escribir_cola("cola-002.json", [{"id": "T1", "titulo": "Tarea única"}])
        result = VE._pendientes_sin_correcciones()
        ids = [t["id"] for t in result]
        self.assertEqual(ids.count("T1"), 1)

    def test_id_distinto_en_diferentes_colas_si_aparece(self):
        """IDs distintos en diferentes colas aparecen todos."""
        self._escribir_progreso({})
        self._escribir_cola("cola-001.json", [{"id": "T1", "titulo": "Tarea 1"}])
        self._escribir_cola("cola-002.json", [{"id": "T2", "titulo": "Tarea 2"}])
        result = VE._pendientes_sin_correcciones()
        ids = [t["id"] for t in result]
        self.assertIn("T1", ids)
        self.assertIn("T2", ids)

    def test_cola_auto_no_es_cola_fuente(self):
        """Las colas cola-auto-* son de ejecución y no deben ser procesadas."""
        self._escribir_progreso({})
        self._escribir_cola("cola-auto-1201-120000.json", [{"id": "T1", "titulo": "Tarea"}])
        result = VE._pendientes_sin_correcciones()
        ids = [t["id"] for t in result]
        self.assertNotIn("T1", ids)


class ArchivarColasAuto(unittest.TestCase):
    """Modo --archivar: mover cola-auto terminadas a olas/archivo/."""

    def setUp(self):
        self.dir = tempfile.mkdtemp()
        self.antes = (VE.OLAS, VE.RAIZ)
        VE.OLAS = self.dir
        VE.RAIZ = self.dir
        os.makedirs(os.path.join(self.dir, "archivo"), exist_ok=True)

    def tearDown(self):
        VE.OLAS, VE.RAIZ = self.antes
        import shutil
        shutil.rmtree(self.dir, ignore_errors=True)

    def _escribir_cola_auto(self, nombre, tareas):
        ruta = os.path.join(self.dir, nombre)
        with open(ruta, "w", encoding="utf-8") as f:
            json.dump(tareas, f)
        return ruta

    def _escribir_progreso(self, prog):
        with open(os.path.join(self.dir, "progreso.json"), "w", encoding="utf-8") as f:
            json.dump(prog, f)

    def test_archivar_mueve_cola_auto_todas_terminales(self):
        """Una cola-auto con todas las tareas terminales se mueve a archivo."""
        self._escribir_progreso({
            "T1": {"estado": "integrada"},
            "T2": {"estado": "commit"}
        })
        cola_ruta = self._escribir_cola_auto("cola-auto-1201-120000.json", [
            {"id": "T1", "titulo": "Tarea 1"},
            {"id": "T2", "titulo": "Tarea 2"}
        ])
        archivo = os.path.join(self.dir, "archivo")
        movidas = VE.archivar_colas_auto(archivo, desde=self.dir)
        self.assertIn("cola-auto-1201-120000.json", movidas)
        self.assertTrue(os.path.exists(os.path.join(archivo, "cola-auto-1201-120000.json")))
        self.assertFalse(os.path.exists(cola_ruta))

    def test_archivar_no_mueve_cola_con_tareas_pendientes(self):
        """Una cola-auto con al menos una tarea pendiente no se mueve."""
        self._escribir_progreso({"T1": {"estado": "pendiente"}})
        cola_ruta = self._escribir_cola_auto("cola-auto-1201-120000.json", [
            {"id": "T1", "titulo": "Tarea pendiente"}
        ])
        archivo = os.path.join(self.dir, "archivo")
        movidas = VE.archivar_colas_auto(archivo, desde=self.dir)
        self.assertNotIn("cola-auto-1201-120000.json", movidas)
        self.assertTrue(os.path.exists(cola_ruta))

    def test_archivar_ignora_colas_sin_id_terminales(self):
        """Una cola-auto sin IDs terminales no se mueve."""
        self._escribir_progreso({})
        self._escribir_cola_auto("cola-auto-1201-120000.json", [
            {"id": "T1", "titulo": "Tarea pendiente"}
        ])
        archivo = os.path.join(self.dir, "archivo")
        movidas = VE.archivar_colas_auto(archivo, desde=self.dir)
        self.assertNotIn("cola-auto-1201-120000.json", movidas)


if __name__ == "__main__":
    unittest.main()