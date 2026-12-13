#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Skills 1213 en cada IDE (LIB1213D): lee `_clonado.jsonl` de la Maggabox y las
fichas con `claude: "skill"` de `config/repos-libreria-1213.json`; localiza cada
carpeta con SKILL.md en su clon y propone los enlaces en `~/.claude/skills`,
`~/.agents/skills`, `~/.codex/skills` y `~/.hermes/skills`. En seco por
defecto; con `--aplicar` crea los enlaces sin pisar jamás. Nunca enlaza
`excluidas` ni `revisar`. Obedece la política de `config/skills-seleccion-1213.json`:
repos pequeños (≤15 skills) entran enteros; colecciones grandes solo lista blanca
explícita por rol (máx 12 por colección, 60 nuevas por IDE total); excluidas/revisar
nunca; choque de nombre se salta; mattpocock/skills ya es plugin, no duplicar.
CLI: skills_1213.py [--aplicar] [--fichas R] [--registro R] [--base R] [--casa R] [--rol R] [--espejo-mac]"""
from __future__ import annotations
import json, os, sys, subprocess, shlex
from typing import Any, Optional

CASA = os.path.expanduser("~")
RAIZ = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
BASE = os.path.join(CASA, "StarSeed-almacen", "arsenal", "repos-1213")
FICHAS = os.path.join(RAIZ, "config", "repos-libreria-1213.json")
SELECCION = os.path.join(RAIZ, "config", "skills-seleccion-1213.json")
REGISTRO = os.path.join(BASE, "_clonado.jsonl")
IDES = ("claude", "agents", "codex", "hermes")
_CARP = {"claude": ".claude", "agents": ".agents", "codex": ".codex", "hermes": ".hermes"}
_IGN = {".git", "node_modules"}
_ROLES = ("escritor-codigo", "revisor", "director-audiovisual", "investigacion", "diseno", "hermes-por-canal")
ESPEJO_BASE = os.path.join(CASA, ".starseed", "skills-1213")

def cargar_seleccion(ruta: Optional[str] = None) -> dict[str, Any]:
    """Carga la política de selección desde config/skills-seleccion-1213.json."""
    try:
        with open(ruta or SELECCION, encoding="utf-8") as f:
            return json.load(f)
    except OSError:
        return {}

def cargar_fichas(ruta: Optional[str] = None) -> tuple[list[dict[str, Any]], set[str]]:
    """Fichas `claude == "skill"` y repos bloqueados (excluidas + revisar)."""
    cruda = json.load(open(ruta or FICHAS, encoding="utf-8"))
    bloq = {str(k).strip().lower() for p in ("excluidas", "revisar") for k in (cruda.get(p) or {})}
    skills = [p for p in cruda.get("paquetes") or [] if isinstance(p, dict)
              and str(p.get("repo") or "").strip() and p.get("claude") == "skill"
              and str(p["repo"]).strip().lower() not in bloq]
    return skills, bloq

def filtrar_por_politica(skills: list[dict[str, Any]], seleccion: dict[str, Any]) -> list[dict[str, Any]]:
    """Filtra skills según la política: repos pequeños enteros, colecciones grandes solo lista blanca.
    Repos grandes no listados en colecciones_grandes aportan 0."""
    if not seleccion:
        return skills
    repos_pequenos = set(seleccion.get("repos_pequenos_enteros", []))
    colecciones = seleccion.get("colecciones_grandes", {})
    excluidos_dup = set(seleccion.get("excluidos_duplicados", []))

    resultado: list[dict[str, Any]] = []
    for ficha in skills:
        repo = str(ficha.get("repo") or "").strip()
        if not repo or repo.lower() in excluidos_dup:
            continue
        if repo in repos_pequenos:
            resultado.append(ficha)
            continue
        if repo in colecciones:
            resultado.append(ficha)
            continue
        # Repos no clasificados (grandes sin estar en colecciones_grandes): aportan 0
        continue
    return resultado

def leer_registro(ruta: Optional[str] = None) -> dict[str, str]:
    """{repo: ruta} del JSONL de clonados; líneas rotas o vacías se saltan."""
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
    """Ruta del clon: la del registro o `<base>/<dueño>__<repo>`."""
    repo = str(repo or "").strip()
    if registro.get(repo):
        return registro[repo]
    p = repo.split("/")
    return os.path.join(base, p[0] + "__" + "/".join(p[1:])) if len(p) >= 2 else os.path.join(base, repo)

def localizar_skills(raiz: str, nombre_repo: str) -> list[tuple[str, str]]:
    """[(nombre, ruta)] de cada carpeta con SKILL.md, ordenado por nombre."""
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

def planificar(skills: list[dict[str, Any]], bloqueados: set[str],
               registro: dict[str, str], casa: str, base: str,
               seleccion: dict[str, Any], rol: Optional[str] = None,
               candidatas: Optional[dict[str, Any]] = None) -> list[dict[str, Any]]:
    """Acciones {repo, nombre, ide, origen, destino} que habría que enlazar, filtradas por política.
    Prioridad: repos pequeños primero, luego colecciones en orden de roles.
    En colecciones usa la 'ruta' de candidatas para enlazar la carpeta correcta."""
    bloq = {str(b).strip().lower() for b in (bloqueados or set())}
    repos_pequenos = set(seleccion.get("repos_pequenos_enteros", []))
    colecciones = seleccion.get("colecciones_grandes", {})
    excluidos_dup = set(seleccion.get("excluidos_duplicados", []))
    max_por_coleccion = seleccion.get("limites", {}).get("max_skills_por_coleccion_grande", 12)
    max_por_ide = seleccion.get("limites", {}).get("max_skills_nuevas_por_ide", 60)

    # Candidatas por repo y rol para resolver 'ruta'
    cand_por_repo_rol: dict[str, dict[str, list[dict[str, str]]]] = {}
    if candidatas:
        for repo_key, data in candidatas.get("colecciones", {}).items():
            cand_por_repo_rol[repo_key] = data.get("candidatas_por_rol", {})

    # Separar por tipo para prioridad: pequeños primero
    pequeños: list[dict[str, Any]] = []
    grandes: list[dict[str, Any]] = []
    for ficha in skills or []:
        repo = str((ficha or {}).get("repo") or "").strip()
        if not repo or repo.lower() in bloq or repo.lower() in excluidos_dup:
            continue
        if repo in repos_pequenos:
            pequeños.append(ficha)
        elif repo in colecciones:
            grandes.append(ficha)

    # Orden dentro de colecciones: por orden de roles en _ROLES
    def orden_coleccion(f):
        repo = f.get("repo", "")
        return _ROLES.index(rol) if rol and rol in _ROLES else 0

    cand: list[dict[str, Any]] = []
    # 1. Repos pequeños enteros
    for ficha in pequeños:
        repo = ficha["repo"]
        habilidades = localizar_skills(ruta_clon(repo, registro, base), repo.split("/")[-1])
        for nombre, origen in habilidades:
            cand.append({"repo": repo, "nombre": nombre, "origen": origen, "prioridad": 0})

    # 2. Colecciones grandes por rol (lista blanca)
    for ficha in sorted(grandes, key=orden_coleccion):
        repo = ficha["repo"]
        coleccion = colecciones[repo]
        lista_blanca = coleccion.get("lista_blanca", {})
        permitidos = set()
        if rol and rol in lista_blanca:
            permitidos.update(lista_blanca[rol][:max_por_coleccion])
        else:
            for r in _ROLES:
                permitidos.update(lista_blanca.get(r, [])[:max_por_coleccion])

        # Resolver ruta real desde candidatas
        rutas_candidatas = {}
        if repo in cand_por_repo_rol and rol and rol in cand_por_repo_rol[repo]:
            for c in cand_por_repo_rol[repo][rol]:
                rutas_candidatas[c["nombre"]] = c["ruta"]

        habilidades = localizar_skills(ruta_clon(repo, registro, base), repo.split("/")[-1])
        for nombre, origen in habilidades:
            if nombre in permitidos:
                # Usar ruta de candidatas si existe para desambiguar subcarpetas
                origen_final = origen
                if nombre in rutas_candidatas:
                    # Buscar la carpeta que coincida con la ruta relativa de candidatas
                    ruta_esperada = rutas_candidatas[nombre]
                    for n, o in habilidades:
                        if n == nombre and o.endswith(ruta_esperada):
                            origen_final = o
                            break
                cand.append({"repo": repo, "nombre": nombre, "origen": origen_final, "prioridad": 1})

    # Desambiguar colisiones de nombre
    vistos: dict[str, str] = {}
    for c in cand:
        if c["nombre"] in vistos and vistos[c["nombre"]] != c["repo"]:
            dueno = c["repo"].split("/")[0].strip()
            if dueno:
                c["nombre"] = dueno + "-" + c["nombre"]
        vistos[c["nombre"]] = c["repo"]

    # Aplicar límite por IDE (orden: prioridad 0 primero, luego 1, luego por nombre)
    plan: list[dict[str, Any]] = []
    conteo_ide: dict[str, int] = {ide: 0 for ide in IDES}
    for c in sorted(cand, key=lambda x: (x["prioridad"], x["nombre"])):
        for ide in IDES:
            if conteo_ide[ide] >= max_por_ide:
                continue
            plan.append({"repo": c["repo"], "nombre": c["nombre"], "ide": ide,
                         "origen": c["origen"],
                         "destino": os.path.join(casa, _CARP[ide], "skills", c["nombre"])})
            conteo_ide[ide] += 1
    return sorted(plan, key=lambda a: (a["nombre"], a["ide"]))

def espejo_mac(plan: list[dict[str, Any]], aplicar: bool = False) -> list[str]:
    """Genera (o ejecuta) órdenes rsync para copiar skills elegidas a ~/.starseed/skills-1213/<dueño>__<repo>/<skill>."""
    ordenes: list[str] = []
    for a in plan:
        repo = a["repo"]
        nombre = a["nombre"]
        origen = a["origen"]
        p = repo.split("/")
        dueño = p[0] if len(p) >= 2 else "desconocido"
        repo_name = "/".join(p[1:]) if len(p) >= 2 else repo
        destino = os.path.join(ESPEJO_BASE, f"{dueño}__{repo_name}", nombre)
        cmd = f"rsync -a --delete {shlex.quote(origen)}/ {shlex.quote(destino)}/"
        ordenes.append(cmd)
        if aplicar:
            os.makedirs(os.path.dirname(destino), exist_ok=True)
            subprocess.run(cmd, shell=True, check=False)
    return ordenes

def aplicar(plan: list[dict[str, Any]]) -> dict[str, int]:
    """Crea los enlaces que falten; jamás pisa (omite y cuenta)."""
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

def imprimir_informe(plan: list[dict[str, Any]]) -> None:
    """Imprime resumen: cuántas entran por IDE y por repo."""
    por_ide: dict[str, int] = {ide: 0 for ide in IDES}
    por_repo: dict[str, int] = {}
    for a in plan:
        por_ide[a["ide"]] = por_ide.get(a["ide"], 0) + 1
        por_repo[a["repo"]] = por_repo.get(a["repo"], 0) + 1
    print("\n=== INFORME ===")
    for ide in IDES:
        print(f"  IDE {ide}: {por_ide[ide]} skills")
    print("  Por repo:")
    for repo, cnt in sorted(por_repo.items(), key=lambda x: (-x[1], x[0])):
        print(f"    {repo}: {cnt}")
    print(f"  Total enlaces: {len(plan)}")

def main(argv: Any) -> int:
    """CLI: en seco por defecto; con --aplicar crea los enlaces sin pisar.
    --espejo-mac: lista (o ejecuta con --aplicar) rsync al espejo de la Mac."""
    argv = list(argv or [])
    def valor(k: str, d: Optional[str]) -> Optional[str]:
        return argv[argv.index(k) + 1] if k in argv and argv.index(k) + 1 < len(argv) else d
    skills, bloq = cargar_fichas(valor("--fichas", FICHAS) or FICHAS)
    seleccion = cargar_seleccion(valor("--seleccion", SELECCION) or SELECCION)
    rol = valor("--rol", None)
    if rol and rol not in _ROLES:
        print("Rol inválido: %s. Roles válidos: %s" % (rol, ", ".join(_ROLES)))
        return 1
    espejo = "--espejo-mac" in argv
    aplicar_flag = "--aplicar" in argv

    # Cargar candidatas para resolver rutas en colecciones
    candidatas = {}
    try:
        with open(os.path.join(RAIZ, "config", "skills-candidatas-1213.json"), encoding="utf-8") as f:
            candidatas = json.load(f)
    except OSError:
        pass

    skills_filtrados = filtrar_por_politica(skills, seleccion)
    plan = planificar(skills_filtrados, bloq, leer_registro(valor("--registro", REGISTRO)),
                      valor("--casa", CASA) or CASA, valor("--base", BASE) or BASE, seleccion, rol, candidatas)

    if not aplicar_flag and not espejo:
        print("EN SECO: %d enlaces (repo, skill → IDE), sin tocar nada:" % len(plan))
        for a in plan:
            print("  %s → %s (%s)" % (a["origen"], a["destino"], a["ide"]))
        print("Para crearlos: añade --aplicar")
        if espejo:
            print("Para espejo Mac: añade --espejo-mac (con --aplicar ejecuta rsync)")
        if rol:
            print("Filtrado por rol: %s" % rol)
        imprimir_informe(plan)
        return 0

    if espejo:
        print("=== ESPEJO MAC (rsync) ===")
        ordenes = espejo_mac(plan, aplicar=aplicar_flag)
        for cmd in ordenes:
            print("  " + cmd)
        if not aplicar_flag:
            print("Para ejecutar: añade --aplicar")
        print()

    if aplicar_flag:
        res = aplicar(plan)
        print("Aplicado: creados %d, omitidos %d (ya existían, sin pisar)" % (res["creados"], res["omitidos"]))

    imprimir_informe(plan)
    return 0

if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))