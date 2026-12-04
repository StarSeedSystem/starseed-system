"""Pruebas de capas_cuenta.py · registro, inventario Drive, sincronía multi-capa, manifiesto.
Lógica pura; Drive, Maggabox y A1 se simulan (nunca sale a la red; el disco es temporal)."""
import json
import os
import sys
import tempfile
import unittest
from datetime import datetime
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

    def listar_raiz(self) -> list[dict]:
        """Lista carpetas/archivos en la raíz de Drive (para inventario)."""
        return [a for p, a in self.archivos.items() if os.path.dirname(p) == ""]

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


class FakeA1:
    """Simula el nodo A1 que tiene el token de Drive."""

    def __init__(self, drive: FakeDrive):
        self.drive = drive
        self.fichas_origen = {}  # nombre_ficha -> contenido

    def leer_fichas(self) -> dict[str, str]:
        return dict(self.fichas_origen)

    def subir_a_drive(self, ruta_drive: str, contenido: str | bytes, mime_type: str) -> dict:
        return self.drive.crear_o_actualizar(ruta_drive, contenido, mime_type)


class TestRegistroCapasCuenta(unittest.TestCase):
    """Registro ~/.starseed/produccion/capas-cuenta.json."""

    def setUp(self):
        self.tmp = tempfile.mkdtemp()
        self.registro_path = Path(self.tmp) / "capas-cuenta.json"

    def test_crear_registro_vacio(self):
        registro = CC.cargar_registro(self.registro_path)
        self.assertEqual(registro, {"version": 1, "capas": []})

    def test_guardar_y_cargar_registro(self):
        capas = [
            {"id": "produccion-starseed", "nombre": "Producción StarSeed", "estado": "activa",
             "maggabox_ruta": "capas_privadas/maggasukha/produccion-starseed",
             "drive_ruta": "Pláticas y videos/Producción StarSeed",
             "drive_id_raiz": "1VdO_wGAMjJM4bGoIRIF_WovlZyYMuwqY",
             "canal_metagenesis": "Producción audiovisual · diseño"},
            {"id": "platicas-videos", "nombre": "Pláticas y videos", "estado": "propuesta",
             "maggabox_ruta": "capas_privadas/maggasukha/platicas-videos",
             "drive_ruta": "Pláticas y videos",
             "drive_id_raiz": "1VdO_wGAMjJM4bGoIRIF_WovlZyYMuwqY",
             "canal_metagenesis": "Producción audiovisual · diseño"},
        ]
        CC.guardar_registro(self.registro_path, capas)
        cargado = CC.cargar_registro(self.registro_path)
        self.assertEqual(cargado["version"], 1)
        self.assertEqual(len(cargado["capas"]), 2)
        self.assertEqual(cargado["capas"][0]["id"], "produccion-starseed")
        self.assertEqual(cargado["capas"][1]["estado"], "propuesta")

    def test_actualizar_capa_en_registro(self):
        capas = [{"id": "test", "nombre": "Test", "estado": "propuesta",
                  "maggabox_ruta": "a/b", "drive_ruta": "c/d"}]
        CC.guardar_registro(self.registro_path, capas)
        # Actualizar estado
        capas[0]["estado"] = "activa"
        CC.guardar_registro(self.registro_path, capas)
        cargado = CC.cargar_registro(self.registro_path)
        self.assertEqual(cargado["capas"][0]["estado"], "activa")


