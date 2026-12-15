#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Pruebas del verificador de main en Colab. Nada sale a la red: el trabajo de Colab es simulado
y la raíz es una carpeta temporal."""
import json
import os
import re
import sys
import tempfile
import time
import unittest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import colab_verificador as CV  # noqa: E402
import medio_colab  # noqa: E402

SHA = "8c6bb93326" + "a" * 30
AHORA = 1_800_000_000.0

BUENA = {"sha": SHA, "tsc": {"errores": 0, "primeros": []},
         "vitest": {"archivos": 12, "pasan": 1520, "fallan": 3, "primeros": ["a.test.ts :: x", "b.test.ts :: y", "c :: z"]},
         "pasos": {}, "error": "", "segundos": 900.0}


def trabajo_falso(salida="", ok=True, motivo="", segundos=42):
    llamadas = []

    def f(codigo, gpu=True, tope_s=0, **k):
        llamadas.append({"codigo": codigo, "gpu": gpu, "tope_s": tope_s})
        return {"ok": ok, "salida": salida, "segundos": segundos, "gpu": False, "motivo": motivo}
    f.llamadas = llamadas
    return f


class CodigoTest(unittest.TestCase):
    def test_pasa_revisar_codigo_y_lleva_el_sha(self):
        c = CV.codigo_trabajo(SHA)
        self.assertEqual(medio_colab.revisar_codigo(c), "")
        self.assertIn(SHA, c)
        self.assertIn("npm", c)
        self.assertIn("--max-old-space-size=16384", c)
        self.assertIn("--outputFile=/tmp/vitest.json", c)
        self.assertIn("/content/mg_resultado.json", c)
        compile(c, "colab", "exec")

    def test_sin_credenciales(self):
        c = CV.codigo_trabajo(SHA)
        self.assertNotRegex(c, r"(?i)token|secret|password|api[_-]?key|bearer|ya29\.|COLAB_ACCESS")
        self.assertIn("https://github.com/StarSeedSystem/starseed-system.git", c)
        self.assertNotRegex(c, r"https://[^/\s]*@")

    def test_sha_invalido(self):
        for malo in ("", "x; rm -rf /", "zzzzzzz", "abc"):
            with self.assertRaises(ValueError):
                CV.codigo_trabajo(malo)


class ParseoTest(unittest.TestCase):
    def test_buena(self):
        salida = "ruido\n" + json.dumps(BUENA) + "\n"
        self.assertEqual(CV.interpretar_salida(salida)["vitest"]["pasan"], 1520)

    def test_toma_la_ultima(self):
        otra = dict(BUENA, sha="otro")
        self.assertEqual(CV.interpretar_salida(json.dumps(BUENA) + "\n" + json.dumps(otra))["sha"], "otro")

    def test_mala_y_vacia(self):
        self.assertIsNone(CV.interpretar_salida("{no es json\nsolo texto"))
        self.assertIsNone(CV.interpretar_salida('{"otra": 1}'))
        self.assertIsNone(CV.interpretar_salida(""))
        self.assertIsNone(CV.interpretar_salida(None))


class EjecutarTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.raiz = self.tmp.name

    def tearDown(self):
        self.tmp.cleanup()

    def test_escribe_estado_e_historial(self):
        f = trabajo_falso(json.dumps(BUENA))
        r = CV.ejecutar(sha=SHA, raiz=self.raiz, ahora=AHORA, correr_trabajo=f)
        self.assertFalse(r["ok"])  # 3 pruebas fallan
        self.assertIn("3 prueba", r["motivo"])
        self.assertEqual(f.llamadas[0]["gpu"], False)
        self.assertEqual(f.llamadas[0]["tope_s"], 3600)
        v = CV.leer_verificacion(self.raiz)
        self.assertEqual(v["sha"], SHA)
        self.assertEqual(v["tsc"]["errores"], 0)
        self.assertEqual(v["vitest"]["fallan"], 3)
        self.assertEqual(v["segundos"], 42)
        self.assertFalse([n for n in os.listdir(os.path.dirname(CV.ruta_verificacion(self.raiz))) if n.endswith(".tmp")])
        t = CV.leer_trabajos(self.raiz)
        self.assertEqual(len(t), 1)
        self.assertEqual((t[0]["tipo"], t[0]["sha"], t[0]["ok"]), ("verificacion-main", SHA, False))
        self.assertFalse(CV.cerrojo_activo(self.raiz, AHORA))

    def test_todo_verde(self):
        verde = dict(BUENA, vitest={"archivos": 5, "pasan": 10, "fallan": 0, "primeros": []})
        r = CV.ejecutar(sha=SHA, raiz=self.raiz, ahora=AHORA, correr_trabajo=trabajo_falso(json.dumps(verde)))
        self.assertTrue(r["ok"])
        self.assertIn("tsc 0 · vitest 10/10", CV.texto_ultima(self.raiz, AHORA + 7200))
        self.assertIn("hace 2 h", CV.texto_ultima(self.raiz, AHORA + 7200))

    def test_error_de_colab_no_lanza(self):
        r = CV.ejecutar(sha=SHA, raiz=self.raiz, ahora=AHORA,
                        correr_trabajo=trabajo_falso("", ok=False, motivo="falta la sesión de Google"))
        self.assertFalse(r["ok"])
        self.assertIn("falta la sesión", r["motivo"])
        self.assertIn("no se pudo verificar", CV.texto_ultima(self.raiz, AHORA))

    def test_salida_vacia_y_excepcion(self):
        r = CV.ejecutar(sha=SHA, raiz=self.raiz, ahora=AHORA, correr_trabajo=trabajo_falso("basura"))
        self.assertFalse(r["ok"])
        self.assertIn("sin el resultado", r["motivo"])

        def roto(*a, **k):
            raise RuntimeError("boom")
        r = CV.ejecutar(sha=SHA, forzar=True, raiz=self.raiz, ahora=AHORA + 1, correr_trabajo=roto)
        self.assertFalse(r["ok"])
        self.assertFalse(CV.cerrojo_activo(self.raiz, AHORA + 1))

    def test_error_dentro_de_colab(self):
        d = dict(BUENA, tsc=None, vitest=None, error="npm ci falló: x")
        r = CV.ejecutar(sha=SHA, raiz=self.raiz, ahora=AHORA, correr_trabajo=trabajo_falso(json.dumps(d)))
        self.assertFalse(r["ok"])
        self.assertIn("npm ci", r["motivo"])
        self.assertIsNone(r["tsc"]["errores"])

    def test_sin_sha(self):
        r = CV.ejecutar(raiz=self.raiz, ahora=AHORA, leer_sha=lambda raiz: "", correr_trabajo=trabajo_falso())
        self.assertFalse(r["ok"])
        self.assertIn("commit", r["motivo"])

    def test_no_corre_si_no_debe(self):
        CV.ejecutar(sha=SHA, raiz=self.raiz, ahora=AHORA, correr_trabajo=trabajo_falso(json.dumps(BUENA)))
        f = trabajo_falso(json.dumps(BUENA))
        r = CV.ejecutar(sha=SHA, raiz=self.raiz, ahora=AHORA + 60, correr_trabajo=f)
        self.assertEqual(f.llamadas, [])
        self.assertIn("no corrió", r["motivo"])


class DebeCorrerTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.raiz = self.tmp.name

    def tearDown(self):
        self.tmp.cleanup()

    def test_primera_vez(self):
        si, motivo = CV.debe_correr(SHA, raiz=self.raiz, ahora=AHORA)
        self.assertTrue(si, motivo)

    def test_sha_repetido(self):
        CV.guardar_verificacion(dict(BUENA, cuando="2026-12-14T10:00:00Z"), self.raiz)
        si, motivo = CV.debe_correr(SHA, raiz=self.raiz, ahora=AHORA)
        self.assertFalse(si)
        self.assertIn("ya está verificado", motivo)
        self.assertTrue(CV.debe_correr(SHA, forzar=True, raiz=self.raiz, ahora=AHORA)[0])

    def test_menos_de_tres_horas(self):
        CV.anotar_trabajo({"tipo": "verificacion-main", "sha": "otro1234", "t": AHORA - 3600, "ok": True}, self.raiz)
        si, motivo = CV.debe_correr(SHA, raiz=self.raiz, ahora=AHORA)
        self.assertFalse(si)
        self.assertIn("3 h", motivo)
        self.assertTrue(CV.debe_correr(SHA, forzar=True, raiz=self.raiz, ahora=AHORA)[0])
        self.assertTrue(CV.debe_correr(SHA, raiz=self.raiz, ahora=AHORA + 3 * 3600)[0])

    def test_sha_nuevo_con_resultado_viejo(self):
        CV.guardar_verificacion(dict(BUENA, sha="1" * 40), self.raiz)
        self.assertTrue(CV.debe_correr(SHA, raiz=self.raiz, ahora=AHORA)[0])

    def test_lee_sha_de_main(self):
        si, _ = CV.debe_correr(raiz=self.raiz, ahora=AHORA, leer_sha=lambda raiz: SHA)
        self.assertTrue(si)
        si, motivo = CV.debe_correr(raiz=self.raiz, ahora=AHORA, leer_sha=lambda raiz: "")
        self.assertFalse(si)

    def test_cerrojo_vivo_impide_hasta_forzando(self):
        ahora = time.time()
        self.assertTrue(CV.tomar_cerrojo(self.raiz, ahora))
        si, motivo = CV.debe_correr(SHA, forzar=True, raiz=self.raiz, ahora=ahora + 60)
        self.assertFalse(si)
        self.assertIn("en marcha", motivo)


class CerrojoTest(unittest.TestCase):
    def test_un_solo_dueno_y_caducidad(self):
        with tempfile.TemporaryDirectory() as raiz:
            self.assertTrue(CV.tomar_cerrojo(raiz, time.time()))
            self.assertFalse(CV.tomar_cerrojo(raiz, time.time()))
            ruta = CV.ruta_cerrojo(raiz)
            viejo = time.time() - 2 * 3600 - 60
            os.utime(ruta, (viejo, viejo))
            self.assertFalse(CV.cerrojo_activo(raiz))
            self.assertTrue(CV.tomar_cerrojo(raiz))
            CV.soltar_cerrojo(raiz)
            self.assertFalse(os.path.exists(ruta))


class LanzarTest(unittest.TestCase):
    def test_popen_desacoplado(self):
        vistas = {}

        class P:
            pid = 77

        def popen(cmd, **kw):
            vistas["cmd"], vistas["kw"] = cmd, kw
            return P()
        old = CV.REGISTRO_LANZADOR
        with tempfile.TemporaryDirectory() as d:
            CV.REGISTRO_LANZADOR = os.path.join(d, "colab.log")
            try:
                self.assertEqual(CV.lanzar_en_segundo_plano(d, popen), 77)
            finally:
                CV.REGISTRO_LANZADOR = old
        self.assertTrue(vistas["kw"]["start_new_session"])
        self.assertEqual(vistas["cmd"][-1], "ejecutar")


if __name__ == "__main__":
    unittest.main()
