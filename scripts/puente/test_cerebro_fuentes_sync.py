# -*- coding: utf-8 -*-
"""Tests for cerebro_fuentes_sync.py using temporary folders.
No network, SSH, GitHub, Telegram, Drive, A1, Supabase, or real credentials."""
import os
import sys
import json
import tempfile
import shutil
import hashlib
import unittest
from pathlib import Path
from typing import Dict, List, Any, Optional

# Add scripts/puente to path
DIRECTORIO = Path(__file__).parent
sys.path.insert(0, str(DIRECTORIO))

import cerebro_fuentes_sync as CFS  # noqa: E402


def _escribir_archivo(ruta: Path, contenido: bytes, mtime: Optional[float] = None):
    """Escribe un archivo y opcionalmente fija su mtime."""
    ruta.parent.mkdir(parents=True, exist_ok=True)
    ruta.write_bytes(contenido)
    if mtime:
        os.utime(ruta, (mtime, mtime))


def _hash_sha256(contenido: bytes) -> str:
    return hashlib.sha256(contenido).hexdigest()


class TestExclusionSecretos(unittest.TestCase):
    """Los secretos NUNCA se sincronizan; se excluyen y cuentan en el informe."""

    def setUp(self):
        self.tmp = Path(tempfile.mkdtemp(prefix="cerebro_test_"))
        self.fuentes = self.tmp / "fuentes"
        self.fuentes.mkdir()
        self.cerebro = self.tmp / "cerebro"
        self.cerebro.mkdir()
        self.manifiesto_ruta = self.cerebro / "manifiesto-cuenta.json"

    def tearDown(self):
        shutil.rmtree(self.tmp, ignore_errors=True)

    def test_excluye_env_y_pem_y_key(self):
        _escribir_archivo(self.fuentes / ".env", b"SECRET=123")
        _escribir_archivo(self.fuentes / "clave.pem", b"-----BEGIN PRIVATE KEY-----")
        _escribir_archivo(self.fuentes / "ssh.key", b"PRIVATE KEY")
        _escribir_archivo(self.fuentes / "backup_code.txt", b"codigo")
        _escribir_archivo(self.fuentes / "credential.json", b'{"secret": "x"}')
        _escribir_archivo(self.fuentes / "secret_token", b"token123")
        _escribir_archivo(self.fuentes / "id_rsa", b"RSA PRIVATE")
        _escribir_archivo(self.fuentes / "normal.txt", b"archivo normal")

        cfg = CFS.Config(
            raices_fuentes=[str(self.fuentes)],
            cerebro_destino=str(self.cerebro),
            manifiesto_ruta=str(self.manifiesto_ruta),
        )
        motor = CFS.MotorSincronia(cfg)
        resultado = motor.escanear_y_sincronizar()

        # Verificar que los secretos se excluyeron
        self.assertEqual(resultado.secretos_excluidos, 7)
        # Verificar que solo el archivo normal se procesó
        self.assertEqual(resultado.archivos_procesados, 1)

        # Verificar en el manifiesto
        with open(self.manifiesto_ruta) as f:
            mani = json.load(f)
        rutas = [e["ruta_relativa"] for e in mani["entradas"]]
        self.assertIn("normal.txt", rutas)
        self.assertNotIn(".env", rutas)
        self.assertNotIn("clave.pem", rutas)

    def test_excluye_patrones_case_insensitive(self):
        _escribir_archivo(self.fuentes / "MI_SECRETO.env", b"x")
        _escribir_archivo(self.fuentes / "archivo.KEY.backup", b"x")
        _escribir_archivo(self.fuentes / "token.TXT", b"x")  # No es secreto por sí solo

        cfg = CFS.Config(
            raices_fuentes=[str(self.fuentes)],
            cerebro_destino=str(self.cerebro),
            manifiesto_ruta=str(self.manifiesto_ruta),
        )
        motor = CFS.MotorSincronia(cfg)
        resultado = motor.escanear_y_sincronizar()

        self.assertEqual(resultado.secretos_excluidos, 2)
        self.assertEqual(resultado.archivos_procesados, 1)


