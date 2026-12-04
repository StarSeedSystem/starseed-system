#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Sincronización Maggabox ↔ Drive: fichas .md, pesados.md por etapa y subida de lo ligero (PRO1130D).

Corre en nodo con LAN a Maggabox (ssh con clave de mb.sh). Escrituras a Drive por el A1.
Nunca borra; marca «ausente desde». Timer horario (launchd en la Mac) instalado por orden, no en pruebas.
Ampliado para BIB1201C: múltiples capas, manifiesto versionado, conflictos como variaciones.
"""
from __future__ import annotations

import hashlib
import json
import os
import re
from dataclasses import dataclass, asdict
from datetime import datetime
from pathlib import Path
from typing import Any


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
class Capa:
    """Configuración de una capa de sincronización."""
    id: str
    nombre: str
    maggabox_ruta: str
    drive_ruta: str
    estado: str = "activa"  # activa, propuesta, pausada
    drive_id_raiz: str | None = None
    canal_metagenesis: str | None = None


@dataclass
class ResultadoPaso:
    ok: bool
    mensaje: str = ""
    copiadas: int = 0
    actualizadas: int = 0
    subidos: int = 0
    etapas_actualizadas: int = 0
    conflictos: int = 0
    errores: list[str] = None  # type: ignore[assignment]

    def __post_init__(self):
        if self.errores is None:
            self.errores = []


# Capa por defecto (Producción StarSeed) - se mantiene para compatibilidad
CAPA_POR_DEFECTO = Capa(
    id="produccion-starseed",
    nombre="Producción StarSeed",
    maggabox_ruta="capas_privadas/maggasukha/produccion-starseed",
    drive_ruta="Pláticas y videos/Producción StarSeed",
    estado="activa",
    drive_id_raiz="1VdO_wGAMjJM4bGoIRIF_WovlZyYMuwqY",
    canal_metagenesis="Producción audiovisual · diseño",
)


def _normalizar_capa(capa: Capa | str) -> Capa:
    """Convierte string (ruta maggabox) a Capa usando la capa por defecto si coincide."""
    if isinstance(capa, Capa):
        return capa
    # Backward compat: si pasan la ruta base antigua, usar CAPA_POR_DEFECTO
    if capa == CAPA_POR_DEFECTO.maggabox_ruta:
        return CAPA_POR_DEFECTO
    # Si es otra ruta, crear Capa mínima (solo para compatibilidad de tests)
    return Capa(
        id="test-capa",
        nombre="Test Capa",
        maggabox_ruta=capa,
        drive_ruta="Pláticas y videos/Producción StarSeed",
        estado="activa",
    )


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


def ruta_drive_desde_maggabox(ruta_maggabox: str, capa: Capa | str | None = None) -> str:
    """Convierte ruta de Maggabox a ruta de Drive según la capa."""
    if capa is None:
        capa = CAPA_POR_DEFECTO
    else:
        capa = _normalizar_capa(capa)
    if ruta_maggabox.startswith(capa.maggabox_ruta + "/"):
        rel = ruta_maggabox[len(capa.maggabox_ruta) + 1:]
        return f"{capa.drive_ruta}/{rel}"
    return f"{capa.drive_ruta}/{ruta_maggabox}"


def ruta_categoria_desde_drive(ruta_drive: str, capa: Capa | str) -> str:
    """Extrae la categoría/proyecto/etapa de una ruta de Drive según la capa."""
    capa = _normalizar_capa(capa)
    if ruta_drive.startswith(capa.drive_ruta + "/"):
        return ruta_drive[len(capa.drive_ruta) + 1:]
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
    capa: Capa | str,
    ahora: datetime,
) -> ResultadoPaso:
    """Paso 1: Copia las fichas .md del A1 a «00 Ficha y plan» de la Maggabox."""
    capa = _normalizar_capa(capa)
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
            ruta_capa = Path(maggabox.base) / capa.maggabox_ruta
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
    capa: Capa | str,
    ahora: datetime,
) -> ResultadoPaso:
    """Paso 2: Recorre la capa personal y crea/actualiza `pesados.md` en la etapa correspondiente de Drive."""
    capa = _normalizar_capa(capa)
    try:
        ruta_capa = Path(maggabox.base) / capa.maggabox_ruta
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
            ruta_drive_pesados = f"{capa.drive_ruta}/{categoria}/{proyecto}/{etapa}/pesados.md"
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
    capa: Capa | str,
    ahora: datetime,
) -> ResultadoPaso:
    """Paso 3: Lo ligero (≤25 MB, documento/imagen) que aparezca en Maggabox se sube a Drive."""
    capa = _normalizar_capa(capa)
    try:
        ruta_capa = Path(maggabox.base) / capa.maggabox_ruta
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
            ruta_drive = ruta_drive_desde_maggabox(str(rel_path), capa)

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
    capa: Capa | str,
    ahora: datetime,
) -> dict[str, Any]:
    """Ejecuta la sincronización completa de una hora para una capa."""
    capa = _normalizar_capa(capa)
    resultado_fichas = sincronizar_fichas_a_maggabox(a1, maggabox, capa, ahora)
    resultado_pesados = actualizar_pesados_md(maggabox, a1, capa, ahora)
    resultado_ligeros = subir_archivos_ligeros(maggabox, a1, capa, ahora)

    ok = resultado_fichas.ok and resultado_pesados.ok and resultado_ligeros.ok
    errores = []
    for r in (resultado_fichas, resultado_pesados, resultado_ligeros):
        errores.extend(r.errores)

    return {
        "ok": ok,
        "capa_id": capa.id,
        "fichas": {"ok": resultado_fichas.ok, "copiadas": resultado_fichas.copiadas, "errores": resultado_fichas.errores},
        "pesados": {"ok": resultado_pesados.ok, "etapas_actualizadas": resultado_pesados.etapas_actualizadas, "errores": resultado_pesados.errores},
        "ligeros": {"ok": resultado_ligeros.ok, "subidos": resultado_ligeros.subidos, "errores": resultado_ligeros.errores},
        "errores": errores,
    }


# ────────────────────────────── BIB1201C: Múltiples capas y manifiesto ──────────────────────────────

@dataclass
class EntradaManifiesto:
    """Una entrada en el manifiesto de una capa."""
    nombre: str
    ruta_relativa: str
    drive_id: str | None
    sha256: str
    size_bytes: int
    mtime: str
    origen: str  # "maggabox", "drive", "ambos"
    tipo: str  # "archivo", "carpeta", "pesado_indice"
    variacion: int = 0  # 0 = principal, 1+ = variación por conflicto


def generar_manifiesto_capa(
    maggabox: Any,
    a1: Any,
    capa: Capa,
    ahora: datetime,
) -> dict[str, Any]:
    """Genera el manifiesto.json versionado de una capa (árbol con ids de Drive, sha256, tamaño, mtime, origen y enlace)."""
    ruta_capa = Path(maggabox.base) / capa.maggabox_ruta
    if not ruta_capa.exists():
        return {"version": 1, "capa_id": capa.id, "actualizado": ahora.isoformat(), "entradas": []}

    entradas = []
    for archivo in ruta_capa.rglob("*"):
        if not archivo.is_file():
            continue
        rel_path = archivo.relative_to(ruta_capa)
        size = archivo.stat().st_size
        mtime = datetime.fromtimestamp(archivo.stat().st_mtime).isoformat()
        sha = _sha256_archivo(archivo)
        drive_id = None
        # Buscar en Drive si existe
        ruta_drive = ruta_drive_desde_maggabox(str(Path(capa.maggabox_ruta) / rel_path), capa)
        drive_archivo = a1.drive.buscar_por_ruta(ruta_drive) if hasattr(a1, 'drive') else None
        if drive_archivo:
            drive_id = drive_archivo.get("id")

        # Determinar origen
        origen = "maggabox"
        if drive_archivo:
            # Verificar si son iguales (mismo sha256)
            # Nota: Drive no tiene sha256 directo, comparamos tamaño como proxy
            if drive_archivo.get("size") == size:
                origen = "ambos"
            else:
                origen = "conflicto"

        tipo = "pesado_indice" if size > LIMITE_LIGERO_BYTES or os.path.splitext(archivo.name.lower())[1] in EXTENSIONES_PESADAS else "archivo"
        entradas.append(EntradaManifiesto(
            nombre=archivo.name,
            ruta_relativa=str(rel_path),
            drive_id=drive_id,
            sha256=sha,
            size_bytes=size,
            mtime=mtime,
            origen=origen,
            tipo=tipo,
        ))

    # Ordenar por ruta para consistencia
    entradas.sort(key=lambda e: e.ruta_relativa)

    manifiesto = {
        "version": 1,
        "capa_id": capa.id,
        "capa_nombre": capa.nombre,
        "actualizado": ahora.isoformat(),
        "entradas": [asdict(e) for e in entradas],
    }
    return manifiesto


def subir_manifiesto_a_drive(
    a1: Any,
    capa: Capa,
    manifiesto: dict[str, Any],
) -> bool:
    """Sube el manifiesto.json a la raíz de la capa en Drive."""
    try:
        ruta_manifiesto = f"{capa.drive_ruta}/manifiesto.json"
        contenido = json.dumps(manifiesto, ensure_ascii=False, indent=2)
        a1.subir_a_drive(ruta_manifiesto, contenido, "application/json")
        return True
    except Exception:
        return False


def detectar_conflictos(
    maggabox: Any,
    a1: Any,
    capa: Capa,
) -> list[dict[str, Any]]:
    """Detecta conflictos entre Maggabox y Drive (mismo archivo, contenido distinto).
    Retorna lista de conflictos con las dos versiones como variaciones."""
    conflictos = []
    ruta_capa = Path(maggabox.base) / capa.maggabox_ruta
    if not ruta_capa.exists():
        return conflictos

    for archivo in ruta_capa.rglob("*"):
        if not archivo.is_file():
            continue
        rel_path = archivo.relative_to(ruta_capa)
        size = archivo.stat().st_size
        sha_maggabox = _sha256_archivo(archivo)
        ruta_drive = ruta_drive_desde_maggabox(str(Path(capa.maggabox_ruta) / rel_path), capa)
        drive_archivo = a1.drive.buscar_por_ruta(ruta_drive) if hasattr(a1, 'drive') else None

        if drive_archivo and drive_archivo.get("size") == size:
            # Mismo tamaño, asumimos que es igual (sin sha256 en Drive no podemos estar seguros)
            continue
        if drive_archivo and drive_archivo.get("size") != size:
            # Conflicto: mismo nombre, distinto tamaño
            conflictos.append({
                "archivo": archivo.name,
                "ruta_relativa": str(rel_path),
                "ruta_drive": ruta_drive,
                "maggabox": {"size": size, "sha256": sha_maggabox},
                "drive": {"size": drive_archivo.get("size"), "id": drive_archivo.get("id")},
                "fecha_deteccion": datetime.now().isoformat(),
            })
    return conflictos


def resolver_conflicto_como_variaciones(
    maggabox: Any,
    a1: Any,
    capa: Capa,
    conflicto: dict[str, Any],
    ahora: datetime,
) -> ResultadoPaso:
    """Resuelve un conflicto guardando ambas versiones como variaciones (nunca borra)."""
    try:
        ruta_rel = conflicto["ruta_relativa"]
        ruta_maggabox = str(Path(capa.maggabox_ruta) / ruta_rel)
        ruta_drive = conflicto["ruta_drive"]

        # Leer versión de Maggabox
        contenido_mb = maggabox.leer_archivo(ruta_maggabox)
        if contenido_mb is None:
            return ResultadoPaso(ok=False, mensaje="No se pudo leer versión Maggabox", errores=["Archivo no encontrado en Maggabox"])

        # Subir versión Maggabox como variación 1 (principal si no existe, o variación)
        variacion_mb = f"{Path(ruta_rel).stem}_v1_maggabox{Path(ruta_rel).suffix}"
        ruta_var_mb = str(Path(capa.maggabox_ruta) / Path(ruta_rel).parent / variacion_mb)
        maggabox.escribir_archivo(ruta_var_mb, contenido_mb)
        ruta_drive_var_mb = ruta_drive_desde_maggabox(ruta_var_mb, capa)
        mime = mime_type_desde_extension(Path(ruta_rel).suffix)
        a1.subir_a_drive(ruta_drive_var_mb, contenido_mb, mime)

        # Si hay versión en Drive distinta, bajarla y guardar como variación 2
        drive_archivo = a1.drive.buscar_por_ruta(ruta_drive) if hasattr(a1, 'drive') else None
        if drive_archivo and drive_archivo.get("content") is not None:
            contenido_drive = drive_archivo["content"]
            variacion_drive = f"{Path(ruta_rel).stem}_v2_drive{Path(ruta_rel).suffix}"
            ruta_var_drive = str(Path(capa.maggabox_ruta) / Path(ruta_rel).parent / variacion_drive)
            maggabox.escribir_archivo(ruta_var_drive, contenido_drive)
            ruta_drive_var_drive = ruta_drive_desde_maggabox(ruta_var_drive, capa)
            a1.subir_a_drive(ruta_drive_var_drive, contenido_drive, mime)

        return ResultadoPaso(ok=True, mensaje=f"Conflicto resuelto como variaciones para {conflicto['archivo']}", conflictos=1)
    except Exception as e:
        return ResultadoPaso(ok=False, mensaje=str(e), errores=[str(e)])


def marcar_ausente_en_manifiesto(
    manifiesto: dict[str, Any],
    ruta_relativa: str,
    ahora: datetime,
) -> dict[str, Any]:
    """Marca una entrada como 'ausente desde' en el manifiesto (nunca borra)."""
    for entrada in manifiesto.get("entradas", []):
        if entrada["ruta_relativa"] == ruta_relativa:
            entrada["origen"] = "ausente"
            entrada["ausente_desde"] = ahora.isoformat()
            break
    manifiesto["actualizado"] = ahora.isoformat()
    return manifiesto


def sincronizar_capa_completa(
    a1: Any,
    maggabox: Any,
    capa: Capa,
    ahora: datetime,
) -> dict[str, Any]:
    """Sincronización completa de una capa: fichas, pesados, ligeros, conflictos, manifiesto."""
    # 1. Sincronización base
    resultado = sincronizar_hora(a1, maggabox, capa, ahora)

    # 2. Detectar y resolver conflictos
    conflictos = detectar_conflictos(maggabox, a1, capa)
    for conflicto in conflictos:
        res = resolver_conflicto_como_variaciones(maggabox, a1, capa, conflicto, ahora)
        if res.ok:
            resultado["conflictos"] = resultado.get("conflictos", 0) + 1
        else:
            resultado["errores"].extend(res.errores)

    # 3. Generar y subir manifiesto
    manifiesto = generar_manifiesto_capa(maggabox, a1, capa, ahora)
    if subir_manifiesto_a_drive(a1, capa, manifiesto):
        resultado["manifiesto"] = {"ok": True, "entradas": len(manifiesto["entradas"])}
    else:
        resultado["manifiesto"] = {"ok": False, "error": "No se pudo subir manifiesto"}
        resultado["errores"].append("Error subiendo manifiesto")

    return resultado


def sincronizar_todas_las_capas(
    a1: Any,
    maggabox: Any,
    capas: list[Capa],
    ahora: datetime,
) -> dict[str, Any]:
    """Ejecuta la sincronización completa para todas las capas activas."""
    resultados = {}
    for capa in capas:
        if capa.estado != "activa":
            resultados[capa.id] = {"ok": True, "saltada": True, "motivo": f"estado={capa.estado}"}
            continue
        resultados[capa.id] = sincronizar_capa_completa(a1, maggabox, capa, ahora)

    ok_global = all(r.get("ok", False) for r in resultados.values())
    return {
        "ok": ok_global,
        "timestamp": ahora.isoformat(),
        "capas": resultados,
    }


if __name__ == "__main__":
    import sys
    print(json.dumps({"ok": True, "mensaje": "Módulo de sincronización PRO1130D/BIB1201C cargado"}, ensure_ascii=False, indent=2))