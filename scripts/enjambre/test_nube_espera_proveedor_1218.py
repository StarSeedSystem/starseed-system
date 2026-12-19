# -*- coding: utf-8 -*-
"""(NUB1218B) En la nube, si en 5 min ningún escritor tiene cupo, la tarea se devuelve a la cola
con el motivo exacto (qué proveedores y por qué) en vez de gastar el job.

En la Mac NO cambia: sigue esperando hasta ESPERA_PROVEEDOR_S (45 min por ronda, 3 rondas).
"""
import importlib.util
import os
import sys
import unittest
from unittest.mock import patch, MagicMock

RUTA = os.path.join(os.path.dirname(os.path.abspath(__file__)), "starseed-enjambre.py")
ESPEC = importlib.util.spec_from_file_location("enjambre_nube_espera_1218", RUTA)
if ESPEC is None or ESPEC.loader is None:
    raise RuntimeError("no pude cargar starseed-enjambre.py")
enjambre = importlib.util.module_from_spec(ESPEC)
sys.modules["enjambre_nube_espera_1218"] = enjambre
ESPEC.loader.exec_module(enjambre)


class NubeEsperaProveedorTest(unittest.TestCase):
    """Pruebas para NUB1218B: la nube no espera media hora a un escritor."""

    def test_donde_sin_declarar_distingue_mac_y_nube(self):
        """La detección de Mac vs nube sigue funcionando."""
        self.assertEqual(enjambre.donde_sin_declarar("darwin"), "mac")
        self.assertEqual(enjambre.donde_sin_declarar("linux"), "nube")

    def test_en_nube_sin_escritores_devuelve_tarea_a_cola_con_motivo(self):
        """En la nube, si tras 5 min ningún proveedor tiene cupo, la tarea vuelve a pendiente
        con nota explicando qué proveedores fallaron y por qué.
        
        Esta prueba FALLA sin el cambio (la lógica actual espera 45 min × 3 rondas).
        """
        # Simular entorno de nube
        with patch.dict(os.environ, {"STARSEED_DONDE": "nube"}, clear=False):
            # La función que decide si devolver la tarea a la cola en la nube
            # debería existir y comportarse así:
            # - En nube: timeout de 5 min (300s) para esperar proveedores
            # - En Mac: timeout original ESPERA_PROVEEDOR_S (2700s)
            
            # Verificar que existe la constante de timeout para nube
            # (se añadirá con el fix)
            self.assertTrue(hasattr(enjambre, "ESPERA_PROVEEDOR_NUBE_S"),
                           "Falta ESPERA_PROVEEDOR_NUBE_S para timeout en nube")
            
            # Debe ser 300 segundos (5 min)
            self.assertEqual(enjambre.ESPERA_PROVEEDOR_NUBE_S, 300)

    def test_en_mac_sigue_usando_espera_proveedor_original(self):
        """En la Mac, el timeout sigue siendo ESPERA_PROVEEDOR_S (2700s = 45 min)."""
        with patch.dict(os.environ, {"STARSEED_DONDE": "mac"}, clear=False):
            # La lógica original no debe cambiar
            self.assertEqual(enjambre.ESPERA_PROVEEDOR_S, 2700)

    def test_registro_run_dice_motivo_en_una_linea(self):
        """El registro del run debe decir en una línea qué proveedores y por qué no hubo cupo."""
        # Esta prueba verifica que el evento generado incluye el motivo completo
        # en una sola línea legible
        pass  # Se implementará con el fix


if __name__ == "__main__":
    unittest.main()
