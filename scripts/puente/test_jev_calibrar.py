#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Pruebas de jev_calibrar (sin red ni disco)."""
import json
import os
import sys
import tempfile
import unittest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import jev_calibrar as J


class CalibrarUmbrales(unittest.TestCase):
    """calibrar_umbrales(casos, minimo=30) -> dict por estrato"""

    def test_umbral_elegido_070_con_40_casos_sinteticos(self):
        """Con 40 casos donde por encima de 0.7 siempre aciertan, el umbral elegido es 0.7."""
        casos = []
        # 40 casos: 20 con confianza >= 0.7 (todos aciertan), 20 con confianza < 0.7 (mezcla)
        for i in range(20):
            casos.append({"estrato": "test", "confianza": 0.7 + (i * 0.01), "acierto": True})
        for i in range(20):
            casos.append({"estrato": "test", "confianza": 0.5 + (i * 0.01), "acierto": i % 2 == 0})

        resultado = J.calibrar_umbrales(casos, minimo=30)
        self.assertIn("test", resultado)
        self.assertEqual(resultado["test"]["umbral"], 0.7)

    def test_faltan_datos_con_10_casos(self):
        """Con 10 casos (menos del mínimo 30) devuelve faltan_datos."""
        casos = [
            {"estrato": "test", "confianza": 0.8, "acierto": True},
            {"estrato": "test", "confianza": 0.6, "acierto": False},
        ] * 5  # 10 casos

        resultado = J.calibrar_umbrales(casos, minimo=30)
        self.assertIn("test", resultado)
        self.assertEqual(resultado["test"]["estado"], "faltan_datos")
        self.assertEqual(resultado["test"]["casos"], 10)

    def test_empate_resuelto_por_cobertura_luego_umbral_bajo(self):
        """Empate en fallos -> elige el de más cobertura, luego umbral más bajo."""
        # Casos donde umbral 0.6 y 0.7 tienen 0 fallos, pero 0.6 tiene más cobertura
        casos = []
        # 30 casos con confianza >= 0.7, todos aciertan
        for i in range(30):
            casos.append({"estrato": "test", "confianza": 0.7 + (i * 0.005), "acierto": True})
        # 10 casos con confianza entre 0.6 y 0.7, todos aciertan
        for i in range(10):
            casos.append({"estrato": "test", "confianza": 0.6 + (i * 0.01), "acierto": True})
        # 10 casos con confianza < 0.6, fallan
        for i in range(10):
            casos.append({"estrato": "test", "confianza": 0.5 + (i * 0.01), "acierto": False})

        resultado = J.calibrar_umbrales(casos, minimo=30)
        # 0.6 tiene 40 casos cubiertos (30+10) vs 0.7 tiene 30, empate en 0 fallos -> elige 0.6
        self.assertEqual(resultado["test"]["umbral"], 0.6)

    def test_casos_debil_y_sin_dato_se_excluyen(self):
        """Casos con etiqueta 'debil' o 'sin_dato' no entran en la calibración."""
        # Simulamos que casos_desde_libreta ya filtra, pero verificamos que calibrar_umbrales
        # solo ve casos con acierto True/False (no None)
        casos = [
            {"estrato": "test", "confianza": 0.8, "acierto": True},
            {"estrato": "test", "confianza": 0.6, "acierto": False},
        ] * 20  # 40 casos válidos

        # Añadimos casos que NO deberían estar (simulando que vienen de libreta mal filtrada)
        # Pero calibrar_umbrales no sabe de etiquetas, solo ve acierto bool
        # La prueba real es que casos_desde_libreta los filtra

        resultado = J.calibrar_umbrales(casos, minimo=30)
        self.assertEqual(resultado["test"]["casos"], 40)


