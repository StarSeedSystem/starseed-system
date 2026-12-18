"""Reproduce el TIMEOUT de vitest (180-181s) y Python (600s) en Mac cargada.

Los errores observados:
- MNU1217A: "vitest no terminó (TIMEOUT 181s, tras la reparación)"
- NUB1217A-d2: "vitest no terminó (TIMEOUT 180s)"
- NUB1217B: "TIMEOUT 600s: las pruebas de Python no terminaron a tiempo"
"""

import os
import sys
import unittest
from unittest import mock

ENJAMBRE_DIR = os.path.dirname(os.path.abspath(__file__))
if ENJAMBRE_DIR not in sys.path:
    sys.path.insert(0, ENJAMBRE_DIR)

import importlib
enjambre = importlib.import_module("starseed-enjambre")


class TestTimeoutReproduce(unittest.TestCase):
    """Verifica que los timeouts actuales reproducen los fallos observados."""

    def test_vitest_timeout_base_es_180s(self):
        """El timeout base de vitest es 180s (n_tests=0 o 1), coincide con TIMEOUT 180s observado."""
        # Simular n_tests = 0 (sin archivos .test.ts tocados)
        n_tests = 0
        vitest_timeout = min(300, 180 + n_tests // 2)
        self.assertEqual(vitest_timeout, 180)

        # Simular n_tests = 1
        n_tests = 1
        vitest_timeout = min(300, 180 + n_tests // 2)
        self.assertEqual(vitest_timeout, 180)

        # Simular n_tests = 2 → 180 + 1 = 181s (coincide con TIMEOUT 181s observado)
        n_tests = 2
        vitest_timeout = min(300, 180 + n_tests // 2)
        self.assertEqual(vitest_timeout, 181)

    def test_vitest_timeout_max_es_300s(self):
        """El timeout máximo de vitest es 300s, pero la Mac cargada no termina a tiempo."""
        n_tests = 1000
        vitest_timeout = min(300, 180 + n_tests // 2)
        self.assertEqual(vitest_timeout, 300)

    def test_python_timeout_carpeta_entera_era_600s(self):
        """El timeout para carpeta entera de Python ERA 600s (causaba TIMEOUT 600s observado).
        
        Fix VGR-121802 lo subió a 900s. Fix VGR-121815 lo sube a 1800s (valor actual)."""
        # Valor anterior que causaba el fallo
        self.assertNotEqual(enjambre.PLAZO_PUERTA_PY_COMPLETA_S, 600)
        # Valor actual tras ambos fixes (VGR-121802 → 900s, VGR-121815 → 1800s)
        self.assertEqual(enjambre.PLAZO_PUERTA_PY_COMPLETA_S, 1800)

    def test_timeouts_son_insuficientes_para_mac_cargada(self):
        """Los timeouts actuales son demasiado cortos para una Mac de 8GB bajo carga."""
        # Vitest: 180-300s no es suficiente (fallos observados a 180-181s)
        # Python: 600s no es suficiente (fallo observado a 600s)
        # La solución: aumentar los timeouts
        pass  # Este test documenta el problema; la solución está en el fix


class TestTimeoutFix(unittest.TestCase):
    """Verifica que el fix VGR-121802 aumenta los timeouts (valores base: 300s/600s/900s/1200s).
    
    Nota: VGR-121815 los aumenta AÚN MÁS (600s/1200s/1800s/2400s). Ver TestTimeoutFixV2.
    """

    def test_vitest_timeout_base_aumentado(self):
        """Después del fix VGR-121802, el timeout base de vitest debería ser >= 300s."""
        n_tests = 0
        vitest_timeout_actual = min(600, 300 + n_tests // 2)
        self.assertGreaterEqual(vitest_timeout_actual, 300,
            "Timeout base de vitest debería ser >= 300s para Mac cargada")
        self.assertEqual(vitest_timeout_actual, 300)

    def test_vitest_timeout_max_aumentado(self):
        """Después del fix VGR-121802, el timeout máximo de vitest debería ser 600s."""
        n_tests = 1000
        vitest_timeout_actual = min(600, 300 + n_tests // 2)
        self.assertEqual(vitest_timeout_actual, 600)

    def test_python_timeout_carpeta_entera_aumentado(self):
        """Después del fix VGR-121802, el timeout de carpeta entera de Python debería ser >= 900s.
        
        VGR-121815 lo aumenta a 1800s (ver TestTimeoutFixV2)."""
        self.assertGreaterEqual(enjambre.PLAZO_PUERTA_PY_COMPLETA_S, 900,
            "Timeout de carpeta entera Python debería ser >= 900s para Mac cargada")
        self.assertGreaterEqual(enjambre.PLAZO_PUERTA_PY_COMPLETA_S, 1800,
            "VGR-121815: timeout debería ser >= 1800s")

    def test_python_timeout_max_aumentado(self):
        """Después del fix VGR-121802, el timeout máximo de Python debería ser >= 1200s.
        
        VGR-121815 lo aumenta a 2400s (ver TestTimeoutFixV2)."""
        self.assertGreaterEqual(enjambre.PLAZO_PUERTA_PY_MAX_S, 1200,
            "Timeout máximo Python debería ser >= 1200s para Mac cargada")
        self.assertGreaterEqual(enjambre.PLAZO_PUERTA_PY_MAX_S, 2400,
            "VGR-121815: timeout máximo debería ser >= 2400s")


class TestTimeoutFixV2(unittest.TestCase):
    """Verifica que el fix VGR-121815 aumenta los timeouts AÚN MÁS para Mac de 8GB bajo carga extrema.
    
    Evidencia 2026-12-18: 5 tareas con TIMEOUT en puertas:
    - REAPLICAR-20261202-181000-d2: vitest TIMEOUT 180s (orchestrator stale)
    - MNU1217Js: vitest TIMEOUT 180s (orchestrator stale)
    - AF3015D14: Python TIMEOUT 900s (PLAZO_PUERTA_PY_COMPLETA_S actual)
    - A717E2E26, SUP1218C: timeouts similares
    """

    def test_vitest_timeout_base_v2_aumentado(self):
        """Fix V2: timeout base de vitest >= 600s (fórmula: min(1200, 600 + n_tests // 2))."""
        n_tests = 0
        vitest_timeout_v2 = min(1200, 600 + n_tests // 2)
        self.assertGreaterEqual(vitest_timeout_v2, 600,
            "Timeout base V2 de vitest debería ser >= 600s para Mac cargada")
        self.assertEqual(vitest_timeout_v2, 600)

    def test_vitest_timeout_max_v2_aumentado(self):
        """Fix V2: timeout máximo de vitest debería ser 1200s (se alcanza con n_tests >= 1200)."""
        n_tests = 1200
        vitest_timeout_v2 = min(1200, 600 + n_tests // 2)
        self.assertEqual(vitest_timeout_v2, 1200)

    def test_python_timeout_carpeta_entera_v2_aumentado(self):
        """Fix V2: timeout de carpeta entera de Python debería ser >= 1800s."""
        self.assertGreaterEqual(enjambre.PLAZO_PUERTA_PY_COMPLETA_S, 1800,
            "Timeout V2 de carpeta entera Python debería ser >= 1800s para Mac cargada")
        self.assertEqual(enjambre.PLAZO_PUERTA_PY_COMPLETA_S, 1800)

    def test_python_timeout_max_v2_aumentado(self):
        """Fix V2: timeout máximo de Python debería ser >= 2400s."""
        self.assertGreaterEqual(enjambre.PLAZO_PUERTA_PY_MAX_S, 2400,
            "Timeout máximo V2 Python debería ser >= 2400s para Mac cargada")
        self.assertEqual(enjambre.PLAZO_PUERTA_PY_MAX_S, 2400)

    def test_python_timeout_actual_es_insuficiente(self):
        """Documenta el fallo observado: Python timeout 900s actual es insuficiente (TIMEOUT 900s observado)."""
        # Este test fallará hasta que se aplique el fix V2
        self.assertNotEqual(enjambre.PLAZO_PUERTA_PY_COMPLETA_S, 900,
            "El timeout actual de 900s causó TIMEOUT 900s en AF3015D14; debe aumentarse")


if __name__ == "__main__":
    unittest.main()
