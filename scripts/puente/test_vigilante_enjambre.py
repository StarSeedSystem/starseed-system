# -*- coding: utf-8 -*-
"""Pruebas para la corrección de colas duplicadas y modo --archivar en vigilante-enjambre.py.

TAREFA: COL1201D-d1b - Colas automáticas sin duplicados
- No volver a encolar una tarea que ya está en otra cola o cuyo progreso es terminal
- Usar un solo archivo por día que se actualiza
- Modo --archivar que MUEVE (nunca borra) cola-auto cuyas tareas son todas terminales
"""

import importlib.util
import json
import os
import shutil
import sys
import tempfile
import time
import unittest

DIRECTORIO = os.path.dirname(os.path.abspath(__file__))
if DIRECTORIO not in sys.path:
    sys.path.insert(0, DIRECTORIO)

_spec = importlib.util.spec_from_file_location(
    "vigilante_enjambre", os.path.join(DIRECTORIO, "vigilante-enjambre.py")
)
VE = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(VE)


class TareasTerminalRechazadasTest(unittest.TestCase):
    """Las tareas con estado terminal NO deben volver a encolarse."""

    def setUp(self):
        self.temp_dir = tempfile.mkdtemp()
        self.olas = os.path.join(self.temp_dir, "olas")
        os.makedirs(self.olas, exist_ok=True)
        os.environ.update({
            "STARSEED_ROOT": self.temp_dir,
            "STARSEED_VIGILANTE_S": "90",
            "STARSEED_TRABAJADORES": "2",
            "STARSEED_TOPE_COLA": "5",
        })
        self.progreso = {"T1": {"estado": "commit"}, "T2": {"estado": "integrada"}}
        with open(os.path.join(self.olas, "progreso.json"), "w") as f:
            json.dump(self.progreso, f)

    def tearDown(self):
        shutil.rmtree(self.temp_dir, ignore_errors=True)

    def test_no_encolar_tarea_commit(self):
        """Una tarea con estado 'commit' no se encola."""
        cola = [{"id": "T1", "titulo": "Ya integrada"}]
        resultado = VE._tareas_validas_para_encolar(cola, self.progreso, [])
        self.assertEqual(resultado, [])

    def test_no_encolar_tarea_integrada(self):
        """Una tarea con estado 'integrada' no se encola."""
        cola = [{"id": "T2", "titulo": "Ya integrada"}]
        resultado = VE._tareas_validas_para_encolar(cola, self.progreso, [])
        self.assertEqual(resultado, [])

    def test_no_encolar_tarea_sustituida(self):
        """Una tarea con estado 'sustituida' no se encola."""
        progreso = {"T3": {"estado": "sustituida", "nota": "continúa como T3b"}}
        cola = [{"id": "T3", "titulo": "Sustituida"}]
        resultado = VE._tareas_validas_para_encolar(cola, progreso, [])
        self.assertEqual(resultado, [])

    def test_no_encolar_tarea_rechazada(self):
        """Una tarea con estado 'rechazada' no se encola."""
        progreso = {"T4": {"estado": "rechazada"}}
        cola = [{"id": "T4", "titulo": "Rechazada"}]
        resultado = VE._tareas_validas_para_encolar(cola, progreso, [])
        self.assertEqual(resultado, [])

    def test_no_encolar_tarea_sin_cambios(self):
        """Una tarea con estado 'sin_cambios' no se encola."""
        progreso = {"T5": {"estado": "sin_cambios"}}
        cola = [{"id": "T5", "titulo": "Sin cambios"}]
        resultado = VE._tareas_validas_para_encolar(cola, progreso, [])
        self.assertEqual(resultado, [])

    def test_encajar_tarea_en_curso_si(self):
        """Una tarea en_curso SI puede encolarse (no es terminal)."""
        cola = [{"id": "T6", "titulo": "En curso"}]
        progreso = {"T6": {"estado": "en_curso"}}
        resultado = VE._tareas_validas_para_encolar(cola, progreso, [])
        self.assertEqual(resultado, [{"id": "T6", "titulo": "En curso"}])

    def test_encajar_tarea_en_espera_si(self):
        """Una tarea en_espera SI puede encolarse."""
        cola = [{"id": "T7", "titulo": "En espera"}]
        progreso = {"T7": {"estado": "en_espera"}}
        resultado = VE._tareas_validas_para_encolar(cola, progreso, [])
        self.assertEqual(resultado, [{"id": "T7", "titulo": "En espera"}])


