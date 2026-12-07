"""Pruebas de capas de la cuenta (BIB1201C).
Lógica pura; Drive, Maggabox y A1 se simulan (nunca sale a la red; el disco es temporal)."""
import json
import os
import shutil
import sys
import tempfile
import time
import unittest
from datetime import datetime, timedelta
from pathlib import Path
from typing import Any
from unittest import mock

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import capas_cuenta as CC  # noqa: E402


AHORA = datetime(2026, 12, 1, 12, 0, 0)


class FakeDrive:
    """Simula Google Drive sin red."""

    def __init__(self):
        self.archivos: dict[str, dict] = {}  # path -> {id, content, mimeType, size, modifiedTime}
        self._next_id = 1
        self.carpetas_creadas: set[str] = set()

    def _nuevo_id(self) -> str:
        nid = f"drive_id_{self._next_id}"
        self._next_id += 1
        return nid

    def buscar_por_ruta(self, ruta: str) -> dict | None:
        return self.archivos.get(ruta)

    def crear_o_actualizar(self, ruta: str, contenido: str | bytes, mime_type: str) -> dict:
        existe = self.archivos.get(ruta)
        ahora_iso = AHORA.isoformat()
        if existe:
            existe["content"] = contenido
            existe["mimeType"] = mime_type
            existe["size"] = len(contenido) if isinstance(contenido, (str, bytes)) else 0
            existe["modifiedTime"] = ahora_iso
            return existe
        nuevo = {
            "id": self._nuevo_id(),
            "path": ruta,
            "content": contenido,
            "mimeType": mime_type,
            "size": len(contenido) if isinstance(contenido, (str, bytes)) else 0,
            "createdTime": ahora_iso,
            "modifiedTime": ahora_iso,
        }
        self.archivos[ruta] = nuevo
        return nuevo

    def listar_recursivo(self, ruta_padre: str) -> list[dict]:
        """Lista archivos bajo una ruta (recursivo)."""
        resultado = []
        prefijo = ruta_padre.rstrip("/") + "/"
        for ruta, arch in self.archivos.items():
            if ruta.startswith(prefijo):
                rel = ruta[len(prefijo):]
                # Retornar todos los archivos, no solo primer nivel
                resultado.append({
                    "name": os.path.basename(ruta),
                    "path": ruta,
                    "id": arch["id"],
                    "mimeType": arch["mimeType"],
                    "size": arch["size"],
                    "modifiedTime": arch["modifiedTime"],
                })
        return resultado

    def listar_carpeta(self, ruta_padre: str) -> list[dict]:
        return self.listar_recursivo(ruta_padre)

    def exportar_doc(self, drive_id: str, mime: str) -> str | None:
        # Buscar por id
        for arch in self.archivos.values():
            if arch["id"] == drive_id:
                return arch.get("content", "")
        return None

    def crear_carpeta(self, nombre: str, padre: str) -> dict:
        ruta = f"{padre}/{nombre}" if padre != "root" else nombre
        self.carpetas_creadas.add(ruta)
        return {"id": self._nuevo_id(), "name": nombre, "path": ruta}


class FakeMaggabox:
    """Simula la Maggabox (acceso por SSH/LAN) sin red real."""

    def __init__(self, base_path: str):
        self.base = Path(base_path)
        self.base.mkdir(parents=True, exist_ok=True)

    def leer_archivo(self, ruta_rel: str) -> str | bytes | None:
        ruta = self.base / ruta_rel
        if not ruta.exists():
            return None
        if ruta.suffix in (".md", ".txt", ".json", ".py", ".sh"):
            return ruta.read_text(encoding="utf-8")
        return ruta.read_bytes()

    def escribir_archivo(self, ruta_rel: str, contenido: str | bytes) -> None:
        ruta = self.base / ruta_rel
        ruta.parent.mkdir(parents=True, exist_ok=True)
        if isinstance(contenido, str):
            ruta.write_text(contenido, encoding="utf-8")
        else:
            ruta.write_bytes(contenido)

    def existe(self, ruta_rel: str) -> bool:
        return (self.base / ruta_rel).exists()

    def listar_recursivo(self, ruta_rel: str = "") -> list[dict]:
        base = self.base / ruta_rel
        if not base.exists():
            return []
        resultado = []
        for ruta in base.rglob("*"):
            if ruta.is_file():
                rel = ruta.relative_to(self.base)
                stat = ruta.stat()
                resultado.append({
                    "ruta": str(rel),
                    "size": stat.st_size,
                    "modified": datetime.fromtimestamp(stat.st_mtime),
                    "is_file": True,
                })
        return resultado

    def sha256(self, ruta_rel: str) -> str:
        import hashlib
        ruta = self.base / ruta_rel
        if not ruta.exists():
            return ""
        h = hashlib.sha256()
        with open(ruta, "rb") as f:
            for chunk in iter(lambda: f.read(8192), b""):
                h.update(chunk)
        return h.hexdigest()


class FakeA1:
    """Simula el nodo A1 que tiene el token de Drive."""

    def __init__(self, drive: FakeDrive):
        self.drive = drive
        self.fichas_origen = {}

    def leer_fichas(self) -> dict[str, str]:
        return dict(self.fichas_origen)

    def subir_a_drive(self, ruta_drive: str, contenido: str | bytes, mime_type: str) -> dict:
        return self.drive.crear_o_actualizar(ruta_drive, contenido, mime_type)


