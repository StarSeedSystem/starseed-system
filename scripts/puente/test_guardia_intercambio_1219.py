# -*- coding: utf-8 -*-
"""Pruebas puras para la guardia de memoria con intercambio y disco (SAL1219A).

Criterio nuevo (función pura, probada):
- Con intercambio > 3 GB o disco < 8 GB: no reanudar motores aunque no haya enjambre
- Matar tts-server (se relanza a demanda) y pedir dormir al BitNet
- Escribir el porqué en su registro y en el Chat Director (una vez por hora como mucho)
- Solo cuando el intercambio baje de 1.5 GB y el disco pase de 10 GB vuelven los motores
"""

import importlib.util
import os
import unittest
from unittest.mock import patch, MagicMock

_ruta = os.path.join(os.path.dirname(os.path.abspath(__file__)), "guardia-memoria.py")
_spec = importlib.util.spec_from_file_location("guardia_memoria", _ruta)
G = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(G)


class TestLeerIntercambio(unittest.TestCase):
    """Pruebas para leer intercambio usado en GB (sysctl vm.swapusage)."""

    def test_intercambio_lee_bytes_usados_y_totales(self):
        # Formato real: "total = 7168.00M  used = 3072.00M  free = 4096.00M"
        with patch("subprocess.run") as mock_run:
            mock_run.return_value = MagicMock(
                stdout="total = 7168.00M  used = 3072.00M  free = 4096.00M\n", returncode=0
            )
            # La función debe devolver GB usados (3072 MB = 3 GB)
            resultado = G.leer_intercambio_gb()
            self.assertAlmostEqual(resultado, 3.0, places=1)

    def test_intercambio_falla_devuelve_cero(self):
        with patch("subprocess.run", side_effect=Exception("fallo")):
            resultado = G.leer_intercambio_gb()
            self.assertEqual(resultado, 0.0)


class TestLeerDiscoLibre(unittest.TestCase):
    """Pruebas para leer disco libre en GB (shutil.disk_usage)."""

    def test_disco_libre_gb(self):
        with patch("shutil.disk_usage") as mock_du:
            # 10 GB libres
            mock_du.return_value = (100 * 1024**3, 90 * 1024**3, 10 * 1024**3)
            resultado = G.leer_disco_libre_gb()
            self.assertAlmostEqual(resultado, 10.0, places=1)

    def test_disco_falla_devuelve_cero(self):
        with patch("shutil.disk_usage", side_effect=Exception("fallo")):
            resultado = G.leer_disco_libre_gb()
            self.assertEqual(resultado, 0.0)


class TestCriterioIntercambioDisco(unittest.TestCase):
    """Pruebas para el criterio puro: ¿no reanudar por intercambio/disco?"""

    def test_intercambio_alto_no_reanuda(self):
        # Intercambio > 3 GB, disco OK -> no reanuda
        self.assertTrue(G.no_reanudar_por_recursos(3.5, 15.0))

    def test_disco_bajo_no_reanuda(self):
        # Disco < 8 GB, intercambio OK -> no reanuda
        self.assertTrue(G.no_reanudar_por_recursos(1.0, 7.0))

    def test_ambos_criticos_no_reanuda(self):
        self.assertTrue(G.no_reanudar_por_recursos(4.0, 5.0))

    def test_intercambio_bajo_y_disco_alto_reanuda(self):
        # Intercambio < 1.5 GB Y disco > 10 GB -> SÍ reanuda
        self.assertFalse(G.no_reanudar_por_recursos(1.0, 12.0))

    def test_umbrales_exactos_no_reanudar(self):
        # no_reanudar_por_recursos solo devuelve True en zona explícita "no reanudar"
        # 3 GB intercambio = False (no > 3)
        self.assertFalse(G.no_reanudar_por_recursos(3.0, 15.0))
        # 3.1 GB intercambio = True (> 3)
        self.assertTrue(G.no_reanudar_por_recursos(3.1, 15.0))
        # 1.5 GB intercambio = False (zona de histeresis: no > 3, no < 8)
        self.assertFalse(G.no_reanudar_por_recursos(1.5, 15.0))
        # 1.4 GB intercambio = False (zona de histeresis)
        self.assertFalse(G.no_reanudar_por_recursos(1.4, 15.0))
        # 8 GB disco = False (no < 8)
        self.assertFalse(G.no_reanudar_por_recursos(1.0, 8.0))
        # 7.9 GB disco = True (< 8)
        self.assertTrue(G.no_reanudar_por_recursos(1.0, 7.9))
        # 10 GB disco = False (zona de histeresis)
        self.assertFalse(G.no_reanudar_por_recursos(1.0, 10.0))
        # 10.1 GB disco = False (zona de histeresis)
        self.assertFalse(G.no_reanudar_por_recursos(1.0, 10.1))

    def test_umbrales_exactos_puede_reanudar(self):
        # puede_reanudar_por_recursos solo devuelve True en zona explícita "reanudar"
        # 1.5 GB intercambio, 15 GB disco = False (no < 1.5)
        self.assertFalse(G.puede_reanudar_por_recursos(1.5, 15.0))
        # 1.4 GB intercambio, 15 GB disco = True (< 1.5 y > 10)
        self.assertTrue(G.puede_reanudar_por_recursos(1.4, 15.0))
        # 1.0 GB intercambio, 10 GB disco = False (no > 10)
        self.assertFalse(G.puede_reanudar_por_recursos(1.0, 10.0))
        # 1.0 GB intercambio, 10.1 GB disco = True (< 1.5 y > 10)
        self.assertTrue(G.puede_reanudar_por_recursos(1.0, 10.1))


