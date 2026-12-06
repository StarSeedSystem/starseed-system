#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Resumen de capacidad del enjambre (XK1202).

Lee solo datos locales —los mismos que Genesis (localhost:9002) toma de
`starseed_memory_root/`— y escribe un informe markdown de una sola sección:
agentes escribiendo, olas activas, modelos en uso y cuota de crédito restante.
No hace llamadas de red ni lee credenciales.

Uso: python3 scripts/resumen-capacidad.py [--raiz DIR]
"""
from __future__ import annotations

import argparse
import glob
import json
import os

CERRADAS = {"commit", "integrada", "sin_cambios", "sustituida",
            "descartada", "rechazada", "informe"}
INACTIVAS = {None, "", "hecho"}


def _json(ruta):
    try:
        with open(ruta, encoding="utf-8") as f:
            return json.load(f)
    except (OSError, ValueError):
        return None


def _tareas(olas):
    salida = []
    for ruta in sorted(glob.glob(os.path.join(olas, "cola-*.json"))):
        crudo = _json(ruta)
        items = crudo.get("tareas") if isinstance(crudo, dict) else crudo
        ola = crudo.get("ola") if isinstance(crudo, dict) else ""
        for t in items if isinstance(items, list) else []:
            if isinstance(t, dict) and t.get("id"):
                salida.append({"id": str(t["id"]),
                               "ola": str(t.get("ola") or ola or "")})
    return salida


def _agentes(olas):
    activos = {}
    for ruta in sorted(glob.glob(os.path.join(olas, "latidos-*.json"))):
        datos = _json(ruta)
        for tid, d in (datos.items() if isinstance(datos, dict) else []):
            if isinstance(d, dict) and d.get("fase") not in INACTIVAS:
                activos[str(tid)] = str(d.get("modelo") or "")
    return activos


def _cuota(raiz):
    datos = _json(os.path.join(raiz, "starseed_memory_root",
                               "subagentes-libres", "uso-diario.json"))
    dias = datos.get("porDia") if isinstance(datos, dict) else None
    if isinstance(dias, dict) and dias:
        hoy = dias.get(sorted(dias)[-1]) or {}
    else:
        hoy = datos if isinstance(datos, dict) else {}
    resto = []
    for nombre, v in (hoy.items() if isinstance(hoy, dict) else []):
        if isinstance(v, dict):
            usado, limite = v.get("usado", 0), v.get("limite")
            if isinstance(usado, (int, float)) and isinstance(limite, (int, float)):
                resto.append((str(nombre), max(0, limite - usado)))
    return resto


def resumir(raiz):
    olas = os.path.join(raiz, "starseed_memory_root", "olas")
    progreso = _json(os.path.join(olas, "progreso.json")) or {}
    progreso = progreso if isinstance(progreso, dict) else {}
    agentes = _agentes(olas)

    def estado_de(tid):
        d = progreso.get(tid)
        return str(d.get("estado") or "") if isinstance(d, dict) else ""

    for tid, d in progreso.items():
        if isinstance(d, dict) and d.get("estado") == "en_curso":
            agentes.setdefault(str(tid), str(d.get("modelo") or ""))
    activas = set()
    for t in _tareas(olas):
        if t["id"] in agentes or estado_de(t["id"]) not in CERRADAS:
            activas.add(t["ola"] or t["id"])
    modelos = sorted({m for m in agentes.values() if m})
    return {"agentes": len(agentes), "olas": sorted(activas),
            "modelos": modelos, "cuota": _cuota(raiz)}


def formatear(datos):
    olas = ", ".join(datos["olas"]) or "ninguna"
    modelos = ", ".join(datos["modelos"]) or "ninguno"
    cuota = "; ".join("%s: %g restante" % (n, r) for n, r in datos["cuota"]) \
        or "sin datos locales de uso"
    return "\n".join([
        "## Capacidad del enjambre",
        "",
        "- **Agentes escribiendo ahora:** %d" % datos["agentes"],
        "- **Olas activas:** %d — %s" % (len(datos["olas"]), olas),
        "- **Modelos en uso:** %s" % modelos,
        "- **Cuota de crédito restante:** %s" % cuota,
        "",
    ])


def main():
    ap = argparse.ArgumentParser(description="Resumen local de capacidad del enjambre.")
    ap.add_argument("--raiz", default=os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
    print(formatear(resumir(ap.parse_args().raiz)))


if __name__ == "__main__":
    main()
