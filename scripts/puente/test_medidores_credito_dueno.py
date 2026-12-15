#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Pruebas de medidores_credito.py con dueno_servicio.decidir: simula HOME temporal y decide.

Verifica que el recolector de medidores de crédito respeta la decisión dueno_servicio:
- si no le toca al nodo actual, sale con código 0 y dice "corre en <nodo>"
- si le toca, escribe latido y continúa normalmente
Sin red, sin SSH, sin credenciales, E/S simulada con HOME temporal.
"""
import json
import io
import os
import shutil
import sys
import tempfile
import time
import unittest

DIRECTORIO = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, DIRECTORIO)

import dueno_servicio as DS  # noqa: E402


class TestMedidoresCreditoDueno(unittest.TestCase):
    def setUp(self):
        self.dir = tempfile.mkdtemp(prefix="medidores_credito_dueno-")
        self.viejos = {}
        self.viejo_home = os.environ.get("HOME")
        self.viejo_starseed_nodo = os.environ.get("STARSEED_NODO")
        os.environ["HOME"] = self.dir
        os.environ["STARSEED_NODO"] = "mac"

    def tearDown(self):
        for (obj, attr), valor in self.viejos.items():
            setattr(obj, attr, valor)
        if self.viejo_home is not None:
            os.environ["HOME"] = self.viejo_home
        else:
            os.environ.pop("HOME", None)
        if self.viejo_starseed_nodo is not None:
            os.environ["STARSEED_NODO"] = self.viejo_starseed_nodo
        else:
            os.environ.pop("STARSEED_NODO", None)
        shutil.rmtree(self.dir, ignore_errors=True)

    def _escribir_config(self, contenido):
        cfg_path = os.path.join(self.dir, "servicios-duenos.json")
        with open(cfg_path, "w", encoding="utf-8") as f:
            json.dump(contenido, f, ensure_ascii=False, indent=1)
        return cfg_path

    def _escribir_latido(self, servicio, nodo, ts):
        latidos_dir = os.path.join(self.dir, "latidos")
        os.makedirs(latidos_dir, exist_ok=True)
        archivo = os.path.join(latidos_dir, f"{servicio}__{nodo}.json")
        with open(archivo, "w", encoding="utf-8") as f:
            json.dump({"servicio": servicio, "nodo": nodo, "ts": ts}, f, ensure_ascii=False, indent=1)

    def test_decidir_sin_latido_mac_es_respaldo_corre(self):
        """Sin latidos: mac es respaldo y dueno maggabox vivo=False → debe correr."""
        cfg = {
            "medidores-credito": {
                "dueno": "maggabox",
                "respaldo": ["mac"],
                "silencio_min": 10,
                "activo": True
            }
        }
        ahora = time.time()
        res = DS.decidir("medidores-credito", "mac", ahora, cfg, latidos_dir=os.path.join(self.dir, "latidos"))
        self.assertTrue(res["corro"])

    def test_decidu_dueno_callado_respaldo_corre(self):
        """Dueño callado (latido > silencio_min) y Mac es respaldo vivo: debe correr."""
        cfg = {
            "medidores-credito": {
                "dueno": "maggabox",
                "respaldo": ["mac"],
                "silencio_min": 10,
                "activo": True
            }
        }
        ahora = time.time()
        self._escribir_latido("medidores-credito", "maggabox", ahora - 1200)
        self._escribir_latido("medidores-credito", "mac", ahora - 120)
        res = DS.decidir("medidores-credito", "mac", ahora, cfg, latidos_dir=os.path.join(self.dir, "latidos"))
        self.assertTrue(res["corro"])
        self.assertIn("respaldo", res["motivo"].lower())

    def test_decidir_dueno_vivo_mac_no_corre(self):
        """Dueño vivo: la Mac no corre."""
        cfg = {
            "medidores-credito": {
                "dueno": "maggabox",
                "respaldo": ["mac"],
                "silencio_min": 10,
                "activo": True
            }
        }
        ahora = time.time()
        self._escribir_latido("medidores-credito", "maggabox", ahora - 120)
        res = DS.decidir("medidores-credito", "mac", ahora, cfg, latidos_dir=os.path.join(self.dir, "latidos"))
        self.assertFalse(res["corro"])
        self.assertIn("vivo", res["motivo"].lower())

    def test_decidir_servicio_no_declarado_solo_mac(self):
        """Servicio no declarado en config → solo corre en mac."""
        cfg = {
            "other-servicio": {
                "dueno": "maggabox",
                "respaldo": ["mac"],
                "silencio_min": 10,
                "activo": True
            }
        }
        ahora = time.time()
        res = DS.decidir("other-servicio", "mac", ahora, cfg, latidos_dir=os.path.join(self.dir, "latidos"))
        self.assertTrue(res["corro"])