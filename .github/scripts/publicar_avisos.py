#!/usr/bin/env python3
"""Publica en el canal principal de la dirección los avisos NUEVOS de esta rama (ruta sin la Mac).

Un aviso es un archivo `avisos/AAAAMMDDTHHMMSSZ-<id>.json` con:
    {"canal": "principal", "de": "director-presidente", "texto": "…"}
Nunca se interpola el contenido en una orden de shell y nunca se imprime la clave del bot.
"""
import json
import os
import re
import subprocess
import sys
import urllib.error
import urllib.parse
import urllib.request

NOMBRE = re.compile(r"^avisos/\d{8}T\d{6}Z-[a-z0-9-]{4,40}\.json$")
AUTORES = {"director-presidente"}
CANALES = {"principal"}
TOPE_TEXTO = 3500
TOPE_AVISOS = 5
CEROS = "0" * 40


def nuevos(antes, despues):
    """Los avisos AÑADIDOS en este empuje (al crear la rama no se publica nada)."""
    if not antes or antes == CEROS:
        return []
    r = subprocess.run(
        ["git", "diff", "--name-only", "--diff-filter=A", antes, despues, "--", "avisos/"],
        capture_output=True, text=True, check=False,
    )
    if r.returncode != 0:
        return None  # no se pudo comparar: se dice y el flujo sale en rojo (nunca «sin avisos» en falso)
    return [l.strip() for l in r.stdout.splitlines() if NOMBRE.match(l.strip())]


def validar(ruta):
    try:
        with open(ruta, encoding="utf-8") as f:
            d = json.load(f)
    except (OSError, ValueError):
        return None, "no es JSON"
    if not isinstance(d, dict):
        return None, "no es un objeto"
    texto = d.get("texto")
    if not isinstance(texto, str) or not texto.strip():
        return None, "sin texto"
    if len(texto) > TOPE_TEXTO:
        return None, "texto de más de %d caracteres" % TOPE_TEXTO
    if d.get("canal") not in CANALES:
        return None, "canal no admitido"
    if d.get("de") not in AUTORES:
        return None, "autor no admitido"
    return {"texto": texto.strip(), "de": d["de"], "canal": d["canal"]}, ""


def enviar(token, chat, texto):
    datos = urllib.parse.urlencode({"chat_id": chat, "text": texto, "disable_web_page_preview": "true"}).encode()
    pet = urllib.request.Request("https://api.telegram.org/bot%s/sendMessage" % token, data=datos)
    try:
        with urllib.request.urlopen(pet, timeout=20) as r:
            return json.loads(r.read().decode("utf-8")).get("ok") is True, ""
    except urllib.error.HTTPError as e:
        try:
            desc = str(json.loads(e.read().decode("utf-8")).get("description", ""))
        except ValueError:
            desc = ""
        return False, "HTTP %s %s" % (e.code, desc[:120])
    except Exception as e:  # noqa: BLE001 — solo el tipo: el mensaje puede llevar la URL con la clave
        return False, type(e).__name__


def main():
    token = os.environ.get("DIRECCION_BOT_TOKEN", "").strip()
    chat = os.environ.get("DIRECCION_CHAT_ID", "").strip()
    if not token or not chat:
        print("faltan los secretos del entorno «direccion»")
        return 1
    rutas = nuevos(os.environ.get("ANTES", ""), os.environ.get("DESPUES", "HEAD"))
    if rutas is None:
        print("no pude comparar los commits de este empuje: no se publicó nada")
        return 1
    if not rutas:
        print("sin avisos nuevos en este empuje")
        return 0
    fallos = 0
    for ruta in rutas[:TOPE_AVISOS]:
        aviso, motivo = validar(ruta)
        if aviso is None:
            print("rechazado %s: %s" % (ruta, motivo))
            fallos += 1
            continue
        pie = "\n\n— %s · canal %s · ruta sin la Mac (%s)" % (aviso["de"], aviso["canal"], os.path.basename(ruta))
        ok, detalle = enviar(token, chat, aviso["texto"] + pie)
        print("%s %s %s" % ("publicado" if ok else "FALLÓ", ruta, detalle))
        fallos += 0 if ok else 1
    if len(rutas) > TOPE_AVISOS:
        print("se dejaron %d avisos sin publicar (tope de %d por empuje)" % (len(rutas) - TOPE_AVISOS, TOPE_AVISOS))
        fallos += 1
    return 1 if fallos else 0


if __name__ == "__main__":
    sys.exit(main())
