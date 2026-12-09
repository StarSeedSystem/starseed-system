# -*- coding: utf-8 -*-
"""(VGR-120712) Prueba de que la puerta tsc permite MÚLTIPLES intentos de reparación.

El problema: tsc encuentra errores, se intenta UNA reparación, y si quedan errores
la tarea falla con "tsc sigue con N errores". El fix debe permitir varios intentos
de reparación (hasta un tope configurable), igual que la fase de escritura.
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


class TscMultiplesReparaciones(unittest.TestCase):
    def _mock_base(self):
        """Configuración base de mocks para la puerta tsc."""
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
        pila.enter_context(mock.patch.object(enjambre.time, "sleep"))
        pila.enter_context(mock.patch.object(enjambre, "evento"))
        pila.enter_context(mock.patch.object(enjambre, "paso"))
        pila.enter_context(mock.patch.object(enjambre, "_anotar_fallido"))
        pila.enter_context(mock.patch.object(enjambre, "set_estado"))
        pila.enter_context(mock.patch.object(enjambre, "limpiar_worktree"))
        pila.enter_context(mock.patch.object(enjambre, "latir"))
        return pila

    def test_respeta_tope_de_dos_intentos(self):
        """Con TOPE_REPARACIONES_TSC=2 hace 1 inicial + 1 reparación y devuelve errores si persisten."""
        tsc_calls = []

        def falso_sh(cmd, cwd=None, timeout=None, env=None, log=None):
            texto = cmd if isinstance(cmd, str) else " ".join(cmd)
            if "npx tsc" in texto:
                tsc_calls.append(texto)
                return 2, "a.ts(1,1): error TS2322: Type 'string' is not assignable to type 'number'\n"
            return 0, ""

        with self._mock_base():
            with mock.patch.object(enjambre, "TOPE_REPARACIONES_TSC", 2):
                with mock.patch.object(enjambre, "sh", side_effect=falso_sh):
                    with mock.patch.object(enjambre, "escribir", return_value=(0, "")):
                        rc, errs = enjambre.tsc_con_reparaciones("/tmp/wt", "/tmp/log", "modelo", "tid")

        self.assertEqual(len(tsc_calls), 2, f"Debería haber 2 llamadas a tsc, hubo {len(tsc_calls)}: {tsc_calls}")
        self.assertTrue(len(errs) > 0, "Debería haber errores finales")

    def test_comportamiento_esperado_multiples_reparaciones(self):
        """Comportamiento ESPERADO tras el fix: múltiples reparaciones hasta que no queden errores."""
        tsc_calls = []

        def falso_sh(cmd, cwd=None, timeout=None, env=None, log=None):
            texto = cmd if isinstance(cmd, str) else " ".join(cmd)
            if "npx tsc" in texto:
                tsc_calls.append(texto)
                if len(tsc_calls) == 1:
                    return 2, "a.ts(1,1): error TS2322: Type 'string' is not assignable to type 'number'\n"
                if len(tsc_calls) == 2:
                    return 2, "b.ts(2,2): error TS2345: Argument of type 'number' is not assignable to parameter of type 'string'\n"
                return 0, ""
            return 0, ""

        with self._mock_base():
            with mock.patch.object(enjambre, "TOPE_REPARACIONES_TSC", 3):
                with mock.patch.object(enjambre, "sh", side_effect=falso_sh):
                    with mock.patch.object(enjambre, "escribir", return_value=(0, "")) as mock_escribir:
                        rc, errs = enjambre.tsc_con_reparaciones("/tmp/wt", "/tmp/log", "modelo", "tid")

        self.assertEqual(len(tsc_calls), 3, "Debería haber 3 llamadas a tsc (inicial + 2 reparaciones)")
        self.assertEqual(mock_escribir.call_count, 2, "Debería haber 2 reparaciones")
        self.assertEqual(errs, [], "No deberían quedar errores")


if __name__ == "__main__":
    unittest.main()
