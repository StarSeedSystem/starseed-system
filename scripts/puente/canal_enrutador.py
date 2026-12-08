#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Enrutador de mensajes del canal de diseño CAN1130C.
Orden: comando → caso (#n, hilo, callback) → respuesta corta → pregunta (💬) → petición.
Sustituye los mensajes sueltos por una única tarjeta 📝 editada a ✅."""

import re
from typing import Any, Optional, Callable
from dataclasses import dataclass


LIMITE_TEXTO = 600


@dataclass
class CardEntendido:
    texto: str
    parse_mode: str = "HTML"
    message_id: Optional[int] = None
    reply_to_message_id: Optional[int] = None
    inline_keyboard: Optional[list[list[dict[str, str]]]] = None
    disable_web_page_preview: bool = True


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


def _es_peticion_higgsfield(texto: str) -> bool:
    """Detecta si el mensaje pide algo de Higgsfield (copia de peticiones_telegram)."""
    t = texto.lower()
    return any(
        p in t
        for p in (
            "higgsfield",
            "seedance",
            "veo-3",
            "veo 3",
            "veo3",
            "veo-2",
            "veo 2",
            "veo2",
            "video generat",
            "generar video",
            "clip de",
            "video para",
            "haz un video",
            "crea un video",
        )
    )


def router(texto: str, say: Callable, chat_id: str,
           caso_func: Optional[Callable] = None, hilo_func: Optional[Callable] = None,
           encolar_func: Optional[Callable] = None,
           procesar_peticion_func: Optional[Callable] = None,
           es_regla_permanente_func: Optional[Callable] = None) -> bool:
    """Rutero CAN1130C. Orden: comando → caso → respuesta corta → pregunta → petición.
    Devuelve True si el mensaje fue enrutado (no necesita cola a peticiones_telegram)."""

    # 0. REGLA PERMANENTE - delegar al caller para procesar regla Y petición
    if es_regla_permanente_func and es_regla_permanente_func(texto):
        return False

    # 1. COMANDO (con o sin /)
    # Comandos especiales sin /: aprobar, rechazar, ya existe, encarga
    comandos_sin_slash = ("aprobar ", "rechazar ", "ya existe ", "encarga ")
    if texto.startswith(comandos_sin_slash):
        return False  # Delegar al caller para la lógica completa

    if texto.startswith("/"):
        # Comandos que el router reconoce y delega al caller (peticiones_telegram)
        # Estos son manejados por los comandos existentes en peticiones_telegram.recibir()
        # Pero los reconocemos aquí para no enviar "Recibido ✓" innecesariamente
        comandos_router = ["/estado", "/ayuda", "/help", "/sintesis", "/renovar", "/alcance",
                           "/ver", "/approve", "/edit", "/reject", "/delete", "/sent",
                           "/higgsfield"]
        for c in comandos_router:
            if texto.startswith(c):
                # Delegar al caller para la lógica completa
                return False
        # Si no es un comando conocido, continuar para que el caller lo maneje
        return False

    # 2. CASO (#n ..., callbacks, hilos) - delegar a canal_casos
    if caso_func and caso_func(texto):
        return True

    # 3. RESPUESTA CORTA (si / no / opción:<n>)
    if _aplicar_respuesta_corta(texto):
        # La respuesta corta se aplica a la última pregunta abierta del caso
        # canal_casos.atender_hilo lo maneja
        return False  # Dejar que el caller lo procese via atender_hilo

    # 4. PREGUNTA abierta (termina en ?)
    if texto.rstrip().endswith("?"):
        caso_num = _extraer_numero_caso(texto)
        card = _crear_card_entendido(texto, caso_num)
        say(card.texto, parse_mode="HTML")
        return True

    # 5. PETICIÓN HIGGSFIELD (sin comando) - detectar y crear propuesta
    if _es_peticion_higgsfield(texto):
        if procesar_peticion_func:
            procesar_peticion_func(texto)
        return True

    # 6. PETICIÓN NORMAL - encolar y enviar tarjeta "Entendí"
    if encolar_func:
        message_id = encolar_func(texto)
        # Enviar tarjeta "Entendí" con plan básico
        caso_num = _extraer_numero_caso(texto)
        card = _crear_card_entendido(texto, caso_num)
        card.message_id = message_id
        say(card.texto, parse_mode="HTML")
        return True

    # Sin enrutar - devolver False para que el caller procese como petición normal
    return False


def CC_atender_texto_caso(texto: str, *, decir: Optional[Callable] = None,
                          mensaje_id: Optional[int] = None) -> bool:
    """Wrapper para atender_texto_caso desde el router."""
    from canal_casos import atender_texto_caso
    return atender_texto_caso(texto, ruta=None, decir=decir, mensaje_id=mensaje_id)