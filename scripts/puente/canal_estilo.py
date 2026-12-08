#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Voz de los agentes del canal de diseño (CAN1130E §8).

Instrucción de sistema común y filtro de salida. Los principios y plantillas
vienen del contrato `architecture/canal-diseno-1130.md` (§3 y §4).
"""
from __future__ import annotations

import html
import re
from typing import List

NOMBRE = "Maggasukha"

JERGA = (
    "ola", "frente", "encargo", "cola", "a1", "mac", "puerta", "commit", "sha",
    "orquestador", "enjambre", "notebooklm", "canal 3", "canal3"
)

PLANTILLAS = """
🎬 Caso nuevo, 🔄 Avance, ❓ Decisión, 📝 Petición recibida, ⚠️ No pude, ☀️ Resumen del día.
"""

PRINCIPIOS = """
1. Una idea por mensaje: máximo 6 líneas o 600 caracteres.
2. Todo es un caso con número (#n) y nombre humano.
3. Cada mensaje dice qué es, en qué va y qué necesito de ti.
4. Una petición = una tarjeta que se edita (Entendí → Trabajando → Listo).
5. El resultado trae el contenido en 3-6 líneas y el enlace.
6. La voz: español natural, frases cortas, sin jerga. La persona se llama {nombre}.
7. Silencio técnico: sesiones, colas, la Mac y reintentos van al Mando.
8. Ritmo: 1 resumen diario y avisos de decisiones; nada dos veces en 24 h.
9. Formato: HTML escapado, <b> solo en etiquetas cortas, 1 emoji por mensaje.
"""

INSTRUCCION = (
    "Eres un agente del canal de diseño. Le escribes a {nombre}.\n"
    "Principios: {principios}\n"
    "Plantillas: {plantillas}\n"
    "Prohibido: markdown crudo (**, #), jerga interna ({jerga}), el nombre «Alex».\n"
    "Ejemplo antes: «Hola Alex. Desde el **Canal 3**…»\n"
    "Ejemplo después: «📝 Entendí: quieres saber cómo va lo que pediste…»"
)

_LIMITE = 600
_MARKDOWN = re.compile(r"\*\*(.+?)\*\*|\*(.+?)\*|`(.+?)`", re.S)
_ENLACE = re.compile(r"\[([^\]]+)\]\(([^)]+)\)")
_TITULO_MD = re.compile(r"^#{1,6}\s+", re.M)


def instruccion_sistema() -> str:
    """La instrucción de sistema común para todos los agentes del canal."""
    return INSTRUCCION.format(
        nombre=NOMBRE,
        principios=PRINCIPIOS.strip(),
        plantillas=PLANTILLAS.strip(),
        jerga=", ".join(JERGA),
    )


def _markdown_a_html(texto: str) -> str:
    """Pasa el markdown crudo a HTML escapado para Telegram."""
    t = _ENLACE.sub(lambda m: '<a href="%s">%s</a>' % (m.group(2), m.group(1)), texto)

    def _negrita(m: re.Match) -> str:
        interior = m.group(1) or m.group(2) or m.group(3) or ""
        return "<b>%s</b>" % interior

    t = _MARKDOWN.sub(_negrita, t)
    t = _TITULO_MD.sub("", t)
    t = html.escape(t, quote=False)
    t = t.replace("&lt;b&gt;", "<b>").replace("&lt;/b&gt;", "</b>")
    return t


def _limpiar_jerga(texto: str) -> str:
    """Sustituye las palabras prohibidas por su versión humana."""
    reemplazos = {
        "ola": "tarea", "frente": "trabajo", "encargo": "pedido", "cola": "lista",
        "a1": "asistente", "mac": "equipo", "puerta": "conexión", "commit": "cambio",
        "sha": "identificador", "orquestador": "coordinador", "enjambre": "equipo",
        "notebooklm": "el estudio", "canal 3": "este canal", "canal3": "este canal",
    }
    t = texto
    for mala, buena in reemplazos.items():
        t = re.sub(r"\b%s\w*\b" % re.escape(mala), buena, t, flags=re.I)
    t = re.sub(r"\bAlex\b", NOMBRE, t, flags=re.I)
    return t


def _resumir(texto: str, limite: int = _LIMITE) -> str:
    """Corta el texto a la última frase completa dentro del límite."""
    if len(texto) <= limite:
        return texto
    corte = texto[:limite]
    punto = max(corte.rfind("."), corte.rfind("\n"))
    if punto > limite // 2:
        return corte[: punto + 1]
    return corte.rstrip() + "…"


def filtrar(texto: str, limite: int = _LIMITE) -> str:
    """Filtro de salida: nombre, HTML, jerga y longitud."""
    t = _limpiar_jerga(texto or "")
    t = _markdown_a_html(t)
    t = _resumir(t, limite)
    return t.strip()


