# -*- coding: utf-8 -*-
"""Prueba dedicada a BLQ1220K: deduplicación persistente tras reinicio.

El problema: `hash()` de Python cambia entre procesos (PYTHONHASHSEED).
La solución: usar hashlib.sha256 para generar claves deterministas.
"""
import hashlib
import os
import sys
import unittest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from canal_mensajes import _hash_texto


class TestDedupePersistente(unittest.TestCase):
    def test_hash_texto_determinista_entre_procesos(self):
        texto = "Test de deduplicación de mensajes"
        hash1 = _hash_texto(texto)
        hash2 = _hash_texto(texto)
        self.assertEqual(hash1, hash2, "El hash debe ser consistente dentro del proceso")

    def test_hash_texto_con_sha256_determinista(self):
        texto = "Test de deduplicación de mensajes"
        esperado = hashlib.sha256(texto.encode("utf-8")).hexdigest()[:12]
        resultado = _hash_texto(texto)
        self.assertEqual(resultado, esperado, "El hash debe usar SHA256 truncado a 12 caracteres")

    def test_hash_texto_diferente_para_textos_distintos(self):
        texto1 = "Primer mensaje"
        texto2 = "Segundo mensaje"
        hash1 = _hash_texto(texto1)
        hash2 = _hash_texto(texto2)
        self.assertNotEqual(hash1, hash2, "Textos distintos deben dar hashes distintos")

    def test_hash_texto_longitud_correcta(self):
        texto = "Test"
        resultado = _hash_texto(texto)
        self.assertEqual(len(resultado), 12, "El hash debe tener exactamente 12 caracteres")


if __name__ == "__main__":
    unittest.main()