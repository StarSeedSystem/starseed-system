#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Pruebas de direccion_a1.py (DAV1201C) — funciones sin red."""
import json
import os
import sys
import tempfile
import unittest
from datetime import datetime
from typing import Any
from unittest import mock

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import direccion_a1 as DA1


AHORA = datetime(2026, 12, 1, 12, 0, 0)


class FakeDriveClient:
    """Cliente Drive falso para pruebas."""

    def __init__(self):
        self.archivos = {}
        self._next_id = 1

    def crear_o_actualizar(self, ruta, contenido, mime_type):
        if ruta not in self.archivos:
            self.archivos[ruta] = {"id": "drive_id_%d" % self._next_id, "path": ruta, "content": contenido, "mimeType": mime_type}
            self._next_id += 1
        else:
            self.archivos[ruta]["content"] = contenido
        return self.archivos[ruta]

    def buscar_por_ruta(self, ruta):
        return self.archivos.get(ruta)

    def subir_archivo(self, archivo_local, carpeta_drive):
        """Simula subida de archivo a Drive."""
        if not os.path.exists(archivo_local):
            return {"ok": False, "error": "archivo no existe"}
        nombre = os.path.basename(archivo_local)
        archivo_id = "drive_id_%d" % self._next_id
        self._next_id += 1
        self.archivos[f"{carpeta_drive}/{nombre}"] = {"id": archivo_id, "path": f"{carpeta_drive}/{nombre}"}
        return {"ok": True, "id": archivo_id, "enlace": f"https://drive.google.com/file/d/{archivo_id}"}


class FakeTelegramClient:
    """Cliente Telegram falso para pruebas."""

    def __init__(self):
        self.mensajes = []

    def enviar_mensaje(self, texto, botones=None):
        self.mensajes.append({"texto": texto, "botones": botones})
        return {"ok": True, "result": "ok"}


class TestPublicarDocumento(unittest.TestCase):
    def test_publicar_documento_sin_cliente_falla(self):
        r = DA1.publicar_documento_drive("Test", "# Content", "Carpeta/Etapa")
        self.assertFalse(r.ok)
        self.assertIn("sin cliente", r.error)

    def test_publicar_documento_con_cliente_real(self):
        cliente = FakeDriveClient()
        r = DA1.publicar_documento_drive("Test", "# Content", "Carpeta/Etapa", cliente)
        self.assertTrue(r.ok)
        self.assertIn("docs.google.com", r.enlace)
        self.assertIn("drive_id_1", r.enlace)

    def test_publicar_documento_en_ruta_correcta(self):
        cliente = FakeDriveClient()
        r = DA1.publicar_documento_drive("Test", "# Content", "Proyecto/00 Ficha y plan", cliente)
        self.assertTrue(r.ok)
        self.assertIn("Pláticas y videos/Producción StarSeed/Proyecto/00 Ficha y plan/Test.md", cliente.archivos)


class TestPublicarPedido(unittest.TestCase):
    def test_publicar_pedido_sin_cliente_falla(self):
        r = DA1.publicar_pedido_drive("Pedido Test", "# Content")
        self.assertFalse(r.ok)

    def test_publicar_pedido_con_cliente_real(self):
        cliente = FakeDriveClient()
        r = DA1.publicar_pedido_drive("Pedido Test", "# Content", cliente)
        self.assertTrue(r.ok)
        self.assertIn("docs.google.com", r.enlace)

    def test_publicar_pedido_en_carpeta_correcta(self):
        cliente = FakeDriveClient()
        r = DA1.publicar_pedido_drive("Pedido Test", "# Content", cliente)
        self.assertTrue(r.ok)
        self.assertIn("Pláticas y videos/Producción StarSeed/0 · Índice y tablero/Pedidos del canal/Pedido Test.md", cliente.archivos)


