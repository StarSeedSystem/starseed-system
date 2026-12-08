# -*- coding: utf-8 -*-
"""Pruebas sin disco, procesos ni red de la selección económica de tareas."""

import os
import sys
import unittest
from datetime import datetime


DIRECTORIO = os.path.dirname(os.path.abspath(__file__))
if DIRECTORIO not in sys.path:
    sys.path.insert(0, DIRECTORIO)

from vigilante_logica import (  # noqa: E402
    es_motivo_de_arbol_sucio,
    id_en_asuntos,
    motivo_de_salida,
    seleccionar_pendientes,
    ultima_salida,
)


class UltimaSalidaTest(unittest.TestCase):
    def test_recoge_codigo_y_motivo_de_la_ultima_linea_no_vacia(self):
        lineas = [
            "arrancando orquestador con 3 tareas",
            "working tree de main con cambios sin commit: 1 archivos — no arranco",
            "",
            "__EXIT__=2",
        ]
        self.assertEqual(
            ultima_salida(lineas),
            (2, "working tree de main con cambios sin commit: 1 archivos — no arranco"),
        )

    def test_sin_marca_exit_no_hay_cierre(self):
        self.assertEqual(ultima_salida(["todo bien", ""]), (None, ""))

    def test_gana_la_ultima_marca_y_el_motivo_se_recorta(self):
        lineas = ["primera causa", "__EXIT__=1", "x" * 300, "__EXIT__=0"]
        codigo, motivo = ultima_salida(lineas)
        self.assertEqual(codigo, 0)
        self.assertEqual(motivo, "x" * 200)


class MotivoDeSalidaTest(unittest.TestCase):
    """(2026-10-25, ENJ1025A) El orquestador cierra su negativa con líneas «  ajeno: ruta». El
    motivo era solo la última («ajeno: informe_analisis.md»): sin «cambios sin commit» el vigilante
    no llamaba a su cura y el enjambre estuvo ~29 h parado por un informe suelto."""

    REGISTRO = [
        "arrancando orquestador con 3 tareas",
        "working tree de main con cambios sin commit: 1 archivos — no arranco",
        "  ajeno: informe_analisis.md",
        "",
        "__EXIT__=2",
        "",
    ]

    def test_el_caso_real_pierde_la_frase_con_ultima_salida(self):
        codigo, motivo = ultima_salida(self.REGISTRO)
        self.assertEqual(codigo, 2)
        self.assertNotIn("cambios sin commit", motivo)

    def test_motivo_completo_une_titular_y_detalle(self):
        self.assertEqual(
            motivo_de_salida(self.REGISTRO),
            "working tree de main con cambios sin commit: 1 archivos — no arranco"
            " · ajeno: informe_analisis.md",
        )
        self.assertTrue(es_motivo_de_arbol_sucio(motivo_de_salida(self.REGISTRO)))

    def test_varios_ajenos_en_orden(self):
        reg = ["working tree de main con cambios sin commit: 2 archivos — no arranco",
               "  ajeno: a.ts", "  ajeno: b.ts", "__EXIT__=2"]
        self.assertEqual(
            motivo_de_salida(reg),
            "working tree de main con cambios sin commit: 2 archivos — no arranco"
            " · ajeno: a.ts · ajeno: b.ts",
        )

    def test_sin_detalle_es_como_ultima_salida(self):
        reg = ["arrancando", "ninguna pasarela escribe ahora mismo — no arranco.", "", "__EXIT__=3"]
        self.assertEqual(motivo_de_salida(reg), ultima_salida(reg)[1])

    def test_sin_marca_exit_no_hay_motivo(self):
        self.assertEqual(motivo_de_salida(["todo bien", ""]), "")
        self.assertEqual(motivo_de_salida([]), "")

    def test_gana_la_ultima_marca(self):
        reg = ["causa vieja", "  detalle viejo", "__EXIT__=1", "otra causa", "__EXIT__=2"]
        self.assertEqual(motivo_de_salida(reg), "otra causa")

    def test_el_titular_sobrevive_al_recorte(self):
        reg = ["working tree de main con cambios sin commit: 9 archivos — no arranco"] + \
              ["  ajeno: " + "x" * 80 for _ in range(10)] + ["__EXIT__=2"]
        motivo = motivo_de_salida(reg, tope=300)
        self.assertEqual(len(motivo), 300)
        self.assertTrue(es_motivo_de_arbol_sucio(motivo))

    def test_es_motivo_de_arbol_sucio(self):
        self.assertTrue(es_motivo_de_arbol_sucio("working tree de main con cambios sin commit: 1"))
        self.assertTrue(es_motivo_de_arbol_sucio("  ajeno: x.md"))
        self.assertFalse(es_motivo_de_arbol_sucio("ninguna pasarela escribe ahora mismo"))
        self.assertFalse(es_motivo_de_arbol_sucio(None))
        self.assertFalse(es_motivo_de_arbol_sucio(""))