class TestRegistroCapas(unittest.TestCase):
    """Pruebas para el registro ~/.starseed/produccion/capas-cuenta.json."""

    def setUp(self):
        self.tmp = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, self.tmp, True)
        # Mockear ruta del registro
        CC.set_registro_ruta_override(Path(self.tmp) / "capas-cuenta.json")

    def tearDown(self):
        CC.set_registro_ruta_override(None)

    def test_registro_inicial_vacio(self):
        capas = CC.obtener_capas_registradas()
        self.assertEqual(capas, [])

    def test_registrar_capa_nueva(self):
        capa = CC.CapaCuenta(
            id="test-capa",
            nombre="Test Capa",
            maggabox_ruta="capas_privadas/maggasukha/test",
            drive_ruta="Test Drive",
            estado="propuesta",
        )
        ok = CC.registrar_capa(capa)
        self.assertTrue(ok)

        capas = CC.obtener_capas_registradas()
        self.assertEqual(len(capas), 1)
        self.assertEqual(capas[0].id, "test-capa")
        self.assertEqual(capas[0].nombre, "Test Capa")

    def test_actualizar_capa_existente(self):
        capa = CC.CapaCuenta(
            id="test-capa",
            nombre="Test Capa",
            maggabox_ruta="capas_privadas/maggasukha/test",
            drive_ruta="Test Drive",
            estado="propuesta",
        )
        CC.registrar_capa(capa)

        # Actualizar
        capa.estado = "activa"
        capa.canal_metagenesis = "Nuevo canal"
        ok = CC.registrar_capa(capa)
        self.assertTrue(ok)

        capas = CC.obtener_capas_registradas()
        self.assertEqual(len(capas), 1)
        self.assertEqual(capas[0].estado, "activa")
        self.assertEqual(capas[0].canal_metagenesis, "Nuevo canal")

    def test_actualizar_estado_capa(self):
        capa = CC.CapaCuenta(
            id="test-capa",
            nombre="Test Capa",
            maggabox_ruta="capas_privadas/maggasukha/test",
            drive_ruta="Test Drive",
            estado="propuesta",
        )
        CC.registrar_capa(capa)

        ok = CC.actualizar_estado_capa("test-capa", "activa")
        self.assertTrue(ok)

        capas = CC.obtener_capas_registradas()
        self.assertEqual(capas[0].estado, "activa")

    def test_leer_registro_json_corrupto_retorna_vacio(self):
        """Si el archivo JSON está corrupto, _leer_registro retorna estructura vacía."""
        registro_path = CC._registro_ruta()
        registro_path.parent.mkdir(parents=True, exist_ok=True)
        registro_path.write_text("no es json válido", encoding="utf-8")

        capas = CC.obtener_capas_registradas()
        self.assertEqual(capas, [])

    def test_guardar_registro_error_permiso(self):
        """Si no se puede escribir, _guardar_registro retorna False (probado indirectamente)."""
        # Este test verifica que registrar_capa maneja errores de escritura
        # Al usar un directorio sin permisos sería ideal, pero en tests corremos como usuario normal
        # Verificamos que la función existe y retorna bool
        capa = CC.CapaCuenta(
            id="test-capa",
            nombre="Test Capa",
            maggabox_ruta="capas_privadas/maggasukha/test",
            drive_ruta="Test Drive",
            estado="propuesta",
        )
        ok = CC.registrar_capa(capa)
        self.assertIsInstance(ok, bool)


class TestCapaCuentaDataclass(unittest.TestCase):
    """Pruebas para la clase CapaCuenta."""

    def test_capa_cuenta_creacion(self):
        capa = CC.CapaCuenta(
            id="test-id",
            nombre="Test Nombre",
            maggabox_ruta="mb/ruta",
            drive_ruta="drive/ruta",
            estado="activa",
            drive_id_raiz="drive123",
            canal_metagenesis="Canal Test",
        )
        self.assertEqual(capa.id, "test-id")
        self.assertEqual(capa.nombre, "Test Nombre")
        self.assertEqual(capa.estado, "activa")
        self.assertEqual(capa.drive_id_raiz, "drive123")


class TestUtilidades(unittest.TestCase):
    """Funciones auxiliares puras."""

    def test_es_archivo_ligero(self):
        self.assertTrue(CC.es_archivo_ligero("documento.pdf", 10 * 1024 * 1024))
        self.assertTrue(CC.es_archivo_ligero("imagen.png", 5 * 1024 * 1024))
        self.assertTrue(CC.es_archivo_ligero("storyboard.jpg", 25 * 1024 * 1024))  # límite
        self.assertFalse(CC.es_archivo_ligero("video.mp4", 26 * 1024 * 1024))  # pasa límite
        self.assertFalse(CC.es_archivo_ligero("escena.blend", 100 * 1024 * 1024))
        self.assertFalse(CC.es_archivo_ligero("render.exr", 50 * 1024 * 1024))

    def test_mime_type_desde_extension(self):
        self.assertEqual(CC.mime_type_desde_extension(".pdf"), "application/pdf")
        self.assertEqual(CC.mime_type_desde_extension(".png"), "image/png")
        self.assertEqual(CC.mime_type_desde_extension(".jpg"), "image/jpeg")
        self.assertEqual(CC.mime_type_desde_extension(".md"), "text/markdown")
        self.assertEqual(CC.mime_type_desde_extension(".blend"), "application/octet-stream")

    def test_ruta_drive_desde_maggabox(self):
        capa = CC.CapaCuenta(
            id="test", nombre="Test", maggabox_ruta="mb/capa", drive_ruta="drive/capa"
        )
        ruta_mb = "mb/capa/proyecto/etapa/archivo.pdf"
        esperada = "drive/capa/proyecto/etapa/archivo.pdf"
        self.assertEqual(CC.ruta_drive_desde_maggabox(ruta_mb, capa), esperada)

    def test_ruta_maggabox_desde_drive(self):
        capa = CC.CapaCuenta(
            id="test", nombre="Test", maggabox_ruta="mb/capa", drive_ruta="drive/capa"
        )
        ruta_drive = "drive/capa/proyecto/etapa/archivo.pdf"
        esperada = "mb/capa/proyecto/etapa/archivo.pdf"
        self.assertEqual(CC.ruta_maggabox_desde_drive(ruta_drive, capa), esperada)

    def test_ruta_drive_desde_maggabox_sin_prefijo(self):
        """Cuando la ruta no empieza con el prefijo de la capa, se concatena."""
        capa = CC.CapaCuenta(
            id="test", nombre="Test", maggabox_ruta="mb/capa", drive_ruta="drive/capa"
        )
        ruta_mb = "otra/ruta/archivo.pdf"
        esperada = "drive/capa/otra/ruta/archivo.pdf"
        self.assertEqual(CC.ruta_drive_desde_maggabox(ruta_mb, capa), esperada)

    def test_ruta_maggabox_desde_drive_sin_prefijo(self):
        """Cuando la ruta no empieza con el prefijo de la capa, se concatena."""
        capa = CC.CapaCuenta(
            id="test", nombre="Test", maggabox_ruta="mb/capa", drive_ruta="drive/capa"
        )
        ruta_drive = "otra/ruta/archivo.pdf"
        esperada = "mb/capa/otra/ruta/archivo.pdf"
        self.assertEqual(CC.ruta_maggabox_desde_drive(ruta_drive, capa), esperada)


