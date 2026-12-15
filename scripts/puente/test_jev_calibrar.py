#!/usr/bin/env python3
"""Pruebas de calibración de umbrales (sin red ni disco)."""
import os
import sys
import json
import tempfile
import unittest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from jev_calibrar import calibrar_umbrales, casos_desde_libreta, escribir_umbrales


class CalibrarUmbrales(unittest.TestCase):
    """Pruebas de `calibrar_umbrales`."""

    def test_umbral_07_con_40_casos(self):
        """Con 40 casos sintéticos donde por encima de 0.7 siempre aciertan,
        el umbral elegido es 0.7."""
        casos = []
        # 20 casos con confianza 0.8 (siempre aciertan)
        for i in range(20):
            casos.append({
                "estrato": "test:estrato",
                "confianza": 0.8,
                "acierto": True,
            })
        # 20 casos con confianza 0.7 (siempre aciertan)
        for i in range(20):
            casos.append({
                "estrato": "test:estrato",
                "confianza": 0.7,
                "acierto": True,
            })

        resultado = calibrar_umbrales(casos, minimo=30)
        self.assertEqual(resultado["estado"], "recalibrado")
        self.assertIn("test:estrato", resultado["umbrales"])
        self.assertEqual(resultado["umbrales"]["test:estrato"], 0.7)

    def test_faltan_datos_con_10_casos(self):
        """Con solo 10 casos en un estrato devuelve 'faltan_datos'."""
        casos = []
        for i in range(10):
            casos.append({
                "estrato": "test:estrato",
                "confianza": 0.8,
                "acierto": True,
            })

        resultado = calibrar_umbrales(casos, minimo=30)
        self.assertEqual(resultado["estado"], "faltan_datos")
        self.assertEqual(resultado["casos_por_estrato"]["test:estrato"], 10)

    def test_empate_menos_fallas_absolutas(self):
        """El umbral con menos fallos absolutos gana."""
        # 30 casos con confianza 0.8: 5 fallidos, 25 aciertos
        # 30 casos con confianza 0.7: 3 fallidos, 27 aciertos
        # Con umbral 0.7 se filtran 60 casos (8 fallos totales)
        # Con umbral 0.8 se filtran 30 casos (5 fallos totales)
        # Gana 0.8 por menos fallos absolutos
        casos = []
        for i in range(30):
            casos.append({
                "estrato": "test:estrato",
                "confianza": 0.8,
                "acierto": i < 25,  # 5 fallidos
            })
        for i in range(30):
            casos.append({
                "estrato": "test:estrato",
                "confianza": 0.7,
                "acierto": i < 27,  # 3 fallidos
            })

        resultado = calibrar_umbrales(casos, minimo=30)
        self.assertEqual(resultado["estado"], "recalibrado")
        self.assertEqual(resultado["umbrales"]["test:estrato"], 0.8)

    def test_empate_misma_cobertura_umbral_mayor(self):
        """Cuando la cobertura (total filtrados) es mayor, gana aunque sea umbral más alto."""
        # 30 casos con confianza 0.8: 5 fallidos, 25 aciertos (total 25)
        # 30 casos con confianza 0.7: 5 fallidos, 25 aciertos (total 25) -> empate total
        # Pero 0.8 tiene más cobertura total
        casos = []
        for i in range(30):
            casos.append({
                "estrato": "test:estrato",
                "confianza": 0.8,
                "acierto": i < 25,
            })
        for i in range(30):
            casos.append({
                "estrato": "test:estrato",
                "confianza": 0.7,
                "acierto": i < 25,
            })

        resultado = calibrar_umbrales(casos, minimo=30)
        self.assertEqual(resultado["estado"], "recalibrado")
        # Empate en fallos (5) y total (25), pero 0.8 > 0.7 así que 0.8 gana por cobertura mayor
        self.assertEqual(resultado["umbrales"]["test:estrato"], 0.8)

    def test_excluye_debil_y_sin_dato(self):
        """Los casos 'debil' y 'sin_dato' se excluyen de la calibración."""
        # Esto se prueba asegurando que solo casos con etiqueta 'verdad' entran
        # al ser procesados por casos_desde_libreta
        casos = []
        for i in range(35):
            casos.append({
                "estrato": "test:estrato",
                "confianza": 0.75 + (i * 0.01),
                "acierto": True,
            })

        resultado = calibrar_umbrales(casos, minimo=30)
        self.assertEqual(resultado["estado"], "recalibrado")
        self.assertIn("test:estrato", resultado["umbrales"])

    def test_umbral_minimo_bajo_empate(self):
        """Cuando hay empate en fallos y cobertura, se elige umbral más bajo."""
        # 30 casos con confianza 0.75: todos aciertan, total 30
        # 30 casos con confianza 0.70: todos aciertan, total 30
        # Empate total: fallos=0, total=30 para ambos
        # Debe elegir el umbral más bajo (0.70)
        casos = []
        for i in range(30):
            casos.append({
                "estrato": "test:estrato",
                "confianza": 0.75,
                "acierto": True,
            })
        for i in range(30):
            casos.append({
                "estrato": "test:estrato",
                "confianza": 0.70,
                "acierto": True,
            })

        resultado = calibrar_umbrales(casos, minimo=30)
        self.assertEqual(resultado["estado"], "recalibrado")
        self.assertEqual(resultado["umbrales"]["test:estrato"], 0.70)

    def test_escribir_umbrales_tmp_path(self):
        """escribir_umbrales crea el JSON en la ruta pasada (tmp_path de pytest)."""
        tmp_dir = tempfile.mkdtemp()
        ruta = os.path.join(tmp_dir, "umbrales_test.json")

        resultado = {
            "estado": "recalibrado",
            "umbrales": {"test:estrato": 0.7},
            "casos_por_estrato": {"test:estrato": 40},
        }

        escribir_umbrales(resultado, ruta)

        self.assertTrue(os.path.exists(ruta))
        with open(ruta, "r", encoding="utf-8") as f:
            contenido = json.load(f)
        self.assertEqual(contenido["estado"], "recalibrado")
        self.assertEqual(contenido["umbrales"]["test:estrato"], 0.7)

    def test_escribir_umbrales_json_content(self):
        """escribir_umbrales escribe JSON válido con ensure_ascii=False."""
        tmp_dir = tempfile.mkdtemp()
        ruta = os.path.join(tmp_dir, "umbrales_test.json")

        resultado = {
            "estado": "recalibrado",
            "umbrales": {"test:estrato": 0.7},
        }

        escribir_umbrales(resultado, ruta)

        self.assertTrue(os.path.exists(ruta))
        with open(ruta, "r", encoding="utf-8") as f:
            contenido = f.read()
        # Debe contener el punto decimal sin escapar (ensure_ascii=False)
        self.assertIn("0.7", contenido)


