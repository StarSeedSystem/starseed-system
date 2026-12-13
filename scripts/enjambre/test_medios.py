# -*- coding: utf-8 -*-
"""Pruebas sin procesos ni red para el registro, arriendos y reparto de medios."""
import os
import sys
import unittest


DIRECTORIO = os.path.dirname(os.path.abspath(__file__))
if DIRECTORIO not in sys.path:
    sys.path.insert(0, DIRECTORIO)

import medios  # noqa: E402
from medios import (  # noqa: E402
    area_de_tarea,
    tope_de_silencio,
    estado_medio,
    registrar_resultado,
    repartir,
    vencer_arriendos,
)


def medio(medio_id, ahora=1_000, capacidad=1, carga=0, avance=None, areas=None):
    return {
        "id": medio_id,
        "activo": True,
        "latido": ahora,
        "avance": ahora if avance is None else avance,
        "bytes": 40,
        "capacidad": capacidad,
        "carga": carga,
        "areas": areas or ["*"],
    }


class SaludMediosTest(unittest.TestCase):
    def test_latido_vencido_desconecta_aunque_el_proceso_conste_activo(self):
        dato = medio("codex", ahora=800)
        self.assertEqual(estado_medio(dato, ahora=1_000, latido_max_s=90), "desconectado")

    def test_sin_crecer_en_bytes_durante_300_segundos_es_colgado(self):
        dato = medio("opencode", carga=1, avance=699)
        self.assertEqual(estado_medio(dato, ahora=1_000, avance_max_s=300), "colgado")

    def test_un_medio_ocioso_no_es_colgado_por_no_generar_bytes(self):
        dato = medio("ide", carga=0, avance=1)
        self.assertEqual(estado_medio(dato, ahora=1_000), "disponible")


class ArriendosTest(unittest.TestCase):
    def test_plazo_vencido_devuelve_la_tarea_a_la_cola(self):
        medios = {"codex": medio("codex")}
        vigentes, vencidos = vencer_arriendos(
            {"T1": {"medio": "codex", "vence": 999}}, medios, ahora=1_000)
        self.assertEqual(vigentes, {})
        self.assertEqual(vencidos, ["T1"])

    def test_caida_del_medio_vence_el_arriendo_antes_del_plazo(self):
        medios = {"codex": medio("codex", ahora=700)}
        arriendos = {"T1": {"medio": "codex", "vence": 2_000}}
        vigentes, vencidos = vencer_arriendos(arriendos, medios, ahora=1_000)
        self.assertEqual(vigentes, {})
        self.assertEqual(vencidos, ["T1"])

    def test_medio_colgado_pierde_el_arriendo_aunque_siga_latiendo(self):
        medios = {"opencode": medio("opencode", carga=1, avance=699)}
        arriendos = {"T1": {"medio": "opencode", "vence": 2_000}}
        vigentes, vencidos = vencer_arriendos(arriendos, medios, ahora=1_000)
        self.assertEqual(vigentes, {})
        self.assertEqual(vencidos, ["T1"])

    def test_arriendo_sano_impide_repartir_la_tarea_dos_veces(self):
        medios = {"codex": medio("codex", capacidad=2)}
        arriendos = {"T1": {"medio": "codex", "vence": 1_100}}
        plan = repartir([{"id": "T1"}], medios, arriendos, ahora=1_000)
        self.assertEqual(plan["asignaciones"], [])

    def test_tarea_recuperada_conserva_worktree_y_se_marca_para_reanudar(self):
        medios = {
            "codex": medio("codex", ahora=700),
            "opencode": medio("opencode", ahora=1_000),
        }
        arriendos = {"T1": {"medio": "codex", "vence": 2_000,
                              "worktree": "/w/T1"}}
        tarea = {"id": "T1", "worktree": "/w/T1", "archivos": ["scripts/a.py"]}
        plan = repartir([tarea], medios, arriendos, ahora=1_000)
        nueva = plan["asignaciones"][0]
        self.assertEqual(nueva["medio"], "opencode")
        self.assertEqual(nueva["worktree"], "/w/T1")
        self.assertTrue(nueva["reanudar"])