class TestAvisarTelegram(unittest.TestCase):
    def test_avisar_sin_cliente_falla(self):
        r = DA1.avisar_telegram("html", [["texto", "url"]])
        self.assertFalse(r.ok)
        self.assertIn("sin cliente", r.error)

    def test_avisar_con_cliente_real(self):
        cliente = FakeTelegramClient()
        r = DA1.avisar_telegram("<b>html</b>", [["texto", "url"]], cliente)
        self.assertTrue(r.ok)
        self.assertEqual(len(cliente.mensajes), 1)

    def test_avisar_con_botones(self):
        cliente = FakeTelegramClient()
        botones = [["📄 Ficha #01", "https://docs.google.com"]]
        r = DA1.avisar_telegram("mensaje", botones, cliente)
        self.assertTrue(r.ok)
        self.assertEqual(cliente.mensajes[0]["botones"], botones)


class TestNbConsultar(unittest.TestCase):
    def test_nb_consultar_sin_cliente(self):
        respuesta = DA1.nb_consultar("pregunta")
        self.assertEqual(respuesta, "")

    def test_nb_consultar_con_cliente_real(self):
        class FakeNBClient:
            def consultar(self, pregunta, timeout=300):
                return "Respuesta de NotebookLM para: " + pregunta[:50]

        cliente = FakeNBClient()
        respuesta = DA1.nb_consultar("test", cliente_nb=cliente)
        self.assertIn("Respuesta de NotebookLM", respuesta)


class TestContextoMarcaBreve(unittest.TestCase):
    def test_contexto_marca_breve_combines_textos(self):
        marca = "# Identidad StarSeed\nFilosofía: el diamante en esencia de conciencia."
        publicos = "Públicos: personas, desarrolladores, comunidades."
        r = DA1.contexto_marca_breve(marca, publicos)
        self.assertIn("Identidad StarSeed", r)
        self.assertIn("Públicos", r)

    def test_contexto_marca_breve_recorta(self):
        marca = "x" * 2000
        publicos = "y" * 1000
        r = DA1.contexto_marca_breve(marca, publicos)
        self.assertIn("Identidad StarSeed", r)


class TestSubirArchivo(unittest.TestCase):
    def test_subir_archivo_sin_cliente_falla(self):
        r = DA1.subir_archivo("/tmp/noexiste.png", "carpeta")
        self.assertFalse(r.ok)
        self.assertIn("sin cliente", r.error)

    def test_subir_archivo_no_existe_falla(self):
        cliente = FakeDriveClient()
        r = DA1.subir_archivo("/tmp/noexiste.png", "carpeta", cliente)
        self.assertFalse(r.ok)
        self.assertIn("no existe", r.error)

    def test_subir_archivo_con_cliente_real(self):
        with tempfile.TemporaryDirectory() as d:
            archivo = os.path.join(d, "test.png")
            with open(archivo, "wb") as f:
                f.write(b"fake png content")

            cliente = FakeDriveClient()
            r = DA1.subir_archivo(archivo, "#01/04 Bocetos Blender/escena_01", cliente)
            self.assertTrue(r.ok)
            self.assertIn("drive.google.com", r.enlace)
            self.assertIn("drive_id_1", r.enlace)
            self.assertEqual(r.estado, "subido")

    def test_subir_archivo_cliente_sin_metodo_falla(self):
        with tempfile.TemporaryDirectory() as d:
            archivo = os.path.join(d, "test.png")
            with open(archivo, "wb") as f:
                f.write(b"fake png content")

            class ClienteSinMetodo:
                pass

            cliente = ClienteSinMetodo()
            r = DA1.subir_archivo(archivo, "carpeta", cliente)
            self.assertFalse(r.ok)
            self.assertIn("sin método subir_archivo", r.error)


class TestCLI(unittest.TestCase):
    def test_main_sin_argumentos_muestra_info(self):
        r = DA1.main([])
        self.assertEqual(r, 0)

    def test_main_seco_muestra_prompt(self):
        r = DA1.main(["--seco"])
        self.assertEqual(r, 0)

    def test_cli_subir_archivo_requiere_args(self):
        r = DA1.main(["subir_archivo"])
        self.assertEqual(r, 1)

    def test_cli_subir_archivo_sin_cliente_falla(self):
        r = DA1.main(["subir_archivo", "/tmp/noexiste.png", "carpeta"])
        self.assertEqual(r, 1)


if __name__ == "__main__":
    unittest.main()