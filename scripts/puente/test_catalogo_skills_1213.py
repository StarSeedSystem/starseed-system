# -*- coding: utf-8 -*-
"""Pruebas de catálogo de skills 1213 (catalogo_skills_1213.py)."""
import json
import os
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import catalogo_skills_1213 as CAT  # noqa: E402


class IndiceCatalogo(unittest.TestCase):
    """Pruebas de creación y lectura del índice."""

    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.base = Path(self.tmp.name)
        self.catalogo = self.base / "catalogo.jsonl"
        self.colecciones = {
            "test/coleccion-grande": {
                "total_skills": 100,
                "lista_blanca": {
                    "escritor-codigo": ["skill-permitida-1", "skill-permitida-2"],
                    "revisor": ["skill-revisor-1"],
                }
            }
        }
        # Crear estructura de skills de prueba
        self._crear_skills_prueba()

    def tearDown(self):
        self.tmp.cleanup()

    def _crear_skills_prueba(self):
        """Crea skills de prueba: algunas en lista blanca, otras no."""
        repo_dir = self.base / "test__coleccion-grande"
        repo_dir.mkdir()

        # Skills en lista blanca (NO deben indexarse)
        for nombre in ["skill-permitida-1", "skill-permitida-2", "skill-revisor-1"]:
            skill_dir = repo_dir / nombre
            skill_dir.mkdir()
            (skill_dir / "SKILL.md").write_text(
                f"---\nname: {nombre}\ndescription: Skill permitida en lista blanca\n---\n\nContenido",
                encoding="utf-8"
            )

        # Skills NO en lista blanca (DEBEN indexarse)
        for nombre, desc in [
            ("skill-no-listada-1", "Skill no listada, descripción uno"),
            ("skill-no-listada-2", "Skill no listada, descripción dos"),
            ("otra-skill", "Otra skill con tags especiales"),
        ]:
            skill_dir = repo_dir / nombre
            skill_dir.mkdir()
            frontmatter = f"---\nname: {nombre}\ndescription: {desc}\n---\n\nContenido"
            if nombre == "otra-skill":
                frontmatter = f"---\nname: {nombre}\ndescription: {desc}\ntags: [tag1, tag2, especial]\n---\n\nContenido"
            (skill_dir / "SKILL.md").write_text(frontmatter, encoding="utf-8")

        # Skill sin SKILL.md (no debe aparecer)
        (repo_dir / "sin-skill-md").mkdir()

    def test_indexar_solo_no_listadas(self):
        """Solo las skills NO en lista blanca se indexan."""
        CAT.indexar_coleccion(
            repo="test/coleccion-grande",
            base=str(self.base),
            colecciones=self.colecciones,
            salida=str(self.catalogo)
        )

        # Leer índice
        lineas = self.catalogo.read_text(encoding="utf-8").strip().splitlines()
        self.assertEqual(len(lineas), 3)  # 3 skills no listadas

        nombres = {json.loads(l)["nombre"] for l in lineas}
        self.assertEqual(nombres, {"skill-no-listada-1", "skill-no-listada-2", "otra-skill"})

    def test_entrada_tiene_campos_esperados(self):
        """Cada entrada tiene nombre, descripción, repo, ruta, etiquetas."""
        CAT.indexar_coleccion(
            repo="test/coleccion-grande",
            base=str(self.base),
            colecciones=self.colecciones,
            salida=str(self.catalogo)
        )

        entrada = json.loads(self.catalogo.read_text(encoding="utf-8").splitlines()[0])
        self.assertIn("nombre", entrada)
        self.assertIn("descripcion", entrada)
        self.assertIn("repo", entrada)
        self.assertIn("ruta", entrada)
        self.assertIn("etiquetas", entrada)
        self.assertEqual(entrada["repo"], "test/coleccion-grande")

    def test_etiquetas_desde_frontmatter(self):
        """Las etiquetas se extraen del frontmatter si existen."""
        CAT.indexar_coleccion(
            repo="test/coleccion-grande",
            base=str(self.base),
            colecciones=self.colecciones,
            salida=str(self.catalogo)
        )

        for linea in self.catalogo.read_text(encoding="utf-8").splitlines():
            e = json.loads(linea)
            if e["nombre"] == "otra-skill":
                self.assertEqual(e["etiquetas"], ["tag1", "tag2", "especial"])
            else:
                self.assertEqual(e["etiquetas"], [])


