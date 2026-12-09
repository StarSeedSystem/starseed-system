#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Módulo de créditos Cloudroom (CLR1208A): parsea usage y usage --threads."""
from __future__ import annotations

from datetime import datetime, timezone
from typing import Any


def _num(d: dict, *keys: str) -> int | None:
    for k in keys:
        v = d.get(k)
        if isinstance(v, (int, float)) and not isinstance(v, bool):
            iv = int(v)
            if iv >= 0:
                return iv
    return None


def _fecha_iso(v: Any) -> str | None:
    if not isinstance(v, str):
        return None
    try:
        f = datetime.fromisoformat(v.replace("Z", "+00:00"))
        if f.tzinfo is None:
            f = f.replace(tzinfo=timezone.utc)
        iso = f.astimezone(timezone.utc).isoformat()
        return iso[:-6] + ".000Z" if iso.endswith("+00:00") else iso
    except ValueError:
        return None


def _hid(item: dict) -> str | None:
    for k in ("threadId", "thread_id", "id"):
        v = item.get(k)
        if isinstance(v, str) and v:
            return v
    return None


def _hcred(item: dict) -> int | None:
    for k in ("credits", "creditos", "credit"):
        v = item.get(k)
        if isinstance(v, (int, float)) and not isinstance(v, bool):
            iv = int(v)
            if iv >= 0:
                return iv
    return None


def _reg(registro: list[dict], hid: str) -> dict | None:
    if not isinstance(registro, list):
        return None
    for r in registro:
        if isinstance(r, dict) and r.get("hilo") == hid:
            return r
    return None


def leer_creditos(usage: dict, por_hilos: dict, registro: list[dict], ahora: datetime) -> dict:
    base = {
        "plan": "", "usado": None, "limite": None, "restante": None, "pct": None,
        "reinicia": None, "extra": None, "dias": [], "ultimos7": None, "antes7": None,
        "por_hilo": [], "fuente": "CLI Cloudroom · usage", "ok": False, "error": None,
    }
    if not isinstance(usage, dict):
        base["error"] = "usage sin créditos"
        return base
    c = usage.get("credits")
    if not isinstance(c, (int, float)) or isinstance(c, bool):
        base["error"] = "usage sin créditos"
        return base
    base["ok"], base["error"] = True, None
    base["plan"] = usage.get("plan", "") or ""
    base["usado"] = int(c)
    lim = _num(usage, "credits_limit", "limit", "total", "creditsTotal", "credits_total")
    if lim is not None:
        base["limite"] = lim
        base["restante"] = max(0, lim - base["usado"])
        if lim > 0:
            base["pct"] = round(base["usado"] / lim * 100, 1)
    base["reinicia"] = _fecha_iso(usage.get("resets_at") or usage.get("resetAt") or usage.get("reset_at"))
    ex = _num(usage, "extra_credits", "extraCredits", "extra")
    if ex is not None:
        base["extra"] = ex
    h = por_hilos.get("history") if isinstance(por_hilos, dict) else None
    if isinstance(h, dict):
        for d in (h.get("days") or [])[:7]:
            if isinstance(d, dict):
                day = d.get("day")
                creds = _num(d, "credits", "creditos")
                if isinstance(day, str) and creds is not None:
                    base["dias"].append({"dia": day, "creditos": creds})
        for k, dest in (("last7", "ultimos7"), ("last_7", "ultimos7"), ("ultimos7", "ultimos7"),
                        ("before7", "antes7"), ("before_7", "antes7"), ("antes7", "antes7")):
            v = _num(h, k)
            if v is not None:
                base[dest] = v
        for item in h.get("top") or []:
            if not isinstance(item, dict):
                continue
            hid_ = _hid(item)
            creds = _hcred(item)
            if hid_ is None or creds is None:
                continue
            r = _reg(registro, hid_)
            base["por_hilo"].append({
                "hilo": hid_, "tarea": r.get("tarea", "") if r else "",
                "ola": r.get("ola", "") if r else "", "harness": r.get("harness", "") if r else "",
                "modelo": r.get("modelo", "") if r else "", "creditos": creds,
                "resultado": r.get("resultado", "") if r else "",
            })
    return base
