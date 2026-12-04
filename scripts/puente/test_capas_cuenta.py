"""Pruebas de capas_cuenta.py (BIB1201C).
Lógica pura; Drive, Maggabox y A1 se simulan (nunca sale a la red; el disco es temporal)."""
import json
import os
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
import sincronizar_capa_personal as SCP  # noqa: E402


AHORA = datetime(2026, 12, 1, 12, 0, 0)
AHORA_TS = AHORA.timestamp()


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
        nombre = os.path.basename(ruta)
        if existe:
            existe["content"] = contenido
            existe["mimeType"] = mime_type
            existe["size"] = len(contenido) if isinstance(contenido, (str, bytes)) else 0
            existe["modifiedTime"] = ahora_iso
            return existe
        nuevo = {
            "id": self._nuevo_id(),
            "path": ruta,
            "name": nombre,
            "content": contenido,
            "mimeType": mime_type,
            "size": len(contenido) if isinstance(contenido, (str, bytes)) else 0,
            "createdTime": ahora_iso,
            "modifiedTime": ahora_iso,
        }
        self.archivos[ruta] = nuevo
        return nuevo

    def listar_carpeta(self, ruta_padre: str) -> list[dict]:
        # Para simular listar por ID, buscamos por path del padre
        # En tests usamos rutas simples
        return [a for p, a in self.archivos.items() if os.path.dirname(p) == ruta_padre]

    def listar_por_id_padre(self, id_padre: str) -> list[dict]:
        # Buscar carpeta padre por ID y listar hijos
        padre = None
        for a in self.archivos.values():
            if a.get("id") == id_padre:
                padre = a
                break
        if not padre:
            return []
        ruta_padre = padre.get("path", "")
        return [a for p, a in self.archivos.items() if os.path.dirname(p) == ruta_padre]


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
        self.fichas_origen = {}

    def leer_fichas(self) -> dict[str, str]:
        return dict(self.fichas_origen)

    def subir_a_drive(self, ruta_drive: str, contenido: str | bytes, mime_type: str) -> dict:
        return self.drive.crear_o_actualizar(ruta_drive, contenido, mime_type)


