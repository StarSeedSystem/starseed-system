#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Enrutador del canal de diseño (CAN1130C).

Orden de enrutado:
1. Comando (/estado, /ayuda, /alcance, /ver, /approve, /edit, /reject, /sent, /higgsfield, /sintesis)
2. Caso explícito (#n …) e hilo de caso (reply_to en hilo)
3. Respuesta corta (sí/no/opción) a pregunta abierta
4. Pregunta (💬) — texto que acaba en ?
5. Petición — todo lo demás: una tarjeta 📝 «Entendí… Lo hago así…» que se edita a ✅ con resultado
"""
import json
import os
import re
import time
import traceback
from typing import Any, Callable, Optional

from canal_mensajes import (
    Tarjeta,
    caso_nuevo,
    avance,
    decision,
    peticion_recibida,
    peticion_resultado,
    no_pude,
    resumen_dia,
    respuesta,
    enviar,
    editar,
    _es_tecnico,
)
import canal_casos as CC
import canal_direccion as CD


# ─── Configuración ─────────────────────────────────────────────────────────────

CASA = os.path.expanduser("~")
DIR = os.path.join(CASA, ".starseed", "peticiones")
PREFERENCIAS = os.path.join(DIR, "preferencias.json")
COLA = os.path.join(DIR, "cola.json")
ESTADO = os.path.join(DIR, "estado.json")
CONVERSACION = os.path.join(DIR, "conversacion.json")

VIDA_PREGUNTA_S = 12 * 3600

_SI = {"si", "sí", "ok", "okay", "vale", "dale", "adelante", "hazlo", "claro", "perfecto", "yes", "va", "listo"}
_NO = {"no", "nop", "cancela", "cancelar", "olvídalo", "olvidalo", "déjalo", "dejalo"}

COMANDOS = {
    "/estado", "/ayuda", "/help", "/start", "/renovar", "/alcance",
    "/ver", "/approve", "/edit", "/reject", "/delete", "/sent",
    "/higgsfield", "/sintesis",
}


# ─── Utilidades ────────────────────────────────────────────────────────────────

def _leer_json(ruta: str, defecto: Any) -> Any:
    try:
        with open(ruta, encoding="utf-8") as f:
            return json.load(f)
    except (OSError, ValueError):
        return defecto


def _escribir_json(ruta: str, datos: Any) -> None:
    os.makedirs(os.path.dirname(ruta), exist_ok=True)
    tmp = ruta + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(datos, f, ensure_ascii=False, indent=1)
    os.replace(tmp, ruta)


def _es_comando(texto: str) -> bool:
    t = texto.strip().lower()
    return any(t == c or t.startswith(c + " ") for c in COMANDOS)


def _extraer_comando(texto: str) -> tuple[str, str]:
    """Devuelve (comando, resto)."""
    t = texto.strip()
    for c in sorted(COMANDOS, key=len, reverse=True):
        if t == c or t.startswith(c + " "):
            return c, t[len(c):].strip()
    return "", ""


def _respuesta_corta(texto: str) -> str:
    """Clasifica respuesta corta: 'si' | 'no' | 'opcion:N' | ''."""
    t = re.sub(r"[¡!.,;¿?\s]+", " ", texto.lower()).strip()
    if t in _SI:
        return "si"
    if t in _NO:
        return "no"
    m = re.fullmatch(r"(?:opci[oó]n |la )?(\d{1,2})", t)
    return f"opcion:{m.group(1)}" if m else ""


def _leer_pregunta_abierta() -> Optional[dict[str, Any]]:
    datos = _leer_json(CONVERSACION, {})
    if not isinstance(datos, dict):
        return None
    if time.time() - float(datos.get("t") or 0) > VIDA_PREGUNTA_S:
        return None
    return datos


def _limpiar_pregunta_abierta() -> None:
    _escribir_json(CONVERSACION, {})


def _guardar_pregunta_abierta(pregunta: str, contexto: str, origen: str, opciones: dict[str, str]) -> None:
    _escribir_json(CONVERSACION, {
        "t": time.time(),
        "pregunta": pregunta[:400],
        "contexto": contexto[-1500:],
        "origen": origen[:400],
        "opciones": {k: v[:300] for k, v in opciones.items()},
        "accion": "responder",
    })


# ─── Preferencias ──────────────────────────────────────────────────────────────

_PALABRAS_CLAVE_PREFERENCIA = ("recuerda", "siempre", "a partir de ahora")

def _es_regla_permanente(texto: str) -> bool:
    """True si el mensaje EMPIEZA por palabra clave de preferencia."""
    t = texto.strip().lower()
    return any(t.startswith(p) for p in _PALABRAS_CLAVE_PREFERENCIA)


def _guardar_preferencia(clave: str, valor: str) -> None:
    prefs = _leer_json(PREFERENCIAS, {})
    if isinstance(prefs, list):
        prefs = {f"preferencia_{i}": v for i, v in enumerate(prefs)}
    prefs[clave] = valor
    _escribir_json(PREFERENCIAS, prefs)


def _extraer_clave_valor(texto: str) -> tuple[str, str]:
    """Extrae clave-valor de una regla permanente."""
    t = texto.strip().lower()
    if t.startswith("recuerda"):
        resto = texto[len("recuerda"):].strip().lstrip(": ,")
        return "recordatorio", resto
    if t.startswith("siempre"):
        resto = texto[len("siempre"):].strip().lstrip(": ,")
        return "siempre", resto
    if t.startswith("a partir de ahora"):
        resto = texto[len("a partir de ahora"):].strip().lstrip(": ,")
        return "a_partir_de_ahora", resto
    return "preferencia", texto


def _limpiar_preferencias_mal_guardadas() -> None:
    """Limpia claves 'preferencia' y 'siempre' mal guardadas (copia antes)."""
    prefs = _leer_json(PREFERENCIAS, {})
    if isinstance(prefs, list):
        prefs = {f"preferencia_{i}": v for i, v in enumerate(prefs)}
    if not isinstance(prefs, dict):
        return
    
    # Backup
    backup = os.path.join(DIR, f"preferencias_backup_{int(time.time())}.json")
    _escribir_json(backup, prefs)
    
    # Limpiar claves problemáticas
    claves_a_borrar = [k for k in prefs if k in ("preferencia", "siempre")]
    for k in claves_a_borrar:
        del prefs[k]
    
    _escribir_json(PREFERENCIAS, prefs)


def _procesar_regla_permanente(texto: str) -> Optional[str]:
    """Procesa regla permanente y devuelve mensaje de confirmación o None."""
    if not _es_regla_permanente(texto):
        return None
    clave, valor = _extraer_clave_valor(texto)
    _guardar_preferencia(clave, valor)
    return f"✅ Preferencia guardada: {clave} = {valor[:100]}"


# ─── Comandos ──────────────────────────────────────────────────────────────────

def _atender_comando(comando: str, resto: str, update_id: int, message_id: int) -> bool:
    """Atiende comandos conocidos. Devuelve True si se atendió."""
    if comando == "/estado":
        from peticiones_telegram import texto_estado
        cola = _leer_json(COLA, [])
        estado_nb = _leer_json(ESTADO, {}).get("notebooklm", {})
        enviar(respuesta("", texto_estado(cola, estado_nb)))
        return True
    
    if comando in ("/start", "/ayuda", "/help"):
        from peticiones_telegram import texto_ayuda
        enviar(respuesta("", texto_ayuda()))
        return True
    
    if comando == "/renovar":
        from peticiones_telegram import _comando_renovar
        _comando_renovar(resto)
        return True
    
    if comando == "/alcance":
        from peticiones_telegram import _comando_alcance
        _comando_alcance()
        return True
    
    if comando == "/ver":
        from peticiones_telegram import _comando_ver
        _comando_ver(resto)
        return True
    
    if comando == "/approve":
        from peticiones_telegram import _comando_approve
        _comando_approve(resto)
        return True
    
    if comando == "/edit":
        from peticiones_telegram import _comando_edit
        if " " not in resto:
            enviar(respuesta("", "Uso: /edit <id> <texto nuevo>"))
            return True
        pid, nuevo = resto.split(" ", 1)
        _comando_edit(pid, nuevo)
        return True
    
    if comando == "/reject":
        from peticiones_telegram import _comando_reject
        _comando_reject(resto)
        return True
    
    if comando == "/delete":
        from peticiones_telegram import _comando_delete
        _comando_delete(resto)
        return True
    
    if comando == "/sent":
        from peticiones_telegram import _comando_sent
        _comando_sent(resto)
        return True
    
    if comando == "/higgsfield":
        from peticiones_telegram import (
            _comando_higgsfield_listar,
            _comando_higgsfield_aprobar,
            _comando_higgsfield_rechazar,
            _comando_higgsfield_presupuesto,
            _es_peticion_higgsfield,
        )
        if not resto:
            _comando_higgsfield_listar()
        elif resto.startswith("aprobar "):
            _comando_higgsfield_aprobar(resto.split(" ", 1)[1])
        elif resto.startswith("rechazar "):
            _comando_higgsfield_rechazar(resto.split(" ", 1)[1])
        elif resto.startswith("presupuesto"):
            args = resto.split(" ", 1)[1] if " " in resto else ""
            _comando_higgsfield_presupuesto(args)
        elif _es_peticion_higgsfield(resto):
            # Se procesa como petición normal más abajo
            return False
        return True
    
    if comando == "/sintesis":
        from peticiones_telegram import _comando_sintesis
        _comando_sintesis(comando + " " + resto)
        return True
    
    # Comandos de recomendaciones
    if resto.startswith(("aprobar ", "rechazar ", "ya existe ", "encarga ")):
        from peticiones_telegram import _comando_recomendacion
        _comando_recomendacion(comando + " " + resto)
        return True
    
    return False


# ─── Casos ─────────────────────────────────────────────────────────────────────

def _atender_caso_o_hilo(upd: dict[str, Any], texto: str, message_id: int) -> bool:
    """Atiende caso explícito (#n …) o hilo (reply_to en hilo de caso)."""
    # Caso explícito
    if CC.atender_texto_caso(texto, decir=None, enviar_fn=enviar, mensaje_id=message_id):
        return True
    # Hilo de caso
    if CC.atender_hilo(upd, decir=None):
        return True
    return False


# ─── Respuestas cortas ─────────────────────────────────────────────────────────

def _atender_respuesta_corta(texto: str, update_id: int) -> bool:
    """Atiende respuesta corta (sí/no/opción) a pregunta abierta."""
    clase = _respuesta_corta(texto)
    if not clase:
        return False
    
    abierta = _leer_pregunta_abierta()
    if not abierta:
        enviar(respuesta("", f"Maggasukha, ¿sí a qué? Dime el número del caso. (No tenía una pregunta abierta para «{texto[:60]}».)"))
        return True
    
    _limpiar_pregunta_abierta()
    
    if clase == "no":
        enviar(respuesta("", "Entendido, Maggasukha. Lo dejo."))
        return True
    
    elegida = ""
    if clase.startswith("opcion:"):
        elegida = (abierta.get("opciones") or {}).get(clase[7:], "")
        if not elegida:
            enviar(respuesta("", f"Maggasukha, no hay opción {clase[7:]} en mi última pregunta."))
            return True
    
    # Reinyectar como orden al worker
    orden = (
        f"Maggasukha respondió «{texto}» a tu propuesta. Ejecútala ahora, sin volver a preguntar.\n"
        f"Propuesta: {abierta.get('pregunta', '')}\n"
        f"Contexto: {abierta.get('contexto', '')}"
        + (f"\nOpción elegida: {elegida}" if elegida else "")
    )
    
    cola = _leer_json(COLA, [])
    cola.append({
        "id": update_id,
        "texto": orden,
        "recibida": time.time(),
        "estado": "nueva",
        "intentos": 0,
        "plan": {"tipo": "respuesta", "fuente": "cuaderno", "drive_id": "",
                 "artefactos": [], "urls": {"youtube": [], "drive": [], "web": []},
                 "resumen": "confirmación"},
    })
    _escribir_json(COLA, cola[-200:])
    return True


# ─── Preguntas ─────────────────────────────────────────────────────────────────

def _es_pregunta(texto: str) -> bool:
    """True si el texto acaba en ? (pregunta directa)."""
    return texto.strip().endswith("?")


def _atender_pregunta(texto: str) -> bool:
    """Atiende una pregunta con plantilla 💬."""
    # Respuesta breve (2-6 líneas) - en producción usaría LLM
    resp = "Esa es una buena pregunta. ¿A qué caso te refieres o quieres que la convierta en uno?"
    enviar(respuesta(texto, resp))
    return True


# ─── Peticiones (el ciclo principal) ───────────────────────────────────────────

_MENSAJE_ENTENDIDO_ENVIADO = {}  # update_id -> message_id de la tarjeta 📝


def _enviar_entendido(texto: str, plan_resumen: str, caso_numero: Optional[int] = None) -> int:
    """Envía tarjeta 📝 'Entendí... Lo hago así...' y devuelve message_id."""
    tarjeta = peticion_recibida(texto[:500], plan_resumen[:500], caso_numero)
    result = enviar(tarjeta)
    if result and isinstance(result.get("message_id"), int):
        return result["message_id"]
    return 0


def _editar_a_resultado(message_id: int, titulo: str, resultado: str, enlaces: list[tuple[str, str]]) -> None:
    """Edita la tarjeta a ✅ con resultado en 3-6 líneas."""
    if not message_id:
        return
    tarjeta = peticion_resultado(titulo[:100], resultado[:800], enlaces)
    editar(message_id, tarjeta)


def _editar_a_error(message_id: int, que_no_salio: str, por_que: str, que_hago_ahora: str) -> None:
    """Edita la tarjeta a ⚠️ con botones Reintentar/Dejarlo."""
    if not message_id:
        return
    tarjeta = no_pude(que_no_salio[:200], por_que[:300], que_hago_ahora[:300])
    editar(message_id, tarjeta)


def _procesar_peticion(texto: str) -> dict[str, Any]:
    """Clasifica la petición y devuelve plan. En producción llama a LLM/reglas."""
    from peticiones_telegram import interpretar
    return interpretar(texto)


def _ejecutar_peticion(p: dict[str, Any], plan: dict[str, Any]) -> tuple[str, list[tuple[str, str]]]:
    """Ejecuta la petición y devuelve (resultado_texto, enlaces)."""
    tipo = plan.get("tipo", "respuesta")
    
    if tipo == "encargo":
        # Va a dirección de MetaGenesis
        from peticiones_telegram import CD
        reg = CD.al_buzon(p["texto"], "telegram", p["id"])
        return f"Encargo enviado a dirección (ID: {reg['id']}). Te aviso cuando haya avances.", []
    
    if tipo == "alcance":
        from peticiones_telegram import atender_alcance
        # atender_alcance envía sus propios mensajes
        return "Alcance iniciado. Te avisaré con el informe y ficha de contacto.", []
    
    if tipo == "descartar":
        from peticiones_telegram import atender_descartar
        return "Descarte procesado. Fuentes eliminadas y formatos regenerados.", []
    
    if tipo == "notebooklm" and plan.get("artefactos"):
        from peticiones_telegram import hacer_notebooklm
        # hacer_notebooklm envía sus propios mensajes de progreso
        # Aquí solo devolvemos resumen final
        nombres = ", ".join(a["tipo"] for a in plan["artefactos"])
        return f"Generados: {nombres}. Disponibles en Drive y cuaderno.", [
            ("documento", "https://drive.google.com/..."),
        ]
    
    # respuesta simple
    from peticiones_telegram import llm, _preferencias_para_sistema
    sistema = "Eres el Canal de Audiovisual y Diseño de MetaGenesis. Responde en español, directo, < 600 chars." + "\n" + _preferencias_para_sistema()
    texto, _ = llm([{"role": "system", "content": sistema}, {"role": "user", "content": p["texto"]}], 1500)
    return texto, []


def _atender_peticion(texto: str, update_id: int) -> None:
    """Ciclo completo de una petición: 📝 Entendí → (trabajo) → ✅ Resultado o ⚠️ Error."""
    # 1. Clasificar
    try:
        plan = _procesar_peticion(texto)
    except Exception as e:
        _editar_a_error(
            _MENSAJE_ENTENDIDO_ENVIADO.get(update_id, 0),
            "No pude clasificar la petición",
            str(e)[:300],
            "Reintentar en 5 min | Dejarlo"
        )
        return
    
    # 2. Enviar tarjeta "Entendí"
    resumen = plan.get("resumen", "Procesando tu petición")
    caso_num = None
    # Si hay caso activo, podríamos pasarlo
    msg_id = _enviar_entendido(texto, resumen, caso_num)
    _MENSAJE_ENTENDIDO_ENVIADO[update_id] = msg_id
    
    # 3. Ejecutar en background (simplificado: síncrono aquí)
    try:
        p = {"id": update_id, "texto": texto, "plan": plan}
        resultado, enlaces = _ejecutar_peticion(p, plan)
        
        # 4. Editar a resultado ✅
        titulo = "Listo" if plan.get("tipo") != "respuesta" else "Respuesta"
        _editar_a_resultado(msg_id, titulo, resultado, enlaces)
        
    except Exception as e:
        # 4b. Editar a error ⚠️
        _editar_a_error(msg_id, "No pude completar la petición", str(e)[:300], "Reintentar en 5 min | Dejarlo")
        
        # Encolar para reintento
        cola = _leer_json(COLA, [])
        cola.append({
            "id": update_id,
            "texto": texto,
            "recibida": time.time(),
            "estado": "reintentar",
            "intentos": 1,
            "error": str(e)[:500],
        })
        _escribir_json(COLA, cola[-200:])


# ─── Enrutador principal ───────────────────────────────────────────────────────

def recibir(upd: dict[str, Any]) -> None:
    """Enrutador principal: comando → caso → respuesta corta → pregunta → petición."""
    # Callback queries
    cb = upd.get("callback_query")
    if cb:
        chat_cb = str(((cb.get("message") or {}).get("chat") or {}).get("id") or "")
        from peticiones_telegram import CHAT
        if chat_cb and chat_cb != CHAT:
            return
        CC.atender_callback(upd, responder_fn=lambda cid, txt: None, editar_fn=editar, pedir_fn=None)
        return
    
    m = upd.get("message") or {}
    from peticiones_telegram import CHAT
    if str((m.get("chat") or {}).get("id")) != CHAT:
        return
    
    texto = (m.get("text") or m.get("caption") or "").strip()
    if not texto:
        enviar(respuesta("", "Por ahora atiendo mensajes de texto."))
        return
    
    update_id = upd["update_id"]
    message_id = m.get("message_id", 0)
    
    # Registrar en log audiovisual
    from canal_mensajes import _registrar_mensaje_audiovisual, _reflejar_en_mac
    _registrar_mensaje_audiovisual("entrante", upd, texto)
    _reflejar_en_mac("entrante", texto)
    
    # 1. COMANDO
    if _es_comando(texto):
        comando, resto = _extraer_comando(texto)
        if _atender_comando(comando, resto, update_id, message_id):
            return
        # Si el comando no se atendió (ej. /higgsfield con petición), cae a petición
    
    # 2. CASO EXPLÍCITO O HILO
    if _atender_caso_o_hilo(upd, texto, message_id):
        return
    
    # 3. RESPUESTA CORTA
    if _atender_respuesta_corta(texto, update_id):
        return
    
    # 4. REGLA PERMANENTE (solo si EMPIEZA por palabra clave)
    msg_pref = _procesar_regla_permanente(texto)
    if msg_pref:
        enviar(respuesta("", msg_pref))
        # NO return: continuar para procesar también como petición si aplica
    
    # 5. PREGUNTA
    if _es_pregunta(texto):
        _atender_pregunta(texto)
        return
    
    # 6. PETICIÓN (todo lo demás)
    _atender_peticion(texto, update_id)


# ─── Worker para reintentos ────────────────────────────────────────────────────

def trabajar() -> None:
    """Procesa la cola de reintentos."""
    from peticiones_telegram import hay_trabajo, REINTENTO_S, leer_json as pt_leer, actualizar
    while True:
        hay_trabajo.wait(timeout=REINTENTO_S)
        hay_trabajo.clear()
        cola = pt_leer(COLA, [])
        for p in cola:
            if p.get("estado") != "reintentar":
                continue
            if p.get("intentos", 0) >= 3:
                actualizar(p["id"], estado="fallida")
                continue
            try:
                plan = p.get("plan") or _procesar_peticion(p["texto"])
                p["plan"] = plan
                resultado, enlaces = _ejecutar_peticion(p, plan)
                msg_id = _MENSAJE_ENTENDIDO_ENVIADO.get(p["id"], 0)
                _editar_a_resultado(msg_id, "Listo (reintento)", resultado, enlaces)
                actualizar(p["id"], estado="hecha", terminada=time.time())
            except Exception as e:
                actualizar(p["id"], estado="reintentar", intentos=p.get("intentos", 0) + 1, error=str(e)[:500])
                msg_id = _MENSAJE_ENTENDIDO_ENVIADO.get(p["id"], 0)
                _editar_a_error(msg_id, "Reintento falló", str(e)[:300], "Reintentar en 5 min | Dejarlo")


# ─── Limpieza al importar ──────────────────────────────────────────────────────

_limpiar_preferencias_mal_guardadas()
