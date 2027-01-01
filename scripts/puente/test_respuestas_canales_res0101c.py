# -*- coding: utf-8 -*-
"""RES0101C · Todos los agentes vinculados a todos los canales: por su nombre, con su chat y con estado honesto."""
import json
import os
import sys
import tempfile
import unittest
from datetime import datetime, timezone
from pathlib import Path
from unittest import mock

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import director_contactos as DC
import director_presidente as P
import motores_director as M
import respuestas_canales as R
import sincronizador_direccion as SD


class TestAgenteNombrado(unittest.TestCase):
    def test_reconoce_a_quien_se_llama(self):
        for texto, motor in (("Claude, ¿cómo vamos?", "claude"), ("@hermes resume esto", "hermes"),
                             ("Antigravity: mira el diseño", "agy"), ("oye Codex, revisa", "chatgpt"),
                             ("ChatGPT: hola", "chatgpt"), ("@Gemini dime", "agy")):
            self.assertEqual(P.agente_nombrado(texto), motor, texto)

    def test_hablar_de_un_agente_no_es_llamarlo(self):
        for texto in ("Claude no contesta en General", "pregunta a @claude", "hermes y claude fallan", "", None):
            self.assertIsNone(P.agente_nombrado(texto), texto)

    def test_va_primero_y_si_no_puede_se_dice(self):
        self.assertEqual(P.primero_el_nombrado(["claude", "hermes", "agy"], "agy"), ["agy", "claude", "hermes"])
        self.assertEqual(P.primero_el_nombrado(["claude"], "chatgpt"), ["claude"])
        self.assertEqual(P.aviso_de_sustituto("claude", "claude", []), "")
        aviso = P.aviso_de_sustituto("chatgpt", "claude", [("chatgpt", "ERROR: You've hit your usage limit")])
        self.assertIn("no tiene cupo", aviso)
        self.assertIn("Claude en la Mac", aviso)
        self.assertNotIn("ERROR", aviso)


class TestPreguntar(unittest.TestCase):
    CFG = {"orden_proveedores": ["claude", "hermes", "agy", "chatgpt"], "respaldo_flota_gratis": False}

    def _preguntar(self, **kw):
        with mock.patch.object(P, "_llamar_hermes", return_value=("Soy Hermes.", "", {})) as hermes, \
                mock.patch.object(P, "_llamar_agy", return_value=("Soy Antigravity.", "", {})) as agy, \
                mock.patch.object(P, "_llamar_chatgpt") as gpt:
            salida = R.preguntar("x", correr=mock.Mock(), existe=lambda p: p != "claude", cfg=self.CFG, **kw)
        return salida, hermes, agy, gpt

    def test_contesta_el_nombrado(self):
        (texto, _), hermes, agy, _ = self._preguntar(nombrado="agy", canal="general", sin_cupo={})
        self.assertEqual(texto, "Soy Antigravity.")
        hermes.assert_not_called()
        self.assertTrue(SD.es_eco_interno(agy.call_args[0][0]))  # el hilo de Antigravity no lo devuelve al canal

    def test_sin_cupo_no_se_le_llama_y_se_avisa(self):
        (texto, _), _, _, gpt = self._preguntar(nombrado="chatgpt", sin_cupo={"chatgpt": "Cupo de ChatGPT/Codex agotado"})
        gpt.assert_not_called()
        self.assertTrue(texto.startswith("(ChatGPT por Codex no puede contestar: su cuenta no tiene cupo"))
        self.assertTrue(texto.endswith("Soy Hermes."))