class TestIncremental(unittest.TestCase):
    """Solo lo que cambió se vuelve a procesar."""

    def setUp(self):
        self.tmp = Path(tempfile.mkdtemp(prefix="cerebro_inc_"))
        self.fuentes = self.tmp / "fuentes"
        self.fuentes.mkdir()
        self.cerebro = self.tmp / "cerebro"
        self.cerebro.mkdir()
        self.manifiesto_ruta = self.cerebro / "manifiesto-cuenta.json"
        self.ahora = 1_800_000_000.0

    def tearDown(self):
        shutil.rmtree(self.tmp, ignore_errors=True)

    def test_segunda_pasada_sin_cambios_no_reprocesa(self):
        _escribir_archivo(self.fuentes / "a.txt", b"contenido A", self.ahora)
        _escribir_archivo(self.fuentes / "b.txt", b"contenido B", self.ahora)

        cfg = CFS.Config(
            raices_fuentes=[str(self.fuentes)],
            cerebro_destino=str(self.cerebro),
            manifiesto_ruta=str(self.manifiesto_ruta),
        )
        motor = CFS.MotorSincronia(cfg)

        # Primera pasada
        r1 = motor.escanear_y_sincronizar()
        self.assertEqual(r1.archivos_procesados, 2)
        self.assertEqual(r1.archivos_nuevos, 2)
        self.assertEqual(r1.archivos_actualizados, 0)

        # Segunda pasada sin cambios
        r2 = motor.escanear_y_sincronizar()
        self.assertEqual(r2.archivos_procesados, 0)
        self.assertEqual(r2.archivos_nuevos, 0)
        self.assertEqual(r2.archivos_actualizados, 0)
        self.assertEqual(r2.archivos_sin_cambios, 2)

    def test_archivo_modificado_se_actualiza(self):
        _escribir_archivo(self.fuentes / "a.txt", b"v1", self.ahora)

        cfg = CFS.Config(
            raices_fuentes=[str(self.fuentes)],
            cerebro_destino=str(self.cerebro),
            manifiesto_ruta=str(self.manifiesto_ruta),
        )
        motor = CFS.MotorSincronia(cfg)
        motor.escanear_y_sincronizar()

        # Modificar archivo
        _escribir_archivo(self.fuentes / "a.txt", b"v2", self.ahora + 100)

        r = motor.escanear_y_sincronizar()
        self.assertEqual(r.archivos_actualizados, 1)
        self.assertEqual(r.archivos_nuevos, 0)

        with open(self.manifiesto_ruta) as f:
            mani = json.load(f)
        entrada = mani["entradas"][0]
        self.assertEqual(entrada["sha256"], _hash_sha256(b"v2"))

    def test_archivo_nuevo_se_añade(self):
        _escribir_archivo(self.fuentes / "a.txt", b"v1", self.ahora)

        cfg = CFS.Config(
            raices_fuentes=[str(self.fuentes)],
            cerebro_destino=str(self.cerebro),
            manifiesto_ruta=str(self.manifiesto_ruta),
        )
        motor = CFS.MotorSincronia(cfg)
        motor.escanear_y_sincronizar()

        # Añadir archivo nuevo
        _escribir_archivo(self.fuentes / "nuevo.txt", b"nuevo", self.ahora + 100)

        r = motor.escanear_y_sincronizar()
        self.assertEqual(r.archivos_nuevos, 1)
        self.assertEqual(r.archivos_actualizados, 0)

        with open(self.manifiesto_ruta) as f:
            mani = json.load(f)
        self.assertEqual(len(mani["entradas"]), 2)