class BuscarCatalogo(unittest.TestCase):
    """Pruebas de búsqueda en el catálogo."""

    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.base = Path(self.tmp.name)
        self.catalogo = self.base / "catalogo.jsonl"
        self.colecciones = {
            "test/coleccion-grande": {
                "total_skills": 100,
                "lista_blanca": {"escritor-codigo": ["skill-permitida"]}
            }
        }
        self._crear_catalogo_prueba()

    def tearDown(self):
        self.tmp.cleanup()

    def _crear_catalogo_prueba(self):
        """Crea un catálogo de prueba directamente."""
        entradas = [
            {"nombre": "typescript-strict-mode", "descripcion": "TypeScript estricto para proyectos", "repo": "test/coleccion-grande", "ruta": "/tmp/test__coleccion-grande/typescript-strict-mode", "etiquetas": ["typescript", "strict"]},
            {"nombre": "react-hooks-best-practices", "descripcion": "Mejores prácticas de hooks de React", "repo": "test/coleccion-grande", "ruta": "/tmp/test__coleccion-grande/react-hooks-best-practices", "etiquetas": ["react", "hooks"]},
            {"nombre": "async-patterns", "descripcion": "Patrones asíncronos en JavaScript", "repo": "test/coleccion-grande", "ruta": "/tmp/test__coleccion-grande/async-patterns", "etiquetas": ["async", "javascript"]},
            {"nombre": "video-editing-workflow", "descripcion": "Flujo de trabajo de edición de vídeo", "repo": "test/coleccion-grande", "ruta": "/tmp/test__coleccion-grande/video-editing-workflow", "etiquetas": ["video", "editing"]},
            {"nombre": "design-system-foundations", "descripcion": "Fundamentos de sistemas de diseño", "repo": "test/coleccion-grande", "ruta": "/tmp/test__coleccion-grande/design-system-foundations", "etiquetas": ["design", "system"]},
        ]
        with open(self.catalogo, "w", encoding="utf-8") as f:
            for e in entradas:
                f.write(json.dumps(e, ensure_ascii=False) + "\n")

    def test_buscar_devuelve_top_5(self):
        """Búsqueda devuelve máximo 5 resultados."""
        resultados = CAT.buscar_capacidad("typescript", str(self.catalogo), max_resultados=5)
        self.assertLessEqual(len(resultados), 5)

    def test_buscar_por_nombre_y_descripcion(self):
        """Busca en nombre y descripción."""
        resultados = CAT.buscar_capacidad("react", str(self.catalogo))
        self.assertTrue(any("react" in r["nombre"].lower() or "react" in r["descripcion"].lower() for r in resultados))

    def test_buscar_por_etiquetas(self):
        """Busca también en etiquetas."""
        resultados = CAT.buscar_capacidad("strict", str(self.catalogo))
        self.assertTrue(any("strict" in r["etiquetas"] for r in resultados))

    def test_resultado_tiene_motivo_y_orden_traer(self):
        """Cada resultado incluye motivo y orden para traer la skill."""
        resultados = CAT.buscar_capacidad("typescript", str(self.catalogo))
        self.assertTrue(resultados)
        r = resultados[0]
        self.assertIn("motivo", r)
        self.assertIn("orden_traer", r)
        # orden_traer debe ser un comando rsync + enlace
        self.assertIn("rsync", r["orden_traer"])
        self.assertIn("ln -s", r["orden_traer"])


