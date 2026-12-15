# -*- coding: utf-8 -*-
"""Auditoría estática de páginas para la pasada general de diseño (PAS1214A).

Recorre `src/app/**/page.tsx` en solo lectura y puntúa cada página por
deudas de diseño visibles en el texto: hex sueltos, `!important`, tamaños
de fuente en px fijos mayores de 28 y ausencia de estados de carga y error.
Pura: sin red, sin procesos, sin claves.
"""
from __future__ import annotations

import json
import os
import re

RE_HEX = re.compile(r"#[0-9a-fA-F]{3}\b|#[0-9a-fA-F]{6}\b")
RE_IMPORTANT = re.compile(r"!important")
RE_PX_GRANDE = re.compile(r"font-size\s*:\s*(\d+)px")
RE_COMENTARIO_BLOQUE = re.compile(r"/\*.*?\*/", re.DOTALL)
RE_COMENTARIO_LINEA = re.compile(r"//[^\n]*")
PALABRAS_CARGA = ("loading", "skeleton", "suspense")
PALABRAS_ERROR = ("error", "errorboundary")


def _sin_comentarios(texto: str) -> str:
    """Quita comentarios de bloque y de línea para no contar hex dentro."""
    texto = RE_COMENTARIO_BLOQUE.sub("", texto)
    return RE_COMENTARIO_LINEA.sub("", texto)


def _contiene_palabra(texto_minuscula: str, palabras) -> bool:
    return any(p in texto_minuscula for p in palabras)


def auditar_pagina(texto: str, ruta: str) -> dict:
    """Puntúa el texto de una página. Pura: texto -> fila.

    Cuenta hex (#abc / #aabbcc) fuera de comentarios, `!important`,
    tamaños de fuente en px fijos mayores de 28, y marca sin_carga /
    sin_error cuando no aparece ninguna palabra de carga o de error.
    puntos = hex*2 + importantes*3 + px_grandes + 5*sin_carga + 5*sin_error.
    """
    limpio = _sin_comentarios(texto or "")
    hex_suelto = len(RE_HEX.findall(limpio))
    importantes = len(RE_IMPORTANT.findall(limpio))
    px_grandes = sum(
        1 for m in RE_PX_GRANDE.finditer(limpio) if int(m.group(1)) > 28
    )
    minuscula = (texto or "").lower()
    sin_carga = 0 if _contiene_palabra(minuscula, PALABRAS_CARGA) else 1
    sin_error = 0 if _contiene_palabra(minuscula, PALABRAS_ERROR) else 1
    lineas = len((texto or "").splitlines())
    puntos = (
        hex_suelto * 2
        + importantes * 3
        + px_grandes
        + 5 * sin_carga
        + 5 * sin_error
    )
    return {
        "ruta": ruta,
        "hex": hex_suelto,
        "importantes": importantes,
        "px_grandes": px_grandes,
        "sin_carga": sin_carga,
        "sin_error": sin_error,
        "lineas": lineas,
        "puntos": puntos,
    }


def auditar_arbol(raiz: str) -> list:
    """Recorre `raiz/src/app/**/page.tsx` en solo lectura y devuelve filas.

    La ruta inyectada en cada fila es relativa a `raiz`, con `/`. Un
    page.tsx ilegible se salta (auditoría estática, nunca rompe).
    """
    directorio_app = os.path.join(raiz, "src", "app")
    filas: list = []
    for carpeta_actual, _subcarpetas, nombres in os.walk(directorio_app):
        for nombre in nombres:
            if nombre != "page.tsx":
                continue
            ruta_completa = os.path.join(carpeta_actual, nombre)
            ruta_relativa = os.path.relpath(ruta_completa, raiz).replace(os.sep, "/")
            try:
                with open(ruta_completa, encoding="utf-8") as fh:
                    texto = fh.read()
            except OSError:
                continue
            filas.append(auditar_pagina(texto, ruta_relativa))
    return filas


def ranking(filas: list, n: int = 20) -> list:
    """Ordena por puntos descendente (desempate por ruta) y deja los n primeros."""
    ordenadas = sorted(filas, key=lambda f: (-f["puntos"], f["ruta"]))
    return ordenadas[: max(0, n)]


def a_json(filas: list) -> str:
    """Serializa las filas a JSON (UTF-8, acentos intactos)."""
    return json.dumps(filas, ensure_ascii=False, indent=2)
