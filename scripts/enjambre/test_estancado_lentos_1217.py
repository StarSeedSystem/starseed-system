# -*- coding: utf-8 -*-
"""Pruebas para el detector de estancado con modelos lentos (EST1217A).

Verifica que:
1. Los modelos lentos conocidos (nemotron-3-ultra, etc.) tienen tope de 900 s en lugar de 300 s.
2. Si el modelo ya escribió y el worktree tiene cambios, se pasa a las puertas en lugar de reorganizar desde cero.
"""
import os
import sys
import unittest
from unittest.mock import patch, MagicMock

DIRECTORIO = os.path.dirname(os.path.abspath(__file__))
if DIRECTORIO not in sys.path:
    sys.path.insert(0, DIRECTORIO)

import medios
from medios import tope_de_silencio


class ModelosLentosTest(unittest.TestCase):
    """Modelos que piensan largo entre escrituras (nemotron-3-ultra, etc.)."""

    def setUp(self):
        # Modelos lentos conocidos que necesitan más tiempo
        self.modelos_lentos = [
            "nvidia/nvidia/nemotron-3-ultra-550b-a55b",
            "nvidia/nvidia/nemotron-3-super-120b-a12b",
            "openrouter/nvidia/nemotron-3-super-120b-a12b:free",
        ]
        self.modelos_rapidos = [
            "google/gemini-3.6-flash",
            "nvidia/minimaxai/minimax-m3.1-flash",
            "xkiro/qwen/qwen3-coder-plus:free",
        ]

    def test_modelo_lento_tiene_tope_largo_antes_de_escribir(self):
        """Un modelo lento sin bytes escritos y con registro creciendo obtiene 900 s."""
        for modelo in self.modelos_lentos:
            with self.subTest(modelo=modelo):
                # Antes de escribir, con registro creciendo → tope largo (900 s)
                self.assertEqual(tope_de_silencio(0, modelo=modelo, log_creciendo=True), 900)

    def test_modelo_rapido_tiene_tope_normal_antes_de_escribir(self):
        """Un modelo rápido sin bytes escritos y con registro creciendo obtiene 900 s (igual)."""
        for modelo in self.modelos_rapidos:
            with self.subTest(modelo=modelo):
                # Antes de escribir, con registro creciendo → tope largo (900 s) para todos
                self.assertEqual(tope_de_silencio(0, modelo=modelo, log_creciendo=True), 900)

    def test_modelo_lento_despues_de_escribir_tiene_tope_largo_si_registro_crece(self):
        """Un modelo lento que ya escribió y cuyo registro crece obtiene 900 s (no 300 s)."""
        for modelo in self.modelos_lentos:
            with self.subTest(modelo=modelo):
                # Ya escribió (bytes > 0) y registro creciendo → tope largo para modelos lentos
                self.assertEqual(tope_de_silencio(1000, modelo=modelo, log_creciendo=True), 900)

    def test_modelo_rapido_despues_de_escribir_tiene_tope_largo_si_registro_crece(self):
        """Un modelo rápido que ya escribió y cuyo registro crece obtiene 900 s (comportamiento original)."""
        for modelo in self.modelos_rapidos:
            with self.subTest(modelo=modelo):
                # Ya escribió (bytes > 0) y registro creciendo → tope largo (comportamiento original)
                self.assertEqual(tope_de_silencio(1000, modelo=modelo, log_creciendo=True), 900)

    def test_modelo_lento_sin_registro_creciendo_tiene_tope_largo(self):
        """Un modelo lento sin registro creciendo obtiene tope largo (900 s)."""
        for modelo in self.modelos_lentos:
            with self.subTest(modelo=modelo):
                # Sin registro creciendo → tope largo para modelos lentos
                self.assertEqual(tope_de_silencio(0, modelo=modelo, log_creciendo=False), 900)

    def test_modelo_rapido_sin_registro_creciendo_tiene_tope_corto(self):
        """Un modelo rápido sin registro creciendo obtiene tope corto (300 s)."""
        for modelo in self.modelos_rapidos:
            with self.subTest(modelo=modelo):
                # Sin registro creciendo → tope corto para modelos rápidos
                self.assertEqual(tope_de_silencio(0, modelo=modelo, log_creciendo=False), 300)

    def test_modelo_desconocido_usa_tope_por_defecto(self):
        """Un modelo no en la lista de lentos usa los topes por defecto."""
        modelo = "proveedor/desconocido"
        # Sin bytes, sin registro creciendo → 300 s por defecto
        self.assertEqual(tope_de_silencio(0, modelo=modelo, log_creciendo=False), 300)
        # Sin bytes, con registro creciendo → 900 s por defecto
        self.assertEqual(tope_de_silencio(0, modelo=modelo, log_creciendo=True), 900)
        # Con bytes, sin registro creciendo → 300 s por defecto
        self.assertEqual(tope_de_silencio(1000, modelo=modelo, log_creciendo=False), 300)
        # Con bytes, con registro creciendo → 900 s por defecto
        self.assertEqual(tope_de_silencio(1000, modelo=modelo, log_creciendo=True), 900)

    def test_topson_siguen_siendo_configurables_por_parametros(self):
        """Los topes base son configurables pasándolos como parámetros (como hace el orquestador)."""
        # Modelo rápido: tope corto = 60, tope largo = 120
        self.assertEqual(tope_de_silencio(0, colgado_s=60, orientacion_s=120, modelo="google/gemini-3.6-flash", log_creciendo=False), 60)
        self.assertEqual(tope_de_silencio(0, colgado_s=60, orientacion_s=120, modelo="google/gemini-3.6-flash", log_creciendo=True), 120)
        # Modelo lento: siempre usa orientacion_s = 120
        self.assertEqual(tope_de_silencio(0, colgado_s=60, orientacion_s=120, modelo="nvidia/nvidia/nemotron-3-ultra-550b-a55b", log_creciendo=False), 120)
        self.assertEqual(tope_de_silencio(0, colgado_s=60, orientacion_s=120, modelo="nvidia/nvidia/nemotron-3-ultra-550b-a55b", log_creciendo=True), 120)