class UtilidadesCatalogo(unittest.TestCase):
    """Pruebas de utilidades varias."""

    def test_cargar_seleccion(self):
        """Carga la política de selección real."""
        seleccion = CAT.cargar_seleccion()
        self.assertIn("colecciones_grandes", seleccion)
        # El repo se renombró: ahora es sickn33/agentic-awesome-skills (verificado
        # en GitHub el 2026-12-13). Con el nombre viejo la puerta del puente se
        # ponía en rojo.
        self.assertIn("sickn33/agentic-awesome-skills", seleccion["colecciones_grandes"])

    def test_normalizar_nombre_repo(self):
        """Normaliza nombres de repo para rutas de archivo."""
        self.assertEqual(CAT.normalizar_repo("sickn33/agentic-awesome-skills"), "sickn33__agentic-awesome-skills")
        self.assertEqual(CAT.normalizar_repo("owner/repo"), "owner__repo")


class BuscarMultiPalabra(unittest.TestCase):
    """Pruebas de búsqueda por varias palabras (issue 1)."""

    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.base = Path(self.tmp.name)
        self.catalogo = self.base / "catalogo.jsonl"
        self._crear_catalogo_multipalabra()

    def tearDown(self):
        self.tmp.cleanup()

    def _crear_catalogo_multipalabra(self):
        """Crea catálogo con skills que coinciden en distintas palabras."""
        entradas = [
            {"nombre": "ffmpeg-video-subtitles", "descripcion": "Herramienta ffmpeg para video y subtitles", "repo": "test/repo", "ruta": "/tmp/test__repo/ffmpeg-video-subtitles", "etiquetas": ["ffmpeg", "video", "subtitles"]},
            {"nombre": "ffmpeg-basic", "descripcion": "Uso básico de ffmpeg", "repo": "test/repo", "ruta": "/tmp/test__repo/ffmpeg-basic", "etiquetas": ["ffmpeg"]},
            {"nombre": "video-editor", "descripcion": "Editor de video genérico", "repo": "test/repo", "ruta": "/tmp/test__repo/video-editor", "etiquetas": ["video"]},
            {"nombre": "subtitle-tools", "descripcion": "Herramientas para subtitles", "repo": "test/repo", "ruta": "/tmp/test__repo/subtitle-tools", "etiquetas": ["subtitles"]},
            {"nombre": "audio-converter", "descripcion": "Convierte audio con ffmpeg", "repo": "test/repo", "ruta": "/tmp/test__repo/audio-converter", "etiquetas": ["audio", "ffmpeg"]},
        ]
        with open(self.catalogo, "w", encoding="utf-8") as f:
            for e in entradas:
                f.write(json.dumps(e, ensure_ascii=False) + "\n")

    def test_buscar_varias_palabras_puntaje_por_cobertura(self):
        """Consulta de varias palabras puntúa por cobertura: gana quien cubre más palabras."""
        # "ffmpeg video subtitles" -> la skill que tiene las 3 debe ganar
        resultados = CAT.buscar_capacidad("ffmpeg video subtitles", str(self.catalogo), max_resultados=5)
        self.assertTrue(resultados)
        # El primero debe ser el que cubre las 3 palabras
        self.assertEqual(resultados[0]["nombre"], "ffmpeg-video-subtitles")

    def test_buscar_dos_palabras_cobertura_parcial(self):
        """Con dos palabras, gana quien tiene ambas sobre quien solo tiene una."""
        resultados = CAT.buscar_capacidad("ffmpeg video", str(self.catalogo), max_resultados=5)
        self.assertTrue(resultados)
        # ffmpeg-video-subtitles tiene ambas, ffmpeg-basic solo ffmpeg, video-editor solo video
        self.assertEqual(resultados[0]["nombre"], "ffmpeg-video-subtitles")

    def test_buscar_palabra_en_descripcion_tambien_cuenta(self):
        """Palabras en descripción también suman (menos que en nombre)."""
        # "video editing" -> video-editing-workflow tiene "video" en nombre y "editing" en descripción
        resultados = CAT.buscar_capacidad("video editing", str(self.catalogo), max_resultados=5)
        self.assertTrue(resultados)
        # Debe encontrar video-editing-workflow que cubre ambas (nombre + descripción)
        nombres = [r["nombre"] for r in resultados]
        self.assertIn("video-editing-workflow", nombres)


