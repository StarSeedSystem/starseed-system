# -*- coding: utf-8 -*-
"""DIR1212P · El alivio de temporales del director de flujo nunca toca el build que MetaGenesis sirve."""
import os
import sys
import tempfile
import unittest
from unittest import mock

DIRECTORIO = os.path.dirname(os.path.abspath(__file__))
if DIRECTORIO not in sys.path:
    sys.path.insert(0, DIRECTORIO)

import director_flujo as DF  # noqa: E402


class TestAlivioNoTocaElBuildServido(unittest.TestCase):
    def test_el_build_servido_sobrevive_y_las_caches_se_vacian(self):
        with tempfile.TemporaryDirectory() as tmp:
            raiz = os.path.join(tmp, "repo")
            dot = os.path.join(tmp, "dot")
            servido = os.path.join(raiz, ".next", "static", "chunks")
            cache_nm = os.path.join(raiz, "node_modules", ".cache", "x")
            cache_dot = os.path.join(dot, "cache")
            for d in (servido, cache_nm, cache_dot):
                os.makedirs(d)
            archivos = {
                "build": os.path.join(raiz, ".next", "BUILD_ID"),
                "chunk": os.path.join(servido, "webpack.js"),
                "cache_nm": os.path.join(cache_nm, "a.bin"),
                "cache_dot": os.path.join(cache_dot, "b.bin"),
            }
            for ruta in archivos.values():
                with open(ruta, "w", encoding="utf-8") as f:
                    f.write("x")
            with mock.patch.object(DF, "RAIZ", raiz), mock.patch.object(DF, "DOT", dot):
                DF.aplicar_alivio({}, 0, None)
            self.assertTrue(os.path.exists(archivos["build"]), "el alivio borró el BUILD_ID servido")
            self.assertTrue(os.path.exists(archivos["chunk"]), "el alivio borró los guiones servidos")
            self.assertFalse(os.path.exists(archivos["cache_nm"]))
            self.assertFalse(os.path.exists(archivos["cache_dot"]))

    def test_ningun_candidato_del_codigo_es_el_build_servido(self):
        with open(os.path.join(DIRECTORIO, "director_flujo.py"), encoding="utf-8") as f:
            cuerpo = f.read().split("def aplicar_alivio", 1)[1].split("\ndef ", 1)[0]
        codigo = [l for l in cuerpo.splitlines() if "os.path.join" in l]
        self.assertFalse([l for l in codigo if '".next"' in l], "aplicar_alivio vuelve a listar .next")


if __name__ == "__main__":
    unittest.main()
