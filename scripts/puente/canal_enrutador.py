#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Enrutador limpio del canal de diseño (CAN1130C).

Orden único: comando → caso (#n, hilo, callback) → respuesta corta → pregunta (💬) → petición.
Sin red ni estado global: recibe el update y la conversación abierta; devuelve una `Ruta`.
"""
from __future__ import annotations

import re
import time
import unicodedata
from dataclasses import dataclass
from typing import Any, Mapping, Optional

COMANDO, CASO, RESPUESTA_CORTA = "comando", "caso", "respuesta_corta"
PREGUNTA, PETICION, FALLO, IGNORAR = "pregunta", "peticion", "fallo", "ignorar"
VIDA_PREGUNTA_S = 12 * 3600
_SI = {"si", "sí", "s", "ok", "okay", "vale", "dale", "adelante", "hazlo", "claro", "perfecto",
       "yes", "va", "listo", "de acuerdo", "venga", "procede", "ejecuta"}
_NO = {"no", "nop", "cancela", "cancelar", "olvídalo", "olvidalo", "déjalo", "dejalo", "descarta",
       "mejor no", "para", "nada"}
_OPCION = re.compile(r"^(?:opci[oó]n\s*)?(\d{1,2})[.)]?$", re.I)
_CASO = re.compile(r"^\W*#\s*(\d{1,3})\b\s*(.*)$", re.S)
_ACCION = re.compile(r"^(si|sí|ok|dale|adelante|aprueba|aprobar\s+[ab]|cambios?|pausa|ver|a|b|tema)\b[:\s]*(.*)$", re.I)
_TRABAJO = re.compile(r"^(?:haz|hazme|genera|gen[eé]rame|crea|cr[eé]ame|desarrolla|prepara|prep[aá]rame|"
                      r"escribe|esc[ií]beme|dise[nñ]a|env[ií]a(?:me)?|m[aá]nda(?:me)?|necesito|quiero)\b", re.I)
_PREGUNTA = re.compile(r"^(?:¿\s*)?(qu[eé]|c[oó]mo|cu[aá]ndo|d[oó]nde|cu[aá]l|qui[eé]n|por qu[eé]|"
                       r"para qu[eé]|puedes|podr[ií]as|sabes|me dices|hay\b)", re.I)


@dataclass
class Ruta:
    tipo: str
    texto: str = ""
    comando: str = ""
    argumentos: str = ""
    caso: Optional[int] = None
    accion: str = ""
    resto: str = ""
    update_id: Optional[int] = None
    mensaje_raiz: Optional[int] = None
    callback_id: str = ""
    chat_id: str = ""
    hay_pregunta: bool = False


def _plano(texto: str) -> str:
    sin = unicodedata.normalize("NFD", str(texto or "").strip().lower())
    sin = "".join(c for c in sin if unicodedata.category(c) != "Mn")
    return re.sub(r"^[¡!¿?.,;:\s]+|[¡!¿?.,;:\s]+$", "", sin)


def accion_de_caso(texto: str) -> tuple[str, str]:
    """Devuelve (acción, resto): «cambios: X» → («cambios», «X»)."""
    m = _ACCION.match(str(texto or "").strip())
    if not m:
        return ("respuesta", str(texto or "").strip())
    crudo, resto = _plano(m.group(1)), (m.group(2) or "").strip()
    if crudo in {"si", "ok", "dale", "adelante", "aprueba"} or crudo.startswith("aprobar"):
        return ("a" if crudo.endswith(" a") else "b" if crudo.endswith(" b") else "si", resto)
    if crudo.startswith("cambio") or crudo == "tema":
        return ("cambios", resto)
    return (crudo, resto)


def caso_en_texto(texto: str) -> Optional[int]:
    m = _CASO.match(str(texto or "").strip())
    return int(m.group(1)) if m else None


def resto_de_caso(texto: str) -> str:
    m = _CASO.match(str(texto or "").strip())
    return (m.group(2) or "").strip() if m else str(texto or "").strip()


def es_respuesta_corta(texto: str) -> Optional[str]:
    """«si» | «no» | «opcion:<n>»; None si el mensaje no es una respuesta corta."""
    p = _plano(texto)
    if p in _SI:
        return "si"
    if p in _NO:
        return "no"
    m = _OPCION.match(p)
    return "opcion:" + m.group(1) if m else None


def es_pregunta(texto: str) -> bool:
    t = str(texto or "").strip()
    if not t or t.startswith("/") or _TRABAJO.match(t):
        return False
    return t.endswith("?") or bool(_PREGUNTA.match(t))


def preferencia_permitida(texto: str) -> bool:
    """Una petición solo se guarda como preferencia si EMPIEZA por recuerda, siempre o a partir de ahora."""
    return bool(re.match(r"^\W*(recu[eé]rda|siempre\b|a partir de ahora)\b", str(texto or ""), re.I))


def limpiar_preferencias(datos: Any) -> tuple[dict[str, Any], list[str]]:
    """Quita las claves «preferencia» y «siempre» mal guardadas. Devuelve (limpias, eliminadas)."""
    if isinstance(datos, list):
        datos = {f"preferencia_{i}": v for i, v in enumerate(datos)}
    if not isinstance(datos, dict):
        return ({}, [])
    quitadas = [k for k in ("preferencia", "siempre") if k in datos]
    return ({k: v for k, v in datos.items() if k not in quitadas}, quitadas)


def _texto_de(update: Mapping[str, Any]) -> tuple[str, str, Optional[int], Optional[int]]:
    m = update.get("message") or update.get("edited_message") or {}
    texto = (m.get("text") or m.get("caption") or "").strip()
    chat_id = str((m.get("chat") or {}).get("id") or "")
    raiz = (m.get("reply_to_message") or {}).get("message_id")
    return (texto, chat_id, raiz, update.get("update_id"))


def clasificar(update: Mapping[str, Any], *, conversacion: Optional[Mapping[str, Any]] = None,
               hilos: Optional[Mapping[Any, int]] = None, ahora: Optional[float] = None) -> Ruta:
    """Clasifica un update en una sola ruta, en el orden del contrato."""
    cb = update.get("callback_query") or {}
    if cb:
        datos = str(cb.get("data") or "")
        chat = str((cb.get("message") or {}).get("chat", {}).get("id") or "")
        if datos in ("reintentar", "pausar", "dejarlo"):
            return Ruta(FALLO, accion="reintentar" if datos == "reintentar" else "dejarlo",
                        callback_id=str(cb.get("id") or ""), chat_id=chat)
        m = re.match(r"caso:(\d{1,3}):([a-z]+)", datos)
        if m:
            return Ruta(CASO, caso=int(m.group(1)), accion=m.group(2),
                        callback_id=str(cb.get("id") or ""), chat_id=chat)
    texto, chat_id, raiz, update_id = _texto_de(update)
    if not texto:
        return Ruta(IGNORAR, chat_id=chat_id, update_id=update_id)
    if texto.startswith("/"):
        parte, _, args = texto.partition(" ")
        return Ruta(COMANDO, texto=texto, comando=parte.split("@")[0].lower(), argumentos=args.strip(),
                    chat_id=chat_id, update_id=update_id, mensaje_raiz=raiz)
    numero = caso_en_texto(texto)
    if numero is None and raiz is not None and hilos:
        numero = hilos.get(raiz) or hilos.get(str(raiz))
    if numero is not None:
        accion, resto = accion_de_caso(resto_de_caso(texto) if caso_en_texto(texto) is not None else texto)
        return Ruta(CASO, texto=texto, caso=numero, accion=accion, resto=resto, chat_id=chat_id,
                    update_id=update_id, mensaje_raiz=raiz)
    corta = es_respuesta_corta(texto)
    if corta:
        abierta = conversacion if isinstance(conversacion, Mapping) else {}
        fresca = bool(abierta.get("pregunta") or abierta.get("contexto"))
        if fresca and (ahora or time.time()) - float(abierta.get("t") or 0) > VIDA_PREGUNTA_S:
            fresca = False
        return Ruta(RESPUESTA_CORTA, texto=texto, accion=corta, hay_pregunta=fresca,
                    chat_id=chat_id, update_id=update_id, mensaje_raiz=raiz)
    if es_pregunta(texto):
        return Ruta(PREGUNTA, texto=texto, chat_id=chat_id, update_id=update_id, mensaje_raiz=raiz)
    return Ruta(PETICION, texto=texto, chat_id=chat_id, update_id=update_id, mensaje_raiz=raiz)


def enrutar(update: Mapping[str, Any], manejadores: Mapping[str, Any], **kw: Any) -> Any:
    """Clasifica y entrega la ruta al manejador de su tipo (o a «_» si no hay uno concreto)."""
    ruta = clasificar(update, **kw)
    fn = manejadores.get(ruta.tipo) or manejadores.get("_")
    return fn(ruta) if fn else ruta


__all__ = ["COMANDO", "CASO", "RESPUESTA_CORTA", "PREGUNTA", "PETICION", "FALLO", "IGNORAR",
           "Ruta", "clasificar", "enrutar", "accion_de_caso", "caso_en_texto", "es_respuesta_corta",
           "es_pregunta", "preferencia_permitida", "limpiar_preferencias"]
