#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Pruebas de reaplicar_cuarentena.py — reaplicación segura de parches (REA1130Q).

La regla: una reaplicación nunca puede deshacer un commit posterior. Antes de
aplicar se compara la huella (blob) de cada archivo en HEAD con la que tenía al
apartarse; si cambió, no se toca y se anota «sustituido por un commit posterior
<sha>». Repositorio temporal, sin GitHub ni credenciales.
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

import apartar_arbol_sucio as apartar
import reaplicar_cuarentena as reaplicar


class ReaplicarCuarentenaTest(unittest.TestCase):
    """Repositorio git real y temporal: apartar → commit posterior → reaplicar."""

    def setUp(self):
        self.raiz = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, self.raiz, ignore_errors=True)
        self.git("init", "-q", "-b", "main")
        self.git("config", "user.email", "prueba@example.invalid")
        self.git("config", "user.name", "Prueba")
        self.escribe("app.ts", "const a = 1\n")
        self.escribe(".gitignore", "starseed_memory_root/\n.starseed/\n")
        for ruta in ("enjambre/colas/LEEME.md", "memory/README.md", "src/lib/base.ts"):
            self.escribe(ruta, "x\n")
        self.git("add", ".")
        self.git("commit", "-q", "-m", "inicio")
        self.cuarentena_base = os.path.join(self.raiz, ".starseed", "cuarentena")
        self.canal_path = os.path.join(self.raiz, "starseed_memory_root", "mando", "canal.jsonl")
        self.cerrojo = os.path.join(self.raiz, ".starseed", "cerrojos", "integrar.lock")
        for modulo, nombre, valor in (
            (apartar, "ROOT", self.raiz),
            (reaplicar, "ROOT", self.raiz),
            (apartar, "CUARENTENA_BASE", self.cuarentena_base),
            (apartar, "CANAL", self.canal_path),
            (reaplicar, "CANAL", self.canal_path),
            (apartar, "CERROJO_INTEGRAR", self.cerrojo),
        ):
            parche = patch.object(modulo, nombre, valor)
            parche.start()
            self.addCleanup(parche.stop)

    def git(self, *args):
        return subprocess.run(["git", *args], cwd=self.raiz, check=True,
                              capture_output=True, text=True).stdout

    def escribe(self, ruta, texto):
        destino = os.path.join(self.raiz, ruta)
        os.makedirs(os.path.dirname(destino), exist_ok=True)
        with open(destino, "w", encoding="utf-8") as f:
            f.write(texto)

    def leer(self, ruta):
        with open(os.path.join(self.raiz, ruta), encoding="utf-8") as f:
            return f.read()

    def apartar_ahora(self):
        """Ensuciar app.ts y apartarlo como si llevara >15 min."""
        self.escribe("app.ts", "const a = 2\n")
        ahora = time.time()
        with patch.object(time, "time", return_value=ahora + 1000):
            self.assertTrue(apartar.apartar_si_lleva_tiempo())
        return self.carpeta_cuarentena()

    def carpeta_cuarentena(self):
        carpetas = [d for d in os.listdir(self.cuarentena_base)
                    if os.path.isdir(os.path.join(self.cuarentena_base, d))]
        self.assertEqual(len(carpetas), 1)
        return os.path.join(self.cuarentena_base, carpetas[0])

    def leer_manifiesto(self, carpeta):
        with open(os.path.join(carpeta, "MANIFIESTO.json"), encoding="utf-8") as f:
            return json.load(f)

    def leer_canal(self):
        if not os.path.exists(self.canal_path):
            return []
        with open(self.canal_path, encoding="utf-8") as f:
            return [json.loads(l) for l in f.read().splitlines() if l.strip()]

    def test_manifiesto_guarda_huella_de_cada_archivo(self):
        carpeta = self.apartar_ahora()
        hashes = self.leer_manifiesto(carpeta)["hashes_blob"]
        self.assertEqual(len(hashes["app.ts"]), 40)
        self.assertNotEqual(hashes["app.ts"], "")

    def test_reaplica_cuando_el_archivo_no_cambio(self):
        carpeta = self.apartar_ahora()
        resultado = reaplicar.reaplicar_cuarentena(carpeta)
        self.assertTrue(resultado["ok"])
        self.assertTrue(resultado["aplicado"])
        self.assertIn("app.ts", resultado["archivos_ok"])
        self.assertIn("const a = 2", self.leer("app.ts"))

    def test_no_reaplica_si_hubo_commit_posterior(self):
        carpeta = self.apartar_ahora()
        self.escribe("app.ts", "const a = 3\n")
        self.git("add", "app.ts")
        self.git("commit", "-q", "-m", "commit posterior")
        sha = self.git("rev-parse", "HEAD").strip()

        resultado = reaplicar.reaplicar_cuarentena(carpeta)

        self.assertTrue(resultado["ok"])
        self.assertFalse(resultado["aplicado"])
        self.assertEqual(resultado["archivos_ok"], [])
        cambiado = resultado["archivos_cambiados"][0]
        self.assertEqual(cambiado["archivo"], "app.ts")
        self.assertEqual(cambiado["commit_posterior"], sha)
        self.assertIn("sustituido por un commit posterior", cambiado["nota"])
        self.assertIn("const a = 3", self.leer("app.ts"))
        self.assertNotIn("const a = 2", self.leer("app.ts"))
        avisos = [m for m in self.leer_canal()
                  if m.get("tipo") == "aviso" and "sustituido por un commit posterior" in m.get("texto", "")]
        self.assertEqual(len(avisos), 1)

    def test_no_reaplica_archivo_nuevo_creado_despues(self):
        self.escribe("nuevo.txt", "de la cuarentena\n")
        ahora = time.time()
        with patch.object(time, "time", return_value=ahora + 1000):
            self.assertTrue(apartar.apartar_si_lleva_tiempo())
        carpeta = self.carpeta_cuarentena()
        self.escribe("nuevo.txt", "de un commit posterior\n")
        self.git("add", "nuevo.txt")
        self.git("commit", "-q", "-m", "commit posterior crea el archivo")

        resultado = reaplicar.reaplicar_cuarentena(carpeta)

        self.assertFalse(resultado["aplicado"])
        self.assertEqual(resultado["archivos_cambiados"][0]["archivo"], "nuevo.txt")
        self.assertIn("de un commit posterior", self.leer("nuevo.txt"))

    def test_cuarentena_antigua_sin_huellas_usa_el_commit_de_origen(self):
        carpeta = self.apartar_ahora()
        manifiesto = self.leer_manifiesto(carpeta)
        del manifiesto["hashes_blob"]
        with open(os.path.join(carpeta, "MANIFIESTO.json"), "w", encoding="utf-8") as f:
            json.dump(manifiesto, f, ensure_ascii=False, indent=2)
        self.escribe("app.ts", "const a = 3\n")
        self.git("add", "app.ts")
        self.git("commit", "-q", "-m", "commit posterior")

        resultado = reaplicar.reaplicar_cuarentena(carpeta)

        self.assertFalse(resultado["aplicado"])
        self.assertIn("const a = 3", self.leer("app.ts"))

    def test_carpeta_inexistente_no_falla(self):
        resultado = reaplicar.reaplicar_cuarentena(os.path.join(self.raiz, "no-existe"))
        self.assertFalse(resultado["ok"])
        self.assertIn("no existe", resultado["mensaje"])

    def test_parche_vacio_no_hace_nada(self):
        carpeta = os.path.join(self.cuarentena_base, "20261129-220700")
        os.makedirs(carpeta)
        with open(os.path.join(carpeta, "parche.patch"), "w", encoding="utf-8") as f:
            f.write("")
        with open(os.path.join(carpeta, "MANIFIESTO.json"), "w", encoding="utf-8") as f:
            json.dump({"commit_head": "abc123", "archivos": []}, f)

        resultado = reaplicar.reaplicar_cuarentena(carpeta)

        self.assertTrue(resultado["ok"])
        self.assertFalse(resultado["aplicado"])
        self.assertIn("vacío", resultado["mensaje"])


if __name__ == "__main__":
    unittest.main()
