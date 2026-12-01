"""DAV1201A: talleres multiagente por caso × etapa, con agentes especializados y sin duplicar pedidos ya cubiertos."""
import json
import os
import tempfile
import unittest
from unittest import mock

import director_audiovisual as D


class Talleres(unittest.TestCase):
    def test_pasos_y_segunda_vuelta_en_etapas_creativas(self):
        self.assertEqual(D.pasos("00 Ficha y plan"), ["INV", "VAR", "CRI", "FIN"])
        self.assertEqual(D.pasos("01 Guion")[-2:], ["CRI2", "FIN2"])
        self.assertEqual(D.pasos("02 Storyboard")[-1], "FIN2")
        self.assertEqual(D.pasos("Pedido")[-1], "FIN2")

    def test_cadena_de_dependencias(self):
        plan = D.PLAN_PRD1201
        self.assertEqual(D.deps(plan, 4, "00 Ficha y plan", "INV"), [])
        self.assertEqual(D.deps(plan, 4, "01 Guion", "INV"), [(4, "00 Ficha y plan", "FIN")])
        self.assertEqual(D.deps(plan, 4, "02 Storyboard", "INV"), [(4, "01 Guion", "FIN2")])
        self.assertEqual(D.deps(plan, 4, "01 Guion", "FIN2"), [(4, "01 Guion", "CRI2")])

    def test_ids_y_salidas_del_prd1201_no_cambian(self):
        self.assertEqual(D.base_id("PRD1201", 3, "00 Ficha y plan", "INV"), "PRD1201-03-00-INV")
        self.assertEqual(D.salida("PRD1201", 3, "00 Ficha y plan", "INV"),
                         "starseed_memory_root/imaginacion/agentes/prd1201-03-00-inv.json")

    def test_agentes_especializados(self):
        self.assertEqual(D.agente_de(4, "01 Guion", "VAR"), "guionista")
        self.assertEqual(D.agente_de(4, "02 Storyboard", "FIN2"), "storyboarder")
        self.assertEqual(D.agente_de(4, "03 Plan de escenas", "FIN"), "jefe-produccion-3d")
        self.assertEqual(D.agente_de(4, "01 Guion", "CRI"), "critico-direccion")
        self.assertEqual(D.agente_de(10, "02 Mensajes", "VAR"), "redactor-alcance")
        self.assertEqual(D.agente_de(13, "00 Ficha y plan", "INV"), "investigador-alcance")

    def test_etapas_especiales_y_genericas(self):
        self.assertEqual(D.etapas_del_plan({"etapas": [0, 1, 2, 3]}, 10)[1], "01 Investigación del canal")
        self.assertIn("PLAN DE EJECUCIÓN", D.entregable(4, "04 Bocetos Blender"))
        self.assertEqual(D.etapas_del_plan({"etapas": [0]}, 0), ["Pedido"])

    def test_pedido_cubierto_no_duplica_y_lo_nuevo_si(self):
        planes = [dict(D.PLAN_PRD1201)]
        reg = {"id": "buz-1", "t": 1796105762, "texto": "…", "analisis": {"casos": list(range(3, 12)), "etapas": [0, 1, 2, 3]}}
        self.assertIsNone(D.plan_desde_pedido(reg, planes, set(range(1, 14))))
        reg2 = {"id": "buz-2", "t": 1796105762, "texto": "…", "analisis": {"casos": [4], "etapas": [4]}}
        p = D.plan_desde_pedido(reg2, planes, set(range(1, 14)))
        self.assertEqual((p["casos"], p["etapas"]), ([4], [4]))
        reg3 = {"id": "buz-3", "t": 1796105762, "texto": "hazme un manifiesto nuevo", "analisis": {"casos": [], "etapas": [0, 1, 2, 3]}}
        p3 = D.plan_desde_pedido(reg3, planes, set(range(1, 14)))
        self.assertEqual(p3["casos"], [0])

    def test_eleccion_de_version_por_la_critica(self):
        var = {"propuestas": [{"titulo": "Versión sobria · A", "cuerpo": "a"}, {"titulo": "Versión experimental · C", "cuerpo": "ccc"}]}
        self.assertEqual(D.elegir_version("### Recomendada: experimental\n…", var)[0], "experimental")
        self.assertIn("Versión experimental", D.elegir_version("**Recomendada:** experimental", var)[1])

    def test_prompt_cabe_y_usa_el_resultado_previo(self):
        with tempfile.TemporaryDirectory() as d:
            ruta = os.path.join(d, D.salida("PRD1201", 4, "00 Ficha y plan", "FIN"))
            os.makedirs(os.path.dirname(ruta))
            json.dump({"propuestas": [{"titulo": "Ficha v2", "cuerpo": "IDEA FUERZA NUEVA " * 900}]}, open(ruta, "w"))
            with mock.patch.object(D, "REPO", d):
                t = D.tarea(D.PLAN_PRD1201, 4, "Manifiesto", "01 Guion", "INV", "respuesta de NotebookLM", "PRD1201-04-01-INV")
        self.assertLessEqual(len(t["prompt"]), 13800)
        self.assertIn("IDEA FUERZA NUEVA", t["prompt"])
        self.assertIn("NotebookLM", t["prompt"])
        self.assertEqual((t["tipo"], t["modo"], t["rol"], t["capacidad"]), ("analisis", "libre", "diseno", "alta"))
        self.assertEqual(t["agente"], "investigador-audiovisual")
        self.assertTrue(t["salida"].startswith("starseed_memory_root/imaginacion/agentes/"))


if __name__ == "__main__":
    unittest.main()