class TestRegistroCapas(unittest.TestCase):
    """Pruebas del registro de capas (capas-cuenta.json)."""

    def setUp(self):
        self.tmp = tempfile.mkdtemp()
        # Parchear REGISTRO_RUTA y ULTIMA_SINCRONIA_RUTA
        self.registro_original = CC.REGISTRO_RUTA
        self.ultima_original = CC.ULTIMA_SINCRONIA_RUTA
        CC.REGISTRO_RUTA = Path(self.tmp) / "capas-cuenta.json"
        CC.ULTIMA_SINCRONIA_RUTA = Path(self.tmp) / "ultima-sincronia-capas.json"

    def tearDown(self):
        CC.REGISTRO_RUTA = self.registro_original
        CC.ULTIMA_SINCRONIA_RUTA = self.ultima_original

    def test_cargar_registro_vacio(self):
        capas = CC.cargar_registro()
        self.assertEqual(capas, {})

    def test_registrar_y_obtener_capa(self):
        capa = CC.CapaCuenta(
            id="test-capa",
            nombre="Test Capa",
            maggabox_ruta="capas_privadas/maggasukha/test-capa",
            drive_ruta="Pláticas y videos/Test Capa",
            estado="activa",
        )
        registrada = CC.registrar_capa(capa)
        self.assertEqual(registrada.id, "test-capa")
        self.assertEqual(registrada.creada_en, registrada.actualizada_en)

        obtenida = CC.obtener_capa("test-capa")
        self.assertIsNotNone(obtenida)
        self.assertEqual(obtenida.nombre, "Test Capa")

    def test_listar_capas_filtrado_estado(self):
        CC.registrar_capa(CC.CapaCuenta(id="a1", nombre="A1", maggabox_ruta="a", drive_ruta="b", estado="activa"))
        CC.registrar_capa(CC.CapaCuenta(id="p1", nombre="P1", maggabox_ruta="a", drive_ruta="b", estado="propuesta"))
        CC.registrar_capa(CC.CapaCuenta(id="p2", nombre="P2", maggabox_ruta="a", drive_ruta="b", estado="pausada"))

        activas = CC.listar_capas(estado="activa")
        self.assertEqual(len(activas), 1)
        self.assertEqual(activas[0].id, "a1")

        propuesta = CC.listar_capas(estado="propuesta")
        self.assertEqual(len(propuesta), 1)

    def test_capa_por_defecto(self):
        defecto = CC.capa_por_defecto()
        self.assertEqual(defecto.id, "produccion-starseed")
        self.assertEqual(defecto.nombre, "Producción StarSeed")
        self.assertEqual(defecto.estado, "activa")
        self.assertEqual(defecto.drive_id_raiz, "1VdO_wGAMjJM4bGoIRIF_WovlZyYMuwqY")

    def test_inicializar_registro_si_vacio(self):
        capas = CC.inicializar_registro_si_vacio()
        self.assertIn("produccion-starseed", capas)
        self.assertEqual(capas["produccion-starseed"].estado, "activa")

    def test_actualizar_capa_existente_mantiene_creada_en(self):
        capa1 = CC.CapaCuenta(id="test", nombre="Test", maggabox_ruta="a", drive_ruta="b", estado="activa")
        CC.registrar_capa(capa1)
        time.sleep(0.01)  # asegurar timestamp distinto
        capa2 = CC.CapaCuenta(id="test", nombre="Test Actualizado", maggabox_ruta="a", drive_ruta="b", estado="propuesta")
        CC.registrar_capa(capa2)

        obtenida = CC.obtener_capa("test")
        self.assertEqual(obtenida.nombre, "Test Actualizado")
        self.assertEqual(obtenida.estado, "propuesta")
        self.assertEqual(obtenida.creada_en, capa1.creada_en)
        self.assertNotEqual(obtenida.actualizada_en, capa1.actualizada_en)


