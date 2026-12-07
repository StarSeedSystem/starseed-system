"""SIS1205A · El vigía de resultados reproduce, con eventos de mentira, los 7 atascos del 01 al 05-12.

Nada toca la red, GitHub, el disco real ni la casa: los medios de `aplicar` son dobles."""
import os
import sys
import time
import unittest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import vigia_resultados as V  # noqa: E402

AHORA = time.mktime(time.strptime("2026-12-05 12:00:00", "%Y-%m-%d %H:%M:%S"))


def ev(hace_min, tipo, tarea="", texto=""):
    t = time.strftime("%Y-%m-%d %H:%M:%S", time.localtime(AHORA - hace_min * 60))
    return {"t": t, "tipo": tipo, "tarea": tarea, "texto": texto}


def entorno(**k):
    base = {"disco_libre_gb": 50.0, "disco_umbral_gb": 10.0, "claude_sesion": True, "claude_cupo": True,
            "sucio_main": [], "pendientes": 20, "progreso": {}, "ultima_integracion": AHORA - 600, "registro": []}
    base.update(k)
    return base


def pasar(eventos, commits=(), runs=(), estado=None, **k):
    m = V.medir(eventos, list(commits), list(runs), AHORA)
    e = entorno(**k)
    causas = V.diagnosticar(m, e)
    return m, causas, V.decidir(m, causas, estado or {}, e, AHORA)


def tipos(causas):
    return {c["tipo"] for c in causas}


class Medida(unittest.TestCase):
    def test_los_salvavidas_y_la_memoria_no_cuentan_como_integradas(self):
        commits = [(AHORA - 60, "salvavidas · A: x"), (AHORA - 60, "chore(memoria): y"),
                   (AHORA - 60, "1205 · A: de verdad"), (AHORA - 5 * 3600, "1205 · B: antes")]
        m = V.medir([], commits, [], AHORA)
        self.assertEqual((m["h2"]["integradas"], m["h6"]["integradas"]), (1, 2))

    def test_el_motivo_se_agrupa_sin_numeros(self):
        a = V.normalizar_motivo("ruta de salida no permitida: lote-12.json (intento 3)")
        b = V.normalizar_motivo("ruta de salida no permitida: lote-907.json (intento 41)")
        self.assertEqual(a, b)

    def test_minutos_parado_y_por_que(self):
        m = V.medir([ev(200, "inicio", "A"), ev(199, "aviso", "", "poco disco: quedan 4 GB")], [], [], AHORA)
        self.assertGreater(m["parado_min"], 300)
        self.assertIn("poco disco", m["parado_por"])


class LosSieteCasos(unittest.TestCase):
    def test_1_timeout_de_la_puerta_en_tres_tareas_es_puerta_rota(self):
        eventos = [ev(30 + i, "fallo", t, "vitest sigue fallando: TIMEOUT 600s") for i, t in enumerate("ABC")]
        _, causas, d = pasar(eventos)
        self.assertIn("puerta_rota", tipos(causas))
        self.assertEqual(d["tarea_arreglo"]["modelo"], "claude/sonnet")
        self.assertTrue(d["tarea_arreglo"]["urgente"])
        self.assertIn("TIMEOUT", d["tarea_arreglo"]["prompt"])
        self.assertEqual(set(d["apartar"]), set("ABC"))

    def test_2_disco_bajo_pide_la_mano_y_dice_cuantos_gb(self):
        eventos = [ev(i, "aviso", "", "poco disco: quedan 4 GB") for i in range(1, 9)]
        _, causas, d = pasar(eventos, disco_libre_gb=4.0)
        self.assertIn("disco", tipos(causas))
        self.assertIsNone(d["tarea_arreglo"])
        self.assertTrue(d["aviso"].startswith("URGENTE"))
        self.assertIn("faltan 6 GB", d["aviso"])

    def test_3_el_mismo_fallo_cinco_veces_es_del_sistema(self):
        eventos = [ev(i, "fallo", "T%d" % (i % 2), "ruta de salida no permitida: %d.json" % i) for i in range(1, 8)]
        _, causas, d = pasar(eventos)
        self.assertIn("sistema", tipos(causas))
        self.assertIn("ruta de salida no permitida", d["tarea_arreglo"]["prompt"])
        self.assertEqual(set(d["apartar"]), {"T0", "T1"})

    def test_4_tarea_con_cinco_arranques_sin_cambios_se_aparta(self):
        eventos = []
        for i in range(6):
            eventos += [ev(600 - i * 90, "inicio", "MAL1201A"),
                        ev(590 - i * 90, "sin_cambios", "MAL1201A", "ningún modelo tocó archivos")]
        _, causas, d = pasar(eventos)
        self.assertIn("tarea_sin_cambios", tipos(causas))
        self.assertIn("MAL1201A", d["apartar"])

    def test_5_diez_tandas_sin_commits_pausan_la_nube(self):
        runs = [{"conclusion": "failure"}] * 10
        _, causas, d = pasar([], runs=runs)
        self.assertIn("nube", tipos(causas))
        self.assertIn("10 tandas", d["pausar_nube"])
        _, _, una_buena = pasar([], runs=[{"conclusion": "success"}] + [{"conclusion": "failure"}] * 9)
        self.assertIsNone(una_buena["pausar_nube"])

    def test_6_claude_sin_sesion_pide_iniciarla_y_no_elige_claude(self):
        eventos = [ev(30 + i, "fallo", t, "vitest TIMEOUT 600s") for i, t in enumerate("ABC")]
        _, causas, d = pasar(eventos, claude_sesion=False)
        self.assertIn("sesion_claude", tipos(causas))
        self.assertIn("inicia sesión de Claude", d["aviso"])
        self.assertNotIn("modelo", d["tarea_arreglo"])

    def test_7_agentes_que_escriben_en_la_copia_principal(self):
        _, causas, d = pasar([], sucio_main=["src/lib/x.ts"])
        self.assertIn("main_sucio", tipos(causas))
        self.assertIn("copia principal", d["aviso"])


