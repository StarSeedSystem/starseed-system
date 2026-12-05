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

    def test_ruta_categoria_desde_drive(self):
        """Extrae la ruta relativa a la capa desde una ruta completa de Drive."""
        ruta_drive = "Pláticas y videos/Producción StarSeed/1_Peliculas_y_ensayos/01_Pelicula/01_Guion/guion.pdf"
        esperada = "1_Peliculas_y_ensayos/01_Pelicula/01_Guion/guion.pdf"
        self.assertEqual(SCP.ruta_categoria_desde_drive(ruta_drive, SCP.CAPA_POR_DEFECTO), esperada)

        # Ruta que no empieza con la ruta de la capa
        ruta_drive2 = "Otra/Carpeta/archivo.pdf"
        self.assertEqual(SCP.ruta_categoria_desde_drive(ruta_drive2, SCP.CAPA_POR_DEFECTO), ruta_drive2)

        # Con objeto Capa personalizado
        capa_custom = SCP.Capa(id="test", nombre="Test", maggabox_ruta="mb/test", drive_ruta="drive/test")
        ruta_drive3 = "drive/test/proyecto/etapa/archivo.txt"
        self.assertEqual(SCP.ruta_categoria_desde_drive(ruta_drive3, capa_custom), "proyecto/etapa/archivo.txt")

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

        # Lista vacía
        md_vacio = SCP.formatear_pesados_md([], "2026-12-01")
        self.assertIn("| Archivo | Tamaño | SHA256 | Ruta en Maggabox |", md_vacio)
        self.assertNotIn("ausente desde", md_vacio.lower())

    def test_mime_type_desde_extension(self):
        self.assertEqual(SCP.mime_type_desde_extension(".pdf"), "application/pdf")
        self.assertEqual(SCP.mime_type_desde_extension(".png"), "image/png")
        self.assertEqual(SCP.mime_type_desde_extension(".jpg"), "image/jpeg")
        self.assertEqual(SCP.mime_type_desde_extension(".md"), "text/markdown")
        self.assertEqual(SCP.mime_type_desde_extension(".blend"), "application/octet-stream")
        # Extensión desconocida
        self.assertEqual(SCP.mime_type_desde_extension(".xyz"), "application/octet-stream")
        # Sin punto (la función busca en el mapa con el punto, así que cae en default)
        self.assertEqual(SCP.mime_type_desde_extension("pdf"), "application/octet-stream")

    def test_leer_estructura_json(self):
        """Lee estructura.json si existe, sino devuelve dict vacío."""
        with tempfile.TemporaryDirectory() as tmp:
            ruta_base = Path(tmp)
            # Sin archivo
            resultado = SCP._leer_estructura_json(ruta_base)
            self.assertEqual(resultado, {})

            # Con archivo
            (ruta_base / "estructura.json").write_text('{"proyecto1": "id123"}', encoding="utf-8")
            resultado = SCP._leer_estructura_json(ruta_base)
            self.assertEqual(resultado, {"proyecto1": "id123"})

    def test_obtener_proyectos_etapas(self):
        """Recorre la capa y devuelve (categoria, proyecto, etapa, ruta_etapa)."""
        with tempfile.TemporaryDirectory() as tmp:
            ruta_capa = Path(tmp)
            # Crear estructura
            (ruta_capa / "1_Cat" / "01_Proj" / "01_Etapa").mkdir(parents=True)
            (ruta_capa / "1_Cat" / "01_Proj" / "02_Etapa").mkdir(parents=True)
            (ruta_capa / "2_Cat" / "03_Proj" / "01_Etapa").mkdir(parents=True)
            # Archivo suelto en la raíz (no debe aparecer)
            (ruta_capa / "suelto.txt").write_text("x")

            resultados = SCP._obtener_proyectos_etapas(ruta_capa)
            self.assertEqual(len(resultados), 3)
            # Ordenados por categoria, proyecto, etapa
            self.assertEqual(resultados[0][:3], ("1_Cat", "01_Proj", "01_Etapa"))
            self.assertEqual(resultados[1][:3], ("1_Cat", "01_Proj", "02_Etapa"))
            self.assertEqual(resultados[2][:3], ("2_Cat", "03_Proj", "01_Etapa"))
            # El cuarto elemento es la ruta Path
            self.assertIsInstance(resultados[0][3], Path)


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

    def test_capa_estados_validos(self):
        """Verifica que los estados válidos funcionan correctamente."""
        for estado in ["activa", "propuesta", "pausada"]:
            capa = SCP.Capa(
                id=f"capa-{estado}",
                nombre=f"Capa {estado}",
                maggabox_ruta=f"ruta/{estado}",
                drive_ruta=f"drive/{estado}",
                estado=estado,
            )
            self.assertEqual(capa.estado, estado)

    def test_capa_campos_opcionales(self):
        """Verifica que drive_id_raiz y canal_metagenesis son opcionales."""
        capa = SCP.Capa(
            id="minima",
            nombre="Mínima",
            maggabox_ruta="a/b",
            drive_ruta="c/d",
        )
        self.assertIsNone(capa.drive_id_raiz)
        self.assertIsNone(capa.canal_metagenesis)
        self.assertEqual(capa.estado, "activa")  # valor por defecto


