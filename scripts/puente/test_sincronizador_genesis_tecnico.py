"""Contenido técnico del canal de diseño: va a Genesis solo si hay chat configurado."""
from __future__ import annotations

import os
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parent))

import sincronizador_direccion as SD

TEXTO_TECNICO = "Commit abc123 integrado, la cola de tareas sigue"


def _publicar(raiz: Path, llamadas: list) -> dict:
    def falso(canal, texto, **kw):
        llamadas.append((canal, kw))
        return True, "ok"

    with mock.patch.object(SD, "enviar_telegram_canal", falso):
        return SD.publicar_en_canal_especializado(
            "general", TEXTO_TECNICO, de="alex", enviar_telegram=True,
            raiz=raiz, espejar_hermes=False, enrutar_direccion=False,
        )


class TestTecnicoAGenesis(unittest.TestCase):
    def test_con_chat_va_a_genesis_con_prefijo_genesis(self):
        llamadas: list = []
        with tempfile.TemporaryDirectory() as tmp, mock.patch.dict(
            os.environ, {"TELEGRAM_MANDO_CHAT_ID": "123"}
        ):
            _publicar(Path(tmp), llamadas)
        self.assertEqual(llamadas[0][0], "mando")
        self.assertEqual(llamadas[0][1]["chat_id"], "123")
        self.assertEqual(llamadas[0][1]["prefijo"], "[Maggasukha · Genesis]")

    def test_sin_chat_no_envia_a_chat_vacio(self):
        llamadas: list = []
        entorno = {k: v for k, v in os.environ.items() if k != "TELEGRAM_MANDO_CHAT_ID"}
        with tempfile.TemporaryDirectory() as tmp, mock.patch.dict(os.environ, entorno, clear=True):
            _publicar(Path(tmp), llamadas)
        self.assertTrue(llamadas)
        self.assertNotEqual(llamadas[0][0], "mando")


if __name__ == "__main__":
    unittest.main()
