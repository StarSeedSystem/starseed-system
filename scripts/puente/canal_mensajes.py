#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Mensajero único del canal de diseño: plantillas, HTML, límites, voz, sin duplicados y ritmo."""
import contextlib
import fcntl
import hashlib
import html
import json
import os
import re
import time
import uuid
import urllib.error
import urllib.parse
import urllib.request
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, Optional

from canal_estilo import CORRIENTES, hay_corriente_tecnica

CASA = os.path.expanduser("~")
DIR = os.path.join(CASA, ".starseed", "peticiones")
CANAL_DIR = os.path.join(DIR, "canal")
MENSAJES_ENVIADOS = os.path.join(CANAL_DIR, "mensajes_enviados.json")
TECNICOS_LOG = os.path.join(DIR, "tecnicos.log")
AUDIOVISUAL_LOG_MAX = 600


def leer_env(ruta: str = os.path.join(CASA, ".starseed", "env")) -> dict[str, str]:
    datos = {}
    try:
        with open(ruta) as f:
            for linea in f:
                linea = linea.strip()
                if not linea or linea.startswith("#") or "=" not in linea:
                    continue
                k, v = linea.split("=", 1)
                datos[k.replace("export ", "").strip()] = v.strip().strip('"').strip("'")
    except OSError:
        pass
    return datos


ENV = leer_env()
TOKEN = ENV.get("TELEGRAM_SINTESIS_BOT_TOKEN", "")
CHAT = str(ENV.get("TELEGRAM_SINTESIS_CHAT_ID", ""))


def _respuesta_http(abrir):
    try:
        with abrir() as r:
            return json.load(r)
    except urllib.error.HTTPError as e:
        try:
            return json.load(e)
        except Exception:
            return {"ok": False, "description": "HTTP %s" % e.code}
    except Exception as e:
        return {"ok": False, "description": type(e).__name__}


def tg(metodo: str, datos: dict[str, Any] | None = None, timeout: int = 70) -> dict[str, Any]:
    url = "https://api.telegram.org/bot%s/%s" % (TOKEN, metodo)
    cuerpo = urllib.parse.urlencode(datos or {}).encode()
    return _respuesta_http(lambda: urllib.request.urlopen(url, cuerpo, timeout=timeout))


def _audiovisual_log_path() -> str:
    return os.path.join(DIR, "audiovisual-sync.jsonl")


def _registrar_mensaje_audiovisual(direccion: str, msg: dict[str, Any], texto: str) -> None:
    os.makedirs(DIR, exist_ok=True)
    registro = {
        "id": f"a1-{direccion}-{int(time.time() * 1000)}-{uuid.uuid4().hex[:6]}",
        "t": round(time.time(), 3),
        "direccion": direccion,
        "de": "alex" if direccion == "entrante" else "bot",
        "texto": str(texto or "").strip(),
    }
    log_path = _audiovisual_log_path()
    with open(log_path, "a", encoding="utf-8") as f:
        f.write(json.dumps(registro, ensure_ascii=False) + "\n")
    try:
        with open(log_path, "r", encoding="utf-8") as f:
            lineas = f.readlines()
        if len(lineas) > AUDIOVISUAL_LOG_MAX:
            with open(log_path, "w", encoding="utf-8") as f:
                f.writelines(lineas[-AUDIOVISUAL_LOG_MAX:])
    except OSError:
        pass


def _reflejar_en_mac(direccion: str, texto: str) -> None:
    try:
        import puerta_datos_cliente as P
        P.Puerta.desde_entorno(rol="enjambre").publicar_evento(
            "audiovisual-a1", "audiovisual_mensaje", texto[:1500], datos={"direccion": direccion})
    except Exception:  # noqa: BLE001
        pass

LIMITE_TEXTO = 600
LIMITE_PIE = 1024
MAX_NO_SOLICITADOS_DIA = 8
DEDUP_HORAS = 24

PALABRAS_PROHIBIDAS = {
    "ola",
    "frente",
    "encargo",
    "cola",
    "a1",
    "mac",
    "puerta",
    "commit",
    "sha",
    "orquestador",
    "enjambre",
    "notebooklm",
    "canal 3",
    "canal3",
    "reintento",
    "reintent",
}

FORMATOS_NB = {
    "infographic",
    "audio",
    "video",
    "slide-deck",
    "mind-map",
    "report",
    "quiz",
    "flashcards",
    "data-table",
}


