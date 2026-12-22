#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""AUD1217B-B2 · GitHub baja a un job cuando los últimos runs acaban sin éxito, y vuelve con uno verde.

  python3 -m unittest scripts/puente/test_contenedores_freno_cero.py
"""
import os
import subprocess
import sys
import unittest
from unittest import mock

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import buscar_capacidad as BC  # noqa: E402
import contenedores_nube as C  # noqa: E402

ROJO, VERDE = "failure", "success"


class FrenoPuro(unittest.TestCase):
    def test_seis_de_ocho_sin_exito_dejan_un_job_y_dicen_por_que(self):
        jobs, motivo = C.freno_gh(7, [ROJO] * 6 + [VERDE] * 2)
        self.assertEqual(jobs, 1)
        self.assertIn("6 de los últimos 8", motivo)
        self.assertIn("vuelve a 7", motivo)

    def test_cinco_no_frenan(self):
        self.assertEqual(C.freno_gh(7, [ROJO] * 5 + [VERDE] * 3), (7, ""))

    def test_un_run_verde_el_mas_nuevo_quita_el_freno(self):
        self.assertEqual(C.freno_gh(7, [VERDE] + [ROJO] * 7), (7, ""))

    def test_un_verde_antiguo_no_lo_quita(self):
        self.assertEqual(C.freno_gh(7, [ROJO, VERDE] + [ROJO] * 6)[0], 1)

    def test_solo_miran_los_ultimos_ocho(self):
        self.assertEqual(C.freno_gh(7, [ROJO] * 5 + [VERDE] * 3 + [ROJO] * 20), (7, ""))

    def test_lo_que_no_es_exito_cuenta_y_lo_que_no_acabo_no(self):
        self.assertEqual(C.freno_gh(7, ["timed_out", "cancelled"] + [ROJO] * 4)[0], 1)
        self.assertEqual(C.freno_gh(7, ["", None] + [ROJO] * 5), (7, ""))

    def test_sin_datos_no_frena(self):
        self.assertEqual(C.freno_gh(7, []), (7, ""))
        self.assertEqual(C.freno_gh(7, None), (7, ""))

    def test_nunca_sube_los_jobs(self):
        self.assertEqual(C.freno_gh(0, [ROJO] * 8), (0, ""))
        self.assertEqual(C.freno_gh(1, [ROJO] * 8), (1, ""))


class CatalogoConFreno(unittest.TestCase):
    CAT = C.CATALOGO["nube-gh"]

    def _medir(self, escritores, leer):
        with mock.patch.object(BC, "escritores_en_la_nube", lambda *a, **k: list(escritores)):
            return C._catalogo_gh_medido(self.CAT, leer)

    def test_frena_y_lo_dice_en_coste(self):
        libre = self._medir(["nvidia", "opencode"], lambda: [VERDE] * 8)
        self.assertGreater(libre["jobs_simultaneos"], 1)
        self.assertNotIn("freno", libre["coste"])
        frenado = self._medir(["nvidia", "opencode"], lambda: [ROJO] * 8)
        self.assertEqual(frenado["jobs_simultaneos"], 1)
        self.assertIn("8 de los últimos 8", frenado["coste"])
        self.assertIn("nvidia", frenado["coste"])
        self.assertEqual(self.CAT["jobs_simultaneos"], 3)  # el catálogo base no se toca

    def test_sin_escritor_sigue_siendo_cero_y_no_pregunta_a_github(self):
        leer = mock.Mock(return_value=[ROJO] * 8)
        self.assertEqual(self._medir([], leer)["jobs_simultaneos"], 0)
        leer.assert_not_called()

    def test_si_la_lectura_falla_no_frena_ni_pierde_los_escritores(self):
        c = self._medir(["nvidia", "opencode"], mock.Mock(side_effect=OSError("sin red")))
        self.assertGreater(c["jobs_simultaneos"], 1)
        self.assertIn("nvidia", c["coste"])


class LecturaDeRuns(unittest.TestCase):
    def _leer(self, **kw):
        with mock.patch.object(C.subprocess, "run", **kw) as run, mock.patch.object(C.sys, "stderr"):
            return C._conclusiones_gh(), run

    def test_una_sola_llamada_con_tope_de_tiempo(self):
        hecho = subprocess.CompletedProcess([], 0, '[{"conclusion": "failure"}, {"conclusion": "success"}]', "")
        leido, run = self._leer(return_value=hecho)
        self.assertEqual(leido, [ROJO, VERDE])
        run.assert_called_once()
        self.assertEqual(run.call_args.kwargs["timeout"], C.FRENO_GH_TOPE_S)

    def test_cualquier_fallo_del_medio_da_lista_vacia(self):
        for fallo in (subprocess.TimeoutExpired("gh", 20), FileNotFoundError("gh"),
                      subprocess.CalledProcessError(1, "gh")):
            self.assertEqual(self._leer(side_effect=fallo)[0], [])
        self.assertEqual(self._leer(return_value=subprocess.CompletedProcess([], 0, "no es json", ""))[0], [])


if __name__ == "__main__":
    unittest.main()
