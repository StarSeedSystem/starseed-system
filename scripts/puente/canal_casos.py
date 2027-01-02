#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Casos con número del canal de diseño (CAN1130B §5).

Un caso es un expediente con id, nombre, fase (0-5), estado, lo que hay, lo que falta,
su hilo de Telegram y su historial. Aquí viven el registro, los botones `caso:{n}:{accion}`,
el enrutado de «#n …», las respuestas dentro del hilo y el banco de ideas.
"""
from __future__ import annotations

import json
import os
import re
import time
import unicodedata
import uuid
from typing import Any, Callable, Optional

CASA = os.path.expanduser("~")
DIR = os.path.join(CASA, ".starseed", "peticiones")
EXPEDIENTES = os.path.join(DIR, "expedientes.json")
EXPEDIENTES_VIEJO = os.path.join(CASA, ".starseed", "canal", "expedientes.json")
BANCO_IDEAS = os.path.join(DIR, "banco_ideas.json")
INVENTARIO = os.path.join(CASA, ".starseed", "produccion", "inventario")
ORDENES_MAC = os.path.join(DIR, "ordenes-mac.json")

FASES = ("Idea", "Guion", "Storyboard", "Bocetos 3D", "Producción", "Entrega")
ESTADOS = ("decides", "trabajo", "espera", "listo", "pausa", "descartado")
ACCIONES = ("si", "cambios", "pausa", "ver", "a", "b")

_CASO_TEXTO = re.compile(r"^\s*#\s*(\d{1,3})\b\s*[:.,-]?\s*(.*)$", re.I)
_CALLBACK = re.compile(r"^caso:(\d{1,3}):(si|cambios|pausa|ver|a|b)$")


def _leer(ruta: str, defecto: Any) -> Any:
    try:
        with open(ruta, encoding="utf-8") as f:
            return json.load(f)
    except (OSError, ValueError):
        return defecto


def _escribir(ruta: str, datos: Any) -> None:
    os.makedirs(os.path.dirname(ruta) or ".", exist_ok=True)
    tmp = ruta + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(datos, f, ensure_ascii=False, indent=1)
    os.replace(tmp, ruta)


def cargar(ruta: Optional[str] = None) -> list[dict[str, Any]]:
    datos = _leer(ruta or EXPEDIENTES, {"casos": []})
    if isinstance(datos, dict):
        datos = datos.get("casos") or []
    return [c for c in datos if isinstance(c, dict)] if isinstance(datos, list) else []


def guardar(casos: list[dict[str, Any]], ruta: Optional[str] = None) -> None:
    _escribir(ruta or EXPEDIENTES, {"casos": casos})


def migrar(origen: Optional[str] = None, destino: Optional[str] = None) -> dict[str, Any]:
    """Pasa el sembrado viejo a la ruta definitiva y deja en la vieja un enlace simbólico."""
    origen = origen or EXPEDIENTES_VIEJO
    destino = destino or EXPEDIENTES
    if os.path.exists(destino):
        return {"migrados": len(cargar(destino)), "destino": destino, "estado": "ya_existe"}
    casos = cargar(origen)
    guardar(casos, destino)
    if os.path.lexists(origen):
        try:
            os.remove(origen)
            os.makedirs(os.path.dirname(origen), exist_ok=True)
            os.symlink(destino, origen)
        except OSError:
            pass
    return {"migrados": len(casos), "destino": destino, "estado": "migrado"}


def _normalizar(texto: str) -> str:
    t = unicodedata.normalize("NFKD", str(texto or "").lower())
    return "".join(c for c in t if not unicodedata.combining(c)).strip()


def _ahora() -> str:
    return time.strftime("%Y-%m-%dT%H:%M:%S")


def _numero(caso: dict[str, Any]) -> int:
    try:
        return int(str(caso.get("id") or "0"))
    except (TypeError, ValueError):
        return 0


def buscar(numero: int, casos: Optional[list[dict[str, Any]]] = None) -> Optional[dict[str, Any]]:
    for caso in cargar() if casos is None else casos:
        if _numero(caso) == int(numero):
            return caso
    return None


def siguiente_numero(casos: Optional[list[dict[str, Any]]] = None) -> int:
    lista = cargar() if casos is None else casos
    return max([_numero(c) for c in lista] or [0]) + 1


def fase_nombre(caso: dict[str, Any]) -> str:
    try:
        return FASES[int(caso.get("fase") or 0)]
    except (ValueError, IndexError, TypeError):
        return FASES[0]


def registrar_evento(caso: dict[str, Any], que: str, de: str = "", prueba: str = "",
                     mensaje_id: Optional[int] = None) -> dict[str, Any]:
    evento: dict[str, Any] = {"fecha": _ahora(), "que": str(que), "de": str(de), "prueba": str(prueba)}
    if mensaje_id:
        evento["mensaje_id"] = int(mensaje_id)
        mensajes = caso.setdefault("mensajes", [])
        if int(mensaje_id) not in mensajes:
            mensajes.append(int(mensaje_id))
    caso.setdefault("historial", []).append(evento)
    return evento


def _a_entero(valor: Any) -> Optional[int]:
    try:
        return int(str(valor))
    except (TypeError, ValueError):
        return None


def por_mensaje(casos: list[dict[str, Any]], message_id: Any) -> Optional[dict[str, Any]]:
    """Encuentra el caso cuyo mensaje raíz, avance o respuesta es `message_id` (el hilo del caso)."""
    buscado = _a_entero(message_id)
    if buscado is None:
        return None
    for caso in casos:
        ids = {caso.get("mensaje_raiz")}
        ids.update(caso.get("mensajes") or [])
        for evento in caso.get("historial") or []:
            if isinstance(evento, dict):
                ids.add(evento.get("mensaje_id"))
        if buscado in {_a_entero(i) for i in ids} - {None}:
            return caso
    return None


def aplicar(caso: dict[str, Any], accion: str, texto: str = "", de: str = "Maggasukha",
            mensaje_id: Optional[int] = None) -> dict[str, Any]:
    """Aplica una decisión al caso, la anota en su historial y devuelve el caso actualizado."""
    accion = _normalizar(accion)
    texto = str(texto or "").strip()
    if accion in ("si", "sí", "ok", "dale", "adelante", "aprobar", "aprobado"):
        caso["estado"] = "trabajo"
        registrar_evento(caso, "Aprobó" + (": " + texto if texto else ""), de, mensaje_id=mensaje_id)
    elif accion in ("no", "pausa", "pausar", "despues", "después"):
        caso["estado"] = "pausa"
        registrar_evento(caso, "Lo dejó en pausa" + (": " + texto if texto else ""), de, mensaje_id=mensaje_id)
    elif accion in ("cambios", "cambio"):
        caso["estado"] = "decides"
        caso["cambios"] = texto
        registrar_evento(caso, "Pidió cambios: " + texto, de, mensaje_id=mensaje_id)
    elif accion == "tema":
        caso.setdefault("temas", []).append(texto)
        registrar_evento(caso, "Tema: " + texto, de, mensaje_id=mensaje_id)
    elif accion in ("a", "b"):
        caso["decision"] = accion.upper()
        caso["estado"] = "trabajo"
        registrar_evento(caso, "Eligió la opción " + accion.upper(), de, mensaje_id=mensaje_id)
    elif accion == "respuesta":
        caso["ultima_respuesta"] = texto
        caso["estado"] = "trabajo" if caso.get("estado") == "decides" else caso.get("estado")
        caso.pop("pregunta_abierta", None)
        registrar_evento(caso, "Respondió: " + texto, de, mensaje_id=mensaje_id)
    else:
        registrar_evento(caso, "Vio la tarjeta", de, mensaje_id=mensaje_id)
    caso["actualizado"] = _ahora()
    return caso


def tarjeta_caso(caso: dict[str, Any]) -> Any:
    """Construye la tarjeta del caso con el mensajero único del canal."""
    from canal_mensajes import caso_nuevo
    numero = _numero(caso)
    nombre = caso.get("nombre") or "Caso %d" % numero
    que_es = caso.get("que_es") or caso.get("tipo") or nombre
    siguiente = caso.get("falta") or caso.get("siguiente") or "Nada de tu parte por ahora."
    return caso_nuevo(numero, nombre, que_es, fase_nombre(caso), siguiente)


SI = {"si", "sí", "ok", "okay", "vale", "dale", "adelante", "hazlo", "claro", "perfecto", "yes", "va", "listo"}
NO = {"no", "nop", "cancela", "cancelar", "olvidalo", "dejalo", "despues", "después", "pausa"}


def tg(metodo: str, datos: Optional[dict[str, Any]] = None, timeout: int = 70) -> Any:
    """Puerta al mensajero único (patchable en las pruebas)."""
    from canal_mensajes import tg as _tg
    return _tg(metodo, datos, timeout)


def editar(message_id: Any, tarjeta: Any) -> Any:
    from canal_mensajes import editar as _editar
    return _editar(int(message_id), tarjeta)


def _responder_callback(callback_id: Any, texto: str = "") -> Any:
    return tg("answerCallbackQuery", {"callback_query_id": callback_id, "text": texto[:200]})


def _editar_tarjeta(message_id: Any, tarjeta: Any) -> Any:
    return editar(message_id, tarjeta)


def _pedir_cambios(caso: dict[str, Any], cb: dict[str, Any]) -> None:
    chat = ((cb.get("message") or {}).get("chat") or {}).get("id")
    raiz = caso.get("mensaje_raiz") or (cb.get("message") or {}).get("message_id")
    tg("sendMessage", {
        "chat_id": chat, "text": "✏️ Dime los cambios del #%d en este hilo." % _numero(caso),
        "reply_to_message_id": raiz, "reply_markup": json.dumps({"force_reply": True, "selective": True}),
    })


def _decir_por_defecto(texto: str) -> None:
    from canal_mensajes import respuesta, enviar
    tarjeta = respuesta("", texto)
    tarjeta.destino = "diseno"
    enviar(tarjeta)


def ficha_caso(caso: dict[str, Any]) -> str:
    """PURA. Lo que enseña «Ver»: qué es, por dónde va, qué falta y lo último que pasó."""
    lineas = ["**#%d · %s**" % (_numero(caso), caso.get("nombre") or "Sin nombre"), str(caso.get("que_es") or caso.get("tipo") or ""),
              "**Fase:** " + fase_nombre(caso), "**Falta:** " + str(caso.get("falta") or caso.get("siguiente") or "nada de tu parte por ahora")]
    ultimos = [h for h in caso.get("historial") or [] if h.get("que") and h["que"] != "Vio la tarjeta"][-4:]
    if ultimos:
        lineas += ["", "**Lo último:**"] + ["- %s%s" % (str(h.get("t") or h.get("fecha") or "")[:10] + " " if h.get("t") or h.get("fecha") else "", h["que"])
                                            for h in ultimos]
    return "\n".join(l for i, l in enumerate(lineas) if l or i > 3)


def texto_ideas(ruta: Optional[str] = None, n: int = 8) -> str:
    """PURA salvo la lectura. Las ideas guardadas, para el botón «Ver ideas»."""
    ideas = [i for i in leer_banco(ruta) if i.get("nombre") or i.get("titulo") or i.get("idea") or i.get("texto")]
    if not ideas:
        return "Todavía no hay ideas guardadas. Escríbeme una y la apunto."
    lineas = ["**Ideas guardadas** (%d, las últimas %d)" % (len(ideas), min(n, len(ideas)))]
    for i in ideas[-n:][::-1]:
        nombre = str(i.get("nombre") or i.get("titulo") or i.get("idea") or i.get("texto"))
        que = str(i.get("que_es") or i.get("descripcion") or "")
        lineas.append("- " + nombre[:160] + (": " + que[:200] if que and que != nombre else ""))
    return "\n".join(lineas + ["", "Dime cuál quieres desarrollar y abro su caso."])


def atender_callback(update: dict[str, Any], *, ruta: Optional[str] = None,
                     responder_fn: Optional[Callable[[Any, str], Any]] = None,
                     editar_fn: Optional[Callable[[Any, Any], Any]] = None,
                     pedir_fn: Optional[Callable[[dict[str, Any], dict[str, Any]], Any]] = None,
                     decir: Optional[Callable[[str], Any]] = None) -> bool:
    """Atiende `callback_query` `caso:{n}:{accion}`: responde, anota historial y edita la tarjeta."""
    cb = update.get("callback_query") or {}
    m = _CALLBACK.match(str(cb.get("data") or ""))
    if not m:
        return False
    numero, accion = int(m.group(1)), m.group(2)
    casos = cargar(ruta)
    caso = buscar(numero, casos)
    responder = responder_fn or _responder_callback
    if caso is None:
        responder(cb.get("id"), "Ese caso ya no existe.")
        return True
    if accion == "cambios":
        caso["pregunta_abierta"] = "cambios"
        (pedir_fn or _pedir_cambios)(caso, cb)
    aplicar(caso, accion)
    guardar(casos, ruta)
    responder(cb.get("id"), "Te lo enseño." if accion == "ver" else "Anotado en el #%d." % numero)
    if accion == "ver":
        (decir or _decir_por_defecto)(ficha_caso(caso))
        return True
    msg_id = (cb.get("message") or {}).get("message_id")
    if msg_id:
        (editar_fn or _editar_tarjeta)(msg_id, tarjeta_caso(caso))
    return True


def _accion_de_texto(resto: str) -> tuple[str, str]:
    bajo = _normalizar(resto)
    if not bajo:
        return "ver", ""
    if bajo.startswith(("cambios", "cambio")):
        if ":" in resto:
            return "cambios", resto.split(":", 1)[1].strip()
        return "cambios", re.sub(r"(?i)^cambios?\s*", "", resto).strip()
    if bajo.startswith("tema"):
        if ":" in resto:
            return "tema", resto.split(":", 1)[1].strip()
        return "tema", re.sub(r"(?i)^tema\s*", "", resto).strip()
    if bajo in SI:
        return "si", resto.strip()
    if bajo in NO:
        return "pausa", resto.strip()
    if re.match(r"^(aprobar\s+)?a\b", bajo):
        return "a", resto
    if re.match(r"^(aprobar\s+)?b\b", bajo):
        return "b", resto
    if bajo == "ver":
        return "ver", ""
    return "respuesta", resto.strip()


def atender_texto_caso(texto: str, *, ruta: Optional[str] = None,
                       decir: Optional[Callable[[str], Any]] = None,
                       enviar_fn: Optional[Callable[[Any], Any]] = None,
                       mensaje_id: Optional[int] = None) -> bool:
    """Atiende «#2 sí», «#4 cambios: …», «#6 tema: …», «#9 pausa» y «#n» (ver)."""
    m = _CASO_TEXTO.match(str(texto or ""))
    if not m:
        return False
    numero = int(m.group(1))
    accion, valor = _accion_de_texto(m.group(2))
    casos = cargar(ruta)
    caso = buscar(numero, casos)
    if caso is None:
        (decir or _decir_por_defecto)("Maggasukha, el caso #%d no existe." % numero)
        return True
    if accion == "ver":
        tarjeta = tarjeta_caso(caso)
        if enviar_fn:
            enviar_fn(tarjeta)
        else:
            from canal_mensajes import enviar
            enviar(tarjeta)
        return True
    aplicar(caso, accion, valor, mensaje_id=mensaje_id)
    guardar(casos, ruta)
    (decir or _decir_por_defecto)("✅ Caso #%d: %s" % (numero, caso["historial"][-1]["que"]))
    return True