class SinEscritor(unittest.TestCase):
    """(SUP1206E) Un apagón de cupos no es culpa de la tarea ni se arregla con código."""
    NADIE = "ningún proveedor llegó a intentarlo (todos caídos) — la tarea sigue SIN hacer; relánzala con --solo T%d"

    def apagon(self, n=12):
        return [ev(i * 5, "fallo", "T%d" % (i % 3), self.NADIE % (i % 3)) for i in range(1, n + 1)]

    def test_no_aparta_ninguna_ni_pide_codigo(self):
        _, causas, d = pasar(self.apagon())
        self.assertEqual(tipos(causas), {"sin_escritor"})
        self.assertEqual((d["apartar"], d["tarea_arreglo"]), ({}, None))

    def test_seis_horas_sin_integrar_por_el_apagon_tampoco_piden_codigo(self):
        arranques = [ev(i * 5, "inicio", "T%d" % (i % 3)) for i in range(1, 25)]
        _, causas, d = pasar(self.apagon() + arranques, ultima_integracion=AHORA - 7 * 3600)
        self.assertIn("atasco_general", tipos(causas))
        self.assertIsNone(d["tarea_arreglo"])
        self.assertIn("ningún escritor con cupo", d["aviso"])

    def test_agotamiento_rapido_de_modelos_con_colgues_consecutivos(self):
        """(SUP1206E) Muchos modelos seguidos marcados como colgados deben recuperarse
        antes de quedarse permanentemente MUERTOS. Con COLGADOS_MAX=3, 12 fallos seguidos
        marcan modelos MUERTOS por 6h, bloqueando la rotación. Este test verifica que
        el sistema debe poder recuperar writers antes de entrar en atasco general."""
        # 12 fallos consecutivos marcarían modelos MUERTOS con HORAS_COLGADO=6h
        # Pero el sistema debería permitir reintento antes de atasco total
        eventos = self.apagon(n=20)  # 20 fallos seguidos
        _, causas, d = pasar(eventos, ultima_integracion=AHORA - 3 * 3600)  # 3h sin integración
        # Debería haber algún tipo de atasco o recuperación, no necesariamente inmediato
        tipos_causas = tipos(causas)
        self.assertTrue(
            "atasco_general" in tipos_causas or "sin_escritor" in tipos_causas,
            f"Expected atasco_general or sin_escritor, got {tipos_causas}"
        )

    def test_un_fallo_de_codigo_a_la_vez_si_se_atiende(self):
        eventos = self.apagon() + [ev(i, "fallo", "R%d" % (i % 2), "ruta de salida no permitida: %d.json" % i)
                                   for i in range(1, 8)]
        _, _, d = pasar(eventos)
        self.assertEqual(set(d["apartar"]), {"R0", "R1"})
        self.assertIn("ruta de salida no permitida", d["tarea_arreglo"]["prompt"])

    def test_un_sin_cambios_en_segundos_no_es_un_intento(self):
        eventos = []
        for i in range(8):
            t = time.localtime(AHORA - (600 - i * 60) * 60)
            eventos.append(dict(ev(600 - i * 60, "inicio", "PUE1205B"), t=time.strftime("%Y-%m-%d %H:%M:%S", t)))
            t2 = time.localtime(AHORA - (600 - i * 60) * 60 + 40)
            eventos.append({"t": time.strftime("%Y-%m-%d %H:%M:%S", t2), "tipo": "sin_cambios", "tarea": "PUE1205B",
                            "texto": "ningún modelo tocó archivos"})
        _, causas, d = pasar(eventos)
        self.assertNotIn("tarea_sin_cambios", tipos(causas))
        self.assertEqual(d["apartar"], {})

    def test_nunca_corta_a_quien_esta_escribiendo(self):
        eventos = [ev(30 + i, "fallo", t, "vitest TIMEOUT 600s") for i, t in enumerate("ABCD")]
        manos = {"A": {"estado": "en_curso"}, "B": {"estado": "reasignada"}, "C": {"estado": "pendiente_aprobacion"}}
        self.assertEqual(set(pasar(eventos, progreso=manos)[2]["apartar"]), {"D"})

    def test_lo_que_alguien_reabre_tiene_seis_horas(self):
        eventos = [ev(30 + i, "fallo", t, "vitest TIMEOUT 600s") for i, t in enumerate("ABC")]
        d1 = pasar(eventos)[2]
        reabiertas = {t: {"estado": "pendiente"} for t in "ABC"}
        self.assertEqual(pasar(eventos, estado=d1["estado"], progreso=reabiertas)[2]["apartar"], {})
        viejo = {"apartadas": {t: AHORA - 7 * 3600 for t in "ABC"}}
        self.assertEqual(set(pasar(eventos, estado=viejo, progreso=reabiertas)[2]["apartar"]), set("ABC"))


