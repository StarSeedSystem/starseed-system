# -*- coding: utf-8 -*-
"""Pruebas de cartero_director.py: que_hacer (pura) y estado en disco."""

import json
import os
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import cartero_director as C


def _msg(idm, canales, t="2026-10-04T10:00:00+00:00"):
    return {
        "id": idm,
        "t": t,
        "de": "alex",
        "rol": "alex",
        "tipo": "mensaje",
        "texto": "hola",
        "canal": "mando",
        "canales": canales,
    }


def _entrega(de_id, canal, estado, t="2026-10-04T10:01:00+00:00"):
    return {"tipo": "entrega", "de_id": de_id, "canal": canal, "estado": estado, "t": t}


class TestQueHacer(unittest.TestCase):
    def setUp(self):
        self.estado = {"atendidos": []}

    def test_pendiente_sin_entrega_entra(self):
        r = [_msg("md-1-aaaa", ["claude-mac"])]
        self.assertEqual([("md-1-aaaa", "claude-mac")], C.que_hacer(r, self.estado))

    def test_canales_bandeja_quedan_fuera(self):
        r = [_msg("md-1-aaaa", ["terminal", "ide", "antigravity"])]
        self.assertEqual([], C.que_hacer(r, self.estado))

    def test_claude_cowork_se_atiende_al_momento(self):
        # (2026-10-04) Alex: cualquier modelo del director contesta al momento.
        r = [_msg("md-1-aaaa", ["claude-cowork"])]
        self.assertEqual([("md-1-aaaa", "claude-cowork")], C.que_hacer(r, self.estado))

    def test_entrega_respondida_no_vuelve(self):
        r = [
            _msg("md-1-aaaa", ["hermes"]),
            _entrega("md-1-aaaa", "hermes", "respondido"),
        ]
        self.assertEqual([], C.que_hacer(r, self.estado))

    def test_ultima_entrega_manda(self):
        r = [
            _msg("md-1-aaaa", ["hermes"]),
            _entrega("md-1-aaaa", "hermes", "respondido"),
            _entrega("md-1-aaaa", "hermes", "pendiente", t="2026-10-04T10:02:00+00:00"),
        ]
        self.assertEqual([("md-1-aaaa", "hermes")], C.que_hacer(r, self.estado))

    def test_ya_atendido_no_vuelve(self):
        estado = {"atendidos": ["md-1-aaaa|telegram"]}
        r = [_msg("md-1-aaaa", ["telegram"])]
        self.assertEqual([], C.que_hacer(r, estado))

    def test_varios_canales_del_mismo_mensaje(self):
        r = [_msg("md-1-aaaa", ["claude-mac", "telegram"])]
        self.assertEqual(
            [("md-1-aaaa", "claude-mac"), ("md-1-aaaa", "telegram")],
            C.que_hacer(r, self.estado),
        )

    def test_sin_canales_no_hace_nada(self):
        r = [_msg("md-1-aaaa", None)]
        r[0].pop("canales")
        self.assertEqual([], C.que_hacer(r, self.estado))

    def test_no_duplica_aunque_el_registro_se_repita(self):
        m = _msg("md-1-aaaa", ["chatgpt"])
        self.assertEqual(
            [("md-1-aaaa", "chatgpt")], C.que_hacer([m, dict(m)], self.estado)
        )


class TestEstadoEnDisco(unittest.TestCase):
    def test_cargar_estado_vacio_y_guardar(self):
        with tempfile.TemporaryDirectory() as d:
            estado = C.cargar_estado(raiz=d)
            self.assertEqual([], estado["atendidos"])
            estado["atendidos"] = ["a|claude-mac"]
            C.guardar_estado(estado, raiz=d)
            leido = C.cargar_estado(raiz=d)
            self.assertEqual(["a|claude-mac"], leido["atendidos"])

    def test_tope_opus_diario(self):
        estado = {"opus_fecha": "2000-01-01", "opus_hoy": 99}
        self.assertTrue(C._opus_disponible(estado))
        self.assertEqual(0, estado["opus_hoy"])
        estado["opus_hoy"] = C.TOPE_OPUS
        self.assertFalse(C._opus_disponible(estado))
        C._registrar_opus(estado)
        self.assertEqual(C.TOPE_OPUS + 1, estado["opus_hoy"])


