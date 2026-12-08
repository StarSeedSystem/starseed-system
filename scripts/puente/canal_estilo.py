#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Instrucción de sistema común para el canal de diseño: voz Maggasukha,
filtro de salida, plantillas literales y límites de longitud (CAN1130 §8)."""
import re
import html
from typing import Any


# ── Palabras y nombres prohibidos §8.6 ────────────────────────────────────
PALABRAS_PROHIBIDAS: frozenset[str] = frozenset(
    {
        "ola",
        "frente",
        "encargo",
        "cola",
        "a1",
        "mac",
        "puerta",
        "commit",
        "sha",
        "orquestador",
        "enjambre",
        "notebooklm",
        "canal 3",
        "canal3",
        "reintento",
        "reintent",
        "alex",
    }
)


# ── Nombre: Maggasukha (nunca «Alex») ─────────────────────────────────────
def normalizar_nombre(texto: str) -> str:
    """Reemplaza 'Alex' por 'Maggasukha'. Quita saludos no humanos."""
    t = texto
    t = re.sub(r"(?i)\b[Aa]lex\b", "Maggasukha", t)
    t = re.sub(r"(?i)\bHola\b\s*", "", t)
    t = re.sub(r"(?i)\bAdiós\b\s*", "", t)
    t = re.sub(r"(?i)\bHasta\b\s*", "", t)
    return t.strip()


# ── Filtro de salida: markdown → HTML, truncado, resumen ──────────────────
LIMITE_CARACTERES = 600
LIMITE_PIE = 1024

# ── Instrucción de sistema común (§8.1) ───────────────────────────────────────
INSTRUCCION = """Eres el canal de diseño de MetaGenesis. Escribe para Maggasukha en español natural,
frases cortas, sin jerga interna. No saludes, no despidas. Usa viñetas • y HTML simple.
Maggasukha es el nombre correcto, nunca «Alex», nunca «Canal 3», nunca palabras como ola, frente,
encargo, cola, A1, Mac, puerta, commit, SHA, orquestador, enjambre, NotebookLM, reintento.
Siempre cita el caso con #n al inicio si hay un número. Tu respuesta debe ser ≤ 600 caracteres.
Si el texto es largo, ofrece un enlace a documento o imagen en lugar de texto adicional."""

# ── Plantillas literales (antes de las funciones) ───────────────────────────


def para_html(texto: str) -> str:
    """Escapa HTML y convierte markdown a HTML simple."""
    t = html_escape(texto)
    t = re.sub(r"\*\*(.+?)\*\*", r"<b>\1</b>", t)
    t = re.sub(r"(?m)^\s{0,3}#{1,6}\s+(?!\d)", "", t)
    t = re.sub(r"(?m)^(\s*)[*-]\s+", r"\1• ", t)
    return t


def html_escape(text: str) -> str:
    """Minimal HTML escape for safety."""
    return (
        text.replace("&", "&amp;")
        .replace("<", "&lt;")
        .replace(">", "&gt;")
        .replace('"', "&quot;")
    )


def cortar(texto: str, limite: int) -> str:
    """Corta texto a límite y añade «…» si se recorta."""
    if len(texto) <= limite:
        return texto
    return texto[: limite - 1].rstrip() + "…"


def _tiene_prohibido(texto: str) -> bool:
    """Detecta palabras prohibidas en el texto."""
    texto_lower = texto.lower()
    return any(p in texto_lower for p in PALABRAS_PROHIBIDAS)


def _tiene_markdown_crudo(texto: str) -> bool:
    """Detecta si hay markdown sin escapar (** o # que no se convertirá a HTML)."""
    if "**" in texto:
        return True
    if re.search(r"(?m)^\s{0,3}#{1,6}\s+(?!\d)", texto):
        return True
    return False


def _resumir_con_modelo_gratis(texto: str) -> str:
    """Resumen genérico cuando el texto supera el límite: se toma solo la parte esencial."""
    lines = texto.split("\n")
    esencial = []
    for line in lines:
        if len(" ".join(esencial + [line])) > LIMITE_CARACTERES:
            break
        esencial.append(line)
    resultado = " ".join(esencial)
    return cortar(resultado, LIMITE_CARACTERES)


def filtrar_salida(texto: str, *, forzar_resumen: bool = False) -> dict[str, Any]:
    """Aplica el filtro de salida completo.
    
    Devuelve un dict con:
    - texto_procesado: el texto listo para enviar
    - cambio_nombre: True si se normalizó el nombre (Alex → Maggasukha)
    - prohibido_detectado: lista de palabras prohibidas halladas
    - resumen: True si se truncó o resumió
    """
    if not texto:
        return {
            "texto_procesado": "",
            "cambio_nombre": False,
            "prohibido_detectado": [],
            "resumen": False,
        }
    
    cambio_nombre = "Alex" in texto or "alex" in texto.lower()
    texto_limpio = normalizar_nombre(texto)
    
    prohibido = [p for p in PALABRAS_PROHIBIDAS if p in texto_limpio.lower()]
    
    texto_html = para_html(texto_limpio)
    
    if len(texto_html) <= LIMITE_CARACTERES and not forzar_resumen:
        texto_final = texto_html
        resumen = False
    else:
        texto_final = _resumir_con_modelo_gratis(texto_html)
        resumen = True

    return {
        "texto_procesado": texto_final,
        "cambio_nombre": cambio_nombre,
        "prohibido_detectado": prohibido,
        "resumen": resumen,
    }


# ── Ejemplo antes/after §8.2 ─────────────────────────────────────────────

EJEMPLO_ANTERIOR = (
    "Hola Alex. Desde el **Canal 3**… 1. **Sincronización con el Cuaderno StarSeed:**…"
)
"""Texto antes del filtro: 1.034 caracteres, saluda a Alex, usa markdown crudo."""

EJEMPLO_DESPUÉS = (
    "📝 Entendí: quieres saber cómo va lo que pediste el 25-11 (ideas, guiones y storyboards de las propuestas). "
    "Va así: ✅ inventario hecho, 🔄 guiones de los casos #4 y #5 esperando tu validación. "
    "Te aviso aquí cuando haya algo que ver."
)
"""Texto después del filtro: ≤ 600 caracteres, nombre Maggasukha, HTML, sin jerga."""


# ── Plantillas literales §4 (texto con {} que los agentes llenan) ─────────

PETICION_RECIBIDA_TEXTO = "📝 Entendí: {entendido}{caso}"
AVANCE_CASO_TEXTO = "🔄 #{numero} · {nombre} — {fase_anterior} → {fase_nueva}: {que_se_hizo}"
DECISION_CASO_TEXTO = "❓ #{numero} · {nombre}: {pregunta}\nA) {opcion_a}  ·  B) {opcion_b}"
RESULTADO_CASO_TEXTO = "✅ {titulo}: {resultado}"


__all__ = [
    "PALABRAS_PROHIBIDAS",
    "INSTRUCCION",
    "LIMITE_CARACTERES",
    "LIMITE_PIE",
    "normalizar_nombre",
    "para_html",
    "html_escape",
    "cortar",
    "_tiene_prohibido",
    "_tiene_markdown_crudo",
    "_resumir_con_modelo_gratis",
    "filtrar_salida",
    "EJEMPLO_ANTERIOR",
    "EJEMPLO_DESPUÉS",
    "PETICION_RECIBIDA_TEXTO",
    "AVANCE_CASO_TEXTO",
    "DECISION_CASO_TEXTO",
    "RESULTADO_CASO_TEXTO",
]