#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Pruebas de BON1201A · autodetección de capas nuevas (Ternary Bonsai 2.5 27B).

Ninguna prueba toca red, Hugging Face, SSH, GitHub, Telegram ni credenciales:
`fetch_json`, la descarga y el canal se inyectan siempre.
"""
import json
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
import capas_renovar as cr  # noqa: E402


class TestNormalizarRepo(unittest.TestCase):
    def test_url_completa_a_id_en_minusculas(self):
        self.assertEqual(
            cr.normalizar_repo("https://huggingface.co/Prism-ML/Ternary-Bonsai-2.5-27B-GGUF"),
            "prism-ml/ternary-bonsai-2.5-27b-gguf")

    def test_id_desnudo_y_barra_final(self):
        self.assertEqual(cr.normalizar_repo("Prism-ML/Ternary-Bonsai-2.5-27B-gguf/"),
                         "prism-ml/ternary-bonsai-2.5-27b-gguf")

    def test_gguf_y_gguf_son_el_mismo_repo(self):
        self.assertEqual(cr.normalizar_repo("prism-ml/Ternary-Bonsai-2.5-27B-GGUF"),
                         cr.normalizar_repo("https://huggingface.co/prism-ml/Ternary-Bonsai-2.5-27B-gguf"))

    def test_no_es_repo_devuelve_none(self):
        for malo in (None, "", "solo-uno", "https://example.com/a/b", "a/b/c"):
            self.assertIsNone(cr.normalizar_repo(malo))


class TestNovedadesReales(unittest.TestCase):
    def test_repo_del_catalogo_no_es_novedad(self):
        config = {"capas": [{"fuente_oficial": "https://huggingface.co/prism-ml/Ternary-Bonsai-2.5-27B-GGUF"}]}
        nuevas = [{"repo": "prism-ml/Ternary-Bonsai-2.5-27B-gguf", "fuente_oficial": "x"}]
        self.assertEqual(cr.novedades_reales(nuevas, {}, config), [])

    def test_repo_visto_en_el_estado_no_es_novedad(self):
        estado = {"vistas": ["prism-ml/ternary-bonsai-2.5-27b-mlx-2bit"]}
        nuevas = [{"repo": "prism-ml/Ternary-Bonsai-2.5-27B-mlx-2bit"}]
        self.assertEqual(cr.novedades_reales(nuevas, estado, {"capas": []}), [])

    def test_nueva_de_verdad_pasa_y_no_se_duplica(self):
        nuevas = [{"repo": "prism-ml/Ternary-Bonsai-2.5-27B-GGUF"},
                  {"repo": "prism-ml/ternary-bonsai-2.5-27b-gguf"}]
        salida = cr.novedades_reales(nuevas, {}, {"capas": []})
        self.assertEqual([n["repo"] for n in salida], ["prism-ml/Ternary-Bonsai-2.5-27B-GGUF"])


class TestProponerMedios(unittest.TestCase):
    def test_cabe_segun_ram_libre_de_cada_neurona(self):
        capas = [{"id": "c27", "modelo": "Bonsai 2.5 27B", "ram_minima_gb": 8}]
        nodos = [{"nodoId": "mac", "medio": "mac", "ramLibreMb": 12000},
                 {"nodoId": "maggabox", "medio": "linux", "ramLibreMb": 4096}]
        prop = cr.proponer_medios(capas, nodos)
        self.assertEqual(len(prop), 1)
        cabe = {n["nodoId"] for n in prop[0]["cabe_en"]}
        self.assertEqual(cabe, {"mac"})
        self.assertFalse(prop[0]["sin_sitio"])

    def test_sin_neurona_que_cabe_lo_marca(self):
        capas = [{"id": "c27", "ram_minima_gb": 8}]
        nodos = [{"nodoId": "a1", "medio": "nube", "ramLibreMb": 2048}]
        prop = cr.proponer_medios(capas, nodos)
        self.assertEqual(prop[0]["cabe_en"], [])
        self.assertTrue(prop[0]["sin_sitio"])

    def test_usa_ram_min_mb_si_no_hay_gb(self):
        capas = [{"id": "vieja", "ram_min_mb": 2048}]
        nodos = [{"nodoId": "mac", "medio": "mac", "ramLibreMb": 4096}]
        prop = cr.proponer_medios(capas, nodos)
        self.assertEqual(prop[0]["ram_min_gb"], 2.0)
        self.assertEqual(prop[0]["cabe_en"][0]["nodoId"], "mac")


class TestEstadoYPublicar(unittest.TestCase):
    def test_estado_vacio_si_no_existe(self):
        with tempfile.TemporaryDirectory() as td:
            self.assertEqual(cr.cargar_estado(Path(td) / "no.json"), {})

    def test_guardar_y_cargar_estado(self):
        with tempfile.TemporaryDirectory() as td:
            ruta = Path(td) / "capas-estado.json"
            cr.guardar_estado({"vistas": ["a/b"], "actualizado": "hoy"}, ruta)
            self.assertEqual(json.loads(ruta.read_text())["vistas"], ["a/b"])
            self.assertEqual(cr.cargar_estado(ruta)["vistas"], ["a/b"])

    def test_publicar_novedades_solo_llama_al_canal_con_novedades(self):
        capturado = []
        estado = cr.publicar_novedades([{"repo": "a/b", "lastModified": "2026-11-24"}],
                                       publicar=lambda texto, **kw: capturado.append((texto, kw)))
        self.assertEqual(estado, "avisado")
        self.assertIn("a/b", capturado[0][0])
        self.assertEqual(capturado[0][1].get("tipo"), "aviso")

    def test_publicar_novedades_sin_novedades_no_publica(self):
        llamadas = []
        self.assertEqual(cr.publicar_novedades([], publicar=lambda *a, **k: llamadas.append(a)), "sin-novedades")
        self.assertEqual(llamadas, [])


class TestCatalogo(unittest.TestCase):
    def setUp(self):
        self.config = cr.cargar_config()

    def _capa(self, cid):
        return next((c for c in self.config["capas"] if c.get("id") == cid), None)

    def test_capas_2_5_presentes(self):
        for cid in ("ternary-bonsai2.5-27b", "ternary-bonsai2.5-27b-mlx"):
            capa = self._capa(cid) or {}
            self.assertIsNotNone(self._capa(cid), cid)
            self.assertEqual(capa["version"], "2.5 (2026-11-24)")
            self.assertEqual(capa["medios"], ["servidor"])
            self.assertEqual(capa["ram_minima_gb"], 8)

    def test_la_2_queda_sustituida_pero_no_borrada(self):
        capa = self._capa("ternary-bonsai2-27b") or {}
        self.assertIsNotNone(self._capa("ternary-bonsai2-27b"))
        self.assertEqual(capa["sustituida_por"], "ternary-bonsai2.5-27b")

    def test_las_2_5_ya_no_se_detectan_como_nuevas(self):
        nuevas = [{"repo": "prism-ml/Ternary-Bonsai-2.5-27B-gguf"},
                  {"repo": "prism-ml/Ternary-Bonsai-2.5-27B-mlx-2bit"}]
        self.assertEqual(cr.novedades_reales(nuevas, {}, self.config), [])


class TestProgramado(unittest.TestCase):
    def test_guarda_estado_y_publica_solo_novedades(self):
        config = {"capas": [{"id": "y", "fuente_oficial": "https://huggingface.co/prism-ml/Ternary-Bonsai-2.5-27B-GGUF"}]}
        nuevas = [{"repo": "prism-ml/Ternary-Bonsai-2.5-27B-gguf"},
                  {"repo": "prism-ml/Otro-Nuevo-gguf", "lastModified": "2026-11-24"}]
        guardado = {}
        publicado = []
        res = cr.ejecutar_programado(
            config, {"vistas": []}, nuevas,
            [{"nodoId": "mac", "medio": "mac", "ramLibreMb": 12000}],
            publicar=lambda texto, **kw: publicado.append(texto),
            guardar=lambda e: guardado.update(e))
        self.assertEqual([n["repo"] for n in res["novedades"]], ["prism-ml/Otro-Nuevo-gguf"])
        self.assertIn("Otro-Nuevo-gguf", publicado[0])
        self.assertNotIn("Ternary-Bonsai-2.5-27B-gguf", publicado[0])
        self.assertIn("prism-ml/otro-nuevo-gguf", guardado["vistas"])
        self.assertTrue(any(p["id"] == "y" and p["cabe_en"] for p in res["propuestas"]))


if __name__ == "__main__":
    unittest.main()