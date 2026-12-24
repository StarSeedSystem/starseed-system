"""DAV1201A/DAV1201C: talleres multiagente, paso VER opcional y bocetos de storyboard."""
import datetime
import json
import os
import tempfile
import unittest
from unittest import mock

import director_audiovisual as D
import bocetos_storyboard as B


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



class VariacionesPedidas(unittest.TestCase):
    """D5: el número de versiones del paso VAR es configurable desde el mensaje del canal (tope 6, por defecto 3)."""

    def test_entiende_numero_en_cifras_letras_y_n(self):
        v = D.variaciones_pedidas
        self.assertEqual(v("Haz 3 variaciones de 04-bocetos/escena.png"), 3)
        self.assertEqual(v("Quiero tres versiones"), 3)
        self.assertEqual(v("Propón cinco variaciones"), 5)
        self.assertEqual(v("variaciones n=4 del guion"), 4)
        self.assertEqual(v("Haz 1 variación de la intro"), 1)
        self.assertEqual(v("Haz 2 nuevas versiones"), 2)
        # el mensaje que arma el IDE de generación: gana la primera petición, no un número del objetivo
        self.assertEqual(v("Haz 4 variaciones de `04-bocetos-3d/a.svg` (etapa 04-bocetos-3d) con Inkscape: algo con n=2 y tres versiones"), 4)
        self.assertEqual(v("Haz 1 variación de `x.png` (etapa 06-assets): otra"), 1)

    def test_tope_y_sin_numero(self):
        v = D.variaciones_pedidas
        self.assertEqual(v("Haz 20 variaciones"), 6)
        self.assertIsNone(v("Haz variaciones de esto"))
        self.assertIsNone(v(""))
        self.assertIsNone(v(None))
        self.assertIsNone(v("Haz 0 variaciones"))

    def test_los_planes_fijos_no_cambian_de_numero(self):
        for plan in D.PLANES_FIJOS:
            self.assertEqual(D.n_variaciones(plan), 3, plan["id"])

    def _vars(self, texto):
        plan = dict(D.PLAN_PRD1201)
        plan["texto"] = texto
        with mock.patch.object(D, "resultado", return_value=None):
            return D.prompt(plan, 4, "Proyecto", "01 Guion", "VAR", "", {})

    def test_paso_var_respeta_n(self):
        for n in (1, 2, 5):
            p = self._vars("Haz %d variaciones de la etapa" % n)
            self.assertIn("ESCRIBE %d VERSIONES COMPLETAS" % n, p)
            self.assertNotIn("TRES VERSIONES", p)

    def test_paso_var_sin_numero_o_con_tres_queda_como_siempre(self):
        self.assertIn("ESCRIBE TRES VERSIONES COMPLETAS", self._vars("Haz variaciones sin número"))
        self.assertIn("ESCRIBE TRES VERSIONES COMPLETAS", self._vars("Haz 3 variaciones"))

    def test_elegir_version_con_numero(self):
        var = {"propuestas": [{"titulo": "Versión 1 · a", "cuerpo": "uno"}, {"titulo": "Versión 2 · b", "cuerpo": "dos"}]}
        clave, texto = D.elegir_version("Recomendada: versión 2 porque…", var)
        self.assertEqual(clave, "versión 2")
        self.assertIn("dos", texto)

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


