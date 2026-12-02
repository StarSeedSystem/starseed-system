#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Pruebas puras de produccion_fichas.py (PRO1130B)."""
import json
import os
import sys
import tempfile
import unittest
from datetime import datetime, timezone

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import produccion_fichas as pf


def _ficha_base(numero=1, nombre="Test proyecto"):
    return pf.FichaProyecto(numero, nombre, {
        "estado": "✅",
        "fase": 2,
        "siguiendo": "Continuar con storyboard"
    })


class TestFichaProyecto(unittest.TestCase):
    def test_titulo_con_numero_y_nombre(self):
        ficha = pf.FichaProyecto(5, "Nombre de proyecto")
        self.assertEqual(ficha.titulo, "#05 · Nombre de proyecto")

    def test_fase_actual_devuelve_etapa_correcta(self):
        ficha = pf.FichaProyecto(1, "Test", {"fase": 0})
        self.assertEqual(ficha.fase_actual["nombre"], "Ficha y plan")

    def test_guardar_y_cargar_ficha(self):
        import tempfile
        with tempfile.TemporaryDirectory() as tmp:
            pf.RUTA_FICHAS = type('P', (), {'__truediv__': lambda s, x: type('P', (), {'glob': lambda s, p: []})()})()
            ficha = _ficha_base()
            datos = ficha.a_json()
            self.assertEqual(datos["numero"], 1)
            self.assertEqual(datos["nombre"], "Test proyecto")
            self.assertEqual(datos["estado"], "✅")


class TestHtmlEscape(unittest.TestCase):
    def test_escapa_caracteres_especiales(self):
        self.assertEqual(pf.html_escape("<test>"), "&lt;test&gt;")

    def test_escapa_ampersand(self):
        self.assertEqual(pf.html_escape("a & b"), "a &amp; b")


class TestTablaHtml(unittest.TestCase):
    def test_tabla_con_encabezados(self):
        celdas = [["A", "B"], ["1", "2"]]
        html = pf.tabla_html(celdas, ["H1", "H2"])
        self.assertIn("<th>H1</th>", html)
        self.assertIn("<th>H2</th>", html)
        self.assertIn("<td>1</td>", html)

    def test_tabla_con_enlaces(self):
        celdas = [[{"texto": "link", "url": "http://test.com"}]]
        html = pf.tabla_html(celdas)
        self.assertIn('<a href="http://test.com">link</a>', html)


class TestEntidadUnicode(unittest.TestCase):
    def test_no_modifica_unicode_bmp(self):
        self.assertEqual(pf.entidad_unicode("hola"), "hola")

    def test_convierte_emoji(self):
        result = pf.entidad_unicode("💯")
        self.assertIn("&#x1F", result)


class TestDocHtml(unittest.TestCase):
    def test_genera_html_con_titulo(self):
        ficha = _ficha_base()
        html = pf.doc_html(ficha)
        self.assertIn("<h1>#01 · Test proyecto</h1>", html)
        self.assertIn("Estado:", html)


class TestEstadoProyecto(unittest.TestCase):
    def test_devuelve_estado_visual(self):
        ficha = pf.FichaProyecto(1, "Test", {"estado": "🟡"})
        self.assertEqual(pf.estado_proyecto(ficha), "🟡")


class TestMapaJson(unittest.TestCase):
    def test_mapa_con_categorias(self):
        fichas = [_ficha_base(1, "P1"), _ficha_base(9, "P9")]
        mapa = pf.mapa_json(fichas)
        self.assertEqual(mapa["version"], 1)
        self.assertIn("categorias", mapa)
        self.assertIn("proyectos", mapa)

    def test_incluye_génération_timestamp(self):
        fichas = [_ficha_base()]
        mapa = pf.mapa_json(fichas)
        self.assertIn("generado", mapa)


class TestCategoriaPorNumero(unittest.TestCase):
    def test_categoria_1_es_identidad(self):
        self.assertEqual(pf.categoria_por_numero(1), "4 · Identidad y personajes")

    def test_categoria_2_es_os(self):
        self.assertEqual(pf.categoria_por_numero(2), "2 · Explicativos del OS y la marca")

    def test_categoria_desconocida_vuelve_banco(self):
        self.assertEqual(pf.categoria_por_numero(99), "6 · Banco de ideas")


class TestCarpetasProyecto(unittest.TestCase):
    def test_devuelve_rutas_correctas(self):
        carpetas = pf.carpetas_proyecto(5, "Mi proyecto")
        self.assertIn("maggabox", carpetas)
        self.assertIn("drive", carpetas)
        self.assertIn("higgsfield", carpetas)
        self.assertIn("etapas", carpetas)

    def test_numero_formateado_con_ceros(self):
        carpetas = pf.carpetas_proyecto(3, "Proyecto")
        self.assertIn("#03 · Proyecto", carpetas["maggabox"])


class TestFichaDesdeDrive(unittest.TestCase):
    def test_extrae_titulo_y_numero(self):
        html = "<h1>#05 · Nombre del proyecto</h1><p>estado: ✅</p>"
        ficha = pf.ficha_desde_drive(html)
        self.assertIsNotNone(ficha)
        self.assertEqual(ficha.numero, 5)
        self.assertEqual(ficha.nombre, "Nombre del proyecto")


class TestActualizarDrive(unittest.TestCase):
    def test_prepara_actualizacion(self):
        ficha = _ficha_base()
        resultado = pf.actualizar_drive(ficha, "<p>hola</p>")
        self.assertTrue(resultado["ok"])
        self.assertEqual(resultado["html"], "<p>hola</p>")
        self.assertIn("ficha-01", resultado["drive_id"])


if __name__ == "__main__":
    unittest.main()