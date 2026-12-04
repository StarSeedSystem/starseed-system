#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Pruebas para la sincronización de capas de cuenta (BIB1201C)."""
import unittest
import tempfile
import os
import json
from datetime import datetime
from pathlib import Path
import capas_cuenta as CC


class FakeDriveInventario:
    """Simula Google Drive sin red."""

    def __init__(self, items):
        self.items = items

    def listar_carpeta(self, ruta_padre):
        return self.items

    def buscar_por_ruta(self, ruta):
        for item in self.items:
            if item.get("name") and item.get("name") in ruta:
                return {"name": item.get("name"), "id": "test-id"}
        return None

    def crear_o_actualizar(self, ruta, contenido, mime_type):
        return {"name": Path(ruta).stem, "id": "test-id"}


class FakeA1Inventario:
    """Simula el nodo A1."""

    def __init__(self, drive_items):
        self.drive = FakeDriveInventario(drive_items)
        self.fichas_origen = {}

    def leer_fichas(self):
        return self.fichas_origen

    def subir_a_drive(self, ruta, contenido, mime_type):
        return self.drive.crear_o_actualizar(ruta, contenido, mime_type)


class FakeMaggaboxTest:
    """Simula la Maggabox sin red."""

    def __init__(self, tmp_dir):
        self.base = Path(tmp_dir)
        self.base.mkdir(parents=True, exist_ok=True)

    def leer_archivo(self, ruta_rel):
        ruta = self.base / ruta_rel
        if ruta.exists():
            return ruta.read_text(encoding="utf-8") if ruta.suffix in (".md", ".txt", ".json") else ruta.read_bytes()
        return None

    def escribir_archivo(self, ruta_rel, contenido):
        ruta = self.base / ruta_rel
        ruta.parent.mkdir(parents=True, exist_ok=True)
        if isinstance(contenido, str):
            ruta.write_text(contenido, encoding="utf-8")
        else:
            ruta.write_bytes(contenido)
        return True

    def existe(self, ruta_rel):
        return (self.base / ruta_rel).exists()


class TestCapasCuenta(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.mkdtemp()
        self.registro = Path(self.tmp) / "capas-cuenta.json"
        self.maggabox_tmp = tempfile.mkdtemp()

    def test_inicializar_registro_vacio(self):
        datos = CC.inicializar_registro(self.registro)
        self.assertEqual(datos, [])
        self.assertTrue(self.registro.exists())

    def test_cargar_registro_existente(self):
        datos_mock = [
            {"id": "test", "nombre": "Test", "maggabox_ruta": "/test", "drive_ruta": "/test", "estado": "activa"}
        ]
        self.registro.parent.mkdir(parents=True, exist_ok=True)
        with open(self.registro, "w", encoding="utf-8") as f:
            json.dump(datos_mock, f)

        datos = CC.inicializar_registro(self.registro)
        self.assertEqual(len(datos), 1)
        self.assertEqual(datos[0].id, "test")

    def test_guardar_registro_capas(self):
        capas = [
            CC.CapaCuentaConfig(id="test1", nombre="Test 1", maggabox_ruta="/test1", drive_ruta="/test1"),
            CC.CapaCuentaConfig(id="test2", nombre="Test 2", maggabox_ruta="/test2", drive_ruta="/test2"),
        ]
        ok = CC.guardar_registro_capas(capas, self.registro)
        self.assertTrue(ok)
        self.assertTrue(self.registro.exists())

        with open(self.registro, encoding="utf-8") as f:
            data = json.load(f)
        self.assertEqual(len(data), 2)

    def test_inventario_capas_desde_drive(self):
        drive_items = [
            {"name": "Pláticas y videos", "id": "1"},
            {"name": "Fundación", "id": "2"},
            {"name": "Identidad", "id": "3"},
        ]
        a1 = FakeA1Inventario(drive_items)
        maggabox = type("FakeMaggabox", (), {})()

        capas = CC.inventario_capas_desde_drive(a1, maggabox)

        self.assertEqual(len(capas), 3)
        nombres = [c.nombre for c in capas]
        self.assertIn("Pláticas y videos", nombres)
        self.assertIn("Fundación", nombres)
        self.assertIn("Identidad", nombres)

    def test_inventario_falla_sin_drive(self):
        a1_sin_drive = type("FakeA1SinDrive", (), {})()
        maggabox = type("FakeMaggabox", (), {})()

        capas = CC.inventario_capas_desde_drive(a1_sin_drive, maggabox)
        self.assertEqual(capas, [])

    def test_generar_manifiesto_capa(self):
        a1 = FakeA1Inventario([])
        maggabox = FakeMaggaboxTest(self.maggabox_tmp)
        (Path(self.maggabox_tmp) / "test-capa").mkdir(parents=True, exist_ok=True)
        (Path(self.maggabox_tmp) / "test-capa" / "doc.pdf").write_bytes(b"test content")

        capa = CC.CapaCuentaConfig(
            id="test-capa",
            nombre="Test Capa",
            maggabox_ruta="test-capa",
            drive_ruta="Pláticas y videos/Test Capa",
        )
        ahora = datetime(2026, 12, 1, 12, 0, 0)

        manifiesto = CC.generar_manifiesto_capa(maggabox, a1, capa, ahora)

        self.assertEqual(manifiesto["capa_id"], "test-capa")
        self.assertEqual(manifiesto["version"], 1)
        self.assertIn("entradas", manifiesto)

    def test_pasada_sincroniza_capas_activas(self):
        a1 = FakeA1Inventario([])
        maggabox = FakeMaggaboxTest(self.maggabox_tmp)

        capa_activa = CC.CapaCuentaConfig(
            id="activa",
            nombre="Activa",
            maggabox_ruta=f"test-capa",
            drive_ruta="Pláticas y videos/Activa",
            estado="activa",
        )
        capa_pausada = CC.CapaCuentaConfig(
            id="pausada",
            nombre="Pausada",
            maggabox_ruta=f"test-capa-2",
            drive_ruta="Pláticas y videos/Pausada",
            estado="pausada",
        )

        resultado = CC.pasada(a1, maggabox, [capa_activa, capa_pausada], datetime(2026, 12, 1), self.registro)

        self.assertIn("capas", resultado)
        self.assertTrue(resultado["capas"]["activa"]["ok"])
        self.assertTrue(resultado["capas"]["pausada"]["saltada"])

    def test_cliente_maggabox(self):
        cliente = CC.ClienteMaggabox(self.maggabox_tmp)
        ruta = "test.txt"
        contenido = b"contenido de prueba"

        # Probar escritura y lectura
        self.assertTrue(cliente.escribir_archivo(ruta, contenido))
        self.assertTrue(cliente.existe(ruta))

        leido = cliente.leer_archivo(ruta)
        # El cliente devuelve string para .txt
        self.assertEqual(leido, "contenido de prueba")


if __name__ == "__main__":
    unittest.main()
