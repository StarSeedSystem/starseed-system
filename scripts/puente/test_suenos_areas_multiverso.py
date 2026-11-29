# -*- coding: utf-8 -*-
"""Pruebas de la entrada «multiverso» en suenos_areas.

La dirección de diseño también sueña el Multiverso 5D (contrato de Alex del 25-11 en
`architecture/multiverso-5d.md`): su área debe existir en RAICES con las raíces del motor
Ramas 4D y del propio contrato, y todas ellas tienen que ser rutas reales del repositorio.
"""
import os
import sys
import unittest

DIRECTORIO = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, DIRECTORIO)

import suenos_areas as S  # noqa: E402

RAIZ = os.path.dirname(os.path.dirname(DIRECTORIO))

RAICES_DEL_CONTRATO = [
    "src/lib/ramas4d",
    "src/components/ramas4d",
    "src/components/multiverso",
    "src/app/(app)/multiverso",
    "architecture/multiverso-5d.md",
]


class MultiversoEnSuenos(unittest.TestCase):
    def test_el_area_multiverso_existe_en_raices(self):
        self.assertIn("multiverso", S.RAICES, "falta el área multiverso en RAICES")

    def test_el_area_multiverso_entra_en_el_plan(self):
        ids = {a["id"] for a in S.areas_del_plan([])}
        self.assertIn("multiverso", ids, "el área multiverso no entra en el plan de sueños")

    def test_sus_raices_son_las_del_contrato(self):
        self.assertEqual(S.RAICES.get("multiverso"), RAICES_DEL_CONTRATO)

    def test_sus_raices_son_rutas_del_repo(self):
        for raiz in S.RAICES.get("multiverso", []):
            self.assertTrue(
                os.path.exists(os.path.join(RAIZ, raiz)),
                "la raíz «%s» del área multiverso no existe en el repo" % raiz,
            )

    def test_el_contrato_es_documento_del_area(self):
        area = next((a for a in S.areas_del_plan([]) if a["id"] == "multiverso"), None)
        self.assertIsNotNone(area, "el área multiverso no está en el plan")
        self.assertIn("architecture/multiverso-5d.md", (area or {}).get("documentos", []))


if __name__ == "__main__":
    unittest.main()
