#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""RES0101A · por qué el canal Principal no contestaba: token de Claude caducado, Hermes en pausa,
razonamiento en inglés publicado como respuesta y modelo de Codex que la cuenta no tiene."""

import contextlib
import json
import os
import sqlite3
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import cartero_director as C
import claude_cerrojo as CC
import director_presidente as P
import medidor_claude_terminal as MC
import motores_director as M

E401 = '{"type":"result","is_error":true,"result":"Failed to authenticate. API Error: 401 OAuth access token is invalid"}'
BIEN = '{"type":"result","is_error":false,"result":"hola"}'
SES = "local-abc123"


class ConCarpeta(unittest.TestCase):
    def setUp(self):
        t = tempfile.TemporaryDirectory()
        self.addCleanup(t.cleanup)
        self.dir = Path(t.name)


class TokenCaducado(ConCarpeta):
    def correr(self, respuestas):
        envs = []

        def falso(orden, entrada, segundos, env, cwd):
            envs.append(env)
            return respuestas[len(envs) - 1]

        marcador = self.dir / "invalido.json"
        fichero = self.dir / "env"
        fichero.write_text('CLAUDE_CODE_OAUTH_TOKEN="viejo-prueba"\n')
        original = CC._leer_token
        with mock.patch.object(CC, "TOKEN_INVALIDO_RUTA", marcador), \
                mock.patch.object(CC, "_leer_token", lambda ruta=None: original(fichero)), \
                mock.patch.dict(os.environ), \
                mock.patch.object(M, "cerrojo_claude_auto", lambda *a, **k: contextlib.nullcontext()), \
                mock.patch.object(M, "_correr", falso):
            os.environ.pop("CLAUDE_CODE_OAUTH_TOKEN", None)
            res = [M.correr(["claude", "-p", "hola"])]
            if len(respuestas) > 2:
                res.append(M.correr(["claude", "-p", "hola"]))
        return res, envs, marcador

    def test_reintenta_con_la_sesion_de_la_mac_y_lo_recuerda(self):
        res, envs, marcador = self.correr([(1, E401), (0, BIEN), (0, BIEN)])
        self.assertEqual(res, [(0, BIEN), (0, BIEN)])
        self.assertEqual(["CLAUDE_CODE_OAUTH_TOKEN" in e for e in envs], [True, False, False])
        self.assertNotIn("viejo-prueba", marcador.read_text())

    def test_si_tampoco_hay_sesion_no_condena_el_token(self):
        res, envs, marcador = self.correr([(1, E401), (1, "Not logged in")])
        self.assertEqual(len(envs), 2)
        self.assertFalse(marcador.exists())

    def test_una_respuesta_que_habla_de_un_401_no_cuenta(self):
        self.assertFalse(CC.token_rechazado(0, E401))
        self.assertTrue(CC.token_rechazado(1, E401))
        self.assertFalse(CC.token_rechazado(1, "tiempo agotado"))

    def test_un_token_nuevo_vuelve_a_usarse(self):
        ruta = self.dir / "m.json"
        CC.marcar_token_invalido("viejo-prueba", ruta)
        self.assertTrue(CC.token_marcado_invalido("viejo-prueba", ruta))
        self.assertFalse(CC.token_marcado_invalido("nuevo-prueba", ruta))

    def test_el_medidor_tambien_reintenta(self):
        envs, marcas = [], []

        def ejecutar(orden, **k):
            envs.append(k["env"])
            con = "CLAUDE_CODE_OAUTH_TOKEN" in k["env"]
            return mock.Mock(returncode=1 if con else 0, stdout=E401 if con else "", stderr="")

        with mock.patch.object(MC, "esta_ocupado", return_value=False), \
                mock.patch.object(MC, "_debe_ejecutarse", return_value=True), \
                mock.patch.object(MC, "_guardar_ultimo_timestamp"), \
                mock.patch.object(MC, "marcar_token_invalido", marcas.append), \
                mock.patch.object(MC, "leer_entorno_claude_token", return_value="viejo-prueba"):
            MC.leer(ejecutar=ejecutar, entorno={"PATH": "/usr/bin"}, home=str(self.dir))
        self.assertEqual(len(envs), 2)
        self.assertEqual(marcas, ["viejo-prueba"])

    def test_avisos_mezclados_no_rompen_la_lectura(self):
        self.assertEqual(M.leer_claude("Warning: no stdin data\n" + BIEN + "\n")["texto"], "hola")
        self.assertTrue(M.leer_claude("nada")["error"])


class HermesEnPausa(ConCarpeta):
    def base(self, *textos):
        ruta = self.dir / "state.db"
        with contextlib.closing(sqlite3.connect(ruta)) as c, c:
            c.execute("CREATE TABLE session_admissions (target_session_id, status, payload_json)")
            c.executemany("INSERT INTO session_admissions VALUES (?, 'unknown', ?)",
                          [(SES, json.dumps({"text": t})) for t in textos])
        return str(ruta)

    def test_revision_automatica_es_de_solo_lectura(self):
        import revision_opus

        self.assertIs(M.turno_hermes_solo_lectura(SES, self.base(revision_opus.PREGUNTA + " {}")), True)

    def test_un_encargo_de_verdad_no_se_descarta(self):
        self.assertIs(M.turno_hermes_solo_lectura(SES, self.base("Arregla el menú")), False)

    def test_sin_datos_no_decide(self):
        self.assertIsNone(M.turno_hermes_solo_lectura(SES, self.base()))
        self.assertIsNone(M.turno_hermes_solo_lectura(SES, str(self.dir / "no-existe.db")))

    def llamar(self, solo_lectura):
        ordenes = []

        def correr(orden, **k):
            ordenes.append(orden)
            if orden[:3] == ["hermes", "sessions", "discard"]:
                return 0, "Discarded"
            descartada = any(o[:3] == ["hermes", "sessions", "discard"] for o in ordenes)
            if SES in orden and not descartada:
                return 3, "This chat is paused. Hermes couldn't confirm how the last turn ended " \
                          "(usually because it restarted mid-turn). hermes sessions discard %s" % SES
            return 0, "hola"

        info = {}
        with mock.patch.object(M, "turno_hermes_solo_lectura", return_value=solo_lectura), \
                mock.patch.object(M, "_registrar_pausa"):
            texto, _, _ = P._llamar_hermes("x", correr, SES, lambda: "fresco", info)
        return texto, info, ordenes

    def test_descarta_y_sigue_en_la_misma_sesion(self):
        texto, info, ordenes = self.llamar(True)
        self.assertEqual(texto, "hola")
        self.assertIsNone(info["pausa"])
        self.assertIn(SES, ordenes[-1])

    def test_si_pudo_escribir_va_a_una_sesion_nueva_sin_descartar(self):
        texto, info, ordenes = self.llamar(False)
        self.assertEqual(texto, "hola")
        self.assertTrue(info["fresca"])
        self.assertFalse([o for o in ordenes if "discard" in o])


class RespuestaBasura(unittest.TestCase):
    def test_razonamiento_filtrado(self):
        for t in ("Here's a thinking process:\n\n1. Analyze", "**Here’s my thought process**", "Okay, the user wants",
                  "<think>sin cerrar", "The user is asking about repos"):
            self.assertEqual(P.limpiar_respuesta(t), "", t)

    def test_quita_el_bloque_y_deja_la_respuesta(self):
        self.assertEqual(P.limpiar_respuesta("<think>the user</think>\nHecho."), "Hecho.")

    def test_ingles_largo_fuera_y_espanol_dentro(self):
        self.assertEqual(P.limpiar_respuesta("This is the plan that the director should follow with the team. " * 6), "")
        es = "La revisión de «the invisible hand» queda en pausa y se lo digo al equipo para que no la toque. " * 4
        self.assertEqual(P.limpiar_respuesta(es), es.strip())

    def test_vacios_cortos_y_json(self):
        self.assertEqual(P.limpiar_respuesta(None), "")
        self.assertEqual(P.limpiar_respuesta("OK"), "OK")
        self.assertEqual(P.limpiar_respuesta('{"frentes": []}'), '{"frentes": []}')


class Codex(ConCarpeta):
    def cache(self, *ids):
        ruta = self.dir / "models.json"
        ruta.write_text(json.dumps({"models": [{"slug": i, "visibility": v} for i, v in ids]}))
        return ruta

    def test_modelo_que_tiene_la_cuenta(self):
        ruta = self.cache(("oculto", "hide"), ("gpt-luna", "list"))
        self.assertEqual(M.modelo_codex("gpt-5-codex", ruta), "gpt-luna")
        self.assertEqual(M.modelo_codex("gpt-luna", ruta), "gpt-luna")
        self.assertEqual(M.modelo_codex("gpt-5-codex", self.dir / "nada"), "gpt-5-codex")

    def test_lee_la_respuesta_limpia(self):
        def correr(orden, **k):
            Path(orden[orden.index("-o") + 1]).write_text("Hecho.")
            self.assertEqual(orden[-1], "-")
            return 0, "warning: …\ntokens used"

        with mock.patch.object(M, "modelo_codex", return_value="gpt-luna"):
            self.assertEqual(P._llamar_chatgpt("x", correr), ("Hecho.", "", {"modelo": "codex/gpt-luna"}))

    def test_un_error_no_se_publica_como_respuesta(self):
        with mock.patch.object(M, "correr", return_value=(1, "ERROR 400")), \
                mock.patch.object(C, "_fallo") as fallo, mock.patch.object(C, "_publicar_respuesta") as pub:
            C._entregar_chatgpt({"id": "m", "texto": "hola"}, "codex/gpt-5-codex")
        fallo.assert_called_once()
        pub.assert_not_called()


class EstadoDeUnaPieza(ConCarpeta):
    def test_un_corte_al_guardar_no_borra_lo_anterior(self):
        C.guardar_estado({"atendidos": ["a"]}, self.dir)
        with mock.patch.object(C.os, "replace", side_effect=OSError("corte")), self.assertRaises(OSError):
            C.guardar_estado({"atendidos": ["b"]}, self.dir)
        self.assertEqual(C.cargar_estado(self.dir)["atendidos"], ["a"])


if __name__ == "__main__":
    unittest.main()
