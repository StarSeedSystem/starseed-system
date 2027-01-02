#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""canal_estilo.py · Cómo se escribe y se presenta un mensaje en los canales de dirección (CAN1130E · CAN0102A).

Una sola puerta para Principal, General, Diseño y Contactos. Hasta el 02-01-2027 este filtro BORRABA palabras sueltas,
juntaba todas las líneas y, al pasar de 600 caracteres, cambiaba la respuesta por un aviso de un documento que no existía.
Ahora ningún filtro quita contenido:

  · `en_llano`   nombre correcto y jerga interna traducida a palabras corrientes; nunca se borra una palabra.
  · `a_html`     Markdown → HTML de Telegram, escapado, con sus saltos de línea y solo con enlaces que se pueden abrir.
  · `trozos`     un texto largo se reparte en mensajes enteros, cortados entre párrafos.
  · `opciones`   «A) … B) …» se convierte en botones; pulsar uno equivale a escribir esa opción en el canal.
"""
from __future__ import annotations

import html
import json
import re
import time
from typing import Any, Final, Optional

ALEX_PATTERN: Final = re.compile(r"\bAlex\b")
MAGGASUKHA_REPLACEMENT = "Maggasukha"
WEB = "https://starseed-os.vercel.app"
TOPE_MENSAJE = 3500  # Telegram admite 4096 ya sin etiquetas; queda sitio para la cabecera

#: Jerga interna → palabra corriente. «ola» y «cola» solo cuando son las nuestras: también son palabras normales.
EQUIVALENCIAS: Final = [
    (r"\borquestador(es)?\b", lambda m: "coordinadores de agentes" if m.group(1) else "coordinador de agentes"),
    (r"\benjambre\b", "equipo de agentes"),
    (r"\bcommits\b", "cambios"), (r"\bcommit\b", "cambio"),
    (r"\b(el|del|al) A1\b", r"\1 servidor de la nube"),
    (r"\b(el |del |al )?canal ?3\b", lambda m: (m.group(1) or "") + "canal de diseño"),
    (r"\bolas(?= (?:[A-Z]*\d|de (?:tareas|trabajo|agentes)))", "tandas"),
    (r"\bola(?= (?:[A-Z]*\d|activa\b|en marcha\b|de (?:tareas|trabajo|agentes|reactivaci[oó]n)))", "tanda"),
    (r"\b((?:re)?lanz\w+ (?:una |la |otra )?)ola\b", r"\1tanda"),
    (r"\b(en|de|a) (?:la )?cola\b", lambda m: m.group(1) + " la lista de espera"),
]
_INTOCABLE = re.compile(r"(```.*?(?:```|\Z)|`[^`\n]*`|https?://\S+)", re.S)


def filtrar_nombre(texto: str) -> str:
    """Regla permanente: «Alex» se escribe «Maggasukha»."""
    return ALEX_PATTERN.sub(MAGGASUKHA_REPLACEMENT, str(texto or ""))


def en_llano(texto: str) -> str:
    """PURA. Nombre correcto y jerga traducida. No quita palabras ni saltos de línea; código y enlaces, intactos."""
    def traducir(t: str) -> str:
        for patron, nuevo in EQUIVALENCIAS:
            def cambio(m, nuevo=nuevo):
                s = nuevo(m) if callable(nuevo) else m.expand(nuevo)
                return s[:1].upper() + s[1:] if m.group(0)[:1].isupper() else s
            t = re.sub(patron, cambio, t, flags=re.I)
        return t
    partes = _INTOCABLE.split(filtrar_nombre(texto))
    return "".join(p if i % 2 else traducir(p) for i, p in enumerate(partes)).strip()


# ─── Markdown → HTML de Telegram ──────────────────────────────────────────────

_ETIQUETAS = re.compile(r"&lt;(b|i|u|s|code)&gt;(.*?)&lt;/\1&gt;", re.S)
_ANCLA = re.compile(r"&lt;a href=(?:&quot;|&#x27;)(https?://.+?)(?:&quot;|&#x27;)&gt;(.*?)&lt;/a&gt;", re.S)


def _enlace(m) -> str:
    """Un enlace que se puede abrir, o solo su texto. Las rutas de la app llevan su dirección completa."""
    nombre, url = m.group(1), m.group(2).strip()
    if url.startswith("/") and not url.startswith(("/Users", "/home", "/mnt", "/tmp")):
        url = WEB + url
    return '<a href="%s">%s</a>' % (url, nombre) if re.match(r"https?://[^\s]+$", url) else nombre


def _linea(t: str) -> str:
    """Una línea sin código: escapada y con negrita, cursiva y enlaces."""
    t = html.escape(t)
    t = _ANCLA.sub(r'<a href="\1">\2</a>', _ETIQUETAS.sub(r"<\1>\2</\1>", t))
    t = re.sub(r"!?\[([^\]\n]+)\]\(([^)\n]*)\)", _enlace, t)
    t = re.sub(r"\[([^\]\n]+)\]\([^)\n]*$", r"\1", t)  # enlace cortado: queda su texto
    t = re.sub(r"(?<![\w/\">])(/library\?[^\s<]+)", lambda m: WEB + m.group(1), t)
    t = re.sub(r"\*\*(?=\S)(.+?)(?<=\S)\*\*", r"<b>\1</b>", t)
    t = re.sub(r"(?<![\w*])\*(?=[^\s*])([^*\n]+?)(?<=[^\s*])\*(?![\w*])", r"<i>\1</i>", t)
    return t.replace("**", "")


def a_html(texto: str) -> str:
    """PURA. Markdown corriente como HTML válido de Telegram. Nunca deja símbolos de formato a la vista."""
    salida = []
    for n, bloque in enumerate(re.split(r"```[\w+-]*\n?(.*?)(?:```|\Z)", str(texto or "").strip(), flags=re.S)):
        if n % 2:
            if bloque.strip():
                salida.append("<pre>%s</pre>" % html.escape(bloque.strip("\n"), quote=False))
            continue
        for l in bloque.split("\n"):
            l = l.rstrip()
            if re.fullmatch(r"\s*([-*_]\s*){3,}|\s*\|?[\s:|-]*-{3,}[\s:|-]*\|?\s*", l):
                continue  # separadores y la raya de las tablas
            if re.fullmatch(r"\s*\|.+\|\s*", l):
                l = "• " + " · ".join(c.strip() for c in l.strip().strip("|").split("|") if c.strip())
            titulo = re.match(r"\s{0,3}#{1,6}\s+(?!\d{1,3}\b)(.+?)\s*#*$", l)
            l = re.sub(r"^(\s*)[*+-]\s+", r"\1• ", re.sub(r"^\s*>\s?", "", l))
            trozos_ = re.split(r"`([^`\n]+)`", titulo.group(1).replace("**", "") if titulo else l)
            l = "".join("<code>%s</code>" % html.escape(p, quote=False) if i % 2 else _linea(p) for i, p in enumerate(trozos_))
            salida.append("<b>%s</b>" % l if titulo else l)
    return re.sub(r"\n{3,}", "\n\n", "\n".join(salida)).strip()


def para_telegram(texto: str) -> str:
    """Lo que se manda con parse_mode=HTML: en llano, con formato y sin perder nada."""
    return a_html(en_llano(texto))


def texto_plano(marcado: str) -> str:
    """PURA. El mismo mensaje sin etiquetas, para reenviarlo si Telegram rechaza el formato."""
    t = re.sub(r'<a href="([^"]+)">(.*?)</a>', lambda m: m.group(2) if m.group(2) == m.group(1) else "%s (%s)" % (m.group(2), m.group(1)),
               str(marcado or ""), flags=re.S)
    return html.unescape(re.sub(r"</?(?:b|i|u|s|code|pre)>", "", t))


def partir(texto: str, tope: int = TOPE_MENSAJE) -> list[str]:
    """PURA. Reparte un texto entre párrafos, líneas o frases; nunca a mitad de palabra si puede evitarlo."""
    resto, salida = str(texto or "").strip(), []
    while len(resto) > tope:
        corte = 0
        for sep in ("\n\n", "\n", ". ", " "):
            i = resto.rfind(sep, 0, tope)
            if i >= tope // 3:
                corte = i + (1 if sep == ". " else 0)
                break
        corte = corte or tope
        salida.append(resto[:corte].rstrip())
        resto = resto[corte:].lstrip()
    return salida + ([resto] if resto else [])


def trozos(texto: str, tope: int = TOPE_MENSAJE) -> list[str]:
    """PURA. El texto entero en uno o varios mensajes HTML, cada uno válido por su cuenta."""
    return [t for t in (a_html(p) for p in partir(en_llano(texto), tope)) if t]


def cortar_html(marcado: str, tope: int) -> str:
    """PURA. Recorta HTML por palabras enteras y cierra lo abierto: un corte en una etiqueta hace que Telegram lo rechace."""
    t = str(marcado or "")
    if len(t) <= tope:
        return t
    def intento(margen: int, entera: bool) -> str:
        base = t[:max(0, tope - margen)]
        if base.rfind("<") > base.rfind(">") or re.search(r"&[#\w]*$", base) or (entera and not re.search(r"[\s>]$", base)):
            return ""
        abiertas: list[str] = []
        for cierre, nombre in re.findall(r"<(/?)(\w+)[^>]*>", base):
            abiertas.pop() if cierre and abiertas else abiertas.append(nombre)
        final = base.rstrip() + "…" + "".join("</%s>" % n for n in reversed(abiertas))
        return final if len(final) <= tope else ""
    return next(filter(None, (intento(m, True) for m in range(1, min(tope, 120)))), "") or next(
        filter(None, (intento(m, False) for m in range(1, tope))), "…")


# ─── Opciones que se pueden pulsar ────────────────────────────────────────────

_OPCION = re.compile(r"^\W*([A-F])[).:]\W*\s(.+)$")
_PIDE_ELEGIR = re.compile(r"(?i)\b(?:elig\w+|elij\w+|opci[oó]n\w*|prefier\w+|cu[aá]l\w*|escog\w+)\b")
BOTON_VIEJO = "Este botón ya no está en uso. Escríbeme aquí lo que quieres y lo atiendo."


def opciones(texto: str) -> list[tuple[str, str]]:
    """PURA. Las opciones de un mensaje: «A) … B) …», o una lista numerada si el mensaje pide elegir."""
    lineas = texto_plano(texto).replace("**", "").split("\n")
    for patron, orden in ((_OPCION, "ABCDEF"), (re.compile(r"^\s*(\d)[).]\s+(.+)$"), "123456")):
        if orden[0] == "1" and not _PIDE_ELEGIR.search(" ".join(l for l in lineas if not patron.match(l))):
            continue
        lista: list[tuple[str, str]] = []
        for m in filter(None, map(patron.match, lineas)):
            if m.group(1) == orden[0]:
                lista = []
            if len(lista) < len(orden) and m.group(1) == orden[len(lista)]:
                lista.append((m.group(1), m.group(2).strip()))
        if len(lista) >= 2:
            return lista
    return []


def teclado_opciones(texto: str) -> Optional[dict[str, Any]]:
    """PURA. Un botón por opción, cada uno en su fila para que se lea entero. None si no hay nada que elegir."""
    filas = []
    for letra, que in opciones(texto):
        corto = re.split(r" — |: |\. ", que, maxsplit=1)[0]
        corto = corto if len(corto) <= 48 else corto[:47].rsplit(" ", 1)[0] + "…"
        filas.append([{"text": "%s · %s" % (letra, corto), "callback_data": "opc:%s" % letra}])
    return {"inline_keyboard": filas} if filas else None


def es_opcion(update: dict[str, Any]) -> bool:
    return str(((update or {}).get("callback_query") or {}).get("data") or "").startswith("opc:")


def opcion_como_mensaje(update: dict[str, Any], api=None, ahora: Optional[float] = None) -> Optional[dict[str, Any]]:
    """Un botón «opc:» convertido en el mensaje que la persona habría escrito. None si ya estaba elegida o no se lee.

    Con `api(metodo, datos)` contesta al botón y deja marcada la elegida, para que se vea qué se pidió.
    """
    cb = (update or {}).get("callback_query") or {}
    letra, m = str(cb.get("data") or "")[4:], cb.get("message") or {}
    que = dict(opciones(m.get("text") or m.get("caption") or "")).get(letra)
    contestar = lambda t: api and api("answerCallbackQuery", {"callback_query_id": cb.get("id"), "text": t[:190]})  # noqa: E731
    if letra == "hecha":
        contestar("Ya la elegiste. Si quieres cambiarla, escríbemelo.")
        return None
    if not que:
        contestar(BOTON_VIEJO)
        return None
    contestar("Elegida la %s. La atiendo." % letra)
    if api:
        api("editMessageReplyMarkup", {"chat_id": (m.get("chat") or {}).get("id"), "message_id": m.get("message_id"), "reply_markup": json.dumps(
            {"inline_keyboard": [[{"text": "✓ Elegida: %s · %s" % (letra, que[:40]), "callback_data": "opc:hecha"}]]}, ensure_ascii=False)})
    return {"update_id": update.get("update_id"), "message": {
        "message_id": m.get("message_id"), "chat": m.get("chat"), "from": cb.get("from") or {}, "date": int(ahora or time.time()),
        "text": "Elijo la opción %s: %s" % (letra, que)}}


#: Lo mismo para todos los que contestan en un canal: va en la ficha común (`fichas_canales`).
COMO_RESPONDER: Final = (
    "Empieza por la respuesta a lo que se preguntó, en frases completas y cortas. Si no hay nada nuevo que decir, no escribas.",
    "Palabras corrientes: nada de códigos de tarea, nombres de archivo, ramas ni órdenes de terminal, salvo que se pidan.",
    "Di el resultado y qué cambia para la persona. Si falta algo por comprobar, dilo.",
    "No mandes a GitHub para leer o decidir algo: explícalo aquí. Un enlace, solo si abre el resultado (la app, el documento, el vídeo).",
    "Si hay que elegir, termina con dos a cuatro opciones, una por línea: «A) qué se hace: qué pasa si se elige». Se convierten en botones.",
    "Largo, el que pida la pregunta. No hay límite de 600 caracteres ni hace falta resumir a la fuerza.",
)
