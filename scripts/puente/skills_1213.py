#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Skills 1213 en cada IDE (LIB1213D): lee la política de config/skills-seleccion-1213.json
y las candidatas de config/skills-candidatas-1213.json; localiza cada carpeta con SKILL.md
en su clon y propone los enlaces en ~/.claude/skills, ~/.agents/skills, ~/.codex/skills
y ~/.hermes/skills. En seco por defecto; con --aplicar crea los enlaces sin pisar jamás.
Nunca enlaza excluidas ni revisar. Obedece la política:
- repos pequeños (≤15 skills) entran enteros
- colecciones grandes solo lista blanca explícita por rol (máx 4 por colección por rol)
- tope 60 skills nuevas por IDE, prioridad: repos pequeños primero, luego colecciones en orden de roles
- en colecciones se enlaza la "ruta" de candidatas (hay nombres repetidos en subcarpetas)
- choque de nombre se salta; mattpocock/skills ya es plugin, no duplicar
- --espejo-mac: lista rsync a ~/.starseed/skills-1213/<dueño>__<repo>/<skill> y enlaza desde ahí
CLI: skills_1213.py [--aplicar] [--espejo-mac] [--rol R] [--fichas R] [--seleccion R] [--candidatas R] [--registro R] [--base R] [--casa R]"""
from __future__ import annotations
import json, os, sys, subprocess
from typing import Any, Optional

CASA = os.path.expanduser("~")
RAIZ = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
BASE = os.path.join(CASA, "StarSeed-almacen", "arsenal", "repos-1213")
FICHAS = os.path.join(RAIZ, "config", "repos-libreria-1213.json")
SELECCION = os.path.join(RAIZ, "config", "skills-seleccion-1213.json")
CANDIDATAS = os.path.join(RAIZ, "config", "skills-candidatas-1213.json")
REGISTRO = os.path.join(BASE, "_clonado.jsonl")
IDES = ("claude", "agents", "codex", "hermes")
_CARP = {"claude": ".claude", "agents": ".agents", "codex": ".codex", "hermes": ".hermes"}
_IGN = {".git", "node_modules"}
_ROLES = ("escritor-codigo", "revisor", "director-audiovisual", "investigacion", "diseno", "hermes-por-canal")
def _espejo_base(casa: str) -> str:
    return os.path.join(casa, ".starseed", "skills-1213")


def cargar_seleccion(ruta: Optional[str] = None) -> dict[str, Any]:
    """Carga la política de selección desde config/skills-seleccion-1213.json."""
    try:
        with open(ruta or SELECCION, encoding="utf-8") as f:
            return json.load(f)
    except OSError:
        return {}


def cargar_candidatas(ruta: Optional[str] = None) -> dict[str, Any]:
    """Carga las skills candidatas desde config/skills-candidatas-1213.json."""
    try:
        with open(ruta or CANDIDATAS, encoding="utf-8") as f:
            return json.load(f)
    except OSError:
        return {"colecciones": {}}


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


def _indice_candidatas_por_repo_rol(candidatas: dict[str, Any]) -> dict[str, dict[str, list[dict[str, Any]]]]:
    """Construye {repo: {rol: [candidatas...]}} desde candidatas.colecciones."""
    idx: dict[str, dict[str, list[dict[str, Any]]]] = {}
    for repo, data in candidatas.get("colecciones", {}).items():
        idx[repo] = {}
        for rol, lista in data.get("candidatas_por_rol", {}).items():
            idx[repo][rol] = lista
    return idx


def _skills_repo_pequeno(repo: str, registro: dict[str, str], base: str) -> list[tuple[str, str]]:
    """Devuelve todas las skills de un repo pequeño (≤15)."""
    return localizar_skills(ruta_clon(repo, registro, base), repo.split("/")[-1])


def _skills_coleccion_grande(
    repo: str,
    rol: str,
    seleccion: dict[str, Any],
    candidatas_idx: dict[str, dict[str, list[dict[str, Any]]]],
    registro: dict[str, str],
    base: str
) -> list[tuple[str, str, str]]:
    """Devuelve [(nombre, ruta_origen, ruta_candidata)] para skills en lista blanca de la colección.
    Usa la "ruta" de candidatas para resolver colisiones de nombre en subcarpetas."""
    coleccion = seleccion.get("colecciones_grandes", {}).get(repo, {})
    lista_blanca = coleccion.get("lista_blanca", {}).get(rol, [])
    max_por_coleccion = seleccion.get("limites", {}).get("max_skills_por_coleccion_grande", 4)
    permitidos = set(lista_blanca[:max_por_coleccion])
    
    # Mapea nombre -> ruta_candidata desde candidatas
    ruta_por_nombre: dict[str, str] = {}
    for c in candidatas_idx.get(repo, {}).get(rol, []):
        nombre = c.get("nombre")
        ruta = c.get("ruta")
        if nombre and ruta and nombre in permitidos:
            ruta_por_nombre[nombre] = ruta
    
    # Localiza en el clon usando la ruta relativa de candidatas
    clon = ruta_clon(repo, registro, base)
    resultado: list[tuple[str, str, str]] = []
    for nombre, ruta_rel in ruta_por_nombre.items():
        origen = os.path.join(clon, ruta_rel)
        if os.path.isdir(origen) and os.path.exists(os.path.join(origen, "SKILL.md")):
            resultado.append((nombre, origen, ruta_rel))
        else:
            # Fallback: busca por nombre en el clon
            for n, o in localizar_skills(clon, repo.split("/")[-1]):
                if n == nombre:
                    resultado.append((nombre, o, ruta_rel))
                    break
    return resultado


def planificar(
    skills: list[dict[str, Any]],
    bloqueados: set[str],
    registro: dict[str, str],
    casa: str,
    base: str,
    seleccion: dict[str, Any],
    candidatas: dict[str, Any],
    rol: Optional[str] = None,
    espejo_mac: bool = False
) -> tuple[list[dict[str, Any]], dict[str, int], dict[str, int]]:
    """Planifica enlaces: repos pequeños primero, luego colecciones por orden de roles.
    Devuelve (plan, conteo_por_ide, conteo_por_repo)."""
    bloq = {str(b).strip().lower() for b in (bloqueados or set())}
    repos_pequenos = set(seleccion.get("repos_pequenos_enteros", []))
    colecciones = seleccion.get("colecciones_grandes", {})
    excluidos_dup = set(seleccion.get("excluidos_duplicados", []))
    max_por_ide = seleccion.get("limites", {}).get("max_skills_nuevas_por_ide", 60)
    
    candidatas_idx = _indice_candidatas_por_repo_rol(candidatas)
    
    # Separa skills por tipo
    skills_pequenos: list[dict[str, Any]] = []
    skills_colecciones: list[dict[str, Any]] = []
    for ficha in skills or []:
        repo = str((ficha or {}).get("repo") or "").strip()
        if not repo or repo.lower() in bloq or repo.lower() in excluidos_dup:
            continue
        if repo in repos_pequenos:
            skills_pequenos.append(ficha)
        elif repo in colecciones:
            skills_colecciones.append(ficha)
        # Repos no clasificados (>15 y no en colecciones) NO aportan nada
    
    # Candidatos: (prioridad, repo, nombre, origen, ruta_candidata)
    # prioridad: 0 = repo pequeño, 1 = colección (orden por rol)
    candidatos: list[tuple[int, str, str, str, str]] = []
    
    # 1. Repos pequeños (prioridad 0)
    for ficha in skills_pequenos:
        repo = str(ficha.get("repo") or "").strip()
        for nombre, origen in _skills_repo_pequeno(repo, registro, base):
            candidatos.append((0, repo, nombre, origen, ""))
    
    # 2. Colecciones grandes por orden de roles (prioridad 1 + índice de rol)
    if rol and rol in _ROLES:
        roles_orden = [rol]
    else:
        roles_orden = list(_ROLES)
    
    for i_rol, r in enumerate(roles_orden):
        for ficha in skills_colecciones:
            repo = str(ficha.get("repo") or "").strip()
            for nombre, origen, ruta_cand in _skills_coleccion_grande(repo, r, seleccion, candidatas_idx, registro, base):
                candidatos.append((1 + i_rol, repo, nombre, origen, ruta_cand))
    
    # Desambiguar colisiones de nombre (mantiene el primero por prioridad)
    vistos: dict[str, tuple[int, str]] = {}
    candidatos_unicos: list[tuple[int, str, str, str, str]] = []
    for prio, repo, nombre, origen, ruta_cand in sorted(candidatos, key=lambda x: (x[0], x[1], x[2])):
        if nombre in vistos:
            continue  # Salta choque de nombre
        vistos[nombre] = (prio, repo)
        candidatos_unicos.append((prio, repo, nombre, origen, ruta_cand))
    
    # Aplicar límite por IDE (60) llenando por prioridad
    plan: list[dict[str, Any]] = []
    conteo_ide: dict[str, int] = {ide: 0 for ide in IDES}
    conteo_repo: dict[str, int] = {}
    
    for prio, repo, nombre, origen, ruta_cand in candidatos_unicos:
        for ide in IDES:
            if conteo_ide[ide] >= max_por_ide:
                continue
            # Determina destino
            if espejo_mac:
                # ~/.starseed/skills-1213/<dueño>__<repo>/<skill>
                dueño = repo.split("/")[0]
                destino_base = os.path.join(_espejo_base(casa), f"{dueño}__{repo.split('/')[-1]}")
                if ruta_cand:
                    # Usa el último componente de la ruta candidata como nombre de carpeta
                    skill_dir = os.path.basename(os.path.normpath(ruta_cand))
                else:
                    skill_dir = nombre
                origen_final = os.path.join(destino_base, skill_dir)  # Espejo (origen del symlink)
                destino = os.path.join(casa, _CARP[ide], "skills", nombre)  # Carpeta IDE (destino del symlink)
            else:
                destino = os.path.join(casa, _CARP[ide], "skills", nombre)
                origen_final = origen
            
            plan.append({
                "repo": repo,
                "nombre": nombre,
                "ide": ide,
                "origen": origen_final,
                "origen_clon": origen,
                "destino": destino,
                "ruta_candidata": ruta_cand,
                "prioridad": prio
            })
            conteo_ide[ide] += 1
            conteo_repo[repo] = conteo_repo.get(repo, 0) + 1
    
    return sorted(plan, key=lambda a: (a["prioridad"], a["nombre"], a["ide"])), conteo_ide, conteo_repo


def _rsync_espejo_mac(plan: list[dict[str, Any]], base: str, registro: dict[str, str], aplicar: bool, casa: str) -> list[str]:
    """Genera (o ejecuta) comandos rsync para espejo en ~/.starseed/skills-1213/."""
    ordenes: list[str] = []
    vistos: set[str] = set()
    for a in plan:
        repo = a["repo"]
        origen_clon = a.get("origen_clon") or ""
        if not origen_clon:
            continue
        clave = f"{repo}|{origen_clon}"
        if clave in vistos:
            continue
        vistos.add(clave)
        
        dueño = repo.split("/")[0]
        nombre_repo = repo.split("/")[-1]
        # Para colecciones, usa el último componente de ruta_candidata; para repos pequeños, usa nombre
        ruta_cand = a.get("ruta_candidata") or ""
        if ruta_cand:
            skill_dir = os.path.basename(os.path.normpath(ruta_cand))
        else:
            skill_dir = a["nombre"]
        destino = os.path.join(_espejo_base(casa), f"{dueño}__{nombre_repo}", skill_dir)
        
        if not os.path.isdir(origen_clon):
            continue
        
        cmd = f"rsync -a --delete '{origen_clon}/' '{destino}/'"
        ordenes.append(cmd)
        if aplicar:
            os.makedirs(os.path.dirname(destino), exist_ok=True)
            subprocess.run(cmd, shell=True, check=False)
    return ordenes


def aplicar(plan: list[dict[str, Any]], espejo_mac: bool = False) -> dict[str, int]:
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


def _imprimir_informe(conteo_ide: dict[str, int], conteo_repo: dict[str, int], plan: list[dict[str, Any]]) -> None:
    """Imprime informe final con totales por IDE y por repo."""
    print("\n=== INFORME DE SELECCIÓN ===")
    print("Por IDE:")
    for ide in IDES:
        print(f"  {ide}: {conteo_ide.get(ide, 0)} skills")
    print("\nPor repositorio:")
    for repo, count in sorted(conteo_repo.items(), key=lambda x: -x[1]):
        print(f"  {repo}: {count} skills")
    print(f"\nTotal skills únicas: {len({a['nombre'] for a in plan})}")
    print(f"Total enlaces planificados: {len(plan)}")


def main(argv: Any) -> int:
    argv = list(argv or [])
    
    def valor(k: str, d: Optional[str] = None) -> Optional[str]:
        return argv[argv.index(k) + 1] if k in argv and argv.index(k) + 1 < len(argv) else d
    
    aplicar_flag = "--aplicar" in argv
    espejo_mac = "--espejo-mac" in argv
    
    skills, bloq = cargar_fichas(valor("--fichas", FICHAS) or FICHAS)
    seleccion = cargar_seleccion(valor("--seleccion", SELECCION) or SELECCION)
    candidatas = cargar_candidatas(valor("--candidatas", CANDIDATAS) or CANDIDATAS)
    rol = valor("--rol")
    if rol and rol not in _ROLES:
        print("Rol inválido: %s. Roles válidos: %s" % (rol, ", ".join(_ROLES)))
        return 1
    
    skills_filtrados = skills  # El filtrado real se hace en planificar
    casa_val = valor("--casa") or CASA
    base_val = valor("--base") or BASE
    registro_val = valor("--registro") or REGISTRO
    
    plan, conteo_ide, conteo_repo = planificar(
        skills_filtrados, bloq, leer_registro(registro_val),
        casa_val, base_val, seleccion, candidatas, rol, espejo_mac
    )
    
    if espejo_mac:
        print("=== ESPEJO MAC (rsync a ~/.starseed/skills-1213/) ===")
        ordenes = _rsync_espejo_mac(plan, base_val, leer_registro(registro_val), aplicar_flag, casa_val)
        for cmd in ordenes:
            print(cmd)
        if not aplicar_flag:
            print("\nEn seco. Añade --aplicar para ejecutar rsync y crear enlaces.")
            _imprimir_informe(conteo_ide, conteo_repo, plan)
            return 0
    
    if not aplicar_flag:
        print("EN SECO: %d enlaces (repo, skill → IDE), sin tocar nada:" % len(plan))
        for a in plan:
            prio = "pequeño" if a["prioridad"] == 0 else f"colección({a['prioridad']})"
            print("  [%s] %s → %s (%s)" % (prio, a["origen"], a["destino"], a["ide"]))
        _imprimir_informe(conteo_ide, conteo_repo, plan)
        if rol:
            print("Filtrado por rol: %s" % rol)
        return 0
    
    res = aplicar(plan, espejo_mac)
    _imprimir_informe(conteo_ide, conteo_repo, plan)
    print("Aplicado: creados %d, omitidos %d (ya existían, sin pisar)" % (res["creados"], res["omitidos"]))
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))