class ReorganizacionTest(unittest.TestCase):
    def test_prefiere_historial_de_exito_en_el_area(self):
        medios = {
            "codex": medio("codex", areas=["automatización"]),
            "opencode": medio("opencode", areas=["*"]),
        }
        medios["codex"]["perfil"] = "codex:local:terminal"
        historial = {
            "codex:local:terminal": {"automatización": {"exitos": 7, "fallos": 0}},
            "opencode": {"automatización": {"exitos": 1, "fallos": 4}},
        }
        tarea = {"id": "T1", "archivos": ["scripts/enjambre/a.py"]}
        plan = repartir([tarea], medios, historial=historial, ahora=1_000)
        self.assertEqual(plan["asignaciones"][0]["medio"], "codex")

    def test_respeta_capacidad_y_usa_el_siguiente_medio(self):
        medios = {
            "codex": medio("codex", capacidad=1),
            "opencode": medio("opencode", capacidad=1),
        }
        tareas = [{"id": "T1"}, {"id": "T2"}, {"id": "T3"}]
        plan = repartir(tareas, medios, ahora=1_000)
        self.assertEqual(len(plan["asignaciones"]), 2)
        self.assertEqual({a["medio"] for a in plan["asignaciones"]}, {"codex", "opencode"})

    def test_registro_malformado_no_tumba_a_los_demas_medios(self):
        medios = {"roto": medio("roto"), "codex": medio("codex")}
        medios["roto"]["capacidad"] = "ilegible"
        plan = repartir([{"id": "T1"}], medios, ahora=1_000)
        self.assertEqual(plan["asignaciones"][0]["medio"], "codex")

    def test_area_y_aprendizaje_son_estables_y_no_mutan_el_original(self):
        historial = {}
        nuevo = registrar_resultado(historial, "codex", "api", True, 120)
        self.assertEqual(area_de_tarea({"archivos": ["src/app/api/x/route.ts"]}), "api")
        self.assertEqual(historial, {})
        self.assertEqual(nuevo["codex"]["api"]["exitos"], 1)


if __name__ == "__main__":
    unittest.main()


class TopeDeSilencioTest(unittest.TestCase):
    """El corte de 300 s mataba agentes que solo estaban leyendo. Caso medido: Kimi K3 en
    p324A, 16:35:45 → 16:41:02, cinco minutos y diecisiete segundos de lecturas y fuera."""

    def test_orientarse_se_consiente_porque_deja_rastro(self):
        """Leer, listar y buscar hace crecer el registro: eso es orientarse, y se respeta.
        Ahora con tope intermedio de 600s (10 min) en lugar de 900s (15 min)."""
        self.assertEqual(tope_de_silencio(0, log_creciendo=True), 600)

    def test_en_cuanto_ha_escrito_algo_y_se_calla_vuelve_el_tope_corto(self):
        self.assertEqual(tope_de_silencio(1), 300)
        self.assertEqual(tope_de_silencio(50000), 300)

    def test_el_caso_de_kimi_ya_no_se_corta(self):
        """317 s leyendo, sin una sola escritura: antes moría, ahora sigue (hablaba).
        Con el nuevo tope de 600s, 317s < 600s, así que no se corta."""
        self.assertGreater(tope_de_silencio(0, log_creciendo=True), 317)

    def test_pero_un_agente_que_escribio_y_se_colgo_si_se_corta(self):
        self.assertLess(tope_de_silencio(2048), 317)

    def test_el_modelo_que_no_contesta_se_corta_pronto(self):
        """zD1 y zO2 (16/09): cero bytes y registro plano. Antes: 900 s por cada modelo."""
        self.assertEqual(tope_de_silencio(0, log_creciendo=False), 300)

    def test_los_topes_son_configurables(self):
        # Para bytes_trabajo=0, se usa orientacion_inicial_s (default 600), no orientacion_s
        self.assertEqual(
            tope_de_silencio(0, colgado_s=60, orientacion_s=120, log_creciendo=True, orientacion_inicial_s=120), 120
        )
        self.assertEqual(tope_de_silencio(9, colgado_s=60, orientacion_s=120), 60)

    def test_valores_raros_no_revientan(self):
        """La entrada rara ya no decide nada: manda el registro."""
        self.assertEqual(tope_de_silencio(None, log_creciendo=True), 600)
        self.assertEqual(tope_de_silencio("x", log_creciendo=True), 600)
        self.assertEqual(tope_de_silencio(-5, log_creciendo=False), 300)

