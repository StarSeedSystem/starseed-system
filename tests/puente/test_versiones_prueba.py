# -*- coding: utf-8 -*-
"""Pruebas para versiones_prueba.py - manejo de versiones de prueba."""
import unittest
import sys
import os
import importlib.util

_PUENTE_DIR = os.path.join(os.getcwd(), "scripts", "puente")
_versiones_path = os.path.join(_PUENTE_DIR, "versiones_prueba.py")
_spec = importlib.util.spec_from_file_location("versiones_prueba", _versiones_path)
_versiones_prueba = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(_versiones_prueba)
parsear = _versiones_prueba.parsear
comparar = _versiones_prueba.comparar
elegir_ultima_compilable = _versiones_prueba.elegir_ultima_compilable


class TestParsear(unittest.TestCase):
    def test_parsea_version_basica(self):
        mayor, menor, parche, prueba = parsear("0.5.1")
        self.assertEqual(mayor, 0)
        self.assertEqual(menor, 5)
        self.assertEqual(parche, 1)
        self.assertEqual(prueba, 0)

    def test_parsea_version_con_prueba(self):
        mayor, menor, parche, prueba = parsear("0.5.1-prueba.86")
        self.assertEqual(mayor, 0)
        self.assertEqual(menor, 5)
        self.assertEqual(parche, 1)
        self.assertEqual(prueba, 86)

    def test_orden_numerico_no_alfabetico(self):
        mayor, menor, parche, prueba = parsear("0.5.1-prueba.9")
        self.assertEqual(prueba, 9)
        mayor, menor, parche, prueba = parsear("0.5.1-prueba.86")
        self.assertEqual(prueba, 86)

    def test_formato_invalido_lanza_value_error(self):
        with self.assertRaises(ValueError) as ctx:
            parsear("versión-invalida")
        self.assertIn("inválido", str(ctx.exception))

    def test_formato_invalido_sin_punto_lanza_value_error(self):
        with self.assertRaises(ValueError):
            parsear("051")

    def test_formato_invalido_con_caracteres_lanza_value_error(self):
        with self.assertRaises(ValueError):
            parsear("a.b.c")


class TestComparar(unittest.TestCase):
    def test_iguales_devuelve_cero(self):
        self.assertEqual(comparar("0.5.1", "0.5.1"), 0)
        self.assertEqual(comparar("0.5.1-prueba.10", "0.5.1-prueba.10"), 0)

    def test_menor_devuelve_menos(self):
        self.assertEqual(comparar("0.5.0", "0.5.1"), -1)
        self.assertEqual(comparar("0.5.1", "0.6.0"), -1)
        self.assertEqual(comparar("0.5.1", "1.0.0"), -1)

    def test_mayor_devuelve_mas(self):
        self.assertEqual(comparar("0.5.2", "0.5.1"), 1)
        self.assertEqual(comparar("0.6.0", "0.5.1"), 1)
        self.assertEqual(comparar("1.0.0", "0.5.1"), 1)

    def test_compara_pruebas(self):
        self.assertEqual(comparar("0.5.1-prueba.9", "0.5.1-prueba.10"), -1)
        self.assertEqual(comparar("0.5.1-prueba.10", "0.5.1-prueba.9"), 1)
        self.assertEqual(comparar("0.5.1-prueba.86", "0.5.1-prueba.9"), 1)


class TestElegirUltimaCompilable(unittest.TestCase):
    def test_lista_vacia_devuelve_none(self):
        self.assertIsNone(elegir_ultima_compilable([]))

    def test_descarta_candidato_sin_ci_verde(self):
        candidatas = [
            {"version": "0.5.1", "ci_verde": False, "arreglos_nativos": True}
        ]
        self.assertIsNone(elegir_ultima_compilable(candidatas))

    def test_descarta_candidato_sin_arreglos_nativos(self):
        candidatas = [
            {"version": "0.5.1", "ci_verde": True, "arreglos_nativos": False}
        ]
        self.assertIsNone(elegir_ultima_compilable(candidatas))

    def test_elige_ultima_cuando_solo_una_cumple(self):
        candidatas = [
            {"version": "0.5.1", "ci_verde": True, "arreglos_nativos": True}
        ]
        self.assertEqual(elegir_ultima_compilable(candidatas), "0.5.1")

    def test_elige_version_mas_alta_entre_varias_validas(self):
        candidatas = [
            {"version": "0.5.0", "ci_verde": True, "arreglos_nativos": True},
            {"version": "0.5.1", "ci_verde": True, "arreglos_nativos": True},
            {"version": "0.4.9", "ci_verde": True, "arreglos_nativos": True},
        ]
        self.assertEqual(elegir_ultima_compilable(candidatas), "0.5.1")

    def test_maneja_empate_devuelve_la_mas_alta(self):
        candidatas = [
            {"version": "0.5.1-prueba.86", "ci_verde": True, "arreglos_nativos": True},
            {"version": "0.5.1-prueba.9", "ci_verde": True, "arreglos_nativos": True},
        ]
        self.assertEqual(elegir_ultima_compilable(candidatas), "0.5.1-prueba.86")

    def test_descarta_versiones_intermedias_cuando_no_tienen_ci_verde(self):
        candidatas = [
            {"version": "0.5.0", "ci_verde": True, "arreglos_nativos": True},
            {"version": "0.5.1-prueba.1", "ci_verde": False, "arreglos_nativos": True},
            {"version": "0.5.1", "ci_verde": True, "arreglos_nativos": True},
        ]
        self.assertEqual(elegir_ultima_compilable(candidatas), "0.5.1")


if __name__ == "__main__":
    unittest.main()