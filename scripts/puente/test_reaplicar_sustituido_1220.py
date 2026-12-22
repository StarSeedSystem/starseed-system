#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""BLQ1220F: Reaplicaciones donde todo está «sustituido por un commit posterior»
se cierran como `no_aplica`; y nunca se crea REAPLICAR para `render_assets_*.tar.gz`.

REAPLICAR-20261206-001153-d1b: el reaplicador dijo dos veces «sustituido por un commit
posterior» para sus 6 archivos, pero la tarea siguió viva: la puerta la rechazó por no tocar
nada y opencode no puede leer la cuarentena. REAPLICAR-20261209-212137 era
`render_assets_scene.blend.tar.gz`, un artefacto de pruebas que ya se puso en cuarentena 3 veces.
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


class ReaplicarSustituido1220Test(unittest.TestCase):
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

    def test_todos_los_archivos_sustituidos_cierra_como_no_aplica(self):
        """Si TODOS los archivos de la cuarentena están 'sustituido por un commit posterior',
        el resultado debe indicar no_aplica con el motivo apropiado."""
        carpeta = self.apartar_ahora()
        # Hacer un commit posterior que cambie el archivo
        self.escribe("app.ts", "const a = 3\n")
        self.git("add", "app.ts")
        self.git("commit", "-q", "-m", "commit posterior")
        sha = self.git("rev-parse", "HEAD").strip()

        resultado = reaplicar.reaplicar_cuarentena(carpeta)

        # Debe indicar ok=True (no es error) pero no_aplica=True
        self.assertTrue(resultado["ok"])
        self.assertFalse(resultado["aplicado"])
        self.assertTrue(resultado.get("no_aplica", False))
        self.assertIn("sustituido por un commit posterior", resultado.get("motivo_no_aplica", ""))
        self.assertEqual(resultado["archivos_ok"], [])
        self.assertEqual(len(resultado["archivos_cambiados"]), 1)
        self.assertEqual(resultado["archivos_cambiados"][0]["commit_posterior"], sha)

    def test_archivo_render_assets_no_genera_reaplicar(self):
        """Archivos con patrón render_assets_*.tar.gz no deben generar reaplicación."""
        # Crear un archivo de prueba render_assets
        self.escribe("render_assets_scene.blend.tar.gz", "contenido binario falso\n")
        self.git("add", "render_assets_scene.blend.tar.gz")
        self.git("commit", "-q", "-m", "añadir artefacto de prueba")

        # Ensuciar el archivo y apartarlo
        self.escribe("render_assets_scene.blend.tar.gz", "contenido modificado\n")
        ahora = time.time()
        with patch.object(time, "time", return_value=ahora + 1000):
            self.assertTrue(apartar.apartar_si_lleva_tiempo())
        carpeta = self.carpeta_cuarentena()

        # El reaplicador debe detectar que es un artefacto y cerrar como no_aplica
        resultado = reaplicar.reaplicar_cuarentena(carpeta)

        self.assertTrue(resultado["ok"])
        self.assertFalse(resultado["aplicado"])
        self.assertTrue(resultado.get("no_aplica", False))
        self.assertIn("artefacto de prueba", resultado.get("motivo_no_aplica", "").lower())

    def test_mixto_algunos_sustituidos_otros_no_sigue_camino_normal(self):
        """Si algunos archivos cambiaron y otros no, sigue el camino normal (bloqueado)."""
        # Crear dos archivos
        self.escribe("app.ts", "const a = 1\n")
        self.escribe("otro.ts", "const b = 1\n")
        self.git("add", ".")
        self.git("commit", "-q", "-m", "dos archivos")

        # Apartar ambos
        self.escribe("app.ts", "const a = 2\n")
        self.escribe("otro.ts", "const b = 2\n")
        ahora = time.time()
        with patch.object(time, "time", return_value=ahora + 1000):
            self.assertTrue(apartar.apartar_si_lleva_tiempo())
        carpeta = self.carpeta_cuarentena()

        # Solo cambiar uno con commit posterior
        self.escribe("app.ts", "const a = 3\n")
        self.git("add", "app.ts")
        self.git("commit", "-q", "-m", "cambiar solo app.ts")

        resultado = reaplicar.reaplicar_cuarentena(carpeta)

        # Debe bloquearse normalmente (no no_aplica), porque no TODOS están sustituidos
        self.assertTrue(resultado["ok"])
        self.assertFalse(resultado["aplicado"])
        self.assertFalse(resultado.get("no_aplica", False))
        self.assertEqual(len(resultado["archivos_cambiados"]), 1)
        self.assertEqual(resultado["archivos_cambiados"][0]["archivo"], "app.ts")
        self.assertIn("otro.ts", resultado["archivos_ok"])


if __name__ == "__main__":
    unittest.main()
