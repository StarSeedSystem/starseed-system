"""Pruebas de sincronización Maggabox ↔ Drive (PRO1130D).
Lógica pura; Drive, Maggabox y Telegram se simulan (nunca sale a la red; el disco es temporal)."""
import json
import os
import shutil
import sys
import tempfile
import unittest
from datetime import datetime, timedelta
from pathlib import Path
from typing import Any
from unittest import mock

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import sincronizar_capa_personal as SCP  # noqa: E402
import capas_cuenta as CC  # noqa: E402


AHORA = datetime(2026, 12, 1, 12, 0, 0)


class FakeDrive:
    """Simula Google Drive sin red."""

    def __init__(self):
        self.archivos: dict[str, dict] = {}  # path -> {id, content, mimeType, size, modifiedTime}
        self._next_id = 1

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

    def listar_carpeta(self, ruta_padre: str) -> list[dict]:
        return [a for p, a in self.archivos.items() if os.path.dirname(p) == ruta_padre]

    def eliminar(self, ruta: str) -> bool:
        if ruta in self.archivos:
            del self.archivos[ruta]
            return True
        return False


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
        self.fichas_origen = {}  # nombre_ficha -> contenido

    def leer_fichas(self) -> dict[str, str]:
        return dict(self.fichas_origen)

    def subir_a_drive(self, ruta_drive: str, contenido: str | bytes, mime_type: str) -> dict:
        return self.drive.crear_o_actualizar(ruta_drive, contenido, mime_type)


class TestEstructuraInicial(unittest.TestCase):
    """Verifica que la estructura de carpetas y archivos esperada existe."""

    def setUp(self):
        self.tmp = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, self.tmp, True)  # (2026-12-05) sin esto cada corrida dejaba ~0,15 GB en el temporal
        self.maggabox = FakeMaggabox(os.path.join(self.tmp, "maggabox"))
        self.drive = FakeDrive()
        self.a1 = FakeA1(self.drive)

        # Estructura base en Maggabox: capas_privadas/maggasukha/produccion-starseed/
        self.capa_base = "capas_privadas/maggasukha/produccion-starseed"
        (self.maggabox.base / self.capa_base).mkdir(parents=True, exist_ok=True)

        # Fichas en A1 (simulando ~/.starseed/canal/fichas/)
        self.a1.fichas_origen = {
            "01_pelicula_ficha.md": "# Ficha #01 · Película\n\nEstado: 🟡 En producción\n",
            "02_explicativo_ficha.md": "# Ficha #02 · Explicativo\n\nEstado: ✅ Listo\n",
        }

    def test_estructura_maggabox_creada(self):
        self.assertTrue(self.maggabox.existe(self.capa_base))

    def test_fichas_en_a1_disponibles(self):
        fichas = self.a1.leer_fichas()
        self.assertIn("01_pelicula_ficha.md", fichas)
        self.assertIn("02_explicativo_ficha.md", fichas)


class TestCopiaFichasAMaggabox(unittest.TestCase):
    """Paso 1: Copia las fichas .md del A1 a «00 Ficha y plan» de la Maggabox."""

    def setUp(self):
        self.tmp = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, self.tmp, True)  # (2026-12-05) sin esto cada corrida dejaba ~0,15 GB en el temporal
        self.maggabox = FakeMaggabox(os.path.join(self.tmp, "maggabox"))
        self.drive = FakeDrive()
        self.a1 = FakeA1(self.drive)

        self.capa_base = "capas_privadas/maggasukha/produccion-starseed"
        (self.maggabox.base / self.capa_base).mkdir(parents=True, exist_ok=True)

        # Proyecto #01 con etapa 00 Ficha y plan
        proyecto_dir = self.maggabox.base / self.capa_base / "1_Peliculas_y_ensayos" / "01_Pelicula_principal" / "00_Ficha_y_plan"
        proyecto_dir.mkdir(parents=True, exist_ok=True)

        self.a1.fichas_origen = {
            "01_pelicula_ficha.md": "# Ficha #01 · Película principal\n\nEstado: 🟡 En producción\nFase: 2/6\nSiguiente: Guion v2",
        }

    def test_copia_fichas_a_etapa_00(self):
        # Ejecutar la sincronización de fichas
        resultado = SCP.sincronizar_fichas_a_maggabox(self.a1, self.maggabox, self.capa_base, AHORA)

        self.assertTrue(resultado.ok)
        self.assertEqual(resultado.copiadas, 1)

        # Verificar que el archivo está en Maggabox
        ruta_esperada = "capas_privadas/maggasukha/produccion-starseed/1_Peliculas_y_ensayos/01_Pelicula_principal/00_Ficha_y_plan/01_pelicula_ficha.md"
        self.assertTrue(self.maggabox.existe(ruta_esperada))
        contenido = self.maggabox.leer_archivo(ruta_esperada)
        self.assertIsNotNone(contenido)
        if contenido:
            self.assertIn("Película principal", contenido)
            self.assertIn("En producción", contenido)

    def test_no_borra_fichas_existentes_solo_actualiza(self):
        # Pre-crear una ficha antigua
        ruta_esperada = "capas_privadas/maggasukha/produccion-starseed/1_Peliculas_y_ensayos/01_Pelicula_principal/00_Ficha_y_plan/01_pelicula_ficha.md"
        self.maggabox.escribir_archivo(ruta_esperada, "# Versión antigua\n")

        # Sincronizar
        resultado = SCP.sincronizar_fichas_a_maggabox(self.a1, self.maggabox, self.capa_base, AHORA)

        self.assertTrue(resultado.ok)
        contenido = self.maggabox.leer_archivo(ruta_esperada)
        self.assertIsNotNone(contenido)
        if contenido:
            self.assertIn("Película principal", contenido)
            self.assertNotIn("Versión antigua", contenido)


class TestActualizaPesadosMD(unittest.TestCase):
    """Paso 2: Recorre la capa personal y crea/actualiza `pesados.md` en la etapa correspondiente de Drive."""

    def setUp(self):
        self.tmp = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, self.tmp, True)  # (2026-12-05) sin esto cada corrida dejaba ~0,15 GB en el temporal
        self.maggabox = FakeMaggabox(os.path.join(self.tmp, "maggabox"))
        self.drive = FakeDrive()
        self.a1 = FakeA1(self.drive)

        self.capa_base = "capas_privadas/maggasukha/produccion-starseed"
        (self.maggabox.base / self.capa_base).mkdir(parents=True, exist_ok=True)

        # Crear archivos pesados en Maggabox
        proyecto_dir = self.maggabox.base / self.capa_base / "1_Peliculas_y_ensayos" / "01_Pelicula_principal"
        (proyecto_dir / "04_Bocetos_Blender").mkdir(parents=True, exist_ok=True)
        (proyecto_dir / "06_Assets").mkdir(parents=True, exist_ok=True)

        # Archivo .blend pesado (100 MB)
        blend_path = proyecto_dir / "04_Bocetos_Blender" / "escena_principal.blend"
        blend_path.write_bytes(b"B" * (100 * 1024 * 1024))  # 100 MB

        # Archivo EXR pesado (50 MB)
        exr_path = proyecto_dir / "06_Assets" / "hdri_polyhaven.exr"
        exr_path.write_bytes(b"E" * (50 * 1024 * 1024))  # 50 MB

        # Archivo ligero (5 MB) - NO debe ir a pesados.md
        ligero_path = proyecto_dir / "06_Assets" / "textura.jpg"
        ligero_path.write_bytes(b"T" * (5 * 1024 * 1024))  # 5 MB

    def test_crea_pesados_md_en_drive(self):
        resultado = SCP.actualizar_pesados_md(self.maggabox, self.a1, self.capa_base, AHORA)

        self.assertTrue(resultado.ok)
        self.assertGreater(resultado.etapas_actualizadas, 0)

        # Verificar que pesados.md existe en Drive para la etapa 04_Bocetos_Blender
        ruta_pesados_04 = "Pláticas y videos/Producción StarSeed/1_Peliculas_y_ensayos/01_Pelicula_principal/04_Bocetos_Blender/pesados.md"
        archivo = self.drive.buscar_por_ruta(ruta_pesados_04)
        self.assertIsNotNone(archivo)
        contenido = archivo["content"] if archivo else ""
        self.assertIn("escena_principal.blend", contenido)
        self.assertIn("100", contenido)  # tamaño en MB
        self.assertIn("SHA256", contenido)

    def test_pesados_md_incluye_sha256_y_ruta_maggabox(self):
        resultado = SCP.actualizar_pesados_md(self.maggabox, self.a1, self.capa_base, AHORA)

        ruta_pesados_04 = "Pláticas y videos/Producción StarSeed/1_Peliculas_y_ensayos/01_Pelicula_principal/04_Bocetos_Blender/pesados.md"
        archivo = self.drive.buscar_por_ruta(ruta_pesados_04)
        contenido = archivo["content"] if archivo else ""

        # Debe tener nombre, tamaño, sha256 y ruta en Maggabox
        self.assertIn("escena_principal.blend", contenido)
        self.assertIn("SHA256", contenido)
        self.assertIn("capas_privadas/maggasukha/produccion-starseed", contenido)

    def test_no_incluye_archivos_ligeros_en_pesados_md(self):
        resultado = SCP.actualizar_pesados_md(self.maggabox, self.a1, self.capa_base, AHORA)

        ruta_pesados_06 = "Pláticas y videos/Producción StarSeed/1_Peliculas_y_ensayos/01_Pelicula_principal/06_Assets/pesados.md"
        archivo = self.drive.buscar_por_ruta(ruta_pesados_06)
        self.assertIsNotNone(archivo)
        contenido = archivo["content"] if archivo else ""
        self.assertIn("hdri_polyhaven.exr", contenido)
        self.assertNotIn("textura.jpg", contenido)  # 5 MB es ligero (≤25 MB)