def atender_hilo(update: dict[str, Any], *, ruta: Optional[str] = None,
                 decir: Optional[Callable[[str], Any]] = None) -> bool:
    """Cualquier respuesta dentro del hilo de un caso se aplica a ese caso."""
    m = update.get("message") or {}
    reply = m.get("reply_to_message") or {}
    casos = cargar(ruta)
    caso = por_mensaje(casos, reply.get("message_id"))
    if caso is None:
        return False
    texto = str(m.get("text") or m.get("caption") or "").strip()
    bajo = _normalizar(texto)
    if bajo in SI:
        accion = "si"
    elif bajo in NO:
        accion = "pausa"
    elif caso.get("pregunta_abierta") == "cambios":
        accion = "cambios"
    else:
        accion = "respuesta"
    aplicar(caso, accion, texto, mensaje_id=m.get("message_id"))
    guardar(casos, ruta)
    (decir or _decir_por_defecto)("✅ Caso #%d: %s" % (_numero(caso), caso["historial"][-1]["que"]))
    return True


def _clave_idea(texto: str) -> str:
    return re.sub(r"\s+", " ", _normalizar(texto))


def leer_banco(ruta: Optional[str] = None) -> list[dict[str, Any]]:
    datos = _leer(ruta or BANCO_IDEAS, {"ideas": []})
    if isinstance(datos, dict):
        datos = datos.get("ideas") or []
    return [i for i in datos if isinstance(i, dict)] if isinstance(datos, list) else []