class VigilanteLogicaTest(unittest.TestCase):
    def test_ignora_colas_automaticas_derivadas(self):
        colas = [("cola-auto-0910.json", [{"id": "A1"}])]
        self.assertEqual(seleccionar_pendientes(colas, {}, []), [])

    def test_una_tarea_repetida_solo_aparece_una_vez(self):
        colas = [
            ("cola-311.json", [{"id": "A1", "titulo": "nueva"}]),
            ("cola-210.json", [{"id": "A1", "titulo": "vieja"}]),
        ]
        salida = seleccionar_pendientes(colas, {}, [])
        self.assertEqual(salida, [{"id": "A1", "titulo": "nueva"}])

    def test_no_reintenta_estados_cerrados_o_de_decision_humana(self):
        tareas = [{"id": tid} for tid in ("A1", "A2", "A3", "A4")]
        progreso = {
            "A1": {"estado": "commit"},
            "A2": {"estado": "sin_cambios"},
            "A3": {"estado": "bloqueada"},
            "A4": {"estado": "rechazada"},
        }
        self.assertEqual(
            seleccionar_pendientes([("cola-311.json", tareas)], progreso, []), []
        )

    def test_git_manda_sobre_un_en_curso_obsoleto(self):
        tareas = [{"id": "R1F"}, {"id": "R10"}]
        progreso = {"R1F": {"estado": "en_curso"}, "R10": {"estado": "en_curso"}}
        asuntos = ["Ola 228 · R1F: corrección integrada"]
        self.assertEqual(
            seleccionar_pendientes([("cola-311.json", tareas)], progreso, asuntos),
            [{"id": "R10"}],
        )

    def test_el_id_se_reconoce_como_token_completo(self):
        self.assertTrue(id_en_asuntos("V2", ["Ola 228 · V2: voces"]))
        self.assertFalse(id_en_asuntos("R1", ["Ola 228 · R10: otra tarea"]))
        self.assertFalse(id_en_asuntos("MD1", ["enjambre: reparto a la nube (CC2, MD1, JV3)"]))
        self.assertTrue(id_en_asuntos("NE3-1", ["345 · NE3-1: Cliente tipado"]))

    def test_modelo_siguiente_reemplaza_modelo_de_la_cola(self):
        tareas = [{"id": "M1", "modelo": "nvidia/x"}]
        progreso = {
            "M1": {
                "estado": "en_curso",
                "modelo_siguiente": "anthropic/claude-haiku-4-5",
            }
        }
        salida = seleccionar_pendientes([("cola-311.json", tareas)], progreso, [])
        self.assertEqual(len(salida), 1)
        self.assertEqual(salida[0]["modelo"], "anthropic/claude-haiku-4-5")
        # Verificar que la lista original no se mutó
        self.assertEqual(tareas[0]["modelo"], "nvidia/x")

    def test_sin_modelo_siguiente_conserva_el_de_la_cola(self):
        tareas = [{"id": "M2", "modelo": "xkiro/qwen"}]
        progreso = {"M2": {"estado": "en_curso"}}
        salida = seleccionar_pendientes([("cola-311.json", tareas)], progreso, [])
        self.assertEqual(len(salida), 1)
        self.assertEqual(salida[0]["modelo"], "xkiro/qwen")


