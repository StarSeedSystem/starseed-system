# -*- coding: utf-8 -*-
"""SUP1222F · «Te toca a ti» trae el enlace y el comando de una clave que falla y avisa antes de que caduque.

22-12: la clave de TokenRouter caducó (401 «This API key has expired») y el enjambre se quedó sin TokenRouter. La
tarjeta existía, pero su enlace llevaba a la API y no a la página donde se crea la clave, y nada avisaba antes.
Ninguna prueba sale a la red ni toca claves.
"""
import importlib.util
import io
import json
import os
import subprocess
import tempfile
import unittest
from datetime import datetime

_aqui = os.path.dirname(os.path.abspath(__file__))
_spec = importlib.util.spec_from_file_location("acciones_de_alex_sup1222f", os.path.join(_aqui, "acciones-de-alex.py"))
A = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(A)

ENLACE = "https://www.tokenrouter.com/console/token"
TR_VIVA = {"clave": "tokenrouter", "estado": "ok", "http": 200, "modelo": "x", "variable": "TOKENROUTER_API_KEY"}
TR_401 = dict(TR_VIVA, estado="sin_clave", http=401, mensaje="This API key has expired.")


def _de(acciones, prefijo):
    return [a for a in acciones if a["id"].startswith(prefijo)]


class TestCaducidad(unittest.TestCase):
    def construir(self, pasarelas, **kw):
        return A.construir_acciones(pasarelas, sorted(A.CLAVES_DEL_ENJAMBRE), **kw)

    def test_catalogo_lleva_a_la_pagina_de_claves_y_sabe_cuanto_dura(self):
        info = A._pas.CATALOGO["tokenrouter"]
        self.assertEqual(info["enlace"], ENLACE)
        self.assertEqual(info["dias_clave"], 30)

    def test_clave_caducada_trae_enlace_y_comando(self):
        acc = _de(self.construir([TR_401]), "pasarela-tokenrouter-")
        self.assertEqual([a["id"] for a in acc], ["pasarela-tokenrouter-sin_clave"])
        self.assertEqual(acc[0]["enlace"], ENLACE)
        self.assertIn("guardar-clave.sh TOKENROUTER_API_KEY --ambos", acc[0]["comando"])

    def test_avisa_tres_dias_antes(self):
        g = {"TOKENROUTER_API_KEY": "2026-12-22 16:44"}
        lejos = self.construir([TR_VIVA], guardadas=g, ahora=datetime(2027, 1, 17, 12, 0))
        self.assertEqual(_de(lejos, "pasarela-tokenrouter-"), [])
        cerca = _de(self.construir([TR_VIVA], guardadas=g, ahora=datetime(2027, 1, 19, 10, 0)), "pasarela-tokenrouter-")
        self.assertEqual(len(cerca), 1)
        a = cerca[0]
        self.assertEqual(a["id"], "pasarela-tokenrouter-caduca")
        self.assertIn("21-01-2027", a["titulo"])
        self.assertEqual(a["enlace"], ENLACE)
        self.assertIn("guardar-clave.sh TOKENROUTER_API_KEY --ambos", a["comando"])
        self.assertEqual(a["urgencia"], "media")

    def test_el_ultimo_dia_sube_a_alta(self):
        a = A.accion_caducidad("tokenrouter", A._pas.CATALOGO["tokenrouter"], "TOKENROUTER_API_KEY",
                               "2026-12-22 16:44", ahora=datetime(2027, 1, 21, 9, 0))
        self.assertEqual(a["urgencia"], "alta")

    def test_si_ya_fallo_no_duplica_la_tarjeta(self):
        acc = self.construir([TR_401], guardadas={"TOKENROUTER_API_KEY": "2026-11-01 10:00"},
                             ahora=datetime(2027, 1, 19, 10, 0))
        self.assertEqual([a["id"] for a in _de(acc, "pasarela-tokenrouter-")], ["pasarela-tokenrouter-sin_clave"])

    def test_sin_fecha_o_sin_duracion_no_inventa(self):
        info = A._pas.CATALOGO["tokenrouter"]
        self.assertIsNone(A.accion_caducidad("tokenrouter", info, "TOKENROUTER_API_KEY", None))
        self.assertIsNone(A.accion_caducidad("tokenrouter", info, "TOKENROUTER_API_KEY", "ayer"))
        self.assertIsNone(A.accion_caducidad("groq", A._pas.CATALOGO["groq"], "GROQ_API_KEY", "2020-01-01 00:00"))

    def test_leer_claves_guardadas_tolera_basura(self):
        with tempfile.TemporaryDirectory() as d:
            r = os.path.join(d, "g.json")
            self.assertEqual(A.leer_claves_guardadas(r), {})
            io.open(r, "w").write("[1]")
            self.assertEqual(A.leer_claves_guardadas(r), {})
            io.open(r, "w").write('{"X_KEY": "2026-12-22 16:44"}')
            self.assertEqual(A.leer_claves_guardadas(r), {"X_KEY": "2026-12-22 16:44"})

    def test_guardar_clave_apunta_la_fecha_y_nunca_el_valor(self):
        with tempfile.TemporaryDirectory() as casa:
            os.makedirs(os.path.join(casa, ".starseed"))
            os.makedirs(os.path.join(casa, ".hermes"))
            io.open(os.path.join(casa, ".hermes", ".env"), "w").write('OTRA="1"\n')
            entorno = dict(os.environ, HOME=casa)
            r = subprocess.run(["zsh", os.path.join(_aqui, "guardar-clave.sh"), "PRUEBA_API_KEY"],
                               input="valor-de-prueba-secreto\n", capture_output=True, text=True, env=entorno, timeout=60)
            self.assertEqual(r.returncode, 0, r.stderr)
            self.assertNotIn("valor-de-prueba-secreto", r.stdout + r.stderr)
            g = json.load(open(os.path.join(casa, ".starseed", "claves-guardadas.json")))
            self.assertEqual(list(g), ["PRUEBA_API_KEY"])
            self.assertRegex(g["PRUEBA_API_KEY"], r"^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$")
            self.assertNotIn("valor-de-prueba-secreto", json.dumps(g))


if __name__ == "__main__":
    unittest.main()