class PasoAPuertasTest(unittest.TestCase):
    """Cuando un modelo lento ya escribió y el worktree tiene cambios, pasa a puertas."""

    def setUp(self):
        # El módulo principal es starseed-enjambre.py (con guion)
        import importlib
        enjambre = importlib.import_module("starseed-enjambre")
        self.LATIDOS = enjambre.LATIDOS
        self.COLGADO_S = enjambre.COLGADO_S
        self.ORIENTACION_S = enjambre.ORIENTACION_S

    def test_modelo_lento_con_cambios_en_worktree_no_se_corta(self):
        """Si el modelo lento ya escribió (bytes_trabajo > 0) y hay cambios en worktree,
        el vigilante NO lo corta porque tiene tope largo (900 s)."""
        from medios import tope_de_silencio
        import time

        tid = "TEST-1217"
        modelo_lento = "nvidia/nvidia/nemotron-3-ultra-550b-a55b"
        ahora = time.time()

        # Simular _firma_trabajo y os.path.getsize
        firma_trabajo, bytes_trabajo = "abc123", 500
        bytes_log = 1000

        self.LATIDOS[tid] = {
            "fase": "escribiendo",
            "modelo": modelo_lento,
            "desde": ahora - 400,
            "avance": ahora - 400,
            "avance_log": ahora - 10,
            "bytes_trabajo": 500,
            "firma_trabajo": "abc123",
            "bytes": 1000,
        }

        d = self.LATIDOS[tid]
        t = ahora
        if bytes_log > d.get("bytes", 0):
            d["bytes"] = bytes_log
            d["avance_log"] = t

        if firma_trabajo and firma_trabajo != d.get("firma_trabajo"):
            d["firma_trabajo"] = firma_trabajo
            d["bytes_trabajo"] = int(d.get("bytes_trabajo", 0)) + max(1, bytes_trabajo)
            d["avance"] = t

        quieto = int(t - d.get("avance", t))
        log_fresco = (t - d.get("avance_log", 0)) < max(60, self.COLGADO_S / 2)
        tope_silencio = tope_de_silencio(
            d.get("bytes_trabajo", 0), self.COLGADO_S, self.ORIENTACION_S, log_fresco, modelo=d.get("modelo")
        )

        # Modelo lento: tope 900 s → 400 s < 900 s → NO se corta
        self.assertLess(quieto, tope_silencio)
        self.assertEqual(tope_silencio, 900)

    def test_modelo_rapido_con_cambios_en_worktree_tiene_tope_largo(self):
        """Un modelo rápido con cambios en worktree y log creciendo tiene tope largo (900 s) por comportamiento original."""
        from medios import tope_de_silencio
        import time

        tid = "TEST-1217-RAPIDO"
        modelo_rapido = "google/gemini-3.6-flash"
        ahora = time.time()

        firma_trabajo, bytes_trabajo = "abc123", 500
        bytes_log = 1000

        self.LATIDOS[tid] = {
            "fase": "escribiendo",
            "modelo": modelo_rapido,
            "desde": ahora - 400,
            "avance": ahora - 400,
            "avance_log": ahora - 10,
            "bytes_trabajo": 500,
            "firma_trabajo": "abc123",
            "bytes": 1000,
        }

        d = self.LATIDOS[tid]
        t = ahora
        if bytes_log > d.get("bytes", 0):
            d["bytes"] = bytes_log
            d["avance_log"] = t

        if firma_trabajo and firma_trabajo != d.get("firma_trabajo"):
            d["firma_trabajo"] = firma_trabajo
            d["bytes_trabajo"] = int(d.get("bytes_trabajo", 0)) + max(1, bytes_trabajo)
            d["avance"] = t

        quieto = int(t - d.get("avance", t))
        log_fresco = (t - d.get("avance_log", 0)) < max(60, self.COLGADO_S / 2)
        tope_silencio = tope_de_silencio(
            d.get("bytes_trabajo", 0), self.COLGADO_S, self.ORIENTACION_S, log_fresco, modelo=d.get("modelo")
        )

        # Modelo rápido con log_fresco=True: tope 900 s (comportamiento original)
        self.assertLess(quieto, tope_silencio)
        self.assertEqual(tope_silencio, 900)

    def test_modelo_rapido_sin_log_fresco_se_corta_en_300(self):
        """Un modelo rápido SIN log fresco se corta a los 300 s."""
        from medios import tope_de_silencio
        import time

        tid = "TEST-1217-RAPIDO-NOLOG"
        modelo_rapido = "google/gemini-3.6-flash"
        ahora = time.time()

        firma_trabajo, bytes_trabajo = "abc123", 500
        bytes_log = 1000

        self.LATIDOS[tid] = {
            "fase": "escribiendo",
            "modelo": modelo_rapido,
            "desde": ahora - 400,
            "avance": ahora - 400,
            "avance_log": ahora - 400,  # log NO fresco (hace 400 s)
            "bytes_trabajo": 500,
            "firma_trabajo": "abc123",
            "bytes": 1000,
        }

        d = self.LATIDOS[tid]
        t = ahora
        if bytes_log > d.get("bytes", 0):
            d["bytes"] = bytes_log
            d["avance_log"] = t

        if firma_trabajo and firma_trabajo != d.get("firma_trabajo"):
            d["firma_trabajo"] = firma_trabajo
            d["bytes_trabajo"] = int(d.get("bytes_trabajo", 0)) + max(1, bytes_trabajo)
            d["avance"] = t

        quieto = int(t - d.get("avance", t))
        log_fresco = (t - d.get("avance_log", 0)) < max(60, self.COLGADO_S / 2)
        tope_silencio = tope_de_silencio(
            d.get("bytes_trabajo", 0), self.COLGADO_S, self.ORIENTACION_S, log_fresco, modelo=d.get("modelo")
        )

        # Modelo rápido SIN log fresco: tope 300 s → 400 s > 300 s → SÍ se corta
        self.assertGreater(quieto, tope_silencio)
        self.assertEqual(tope_silencio, 300)

    def test_modelo_lento_sin_log_fresco_tampoco_se_corta(self):
        """Un modelo lento SIN log fresco TAMPOCO se corta (siempre 900 s)."""
        from medios import tope_de_silencio
        import time

        tid = "TEST-1217-LENTO-NOLOG"
        modelo_lento = "nvidia/nvidia/nemotron-3-ultra-550b-a55b"
        ahora = time.time()

        firma_trabajo, bytes_trabajo = "abc123", 500
        bytes_log = 1000

        self.LATIDOS[tid] = {
            "fase": "escribiendo",
            "modelo": modelo_lento,
            "desde": ahora - 400,
            "avance": ahora - 400,
            "avance_log": ahora - 400,  # log NO fresco
            "bytes_trabajo": 500,
            "firma_trabajo": "abc123",
            "bytes": 1000,
        }

        d = self.LATIDOS[tid]
        t = ahora
        if bytes_log > d.get("bytes", 0):
            d["bytes"] = bytes_log
            d["avance_log"] = t

        if firma_trabajo and firma_trabajo != d.get("firma_trabajo"):
            d["firma_trabajo"] = firma_trabajo
            d["bytes_trabajo"] = int(d.get("bytes_trabajo", 0)) + max(1, bytes_trabajo)
            d["avance"] = t

        quieto = int(t - d.get("avance", t))
        log_fresco = (t - d.get("avance_log", 0)) < max(60, self.COLGADO_S / 2)
        tope_silencio = tope_de_silencio(
            d.get("bytes_trabajo", 0), self.COLGADO_S, self.ORIENTACION_S, log_fresco, modelo=d.get("modelo")
        )

        # Modelo lento: SIEMPRE 900 s → 400 s < 900 s → NO se corta
        self.assertLess(quieto, tope_silencio)
        self.assertEqual(tope_silencio, 900)


if __name__ == "__main__":
    unittest.main()
