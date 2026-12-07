# -*- coding: utf-8 -*-
"""VGR1207: un rojo remoto de OTRA puerta (vitest/pytest) no es un error de tsc.

MEDIDO el 07-12: SIN1114Ac-d1-d3b moría en 97 s con «tsc sigue con 1 errores» y su tsc estaba
bien; el rojo era de las pruebas. El orquestador lo metía en la reparación de TypeScript como una
sola línea sin «error TS», gastaba ~4 min llamando al agente y volvía a conservar la rama.

El A1 y GitHub corren tsc ANTES que vitest y pytest: si la que falla es otra puerta, tsc pasó.
Estas pruebas fijan que la puerta tsc devuelva verde en ese caso y siga roja cuando el rojo es suyo.
"""
import contextlib
import importlib.util
import os
import shutil
import subprocess
import sys
import tempfile
import unittest
from unittest import mock

RUTA = os.path.join(os.path.dirname(os.path.abspath(__file__)), "starseed-enjambre.py")
ESPEC = importlib.util.spec_from_file_location("enjambre_tsc_rojo_ajeno", RUTA)
if ESPEC is None or ESPEC.loader is None:
    raise RuntimeError("no pude cargar starseed-enjambre.py")
enjambre = importlib.util.module_from_spec(ESPEC)
sys.modules["enjambre_tsc_rojo_ajeno"] = enjambre
ESPEC.loader.exec_module(enjambre)


class RojoAjenoAlTscTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.mkdtemp(prefix="enj-tsc-ajeno-")
        self.wt = os.path.join(self.tmp, "wt")
        os.mkdir(self.wt)
        self._git("init", "-q", "-b", "main")
        self._git("config", "user.email", "test@starseed.local")
        self._git("config", "user.name", "Test Enjambre")
        with open(os.path.join(self.wt, "tsconfig.json"), "w", encoding="utf-8") as f:
            f.write("{}\n")
        self._git("add", ".")
        self._git("commit", "-qm", "base")
        with open(os.path.join(self.wt, "a.ts"), "w", encoding="utf-8") as f:
            f.write("// cambio de la tarea\n")
        self.log = os.path.join(self.tmp, "puerta.log")

    def tearDown(self):
        shutil.rmtree(self.tmp, ignore_errors=True)

    def _git(self, *args):
        subprocess.run(["git"] + list(args), cwd=self.wt, check=True, capture_output=True, text=True)

    def _sh(self, local=(0, "")):
        """`sh` doble: el tsc local no corre nunca; git sí, de verdad."""
        real_sh = enjambre.sh
        locales = []

        def doble(cmd, cwd=None, timeout=120, env=None, log=None):
            texto = cmd if isinstance(cmd, str) else " ".join(cmd)
            if "npx tsc" in texto:
                locales.append(texto)
                return local
            return real_sh(cmd, cwd=cwd, timeout=timeout, env=env, log=log)

        return doble, locales

    def _pila(self, doble, comprobar=None, en_github=None):
        pila = contextlib.ExitStack()
        pila.enter_context(mock.patch.object(enjambre, "sh", doble))
        if comprobar is not None:
            veredicto = comprobar

            def puerta_a1(base, shas, cambiados, timeout=900, cwd=None):
                return veredicto
            comprobar = puerta_a1
        pila.enter_context(mock.patch.object(enjambre, "_comprobar_en_a1", return_value=comprobar))
        pila.enter_context(mock.patch.object(enjambre, "_comprobar_en_github", return_value=en_github))
        pila.enter_context(mock.patch.object(enjambre, "evento"))
        pila.enter_context(mock.patch.object(enjambre, "SEM_PESADO"))
        pila.enter_context(mock.patch.object(enjambre, "cerrojo"))
        return pila

    def _a1(self, detalle):
        doble, locales = self._sh()
        with self._pila(doble, comprobar=(False, detalle, False)):
            return enjambre.tsc(self.wt, self.log), locales

    def _github(self, detalle):
        doble, locales = self._sh()

        def en_github(base, cambiados, cwd):
            return False, detalle

        with self._pila(doble, en_github=en_github):
            return enjambre.tsc(self.wt, self.log), locales

    def test_a1_rojo_en_pytest_no_se_cuenta_como_error_de_tsc(self):
        self.assertEqual(self._a1("en el A1: pytest: FAILED scripts/puente/test_x.py"), ((0, []), []))

    def test_a1_rojo_en_vitest_tampoco(self):
        self.assertEqual(self._a1("en el A1: vitest: FAIL src/lib/x.test.ts"), ((0, []), []))

    def test_a1_rojo_en_tsc_sigue_siendo_rojo(self):
        detalle = "en el A1: tsc: src/a.ts(1,1): error TS2322: no encaja"
        self.assertEqual(self._a1(detalle), ((1, [detalle]), []))

    def test_github_rojo_en_pruebas_del_puente_no_se_cuenta_como_tsc(self):
        detalle = "en GitHub (run 8) falla «pruebas del puente»: FAIL: test_x"
        self.assertEqual(self._github(detalle), ((0, []), []))

    def test_github_rojo_en_tsc_si_es_rojo(self):
        detalle = "en GitHub (run 8) falla «tsc»: src/a.ts(1,1): error TS2322: no encaja"
        self.assertEqual(self._github(detalle), ((1, [detalle]), []))

    def test_rojo_sin_paso_conocido_sigue_siendo_rojo(self):
        """Ante la duda no se da por bueno un tsc que no consta que pasara."""
        self.assertEqual(self._a1("el A1 dio rojo sin detalle"), ((1, ["el A1 dio rojo sin detalle"]), []))


if __name__ == "__main__":
    unittest.main()
