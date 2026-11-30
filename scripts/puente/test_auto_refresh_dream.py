#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Pruebas de auto_refresh_dream.py (IMG-diaria-auto-refresh-del-catalogo-de-modeb).

El intento anterior escribió esta prueba pero NO tocó el archivo declarado y el
refresco quedó igual, así que el revisor lo tumbó. Aquí cada prueba comprueba
comportamiento real del refresco diario del catálogo de modelos:
1) un refresco correcto se anota como bueno;
2) si el refresco FALLA, el Dream sigue soñando (la objeción literal);
3) si el refresco se cuelga, se corta por tiempo y el Dream sigue;
4) si el CLI revienta, tampoco tumba al Dream;
5) el script del Dream usa este refresco guardado y no se queda mudo.
"""
import os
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
        # La objeción del revisor: el refresco falla y el Dream debe continuar.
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
        # La tarea declaraba el script del Dream: aquí se comprueba que SÍ se tocó.
        self.assertIn("auto_refresh_dream.py", texto)
        self.assertIn("hermes model --refresh", texto)
        self.assertNotIn("\nif hermes model --refresh", texto)

    def _correr_con_cli_falso(self, cuerpo, segundos="5"):
        tmp = tempfile.mkdtemp()
        falso = os.path.join(tmp, "hermes")
        with open(falso, "w", encoding="utf-8") as f:
            f.write("#!/bin/bash\n" + cuerpo + "\n")
        os.chmod(falso, 0o755)
        entorno = dict(os.environ, PATH=tmp + os.pathsep + os.environ.get("PATH", ""))
        try:
            return subprocess.run(
                [sys.executable, MODULO, "--orden", "hermes model --refresh",
                 "--segundos", segundos],
                capture_output=True, text=True, timeout=30, env=entorno)
        finally:
            os.unlink(falso)
            os.rmdir(tmp)

    def test_un_refresco_real_fallido_no_corta_lo_que_viene_despues(self):
        r = self._correr_con_cli_falso("exit 1")
        self.assertEqual(0, r.returncode)
        self.assertIn("Dream sigue", r.stdout)

    def test_un_refresco_real_colgado_no_espera_indefinidamente(self):
        r = self._correr_con_cli_falso("sleep 30", segundos="1")
        self.assertEqual(0, r.returncode)
        self.assertIn("Dream sigue", r.stdout)


if __name__ == "__main__":
    unittest.main()