@dataclass
class Tarjeta:
    texto: str
    parse_mode: str = "HTML"
    reply_to_message_id: Optional[int] = None
    inline_keyboard: Optional[list[list[dict[str, str]]]] = None
    disable_web_page_preview: bool = True
    destino: Optional[str] = None  # «tecnico» → Mando, nunca el chat de diseño


@dataclass
class EstadoCanal:
    hash_enviados: dict[str, float] = field(default_factory=dict)
    no_solicitados_hoy: int = 0
    fecha_actual: str = ""


def _leer_estado() -> EstadoCanal:
    try:
        with open(MENSAJES_ENVIADOS, "r", encoding="utf-8") as f:
            datos = json.load(f)
        return EstadoCanal(**datos)
    except (OSError, json.JSONDecodeError):
        return EstadoCanal()


def _guardar_estado(estado: EstadoCanal) -> None:
    os.makedirs(CANAL_DIR, exist_ok=True)
    with open(MENSAJES_ENVIADOS + ".tmp", "w", encoding="utf-8") as f:
        json.dump(estado.__dict__, f, ensure_ascii=False, indent=1)
    os.replace(MENSAJES_ENVIADOS + ".tmp", MENSAJES_ENVIADOS)


@contextlib.contextmanager
def _candado():
    """Un solo envío a la vez entre procesos: mirar la huella, enviar y guardarla es una sola operación."""
    os.makedirs(CANAL_DIR, exist_ok=True)
    with open(MENSAJES_ENVIADOS + ".lock", "w", encoding="utf-8") as f:
        fcntl.flock(f, fcntl.LOCK_EX)  # se suelta al cerrar el archivo, también si el proceso muere
        yield


def _hash_texto(texto: str) -> str:
    return hashlib.sha256(texto.encode("utf-8")).hexdigest()[:12]


def _es_tecnico(texto: str) -> bool:
    """Palabra prohibida como palabra completa (no dentro de otra).

    Sin esto, «ola» casa dentro de «Hola» y todo saludo se desvía al Mando.
    Las corrientes («puerta», «cola», «ola», «frente») solo cuentan con contexto técnico en su frase.
    """
    t = (texto or "").lower()
    palabras = set(re.findall(r"[a-záéíóúñ]+", t))
    return (bool(palabras & (PALABRAS_PROHIBIDAS - CORRIENTES)) or "canal 3" in t or "canal3" in t
            or hay_corriente_tecnica(t))


def chat_mando() -> str:
    """Chat del Mando (canal general): destino de lo técnico (§3.7, §10.5)."""
    return os.environ.get("TELEGRAM_MANDO_CHAT_ID") or ENV.get("TELEGRAM_MANDO_CHAT_ID") or CHAT


def chat_tecnico() -> str:
    """Destino «tecnico»: siempre el Mando (§3.7). El bot técnico propio
    (`TELEGRAM_TECNICO_CHAT_ID`) queda registrado en canon/verificación, pero
    mientras no exista, lo técnico no se inventa otro chat: va al Mando."""
    return chat_mando()


def _es_no_solicitado(tarjeta: Tarjeta) -> bool:
    return tarjeta.reply_to_message_id is None


def _limpiar_antiguos(estado: EstadoCanal) -> None:
    ahora = time.time()
    corte = ahora - DEDUP_HORAS * 3600
    estado.hash_enviados = {h: t for h, t in estado.hash_enviados.items() if t > corte}
    hoy = time.strftime("%Y-%m-%d")
    if estado.fecha_actual != hoy:
        estado.fecha_actual = hoy
        estado.no_solicitados_hoy = 0


def _para_html(texto: str) -> str:
    t = html.escape(texto)
    t = re.sub(r"\*\*(.+?)\*\*", r"<b>\1</b>", t)
    t = re.sub(r"(?m)^\s{0,3}#{1,6}\s+(?!\d)", "", t)
    t = re.sub(r"(?m)^(\s*)[*-]\s+", r"\1• ", t)
    return t


_PIEZA_HTML = re.compile(r"</?([a-zA-Z][\w-]*)[^<>]*>|&(?:#\w+|\w+);|.", re.S)