class TestMediosPorArchivo(unittest.TestCase):
    """Cada entrada registra en qué medios hay copia."""

    def setUp(self):
        self.tmp = Path(tempfile.mkdtemp(prefix="cerebro_medios_"))
        self.fuentes = self.tmp / "fuentes"
        self.fuentes.mkdir()
        self.cerebro = self.tmp / "cerebro"
        self.cerebro.mkdir()
        self.manifiesto_ruta = self.cerebro / "manifiesto-cuenta.json"
        self.ahora = 1_800_000_000.0

    def tearDown(self):
        shutil.rmtree(self.tmp, ignore_errors=True)

    def test_registra_medios_correctamente(self):
        # Simular archivos en diferentes "medios" via configuración de raíces
        mac_root = self.fuentes / "mac"
        mac_root.mkdir()
        _escribir_archivo(mac_root / "proyecto" / "main.py", b"print('hola')", self.ahora)

        cfg = CFS.Config(
            raices_fuentes=[str(mac_root)],
            cerebro_destino=str(self.cerebro),
            manifiesto_ruta=str(self.manifiesto_ruta),
            medio_actual="mac",
        )
        motor = CFS.MotorSincronia(cfg)
        motor.escanear_y_sincronizar()

        with open(self.manifiesto_ruta) as f:
            mani = json.load(f)
        entrada = mani["entradas"][0]
        self.assertIn("mac", entrada["medios"])
        self.assertEqual(entrada["medios"]["mac"], True)

    def test_multiples_medios_se_acumulan(self):
        # Primera pasada: mac
        mac_root = self.fuentes / "mac"
        mac_root.mkdir()
        _escribir_archivo(mac_root / "archivo.txt", b"contenido", self.ahora)

        cfg = CFS.Config(
            raices_fuentes=[str(mac_root)],
            cerebro_destino=str(self.cerebro),
            manifiesto_ruta=str(self.manifiesto_ruta),
            medio_actual="mac",
        )
        motor = CFS.MotorSincronia(cfg)
        motor.escanear_y_sincronizar()

        # Segunda pasada: maggabox (simulado como otra raíz)
        maggabox_root = self.fuentes / "maggabox"
        maggabox_root.mkdir()
        _escribir_archivo(maggabox_root / "archivo.txt", b"contenido", self.ahora)

        cfg2 = CFS.Config(
            raices_fuentes=[str(mac_root), str(maggabox_root)],
            cerebro_destino=str(self.cerebro),
            manifiesto_ruta=str(self.manifiesto_ruta),
            medio_actual="maggabox",
        )
        motor2 = CFS.MotorSincronia(cfg2)
        motor2.escanear_y_sincronizar()

        with open(self.manifiesto_ruta) as f:
            mani = json.load(f)
        entrada = mani["entradas"][0]
        self.assertTrue(entrada["medios"].get("mac"))
        self.assertTrue(entrada["medios"].get("maggabox"))


class TestFormatoManifiesto(unittest.TestCase):
    """El manifiesto sigue el formato de src/lib/almacenes (fragmentos, sincronia, manifiesto)."""

    def setUp(self):
        self.tmp = Path(tempfile.mkdtemp(prefix="cerebro_fmt_"))
        self.fuentes = self.tmp / "fuentes"
        self.fuentes.mkdir()
        self.cerebro = self.tmp / "cerebro"
        self.cerebro.mkdir()
        self.manifiesto_ruta = self.cerebro / "manifiesto-cuenta.json"
        self.ahora = 1_800_000_000.0

    def tearDown(self):
        shutil.rmtree(self.tmp, ignore_errors=True)

    def test_entradas_tienen_campos_requeridos(self):
        _escribir_archivo(self.fuentes / "proyecto" / "src" / "main.ts", b"export const x = 1;", self.ahora)

        cfg = CFS.Config(
            raices_fuentes=[str(self.fuentes)],
            cerebro_destino=str(self.cerebro),
            manifiesto_ruta=str(self.manifiesto_ruta),
        )
        motor = CFS.MotorSincronia(cfg)
        motor.escanear_y_sincronizar()

        with open(self.manifiesto_ruta) as f:
            mani = json.load(f)

        entrada = mani["entradas"][0]
        # Campos requeridos según especificación
        self.assertIn("ruta_relativa", entrada)
        self.assertIn("proyecto", entrada)
        self.assertIn("canal", entrada)
        self.assertIn("tipo", entrada)
        self.assertIn("formato_universal", entrada)
        self.assertIn("extension", entrada["formato_universal"])
        self.assertIn("mime", entrada["formato_universal"])
        self.assertIn("tamano", entrada)
        self.assertIn("sha256", entrada)
        self.assertIn("fecha", entrada)
        self.assertIn("medios", entrada)

        # Verificar valores
        self.assertEqual(entrada["formato_universal"]["extension"], "ts")
        self.assertEqual(entrada["formato_universal"]["mime"], "text/typescript")
        self.assertEqual(entrada["tipo"], "desarrollo")
        self.assertGreater(entrada["tamano"], 0)
        self.assertEqual(len(entrada["sha256"]), 64)  # SHA-256 hex

    def test_tipo_segun_ruta(self):
        # Archivo de desarrollo
        _escribir_archivo(self.fuentes / "proyectos" / "mi-proyecto" / "src" / "app.ts", b"x", self.ahora)
        # Archivo de producción (build)
        _escribir_archivo(self.fuentes / "proyectos" / "mi-proyecto" / "dist" / "app.js", b"x", self.ahora)
        # Archivo de respaldo
        _escribir_archivo(self.fuentes / "respaldos" / "backup.tar.gz", b"x", self.ahora)
        # Archivo de memoria
        _escribir_archivo(self.fuentes / "memorias" / "contexto.md", b"x", self.ahora)

        cfg = CFS.Config(
            raices_fuentes=[str(self.fuentes)],
            cerebro_destino=str(self.cerebro),
            manifiesto_ruta=str(self.manifiesto_ruta),
        )
        motor = CFS.MotorSincronia(cfg)
        motor.escanear_y_sincronizar()

        with open(self.manifiesto_ruta) as f:
            mani = json.load(f)

        tipos = {e["ruta_relativa"]: e["tipo"] for e in mani["entradas"]}
        self.assertEqual(tipos.get("proyectos/mi-proyecto/src/app.ts"), "desarrollo")
        self.assertEqual(tipos.get("proyectos/mi-proyecto/dist/app.js"), "producción")
        self.assertEqual(tipos.get("respaldos/backup.tar.gz"), "respaldo")
        self.assertEqual(tipos.get("memorias/contexto.md"), "memoria")


