#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Regresión SUP1220A: las pruebas del puente no llaman a `claude` ni a Cloudroom de verdad.

El 20-12 la autopublicación cortó tres veces seguidas las pruebas del puente a los 45 min y vetó
el commit. En la Mac, durante la corrida, sus hijos eran `claude auth status` (el orquestador al
cargarse) y el `room-cli` real de Cloudroom (`cloud status`, `machine list`, `thread count`…), cada
uno hasta su tope de 5–30 s con la Mac ahogada. En la nube, sin esas herramientas, las 10 032 pruebas
tardan 5 min. El entorno de pruebas pone delante un `claude` y un `room-cli` falsos que fallan al
momento, y `CLOUDROOM_CLI` apunta al falso (cloudroom_config y medio_cloudroom lo miran antes que
`~/.local/bin/room-cli`).
"""
import importlib
import os
import subprocess
import time
import unittest

import sin_red_en_pruebas as SIN_RED


class ClisRealesTapados(unittest.TestCase):
    def setUp(self):
        self.env = SIN_RED.entorno_sin_red()
        self.addCleanup(SIN_RED.limpiar_entorno_sin_red, self.env)

    def _correr(self, orden):
        t0 = time.time()
        r = subprocess.run(orden, env=self.env, capture_output=True, text=True, timeout=15)
        return r, time.time() - t0

    def test_claude_falla_al_momento_con_la_frase(self):
        r, dt = self._correr(["claude", "auth", "status"])
        self.assertNotEqual(r.returncode, 0)
        self.assertIn(SIN_RED.FRASE_CLI_REAL, r.stdout + r.stderr)
        self.assertLess(dt, 5)

    def test_room_cli_del_path_y_cloudroom_cli_son_el_falso(self):
        falso = self.env.get("CLOUDROOM_CLI", "")
        self.assertTrue(falso.startswith(self.env["_SIN_RED_BIN_DIR"]), falso)
        for orden in (["room-cli", "machine", "list", "--json"], [falso, "cloud", "status", "--json"]):
            r, _dt = self._correr(orden)
            self.assertNotEqual(r.returncode, 0)
            self.assertIn(SIN_RED.FRASE_CLI_REAL, r.stdout + r.stderr)

    def test_cloudroom_config_encuentra_el_falso(self):
        viejo = dict(os.environ)
        try:
            os.environ.clear()
            os.environ.update(self.env)
            import cloudroom_config as CC
            importlib.reload(CC)
            self.assertEqual(CC._encontrar_cli(), self.env["CLOUDROOM_CLI"])
        finally:
            os.environ.clear()
            os.environ.update(viejo)
            importlib.reload(CC)


if __name__ == "__main__":
    unittest.main()
