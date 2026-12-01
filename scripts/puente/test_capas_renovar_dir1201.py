#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Pruebas de BON1201A (direccion-1201m) sobre capas_renovar.py.

Cubren la autodetección de capas nuevas que funcione sola:
  · comparación normalizada (id en minúsculas, con o sin https://huggingface.co/)
    para que Ternary Bonsai 2.5 27B no salga «nuevo» si ya está catalogado y
    GGUF/gguf no se traten como repos distintos;
  · el modo --programado (guarda estado, publica SOLO novedades reales y propone
    medios por RAM sin descargar);
  · el catálogo config/capas-astraura.json con las capas 2.5 y la 2-27B sustituida.

Ninguna prueba toca red, Hugging Face, SSH, GitHub, Telegram ni credenciales:
`fetch_json` y la descarga se simulan con getters falsos.
"""
import json
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
import capas_renovar as cr  # noqa: E402

RAIZ = Path(__file__).parents[2]


class TestRepoId(unittest.TestCase):
    def test_normaliza_prefijo_y_mayusculas(self):
        self.assertEqual(cr._repo_id("https://huggingface.co/Prism-ML/Ternary-Bonsai-2-4B-GGUF"),
                         "prism-ml/ternary-bonsai-2-4b-gguf")
        self.assertEqual(cr._repo_id("prism-ml/Ternary-Bonsai-2-4B-gguf"),
                         "prism-ml/ternary-bonsai-2-4b-gguf")
        self.assertEqual(cr._repo_id("https://huggingface.co/prism-ml/Ternary-Bonsai-2-4B-gguf/"),
                         "prism-ml/ternary-bonsai-2-4b-gguf")

    def test_no_toca_fuentes_ajenas(self):
        self.assertEqual(cr._repo_id("https://github.com/JustVugg/colibri"),
                         "https://github.com/justvugg/colibri")
        self.assertEqual(cr._repo_id(""), "")


class TestDetectarNuevasNormalizado(unittest.TestCase):
    def _getter(self, url):
        if "author=prism-ml" in url:
            return [
                {"id": "prism-ml/Ternary-Bonsai-2-4B-gguf"},
                {"id": "prism-ml/Ternary-Bonsai-2.5-27B-GGUF"},
                {"id": "prism-ml/Ternary-Bonsai-9-otra-nueva-gguf"},
            ]
        if "/models/prism-ml/Ternary-Bonsai-9-otra-nueva-gguf" in url:
            return {"lastModified": "2026-11-24"}
        return {}

    def test_gguf_mayusculas_no_es_nuevo(self):
        config = {"capas": [{"fuente_oficial": "https://huggingface.co/prism-ml/Ternary-Bonsai-2-4B-gguf"}]}
        repos = [n["repo"] for n in cr.detectar_nuevas(config, getter=self._getter)]
        self.assertNotIn("prism-ml/Ternary-Bonsai-2-4B-gguf", repos)

    def test_25_catalogada_no_es_nueva(self):
        config = {"capas": [{"fuente_oficial": "https://huggingface.co/prism-ml/Ternary-Bonsai-2.5-27B-GGUF"}]}
        repos = [n["repo"] for n in cr.detectar_nuevas(config, getter=self._getter)]
        self.assertNotIn("prism-ml/Ternary-Bonsai-2.5-27B-GGUF", repos)
        self.assertIn("prism-ml/Ternary-Bonsai-9-otra-nueva-gguf", repos)

    def test_sin_prefijo_tambien_casa(self):
        config = {"capas": [{"fuente_oficial": "prism-ml/Ternary-Bonsai-2-4B-gguf"}]}
        repos = [n["repo"] for n in cr.detectar_nuevas(config, getter=self._getter)]
        self.assertNotIn("prism-ml/Ternary-Bonsai-2-4B-gguf", repos)


class TestProponerMedios(unittest.TestCase):
    def test_27b_solo_cabe_en_servidor(self):
        neuronas = cr.neuronas_conocidas()
        capa = {"id": "x", "ram_minima_gb": 8}
        self.assertEqual(cr.proponer_medios(capa, neuronas), ["servidor", "nativo"])

    def test_2b_cabe_en_todos(self):
        capa = {"id": "y", "ram_min_mb": 512}
        self.assertEqual(cr.proponer_medios(capa, cr.neuronas_conocidas()),
                         ["servidor", "nativo", "pwa"])

    def test_sin_ram_no_propone(self):
        self.assertEqual(cr.proponer_medios({"id": "z"}, cr.neuronas_conocidas()), [])

    def test_neuronas_conocidas_es_lista_nueva(self):
        a = cr.neuronas_conocidas()
        a.append({"id": "inventada"})
        self.assertNotIn("inventada", [n["id"] for n in cr.neuronas_conocidas()])


class TestEjecutarProgramado(unittest.TestCase):
    def _config(self):
        return {"capas": [
            {"id": "ya", "fuente_oficial": "https://huggingface.co/prism-ml/Ternary-Bonsai-2-4B-gguf",
             "ram_min_mb": 2560},
            {"id": "pesada", "fuente_oficial": "https://huggingface.co/prism-ml/Ternary-Bonsai-2.5-27B-GGUF",
             "ram_minima_gb": 8},
        ]}

    def _getter(self, url):
        if "author=prism-ml" in url:
            return [
                {"id": "prism-ml/Ternary-Bonsai-2-4B-gguf"},
                {"id": "prism-ml/Ternary-Bonsai-9-otra-nueva-gguf"},
            ]
        if "/models/prism-ml/Ternary-Bonsai-9-otra-nueva-gguf" in url:
            return {"lastModified": "2026-11-24"}
        return {}

    def test_guarda_publica_y_propone_sin_descargar(self):
        guardados = []
        publicados = []
        urls = []

        def getter(url):
            urls.append(url)
            return self._getter(url)

        res = cr.ejecutar_programado(
            self._config(), getter=getter,
            neuronas=cr.neuronas_conocidas(),
            decir=publicados.append, guardar=guardados.append)

        self.assertEqual(res["publicadas"], 1)
        self.assertEqual(len(publicados), 1)
        self.assertIn("Ternary-Bonsai-9-otra-nueva-gguf", publicados[0])
        self.assertEqual(len(guardados), 1)
        self.assertEqual([n["repo"] for n in guardados[0]["nuevas"]],
                         ["prism-ml/Ternary-Bonsai-9-otra-nueva-gguf"])
        self.assertTrue(any(p["id"] == "pesada" for p in guardados[0]["propuestas"]))
        self.assertFalse(any("/resolve/" in u for u in urls))

    def test_sin_novedades_no_publica(self):
        publicados = []
        config = {"capas": [{"id": "ya",
                             "fuente_oficial": "https://huggingface.co/prism-ml/Ternary-Bonsai-2-4B-gguf"}]}

        def solo_existentes(url):
            if "author=prism-ml" in url:
                return [{"id": "prism-ml/Ternary-Bonsai-2-4B-gguf"}]
            return {}

        res = cr.ejecutar_programado(config, getter=solo_existentes,
                                     decir=publicados.append, guardar=lambda e: None)
        self.assertEqual(res["publicadas"], 0)
        self.assertEqual(publicados, [])


class TestConfigCatalogo(unittest.TestCase):
    def setUp(self):
        self.config = json.loads((RAIZ / "config" / "capas-astraura.json").read_text(encoding="utf-8"))
        self.ids = {c["id"]: c for c in self.config["capas"]}

    def test_capas_25_presentes(self):
        for cid in ("ternary-bonsai2.5-27b", "ternary-bonsai2.5-27b-mlx"):
            capa = self.ids[cid]
            self.assertEqual(capa["version"], "2.5 (2026-11-24)")
            self.assertEqual(capa["medios"], ["servidor"])
            self.assertEqual(capa["ram_minima_gb"], 8)

    def test_2_27b_sustituida_no_borrada(self):
        capa = self.ids["ternary-bonsai2-27b"]
        self.assertEqual(capa.get("sustituida_por"), "ternary-bonsai2.5-27b")


if __name__ == "__main__":
    unittest.main()