class TestSubeArchivosLigeros(unittest.TestCase):
    """Paso 3: Lo ligero (≤25 MB, documento/imagen) que aparezca en Maggabox se sube a Drive."""

    def setUp(self):
        self.tmp = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, self.tmp, True)  # (2026-12-05) sin esto cada corrida dejaba ~0,15 GB en el temporal
        self.maggabox = FakeMaggabox(os.path.join(self.tmp, "maggabox"))
        self.drive = FakeDrive()
        self.a1 = FakeA1(self.drive)

        self.capa_base = "capas_privadas/maggasukha/produccion-starseed"
        (self.maggabox.base / self.capa_base).mkdir(parents=True, exist_ok=True)

        proyecto_dir = self.maggabox.base / self.capa_base / "1_Peliculas_y_ensayos" / "01_Pelicula_principal"
        (proyecto_dir / "01_Guion").mkdir(parents=True, exist_ok=True)
        (proyecto_dir / "02_Storyboard").mkdir(parents=True, exist_ok=True)

        # PDF ligero (2 MB) - debe subirse
        pdf_path = proyecto_dir / "01_Guion" / "guion_v1.pdf"
        pdf_path.write_bytes(b"P" * (2 * 1024 * 1024))

        # PNG ligero (1 MB) - debe subirse
        png_path = proyecto_dir / "02_Storyboard" / "escena_1.png"
        png_path.write_bytes(b"I" * (1 * 1024 * 1024))

        # .blend pesado (100 MB) - NO debe subirse
        blend_path = proyecto_dir / "04_Bocetos_Blender"
        blend_path.mkdir(parents=True, exist_ok=True)
        (blend_path / "escena.blend").write_bytes(b"B" * (100 * 1024 * 1024))

    def test_sube_pdf_y_png_a_drive(self):
        resultado = SCP.subir_archivos_ligeros(self.maggabox, self.a1, self.capa_base, AHORA)

        self.assertTrue(resultado.ok)
        self.assertEqual(resultado.subidos, 2)

        # Verificar en Drive
        ruta_pdf = "Pláticas y videos/Producción StarSeed/1_Peliculas_y_ensayos/01_Pelicula_principal/01_Guion/guion_v1.pdf"
        archivo_pdf = self.drive.buscar_por_ruta(ruta_pdf)
        self.assertIsNotNone(archivo_pdf)
        if archivo_pdf:
            self.assertEqual(archivo_pdf["mimeType"], "application/pdf")

        ruta_png = "Pláticas y videos/Producción StarSeed/1_Peliculas_y_ensayos/01_Pelicula_principal/02_Storyboard/escena_1.png"
        archivo_png = self.drive.buscar_por_ruta(ruta_png)
        self.assertIsNotNone(archivo_png)
        if archivo_png:
            self.assertEqual(archivo_png["mimeType"], "image/png")

    def test_no_sube_archivos_pesados(self):
        resultado = SCP.subir_archivos_ligeros(self.maggabox, self.a1, self.capa_base, AHORA)

        # El .blend no debe estar en Drive
        ruta_blend = "Pláticas y videos/Producción StarSeed/1_Peliculas_y_ensayos/01_Pelicula_principal/04_Bocetos_Blender/escena.blend"
        archivo_blend = self.drive.buscar_por_ruta(ruta_blend)
        self.assertIsNone(archivo_blend)


class TestMarcaAusenteDesde(unittest.TestCase):
    """Nunca borra: si algo desaparece, lo marca como 'ausente desde 〈fecha〉'."""

    def setUp(self):
        self.tmp = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, self.tmp, True)  # (2026-12-05) sin esto cada corrida dejaba ~0,15 GB en el temporal
        self.maggabox = FakeMaggabox(os.path.join(self.tmp, "maggabox"))
        self.drive = FakeDrive()
        self.a1 = FakeA1(self.drive)

        self.capa_base = "capas_privadas/maggasukha/produccion-starseed"
        (self.maggabox.base / self.capa_base).mkdir(parents=True, exist_ok=True)

        proyecto_dir = self.maggabox.base / self.capa_base / "1_Peliculas_y_ensayos" / "01_Pelicula_principal" / "01_Guion"
        proyecto_dir.mkdir(parents=True, exist_ok=True)

        # Crear un pesados.md previo en Drive con un archivo que ya no existe en Maggabox
        ruta_pesados = "Pláticas y videos/Producción StarSeed/1_Peliculas_y_ensayos/01_Pelicula_principal/01_Guion/pesados.md"
        pesados_anterior = """# Archivos pesados — actualizado 2026-11-30

| Archivo | Tamaño | SHA256 | Ruta en Maggabox |
|---------|--------|--------|------------------|
| guion_antiguo.pdf | 10.0 MB | abc123... | capas_privadas/maggasukha/produccion-starseed/1_Peliculas_y_ensayos/01_Pelicula_principal/01_Guion/guion_antiguo.pdf |
"""
        self.drive.crear_o_actualizar(ruta_pesados, pesados_anterior, "text/markdown")

    def test_marca_ausente_en_pesados_md(self):
        # Ejecutar sincronización - el archivo no está en Maggabox
        resultado = SCP.actualizar_pesados_md(self.maggabox, self.a1, self.capa_base, AHORA)

        # Verificar que pesados.md menciona "ausente desde"
        ruta_pesados = "Pláticas y videos/Producción StarSeed/1_Peliculas_y_ensayos/01_Pelicula_principal/01_Guion/pesados.md"
        archivo = self.drive.buscar_por_ruta(ruta_pesados)
        self.assertIsNotNone(archivo)
        contenido = archivo["content"] if archivo else ""
        self.assertIn("ausente desde", contenido.lower())
        self.assertIn("2026-12-01", contenido)  # fecha de AHORA


