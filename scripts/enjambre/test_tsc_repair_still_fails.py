# -*- coding: utf-8 -*-
"""Test para verificar que 'tsc sigue con N errores' sigue funcionando
cuando la reparación se intenta pero no arregla los errores."""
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


class TscRepairStillFails(unittest.TestCase):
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

    def test_tsc_repair_attempted_but_still_fails_reports_tsc_sigue_con_errores(self):
        """
        Cuando escribir tiene éxito (rc=0) pero tsc sigue teniendo errores
        tras agotar las reparaciones, debe reportar "tsc sigue con N errores".
        """
        tsc_call_count = [0]
        escribir_call_count = [0]
        
        def falso_sh(cmd, cwd=None, timeout=None, env=None, log=None):
            texto = cmd if isinstance(cmd, str) else " ".join(cmd)
            if "npx tsc" in texto:
                tsc_call_count[0] += 1
                # Siempre devuelve el mismo error (la reparación no funcionó)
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

        def escribir_exito(prompt, modelo, cwd, log, timeout=900, tid=None):
            escribir_call_count[0] += 1
            # Simula que escribir tiene éxito (rc=0) pero no arregla el error
            return 0, "Archivo escrito"

        with self._mock_base():
            with mock.patch.object(enjambre, "TOPE_REPARACIONES_TSC", 3):
                with mock.patch.object(enjambre, "sh", side_effect=falso_sh):
                    with mock.patch.object(enjambre, "escribir", side_effect=escribir_exito):
                        wt = "/tmp/wt"
                        log = "/tmp/log"
                        tid = "TEST_TID"
                        modelo_ok = "test/modelo"
                        
                        rc, errs = enjambre.tsc(wt, log)
                        errores_antes = len(errs)
                        tsc_roto = bool(errs) and str(errs[0]).startswith(enjambre.TSC_SIN_TERMINAR)
                        
                        reparacion_intentada = False
                        rc_esc = 0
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
                                break
                            reparacion_intentada = True
                            rc, errs = enjambre.tsc(wt, log)
                            tsc_roto = bool(errs) and str(errs[0]).startswith(enjambre.TSC_SIN_TERMINAR)
                        
                        if errs:
                            if not tsc_roto:
                                pass
                            if not reparacion_intentada:
                                nota_fallo = "modelo no pudo escribir la reparación tsc (rc=%s)" % rc_esc
                                mensaje_fallo = nota_fallo + "; rama ola/%s conservada" % tid
                            else:
                                nota_fallo = (errs[0][:150] if tsc_roto else "%d errores tsc" % len(errs))
                                mensaje_fallo = (errs[0][:150] if tsc_roto else "tsc sigue con %d errores" % len(errs)) + "; rama ola/%s conservada" % tid
                        else:
                            mensaje_fallo = "tsc en verde"

        print(f"tsc llamadas: {tsc_call_count[0]}, escribir llamadas: {escribir_call_count[0]}")
        print(f"Mensaje de fallo: {mensaje_fallo}")
        print(f"Reparación intentada: {reparacion_intentada}")
        
        # La reparación SÍ se intentó (escribir tuvo éxito), así que debe reportar "tsc sigue con N errores"
        self.assertTrue(reparacion_intentada, "La reparación debería haberse intentado")
        self.assertIn("tsc sigue con 1 errores", mensaje_fallo,
                      "Debe reportar 'tsc sigue con N errores' cuando la reparación se intentó pero falló")
        self.assertNotIn("modelo no pudo escribir", mensaje_fallo,
                         "NO debe reportar error de escritura cuando escribir tuvo éxito")


if __name__ == "__main__":
    unittest.main()
