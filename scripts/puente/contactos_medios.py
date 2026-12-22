# -*- coding: utf-8 -*-
"""Extracción pura de medios de contacto publicados (CON1222C).
Dado HTML/texto ya descargado, devuelve medios con medio, valor, fuente_url y frase. Sin red."""
from __future__ import annotations
import re
from urllib.parse import urljoin, urlsplit

import alcance_plan as P
import agente_referencias_diseno as R

RE_EMAIL = re.compile(r"[\w.+-]+@[\w-]+(?:\.[\w-]+)+")
RE_FORM = re.compile(r'<form[^>]+action\s*=\s*["\']([^"\']+)["\'][^>]*>(.*?)(?:</form>|\Z)', re.I | re.S)
RE_MAILTO = re.compile(r'href\s*=\s*["\']mailto:([^"\']+)["\']', re.I)
RE_HREF = re.compile(r'href\s*=\s*["\']([^"\']+)["\']', re.I)
RE_LINK_TEXT = re.compile(r'<a[^>]*href\s*=\s*["\'][^"\']*["\'][^>]*>([^<]+)</a>', re.I)
RE_ISSUES_PR = re.compile(r"(?i)/(issues|pulls?)(?:$|[/#?])")
RE_COMMIT = re.compile(r"(?i)/commit/")


def _frase(ctx: str, obj: str, w: int = 120) -> str:
    i = ctx.lower().find(obj.lower())
    if i < 0: return obj[:w]
    a, b = max(0, i - w//2), min(len(ctx), i + len(obj) + w//2)
    return re.sub(r"\s+", " ", ctx[a:b].strip())[:300]


def _abs(base: str, href: str) -> str:
    try: return urljoin(base, href)
    except Exception: return href


def _correos(html: str, base: str) -> list[str]:
    """Los correos que la persona publica como suyos. Los que otros dejan en reseñas o comentarios no lo son."""
    enlazados = [m.group(1).split("?")[0].strip() for m in RE_MAILTO.finditer(html)]
    if enlazados := list(dict.fromkeys(e for e in enlazados if RE_EMAIL.fullmatch(e))):
        return enlazados
    sueltos = list(dict.fromkeys(RE_EMAIL.findall(html)))
    sitio = (urlsplit(base).hostname or "").removeprefix("www.")
    propios = [e for e in sueltos if sitio and e.lower().endswith("@" + sitio)]
    return propios or (sueltos if len(sueltos) == 1 else [])


def _detectar(html: str, base: str) -> list[dict]:
    out = []
    # formulario
    for m in RE_FORM.finditer(html):
        # Un buscador, un carrito o un boletín también son formularios: solo sirve el que deja escribir un mensaje.
        if "<textarea" in m.group(2).lower():
            out.append({"medio": "formulario", "valor": _abs(base, m.group(1)), "fuente_url": base, "frase": _frase(html, m.group(0)[:200])})
    for e in _correos(html, base):
        out.append({"medio": "email", "valor": e, "fuente_url": base, "frase": _frase(html, e)})
    # foro (href + texto plano)
    for m in RE_HREF.finditer(html):
        h = _abs(base, m.group(1))
        if R._https(h) and any(p in _frase(html, m.group(0)).lower() for p in ("foro", "forum", "comunidad", "community")):
            out.append({"medio": "foro", "valor": h, "fuente_url": base, "frase": _frase(html, m.group(0))})
    for m in re.finditer(r'https://[^\s<>"\']+', html):
        h = m.group(0)
        if R._https(h) and any(p in _frase(html, h).lower() for p in ("foro", "forum", "comunidad", "community")):
            if not any(r["valor"] == h for r in out):
                out.append({"medio": "foro", "valor": h, "fuente_url": base, "frase": _frase(html, h)})
    # github discussions
    for m in RE_HREF.finditer(html):
        h = _abs(base, m.group(1))
        if not (R._https(h) and "discussions" in h.lower()): continue
        if RE_ISSUES_PR.search(h) or RE_COMMIT.search(h): continue
        repo = P.repo_de(h)
        if repo:
            out.append({"medio": "github_discussion", "repo": repo, "valor": h, "fuente_url": base, "frase": _frase(html, m.group(0))})
    # chat asistido
    for m in RE_HREF.finditer(html):
        h = _abs(base, m.group(1))
        if not R._https(h): continue
        t = _frase(html, m.group(0)).lower()
        hl = h.lower()
        medio = None
        if "matrix.to" in hl or "matrix" in t: medio = "matrix"
        elif "discord.gg" in hl or "discord.com/invite" in hl or "discord" in t: medio = "discord"
        elif "zulip" in hl or "zulip" in t: medio = "zulip"
        elif "chat" in t: medio = "chat"
        if medio:
            lugar = h
            if medio == "matrix":
                for lm in RE_LINK_TEXT.finditer(html):
                    if m.group(1) in lm.group(0) and (tx := lm.group(1).strip()).startswith("#"):
                        lugar = tx
                        break
            out.append({"medio": medio, "lugar": lugar, "fuente_url": base, "frase": _frase(html, m.group(0))})
    return out


def medios_publicos(paginas: list[dict]) -> list[dict]:
    """Extrae TODOS los medios de contacto publicados, validados por canal_publicado, ordenados."""
    todos = []
    for pg in paginas or []:
        u, h = str(pg.get("url") or ""), str(pg.get("html") or "")
        if u and h: todos.extend(_detectar(h, u))
    val = []
    for m in todos:
        f = {"canal_oficial": {"medio": m["medio"], "valor": m.get("valor") or m.get("lugar", ""), "fuente_url": m["fuente_url"]}}
        if m["medio"] == "github_discussion": f["canal_oficial"]["categoria"] = "general"
        c = P.canal_publicado(f)
        if c: val.append({**c, "frase": m["frase"]})
    val.sort(key=lambda x: {"formulario":0,"email":1,"foro":2,"github_discussion":3,"asistido":4}.get(x["medio"], 99))
    return val
