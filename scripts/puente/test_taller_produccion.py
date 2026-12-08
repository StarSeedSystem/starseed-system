#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Pruebas puras de la etapa de montaje (08) de taller_produccion.py.

Todo inyectado: sistema de archivos temporal, sin red, sin ffmpeg real.
"""

import json
import os
import sys
import tempfile
import unittest
from unittest.mock import patch

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import taller_produccion as TP


class TestMontajePuro(unittest.TestCase):

    def test_requiere_intro_umbral_60s(self):
        self.assertTrue(TP.requiere_intro(60))
        self.assertTrue(TP.requiere_intro(120))
        self.assertFalse(TP.requiere_intro(59))
        self.assertFalse(TP.requiere_intro(0))
        self.assertFalse(TP.requiere_intro(None))
        self.assertFalse(TP.requiere_intro(""))

    def test_intro_disponible_sin_archivo(self):
        with patch.object(TP, "os") as mock_os:
            mock_os.path.exists.return_value = False
            self.assertIsNone(TP.intro_disponible())

    def test_argv_concat_sin_intro(self):
        argv, lineas = TP.argv_concat(["a.mp4", "b.mp4"], "out.mp4")
        self.assertEqual(argv[0], "ffmpeg")
        self.assertIn("-f", argv)
        self.assertIn("concat", argv)
        self.assertIn("-i", argv)
        self.assertEqual(argv[argv.index("-i") + 1], "-")
        self.assertEqual(lineas, "file 'a.mp4'\nfile 'b.mp4'\n")
        self.assertIn("out.mp4", argv)

    def test_argv_concat_con_intro_al_frente(self):
        argv, lineas = TP.argv_concat(["esc01.mp4"], "bloque.mp4", intro="intro.mp4")
        self.assertEqual(lineas, "file 'intro.mp4'\nfile 'esc01.mp4'\n")

    def test_argv_encuadra_9x16(self):
        argv = TP.argv_encuadra_9x16("entrada.mp4", "salida_9x16.mp4")
        self.assertEqual(argv[-1], "salida_9x16.mp4")
        self.assertIn("-vf", argv)
        vf = argv[argv.index("-vf") + 1]
        self.assertIn("scale=1080:1920", vf)
        self.assertIn("pad=1080:1920", vf)
        self.assertIn("fps=30", vf)

    def test_validar_montaje(self):
        man_ok = {
            "bloques": [{"id": "B01", "titulo": "Bloque 1", "escenas": [{"escena": "esc01"}], "duracion_s": 120}],
            "capsulas_9x16": [{"id": "C01"}, {"id": "C02"}, {"id": "C03"}],
        }
        self.assertTrue(TP.validar("montaje", man_ok))
        self.assertFalse(TP.validar("montaje", {"bloques": [{}], "capsulas_9x16": [{"id": "C01"}]}))
        self.assertFalse(TP.validar("montaje", {"bloques": [], "capsulas_9x16": [{}, {}, {}]}))
        self.assertFalse(TP.validar("montaje", None))

    def test_animaticas_de_vacia(self):
        with tempfile.TemporaryDirectory() as d:
            with patch.object(TP, "TALLER", d):
                self.assertEqual(TP.animaticas_de("PAZ1202", 3), {})

    def test_animaticas_de_lee_mp4(self):
        with tempfile.TemporaryDirectory() as d:
            anim = os.path.join(d, "PAZ1202", "03", "04", "material", "animaticas")
            os.makedirs(anim)
            open(os.path.join(anim, "esc01.mp4"), "w").close()
            open(os.path.join(anim, "esc02.txt"), "w").close()
            with patch.object(TP, "TALLER", d):
                res = TP.animaticas_de("PAZ1202", 3)
                self.assertEqual(set(res), {"esc01"})
                self.assertTrue(res["esc01"].endswith("esc01.mp4"))


if __name__ == "__main__":
    unittest.main()
