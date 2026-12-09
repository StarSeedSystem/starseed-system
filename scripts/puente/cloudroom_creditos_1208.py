#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Módulo de créditos Cloudroom (CLR1208A): parsea usage y usage --threads."""
from __future__ import annotations

from datetime import datetime, timezone
from typing import Any


def _fecha(v: Any) -> datetime | None:
    if isinstance(v, (int, float)) and not isinstance(v, bool) and v > 0:
        try:
            return datetime.fromtimestamp(v / 1000 if v > 1e11 else v, timezone.utc)
        except (OverflowError, OSError, ValueError):
            return None
    if isinstance(v, str):
        try:
            f = datetime.fromisoformat(v.replace("Z", "+00:00"))
            return f if f.tzinfo else f.replace(tzinfo=timezone.utc)
        except ValueError:
            return None
    return None


def _num(d: dict, *keys: str) -> int | None:
    for k in keys:
        n = d.get(k)
        if isinstance(n, (int, float)) and not isinstance(n, bool) and n >= 0:
            return int(n)
    return None


def _iso(dt: datetime) -> str:
    s = dt.astimezone(timezone.utc).isoformat()
    return s[:-6] + ".000Z" if s.endswith("+00:00") else s


def _err(msg: str) -> dict:
    return {
        "plan": "", "usado": None, "limite": None, "restante": None, "pct": None,
        "reinicia": None, "extra": None, "dias": [], "ultimos7": None, "antes7": None,
        "por_hilo": [], "fuente": "CLI Cloudroom · usage", "ok": False, "error": msg,
    }


def leer_creditos(usage: dict, por_hilos: dict, registro: list[dict], ahora: datetime) -> dict:
    if not isinstance(usage, dict):
        return _err("usage sin créditos")
    c = usage.get("credits")
    if not isinstance(c, (int, float)) or isinstance(c, bool):
        return _err("usage sin créditos")
    if not isinstance(registro, list):
        registro = []

    usado = int(c) if c >= 0 else 0
    limite = _num(usage, "credits_limit", "limit", "total", "creditsTotal", "credits_total")
    extra = _num(usage, "extra_credits", "extraCredits", "extra_credits_total", "extraCreditsTotal")
    reinicia = _iso(_fecha(usage.get("resets_at") or usage.get("resetAt") or usage.get("reset_at") or usage.get("reset"))) if _fecha(usage.get("resets_at") or usage.get("resetAt") or usage.get("reset_at") or usage.get("reset")) else None
    restante = max(0, limite - usado) if limite and limite > 0 else None
    pct = round(usado / limite * 100, 1) if limite and limite > 0 else None

    h = usage.get("history") if isinstance(usage.get("history"), dict) else {}
    dias = []
    for d in (h.get("days") or [])[:7]:
        if isinstance(d, dict):
            dia = d.get("day") or d.get("date") or d.get("fecha")
            cr = _num(d, "credits", "creditos", "credit", "used")
            if dia and cr is not None:
                dias.append({"dia": str(dia), "creditos": cr})
    ultimos7 = _num(h, "last7", "last_7", "ultimos7", "creditsLast7")
    antes7 = _num(h, "before7", "before_7", "antes7", "creditsBefore7")

    ph = por_hilos.get("history") if isinstance(por_hilos, dict) else {}
    top = ph.get("top") if isinstance(ph.get("top"), list) else []
    reg_idx = {r["hilo"]: r for r in registro if isinstance(r, dict) and isinstance(r.get("hilo"), str)}

    por_hilo = []
    for t in top:
        if not isinstance(t, dict):
            continue
        tid = next((t[k] for k in ("threadId", "thread_id", "id") if isinstance(t.get(k), str)), None)
        if not tid:
            continue
        cred = _num(t, "credits", "creditos", "credit", "used", "usage") or 0
        r = reg_idx.get(tid, {})
        por_hilo.append({
            "hilo": tid, "tarea": r.get("tarea", "") or "", "ola": r.get("ola", "") or "",
            "harness": r.get("harness", "") or "", "modelo": r.get("modelo", "") or "",
            "creditos": cred, "resultado": r.get("resultado", "") or "",
        })

    return {
        "plan": usage.get("plan", "") or "", "usado": usado, "limite": limite, "restante": restante,
        "pct": pct, "reinicia": reinicia, "extra": extra, "dias": dias,
        "ultimos7": ultimos7, "antes7": antes7, "por_hilo": por_hilo,
        "fuente": "CLI Cloudroom · usage", "ok": True, "error": None,
    }