class DeduplicacionCatalogo(unittest.TestCase):
    """Pruebas de desduplicación con alternativas (issue 2)."""

    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.base = Path(self.tmp.name)
        self.catalogo = self.base / "catalogo.jsonl"
        self.colecciones = {
            "test/coleccion-grande": {
                "total_skills": 100,
                "lista_blanca": {}
            }
        }
        self._crear_skills_duplicadas()

    def tearDown(self):
        self.tmp.cleanup()

    def _crear_skills_duplicadas(self):
        """Crea skills duplicadas en distintas rutas (plugins, traducciones)."""
        repo_dir = self.base / "test__coleccion-grande"
        repo_dir.mkdir()

        # Skill principal (ruta más corta, sin traducción)
        skill_dir = repo_dir / "mi-skill"
        skill_dir.mkdir()
        (skill_dir / "SKILL.md").write_text(
            "---\nname: mi-skill\ndescription: Skill principal\n---\n\nContenido",
            encoding="utf-8"
        )

        # Duplicado en plugins/ (ruta más larga)
        skill_dir2 = repo_dir / "plugins" / "mi-skill"
        skill_dir2.mkdir(parents=True)
        (skill_dir2 / "SKILL.md").write_text(
            "---\nname: mi-skill\ndescription: Skill principal (duplicado plugins)\n---\n\nContenido",
            encoding="utf-8"
        )

        # Duplicado en traducción docs/es-ES/
        skill_dir3 = repo_dir / "docs" / "es-ES" / "mi-skill"
        skill_dir3.mkdir(parents=True)
        (skill_dir3 / "SKILL.md").write_text(
            "---\nname: mi-skill\ndescription: Skill principal (traducción es)\n---\n\nContenido",
            encoding="utf-8"
        )

        # Duplicado en traducción docs/ja-JP/
        skill_dir4 = repo_dir / "docs" / "ja-JP" / "mi-skill"
        skill_dir4.mkdir(parents=True)
        (skill_dir4 / "SKILL.md").write_text(
            "---\nname: mi-skill\ndescription: Skill principal (traducción ja)\n---\n\nContenido",
            encoding="utf-8"
        )

        # Otra skill sin duplicados
        skill_dir5 = repo_dir / "otra-skill"
        skill_dir5.mkdir()
        (skill_dir5 / "SKILL.md").write_text(
            "---\nname: otra-skill\ndescription: Otra skill única\n---\n\nContenido",
            encoding="utf-8"
        )

    def test_indexar_una_sola_entrada_por_repo_y_nombre(self):
        """Solo UNA entrada por (repo, nombre) en el catálogo."""
        CAT.indexar_coleccion(
            repo="test/coleccion-grande",
            base=str(self.base),
            colecciones=self.colecciones,
            salida=str(self.catalogo)
        )

        lineas = self.catalogo.read_text(encoding="utf-8").strip().splitlines()
        # Debe haber 2 skills únicas: mi-skill y otra-skill
        self.assertEqual(len(lineas), 2)

        nombres = {json.loads(l)["nombre"] for l in lineas}
        self.assertEqual(nombres, {"mi-skill", "otra-skill"})

    def test_entrada_principal_es_ruta_mas_corta_sin_traduccion(self):
        """La entrada guardada es la de ruta más corta que no esté en carpeta de traducción."""
        CAT.indexar_coleccion(
            repo="test/coleccion-grande",
            base=str(self.base),
            colecciones=self.colecciones,
            salida=str(self.catalogo)
        )

        for linea in self.catalogo.read_text(encoding="utf-8").splitlines():
            e = json.loads(linea)
            if e["nombre"] == "mi-skill":
                # Debe ser la ruta principal (repo_dir/mi-skill), no plugins ni docs/
                self.assertEqual(e["ruta"], str(self.base / "test__coleccion-grande" / "mi-skill"))
                # Debe tener campo alternativas con las otras rutas
                self.assertIn("alternativas", e)
                alt_rutas = [a["ruta"] for a in e["alternativas"]]
                self.assertIn(str(self.base / "test__coleccion-grande" / "plugins" / "mi-skill"), alt_rutas)
                self.assertIn(str(self.base / "test__coleccion-grande" / "docs" / "es-ES" / "mi-skill"), alt_rutas)
                self.assertIn(str(self.base / "test__coleccion-grande" / "docs" / "ja-JP" / "mi-skill"), alt_rutas)
                break

    def test_otras_carpetas_traduccion_tambien_se_ignoran(self):
        """Carpetas i18n/, locales/, translations/ también se tratan como traducciones."""
        # Añadir duplicado en i18n/
        repo_dir = self.base / "test__coleccion-grande"
        skill_dir = repo_dir / "i18n" / "fr-FR" / "mi-skill"
        skill_dir.mkdir(parents=True)
        (skill_dir / "SKILL.md").write_text(
            "---\nname: mi-skill\ndescription: Skill traducción fr\n---\n\nContenido",
            encoding="utf-8"
        )

        CAT.indexar_coleccion(
            repo="test/coleccion-grande",
            base=str(self.base),
            colecciones=self.colecciones,
            salida=str(self.catalogo)
        )

        for linea in self.catalogo.read_text(encoding="utf-8").splitlines():
            e = json.loads(linea)
            if e["nombre"] == "mi-skill":
                alt_rutas = [a["ruta"] for a in e["alternativas"]]
                self.assertIn(str(self.base / "test__coleccion-grande" / "i18n" / "fr-FR" / "mi-skill"), alt_rutas)
                break


