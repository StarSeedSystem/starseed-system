"""Operaciones JSON comunes del Puente: mirar, leer para escribir y escribir atómicamente."""
from __future__ import annotations

import json
import os
import tempfile
from pathlib import Path
from typing import Any


class ErrorLecturaJSON(OSError):
    """El JSON no se pudo leer y el destino no debe reemplazarse."""


def leer_para_mirar(ruta: str | Path, defecto: Any = None) -> Any:
    """Devuelve el JSON legible o el defecto si la lectura no es posible."""
    try:
        with Path(ruta).open(encoding="utf-8") as archivo:
            return json.load(archivo)
    except (OSError, ValueError):
        return defecto


def leer_para_escribir(ruta: str | Path) -> Any:
    """Devuelve el JSON legible; si falla, aborta con un error propio."""
    try:
        with Path(ruta).open(encoding="utf-8") as archivo:
            return json.load(archivo)
    except (OSError, ValueError) as error:
        raise ErrorLecturaJSON("No se pudo leer el JSON: %s" % ruta) from error


def escribir_atomico(ruta: str | Path, datos: Any) -> None:
    """Escribe JSON en un temporal propio y lo publica con os.replace."""
    destino = Path(ruta)
    destino.parent.mkdir(parents=True, exist_ok=True)
    prefijo = ".%s.tmp-%d-" % (destino.name, os.getpid())
    descriptor, temporal = tempfile.mkstemp(dir=destino.parent, prefix=prefijo)
    try:
        with os.fdopen(descriptor, "w", encoding="utf-8") as archivo:
            json.dump(datos, archivo, ensure_ascii=False, indent=1)
            archivo.write("\n")
            archivo.flush()
            os.fsync(archivo.fileno())
        os.replace(temporal, destino)
    except BaseException:
        try:
            os.unlink(temporal)
        except FileNotFoundError:
            pass
        raise
