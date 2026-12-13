#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Catálogo de skills 1213: indexa todas las skills de colecciones grandes que NO
entraron por la selección (lista blanca), para búsqueda bajo demanda.
Salida: ~/.starseed/catalogos/skills-1213.jsonl (fuera del repo, se regenera)."""
from __future__ import annotations
import json
import os
import re
import shlex
import sys
from pathlib import Path
from typing import Any

RAIZ = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
SELECCION = os.path.join(RAIZ, "config", "skills-seleccion-1213.json")
CATALOGO_DIR = os.path.expanduser("~/.starseed/catalogos")
CATALOGO_SALIDA = os.path.join(CATALOGO_DIR, "skills-1213.jsonl")
_IGN = {".git", "node_modules", "__pycache__", ".venv", "venv", "dist", "build"}

# Carpetas de traducción que se evitan al elegir la ruta principal
_CARPETAS_TRADUCCION = {"docs", "i18n", "locales", "translations"}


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


def _es_ruta_traduccion(ruta: Path, raiz_repo: Path) -> bool:
    """True si la ruta está bajo una carpeta de traducción (docs/<idioma>/, i18n/, locales/, translations/)."""
    try:
        relativa = ruta.relative_to(raiz_repo)
    except ValueError:
        return False
    partes = relativa.parts
    if not partes:
        return False
    # Primera parte es carpeta de traducción conocida
    if partes[0] in _CARPETAS_TRADUCCION:
        return True
    # docs/<idioma>/ (p.ej. docs/ja-JP/, docs/es-ES/)
    if partes[0] == "docs" and len(partes) > 1:
        return True
    return False


def _clave_skill(repo: str, nombre: str) -> tuple[str, str]:
    """Clave única para desduplicar: (repo, nombre)."""
    return (repo, nombre)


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
    Desduplica: una entrada por (repo, nombre), ruta más corta no-traducción.
    Returns: número de skills indexadas."""
    coleccion = colecciones.get(repo)
    if not coleccion:
        return 0

    blancos = skills_en_lista_blanca(coleccion)
    repo_dir = Path(base) / normalizar_repo(repo)
    skills = listar_skills_repo(repo_dir)

    # Agrupar por (repo, nombre) para desduplicar
    por_clave: dict[tuple[str, str], list[tuple[str, Path, dict[str, Any]]]] = {}
    for nombre, ruta, fm in skills:
        if nombre in blancos:
            continue
        clave = _clave_skill(repo, nombre)
        por_clave.setdefault(clave, []).append((nombre, ruta, fm))

    Path(salida).parent.mkdir(parents=True, exist_ok=True)
    indexadas = 0
    with open(salida, "a", encoding="utf-8") as f:
        for clave, variantes in por_clave.items():
            # Elegir la mejor variante: ruta más corta que NO sea traducción
            no_trad = [(n, r, fm) for n, r, fm in variantes if not _es_ruta_traduccion(r, repo_dir)]
            if no_trad:
                # La de ruta más corta (menos componentes)
                principal = min(no_trad, key=lambda x: len(x[1].parts))
            else:
                # Todas son traducción: coger la más corta
                principal = min(variantes, key=lambda x: len(x[1].parts))

            nombre_p, ruta_p, fm_p = principal
            alternativas = []
            for n, r, fm in variantes:
                if r == ruta_p:
                    continue
                alternativas.append({
                    "ruta": str(r),
                    "descripcion": fm.get("description", ""),
                    "etiquetas": fm.get("tags", []) if isinstance(fm.get("tags"), list) else [],
                })

            entrada = {
                "nombre": nombre_p,
                "descripcion": fm_p.get("description", ""),
                "repo": repo,
                "ruta": str(ruta_p),
                "etiquetas": fm_p.get("tags", []) if isinstance(fm_p.get("tags"), list) else [],
                "alternativas": alternativas,
            }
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
    """Calcula puntaje de relevancia (mayor = mejor).
    Para consultas multi-palabra: cada palabra suma puntos si está en nombre (más)
    o descripción (menos); gana quien cubre más palabras."""
    consulta = consulta.lower()
    palabras = [p for p in consulta.split() if p]
    if not palabras:
        return 0

    score = 0
    nombre = entrada.get("nombre", "").lower()
    desc = entrada.get("descripcion", "").lower()
    etiquetas = [e.lower() for e in entrada.get("etiquetas", [])]

    # Si la consulta completa coincide exactamente (compatibilidad hacia atrás)
    if consulta == nombre:
        score += 100
    elif nombre.startswith(consulta):
        score += 50
    elif consulta in nombre:
        score += 30
    if consulta in desc:
        score += 10
    for et in etiquetas:
        if consulta == et:
            score += 40
        elif consulta in et:
            score += 20

    # Puntuación por palabras individuales (nueva lógica multi-palabra)
    palabras_en_nombre = 0
    palabras_en_desc = 0
    palabras_en_etiquetas = 0

    for palabra in palabras:
        en_nombre = palabra in nombre
        en_desc = palabra in desc
        en_et = any(palabra in et for et in etiquetas)

        if en_nombre:
            score += 25
            palabras_en_nombre += 1
        if en_desc:
            score += 8
            palabras_en_desc += 1
        if en_et:
            score += 15
            palabras_en_etiquetas += 1

    # Bonus por cobertura: más palabras de la consulta cubiertas = mejor
    total_palabras = len(palabras)
    cubiertas = sum(1 for p in palabras if p in nombre or p in desc or any(p in et for et in etiquetas))
    if cubiertas > 0:
        # Bonus proporcional a la fracción de palabras cubiertas
        score += int(30 * cubiertas / total_palabras)

    return score


