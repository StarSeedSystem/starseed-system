#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Detecta conversaciones instaladas de varios IDE sin exponer rutas personales."""
import json
from pathlib import Path

SIN_TITULO = "Chat sin título"
MAXIMO_BYTES = 2 * 1024 * 1024
MAXIMO_TITULO = 64 * 1024
PATRONES = (
    ("claude", ".claude/projects/*/*.jsonl"),
    ("codex", ".codex/sessions/**/*.jsonl"),
    ("hermes", ".hermes/sessions/*"),
    ("antigravity", ".gemini/antigravity/conversations/*"),
)

def _texto_de_parte(valor):
    if isinstance(valor, list):
        return next((texto for parte in valor if (texto := _texto_de_parte(parte))), "")
    if isinstance(valor, str):
        return valor.strip()
    texto = valor.get("text") if isinstance(valor, dict) else None
    return texto.strip() if isinstance(texto, str) else ""

def _texto_usuario(objeto):
    if not isinstance(objeto, dict):
        return ""
    payload = objeto.get("payload")
    mensaje = objeto.get("message")
    rol = objeto.get("role")
    if rol is None and isinstance(mensaje, dict):
        rol = mensaje.get("role")
    if rol is None and isinstance(payload, dict):
        rol = payload.get("role")
    tipos = {objeto.get("type"), payload.get("type") if isinstance(payload, dict) else None}
    if rol is None and ("user" in tipos or "user_message" in tipos):
        rol = "user"
    if rol != "user":
        return ""
    contenido = objeto.get("content")
    if contenido is None and isinstance(mensaje, dict):
        contenido = mensaje.get("content")
    if contenido is None and isinstance(payload, dict):
        contenido = payload.get("content", payload.get("message"))
    return _texto_de_parte(contenido)

def _titulo_de_objeto(objeto):
    if isinstance(objeto, dict):
        texto = _texto_usuario(objeto)
        if texto:
            return texto
        valores = objeto.values()
    elif isinstance(objeto, list):
        valores = objeto
    else:
        return ""
    return next((titulo for valor in valores if (titulo := _titulo_de_objeto(valor))), "")

def _titulo(ruta):
    try:
        with ruta.open("rb") as archivo:
            datos = archivo.read(MAXIMO_TITULO)
        texto = datos.decode("utf-8", errors="replace")
        lineas = [texto] if ruta.suffix.lower() == ".json" else texto.splitlines()
        for linea in lineas:
            try:
                objeto = json.loads(linea)
            except json.JSONDecodeError:
                continue
            titulo = _titulo_de_objeto(objeto)
            if titulo:
                return titulo[:60]
        return SIN_TITULO
    except Exception:
        return SIN_TITULO

def _ficha(ide, ruta, base):
    try:
        ruta.resolve(strict=True).relative_to(base.resolve(strict=True))
        if not ruta.is_file():
            return None
        estado = ruta.stat()
        if estado.st_size > MAXIMO_BYTES:
            return None
        return {"ide": ide, "id": ruta.stem, "titulo": _titulo(ruta),
                "modificado": estado.st_mtime,
                "ruta_relativa": ruta.relative_to(base).as_posix()}
    except Exception:
        return None

def detectar_chats(home: Path, maximo_por_ide: int = 20) -> list[dict]:
    """Detecta los chats instalados bajo `home`."""
    try:
        base = home.resolve(strict=False)
    except Exception:
        return []
    if maximo_por_ide <= 0:
        return []
    chats = []
    for ide, patron in PATRONES:
        try:
            rutas = list(base.glob(patron))
        except Exception:
            continue
        encontrados = []
        for ruta in rutas:
            if ide == "hermes" and ruta.suffix.lower() not in (".json", ".jsonl"):
                continue
            ficha = _ficha(ide, ruta, base)
            if ficha is not None:
                encontrados.append(ficha)
        ordenados = sorted(
            encontrados,
            key=lambda ficha: (-ficha["modificado"], ficha["ruta_relativa"]),
        )
        chats.extend(ordenados[:maximo_por_ide])
    return sorted(chats, key=lambda ficha: (-ficha["modificado"], ficha["ruta_relativa"]))

def resumen_por_ide(chats) -> dict[str, int]:
    """Resume cuántos chats se detectaron en cada IDE."""
    conteo = {}
    for chat in chats:
        ide = chat.get("ide")
        if isinstance(ide, str):
            conteo[ide] = conteo.get(ide, 0) + 1
    return conteo
