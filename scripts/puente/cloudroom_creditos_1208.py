#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Créditos reales de Cloudroom (CLR1208A): interpreta `room-cli usage`.

Módulo puro (sin red, disco, reloj ni subprocess). Lee la forma real
(plan, credits, credits_limit, resets_at, extra_credits) y, por compatibilidad
con consumidores anteriores, la forma antigua total/used/reset.
"""
from __future__ import annotations

from datetime import datetime, timezone
from typing import Any

_FUENTE = "CLI Cloudroom · usage"


def _es_numero(valor: Any) -> bool:
    return isinstance(valor, (int, float)) and not isinstance(valor, bool)


def _numero(d: Any, claves: tuple[str, ...]):
    for clave in claves:
        if isinstance(d, dict) and _es_numero(d.get(clave)):
            return d[clave]
    return None


def _texto(d: Any, claves: tuple[str, ...]) -> str | None:
    for clave in claves:
        valor = d.get(clave) if isinstance(d, dict) else None
        if isinstance(valor, str) and valor.strip():
            return valor
    return None


def _fecha(valor: Any) -> datetime | None:
    if _es_numero(valor) and valor > 0:
        try:
            return datetime.fromtimestamp(valor / 1000 if valor > 1e11 else valor, timezone.utc)
        except (OverflowError, OSError, ValueError):
            return None
    if isinstance(valor, str):
        try:
            f = datetime.fromisoformat(valor.replace("Z", "+00:00"))
        except ValueError:
            return None
        return f if f.tzinfo else f.replace(tzinfo=timezone.utc)
    return None

def _dias(hist: dict) -> list[dict]:
    dias = hist.get("days")
    if not isinstance(dias, list):
        return []
    return [{"dia": _texto(d, ("day", "dia", "date")),
             "creditos": _numero(d, ("credits", "creditos"))}
            for d in dias[:7] if isinstance(d, dict)]

def _por_hilo(top: Any, registro: list[dict]) -> list[dict]:
    if not isinstance(top, list):
        return []
    por_nombre = {r["hilo"]: r for r in registro
                  if isinstance(r, dict) and isinstance(r.get("hilo"), str)}
    filas = []
    for item in top:
        hilo = _texto(item, ("threadId", "thread_id", "id", "title", "titulo", "hilo"))
        if not isinstance(item, dict) or hilo is None:
            continue
        r = por_nombre.get(hilo, {})
        filas.append({
            "hilo": hilo, "tarea": _texto(r, ("tarea",)) or "",
            "ola": _texto(r, ("ola",)) or "", "harness": _texto(r, ("harness",)) or "",
            "modelo": _texto(r, ("modelo",)) or "",
            "creditos": _numero(item, ("credits", "creditos")),
            "resultado": _texto(r, ("resultado",)) or "",
        })
    return filas

def leer_creditos(usage: Any, por_hilos: Any, registro: Any, ahora: datetime | None = None) -> dict:
    salida = {
        "plan": "", "usado": None, "limite": None, "restante": None, "pct": None,
        "reinicia": None, "extra": None, "dias": [], "ultimos7": None, "antes7": None,
        "por_hilo": [], "fuente": _FUENTE, "ok": False, "error": "usage sin créditos",
        "total": None, "reset": None,
    }
    if not isinstance(usage, dict):
        return salida
    usado = _numero(usage, ("credits", "creditos"))
    if usado is not None:
        limite = _numero(usage, ("credits_limit", "creditsLimit", "limit", "total"))
    else:
        usado = _numero(usage, ("used",))
        limite = _numero(usage, ("total", "limit"))
        if usado is None or limite is None:
            return salida
    plan = usage.get("plan")
    salida.update(usado=usado, limite=limite, ok=True, error=None)
    salida["plan"] = plan if isinstance(plan, str) else ("" if plan is None else str(plan))
    if limite is not None:
        salida["restante"] = max(0, limite - usado)
        salida["pct"] = round(usado / limite * 100, 1) if limite else None
    reinicia = usage.get("resets_at") or usage.get("reset") or usage.get("resetAt")
    fecha = _fecha(reinicia)
    salida["reinicia"] = reinicia if isinstance(reinicia, str) else (
        None if fecha is None else fecha.strftime("%Y-%m-%dT%H:%M:%S.") + "%03dZ" % (fecha.microsecond // 1000))
    salida["extra"] = _numero(usage, ("extra_credits", "extraCredits"))
    hist_uso = usage.get("history")
    hist_uso = hist_uso if isinstance(hist_uso, dict) else {}
    hist_hilos = por_hilos.get("history") if isinstance(por_hilos, dict) else {}
    hist_hilos = hist_hilos if isinstance(hist_hilos, dict) else {}
    salida["dias"] = _dias(hist_uso) or _dias(hist_hilos)
    for clave in ("last7", "before7"):
        valor = _numero(hist_uso, (clave,))
        if valor is None:
            valor = _numero(hist_hilos, (clave,))
        salida["ultimos7" if clave == "last7" else "antes7"] = valor
    top = hist_hilos.get("top") if isinstance(hist_hilos.get("top"), list) else hist_uso.get("top")
    salida["por_hilo"] = _por_hilo(top, registro if isinstance(registro, list) else [])
    salida["total"] = salida["limite"]
    salida["reset"] = salida["reinicia"]
    return salida
