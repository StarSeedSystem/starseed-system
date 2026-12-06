# -*- coding: utf-8 -*-
"""Helper de checksums para pruebas (capacidad-1002).

Módulo puro con funciones de hashing SHA256:
- calcular_checksum(ruta) -> str
- verificar_checksum(ruta, hash_esperado) -> bool  
- reporte_diferencias(lista_de_resultados) -> str

Solo importa hashlib y os. Sin dependencias externas.
"""

import hashlib
import os


def calcular_checksum(ruta):
    """Calcula el hash SHA256 de un archivo.
    
    Args:
        ruta: Ruta al archivo
        
    Returns:
        Hash SHA256 en hexadecimal
    """
    sha256 = hashlib.sha256()
    with open(ruta, "rb") as f:
        for bloque in iter(lambda: f.read(4096), b""):
            sha256.update(bloque)
    return sha256.hexdigest()


def verificar_checksum(ruta, hash_esperado):
    """Verifica si el checksum de un archivo coincide con el esperado.
    
    Args:
        ruta: Ruta al archivo
        hash_esperado: Hash SHA256 esperado en hexadecimal
        
    Returns:
        True si coincide, False en caso contrario
    """
    return calcular_checksum(ruta) == hash_esperado


def reporte_diferencias(lista_de_resultados):
    """Formatea un informe textual de diferencias.
    
    Args:
        lista_de_resultados: Lista de tuplas (archivo, hash calculado, hash esperado)
                            para archivos con diferencias
        
    Returns:
        Informe textual formateado
    """
    if not lista_de_resultados:
        return "No hay diferencias"
    
    lineas = ["Diferencias encontradas:"]
    for archivo, hash_calc, hash_esper in lista_de_resultados:
        lineas.append(f"  {archivo}:")
        lineas.append(f"    Calculado: {hash_calc}")
        lineas.append(f"    Esperado:  {hash_esper}")
    return "\n".join(lineas)


if __name__ == "__main__":
    import unittest
    
    class TestChecksum(unittest.TestCase):
        def setUp(self):
            import tempfile
            self.temp_dir = tempfile.mkdtemp()
            self.file1 = os.path.join(self.temp_dir, "test1.txt")
            self.file2 = os.path.join(self.temp_dir, "test2.txt")
            with open(self.file1, "w") as f:
                f.write("contenido archivo 1\n")
            with open(self.file2, "w") as f:
                f.write("contenido archivo 2\n")
        
        def tearDown(self):
            import shutil
            shutil.rmtree(self.temp_dir)
        
        def test_calcular_checksum_devuelve_hash_sha256(self):
            h1 = calcular_checksum(self.file1)
            self.assertEqual(len(h1), 64)
            self.assertTrue(all(c in "0123456789abcdef" for c in h1))
        
        def test_calcular_checksum_mismo_contenido_mismo_hash(self):
            h1a = calcular_checksum(self.file1)
            h1b = calcular_checksum(self.file1)
            self.assertEqual(h1a, h1b)
        
        def test_diferentes_archivos_diferentes_hashes(self):
            h1 = calcular_checksum(self.file1)
            h2 = calcular_checksum(self.file2)
            self.assertNotEqual(h1, h2)
        
        def test_verificar_checksum_retorna_booleano(self):
            h = calcular_checksum(self.file1)
            self.assertTrue(verificar_checksum(self.file1, h))
            self.assertFalse(verificar_checksum(self.file1, "0" * 64))
        
        def test_reporte_diferencias_formatea_informe(self):
            resultados = [(self.file1, "abc", "def"), (self.file2, "123", "456")]
            informe = reporte_diferencias(resultados)
            self.assertIn(self.file1, informe)
            self.assertIn(self.file2, informe)
            self.assertIn("abc", informe)
            self.assertIn("def", informe)
    
    unittest.main()