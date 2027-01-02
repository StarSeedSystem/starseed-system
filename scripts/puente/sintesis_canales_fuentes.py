#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""SIN1222 · De qué se alimenta cada síntesis: el repositorio, lo que manda la Mac, Google Drive y la web pública.

Todo lo que sale de aquí es DATO, no instrucciones. Solo fuentes públicas y sin sesión; un fallo de una fuente se anota
en `faltan` y nunca tumba la síntesis. `abrir(url) -> bytes` se inyecta en las pruebas.
"""
from __future__ import annotations

import json
import os
import re
import subprocess
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET
from datetime import date, datetime, timedelta, timezone

import sintesis_canales as SC

RAIZ = os.environ.get("STARSEED_ROOT") or os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
AGENTE_WEB = "Mozilla/5.0 (compatible; sintesis-diaria/1.0)"
TOPE_WEB = 6

#: Rotación de temas (uno por día de la semana, de lunes a domingo). Categorías, nunca nombres de personas.
TEMAS_DISENO = (
    ("tipografía e identidad visual", "typography"),
    ("interfaces de sistemas operativos y diseño espacial", "spatial ui"),
    ("3D en tiempo real y sombreadores", "webgl shader three.js"),
    ("animación y movimiento", "motion design"),
    ("vídeo, cine y narración visual", "filmmaking"),
    ("diseño generativo y arte de datos", "generative art"),
    ("espacios, objetos y biomímesis", "parametric design"),
)
#: Revistas de diseño con canal público. Cubren todo el diseño, no solo el tema del día.
REVISTAS_DISENO = (
    ("Codrops", "https://tympanus.net/codrops/feed/"), ("Smashing Magazine", "https://www.smashingmagazine.com/feed/"),
    ("Dezeen", "https://www.dezeen.com/feed/"), ("Colossal", "https://www.thisiscolossal.com/feed/"),
    ("Motionographer", "https://motionographer.com/feed/"), ("No Film School", "https://nofilmschool.com/rss.xml"),
    ("Gràffica", "https://graffica.info/feed/"), ("Creative Bloq", "https://www.creativebloq.com/feeds.xml"),
    ("UX Collective", "https://uxdesign.cc/feed"),
)
TEMAS_CONTACTOS = (
    ("redes mesh y comunicaciones libres", "mesh network community"),
    ("democracia directa y gobernanza abierta", "participatory democracy open source"),
    ("economía ecológica y cooperativas", "cooperative ecological economy"),
    ("ecoaldeas y comunidades regenerativas", "ecovillage regenerative community"),
    ("reparar, reutilizar y tecnología abierta", "right to repair open hardware"),
    ("solarpunk, arte y cultura libre", "solarpunk"),
    ("inteligencia artificial abierta y local", "open source local ai"),
)
#: Organizaciones públicas que siempre entran en la rotación, estén o no en la lista de Drive.
#: La consulta propia evita confundirlas con otras que se llaman igual (una marca, una ciudad egipcia).
ORGANIZACIONES_PUBLICAS = tuple({"nombre": nombre, "tipo": "organización", "consulta": consulta} for nombre, consulta in (
    ("Sunseed", '"Sunseed Desert Technology"'),
    ("Damanhur", '"Damanhur" (ecoaldea OR ecovillage OR "spiritual community" OR "intentional community")'),
    ("The Venus Project", '"The Venus Project"'),
    ("Buckminster Fuller Institute", '"Buckminster Fuller Institute"'),
    ("Doughnut Economics Action Lab", '"Doughnut Economics Action Lab"'),
))


def _abrir(url):
    with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": AGENTE_WEB}), timeout=25) as r:
        return r.read(3_000_000)


def _texto(valor, tope=300):
    limpio = re.sub(r"<[^>]+>", " ", str(valor or ""))
    return re.sub(r"\s+", " ", limpio).strip()[:tope]


# ─── Web pública ──────────────────────────────────────────────────────────────

def noticias(consulta, abrir=None, idioma="es-419", tope=TOPE_WEB, dias=7):
    q = urllib.parse.quote("%s when:%dd" % (consulta, dias))
    crudo = (abrir or _abrir)("https://news.google.com/rss/search?q=%s&hl=%s&gl=MX&ceid=MX:es-419" % (q, idioma))
    return [{"titulo": _texto(i.findtext("title"), 200), "enlace": (i.findtext("link") or "").strip(),
             "fecha": _texto(i.findtext("pubDate"), 40)} for i in ET.fromstring(crudo).iter("item")][:tope]


def revistas(ahora, abrir=None, fuentes=REVISTAS_DISENO, dias=6, por_revista=3):
    """Lo último de cada revista de diseño. Una que no conteste no afecta a las demás."""
    from email.utils import parsedate_to_datetime
    salida = []
    for nombre, url in fuentes:
        try:
            propias = []
            for i in ET.fromstring((abrir or _abrir)(url)).iter("item"):
                cuando = parsedate_to_datetime(i.findtext("pubDate"))
                if ahora - cuando <= timedelta(days=dias) and len(propias) < por_revista:
                    propias.append({"revista": nombre, "titulo": _texto(i.findtext("title"), 160), "enlace": (i.findtext("link") or "").strip(),
                                    "resumen": _texto(i.findtext("description"), 260), "fecha": cuando.date().isoformat()})
            salida += propias
        except Exception:  # noqa: BLE001
            continue
    if not salida:
        raise OSError("ninguna revista respondió")
    return salida


def repositorios(consulta, desde, abrir=None, tope=TOPE_WEB):
    q = urllib.parse.quote("%s pushed:>=%s stars:>15" % (consulta, desde))
    d = json.loads((abrir or _abrir)("https://api.github.com/search/repositories?q=%s&sort=updated&per_page=%d" % (q, tope)))
    return [{"titulo": r["full_name"], "enlace": r["html_url"], "que_hace": _texto(r.get("description"), 220),
             "estrellas": r.get("stargazers_count"), "web": r.get("homepage") or None} for r in d.get("items", [])][:tope]


def debates(consulta, abrir=None, tope=TOPE_WEB):
    corte = int((datetime.now(timezone.utc) - timedelta(days=10)).timestamp())
    d = json.loads((abrir or _abrir)("https://hn.algolia.com/api/v1/search?query=%s&tags=story&hitsPerPage=%d&numericFilters=created_at_i>%d"
                                     % (urllib.parse.quote(consulta), tope, corte)))
    return [{"titulo": _texto(h.get("title"), 200), "enlace": h.get("url") or "https://news.ycombinator.com/item?id=%s" % h["objectID"],
             "fecha": str(h.get("created_at"))[:10], "comentarios": h.get("num_comments")} for h in d.get("hits", [])]


def _afin(descripcion, seguidores, consulta):
    """Habla del tema en su presentación y no es un medio masivo ni una cuenta vacía."""
    palabras = [p for p in SC._plano(consulta).split() if len(p) > 3 and p not in ("open", "source", "community", "local")]
    return 50 <= int(seguidores or 0) <= 80_000 and any(p[:9] in SC._plano(descripcion) for p in palabras)


#: Lo único que ve last30days: ni claves, ni llavero, ni cookies, ni la carpeta personal (su casa es una propia).
SOLO_PUBLICO = {"LAST30DAYS_ALLOW_ENGINE_PLAN": "1", "LAST30DAYS_SKIP_KEYCHAIN": "1", "LANG": "C.UTF-8"}


def comunidad(consulta, correr=None, casa=None, tope=TOPE_WEB):
    """Lo más comentado del mes en Reddit, Hacker News y YouTube, con la skill last30days (MIT) en modo público.

    La primera vez se trae sola, en su commit fijo. No usa claves: cada fuente que no contesta queda fuera."""
    import herramientas_1224 as H
    py = H.python_nuevo()
    if not py:
        raise RuntimeError("falta Python 3.12")
    motor = os.path.join(H.traer("mvanhorn/last30days-skill", casa), H.SKILL_LAST30DAYS, "scripts", "last30days.py")
    propia = os.path.join(casa or os.path.expanduser("~"), ".starseed", "last30days")
    os.makedirs(propia, exist_ok=True)
    r = (correr or subprocess.run)(
        [py, "-I", motor, consulta, "--emit", "json", "--quick", "--days", "30", "--no-browser-cookies", "--web-backend", "none",
         "--search", "reddit,hackernews,youtube"],
        capture_output=True, text=True, timeout=180, cwd=propia,
        env={**SOLO_PUBLICO, "HOME": propia, "PATH": os.environ.get("PATH", "")})
    if r.returncode:
        raise RuntimeError("last30days salió con %s" % r.returncode)
    d = json.loads(r.stdout)
    hallado = [{"titulo": _texto(x.get("title"), 160), "enlace": x["url"], "fuente": x.get("source"), "fecha": x.get("published_at"),
                "resumen": _texto(x.get("summary"), 260), "reacciones": sum(v for v in (x.get("engagement") or {}).values() if isinstance(v, (int, float)))}
               for x in d.get("results") or [] if str(x.get("url") or "").startswith("https://")]
    if not hallado and not {"ok", "no-results"} & set((d.get("source_status") or {}).values()):
        raise RuntimeError("ninguna fuente contestó")
    return hallado[:tope]


def redes(consulta, abrir=None, tope=TOPE_WEB):
    """Cuentas públicas de Bluesky y Mastodon que tratan un tema (sin iniciar sesión)."""
    q, salida, fallos = urllib.parse.quote(consulta), [], 0
    bsky = "https://public.api.bsky.app/xrpc/app.bsky.actor."
    try:
        d = json.loads((abrir or _abrir)(bsky + "searchActors?q=%s&limit=25" % q))
        actores = "&".join("actors=" + urllib.parse.quote(a["handle"]) for a in d.get("actors", []))
        perfiles = json.loads((abrir or _abrir)(bsky + "getProfiles?" + actores)).get("profiles", []) if actores else []
        salida += [{"red": "Bluesky", "titulo": _texto(a.get("displayName") or a["handle"], 80), "descripcion": _texto(a.get("description"), 220),
                    "seguidores": a.get("followersCount"), "enlace": "https://bsky.app/profile/" + a["handle"]}
                   for a in perfiles if _afin(a.get("description"), a.get("followersCount"), consulta)][:tope]
    except Exception:  # noqa: BLE001
        fallos += 1
    try:
        d = json.loads((abrir or _abrir)("https://mastodon.social/api/v2/search?type=accounts&q=%s&limit=30" % q))
        salida += [{"red": "Mastodon", "titulo": _texto(a.get("display_name") or a["acct"], 80), "descripcion": _texto(a.get("note"), 220),
                    "seguidores": a.get("followers_count"), "enlace": a.get("url")}
                   for a in d.get("accounts", []) if _afin(_texto(a.get("note"), 900), a.get("followers_count"), consulta)][:tope]
    except Exception:  # noqa: BLE001
        fallos += 1
    if fallos == 2:
        raise OSError("ninguna red respondió")
    return salida[:tope * 2]


# ─── Repositorio y paquetes ───────────────────────────────────────────────────

def integrado(raiz=RAIZ, horas=26, correr=None):
    """Asuntos de lo integrado, sin la contabilidad automática del enjambre."""
    salida = (correr or (lambda c: subprocess.run(c, capture_output=True, text=True, timeout=60).stdout))(
        ["git", "-C", raiz, "log", "--no-merges", "--since=%d hours ago" % horas, "--format=%h|%cI|%s"])
    filas = []
    for linea in salida.splitlines():
        sha, _, resto = linea.partition("|")
        cuando, _, asunto = resto.partition("|")
        if asunto and not re.match(r"(chore|merge)\b|salvavidas", asunto, re.I):
            filas.append({"sha": sha, "cuando": cuando[:16], "asunto": asunto[:260]})
    return filas[:90]


def paquete(canal, base=None, ahora=None):
    """Lo último que mandó la Mac para ese canal, con su edad en horas (None si nunca llegó)."""
    d = SC.leer_json(os.path.join(SC.base_dir(base), "paquetes", canal + ".json"), None)
    if not isinstance(d, dict):
        return {"edad_h": None}
    ref = (ahora or datetime.now(timezone.utc)).timestamp()
    return {**d, "edad_h": round(max(0, ref - float(d.get("t") or 0)) / 3600, 1)}


# ─── Listas de Google Drive ───────────────────────────────────────────────────

RE_FILA = re.compile(r"^\t?(?P<nombre>[^\t\n][^\n]{1,70})\n(?=\t(?P<tipo>[^\t\n]{3,60})\n)", re.M)
TIPOS_LISTA = ("persona", "proyecto", "comunidad", "organizacion", "organización", "movimiento", "canal", "grupo", "página", "pagina")


def nombres_de_lista(texto, excluidos=()):
    """PURA. Nombres de la tabla «Red de resonancia». Una persona sin apellido no se investiga: no se sabe quién es."""
    fuera = {SC._plano(x) for x in excluidos}
    salida = []
    for m in RE_FILA.finditer(str(texto or "").replace("\r", "").replace("\ufeff", "")):
        nombre, tipo = m["nombre"].strip(), m["tipo"].strip().lower()
        if not tipo.startswith(TIPOS_LISTA) or SC._plano(nombre) in fuera:
            continue
        if tipo.startswith("persona") and len(nombre.split()) < 2:
            continue
        if nombre not in [n["nombre"] for n in salida]:
            salida.append({"nombre": nombre, "tipo": tipo})
    return salida


def _misma_organizacion(a, b):
    """PURA. Uno de los nombres empieza por el otro: «Sunseed» y «Sunseed Tecnologies», «Venus Project» y «The Venus Project»."""
    def palabras(nombre):
        p = re.findall(r"\w+", SC._plano(nombre))
        return p[1:] if p[:1] == ["the"] else p
    corto, largo = sorted((palabras(a), palabras(b)), key=len)
    return bool(corto) and largo[:len(corto)] == corto


def unir_listas(de_drive, excluidos=(), fijas=ORGANIZACIONES_PUBLICAS):
    """PURA. La lista de Drive y después las organizaciones fijas que falten, sin repetidos ni excluidos.

    Las variantes de nombre solo se buscan contra las fijas: entre dos nombres de Drive, «Red Uno» y «Red Uno Dos» son distintos.
    """
    fuera = {SC._plano(x).strip() for x in excluidos}
    salida, vistas = [], set()
    for x in [*de_drive, *fijas]:
        persona = x["tipo"].startswith("persona")
        fija = None if persona else next((o for o in fijas if _misma_organizacion(x["nombre"], o["nombre"])), None)
        clave = SC._plano((fija or x)["nombre"])
        if clave in vistas or SC._plano(x["nombre"]) in fuera or (fija and any(_misma_organizacion(e, fija["nombre"]) for e in fuera)):
            continue
        vistas.add(clave)
        salida.append({**x, "consulta": fija["consulta"]} if fija else dict(x))
    return salida


def _drive_texto(doc):
    from peticiones_notebooklm import _exportar_texto_drive
    return _exportar_texto_drive(doc) or ""


# ─── Contexto de cada síntesis ────────────────────────────────────────────────

def reunir(canal, ahora, base=None, abrir=None, drive=None, raiz=RAIZ, correr=None, mes=None):
    """Todo lo que el redactor puede usar. `faltan` dice qué fuente no contestó."""
    hoy = date.fromisoformat(SC.hoy_mx(ahora))
    ctx, faltan = {"fecha": hoy.isoformat()}, []

    def traer(nombre, fn):
        try:
            r = fn()
            if r:
                ctx[nombre] = r
        except Exception as e:  # noqa: BLE001 — una fuente caída no tumba la síntesis
            faltan.append("%s (%s)" % (nombre, type(e).__name__))

    mac = paquete(canal, base, ahora)
    if mac["edad_h"] is None or mac["edad_h"] > 12:
        faltan.append("datos de la Mac (%s)" % ("nunca llegaron" if mac["edad_h"] is None else "de hace %s h" % mac["edad_h"]))
    if mac["edad_h"] is not None and mac["edad_h"] <= 48:
        ctx["desde_la_mac"] = {k: v for k, v in mac.items() if k not in ("t", "repos_nuevos")}  # los repositorios van aparte, sin modelo
    desde = (hoy - timedelta(days=30)).isoformat()

    if canal == "audiovisual":
        tema, consulta = TEMAS_DISENO[hoy.weekday()]
        ctx["tema_de_hoy"] = tema
        traer("casos_de_produccion", lambda: _casos_diseno())
        traer("noticias_de_diseno", lambda: revistas(ahora, abrir))
        traer("herramientas_abiertas", lambda: repositorios(consulta, desde, abrir))
        traer("debates", lambda: debates(consulta, abrir))
        traer("comunidad_del_mes", lambda: (mes or comunidad)(consulta))
    elif canal == "contactos":
        tema, consulta = TEMAS_CONTACTOS[hoy.weekday()]
        ctx["tema_de_busqueda"] = tema
        import alcance_lista as AL
        leer = drive or _drive_texto
        excluidos = SC.leer_json(os.path.join(SC.base_dir(base), "no-investigar.json"), [])
        de_drive = []

        def cargar():
            texto = leer(AL.RESONANCIA_DOC_ID)
            if not str(texto or "").strip():  # el lector de Drive devuelve vacío cuando falla
                raise OSError("la lista de Drive llegó vacía")
            de_drive.extend(nombres_de_lista(texto, excluidos))
            return [n["nombre"] for n in de_drive]
        traer("lista_de_drive", cargar)
        traer("lista_original", lambda: _texto(leer(AL.MAGGASUKHA_DOC_ID), 3000))
        lista = unir_listas(de_drive, excluidos)
        n = len(lista)
        turno = [lista[(hoy.toordinal() * 5 + i) % n] for i in range(min(5, n))]
        ctx["revisados_hoy"] = [x["nombre"] for x in turno]

        def novedades(x):
            halladas = noticias(x.get("consulta") or '"%s"' % x["nombre"], abrir, dias=30, tope=3)
            if not halladas and not x["tipo"].startswith("persona"):
                ctx.setdefault("sin_novedades", []).append(x["nombre"])
            return halladas
        for x in turno:
            traer("novedades · " + x["nombre"], lambda x=x: novedades(x))
        traer("proyectos_nuevos", lambda: repositorios(consulta, desde, abrir))
        traer("cuentas_publicas", lambda: redes(consulta, abrir))
        traer("noticias_del_tema", lambda: noticias(tema, abrir) + noticias(consulta, abrir, "en-US"))
    else:
        traer("integrado", lambda: integrado(raiz, correr=correr))
    ctx["faltan"] = faltan
    return ctx


def _casos_diseno(home=None):
    d = SC.leer_json(os.path.join(home or os.path.expanduser("~"), ".starseed", "canal", "expedientes.json"), {})
    estados = {"decides": "espera tu decisión", "trabajo": "en trabajo", "espera": "en espera"}
    return [{"numero": c.get("id"), "titulo": _texto(c.get("nombre"), 90), "tipo": _texto(c.get("tipo"), 60),
             "estado": estados.get(c.get("estado"), c.get("estado")), "hay": _texto(c.get("hay")), "falta": _texto(c.get("falta")),
             "enlace": c.get("enlace") or c.get("drive"),
             "ultimo": _texto((c.get("historial") or [{}])[-1].get("que"), 200),
             "fecha": str((c.get("historial") or [{}])[-1].get("fecha", ""))[:10]}
            for c in d.get("casos", []) if c.get("estado") != "descartado"][:20]


def enlaces(ctx):
    """PURA. Todos los enlaces que aparecen en el contexto: los únicos que la síntesis puede citar."""
    return {u.rstrip(").,;»\"'") for u in re.findall(r"https?://[^\s\"\\<>]+", json.dumps(ctx, ensure_ascii=False))}
