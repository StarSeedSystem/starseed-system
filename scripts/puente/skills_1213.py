#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Skills 1213 en cada IDE (LIB1213G2): lee la política de
config/skills-seleccion-1213.json y los candidatos reales de
config/skills-candidatas-1213.json; localiza cada carpeta usando la
«ruta» del candidato y propone enlaces en ~/.claude/skills,
~/.agents/skills, ~/.codex/skills y ~/.hermes/skills. En seco por
defecto; con --aplicar crea los enlaces sin pisar jamás. Nunca enlaza
excluidas ni revisar. Obedece la política: repos pequeños (≤15 skills)
entran enteros; colecciones grandes solo lista blanca explícita por rol
(máx 4 por colección/rol, 60 nuevas por IDE total); un repo con >15
skills que no esté en colecciones_grandes NO aporta nada; excluidas/revisar
nunca; choque de nombre se salta; mattpocock/skills ya es plugin.
CLI: skills_1213.py [--aplicar] [--fichas R] [--seleccion R] [--candidatas R]
[--registro R] [--base R] [--casa R] [--rol R] [--espejo-mac]"""
from __future__ import annotations
import json, os, sys, subprocess
from typing import Any, Optional, Callable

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
    """Ruta base del espejo MAC para una casa dada."""
    return os.path.join(casa, ".starseed", "skills-1213")


def cargar_seleccion(ruta: Optional[str] = None) -> dict[str, Any]:
    """Carga la política de selección desde config/skills-seleccion-1213.json."""
    try:
        with open(ruta or SELECCION, encoding="utf-8") as f:
            return json.load(f)
    except OSError:
        return {}


def cargar_candidatas(ruta: Optional[str] = None) -> dict[str, Any]:
    """Carga el catálogo real de candidatos desde config/skills-candidatas-1213.json."""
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


def _indice_candidatas_por_repo_rol(candidatas: dict[str, Any]) -> dict[str, dict[str, list[dict[str, Any]]]]:
    """{repo: {rol: [candidatas...]}} usando la clave de colección exacta."""
    idx: dict[str, dict[str, list[dict[str, Any]]]] = {}
    for coleccion_key, datos in (candidatas.get("colecciones") or {}).items():
        por_rol = datos.get("candidatas_por_rol") or {}
        idx[coleccion_key] = por_rol
    return idx


def _ruta_candidata(candidatas_idx: dict[str, dict[str, list[dict[str, Any]]]],
                    repo: str, rol: str, nombre: str) -> Optional[str]:
    """Busca la «ruta» relativa de una candidata en su colección."""
    por_rol = candidatas_idx.get(repo, {}).get(rol, [])
    for c in por_rol:
        if c.get("nombre") == nombre:
            return c.get("ruta")
    return None


def _contar_skills_repo(repo: str, registro: dict[str, str], base: str) -> int:
    """Cuenta cuántas carpetas con SKILL.md tiene el clon del repo."""
    ruta = ruta_clon(repo, registro, base)
    if not os.path.isdir(ruta):
        return 0
    skills = localizar_skills(ruta, repo.split("/")[-1])
    return len(skills)


def filtrar_por_politica(skills: list[dict[str, Any]], seleccion: dict[str, Any],
                        registro: Optional[dict[str, str]] = None, base: Optional[str] = None) -> list[dict[str, Any]]:
    """Filtra skills según la política: repos pequeños enteros, colecciones grandes solo lista blanca.
    Repos con >15 skills NO en colecciones_grandes se descartan (aportan 0).
    Repos pequeños se auto-detectan contando skills (1-15) si se provee registro y base.
    La lista repos_pequenos_enteros en config es solo documentación."""
    if not seleccion:
        return skills
    repos_pequenos_config = set(seleccion.get("repos_pequenos_enteros", []))
    colecciones = seleccion.get("colecciones_grandes", {})
    excluidos_dup = set(seleccion.get("excluidos_duplicados", []))

    # Auto-detectar repos pequeños si tenemos registro y base
    repos_pequenos_auto: set[str] = set()
    if registro and base:
        for ficha in skills:
            repo = str(ficha.get("repo") or "").strip()
            if repo and repo not in repos_pequenos_config and repo not in colecciones and repo.lower() not in excluidos_dup:
                n = _contar_skills_repo(repo, registro, base)
                if 1 <= n <= 15:
                    repos_pequenos_auto.add(repo)

    repos_pequenos = repos_pequenos_config | repos_pequenos_auto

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
        # Repo grande no clasificado: NO aporta nada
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


def localizar_skill_por_ruta(raiz_clon: str, ruta_relativa: str) -> Optional[str]:
    """Devuelve la ruta absoluta de la carpeta de la skill usando su «ruta» relativa."""
    ruta_abs = os.path.join(raiz_clon, ruta_relativa)
    if os.path.isdir(ruta_abs) and os.path.exists(os.path.join(ruta_abs, "SKILL.md")):
        return ruta_abs
    return None


def planificar(skills: list[dict[str, Any]], bloqueados: set[str],
               registro: dict[str, str], casa: str, base: str,
               seleccion: dict[str, Any], candidatas_idx: dict[str, dict[str, list[dict[str, Any]]]],
               rol: Optional[str] = None, espejo_mac: bool = False) -> tuple[list[dict[str, Any]], dict[str, int]]:
    """Acciones {repo, nombre, ide, origen, destino} que habría que enlazar, filtradas por política.
    Devuelve (plan, conteos_por_repo). Prioridad: repos pequeños primero, luego colecciones en orden de roles.
    Si espejo_mac=True, el origen apunta a ~/.starseed/skills-1213/<dueño>__<repo>/<skill>."""
    bloq = {str(b).strip().lower() for b in (bloqueados or set())}
    repos_pequenos = set(seleccion.get("repos_pequenos_enteros", []))
    colecciones = seleccion.get("colecciones_grandes", {})
    excluidos_dup = set(seleccion.get("excluidos_duplicados", []))
    max_por_coleccion = seleccion.get("limites", {}).get("max_skills_por_coleccion_grande", 4)
    max_por_ide = seleccion.get("limites", {}).get("max_skills_nuevas_por_ide", 60)

    cand: list[dict[str, Any]] = []
    roles_orden = [rol] if rol and rol in _ROLES else _ROLES

    # 1) Repos pequeños (entran enteros, prioridad alta)
    for ficha in skills or []:
        repo = str((ficha or {}).get("repo") or "").strip()
        if not repo or repo.lower() in bloq or repo.lower() in excluidos_dup:
            continue
        if repo not in repos_pequenos:
            continue
        raiz = ruta_clon(repo, registro, base)
        habilidades = localizar_skills(raiz, repo.split("/")[-1])
        for nombre, origen in habilidades:
            cand.append({"repo": repo, "nombre": nombre, "origen": origen, "prioridad": 0})

    # 2) Colecciones grandes (solo lista blanca, por orden de roles)
    for ficha in skills or []:
        repo = str((ficha or {}).get("repo") or "").strip()
        if not repo or repo.lower() in bloq or repo.lower() in excluidos_dup:
            continue
        if repo not in colecciones:
            continue
        coleccion = colecciones[repo]
        lista_blanca = coleccion.get("lista_blanca", {})
        raiz = ruta_clon(repo, registro, base)
        for r in roles_orden:
            permitidos = lista_blanca.get(r, [])[:max_por_coleccion]
            for nombre in permitidos:
                ruta_rel = _ruta_candidata(candidatas_idx, repo, r, nombre)
                if not ruta_rel:
                    continue
                origen = localizar_skill_por_ruta(raiz, ruta_rel)
                if not origen:
                    continue
                cand.append({"repo": repo, "nombre": nombre, "origen": origen, "prioridad": 1, "rol": r, "ruta_rel": ruta_rel})

    # Deduplicar por (repo, ruta_rel) ANTES del tope: misma skill en varios roles = una sola entrada
    vistos_repo_ruta: set[tuple[str, str]] = set()
    cand_dedup: list[dict[str, Any]] = []
    omitidos_choque: list[str] = []
    for c in cand:
        key = (c["repo"], c.get("ruta_rel", c["origen"]))
        if key in vistos_repo_ruta:
            omitidos_choque.append("%s/%s (repo=%s, ruta=%s)" % (c.get("rol", "?"), c["nombre"], c["repo"], c.get("ruta_rel", c["origen"])))
            continue
        vistos_repo_ruta.add(key)
        cand_dedup.append(c)
    cand = cand_dedup

    # Desambiguar colisiones de nombre (mismo nombre en distinta colección)
    vistos: dict[str, str] = {}
    for c in cand:
        if c["nombre"] in vistos and vistos[c["nombre"]] != c["repo"]:
            dueno = c["repo"].split("/")[0].strip()
            if dueno:
                c["nombre"] = dueno + "-" + c["nombre"]
        vistos[c["nombre"]] = c["repo"]

    # Ordenar por prioridad (repos pequeños primero), luego por nombre
    cand.sort(key=lambda x: (x.get("prioridad", 99), x["nombre"]))

    # Aplicar límite por IDE (60)
    plan: list[dict[str, Any]] = []
    conteo_ide: dict[str, int] = {ide: 0 for ide in IDES}
    conteo_por_repo: dict[str, int] = {}
    for c in cand:
        for ide in IDES:
            if conteo_ide[ide] >= max_por_ide:
                continue
            if espejo_mac:
                dueño_repo = c["repo"].replace("/", "__")
                origen_final = os.path.join(_espejo_base(casa), dueño_repo, c["nombre"])
            else:
                origen_final = c["origen"]
            plan.append({"repo": c["repo"], "nombre": c["nombre"], "ide": ide,
                         "origen": origen_final,
                         "destino": os.path.join(casa, _CARP[ide], "skills", c["nombre"])})
            conteo_ide[ide] += 1
            conteo_por_repo[c["repo"]] = conteo_por_repo.get(c["repo"], 0) + 1
    return sorted(plan, key=lambda a: (a["nombre"], a["ide"])), conteo_por_repo, omitidos_choque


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


def rsync_espejo(plan: list[dict[str, Any]], aplicar: bool = False,
                 desde_host: Optional[str] = None, lanzador: Optional[Callable[[str], None]] = None,
                 casa: str = CASA) -> list[str]:
    """Genera (o ejecuta) órdenes rsync para espejar las skills elegidas a ~/.starseed/skills-1213/.
    Si desde_host se provee, usa rsync -a HOST:'<origen>/' '<destino>/' (sin --delete fuera de esa carpeta).
    El lanzador es una función callable(cmd: str) -> None para ejecutar el comando (inyectable para tests)."""
    ordenes: list[str] = []
    vistos: set[tuple[str, str]] = set()
    for a in plan or []:
        repo = a["repo"]
        nombre = a["nombre"]
        origen_real = a.get("origen_real") or a.get("origen")
        if not origen_real or not os.path.isdir(origen_real):
            continue
        dueño_repo = repo.replace("/", "__")
        destino = os.path.join(_espejo_base(casa), dueño_repo, nombre)
        if (origen_real, destino) in vistos:
            continue
        vistos.add((origen_real, destino))
        # rsync command
        if desde_host:
            cmd = "rsync -a %s:'%s/' '%s/'" % (desde_host, origen_real, destino)
        else:
            cmd = "rsync -a --delete '%s/' '%s/'" % (origen_real, destino)
        ordenes.append(cmd)
        if aplicar:
            os.makedirs(os.path.dirname(destino), exist_ok=True)
            if lanzador:
                try:
                    lanzador(cmd)
                    print("  rsync ok: %s" % destino)
                except Exception as exc:
                    print("  rsync falló: %s" % exc)
            else:
                try:
                    subprocess.run(cmd, shell=True, check=True)
                    print("  rsync ok: %s" % destino)
                except subprocess.CalledProcessError as exc:
                    print("  rsync falló: %s" % exc)
    return ordenes


def imprimir_informe(plan: list[dict[str, Any]], conteo_por_repo: dict[str, int], espejo_mac: bool,
                     omitidos_choque: Optional[list[str]] = None) -> None:
    """Imprime resumen por IDE y por repo, y nombres omitidos por choque."""
    por_ide: dict[str, int] = {}
    for a in plan:
        por_ide[a["ide"]] = por_ide.get(a["ide"], 0) + 1
    print("\n=== Informe de selección ===")
    print("Por IDE:")
    for ide in IDES:
        print("  %s: %d skills" % (ide, por_ide.get(ide, 0)))
    print("Por repo:")
    for repo, n in sorted(conteo_por_repo.items(), key=lambda x: -x[1]):
        print("  %s: %d skills" % (repo, n))
    print("Total enlaces: %d" % len(plan))
    if espejo_mac:
        print("Espejo MAC: ~/.starseed/skills-1213/<dueño>__<repo>/<skill>")
    if omitidos_choque:
        print("Omitidos por choque de nombre (mismo repo+ruta en varios roles): %d" % len(omitidos_choque))
        for nombre in sorted(omitidos_choque):
            print("  - %s" % nombre)


def main(argv: Any) -> int:
    """CLI: en seco por defecto; con --aplicar crea enlaces; con --espejo-mac lista/ejecuta rsync.
    Con --desde HOST usa rsync remoto; los enlaces IDE solo se crean para skills con SKILL.md tras rsync."""
    argv = list(argv or [])
    def valor(k: str, d: Optional[str] = None) -> Optional[str]:
        return argv[argv.index(k) + 1] if k in argv and argv.index(k) + 1 < len(argv) else d

    fichas_ruta = valor("--fichas", FICHAS)
    seleccion_ruta = valor("--seleccion", SELECCION)
    candidatas_ruta = valor("--candidatas", CANDIDATAS)
    registro_ruta = valor("--registro", REGISTRO)
    base = valor("--base", BASE)
    casa = valor("--casa", CASA)
    rol = valor("--rol", None)
    aplicar_flag = "--aplicar" in argv
    espejo_mac = "--espejo-mac" in argv
    desde_host = valor("--desde", None)

    if rol and rol not in _ROLES:
        print("Rol inválido: %s. Roles válidos: %s" % (rol, ", ".join(_ROLES)))
        return 1

    skills, bloq = cargar_fichas(fichas_ruta)
    seleccion = cargar_seleccion(seleccion_ruta)
    candidatas = cargar_candidatas(candidatas_ruta)
    candidatas_idx = _indice_candidatas_por_repo_rol(candidatas)

    skills_filtrados = filtrar_por_politica(skills, seleccion)
    plan, conteo_por_repo = planificar(skills_filtrados, bloq, leer_registro(registro_ruta),
                                        casa or CASA, base or BASE, seleccion, candidatas_idx, rol, espejo_mac)

    # Guardar origen_real antes de que planificar lo reemplace por espejo
    for a in plan:
        pass

    if not aplicar_flag and not espejo_mac:
        print("EN SECO: %d enlaces (repo, skill → IDE), sin tocar nada:" % len(plan))
        for a in plan:
            print("  %s → %s (%s)" % (a["origen"], a["destino"], a["ide"]))
        if rol:
            print("Filtrado por rol: %s" % rol)
        if espejo_mac:
            print("Con --espejo-mac --aplicar se espejarían a ~/.starseed/skills-1213/")
        imprimir_informe(plan, conteo_por_repo, espejo_mac)
        return 0

    if espejo_mac:
        print("=== Espejo MAC (rsync) ===")
        # Recalcular orígenes reales para rsync
        plan_real, _ = planificar(skills_filtrados, bloq, leer_registro(registro_ruta),
                                   casa or CASA, base or BASE, seleccion, candidatas_idx, rol, espejo_mac=False)
        for a in plan:
            match = next((p for p in plan_real if p["repo"] == a["repo"] and p["nombre"] == a["nombre"]), None)
            if match:
                a["origen_real"] = match["origen"]
        # Lanzador inyectable (para tests)
        lanzador = None
        if "--test-lanzador" in argv:
            # En tests se inyecta vía variable global _TEST_LANZADOR
            lanzador = globals().get("_TEST_LANZADOR")
        ordenes = rsync_espejo(plan, aplicar=aplicar_flag, desde_host=desde_host, lanzador=lanzador, casa=casa or CASA)
        if not aplicar_flag:
            print("En seco (añade --aplicar para ejecutar):")
            for cmd in ordenes:
                print("  %s" % cmd)
        print()

        # Tras rsync (si se aplicó), filtrar plan para solo skills con SKILL.md en el espejo
        if aplicar_flag:
            plan_filtrado = []
            for a in plan:
                dueño_repo = a["repo"].replace("/", "__")
                espejo_skill = os.path.join(_espejo_base(casa or CASA), dueño_repo, a["nombre"], "SKILL.md")
                if os.path.exists(espejo_skill):
                    plan_filtrado.append(a)
                else:
                    print("  omitido (sin SKILL.md en espejo): %s/%s" % (a["repo"], a["nombre"]))
            plan = plan_filtrado

    if aplicar_flag:
        res = aplicar(plan)
        print("Aplicado: creados %d, omitidos %d (ya existían, sin pisar)" % (res["creados"], res["omitidos"]))
    imprimir_informe(plan, conteo_por_repo, espejo_mac)
    return 0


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


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))