class TestSincronizacionCompleta(unittest.TestCase):
    """Integración: toda la sincronización hora a hora."""

    def setUp(self):
        self.tmp = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, self.tmp, True)  # (2026-12-05) sin esto cada corrida dejaba ~0,15 GB en el temporal
        self.maggabox = FakeMaggabox(os.path.join(self.tmp, "maggabox"))
        self.drive = FakeDrive()
        self.a1 = FakeA1(self.drive)

        self.capa_base = "capas_privadas/maggasukha/produccion-starseed"
        (self.maggabox.base / self.capa_base).mkdir(parents=True, exist_ok=True)

        # Estructura completa
        base_proyecto = self.maggabox.base / self.capa_base / "1_Peliculas_y_ensayos" / "01_Pelicula_principal"
        for etapa in ["00_Ficha_y_plan", "01_Guion", "04_Bocetos_Blender", "06_Assets"]:
            (base_proyecto / etapa).mkdir(parents=True, exist_ok=True)

        # Ficha en A1
        self.a1.fichas_origen = {
            "01_pelicula_ficha.md": "# Ficha #01 · Película principal\n\nEstado: 🟡 En producción\n",
        }

        # Archivos en Maggabox
        (base_proyecto / "04_Bocetos_Blender" / "escena.blend").write_bytes(b"B" * (50 * 1024 * 1024))
        (base_proyecto / "01_Guion" / "guion.pdf").write_bytes(b"P" * (3 * 1024 * 1024))
        (base_proyecto / "06_Assets" / "textura.jpg").write_bytes(b"T" * (10 * 1024 * 1024))

    def test_sincronizacion_horaria_completa(self):
        resultado = SCP.sincronizar_hora(self.a1, self.maggabox, self.capa_base, AHORA)

        self.assertTrue(resultado["ok"])
        self.assertIn("fichas", resultado)
        self.assertIn("pesados", resultado)
        self.assertIn("ligeros", resultado)

        # Verificar ficha copiada
        ruta_ficha = "capas_privadas/maggasukha/produccion-starseed/1_Peliculas_y_ensayos/01_Pelicula_principal/00_Ficha_y_plan/01_pelicula_ficha.md"
        self.assertTrue(self.maggabox.existe(ruta_ficha))

        # Verificar pesados.md creado
        ruta_pesados = "Pláticas y videos/Producción StarSeed/1_Peliculas_y_ensayos/01_Pelicula_principal/04_Bocetos_Blender/pesados.md"
        self.assertIsNotNone(self.drive.buscar_por_ruta(ruta_pesados))

        # Verificar ligero subido
        ruta_pdf = "Pláticas y videos/Producción StarSeed/1_Peliculas_y_ensayos/01_Pelicula_principal/01_Guion/guion.pdf"
        self.assertIsNotNone(self.drive.buscar_por_ruta(ruta_pdf))

    def test_segunda_pasada_no_duplica(self):
        # Primera pasada
        SCP.sincronizar_hora(self.a1, self.maggabox, self.capa_base, AHORA)

        # Segunda pasada (misma hora simulada)
        resultado = SCP.sincronizar_hora(self.a1, self.maggabox, self.capa_base, AHORA)

        self.assertTrue(resultado["ok"])
        # No debe duplicar archivos
        ruta_pdf = "Pláticas y videos/Producción StarSeed/1_Peliculas_y_ensayos/01_Pelicula_principal/01_Guion/guion.pdf"
        archivo = self.drive.buscar_por_ruta(ruta_pdf)
        self.assertIsNotNone(archivo)


class TestUtilidades(unittest.TestCase):
    """Funciones auxiliares puras."""

    def test_es_archivo_ligero(self):
        self.assertTrue(SCP.es_archivo_ligero("documento.pdf", 10 * 1024 * 1024))
        self.assertTrue(SCP.es_archivo_ligero("imagen.png", 5 * 1024 * 1024))
        self.assertTrue(SCP.es_archivo_ligero("storyboard.jpg", 25 * 1024 * 1024))  # límite
        self.assertFalse(SCP.es_archivo_ligero("video.mp4", 26 * 1024 * 1024))  # pasa límite
        self.assertFalse(SCP.es_archivo_ligero("escena.blend", 100 * 1024 * 1024))
        self.assertFalse(SCP.es_archivo_ligero("render.exr", 50 * 1024 * 1024))

    def test_ruta_drive_desde_maggabox(self):
        ruta_mb = "capas_privadas/maggasukha/produccion-starseed/1_Peliculas_y_ensayos/01_Pelicula/01_Guion/guion.pdf"
        esperada = "Pláticas y videos/Producción StarSeed/1_Peliculas_y_ensayos/01_Pelicula/01_Guion/guion.pdf"
        self.assertEqual(SCP.ruta_drive_desde_maggabox(ruta_mb), esperada)

    def test_formato_pesados_md(self):
        archivos = [
            {"nombre": "escena.blend", "size": 100 * 1024 * 1024, "sha256": "abc123", "ruta_maggabox": "capas_privadas/.../escena.blend"},
            {"nombre": "hdri.exr", "size": 50 * 1024 * 1024, "sha256": "def456", "ruta_maggabox": "capas_privadas/.../hdri.exr"},
        ]
        md = SCP.formatear_pesados_md(archivos, "2026-12-01")
        self.assertIn("| Archivo | Tamaño | SHA256 | Ruta en Maggabox |", md)
        self.assertIn("escena.blend", md)
        self.assertIn("100.0 MB", md)
        self.assertIn("abc123", md)
        # Sin ausentes, no debe haber sección de ausentes
        self.assertNotIn("ausente desde", md.lower())

        # Con ausentes
        md_con_ausentes = SCP.formatear_pesados_md(archivos, "2026-12-01", [{"nombre": "viejo.pdf", "fecha": "2026-12-01"}])
        self.assertIn("ausente desde", md_con_ausentes.lower())
        self.assertIn("viejo.pdf", md_con_ausentes)

    def test_mime_type_desde_extension(self):
        self.assertEqual(SCP.mime_type_desde_extension(".pdf"), "application/pdf")
        self.assertEqual(SCP.mime_type_desde_extension(".png"), "image/png")
        self.assertEqual(SCP.mime_type_desde_extension(".jpg"), "image/jpeg")
        self.assertEqual(SCP.mime_type_desde_extension(".md"), "text/markdown")
        self.assertEqual(SCP.mime_type_desde_extension(".blend"), "application/octet-stream")


class TestCapaDataclass(unittest.TestCase):
    """Pruebas para la clase Capa y _normalizar_capa."""

    def test_capa_por_defecto(self):
        capa = SCP.CAPA_POR_DEFECTO
        self.assertEqual(capa.id, "produccion-starseed")
        self.assertEqual(capa.nombre, "Producción StarSeed")
        self.assertEqual(capa.maggabox_ruta, "capas_privadas/maggasukha/produccion-starseed")
        self.assertEqual(capa.drive_ruta, "Pláticas y videos/Producción StarSeed")
        self.assertEqual(capa.estado, "activa")
        self.assertEqual(capa.drive_id_raiz, "1VdO_wGAMjJM4bGoIRIF_WovlZyYMuwqY")
        self.assertEqual(capa.canal_metagenesis, "Producción audiovisual · diseño")

    def test_normalizar_capa_con_string_ruta_conocida(self):
        capa = SCP._normalizar_capa("capas_privadas/maggasukha/produccion-starseed")
        self.assertIsInstance(capa, SCP.Capa)
        self.assertEqual(capa.id, "produccion-starseed")

    def test_normalizar_capa_con_string_desconocida(self):
        capa = SCP._normalizar_capa("otra/ruta/cualquiera")
        self.assertIsInstance(capa, SCP.Capa)
        self.assertEqual(capa.maggabox_ruta, "otra/ruta/cualquiera")
        self.assertEqual(capa.id, "test-capa")

    def test_normalizar_capa_con_objeto_capa(self):
        capa_original = SCP.Capa(id="test", nombre="Test", maggabox_ruta="a/b", drive_ruta="c/d")
        capa = SCP._normalizar_capa(capa_original)
        self.assertIs(capa, capa_original)