class DAV1201C_VER_y_Bocetos(unittest.TestCase):
    """Pruebas para DAV1201C: paso VER opcional y bocetos de storyboard sin red ni Blender real."""

    def test_paso_ver_en_pasos_con_ver(self):
        # VER solo se añade en etapa 02 (Storyboard) cuando está aprobado
        self.assertEqual(D.pasos_con_ver("00 Ficha y plan"), ["INV", "VAR", "CRI", "FIN"])
        self.assertEqual(D.pasos_con_ver("01 Guion"), ["INV", "VAR", "CRI", "FIN", "CRI2", "FIN2"])
        self.assertEqual(D.pasos_con_ver("02 Storyboard"), ["INV", "VAR", "CRI", "FIN", "CRI2", "FIN2"])
        self.assertEqual(D.pasos_con_ver("02 Storyboard", aprobado_storyboard=True),
                         ["INV", "VAR", "CRI", "FIN", "CRI2", "FIN2", "VER"])

    def test_nombre_paso_ver(self):
        self.assertEqual(D.NOMBRE_PASO["VER"], "Verificación de dirección")

    def test_puede_ver_antes_de_05_12_false(self):
        with mock.patch.object(D, "CLAUDE_VER_DESDE", datetime.date(2026, 12, 5)):
            with mock.patch.object(D, "limites_claude_permite_ver", return_value=True):
                self.assertFalse(D.puede_ver(datetime.date(2026, 12, 4)))
                self.assertTrue(D.puede_ver(datetime.date(2026, 12, 5)))
                self.assertTrue(D.puede_ver(datetime.date(2026, 12, 6)))

    def test_puede_ver_sin_limites_claude_false(self):
        with mock.patch.object(D, "CLAUDE_VER_DESDE", datetime.date(2026, 12, 5)):
            with mock.patch.object(D, "limites_claude_permite_ver", lambda: False):
                self.assertFalse(D.puede_ver(datetime.date(2026, 12, 10)))

    def test_prompt_ver_incluye_verificacion(self):
        with tempfile.TemporaryDirectory() as d:
            ruta = os.path.join(d, D.salida("PRD1201", 4, "02 Storyboard", "FIN2"))
            os.makedirs(os.path.dirname(ruta), exist_ok=True)
            json.dump({"propuestas": [{"titulo": "Storyboard final", "cuerpo": "escena 1…"}]}, open(ruta, "w"))
            ruta2 = os.path.join(d, D.salida("PRD1201", 4, "02 Storyboard", "CRI2"))
            os.makedirs(os.path.dirname(ruta2), exist_ok=True)
            json.dump({"propuestas": [{"titulo": "Crítica 2", "cuerpo": "notas…"}]}, open(ruta2, "w"))
            with mock.patch.object(D, "REPO", d):
                p = D.prompt(D.PLAN_PRD1201, 4, "Proyecto", "02 Storyboard", "VER", "nb", {})
        self.assertIn("VERIFICA como director", p)
        self.assertIn("Verificación de dirección", p)
        self.assertIn("APROBADA / CON OBSERVACIONES / REQUIERE CAMBIOS", p)
        self.assertIn("NO rehagas la etapa", p)

    def test_documento_incluye_ver_si_existe(self):
        with tempfile.TemporaryDirectory() as d:
            for paso in ["INV", "VAR", "CRI", "FIN", "CRI2", "FIN2", "VER"]:
                ruta = os.path.join(d, D.salida("PRD1201", 4, "02 Storyboard", paso))
                os.makedirs(os.path.dirname(ruta), exist_ok=True)
                json.dump({"propuestas": [{"titulo": paso, "cuerpo": "contenido"}]}, open(ruta, "w"))
            with mock.patch.object(D, "REPO", d):
                md = D.documento(D.PLAN_PRD1201, 4, "Proyecto", "02 Storyboard", True)
        self.assertIn("## Verificación de dirección", md)
        self.assertIn("contenido", md)

    # --- bocetos_storyboard ---

    def test_aprobado_detecta_sí(self):
        self.assertTrue(B.aprobado("#4 sí"))
        self.assertTrue(B.aprobado("apruebo el storyboard #4"))
        self.assertTrue(B.aprobado("storyboard #4 aprobado"))
        self.assertFalse(B.aprobado("no me gusta"))
        self.assertFalse(B.aprobado("#4 cambios: ..."))

    def test_fotogramas_por_escena(self):
        self.assertEqual(B.fotogramas_por_escena(1), 4)
        self.assertEqual(B.fotogramas_por_escena(3), 4)
        self.assertEqual(B.fotogramas_por_escena(4), 6)
        self.assertEqual(B.fotogramas_por_escena(6), 6)
        self.assertEqual(B.fotogramas_por_escena(7), 8)
        self.assertEqual(B.fotogramas_por_escena(10), 8)

    def test_parsear_storyboard_tabla_markdown(self):
        md = """| Nº | Duración | Encuadre | Movimiento | Descripción | Prompt Blender |
|---|---|---|---|---|---|
| 1 | 5s | Plano general | Estática | Amanecer en la biblioteca | library dawn |
| 2 | 3s | Primer plano | Zoom | Manos sobre el cristal | crystal hands |"""
        escenas = B.parsear_storyboard(md)
        self.assertEqual(len(escenas), 2)
        self.assertEqual(escenas[0].numero, 1)
        self.assertEqual(escenas[0].prompt_blender, "library dawn")
        self.assertEqual(escenas[1].numero, 2)
        self.assertEqual(escenas[1].descripcion, "Manos sobre el cristal")

    def test_generar_con_hyperframes_sin_blender_real(self):
        with tempfile.TemporaryDirectory() as d:
            escenas = [B.EscenaStoryboard(1, "5s", "PG", "Estática", "Escena 1", "prompt 1")]
            res = B.generar_con_hyperframes(escenas, d, 4)
            self.assertTrue(res["ok"])
            self.assertEqual(res["motor"], "hyperframes")
            self.assertEqual(len(res["archivos"]), 4)
            for f in res["archivos"]:
                self.assertTrue(f.endswith(".svg"))
                self.assertTrue(os.path.exists(f))

    def test_usar_higgsfield_solo_con_aprobación_explícita(self):
        self.assertFalse(B.usar_higgsfield("#4 sí"))
        self.assertFalse(B.usar_higgsfield("apruebo storyboard #4"))
        self.assertTrue(B.usar_higgsfield("apruebo y usa higgsfield"))
        self.assertTrue(B.usar_higgsfield("aprobado con higgsfield"))


