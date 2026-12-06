#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Pruebas de bonsai-disponibilidad (AG1002 · capacidad-1002).

Simulación TOTAL: sin red, sin credenciales, sin git, sin disco ajeno. Se prueban las
costuras puras: la tabla de reparto, el encaje en RAM, el parser markdown y el informe.
"""
import os
import re
import sys
import unittest

ARCHIVO = os.path.join(os.path.dirname(os.path.abspath(__file__)), "bonsai-disponibilidad.py")
sys.path.insert(0, os.path.dirname(ARCHIVO))

import importlib.util  # noqa: E402

_esp = importlib.util.spec_from_file_location("bonsai_disponibilidad", ARCHIVO)
assert _esp is not None and _esp.loader is not None
B = importlib.util.module_from_spec(_esp)
_esp.loader.exec_module(B)


class Encaje(unittest.TestCase):
    def test_cabe_si_el_tamano_no_supera_la_ram(self):
        self.assertTrue(B.cabe(2.56, 4.0))

    def test_no_cabe_si_el_tamano_supera_la_ram(self):
        self.assertFalse(B.cabe(5.93, 4.0))

    def test_igual_al_limite_cabe(self):
        self.assertTrue(B.cabe(1.5, 1.5))


class TablaPredeterminada(unittest.TestCase):
    def test_tiene_las_cinco_categorias(self):
        self.assertEqual(len(B.tabla_por_defecto()), 5)
        for d in ("A1 servidor", "Mac", "Maggabox", "Teléfono", "Web/PWA"):
            self.assertIn(d, B.tabla_por_defecto())

    def test_cada_categoria_trae_modelo_tamano_y_ram(self):
        for datos in B.tabla_por_defecto().values():
            self.assertIn("modelo", datos)
            self.assertGreater(datos["tamano_gb"], 0)
            self.assertGreater(datos["ram_libre_gb"], 0)

    def test_es_una_copia_independiente(self):
        copia = B.tabla_por_defecto()
        copia["Mac"]["modelo"] = "cambiado"
        self.assertNotEqual(B.tabla_por_defecto()["Mac"]["modelo"], "cambiado")


class Parser(unittest.TestCase):
    TEXTO = (
        "| Dispositivo | Modelo | Tamaño (GB) | RAM libre (GB) |\n"
        "|---|---|---|---|\n"
        "| A1 servidor | Ternary Bonsai 2 9B | 2,56 | 4,0 |\n"
        "| Mac | Ternary Bonsai 8B | 1,75 | 8,0 |\n"
    )

    def test_lee_filas_y_convierte_coma_decimal(self):
        tabla = B.analizar_tabla(self.TEXTO)
        self.assertEqual(tabla["A1 servidor"]["tamano_gb"], 2.56)
        self.assertEqual(tabla["Mac"]["ram_libre_gb"], 8.0)

    def test_texto_sin_tabla_cae_a_la_predeterminada(self):
        self.assertEqual(B.analizar_tabla("sin tabla aquí"), B.tabla_por_defecto())

    def test_ruta_inexistente_usa_la_predeterminada(self):
        self.assertEqual(B.leer_tabla("/ruta/que/no/existe.md"), B.tabla_por_defecto())


class Informe(unittest.TestCase):
    def test_contiene_las_cinco_categorias(self):
        informe = B.generar_informe()
        for d in ("A1 servidor", "Mac", "Maggabox", "Teléfono", "Web/PWA"):
            self.assertIn(d, informe)

    def test_contiene_los_tamanos_respectivos(self):
        informe = B.generar_informe()
        for tam in ("2.56", "1.75", "5.93", "0.25", "0.86"):
            self.assertIn(tam + " GB", informe)

    def test_marca_disponible_y_recuenta(self):
        informe = B.generar_informe()
        self.assertIn("disponible", informe)
        self.assertIn("Disponibles: 5 de 5", informe)

    def test_dispositivo_sin_ram_suficiente_no_cabe(self):
        tabla = {"Teléfono": {"modelo": "Bonsai 1-bit 8B", "tamano_gb": 1.16,
                              "ram_libre_gb": 1.0}}
        informe = B.generar_informe(tabla)
        self.assertIn("no cabe", informe)
        self.assertIn("Disponibles: 0 de 1", informe)


class SinEfectosExternos(unittest.TestCase):
    def test_sin_red_credenciales_ni_git(self):
        with open(ARCHIVO, encoding="utf-8") as f:
            fuente = f.read()
        self.assertIsNone(re.search(r"\b(import\s+(socket|urllib|http|subprocess|requests))\b", fuente))
        self.assertIsNone(re.search(r"(sk-|nvapi-|AIza|hf_)[A-Za-z0-9]{8,}", fuente))
        self.assertNotIn("git ", fuente)


if __name__ == "__main__":
    unittest.main()
