"""(ALM1219C) Lo que está fuera del repo (los worktrees en ~/Documents/starseed-wt) va a pesados/<carpeta>/…, nunca a «pesados/../».

Medido el 19-12: 14 traslados fallaron con «mkdir /home/…/StarSeed-almacen/pesados/../starseed-wt/SAL1219A failed». El destino
salía de `relpath(origen, MAC_ROOT)` y, fuera del repo, empezaba por «..»; además rsync no crea las carpetas padre. No se borró
nada. Sin red: el ssh es un doble que anota las órdenes."""
import os
import sys
import unittest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import respaldo_maggabox as R  # noqa: E402


class Hecho:
    def __init__(self, rc=0):
        self.returncode, self.stdout, self.stderr = rc, "", ""


class FueraDelRepo(unittest.TestCase):
    def test_destino_sin_puntos(self):
        d = R.destino_en_pesados("/Users/alex/Documents/starseed-wt/SAL1219A", "~/StarSeed-almacen",
                                 "/Users/alex/Documents/starseed-os-main")
        self.assertNotIn("..", d)
        self.assertTrue(d.startswith("~/StarSeed-almacen/pesados/"), d)
        self.assertTrue(d.endswith("starseed-wt/SAL1219A"), d)

    def test_dentro_del_repo_igual_que_antes(self):
        d = R.destino_en_pesados("/Users/alex/Documents/starseed-os-main/.next-anterior", "~/StarSeed-almacen",
                                 "/Users/alex/Documents/starseed-os-main")
        self.assertEqual(d, "~/StarSeed-almacen/pesados/.next-anterior")

    def test_crea_la_carpeta_padre_antes_de_copiar(self):
        ordenes = []

        def ssh(argv, **kw):
            ordenes.append(argv)
            return Hecho(1 if argv[0] == "rsync" else 0)  # el rsync falla: así no se verifica ni se borra nada

        r = R._mover_a_pesados("/Users/alex/Documents/starseed-wt/X1", "~/StarSeed-almacen", ssh, False,
                               mac_root="/Users/alex/Documents/starseed-os-main")
        self.assertFalse(r["verificado"])
        mkdirs = [o for o in ordenes if "mkdir" in " ".join(o)]
        self.assertTrue(mkdirs, ordenes)
        self.assertIn("starseed-wt", " ".join(mkdirs[0]))


if __name__ == "__main__":
    unittest.main()