class TestInventarioDrive(unittest.TestCase):
    """Pruebas de inventario de carpetas raíz en Drive."""

    def setUp(self):
        self.drive = FakeDrive()
        self.a1 = FakeA1(self.drive)

        # Crear estructura: "Pláticas y videos" con subcarpetas
        raiz = self.drive.crear_o_actualizar(
            "Pláticas y videos",
            "",
            "application/vnd.google-apps.folder"
        )
        raiz_id = raiz["id"]

        # Subcarpeta 1: Producción StarSeed (ya existe en registro)
        self.drive.crear_o_actualizar(
            "Pláticas y videos/Producción StarSeed",
            "",
            "application/vnd.google-apps.folder"
        )

        # Subcarpeta 2: Pláticas y videos (nueva)
        self.drive.crear_o_actualizar(
            "Pláticas y videos/Pláticas y videos",
            "",
            "application/vnd.google-apps.folder"
        )

        # Subcarpeta 3: Fundación StarSeed (nueva)
        self.drive.crear_o_actualizar(
            "Pláticas y videos/Fundación StarSeed",
            "",
            "application/vnd.google-apps.folder"
        )

        # Archivo suelto en raíz (no debe aparecer en inventario)
        self.drive.crear_o_actualizar(
            "Pláticas y videos/archivo_suelto.txt",
            "contenido",
            "text/plain"
        )

    def test_inventario_drive_raiz(self):
        inventario = CC.inventario_drive_raiz(self.a1)
        # Debe devolver solo carpetas (3), no archivos
        nombres = {item["nombre"] for item in inventario}
        self.assertIn("Producción StarSeed", nombres)
        self.assertIn("Pláticas y videos", nombres)
        self.assertIn("Fundación StarSeed", nombres)
        self.assertEqual(len(inventario), 3)

    def test_detectar_nuevas_capas_propuesta(self):
        # Registro con solo capa por defecto
        capas_existentes = {
            "produccion-starseed": CC.CapaCuenta(
                id="produccion-starseed",
                nombre="Producción StarSeed",
                maggabox_ruta="capas_privadas/maggasukha/produccion-starseed",
                drive_ruta="Pláticas y videos/Producción StarSeed",
                estado="activa",
            )
        }

        nuevas = CC.detectar_nuevas_capas_propuesta(self.a1, capas_existentes)
        # Debe detectar 2 nuevas: "Pláticas y videos" y "Fundación StarSeed"
        self.assertEqual(len(nuevas), 2)
        ids = {n.id for n in nuevas}
        self.assertIn("platicas-y-videos", ids)
        self.assertIn("fundacion-starseed", ids)

        for n in nuevas:
            self.assertEqual(n.estado, "propuesta")
            self.assertIsNotNone(n.drive_id_raiz)
            self.assertTrue(n.maggabox_ruta.startswith("capas_privadas/maggasukha/"))

    def test_sincronizar_inventario_con_registro(self):
        # Registro vacío
        CC.REGISTRO_RUTA = Path(tempfile.mkdtemp()) / "capas-cuenta.json"
        CC.ULTIMA_SINCRONIA_RUTA = Path(tempfile.mkdtemp()) / "ultima-sincronia-capas.json"

        resultado = CC.sincronizar_inventario_con_registro(self.a1)

        self.assertTrue(resultado["ok"])
        self.assertEqual(resultado["total_capas"], 3)  # 1 por defecto + 2 nuevas
        self.assertIn("platicas-y-videos", resultado["nuevas_propuesta"])
        self.assertIn("fundacion-starseed", resultado["nuevas_propuesta"])

        # Verificar que están registradas
        capas = CC.cargar_registro()
        self.assertEqual(len(capas), 3)
        self.assertEqual(capas["platicas-y-videos"].estado, "propuesta")


class TestSincroniaCapa(unittest.TestCase):
    """Pruebas de sincronía de una capa individual."""

    def setUp(self):
        self.tmp = tempfile.mkdtemp()
        self.maggabox = FakeMaggabox(os.path.join(self.tmp, "maggabox"))
        self.drive = FakeDrive()
        self.a1 = FakeA1(self.drive)

        # Capa de prueba
        self.capa = CC.CapaCuenta(
            id="test-capa",
            nombre="Test Capa",
            maggabox_ruta="capas_privadas/maggasukha/test-capa",
            drive_ruta="Pláticas y videos/Test Capa",
            estado="activa",
        )

        # Estructura en Maggabox
        base = self.maggabox.base / self.capa.maggabox_ruta
        (base / "1_Categoria" / "01_Proyecto" / "01_Etapa").mkdir(parents=True, exist_ok=True)
        (base / "1_Categoria" / "01_Proyecto" / "02_Etapa").mkdir(parents=True, exist_ok=True)

        # Archivo ligero
        (base / "1_Categoria" / "01_Proyecto" / "01_Etapa" / "documento.pdf").write_bytes(b"P" * (2 * 1024 * 1024))
        # Archivo pesado
        (base / "1_Categoria" / "01_Proyecto" / "02_Etapa" / "escena.blend").write_bytes(b"B" * (50 * 1024 * 1024))

    def test_sincronizar_capa_crea_manifiesto(self):
        resultado = CC.sincronizar_capa(self.a1, self.maggabox, self.capa, AHORA)

        self.assertTrue(resultado["ok"])
        self.assertIn("manifiesto", resultado)
        self.assertTrue(resultado["manifiesto"]["ok"])
        self.assertEqual(resultado["manifiesto"]["entradas"], 2)

        # Verificar manifiesto en Drive
        ruta_manifiesto = f"{self.capa.drive_ruta}/manifiesto.json"
        archivo = self.drive.buscar_por_ruta(ruta_manifiesto)
        self.assertIsNotNone(archivo)
        contenido = json.loads(archivo["content"])
        self.assertEqual(contenido["capa_id"], "test-capa")
        self.assertEqual(len(contenido["entradas"]), 2)

    def test_sincronizar_capa_actualiza_registro_timestamp(self):
        # Registrar capa primero
        CC.REGISTRO_RUTA = Path(tempfile.mkdtemp()) / "capas-cuenta.json"
        CC.ULTIMA_SINCRONIA_RUTA = Path(tempfile.mkdtemp()) / "ultima-sincronia-capas.json"
        CC.registrar_capa(self.capa)

        original_actualizada = CC.obtener_capa("test-capa").actualizada_en

        CC.sincronizar_capa(self.a1, self.maggabox, self.capa, AHORA)

        actualizada = CC.obtener_capa("test-capa").actualizada_en
        self.assertNotEqual(actualizada, original_actualizada)