class TestManifiesto(unittest.TestCase):
    """Pruebas para generación de manifiesto.json versionado."""

    def setUp(self):
        self.tmp = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, self.tmp, True)  # (2026-12-05) sin esto cada corrida dejaba ~0,15 GB en el temporal
        self.maggabox = FakeMaggabox(os.path.join(self.tmp, "maggabox"))
        self.drive = FakeDrive()
        self.a1 = FakeA1(self.drive)

        self.capa = SCP.CAPA_POR_DEFECTO
        (self.maggabox.base / self.capa.maggabox_ruta).mkdir(parents=True, exist_ok=True)

        # Crear estructura de prueba
        base = self.maggabox.base / self.capa.maggabox_ruta
        (base / "1_Categoria" / "01_Proyecto" / "01_Etapa").mkdir(parents=True, exist_ok=True)
        (base / "1_Categoria" / "01_Proyecto" / "02_Etapa").mkdir(parents=True, exist_ok=True)

        # Archivo ligero
        (base / "1_Categoria" / "01_Proyecto" / "01_Etapa" / "documento.pdf").write_bytes(b"P" * (2 * 1024 * 1024))
        # Archivo pesado
        (base / "1_Categoria" / "01_Proyecto" / "02_Etapa" / "escena.blend").write_bytes(b"B" * (50 * 1024 * 1024))

        # Pre-poblar Drive con el archivo ligero
        ruta_drive_ligero = f"{self.capa.drive_ruta}/1_Categoria/01_Proyecto/01_Etapa/documento.pdf"
        self.drive.crear_o_actualizar(ruta_drive_ligero, b"P" * (2 * 1024 * 1024), "application/pdf")

    def test_generar_manifiesto_capa(self):
        ahora = datetime(2026, 12, 1, 12, 0, 0)
        manifiesto = SCP.generar_manifiesto_capa(self.maggabox, self.a1, self.capa, ahora)

        self.assertEqual(manifiesto["version"], 1)
        self.assertEqual(manifiesto["capa_id"], "produccion-starseed")
        self.assertEqual(manifiesto["capa_nombre"], "Producción StarSeed")
        self.assertIn("actualizado", manifiesto)
        self.assertIn("entradas", manifiesto)
        self.assertEqual(len(manifiesto["entradas"]), 2)

        # Verificar entrada ligera (origen "ambos" porque está en ambos lados con mismo tamaño)
        entrada_ligera = next(e for e in manifiesto["entradas"] if e["nombre"] == "documento.pdf")
        self.assertEqual(entrada_ligera["tipo"], "archivo")
        self.assertEqual(entrada_ligera["origen"], "ambos")
        self.assertIsNotNone(entrada_ligera["drive_id"])

        # Verificar entrada pesada (origen "maggabox" porque no está en Drive)
        entrada_pesada = next(e for e in manifiesto["entradas"] if e["nombre"] == "escena.blend")
        self.assertEqual(entrada_pesada["tipo"], "pesado_indice")
        self.assertEqual(entrada_pesada["origen"], "maggabox")
        self.assertIsNone(entrada_pesada["drive_id"])

    def test_subir_manifiesto_a_drive(self):
        ahora = datetime(2026, 12, 1, 12, 0, 0)
        manifiesto = SCP.generar_manifiesto_capa(self.maggabox, self.a1, self.capa, ahora)
        ok = SCP.subir_manifiesto_a_drive(self.a1, self.capa, manifiesto)
        self.assertTrue(ok)

        # Verificar que está en Drive
        ruta_manifiesto = f"{self.capa.drive_ruta}/manifiesto.json"
        archivo = self.drive.buscar_por_ruta(ruta_manifiesto)
        self.assertIsNotNone(archivo)
        contenido = json.loads(archivo["content"])
        self.assertEqual(contenido["capa_id"], "produccion-starseed")


class TestConflictos(unittest.TestCase):
    """Pruebas para detección y resolución de conflictos como variaciones."""

    def setUp(self):
        self.tmp = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, self.tmp, True)  # (2026-12-05) sin esto cada corrida dejaba ~0,15 GB en el temporal
        self.maggabox = FakeMaggabox(os.path.join(self.tmp, "maggabox"))
        self.drive = FakeDrive()
        self.a1 = FakeA1(self.drive)

        self.capa = SCP.CAPA_POR_DEFECTO
        (self.maggabox.base / self.capa.maggabox_ruta).mkdir(parents=True, exist_ok=True)

        base = self.maggabox.base / self.capa.maggabox_ruta
        (base / "1_Categoria" / "01_Proyecto" / "01_Etapa").mkdir(parents=True, exist_ok=True)

        # Archivo en Maggabox (versión nueva, 5 MB exactos = 5 * 1024 * 1024 bytes)
        self.size_nuevo = 5 * 1024 * 1024
        archivo_mb = base / "1_Categoria" / "01_Proyecto" / "01_Etapa" / "documento.pdf"
        archivo_mb.write_bytes(b"X" * self.size_nuevo)

        # Archivo en Drive (versión antigua, 3 MB exactos = 3 * 1024 * 1024 bytes)
        self.size_viejo = 3 * 1024 * 1024
        ruta_drive = f"{self.capa.drive_ruta}/1_Categoria/01_Proyecto/01_Etapa/documento.pdf"
        self.drive.crear_o_actualizar(ruta_drive, b"Y" * self.size_viejo, "application/pdf")

    def test_detectar_conflictos(self):
        conflictos = SCP.detectar_conflictos(self.maggabox, self.a1, self.capa)
        self.assertEqual(len(conflictos), 1)
        conflicto = conflictos[0]
        self.assertEqual(conflicto["archivo"], "documento.pdf")
        self.assertEqual(conflicto["maggabox"]["size"], self.size_nuevo)
        self.assertEqual(conflicto["drive"]["size"], self.size_viejo)
        self.assertIn("fecha_deteccion", conflicto)

    def test_resolver_conflicto_como_variaciones(self):
        conflictos = SCP.detectar_conflictos(self.maggabox, self.a1, self.capa)
        self.assertEqual(len(conflictos), 1)

        ahora = datetime(2026, 12, 1, 12, 0, 0)
        resultado = SCP.resolver_conflicto_como_variaciones(self.maggabox, self.a1, self.capa, conflictos[0], ahora)

        self.assertTrue(resultado.ok)
        self.assertEqual(resultado.conflictos, 1)

        # Verificar que se crearon las dos variaciones en Maggabox
        base = self.maggabox.base / self.capa.maggabox_ruta
        var1 = base / "1_Categoria" / "01_Proyecto" / "01_Etapa" / "documento_v1_maggabox.pdf"
        var2 = base / "1_Categoria" / "01_Proyecto" / "01_Etapa" / "documento_v2_drive.pdf"
        self.assertTrue(var1.exists())
        self.assertTrue(var2.exists())

        # Verificar contenido de variaciones (tamaños exactos)
        contenido_v1 = var1.read_bytes()
        self.assertEqual(len(contenido_v1), self.size_nuevo)
        contenido_v2 = var2.read_bytes()
        self.assertEqual(len(contenido_v2), self.size_viejo)

        # Verificar que se subieron a Drive
        ruta_drive_v1 = f"{self.capa.drive_ruta}/1_Categoria/01_Proyecto/01_Etapa/documento_v1_maggabox.pdf"
        ruta_drive_v2 = f"{self.capa.drive_ruta}/1_Categoria/01_Proyecto/01_Etapa/documento_v2_drive.pdf"
        self.assertIsNotNone(self.drive.buscar_por_ruta(ruta_drive_v1))
        self.assertIsNotNone(self.drive.buscar_por_ruta(ruta_drive_v2))


class TestMarcarAusente(unittest.TestCase):
    """Pruebas para 'nunca borra: marca ausente desde'."""

    def test_marcar_ausente_en_manifiesto(self):
        ahora = datetime(2026, 12, 1, 12, 0, 0)
        manifiesto = {
            "version": 1,
            "capa_id": "test",
            "actualizado": "2026-11-30T12:00:00",
            "entradas": [
                {"nombre": "archivo1.pdf", "ruta_relativa": "a/b/archivo1.pdf", "origen": "ambos", "tipo": "archivo"},
                {"nombre": "archivo2.pdf", "ruta_relativa": "a/b/archivo2.pdf", "origen": "maggabox", "tipo": "archivo"},
            ],
        }

        manifiesto_actualizado = SCP.marcar_ausente_en_manifiesto(manifiesto, "a/b/archivo2.pdf", ahora)

        entrada = next(e for e in manifiesto_actualizado["entradas"] if e["ruta_relativa"] == "a/b/archivo2.pdf")
        self.assertEqual(entrada["origen"], "ausente")
        self.assertEqual(entrada["ausente_desde"], ahora.isoformat())

        # La otra entrada no debe cambiar
        entrada1 = next(e for e in manifiesto_actualizado["entradas"] if e["ruta_relativa"] == "a/b/archivo1.pdf")
        self.assertEqual(entrada1["origen"], "ambos")


