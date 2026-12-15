#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Lógica pura para analizar el libro de remedios y proponer pausas/destacados (DMC1214C).

Sin E/S, sin red: solo funciones puras que reciben listas/dicts y devuelven dicts/listas.
"""
from __future__ import annotations


RESULTADOS_EXITO = {"ok", "hecho", "resuelto"}
SEGUNDOS_POR_DIA = 24 * 3600


def resumir_remedios(
    libro: list[dict], ahora: float | None = None, ventana_dias: int = 14
) -> dict[str, dict]:
    """Resume el libro de remedios en {remedio: {intentos, exitos, tasa}}.

    - Entradas sin remedio o mal formadas se ignoran.
    - Resultado «ok»/«hecho»/«resuelto» = éxito; cualquier otro = fallo.
    - Si `ahora` se da, descarta entradas con `t` más viejo que `ventana_dias` días.
    - `tasa` en 0..1 redondeada a 2 decimales.
    """
    corte = None
    if ahora is not None:
        corte = ahora - ventana_dias * SEGUNDOS_POR_DIA

    stats: dict[str, dict] = {}
    for entrada in libro:
        if not isinstance(entrada, dict):
            continue
        remedio = entrada.get("remedio")
        if not remedio:
            continue
        t = entrada.get("t")
        if corte is not None:
            if not isinstance(t, (int, float)):
                continue
            if t < corte:
                continue
        resultado = entrada.get("resultado")
        fila = stats.setdefault(remedio, {"intentos": 0, "exitos": 0})
        fila["intentos"] += 1
        if resultado in RESULTADOS_EXITO:
            fila["exitos"] += 1

    resumen: dict[str, dict] = {}
    for remedio, datos in stats.items():
        intentos = datos["intentos"]
        exitos = datos["exitos"]
        tasa = round(exitos / intentos, 2) if intentos else 0.0
        resumen[remedio] = {"intentos": intentos, "exitos": exitos, "tasa": tasa}
    return resumen


def proponer_pausas(
    resumen: dict, minimo_intentos: int = 5, tasa_minima: float = 0.3
) -> list[dict]:
    """Remedios con intentos >= minimo_intentos y tasa < tasa_minima → propuestas de pausa.

    Devuelve lista ordenada de peor a mejor tasa. Cada entrada:
    {"remedio", "intentos", "tasa", "propuesta": "pausar", "motivo": "Falló X de Y intentos."}
    NO modifica nada: solo propone.
    """
    propuestas = []
    for remedio, datos in resumen.items():
        intentos = datos.get("intentos", 0)
        if intentos < minimo_intentos:
            continue
        tasa = datos.get("tasa", 0.0)
        if tasa >= tasa_minima:
            continue
        exitos = datos.get("exitos", 0)
        fallidos = intentos - exitos
        propuestas.append(
            {
                "remedio": remedio,
                "intentos": intentos,
                "tasa": tasa,
                "propuesta": "pausar",
                "motivo": f"Falló {fallidos} de {intentos} intentos.",
            }
        )
    propuestas.sort(key=lambda x: x["tasa"])
    return propuestas


def proponer_destacados(
    resumen: dict, minimo_intentos: int = 5, tasa_minima: float = 0.8
) -> list[dict]:
    """Remedios con intentos >= minimo_intentos y tasa >= tasa_minima → propuestas de destacado.

    Lo opuesto a `proponer_pausas`: para saber qué remedios sí funcionan.
    Devuelve lista ordenada de mejor a peor tasa. Cada entrada:
    {"remedio", "intentos", "tasa", "propuesta": "destacado", "motivo": "Funcionó X de Y intentos."}
    """
    propuestas = []
    for remedio, datos in resumen.items():
        intentos = datos.get("intentos", 0)
        if intentos < minimo_intentos:
            continue
        tasa = datos.get("tasa", 0.0)
        if tasa < tasa_minima:
            continue
        exitos = datos.get("exitos", 0)
        propuestas.append(
            {
                "remedio": remedio,
                "intentos": intentos,
                "tasa": tasa,
                "propuesta": "destacado",
                "motivo": f"Funcionó {exitos} de {intentos} intentos.",
            }
        )
    propuestas.sort(key=lambda x: -x["tasa"])
    return propuestas