class TestSincroniaTodasCapas(unittest.TestCase):
    """Pruebas de sincronía de múltiples capas."""

    def setUp(self):
        self.tmp = tempfile.mkdtemp()
        self.maggabox = FakeMaggabox(os.path.join(self.tmp, "maggabox"))
        self.drive = FakeDrive()
        self.a1 = FakeA1(self.drive)

        CC.REGISTRO_RUTA = Path(tempfile.mkdtemp()) / "capas-cuenta.json"
        CC.ULTIMA_SINCRONIA_RUTA = Path(tempfile.mkdtemp()) / "ultima-sincronia-capas.json"

        # Capa 1: activa
        self.capa1 = CC.CapaCuenta(
            id="capa-activa-1",
            nombre="Capa Activa 1",
            maggabox_ruta="capas_privadas/maggasukha/capa-activa-1",
            drive_ruta="Pláticas y videos/Capa Activa 1",
            estado="activa",
        )
        (self.maggabox.base / self.capa1.maggabox_ruta / "1_Cat" / "01_Proj" / "01_Etapa").mkdir(parents=True, exist_ok=True)
        (self.maggabox.base / self.capa1.maggabox_ruta / "1_Cat" / "01_Proj" / "01_Etapa" / "archivo1.pdf").write_bytes(b"A" * 1024)

        # Capa 2: propuesta (debe saltarse)
        self.capa2 = CC.CapaCuenta(
            id="capa-propuesta",
            nombre="Capa Propuesta",
            maggabox_ruta="capas_privadas/maggasukha/capa-propuesta",
            drive_ruta="Pláticas y videos/Capa Propuesta",
            estado="propuesta",
        )
        (self.maggabox.base / self.capa2.maggabox_ruta / "1_Cat" / "01_Proj" / "01_Etapa").mkdir(parents=True, exist_ok=True)
        (self.maggabox.base / self.capa2.maggabox_ruta / "1_Cat" / "01_Proj" / "01_Etapa" / "archivo2.pdf").write_bytes(b"B" * 1024)

        # Capa 3: activa
        self.capa3 = CC.CapaCuenta(
            id="capa-activa-2",
            nombre="Capa Activa 2",
            maggabox_ruta="capas_privadas/maggasukha/capa-activa-2",
            drive_ruta="Pláticas y videos/Capa Activa 2",
            estado="activa",
        )
        (self.maggabox.base / self.capa3.maggabox_ruta / "1_Cat" / "01_Proj" / "01_Etapa").mkdir(parents=True, exist_ok=True)
        (self.maggabox.base / self.capa3.maggabox_ruta / "1_Cat" / "01_Proj" / "01_Etapa" / "archivo3.pdf").write_bytes(b"C" * 1024)

        CC.registrar_capa(self.capa1)
        CC.registrar_capa(self.capa2)
        CC.registrar_capa(self.capa3)

    def test_sincronizar_todas_las_capas_activas_solo_activas(self):
        resultado = CC.sincronizar_todas_las_capas_activas(self.a1, self.maggabox, AHORA)

        self.assertTrue(resultado["ok"])
        self.assertIn("capa-activa-1", resultado["capas"])
        self.assertIn("capa-activa-2", resultado["capas"])
        self.assertNotIn("capa-propuesta", resultado["capas"])

        self.assertTrue(resultado["capas"]["capa-activa-1"]["ok"])
        self.assertTrue(resultado["capas"]["capa-activa-2"]["ok"])


