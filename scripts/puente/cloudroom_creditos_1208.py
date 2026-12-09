#!/usr/bin/env python3
"""Módulo puro para interpretar la salida real de `room-cli usage` (sin red, sin disco, sin reloj, sin subprocess)."""
from __future__ import annotations
from typing import Any


def _num(d: dict, *claves) -> float | None:
    for k in claves:
        v = d.get(k)
        if isinstance(v, (int, float)) and not isinstance(v, bool) and v >= 0:
            return float(v)
    return None


def _str(d: dict, *claves) -> str | None:
    for k in claves:
        v = d.get(k)
        if isinstance(v, str) and v.strip():
            return v.strip()
    return None


def leer_creditos(
    usage: Any,
    por_hilos: Any,
    registro: Any,
    ahora: Any,
) -> dict:
    """Interpreta la salida de `room-cli usage` y `room-cli usage --threads --json`.

    Args:
        usage: salida de `room-cli usage --json`
        por_hilos: salida de `room-cli usage --threads --json`
        registro: lista de dicts con hilos registrados (tarea, ola, harness, modelo, resultado)
        ahora: timestamp ISO para referencia (no se usa en cálculo puro)

    Returns:
        dict con plan, usado, limite, restante, pct, reinicia, extra, dias, ultimos7, antes7,
        por_hilo, fuente, ok, error.
    """
    # Validación básica de usage
    if not isinstance(usage, dict):
        return _error("usage sin créditos")

    creditos = usage.get("credits")
    if not isinstance(creditos, (int, float)) or isinstance(creditos, bool) or creditos < 0:
        return _error("usage sin créditos")

    # Campos principales
    plan = _str(usage, "plan") or "desconocido"
    usado = float(creditos)
    limite = _num(usage, "credits_limit", "credit_limit", "limit", "total")
    reinicia = _str(usage, "resets_at", "reset_at", "resets", "reset")
    extra = _num(usage, "extra_credits", "extra_creditos", "bonus_credits")

    # Derivados
    restante = max(0.0, limite - usado) if limite is not None else None
    pct = round(min(100.0, usado / limite * 100), 1) if limite and limite > 0 else None

    # Días (máx 7)
    dias = []
    ultimos7 = None
    antes7 = None
    if isinstance(por_hilos, dict):
        history = por_hilos.get("history")
        if isinstance(history, dict):
            days = history.get("days")
            if isinstance(days, list):
                for d in days[:7]:
                    if isinstance(d, dict):
                        dia = _str(d, "day", "fecha", "date")
                        cred = _num(d, "credits", "creditos", "creditos_usados")
                        if dia is not None and cred is not None:
                            dias.append({"dia": dia, "creditos": cred})
            ultimos7 = _num(history, "last7", "ultimos7", "last_7", "credits")
            antes7 = _num(history, "before7", "antes7", "before_7")

    # Por hilo: cruzar history.top con registro
    por_hilo = []
    if isinstance(por_hilos, dict):
        history = por_hilos.get("history")
        if isinstance(history, dict):
            top = history.get("top")
            if isinstance(top, list):
                # Indexar registro por hilo
                reg_por_hilo = {}
                if isinstance(registro, list):
                    for r in registro:
                        if isinstance(r, dict):
                            h = r.get("hilo") or r.get("threadId") or r.get("thread_id") or r.get("id")
                            if h:
                                reg_por_hilo[str(h)] = r

                for item in top:
                    if not isinstance(item, dict):
                        continue
                    hilo = _str(item, "threadId", "thread_id", "id") or ""
                    creditos_hilo = _num(item, "credits", "creditos") or 0.0
                    titulo = _str(item, "title", "titulo", "tarea") or ""

                    reg = reg_por_hilo.get(hilo, {})
                    por_hilo.append({
                        "hilo": hilo,
                        "tarea": reg.get("tarea", titulo) or "",
                        "ola": reg.get("ola", "") or "",
                        "harness": reg.get("harness", "") or "",
                        "modelo": reg.get("modelo", "") or "",
                        "resultado": reg.get("resultado", "") or "",
                        "creditos": creditos_hilo,
                    })

    return {
        "plan": plan,
        "usado": usado,
        "limite": limite,
        "restante": restante,
        "pct": pct,
        "reinicia": reinicia,
        "extra": extra,
        "dias": dias,
        "ultimos7": ultimos7,
        "antes7": antes7,
        "por_hilo": por_hilo,
        "fuente": "CLI Cloudroom · usage",
        "ok": True,
        "error": None,
    }


def _error(msg: str) -> dict:
    return {
        "plan": "desconocido",
        "usado": None,
        "limite": None,
        "restante": None,
        "pct": None,
        "reinicia": None,
        "extra": None,
        "dias": [],
        "ultimos7": None,
        "antes7": None,
        "por_hilo": [],
        "fuente": "CLI Cloudroom · usage",
        "ok": False,
        "error": msg,
    }


if __name__ == "__main__":
    import json
    # Test rápido manual
    usage = {"plan": "free", "credits": 151, "credits_limit": 1000, "resets_at": "2026-12-24T00:00:00.000Z", "extra_credits": 0}
    por_hilos = {"history": {"days": [{"day": "2026-12-08", "credits": 0}], "last7": 0, "before7": 152, "top": []}}
    print(json.dumps(leer_creditos(usage, por_hilos, [], "2026-12-08T12:00:00.000Z"), ensure_ascii=False, indent=2))
