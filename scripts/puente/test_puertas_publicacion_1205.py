#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Pruebas de puertas_publicacion.py (PUB1205A).

Módulo PURO: sin red, sin archivos reales, sin dependencias externas.
"""

import os
import sys
import unittest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import puertas_publicacion as PUERTAS


class TestEstadoValido(unittest.TestCase):
    def test_estado_valido_listo(self):
        self.assertTrue(PUERTAS.estado_valido({"estado": "listo"}))

    def test_estado_valido_usable(self):
        self.assertTrue(PUERTAS.estado_valido({"estado": "usable"}))

    def test_estado_invalido_no_disponible(self):
        self.assertFalse(PUERTAS.estado_valido({"estado": "no_disponible"}))

    def test_estado_invalido_requiere_alex(self):
        self.assertFalse(PUERTAS.estado_valido({"estado": "requiere_alex"}))

    def test_estado_invalido_none(self):
        self.assertFalse(PUERTAS.estado_valido(None))

    def test_estado_invalido_sin_estado(self):
        self.assertFalse(PUERTAS.estado_valido({}))


class TestVeredictoClaro(unittest.TestCase):
    def test_veredicto_verde_status(self):
        self.assertEqual(PUERTAS.veredicto_claro({"status": "verde"}), "verde")

    def test_veredicto_verde_ok(self):
        self.assertEqual(PUERTAS.veredicto_claro({"status": "ok"}), "verde")

    def test_veredicto_verde_success(self):
        self.assertEqual(PUERTAS.veredicto_claro({"status": "success"}), "verde")

    def test_veredicto_rojo_status(self):
        self.assertEqual(PUERTAS.veredicto_claro({"status": "rojo"}), "rojo")

    def test_veredicto_rojo_conclusion_failure(self):
        self.assertEqual(PUERTAS.veredicto_claro({"conclusion": "failure"}), "rojo")

    def test_veredicto_none_en_espera(self):
        self.assertIsNone(PUERTAS.veredicto_claro({"status": "esperando"}))

    def test_veredicto_none_none(self):
        self.assertIsNone(PUERTAS.veredicto_claro(None))


class TestOrdenPuertas(unittest.TestCase):
    def test_sin_medios_devuelve_lista_vacia(self):
        self.assertEqual(PUERTAS.orden_puertas({}, "abc123", {}), [])

    def test_github_verde_devuelve_lista_unica(self):
        medios = {"github": {"estado": "listo", "status": "verde"}}
        resultado = PUERTAS.orden_puertas(medios, "abc123", {})
        self.assertEqual(len(resultado), 1)
        self.assertEqual(resultado[0]["tipo"], "github")

    def test_github_rojo_devuelve_lista_unica(self):
        medios = {"github": {"estado": "listo", "status": "rojo"}}
        resultado = PUERTAS.orden_puertas(medios, "abc123", {})
        self.assertEqual(len(resultado), 1)
        self.assertEqual(resultado[0]["veredicto"], "rojo")

    def test_github_sin_veredicto_agrega_orden(self):
        medios = {"github": {"estado": "listo"}}
        resultado = PUERTAS.orden_puertas(medios, "abc123", {})
        self.assertEqual(len(resultado), 1)
        self.assertIsNone(resultado[0]["veredicto"])

    def test_prioridad_github_mas_a1_mas_mac(self):
        medios = {
            "github": {"estado": "listo"},
            "a1": {"estado": "listo"},
            "mac": {"estado": "listo"},
        }
        resultado = PUERTAS.orden_puertas(medios, "abc123", {})
        tipos = [p["tipo"] for p in resultado]
        self.assertEqual(tipos, ["github", "a1", "mac"])

    def test_solo_mac_si_carga_alta(self):
        medios = {"mac": {"estado": "listo", "carga_alta": True}}
        resultado = PUERTAS.orden_puertas(medios, "abc123", {})
        self.assertEqual(resultado[0]["alcance"], "alcance")


class TestPruebasPara(unittest.TestCase):
    def test_mac_alcance_devuelve_diccionario_puro(self):
        resultado = PUERTAS.pruebas_para("mac", "alcance", [])
        self.assertIn("tipo", resultado)
        self.assertIn("comandos", resultado)

    def test_otros_medios_devuelven_todo(self):
        resultado = PUERTAS.pruebas_para("github", "todo", [])
        self.assertEqual(resultado["tipo"], "todo")


class TestPrimerVeredicto(unittest.TestCase):
    def test_devuelve_primer_verde(self):
        puertas = [
            {"tipo": "github", "veredicto": "esperando"},
            {"tipo": "a1", "veredicto": "verde"},
        ]
        self.assertEqual(PUERTAS.primer_veredicto(puertas), ("a1", "verde"))

    def test_devuelve_primer_rojo(self):
        puertas = [
            {"tipo": "mac", "veredicto": "rojo"},
            {"tipo": "github", "veredicto": "verde"},
        ]
        self.assertEqual(PUERTAS.primer_veredicto(puertas), ("mac", "rojo"))

    def test_devuelve_none_sin_veredictos(self):
        puertas = [
            {"tipo": "github", "veredicto": None},
            {"tipo": "mac", "veredicto": None},
        ]
        self.assertIsNone(PUERTAS.primer_veredicto(puertas))

    def test_devuelve_none_lista_vacia(self):
        self.assertIsNone(PUERTAS.primer_veredicto([]))


class TestFrenaPublicacion(unittest.TestCase):
    def test_verdadero_con_rojo(self):
        self.assertTrue(PUERTAS.frena_publicacion(True))

    def test_falso_con_verde(self):
        self.assertFalse(PUERTAS.frena_publicacion(False))


class TestSinVeredictoClaro(unittest.TestCase):
    def test_menciona_puertas_que_se_probaron(self):
        puertas = [
            {"nombre": "GitHub CI", "veredicto": None},
            {"nombre": "A1", "veredicto": None},
        ]
        resultado = PUERTAS.sin_veredicto_claro(puertas)
        self.assertIn("no contestaron", resultado)
        self.assertIn("GitHub CI", resultado)
        self.assertIn("A1", resultado)

    def test_menciona_puertas_con_veredicto(self):
        puertas = [
            {"nombre": "GitHub CI", "veredicto": "verde"},
            {"nombre": "A1", "veredicto": None},
        ]
        resultado = PUERTAS.sin_veredicto_claro(puertas)
        self.assertIn("se probaron", resultado)
        self.assertIn("GitHub CI", resultado)

    def test_mensaje_sin_puertas(self):
        resultado = PUERTAS.sin_veredicto_claro([])
        self.assertIn("Sin puertas disponibles", resultado)


if __name__ == "__main__":
    unittest.main()