class TestManifiestoParaContexto(unittest.TestCase):
    """Pruebas de lectura de manifiesto para contexto_agente."""

    def setUp(self):
        self.tmp = tempfile.mkdtemp()
        self.maggabox = FakeMaggabox(os.path.join(self.tmp, "maggabox"))
        self.drive = FakeDrive()
        self.a1 = FakeA1(self.drive)

        self.capa = CC.CapaCuenta(
            id="test-capa",
            nombre="Test Capa",
            maggabox_ruta="capas_privadas/maggasukha/test-capa",
            drive_ruta="Pláticas y videos/Test Capa",
            estado="activa",
        )

        base = self.maggabox.base / self.capa.maggabox_ruta
        (base / "1_Peliculas" / "01_Pelicula" / "01_Guion").mkdir(parents=True, exist_ok=True)
        (base / "1_Peliculas" / "01_Pelicula" / "02_Storyboard").mkdir(parents=True, exist_ok=True)
        (base / "2_Series" / "01_Serie" / "01_Guion").mkdir(parents=True, exist_ok=True)

        (base / "1_Peliculas" / "01_Pelicula" / "01_Guion" / "guion.pdf").write_bytes(b"G" * 1024)
        (base / "1_Peliculas" / "01_Pelicula" / "01_Guion" / "notas.md").write_bytes(b"N" * 1024)
        (base / "1_Peliculas" / "01_Pelicula" / "02_Storyboard" / "escena1.png").write_bytes(b"I" * 1024)
        (base / "2_Series" / "01_Serie" / "01_Guion" / "biblia.pdf").write_bytes(b"B" * 1024)

        CC.sincronizar_capa(self.a1, self.maggabox, self.capa, AHORA)

    def test_obtener_archivos_por_etapa(self):
        # Leer manifiesto de Drive
        ruta_manifiesto = f"{self.capa.drive_ruta}/manifiesto.json"
        archivo = self.drive.buscar_por_ruta(ruta_manifiesto)
        manifiesto = json.loads(archivo["content"])

        archivos = CC.obtener_archivos_por_etapa(manifiesto, "1_Peliculas", "01_Pelicula", "01_Guion")
        self.assertEqual(len(archivos), 2)
        nombres = {a["nombre"] for a in archivos}
        self.assertIn("guion.pdf", nombres)
        self.assertIn("notas.md", nombres)

    def test_obtener_resumen_capa_para_contexto(self):
        # Simular lectura de manifiesto (parchear leer_manifiesto_capa)
        def fake_leer_manifiesto(capa_id):
            ruta_manifiesto = f"{self.capa.drive_ruta}/manifiesto.json"
            archivo = self.drive.buscar_por_ruta(ruta_manifiesto)
            return json.loads(archivo["content"])

        original_leer = CC.leer_manifiesto_capa
        CC.leer_manifiesto_capa = fake_leer_manifiesto
        try:
            resumen = CC.obtener_resumen_capa_para_contexto("test-capa")

            self.assertEqual(resumen["capa_id"], "test-capa")
            self.assertEqual(resumen["total_entradas"], 4)
            self.assertEqual(len(resumen["proyectos"]), 2)

            # Verificar estructura de proyectos
            peliculas = next(p for p in resumen["proyectos"] if p["proyecto"] == "01_Pelicula")
            self.assertEqual(peliculas["categoria"], "1_Peliculas")
            self.assertEqual(len(peliculas["etapas"]), 2)

            guion_etapa = next(e for e in peliculas["etapas"] if e["nombre"] == "01_Guion")
            self.assertEqual(guion_etapa["archivos_count"], 2)

            storyboard_etapa = next(e for e in peliculas["etapas"] if e["nombre"] == "02_Storyboard")
            self.assertEqual(storyboard_etapa["archivos_count"], 1)
        finally:
            CC.leer_manifiesto_capa = original_leer


