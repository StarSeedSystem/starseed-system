#!/usr/bin/env python3
"""Espejo de la capa «Producción StarSeed» en Google Drive (ESP-DRV1206 · 2026-12-06).

Regla de Maggasukha (06-12 16:52): lo aprobado o relevante para la producción se guarda en todos los medios —la
Biblioteca de su cuenta (capa de la Maggabox) y Google Drive— en los MISMOS folders con los MISMOS archivos, y se envía
por el canal de diseño con los enlaces directos de ambos.

Cómo: la fuente es la capa de la Maggabox. Este módulo trae la carpeta pedida por `mb.sh` y la deja en la misma ruta
dentro de «Pláticas y videos › Producción StarSeed» de Drive (montado en la Mac por Google Drive para escritorio, que
la sube en segundo plano). Nunca borra nada en Drive. El enlace sale del atributo que Drive pone a cada elemento
(`com.google.drivefs.item-id#S`). `parte_avance.publicar` lo llama solo: cada ubicación de la Biblioteca recibe su
gemela en Drive. Pendiente (BIB1201C): sincronía viva desde la propia Maggabox, sin depender de la Mac.
"""
from __future__ import annotations

import base64
import glob
import os
import subprocess
import time
from urllib.parse import parse_qs, urlparse

H = os.path.expanduser("~")
MB = H + "/.starseed/herramientas/mb.sh"
CAPA = "StarSeed-almacen/capas_privadas/maggasukha/produccion-starseed"
XATTR_ID = "com.google.drivefs.item-id#S"


def raiz_drive():
    r = os.environ.get("STARSEED_DRIVE_PRODUCCION")
    if r:
        return r if os.path.isdir(r) else None
    for u in sorted(glob.glob(H + "/Library/CloudStorage/GoogleDrive-*")):
        for mi in ("My Drive", "Mi unidad"):
            p = os.path.join(u, mi, "Pláticas y videos", "Producción StarSeed")
            if os.path.isdir(p):
                return p
    return None


def traer(rel, destino, run=subprocess.run):
    """Copia la carpeta `rel` de la capa (Maggabox) dentro de `destino`. Añade y actualiza; no borra."""
    b = base64.b64encode(rel.encode()).decode()
    r = run([MB, 'cd "$HOME/%s/$(echo %s | base64 -d)" && tar --exclude="._*" -cf - .' % (CAPA, b)],
            capture_output=True, timeout=900)
    if r.returncode != 0 or not r.stdout:
        raise RuntimeError("no se pudo leer «%s» de la Maggabox" % rel)
    os.makedirs(destino, exist_ok=True)
    x = run(["tar", "-xf", "-", "-C", destino], input=r.stdout, capture_output=True, timeout=900)
    if x.returncode != 0:
        raise RuntimeError("no se pudo escribir en Drive: %s" % (x.stderr or b"")[:200])
    return len(r.stdout)


def _xattr(ruta):
    r = subprocess.run(["xattr", "-p", XATTR_ID, ruta], capture_output=True, text=True)
    return r.stdout.strip() if r.returncode == 0 else None


def id_drive(ruta, espera=120, paso=5, leer=None):
    """El id de Drive de `ruta`, esperando a que deje de ser local; None si no llega a tiempo."""
    leer, fin = leer or _xattr, time.time() + espera
    while True:
        v = leer(ruta)
        if v and not v.startswith("local"):
            return v
        if time.time() >= fin:
            return None
        time.sleep(paso)


def enlace(id_, carpeta=True):
    return ("https://drive.google.com/drive/folders/%s" if carpeta else "https://drive.google.com/file/d/%s/view") % id_


def ruta_de_enlace(enlace_biblioteca):
    """PURA. ('ruta', 'archivo') de un enlace de la Biblioteca a la capa; (None, None) si no es de la capa."""
    q = parse_qs(urlparse(str(enlace_biblioteca or "")).query)
    if q.get("capa", [""])[0] != "produccion-starseed" or not q.get("ruta"):
        return None, None
    ruta, arch = q["ruta"][0].strip("/"), q.get("archivo", [""])[0]
    return ruta, (arch[len(ruta) + 1:] if arch.startswith(ruta + "/") else arch)


def espejar(rel, archivo="", raiz=None, copiar=True, traer_fn=traer, id_fn=id_drive):
    raiz = raiz or raiz_drive()
    if not raiz:
        return {"ok": False, "error": "Google Drive no está montado en este aparato"}
    destino = os.path.join(raiz, rel)
    out = {"ok": True, "ruta": destino}
    if copiar:
        try:
            out["bytes"] = traer_fn(rel, destino)
        except Exception as e:  # noqa: BLE001
            return {"ok": False, "error": str(e)}
    i = id_fn(os.path.join(destino, archivo) if archivo else destino)
    out["enlace"] = enlace(i, carpeta=not archivo) if i else None
    return out


def espejar_ubicaciones(p, espejar_fn=None):
    """Devuelve el parte con una ubicación de Google Drive junto a cada ubicación de la Biblioteca (capa)."""
    espejar_fn = espejar_fn or espejar
    p = dict(p)
    nuevas, notas, copiadas = [], list(p.get("notas") or []), set()
    for u in p.get("ubicaciones") or []:
        nuevas.append(u)
        ruta, arch = ruta_de_enlace(u.get("enlace"))
        if not ruta:
            continue
        r = espejar_fn(ruta, arch, copiar=ruta not in copiadas)
        copiadas.add(ruta)
        if r.get("ok") and r.get("enlace"):
            nuevas.append(dict(u, medio="Google Drive", enlace=r["enlace"]))
        elif r.get("ok"):
            notas.append("Google Drive: «%s» ya está copiado; su enlace aparece cuando termine de subir." % ruta.split("/")[-1])
        else:
            notas.append("Google Drive: no se pudo copiar «%s» (%s)." % (ruta.split("/")[-1], r.get("error")))
    p["ubicaciones"], p["notas"] = nuevas, notas
    return p