class OrdenPorPrioridadTest(unittest.TestCase):
    """Con `ahora` la cola se reordena por prioridad; sin él, nada cambia."""

    AHORA = datetime(2026, 9, 14, 12, 0, 0)

    def test_sin_ahora_el_orden_es_el_del_archivo(self):
        tareas = [{"id": "B1"}, {"id": "A1", "depende": ["B1"]}]
        salida = seleccionar_pendientes([("cola-311.json", tareas)], {}, [])
        self.assertEqual([t["id"] for t in salida], ["B1", "A1"])

    def test_con_ahora_quien_desbloquea_mas_va_primero(self):
        tareas = [
            {"id": "Z1"},
            {"id": "B1"},
            {"id": "A1", "depende": ["B1"]},
            {"id": "A2", "depende": ["B1"]},
        ]
        salida = seleccionar_pendientes(
            [("cola-311.json", tareas)], {}, [], ahora=self.AHORA
        )
        self.assertEqual(salida[0]["id"], "B1")

    def test_con_ahora_lo_bloqueado_no_sale(self):
        tareas = [{"id": "B1"}, {"id": "A1", "depende": ["B1"]}]
        salida = seleccionar_pendientes(
            [("cola-311.json", tareas)], {}, [], ahora=self.AHORA
        )
        self.assertEqual([t["id"] for t in salida], ["B1"])
        progreso = {"B1": {"estado": "commit"}}
        salida2 = seleccionar_pendientes(
            [("cola-311.json", tareas)], progreso, [], ahora=self.AHORA
        )
        self.assertEqual([t["id"] for t in salida2], ["A1"])

    def test_sin_modulo_prioridad_se_devuelve_el_orden_del_archivo(self):
        tareas = [{"id": "Z1"}, {"id": "B1"}, {"id": "A1", "depende": ["B1"]}]
        import vigilante_logica

        original = vigilante_logica.prioridad_logica
        try:
            vigilante_logica.prioridad_logica = None
            salida = seleccionar_pendientes(
                [("cola-311.json", tareas)], {}, [], ahora=self.AHORA
            )
        finally:
            vigilante_logica.prioridad_logica = original
        self.assertEqual([t["id"] for t in salida], ["Z1", "B1", "A1"])