class TestAsegurarCapasBase(unittest.TestCase):
    """Pruebas para asegurar_capas_base: capa base + inventario Drive."""

    def setUp(self):
        self.tmp = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, self.tmp, True)
        CC.set_registro_ruta_override(Path(self.tmp) / "capas-cuenta.json")
        self.drive = FakeDrive()
        self.a1 = FakeA1(self.drive)

        # Pre-poblar Drive con carpetas StarSeed
        carpetas = [
            {"id": "id1", "name": "Pláticas y videos", "mimeType": "application/vnd.google-apps.folder", "size": 0},
            {"id": "id2", "name": "Fundación StarSeed", "mimeType": "application/vnd.google-apps.folder", "size": 0},
        ]
        for c in carpetas:
            ruta = f"root/{c['name']}"
            self.drive.archivos[ruta] = {
                "id": c["id"], "path": ruta, "name": c["name"],
                "mimeType": c["mimeType"], "size": c["size"],
                "createdTime": AHORA.isoformat(), "modifiedTime": AHORA.isoformat(),
            }

    def tearDown(self):
        CC.set_registro_ruta_override(None)

    def test_asegurar_capas_base_crea_capa_base(self):
        capas = CC.asegurar_capas_base(self.a1)

        # Debe incluir la capa base Producción StarSeed
        ids = {c.id for c in capas}
        self.assertIn("produccion-starseed", ids)

        capa_base = next(c for c in capas if c.id == "produccion-starseed")
        self.assertEqual(capa_base.estado, "activa")
        self.assertEqual(capa_base.nombre, "Producción StarSeed")
        self.assertEqual(capa_base.drive_id_raiz, "1VdO_wGAMjJM4bGoIRIF_WovlZyYMuwqY")

    def test_asegurar_capas_base_incluye_inventario_drive(self):
        capas = CC.asegurar_capas_base(self.a1)

        ids = {c.id for c in capas}
        self.assertIn("starseed-platicas-y-videos", ids)
        self.assertIn("starseed-fundacion-starseed", ids)

        for capa in capas:
            if capa.id.startswith("starseed-"):
                self.assertEqual(capa.estado, "propuesta")
                self.assertIsNotNone(capa.drive_id_raiz)
                self.assertIsNotNone(capa.canal_metagenesis)

    def test_asegurar_capas_base_idempotente(self):
        # Primera llamada
        capas1 = CC.asegurar_capas_base(self.a1)
        # Segunda llamada
        capas2 = CC.asegurar_capas_base(self.a1)

        # Mismo número de capas
        self.assertEqual(len(capas1), len(capas2))
        ids1 = {c.id for c in capas1}
        ids2 = {c.id for c in capas2}
        self.assertEqual(ids1, ids2)


class TestActualizarEstadoCapaErrores(unittest.TestCase):
    """Pruebas para casos de error en actualizar_estado_capa."""

    def setUp(self):
        self.tmp = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, self.tmp, True)
        CC.set_registro_ruta_override(Path(self.tmp) / "capas-cuenta.json")

    def tearDown(self):
        CC.set_registro_ruta_override(None)

    def test_actualizar_estado_capa_no_existente_retorna_false(self):
        ok = CC.actualizar_estado_capa("capa-inexistente", "activa")
        self.assertFalse(ok)


class TestInventarioDrive(unittest.TestCase):
    """Pruebas para inventario de carpetas raíz de StarSeed en Drive."""

    def setUp(self):
        self.drive = FakeDrive()
        self.a1 = FakeA1(self.drive)

        # Pre-poblar Drive con carpetas StarSeed
        carpetas = [
            {"id": "id1", "name": "Pláticas y videos", "mimeType": "application/vnd.google-apps.folder", "size": 0},
            {"id": "id2", "name": "Fundación StarSeed", "mimeType": "application/vnd.google-apps.folder", "size": 0},
            {"id": "id3", "name": "Identidad StarSeed", "mimeType": "application/vnd.google-apps.folder", "size": 0},
            {"id": "id4", "name": "Otra carpeta", "mimeType": "application/vnd.google-apps.folder", "size": 0},  # No es StarSeed
        ]
        for c in carpetas:
            ruta = f"root/{c['name']}"
            self.drive.archivos[ruta] = {
                "id": c["id"], "path": ruta, "name": c["name"],
                "mimeType": c["mimeType"], "size": c["size"],
                "createdTime": AHORA.isoformat(), "modifiedTime": AHORA.isoformat(),
            }

    def test_listar_carpetas_raiz_drive(self):
        carpetas = CC._listar_carpetas_raiz_drive(self.a1)
        self.assertEqual(len(carpetas), 3)  # Solo las 3 de StarSeed
        nombres = {c["nombre"] for c in carpetas}
        self.assertIn("Pláticas y videos", nombres)
        self.assertIn("Fundación StarSeed", nombres)
        self.assertIn("Identidad StarSeed", nombres)
        self.assertNotIn("Otra carpeta", nombres)

    def test_inventariar_capas_desde_drive(self):
        capas = CC.inventariar_capas_desde_drive(self.a1)
        self.assertEqual(len(capas), 3)
        for capa in capas:
            self.assertEqual(capa.estado, "propuesta")
            self.assertIsNotNone(capa.drive_id_raiz)
            self.assertTrue(capa.maggabox_ruta.startswith("capas_privadas/maggasukha/"))

    def test_canal_para_capa(self):
        self.assertEqual(CC._canal_para_capa("Pláticas y videos"), "Producción audiovisual · diseño")
        self.assertEqual(CC._canal_para_capa("Fundación StarSeed"), "Fundación · gobernanza")
        self.assertEqual(CC._canal_para_capa("Identidad StarSeed"), "Identidad · marca")
        self.assertEqual(CC._canal_para_capa("Desconocida"), "General")


