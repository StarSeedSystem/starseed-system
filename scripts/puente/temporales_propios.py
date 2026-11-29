# -*- coding: utf-8 -*-
"""Temporales propios y limpieza segura de fugas (MNT1128A, 2026-11-28).

POR QUÉ. El 28-11 el disco de la Mac bajó a 3,4 GB y el enjambre se paró. Dos fugas en la carpeta
temporal del usuario (`getconf DARWIN_USER_TEMP_DIR`): `go-build*` (una cada ~31 min: un MCP lanza
`go run`) y carpetas con nombre de id de build (`<21 caracteres>/web/…`, ~37 MB cada una: el CLI de
Needle al construir el paquete web). Dos defensas:

1. `carpeta_propia(prefijo)`: quien lance una herramienta que ensucia el temporal le da una carpeta
   propia (`TMPDIR`/`GOTMPDIR`) y la borra en `finally`. Así la fuga no nace.
2. `limpiar_fugas(base)`: barre las que ya existen. SOLO los dos patrones exactos, SOLO dentro de
   `base`, SOLO lo que lleva más de 6 h sin tocarse y NUNCA lo que un proceso vivo tiene abierto.
"""
from __future__ import annotations

import contextlib
import os
import re
import shutil
import subprocess
import tempfile
import time
from typing import Callable, Iterator, Optional

ANTIGUEDAD_H = 6.0
_ID_BUILD = re.compile(r"^[A-Za-z0-9_-]{21}$")


def dir_temporal_usuario() -> str:
    """`getconf DARWIN_USER_TEMP_DIR` en macOS; si no hay, el temporal del sistema."""
    try:
        r = subprocess.run(["getconf", "DARWIN_USER_TEMP_DIR"], capture_output=True, text=True, timeout=5)
        ruta = r.stdout.strip()
        if r.returncode == 0 and ruta and os.path.isdir(ruta):
            return ruta
    except Exception:
        pass
    return tempfile.gettempdir()


@contextlib.contextmanager
def carpeta_propia(prefijo: str = "starseed-tmp-", base: Optional[str] = None) -> Iterator[dict]:
    """Da un entorno cuyo temporal (TMPDIR, GOTMPDIR) es una carpeta propia y la borra al salir,
    pase lo que pase. Uso: `with carpeta_propia("needle-") as env: subprocess.run(cmd, env=env)`."""
    carpeta = tempfile.mkdtemp(prefix=prefijo, dir=base)
    env = dict(os.environ, TMPDIR=carpeta, GOTMPDIR=carpeta)
    try:
        yield env
    finally:
        shutil.rmtree(carpeta, ignore_errors=True)


def es_fuga(ruta: str) -> bool:
    """¿`go-build*` o `<21 caracteres>` que contiene SOLO la carpeta `web`? (Mira solo ese interior.)"""
    nombre = os.path.basename(ruta.rstrip("/"))
    if nombre.startswith("go-build") and len(nombre) > len("go-build"):
        return True
    if _ID_BUILD.match(nombre):
        try:
            return os.listdir(ruta) == ["web"]
        except OSError:
            return False
    return False


def _ultimo_toque(ruta: str) -> float:
    mas = 0.0
    for raiz, dirs, archivos in os.walk(ruta):
        for n in [raiz] + [os.path.join(raiz, x) for x in dirs + archivos]:
            try:
                mas = max(mas, os.lstat(n).st_mtime)
            except OSError:
                pass
    return mas


def _tamano(ruta: str) -> int:
    total = 0
    for raiz, _d, archivos in os.walk(ruta):
        for a in archivos:
            try:
                total += os.lstat(os.path.join(raiz, a)).st_size
            except OSError:
                pass
    return total


def abierto_por_proceso(ruta: str) -> bool:
    """¿Algún proceso vivo tiene algo abierto bajo `ruta`? Si `lsof` falla, se supone que sí."""
    try:
        r = subprocess.run(["lsof", "-t", "+D", ruta], capture_output=True, text=True, timeout=30)
    except Exception:
        return True
    return bool(r.stdout.strip()) or r.returncode not in (0, 1)


def limpiar_fugas(base: Optional[str] = None, ahora: Optional[float] = None, antiguedad_h: float = ANTIGUEDAD_H,
                  en_uso: Optional[Callable[[str], bool]] = None) -> dict:
    """Borra de `base` las fugas conocidas viejas y sin proceso dentro. Nunca lanza.
    → {"borradas", "bytes", "omitidas_recientes", "omitidas_en_uso"}"""
    res = {"borradas": 0, "bytes": 0, "omitidas_recientes": 0, "omitidas_en_uso": 0}
    try:
        base = base or dir_temporal_usuario()
        limite = (time.time() if ahora is None else ahora) - antiguedad_h * 3600
        usa = en_uso or abierto_por_proceso
        for nombre in sorted(os.listdir(base)):
            ruta = os.path.join(base, nombre)
            if os.path.islink(ruta) or not os.path.isdir(ruta) or not es_fuga(ruta):
                continue
            if _ultimo_toque(ruta) > limite:
                res["omitidas_recientes"] += 1
            elif usa(ruta):
                res["omitidas_en_uso"] += 1
            else:
                res["bytes"] += _tamano(ruta)
                shutil.rmtree(ruta, ignore_errors=True)
                res["borradas"] += 1
    except Exception:
        pass
    return res
