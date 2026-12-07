"""Pruebas de capacidades_nodos (NOD1206B): catálogo de herramientas por nodo con dobles."""
from __future__ import annotations

import json
import os
import tempfile
import time
import unittest
from unittest import mock

import capacidades_nodos as CN


class Caducidad(unittest.TestCase):
    def test_fresco_dentro_de_6h(self):
        ahora = 1_000_000.0
        datos = {"timestamp": ahora - 1000, "nodos": {}}
        self.assertTrue(CN.es_fresco(datos, ahora=ahora))

    def test_caducado_despues_de_6h(self):
        ahora = 1_000_000.0
        datos = {"timestamp": ahora - (6 * 3600 + 1), "nodos": {}}
        self.assertFalse(CN.es_fresco(datos, ahora=ahora))

    def test_sin_timestamp_no_es_fresco(self):
        self.assertFalse(CN.es_fresco({}, ahora=1_000_000.0))


class SondeoYGuardado(unittest.TestCase):
    def test_guarda_en_ruta_indicada_con_dobles(self):
        with tempfile.TemporaryDirectory() as d:
            ruta = os.path.join(d, "espacios", "capacidades.json")
            with mock.patch.object(CN, "_sondear_nodo", side_effect=lambda n, remoto_fn=None: {
                "mac": {"alcanzable": True, "blender": "5.2.3", "blender_path": "/bin/blender", "ffmpeg": "7.0", "ffmpeg_path": "/bin/ffmpeg",
                        "venv_estudio": {"existe": True, "manim": "0.18", "librosa": "0.10"}, "acestep": True, "acestep_path": "/bin/acestep",
                        "claude": True, "gemini": True, "nucleos": 8, "ram_mb": 16384, "disco_libre_mb": 100000},
                "maggabox": {"alcanzable": True, "blender": "5.2.3", "blender_path": "~/blender", "ffmpeg": None, "ffmpeg_path": None,
                             "venv_estudio": {"existe": False, "manim": None, "librosa": None}, "acestep": False, "acestep_path": None,
                             "claude": False, "gemini": False, "nucleos": 4, "ram_mb": 8192, "disco_libre_mb": 3000},
                "a1": {"alcanzable": True, "blender": None, "blender_path": None, "ffmpeg": "6.1", "ffmpeg_path": "/usr/bin/ffmpeg",
                       "venv_estudio": {"existe": True, "manim": "0.19", "librosa": None}, "acestep": True, "acestep_path": "/usr/bin/acestep",
                       "claude": True, "gemini": True, "nucleos": 8, "ram_mb": 65536, "disco_libre_mb": 200000},
            }.get(n, {"alcanzable": False})):
                datos = CN.sondear_y_guardar(ruta=ruta, ahora=1_234.5)
            self.assertTrue(os.path.exists(ruta))
            with open(ruta, encoding="utf-8") as f:
                guardado = json.load(f)
            self.assertEqual(guardado["timestamp"], 1_234.5)
            self.assertIn("nodos", guardado)
            self.assertTrue(guardado["nodos"]["mac"]["alcanzable"])
            self.assertEqual(datos["nodos"]["maggabox"]["nucleos"], 4)

    def test_cargar_si_fresco_devuelve_none_si_caduca(self):
        with tempfile.TemporaryDirectory() as d:
            ruta = os.path.join(d, "capacidades.json")
            os.makedirs(os.path.dirname(ruta), exist_ok=True)
            viejo = {"timestamp": time.time() - (7 * 3600), "nodos": {"mac": {"alcanzable": True}}}
            with open(ruta, "w", encoding="utf-8") as f:
                json.dump(viejo, f)
            self.assertIsNone(CN.cargar_si_fresco(ruta=ruta, ahora=time.time()))
            nuevo = {"timestamp": time.time() - 10, "nodos": {"mac": {"alcanzable": True}}}
            with open(ruta, "w", encoding="utf-8") as f:
                json.dump(nuevo, f)
            self.assertIsNotNone(CN.cargar_si_fresco(ruta=ruta, ahora=time.time()))


class FiltrarYPedir(unittest.TestCase):
    def test_filtra_por_necesita_y_ordena_por_carga(self):
        caps = {
            "timestamp": time.time(),
            "nodos": {
                "mac": {"alcanzable": True, "blender": "5.2.3", "ffmpeg": "7.0", "venv_estudio": {"existe": True, "manim": "0.18", "librosa": "0.10"}, "acestep": True, "claude": True, "gemini": True, "nucleos": 8, "ram_mb": 16384, "disco_libre_mb": 100000, "carga": 5.0},
                "maggabox": {"alcanzable": True, "blender": "5.2.3", "ffmpeg": None, "venv_estudio": {"existe": False, "manim": None, "librosa": None}, "acestep": False, "claude": False, "gemini": False, "nucleos": 4, "ram_mb": 8192, "disco_libre_mb": 3000, "carga": 0.2},
                "a1": {"alcanzable": True, "blender": None, "ffmpeg": "6.1", "venv_estudio": {"existe": True, "manim": "0.19", "librosa": None}, "acestep": True, "claude": True, "gemini": True, "nucleos": 8, "ram_mb": 65536, "disco_libre_mb": 200000, "carga": 1.0},
            }
        }
        orden = CN.nodos_con_herramienta(caps, ["blender"], medidas_carga={"mac": 5.0, "maggabox": 0.2, "a1": 1.0})
        self.assertEqual([n for n, _ in orden], ["maggabox", "mac"])

    def test_sin_nodo_devuelve_sin_nodo_con_motivo(self):
        caps = {
            "timestamp": time.time(),
            "nodos": {
                "mac": {"alcanzable": True, "blender": None, "ffmpeg": "7.0", "venv_estudio": {"existe": False}, "acestep": False, "claude": False, "gemini": False, "nucleos": 8, "ram_mb": 16384, "disco_libre_mb": 100000},
                "maggabox": {"alcanzable": True, "blender": None, "ffmpeg": None, "venv_estudio": {"existe": False}, "acestep": False, "claude": False, "gemini": False, "nucleos": 4, "ram_mb": 8192, "disco_libre_mb": 3000},
                "a1": {"alcanzable": True, "blender": None, "ffmpeg": "6.1", "venv_estudio": {"existe": False}, "acestep": False, "claude": False, "gemini": False, "nucleos": 8, "ram_mb": 65536, "disco_libre_mb": 200000},
            }
        }
        res = CN.filtrar_pedido(caps, necesita=["blender"], medidas_carga={})
        self.assertEqual(res["estado"], "sin_nodo")
        self.assertIn("blender", res["motivo"].lower())
        self.assertIn("orden", res)


if __name__ == "__main__":
    unittest.main()
