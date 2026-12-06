#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Pruebas de validar-bonsai-disponibilidad.py (TST1201 · capacidad-1002).

Solo se prueban las costuras PURAS: parseo de la memoria del sistema, elección de modelos
según la RAM libre, recomendación e informe JSON. Ninguna prueba toca red, credenciales ni
git; tampoco lee la RAM real de la máquina.
"""
import importlib.util
import json
import os
import re
import unittest

AQUI = os.path.dirname(os.path.abspath(__file__))


def _cargar(nombre, archivo):
    spec = importlib.util.spec_from_file_location(nombre, os.path.join(AQUI, archivo))
    assert spec is not None and spec.loader is not None
    modulo = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(modulo)
    return modulo


bonsai = _cargar("validar_bonsai_disponibilidad", "validar-bonsai-disponibilidad.py")


class Meminfo(unittest.TestCase):
    def test_lee_total_y_disponible(self):
        datos = bonsai.parsear_meminfo("MemTotal: 16384000 kB\nMemAvailable: 8388608 kB\n")
        self.assertEqual(datos["total_gb"], 15.6)
        self.assertEqual(datos["disponible_gb"], 8.0)

    def test_sin_memavailable_es_cero(self):
        datos = bonsai.parsear_meminfo("MemTotal: 16384000 kB\n")
        self.assertEqual(datos["disponible_gb"], 0.0)

    def test_texto_vacio_es_cero(self):
        self.assertEqual(bonsai.parsear_meminfo("")["total_gb"], 0.0)


class VmStat(unittest.TestCase):
    def test_suma_libre_inactiva_y_especulativa(self):
        texto = "Pages free: 524288.\nPages inactive: 262144.\nPages speculative: 0.\n"
        self.assertEqual(bonsai.parsear_vm_stat(texto, 4096), 3.0)

    def test_sin_paginas_es_cero(self):
        self.assertEqual(bonsai.parsear_vm_stat("", 4096), 0.0)


class Modelos(unittest.TestCase):
    def test_poca_ram_no_permite_ninguno(self):
        m = {x["tamano"]: x for x in bonsai.evaluar_modelos(0.5)}
        self.assertFalse(m["2B"]["puede_ejecutar"])
        self.assertEqual(m["2B"]["faltan_gb"], 0.5)
        self.assertFalse(m["27B"]["puede_ejecutar"])

    def test_ram_media_cabe_2b_y_4b(self):
        m = {x["tamano"]: x for x in bonsai.evaluar_modelos(2.5)}
        self.assertTrue(m["2B"]["holgado"])
        self.assertTrue(m["4B"]["puede_ejecutar"])
        self.assertFalse(m["4B"]["holgado"])
        self.assertFalse(m["27B"]["puede_ejecutar"])

    def test_ram_desconocida_deja_null(self):
        for modelo in bonsai.evaluar_modelos(None):
            self.assertIsNone(modelo["puede_ejecutar"])
            self.assertIsNone(modelo["faltan_gb"])


class Recomendado(unittest.TestCase):
    def test_11_gb_recomienda_4b(self):
        self.assertEqual(bonsai.recomendado(bonsai.evaluar_modelos(11.0)), "4B")

    def test_20_gb_recomienda_27b(self):
        self.assertEqual(bonsai.recomendado(bonsai.evaluar_modelos(20.0)), "27B")

    def test_sin_aptos_es_none(self):
        self.assertIsNone(bonsai.recomendado(bonsai.evaluar_modelos(0.2)))


class Informe(unittest.TestCase):
    def test_estructura_y_json(self):
        informe = bonsai.evaluar(8.0, 16.0, "Linux")
        self.assertTrue(informe["ok"])
        self.assertEqual(informe["sistema"]["plataforma"], "Linux")
        self.assertEqual(informe["disponibles"], ["2B", "4B"])
        self.assertEqual(informe["recomendado"], "4B")
        self.assertIsNone(informe["motivo"])
        json.dumps(informe)

    def test_sin_ram_avisa(self):
        informe = bonsai.evaluar(None, None, "Linux")
        self.assertFalse(informe["ok"])
        self.assertEqual(informe["disponibles"], [])
        self.assertIsNone(informe["recomendado"])
        self.assertIn("RAM", informe["motivo"])


class SinDependenciasProhibidas(unittest.TestCase):
    def test_no_importa_red_credenciales_ni_git(self):
        with open(os.path.join(AQUI, "validar-bonsai-disponibilidad.py"), encoding="utf-8") as f:
            codigo = f.read()
        for prohibido in ("requests", "urllib", "socket", "http", "git", "boto3"):
            patron = r"(?m)^\s*(?:import|from)\s+%s\b" % prohibido
            self.assertIsNone(re.search(patron, codigo), "import prohibido: %s" % prohibido)


if __name__ == "__main__":
    unittest.main()
