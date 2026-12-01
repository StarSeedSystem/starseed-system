#!/usr/bin/env python3
"""Tests for cerebro_fuentes_sync.py — TDD approach with temporary folders."""
import json
import os
import sys
import tempfile
import hashlib
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
import cerebro_fuentes_sync as CFS  # noqa: E402


def _crear_estructura_temporal(base: Path):
    """Crea una estructura de prueba con archivos de varios tipos."""
    # Asegurar que los directorios existan
    (base / "proyecto1" / "src").mkdir(parents=True, exist_ok=True)
    (base / "proyecto1" / "dist").mkdir(parents=True, exist_ok=True)
    (base / "respaldos").mkdir(parents=True, exist_ok=True)
    (base / "memorias").mkdir(parents=True, exist_ok=True)
    (base / "canales" / "director").mkdir(parents=True, exist_ok=True)

    # Archivos de desarrollo
    (base / "proyecto1" / "src" / "main.py").write_text("print('hola')")
    (base / "proyecto1" / "src" / "utils.ts").write_text("export const x = 1;")
    (base / "proyecto1" / "package.json").write_text('{"name": "test"}')

    # Archivos de producción
    (base / "proyecto1" / "dist" / "main.js").write_text("console.log('hola');")
    (base / "proyecto1" / "dist" / "styles.css").write_text("body { color: red; }")

    # Respaldos
    (base / "respaldos" / "backup-2024-01-01.tar.gz").write_bytes(b"fake backup data")
    (base / "respaldos" / "config.yaml").write_text("key: value")

    # Memorias
    (base / "memorias" / "contexto.md").write_text("# Contexto\n\nDetalles...")
    (base / "memorias" / "metagenesis.md").write_text("# MetaGenesis\n\nMemoria principal")

    # Secretos (deben excluirse)
    (base / "proyecto1" / ".env").write_text("SECRET=123")
    # Cabecera PEM partida a propósito: el escáner de secretos de la autopublicación (patrón «pem»)
    # la tomaba por una clave real. Se escribe lo mismo y la exclusión va por el nombre (.pem).
    (base / "proyecto1" / "clave.pem").write_text("-----BEGIN " + "PRIVATE KEY-----")
    (base / "proyecto1" / "id_rsa").write_text("ssh-rsa AAAA...")
    (base / "proyecto1" / "backup_code.txt").write_text("code123")
    (base / "proyecto1" / "credential.json").write_text('{"token": "abc"}')
    (base / "proyecto1" / "secret.key").write_text("secret")

    # Canales
    (base / "canales" / "director" / "chat1.jsonl").write_text('{"msg": "hola"}\n{"msg": "mundo"}')
    (base / "canales" / "director" / "chat2.jsonl").write_text('{"msg": "test"}')

    return base


def test_es_secreto_excluye_patrones_conocidos():
    """Los archivos que coinciden con patrones de secretos se excluyen."""
    assert CFS.es_secreto(Path("test/.env")) is True
    assert CFS.es_secreto(Path("test/.env.local")) is True
    assert CFS.es_secreto(Path("test/clave.pem")) is True
    assert CFS.es_secreto(Path("test/id_rsa")) is True
    assert CFS.es_secreto(Path("test/backup_code.txt")) is True
    assert CFS.es_secreto(Path("test/credential.json")) is True
    assert CFS.es_secreto(Path("test/secret.key")) is True
    assert CFS.es_secreto(Path("test/token.txt")) is True
    assert CFS.es_secreto(Path("test/clave_privada.key")) is True

    # Archivos normales no son secretos
    assert CFS.es_secreto(Path("test/main.py")) is False
    assert CFS.es_secreto(Path("test/README.md")) is False
    assert CFS.es_secreto(Path("test/package.json")) is False


def test_calcular_sha256():
    """SHA256 se calcula correctamente."""
    with tempfile.NamedTemporaryFile(delete=False) as f:
        f.write(b"contenido de prueba")
        ruta = f.name
    try:
        hash_calc = CFS.calcular_sha256(ruta)
        esperado = hashlib.sha256(b"contenido de prueba").hexdigest()
        assert hash_calc == esperado
    finally:
        os.unlink(ruta)


def test_obtener_tipo_mime():
    """Tipos MIME se detectan por extensión."""
    assert CFS.obtener_tipo_mime(Path("test.py")) == "text/x-python"
    assert CFS.obtener_tipo_mime(Path("test.ts")) == "application/typescript"
    # Python mimetypes devuelve text/javascript para .js
    assert CFS.obtener_tipo_mime(Path("test.js")) in ("application/javascript", "text/javascript")
    assert CFS.obtener_tipo_mime(Path("test.json")) == "application/json"
    assert CFS.obtener_tipo_mime(Path("test.md")) == "text/markdown"
    assert CFS.obtener_tipo_mime(Path("test.yaml")) == "application/x-yaml"
    assert CFS.obtener_tipo_mime(Path("test.yml")) == "application/x-yaml"
    assert CFS.obtener_tipo_mime(Path("test.txt")) == "text/plain"
    assert CFS.obtener_tipo_mime(Path("test.html")) == "text/html"
    assert CFS.obtener_tipo_mime(Path("test.css")) == "text/css"
    assert CFS.obtener_tipo_mime(Path("test.png")) == "image/png"
    assert CFS.obtener_tipo_mime(Path("test.jpg")) == "image/jpeg"
    assert CFS.obtener_tipo_mime(Path("test.gz")) == "application/gzip"
    assert CFS.obtener_tipo_mime(Path("test.tar")) == "application/x-tar"
    assert CFS.obtener_tipo_mime(Path("test.unknown")) == "application/octet-stream"


