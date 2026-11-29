# -*- coding: utf-8 -*-
"""Pruebas del área «multiverso» en los sueños profundos (MV1125Y).

El Multiverso 5D es un área principal del OS (architecture/multiverso-5d.md). Los sueños
profundos deben analizarla periódicamente: si alguien la quita de RAICES, le deja una raíz
que ya no existe en el repo o pierde su contrato, esta prueba se pone roja en ese mismo commit.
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
    def test_el_area_existe_en_raices(self):
        self.assertIn("multiverso", S.RAICES)
        self.assertTrue(S.RAICES["multiverso"], "el área multiverso no tiene raíces")

    def test_sus_raices_son_las_del_motor_y_el_contrato(self):
        self.assertEqual(S.RAICES["multiverso"], RAICES_ESPERADAS)

    def test_cada_raiz_existe_en_el_repo(self):
        for r in S.RAICES["multiverso"]:
            self.assertTrue(os.path.exists(os.path.join(RAIZ, r)), "raíz inexistente: %s" % r)

    def test_entra_en_el_plan_con_su_contrato(self):
        plan = S.areas_del_plan([])
        area = [a for a in plan if a["id"] == "multiverso"]
        self.assertEqual(len(area), 1, "el área multiverso no entra en el plan")
        self.assertEqual(area[0]["raices"], RAICES_ESPERADAS)
        self.assertIn("architecture/multiverso-5d.md", area[0]["documentos"])


if __name__ == "__main__":
    unittest.main()
