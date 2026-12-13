#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""SIN1213 · repos desde Instagram: menciones → verificación en GitHub → libro de recomendaciones.

Lee las fichas de actividad de Instagram (actividad_instagram / actividad_instagram_web),
sobre todo la colección «programación», extrae repos (owner/repo, enlaces github.com) y
nombres de proyecto, los verifica con `gh api` (404 se busca por nombre y solo se acepta
con descripción coherente), descarta excluidas/revisar de config/repos-libreria-1213.json
y lo ya presente en la Librería, y crea en libro_recomendaciones.py propuestas
(estado propuesta, origen instagram, enlace y post). Sin red en las pruebas: gh inyectado.
"""

from __future__ import annotations

import json
import os
import re
import subprocess
import unicodedata
from urllib.parse import quote

RAIZ = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
RUTA_CONFIG = os.path.join(RAIZ, "config", "repos-libreria-1213.json")
ORIGEN = "instagram"
AREA = "ia"
PIEZA_BASE = "instagram"

_RE_REPO = re.compile(r"(?<![\w.-])([A-Za-z0-9][\w-]*)/([A-Za-z0-9][\w.\-]*)(?![\w./-])")
_RE_URL = re.compile(r"https?://(?:www\.)?github\.com/([^\s\"'<>\]\)]+)", re.I)
_RE_PROYECTO = re.compile(r"\b([A-Z][A-Za-z0-9]+(?:[A-Z][a-z]+)+|[A-Z][a-z]+(?:[A-Z][a-z]+)+)\b")
_STOP = {"github", "instagram", "programación", "programacion", "código", "codigo", "hoy", "mira", "prueba"}

def _norm(texto):
    return unicodedata.normalize("NFC", unicodedata.normalize("NFD", str(texto or ""))
                                 .encode("ascii", "ignore").decode("ascii")).lower()

def _es_repo(texto):
    p = texto.lower().rstrip(".,;:)]}\"'")
    if p.count("/") != 1 or " " in p or p.startswith((". ",)):
        return None
    owner, repo = p.split("/", 1)
    if not re.fullmatch(r"[a-z0-9][\w-]*", owner) or not re.fullmatch(r"[a-z0-9][\w.-]*", repo):
        return None
    if repo in ("saved", "collections", "following", "explore") or owner in ("www", "instagram"):
        return None
    return f"{owner}/{repo}"

def extraer_menciones(ficha):
    """Menciones de una ficha: repos `owner/repo` y enlaces github.com, más nombres de proyecto."""
    titulo = str(ficha.get("titulo") or ficha.get("texto") or ficha.get("name") or "").strip()
    if not titulo:
        return []
    salida, vistos, rangos = [], set(), []
    for m in _RE_URL.finditer(titulo):
        crudo = m.group(1).split("/")[0] + "/" + (m.group(1).split("/")[1] if "/" in m.group(1) else "")
        repo = _es_repo(crudo)
        if repo and repo not in vistos:
            vistos.add(repo)
            rangos.append(m.span())
            salida.append({"tipo": "repo", "mencion": repo, "ficha": ficha})
    for m in _RE_REPO.finditer(titulo):
        repo = _es_repo(m.group(0))
        if repo and repo not in vistos:
            vistos.add(repo)
            rangos.append(m.span())
            salida.append({"tipo": "repo", "mencion": repo, "ficha": ficha})
    for m in _RE_PROYECTO.finditer(titulo):
        if any(inicio <= m.start() < fin for inicio, fin in rangos):
            continue
        nombre = m.group(1)
        if nombre.lower() not in _STOP and len(nombre) >= 4 and nombre not in vistos:
            vistos.add(nombre)
            salida.append({"tipo": "proyecto", "mencion": nombre, "ficha": ficha})
    return salida

def _gh(args):
    """gh real: (código, stdout). Nunca lanza."""
    try:
        r = subprocess.run(["gh"] + args, capture_output=True, text=True, timeout=30)
        return r.returncode, r.stdout or ""
    except Exception:
        return 1, ""

def _datos_repo(datos):
    if not isinstance(datos, dict) or not datos.get("full_name"):
        return None
    lic = datos.get("license") or {}
    return {"repo": datos["full_name"], "url": datos.get("html_url") or f"https://github.com/{datos['full_name']}",
            "descripcion": datos.get("description") or "", "archivado": bool(datos.get("archived")),
            "licencia": lic.get("spdx_id") or lic.get("name") or "sin licencia declarada",
            "estrellas": datos.get("stargazers_count") or 0}

def _coherente(contexto, descripcion):
    """¿La descripción del candidato casa con el contexto del post? (solo señales fuertes)."""
    ctx, desc = _norm(contexto), _norm(descripcion)
    if not ctx or not desc:
        return False
    palabras = [p for p in re.findall(r"[a-z]{3,}", ctx) if p not in _STOP]
    if not palabras:
        return False
    return sum(1 for p in palabras if p in desc) >= 2 or any(p in desc for p in ("search", "busqueda", "ai", "ia"))

def verificar(mencion, contexto, gh=None):
    """Verifica una mención con gh: existe, nombre canónico, archivado, licencia.

    Un 404 se busca por nombre (`search/repositories`) y solo se acepta un candidato
    con descripción coherente con el contexto; en caso contrario devuelve None."""
    gh = gh or _gh
    nombre = mencion.split("/")[-1] if "/" in mencion else mencion
    if "/" in mencion:
        codigo, salida = gh(["api", f"repos/{mencion}"])
        if codigo == 0:
            datos = _datos_repo(json.loads(salida)) if salida.strip() else None
            if datos:
                return datos
    codigo, salida = gh(["api", f"search/repositories?q={quote(nombre + ' in:name')}&per_page=5"])
    if codigo != 0 or not salida.strip():
        return None
    try:
        items = json.loads(salida).get("items") or []
    except (ValueError, AttributeError):
        return None
    if "/" in mencion:
        dueno = mencion.split("/", 1)[0].lower()
        for item in items:
            datos = _datos_repo(item)
            if datos and datos["repo"].split("/")[0].lower() == dueno and _coherente(contexto, datos["descripcion"]):
                return datos
    for item in items:
        datos = _datos_repo(item)
        if datos and _coherente(contexto, datos["descripcion"]):
            return datos
    return None

def _leer_config(ruta):
    try:
        with open(ruta or RUTA_CONFIG, encoding="utf-8") as f:
            datos = json.load(f)
    except (OSError, ValueError):
        return set(), set(), set(), set()
    def claves(seccion):
        return {_es_repo(k) for k in (datos.get(seccion) or {}) if _es_repo(k)} if isinstance(datos.get(seccion), dict) else set()
    paquetes = datos.get("paquetes") or []
    en_libreria = {(_es_repo(p.get("repo", "")) or "") for p in paquetes if isinstance(p, dict)}
    en_libreria.discard("")
    en_libreria |= {_es_repo(k) for k in (datos.get("duplicadas") or {}) if _es_repo(k)}
    return claves("excluidas"), claves("revisar"), en_libreria, {_es_repo(k) for k in (datos.get("sin_repo") or {}) if _es_repo(k)}

def _clave(repo):
    return repo.lower() if repo else ""

def _recomendado(repo, existentes):
    """True si una recomendación existente ya cita este repo (anti-duplicados entre pasadas)."""
    clave = _clave(repo)
    if not clave:
        return False
    for rec in existentes or []:
        texto = _norm(rec.get("texto") if isinstance(rec, dict) else rec)
        if clave in texto or repo in texto or f"github.com/{repo.lower()}" in texto:
            return True
    return False

def procesar(fichas, gh=None, crear=None, ruta_config=None, existentes=None, solo_programacion=True):
    """Procesa fichas de Instagram: extrae, verifica, filtra y crea recomendaciones.

    `crear(texto, area, pieza_base)` es libro_recomendaciones.crear_recomendacion por
    defecto (inyectable en pruebas). Devuelve un resumen con creadas/descartadas/motivos."""
    if crear is None:
        import libro_recomendaciones as _LR
        crear = _LR.crear_recomendacion
    excluidas, revisar, en_libreria, sin_repo = _leer_config(ruta_config)
    motivos, creadas, verificados = {}, 0, set()
    def descarta(motivo):
        motivos[motivo] = motivos.get(motivo, 0) + 1
    fichas = [f for f in (fichas or []) if isinstance(f, dict) and (f.get("titulo") or f.get("texto"))]
    if solo_programacion:
        fichas = [f for f in fichas if _norm(f.get("coleccion")) == "programacion"]
    for ficha in fichas:
        contexto = " ".join(str(ficha.get(k) or "") for k in ("titulo", "texto", "autor", "coleccion"))
        for mencion in extraer_menciones(ficha):
            clave = _clave(mencion["mencion"])
            if mencion["tipo"] == "repo":
                if clave in excluidas: descarta("excluida"); continue
                if clave in revisar: descarta("revisar"); continue
                if clave in sin_repo or clave in en_libreria or _recomendado(clave, existentes) or clave in verificados:
                    descarta("en_libreria_o_recomendado"); continue
            elif any(_norm(mencion["mencion"]) == _clave(r).split("/")[-1] for r in list(excluidas) + list(revisar) + list(en_libreria)):
                descarta("en_libreria_o_recomendado"); continue
            verificado = verificar(mencion["mencion"], contexto, gh)
            if not verificado: descarta("sin_verificar"); continue
            canon = _clave(verificado["repo"])
            if canon in excluidas: descarta("excluida"); continue
            if canon in revisar: descarta("revisar"); continue
            if canon in en_libreria or canon in verificados or _recomendado(canon, existentes):
                descarta("en_libreria_o_recomendado"); continue
            texto = _texto_recomendacion(verificado, ficha, mencion["mencion"])
            try:
                crear(texto, AREA, PIEZA_BASE)
            except Exception:
                descarta("sin_verificar"); continue
            verificados.add(canon); creadas += 1
            existentes = list(existentes or []) + [{"texto": texto}]
    return {"ok": True, "creadas": creadas, "descartadas": sum(motivos.values()), "motivos": motivos}

def cargar_fichas(dir_fichas=None):
    """Lee las fichas guardadas de Instagram (~/.starseed/actividad/fichas/*.json)."""
    dir_fichas = dir_fichas or os.path.expanduser("~/.starseed/actividad/fichas")
    salida = []
    if not os.path.isdir(dir_fichas):
        return salida
    for nombre in sorted(os.listdir(dir_fichas)):
        try:
            with open(os.path.join(dir_fichas, nombre), encoding="utf-8") as f:
                contenido = json.load(f)
        except (OSError, ValueError):
            continue
        fichas = contenido.get("fichas") if isinstance(contenido, dict) else contenido
        if not nombre.endswith(".json"):
            continue
        if isinstance(fichas, list):
            salida.extend(f for f in fichas if isinstance(f, dict))
    return salida

def pasada_sintesis(fichas=None, dir_fichas=None, **kwargs):
    """Punto de entrada desde la síntesis diaria: lee fichas de Instagram y propone repos nuevos."""
    fichas = fichas if fichas is not None else cargar_fichas(dir_fichas)
    if "existentes" not in kwargs:
        try:
            import libro_recomendaciones as _LR
            kwargs["existentes"] = _LR.listar_recomendaciones()
        except Exception:
            kwargs["existentes"] = []
    return procesar(fichas, **kwargs)

def _texto_recomendacion(verificado, ficha, mencion):
    repo, url = verificado["repo"], verificado["url"]
    enlace = str(ficha.get("enlace") or "").strip()
    titulo = str(ficha.get("titulo") or "").strip()[:200]
    extra = "; ".join(p for p in (f"licencia {verificado['licencia']}",
                                  "archivado" if verificado.get("archivado") else None,
                                  f"★{verificado.get('estrellas', 0)}" if verificado.get("estrellas") else None) if p)
    desc = (verificado.get("descripcion") or "")[:200]
    return (f"Probar el repo {repo} desde Instagram (mención «{mencion}»): {desc or titulo}. "
            f"Verificado en GitHub{f' ({extra})' if extra else ''}. Origen: {ORIGEN}, "
            f"post {enlace} — {titulo}. Enlace: {url}.")

if __name__ == "__main__":
    import sys
    print(json.dumps(pasada_sintesis(), ensure_ascii=False))

