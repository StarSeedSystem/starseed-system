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


class Contexto01Dic(unittest.TestCase):
    """01-12 01:15: identidad y sistema de diseño en cada paso, difusión multiformato, próximos pasos y mejores modelos."""

    def test_prd1201_crece_con_difusion_y_proximos_pasos(self):
        lista = D.etapas_del_plan(D.PLAN_PRD1201, 4)
        self.assertEqual(lista[-2:], ["09 Publicación y difusión", D.SIGUIENTES])
        self.assertEqual(D.deps(D.PLAN_PRD1201, 4, "09 Publicación y difusión", "INV"), [(4, "03 Plan de escenas", "FIN")])
        self.assertEqual(D.deps(D.PLAN_PRD1201, 4, D.SIGUIENTES, "INV"), [(4, "09 Publicación y difusión", "FIN2")])
        self.assertEqual(D.etapas_del_plan(D.PLAN_PRD1201, 10)[-1], D.SIGUIENTES)  # sin 09 en el alcance
        self.assertEqual(D.carpeta_de(D.SIGUIENTES), "00 Ficha y plan")
        self.assertEqual(D.agente_de(4, "09 Publicación y difusión", "VAR"), "estratega-difusion")
        self.assertEqual(D.agente_de(4, D.SIGUIENTES, "FIN"), "director-produccion")
        self.assertIn("PAQUETE DE DIFUSIÓN", D.entregable(4, "09 Publicación y difusión"))

    def test_contexto_desde_el_sistema_de_diseno_y_el_os(self):
        archivos = {os.path.join(D.DIR_SISTEMA, "01-fundamentos.md"): "intro\n## La filosofía como firma\nOntocracia y cristal líquido",
                    os.path.join(D.REPO, "src", "lib", "mando", "areas.ts"):
                        "AREAS_TRABAJO = [{ nombre: 'Biblioteca', descripcion: 'Biblioteca universal' }]"}
        ctx = D.contexto_starseed(archivos.get, "Fundamentos: abundancia colectiva")
        self.assertTrue(ctx["marca"].startswith("## La filosofía como firma"))
        self.assertIn("Biblioteca universal", ctx["os"])
        bloque = D.bloque_contexto(ctx, "09 Publicación y difusión", "INV")
        self.assertIn("Redes y formatos", bloque)
        self.assertIn("Públicos", bloque)
        self.assertLessEqual(len(bloque), D.TOPE_CONTEXTO["INV"] + 120)

    def test_la_tarea_nunca_se_corta(self):
        p = D.ajustar("CABECERA", ["x" * 20000, "y" * 9000], "HAZ ESTO ENTERO", limite=8000)
        self.assertLessEqual(len(p), 8000)
        self.assertTrue(p.endswith("## TU TAREA\nHAZ ESTO ENTERO"))
        self.assertIn("CABECERA", p)

    def test_notas_de_la_critica(self):
        self.assertEqual(D.notas_de_critica("Impacto 8/10 · Claridad 6/10 · Marca 7,5/10"), 71.7)
        self.assertIsNone(D.notas_de_critica("sin notas"))

    def test_aprender_de_las_criticas_premia_al_autor_y_no_pisa_al_director_de_diseno(self):
        with tempfile.TemporaryDirectory() as d:
            def poner(paso, modelo, cuerpo):
                ruta = os.path.join(d, D.salida("PRD1201", 4, "00 Ficha y plan", paso))
                os.makedirs(os.path.dirname(ruta), exist_ok=True)
                json.dump({"modelo": modelo, "propuestas": [{"titulo": "t", "cuerpo": cuerpo}]}, open(ruta, "w"))
            poner("VAR", "nim/moonshotai/kimi-k3", "tres versiones")
            poner("CRI", "nim/z-ai/glm-5.3", "Sobria 9/10 · Expresiva 8/10")
            notas = os.path.join(d, "rot.json")
            json.dump({"medias": {"otro-modelo": 88}}, open(notas, "w"))
            st = {"planes": [dict(D.PLAN_PRD1201, casos=[4], etapas=[0], siguientes=False)]}
            with mock.patch.object(D, "REPO", d), mock.patch.object(D, "NOTAS_MODELOS", notas), \
                    mock.patch.object(D, "CASA", d):
                D.aprender_de_las_criticas(st)
                D.aprender_de_las_criticas(st)  # la misma crítica no cuenta dos veces
            rot = json.load(open(notas))
        self.assertEqual(rot["medias"]["nim/moonshotai/kimi-k3"], 85.0)
        self.assertEqual(rot["medias"]["otro-modelo"], 88)
        self.assertEqual(rot["creatividad"]["nim/moonshotai/kimi-k3"]["n"], 1)
