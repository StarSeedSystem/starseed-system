#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Skills 1213 en cada IDE (LIB1213D): lee `_clonado.jsonl` de la Maggabox y las
fichas con `claude: "skill"` de `config/repos-libreria-1213.json`; localiza cada
carpeta con SKILL.md en su clon y propone los enlaces en `~/.claude/skills`,
`~/.agents/skills`, `~/.codex/skills` y `~/.hermes/skills`. En seco por
defecto; con `--aplicar` crea los enlaces sin pisar jamás. Nunca enlaza
`excluidas` ni `revisar`. Contrato: architecture/repos-libreria-1213.md §5.
CLI: skills_1213.py [--aplicar] [--fichas R] [--registro R] [--base R] [--casa R]
"""
from __future__ import annotations
import json, os, sys
from typing import Any, Optional

CASA = os.path.expanduser("~")
RAIZ = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
BASE = os.path.join(CASA, "StarSeed-almacen", "arsenal", "repos-1213")
FICHAS = os.path.join(RAIZ, "config", "repos-libreria-1213.json")
REGISTRO = os.path.join(BASE, "_clonado.jsonl")
IDES = ("claude", "agents", "codex", "hermes")
_CARP = {"claude": ".claude", "agents": ".agents", "codex": ".codex", "hermes": ".hermes"}
_IGN = {".git", "node_modules"}

def cargar_fichas(ruta: Optional[str] = None) -> tuple[list[dict[str, Any]], set[str]]:
    """Fichas `claude == "skill"` y repos bloqueados (excluidas + revisar)."""
    cruda = json.load(open(ruta or FICHAS, encoding="utf-8"))
    bloq = {str(k).strip().lower() for p in ("excluidas", "revisar") for k in (cruda.get(p) or {})}
    skills = [p for p in cruda.get("paquetes") or [] if isinstance(p, dict)
              and str(p.get("repo") or "").strip() and p.get("claude") == "skill"
              and str(p["repo"]).strip().lower() not in bloq]
    return skills, bloq

def leer_registro(ruta: Optional[str] = None) -> dict[str, str]:
    """{repo: ruta} del JSONL de clonados; líneas rotas o vacías se saltan."""
    try: filas = open(ruta or REGISTRO, encoding="utf-8").read().splitlines()
    except OSError: return {}
    salida: dict[str, str] = {}
    for linea in filas:
        try: fila = json.loads(linea)
        except ValueError: continue
        if isinstance(fila, dict) and fila.get("repo"): salida[str(fila["repo"])] = str(fila.get("ruta") or "")
    return salida

def ruta_clon(repo: str, registro: dict[str, str], base: str) -> str:
    """Ruta del clon: la del registro o `<base>/<dueño>__<repo>`."""
    repo = str(repo or "").strip()
    if registro.get(repo): return registro[repo]
    p = repo.split("/")
    return os.path.join(base, p[0] + "__" + "/".join(p[1:])) if len(p) >= 2 else os.path.join(base, repo)

def localizar_skills(raiz: str, nombre_repo: str) -> list[tuple[str, str]]:
    """[(nombre, ruta)] de cada carpeta con SKILL.md, ordenado por nombre."""
    raiz = os.path.abspath(raiz)
    if not os.path.isdir(raiz): return []
    hall: list[tuple[str, str]] = []
    for dirpath, dirnames, filenames in os.walk(raiz):
        dirnames[:] = sorted(d for d in dirnames if d not in _IGN)
        if "SKILL.md" in filenames:
            rel = os.path.relpath(dirpath, raiz)
            hall.append((nombre_repo if rel == "." else os.path.basename(dirpath), dirpath))
    return sorted(hall)

def planificar(skills: list[dict[str, Any]], bloqueados: set[str],
               registro: dict[str, str], casa: str, base: str) -> list[dict[str, Any]]:
    """Acciones {repo, nombre, ide, origen, destino} que habría que enlazar."""
    bloq = {str(b).strip().lower() for b in (bloqueados or set())}
    cand: list[dict[str, Any]] = []
    for ficha in skills or []:
        repo = str((ficha or {}).get("repo") or "").strip()
        if not repo or repo.lower() in bloq: continue
        for nombre, origen in localizar_skills(ruta_clon(repo, registro, base), repo.split("/")[-1]):
            cand.append({"repo": repo, "nombre": nombre, "origen": origen})
    vistos: dict[str, str] = {}  # colisión de nombre entre repos: «dueño-repo»
    for c in cand:
        if c["nombre"] in vistos and vistos[c["nombre"]] != c["repo"]:
            dueno = c["repo"].split("/")[0].strip()
            if dueno: c["nombre"] = dueno + "-" + c["nombre"]
        vistos[c["nombre"]] = c["repo"]
    plan = [{"repo": c["repo"], "nombre": c["nombre"], "ide": ide, "origen": c["origen"],
             "destino": os.path.join(casa, _CARP[ide], "skills", c["nombre"])}
            for c in cand for ide in IDES]
    return sorted(plan, key=lambda a: (a["nombre"], a["ide"]))

def aplicar(plan: list[dict[str, Any]]) -> dict[str, int]:
    """Crea los enlaces que falten; jamás pisa (omite y cuenta)."""
    creados = omitidos = 0
    for a in plan or []:
        destino, origen = str(a.get("destino") or ""), str(a.get("origen") or "")
        if not destino or not origen:
            print("  omitido (sin destino ni origen): %s" % destino); omitidos += 1; continue
        if os.path.lexists(destino):
            print("  omitido (ya existe): %s" % destino); omitidos += 1; continue
        try:
            os.makedirs(os.path.dirname(destino) or ".", exist_ok=True)
            os.symlink(origen, destino); creados += 1
        except OSError as exc:
            print("  omitido (error al enlazar %s): %s" % (destino, exc)); omitidos += 1
    return {"creados": creados, "omitidos": omitidos}

def main(argv: Any) -> int:
    """CLI: en seco por defecto; con --aplicar crea los enlaces sin pisar."""
    argv = list(argv or [])
    def valor(k: str, d: str) -> str:
        return argv[argv.index(k) + 1] if k in argv and argv.index(k) + 1 < len(argv) else d
    skills, bloq = cargar_fichas(valor("--fichas", FICHAS))
    plan = planificar(skills, bloq, leer_registro(valor("--registro", REGISTRO)),
                      valor("--casa", CASA), valor("--base", BASE))
    if "--aplicar" not in argv:
        print("EN SECO: %d enlaces (repo, skill → IDE), sin tocar nada:" % len(plan))
        for a in plan: print("  %s → %s (%s)" % (a["origen"], a["destino"], a["ide"]))
        print("Para crearlos: añade --aplicar"); return 0
    res = aplicar(plan)
    print("Aplicado: creados %d, omitidos %d (ya existían, sin pisar)" % (res["creados"], res["omitidos"]))
    return 0

if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
