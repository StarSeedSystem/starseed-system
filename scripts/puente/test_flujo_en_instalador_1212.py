#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Prueba que el instalador registra el director de flujo sin tocar launchd (DIR1212I)."""

import importlib.util
import os
import plistlib
import shutil
import subprocess
import tempfile
import unittest
from unittest import mock

AQUI = os.path.dirname(os.path.abspath(__file__))
RUTA = os.path.join(AQUI, "instalar-servicios.py")
RAIZ_REPO = os.path.dirname(os.path.dirname(AQUI))
FUENTE = os.path.join("deploy", "launchd", "com.starseed.flujo.plist")
PY3 = "/opt/homebrew/bin/python3"


def _cargar_instalador(casa, raiz):
    """Carga el instalador sin instalar servicios ni permitir procesos externos."""
    os.makedirs(os.path.join(casa, "Library", "LaunchAgents"), exist_ok=True)
    espec = importlib.util.spec_from_file_location("instalar_servicios_flujo", RUTA)
    modulo = importlib.util.module_from_spec(espec)
    entorno = {
        "HOME": casa,
        "STARSEED_SOLO": "nada",
        "STARSEED_RAIZ": raiz,
        "STARSEED_PY3": PY3,
    }
    with mock.patch.object(subprocess, "run", side_effect=AssertionError("launchd no permitido")):
        with mock.patch.dict(os.environ, entorno):
            try:
                espec.loader.exec_module(modulo)
            except SystemExit:
                pass
    return modulo


class TestFlujoEnInstalador(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.casa = os.path.join(self.tmp.name, "casa")
        self.raiz = os.path.join(self.tmp.name, "raiz")
        destino = os.path.join(self.raiz, FUENTE)
        os.makedirs(os.path.dirname(destino), exist_ok=True)
        shutil.copyfile(os.path.join(RAIZ_REPO, FUENTE), destino)
        self.mod = _cargar_instalador(self.casa, self.raiz)

    def test_registra_el_flujo_desde_la_copia_principal(self):
        esperado = os.path.join(self.raiz, FUENTE)
        self.assertEqual(self.mod.PERIODICOS["flujo"], esperado)

    def test_instala_el_flujo_con_la_raiz_y_sin_launchctl(self):
        cargados = []

        def cargar(etiqueta, ruta):
            cargados.append((etiqueta, ruta))

        with mock.patch.object(self.mod, "_cargar", cargar):
            self.mod.instalar_periodico("com.starseed.flujo", self.mod.PERIODICOS["flujo"])

        destino = os.path.join(self.casa, "Library", "LaunchAgents", "com.starseed.flujo.plist")
        self.assertEqual(cargados, [("com.starseed.flujo", destino)])
        with open(destino, "rb") as f:
            plist = plistlib.load(f)
        self.assertEqual(plist["Label"], "com.starseed.flujo")
        self.assertEqual(plist["WorkingDirectory"], self.raiz)
        self.assertEqual(plist["EnvironmentVariables"]["STARSEED_ROOT"], self.raiz)
        self.assertEqual(plist["ProgramArguments"], [
            PY3,
            os.path.join(self.raiz, "scripts", "puente", "director_flujo.py"),
            "--aplicar",
        ])
        self.assertEqual(plist["StartInterval"], 300)
        self.assertEqual(plist["KeepAlive"], {"SuccessfulExit": False})


if __name__ == "__main__":
    unittest.main()
