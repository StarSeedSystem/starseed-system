# -*- coding: utf-8 -*-
"""(VGR-120712) Prueba de la función pura tsc_con_reparaciones.

Esta función encapsula la lógica de: tsc → si hay errores TS, reparar → tsc → repetir
hasta TOPE_REPARACIONES_TSC intentos totales.
"""
import contextlib
import importlib.util
import os
import sys
import unittest
from unittest import mock

RUTA = os.path.join(os.path.dirname(os.path.abspath(__file__)), "starseed-enjambre.py")
ESPEC = importlib.util.spec_from_file_location("enjambre", RUTA)
enjambre = importlib.util.module_from_spec(ESPEC)
sys.modules["enjambre"] = enjambre
ESPEC.loader.exec_module(enjambre)


class TscConReparacionesTest(unittest.TestCase):
    def setUp(self):
        # Configurar entorno como Mac
        self._env_patcher = mock.patch.dict(os.environ, {
            "STARSEED_MEDIO": "mac",
            "STARSEED_DONDE": "mac",
            "STARSEED_REPARACIONES_TSC": "3",
        })
        self._env_patcher.start()
        # Forzar plataforma darwin
        self._platform_patcher = mock.patch.object(enjambre.sys, "platform", "darwin")
        self._platform_patcher.start()

    def tearDown(self):
        self._env_patcher.stop()
        self._platform_patcher.stop()

    def _mock_base(self):
        """Configuración base de mocks."""
        pila = contextlib.ExitStack()
        pila.enter_context(mock.patch.object(enjambre, "repo_es_python", return_value=False))
        pila.enter_context(mock.patch.object(enjambre, "archivos_cambiados_tsc", return_value=["a.ts"]))
        pila.enter_context(mock.patch.object(enjambre, "diff_necesita_tsc", return_value=True))
        pila.enter_context(mock.patch.object(enjambre, "tsc_en_a1", return_value=None))
        pila.enter_context(mock.patch.object(enjambre, "nota_tsc_log"))
        pila.enter_context(
            mock.patch.object(
                enjambre,
                "cerrojo",
                side_effect=lambda *_args, **_kwargs: contextlib.nullcontext(),
            )
        )
        pila.enter_context(mock.patch.object(enjambre, "SEM_PESADO"))
        pila.enter_context(mock.patch.object(enjambre.time, "sleep"))
        pila.enter_context(mock.patch.object(enjambre, "evento"))
        pila.enter_context(mock.patch.object(enjambre, "latir"))
        return pila

    def test_tsc_con_reparaciones_exito_en_primera(self):
        """Si tsc pasa a la primera, no hay reparaciones."""
        tsc_calls = []
        def falso_sh(cmd, cwd=None, timeout=None, env=None, log=None):
            texto = cmd if isinstance(cmd, str) else " ".join(cmd)
            if "npx tsc" in texto:
                tsc_calls.append(texto)
                return 0, ""
            return 0, ""

        with self._mock_base():
            with mock.patch.object(enjambre, "sh", side_effect=falso_sh):
                rc, errs = enjambre.tsc_con_reparaciones("/tmp/wt", "/tmp/log", "modelo", "tid")

        self.assertEqual(rc, 0)
        self.assertEqual(errs, [])
        self.assertEqual(len(tsc_calls), 1)

    def test_tsc_con_reparaciones_exito_tras_una_reparacion(self):
        """tsc falla, una reparación, tsc pasa."""
        tsc_calls = []
        escribir_calls = []
        def falso_sh(cmd, cwd=None, timeout=None, env=None, log=None):
            texto = cmd if isinstance(cmd, str) else " ".join(cmd)
            if "npx tsc" in texto:
                tsc_calls.append(texto)
                if len(tsc_calls) == 1:
                    return 2, "a.ts(1,1): error TS2322: Type string not assignable to number\n"
                return 0, ""
            return 0, ""

        with self._mock_base():
            with mock.patch.object(enjambre, "sh", side_effect=falso_sh):
                with mock.patch.object(enjambre, "escribir", side_effect=lambda *a, **k: (escribir_calls.append(a), (0, ""))[1]):
                    rc, errs = enjambre.tsc_con_reparaciones("/tmp/wt", "/tmp/log", "modelo", "tid")

        self.assertEqual(rc, 0)
        self.assertEqual(errs, [])
        self.assertEqual(len(tsc_calls), 2)
        self.assertEqual(len(escribir_calls), 1)

    def test_tsc_con_reparaciones_exito_tras_dos_reparaciones(self):
        """tsc falla, reparación 1 falla parcialmente, reparación 2 pasa."""
        tsc_calls = []
        escribir_calls = []
        def falso_sh(cmd, cwd=None, timeout=None, env=None, log=None):
            texto = cmd if isinstance(cmd, str) else " ".join(cmd)
            if "npx tsc" in texto:
                tsc_calls.append(texto)
                if len(tsc_calls) == 1:
                    return 2, "a.ts(1,1): error TS2322: Type string not assignable to number\n"
                if len(tsc_calls) == 2:
                    return 2, "b.ts(2,2): error TS2345: Argument type number not assignable to string\n"
                return 0, ""
            return 0, ""

        with self._mock_base():
            with mock.patch.object(enjambre, "sh", side_effect=falso_sh):
                with mock.patch.object(enjambre, "escribir", side_effect=lambda *a, **k: (escribir_calls.append(a), (0, ""))[1]):
                    rc, errs = enjambre.tsc_con_reparaciones("/tmp/wt", "/tmp/log", "modelo", "tid")

        self.assertEqual(rc, 0)
        self.assertEqual(errs, [])
        self.assertEqual(len(tsc_calls), 3)
        self.assertEqual(len(escribir_calls), 2)

    def test_tsc_con_reparaciones_falla_tras_tope(self):
        """tsc falla, 2 reparaciones, sigue fallando → error final."""
        tsc_calls = []
        escribir_calls = []
        def falso_sh(cmd, cwd=None, timeout=None, env=None, log=None):
            texto = cmd if isinstance(cmd, str) else " ".join(cmd)
            if "npx tsc" in texto:
                tsc_calls.append(texto)
                return 2, "a.ts(1,1): error TS2322: Type string not assignable to number\n"
            return 0, ""

        with self._mock_base():
            with mock.patch.object(enjambre, "sh", side_effect=falso_sh):
                with mock.patch.object(enjambre, "escribir", side_effect=lambda *a, **k: (escribir_calls.append(a), (0, ""))[1]):
                    rc, errs = enjambre.tsc_con_reparaciones("/tmp/wt", "/tmp/log", "modelo", "tid")

        self.assertEqual(rc, 2)
        self.assertEqual(len(errs), 1)
        # 3 intentos totales (1 inicial + 2 reparaciones = TOPE_REPARACIONES_TSC=3)
        self.assertEqual(len(tsc_calls), 3)
        self.assertEqual(len(escribir_calls), 2)

    def test_tsc_con_reparaciones_tsc_roto_no_repara(self):
        """tsc muere por memoria (tsc_roto) → no intenta reparar."""
        tsc_calls = []
        def falso_sh(cmd, cwd=None, timeout=None, env=None, log=None):
            texto = cmd if isinstance(cmd, str) else " ".join(cmd)
            if "npx tsc" in texto:
                tsc_calls.append(texto)
                return 134, "FATAL ERROR: JavaScript heap out of memory\n"
            return 0, ""

        with self._mock_base():
            with mock.patch.object(enjambre, "sh", side_effect=falso_sh):
                rc, errs = enjambre.tsc_con_reparaciones("/tmp/wt", "/tmp/log", "modelo", "tid")

        self.assertEqual(rc, 134)
        self.assertTrue(len(errs) == 1 and errs[0].startswith(enjambre.TSC_SIN_TERMINAR))
        self.assertEqual(len(tsc_calls), 1)


if __name__ == "__main__":
    unittest.main()
