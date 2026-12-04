# -*- coding: utf-8 -*-
"""Pruebas para COL1201D: colas automáticas sin duplicados.

1) lanzar() usa un solo archivo por día (no timestamp) y no vuelve a encolar
   tareas que ya están en otra cola o tienen progreso terminal.
2) Modo --archivar mueve (nunca borra) cola-auto-* cuyas tareas son todas
   terminales a olas/archivo/.
"""

import importlib.util
import json
import os
import sys
import tempfile
import time
import unittest
from unittest import mock

DIRECTORIO = os.path.dirname(os.path.abspath(__file__))
if DIRECTORIO not in sys.path:
    sys.path.insert(0, DIRECTORIO)

# Cargar el módulo vigilante-enjambre.py
_spec = importlib.util.spec_from_file_location(
    "vigilante_enjambre", os.path.join(DIRECTORIO, "vigilante-enjambre.py")
)
vig = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(vig)

# Importar también la lógica del vigilante para los estados terminales
from vigilante_logica import ESTADOS_NO_AUTOMATICOS


class TestLanzarUnSoloArchivoPorDia(unittest.TestCase):
    """lanzar() debe escribir/actualizar un único archivo por día: cola-auto-YYYY-MM-DD.json"""

    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.olas = os.path.join(self.tmp.name, "starseed_memory_root", "olas")
        os.makedirs(self.olas, exist_ok=True)
        # Parchear OLAS y RAIZ
        self._p_OLAS = mock.patch.object(vig, "OLAS", self.olas)
        self._p_RAIZ = mock.patch.object(vig, "RAIZ", self.tmp.name)
        self._p_OLAS.start()
        self._p_RAIZ.start()
        # Evitar subprocess real
        self._p_run = mock.patch.object(vig.subprocess, "run", return_value=mock.Mock())
        self._p_run.start()
        self.addCleanup(self._p_OLAS.stop)
        self.addCleanup(self._p_RAIZ.stop)
        self.addCleanup(self._p_run.stop)
        self.addCleanup(self.tmp.cleanup)

    def test_crea_archivo_dia_actual_si_no_existe(self):
        """Si no existe cola-auto de hoy, la crea."""
        nombre = vig.lanzar([{"id": "T1"}], trabajadores=2)
        self.assertTrue(nombre.startswith("cola-auto-"))
        self.assertTrue(nombre.endswith(".json"))
        # Formato YYYY-MM-DD
        partes = nombre[len("cola-auto-"):-len(".json")].split("-")
        self.assertEqual(len(partes), 3)
        self.assertEqual(len(partes[0]), 4)  # año
        self.assertEqual(len(partes[1]), 2)  # mes
        self.assertEqual(len(partes[2]), 2)  # día
        # Verificar que el archivo existe y tiene la tarea
        ruta = os.path.join(self.olas, nombre)
        self.assertTrue(os.path.exists(ruta))
        with open(ruta, encoding="utf-8") as f:
            data = json.load(f)
        self.assertEqual(len(data), 1)
        self.assertEqual(data[0]["id"], "T1")

    def test_actualiza_archivo_dia_actual_si_ya_existe(self):
        """Si ya existe cola-auto de hoy, la ACTUALIZA (añade tareas), no crea otra."""
        # Primera llamada
        nombre1 = vig.lanzar([{"id": "T1"}], trabajadores=2)
        # Segunda llamada
        nombre2 = vig.lanzar([{"id": "T2"}], trabajadores=2)
        # Debe ser el MISMO archivo
        self.assertEqual(nombre1, nombre2)
        # Y debe tener AMBAS tareas
        ruta = os.path.join(self.olas, nombre1)
        with open(ruta, encoding="utf-8") as f:
            data = json.load(f)
        ids = {t["id"] for t in data}
        self.assertEqual(ids, {"T1", "T2"})

    def test_no_duplica_tareas_ya_en_el_archivo(self):
        """Si la tarea ya está en la cola-auto de hoy, no la duplica."""
        vig.lanzar([{"id": "T1"}], trabajadores=2)
        vig.lanzar([{"id": "T1"}, {"id": "T2"}], trabajadores=2)
        # Buscar el archivo de hoy
        archivos = [f for f in os.listdir(self.olas) if f.startswith("cola-auto-") and f.endswith(".json")]
        self.assertEqual(len(archivos), 1)
        with open(os.path.join(self.olas, archivos[0]), encoding="utf-8") as f:
            data = json.load(f)
        ids = [t["id"] for t in data]
        self.assertEqual(ids, ["T1", "T2"])  # T1 solo una vez


