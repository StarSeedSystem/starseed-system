#!/usr/bin/env python3
"""
Cerebro de la cuenta: manifiesto vivo de respaldos, proyectos, canales y memorias de MetaGenesis.

Recorre fuentes configurables y produce starseed_memory_root/cerebro/manifiesto-cuenta.json
con información de cada archivo: ruta relativa, proyecto, canal, tipo, formato universal,
tamaño, sha256, fecha y medios donde hay copia.
"""
import hashlib
import json
import mimetypes
import os
from dataclasses import dataclass, field, asdict
from datetime import datetime
from pathlib import Path
from typing import Optional


# ─── Tipos de datos ──────────────────────────────────────────────────────


@dataclass
class FormatoUniversal:
    extension: str
    mime: str


@dataclass
class EntradaManifiesto:
    ruta_relativa: str
    proyecto: str
    canal: str
    tipo: str  # desarrollo | produccion | respaldo | memoria
    formato_universal: FormatoUniversal
    tamano: int
    sha256: str
    fecha: str  # ISO 8601
    medios: list[str] = field(default_factory=list)


@dataclass
class ManifiestoCuenta:
    version: int
    fecha_generacion: str
    entradas: list[EntradaManifiesto]


@dataclass
class FuenteConfig:
    tipo: str  # local | ssh | drive | github
    ruta: str
    proyecto: str
    canal: str
    medio: str = ""
    patrones_incluir: list[str] = field(default_factory=list)
    patrones_excluir: list[str] = field(default_factory=list)


@dataclass
class ConfigFuentes:
    fuentes: dict[str, FuenteConfig] = field(default_factory=dict)


# ─── Constantes ──────────────────────────────────────────────────────────

PATRONES_SECRETOS = (
    ".env",
    ".pem",
    ".key",
    "backup_code",
    "credential",
    "secret",
    "id_rsa",
    "token",
    "private_key",
    "api_key",
    "api_secret",
    "refresh_token",
    "access_token",
    "passphrase",
    "password",
    "contraseña",
    "clave_privada",
)

TIPOS_MIME_PERSONALIZADOS = {
    ".ts": "application/typescript",
    ".tsx": "application/typescript",
    ".jsx": "application/javascript",
    ".md": "text/markdown",
    ".yaml": "application/x-yaml",
    ".yml": "application/x-yaml",
    ".toml": "application/toml",
    ".jsonl": "application/jsonlines",
    ".json": "application/json",
    ".py": "text/x-python",
    ".rs": "text/x-rust",
    ".go": "text/x-go",
    ".sh": "application/x-shellscript",
    ".gz": "application/gzip",
    ".tar": "application/x-tar",
}


# ─── Funciones puras ─────────────────────────────────────────────────────


def es_secreto(ruta: Path) -> bool:
    """Verifica si un archivo coincide con patrones de secretos."""
    nombre = ruta.name.lower()
    ruta_str = str(ruta).lower()

    for patron in PATRONES_SECRETOS:
        if patron in nombre or patron in ruta_str:
            return True
    return False


def calcular_sha256(ruta: str | Path) -> str:
    """Calcula el hash SHA256 de un archivo."""
    h = hashlib.sha256()
    with open(ruta, "rb") as f:
        for chunk in iter(lambda: f.read(8192), b""):
            h.update(chunk)
    return h.hexdigest()


def obtener_tipo_mime(ruta: Path) -> str:
    """Obtiene el tipo MIME basado en la extensión."""
    ext = ruta.suffix.lower()
    if ext in TIPOS_MIME_PERSONALIZADOS:
        return TIPOS_MIME_PERSONALIZADOS[ext]
    mime, _ = mimetypes.guess_type(str(ruta))
    return mime or "application/octet-stream"


def determinar_tipo_archivo(ruta: Path, canal: str) -> str:
    """Determina el tipo de archivo basado en la ruta y el canal."""
    if canal in ("respaldo", "respaldos", "backup"):
        return "respaldo"
    if canal in ("memoria", "memorias", "memory"):
        return "memoria"
    if "dist" in ruta.parts or "build" in ruta.parts or ".min." in ruta.name:
        return "produccion"
    return "desarrollo"


# ─── Escaneo de fuentes ─────────────────────────────────────────────────


