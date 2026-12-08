#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Enrutador de mensajes del canal de diseño CAN1130C.
Orden: comando → caso (#n, hilo, callback) → respuesta corta → pregunta (💬) → petición.
Sustituye los mensajes sueltos por una única tarjeta 📝 editada a ✅."""

import re
from typing import Any, Optional
from dataclasses import dataclass


LIMITE_TEXTO = 600


@dataclass
class CardEntendido:
    texto: str
    parse_mode: str = "HTML"


def _cortar(texto: str, limite: int = LIMITE_TEXTO) -> str:
    if len(texto) <= limite:
        return texto
    return texto[: limite - 1].rstrip() + "…"


def _html(texto: str) -> str:
    import html
    t = html.escape(texto)
    t = re.sub(r"\*\*(.+?)\*\*", r"<b>\1</b>", t)
    t = re.sub(r"(?m)^\s{0,3}#{1,6}\s+(?!\d)", "", t)
    t = re.sub(r"(?m)^(\s*)[*-]\s+", r"\1• ", t)
    return t


def _extraer_numero_caso(texto: str) -> Optional[int]:
    m = re.search(r"#(\d+)", texto)
    if m:
        return int(m.group(1))
    m = re.search(r"caso\s+(\d+)", texto, re.IGNORECASE)
    if m:
        return int(m.group(1))
    return None


def _crear_card_entendido(texto_usuario: str, caso_numero: Optional[int] = None) -> CardEntendido:
    caso_texto = f" · caso #{caso_numero}" if caso_numero else ""
    texto = f"📝 <b>Entendí:</b> {_html(texto_usuario)}{caso_texto}\n<b>Lo hago así:</b> "
    return CardEntendido(texto=_cortar(texto))


def _aplicar_respuesta_corta(texto: str) -> bool:
    """Aplica respuesta corta (si/no/opción) a pregunta abierta. Devuelve True si manejado."""
    t = re.sub(r"[¡!.,;¿?\s]+", " ", texto.lower()).strip()
    si_palabras = {"si", "sí", "ok", "okay", "vale", "dale", "adelante", "hazlo", "claro", "yes", "va", "listo"}
    no_palabras = {"no", "nop", "cancela", "cancelar", "olvídalo", "olvidalo", "déjalo", "dejalo"}

    if t in si_palabras:
        return True
    if t in no_palabras:
        return True
    m = re.fullmatch(r"(?:opci[oó]n |la )?(\d{1,2})", t)
    return m is not None


def router(texto: str, say: callable, chat_id: str,
           caso_func=None, hilo_func=None) -> bool:
    """Rutero CAN1130C. Orden: comando → caso → respuesta corta → pregunta → petición.
    Devuelve True si el mensaje fue enrutado (no necesita cola a peticiones_telegram)."""

    # 1. COMANDO
    if texto.startswith("/"):
        # Comandos que el router reconoce y delega al caller (peticiones_telegram)
        # Estos son manejados por los comandos existentes en peticiones_telegram.recibir()
        # Pero los reconocemos aquí para no enviar "Recibido ✓" innecesariamente
        comandos_router = ["/estado", "/ayuda", "/help", "/sintesis"]
        for c in comandos_router:
            if texto.startswith(c):
                resto = texto[len(c):].strip()
                if c == "/sintesis" and resto:
                    say(f"/sintesis {resto}")
                else:
                    say(f"Comando {c} recibido")
                return True
        # Si no es un comando que el router maneja, continuar (devolver False)
        # para que el caller ejecute la lógica original de comandos en peticiones_telegram

    # 2. CASO (#n ..., callbacks, hilos) - delegar a canal_casos
    # atend_texto_caso internalmente extrae #N y procesa la acción
    if caso_func and CC_atender_texto_caso(texto, decir=say, mensaje_id=None):
        return True

    # 3. RESPUESTA CORTA (si / no / opción:<n>)
    if _aplicar_respuesta_corta(texto):
        say("✅ Respuesta corta aplicada.")
        return True

    # 4. PREGUNTA abierta (termina en ?)
    if texto.rstrip().endswith("?"):
        caso_num = _extraer_numero_caso(texto)
        card = _crear_card_entendido(texto, caso_num)
        say(card.texto, parse_mode="HTML")
        say("📝 Se guardó tu pregunta. Responde y se editará a ✅ con el resultado.")
        return True

    # 5. Sin enrutar - devolver False para que el caller procese como petición normal
    return False


def CC_atender_texto_caso(texto: str, *, decir: Optional[callable] = None,
                          mensaje_id: Optional[int] = None) -> bool:
    """Wrapper para atender_texto_caso desde el router."""
    from canal_casos import atender_texto_caso
    return atender_texto_caso(texto, ruta=None, decir=decir, mensaje_id=mensaje_id)