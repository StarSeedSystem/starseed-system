#!/usr/bin/env python3
"""AUD1217B-U1 · Parte de uso por medio en 48 h: usos, último uso y freno. Solo registros locales. CLI: parte [--json]
Sin registro = «sin dato», nunca 0: un 0 exige leer TODAS las fuentes. «≥» = mínimo. Antigravity se anota por días enteros."""
import contextlib
import json
import os
import re
import sys
import time
from datetime import datetime
from director_chat import tachar

VENTANA_S = 48 * 3600
#: «~» = ~/.starseed, «@» = starseed_memory_root. El nombre del registro es el del archivo sin extensión.
RUTAS = """~/cloudroom-hilos.json ~/cloudroom-suenos.json ~/cloudroom-uso.json ~/oracle.json ~/traer-nube.json ~/codex-cupo.json
    ~/espacios/sucesos.jsonl ~/antigravity-uso.json ~/agy-medidor.json ~/produccion/equipo-claude/uso.jsonl ~/peticiones/cola.json
    ~/peticiones/estado.json ~/comprobar-github.json ~/nube-pausada.json ~/salud-proveedores.json @/salud/colab-trabajos.jsonl
    @/salud/colab-verificacion.json @/olas/progreso.json @/mando/director/chat.jsonl @/mando/director/general.jsonl
    @/mando/director/audiovisual.jsonl""".replace("@", "starseed_memory_root").split()
AJENOS = (None, "", "pendiente", "reasignada", "integrada", "bloqueada")  # la tarea no la escribió este aparato


def epoca(v):
    """PURA: epoch de un número, un ISO o «AAAA-MM-DD HH:MM:SS» (hora local si no trae zona); 0 si no se entiende."""
    with contextlib.suppress(ValueError, OverflowError):
        return float(v) if isinstance(v, (int, float)) else datetime.fromisoformat(str(v).replace("Z", "+00:00")).timestamp()
    return 0


def filas(datos, si=lambda x: True, campo="t", n=1):
    """PURA: [(epoch, n)] de los elementos que cumplen `si` (epoch 0 = sin fecha); None si el registro no se leyó."""
    return None if datos is None else [(epoca(x.get(campo)), n) for x in datos if isinstance(x, dict) and si(x)]


def sellos(nombres, patron, zona=""):
    """PURA: una fila por coincidencia distinta de `patron`, con el sello AAAAMMDD-HHMM que lleva dentro."""
    vistos = {m.group(0) for m in (re.match(patron, str(x)) for x in nombres or ()) if m}
    return None if nombres is None else [
        (epoca(re.sub(r".*?(\d{4})(\d\d)(\d\d)-(\d\d)(\d\d).*", r"\1-\2-\3T\4:\5", v) + zona), 1) for v in sorted(vistos)]


def resumir(fuentes, ahora, freno=None):
    """PURA. {fuente: filas | None}: None = no se leyó; epoch 0 = hueco; n = 0 = último uso sin cuenta. Freno "" = ninguno."""
    faltan = sorted(k for k, f in fuentes.items() if f is None or any(not t for t, _ in f))
    todas = [x for f in fuentes.values() for x in f or () if 0 < x[0] <= ahora + 300]
    dentro = [n for t, n in todas if t >= ahora - VENTANA_S]
    usos = sum(dentro) or int(bool(dentro))
    return {"usos": usos if usos or not faltan else None, "minimo": bool(usos and (faltan or 0 in dentro)), "sin_leer": faltan,
            "ultimo": time.strftime("%Y-%m-%d %H:%M", time.localtime(max(todas)[0])) if todas else None,
            "freno": freno if freno is None else tachar(str(freno))[:200]}


def frenos(r, ahora):
    """PURA: {medio: freno | None}. None = sin su registro (los de Codex y GitHub solo existen si frenan). Un main roto no frena a Colab."""
    f, u, c = {}, r.get("cloudroom-uso"), r.get("colab-verificacion")
    nodo, nb = (r.get("oracle") or {}).get("nodo"), (r.get("estado") or {}).get("notebooklm")
    for medio, d in (("codex", r.get("codex-cupo")), ("github", r.get("nube-pausada"))):
        f[medio] = str(d.get("motivo") or "en pausa") if d and (not d.get("hasta") or epoca(d["hasta"]) > ahora) else ""
    for medio, d in (("antigravity", r.get("agy-medidor")), ("flota", r.get("salud-proveedores"))):
        f[medio] = None if d is None else ", ".join("%s sin cupo o caído" % k for k, v in sorted(d.items()) if isinstance(v, dict) and (
            v.get("estado") in ("caido", "caído") or epoca(v.get("pausado_hasta") or v.get("sin_cupo_hasta")) > ahora))
    f["cloudroom:nube"] = None if u is None else "tope mensual hasta %s" % u["tope_mensual_hasta"] if epoca(
        u.get("tope_mensual_hasta")) > ahora else u.get("enfriar_motivo") or "en espera" if epoca(u.get("enfriar_hasta")) > ahora else ""
    f["colab"] = None if c is None else c["motivo"] if not c.get("ok") and str(c.get("motivo")).startswith("Colab") else ""
    f["notebooklm"] = None if not nb else "" if nb.get("viva") else "la sesión no está viva"
    return dict(f, a1=None if not nodo else "" if ahora - epoca(nodo.get("latido")) < 2700 else "sin latido en los últimos 45 min")


