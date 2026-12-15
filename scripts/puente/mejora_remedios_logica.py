#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Módulo puro para análisis de remedios que no funcionan.

No toca disco, no usa red. Solo lógica pura para:
- Resumir el libro de remedios (intentos, éxitos, tasa)
- Proponer pausar los que fallan sistemáticamente
- Proponer destacar los que funcionan bien
"""
from __future__ import annotations

import time
from typing import Any


# ── Constantes ────────────────────────────────────────────────────────────────

RESULTADOS_EXITO = ("ok", "hecho", "resuelto")
SEGUNDOS_POR_DIA = 86400


# ── Funciones públicas ────────────────────────────────────────────────────────

def resumir_remedios(
    libro: list[dict[str, Any]],
    ahora: float | None = None,
    ventana_dias: int = 14,
) -> dict[str, dict[str, float | int]]:
    """Resumen de remedios del libro.

    Cada entrada del libro: {"remedio": str, "resultado": str, "t": float}.
    Resultado "ok"/"hecho"/"resuelto" = éxito; cualquier otro = fallo.
    Entradas sin remedio o mal formadas se ignoran.
    Con `ahora` se descartan las más viejas que `ventana_dias` días.

    Returns:
        {remedio: {"intentos": int, "exitos": int, "tasa": float}} con tasa en 0..1 a 2 decimales.
    """
    ahora = time.time() if ahora is None else float(ahora)
    corte = ahora - ventana_dias * SEGUNDOS_POR_DIA

    estadisticas: dict[str, dict[str, int]] = {}

    for entrada in libro:
        if not isinstance(entrada, dict):
            continue
        remedio = entrada.get("remedio")
        if not isinstance(remedio, str) or not remedio:
            continue
        t = entrada.get("t")
        if not isinstance(t, (int, float)):
            continue
        if t < corte:
            continue

        resultado = entrada.get("resultado")
        es_exito = isinstance(resultado, str) and resultado in RESULTADOS_EXITO

        stats = estadisticas.setdefault(remedio, {"intentos": 0, "exitos": 0})
        stats["intentos"] += 1
        if es_exito:
            stats["exitos"] += 1

    # Convertir a formato de salida con tasa redondeada
    salida: dict[str, dict[str, float | int]] = {}
    for remedio, stats in estadisticas.items():
        intentos = stats["intentos"]
        exitos = stats["exitos"]
        tasa = round(exitos / intentos, 2) if intentos else 0.0
        salida[remedio] = {"intentos": intentos, "exitos": exitos, "tasa": tasa}

    return salida


def proponer_pausas(
    resumen: dict[str, dict[str, float | int]],
    minimo_intentos: int = 5,
    tasa_minima: float = 0.3,
) -> list[dict[str, Any]]:
    """Remedios que fallan mucho → proponer pausar.

    Criterio: intentos >= minimo_intentos Y tasa < tasa_minima.
    Devuelve lista ordenada de peor a mejor tasa.
    Motivo en español: "Falló X de Y intentos."
    NO modifica nada: solo propone.
    """
    candidatos = []
    for remedio, datos in resumen.items():
        intentos = int(datos.get("intentos", 0))
        tasa = float(datos.get("tasa", 0.0))
        if intentos >= minimo_intentos and tasa < tasa_minima:
            exitos = int(datos.get("exitos", 0))
            fallidos = intentos - exitos
            candidatos.append({
                "remedio": remedio,
                "intentos": intentos,
                "tasa": tasa,
                "propuesta": "pausar",
                "motivo": f"Falló {fallidos} de {intentos} intentos.",
            })

    # Ordenar de peor a mejor tasa (ascendente)
    candidatos.sort(key=lambda x: x["tasa"])
    return candidatos


def proponer_destacados(
    resumen: dict[str, dict[str, float | int]],
    minimo_intentos: int = 5,
    tasa_minima: float = 0.8,
) -> list[dict[str, Any]]:
    """Remedios que funcionan bien → proponer destacar.

    Criterio: intentos >= minimo_intentos Y tasa >= tasa_minima.
    Devuelve lista ordenada de mejor a peor tasa.
    Motivo en español: "Funcionó X de Y intentos."
    NO modifica nada: solo propone.
    """
    candidatos = []
    for remedio, datos in resumen.items():
        intentos = int(datos.get("intentos", 0))
        tasa = float(datos.get("tasa", 0.0))
        if intentos >= minimo_intentos and tasa >= tasa_minima:
            exitos = int(datos.get("exitos", 0))
            candidatos.append({
                "remedio": remedio,
                "intentos": intentos,
                "tasa": tasa,
                "propuesta": "destacar",
                "motivo": f"Funcionó {exitos} de {intentos} intentos.",
            })

    # Ordenar de mejor a peor tasa (descendente)
    candidatos.sort(key=lambda x: x["tasa"], reverse=True)
    return candidatos
