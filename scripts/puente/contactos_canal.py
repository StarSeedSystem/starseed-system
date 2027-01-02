# -*- coding: utf-8 -*-
"""contactos_canal · Entrada y salida del canal «Contactos y difusión» en todos sus medios (CON1222I).

Hasta el 22-12 el canal no llegaba a nadie: los partes iban al Chat Director, el bot de Telegram no lo leía
ningún proceso y lo escrito desde MetaGenesis o Hermes no casaba con el identificador que se esperaba.
Aquí se lee el hilo con cualquier identificador, se publica entero (un borrador no se resume) y se recoge lo
que se escribe o se pulsa en Telegram, con el autor que certifica Telegram.
"""
from __future__ import annotations

import json
import os
import subprocess
import sys
import time
import urllib.error
import urllib.parse
import urllib.request

import canal_estilo
import director_chat
import sincronizador_direccion as SD

CANAL = "contactos"
VISTOS_MAX = 1000
REPASO_S = 600  # aunque nadie escriba, se recoge lo que dejan los especialistas
CASA = os.environ.get("STARSEED_DIRECTOR_CONTACTOS") or os.path.expanduser("~/.starseed/contactos")


# ── El hilo ──
def es_de_persona(m: dict) -> bool:
    """Lo que hay que atender: lo que escribe una persona o lo que reenvía el enrutador de otro canal."""
    return m.get("rol") in (None, "alex") or m.get("tipo") == "peticion"


def nuevos(mensajes: list[dict], vistos) -> list[dict]:
    """PURA. Los que no se han atendido, en el orden del hilo, sin mirar la forma del identificador."""
    ya, salida = set(vistos or ()), []
    for m in mensajes:
        ident = str(m.get("id") or "")
        ajeno = str(m.get("texto") or "").startswith(("sin:", "/sintesis"))  # lo atiende la síntesis diaria
        if ident and ident not in ya and m.get("texto") and es_de_persona(m) and not ajeno:
            ya.add(ident)
            salida.append(m)
    return salida


# ── Telegram ──
def _api(metodo: str, datos: dict, token: str) -> dict:
    peticion = urllib.request.Request(f"https://api.telegram.org/bot{token}/{metodo}",
                                      data=json.dumps(datos).encode("utf-8"),
                                      headers={"Content-Type": "application/json", "User-Agent": "starseed-director/1.0"})
    try:
        with urllib.request.urlopen(peticion, timeout=12) as r:
            return json.loads(r.read().decode("utf-8", "replace") or "{}")
    except urllib.error.HTTPError as e:
        try:
            return json.loads(e.read().decode("utf-8", "replace"))
        except (OSError, ValueError):
            return {"ok": False, "description": f"HTTP {e.code}"}
    except (OSError, ValueError) as e:
        return {"ok": False, "description": type(e).__name__}


def credenciales() -> tuple[str, str]:
    if director_chat.en_pruebas():
        return "", ""
    token, chat = SD.leer_telegram_canal(CANAL)
    return str(token or "").strip(), str(chat or "").strip()


def botones_de(huella: str) -> list[list[dict]]:
    corta = huella[:8]
    return [[{"text": "Aprobar", "callback_data": f"aprobar {corta}"},
             {"text": "Rechazar", "callback_data": f"rechazar {corta}"}],
            [{"text": "Editar", "callback_data": f"editar {corta}"},
             {"text": "No contactar nunca", "callback_data": f"baja {corta}"}]]


def boton_enviado(huella: str) -> list[list[dict]]:
    return [[{"text": "Ya lo envié", "callback_data": f"enviado {huella[:8]}"}]]


def publicar(texto: str, botones=None, *, raiz=None, api=_api, cred=None) -> dict:
    """Publica en el hilo (MetaGenesis y Genesis), en Hermes y en Telegram, siempre entero."""
    r = SD.publicar_en_canal_especializado(CANAL, texto, de="director-contactos", origen="metagenesis",
                                           enviar_telegram=False, raiz=raiz)
    token, chat = cred if cred is not None else credenciales()
    medios = {"hilo": bool(r.get("ok")), "hermes": bool(r.get("hermes_ok")), "telegram": False}
    if token and chat:
        limpio = director_chat.tachar(texto)
        # Un borrador por aprobar se enseña tal cual se enviaría; lo demás lleva formato y, si ofrece opciones, botones.
        trozos = SD._cortar_trozos(limpio) if botones else canal_estilo.trozos(limpio)
        teclado = {"inline_keyboard": botones} if botones else canal_estilo.teclado_opciones(limpio)
        for i, trozo in enumerate(trozos):
            datos = {"chat_id": chat, "text": trozo, "disable_web_page_preview": True, **({} if botones else {"parse_mode": "HTML"})}
            if teclado and i == len(trozos) - 1:
                datos["reply_markup"] = teclado
            r_tg = api("sendMessage", datos, token)
            if not r_tg.get("ok") and not botones and "parse" in str(r_tg.get("description") or "").lower():
                datos.pop("parse_mode")
                r_tg = api("sendMessage", {**datos, "text": canal_estilo.texto_plano(trozo)}, token)
            medios["telegram"] = bool(r_tg.get("ok"))
            if not medios["telegram"]:
                break
    return {"ok": medios["hilo"], "id": r.get("id"), "medios": medios}


