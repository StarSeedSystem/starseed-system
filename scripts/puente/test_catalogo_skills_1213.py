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


if __name__ == "__main__":
    unittest.main()