class Regresion0625(unittest.TestCase):
    def test_en_la_mac_se_publica_por_el_a1_aunque_direccion_a1_se_importe(self):
        with mock.patch.object(D, "DA1", object()), mock.patch.dict(os.environ, {}, clear=False):
            os.environ.pop("STARSEED_DIRECCION_LOCAL", None)
            self.assertFalse(D.usar_a1_local())
        with mock.patch.object(D, "DA1", object()), mock.patch.dict(os.environ, {"STARSEED_DIRECCION_LOCAL": "1"}):
            self.assertTrue(D.usar_a1_local())


class Regresion0901(unittest.TestCase):
    def test_los_argumentos_al_a1_conservan_acentos_y_punto_medio(self):
        self.assertEqual(D._arg("01 Investigación · canal"), '"01 Investigación · canal"')
        self.assertNotIn("\\u00", D._arg("Publicación · difusión"))

    def test_la_critica_no_usa_el_orden_de_diseno(self):
        cri = D.tarea(D.PLAN_PRD1201, 4, "M", "01 Guion", "CRI", "", "X-CRI")
        var = D.tarea(D.PLAN_PRD1201, 4, "M", "01 Guion", "VAR", "", "X-VAR")
        self.assertNotIn("rol", cri)
        self.assertEqual(var["rol"], "diseno")