def _cortar(texto: str, limite: int) -> str:
    """PURA. Recorta a `limite` sin partir etiquetas ni entidades y cierra las etiquetas que queden abiertas."""
    if len(texto) <= limite:
        return texto
    salida, abiertas, sigue = "", [], ""
    for m in _PIEZA_HTML.finditer(texto):
        pieza, nombre, nuevas = m.group(0), m.group(1), list(abiertas)
        if nombre and not pieza.startswith("</"):
            nuevas.append(nombre)
        elif nombre and nuevas and nuevas[-1] == nombre:
            nuevas.pop()
        if len(salida) + len(pieza) + 1 + sum(len(n) + 3 for n in nuevas) > limite:
            sigue = pieza
            break
        salida, abiertas = salida + pieza, nuevas
    if sigue.isalnum() and salida[-1:].isalnum():  # por palabras enteras, salvo que la palabra sea larguísima
        salida = re.sub(r"\s[^\s<>&;]{1,30}$", "", salida)
    return salida.rstrip() + "…" + "".join("</%s>" % n for n in reversed(abiertas))


def caso_nuevo(numero: int, nombre: str, que_es: str, fase: str, siguiente: str) -> Tarjeta:
    texto = (
        f"🎬 <b>#{numero} · {_para_html(nombre)}</b>\n"
        f"{_para_html(que_es)}\n"
        f"<b>Fase:</b> {_para_html(fase)}\n"
        f"<b>Siguiente:</b> {_para_html(siguiente)}"
    )
    keyboard = [[
        {"text": "📄 Ver", "callback_data": f"caso:{numero}:ver"},
        {"text": "✅ Adelante", "callback_data": f"caso:{numero}:si"},
        {"text": "✏️ Cambiar", "callback_data": f"caso:{numero}:cambios"},
        {"text": "⏸ Después", "callback_data": f"caso:{numero}:pausa"},
    ]]
    return Tarjeta(texto=_cortar(texto, LIMITE_TEXTO), inline_keyboard=keyboard)


def avance(numero: int, nombre: str, fase_anterior: str, fase_nueva: str, que_se_hizo: str, te_toca: str) -> Tarjeta:
    texto = (
        f"🔄 <b>#{numero} · {_para_html(nombre)}</b> — {_para_html(fase_anterior)} → <b>{_para_html(fase_nueva)}</b>\n"
        f"{_para_html(que_se_hizo)}\n"
        f"<b>Te toca:</b> {_para_html(te_toca)}"
    )
    keyboard = [[
        {"text": "📄 Ver", "callback_data": f"caso:{numero}:ver"},
        {"text": "✅ Aprobar", "callback_data": f"caso:{numero}:si"},
        {"text": "✏️ Cambios", "callback_data": f"caso:{numero}:cambios"},
    ]]
    return Tarjeta(texto=_cortar(texto, LIMITE_TEXTO), inline_keyboard=keyboard)


def decision(numero: int, nombre: str, pregunta: str, opcion_a: str, opcion_b: str) -> Tarjeta:
    texto = (
        f"❓ <b>#{numero} · {_para_html(nombre)}</b>\n"
        f"{_para_html(pregunta)}\n"
        f"A) {_para_html(opcion_a)}  ·  B) {_para_html(opcion_b)}"
    )
    keyboard = [[
        {"text": "A", "callback_data": f"caso:{numero}:a"},
        {"text": "B", "callback_data": f"caso:{numero}:b"},
        {"text": "✏️ Otra cosa", "callback_data": f"caso:{numero}:cambios"},
    ]]
    return Tarjeta(texto=_cortar(texto, LIMITE_TEXTO), inline_keyboard=keyboard)


def peticion_recibida(entendido: str, plan: str, caso_numero: Optional[int] = None) -> Tarjeta:
    caso = f" · caso #{caso_numero}" if caso_numero else ""
    texto = (
        f"📝 <b>Entendí:</b> {_para_html(entendido)}\n"
        f"<b>Lo hago así:</b> {_para_html(plan)}{caso}"
    )
    return Tarjeta(texto=_cortar(texto, LIMITE_TEXTO))


