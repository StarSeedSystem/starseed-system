#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""RES0101B · Quien contesta en «General» y «Diseño» lo que Maggasukha escribe desde MetaGenesis.

Esos canales se publicaban en el hilo y en Telegram, pero ningún bot lee sus propios mensajes: salvo los pedidos
de trabajo de diseño (van al buzón), nadie contestaba. El cartero llama aquí en cada pasada. Principal y Contactos
tienen su propio director; lo escrito en Telegram, Hermes o Antigravity lo contesta ese mismo medio.
"""
from __future__ import annotations

import os
import re
import sys
import time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import canal_direccion  # noqa: E402
import director_chat  # noqa: E402
import director_presidente as presidente  # noqa: E402
import enrutador_directores  # noqa: E402
import fichas_canales  # noqa: E402
import motores_director  # noqa: E402
import sincronizador_direccion as sincro  # noqa: E402

CANALES = {"general": "director-general", "audiovisual": "director-audiovisual"}
SE_CONTESTAN_SOLOS = ("telegram", "telegram-a1", "hermes", "antigravity")
VENTANA_S = 24 * 3600
ESPERAS_S = (60, 300, 900)  # tras el último intento se dice que nadie pudo, nunca se calla
SEGUNDOS_MOTOR = 120
_SIN_TERMINAL = "Modo headless sin permisos interactivos: responde directo en español, sin ejecutar nada.\n\n"
_ENCARGO = re.compile(r"^\W*ENCARGO:\s*(.+)$", re.M)


def pendientes(registros, canal, atendidos, esperas, ahora):
    """PURA. Mensajes de Maggasukha escritos desde MetaGenesis que aún no ha contestado nadie."""
    salida = []
    for r in registros:
        t = r.get("t")
        if r.get("rol") != "alex" or r.get("tipo") != "mensaje" or not r.get("id") or not (r.get("texto") or "").strip():
            continue
        if r.get("canal") in SE_CONTESTAN_SOLOS or not isinstance(t, (int, float)) or ahora - t > VENTANA_S:
            continue
        if "%s|%s" % (r["id"], canal) in atendidos or float((esperas.get(r["id"]) or {}).get("proximo") or 0) > ahora:
            continue
        if canal == "audiovisual" and canal_direccion.es_pedido_de_trabajo(r["texto"]):
            continue  # ya recibió su tarjeta «Entendí» y lo lleva el buzón
        salida.append(r)
    return salida


def prompt_canal(canal, mensaje, registros):
    """PURA. La ficha del canal, su hilo reciente y el mensaje."""
    rol = ("Eres la dirección del canal «%s» de MetaGenesis (StarSeed OS) y contestas a Maggasukha en ese mismo canal. "
           "Responde en español, claro y breve, a lo que dice su mensaje; si responde a algo del hilo (una opción, un "
           "«sí»), di a qué. No inventes hechos ni aprobaciones. Una opción elegida es un encargo, nunca permiso para "
           "enviar, publicar, compilar o gastar." % sincro.nombre_de_canal(canal, sincro.cargar_canales_direccion()))
    if canal == "audiovisual":
        rol += (" Si con su mensaje pide o elige un trabajo de diseño, termina con una línea «ENCARGO: …» que lo describa "
                "entero; si no lo pide, no la pongas.")
    hilo = [r for r in registros if r.get("id") != mensaje["id"] and r.get("texto")][-12:]
    return presidente.prompt_presidente(mensaje["texto"], hilo, fichas_canales.texto_ficha(canal), rol)


def _sin_cupo(existe, ahora):
    """{motor: motivo} de los que hoy no tienen cupo, con la misma medida que usa el presidente en Principal."""
    if director_chat.en_pruebas():
        return {}
    ev = enrutador_directores.evaluar_proveedores(
        enrutador_directores.leer_fuentes_locales(),
        cli_flags={"claude": existe("claude"), "codex": existe("codex"), "agy": existe("agy"), "hermes": existe("hermes")},
        ahora=ahora)["proveedores"]
    return {p: ev[p]["motivo"] for p in presidente.PROVEEDORES if p in ev and not ev[p]["disponible"]}


def preguntar(prompt, correr=None, existe=None, cfg=None, estado=None, flota=None, ahora=None, nombrado=None, canal=None,
              sin_cupo=None):
    """(texto, modelo) del primer motor que dé una respuesta de verdad, o (None, motivos). `nombrado` va primero."""
    correr, existe = correr or motores_director.correr, existe or presidente.existe_cli
    flota = flota or presidente._llamar_flota_gratis
    estado, ahora = estado if estado is not None else {}, ahora or time.time()
    cfg = cfg if cfg is not None else presidente.presidente_config.cargar()[0]
    disponibles = {p: (existe({"chatgpt": "codex"}.get(p, p)), "no instalado") for p in presidente.PROVEEDORES}
    if disponibles["claude"][0]:
        tope = cfg.get("max_opus_dia")
        disponibles["claude"] = presidente.disponibilidad_claude(
            presidente.leer_limites(), ahora, int(estado.get("opus_hoy") or 0), int(40 if tope is None else tope))
    for p, motivo in (_sin_cupo(existe, ahora) if sin_cupo is None else sin_cupo).items():
        disponibles[p] = (False, motivo)
    orden, motivos = presidente._ordenar_con_config(
        disponibles, {}, ahora, cfg.get("orden_proveedores"), cfg.get("proveedores_activos"))
    orden = presidente.primero_el_nombrado(orden, nombrado)
    llamar = {
        "claude": lambda p: presidente._llamar_claude(p, correr, SEGUNDOS_MOTOR),
        "hermes": lambda p: presidente._llamar_hermes(p, correr, segundos=SEGUNDOS_MOTOR),
        "agy": lambda p: presidente._llamar_agy(
            _SIN_TERMINAL + p, correr, segundos=SEGUNDOS_MOTOR,
            conversacion=presidente.chat_agy_del_canal(canal) if canal else None),
        "chatgpt": lambda p: presidente._llamar_chatgpt(p, correr, SEGUNDOS_MOTOR),
    }
    for motor in orden:
        try:
            texto, motivo, uso = llamar[motor](presidente.marcar_motor(prompt, motor))
        except OSError as e:
            texto, motivo, uso = None, type(e).__name__, {}
        texto = presidente.limpiar_respuesta(texto)
        if texto:
            if motor == "claude":
                estado["opus_hoy"] = int(estado.get("opus_hoy") or 0) + 1
            return (presidente.aviso_de_sustituto(nombrado, motor, motivos) + texto,
                    str(uso.get("modelo") or presidente.MODELOS[motor]))
        motivos.append((motor, motivo or "sin respuesta útil"))
    if cfg.get("respaldo_flota_gratis"):
        texto, motivo, uso = flota(presidente.marcar_motor(prompt, "flota"))
        texto = presidente.limpiar_respuesta(texto)
        if texto:
            return (presidente.aviso_de_sustituto(nombrado, "flota", motivos) + texto,
                    "%s/%s" % (uso.get("provider"), uso.get("model")))
        motivos.append(("flota-gratis", motivo))
    return None, presidente.texto_descartes(motivos)


def atender(canal, mensaje, registros, estado, raiz=None, preguntar_fn=None, publicar=None, encargar=None, ahora=None):
    """Contesta un mensaje en su canal. Si nadie puede, lo reintenta y al final lo dice."""
    ahora = ahora or time.time()
    idm, esperas = mensaje["id"], estado.setdefault("canales_espera", {})
    texto, modelo = (preguntar_fn or preguntar)(
        prompt_canal(canal, mensaje, registros), estado=estado, nombrado=presidente.agente_nombrado(mensaje["texto"]),
        canal=canal)
    if not texto:
        n = int((esperas.get(idm) or {}).get("intentos") or 0)
        print("[canales] %s sin respuesta (intento %d): %s" % (canal, n + 1, modelo), flush=True)
        if n < len(ESPERAS_S):
            esperas[idm] = {"intentos": n + 1, "proximo": ahora + ESPERAS_S[n]}
            return "espera"
        texto = ("He leído tu mensaje, pero ahora mismo no puede contestar ningún motor. No se ha hecho nada con él: "
                 "escríbelo de nuevo en un rato.")
    encargo = _ENCARGO.search(texto) if canal == "audiovisual" else None
    if encargo:
        (encargar or _encargar)(encargo.group(1).strip(), mensaje, raiz)
        texto = (_ENCARGO.sub("", texto).strip() + "\n\n📝 Encargado a diseño: " + encargo.group(1).strip()).strip()
    esperas.pop(idm, None)
    estado.setdefault("atendidos", []).append("%s|%s" % (idm, canal))  # antes de publicar: mejor callar que repetir
    (publicar or sincro.publicar_en_canal_especializado)(
        canal, texto, de=CANALES[canal], origen="metagenesis", raiz=raiz, enrutar_direccion=False)
    return "respondido"


def _encargar(descripcion, mensaje, raiz=None):
    ruta = str(director_chat._directorio(raiz) / "buzon-director.jsonl") if raiz else None
    reg = canal_direccion.al_buzon(
        "%s\n\n(Maggasukha escribió en el canal: «%s»)" % (descripcion, mensaje["texto"]),
        origen=mensaje.get("canal") or "metagenesis", pid=mensaje["id"],
        motivo="elegido en el canal desde MetaGenesis; encargo, no permiso para publicar ni gastar", ruta=ruta)
    if raiz is None and not director_chat.en_pruebas():
        sincro._replicar_buzon_a1(reg)


def trabajos(estado, raiz=None, ahora=None):
    """[(clave, función)] de lo que falta por contestar, para el despachador del cartero."""
    ahora, salida = ahora or time.time(), []
    for canal in CANALES:
        registros = sincro._leer_jsonl_canal(sincro._archivo_canal_jsonl(canal, raiz=raiz))
        for m in pendientes(registros, canal, estado.get("atendidos") or [], estado.get("canales_espera") or {}, ahora):
            salida.append(((m["id"], canal), lambda c=canal, m=m, r=registros: atender(c, m, r, estado, raiz=raiz)))
    return salida
