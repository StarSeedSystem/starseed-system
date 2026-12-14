# -*- coding: utf-8 -*-
"""Pruebas de catálogo de skills 1213 (catalogo_skills_1213.py)."""
import json
import os
import sys
import tempfile
import unittest
import subprocess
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


class DeduplicacionCatalogo(unittest.TestCase):
    """Pruebas de desduplicación durante el indexado."""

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

    def tearDown(self):
        self.tmp.cleanup()

    def _crear_skills_duplicadas(self):
        """Crea la misma skill en múltiples rutas (duplicados reales)."""
        repo_dir = self.base / "test__coleccion-grande"
        repo_dir.mkdir()

        # Skill principal (ruta más corta, no traducción)
        skill_dir = repo_dir / "mi-skill"
        skill_dir.mkdir()
        (skill_dir / "SKILL.md").write_text(
            "---\nname: mi-skill\ndescription: Skill principal\n---\n\nContenido",
            encoding="utf-8"
        )

        # Duplicado en plugins/... (ruta más larga)
        skill_dir2 = repo_dir / "plugins" / "agentic-awesome-skills" / "mi-skill"
        skill_dir2.mkdir(parents=True)
        (skill_dir2 / "SKILL.md").write_text(
            "---\nname: mi-skill\ndescription: Skill duplicada en plugins\n---\n\nContenido",
            encoding="utf-8"
        )

        # Duplicado en carpeta de traducción (docs/ja-JP/)
        skill_dir3 = repo_dir / "docs" / "ja-JP" / "mi-skill"
        skill_dir3.mkdir(parents=True)
        (skill_dir3 / "SKILL.md").write_text(
            "---\nname: mi-skill\ndescription: Skill en japonés\n---\n\nContenido",
            encoding="utf-8"
        )

        # Duplicado en carpeta i18n
        skill_dir4 = repo_dir / "i18n" / "mi-skill"
        skill_dir4.mkdir(parents=True)
        (skill_dir4 / "SKILL.md").write_text(
            "---\nname: mi-skill\ndescription: Skill i18n\n---\n\nContenido",
            encoding="utf-8"
        )

        # Duplicado en locales
        skill_dir5 = repo_dir / "locales" / "es" / "mi-skill"
        skill_dir5.mkdir(parents=True)
        (skill_dir5 / "SKILL.md").write_text(
            "---\nname: mi-skill\ndescription: Skill en español\n---\n\nContenido",
            encoding="utf-8"
        )

        # Duplicado en translations
        skill_dir6 = repo_dir / "translations" / "fr" / "mi-skill"
        skill_dir6.mkdir(parents=True)
        (skill_dir6 / "SKILL.md").write_text(
            "---\nname: mi-skill\ndescription: Skill en francés\n---\n\nContenido",
            encoding="utf-8"
        )

    def test_deduplicacion_una_entrada_por_repo_nombre(self):
        """Solo UNA entrada por (repo, nombre): la de ruta más corta no-traducción."""
        self._crear_skills_duplicadas()

        CAT.indexar_coleccion(
            repo="test/coleccion-grande",
            base=str(self.base),
            colecciones=self.colecciones,
            salida=str(self.catalogo)
        )

        lineas = self.catalogo.read_text(encoding="utf-8").strip().splitlines()
        self.assertEqual(len(lineas), 1, "Debería haber solo una entrada para mi-skill")

        entrada = json.loads(lineas[0])
        self.assertEqual(entrada["nombre"], "mi-skill")
        # La ruta elegida debe ser la más corta que NO esté en carpeta de traducción
        self.assertTrue(entrada["ruta"].endswith("test__coleccion-grande/mi-skill"),
                       f"Ruta elegida incorrecta: {entrada['ruta']}")

    def test_deduplicacion_guarda_alternativas(self):
        """Las rutas duplicadas se guardan en campo 'alternativas'."""
        self._crear_skills_duplicadas()

        CAT.indexar_coleccion(
            repo="test/coleccion-grande",
            base=str(self.base),
            colecciones=self.colecciones,
            salida=str(self.catalogo)
        )

        entrada = json.loads(self.catalogo.read_text(encoding="utf-8").splitlines()[0])
        self.assertIn("alternativas", entrada)
        alternativas = entrada["alternativas"]
        self.assertIsInstance(alternativas, list)
        # Debería haber 5 alternativas (las 5 rutas duplicadas: plugins, docs/ja-JP, i18n, locales/es, translations/fr)
        self.assertEqual(len(alternativas), 5)
        # Verificar que las alternativas incluyen las rutas de traducción
        rutas_alt = [a["ruta"] for a in alternativas]
        self.assertTrue(any("docs/ja-JP" in r for r in rutas_alt))
        self.assertTrue(any("i18n" in r for r in rutas_alt))
        self.assertTrue(any("locales" in r for r in rutas_alt))
        self.assertTrue(any("translations" in r for r in rutas_alt))
        self.assertTrue(any("plugins/agentic-awesome-skills" in r for r in rutas_alt))

    def test_deduplicacion_prefiere_no_traduccion_aunque_mas_larga(self):
        """Si la única ruta no-traducción es más larga que una de traducción, se prefiere la no-traducción."""
        repo_dir = self.base / "test__coleccion-grande"
        repo_dir.mkdir()

        # Solo existe en carpeta de traducción y en plugins (no en raíz)
        skill_dir1 = repo_dir / "plugins" / "mi-skill"
        skill_dir1.mkdir(parents=True)
        (skill_dir1 / "SKILL.md").write_text(
            "---\nname: mi-skill\ndescription: En plugins\n---\n\nContenido",
            encoding="utf-8"
        )

        skill_dir2 = repo_dir / "docs" / "es-ES" / "mi-skill"
        skill_dir2.mkdir(parents=True)
        (skill_dir2 / "SKILL.md").write_text(
            "---\nname: mi-skill\ndescription: En español\n---\n\nContenido",
            encoding="utf-8"
        )

        CAT.indexar_coleccion(
            repo="test/coleccion-grande",
            base=str(self.base),
            colecciones=self.colecciones,
            salida=str(self.catalogo)
        )

        entrada = json.loads(self.catalogo.read_text(encoding="utf-8").splitlines()[0])
        # Debe elegir plugins (no traducción) sobre docs/es-ES (traducción)
        self.assertIn("plugins", entrada["ruta"])
        self.assertNotIn("docs/es-ES", entrada["ruta"])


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
            # Skills para pruebas multi-palabra
            {"nombre": "ffmpeg-video-subtitles", "descripcion": "Procesar vídeo con ffmpeg y añadir subtítulos", "repo": "test/coleccion-grande", "ruta": "/tmp/test__coleccion-grande/ffmpeg-video-subtitles", "etiquetas": ["ffmpeg", "video", "subtitles"]},
            {"nombre": "ffmpeg-audio-extract", "descripcion": "Extraer audio con ffmpeg", "repo": "test/coleccion-grande", "ruta": "/tmp/test__coleccion-grande/ffmpeg-audio-extract", "etiquetas": ["ffmpeg", "audio"]},
            {"nombre": "video-subtitles-generator", "descripcion": "Generar subtítulos para vídeo", "repo": "test/coleccion-grande", "ruta": "/tmp/test__coleccion-grande/video-subtitles-generator", "etiquetas": ["video", "subtitles"]},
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

    def test_buscar_multi_palabra_puntaje_por_palabras(self):
        """Consulta multi-palabra puntúa por palabras: cada palabra suma si está en nombre (más) o descripción (menos)."""
        # "ffmpeg video subtitles" debería encontrar ffmpeg-video-subtitles (tiene las 3 palabras en nombre)
        resultados = CAT.buscar_capacidad("ffmpeg video subtitles", str(self.catalogo), max_resultados=5)
        self.assertTrue(resultados, "Debería encontrar resultados para consulta multi-palabra")
        # El mejor resultado debería ser el que cubre más palabras de la consulta
        nombres = [r["nombre"] for r in resultados]
        self.assertIn("ffmpeg-video-subtitles", nombres, "Debería encontrar la skill que tiene las 3 palabras")

    def test_buscar_multi_palabra_gana_quien_cubre_mas_palabras(self):
        """Entre varios resultados, gana quien cubre más palabras de la consulta."""
        resultados = CAT.buscar_capacidad("ffmpeg video subtitles", str(self.catalogo), max_resultados=5)
        self.assertTrue(resultados)
        # ffmpeg-video-subtitles tiene las 3 palabras (ffmpeg, video, subtitles) en nombre
        # ffmpeg-audio-extract solo tiene ffmpeg
        # video-subtitles-generator tiene video y subtitles
        # El primero debería ser ffmpeg-video-subtitles
        self.assertEqual(resultados[0]["nombre"], "ffmpeg-video-subtitles")

    def test_buscar_palabra_en_descripcion_tambien_puntua(self):
        """Palabras en descripción también puntúan (menos que en nombre)."""
        resultados = CAT.buscar_capacidad("procesar vídeo", str(self.catalogo), max_resultados=5)
        # ffmpeg-video-subtitles tiene "procesar vídeo" en descripción
        nombres = [r["nombre"] for r in resultados]
        self.assertIn("ffmpeg-video-subtitles", nombres)