class TestLanzarNoReencolaTerminales(unittest.TestCase):
    """lanzar() no debe encolar tareas que ya están en otra cola o tienen progreso terminal."""

    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.olas = os.path.join(self.tmp.name, "starseed_memory_root", "olas")
        os.makedirs(self.olas, exist_ok=True)
        self.progreso_path = os.path.join(self.olas, "progreso.json")
        # Parchear OLAS y RAIZ
        self._p_OLAS = mock.patch.object(vig, "OLAS", self.olas)
        self._p_RAIZ = mock.patch.object(vig, "RAIZ", self.tmp.name)
        self._p_OLAS.start()
        self._p_RAIZ.start()
        # Evitar subprocess real
        self._p_run = mock.patch.object(vig.subprocess, "run", return_value=mock.Mock())
        self._p_run.start()
        self.addCleanup(self._p_OLAS.stop)
        self.addCleanup(self._p_RAIZ.stop)
        self.addCleanup(self._p_run.stop)
        self.addCleanup(self.tmp.cleanup)

    def _escribir_progreso(self, prog):
        with open(self.progreso_path, "w", encoding="utf-8") as f:
            json.dump(prog, f, ensure_ascii=False, indent=1)

    def _escribir_otra_cola(self, nombre, tareas):
        ruta = os.path.join(self.olas, nombre)
        with open(ruta, "w", encoding="utf-8") as f:
            json.dump(tareas, f, ensure_ascii=False, indent=1)

    def test_no_encola_si_id_ya_en_otra_cola_fuente(self):
        """Si el id ya está en una cola fuente (no auto), no la vuelve a encolar."""
        self._escribir_otra_cola("cola-311.json", [{"id": "EXISTENTE", "titulo": "ya está"}])
        vig.lanzar([{"id": "EXISTENTE"}, {"id": "NUEVA"}], trabajadores=2)
        # Solo NUEVA debe estar en la cola-auto
        archivos = [f for f in os.listdir(self.olas) if f.startswith("cola-auto-") and f.endswith(".json")]
        self.assertEqual(len(archivos), 1)
        with open(os.path.join(self.olas, archivos[0]), encoding="utf-8") as f:
            data = json.load(f)
        ids = {t["id"] for t in data}
        self.assertEqual(ids, {"NUEVA"})

    def test_no_encola_si_id_ya_en_otra_cola_auto(self):
        """Si el id ya está en OTRA cola-auto (de otro día), no la vuelve a encolar."""
        # Crear una cola-auto de "ayer" (simulada)
        ayer = "cola-auto-2025-12-03.json"
        self._escribir_otra_cola(ayer, [{"id": "DE_AYER"}])
        vig.lanzar([{"id": "DE_AYER"}, {"id": "HOY"}], trabajadores=2)
        archivos = [f for f in os.listdir(self.olas) if f.startswith("cola-auto-") and f.endswith(".json")]
        # Debe haber 2 archivos (el de ayer y el de hoy)
        self.assertEqual(len(archivos), 2)
        # En el de hoy solo HOY
        hoy_archivo = [f for f in archivos if f != ayer][0]
        with open(os.path.join(self.olas, hoy_archivo), encoding="utf-8") as f:
            data = json.load(f)
        ids = {t["id"] for t in data}
        self.assertEqual(ids, {"HOY"})

    def test_no_encola_si_progreso_terminal(self):
        """Si el progreso tiene estado terminal (commit, integrada, etc.), no encola."""
        for estado in ("commit", "integrada", "sustituida", "rechazada", "no_aplica"):
            with self.subTest(estado=estado):
                self._escribir_progreso({f"T_{estado}": {"estado": estado}})
                # Limpiar colas-auto previas
                for f in os.listdir(self.olas):
                    if f.startswith("cola-auto-"):
                        os.remove(os.path.join(self.olas, f))
                vig.lanzar([{"id": f"T_{estado}"}, {"id": "LIBRE"}], trabajadores=2)
                archivos = [f for f in os.listdir(self.olas) if f.startswith("cola-auto-") and f.endswith(".json")]
                with open(os.path.join(self.olas, archivos[0]), encoding="utf-8") as f:
                    data = json.load(f)
                ids = {t["id"] for t in data}
                self.assertEqual(ids, {"LIBRE"}, f"Estado {estado} debería filtrarse")

    def test_no_encola_si_progreso_en_curso(self):
        """Si el progreso dice en_curso, no encola (ya la tiene un trabajador)."""
        self._escribir_progreso({"EN_CURSO": {"estado": "en_curso"}})
        vig.lanzar([{"id": "EN_CURSO"}, {"id": "LIBRE"}], trabajadores=2)
        archivos = [f for f in os.listdir(self.olas) if f.startswith("cola-auto-") and f.endswith(".json")]
        with open(os.path.join(self.olas, archivos[0]), encoding="utf-8") as f:
            data = json.load(f)
        ids = {t["id"] for t in data}
        self.assertEqual(ids, {"LIBRE"})

    def test_encola_si_progreso_pendiente_o_sin_entrada(self):
        """Si el progreso dice pendiente o no tiene entrada, SÍ encola (reintento)."""
        self._escribir_progreso({"PENDIENTE": {"estado": "pendiente"}, "SIN_ENTRADA": {"estado": "fallo_tsc"}})
        vig.lanzar([{"id": "PENDIENTE"}, {"id": "SIN_ENTRADA"}, {"id": "NUEVA"}], trabajadores=2)
        archivos = [f for f in os.listdir(self.olas) if f.startswith("cola-auto-") and f.endswith(".json")]
        with open(os.path.join(self.olas, archivos[0]), encoding="utf-8") as f:
            data = json.load(f)
        ids = {t["id"] for t in data}
        self.assertEqual(ids, {"PENDIENTE", "SIN_ENTRADA", "NUEVA"})


