#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Regresión SEG1130G: ninguna prueba automática toca la red de verdad.

1. `entorno_sin_red` bloquea `gh` y `git push`, y deja los tokens vacíos.
2. `es_orden_de_pruebas` distingue una corrida de pruebas de un prompt cualquiera.
3. Ninguna prueba de `scripts/puente` construye un `Medios` real de un director sin simular su
   red (lista blanca corta para las que ya lo hacen bien).
"""
import ast
import os
import subprocess
import tempfile
import unittest

import sin_red_en_pruebas as SIN_RED

AQUI = os.path.dirname(os.path.abspath(__file__))

#: Pruebas que ya usan un `Medios` de director sin salir a la red. Motivo por archivo.
LISTA_BLANCA = {
    "test_autopublicar_ronda_1112.py": "subclase que sobreescribe git/ronda_activa",
    "test_banco_pruebas.py": "subclase que sobreescribe los métodos que usa",
    "test_director_pruebas.py": "Falso sobreescribe todos los métodos de red",
    "test_director_pruebas_android_1130.py": "MockMedios simula gh_json/sh y prueba el bloqueo",
    "test_lider_en_servicios.py": "solo llama a lider(), que lee el arriendo local",
    "test_publicacion_manual_1106.py": "parchea publicando_a_mano antes de usar Medios",
}

METODOS_RED = {"sh", "gh_json", "lanzar", "cancelar_run", "reintentar_run", "publicar_manifiestos"}


def _es_medios(nodo):
    return isinstance(nodo, ast.Attribute) and nodo.attr == "Medios"


def _usos_peligrosos(ruta):
    """Usos de `Medios` de un director sin simular la red: instancias directas o subclases vacías."""
    with open(ruta, encoding="utf-8") as f:
        arbol = ast.parse(f.read(), filename=ruta)
    peligros, subclases = [], {}
    for nodo in ast.walk(arbol):
        if isinstance(nodo, ast.ClassDef):
            for base in nodo.bases:
                if _es_medios(base):
                    subclases[nodo.name] = {i.name for i in nodo.body if isinstance(i, ast.FunctionDef)}
        elif isinstance(nodo, ast.Call) and _es_medios(nodo.func):
            peligros.append(("instancia de Medios en la línea %d" % nodo.lineno))
    for nombre, metodos in subclases.items():
        if not (metodos & METODOS_RED):
            peligros.append(("subclase %s sin simular ningún método de red" % nombre))
    return peligros


class TestEntornoSinRed(unittest.TestCase):
    def test_gh_falla_con_la_frase_de_bloqueo(self):
        env = SIN_RED.entorno_sin_red()
        try:
            r = subprocess.run(["gh", "--version"], env=env, capture_output=True, text=True, timeout=15)
        finally:
            SIN_RED.limpiar_entorno_sin_red(env)
        self.assertNotEqual(r.returncode, 0)
        self.assertIn(SIN_RED.FRASE_BLOQUEO, (r.stdout or "") + (r.stderr or ""))

    def test_git_push_bloqueado(self):
        env = SIN_RED.entorno_sin_red()
        try:
            with tempfile.TemporaryDirectory() as tmp:
                subprocess.run(["git", "init", "-q"], cwd=tmp, capture_output=True)
                r = subprocess.run(["git", "push", "origin", "main"], env=env, cwd=tmp,
                                   capture_output=True, text=True, timeout=15)
                self.assertNotEqual(r.returncode, 0)
                self.assertIn(SIN_RED.FRASE_GIT_PUSH, (r.stdout or "") + (r.stderr or ""))
        finally:
            SIN_RED.limpiar_entorno_sin_red(env)

    def test_tokens_vacios_y_config_vacia(self):
        env = SIN_RED.entorno_sin_red()
        try:
            self.assertEqual(env["GH_TOKEN"], "")
            self.assertEqual(env["GITHUB_TOKEN"], "")
            self.assertEqual(env["GIT_TERMINAL_PROMPT"], "0")
            self.assertEqual(os.listdir(env["GH_CONFIG_DIR"]), [])
        finally:
            SIN_RED.limpiar_entorno_sin_red(env)


class TestEsOrdenDePruebas(unittest.TestCase):
    def test_reconoce_los_corredores(self):
        self.assertTrue(SIN_RED.es_orden_de_pruebas(["python3", "-m", "pytest", "x"]))
        self.assertTrue(SIN_RED.es_orden_de_pruebas(["env", "PYTHONPATH=/x", "python3", "-m", "unittest", "-q", "x"]))
        self.assertTrue(SIN_RED.es_orden_de_pruebas("npx vitest run src/lib"))
        self.assertTrue(SIN_RED.es_orden_de_pruebas(["pytest"]))

    def test_no_confunde_un_prompt_ni_un_mensaje_de_commit(self):
        self.assertFalse(SIN_RED.es_orden_de_pruebas(["opencode", "run", "arregla el pytest"]))
        self.assertFalse(SIN_RED.es_orden_de_pruebas(["git", "commit", "-m", "pytest"]))


class TestNingunaPruebaUsaMediosReal(unittest.TestCase):
    def test_medios_de_director_sin_simular_red(self):
        fallos = []
        for nombre in sorted(os.listdir(AQUI)):
            if not (nombre.startswith("test_") and nombre.endswith(".py")) or nombre in LISTA_BLANCA:
                continue
            for que in _usos_peligrosos(os.path.join(AQUI, nombre)):
                fallos.append("%s: %s" % (nombre, que))
        self.assertEqual(fallos, [], "Medios real sin simular la red:\n" + "\n".join(fallos))


if __name__ == "__main__":
    unittest.main()