class OrdenTraerCatalogo(unittest.TestCase):
    """Pruebas de generación y ejecución de la orden 'Traer'."""

    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.home = Path(self.tmp.name)
        self.skills_bajo_demanda = self.home / ".starseed" / "skills-bajo-demanda"
        self.claude_skills = self.home / ".claude" / "skills"
        self.fake_rsync_src = self.home / "fake_rsync_src"
        self.fake_rsync_src.mkdir(parents=True)
        # Crear script rsync falso que copia de fake_rsync_src
        self.bin_dir = self.home / "bin"
        self.bin_dir.mkdir()
        self.fake_rsync = self.bin_dir / "rsync"
        self.fake_rsync.write_text(
            """#!/bin/bash
# rsync falso: copia de $FAKE_RSYNC_SRC/test__repo/<skill> a destino
# Uso: rsync -a host:ruta/ destino/
set -e
# Saltar flag -a
if [[ "$1" == "-a" ]]; then
    shift
fi
src="$1"
dest="$2"
src=${src%:/}
src=${src%/}
# Si origen contiene ':', es remoto -> extraer nombre de skill
if [[ "$src" == *:* ]]; then
    path_after_host="${src#*:}"
    skill_name="${path_after_host%/}"
    skill_name="${skill_name##*/}"
    src="$FAKE_RSYNC_SRC/test__repo/$skill_name"
fi
mkdir -p "$dest"
cp -r "$src/." "$dest/"
""",
            encoding="utf-8"
        )
        self.fake_rsync.chmod(0o755)
        # Guardar PATH original
        self.old_path = os.environ.get("PATH", "")
        os.environ["PATH"] = f"{self.bin_dir}:{self.old_path}"
        os.environ["FAKE_RSYNC_SRC"] = str(self.fake_rsync_src)

    def tearDown(self):
        os.environ["PATH"] = self.old_path
        self.tmp.cleanup()

    def _crear_skill_falsa(self, nombre: str, repo: str = "test/repo"):
        """Crea una skill falsa en fake_rsync_src."""
        repo_norm = repo.replace("/", "__")
        skill_dir = self.fake_rsync_src / repo_norm / nombre
        skill_dir.mkdir(parents=True)
        (skill_dir / "SKILL.md").write_text(
            f"---\nname: {nombre}\ndescription: Skill de prueba\n---\n\nContenido",
            encoding="utf-8"
        )
        return skill_dir

    def test_orden_traer_usa_home_no_tilde(self):
        """La orden generada usa $HOME, no ~, en todas las rutas locales."""
        self._crear_skill_falsa("mi-skill", "test/repo")
        orden = CAT._generar_orden_traer("test/repo", "mi-skill", "/ruta/remota/mi-skill")
        # No debe haber ~ sin expandir en rutas locales
        self.assertNotIn("~/.starseed", orden)
        self.assertNotIn("~/.claude", orden)
        # Debe usar $HOME
        self.assertIn("$HOME/.starseed", orden)
        self.assertIn("$HOME/.claude", orden)

    def test_orden_traer_estructura_correcta(self):
        """La orden tiene la estructura: mkdir -p -> rsync -> test SKILL.md -> ln -s condicional."""
        self._crear_skill_falsa("mi-skill", "test/repo")
        orden = CAT._generar_orden_traer("test/repo", "mi-skill", "/ruta/remota/mi-skill")
        # Verificar estructura
        self.assertIn("mkdir -p", orden)
        self.assertIn("rsync -a", orden)
        self.assertIn("test -f", orden)
        self.assertIn("SKILL.md", orden)
        self.assertIn("ln -s", orden)
        # El ln -s debe estar dentro de un bloque condicional
        self.assertIn("if [ -e", orden)
        self.assertIn("ya existe, no se pisa", orden)

    def test_orden_traer_ejecuta_crea_enlace(self):
        """Ejecutar la orden crea el enlace en $HOME/.claude/skills."""
        self._crear_skill_falsa("mi-skill", "test/repo")
        orden = CAT._generar_orden_traer("test/repo", "mi-skill", "/ruta/remota/mi-skill")
        # Ejecutar con bash en HOME temporal
        env = os.environ.copy()
        env["HOME"] = str(self.home)
        result = subprocess.run(["bash", "-c", orden], capture_output=True, text=True, env=env)
        self.assertEqual(result.returncode, 0, f"stderr: {result.stderr}")
        # Verificar que se creó el enlace
        enlace = self.claude_skills / "mi-skill"
        self.assertTrue(enlace.is_symlink(), f"No es enlace simbólico: {enlace}")
        self.assertEqual(os.readlink(enlace), str(self.skills_bajo_demanda / "test__repo" / "mi-skill"))

    def test_orden_traer_si_ya_existe_no_pisa(self):
        """Si la skill ya existe en .claude/skills, no la toca y avisa."""
        self._crear_skill_falsa("mi-skill", "test/repo")
        orden = CAT._generar_orden_traer("test/repo", "mi-skill", "/ruta/remota/mi-skill")
        env = os.environ.copy()
        env["HOME"] = str(self.home)
        # Primera ejecución
        subprocess.run(["bash", "-c", orden], capture_output=True, text=True, env=env)
        # Crear una skill diferente en el destino (simular que ya existe)
        enlace_existente = self.claude_skills / "mi-skill"
        habilidad_diferente = self.home / "otra-habilidad"
        habilidad_diferente.mkdir()
        (habilidad_diferente / "SKILL.md").write_text("---\nname: otra\ndescription: diferente\n---\n", encoding="utf-8")
        enlace_existente.unlink()
        enlace_existente.symlink_to(habilidad_diferente)
        # Segunda ejecución
        result = subprocess.run(["bash", "-c", orden], capture_output=True, text=True, env=env)
        self.assertEqual(result.returncode, 0)
        # Debe avisar que ya existe
        self.assertIn("ya existe, no se pisa", result.stdout)
        # El enlace debe seguir apuntando a la habilidad original (no pisada)
        self.assertEqual(os.readlink(enlace_existente), str(habilidad_diferente))

    def test_orden_traer_si_rsync_falla_no_crea_enlace(self):
        """Si rsync falla (skill no existe en origen), no se crea el enlace."""
        # NO crear la skill en fake_rsync_src -> rsync fallará
        orden = CAT._generar_orden_traer("test/repo", "skill-inexistente", "/ruta/remota/skill-inexistente")
        env = os.environ.copy()
        env["HOME"] = str(self.home)
        result = subprocess.run(["bash", "-c", orden], capture_output=True, text=True, env=env)
        # Debe fallar
        self.assertNotEqual(result.returncode, 0)
        # No debe crear enlace
        enlace = self.claude_skills / "skill-inexistente"
        self.assertFalse(enlace.exists(), f"Enlace creado aunque rsync falló: {enlace}")

    def test_orden_traer_nombre_con_espacios(self):
        """Nombres con espacios funcionan (shlex.quote)."""
        self._crear_skill_falsa("Telegram Bot Builder", "test/repo")
        orden = CAT._generar_orden_traer("test/repo", "Telegram Bot Builder", "/ruta/remota/Telegram Bot Builder")
        env = os.environ.copy()
        env["HOME"] = str(self.home)
        result = subprocess.run(["bash", "-c", orden], capture_output=True, text=True, env=env)
        self.assertEqual(result.returncode, 0, f"stderr: {result.stderr}")
        enlace = self.claude_skills / "Telegram Bot Builder"
        self.assertTrue(enlace.is_symlink(), f"Enlace no creado para nombre con espacios: {enlace}")

    def test_orden_traer_ruta_remota_con_espacios(self):
        """Ruta remota con espacios funciona (shlex.quote)."""
        self._crear_skill_falsa("mi-skill", "test/repo")
        orden = CAT._generar_orden_traer("test/repo", "mi-skill", "/ruta remota/mi-skill")
        env = os.environ.copy()
        env["HOME"] = str(self.home)
        result = subprocess.run(["bash", "-c", orden], capture_output=True, text=True, env=env)
        self.assertEqual(result.returncode, 0, f"stderr: {result.stderr}")
        enlace = self.claude_skills / "mi-skill"
        self.assertTrue(enlace.is_symlink())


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