class Planes1201b(unittest.TestCase):
    """01-12 17:52: #3 aprobado → PAZ1201 (v3 de 00–03, 05, 06, 04); #14 identidad gráfica audiovisual → IDA1201."""

    def test_planes_fijos_y_orden_de_etapas(self):
        # 01-12 19:48: los próximos pasos de #3 (PAZ1202) van primero; la v3 de 00–03 (PAZ1201) al final y sin avisos.
        self.assertEqual([p["id"] for p in D.PLANES_FIJOS], ["PAZ1202", "IDA1201", "PRD1201", "PAZ1201"])
        self.assertEqual([D.clave_etapa(e) for e in D.etapas_del_plan(D.PLAN_PAZ1202, 3)], ["05", "06", "04", "07", "ps"])
        self.assertEqual([D.clave_etapa(e) for e in D.etapas_del_plan(D.PLAN_PAZ1201, 3)], ["00", "01", "02", "03"])
        self.assertFalse(D.PLAN_PAZ1201["avisar"])
        self.assertEqual(D.etapas_del_plan(D.PLAN_IDA1201, 14)[2], "02 Manual de identidad audiovisual")

    def test_ids_del_paz_no_chocan_con_los_del_prd1201(self):
        self.assertEqual(D.base_id("PAZ1201", 3, "00 Ficha y plan", "INV"), "PAZ1201-03-00-INV")
        self.assertNotEqual(D.salida("PAZ1201", 3, "00 Ficha y plan", "FIN"), D.salida("PRD1201", 3, "00 Ficha y plan", "FIN"))

    def test_entregable_y_enfoque_por_plan(self):
        self.assertIn("CITA LITERAL", D.entregable(3, "05 Referencias", "", D.PLAN_PAZ1202))
        self.assertIn("NO se genera nada", D.entregable(3, "07 Higgsfield", "", D.PLAN_PAZ1202))
        self.assertIn("MANUAL DE IDENTIDAD", D.entregable(14, "02 Manual de identidad audiovisual", "", D.PLAN_IDA1201))
        self.assertIn("PLAN DE EJECUCIÓN", D.entregable(3, "05 Referencias"))  # sin plan, el genérico de siempre
        with mock.patch.object(D, "resultado", return_value=None):
            p = D.prompt(D.PLAN_PAZ1202, 3, "Una solución para la paz :)", "04 Bocetos Blender", "VAR", "", {})
        self.assertIn("aprobó (01-12 17:52)", p)
        self.assertIn("PREVISUALIZACIÓN PROFESIONAL", p)
        self.assertIn("NUNCA nombres", p)

    def test_hereda_lo_aprobado_en_prd1201(self):
        def falso(pid, n, etapa, paso):
            if pid == "PRD1201":
                return {"propuestas": [{"titulo": "x", "cuerpo": "TEXTO-%s-%s" % (D.clave_etapa(etapa), paso)}]}
            return None
        with mock.patch.object(D, "resultado", side_effect=falso):
            p = D.prompt(D.PLAN_PAZ1201, 3, "Paz", "01 Guion", "INV", "", {})
        self.assertIn("Versión aprobada en PRD1201", p)
        self.assertIn("TEXTO-01-FIN2", p)
        self.assertIn("Recomendaciones aprobadas", p)

    def test_espera_a_la_web_solo_en_el_inv_marcado_y_con_caducidad(self):
        plan = dict(D.PLAN_PAZ1202, web_hasta=1000)
        with mock.patch.object(D, "WEB_DISPONIBLE", False):
            self.assertTrue(D.web_espera(plan, "05 Referencias", "INV", ahora=999))
            self.assertFalse(D.web_espera(plan, "05 Referencias", "VAR", ahora=999))
            self.assertFalse(D.web_espera(plan, "01 Guion", "INV", ahora=999))
            self.assertFalse(D.web_espera(plan, "05 Referencias", "INV", ahora=1001))
        with mock.patch.object(D, "WEB_DISPONIBLE", True):
            self.assertFalse(D.web_espera(plan, "05 Referencias", "INV", ahora=999))

    def test_prioridad_por_plan_y_sin_higgsfield_en_04(self):
        t = D.tarea(D.PLAN_PAZ1202, 3, "Paz", "04 Bocetos Blender", "FIN", "", "PAZ1202-03-04-FIN")
        self.assertEqual(t["prioridad"], 99)
        self.assertIn("INTENCIÓN", t["prompt"])
        self.assertIn("solo en esa voz", t["prompt"])
        self.assertLessEqual(len(t["prompt"]), D.LIMITE_PROMPT + 200)


class Atasco1201(unittest.TestCase):
    """01-12: pasos «sustituida» o «en_curso» sin cola viva bloqueaban los huecos del director durante horas."""

    def test_sustituida_es_terminal(self):
        self.assertIn("sustituida", D.TERMINALES)

    def test_en_curso_sin_cola_viva_se_pierde_a_los_45_min(self):
        self.assertTrue(D.es_perdida("en_curso", False, 50 * 60))
        self.assertFalse(D.es_perdida("en_curso", False, 30 * 60))
        self.assertFalse(D.es_perdida("en_curso", True, 40 * 3600))
        self.assertTrue(D.es_perdida(None, False, 3600))
        self.assertFalse(D.es_perdida(None, False, 600))