class TestArchivarColasAuto(unittest.TestCase):
    """Modo --archivar: mueve cola-auto-* con TODAS las tareas terminales a olas/archivo/."""

    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.raiz = self.tmp.name
        self.olas = os.path.join(self.raiz, "starseed_memory_root", "olas")
        self.archivo = os.path.join(self.olas, "archivo")
        os.makedirs(self.olas, exist_ok=True)
        self.progreso_path = os.path.join(self.olas, "progreso.json")
        # Parchear RAIZ
        self._p_RAIZ = mock.patch.object(vig, "RAIZ", self.raiz)
        self._p_RAIZ.start()
        self.addCleanup(self._p_RAIZ.stop)
        self.addCleanup(self.tmp.cleanup)

    def _escribir_progreso(self, prog):
        with open(self.progreso_path, "w", encoding="utf-8") as f:
            json.dump(prog, f, ensure_ascii=False, indent=1)

    def _escribir_cola_auto(self, nombre, tareas):
        ruta = os.path.join(self.olas, nombre)
        with open(ruta, "w", encoding="utf-8") as f:
            json.dump(tareas, f, ensure_ascii=False, indent=1)

    def _llamar_archivar(self, simular=False):
        """Llama a la función de archivar del módulo vigilante cargado dinámicamente."""
        return vig.archivar_colas_auto(raiz=self.raiz, simular=simular)

    def test_mueve_cola_auto_con_todas_terminales(self):
        """Una cola-auto donde todas las tareas están en estado terminal se mueve a archivo/."""
        self._escribir_progreso({
            "T1": {"estado": "commit"},
            "T2": {"estado": "integrada"},
        })
        self._escribir_cola_auto("cola-auto-2025-12-03.json", [{"id": "T1"}, {"id": "T2"}])
        self._escribir_cola_auto("cola-auto-2025-12-04.json", [{"id": "T3", "estado": "pendiente"}])  # NO terminal

        movidas = self._llamar_archivar()
        self.assertIn("cola-auto-2025-12-03.json", movidas)
        self.assertNotIn("cola-auto-2025-12-04.json", movidas)
        # Verificar que se movió
        self.assertFalse(os.path.exists(os.path.join(self.olas, "cola-auto-2025-12-03.json")))
        self.assertTrue(os.path.exists(os.path.join(self.archivo, "cola-auto-2025-12-03.json")))
        self.assertTrue(os.path.exists(os.path.join(self.olas, "cola-auto-2025-12-04.json")))

    def test_no_mueve_cola_auto_con_algunas_no_terminales(self):
        """Si alguna tarea no es terminal, la cola NO se mueve."""
        self._escribir_progreso({
            "T1": {"estado": "commit"},
            "T2": {"estado": "en_curso"},  # No terminal
        })
        self._escribir_cola_auto("cola-auto-2025-12-03.json", [{"id": "T1"}, {"id": "T2"}])

        movidas = self._llamar_archivar()
        self.assertEqual(movidas, [])
        self.assertTrue(os.path.exists(os.path.join(self.olas, "cola-auto-2025-12-03.json")))
        self.assertFalse(os.path.exists(self.archivo))

    def test_no_mueve_cola_auto_sin_progreso(self):
        """Si una tarea no tiene entrada en progreso, no es terminal → no mueve."""
        self._escribir_progreso({"T1": {"estado": "commit"}})
        self._escribir_cola_auto("cola-auto-2025-12-03.json", [{"id": "T1"}, {"id": "T2"}])  # T2 sin progreso

        movidas = self._llamar_archivar()
        self.assertEqual(movidas, [])
        self.assertTrue(os.path.exists(os.path.join(self.olas, "cola-auto-2025-12-03.json")))

    def test_mueve_tambien_las_latidos_asociados(self):
        """Al mover una cola-auto, también mueve su archivo de latidos-<cola>.json."""
        self._escribir_progreso({"T1": {"estado": "commit"}})
        self._escribir_cola_auto("cola-auto-2025-12-03.json", [{"id": "T1"}])
        # Crear archivo de latidos asociado
        with open(os.path.join(self.olas, "latidos-cola-auto-2025-12-03.json"), "w") as f:
            json.dump({"latidos": []}, f)

        movidas = self._llamar_archivar()
        self.assertIn("cola-auto-2025-12-03.json", movidas)
        self.assertTrue(os.path.exists(os.path.join(self.archivo, "latidos-cola-auto-2025-12-03.json")))
        self.assertFalse(os.path.exists(os.path.join(self.olas, "latidos-cola-auto-2025-12-03.json")))

    def test_modo_simular_no_mueve_nada(self):
        """Con simular=True solo lista lo que movería, no toca disco."""
        self._escribir_progreso({"T1": {"estado": "commit"}})
        self._escribir_cola_auto("cola-auto-2025-12-03.json", [{"id": "T1"}])

        movidas = vig.archivar_colas_auto(raiz=self.raiz, simular=True)
        self.assertEqual(movidas, ["cola-auto-2025-12-03.json"])
        self.assertTrue(os.path.exists(os.path.join(self.olas, "cola-auto-2025-12-03.json")))
        self.assertFalse(os.path.exists(self.archivo))


class TestMainConArchivar(unittest.TestCase):
    """El main() del vigilante acepta --archivar y ejecuta el archivado."""

    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.raiz = self.tmp.name
        self.olas = os.path.join(self.raiz, "starseed_memory_root", "olas")
        os.makedirs(self.olas, exist_ok=True)
        self._p_RAIZ = mock.patch.object(vig, "RAIZ", self.raiz)
        self._p_OLAS = mock.patch.object(vig, "OLAS", self.olas)
        self._p_RAIZ.start()
        self._p_OLAS.start()
        self.addCleanup(self._p_RAIZ.stop)
        self.addCleanup(self._p_OLAS.stop)
        self.addCleanup(self.tmp.cleanup)

    def test_main_archivar_llama_a_la_funcion(self):
        """Con --archivar en argv, main() llama a archivar y sale."""
        with mock.patch.object(sys, "argv", ["vigilante-enjambre.py", "--archivar"]):
            with mock.patch.object(vig, "archivar_colas_auto", return_value=["cola-auto-test.json"]) as m_arch:
                try:
                    vig.main()
                except SystemExit:
                    pass
                m_arch.assert_called_once()


if __name__ == "__main__":
    unittest.main()
