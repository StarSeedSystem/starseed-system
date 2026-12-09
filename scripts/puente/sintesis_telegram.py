#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Envío de la síntesis al chat de Telegram (CAN1130 / PRO1130C).

Soporta dos formatos:
1. Texto plano troceado a 3.500 caracteres (compatibilidad SDP1111B).
2. Resumen del día con tablero (imagen + pie ☀️ ≤ 1024 chars) y botón «📄 Ficha de #n»
   según plantilla CAN1130 y requisito PRO1130C §3.

Variables: TELEGRAM_SINTESIS_BOT_TOKEN y TELEGRAM_SINTESIS_CHAT_ID. Si falta el token propio
usa el bot del Puente TELEGRAM_BOT_TOKEN (@starseed_puente_bot) con TELEGRAM_SINTESIS_CHAT_ID
o TELEGRAM_CHAT_ID, anteponiendo la cabecera de fecha.
Con `cuentas` (filas de cuentas_google.estado), si una cuenta dejó de renovarse avisa UNA vez
al día con la orden exacta para rehacer el alta; nunca registra tokens ni secretos.
Uso: prueba.
"""

import json
import os
import sys
import time
import urllib.request
from canal_mensajes import _es_tecnico, _para_html, _cortar, LIMITE_PIE

RUTA_ENV = os.path.expanduser("~/.starseed/env")
API_BASE = "https://api.telegram.org"
TOPE_TROZO = 3500
CLAVES = ("TELEGRAM_SINTESIS_BOT_TOKEN", "TELEGRAM_SINTESIS_CHAT_ID")
CLAVES_RELEVO = ("TELEGRAM_BOT_TOKEN", "TELEGRAM_CHAT_ID")
CABECERA = "Síntesis de Producción StarSeed · "
RUTA_AVISOS = os.path.expanduser("~/.starseed/cuentas/.avisos-caducidad.json")
ORDEN_ALTA = ("~/.starseed/venv-cuentas/bin/python "
              "~/.starseed/herramientas/alta-cuentas-google.py {alias}")


def _resolver(env, fecha=None):
    """Token, chat y prefijo a usar: el bot de síntesis si existe; si no, el del Puente."""
    token = env.get(CLAVES[0], "")
    chat = env.get(CLAVES[1], "")
    if token and chat:
        return token, chat, ""
    token = env.get(CLAVES_RELEVO[0], "")
    chat = chat or env.get(CLAVES_RELEVO[1], "")
    if token and chat:
        return token, chat, CABECERA + (fecha or time.strftime("%Y-%m-%d")) + "\n\n"
    return "", "", ""


def partir(texto, tope=TOPE_TROZO):
    """Trocea por límites de párrafo; un párrafo más largo que el tope se corta."""
    if not texto:
        return []
    trozos, actual = [], ""
    for parrafo in texto.split("\n\n"):
        while len(parrafo) > tope:
            if actual:
                trozos.append(actual)
                actual = ""
            trozos.append(parrafo[:tope])
            parrafo = parrafo[tope:]
        if not actual:
            actual = parrafo
        elif len(actual) + 2 + len(parrafo) <= tope:
            actual += "\n\n" + parrafo
        else:
            trozos.append(actual)
            actual = parrafo
    return trozos + ([actual] if actual else [])


def tachar(texto):
    """Sustituye el token de cualquier URL /bot<token>/ por una marca."""
    salida, i = [], 0
    while True:
        j = texto.find("/bot", i)
        if j == -1:
            return "".join(salida) + texto[i:]
        fin = texto.find("/", j + 4)
        salida.append(texto[i : j + 4] + "***")
        if fin == -1:
            return "".join(salida)
        i = fin


def _pedir(url, cuerpo=None):
    """Petición real con urllib; devuelve (código, datos)."""
    cabeceras = {"Content-Type": "application/json"}
    with urllib.request.urlopen(
        urllib.request.Request(url, data=cuerpo, headers=cabeceras), timeout=30
    ) as respuesta:
        return respuesta.status, json.loads(respuesta.read().decode("utf-8"))


def _leer_env(ruta=RUTA_ENV):
    """Lee pares K=V de un archivo de entorno; el entorno del proceso manda.
    Usa entorno._leer_clave_desde_archivo para aceptar «export NOMBRE=…» y comillas
    (SIN1116A); si no está en el archivo dado, cae a las fuentes por defecto."""
    import entorno as E
    datos = {}
    for nombre in CLAVES + CLAVES_RELEVO:
        valor = os.environ.get(nombre)
        if not valor and ruta:
            valor = E._leer_clave_desde_archivo(nombre, ruta)
        if not valor:
            valor = E.leer_clave(nombre)
        if valor:
            datos[nombre] = valor
    return datos


def texto_aviso(fila):
    """Aviso de caducidad con la orden exacta para rehacer el alta; sin tokens ni secretos."""
    alias = fila.get("alias") or "cuenta"
    motivo = fila.get("motivo") or "sin token"
    return ("El token de Google de «%s» dejó de renovarse (%s). Rehaz el alta con:\n%s"
            % (alias, motivo, ORDEN_ALTA.format(alias=alias)))


def avisos_pendientes(filas, fecha=None, ruta=RUTA_AVISOS):
    """Textos de las cuentas no vivas aún sin avisar HOY; marca la fecha en `ruta` (1 vez al día)."""
    fecha = fecha or time.strftime("%Y-%m-%d")
    try:
        previos = json.load(open(ruta, encoding="utf-8"))
    except (OSError, ValueError):
        previos = {}
    pendientes = []
    for fila in filas or []:
        alias = fila.get("alias") or ""
        if fila.get("vivo", True) or not alias or previos.get(alias) == fecha:
            continue
        pendientes.append(texto_aviso(fila))
        previos[alias] = fecha
    if pendientes:
        try:
            os.makedirs(os.path.dirname(ruta), exist_ok=True)
            open(ruta + ".tmp", "w", encoding="utf-8").write(json.dumps(previos))
            os.replace(ruta + ".tmp", ruta)
        except OSError:
            pass
    return pendientes


def _resolver_mando(env):
    """Lee TELEGRAM_MANDO_CHAT_ID del entorno si está disponible."""
    mando_chat = os.environ.get("TELEGRAM_MANDO_CHAT_ID", "").strip()
    if mando_chat:
        return mando_chat
    return env.get("TELEGRAM_MANDO_CHAT_ID", "")


def _enviar_con(env, texto, boton_url, pedir, fecha=None, botones=None, parse_mode=None):
    """Envía con credenciales ya resueltas; `pedir` es inyectable para las pruebas."""
    pedir = pedir or _pedir
    token, chat_id, prefijo = _resolver(env, fecha)
    if not token or not chat_id:
        return {"ok": False, "motivo": "sin token"}
    if prefijo:
        texto = prefijo + texto
    # Ruta contenido técnico al Mando (canal general) en lugar de diseño
    if _es_tecnico(texto):
        mando_chat = _resolver_mando(env)
        if mando_chat:
            chat_id = mando_chat
    trozos = partir(texto, TOPE_TROZO)
    for trozo in trozos:
        cuerpo = {"chat_id": chat_id, "text": trozo, "disable_web_page_preview": True}
        if parse_mode:
            cuerpo["parse_mode"] = parse_mode
        if botones:
            cuerpo["reply_markup"] = {"inline_keyboard": botones}
        elif boton_url:
            cuerpo["reply_markup"] = {
                "inline_keyboard": [[{"text": "Abrir", "url": boton_url}]]
            }
        try:
            codigo, datos = pedir(
                f"{API_BASE}/bot{token}/sendMessage", json.dumps(cuerpo).encode("utf-8")
            )
        except Exception as error:  # el mensaje puede llevar la URL con token
            return {"ok": False, "motivo": tachar(str(error))}
        if codigo != 200 or not datos.get("ok"):
            descripcion = tachar(str(datos.get("description", "")))
            return {"ok": False, "motivo": f"telegram {codigo}: {descripcion}".strip(": ")}
    return {"ok": True, "trozos": len(trozos), "chat_id": chat_id}


def enviar_foto(ruta, pie, botones=None, parse_mode="HTML", leer_env=None, fecha=None, abrir=None):
    """Envía el tablero con el pie ☀️ y sus botones: UN solo mensaje en Telegram.
    `abrir` es inyectable (urlopen); nunca imprime el token."""
    if not ruta or not os.path.exists(ruta):
        return {"ok": False, "motivo": "sin imagen"}
    lector = leer_env or _leer_env
    token, chat_id, prefijo = _resolver(lector(), fecha)
    if not token or not chat_id:
        return {"ok": False, "motivo": "sin token"}
    pie = (prefijo or "") + pie
    if _es_tecnico(pie):
        mando_chat = _resolver_mando(lector())
        if mando_chat:
            chat_id = mando_chat
    abrir = abrir or urllib.request.urlopen
    frontera = "starseed%d" % int(time.time() * 1000)
    campos = [("chat_id", chat_id), ("caption", pie)]
    if parse_mode:
        campos.append(("parse_mode", parse_mode))
    if botones:
        campos.append(("reply_markup", json.dumps({"inline_keyboard": botones}, ensure_ascii=False)))
    partes = []
    for nombre, valor in campos:
        partes.append(
            ("--%s\r\nContent-Disposition: form-data; name=\"%s\"\r\n\r\n%s\r\n"
             % (frontera, nombre, valor)).encode("utf-8"))
    with open(ruta, "rb") as f:
        imagen = f.read()
    partes.append(
        ("--%s\r\nContent-Disposition: form-data; name=\"photo\"; filename=\"%s\"\r\n"
         "Content-Type: image/png\r\n\r\n" % (frontera, os.path.basename(ruta))).encode("utf-8")
        + imagen + b"\r\n")
    partes.append(("--%s--\r\n" % frontera).encode("utf-8"))
    peticion = urllib.request.Request(
        f"{API_BASE}/bot{token}/sendPhoto", b"".join(partes),
        {"Content-Type": "multipart/form-data; boundary=%s" % frontera})
    try:
        with abrir(peticion, timeout=900) as respuesta:
            datos = json.loads(respuesta.read().decode("utf-8"))
    except Exception as error:
        return {"ok": False, "motivo": tachar(str(error))}
    if datos.get("ok"):
        return {"ok": True, "chat_id": chat_id}
    return {"ok": False, "motivo": tachar(str(datos.get("description", "")))}


def enviar(texto, boton_url=None, pedir=None, leer_env=None, fecha=None, cuentas=None,
           ruta_avisos=RUTA_AVISOS, botones=None, parse_mode=None):
    """Envía el texto al chat de las síntesis. Devuelve {ok, motivo|trozos}.

    `botones`: teclado inline (lista de filas) para el pie del canal; `parse_mode`: «HTML».
    `cuentas`: filas de cuentas_google.estado(); si alguna no está viva, avisa UNA vez al día
    al mismo chat con la orden exacta para rehacer el alta y la síntesis sigue con lo demás.
    """
    lector = leer_env or _leer_env
    resultado = _enviar_con(lector(), texto, boton_url, pedir, fecha, botones, parse_mode)
    avisos = avisos_pendientes(cuentas, fecha, ruta_avisos) if cuentas is not None else []
    for aviso in avisos:
        _enviar_con(lector(), aviso, None, pedir, fecha)
    if avisos:
        resultado["avisos"] = len(avisos)
    return resultado


def enviar_desde(ruta_env, texto, boton_url=None, pedir=None, botones=None, parse_mode=None):
    return _enviar_con(_leer_env(ruta_env), texto, boton_url, pedir, None, botones, parse_mode)


def _pie_resumen_dia(fecha: str, avanzo: str, te_toca: str, ideas_nuevas: list[str]) -> str:
    """Genera el pie del resumen del día según plantilla CAN1130 §4 (☀️)."""
    ideas = " | ".join(_para_html(i) for i in ideas_nuevas[:3]) if ideas_nuevas else "ninguna"
    return (
        f"☀️ <b>Resumen del día · {_para_html(fecha)}</b>\n"
        f"<b>Avanzó:</b> {_para_html(avanzo)}\n"
        f"<b>Te toca decidir:</b> {_para_html(te_toca)}\n"
        f"<b>Ideas nuevas:</b> {ideas}"
    )


def _boton_ficha(numero_caso: int) -> list[list[dict[str, str]]]:
    """Botón «📄 Ficha de #n» para callback_data caso:{n}:ver."""
    return [[{"text": f"📄 Ficha de #{numero_caso}", "callback_data": f"caso:{numero_caso}:ver"}]]