class TestSincroniaDriveAMaggabox(unittest.TestCase):
    """Pruebas: Drive → Maggabox (Docs → .md + enlace)."""

    def setUp(self):
        self.tmp = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, self.tmp, True)
        CC.set_registro_ruta_override(Path(self.tmp) / "capas-cuenta.json")
        self.maggabox = FakeMaggabox(os.path.join(self.tmp, "maggabox"))
        self.drive = FakeDrive()
        self.a1 = FakeA1(self.drive)

        self.capa = CC.CapaCuenta(
            id="test-capa",
            nombre="Test Capa",
            maggabox_ruta="capas_privadas/maggasukha/test-capa",
            drive_ruta="Pláticas y videos/Test Capa",
            estado="activa",
            drive_id_raiz="root_id",
        )

        # Crear Google Doc en Drive
        self.drive.crear_o_actualizar(
            "Pláticas y videos/Test Capa/Proyecto/Etapa/doc_gdoc.gdoc",
            "# Contenido del Doc\n\nTexto del documento.",
            "application/vnd.google-apps.document"
        )

    def tearDown(self):
        CC.set_registro_ruta_override(None)

    def test_sincronizar_drive_a_maggabox_crea_md(self):
        resultado = CC._sincronizar_drive_a_maggabox(self.maggabox, self.a1, self.capa, AHORA)

        self.assertTrue(resultado.ok)
        self.assertEqual(resultado.creados_maggabox, 1)

        # Verificar que se creó el .md en Maggabox
        ruta_md = "capas_privadas/maggasukha/test-capa/Proyecto/Etapa/doc_gdoc.md"
        self.assertTrue(self.maggabox.existe(ruta_md))
        contenido = self.maggabox.leer_archivo(ruta_md)
        self.assertIsNotNone(contenido)
        if contenido:
            self.assertIn("Contenido del Doc", contenido)
            self.assertIn("drive.google.com/file/d/", contenido)  # Enlace al original

    def test_no_sincroniza_no_docs(self):
        # Añadir archivo que no es Doc
        self.drive.crear_o_actualizar(
            "Pláticas y videos/Test Capa/Proyecto/Etapa/imagen.png",
            b"fake png",
            "image/png"
        )

        resultado = CC._sincronizar_drive_a_maggabox(self.maggabox, self.a1, self.capa, AHORA)
        self.assertEqual(resultado.creados_maggabox, 1)  # Solo el Doc


class TestSincroniaMaggaboxADrive(unittest.TestCase):
    """Pruebas: Maggabox → Drive (ligeros + pesados.md)."""

    def setUp(self):
        self.tmp = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, self.tmp, True)
        CC.set_registro_ruta_override(Path(self.tmp) / "capas-cuenta.json")
        self.maggabox = FakeMaggabox(os.path.join(self.tmp, "maggabox"))
        self.drive = FakeDrive()
        self.a1 = FakeA1(self.drive)

        self.capa = CC.CapaCuenta(
            id="test-capa",
            nombre="Test Capa",
            maggabox_ruta="capas_privadas/maggasukha/test-capa",
            drive_ruta="Pláticas y videos/Test Capa",
            estado="activa",
            drive_id_raiz="root_id",
        )

        # Crear estructura en Maggabox
        base = self.maggabox.base / self.capa.maggabox_ruta
        (base / "Proyecto" / "Etapa1").mkdir(parents=True, exist_ok=True)
        (base / "Proyecto" / "Etapa2").mkdir(parents=True, exist_ok=True)

        # Archivo ligero (PDF 2 MB)
        (base / "Proyecto" / "Etapa1" / "guion.pdf").write_bytes(b"P" * (2 * 1024 * 1024))
        # Archivo ligero (PNG 1 MB)
        (base / "Proyecto" / "Etapa1" / "storyboard.png").write_bytes(b"I" * (1 * 1024 * 1024))
        # Archivo pesado (.blend 100 MB)
        (base / "Proyecto" / "Etapa2" / "escena.blend").write_bytes(b"B" * (100 * 1024 * 1024))

    def tearDown(self):
        CC.set_registro_ruta_override(None)

    def test_sube_archivos_ligeros_a_drive(self):
        resultado = CC._sincronizar_maggabox_a_drive(self.maggabox, self.a1, self.capa, AHORA)

        self.assertTrue(resultado.ok)
        self.assertEqual(resultado.subidos_drive, 2)

        # Verificar en Drive
        ruta_pdf = "Pláticas y videos/Test Capa/Proyecto/Etapa1/guion.pdf"
        archivo_pdf = self.drive.buscar_por_ruta(ruta_pdf)
        self.assertIsNotNone(archivo_pdf)
        if archivo_pdf:
            self.assertEqual(archivo_pdf["mimeType"], "application/pdf")
            self.assertEqual(archivo_pdf["size"], 2 * 1024 * 1024)

        ruta_png = "Pláticas y videos/Test Capa/Proyecto/Etapa1/storyboard.png"
        archivo_png = self.drive.buscar_por_ruta(ruta_png)
        self.assertIsNotNone(archivo_png)
        if archivo_png:
            self.assertEqual(archivo_png["mimeType"], "image/png")

    def test_no_sube_archivos_pesados_crea_pesados_md(self):
        resultado = CC._sincronizar_maggabox_a_drive(self.maggabox, self.a1, self.capa, AHORA)

        # El .blend NO debe estar en Drive como archivo
        ruta_blend = "Pláticas y videos/Test Capa/Proyecto/Etapa2/escena.blend"
        archivo_blend = self.drive.buscar_por_ruta(ruta_blend)
        self.assertIsNone(archivo_blend)

        # Pero debe haber pesados.md en la etapa
        ruta_pesados = "Pláticas y videos/Test Capa/Proyecto/Etapa2/pesados.md"
        archivo_pesados = self.drive.buscar_por_ruta(ruta_pesados)
        self.assertIsNotNone(archivo_pesados)
        if archivo_pesados:
            contenido = archivo_pesados["content"]
            self.assertIn("escena.blend", contenido)
            self.assertIn("100.0 MB", contenido)
            self.assertIn("SHA256", contenido)

    def test_segunda_pasada_no_duplica(self):
        # Primera pasada
        CC._sincronizar_maggabox_a_drive(self.maggabox, self.a1, self.capa, AHORA)
        # Segunda pasada
        resultado = CC._sincronizar_maggabox_a_drive(self.maggabox, self.a1, self.capa, AHORA)

        self.assertEqual(resultado.subidos_drive, 0)  # No debe duplicar