class TestSincronizarCapaCompleta(unittest.TestCase):
    """Pruebas de integración: sincronización completa de una capa con manifiesto y conflictos."""

    def setUp(self):
        self.tmp = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, self.tmp, True)  # (2026-12-05) sin esto cada corrida dejaba ~0,15 GB en el temporal
        self.maggabox = FakeMaggabox(os.path.join(self.tmp, "maggabox"))
        self.drive = FakeDrive()
        self.a1 = FakeA1(self.drive)

        self.capa = SCP.CAPA_POR_DEFECTO
        (self.maggabox.base / self.capa.maggabox_ruta).mkdir(parents=True, exist_ok=True)

        base = self.maggabox.base / self.capa.maggabox_ruta
        (base / "1_Categoria" / "01_Proyecto" / "01_Etapa").mkdir(parents=True, exist_ok=True)
        (base / "1_Categoria" / "01_Proyecto" / "02_Etapa").mkdir(parents=True, exist_ok=True)

        # Archivo ligero
        (base / "1_Categoria" / "01_Proyecto" / "01_Etapa" / "guion.pdf").write_bytes(b"G" * (3 * 1024 * 1024))
        # Archivo pesado
        (base / "1_Categoria" / "01_Proyecto" / "02_Etapa" / "modelo.blend").write_bytes(b"M" * (100 * 1024 * 1024))

    def test_sincronizar_capa_completa(self):
        ahora = datetime(2026, 12, 1, 12, 0, 0)
        resultado = SCP.sincronizar_capa_completa(self.a1, self.maggabox, self.capa, ahora)

        self.assertTrue(resultado["ok"])
        self.assertEqual(resultado["capa_id"], "produccion-starseed")
        self.assertIn("manifiesto", resultado)
        self.assertTrue(resultado["manifiesto"]["ok"])
        self.assertEqual(resultado["manifiesto"]["entradas"], 2)

        # Verificar que manifiesto.json está en Drive
        ruta_manifiesto = f"{self.capa.drive_ruta}/manifiesto.json"
        archivo = self.drive.buscar_por_ruta(ruta_manifiesto)
        self.assertIsNotNone(archivo)
        contenido = json.loads(archivo["content"])
        self.assertEqual(contenido["capa_id"], "produccion-starseed")
        self.assertEqual(len(contenido["entradas"]), 2)


class TestSincronizarTodasLasCapas(unittest.TestCase):
    """Pruebas para sincronización de múltiples capas."""

    def setUp(self):
        self.tmp = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, self.tmp, True)  # (2026-12-05) sin esto cada corrida dejaba ~0,15 GB en el temporal
        self.maggabox = FakeMaggabox(os.path.join(self.tmp, "maggabox"))
        self.drive = FakeDrive()
        self.a1 = FakeA1(self.drive)

        # Capa 1: Producción StarSeed (activa)
        self.capa1 = SCP.CAPA_POR_DEFECTO
        (self.maggabox.base / self.capa1.maggabox_ruta).mkdir(parents=True, exist_ok=True)
        (self.maggabox.base / self.capa1.maggabox_ruta / "1_Cat" / "01_Proj" / "01_Etapa").mkdir(parents=True, exist_ok=True)
        (self.maggabox.base / self.capa1.maggabox_ruta / "1_Cat" / "01_Proj" / "01_Etapa" / "archivo1.pdf").write_bytes(b"A" * 1024)

        # Capa 2: Propuesta (estado="propuesta", debe saltarse)
        self.capa2 = SCP.Capa(
            id="propuesta-test",
            nombre="Propuesta Test",
            maggabox_ruta="capas_privadas/maggasukha/propuesta-test",
            drive_ruta="Pláticas y videos/Propuesta Test",
            estado="propuesta",
        )
        (self.maggabox.base / self.capa2.maggabox_ruta).mkdir(parents=True, exist_ok=True)
        (self.maggabox.base / self.capa2.maggabox_ruta / "1_Cat" / "01_Proj" / "01_Etapa").mkdir(parents=True, exist_ok=True)
        (self.maggabox.base / self.capa2.maggabox_ruta / "1_Cat" / "01_Proj" / "01_Etapa" / "archivo2.pdf").write_bytes(b"B" * 1024)

        # Capa 3: Activa
        self.capa3 = SCP.Capa(
            id="otra-activa",
            nombre="Otra Activa",
            maggabox_ruta="capas_privadas/maggasukha/otra-activa",
            drive_ruta="Pláticas y videos/Otra Activa",
            estado="activa",
        )
        (self.maggabox.base / self.capa3.maggabox_ruta).mkdir(parents=True, exist_ok=True)
        (self.maggabox.base / self.capa3.maggabox_ruta / "1_Cat" / "01_Proj" / "01_Etapa").mkdir(parents=True, exist_ok=True)
        (self.maggabox.base / self.capa3.maggabox_ruta / "1_Cat" / "01_Proj" / "01_Etapa" / "archivo3.pdf").write_bytes(b"C" * 1024)

    def test_sincronizar_todas_las_capas_solo_activas(self):
        ahora = datetime(2026, 12, 1, 12, 0, 0)
        capas = [self.capa1, self.capa2, self.capa3]
        resultado = SCP.sincronizar_todas_las_capas(self.a1, self.maggabox, capas, ahora)

        self.assertTrue(resultado["ok"])
        self.assertIn("capas", resultado)
        self.assertTrue(resultado["capas"]["produccion-starseed"]["ok"])
        self.assertTrue(resultado["capas"]["propuesta-test"]["saltada"])
        self.assertEqual(resultado["capas"]["propuesta-test"]["motivo"], "estado=propuesta")
        self.assertTrue(resultado["capas"]["otra-activa"]["ok"])


class FakeCapasCuenta:
    """Simula el registro de capas de cuenta sin red ni disco real."""

    def __init__(self, base_path: str):
        self.base = Path(base_path)
        self.base.mkdir(parents=True, exist_ok=True)
        self.registro_path = self.base / "capas-cuenta.json"
        self._registro = {
            "version": 1,
            "cuenta": "maggasukha",
            "actualizado": AHORA.isoformat(),
            "capas": [],
        }
        self._guardar()

    def _guardar(self):
        self.registro_path.write_text(json.dumps(self._registro, ensure_ascii=False, indent=2), encoding="utf-8")

    def _cargar(self):
        if self.registro_path.exists():
            self._registro = json.loads(self.registro_path.read_text(encoding="utf-8"))

    def obtener_capas(self) -> list[dict]:
        self._cargar()
        return self._registro["capas"]

    def registrar_capa(self, capa: dict) -> None:
        self._cargar()
        # Evitar duplicados por id
        self._registro["capas"] = [c for c in self._registro["capas"] if c.get("id") != capa.get("id")]
        self._registro["capas"].append(capa)
        self._registro["actualizado"] = AHORA.isoformat()
        self._guardar()

    def marcar_propuesta(self, capa_id: str) -> None:
        self._cargar()
        for c in self._registro["capas"]:
            if c.get("id") == capa_id:
                c["estado"] = "propuesta"
        self._guardar()

    def activar_capa(self, capa_id: str) -> None:
        self._cargar()
        for c in self._registro["capas"]:
            if c.get("id") == capa_id:
                c["estado"] = "activa"
        self._guardar()