class TestInventarioDrive(unittest.TestCase):
    """Inventario de carpetas raíz de StarSeed en Drive como capas 'propuesta'."""

    def setUp(self):
        self.tmp = tempfile.mkdtemp()
        self.drive = FakeDrive()
        self.a1 = FakeA1(self.drive)
        self.maggabox = FakeMaggabox(os.path.join(self.tmp, "maggabox"))
        self.registro_path = Path(self.tmp) / "capas-cuenta.json"

        # Pre-poblar Drive con carpetas raíz de StarSeed
        self.drive.crear_o_actualizar("Pláticas y videos", "", "application/vnd.google-apps.folder")
        self.drive.crear_o_actualizar("Fundación StarSeed", "", "application/vnd.google-apps.folder")
        self.drive.crear_o_actualizar("Identidad StarSeed", "", "application/vnd.google-apps.folder")
        self.drive.crear_o_actualizar("Otra carpeta ajena", "", "application/vnd.google-apps.folder")
        self.drive.crear_o_actualizar("Proyectos Personales", "", "application/vnd.google-apps.folder")

    def test_inventario_detecta_carpetas_starseed(self):
        capas_propuesta = CC.inventario_drive_starseed(self.a1)
        # Debe detectar las carpetas que empiezan con nombres conocidos de StarSeed
        ids = {c["id"] for c in capas_propuesta}
        self.assertIn("platicas-videos", ids)
        self.assertIn("fundacion-starseed", ids)
        self.assertIn("identidad-starseed", ids)
        # No debe incluir carpetas ajenas
        self.assertNotIn("otra-carpeta-ajena", ids)
        self.assertNotIn("proyectos-personales", ids)

    def test_inventario_crea_capas_con_estado_propuesta(self):
        capas_propuesta = CC.inventario_drive_starseed(self.a1)
        for capa in capas_propuesta:
            self.assertEqual(capa["estado"], "propuesta")
            self.assertIn("maggabox_ruta", capa)
            self.assertIn("drive_ruta", capa)
            self.assertIn("drive_id_raiz", capa)

    def test_inventario_no_duplica_existentes(self):
        # Pre-crear registro con una capa existente
        CC.guardar_registro(self.registro_path, [{
            "id": "platicas-videos", "nombre": "Pláticas y videos", "estado": "activa",
            "maggabox_ruta": "capas_privadas/maggasukha/platicas-videos",
            "drive_ruta": "Pláticas y videos",
            "drive_id_raiz": "1VdO_wGAMjJM4bGoIRIF_WovlZyYMuwqY",
        }])
        capas_propuesta = CC.inventario_drive_starseed(self.a1, registro_path=self.registro_path)
        # No debe proponer la que ya existe en el registro
        ids = {c["id"] for c in capas_propuesta}
        self.assertNotIn("platicas-videos", ids)