def enviar_resumen_dia_con_tablero(
    ruta_imagen: str,
    fecha: str,
    avanzo: str,
    te_toca: str,
    ideas_nuevas: list[str],
    numero_ficha: int,
    pedir=None,
    leer_env=None,
    abrir=None,
) -> dict:
    """
    Envía el tablero con el pie del resumen del día y el botón «📄 Ficha de #n».

    Requisitos CAN1130/PRO1130C:
    - Un solo mensaje: imagen (tablero) + pie ☀️ ≤ 1024 chars (HTML)
    - Botón «📄 Ficha de #n» que responde con callback_data caso:{n}:ver
    - Mensajes técnicos van al Mando (canal general)
    - Sin red en pruebas: `pedir` y `abrir` inyectables
    """
    lector = leer_env or _leer_env
    env = lector()
    token, chat_id, prefijo = _resolver(env)
    if not token or not chat_id:
        return {"ok": False, "motivo": "sin token"}

    pie = _pie_resumen_dia(fecha, avanzo, te_toca, ideas_nuevas)
    if prefijo:
        pie = prefijo + pie
    pie = _cortar(pie, LIMITE_PIE)

    if _es_tecnico(pie):
        mando_chat = _resolver_mando(env)
        if mando_chat:
            chat_id = mando_chat

    botones = _boton_ficha(numero_ficha)
    return enviar_foto(ruta_imagen, pie, botones=botones, parse_mode="HTML", leer_env=lector, abrir=abrir)


def main(argv):
    if len(argv) >= 2 and argv[1] == "prueba":
        resultado = enviar("Comprobación de la síntesis de producción StarSeed.")
        print(json.dumps(resultado, ensure_ascii=False))
        return 0 if resultado.get("ok") else 1
    print("Uso: python3 sintesis_telegram.py prueba")
    return 2


if __name__ == "__main__":
    sys.exit(main(sys.argv))