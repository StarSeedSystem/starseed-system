from __future__ import annotations
from typing import Any
from datetime import datetime, timezone

def _numero(d: dict, claves: tuple[str, ...]) -> int | None:
    for clave in claves:
        n = d.get(clave)
        if isinstance(n, (int, float)) and not isinstance(n, bool) and n >= 0:
            return int(n)
    return None

def leer_creditos(usage: Any, por_hilos: bool, registro: list[dict], ahora: datetime) -> dict:
    if not isinstance(usage, dict) or "credits" not in usage:
        return {"ok": False, "error": "usage sin créditos"}
    
    usado = _numero(usage, ("credits",))
    limite = _numero(usage, ("credits_limit",))
    resets_at = usage.get("resets_at")
    
    pct = None
    restante = None
    if usado is not None and limite is not None:
        pct = round((usado / limite) * 100, 1)
        restante = max(0, limite - usado)
        
    por_hilo_res = []
    if por_hilos and "history" in usage and "top" in usage["history"]:
        top = usage["history"]["top"]
        if isinstance(top, list):
            for t in top:
                tid = t.get("threadId") or t.get("thread_id") or t.get("id")
                c = _numero(t, ("credits", "creditos"))
                match = next((r for r in registro if r.get("hilo") == tid), {})
                por_hilo_res.append({
                    "hilo": tid,
                    "tarea": match.get("tarea", ""),
                    "ola": match.get("ola", ""),
                    "harness": match.get("harness", ""),
                    "modelo": match.get("modelo", ""),
                    "creditos": c or 0,
                    "resultado": match.get("resultado", "")
                })

    history = usage.get("history", {})
    dias = history.get("days", [])
    
    return {
        "ok": True,
        "plan": usage.get("plan", "unknown"),
        "usado": usado,
        "limite": limite,
        "restante": restante,
        "pct": pct,
        "reinicia": resets_at,
        "extra": usage.get("extra_credits"),
        "dias": dias,
        "ultimos7": history.get("last7"),
        "antes7": history.get("before7"),
        "por_hilo": por_hilo_res,
        "fuente": "CLI Cloudroom · usage",
        "error": None
    }
