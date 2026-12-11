from typing import Any


def leer_creditos(
    usage: dict[str, Any],
    por_hilos: dict[str, Any],
    registro: list[dict[str, Any]],
    ahora: str,
) -> dict[str, Any]:
    resultado: dict[str, Any] = {
        "plan": "",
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
        "error": None,
    }

    if not isinstance(usage, dict):
        resultado["error"] = "usage sin créditos"
        return resultado

    credits = usage.get("credits")
    if not isinstance(credits, (int, float)) or isinstance(credits, bool):
        resultado["error"] = "usage sin créditos"
        return resultado

    if not isinstance(registro, list):
        registro = []

    resultado["ok"] = True
    resultado["plan"] = str(usage.get("plan", ""))
    resultado["usado"] = credits
    credits_limit = usage.get("credits_limit")
    if isinstance(credits_limit, (int, float)) and not isinstance(credits_limit, bool):
        resultado["limite"] = credits_limit
        resultado["restante"] = max(0, credits_limit - credits)
        if credits_limit > 0:
            resultado["pct"] = round((credits / credits_limit) * 100, 1)

    resets_at = usage.get("resets_at")
    if isinstance(resets_at, str):
        resultado["reinicia"] = resets_at

    extra_credits = usage.get("extra_credits")
    if isinstance(extra_credits, (int, float)) and not isinstance(extra_credits, bool):
        resultado["extra"] = extra_credits

    history = por_hilos.get("history") if isinstance(por_hilos, dict) else None
    if isinstance(history, dict):
        days = history.get("days")
        if isinstance(days, list):
            for d in days[:7]:
                if isinstance(d, dict):
                    dia = d.get("day")
                    cred = d.get("credits")
                    if isinstance(dia, str) and isinstance(cred, (int, float)) and not isinstance(cred, bool):
                        resultado["dias"].append({"dia": dia, "creditos": cred})

        last7 = history.get("last7")
        if isinstance(last7, (int, float)) and not isinstance(last7, bool):
            resultado["ultimos7"] = last7

        before7 = history.get("before7")
        if isinstance(before7, (int, float)) and not isinstance(before7, bool):
            resultado["antes7"] = before7

        top = history.get("top")
        if isinstance(top, list):
            registro_por_hilo = {r.get("hilo"): r for r in registro if isinstance(r, dict) and r.get("hilo")}
            for t in top:
                if not isinstance(t, dict):
                    continue
                hilo_id = t.get("threadId") or t.get("thread_id") or t.get("id")
                if not isinstance(hilo_id, str):
                    continue
                creditos_top = t.get("credits") or t.get("creditos")
                if not isinstance(creditos_top, (int, float)) or isinstance(creditos_top, bool):
                    creditos_top = 0
                reg = registro_por_hilo.get(hilo_id, {})
                resultado["por_hilo"].append({
                    "hilo": hilo_id,
                    "tarea": reg.get("tarea", "") if isinstance(reg, dict) else "",
                    "ola": reg.get("ola", "") if isinstance(reg, dict) else "",
                    "harness": reg.get("harness", "") if isinstance(reg, dict) else "",
                    "modelo": reg.get("modelo", "") if isinstance(reg, dict) else "",
                    "resultado": reg.get("resultado", "") if isinstance(reg, dict) else "",
                    "creditos": creditos_top,
                })

    return resultado