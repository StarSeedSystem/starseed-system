# -*- coding: utf-8 -*-
"""(DIR1212C) Nadie escribe progreso.json fuera del cerrojo de guardia_progreso.

El 06-12 progreso.json pasó de 8 486 tareas a 3 (SUP1207A): un guion leía con «si falla, {}» y escribía encima.
Esta guardia recorre los guiones del enjambre y de los directores y falla si uno vuelca un progreso a disco
(json.dump o los ayudantes _escribir_*) sin usar guardia_progreso ni el cerrojo. Para añadir un escritor nuevo:
`guardia_progreso.cambiar_si_siguen_igual` (o `cerrojo()` + `leer_para_escribir` + `escribir`)."""

import ast
import glob
import os
import unittest

RAIZ = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
CARPETAS = [os.path.join(RAIZ, "scripts", "puente"), os.path.join(RAIZ, "scripts", "enjambre")]
ESCRITORES = ("json.dump", "_escribir_atomico", "_escribir_json_atomico", "_escribir_json", "escribir_json",
              "_guardar_json", "guardar_json")


def escrituras_sin_cerrojo(ruta):
    with open(ruta, encoding="utf-8") as f:
        src = f.read()
    if "guardia_progreso" in src or "cerrojo" in src:
        return []
    try:
        arbol = ast.parse(src)
    except SyntaxError:
        return []
    malas = []
    for n in ast.walk(arbol):
        if not isinstance(n, ast.Call) or not n.args:
            continue
        if not ast.unparse(n.func).endswith(ESCRITORES):
            continue
        destino = " ".join(ast.unparse(a).lower() for a in n.args[:2])
        if "progreso" in destino and "correcc" not in destino:
            malas.append("%s:%d" % (os.path.relpath(ruta, RAIZ), n.lineno))
    return malas


class TestEscritores(unittest.TestCase):
    def test_nadie_escribe_progreso_sin_cerrojo(self):
        malas = []
        for carpeta in CARPETAS:
            for ruta in sorted(glob.glob(os.path.join(carpeta, "*.py"))):
                if os.path.basename(ruta).startswith("test_"):
                    continue
                malas += escrituras_sin_cerrojo(ruta)
        self.assertEqual(malas, [], "escriben progreso.json sin guardia_progreso: %s" % malas)


if __name__ == "__main__":
    unittest.main()
