# -*- coding: utf-8 -*-
"""Prueba del bug: "tsc sigue con 1 errores; rama conservada" en bucle infinito.

El problema: cuando tsc devuelve errores, se llama a escribir() para reparar.
Pero si escribir() no hace cambios (o hace cambios que no corrigen el error),
tsc seguirá fallando y el bucle de reparación se repite hasta TOPE_REPARACIONES_TSC.

El bug específico identificado: cuando escribir() devuelve rc=0 (éxito) pero
NO hace cambios, o hace cambios equivocados, tsc sigue fallando.
"""
import contextlib
import importlib.util
import os
import sys
import unittest
from unittest import mock

RUTA = os.path.join(os.path.dirname(os.path.abspath(__file__)), "starseed-enjambre.py")
ESPEC = importlib.util.spec_from_file_location("enjambre", RUTA)
if ESPEC is None:
    raise ImportError("No se pudo cargar el spec del módulo")
enjambre = importlib.util.module_from_spec(ESPEC)
sys.modules["enjambre"] = enjambre
ESPEC.loader.exec_module(enjambre)


class TscBucleInfinitoErroresTest(unittest.TestCase):
    def setUp(self):
        self.__env_patcher = mock.patch.dict(os.environ, {
            "STARSEED_MEDIO": "mac",
            "STARSEED_DONDE": "mac",
            "STARSEED_REPARACIONES_TSC": "3",
        })
        self.__env_patcher.start()
        self.__platform_patcher = mock.patch.object(enjambre.sys, "platform", "darwin")
        self.__platform_patcher.start()

    def tearDown(self):
        self.__env_patcher.stop()
        self.__platform_patcher.stop()

    def _mock_base(self):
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

    def test_tsc_roto_cuando_errs_esta_vacio_y_motivo_no_nulo(self):
        """Cuando tsc sale con rc!=0 pero no hay errores TS listados, motivo no es None.

        Esto es el caso de un OOM o timeout. La función tsc_con_reparaciones debe
        detectarlo y NO intentar reparar código (porque el problema es del medio).
        """
        tsc_calls = []

        def falso_sh(cmd, cwd=None, timeout=None, env=None, log=None):
            texto = cmd if isinstance(cmd, str) else " ".join(cmd)
            if "npx tsc" in texto:
                tsc_calls.append(texto)
                return 137, "FATAL ERROR: JavaScript heap out of memory\n"
            return 0, ""

        with self._mock_base():
            with mock.patch.object(enjambre, "sh", side_effect=falso_sh):
                rc, errs = enjambre.tsc_con_reparaciones("/tmp/wt", "/tmp/log", "modelo", "tid")

        # Cuando tsc muere por OOM, no debe intentar reparar
        self.assertEqual(rc, 137)
        self.assertTrue(len(errs) == 1)
        self.assertIn("tsc no terminó", errs[0])
        # Solo 1 llamada a tsc, no hubo reparaciones
        self.assertEqual(len(tsc_calls), 1)

    def test_tsc_roto_detectado_por_motivo_no_por_errs(self):
        """La detección de tsc_roto debe basarse en motivo, no en el contenido de errs.

        Este test verifica que tsc_con_reparaciones usa 'motivo is not None' 
        para determinar si tsc se murió, no 'errs[0].startswith(TSC_SIN_TERMINAR)'.
        """
        tsc_calls = []

        def falso_sh(cmd, cwd=None, timeout=None, env=None, log=None):
            texto = cmd if isinstance(cmd, str) else " ".join(cmd)
            if "npx tsc" in texto:
                tsc_calls.append(texto)
                return 137, "FATAL ERROR: JavaScript heap out of memory\n"
            return 0, ""

        with self._mock_base():
            with mock.patch.object(enjambre, "sh", side_effect=falso_sh):
                rc, errs, motivo = enjambre._tsc_una_vez("/tmp/wt", "/tmp/log")

        # _tsc_una_vez debe devolver motivo cuando tsc muere
        self.assertIsNotNone(motivo, "motivo debe ser no-None cuando tsc muere por OOM")
        self.assertEqual(rc, 137)
        self.assertEqual(errs, [])  # No había errores TS, tsc solo murió

    def test_errs_misma_lista_tras_reparacion_falsa_exitosa(self):
        """Simula el caso donde escribir() devuelve rc=0 pero no corrigen el error.

        Este es el bug real: cuando el LLM "arregla" pero el código sigue igual,
        tsc sigue fallando con el mismo error, y el bucle se repite.
        """
        tsc_calls = []
        escribir_calls = []

        def falso_sh(cmd, cwd=None, timeout=None, env=None, log=None):
            texto = cmd if isinstance(cmd, str) else " ".join(cmd)
            if "npx tsc" in texto:
                tsc_calls.append(texto)
                if len(tsc_calls) == 1:
                    return 2, "a.ts(1,5): error TS2322: Type 'string' is not assignable to type 'number'.\n"
                return 2, "a.ts(1,5): error TS2322: Type 'string' is not assignable to type 'number'.\n"
            return 0, ""

        with self._mock_base():
            with mock.patch.object(enjambre, "sh", side_effect=falso_sh):
                with mock.patch.object(enjambre, "escribir", side_effect=lambda *a, **k: (escribir_calls.append(a), (0, ""))[1]):
                    rc, errs = enjambre.tsc_con_reparaciones("/tmp/wt", "/tmp/log", "modelo", "tid")

        # El bug: si escribir no corrige el error, tsc sigue fallando
        # Con TOPE_REPARACIONES_TSC=3, debería haber 3 llamadas a tsc
        self.assertEqual(len(tsc_calls), 3, "Debería haber 3 llamadas a tsc (1 inicial + 2 reparaciones)")
        # Y 2 llamadas a escribir
        self.assertEqual(len(escribir_calls), 2)
        # El error persiste
        self.assertTrue(len(errs) > 0, "Debería quedar al menos un error")


if __name__ == "__main__":
    unittest.main()