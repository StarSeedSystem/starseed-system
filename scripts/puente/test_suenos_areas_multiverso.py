# -*- coding: utf-8 -*-
"""Pruebas de que el área «multiverso» entra en los sueños profundos (MV1125Y).

El contrato `architecture/multiverso-5d.md` (petición de Alex del 25-11) pide que los sueños
profundos analicen el área `multiverso` periódicamente, con la lente de dirección de diseño.
Esta prueba fija que el área exista en el plan, que traiga sus raíces y que cada raíz sea una
ruta real del repositorio: sin raíces, el sueño de esa área no tendría nada que leer y nadie
se enteraría.
"""
import os
import sys
import unittest

DIRECTORIO = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, DIRECTORIO)

import suenos_areas as S  # noqa: E402

RAIZ = os.path.dirname(os.path.dirname(DIRECTORIO))

RAICES_ESPERADAS = [
    "src/lib/ramas4d",
    "src/components/ramas4d",
    "src/components/multiverso",
    "src/app/(app)/multiverso",
    "architecture/multiverso-5d.md",
]


class AreaMultiverso(unittest.TestCase):
    def test_el_area_multiverso_esta_en_raices(self):
        self.assertIn("multiverso", S.RAICES, "el área «multiverso» no está en RAICES")

    def test_sus_raices_son_las_del_contrato(self):
        self.assertEqual(S.RAICES.get("multiverso"), RAICES_ESPERADAS)

    def test_cada_raiz_existe_en_el_repo(self):
        raices = S.RAICES.get("multiverso", [])
        self.assertTrue(raices, "el área «multiverso» no tiene raíces")
        for ruta in raices:
            self.assertTrue(
                os.path.exists(os.path.join(RAIZ, ruta)),
                "la raíz «%s» de multiverso no existe en el repo" % ruta,
            )

    def test_el_area_llega_al_plan_de_suenos(self):
        areas = {a["id"]: a for a in S.areas_del_plan([])}
        self.assertIn("multiverso", areas, "«multiverso» no entra en el plan de los sueños")
        self.assertEqual(areas["multiverso"]["raices"], RAICES_ESPERADAS)


if __name__ == "__main__":
    unittest.main()