def registro_de(update: dict, chat: str) -> dict | None:
    """PURA. Lo escrito o pulsado en Telegram como mensaje del hilo, con su autor certificado, o None."""
    pulsado = update.get("callback_query")
    m = (pulsado or {}).get("message") if pulsado else update.get("message")
    quien = (pulsado or m or {}).get("from") or {}
    if not isinstance(m, dict) or quien.get("is_bot") or str((m.get("chat") or {}).get("id")) != chat:
        return None
    texto = str(pulsado.get("data") if pulsado else (m.get("text") or m.get("caption") or "")).strip()
    if not texto or texto == "/start":
        return None
    return {"id": f"con-tg{int(update['update_id'])}", "t": round(time.time(), 3), "de": "alex", "rol": "alex",
            "tipo": "mensaje", "canal": "telegram", "texto": texto,
            "autor": {"medio": "telegram", "id": str(quien.get("id") or ""),
                      "reenviado": not pulsado and any(k in m for k in ("forward_origin", "forward_from", "forward_date"))}}


def lector() -> str:
    """Quién lee el bot: Telegram solo admite un lector. «a1» cuando lo haga el motor de la síntesis."""
    return str((SD.cargar_canales_direccion().get(CANAL) or {}).get("lector_telegram") or "mac")


def recoger_telegram(casa: str = CASA, *, raiz=None, api=_api, cred=None) -> int:
    """Lee el bot del canal y deja lo nuevo en el hilo. Calla si el lector es otra máquina."""
    token, chat = cred if cred is not None else credenciales()
    if not token or not chat or (cred is None and lector() != "mac"):
        return 0
    ruta = os.path.join(casa, "telegram.json")
    try:
        with open(ruta, encoding="utf-8") as f:
            desde = int(json.load(f)["offset"])
    except (OSError, ValueError, KeyError, TypeError):
        desde = 0
    r = api("getUpdates", {"offset": desde, "timeout": 0, "limit": 50,
                           "allowed_updates": ["message", "callback_query"]}, token)
    n = 0
    for u in r.get("result") or []:
        desde = max(desde, int(u["update_id"]) + 1)
        if canal_estilo.es_opcion(u):
            if registro_de(u, chat):  # solo si se ha pulsado en este chat
                u = canal_estilo.opcion_como_mensaje(u, lambda metodo, datos: api(metodo, datos, token)) or {}
            else:
                u = {}
        reg = registro_de(u, chat) if u else None
        if u.get("callback_query"):
            api("answerCallbackQuery", {"callback_query_id": u["callback_query"]["id"]}, token)
        if reg:
            SD._escribir_jsonl_canal(CANAL, reg, raiz=raiz)
            n += 1
    if r.get("result"):
        os.makedirs(casa, mode=0o700, exist_ok=True)
        with open(ruta + ".tmp", "w", encoding="utf-8") as f:
            json.dump({"offset": desde}, f)
        os.replace(ruta + ".tmp", ruta)
    return n


# ── El latido, desde el cartero ──
def latido(estado: dict, ahora: float | None = None, lanzar=None) -> bool:
    """En cada vuelta del cartero: lee Telegram y, si hay algo nuevo o toca repaso, lanza al director suelto."""
    if director_chat.en_pruebas() and lanzar is None:
        return False
    ahora = time.time() if ahora is None else ahora
    recoger_telegram()
    try:
        marca = os.stat(SD._archivo_canal_jsonl(CANAL)).st_mtime
    except OSError:
        marca = 0.0
    previo = estado.get("contactos_latido") or {}
    if marca == previo.get("marca") and ahora - float(previo.get("t") or 0) < REPASO_S:
        return False
    estado["contactos_latido"] = {"marca": marca, "t": ahora}
    (lanzar or _lanzar_director)()
    return True


def _lanzar_director() -> None:
    aqui = os.path.dirname(os.path.abspath(__file__))
    with open("/tmp/starseed-contactos.log", "a", encoding="utf-8") as log:
        subprocess.Popen([sys.executable, os.path.join(aqui, "director_contactos.py")],
                         cwd=os.path.dirname(os.path.dirname(aqui)), stdout=log, stderr=subprocess.STDOUT,
                         stdin=subprocess.DEVNULL, start_new_session=True)
