# -*- coding: utf-8 -*-
"""MV1125Y · El área «multiverso» entra en los sueños profundos.

Sin esta área en RAICES, la dirección de diseño no podría analizar el Multiverso 5D ni el
motor Ramas 4D: su plan saldría vacío y nadie se enteraría. La prueba comprueba que el área
existe en el plan y que cada una de sus raíces es una ruta real del repositorio.
"""
import os
import sys
import unittest

DIRECTORIO = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, DIRECTORIO)

import suenos_areas as S  # noqa: E402

RAIZ = os.path.dirname(os.path.dirname(DIRECTORIO))
RAICES_MULTIVERSO = [
    "src/lib/ramas4d",
    "src/components/ramas4d",
    "src/components/multiverso",
    "src/app/(app)/multiverso",
    "architecture/multiverso-5d.md",
]


class AreaMultiverso(unittest.TestCase):
    def test_el_area_existe_en_el_plan(self):
        ids = [a["id"] for a in S.areas_del_plan([])]
        self.assertIn("multiverso", ids)

    def test_tiene_sus_raices_declaradas(self):
        raices = S.RAICES.get("multiverso")
        self.assertTrue(raices, "el área «multiverso» no tiene raíces en RAICES")
        for r in RAICES_MULTIVERSO:
            self.assertIn(r, raices or [])

    def test_sus_raices_son_rutas_del_repo(self):
        for r in S.RAICES.get("multiverso") or []:
            self.assertTrue(
                os.path.exists(os.path.join(RAIZ, r)),
                "raíz de «multiverso» que no existe en el repo: %s" % r,
            )

    def test_el_contrato_de_la_ola_es_una_de_sus_raices(self):
        area = next(a for a in S.areas_del_plan([]) if a["id"] == "multiverso")
        self.assertIn("architecture/multiverso-5d.md", area["raices"])

    def test_el_plan_lee_el_motor_y_la_pagina_del_multiverso(self):
        repo = {
            "architecture/multiverso-5d.md": 4000,
            "src/lib/ramas4d/modelo.ts": 5000,
            "src/components/multiverso/multiverso-5d.tsx": 6000,
            "src/lib/voces/motor.ts": 5000,
        }
        area = next(a for a in S.areas_del_plan([]) if a["id"] == "multiverso")
        archivos = S.archivos_del_area(area, repo, 10)
        self.assertIn("src/lib/ramas4d/modelo.ts", archivos)
        self.assertIn("src/components/multiverso/multiverso-5d.tsx", archivos)
        self.assertNotIn("src/lib/voces/motor.ts", archivos)


if __name__ == "__main__":
    unittest.main()
