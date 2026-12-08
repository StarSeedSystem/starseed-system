# -*- coding: utf-8 -*-
"""test_director_optimizador_1205 · pruebas para R10–R14 y validación EFI1205A-d2.

Nuevas reglas de diagnóstico del director optimizador:
  R10 · Consumo por tarea integrada
  R11 · Intentos tirados por causa
  R12 · Capacidad ociosa por medio
  R13 · Qué modelo acierta en qué tipo de tarea
  R14 · Tamaño encargo frente al acierto
"""

import unittest
import os
import sys

DIRECTORIO = os.path.dirname(os.path.abspath(__file__))
if DIRECTORIO not in sys.path:
    sys.path.insert(0, DIRECTORIO)

import importlib.util
_ruta_mod = os.path.join(DIRECTORIO, "optimizador_reglas.py")
_spec = importlib.util.spec_from_file_location("optimizador_reglas", _ruta_mod)
_mod = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(_mod)


class DirectorOptimizador1205Test(unittest.TestCase):
    """Pruebas por regla nueva (R10–R14) y compatibilidad con R1–R9."""

    def _m(self, **cambios):
        base = dict(_mod.METRICAS_EJEMPLO)
        base.update(cambios)
        return base

    # ── R10: Consumo por tarea integrada ──────────────────────────────────────

    def test_r10_dispara_promedio_alto_minutos_por_tarea(self):
        hallazgos = _mod.diagnosticar(
            self._m(
                consumo={
                    "por_tarea": {
                        "m1": {"intentos": 2, "minutos": 800, "tokens_input": 100000, "tokens_output": 30000},
                        "m2": {"intentos": 2, "minutos": 800, "tokens_input": 60000, "tokens_output": 15000},
                    },
                    "intentos_tirados": 2,
                    "por_causa": {"medio_caido": 1, "puerta_sin_terminar": 1, "sin_cambios": 0},
                }
            ),
            {},
            [], 1000
        )
        r10 = [h for h in hallazgos if h["id"] == "R10"]
        self.assertTrue(any(r10), "R10 debe disparar con promedio min/intento alto")
        self.assertEqual(r10[0]["gravedad"], "aviso")
        self.assertEqual(r10[0]["accion"], "recortar_contexto")

    def test_r10_no_dispara_promedio_bajo(self):
        hallazgos = _mod.diagnosticar(
            self._m(
                consumo={
                    "por_tarea": {
                        "m1": {"intentos": 5, "minutos": 100, "tokens_input": 20000, "tokens_output": 6000},
                        "m2": {"intentos": 3, "minutos": 80, "tokens_input": 15000, "tokens_output": 4500},
                    },
                    "intentos_tirados": 1,
                    "por_causa": {"medio_caido": 0, "puerta_sin_terminar": 0, "sin_cambios": 0},
                }
            ),
            {},
            [], 1000
        )
        r10 = [h for h in hallazgos if h["id"] == "R10"]
        self.assertFalse(any(r10), "R10 no debe disparar con promedio min/intento bajo")

    # ── R11: Intentos tirados por causa ───────────────────────────────────────

    def test_r11_dispara_many_intentos_tirados(self):
        hallazgos = _mod.diagnosticar(
            self._m(
                consumo={
                    "por_tarea": {"m1": {"intentos": 5, "minutos": 100, "tokens_input": 20000, "tokens_output": 6000}},
                    "intentos_tirados": 10,
                    "por_causa": {"medio_caido": 4, "puerta_sin_terminar": 3, "sin_cambios": 3},
                }
            ),
            {},
            [], 1000
        )
        r11 = [h for h in hallazgos if h["id"] == "R11"]
        self.assertTrue(any(r11), "R11 debe disparar con >= 6 intentos tirados")
        self.assertEqual(r11[0]["gravedad"], "aviso")

    def test_r11_no_dispara_poco_intentos(self):
        hallazgos = _mod.diagnosticar(
            self._m(
                consumo={
                    "por_tarea": {"m1": {"intentos": 3, "minutos": 50, "tokens_input": 10000, "tokens_output": 3000}},
                    "intentos_tirados": 2,
                    "por_causa": {"medio_caido": 1, "puerta_sin_terminar": 1, "sin_cambios": 0},
                }
            ),
            {},
            [], 1000
        )
        r11 = [h for h in hallazgos if h["id"] == "R11"]
        self.assertFalse(any(r11), "R11 no debe disparar con < 6 intentos tirados")

    # ── R12: Capacidad ociosa por medio ───────────────────────────────────────

    def test_r12_dispara_capacidad_ociosa_mac_saturada(self):
        hallazgos = _mod.diagnosticar(
            self._m(
                capacidad_ociosa={
                    "cloudroom": {"creditos_sin_usar": 500, "proponible": True},
                    "nube": {"agentes_libres": 8, "ejecutables": 4},
                    "a1": {"creditos_disponibles": 100, "usados_pct": 0},
                    "maggabox": {"espacio_libre_gb": 50, "disponible": True},
                    "mac_saturation": 0.85,
                }
            ),
            {},
            [], 1000
        )
        r12 = [h for h in hallazgos if h["id"] == "R12"]
        self.assertTrue(any(r12), "R12 debe disparar con capacidad ociosa frente a Mac saturada")
        self.assertEqual(r12[0]["gravedad"], "aviso")
        self.assertEqual(r12[0]["accion"], "redistribuir_carga")

    def test_r12_no_dispara_mac_saturada_insignificante(self):
        hallazgos = _mod.diagnosticar(
            self._m(
                capacidad_ociosa={
                    "cloudroom": {"creditos_sin_usar": 10, "proponible": True},
                    "nube": {"agentes_libres": 1, "ejecutables": 1},
                    "a1": {"creditos_disponibles": 5, "usados_pct": 0},
                    "maggabox": {"espacio_libre_gb": 2, "disponible": True},
                    "mac_saturation": 0.3,
                }
            ),
            {},
            [], 1000
        )
        r12 = [h for h in hallazgos if h["id"] == "R12"]
        self.assertFalse(any(r12), "R12 no debe disparar con Mac saturada leve")

    # ── R13: Qué modelo acierta en qué tipo de tarea ──────────────────────────

    def test_r13_dispara_mejor_modelo_alto_acierto(self):
        hallazgos = _mod.diagnosticar(
            self._m(
                aciertos_modelo={
                    "m1": {"tipo_tarea": "codigo", "acierto": 0.125, "tareas_validas": 150, "tareas_totales": 1200},
                    "m2": {"tipo_tarea": "codigo", "acierto": 0.5, "tareas_validas": 80, "tareas_totales": 160},
                    "m3": {"tipo_tarea": "documentos", "acierto": 0.65, "tareas_validas": 90, "tareas_totales": 140},
                }
            ),
            {},
            [], 1000
        )
        r13 = [h for h in hallazgos if h["id"] == "R13"]
        self.assertTrue(any(r13), "R13 debe disparar con mejor modelo acierto >= 0.4")
        self.assertEqual(r13[0]["gravedad"], "info")
        self.assertEqual(r13[0]["accion"], "enrutar_contexto")

    def test_r13_no_dispara_modelos_bajos(self):
        hallazgos = _mod.diagnosticar(
            self._m(
                aciertos_modelo={
                    "m1": {"tipo_tarea": "codigo", "acierto": 0.1, "tareas_validas": 10, "tareas_totales": 100},
                    "m2": {"tipo_tarea": "codigo", "acierto": 0.2, "tareas_validas": 20, "tareas_totales": 200},
                }
            ),
            {},
            [], 1000
        )
        r13 = [h for h in hallazgos if h["id"] == "R13"]
        self.assertFalse(any(r13), "R13 no debe disparar con modelos de acierto bajo")

    # ── R14: Tamaño encargo frente al acierto ─────────────────────────────────

    def test_r14_dispara_tamanio_alto_contexto_bajo(self):
        hallazgos = _mod.diagnosticar(
            self._m(
                tamanio_encargo={
                    "archivos": {"promedio": 15, "contexto_util_pct": 0.30},
                    "lineas": {"promedio": 250, "contexto_relevante_pct": 0.25},
                }
            ),
            {},
            [], 1000
        )
        r14 = [h for h in hallazgos if h["id"] == "R14"]
        self.assertTrue(any(r14), "R14 debe disparar con tamaño alto y contexto bajo")
        self.assertEqual(r14[0]["gravedad"], "aviso")
        self.assertEqual(r14[0]["accion"], "recortar_contexto")

    def test_r14_no_dispara_contexto_suficiente(self):
        hallazgos = _mod.diagnosticar(
            self._m(
                tamanio_encargo={
                    "archivos": {"promedio": 15, "contexto_util_pct": 0.80},
                    "lineas": {"promedio": 250, "contexto_relevante_pct": 0.85},
                }
            ),
            {},
            [], 1000
        )
        r14 = [h for h in hallazgos if h["id"] == "R14"]
        self.assertFalse(any(r14), "R14 no debe disparar con contexto suficiente")

    # ── Compatibilidad: R1–R9 aún funcionan ────────────────────────────────────

    def test_r1_sigue_disparando(self):
        hallazgos = _mod.diagnosticar(
            self._m(listas=5, trabajadores={"tope_gobernador": 3, "vivos": 2, "escribiendo": 1, "en_puerta": 0, "ociosos": 0}),
            {"maximo_por_hardware": 5},
            [], 1000
        )
        r1 = [h for h in hallazgos if h["id"] == "R1"]
        self.assertTrue(any(r1), "R1 aún debe disparar correctamente")

    def test_r2_sigue_disparando(self):
        hallazgos = _mod.diagnosticar(
            self._m(memoria={"swap_usado_mb": 1900, "swap_total_mb": 2048, "ram_libre_mb": 200}),
            {"maximo_por_hardware": 3},
            [], 1000
        )
        r2 = [h for h in hallazgos if h["id"] == "R2"]
        self.assertTrue(any(r2), "R2 aún debe disparar correctamente")

    def test_r3_sigue_disparando(self):
        hallazgos = _mod.diagnosticar(
            self._m(modelos={"m_malo": {"intentos": 8, "tasa": 0.05, "sin_cambios": 7, "colgados": 0}}),
            {},
            [], 1000
        )
        r3 = [h for h in hallazgos if h["id"] == "R3"]
        self.assertTrue(any(r3), "R3 aún debe disparar correctamente")

    def test_r4_sigue_disparando(self):
        hallazgos = _mod.diagnosticar(
            self._m(
                modelos={"m_estrella": {"intentos": 6, "tasa": 0.5, "sin_cambios": 1, "colgados": 0},
                         "m_mejor": {"intentos": 10, "tasa": 0.9, "sin_cambios": 1},
                         "m_tercer": {"intentos": 5, "tasa": 0.8, "sin_cambios": 0, "colgados": 0},
                         "m_cuarto": {"intentos": 4, "tasa": 0.7, "sin_cambios": 0, "colgados": 0}}
            ),
            {},
            [], 1000
        )
        r4 = [h for h in hallazgos if h["id"] == "R4"]
        self.assertTrue(any(r4), "R4 aún debe disparar correctamente")

    def test_r5_sigue_disparando(self):
        hallazgos = _mod.diagnosticar(self._m(sin_usar=["m3"]), {}, [], 1000)
        r5 = [h for h in hallazgos if h["id"] == "R5"]
        self.assertTrue(any(r5), "R5 aún debe disparar correctamente")

    def test_r6_sigue_disparando(self):
        hallazgos = _mod.diagnosticar(
            self._m(fases={"tsc": {"n": 10, "segundos_mediana": 120, "segundos_p90": 1000, "fallos": 1},
                       "tests": {"n": 10, "segundos_mediana": 30, "segundos_p90": 50, "fallos": 0}}),
            {},
            [], 1000
        )
        r6 = [h for h in hallazgos if h["id"] == "R6"]
        self.assertTrue(any(r6), "R6 aún debe disparar correctamente")

    def test_r7_sigue_disparando(self):
        hallazgos = _mod.diagnosticar(
            self._m(
                nube={"pausada": True, "motivo": "mantenimiento", "quien_pausa": "claude-supervisor", "contenedores_libres": 2},
                listas=6, trabajadores={"tope_gobernador": 2, "vivos": 2, "escribiendo": 0, "en_puerta": 0, "ociosos": 0},
                modelos={"m1": {"intentos": 6, "tasa": 0.1, "sin_cambios": 5, "colgados": 0}},
            ),
            {},
            [], 1000
        )
        r7 = [h for h in hallazgos if h["id"] == "R7"]
        self.assertTrue(any(r7), "R7 aún debe disparar correctamente")

    def test_r8_sigue_disparando(self):
        hallazgos = _mod.diagnosticar(
            self._m(coste={"jev_dia_usd": 0.85, "opus_semana_pct": 30, "supabase_pct_dia": 20}),
            {"tope_jev_dia_usd": 1.0},
            [], 1000
        )
        r8 = [h for h in hallazgos if h["id"] == "R8"]
        self.assertTrue(any(r8), "R8 aún debe disparar correctamente")

    def test_r9_sigue_disparando_sin_runs(self):
        hallazgos = _mod.diagnosticar(
            self._m(
                nube={"pausada": False, "quien_pausa": "", "pausada_desde": 0,
                      "contenedores_libres": 2, "agentes_por_job": 3,
                      "runs_vivos": 0, "runs_6h": [], "lanzados_hoy": 0},
            ),
            {"max_runs_nube_dia": 12},
            [], 1000
        )
        r9 = [h for h in hallazgos if h["id"] == "R9"]
        self.assertTrue(any(r9), "R9 aún debe disparar correctamente sin runs previos")


if __name__ == "__main__":
    unittest.main()
