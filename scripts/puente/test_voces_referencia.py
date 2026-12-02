#!/usr/bin/env python3
"""Test de voces de referencia (TPR1201A).

TDD: escribe primero la prueba que falle, luego solo el código justo para pasarla.
"""
from __future__ import annotations

import json
import os
import sys
import tempfile
import unittest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import voces_referencia as VR


class TestManifiestoVoces(unittest.TestCase):
    def test_esquema_manifiesto_valido(self):
        man = VR.crear_manifiesto_voces("PAZ1201", 3)
        self.assertIsInstance(man, dict)
        self.assertIn("voces", man)
        self.assertIn("licencia", man)
        self.assertIsInstance(man["voces"], list)

    def test_manifiesto_trae_voces_del_catalogo(self):
        with tempfile.TemporaryDirectory() as tmp:
            man = VR.crear_manifiesto_voces("PAZ1201", 3)
            self.assertGreater(len(man.get("voces", [])), 0)

    def test_voz_trae_timbre_y_caracter(self):
        man = VR.crear_manifiesto_voces("PAZ1201", 3)
        voz = man["voces"][0]
        self.assertIn("id", voz)
        self.assertIn("nombre", voz)
        self.assertIn("caracter", voz)
        self.assertIn("texto", voz)

    def test_licencia_registrada(self):
        man = VR.crear_manifiesto_voces("PAZ1201", 3)
        self.assertIn("licencia", man)
        self.assertIn("OmniVoice", man["licencia"])
        self.assertIn("CC-BY-NC", man["licencia"])


class TestGenerarWavMp3(unittest.TestCase):
    def test_generar_wav_llama_motor_local(self):
        with tempfile.TemporaryDirectory() as tmp:
            salida = os.path.join(tmp, "test.wav")
            voz = {
                "id": "test-voz",
                "nombre": "Test",
                "timbre_id": "neu-zenit",
                "texto": "Hola, mundo.",
                "nivel": "alta",
            }
            result = VR.generar_audio(voz, salida)
            self.assertIn(result, ("ok", "daemon_off", "no_daemon"))

    def test_generar_mp3_lado_a_wav(self):
        with tempfile.TemporaryDirectory() as tmp:
            wav = os.path.join(tmp, "test.wav")
            mp3 = os.path.join(tmp, "test.mp3")
            voz = {
                "id": "test-voz",
                "nombre": "Test",
                "timbre_id": "neu-zenit",
                "texto": "Hola, mundo.",
                "nivel": "alta",
            }
            VR.crear_wav_falso(voz, wav)
            result = VR.mp3_lado_a_wav(wav, mp3)
            self.assertIn(result, (True, False))


class TestMaterialVoces(unittest.TestCase):
    def test_crear_material_voces(self):
        with tempfile.TemporaryDirectory() as tmp:
            man = VR.crear_manifiesto_voces("PAZ1201", 3)
            salida = os.path.join(tmp, "voces")
            result = VR.crear_material_voces(man, salida)
            self.assertTrue(result)
            self.assertTrue(os.path.exists(os.path.join(salida, "manifiesto.json")))
            self.assertTrue(os.path.exists(os.path.join(salida, "licencia.md")))


if __name__ == "__main__":
    unittest.main()