class TestResumenJev(unittest.TestCase):
    def test_datos_completos(self):
        datos = {
            "llamadas": 7,
            "coste_usd": 0.0012,
            "tope_dia_usd": 0.05,
            "mes_usd": 0.01,
            "tope_mes_usd": 1.0,
        }
        self.assertEqual(
            "Jev: 7 llamadas hoy · 0.0012 $ de 0.0500 $ del día "
            "(0.0100 $ en el mes de 1.0000 $)",
            C.resumen_jev(datos),
        )

    def test_sin_datos(self):
        self.assertEqual("Jev: sin datos", C.resumen_jev({}))
        self.assertEqual("Jev: sin datos", C.resumen_jev(None))
        self.assertEqual("Jev: sin datos", C.resumen_jev("texto"))

    def test_forma_rara(self):
        self.assertEqual("Jev: sin datos", C.resumen_jev({"llamadas": "siete"}))
        self.assertEqual("Jev: sin datos", C.resumen_jev({"llamadas": 1}))


class TestResumenConsumo(unittest.TestCase):
    def test_datos_completos(self):
        datos = {
            "supabase": {
                "peticiones_hora": 12,
                "top": [{"ruta": "/api/mando/estado", "n": 5}],
            }
        }
        self.assertEqual(
            "Supabase: 12 peticiones en la última hora "
            "(más pedida: /api/mando/estado ×5)",
            C.resumen_consumo(datos),
        )

    def test_sin_top(self):
        datos = {"supabase": {"peticiones_hora": 3}}
        self.assertEqual(
            "Supabase: 3 peticiones en la última hora", C.resumen_consumo(datos)
        )

    def test_sin_datos(self):
        self.assertEqual("Supabase: sin datos", C.resumen_consumo({}))
        self.assertEqual("Supabase: sin datos", C.resumen_consumo({"supabase": []}))

    def test_forma_rara(self):
        datos = {"supabase": {"peticiones_hora": "muchas"}}
        self.assertEqual("Supabase: sin datos", C.resumen_consumo(datos))


class TestResumenOpus(unittest.TestCase):
    def test_datos_completos(self):
        datos = {"llamadas": 4, "tokens": {"entrada": 1200, "salida": 300}}
        self.assertEqual(
            "Opus de los directores: 4 llamadas, 1200 tokens de entrada y 300 de salida",
            C.resumen_opus(datos),
        )

    def test_solo_llamadas(self):
        self.assertEqual(
            "Opus de los directores: 2 llamadas", C.resumen_opus({"llamadas": 2})
        )

    def test_sin_datos(self):
        self.assertEqual("Opus de los directores: sin datos", C.resumen_opus({}))
        self.assertEqual("Opus de los directores: sin datos", C.resumen_opus(None))

    def test_forma_rara(self):
        self.assertEqual(
            "Opus de los directores: sin datos",
            C.resumen_opus({"result": "ok", "total_usd": 1.5}),
        )


class TestTextoInformeUso(unittest.TestCase):
    def test_no_es_un_volcado_json(self):
        texto = C.texto_informe_uso({"opus_hoy": 1})
        self.assertNotIn("{", texto)
        self.assertNotIn('"hoy"', texto)
        for linea in texto.splitlines():
            self.assertLessEqual(len(linea), 200)




