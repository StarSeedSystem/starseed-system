# -*- coding: utf-8 -*-
"""(2026-12-05, DIR1205D) Un orquestador lanzado en la Mac sin decir dónde corre ES la Mac.

Sin STARSEED_DONDE todo leía «nube»: las colas lanzadas con `demonio.py` no usaban las puertas tsc de
fuera (GitHub y el A1) y compilaban en la Mac de 8 GB, donde tsc muere «sin memoria». Aquí no se lanza
nada ni se toca la red, GitHub, el A1 ni ninguna carpeta real: funciones puras y el texto del archivo.
"""
import importlib.util
import os
import sys
import unittest

RUTA = os.path.join(os.path.dirname(os.path.abspath(__file__)), "starseed-enjambre.py")
ESPEC = importlib.util.spec_from_file_location("enjambre_donde_dir1205d", RUTA)
if ESPEC is None or ESPEC.loader is None:
    raise RuntimeError("no pude cargar starseed-enjambre.py")
enjambre = importlib.util.module_from_spec(ESPEC)
sys.modules["enjambre_donde_dir1205d"] = enjambre
ESPEC.loader.exec_module(enjambre)


class DondeSinDeclararTest(unittest.TestCase):
    def test_macos_sin_declarar_es_la_mac_y_el_resto_la_nube(self):
        self.assertEqual(enjambre.donde_sin_declarar("darwin"), "mac")
        self.assertEqual(enjambre.donde_sin_declarar("linux"), "nube")
        self.assertEqual(enjambre.donde_sin_declarar("win32"), "nube")

    def test_declarar_rellena_solo_lo_que_nadie_declaro(self):
        vacio = {}
        self.assertEqual(enjambre.declarar_donde(vacio, "darwin"), "mac")
        self.assertEqual(vacio, {"STARSEED_DONDE": "mac"})
        blancos = {"STARSEED_DONDE": "   "}
        self.assertEqual(enjambre.declarar_donde(blancos, "linux"), "nube")
        self.assertEqual(blancos["STARSEED_DONDE"], "nube")

    def test_lo_declarado_manda_aunque_sea_macos(self):
        for declarado in ("nube", "oracle", "maggabox", "mac"):
            with self.subTest(declarado=declarado):
                entorno = {"STARSEED_DONDE": declarado}
                self.assertEqual(enjambre.declarar_donde(entorno, "darwin"), declarado)
                self.assertEqual(entorno, {"STARSEED_DONDE": declarado})

    def test_importar_el_orquestador_no_declara_nada(self):
        """Las pruebas lo importan: si declarase al importarlo, en la Mac todas se creerían «mac» y las
        que prueban la puerta tsc saldrían a GitHub."""
        with open(RUTA, encoding="utf-8") as f:
            fuente = f.read()
        guarda = 'if __name__ == "__main__":\n    declarar_donde()\n'
        self.assertEqual(fuente.count(guarda), 1)
        self.assertNotIn("\ndeclarar_donde()\n", fuente)

    def test_se_declara_antes_de_la_primera_lectura_del_archivo(self):
        """`_INSTANCIA` y `_SERVIDOR` leen STARSEED_DONDE al cargar: la declaración va antes que ellas y
        que cualquier otra lectura, o el arriendo seguiría firmándose «nube» en la Mac."""
        with open(RUTA, encoding="utf-8") as f:
            fuente = f.read()
        declaracion = fuente.index('if __name__ == "__main__":\n    declarar_donde()\n')
        primera_lectura = fuente.index('os.environ.get("STARSEED_DONDE"')
        self.assertLess(declaracion, primera_lectura)
        self.assertLess(declaracion, fuente.index("_INSTANCIA = "))


if __name__ == "__main__":
    unittest.main()