def parte(r, ahora):
    """PURA: {medio: resumen} con los registros ya leídos (`r`: {nombre: datos}; lo que falte, sin leer)."""
    def de(registro, sacar):
        return None if r.get(registro) is None else list(sacar(r[registro]))
    def escritas(patron):
        return {"progreso": filas(de("progreso", dict.values), lambda x: re.match(patron, x.get("modelo") or "")
                                  and x.get("estado") not in AJENOS and not str(x.get("nota")).startswith("traída"))}
    def chat(*quienes):  # el chat rota: si empieza dentro de la ventana, le falta lo de antes (un hueco)
        return {k: de(k, lambda d: filas(d, lambda x: x.get("de") in quienes) + [(0, 1)] * (min(filas(d))[0] > ahora - VENTANA_S)
                      if d else []) for k in ("chat", "general", "audiovisual")}
    def nodo(nombre, siglas):  # las entregas llevan en el nombre la hora UTC del nodo
        ramas = de("traer-nube", lambda d: [*(d.get("ramas") or {}), *(d.get("anunciadas") or [])])
        return {"traer-nube": sellos(ramas, r"nube/%s-\d{8}-\d{6}" % siglas, "+00:00"),
                "sucesos": filas(r.get("sucesos"), lambda x: x.get("que") == "lanzar" and x.get("nodo") == nombre)}
    hilos, m, f = {k: r.get(k) for k in ("cloudroom-hilos", "cloudroom-suenos")}, {}, frenos(r, ahora)
    for maq in sorted({"", "starseed-a1", "starseed-maggabox"} | {x.get("maquina") or "" for d in hilos.values() for x in d or ()}):
        m["cloudroom:" + (maq or "nube")] = {k: filas(d, lambda x: (x.get("maquina") or "") == maq) for k, d in hilos.items()}
    m["a1"] = {**nodo("a1", "a1"), "oracle": filas(de("oracle", lambda d: d.get("lanzamientos") or []), n=0)}
    m["maggabox"], m["colab"] = nodo("maggabox", "mg"), {"colab-trabajos": filas(r.get("colab-trabajos"))}
    m["antigravity"] = {**escritas("agy/|antigravity/"), "antigravity-uso": de("antigravity-uso", lambda d: [
        (min(epoca(x.get("fecha")) + 86399, ahora), x.get("llamadas") or 0) for dias in d.values() for x in dias])}
    m["codex"] = {**escritas("codex/"), **chat("codex", "chatgpt"), "uso": filas(de("uso", lambda d: [dict(
        x, t="%s %s" % (x.get("dia"), x.get("t"))) for x in d]), lambda x: x.get("motor") == "codex" and x.get("ok"))}
    m["hermes"], m["flota"] = {**escritas("hermes/"), **chat("hermes")}, escritas("(?!agy/|antigravity/|codex/|hermes/|claude).")
    m["notebooklm"] = {"cola": filas(r.get("cola"), lambda x: (x.get("plan") or {}).get("artefactos"), "recibida")}
    m["github"] = {"comprobar-github": filas(de("comprobar-github", dict.values)),
                   "colas": sellos(r.get("colas"), r"cola-nube-\d{8}-\d{4}[-\d]*\.json$")}
    return {k: resumir(v, ahora, f.get(k)) for k, v in m.items()}


def leer(casa, raiz):
    """{nombre: datos} de los registros que existen y se leen (a un jsonl le puede faltar el final de la última línea)."""
    r = {}
    with contextlib.suppress(OSError):
        r["colas"] = os.listdir(os.path.join(raiz, "enjambre", "colas"))
    for ruta in RUTAS:
        with contextlib.suppress(OSError, ValueError), open(os.path.join(raiz, ruta.replace("~", casa)), encoding="utf-8") as f:
            r[os.path.basename(ruta).split(".")[0]] = json.load(f) if ruta.endswith("json") else [
                json.loads(x) for x in f if x.rstrip().endswith("}")]
    return r


def texto(p):
    return "\n".join("%s: %s · último: %s · freno: %s" % (
        k, "sin dato" if v["usos"] is None else "%s%d usos" % ("≥" * v["minimo"], v["usos"]), v["ultimo"] or "sin dato",
        "sin dato" if v["freno"] is None else v["freno"] or "ninguno anotado") for k, v in p.items())


if __name__ == "__main__":
    sys.argv[1:2] == ["parte"] or sys.exit(__doc__)
    raiz_repo = os.environ.get("STARSEED_ROOT") or os.path.join(sys.path[0], "..", "..")
    print((json.dumps if "--json" in sys.argv else texto)(parte(leer(os.path.expanduser("~/.starseed"), raiz_repo), time.time())))
