"""(TRA1219A) traer_nube solo lee las ramas recientes: una pasada no puede tardar horas.

Medido el 19-12: `traer_nube.py revisar --aplicar` llevaba 55 min en una sola pasada haciendo `git cherry main
origin/nube-ola/38381373155/…` rama por rama (de octubre); hay 11 781 ramas nube-ola y 2 379 nube. El inventario de nube-ola decía
«solo ramas de las últimas 48 h» pero no filtraba, y el de nube/* tampoco. Mientras, 17 tareas que la nube ya integró
(CAL1218C, ENT1218A…) no entraban en main. Sin red: `_git` es un doble."""
import os
import sys
import time
import unittest
from unittest import mock

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import traer_nube as T  # noqa: E402

AHORA = time.time()


def iso(hace_h):
    return time.strftime("%Y-%m-%d %H:%M:%S -0600", time.localtime(AHORA - hace_h * 3600))


class Recientes(unittest.TestCase):
    def test_ref_reciente(self):
        self.assertTrue(T.ref_reciente(iso(2), AHORA, 48))
        self.assertFalse(T.ref_reciente(iso(24 * 60), AHORA, 48))
        self.assertTrue(T.ref_reciente("", AHORA, 48))  # sin fecha no se descarta

    def _inventario(self, funcion, prefijo):
        lineas = "\n".join([
            "origin/%s/1/ola/A|%s" % (prefijo, iso(3)),
            "origin/%s/2/ola/B|%s" % (prefijo, iso(24 * 70)),
            "origin/%s/3/ola/C|%s" % (prefijo, iso(24 * 90)),
        ])
        leidas = []

        def git(args, timeout=120):
            return (0, lineas) if args[0] == "for-each-ref" else (0, "")

        with mock.patch.object(T, "_git", git), \
                mock.patch.object(T, "filas_de_ref", lambda ref, rama, fecha="": leidas.append(ref) or []):
            funcion()
        return leidas

    def test_nube_ola_solo_48h(self):
        self.assertEqual(self._inventario(T.inventario_nube_ola, "nube-ola"), ["origin/nube-ola/1/ola/A"])

    def test_nube_solo_recientes(self):
        self.assertEqual(self._inventario(T.inventario, "nube"), ["origin/nube/1/ola/A"])


if __name__ == "__main__":
    unittest.main()
