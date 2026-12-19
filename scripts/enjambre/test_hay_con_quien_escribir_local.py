# -*- coding: utf-8 -*-
"""Prueba que _hay_con_quien_escribir no falle si hay escritores locales (codex, antigravity, claude).

El enjambre arrancaba 27 veces en 6 h sin integrar nada: la puerta de pasarelas exigía
al menos una pasarela HTTP viva, pero codex/antigravity/claude escriben en local
sin necesitar ninguna pasarela remota. Si todas las HTTP fallan pero hay locales,
el enjambre DEBE arrancar igual.
"""
import importlib.util
import os
import sys
import tempfile
import unittest
from unittest.mock import patch, MagicMock

RUTA = os.path.join(os.path.dirname(os.path.abspath(__file__)), "starseed-enjambre.py")
ESPEC = importlib.util.spec_from_file_location("enjambre", RUTA)
enjambre = importlib.util.module_from_spec(ESPEC)
sys.modules["enjambre"] = enjambre
ESPEC.loader.exec_module(enjambre)


class HayConQuienEscribirTest(unittest.TestCase):
    def setUp(self):
        self.dir = tempfile.mkdtemp(prefix="enj-hay-escribir-")
        self.antes = (enjambre.ROOT, enjambre.OLAS, list(sys.argv))
        enjambre.ROOT = self.dir
        enjambre.OLAS = os.path.join(self.dir, "olas")
        os.makedirs(enjambre.OLAS, exist_ok=True)
        sys.argv = ["starseed-enjambre.py", os.path.join(self.dir, "cola-prueba.json")]
        # Si el entorno (CI, autopublicación) salta la puerta, la función devuelve True siempre.
        entorno = patch.dict(os.environ)
        entorno.start()
        self.addCleanup(entorno.stop)
        os.environ.pop("STARSEED_SIN_PUERTA_PASARELAS", None)

    def tearDown(self):
        enjambre.ROOT, enjambre.OLAS, sys.argv[:] = self.antes[0], self.antes[1], self.antes[2]

    @patch("subprocess.run")
    def test_renovador_devuelve_1_pero_codex_disponible_no_salir(self, mock_run):
        """Si el renovador dice que no hay pasarelas HTTP (returncode=1) pero codex
        está disponible para escribir, _hay_con_quien_escribir debe devolver True."""
        # Simular que el renovador devuelve 1 (ninguna pasarela HTTP escribe)
        mock_result = MagicMock()
        mock_result.returncode = 1
        mock_result.stdout = "ninguna pasarela escribe"
        mock_result.stderr = ""
        mock_run.return_value = mock_result

        # codex_disponible() debe devolver True
        with patch("enjambre.codex_disponible", return_value=True):
            resultado = enjambre._hay_con_quien_escribir()
            self.assertTrue(resultado, "codex disponible → debe arrancar aunque no haya HTTP")

    @patch("subprocess.run")
    def test_renovador_devuelve_1_pero_antigravity_disponible_no_salir(self, mock_run):
        """Si el renovador dice que no hay pasarelas HTTP pero antigravity está disponible."""
        mock_result = MagicMock()
        mock_result.returncode = 1
        mock_result.stdout = "ninguna pasarela escribe"
        mock_result.stderr = ""
        mock_run.return_value = mock_result

        with patch("enjambre._escritor_agy") as mock_agy:
            mock_agy.agy_disponible.return_value = True
            resultado = enjambre._hay_con_quien_escribir()
            self.assertTrue(resultado, "antigravity disponible → debe arrancar")

    @patch("subprocess.run")
    def test_renovador_devuelve_1_pero_claude_disponible_no_salir(self, mock_run):
        """Si el renovador dice que no hay pasarelas HTTP pero claude está disponible."""
        mock_result = MagicMock()
        mock_result.returncode = 1
        mock_result.stdout = "ninguna pasarela escribe"
        mock_result.stderr = ""
        mock_run.return_value = mock_result

        with patch("enjambre.claude_disponible_ahora", return_value=True):
            resultado = enjambre._hay_con_quien_escribir()
            self.assertTrue(resultado, "claude disponible → debe arrancar")

    @patch("subprocess.run")
    @patch("os.path.isfile")
    def test_renovador_devuelve_1_y_nadie_disponible_salir(self, mock_isfile, mock_run):
        """Si el renovador devuelve 1 Y no hay ningún escritor local, debe devolver False."""
        mock_isfile.return_value = True  # Simular que el script existe
        mock_result = MagicMock()
        mock_result.returncode = 1
        mock_result.stdout = "ninguna pasarela escribe"
        mock_result.stderr = ""
        mock_run.return_value = mock_result

        # patch.object (no la ruta "enjambre.X"): otras pruebas reemplazan sys.modules["enjambre"].
        with patch.object(enjambre, "codex_disponible", return_value=False):
            with patch.object(enjambre, "_escritor_agy", None):
                with patch.object(enjambre, "claude_disponible_ahora", return_value=False):
                    resultado = enjambre._hay_con_quien_escribir()
                    self.assertFalse(resultado, "nadie puede escribir → no arrancar")

    @patch("subprocess.run")
    def test_renovador_devuelve_0_siempre_arranca(self, mock_run):
        """Si el renovador devuelve 0 (al menos una HTTP escribe), siempre arranca."""
        mock_result = MagicMock()
        mock_result.returncode = 0
        mock_result.stdout = "OK openrouter escribe"
        mock_result.stderr = ""
        mock_run.return_value = mock_result

        with patch("enjambre.codex_disponible", return_value=False):
            with patch("enjambre._escritor_agy", None):
                with patch("enjambre.claude_disponible_ahora", return_value=False):
                    resultado = enjambre._hay_con_quien_escribir()
                    self.assertTrue(resultado, "HTTP vivo → arranca")


if __name__ == "__main__":
    unittest.main()
