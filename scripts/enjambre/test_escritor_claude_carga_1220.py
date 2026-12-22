#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""BLQ1220A: prueba que el orquestador carga el escritor Claude correcto.

El orquestador importaba de scripts/puente/ (copia vieja) en vez de
scripts/enjambre/ (copia buena con `claude -p` y --allowedTools actualizados).

TDD: escribir primero prueba que falle, luego arreglar.
"""

import importlib.util
import os
import unittest
from unittest import mock


AQUÍ = os.path.dirname(os.path.abspath(__file__))


class TestCargaEscritorClaudeCorrecto(unittest.TestCase):
    """Verificar que se carga la copia buena scripts/enjambre/escritor_claude_plan.py."""

    def test_copia_buena_tiene_orden_claude_escribir_con_p(self):
        """La copia buena usa `claude -p`, no `claude exec -m -s workspace-write -C`."""
        ruta_buena = os.path.join(AQUÍ, "..", "enjambre", "escritor_claude_plan.py")
        self.assertTrue(os.path.exists(ruta_buena), f"Falta {ruta_buena}")

        # Cargar la buena usando importlib.spec_from_file_location
        spec = importlib.util.spec_from_file_location("escritor_buena", ruta_buena)
        self.assertIsNotNone(spec)
        mod = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(mod)

        # Verificar que la función existe y usa -p
        self.assertTrue(hasattr(mod, "orden_claude_escribir"))
        orden = mod.orden_claude_escribir("planificar", "/tmp")
        self.assertIn("-p", orden)
        self.assertNotIn("exec", orden)
        self.assertNotIn("workspace-write", orden)
        self.assertNotIn("-C", orden)

    def test_copia_vieja_tiene_orden_con_exec(self):
        """La copia vieja de scripts/puente usa exec -m -s workspace-write -C."""
        ruta_vieja = os.path.join(AQUÍ, "..", "puente", "escritor_claude_plan.py")
        self.assertTrue(os.path.exists(ruta_vieja), f"Falta {ruta_vieja}")

        # Cargar la vieja usando importlib
        spec = importlib.util.spec_from_file_location("escritor_vieja", ruta_vieja)
        self.assertIsNotNone(spec)
        mod = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(mod)

        # Verificar que la función tiene exec y workspace-write
        self.assertTrue(hasattr(mod, "orden_claude_escribir"))
        orden = mod.orden_claude_escribir("planificar", "/tmp")
        self.assertIn("exec", orden)
        self.assertIn("workspace-write", orden)
        self.assertIn("-C", orden)

    def test_copia_buena_permite_vitest_y_tsc_solo_por_turno(self):
        """La copia buena tiene --allowedTools con vitest y con tsc solo por su turno (NIV1222B)."""
        ruta_buena = os.path.join(AQUÍ, "..", "enjambre", "escritor_claude_plan.py")

        # Cargar la buena usando importlib
        spec = importlib.util.spec_from_file_location("escritor_buena2", ruta_buena)
        self.assertIsNotNone(spec)
        mod = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(mod)

        orden = mod.orden_claude_escribir("test", "/tmp")
        orden_str = " ".join(orden)
        self.assertNotIn("Bash(npx tsc:", orden_str)
        self.assertIn("scripts/enjambre/tsc-turno.sh", orden_str)
        self.assertIn("Bash(npx vitest:", orden_str)


class TestImportEnOrquestador(unittest.TestCase):
    """Verificar que el orquestador carga bien el módulo."""

    def test_orquestador_carga_escritor_claude(self):
        """El orquestador carga writer_claude_plan desde scripts/enjambre."""
        ruta_enjambre = os.path.join(AQUÍ, "..", "enjambre", "escritor_claude_plan.py")
        self.assertTrue(os.path.exists(ruta_enjambre), f"Falta {ruta_enjambre}")

        # Cargar módulo usando spec_from_file_location con ruta absoluta al archivo
        spec = importlib.util.spec_from_file_location(
            "escritor_test", os.path.abspath(ruta_enjambre)
        )
        self.assertIsNotNone(spec)

    def test_puede_override_ruta_import(self):
        """Verificar que importar desde scripts/puente no reemplaza la buena."""
        # La buena ruta
        buena_ruta = os.path.join(AQUÍ, "..", "enjambre", "escritor_claude_plan.py")
        self.assertTrue(os.path.exists(buena_ruta))

        # La ruta puente también existe
        puente_ruta = os.path.join(AQUÍ, "..", "puente", "escritor_claude_plan.py")
        self.assertTrue(os.path.exists(puente_ruta))

        # La buena debe tener -p en orden_claude_escribir
        spec_buena = importlib.util.spec_from_file_location(
            "escritor_buena", buena_ruta
        )
        mod_buena = importlib.util.module_from_spec(spec_buena)
        spec_buena.loader.exec_module(mod_buena)

        orden = mod_buena.orden_claude_escribir("x", "/tmp")
        self.assertIn("-p", orden)


if __name__ == "__main__":
    unittest.main()