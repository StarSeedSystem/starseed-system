# -*- coding: utf-8 -*-
"""AB1002: el validador mide python, módulos, configuración y disco — y es puro.

Las pruebas ejercitan LA interfaz (validar_entorno / informe_json / main) con
dobles inyectados: nada toca la máquina real ni la red; una invariante se
prueba sobre el propio texto del módulo (sin red, git ni subprocess, y sin
abrir archivo de claves alguno: solo existencia).
"""
import contextlib
import collections
import importlib.util
import io
import json
import os
import re
import sys
import unittest
from pathlib import Path

_ruta = os.path.join(os.path.dirname(os.path.abspath(__file__)), "validar-entorno.py")
_spec = importlib.util.spec_from_file_location("validar_entorno_mod", _ruta)
if _spec is None or _spec.loader is None:
    raise ImportError("No se pudo cargar validar-entorno.py")
V = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(V)

Uso = collections.namedtuple("usage", "total used free")
HOLGADO = Uso(500 * 1024 ** 3, 300 * 1024 ** 3, 200 * 1024 ** 3)
JUSTO = Uso(2 * 1024 ** 3, 1.5 * 1024 ** 3, 0.5 * 1024 ** 3)
RAIZ, HOGAR = "/repo", "/hogar"
CRITICA, ENV_STARSEED, ENV_HERMES = (
    RAIZ + "/starseed.config.json", HOGAR + "/.starseed/env", HOGAR + "/.hermes/.env")


def dobles(**cambios):
    """Dobles por defecto: python moderno, todo presente, disco holgado."""
    base = dict(raiz=RAIZ, hogar=HOGAR, version_python=lambda: (3, 14, 4),
                busca_modulo=lambda nombre: object(), existe=lambda ruta: True,
                lector_disco=lambda ruta: HOLGADO)
    base.update(cambios)
    return base


def entorno(**cambios):
    return V.validar_entorno(**dobles(**cambios))


class PythonTest(unittest.TestCase):
    def test_version_moderna_ok(self):
        e = entorno()
        self.assertEqual((e["python"]["version"], e["python"]["ok"], e["estado"]),
                         ("3.14.4", True, "ok"))

    def test_python_viejo_es_error(self):
        e = entorno(version_python=lambda: (3, 9, 1))
        self.assertEqual((e["python"]["ok"], e["estado"]), (False, "error"))
        self.assertTrue(any("Python 3.9.1" in x for x in e["errores"]))


class ModulosTest(unittest.TestCase):
    def test_hermes_tools_presente(self):
        self.assertEqual(entorno()["modulos"],
                         [{"nombre": "hermes_tools", "disponible": True, "critico": False}])

    def test_hermes_tools_ausente_solo_avisa(self):
        e = entorno(busca_modulo=lambda nombre: None)
        self.assertEqual((e["estado"], e["errores"]), ("aviso", []))
        self.assertTrue(any("hermes_tools" in x for x in e["avisos"]))

    def test_busca_que_explota_no_tumba(self):
        def busca(nombre):
            raise ValueError("nombre raro")

        self.assertFalse(entorno(busca_modulo=busca)["modulos"][0]["disponible"])


class ConfigTest(unittest.TestCase):
    def test_configuracion_completa(self):
        nombres = [f["nombre"] for f in entorno()["configuracion"]]
        self.assertEqual(nombres, ["starseed.config.json", "~/.starseed/env", "~/.hermes/.env"])

    def test_sin_config_critica_es_error(self):
        e = entorno(existe=lambda ruta: str(ruta) != CRITICA)
        self.assertEqual(e["estado"], "error")
        self.assertTrue(any("starseed.config.json" in x for x in e["errores"]))

    def test_sin_archivos_de_entorno_solo_avisa(self):
        e = entorno(existe=lambda ruta: str(ruta) == CRITICA)
        self.assertEqual((e["estado"], e["errores"]), ("aviso", []))
        self.assertTrue(any("~/.starseed/env" in x for x in e["avisos"]))


class DiscoTest(unittest.TestCase):
    def test_conversion_a_gib(self):
        d = entorno()["disco"]
        self.assertEqual((d["libre_gib"], d["ok"]), (200.0, True))

    def test_disco_justo_es_error(self):
        e = entorno(lector_disco=lambda ruta: JUSTO)
        self.assertEqual((e["disco"]["ok"], e["estado"]), (False, "error"))
        self.assertTrue(any("GiB libres" in x for x in e["errores"]))


class InformeJsonTest(unittest.TestCase):
    def test_json_legible_con_acentos(self):
        texto = V.informe_json(**dobles(version_python=lambda: (3, 9, 1), busca_modulo=lambda n: None))
        self.assertEqual(json.loads(texto)["estado"], "error")
        self.assertIn("\n  ", texto)  # indent=2, legible
        self.assertIn("mínima", texto)  # acentos intactos (ensure_ascii=False)

    def test_informe_siempre_jsonable(self):
        for caso in (dict(), dict(busca_modulo=lambda n: None), dict(lector_disco=lambda r: JUSTO)):
            json.dumps(entorno(**caso))  # no debe lanzar


class PurezaTest(unittest.TestCase):
    """Invariantes sobre el propio código del módulo: puro y auto-contenido."""

    TEXTO = Path(_ruta).read_text(encoding="utf-8")
    SIN_RED = r"^\s*(?:import|from)\s+(?:socket|urllib|http|requests|httpx|ftplib|smtplib)\b"
    SIN_PROCESOS = r"^\s*(?:import|from)\s+(?:subprocess|git)\b"

    def test_sin_red_ni_procesos_externos(self):
        for patron in (self.SIN_RED, self.SIN_PROCESOS):
            self.assertIsNone(re.search(patron, self.TEXTO, re.MULTILINE))

    def test_no_abre_archivo_de_claves(self):
        self.assertNotIn("open(", self.TEXTO)  # solo existencia; jamás se lee contenido


class MainTest(unittest.TestCase):
    def corre(self, **cambios):
        salida = io.StringIO()
        with contextlib.redirect_stdout(salida):
            return V.main(argv=[], **dobles(**cambios)), salida.getvalue()

    def test_ok_sale_cero_y_escribe_json(self):
        codigo, texto = self.corre()
        self.assertEqual((codigo, json.loads(texto)["estado"]), (0, "ok"))

    def test_error_sale_uno(self):
        self.assertEqual(self.corre(lector_disco=lambda r: JUSTO)[0], 1)

    def test_con_argumentos_pide_uso(self):
        with contextlib.redirect_stdout(io.StringIO()):
            self.assertEqual(V.main(argv=["x"]), 2)


if __name__ == "__main__":
    unittest.main()
