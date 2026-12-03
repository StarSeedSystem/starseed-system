import os
import sys
import unittest
from typing import Dict, Any

DIRECTORIO = os.path.dirname(os.path.abspath(__file__))
if DIRECTORIO not in sys.path:
    sys.path.insert(0, DIRECTORIO)

import bonsai_selector_capacidad as BSC


class TestSeleccionModeloBonsai(unittest.TestCase):
    def test_devuelve_objeto_con_los_campoes_esperados(self):
        resultado = BSC.seleccionar_modelo_bonsai("servidor", 8.0)
        self.assertIn("modelo_recomendado", resultado)
        self.assertIn("umbral_ram_gb", resultado)
        self.assertIn("sugerir_27b", resultado)
        self.assertIn("razon", resultado)
        self.assertIn("factores", resultado)

    def test_umbral_coincide_con_tabla_plan_bonsai(self):
        casos = [
            (1.5, "Bonsai 1.7B ONNX", 2.0),
            (2.5, "Bonsai 2B Q2_0", 3.0),
            (4.5, "Bonsai 4B Q2_0/MML", 5.0),
            (8.0, "Bonsai 9B Q2_0", 10.0),
        ]
        for ram_libre, modelo_esperado, umbral_esperado in casos:
            resultado = BSC.seleccionar_modelo_bonsai("servidor", ram_libre)
            self.assertEqual(resultado["modelo_recomendado"], modelo_esperado)
            self.assertEqual(resultado["umbral_ram_gb"], umbral_esperado)

    def test_sugiere_27b_cuando_hay_16gb_mas(self):
        resultado = BSC.seleccionar_modelo_bonsai("servidor", 20.0)
        self.assertTrue(resultado["sugerir_27b"])
        self.assertIn("Maggabox", resultado["razon"])

    def test_no_sugiere_27b_con_8gb(self):
        resultado = BSC.seleccionar_modelo_bonsai("computadora", 8.0)
        self.assertFalse(resultado["sugerir_27b"])

    def test_tipo_movil_usa_modelo_pequeño(self):
        resultado = BSC.seleccionar_modelo_bonsai("movil", 6.0)
        self.assertEqual(resultado["modelo_recomendado"], "Bonsai 1.7B ONNX")

    def test_tipo_web_sin_gpu_usa_onnx(self):
        resultado = BSC.seleccionar_modelo_bonsai("web", 10.0)
        self.assertIn("ONNX", resultado["modelo_recomendado"])

    def test_ram_insuficiente_devuelve_none_recomendado(self):
        resultado = BSC.seleccionar_modelo_bonsai("servidor", 0.5)
        self.assertIsNone(resultado["modelo_recomendado"])

    def test_modelo_recomendado_es_dict_con_todos_los_campoes(self):
        resultado = BSC.seleccionar_modelo_bonsai("computadora", 5.0)
        self.assertIsInstance(resultado, dict)
        self.assertIsInstance(resultado["modelo_recomendado"], str)
        self.assertIsInstance(resultado["umbral_ram_gb"], float)
        self.assertIsInstance(resultado["sugerir_27b"], bool)
        self.assertIsInstance(resultado["razon"], str)
        self.assertIsInstance(resultado["factores"], dict)


if __name__ == "__main__":
    unittest.main()