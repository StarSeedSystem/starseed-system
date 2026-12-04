#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Capas de la cuenta · registro, inventario Drive, sincronía multi-capa, manifiesto (BIB1201C).

Registro: ~/.starseed/produccion/capas-cuenta.json
Inventario: carpetas raíz de StarSeed en Drive → capas "propuesta"
Sincronía: bidireccional Maggabox ↔ Drive (A1 tiene credenciales, Maggabox por mb.sh)
- Ligeros (≤25 MB, tipos EXTENSIONES_LIGERAS) → Drive
- Pesados → Maggabox con índice en manifiesto
- Conflictos = dos variaciones, nunca borra
- manifiesto.json versionado por capa (árbol con ids Drive, sha256, tamaño, mtime, origen, enlace)
Lectura: contexto_agente.py lee manifiesto por caso y etapa
Programación: cada 30 min desde pasada() del director (try/except, sin frenar)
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


# ────────────────────────────── Constantes ──────────────────────────────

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

# Nombres de carpetas raíz de StarSeed en Drive que generan capas "propuesta"
CARPETAS_STARSEED_RAIZ = {
    "Pláticas y videos",
    "Fundación StarSeed",
    "Identidad StarSeed",
}

# Ruta base del registro de capas
REGISTRO_CAPAS_PATH = Path.home() / ".starseed" / "produccion" / "capas-cuenta.json"


# ────────────────────────────── Tipos ──────────────────────────────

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


@dataclass
class EntradaManifiesto:
    """Una entrada en el manifiesto de una capa."""
    nombre: str
    ruta_relativa: str
    drive_id: str | None
    sha256: str
    size_bytes: int
    mtime: str
    origen: str  # "maggabox", "drive", "ambos", "ausente"
    tipo: str  # "archivo", "carpeta", "pesado_indice"
    variacion: int = 0  # 0 = principal, 1+ = variación por conflicto
    ausente_desde: str | None = None


# ────────────────────────────── Capa por defecto ──────────────────────────────

CAPA_POR_DEFECTO = Capa(
    id="produccion-starseed",
    nombre="Producción StarSeed",
    maggabox_ruta="capas_privadas/maggasukha/produccion-starseed",
    drive_ruta="Pláticas y videos/Producción StarSeed",
    estado="activa",
    drive_id_raiz="1VdO_wGAMjJM4bGoIRIF_WovlZyYMuwqY",
    canal_metagenesis="Producción audiovisual · diseño",
)


# ────────────────────────────── Utilidades puras ──────────────────────────────

def _normalizar_capa(capa: Capa | str) -> Capa:
    """Convierte string (ruta maggabox) a Capa usando la capa por defecto si coincide."""
    if isinstance(capa, Capa):
        return capa
    if capa == CAPA_POR_DEFECTO.maggabox_ruta:
        return CAPA_POR_DEFECTO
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


def _sha256_archivo(ruta: Path) -> str:
    h = hashlib.sha256()
    with open(ruta, "rb") as f:
        for chunk in iter(lambda: f.read(8192), b""):
            h.update(chunk)
    return h.hexdigest()


def _slugificar(nombre: str) -> str:
    """Convierte nombre de carpeta a id de capa (minúsculas, guiones)."""
    nombre = nombre.lower()
    nombre = re.sub(r"[áàäâ]", "a", nombre)
    nombre = re.sub(r"[éèëê]", "e", nombre)
    nombre = re.sub(r"[íìïî]", "i", nombre)
    nombre = re.sub(r"[óòöô]", "o", nombre)
    nombre = re.sub(r"[úùüû]", "u", nombre)
    nombre = re.sub(r"[ñ]", "n", nombre)
    # Eliminar palabras de unión comunes
    nombre = re.sub(r"\b(y|e|o|u|de|del|la|el|los|las)\b", "", nombre)
    nombre = re.sub(r"[^a-z0-9]+", "-", nombre)
    return nombre.strip("-")


# ────────────────────────────── Registro de capas ──────────────────────────────

def _asegurar_directorio_registro() -> None:
    REGISTRO_CAPAS_PATH.parent.mkdir(parents=True, exist_ok=True)


