def leer_creditos(usage, registro, ahora):
    resultado = {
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
        "ok": True,
        "error": None
    }
    if not isinstance(usage, dict) or "credits" not in usage:
        resultado["ok"] = False
        resultado["error"] = "usage sin créditos"
        return resultado
    if not isinstance(registro, list):
        registro = []
    plan = usage.get("plan", "")
    credits = usage.get("credits")
    credits_limit = usage.get("credits_limit")
    resets_at = usage.get("resets_at")
    extra_credits = usage.get("extra_credits")
    resultado["plan"] = plan if isinstance(plan, str) else ""
    resultado["usado"] = credits if isinstance(credits, (int, float)) else None
    resultado["limite"] = credits_limit if isinstance(credits_limit, (int, float)) else None
    resultado["reinicia"] = resets_at if isinstance(resets_at, str) else None
    resultado["extra"] = extra_credits if isinstance(extra_credits, (int, float)) else None
    if resultado["limite"] is not None and resultado["usado"] is not None:
        resultado["restante"] = max(0, int(resultado["limite"]) - int(resultado["usado"]))
        resultado["pct"] = round(int(resultado["usado"]) / int(resultado["limite"]) * 100, 1)
    history = usage.get("history", {})
    if isinstance(history, dict):
        days = history.get("days", [])
        if isinstance(days, list):
            resultado["dias"] = [
                {"dia": d.get("day", ""), "creditos": d.get("credits", 0)}
                for d in days[:7]
                if isinstance(d, dict) and "day" in d
            ]
        resultado["ultimos7"] = history.get("last7") if isinstance(history.get("last7"), (int, float)) else None
        resultado["antes7"] = history.get("before7") if isinstance(history.get("before7"), (int, float)) else None
        top = history.get("top", [])
        if isinstance(top, list):
            registro_map = {r.get("hilo"): r for r in registro if isinstance(r, dict)}
            for t in top:
                if not isinstance(t, dict):
                    continue
                hilo = t.get("threadId") or t.get("thread_id") or t.get("id") or ""
                creditos = t.get("credits") if isinstance(t.get("credits"), (int, float)) else 0
                if hilo and hilo in registro_map:
                    r = registro_map[hilo]
                    resultado["por_hilo"].append({
                        "hilo": hilo,
                        "tarea": r.get("tarea", ""),
                        "ola": r.get("ola", ""),
                        "harness": r.get("harness", ""),
                        "modelo": r.get("modelo", ""),
                        "creditos": int(creditos),
                        "resultado": r.get("resultado", "")
                    })
                else:
                    resultado["por_hilo"].append({
                        "hilo": hilo,
                        "tarea": "",
                        "ola": "",
                        "harness": "",
                        "modelo": "",
                        "creditos": int(creditos),
                        "resultado": ""
                    })
    return resultado