class TestClaudeCoworkAlMomento(unittest.TestCase):
    """claude-cowork contesta al momento por la vía de la dirección.

    (2026-10-30) Alineado con DIR1029A: si la dirección va por Claude
    (sin ~/.starseed/direccion-motor.json), lo contesta Claude Code de
    la Mac, misma firma que antes; si la dirección va por Hermes, lo
    contesta Hermes en la sesión «Dirección MetaGenesis». La vía se
    fija con mock: nada depende del disco de la Mac.
    """

    def setUp(self):
        from unittest import mock
        self.mock = mock
        self.publicados, self.entregas = [], []
        self.p1 = mock.patch.object(C.director_chat, "publicar", side_effect=lambda *a, **k: self.publicados.append((a, k)))
        self.p2 = mock.patch.object(C.director_chat, "entrega", side_effect=lambda *a, **k: self.entregas.append((a, k)))
        self.p3 = mock.patch.object(C.director_chat, "leer", return_value=[])
        self.p4 = mock.patch.object(
            C.motores_director, "direccion_motor",
            return_value={"motor": "claude", "sesion": None},
        )
        for p in (self.p1, self.p2, self.p3, self.p4):
            p.start()
        self.estado = {"atendidos": [], "sesion_claude": None, "opus_fecha": "", "opus_hoy": 0}
        self.msg = _msg("md-9-cccc", ["claude-cowork"])
        self.msg["modelo"] = "claude-cowork/claude-opus-5-5"

    def tearDown(self):
        for p in (self.p1, self.p2, self.p3, self.p4):
            p.stop()

    def test_responde_como_claude_cowork(self):
        salida = '{"result": "ok", "session_id": "s1", "usage": {"input_tokens": 3, "output_tokens": 1}, "total_cost_usd": 0}'
        with self.mock.patch.object(C.motores_director, "correr", return_value=(0, salida)) as correr:
            C.atender(self.msg, "claude-cowork", self.estado)
        orden = correr.call_args[0][0]
        self.assertEqual("claude", orden[0])
        self.assertIn("claude-opus-5-6", orden)
        (texto,), k = self.publicados[-1]
        self.assertEqual("ok", texto)
        self.assertEqual("claude-cowork", k["de"])
        self.assertEqual("claude-cowork/claude-opus-5-5", k["modelo"])
        self.assertEqual("claude-code-mac", k["uso"]["via"])
        self.assertEqual(("md-9-cccc", "claude-cowork", "respondido"), self.entregas[-1][0])
        self.assertIn("md-9-cccc|claude-cowork", self.estado["atendidos"])
        self.assertEqual(1, self.estado["opus_hoy"])

    def test_sin_saldo_marca_fallo_en_su_canal(self):
        with self.mock.patch.object(C.motores_director, "correr", return_value=(1, "Credit balance is too low")):
            C.atender(self.msg, "claude-cowork", self.estado)
        self.assertEqual(("md-9-cccc", "claude-cowork", "fallo"), self.entregas[-1][0])

    def test_direccion_hermes_contesta_por_hermes(self):
        # (2026-10-29, DIR1029A) Con la dirección en Hermes, lo que va a
        # claude-cowork lo contesta Hermes en la sesión «Dirección MetaGenesis».
        self.p4.stop()
        self.p4 = self.mock.patch.object(
            C.motores_director, "direccion_motor",
            return_value={"motor": "hermes", "sesion": "s-dir"},
        )
        self.p4.start()
        with self.mock.patch.object(
            C.motores_director, "correr", return_value=(0, "hola por hermes")
        ) as correr:
            C.atender(self.msg, "claude-cowork", self.estado)
        orden = correr.call_args[0][0]
        self.assertEqual("hermes", orden[0])
        self.assertEqual("s-dir", orden[orden.index("--resume") + 1])
        self.assertIn("-z", orden)
        (texto,), k = self.publicados[-1]
        self.assertEqual("hola por hermes", texto)
        self.assertEqual("hermes", k["de"])
        self.assertEqual("hermes/predeterminado", k["modelo"])
        self.assertEqual(("md-9-cccc", "hermes", "respondido"), self.entregas[-1][0])
        self.assertIn("md-9-cccc|claude-cowork", self.estado["atendidos"])
        self.assertEqual(0, self.estado["opus_hoy"])

    def test_claude_mac_sigue_igual(self):
        salida = '{"result": "hola", "usage": {}}'
        m = dict(self.msg, canales=["claude-mac"], modelo="claude-mac/claude-opus-5-5")
        with self.mock.patch.object(C.motores_director, "correr", return_value=(0, salida)):
            C.atender(m, "claude-mac", self.estado)
        (_texto,), k = self.publicados[-1]
        self.assertEqual("claude-mac", k["de"])
        self.assertNotIn("via", k["uso"])