class OrdenTraerHost(unittest.TestCase):
    """Pruebas del parámetro host en orden_traer (issue 3)."""

    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.base = Path(self.tmp.name)
        self.catalogo = self.base / "catalogo.jsonl"
        self._crear_catalogo_simple()

    def tearDown(self):
        self.tmp.cleanup()

    def _crear_catalogo_simple(self):
        entradas = [
            {"nombre": "mi-skill", "descripcion": "Una skill de prueba", "repo": "owner/repo", "ruta": "/home/user/StarSeed-almacen/arsenal/repos-1213/owner__repo/mi-skill", "etiquetas": []},
        ]
        with open(self.catalogo, "w", encoding="utf-8") as f:
            for e in entradas:
                f.write(json.dumps(e, ensure_ascii=False) + "\n")

    def test_orden_traer_con_host_defecto_starseed_maggabox(self):
        """Por defecto, host es 'starseed-maggabox' y genera rsync con prefijo HOST:."""
        resultados = CAT.buscar_capacidad("mi-skill", str(self.catalogo), max_resultados=1)
        self.assertTrue(resultados)
        orden = resultados[0]["orden_traer"]
        # Debe tener rsync con host:starseed-maggabox
        self.assertIn("rsync -a 'starseed-maggabox:", orden)
        # Destino: ~/.starseed/skills-bajo-demanda/owner__repo/mi-skill/
        self.assertIn("~/.starseed/skills-bajo-demanda/owner__repo/mi-skill/", orden)

    def test_orden_traer_con_host_vacio_sin_prefijo(self):
        """Con host vacío (en la propia Maggabox), rsync SIN prefijo HOST:."""
        resultados = CAT.buscar_capacidad("mi-skill", str(self.catalogo), max_resultados=1, host="")
        self.assertTrue(resultados)
        orden = resultados[0]["orden_traer"]
        # NO debe tener prefijo de host
        self.assertNotIn("starseed-maggabox:", orden)
        self.assertIn("rsync -a '", orden)
        self.assertIn("~/.starseed/skills-bajo-demanda/owner__repo/mi-skill/", orden)

    def test_orden_traer_con_host_personalizado(self):
        """Con host personalizado, usa ese host."""
        resultados = CAT.buscar_capacidad("mi-skill", str(self.catalogo), max_resultados=1, host="mi-servidor")
        self.assertTrue(resultados)
        orden = resultados[0]["orden_traer"]
        self.assertIn("rsync -a 'mi-servidor:", orden)


