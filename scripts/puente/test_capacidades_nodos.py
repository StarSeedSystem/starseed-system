#!/usr/bin/env python3
"""Tests para capacidades_nodos.py (CAP1206)."""
import importlib.util
import json
import os
import tempfile
import time
import unittest

def _cargar(nombre, ruta):
    spec = importlib.util.spec_from_file_location(nombre, ruta)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


class TestSondearNodos(unittest.TestCase):
    def setUp(self):
        self.temp_dir = tempfile.mkdtemp()
        self.cap_path = os.path.join(self.temp_dir, "capacidades.json")

    def test_medida_de_texto_con_salida_valida(self):
        AQUI = os.path.dirname(os.path.abspath(__file__))
        esp = _cargar("espacios_dedicados", os.path.join(AQUI, "espacios_dedicados.py"))
        
        salida = "0.15\n1716\n4072 527\n0\n4"
        m = esp.medida_de_texto("maggabox", salida)
        
        self.assertTrue(m["alcanzable"])
        self.assertEqual(m["carga"], 0.15)
        self.assertEqual(m["ram_libre_mb"], 1716.0)
        self.assertEqual(m["nucleos"], 4)
        self.assertAlmostEqual(m["swap_pct"], 12.94, places=1)
        self.assertEqual(m["procesos"], [])

    def test_medida_de_texto_con_salida_insuficiente(self):
        AQUI = os.path.dirname(os.path.abspath(__file__))
        esp = _cargar("espacios_dedicados", os.path.join(AQUI, "espacios_dedicados.py"))
        
        m = esp.medida_de_texto("maggabox", "")
        self.assertFalse(m["alcanzable"])
        self.assertIn("error", m)

    def test_medida_de_texto_con_salida_corta(self):
        AQUI = os.path.dirname(os.path.abspath(__file__))
        esp = _cargar("espacios_dedicados", os.path.join(AQUI, "espacios_dedicados.py"))
        
        m = esp.medida_de_texto("maggabox", "0.15\n1716")
        self.assertFalse(m["alcanzable"])
        self.assertIn("error", m)

    def test_medida_de_texto_con_swap_mal_formado(self):
        AQUI = os.path.dirname(os.path.abspath(__file__))
        esp = _cargar("espacios_dedicados", os.path.join(AQUI, "espacios_dedicados.py"))
        
        salida = "0.15\n1716\ninvalid\n0\n4"
        m = esp.medida_de_texto("maggabox", salida)
        self.assertFalse(m["alcanzable"])
        self.assertIn("error", m)


class TestCapacidadesNodos(unittest.TestCase):
    def test_estructura_capacidades(self):
        AQUI = os.path.dirname(os.path.abspath(__file__))
        cap = _cargar("capacidades_nodos", os.path.join(AQUI, "capacidades_nodos.py"))
        
        datos = cap.capacidades_actualizadas()
        
        self.assertEqual(datos["version"], 1)
        self.assertIn("timestamp", datos)
        self.assertIn("caducidad", datos)
        self.assertIn("nodos", datos)
        
        self.assertIn("mac", datos["nodos"])
        self.assertIn("maggabox", datos["nodos"])
        self.assertIn("a1", datos["nodos"])
        self.assertIn("cloudroom", datos["nodos"])

    def test_capacidades_nodo_mac_tiene_atributos(self):
        AQUI = os.path.dirname(os.path.abspath(__file__))
        cap = _cargar("capacidades_nodos", os.path.join(AQUI, "capacidades_nodos.py"))
        
        mac = cap.sondear_mac()
        
        self.assertIn("nodo", mac)
        self.assertEqual(mac["nodo"], "mac")
        self.assertIn("alcanzable", mac)
        self.assertIn("nucleos", mac)
        self.assertIn("ram_libre_mb", mac)
        self.assertIn("disco_libre_gb", mac)
        self.assertIn("carga", mac)

    def test_capacidades_nodo_cloudroom_tiene_cupoid(self):
        AQUI = os.path.dirname(os.path.abspath(__file__))
        cap = _cargar("capacidades_nodos", os.path.join(AQUI, "capacidades_nodos.py"))
        
        cr = cap.sondear_cloudroom()
        
        self.assertEqual(cr["nodo"], "cloudroom")
        self.assertEqual(cr["tipo"], "agentes_codigo")
        self.assertIn("cupo_diario", cr)
        self.assertIn("hilos_libres", cr)

    def test_filtrar_nodos_por_herramienta_devuelve_lista(self):
        AQUI = os.path.dirname(os.path.abspath(__file__))
        cap = _cargar("capacidades_nodos", os.path.join(AQUI, "capacidades_nodos.py"))
        
        nodos = cap.filtrar_nodos_por_herramienta("ffmpeg")
        
        self.assertIsInstance(nodos, list)
        
        for n in nodos:
            self.assertIn("uuid", n)
            self.assertIn("nombre", n)
            self.assertIn("capacidad", n)
            self.assertIn("nucleos", n)
            self.assertIn("ram_libre_mb", n)

    def test_herramientas_disponibles_devuelve_diccionario(self):
        AQUI = os.path.dirname(os.path.abspath(__file__))
        cap = _cargar("capacidades_nodos", os.path.join(AQUI, "capacidades_nodos.py"))
        
        herr = cap.herramientas_disponibles("mac")
        
        self.assertIsInstance(herr, dict)
        self.assertIn("blender", herr)
        self.assertIn("ffmpeg", herr)
        self.assertIn("manim", herr)
        self.assertIn("librosa", herr)


class TestClavesEntorno(unittest.TestCase):
    def test_capacidades_nodos_no_contiene_valores_real(self):
        AQUI = os.path.dirname(os.path.abspath(__file__))
        esp = _cargar("espacios_dedicados", os.path.join(AQUI, "espacios_dedicados.py"))
        cap = _cargar("capacidades_nodos", os.path.join(AQUI, "capacidades_nodos.py"))
        
        datos = cap.capacidades_actualizadas()
        
        json_str = json.dumps(datos)
        self.assertNotIn("api_key", json_str.lower())
        self.assertNotIn("token", json_str.lower())
        self.assertNotIn("clave", json_str.lower())


if __name__ == "__main__":
    unittest.main()