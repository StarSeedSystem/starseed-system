#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""REP2-BUMBLEBEE · ¿Hay en esta carpeta paquetes o extensiones que se sabe que son peligrosos?

Motor: bumblebee (Perplexity, Apache-2.0), por su programa: solo lee metadatos y los compara con catálogos de ataques
conocidos. No borra ni cambia nada; el informe no lleva la ruta revisada, usuarios ni valores de configuración.
«Sin hallazgos» significa que nada coincide con esos catálogos. La instalación vive en escaner_paquetes_instalar.py.

  escaner_paquetes.py <carpeta> [--catalogo RUTA]   revisa (sale con 2 si hay hallazgos, 0 en los demás casos)
  escaner_paquetes.py --instalar                    dice cuánto ocupa; con --si además lo descarga
"""
from __future__ import annotations

import json
import os
import re
import shutil
import subprocess
import sys
import tempfile

from escaner_paquetes_instalar import casa, instalar

TOPE_S = 600
GRAVEDADES = {"critical": "crítica", "high": "alta", "medium": "media", "low": "baja", "": "sin clasificar"}


def programa():
    propio = os.path.join(casa(), "bin", "bumblebee")
    return shutil.which("bumblebee") or (propio if os.access(propio, os.X_OK) else None)


def ruta_segura(ruta, raiz):
    """PURA. La ruta dentro de lo revisado; lo de fuera queda en el nombre del archivo y nunca sale un usuario."""
    rel = os.path.relpath(ruta, raiz) if ruta else ""
    if rel.startswith(".."):
        rel = os.path.basename(ruta)
    return re.sub(r"(^|/)(Users|home)/[^/]+", r"\1\2/<usuario>", rel)


def leer_salida(texto, raiz):
    """PURA. Los hallazgos (sin repetir) y si el recorrido llegó al final, desde el NDJSON de bumblebee."""
    hallazgos, completo = {}, False
    for linea in texto.splitlines():
        try:
            r = json.loads(linea)
            tipo = r.get("record_type")
        except (ValueError, AttributeError):
            continue
        if tipo == "scan_summary":
            completo = r.get("status") == "complete" and not r.get("timed_out")
        elif tipo == "finding":
            grave = str(r.get("severity") or "").lower()
            version = str(r.get("version") or "")
            h = {"gravedad": grave if grave in GRAVEDADES else "",
                 "paquete": str(r.get("package_name") or "?")[:120], "ecosistema": str(r.get("ecosystem") or "?"),
                 # Una versión puede ser una URL con credenciales: solo pasa lo que parece una versión.
                 "version": version if re.fullmatch(r"[\w.+~-]{1,60}", version) else "(no se muestra)",
                 "aviso": str(r.get("catalog_name") or r.get("catalog_id") or ""),
                 "donde": ruta_segura(str(r.get("source_file") or ""), raiz)}
            hallazgos[tuple(h.values())] = h
    return list(hallazgos.values()), completo


def informe(hallazgos, completo):
    """PURA. El resumen en español, de lo más grave a lo menos."""
    lineas = []
    for clave, nombre in GRAVEDADES.items():
        grupo = [h for h in hallazgos if h["gravedad"] == clave]
        if grupo:
            lineas.append("Gravedad %s: %d" % (nombre, len(grupo)))
            lineas += ["  - %(paquete)s %(version)s (%(ecosistema)s) en %(donde)s · %(aviso)s" % h for h in grupo]
    if not hallazgos and completo:
        lineas.append("Sin hallazgos: nada coincide con los catálogos usados (no garantiza que todo sea seguro).")
    if not completo:
        lineas.append("REVISIÓN INCOMPLETA: el recorrido no terminó; no des la carpeta por limpia.")
    return "\n".join(lineas)


def revisar(carpeta, catalogo=None, ejecutable=None, correr=subprocess.run):
    """(código de salida, texto). Nunca lanza: lo que no se puede revisar se dice."""
    ejecutable = ejecutable or programa()
    catalogo, raiz = catalogo or os.path.join(casa(), "fuente", "threat_intel"), os.path.realpath(carpeta)
    if not os.path.isdir(raiz):
        return 0, "Sin revisar: esa carpeta no existe."
    if not ejecutable:
        return 0, "Sin revisar: bumblebee no está instalado. Mira cuánto ocupa con: escaner_paquetes.py --instalar"
    if not os.path.exists(catalogo):
        return 0, "Sin revisar: faltan los catálogos de amenazas (usa --instalar o indica --catalogo)."
    orden = [ejecutable, "scan", "--profile", "deep", "--root", raiz, "--exposure-catalog", os.path.abspath(catalogo),
             "--findings-only", "--max-duration", "%ds" % TOPE_S]
    try:
        with tempfile.TemporaryDirectory() as tmp:
            p = correr(orden, cwd=tmp, env={"HOME": tmp}, capture_output=True, text=True, errors="replace",
                       timeout=TOPE_S + 30)
    except (OSError, subprocess.SubprocessError) as e:
        return 0, "Sin revisar: bumblebee no pudo terminar (%s)." % type(e).__name__
    hallazgos, completo = leer_salida(p.stdout or "", raiz)
    completo = completo and p.returncode == 0
    if not hallazgos and not completo and p.returncode:
        return 0, "Sin revisar: bumblebee falló (código %d)." % p.returncode
    return (2 if hallazgos else 0), informe(hallazgos, completo)


def main(argv):
    if argv[:1] == ["--instalar"]:
        return instalar("--si" in argv)
    catalogo = None
    if len(argv) == 3 and argv[1] == "--catalogo":
        catalogo, argv = argv[2], argv[:1]
    if len(argv) != 1 or argv[0].startswith("-"):
        print(__doc__)
        return 1
    codigo, texto = revisar(argv[0], catalogo)
    print(texto)
    return codigo


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