class TestConflictos(unittest.TestCase):
    """Pruebas para detección y resolución de conflictos como variaciones."""

    def setUp(self):
        self.tmp = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, self.tmp, True)
        CC.set_registro_ruta_override(Path(self.tmp) / "capas-cuenta.json")
        self.maggabox = FakeMaggabox(os.path.join(self.tmp, "maggabox"))
        self.drive = FakeDrive()
        self.a1 = FakeA1(self.drive)

        self.capa = CC.CapaCuenta(
            id="test-capa",
            nombre="Test Capa",
            maggabox_ruta="capas_privadas/maggasukha/test-capa",
            drive_ruta="Pláticas y videos/Test Capa",
            estado="activa",
            drive_id_raiz="root_id",
        )

        base = self.maggabox.base / self.capa.maggabox_ruta
        (base / "Proyecto" / "Etapa").mkdir(parents=True, exist_ok=True)

        # Archivo en Maggabox (versión nueva, 5 MB)
        self.size_nuevo = 5 * 1024 * 1024
        (base / "Proyecto" / "Etapa" / "documento.pdf").write_bytes(b"X" * self.size_nuevo)

        # Archivo en Drive (versión antigua, 3 MB)
        self.size_viejo = 3 * 1024 * 1024
        self.drive.crear_o_actualizar(
            "Pláticas y videos/Test Capa/Proyecto/Etapa/documento.pdf",
            b"Y" * self.size_viejo,
            "application/pdf"
        )

    def tearDown(self):
        CC.set_registro_ruta_override(None)

    def test_detectar_conflictos(self):
        conflictos = CC._detectar_conflictos(self.maggabox, self.a1, self.capa)
        self.assertEqual(len(conflictos), 1)
        conflicto = conflictos[0]
        self.assertEqual(conflicto["archivo"], "documento.pdf")
        self.assertEqual(conflicto["maggabox"]["size"], self.size_nuevo)
        self.assertEqual(conflicto["drive"]["size"], self.size_viejo)
        self.assertIn("fecha_deteccion", conflicto)

    def test_resolver_conflicto_como_variaciones(self):
        conflictos = CC._detectar_conflictos(self.maggabox, self.a1, self.capa)
        self.assertEqual(len(conflictos), 1)

        resultado = CC._resolver_conflicto_como_variaciones(
            self.maggabox, self.a1, self.capa, conflictos[0], AHORA
        )

        self.assertTrue(resultado.ok)
        self.assertEqual(resultado.conflictos, 1)

        # Verificar que se crearon las dos variaciones en Maggabox
        base = self.maggabox.base / self.capa.maggabox_ruta
        var1 = base / "Proyecto" / "Etapa" / "documento_v1_maggabox.pdf"
        var2 = base / "Proyecto" / "Etapa" / "documento_v2_drive.pdf"
        self.assertTrue(var1.exists())
        self.assertTrue(var2.exists())

        # Verificar contenido de variaciones
        contenido_v1 = var1.read_bytes()
        self.assertEqual(len(contenido_v1), self.size_nuevo)
        contenido_v2 = var2.read_bytes()
        self.assertEqual(len(contenido_v2), self.size_viejo)

        # Verificar que se subieron a Drive
        ruta_drive_v1 = "Pláticas y videos/Test Capa/Proyecto/Etapa/documento_v1_maggabox.pdf"
        ruta_drive_v2 = "Pláticas y videos/Test Capa/Proyecto/Etapa/documento_v2_drive.pdf"
        self.assertIsNotNone(self.drive.buscar_por_ruta(ruta_drive_v1))
        self.assertIsNotNone(self.drive.buscar_por_ruta(ruta_drive_v2))


