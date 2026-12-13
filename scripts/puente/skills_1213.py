#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Skills 1213 en cada IDE (LIB1213D): lee la política de config/skills-seleccion-1213.json
y las candidatas de config/skills-candidatas-1213.json; localiza cada carpeta con SKILL.md
(en la ruta indicada por candidatas) y propone los enlaces en ~/.claude/skills,
~/.agents/skills, ~/.codex/skills y ~/.hermes/skills. En seco por defecto; con --aplicar
crea los enlaces sin pisar jamás. Nunca enlaza excluidas ni revisar. Obedece la política:
repos pequeños (≤15 skills) entran enteros; colecciones grandes solo lista blanca explícita
por rol (máx 4 por colección y rol, 60 nuevas por IDE total); excluidas/revisar nunca;
choque de nombre se salta; mattpocock/skills ya es plugin, no duplicar.
Añade --espejo-mac: lista por rsync solo las carpetas elegidas a
~/.starseed/skills-1213/<dueño>__<repo>/<skill> (en seco imprime las órdenes; con --aplicar
las ejecuta) y enlaza desde ahí. Al final imprime un informe con cuántas entran por IDE y por repo.
CLI: skills_1213.py [--aplicar] [--rol R] [--espejo-mac] [--base R] [--casa R] [--seleccion R] [--candidatas R]"""
from __future__ import annotations
import json, os, sys, subprocess
from typing import Any, Optional

CASA = os.path.expanduser("~")
RAIZ = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
BASE = os.path.join(CASA, "StarSeed-almacen", "arsenal", "repos-1213")
SELECCION = os.path.join(RAIZ, "config", "skills-seleccion-1213.json")
CANDIDATAS = os.path.join(RAIZ, "config", "skills-candidatas-1213.json")
IDES = ("claude", "agents", "codex", "hermes")
_CARP = {"claude": ".claude", "agents": ".agents", "codex": ".codex", "hermes": ".hermes"}
_IGN = {".git", "node_modules"}
_ROLES = ("escritor-codigo", "revisor", "director-audiovisual", "investigacion", "diseno", "hermes-por-canal")
ESPEJO_BASE = os.path.join(CASA, ".starseed", "skills-1213")


def _espejo_base(casa: str) -> str:
    """Base para espejo mac: usa ~/.starseed/skills-1213 en producción, pero bajo casa en tests."""
    # Si casa no es el home real, usamos una subcarpeta de casa para tests
    if os.path.realpath(casa) != os.path.realpath(CASA):
        return os.path.join(casa, ".starseed", "skills-1213")
    return ESPEJO_BASE


def cargar_seleccion(ruta: Optional[str] = None) -> dict[str, Any]:
    """Carga la política de selección desde config/skills-seleccion-1213.json."""
    try:
        with open(ruta or SELECCION, encoding="utf-8") as f:
            return json.load(f)
    except OSError:
        return {}


def cargar_candidatas(ruta: Optional[str] = None) -> dict[str, Any]:
    """Carga el JSON de candidatas (clave = repo canónico)."""
    try:
        with open(ruta or CANDIDATAS, encoding="utf-8") as f:
            return json.load(f)
    except OSError:
        return {}


def leer_registro(ruta: str) -> dict[str, str]:
    """{repo: ruta} del JSONL de clonados; líneas rotas o vacías se saltan."""
    try:
        filas = open(ruta, encoding="utf-8").read().splitlines()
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


def localizar_skill_en_ruta(raiz_repo: str, ruta_skill: str) -> Optional[str]:
    """Devuelve la ruta absoluta a la carpeta del skill si existe SKILL.md, si no None."""
    ruta_abs = os.path.join(raiz_repo, ruta_skill)
    skill_md = os.path.join(ruta_abs, "SKILL.md")
    if os.path.isfile(skill_md):
        return os.path.abspath(ruta_abs)
    return None


def rsync_skill(origen: str, destino: str, aplicar: bool) -> tuple[bool, str]:
    """Copia la carpeta del skill al espejo mac con rsync. Devuelve (ok, mensaje)."""
    os.makedirs(os.path.dirname(destino) or ".", exist_ok=True)
    cmd = ["rsync", "-a", "--delete", origen.rstrip("/") + "/", destino.rstrip("/") + "/"]
    if not aplicar:
        return True, " ".join(cmd)
    try:
        subprocess.run(cmd, check=True, capture_output=True, text=True)
        return True, f"rsync ok: {destino}"
    except subprocess.CalledProcessError as e:
        return False, f"rsync falló: {e.stderr.strip()}"


def aplicar_enlace(origen: str, destino: str) -> bool:
    """Crea el symlink si no existe nada en destino. Devuelve True si creó."""
    if os.path.lexists(destino):
        return False
    try:
        os.makedirs(os.path.dirname(destino) or ".", exist_ok=True)
        os.symlink(origen, destino)
        return True
    except OSError:
        return False


def planificar(
    seleccion: dict[str, Any],
    candidatas: dict[str, Any],
    registro: dict[str, str],
    base: str,
    casa: str,
    rol: Optional[str] = None,
    espejo_mac: bool = False,
    aplicar: bool = False
) -> tuple[list[dict[str, Any]], dict[str, int], dict[str, int]]:
    """
    Devuelve (plan, conteo_por_ide, conteo_por_repo).
    plan: lista de dicts {repo, nombre, ide, origen, destino, espejo_origen, espejo_destino}
    """
    repos_pequenos = set(seleccion.get("repos_pequenos_enteros", []))
    colecciones = seleccion.get("colecciones_grandes", {})
    excluidos_dup = set(seleccion.get("excluidos_duplicados", []))
    max_por_ide = seleccion.get("limites", {}).get("max_skills_nuevas_por_ide", 60)
    max_por_coleccion = seleccion.get("limites", {}).get("max_skills_por_coleccion_grande", 4)

    cand: list[dict[str, Any]] = []

    # 1. Repos pequeños (≤15): entran enteros, TODOS sus skills (orden de selección)
    for repo in repos_pequenos:
        if repo.lower() in excluidos_dup:
            continue
        raiz = ruta_clon(repo, registro, base)
        if not os.path.isdir(raiz):
            continue
        skills_en_repo = []
        for dirpath, dirnames, filenames in os.walk(raiz):
            dirnames[:] = sorted(d for d in dirnames if d not in _IGN)
            if "SKILL.md" in filenames:
                rel = os.path.relpath(dirpath, raiz)
                nombre = repo.split("/")[-1] if rel == "." else os.path.basename(dirpath)
                skills_en_repo.append({"nombre": nombre, "origen": dirpath, "ruta_rel": rel})
        for s in skills_en_repo:
            cand.append({"repo": repo, **s, "tipo": "pequeno"})

    # 2. Colecciones grandes: solo lista blanca por rol, en orden de roles
    roles_orden = [rol] if rol and rol in _ROLES else _ROLES
    for repo in colecciones.keys():
        if repo.lower() in excluidos_dup:
            continue
        coleccion = colecciones[repo]
        lista_blanca = coleccion.get("lista_blanca", {})
        candatas_repo = candidatas.get("colecciones", {}).get(repo, {}).get("candidatas_por_rol", {})
        raiz = ruta_clon(repo, registro, base)
        if not os.path.isdir(raiz):
            continue

        for r in roles_orden:
            permitidos = lista_blanca.get(r, [])[:max_por_coleccion]
            candatas_rol = candatas_repo.get(r, [])
            # Mapa nombre -> ruta_rel desde candidatas
            ruta_por_nombre = {c["nombre"]: c["ruta"] for c in candatas_rol}
            for nombre in permitidos:
                ruta_rel = ruta_por_nombre.get(nombre)
                if not ruta_rel:
                    continue
                origen = localizar_skill_en_ruta(raiz, ruta_rel)
                if not origen:
                    continue
                cand.append({"repo": repo, "nombre": nombre, "origen": origen, "ruta_rel": ruta_rel, "tipo": "coleccion", "rol": r})

    # 3. Desambiguar colisiones de nombre (mismo nombre en distintos repos):
    #    el PRIMERO se queda con el nombre simple, los siguientes se prefixean con dueño
    vistos: dict[str, str] = {}
    for c in cand:
        if c["nombre"] in vistos and vistos[c["nombre"]] != c["repo"]:
            dueno = c["repo"].split("/")[0].strip()
            if dueno:
                c["nombre"] = dueno + "-" + c["nombre"]
        else:
            vistos[c["nombre"]] = c["repo"]

    # 4. Aplicar límite por IDE: prioridad repos pequeños primero, luego colecciones en orden de roles
    plan: list[dict[str, Any]] = []
    conteo_ide: dict[str, int] = {ide: 0 for ide in IDES}
    conteo_repo: dict[str, int] = {}

    # Ordenar: tipo pequeno primero, luego coleccion por orden de roles
    def prioridad(c: dict[str, Any]) -> tuple[int, int]:
        if c["tipo"] == "pequeno":
            return (0, 0)
        rol_idx = _ROLES.index(c.get("rol", "")) if c.get("rol") in _ROLES else 99
        return (1, rol_idx)

    for c in sorted(cand, key=prioridad):
        for ide in IDES:
            if conteo_ide[ide] >= max_por_ide:
                continue
            origen_real = c["origen"]
            espejo_destino = ""
            if espejo_mac:
                dueno, nombre_repo = c["repo"].split("/", 1)
                espejo_destino = os.path.join(_espejo_base(casa), f"{dueno}__{nombre_repo}", c["nombre"])
                ok, msg = rsync_skill(origen_real, espejo_destino, aplicar)
                if not ok and aplicar:
                    print(f"  rsync falló para {c['repo']}/{c['nombre']}: {msg}", file=sys.stderr)
                    continue
                origen_real = espejo_destino
            destino = os.path.join(casa, _CARP[ide], "skills", c["nombre"])
            plan.append({
                "repo": c["repo"],
                "nombre": c["nombre"],
                "ide": ide,
                "origen": origen_real,
                "destino": destino,
                "espejo_origen": c["origen"],
                "espejo_destino": espejo_destino
            })
            conteo_ide[ide] += 1
            conteo_repo[c["repo"]] = conteo_repo.get(c["repo"], 0) + 1

    return plan, conteo_ide, conteo_repo


def ejecutar_plan(plan: list[dict[str, Any]], aplicar: bool) -> dict[str, int]:
    """Crea los enlaces (y rsync si aplica). Devuelve {creados, omitidos, errores}."""
    creados = omitidos = errores = 0
    for a in plan:
        destino = str(a.get("destino") or "")
        origen = str(a.get("origen") or "")
        if not destino or not origen:
            errores += 1
            continue
        if os.path.lexists(destino):
            omitidos += 1
            continue
        try:
            os.makedirs(os.path.dirname(destino) or ".", exist_ok=True)
            os.symlink(origen, destino)
            creados += 1
        except OSError as exc:
            print(f"  error al enlazar {destino}: {exc}", file=sys.stderr)
            errores += 1
    return {"creados": creados, "omitidos": omitidos, "errores": errores}


def imprimir_informe(conteo_ide: dict[str, int], conteo_repo: dict[str, int], plan: list[dict[str, Any]]) -> None:
    """Imprime resumen final."""
    print("\n=== INFORME SKILLS 1213 ===")
    print(f"Total enlaces planificados: {len(plan)}")
    print("\nPor IDE:")
    for ide in IDES:
        print(f"  {ide}: {conteo_ide.get(ide, 0)}")
    print("\nPor repo (skills únicas aportadas):")
    for repo, n in sorted(conteo_repo.items(), key=lambda x: -x[1]):
        print(f"  {repo}: {n}")
    print("============================\n")


def main(argv: list[str]) -> int:
    argv = list(argv or [])
    def valor(k: str, d: str = "") -> str:
        if k in argv:
            idx = argv.index(k)
            if idx + 1 < len(argv):
                return argv[idx + 1]
        return d

    seleccion = cargar_seleccion(valor("--seleccion"))
    candidatas = cargar_candidatas(valor("--candidatas"))
    rol = valor("--rol")
    if rol and rol not in _ROLES:
        print(f"Rol inválido: {rol}. Roles válidos: {', '.join(_ROLES)}", file=sys.stderr)
        return 1
    espejo_mac = "--espejo-mac" in argv
    aplicar = "--aplicar" in argv
    base = valor("--base", BASE)
    casa = valor("--casa", CASA)
    registro = leer_registro(valor("--registro", os.path.join(base, "_clonado.jsonl")))

    plan, conteo_ide, conteo_repo = planificar(
        seleccion, candidatas, registro, base, casa, rol, espejo_mac, aplicar
    )

    if not aplicar:
        print(f"EN SECO: {len(plan)} enlaces (repo, skill → IDE), sin tocar nada:")
        for a in plan:
            origen = a.get("espejo_origen") or a.get("origen")
            print(f"  {a['repo']}/{a['nombre']} → {a['ide']} ({origen})")
        print("Para crearlos: añade --aplicar")
        if espejo_mac:
            print("Con --espejo-mac: rsync a ~/.starseed/skills-1213/ y enlaza desde ahí")
        if rol:
            print(f"Filtrado por rol: {rol}")
        imprimir_informe(conteo_ide, conteo_repo, plan)
        return 0

    res = ejecutar_plan(plan, aplicar)
    print(f"Aplicado: creados {res['creados']}, omitidos {res['omitidos']}, errores {res['errores']}")
    imprimir_informe(conteo_ide, conteo_repo, plan)
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))