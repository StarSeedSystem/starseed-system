# -*- coding: utf-8 -*-
"""CAN1201Dc: escribir en el canal de diseño desde la vista, sin red real.

El camino es la MISMA orden que usa la dirección:
`sincronizador_direccion.py publicar-canal --canal audiovisual`, que deja el mensaje en
`director/audiovisual.jsonl`, lo copia a la sesión de Hermes y lo manda a Telegram. Aquí se
prueba la costura pública del comando (`main`) con un `enviar_fn` simulado: nunca se toca
Telegram, GitHub ni ninguna credencial.
"""
import contextlib
import io
import json
import os
import sys
import tempfile
import unittest
from pathlib import Path

AIQUI = os.path.dirname(os.path.abspath(__file__))
if AIQUI not in sys.path:
    sys.path.insert(0, AIQUI)

import sincronizador_direccion as SD


def _correr(argv, raiz, enviar_fn):
    """Ejecuta `main` con raíz temporal y envío simulado; devuelve (código, dict de salida)."""
    salida = io.StringIO()
    with contextlib.redirect_stdout(salida):
        codigo = SD.main(argv, raiz=raiz, enviar_fn=enviar_fn)
    texto = salida.getvalue().strip()
    return codigo, (json.loads(texto) if texto else {})


RESPUESTA_A = {"mensaje_id": "diseño-17", "archivo": "P01.md", "version": "3", "accion": "aprobar"}


class PublicarCanalDesdeLaVista(unittest.TestCase):
    def test_acepta_la_respuesta_adjunta_y_deja_el_mensaje_en_el_canal(self):
        with tempfile.TemporaryDirectory() as tmp:
            raiz = Path(tmp)
            enviados = []
            codigo, res = _correr(
                [
                    "publicar-canal", "--canal", "audiovisual", "--texto", "Hola, canal de diseño",
                    "--de", "alex", "--origen", "metagenesis",
                    "--respuesta-a", json.dumps(RESPUESTA_A, ensure_ascii=False),
                ],
                raiz,
                lambda t, c, body: (enviados.append(body) or True, "ok"),
            )
            self.assertEqual(codigo, 0, res)
            self.assertTrue(res["ok"], res)
            self.assertTrue(res["telegram_ok"], res)
            self.assertEqual(len(enviados), 1)
            ruta = raiz / "starseed_memory_root" / "mando" / "director" / "audiovisual.jsonl"
            lineas = [json.loads(x) for x in ruta.read_text(encoding="utf-8").splitlines() if x.strip()]
            self.assertEqual(len(lineas), 1)
            self.assertEqual(lineas[0]["texto"], "Hola, canal de diseño")
            self.assertEqual(lineas[0]["respuesta_a"], RESPUESTA_A)

    def test_si_telegram_falla_lo_dice_en_palabras_llanas_y_el_mensaje_sigue_en_el_canal(self):
        with tempfile.TemporaryDirectory() as tmp:
            raiz = Path(tmp)
            codigo, res = _correr(
                ["publicar-canal", "--canal", "audiovisual", "--texto", "Hola", "--de", "alex"],
                raiz,
                lambda t, c, body: (False, "HTTP 403"),
            )
            self.assertEqual(codigo, 0, res)
            self.assertTrue(res["ok"], res)  # el mensaje sí quedó en el canal local
            self.assertFalse(res["telegram_ok"], res)
            self.assertIn("Telegram", res["detalle"])
            self.assertIn("no se pudo", res["detalle"].lower())

    def test_respuesta_adjunta_ilegible_no_revienta_y_lo_explica(self):
        with tempfile.TemporaryDirectory() as tmp:
            codigo, res = _correr(
                ["publicar-canal", "--canal", "audiovisual", "--texto", "Hola", "--respuesta-a", "{no-json"],
                Path(tmp),
                lambda t, c, body: (True, "ok"),
            )
            self.assertEqual(codigo, 1, res)
            self.assertFalse(res["ok"], res)
            self.assertIn("respuesta", res["detalle"].lower())