class TestHermesPausadoEnElCartero(unittest.TestCase):
    """HER1111K: el canal hermes nunca publica el aviso de pausa como respuesta."""

    SESION = "20260909_210504_867626"
    AVISO = (
        "\u23f8 This chat is paused. Hermes couldn't confirm how the last turn ended: \"Diriges\u2026\" "
        "Your message was not sent. To continue, run `hermes sessions discard 20260909_210504_867626 --yes`."
    )

    def setUp(self):
        from unittest import mock
        import director_chat as dc
        self.mock, self.dc = mock, dc
        self.tmp = tempfile.TemporaryDirectory()
        self.raiz = self.tmp.name
        self.alex = dc.publicar("\u00bfestado?", de="alex", rol="alex", tipo="mensaje",
                                canales=["hermes"], raiz=self.raiz)
        self.estado = {"atendidos": [], "sesion_claude": None, "opus_fecha": "", "opus_hoy": 0}
        self.ordenes = []
        self.pausada = True
        self.fresca = (0, "respuesta fresca")
        p = mock.patch.object(C.motores_director, "direccion_motor",
                              return_value={"motor": "hermes", "sesion": self.SESION})
        p.start()
        self.addCleanup(p.stop)
        q = mock.patch.object(C.motores_director, "correr", side_effect=self.correr)
        q.start()
        self.addCleanup(q.stop)

    def tearDown(self):
        self.tmp.cleanup()

    def correr(self, orden, **k):
        self.ordenes.append(list(orden))
        assert "discard" not in orden
        if "--resume" in orden:
            return (3, self.AVISO) if self.pausada else (0, "de la sesi\u00f3n de dirección")
        return self.fresca

    def chat(self):
        return self.dc.leer(limite=500, raiz=self.raiz)

    def entregar(self, mensaje=None):
        C.atender(mensaje or self.alex, "hermes", self.estado, raiz=self.raiz)

    def respuestas(self):
        return [r for r in self.chat() if r.get("tipo") == "respuesta"]

    def avisos(self):
        return [r for r in self.chat() if r.get("tipo") == "aviso"]

    def ultima_entrega(self, idm):
        return [r for r in self.chat() if r.get("tipo") == "entrega" and r.get("de_id") == idm][-1]["estado"]

    def test_pausada_responde_desde_sesion_nueva_con_contexto_y_dice_que_lo_es(self):
        self.dc.publicar("Informe de otro director", de="chatgpt", rol="director", tipo="informe", raiz=self.raiz)
        self.entregar()
        self.assertEqual(2, len(self.ordenes))
        self.assertNotIn("--resume", self.ordenes[1])
        fresco = self.ordenes[1][self.ordenes[1].index("-z") + 1]
        self.assertIn("Informe de otro director", fresco)
        self.assertIn("\u00bfestado?", fresco)
        r = self.respuestas()[-1]
        self.assertIn("respuesta fresca", r["texto"])
        self.assertIn("Sesi\u00f3n nueva de Hermes", r["texto"])
        self.assertNotIn("paused", r["texto"])
        self.assertEqual("hermes-sesion-nueva", r["uso"]["via"])
        self.assertEqual("respondido", self.ultima_entrega(self.alex["id"]))

    def test_pausada_y_fresca_falla_es_fallo_y_no_se_publica_la_pausa(self):
        self.fresca = (1, "boom")
        self.entregar()
        self.assertEqual([], self.respuestas())
        self.assertFalse(any("paused" in (r.get("texto") or "") for r in self.chat()))
        self.assertEqual("fallo", self.ultima_entrega(self.alex["id"]))

    def test_no_pausada_una_llamada_y_sin_avisos(self):
        self.pausada = False
        self.entregar()
        self.assertEqual(1, len(self.ordenes))
        self.assertEqual("de la sesi\u00f3n de direcci\u00f3n", self.respuestas()[-1]["texto"])
        self.assertEqual([], self.avisos())

    def test_aviso_una_sola_vez_aunque_lleguen_varios_mensajes(self):
        self.entregar()
        for i in range(3):
            m = self.dc.publicar("otro %d" % i, de="alex", rol="alex", tipo="mensaje", canales=["hermes"],
                                 raiz=self.raiz)
            self.entregar(m)
        avisos = self.avisos()
        self.assertEqual(1, len(avisos))
        self.assertIn("hermes sessions discard %s --yes" % self.SESION, avisos[0]["texto"])
        self.assertEqual(4, len(self.respuestas()))

    def test_recuperacion_vuelve_sola_y_lo_dice_una_vez(self):
        self.entregar()
        self.pausada = False
        for i in range(2):
            m = self.dc.publicar("ya %d" % i, de="alex", rol="alex", tipo="mensaje", canales=["hermes"],
                                 raiz=self.raiz)
            self.entregar(m)
        self.assertEqual(1, len([a for a in self.avisos() if "vuelve a estar abierta" in a["texto"]]))
        self.assertEqual({}, self.estado["hermes_pausas"])
        self.assertEqual("de la sesi\u00f3n de direcci\u00f3n", self.respuestas()[-1]["texto"])

    def test_error_de_hermes_con_texto_no_se_publica_como_respuesta(self):
        self.pausada = False
        self.mock.patch.object(C.motores_director, "correr", return_value=(
            1, "Error: every provider in the fallback chain kept failing over")).start()
        self.entregar()
        self.assertEqual([], self.respuestas())
        self.assertEqual("fallo", self.ultima_entrega(self.alex["id"]))
        self.mock.patch.stopall()