def peticion_resultado(titulo: str, resultado: str, enlaces: list[tuple[str, str]]) -> Tarjeta:
    lineas = [f"✅ <b>{_para_html(titulo)}</b>", _para_html(resultado)]
    if enlaces:
        botones = []
        for tipo, url in enlaces:
            if tipo == "documento":
                botones.append({"text": "📄 Documento", "url": url})
            elif tipo == "imagen":
                botones.append({"text": "🖼 Imagen", "url": url})
            elif tipo == "audio":
                botones.append({"text": "🎧 Audio", "url": url})
            elif tipo == "video":
                botones.append({"text": "🖼 Imagen", "url": url})
        keyboard = [botones] if botones else None
    else:
        keyboard = None
    return Tarjeta(texto=_cortar("\n".join(lineas), LIMITE_TEXTO), inline_keyboard=keyboard)


def no_pude(que_no_salio: str, por_que: str, que_hago_ahora: str) -> Tarjeta:
    texto = (
        f"⚠️ <b>{_para_html(que_no_salio)}</b>\n"
        f"{_para_html(por_que)} · {_para_html(que_hago_ahora)}"
    )
    keyboard = [[
        {"text": "🔁 Reintentar ya", "callback_data": "reintentar"},
        {"text": "⏸ Dejarlo", "callback_data": "pausar"},
    ]]
    return Tarjeta(texto=_cortar(texto, LIMITE_TEXTO), inline_keyboard=keyboard)


def resumen_dia(fecha: str, avanzo: str, te_toca: str, ideas_nuevas: list[str]) -> Tarjeta:
    ideas = " | ".join(_para_html(i) for i in ideas_nuevas[:3]) if ideas_nuevas else "ninguna"
    texto = (
        f"☀️ <b>Resumen del día · {_para_html(fecha)}</b>\n"
        f"<b>Avanzó:</b> {_para_html(avanzo)}\n"
        f"<b>Te toca decidir:</b> {_para_html(te_toca)}\n"
        f"<b>Ideas nuevas:</b> {ideas}"
    )
    keyboard = [[
        {"text": "📄 Síntesis completa", "callback_data": "sintesis:ver"},
        {"text": "🎧 Audio, vídeo e infografía", "callback_data": "multiformato:ver"},
        {"text": "💡 Ver ideas", "callback_data": "ideas:ver"},
    ]]
    return Tarjeta(texto=_cortar(texto, LIMITE_TEXTO), inline_keyboard=keyboard)


def respuesta(pregunta: str, respuesta_texto: str) -> Tarjeta:
    texto = f"💬 {_para_html(pregunta)}\n{_para_html(respuesta_texto)}"
    return Tarjeta(texto=_cortar(texto, LIMITE_TEXTO))


def enviar(tarjeta: Tarjeta, chat_id: Optional[str] = None) -> Optional[dict[str, Any]]:
    destino = chat_id or CHAT
    if getattr(tarjeta, "destino", None) == "tecnico":
        destino = chat_tecnico()
    elif _es_tecnico(tarjeta.texto):
        destino = chat_mando()

    payload: dict[str, Any] = {
        "chat_id": destino,
        "text": tarjeta.texto,
        "parse_mode": tarjeta.parse_mode,
        "disable_web_page_preview": tarjeta.disable_web_page_preview,
    }
    if tarjeta.reply_to_message_id:
        payload["reply_to_message_id"] = tarjeta.reply_to_message_id
    if tarjeta.inline_keyboard:
        payload["reply_markup"] = json.dumps({"inline_keyboard": tarjeta.inline_keyboard})

    h = _hash_texto(tarjeta.texto)
    with _candado():
        estado = _leer_estado()
        _limpiar_antiguos(estado)
        if h in estado.hash_enviados:
            return None
        if _es_no_solicitado(tarjeta):
            if estado.no_solicitados_hoy >= MAX_NO_SOLICITADOS_DIA:
                _registrar_tecnico(f"Techo de {MAX_NO_SOLICITADOS_DIA} mensajes no solicitados: {tarjeta.texto[:100]}")
                return None
            estado.no_solicitados_hoy += 1
        r = tg("sendMessage", payload)
        # La huella y el contador solo se guardan si Telegram aceptó: un fallo se puede reintentar.
        if r.get("ok"):
            estado.hash_enviados[h] = time.time()
            _guardar_estado(estado)
    if r.get("ok"):
        if getattr(tarjeta, "destino", None) != "tecnico":
            msg_id = r.get("result", {}).get("message_id")
            _registrar_mensaje_audiovisual("saliente", {"texto": tarjeta.texto, "message_id": msg_id}, tarjeta.texto)
            _reflejar_en_mac("saliente", tarjeta.texto)
        return r.get("result")
    return None