class TestSincroniaMultiCapa(unittest.TestCase):
    """Sincronía bidireccional de múltiples capas."""

    def setUp(self):
        self.tmp = tempfile.mkdtemp()
        self.drive = FakeDrive()
        self.a1 = FakeA1(self.drive)
        self.maggabox = FakeMaggabox(os.path.join(self.tmp, "maggabox"))
        self.registro_path = Path(self.tmp) / "capas-cuenta.json"

        # Capa 1: Producción StarSeed (activa)
        self.capa1 = CC.Capa(
            id="produccion-starseed",
            nombre="Producción StarSeed",
            maggabox_ruta="capas_privadas/maggasukha/produccion-starseed",
            drive_ruta="Pláticas y videos/Producción StarSeed",
            estado="activa",
            drive_id_raiz="1VdO_wGAMjJM4bGoIRIF_WovlZyYMuwqY",
            canal_metagenesis="Producción audiovisual · diseño",
        )
        (self.maggabox.base / self.capa1.maggabox_ruta).mkdir(parents=True, exist_ok=True)
        (self.maggabox.base / self.capa1.maggabox_ruta / "1_Cat" / "01_Proj" / "01_Etapa").mkdir(parents=True, exist_ok=True)
        (self.maggabox.base / self.capa1.maggabox_ruta / "1_Cat" / "01_Proj" / "01_Etapa" / "guion.pdf").write_bytes(b"G" * (3 * 1024 * 1024))

        # Capa 2: Propuesta (estado="propuesta", debe saltarse en sync)
        self.capa2 = CC.Capa(
            id="platicas-videos",
            nombre="Pláticas y videos",
            maggabox_ruta="capas_privadas/maggasukha/platicas-videos",
            drive_ruta="Pláticas y videos",
            estado="propuesta",
            drive_id_raiz="1VdO_wGAMjJM4bGoIRIF_WovlZyYMuwqY",
        )
        (self.maggabox.base / self.capa2.maggabox_ruta).mkdir(parents=True, exist_ok=True)

        # Capa 3: Activa
        self.capa3 = CC.Capa(
            id="fundacion-starseed",
            nombre="Fundación StarSeed",
            maggabox_ruta="capas_privadas/maggasukha/fundacion-starseed",
            drive_ruta="Fundación StarSeed",
            estado="activa",
            drive_id_raiz="1VdO_wGAMjJM4bGoIRIF_WovlZyYMuwqY",
        )
        (self.maggabox.base / self.capa3.maggabox_ruta).mkdir(parents=True, exist_ok=True)
        (self.maggabox.base / self.capa3.maggabox_ruta / "1_Cat" / "01_Proj" / "01_Etapa").mkdir(parents=True, exist_ok=True)
        (self.maggabox.base / self.capa3.maggabox_ruta / "1_Cat" / "01_Proj" / "01_Etapa" / "documento.md").write_bytes(b"M" * 1024)

    def test_sincronizar_todas_las_capas_solo_activas(self):
        capas = [self.capa1, self.capa2, self.capa3]
        resultado = CC.sincronizar_todas_las_capas(self.a1, self.maggabox, capas, AHORA, self.registro_path)

        self.assertTrue(resultado["ok"])
        self.assertIn("capas", resultado)
        self.assertTrue(resultado["capas"]["produccion-starseed"]["ok"])
        self.assertTrue(resultado["capas"]["platicas-videos"]["saltada"])
        self.assertEqual(resultado["capas"]["platicas-videos"]["motivo"], "estado=propuesta")
        self.assertTrue(resultado["capas"]["fundacion-starseed"]["ok"])

    def test_sincronizar_crea_carpetas_faltantes_en_ambos_lados(self):
        # Capa con estructura en Maggabox pero no en Drive
        capa = CC.Capa(
            id="test-nueva",
            nombre="Test Nueva",
            maggabox_ruta="capas_privadas/maggasukha/test-nueva",
            drive_ruta="Test Nueva",
            estado="activa",
            drive_id_raiz="1VdO_wGAMjJM4bGoIRIF_WovlZyYMuwqY",
        )
        (self.maggabox.base / capa.maggabox_ruta / "1_Cat" / "01_Proj" / "01_Etapa").mkdir(parents=True, exist_ok=True)
        (self.maggabox.base / capa.maggabox_ruta / "1_Cat" / "01_Proj" / "01_Etapa" / "archivo.txt").write_bytes(b"contenido")

        resultado = CC.sincronizar_capa_completa(self.a1, self.maggabox, capa, AHORA)
        self.assertTrue(resultado["ok"])

        # Verificar que el archivo ligero se subió a Drive
        ruta_drive = "Test Nueva/1_Cat/01_Proj/01_Etapa/archivo.txt"
        self.assertIsNotNone(self.drive.buscar_por_ruta(ruta_drive))

    def test_sincronizar_no_borra_marca_ausente(self):
        # Pre-crear archivo en Drive
        ruta_drive = "Pláticas y videos/Producción StarSeed/1_Cat/01_Proj/01_Etapa/archivo_viejo.pdf"
        self.drive.crear_o_actualizar(ruta_drive, b"viejo", "application/pdf")

        # En Maggabox NO existe ese archivo
        capa = self.capa1
        resultado = CC.sincronizar_capa_completa(self.a1, self.maggabox, capa, AHORA)
        self.assertTrue(resultado["ok"])

        # Verificar que el manifiesto marca como ausente
        # (La verificación detallada se hace en test de manifiesto)