class TestPasadaSincronia(unittest.TestCase):
    """Pruebas de la pasada periódica (cada 30 min)."""

    def setUp(self):
        self.tmp = tempfile.mkdtemp()
        CC.REGISTRO_RUTA = Path(self.tmp) / "capas-cuenta.json"
        CC.ULTIMA_SINCRONIA_RUTA = Path(self.tmp) / "ultima-sincronia-capas.json"

        self.maggabox = FakeMaggabox(os.path.join(self.tmp, "maggabox"))
        self.drive = FakeDrive()
        self.a1 = FakeA1(self.drive)

        self.capa = CC.CapaCuenta(
            id="test-capa",
            nombre="Test Capa",
            maggabox_ruta="capas_privadas/maggasukha/test-capa",
            drive_ruta="Pláticas y videos/Test Capa",
            estado="activa",
        )
        (self.maggabox.base / self.capa.maggabox_ruta / "1_Cat" / "01_Proj" / "01_Etapa").mkdir(parents=True, exist_ok=True)
        (self.maggabox.base / self.capa.maggabox_ruta / "1_Cat" / "01_Proj" / "01_Etapa" / "archivo.pdf").write_bytes(b"A" * 1024)

        CC.registrar_capa(self.capa)

    def test_pasada_sincronia_primera_vez(self):
        """Primera pasada: debe ejecutarse aunque no haya timestamp previo."""
        resultado = CC.pasada_sincronia_capas(self.a1, self.maggabox, AHORA, AHORA_TS, forzar=True)

        self.assertTrue(resultado["ok"])
        self.assertFalse(resultado["saltada"])
        self.assertIn("test-capa", resultado["capas"])

        # Verificar que se guardó timestamp
        self.assertTrue(CC.ULTIMA_SINCRONIA_RUTA.exists())
        with open(CC.ULTIMA_SINCRONIA_RUTA, encoding="utf-8") as f:
            data = json.load(f)
        self.assertAlmostEqual(data["ultima_sincronia_ts"], AHORA_TS, delta=1)

    def test_pasada_sincronia_salta_si_no_toca(self):
        """Segunda pasada inmediata: debe saltarse (intervalo no cumplido)."""
        # Primera pasada
        CC.pasada_sincronia_capas(self.a1, self.maggabox, AHORA, AHORA_TS, forzar=True)

        # Segunda pasada inmediata (sin forzar)
        resultado = CC.pasada_sincronia_capas(self.a1, self.maggabox, AHORA, AHORA_TS, forzar=False)

        self.assertTrue(resultado["ok"])
        self.assertTrue(resultado["saltada"])
        self.assertEqual(resultado["motivo"], "intervalo no cumplido (30 min)")

    def test_pasada_sincronia_ejecuta_despues_de_30_min(self):
        """Pasada después de 30 min: debe ejecutarse."""
        # Primera pasada
        CC.pasada_sincronia_capas(self.a1, self.maggabox, AHORA, AHORA_TS, forzar=True)

        # Pasada 31 minutos después
        despues_31min = AHORA_TS + 31 * 60
        despues_dt = datetime.fromtimestamp(despues_31min)

        resultado = CC.pasada_sincronia_capas(self.a1, self.maggabox, despues_dt, despues_31min, forzar=False)

        self.assertTrue(resultado["ok"])
        self.assertFalse(resultado["saltada"])

    def test_pasada_sincronia_sin_a1_maggabox_devuelve_error(self):
        """Sin a1/maggabox inyectados: devuelve error controlado, no lanza."""
        resultado = CC.pasada_sincronia_capas(None, None, AHORA, AHORA_TS, forzar=True)

        self.assertFalse(resultado["ok"])
        self.assertFalse(resultado["saltada"])
        self.assertIn("requeridos", resultado["error"])

    def test_pasada_sincronia_excepcion_no_frena(self):
        """Si ocurre excepción, se captura y devuelve error, no lanza."""
        # Inyectar a1 que lanza excepción en drive.buscar_por_ruta
        class BadA1:
            def __init__(self):
                class BadDrive:
                    def buscar_por_ruta(self, ruta):
                        raise RuntimeError("Error simulado")
                    def listar_carpeta(self, ruta):
                        raise RuntimeError("Error simulado")
                    def crear_o_actualizar(self, *args, **kwargs):
                        raise RuntimeError("Error simulado")
                self.drive = BadDrive()
                self.fichas_origen = {}

        bad_a1 = BadA1()

        resultado = CC.pasada_sincronia_capas(bad_a1, self.maggabox, AHORA, AHORA_TS, forzar=True)

        self.assertFalse(resultado["ok"])
        self.assertFalse(resultado["saltada"])
        self.assertIn("Error simulado", resultado["error"])
        # No debe haber lanzado excepción