class Correcciones(unittest.TestCase):
    def test_aplica_solo_campos_permitidos_y_no_muta(self):
        from vigilante_logica import aplicar_correcciones
        prog = {"A": {"estado": "commit", "sha": "abc", "nota": "vieja"}, "B": {"estado": "sin_cambios"}}
        nuevo, aplicadas = aplicar_correcciones(prog, {
            "A": {"estado": "pendiente", "nota": "reintento", "sha": "NO", "t": "2026-09-20 06:30"},
            "C": {"estado": "pendiente", "medio": "mac"},
            "D": {"nota": "sin estado: se ignora"},
        })
        self.assertEqual(sorted(aplicadas), ["A", "C"])
        self.assertEqual(nuevo["A"]["estado"], "pendiente")
        self.assertEqual(nuevo["A"]["sha"], "abc")
        self.assertEqual(nuevo["A"]["corregido"], "2026-09-20 06:30")
        self.assertEqual(nuevo["C"], {"estado": "pendiente", "medio": "mac", "corregido": "director"})
        self.assertNotIn("D", nuevo)
        self.assertEqual(prog["A"]["estado"], "commit")

    def test_una_correccion_vieja_no_desintegra(self):
        from vigilante_logica import aplicar_correcciones
        prog = {"PT1009Cb": {"estado": "commit", "t": "2026-10-08 17:50:00"}}
        vieja = {"PT1009Cb": {"estado": "pendiente", "nota": "director: reintento", "t": "2026-10-08 17:22:49"}}
        nuevo, aplicadas = aplicar_correcciones(prog, vieja)
        self.assertEqual(aplicadas, [])
        self.assertEqual(nuevo["PT1009Cb"]["estado"], "commit")
        # una posterior (reabrirla a propósito) sí manda
        nueva = {"PT1009Cb": {"estado": "pendiente", "t": "2026-10-08 18:10:00"}}
        self.assertEqual(aplicar_correcciones(prog, nueva)[1], ["PT1009Cb"])

    def test_una_correccion_vieja_no_reabre_lo_cerrado_de_otra_manera(self):
        # (2026-12-07, SUP1207G) FIX1126As-d2b: sustituida a las 12:06, reabierta a las 12:23 por una corrección de las 07:17.
        from vigilante_logica import aplicar_correcciones
        for estado in ("sustituida", "rechazada", "descartada", "informe", "integrada"):
            prog = {"X": {"estado": estado, "t": "2026-12-07 12:06:56"}}
            vieja = {"X": {"estado": "pendiente", "nota": "director: reintento gratuito 1/8", "t": "2026-12-07 07:17:31"}}
            nuevo, aplicadas = aplicar_correcciones(prog, vieja)
            self.assertEqual((aplicadas, nuevo["X"]["estado"]), ([], estado))
            # una posterior (reabrirla a propósito) sí manda
            nueva = {"X": {"estado": "pendiente", "t": "2026-12-07 12:30:00"}}
            self.assertEqual(aplicar_correcciones(prog, nueva)[1], ["X"])
        # lo que no está cerrado se corrige como siempre, aunque la corrección sea anterior
        prog = {"X": {"estado": "interrumpida", "t": "2026-12-07 12:06:56"}}
        self.assertEqual(aplicar_correcciones(prog, vieja)[1], ["X"])

    def test_vacio_devuelve_lo_mismo(self):
        from vigilante_logica import aplicar_correcciones
        prog = {"A": {"estado": "commit"}}
        self.assertEqual(aplicar_correcciones(prog, {}), (prog, []))
        self.assertEqual(aplicar_correcciones(prog, None), (prog, []))



class IdsColisionados(unittest.TestCase):
    def test_detecta_ids_ya_integrados_por_otra_ola(self):
        from vigilante_logica import ids_colisionados
        asuntos = ["Ola 234 · mundo · W1: Simulación", "345 · NE3-1: algo", "reparto a la nube (CC2, W2)"]
        tareas = [{"id": "W1"}, {"id": "W2"}, {"id": "NE3-1"}, {"id": "CB1"}]
        self.assertEqual(ids_colisionados(tareas, asuntos, {"NE3-1": {"estado": "commit"}}), ["W1"])
        self.assertEqual(ids_colisionados(tareas, asuntos, {}), ["W1", "NE3-1"])


class DependenciaYaEnMain(unittest.TestCase):
    # (2026-09-24) p318I está en main desde el 13 y no tiene entrada en progreso: p318Jb
    # ya no se queda bloqueada por ella.

    def test_se_quita_la_dependencia_integrada(self):
        import vigilante_logica as V
        colas = [("cola-reintentos.json", [{"id": "p318Jb", "depende": ["p318I", "VIVA"]}])]
        asuntos = ["Ola 318 · Director · p318I: la pestaña Director monta ControlDirectores"]
        t = V.seleccionar_pendientes(colas, {"VIVA": {"estado": "en_curso"}}, asuntos)[0]
        self.assertEqual(t["depende"], ["VIVA"])
        self.assertEqual(t["dependencias_ya_en_main"], ["p318I"])

    def test_sin_asuntos_no_cambia_nada(self):
        import vigilante_logica as V
        colas = [("cola-x.json", [{"id": "B", "depende": ["A"]}])]
        self.assertEqual(V.seleccionar_pendientes(colas, {}, [])[0]["depende"], ["A"])


