# -*- coding: utf-8 -*-
"""CAN1201Dc-d2 · el canal de diseño se lee y se escribe desde todos los medios.

Pruebas de la parte del sincronizador (sin red real: Telegram va siempre con `enviar_fn` simulado):
- `publicar-canal` acepta `--respuesta-a` (lo que manda el servidor de la vista cuando se responde a un archivo).
- Un fallo de Telegram se dice en palabras llanas, nunca en silencio.
- El nombre que ve la Mac sale del registro único, no de una copia a mano.
"""
import io
import json
import os
import sys
import tempfile
import unittest
from contextlib import redirect_stdout
from pathlib import Path
from unittest import mock

AQUI = os.path.dirname(os.path.abspath(__file__))
if AQUI not in sys.path:
    sys.path.insert(0, AQUI)

import sincronizador_direccion as SD  # noqa: E402

RESPUESTA = {
    "mensaje_id": "av-1",
    "archivo": "storyboard-caso-03.png",
    "version": "v2",
    "accion": "revisar",
}


class TestPublicarCanalPorLineaDeOrdenes(unittest.TestCase):
    def test_publicar_canal_acepta_respuesta_a_y_la_entrega(self):
        capturado = {}

        def _publicar(canal, texto, **kwargs):
            capturado["canal"] = canal
            capturado["texto"] = texto
            capturado["respuesta_a"] = kwargs.get("respuesta_a")
            return {"ok": True, "canal": canal, "id": "av-1", "telegram_ok": True, "detalle": "ok"}

        salida = io.StringIO()
        with mock.patch.object(SD, "publicar_en_canal_especializado", _publicar), redirect_stdout(salida):
            codigo = SD.main([
                "publicar-canal",
                "--canal", "audiovisual",
                "--texto", "Listo el caso 03, respondo al archivo.",
                "--respuesta-a", json.dumps(RESPUESTA),
            ])

        self.assertEqual(codigo, 0)
        self.assertEqual(capturado["canal"], "audiovisual")
        self.assertEqual(capturado["respuesta_a"], RESPUESTA)
        self.assertTrue(json.loads(salida.getvalue().strip())["ok"])

    def test_respuesta_a_mal_formada_no_revienta_y_lo_dice(self):
        salida = io.StringIO()
        with mock.patch.object(SD, "publicar_en_canal_especializado") as publicar, redirect_stdout(salida):
            codigo = SD.main([
                "publicar-canal",
                "--canal", "audiovisual",
                "--texto", "Mensaje con respuesta rota",
                "--respuesta-a", "{esto no es json",
            ])

        self.assertEqual(codigo, 1)
        publicar.assert_not_called()
        res = json.loads(salida.getvalue().strip())
        self.assertFalse(res["ok"])
        self.assertIn("no llegó bien", res["detalle"])


class TestFalloDeTelegramEnPalabrasLlanas(unittest.TestCase):
    def test_si_telegram_cae_se_guarda_y_se_avisa_sin_silencio(self):
        with tempfile.TemporaryDirectory() as tmp:
            raiz = Path(tmp)
            res = SD.publicar_en_canal_especializado(
                "audiovisual",
                "Propuesta de identidad para el caso 03.",
                de="alex",
                origen="metagenesis",
                enviar_telegram=True,
                raiz=raiz,
                espejar_hermes=False,
                enviar_fn=lambda token, cid, cuerpo: (False, "HTTP 401"),
            )
        self.assertTrue(res["ok"])
        self.assertFalse(res["telegram_ok"])
        self.assertIn("Se guardó", res["detalle"])
        self.assertIn("Telegram", res["detalle"])

    def test_si_telegram_va_bien_el_detalle_no_alarma(self):
        with tempfile.TemporaryDirectory() as tmp:
            raiz = Path(tmp)
            res = SD.publicar_en_canal_especializado(
                "audiovisual",
                "Propuesta de identidad para el caso 03.",
                de="alex",
                origen="metagenesis",
                enviar_telegram=True,
                raiz=raiz,
                espejar_hermes=False,
                enviar_fn=lambda token, cid, cuerpo: (True, "ok"),
            )
        self.assertTrue(res["ok"])
        self.assertTrue(res["telegram_ok"])
        self.assertEqual(res["detalle"], "ok")


class TestNombreDelRegistroEnLaMac(unittest.TestCase):
    def test_la_mac_ve_el_nombre_del_registro_no_el_de_respaldo(self):
        registro = {"audiovisual": {"nombre": "Estudio de diseño"}}
        nombres = SD._nombres_por_medio(registro, {}, [])
        self.assertEqual(nombres["mac"]["audiovisual"], "Estudio de diseño")

    def test_nombres_marca_igual_la_mac_cuando_coincide(self):
        registro = {"audiovisual": {"nombre": "Estudio de diseño"}}
        nombres = SD._nombres_por_medio(registro, {}, [])
        filas = SD.evaluar_nombres(registro, nombres)
        por = {(f["canal"], f["medio"]): f for f in filas}
        self.assertEqual(por[("audiovisual", "mac")]["estado"], "igual")


if __name__ == "__main__":
    unittest.main()
