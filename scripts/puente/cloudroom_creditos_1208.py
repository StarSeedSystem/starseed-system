#!/usr/bin/env python3
"""Módulo puro para interpretar la salida de `room-cli usage` (CLR1208A).

Sin red, sin disco, sin reloj, sin subprocess.
"""
from __future__ import annotations
from typing import Any


def _num(v: Any) -> int | None:
    return int(v) if isinstance(v, (int, float)) and not isinstance(v, bool) else None


def _str(v: Any) -> str:
    return v if isinstance(v, str) else ""


def _vacío(error: str) -> dict[str, Any]:
    return {
        "plan": "", "usado": None, "limite": None, "restante": None, "pct": None,
        "reinicia": None, "extra": None, "dias": [], "ultimos7": None, "antes7": None,
        "por_hilo": [], "fuente": "CLI Cloudroom · usage", "ok": False, "error": error,
    }


def leer_creditos(
    usage: dict[str, Any], por_hilos: bool, registro: list[dict[str, Any]], ahora: float
) -> dict[str, Any]:
    if not isinstance(usage, dict) or not isinstance(usage.get("credits"), (int, float)) or isinstance(usage.get("credits"), bool):
        return _vacío("usage sin créditos")

    if not isinstance(registro, list):
        registro = []

    used = int(usage["credits"])
    limit = _num(usage.get("credits_limit"))
    extra = _num(usage.get("extra_credits"))
    history = usage.get("history") if isinstance(usage.get("history"), dict) else {}

    dias = []
    for d in (history.get("days") or [])[:7]:
        if isinstance(d, dict):
            dia = _str(d.get("day"))
            if dia:
                dias.append({"dia": dia, "creditos": _num(d.get("credits")) or 0})

    por_hilo = []
    if por_hilos:
        reg_idx = {f["hilo"]: f for f in registro if isinstance(f, dict) and _str(f.get("hilo"))}
        for item in history.get("top") or []:
            if not isinstance(item, dict):
                continue
            hilo = _str(item.get("threadId") or item.get("thread_id") or item.get("id"))
            creditos = _num(item.get("credits") or item.get("creditos")) or 0
            reg = reg_idx.get(hilo, {})
            por_hilo.append({
                "hilo": hilo, "tarea": _str(reg.get("tarea")), "ola": _str(reg.get("ola")),
                "harness": _str(reg.get("harness")), "modelo": _str(reg.get("modelo")),
                "creditos": creditos, "resultado": _str(reg.get("resultado")),
            })

    return {
        "plan": _str(usage.get("plan")), "usado": used, "limite": limit,
        "restante": max(0, limit - used) if limit is not None else None,
        "pct": round(used * 100.0 / limit, 1) if limit and limit > 0 else None,
        "reinicia": _str(usage.get("resets_at")) or None, "extra": extra,
        "dias": dias, "ultimos7": _num(history.get("last7")), "antes7": _num(history.get("before7")),
        "por_hilo": por_hilo, "fuente": "CLI Cloudroom · usage", "ok": True, "error": None,
    }
