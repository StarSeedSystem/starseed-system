#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Enrutador del canal de diseño (CAN1130C).

Clasifica el mensaje entrante en el orden de la arquitectura
(`architecture/canal-diseno-1130.md` §3): comando → caso (#n, hilo, callback)
→ respuesta corta → pregunta (💬) → petición.

No envía nada ni encola: devuelve la categoría y `recibir()` ejecuta la
acción (mensajero único `canal_mensajes`, verificación audiovisual y cola
durable). Así una petición produce UNA tarjeta 📝 «Entendí…» que el worker
edita a ✅, y nunca el saludo suelto «Recibido ✓…».
"""
import re
from typing import Optional

COMANDOS = (
    "/estado", "/renovar", "/start", "/ayuda", "/help", "/alcance", "/ver ",
    "/approve ", "/edit ", "/reject ", "/delete ", "/sent ", "/higgsfield",
    "/sintesis",
)
COMANDOS_SIN_BARRA = ("aprobar ", "rechazar ", "ya existe ", "encarga ")

_SI = {"si", "sí", "ok", "okay", "vale", "dale", "adelante", "hazlo", "claro", "yes", "va", "listo"}
_NO = {"no", "nop", "cancela", "cancelar", "olvídalo", "olvidalo", "déjalo", "dejalo"}


def es_comando(texto: str) -> bool:
    t = str(texto or "")
    return t.startswith(COMANDOS) or t.startswith(COMANDOS_SIN_BARRA)


def es_respuesta_corta(texto: str) -> bool:
    """True si el texto es solo «sí»/«no»/«opción n» (sin pregunta abierta no dispara nada)."""
    t = re.sub(r"[¡!.,;¿?\s]+", " ", str(texto or "").lower()).strip()
    if t in _SI or t in _NO:
        return True
    return re.fullmatch(r"(?:opci[oó]n |la )?(\d{1,2})", t) is not None


def es_pregunta(texto: str) -> bool:
    return str(texto or "").rstrip().endswith("?")


def numero_caso(texto: str) -> Optional[int]:
    m = re.search(r"#(\d+)", str(texto or ""))
    if m:
        return int(m.group(1))
    m = re.search(r"caso\s+(\d+)", str(texto or ""), re.IGNORECASE)
    return int(m.group(1)) if m else None


def clasificar(texto: str, *, es_caso: bool = False) -> str:
    """Orden §3: comando → caso → respuesta corta → pregunta → petición."""
    t = str(texto or "")
    if es_comando(t):
        return "comando"
    if es_caso:
        return "caso"
    if es_respuesta_corta(t):
        return "respuesta_corta"
    if es_pregunta(t):
        return "pregunta"
    return "peticion"
