#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Pruebas de estado_direccion_publico.py: lista blanca, recortes, intervalo, sin archivos → nulos."""
import json
import os
import sys
import tempfile
import time
import unittest
from pathlib import Path
from unittest import mock

DIR = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, DIR)

import estado_direccion_publico as EDP  # noqa: E402


T0 = 1_800_000_000.0  # 2027-01-15T08:00:00Z
T0_ISO = "2027-01-15T08:00:00Z"
T0_MENOS_12H = "2027-01-14T20:00:00Z"
T0_MENOS_36H = "2027-01-13T20:00:00Z"


def _progreso_ejemplo():
    return {
        "TG1": {"estado": "en_curso", "t_inicio": T0_ISO},
        "TG2": {"estado": "pendiente"},
        "TG3": {"estado": "commit", "t_fin": T0_MENOS_12H},
        "TG4": {"estado": "integrada", "t_fin": T0_MENOS_36H},
        "TG5": {"estado": "bloqueada"},
        "TG6": {"estado": "fallo_tsc"},
        "TG7": {"estado": "rechazada"},
        "TG8": {"estado": "publicada", "t_fin": T0_MENOS_12H},
        "TG9": {"estado": "commit", "t_fin": T0_MENOS_36H},
        "invalido": "no-es-dict",
    }


def _autopublicar_ejemplo():
    return {
        "fase": "ci",
        "detalle": "Esperando CI de GitHub Actions (run 12345) · commit abcdef12",
        "sha": "abcdef1234567890",
        "pendientes": 3,
    }


def _pruebas_ejemplo():
    return {
        "numero": 42,
        "version": "0.5.1-prueba.42",
        "estado": "en-curso",
        "plataformas": [
            {"id": "escritorio", "estado": "compilando"},
            {"id": "android", "estado": "en-cola"},
        ],
    }


class TestResumen(unittest.TestCase):
    def test_resumen_estructura_completa(self):
        prog = _progreso_ejemplo()
        auto = _autopublicar_ejemplo()
        pruebas = _pruebas_ejemplo()
        r = EDP.resumen(prog, auto, pruebas, T0)
        self.assertEqual(r["v"], 1)
        self.assertIn("t", r)
        self.assertIn("enjambre", r)
        self.assertIn("publicacion", r)
        self.assertIn("pruebas", r)
        self.assertIn("mac", r)

    def test_enjambre_contadores(self):
        prog = _progreso_ejemplo()
        r = EDP.resumen(prog, {}, {}, T0)
        e = r["enjambre"]
        self.assertEqual(e["en_curso"], 1)
        self.assertEqual(e["pendientes"], 1)
        self.assertEqual(e["integradas_24h"], 2)  # TG3 y TG8 dentro de 24h
        self.assertEqual(e["bloqueantes"], 3)  # TG5, TG6, TG7
        self.assertEqual(len(e["ultimas"]), 8)  # máximo 8

    def test_publicacion_recorta_detalle_y_sha8(self):
        auto = _autopublicar_ejemplo()
        r = EDP.resumen({}, auto, {}, T0)
        p = r["publicacion"]
        self.assertEqual(p["fase"], "ci")
        self.assertLessEqual(len(p["detalle"]), 120)
        self.assertEqual(p["sha8"], "abcdef12")
        self.assertEqual(p["pendientes"], 3)

    def test_pruebas_estructura(self):
        pruebas = _pruebas_ejemplo()
        r = EDP.resumen({}, {}, pruebas, T0)
        pr = r["pruebas"]
        self.assertEqual(pr["numero"], 42)
        self.assertEqual(pr["version"], "0.5.1-prueba.42")
        self.assertEqual(pr["estado"], "en-curso")
        self.assertEqual(len(pr["plataformas"]), 2)

    def test_mac_datos_numericos(self):
        r = EDP.resumen({}, {}, {}, T0)
        m = r["mac"]
        self.assertIsInstance(m["disco_gb"], float)
        self.assertIsInstance(m["ram_libre_mb"], int)
        self.assertGreaterEqual(m["disco_gb"], 0.0)
        self.assertGreaterEqual(m["ram_libre_mb"], 0)


