#!/usr/bin/env python3
"""Tests for producción StarSeed context (PRO1130F) — reading capa.json, ficha.md, entregables."""
import json
import os
import sys
import tempfile
import unittest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import contexto_agente as C  # noqa: E402


def _crear_capa_produccion(base: str):
    """Crea una estructura de prueba para la capa de producción."""
    os.makedirs(os.path.join(base, "# 3 · Tráiler", "01 Guion"), exist_ok=True)
    os.makedirs(os.path.join(base, "# 3 · Tráiler", "02 Storyboard"), exist_ok=True)
    os.makedirs(os.path.join(base, "# 5 · Documental", "01 Investigación"), exist_ok=True)

    # capa.json
    capa = {
        "categorias": [
            {
                "nombre": "1 · Películas y ensayos",
                "proyectos": [
                    {
                        "numero": "# 3",
                        "nombre": "Tráiler",
                        "estado": "🟡",
                        "fase": 2,
                    },
                    {
                        "numero": "# 5",
                        "nombre": "Documental",
                        "estado": "🟢",
                        "fase": 1,
                    },
                ],
            }
        ]
    }
    with open(os.path.join(base, "capa.json"), "w", encoding="utf-8") as f:
        json.dump(capa, f, ensure_ascii=False, indent=2)

    # Fichas
    with open(os.path.join(base, "# 3 · Tráiler", "ficha.md"), "w", encoding="utf-8") as f:
        f.write("# 3 · Tráiler\n\n**Estado:** 🟡\n**Fase:** 2\n\nTráiler promocional del StarSeed OS.")

    with open(os.path.join(base, "# 5 · Documental", "ficha.md"), "w", encoding="utf-8") as f:
        f.write("# 5 · Documental\n\n**Estado:** 🟢\n**Fase:** 1\n\nDocumental sobre la ontocracia.")

    # Entregables
    with open(os.path.join(base, "# 3 · Tráiler", "01 Guion", "guion.md"), "w", encoding="utf-8") as f:
        f.write("# Guion\n\n## Escena 1\nContenido del guion...")

    with open(os.path.join(base, "# 3 · Tráiler", "02 Storyboard", "storyboard.md"), "w", encoding="utf-8") as f:
        f.write("# Storyboard\n\n## Panel 1\nBoceto...")

    with open(os.path.join(base, "# 5 · Documental", "01 Investigación", "notas.md"), "w", encoding="utf-8") as f:
        f.write("# Notas de investigación\n\nDatos sobre ontocracia...")

    return base