def editar(message_id: int, tarjeta: Tarjeta, chat_id: Optional[str] = None) -> Optional[dict[str, Any]]:
    destino = chat_id or CHAT
    payload: dict[str, Any] = {
        "chat_id": destino,
        "message_id": message_id,
        "text": tarjeta.texto,
        "parse_mode": tarjeta.parse_mode,
        "disable_web_page_preview": tarjeta.disable_web_page_preview,
    }
    if tarjeta.inline_keyboard:
        payload["reply_markup"] = json.dumps({"inline_keyboard": tarjeta.inline_keyboard})
    r = tg("editMessageText", payload)
    if r.get("ok"):
        _registrar_mensaje_audiovisual("saliente", {"texto": tarjeta.texto, "message_id": message_id, "editado": True}, tarjeta.texto)
    return r.get("result") if r.get("ok") else None


def foto(ruta: str, pie: str, chat_id: Optional[str] = None) -> Optional[dict[str, Any]]:
    if not os.path.exists(ruta):
        return None
    pie_cortado = _cortar(_para_html(pie), LIMITE_PIE)
    destino = chat_id or CHAT
    try:
        import urllib.request
        frontera = uuid.uuid4().hex
        with open(ruta, "rb") as f:
            contenido = f.read()
        partes = [
            (f'--{frontera}\r\nContent-Disposition: form-data; name="chat_id"\r\n\r\n{destino}\r\n').encode(),
            (f'--{frontera}\r\nContent-Disposition: form-data; name="caption"\r\n\r\n{pie_cortado}\r\n').encode(),
            (f'--{frontera}\r\nContent-Disposition: form-data; name="photo"; filename="{os.path.basename(ruta)}"\r\nContent-Type: image/png\r\n\r\n').encode() + contenido + b'\r\n',
            (f'--{frontera}--\r\n').encode(),
        ]
        url = f"https://api.telegram.org/bot{TOKEN}/sendPhoto"
        req = urllib.request.Request(url, b"".join(partes), {"Content-Type": f"multipart/form-data; boundary={frontera}"})
        with urllib.request.urlopen(req, timeout=900) as resp:
            r = json.loads(resp.read().decode())
        if r.get("ok"):
            _registrar_mensaje_audiovisual("saliente", {"texto": f"[foto] {pie_cortado}"}, f"[foto] {pie_cortado}")
            return r.get("result")
    except Exception:
        pass
    return None


def _registrar_tecnico(texto: str) -> None:
    os.makedirs(DIR, exist_ok=True)
    with open(TECNICOS_LOG, "a", encoding="utf-8") as f:
        f.write(f"{time.strftime('%Y-%m-%d %H:%M:%S')} {texto}\n")


def aviso_tecnico(texto: str, titulo: str = "Aviso técnico") -> Optional[dict[str, Any]]:
    """Un aviso técnico va al Mando (destino «tecnico»), nunca al chat de diseño.

    Se registra en `tecnicos.log` aunque no haya chat configurado: el aviso no
    se pierde en silencio (§3.7). Devuelve el resultado de Telegram o None.
    """
    limpio = html.escape(" ".join(str(texto or "").split()))
    tarjeta = Tarjeta(
        texto=_cortar(f"🔧 <b>{html.escape(titulo)}</b>\n{limpio}", LIMITE_TEXTO),
        destino="tecnico",
    )
    try:
        return enviar(tarjeta)
    except Exception:  # noqa: BLE001 — el aviso técnico nunca tumba al emisor
        _registrar_tecnico(tarjeta.texto)
        return None


def aviso_bloqueado_24h(nombre: str, que_falta: str) -> Tarjeta:
    """Plantilla ⚠️ en palabras simples para un caso bloqueado más de 24 h."""
    texto = (
        f"⚠️ <b>{_para_html(nombre)}</b>\n"
        f"Lleva más de 24 horas esperando. {_para_html(que_falta)}"
    )
    return Tarjeta(texto=_cortar(texto, LIMITE_TEXTO))


__all__ = [
    "Tarjeta",
    "caso_nuevo",
    "avance",
    "decision",
    "peticion_recibida",
    "peticion_resultado",
    "no_pude",
    "resumen_dia",
    "respuesta",
    "enviar",
    "editar",
    "foto",
]