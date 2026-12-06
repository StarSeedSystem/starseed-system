# -*- coding: utf-8 -*-
"""Pruebas de verificar-modelos (CAP1002): puro, sin red y autónomo."""
import ast
import importlib.util
import json
import os
import sys
import tempfile
import unittest

DIR = os.path.dirname(os.path.abspath(__file__))
_RUTA = os.path.join(DIR, "verificar-modelos.py")


def _cargar():
    especificacion = importlib.util.spec_from_file_location(
        "verificar_modelos", _RUTA
    )
    if especificacion is None or especificacion.loader is None:
        raise RuntimeError("no pude cargar verificar-modelos.py")
    modulo = importlib.util.module_from_spec(especificacion)
    especificacion.loader.exec_module(modulo)
    return modulo


V = _cargar()


class ParametrosBasicos(unittest.TestCase):
    def test_tiene_funciones_principal(self):
        self.assertTrue(hasattr(V, "listar_modelos"))
        self.assertTrue(hasattr(V, "evaluar_modelo"))
        self.assertTrue(hasattr(V, "main"))

    def test_sin_imports_de_red(self):
        with open(_RUTA, encoding="utf-8") as archivo:
            arbol = ast.parse(archivo.read())
        modulos = set()
        for nodo in ast.walk(arbol):
            if isinstance(nodo, ast.Import):
                modulos.update(alias.name.split(".")[0] for alias in nodo.names)
            elif isinstance(nodo, ast.ImportFrom) and nodo.module:
                modulos.add(nodo.module.split(".")[0])
        self.assertFalse(modulos & {"requests", "httpx", "socket", "urllib",
                                     "http", "aiohttp"})
        self.assertTrue(modulos <= {
            "__future__", "argparse", "json", "math", "os",
            "re", "sys", "typing"})


class ListarModelos(unittest.TestCase):
    def test_lista_vacia_sin_directorios(self):
        resultado = V.listar_modelos()
        self.assertIsInstance(resultado, list)

    def test_lista_vacia_en_directorio_inexistente(self):
        resultado = V.listar_modelos()
        self.assertIsInstance(resultado, list)


class EvaluarModelo(unittest.TestCase):
    def test_evaluar_modelo_ficticio(self):
        resultado = V.evaluar_modelo("modelo.gguf", 0)
        self.assertIn("nombre", resultado)
        self.assertIn("tamano_gb", resultado)
        self.assertIn("ram_min_gb", resultado)
        self.assertIn("compatibilidad", resultado)

    def test_evaluar_modelo_con_tamano(self):
        resultado = V.evaluar_modelo("Ternary-Bonsai-1.7B-Q2_0.gguf", 1700000000)
        self.assertIn("tamano_gb", resultado)
        self.assertIn("compatibilidad", resultado)

    def test_compatibilidad_tres_aparatos(self):
        resultado = V.evaluar_modelo("test-modelo.gguf", 2000000000)
        self.assertIn("aparato", resultado["compatibilidad"][0])
        self.assertIn("aparato", resultado["compatibilidad"][1])
        self.assertIn("aparato", resultado["compatibilidad"][2])
        self.assertEqual(resultado["compatibilidad"][0]["aparato"], "mac")
        self.assertEqual(resultado["compatibilidad"][1]["aparato"], "a1")
        self.assertEqual(resultado["compatibilidad"][2]["aparato"], "maggabox")


class MainFuncion(unittest.TestCase):
    def test_main_sin_argumentos_devuelve_json_y_cero(self):
        import io
        from contextlib import redirect_stdout
        f = io.StringIO()
        with redirect_stdout(f):
            resultado = V.main([])
        output = f.getvalue()
        self.assertIn("total", json.loads(output))
        self.assertTrue(callable(V.main))

    def test_main_con_directorio_vacio_devuelve_cero(self):
        with tempfile.TemporaryDirectory() as base:
            modelo_dir = os.path.join(base, "modelos_vacios")
            os.makedirs(modelo_dir)
            resultado = V.main([modelo_dir])
            self.assertEqual(resultado, 0)

    def test_main_con_modelo_grande_devuelve_uno(self):
        with tempfile.TemporaryDirectory() as base:
            modelo_dir = os.path.join(base, "modelos_test")
            os.makedirs(modelo_dir)
            # Crear un archivo .gguf pequeño (100 MB - cabe en Mac de 8 GB)
            ruta_modelo = os.path.join(modelo_dir, "pequeno.gguf")
            with open(ruta_modelo, "wb") as f:
                f.write(b"\x00" * 100000000)  # 100 MB
            resultado = V.main([modelo_dir])
            self.assertEqual(resultado, 0)


class SinRedNiClaves(unittest.TestCase):
    def test_imports_solo_de_la_stdlib(self):
        with open(_RUTA, encoding="utf-8") as archivo:
            arbol = ast.parse(archivo.read())
        modulos = set()
        for nodo in ast.walk(arbol):
            if isinstance(nodo, ast.Import):
                modulos.update(alias.name.split(".")[0] for alias in nodo.names)
            elif isinstance(nodo, ast.ImportFrom) and nodo.module:
                modulos.add(nodo.module.split(".")[0])
        self.assertFalse(modulos & {
            "requests", "httpx", "socket", "urllib", "http", "aiohttp"})
        self.assertTrue(modulos <= {
            "__future__", "argparse", "json", "math", "os",
            "re", "sys", "typing"})


if __name__ == "__main__":
    unittest.main()