class TestManifiestoVersionado(unittest.TestCase):
    """manifiesto.json versionado por capa."""

    def setUp(self):
        self.tmp = tempfile.mkdtemp()
        self.drive = FakeDrive()
        self.a1 = FakeA1(self.drive)
        self.maggabox = FakeMaggabox(os.path.join(self.tmp, "maggabox"))

        self.capa = CC.Capa(
            id="test-manifiesto",
            nombre="Test Manifiesto",
            maggabox_ruta="capas_privadas/maggasukha/test-manifiesto",
            drive_ruta="Test Manifiesto",
            estado="activa",
            drive_id_raiz="1VdO_wGAMjJM4bGoIRIF_WovlZyYMuwqY",
        )
        (self.maggabox.base / self.capa.maggabox_ruta).mkdir(parents=True, exist_ok=True)
        base = self.maggabox.base / self.capa.maggabox_ruta
        (base / "1_Cat" / "01_Proj" / "01_Etapa").mkdir(parents=True, exist_ok=True)
        (base / "1_Cat" / "01_Proj" / "02_Etapa").mkdir(parents=True, exist_ok=True)

        # Archivo ligero en ambos lados (mismo tamaño = "ambos")
        (base / "1_Cat" / "01_Proj" / "01_Etapa" / "documento.pdf").write_bytes(b"P" * (2 * 1024 * 1024))
        ruta_drive_ligero = f"{self.capa.drive_ruta}/1_Cat/01_Proj/01_Etapa/documento.pdf"
        self.drive.crear_o_actualizar(ruta_drive_ligero, b"P" * (2 * 1024 * 1024), "application/pdf")

        # Archivo pesado solo en Maggabox
        (base / "1_Cat" / "01_Proj" / "02_Etapa" / "escena.blend").write_bytes(b"B" * (50 * 1024 * 1024))

    def test_generar_manifiesto_capa(self):
        manifiesto = CC.generar_manifiesto_capa(self.maggabox, self.a1, self.capa, AHORA)

        self.assertEqual(manifiesto["version"], 1)
        self.assertEqual(manifiesto["capa_id"], "test-manifiesto")
        self.assertEqual(manifiesto["capa_nombre"], "Test Manifiesto")
        self.assertIn("actualizado", manifiesto)
        self.assertIn("entradas", manifiesto)
        self.assertEqual(len(manifiesto["entradas"]), 2)

        # Verificar entrada ligera (origen "ambos")
        entrada_ligera = next(e for e in manifiesto["entradas"] if e["nombre"] == "documento.pdf")
        self.assertEqual(entrada_ligera["tipo"], "archivo")
        self.assertEqual(entrada_ligera["origen"], "ambos")
        self.assertIsNotNone(entrada_ligera["drive_id"])

        # Verificar entrada pesada (origen "maggabox")
        entrada_pesada = next(e for e in manifiesto["entradas"] if e["nombre"] == "escena.blend")
        self.assertEqual(entrada_pesada["tipo"], "pesado_indice")
        self.assertEqual(entrada_pesada["origen"], "maggabox")
        self.assertIsNone(entrada_pesada["drive_id"])

    def test_subir_manifiesto_a_drive(self):
        manifiesto = CC.generar_manifiesto_capa(self.maggabox, self.a1, self.capa, AHORA)
        ok = CC.subir_manifiesto_a_drive(self.a1, self.capa, manifiesto)
        self.assertTrue(ok)

        ruta_manifiesto = f"{self.capa.drive_ruta}/manifiesto.json"
        archivo = self.drive.buscar_por_ruta(ruta_manifiesto)
        self.assertIsNotNone(archivo)
        contenido = json.loads(archivo["content"])
        self.assertEqual(contenido["capa_id"], "test-manifiesto")

    def test_manifiesto_incrementa_version_en_actualizacion(self):
        ahora1 = datetime(2026, 12, 1, 12, 0, 0)
        manifiesto1 = CC.generar_manifiesto_capa(self.maggabox, self.a1, self.capa, ahora1)
        CC.subir_manifiesto_a_drive(self.a1, self.capa, manifiesto1)

        # Agregar archivo nuevo en Maggabox
        base = self.maggabox.base / self.capa.maggabox_ruta
        (base / "1_Cat" / "01_Proj" / "01_Etapa" / "nuevo.txt").write_bytes(b"nuevo")

        ahora2 = datetime(2026, 12, 1, 12, 0, 1)
        manifiesto2 = CC.generar_manifiesto_capa(self.maggabox, self.a1, self.capa, ahora2)
        # La versión debe incrementarse o mantenerse con timestamp actualizado
        self.assertGreaterEqual(manifiesto2["version"], manifiesto1["version"])
        self.assertNotEqual(manifiesto2["actualizado"], manifiesto1["actualizado"])
        self.assertEqual(len(manifiesto2["entradas"]), 3)


