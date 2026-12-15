#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Informe de cobertura de Jev y Laya en los sistemas de MetaGenesis."""

import os
import sys
import json
import fnmatch
from typing import List, Dict, Any, Tuple


def escanear(raiz: str, patrones_sistema: Tuple[str, ...] = ("director*.py", "director-*.py", "agenda_*.py", "ola_*.py")) -> List[Dict[str, Any]]:
    """Escanea la carpeta en busca de sistemas Python y detecta uso de jev y laya."""
    resultados = []
    if not os.path.exists(raiz):
        return resultados

    for nombre in sorted(os.listdir(raiz)):
        if not nombre.endswith(".py"):
            continue
        coincide = any(fnmatch.fnmatch(nombre, p) for p in patrones_sistema)
        if not coincide:
            continue
        ruta_archivo = os.path.join(raiz, nombre)
        if not os.path.isfile(ruta_archivo):
            continue
        try:
            with open(ruta_archivo, encoding="utf-8", errors="ignore") as f:
                contenido = f.read()
        except Exception:
            contenido = ""

        lineas = contenido.splitlines()
        usa_jev = any("jev_" in l or "jev_libreta" in l or "jev_captura" in l for l in lineas)
        usa_laya = any("laya" in l for l in lineas)

        resultados.append({
            "sistema": nombre,
            "usa_jev": usa_jev,
            "usa_laya": usa_laya,
            "lineas": len(lineas)
        })
    return resultados


def resumen(filas: List[Dict[str, Any]]) -> Dict[str, Any]:
    """Cuenta cuántos usan jev, laya y lista los que no usan ninguno."""
    total = len(filas)
    con_jev = sum(1 for f in filas if f["usa_jev"])
    con_laya = sum(1 for f in filas if f["usa_laya"])
    sin_ninguno = [f["sistema"] for f in filas if not f["usa_jev"] and not f["usa_laya"]]
    return {
        "total": total,
        "con_jev": con_jev,
        "con_laya": con_laya,
        "sin_ninguno": sin_ninguno
    }


def a_markdown(filas: List[Dict[str, Any]]) -> str:
    """Genera una tabla Markdown ordenada por nombre con columnas Sistema / Jev / Laya y Sin Laya."""
    filas_ordenadas = sorted(filas, key=lambda x: x["sistema"])
    res = resumen(filas)
    
    lineas = [
        "# Informe de Cobertura de Jev y Laya",
        "",
        "| Sistema | Jev | Laya |",
        "|---|---|---|"
    ]
    for f in filas_ordenadas:
        jev_str = "Sí" if f["usa_jev"] else "No"
        laya_str = "Sí" if f["usa_laya"] else "No"
        lineas.append(f"| {f['sistema']} | {jev_str} | {laya_str} |")

    lineas.append("")
    sin_laya_lista = [f["sistema"] for f in filas_ordenadas if not f["usa_laya"]]
    lineas.append("Sin Laya: " + ", ".join(sin_laya_lista))
    return "\n".join(lineas) + "\n"


def main() -> None:
    """Punto de entrada: escanea scripts/puente y muestra Markdown. Acepta --json."""
    import argparse
    import json

    parser = argparse.ArgumentParser(description="Informe de cobertura Jev y Laya")
    parser.add_argument("--json", action="store_true", help="Salida JSON en lugar de Markdown")
    args = parser.parse_args()

    raiz = os.environ.get("STARSEED_ROOT") or "/home/runner/work/_temp/starseed-wt/JEV1214B/scripts/puente"
    filas = escanear(raiz)

    if args.json:
        print(json.dumps(resumen(filas), ensure_ascii=False, indent=2))
    else:
        print(a_markdown(filas))