class TestCapaToSCP(unittest.TestCase):
    """Pruebas de conversión CapaCuenta -> SCP.Capa."""

    def test_to_scp_capa(self):
        capa = CC.CapaCuenta(
            id="test-id",
            nombre="Test Nombre",
            maggabox_ruta="capas_privadas/maggasukha/test",
            drive_ruta="Pláticas y videos/Test",
            estado="activa",
            drive_id_raiz="drive123",
            canal_metagenesis="Canal Test",
        )
        scp_capa = capa.to_scp_capa()

        self.assertIsInstance(scp_capa, SCP.Capa)
        self.assertEqual(scp_capa.id, "test-id")
        self.assertEqual(scp_capa.nombre, "Test Nombre")
        self.assertEqual(scp_capa.maggabox_ruta, "capas_privadas/maggasukha/test")
        self.assertEqual(scp_capa.drive_ruta, "Pláticas y videos/Test")
        self.assertEqual(scp_capa.estado, "activa")
        self.assertEqual(scp_capa.drive_id_raiz, "drive123")
        self.assertEqual(scp_capa.canal_metagenesis, "Canal Test")


class TestUtilidades(unittest.TestCase):
    """Pruebas de funciones auxiliares."""

    def test_debe_sincronizar_sin_archivo_previo(self):
        CC.ULTIMA_SINCRONIA_RUTA = Path(tempfile.mkdtemp()) / "ultima-sincronia-capas.json"
        self.assertTrue(CC._debe_sincronizar(AHORA_TS))

    def test_debe_sincronizar_despues_de_intervalo(self):
        CC.ULTIMA_SINCRONIA_RUTA = Path(tempfile.mkdtemp()) / "ultima-sincronia-capas.json"
        # Guardar timestamp de hace 31 min
        CC._guardar_timestamp_sincronia(AHORA_TS - 31 * 60)
        self.assertTrue(CC._debe_sincronizar(AHORA_TS))

    def test_no_debe_sincronizar_antes_de_intervalo(self):
        CC.ULTIMA_SINCRONIA_RUTA = Path(tempfile.mkdtemp()) / "ultima-sincronia-capas.json"
        # Guardar timestamp de hace 10 min
        CC._guardar_timestamp_sincronia(AHORA_TS - 10 * 60)
        self.assertFalse(CC._debe_sincronizar(AHORA_TS))


if __name__ == "__main__":
    unittest.main()