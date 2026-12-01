# -*- coding: utf-8 -*-
"""Pruebas sin red de PRO1130F (DAV1201): la capa produccion-starseed como fuente del cerebro
(CER1201Sa) y almacén de la Biblioteca, y el contexto de producción que recibe un agente.
"""
import json
import os
import sys
import tempfile
import unittest

DIRECTORIO = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, DIRECTORIO)

import cerebro_fuentes_sync as M  # noqa: E402
import contexto_agente as C  # noqa: E402

CATEGORIA = "1 · Películas y ensayos"
PROYECTO = "#3 · Tráiler"
ETAPA = "01 Guion"


def escribir(ruta, texto):
    os.makedirs(os.path.dirname(ruta), exist_ok=True)
    with open(ruta, "w", encoding="utf-8") as f:
        f.write(texto)


def mundo(tmp):
    """Capa de la Maggabox con capa.json y un entregable en la etapa 01."""
    capa = {"categorias": [{"id": "1", "nombre": CATEGORIA, "proyectos": [
        {"numero": "#3", "nombre": "Tráiler", "estado": "🟡", "fase": 2}]}]}
    raiz = os.path.join(tmp, M.RUTA_CAPA)
    escribir(os.path.join(raiz, CATEGORIA, PROYECTO, ETAPA, "guion.md"), "# Guion")
    escribir(os.path.join(raiz, "capa.json"), json.dumps(capa, ensure_ascii=False))
    return raiz, capa


def rutas_de(biblioteca):
    for cat in biblioteca.get("categorias") or []:
        for proy in cat.get("proyectos") or []:
            for etapa in proy.get("etapas") or []:
                for ruta in etapa.get("archivos") or []:
                    yield ruta


class Manifiesto(unittest.TestCase):
    def test_un_archivo_nuevo_en_una_etapa_aparece_en_el_manifiesto(self):
        with tempfile.TemporaryDirectory() as tmp:
            raiz, _ = mundo(tmp)
            antes = M.manifiesto(tmp)
            self.assertTrue(any(a["ruta"].endswith("guion.md") for a in antes["archivos"]))
            nuevo = os.path.join(raiz, CATEGORIA, PROYECTO, "02 Storyboard", "tabla.pdf")
            escribir(nuevo, "pdf")
            despues = M.manifiesto(tmp)
            hallado = [a for a in despues["archivos"] if a["ruta"].endswith("tabla.pdf")]
            self.assertEqual(len(hallado), 1)
            self.assertEqual(hallado[0]["proyecto"], "#3")
            self.assertEqual(hallado[0]["etapa"], "02 Storyboard")
            self.assertEqual(hallado[0]["categoria"], CATEGORIA)

    def test_numero_normaliza_cualquier_etiqueta(self):
        self.assertEqual(M.numero_de("#03 · Algo"), "#3")
        self.assertEqual(M.numero_de("Proyecto 7"), "#7")
        self.assertEqual(M.numero_de("sin número"), "")


class FuenteYBiblioteca(unittest.TestCase):
    def test_como_fuente_registra_la_capa_como_fuente_del_cerebro(self):
        with tempfile.TemporaryDirectory() as tmp:
            _, _ = mundo(tmp)
            cfg = M.como_fuente({"fuentes": [{"id": "otra"}]}, M.manifiesto(tmp))
            ids = [f["id"] for f in cfg["fuentes"]]
            self.assertIn(M.FUENTE_ID, ids)
            self.assertIn("otra", ids)
            capa = [f for f in cfg["fuentes"] if f["id"] == M.FUENTE_ID][0]
            self.assertEqual(capa["archivos"], 1)
            self.assertTrue(capa["cerebro"])

    def test_la_biblioteca_agrupa_categoria_proyecto_y_etapa(self):
        with tempfile.TemporaryDirectory() as tmp:
            _, capa = mundo(tmp)
            bib = M.biblioteca(M.manifiesto(tmp), capa)
            self.assertIn("guion.md", " ".join(rutas_de(bib)))
            proyecto = bib["categorias"][0]["proyectos"][0]
            self.assertEqual((proyecto["numero"], proyecto["estado"], proyecto["fase"]), ("#3", "🟡", 2))
            self.assertEqual(bib["categorias"][0]["nombre"], CATEGORIA)

    def test_sincronizar_escribe_fuente_y_biblioteca(self):
        with tempfile.TemporaryDirectory() as tmp:
            raiz, _ = mundo(tmp)
            escribir(os.path.join(raiz, CATEGORIA, PROYECTO, "02 Storyboard", "tabla.pdf"), "pdf")
            r = M.sincronizar(tmp)
            self.assertTrue(os.path.exists(r["fuentes_path"]))
            self.assertTrue(os.path.exists(r["biblioteca_path"]))
            with open(r["fuentes_path"], encoding="utf-8") as f:
                self.assertIn(M.FUENTE_ID, [x["id"] for x in json.load(f)["fuentes"]])
            with open(r["biblioteca_path"], encoding="utf-8") as f:
                self.assertIn("tabla.pdf", " ".join(rutas_de(json.load(f))))


def info(entregables=None, ficha="# Ficha de #3\nEstado: 🟡 fase 2"):
    return {"numero": "#3", "nombre": "Tráiler", "estado": "🟡", "fase": 2,
            "ficha": ficha, "entregables": entregables if entregables is not None else ["guion.md"]}


class ContextoProduccion(unittest.TestCase):
    def test_rol_produccion_lee_ficha_entregables_y_capa(self):
        d = C.construir("produccion", area="#3", proyecto=info())
        self.assertEqual(d["rol"], "director-audiovisual")
        self.assertIn("## Proyecto en producción: #3", d["texto"])
        self.assertIn("Tráiler", d["texto"])
        self.assertIn("fase 2", d["texto"])
        self.assertIn("Ficha de #3", d["texto"])
        self.assertIn("guion.md", d["texto"])

    def test_rol_diseno_ve_un_entregable_nuevo(self):
        d = C.construir("diseno", area="#3", proyecto=info(["guion.md", "tabla.pdf"]))
        self.assertEqual(d["rol"], "disenador")
        self.assertIn("tabla.pdf", d["texto"])

    def test_sin_proyecto_no_rompe(self):
        d = C.construir("director-audiovisual")
        self.assertNotIn("Proyecto en producción", d["texto"])

    def test_lee_ficha_entregables_y_capa_del_disco(self):
        with tempfile.TemporaryDirectory() as tmp:
            base = os.path.join(tmp, "starseed_memory_root", "produccion", "produccion-starseed")
            carpeta = os.path.join(base, "#3 · Tráiler")
            escribir(os.path.join(carpeta, "guion.md"), "# Guion")
            escribir(os.path.join(carpeta, "ficha.md"), "# Ficha de #3")
            escribir(os.path.join(base, "capa.json"), json.dumps(
                {"categorias": [{"nombre": CATEGORIA, "proyectos": [
                    {"numero": "#3", "nombre": "Tráiler", "estado": "🟡", "fase": 2}]}]},
                ensure_ascii=False))
            p = C._proyecto_de_directorio("#3", raiz=tmp)
            self.assertEqual(p["estado"], "🟡")
            self.assertIn("guion.md", p["entregables"])
            self.assertIn("Ficha de #3", p["ficha"])
            d = C.construir("produccion", area="#3", proyecto=p)
            self.assertIn("guion.md", d["texto"])
            self.assertIn("Ficha de #3", d["texto"])


if __name__ == "__main__":
    unittest.main()
