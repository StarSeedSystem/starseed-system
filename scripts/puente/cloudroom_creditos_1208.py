#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Módulo de créditos Cloudroom (CLR1208A): parsea usage y usage --threads."""
from __future__ import annotations

import json
from datetime import datetime, timezone
from typing import Any


def _fecha(valor: Any) -> datetime | None:
    if isinstance(valor, (int, float)) and not isinstance(valor, bool) and valor > 0:
        try:
            return datetime.fromtimestamp(valor / 1000 if valor > 1e11 else valor, timezone.utc)
        except (OverflowError, OSError, ValueError):
            return None
    if isinstance(valor, str):
        try:
            f = datetime.fromisoformat(valor.replace("Z", "+00:00"))
            return f if f.tzinfo else f.replace(tzinfo=timezone.utc)
        except ValueError:
            return None
    return None


def _numero(d: dict, claves: tuple[str, ...]) -> int | None:
    for clave in claves:
        n = d.get(clave)
        if isinstance(n, (int, float)) and not isinstance(n, bool) and n >= 0:
            return int(n)
    return None


def leer_creditos(usage: dict, por_hilos: dict, registro: list[dict], ahora: datetime) -> dict:
    """
    Devuelve dict completo de créditos con:
    - total, usado, reset (ISO)
    - ultimos7, antes7, dias, por_hilo
    """
    total = _numero(usage, ("total", "limit", "creditsTotal", "credits_total"))
    usado = _numero(usage, ("used", "usage", "creditsUsed", "credits_used"))
    reset_raw = usage.get("reset") or usage.get("resetAt") or usage.get("reset_at")
    reset = _fecha(reset_raw)

    # Si no hay reset en usage, calcular: primer día del mes siguiente a 30 días
    if reset is None:
        # Por defecto: 30 días desde ahora, al inicio del día
        from datetime import timedelta
        reset = (ahora + timedelta(days=30)).replace(hour=0, minute=0, second=0, microsecond=0, tzinfo=timezone.utc)

    # ultimos7 / antes7 / dias / por_hilo
    ultimos7 = _numero(usage, ("ultimos7", "last7", "last_7", "creditsLast7")) or 0
    antes7 = _numero(usage, ("antes7", "before7", "before_7", "creditsBefore7")) or 0
    dias = usage.get("dias") or usage.get("days") or []
    if not isinstance(dias, list):
        dias = []

    por_hilo = {}
    if isinstance(por_hilos, dict):
        threads = por_hilos.get("threads") or por_hilos.get("data") or []
        if isinstance(threads, list):
            for t in threads:
                if isinstance(t, dict):
                    tid = t.get("id") or t.get("threadId") or t.get("thread_id")
                    creditos = _numero(t, ("credits", "credit", "used", "usage"))
                    if tid and creditos is not None:
                        por_hilo[str(tid)] = creditos

    reset_iso = reset.astimezone(timezone.utc).isoformat()
    if reset_iso.endswith("+00:00"):
        reset_iso = reset_iso[:-6] + ".000Z"
    return {
        "total": total or 1000,
        "usado": usado or 0,
        "reset": reset_iso,
        "ultimos7": ultimos7,
        "antes7": antes7,
        "dias": dias,
        "por_hilo": por_hilo,
    }