class Motores1201g(unittest.TestCase):
    """DAV1201G: Antigravity (Gemini 4) y Codex (ChatGPT, con crédito) en la dirección, con enrutado por paso."""

    def test_rutas_por_paso(self):
        P = dict(D.PLAN_PAZ1201, equipo_claude=False)  # rutas sin el equipo Claude (EQC1205 las prueba aparte)
        self.assertEqual(D.ruta_paso(P, 3, "05 Referencias", "INV"), ["agy:gemini-4-neon-high", "codex:gpt-5.6-sol", "enjambre"])
        self.assertEqual(D.ruta_paso(P, 3, "00 Ficha y plan", "VAR")[0], "agy:gemini-4-hydrogen-high")
        self.assertEqual(D.ruta_paso(P, 3, "Próximos pasos", "FIN")[0], "agy:gemini-4-hydrogen-high")
        self.assertEqual(D.ruta_paso(P, 3, "02 Storyboard", "FIN2")[0], "agy:gemini-4-neon-high")

    def test_la_critica_siempre_es_de_otra_familia(self):
        P = dict(D.PLAN_PAZ1201, equipo_claude=False)
        self.assertEqual(D.ruta_paso(P, 3, "01 Guion", "CRI", autor="antigravity/gemini-4-neon-high"), ["codex:gpt-5.6-sol", "enjambre"])
        self.assertEqual(D.ruta_paso(P, 3, "01 Guion", "CRI", autor="codex/gpt-5.6-terra"), ["agy:gemini-4-neon-high", "enjambre"])
        self.assertEqual(D.ruta_paso(P, 3, "01 Guion", "CRI2", autor="nim/minimaxai/minimax-m3.1-flash")[0], "agy:gemini-4-neon-high")

    def test_aprende_de_las_notas(self):
        notas = {"antigravity/gemini-4-neon-high": {"suma": 180.0, "n": 3}, "nim/minimaxai/minimax-m3.1-flash": {"suma": 1206.4, "n": 16}}
        self.assertEqual(D.ruta_paso(D.PLAN_PAZ1201, 3, "01 Guion", "VAR", notas=notas)[0], "enjambre")
        self.assertEqual(D.ruta_paso(D.PLAN_PAZ1201, 3, "01 Guion", "INV", notas=notas)[0], "agy:gemini-4-neon-high")
        buenas = {"antigravity/gemini-4-neon-high": {"suma": 240.0, "n": 3}, "nim/minimaxai/minimax-m3.1-flash": {"suma": 1206.4, "n": 16}}
        self.assertEqual(D.ruta_paso(D.PLAN_PAZ1201, 3, "01 Guion", "VAR", notas=buenas)[0], "agy:gemini-4-neon-high")

    def test_motor_libre_respeta_cupo_y_huecos(self):
        with mock.patch.object(D, "codex_listo", return_value=False), mock.patch.object(D, "agy_listo", return_value=True):
            self.assertFalse(D.motor_libre("codex:gpt-5.6-sol", {}))
            self.assertTrue(D.motor_libre("agy:gemini-4-neon-high", {"agy": D.AGY_MAX - 1}))
            self.assertFalse(D.motor_libre("agy:gemini-4-neon-high", {"agy": D.AGY_MAX}))
            self.assertTrue(D.motor_libre("enjambre", {}))
        with mock.patch.object(D, "codex_listo", return_value=True):
            self.assertTrue(D.motor_libre("codex:gpt-5.6-sol", {}))
            self.assertFalse(D.motor_libre("codex:gpt-5.6-sol", {"codex": D.CODEX_MAX}))

    def test_propuestas_de_texto(self):
        self.assertEqual(D.propuestas_de_texto('```json\n{"propuestas":[{"titulo":"a","cuerpo":"b"}]}\n```')[0]["cuerpo"], "b")
        self.assertEqual(len(D.propuestas_de_texto('Aquí va: [{"titulo":"x","cuerpo":"y"},{"titulo":"z","cuerpo":""}] fin')), 1)
        self.assertEqual(D.propuestas_de_texto("sin json"), [])

    def _trabajo(self, tmp, motor, modelo):
        ruta = os.path.join(tmp, "t.json")
        D.escribir(ruta, {"tid": "PAZ1201-03-01-VAR", "motor": motor, "modelo": modelo, "estado": "en_curso", "t": 0,
                          "salida": "starseed_memory_root/imaginacion/agentes/paz1201-03-01-var.json", "agente": "guionista",
                          "prompt": "P"})
        return ruta

    def test_trabajador_antigravity_escribe_la_salida_del_paso(self):
        with tempfile.TemporaryDirectory() as tmp:
            ruta = self._trabajo(tmp, "agy", "gemini-4-neon-high")
            r = mock.Mock(returncode=0, stdout=json.dumps({"response": '{"propuestas":[{"titulo":"V","cuerpo":"texto"}]}'}))
            with mock.patch.object(D, "REPO", tmp), mock.patch.object(D, "log"), \
                    mock.patch.dict("sys.modules", {"escritor_agy": None, "antigravity_flota": None}), \
                    mock.patch.object(D.subprocess, "run", return_value=r) as run:
                self.assertEqual(D.trabajo_agy(ruta), 0)
            cmd = run.call_args[0][0]
            self.assertIn("--sandbox", cmd)
            self.assertIn("--disable-slash-commands", cmd)
            self.assertNotIn("--dangerously-skip-permissions", cmd)
            doc = D.leer(os.path.join(tmp, "starseed_memory_root/imaginacion/agentes/paz1201-03-01-var.json"), {})
            self.assertEqual(doc["modelo"], "antigravity/gemini-4-neon-high")
            self.assertEqual(D.leer(ruta, {})["estado"], "informe")
            self.assertNotIn("prompt", D.leer(ruta, {}))

    def test_trabajador_codex_sin_cuota_anota_y_devuelve_el_paso(self):
        cc = mock.Mock()
        cc.modelo_vigente.return_value = "gpt-5.6-terra"
        cc.agotado_en.return_value = True
        cc.horas_de_cuota.return_value = 5.0
        with tempfile.TemporaryDirectory() as tmp:
            ruta = self._trabajo(tmp, "codex", "gpt-5.6-sol")
            r = mock.Mock(returncode=1, stdout="", stderr="You've hit your usage limit. Try again at Dec 22nd, 2026 8:12 PM")
            with mock.patch.object(D, "REPO", tmp), mock.patch.object(D, "log"), \
                    mock.patch.dict("sys.modules", {"cupo_codex": cc}), mock.patch.object(D.subprocess, "run", return_value=r) as run:
                self.assertEqual(D.trabajo_agy(ruta), 1)
            self.assertIn("read-only", run.call_args[0][0])
            cc.anotar.assert_called_once()
            self.assertEqual(D.leer(ruta, {})["estado"], "fallo")
            self.assertFalse(os.path.exists(os.path.join(tmp, "starseed_memory_root")))

    def test_estado_de_un_trabajo_muerto_es_fallo(self):
        self.assertEqual(D.agy_estado({"estado": "en_curso", "pid": 999999, "t": 0}), "fallo")
        self.assertEqual(D.agy_estado({"estado": "informe"}), "informe")