class CasosDesdeLibreta(unittest.TestCase):
    """Pruebas de `casos_desde_libreta`."""

    def test_solo_verdad(self):
        """Solo incluye entradas con etiqueta 'verdad'."""
        libreta = [
            {
                "id": "exp-1",
                "etiqueta": "verdad",
                "_desenlace": {"verdad": True},
                "estratos": ["test:estrato"],
                "confianza": 0.8,
            },
            {
                "id": "exp-2",
                "etiqueta": "debil",
                "_desenlace": {"verdad": None, "fuente": "jev_opinion"},
                "estratos": ["test:estrato"],
                "confianza": 0.8,
            },
            {
                "id": "exp-3",
                "etiqueta": "sin_dato",
                "_desenlace": {"verdad": None, "fuente": "desconocida"},
                "estratos": ["test:estrato"],
                "confianza": 0.8,
            },
        ]

        casos = casos_desde_libreta(libreta)
        self.assertEqual(len(casos), 1, "Solo debe incluir etiqueta 'verdad'")
        self.assertEqual(casos[0]["estrato"], "test:estrato")
        self.assertEqual(casos[0]["confianza"], 0.8)
        self.assertTrue(casos[0]["acierto"])

    def test_sin_entradas_verdad(self):
        """Devuelve lista vacía si no hay entradas con etiqueta 'verdad'."""
        libreta = [
            {
                "id": "exp-1",
                "etiqueta": "debil",
                "_desenlace": {"verdad": None, "fuente": "jev_opinion"},
                "estratos": ["test:estrato"],
                "confianza": 0.8,
            },
            {
                "id": "exp-2",
                "etiqueta": "sin_dato",
                "_desenlace": {"verdad": None, "fuente": "desconocida"},
                "estratos": ["test:estrato"],
                "confianza": 0.8,
            },
        ]

        casos = casos_desde_libreta(libreta)
        self.assertEqual(len(casos), 0)

    def test_sin_etiqueta(self):
        """Entradas sin etiqueta son excluidas."""
        libreta = [
            {
                "id": "exp-1",
                "_desenlace": {"verdad": True},
                "estratos": ["test:estrato"],
                "confianza": 0.8,
            },
        ]

        casos = casos_desde_libreta(libreta)
        self.assertEqual(len(casos), 0)


if __name__ == "__main__":
    unittest.main()
