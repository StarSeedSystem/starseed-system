#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Textos y aviso al canal Principal cuando se publica un lote (contrato-capas §2). Siempre dicen el medio."""
import os
import re
import sys

DIRECTORIO = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, DIRECTORIO)
from capas_lote import MEDIO_DE_CAPA, NOMBRE_DE_CAPA  # noqa: E402

MAX_TEXTO = 600
MAX_LISTA = 6
_PREFIJO = re.compile(r"^[^:]{0,80}·\s*[A-Za-z][A-Za-z0-9_-]*\d[A-Za-z0-9_-]*\s*:\s*")
_ID_FINAL = re.compile(r"\s*\([A-Z]{2,8}\d{3,5}[A-Za-z]*\)\s*$")


def _y(items):
    items = list(items)
    if len(items) <= 1:
        return "".join(items)
    return ", ".join(items[:-1]) + " y " + items[-1]


def _recorta(t, n):
    t = " ".join(str(t or "").split())
    return t if len(t) <= n else t[: n - 1].rstrip() + "…"


def _limpio(asunto):
    a = _ID_FINAL.sub("", _PREFIJO.sub("", str(asunto or "").strip()))
    return _recorta(a, 70)


def _cambios(asuntos):
    """(lista de hasta 6 textos llanos, total). Los commits «salvavidas» no cuentan: son copias de trabajo."""
    reales = [a for a in (asuntos or []) if str(a or "").strip() and not str(a).strip().lower().startswith("salvavidas")]
    if not reales:
        reales = [a for a in (asuntos or []) if str(a or "").strip()]
    textos = []
    for a in reales:
        t = _limpio(a)
        if t and t not in textos:
            textos.append(t)
    return textos, len(textos)


def _lista(textos, total):
    if not total:
        return ""
    vistos = textos[:MAX_LISTA]
    s = "; ".join(vistos)
    if total > len(vistos):
        s += "; … y %d más" % (total - len(vistos))
    return s


def _tope(texto):
    return texto if len(texto) <= MAX_TEXTO else texto[: MAX_TEXTO - 1].rstrip() + "…"


def texto_aplicada(clasificacion, asuntos, sha):
    """«Actualización aplicada · interfaz y servicios · por … · N cambios: … · no hace falta reinstalar nada»."""
    c = clasificacion or {}
    capas = [x for x in (c.get("capas") or ["datos"]) if x in MEDIO_DE_CAPA]
    aplicadas = [x for x in capas if x != "nativa"]
    textos, total = _cambios(asuntos)
    cab = "%s" % _y(NOMBRE_DE_CAPA[x] for x in aplicadas) if aplicadas else None
    if cab is None:
        partes = ["Actualización publicada", "solo cambió la capa nativa (apps)",
                  "por la web no llega nada nuevo"]
    else:
        medios = _y(MEDIO_DE_CAPA[x] for x in aplicadas)
        partes = ["Actualización aplicada", cab, "por " + medios]
    if total:
        partes.append("%d cambio%s: %s" % (total, "" if total == 1 else "s", _lista(textos, total)))
    if c.get("reinstalar"):
        partes.append("lo nativo espera en la lista de compilaciones")
    else:
        partes.append("no hace falta reinstalar nada")
    if sha:
        partes.append(str(sha)[:8])
    return _tope(" · ".join(partes) + ".")


def texto_en_lista(n_cambios, asuntos, importante=False):
    """Pregunta a Maggasukha por la compilación de prueba (capa nativa). Dice el medio."""
    n = int(n_cambios or 0)
    textos, total = _cambios(asuntos)
    uno = n == 1
    cab = ("Hay %d cambio%s que solo llega%s con una compilación de prueba de las apps (capa nativa), "
           "por la compilación de las apps y su actualización desde dentro o reinstalación."
           % (n, "" if uno else "s", "" if uno else "n"))
    if total:
        cab += " Son: %s." % _lista(textos, total)
    cab += " Es importante: ¿la compilamos ya, Maggasukha?" if importante else " ¿Apruebas compilarla, Maggasukha?"
    return _tope(cab)


def texto_queda_en_lista(n_cambios):
    """Coletilla del aviso del lote cuando hay capa nativa: NO pregunta (la pregunta, una sola vez y con sus
    recordatorios, la hace el director de pruebas al abrir la lista de compilaciones)."""
    n = max(1, int(n_cambios or 0))
    uno = n == 1
    return ("Además, %d cambio%s solo llega%s a las apps instaladas con una compilación de prueba: queda%s en la "
            "lista de compilaciones hasta que la apruebes." % (n, "" if uno else "s", "" if uno else "n", "" if uno else "n"))


def avisar(texto, publicar=None):
    """Publica el aviso en el canal Principal. Nunca lanza; devuelve True si salió. Con `publicar` inyectado
    (callable(texto) → algo truthy o dict con «ok») no toca nada real."""
    try:
        if publicar is None:
            import sincronizador_direccion as SD

            def publicar(t):
                return SD.publicar_en_canal_especializado("principal", t, de="director de producción",
                                                          origen="autopublicacion")
        r = publicar(texto)
        if isinstance(r, dict):
            return bool(r.get("ok"))
        return bool(r) if r is not None else True
    except Exception:  # noqa: BLE001
        return False
