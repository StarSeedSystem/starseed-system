#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""REP2-BUMBLEBEE · Descarga de bumblebee, solo cuando la persona la pide y sabiendo antes cuánto ocupa."""
from __future__ import annotations

import os
import shutil
import subprocess

VERSION = "v0.2.1"
REPO = "github.com/perplexityai/bumblebee"
#: Medido con Go 1.27 en Linux: programa 11 MB, catálogos 2 MB y caché de compilación 102 MB; se pide margen.
NECESITA_MB, NECESITA_GO_MB = 250, 600


def casa():
    return os.path.join(os.path.expanduser("~"), ".starseed", "bumblebee")


def instalar(confirmado, correr=subprocess.run):
    go, git = shutil.which("go"), shutil.which("git")
    pide = NECESITA_MB if go else NECESITA_GO_MB
    print("bumblebee %s ocupa unos 12 MB (programa y catálogos); compilarlo pide hasta %d MB libres." % (VERSION, pide))
    if not go:
        print("Falta Go 1.25 o posterior (unos 300 MB): instálalo antes desde https://go.dev/dl/")
    if shutil.disk_usage(os.path.expanduser("~")).free < pide * 1024 * 1024:
        print("No cabe en este aparato. Revisa la carpeta (o una copia) desde otro aparato o servidor propio de tu "
              "red que tenga sitio; si no tienes ninguno, aquí no se puede revisar.")
    elif go and git and confirmado:
        fuente = os.path.join(casa(), "fuente")
        pasos = [[go, "install", "%s/cmd/bumblebee@%s" % (REPO, VERSION)]]
        if not os.path.isdir(fuente):
            pasos.append([git, "-c", "advice.detachedHead=false", "clone", "--depth", "1", "--branch", VERSION, "https://" + REPO, fuente])
        for paso in pasos:
            if correr(paso, env=dict(os.environ, GOBIN=os.path.join(casa(), "bin"))).returncode:
                print("No se pudo instalar; no se ha revisado nada.")
                return 1
        print("Instalado en ~/.starseed/bumblebee")
    else:
        print("No se ha descargado nada." + (" Para descargarlo: --instalar --si" if go and git else ""))
    return 0