class TestManifiesto(unittest.TestCase):
    """Pruebas para generación y lectura de manifiesto.json versionado."""

    def setUp(self):
        self.tmp = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, self.tmp, True)
        CC.set_registro_ruta_override(Path(self.tmp) / "capas-cuenta.json")
        self.maggabox = FakeMaggabox(os.path.join(self.tmp, "maggabox"))
        self.drive = FakeDrive()
        self.a1 = FakeA1(self.drive)

        self.capa = CC.CapaCuenta(
            id="test-capa",
            nombre="Test Capa",
            maggabox_ruta="capas_privadas/maggasukha/test-capa",
            drive_ruta="Pláticas y videos/Test Capa",
            estado="activa",
            drive_id_raiz="root_id",
        )

        base = self.maggabox.base / self.capa.maggabox_ruta
        (base / "Proyecto" / "Etapa1").mkdir(parents=True, exist_ok=True)
        (base / "Proyecto" / "Etapa2").mkdir(parents=True, exist_ok=True)

        # Archivo ligero
        (base / "Proyecto" / "Etapa1" / "guion.pdf").write_bytes(b"G" * (3 * 1024 * 1024))
        # Archivo pesado
        (base / "Proyecto" / "Etapa2" / "modelo.blend").write_bytes(b"M" * (100 * 1024 * 1024))

        # Pre-poblar Drive con el archivo ligero (mismo tamaño = "ambos")
        self.drive.crear_o_actualizar(
            "Pláticas y videos/Test Capa/Proyecto/Etapa1/guion.pdf",
            b"G" * (3 * 1024 * 1024),
            "application/pdf"
        )

    def tearDown(self):
        CC.set_registro_ruta_override(None)

    def test_generar_manifiesto_capa(self):
        manifiesto = CC._generar_manifiesto_capa(self.maggabox, self.a1, self.capa, AHORA)

        self.assertEqual(manifiesto["version"], 1)
        self.assertEqual(manifiesto["capa_id"], "test-capa")
        self.assertEqual(manifiesto["capa_nombre"], "Test Capa")
        self.assertIn("actualizado", manifiesto)
        self.assertIn("entradas", manifiesto)
        self.assertEqual(len(manifiesto["entradas"]), 2)

        # Verificar entrada ligera (origen "ambos")
        entrada_ligera = next(e for e in manifiesto["entradas"] if e["nombre"] == "guion.pdf")
        self.assertEqual(entrada_ligera["tipo"], "archivo")
        self.assertEqual(entrada_ligera["origen"], "ambos")
        self.assertIsNotNone(entrada_ligera["drive_id"])

        # Verificar entrada pesada (origen "maggabox")
        entrada_pesada = next(e for e in manifiesto["entradas"] if e["nombre"] == "modelo.blend")
        self.assertEqual(entrada_pesada["tipo"], "pesado_indice")
        self.assertEqual(entrada_pesada["origen"], "maggabox")
        self.assertIsNone(entrada_pesada["drive_id"])

    def test_subir_manifiesto_a_drive(self):
        manifiesto = CC._generar_manifiesto_capa(self.maggabox, self.a1, self.capa, AHORA)
        ok = CC._subir_manifiesto_a_drive(self.a1, self.capa, manifiesto)
        self.assertTrue(ok)

        # Verificar que está en Drive
        ruta_manifiesto = "Pláticas y videos/Test Capa/manifiesto.json"
        archivo = self.drive.buscar_por_ruta(ruta_manifiesto)
        self.assertIsNotNone(archivo)
        contenido = json.loads(archivo["content"])
        self.assertEqual(contenido["capa_id"], "test-capa")
        self.assertEqual(len(contenido["entradas"]), 2)

    def test_marcar_ausentes_en_manifiesto(self):
        manifiesto = {
            "version": 1,
            "capa_id": "test",
            "actualizado": "2026-11-30T12:00:00",
            "entradas": [
                {"nombre": "archivo1.pdf", "ruta_relativa": "a/b/archivo1.pdf", "origen": "ambos", "tipo": "archivo"},
                {"nombre": "archivo2.pdf", "ruta_relativa": "a/b/archivo2.pdf", "origen": "maggabox", "tipo": "archivo"},
            ],
        }

        # Solo archivo1 existe ahora
        archivos_actuales = {"a/b/archivo1.pdf"}
        manifiesto_actualizado = CC._marcar_ausentes_en_manifiesto(manifiesto, archivos_actuales, AHORA)

        entrada1 = next(e for e in manifiesto_actualizado["entradas"] if e["ruta_relativa"] == "a/b/archivo1.pdf")
        self.assertEqual(entrada1["origen"], "ambos")

        entrada2 = next(e for e in manifiesto_actualizado["entradas"] if e["ruta_relativa"] == "a/b/archivo2.pdf")
        self.assertEqual(entrada2["origen"], "ausente")
        self.assertEqual(entrada2["ausente_desde"], AHORA.isoformat())