def guardar_banco(ideas: list[dict[str, Any]], ruta: Optional[str] = None) -> None:
    _escribir(ruta or BANCO_IDEAS, {"ideas": ideas, "actualizado": _ahora()})


def agregar_idea(texto: str, origen: str = "", ruta: Optional[str] = None,
                 extra: Optional[dict[str, Any]] = None) -> Optional[dict[str, Any]]:
    """Añade una idea al banco si no está ya (deduplicada por título normalizado)."""
    limpio = re.sub(r"\s+", " ", str(texto or "")).strip()
    if len(limpio) < 4:
        return None
    ideas = leer_banco(ruta)
    clave = _clave_idea(limpio)
    if any(_clave_idea(i.get("texto") or i.get("titulo") or "") == clave for i in ideas):
        return None
    idea: dict[str, Any] = {
        "id": "idea-%s" % uuid.uuid4().hex[:8], "texto": limpio, "origen": str(origen or ""),
        "estado": "idea", "t": _ahora(),
    }
    idea.update(extra or {})
    ideas.append(idea)
    guardar_banco(ideas, ruta)
    return idea


def _encolar_orden(orden: str, ruta: Optional[str] = None) -> None:
    datos = _leer(ruta or ORDENES_MAC, [])
    datos = datos if isinstance(datos, list) else []
    if any(isinstance(x, dict) and x.get("orden") == orden for x in datos):
        return
    datos.append({"orden": orden, "t": _ahora(), "estado": "nueva"})
    _escribir(ruta or ORDENES_MAC, datos[-50:])


