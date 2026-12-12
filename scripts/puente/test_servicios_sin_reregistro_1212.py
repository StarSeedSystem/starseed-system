# -*- coding: utf-8 -*-
"""DIR1212R · Revivir un servicio no lo vuelve a registrar en macOS (sin avisos «python3 can run in the background»)."""
import os
import re
import unittest

AQUI = os.path.dirname(os.path.abspath(__file__))
with open(os.path.join(AQUI, "instalar-servicios.py"), encoding="utf-8") as _f:
    FUENTE = _f.read()


def _funcion(nombre):
    cuerpo = re.search(r"^def %s\(.*?(?=^def |\Z)" % nombre, FUENTE, re.S | re.M).group(0)
    espacio = {}
    exec(cuerpo, espacio)  # función pura, sin efectos
    return espacio[nombre]


class TestSinReregistro(unittest.TestCase):
    def test_plist_igual_y_servicio_cargado_no_se_registra(self):
        f = _funcion("hay_que_registrar")
        self.assertFalse(f("abc", "abc", True))

    def test_plist_cambiado_nuevo_o_sin_cargar_si_se_registra(self):
        f = _funcion("hay_que_registrar")
        self.assertTrue(f("abc", "otra", True))
        self.assertTrue(f("abc", None, True))
        self.assertTrue(f("abc", "abc", False))
        self.assertTrue(f("", "", True))

    def test_cargar_reinicia_con_kickstart_antes_de_descargar(self):
        cuerpo = re.search(r"^def _cargar\(.*?(?=^def )", FUENTE, re.S | re.M).group(0)
        self.assertIn('"kickstart", "-k"', cuerpo)
        self.assertLess(cuerpo.index("hay_que_registrar"), cuerpo.index('"unload"'))

    def test_instalar_no_reescribe_un_plist_identico(self):
        cuerpo = re.search(r"^def instalar\(.*?(?=^# \(|^def )", FUENTE, re.S | re.M).group(0)
        self.assertIn("if not igual", cuerpo)


if __name__ == "__main__":
    unittest.main()
