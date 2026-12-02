# -*- coding: utf-8 -*-
"""Pruebas puras del paso `trabajo` de Buscar más capacidad (DIR1201L).

El paso `trabajo` detecta cuando hay más huecos libres que tareas listas,
reabre cadenas atascadas y pide al planificador (motores_director con Antigravity
en modo plan) nuevos encargos independientes, escribiéndolos en
`cola-capacidad-<fecha>.json` (máx. 8 por pasada, sin duplicar ids ni títulos).
"""
import json
import os
import sys
import tempfile
import time
import unittest
from unittest import mock

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import buscar_capacidad as B


AHORA = 1_791_000_000.0
FECHA_HOY = time.strftime("%Y%m%d", time.localtime(AHORA))


def _tarea(tid, **kw):
    t = {"id": tid, "ola": "Ola 900 · prueba", "archivos": ["a.ts"], "titulo": f"Tarea {tid}"}
    t.update(kw)
    return t


class TrabajoPaso(unittest.TestCase):
    """Pruebas del paso `trabajo` puro."""

    def test_calcula_huecos_totales_entre_todos_los_medios(self):
        """Suma huecos de Mac, nube, Cloudroom y Maggabox."""
        # Mac: tope 3, 1 ocupado → 2 huecos
        # Nube: tope 4 jobs × 6 tareas = 24, 2 jobs vivos → 12 huecos
        # Cloudroom: 100 hilos, 95 usados → 5 huecos
        # Maggabox: tope 2, 0 ocupados → 2 huecos
        # Total = 2 + 12 + 5 + 2 = 21
        huecos = B.calcular_huecos_totales(
            mac_tope=3, mac_ocupados=1,
            nube_tope_jobs=4, nube_jobs_vivos=2, tareas_por_run=6,
            cloudroom_total=100, cloudroom_usados=95,
            maggabox_tope=2, maggabox_ocupados=0
        )
        self.assertEqual(huecos, 21)

    def test_calcula_huecos_solo_mac(self):
        """Si solo hay Mac, usa solo sus huecos."""
        huecos = B.calcular_huecos_totales(
            mac_tope=3, mac_ocupados=1,
            nube_tope_jobs=0, nube_jobs_vivos=0, tareas_por_run=6,
            cloudroom_total=0, cloudroom_usados=0,
            maggabox_tope=0, maggabox_ocupados=0
        )
        self.assertEqual(huecos, 2)

    def test_calcula_huecos_no_negativos(self):
        """Los huecos nunca son negativos (tope < ocupados → 0)."""
        huecos = B.calcular_huecos_totales(
            mac_tope=2, mac_ocupados=3,  # Mac pasada de tope
            nube_tope_jobs=1, nube_jobs_vivos=2,  # Nube pasada
            cloudroom_total=10, cloudroom_usados=15,
            maggabox_tope=1, maggabox_ocupados=2,
        )
        self.assertEqual(huecos, 0)

    def test_detecta_cadenas_atascadas_sin_cambios(self):
        """Una cadena cuya última tarea terminó en sin_cambios sin sucesora viva está atascada."""
        progreso = {
            "A": {"estado": "commit", "fin": AHORA - 1000},
            "B": {"estado": "sin_cambios", "nota": "la nube dijo «sin_cambios» por «modelo sin cupo»", "fin": AHORA - 100},
            "C": {"estado": "pendiente", "fin": AHORA - 50},  # sucesora pero pendiente
        }
        colas = [("cola", [_tarea("A"), _tarea("B", depende=["A"]), _tarea("C", depende=["B"])])]
        atascadas = B.detectar_cadenas_atascadas(progreso, colas)
        # B terminó en sin_cambios, C está pendiente (no viva) → cadena atascada en B
        self.assertIn("B", atascadas)

    def test_detecta_cadenas_atascadas_rechazada(self):
        """Una cadena cuya última tarea fue rechazada sin sucesora viva está atascada."""
        progreso = {
            "X": {"estado": "commit", "fin": AHORA - 1000},
            "Y": {"estado": "rechazada", "nota": "no tocó archivos", "fin": AHORA - 100},
        }
        colas = [("cola", [_tarea("X"), _tarea("Y", depende=["X"])])]
        atascadas = B.detectar_cadenas_atascadas(progreso, colas)
        self.assertIn("Y", atascadas)

    def test_detecta_cadenas_atascadas_sustituida_sin_sucesora(self):
        """Una tarea sustituida sin sucesora viva en la cadena está atascada."""
        progreso = {
            "P": {"estado": "sustituida", "fin": AHORA - 100},
        }
        colas = [("cola", [_tarea("P")])]
        atascadas = B.detectar_cadenas_atascadas(progreso, colas)
        self.assertIn("P", atascadas)

    def test_no_detecta_cadena_con_sucesora_viva(self):
        """Si la cadena tiene una sucesora en_curso o escribiendo, NO está atascada."""
        progreso = {
            "A": {"estado": "sin_cambios", "nota": "la nube dijo «sin_cambios»", "fin": AHORA - 100},
            "B": {"estado": "en_curso", "fin": None},  # sucesora VIVA
        }
        colas = [("cola", [_tarea("A"), _tarea("B", depende=["A"])])]
        atascadas = B.detectar_cadenas_atascadas(progreso, colas)
        self.assertNotIn("A", atascadas)
        self.assertNotIn("B", atascadas)

    def test_reabre_cadenas_atascadas(self):
        """Las tareas atascadas se reabren (vuelven a pendiente) y se anotan."""
        with tempfile.TemporaryDirectory() as d:
            cola_path = os.path.join(d, "cola-test.json")
            with open(cola_path, "w") as f:
                json.dump({"ola": "test", "tareas": [_tarea("A"), _tarea("B", depende=["A"])]}, f)

            progreso = {"B": {"estado": "sin_cambios", "nota": "la nube dijo «sin_cambios»", "fin": AHORA - 100}}
            colas = [("cola-test.json", [_tarea("A"), _tarea("B", depende=["A"])])]

            reabiertas = B.reabrir_cadenas_atascadas(["B"], progreso, colas, cola_path, AHORA)
            self.assertEqual(reabiertas, ["B"])

            # Verificar que la cola se actualizó (B vuelve a pendiente implícitamente al quitar estado)
            with open(cola_path) as f:
                cola = json.load(f)
            tarea_b = next(t for t in cola["tareas"] if t["id"] == "B")
            # La tarea sigue en la cola (no se borra), el progreso es lo que cambia

    def test_pide_encargos_nuevos_al_planificador(self):
        """Llama al planificador (motores_director) con el prompt correcto y parsea la respuesta JSON."""
        with mock.patch.object(B, "correr_planificador") as mock_correr:
            mock_correr.return_value = json.dumps({
                "encargos": [
                    {"id": "CAP-NEW-1", "titulo": "Nueva tarea 1", "archivos": ["a.ts"], "depende": [], "prompt": "Haz X"},
                    {"id": "CAP-NEW-2", "titulo": "Nueva tarea 2", "archivos": ["b.ts"], "depende": [], "prompt": "Haz Y"},
                ]
            })
            encargos = B.pedir_encargos_nuevos(
                huecos_libres=10,
                tareas_listas=2,
                planes=["starseed_memory_root/planes/plan1.md"],
                peticiones_abiertas=["petición 1"],
                ahora=AHORA
            )
            self.assertEqual(len(encargos), 2)
            self.assertEqual(encargos[0]["id"], "CAP-NEW-1")
            self.assertEqual(encargos[1]["id"], "CAP-NEW-2")
            # Verificar que se llamó con modo plan
            args, kwargs = mock_correr.call_args
            self.assertIn("--mode plan", args[0])

    def test_filtra_encargos_duplicados_por_id(self):
        """Descarta encargos cuyo id ya existe en colas o progreso."""
        with mock.patch.object(B, "correr_planificador") as mock_correr:
            mock_correr.return_value = json.dumps({
                "encargos": [
                    {"id": "EXISTENTE", "titulo": "Duplicada", "archivos": [], "depende": [], "prompt": "X"},
                    {"id": "NUEVA-1", "titulo": "Nueva", "archivos": [], "depende": [], "prompt": "Y"},
                ]
            })
            progreso = {"EXISTENTE": {"estado": "commit"}}
            colas = [("cola", [_tarea("OTRA")])]
            encargos = B.pedir_encargos_nuevos(
                huecos_libres=5, tareas_listas=1,
                planes=[], peticiones_abiertas=[],
                progreso=progreso, colas=colas, ahora=AHORA
            )
            self.assertEqual(len(encargos), 1)
            self.assertEqual(encargos[0]["id"], "NUEVA-1")

    def test_filtra_encargos_duplicados_por_titulo(self):
        """Descarta encargos cuyo título ya existe (case-insensitive)."""
        with mock.patch.object(B, "correr_planificador") as mock_correr:
            mock_correr.return_value = json.dumps({
                "encargos": [
                    {"id": "NEW-1", "titulo": "Tarea ya existente", "archivos": [], "depende": [], "prompt": "X"},
                    {"id": "NEW-2", "titulo": "Otra nueva", "archivos": [], "depende": [], "prompt": "Y"},
                ]
            })
            colas = [("cola", [_tarea("A", titulo="Tarea ya existente")])]
            encargos = B.pedir_encargos_nuevos(
                huecos_libres=5, tareas_listas=1,
                planes=[], peticiones_abiertas=[],
                progreso={}, colas=colas, ahora=AHORA
            )
            self.assertEqual(len(encargos), 1)
            self.assertEqual(encargos[0]["id"], "NEW-2")

    def test_limita_encargos_a_8_por_pasada(self):
        """Máximo 8 encargos nuevos por pasada."""
        with mock.patch.object(B, "correr_planificador") as mock_correr:
            mock_correr.return_value = json.dumps({
                "encargos": [{"id": f"NEW-{i}", "titulo": f"Tarea {i}", "archivos": [], "depende": [], "prompt": "X"} for i in range(15)]
            })
            encargos = B.pedir_encargos_nuevos(
                huecos_libres=20, tareas_listas=0,
                planes=[], peticiones_abiertas=[],
                progreso={}, colas=[], ahora=AHORA
            )
            self.assertEqual(len(encargos), 8)

    def test_escribe_cola_capacidad_con_formato_correcto(self):
        """Escribe la cola `cola-capacidad-<fecha>.json` con ola, tareas y metadata."""
        with tempfile.TemporaryDirectory() as d:
            encargos = [
                {"id": "CAP-1", "titulo": "Tarea 1", "archivos": ["a.ts"], "depende": [], "prompt": "Haz X"},
                {"id": "CAP-2", "titulo": "Tarea 2", "archivos": ["b.ts"], "depende": [], "prompt": "Haz Y"},
            ]
            ruta = B.escribir_cola_capacidad(encargos, d, AHORA)
            self.assertTrue(ruta.endswith(f"cola-capacidad-{FECHA_HOY}.json"))
            self.assertTrue(os.path.exists(ruta))

            with open(ruta) as f:
                cola = json.load(f)
            self.assertEqual(cola["ola"], f"capacidad-{FECHA_HOY}")
            self.assertEqual(len(cola["tareas"]), 2)
            self.assertEqual(cola["tareas"][0]["id"], "CAP-1")
            self.assertEqual(cola["tareas"][1]["id"], "CAP-2")
            self.assertIn("creada", cola)
            self.assertIn("motivo", cola)

    def test_paso_trabajo_integrado_cuenta_encargos_creados(self):
        """El paso integrado devuelve cuántos encargos creó y por qué."""
        with mock.patch.object(B, "calcular_huecos_totales", return_value=20), \
             mock.patch.object(B, "contar_tareas_listas", return_value=2), \
             mock.patch.object(B, "detectar_cadenas_atascadas", return_value=["B"]), \
             mock.patch.object(B, "reabrir_cadenas_atascadas", return_value=["B"]), \
             mock.patch.object(B, "pedir_encargos_nuevos", return_value=[
                 {"id": "CAP-1", "titulo": "Nueva 1", "archivos": [], "depende": [], "prompt": "X"},
                 {"id": "CAP-2", "titulo": "Nueva 2", "archivos": [], "depende": [], "prompt": "Y"},
             ]), \
             mock.patch.object(B, "escribir_cola_capacidad", return_value="/tmp/cola-capacidad-20261201.json"), \
             mock.patch.object(B, "_leer_json", side_effect=lambda r, d: {} if "progreso" in r else d):

            resultado = B.paso_trabajo(origen="autocuracion", ahora=AHORA)
            self.assertEqual(resultado["creados"], 2)
            self.assertEqual(resultado["reabiertas"], 1)
            self.assertIn("creé 2 encargos porque había 20 huecos y 2 listas", resultado["linea"])

    def test_paso_trabajo_sin_huecos_no_hace_nada(self):
        """Si no hay huecos libres, el paso no hace nada."""
        with mock.patch.object(B, "calcular_huecos_totales", return_value=0), \
             mock.patch.object(B, "contar_tareas_listas", return_value=10):
            resultado = B.paso_trabajo(origen="autocuracion", ahora=AHORA)
            self.assertEqual(resultado["creados"], 0)
            self.assertEqual(resultado["reabiertas"], 0)
            self.assertIn("no hay huecos libres", resultado["linea"])

    def test_paso_trabajo_sin_tareas_listas_tampoco_crea(self):
        """Si no hay tareas listas pero sí huecos, no crea (el límite es trabajo listo)."""
        with mock.patch.object(B, "calcular_huecos_totales", return_value=10), \
             mock.patch.object(B, "contar_tareas_listas", return_value=0):
            resultado = B.paso_trabajo(origen="autocuracion", ahora=AHORA)
            self.assertEqual(resultado["creados"], 0)
            self.assertIn("no hay tareas listas", resultado["linea"])


