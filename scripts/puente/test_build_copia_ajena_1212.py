# -*- coding: utf-8 -*-
"""DIR1212T · El código que corre desde el worktree de una tarea nunca mueve el build servido del repo principal."""
import os
import sys
import tempfile
import unittest
from unittest import mock

AQUI = os.path.dirname(os.path.abspath(__file__))
if AQUI not in sys.path:
    sys.path.insert(0, AQUI)

import reconstruir_mando as RM  # noqa: E402


class TestCopiaAjena(unittest.TestCase):
    def test_otra_copia_de_git_es_ajena(self):
        with tempfile.TemporaryDirectory() as tmp:
            principal = os.path.join(tmp, "principal")
            worktree = os.path.join(tmp, "wt")
            os.makedirs(os.path.join(principal, ".git"))
            os.makedirs(worktree)
            self.assertTrue(RM.copia_ajena(raiz=principal, propia=worktree))

    def test_la_misma_copia_y_una_carpeta_de_pruebas_no_son_ajenas(self):
        with tempfile.TemporaryDirectory() as tmp:
            os.makedirs(os.path.join(tmp, ".git"))
            self.assertFalse(RM.copia_ajena(raiz=tmp, propia=tmp))
        with tempfile.TemporaryDirectory() as tmp:
            self.assertFalse(RM.copia_ajena(raiz=tmp, propia=os.path.join(tmp, "otra")))

    def test_intercambiar_no_toca_el_build_de_otra_copia(self):
        with tempfile.TemporaryDirectory() as tmp:
            os.makedirs(os.path.join(tmp, ".git"))
            servido = os.path.join(tmp, ".next")
            nuevo = os.path.join(tmp, RM.DIST_BUILD)
            for d in (servido, nuevo):
                os.makedirs(d)
                with open(os.path.join(d, "BUILD_ID"), "w") as f:
                    f.write(os.path.basename(d))
            with mock.patch.object(RM, "RAIZ", tmp), mock.patch.object(RM, "build_terminado", return_value=True):
                self.assertFalse(RM.intercambiar_build())
            with open(os.path.join(servido, "BUILD_ID")) as f:
                self.assertEqual(f.read(), ".next")
            self.assertTrue(os.path.isdir(nuevo))


if __name__ == "__main__":
    unittest.main()