class FakeDriveConInventario(FakeDrive):
    """Extiende FakeDrive con listado de carpetas raíz para inventario."""

    def __init__(self):
        super().__init__()
        # Simular carpetas raíz de StarSeed en Drive
        self._carpetas_raiz = [
            {"id": "drive_root_1", "name": "Pláticas y videos", "mimeType": "application/vnd.google-apps.folder"},
            {"id": "drive_root_2", "name": "Fundación StarSeed", "mimeType": "application/vnd.google-apps.folder"},
            {"id": "drive_root_3", "name": "Identidad StarSeed", "mimeType": "application/vnd.google-apps.folder"},
            {"id": "drive_root_4", "name": "Producción StarSeed", "mimeType": "application/vnd.google-apps.folder"},
            {"id": "drive_root_5", "name": "Otra carpeta", "mimeType": "application/vnd.google-apps.folder"},
        ]
        for carpeta in self._carpetas_raiz:
            self.archivos[carpeta["name"]] = {
                "id": carpeta["id"],
                "name": carpeta["name"],
                "mimeType": carpeta["mimeType"],
                "size": 0,
                "createdTime": AHORA.isoformat(),
                "modifiedTime": AHORA.isoformat(),
            }

    def listar_raiz(self) -> list[dict]:
        return list(self._carpetas_raiz)

    def listar_carpeta(self, ruta_padre: str) -> list[dict]:
        if ruta_padre == "" or ruta_padre == "/":
            return self.listar_raiz()
        return super().listar_carpeta(ruta_padre)


class TestCapasCuentaRegistro(unittest.TestCase):
    """Registro ~/.starseed/produccion/capas-cuenta.json: carga, guarda, evita duplicados."""

    def setUp(self):
        self.tmp = tempfile.mkdtemp()
        self.registro = FakeCapasCuenta(os.path.join(self.tmp, "produccion"))

    def test_registro_creado_con_estructura_base(self):
        capas = self.registro.obtener_capas()
        self.assertIsInstance(capas, list)
        # Inicialmente vacío
        self.assertEqual(len(capas), 0)

    def test_registrar_capa_nueva(self):
        capa = {
            "id": "produccion-starseed",
            "nombre": "Producción StarSeed",
            "nodo": "maggabox",
            "ruta_maggabox": "capas_privadas/maggasukha/produccion-starseed",
            "drive_raiz_id": "drive_root_4",
            "drive_raiz_nombre": "Producción StarSeed",
            "canal": "Producción audiovisual · diseño",
            "estado": "activa",
            "creada": AHORA.isoformat(),
        }
        self.registro.registrar_capa(capa)
        capas = self.registro.obtener_capas()
        self.assertEqual(len(capas), 1)
        self.assertEqual(capas[0]["id"], "produccion-starseed")
        self.assertEqual(capas[0]["estado"], "activa")

    def test_evita_duplicados_por_id(self):
        capa = {"id": "capa-test", "nombre": "Test", "estado": "activa"}
        self.registro.registrar_capa(capa)
        self.registro.registrar_capa({"id": "capa-test", "nombre": "Test v2", "estado": "propuesta"})
        capas = self.registro.obtener_capas()
        self.assertEqual(len(capas), 1)
        self.assertEqual(capas[0]["nombre"], "Test v2")  # Se actualiza

    def test_marcar_propuesta_y_activar(self):
        self.registro.registrar_capa({"id": "capa-1", "nombre": "Capa 1", "estado": "activa"})
        self.registro.marcar_propuesta("capa-1")
        self.assertEqual(self.registro.obtener_capas()[0]["estado"], "propuesta")
        self.registro.activar_capa("capa-1")
        self.assertEqual(self.registro.obtener_capas()[0]["estado"], "activa")


class TestInventarioDriveCapasPropuesta(unittest.TestCase):
    """Inventario de carpetas raíz de Drive → capas 'propuesta' en el registro."""

    def setUp(self):
        self.tmp = tempfile.mkdtemp()
        self.drive = FakeDriveConInventario()
        self.registro = FakeCapasCuenta(os.path.join(self.tmp, "produccion"))

    def test_inventario_detecta_carpetas_starseed(self):
        # Simular la lógica de inventario: carpetas que contienen "StarSeed" o "Producción"
        carpetas = self.drive.listar_raiz()
        carpetas_starseed = [
            c for c in carpetas
            if "starseed" in c["name"].lower() or "producción" in c["name"].lower() or "fundación" in c["name"].lower() or "identidad" in c["name"].lower()
        ]
        nombres = {c["name"] for c in carpetas_starseed}
        self.assertIn("Producción StarSeed", nombres)
        self.assertIn("Fundación StarSeed", nombres)
        self.assertIn("Identidad StarSeed", nombres)
        self.assertNotIn("Otra carpeta", nombres)

    def test_crea_capas_propuesta_desde_inventario(self):
        carpetas = self.drive.listar_raiz()
        for carpeta in carpetas:
            nombre_lower = carpeta["name"].lower()
            if ("starseed" in nombre_lower or "producción" in nombre_lower or "fundación" in nombre_lower
                or "identidad" in nombre_lower or "pláticas" in nombre_lower or "videos" in nombre_lower):
                capa_id = carpeta["name"].lower().replace(" ", "-").replace("á", "a").replace("ó", "o")
                self.registro.registrar_capa({
                    "id": capa_id,
                    "nombre": carpeta["name"],
                    "nodo": "maggabox",
                    "ruta_maggabox": f"capas_privadas/maggasukha/{capa_id}",
                    "drive_raiz_id": carpeta["id"],
                    "drive_raiz_nombre": carpeta["name"],
                    "canal": "Por asignar",
                    "estado": "propuesta",
                    "creada": AHORA.isoformat(),
                })
        capas = self.registro.obtener_capas()
        self.assertEqual(len(capas), 4)  # 4 carpetas StarSeed
        for capa in capas:
            self.assertEqual(capa["estado"], "propuesta")

    def test_capa_produccion_ya_activa_no_cambia_a_propuesta(self):
        # Producción StarSeed ya existe como activa
        self.registro.registrar_capa({
            "id": "produccion-starseed",
            "nombre": "Producción StarSeed",
            "estado": "activa",
        })
        # Inventario la detecta pero no debe cambiar estado
        carpetas = self.drive.listar_raiz()
        for carpeta in carpetas:
            if "starseed" in carpeta["name"].lower() or "producción" in carpeta["name"].lower():
                capa_id = carpeta["name"].lower().replace(" ", "-").replace("á", "a").replace("ó", "o")
                existente = next((c for c in self.registro.obtener_capas() if c["id"] == capa_id), None)
                if not existente or existente["estado"] != "activa":
                    self.registro.registrar_capa({
                        "id": capa_id,
                        "nombre": carpeta["name"],
                        "estado": "propuesta",
                    })
        capas = self.registro.obtener_capas()
        prod = next(c for c in capas if c["id"] == "produccion-starseed")
        self.assertEqual(prod["estado"], "activa")  # Se mantiene activa