class TestAntigravity(unittest.TestCase):
    def test_solo_puede_leer_los_canales(self):
        orden = M.orden_agy("hola", con_permisos=False)
        permitido = json.loads(orden[orden.index("--settings") + 1])["permissions"]["allow"]
        self.assertEqual(permitido, ["mcp(starseed-director/canal_leer)", "mcp(starseed-director/leer_canal)"])
        self.assertNotIn("--dangerously-skip-permissions", orden)

    def test_el_chat_de_contactos_y_general_llega_al_canal(self):
        for canal in ("contactos", "general"):
            with tempfile.TemporaryDirectory() as tmp:
                logs = Path(tmp) / "brain" / "c1" / ".system_generated" / "logs"
                logs.mkdir(parents=True)
                (logs / "transcript.jsonl").write_text("")
                mapa, estado = {canal: {"antigravity_chat_id": "c1"}}, {}
                kw = dict(canales_cfg=mapa, raiz=Path(tmp), brain_dir=str(Path(tmp) / "brain"))
                SD.sincronizar_antigravity_canal_secundario(canal, estado, **kw)
                (logs / "transcript.jsonl").write_text(json.dumps({
                    "step_index": 1, "type": "USER_INPUT", "source": "USER_EXPLICIT", "content": "¿qué falta?"}) + "\n")
                with mock.patch.object(SD, "publicar_en_canal_especializado") as pub:
                    self.assertEqual(SD.sincronizar_antigravity_canal_secundario(canal, estado, **kw), 1)
                self.assertEqual(pub.call_args[0][:2], (canal, "¿qué falta?"))

    def test_una_prueba_nuestra_no_entra_como_mensaje_de_la_persona(self):
        self.assertTrue(SD.es_eco_interno("[prueba de sincronía] Este es el chat del canal"))

    def test_encuentra_el_chat_creado_con_agy(self):
        with tempfile.TemporaryDirectory() as tmp, mock.patch.dict(os.environ, {"HOME": tmp}):
            (Path(tmp) / ".gemini/antigravity-cli/brain/c2").mkdir(parents=True)
            self.assertIn("antigravity-cli", str(SD.carpeta_chat_antigravity("c2")))


class TestEstadoHonesto(unittest.TestCase):
    def test_lo_configurado_pero_roto_no_sale_vivo(self):
        with tempfile.TemporaryDirectory() as tmp:
            cfg = {"general": {"hermes_sesion": "s1", "antigravity_chat_id": "c1"}}
            kw = dict(casa=tmp, existe=lambda p: "/bin/" + p, credencial=lambda *a, **k: ("", ""))
            for medio in ("telegram", "hermes", "antigravity_cli", "claude", "codex"):
                vivo, motivo = SD._comprobar_medio(medio, "general", cfg, [], **kw)
                self.assertFalse(vivo, medio)
                self.assertTrue(motivo)
            (Path(tmp) / ".gemini/antigravity/brain/c1").mkdir(parents=True)
            (Path(tmp) / ".claude.json").write_text('{"mcpServers": {"starseed-director": {}}}')
            self.assertTrue(SD._comprobar_medio("antigravity_cli", "general", cfg, [], **kw)[0])
            self.assertTrue(SD._comprobar_medio("claude", "general", cfg, [], **kw)[0])
            self.assertTrue(SD._comprobar_medio("hermes", "general", cfg, [{"id": "s1"}], **kw)[0])


class TestContactos(unittest.TestCase):
    AHORA = datetime(2027, 1, 1, tzinfo=timezone.utc)

    def _atender(self, **msg):
        with mock.patch.object(DC.CC, "publicar") as pub:
            DC._atender_mensaje({"id": "m1", "rol": "alex", **msg}, self.AHORA, False, None, conversar=lambda m: "Van dos casos.")
        return [c[0][0] for c in pub.call_args_list]

    def test_una_pregunta_recibe_respuesta_y_no_la_ayuda_fija(self):
        self.assertEqual(self._atender(texto="¿cómo ves lo de ayer?", canal="telegram"), ["Van dos casos."])

    def test_lo_que_ya_contesto_hermes_o_antigravity_no_se_repite(self):
        for canal in ("hermes", "antigravity"):
            self.assertEqual(self._atender(texto="¿cómo ves lo de ayer?", canal=canal), [])

    def test_a_los_modelos_no_les_llegan_correos(self):
        q = mock.Mock(return_value=(None, "nadie"))
        with mock.patch.object(DC, "_resumen_casos", return_value="• Ana ana@ejemplo.org"), \
                mock.patch.object(DC.CEN, "_leer_jsonl", return_value=[{"id": "x", "rol": "alex", "texto": "es b@ejemplo.org"}]):
            self.assertEqual(DC._conversar({"id": "m1", "texto": "Hermes, ¿escribo a c@ejemplo.org?"}, q), DC.AYUDA)
        self.assertNotIn("@ejemplo.org", q.call_args[0][0])
        self.assertEqual(q.call_args[1]["nombrado"], "hermes")

    def test_una_prueba_nunca_llama_a_un_modelo(self):
        with mock.patch.object(R, "preguntar") as q, mock.patch.object(DC.CEN, "_leer_jsonl", return_value=[]), \
                mock.patch.object(DC, "_resumen_casos", return_value=""):
            self.assertEqual(DC._conversar({"id": "m1", "texto": "hola"}), DC.AYUDA)
        q.assert_not_called()


if __name__ == "__main__":
    unittest.main()
