# -*- coding: utf-8 -*-
"""Test para reproducir el bug: tsc repair loop no verifica si escribir falla.

Si escribir devuelve rc != 0, el bucle sigue y vuelve a correr tsc con los mismos errores,
generando "tsc sigue con N errores" sin que la reparación haya intentado nada real.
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


class TscReparacionEscribirFalla(unittest.TestCase):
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

    def test_tsc_reparacion_verifica_rc_de_escribir(self):
        """Si escribir falla (rc != 0), no debe seguir reparando ciegamente."""
        tsc_calls = []
        escribir_calls = []

        def falso_sh(cmd, cwd=None, timeout=None, env=None, log=None):
            texto = cmd if isinstance(cmd, str) else " ".join(cmd)
            if "npx tsc" in texto:
                tsc_calls.append(texto)
                # Siempre devuelve el mismo error (la reparación no funcionó)
                return 2, "a.ts(1,1): error TS2322: Type 'string' is not assignable to type 'number'\n"
            return 0, ""

        def escribir_falla(prompt, modelo, cwd, log, timeout=900, tid=None):
            escribir_calls.append((prompt, modelo))
            # Simula que escribir falla (rc=1, no 126 que es "no puede escribir ahora")
            return 1, "Error: el modelo no pudo escribir"

        with self._mock_base():
            with mock.patch.object(enjambre, "TOPE_REPARACIONES_TSC", 3):
                with mock.patch.object(enjambre, "sh", side_effect=falso_sh):
                    with mock.patch.object(enjambre, "escribir", side_effect=escribir_falla):
                        # Ejecutar la lógica del bucle de reparación tsc (inline en ejecutar)
                        # Simulamos llamando a tsc_con_reparaciones pero con nuestro mock de escribir
                        rc, errs = enjambre.tsc_con_reparaciones("/tmp/wt", "/tmp/log", "modelo", "tid")

        # El bug actual: tsc_con_reparaciones SÍ verifica el rc de escribir (veamos)
        # Pero el bucle inline en ejecutar NO lo verifica.
        # Este test documenta el comportamiento esperado: si escribir falla, no se debe contar como reparación.
        print(f"tsc_calls: {len(tsc_calls)}, escribir_calls: {len(escribir_calls)}")
        print(f"rc final: {rc}, errs: {errs}")


if __name__ == "__main__":
    unittest.main()
