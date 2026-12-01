"""Tests para bocetos_storyboard.py (DAV1201C)."""
import json
import os
import unittest
from unittest import mock

import bocetos_storyboard as B


class TestVerificacionAprobacion(unittest.TestCase):
    def test_acepta_si_con_acento(self):
        self.assertTrue(B.verificar_aprobacion("#4 sí"))
        self.assertTrue(B.verificar_aprobacion("4 sí"))
        
    def test_acepta_aprobacion_explicita(self):
        self.assertTrue(B.verificar_aprobacion("apruebo el storyboard #4"))
        self.assertTrue(B.verificar_aprobacion("aprobado, sigamos"))
        self.assertTrue(B.verificar_aprobacion("adelante con la producción"))
        
    def test_rechaza_mensajes_negativos(self):
        self.assertFalse(B.verificar_aprobacion("#4 no"))
        self.assertFalse(B.verificar_aprobacion("cambios: ..."))
        self.assertFalse(B.verificar_aprobacion("rechazo"))


class TestGeneracionFotogramas(unittest.TestCase):
    def test_genera_fotogramas_por_escena(self):
        storyboard = {
            "escenas": [
                {"id": 1, "titulo": "Introducción"},
                {"id": 2, "titulo": "Desarrollo"}
            ]
        }
        result = B.generar_fotogramas_boceto(4, storyboard, nodo="mac")
        self.assertEqual(result["total_fotogramas"], 8)
        self.assertEqual(len(result["fotogramas"]), 8)
        self.assertEqual(result["fotogramas"][0]["escena"], 1)
        self.assertEqual(result["fotogramas"][0]["indice"], 1)
        
    def test_fija_propiedades_correctas(self):
        storyboard = {"escenas": [{"id": 1}]}
        result = B.generar_fotogramas_boceto(7, storyboard, nodo="Maggabox")
        fg = result["fotogramas"][0]
        self.assertEqual(fg["estado"], "generado_sin_pantalla")
        self.assertEqual(fg["nodo"], "Maggabox")
        self.assertIn("04 Bocetos Blender", fg["ruta_drive"])
        
    def test_ruta_maggabox_usa_formato_con_proyecto(self):
        storyboard = {"escenas": [{"id": 1}]}
        result = B.generar_fotogramas_boceto(4, storyboard)
        self.assertIn("/04/", result["fotogramas"][0]["ruta_maggabox"])
        self.assertIn("proyecto-bocetos.blend", result["maggabox_blend"])
        
    def test_falls_back_con_4_fotogramas_sin_escenas(self):
        result = B.generar_fotogramas_boceto(4, {})
        self.assertEqual(result["total_fotogramas"], 4)
        self.assertEqual(len(result["fotogramas"]), 4)
        self.assertEqual(result["fotogramas"][0]["escena"], 1)


if __name__ == "__main__":
    unittest.main()