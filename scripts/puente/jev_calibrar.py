#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Calibración de umbrales de Laya con desenlaces reales de la libreta.

Módulo PURO: sin red, sin credenciales, sin disco (salvo escribir_umbrales
que recibe la ruta inyectada). Sin constantes *_KEY/_TOKEN/_SECRET/_PASSWORD.

Funciones principales:
- calibrar_umbrales(casos, minimo=30): elige umbral óptimo por estrato
- casos_desde_libreta(libreta, acierta=...): convierte libreta a casos
- escribir_umbrales(resultado, ruta): escribe JSON en ruta inyectada
"""

from __future__ import annotations

import json
import os
from collections import defaultdict
from typing import Any, Callable, Dict, List, Optional


def calibrar_umbrales(
    casos: List[Dict[str, Any]],
    minimo: int = 30,
) -> Dict[str, Any]:
    """Calibra el umbral óptimo por estrato usando casos reales.

    Args:
        casos: Lista de dicts con claves 'estrato', 'confianza' (0..1), 'acierto' (bool).
        minimo: Mínimo de casos por estrato para calibrar (por defecto 30).

    Returns:
        Dict con:
        - 'estado': 'ok' | 'faltan_datos'
        - 'umbral': float (solo si 'ok')
        - 'casos': int (casos válidos en el estrato principal)
        - 'fallos': int (fallos en predicciones que superan el umbral)
        - 'cobertura': int (casos que superan el umbral)
        - 'por_estrato': dict con detalle por cada estrato

    Reglas de elección:
    - Prueba umbrales 0.05..0.95 de 0.05 en 0.05
    - Elige el que da MENOS fallos entre las predicciones que lo superan
    - Empate en fallos → mayor cobertura (más casos superan el umbral)
    - Empate en cobertura → umbral más bajo (más permisivo)
    - Con menos de `minimo` casos en el estrato → {'estado': 'faltan_datos', 'casos': n}
    - NO inventa umbral: solo elige entre los observados en los datos
    """
    if not casos:
        return {"estado": "faltan_datos", "casos": 0, "por_estrato": {}}

    # Agrupar por estrato
    por_estrato: Dict[str, List[Dict[str, Any]]] = defaultdict(list)
    for c in casos:
        estrato = c.get("estrato")
        if estrato is None:
            continue
        confianza = c.get("confianza")
        acierto = c.get("acierto")
        if confianza is None or acierto is None:
            continue
        try:
            conf = float(confianza)
            acc = bool(acierto)
        except (TypeError, ValueError):
            continue
        if 0.0 <= conf <= 1.0:
            por_estrato[estrato].append({"confianza": conf, "acierto": acc})

    if not por_estrato:
        return {"estado": "faltan_datos", "casos": 0, "por_estrato": {}}

    # Tomar el estrato con más casos (estrato principal)
    estrato_principal = max(por_estrato.keys(), key=lambda k: len(por_estrato[k]))
    casos_estrato = por_estrato[estrato_principal]

    if len(casos_estrato) < minimo:
        return {
            "estado": "faltan_datos",
            "casos": len(casos_estrato),
            "estrato": estrato_principal,
            "por_estrato": {k: len(v) for k, v in por_estrato.items()},
        }

    # Umbrales a probar: 0.05, 0.10, ..., 0.95 (según especificación: "prueba umbrales 0.05..0.95 de 0.05 en 0.05")
    # NO inventa umbral: el resultado se elige SOLO entre estos 19 umbrales probados
    umbrales_validos = [round(0.05 * i, 2) for i in range(1, 20)]

    mejor = None  # (fallos, -cobertura, umbral) — minimizamos fallos, maximizamos cobertura, minimizamos umbral
    mejor_umbral = 0.5
    mejor_fallos = 0
    mejor_cobertura = 0

    for t in umbrales_validos:
        permitidos = [c for c in casos_estrato if c["confianza"] >= t]
        if not permitidos:
            continue
        fallos = sum(1 for c in permitidos if not c["acierto"])
        cobertura = len(permitidos)
        # Tupla para comparación: menos fallos, más cobertura, menor umbral
        candidato = (fallos, -cobertura, t)
        if mejor is None or candidato < mejor:
            mejor = candidato
            mejor_umbral = t
            mejor_fallos = fallos
            mejor_cobertura = cobertura

    if mejor is None:
        return {
            "estado": "faltan_datos",
            "casos": len(casos_estrato),
            "estrato": estrato_principal,
            "por_estrato": {k: len(v) for k, v in por_estrato.items()},
        }

    return {
        "estado": "ok",
        "umbral": mejor_umbral,
        "casos": len(casos_estrato),
        "fallos": mejor_fallos,
        "cobertura": mejor_cobertura,
        "estrato": estrato_principal,
        "por_estrato": {k: len(v) for k, v in por_estrato.items()},
    }


def casos_desde_libreta(
    libreta: List[Dict[str, Any]],
    acierta: Callable[[Dict[str, Any]], bool] = lambda e: e.get("_desenlace", {}).get("verdad") is True,
) -> List[Dict[str, Any]]:
    """Convierte entradas de la libreta a casos para calibración.

    Args:
        libreta: Lista de dicts (salida de jev_libreta.construir).
        acierta: Función que recibe una entrada y devuelve True/False.
                 Por defecto: True si _desenlace.verdad es True.

    Returns:
        Lista de dicts con 'estrato', 'confianza' (0..1), 'acierto' (bool).

    Nota: Solo incluye entradas con etiqueta 'verdad' (usa jev_desenlaces.etiqueta_de).
          Entradas con etiqueta 'debil' o 'sin_dato' se EXCLUYEN.
          Esta simplificación evita mezclar opiniones de Jev (débiles) con desenlaces reales.
    """
    # Importar etiqueta_de de jev_desenlaces para filtrar
    try:
        import jev_desenlaces as _jd
    except Exception:
        # Fallback si no está disponible: asumir que 'etiqueta' está en la entrada
        _jd = None

    casos: List[Dict[str, Any]] = []

    for entrada in libreta:
        if not isinstance(entrada, dict):
            continue

        # Filtrar: solo etiqueta 'verdad'
        etiqueta = entrada.get("etiqueta")
        if etiqueta != "verdad":
            # Si no hay etiqueta, intentar calcularla con jev_desenlaces
            if _jd is not None:
                exp = {"id": entrada.get("id"), "tipo": entrada.get("tipo")}
                desenlace = entrada.get("_desenlace")
                etiqueta_calc = _jd.etiqueta_de(exp, desenlace)
                if etiqueta_calc != "verdad":
                    continue
            else:
                continue

        estrato = entrada.get("estrato") or entrada.get("dominio")
        confianza = entrada.get("confianza")
        if estrato is None or confianza is None:
            continue

        try:
            conf = float(confianza)
        except (TypeError, ValueError):
            continue

        if not (0.0 <= conf <= 1.0):
            continue

        # Determinar acierto usando la función inyectada
        try:
            acc = bool(acierta(entrada))
        except Exception:
            continue

        casos.append({
            "estrato": str(estrato),
            "confianza": conf,
            "acierto": acc,
        })

    return casos


def escribir_umbrales(
    resultado: Dict[str, Any],
    ruta: Optional[str] = None,
) -> str:
    """Escribe el resultado de calibración a un archivo JSON.

    Args:
        resultado: Dict devuelto por calibrar_umbrales.
        ruta: Ruta absoluta o relativa donde escribir. Si None, usa
              $STARSEED_PUENTE_DATOS/umbrales_<timestamp>.json o
              ~/.starseed/puente/umbrales_<timestamp>.json.

    Returns:
        La ruta real donde se escribió el archivo.

    Nota: Usa ensure_ascii=False para preservar caracteres Unicode.
          El directorio de destino se crea si no existe (modo 0o700).
    """
    import time

    if ruta is None:
        base = os.environ.get("STARSEED_PUENTE_DATOS")
        if not base:
            base = os.path.expanduser("~/.starseed/puente")
        os.makedirs(base, mode=0o700, exist_ok=True)
        timestamp = time.strftime("%Y%m%d_%H%M%S")
        ruta = os.path.join(base, f"umbrales_{timestamp}.json")

    # Asegurar directorio
    directorio = os.path.dirname(os.path.abspath(ruta))
    if directorio:
        os.makedirs(directorio, mode=0o700, exist_ok=True)

    with open(ruta, "w", encoding="utf-8") as f:
        json.dump(resultado, f, ensure_ascii=False, indent=2)

    return ruta


# ── Main de prueba rápida ──────────────────────────────────────────────────────

if __name__ == "__main__":
    # Prueba rápida con datos sintéticos
    casos_test = [
        {"estrato": "test:a", "confianza": 0.05 + i * 0.023, "acierto": (0.05 + i * 0.023) >= 0.7}
        for i in range(40)
    ]
    r = calibrar_umbrales(casos_test, minimo=30)
    print("calibrar_umbrales:", json.dumps(r, ensure_ascii=False, indent=2))

    # Test casos_desde_libreta
    libreta_test = [
        {"estrato": "test:a", "confianza": 0.8, "_desenlace": {"verdad": True}, "etiqueta": "verdad"},
        {"estrato": "test:a", "confianza": 0.3, "_desenlace": {"verdad": False}, "etiqueta": "verdad"},
        {"estrato": "test:a", "confianza": 0.6, "_desenlace": {"verdad": None}, "etiqueta": "debil"},
    ]
    casos = casos_desde_libreta(libreta_test)
    print("casos_desde_libreta:", json.dumps(casos, ensure_ascii=False, indent=2))

    # Test escribir_umbrales
    ruta_test = escribir_umbrales(r, "/tmp/test_umbrales.json")
    print("escrito en:", ruta_test)
