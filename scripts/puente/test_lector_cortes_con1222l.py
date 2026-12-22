# -*- coding: utf-8 -*-
"""CON1222L · El lector de páginas lee la web pública y nunca la red de casa. Sin red."""
import io
import os
import sys
import unittest
from email.message import Message
from unittest import mock
from urllib.error import HTTPError

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import lector_cortes as LC


class _Respuesta(io.BytesIO):
    headers = {"content-type": "text/html; charset=utf-8"}


def _resolver(host, _puerto):
    ip = {"publica.example": "93.184.216.34", "casa.example": "192.168.1.1", "seis.example": "::ffff:127.0.0.1"}[host]
    return [(0, 0, 0, "", (ip, 0))]


def _salto(peticion, destino):
    cabeceras = Message()
    cabeceras["Location"] = destino
    raise HTTPError(peticion.full_url, 302, "Found", cabeceras, io.BytesIO(b""))


class Lector(unittest.TestCase):
    def setUp(self):
        real = LC._es_red_rechazada
        p = mock.patch.object(LC, "_es_red_rechazada", lambda h: real(h, _resolver))
        p.start()
        self.addCleanup(p.stop)

    def leer(self, url, obtener=lambda p, timeout: _Respuesta(b"<p>hola</p>")):
        return LC.leer(url, {"obtener_url": obtener, "dormir": lambda s: None, "registros": {}})

    def test_lee_una_pagina_publica(self):
        r = self.leer("https://publica.example/")
        self.assertEqual((r["ok"], r["html"]), (True, b"<p>hola</p>"))

    def test_no_entra_en_la_red_de_casa(self):
        for url in ("http://127.0.0.1/", "http://localhost:9002/", "http://[::1]/", "http://10.0.0.4/", "http://169.254.169.254/",
                    "https://casa.example/", "https://seis.example/"):
            self.assertFalse(self.leer(url, lambda *a, **k: self.fail(f"pidió {url}"))["ok"], url)

    def test_una_redireccion_tampoco_la_lleva_alli(self):
        pedidas = []

        def obtener(p, timeout):
            pedidas.append(p.full_url)
            _salto(p, "http://192.168.1.1/admin")
        self.assertEqual(self.leer("https://publica.example/", obtener)["bloqueado_por"], "red_privada")
        self.assertEqual(pedidas, ["https://publica.example/"])

    def test_sigue_una_redireccion_publica(self):
        def obtener(p, timeout):
            return _Respuesta(b"fin") if p.full_url.endswith("/b") else _salto(p, "/b")
        r = self.leer("https://publica.example/a", obtener)
        self.assertEqual((r["ok"], r["url_final"]), (True, "https://publica.example/b"))


if __name__ == "__main__":
    unittest.main()