_CLAVES_IDEA = ("titulo", "title", "idea", "nombre", "texto", "propuesta", "concepto")


def _extraer_ideas(obj: Any, salida: list[str]) -> None:
    if isinstance(obj, dict):
        for clave in _CLAVES_IDEA:
            valor = obj.get(clave)
            if isinstance(valor, str) and len(valor.strip()) >= 4:
                salida.append(valor.strip())
                break
        for valor in obj.values():
            if isinstance(valor, (dict, list)):
                _extraer_ideas(valor, salida)
    elif isinstance(obj, list):
        for valor in obj:
            _extraer_ideas(valor, salida)


def sembrar_banco(origen: Optional[str] = None, destino: Optional[str] = None,
                  ordenes: Optional[str] = None) -> dict[str, Any]:
    """Siembra el banco desde el inventario del 30-11; si no está, deja la importación como orden."""
    origen = origen or INVENTARIO
    destino = destino or BANCO_IDEAS
    if leer_banco(destino):
        return {"ideas": len(leer_banco(destino)), "estado": "ya_sembrado"}
    textos: list[str] = []
    if os.path.isdir(origen):
        for nombre in sorted(os.listdir(origen)):
            if not nombre.lower().endswith(".json"):
                continue
            datos = _leer(os.path.join(origen, nombre), None)
            if datos is not None:
                _extraer_ideas(datos, textos)
    if not textos:
        _escribir(destino, {"ideas": [], "importacion_pendiente": True, "actualizado": _ahora()})
        _encolar_orden(
            "Copiar el inventario de ideas del 30-11 desde ~/.starseed/produccion/inventario/ "
            "a ~/.starseed/peticiones/banco_ideas.json", ordenes)
        return {"ideas": 0, "estado": "importacion_ordenada"}
    agregadas = 0
    for texto in textos:
        if agregar_idea(texto, origen="inventario 30-11", ruta=destino):
            agregadas += 1
    return {"ideas": agregadas, "estado": "sembrado"}


# Alias cortos para quien lea el registro desde otros módulos.
leer_expedientes = cargar
guardar_expedientes = guardar
leer_casos = cargar
registrar_decision = aplicar