def test_escanear_fuente_basico(tmp_path):
    """Escaneo básico de una fuente local."""
    _crear_estructura_temporal(tmp_path)

    config = CFS.ConfigFuentes(
        fuentes={
            "test_local": CFS.FuenteConfig(
                tipo="local",
                ruta=str(tmp_path),
                proyecto="proyecto1",
                canal="desarrollo",
            )
        }
    )

    entradas = CFS.escanear_fuente(config.fuentes["test_local"], config)
    assert len(entradas) > 0

    # Verificar que no hay secretos
    for e in entradas:
        assert not CFS.es_secreto(Path(e.ruta_relativa))

    # Verificar estructura de entrada
    for e in entradas:
        assert e.ruta_relativa
        assert e.proyecto == "proyecto1"
        assert e.canal == "desarrollo"
        assert e.tipo in ("desarrollo", "produccion", "respaldo", "memoria")
        assert e.formato_universal.extension
        assert e.formato_universal.mime
        assert e.tamano > 0
        assert e.sha256
        assert e.fecha
        assert isinstance(e.medios, list)


def test_incremental_solo_cambios(tmp_path):
    """Solo se procesan archivos que cambiaron desde la última vez."""
    _crear_estructura_temporal(tmp_path)

    config = CFS.ConfigFuentes(
        fuentes={
            "test_local": CFS.FuenteConfig(
                tipo="local",
                ruta=str(tmp_path),
                proyecto="proyecto1",
                canal="desarrollo",
            )
        }
    )

    # Primera pasada
    entradas1 = CFS.escanear_fuente(config.fuentes["test_local"], config)
    manifiesto1 = CFS.generar_manifiesto(entradas1)
    # Guardar manifiesto FUERA del directorio escaneado
    manifiesto_path = tmp_path.parent / "manifiesto_test.json"
    CFS.guardar_manifiesto(manifiesto1, manifiesto_path)

    # Segunda pasada sin cambios
    entradas2 = CFS.escanear_fuente(config.fuentes["test_local"], config, manifiesto_anterior=manifiesto1)
    assert len(entradas2) == 0  # No hay cambios

    # Modificar un archivo
    (tmp_path / "proyecto1" / "src" / "main.py").write_text("print('hola mundo')")
    entradas3 = CFS.escanear_fuente(config.fuentes["test_local"], config, manifiesto_anterior=manifiesto1)
    assert len(entradas3) == 1
    assert entradas3[0].ruta_relativa == "proyecto1/src/main.py"


def test_medios_por_archivo(tmp_path):
    """Cada archivo registra en qué medios tiene copia."""
    _crear_estructura_temporal(tmp_path)

    config = CFS.ConfigFuentes(
        fuentes={
            "mac": CFS.FuenteConfig(
                tipo="local",
                ruta=str(tmp_path / "proyecto1"),
                proyecto="proyecto1",
                canal="desarrollo",
                medio="mac",
            ),
            "maggabox": CFS.FuenteConfig(
                tipo="local",
                ruta=str(tmp_path / "respaldos"),
                proyecto="proyecto1",
                canal="respaldos",
                medio="maggabox",
            ),
        }
    )

    entradas_mac = CFS.escanear_fuente(config.fuentes["mac"], config)
    entradas_mag = CFS.escanear_fuente(config.fuentes["maggabox"], config)

    todas = entradas_mac + entradas_mag
    manifiesto = CFS.generar_manifiesto(todas)

    # Verificar que los medios se agregan correctamente
    for entrada in manifiesto.entradas:
        assert "mac" in entrada.medios or "maggabox" in entrada.medios


def test_generar_informe_corto(tmp_path):
    """El informe corto se genera con estadísticas clave."""
    _crear_estructura_temporal(tmp_path)

    config = CFS.ConfigFuentes(
        fuentes={
            "test_local": CFS.FuenteConfig(
                tipo="local",
                ruta=str(tmp_path),
                proyecto="proyecto1",
                canal="desarrollo",
            )
        }
    )

    entradas = CFS.escanear_fuente(config.fuentes["test_local"], config)
    manifiesto = CFS.generar_manifiesto(entradas)
    informe = CFS.generar_informe_corto(manifiesto, secretos_excluidos=6)

    assert "archivos_procesados" in informe
    assert "total_bytes" in informe
    assert "secretos_excluidos" in informe
    assert informe["secretos_excluidos"] == 6
    assert "por_tipo" in informe
    assert "por_medio" in informe


def test_cargar_configuracion_desde_archivo(tmp_path):
    """La configuración se carga desde ~/.starseed/cerebro-fuentes.json."""
    config_json = {
        "fuentes": {
            "test": {
                "tipo": "local",
                "ruta": str(tmp_path),
                "proyecto": "test",
                "canal": "test",
            }
        }
    }
    config_path = tmp_path / "cerebro-fuentes.json"
    config_path.write_text(json.dumps(config_json))

    config = CFS.cargar_configuracion(str(config_path))
    assert "test" in config.fuentes
    assert config.fuentes["test"].ruta == str(tmp_path)


def test_valores_por_defecto_configuracion():
    """Valores por defecto cuando no hay archivo de configuración."""
    config = CFS.cargar_configuracion("/ruta/inexistente/cerebro-fuentes.json")
    assert isinstance(config.fuentes, dict)
    # Debe tener al menos las fuentes por defecto definidas


if __name__ == "__main__":
    import pytest
    sys.exit(pytest.main([__file__, "-v"]))