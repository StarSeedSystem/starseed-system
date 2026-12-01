#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Sincronización Maggabox ↔ Drive: fichas .md, pesados.md por etapa y subida de lo ligero (PRO1130D).

Corre en nodo con LAN a Maggabox (ssh con clave de mb.sh). Escrituras a Drive por el A1.
Nunca borra; marca «ausente desde». Timer horario (launchd en la Mac) instalado por orden, no en pruebas.
"""
from __future__ import annotations

import hashlib
import json
import os
import re
from dataclasses import dataclass
from datetime import datetime
from pathlib import Path
from typing import Any


CAPA_BASE = "capas_privadas/maggasukha/produccion-starseed"
DRIVE_RAIZ = "Pláticas y videos/Producción StarSeed"
LIMITE_LIGERO_MB = 25
LIMITE_LIGERO_BYTES = LIMITE_LIGERO_MB * 1024 * 1024

EXTENSIONES_LIGERAS = {
    ".pdf", ".md", ".txt", ".json", ".py", ".sh", ".html", ".css", ".js", ".ts",
    ".png", ".jpg", ".jpeg", ".gif", ".webp", ".svg", ".bmp", ".tiff",
    ".doc", ".docx", ".odt", ".xls", ".xlsx", ".ods", ".ppt", ".pptx", ".odp",
    ".csv", ".xml", ".yaml", ".yml", ".toml", ".ini", ".cfg", ".conf",
}

EXTENSIONES_PESADAS = {
    ".blend", ".exr", ".hdr", ".wav", ".flac", ".aiff", ".mp4", ".mov", ".avi", ".mkv",
    ".obj", ".fbx", ".gltf", ".glb", ".usd", ".usda", ".usdc", ".abc", ".vdb",
}


@dataclass
class ResultadoPaso:
    ok: bool
    mensaje: str = ""
    copiadas: int = 0
    actualizadas: int = 0
    subidos: int = 0
    etapas_actualizadas: int = 0
    errores: list[str] = None  # type: ignore[assignment]

    def __post_init__(self):
        if self.errores is None:
            self.errores = []


def es_archivo_ligero(nombre: str, size_bytes: int) -> bool:
    """True si el archivo es ≤25 MB y de tipo documento/imagen."""
    if size_bytes > LIMITE_LIGERO_BYTES:
        return False
    ext = os.path.splitext(nombre.lower())[1]
    return ext in EXTENSIONES_LIGERAS


def mime_type_desde_extension(ext: str) -> str:
    """Devuelve el MIME type para una extensión."""
    mime_map = {
        ".pdf": "application/pdf",
        ".png": "image/png",
        ".jpg": "image/jpeg",
        ".jpeg": "image/jpeg",
        ".gif": "image/gif",
        ".webp": "image/webp",
        ".svg": "image/svg+xml",
        ".md": "text/markdown",
        ".txt": "text/plain",
        ".json": "application/json",
        ".html": "text/html",
        ".css": "text/css",
        ".js": "application/javascript",
        ".py": "text/x-python",
        ".sh": "application/x-sh",
    }
    return mime_map.get(ext.lower(), "application/octet-stream")


def ruta_drive_desde_maggabox(ruta_maggabox: str) -> str:
    """Convierte ruta de Maggabox a ruta de Drive."""
    if ruta_maggabox.startswith(CAPA_BASE + "/"):
        rel = ruta_maggabox[len(CAPA_BASE) + 1:]
        return f"{DRIVE_RAIZ}/{rel}"
    return f"{DRIVE_RAIZ}/{ruta_maggabox}"


def ruta_categoria_desde_drive(ruta_drive: str) -> str:
    """Extrae la categoría/proyecto/etapa de una ruta de Drive."""
    if ruta_drive.startswith(DRIVE_RAIZ + "/"):
        return ruta_drive[len(DRIVE_RAIZ) + 1:]
    return ruta_drive


def formatear_pesados_md(archivos: list[dict], fecha: str, ausentes: list[dict] | None = None) -> str:
    """Genera el contenido de pesados.md en formato tabla Markdown."""
    lineas = [
        f"# Archivos pesados — actualizado {fecha}",
        "",
        "| Archivo | Tamaño | SHA256 | Ruta en Maggabox |",
        "|---------|--------|--------|------------------|",
    ]

    for arch in archivos:
        size_mb = arch["size"] / (1024 * 1024)
        lineas.append(
            f"| {arch['nombre']} | {size_mb:.1f} MB | {arch['sha256'][:16]}... | {arch['ruta_maggabox']} |"
        )

    if ausentes:
        lineas.extend([
            "",
            "## Ausentes",
            "",
            "| Archivo | Ausente desde |",
            "|---------|---------------|",
        ])
        for aus in ausentes:
            lineas.append(f"| {aus['nombre']} | {aus['fecha']} |")

    return "\n".join(lineas) + "\n"


def _sha256_archivo(ruta: Path) -> str:
    h = hashlib.sha256()
    with open(ruta, "rb") as f:
        for chunk in iter(lambda: f.read(8192), b""):
            h.update(chunk)
    return h.hexdigest()


def _leer_estructura_json(ruta_base: Path) -> dict:
    """Lee estructura.json que mapea categorías/proyectos/etapas a IDs de Drive."""
    ruta = ruta_base / "estructura.json"
    if ruta.exists():
        with open(ruta, encoding="utf-8") as f:
            return json.load(f)
    return {}


def _obtener_proyectos_etapas(ruta_capa: Path) -> list[tuple[str, str, str, Path]]:
    """Recorre la capa personal y devuelve lista de (categoria, proyecto, etapa, ruta_etapa)."""
    resultados = []
    for cat_dir in sorted(ruta_capa.iterdir()):
        if not cat_dir.is_dir() or cat_dir.name.startswith("."):
            continue
        for proj_dir in sorted(cat_dir.iterdir()):
            if not proj_dir.is_dir():
                continue
            for etapa_dir in sorted(proj_dir.iterdir()):
                if not etapa_dir.is_dir():
                    continue
                resultados.append((cat_dir.name, proj_dir.name, etapa_dir.name, etapa_dir))
    return resultados


def sincronizar_fichas_a_maggabox(
    a1: Any,
    maggabox: Any,
    capa_base: str,
    ahora: datetime,
) -> ResultadoPaso:
    """Paso 1: Copia las fichas .md del A1 a «00 Ficha y plan» de la Maggabox."""
    try:
        fichas = a1.leer_fichas()
        if not fichas:
            return ResultadoPaso(ok=True, mensaje="No hay fichas en A1", copiadas=0)

        copiadas = 0
        for nombre_ficha, contenido in fichas.items():
            # Determinar proyecto destino por nombre de ficha
            # Convención: NN_nombre_ficha.md → proyecto #NN
            match = re.match(r"(\d+)_", nombre_ficha)
            if not match:
                continue
            num_proyecto = match.group(1).zfill(2)

            # Buscar el directorio del proyecto en la capa
            ruta_capa = Path(maggabox.base) / capa_base
            proyectos_encontrados = list(ruta_capa.rglob(f"{num_proyecto}_*"))
            if not proyectos_encontrados:
                continue

            proyecto_dir = proyectos_encontrados[0]
            etapa_dir = proyecto_dir / "00_Ficha_y_plan"
            etapa_dir.mkdir(parents=True, exist_ok=True)

            ruta_destino = etapa_dir / nombre_ficha
            maggabox.escribir_archivo(
                str(ruta_destino.relative_to(maggabox.base)),
                contenido
            )
            copiadas += 1

        return ResultadoPaso(ok=True, copiadas=copiadas)
    except Exception as e:
        return ResultadoPaso(ok=False, mensaje=str(e), errores=[str(e)])


def actualizar_pesados_md(
    maggabox: Any,
    a1: Any,
    capa_base: str,
    ahora: datetime,
) -> ResultadoPaso:
    """Paso 2: Recorre la capa personal y crea/actualiza `pesados.md` en la etapa correspondiente de Drive."""
    try:
        ruta_capa = Path(maggabox.base) / capa_base
        if not ruta_capa.exists():
            return ResultadoPaso(ok=True, mensaje="Capa personal no existe", etapas_actualizadas=0)

        proyectos_etapas = _obtener_proyectos_etapas(ruta_capa)
        fecha_str = ahora.strftime("%Y-%m-%d")
        etapas_actualizadas = 0

        for categoria, proyecto, etapa, etapa_dir in proyectos_etapas:
            # Buscar archivos pesados en esta etapa
            archivos_pesados = []
            archivos_todos = []

            for archivo in etapa_dir.rglob("*"):
                if not archivo.is_file():
                    continue
                size = archivo.stat().st_size
                rel_path = archivo.relative_to(maggabox.base)
                sha = _sha256_archivo(archivo)
                archivos_todos.append({
                    "nombre": archivo.name,
                    "size": size,
                    "sha256": sha,
                    "ruta_maggabox": str(rel_path),
                })
                if size > LIMITE_LIGERO_BYTES or os.path.splitext(archivo.name.lower())[1] in EXTENSIONES_PESADAS:
                    archivos_pesados.append({
                        "nombre": archivo.name,
                        "size": size,
                        "sha256": sha,
                        "ruta_maggabox": str(rel_path),
                    })

            # Verificar ausentes: archivos que estaban en pesados.md anterior pero ya no existen
            ausentes = []
            ruta_drive_pesados = f"{DRIVE_RAIZ}/{categoria}/{proyecto}/{etapa}/pesados.md"
            anterior = a1.drive.buscar_por_ruta(ruta_drive_pesados) if hasattr(a1, 'drive') else None
            if anterior and anterior.get("content"):
                # Parsear anterior para encontrar archivos que ya no están
                contenido_anterior = anterior["content"]
                nombres_actuales = {a["nombre"] for a in archivos_todos}
                # Buscar en la tabla anterior
                for linea in contenido_anterior.split("\n"):
                    if "|" in linea and not linea.startswith("| Archivo") and not linea.startswith("|---"):
                        partes = [p.strip() for p in linea.split("|")]
                        if len(partes) >= 2:
                            nombre_ant = partes[1].strip()
                            if nombre_ant and nombre_ant not in nombres_actuales and nombre_ant != "Archivo":
                                ausentes.append({"nombre": nombre_ant, "fecha": fecha_str})

            # Generar y subir pesados.md
            md_content = formatear_pesados_md(archivos_pesados, fecha_str, ausentes)
            a1.subir_a_drive(ruta_drive_pesados, md_content, "text/markdown")
            etapas_actualizadas += 1

        return ResultadoPaso(ok=True, etapas_actualizadas=etapas_actualizadas)
    except Exception as e:
        return ResultadoPaso(ok=False, mensaje=str(e), errores=[str(e)])


def subir_archivos_ligeros(
    maggabox: Any,
    a1: Any,
    capa_base: str,
    ahora: datetime,
) -> ResultadoPaso:
    """Paso 3: Lo ligero (≤25 MB, documento/imagen) que aparezca en Maggabox se sube a Drive."""
    try:
        ruta_capa = Path(maggabox.base) / capa_base
        if not ruta_capa.exists():
            return ResultadoPaso(ok=True, mensaje="Capa personal no existe", subidos=0)

        subidos = 0
        for archivo in ruta_capa.rglob("*"):
            if not archivo.is_file():
                continue
            size = archivo.stat().st_size
            if not es_archivo_ligero(archivo.name, size):
                continue

            rel_path = archivo.relative_to(maggabox.base)
            ruta_drive = ruta_drive_desde_maggabox(str(rel_path))

            # Verificar si ya existe en Drive con mismo tamaño y fecha
            existente = a1.drive.buscar_por_ruta(ruta_drive) if hasattr(a1, 'drive') else None
            if existente and existente.get("size") == size:
                # Ya está subido, saltar
                continue

            contenido = maggabox.leer_archivo(str(rel_path))
            if contenido is None:
                continue

            mime = mime_type_desde_extension(os.path.splitext(archivo.name)[1])
            a1.subir_a_drive(ruta_drive, contenido, mime)
            subidos += 1

        return ResultadoPaso(ok=True, subidos=subidos)
    except Exception as e:
        return ResultadoPaso(ok=False, mensaje=str(e), errores=[str(e)])


def sincronizar_hora(
    a1: Any,
    maggabox: Any,
    capa_base: str,
    ahora: datetime,
) -> dict[str, Any]:
    """Ejecuta la sincronización completa de una hora."""
    resultado_fichas = sincronizar_fichas_a_maggabox(a1, maggabox, capa_base, ahora)
    resultado_pesados = actualizar_pesados_md(maggabox, a1, capa_base, ahora)
    resultado_ligeros = subir_archivos_ligeros(maggabox, a1, capa_base, ahora)

    ok = resultado_fichas.ok and resultado_pesados.ok and resultado_ligeros.ok
    errores = []
    for r in (resultado_fichas, resultado_pesados, resultado_ligeros):
        errores.extend(r.errores)

    return {
        "ok": ok,
        "fichas": {"ok": resultado_fichas.ok, "copiadas": resultado_fichas.copiadas, "errores": resultado_fichas.errores},
        "pesados": {"ok": resultado_pesados.ok, "etapas_actualizadas": resultado_pesados.etapas_actualizadas, "errores": resultado_pesados.errores},
        "ligeros": {"ok": resultado_ligeros.ok, "subidos": resultado_ligeros.subidos, "errores": resultado_ligeros.errores},
        "errores": errores,
    }


if __name__ == "__main__":
    import sys
    print(json.dumps({"ok": True, "mensaje": "Módulo de sincronización PRO1130D cargado"}, ensure_ascii=False, indent=2))