class TestSeguro(unittest.TestCase):
    def test_lista_blanca_solo_campos_permitidos(self):
        r = EDP.resumen(_progreso_ejemplo(), _autopublicar_ejemplo(), _pruebas_ejemplo(), T0)
        # Añadir campo extra que NO debe pasar
        r["extra"] = "no-debe-aparecer"
        r["enjambre"]["extra"] = "tampoco"
        seguro = EDP.seguro(r)
        self.assertNotIn("extra", seguro)
        self.assertNotIn("extra", seguro.get("enjambre", {}))
        # Solo campos permitidos
        for k in seguro:
            self.assertIn(k, EDP.CAMPOS_PERMITIDOS)

    def test_recorta_textos_largos(self):
        auto = {"fase": "x" * 100, "detalle": "y" * 500, "sha": "z" * 50, "pendientes": 1}
        r = EDP.resumen({}, auto, {}, T0)
        seguro = EDP.seguro(r)
        self.assertLessEqual(len(seguro["publicacion"]["fase"]), 40)
        self.assertLessEqual(len(seguro["publicacion"]["detalle"]), 120)
        self.assertLessEqual(len(seguro["publicacion"]["sha8"]), 8)

    def test_sin_archivos_devuelve_estructura_con_nulos(self):
        """Si no hay archivos de entrada, el resumen tiene ceros/listas vacías, no falla."""
        r = EDP.resumen({}, {}, {}, T0)
        seguro = EDP.seguro(r)
        self.assertEqual(seguro["v"], 1)
        self.assertIn("t", seguro)
        self.assertEqual(seguro["enjambre"]["en_curso"], 0)
        self.assertEqual(seguro["enjambre"]["pendientes"], 0)
        self.assertEqual(seguro["enjambre"]["integradas_24h"], 0)
        self.assertEqual(seguro["enjambre"]["bloqueantes"], 0)
        self.assertEqual(seguro["enjambre"]["ultimas"], [])
        self.assertEqual(seguro["publicacion"]["fase"], "desconocida")
        self.assertEqual(seguro["publicacion"]["detalle"], "")
        self.assertEqual(seguro["publicacion"]["sha8"], "")
        self.assertEqual(seguro["publicacion"]["pendientes"], 0)
        self.assertEqual(seguro["pruebas"]["numero"], 0)
        self.assertEqual(seguro["pruebas"]["version"], "")
        self.assertEqual(seguro["pruebas"]["estado"], "desconocido")
        self.assertEqual(seguro["pruebas"]["plataformas"], [])
        self.assertIsInstance(seguro["mac"]["disco_gb"], float)
        self.assertIsInstance(seguro["mac"]["ram_libre_mb"], int)

    def test_entradas_no_dict_en_progreso_se_ignoran(self):
        prog = {"A": {"estado": "en_curso"}, "B": "no-es-dict", "C": None, "D": 123}
        r = EDP.resumen(prog, {}, {}, T0)
        self.assertEqual(r["enjambre"]["en_curso"], 1)
        self.assertEqual(r["enjambre"]["pendientes"], 0)

    def test_ultimas_máximo_8_ordenadas_por_id(self):
        prog = {f"T{i:02d}": {"estado": "commit"} for i in range(15)}
        r = EDP.resumen(prog, {}, {}, T0)
        self.assertEqual(len(r["enjambre"]["ultimas"]), 8)
        ids = [u["id"] for u in r["enjambre"]["ultimas"]]
        self.assertEqual(ids, sorted(ids)[-8:])


class TestIntervaloPublicacion(unittest.TestCase):
    def test_debe_publicar_si_no_hay_marca(self):
        with tempfile.TemporaryDirectory() as tmp:
            with mock.patch.object(EDP, "MARCA_PATH", Path(tmp) / "estado-publico.json"):
                self.assertTrue(EDP._debe_publicar())

    def test_no_publica_si_paso_menos_de_5_min(self):
        with tempfile.TemporaryDirectory() as tmp:
            marca = Path(tmp) / "estado-publico.json"
            with mock.patch.object(EDP, "MARCA_PATH", marca):
                marca.write_text(json.dumps({"ultimo": time.time()}))
                self.assertFalse(EDP._debe_publicar())

    def test_publica_si_paso_mas_de_5_min(self):
        with tempfile.TemporaryDirectory() as tmp:
            marca = Path(tmp) / "estado-publico.json"
            with mock.patch.object(EDP, "MARCA_PATH", marca):
                marca.write_text(json.dumps({"ultimo": time.time() - 6 * 60}))
                self.assertTrue(EDP._debe_publicar())


class TestLeerFuentes(unittest.TestCase):
    def test_leer_progreso_archivo_inexistente(self):
        with tempfile.TemporaryDirectory() as tmp:
            raiz = Path(tmp)
            prog = EDP._leer_progreso(raiz)
            self.assertEqual(prog, {})

    def test_leer_progreso_json_invalido(self):
        with tempfile.TemporaryDirectory() as tmp:
            raiz = Path(tmp)
            (raiz / "starseed_memory_root" / "olas").mkdir(parents=True)
            (raiz / "starseed_memory_root" / "olas" / "progreso.json").write_text("no-es-json")
            prog = EDP._leer_progreso(raiz)
            self.assertEqual(prog, {})


if __name__ == "__main__":
    import unittest
    unittest.main()