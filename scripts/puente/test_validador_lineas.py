#!/usr/bin/env python3
"""Tests para validador-lineas.py"""

import importlib.util
import json
import os
import sys
import tempfile
import unittest
from pathlib import Path

DIRECTORIO = os.path.dirname(os.path.abspath(__file__))
RUTA_MODULO = os.path.join(DIRECTORIO, "validador-lineas.py")
spec = importlib.util.spec_from_file_location("validador_lineas", RUTA_MODULO)
V = importlib.util.module_from_spec(spec)
spec.loader.exec_module(V)


class TestValidadorLineas(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.raiz = Path(self.tmp.name)
        self.colas_dir = self.raiz / "enjambre" / "colas"
        self.colas_dir.mkdir(parents=True)
        V.RAIZ = str(self.raiz)
        V.COLAS = str(self.colas_dir)

    def tearDown(self):
        self.tmp.cleanup()

    def _escribir_cola(self, nombre: str, tareas: list):
        (self.colas_dir / nombre).write_text(json.dumps({"tareas": tareas}, ensure_ascii=False))

    def _escribir_archivo(self, rel: str, lineas: int):
        ruta = self.raiz / rel
        ruta.parent.mkdir(parents=True, exist_ok=True)
        ruta.write_text("\n".join(f"linea {i}" for i in range(lineas)))

    def test_sin_violaciones(self):
        self._escribir_cola("cola-test.json", [{"id": "T1", "archivos": ["a.py", "b.py"]}])
        self._escribir_archivo("a.py", 10)
        self._escribir_archivo("b.py", 20)
        vs = V.validar_todas()
        self.assertEqual(vs, [])

    def test_violacion_archivos(self):
        self._escribir_cola("cola-test.json", [{"id": "T1", "archivos": ["a.py", "b.py", "c.py", "d.py"]}])
        for f in ["a.py", "b.py", "c.py", "d.py"]:
            self._escribir_archivo(f, 10)
        vs = V.validar_todas()
        self.assertEqual(len(vs), 1)
        self.assertEqual(vs[0].tipo, "archivos")
        self.assertIn("4 archivos", vs[0].mensaje)

    def test_violacion_lineas(self):
        self._escribir_cola("cola-test.json", [{"id": "T1", "archivos": ["a.py"]}])
        self._escribir_archivo("a.py", 150)
        vs = V.validar_todas()
        self.assertEqual(len(vs), 1)
        self.assertEqual(vs[0].tipo, "lineas")
        self.assertIn("150 líneas", vs[0].mensaje)

    def test_ambas_violaciones(self):
        self._escribir_cola("cola-test.json", [{"id": "T1", "archivos": ["a.py", "b.py", "c.py", "d.py"]}])
        self._escribir_archivo("a.py", 150)
        for f in ["b.py", "c.py", "d.py"]:
            self._escribir_archivo(f, 10)
        vs = V.validar_todas()
        self.assertEqual(len(vs), 2)
        tipos = {v.tipo for v in vs}
        self.assertEqual(tipos, {"archivos", "lineas"})

    def test_deduplicacion(self):
        self._escribir_cola("cola-1.json", [{"id": "T1", "archivos": ["a.py"]}])
        self._escribir_cola("cola-2.json", [{"id": "T1", "archivos": ["a.py"]}])
        self._escribir_archivo("a.py", 150)
        vs = V.validar_todas()
        self.assertEqual(len(vs), 1)

    def test_ignora_cola_auto(self):
        self._escribir_cola("cola-auto-salud.json", [{"id": "T1", "archivos": ["a.py"]}])
        self._escribir_archivo("a.py", 150)
        vs = V.validar_todas()
        self.assertEqual(vs, [])

    def test_archivo_inexistente(self):
        self._escribir_cola("cola-test.json", [{"id": "T1", "archivos": ["no-existe.py"]}])
        vs = V.validar_todas()
        self.assertEqual(vs, [])


if __name__ == "__main__":
    unittest.main()