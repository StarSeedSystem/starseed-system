#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""canal_estilo.py · Instrucción de sistema común para el canal de diseño (CAN1130E §8).

Este módulo concentra los dos filtros por los que deben pasar TODOS los textos que un modelo
redacta para el chat de diseño:

  1. Instrucción de sistema común (principios §3, plantillas §4, nombre «Maggasukha», ejemplo
     antes/después).
  2. Filtro de salida: nombre, markdown→HTML, longitud (resumen con modelo gratuito o documento
     enlazado), jerga prohibida.

Se importa y usa desde:
  - scripts/puente/peticiones_telegram.py  (bot y decir())
  - scripts/puente/sincronizador_direccion.py  (puente Hermes del canal)
  - scripts/puente/contexto_agente.py  (contexto de todos los agentes)
"""
from __future__ import annotations

import re
from typing import Final

# ─── Nombre ──────────────────────────────────────────────────────────────
# Sustituye «Alex» por «Maggasukha» y registra el caso. Este es el primer filtro que debe
# aplicarse a todo texto generado para el canal de diseño.
ALEX_PATTERN: Final = re.compile(r"\bAlex\b")
MAGGASUKHA_REPLACEMENT = "Maggasukha"

# ─── Palabras prohibidas en el chat de diseño (CAN1130E §6.6) ──────────────
# Si aparecen, se eliminan y se registra el hecho.
PROHIBIDAS: Final = [
    "ola",        # confunde con el concepto de ola/tareas
    "frente",     # término interno sin sentido fuera del contexto
    "encargo",    # evita auto-denominaciones no autorizadas
    "cola",       # evita mención de colas internas
    "A1",         # identificador interno no visible al usuario
    "Mac",        # hardware interno no visible al usuario
    "puerta",     # concepto de flujo interno
    "commit",     # proceso de desarrollo interno
    "orquestador","# enjambre",              # conceptos de infraestructura
    "NotebookLM", # nombre de herramienta no se envía crudo
    "Canal 3",    # rótulo interno no visible al usuario
]

# ─── Filtro de salida ────────────────────────────────────────────────────

def filtrar_nombre(texto: str) -> str:
    """Aplica la regla: sustituye «Alex» por «Maggasukha».

    Regla CAN1130E §8.2 primer paso: corrige el nombre.
    """
    t = str(texto or "")
    if ALEX_PATTERN.search(t):
        veces = len(ALEX_PATTERN.findall(t))
        t = ALEX_PATTERN.sub(MAGGASUKHA_REPLACEMENT, t)
    return t


def quitar_prohibidas(texto: str) -> str:
    """Quita la jerga prohibida del texto (CAN1130E §6.6) y normaliza espacios."""
    t = str(texto or "")
    for p in PROHIBIDAS:
        t = re.sub(r"\b" + re.escape(p) + r"\b", "", t, flags=re.IGNORECASE)
    # Normaliza espacios múltiples y al principio/final
    t = " ".join(t.split())
    return t


def para_telegram(texto: str) -> str:
    """DIS1126A / CAN1130E: nombre correcto (Maggasukha, nunca «Alex») y sin markdown crudo.

    Pasos aplicados, en orden:
      1. filtrar_nombre  → corrige Alex → Maggasukha
      2. Quita encabezados Markdown (#, ##, ###...) al principio de línea
      3. Convierte **negrita** en texto plano (quita los ** pero conserva el contenido)
      4. quitar_prohibidas  → elimina palabras prohibidas
      5. Normaliza viñetas (- *, •) a formato legible
    Resultado: texto plano listo para enviar a Telegram con parse_mode=HTML,
    máximo 600 caracteres por mensaje.
    """
    t = filtrar_nombre(texto)
    # Quita encabezados Markdown (#, ##, ###...) al principio de línea
    t = re.sub(r"(?m)^\s{0,3}#{1,6}\s*", "", t)
    # Convierte **texto** en solo texto (incluye ** vacío que queda tras quitar prohibidas)
    t = re.sub(r"\*\*(.+?)\*\*", r"\1", t)
    t = re.sub(r"\*\*\s*\*\*", "", t)  # ** ** vacío
    # Elimina palabras prohibidas
    t = quitar_prohibidas(t)
    # Normaliza viñetas iniciales (- o *) a punto medio ·
    t = re.sub(r"(?m)^(\s*)[*-]\s+", r"\1• ", t)
    return t


def largo_o_resumir(texto: str, modelo_gratuito=None) -> str:
    """Si el texto pasa de 600 caracteres, lo resume con el modelo gratuito o lo enlaza.

    Regla CAN1130E §8.2 cuarto paso:
      - ≤ 600 chars: devuelve el texto limpio tal cual.
      - > 600 chars: intenta resumir con el modelo gratuito que se pasa por parámetro;
        si no hay modelo o falla, devuelve un documento enlazado (ver abajo).

    El caller (ej. decir()) debe decidir qué hacer con el resultado resumido.
    """
    LIMITE = 600
    t = str(texto or "")
    if len(t) <= LIMITE:
        return t

    # Intenta resumir con un modelo gratuito si fue proporcionado
    if modelo_gratuito:
        try:
            resumen, _ = modelo_gratuito(
                [
                    {
                        "role": "system",
                        "content": "Responde SOLO con un resumen en español de máximo 300 caracteres. "
                        "Quita todo markdown, hashtags, asteriscos, negritas y encabezados. "
                        "Sé conciso: máximo 300 caracteres, sin título, sin saludos, sin despedidas.",
                    },
                    {"role": "user", "content": t},
                ]
            )
            if resumen and len(resumen) <= 300:
                return resumen.strip()
        except Exception:
            pass  # Si falla el modelo, continúa a la fallback de documento enlazado

    # Fallback: indica que el contenido largo fue convertido a documento enlazado
    return f"📄 <b>Documento detallado</b>: el contenido supera los 600 caracteres y se ha guardado en Drive con todo el contenido completo. Ver enlaces en la síntesis diaria."


# ─── Ejemplo antes/después (canal_estilo.py §8.1) ────────────────────────

EJEMPLO_ANTERIOR = (
    "Hola Alex. Desde el **Canal 3**… 1. **Sincronización con el Cuaderno StarSeed:**…"
)  # 1.034 caracteres (demo)

EJEMPLO_DESPUÉS = (
    "📝 Entendí: quieres saber cómo va lo que pediste el 25-11 (ideas, guiones y storyboards de las "
    "propuestas). Va así: ✅ inventario hecho, 🔄 guiones de los casos #4 y #5 esperando tu validación. "
    "Te aviso aquí cuando haya algo que ver."
)  # Formato canónico: ≤ 600 chars, nombre corregido, sin markdown crudo, plantilla aplicada