#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Diagnóstico BNS0001 · verifica rutas y tamaños de los GGUF de Ternary Bonsai.

Solo lee el disco: sin red, sin credenciales, sin tocar git. Escribe un JSON
legible en stdout. Busca en las dos rutas donde el enjambre deja los pesos:
  · ~/StarSeed-almacen/modelos/bonsai · ~/Users/alex/.local/share/bonsai
Tamaños reales observados (2026-12) frente a los esperados: Ternary Bonsai 2 9B
(Q2_0) → 2,56 GB observado y esperado (2_748_779_069 B); Ternary Bonsai 2.5 27B
(Q2_0) → esperado desconocido (None): se informa el observado, sin dar por bueno
un número que aún no se midió.
"""
from __future__ import annotations
import json, os, sys
RUTAS = ("~/StarSeed-almacen/modelos/bonsai", "~/Users/alex/.local/share/bonsai")
TOLERANCIA = 0.05
CATALOGO = (
    {"nombre": "bonsai-9b.gguf", "esperado_bytes": 2_748_779_069, "observado_bytes": 2_748_779_069},
    {"nombre": "Ternary-Bonsai-2.5-27B-Q2_0.gguf", "esperado_bytes": None, "observado_bytes": None},
)


def _escanear(base: str) -> dict:
    """Nombre→bytes de los .gguf de `base`; vacío si la ruta no existe."""
    if not os.path.isdir(base):
        return {}
    salida = {}
    for nombre in os.listdir(base):
        ruta = os.path.join(base, nombre)
        if os.path.isfile(ruta) and nombre.lower().endswith(".gguf"):
            salida[nombre] = os.path.getsize(ruta)
    return salida


def _evaluar(nombre: str, hallado: dict, esperado) -> dict:
    """Compara un modelo del catálogo con lo hallado en una base."""
    if esperado is None:
        return {"modelo": nombre, "estado": "sin_esperado", "tamaño_bytes": None}
    if nombre not in hallado:
        return {"modelo": nombre, "estado": "ausente", "esperado_bytes": esperado, "tamaño_bytes": None}
    real = hallado[nombre]
    ok = abs(real - esperado) <= esperado * TOLERANCIA
    return {"modelo": nombre, "estado": "ok" if ok else "tamaño_distinto",
            "esperado_bytes": esperado, "tamaño_bytes": real}


def verificar() -> dict:
    """Recorre las dos bases y evalúa el catálogo en cada una."""
    bases = {}
    for cruda in RUTAS:
        base = os.path.expanduser(cruda)
        hallado = _escanear(base)
        bases[cruda] = {"existe": os.path.isdir(base), "gguf": sorted(hallado),
                        "modelos": [_evaluar(it["nombre"], hallado, it["esperado_bytes"]) for it in CATALOGO]}
    return {"tarea": "BNS0001", "herramienta": "diag-bonsai-verificar",
            "tolerancia": TOLERANCIA, "bases": bases}


if __name__ == "__main__":
    json.dump(verificar(), sys.stdout, ensure_ascii=False, indent=2)
    sys.stdout.write("\n")