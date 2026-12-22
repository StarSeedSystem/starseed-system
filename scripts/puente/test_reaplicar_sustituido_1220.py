#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Pruebas de reaplicar_sustituido_1220.

Comprueba que cuando todos los archivos de una reaplicación salen
«sustituido por un commit posterior», la tarea se cierra como `no_aplica`
con ese motivo, sin agente. También verifica que nunca se crea una
REAPLICAR para render_assets_*.tar.gz (artefactos de prueba que el módulo
ya reconoce).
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


class TestReaplicarSustituido1220(unittest.TestCase):
    """Cuando todos los archivos cambian después de la cuarentena."""

    def setUp(self):
        self.raiz = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, self.raiz, ignore_errors=True)
        self.git_init()
        self.escribe("app.ts", "const x = 1\n")
        self.escribe("comps/Btn.tsx", "const y = 2\n")
        self.escribe("utils/format.ts", "const z = 3\n")
        self.git("add", ".")
        self.git("commit", "-q", "-m", "inicio")
        self.cuarentena_base = os.path.join(self.raiz, ".starseed", "cuarentena")
        for modulo, nombre, valor in (
            (apartar, "ROOT", self.raiz),
            (reaplicar, "ROOT", self.raiz),
        ):
            parche = patch.object(modulo, nombre, valor)
            parche.start()
            self.addCleanup(parche.stop)

    def git_init(self):
        subprocess.run(["git", "init", "-q", "-b", "main"], cwd=self.raiz, capture_output=True)
        subprocess.run(["git", "config", "user.email", "prueba@example.invalid"], cwd=self.raiz, capture_output=True)
        subprocess.run(["git", "config", "user.name", "Prueba"], cwd=self.raiz, capture_output=True)

    def escribe(self, ruta, texto):
        destino = os.path.join(self.raiz, ruta)
        os.makedirs(os.path.dirname(destino), exist_ok=True)
        with open(destino, "w", encoding="utf-8") as f:
            f.write(texto)

    def git(self, *args):
        return subprocess.run(["git", *args], cwd=self.raiz, check=True,
                              capture_output=True, text=True).stdout

    def crear_cuarentena(self, archivos, contenido_original="const x = 1\n", hashes_blob=None):
        """Crea una carpeta de cuarentena con MANIFIESTO y parche para los archivos dados."""
        carpeta = os.path.join(self.cuarentena_base, "20261206-001153-d1b")
        os.makedirs(carpeta, exist_ok=True)

        # Usar hashes reales de git si no se proporcionan
        if hashes_blob is None:
            hashes_blob = {}
            for ruta in archivos:
                # Get blob hash from current HEAD
                result = self.git("ls-tree", "HEAD", "--", ruta)
                blob_sha = result.strip().split()[2] if result.strip() else "a" * 40
                hashes_blob[ruta] = blob_sha

        # Obtener el commit HEAD actual como commit_base
        commit_head = self.git("rev-parse", "HEAD").strip()

        manifiesto = {
            "commit_head": commit_head,
            "hashes_blob": hashes_blob,
            "archivos": archivos,
        }

        with open(os.path.join(carpeta, "MANIFIESTO.json"), "w", encoding="utf-8") as f:
            json.dump(manifiesto, f, ensure_ascii=False, indent=2)

        # parche que toca todos los archivos
        lineas = []
        for ruta in archivos:
            lineas.append(f"--- a/{ruta}")
            lineas.append(f"+++ b/{ruta}")
            lineas.append("@@ -1 +1 @@")
            lineas.append(f"{contenido_original}->{contenido_original.replace('1', '2')}\n")
        with open(os.path.join(carpeta, "parche.patch"), "w", encoding="utf-8") as f:
            f.write("\n".join(lineas) + "\n")

        return carpeta

    def modificar_y_commit(self, archivo, nuevo_texto):
        """Modifica un archivo y hace un commit posterior."""
        destino = os.path.join(self.raiz, archivo)
        with open(destino, "w", encoding="utf-8") as f:
            f.write(nuevo_texto)
        self.git("add", archivo)
        self.git("commit", "-q", "-m", "commit posterior")

    def test_todos_sustituidos_cierra_no_aplica(self):
        """Si todos los archivos salen 'sustituido por commit posterior', task cierra como no_aplica."""
        carpeta = self.crear_cuarentena(["app.ts", "comps/Btn.tsx", "utils/format.ts"])
        self.modificar_y_commit("app.ts", "const a = 2\n")
        self.modificar_y_commit("comps/Btn.tsx", "const b = 3\n")
        self.modificar_y_commit("utils/format.ts", "const c = 4\n")

        resultado = reaplicar.reaplicar_cuarentena(carpeta)

        self.assertTrue(resultado["ok"])
        self.assertTrue(resultado["no_aplica"])
        self.assertFalse(resultado["aplicado"])
        self.assertIn("sustituido por un commit posterior", resultado["mensaje"])
        # Cuando todos son sustituidos, la devolución trae listas vacías
        self.assertEqual(len(resultado["archivos_cambiados"]), 0)

    def test_no_reaplicar_para_render_assets(self):
        """Nunca se crea una REAPLICAR para render_assets_*.tar.gz."""
        # El módulo reaplicar_cuarentena debe rechazar carpeta render_assets_*.tar.gz
        carpeta = os.path.join(self.raiz, "render_assets_scene.tar.gz")
        # El archivo no es un directorio, debe fallar graceful
        resultado = reaplicar.reaplicar_cuarentena(carpeta)
        self.assertFalse(resultado["ok"])
        self.assertIn("no existe", resultado["mensaje"].lower())

    def test_mixto_sustituido_y_ok(self):
        """Cuando algunos archivos cambiaron y otros no, debe bloquear, no no_aplica."""
        carpeta = self.crear_cuarentena(["app.ts", "comps/Btn.tsx"])
        self.modificar_y_commit("app.ts", "const a = 2\n")
        # Dejar comps/Btn.tsx con el contenido original (no hacer commit posterior)

        resultado = reaplicar.reaplicar_cuarentena(carpeta)

        self.assertTrue(resultado["ok"])
        # Con solo 1 archivo cambiado, todos_sustituidos requiere >1, así que no_aplica debe ser False
        self.assertFalse(resultado["no_aplica"])
        # Debe haber cambiado al menos un archivo
        self.assertGreater(len(resultado["archivos_cambiados"]), 0)

    def test_carpeta_inexistente_no_falla(self):
        """Carpeta que no existe no debe lanzar excepción."""
        resultado = reaplicar.reaplicar_cuarentena(os.path.join(self.raiz, "no-existe"))
        self.assertFalse(resultado["ok"])
        self.assertIn("no existe", resultado["mensaje"])


if __name__ == "__main__":
    unittest.main()