def _generar_orden_traer(
    repo: str,
    nombre: str,
    ruta: str,
    host: str = "starseed-maggabox",
    ide: str = "claude"
) -> str:
    """Genera el comando para traer una skill: rsync + enlace (sin pisar).
    Usa $HOME SIN comillas (para que se expanda), shlex.quote para rutas remotas y nombres con espacios,
    y solo crea el enlace si rsync tiene éxito."""
    repo_norm = normalizar_repo(repo)
    home = "$HOME"
    destino_base = f"{home}/.starseed/skills-bajo-demanda/{repo_norm}/{nombre}"
    ide_destinos = {
        "claude": f"{home}/.claude/skills",
        "agents": f"{home}/.agents/skills",
        "codex": f"{home}/.codex/skills",
        "hermes": f"{home}/.hermes/skills",
    }
    destino_ide = ide_destinos.get(ide, f"{home}/.claude/skills")
    enlace_destino = f"{destino_ide}/{nombre}"

    # Para ruta remota: usar shlex.quote
    # Para nombre en echo: usar shlex.quote
    # Para rutas locales con $HOME: NO usar shlex.quote (rompe la expansión de $HOME)
    # Pero para rsync local, tanto origen como destino pueden tener espacios -> usar comillas dobles
    ruta_q = shlex.quote(ruta) if host and host != "localhost" else ruta
    nombre_q = shlex.quote(nombre)
    destino_base_q = f'"{destino_base}"'
    enlace_destino_q = f'"{enlace_destino}"'
    destino_ide_q = f'"{destino_ide}"'
    ruta_local_q = f'"{ruta}"' if not (host and host != "localhost") else shlex.quote(ruta)

    if host and host != "localhost":
        # Desde fuera de la Maggabox: rsync con host, ruta remota quoted
        rsync_cmd = f"rsync -a {host}:{ruta_q}/ {destino_base_q}/"
    else:
        # En la propia Maggabox: copia local, origen y destino quoted para espacios
        rsync_cmd = f"rsync -a {ruta_local_q}/ {destino_base_q}/"

    # Crear directorio destino, rsync, y SOLO si rsync OK: verificar SKILL.md y crear enlace sin pisar
    # Usar -L para detectar symlinks rotos también
    mkdir_cmd = f'mkdir -p {destino_base_q}'
    test_skill = f'test -f {destino_base_q}/SKILL.md'
    check_link = f'[ -L {enlace_destino_q} ] || [ -e {enlace_destino_q} ]'
    link_cmd = f'mkdir -p {destino_ide_q} && ln -s {destino_base_q} {enlace_destino_q}'
    echo_exists = f'echo "ya existe, no se pisa: {nombre_q}"'

    # Si el enlace ya existe -> mensaje; si no -> crear enlace
    ln_block = f"if {check_link}; then {echo_exists}; else {link_cmd}; fi"

    return f"{mkdir_cmd} && {rsync_cmd} && {test_skill} && {ln_block}"


def buscar_capacidad(
    consulta: str,
    catalogo: str = CATALOGO_SALIDA,
    max_resultados: int = 5,
    host: str = "starseed-maggabox",
    ide: str = "claude"
) -> list[dict[str, Any]]:
    """Busca en el catálogo y devuelve top N con motivo y orden para traer UNA skill.
    host: host remoto para rsync (default starseed-maggabox, vacío para local)
    ide: IDE destino para el enlace (claude, agents, codex, hermes)"""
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
        orden = _generar_orden_traer(repo, nombre, ruta, host, ide)
        salida.append({
            "nombre": nombre,
            "descripcion": entrada["descripcion"],
            "repo": repo,
            "ruta": ruta,
            "etiquetas": entrada["etiquetas"],
            "alternativas": entrada.get("alternativas", []),
            "motivo": f"Coincide con '{consulta}' (puntaje {score})",
            "orden_traer": orden,
        })
    return salida


def main(argv: list[str] | None = None) -> int:
    """CLI: indexar o buscar."""
    argv = argv or sys.argv[1:]
    if not argv:
        print("Uso: catalogo_skills_1213.py indexar [--base DIR] [--salida ARCHIVO]")
        print("       catalogo_skills_1213.py buscar <consulta> [--catalogo ARCHIVO] [--max N] [--host HOST] [--ide IDE]")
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
        ide = "claude"
        for i, arg in enumerate(argv[2:], 2):
            if arg == "--catalogo" and i < len(argv) - 1:
                catalogo = argv[i + 1]
            elif arg == "--max" and i < len(argv) - 1:
                max_res = int(argv[i + 1])
            elif arg == "--host" and i < len(argv) - 1:
                host = argv[i + 1]
            elif arg == "--ide" and i < len(argv) - 1:
                ide = argv[i + 1]
        resultados = buscar_capacidad(consulta, catalogo, max_res, host, ide)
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