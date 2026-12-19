#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Pruebas puras del arranque escalonado (SAL1219D)."""
import os
import sys
import time
import unittest
from unittest.mock import patch, MagicMock
import importlib.util

ruta_lanzador = os.path.join(os.path.dirname(os.path.abspath(__file__)), "lanzador-tcc.py")
spec = importlib.util.spec_from_file_location("lanzador_tcc", ruta_lanzador)
assert spec is not None
lanzador_tcc = importlib.util.module_from_spec(spec)
assert spec.loader is not None
spec.loader.exec_module(lanzador_tcc)

calcular_retraso_estable = lanzador_tcc.calcular_retraso_estable
obtener_tiempo_arranque_sistema = lanzador_tcc.obtener_tiempo_arranque_sistema
sistema_recien_arrancado = lanzador_tcc.sistema_recien_arrancado
esperar_carga_baja = lanzador_tcc.esperar_carga_baja
STARSEED_SALTAR_ARRANQUE_ESCALONADO = lanzador_tcc.STARSEED_SALTAR_ARRANQUE_ESCALONADO
arranque_escalonado_activado = lanzador_tcc.arranque_escalonado_activado


class TestCalcularRetrasoEstable(unittest.TestCase):
    """Pruebas del retardo estable por nombre de servicio (crc32 → 0-240 s)."""

    def test_mismo_nombre_siempre_mismo_retraso(self):
        nombre = "com.starseed.vigilante"
        r1 = calcular_retraso_estable(nombre)
        r2 = calcular_retraso_estable(nombre)
        self.assertEqual(r1, r2)

    def test_nombres_diferentes_producen_retrasos_diferentes(self):
        retrasos = {calcular_retraso_estable(f"com.starseed.servicio{i}") for i in range(100)}
        self.assertGreater(len(retrasos), 50)

    def test_retraso_en_rango_0_240(self):
        for i in range(100):
            r = calcular_retraso_estable(f"servicio{i}")
            self.assertGreaterEqual(r, 0)
            self.assertLessEqual(r, 240)


class TestObtenerTiempoArranqueSistema(unittest.TestCase):
    """Pruebas de lectura del tiempo de arranque del kernel (sysctl kern.boottime)."""

    @patch("subprocess.run")
    def test_parsea_salida_sysctl_correctamente(self, mock_run):
        mock_run.return_value = MagicMock(
            stdout="kern.boottime: { sec = 1703000000, usec = 123456 } Tue Dec 19 04:22:00 2026\n",
            returncode=0,
        )
        boot_time = obtener_tiempo_arranque_sistema()
        self.assertEqual(boot_time, 1703000000)

    @patch("subprocess.run")
    def test_falla_gracefully_si_sysctl_falla(self, mock_run):
        mock_run.side_effect = FileNotFoundError()
        boot_time = obtener_tiempo_arranque_sistema()
        self.assertIsNone(boot_time)


class TestSistemaRecienArrancado(unittest.TestCase):
    """Pruebas de la comprobación de si el sistema lleva < 10 min encendido."""

    @patch.object(lanzador_tcc, "obtener_tiempo_arranque_sistema")
    @patch("time.time")
    def test_true_si_menos_de_10_min(self, mock_time, mock_boot):
        mock_boot.return_value = 1703000000
        mock_time.return_value = 1703000000 + 300  # 5 min
        self.assertTrue(sistema_recien_arrancado())

    @patch.object(lanzador_tcc, "obtener_tiempo_arranque_sistema")
    @patch("time.time")
    def test_false_si_mas_de_10_min(self, mock_time, mock_boot):
        mock_boot.return_value = 1703000000
        mock_time.return_value = 1703000000 + 700  # 11 min 40 s
        self.assertFalse(sistema_recien_arrancado())

    @patch.object(lanzador_tcc, "obtener_tiempo_arranque_sistema")
    def test_false_si_no_se_puede_leer_boottime(self, mock_boot):
        mock_boot.return_value = None
        self.assertFalse(sistema_recien_arrancado())


class TestEsperarCargaBaja(unittest.TestCase):
    """Pruebas de espera a que la carga de 1 min baje de 8 (máx 6 min)."""

    @patch("os.getloadavg")
    @patch("time.sleep")
    @patch("time.time")
    def test_espera_hasta_que_carga_baja_de_8(self, mock_time, mock_sleep, mock_load):
        mock_time.side_effect = [1000, 1000, 1030, 1030, 1060, 1060]
        mock_load.side_effect = [(12.0, 10.0, 8.0), (12.0, 10.0, 8.0), (7.5, 8.0, 7.0)]
        esperar_carga_baja(umbral=8, timeout_seg=360)
        self.assertEqual(mock_load.call_count, 3)

    @patch("os.getloadavg")
    @patch("time.sleep")
    @patch("time.time")
    def test_timeout_despuues_de_6_min(self, mock_time, mock_sleep, mock_load):
        mock_time.side_effect = [1000] + [1000 + i * 30 for i in range(13)] + [1000 + 390]
        mock_load.return_value = (12.0, 10.0, 8.0)
        with self.assertRaises(TimeoutError):
            esperar_carga_baja(umbral=8, timeout_seg=360)

    @patch("os.getloadavg")
    @patch("time.time")
    def test_no_espera_si_ya_esta_baja(self, mock_time, mock_load):
        mock_time.return_value = 1000
        mock_load.return_value = (5.0, 4.0, 3.0)
        esperar_carga_baja(umbral=8, timeout_seg=360)
        self.assertEqual(mock_load.call_count, 1)


class TestVariableEntornoDesactiva(unittest.TestCase):
    """Prueba de la variable de entorno para desactivar el arranque escalonado."""

    @patch.dict(os.environ, {STARSEED_SALTAR_ARRANQUE_ESCALONADO: "1"})
    def test_variable_activa_desactiva_logica(self):
        self.assertFalse(arranque_escalonado_activado())

    @patch.dict(os.environ, {}, clear=True)
    def test_sin_variable_esta_activado(self):
        self.assertTrue(arranque_escalonado_activado())


if __name__ == "__main__":
    unittest.main()