class TestProduccionStarseed(unittest.TestCase):
    """Tests for _produccion_starseed_de_directorio and seccion_produccion_starseed."""

    def test_leer_capa_json_y_proyectos(self):
        """Lee capa.json y extrae los proyectos con sus metadatos."""
        with tempfile.TemporaryDirectory() as tmp:
            _crear_capa_produccion(tmp)
            data = C._produccion_starseed_de_directorio(tmp)

            self.assertIn("capa", data)
            self.assertIn("proyectos", data)
            self.assertEqual(len(data["proyectos"]), 2)

            # Proyecto #3
            p3 = next(p for p in data["proyectos"] if p["numero"] == "# 3")
            self.assertEqual(p3["nombre"], "Tráiler")
            self.assertEqual(p3["estado"], "🟡")
            self.assertEqual(p3["fase"], 2)
            self.assertEqual(p3["categoria"], "1 · Películas y ensayos")

            # Proyecto #5
            p5 = next(p for p in data["proyectos"] if p["numero"] == "# 5")
            self.assertEqual(p5["nombre"], "Documental")
            self.assertEqual(p5["estado"], "🟢")
            self.assertEqual(p5["fase"], 1)

    def test_leer_ficha_md(self):
        """Lee el contenido de ficha.md de cada proyecto."""
        with tempfile.TemporaryDirectory() as tmp:
            _crear_capa_produccion(tmp)
            data = C._produccion_starseed_de_directorio(tmp)

            p3 = next(p for p in data["proyectos"] if p["numero"] == "# 3")
            self.assertIn("Tráiler promocional", p3["ficha"])
            self.assertIn("Estado", p3["ficha"])

            p5 = next(p for p in data["proyectos"] if p["numero"] == "# 5")
            self.assertIn("ontocracia", p5["ficha"])

    def test_leer_entregables_por_etapa(self):
        """Lee los archivos de cada etapa (entregables)."""
        with tempfile.TemporaryDirectory() as tmp:
            _crear_capa_produccion(tmp)
            data = C._produccion_starseed_de_directorio(tmp)

            p3 = next(p for p in data["proyectos"] if p["numero"] == "# 3")
            self.assertEqual(len(p3["entregables"]), 2)

            etapa1 = next(e for e in p3["entregables"] if e["etapa"] == "01 Guion")
            self.assertEqual(len(etapa1["archivos"]), 1)
            self.assertEqual(etapa1["archivos"][0]["archivo"], "guion.md")
            self.assertIn("Escena 1", etapa1["archivos"][0]["contenido"])

            etapa2 = next(e for e in p3["entregables"] if e["etapa"] == "02 Storyboard")
            self.assertEqual(len(etapa2["archivos"]), 1)
            self.assertEqual(etapa2["archivos"][0]["archivo"], "storyboard.md")

    def test_directorio_inexistente_no_lanza(self):
        """Directorio que no existe devuelve estructura vacía sin lanzar."""
        data = C._produccion_starseed_de_directorio("/no/existe/produccion")
        self.assertEqual(data["proyectos"], [])
        self.assertEqual(data["capa"], {})

    def test_seccion_produccion_starseed_formato(self):
        """La sección se genera con el formato esperado."""
        with tempfile.TemporaryDirectory() as tmp:
            _crear_capa_produccion(tmp)
            data = C._produccion_starseed_de_directorio(tmp)
            seccion = C.seccion_produccion_starseed(data)

            self.assertIn("## Producción StarSeed (capa produccion-starseed)", seccion)
            self.assertIn("# 3 · Tráiler", seccion)
            self.assertIn("🟡", seccion)
            self.assertIn("fase 2", seccion)
            self.assertIn("Ficha:", seccion)
            self.assertIn("01 Guion", seccion)
            self.assertIn("guion.md", seccion)
            self.assertIn("02 Storyboard", seccion)
            self.assertIn("storyboard.md", seccion)
            self.assertIn("no inventes", seccion.lower())

    def test_seccion_vacia_sin_proyectos(self):
        """Sin proyectos, la sección está vacía."""
        seccion = C.seccion_produccion_starseed({"proyectos": []})
        self.assertEqual(seccion, "")

    def test_seccion_vacia_sin_datos(self):
        """Sin datos, la sección está vacía."""
        seccion = C.seccion_produccion_starseed(None)
        self.assertEqual(seccion, "")
        seccion = C.seccion_produccion_starseed({})
        self.assertEqual(seccion, "")


