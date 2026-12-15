# -*- coding: utf-8 -*-
"""El aviso del enlace de Genesis lleva `ventana=nueva` (la página ofrece abrirlo en ventana nueva).
No toca red: solo carga el módulo y llama a funciones puras."""
import importlib.util
import os
import unittest

AQUI = os.path.dirname(os.path.abspath(__file__))
spec = importlib.util.spec_from_file_location("avisar_enlace_mando", os.path.join(AQUI, "avisar-enlace-mando.py"))
M = importlib.util.module_from_spec(spec)
spec.loader.exec_module(M)


class EnlaceVentana(unittest.TestCase):
    def test_anade_el_parametro(self):
        self.assertEqual(M.con_ventana_nueva("http://localhost:9002/genesis"), "http://localhost:9002/genesis?ventana=nueva")
        self.assertEqual(M.con_ventana_nueva("http://x/genesis?pestana=a#b"), "http://x/genesis?pestana=a&ventana=nueva#b")

    def test_no_se_repite(self):
        u = "http://x/genesis?ventana=nueva"
        self.assertEqual(M.con_ventana_nueva(u), u)

    def test_el_texto_lo_lleva_en_los_dos_enlaces(self):
        t = M.texto({"mando": "https://t.example/genesis", "local": "http://localhost:9002/genesis"})
        self.assertIn("https://t.example/genesis?ventana=nueva", t)
        self.assertIn("http://localhost:9002/genesis?ventana=nueva", t)


if __name__ == "__main__":
    unittest.main()