def escanear_fuente(
    fuente: FuenteConfig,
    config: ConfigFuentes,
    manifiesto_anterior: Optional[ManifiestoCuenta] = None,
) -> list[EntradaManifiesto]:
    """Escanea una fuente y retorna las entradas nuevas o modificadas."""
    entradas = []
    ruta_base = Path(fuente.ruta).expanduser()

    if not ruta_base.exists():
        return entradas

    # Construir mapa de hashes anteriores para incremental
    hashes_anteriores = {}
    if manifiesto_anterior:
        for e in manifiesto_anterior.entradas:
            if e.proyecto == fuente.proyecto and e.canal == fuente.canal:
                hashes_anteriores[e.ruta_relativa] = e.sha256

    # Recorrer archivos
    for archivo in ruta_base.rglob("*"):
        if not archivo.is_file():
            continue

        # Calcular ruta relativa desde la base de la fuente
        try:
            rel = archivo.relative_to(ruta_base)
        except ValueError:
            continue

        ruta_rel = str(rel)

        # Verificar patrones de inclusión/exclusión
        if fuente.patrones_excluir:
            if any(archivo.match(p) for p in fuente.patrones_excluir):
                continue
        if fuente.patrones_incluir:
            if not any(archivo.match(p) for p in fuente.patrones_incluir):
                continue

        # Excluir secretos
        if es_secreto(archivo):
            continue

        # Calcular hash
        sha = calcular_sha256(archivo)

        # Incremental: saltar si no cambió
        if ruta_rel in hashes_anteriores and hashes_anteriores[ruta_rel] == sha:
            continue

        # Obtener metadatos
        stat = archivo.stat()
        tamano = stat.st_size
        fecha = datetime.fromtimestamp(stat.st_mtime).isoformat()
        ext = archivo.suffix.lower()
        mime = obtener_tipo_mime(archivo)
        tipo = determinar_tipo_archivo(archivo, fuente.canal)

        entrada = EntradaManifiesto(
            ruta_relativa=ruta_rel,
            proyecto=fuente.proyecto,
            canal=fuente.canal,
            tipo=tipo,
            formato_universal=FormatoUniversal(extension=ext, mime=mime),
            tamano=tamano,
            sha256=sha,
            fecha=fecha,
            medios=[fuente.medio] if fuente.medio else [],
        )
        entradas.append(entrada)

    return entradas


# ─── Generación de manifiesto ───────────────────────────────────────────


def generar_manifiesto(entradas: list[EntradaManifiesto]) -> ManifiestoCuenta:
    """Genera el manifiesto consolidado a partir de todas las entradas."""
    # Consolidar por ruta+proyecto+canal (puede haber misma archivo en varios medios)
    consolidado: dict[tuple[str, str, str], EntradaManifiesto] = {}

    for e in entradas:
        clave = (e.ruta_relativa, e.proyecto, e.canal)
        if clave in consolidado:
            # Agregar medio si no existe
            if e.medios[0] not in consolidado[clave].medios:
                consolidado[clave].medios.append(e.medios[0])
        else:
            consolidado[clave] = e

    return ManifiestoCuenta(
        version=1,
        fecha_generacion=datetime.now().isoformat(),
        entradas=list(consolidado.values()),
    )


def guardar_manifiesto(manifiesto: ManifiestoCuenta, ruta: Path) -> None:
    """Guarda el manifiesto en disco."""
    ruta.parent.mkdir(parents=True, exist_ok=True)
    data = asdict(manifiesto)
    # Convertir dataclasses anidados
    data["entradas"] = [
        {
            **asdict(e),
            "formato_universal": asdict(e.formato_universal),
        }
        for e in manifiesto.entradas
    ]
    ruta.write_text(json.dumps(data, indent=2, ensure_ascii=False))


def cargar_manifiesto(ruta: Path) -> Optional[ManifiestoCuenta]:
    """Carga un manifiesto desde disco."""
    if not ruta.exists():
        return None
    try:
        data = json.loads(ruta.read_text(encoding="utf-8"))
        entradas = []
        for e in data.get("entradas", []):
            fmt = FormatoUniversal(**e["formato_universal"])
            entradas.append(EntradaManifiesto(**{**e, "formato_universal": fmt}))
        return ManifiestoCuenta(
            version=data.get("version", 1),
            fecha_generacion=data.get("fecha_generacion", ""),
            entradas=entradas,
        )
    except Exception:
        return None


# ─── Informe ────────────────────────────────────────────────────────────


def generar_informe_corto(
    manifiesto: ManifiestoCuenta, secretos_excluidos: int = 0
) -> dict:
    """Genera un informe corto con estadísticas clave."""
    por_tipo: dict[str, int] = {}
    por_medio: dict[str, int] = {}
    total_bytes = 0

    for e in manifiesto.entradas:
        por_tipo[e.tipo] = por_tipo.get(e.tipo, 0) + 1
        total_bytes += e.tamano
        for m in e.medios:
            por_medio[m] = por_medio.get(m, 0) + 1

    return {
        "archivos_procesados": len(manifiesto.entradas),
        "total_bytes": total_bytes,
        "total_mb": round(total_bytes / (1024 * 1024), 2),
        "secretos_excluidos": secretos_excluidos,
        "por_tipo": por_tipo,
        "por_medio": por_medio,
        "fecha": manifiesto.fecha_generacion,
    }


