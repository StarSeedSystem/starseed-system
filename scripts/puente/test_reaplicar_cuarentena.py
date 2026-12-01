#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Pruebas de reaplicar_cuarentena.py (REA1130Q).

El caso real: el 29-11 se apartó `aparatos-1128.json` a cuarentena y el 30-11 un
commit posterior puso el id de Maggaphone; la reaplicación lo volvió a null. La
regla: antes de reaplicar cada archivo se compara su contenido en HEAD con el
que tenía al apartarlo. Si cambió después, NO se reaplica y se avisa en el canal.
"""
import json
import os
import shutil
import subprocess
import sys
import tempfile
import time
import unittest
from unittest.mock import patch

PUENTE = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "puente")
if PUENTE not in sys.path:
    sys.path.insert(0, PUENTE)

import apartar_arbol_sucio as A
import reaplicar_cuarentena as R


class ReaplicarCuarentenaTest(unittest.TestCase):
    """Repositorio git temporal: apartar, commit posterior y reaplicar."""

    def setUp(self):
        self.raiz = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, self.raiz, ignore_errors=True)
        self.git("init", "-q", "-b", "main")
        self.git("config", "user.email", "prueba@example.invalid")
        self.git("config", "user.name", "Prueba")
        self.escribe("app.ts", "const a = 1\n")
        self.escribe(".gitignore", "starseed_memory_root/\n.starseed/\n")
        self.git("add", ".")
        self.git("commit", "-q", "-m", "inicio")

        self.cuarentena_base = os.path.join(self.raiz, ".starseed", "cuarentena")
        self.canal = os.path.join(self.raiz, "starseed_memory_root", "mando", "canal.jsonl")
        self.cerrojo = os.path.join(self.raiz, ".starseed", "cerrojos", "integrar.lock")
        for nombre, valor in (
            ("ROOT", self.raiz),
            ("CUARENTENA_BASE", self.cuarentena_base),
            ("CANAL", self.canal),
            ("CERROJO_INTEGRAR", self.cerrojo),
        ):
            parche = patch.object(A, nombre, valor)
            parche.start()
            self.addCleanup(parche.stop)
        parche = patch.object(time, "sleep", return_value=None)
        parche.start()
        self.addCleanup(parche.stop)

    def git(self, *args):
        return subprocess.run(["git", *args], cwd=self.raiz, check=True,
                              capture_output=True, text=True).stdout

    def escribe(self, ruta, texto):
        destino = os.path.join(self.raiz, ruta)
        os.makedirs(os.path.dirname(destino) or self.raiz, exist_ok=True)
        with open(destino, "w", encoding="utf-8") as f:
            f.write(texto)

    def leer(self, ruta):
        with open(os.path.join(self.raiz, ruta), encoding="utf-8") as f:
            return f.read()

    def apartar_app(self, contenido_sucio="const a = 2\n"):
        """Escribe app.ts sucio, lo aparta y devuelve la carpeta de cuarentena."""
        self.escribe("app.ts", contenido_sucio)
        with patch.object(time, "time", return_value=time.time() + 1000):
            self.assertTrue(A.apartar_si_lleva_tiempo())
        carpetas = [d for d in os.listdir(self.cuarentena_base)
                    if os.path.isdir(os.path.join(self.cuarentena_base, d))]
        self.assertEqual(len(carpetas), 1)
        return os.path.join(self.cuarentena_base, carpetas[0])

    def leer_manifiesto(self, carpeta):
        with open(os.path.join(carpeta, "MANIFIESTO.json"), encoding="utf-8") as f:
            return json.load(f)

    def lineas_canal(self):
        if not os.path.exists(self.canal):
            return []
        with open(self.canal, encoding="utf-8") as f:
            return f.read().splitlines()

    def test_huella_es_estable_y_distingue(self):
        self.assertEqual(R.huella(b"uno\n"), R.huella(b"uno\n"))
        self.assertNotEqual(R.huella(b"uno\n"), R.huella(b"dos\n"))

    def test_el_manifiesto_guarda_la_huella_del_head_al_apartar(self):
        carpeta = self.apartar_app()
        manifiesto = self.leer_manifiesto(carpeta)
        entrada = manifiesto["archivos"][0]
        self.assertEqual(entrada["ruta"], "app.ts")
        self.assertEqual(entrada["huella_head"], R.huella(b"const a = 1\n"))

    def test_reaplica_cuando_head_no_cambio(self):
        carpeta = self.apartar_app()
        resultado = R.reaplicar(carpeta, raiz=self.raiz)
        self.assertEqual(resultado["reaplicados"], ["app.ts"])
        self.assertEqual(resultado["sustituidos"], [])
        self.assertEqual(self.leer("app.ts"), "const a = 2\n")

    def test_no_reaplica_si_un_commit_posterior_cambio_el_archivo(self):
        carpeta = self.apartar_app()
        self.escribe("app.ts", "const a = 3\n")
        self.git("add", "app.ts")
        self.git("commit", "-q", "-m", "posterior: app.ts ya vale 3")
        resultado = R.reaplicar(carpeta, raiz=self.raiz)
        self.assertEqual(resultado["reaplicados"], [])
        self.assertEqual(len(resultado["sustituidos"]), 1)
        self.assertEqual(resultado["sustituidos"][0]["ruta"], "app.ts")
        self.assertRegex(resultado["sustituidos"][0]["sha"], r"^[0-9a-f]{7,40}$")
        self.assertEqual(self.leer("app.ts"), "const a = 3\n")

    def test_avisa_en_el_canal_al_no_reaplicar(self):
        carpeta = self.apartar_app()
        self.escribe("app.ts", "const a = 3\n")
        self.git("add", "app.ts")
        self.git("commit", "-q", "-m", "posterior")
        sha = self.git("rev-parse", "--short", "HEAD").strip()
        R.reaplicar(carpeta, raiz=self.raiz)
        avisos = [l for l in self.lineas_canal() if "sustituido por un commit posterior" in l]
        self.assertEqual(len(avisos), 1)
        self.assertIn(sha, avisos[0])
        self.assertIn("app.ts", avisos[0])

    def test_no_reaplica_archivo_borrado_por_un_commit_posterior(self):
        carpeta = self.apartar_app()
        self.git("rm", "-q", "app.ts")
        self.git("commit", "-q", "-m", "posterior: se borra app.ts")
        resultado = R.reaplicar(carpeta, raiz=self.raiz)
        self.assertEqual(resultado["reaplicados"], [])
        self.assertEqual(resultado["sustituidos"][0]["ruta"], "app.ts")
        self.assertFalse(os.path.exists(os.path.join(self.raiz, "app.ts")))


    def test_anota_la_reaplicacion_en_la_carpeta_de_cuarentena(self):
        carpeta = self.apartar_app()
        self.escribe("app.ts", "const a = 3\n")
        self.git("add", "app.ts")
        self.git("commit", "-q", "-m", "posterior")
        R.reaplicar(carpeta, raiz=self.raiz)
        with open(os.path.join(carpeta, "REAPLICACION.json"), encoding="utf-8") as f:
            anotado = json.load(f)
        self.assertEqual(anotado["reaplicados"], [])
        self.assertIn("sustituido por un commit posterior",
                      anotado["sustituidos"][0]["nota"])


if __name__ == "__main__":
    unittest.main()
