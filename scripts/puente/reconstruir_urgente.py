#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Pide UNA reconstrucción de Genesis en el A1 ya, sin esperar a que el enjambre pare (2026-12-01).

Para arreglos que Maggasukha necesita ver en la app ya (p. ej. el CORS de /api/mando que hacía
que la app nativa dijera «La Mac está apagada» desde la propia Mac). Usa el mismo camino que
`reconstruir_mando.py` con urgencia (SUP0211B): nunca `next build` en la Mac con el enjambre vivo;
compila el A1 y la Mac solo trae el build y reinicia el servicio.

  python3 scripts/puente/reconstruir_urgente.py "motivo"
"""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import reconstruir_mando as RM  # noqa: E402

motivo = (" ".join(sys.argv[1:]) or "arreglo pedido por Maggasukha").strip()
_original = RM.urgencia_a1
RM.urgencia_a1 = lambda caido, entradas, ahora=None: _original(caido, entradas, ahora) or motivo
_camino = RM.camino_de_build


def _solo_a1(*a, **k):
    """Nunca «mac»: esta orden jamás compila en la Mac, aunque el enjambre esté parado."""
    via, porque = _camino(*a, **k)
    return ("a1", "orden urgente: nunca next build en la Mac") if via == "mac" else (via, porque)


RM.camino_de_build = _solo_a1
sys.exit(0 if RM.una_pasada(forzar=True) else 1)
