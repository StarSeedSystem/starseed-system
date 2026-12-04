#!/usr/bin/env python3
"""Analiza compatibilidad de cuantizaciones con modelos Ternary Bonsai 2.5"""
import json
import sys
from pathlib import Path

CAPACIDADES_PATH = Path("architecture/capacidades.json")

MODELOS = [
    {"id": "ternary-bonsai-2.5-0.5b", "nombre": "Ternary Bonsai 2.5 0.5B", "parametros_b": 0.5, "cuantizacion_nativa": "Q4_0", "version": "2.5"},
    {"id": "ternary-bonsai-2.5-1b", "nombre": "Ternary Bonsai 2.5 1B", "parametros_b": 1.0, "cuantizacion_nativa": "Q4_0", "version": "2.5"},
    {"id": "ternary-bonsai-2.5-3b", "nombre": "Ternary Bonsai 2.5 3B", "parametros_b": 3.0, "cuantizacion_nativa": "Q4_0", "version": "2.5"},
]

CUANTIZACIONES = [
    {"id": "Q2_0", "bpp": 2.0},
    {"id": "Q3_0", "bpp": 3.0},
    {"id": "Q4_0", "bpp": 4.0},
    {"id": "Q5_0", "bpp": 5.0},
    {"id": "Q8_0", "bpp": 8.0},
]

def compatibilidad(modelo_b: float, q_bpp: float) -> str:
    if q_bpp >= 8.0:
        return "optima_memoria"
    if q_bpp >= 5.0:
        return "segura"
    if q_bpp >= 4.0:
        return "segura" if modelo_b >= 1.0 else "advertencia_precision"
    if q_bpp >= 3.0:
        return "advertencia_precision"
    return "no_aplicable"

def main() -> None:
    data = {"modelos": MODELOS, "cuantizaciones": [], "resumen": {"seguras": 0, "advertencias": 0, "optimas_memoria": 0, "no_aplicables": 0}}
    for q in CUANTIZACIONES:
        comp = compatibilidad(1.0, q["bpp"])
        data["cuantizaciones"].append({"id": q["id"], "bpp": q["bpp"], "compatibilidad": comp})
        data["resumen"][{"segura": "seguras", "advertencia_precision": "advertencias", "optima_memoria": "optimas_memoria", "no_aplicable": "no_aplicables"}[comp]] += 1
    json.dump(data, sys.stdout, ensure_ascii=False)

if __name__ == "__main__":
    main()