class PruebaSilencioConRegistroVivo(unittest.TestCase):
    """PS1 y PS7 de la ola 325: archivo ya escrito, registro creciendo, cortados igual.

    Después de escribir, un agente se pasa minutos con `tsc`, releyendo lo suyo y
    pensando el archivo siguiente. Nada de eso cambia un byte del worktree. Con el
    reloj corto los matábamos a los ~320 s y tenían que empezar de cero."""

    def test_si_el_registro_crece_se_le_da_el_tope_largo(self):
        self.assertEqual(tope_de_silencio(5000, 300, 900, log_creciendo=True), 900)

    def test_si_no_crece_nada_sigue_siendo_el_tope_corto(self):
        self.assertEqual(tope_de_silencio(5000, 300, 900, log_creciendo=False), 300)

    def test_antes_de_escribir_tambien_manda_el_registro(self):
        # (16/09) Antes ambos daban 900: no haber escrito bastaba para el tope largo, y
        # un modelo que no contesta se llevaba quince minutos por cada intento.
        # CORRECCIÓN (2026-12-13): Ahora bytes_trabajo=0 con log_creciendo=True da 600s (10 min)
        self.assertEqual(tope_de_silencio(0, 300, 900, log_creciendo=False), 300)
        self.assertEqual(tope_de_silencio(0, 300, 900, log_creciendo=True), 600)

    def test_sin_el_parametro_se_asume_registro_parado(self):
        self.assertEqual(tope_de_silencio(0), 300)
        self.assertEqual(tope_de_silencio(1200), 300)



class FichaIde(unittest.TestCase):
    """(2026-09-20) Lo que Genesis enseña de cada agente: IDE, servidor, en línea, alternativas, proceso."""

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
        self.assertEqual(ids[0], "opencode:nube:hermes:9013")     # otro servidor primero
        self.assertIn("codex:mac:mac:30929", ids)
        self.assertNotIn("opencode:mac:mac:1949", ids)              # desconectado no vale
        self.assertNotIn("codex:nube:hermes:9013", ids)             # sin hueco no vale
        self.assertNotIn("opencode:mac:mac:30929", ids)             # el propio no es alternativa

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


class FotoDelLatidoTest(unittest.TestCase):
    """(ENJ1129A) El latido no puede llevar 2.388 medios muertos: solo los que sirven."""

    def _normalizados(self, crudos, ahora=1_000):
        return medios.normalizar_medios(crudos, ahora)

    def test_solo_van_los_utilizables_y_los_caidos_recientes(self):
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

    def test_un_medio_con_arriendo_vigente_se_muestra_aunque_este_caido(self):
        crudos = {"caido": medio("caido", ahora=1_000 - 5 * 86_400)}
        arriendos = {"T1": {"medio": "caido", "vence": 2_000}}
        foto = medios.medios_para_la_foto(self._normalizados(crudos), arriendos, ahora=1_000)
        self.assertEqual([m["id"] for m in foto["medios"]], ["caido"])
        self.assertEqual(foto["mediosOmitidos"], 0)

    def test_un_arriendo_vencido_no_rescata_al_medio(self):
        crudos = {"caido": medio("caido", ahora=1_000 - 5 * 86_400)}
        arriendos = {"T1": {"medio": "caido", "vence": 999}}
        foto = medios.medios_para_la_foto(self._normalizados(crudos), arriendos, ahora=1_000)
        self.assertEqual(foto["medios"], [])
        self.assertEqual(foto["mediosOmitidos"], 1)

    def test_no_muta_los_medios_recibidos(self):
        crudos = {"caido": medio("caido", ahora=1_000 - 5 * 86_400)}
        normalizados = self._normalizados(crudos)
        medios.medios_para_la_foto(normalizados, {}, ahora=1_000)
        self.assertIn("caido", normalizados)


class PodaDelRegistroTest(unittest.TestCase):
    """(ENJ1129A) `medios.json` crecía para siempre: 2.388 procesos que ya no existen."""

    def test_quita_los_muertos_de_mas_de_siete_dias_y_conserva_el_resto(self):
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

    def test_un_medio_sin_latido_legible_cuenta_como_viejo(self):
        datos = {"medios": {"roto": {"id": "roto", "latido": "ayer"}}, "arriendos": {}}
        self.assertEqual(medios.podar_medios(datos, ahora=1_000, max_edad_s=7 * 86_400), 1)
        self.assertEqual(datos["medios"], {})

    def test_sin_nada_que_podar_devuelve_cero(self):
        datos = {"medios": {"fresco": medio("fresco", ahora=1_000)}, "arriendos": {}}
        self.assertEqual(medios.podar_medios(datos, ahora=1_000, max_edad_s=7 * 86_400), 0)
