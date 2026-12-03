# -*- coding: utf-8 -*-
"""test_clasificar_modelos · pruebas para clasificación de modelos por tamaño y cuantización."""

import json
import subprocess
import unittest


class ClasificarModelosJSONTest(unittest.TestCase):
    def test_json_tiene_estructura_esperada(self):
        result = subprocess.run(
            ["python3", "scripts/puente/clasificar_modelos.py"],
            capture_output=True,
            text=True,
            cwd="/home/runner/work/_temp/starseed-wt/VA1203",
        )
        self.assertEqual(result.returncode, 0, f"Error: {result.stderr}")
        data = json.loads(result.stdout)
        self.assertIsInstance(data, dict)
        self.assertIn("modelos", data)
        self.assertIn("recursos_sistema", data)
        self.assertIn("timestamp", data)

    def test_modelos_tienen_campos_obligatorios(self):
        result = subprocess.run(
            ["python3", "scripts/puente/clasificar_modelos.py"],
            capture_output=True,
            text=True,
            cwd="/home/runner/work/_temp/starseed-wt/VA1203",
        )
        data = json.loads(result.stdout)
        for modelo in data["modelos"]:
            self.assertIn("nombre", modelo)
            self.assertIn("tamano_gb", modelo)
            self.assertIn("cuantizacion", modelo)
            self.assertIn("ram_minima_gb", modelo)
            self.assertIn("categoria", modelo)
            self.assertIn("neurona_recomendada", modelo)

    def test_categoria_es_una_de_las_esperadas(self):
        result = subprocess.run(
            ["python3", "scripts/puente/clasificar_modelos.py"],
            capture_output=True,
            text=True,
            cwd="/home/runner/work/_temp/starseed-wt/VA1203",
        )
        data = json.loads(result.stdout)
        categorias = {"A1", "Mac", "Maggabox", "Telefono", "Web"}
        for modelo in data["modelos"]:
            self.assertIn(modelo["categoria"], categorias)

    def test_neurona_recomendada_corresponde_a_categoria(self):
        result = subprocess.run(
            ["python3", "scripts/puente/clasificar_modelos.py"],
            capture_output=True,
            text=True,
            cwd="/home/runner/work/_temp/starseed-wt/VA1203",
        )
        data = json.loads(result.stdout)
        for modelo in data["modelos"]:
            if modelo["categoria"] == "A1":
                self.assertEqual(modelo["neurona_recomendada"], "A1 (8+ GB RAM)")
            elif modelo["categoria"] == "Mac":
                self.assertEqual(modelo["neurona_recomendada"], "Mac (8 GB)")
            elif modelo["categoria"] == "Maggabox":
                self.assertIn("Maggabox", modelo["neurona_recomendada"])
            elif modelo["categoria"] == "Telefono":
                self.assertEqual(modelo["neurona_recomendada"], "Telefono (4 GB)")
            elif modelo["categoria"] == "Web":
                self.assertIn("Web", modelo["neurona_recomendada"])

    def test_recursos_sistema_tiene_campos_obligatorios(self):
        result = subprocess.run(
            ["python3", "scripts/puente/clasificar_modelos.py"],
            capture_output=True,
            text=True,
            cwd="/home/runner/work/_temp/starseed-wt/VA1203",
        )
        data = json.loads(result.stdout)
        recursos = data["recursos_sistema"]
        self.assertIn("total_ram_gb", recursos)
        self.assertIn("memoria_disponible_gb", recursos)
        self.assertIn("cpu_nucleos", recursos)


if __name__ == "__main__":
    unittest.main()