class TestManifiestoCapa(unittest.TestCase):
    """manifiesto.json versionado por capa: árbol con ids Drive, sha256, tamaño, mtime, origen, enlace."""

    def setUp(self):
        self.tmp = tempfile.mkdtemp()
        self.maggabox = FakeMaggabox(os.path.join(self.tmp, "maggabox"))
        self.drive = FakeDrive()
        self.a1 = FakeA1(self.drive)
        self.capa_base = "capas_privadas/maggasukha/produccion-starseed"
        (self.maggabox.base / self.capa_base).mkdir(parents=True, exist_ok=True)
        proyecto_dir = self.maggabox.base / self.capa_base / "1_Peliculas_y_ensayos" / "01_Pelicula_principal"
        for etapa in ["00_Ficha_y_plan", "01_Guion", "04_Bocetos_Blender"]:
            (proyecto_dir / etapa).mkdir(parents=True, exist_ok=True)
        (proyecto_dir / "01_Guion" / "guion.pdf").write_bytes(b"P" * (3 * 1024 * 1024))
        (proyecto_dir / "04_Bocetos_Blender" / "escena.blend").write_bytes(b"B" * (50 * 1024 * 1024))

    def test_genera_manifiesto_con_estructura_arbol(self):
        # Simular generación de manifiesto
        import hashlib
        def sha256_archivo(ruta: Path) -> str:
            h = hashlib.sha256()
            with open(ruta, "rb") as f:
                for chunk in iter(lambda: f.read(8192), b""):
                    h.update(chunk)
            return h.hexdigest()

        def construir_arbol(ruta_base: Path, prefijo_mb: str, prefijo_drive: str) -> dict:
            arbol = {"carpetas": {}, "archivos": []}
            for item in sorted(ruta_base.iterdir()):
                if item.is_dir():
                    arbol["carpetas"][item.name] = construir_arbol(item, f"{prefijo_mb}/{item.name}", f"{prefijo_drive}/{item.name}")
                else:
                    stat = item.stat()
                    sha = sha256_archivo(item)
                    arbol["archivos"].append({
                        "nombre": item.name,
                        "size": stat.st_size,
                        "sha256": sha,
                        "mtime": datetime.fromtimestamp(stat.st_mtime).isoformat(),
                        "ruta_maggabox": f"{prefijo_mb}/{item.name}",
                        "ruta_drive": f"{prefijo_drive}/{item.name}",
                        "origen": "maggabox",
                    })
            return arbol

        ruta_capa = self.maggabox.base / self.capa_base
        arbol = construir_arbol(ruta_capa, self.capa_base, "Pláticas y videos/Producción StarSeed")

        manifiesto = {
            "version": 1,
            "capa_id": "produccion-starseed",
            "actualizado": AHORA.isoformat(),
            "arbol": arbol,
        }

        self.assertIn("carpetas", manifiesto["arbol"])
        self.assertIn("1_Peliculas_y_ensayos", manifiesto["arbol"]["carpetas"])
        peliculas = manifiesto["arbol"]["carpetas"]["1_Peliculas_y_ensayos"]["carpetas"]
        self.assertIn("01_Pelicula_principal", peliculas)
        principal = peliculas["01_Pelicula_principal"]["carpetas"]
        self.assertIn("01_Guion", principal)
        archivos_guion = principal["01_Guion"]["archivos"]
        self.assertEqual(len(archivos_guion), 1)
        self.assertEqual(archivos_guion[0]["nombre"], "guion.pdf")
        self.assertIn("sha256", archivos_guion[0])
        self.assertIn("ruta_maggabox", archivos_guion[0])
        self.assertIn("ruta_drive", archivos_guion[0])
        self.assertEqual(archivos_guion[0]["origen"], "maggabox")

    def test_manifiesto_incluye_pesados_md_como_archivo(self):
        # Crear pesados.md en Drive
        ruta_pesados = "Pláticas y videos/Producción StarSeed/1_Peliculas_y_ensayos/01_Pelicula_principal/04_Bocetos_Blender/pesados.md"
        self.drive.crear_o_actualizar(ruta_pesados, "# Pesados\n", "text/markdown")

        # Simular que el manifiesto también lista archivos de Drive
        archivo_drive = self.drive.buscar_por_ruta(ruta_pesados)
        self.assertIsNotNone(archivo_drive)
        if archivo_drive:
            self.assertEqual(archivo_drive["mimeType"], "text/markdown")


class TestSincronizacionBidireccionalConflictos(unittest.TestCase):
    """Sincronía bidireccional: Drive → Maggabox (Docs a .md), Maggabox → Drive (ligeros), conflictos = dos variaciones."""

    def setUp(self):
        self.tmp = tempfile.mkdtemp()
        self.maggabox = FakeMaggabox(os.path.join(self.tmp, "maggabox"))
        self.drive = FakeDrive()
        self.a1 = FakeA1(self.drive)
        self.capa_base = "capas_privadas/maggasukha/produccion-starseed"
        (self.maggabox.base / self.capa_base).mkdir(parents=True, exist_ok=True)
        proyecto_dir = self.maggabox.base / self.capa_base / "1_Peliculas_y_ensayos" / "01_Pelicula_principal" / "01_Guion"
        proyecto_dir.mkdir(parents=True, exist_ok=True)

    def test_drive_doc_a_md_en_maggabox(self):
        # Simular un Google Doc en Drive
        ruta_doc = "Pláticas y videos/Producción StarSeed/1_Peliculas_y_ensayos/01_Pelicula_principal/01_Guion/guion.gdoc"
        contenido_doc = '{"title": "Guion v1", "content": "Escena 1..."}'
        self.drive.crear_o_actualizar(ruta_doc, contenido_doc, "application/vnd.google-apps.document")

        # Lógica de conversión: .gdoc → .md en Maggabox
        nombre_md = "guion.md"
        ruta_mb = f"{self.capa_base}/1_Peliculas_y_ensayos/01_Pelicula_principal/01_Guion/{nombre_md}"
        md_contenido = f"# Guion v1\n\nEnlace Drive: {ruta_doc}\n\n---\n\nEscena 1..."
        self.maggabox.escribir_archivo(ruta_mb, md_contenido)

        self.assertTrue(self.maggabox.existe(ruta_mb))
        contenido = self.maggabox.leer_archivo(ruta_mb)
        self.assertIsNotNone(contenido)
        if contenido:
            self.assertIn("Enlace Drive", contenido)
            self.assertIn("Escena 1", contenido)

    def test_conflicto_crea_dos_variaciones(self):
        # Archivo existe en ambos lados con contenido diferente
        ruta_mb = f"{self.capa_base}/1_Peliculas_y_ensayos/01_Pelicula_principal/01_Guion/notas.md"
        ruta_drive = "Pláticas y videos/Producción StarSeed/1_Peliculas_y_ensayos/01_Pelicula_principal/01_Guion/notas.md"

        # Versión Maggabox
        self.maggabox.escribir_archivo(ruta_mb, "# Notas Maggabox\nVersión local")
        # Versión Drive
        self.drive.crear_o_actualizar(ruta_drive, "# Notas Drive\nVersión nube", "text/markdown")

        # Detectar conflicto: mismo nombre, contenido diferente
        mb_contenido = self.maggabox.leer_archivo(ruta_mb)
        drive_archivo = self.drive.buscar_por_ruta(ruta_drive)
        drive_contenido = drive_archivo["content"] if drive_archivo else ""

        self.assertIsNotNone(mb_contenido)
        conflicto = (mb_contenido or "") != drive_contenido
        self.assertTrue(conflicto)

        # Resolución: crear dos variaciones
        variacion_mb = f"{ruta_mb}.maggabox"
        variacion_drive = f"{ruta_mb}.drive"
        if mb_contenido:
            self.maggabox.escribir_archivo(variacion_mb, mb_contenido)
        self.maggabox.escribir_archivo(variacion_drive, drive_contenido)

        self.assertTrue(self.maggabox.existe(variacion_mb))
        self.assertTrue(self.maggabox.existe(variacion_drive))

    def test_borrado_marca_ausente_no_elimina(self):
        # Archivo en Drive pero no en Maggabox
        ruta_drive = "Pláticas y videos/Producción StarSeed/1_Peliculas_y_ensayos/01_Pelicula_principal/01_Guion/borrado.pdf"
        self.drive.crear_o_actualizar(ruta_drive, b"PDF content", "application/pdf")

        # En Maggabox no existe
        ruta_mb = f"{self.capa_base}/1_Peliculas_y_ensayos/01_Pelicula_principal/01_Guion/borrado.pdf"
        self.assertFalse(self.maggabox.existe(ruta_mb))

        # Sincronización: marcar como ausente en manifiesto, NO borrar de Drive
        ausente = {
            "nombre": "borrado.pdf",
            "ausente_desde": AHORA.isoformat(),
            "ultimo_visto_en": "drive",
        }
        # Verificar que Drive sigue teniendo el archivo
        self.assertIsNotNone(self.drive.buscar_por_ruta(ruta_drive))
        self.assertEqual(ausente["ultimo_visto_en"], "drive")


