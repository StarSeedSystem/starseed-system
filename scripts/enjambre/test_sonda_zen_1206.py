# -*- coding: utf-8 -*-
"""(SUP1206B) OpenCode Zen también se sondea, y un «vuelve en 6 h» del proveedor manda.

06-12, medido: sus modelos gratis contestaban 429 FreeUsageLimitError con «Retry-After: 22229» (hasta las 00:00 UTC).
Zen viene de fábrica en opencode, sin bloque en opencode.json: salía «sin sonda», opencode reintentaba en silencio y
cada modelo se «colgaba» 5 min por tarea hasta que el vigilante lo cortaba.
"""
import io
import json
import os
import sys
import tempfile
import unittest
import urllib.error
from email.message import Message

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import sonda_escritor as S  # noqa: E402

AGOTADO = ('{"type":"error","error":{"type":"FreeUsageLimitError","message":"Free usage limit reached. Free models '
           'work in OpenCode; subscribe to OpenCode Go to keep going"}}')
NO_HAY = os.path.join(tempfile.gettempdir(), "no-existe-1206", "auth.json")


class Destino(unittest.TestCase):
    def test_zen_con_la_clave_del_entorno(self):
        self.assertEqual(S.destino("opencode/big-pickle", {}, {"OPENCODE_API_KEY": "z-prueba"}, NO_HAY),
                         ("https://opencode.ai/zen/v1/chat/completions", "z-prueba", "big-pickle"))

    def test_zen_con_la_clave_que_guardo_opencode(self):
        with tempfile.TemporaryDirectory() as d:
            ruta = os.path.join(d, "auth.json")
            with open(ruta, "w", encoding="utf-8") as f:
                json.dump({"opencode": {"type": "api", "key": "z-guardada"}}, f)
            self.assertEqual(S.destino("opencode/big-pickle", {}, {}, ruta)[1], "z-guardada")
            for roto in ("", "[]", '{"opencode": null}', '{"opencode": {"type": "oauth"}}'):
                with open(ruta, "w", encoding="utf-8") as f:
                    f.write(roto)
                self.assertIsNone(S.destino("opencode/big-pickle", {}, {}, ruta), roto)

    def test_sin_clave_no_frena(self):
        self.assertIsNone(S.destino("opencode/big-pickle", {}, {}, NO_HAY))


class Reintento(unittest.TestCase):
    def test_el_cupo_gratis_de_zen_se_aparta_hasta_que_vuelve(self):
        self.assertEqual(S.clasificar(429, AGOTADO, proveedor="opencode", reintento_s=22229),
                         (False, "cupo del día agotado (429)", 6.17, False))

    def test_sin_la_cabecera_hasta_las_00_utc(self):
        medianoche = 86400 * 20000
        self.assertEqual(S.clasificar(429, AGOTADO, medianoche - 3 * 3600, "opencode")[2], 3.0)

    def test_un_reintento_corto_es_ritmo_y_uno_enorme_no_pasa_de_un_dia(self):
        self.assertEqual(S.clasificar(429, "Too Many Requests", reintento_s=30)[1:3], ("saturado (429)", 0.25))
        self.assertEqual(S.clasificar(429, "Too Many Requests", reintento_s=10 ** 7)[2], 24.0)

    def test_fuera_de_opencode_zen_sigue_dando_403_y_vale(self):
        self.assertTrue(S.clasificar(403, '{"error":{"type":"FreeTierError"}}', proveedor="opencode")[0])

    def test_segundos_de_la_cabecera(self):
        m = Message()
        self.assertIsNone(S.segundos_de_reintento(m))
        self.assertIsNone(S.segundos_de_reintento(None))
        m["Retry-After"] = "22229"
        self.assertEqual(S.segundos_de_reintento(m), 22229)
        for malo in ("Wed, 21 Oct 2026 07:28:00 GMT", "-5", "0", ""):
            self.assertIsNone(S.segundos_de_reintento({"Retry-After": malo}), malo)

    def test_la_sonda_lee_la_cabecera(self):
        m = Message()
        m["Retry-After"] = "22229"

        def agotado(req, timeout):
            raise urllib.error.HTTPError(req.full_url, 429, "Too Many", m, io.BytesIO(AGOTADO.encode()))
        apto, motivo, horas, muerto = S.sondear("opencode/big-pickle", {}, {"OPENCODE_API_KEY": "z"}, abrir=agotado)
        self.assertEqual((apto, horas, muerto), (False, 6.17, False))
        self.assertIn("cupo del día", motivo)


if __name__ == "__main__":
    unittest.main()
