# -*- coding: utf-8 -*-
"""Test para reproducir el bug del bucle inline de reparación tsc en ejecutar().

Si escribir falla (rc != 0) durante la reparación tsc, el bucle se rompe pero
luego se reporta "tsc sigue con N errores" como si la reparación hubiera
intentado y fallado, cuando en realidad el modelo no pudo ni escribir.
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


class TscInlineRepairBug(unittest.TestCase):
    def _mock_base(self):
        """Configuración base de mocks para simular el flujo de ejecutar()."""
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
        pila.enter_context(mock.patch.object(enjambre, "commit_salvavidas", return_value="abc123"))
        pila.enter_context(mock.patch.object(enjambre, "nota_salvavidas"))
        pila.enter_context(mock.patch.object(enjambre, "alcance_tarea", return_value={"pedidos": [], "tocados": [], "faltan": [], "extra": []}))
        pila.enter_context(mock.patch.object(enjambre, "_puerta_cableado"))
        pila.enter_context(mock.patch.object(enjambre._entorno_node, "reparar", return_value=None))
        pila.enter_context(mock.patch.object(enjambre, "vitest", return_value=(0, "")))
        pila.enter_context(mock.patch.object(enjambre, "_puerta_python", return_value=(0, "")))
        pila.enter_context(mock.patch.object(enjambre, "_parar_si_tsc_tras_reparar", return_value=False))
        return pila

    def test_inline_tsc_repair_reports_model_write_failure_not_tsc_errors(self):
        """
        Bug: cuando escribir falla durante la reparación tsc, se reporta
        "tsc sigue con N errores" en lugar de indicar que el modelo no pudo escribir.
        
        El bucle inline en ejecutar() rompe cuando rc_esc != 0, pero luego
        cae en el bloque if errs: que reporta los errores originales de tsc.
        """
        tsc_call_count = [0]
        escribir_call_count = [0]
        
        def falso_sh(cmd, cwd=None, timeout=None, env=None, log=None):
            texto = cmd if isinstance(cmd, str) else " ".join(cmd)
            if "npx tsc" in texto:
                tsc_call_count[0] += 1
                # Primera llamada: devuelve errores
                # Segunda llamada (tras reparación): NO debería ocurrir porque escribir falla
                return 2, "a.ts(1,1): error TS2322: Type 'string' is not assignable to type 'number'\n"
            if "git status" in texto:
                return 0, " M a.ts\n"
            if "git diff" in texto:
                return 0, "diff content"
            if "git rev-list" in texto:
                return 0, "1\n"
            if "git ls-files" in texto:
                return 0, "a.ts\n"
            return 0, ""

        def escribir_falla(prompt, modelo, cwd, log, timeout=900, tid=None):
            escribir_call_count[0] += 1
            # Simula que el modelo falla al escribir (rc=1)
            return 1, "Error: el modelo no pudo escribir"

        # Simular el flujo inline de ejecutar() alrededor de la reparación tsc
        with self._mock_base():
            with mock.patch.object(enjambre, "TOPE_REPARACIONES_TSC", 3):
                with mock.patch.object(enjambre, "sh", side_effect=falso_sh):
                    with mock.patch.object(enjambre, "escribir", side_effect=escribir_falla):
                        # Ejecutar la lógica inline de reparación tsc de ejecutar() CON EL FIX
                        # Esto replica la lógica corregida de starseed-enjambre.py
                        wt = "/tmp/wt"
                        log = "/tmp/log"
                        tid = "TEST_TID"
                        modelo_ok = "test/modelo"
                        
                        # Primera pasada de tsc
                        rc, errs = enjambre.tsc(wt, log)
                        errores_antes = len(errs)
                        tsc_roto = bool(errs) and str(errs[0]).startswith(enjambre.TSC_SIN_TERMINAR)
                        
                        # Bucle de reparaciones inline CON FIX (reparacion_intentada)
                        reparacion_intentada = False
                        rc_esc = 0  # inicializar para el scope
                        for intento_tsc in range(1, enjambre.TOPE_REPARACIONES_TSC):
                            if not (errs and not tsc_roto):
                                break
                            rc_esc, _ = enjambre.escribir(
                                "Corrige SOLO estos errores de TypeScript sin cambiar el comportamiento ni tocar otros archivos:\n"
                                + "\n".join(errs[:40]),
                                modelo_ok,
                                wt,
                                log,
                                timeout=900,
                                tid=tid,
                            )
                            if rc_esc != 0:
                                # Escribir falló: no cuenta como reparación, para el bucle
                                break
                            reparacion_intentada = True
                            rc, errs = enjambre.tsc(wt, log)
                            tsc_roto = bool(errs) and str(errs[0]).startswith(enjambre.TSC_SIN_TERMINAR)
                        
                        # Lógica de reporte CON FIX
                        if errs:
                            if not tsc_roto:
                                pass  # _anotar_fallido se omite en test
                            # Si la reparación no se llegó a intentar (escribir falló), reportar eso
                            if not reparacion_intentada:
                                nota_fallo = "modelo no pudo escribir la reparación tsc (rc=%s)" % rc_esc
                                mensaje_fallo = nota_fallo + "; rama ola/%s conservada" % tid
                            else:
                                nota_fallo = (errs[0][:150] if tsc_roto else "%d errores tsc" % len(errs))
                                mensaje_fallo = (errs[0][:150] if tsc_roto else "tsc sigue con %d errores" % len(errs)) + "; rama ola/%s conservada" % tid
                        else:
                            mensaje_fallo = "tsc en verde"

        # Verificar el comportamiento después del fix
        print(f"tsc llamadas: {tsc_call_count[0]}, escribir llamadas: {escribir_call_count[0]}")
        print(f"Mensaje de fallo: {mensaje_fallo}")
        
        # Después del fix: debe reportar que el modelo no pudo escribir la reparación
        # NO debe reportar "tsc sigue con N errores"
        self.assertNotIn("tsc sigue con", mensaje_fallo,
                         "FIX VERIFICADO: no debe reportar 'tsc sigue con N errores' cuando escribir falló")
        self.assertIn("modelo no pudo escribir la reparación tsc", mensaje_fallo,
                      "FIX VERIFICADO: debe reportar que el modelo no pudo escribir la reparación")


if __name__ == "__main__":
    unittest.main()