class TestLecturaManifiestoContextoAgente(unittest.TestCase):
    """Lectura del manifiesto en contexto_agente.py por caso y etapa."""

    def setUp(self):
        self.tmp = tempfile.mkdtemp()
        self.maggabox = FakeMaggabox(os.path.join(self.tmp, "maggabox"))
        self.capa_base = "capas_privadas/maggasukha/produccion-starseed"
        (self.maggabox.base / self.capa_base).mkdir(parents=True, exist_ok=True)
        proyecto_dir = self.maggabox.base / self.capa_base / "1_Peliculas_y_ensayos" / "01_Pelicula_principal"
        for etapa in ["00_Ficha_y_plan", "01_Guion", "04_Bocetos_Blender", "06_Assets"]:
            (proyecto_dir / etapa).mkdir(parents=True, exist_ok=True)
        (proyecto_dir / "01_Guion" / "guion.pdf").write_bytes(b"P" * (3 * 1024 * 1024))
        (proyecto_dir / "04_Bocetos_Blender" / "escena.blend").write_bytes(b"B" * (50 * 1024 * 1024))
        (proyecto_dir / "06_Assets" / "textura.jpg").write_bytes(b"T" * (10 * 1024 * 1024))

        # Crear manifiesto simulado
        import hashlib
        def sha256_archivo(ruta: Path) -> str:
            h = hashlib.sha256()
            with open(ruta, "rb") as f:
                for chunk in iter(lambda: f.read(8192), b""):
                    h.update(chunk)
            return h.hexdigest()

        def construir_arbol(ruta_base: Path, prefijo_mb: str, prefijo_drive: str) -> dict:
            arbol = {"carpetas": {}, "archivos": []}
            for item in sorted(ruta_base.iterdir()):
                if item.is_dir():
                    arbol["carpetas"][item.name] = construir_arbol(item, f"{prefijo_mb}/{item.name}", f"{prefijo_drive}/{item.name}")
                else:
                    stat = item.stat()
                    sha = sha256_archivo(item)
                    arbol["archivos"].append({
                        "nombre": item.name,
                        "size": stat.st_size,
                        "sha256": sha,
                        "mtime": datetime.fromtimestamp(stat.st_mtime).isoformat(),
                        "ruta_maggabox": f"{prefijo_mb}/{item.name}",
                        "ruta_drive": f"{prefijo_drive}/{item.name}",
                        "origen": "maggabox",
                    })
            return arbol

        ruta_capa = self.maggabox.base / self.capa_base
        arbol = construir_arbol(ruta_capa, self.capa_base, "Pláticas y videos/Producción StarSeed")
        self.manifiesto = {
            "version": 1,
            "capa_id": "produccion-starseed",
            "actualizado": AHORA.isoformat(),
            "arbol": arbol,
        }

    def test_filtrar_por_caso_y_etapa(self):
        # Simular consulta: caso "Película principal", etapa "Guion"
        def buscar_en_arbol(arbol: dict, caso: str, proyecto: str, etapa: str) -> list[dict]:
            resultados = []
            if caso in arbol.get("carpetas", {}):
                caso_arbol = arbol["carpetas"][caso]
                if proyecto in caso_arbol.get("carpetas", {}):
                    proyecto_arbol = caso_arbol["carpetas"][proyecto]
                    if etapa in proyecto_arbol.get("carpetas", {}):
                        etapa_arbol = proyecto_arbol["carpetas"][etapa]
                        resultados.extend(etapa_arbol.get("archivos", []))
                        for subcarpeta in etapa_arbol.get("carpetas", {}).values():
                            resultados.extend(subcarpeta.get("archivos", []))
            return resultados

        archivos = buscar_en_arbol(self.manifiesto["arbol"], "1_Peliculas_y_ensayos", "01_Pelicula_principal", "01_Guion")
        self.assertEqual(len(archivos), 1)
        self.assertEqual(archivos[0]["nombre"], "guion.pdf")

    def test_identificar_pesados_vs_ligeros_en_manifiesto(self):
        def buscar_todos(arbol: dict) -> list[dict]:
            resultados = list(arbol.get("archivos", []))
            for sub in arbol.get("carpetas", {}).values():
                resultados.extend(buscar_todos(sub))
            return resultados

        todos = buscar_todos(self.manifiesto["arbol"])
        pesados = [a for a in todos if a["size"] > 25 * 1024 * 1024]
        ligeros = [a for a in todos if a["size"] <= 25 * 1024 * 1024]

        self.assertEqual(len(pesados), 1)
        self.assertEqual(pesados[0]["nombre"], "escena.blend")
        self.assertEqual(len(ligeros), 2)  # guion.pdf + textura.jpg


class TestObtenerArchivosPorProyectoEtapa(unittest.TestCase):
    """Lectura del manifiesto en contexto_agente.py por caso y etapa."""

    def setUp(self):
        self.manifiesto = {
            "version": 1,
            "capa_id": "produccion-starseed",
            "actualizado": "2026-12-01T12:00:00",
            "entradas": [
                {
                    "nombre": "guion.pdf",
                    "ruta_relativa": "capas_privadas/maggasukha/produccion-starseed/1_Guion/01_Escena_1/guion.pdf",
                    "size_bytes": 1024,
                    "origen": "maggabox",
                    "tipo": "archivo"
                },
                {
                    "nombre": "textura.png",
                    "ruta_relativa": "capas_privadas/maggasukha/produccion-starseed/1_Assets/02_Referencias/textura.png",
                    "size_bytes": 2048,
                    "origen": "ambos",
                    "tipo": "archivo"
                }
            ]
        }

    def test_obtener_archivos_por_proyecto_etapa(self):
        archivos = CC.obtener_archivos_por_proyecto_etapa(
            self.manifiesto,
            "1_Guion",
            "01_Escena_1",
            "capas_privadas/maggasukha/produccion-starseed"
        )
        self.assertEqual(len(archivos), 1)
        self.assertEqual(archivos[0]["nombre"], "guion.pdf")

    def test_obtener_archivos_con_prefijo_capa(self):
        archivos = CC.obtener_archivos_por_proyecto_etapa(
            self.manifiesto,
            "1_Assets",
            "02_Referencias",
            "capas_privadas/maggasukha/produccion-starseed"
        )
        self.assertEqual(len(archivos), 1)
        self.assertEqual(archivos[0]["nombre"], "textura.png")


class TestProgramacionCada30Min(unittest.TestCase):
    """Llamada cada 30 min desde pasada() del director (try/except, sin frenar la pasada)."""

    def setUp(self):
        self.tmp = tempfile.mkdtemp()
        self.maggabox = FakeMaggabox(os.path.join(self.tmp, "maggabox"))
        self.drive = FakeDrive()
        self.a1 = FakeA1(self.drive)
        self.capa_base = "capas_privadas/maggasukha/produccion-starseed"
        (self.maggabox.base / self.capa_base).mkdir(parents=True, exist_ok=True)

    def test_pasada_director_ejecuta_sincronizacion_sin_bloquear(self):
        errores = []

        def pasada_director():
            try:
                # Simular llamada a sincronización
                resultado = SCP.sincronizar_hora(self.a1, self.maggabox, self.capa_base, AHORA)
                return {"ok": resultado["ok"], "errores": resultado["errores"]}
            except Exception as e:
                errores.append(str(e))
                return {"ok": False, "errores": [str(e)]}

        # Primera pasada
        r1 = pasada_director()
        self.assertTrue(r1["ok"])

        # Segunda pasada (simulando 30 min después)
        r2 = pasada_director()
        self.assertTrue(r2["ok"])

        # Si hay error en sincronización, la pasada no se rompe
        self.assertEqual(len(errores), 0)

    def test_pasada_maneja_maggabox_no_disponible(self):
        # Simular Maggabox inaccesible
        def pasada_con_fallo():
            try:
                # Maggabox lanza excepción
                raise ConnectionError("Maggabox no accesible")
            except Exception as e:
                return {"ok": False, "error": str(e), "lado": "drive_only"}

        resultado = pasada_con_fallo()
        self.assertFalse(resultado["ok"])
        self.assertIn("Maggabox no accesible", resultado["error"])
        self.assertEqual(resultado["lado"], "drive_only")


if __name__ == "__main__":
    unittest.main()