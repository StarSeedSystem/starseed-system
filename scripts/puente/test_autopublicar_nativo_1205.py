#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""(SUP1205E) La autopublicación decide si el rojo de la CI es «solo lo nativo» por los jobs del run, no por el
texto del registro.

El 05-12 la búsqueda de «tauri» + «cargo check» + «fail…» en el final de `gh run view --log-failed` (que además
pierde el nombre del job) publicó cuatro candidatos con la web («Typecheck · Unit · Mesh · Build») en rojo
(ac800ca8, 5ce903cd, 47d2974a y d71583f8: el registro del macOS cancelado trae esas palabras) y frenó 6bc10d28, con
la web en verde (solo Android en rojo y macOS cancelado; su registro no dice «cargo check»).
Sin red, sin git real, sin canal ni ~/.starseed: todo pasa por un Medios falso y el aviso nativo va de mentira."""
import os
import sys
import unittest
from unittest import mock

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import autopublicar as A  # noqa: E402
from test_autopublicar import SHA, T0, Falso, run  # noqa: E402

WEB = "Typecheck · Unit · Mesh · Build"


def job(nombre, conclusion, estado="completed"):
    return {"name": nombre, "status": estado, "conclusion": conclusion}


# d71583f849 (run 47511472422): la web en rojo, las pruebas nativas en rojo y macOS cancelado.
JOBS_WEB_ROJA = [job(WEB, "failure"), job("Tauri · cargo check", "success"),
                 job("Tauri · cargo check (macos-14)", "cancelled"),
                 job("Tauri · cargo check (windows-latest)", "success"),
                 job("Tauri · pruebas nativas (Linux)", "failure"),
                 job("Tauri · cargo check (android)", "success")]
# 9471e50a92 (run 47532120303): la web en rojo y además cargo check en rojo.
JOBS_WEB_Y_CARGO_ROJOS = [job(WEB, "failure"), job("Tauri · cargo check", "failure"),
                          job("Tauri · cargo check (macos-14)", "cancelled"),
                          job("Tauri · cargo check (windows-latest)", "failure"),
                          job("Tauri · pruebas nativas (Linux)", "failure"),
                          job("Tauri · cargo check (android)", "failure")]
# 6bc10d2827 (run 47526017546): la web en verde; solo Android en rojo y macOS cancelado.
JOBS_SOLO_NATIVO = [job(WEB, "success"), job("Tauri · cargo check", "success"),
                    job("Tauri · cargo check (macos-14)", "cancelled"),
                    job("Tauri · pruebas nativas (Linux)", "success"),
                    job("Tauri · cargo check (windows-latest)", "success"),
                    job("Tauri · cargo check (android)", "failure")]
# DIR1214C: la web en verde; todos los jobs no verdes son 'cancelled' (otro run lo sustituyó).
JOBS_SOLO_CANCELADOS = [job(WEB, "success"), job("Tauri · cargo check", "success"),
                        job("Tauri · cargo check (macos-14)", "cancelled"),
                        job("Tauri · pruebas nativas (Linux)", "success"),
                        job("Tauri · cargo check (windows-latest)", "success"),
                        job("Tauri · cargo check (android)", "cancelled")]
# Lo que traía el registro de un run con la web en rojo (la búsqueda de texto lo daba por «solo Tauri»).
LOG_CON_TAURI = ("Compiling tauri v2.5.0\nrunning cargo check for the Tauri app\n"
                 "test ble::pruebas::nucleo_envia_recibe_acusa_y_cierra ... FAILED\n"
                 "FAIL src/lib/nativa/__tests__/contrato-rust.test.ts\n##[error]Process completed with exit code 1.")
# Lo que traía el registro con solo Android en rojo (sin «cargo check» en el texto).
LOG_ANDROID = ("Wrong version in preinstalled sdkmanager\n"
               "Downloading commandline tools from "
               "https://dl.google.com/android/repository/commandlinetools-linux-13_latest.zip\n"
               "HTTPError: Unexpected HTTP response: 404")


class ConJobs(Falso):
    """Falso que además contesta la ruta de los jobs de un run (None si no se le dan: GitHub sin contestar)."""

    def __init__(self, jobs=None, **o):
        Falso.__init__(self, **o)
        self.jobs = jobs

    def gh(self, ruta):
        if "/jobs" in ruta:
            return None if self.jobs is None else {"jobs": list(self.jobs)}
        return Falso.gh(self, ruta)


def a_main(m):
    return [p for p in m.pushes if p[-1].endswith(":main")]


class RojoSoloNativo(unittest.TestCase):
    def test_la_web_en_rojo_nunca_es_solo_nativo(self):
        self.assertFalse(A.rojo_solo_nativo(JOBS_WEB_ROJA))
        self.assertFalse(A.rojo_solo_nativo(JOBS_WEB_Y_CARGO_ROJOS))

    def test_solo_android_en_rojo_y_macos_cancelado_es_solo_nativo(self):
        self.assertTrue(A.rojo_solo_nativo(JOBS_SOLO_NATIVO))

    def test_pruebas_nativas_en_rojo_con_la_web_en_verde_es_solo_nativo(self):
        self.assertTrue(A.rojo_solo_nativo([job(WEB, "success"), job("Tauri · pruebas nativas (Linux)", "failure")]))

    def test_la_web_cancelada_o_sin_tiempo_frena(self):
        for c in ("cancelled", "timed_out", "action_required", "startup_failure"):
            self.assertFalse(A.rojo_solo_nativo([job(WEB, c), job("Tauri · cargo check", "failure")]), c)

    def test_otro_job_que_no_es_nativo_en_rojo_frena(self):
        self.assertFalse(A.rojo_solo_nativo([job(WEB, "success"), job("verify", "failure"),
                                             job("Tauri · cargo check", "failure")]))

    def test_todo_en_verde_no_es_un_rojo_nativo(self):
        self.assertFalse(A.rojo_solo_nativo([job(WEB, "success"), job("Tauri · cargo check (android)", "skipped")]))

    def test_sin_jobs_sin_terminar_o_con_conclusion_rara_frena(self):
        for jobs in (None, [], "x", [1], [job("Tauri · cargo check", "failure", estado="in_progress")],
                     [job(WEB, "success"), job("Tauri · cargo check", None)],
                     [job(WEB, "success"), job("Tauri · cargo check", "stale")]):
            self.assertFalse(A.rojo_solo_nativo(jobs), jobs)

    def test_jobs_no_verdes_en_orden(self):
        self.assertEqual(A.jobs_no_verdes(JOBS_SOLO_NATIVO),
                         ["Tauri · cargo check (macos-14)", "Tauri · cargo check (android)"])
        self.assertEqual(A.jobs_no_verdes(None), [])


class SoloCancelados(unittest.TestCase):
    """Pruebas de la función pura `solo_cancelados` (DIR1214C)."""

    def test_todos_no_verdes_son_cancelled_true(self):
        self.assertTrue(A.solo_cancelados(JOBS_SOLO_CANCELADOS))

    def test_hay_un_failure_false(self):
        self.assertFalse(A.solo_cancelados(JOBS_SOLO_NATIVO))

    def test_web_en_rojo_false(self):
        self.assertFalse(A.solo_cancelados(JOBS_WEB_ROJA))

    def test_web_y_cargo_en_rojo_false(self):
        self.assertFalse(A.solo_cancelados(JOBS_WEB_Y_CARGO_ROJOS))

    def test_sin_jobs_false(self):
        for jobs in (None, [], "x", [1]):
            self.assertFalse(A.solo_cancelados(jobs), jobs)

    def test_job_sin_terminar_false(self):
        self.assertFalse(A.solo_cancelados([job(WEB, "success"), job("Tauri · cargo check", "failure", estado="in_progress")]))

    def test_job_con_conclusion_none_false(self):
        self.assertFalse(A.solo_cancelados([job(WEB, "success"), job("Tauri · cargo check", None)]))

    def test_job_con_conclusion_rara_false(self):
        self.assertFalse(A.solo_cancelados([job(WEB, "success"), job("Tauri · cargo check", "stale")]))


class DecisionDelCi(unittest.TestCase):
    def setUp(self):
        # Publicar con aviso escribe el estado real y el canal principal: aquí va de mentira (y se cuenta).
        p = mock.patch.object(A, "_escribir_nativo_rojo")
        self.nativo = p.start()
        self.addCleanup(p.stop)

    def test_ci_en_rojo_con_la_web_en_rojo_frena_aunque_el_registro_hable_de_tauri(self):
        m = ConJobs(jobs=JOBS_WEB_ROJA, runs=[run("completed", "cancelled")], log_fallido=LOG_CON_TAURI)
        e = A.pasada(m, {"fase": "ci", "sha": SHA, "desde": T0}, T0 + 600)
        self.assertEqual(e["fase"], "bloqueado")
        self.assertEqual(a_main(m), [])
        self.nativo.assert_not_called()

    def test_ci_en_rojo_solo_en_lo_nativo_publica_con_aviso(self):
        m = ConJobs(jobs=JOBS_SOLO_NATIVO, runs=[run("completed", "cancelled")], log_fallido=LOG_ANDROID)
        e = A.pasada(m, {"fase": "ci", "sha": SHA, "desde": T0}, T0 + 600)
        self.assertEqual(e["fase"], "verificando")
        self.assertEqual(a_main(m), [["push", "origin", "%s:main" % SHA]])
        self.nativo.assert_called_once()
        self.assertTrue(any("Tauri · cargo check (android)" in a for a in m.avisos), m.avisos)

    def test_ci_en_rojo_sin_poder_leer_los_jobs_frena(self):
        m = ConJobs(jobs=None, runs=[run("completed", "failure")], log_fallido=LOG_CON_TAURI)
        e = A.pasada(m, {"fase": "ci", "sha": SHA, "desde": T0}, T0 + 600)
        self.assertEqual(e["fase"], "bloqueado")
        self.assertEqual(a_main(m), [])
        self.nativo.assert_not_called()

    def test_run_que_no_cierra_con_la_web_y_cargo_check_en_rojo_frena(self):
        m = ConJobs(jobs=JOBS_WEB_Y_CARGO_ROJOS, runs=[run("in_progress", None)], log_fallido=LOG_CON_TAURI)
        e = A.pasada(m, {"fase": "ci", "sha": SHA, "desde": T0}, T0 + A.CI_TOPE_S + 1)
        self.assertEqual(e["fase"], "bloqueado")
        self.assertEqual(a_main(m), [])
        self.nativo.assert_not_called()

    def test_run_que_no_cierra_con_solo_lo_nativo_en_rojo_publica_con_aviso(self):
        m = ConJobs(jobs=JOBS_SOLO_NATIVO, runs=[run("in_progress", None)], log_fallido=LOG_ANDROID)
        e = A.pasada(m, {"fase": "ci", "sha": SHA, "desde": T0}, T0 + A.CI_TOPE_S + 1)
        self.assertEqual(e["fase"], "verificando")
        self.assertEqual(a_main(m), [["push", "origin", "%s:main" % SHA]])
        self.nativo.assert_called_once()

    # DIR1214C: tests para solo cancelados (no es un fallo, no se llama a _escribir_nativo_rojo)
    def test_ci_en_rojo_solo_cancelados_no_llama_nativo_rojo(self):
        m = ConJobs(jobs=JOBS_SOLO_CANCELADOS, runs=[run("completed", "cancelled")], log_fallido=LOG_ANDROID)
        e = A.pasada(m, {"fase": "ci", "sha": SHA, "desde": T0}, T0 + 600)
        self.assertEqual(e["fase"], "verificando")
        self.assertEqual(a_main(m), [["push", "origin", "%s:main" % SHA]])
        self.nativo.assert_not_called()
        self.assertTrue(any("lo nativo se canceló (otro run lo sustituyó), no es un fallo" in a for a in m.avisos), m.avisos)

    def test_run_que_no_cierra_con_solo_cancelados_no_llama_nativo_rojo(self):
        m = ConJobs(jobs=JOBS_SOLO_CANCELADOS, runs=[run("in_progress", None)], log_fallido=LOG_ANDROID)
        e = A.pasada(m, {"fase": "ci", "sha": SHA, "desde": T0}, T0 + A.CI_TOPE_S + 1)
        self.assertEqual(e["fase"], "verificando")
        self.assertEqual(a_main(m), [["push", "origin", "%s:main" % SHA]])
        self.nativo.assert_not_called()
        self.assertTrue(any("lo nativo se canceló (otro run lo sustituyó), no es un fallo" in a for a in m.avisos), m.avisos)


if __name__ == "__main__":
    unittest.main()
