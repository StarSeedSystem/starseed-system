#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Pruebas para sintesis_produccion.py (PRO1130C).

Sin red ni archivos reales: todo se inyecta vía tmp_path y mocks.
"""

import json
import os
import sys
import tempfile
import unittest
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict
from unittest.mock import patch, MagicMock

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import sintesis_produccion as SP


class TestNormalizacion(unittest.TestCase):
    def test_normalizar_texto_acentos_y_mayusculas(self):
        self.assertEqual(
            SP._normalizar_texto("Vídeo 4: Guión y Storyboard"),
            "video 4 guion y storyboard"
        )

    def test_normalizar_texto_puntuacion_y_espacios(self):
        self.assertEqual(
            SP._normalizar_texto("  Hola,   mundo!  ¿Cómo estás?  "),
            "hola mundo como estas"
        )

    def test_hash_normalizado_deterministico(self):
        h1 = SP._hash_normalizado("Vídeo 4: Guión")
        h2 = SP._hash_normalizado("video 4 guion")
        self.assertEqual(h1, h2)
        self.assertEqual(len(h1), 16)

    def test_hash_diferente_para_textos_diferentes(self):
        h1 = SP._hash_normalizado("video 4 guion")
        h2 = SP._hash_normalizado("video 5 storyboard")
        self.assertNotEqual(h1, h2)


class TestCargaDatos(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.home_patch = patch.object(Path, "home", return_value=Path(self.tmp.name))
        self.home_patch.start()
        self.addCleanup(self.home_patch.stop)

    def _escribir(self, ruta_rel: str, datos: Any):
        ruta = Path(self.tmp.name) / ruta_rel
        ruta.parent.mkdir(parents=True, exist_ok=True)
        with open(ruta, "w", encoding="utf-8") as f:
            json.dump(datos, f, ensure_ascii=False)

    def test_cargar_expedientes_lista(self):
        self._escribir(".starseed/peticiones/expedientes.json", [
            {"id": 1, "nombre": "Proyecto 1", "historial": [{"fecha": "2026-11-30T10:00:00Z", "que": "inicio"}]}
        ])
        casos = SP._cargar_expedientes()
        self.assertEqual(len(casos), 1)
        self.assertEqual(casos[0]["id"], 1)

    def test_cargar_expedientes_dict_con_casos(self):
        self._escribir(".starseed/peticiones/expedientes.json", {
            "casos": [{"id": 2, "nombre": "Proyecto 2"}]
        })
        casos = SP._cargar_expedientes()
        self.assertEqual(casos[0]["id"], 2)

    def test_cargar_banco_ideas_lista(self):
        self._escribir(".starseed/peticiones/banco_ideas.json", ["idea 1", "idea 2"])
        ideas = SP._cargar_banco_ideas()
        self.assertEqual(ideas, ["idea 1", "idea 2"])

    def test_cargar_banco_ideas_dict(self):
        self._escribir(".starseed/peticiones/banco_ideas.json", {"ideas": ["idea A"]})
        ideas = SP._cargar_banco_ideas()
        self.assertEqual(ideas, ["idea A"])

    def test_cargar_ficha_existente(self):
        self._escribir(".starseed/produccion/fichas/01.json", {
            "numero": 1, "nombre": "Test", "estado": "🔄", "fase": 1, "historial": []
        })
        ficha = SP._cargar_ficha(1)
        self.assertIsNotNone(ficha)
        assert ficha is not None
        self.assertEqual(ficha["nombre"], "Test")

    def test_cargar_ficha_inexistente(self):
        ficha = SP._cargar_ficha(99)
        self.assertIsNone(ficha)


class TestCasosCambiados(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.home_patch = patch.object(Path, "home", return_value=Path(self.tmp.name))
        self.home_patch.start()
        self.addCleanup(self.home_patch.stop)

    def _escribir(self, ruta_rel: str, datos: Any):
        ruta = Path(self.tmp.name) / ruta_rel
        ruta.parent.mkdir(parents=True, exist_ok=True)
        with open(ruta, "w", encoding="utf-8") as f:
            json.dump(datos, f, ensure_ascii=False)

    def test_casos_cambiados_hoy_filтра_por_fecha(self):
        hoy = "2026-11-30"
        ayer = "2026-11-29"
        self._escribir(".starseed/peticiones/expedientes.json", [
            {"id": 1, "historial": [{"fecha": f"{hoy}T10:00:00Z", "que": "avance hoy"}]},
            {"id": 2, "historial": [{"fecha": f"{ayer}T10:00:00Z", "que": "avance ayer"}]},
            {"id": 3, "historial": []},
        ])
        casos = SP._casos_cambiados_hoy(hoy)
        self.assertEqual(len(casos), 1)
        self.assertEqual(casos[0]["id"], 1)


class TestProyectoParaInmersion(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.home_patch = patch.object(Path, "home", return_value=Path(self.tmp.name))
        self.home_patch.start()
        self.addCleanup(self.home_patch.stop)

    def _escribir(self, ruta_rel: str, datos: Any):
        ruta = Path(self.tmp.name) / ruta_rel
        ruta.parent.mkdir(parents=True, exist_ok=True)
        with open(ruta, "w", encoding="utf-8") as f:
            json.dump(datos, f, ensure_ascii=False)

    def test_salta_completados(self):
        self._escribir(".starseed/peticiones/expedientes.json", [
            {"id": 1, "nombre": "Completado"},
            {"id": 2, "nombre": "En progreso"},
        ])
        self._escribir(".starseed/produccion/fichas/01.json", {"numero": 1, "estado": "✅", "historial": []})
        self._escribir(".starseed/produccion/fichas/02.json", {"numero": 2, "estado": "🔄", "historial": []})
        casos = SP._cargar_expedientes()
        fichas = {k: v for k, v in {1: SP._cargar_ficha(1), 2: SP._cargar_ficha(2)}.items() if v is not None}
        elegido = SP._proyecto_para_inmersion(casos, fichas)
        self.assertEqual(elegido, 2)

    def test_prioriza_nunca_revisado(self):
        self._escribir(".starseed/peticiones/expedientes.json", [
            {"id": 1, "nombre": "Revisado ayer"},
            {"id": 2, "nombre": "Nunca revisado"},
        ])
        self._escribir(".starseed/produccion/fichas/01.json", {
            "numero": 1, "estado": "🔄", "historial": [{"fecha": "2026-11-29T10:00:00Z", "que": "Análisis del 2026-11-29"}]
        })
        self._escribir(".starseed/produccion/fichas/02.json", {"numero": 2, "estado": "🔄", "historial": []})
        casos = SP._cargar_expedientes()
        fichas = {k: v for k, v in {1: SP._cargar_ficha(1), 2: SP._cargar_ficha(2)}.items() if v is not None}
        elegido = SP._proyecto_para_inmersion(casos, fichas)
        self.assertEqual(elegido, 2)

    def test_none_si_todos_completados(self):
        self._escribir(".starseed/peticiones/expedientes.json", [
            {"id": 1, "nombre": "Completado"},
        ])
        self._escribir(".starseed/produccion/fichas/01.json", {"numero": 1, "estado": "✅", "historial": []})
        casos = SP._cargar_expedientes()
        ficha1 = SP._cargar_ficha(1)
        fichas = {1: ficha1} if ficha1 is not None else {}
        elegido = SP._proyecto_para_inmersion(casos, fichas)
        self.assertIsNone(elegido)


class TestAnalisisFecha(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.home_patch = patch.object(Path, "home", return_value=Path(self.tmp.name))
        self.home_patch.start()
        self.addCleanup(self.home_patch.stop)

    def _escribir(self, ruta_rel: str, datos: Any):
        ruta = Path(self.tmp.name) / ruta_rel
        ruta.parent.mkdir(parents=True, exist_ok=True)
        with open(ruta, "w", encoding="utf-8") as f:
            json.dump(datos, f, ensure_ascii=False)

    def test_generar_analisis_contiene_secciones_requeridas(self):
        ficha = {
            "numero": 1, "nombre": "Test", "estado": "🔄", "fase": 1,
            "siguiendo": "Escribir guion", "historial": []
        }
        banco = ["idea existente"]
        analisis = SP._generar_analisis_fecha(ficha, "2026-11-30", banco, usar_modelo=False)

        self.assertIn("Estado real comparado con el plan", analisis)
        self.assertIn("Riesgos", analisis)
        self.assertIn("Próximos 3 pasos", analisis)
        self.assertIn("Opciones y variaciones nuevas por faceta", analisis)
        self.assertIn("Criterio de calidad más débil", analisis)
        self.assertIn("Actualizado solo con hechos", analisis)

    def test_analisis_con_modelo_no_tiene_nota_sin_modelo(self):
        ficha = {"numero": 1, "estado": "🔄", "fase": 1, "historial": []}
        analisis = SP._generar_analisis_fecha(ficha, "2026-11-30", [], usar_modelo=True)
        self.assertNotIn("sin modelo", analisis.lower())

    def test_tres_pasos_siguientes_respetan_fase_actual(self):
        ficha = {"fase": 2, "historial": []}
        pasos = SP._tres_pasos_siguientes(ficha)
        self.assertEqual(len(pasos), 3)
        self.assertEqual(pasos[0]["paso"], "2. Storyboard")
        self.assertEqual(pasos[1]["paso"], "3. Plan de escenas")
        self.assertEqual(pasos[2]["paso"], "4. Bocetos Blender")


class TestOpcionesVariaciones(unittest.TestCase):
    def test_deduplicacion_contra_banco_y_ficha(self):
        ficha = {
            "historial": [{"que": "Enfoque narrativo en primera persona"}],
            "analisis": {}
        }
        banco = ["Paleta Trinity Liquid Crystal"]
        opciones = SP._opciones_variaciones_nuevas(ficha, banco)

        # Estas dos deberían estar deduplicadas
        self.assertNotIn("Enfoque narrativo en primera persona", opciones["guion"])
        self.assertNotIn("Paleta Trinity Liquid Crystal", opciones["imagen"])

        # Pero otras variaciones base deberían aparecer
        self.assertTrue(any("tres actos" in v for v in opciones["guion"]))
        self.assertTrue(any("Composición con proporción" in v for v in opciones["imagen"]))


class TestCriterioCalidad(unittest.TestCase):
    def test_criterio_segun_fase(self):
        ficha = {"fase": 1, "historial": []}  # Guion
        criterio, propuesta = SP._criterio_calidad_debil(ficha)
        # La propuesta para fase 1 menciona "guion"
        self.assertIn("guion", (criterio + " " + propuesta).lower())

        ficha2 = {"fase": 4, "historial": []}  # Bocetos Blender
        criterio2, propuesta2 = SP._criterio_calidad_debil(ficha2)
        self.assertTrue(any(p in (criterio2 + " " + propuesta2).lower()
                         for p in ("blender", "materiales", "hdri")))


class TestHashEnFichaOBanco(unittest.TestCase):
    def test_detecta_duplicado_en_banco(self):
        ficha = {"historial": [], "analisis": {}}
        banco = ["video 4 guion y storyboard"]
        self.assertTrue(SP._hash_en_ficha_o_banco("Vídeo 4: Guión y Storyboard", ficha, banco))

    def test_detecta_duplicado_en_historial(self):
        ficha = {"historial": [{"que": "avance: guion escrito"}], "analisis": {}}
        banco = []
        self.assertTrue(SP._hash_en_ficha_o_banco("Avance: Guión escrito", ficha, banco))

    def test_detecta_duplicado_en_analisis(self):
        ficha = {"historial": [], "analisis": {"2026-11-30": "riesgo: pausa sin fecha"}}
        banco = []
        self.assertTrue(SP._hash_en_ficha_o_banco("Riesgo: pausa sin fecha", ficha, banco))

    def test_no_falso_positivo(self):
        ficha = {"historial": [], "analisis": {}}
        banco = ["idea completamente distinta"]
        self.assertFalse(SP._hash_en_ficha_o_banco("nueva propuesta única", ficha, banco))


class TestCicloDiario(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.home_patch = patch.object(Path, "home", return_value=Path(self.tmp.name))
        self.home_patch.start()
        self.addCleanup(self.home_patch.stop)

    def _escribir(self, ruta_rel: str, datos: Any):
        ruta = Path(self.tmp.name) / ruta_rel
        ruta.parent.mkdir(parents=True, exist_ok=True)
        with open(ruta, "w", encoding="utf-8") as f:
            json.dump(datos, f, ensure_ascii=False)

    def test_ciclo_diario_actualiza_fichas_y_genera_tarjeta(self):
        hoy = "2026-11-30"
        self._escribir(".starseed/peticiones/expedientes.json", [
            {"id": 1, "nombre": "Proyecto 1", "historial": [{"fecha": f"{hoy}T10:00:00Z", "que": "guión listo"}]},
        ])
        self._escribir(".starseed/produccion/fichas/01.json", {
            "numero": 1, "nombre": "Proyecto 1", "estado": "🔄", "fase": 1,
            "siguiendo": "", "historial": [{"fecha": f"{hoy}T10:00:00Z", "que": "guión listo"}]
        })
        self._escribir(".starseed/peticiones/banco_ideas.json", [])

        resultado = SP.ciclo_diario(hoy, usar_modelo=False)

        self.assertEqual(resultado["fecha"], hoy)
        self.assertIn(1, resultado["fichas_actualizadas"])
        self.assertIsNotNone(resultado["inmersion"])
        self.assertIn("tarjeta", resultado)
        self.assertIn("texto", resultado["tarjeta"])
        self.assertIn("inline_keyboard", resultado["tarjeta"])
        self.assertTrue(any("Ficha de #" in str(b["text"]) for row in resultado["tarjeta"]["inline_keyboard"] for b in row))

    def test_tarjeta_resumen_contiene_boton_ficha(self):
        hoy = "2026-11-30"
        self._escribir(".starseed/peticiones/expedientes.json", [
            {"id": 1, "nombre": "Proyecto 1", "historial": [{"fecha": f"{hoy}T10:00:00Z", "que": "avance"}]},
        ])
        self._escribir(".starseed/produccion/fichas/01.json", {
            "numero": 1, "nombre": "Proyecto 1", "estado": "🔄", "fase": 1, "historial": []
        })
        self._escribir(".starseed/peticiones/banco_ideas.json", [])

        resultado = SP.ciclo_diario(hoy, usar_modelo=False)
        tarjeta = resultado["tarjeta"]
        self.assertLessEqual(len(tarjeta["texto"]), 600)
        botones = tarjeta["inline_keyboard"]
        self.assertEqual(len(botones), 1)
        self.assertEqual(len(botones[0]), 1)
        self.assertIn("📄 Ficha de #", botones[0][0]["text"])

    def test_sin_cambios_tarjeta_dice_nada_nuevo(self):
        hoy = "2026-11-30"
        self._escribir(".starseed/peticiones/expedientes.json", [
            {"id": 1, "nombre": "Proyecto 1", "historial": [{"fecha": "2026-11-29T10:00:00Z", "que": "avance ayer"}]},
        ])
        self._escribir(".starseed/produccion/fichas/01.json", {
            "numero": 1, "nombre": "Proyecto 1", "estado": "🔄", "fase": 1, "historial": []
        })
        self._escribir(".starseed/peticiones/banco_ideas.json", [])

        resultado = SP.ciclo_diario(hoy, usar_modelo=False)
        self.assertIn("nada nuevo", resultado["tarjeta"]["texto"].lower())


class TestActualizarFichasCambiadas(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.home_patch = patch.object(Path, "home", return_value=Path(self.tmp.name))
        self.home_patch.start()
        self.addCleanup(self.home_patch.stop)

    def _escribir(self, ruta_rel: str, datos: Any):
        ruta = Path(self.tmp.name) / ruta_rel
        ruta.parent.mkdir(parents=True, exist_ok=True)
        with open(ruta, "w", encoding="utf-8") as f:
            json.dump(datos, f, ensure_ascii=False)

    def test_actualiza_siguiente_paso_con_ultimo_historial(self):
        hoy = "2026-11-30"
        self._escribir(".starseed/peticiones/expedientes.json", [
            {"id": 1, "hay": "guión aprobado", "historial": [{"fecha": f"{hoy}T10:00:00Z", "que": "guión aprobado"}]},
        ])
        self._escribir(".starseed/produccion/fichas/01.json", {
            "numero": 1, "nombre": "Test", "estado": "🔄", "fase": 1, "siguiendo": "viejo", "historial": []
        })
        self._escribir(".starseed/peticiones/banco_ideas.json", [])

        SP.actualizar_fichas_cambiadas(hoy, usar_modelo=False)

        ficha = SP._cargar_ficha(1)
        self.assertIsNotNone(ficha)
        assert ficha is not None
        self.assertIn("guión aprobado", ficha["siguiendo"])


if __name__ == "__main__":
    unittest.main()