#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Capas de la cuenta: registro, inventario Drive, sincronía bidireccional y manifiesto (BIB1201C).

Registro en ~/.starseed/produccion/capas-cuenta.json.
Inventario de carpetas raíz de StarSeed en Drive → capas «propuesta».
Sincronía Maggabox ↔ Drive (A1 con credenciales, Maggabox por mb.sh).
Manifiesto versionado por capa para Biblioteca y contexto_agente.py.
Llamada cada 30 min desde pasada() del director (try/except, no frena).
Pruebas sin red.
"""
from __future__ import annotations

import hashlib
import json
import os
import subprocess
import sys
import time
from dataclasses import asdict, dataclass
from datetime import datetime
from pathlib import Path
from typing import Any


# ────────────────────────────── Constantes ──────────────────────────────

_DEFAULT_REGISTRO_RUTA = Path.home() / ".starseed" / "produccion" / "capas-cuenta.json"
_REGISTRO_RUTA_OVERRIDE: Path | None = None
INTERVALO_SEGUNDOS = 30 * 60  # 30 minutos


def _registro_ruta() -> Path:
    """Ruta del registro (permite override para tests)."""
    return _REGISTRO_RUTA_OVERRIDE or _DEFAULT_REGISTRO_RUTA


def set_registro_ruta_override(ruta: Path | None) -> None:
    """Establece override de la ruta del registro (para tests)."""
    global _REGISTRO_RUTA_OVERRIDE
    _REGISTRO_RUTA_OVERRIDE = ruta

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

LIMITE_LIGERO_MB = 25
LIMITE_LIGERO_BYTES = LIMITE_LIGERO_MB * 1024 * 1024

CARPETAS_RAIZ_STARSEED = [
    "Pláticas y videos",
    "Fundación StarSeed",
    "Identidad StarSeed",
    "Producción StarSeed",
    "Investigación StarSeed",
    "Diseño StarSeed",
    "Documentación StarSeed",
]


# ────────────────────────────── Tipos ──────────────────────────────

@dataclass
class CapaCuenta:
    id: str
    nombre: str
    maggabox_ruta: str
    drive_ruta: str
    estado: str = "propuesta"  # propuesta, activa, pausada
    drive_id_raiz: str | None = None
    canal_metagenesis: str | None = None
    actualizado: str | None = None


@dataclass
class EntradaManifiesto:
    nombre: str
    ruta_relativa: str
    drive_id: str | None
    sha256: str
    size_bytes: int
    mtime: str
    origen: str  # maggabox, drive, ambos, conflicto, ausente
    tipo: str  # archivo, carpeta, pesado_indice
    variacion: int = 0
    ausente_desde: str | None = None


@dataclass
class ResultadoSincronia:
    ok: bool
    capa_id: str
    mensaje: str = ""
    entradas_manifiesto: int = 0
    conflictos: int = 0
    subidos_drive: int = 0
    creados_maggabox: int = 0
    errores: list[str] = None  # type: ignore[assignment]

    def __post_init__(self):
        if self.errores is None:
            self.errores = []


# ────────────────────────────── Registro ──────────────────────────────

def _leer_registro() -> dict[str, Any]:
    ruta = _registro_ruta()
    if ruta.exists():
        try:
            with open(ruta, encoding="utf-8") as f:
                data = json.load(f)
                if isinstance(data, dict) and "capas" in data:
                    return data
        except (OSError, ValueError):
            pass
    return {"version": 1, "capas": []}


def _guardar_registro(registro: dict[str, Any]) -> bool:
    try:
        ruta = _registro_ruta()
        ruta.parent.mkdir(parents=True, exist_ok=True)
        with open(ruta, "w", encoding="utf-8") as f:
            json.dump(registro, f, ensure_ascii=False, indent=2)
        return True
    except OSError:
        return False


def obtener_capas_registradas() -> list[CapaCuenta]:
    registro = _leer_registro()
    capas = []
    for c in registro.get("capas", []):
        capas.append(CapaCuenta(**c))
    return capas


def registrar_capa(capa: CapaCuenta) -> bool:
    registro = _leer_registro()
    existentes = {c["id"]: i for i, c in enumerate(registro["capas"])}
    capa.actualizado = datetime.now().isoformat()
    if capa.id in existentes:
        registro["capas"][existentes[capa.id]] = asdict(capa)
    else:
        registro["capas"].append(asdict(capa))
    return _guardar_registro(registro)


def actualizar_estado_capa(capa_id: str, estado: str) -> bool:
    registro = _leer_registro()
    for c in registro["capas"]:
        if c["id"] == capa_id:
            c["estado"] = estado
            c["actualizado"] = datetime.now().isoformat()
            return _guardar_registro(registro)
    return False


# ────────────────────────────── Inventario Drive ──────────────────────────────

def _ejecutar_mb_sh(comando: list[str]) -> tuple[bool, str]:
    """Ejecuta mb.sh en la Maggabox vía SSH. Devuelve (ok, salida)."""
    try:
        resultado = subprocess.run(
            ["mb.sh"] + comando,
            capture_output=True,
            text=True,
            timeout=60,
        )
        return resultado.returncode == 0, resultado.stdout.strip()
    except (subprocess.TimeoutExpired, FileNotFoundError, OSError) as e:
        return False, str(e)


def _listar_carpetas_raiz_drive(a1: Any) -> list[dict[str, Any]]:
    """Lista carpetas en la raíz de Drive que coincidan con StarSeed."""
    if not hasattr(a1, "drive") or not hasattr(a1.drive, "listar_carpeta"):
        return []
    try:
        # Asumimos que la raíz es "root" o similar
        carpetas = a1.drive.listar_carpeta("root") or []
        resultado = []
        for c in carpetas:
            nombre = c.get("name", "")
            if any(nombre.startswith(rs) for rs in CARPETAS_RAIZ_STARSEED):
                resultado.append({
                    "id": c.get("id"),
                    "nombre": nombre,
                    "ruta": nombre,
                })
        return resultado
    except Exception:
        return []


def inventariar_capas_desde_drive(a1: Any) -> list[CapaCuenta]:
    """Crea capas 'propuesta' a partir de carpetas raíz de StarSeed en Drive."""
    carpetas = _listar_carpetas_raiz_drive(a1)
    capas = []
    for carpeta in carpetas:
        nombre = carpeta["nombre"]
        # Normalizar para id y rutas
        id_base = nombre.lower().replace(" ", "-").replace("á", "a").replace("é", "e").replace("í", "i").replace("ó", "o").replace("ú", "u")
        id_capa = f"starseed-{id_base}"
        maggabox_ruta = f"capas_privadas/maggasukha/{id_base}"
        drive_ruta = nombre
        capa = CapaCuenta(
            id=id_capa,
            nombre=nombre,
            maggabox_ruta=maggabox_ruta,
            drive_ruta=drive_ruta,
            estado="propuesta",
            drive_id_raiz=carpeta["id"],
            canal_metagenesis=_canal_para_capa(nombre),
        )
        capas.append(capa)
    return capas


def _canal_para_capa(nombre: str) -> str:
    mapa = {
        "Pláticas y videos": "Producción audiovisual · diseño",
        "Fundación StarSeed": "Fundación · gobernanza",
        "Identidad StarSeed": "Identidad · marca",
        "Producción StarSeed": "Producción audiovisual · diseño",
        "Investigación StarSeed": "Investigación · alcance",
        "Diseño StarSeed": "Diseño · interfaz",
        "Documentación StarSeed": "Documentación · biblioteca",
    }
    return mapa.get(nombre, "General")


def asegurar_capas_base(a1: Any) -> list[CapaCuenta]:
    """Asegura que existan las capas base (Producción StarSeed + inventario Drive)."""
    capas_existentes = {c.id: c for c in obtener_capas_registradas()}
    capas_nuevas = []

    # Capa base: Producción StarSeed (siempre activa)
    id_base = "produccion-starseed"
    if id_base not in capas_existentes:
        capa_base = CapaCuenta(
            id=id_base,
            nombre="Producción StarSeed",
            maggabox_ruta="capas_privadas/maggasukha/produccion-starseed",
            drive_ruta="Pláticas y videos/Producción StarSeed",
            estado="activa",
            drive_id_raiz="1VdO_wGAMjJM4bGoIRIF_WovlZyYMuwqY",
            canal_metagenesis="Producción audiovisual · diseño",
            actualizado=datetime.now().isoformat(),
        )
        registrar_capa(capa_base)
        capas_nuevas.append(capa_base)
    else:
        capas_nuevas.append(capas_existentes[id_base])

    # Inventario desde Drive
    for capa in inventariar_capas_desde_drive(a1):
        if capa.id not in capas_existentes:
            registrar_capa(capa)
            capas_nuevas.append(capa)
        else:
            capas_nuevas.append(capas_existentes[capa.id])

    return capas_nuevas


# ────────────────────────────── Utilidades ──────────────────────────────

def _sha256_archivo(ruta: Path) -> str:
    h = hashlib.sha256()
    with open(ruta, "rb") as f:
        for chunk in iter(lambda: f.read(8192), b""):
            h.update(chunk)
    return h.hexdigest()


def es_archivo_ligero(nombre: str, size_bytes: int) -> bool:
    if size_bytes > LIMITE_LIGERO_BYTES:
        return False
    ext = os.path.splitext(nombre.lower())[1]
    return ext in EXTENSIONES_LIGERAS


def mime_type_desde_extension(ext: str) -> str:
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


def ruta_drive_desde_maggabox(ruta_maggabox: str, capa: CapaCuenta) -> str:
    if ruta_maggabox.startswith(capa.maggabox_ruta + "/"):
        rel = ruta_maggabox[len(capa.maggabox_ruta) + 1:]
        return f"{capa.drive_ruta}/{rel}"
    return f"{capa.drive_ruta}/{ruta_maggabox}"


def ruta_maggabox_desde_drive(ruta_drive: str, capa: CapaCuenta) -> str:
    if ruta_drive.startswith(capa.drive_ruta + "/"):
        rel = ruta_drive[len(capa.drive_ruta) + 1:]
        return f"{capa.maggabox_ruta}/{rel}"
    return f"{capa.maggabox_ruta}/{ruta_drive}"


# ────────────────────────────── Sincronía ──────────────────────────────

def _crear_carpetas_faltantes(maggabox: Any, a1: Any, capa: CapaCuenta) -> tuple[int, int]:
    """Crea carpetas que falten en ambos lados. Devuelve (creadas_mb, creadas_drive)."""
    creadas_mb = 0
    creadas_drive = 0

    # En Maggabox: asegurar que existe la ruta base
    if not maggabox.existe(capa.maggabox_ruta):
        maggabox.escribir_archivo(f"{capa.maggabox_ruta}/.keep", "")
        creadas_mb += 1

    # En Drive: listar y crear estructura básica si falta
    if hasattr(a1, "drive") and hasattr(a1.drive, "crear_carpeta"):
        try:
            # Verificar si existe la carpeta raíz
            if capa.drive_id_raiz:
                # La carpeta ya existe (tenemos su ID)
                pass
            else:
                # Crear carpeta raíz en Drive
                a1.drive.crear_carpeta(capa.drive_ruta, "root")
                creadas_drive += 1
        except Exception:
            pass

    return creadas_mb, creadas_drive


def _sincronizar_drive_a_maggabox(maggabox: Any, a1: Any, capa: CapaCuenta, ahora: datetime) -> ResultadoSincronia:
    """Baja Docs de Drive a Maggabox como .md + enlace."""
    resultado = ResultadoSincronia(ok=True, capa_id=capa.id)
    if not hasattr(a1, "drive") or not hasattr(a1.drive, "listar_recursivo"):
        return resultado

    try:
        archivos_drive = a1.drive.listar_recursivo(capa.drive_ruta) or []
        for arch in archivos_drive:
            ruta_drive = arch.get("path", "")
            nombre = arch.get("name", "")
            mime = arch.get("mimeType", "")
            drive_id = arch.get("id")

            # Solo Google Docs (se exportan a .md)
            if mime != "application/vnd.google-apps.document":
                continue

            ruta_mb = ruta_maggabox_desde_drive(ruta_drive, capa)
            ruta_md = ruta_mb.replace(".gdoc", ".md") if ruta_mb.endswith(".gdoc") else ruta_mb + ".md"

            # Exportar a markdown
            contenido = a1.drive.exportar_doc(drive_id, "text/markdown") if hasattr(a1.drive, "exportar_doc") else None
            if contenido is None:
                continue

            # Añadir enlace al original al final
            enlace = f"\n\n---\n*Original en Drive: https://drive.google.com/file/d/{drive_id}/view*"
            contenido_con_enlace = contenido + enlace

            maggabox.escribir_archivo(ruta_md, contenido_con_enlace)
            resultado.creados_maggabox += 1

    except Exception as e:
        resultado.ok = False
        resultado.errores.append(f"Drive→Maggabox: {e}")

    return resultado


def _sincronizar_maggabox_a_drive(maggabox: Any, a1: Any, capa: CapaCuenta, ahora: datetime) -> ResultadoSincronia:
    """Sube archivos ligeros nuevos de Maggabox a Drive; pesados → pesados.md."""
    resultado = ResultadoSincronia(ok=True, capa_id=capa.id)
    if not hasattr(a1, "drive") or not hasattr(a1.drive, "crear_o_actualizar"):
        return resultado

    try:
        archivos_mb = maggabox.listar_recursivo(capa.maggabox_ruta) or []
        for arch in archivos_mb:
            ruta_rel = arch.get("ruta", "")
            nombre = os.path.basename(ruta_rel)
            size = arch.get("size", 0)
            mtime = arch.get("modified", ahora)

            # Saltar .keep y metadatos
            if nombre in (".keep", "pesados.md", "manifiesto.json"):
                continue

            ruta_drive = ruta_drive_desde_maggabox(ruta_rel, capa)
            existente = a1.drive.buscar_por_ruta(ruta_drive) if hasattr(a1.drive, "buscar_por_ruta") else None

            if existente and existente.get("size") == size:
                continue  # Ya está sincronizado

            if es_archivo_ligero(nombre, size):
                # Subir archivo ligero
                contenido = maggabox.leer_archivo(ruta_rel)
                if contenido is not None:
                    mime = mime_type_desde_extension(os.path.splitext(nombre)[1])
                    a1.drive.crear_o_actualizar(ruta_drive, contenido, mime)
                    resultado.subidos_drive += 1
            else:
                # Pesado: actualizar pesados.md en la etapa correspondiente
                etapa_dir_drive = os.path.dirname(ruta_drive)
                ruta_pesados = f"{etapa_dir_drive}/pesados.md"
                # Convertir ruta de Drive a Maggabox para listar archivos
                etapa_dir_mb = ruta_maggabox_desde_drive(etapa_dir_drive, capa)
                _actualizar_pesados_md_etapa(maggabox, a1, capa, etapa_dir_mb, ruta_pesados, ahora)

    except Exception as e:
        resultado.ok = False
        resultado.errores.append(f"Maggabox→Drive: {e}")

    return resultado


def _actualizar_pesados_md_etapa(
    maggabox: Any, a1: Any, capa: CapaCuenta, etapa_dir_mb: str, ruta_pesados_drive: str, ahora: datetime
) -> None:
    """Genera y sube pesados.md para una etapa."""
    archivos_pesados = []
    ausentes = []

    # Buscar archivos pesados en la etapa en Maggabox
    for arch in maggabox.listar_recursivo(etapa_dir_mb) or []:
        if not arch.get("is_file"):
            continue
        nombre = os.path.basename(arch["ruta"])
        size = arch["size"]
        if size > LIMITE_LIGERO_BYTES or os.path.splitext(nombre.lower())[1] in EXTENSIONES_PESADAS:
            sha = maggabox.sha256(arch["ruta"]) if hasattr(maggabox, "sha256") else ""
            archivos_pesados.append({
                "nombre": nombre,
                "size": size,
                "sha256": sha,
                "ruta_maggabox": arch["ruta"],
            })

    # Leer pesados.md anterior para detectar ausentes
    anterior = a1.drive.buscar_por_ruta(ruta_pesados_drive) if hasattr(a1.drive, "buscar_por_ruta") else None
    if anterior and anterior.get("content"):
        nombres_actuales = {a["nombre"] for a in archivos_pesados}
        for linea in anterior["content"].split("\n"):
            if "|" in linea and not linea.startswith("| Archivo") and not linea.startswith("|---"):
                partes = [p.strip() for p in linea.split("|")]
                if len(partes) >= 2:
                    nombre_ant = partes[1].strip()
                    if nombre_ant and nombre_ant not in nombres_actuales and nombre_ant != "Archivo":
                        ausentes.append({"nombre": nombre_ant, "fecha": ahora.strftime("%Y-%m-%d")})

    # Generar y subir
    lineas = [
        f"# Archivos pesados — actualizado {ahora.strftime('%Y-%m-%d')}",
        "",
        "| Archivo | Tamaño | SHA256 | Ruta en Maggabox |",
        "|---------|--------|--------|------------------|",
    ]
    for arch in archivos_pesados:
        size_mb = arch["size"] / (1024 * 1024)
        lineas.append(f"| {arch['nombre']} | {size_mb:.1f} MB | {arch['sha256'][:16]}... | {arch['ruta_maggabox']} |")

    if ausentes:
        lineas.extend(["", "## Ausentes", "", "| Archivo | Ausente desde |", "|---------|---------------|"])
        for aus in ausentes:
            lineas.append(f"| {aus['nombre']} | {aus['fecha']} |")

    contenido = "\n".join(lineas) + "\n"
    a1.drive.crear_o_actualizar(ruta_pesados_drive, contenido, "text/markdown")


def _detectar_conflictos(maggabox: Any, a1: Any, capa: CapaCuenta) -> list[dict[str, Any]]:
    """Detecta conflictos (mismo archivo, contenido distinto)."""
    conflictos = []
    if not hasattr(a1, "drive") or not hasattr(a1.drive, "buscar_por_ruta"):
        return conflictos

    for arch in maggabox.listar_recursivo(capa.maggabox_ruta) or []:
        if not arch.get("is_file"):
            continue
        ruta_rel = arch["ruta"]
        nombre = os.path.basename(ruta_rel)
        size = arch["size"]
        sha_mb = maggabox.sha256(ruta_rel) if hasattr(maggabox, "sha256") else ""

        ruta_drive = ruta_drive_desde_maggabox(ruta_rel, capa)
        drive_arch = a1.drive.buscar_por_ruta(ruta_drive)

        if drive_arch and drive_arch.get("size") != size:
            conflictos.append({
                "archivo": nombre,
                "ruta_relativa": ruta_rel,
                "ruta_drive": ruta_drive,
                "maggabox": {"size": size, "sha256": sha_mb},
                "drive": {"size": drive_arch.get("size"), "id": drive_arch.get("id")},
                "fecha_deteccion": datetime.now().isoformat(),
            })
    return conflictos


def _resolver_conflicto_como_variaciones(
    maggabox: Any, a1: Any, capa: CapaCuenta, conflicto: dict[str, Any], ahora: datetime
) -> ResultadoSincronia:
    """Resuelve conflicto guardando ambas versiones como variaciones."""
    resultado = ResultadoSincronia(ok=True, capa_id=capa.id, conflictos=1)
    try:
        ruta_rel = conflicto["ruta_relativa"]
        ruta_drive = conflicto["ruta_drive"]

        # Versión Maggabox → variación v1
        contenido_mb = maggabox.leer_archivo(ruta_rel)
        if contenido_mb is not None:
            ext = os.path.splitext(ruta_rel)[1]
            stem = os.path.splitext(os.path.basename(ruta_rel))[0]
            var1 = f"{stem}_v1_maggabox{ext}"
            ruta_var1 = os.path.join(os.path.dirname(ruta_rel), var1)
            maggabox.escribir_archivo(ruta_var1, contenido_mb)
            ruta_drive_var1 = ruta_drive_desde_maggabox(ruta_var1, capa)
            mime = mime_type_desde_extension(ext)
            a1.drive.crear_o_actualizar(ruta_drive_var1, contenido_mb, mime)

        # Versión Drive → variación v2
        drive_arch = a1.drive.buscar_por_ruta(ruta_drive)
        if drive_arch and drive_arch.get("content") is not None:
            contenido_drive = drive_arch["content"]
            ext = os.path.splitext(ruta_rel)[1]
            stem = os.path.splitext(os.path.basename(ruta_rel))[0]
            var2 = f"{stem}_v2_drive{ext}"
            ruta_var2 = os.path.join(os.path.dirname(ruta_rel), var2)
            maggabox.escribir_archivo(ruta_var2, contenido_drive)
            ruta_drive_var2 = ruta_drive_desde_maggabox(ruta_var2, capa)
            mime = mime_type_desde_extension(ext)
            a1.drive.crear_o_actualizar(ruta_drive_var2, contenido_drive, mime)

        resultado.mensaje = f"Conflicto resuelto como variaciones para {conflicto['archivo']}"
    except Exception as e:
        resultado.ok = False
        resultado.errores.append(f"Resolver conflicto: {e}")
    return resultado


def _marcar_ausentes_en_manifiesto(manifiesto: dict[str, Any], archivos_actuales: set[str], ahora: datetime) -> dict[str, Any]:
    """Marca como 'ausente' las entradas que ya no existen en Maggabox."""
    for entrada in manifiesto.get("entradas", []):
        if entrada["ruta_relativa"] not in archivos_actuales and entrada["origen"] != "ausente":
            entrada["origen"] = "ausente"
            entrada["ausente_desde"] = ahora.isoformat()
    manifiesto["actualizado"] = ahora.isoformat()
    return manifiesto


def _generar_manifiesto_capa(maggabox: Any, a1: Any, capa: CapaCuenta, ahora: datetime) -> dict[str, Any]:
    """Genera manifiesto.json versionado de la capa."""
    entradas = []
    archivos_actuales = set()

    for arch in maggabox.listar_recursivo(capa.maggabox_ruta) or []:
        if not arch.get("is_file"):
            continue
        ruta_rel = arch["ruta"]
        nombre = os.path.basename(ruta_rel)
        size = arch["size"]
        mtime = arch.get("modified", ahora).isoformat() if hasattr(arch.get("modified"), "isoformat") else ahora.isoformat()
        sha = maggabox.sha256(ruta_rel) if hasattr(maggabox, "sha256") else ""

        archivos_actuales.add(ruta_rel)

        # Buscar en Drive
        ruta_drive = ruta_drive_desde_maggabox(ruta_rel, capa)
        drive_arch = a1.drive.buscar_por_ruta(ruta_drive) if hasattr(a1.drive, "buscar_por_ruta") else None
        drive_id = drive_arch.get("id") if drive_arch else None

        # Determinar origen
        if drive_arch and drive_arch.get("size") == size:
            origen = "ambos"
        elif drive_arch:
            origen = "conflicto"
        else:
            origen = "maggabox"

        tipo = "pesado_indice" if size > LIMITE_LIGERO_BYTES or os.path.splitext(nombre.lower())[1] in EXTENSIONES_PESADAS else "archivo"

        entradas.append(asdict(EntradaManifiesto(
            nombre=nombre,
            ruta_relativa=ruta_rel,
            drive_id=drive_id,
            sha256=sha,
            size_bytes=size,
            mtime=mtime,
            origen=origen,
            tipo=tipo,
        )))

    # Marcar ausentes (archivos que estaban en manifiesto anterior pero ya no existen)
    manifiesto_anterior = None
    if hasattr(a1.drive, "buscar_por_ruta"):
        ant = a1.drive.buscar_por_ruta(f"{capa.drive_ruta}/manifiesto.json")
        if ant and ant.get("content"):
            try:
                manifiesto_anterior = json.loads(ant["content"])
            except ValueError:
                pass

    if manifiesto_anterior:
        for entrada_ant in manifiesto_ant.get("entradas", []):
            if entrada_ant["ruta_relativa"] not in archivos_actuales:
                entradas.append(asdict(EntradaManifiesto(
                    nombre=entrada_ant["nombre"],
                    ruta_relativa=entrada_ant["ruta_relativa"],
                    drive_id=entrada_ant.get("drive_id"),
                    sha256=entrada_ant.get("sha256", ""),
                    size_bytes=entrada_ant.get("size_bytes", 0),
                    mtime=entrada_ant.get("mtime", ahora.isoformat()),
                    origen="ausente",
                    tipo=entrada_ant.get("tipo", "archivo"),
                    variacion=entrada_ant.get("variacion", 0),
                    ausente_desde=ahora.isoformat(),
                )))

    entradas.sort(key=lambda e: e["ruta_relativa"])

    return {
        "version": 1,
        "capa_id": capa.id,
        "capa_nombre": capa.nombre,
        "actualizado": ahora.isoformat(),
        "entradas": entradas,
    }


def _subir_manifiesto_a_drive(a1: Any, capa: CapaCuenta, manifiesto: dict[str, Any]) -> bool:
    try:
        ruta = f"{capa.drive_ruta}/manifiesto.json"
        contenido = json.dumps(manifiesto, ensure_ascii=False, indent=2)
        a1.drive.crear_o_actualizar(ruta, contenido, "application/json")
        return True
    except Exception:
        return False


def sincronizar_capa(maggabox: Any, a1: Any, capa: CapaCuenta, ahora: datetime | None = None) -> ResultadoSincronia:
    """Sincronización completa de una capa."""
    if ahora is None:
        ahora = datetime.now()

    if capa.estado != "activa":
        return ResultadoSincronia(ok=True, capa_id=capa.id, mensaje=f"Saltada (estado={capa.estado})")

    resultado = ResultadoSincronia(ok=True, capa_id=capa.id)

    # 1. Crear carpetas faltantes
    creadas_mb, creadas_drive = _crear_carpetas_faltantes(maggabox, a1, capa)
    resultado.creados_maggabox += creadas_mb

    # 2. Drive → Maggabox (Docs → .md)
    res_dm = _sincronizar_drive_a_maggabox(maggabox, a1, capa, ahora)
    resultado.creados_maggabox += res_dm.creados_maggabox
    if not res_dm.ok:
        resultado.ok = False
        resultado.errores.extend(res_dm.errores)

    # 3. Maggabox → Drive (ligeros + pesados.md)
    res_md = _sincronizar_maggabox_a_drive(maggabox, a1, capa, ahora)
    resultado.subidos_drive += res_md.subidos_drive
    if not res_md.ok:
        resultado.ok = False
        resultado.errores.extend(res_md.errores)

    # 4. Detectar y resolver conflictos
    conflictos = _detectar_conflictos(maggabox, a1, capa)
    for conflicto in conflictos:
        res_conf = _resolver_conflicto_como_variaciones(maggabox, a1, capa, conflicto, ahora)
        if res_conf.ok:
            resultado.conflictos += 1
        else:
            resultado.ok = False
            resultado.errores.extend(res_conf.errores)

    # 5. Generar y subir manifiesto
    manifiesto = _generar_manifiesto_capa(maggabox, a1, capa, ahora)
    if _subir_manifiesto_a_drive(a1, capa, manifiesto):
        resultado.entradas_manifiesto = len(manifiesto["entradas"])
    else:
        resultado.ok = False
        resultado.errores.append("Error subiendo manifiesto")

    # 6. Actualizar registro
    capa.actualizado = ahora.isoformat()
    registrar_capa(capa)

    return resultado


def sincronizar_todas_las_capas(maggabox: Any, a1: Any, ahora: datetime | None = None) -> dict[str, Any]:
    """Sincroniza todas las capas activas."""
    if ahora is None:
        ahora = datetime.now()

    capas = obtener_capas_registradas()
    resultados = {}
    for capa in capas:
        if capa.estado == "activa":
            res = sincronizar_capa(maggabox, a1, capa, ahora)
            # Convertir a dict para consistencia
            resultados[capa.id] = {
                "ok": res.ok,
                "capa_id": res.capa_id,
                "mensaje": res.mensaje,
                "entradas_manifiesto": res.entradas_manifiesto,
                "conflictos": res.conflictos,
                "subidos_drive": res.subidos_drive,
                "creados_maggabox": res.creados_maggabox,
                "errores": res.errores,
            }
        else:
            resultados[capa.id] = {"ok": True, "saltada": True, "motivo": f"estado={capa.estado}"}

    ok_global = all(r.get("ok", True) for r in resultados.values())
    return {
        "ok": ok_global,
        "timestamp": ahora.isoformat(),
        "capas": resultados,
    }


# ────────────────────────────── Lectura de manifiesto ──────────────────────────────

def leer_manifiesto_capa(capa_id: str, a1: Any) -> dict[str, Any] | None:
    """Lee el manifiesto.json de una capa desde Drive."""
    capas = {c.id: c for c in obtener_capas_registradas()}
    capa = capas.get(capa_id)
    if not capa or not hasattr(a1, "drive") or not hasattr(a1.drive, "buscar_por_ruta"):
        return None

    archivo = a1.drive.buscar_por_ruta(f"{capa.drive_ruta}/manifiesto.json")
    if archivo and archivo.get("content"):
        try:
            return json.loads(archivo["content"])
        except ValueError:
            pass
    return None


def obtener_archivos_por_proyecto_etapa(manifiesto: dict[str, Any], proyecto: str, etapa: str, capa_maggabox_ruta: str | None = None) -> list[dict[str, Any]]:
    """Filtra entradas del manifiesto por proyecto y etapa (para contexto_agente.py).
    
    Si se proporciona `capa_maggabox_ruta`, las rutas en el manifiesto son relativas a la base
    de Maggabox (ej: "capas_privadas/maggasukha/capa/Proyecto/Etapa/archivo"), y se elimina
    el prefijo de la capa antes de filtrar.
    """
    prefijo = f"{proyecto}/{etapa}/"
    resultados = []
    for e in manifiesto.get("entradas", []):
        ruta = e["ruta_relativa"]
        # Si la ruta incluye el prefijo de la capa, quitarlo
        if capa_maggabox_ruta and ruta.startswith(capa_maggabox_ruta + "/"):
            ruta = ruta[len(capa_maggabox_ruta) + 1:]
        if ruta.startswith(prefijo):
            resultados.append(e)
    return resultados


# ────────────────────────────── Programación (pasada del director) ──────────────────────────────

_ULTIMA_SINCRONIA = 0.0


def _puede_sincronizar() -> bool:
    global _ULTIMA_SINCRONIA
    ahora = time.time()
    if ahora - _ULTIMA_SINCRONIA >= INTERVALO_SEGUNDOS:
        _ULTIMA_SINCRONIA = ahora
        return True
    return False


def pasada_sincronia_cuentas(maggabox: Any, a1: Any) -> dict[str, Any] | None:
    """Llamada desde pasada() del director cada ~30 min. try/except, no frena."""
    if not _puede_sincronizar():
        return None

    try:
        # Asegurar capas base + inventario
        asegurar_capas_base(a1)

        # Sincronizar todas las capas activas
        return sincronizar_todas_las_capas(maggabox, a1)
    except Exception as e:
        return {"ok": False, "error": str(e), "timestamp": datetime.now().isoformat()}


# ────────────────────────────── CLI ──────────────────────────────

if __name__ == "__main__":
    import argparse

    parser = argparse.ArgumentParser(description="Gestión de capas de la cuenta (BIB1201C)")
    parser.add_argument("--listar", action="store_true", help="Lista capas registradas")
    parser.add_argument("--inventariar", action="store_true", help="Inventaria capas desde Drive (requiere A1)")
    parser.add_argument("--sincronizar", metavar="CAPA_ID", help="Sincroniza una capa (requiere Maggabox y A1)")
    parser.add_argument("--sincronizar-todas", action="store_true", help="Sincroniza todas las capas activas")
    parser.add_argument("--manifiesto", metavar="CAPA_ID", help="Muestra manifiesto de una capa")
    args = parser.parse_args()

    if args.listar:
        for c in obtener_capas_registradas():
            print(f"{c.id} | {c.nombre} | {c.estado} | {c.maggabox_ruta} ↔ {c.drive_ruta}")
        sys.exit(0)

    print(json.dumps({"ok": True, "mensaje": "Módulo capas_cuenta.py cargado"}, ensure_ascii=False, indent=2))
