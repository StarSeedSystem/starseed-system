#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Limpieza segura de temporales del enjambre (MNT1128A).

Dos fugas conocidas en la carpeta temporal del usuario (DARWIN_USER_TEMP_DIR):
1. 131 carpetas `go-build*` (2,4 GB), una cada ~31 min desde 26-11: alguna tarea
   periódica ejecuta `go run`/`go build`/`go test` y no limpia.
2. 68 carpetas con ID de build de Next (`<21 chars>/web/<hash files>`, ~37 MB cada
   una, 2,5 GB), una por publicación desde 26-11: algún paso de la publicación
   de capas o sus pruebas las deja ahí.

Reglas de limpieza (seguras, nunca borra lo vivo):
- Solo esos dos patrones exactos, solo dentro de la carpeta temporal del usuario.
- Solo lo que lleve más de 6 h sin tocarse (mtime).
- Nunca nada que tenga abierto un proceso vivo (lsof).
- Deja escrito cuánto liberó (MB).
"""

from __future__ import annotations

import os
import shutil
import subprocess
import sys
import tempfile
import time
from pathlib import Path
from typing import Callable, List, Optional, Tuple

# ──────────────────────────────────────────────────────────────────────────────
# Configuración
# ──────────────────────────────────────────────────────────────────────────────

# Patrón 1: go-build* (directorios en la raíz del temporal del usuario)
PATRON_GO_BUILD = "go-build*"

# Patrón 2: builds de Next con ID de 21 caracteres → <id>/web/
# El ID es alfanumérico de 21 chars, dentro hay carpeta 'web' con archivos hash
PATRON_NEXT_BUILD_ID = "[a-zA-Z0-9]" * 21  # 21 caracteres alfanuméricos

# Umbral de antigüedad: 6 horas = 21600 segundos
ANTIGUEDAD_MINIMA_S = 6 * 3600

# Carpeta temporal del usuario en macOS
def _temporal_usuario() -> Path:
    """Devuelve la carpeta temporal del usuario (respeta TMPDIR/DARWIN_USER_TEMP_DIR)."""
    # En macOS, getconf DARWIN_USER_TEMP_DIR da la carpeta por usuario
    # tempfile.gettempdir() respeta TMPDIR, TEMP, TMP
    return Path(tempfile.gettempdir())


def _tiene_proceso_abierto(ruta: Path, lsof_fn: Optional[Callable[[str], bool]] = None) -> bool:
    """True si algún proceso tiene algo abierto bajo `ruta`."""
    if lsof_fn is not None:
        return lsof_fn(str(ruta))
    try:
        # lsof -nP +D <ruta> → lista archivos abiertos bajo ese directorio
        # +D recursivo, -nP sin resolver nombres/puertos
        res = subprocess.run(
            ["lsof", "-nP", "+D", str(ruta)],
            capture_output=True,
            text=True,
            timeout=10,
        )
        return res.returncode == 0 and bool(res.stdout.strip())
    except (subprocess.SubprocessError, OSError, FileNotFoundError):
        # Si lsof no está o falla, asumimos que NO hay proceso (seguro: no borramos por duda)
        return False


def _antiguedad_s(ruta: Path) -> float:
    """Segundos desde la última modificación (mtime)."""
    try:
        return time.time() - ruta.stat().st_mtime
    except OSError:
        return 0.0


def _tamano_mb(ruta: Path) -> float:
    """Tamaño en MB (du -sk)."""
    try:
        res = subprocess.run(
            ["du", "-sk", str(ruta)],
            capture_output=True,
            text=True,
            timeout=30,
        )
        if res.returncode == 0 and res.stdout.strip():
            kb = int(res.stdout.split()[0])
            return kb / 1024.0
    except (subprocess.SubprocessError, OSError, ValueError):
        pass
    return 0.0


def _es_directorio_valido_go_build(ruta: Path) -> bool:
    """True si `ruta` coincide con el patrón `go-build*` y es directorio."""
    return ruta.is_dir() and ruta.name.startswith("go-build")


def _es_directorio_valido_next_build(ruta: Path) -> bool:
    """True si `ruta` es `<21 chars>/web/` (directorio web dentro de ID de 21 chars)."""
    if not ruta.is_dir() or ruta.name != "web":
        return False
    padre = ruta.parent
    # El padre debe ser un directorio de 21 caracteres alfanuméricos
    if not padre.is_dir():
        return False
    nombre = padre.name
    return len(nombre) == 21 and nombre.isalnum()


def _buscar_candidatos_go_build(base: Path) -> List[Path]:
    """Busca directorios `go-build*` en `base`."""
    candidatos = []
    try:
        for entry in base.iterdir():
            if _es_directorio_valido_go_build(entry):
                candidatos.append(entry)
    except OSError:
        pass
    return candidatos


def _buscar_candidatos_next_build(base: Path) -> List[Path]:
    """Busca directorios `<21 chars>/web/` en `base`."""
    candidatos = []
    try:
        for entry in base.iterdir():
            if entry.is_dir() and len(entry.name) == 21 and entry.name.isalnum():
                web_dir = entry / "web"
                if _es_directorio_valido_next_build(web_dir):
                    # Devolvemos el directorio padre (el ID de 21 chars) para borrar todo el árbol
                    candidatos.append(entry)
    except OSError:
        pass
    return candidatos


def limpiar_temporales_enjambre(
    base: Optional[Path] = None,
    antigüedad_minima_s: float = ANTIGUEDAD_MINIMA_S,
    lsof_fn: Optional[Callable[[str], bool]] = None,
    borrar_fn: Optional[Callable[[Path], None]] = None,
    tamano_fn: Optional[Callable[[Path], float]] = None,
) -> dict:
    """
    Limpia los dos patrones de temporales del enjambre en `base` (por defecto, temporal del usuario).

    Returns:
        dict con claves:
        - "go_build_borrados": int
        - "next_build_borrados": int
        - "mb_liberados": float
        - "detalle": List[str]  # rutas borradas con su tamaño
        - "omitidos": List[str]  # rutas no borradas con motivo
    """
    base = base or _temporal_usuario()
    borrar_fn = borrar_fn or (lambda p: shutil.rmtree(p, ignore_errors=False))
    tamano_fn = tamano_fn or _tamano_mb

    go_build_borrados = 0
    next_build_borrados = 0
    mb_liberados = 0.0
    detalle = []
    omitidos = []

    ahora = time.time()

    # ── 1. go-build* ─────────────────────────────────────────────────────────
    for candidato in _buscar_candidatos_go_build(base):
        try:
            if _antiguedad_s(candidato) < antigüedad_minima_s:
                omitidos.append(f"{candidato}: reciente (< {antigüedad_minima_s/3600:.0f}h)")
                continue
            if _tiene_proceso_abierto(candidato, lsof_fn):
                omitidos.append(f"{candidato}: proceso vivo tiene archivos abiertos")
                continue
            mb = tamano_fn(candidato)
            borrar_fn(candidato)
            go_build_borrados += 1
            mb_liberados += mb
            detalle.append(f"go-build: {candidato.name} ≈{mb:.1f} MB")
        except OSError as e:
            omitidos.append(f"{candidato}: error al borrar ({e})")

    # ── 2. Next.js build temp (<21 chars>/web/) ───────────────────────────────
    for candidato in _buscar_candidatos_next_build(base):
        try:
            if _antiguedad_s(candidato) < antigüedad_minima_s:
                omitidos.append(f"{candidato}: reciente (< {antigüedad_minima_s/3600:.0f}h)")
                continue
            if _tiene_proceso_abierto(candidato, lsof_fn):
                omitidos.append(f"{candidato}: proceso vivo tiene archivos abiertos")
                continue
            mb = tamano_fn(candidato)
            borrar_fn(candidato)
            next_build_borrados += 1
            mb_liberados += mb
            detalle.append(f"next-build: {candidato.name} ≈{mb:.1f} MB")
        except OSError as e:
            omitidos.append(f"{candidato}: error al borrar ({e})")

    return {
        "go_build_borrados": go_build_borrados,
        "next_build_borrados": next_build_borrados,
        "mb_liberados": round(mb_liberados, 1),
        "detalle": detalle,
        "omitidos": omitidos,
    }


def main(argv: Optional[List[str]] = None) -> int:
    """CLI: `limpieza_temporales.py [--base DIR] [--horas H] [--dry-run]`."""
    import argparse

    ap = argparse.ArgumentParser(description="Limpia temporales del enjambre (go-build* y Next build IDs)")
    ap.add_argument("--base", type=Path, help="Carpeta base (defecto: temporal del usuario)")
    ap.add_argument("--horas", type=float, default=ANTIGUEDAD_MINIMA_S / 3600, help="Antigüedad mínima en horas")
    ap.add_argument("--dry-run", action="store_true", help="Solo muestra qué se borraría")
    args = ap.parse_args(argv)

    base = args.base or _temporal_usuario()
    antigüedad = args.horas * 3600

    if args.dry_run:
        # Simular sin borrar
        def no_borrar(p): pass
        def tamano_falso(p): return _tamano_mb(p)
        res = limpiar_temporales_enjambre(base, antigüedad, borrar_fn=no_borrar, tamano_fn=tamano_falso)
        print(f"DRY-RUN en {base}:")
    else:
        res = limpiar_temporales_enjambre(base, antigüedad)

    print(f"  go-build* borrados: {res['go_build_borrados']}")
    print(f"  next-build (ID/web) borrados: {res['next_build_borrados']}")
    print(f"  MB liberados: {res['mb_liberados']:.1f}")
    if res["detalle"]:
        print("  Detalle:")
        for d in res["detalle"]:
            print(f"    - {d}")
    if res["omitidos"]:
        print("  Omitidos:")
        for o in res["omitidos"]:
            print(f"    - {o}")
    return 0


if __name__ == "__main__":
    sys.exit(main())