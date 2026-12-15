#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Informe de cobertura de Jev y Laya entre los sistemas del puente."""
from __future__ import annotations

import argparse
import fnmatch
import json
import sys
from pathlib import Path
from typing import TypedDict


class Fila(TypedDict):
    sistema: str
    usa_jev: bool
    usa_laya: bool
    lineas: int


class Resumen(TypedDict):
    usan_jev: int
    usan_laya: int
    sin_ninguno: list[str]


def escanear(
    raiz: str | Path,
    patrones_sistema: tuple[str, ...] = (
        "director*.py",
        "director-*.py",
        "agenda_*.py",
        "ola_*.py",
    ),
) -> list[Fila]:
    """Lee los sistemas de una carpeta y devuelve sus referencias a Jev y Laya."""
    base = Path(raiz)
    filas: list[Fila] = []
    for archivo in sorted(base.iterdir(), key=lambda ruta: ruta.name):
        if not archivo.is_file() or archivo.suffix != ".py":
            continue
        if not any(fnmatch.fnmatchcase(archivo.name, patron) for patron in patrones_sistema):
            continue
        texto = archivo.read_text(encoding="utf-8", errors="replace")
        texto_min = texto.lower()
        filas.append(
            {
                "sistema": archivo.name,
                "usa_jev": "jev_" in texto_min,
                "usa_laya": "laya" in texto_min,
                "lineas": len(texto.splitlines()),
            }
        )
    return filas


def resumen(filas: list[Fila]) -> Resumen:
    """Cuenta los sistemas que usan cada memoria y lista los que usan ninguna."""
    return {
        "usan_jev": sum(1 for fila in filas if fila["usa_jev"]),
        "usan_laya": sum(1 for fila in filas if fila["usa_laya"]),
        "sin_ninguno": sorted(
            fila["sistema"]
            for fila in filas
            if not fila["usa_jev"] and not fila["usa_laya"]
        ),
    }


def a_markdown(filas: list[Fila]) -> str:
    """Construye la tabla del informe y enumera los sistemas sin Laya."""
    ordenadas = sorted(filas, key=lambda fila: fila["sistema"])
    lineas = [
        "| Sistema | Jev | Laya |",
        "|---|---|---|",
    ]
    for fila in ordenadas:
        jev = "Sí" if fila["usa_jev"] else "No"
        laya = "Sí" if fila["usa_laya"] else "No"
        lineas.append(f"| {fila['sistema']} | {jev} | {laya} |")
    sin_laya = [fila["sistema"] for fila in ordenadas if not fila["usa_laya"]]
    lineas.extend(("", "Sin Laya: " + (", ".join(sin_laya) if sin_laya else "—")))
    return "\n".join(lineas)


def main(argv: list[str] | None = None) -> int:
    """Imprime el informe en Markdown o en JSON."""
    parser = argparse.ArgumentParser(
        description="Informe de cobertura de Jev y Laya entre los sistemas del puente."
    )
    parser.add_argument(
        "--raiz",
        type=Path,
        default=Path(__file__).parent,
        help="Carpeta que contiene los sistemas",
    )
    parser.add_argument("--json", action="store_true", dest="como_json")
    argumentos = parser.parse_args(sys.argv[1:] if argv is None else argv)
    filas = escanear(argumentos.raiz)
    if argumentos.como_json:
        informe = {"resumen": resumen(filas), "sistemas": filas}
        print(json.dumps(informe, ensure_ascii=False, indent=2))
    else:
        print(a_markdown(filas))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