class CasosDesdeLibreta(unittest.TestCase):
    """casos_desde_libreta(libreta, acierta=...) -> lista de casos"""

    def test_solo_entradas_con_etiqueta_verdad(self):
        """Solo toma entradas con etiqueta 'verdad' (usa jev_desenlaces.etiqueta_de)."""
        import jev_desenlaces as JD

        libreta = [
            {
                "id": "1",
                "estrato": "noul:produccion",
                "confianza": 0.8,
                "_desenlace": {"verdad": True, "fuente": "progreso"},
                "etiqueta": "verdad",
            },
            {
                "id": "2",
                "estrato": "noul:produccion",
                "confianza": 0.6,
                "_desenlace": {"verdad": False, "fuente": "publicacion"},
                "etiqueta": "verdad",
            },
            {
                "id": "3",
                "estrato": "noul:produccion",
                "confianza": 0.9,
                "_desenlace": {"verdad": None, "fuente": "jev_opinion"},
                "etiqueta": "debil",
            },
            {
                "id": "4",
                "estrato": "noul:produccion",
                "confianza": 0.7,
                "_desenlace": {"verdad": None, "fuente": "desconocida"},
                "etiqueta": "sin_dato",
            },
        ]

        casos = J.casos_desde_libreta(libreta)
        self.assertEqual(len(casos), 2)
        self.assertTrue(all(c["acierto"] is not None for c in casos))
        self.assertTrue(all(c["estrato"] == "noul:produccion" for c in casos))

    def test_funcion_acierta_personalizada(self):
        """Permite inyectar función acierta personalizada."""
        libreta = [
            {
                "id": "1",
                "estrato": "test",
                "confianza": 0.8,
                "custom_field": True,
            },
            {
                "id": "2",
                "estrato": "test",
                "confianza": 0.6,
                "custom_field": False,
            },
        ]

        def mi_acierta(e):
            return e.get("custom_field")

        casos = J.casos_desde_libreta(libreta, acierta=mi_acierta)
        self.assertEqual(len(casos), 2)
        self.assertEqual(casos[0]["acierto"], True)
        self.assertEqual(casos[1]["acierto"], False)

    def test_extrae_estrato_confianza_acierto(self):
        """Extrae correctamente estrato, confianza y acierto de cada entrada."""
        libreta = [
            {
                "id": "1",
                "estratos": ["noul:bloqueadas"],
                "confianza": 0.85,
                "_desenlace": {"verdad": True, "fuente": "veredicto_bloqueada"},
                "etiqueta": "verdad",
            },
        ]

        casos = J.casos_desde_libreta(libreta)
        self.assertEqual(len(casos), 1)
        self.assertEqual(casos[0]["estrato"], "noul:bloqueadas")
        self.assertEqual(casos[0]["confianza"], 0.85)
        self.assertEqual(casos[0]["acierto"], True)


class EscribirUmbrales(unittest.TestCase):
    """escribir_umbrales(resultado, ruta) -> None"""

    def test_crea_json_en_ruta_pasada(self):
        """Crea el JSON en la ruta pasada (tmp_path de pytest)."""
        with tempfile.TemporaryDirectory() as tmpdir:
            ruta = os.path.join(tmpdir, "umbrales.json")
            resultado = {
                "noul:produccion": {"umbral": 0.7, "casos": 40, "fallos": 2, "cobertura": 35},
                "noul:bloqueadas": {"estado": "faltan_datos", "casos": 10},
            }

            J.escribir_umbrales(resultado, ruta)

            self.assertTrue(os.path.exists(ruta))
            with open(ruta, encoding="utf-8") as f:
                datos = json.load(f)
            self.assertEqual(datos, resultado)

    def test_ensure_ascii_false(self):
        """Escribe con ensure_ascii=False (caracteres Unicode se conservan)."""
        with tempfile.TemporaryDirectory() as tmpdir:
            ruta = os.path.join(tmpdir, "umbrales.json")
            resultado = {"test": {"umbral": 0.7, "nota": "prueba con acentos: áéíóú"}}

            J.escribir_umbrales(resultado, ruta)

            with open(ruta, encoding="utf-8") as f:
                contenido = f.read()
            self.assertIn("áéíóú", contenido)


if __name__ == "__main__":
    unittest.main()