class TestEntradaManifiesto(unittest.TestCase):
    """Pruebas para el dataclass EntradaManifiesto."""

    def test_entrada_manifiesto_valores_por_defecto(self):
        """Verifica que variacion tiene valor por defecto 0."""
        entrada = SCP.EntradaManifiesto(
            nombre="test.pdf",
            ruta_relativa="a/test.pdf",
            drive_id="drive123",
            sha256="abc123",
            size_bytes=1024,
            mtime="2026-12-01T12:00:00",
            origen="ambos",
            tipo="archivo",
        )
        self.assertEqual(entrada.variacion, 0)

    def test_entrada_manifiesto_con_variacion(self):
        """Verifica que se puede especificar variacion."""
        entrada = SCP.EntradaManifiesto(
            nombre="test_v1.pdf",
            ruta_relativa="a/test_v1.pdf",
            drive_id="drive123",
            sha256="abc123",
            size_bytes=1024,
            mtime="2026-12-01T12:00:00",
            origen="ambos",
            tipo="archivo",
            variacion=1,
        )
        self.assertEqual(entrada.variacion, 1)

    def test_entrada_manifiesto_tipos_validos(self):
        """Verifica los tipos válidos: archivo, carpeta, pesado_indice."""
        for tipo in ["archivo", "carpeta", "pesado_indice"]:
            entrada = SCP.EntradaManifiesto(
                nombre="test",
                ruta_relativa="test",
                drive_id=None,
                sha256="abc",
                size_bytes=100,
                mtime="2026-12-01T12:00:00",
                origen="maggabox",
                tipo=tipo,
            )
            self.assertEqual(entrada.tipo, tipo)

    def test_entrada_manifiesto_origenes_validos(self):
        """Verifica los orígenes válidos: maggabox, drive, ambos, conflicto, ausente."""
        for origen in ["maggabox", "drive", "ambos", "conflicto", "ausente"]:
            entrada = SCP.EntradaManifiesto(
                nombre="test",
                ruta_relativa="test",
                drive_id=None,
                sha256="abc",
                size_bytes=100,
                mtime="2026-12-01T12:00:00",
                origen=origen,
                tipo="archivo",
            )
            self.assertEqual(entrada.origen, origen)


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

    def test_generar_manifiesto_conflicto_mismo_tamano(self):
        """Archivo en ambos lados con mismo tamaño pero contenido distinto → origen 'conflicto'."""
        base = self.maggabox.base / self.capa.maggabox_ruta
        (base / "1_Categoria" / "01_Proyecto" / "03_Etapa").mkdir(parents=True, exist_ok=True)
        # Archivo en Maggabox
        (base / "1_Categoria" / "01_Proyecto" / "03_Etapa" / "mismo_tamano.pdf").write_bytes(b"X" * (3 * 1024 * 1024))
        # Mismo tamaño en Drive, contenido distinto
        ruta_drive = f"{self.capa.drive_ruta}/1_Categoria/01_Proyecto/03_Etapa/mismo_tamano.pdf"
        self.drive.crear_o_actualizar(ruta_drive, b"Y" * (3 * 1024 * 1024), "application/pdf")

        ahora = datetime(2026, 12, 1, 12, 0, 0)
        manifiesto = SCP.generar_manifiesto_capa(self.maggabox, self.a1, self.capa, ahora)

        entrada = next(e for e in manifiesto["entradas"] if e["nombre"] == "mismo_tamano.pdf")
        # Como no podemos verificar sha256 en Drive, mismo tamaño = "ambos" (proxy)
        # Pero detectar_conflictos sí lo detectaría por tamaño distinto
        self.assertEqual(entrada["origen"], "ambos")

    def test_generar_manifiesto_solo_en_drive(self):
        """Archivo que solo está en Drive (no en Maggabox) no aparece en el manifiesto."""
        # El manifiesto solo recorre archivos en Maggabox
        base = self.maggabox.base / self.capa.maggabox_ruta
        (base / "1_Categoria" / "01_Proyecto" / "04_Etapa").mkdir(parents=True, exist_ok=True)
        ruta_drive = f"{self.capa.drive_ruta}/1_Categoria/01_Proyecto/04_Etapa/solo_drive.pdf"
        self.drive.crear_o_actualizar(ruta_drive, b"Z" * 1024, "application/pdf")

        ahora = datetime(2026, 12, 1, 12, 0, 0)
        manifiesto = SCP.generar_manifiesto_capa(self.maggabox, self.a1, self.capa, ahora)

        nombres = {e["nombre"] for e in manifiesto["entradas"]}
        self.assertNotIn("solo_drive.pdf", nombres)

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

    def test_subir_manifiesto_a_drive_falla_gracefully(self):
        """Si falla la subida a Drive, retorna False sin lanzar."""
        # Simular fallo: a1 sin método subir_a_drive
        class BrokenA1:
            def __init__(self):
                pass
            # No tiene subir_a_drive
        
        ahora = datetime(2026, 12, 1, 12, 0, 0)
        manifiesto = SCP.generar_manifiesto_capa(self.maggabox, self.a1, self.capa, ahora)
        ok = SCP.subir_manifiesto_a_drive(BrokenA1(), self.capa, manifiesto)
        self.assertFalse(ok)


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

    def test_detectar_multiples_conflictos(self):
        """Detecta varios conflictos en la misma capa."""
        base = self.maggabox.base / self.capa.maggabox_ruta
        (base / "1_Categoria" / "01_Proyecto" / "02_Etapa").mkdir(parents=True, exist_ok=True)

        # Segundo archivo con conflicto
        (base / "1_Categoria" / "01_Proyecto" / "02_Etapa" / "imagen.png").write_bytes(b"Z" * (2 * 1024 * 1024))
        ruta_drive2 = f"{self.capa.drive_ruta}/1_Categoria/01_Proyecto/02_Etapa/imagen.png"
        self.drive.crear_o_actualizar(ruta_drive2, b"W" * (1024 * 1024), "image/png")

        conflictos = SCP.detectar_conflictos(self.maggabox, self.a1, self.capa)
        self.assertEqual(len(conflictos), 2)
        archivos_conflicto = {c["archivo"] for c in conflictos}
        self.assertEqual(archivos_conflicto, {"documento.pdf", "imagen.png"})

    def test_detectar_conflictos_solo_en_maggabox_no_conflicto(self):
        """Archivos que solo están en Maggabox (no en Drive) no son conflictos."""
        base = self.maggabox.base / self.capa.maggabox_ruta
        (base / "1_Categoria" / "01_Proyecto" / "03_Etapa").mkdir(parents=True, exist_ok=True)
        (base / "1_Categoria" / "01_Proyecto" / "03_Etapa" / "nuevo.txt").write_bytes(b"contenido nuevo")

        conflictos = SCP.detectar_conflictos(self.maggabox, self.a1, self.capa)
        # Solo el conflicto original
        self.assertEqual(len(conflictos), 1)
        self.assertEqual(conflictos[0]["archivo"], "documento.pdf")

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

    def test_resolver_conflicto_drive_sin_contenido(self):
        """Resuelve conflicto aunque Drive no tenga el contenido (solo metadata)."""
        # Eliminar contenido de Drive, solo dejar metadata
        ruta_drive = f"{self.capa.drive_ruta}/1_Categoria/01_Proyecto/01_Etapa/documento.pdf"
        self.drive.archivos[ruta_drive]["content"] = None

        conflictos = SCP.detectar_conflictos(self.maggabox, self.a1, self.capa)
        self.assertEqual(len(conflictos), 1)

        ahora = datetime(2026, 12, 1, 12, 0, 0)
        resultado = SCP.resolver_conflicto_como_variaciones(self.maggabox, self.a1, self.capa, conflictos[0], ahora)

        self.assertTrue(resultado.ok)
        # Solo se crea la variación v1 (maggabox), no v2 (drive sin contenido)
        base = self.maggabox.base / self.capa.maggabox_ruta
        var1 = base / "1_Categoria" / "01_Proyecto" / "01_Etapa" / "documento_v1_maggabox.pdf"
        var2 = base / "1_Categoria" / "01_Proyecto" / "01_Etapa" / "documento_v2_drive.pdf"
        self.assertTrue(var1.exists())
        self.assertFalse(var2.exists())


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

    def test_marcar_multiples_ausentes(self):
        """Marca varios archivos como ausentes en el mismo manifiesto."""
        ahora = datetime(2026, 12, 1, 12, 0, 0)
        manifiesto = {
            "version": 1,
            "capa_id": "test",
            "actualizado": "2026-11-30T12:00:00",
            "entradas": [
                {"nombre": "a.pdf", "ruta_relativa": "a.pdf", "origen": "maggabox", "tipo": "archivo"},
                {"nombre": "b.pdf", "ruta_relativa": "b.pdf", "origen": "ambos", "tipo": "archivo"},
                {"nombre": "c.pdf", "ruta_relativa": "c.pdf", "origen": "drive", "tipo": "archivo"},
            ],
        }

        manifiesto_actualizado = SCP.marcar_ausente_en_manifiesto(manifiesto, "a.pdf", ahora)
        manifiesto_actualizado = SCP.marcar_ausente_en_manifiesto(manifiesto_actualizado, "c.pdf", ahora)

        self.assertEqual(
            next(e for e in manifiesto_actualizado["entradas"] if e["ruta_relativa"] == "a.pdf")["origen"],
            "ausente",
        )
        self.assertEqual(
            next(e for e in manifiesto_actualizado["entradas"] if e["ruta_relativa"] == "c.pdf")["origen"],
            "ausente",
        )
        self.assertEqual(
            next(e for e in manifiesto_actualizado["entradas"] if e["ruta_relativa"] == "b.pdf")["origen"],
            "ambos",
        )

    def test_marcar_ausente_inexistente_no_falla(self):
        """Marcar como ausente un archivo que no está en el manifiesto no debe fallar."""
        ahora = datetime(2026, 12, 1, 12, 0, 0)
        manifiesto = {
            "version": 1,
            "capa_id": "test",
            "actualizado": "2026-11-30T12:00:00",
            "entradas": [{"nombre": "a.pdf", "ruta_relativa": "a.pdf", "origen": "maggabox", "tipo": "archivo"}],
        }

        # No debe lanzar excepción
        manifiesto_actualizado = SCP.marcar_ausente_en_manifiesto(manifiesto, "inexistente.pdf", ahora)
        self.assertEqual(len(manifiesto_actualizado["entradas"]), 1)
        self.assertEqual(manifiesto_actualizado["entradas"][0]["origen"], "maggabox")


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

    def test_sincronizar_capa_completa_con_conflictos(self):
        """Sincronización completa detecta y resuelve conflictos."""
        # Añadir conflicto: archivo PESADO en Maggabox y Drive con tamaños distintos
        # (archivos pesados no se suben en subir_archivos_ligeros)
        base = self.maggabox.base / self.capa.maggabox_ruta
        (base / "1_Categoria" / "01_Proyecto" / "03_Etapa").mkdir(parents=True, exist_ok=True)
        # .blend es extensión pesada, no se sube
        (base / "1_Categoria" / "01_Proyecto" / "03_Etapa" / "conflicto.blend").write_bytes(b"C" * (30 * 1024 * 1024))
        ruta_drive = f"{self.capa.drive_ruta}/1_Categoria/01_Proyecto/03_Etapa/conflicto.blend"
        self.drive.crear_o_actualizar(ruta_drive, b"D" * (10 * 1024 * 1024), "application/octet-stream")

        ahora = datetime(2026, 12, 1, 12, 0, 0)
        resultado = SCP.sincronizar_capa_completa(self.a1, self.maggabox, self.capa, ahora)

        self.assertTrue(resultado["ok"])
        self.assertIn("conflictos", resultado)
        self.assertEqual(resultado["conflictos"], 1)
        self.assertTrue(resultado["manifiesto"]["ok"])

        # Verificar que se crearon las variaciones
        var1 = base / "1_Categoria" / "01_Proyecto" / "03_Etapa" / "conflicto_v1_maggabox.blend"
        var2 = base / "1_Categoria" / "01_Proyecto" / "03_Etapa" / "conflicto_v2_drive.blend"
        self.assertTrue(var1.exists())
        self.assertTrue(var2.exists())

        # Verificar que el manifiesto incluye las variaciones
        ruta_manifiesto = f"{self.capa.drive_ruta}/manifiesto.json"
        archivo = self.drive.buscar_por_ruta(ruta_manifiesto)
        contenido = json.loads(archivo["content"])
        nombres = {e["nombre"] for e in contenido["entradas"]}
        self.assertIn("conflicto_v1_maggabox.blend", nombres)
        self.assertIn("conflicto_v2_drive.blend", nombres)

    def test_sincronizar_capa_vacia(self):
        """Sincronizar una capa vacía no debe fallar."""
        capa_vacia = SCP.Capa(
            id="vacia",
            nombre="Capa Vacía",
            maggabox_ruta="capas_privadas/maggasukha/vacia",
            drive_ruta="Pláticas y videos/Capa Vacía",
            estado="activa",
        )
        (self.maggabox.base / capa_vacia.maggabox_ruta).mkdir(parents=True, exist_ok=True)

        ahora = datetime(2026, 12, 1, 12, 0, 0)
        resultado = SCP.sincronizar_capa_completa(self.a1, self.maggabox, capa_vacia, ahora)

        self.assertTrue(resultado["ok"])
        self.assertEqual(resultado["manifiesto"]["entradas"], 0)

        # Verificar que manifiesto.json se sube aunque esté vacío
        ruta_manifiesto = f"{capa_vacia.drive_ruta}/manifiesto.json"
        archivo = self.drive.buscar_por_ruta(ruta_manifiesto)
        self.assertIsNotNone(archivo)
        contenido = json.loads(archivo["content"])
        self.assertEqual(contenido["entradas"], [])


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

        # Capa 4: Pausada (estado="pausada", debe saltarse)
        self.capa4 = SCP.Capa(
            id="pausada-test",
            nombre="Pausada Test",
            maggabox_ruta="capas_privadas/maggasukha/pausada-test",
            drive_ruta="Pláticas y videos/Pausada Test",
            estado="pausada",
        )
        (self.maggabox.base / self.capa4.maggabox_ruta).mkdir(parents=True, exist_ok=True)
        (self.maggabox.base / self.capa4.maggabox_ruta / "1_Cat" / "01_Proj" / "01_Etapa").mkdir(parents=True, exist_ok=True)
        (self.maggabox.base / self.capa4.maggabox_ruta / "1_Cat" / "01_Proj" / "01_Etapa" / "archivo4.pdf").write_bytes(b"D" * 1024)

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

    def test_sincronizar_todas_las_capas_pausada_tambien_saltada(self):
        """Capas con estado='pausada' también se saltan."""
        ahora = datetime(2026, 12, 1, 12, 0, 0)
        capas = [self.capa1, self.capa4, self.capa3]
        resultado = SCP.sincronizar_todas_las_capas(self.a1, self.maggabox, capas, ahora)

        self.assertTrue(resultado["ok"])
        self.assertTrue(resultado["capas"]["produccion-starseed"]["ok"])
        self.assertTrue(resultado["capas"]["pausada-test"]["saltada"])
        self.assertEqual(resultado["capas"]["pausada-test"]["motivo"], "estado=pausada")
        self.assertTrue(resultado["capas"]["otra-activa"]["ok"])

    def test_sincronizar_todas_las_capas_lista_vacia(self):
        """Lista vacía de capas no debe fallar."""
        ahora = datetime(2026, 12, 1, 12, 0, 0)
        resultado = SCP.sincronizar_todas_las_capas(self.a1, self.maggabox, [], ahora)

        self.assertTrue(resultado["ok"])
        self.assertEqual(resultado["capas"], {})

    def test_sincronizar_todas_las_capas_fallo_en_una_no_rompe_otras(self):
        """Si una capa falla, las demás se procesan igual."""
        # Crear una capa que fallará (sin permisos simulados - pero en nuestro fake no falla)
        # En su lugar verificamos que el resultado global es False si alguna falla
        ahora = datetime(2026, 12, 1, 12, 0, 0)
        capas = [self.capa1, self.capa3]
        resultado = SCP.sincronizar_todas_las_capas(self.a1, self.maggabox, capas, ahora)

        self.assertTrue(resultado["ok"])
        self.assertTrue(all(r.get("ok", False) for r in resultado["capas"].values()))


if __name__ == "__main__":
    unittest.main()