class TestCanalesYChats(unittest.TestCase):
    """Escaneo de chats de director y canales de dirección."""

    def setUp(self):
        self.tmp = Path(tempfile.mkdtemp(prefix="cerebro_chats_"))
        self.fuentes = self.tmp / "fuentes"
        self.fuentes.mkdir()
        self.cerebro = self.tmp / "cerebro"
        self.cerebro.mkdir()
        self.manifiesto_ruta = self.cerebro / "manifiesto-cuenta.json"
        self.ahora = 1_800_000_000.0

    def tearDown(self):
        shutil.rmtree(self.tmp, ignore_errors=True)

    def test_lee_jsonl_director(self):
        director_dir = self.fuentes / "mando" / "director"
        director_dir.mkdir(parents=True)
        chat_file = director_dir / "TG1.jsonl"
        chat_file.write_text('{"id": "1", "texto": "hola"}\n{"id": "2", "texto": "mundo"}\n')

        cfg = CFS.Config(
            raices_fuentes=[str(self.fuentes)],
            cerebro_destino=str(self.cerebro),
            manifiesto_ruta=str(self.manifiesto_ruta),
        )
        motor = CFS.MotorSincronia(cfg)
        motor.escanear_y_sincronizar()

        with open(self.manifiesto_ruta) as f:
            mani = json.load(f)
        entrada = mani["entradas"][0]
        self.assertEqual(entrada["canal"], "TG1")
        self.assertEqual(entrada["tipo"], "memoria")

    def test_lee_canales_direccion_json(self):
        canales_file = self.fuentes / "canales-direccion.json"
        canales_file.write_text(json.dumps({
            "canales": [
                {"id": "telegram-main", "nombre": "Principal", "archivo": "chats/principal.jsonl"},
                {"id": "hermes-alerts", "nombre": "Alertas", "archivo": "chats/alertas.jsonl"}
            ]
        }))

        cfg = CFS.Config(
            raices_fuentes=[str(self.fuentes)],
            cerebro_destino=str(self.cerebro),
            manifiesto_ruta=str(self.manifiesto_ruta),
        )
        motor = CFS.MotorSincronia(cfg)
        motor.escanear_y_sincronizar()

        with open(self.manifiesto_ruta) as f:
            mani = json.load(f)
        # Debe haber entrada para el archivo de configuración de canales
        rutas = [e["ruta_relativa"] for e in mani["entradas"]]
        self.assertIn("canales-direccion.json", rutas)


