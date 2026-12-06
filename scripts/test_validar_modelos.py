# -*- coding: utf-8 -*-
"""Pruebas de validar-modelos (CAP1002): puro, sin red y con tres tamaños (1.7B, 4B, 9B)."""
import ast
import importlib.util
import os
import tempfile
import unittest

DIR = os.path.dirname(os.path.abspath(__file__))
_RUTA = os.path.join(DIR, "validar-modelos.py")


def _cargar():
    especificacion = importlib.util.spec_from_file_location("validar_modelos", _RUTA)
    if especificacion is None or especificacion.loader is None:
        raise RuntimeError("no pude cargar validar-modelos.py")
    modulo = importlib.util.module_from_spec(especificacion)
    especificacion.loader.exec_module(modulo)
    return modulo


V = _cargar()

TAMANOS = {
    "Ternary-Bonsai-1.7B-Q2_0.gguf": 463290464,
    "Ternary-Bonsai-2-4B-PTQ1_0.gguf": 949549920,
    "Ternary-Bonsai-2-9B-PTQ1_0.gguf": 1997486976,
}


class Parametros(unittest.TestCase):
    def test_lee_los_tres_tamanos(self):
        self.assertEqual(V.extraer_parametros_b("Ternary-Bonsai-1.7B-Q2_0.gguf"), 1.7)
        self.assertEqual(V.extraer_parametros_b("Ternary-Bonsai-2-4B-PTQ1_0.gguf"), 4.0)
        self.assertEqual(V.extraer_parametros_b("Ternary-Bonsai-2-9B-PTQ1_0.gguf"), 9.0)

    def test_sin_parametros_no_inventa(self):
        self.assertIsNone(V.extraer_parametros_b("modelo.gguf"))
        self.assertIsNone(V.extraer_parametros_b("1.58-bit.gguf"))


class FormulaYCompatibilidad(unittest.TestCase):
    def test_formula_del_catalogo(self):
        self.assertEqual(V.requisito_ram_mb(370), 2048)
        self.assertEqual(V.requisito_ram_mb(949), 2560)
        self.assertEqual(V.requisito_ram_mb(1997), 4096)

    def test_tres_tamanos_frente_a_los_tres_aparatos(self):
        esperado = {
            "Ternary-Bonsai-1.7B-Q2_0.gguf": {"mac": True, "a1": True, "maggabox": True},
            "Ternary-Bonsai-2-4B-PTQ1_0.gguf": {"mac": True, "a1": True, "maggabox": True},
            "Ternary-Bonsai-2-9B-PTQ1_0.gguf": {"mac": True, "a1": True, "maggabox": False},
        }
        for nombre, bytes_en_disco in TAMANOS.items():
            fila = V.evaluar_modelo(nombre, bytes_en_disco)
            obtenido = {c["aparato"]: c["apto"] for c in fila["compatibilidad"]}
            self.assertEqual(obtenido, esperado[nombre])
            self.assertGreater(fila["tamano_gb"], 0)
            self.assertIn("capacidad_gb", fila["compatibilidad"][0])

    def test_apto_en_el_limite_y_no_apto_pasado(self):
        self.assertTrue(V.es_apto(3072, 3.0))
        self.assertFalse(V.es_apto(3073, 3.0))


class RutasLocales(unittest.TestCase):
    def test_rechaza_esquemas_de_red(self):
        for ruta in ("http://x/modelos", "https://x", "s3://bucket"):
            self.assertFalse(V.es_ruta_local(ruta))
            with self.assertRaises(ValueError):
                V.leer_modelos(ruta)

    def test_lee_solo_gguf_del_directorio_local(self):
        with tempfile.TemporaryDirectory(dir=DIR) as base:
            for nombre, contenido in (("a.gguf", b"12345"), ("notas.txt", b"x"),
                                      ("b.GGUF", b"12")):
                with open(os.path.join(base, nombre), "wb") as archivo:
                    archivo.write(contenido)
            modelos = V.leer_modelos(base)
            self.assertEqual([m["nombre"] for m in modelos], ["a.gguf", "b.GGUF"])
            self.assertEqual(modelos[0]["bytes_en_disco"], 5)

    def test_directorio_inexistente(self):
        with self.assertRaises(FileNotFoundError):
            V.leer_modelos(os.path.join(DIR, "no-existe-cap1002"))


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
        self.assertFalse(modulos & {"requests", "httpx", "socket", "urllib", "http", "aiohttp"})
        self.assertTrue(modulos <= {"__future__", "argparse", "json", "math", "os",
                                    "re", "sys", "typing"})


if __name__ == "__main__":
    unittest.main()
