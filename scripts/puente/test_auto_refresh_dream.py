#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Pruebas del auto-refresh del catálogo de modelos en starseed-dream.sh:
si el refresh falla, el Dream sigue soñando (no se detiene)."""
import os
import sys
import unittest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))


class TestAutoRefreshDream(unittest.TestCase):
    """Verifica que el Dream continúa aunque 'hermes model --refresh' falle."""

    def setUp(self):
        self.repo_root = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
        self.dream_script = os.path.join(self.repo_root, "scripts", "hermes", "starseed-dream.sh")

    def test_script_contiene_auto_refresh(self):
        """El script debe contener la llamada a hermes model --refresh."""
        with open(self.dream_script, encoding="utf-8") as f:
            contenido = f.read()
        self.assertIn("hermes model --refresh", contenido)

    def test_script_continua_si_refresh_falla(self):
        """Si hermes model --refresh falla, el script no debe hacer exit 1 ahí."""
        with open(self.dream_script, encoding="utf-8") as f:
            contenido = f.read()
        # El bloque if/else no debe tener 'exit 1' en la rama else
        lineas = contenido.splitlines()
        en_bloque_refresh = False
        for i, linea in enumerate(lineas):
            if "hermes model --refresh" in linea:
                en_bloque_refresh = True
            elif en_bloque_refresh and linea.strip().startswith("else"):
                # En la rama else no debe haber exit
                for j in range(i + 1, min(i + 10, len(lineas))):
                    if lineas[j].strip().startswith("fi"):
                        break
                    self.assertNotIn("exit 1", lineas[j],
                        f"exit 1 encontrado en rama else línea {j+1}: {lineas[j]}")
                break

    def test_refresh_falla_no_detiene_el_dream_logica(self):
        """Verifica la lógica: el refresh está en un if/else que siempre continúa."""
        with open(self.dream_script, encoding="utf-8") as f:
            contenido = f.read()

        # El patrón debe ser: if hermes model --refresh; then ... else ... fi
        # Y después del fi, el script continúa con la generación del dream
        self.assertIn("if hermes model --refresh", contenido)
        self.assertIn("then", contenido)
        self.assertIn("else", contenido)
        self.assertIn("fi", contenido)

        # Verificar que después del bloque fi hay código que genera el dream
        # Buscar el bloque de refresh y verificar que hay código después
        idx_refresh = contenido.find("hermes model --refresh")
        idx_fi_despues = contenido.find("fi", idx_refresh)
        self.assertNotEqual(idx_fi_despues, -1, "No se encuentra 'fi' después del refresh")

        # Después del fi debe haber código que usa la plantilla, define el prompt y llama a los modelos
        despues_fi = contenido[idx_fi_despues:]
        self.assertIn("PLANTILLA=", despues_fi, "No se define la plantilla después del refresh")
        self.assertIn("PROMPT=", despues_fi, "No se define el prompt después del refresh")
        self.assertIn("for PAR in", despues_fi, "No hay bucle de modelos después del refresh")
        self.assertIn("hermes -z", despues_fi, "No hay llamada a hermes para generar el dream")


if __name__ == "__main__":
    unittest.main()