class CorrerPlanificador(unittest.TestCase):
    """Pruebas de la llamada al planificador (motores_director con Antigravity modo plan)."""

    def test_orden_agy_modo_plan(self):
        """La orden usa `agy -p` con `--mode plan` y el modelo de plan."""
        orden = B.orden_planificador("prompt de prueba", AHORA)
        self.assertIn("agy -p", orden)
        self.assertIn("--mode plan", orden)
        self.assertIn("gemini-4-neon-medium", orden)  # MODELO_AGY_PLAN
        self.assertIn("prompt de prueba", orden)

    def test_prompt_incluye_contexto_relevante(self):
        """El prompt incluye huecos, tareas listadas, planes y peticiones."""
        prompt = B.construir_prompt_planificador(
            huecos_libres=15,
            tareas_listas=3,
            planes=["plan1.md", "plan2.md"],
            peticiones_abiertas=["petición A"],
            ahora=AHORA
        )
        self.assertIn("15 huecos libres", prompt)
        self.assertIn("3 tareas listas", prompt)
        self.assertIn("plan1.md", prompt)
        self.assertIn("petición A", prompt)
        self.assertIn("INDEPENDIENTES", prompt)  # pide tareas sin depende
        self.assertIn("archivos distintos", prompt)
        self.assertIn("máx. 8", prompt)


if __name__ == "__main__":
    unittest.main()