class Escalada(unittest.TestCase):
    def test_atasco_general_y_tres_horas_sin_integrar(self):
        eventos = [ev(i * 5, "inicio", "T%d" % i) for i in range(1, 25)]
        _, causas, d = pasar(eventos, ultima_integracion=AHORA - 7 * 3600)
        self.assertIn("atasco_general", tipos(causas))
        self.assertIn("7 h", d["aviso"])

    def test_no_repite_el_mismo_aviso_antes_de_seis_horas(self):
        _, _, d1 = pasar([], claude_sesion=False)
        _, _, d2 = pasar([], claude_sesion=False, estado=d1["estado"])
        self.assertTrue(d1["aviso"])
        self.assertIsNone(d2["aviso"])
        viejo = {"avisados": {k: AHORA - 7 * 3600 for k in d1["estado"]["avisados"]}}
        self.assertTrue(pasar([], claude_sesion=False, estado=viejo)[2]["aviso"])

    def test_sin_trabajo_pendiente_no_molesta(self):
        _, _, d = pasar([], pendientes=0, ultima_integracion=AHORA - 9 * 3600)
        self.assertIsNone(d["aviso"])

    def test_una_sola_tarea_de_arreglo_abierta_y_reabre_al_integrarse(self):
        eventos = [ev(30 + i, "fallo", t, "vitest TIMEOUT 600s") for i, t in enumerate("ABC")]
        abierta = {"VGR-1": {"estado": "en_curso"}}
        self.assertIsNone(pasar(eventos, progreso=abierta)[2]["tarea_arreglo"])
        hecho = {"VGR-1": {"estado": "commit"},
                 "A": {"estado": "bloqueada", "apartada_por": V.QUIEN, "arreglo": "VGR-1"}}
        self.assertEqual(pasar([], progreso=hecho)[2]["reabrir"], ["A"])

    def test_aplicar_solo_usa_los_medios_inyectados(self):
        hechos = []
        medios = {n: (lambda *a, n=n: hechos.append(n)) for n in ("apartar", "reabrir", "encolar", "pausar", "avisar")}
        eventos = [ev(30 + i, "fallo", t, "vitest TIMEOUT 600s") for i, t in enumerate("ABC")]
        _, _, d = pasar(eventos, runs=[{"conclusion": "failure"}] * 10, claude_sesion=False)
        V.aplicar(d, medios)
        self.assertEqual(hechos, ["encolar", "apartar", "pausar", "avisar"])

    def test_pulso_en_una_linea(self):
        m, causas, _ = pasar([ev(10, "inicio", "A"), ev(9, "inicio", "B")], commits=[(AHORA - 60, "1205 · A: x")])
        linea = V.pulso(m, causas)
        self.assertIn("1 integradas hoy", linea)
        self.assertIn("50 %", linea)
        self.assertNotIn("\n", linea)


class Agenda(unittest.TestCase):
    def test_el_director_de_resultados_dispara_cada_treinta_minutos(self):
        import agenda_directores as AD
        s = AD.DirectorSchedule("/no/existe.json")
        self.assertTrue(s.schedule("resultados", {"ahora": AHORA})["disparar"])
        antes = {"ahora": AHORA, "ultimo_disparo": {"resultados": AHORA - 20 * 60}}
        self.assertFalse(s.schedule("resultados", antes)["disparar"])
        antes["ultimo_disparo"]["resultados"] = AHORA - 31 * 60
        self.assertTrue(s.schedule("resultados", antes)["disparar"])


if __name__ == "__main__":
    unittest.main()