class TestRolesProduccionDiseno(unittest.TestCase):
    """Tests for the new 'produccion' and 'diseno' roles in contexto_agente."""

    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        _crear_capa_produccion(self.tmp.name)
        # Monkey-patch the directory
        self.original_dir = C.PRODUCCION_STARSEED_DIR
        C.PRODUCCION_STARSEED_DIR = self.tmp.name
        self.produccion_starseed = C._produccion_starseed_de_directorio(self.tmp.name)
        # Identity file for tests
        self.identity_content = "# Identidad StarSeed\n\nFilosofía y principios."

    def tearDown(self):
        C.PRODUCCION_STARSEED_DIR = self.original_dir
        self.tmp.cleanup()

    def _leer_con_identidad(self, ruta):
        if ruta == C.IDENTIDAD:
            return self.identity_content
        return None

    def _existe_con_identidad(self, ruta):
        return ruta == C.IDENTIDAD

    def test_rol_produccion_incluye_seccion_produccion_starseed(self):
        """El rol 'produccion' incluye la sección de producción StarSeed."""
        d = C.construir("produccion", leer=self._leer_con_identidad, existe=self._existe_con_identidad,
                        produccion_starseed=self.produccion_starseed)
        self.assertIn("produccion-starseed", d["secciones"])
        self.assertIn("## Producción StarSeed (capa produccion-starseed)", d["texto"])
        self.assertIn("# 3 · Tráiler", d["texto"])

    def test_rol_diseno_incluye_seccion_produccion_starseed(self):
        """El rol 'diseno' incluye la sección de producción StarSeed."""
        d = C.construir("diseno", leer=self._leer_con_identidad, existe=self._existe_con_identidad,
                        produccion_starseed=self.produccion_starseed)
        self.assertIn("produccion-starseed", d["secciones"])
        self.assertIn("## Producción StarSeed (capa produccion-starseed)", d["texto"])
        self.assertIn("# 3 · Tráiler", d["texto"])

    def test_otros_roles_no_incluyen_seccion(self):
        """Otros roles NO incluyen la sección de producción StarSeed."""
        for rol in ("escritor", "revisor", "analista", "supervisor", "subagente",
                    "investigador-diseno", "investigador-alcance", "sintesis-produccion"):
            d = C.construir(rol, leer=self._leer_con_identidad, existe=self._existe_con_identidad)
            self.assertNotIn("produccion-starseed", d["secciones"], rol)
            self.assertNotIn("## Producción StarSeed", d["texto"], rol)

    def test_rol_director_audiovisual_sigue_teniendo_produccion_higgsfield(self):
        """El rol director-audiovisual sigue teniendo su sección de Higgsfield."""
        produccion = {
            "cuenta": {"plan": "Plus", "creditos": 800, "creditos_mes": 1000},
            "gastos": [],
            "paquetes": [],
            "catalogo": {},
        }
        d = C.construir("director-audiovisual", produccion=produccion, leer=self._leer_con_identidad, existe=self._existe_con_identidad)
        self.assertIn("produccion", d["secciones"])
        self.assertIn("## Producción con Higgsfield", d["texto"])
        # Pero NO la de produccion-starseed
        self.assertNotIn("produccion-starseed", d["secciones"])

    def test_rol_disenador_sigue_teniendo_produccion_higgsfield(self):
        """El rol disenador sigue teniendo su sección de Higgsfield."""
        produccion = {
            "cuenta": {"plan": "Plus", "creditos": 800, "creditos_mes": 1000},
            "gastos": [],
            "paquetes": [],
            "catalogo": {},
        }
        d = C.construir("disenador", produccion=produccion, leer=self._leer_con_identidad, existe=self._existe_con_identidad)
        self.assertIn("produccion", d["secciones"])
        self.assertIn("## Producción con Higgsfield", d["texto"])
        # Pero NO la de produccion-starseed
        self.assertNotIn("produccion-starseed", d["secciones"])

    def test_orden_secciones_produccion(self):
        """El orden de secciones para 'produccion' es correcto."""
        d = C.construir("produccion", leer=self._leer_con_identidad, existe=self._existe_con_identidad,
                        produccion_starseed=self.produccion_starseed, area="mando")
        # Verificar que produccion-starseed está en el orden definido
        idx_identidad = d["secciones"].index("identidad")
        idx_prod = d["secciones"].index("produccion-starseed")
        idx_area = d["secciones"].index("area")
        self.assertLess(idx_identidad, idx_prod)
        self.assertLess(idx_prod, idx_area)

    def test_orden_secciones_diseno(self):
        """El orden de secciones para 'diseno' es correcto."""
        d = C.construir("diseno", leer=self._leer_con_identidad, existe=self._existe_con_identidad,
                        produccion_starseed=self.produccion_starseed, area="mando")
        idx_identidad = d["secciones"].index("identidad")
        idx_prod = d["secciones"].index("produccion-starseed")
        idx_area = d["secciones"].index("area")
        self.assertLess(idx_identidad, idx_prod)
        self.assertLess(idx_prod, idx_area)

    def test_texto_cli_produccion(self):
        """La CLI con --rol produccion funciona."""
        import io
        out = io.StringIO()
        # Temporarily patch the constant for this test
        original = C.PRODUCCION_STARSEED_DIR
        C.PRODUCCION_STARSEED_DIR = self.tmp.name
        try:
            rc = C.main(["--rol", "produccion", "--json"], salida=out)
            self.assertEqual(rc, 0)
            data = json.loads(out.getvalue())
            self.assertEqual(data["rol"], "produccion")
            self.assertIn("produccion-starseed", data["secciones"])
            self.assertIn("# 3 · Tráiler", data["texto"])
        finally:
            C.PRODUCCION_STARSEED_DIR = original

    def test_texto_cli_diseno(self):
        """La CLI con --rol diseno funciona."""
        import io
        out = io.StringIO()
        original = C.PRODUCCION_STARSEED_DIR
        C.PRODUCCION_STARSEED_DIR = self.tmp.name
        try:
            rc = C.main(["--rol", "diseno", "--json"], salida=out)
            self.assertEqual(rc, 0)
            data = json.loads(out.getvalue())
            self.assertEqual(data["rol"], "diseno")
            self.assertIn("produccion-starseed", data["secciones"])
            self.assertIn("# 3 · Tráiler", data["texto"])
        finally:
            C.PRODUCCION_STARSEED_DIR = original

    def test_texto_cli_diseno(self):
        """La CLI con --rol diseno funciona."""
        import io
        out = io.StringIO()
        original = C.PRODUCCION_STARSEED_DIR
        C.PRODUCCION_STARSEED_DIR = self.tmp.name
        try:
            rc = C.main(["--rol", "diseno", "--json"], salida=out)
            self.assertEqual(rc, 0)
            data = json.loads(out.getvalue())
            self.assertEqual(data["rol"], "diseno")
            self.assertIn("produccion-starseed", data["secciones"])
            self.assertIn("# 3 · Tráiler", data["texto"])
        finally:
            C.PRODUCCION_STARSEED_DIR = original

    def test_texto_cli_diseno(self):
        """La CLI con --rol diseno funciona."""
        import io
        out = io.StringIO()
        original = C.PRODUCCION_STARSEED_DIR
        C.PRODUCCION_STARSEED_DIR = self.tmp.name
        try:
            rc = C.main(["--rol", "diseno", "--json"], salida=out)
            self.assertEqual(rc, 0)
            data = json.loads(out.getvalue())
            self.assertEqual(data["rol"], "diseno")
            self.assertIn("produccion-starseed", data["secciones"])
            self.assertIn("# 3 · Tráiler", data["texto"])
        finally:
            C.PRODUCCION_STARSEED_DIR = original


class TestCerebroFuentesSyncProduccion(unittest.TestCase):
    """Tests that cerebro_fuentes_sync includes the produccion-starseed source."""

    def test_fuente_por_defecto_incluye_produccion(self):
        """La configuración por defecto incluye la fuente produccion_starseed."""
        import cerebro_fuentes_sync as CFS
        config = CFS.cargar_configuracion("/no/existe/cerebro-fuentes.json")
        self.assertIn("produccion_starseed", config.fuentes)
        fuente = config.fuentes["produccion_starseed"]
        self.assertEqual(fuente.tipo, "local")
        self.assertEqual(fuente.proyecto, "produccion-starseed")
        self.assertEqual(fuente.canal, "produccion")
        self.assertEqual(fuente.medio, "mac")
        self.assertIn("**/*.md", fuente.patrones_incluir)


if __name__ == "__main__":
    unittest.main()