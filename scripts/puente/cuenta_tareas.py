#!/usr/bin/env python3
"""Cuenta honesta de tareas: qué es código, qué es informe y qué no se aplicó (POT1223A, 2026-12-23).

Cada tarea cae en UNA clase y la suma es el total; un estado desconocido va a «sin_clasificar», nunca a «hecha».
  python3 scripts/puente/cuenta_tareas.py [--json]     escribe ~/.starseed/cuenta-tareas.json
"""
import glob
import json
import os
import re
import subprocess
import sys
import time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import guardia_progreso as G  # noqa: E402

SALIDA = os.path.expanduser("~/.starseed/cuenta-tareas.json")
CLASES = {
    "publicada": "Publicadas (su commit está en origin/main)",
    "solo_en_la_mac": "Solo en la Mac (en main local, sin publicar)",
    "integrada_sin_sha": "Integradas sin commit comprobable",
    "informe": "Informes (no llevan código)",
    "sustituida": "Sustituidas por otra tarea",
    "no_aplicada": "No aplicadas (descartadas, rechazadas o sin objeto)",
    "abierta": "Abiertas",
    "sin_clasificar": "Sin clasificar (estado desconocido)",
}
INTEGRADAS = {"commit", "hecho", "integrada", "bloqueante"}  # «bloqueante»: integrada con reparos del revisor
DIRECTAS = {"informe": "informe", "sustituida": "sustituida", "duplicada": "sustituida",
            "descartada": "no_aplicada", "rechazada": "no_aplicada", "no_aplica": "no_aplicada"}
#: «sin_cambios» es abierta: el agente no escribió nada y la tarea se puede reintentar.
ABIERTAS = {"", "pendiente", "en_curso", "interrumpida", "reasignada", "bloqueada", "conflicto", "sin_cambios", "fallo",
            "fallo_tsc", "fallo_tests", "fallo_timeout", "esperando_aprobacion", "pendiente_aprobacion"}
_SHA = re.compile(r"\s*([0-9a-f]{7,40})(?![0-9A-Za-z_-])")


def sha_de(entrada):
    """PURA. El sha del campo `sha` o el que abre la nota («abc1234 · revisión ok», lo que escribe el orquestador)."""
    hallados = (_SHA.match(str(entrada.get(campo) or "").lower()) for campo in ("sha", "nota"))
    return next((m.group(1) for m in hallados if m), "")


def _esta(sha, shas, indices):
    """¿Está este sha (corto o entero) en la rama? Un índice por longitud: miles de tareas sin recorrer la rama."""
    if len(sha) not in indices:
        indices[len(sha)] = {s[:len(sha)] for s in shas or ()}
    return bool(sha) and sha in indices[len(sha)]


def contar(tareas_de_colas, progreso, publicados, locales):
    """PURA. Colas (listas o {"tareas": […]}), progreso y los sha de cada rama (None = no se pudo leer) →
    {"total", "clases", "fuera_de_colas", "estados_desconocidos"}. Cuenta también lo que solo queda en el progreso
    (colas ya archivadas); un id repetido en varias colas es UNA tarea."""
    listas = [c.get("tareas") if isinstance(c, dict) else c for c in tareas_de_colas or ()]
    ids = {str(t["id"]) for ts in listas if isinstance(ts, list) for t in ts if isinstance(t, dict) and t.get("id")}
    fuera = {k for k, v in progreso.items() if isinstance(v, dict)} - ids
    clases, desconocidos, ind_pub, ind_loc = {c: 0 for c in CLASES}, {}, {}, {}
    for tid in ids | fuera:
        entrada = progreso[tid] if isinstance(progreso.get(tid), dict) else {"estado": progreso.get(tid)}
        estado = str(entrada.get("estado") or "").strip().lower().replace("-", "_")
        if estado in INTEGRADAS:
            sha = sha_de(entrada)
            # Sin poder leer origin/main no se afirma «solo en la Mac»: podría estar publicada.
            clase = ("publicada" if _esta(sha, publicados, ind_pub) else
                     "solo_en_la_mac" if publicados is not None and _esta(sha, locales, ind_loc) else "integrada_sin_sha")
        else:
            clase = DIRECTAS.get(estado) or ("abierta" if estado in ABIERTAS else "sin_clasificar")
            if clase == "sin_clasificar":
                desconocidos[estado] = desconocidos.get(estado, 0) + 1
        clases[clase] += 1
    return {"total": len(ids | fuera), "clases": clases, "fuera_de_colas": len(fuera),
            "estados_desconocidos": desconocidos}


def shas_de(rama, raiz):
    """Los sha de una rama con UN `git rev-list`; None si no se pudo leer."""
    try:
        r = subprocess.run(["git", "rev-list", rama, "--"], cwd=raiz, capture_output=True, text=True, timeout=120)
    except (OSError, subprocess.SubprocessError):
        return None
    return set(r.stdout.split()) if r.returncode == 0 else None


def _leer(ruta):
    with open(ruta, encoding="utf-8") as f:
        return json.load(f)


def main(argv, raiz=G.RAIZ, salida=SALIDA):
    olas, colas, ilegibles = os.path.join(raiz, "starseed_memory_root", "olas"), [], []
    for ruta in sorted(glob.glob(os.path.join(olas, "cola-*.json"))):
        try:
            colas.append(_leer(ruta))
        except (OSError, ValueError):
            ilegibles.append(os.path.basename(ruta))
    try:
        progreso = _leer(os.path.join(olas, "progreso.json"))
        progreso.keys()  # una lista no es un progreso
    except (OSError, ValueError, AttributeError) as e:  # sin progreso todo saldría «abierta»: mejor no dar cifra
        print("No puedo contar: progreso.json no se pudo leer (%s)." % type(e).__name__, file=sys.stderr)
        return 1
    ramas = {r: shas_de(r, raiz) for r in ("origin/main", "main")}
    datos = dict(contar(colas, progreso, ramas["origin/main"], ramas["main"]), colas_ilegibles=ilegibles,
                 ramas_sin_leer=[r for r, s in ramas.items() if s is None], generado=time.strftime("%Y-%m-%dT%H:%M:%S%z"))
    os.makedirs(os.path.dirname(salida), exist_ok=True)
    G.escribir(salida, datos)
    if "--json" in argv:
        return print(json.dumps(datos, ensure_ascii=False, indent=1)) or 0
    print("Tareas: %d (%d ya fuera de las colas)" % (datos["total"], datos["fuera_de_colas"]))
    for clase, texto in CLASES.items():
        print("  %6d  %s" % (datos["clases"][clase], texto))
    for clave in ("estados_desconocidos", "colas_ilegibles", "ramas_sin_leer"):
        if datos[clave]:
            print("  %s: %s" % (clave.replace("_", " ").capitalize(), ", ".join(datos[clave])))
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
