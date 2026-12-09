# -*- coding: utf-8 -*-
"""Pruebas puras de sintesis_produccion.py (PRO1130C).

Actualiza fichas cada día + inmersión rotativa de un proyecto con plan, opciones y calidad.
Pruebas SIN red (Drive, Maggabox y Telegram falsos).
"""

import json
import os
import sys
import tempfile
import unittest
from datetime import datetime, timezone
from pathlib import Path

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import sintesis_produccion as SP


def _ficha_base(numero=1, nombre="Test proyecto", estado="🔄", fase=1, siguiendo="Siguiente paso"):
    ficha = SP.FichaProyecto(numero, nombre, {
        "estado": estado,
        "fase": fase,
        "siguiendo": siguiendo,
        "historial": []
    })
    return ficha


class TestHashNormalizado(unittest.TestCase):
    """Deduplicación por hash del texto normalizado."""

    def test_mismo_texto_distinta_casa_da_mismo_hash(self):
        h1 = SP.hash_normalizado("  Hola mundo  ")
        h2 = SP.hash_normalizado("Hola mundo")
        self.assertEqual(h1, h2)

    def test_textos_diferentes_dan_hash_distinto(self):
        self.assertNotEqual(SP.hash_normalizado("A"), SP.hash_normalizado("B"))

    def test_ignora_mayusculas_y_espacios_extra(self):
        self.assertEqual(
            SP.hash_normalizado("  PRUEBA DE TEXTO  "),
            SP.hash_normalizado("prueba de texto")
        )


class TestRotacionProyecto(unittest.TestCase):
    """Inmersión rotativa: el que más tiempo sin revisar, saltando ✅."""

    def test_salta_completados(self):
        fichas = [
            _ficha_base(1, "Completo", estado="✅"),
            _ficha_base(2, "En curso", estado="🔄"),
            _ficha_base(3, "Pausado", estado="⏸"),
        ]
        elegido = SP.elegir_proyecto_rotativo(fichas)
        if elegido is None:
            self.fail("Se esperaba un proyecto")
        self.assertEqual(elegido.numero, 2)

    def test_elige_mas_antiguo_sin_revisar(self):
        f1 = _ficha_base(1, "Uno", estado="🔄")
        f1.datos["ultima_revision"] = "2026-11-01"
        f2 = _ficha_base(2, "Dos", estado="🔄")
        f2.datos["ultima_revision"] = "2026-11-15"
        f3 = _ficha_base(3, "Tres", estado="🔄")
        # sin fecha = nunca revisado, tiene prioridad
        elegido = SP.elegir_proyecto_rotativo([f1, f2, f3])
        if elegido is None:
            self.fail("Se esperaba un proyecto")
        self.assertEqual(elegido.numero, 3)

    def test_si_todos_revisados_elige_mas_antiguo(self):
        f1 = _ficha_base(1, "Uno", estado="🔄")
        f1.datos["ultima_revision"] = "2026-11-10"
        f2 = _ficha_base(2, "Dos", estado="🔄")
        f2.datos["ultima_revision"] = "2026-11-01"
        elegido = SP.elegir_proyecto_rotativo([f1, f2])
        if elegido is None:
            self.fail("Se esperaba un proyecto")
        self.assertEqual(elegido.numero, 2)


class TestAnalisisProyecto(unittest.TestCase):
    """Genera sección «Análisis del <fecha>» con los 5 puntos requeridos."""

    def test_genera_seccion_con_los_5_puntos(self):
        ficha = _ficha_base(1, "Proyecto test", estado="🔄", fase=2)
        ficha.datos["plan"] = "Plan original"
        ficha.datos["hecho"] = ["Paso 1", "Paso 2"]

        analisis = SP.generar_analisis(ficha, "2026-12-09")

        self.assertIn("## Análisis del 2026-12-09", analisis)
        self.assertIn("Estado real vs plan", analisis)
        self.assertIn("Riesgos", analisis)
        self.assertIn("3 pasos siguientes", analisis)
        self.assertIn("Opciones y variaciones", analisis)
        self.assertIn("Criterio de calidad más débil", analisis)

    def test_no_repite_ideas_del_banco_ni_ficha(self):
        ficha = _ficha_base(1, "Proyecto", estado="🔄")
        ficha.datos["hecho"] = ["Idea A", "Idea B"]
        banco = ["Idea A", "Idea C", "Idea D"]

        analisis = SP.generar_analisis(ficha, "2026-12-09", banco_hashes={SP.hash_normalizado("Idea A")})

        # Idea A no debe aparecer en opciones
        self.assertNotIn("Idea A", analisis)
        # Idea C y D sí pueden aparecer
        # (la implementación decide cuáles proponer)


class TestTarjetaResumenDiario(unittest.TestCase):
    """Tarjeta corta ≤600 chars con botón '📄 Ficha de #n'."""

    def test_tarjeta_dentro_de_limite(self):
        ficha = _ficha_base(5, "Mi proyecto", estado="🟡", fase=2, siguiendo="Storyboard")
        tarjeta = SP.tarjeta_resumen_diario(ficha, "2026-12-09")

        self.assertLessEqual(len(tarjeta), 600)
        self.assertIn("#05", tarjeta)
        self.assertIn("Mi proyecto", tarjeta)
        self.assertIn("🟡", tarjeta)
        self.assertIn("Storyboard", tarjeta)

    def test_tarjeta_incluye_boton_ficha(self):
        ficha = _ficha_base(3, "Test", estado="🔄")
        tarjeta = SP.tarjeta_resumen_diario(ficha, "2026-12-09")
        # El botón se construye aparte, la tarjeta debe mencionar la ficha
        self.assertIn("Ficha", tarjeta)


class TestActualizacionFichas(unittest.TestCase):
    """Actualiza lo hecho y siguiente paso en cada ficha que cambió."""

    def test_actualiza_ficha_con_hecho_y_siguiente(self):
        import produccion_fichas as PF
        with tempfile.TemporaryDirectory() as tmp:
            original_ruta = PF.RUTA_FICHAS
            PF.RUTA_FICHAS = Path(tmp)
            try:
                ficha = _ficha_base(1, "Proyecto", estado="🔄", fase=1)
                PF.guardar_ficha(ficha)

                SP.actualizar_ficha_diaria(1, "Avance: guion aprobado", "Storyboard")

                ficha_nueva = PF.cargar_ficha(1)
                self.assertIn("guion aprobado", ficha_nueva.datos.get("ultimo_hecho", ""))
                self.assertEqual(ficha_nueva.datos.get("siguiendo"), "Storyboard")
            finally:
                PF.RUTA_FICHAS = original_ruta


class TestSinModeloSoloHechos(unittest.TestCase):
    """Si no hay modelo, actualiza solo con hechos y una línea."""

    def test_marca_sin_modelo_en_analisis(self):
        ficha = _ficha_base(1, "Proyecto", estado="🔄")
        analisis = SP.generar_analisis(ficha, "2026-12-09", modelo_disponible=False)

        self.assertIn("sin modelo", analisis.lower())
        # Debe tener los hechos básicos


if __name__ == "__main__":
    unittest.main()
