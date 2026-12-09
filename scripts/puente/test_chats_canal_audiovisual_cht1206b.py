# -*- coding: utf-8 -*-
"""Pruebas CHT1206B: el espejo copia el canal de diseño a `direccion:audiovisual`.

- Un mensaje del canal audiovisual aparece en el feed de `direccion:audiovisual` y NO en `direccion`.
- Una fuente desconocida se sigue rechazando.
"""
import json
import os
import sys
import tempfile
import unittest

DIRECTORIO = os.path.dirname(os.path.abspath(__file__))
if DIRECTORIO not in sys.path:
    sys.path.insert(0, DIRECTORIO)

import genesis_chats_logica as L  # noqa: E402


class TestCanalAudiovisual(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.mkdtemp(prefix="cht1206b-")
        self.raiz = os.path.join(self.tmp, "starseed_memory_root", "mando", "director")
        os.makedirs(self.raiz, exist_ok=True)

    def tearDown(self):
        import shutil
        shutil.rmtree(self.tmp, ignore_errors=True)

    def _escribir_audiovisual(self, lineas):
        ruta = os.path.join(self.raiz, "audiovisual.jsonl")
        with open(ruta, "w", encoding="utf-8") as f:
            for l in lineas:
                f.write(json.dumps(l, ensure_ascii=False) + "\n")

    def _escribir_general(self, lineas):
        ruta = os.path.join(self.raiz, "general.jsonl")
        with open(ruta, "w", encoding="utf-8") as f:
            for l in lineas:
                f.write(json.dumps(l, ensure_ascii=False) + "\n")

    def test_mensaje_audiovisual_va_a_fuente_direccion_audiovisual(self):
        """Un mensaje en audiovisual.jsonl produce registros con fuente `direccion:audiovisual`."""
        msg = {
            "id": "av-1",
            "t": "2026-12-09T16:00:00.000Z",
            "de": "alex",
            "rol": "director",
            "tipo": "mensaje",
            "canal": "telegram-a1",
            "texto": "Diseño aprobado para la nueva pantalla",
        }
        self._escribir_audiovisual([msg])

        vistos = set()
        nuevos = L.registros_de_canal(
            [json.dumps(msg)], "audiovisual", "direccion:audiovisual", vistos
        )

        self.assertEqual(len(nuevos), 1)
        self.assertEqual(nuevos[0]["fuente"], "direccion:audiovisual")
        self.assertEqual(nuevos[0]["canalEspecializado"], "audiovisual")
        self.assertEqual(nuevos[0]["id"], "av-1")

    def test_mensaje_audiovisual_no_aparece_en_fuente_direccion(self):
        """El mismo mensaje NO produce registros con fuente `direccion`."""
        msg = {
            "id": "av-2",
            "t": "2026-12-09T16:00:01.000Z",
            "de": "alex",
            "rol": "director",
            "tipo": "mensaje",
            "canal": "telegram-a1",
            "texto": "Otro mensaje de diseño",
        }
        self._escribir_audiovisual([msg])

        vistos = set()
        nuevos = L.registros_de_canal(
            [json.dumps(msg)], "audiovisual", "direccion:audiovisual", vistos
        )

        for r in nuevos:
            self.assertNotEqual(r["fuente"], "direccion")
            self.assertEqual(r["fuente"], "direccion:audiovisual")

    def test_fuente_direccion_audiovisual_esta_en_FUENTES(self):
        """`direccion:audiovisual` está en la tupla `FUENTES`."""
        self.assertIn("direccion:audiovisual", L.FUENTES)

    def test_fuente_desconocida_se_rechaza_en_registro(self):
        """Una fuente que no está en `FUENTES` queda como `None` en el registro."""
        e = {
            "v": 1,
            "id": 1,
            "nonce": "abc123def456ghi789jkl",
            "cuenta": "12345678-1234-1234-1234-123456789012",
            "rol": "dueño",
            "recibido": "2026-12-09T16:00:00Z",
            "fuente": "fuente:desconocida",
            "accion": "decir",
            "texto": "hola",
        }
        linea = L.linea_registro(e, "hecho", "ok", "2026-12-09T16:00:00Z")
        self.assertIsNone(linea["fuente"])

    def test_fuente_direccion_sigue_funcionando(self):
        """La fuente original `direccion` sigue aceptada en el registro."""
        e = {
            "v": 1,
            "id": 2,
            "nonce": "abc123def456ghi789jkm",
            "cuenta": "12345678-1234-1234-1234-123456789012",
            "rol": "dueño",
            "recibido": "2026-12-09T16:00:00Z",
            "fuente": "direccion",
            "accion": "decir",
            "texto": "hola",
        }
        linea = L.linea_registro(e, "hecho", "ok", "2026-12-09T16:00:00Z")
        self.assertEqual(linea["fuente"], "direccion")

    def test_canales_espejo_incluye_audiovisual(self):
        """`CANALES_ESPEJO` tiene la entrada para audiovisual con la fuente correcta."""
        encontrado = False
        for nombre, partes, fuente in L.CANALES_ESPEJO:
            if nombre == "audiovisual":
                encontrado = True
                self.assertEqual(fuente, "direccion:audiovisual")
                self.assertEqual(partes, ("mando", "director", "audiovisual.jsonl"))
        self.assertTrue(encontrado, "audiovisual no está en CANALES_ESPEJO")

    def test_fuente_direccion_audiovisual_no_esta_en_entrada_mac(self):
        """`direccion:audiovisual` NO está en `FUENTES_ENTRADA_MAC` (solo salida espejo)."""
        self.assertNotIn("direccion:audiovisual", L.FUENTES_ENTRADA_MAC)

    def test_fuente_direccion_audiovisual_no_tiene_acciones(self):
        """`direccion:audiovisual` no tiene entradas en `ACCIONES` (solo salida)."""
        self.assertNotIn("direccion:audiovisual", L.ACCIONES)


if __name__ == "__main__":
    unittest.main()
