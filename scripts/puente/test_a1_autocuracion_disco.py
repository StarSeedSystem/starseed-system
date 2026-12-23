# -*- coding: utf-8 -*-
"""POT1223L · Pruebas de la comprobación de disco del A1 en la autocuración."""
import os
import sys
import unittest

DIR = os.path.dirname(os.path.abspath(__file__))
if DIR not in sys.path:
    sys.path.insert(0, DIR)

import a1_disco as D  # noqa: E402


class DiscoPuro(unittest.TestCase):
    """Pruebas de la lógica pura de comprobación de disco."""

    def test_disco_suficiente_no_bloquea(self):
        """Con disco >= 6 GB, no hay bloqueo ni espera."""
        accion, motivo = D.decidir_disco({"disco_libre_gb": 10.0}, 0)
        self.assertEqual(accion, "nada")
        self.assertIn("disco suficiente", motivo)

    def test_disco_bajo_bloquea_arranques(self):
        """Con disco < 6 GB, se bloquea el envío de trabajo nuevo."""
        accion, motivo = D.decidir_disco({"disco_libre_gb": 4.0}, 0)
        self.assertEqual(accion, "bloquear")
        self.assertIn("disco bajo", motivo.lower())

    def test_disco_critico_marca_esperar(self):
        """Con disco muy bajo (< 2 GB), se espera y no se intenta limpiar en bucle."""
        accion, motivo = D.decidir_disco({"disco_libre_gb": 1.0}, 0)
        self.assertEqual(accion, "esperar")
        self.assertIn("disco crítico", motivo.lower())

    def test_disco_vuelve_a_suficiente_quita_bloqueo(self):
        """Cuando el disco vuelve a >= 6 GB, se quita el bloqueo y se manda trabajo ya."""
        # Estado previo: disco bajo con bloqueo activo
        estado = {"disco_bloqueo_hasta": 9999999999.0, "ultimo_disco_gb": 4.0}
        accion, motivo = D.decidir_disco({"disco_libre_gb": 8.0}, estado)
        self.assertEqual(accion, "desbloquear")
        self.assertIn("disco recuperado", motivo.lower())

    def test_no_se_consulta_si_ssh_fallo(self):
        """Si no hay SSH, no se consulta el disco (evita colgar la pasada)."""
        accion, motivo = D.decidir_disco(None, 0)  # None = sin respuesta SSH
        self.assertEqual(accion, "nada")
        self.assertIn("sin ssh", motivo.lower())

    def test_intervalo_maximo_30_min(self):
        """La comprobación de disco se hace como mucho cada 30 minutos."""
        estado = {"ultima_comprobacion_disco": 1_800_000_000.0}
        # Han pasado 20 min -> no toca
        accion, _ = D.decidir_disco({"disco_libre_gb": 4.0}, estado, ahora=1_800_001_200.0)
        self.assertEqual(accion, "nada")
        # Han pasado 35 min -> sí toca
        accion, _ = D.decidir_disco({"disco_libre_gb": 4.0}, estado, ahora=1_800_002_100.0)
        self.assertIn(accion, ("bloquear", "esperar"))


class DiscoIntegracion(unittest.TestCase):
    """Pruebas de integración con la pasada de autocuración."""

    def test_pasada_incluye_disco_cuando_ssh_ok(self):
        """La pasada incluye resultado de disco cuando SSH responde."""
        from unittest.mock import MagicMock, patch
        
        with patch("a1_autocuracion.sondear") as mock_sondear, \
             patch("a1_autocuracion.instancia_oci") as mock_oci, \
             patch("a1_autocuracion._avisar"), \
             patch("oracle_nodo._ip", return_value="1.2.3.4"), \
             patch("a1_disco.sondear_disco") as mock_disco:
            
            mock_sondear.return_value = {"ssh": True, "caidos": []}
            mock_oci.return_value = (None, None)
            mock_disco.return_value = {"disco_libre_gb": 8.0}
            
            import a1_autocuracion as A
            resultado = A.pasada(forzar=True, ahora=1_800_000_000.0)
            
            # La pasada debería incluir info de disco
            self.assertIn("disco", resultado)
            self.assertEqual(resultado["disco"]["disco_libre_gb"], 8.0)

    def test_fallo_disco_no_rompe_reparacion(self):
        """Un fallo al consultar el disco no rompe la reparación normal."""
        from unittest.mock import MagicMock, patch
        
        with patch("a1_autocuracion.sondear") as mock_sondear, \
             patch("a1_autocuracion.instancia_oci") as mock_oci, \
             patch("a1_autocuracion._avisar"), \
             patch("a1_disco.sondear_disco", side_effect=Exception("timeout")):
            
            mock_sondear.return_value = {"ssh": True, "caidos": []}
            mock_oci.return_value = (None, None)
            
            import a1_autocuracion as A
            resultado = A.pasada(forzar=True, ahora=1_800_000_000.0)
            
            # La pasada debe completarse aunque falle el disco
            self.assertIn("hecho", resultado)
            self.assertNotEqual(resultado["hecho"], "fallo")


if __name__ == "__main__":
    unittest.main()
