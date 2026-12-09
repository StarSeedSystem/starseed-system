# -*- coding: utf-8 -*-
"""Pruebas puras de tablero_produccion.py (sin red ni Telegram real)."""
import json
import os
import sys
import tempfile
import unittest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import tablero_produccion as tp


class TestHtmlSalida(unittest.TestCase):
    def test_estructura_basica_del_html(self):
        casos = []
        html = tp.generar_tablero(casos)
        self.assertIn("<!DOCTYPE html>", html)
        self.assertIn('<html lang="es">', html)
        self.assertIn("</head>", html)
        self.assertIn("</body>", html)
        self.assertIn("</html>", html)

    def test_titulo_correcto(self):
        casos = []
        html = tp.generar_tablero(casos)
        self.assertIn("Tablero de Producción — StarSeed", html)

    def test_clases_css_esenciales(self):
        casos = []
        html = tp.generar_tablero(casos)
        self.assertIn(".tarjeta-caso", html)
        self.assertIn(".grupos", html)
        self.assertIn(".grid-casos", html)

    def test_mensaje_vacio(self):
        casos = []
        html = tp.generar_tablero(casos)
        self.assertIn("No hay casos para mostrar", html)


class TestConstruccionTarjeta(unittest.TestCase):
    def test_tarjeta_con_fase_idea(self):
        caso = tp.Caso(id=1, nombre="Caso de prueba", fase=tp.Fase.IDEA)
        html = tp.construir_tarjeta(caso)
        self.assertIn("data-id=\"1\"", html)
        self.assertIn("Caso de prueba", html)
        self.assertIn("Idea", html)

    def test_tarjeta_con_fase_entrega(self):
        caso = tp.Caso(id=42, nombre="Entregado", fase=tp.Fase.ENTREGA)
        html = tp.construir_tarjeta(caso)
        self.assertIn("data-id=\"42\"", html)
        self.assertIn("Entregado", html)
        self.assertIn("Entrega", html)

    def test_tarjeta_incluye_icono(self):
        caso = tp.Caso(id=1, nombre="Test", fase=tp.Fase.PRODUCCION)
        html = tp.construir_tarjeta(caso)
        self.assertIn("⚙️", html)

    def test_tarjeta_con_prueba(self):
        caso = tp.Caso(id=1, nombre="Test", fase=tp.Fase.IDEA, prueba="archivo.ts testeado")
        html = tp.construir_tarjeta(caso)
        self.assertIn("archivo.ts testeado", html)

    def test_tarjeta_con_siguiente(self):
        caso = tp.Caso(id=1, nombre="Test", fase=tp.Fase.IDEA, siguiente="Revisión en 2 h")
        html = tp.construir_tarjeta(caso)
        self.assertIn("Revisión en 2 h", html)

    def test_aceptacion_de_caracteres_especiales(self):
        caso = tp.Caso(id=1, nombre="Caso <script> & 'test'", fase=tp.Fase.IDEA)
        html = tp.construir_tarjeta(caso)
        self.assertIn("&lt;script&gt;", html)
        self.assertIn("&amp;", html) 


class TestGrupos(unittest.TestCase):
    def test_grupos_personalizados(self):
        casos = [
            {"id": 1, "nombre": "Caso 1", "fase": "idea", "grupo": "En trabajo"},
            {"id": 2, "nombre": "Caso 2", "fase": "entrega", "grupo": "Listo"},
        ]
        filtros = ["En trabajo", "Listo"]
        grupos = tp.construir_grupos(casos, filtros)
        self.assertEqual(len(grupos), 2)
        self.assertEqual(grupos[0].filtro, "En trabajo")
        self.assertEqual(len(grupos[0].casos), 1)

    def test_grupo_vacio_muestra_titulo(self):
        casos = []
        filtros = ["Te toca decidir"]
        grupos = tp.construir_grupos(casos, filtros)
        self.assertEqual(len(grupos), 1)
        self.assertEqual(grupos[0].filtro, "Te toca decidir")
        self.assertEqual(len(grupos[0].casos), 0)

    def test_casos_sin_grupo_van_al_general(self):
        casos = [
            {"id": 1, "nombre": "Sin grupo", "fase": "idea"},
        ]
        grupos = tp.construir_grupos(casos, ["general"])
        self.assertGreater(len(grupos[0].casos), 0)


class TestCasosDesdeDict(unittest.TestCase):
    def test_acepta_diccionario_con_id_entero(self):
        crudo = {"id": 123, "nombre": "Test", "fase": "idea", "estado": "decide"}
        grupos = tp.construir_grupos([crudo], ["general"])
        casos = grupos[0].casos
        self.assertEqual(casos[0].id, 123)
        self.assertEqual(casos[0].nombre, "Test")

    def test_acepta_diccionario_con_id_string(self):
        crudo = {"id": "456", "nombre": "Test String", "fase": "guion"}
        grupos = tp.construir_grupos([crudo], ["general"])
        casos = grupos[0].casos
        self.assertEqual(casos[0].id, 456)

    def test_acepta_diccionario_sin_id(self):
        crudo = {"nombre": "Sin ID", "fase": "idea"}
        grupos = tp.construir_grupos([crudo], ["general"])
        casos = grupos[0].casos
        self.assertEqual(casos[0].id, 0)

    def test_usa_titulo_como_nombre(self):
        crudo = {"titulo": "Titulo como nombre", "fase": "idea"}
        grupos = tp.construir_grupos([crudo], ["general"])
        casos = grupos[0].casos
        self.assertEqual(casos[0].nombre, "Titulo como nombre")

    def test_normaliza_fase_minusculas(self):
        crudo = {"nombre": "Test", "fase": "IDEA"}
        grupos = tp.construir_grupos([crudo], ["general"])
        casos = grupos[0].casos
        self.assertEqual(casos[0].fase, tp.Fase.IDEA)

    def test_fase_invalida_vuelve_idea(self):
        crudo = {"nombre": "Test", "fase": "invalida"}
        grupos = tp.construir_grupos([crudo], ["general"])
        casos = grupos[0].casos
        self.assertEqual(casos[0].fase, tp.Fase.IDEA)


if __name__ == "__main__":
    unittest.main()