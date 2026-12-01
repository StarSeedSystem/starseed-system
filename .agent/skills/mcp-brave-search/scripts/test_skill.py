"""Reparación SUP1124 de la skill mcp-brave-search (CAP1119, parte 2 de 2).

La objeción: la carpeta `.agent/skills/mcp-brave-search/` la ignoraba `.gitignore`
(`.agent/`), la nube volvía «sin_cambios» y la parte 1 (`mcp_director.py` con las
herramientas brave) ya estaba en main. Estas pruebas fijan la reparación, un punto
por prueba:

1. La carpeta y sus archivos NO están ignorados: viajan en la rama.
2. Los archivos existen y no están vacíos (antes la rama salía sin cambios).
3. El probe conecta por stdio con las tres herramientas brave de la parte 1
   (en modo simulado, sin credenciales reales).
4. Sin clave, el probe falla con un mensaje que NOMBRA la variable a definir.
5. El SKILL.md documenta las variables y no pega ningún valor de clave.
"""
import os
import subprocess
import sys
import unittest
from pathlib import Path

CARPETA = Path(__file__).resolve().parents[1]
RAIZ = CARPETA.parents[2]
SKILL = CARPETA / "SKILL.md"
PROBE = CARPETA / "scripts" / "probar.py"
VARIABLES_BRAVE = ("BRAVE_API_KEY", "BRAVE_SEARCH_API_KEY", "STARSEED_BRAVE_URL")


def _sin_clave():
    """Copia del entorno sin ninguna variable de Brave, para probar el fallo limpio."""
    entorno = dict(os.environ)
    for var in VARIABLES_BRAVE:
        entorno.pop(var, None)
    return entorno


class ReparacionSUP1124(unittest.TestCase):
    """Cada `test_punto_N_…` demuestra un punto literal de la objeción SUP1124."""

    def test_punto_1_la_carpeta_no_esta_ignorada(self):
        """(.gitignore) `.agent/skills/` vuelve a verse: la rama no sale vacía."""
        self.assertFalse(_ignorada(SKILL), "SKILL.md está ignorado: la rama saldría vacía")
        self.assertFalse(_ignorada(PROBE), "probar.py está ignorado: la rama saldría vacía")

    def test_punto_2_los_archivos_existen_y_no_estan_vacios(self):
        """(sin_cambios) había que escribir algo real, no una carpeta vacía."""
        for ruta in (SKILL, PROBE, Path(__file__)):
            with self.subTest(ruta=ruta.name):
                self.assertTrue(ruta.is_file(), "falta %s" % ruta)
                self.assertGreater(ruta.stat().st_size, 0, "%s está vacío" % ruta)

    def test_punto_3_el_probe_conecta_en_simulado(self):
        """(parte 1 en main) las tres herramientas brave responden por stdio."""
        hecho = subprocess.run(
            [sys.executable, str(PROBE), "--simular"],
            capture_output=True, text=True, timeout=60,
        )
        self.assertEqual(hecho.returncode, 0, hecho.stderr)
        self.assertIn("MCP brave-search OK", hecho.stdout)
        self.assertIn("variable=BRAVE_API_KEY", hecho.stdout)
        self.assertIn("Conexión OK", hecho.stdout)
        self.assertIn("resultado(s)", hecho.stdout)

    def test_punto_4_sin_clave_nombra_la_variable(self):
        """(parte 1 en main) sin clave el probe falla diciendo qué definir, no con un trace."""
        hecho = subprocess.run(
            [sys.executable, str(PROBE)],
            capture_output=True, text=True, timeout=60, env=_sin_clave(),
        )
        self.assertNotEqual(hecho.returncode, 0, hecho.stdout)
        self.assertIn("sin conexión", hecho.stderr)
        self.assertIn("BRAVE_API_KEY", hecho.stderr)
        self.assertNotIn("Traceback", hecho.stderr)

    def test_punto_5_el_skill_documenta_sin_pegar_claves(self):
        """(sin_cambios) el documento explica la conexión y no guarda ningún valor."""
        texto = SKILL.read_text(encoding="utf-8")
        for var in ("BRAVE_API_KEY", "BRAVE_SEARCH_API_KEY", "STARSEED_BRAVE_URL"):
            self.assertIn(var, texto, "falta la variable %s en SKILL.md" % var)
        self.assertIn("solo lectura", texto.lower())
        self.assertNotIn("BRAVE_API_KEY=", texto, "no se pega el valor de la clave")
        self.assertNotIn("BRAVE_SEARCH_API_KEY=", texto, "no se pega el valor de la clave")


def _ignorada(ruta):
    """True si git ignora la ruta (rc=0). Mismo patrón que test_cola_almacen_neurona_1118."""
    hecho = subprocess.run(
        ["git", "check-ignore", "-q", "--", str(ruta)],
        cwd=str(RAIZ), timeout=30,
    )
    return hecho.returncode == 0


if __name__ == "__main__":
    unittest.main()