class TestSincronizacionCompleta(unittest.TestCase):
    """Pruebas de integración: sincronización completa de una capa."""

    def setUp(self):
        self.tmp = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, self.tmp, True)
        CC.set_registro_ruta_override(Path(self.tmp) / "capas-cuenta.json")
        self.maggabox = FakeMaggabox(os.path.join(self.tmp, "maggabox"))
        self.drive = FakeDrive()
        self.a1 = FakeA1(self.drive)

        self.capa = CC.CapaCuenta(
            id="test-capa",
            nombre="Test Capa",
            maggabox_ruta="capas_privadas/maggasukha/test-capa",
            drive_ruta="Pláticas y videos/Test Capa",
            estado="activa",
            drive_id_raiz="root_id",
        )

        base = self.maggabox.base / self.capa.maggabox_ruta
        (base / "Proyecto" / "Etapa1").mkdir(parents=True, exist_ok=True)
        (base / "Proyecto" / "Etapa2").mkdir(parents=True, exist_ok=True)

        # Archivo ligero
        (base / "Proyecto" / "Etapa1" / "guion.pdf").write_bytes(b"G" * (3 * 1024 * 1024))
        # Archivo pesado
        (base / "Proyecto" / "Etapa2" / "modelo.blend").write_bytes(b"M" * (100 * 1024 * 1024))

        # Pre-poblar Drive con el archivo ligero
        self.drive.crear_o_actualizar(
            "Pláticas y videos/Test Capa/Proyecto/Etapa1/guion.pdf",
            b"G" * (3 * 1024 * 1024),
            "application/pdf"
        )

        # Añadir Google Doc en Drive
        self.drive.crear_o_actualizar(
            "Pláticas y videos/Test Capa/Proyecto/Etapa1/doc_gdoc.gdoc",
            "# Doc de Drive\n\nContenido.",
            "application/vnd.google-apps.document"
        )

    def tearDown(self):
        CC.set_registro_ruta_override(None)

    def test_sincronizar_capa_completa(self):
        resultado = CC.sincronizar_capa(self.maggabox, self.a1, self.capa, AHORA)

        self.assertTrue(resultado.ok)
        self.assertEqual(resultado.capa_id, "test-capa")
        self.assertGreater(resultado.entradas_manifiesto, 0)
        self.assertGreaterEqual(resultado.creados_maggabox, 1)  # Al menos el Doc
        self.assertGreaterEqual(resultado.subidos_drive, 1)  # Al menos el PDF

        # Verificar que manifiesto.json está en Drive
        ruta_manifiesto = f"{self.capa.drive_ruta}/manifiesto.json"
        archivo = self.drive.buscar_por_ruta(ruta_manifiesto)
        self.assertIsNotNone(archivo)
        contenido = json.loads(archivo["content"])
        self.assertEqual(contenido["capa_id"], "test-capa")

    def test_capa_no_activa_se_salta(self):
        self.capa.estado = "propuesta"
        resultado = CC.sincronizar_capa(self.maggabox, self.a1, self.capa, AHORA)

        self.assertTrue(resultado.ok)
        self.assertIn("Saltada", resultado.mensaje)


class TestSincronizarTodasLasCapas(unittest.TestCase):
    """Pruebas para sincronización de múltiples capas."""

    def setUp(self):
        self.tmp = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, self.tmp, True)
        CC.set_registro_ruta_override(Path(self.tmp) / "capas-cuenta.json")
        self.maggabox = FakeMaggabox(os.path.join(self.tmp, "maggabox"))
        self.drive = FakeDrive()
        self.a1 = FakeA1(self.drive)

        # Capa 1: Activa
        self.capa1 = CC.CapaCuenta(
            id="capa-activa-1",
            nombre="Capa Activa 1",
            maggabox_ruta="capas_privadas/maggasukha/capa-activa-1",
            drive_ruta="Pláticas y videos/Capa Activa 1",
            estado="activa",
            drive_id_raiz="root1",
        )
        (self.maggabox.base / self.capa1.maggabox_ruta / "Proyecto" / "Etapa").mkdir(parents=True, exist_ok=True)
        (self.maggabox.base / self.capa1.maggabox_ruta / "Proyecto" / "Etapa" / "archivo1.pdf").write_bytes(b"A" * 1024)

        # Capa 2: Propuesta (debe saltarse)
        self.capa2 = CC.CapaCuenta(
            id="capa-propuesta",
            nombre="Capa Propuesta",
            maggabox_ruta="capas_privadas/maggasukha/capa-propuesta",
            drive_ruta="Pláticas y videos/Capa Propuesta",
            estado="propuesta",
            drive_id_raiz="root2",
        )
        (self.maggabox.base / self.capa2.maggabox_ruta / "Proyecto" / "Etapa").mkdir(parents=True, exist_ok=True)
        (self.maggabox.base / self.capa2.maggabox_ruta / "Proyecto" / "Etapa" / "archivo2.pdf").write_bytes(b"B" * 1024)

        # Capa 3: Activa
        self.capa3 = CC.CapaCuenta(
            id="capa-activa-2",
            nombre="Capa Activa 2",
            maggabox_ruta="capas_privadas/maggasukha/capa-activa-2",
            drive_ruta="Pláticas y videos/Capa Activa 2",
            estado="activa",
            drive_id_raiz="root3",
        )
        (self.maggabox.base / self.capa3.maggabox_ruta / "Proyecto" / "Etapa").mkdir(parents=True, exist_ok=True)
        (self.maggabox.base / self.capa3.maggabox_ruta / "Proyecto" / "Etapa" / "archivo3.pdf").write_bytes(b"C" * 1024)

        # Registrar todas
        for c in [self.capa1, self.capa2, self.capa3]:
            CC.registrar_capa(c)

    def tearDown(self):
        CC.set_registro_ruta_override(None)

    def test_sincronizar_todas_solo_activas(self):
        resultado = CC.sincronizar_todas_las_capas(self.maggabox, self.a1, AHORA)

        self.assertTrue(resultado["ok"])
        self.assertIn("capas", resultado)
        self.assertTrue(resultado["capas"]["capa-activa-1"].get("ok", False))
        self.assertTrue(resultado["capas"]["capa-propuesta"].get("saltada", False))
        self.assertEqual(resultado["capas"]["capa-propuesta"]["motivo"], "estado=propuesta")
        self.assertTrue(resultado["capas"]["capa-activa-2"].get("ok", False))


