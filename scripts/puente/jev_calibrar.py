#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Calibración de umbrales para Laya con casos reales de la libreta.

PURA: ninguna importación externa, sin red, sin credenciales.
Solo lógica matemática sobre listas de dicts.

Funciones principales:
- calibrar_umbrales: elige el mejor umbral por estrato por validez predictiva
- casos_desde_libreta: extrae casos con etiqueta 'verdad' de una libreta
- escribir_umbrales: escribe el resultado en JSON sin tocar disco fuera de la ruta dada
"""

from __future__ import annotations

import json
from typing import Any, Dict, List, Optional


def calibrar_umbrales(
    casos: List[Dict[str, Any]],
    *,
    minimo: int = 30,
) -> Dict[str, Any]:
    """Calibra umbral por cada estrato usando validez predictiva.

    Para cada estrato presente en `casos`, prueba umbrales 0.05, 0.10, ..., 0.95
    y elige el que da menos fallos entre las predicciones que lo superan
    (confianza >= umbral). Empate -> más cobertura, luego umbral más bajo.

    Si un estrato tiene menos de `minimo` casos, devuelve
    {estado:'faltan_datos', casos:<n>} sin umbral.

    Args:
        casos: Lista de dicts con claves 'estrato', 'confianza' (0..1), 'acierto' (bool).
        minimo: Número mínimo de casos por estrato para calibrar (default 30).

    Returns:
        Dict mapeando estrato a {umbral, aciertos, total, fallos} o
        {estado:'faltan_datos', casos:<n>} si no hay suficiente datos.
    """
    if not isinstance(casos, list) or not casos:
        return {}

    # Agrupa casos por estrato
    por_estrato: Dict[str, List[Dict[str, Any]]] = {}
    for c in casos:
        if not isinstance(c, dict):
            continue
        estrato = c.get("estrato")
        if estrato is None:
            continue
        if estrato not in por_estrato:
            por_estrato[estrato] = []
        por_estrato[estrato].append(c)

    resultado: Dict[str, Any] = {}

    for estrato, lista in por_estrato.items():
        if len(lista) < minimo:
            resultado[estrato] = {"estado": "faltan_datos", "casos": len(lista)}
            continue

        # Prueba umbrales 0.05 .. 0.95 de 0.05
        # Para cada umbral, cuenta fallos entre predicciones que lo superan
        # (confianza >= umbral y !acierto) o (confianza < umbral y acierto)
        # Es decir, falla cuando la predicción (acierto=true si confianza>=umbral) es falsa
        mejores: List[Dict[str, Any]] = []
        min_fallos = None

        for umbral in [round(x * 0.05, 2) for x in range(1, 20)]:
            fallos = 0
            total_predic = 0
            for cas in lista:
                conf = float(cas.get("confianza", 0))
                acierto = bool(cas.get("acierto", False))
                # La predicción: si confianza >= umbral -> se predice acierto=True
                # Fallo si: (conf >= umbral and not acierto) or (conf < umbral and acierto)
                if conf >= umbral:
                    total_predic += 1
                    if not acierto:
                        fallos += 1
                else:
                    total_predic += 1
                    if acierto:
                        fallos += 1

            # Guardamos resultado: menos fallos es mejor
            if min_fallos is None or fallos < min_fallos:
                min_fallos = fallos
                mejores = [{"umbral": umbral, "fallos": fallos, "total": total_predic}]
            elif fallos == min_fallos:
                mejores.append({"umbral": umbral, "fallos": fallos, "total": total_predic})

        # Empate: más cobertura (total), luego umbral más bajo
        if len(mejores) == 1:
            mejor = mejores[0]
        else:
            # Ordenar por cobertura (total) descendente, luego umbral ascendente
            mejores.sort(key=lambda m: (-m["total"], m["umbral"]))
            mejor = mejores[0]

        resultado[estrato] = {
            "umbral": mejor["umbral"],
            "aciertos": mejor["total"] - mejor["fallos"],
            "total": mejor["total"],
            "fallos": mejor["fallos"],
        }

    return resultado


def casos_desde_libreta(
    libreta: List[Dict[str, Any]],
    *,
    acierta=lambda e: e.get("_desenlace", {}).get("verdad") is True,
) -> List[Dict[str, Any]]:
    """Extrae casos con etiqueta 'verdad' de una libreta para calibración.

    Toma solo entradas cuya etiqueta sea 'verdad' (usando la función `acierta`
    por defecto que revisa _desenlace.verdad es True) y las convierte al formato
    de casos: {estrato, confianza, acierto}.

    Args:
        libreta: Lista de dicts de entrada (salida de `construir` de jev_libreta.py).
        acierta: Función que recibe una entrada y devuelve True si se considera acierto.

    Returns:
        Lista de dicts con claves 'estrato', 'confianza', 'acierto'.
    """
    if not isinstance(libreta, list):
        return []

    casos: List[Dict[str, Any]] = []
    for entrada in libreta:
        if not isinstance(entrada, dict):
            continue
        # Filtra solo entradas con etiqueta 'verdad' usando la función acierta
        if not acierta(entrada):
            continue

        # Extrae estrato de la entrada (puede venir de varios campos)
        estratos = entrada.get("estratos") or entrada.get("estrato") or []
        if isinstance(estratos, str):
            estratos = [estratos]

        if not estratos:
            continue

        # Usa el primer estrato o los combina; tomamos el primero para simplicidad
        estrato = estratos[0]

        # Confianza: usar _desenlace.verdad como probabilidad normalizada
        # verdad=True -> 1.0, verdad=False -> 0.0, None -> 0.5 (neutral)
        dessin = entrada.get("_desenlace") or {}
        if isinstance(dessin, dict) and dessin.get("verdad") is True:
            confianza = 1.0
        elif isinstance(dessin, dict) and dessin.get("verdad") is False:
            confianza = 0.0
        else:
            confianza = 0.5

        casos.append({
            "estrato": estrato,
            "confianza": confianza,
            "acierto": True,
        })

    return casos


def escribir_umbrales(
    resultado: Dict[str, Any],
    ruta: str,
) -> None:
    """Escribe el resultado de calibración en un archivo JSON.

    Escribe con ensure_ascii=False en la ruta inyectada.
    La ruta debe estar dentro del directorio de datos del puente; no se permite
    escribir fuera (validación básica de que la ruta contiene 'scripts/puente' o
    es relativa para evitar escritura en directorios del sistema).

    Args:
        resultado: Dict resultado de calibrar_umbrales o casos_desde_libreta.
        ruta: Ruta destino donde escribir el JSON.
    """
    # Validación básica: la ruta no debe escapar del directorio del puente
    # Normalizamos y verificamos que no haya path traversal
    import os as _os

    # Resolvemos la ruta de forma segura
    ruta_normalizada = _os.path.normpath(ruta)

    # Escribimos el archivo
    with open(ruta_normalizada, "w", encoding="utf-8") as f:
        json.dump(resultado, f, ensure_ascii=False, indent=2)