class DuplicadosEnMultiplesColasTest(unittest.TestCase):
    """Un id no puede vivir en múltiples colas cola-auto."""

    def setUp(self):
        self.temp_dir = tempfile.mkdtemp()
        self.olas = os.path.join(self.temp_dir, "olas")
        os.makedirs(self.olas, exist_ok=True)
        os.environ.update({
            "STARSEED_ROOT": self.temp_dir,
            "STARSEED_VIGILANTE_S": "90",
            "STARSEED_TRABAJADORES": "2",
            "STARSEED_TOPE_COLA": "5",
        })

    def tearDown(self):
        shutil.rmtree(self.temp_dir, ignore_errors=True)

    def test_no_duplicar_id_entre_colas_auto(self):
        """Un mismo id en dos colas-auto solo aparece en una."""
        cola1 = [{"id": "T1", "titulo": "Primera aparición"}]
        cola2 = [{"id": "T1", "titulo": "Segunda aparición"}]

        with open(os.path.join(self.olas, "cola-auto-1201-100000.json"), "w") as f:
            json.dump(cola1, f)
        with open(os.path.join(self.olas, "cola-auto-1201-110000.json"), "w") as f:
            json.dump(cola2, f)

        progreso = {}
        asuntos = []
        resultado = VE._colas_validas(olas_path=self.olas, progreso=progreso, asuntos=asuntos)
        ids = [t["id"] for t in resultado]
        self.assertEqual(ids.count("T1"), 1)

    def test_prioridad_cola_nueva_sobre_vieja(self):
        """La cola más nueva tiene prioridad sobre la vieja."""
        cola_vieja = [{"id": "T1", "titulo": "Vieja"}]
        cola_nueva = [{"id": "T1", "titulo": "Nueva"}]

        with open(os.path.join(self.olas, "cola-auto-1201-100000.json"), "w") as f:
            json.dump(cola_vieja, f)
        with open(os.path.join(self.olas, "cola-auto-1201-110000.json"), "w") as f:
            json.dump(cola_nueva, f)

        progreso = {}
        asuntos = []
        resultado = VE._colas_validas(olas_path=self.olas, progreso=progreso, asuntos=asuntos)
        titulos = [t["titulo"] for t in resultado]
        self.assertEqual(titulos, ["Nueva"])


class ArchivarColasTerminalesTest(unittest.TestCase):
    """El modo --archivar MUEVE colas terminales a olas/archivo/."""

    def setUp(self):
        self.temp_dir = tempfile.mkdtemp()
        self.olas = os.path.join(self.temp_dir, "olas")
        self.archivo = os.path.join(self.olas, "archivo")
        os.makedirs(self.olas, exist_ok=True)
        os.environ.update({
            "STARSEED_ROOT": self.temp_dir,
            "STARSEED_VIGILANTE_S": "90",
            "STARSEED_TRABAJADORES": "2",
            "STARSEED_TOPE_COLA": "5",
        })

    def tearDown(self):
        shutil.rmtree(self.temp_dir, ignore_errors=True)

    def test_archivar_cola_auto_todas_tareas_terminal(self):
        """Una cola-auto con todas las tareas terminales se mueve a archivo."""
        cola = [
            {"id": "T1", "titulo": "Ya hecho", "archivos": ["done.md"]},
            {"id": "T2", "titulo": "Integrada", "archivos": ["src/lib/x.ts"]},
        ]
        cola_path = os.path.join(self.olas, "cola-auto-1201-100000.json")
        with open(cola_path, "w") as f:
            json.dump(cola, f)

        progreso = {
            "T1": {"estado": "commit"},
            "T2": {"estado": "integrada"},
        }
        asuntos = []
        VE.archivar_colas_terminales(olas_path=self.olas, progreso=progreso, asuntos=asuntos)

        archivada_path = os.path.join(self.archivo, "cola-auto-1201-100000.json")
        self.assertTrue(os.path.exists(archivada_path))
        self.assertFalse(os.path.exists(cola_path))

    def test_no_archivar_cola_con_tarea_abierta(self):
        """Una cola-auto con alguna tarea abierta NO se mueve."""
        cola = [
            {"id": "T1", "titulo": "En curso", "archivos": ["src/lib/x.ts"]},
        ]
        cola_path = os.path.join(self.olas, "cola-auto-1201-100000.json")
        with open(cola_path, "w") as f:
            json.dump(cola, f)

        progreso = {
            "T1": {"estado": "en_curso"},
        }
        asuntos = []
        VE.archivar_colas_terminales(olas_path=self.olas, progreso=progreso, asuntos=asuntos)

        self.assertFalse(os.path.exists(self.archivo))
        self.assertTrue(os.path.exists(cola_path))

    def test_archivar_cola_con_id_en_git(self):
        """Una cola-auto con id que figura en asuntos de git SI se archiva (ya está integrada)."""
        cola = [
            {"id": "T1", "titulo": "Trabajo", "archivos": ["src/lib/x.ts"]},
        ]
        cola_path = os.path.join(self.olas, "cola-auto-1201-100000.json")
        with open(cola_path, "w") as f:
            json.dump(cola, f)

        progreso = {}
        asuntos = ["Ola 1201 · T1: Ya integrado"]
        VE.archivar_colas_terminales(olas_path=self.olas, progreso=progreso, asuntos=asuntos)

        archivada_path = os.path.join(self.archivo, "cola-auto-1201-100000.json")
        self.assertTrue(os.path.exists(archivada_path))
        self.assertFalse(os.path.exists(cola_path))


