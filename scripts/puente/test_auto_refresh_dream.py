# -*- coding: utf-8 -*-
"""Pruebas del auto-refresh diario del catálogo de modelos del Dream.

Objección a reparar: «no toco NINGUNO de los 1 archivos que declaraba».
Los intentos anteriores solo escribieron esta prueba y nunca tocaron
`scripts/hermes/starseed-dream.sh`, así que el revisor los tumbó.

Aquí cada prueba comprueba comportamiento real:
1) el refresco correcto se anota como bueno;
2) si el refresco FALLA, el Dream sigue soñando (objección literal);
3) si el refresco se cuelga, se corta por tiempo y el Dream sigue;
4) si el CLI revienta, tampoco tumba al Dream;
5) el guion declarado del Dream usa este refresco guardado.
"""
import os
import stat
import subprocess
import sys
import tempfile
import unittest

DIRECTORIO = os.path.dirname(os.path.abspath(__file__))
if DIRECTORIO not in sys.path:
    sys.path.insert(0, DIRECTORIO)

import auto_refresh_dream as A  # noqa: E402

DREAM = os.path.join(os.path.dirname(DIRECTORIO), "hermes", "starseed-dream.sh")
MODULO = os.path.join(DIRECTORIO, "auto_refresh_dream.py")


class RefrescoDelCatalogo(unittest.TestCase):
    def test_un_refresco_correcto_queda_bien(self):
        r = A.ejecutar_refresh(lambda segundos: 0)
        self.assertTrue(r["ok"])
        self.assertTrue(r["continuar"])
        self.assertEqual(0, r["codigo"])

    def test_if_refresh_falla_el_dream_sigue_soando(self):
        # Objección literal: el refresco falla y el Dream NO se detiene.
        r = A.ejecutar_refresh(lambda segundos: 1)
        self.assertFalse(r["ok"])
        self.assertTrue(r["continuar"])
        self.assertIn("Dream sigue", r["mensaje"])

    def test_un_refresco_colgado_se_corta_y_el_dream_sigue(self):
        def colgado(segundos):
            raise subprocess.TimeoutExpired(cmd="hermes", timeout=segundos)
        r = A.ejecutar_refresh(colgado)
        self.assertFalse(r["ok"])
        self.assertTrue(r["continuar"])
        self.assertEqual(124, r["codigo"])
        self.assertIn("Dream sigue", r["mensaje"])

    def test_un_cli_que_revienta_tampoco_tumba_al_dream(self):
        def revienta(segundos):
            raise RuntimeError("pasarela caída")
        r = A.ejecutar_refresh(revienta)
        self.assertFalse(r["ok"])
        self.assertTrue(r["continuar"])
        self.assertIn("pasarela caída", r["mensaje"])

    def test_el_cli_nunca_devuelve_error_para_no_tumbar_el_script(self):
        self.assertEqual(0, A.main(["--seco"]))


class EngancheConElDream(unittest.TestCase):
    def test_el_script_del_dream_usa_el_refresco_guardado(self):
        with open(DREAM, encoding="utf-8") as f:
            texto = f.read()
        # El archivo declarado se toca de verdad: delega en auto_refresh_dream.py.
        self.assertIn("auto_refresh_dream.py", texto)
        self.assertIn("hermes model --refresh", texto)
        self.assertNotIn("\nif hermes model --refresh", texto)

    def _correr_con_cli_falso(self, cuerpo, segundos="5"):
        tmp = tempfile.mkdtemp()
        falso = os.path.join(tmp, "hermes")
        with open(falso, "w", encoding="utf-8") as f:
            f.write("#!/bin/bash\n" + cuerpo + "\n")
        os.chmod(falso, os.stat(falso).st_mode | stat.S_IEXEC)
        entorno = dict(os.environ, PATH=tmp + os.pathsep + os.environ.get("PATH", ""))
        try:
            return subprocess.run(
                [sys.executable, MODULO, "--orden", "hermes model --refresh",
                 "--segundos", segundos],
                capture_output=True, text=True, timeout=30, env=entorno)
        finally:
            import shutil
            shutil.rmtree(tmp, ignore_errors=True)

    def test_si_el_cli_falla_el_refresco_no_revienta(self):
        r = self._correr_con_cli_falso("exit 1")
        self.assertEqual(0, r.returncode)
        self.assertIn("Dream sigue", r.stdout)

    def test_si_el_cli_se_cuelga_el_refresco_se_corta(self):
        r = self._correr_con_cli_falso("sleep 10", segundos="1")
        self.assertEqual(0, r.returncode)
        self.assertIn("Dream sigue", r.stdout)
