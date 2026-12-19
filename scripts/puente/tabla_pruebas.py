#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Tabla de pruebas de MetaGenesis: registro e importación automática.

Escribe eventos en `~/.starseed/produccion/pruebas-tabla.jsonl` con el mismo formato
que `src/lib/pruebas/tabla-pruebas-servidor.ts` (EventoTabla).

Importa sin duplicar (id estable):
- comprobaciones de `pruebas-comprobaciones.json`
- rondas de aparatos de `bateria-1128.json`
- catálogo de la malla (`claude/pruebas/catalogo-malla-completo-1130.md` si existe)
"""
from __future__ import annotations

import argparse
import datetime
import hashlib
import json
import os
import re
import sys
from pathlib import Path
from typing import Any

# ──────────────────────────────────────────────────────────────────────────────
# Tipos y constantes (espejo de tabla-pruebas-servidor.ts)
# ──────────────────────────────────────────────────────────────────────────────

TIPOS_PRUEBA = (
    "unitaria", "integracion", "extremo-a-extremo", "malla-por-capa", "aparato",
    "rendimiento", "seguridad", "accesibilidad", "visual", "manual", "nativa", "ia",
)
ESTADOS_PRUEBA = ("pendiente", "en-curso", "superada", "fallida", "bloqueada")
RESULTADOS_PRUEBA = ("bien", "falla", "pendiente")

NOMBRE_ARCHIVO = "pruebas-tabla.jsonl"
COMPROBACIONES_ARCHIVO = "pruebas-comprobaciones.json"
BATERIA_ARCHIVO = "bateria-1128.json"
CATALOGO_MALLA_MD = Path(__file__).resolve().parents[2] / "claude" / "pruebas" / "catalogo-malla-completo-1130.md"


def carpeta_produccion() -> Path:
    return Path(os.environ.get("STARSEED_PRODUCCION_DIR") or Path.home() / ".starseed" / "produccion")


def ruta_tabla() -> Path:
    return carpeta_produccion() / NOMBRE_ARCHIVO


def ruta_comprobaciones() -> Path:
    return carpeta_produccion() / COMPROBACIONES_ARCHIVO


def ruta_bateria() -> Path:
    return carpeta_produccion() / BATERIA_ARCHIVO


def _ahora_iso() -> str:
    return datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def _id_estable(*partes: str) -> str:
    """Genera un id estable a partir de las partes dadas (hash corto)."""
    base = "|".join(partes)
    return hashlib.sha256(base.encode()).hexdigest()[:16]


def _validar_tipo(t: str) -> bool:
    return t in TIPOS_PRUEBA


def _validar_estado(e: str) -> bool:
    return e in ESTADOS_PRUEBA


def _validar_resultado(r: str) -> bool:
    return r in RESULTADOS_PRUEBA


def _leer_json(ruta: Path) -> dict[str, Any] | None:
    try:
        return json.loads(ruta.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None


def _leer_jsonl(ruta: Path) -> list[dict[str, Any]]:
    eventos = []
    try:
        for linea in ruta.read_text(encoding="utf-8").splitlines():
            linea = linea.strip()
            if not linea:
                continue
            try:
                eventos.append(json.loads(linea))
            except ValueError:
                pass
    except OSError:
        pass
    return eventos


def _escribir_evento(evento: dict[str, Any]) -> None:
    ruta = ruta_tabla()
    ruta.parent.mkdir(parents=True, exist_ok=True)
    with ruta.open("a", encoding="utf-8") as f:
        f.write(json.dumps(evento, ensure_ascii=False) + "\n")


def _ids_existentes() -> set[str]:
    """Devuelve el set de ids de pruebas ya registrados en la tabla."""
    ids = set()
    for ev in _leer_jsonl(ruta_tabla()):
        accion = ev.get("accion", {})
        if accion.get("tipo") == "registrar":
            prueba = accion.get("prueba", {})
            if isinstance(prueba, dict) and prueba.get("id"):
                ids.add(str(prueba["id"]))
    return ids


# ──────────────────────────────────────────────────────────────────────────────
# Registrar una prueba (CLI y función)
# ──────────────────────────────────────────────────────────────────────────────

def registrar(
    *,
    id: str,
    titulo: str,
    tipo: str,
    area: str,
    plataforma: str,
    version: str,
    capa: str | None = None,
    estado: str = "pendiente",
    resultado: str = "pendiente",
    aprobacion: dict[str, str] | None = None,
    notas: list[str] | None = None,
    observaciones_futuras: list[str] | None = None,
    evidencia: list[dict[str, str]] | None = None,
    registrada_por: str = "director",
    quien: str = "director",
    guardian_mando: bool = False,
    t: str | None = None,
) -> bool:
    """Registra una prueba nueva en la tabla (evento 'registrar').

    Returns True si se registró, False si ya existía (id duplicado).
    """
    if not _validar_tipo(tipo):
        raise ValueError(f"tipo no válido: {tipo}")
    if not _validar_estado(estado):
        raise ValueError(f"estado no válido: {estado}")
    if not _validar_resultado(resultado):
        raise ValueError(f"resultado no válido: {resultado}")

    if id in _ids_existentes():
        return False

    prueba = {
        "id": id,
        "titulo": titulo[:200],
        "tipo": tipo,
        "area": area[:100],
        "plataforma": plataforma[:50],
        "version": version[:50],
        "estado": estado,
        "resultado": resultado,
        "aprobacion": aprobacion,
        "notas": (notas or [])[:50],
        "observacionesFuturas": (observaciones_futuras or [])[:50],
        "evidencia": evidencia or [],
        "registradaPor": registrada_por[:60],
    }
    if capa:
        prueba["capa"] = capa[:50]

    evento = {
        "accion": {"tipo": "registrar", "prueba": prueba},
        "t": t or _ahora_iso(),
        "quien": quien[:60],
        "guardianMando": guardian_mando,
    }
    _escribir_evento(evento)
    return True


# ──────────────────────────────────────────────────────────────────────────────
# Importar fuentes existentes
# ──────────────────────────────────────────────────────────────────────────────

def _importar_comprobaciones(datos: dict[str, Any] | None) -> int:
    """Importa comprobaciones de pruebas-comprobaciones.json como pruebas tipo 'aparato'."""
    if not datos:
        return 0
    contador = 0
    pruebas = datos.get("pruebas", {})
    for num_str, p in pruebas.items():
        version = p.get("version", "")
        sha = p.get("sha", "")
        for c in p.get("comprobaciones", []):
            cid = c.get("id", "")
            texto = c.get("texto", "")
            aparato = c.get("aparato", "")
            estado_c = c.get("estado", "pendiente")
            id_prueba = _id_estable("comp", num_str, cid)
            titulo = f"Comprobación {num_str}.{cid}: {texto[:100]}"
            tipo = "aparato"
            area = f"prueba-{num_str}"
            plataforma = aparato or "desconocido"
            ver = f"{version}-{sha[:8]}" if sha else (version or "sin-version")
            res = "bien" if estado_c == "bien" else ("falla" if estado_c == "falla" else "pendiente")
            est = "superada" if estado_c == "bien" else ("fallida" if estado_c == "falla" else "pendiente")
            notas = []
            if c.get("nota"):
                notas.append(c["nota"])
            if c.get("senal"):
                notas.append(f"señal: {c['senal']}")
            registrar(
                id=id_prueba,
                titulo=titulo,
                tipo=tipo,
                area=area,
                plataforma=plataforma,
                version=ver,
                estado=est,
                resultado=res,
                notas=notas,
                registrada_por="importacion-comprobaciones",
                observaciones_futuras=[f"origen: comprobacion {num_str}.{cid}"],
            )
            contador += 1
    return contador


def _importar_bateria(datos: dict[str, Any] | None) -> int:
    """Importa rondas de aparatos de bateria-1128.json como pruebas tipo 'aparato'/'malla-por-capa'."""
    if not datos:
        return 0
    contador = 0
    for p in datos.get("pruebas", []):
        pid = p.get("id", "")
        if not pid:
            continue
        id_prueba = _id_estable("bateria", pid)
        titulo = p.get("titulo", pid)
        bloque = p.get("bloque", "")
        antena = p.get("antena", "")
        aparatos = p.get("aparatos", [])
        plataforma = "+".join(aparatos) if aparatos else "malla"
        version = f"{datos.get('bateria', '1128')}-{bloque}"
        tipo = "malla-por-capa" if antena else "aparato"
        area = f"{bloque}-{antena}" if antena else bloque
        observaciones = [f"bateria: {datos.get('bateria', '1128')}", f"bloque: {bloque}"]
        if antena:
            observaciones.append(f"antena: {antena}")
        if p.get("par"):
            observaciones.append(f"par: {p['par']}")
        registrar(
            id=id_prueba,
            titulo=titulo,
            tipo=tipo,
            area=area,
            plataforma=plataforma,
            version=version,
            estado="pendiente",
            resultado="pendiente",
            registrada_por="importacion-bateria",
            observaciones_futuras=observaciones,
        )
        contador += 1
    return contador


def _importar_catalogo_malla_md(ruta: Path) -> int:
    """Importa catálogo de la malla desde archivo markdown (si existe)."""
    if not ruta.exists():
        return 0
    texto = ruta.read_text(encoding="utf-8")
    contador = 0
    # Buscar líneas tipo tabla markdown con IDs de prueba
    # Formato esperado: | ID | Título | ... |
    for linea in texto.splitlines():
        linea = linea.strip()
        if not linea.startswith("|") or linea.startswith("|---"):
            continue
        partes = [p.strip() for p in linea.split("|")[1:-1]]
        if len(partes) < 2:
            continue
        pid = partes[0]
        titulo = partes[1]
        if not pid or pid.upper() == "ID":
            continue
        id_prueba = _id_estable("catalogo", pid)
        registrar(
            id=id_prueba,
            titulo=titulo[:200],
            tipo="malla-por-capa",
            area="catalogo-malla",
            plataforma="malla",
            version="catalogo-1130",
            estado="pendiente",
            resultado="pendiente",
            registrada_por="importacion-catalogo",
            observaciones_futuras=[f"origen: catalogo-malla-completo-1130.md", f"id-original: {pid}"],
        )
        contador += 1
    return contador


def importar_todo() -> dict[str, int]:
    """Importa todas las fuentes disponibles sin duplicar.

    Returns dict con contadores por fuente.
    """
    resultados = {"comprobaciones": 0, "bateria": 0, "catalogo_malla": 0}

    # Comprobaciones
    datos_comp = _leer_json(ruta_comprobaciones())
    resultados["comprobaciones"] = _importar_comprobaciones(datos_comp)

    # Batería de aparatos
    datos_bat = _leer_json(ruta_bateria())
    resultados["bateria"] = _importar_bateria(datos_bat)

    # Catálogo malla (markdown)
    resultados["catalogo_malla"] = _importar_catalogo_malla_md(CATALOGO_MALLA_MD)

    return resultados


# ──────────────────────────────────────────────────────────────────────────────
# CLI
# ──────────────────────────────────────────────────────────────────────────────

def _cli_registrar(args: argparse.Namespace) -> int:
    ok = registrar(
        id=args.id,
        titulo=args.titulo,
        tipo=args.tipo,
        area=args.area,
        plataforma=args.plataforma,
        version=args.version,
        capa=args.capa,
        estado=args.estado,
        resultado=args.resultado,
        notas=args.notas.split(",") if args.notas else [],
        observaciones_futuras=args.obs.split(",") if args.obs else [],
        registrada_por=args.quien,
        quien=args.quien,
        guardian_mando=args.guardian,
    )
    if ok:
        print(f"registrada: {args.id}")
        return 0
    print(f"ya existe: {args.id}")
    return 1


def _cli_importar(args: argparse.Namespace) -> int:
    res = importar_todo()
    print(f"comprobaciones: {res['comprobaciones']}")
    print(f"bateria: {res['bateria']}")
    print(f"catalogo_malla: {res['catalogo_malla']}")
    print(f"total: {sum(res.values())}")
    return 0


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description="Tabla de pruebas de MetaGenesis")
    sub = ap.add_subparsers(dest="orden", required=True)

    r = sub.add_parser("registrar", help="registrar una prueba nueva")
    r.add_argument("id")
    r.add_argument("titulo")
    r.add_argument("tipo", choices=TIPOS_PRUEBA)
    r.add_argument("area")
    r.add_argument("plataforma")
    r.add_argument("version")
    r.add_argument("--capa", default="")
    r.add_argument("--estado", default="pendiente", choices=ESTADOS_PRUEBA)
    r.add_argument("--resultado", default="pendiente", choices=RESULTADOS_PRUEBA)
    r.add_argument("--notas", default="", help="lista separada por comas")
    r.add_argument("--obs", default="", help="observaciones futuras, separadas por comas")
    r.add_argument("--quien", default="director")
    r.add_argument("--guardian", action="store_true")

    i = sub.add_parser("importar", help="importar fuentes existentes sin duplicar")
    i.add_argument("--solo", choices=["comprobaciones", "bateria", "catalogo"], default="")

    a = ap.parse_args(argv)

    if a.orden == "registrar":
        return _cli_registrar(a)
    if a.orden == "importar":
        return _cli_importar(a)
    return 1


if __name__ == "__main__":
    sys.exit(main())
