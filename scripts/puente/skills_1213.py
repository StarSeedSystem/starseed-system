#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Skills 1213 en cada IDE (LIB1213D): lee candidatas de config/skills-candidatas-1213.json
y la política de config/skills-seleccion-1213.json; localiza cada skill por su 'ruta'
en el clonado y propone enlaces en ~/.claude/skills, ~/.agents/skills, ~/.codex/skills
y ~/.hermes/skills. En seco por defecto; con --aplicar crea los enlaces sin pisar jamás.
Nunca enlaza excluidas ni revisar. Obedece la política: repos pequeños (≤15 skills)
entran enteros; colecciones grandes solo lista blanca explícita por rol (máx 4 por rol
por colección, 60 nuevas por IDE total); prioridad: repos pequeños primero, luego
colecciones en orden declarado. CLI: skills_1213.py [--aplicar] [--espejo-mac] [--fichas R]
[--seleccion R] [--candidatas R] [--registro R] [--base R] [--casa R] [--rol R]"""
from __future__ import annotations
import json, os, sys, subprocess
from typing import Any, Optional

CASA = os.path.expanduser("~")
RAIZ = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
BASE = os.path.join(CASA, "StarSeed-almacen", "arsenal", "repos-1213")
SELECCION = os.path.join(RAIZ, "config", "skills-seleccion-1213.json")
CANDIDATAS = os.path.join(RAIZ, "config", "skills-candidatas-1213.json")
REGISTRO = os.path.join(BASE, "_clonado.jsonl")
IDES = ("claude", "agents", "codex", "hermes")
_CARP = {"claude": ".claude", "agents": ".agents", "codex": ".codex", "hermes": ".hermes"}
_IGN = {".git", "node_modules"}
_ROLES = ("escritor-codigo", "revisor", "director-audiovisual", "investigacion", "diseno", "hermes-por-canal")
_ESPEJO_DEST = os.path.join(CASA, ".starseed", "skills-1213")

def cargar_json(ruta: str) -> dict[str, Any]:
    try:
        with open(ruta, encoding="utf-8") as f:
            return json.load(f)
    except OSError:
        return {}

def cargar_seleccion(ruta: Optional[str] = None) -> dict[str, Any]:
    return cargar_json(ruta or SELECCION)

def cargar_candidatas(ruta: Optional[str] = None) -> dict[str, Any]:
    return cargar_json(ruta or CANDIDATAS)

def leer_registro(ruta: Optional[str] = None) -> dict[str, str]:
    try:
        filas = open(ruta or REGISTRO, encoding="utf-8").read().splitlines()
    except OSError:
        return {}
    salida: dict[str, str] = {}
    for linea in filas:
        try:
            fila = json.loads(linea)
        except ValueError:
            continue
        if isinstance(fila, dict) and fila.get("repo"):
            salida[str(fila["repo"])] = str(fila.get("ruta") or "")
    return salida

def ruta_clon(repo: str, registro: dict[str, str], base: str) -> str:
    repo = str(repo or "").strip()
    if registro.get(repo):
        return registro[repo]
    p = repo.split("/")
    return os.path.join(base, p[0] + "__" + "/".join(p[1:])) if len(p) >= 2 else os.path.join(base, repo)

def localizar_skills(raiz: str, nombre_repo: str) -> list[tuple[str, str]]:
    raiz = os.path.abspath(raiz)
    if not os.path.isdir(raiz):
        return []
    hall: list[tuple[str, str]] = []
    for dirpath, dirnames, filenames in os.walk(raiz):
        dirnames[:] = sorted(d for d in dirnames if d not in _IGN)
        if "SKILL.md" in filenames:
            rel = os.path.relpath(dirpath, raiz)
            hall.append((nombre_repo if rel == "." else os.path.basename(dirpath), dirpath))
    return sorted(hall)

def build_candidatas_index(candidatas: dict[str, Any]) -> dict[str, dict[str, dict[str, str]]]:
    """{repo: {rol: {nombre_skill: ruta}}}"""
    idx: dict[str, dict[str, dict[str, str]]] = {}
    for repo, data in candidatas.get("colecciones", {}).items():
        repo_idx: dict[str, dict[str, str]] = {}
        for rol, skills in data.get("candidatas_por_rol", {}).items():
            rol_idx: dict[str, str] = {}
            for s in skills:
                rol_idx[s["nombre"]] = s["ruta"]
            repo_idx[rol] = rol_idx
        idx[repo] = repo_idx
    return idx

def planificar(
    seleccion: dict[str, Any],
    candidatas_idx: dict[str, dict[str, dict[str, str]]],
    registro: dict[str, str],
    casa: str,
    base: str,
    rol: Optional[str] = None,
) -> list[dict[str, Any]]:
    """Acciones {repo, nombre, ide, origen, destino, ruta_relativa} que habría que enlazar."""
    repos_pequenos = set(seleccion.get("repos_pequenos_enteros", []))
    colecciones = seleccion.get("colecciones_grandes", {})
    excluidos_dup = set(seleccion.get("excluidos_duplicados", []))
    max_por_coleccion = seleccion.get("limites", {}).get("max_skills_por_coleccion_grande", 4)
    max_por_ide = seleccion.get("limites", {}).get("max_skills_nuevas_por_ide", 60)

    cand: list[dict[str, Any]] = []
    colecciones_orden = list(colecciones.keys())

    # 1. Repos pequeños (≤15) - entran enteros, prioridad alta
    for repo in repos_pequenos:
        if repo.lower() in excluidos_dup:
            continue
        clon_path = ruta_clon(repo, registro, base)
        habilidades = localizar_skills(clon_path, repo.split("/")[-1])
        for nombre, origen in habilidades:
            # Calcular ruta relativa desde la raíz del clon
            ruta_rel = os.path.relpath(origen, clon_path)
            if ruta_rel == ".":
                ruta_rel = ""
            cand.append({"repo": repo, "nombre": nombre, "origen": origen, "prioridad": 0, "ruta_rel": ruta_rel})

    # 2. Colecciones grandes - solo lista blanca, en orden declarado
    for prio, repo in enumerate(colecciones_orden, start=1):
        if repo.lower() in excluidos_dup:
            continue
        coleccion = colecciones[repo]
        lista_blanca = coleccion.get("lista_blanca", {})
        repo_idx = candidatas_idx.get(repo, {})
        for r in (_ROLES if not rol else [rol]):
            if r not in lista_blanca:
                continue
            for skill_nombre in lista_blanca[r][:max_por_coleccion]:
                ruta_rel = repo_idx.get(r, {}).get(skill_nombre, "")
                if not ruta_rel:
                    continue
                origen = os.path.join(ruta_clon(repo, registro, base), ruta_rel)
                if not os.path.isdir(origen):
                    continue
                cand.append({
                    "repo": repo, "nombre": skill_nombre, "origen": origen,
                    "prioridad": prio, "ruta_rel": ruta_rel
                })

    # Desambiguar colisiones de nombre (mismo nombre en distintos repos)
    vistos: dict[str, str] = {}
    for c in cand:
        if c["nombre"] in vistos and vistos[c["nombre"]] != c["repo"]:
            dueno = c["repo"].split("/")[0].strip()
            if dueno:
                c["nombre"] = dueno + "-" + c["nombre"]
        vistos[c["nombre"]] = c["repo"]

    # Aplicar límite por IDE por prioridad (no alfabético)
    plan: list[dict[str, Any]] = []
    conteo_ide: dict[str, int] = {ide: 0 for ide in IDES}
    for c in sorted(cand, key=lambda x: (x["prioridad"], x["nombre"])):
        for ide in IDES:
            if conteo_ide[ide] >= max_por_ide:
                continue
            plan.append({
                "repo": c["repo"], "nombre": c["nombre"], "ide": ide,
                "origen": c["origen"],
                "destino": os.path.join(casa, _CARP[ide], "skills", c["nombre"]),
                "ruta_rel": c.get("ruta_rel", ""),
                "prioridad": c["prioridad"]
            })
            conteo_ide[ide] += 1
    return sorted(plan, key=lambda a: (a["prioridad"], a["nombre"], a["ide"]))

def aplicar(plan: list[dict[str, Any]]) -> dict[str, int]:
    creados = omitidos = 0
    for a in plan or []:
        destino, origen = str(a.get("destino") or ""), str(a.get("origen") or "")
        if not destino or not origen:
            print("  omitido (sin destino ni origen): %s" % destino)
            omitidos += 1
            continue
        if os.path.lexists(destino):
            print("  omitido (ya existe): %s" % destino)
            omitidos += 1
            continue
        try:
            os.makedirs(os.path.dirname(destino) or ".", exist_ok=True)
            os.symlink(origen, destino)
            creados += 1
        except OSError as exc:
            print("  omitido (error al enlazar %s): %s" % (destino, exc))
            omitidos += 1
    return {"creados": creados, "omitidos": omitidos}

def espejo_mac(plan: list[dict[str, Any]], aplicar: bool = False) -> list[str]:
    """Genera (o ejecuta) órdenes rsync para espejar skills seleccionadas a ~/.starseed/skills-1213/."""
    ordenes: list[str] = []
    for a in plan:
        repo = a["repo"]
        ruta_rel = a.get("ruta_rel", "")
        if not ruta_rel:
            continue
        origen = a["origen"]
        p = repo.split("/")
        dueño = p[0] if len(p) >= 2 else "desconocido"
        nombre_repo = "/".join(p[1:]) if len(p) >= 2 else repo
        dest_dir = os.path.join(_ESPEJO_DEST, dueño + "__" + nombre_repo)
        # rsync -a --delete origen/ dest_dir/
        cmd = ["rsync", "-a"]
        if aplicar:
            cmd.append("--delete")
        else:
            cmd.append("--dry-run")
        cmd.extend([origen.rstrip("/") + "/", dest_dir.rstrip("/") + "/"])
        ordenes.append(" ".join(cmd))
    return ordenes

def imprimir_informe(plan: list[dict[str, Any]], seleccion: dict[str, Any]) -> None:
    from collections import Counter
    por_ide = Counter(a["ide"] for a in plan)
    por_repo = Counter(a["repo"] for a in plan)
    print("\n=== INFORME DE SELECCIÓN ===")
    print("Por IDE:")
    for ide in IDES:
        print("  %s: %d skills" % (ide, por_ide.get(ide, 0)))
    print("Por repo:")
    for repo, cnt in sorted(por_repo.items(), key=lambda x: -x[1]):
        tipo = "pequeño" if repo in seleccion.get("repos_pequenos_enteros", []) else "colección"
        print("  %s (%s): %d skills" % (repo, tipo, cnt))
    print("Total skills únicos: %d" % len({a["nombre"] for a in plan}))
    print("Límite por IDE: %d" % seleccion.get("limites", {}).get("max_skills_nuevas_por_ide", 60))

def main(argv: Any) -> int:
    argv = list(argv or [])
    def valor(k: str, d: Optional[str] = None) -> Optional[str]:
        return argv[argv.index(k) + 1] if k in argv and argv.index(k) + 1 < len(argv) else d

    seleccion = cargar_seleccion(valor("--seleccion", SELECCION))
    candidatas = cargar_candidatas(valor("--candidatas", CANDIDATAS))
    candidatas_idx = build_candidatas_index(candidatas)
    rol = valor("--rol", None)
    if rol and rol not in _ROLES:
        print("Rol inválido: %s. Roles válidos: %s" % (rol, ", ".join(_ROLES)))
        return 1

    registro = leer_registro(valor("--registro", REGISTRO))
    plan = planificar(seleccion, candidatas_idx, registro,
                      valor("--casa", CASA) or CASA, valor("--base", BASE) or BASE, rol)

    if "--espejo-mac" in argv:
        ordenes = espejo_mac(plan, aplicar="--aplicar" in argv)
        print("Órdenes rsync para espejo Mac (%s):" % ("APLICAR" if "--aplicar" in argv else "SECO"))
        for cmd in ordenes:
            print("  %s" % cmd)
        if "--aplicar" in argv:
            for cmd in ordenes:
                subprocess.run(cmd, shell=True, check=False)
        return 0

    if "--aplicar" not in argv and "--espejo-mac" not in argv:
        print("EN SECO: %d enlaces (repo, skill → IDE), sin tocar nada:" % len(plan))
        for a in plan:
            print("  %s → %s (%s)" % (a["origen"], a["destino"], a["ide"]))
        print("Para crearlos: añade --aplicar")
        print("Para espejo Mac: añade --espejo-mac [--aplicar]")
        if rol:
            print("Filtrado por rol: %s" % rol)
        imprimir_informe(plan, seleccion)
        return 0

    res = aplicar(plan)
    print("Aplicado: creados %d, omitidos %d (ya existían, sin pisar)" % (res["creados"], res["omitidos"]))
    imprimir_informe(plan, seleccion)
    return 0

if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))