class TestAccionConIntercambioDisco(unittest.TestCase):
    """Pruebas para la decisión de acción con el nuevo criterio."""

    def test_sin_enjambre_intercambio_alto_reevaluar_matar_tts(self):
        # Sin enjambre, intercambio alto -> reevaluar (matar tts, dormir bitnet)
        acciones = G.decidir(
            orquestador_vivo=False,
            libre_mb=3000,
            congelados={"tts-server", "llama-server"},
            motores=["tts-server", "llama-server"],
            intercambio_gb=4.0,
            disco_libre_gb=20.0,
        )
        # tts-server -> matar, llama-server -> reevaluar (pedir dormir)
        self.assertIn(("tts-server", "matar"), acciones)
        self.assertIn(("llama-server", "reevaluar"), acciones)

    def test_sin_enjambre_disco_bajo_reevaluar_matar_tts(self):
        acciones = G.decidir(
            orquestador_vivo=False,
            libre_mb=3000,
            congelados={"tts-server", "llama-server"},
            motores=["tts-server", "llama-server"],
            intercambio_gb=1.0,
            disco_libre_gb=5.0,
        )
        self.assertIn(("tts-server", "matar"), acciones)
        self.assertIn(("llama-server", "reevaluar"), acciones)

    def test_sin_enjambre_recursos_ok_descongela(self):
        # Intercambio < 1.5 GB Y disco > 10 GB -> descongela
        acciones = G.decidir(
            orquestador_vivo=False,
            libre_mb=3000,
            congelados={"tts-server", "llama-server"},
            motores=["tts-server", "llama-server"],
            intercambio_gb=1.0,
            disco_libre_gb=15.0,
        )
        self.assertIn(("tts-server", "descongelar"), acciones)
        self.assertIn(("llama-server", "descongelar"), acciones)

    def test_con_enjambre_recursos_criticos_congela(self):
        # Con enjambre vivo, recursos críticos -> congela sueltos
        acciones = G.decidir(
            orquestador_vivo=True,
            libre_mb=1000,
            congelados=set(),
            motores=["tts-server", "llama-server"],
            intercambio_gb=4.0,
            disco_libre_gb=5.0,
        )
        self.assertIn(("tts-server", "congelar"), acciones)
        self.assertIn(("llama-server", "congelar"), acciones)


class TestRegistroAvisos(unittest.TestCase):
    """Pruebas para el registro de avisos (máximo uno por hora)."""

    def test_aviso_una_vez_por_hora(self):
        # Simular que ya se avisó hace 30 min -> no avisa
        with patch("time.time", return_value=100000):
            G._ultimo_aviso_recursos = 100000 - 30 * 60  # 30 min atrás
            self.assertFalse(G.debe_avisar_recursos())

        # Simular que se avisó hace 61 min -> avisa
        with patch("time.time", return_value=100000):
            G._ultimo_aviso_recursos = 100000 - 61 * 60  # 61 min atrás
            self.assertTrue(G.debe_avisar_recursos())

    def test_primera_vez_siempre_avisa(self):
        G._ultimo_aviso_recursos = None
        self.assertTrue(G.debe_avisar_recursos())


if __name__ == "__main__":
    unittest.main()
