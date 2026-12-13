#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Capas de actualización de un lote publicado (contrato-capas §1). PURO: sin disco, sin red, sin git.

Dado el conjunto de rutas cambiadas dice en qué capa(s) cae, por qué medio llega cada una, si hace falta
reinstalar las apps y a qué canal de producción pertenece el cambio."""
import re

#: De la más grave a la más leve (contrato §1).
ORDEN_CAPAS = ("nativa", "interfaz", "sw", "modelos", "servicios", "datos")

#: Cómo llega cada capa, en llano (siempre se dice el medio).
MEDIO_DE_CAPA = {
    "nativa": "la compilación de las apps (de prueba u oficial) y su actualización desde dentro o reinstalación",
    "interfaz": "la web (GitHub → Vercel) y la pantalla de MetaGenesis",
    "sw": "la web (GitHub → Vercel), con el service worker nuevo al abrir la app",
    "modelos": "la descarga verificada en cada neurona",
    "servicios": "los servicios de MetaGenesis de la Mac, el A1 y la Maggabox, que se recargan solos",
    "datos": "los datos en vivo (Mac, A1, Maggabox y Supabase)",
}

#: Nombre corto de cada capa para personas.
NOMBRE_DE_CAPA = {
    "nativa": "apps nativas", "interfaz": "interfaz", "sw": "service worker",
    "modelos": "modelos", "servicios": "servicios", "datos": "datos",
}

CANALES = ("principal", "general", "audiovisual", "contactos")

_ES_PRUEBA = re.compile(r"(^|/)(test_[^/]*\.py|[^/]*_test\.py|__tests__/.*|[^/]*\.(test|spec)\.[cm]?[jt]sx?)$")


def _limpia(ruta):
    r = str(ruta or "").strip().replace("\\", "/")
    while r.startswith("./"):
        r = r[2:]
    return r.lstrip("/")


def es_prueba(ruta):
    return bool(_ES_PRUEBA.search(_limpia(ruta)))


def capa_de_ruta(ruta):
    """Capa de UNA ruta (tabla §1). Lo que no encaje en nada es `datos`."""
    p = _limpia(ruta)
    base = p.rsplit("/", 1)[-1]
    if p.startswith("native/") or "src-tauri/" in p or p == ".github/workflows/native-build.yml":
        return "nativa"
    if p == "config/capas-astraura.json" or re.search(r"(^|/)manifiestos?[-_]?modelos?[^/]*$", p) \
            or p.startswith("config/modelos"):
        return "modelos"
    if re.match(r"^public/sw-[^/]*\.js$", p) or p.startswith("src/lib/pwa/"):
        return "sw"
    if p.startswith("src/") or p.startswith("public/") or base in ("package.json", "package-lock.json", "tsconfig.json") \
            or re.match(r"^(next|tailwind|postcss)\.config\.[^/]+$", p):
        return "interfaz"
    if p.startswith(("scripts/", "deploy/", ".github/")):
        return "servicios"
    return "datos"


def capas_de_archivos(rutas):
    """Clasifica un lote. Las pruebas siguen a lo que prueban y no cuentan solas: un lote vacío o solo de
    pruebas es `datos`."""
    limpias = []
    for r in rutas or []:
        p = _limpia(r)
        if p and p not in limpias:
            limpias.append(p)
    reales = [p for p in limpias if not es_prueba(p)]
    pruebas = [p for p in limpias if es_prueba(p)]
    por_capa = {}
    for p in reales:
        por_capa.setdefault(capa_de_ruta(p), []).append(p)
    if not por_capa:
        por_capa["datos"] = []
    capas = [c for c in ORDEN_CAPAS if c in por_capa]
    for p in pruebas:  # la prueba va con la capa de lo que prueba; si esa no está, con la principal
        c = capa_de_ruta(p)
        por_capa.setdefault(c if c in por_capa else capas[0], []).append(p)
    medios = []
    for c in capas:
        if MEDIO_DE_CAPA[c] not in medios:
            medios.append(MEDIO_DE_CAPA[c])
    return {
        "capas": capas,
        "principal": capas[0],
        "por_capa": {c: por_capa[c] for c in capas},
        "reinstalar": "nativa" in capas,
        "medios": medios,
        "directo": "nativa" not in capas,
    }


# ── canal de producción del cambio ───────────────────────────────────────────────────────────────────────────
_AUDIOVISUAL = ("audiovisual", "diseño", "diseno", "produccion-starseed", "higgsfield", "protomolecula",
                "starseed-estudio")
_CONTACTOS = ("contactos", "alcance", "difusion", "difusión")
_PRINCIPAL = ("director", "canal principal", "presidente")


def _hay(texto, claves):
    return any(c in texto for c in claves)


def canal_de(tareas, rutas):
    """`principal` | `general` | `audiovisual` | `contactos`. Se mira el prefijo de la tarea (o su asunto) y las
    rutas: diseño/audiovisual → audiovisual; contactos/alcance/difusión → contactos; director/presidente →
    principal; lo demás → general. Las rutas solo cuentan para audiovisual y contactos (casi todo el puente
    se llama «director_…» y no es del canal Principal)."""
    t = " ".join(str(x) for x in (tareas or [])).lower()
    r = " ".join(_limpia(x) for x in (rutas or [])).lower()
    if _hay(t, _AUDIOVISUAL) or _hay(r, _AUDIOVISUAL):
        return "audiovisual"
    if _hay(t, _CONTACTOS) or _hay(r, _CONTACTOS):
        return "contactos"
    if _hay(t, _PRINCIPAL) or "canal principal" in r or "presidente" in r:
        return "principal"
    return "general"


# ── ids de tarea de los asuntos de commit ────────────────────────────────────────────────────────────────────
_ID_ANTES_DE_DOSPUNTOS = re.compile(r"·\s*([A-Za-z][A-Za-z0-9_-]*\d[A-Za-z0-9_-]*)\s*:")
_ID_ENTRE_PARENTESIS = re.compile(r"\(([A-Z]{2,8}\d{3,5}[A-Za-z]*)\)\s*$")


def ids_de_tareas(asuntos):
    """Ids de tarea de asuntos como «OLA · ID: texto», «salvavidas · ID: …» o «fix…(ID)». Sin repetir."""
    salida = []
    for a in asuntos or []:
        a = str(a or "")
        for rx in (_ID_ANTES_DE_DOSPUNTOS, _ID_ENTRE_PARENTESIS):
            m = rx.search(a)
            if m and m.group(1) not in salida:
                salida.append(m.group(1))
                break
    return salida