class TestMetagenesisMemorias(unittest.TestCase):
    """Escaneo de memorias de MetaGenesis (starseed_memory_root, metagenesis.md)."""

    def setUp(self):
        self.tmp = Path(tempfile.mkdtemp(prefix="cerebro_meta_"))
        self.fuentes = self.tmp / "fuentes"
        self.fuentes.mkdir()
        self.cerebro = self.tmp / "cerebro"
        self.cerebro.mkdir()
        self.manifiesto_ruta = self.cerebro / "manifiesto-cuenta.json"
        self.ahora = 1_800_000_000.0

    def tearDown(self):
        shutil.rmtree(self.tmp, ignore_errors=True)

    def test_incluye_metagenesis_md(self):
        meta = self.fuentes / "metagenesis.md"
        meta.write_text("# MetaGenesis\nContenido...", encoding="utf-8")

        cfg = CFS.Config(
            raices_fuentes=[str(self.fuentes)],
            cerebro_destino=str(self.cerebro),
            manifiesto_ruta=str(self.manifiesto_ruta),
        )
        motor = CFS.MotorSincronia(cfg)
        motor.escanear_y_sincronizar()

        with open(self.manifiesto_ruta) as f:
            mani = json.load(f)
        rutas = [e["ruta_relativa"] for e in mani["entradas"]]
        self.assertIn("metagenesis.md", rutas)
        entrada = next(e for e in mani["entradas"] if e["ruta_relativa"] == "metagenesis.md")
        self.assertEqual(entrada["tipo"], "memoria")
        self.assertEqual(entrada["formato_universal"]["extension"], "md")
        self.assertEqual(entrada["formato_universal"]["mime"], "text/markdown")

    def test_incluye_starseed_memory_root(self):
        mem_root = self.fuentes / "starseed_memory_root"
        (mem_root / "soul").mkdir(parents=True)
        (mem_root / "ego").mkdir(parents=True)
        (mem_root / "index.md").write_text("# Index", encoding="utf-8")
        (mem_root / "soul" / "propósito.md").write_text("Propósito", encoding="utf-8")

        cfg = CFS.Config(
            raices_fuentes=[str(self.fuentes)],
            cerebro_destino=str(self.cerebro),
            manifiesto_ruta=str(self.manifiesto_ruta),
        )
        motor = CFS.MotorSincronia(cfg)
        motor.escanear_y_sincronizar()

        with open(self.manifiesto_ruta) as f:
            mani = json.load(f)
        rutas = [e["ruta_relativa"] for e in mani["entradas"]]
        self.assertIn("starseed_memory_root/index.md", rutas)
        self.assertIn("starseed_memory_root/soul/propósito.md", rutas)


class TestInformeCanalPrincipal(unittest.TestCase):
    """Genera informe corto para el canal principal."""

    def setUp(self):
        self.tmp = Path(tempfile.mkdtemp(prefix="cerebro_informe_"))
        self.fuentes = self.tmp / "fuentes"
        self.fuentes.mkdir()
        self.cerebro = self.tmp / "cerebro"
        self.cerebro.mkdir()
        self.manifiesto_ruta = self.cerebro / "manifiesto-cuenta.json"
        self.ahora = 1_800_000_000.0

    def tearDown(self):
        shutil.rmtree(self.tmp, ignore_errors=True)

    def test_informe_contiene_resumen(self):
        _escribir_archivo(self.fuentes / "a.txt", b"x", self.ahora)
        _escribir_archivo(self.fuentes / ".env", b"secret", self.ahora)

        cfg = CFS.Config(
            raices_fuentes=[str(self.fuentes)],
            cerebro_destino=str(self.cerebro),
            manifiesto_ruta=str(self.manifiesto_ruta),
        )
        motor = CFS.MotorSincronia(cfg)
        resultado = motor.escanear_y_sincronizar()

        informe = motor.generar_informe(resultado)
        self.assertIn("procesados", informe.lower())
        self.assertIn("secretos excluidos", informe.lower())
        self.assertIn("1", informe)  # al menos un número


# Import unittest at the end to avoid issues
import unittest

if __name__ == "__main__":
    unittest.main()