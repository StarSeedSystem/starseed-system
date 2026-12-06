#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Validador de compatibilidad de modelos Ternary Bonsai locales (CAP1002).

Módulo puro: lee SOLO directorios locales de modelos (nunca red ni credenciales) con la
stdlib. Compara el peso en disco de cada `.gguf` con la RAM de Mac 8 GB, A1 12 GB y
Maggabox 3 GB. El mínimo de RAM se estima con la fórmula del catálogo de capas
`ram_min_mb = ceil((disco_mb × 1,5 + 1024) / 512) × 512`; la decisión es pura y `main`
solo enlaza la lectura local con la salida JSON.
"""
from __future__ import annotations

import argparse
import json
import math
import os
import re
import sys
from typing import Iterable, Optional

APARATOS = (
    {"id": "mac", "nombre": "Mac 8 GB", "capacidad_gb": 8.0},
    {"id": "a1", "nombre": "A1 12 GB", "capacidad_gb": 12.0},
    {"id": "maggabox", "nombre": "Maggabox 3 GB", "capacidad_gb": 3.0},
)
MB = 1024 * 1024
_PATRON_B = re.compile(r"(?i)(\d+(?:\.\d+)?)\s*b(?![a-z0-9])")


def es_ruta_local(ruta: str) -> bool:
    """PURA. Una ruta con esquema (`http://`, `s3://`…) no es local."""
    return bool(ruta) and "://" not in str(ruta)


def extraer_parametros_b(nombre: str) -> Optional[float]:
    """PURA. Billones de parámetros del nombre (`Ternary-Bonsai-2-9B`, `1.7B`)."""
    coincidencias = _PATRON_B.findall(str(nombre or ""))
    return float(coincidencias[-1]) if coincidencias else None


def requisito_ram_mb(disco_mb: float) -> int:
    """PURA. RAM mínima del catálogo: ceil((disco_mb × 1,5 + 1024) / 512) × 512."""
    return int(math.ceil((max(0.0, disco_mb) * 1.5 + 1024) / 512) * 512)


def es_apto(requisito_mb: float, capacidad_gb: float) -> bool:
    """PURA. Apto si la RAM mínima cabe en la capacidad del aparato."""
    return requisito_mb <= capacidad_gb * 1024


def evaluar_modelo(nombre: str, bytes_en_disco: int, parametros_b: Optional[float] = None,
                   aparatos: Iterable[dict] = APARATOS) -> dict:
    """PURA. Una fila por modelo con su peso, su RAM mínima y la compatibilidad."""
    peso = max(0, int(bytes_en_disco))
    ram_mb = requisito_ram_mb(math.ceil(peso / MB))
    return {
        "nombre": nombre,
        "tamano_gb": round(peso / (1024 ** 3), 3),
        "parametros_b": parametros_b if parametros_b is not None else extraer_parametros_b(nombre),
        "ram_min_gb": round(ram_mb / 1024, 2),
        "compatibilidad": [
            {"aparato": aparato["id"], "capacidad_gb": aparato["capacidad_gb"],
             "apto": es_apto(ram_mb, aparato["capacidad_gb"])}
            for aparato in aparatos
        ],
    }


def leer_modelos(directorio: str) -> list:
    """Lee SOLO un directorio local y devuelve los `.gguf` con su tamaño real."""
    if not es_ruta_local(directorio):
        raise ValueError("ruta no local: " + str(directorio))
    ruta = os.path.expanduser(directorio)
    if not os.path.isdir(ruta):
        raise FileNotFoundError("no es un directorio: " + ruta)
    modelos = []
    with os.scandir(ruta) as entradas:
        for entrada in sorted(entradas, key=lambda e: e.name):
            if entrada.name.lower().endswith(".gguf") and entrada.is_file():
                modelos.append({"nombre": entrada.name, "bytes_en_disco": entrada.stat().st_size})
    return modelos


def validar(directorios: Iterable[str], aparatos: Iterable[dict] = APARATOS) -> dict:
    """Valida todos los modelos de los directorios locales dados."""
    aparatos = tuple(aparatos)
    modelos = []
    for directorio in directorios:
        for modelo in leer_modelos(directorio):
            modelos.append(evaluar_modelo(modelo["nombre"], modelo["bytes_en_disco"],
                                          aparatos=aparatos))
    return {
        "aparatos": [{"id": a["id"], "nombre": a["nombre"], "capacidad_gb": a["capacidad_gb"]}
                     for a in aparatos],
        "modelos": modelos,
    }


def main(argv: Optional[list] = None) -> int:
    """CLI: imprime el JSON de compatibilidad de los modelos de los directorios dados."""
    parser = argparse.ArgumentParser(description="Compatibilidad de modelos Ternary Bonsai locales")
    parser.add_argument("directorios", nargs="+", help="directorios locales con modelos .gguf")
    args = parser.parse_args(argv)
    try:
        print(json.dumps(validar(args.directorios), ensure_ascii=False, indent=2))
    except (OSError, ValueError) as error:
        print(json.dumps({"error": str(error)}, ensure_ascii=False))
        return 2
    return 0


if __name__ == "__main__":
    sys.exit(main())
