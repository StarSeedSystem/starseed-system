# -*- coding: utf-8 -*-
"""Pruebas de catálogo de skills 1213 (catalogo_skills_1213.py)."""
import json
import os
import subprocess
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


class OrdenTraerCatalogo(unittest.TestCase):
    """Pruebas de generación y ejecución de la orden 'Traer'."""

    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.home = Path(self.tmp.name)
        self.skills_bajo_demanda = self.home / ".starseed" / "skills-bajo-demanda"
        self.claude_skills = self.home / ".claude" / "skills"

    def tearDown(self):
        self.tmp.cleanup()

    def _crear_fake_rsync(self, origen: Path, destino: Path) -> Path:
        """Crea un script fake rsync que copia de origen a destino."""
        fake_rsync = self.home / "fake_rsync"
        fake_rsync.write_text(
            f"""#!/bin/bash
# fake rsync: copia recursivamente de origen a destino
# Uso: fake_rsync origen/ destino/
set -e
origen="$1"
destino="$2"
# Quitar trailing slash si existe
origen="${{origen%/}}"
destino="${{destino%/}}"
mkdir -p "$destino"
cp -r "$origen"/* "$destino"/
""",
            encoding="utf-8"
        )
        fake_rsync.chmod(0o755)
        return fake_rsync

    def _crear_skill_origen(self, nombre: str, repo: str = "test/repo") -> Path:
        """Crea una skill de prueba en el origen (simula la Maggabox)."""
        repo_norm = CAT.normalizar_repo(repo)
        origen = self.home / "origen" / repo_norm / nombre
        origen.mkdir(parents=True)
        (origen / "SKILL.md").write_text(
            f"---\nname: {nombre}\ndescription: Skill de prueba\n---\n\nContenido",
            encoding="utf-8"
        )
        (origen / "script.py").write_text("# script de prueba\n", encoding="utf-8")
        return origen

    def test_generar_orden_traer_usahome_dobles_comillas(self):
        """La orden generada usa $HOME con comillas dobles, no ~ con comillas simples."""
        orden = CAT._generar_orden_traer("test/repo", "mi-skill", "/ruta/origen", host="starseed-maggabox", ide="claude")
        # No debe contener ~ entre comillas simples
        self.assertNotIn("'~/", orden)
        self.assertNotIn("'~/.", orden)
        # Debe usar $HOME
        self.assertIn("$HOME", orden)
        # Debe tener comillas dobles alrededor de $HOME (en el string Python se ven como $HOME)
        self.assertIn("$HOME/.starseed/skills-bajo-demanda", orden)
        self.assertIn("$HOME/.claude/skills", orden)

    def test_generar_orden_traer_shlex_quote_nombre_con_espacios(self):
        """La orden usa shlex.quote para nombres con espacios."""
        orden = CAT._generar_orden_traer("test/repo", "skill con espacios", "/ruta/origen", host="starseed-maggabox", ide="claude")
        # El nombre con espacios debe estar correctamente escapado
        self.assertIn("skill con espacios", orden)  # nombre en echo
        # Las rutas deben estar quoted
        self.assertIn("skills-bajo-demanda/test__repo/skill con espacios", orden)

    def test_generar_orden_traer_logica_rsync_antes_ln(self):
        """La orden solo crea enlace si rsync tiene éxito (mkdir && rsync && test && ln)."""
        orden = CAT._generar_orden_traer("test/repo", "mi-skill", "/ruta/origen", host="starseed-maggabox", ide="claude")
        # Estructura: mkdir && rsync && test -f SKILL.md && if [ -L enlace ] || [ -e enlace ]; then echo; else mkdir && ln; fi
        self.assertIn("mkdir -p", orden)
        self.assertIn("rsync -a", orden)
        self.assertIn("test -f", orden)
        self.assertIn("SKILL.md", orden)
        self.assertIn("[ -L", orden)  # check symlink (including broken)
        self.assertIn("[ -e", orden)  # check exists
        self.assertIn("then", orden)
        self.assertIn("else", orden)
        self.assertIn("ln -s", orden)
        self.assertIn("fi", orden)

    def test_ejecutar_orden_traer_crea_enlace_en_claude_skills(self):
        """Ejecuta la orden generada con fake rsync y verifica que crea el enlace en $HOME/.claude/skills."""
        nombre = "mi-skill-test"
        repo = "test/repo"
        origen = self._crear_skill_origen(nombre, repo)

        # Crear fake rsync en PATH temporal
        fake_rsync = self._crear_fake_rsync(origen, self.skills_bajo_demanda / CAT.normalizar_repo(repo) / nombre)
        env = os.environ.copy()
        env["PATH"] = f"{self.home}:{env['PATH']}"
        env["HOME"] = str(self.home)

        # Generar orden con host="localhost" para usar copia local (fake_rsync)
        orden = CAT._generar_orden_traer(repo, nombre, str(origen), host="localhost", ide="claude")
        # Reemplazar rsync por fake_rsync en la orden
        orden = orden.replace("rsync -a", f"{fake_rsync}")

        # Ejecutar la orden
        resultado = subprocess.run(orden, shell=True, capture_output=True, text=True, env=env)
        self.assertEqual(resultado.returncode, 0, f"Comando falló: {resultado.stderr}")

        # Verificar que se creó el enlace en $HOME/.claude/skills
        enlace = self.claude_skills / nombre
        self.assertTrue(enlace.is_symlink(), f"El enlace no existe o no es symlink: {enlace}")
        self.assertTrue(enlace.exists(), f"El enlace no apunta a destino válido: {enlace}")
        # Verificar que apunta al destino correcto
        destino_esperado = self.skills_bajo_demanda / CAT.normalizar_repo(repo) / nombre
        self.assertEqual(enlace.resolve(), destino_esperado.resolve())

    def test_ejecutar_orden_traer_no_pisa_si_ya_existe(self):
        """Si ya existe una skill con ese nombre, no la toca (solo avisa)."""
        nombre = "mi-skill-existente"
        repo = "test/repo"
        origen = self._crear_skill_origen(nombre, repo)

        # Crear fake rsync
        fake_rsync = self._crear_fake_rsync(origen, self.skills_bajo_demanda / CAT.normalizar_repo(repo) / nombre)
        env = os.environ.copy()
        env["PATH"] = f"{self.home}:{env['PATH']}"
        env["HOME"] = str(self.home)

        # Pre-crear el enlace en .claude/skills
        self.claude_skills.mkdir(parents=True)
        enlace_previo = self.claude_skills / nombre
        enlace_previo.symlink_to("/ruta/anterior")

        # Generar y ejecutar orden
        orden = CAT._generar_orden_traer(repo, nombre, str(origen), host="localhost", ide="claude")
        orden = orden.replace("rsync -a", f"{fake_rsync}")
        resultado = subprocess.run(orden, shell=True, capture_output=True, text=True, env=env)
        self.assertEqual(resultado.returncode, 0, f"Comando falló: {resultado.stderr}")

        # Verificar que el enlace previo NO se pisó
        self.assertEqual(enlace_previo.resolve(), Path("/ruta/anterior").resolve())
        # Verificar que salió el mensaje "ya existe, no se pisa"
        self.assertIn("ya existe, no se pisa", resultado.stdout)

    def test_ejecutar_orden_traer_si_rsync_falla_no_crea_enlace(self):
        """Si rsync falla, no se crea el enlace."""
        nombre = "mi-skill-fallo"
        repo = "test/repo"
        origen = self._crear_skill_origen(nombre, repo)

        # Crear fake rsync que FALLA (exit 1)
        fake_rsync = self.home / "fake_rsync_fail"
        fake_rsync.write_text(
            """#!/bin/bash
echo "rsync falla simulado" >&2
exit 1
""",
            encoding="utf-8"
        )
        fake_rsync.chmod(0o755)

        env = os.environ.copy()
        env["PATH"] = f"{self.home}:{env['PATH']}"
        env["HOME"] = str(self.home)

        # Generar y ejecutar orden
        orden = CAT._generar_orden_traer(repo, nombre, str(origen), host="localhost", ide="claude")
        orden = orden.replace("rsync -a", f"{fake_rsync}")
        resultado = subprocess.run(orden, shell=True, capture_output=True, text=True, env=env)
        # El comando debe fallar
        self.assertNotEqual(resultado.returncode, 0)

        # Verificar que NO se creó el enlace
        enlace = self.claude_skills / nombre
        self.assertFalse(enlace.exists(), "No debería crear enlace si rsync falla")

    def test_nombre_con_espacios_funciona(self):
        """Un nombre con espacios funciona correctamente en toda la cadena."""
        nombre = "Telegram Bot Builder"
        repo = "test/repo"
        origen = self._crear_skill_origen(nombre, repo)

        fake_rsync = self._crear_fake_rsync(origen, self.skills_bajo_demanda / CAT.normalizar_repo(repo) / nombre)
        env = os.environ.copy()
        env["PATH"] = f"{self.home}:{env['PATH']}"
        env["HOME"] = str(self.home)

        orden = CAT._generar_orden_traer(repo, nombre, str(origen), host="localhost", ide="claude")
        orden = orden.replace("rsync -a", f"{fake_rsync}")
        resultado = subprocess.run(orden, shell=True, capture_output=True, text=True, env=env)
        self.assertEqual(resultado.returncode, 0, f"Comando falló: {resultado.stderr}")

        # Verificar enlace creado con nombre con espacios
        enlace = self.claude_skills / nombre
        self.assertTrue(enlace.is_symlink(), f"Enlace no creado para nombre con espacios: {enlace}")


if __name__ == "__main__":
    unittest.main()
