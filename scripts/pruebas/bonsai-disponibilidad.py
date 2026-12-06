#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Disponibilidad de modelos Bonsai por tipo de dispositivo (AG1002 · capacidad-1002).

Módulo PURO: no accede a red, credenciales ni git. Lee la tabla de reparto de
`architecture/plan-bonsai-astraura-1201.md` si existe; si no, usa la predeterminada
documentada en `architecture/capas-autoadaptables.md` (tamaños de Ternary Bonsai/Bonsai
1-bit) y `scripts/puente/a1_bonsai.py` (Ternary Bonsai 2 9B, Q2_0). Comprueba si cada
modelo cabe en la RAM libre y genera un informe de texto. Solo stdlib y rutas relativas.
"""
from __future__ import annotations

import os
import re
from typing import Optional

RUTA_PLAN = os.path.join(os.path.dirname(os.path.dirname(os.path.dirname(
    os.path.abspath(__file__)))), "architecture", "plan-bonsai-astraura-1201.md")

DISPOSITIVOS = ("A1 servidor", "Mac", "Maggabox", "Teléfono", "Web/PWA")

TABLA_POR_DEFECTO: dict[str, dict[str, object]] = {
    "A1 servidor": {"modelo": "Ternary Bonsai 2 9B", "tamano_gb": 2.56, "ram_libre_gb": 4.0},
    "Mac": {"modelo": "Ternary Bonsai 8B", "tamano_gb": 1.75, "ram_libre_gb": 8.0},
    "Maggabox": {"modelo": "Ternary Bonsai 2 27B", "tamano_gb": 5.93, "ram_libre_gb": 16.0},
    "Teléfono": {"modelo": "Bonsai 1-bit 1.7B", "tamano_gb": 0.25, "ram_libre_gb": 1.0},
    "Web/PWA": {"modelo": "Ternary Bonsai 4B", "tamano_gb": 0.86, "ram_libre_gb": 1.5},
}


def cabe(tamano_gb: float, ram_libre_gb: float) -> bool:
    """PURA. ¿El modelo (su tamaño en GB) cabe en la RAM libre del dispositivo?"""
    return float(tamano_gb) <= float(ram_libre_gb)


def tabla_por_defecto() -> dict[str, dict[str, object]]:
    """PURA. Copia de la tabla de reparto predeterminada (sin estado compartido mutable)."""
    return {d: dict(v) for d, v in TABLA_POR_DEFECTO.items()}


def _numero(celda: str) -> Optional[float]:
    """PURA. Primer número decimal de una celda («2,56 GB» o «2.56»); None si no hay."""
    m = re.search(r"(\d+(?:[.,]\d+)?)", str(celda or ""))
    return float(m.group(1).replace(",", ".")) if m else None


def _filas_datos(texto: str) -> list[list[str]]:
    """PURA. Filas de datos de la primera tabla markdown: sin cabecera ni separador."""
    filas = [[c.strip() for c in l.strip().strip("|").split("|")]
             for l in str(texto or "").splitlines() if l.strip().startswith("|")]
    datos: list[list[str]] = []
    for i, celdas in enumerate(filas):
        if i == 0 or all(re.fullmatch(r":?-{2,}:?", c) for c in celdas):
            continue
        if len(celdas) >= 4:
            datos.append(celdas)
    return datos


def analizar_tabla(texto: str) -> dict[str, dict[str, object]]:
    """PURA. Convierte el texto de la tabla de reparto en dispositivos → modelo/tamaño/RAM.

    Columnas esperadas: Dispositivo | Modelo | Tamaño (GB) | RAM libre (GB). Si no hay filas
    válidas, devuelve la tabla predeterminada para no quedarse sin informe.
    """
    tabla: dict[str, dict[str, object]] = {}
    for celdas in _filas_datos(texto):
        dispositivo, modelo = celdas[0], celdas[1]
        tamano, ram = _numero(celdas[2]), _numero(celdas[3])
        if not dispositivo or not modelo or tamano is None or ram is None:
            continue
        tabla[dispositivo] = {"modelo": modelo, "tamano_gb": tamano, "ram_libre_gb": ram}
    return tabla or tabla_por_defecto()


def leer_tabla(ruta: Optional[str] = None) -> dict[str, dict[str, object]]:
    """PURA (solo lectura de disco). Lee el plan; si no está o no trae tabla, usa la predeterminada."""
    destino = ruta or RUTA_PLAN
    try:
        with open(destino, encoding="utf-8") as f:
            return analizar_tabla(f.read())
    except OSError:
        return tabla_por_defecto()


def evaluar(tabla: Optional[dict[str, dict[str, object]]] = None) -> list[dict[str, object]]:
    """PURA. Un dict por dispositivo con su modelo, tamaño, RAM libre y si cabe."""
    base = tabla if tabla is not None else tabla_por_defecto()
    filas: list[dict[str, object]] = []
    for dispositivo, datos in base.items():
        tamano = float(str(datos["tamano_gb"]))
        ram = float(str(datos["ram_libre_gb"]))
        filas.append({
            "dispositivo": dispositivo,
            "modelo": str(datos["modelo"]),
            "tamano_gb": tamano,
            "ram_libre_gb": ram,
            "cabe": cabe(tamano, ram),
            "estado": "disponible" if cabe(tamano, ram) else "no cabe",
        })
    return filas


def generar_informe(tabla: Optional[dict[str, dict[str, object]]] = None) -> str:
    """PURA. Informe de texto con la disponibilidad Bonsai de cada dispositivo."""
    filas = evaluar(tabla)
    lineas = ["Informe de disponibilidad Bonsai por dispositivo",
              "=" * 48]
    for f in filas:
        lineas.append(
            "%s · %s (%.2f GB) · RAM libre %.2f GB · %s" % (
                f["dispositivo"], f["modelo"], f["tamano_gb"],
                f["ram_libre_gb"], f["estado"]))
    disponibles = sum(1 for f in filas if f["cabe"])
    lineas.append("-" * 48)
    lineas.append("Disponibles: %d de %d dispositivos" % (disponibles, len(filas)))
    return "\n".join(lineas)


def main() -> int:
    """Imprime el informe leyendo el plan si está; nunca toca red ni credenciales."""
    print(generar_informe(leer_tabla()))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
