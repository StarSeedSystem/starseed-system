#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Calibración de umbrales usando casos reales de la libreta.

Módulo puro: no toca disco ni red directamente.
"""

from __future__ import annotations

import json
from typing import Any, Dict, List, Literal, Union


ResultadoUmbral = Dict[str, Union[str, int, float]]


def calibrar_umbrales(
    casos: List[Dict[str, Any]],
    minimo: int = 30,
) -> ResultadoUmbral:
    """Calcula el umbral óptimo por estrato usando casos de la libreta.

    Args:
        casos: Lista de casos con campos {'estrato', 'confianza (0..1)', 'acierto (bool)}.
        minimo: Mínimo de casos por estrato para recalibrar (por defecto 30).

    Returns:
        Dict con:
        - 'estado': 'recalibrado' o 'faltan_datos'
        - 'umbrales': {estrato: umbral_calculado} (solo si hay suficientes casos)
        - 'casos_por_estrato': {estrato: n}
        - 'detalle': {estrato: {umbral: casos_filtrados}} (opcional, para debugging)
    """
    if not casos:
        return {"estado": "faltan_datos", "casos": 0}

    estratos = {}
    for caso in casos:
        if not isinstance(caso, dict):
            continue
        estrato = caso.get("estrato")
        if estrato is None:
            continue
        if estrato not in estratos:
            estratos[estrato] = []
        estratos[estrato].append(caso)

    umbrales = {}
    casos_por_estrato = {}
    detalle = {}

    for estrato, casos_estrato in estratos.items():
        n = len(casos_estrato)
        casos_por_estrato[estrato] = n

        if n < minimo:
            continue

        candidatos = sorted(set(
            round(c.get("confianza", 0), 2)
            for c in casos_estrato
            if isinstance(c.get("confianza"), (int, float))
        ))

        mejor: Union[Dict[str, Any], None] = None
        for cand in candidatos:
            if not (0 <= cand <= 1):
                continue

            fallidos = 0
            total_filtrados = 0
            for c in casos_estrato:
                conf = c.get("confianza")
                if isinstance(conf, (int, float)) and conf >= cand:
                    total_filtrados += 1
                    if c.get("acierto") is False:
                        fallidos += 1

            if total_filtrados == 0:
                continue

            if mejor is None:
                mejor = {"t": cand, "fallos": fallidos, "total": total_filtrados}
            else:
                if fallidos < mejor["fallos"]:
                    mejor = {"t": cand, "fallos": fallidos, "total": total_filtrados}
                elif fallidos == mejor["fallos"]:
                    if total_filtrados > mejor["total"]:
                        mejor = {"t": cand, "fallos": fallidos, "total": total_filtrados}
                    elif total_filtrados == mejor["total"] and cand < mejor["t"]:
                        mejor = {"t": cand, "fallos": fallidos, "total": total_filtrados}

            detalle.setdefault(estrato, {})[cand] = {"fallos": fallidos, "total": total_filtrados}

        if mejor is not None:
            umbrales[estrato] = mejor["t"]

    faltan_datos = any(n < minimo for n in casos_por_estrato.values())

    if faltan_datos:
        return {
            "estado": "faltan_datos",
            "casos_por_estrato": casos_por_estrato,
        }

    return {
        "estado": "recalibrado",
        "umbrales": umbrales,
        "casos_por_estrato": casos_por_estrato,
        "detalle": detalle,
    }


def casos_desde_libreta(
    libreta: List[Dict[str, Any]],
    acierta=lambda e: e.get("_desenlace", {}).get("verdad") is True,
) -> List[Dict[str, Any]]:
    """Extrae casos de la libreta filtrando por etiquetas 'verdad'.

    Solo incluye entradas con desenlace real (etiqueta 'verdad').
    Excluye casos 'debil' (opinión de Jev) y 'sin_dato' (sin desenlace).

    Args:
        libreta: Lista de entradas de la libreta (salida de jev_libreta.construir).
        acierta: Función opcional para determinar si un caso es un acierto.
                 Por defecto, un caso es acierto si el desenlace 'verdad' es True.

    Returns:
        Lista de casos con {'estrato', 'confianza', 'acierto', ...}
    """
    casos = []
    for entrada in libreta:
        if not isinstance(entrada, dict):
            continue

        etiqueta = entrada.get("etiqueta")
        if etiqueta != "verdad":
            continue

        desenlace = entrada.get("_desenlace", {})
        verdad = desenlace.get("verdad")
        if verdad is None:
            continue

        confianza = entrada.get("confianza")
        if not isinstance(confianza, (int, float)):
            continue

        estratos = entrada.get("estratos")
        if not estratos:
            continue
        if isinstance(estratos, str):
            estratos = [estratos]
        estrato = estratos[0] if estratos else None
        if not estrato:
            continue

        casos.append({
            "estrato": estrato,
            "confianza": confianza,
            "acierto": verdad is True,
            "entrada_original": entrada,
        })

    return casos


def escribir_umbrales(
    resultado: Dict[str, Any],
    ruta: str,
) -> None:
    """Escribe el resultado de calibración como JSON.

    Args:
        resultado: Dict con estado, umbrales y casos_por_estrato.
        ruta: Ruta del archivo de salida (se crea si no existe, se sobrescribe si existe).
    """
    with open(ruta, "w", encoding="utf-8", ensure_ascii=False) as f:
        json.dump(resultado, f, ensure_ascii=False, indent=2)


if __name__ == "__main__":
    import sys

    ejemplos = [
        {"estrato": "noul:aprobacion", "confianza": 0.85, "acierto": True},
        {"estrato": "noul:aprobacion", "confianza": 0.75, "acierto": True},
        {"estrato": "noul:aprobacion", "confianza": 0.70, "acierto": False},
        {"estrato": "noul:aprobacion", "confianza": 0.65, "acierto": True},
        {"estrato": "noul:aprobacion", "confianza": 0.90, "acierto": True},
        {"estrato": "noul:aprobacion", "confianza": 0.60, "acierto": False},
        {"estrato": "noul:aprobacion", "confianza": 0.55, "acierto": True},
        {"estrato": "noul:aprobacion", "confianza": 0.50, "acierto": True},
        {"estrato": "noul:aprobacion", "confianza": 0.45, "acierto": False},
        {"estrato": "noul:aprobacion", "confianza": 0.40, "acierto": True},
        {"estrato": "noul:aprobacion", "confianza": 0.35, "acierto": True},
        {"estrato": "noul:aprobacion", "confianza": 0.30, "acierto": False},
        {"estrato": "noul:aprobacion", "confianza": 0.25, "acierto": True},
        {"estrato": "noul:aprobacion", "confianza": 0.20, "acierto": True},
        {"estrato": "noul:aprobacion", "confianza": 0.15, "acierto": False},
        {"estrato": "noul:aprobacion", "confianza": 0.10, "acierto": True},
        {"estrato": "noul:aprobacion", "confianza": 0.95, "acierto": True},
        {"estrato": "noul:aprobacion", "confianza": 0.05, "acierto": True},
        {"estrato": "noul:aprobacion", "confianza": 0.80, "acierto": True},
        {"estrato": "noul:aprobacion", "confianza": 0.72, "acierto": True},
        {"estrato": "noul:aprobacion", "confianza": 0.68, "acierto": True},
        {"estrato": "noul:aprobacion", "confianza": 0.63, "acierto": True},
        {"estrato": "noul:aprobacion", "confianza": 0.58, "acierto": False},
        {"estrato": "noul:aprobacion", "confianza": 0.53, "acierto": True},
        {"estrato": "noul:aprobacion", "confianza": 0.48, "acierto": True},
        {"estrato": "noul:aprobacion", "confianza": 0.43, "acierto": False},
        {"estrato": "noul:aprobacion", "confianza": 0.38, "acierto": True},
        {"estrato": "noul:aprobacion", "confianza": 0.33, "acierto": True},
        {"estrato": "noul:aprobacion", "confianza": 0.28, "acierto": False},
        {"estrato": "noul:aprobacion", "confianza": 0.23, "acierto": True},
    ]

    print("Casos de ejemplo:", len(ejemplos))
    resultado = calibrar_umbrales(ejemplos, minimo=30)
    print("Resultado:", json.dumps(resultado, ensure_ascii=False, indent=2))