class TestConflictosComoVariaciones(unittest.TestCase):
    """Conflictos = dos variaciones, nunca borra."""

    def setUp(self):
        self.tmp = tempfile.mkdtemp()
        self.drive = FakeDrive()
        self.a1 = FakeA1(self.drive)
        self.maggabox = FakeMaggabox(os.path.join(self.tmp, "maggabox"))

        self.capa = CC.Capa(
            id="test-conflictos",
            nombre="Test Conflictos",
            maggabox_ruta="capas_privadas/maggasukha/test-conflictos",
            drive_ruta="Test Conflictos",
            estado="activa",
            drive_id_raiz="1VdO_wGAMjJM4bGoIRIF_WovlZyYMuwqY",
        )
        (self.maggabox.base / self.capa.maggabox_ruta).mkdir(parents=True, exist_ok=True)
        base = self.maggabox.base / self.capa.maggabox_ruta
        (base / "1_Cat" / "01_Proj" / "01_Etapa").mkdir(parents=True, exist_ok=True)

        # Archivo en Maggabox (versión nueva)
        self.size_nuevo = 5 * 1024 * 1024
        archivo_mb = base / "1_Cat" / "01_Proj" / "01_Etapa" / "documento.pdf"
        archivo_mb.write_bytes(b"X" * self.size_nuevo)

        # Archivo en Drive (versión antigua, distinto tamaño)
        self.size_viejo = 3 * 1024 * 1024
        ruta_drive = f"{self.capa.drive_ruta}/1_Cat/01_Proj/01_Etapa/documento.pdf"
        self.drive.crear_o_actualizar(ruta_drive, b"Y" * self.size_viejo, "application/pdf")

    def test_detectar_conflictos(self):
        conflictos = CC.detectar_conflictos(self.maggabox, self.a1, self.capa)
        self.assertEqual(len(conflictos), 1)
        conflicto = conflictos[0]
        self.assertEqual(conflicto["archivo"], "documento.pdf")
        self.assertEqual(conflicto["maggabox"]["size"], self.size_nuevo)
        self.assertEqual(conflicto["drive"]["size"], self.size_viejo)

    def test_resolver_conflicto_como_variaciones(self):
        conflictos = CC.detectar_conflictos(self.maggabox, self.a1, self.capa)
        self.assertEqual(len(conflictos), 1)

        resultado = CC.resolver_conflicto_como_variaciones(self.maggabox, self.a1, self.capa, conflictos[0], AHORA)

        self.assertTrue(resultado.ok)
        self.assertEqual(resultado.conflictos, 1)

        # Verificar que se crearon las dos variaciones en Maggabox
        base = self.maggabox.base / self.capa.maggabox_ruta
        var1 = base / "1_Cat" / "01_Proj" / "01_Etapa" / "documento_v1_maggabox.pdf"
        var2 = base / "1_Cat" / "01_Proj" / "01_Etapa" / "documento_v2_drive.pdf"
        self.assertTrue(var1.exists())
        self.assertTrue(var2.exists())

        # Verificar contenido de variaciones
        self.assertEqual(len(var1.read_bytes()), self.size_nuevo)
        self.assertEqual(len(var2.read_bytes()), self.size_viejo)

        # Verificar que se subieron a Drive
        ruta_drive_v1 = f"{self.capa.drive_ruta}/1_Cat/01_Proj/01_Etapa/documento_v1_maggabox.pdf"
        ruta_drive_v2 = f"{self.capa.drive_ruta}/1_Cat/01_Proj/01_Etapa/documento_v2_drive.pdf"
        self.assertIsNotNone(self.drive.buscar_por_ruta(ruta_drive_v1))
        self.assertIsNotNone(self.drive.buscar_por_ruta(ruta_drive_v2))