class Lector1201g(unittest.TestCase):
    """01-12 18:55: el primer VAR de Gemini 4 (226 s) se perdió por el formato, no por el contenido."""

    def test_json_con_saltos_de_linea_literales_en_cuerpo(self):
        crudo = '{"propuestas": [{"titulo": "Versión sobria", "cuerpo": "línea 1\nlínea 2\n| a | b |"}]}'
        self.assertEqual(D.propuestas_de_texto(crudo)[0]["titulo"], "Versión sobria")

    def test_markdown_largo_sin_json_se_corta_por_encabezados(self):
        md = "\n".join(["# Versión sobria · Raíz", "x" * 400, "## Versión expresiva · Luz", "y" * 400, "## Versión experimental · Red", "z" * 300])
        ps = D.propuestas_de_texto(md)
        self.assertEqual([p["titulo"] for p in ps], ["Versión sobria · Raíz", "Versión expresiva · Luz", "Versión experimental · Red"])
        self.assertEqual(D.propuestas_de_texto("corto y sin json"), [])


class ProximosPasos1201c(unittest.TestCase):
    """01-12 19:48: «me están enviando mensajes de los mismos pasos ya aprobados, no de los próximos (04, 05, 06 y 07)»."""

    def test_05_y_06_arrancan_ya_y_04_espera_a_06(self):
        P = D.PLAN_PAZ1202
        self.assertEqual(D.deps(P, 3, "05 Referencias", "INV"), [])
        self.assertEqual(D.deps(P, 3, "06 Assets (texturas, HDRI, audio, tipografías)", "INV"), [])
        self.assertEqual(D.deps(P, 3, "04 Bocetos Blender", "INV"), [(3, "06 Assets (texturas, HDRI, audio, tipografías)", "FIN")])
        self.assertEqual(D.deps(P, 3, "07 Higgsfield", "INV"), [(3, "04 Bocetos Blender", "FIN")])

    def test_parte_de_lo_aprobado_y_de_lo_producido(self):
        def falso(pid, n, etapa, paso):
            if pid == "PRD1201" and etapa[:2] in ("01", "02", "03"):
                return {"propuestas": [{"titulo": "x", "cuerpo": "APROBADO-%s" % etapa[:2]}]}
            if pid == "PAZ1202" and etapa[:2] == "05" and paso == "FIN":
                return {"propuestas": [{"titulo": "x", "cuerpo": "REFERENCIAS-NUEVAS"}]}
            return None
        with mock.patch.object(D, "resultado", side_effect=falso):
            p5 = D.prompt(D.PLAN_PAZ1202, 3, "Paz", "05 Referencias", "INV", "", {})
            p7 = D.prompt(D.PLAN_PAZ1202, 3, "Paz", "07 Higgsfield", "VAR", "", {})
        self.assertIn("APROBADO-01", p5)
        self.assertIn("aprobado en PRD1201", p5)
        self.assertIn("REFERENCIAS-NUEVAS", p7)
        self.assertIn("NO se genera nada", p7)

    def test_la_investigacion_con_citas_va_a_hermes_y_espera_si_no_hay_hueco(self):
        P = dict(D.PLAN_PAZ1202, web_hasta=10 ** 12)
        self.assertEqual(D.ruta_paso(P, 3, "05 Referencias", "INV"), ["hermes:web"])
        self.assertEqual(D.ruta_paso(dict(P, web_hasta=0), 3, "05 Referencias", "INV")[0], "hermes:web")
        self.assertEqual(D.ruta_paso(P, 3, "06 Assets (texturas, HDRI, audio, tipografías)", "INV")[0], "agy:gemini-4-neon-high")
        with mock.patch.object(D.os.path, "exists", return_value=True):
            self.assertFalse(D.motor_libre("hermes:web", {"hermes": D.HERMES_MAX}))
            self.assertTrue(D.motor_libre("hermes:web", {}))

    def test_la_web_ya_esta_disponible_y_el_inv_web_no_cae_al_enjambre(self):
        self.assertTrue(D.WEB_DISPONIBLE)
        self.assertEqual(D.ruta_paso(dict(D.PLAN_PAZ1202, web_hasta=10 ** 12), 3, "05 Referencias", "INV"), ["hermes:web"])
        p = D.prompt(D.PLAN_IDA1201, 14, "Identidad", "01 Auditoría y referencias de identidad", "INV", "", {})
        self.assertNotIn("SIN BÚSQUEDA WEB EN ESTE PASO", p)

    def test_verificacion_de_citas(self):
        texto = ('- «El nuevo plan incluye 46 actuaciones y más de 3,5 millones de euros» — Ajuntament, 2026 '
                 'https://ejemplo.org/plan\n- Dato inventado «esta frase no existe en ninguna parte del mundo real» '
                 'https://ejemplo.org/otra')
        paginas = {"https://ejemplo.org/plan": (200, "<p>El nuevo plan incluye 46 actuaciones y más de 3,5 millones de euros.</p>"),
                   "https://ejemplo.org/otra": (200, "<p>nada</p>")}
        filas, resumen = D.verificar_citas(texto, bajar=lambda u: paginas[u])
        self.assertEqual(filas[0][1], "verificada")
        self.assertEqual(filas[1][1], "url viva, cita por verificar")
        self.assertIn("1 de 2", resumen)

    def test_trabajador_hermes(self):
        with tempfile.TemporaryDirectory() as tmp:
            ruta = os.path.join(tmp, "t.json")
            D.escribir(ruta, {"tid": "PAZ1202-03-05-INV", "motor": "hermes", "modelo": "web", "estado": "en_curso", "t": 0,
                              "salida": "starseed_memory_root/imaginacion/agentes/paz1202-03-05-inv.json", "prompt": "P"})
            r = mock.Mock(returncode=0, stdout='{"propuestas":[{"titulo":"Hallazgos","cuerpo":"«una cita bastante larga para verificar aquí» https://x.org/a"}]}')
            with mock.patch.object(D, "REPO", tmp), mock.patch.object(D, "log"), \
                    mock.patch.object(D.subprocess, "run", return_value=r), \
                    mock.patch.object(D, "verificar_citas", return_value=([("https://x.org/a", "verificada", 1, 1)], "1 de 1 fuentes verificadas")):
                self.assertEqual(D.trabajo_agy(ruta), 0)
            doc = D.leer(os.path.join(tmp, "starseed_memory_root/imaginacion/agentes/paz1202-03-05-inv.json"), {})
            self.assertEqual(doc["modelo"], "hermes/web")
            self.assertEqual(doc["propuestas"][-1]["titulo"], "Verificación de fuentes y citas (MetaGenesis)")


