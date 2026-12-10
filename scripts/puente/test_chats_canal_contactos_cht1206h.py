# -*- coding: utf-8 -*-
"""Pruebas CON1206H: el espejo copia el canal de contactos a `direccion:contactos`.

- Un mensaje del canal contactos aparece en el feed de `direccion:contactos` y NO en `direccion`.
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


class TestCanalContactos(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.mkdtemp(prefix="con1206h-")
        self.raiz = os.path.join(self.tmp, "starseed_memory_root", "mando", "director")
        os.makedirs(self.raiz, exist_ok=True)

    def tearDown(self):
        import shutil
        shutil.rmtree(self.tmp, ignore_errors=True)

    def _escribir_contactos(self, lineas):
        ruta = os.path.join(self.raiz, "contactos.jsonl")
        with open(ruta, "w", encoding="utf-8") as f:
            for l in lineas:
                f.write(json.dumps(l, ensure_ascii=False) + "\n")

    def _escribir_general(self, lineas):
        ruta = os.path.join(self.raiz, "general.jsonl")
        with open(ruta, "w", encoding="utf-8") as f:
            for l in lineas:
                f.write(json.dumps(l, ensure_ascii=False) + "\n")

    def test_mensaje_contactos_va_a_fuente_direccion_contactos(self):
        """Un mensaje en contactos.jsonl produce registros con fuente `direccion:contactos`."""
        msg = {
            "id": "ct-1",
            "t": "2026-12-10T16:00:00.000Z",
            "de": "alex",
            "rol": "director",
            "tipo": "mensaje",
            "canal": "telegram-a1",
            "texto": "Nuevo contacto: activista climático interesado",
        }
        self._escribir_contactos([msg])

        vistos = set()
        nuevos = L.registros_de_canal(
            [json.dumps(msg)], "contactos", "direccion:contactos", vistos
        )

        self.assertEqual(len(nuevos), 1)
        self.assertEqual(nuevos[0]["fuente"], "direccion:contactos")
        self.assertEqual(nuevos[0]["canalEspecializado"], "contactos")
        self.assertEqual(nuevos[0]["id"], "ct-1")

    def test_mensaje_contactos_no_aparece_en_fuente_direccion(self):
        """El mismo mensaje NO produce registros con fuente `direccion`."""
        msg = {
            "id": "ct-2",
            "t": "2026-12-10T16:00:01.000Z",
            "de": "alex",
            "rol": "director",
            "tipo": "mensaje",
            "canal": "telegram-a1",
            "texto": "Otro mensaje de contactos",
        }
        self._escribir_contactos([msg])

        vistos = set()
        nuevos = L.registros_de_canal(
            [json.dumps(msg)], "contactos", "direccion:contactos", vistos
        )

        for r in nuevos:
            self.assertNotEqual(r["fuente"], "direccion")
            self.assertEqual(r["fuente"], "direccion:contactos")

    def test_fuente_direccion_contactos_esta_en_FUENTES(self):
        """`direccion:contactos` está en la tupla `FUENTES`."""
        self.assertIn("direccion:contactos", L.FUENTES)

    def test_fuente_desconocida_se_rechaza_en_registro(self):
        """Una fuente que no está en `FUENTES` queda como `None` en el registro."""
        e = {
            "v": 1,
            "id": 1,
            "nonce": "abc123def456ghi789jkl",
            "cuenta": "12345678-1234-1234-1234-123456789012",
            "rol": "dueño",
            "recibido": "2026-12-10T16:00:00Z",
            "fuente": "fuente:desconocida",
            "accion": "decir",
            "texto": "hola",
        }
        linea = L.linea_registro(e, "hecho", "ok", "2026-12-10T16:00:00Z")
        self.assertIsNone(linea["fuente"])

    def test_fuente_direccion_sigue_funcionando(self):
        """La fuente original `direccion` sigue aceptada en el registro."""
        e = {
            "v": 1,
            "id": 2,
            "nonce": "abc123def456ghi789jkm",
            "cuenta": "12345678-1234-1234-1234-123456789012",
            "rol": "dueño",
            "recibido": "2026-12-10T16:00:00Z",
            "fuente": "direccion",
            "accion": "decir",
            "texto": "hola",
        }
        linea = L.linea_registro(e, "hecho", "ok", "2026-12-10T16:00:00Z")
        self.assertEqual(linea["fuente"], "direccion")

    def test_canales_espejo_incluye_contactos(self):
        """`CANALES_ESPEJO` tiene la entrada para contactos con la fuente correcta."""
        encontrado = False
        for nombre, partes, fuente in L.CANALES_ESPEJO:
            if nombre == "contactos":
                encontrado = True
                self.assertEqual(fuente, "direccion:contactos")
                self.assertEqual(partes, ("mando", "director", "contactos.jsonl"))
        self.assertTrue(encontrado, "contactos no está en CANALES_ESPEJO")

    def test_fuente_direccion_contactos_no_esta_en_entrada_mac(self):
        """`direccion:contactos` NO está en `FUENTES_ENTRADA_MAC` (solo salida espejo)."""
        self.assertNotIn("direccion:contactos", L.FUENTES_ENTRADA_MAC)

    def test_fuente_direccion_contactos_no_tiene_acciones(self):
        """`direccion:contactos` no tiene entradas en `ACCIONES` (solo salida)."""
        self.assertNotIn("direccion:contactos", L.ACCIONES)

    def test_contactos_y_audiovisual_tienen_fuentes_distintas(self):
        """Contactos y Audiovisual van a fuentes distintas del espejo."""
        ct_lineas = [json.dumps({"id": "ct-1", "t": 1, "texto": "contactos"})]
        av_lineas = [json.dumps({"id": "av-1", "t": 1, "texto": "audiovisual"})]
        ct_r = L.registros_de_canal(ct_lineas, "contactos", "direccion:contactos", [])
        av_r = L.registros_de_canal(av_lineas, "audiovisual", "direccion:audiovisual", [])
        self.assertEqual(ct_r[0]["fuente"], "direccion:contactos")
        self.assertEqual(av_r[0]["fuente"], "direccion:audiovisual")
        self.assertNotEqual(ct_r[0]["fuente"], av_r[0]["fuente"])


if __name__ == "__main__":
    unittest.main()
