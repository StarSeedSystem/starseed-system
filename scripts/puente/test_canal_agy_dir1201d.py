"""DIR1201D: el presidente habla en el chat de Antigravity del canal y el espejo no duplica.
Ninguna prueba llama a `agy` ni toca el chat real de Maggasukha."""
import json
import os
import sys
import tempfile
import unittest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import director_presidente as DP  # noqa: E402
import motores_director as M  # noqa: E402
import sincronizador_direccion as S  # noqa: E402


class TestOrdenConConversacion(unittest.TestCase):
    def test_sin_conversacion_no_cambia(self):
        orden = M.orden_agy("hola", "gemini-4-neon-medium", segundos=30, con_permisos=False)
        self.assertNotIn("--conversation", orden)
        self.assertEqual("agy", orden[0])

    def test_con_conversacion(self):
        orden = M.orden_agy("hola", "gemini-4-neon-medium", segundos=30, con_permisos=False, conversacion="abc-123")
        i = orden.index("--conversation")
        self.assertEqual("abc-123", orden[i + 1])
        self.assertIn("--mode", orden)


class TestChatDelCanal(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.NamedTemporaryFile("w", suffix=".json", delete=False)
        json.dump({"principal": {"antigravity_chat_id": "chat-principal"}, "general": {}}, self.tmp)
        self.tmp.close()

    def tearDown(self):
        os.unlink(self.tmp.name)

    def test_principal(self):
        self.assertEqual("chat-principal", DP.chat_agy_del_canal("principal", ruta=self.tmp.name))

    def test_medio_desconocido_va_al_principal(self):
        self.assertEqual("chat-principal", DP.chat_agy_del_canal("telegram", ruta=self.tmp.name))

    def test_canal_sin_chat(self):
        self.assertIsNone(DP.chat_agy_del_canal("general", ruta=self.tmp.name))

    def test_en_pruebas_sin_ruta_nunca_el_real(self):
        self.assertIsNone(DP.chat_agy_del_canal("principal"))


class TestReintentoSinConversacion(unittest.TestCase):
    def test_si_el_chat_falla_responde_en_sesion_nueva(self):
        llamadas = []

        def correr(orden, entrada=None, cwd=None, segundos=None):
            llamadas.append(list(orden))
            if "--conversation" in orden:
                return 1, json.dumps({"status": "ERROR", "response": "", "error": "database is locked"})
            return 0, json.dumps({"status": "SUCCESS", "response": "Respuesta del presidente", "model": "gemini-4-neon-medium"})

        texto, motivo, _uso = DP._llamar_agy("pregunta", correr, segundos=30, conversacion="chat-x")
        self.assertEqual("Respuesta del presidente", texto)
        self.assertEqual(2, len(llamadas))
        self.assertIn("--conversation", llamadas[0])
        self.assertNotIn("--conversation", llamadas[1])


class TestEspejoSinDuplicar(unittest.TestCase):
    def _brain(self, lineas):
        d = tempfile.mkdtemp()
        logs = os.path.join(d, "chat-x", ".system_generated", "logs")
        os.makedirs(logs)
        with open(os.path.join(logs, "transcript.jsonl"), "w", encoding="utf-8") as f:
            for l in lineas:
                f.write(json.dumps(l) + "\n")
        return d

    def test_turno_del_presidente_y_su_respuesta_no_se_reenvian(self):
        brain = self._brain([
            {"step_index": 1, "type": "USER_INPUT", "source": "USER_EXPLICIT",
             "content": "<USER_REQUEST>Permisos de la dirección (idénticos en todos los motores): ...</USER_REQUEST>"},
            {"step_index": 2, "type": "PLANNER_RESPONSE", "content": "Respuesta que ya publicó el presidente", "model": "m"},
            {"step_index": 3, "type": "USER_INPUT", "source": "USER_EXPLICIT", "content": "<USER_REQUEST>Hola presidente</USER_REQUEST>"},
            {"step_index": 4, "type": "PLANNER_RESPONSE", "content": "Hola Maggasukha", "model": "m"},
        ])
        publicados = []
        estado = {"antigravity_sync_chat_id": "chat-x", "antigravity_sync_linea": 0, "antigravity_sync_steps": []}
        canales = {"principal": {"antigravity_chat_id": "chat-x"}}
        raiz = tempfile.mkdtemp()
        S.sincronizar_desde_antigravity(estado, cfg={}, canales_cfg=canales, raiz=raiz, brain_dir=brain,
                                        publicar_fn=lambda texto, **kw: publicados.append(texto))
        self.assertEqual(["Hola presidente", "Hola Maggasukha"], publicados)
        self.assertFalse(estado["antigravity_tras_eco"])


if __name__ == "__main__":
    unittest.main()
