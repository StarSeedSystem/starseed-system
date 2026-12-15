#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Calibración de umbrales para Laya con desenlaces reales de la libreta.

Módulo puro: sin red, sin credenciales, sin efectos de lado salvo escribir_umbrales
que escribe un archivo JSON en la ruta inyectada.

Funciones públicas:
- calibrar_umbrales(casos, minimo=30): calibra umbrales por estrato
- casos_desde_libreta(libreta, acierta=...): convierte libreta a casos
- escribir_umbrales(resultado, ruta): escribe JSON con ensure_ascii=False
"""

from __future__ import annotations

import json
import os
from typing import Any, Callable, Dict, List, Optional

import jev_desenlaces as JD


# ── calibrar_umbrales ──────────────────────────────────────────────────────────

def calibrar_umbrales(
    casos: List[Dict[str, Any]],
    minimo: int = 30,
) -> Dict[str, Dict[str, Any]]:
    """Calibra el umbral óptimo por estrato.

    Args:
        casos: Lista de dicts con claves 'estrato' (str), 'confianza' (float 0..1),
               'acierto' (bool). Solo se consideran casos con acierto True/False.
        minimo: Mínimo de casos por estrato para calibrar (por defecto 30).

    Returns:
        Dict por estrato con:
        - Si hay >= minimo casos: {'umbral': float, 'casos': int, 'fallos': int, 'cobertura': int}
        - Si hay < minimo casos:  {'estado': 'faltan_datos', 'casos': int}

    Lógica de elección del umbral:
    - Prueba umbrales 0.05, 0.10, ..., 0.95
    - Para cada umbral, cuenta fallos entre predicciones con confianza >= umbral
    - Elige el umbral con MENOS fallos
    - Empate: más cobertura (casos >= umbral), luego umbral MÁS BAJO
    """
    # Agrupar por estrato
    por_estrato: Dict[str, List[Dict[str, Any]]] = {}
    for caso in casos:
        estrato = caso.get("estrato")
        if estrato is None:
            continue
        por_estrato.setdefault(estrato, []).append(caso)

    umbrales = [round(i * 0.05, 2) for i in range(1, 20)]  # 0.05 .. 0.95
    resultado: Dict[str, Dict[str, Any]] = {}

    for estrato, lista in por_estrato.items():
        if len(lista) < minimo:
            resultado[estrato] = {"estado": "faltan_datos", "casos": len(lista)}
            continue

        mejor_umbral = None
        mejor_fallos = float("inf")
        mejor_cobertura = -1

        for u in umbrales:
            # Predicciones que superan el umbral
            predicciones = [c for c in lista if c.get("confianza", 0.0) >= u]
            if not predicciones:
                fallos = 0
                cobertura = 0
            else:
                fallos = sum(1 for c in predicciones if not c.get("acierto", False))
                cobertura = len(predicciones)

            # Menos fallos -> mejor; empate -> más cobertura; empate -> umbral más bajo
            if (fallos < mejor_fallos or
                (fallos == mejor_fallos and cobertura > mejor_cobertura) or
                (fallos == mejor_fallos and cobertura == mejor_cobertura and (mejor_umbral is None or u < mejor_umbral))):
                mejor_fallos = fallos
                mejor_cobertura = cobertura
                mejor_umbral = u

        resultado[estrato] = {
            "umbral": mejor_umbral,
            "casos": len(lista),
            "fallos": mejor_fallos,
            "cobertura": mejor_cobertura,
        }

    return resultado


# ── casos_desde_libreta ────────────────────────────────────────────────────────

def casos_desde_libreta(
    libreta: List[Dict[str, Any]],
    acierta_fn: Optional[Callable[[Dict[str, Any]], Optional[bool]]] = None,
) -> List[Dict[str, Any]]:
    """Convierte entradas de la libreta a casos para calibrar_umbrales.

    SOLO incluye entradas con etiqueta 'verdad' (usa jev_desenlaces.etiqueta_de).
    Entradas con etiqueta 'debil' o 'sin_dato' se EXCLUYEN.

    Args:
        libreta: Lista de entradas (salida de jev_libreta.construir).
        acierta_fn: Función opcional que recibe una entrada y devuelve True/False/None.
                    Por defecto usa el campo '_desenlace.verdad' de la entrada.

    Returns:
        Lista de dicts con 'estrato', 'confianza' (float 0..1), 'acierto' (bool).

    Nota:
        Esta función simplifica: toma el primer estrato de la lista 'estratos'
        de la entrada que pertenezca a ESTRATOS_OBJETIVO de jev_captura.
        Si no hay estratos válidos, usa el primer estrato disponible o 'desconocido'.
    """
    if acierta_fn is None:
        def _acierta_default(e: Dict[str, Any]) -> Optional[bool]:
            desenlace = e.get("_desenlace") or {}
            return desenlace.get("verdad")
        acierta_fn = _acierta_default

    # Importar ESTRATOS_OBJETIVO para filtrar estratos válidos
    try:
        import jev_captura as JC
        ESTRATOS_VALIDOS = set(JC.ESTRATOS_OBJETIVO)
    except Exception:
        ESTRATOS_VALIDOS = set()

    casos: List[Dict[str, Any]] = []

    for entrada in libreta:
        if not isinstance(entrada, dict):
            continue

        # Filtrar por etiqueta: solo 'verdad'
        etiqueta = entrada.get("etiqueta")
        if etiqueta != "verdad":
            continue

        # Determinar acierto
        valor_acierto = acierta(entrada)
        if valor_acierto is None:
            continue

        # Extraer estrato: prioridad a ESTRATOS_OBJETIVO
        estratos_entrada = entrada.get("estratos") or []
        if isinstance(estratos_entrada, str):
            estratos_entrada = [estratos_entrada]

        estrato_elegido = "desconocido"
        for e in estratos_entrada:
            if e in ESTRATOS_VALIDOS:
                estrato_elegido = e
                break
        else:
            if estratos_entrada:
                estrato_elegido = estratos_entrada[0]

        # Extraer confianza (0..1)
        confianza = entrada.get("confianza")
        if confianza is None:
            continue
        try:
            conf = float(confianza)
        except (TypeError, ValueError):
            continue
        if not (0.0 <= conf <= 1.0):
            continue

        casos.append({
            "estrato": estrato_elegido,
            "confianza": conf,
            "acierto": bool(valor_acierto),
        })

    return casos


# ── escribir_umbrales ──────────────────────────────────────────────────────────

def escribir_umbrales(resultado: Dict[str, Any], ruta: str) -> None:
    """Escribe el resultado de calibración a un archivo JSON.

    Args:
        resultado: Dict devuelto por calibrar_umbrales.
        ruta: Ruta completa del archivo a escribir. Debe estar dentro del
              directorio de datos del puente (nunca fuera).

    Escribe con ensure_ascii=False para conservar caracteres Unicode.
    Crea directorios padres si no existen.
    """
    # Asegurar directorio padre
    os.makedirs(os.path.dirname(ruta), exist_ok=True)

    with open(ruta, "w", encoding="utf-8") as f:
        json.dump(resultado, f, ensure_ascii=False, indent=2)


# ── main de prueba ─────────────────────────────────────────────────────────────

if __name__ == "__main__":
    import sys

    # Datos sintéticos: 40 casos donde >0.7 siempre acierta
    casos_prueba = []
    for i in range(20):
        casos_prueba.append({"estrato": "test", "confianza": 0.7 + (i * 0.01), "acierto": True})
    for i in range(20):
        casos_prueba.append({"estrato": "test", "confianza": 0.5 + (i * 0.01), "acierto": i % 2 == 0})

    r = calibrar_umbrales(casos_prueba, minimo=30)
    print("calibrar_umbrales:", json.dumps(r, ensure_ascii=False, indent=2))

    # Probar casos_desde_libreta
    libreta_prueba = [
        {
            "id": "1",
            "estratos": ["noul:produccion"],
            "confianza": 0.85,
            "_desenlace": {"verdad": True, "fuente": "progreso"},
            "etiqueta": "verdad",
        },
        {
            "id": "2",
            "estratos": ["noul:produccion"],
            "confianza": 0.6,
            "_desenlace": {"verdad": False, "fuente": "publicacion"},
            "etiqueta": "verdad",
        },
        {
            "id": "3",
            "estratos": ["noul:produccion"],
            "confianza": 0.9,
            "_desenlace": {"verdad": None, "fuente": "jev_opinion"},
            "etiqueta": "debil",
        },
    ]
    c = casos_desde_libreta(libreta_prueba)
    print("casos_desde_libreta:", json.dumps(c, ensure_ascii=False, indent=2))

    # Probar escribir_umbrales
    import tempfile
    with tempfile.TemporaryDirectory() as tmpdir:
        ruta = os.path.join(tmpdir, "umbrales.json")
        escribir_umbrales(r, ruta)
        with open(ruta, encoding="utf-8") as f:
            print("escribir_umbrales:", f.read())