class TestRecargaSinReiniciar(unittest.TestCase):
    """ACC1121 · el cartero recarga su código como director-nube.py, sin reiniciar a mano."""

    def test_codigo_cambiado_detecta_modificado_y_borrado(self):
        antes = {"/a.py": (1, 10), "/b.py": (2, 20)}
        self.assertEqual([], C.codigo_cambiado(antes, dict(antes)))
        ahora = {"/a.py": (1, 10), "/b.py": (3, 20)}
        self.assertEqual(["/b.py"], C.codigo_cambiado(antes, ahora))
        self.assertEqual(["/a.py"], C.codigo_cambiado(antes, {"/b.py": (2, 20)}))
        self.assertEqual([], C.codigo_cambiado({}, antes))

    def test_huellas_del_puente_incluye_los_modulos_cargados(self):
        huellas = C.huellas_del_puente()
        nombres = {os.path.basename(r) for r in huellas}
        self.assertIn("cartero_director.py", nombres)
        self.assertIn("motores_director.py", nombres)

    def test_no_recarga_con_una_entrega_en_vuelo(self):
        self.assertTrue(C.debe_recargar(["/a.py"], en_vuelo=False))
        self.assertFalse(C.debe_recargar(["/a.py"], en_vuelo=True))
        self.assertFalse(C.debe_recargar([], en_vuelo=False))