def cargar_registro(ruta: Path | None = None) -> dict[str, Any]:
    """Carga el registro de capas de la cuenta. Devuelve dict con version y capas[]."""
    ruta = ruta or REGISTRO_CAPAS_PATH
    _asegurar_directorio_registro()
    try:
        with open(ruta, encoding="utf-8") as f:
            data = json.load(f)
        if not isinstance(data, dict):
            return {"version": 1, "capas": []}
        if "capas" not in data:
            data["capas"] = []
        if "version" not in data:
            data["version"] = 1
        return data
    except (OSError, ValueError):
        return {"version": 1, "capas": []}


def guardar_registro(ruta: Path | None = None, capas: list[dict] | None = None) -> None:
    """Guarda el registro de capas de la cuenta."""
    ruta = ruta or REGISTRO_CAPAS_PATH
    capas = capas or []
    _asegurar_directorio_registro()
    data = {"version": 1, "capas": capas, "actualizado": datetime.now().isoformat()}
    with open(ruta, "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, indent=2)


def capa_a_dict(capa: Capa) -> dict:
    return {
        "id": capa.id,
        "nombre": capa.nombre,
        "estado": capa.estado,
        "maggabox_ruta": capa.maggabox_ruta,
        "drive_ruta": capa.drive_ruta,
        "drive_id_raiz": capa.drive_id_raiz,
        "canal_metagenesis": capa.canal_metagenesis,
    }


def dict_a_capa(d: dict) -> Capa:
    return Capa(
        id=d["id"],
        nombre=d["nombre"],
        estado=d.get("estado", "activa"),
        maggabox_ruta=d["maggabox_ruta"],
        drive_ruta=d["drive_ruta"],
        drive_id_raiz=d.get("drive_id_raiz"),
        canal_metagenesis=d.get("canal_metagenesis"),
    )


# ────────────────────────────── Inventario Drive ──────────────────────────────

def inventario_drive_starseed(
    a1: Any,
    registro_path: Path | None = None,
) -> list[dict]:
    """Escanea la raíz de Drive y devuelve capas 'propuesta' para carpetas StarSeed.

    No duplica capas que ya existan en el registro.
    """
    registro = cargar_registro(registro_path)
    ids_existentes = {c["id"] for c in registro.get("capas", [])}

    capas_propuesta = []
    # Listar raíz de Drive (carpetas directas)
    for archivo in a1.drive.listar_raiz():
        if archivo.get("mimeType") != "application/vnd.google-apps.folder":
            continue
        nombre = archivo.get("name") or archivo.get("path", "").split("/")[-1]
        if nombre not in CARPETAS_STARSEED_RAIZ:
            continue

        capa_id = _slugificar(nombre)
        if capa_id in ids_existentes:
            continue

        capa = {
            "id": capa_id,
            "nombre": nombre,
            "estado": "propuesta",
            "maggabox_ruta": f"capas_privadas/maggasukha/{capa_id}",
            "drive_ruta": nombre,
            "drive_id_raiz": archivo.get("id"),
            "canal_metagenesis": "Producción audiovisual · diseño",
        }
        capas_propuesta.append(capa)

    return capas_propuesta


def actualizar_registro_con_inventario(
    a1: Any,
    registro_path: Path | None = None,
) -> dict[str, Any]:
    """Ejecuta inventario y añade capas 'propuesta' al registro. Devuelve resumen."""
    registro = cargar_registro(registro_path)
    capas_nuevas = inventario_drive_starseed(a1, registro_path)

    for capa in capas_nuevas:
        registro["capas"].append(capa)

    guardar_registro(registro_path, registro["capas"])

    return {
        "ok": True,
        "nuevas": len(capas_nuevas),
        "capas": [c["id"] for c in capas_nuevas],
    }


# ────────────────────────────── Manifiesto ──────────────────────────────

def generar_manifiesto_capa(
    maggabox: Any,
    a1: Any,
    capa: Capa,
    ahora: datetime,
) -> dict[str, Any]:
    """Genera el manifiesto.json versionado de una capa."""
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

        ruta_drive = ruta_drive_desde_maggabox(str(Path(capa.maggabox_ruta) / rel_path), capa)
        drive_archivo = a1.drive.buscar_por_ruta(ruta_drive) if hasattr(a1, 'drive') else None
        if drive_archivo:
            drive_id = drive_archivo.get("id")

        # Determinar origen
        origen = "maggabox"
        if drive_archivo:
            if drive_archivo.get("size") == size:
                origen = "ambos"
            else:
                origen = "conflicto"

        tipo = "pesado_indice" if (
            size > LIMITE_LIGERO_BYTES or
            os.path.splitext(archivo.name.lower())[1] in EXTENSIONES_PESADAS
        ) else "archivo"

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

    entradas.sort(key=lambda e: e.ruta_relativa)

    # Calcular versión: incrementar si existe manifiesto previo en Drive
    version = 1
    ruta_manifiesto_drive = f"{capa.drive_ruta}/manifiesto.json"
    manifiesto_previo = a1.drive.buscar_por_ruta(ruta_manifiesto_drive) if hasattr(a1, 'drive') else None
    if manifiesto_previo and manifiesto_previo.get("content"):
        try:
            previo = json.loads(manifiesto_previo["content"])
            version = previo.get("version", 1) + 1
        except (ValueError, TypeError):
            pass

    return {
        "version": version,
        "capa_id": capa.id,
        "capa_nombre": capa.nombre,
        "actualizado": ahora.isoformat(),
        "entradas": [asdict(e) for e in entradas],
    }


def subir_manifiesto_a_drive(a1: Any, capa: Capa, manifiesto: dict[str, Any]) -> bool:
    """Sube el manifiesto.json a la raíz de la capa en Drive."""
    try:
        ruta_manifiesto = f"{capa.drive_ruta}/manifiesto.json"
        contenido = json.dumps(manifiesto, ensure_ascii=False, indent=2)
        a1.subir_a_drive(ruta_manifiesto, contenido, "application/json")
        return True
    except Exception:
        return False


def leer_manifiesto_desde_drive(a1: Any, capa: Capa) -> dict[str, Any] | None:
    """Lee el manifiesto.json desde Drive."""
    try:
        ruta_manifiesto = f"{capa.drive_ruta}/manifiesto.json"
        archivo = a1.drive.buscar_por_ruta(ruta_manifiesto) if hasattr(a1, 'drive') else None
        if archivo and archivo.get("content"):
            return json.loads(archivo["content"])
    except Exception:
        pass
    return None


def leer_manifiesto_para_caso_etapa(
    a1: Any,
    capa: Capa,
    categoria: str,
    proyecto: str,
    etapa: str,
) -> list[dict]:
    """Lee el manifiesto y filtra entradas para un caso (categoría/proyecto) y etapa."""
    manifiesto = leer_manifiesto_desde_drive(a1, capa)
    if not manifiesto:
        return []

    prefijo = f"{categoria}/{proyecto}/{etapa}/"
    resultados = []
    for entrada in manifiesto.get("entradas", []):
        if entrada["ruta_relativa"].startswith(prefijo):
            resultados.append(entrada)
    return resultados


# ────────────────────────────── Conflictos ──────────────────────────────

def detectar_conflictos(maggabox: Any, a1: Any, capa: Capa) -> list[dict[str, Any]]:
    """Detecta conflictos entre Maggabox y Drive (mismo archivo, contenido distinto)."""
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
            continue
        if drive_archivo and drive_archivo.get("size") != size:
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

        # Subir versión Maggabox como variación 1
        stem = Path(ruta_rel).stem
        suffix = Path(ruta_rel).suffix
        variacion_mb = f"{stem}_v1_maggabox{suffix}"
        ruta_var_mb = str(Path(capa.maggabox_ruta) / Path(ruta_rel).parent / variacion_mb)
        maggabox.escribir_archivo(ruta_var_mb, contenido_mb)
        ruta_drive_var_mb = ruta_drive_desde_maggabox(ruta_var_mb, capa)
        mime = mime_type_desde_extension(Path(ruta_rel).suffix)
        a1.subir_a_drive(ruta_drive_var_mb, contenido_mb, mime)

        # Si hay versión en Drive distinta, bajarla y guardar como variación 2
        drive_archivo = a1.drive.buscar_por_ruta(ruta_drive) if hasattr(a1, 'drive') else None
        if drive_archivo and drive_archivo.get("content") is not None:
            contenido_drive = drive_archivo["content"]
            variacion_drive = f"{stem}_v2_drive{suffix}"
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


# ────────────────────────────── Sincronización base (reutilizada) ──────────────────────────────

def _obtener_proyectos_etapas(ruta_capa: Path) -> list[tuple[str, str, str, Path]]:
    """Recorre la capa y devuelve lista de (categoria, proyecto, etapa, ruta_etapa)."""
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
            match = re.match(r"(\d+)_", nombre_ficha)
            if not match:
                continue
            num_proyecto = match.group(1).zfill(2)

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
    """Paso 2: Recorre la capa y crea/actualiza `pesados.md` en la etapa correspondiente de Drive."""
    capa = _normalizar_capa(capa)
    try:
        ruta_capa = Path(maggabox.base) / capa.maggabox_ruta
        if not ruta_capa.exists():
            return ResultadoPaso(ok=True, mensaje="Capa no existe", etapas_actualizadas=0)

        proyectos_etapas = _obtener_proyectos_etapas(ruta_capa)
        fecha_str = ahora.strftime("%Y-%m-%d")
        etapas_actualizadas = 0

        for categoria, proyecto, etapa, etapa_dir in proyectos_etapas:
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

            # Verificar ausentes
            ausentes = []
            ruta_drive_pesados = f"{capa.drive_ruta}/{categoria}/{proyecto}/{etapa}/pesados.md"
            anterior = a1.drive.buscar_por_ruta(ruta_drive_pesados) if hasattr(a1, 'drive') else None
            if anterior and anterior.get("content"):
                contenido_anterior = anterior["content"]
                nombres_actuales = {a["nombre"] for a in archivos_todos}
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
            return ResultadoPaso(ok=True, mensaje="Capa no existe", subidos=0)

        subidos = 0
        for archivo in ruta_capa.rglob("*"):
            if not archivo.is_file():
                continue
            size = archivo.stat().st_size
            if not es_archivo_ligero(archivo.name, size):
                continue

            rel_path = archivo.relative_to(maggabox.base)
            ruta_drive = ruta_drive_desde_maggabox(str(rel_path), capa)

            existente = a1.drive.buscar_por_ruta(ruta_drive) if hasattr(a1, 'drive') else None
            if existente and existente.get("size") == size:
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
    """Ejecuta la sincronización base de una hora para una capa (fichas, pesados, ligeros)."""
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


# ────────────────────────────── Sincronización completa multi-capa ──────────────────────────────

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
        resultado["manifiesto"] = {"ok": True, "entradas": len(manifiesto["entradas"]), "version": manifiesto["version"]}
    else:
        resultado["manifiesto"] = {"ok": False, "error": "No se pudo subir manifiesto"}
        resultado["errores"].append("Error subiendo manifiesto")

    return resultado


def sincronizar_todas_las_capas(
    a1: Any,
    maggabox: Any,
    capas: list[Capa],
    ahora: datetime,
    registro_path: Path | None = None,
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


def pasada_sincronizacion_capas(
    a1: Any,
    maggabox: Any,
    ahora: datetime | None = None,
    registro_path: Path | None = None,
) -> dict[str, Any]:
    """Función principal para llamar desde pasada() del director cada 30 min.
    Carga registro, actualiza con inventario, sincroniza capas activas.
    Nunca lanza: envuelve todo en try/except.
    """
    ahora = ahora or datetime.now()
    try:
        # 1. Cargar registro
        registro = cargar_registro(registro_path)
        capas = [dict_a_capa(c) for c in registro.get("capas", [])]

        # Si no hay capas, crear la por defecto
        if not capas:
            capas = [CAPA_POR_DEFECTO]
            guardar_registro(ruta=registro_path, capas=[capa_a_dict(CAPA_POR_DEFECTO)])

        # 2. Actualizar registro con inventario Drive (añade capas "propuesta")
        actualizar_registro_con_inventario(a1, registro_path)

        # 3. Recargar registro con posibles nuevas capas
        registro = cargar_registro(registro_path)
        capas = [dict_a_capa(c) for c in registro.get("capas", [])]

        # 4. Sincronizar todas las capas activas
        resultado = sincronizar_todas_las_capas(a1, maggabox, capas, ahora, registro_path)

        return {"ok": True, "resultado": resultado}
    except Exception as e:
        return {"ok": False, "error": str(e)}


if __name__ == "__main__":
    import sys
    print(json.dumps({"ok": True, "mensaje": "Módulo capas_cuenta.py (BIB1201C) cargado"}, ensure_ascii=False, indent=2))
