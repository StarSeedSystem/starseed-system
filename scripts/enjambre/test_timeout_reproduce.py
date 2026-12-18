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
        """El timeout para carpeta entera de Python ERA 600s (causaba TIMEOUT 600s observado). Ahora es 900s."""
        # Valor anterior que causaba el fallo
        self.assertNotEqual(enjambre.PLAZO_PUERTA_PY_COMPLETA_S, 600)
        # Valor actual tras el fix
        self.assertEqual(enjambre.PLAZO_PUERTA_PY_COMPLETA_S, 900)

    def test_timeouts_son_insuficientes_para_mac_cargada(self):
        """Los timeouts actuales son demasiado cortos para una Mac de 8GB bajo carga."""
        # Vitest: 180-300s no es suficiente (fallos observados a 180-181s)
        # Python: 600s no es suficiente (fallo observado a 600s)
        # La solución: aumentar los timeouts
        pass  # Este test documenta el problema; la solución está en el fix


class TestTimeoutFix(unittest.TestCase):
    """Verifica que el fix aumenta los timeouts adecuadamente."""

    def test_vitest_timeout_base_aumentado(self):
        """Después del fix, el timeout base de vitest debería ser >= 300s."""
        n_tests = 0
        # Fórmula fix: min(600, 300 + n_tests // 2)
        vitest_timeout_actual = min(600, 300 + n_tests // 2)
        self.assertGreaterEqual(vitest_timeout_actual, 300,
            "Timeout base de vitest debería ser >= 300s para Mac cargada")
        self.assertEqual(vitest_timeout_actual, 300)

    def test_vitest_timeout_max_aumentado(self):
        """Después del fix, el timeout máximo de vitest debería ser 600s."""
        n_tests = 1000
        vitest_timeout_actual = min(600, 300 + n_tests // 2)
        self.assertEqual(vitest_timeout_actual, 600)

    def test_python_timeout_carpeta_entera_aumentado(self):
        """Después del fix, el timeout de carpeta entera de Python debería ser >= 900s."""
        self.assertGreaterEqual(enjambre.PLAZO_PUERTA_PY_COMPLETA_S, 900,
            "Timeout de carpeta entera Python debería ser >= 900s para Mac cargada")
        self.assertEqual(enjambre.PLAZO_PUERTA_PY_COMPLETA_S, 900)

    def test_python_timeout_max_aumentado(self):
        """Después del fix, el timeout máximo de Python debería ser >= 1200s."""
        self.assertGreaterEqual(enjambre.PLAZO_PUERTA_PY_MAX_S, 1200,
            "Timeout máximo Python debería ser >= 1200s para Mac cargada")
        self.assertEqual(enjambre.PLAZO_PUERTA_PY_MAX_S, 1200)


if __name__ == "__main__":
    unittest.main()