class TestContextoConHora(unittest.TestCase):
    """ACC1121 · cada dato del contexto lleva hora y lo vivo se comprueba al momento."""

    AHORA = 1_700_000_000.0

    def test_titulo_con_hora_y_edad(self):
        t = C.titulo_contexto("RELEVO", self.AHORA - 600, self.AHORA)
        self.assertIn("RELEVO", t)
        self.assertIn("hace 10 min", t)
        self.assertNotIn("VIEJO", t)

    def test_mas_de_30_min_se_marca_viejo(self):
        t = C.titulo_contexto("RELEVO", self.AHORA - 31 * 60, self.AHORA)
        self.assertIn("VIEJO", t)
        self.assertIn("hace 31 min", t)

    def test_lo_vivo_se_marca_ahora(self):
        self.assertIn("ahora", C.titulo_contexto("SESIÓN", None, self.AHORA))

    def test_contexto_lee_sesion_cola_y_capacidad_al_momento(self):
        with tempfile.TemporaryDirectory() as d:
            ctx = C._contexto(
                raiz=d,
                ahora=self.AHORA,
                estado={"presidente": {"cola": {
                    "md-1": {"proximo": self.AHORA + 30, "detalle": "esperando proveedor"}}}},
            )
        self.assertIn("SESIÓN DE DIRECCIÓN · ahora", ctx)
        self.assertIn("COLA DEL PRESIDENTE · ahora", ctx)
        self.assertIn("md-1", ctx)
        self.assertIn("CAPACIDAD · ahora", ctx)

    def test_contexto_marca_viejo_un_archivo_de_mas_de_30_min(self):
        with tempfile.TemporaryDirectory() as d:
            ruta = Path(d) / "starseed_memory_root" / "relevo" / "relevo.md"
            ruta.parent.mkdir(parents=True)
            ruta.write_text("el CLI sigue sin sesión", encoding="utf-8")
            viejo = self.AHORA - 3600
            os.utime(ruta, (viejo, viejo))
            ctx = C._contexto(raiz=d, ahora=self.AHORA)
        self.assertIn("RELEVO", ctx)
        self.assertIn("VIEJO", ctx)
        self.assertIn("el CLI sigue sin sesión", ctx)


class TestMismosPermisosEnTodosLosMotores(unittest.TestCase):
    """ACC1121 · la misma puerta MCP y la lista cerrada en Claude, Hermes, agy y Codex."""

    def test_ficha_lista_la_puerta_y_la_lista_cerrada(self):
        ficha = C.motores_director.ficha_permisos()
        self.assertIn("starseed-director", ficha)
        for nombre in ("director_leer", "director_decir", "produccion_pausar"):
            self.assertIn(nombre, ficha)
        self.assertIn("publicar-canal", ficha)
        self.assertIn("produccion_reanudar", ficha)
        self.assertIn("Vetado", ficha)

    def test_cuarentena_1206_no_quita_frenar_ni_la_puerta_comun(self):
        """DIR1121C · la cuarentena 20261206-033651 quitaba `produccion_pausar` y `metagenesis_orden`
        («solo 8 permisos»). Se descartó: `metagenesis_orden` es la puerta común de los tres canales
        (ACC1121D) y frenar la publicación es de la dirección. Esta guardia impide reaplicarlo."""
        import mcp_director as M

        permitidas = C.motores_director.MCP_DIRECTOR_PERMITIDAS
        servidor = {h["name"] for h in M.HERRAMIENTAS}
        for nombre in ("produccion_pausar", "metagenesis_orden"):
            with self.subTest(herramienta=nombre):
                self.assertIn(nombre, permitidas)
                self.assertIn(nombre, servidor)
        # Todo permiso de la dirección existe en el servidor y quitar el freno sigue siendo de Alex.
        self.assertLessEqual(set(permitidas), servidor)
        self.assertNotIn("produccion_reanudar", permitidas)

    def test_faltas_de_permisos_detecta_la_cuarentena_1206(self):
        """DIR1121C · la guardia vive en el código: `faltas_de_permisos` dice qué rompe una lista recortada."""
        import mcp_director as M

        md = C.motores_director
        servidor = M.nombres_herramientas()
        self.assertEqual(md.faltas_de_permisos(md.MCP_DIRECTOR_PERMITIDAS, servidor), [])
        recortada = tuple(n for n in md.MCP_DIRECTOR_PERMITIDAS if n not in md.PERMISOS_IRRENUNCIABLES)
        faltas = md.faltas_de_permisos(recortada, servidor)
        self.assertEqual(len(faltas), 2)
        self.assertTrue(any("produccion_pausar" in f for f in faltas))
        self.assertTrue(any("metagenesis_orden" in f for f in faltas))
        # Abrir `produccion_reanudar` o un permiso que el servidor no tiene también es falta.
        self.assertTrue(md.faltas_de_permisos(md.MCP_DIRECTOR_PERMITIDAS + ("produccion_reanudar",), servidor))
        self.assertTrue(md.faltas_de_permisos(md.MCP_DIRECTOR_PERMITIDAS + ("inventada",), servidor))

    def test_hermes_lleva_la_ficha_en_el_prompt(self):
        orden = C.motores_director.orden_hermes("hola", con_permisos=True)
        prompt = orden[orden.index("-z") + 1]
        self.assertIn("starseed-director", prompt)
        self.assertIn("publicar-canal", prompt)
        self.assertIn("hola", prompt)

    def test_hermes_sin_la_bandera_conserva_su_orden(self):
        self.assertEqual(["hermes", "-z", "hola"], C.motores_director.orden_hermes("hola"))

    def test_agy_lleva_la_ficha_en_el_prompt(self):
        orden = C.motores_director.orden_agy("pregunta")
        prompt = orden[orden.index("-p") + 1]
        self.assertIn("starseed-director", prompt)
        self.assertIn("publicar-canal", prompt)
        self.assertIn("pregunta", prompt)

    def test_claude_carga_solo_el_mcp_de_direccion(self):
        orden = C.motores_director.orden_claude("hola")
        self.assertIn("--strict-mcp-config", orden)
        cfg = json.loads(orden[orden.index("--mcp-config") + 1])
        self.assertEqual(["starseed-director"], list(cfg["mcpServers"]))
        self.assertTrue(
            cfg["mcpServers"]["starseed-director"]["args"][0].endswith("mcp_director.py")
        )

    def test_prompt_con_permisos_no_se_duplica(self):
        una = C.motores_director.prompt_con_permisos("hola")
        dos = C.motores_director.prompt_con_permisos(una)
        self.assertEqual(una, dos)
        self.assertEqual(1, una.count("Permisos de la dirección"))


