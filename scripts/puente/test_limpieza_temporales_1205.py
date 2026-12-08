# -*- coding: utf-8 -*-
"""Pruebas de limpieza de temporales de pruebas en limpieza_caches.py (TMP1205B)."""
import os
import unittest
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import limpieza_caches as LC  # noqa: E402


class TestLimpiezaTemporales1205(unittest.TestCase):
    def test_nombre_temporal_pruebas_regex(self):
        self.assertTrue(LC.TEMP_PRUEBAS.match("tmp12345678"))
        self.assertTrue(LC.TEMP_PRUEBAS.match("tmpabcdefgh"))
        self.assertTrue(LC.TEMP_PRUEBAS.match("tmpabcde_fg"))
        self.assertFalse(LC.TEMP_PRUEBAS.match("tmp1234567"))
        self.assertFalse(LC.TEMP_PRUEBAS.match("tmp123456789"))
        self.assertFalse(LC.TEMP_PRUEBAS.match("other12345"))

    def test_archivo_sintetico(self):
        self.assertTrue(LC._archivo_sintetico("maggabox_file.txt", 100))
        self.assertTrue(LC._archivo_sintetico("normal.txt", LC.MIB))  # 1 MiB exacto
        self.assertFalse(LC._archivo_sintetico("normal.txt", 100))

    def test_contenido_sintetico_vacio_o_sintetico(self):
        # Carpeta vacía
        listar = lambda r: []
        tamano = lambda r: 0
        self.assertTrue(LC._contenido_sintetico("/tmp/tmp12345678", listar, tamano))

    def test_temporales_de_pruebas_plan(self):
        ahora = 100000.0
        ruta = "/tmp/tmp12345678"
        candidatas = [ruta]
        mtime = lambda r: ahora - LC.EDAD_PRUEBAS_S - 100  # Más de 12h
        vivo = lambda r: False
        listar = lambda r: []
        tamano_archivo = lambda r: 0
        tamano_mb = lambda r: 10.0

        acciones = LC.temporales_de_pruebas(
            candidatas, mtime, ahora, vivo, listar, tamano_archivo, tamano_mb
        )
        self.assertEqual(len(acciones), 1)
        self.assertEqual(acciones[0]["accion"], "borrar")
        self.assertEqual(acciones[0]["ruta"], ruta)
        self.assertEqual(acciones[0]["mb"], 10.0)


if __name__ == "__main__":
    unittest.main()
