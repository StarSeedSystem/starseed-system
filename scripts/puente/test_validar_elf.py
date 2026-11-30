"""Tests para validar_elf.py (LNX1130R)."""
import os
import sys
import tempfile
import unittest
from pathlib import Path

RAIZ = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
sys.path.insert(0, os.path.join(RAIZ, "scripts", "puente"))

import validar_elf


class ValidarELF(unittest.TestCase):
    def test_es_elf_con_binario_valido(self):
        with tempfile.NamedTemporaryFile(delete=False) as f:
            f.write(b"\x7fELF" + b"\x00" * 100)
            ruta = Path(f.name)
        try:
            self.assertTrue(validar_elf.es_elf(ruta))
        finally:
            ruta.unlink()

    def test_es_elf_con_html_error_page(self):
        with tempfile.NamedTemporaryFile(delete=False, suffix=".html") as f:
            f.write(b"<title>618 jwt:expired</title> ... Error 54113 ... Varnish cache server")
            ruta = Path(f.name)
        try:
            self.assertFalse(validar_elf.es_elf(ruta))
        finally:
            ruta.unlink()

    def test_es_elf_con_archivo_vacio(self):
        with tempfile.NamedTemporaryFile(delete=False) as f:
            ruta = Path(f.name)
        try:
            self.assertFalse(validar_elf.es_elf(ruta))
        finally:
            ruta.unlink()

    def test_es_elf_con_archivo_inexistente(self):
        self.assertFalse(validar_elf.es_elf(Path("/no/existe/archivo")))

    def test_validar_binarios_elf_todos_validos(self):
        with tempfile.TemporaryDirectory() as tmpdir:
            tmp = Path(tmpdir)
            elf1 = tmp / "bin1"
            elf2 = tmp / "bin2"
            elf1.write_bytes(b"\x7fELF" + b"\x00" * 100)
            elf2.write_bytes(b"\x7fELF" + b"\x00" * 100)
            ok, errores = validar_elf.validar_binarios_elf([elf1, elf2])
            self.assertTrue(ok)
            self.assertEqual(errores, [])

    def test_validar_binarios_elf_uno_invalido(self):
        with tempfile.TemporaryDirectory() as tmpdir:
            tmp = Path(tmpdir)
            elf1 = tmp / "bin1"
            html = tmp / "error.html"
            elf1.write_bytes(b"\x7fELF" + b"\x00" * 100)
            html.write_bytes(b"<html>error</html>")
            ok, errores = validar_elf.validar_binarios_elf([elf1, html])
            self.assertFalse(ok)
            self.assertEqual(len(errores), 1)
            self.assertIn("No es ELF", errores[0])

    def test_validar_binarios_elf_uno_no_existe(self):
        with tempfile.TemporaryDirectory() as tmpdir:
            tmp = Path(tmpdir)
            elf1 = tmp / "bin1"
            no_existe = tmp / "no_existe"
            elf1.write_bytes(b"\x7fELF" + b"\x00" * 100)
            ok, errores = validar_elf.validar_binarios_elf([elf1, no_existe])
            self.assertFalse(ok)
            self.assertEqual(len(errores), 1)
            self.assertIn("No existe", errores[0])


if __name__ == "__main__":
    unittest.main()