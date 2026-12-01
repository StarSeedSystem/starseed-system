import os
import tempfile
import unittest
from pathlib import Path
from scripts.puente.respaldo_proyectos import descubrir_proyectos, calcular_huella, verificar_seguridad_claves

class TestRespaldoProyectos(unittest.TestCase):
    def setUp(self):
        self.temp_dir = tempfile.TemporaryDirectory()
        self.base = Path(self.temp_dir.name)
        
        # Proyecto con git
        p1 = self.base / "proyecto_git"
        p1.mkdir()
        (p1 / ".git").mkdir()
        (p1 / "main.py").write_text("print('hola')")
        
        # Proyecto marcado sin git
        p2 = self.base / "Audiomorphic FULL"
        p2.mkdir()
        (p2 / "audio.js").write_text("// audio")
        (p2 / ".env.local").write_text("STRIPE_KEY=sk_live_123")
        
        # Carpeta normal sin git y sin marcar
        p3 = self.base / "otra_carpeta"
        p3.mkdir()
        (p3 / "archivo.txt").write_text("texto")

    def tearDown(self):
        self.temp_dir.cleanup()

    def test_descubrir_proyectos(self):
        proyectos = descubrir_proyectos(str(self.base))
        nombres = [p["nombre"] for p in proyectos]
        self.assertIn("proyecto_git", nombres)
        self.assertIn("Audiomorphic FULL", nombres)
        self.assertNotIn("otra_carpeta", nombres)

    def test_verificar_seguridad_claves(self):
        p2_ruta = self.base / "Audiomorphic FULL"
        claves = verificar_seguridad_claves(str(p2_ruta))
        self.assertIn(".env.local", claves)

    def test_calcular_huella(self):
        p1 = self.base / "proyecto_git"
        huella = calcular_huella(str(p1))
        self.assertIsInstance(huella, str)
        self.assertEqual(len(huella), 64)

if __name__ == "__main__":
    unittest.main()
