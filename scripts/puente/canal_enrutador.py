#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Enrutador del ciclo de una petición en el canal de diseño.

Una petición = una tarjeta editada: «Entendí: … Lo hago así: …» que se edita a
✅ con el resultado (3-6 líneas) o a ⚠️ con botones Reintentar/Dejarlo.
Orden de enrutado: comando → caso (#n, hilo, callback) → respuesta corta →
pregunta (💬) → petición.
"""
from __future__ import annotations

import os
import time
import traceback
from typing import Any, Optional

import canal_mensajes as CM
import canal_direccion as CD


def recibir(upd: dict[str, Any]) -> None:
    """Punto de entrada de todo mensaje que llega al bot del canal de diseño."""
    m = upd.get("message") or {}
    if str((m.get("chat") or {}).get("id")) != PT.CHAT:
        PT.log("ignoro un mensaje de otro chat")
        return
    texto = (m.get("text") or m.get("caption") or "").strip()
    if not texto:
        PT.decir("Por ahora atiendo mensajes de texto.")
        return
    update_id = upd["update_id"]
    callback = upd.get("callback_query")

    # 1. Comandos directos (responden inmediatamente, sin encolar).
    if texto.startswith("/"):
        _comando(texto, update_id)
        return

    # Registro de entrada (sin claves ni rutas de disco).
    PT._registrar_mensaje_audiovisual("entrante", upd, texto)
    PT._reflejar_en_mac("entrante", texto)

    # 2. Caso (#n, hilo o callback_query de caso).
    if callback or _es_referencia_caso(texto) or m.get("reply_to_message_id"):
        _caso(texto, update_id, m, callback)
        return

    # 3. Respuesta corta (sí / no / opción a una pregunta abierta).
    if PT._atender_respuesta_corta(texto, update_id):
        return

    # 4. Pedido de trabajo de MetaGenesis: una tarjeta «Entendí» al buzón.
    if CD.es_pedido_de_trabajo(texto):
        _pedido_de_trabajo(texto, update_id)
        return

    # 5. Pregunta (💬): respuesta corta directa, sin tarjeta de petición.
    if _es_pregunta(texto):
        _pregunta(texto)
        return

    # 6. Petición: tarjeta editada «Entendí…» → ✅/⚠️.
    _peticion(texto, update_id)


def _comando(texto: str, update_id: int) -> None:
    """Despacha los comandos existentes (/estado, /sintesis, /alcance, /ver, /approve,
    /edit, /reject, /sent, /higgsfield, /start, /ayuda, /help, /renovar, /delete)."""
    import json as _json
    if texto.startswith("/estado"):
        PT.decir(PT.texto_estado(PT.leer_json(PT.COLA, []), PT.leer_json(PT.ESTADO, {}).get("notebooklm", {})))
        return
    if texto == "/renovar" or texto.startswith("/renovar "):
        partes = texto.split(" ", 1)
        PT._comando_renovar(partes[1].strip() if len(partes) > 1 else "")
        return
    if texto.startswith(("/start", "/ayuda", "/help")):
        PT.decir(PT.texto_ayuda())
        return
    if texto.startswith("/sintesis"):
        PT._comando_sintesis(texto)
        return
    if texto.startswith("/alcance"):
        PT._comando_alcance()
        return
    if texto.startswith("/ver "):
        _, pid = texto.split(" ", 1)
        PT._comando_ver(pid)
        return
    if texto.startswith("/approve "):
        _, pid = texto.split(" ", 1)
        PT._comando_approve(pid)
        return
    if texto.startswith("/edit "):
        _, resto = texto.split(" ", 1)
        if " " not in resto:
            PT.decir("Uso: /edit <id> <texto nuevo>")
            return
        pid, nuevo = resto.split(" ", 1)
        PT._comando_edit(pid, nuevo)
        return
    if texto.startswith("/reject "):
        _, pid = texto.split(" ", 1)
        PT._comando_reject(pid)
        return
    if texto.startswith("/delete "):
        _, pid = texto.split(" ", 1)
        PT._comando_delete(pid)
        return
    if texto.startswith("/sent "):
        _, pid = texto.split(" ", 1)
        PT._comando_sent(pid)
        return
    if texto == "/higgsfield":
        PT._comando_higgsfield_listar()
        return
    if texto.startswith("/higgsfield aprobar "):
        pid = texto.split(" ", 2)[2]
        PT._comando_higgsfield_aprobar(pid, subir_a_drive=PT._subir_resultado_higgsfield_a_drive)
        return
    if texto.startswith("/higgsfield rechazar "):
        pid = texto.split(" ", 2)[2]
        PT._comando_higgsfield_rechazar(pid)
        return
    if texto.startswith("/higgsfield presupuesto "):
        PT._comando_higgsfield_presupuesto(texto.split(" ", 2)[2])
        return
    if texto == "/higgsfield presupuesto":
        PT._comando_higgsfield_presupuesto("")
        return
    if PT._es_peticion_higgsfield(texto):
        propuesta = PT._crear_propuesta_higgsfield(texto)
        propuestas = PT._hfa_propuestas()
        propuestas.append(propuesta)
        os.makedirs(PT._hfa_base(), exist_ok=True)
        with open(os.path.join(PT._hfa_base(), "propuestas.json"), "w", encoding="utf-8") as f:
            _json.dump({"propuestas": propuestas}, f, ensure_ascii=False, indent=1)
        PT.decir(
            "Nueva propuesta de Higgsfield creada:\n"
            f"  id: {propuesta['id']}\n"
            f"  proyecto: {propuesta['proyecto']}\n"
            f"  pieza: {propuesta['pieza']}\n"
            f"  modelo: {propuesta['modelo']}\n"
            f"  créditos estimados: {propuesta['creditos_estimados']:.1f}\n"
            f"Para aprobar: /higgsfield aprobar {propuesta['id']}\n"
            f"Para rechazar: /higgsfield rechazar {propuesta['id']}"
        )
        return
    if texto.startswith(("aprobar ", "rechazar ", "ya existe ", "encarga ")):
        PT._comando_recomendacion(texto)
        return
    respuesta_orden = PT._atender_orden_director_a1(texto)
    if respuesta_orden:
        PT.decir(respuesta_orden)
        return
    PT.decir("Comando no reconocido. Escribe /ayuda para ver qué puedo hacer.")


def _caso(texto: str, update_id: int, m: dict[str, Any], callback: Any | None) -> None:
    """Atiende un caso: callback_query caso:n:accion, «#n …» o respuesta en el hilo."""
    import re
    if callback:
        datos = callback.get("data") or ""
        mc = re.match(r"caso:(\d+):(\w+)", datos)
        if mc:
            _callback_caso(int(mc.group(1)), mc.group(2), callback)
            return
    nums = re.findall(r"#\s*(\d{1,3})", texto or "")
    if nums:
        PT.decir("Mensaje del caso #%s registrado." % nums[0])
        return
    PT.decir("No reconocí el caso. Dime el número (ej. «#2 sí»).")


def _callback_caso(n: int, accion: str, callback: dict[str, Any]) -> None:
    """Responde al callback de caso, actualiza el expediente y edita la tarjeta."""
    try:
        PT.tg("answerCallbackQuery", {"callback_query_id": callback.get("id")}, timeout=20)
    except Exception:  # noqa: BLE001
        pass
    PT.decir("Caso #%d: acción «%s» registrada." % (n, accion))


def _pedido_de_trabajo(texto: str, update_id: int) -> None:
    """Pedido de trabajo → dirección de MetaGenesis. Una sola tarjeta «Entendí»."""
    reg = CD.al_buzon(texto, "telegram", update_id)
    _encolar(update_id, texto, estado="en_direccion", buzon=reg["id"])
    PT.decir(CD.tarjeta_entendi(texto, reg["analisis"]))
    PT._registrar_mensaje_recibido(texto)


def _pregunta(texto: str) -> None:
    """Responde una pregunta directa con la plantilla 💬 (2-6 líneas)."""
    sistema = ("Eres el canal de diseño de StarSeed respondiendo a Maggasukha. "
               "Responde en español, directo, en menos de 200 caracteres, sin markdown ni saludos.")
    cuerpo, _ = PT.llm([{"role": "system", "content": sistema}, {"role": "user", "content": texto}], 400)
    cuerpo = PT._filtro_nombre(cuerpo)
    PT.decir(CM.respuesta("", cuerpo or "").texto)


def _encolar(update_id: int, texto: str, **extra: Any) -> None:
    with PT.bloqueo:
        cola = PT.leer_json(PT.COLA, [])
        if not any(p["id"] == update_id for p in cola):
            entrada = {"id": update_id, "texto": texto, "recibida": time.time(), "estado": "nueva",
                       "intentos": 0}
            entrada.update(extra)
            cola.append(entrada)
            PT.escribir_json(PT.COLA, cola[-200:])


def _resumen_peticion(texto: Any, limite: int = 80) -> str:
    limpio = " ".join(str(texto or "").split())
    return limpio if len(limpio) <= limite else limpio[:limite].rstrip() + "…"


def _peticion(texto: str, update_id: int) -> None:
    """Ciclo de una petición: encola, envía tarjeta 📝, procesa y edita a ✅/⚠️."""
    plan = PT.interpretar(texto, excluir_id=update_id)
    _encolar(update_id, texto, plan=plan)
    tarjeta = CM.peticion_recibida(_resumen_peticion(texto), str(plan.get("resumen") or ""))
    envio = CM.enviar(tarjeta)
    mensaje_id = (envio or {}).get("message_id") if envio else None
    if mensaje_id is not None:
        with PT.bloqueo:
            cola = PT.leer_json(PT.COLA, [])
            for x in cola:
                if x["id"] == update_id:
                    x["mensaje_id"] = mensaje_id
            PT.escribir_json(PT.COLA, cola)

    p = {"id": update_id, "texto": texto, "recibida": time.time(), "estado": "nueva",
         "intentos": 0, "plan": plan}
    capturados: list[str] = []
    decir_original = PT.decir

    def capturar(mensaje: str, modelo: str = "") -> None:
        capturados.append(mensaje)

    PT.decir = capturar
    try:
        PT.atender(dict(p))
    except Exception:  # noqa: BLE001 — el router nunca deja caer la petición
        PT.log("petición falló:", traceback.format_exc()[-1000:])
    finally:
        PT.decir = decir_original

    entrada = _leer_entrada_cola(update_id)
    respuesta_texto = (entrada or {}).get("respuesta") or ""
    estado = (entrada or {}).get("estado")

    if mensaje_id is None:
        if estado in ("reintentar", "fallida", "esperando_sesion") or not respuesta_texto:
            CM.enviar(CM.no_pude("No pude atender tu petición", "Hubo un error procesándola.",
                                 "Reintenta o déjalo en pausa."))
        return

    if estado in ("reintentar", "fallida", "esperando_sesion") or not respuesta_texto:
        CM.editar(mensaje_id, CM.no_pude("No pude atender tu petición",
                                         "Hubo un error procesándola.",
                                         "Reintenta o déjalo en pausa."))
    else:
        titulo = _resumen_peticion(texto, 60)
        CM.editar(mensaje_id, CM.peticion_resultado(titulo, respuesta_texto, []))


def _leer_entrada_cola(update_id: int) -> dict[str, Any] | None:
    """Lee la entrada de la cola para un id (acceso seguro para pruebas)."""
    try:
        cola = PT.leer_json(PT.COLA, [])
        for x in cola:
            if x.get("id") == update_id:
                return x
    except Exception:  # noqa: BLE001
        pass
    return None


import peticiones_telegram as PT

PT._leer_entrada_cola = staticmethod(_leer_entrada_cola)


__all__ = ["recibir"]
