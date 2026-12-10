# -*- coding: utf-8 -*-
"""Pruebas de auto-refresh del catálogo de modelos en el Dream (IMG-diaria-auto-refresh-del-catalogo-de-modeb).

Verifica que si `hermes model --refresh` falla, el Dream sigue sonando (no se detiene).
"""

import json
import os
import subprocess
import sys
import tempfile
import unittest
from unittest import mock

DIRECTORIO = os.path.dirname(os.path.abspath(__file__))
if DIRECTORIO not in sys.path:
    sys.path.insert(0, DIRECTORIO)

import vigia_proveedores_gratis as VPG


CATALOGO_EJEMPLO = """# Modelos gratuitos para el Dream

| Proveedor | Modelo | ID | Estado |
|---|---|---|---|
| openrouter | nvidia/nemotron-3-ultra-550b-a55b:free | `openrouter/nvidia/nemotron-3-ultra-550b-a55b:free` | activo |
| xkiro | qwen/qwen3.7-plus:free | `xkiro/qwen/qwen3.7-plus:free` | activo |
"""


class TestAutoRefreshDreamSigueSonando(unittest.TestCase):
    """Si el refresh del catálogo falla, el Dream no se detiene: sigue sondeando y devolviendo resultado."""

    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.catalogo = os.path.join(self.tmp.name, "modelos-gratuitos.md")
        self.metodologia = os.path.join(self.tmp.name, "metodologia-ia.md")
        self.estado = os.path.join(self.tmp.name, "vigia-gratuitos.json")

        with open(self.catalogo, "w", encoding="utf-8") as f:
            f.write(CATALOGO_EJEMPLO)
        with open(self.metodologia, "w", encoding="utf-8") as f:
            f.write("## 2. Modelo activo\n\n> **Activo:** `openrouter/nvidia/nemotron-3-ultra-550b-a55b:free`\n")

    def tearDown(self):
        self.tmp.cleanup()

    @mock.patch("vigia_proveedores_gratis.subprocess.run")
    def test_if_refresh_falla_el_dream_sigue_soando(self, mock_run):
        """hermes model --refresh lanza excepción: la pasada no revienta y devuelve resumen."""
        # El refresh falla (excepción)
        def side_effect(*args, **kwargs):
            if args and args[0][:2] == ["hermes", "model"]:
                raise subprocess.TimeoutExpired("hermes model --refresh", 180)
            # sondear: devuelve éxito para el primer modelo
            m = mock.Mock()
            m.returncode = 0
            m.stdout = "ok"
            return m

        mock_run.side_effect = side_effect

        # No debe lanzar: la pasada atrapa la excepción del refresh y continúa
        resumen = VPG.pasada(self.catalogo, self.metodologia, self.estado, refrescar=True)

        # Debe haber sondeado al menos un modelo y devolver un resumen válido
        self.assertIn("VIGÍA GRATIS", resumen)
        self.assertIn("modelos", resumen)
        self.assertIn("vivos", resumen)

    @mock.patch("vigia_proveedores_gratis.subprocess.run")
    def test_si_refresh_falla_con_error_generico_tambien_continua(self, mock_run):
        """Cualquier excepción en refresh (no solo Timeout) se atrapa y el Dream sigue."""
        def side_effect(*args, **kwargs):
            if args and args[0][:2] == ["hermes", "model"]:
                raise OSError("hermes no encontrado")
            m = mock.Mock()
            m.returncode = 0
            m.stdout = "ok"
            return m

        mock_run.side_effect = side_effect

        resumen = VPG.pasada(self.catalogo, self.metodologia, self.estado, refrescar=True)

        self.assertIn("VIGÍA GRATIS", resumen)

    @mock.patch("vigia_proveedores_gratis.subprocess.run")
    def test_refresh_exitoso_tambien_funciona(self, mock_run):
        """Si refresh sale bien, el flujo normal sigue funcionando."""
        def side_effect(*args, **kwargs):
            m = mock.Mock()
            m.returncode = 0
            m.stdout = "ok"
            return m

        mock_run.side_effect = side_effect

        resumen = VPG.pasada(self.catalogo, self.metodologia, self.estado, refrescar=True)

        self.assertIn("VIGÍA GRATIS", resumen)
        # refresh fue llamado
        llamadas_refresh = [c for c in mock_run.call_args_list if c[0][0][:2] == ["hermes", "model"]]
        self.assertEqual(len(llamadas_refresh), 1)


if __name__ == "__main__":
    import unittest
    unittest.main()