class SucesoraCumpleLaDependencia(unittest.TestCase):
    """(2026-10-08) CAMR1005F espera a CAMR1005Db; si la integra su sucesora Dc, se cumple."""

    def test_base_de_cadena(self):
        import vigilante_logica as V
        self.assertEqual(V.base_de_cadena("CAMR1005Db"), "CAMR1005D")
        self.assertEqual(V.base_de_cadena("p318Jc"), "p318J")
        self.assertEqual(V.base_de_cadena("c313_QW4"), "c313_QW4")

    def test_la_sucesora_integrada_libera_a_quien_esperaba(self):
        colas = [("cola-camr-1005c.json", [{"id": "CAMR1005F", "depende": ["CAMR1005Db"]}])]
        progreso = {"CAMR1005Db": {"estado": "fallo_tsc"}, "CAMR1005Dc": {"estado": "commit"}}
        t = seleccionar_pendientes(colas, progreso, [])[0]
        self.assertEqual(t["depende"], [])
        self.assertEqual(t["dependencias_ya_en_main"], ["CAMR1005Db"])

    def test_sin_sucesora_integrada_sigue_esperando(self):
        colas = [("cola-camr-1005c.json", [{"id": "CAMR1005F", "depende": ["CAMR1005Db"]}])]
        progreso = {"CAMR1005Db": {"estado": "fallo_tsc"}, "CAMR1005Dc": {"estado": "pendiente"}}
        self.assertEqual(seleccionar_pendientes(colas, progreso, [])[0]["depende"], ["CAMR1005Db"])


class EncargoYaEnMainTest(unittest.TestCase):
    """(SUP1208C) Un encargo viejo reabierto no se reparte si ya entró en main por otro eslabón de su cadena."""

    def _ids(self, tareas, progreso):
        return [t["id"] for t in seleccionar_pendientes([("cola-311.json", [{"id": i} for i in tareas])], progreso, [])]

    def test_su_sucesora_ya_esta_en_main(self):
        progreso = {"PRM1108Cb": {"estado": "pendiente"}, "PRM1108Cc": {"estado": "commit"}}
        self.assertEqual(self._ids(["PRM1108Cb", "PRM1108D"], progreso), ["PRM1108D"])

    def test_todas_sus_partes_ya_estan_en_main(self):
        progreso = {"ALM1121Ab": {"estado": "pendiente"}, "ALM1121Ab-d1": {"estado": "commit"},
                    "ALM1121Ab-d2": {"estado": "sustituida"}, "ALM1121Ab-d2b": {"estado": "commit"}}
        self.assertEqual(self._ids(["ALM1121Ab"], progreso), [])

    def test_con_una_parte_sin_hacer_se_sigue_ofreciendo(self):
        progreso = {"ALM1121Ab": {"estado": "pendiente"}, "ALM1121Ab-d1": {"estado": "commit"},
                    "ALM1121Ab-d2": {"estado": "sustituida"}}
        self.assertEqual(self._ids(["ALM1121Ab"], progreso), ["ALM1121Ab"])

    def test_la_continuacion_de_algo_hecho_se_sigue_ofreciendo(self):
        progreso = {"CON1206A": {"estado": "commit"}, "CON1206Ab": {"estado": "pendiente"},
                    "CON1206AB": {"estado": "commit"}, "CON1206B": {"estado": "commit"}}
        self.assertEqual(self._ids(["CON1206Ab"], progreso), ["CON1206Ab"])


if __name__ == "__main__":
    unittest.main()


class ColasDeCodigo(unittest.TestCase):
    """(2026-10-03) Los sueños nunca alimentan al orquestador de código ni a la nube."""

    def test_la_cola_de_suenos_no_es_de_codigo(self):
        from vigilante_logica import es_cola_de_codigo

        self.assertFalse(es_cola_de_codigo("cola-suenos-2026-09-29.json"))

    def test_la_propuesta_de_suenos_no_es_de_codigo(self):
        from vigilante_logica import es_cola_de_codigo

        self.assertFalse(es_cola_de_codigo("cola-suenos-propuesta-2026-09-29.json"))

    def test_una_cola_normal_si_lo_es(self):
        from vigilante_logica import es_cola_de_codigo

        self.assertTrue(es_cola_de_codigo("cola-412-widgets.json"))

    def test_las_copias_auto_siguen_fuera(self):
        from vigilante_logica import es_cola_de_codigo

        self.assertFalse(es_cola_de_codigo("cola-auto-1001-182357.json"))