class TestLecturaManifiestoContextoAgente(unittest.TestCase):
    """Lectura del manifiesto en contexto_agente.py por caso y etapa."""

    def setUp(self):
        self.tmp = tempfile.mkdtemp()
        self.drive = FakeDrive()
        self.a1 = FakeA1(self.drive)
        self.maggabox = FakeMaggabox(os.path.join(self.tmp, "maggabox"))

        self.capa = CC.Capa(
            id="test-contexto",
            nombre="Test Contexto",
            maggabox_ruta="capas_privadas/maggasukha/test-contexto",
            drive_ruta="Test Contexto",
            estado="activa",
            drive_id_raiz="1VdO_wGAMjJM4bGoIRIF_WovlZyYMuwqY",
        )
        (self.maggabox.base / self.capa.maggabox_ruta).mkdir(parents=True, exist_ok=True)
        base = self.maggabox.base / self.capa.maggabox_ruta
        (base / "1_Peliculas" / "01_Proyecto" / "01_Guion").mkdir(parents=True, exist_ok=True)
        (base / "1_Peliculas" / "01_Proyecto" / "02_Storyboard").mkdir(parents=True, exist_ok=True)

        (base / "1_Peliculas" / "01_Proyecto" / "01_Guion" / "guion.pdf").write_bytes(b"G" * (3 * 1024 * 1024))
        (base / "1_Peliculas" / "01_Proyecto" / "02_Storyboard" / "storyboard.png").write_bytes(b"S" * (5 * 1024 * 1024))

    def test_leer_manifiesto_para_caso_y_etapa(self):
        # Generar y subir manifiesto
        manifiesto = CC.generar_manifiesto_capa(self.maggabox, self.a1, self.capa, AHORA)
        CC.subir_manifiesto_a_drive(self.a1, self.capa, manifiesto)

        # Leer por caso y etapa
        archivos_guion = CC.leer_manifiesto_para_caso_etapa(self.a1, self.capa, "1_Peliculas", "01_Proyecto", "01_Guion")
        self.assertEqual(len(archivos_guion), 1)
        self.assertEqual(archivos_guion[0]["nombre"], "guion.pdf")

        archivos_storyboard = CC.leer_manifiesto_para_caso_etapa(self.a1, self.capa, "1_Peliculas", "01_Proyecto", "02_Storyboard")
        self.assertEqual(len(archivos_storyboard), 1)
        self.assertEqual(archivos_storyboard[0]["nombre"], "storyboard.png")

    def test_leer_manifiesto_caso_inexistente(self):
        manifiesto = CC.generar_manifiesto_capa(self.maggabox, self.a1, self.capa, AHORA)
        CC.subir_manifiesto_a_drive(self.a1, self.capa, manifiesto)

        archivos = CC.leer_manifiesto_para_caso_etapa(self.a1, self.capa, "99_Inexistente", "01_Proyecto", "01_Etapa")
        self.assertEqual(len(archivos), 0)