class Hermes1201(unittest.TestCase):
    """01-12 20:06: dos `hermes -z` a la vez caen por ~/.hermes/state.db; la investigación con web no cae a la flota sin web."""

    def test_un_hermes_a_la_vez_y_reintentos_con_web(self):
        self.assertEqual(D.HERMES_MAX, 1)
        self.assertGreaterEqual(D.HERMES_REINTENTOS, 2)
        with mock.patch.object(D.os.path, "exists", return_value=True):
            self.assertFalse(D.motor_libre("hermes:web", {"hermes": 1}))


class NotasDeDireccion1224(unittest.TestCase):
    """Las notas de Maggasukha llegan a cada paso, sin recortar y sin mezclar proyectos."""

    def setUp(self):
        self.d = tempfile.TemporaryDirectory()
        self.addCleanup(self.d.cleanup)
        self.libro = os.path.join(self.d.name, "n.jsonl")
        p = mock.patch.object(D.PA, "LIBRO", self.libro)
        p.start()
        self.addCleanup(p.stop)

    def _prompt(self, paso, largo=0, nombre="Una solución para la paz :)"):
        plan = D.PLAN_PAZ1202
        etapa = D.etapas_del_plan(plan, 3)[0]
        gordo = {"propuestas": [{"titulo": "Versión expresiva", "cuerpo": "x" * largo}]}
        with mock.patch.object(D, "resultado", return_value=gordo if largo else None):
            return D.prompt(plan, 3, nombre, etapa, paso, "")

    def test_llegan_a_todos_los_pasos_por_numero_y_enteras(self):
        D.PA.anotar("#03", "04", "decision", "Sin tronos en el Concilio. " + "z" * 400 + " FIN-A", "Maggasukha")
        D.PA.anotar("#3 · «Una solución para la paz :)»", "04", "eleccion", "Taller B", "Maggasukha")
        D.PA.anotar("#12 · Explicador", "01", "decision", "ES-DEL-12", "Maggasukha")
        for nombre in ("Una solución para la paz :)", "#3"):
            for paso in ("INV", "VAR", "CRI", "FIN", "CRI2", "FIN2", "VER"):
                for largo in (0, 30000):
                    t = self._prompt(paso, largo, nombre)
                    self.assertIn("Sin tronos", t, paso)
                    self.assertIn("FIN-A", t, paso)
                    self.assertIn("Taller B", t, paso)
                    self.assertNotIn("ES-DEL-12", t, paso)
                    self.assertLessEqual(len(t), D.LIMITE_PROMPT)

    def test_los_partes_automaticos_no_desplazan_una_decision(self):
        D.PA.anotar("#03", "04", "decision", "DECISION-VIEJA", "Maggasukha")
        for i in range(12):
            D.PA.anotar("#03", "04", "parte", "parte %d" % i, "taller-produccion")
        t = self._prompt("FIN2")
        self.assertIn("DECISION-VIEJA", t)
        self.assertIn("parte 11", t)
        self.assertNotIn("parte 3\n", t)

    def test_notas_antiguas_con_otra_clave_no_salen_vacias(self):
        with open(self.libro, "w", encoding="utf-8") as f:
            f.write(json.dumps({"fecha": "2026-12-06", "proyecto": "#03", "tipo": "decision", "nota": "Taller A"}) + "\n")
        self.assertIn("2026-12-06 · #03", self._prompt("FIN"))
        self.assertIn("Taller A", self._prompt("FIN"))

    def test_el_buzon_anota_una_vez_y_con_su_proyecto(self):
        self.assertEqual(D.anotar_del_buzon({"id": "a", "texto": "#03 04: nota: luz cálida\ny sin tronos"}), "detalle")
        self.assertEqual(D.anotar_del_buzon({"id": "b", "texto": "nota: más ritmo", "analisis": {"casos": [12]}}), "detalle")
        self.assertIsNone(D.anotar_del_buzon({"id": "c", "texto": "prepara el guion"}))
        notas = D.PA.notas()
        self.assertEqual([(x["proyecto"], x["paso"], x["texto"]) for x in notas],
                         [("#03", "04", "luz cálida\ny sin tronos"), ("#12", "", "más ritmo")])
        self.assertIn("luz cálida", self._prompt("FIN"))
