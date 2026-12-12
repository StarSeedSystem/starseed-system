# -*- coding: utf-8 -*-
"""(DIR1212A) El director de flujo reabre SOLO los fantasmas y escribe progreso.json sin pisar a nadie.

Antes, con un solo fantasma, devolvía a «pendiente» todas las tareas en curso (también las que tenían
latido vivo) y reescribía progreso.json entero desde una lectura que, si fallaba, valía {}."""

import json
import os
import sys
import tempfile
import time
import unittest
from unittest import mock

DIRECTORIO = os.path.dirname(os.path.abspath(__file__))
if DIRECTORIO not in sys.path:
    sys.path.insert(0, DIRECTORIO)

import director_flujo as DF  # noqa: E402
import guardia_progreso as GP  # noqa: E402


class Base(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.dir = tmp.name
        self.ruta = os.path.join(self.dir, "progreso.json")
        p = mock.patch.object(GP, "CERROJO", os.path.join(self.dir, "progreso.lock"))
        p.start()
        self.addCleanup(p.stop)

    def escribir(self, datos):
        with open(self.ruta, "w", encoding="utf-8") as f:
            json.dump(datos, f)

    def leer(self):
        with open(self.ruta, encoding="utf-8") as f:
            return json.load(f)


class TestFotoGuardaLosIds(unittest.TestCase):
    def test_la_foto_dice_que_tareas_son_fantasmas(self):
        ahora = time.time()
        datos = {
            "progreso": {"VIVA": {"estado": "en_curso"}, "MUERTA": {"estado": "en_curso"},
                         "QUIETA": {"estado": "en_curso"}},
            "latidos": {"latidos-x.json": {"tareas": {
                "VIVA": {"fase": "escribiendo", "quieto_segundos": 10},
                "QUIETA": {"fase": "escribiendo", "quieto_segundos": DF.FANTASMA_QUIETO_S + 60},
            }}},
        }

        def leer(nombre=None):
            if nombre is None:
                raise TypeError
            return datos.get(nombre, {})

        foto = DF.leer_foto(ahora=ahora, leer=leer)
        self.assertEqual(sorted(foto["fantasmas_ids"]), ["MUERTA", "QUIETA"])
        self.assertEqual(foto["fantasmas"], 2)


class TestSoloFantasmasEnMemoria(unittest.TestCase):
    def test_no_reabre_las_que_tienen_latido(self):
        progreso = {"VIVA": {"estado": "en_curso"}, "MUERTA": {"estado": "en_curso"}}
        foto = {"en_curso": ["VIVA", "MUERTA"], "fantasmas": 1, "fantasmas_ids": ["MUERTA"], "progreso": progreso}
        r = DF.aplicar_reabrir_fantasma(foto, time.time())
        self.assertEqual(r["ids"], ["MUERTA"])
        self.assertEqual(progreso["VIVA"]["estado"], "en_curso")
        self.assertEqual(progreso["MUERTA"]["estado"], "pendiente")

    def test_sin_ids_no_reabre_nada(self):
        progreso = {"T1": {"estado": "en_curso"}}
        r = DF.aplicar_reabrir_fantasma({"en_curso": ["T1"], "fantasmas": 1, "progreso": progreso}, time.time())
        self.assertEqual(r["reabiertos"], 0)
        self.assertEqual(progreso["T1"]["estado"], "en_curso")


class TestEnDisco(Base):
    def test_escribe_solo_el_fantasma_y_conserva_lo_demas(self):
        self.escribir({"VIVA": {"estado": "en_curso"}, "MUERTA": {"estado": "en_curso"},
                       "HECHA": {"estado": "commit"}})
        r = DF.aplicar_reabrir_fantasma({"fantasmas_ids": ["MUERTA"]}, time.time(), ruta=self.ruta)
        self.assertEqual(r["ids"], ["MUERTA"])
        d = self.leer()
        self.assertEqual(d["VIVA"]["estado"], "en_curso")
        self.assertEqual(d["MUERTA"]["estado"], "pendiente")
        self.assertEqual(d["HECHA"]["estado"], "commit")

    def test_progreso_ilegible_no_se_pisa(self):
        with open(self.ruta, "w", encoding="utf-8") as f:
            f.write('{"MUERTA": {"estado": "en_cur')  # medio archivo
        with mock.patch.object(GP, "_hubo_progreso", return_value=True):
            r = DF.aplicar_reabrir_fantasma({"fantasmas_ids": ["MUERTA"]}, time.time(), ruta=self.ruta)
        self.assertEqual(r["reabiertos"], 0)
        with open(self.ruta, encoding="utf-8") as f:
            self.assertEqual(f.read(), '{"MUERTA": {"estado": "en_cur')

    def test_si_otro_la_cerro_entre_medias_no_la_reabre(self):
        self.escribir({"MUERTA": {"estado": "en_curso"}})
        original = GP.cambiar_si_siguen_igual

        def con_carrera(ruta, visto, cambiado, ids, espera_s=60):
            self.escribir({"MUERTA": {"estado": "commit"}})  # el orquestador la cierra justo ahora
            return original(ruta, visto, cambiado, ids, espera_s)

        with mock.patch.object(GP, "cambiar_si_siguen_igual", side_effect=con_carrera):
            r = DF.aplicar_reabrir_fantasma({"fantasmas_ids": ["MUERTA"]}, time.time(), ruta=self.ruta)
        self.assertEqual(r["reabiertos"], 0)
        self.assertEqual(self.leer()["MUERTA"]["estado"], "commit")

    def test_respeta_el_envoltorio_tareas(self):
        self.escribir({"tareas": {"MUERTA": {"estado": "en_curso"}, "VIVA": {"estado": "en_curso"}}, "v": 2})
        r = DF.aplicar_reabrir_fantasma({"fantasmas_ids": ["MUERTA"]}, time.time(), ruta=self.ruta)
        self.assertEqual(r["ids"], ["MUERTA"])
        d = self.leer()
        self.assertEqual(d["v"], 2)
        self.assertEqual(d["tareas"]["MUERTA"]["estado"], "pendiente")
        self.assertEqual(d["tareas"]["VIVA"]["estado"], "en_curso")


if __name__ == "__main__":
    unittest.main()
