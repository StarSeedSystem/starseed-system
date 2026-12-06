# -*- coding: utf-8 -*-
"""Módulo puro para manejar versiones de prueba en el formato '0.5.1-prueba.86'.

Funciones:
    - parsear(texto): Parsea una versión y devuelve (mayor, menor, parche, numero_prueba).
    - comparar(a, b): Compara dos versiones, devuelve -1, 0 o 1.
    - elegir_ultima_compilable(candidatas): Elige la versión más alta con CI verde y arreglos nativos.
"""
from __future__ import annotations

import re
from typing import Optional, Tuple, List, Dict


VERSION_RE = re.compile(r'^(\d+)\.(\d+)\.(\d+)(?:-prueba\.(\d+))?$')


def parsear(texto: str) -> Tuple[int, int, int, int]:
    """Parsea una versión del formato '0.5.1-prueba.86' y devuelve (mayor, menor, parche, numero_prueba).

    Args:
        texto: La cadena de versión a parsear.

    Returns:
        Una tupla (mayor, menor, parche, numero_prueba) con números enteros.

    Raises:
        ValueError: Si el formato no es válido.
    """
    if not isinstance(texto, str):
        raise ValueError("La versión debe ser una cadena de texto")
    m = VERSION_RE.match(texto.strip())
    if not m:
        raise ValueError(f"Formato de versión inválido: '{texto}'. Se espera 'mayor.menor.parche' o 'mayor.menor.parche-prueba.numero'")
    mayor, menor, parche, numero_prueba = m.groups()
    return (int(mayor), int(menor), int(parche), int(numero_prueba) if numero_prueba else 0)


def comparar(a: str, b: str) -> int:
    """Compara dos versiones del formato '0.5.1-prueba.86'.

    Args:
        a: Primera versión.
        b: Segunda versión.

    Returns:
        -1 si a < b, 0 si a == b, 1 si a > b.
    """
    va = parsear(a)
    vb = parsear(b)
    if va < vb:
        return -1
    if va > vb:
        return 1
    return 0


def elegir_ultima_compilable(candidatas: List[dict]) -> Optional[str]:
    """Elige la versión más alta que tenga ci_verde=True y arreglos_nativos=True.

    Args:
        candidatas: Lista de dicts con claves 'version', 'ci_verde', 'arreglos_nativos'.

    Returns:
        La versión más alta cumpliendo los requisitos, o None si no hay ninguna.
    """
    filtradas = [c for c in candidatas if c.get('ci_verde') and c.get('arreglos_nativos')]
    if not filtradas:
        return None
    filtradas.sort(key=lambda c: parsear(c['version']), reverse=True)
    return filtradas[0]['version']