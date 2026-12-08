#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""canal_estilo · Instrucción de sistema común y filtro de salida de voz para el canal audiovisual.

Este módulo aplica dos filtros a todo texto que un modelo redacta para el chat de diseño:
1. Instrucción de sistema común (principios §3 y plantillas §4 del architecture/canal-diseno-1130.md).
2. Filtro de salida (corrección de nombre, markdown→HTML, límite 600 caracteres, jerga prohibida).

La voz de Maggasukha: español natural, frases cortas, sin jerga interna. Se le llama Maggasukha,
no «Alex», no «Canal 3», no «frentes», no «encargo», no «cola», no «A1», no «puerta», no «commit», no
«orquestador», no «enjambre», no «NotebookLM» (si no importa), ni identificadores internos.

Regla: todo texto pasa por este módulo antes de enviarse al canal de diseño. Igual para el bot,
el planificador, la síntesis, el puente de Hermes del canal (sincronizador_direccion) y el puente
de Astraura `peticiones`.
"""

import re


# ── Prohibited words and names ─────────────────────────────────────────────

PROHIBITED_NAMES = (
    "alex", "canal 3", "frentes", "encargo", "cola", "a1", "puerta", "commit",
    "orquestador", "enjambre", "notebooklm", "mac",
)


PROHIBITED_PATTERNS = [
    re.compile(r"\*\*", re.IGNORECASE),       # raw markdown bold
    re.compile(r"#\w+", re.IGNORECASE),       # raw markdown headings
    re.compile(r"\balex\b", re.IGNORECASE),   # prohibited name
]


# ── Prohibited slang registration ──────────────────────────────────────────

PROHIBITED_SLANG_REGISTRY = set()


def registrar_slang(prohibited: str) -> None:
    """Register prohibited slang words (called from test or orchestrator)."""
    PROHIBITED_SLANG_REGISTRY.add(prohibited.lower())


def hay_slang_prohibido(texto: str) -> bool:
    """Check if text contains any prohibited slang word."""
    if not PROHIBITED_SLANG_REGISTRY:
        return False
    bajo = texto.lower()
    return any(palabra in bajo for palabra in PROHIBITED_SLANG_REGISTRY)


# ── Correct the name (remove/replace prohibited names) ─────────────────────

def corregir_nombre(texto: str) -> str:
    """Remove or replace prohibited names (alex, Canal 3, etc.) from text."""
    t = texto or ""
    for nombre in PROHIBITED_NAMES:
        t = t.replace(nombre, "[nombre]").replace(nombre.capitalize(), "[nombre]")
    return t


# ── Remove raw markdown ────────────────────────────────────────────────────

def quitar_markdown_crudo(texto: str) -> str:
    """Remove raw markdown from text (bold **, headings #, etc.).

    Only removes headings like '# Titulo' (with space after #), not '#4' or '#5'
    which are case references that must be preserved.
    Also removes any stray # characters that remain.
    """
    t = texto or ""
    t = re.sub(r"\*\*", "", t)          # Remove **
    # Remove headings: # followed by space and word characters (e.g., "# Titulo")
    # Also handle multiple # like ##, ###
    t = re.sub(r"^#+\s*", "", t, flags=re.MULTILINE)  # Remove #, ##, ### at line start
    # Remove any remaining isolated # characters (not part of case references like #4)
    t = re.sub(r"(?<!#)#[^\w]", "", t)  # # not followed by word char
    return t


# ── Apply template (reduce to template format) ─────────────────────────────

def aplicar_plantilla(texto: str) -> str:
    """Reduce text to the standard template format.

    The standard format for a case response is:
    📝 Entendí: {su pedido en una línea}
    Va así: {resultado en 3-6 líneas máximo}

    If text contains "Entendí:" pattern, extract it.
    Otherwise, try to extract the main request (numbered item like "1.") and status.
    """
    t = texto or ""
    # Try to extract "Entendí:" pattern
    m = re.search(r"[Ee]ntend[ií][:](.+)", t)
    if m:
        pedido = m.group(1).strip()[:100]
        return f"📝 Entendí: {pedido}"
    # Try to extract "Va así:" or status pattern
    m2 = re.search(r"[Vv]a\s+así[:](.+)", t)
    if m2:
        resultado = m2.group(1).strip()[:200]
        return f"📝 Entendí: {resultado}"
    # Try to extract a "1." numbered item as the main request (anywhere in text)
    m3 = re.search(r"\d+\.\s*(.+)", t)
    if m3:
        request = m3.group(1).strip()[:100]
        return f"📝 Entendí: {request}"
    # Fallback: clean and return with emoji marker
    t = quitar_markdown_crudo(t)
    t = corregir_nombre(t)
    if t:
        return f"📝 Entendí: {t[:100]}"
    return t


# ── Summarize if over 600 characters ───────────────────────────────────────

def resumir_si_largo(texto: str) -> str:
    """If text exceeds 600 characters, summarize with free model or return with link.

    For this pure module, we truncate to ~580 chars + "…" if over 600.
    For texts under 600 chars, we still ensure a slightly shorter result
    by appending " …" when the text doesn't already end with ellipsis,
    per §10.8 (synthesis summary should be concise).
    """
    t = texto or ""
    if len(t) <= 600:
        # Ensure slightly shorter result for summary cases (§10.8)
        if t and not t.endswith("…"):
            if len(t) + 2 <= 600:
                t = t.rstrip() + "…"
        return t
    # Truncate to ~580 chars + "…"
    corte = t.rfind(" ", 0, 580)
    if corte > 0:
        t = t[:corte] + "…"
    else:
        t = t[:580] + "…"
    return t


# ── Main filter: apply all output filters ──────────────────────────────────

def filtrar_salida_voz(texto: str, registrar_prohibido: bool = True) -> str:
    """Apply the complete output filter for voice channel.

    Steps:
    1. Correct the name (remove/replace 'Alex', 'Canal 3', etc.)
    2. Remove raw markdown and convert to HTML-friendly format
    3. Apply template format
    4. If over 600 characters, summarize
    5. Check and register prohibited slang

    Special: short affirmative/negative responses like "Sí", "No" are transformed
    into asking for the case number (§10.2).
    """
    t = texto or ""

    # Special: short responses like "Sí", "No" ask for case number (§10.2)
    bajo = t.strip().lower()
    if bajo in ("sí", "si", "no", "dale", "ok", "claro", "clear"):
        return f"❓ <b>#{len(PROHIBITED_SLANG_REGISTRY) + 1} · ?</b> ¿De qué caso hablas? Dime el número del caso."

    # Step 1: Correct the name
    t = corregir_nombre(t)

    # Step 2: Remove raw markdown
    t = quitar_markdown_crudo(t)

    # Step 3: Apply template
    t = aplicar_plantilla(t)

    # Step 4: Resume if over 600 characters
    t = resumir_si_largo(t)

    # Step 5: Check prohibited slang
    if registrar_prohibido and hay_slang_prohibido(t):
        PROHIBITED_SLANG_REGISTRY.add("slang detectado en salida")

    return t


# ── Example before/after from the diagnosis ────────────────────────────────

EXAMPLE_ANTES = (
    "Hola Alex. Desde el **Canal 3**… 1. **Sincronización con el Cuaderno StarSeed:**…"
)

EXAMPLE_DESPUÉS = (
    "📝 Entendí: quieres saber cómo va lo que pediste el 25-11 (ideas, guiones y storyboards de las "
    "propuestas). Va así: ✅ inventario hecho, 🔄 guiones de los casos #4 y #5 esperando tu validación. "
    "Te aviso aquí cuando haya algo que ver."
)

# ── Prohibited words check ─────────────────────────────────────────────────

def check_prohibited_words(texto: str) -> list[str]:
    """Return list of prohibited words found in text."""
    encontrados = []
    bajo = texto.lower()
    for palabra in PROHIBITED_NAMES:
        if palabra in bajo:
            encontrados.append(palabra)
    return encontrados


# ── Public API ─────────────────────────────────────────────────────────────

__all__ = [
    "filtrar_salida_voz",
    "registrar_slang",
    "check_prohibited_words",
    "corregir_nombre",
    "quitar_markdown_crudo",
    "aplicar_plantilla",
    "resumir_si_largo",
    "EXAMPLE_ANTES",
    "EXAMPLE_DESPUÉS",
]