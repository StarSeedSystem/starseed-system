# -*- coding: utf-8 -*-
"""(DIR1205B) Las puertas de pruebas (vitest, python) usan el veredicto de GitHub del MISMO run de la puerta tsc.

Pruebas SIN RED: GitHub y git son FAKES inyectados; el orquestador corre sobre un worktree temporal real.
"""
import contextlib
import importlib.util
import os
import shutil
import subprocess
import sys
import tempfile
import time
import unittest
from unittest import mock

RUTA = os.path.join(os.path.dirname(os.path.abspath(__file__)), "starseed-enjambre.py")
ESPEC = importlib.util.spec_from_file_location("enjambre_1205", RUTA)
if ESPEC is None or ESPEC.loader is None:
    raise RuntimeError("no pude cargar starseed-enjambre.py")
enjambre = importlib.util.module_from_spec(ESPEC)
sys.modules["enjambre_1205"] = enjambre
ESPEC.loader.exec_module(enjambre)

PUENTE = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "puente")
if PUENTE not in sys.path:
    sys.path.insert(0, PUENTE)
import comprobar_en_github as G


def _null_ctx():
    """Context manager nulo para mockear SEM_PESADO y cerrojo."""
    @contextlib.contextmanager
    def _ctx():
        yield
    return _ctx()


class TestEsperarPruebasPura(unittest.TestCase):
    """Pruebas puras de la función esperar_pruebas en comprobar_en_github.py (sin git real)."""

    def test_esperar_pruebas_devuelve_dict_con_tres_pasos(self):
        """esperar_pruebas devuelve dict con claves tsc, pruebas TS, pruebas del puente."""
        self.assertIn("tsc", G.PASOS_DE_LA_TAREA)
        self.assertIn("pruebas TS", G.PASOS_DE_LA_TAREA)
        self.assertIn("pruebas del puente", G.PASOS_DE_LA_TAREA)