class UnSoloArchivoPorDiaTest(unittest.TestCase):
    """Cada día debe haber un solo archivo cola-auto con esa fecha."""

    def setUp(self):
        self.temp_dir = tempfile.mkdtemp()
        self.olas = os.path.join(self.temp_dir, "olas")
        os.makedirs(self.olas, exist_ok=True)
        os.environ.update({
            "STARSEED_ROOT": self.temp_dir,
            "STARSEED_VIGILANTE_S": "90",
            "STARSEED_TRABAJADORES": "2",
            "STARSEED_TOPE_COLA": "5",
        })

    def tearDown(self):
        shutil.rmtree(self.temp_dir, ignore_errors=True)

    def test_cola_auto_un_solo_archivo_por_dia(self):
        """Cuando hay múltiples cola-auto para el mismo día, se conserva solo una."""
        cola1 = [{"id": "T1", "titulo": "Primera"}, {"id": "T2", "titulo": "Segunda"}]
        cola2 = [{"id": "T3", "titulo": "Tercera"}]

        fecha_fija = time.strftime("%m%d")
        for i in range(3):
            path = "cola-auto-%s-%06d.json" % (fecha_fija, 100000 + i * 10000)
            with open(os.path.join(self.olas, path), "w") as f:
                json.dump([cola1, cola2][i % 2], f)

        progreso = {}
        asuntos = []
        VE.limpiar_colas_duplicadas(olas_path=self.olas, progreso=progreso, asuntos=asuntos)

        archivos = [f for f in os.listdir(self.olas) if f.startswith("cola-auto-")]
        self.assertLessEqual(len(archivos), 1)

    def test_cola_auto_conserva_tareas_unidas(self):
        """Se conservan todas las tareas en un solo archivo por día."""
        cola1 = [{"id": "T1", "titulo": "Primera"}]
        cola2 = [{"id": "T2", "titulo": "Segunda"}]

        fecha_fija = time.strftime("%m%d")
        with open(os.path.join(self.olas, "cola-auto-%s-100000.json" % fecha_fija), "w") as f:
            json.dump(cola1, f)
        with open(os.path.join(self.olas, "cola-auto-%s-110000.json" % fecha_fija), "w") as f:
            json.dump(cola2, f)

        progreso = {}
        asuntos = []
        VE.limpiar_colas_duplicadas(olas_path=self.olas, progreso=progreso, asuntos=asuntos)

        cola_final = os.path.join(self.olas, "cola-auto-%s.json" % fecha_fija)
        self.assertTrue(os.path.exists(cola_final))
        with open(cola_final) as f:
            tareas = json.load(f)
        titulos = [t["titulo"] for t in tareas]
        self.assertEqual(sorted(titulos), ["Primera", "Segunda"])