# ─── Configuración ──────────────────────────────────────────────────────


def cargar_configuracion(ruta_config: str) -> ConfigFuentes:
    """Carga la configuración desde archivo JSON con valores por defecto."""
    ruta = Path(ruta_config).expanduser()

    # Valores por defecto
    fuentes_defecto = {
        "memoria_root": FuenteConfig(
            tipo="local",
            ruta="~/starseed_memory_root",
            proyecto="metagenesis",
            canal="memoria",
            medio="mac",
        ),
        "metagenesis_md": FuenteConfig(
            tipo="local",
            ruta="~/metagenesis.md",
            proyecto="metagenesis",
            canal="memoria",
            medio="mac",
        ),
        "director_chats": FuenteConfig(
            tipo="local",
            ruta="~/starseed_memory_root/mando/director",
            proyecto="metagenesis",
            canal="director",
            medio="mac",
        ),
        "canales_direccion": FuenteConfig(
            tipo="local",
            ruta="~/.starseed/canales-direccion.json",
            proyecto="metagenesis",
            canal="configuracion",
            medio="mac",
        ),
        "produccion_starseed": FuenteConfig(
            tipo="local",
            ruta="~/starseed_memory_root/produccion/produccion-starseed",
            proyecto="produccion-starseed",
            canal="produccion",
            medio="mac",
            patrones_incluir=["**/*.md", "**/*.json", "**/*.txt", "**/*.yaml", "**/*.yml"],
        ),
    }

    if not ruta.exists():
        return ConfigFuentes(fuentes=fuentes_defecto)

    try:
        data = json.loads(ruta.read_text(encoding="utf-8"))
        fuentes = {}
        for key, val in data.get("fuentes", {}).items():
            fuentes[key] = FuenteConfig(**val)
        # Combinar con defectos (los del archivo tienen prioridad)
        for key, val in fuentes_defecto.items():
            if key not in fuentes:
                fuentes[key] = val
        return ConfigFuentes(fuentes=fuentes)
    except Exception:
        return ConfigFuentes(fuentes=fuentes_defecto)


# ─── Función principal ─────────────────────────────────────────────────


def main() -> int:
    """Punto de entrada principal."""
    import argparse

    parser = argparse.ArgumentParser(description="Sincroniza fuentes al cerebro de la cuenta")
    parser.add_argument(
        "--config",
        default="~/.starseed/cerebro-fuentes.json",
        help="Ruta al archivo de configuración",
    )
    parser.add_argument(
        "--salida",
        default="~/starseed_memory_root/cerebro/manifiesto-cuenta.json",
        help="Ruta del manifiesto de salida",
    )
    parser.add_argument(
        "--informe",
        action="store_true",
        help="Imprimir informe corto en stdout",
    )
    args = parser.parse_args()

    config = cargar_configuracion(args.config)
    manifiesto_anterior = cargar_manifiesto(Path(args.salida).expanduser())

    todas_entradas = []
    secretos_total = 0

    for nombre, fuente in config.fuentes.items():
        print(f"Escaneando {nombre} ({fuente.ruta})...")
        entradas = escanear_fuente(fuente, config, manifiesto_anterior)
        todas_entradas.extend(entradas)
        print(f"  → {len(entradas)} archivos nuevos/modificados")

    # También contar secretos excluidos en esta pasada (aproximado)
    for nombre, fuente in config.fuentes.items():
        ruta_base = Path(fuente.ruta).expanduser()
        if ruta_base.exists():
            for archivo in ruta_base.rglob("*"):
                if archivo.is_file() and es_secreto(archivo):
                    secretos_total += 1

    manifiesto = generar_manifiesto(todas_entradas)
    guardar_manifiesto(manifiesto, Path(args.salida).expanduser())

    informe = generar_informe_corto(manifiesto, secretos_total)

    if args.informe:
        print(json.dumps(informe, indent=2, ensure_ascii=False))

    # Mensaje para el canal principal
    msg = (
        f"Cerebro sincronizado: {informe['archivos_procesados']} archivos "
        f"({informe['total_mb']} MB), {informe['secretos_excluidos']} secretos excluidos. "
        f"Tipos: {informe['por_tipo']}. Medios: {informe['por_medio']}"
    )
    print(msg)

    return 0


if __name__ == "__main__":
    exit(main())