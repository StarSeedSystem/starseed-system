# -*- coding: utf-8 -*-
"""(SUP1208E) Quien lee progreso.json, pregunta a GitHub y escribe, no pisa lo que otros escribieron en ese rato, y lo
que se acaba de mandar a la nube no se vuelve a mandar por una nota de «devuelta» de un envío anterior."""

import datetime
import importlib.util
import json
import os
import sys
import tempfile
import unittest
from unittest import mock

DIRECTORIO = os.path.dirname(os.path.abspath(__file__))
if DIRECTORIO not in sys.path:
    sys.path.insert(0, DIRECTORIO)

import guardia_progreso as GP  # noqa: E402
import repartir_nube as RN  # noqa: E402
import vigia_runs_nube as VR  # noqa: E402

_spec = importlib.util.spec_from_file_location("director_nube_sup1208e", os.path.join(DIRECTORIO, "director-nube.py"))
D = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(D)


class Base(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.raiz = tmp.name
        self.ruta = os.path.join(self.raiz, "starseed_memory_root", "olas", "progreso.json")
        os.makedirs(os.path.dirname(self.ruta))
        os.makedirs(os.path.join(self.raiz, "enjambre", "colas"))
        p = mock.patch.object(GP, "CERROJO", os.path.join(self.raiz, "progreso.lock"))
        p.start()
        self.addCleanup(p.stop)

    def poner(self, **tareas):
        with open(self.ruta, "w", encoding="utf-8") as f:
            json.dump(tareas, f)

    def leer(self):
        with open(self.ruta, encoding="utf-8") as f:
            return json.load(f)

    def otro_escribe(self, **cambios):
        """Otro proceso escribe mientras tanto."""
        self.poner(**dict(self.leer(), **cambios))


class CambiarSiSiguenIgual(Base):
    def test_solo_toca_lo_suyo_y_solo_si_sigue_igual(self):
        visto = {"A": {"estado": "reasignada"}, "B": {"estado": "reasignada"}, "C": {"estado": "pendiente"}}
        self.poner(**visto)
        cambiado = dict(visto, A={"estado": "pendiente"}, B={"estado": "pendiente"})
        self.otro_escribe(B={"estado": "commit"}, C={"estado": "sustituida"}, D={"estado": "en_curso"})
        self.assertEqual(GP.cambiar_si_siguen_igual(self.ruta, visto, cambiado, ["A", "B"]), ["A"])
        self.assertEqual({k: v["estado"] for k, v in self.leer().items()},
                         {"A": "pendiente", "B": "commit", "C": "sustituida", "D": "en_curso"})


class DirectorNube(Base):
    def test_lo_que_otros_escriben_mientras_baja_de_github_no_se_pierde(self):
        self.poner(VARADA={"estado": "reasignada", "medio": "nube"}, NUEVA={"estado": "pendiente"},
                   RANCIA={"estado": "pendiente"})

        def bajar(ids, timeout=90):
            self.otro_escribe(NUEVA={"estado": "reasignada", "medio": "nube"}, RANCIA={"estado": "sustituida"})
            return {}

        with mock.patch.object(D, "RAIZ", self.raiz), mock.patch.object(D, "veredictos_del_ultimo_run", bajar), \
                mock.patch.object(D, "ordenar_reapertura_en_colas_vivas", lambda *a: None), \
                mock.patch.object(D, "_ULTIMO_RESUMEN", [{"runs": []}]):
            ids, _ = D.reclamar_varadas_de_la_nube(0)
        self.assertEqual(ids, ["VARADA"])
        self.assertEqual({k: v["estado"] for k, v in self.leer().items()},
                         {"VARADA": "pendiente", "NUEVA": "reasignada", "RANCIA": "sustituida"})


class VigiaRuns(Base):
    def test_lo_que_otros_escriben_mientras_pregunta_a_github_no_se_pierde(self):
        ahora = datetime.datetime(2026, 12, 8, 12, 0).timestamp()
        self.poner(VARADA={"estado": "reasignada", "medio": "nube", "nota": "movida a nube-gh (run 111)"},
                   RANCIA={"estado": "pendiente"})

        def api(run):
            self.otro_escribe(RANCIA={"estado": "sustituida"})
            return "completed"

        with mock.patch.object(VR, "_avisar", lambda t: None), mock.patch.object(VR, "_ps_args", lambda: ""), \
                mock.patch.object(VR, "veredictos_en_cache", lambda ids: {}), \
                mock.patch.object(RN, "anotar_reaperturas", lambda *a: None):
            VR.devolver_varadas({"runs": []}, self.raiz, ahora=ahora, estado_run=api)
        self.assertEqual({k: v["estado"] for k, v in self.leer().items()}, {"VARADA": "pendiente", "RANCIA": "sustituida"})


class EnVuelo(unittest.TestCase):
    AHORA = datetime.datetime(2026, 12, 8, 11, 56).timestamp()
    COLAS = [("cola-nube-20261208-1151.json", ["X"])]

    def _vuelo(self, t):
        return RN.en_vuelo(self.COLAS, self.AHORA, progreso={"X": {
            "estado": "pendiente", "t": t, "nota": "devuelta de la nube 20261208: no quedaba ningún run en marcha"}})

    def test_una_vuelta_anterior_a_este_envio_no_cuenta(self):
        self.assertEqual(self._vuelo("2026-12-08 11:31:19"), {"X"})

    def test_una_vuelta_posterior_si_cuenta(self):
        self.assertEqual(self._vuelo("2026-12-08 11:55:00"), set())


if __name__ == "__main__":
    unittest.main()