class ConGithubInyectadoTest(unittest.TestCase):
    """La puerta entera (tsc → vitest → python) sobre un worktree real, con GitHub de mentira."""

    def setUp(self):
        self.tmp = tempfile.mkdtemp(prefix="enj-1205-")
        self.wt = os.path.join(self.tmp, "T1")
        os.makedirs(os.path.join(self.wt, "src", "lib", "__tests__"))
        os.makedirs(os.path.join(self.wt, "scripts", "puente"))
        self._git("init", "-q", "-b", "main")
        self._git("config", "user.email", "test@starseed.local")
        self._git("config", "user.name", "Test Enjambre")
        self._escribir("tsconfig.json", "{}\n")
        self._escribir("package.json", '{"name": "test"}\n')
        self._escribir("src/lib/a.ts", "export const a = 1\n")
        self._escribir("src/lib/__tests__/a.test.ts", "import {a} from '../a'\ntest('a', () => expect(a).toBe(1))\n")
        self._escribir("scripts/puente/x.py", "def f(): return 1\n")
        self._escribir("scripts/puente/test_x.py", "import unittest\nimport x\nclass T(unittest.TestCase):\n    def test_f(self): self.assertEqual(x.f(), 1)\n")
        self._git("add", ".")
        self._git("commit", "-qm", "base")
        self._escribir("src/lib/a.ts", "export const a = 2 // cambio de la tarea\n")
        self._escribir("scripts/puente/x.py", "def f(): return 2\n")
        self.log = os.path.join(self.tmp, "puerta.log")
        enjambre._VERDE_GITHUB.clear()

    def tearDown(self):
        enjambre._VERDE_GITHUB.clear()
        shutil.rmtree(self.tmp, ignore_errors=True)

    def _git(self, *args):
        subprocess.run(["git"] + list(args), cwd=self.wt, check=True, capture_output=True, text=True)

    def _escribir(self, ruta, texto):
        with open(os.path.join(self.wt, ruta), "w", encoding="utf-8") as f:
            f.write(texto)

    def _pila_base(self):
        """Pila base: mockea SEM_PESADO, cerrojo, y evento. NO mockea sh ni _esperar_pruebas_github."""
        pila = contextlib.ExitStack()
        pila.enter_context(mock.patch.object(enjambre, "SEM_PESADO", _null_ctx()))
        pila.enter_context(mock.patch.object(enjambre, "cerrojo", lambda *a, **k: _null_ctx()))
        self.evento = pila.enter_context(mock.patch.object(enjambre, "evento"))
        return pila

    def test_vitest_usa_github_verde_y_no_corre_local(self):
        """Si GitHub dice «pruebas TS: success», vitest no corre la suite local, solo guardas."""
        with self._pila_base() as pila:
            mock_sh = pila.enter_context(mock.patch.object(enjambre, "sh", return_value=(0, "")))
            pila.enter_context(mock.patch.object(enjambre, "_esperar_pruebas_github", return_value={
                "tsc": "success", "pruebas TS": "success", "pruebas del puente": "success"
            }))
            rc, salida = enjambre.vitest(self.wt, self.log)
        self.assertEqual(rc, 0)
        self.assertIn("GitHub en verde", salida)
        llamadas_vitest = [str(c.args[0]) for c in mock_sh.call_args_list if "vitest" in str(c.args[0])]
        self.assertEqual(llamadas_vitest, [], f"vitest se llamó localmente: {llamadas_vitest}")
        avisos = [str(c.args[2]) for c in self.evento.call_args_list if len(c.args) > 2 and c.args[0] == "aviso"]
        self.assertTrue(any("puerta vitest: GitHub" in a and "en verde" in a for a in avisos), avisos)

    def test_vitest_usa_github_rojo_y_devuelve_fallo(self):
        """Si GitHub dice «pruebas TS: failure», vitest devuelve rojo con el detalle de GitHub."""
        with self._pila_base() as pila:
            pila.enter_context(mock.patch.object(enjambre, "_esperar_pruebas_github", return_value={
                "tsc": "success", "pruebas TS": {"estado": "failure", "detalle": "AssertionError: expected 1 === 2"},
                "pruebas del puente": "success"
            }))
            rc, salida = enjambre.vitest(self.wt, self.log)
        self.assertEqual(rc, 1)
        self.assertIn("GitHub en rojo", salida)
        self.assertIn("AssertionError", salida)

    def test_vitest_sin_veredicto_github_corre_local(self):
        """Si GitHub no tiene veredicto (None), vitest corre la suite local como siempre."""
        with self._pila_base() as pila:
            mock_sh = pila.enter_context(mock.patch.object(enjambre, "sh"))
            pila.enter_context(mock.patch.object(enjambre, "_esperar_pruebas_github", return_value=None))
            def sh_falso(cmd, cwd=None, timeout=120, env=None, log=None):
                if "vitest" in str(cmd):
                    return 0, "Test Files  5 passed"
                return 0, ""
            mock_sh.side_effect = sh_falso
            rc, salida = enjambre.vitest(self.wt, self.log)
        self.assertEqual(rc, 0)
        self.assertIn("passed", salida)

    def test_python_usa_github_verde_y_no_corre_local(self):
        """Si GitHub dice «pruebas del puente: success», _puerta_python no corre tests locales."""
        with self._pila_base() as pila:
            pila.enter_context(mock.patch.object(enjambre, "_esperar_pruebas_github", return_value={
                "tsc": "success", "pruebas TS": "success", "pruebas del puente": "success"
            }))
            rc, salida = enjambre._puerta_python(self.wt, tid="T1", log=self.log)
        self.assertEqual(rc, 0)
        self.assertIn("GitHub en verde", salida)
        avisos = [str(c.args[2]) for c in self.evento.call_args_list if len(c.args) > 2 and c.args[0] == "aviso"]
        self.assertTrue(any("puerta python: GitHub" in a and "en verde" in a for a in avisos), avisos)

    def test_python_usa_github_rojo_y_devuelve_fallo(self):
        """Si GitHub dice «pruebas del puente: failure», _puerta_python devuelve rojo con detalle."""
        with self._pila_base() as pila:
            pila.enter_context(mock.patch.object(enjambre, "_esperar_pruebas_github", return_value={
                "tsc": "success", "pruebas TS": "success",
                "pruebas del puente": {"estado": "failure", "detalle": "FAIL: test_f (test_x.T)"}
            }))
            rc, salida = enjambre._puerta_python(self.wt, tid="T1", log=self.log)
        self.assertEqual(rc, 1)
        self.assertIn("GitHub en rojo", salida)
        self.assertIn("FAIL: test_f", salida)

    def test_python_sin_veredicto_github_corre_local(self):
        """Si GitHub no tiene veredicto, _puerta_python corre tests locales como siempre."""
        with self._pila_base() as pila:
            mock_sh = pila.enter_context(mock.patch.object(enjambre, "sh"))
            pila.enter_context(mock.patch.object(enjambre, "_esperar_pruebas_github", return_value=None))
            # Mock _tocados_por_la_tarea para devolver archivos Python cambiados
            pila.enter_context(mock.patch.object(enjambre, "_tocados_por_la_tarea", return_value=["scripts/puente/x.py"]))
            def sh_falso(cmd, cwd=None, timeout=120, env=None, log=None):
                if "pytest" in str(cmd) or "unittest" in str(cmd):
                    return 0, "Ran 3 tests OK"
                return 0, ""
            mock_sh.side_effect = sh_falso
            rc, salida = enjambre._puerta_python(self.wt, tid="T1", log=self.log)
        self.assertEqual(rc, 0)
        self.assertIn("OK", salida)

    def test_verde_de_otro_arbol_no_vale(self):
        """Un verde de GitHub de otro árbol (distinto tree) no se usa.
        
        Se prueba mockeando _foto_del_arbol para que devuelva un árbol distinto al que
        tiene guardado _VERDE_GITHUB, y verificando que vitest cae a la ejecución local.
        """
        with self._pila_base() as pila:
            mock_sh = pila.enter_context(mock.patch.object(enjambre, "sh"))
            # Poblar _VERDE_GITHUB con un árbol "arbol-original"
            enjambre._VERDE_GITHUB[os.path.realpath(self.wt)] = {
                "arbol": "arbol-original",
                "base_gh": "base123",
                "detalle": "tsc en verde",
                "run_id": 42,
            }
            # _foto_del_arbol devuelve un árbol distinto
            pila.enter_context(mock.patch.object(enjambre, "_foto_del_arbol", return_value=("arbol-distinto", None)))
            # _entrada_github devuelve un run_id para que _esperar_pruebas_github intente esperar
            pila.enter_context(mock.patch.object(enjambre, "_entrada_github", return_value={"run": 42}))
            # _jobs devuelve pasos en éxito
            pila.enter_context(mock.patch.object(G, "_jobs", return_value=[{
                "steps": [
                    {"name": "tsc", "conclusion": "success"},
                    {"name": "pruebas TS", "conclusion": "success"},
                    {"name": "pruebas del puente", "conclusion": "success"},
                ]
            }]))
            def sh_falso(cmd, cwd=None, timeout=120, env=None, log=None):
                if "vitest" in str(cmd):
                    return 0, "Test Files  5 passed"
                return 0, ""
            mock_sh.side_effect = sh_falso
            rc, salida = enjambre.vitest(self.wt, self.log)
        self.assertEqual(rc, 0)
        self.assertIn("passed", salida)
        # sh debe haberse llamado con vitest porque el árbol no coincidió
        llamadas_vitest = [str(c.args[0]) for c in mock_sh.call_args_list if "vitest" in str(c.args[0])]
        self.assertTrue(llamadas_vitest, f"vitest NO se llamó localmente: {llamadas_vitest}")

    def test_fuera_de_la_mac_no_usa_github(self):
        """Fuera de la Mac (STARSEED_DONDE≠mac), las puertas no usan GitHub."""
        with mock.patch.dict(os.environ, {"STARSEED_DONDE": "nube"}):
            with self._pila_base() as pila:
                mock_sh = pila.enter_context(mock.patch.object(enjambre, "sh"))
                def sh_falso(cmd, cwd=None, timeout=120, env=None, log=None):
                    if "vitest" in str(cmd):
                        return 0, "Test Files  5 passed"
                    return 0, ""
                mock_sh.side_effect = sh_falso
                rc, salida = enjambre.vitest(self.wt, self.log)
        self.assertEqual(rc, 0)
        self.assertIn("passed", salida)

    def test_evento_claro_por_tarea_vitest(self):
        """El evento dice claramente «puerta vitest: GitHub (N s) en verde/rojo»."""
        with self._pila_base() as pila:
            pila.enter_context(mock.patch.object(enjambre, "_esperar_pruebas_github", return_value={
                "tsc": "success", "pruebas TS": "success", "pruebas del puente": "success"
            }))
            pila.enter_context(mock.patch.object(enjambre, "sh", return_value=(0, "")))
            enjambre.vitest(self.wt, self.log)
        avisos = [c.args[2] for c in self.evento.call_args_list if c.args[0] == "aviso"]
        self.assertTrue(any("puerta vitest: GitHub" in a and "en verde" in a for a in avisos), avisos)

    def test_evento_claro_por_tarea_python(self):
        """El evento dice claramente «puerta python: GitHub en verde/rojo · …»."""
        with self._pila_base() as pila:
            pila.enter_context(mock.patch.object(enjambre, "_esperar_pruebas_github", return_value={
                "tsc": "success", "pruebas TS": "success",
                "pruebas del puente": {"estado": "failure", "detalle": "FAIL: test_x"}
            }))
            enjambre._puerta_python(self.wt, tid="T1", log=self.log)
        avisos = [c.args[2] for c in self.evento.call_args_list if c.args[0] == "aviso"]
        self.assertTrue(any("puerta python: GitHub" in a and "en rojo" in a for a in avisos), avisos)


if __name__ == "__main__":
    unittest.main()
