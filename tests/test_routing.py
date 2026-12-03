#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Pruebas unitarias del enrutador de tareas del enjambre (scripts/enjambre/medios.py).

Prueba las funciones puras de decisión de reparto sin tocar procesos ni red.
"""

import os
import sys
import unittest

# Añadir el directorio del enjambre al path para importar medios
ENJAMBRE_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "scripts", "enjambre")
if ENJAMBRE_DIR not in sys.path:
    sys.path.insert(0, ENJAMBRE_DIR)

import medios  # noqa: E402
from medios import (  # noqa: E402
    area_de_tarea,
    estado_medio,
    normalizar_medios,
    repartir,
    vencer_arriendos,
    arriendo_vigente,
    ordenar_medios,
    puntuacion_medio,
    registrar_resultado,
    tope_de_silencio,
    medios_para_la_foto,
    podar_medios,
    ficha_ide,
    partes_de_medio,
)


def medio(medio_id, ahora=1_000, capacidad=1, carga=0, avance=None, areas=None, prioridad=0, perfil=None):
    """Crea un medio de prueba con valores por defecto sensatos."""
    return {
        "id": medio_id,
        "activo": True,
        "latido": ahora,
        "avance": ahora if avance is None else avance,
        "bytes": 40,
        "capacidad": capacidad,
        "carga": carga,
        "areas": areas or ["*"],
        "prioridad": prioridad,
        "perfil": perfil or medio_id,
    }


def tarea(tid, archivos=None, titulo="", area=None, worktree="", reanudar=False):
    """Crea una tarea de prueba."""
    return {
        "id": tid,
        "archivos": archivos or [],
        "titulo": titulo,
        "area": area,
        "worktree": worktree,
        "reanudar": reanudar,
    }


class AreaDeTareaTest(unittest.TestCase):
    """Pruebas de detección de área a partir de archivos y título."""

    def test_area_explicita_tiene_prioridad(self):
        self.assertEqual(area_de_tarea(tarea("T1", area="api")), "api")
        self.assertEqual(area_de_tarea(tarea("T1", area="AUTOMATIZACIÓN")), "automatización")

    def test_area_por_archivos_test(self):
        self.assertEqual(area_de_tarea(tarea("T1", archivos=["src/lib/__tests__/foo.test.ts"])), "tests")
        self.assertEqual(area_de_tarea(tarea("T1", archivos=["tests/bar.spec.ts"])), "tests")
        self.assertEqual(area_de_tarea(tarea("T1", archivos=["vitest.config.ts"])), "tests")

    def test_area_por_archivos_datos(self):
        self.assertEqual(area_de_tarea(tarea("T1", archivos=["supabase/migrations/x.sql"])), "datos")
        self.assertEqual(area_de_tarea(tarea("T1", archivos=["schema.prisma"])), "datos")

    def test_area_por_archivos_api(self):
        self.assertEqual(area_de_tarea(tarea("T1", archivos=["src/app/api/x/route.ts"])), "api")
        self.assertEqual(area_de_tarea(tarea("T1", archivos=["server/route.ts"])), "api")

    def test_area_por_archivos_interfaz(self):
        self.assertEqual(area_de_tarea(tarea("T1", archivos=["components/ui/button.tsx"])), "interfaz")
        self.assertEqual(area_de_tarea(tarea("T1", archivos=["app/page.tsx"])), "interfaz")
        self.assertEqual(area_de_tarea(tarea("T1", archivos=["styles.css"])), "interfaz")

    def test_area_por_archivos_automatizacion(self):
        self.assertEqual(area_de_tarea(tarea("T1", archivos=["scripts/enjambre/x.py"])), "automatización")
        self.assertEqual(area_de_tarea(tarea("T1", archivos=["script.sh"])), "automatización")

    def test_area_por_archivos_documentacion(self):
        self.assertEqual(area_de_tarea(tarea("T1", archivos=["README.md"])), "documentación")
        self.assertEqual(area_de_tarea(tarea("T1", archivos=["docs/guia.md"])), "documentación")

    def test_area_general_por_defecto(self):
        self.assertEqual(area_de_tarea(tarea("T1", archivos=["algo.xyz"])), "general")
        self.assertEqual(area_de_tarea(tarea("T1")), "general")


class EstadoMedioTest(unittest.TestCase):
    """Pruebas de clasificación de estado de un medio."""

    def test_latido_vencido_es_desconectado(self):
        m = medio("codex", ahora=800)
        self.assertEqual(estado_medio(m, ahora=1_000, latido_max_s=90), "desconectado")

    def test_latido_reciente_sin_carga_es_disponible(self):
        m = medio("opencode", ahora=1_000, capacidad=2, carga=0)
        self.assertEqual(estado_medio(m, ahora=1_000), "disponible")

    def test_latido_reciente_con_carga_menor_capacidad_es_disponible(self):
        m = medio("opencode", ahora=1_000, capacidad=3, carga=1)
        self.assertEqual(estado_medio(m, ahora=1_000), "disponible")

    def test_latido_reciente_con_carga_igual_capacidad_es_ocupado(self):
        m = medio("opencode", ahora=1_000, capacidad=2, carga=2)
        self.assertEqual(estado_medio(m, ahora=1_000), "ocupado")

    def test_sin_avance_durante_avance_max_s_es_colgado(self):
        m = medio("opencode", carga=1, avance=699)  # 301 s sin avance
        self.assertEqual(estado_medio(m, ahora=1_000, avance_max_s=300), "colgado")

    def test_medio_inactivo_es_desconectado(self):
        m = medio("codex", ahora=1_000)
        m["activo"] = False
        self.assertEqual(estado_medio(m, ahora=1_000), "desconectado")

    def test_valores_invalidos_no_revientan(self):
        m = {"id": "x", "activo": True, "latido": "no-numero", "carga": "mucho", "capacidad": "poco"}
        # No debe lanzar, debe clasificar como desconectado por latido inválido
        self.assertEqual(estado_medio(m, ahora=1_000), "desconectado")


class NormalizarMediosTest(unittest.TestCase):
    """Pruebas de normalización del registro de medios."""

    def test_añade_estado_y_libres(self):
        crudos = {"m1": medio("m1", ahora=1_000, capacidad=2, carga=1)}
        norm = normalizar_medios(crudos, ahora=1_000)
        self.assertIn("estado", norm["m1"])
        self.assertIn("libres", norm["m1"])
        self.assertEqual(norm["m1"]["libres"], 1)

    def test_medio_desconectado_tiene_cero_libres(self):
        crudos = {"m1": medio("m1", ahora=800)}  # latido vencido
        norm = normalizar_medios(crudos, ahora=1_000, latido_max_s=90)
        self.assertEqual(norm["m1"]["estado"], "desconectado")
        self.assertEqual(norm["m1"]["libres"], 0)

    def test_no_muta_entrada(self):
        crudos = {"m1": medio("m1", ahora=1_000)}
        original = crudos["m1"].copy()
        normalizar_medios(crudos, ahora=1_000)
        self.assertEqual(crudos["m1"], original)


class VencerArriendosTest(unittest.TestCase):
    """Pruebas de separación de arriendos vigentes y vencidos."""

    def test_arriendo_vigente_con_medio_sano(self):
        medios = {"codex": medio("codex", ahora=1_000)}
        arriendos = {"T1": {"medio": "codex", "vence": 1_100}}
        vigentes, vencidos = vencer_arriendos(arriendos, medios, ahora=1_000)
        self.assertIn("T1", vigentes)
        self.assertEqual(vencidos, [])

    def test_arriendo_vencido_vuelve_a_cola(self):
        medios = {"codex": medio("codex", ahora=1_000)}
        arriendos = {"T1": {"medio": "codex", "vence": 999}}
        vigentes, vencidos = vencer_arriendos(arriendos, medios, ahora=1_000)
        self.assertEqual(vigentes, {})
        self.assertEqual(vencidos, ["T1"])

    def test_medio_caido_vence_arriendo_antes_de_plazo(self):
        medios = {"codex": medio("codex", ahora=700)}  # latido hace 300s
        arriendos = {"T1": {"medio": "codex", "vence": 2_000}}
        vigentes, vencidos = vencer_arriendos(arriendos, medios, ahora=1_000, latido_max_s=90)
        self.assertEqual(vigentes, {})
        self.assertEqual(vencidos, ["T1"])

    def test_medio_colgado_pierde_arriendo(self):
        medios = {"opencode": medio("opencode", carga=1, avance=699)}  # 301s sin avance
        arriendos = {"T1": {"medio": "opencode", "vence": 2_000}}
        vigentes, vencidos = vencer_arriendos(arriendos, medios, ahora=1_000, avance_max_s=300)
        self.assertEqual(vigentes, {})
        self.assertEqual(vencidos, ["T1"])

    def test_arriendo_sin_medio_en_registro_vence(self):
        medios = {}
        arriendos = {"T1": {"medio": "fantasma", "vence": 2_000}}
        vigentes, vencidos = vencer_arriendos(arriendos, medios, ahora=1_000)
        self.assertEqual(vigentes, {})
        self.assertEqual(vencidos, ["T1"])


class ArriendoVigenteTest(unittest.TestCase):
    """Pruebas de la función arriendo_vigente."""

    def test_vigente_si_no_vencio_y_medio_sano(self):
        medios = {"codex": medio("codex", ahora=1_000, capacidad=2)}
        arriendo = {"medio": "codex", "vence": 1_100}
        self.assertTrue(arriendo_vigente(arriendo, medios, ahora=1_000))

    def test_falso_si_vencio(self):
        medios = {"codex": medio("codex", ahora=1_000)}
        arriendo = {"medio": "codex", "vence": 999}
        self.assertFalse(arriendo_vigente(arriendo, medios, ahora=1_000))

    def test_falso_si_medio_desconectado(self):
        medios = {"codex": medio("codex", ahora=800)}
        arriendo = {"medio": "codex", "vence": 2_000}
        self.assertFalse(arriendo_vigente(arriendo, medios, ahora=1_000, latido_max_s=90))

    def test_falso_si_medio_colgado(self):
        medios = {"opencode": medio("opencode", carga=1, avance=600)}
        arriendo = {"medio": "opencode", "vence": 2_000}
        self.assertFalse(arriendo_vigente(arriendo, medios, ahora=1_000, avance_max_s=300))

    def test_entrada_no_dict_devuelve_falso(self):
        self.assertFalse(arriendo_vigente("no-dict", {}, ahora=1_000))
        self.assertFalse(arriendo_vigente(None, {}, ahora=1_000))


class OrdenarMediosTest(unittest.TestCase):
    """Pruebas de ordenación de medios por puntuación."""

    def test_solo_medios_disponibles_con_hueco(self):
        medios = {
            "m1": medio("m1", ahora=1_000, capacidad=2, carga=2),  # ocupado
            "m2": medio("m2", ahora=1_000, capacidad=2, carga=1),  # disponible
            "m3": medio("m3", ahora=800, capacidad=1),             # desconectado
        }
        t = tarea("T1")
        norm = normalizar_medios(medios, ahora=1_000)
        orden = ordenar_medios(t, norm)
        self.assertEqual(orden, ["m2"])

    def test_prefiere_mejor_historial_en_area(self):
        medios = {
            "codex": medio("codex", ahora=1_000, capacidad=2, areas=["automatización"]),
            "opencode": medio("opencode", ahora=1_000, capacidad=2, areas=["*"]),
        }
        medios["codex"]["perfil"] = "codex:local:terminal"
        historial = {
            "codex:local:terminal": {"automatización": {"exitos": 7, "fallos": 0}},
            "opencode": {"automatización": {"exitos": 1, "fallos": 4}},
        }
        t = tarea("T1", archivos=["scripts/enjambre/a.py"])
        norm = normalizar_medios(medios, ahora=1_000)
        orden = ordenar_medios(t, norm, historial)
        self.assertEqual(orden[0], "codex")

    def test_respeta_areas_del_medio(self):
        medios = {
            "m1": medio("m1", ahora=1_000, areas=["api"]),
            "m2": medio("m2", ahora=1_000, areas=["interfaz"]),
        }
        t = tarea("T1", archivos=["src/app/api/x/route.ts"])
        norm = normalizar_medios(medios, ahora=1_000)
        orden = ordenar_medios(t, norm)
        self.assertEqual(orden, ["m1"])

    def test_comodin_todas_las_areas(self):
        medios = {
            "especialista": medio("esp", ahora=1_000, areas=["api"]),
            "generalista": medio("gen", ahora=1_000, areas=["*"]),
        }
        t = tarea("T1", archivos=["src/app/api/x/route.ts"])
        norm = normalizar_medios(medios, ahora=1_000)
        orden = ordenar_medios(t, norm)
        # Ambos válidos, orden por puntuación (historial vacío = empate, desempate por id)
        self.assertIn("esp", orden)
        self.assertIn("gen", orden)

    def test_lista_vacia_si_ningun_medio_valido(self):
        medios = {"m1": medio("m1", ahora=800)}  # desconectado
        t = tarea("T1")
        norm = normalizar_medios(medios, ahora=1_000)
        orden = ordenar_medios(t, norm)
        self.assertEqual(orden, [])


class PuntuacionMedioTest(unittest.TestCase):
    """Pruebas de la función de puntuación."""

    def test_none_si_area_no_coincide(self):
        m = medio("m1", ahora=1_000, areas=["api"])
        t = tarea("T1", archivos=["components/x.tsx"])
        self.assertIsNone(puntuacion_medio(m, t))

    def test_puntuacion_mayor_con_mas_exitos(self):
        m1 = medio("m1", ahora=1_000, perfil="p1")
        m2 = medio("m2", ahora=1_000, perfil="p2")
        hist = {
            "p1": {"general": {"exitos": 10, "fallos": 0}},
            "p2": {"general": {"exitos": 1, "fallos": 0}},
        }
        t = tarea("T1")
        p1 = puntuacion_medio(m1, t, hist)
        p2 = puntuacion_medio(m2, t, hist)
        self.assertGreater(p1, p2)

    def test_puntuacion_incluye_libres(self):
        m1 = medio("m1", ahora=1_000, capacidad=5, carga=0)  # 5 libres
        m2 = medio("m2", ahora=1_000, capacidad=1, carga=0)  # 1 libre
        t = tarea("T1")
        p1 = puntuacion_medio(m1, t)
        p2 = puntuacion_medio(m2, t)
        self.assertGreater(p1, p2)


class RepartirTest(unittest.TestCase):
    """Pruebas de la función principal de reparto."""

    def test_asigna_tareas_a_medios_disponibles(self):
        medios = {
            "codex": medio("codex", ahora=1_000, capacidad=2),
            "opencode": medio("opencode", ahora=1_000, capacidad=1),
        }
        tareas = [tarea("T1"), tarea("T2"), tarea("T3")]
        resultado = repartir(tareas, medios, ahora=1_000)
        self.assertEqual(len(resultado["asignaciones"]), 3)
        medios_usados = {a["medio"] for a in resultado["asignaciones"]}
        self.assertEqual(medios_usados, {"codex", "opencode"})

    def test_no_toca_tareas_con_arriendo_vigente(self):
        medios = {"codex": medio("codex", ahora=1_000, capacidad=2)}
        arriendos = {"T1": {"medio": "codex", "vence": 1_100, "worktree": "/wt/T1"}}
        tareas = [tarea("T1"), tarea("T2")]
        resultado = repartir(tareas, medios, arriendos=arriendos, ahora=1_000)
        self.assertEqual(len(resultado["asignaciones"]), 1)
        self.assertEqual(resultado["asignaciones"][0]["tarea"], "T2")
        self.assertIn("T1", resultado["arriendos"])

    def test_recupera_tarea_de_arriendo_vencido(self):
        medios = {
            "codex": medio("codex", ahora=700),  # caído
            "opencode": medio("opencode", ahora=1_000),
        }
        arriendos = {"T1": {"medio": "codex", "vence": 2_000, "worktree": "/wt/T1"}}
        tareas = [tarea("T1", worktree="/wt/T1")]
        resultado = repartir(tareas, medios, arriendos=arriendos, ahora=1_000)
        self.assertEqual(len(resultado["asignaciones"]), 1)
        nueva = resultado["asignaciones"][0]
        self.assertEqual(nueva["tarea"], "T1")
        self.assertEqual(nueva["medio"], "opencode")
        self.assertEqual(nueva["worktree"], "/wt/T1")
        self.assertTrue(nueva["reanudar"])

    def test_respeta_capacidad_maxima(self):
        medios = {"codex": medio("codex", ahora=1_000, capacidad=1)}
        tareas = [tarea("T1"), tarea("T2")]
        resultado = repartir(tareas, medios, ahora=1_000)
        self.assertEqual(len(resultado["asignaciones"]), 1)

    def test_ignora_tareas_sin_id(self):
        medios = {"codex": medio("codex", ahora=1_000)}
        tareas = [{"id": ""}, {"id": "  "}, tarea("T1")]
        resultado = repartir(tareas, medios, ahora=1_000)
        self.assertEqual(len(resultado["asignaciones"]), 1)
        self.assertEqual(resultado["asignaciones"][0]["tarea"], "T1")

    def test_registro_malformado_no_revienta(self):
        medios = {"roto": medio("roto", ahora=1_000), "codex": medio("codex", ahora=1_000)}
        medios["roto"]["capacidad"] = "ilegible"
        tareas = [tarea("T1")]
        resultado = repartir(tareas, medios, ahora=1_000)
        self.assertEqual(resultado["asignaciones"][0]["medio"], "codex")

    def test_area_y_aprendizaje_estables_no_mutan_original(self):
        historial = {}
        nuevo = registrar_resultado(historial, "codex", "api", True, 120)
        self.assertEqual(historial, {})
        self.assertEqual(nuevo["codex"]["api"]["exitos"], 1)


class RegistrarResultadoTest(unittest.TestCase):
    """Pruebas de actualización del historial de resultados."""

    def test_incrementa_exitos(self):
        h = {}
        h = registrar_resultado(h, "m1", "api", True, 100)
        self.assertEqual(h["m1"]["api"]["exitos"], 1)
        self.assertEqual(h["m1"]["api"]["fallos"], 0)

    def test_incrementa_fallos(self):
        h = {}
        h = registrar_resultado(h, "m1", "api", False, 50)
        self.assertEqual(h["m1"]["api"]["exitos"], 0)
        self.assertEqual(h["m1"]["api"]["fallos"], 1)

    def test_actualiza_segundos_promedio(self):
        h = {}
        h = registrar_resultado(h, "m1", "api", True, 100)
        h = registrar_resultado(h, "m1", "api", True, 200)
        # (100 + 200) / 2 = 150
        self.assertAlmostEqual(h["m1"]["api"]["segundos_promedio"], 150.0, places=1)

    def test_no_muta_historial_original(self):
        h = {"m1": {"api": {"exitos": 5, "fallos": 0, "segundos_promedio": 100.0}}}
        original = {"m1": {"api": {"exitos": 5, "fallos": 0, "segundos_promedio": 100.0}}}
        nuevo = registrar_resultado(h, "m1", "api", True, 200)
        self.assertEqual(h, original)
        self.assertEqual(nuevo["m1"]["api"]["exitos"], 6)


class TopeDeSilencioTest(unittest.TestCase):
    """Pruebas del tope de silencio dinámico."""

    def test_registro_creciendo_tope_largo(self):
        self.assertEqual(tope_de_silencio(0, log_creciendo=True), 900)

    def test_ya_escribio_registro_parado_tope_corto(self):
        self.assertEqual(tope_de_silencio(1), 300)
        self.assertEqual(tope_de_silencio(50_000), 300)

    def test_kimi_leyendo_no_se_corta(self):
        self.assertGreater(tope_de_silencio(0, log_creciendo=True), 317)

    def test_escribio_y_se_colgo_se_corta(self):
        self.assertLess(tope_de_silencio(2048), 317)

    def test_modelo_que_no_contesta_se_corta_pronto(self):
        self.assertEqual(tope_de_silencio(0, log_creciendo=False), 300)

    def test_topes_configurables(self):
        self.assertEqual(
            tope_de_silencio(0, colgado_s=60, orientacion_s=120, log_creciendo=True), 120
        )
        self.assertEqual(tope_de_silencio(9, colgado_s=60, orientacion_s=120), 60)

    def test_valores_raros_no_revientan(self):
        self.assertEqual(tope_de_silencio(None, log_creciendo=True), 900)
        self.assertEqual(tope_de_silencio("x", log_creciendo=True), 900)
        self.assertEqual(tope_de_silencio(-5, log_creciendo=False), 300)


class MediosParaLaFotoTest(unittest.TestCase):
    """Pruebas del filtro de medios para el latido."""

    def _normalizados(self, crudos, ahora=1_000):
        return medios.normalizar_medios(crudos, ahora)

    def test_solo_utilizables_y_caidos_recientes(self):
        crudos = {
            "vivo": medio("vivo", ahora=1_000),
            "caido_reciente": medio("caido_reciente", ahora=1_000 - 600),
            "caido_viejo": medio("caido_viejo", ahora=1_000 - 5 * 86_400),
        }
        foto = medios.medios_para_la_foto(self._normalizados(crudos), {}, ahora=1_000)
        ids = [m["id"] for m in foto["medios"]]
        self.assertIn("vivo", ids)
        self.assertIn("caido_reciente", ids)
        self.assertNotIn("caido_viejo", ids)
        self.assertEqual(foto["mediosOmitidos"], 1)

    def test_medio_con_arriendo_vigente_se_muestra_aunque_caido(self):
        crudos = {"caido": medio("caido", ahora=1_000 - 5 * 86_400)}
        arriendos = {"T1": {"medio": "caido", "vence": 2_000}}
        foto = medios.medios_para_la_foto(self._normalizados(crudos), arriendos, ahora=1_000)
        self.assertEqual([m["id"] for m in foto["medios"]], ["caido"])
        self.assertEqual(foto["mediosOmitidos"], 0)

    def test_arriendo_vencido_no_rescata(self):
        crudos = {"caido": medio("caido", ahora=1_000 - 5 * 86_400)}
        arriendos = {"T1": {"medio": "caido", "vence": 999}}
        foto = medios.medios_para_la_foto(self._normalizados(crudos), arriendos, ahora=1_000)
        self.assertEqual(foto["medios"], [])
        self.assertEqual(foto["mediosOmitidos"], 1)

    def test_no_muta_medios_recibidos(self):
        crudos = {"caido": medio("caido", ahora=1_000 - 5 * 86_400)}
        normalizados = self._normalizados(crudos)
        medios.medios_para_la_foto(normalizados, {}, ahora=1_000)
        self.assertIn("caido", normalizados)


class PodarMediosTest(unittest.TestCase):
    """Pruebas de poda de medios antiguos."""

    def test_quita_muertos_mas_de_siete_dias_conserva_resto(self):
        datos = {
            "medios": {
                "fresco": medio("fresco", ahora=1_000),
                "viejo": medio("viejo", ahora=1_000 - 8 * 86_400),
                "arrendado": medio("arrendado", ahora=1_000 - 8 * 86_400),
            },
            "arriendos": {"T1": {"medio": "arrendado", "vence": 2_000}},
        }
        quitados = medios.podar_medios(datos, ahora=1_000, max_edad_s=7 * 86_400)
        self.assertEqual(quitados, 1)
        self.assertEqual(sorted(datos["medios"]), ["arrendado", "fresco"])
        self.assertEqual(datos["arriendos"], {"T1": {"medio": "arrendado", "vence": 2_000}})

    def test_medio_sin_latido_legible_cuenta_como_viejo(self):
        datos = {"medios": {"roto": {"id": "roto", "latido": "ayer"}}, "arriendos": {}}
        self.assertEqual(medios.podar_medios(datos, ahora=1_000, max_edad_s=7 * 86_400), 1)
        self.assertEqual(datos["medios"], {})

    def test_sin_nada_que_podar_devuelve_cero(self):
        datos = {"medios": {"fresco": medio("fresco", ahora=1_000)}, "arriendos": {}}
        self.assertEqual(medios.podar_medios(datos, ahora=1_000, max_edad_s=7 * 86_400), 0)


class PartesDeMedioTest(unittest.TestCase):
    """Pruebas de parsing del ID de medio."""

    def test_formato_completo(self):
        motor, origen, entorno, pid = medios.partes_de_medio("opencode:mac:mac:30929")
        self.assertEqual(motor, "opencode")
        self.assertEqual(origen, "mac")
        self.assertEqual(entorno, "mac")
        self.assertEqual(pid, 30929)

    def test_faltan_partes(self):
        motor, origen, entorno, pid = medios.partes_de_medio("codex:nube")
        self.assertEqual(motor, "codex")
        self.assertEqual(origen, "nube")
        self.assertEqual(entorno, "")
        self.assertIsNone(pid)

    def test_pid_invalido(self):
        motor, origen, entorno, pid = medios.partes_de_medio("opencode:mac:mac:no-numero")
        self.assertIsNone(pid)

    def test_vacio(self):
        motor, origen, entorno, pid = medios.partes_de_medio("")
        self.assertEqual(motor, "")
        self.assertEqual(origen, "")
        self.assertEqual(entorno, "")
        self.assertIsNone(pid)


class FichaIdeTest(unittest.TestCase):
    """Pruebas de la ficha de IDE para Genesis."""

    def _vivos(self):
        return {
            "opencode:mac:mac:30929": {"estado": "ocupado", "libres": 1},
            "codex:mac:mac:30929": {"estado": "disponible", "libres": 2},
            "opencode:nube:hermes:9013": {"estado": "disponible", "libres": 3},
            "opencode:mac:mac:1949": {"estado": "desconectado", "libres": 0},
            "codex:nube:hermes:9013": {"estado": "disponible", "libres": 0},
        }

    def test_ficha_completa_con_arriendo(self):
        registro = {"arriendos": {"RI2": {"medio": "opencode:mac:mac:30929", "vence": 1000.0, "worktree": "/wt/RI2"}}}
        f = medios.ficha_ide("RI2", registro, self._vivos(), 940.0, servidor="maggasukha.local", ruta_log="logs/RI2.log")
        self.assertEqual(f["ide"]["motor"], "opencode")
        self.assertEqual(f["ide"]["origen"], "mac")
        self.assertEqual(f["ide"]["pid"], 30929)
        self.assertEqual(f["ide"]["servidor"], "maggasukha.local")
        self.assertTrue(f["ide"]["enLinea"])
        self.assertEqual(f["ide"]["venceEnS"], 60)
        self.assertEqual(f["proceso"]["enVivo"], "/api/mando/agente/RI2/log")
        self.assertEqual(f["proceso"]["log"], "logs/RI2.log")
        ids = [a["id"] for a in f["alternativas"]]
        self.assertEqual(ids[0], "opencode:nube:hermes:9013")  # otro servidor primero
        self.assertIn("codex:mac:mac:30929", ids)
        self.assertNotIn("opencode:mac:mac:1949", ids)  # desconectado no vale
        self.assertNotIn("codex:nube:hermes:9013", ids)  # sin hueco no vale
        self.assertNotIn("opencode:mac:mac:30929", ids)  # el propio no es alternativa

    def test_sin_arriendo_ni_medios(self):
        f = medios.ficha_ide("X", {}, {}, 0.0)
        self.assertEqual(f["ide"]["medioId"], "")
        self.assertFalse(f["ide"]["enLinea"])
        self.assertEqual(f["alternativas"], [])
        self.assertEqual(f["proceso"]["enlaceIde"], "")

    def test_enlace_de_ide_solo_con_sesion(self):
        registro = {"arriendos": {"T": {"medio": "codex:mac:mac:1"}}}
        f = medios.ficha_ide("T", registro, {}, 0.0, sesion="01a08a31")
        self.assertEqual(f["proceso"]["enlaceIde"], "codex://threads/01a08a31")
        self.assertEqual(medios.partes_de_medio("raro"), ("raro", "", "", None))


if __name__ == "__main__":
    unittest.main()
