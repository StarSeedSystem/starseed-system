# -*- coding: utf-8 -*-
"""El nodo StarSeed y el medio A1 conviven en la misma máquina: cada instalador sustituye su carpeta entera."""
import os
import re
import unittest

RAIZ = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))


def leer(*ruta):
    with open(os.path.join(RAIZ, *ruta), encoding="utf-8") as f:
        return f.read()


class CarpetaPropia(unittest.TestCase):
    def setUp(self):
        self.destino = re.search(r"^DEST=(\S+)$", leer("servicios", "nodo-starseed", "deploy", "instalar.sh"), re.M).group(1)

    def test_no_comparte_carpeta_con_el_medio_a1(self):
        medio = re.search(r"^NODO=(\S+)$", leer("deploy", "oracle", "nodo", "preparar-a1.sh"), re.M).group(1)
        self.assertNotEqual(self.destino, medio)
        self.assertFalse(self.destino.startswith(medio + "/") or medio.startswith(self.destino + "/"))

    def test_los_servicios_y_quitar_apuntan_a_esa_carpeta(self):
        for ruta in (("servicios", "nodo-starseed", "deploy", "starseed-nodo.service"),
                     ("servicios", "nodo-starseed", "deploy", "starseed-nodo-ejecutor.service"),
                     ("scripts", "puente", "nodo_starseed.py")):
            self.assertIn(self.destino + "/nodo-starseed/", leer(*ruta))


if __name__ == "__main__":
    unittest.main()
