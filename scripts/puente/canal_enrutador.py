#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Enrutador de mensajes para el canal Audiovisual y diseño (CAN1130C).

Orden de enrutamiento: comando -> caso (#n, hilo, callback) -> respuesta corta -> pregunta (💬) -> petition.
Sustituye el grande recibir() de peticiones_telegram.py.
"""

from __future__ import annotations

import datetime
import json
import os
import re
import sys
from typing import Any, Optional

# Asegurar path
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import canal_casos as CC  # CAS: casos con número, botones, hilos

from canal_mensajes import (
    Tarjeta,
    _para_html,
    _cortar,
    tg,
    editar,
)

from peticiones_telegram import (
    CHAT,
    COLA,
    decir,
    ENV,
    TOKEN,
    actualizar,
    leer_json,
    escribir_json,
    bloqueo,
    hay_trabajo,
    log,
    tg,
    editar,
    _registrar_mensaje_audiovisual,
    _reflejar_en_mac,
    _registrar_mensaje_recibido,
    _para_telegram,
    _es_peticion_higgsfield,
    _crear_propuesta_higgsfield,
    _hfa_base,
    _hfa_propuestas,
    _hfa_aprobaciones,
    _hfa_gastos,
    _hfa_limites,
    _hfa_limite_proyecto,
    _hfa_guardar_aprobacion,
    _hfa_guardar_limite,
    reencolar_fallidas,
    atender_encargo,
    atender_alcance,
    atender_descartar,
    planificar_base,
    _convertir_en_encargo,
    _atender_respuesta_corta,
    _registrar_accion_alex_drive_escritura,
    _COND as _cond,
    _CONJUNTO as _conjunto,
    _avanzar_conjunto,
    _aceptar_con_condiciones,
    _iniciar_conjunto,
    _acciones,
    _reportar_peticion_fallida,
    _atender_orden_director_a1,
    _comando_renovar,
    _comando_alcance,
    _comando_ver,
    _comando_approve,
    _comando_edit,
    _comando_reject,
    _comando_delete,
    _comando_sent,
    _comando_higgsfield_listar,
    _comando_higgsfield_aprobar,
    _comando_higgsfield_rechazar,
    _comando_higgsfield_presupuesto,
    _comando_sintesis,
    _comando_recomendacion,
    texto_estado,
    texto_ayuda,
)


DIR = os.path.join(os.path.expanduser("~"), ".starseed", "peticiones")
cola_path = COLA
estado_path = os.path.join(DIR, "estado.json")


def _leer_cola() -> list[dict[str, Any]]:
    return leer_json(COLA, [])


def _escribir_cola(cola: list[dict[str, Any]]) -> None:
    escribir_json(COLA, cola[-200:])


def _hash_texto(texto: str) -> str:
    return str(hash(texto))[-12:]


def _ya_en_cola(update_id: int, cola: list[dict[str, Any]]) -> bool:
    return any(p["id"] == update_id for p in cola)


def _registrar_en_cola(texto: str, update_id: int) -> None:
    with bloqueo:
        cola = _leer_cola()
        if not _ya_en_cola(update_id, cola):
            cola.append({"id": update_id, "texto": texto, "recibida": __import__("time").time(), "estado": "nueva", "intentos": 0})
            _escribir_cola(cola)


def _tarjeta_entendido(entendido: str, plan: str, caso_numero: Optional[int] = None) -> Tarjeta:
    caso = f" · caso #{caso_numero}" if caso_numero else ""
    texto = (
        f"📝 <b>Entendí:</b> {_para_html(_para_telegram(entendido))}\n"
        f"<b>Lo hago así:</b> {_para_html(_para_telegram(plan))}{caso}"
    )
    return Tarjeta(texto=_cortar(texto, 600))


def _tarjeta_resultado(titulo: str, resultado: str) -> Tarjeta:
    lineas = [f"✅ <b>{_para_html(titulo)}</b>", _para_html(resultado)]
    return Tarjeta(texto=_cortar("\n".join(lineas), 600))


def _tarjeta_fallo(que_no_salio: str, por_que: str, que_hago_ahora: str) -> Tarjeta:
    texto = (
        f"⚠️ <b>{_para_html(que_no_salio)}</b>\n"
        f"{_para_html(por_que)} · {_para_html(que_hago_ahora)}"
    )
    keyboard = [[
        {"text": "🔁 Reintentar ya", "callback_data": "reintentar"},
        {"text": "⏸ Dejarlo", "callback_data": "pausar"},
    ]]
    return Tarjeta(texto=_cortar(texto, 600), inline_keyboard=keyboard)


def _procesar_comando(texto: str, update_id: int) -> bool:
    """Procesa comandos directos. Devuelve True si manejó el comando."""
    if texto.startswith("/estado"):
        decir(texto_estado(leer_json(COLA, []), leer_json(estado_path, {}).get("notebooklm", {})))
        return True
    if texto == "/renovar" or texto.startswith("/renovar "):
        partes_ren = texto.split(" ", 1)
        _comando_renovar(partes_ren[1].strip() if len(partes_ren) > 1 else "")
        return True
    if texto.startswith(("/start", "/ayuda", "/help")):
        decir(texto_ayuda())
        return True
    if texto.startswith("/alcance"):
        _comando_alcance()
        return True
    if texto.startswith("/ver "):
        _, pid = texto.split(" ", 1)
        _comando_ver(pid)
        return True
    if texto.startswith("/approve "):
        _, pid = texto.split(" ", 1)
        _comando_approve(pid)
        return True
    if texto.startswith("/edit "):
        _, resto = texto.split(" ", 1)
        if " " not in resto:
            decir("Uso: /edit <id> <texto nuevo>")
            return True
        pid, nuevo_texto = resto.split(" ", 1)
        _comando_edit(pid, nuevo_texto)
        return True
    if texto.startswith("/reject "):
        _, pid = texto.split(" ", 1)
        _comando_reject(pid)
        return True
    if texto.startswith("/delete "):
        _, pid = texto.split(" ", 1)
        _comando_delete(pid)
        return True
    if texto.startswith("/sent "):
        _, pid = texto.split(" ", 1)
        _comando_sent(pid)
        return True
    if texto == "/higgsfield":
        _comando_higgsfield_listar()
        return True
    if texto.startswith("/higgsfield aprobar "):
        pid = texto.split(" ", 2)[2]
        _comando_higgsfield_aprobar(pid, subir_a_drive=None)
        return True
    if texto.startswith("/higgsfield rechazar "):
        pid = texto.split(" ", 2)[2]
        _comando_higgsfield_rechazar(pid)
        return True
    if texto.startswith("/higgsfield presupuesto "):
        args = texto.split(" ", 2)[2]
        _comando_higgsfield_presupuesto(args)
        return True
    if texto == "/higgsfield presupuesto":
        _comando_higgsfield_presupuesto("")
        return True
    if _es_peticion_higgsfield(texto):
        propuesta = _crear_propuesta_higgsfield(texto)
        propuestas = _hfa_propuestas()
        if isinstance(propuestas, list):
            propuestas.append(propuesta)
        else:
            propuestas = [propuesta]
        os.makedirs(_hfa_base(), exist_ok=True)
        with open(os.path.join(_hfa_base(), "propuestas.json"), "w", encoding="utf-8") as f:
            json.dump({"propuestas": propuestas}, f, ensure_ascii=False, indent=1)
        decir(
            f"Nueva propuesta de Higgsfield creada:\n"
            f"  id: {propuesta['id']}\n"
            f"  proyecto: {propuesta['proyecto']}\n"
            f"  pieza: {propuesta['pieza']}\n"
            f"  modelo: {propuesta['modelo']}\n"
            f"  créditos estimados: {propuesta['creditos_estimados']:.1f}\n"
            f"Para aprobar: /higgsfield aprobar {propuesta['id']}\n"
            f"Para rechazar: /higgsfield rechazar {propuesta['id']}"
        )
        return True
    if texto.startswith("/sintesis"):
        _comando_sintesis(texto)
        return True
    if texto.startswith(("aprobar ", "rechazar ", "ya existe ", "encarga ")):
        _comando_recomendacion(texto)
        return True
    respuesta_orden = _atender_orden_director_a1(texto)
    if respuesta_orden:
        decir(respuesta_orden)
        return True
    return False


def _procesar_caso(texto: str, mensaje_id: Optional[int], update_id: int, decir_fn) -> bool:
    """Procesa mensajes de caso #n. Devuelve True si manejó el caso."""
    from canal_casos import atender_texto_caso, atender_hilo

    if CC.atender_texto_caso(texto, ruta=None, decir=decir_fn, mensaje_id=mensaje_id):
        return True
    if mensaje_id and CC.atender_hilo(
        {"message": {"message_id": mensaje_id, "reply_to_message": {"message_id": mensaje_id}, "text": texto.strip()}},
        ruta=None,
        decir=decir_fn,
    ):
        return True
    return False


def _procesar_respuesta_corta(texto: str, update_id: int, decir_fn) -> bool:
    """Procesa respuestas cortas si/no/opción:n. Devuelve True si manejó."""
    from peticiones_telegram import _atender_respuesta_corta as _arc

    if _arc(texto, update_id):
        return True
    return False


def log(*partes: Any) -> None:
    """Registra en consola (para depuración del enrutador)."""
    texto = " ".join(str(p) for p in partes)
    print(f"[{datetime.datetime.now().strftime('%Y-%m-%d %H:%M:%S')}] canal_enrutador: {texto}", flush=True)


def _procesar_pregunta(texto: str, update_id: int, decir_fn) -> bool:
    """Procesa preguntas abiertas (condiciones, conjuntos). Devuelve True si manejó."""
    texto_lower = texto.lower()
    t = texto_lower

    # Condiciones (envíame antes / manda me antes)
    if _cond.search(t):
        _aceptar_con_condiciones(texto)
        return True

    # Conjunto (desarrollar varios casos juntos)
    if _conjunto.search(t):
        _iniciar_conjunto(texto, update_id)
        return True

    # Avanzar conjunto
    if _avanzar_conjunto(texto):
        return True

    return False


def recibir(upd: dict[str, Any]) -> None:
    """Enrutador principal de mensajes entrantes (CAN1130C).

    Orden: comando -> caso (#n, hilo, callback) -> respuesta corta -> pregunta (💬) -> petición.
    - Envía UNA tarjeta 📝 'Entendí: … Lo hago así: …' en lugar de 'Recibido ✓ ...'
    - La tarjeta se edita a ✅ cuando hay resultado (3-6 líneas)
    - Fallo: tarjeta ⚠️ con botones Reintentar/Dejarlo
    - Prohíbe la pareja contradictoria 'No pude… lo reintento' + 'Retiro de la cola…'
    """

    cb = upd.get("callback_query")
    if cb:
        chat_cb = str(((cb.get("message") or {}).get("chat") or {}).get("id") or "")
        if chat_cb and chat_cb != CHAT:
            log("ignoro un callback de otro chat")
            return
        from canal_casos import atender_callback

        atender_callback(upd, responder_fn=_caso_responder, pedir_fn=_caso_pedir_cambios,
                         editar_fn=lambda mid, tarjeta: editar(mid, tarjeta))
        return

    m = upd.get("message") or {}
    if str((m.get("chat") or {}).get("id")) != CHAT:
        log("ignoro un mensaje de otro chat")
        return
    texto = (m.get("text") or m.get("caption") or "").strip()
    if not texto:
        decir("Por ahora atiendo mensajes de texto.")
        return

    update_id = upd["update_id"]

    # 1. COMANDO: responden inmediatamente, SIN encolar ni "Recibido ✓"
    if _procesar_comando(texto, update_id):
        return

    # 2. CASO: #n …, hilos, callback de caso
    mensaje_id = m.get("message_id")
    if _procesar_caso(texto, mensaje_id, update_id, decir):
        return

    # 3. RESPUESTA CORTA: si / no / opción:<n>
    if _procesar_respuesta_corta(texto, update_id, decir):
        return

    # 4. PREGUNTA (💬): condiciones y modo conjunto
    if _procesar_pregunta(texto, update_id, decir):
        return

    # 5. PETICIÓN normal: encolar y mostrar tarjeta 📝 (nunca "Recibido ✓")
    _registrar_en_cola(texto, update_id)

    # Tarjeta 📝 "Entendí: … Lo hago así: …" — UNA tarjeta que se edita después
    try:
        plan_inicial = "procesando petición"
        tarjeta = _tarjeta_entendido(texto, plan_inicial)
        decir(tarjeta.texto)  # enviar la tarjeta inicial
        # Registrar para posible edición después
        actualizar(update_id, estado="en_curso", plan={"tipo": "respuesta", "fuente": "cuaderno", "artefactos": [], "urls": {"youtube": [], "drive": [], "web": []}, "resumen": ""})
    except Exception as e:
        log("Error creando tarjeta de petición:", str(e)[:300])
        decir(f"⚠️ Error procesando tu petición: {str(e)[:200]}")
        return

    hay_trabajo.set()
    _registrar_mensaje_recibido(texto)


def _caso_responder(callback_id: Any, texto: str = "") -> Any:
    return tg("answerCallbackQuery", {"callback_query_id": callback_id, "text": texto[:200]})


def _caso_pedir_cambios(caso: dict[str, Any], cb: dict[str, Any]) -> None:
    chat = ((cb.get("message") or {}).get("chat") or {}).get("id") or CHAT
    raiz = caso.get("mensaje_raiz") or (cb.get("message") or {}).get("message_id")
    tg("sendMessage", {
        "chat_id": chat, "text": "✏️ Dime los cambios del #%d en este hilo." % caso["id"],
        "reply_to_message_id": raiz, "reply_markup": json.dumps({"force_reply": True, "selective": True}),
    })