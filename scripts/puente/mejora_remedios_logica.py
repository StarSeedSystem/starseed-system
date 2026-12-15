from typing import Any

def resumir_remedios(libro: list[dict[str, Any]], ahora: float | None = None, ventana_dias: int = 14) -> dict[str, dict]:
    exitos = {"ok", "hecho", "resuelto"}
    resumen: dict[str, dict] = {}
    for entrada in libro:
        if "remedio" not in entrada or "t" not in entrada:
            continue
        if ahora is not None:
            if entrada["t"] < ahora - ventana_dias * 86400:
                continue
        remedio = entrada["remedio"]
        if remedio not in resumen:
            resumen[remedio] = {"intentos": 0, "exitos": 0, "tasa": 0.0}
        resumen[remedio]["intentos"] += 1
        if entrada.get("resultado") in exitos:
            resumen[remedio]["exitos"] += 1
    for r in resumen.values():
        if r["intentos"] > 0:
            r["tasa"] = round(r["exitos"] / r["intentos"], 2)
    return resumen

def proponer_pausas(resumen: dict, minimo_intentos: int = 5, tasa_minima: float = 0.3) -> list[dict]:
    resultados = []
    for remedio, datos in resumen.items():
        intentos = datos["intentos"]
        tasa = datos["tasa"]
        if intentos >= minimo_intentos and tasa < tasa_minima:
            exitos = datos["exitos"]
            resultados.append({
                "remedio": remedio,
                "intentos": intentos,
                "tasa": tasa,
                "propuesta": "pausar",
                "motivo": f"Falló {intentos - exitos} de {intentos} intentos."
            })
    resultados.sort(key=lambda x: x["tasa"])
    return resultados

def proponer_destacados(resumen: dict, minimo_intentos: int = 5, tasa_minima: float = 0.8) -> list[dict]:
    resultados = []
    for remedio, datos in resumen.items():
        intentos = datos["intentos"]
        tasa = datos["tasa"]
        if intentos >= minimo_intentos and tasa >= tasa_minima:
            resultados.append({
                "remedio": remedio,
                "intentos": intentos,
                "tasa": tasa,
                "propuesta": "destacar"
            })
    resultados.sort(key=lambda x: x["tasa"], reverse=True)
    return resultados
