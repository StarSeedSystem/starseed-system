#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Calculadora de reserva de cuota de la flota (CRC1202).

Regla de la flota (memory/orquestacion-economica.md §5bis): el 20 % de cada
cuota es reserva y nunca se gasta. Módulo puro: sin red, sin credenciales y
sin leer ni escribir archivos.
"""

from __future__ import annotations

RESERVA_POR_DEFECTO = 0.20
"""Fracción de cada cuota que se aparta como reserva y nunca se gasta."""

AVISO_UMBRAL = 0.10
"""Si lo disponible baja de este porcentaje del límite, el papel va en «bajo»."""


def _validar(limite: float, usado: float, reserva: float) -> None:
    """Comprueba entradas no negativas y una reserva válida (ValueError si no cuadran)."""
    if limite < 0:
        raise ValueError("el límite de cuota no puede ser negativo")
    if usado < 0:
        raise ValueError("el uso no puede ser negativo")
    if reserva < 0 or reserva > 1:
        raise ValueError("la reserva debe ser una fracción entre 0 y 1")


def disponible(limite: float, usado: float, reserva: float = RESERVA_POR_DEFECTO) -> float:
    """Lo que aún se puede gastar sin tocar la reserva (nunca menos de 0).

    Args:
        limite: cuota total del papel.
        usado: lo ya gastado de esa cuota.
        reserva: fracción de la cuota que nunca se gasta (0.20 por defecto).

    Raises:
        ValueError: si alguna entrada es negativa o la reserva no es válida.
    """
    _validar(limite, usado, reserva)
    gastable = limite * (1.0 - reserva)
    return max(0.0, gastable - usado)


def puede_lanzar(
    limite: float,
    usado: float,
    coste_estimado: float,
    reserva: float = RESERVA_POR_DEFECTO,
) -> tuple[bool, str]:
    """Dice si un trabajo cabe en la cuota disponible y explica el motivo en español.

    La reserva nunca se gasta: solo se lanza lo que cabe en la parte gastable.

    Args:
        limite: cuota total del papel.
        usado: lo ya gastado de esa cuota.
        coste_estimado: lo que costaría el trabajo.
        reserva: fracción de la cuota que nunca se gasta (0.20 por defecto).

    Returns:
        (True, motivo) si el coste cabe en lo disponible; (False, motivo) si no.

    Raises:
        ValueError: si alguna entrada es negativa o la reserva no es válida.
    """
    _validar(limite, usado, reserva)
    if coste_estimado < 0:
        raise ValueError("el coste estimado no puede ser negativo")
    if limite <= 0:
        return False, "el límite de cuota es 0: no hay nada que lanzar"
    libre = disponible(limite, usado, reserva)
    if libre <= 0:
        return False, "la cuota gastable ya está agotada sin tocar la reserva"
    if coste_estimado > libre:
        return False, "el coste estimado ({:.2f}) supera lo disponible ({:.2f}): la reserva no se gasta".format(
            coste_estimado, libre
        )
    return True, "quedan {:.2f} disponibles tras la reserva".format(libre)


def resumen(papeles: dict[str, tuple[float, float]]) -> list[dict]:
    """Resume el estado de la reserva de cada papel de la flota.

    Args:
        papeles: mapa papel -> (límite, usado).

    Returns:
        Una fila por papel con «papel», «limite», «usado», «disponible»,
        «porcentaje_usado» (de 0 a 100) y «aviso»: «bajo» cuando lo
        disponible es menos del 10 % del límite, vacío en caso contrario.

    Raises:
        ValueError: si un papel no trae (límite, usado) o si un número es negativo.
    """
    filas: list[dict] = []
    for papel, medidas in papeles.items():
        try:
            limite, usado = medidas
        except (TypeError, ValueError):
            raise ValueError("el papel «%s» debe traer (limite, usado)" % papel) from None
        limite = float(limite)
        usado = float(usado)
        libre = disponible(limite, usado)
        porcentaje = (usado / limite * 100.0) if limite > 0 else 0.0
        filas.append(
            {
                "papel": papel,
                "limite": limite,
                "usado": usado,
                "disponible": libre,
                "porcentaje_usado": porcentaje,
                "aviso": "bajo" if libre < limite * AVISO_UMBRAL else "",
            }
        )
    return filas
