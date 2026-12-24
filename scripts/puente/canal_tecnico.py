#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""CAN1130G · Canal técnico: avisos sin decisión ni avance de caso → Mando.

Regla (§3.7): si el aviso no le pide nada a Maggasukha ni le informa de un
caso (sesiones, colas, la Mac, reintentos, reinicios, accesos), va al Mando
por el mensajero con destino «tecnico», nunca al chat de diseño. La excepción
es un caso bloqueado más de 24 h: un solo aviso ⚠️ en palabras simples.

Este módulo es puro salvo `avisar`, que delega en `canal_mensajes`. Nada de
red ni de Telegram real aquí: el transporte es el mensajero único.
"""
from __future__ import annotations

import re
import unicodedata
from typing import Any, Optional

try:
    from canal_mensajes import LIMITE_TEXTO, Tarjeta, _cortar, _es_tecnico
except Exception:  # noqa: BLE001 — sin mensajero, solo queda el registro local
    Tarjeta = None  # type: ignore[assignment]
    _es_tecnico = lambda _t: False  # type: ignore[assignment]

# Intención técnica: qué se espera de Maggasukha en este caso, o nada.
_TECNICO_RE = re.compile(
    r"mac no responde|puerta contest|sin respuesta|401|"
    r"sesión|sesion|autenticación|reintent\w*|\ben cola\b|de vuelta|"
    r"orquestador|enjambre|commit|sha-?256|nota ??:|"
    r"no se pudo reparar|repara\w* automáticamente|24\s*h\b|"
    r"\bmando\b|canal técnico", re.I)

# Preferencias mal guardadas: el aviso de guardado no es para el chat.
_AvisoGuardado_RE = re.compile(
    r"preferencia guardada|rutina registrada", re.I)


def es_aviso_tecnico(texto: str) -> bool:
    """True si el texto es un aviso técnico (sin decisión ni avance de caso).

    Se mira con el texto original, antes de limpiar la jerga: si se limpiara
    primero («Mac»→«», «cola»→«»), parecería un mensaje normal.
    """
    t = str(texto or "")
    if _AvisoGuardado_RE.search(t):
        return True
    return bool(_es_tecnico(t)) or bool(_TECNICO_RE.search(t))


def destino_de(texto: str) -> str:
    """«tecnico» (Mando) o «diseno» (chat de diseño)."""
    return "tecnico" if es_aviso_tecnico(texto) else "diseno"


def tarjeta_tecnica(titulo: str, detalle: str) -> Optional[Any]:
    """Tarjeta con destino «tecnico» lista para `canal_mensajes.enviar`."""
    if Tarjeta is None:
        return None
    import html as _html
    texto = f"🔧 <b>{_html.escape(titulo)}</b>\n{_html.escape(detalle)}"
    return Tarjeta(texto=_cortar(texto, LIMITE_TEXTO), destino="tecnico")


def avisar(titulo: str, detalle: str) -> bool:
    """Envía el aviso técnico al Mando por el mensajero único. Nunca lanza."""
    tarjeta = tarjeta_tecnica(titulo, detalle)
    if tarjeta is None:
        return False
    try:
        from canal_mensajes import enviar
        return enviar(tarjeta) is not None
    except Exception:  # noqa: BLE001 — el aviso nunca tumba al emisor
        return False


# ── Limpieza de preferencias mal guardadas ──────────────────────────────────

def _norm(texto: str) -> str:
    t = unicodedata.normalize("NFKD", str(texto or "").lower())
    return "".join(c for c in t if not unicodedata.combining(c))


def es_preferencia_mal_guardada(texto: str) -> bool:
    """True si el valor es una condición de envío, no una preferencia.

    «Envíame antes la idea…» es una condición de las aprobaciones pendientes
    (vive en `condiciones.json`), no una preferencia permanente: guardarla en
    `preferencias.json` la vuelve a disparar como aviso en el chat.
    """
    t = _norm(texto)
    return bool(re.search(r"\b(enviame|mandame|envia|manda)\b.{0,60}\bantes\b", t))


def preferencias_sanas(prefs: Any) -> tuple[dict[str, Any], list[str]]:
    """(preferencias que quedan, claves retiradas). Pura: no toca disco."""
    if not isinstance(prefs, dict):
        return {}, []
    sanas: dict[str, Any] = {}
    retiradas: list[str] = []
    for clave, valor in prefs.items():
        texto = str(valor or "")
        if clave == "preferencia" and es_preferencia_mal_guardada(texto):
            retiradas.append(clave)
            continue
        sanas[clave] = valor
    return sanas, retiradas