class TestEntregasConLosMismosPermisos(unittest.TestCase):
    """ACC1121 · el cartero pasa la ficha a Hermes y a Codex, no solo a Claude."""

    def setUp(self):
        from unittest import mock
        self.mock = mock
        self.p1 = mock.patch.object(C.director_chat, "publicar", return_value={})
        self.p2 = mock.patch.object(C.director_chat, "entrega", return_value={})
        self.p3 = mock.patch.object(C.director_chat, "leer", return_value=[])
        for p in (self.p1, self.p2, self.p3):
            p.start()
        self.addCleanup(mock.patch.stopall)

    def test_chatgpt_recibe_la_ficha_en_la_entrada(self):
        with self.mock.patch.object(
            C.motores_director, "correr", return_value=(0, "ok")
        ) as correr:
            C._entregar_chatgpt(_msg("md-1-aaaa", ["chatgpt"]), "codex/gpt-5-codex")
        entrada = correr.call_args.kwargs.get("entrada")
        self.assertIn("starseed-director", entrada)
        self.assertIn("publicar-canal", entrada)

    def test_hermes_del_cartero_lleva_la_ficha(self):
        estado = {"hermes_pasarela_hasta": 0.0, "hermes_ultimo_turno": {},
                  "hermes_pausas": {}, "hermes_descartes": {}}
        with tempfile.TemporaryDirectory() as tmp:
            raiz = Path(tmp)
            # Parchear DIRECCION para que apunte al tmp y no a ~/.starseed/direccion-motor.json real
            dir_motor_tmp = raiz / ".starseed" / "direccion-motor.json"
            dir_motor_tmp.parent.mkdir(parents=True, exist_ok=True)
            dir_motor_tmp.write_text(json.dumps({"motor": "hermes", "sesion": "test-session"}))

            with self.mock.patch.object(
                C.motores_director, "DIRECCION", str(dir_motor_tmp)
            ), self.mock.patch.object(
                C.motores_director, "direccion_motor",
                return_value={"motor": "hermes", "sesion": None},
            ), self.mock.patch.object(
                C.motores_director, "correr", return_value=(0, "respuesta")
            ) as correr:
                C._entregar_hermes(_msg("md-3-cccc", ["hermes"]), "hermes/predeterminado",
                                   estado=estado, raiz=raiz)
            orden = correr.call_args[0][0]
            prompt = orden[orden.index("-z") + 1]
            self.assertIn("starseed-director", prompt)
            self.assertIn("publicar-canal", prompt)


if __name__ == "__main__":
    unittest.main()
