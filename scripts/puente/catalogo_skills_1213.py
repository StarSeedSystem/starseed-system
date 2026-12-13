#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Catálogo de skills 1213: indexa todas las skills de colecciones grandes que NO
entraron por la selección (lista blanca), para búsqueda bajo demanda.
Salida: ~/.starseed/catalogos/skills-1213.jsonl (fuera del repo, se regenera)."""
from __future__ import annotations
import json
import os
import re
import sys
from pathlib import Path
from typing import Any

RAIZ = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
SELECCION = os.path.join(RAIZ, "config", "skills-seleccion-1213.json")
CATALOGO_DIR = os.path.expanduser("~/.starseed/catalogos")
CATALOGO_SALIDA = os.path.join(CATALOGO_DIR, "skills-1213.jsonl")
_IGN = {".git", "node_modules", "__pycache__", ".venv", "venv", "dist", "build"}
# Carpetas que indican traducciones (se ignoran para la entrada principal)
_TRADUCCIONES = {"docs", "i18n", "locales", "translations"}


def _es_ruta_traduccion(ruta: Path, repo_raiz: Path) -> bool:
    """True si la ruta está bajo una carpeta de traducción (docs/<lang>/, i18n/, locales/, translations/)."""
    try:
        rel = ruta.relative_to(repo_raiz)
        # Verificar si alguna parte del camino es una carpeta de traducción
        for parte in rel.parts[:-1]:  # Excluir el nombre de la skill
            if parte in _TRADUCCIONES:
                return True
            # docs/<codigo-idioma> también cuenta
            if parte == "docs" and len(rel.parts) > 1:
                # La siguiente parte podría ser un código de idioma
                siguiente = rel.parts[rel.parts.index(parte) + 1] if parte in rel.parts else ""
                if re.match(r"^[a-z]{2}(-[A-Z]{2})?$", siguiente):
                    return True
    except ValueError:
        pass
    return False


def _seleccionar_entrada_principal(skills: list[tuple[str, Path, dict[str, Any]]], repo_raiz: Path) -> dict[str, tuple[tuple[str, Path, dict[str, Any]], list[tuple[str, Path, dict[str, Any]]]]:
    """Agrupa skills por (repo, nombre) y selecciona la entrada principal.
    Returns: {nombre: (entrada_principal, [alternativas])}
    La principal es la de ruta más corta que NO esté en carpeta de traducción.
    """
    from collections import defaultdict
    grupos: dict[str, list[tuple[str, Path, dict[str, Any]]]] = defaultdict(list)
    for nombre, ruta, fm in skills:
        grupos[nombre].append((nombre, ruta, fm))

    resultado: dict[str, tuple[tuple[str, Path, dict[str, Any]], list[tuple[str, Path, dict[str, Any]]]]] = {}
    for nombre, entradas in grupos.items():
        if len(entradas) == 1:
            resultado[nombre] = (entradas[0], [])
            continue

        # Separar en no-traducción y traducción
        no_trad = [(n, r, fm) for n, r, fm in entradas if not _es_ruta_traduccion(r, repo_raiz)]
        trad = [(n, r, fm) for n, r, fm in entradas if _es_ruta_traduccion(r, repo_raiz)]

        # Principal: la de ruta más corta entre las no-traducción
        if no_trad:
            principal = min(no_trad, key=lambda x: len(x[1].parts))
            alternativas = [e for e in no_trad if e != principal] + trad
        else:
            # Si todas son traducción, tomar la más corta
            principal = min(entradas, key=lambda x: len(x[1].parts))
            alternativas = [e for e in entradas if e != principal]

        resultado[nombre] = (principal, alternativas)

    return resultado


def cargar_seleccion(ruta: str | None = None) -> dict[str, Any]:
    """Carga la política de selección desde config/skills-seleccion-1213.json."""
    try:
        with open(ruta or SELECCION, encoding="utf-8") as f:
            return json.load(f)
    except OSError:
        return {}


def normalizar_repo(repo: str) -> str:
    """Normaliza 'owner/repo' a 'owner__repo' para rutas de archivo."""
    return repo.replace("/", "__")


def extraer_frontmatter(contenido: str) -> dict[str, Any]:
    """Extrae el frontmatter YAML simple de un SKILL.md (name, description, tags)."""
    m = re.match(r"^---\n(.*?)\n---", contenido, re.DOTALL)
    if not m:
        return {}
    datos: dict[str, Any] = {}
    for linea in m.group(1).splitlines():
        linea = linea.strip()
        if not linea or ":" not in linea:
            continue
        clave, valor = linea.split(":", 1)
        clave = clave.strip()
        valor = valor.strip()
        if valor.startswith("[") and valor.endswith("]"):
            # Lista simple: [tag1, tag2]
            valor = [v.strip().strip('"\'') for v in valor[1:-1].split(",") if v.strip()]
        else:
            valor = valor.strip('"\'')
        datos[clave] = valor
    return datos


def listar_skills_repo(raiz_repo: Path) -> list[tuple[str, Path, dict[str, Any]]]:
    """Lista [(nombre, ruta, frontmatter)] de skills en un repo clonado."""
    if not raiz_repo.is_dir():
        return []
    habilidades: list[tuple[str, Path, dict[str, Any]]] = []
    for dirpath, dirnames, filenames in os.walk(raiz_repo):
        dirnames[:] = sorted(d for d in dirnames if d not in _IGN)
        if "SKILL.md" in filenames:
            skill_path = Path(dirpath)
            nombre = skill_path.name
            try:
                contenido = (skill_path / "SKILL.md").read_text(encoding="utf-8")
                fm = extraer_frontmatter(contenido)
                # Usar name del frontmatter si existe, si no el nombre de carpeta
                nombre_real = fm.get("name", nombre)
                habilidades.append((nombre_real, skill_path, fm))
            except OSError:
                continue
    return sorted(habilidades, key=lambda x: x[0])


def skills_en_lista_blanca(coleccion: dict[str, Any]) -> set[str]:
    """Conjunto de todos los nombres de skills en lista blanca de una colección."""
    blancos: set[str] = set()
    for lista in (coleccion.get("lista_blanca") or {}).values():
        if isinstance(lista, list):
            blancos.update(lista)
    return blancos


def indexar_coleccion(
    repo: str,
    base: str,
    colecciones: dict[str, Any],
    salida: str = CATALOGO_SALIDA
) -> int:
    """Indexa UNA colección grande: escribe en JSONL las skills NO en lista blanca.
    Returns: número de skills indexadas. Desduplica por (repo, nombre)."""
    coleccion = colecciones.get(repo)
    if not coleccion:
        return 0

    blancos = skills_en_lista_blanca(coleccion)
    repo_dir = Path(base) / normalizar_repo(repo)
    skills = listar_skills_repo(repo_dir)

    # Desduplicar: una entrada por (repo, nombre)
    seleccionadas = _seleccionar_entrada_principal(skills, repo_dir)

    Path(salida).parent.mkdir(parents=True, exist_ok=True)
    indexadas = 0
    with open(salida, "a", encoding="utf-8") as f:
        for nombre, (principal, alternativas) in seleccionadas.items():
            if nombre in blancos:
                continue
            p_nombre, p_ruta, p_fm = principal
            entrada = {
                "nombre": p_nombre,
                "descripcion": p_fm.get("description", ""),
                "repo": repo,
                "ruta": str(p_ruta),
                "etiquetas": p_fm.get("tags", []) if isinstance(p_fm.get("tags"), list) else [],
            }
            if alternativas:
                entrada["alternativas"] = [
                    {"ruta": str(a[1]), "descripcion": a[2].get("description", "")}
                    for a in alternativas
                ]
            f.write(json.dumps(entrada, ensure_ascii=False) + "\n")
            indexadas += 1
    return indexadas


def indexar_todas(base: str | None = None, salida: str = CATALOGO_SALIDA) -> int:
    """Indexa TODAS las colecciones grandes de la selección.
    Returns: total de skills indexadas."""
    seleccion = cargar_seleccion()
    colecciones = seleccion.get("colecciones_grandes", {})
    base = base or os.path.join(os.path.expanduser("~"), "StarSeed-almacen", "arsenal", "repos-1213")

    # Limpiar archivo de salida
    Path(salida).parent.mkdir(parents=True, exist_ok=True)
    Path(salida).write_text("", encoding="utf-8")

    total = 0
    for repo in colecciones:
        total += indexar_coleccion(repo, base, colecciones, salida)
    return total


def _puntaje_busqueda(entrada: dict[str, Any], consulta: str) -> int:
    """Calcula puntaje de relevancia por palabras (mayor = mejor).
    Cada palabra de la consulta suma: nombre=30, descripción=10, etiquetas=20.
    Bonus por cobertura: +50 por cada palabra adicional cubierta.
    """
    palabras = [p for p in consulta.lower().split() if p]
    if not palabras:
        return 0

    score = 0
    nombre = entrada.get("nombre", "").lower()
    desc = entrada.get("descripcion", "").lower()
    etiquetas = [e.lower() for e in entrada.get("etiquetas", [])]

    palabras_cubiertas = 0
    for palabra in palabras:
        cubierta = False
        # En nombre (más puntos)
        if palabra in nombre:
            score += 30
            cubierta = True
        # En descripción (menos puntos)
        if palabra in desc:
            score += 10
            cubierta = True
        # En etiquetas (puntos medios)
        for et in etiquetas:
            if palabra == et:
                score += 20
                cubierta = True
            elif palabra in et:
                score += 10
                cubierta = True
        if cubierta:
            palabras_cubiertas += 1

    # Bonus por cobertura: más palabras cubiertas = mejor
    if palabras_cubiertas > 1:
        score += 50 * (palabras_cubiertas - 1)

    # Bonus por coincidencia exacta del nombre completo
    if consulta.lower() == nombre:
        score += 100
    # Bonus por consulta al inicio del nombre
    elif nombre.startswith(consulta.lower()):
        score += 50

    return score


def _destino_ide(ide: str, base: str | None, nombre: str) -> str:
    """Devuelve la ruta de destino para el enlace según el IDE."""
    if base:
        return f"{base}/{nombre}"
    destinos = {
        "claude": "~/.claude/skills",
        "agents": "~/.config/opencode/agents",
        "codex": "~/.codex/skills",
        "hermes": "~/.hermes/skills",
    }
    return f"{destinos.get(ide, destinos['claude'])}/{nombre}"


def buscar_capacidad(
    consulta: str,
    catalogo: str = CATALOGO_SALIDA,
    max_resultados: int = 5,
    host: str = "starseed-maggabox",
    ide_destino: str = "claude",
    skills_destino_base: str | None = None
) -> list[dict[str, Any]]:
    """Busca en el catálogo y devuelve top N con motivo y orden para traer UNA skill.
    Args:
        host: Host rsync (defecto 'starseed-maggabox'). Si vacío, rsync local sin prefijo.
        ide_destino: IDE destino para el enlace (claude, agents, codex, hermes).
        skills_destino_base: Base personalizada para skills (opcional).
    """
    if not os.path.isfile(catalogo):
        return []

    resultados: list[tuple[int, dict[str, Any]]] = []
    with open(catalogo, encoding="utf-8") as f:
        for linea in f:
            linea = linea.strip()
            if not linea:
                continue
            try:
                entrada = json.loads(linea)
            except json.JSONDecodeError:
                continue
            score = _puntaje_busqueda(entrada, consulta)
            if score > 0:
                resultados.append((score, entrada))

    resultados.sort(key=lambda x: -x[0])
    salida: list[dict[str, Any]] = []
    for score, entrada in resultados[:max_resultados]:
        nombre = entrada["nombre"]
        repo = entrada["repo"]
        ruta = entrada["ruta"]
        repo_norm = normalizar_repo(repo)
        destino_local = f"~/.starseed/skills-bajo-demanda/{repo_norm}/{nombre}"
        destino_ide = _destino_ide(ide_destino, skills_destino_base, nombre)

        # rsync: con host si se especifica, sin prefijo si host vacío
        if host:
            rsync_cmd = f"rsync -a '{host}:{ruta}/' '{destino_local}/'"
        else:
            rsync_cmd = f"rsync -a '{ruta}/' '{destino_local}/'"

        # ln: no pisar si ya existe (test -e ... || ln -s)
        ln_cmd = f"test -e '{destino_ide}' || ln -s '{destino_local}' '{destino_ide}'"

        orden = f"{rsync_cmd} && {ln_cmd}"

        salida.append({
            "nombre": nombre,
            "descripcion": entrada["descripcion"],
            "repo": repo,
            "ruta": ruta,
            "etiquetas": entrada["etiquetas"],
            "motivo": f"Coincide con '{consulta}' (puntaje {score})",
            "orden_traer": orden,
        })
    return salida


def main(argv: list[str] | None = None) -> int:
    """CLI: indexar o buscar."""
    argv = argv or sys.argv[1:]
    if not argv:
        print("Uso: catalogo_skills_1213.py indexar [--base DIR] [--salida ARCHIVO]")
        print("       catalogo_skills_1213.py buscar <consulta> [--catalogo ARCHIVO] [--max N]")
        return 1

    if argv[0] == "indexar":
        base = None
        salida = CATALOGO_SALIDA
        for i, arg in enumerate(argv[1:], 1):
            if arg == "--base" and i < len(argv) - 1:
                base = argv[i + 1]
            elif arg == "--salida" and i < len(argv) - 1:
                salida = argv[i + 1]
        total = indexar_todas(base, salida)
        print(f"Indexadas {total} skills en {salida}")
        return 0

    if argv[0] == "buscar":
        if len(argv) < 2:
            print("Falta consulta")
            return 1
        consulta = argv[1]
        catalogo = CATALOGO_SALIDA
        max_res = 5
        host = "starseed-maggabox"
        ide_destino = "claude"
        skills_destino_base = None
        for i, arg in enumerate(argv[2:], 2):
            if arg == "--catalogo" and i < len(argv) - 1:
                catalogo = argv[i + 1]
            elif arg == "--max" and i < len(argv) - 1:
                max_res = int(argv[i + 1])
            elif arg == "--host" and i < len(argv) - 1:
                host = argv[i + 1]
            elif arg == "--ide" and i < len(argv) - 1:
                ide_destino = argv[i + 1]
            elif arg == "--skills-base" and i < len(argv) - 1:
                skills_destino_base = argv[i + 1]
        resultados = buscar_capacidad(consulta, catalogo, max_res, host, ide_destino, skills_destino_base)
        for r in resultados:
            print(f"- {r['nombre']} ({r['repo']}): {r['descripcion'][:80]}")
            print(f"  Motivo: {r['motivo']}")
            print(f"  Traer: {r['orden_traer']}")
        if not resultados:
            print("Sin resultados")
        return 0

    print(f"Comando desconocido: {argv[0]}")
    return 1


if __name__ == "__main__":
    sys.exit(main())