class OrdenTraerNoPisa(unittest.TestCase):
    """Pruebas de que ln no pisa skill existente y opción de IDE destino (issue 4)."""

    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.base = Path(self.tmp.name)
        self.catalogo = self.base / "catalogo.jsonl"
        self.skills_dir = self.base / "skills-bajo-demanda" / "owner__repo" / "mi-skill"
        self.skills_dir.mkdir(parents=True)
        (self.skills_dir / "SKILL.md").write_text("---\nname: mi-skill\n---\n", encoding="utf-8")
        self._crear_catalogo_simple()

    def tearDown(self):
        self.tmp.cleanup()

    def _crear_catalogo_simple(self):
        entradas = [
            {"nombre": "mi-skill", "descripcion": "Una skill de prueba", "repo": "owner/repo", "ruta": str(self.skills_dir), "etiquetas": []},
        ]
        with open(self.catalogo, "w", encoding="utf-8") as f:
            for e in entradas:
                f.write(json.dumps(e, ensure_ascii=False) + "\n")

    def test_orden_traer_no_pisa_si_existe_claude(self):
        """Si ya existe en ~/.claude/skills/, no hace ln -sfn, avisa."""
        # Simular que ya existe en ~/.claude/skills/mi-skill
        claude_skills = self.base / "claude" / "skills" / "mi-skill"
        claude_skills.mkdir(parents=True)
        (claude_skills / "SKILL.md").write_text("---\nname: mi-skill\n---\n", encoding="utf-8")

        resultados = CAT.buscar_capacidad("mi-skill", str(self.catalogo), max_resultados=1, ide_destino="claude", skills_destino_base=str(self.base / "claude" / "skills"))
        self.assertTrue(resultados)
        orden = resultados[0]["orden_traer"]
        # Debe usar test -e ... || ln -s (no ln -sfn)
        self.assertIn("test -e", orden)
        self.assertIn("|| ln -s", orden)
        self.assertNotIn("ln -sfn", orden)

    def test_orden_traer_ide_destino_agents(self):
        """Opción IDE destino: agents -> ~/.config/opencode/agents/ o similar."""
        resultados = CAT.buscar_capacidad("mi-skill", str(self.catalogo), max_resultados=1, ide_destino="agents", skills_destino_base=str(self.base / "agents"))
        self.assertTrue(resultados)
        orden = resultados[0]["orden_traer"]
        self.assertIn("test -e", orden)
        self.assertIn("|| ln -s", orden)
        # Debe apuntar al directorio agents
        self.assertIn(str(self.base / "agents" / "mi-skill"), orden)

    def test_orden_traer_ide_destino_codex(self):
        """Opción IDE destino: codex."""
        resultados = CAT.buscar_capacidad("mi-skill", str(self.catalogo), max_resultados=1, ide_destino="codex", skills_destino_base=str(self.base / "codex"))
        self.assertTrue(resultados)
        orden = resultados[0]["orden_traer"]
        self.assertIn("test -e", orden)
        self.assertIn("|| ln -s", orden)
        self.assertIn(str(self.base / "codex" / "mi-skill"), orden)

    def test_orden_traer_ide_destino_hermes(self):
        """Opción IDE destino: hermes."""
        resultados = CAT.buscar_capacidad("mi-skill", str(self.catalogo), max_resultados=1, ide_destino="hermes", skills_destino_base=str(self.base / "hermes"))
        self.assertTrue(resultados)
        orden = resultados[0]["orden_traer"]
        self.assertIn("test -e", orden)
        self.assertIn("|| ln -s", orden)
        self.assertIn(str(self.base / "hermes" / "mi-skill"), orden)


if __name__ == "__main__":
    unittest.main()