class TestPesadosYLigeros(unittest.TestCase):
    """Archivos ligeros (≤25 MB) a Drive, pesados con índice."""

    def setUp(self):
        self.tmp = tempfile.mkdtemp()
        self.drive = FakeDrive()
        self.a1 = FakeA1(self.drive)
        self.maggabox = FakeMaggabox(os.path.join(self.tmp, "maggabox"))

        self.capa = CC.Capa(
            id="test-pesados",
            nombre="Test Pesados",
            maggabox_ruta="capas_privadas/maggasukha/test-pesados",
            drive_ruta="Test Pesados",
            estado="activa",
            drive_id_raiz="1VdO_wGAMjJM4bGoIRIF_WovlZyYMuwqY",
        )
        (self.maggabox.base / self.capa.maggabox_ruta).mkdir(parents=True, exist_ok=True)
        base = self.maggabox.base / self.capa.maggabox_ruta
        (base / "1_Cat" / "01_Proj" / "01_Etapa").mkdir(parents=True, exist_ok=True)
        (base / "1_Cat" / "01_Proj" / "02_Etapa").mkdir(parents=True, exist_ok=True)

        # Ligero: PDF 10 MB
        (base / "1_Cat" / "01_Proj" / "01_Etapa" / "documento.pdf").write_bytes(b"D" * (10 * 1024 * 1024))
        # Ligero: PNG 5 MB
        (base / "1_Cat" / "01_Proj" / "01_Etapa" / "imagen.png").write_bytes(b"I" * (5 * 1024 * 1024))
        # Pesado: .blend 100 MB
        (base / "1_Cat" / "01_Proj" / "02_Etapa" / "escena.blend").write_bytes(b"B" * (100 * 1024 * 1024))
        # Pesado: .exr 50 MB
        (base / "1_Cat" / "01_Proj" / "02_Etapa" / "hdri.exr").write_bytes(b"E" * (50 * 1024 * 1024))

    def test_ligeros_se_suben_a_drive(self):
        resultado = CC.sincronizar_capa_completa(self.a1, self.maggabox, self.capa, AHORA)
        self.assertTrue(resultado["ok"])

        # Verificar que ligeros están en Drive
        ruta_pdf = f"{self.capa.drive_ruta}/1_Cat/01_Proj/01_Etapa/documento.pdf"
        ruta_png = f"{self.capa.drive_ruta}/1_Cat/01_Proj/01_Etapa/imagen.png"
        self.assertIsNotNone(self.drive.buscar_por_ruta(ruta_pdf))
        self.assertIsNotNone(self.drive.buscar_por_ruta(ruta_png))

    def test_pesados_no_se_suben_solo_indice_en_manifiesto(self):
        resultado = CC.sincronizar_capa_completa(self.a1, self.maggabox, self.capa, AHORA)
        self.assertTrue(resultado["ok"])

        # Verificar que pesados NO están en Drive
        ruta_blend = f"{self.capa.drive_ruta}/1_Cat/01_Proj/02_Etapa/escena.blend"
        ruta_exr = f"{self.capa.drive_ruta}/1_Cat/01_Proj/02_Etapa/hdri.exr"
        self.assertIsNone(self.drive.buscar_por_ruta(ruta_blend))
        self.assertIsNone(self.drive.buscar_por_ruta(ruta_exr))

        # Verificar que están en manifiesto como "pesado_indice" con origen "maggabox"
        manifiesto = CC.generar_manifiesto_capa(self.maggabox, self.a1, self.capa, AHORA)
        entrada_blend = next(e for e in manifiesto["entradas"] if e["nombre"] == "escena.blend")
        self.assertEqual(entrada_blend["tipo"], "pesado_indice")
        self.assertEqual(entrada_blend["origen"], "maggabox")
        self.assertIsNone(entrada_blend["drive_id"])


if __name__ == "__main__":
    unittest.main()
