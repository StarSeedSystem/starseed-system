#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Pruebas de reaplicar_cuarentena.py — reaplicación segura de parches de cuarentena (REA1130Q).

Verifica que:
1. La cuarentena guarda hashes blob en MANIFIESTO.json
2. Reaplicar funciona cuando los archivos no cambiaron
3. Reaplicar se bloquea cuando un archivo cambió después (commit posterior)
4. Se anota "sustituido por un commit posterior <sha>" y avisa en el canal
"""
import contextlib
import json
import os
import shutil
import subprocess
import sys
import tempfile
import time
import unittest
from unittest.mock import patch, MagicMock

PUENTE = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "puente")
if PUENTE not in sys.path:
    sys.path.insert(0, PUENTE)

import apartar_arbol_sucio as modulo_apartar
import reaplicar_cuarentena as modulo_reaplicar


class ReaplicarCuarentenaTest(unittest.TestCase):
    """Pruebas con repositorio git real y temporal. No toca el repo de verdad."""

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
        # Parchear ROOT de ambos módulos
        self.parche_root_apartar = patch.object(modulo_apartar, "ROOT", self.raiz)
        self.parche_root_apartar.start()
        self.addCleanup(self.parche_root_apartar.stop)
        self.parche_root_reaplicar = patch.object(modulo_reaplicar, "ROOT", self.raiz)
        self.parche_root_reaplicar.start()
        self.addCleanup(self.parche_root_reaplicar.stop)
        # Parchear directorio de cuarentena (solo para apartar_arbol_sucio)
        self.cuarentena_base = os.path.join(self.raiz, ".starseed", "cuarentena")
        self.parche_cuarentena_apartar = patch.object(modulo_apartar, "CUARENTENA_BASE", self.cuarentena_base)
        self.parche_cuarentena_apartar.start()
        self.addCleanup(self.parche_cuarentena_apartar.stop)
        # Parchear canal
        self.canal_path = os.path.join(self.raiz, "starseed_memory_root", "mando", "canal.jsonl")
        self.parche_canal_apartar = patch.object(modulo_apartar, "CANAL", self.canal_path)
        self.parche_canal_apartar.start()
        self.addCleanup(self.parche_canal_apartar.stop)
        self.parche_canal_reaplicar = patch.object(modulo_reaplicar, "CANAL", self.canal_path)
        self.parche_canal_reaplicar.start()
        self.addCleanup(self.parche_canal_reaplicar.stop)
        # Parchear cerrojo integrar
        self.cerrojo_path = os.path.join(self.raiz, ".starseed", "cerrojos", "integrar.lock")
        self.parche_cerrojo = patch.object(modulo_apartar, "CERROJO_INTEGRAR", self.cerrojo_path)
        self.parche_cerrojo.start()
        self.addCleanup(self.parche_cerrojo.stop)
        # Evitar sleeps reales en pruebas
        self.parche_time = patch.object(time, "sleep", return_value=None)
        self.parche_time.start()
        self.addCleanup(self.parche_time.stop)

    def git(self, *args):
        return subprocess.run(["git", *args], cwd=self.raiz, check=True,
                              capture_output=True, text=True).stdout

    def escribe(self, ruta, texto):
        destino = os.path.join(self.raiz, ruta)
        os.makedirs(os.path.dirname(destino), exist_ok=True)
        with open(destino, "w", encoding="utf-8") as f:
            f.write(texto)

    def sucio(self):
        return self.git("status", "--porcelain")

    def leer_manifiesto(self, carpeta):
        ruta = os.path.join(carpeta, "MANIFIESTO.json")
        if not os.path.exists(ruta):
            return None
        with open(ruta, encoding="utf-8") as f:
            return json.load(f)

    def leer_canal(self):
        if not os.path.exists(self.canal_path):
            return []
        with open(self.canal_path, encoding="utf-8") as f:
            return [json.loads(l) for l in f.read().splitlines() if l.strip()]

    def test_cuarentena_guarda_hashes_blob_en_manifiesto(self):
        """La cuarentena guarda hashes_blob para archivos tracked en MANIFIESTO.json."""
        self.escribe("app.ts", "const a = 2\n")  # tracked modificado = trabajo ajeno
        ahora = time.time()
        with patch.object(time, "time", return_value=ahora + 1000):
            self.assertTrue(modulo_apartar.apartar_si_lleva_tiempo())
        
        carpetas = [d for d in os.listdir(self.cuarentena_base) if os.path.isdir(os.path.join(self.cuarentena_base, d))]
        self.assertEqual(len(carpetas), 1)
        carpeta = os.path.join(self.cuarentena_base, carpetas[0])
        mani = self.leer_manifiesto(carpeta)
        
        self.assertIn("hashes_blob", mani)
        self.assertIn("app.ts", mani["hashes_blob"])
        # El hash debe ser el de HEAD (commit "inicio"), no el modificado
        self.assertEqual(len(mani["hashes_blob"]["app.ts"]), 40)  # SHA1 completo

    def test_reaplicar_funciona_si_archivos_no_cambiaron(self):
        """Reaplicar aplica el parche si los archivos en HEAD son los mismos que en la cuarentena."""
        self.escribe("app.ts", "const a = 2\n")
        ahora = time.time()
        with patch.object(time, "time", return_value=ahora + 1000):
            self.assertTrue(modulo_apartar.apartar_si_lleva_tiempo())
        
        carpetas = [d for d in os.listdir(self.cuarentena_base) if os.path.isdir(os.path.join(self.cuarentena_base, d))]
        carpeta = os.path.join(self.cuarentena_base, carpetas[0])
        
        # Reaplicar
        resultado = modulo_reaplicar.reaplicar_cuarentena(carpeta)
        
        self.assertTrue(resultado["ok"])
        self.assertTrue(resultado["aplicado"])
        self.assertIn("app.ts", resultado["archivos_ok"])
        self.assertEqual(len(resultado["archivos_cambiados"]), 0)
        
        # Verificar que el cambio se reaplicó (app.ts tiene "const a = 2")
        with open(os.path.join(self.raiz, "app.ts"), encoding="utf-8") as f:
            contenido = f.read()
        self.assertIn("const a = 2", contenido)

    def test_reaplicar_bloqueado_si_archivo_cambio_despues(self):
        """Reaplicar NO aplica si hubo un commit posterior que cambió el archivo."""
        self.escribe("app.ts", "const a = 2\n")
        ahora = time.time()
        with patch.object(time, "time", return_value=ahora + 1000):
            self.assertTrue(modulo_apartar.apartar_si_lleva_tiempo())
        
        carpetas = [d for d in os.listdir(self.cuarentena_base) if os.path.isdir(os.path.join(self.cuarentena_base, d))]
        carpeta = os.path.join(self.cuarentena_base, carpetas[0])
        
        # Hacer un commit POSTERIOR que cambia app.ts (simula PRU1129)
        self.escribe("app.ts", "const a = 3\n")  # El commit PRU1129 puso la neurona de Maggaphone
        self.git("add", "app.ts")
        self.git("commit", "-q", "-m", "PRU1129 · La batería ya conoce la neurona de Maggaphone")
        
        # Intentar reaplicar
        resultado = modulo_reaplicar.reaplicar_cuarentena(carpeta)
        
        self.assertTrue(resultado["ok"])
        self.assertFalse(resultado["aplicado"])
        self.assertEqual(len(resultado["archivos_ok"]), 0)
        self.assertEqual(len(resultado["archivos_cambiados"]), 1)
        self.assertEqual(resultado["archivos_cambiados"][0]["archivo"], "app.ts")
        self.assertEqual(resultado["archivos_cambiados"][0]["motivo"], "contenido_cambiado")
        self.assertIn("commit_posterior", resultado["archivos_cambiados"][0])
        
        # Verificar que el archivo NO se tocó (sigue teniendo "const a = 3")
        with open(os.path.join(self.raiz, "app.ts"), encoding="utf-8") as f:
            contenido = f.read()
        self.assertIn("const a = 3", contenido)
        self.assertNotIn("const a = 2", contenido)
        
        # Verificar aviso en el canal
        canal = self.leer_canal()
        avisos = [m for m in canal if m.get("tipo") == "aviso" and m.get("texto") and "BLOQUEADO" in m["texto"]]
        self.assertEqual(len(avisos), 1)
        self.assertIn("sustituido por commit posterior", avisos[0]["texto"])

    def test_reaplicar_forzado_aplica_aunque_haya_cambios(self):
        """Con --forzar, reaplicar aplica aunque haya cambios posteriores (peligroso)."""
        self.escribe("app.ts", "const a = 2\n")
        ahora = time.time()
        with patch.object(time, "time", return_value=ahora + 1000):
            self.assertTrue(modulo_apartar.apartar_si_lleva_tiempo())
        
        carpetas = [d for d in os.listdir(self.cuarentena_base) if os.path.isdir(os.path.join(self.cuarentena_base, d))]
        carpeta = os.path.join(self.cuarentena_base, carpetas[0])
        
        # Commit posterior
        self.escribe("app.ts", "const a = 3\n")
        self.git("add", "app.ts")
        self.git("commit", "-q", "-m", "commit posterior")
        
        # Reaplicar forzar
        resultado = modulo_reaplicar.reaplicar_cuarentena(carpeta, forzar=True)
        
        self.assertTrue(resultado["ok"])
        self.assertTrue(resultado["aplicado"])
        self.assertIn("app.ts", resultado["archivos_ok"])
        self.assertEqual(len(resultado["archivos_cambiados"]), 1)
        
        # Verificar que se aplicó (sobrescribe el commit posterior)
        with open(os.path.join(self.raiz, "app.ts"), encoding="utf-8") as f:
            contenido = f.read()
        self.assertIn("const a = 2", contenido)

    def test_reaplicar_archivo_nuevo_en_parche(self):
        """Reaplicar maneja archivos que son nuevos en el parche (no existían en la cuarentena)."""
        self.escribe("nuevo_archivo.txt", "contenido nuevo\n")  # untracked = trabajo ajeno
        ahora = time.time()
        with patch.object(time, "time", return_value=ahora + 1000):
            self.assertTrue(modulo_apartar.apartar_si_lleva_tiempo())
        
        carpetas = [d for d in os.listdir(self.cuarentena_base) if os.path.isdir(os.path.join(self.cuarentena_base, d))]
        carpeta = os.path.join(self.cuarentena_base, carpetas[0])
        
        # Reaplicar
        resultado = modulo_reaplicar.reaplicar_cuarentena(carpeta)
        
        self.assertTrue(resultado["ok"])
        self.assertTrue(resultado["aplicado"])
        self.assertIn("nuevo_archivo.txt", resultado["archivos_ok"])

    def test_reaplicar_archivo_nuevo_pero_ya_existe_en_head(self):
        """Si el parche añade un archivo que YA existe en HEAD (commit posterior lo creó), se bloquea."""
        self.escribe("nuevo_archivo.txt", "contenido nuevo\n")
        ahora = time.time()
        with patch.object(time, "time", return_value=ahora + 1000):
            self.assertTrue(modulo_apartar.apartar_si_lleva_tiempo())
        
        carpetas = [d for d in os.listdir(self.cuarentena_base) if os.path.isdir(os.path.join(self.cuarentena_base, d))]
        carpeta = os.path.join(self.cuarentena_base, carpetas[0])
        
        # Commit posterior que crea el mismo archivo
        self.escribe("nuevo_archivo.txt", "otro contenido\n")
        self.git("add", "nuevo_archivo.txt")
        self.git("commit", "-q", "-m", "commit posterior crea el archivo")
        
        # Reaplicar
        resultado = modulo_reaplicar.reaplicar_cuarentena(carpeta)
        
        self.assertTrue(resultado["ok"])
        self.assertFalse(resultado["aplicado"])
        self.assertEqual(len(resultado["archivos_cambiados"]), 1)
        self.assertEqual(resultado["archivos_cambiados"][0]["archivo"], "nuevo_archivo.txt")
        self.assertEqual(resultado["archivos_cambiados"][0]["motivo"], "archivo_nuevo_en_parche_pero_existe_en_head")

    def test_reaplicar_cuarentena_sin_hashes_antigua(self):
        """Reaplicar funciona con cuarentenas antiguas que no tienen hashes_blob (los recupera del commit)."""
        self.escribe("app.ts", "const a = 2\n")
        ahora = time.time()
        with patch.object(time, "time", return_value=ahora + 1000):
            self.assertTrue(modulo_apartar.apartar_si_lleva_tiempo())
        
        carpetas = [d for d in os.listdir(self.cuarentena_base) if os.path.isdir(os.path.join(self.cuarentena_base, d))]
        carpeta = os.path.join(self.cuarentena_base, carpetas[0])
        
        # Simular manifiesto antiguo SIN hashes_blob
        mani = self.leer_manifiesto(carpeta)
        del mani["hashes_blob"]
        with open(os.path.join(carpeta, "MANIFIESTO.json"), "w", encoding="utf-8") as f:
            json.dump(mani, f, ensure_ascii=False, indent=2)
        
        # Reaplicar (debe recuperar hashes del commit_head)
        resultado = modulo_reaplicar.reaplicar_cuarentena(carpeta)
        
        self.assertTrue(resultado["ok"])
        self.assertTrue(resultado["aplicado"])

    def test_reaplicar_carpeta_no_existe(self):
        """Reaplicar falla graceful si la carpeta no existe."""
        resultado = modulo_reaplicar.reaplicar_cuarentena("/no/existe/20261129-220700")
        self.assertFalse(resultado["ok"])
        self.assertIn("no existe", resultado["mensaje"])

    def test_reaplicar_parche_vacio(self):
        """Reaplicar maneja parche vacío (nada que hacer)."""
        # Crear carpeta de cuarentena manual con parche vacío
        carpeta = os.path.join(self.cuarentena_base, "20261129-220700")
        os.makedirs(carpeta, exist_ok=True)
        with open(os.path.join(carpeta, "parche.patch"), "w") as f:
            f.write("")
        mani = {
            "timestamp": "2026-11-29 22:07:00",
            "commit_head": "abc123",
            "archivos": [],
            "hashes_blob": {}
        }
        with open(os.path.join(carpeta, "MANIFIESTO.json"), "w") as f:
            json.dump(mani, f)
        
        resultado = modulo_reaplicar.reaplicar_cuarentena(carpeta)
        
        self.assertTrue(resultado["ok"])
        self.assertFalse(resultado["aplicado"])
        self.assertIn("vacío", resultado["mensaje"])


if __name__ == "__main__":
    unittest.main()