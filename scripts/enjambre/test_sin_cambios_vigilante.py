# -*- coding: utf-8 -*-
"""Test para reproducir el problema 'ningún modelo tocó archivos'.

El problema: un modelo mantiene el log creciendo (pensando, analizando) durante
15 minutos (ORIENTACION_S) sin escribir ningún archivo. El vigilante no lo corta
porque `log_creciendo=True` da el tope largo.

Este test verifica que el vigilante debe cortar a un modelo que no escribe
archivos aunque el log crezca, tras un tiempo razonable.
"""
import importlib.util
import os
import sys
import tempfile
import time
import unittest
from unittest import mock

RUTA_MEDIOS = os.path.join(os.path.dirname(os.path.abspath(__file__)), "medios.py")
ESPEC_MEDIOS = importlib.util.spec_from_file_location("medios", RUTA_MEDIOS)
assert ESPEC_MEDIOS is not None
medios = importlib.util.module_from_spec(ESPEC_MEDIOS)
sys.modules["medios"] = medios
assert ESPEC_MEDIOS.loader is not None
ESPEC_MEDIOS.loader.exec_module(medios)

RUTA_ENJAMBRE = os.path.join(os.path.dirname(os.path.abspath(__file__)), "starseed-enjambre.py")
ESPEC_ENJAMBRE = importlib.util.spec_from_file_location("enjambre", RUTA_ENJAMBRE)
assert ESPEC_ENJAMBRE is not None
enjambre = importlib.util.module_from_spec(ESPEC_ENJAMBRE)
sys.modules["enjambre"] = enjambre
assert ESPEC_ENJAMBRE.loader is not None
ESPEC_ENJAMBRE.loader.exec_module(enjambre)


class TopeDeSilencioTest(unittest.TestCase):
    """Tests para la función tope_de_silencio en medios.py"""

    def test_modelo_que_no_escribe_nunca_debe_tener_tope_corto(self):
        """Un modelo que NUNCA ha escrito (bytes_trabajo=0) debe tener tope corto
        aunque el log crezca. El tope largo (900s) solo es para orientación inicial,
        no para pensamiento infinito sin escribir."""
        # bytes_trabajo=0 significa que nunca ha tocado el worktree
        # log_creciendo=True significa que el log sigue creciendo (el modelo "piensa")
        # Con la implementación actual, esto devuelve ORIENTACION_S (900s) = PROBLEMA
        tope = medios.tope_de_silencio(bytes_trabajo=0, log_creciendo=True)
        # El fix debería hacer que devuelva un valor menor, p.ej. COLGADO_S (300s)
        # o un valor intermedio como 600s (10 min) para orientación inicial
        self.assertLessEqual(tope, 600, "Un modelo que nunca escribe no debería tener 15 min de gracia")

    def test_modelo_que_ya_escribio_puede_tener_tope_largo_si_log_crece(self):
        """Un modelo que YA escribió algo (bytes_trabajo > 0) puede tener tope largo
        si el log crece, porque está verificando/pensando el siguiente archivo."""
        tope = medios.tope_de_silencio(bytes_trabajo=1000, log_creciendo=True)
        self.assertEqual(tope, enjambre.ORIENTACION_S)

    def test_modelo_sin_log_creciendo_tiene_tope_corto(self):
        """Si el log no crece, tope corto siempre (colgado real)."""
        tope = medios.tope_de_silencio(bytes_trabajo=0, log_creciendo=False)
        self.assertEqual(tope, enjambre.COLGADO_S)
        tope = medios.tope_de_silencio(bytes_trabajo=1000, log_creciendo=False)
        self.assertEqual(tope, enjambre.COLGADO_S)


# Tests de integración comentados - requieren mocking más complejo del vigilante
# class VigilanteSinEscrituraTest(unittest.TestCase):
#     pass

# class EscrituraSinCambiosTest(unittest.TestCase):
#     pass


if __name__ == "__main__":
    unittest.main()