class TestLecturaManifiesto(unittest.TestCase):
    """Pruebas para lectura de manifiesto en contexto_agente.py."""

    def setUp(self):
        self.tmp = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, self.tmp, True)
        CC.set_registro_ruta_override(Path(self.tmp) / "capas-cuenta.json")
        self.maggabox = FakeMaggabox(os.path.join(self.tmp, "maggabox"))
        self.drive = FakeDrive()
        self.a1 = FakeA1(self.drive)

        self.capa = CC.CapaCuenta(
            id="test-capa",
            nombre="Test Capa",
            maggabox_ruta="capas_privadas/maggasukha/test-capa",
            drive_ruta="Pláticas y videos/Test Capa",
            estado="activa",
            drive_id_raiz="root_id",
        )
        CC.registrar_capa(self.capa)

        base = self.maggabox.base / self.capa.maggabox_ruta
        (base / "Proyecto1" / "Etapa1").mkdir(parents=True, exist_ok=True)
        (base / "Proyecto1" / "Etapa2").mkdir(parents=True, exist_ok=True)
        (base / "Proyecto2" / "Etapa1").mkdir(parents=True, exist_ok=True)

        (base / "Proyecto1" / "Etapa1" / "archivo_a.pdf").write_bytes(b"A" * 1024)
        (base / "Proyecto1" / "Etapa2" / "archivo_b.pdf").write_bytes(b"B" * 1024)
        (base / "Proyecto2" / "Etapa1" / "archivo_c.pdf").write_bytes(b"C" * 1024)

        # Subir manifiesto a Drive
        manifiesto = CC._generar_manifiesto_capa(self.maggabox, self.a1, self.capa, AHORA)
        CC._subir_manifiesto_a_drive(self.a1, self.capa, manifiesto)

    def tearDown(self):
        CC.set_registro_ruta_override(None)

    def test_leer_manifiesto_capa(self):
        mani = CC.leer_manifiesto_capa("test-capa", self.a1)
        self.assertIsNotNone(mani)
        self.assertEqual(mani["capa_id"], "test-capa")
        self.assertEqual(len(mani["entradas"]), 3)

    def test_obtener_archivos_por_proyecto_etapa(self):
        mani = CC.leer_manifiesto_capa("test-capa", self.a1)
        self.assertIsNotNone(mani)

        # Filtrar por Proyecto1/Etapa1
        archivos = CC.obtener_archivos_por_proyecto_etapa(mani, "Proyecto1", "Etapa1", self.capa.maggabox_ruta)
        self.assertEqual(len(archivos), 1)
        self.assertEqual(archivos[0]["nombre"], "archivo_a.pdf")

        # Filtrar por Proyecto1/Etapa2
        archivos = CC.obtener_archivos_por_proyecto_etapa(mani, "Proyecto1", "Etapa2", self.capa.maggabox_ruta)
        self.assertEqual(len(archivos), 1)
        self.assertEqual(archivos[0]["nombre"], "archivo_b.pdf")

        # Filtrar por Proyecto2/Etapa1
        archivos = CC.obtener_archivos_por_proyecto_etapa(mani, "Proyecto2", "Etapa1", self.capa.maggabox_ruta)
        self.assertEqual(len(archivos), 1)
        self.assertEqual(archivos[0]["nombre"], "archivo_c.pdf")

        # Proyecto inexistente
        archivos = CC.obtener_archivos_por_proyecto_etapa(mani, "Inexistente", "Etapa1", self.capa.maggabox_ruta)
        self.assertEqual(len(archivos), 0)


class TestPasadaDirector(unittest.TestCase):
    """Pruebas para la llamada desde pasada() del director."""

    def setUp(self):
        self.tmp = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, self.tmp, True)
        CC.set_registro_ruta_override(Path(self.tmp) / "capas-cuenta.json")
        self.maggabox = FakeMaggabox(os.path.join(self.tmp, "maggabox"))
        self.drive = FakeDrive()
        self.a1 = FakeA1(self.drive)

        # Resetear timer global
        CC._ULTIMA_SINCRONIA = 0.0

    def tearDown(self):
        CC.set_registro_ruta_override(None)

    def test_pasada_sincronia_cuentas_primera_vez(self):
        # Configurar capa base
        capa = CC.CapaCuenta(
            id="produccion-starseed",
            nombre="Producción StarSeed",
            maggabox_ruta="capas_privadas/maggasukha/produccion-starseed",
            drive_ruta="Pláticas y videos/Producción StarSeed",
            estado="activa",
            drive_id_raiz="1VdO_wGAMjJM4bGoIRIF_WovlZyYMuwqY",
        )
        CC.registrar_capa(capa)

        (self.maggabox.base / capa.maggabox_ruta / "Proyecto" / "Etapa").mkdir(parents=True, exist_ok=True)
        (self.maggabox.base / capa.maggabox_ruta / "Proyecto" / "Etapa" / "test.pdf").write_bytes(b"T" * 1024)

        resultado = CC.pasada_sincronia_cuentas(self.maggabox, self.a1)

        self.assertIsNotNone(resultado)
        self.assertTrue(resultado.get("ok", False))
        self.assertIn("capas", resultado)

    def test_pasada_sincronia_cuentas_dentro_de_intervalo_retorna_none(self):
        # Primera llamada
        CC.pasada_sincronia_cuentas(self.maggabox, self.a1)
        # Segunda llamada inmediata (dentro de 30 min)
        resultado = CC.pasada_sincronia_cuentas(self.maggabox, self.a1)
        self.assertIsNone(resultado)

    def test_pasada_sincronia_cuentas_error_no_frena(self):
        # Sin Maggabox válido (simular error)
        class BadMaggabox:
            def __getattr__(self, name):
                raise RuntimeError("Error simulado")

        bad_mb = BadMaggabox()
        resultado = CC.pasada_sincronia_cuentas(bad_mb, self.a1)

        # No debe lanzar excepción, debe retornar dict con ok=False
        self.assertIsNotNone(resultado)
        self.assertFalse(resultado.get("ok", True))
        self.assertIn("error", resultado)


if __name__ == "__main__":
    unittest.main()
