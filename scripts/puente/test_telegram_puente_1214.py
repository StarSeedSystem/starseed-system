#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""(2026-12-14, SUP1214C) Telegram: un aviso que solo cambia la hora o una duración es el mismo aviso.

El 14-12 el canal mandó al chat 280 veces el aviso de TokenRouter («… hasta 01:07», «… hasta 01:08»…) y
83 veces «ATASCO: … N min sin avanzar» con 73 textos distintos: la clave de SUP1213C comparaba el texto
exacto. Las cantidades (los GB del disco) sí hacen otro aviso. Sin red: solo funciones puras.
"""
import importlib.util
import pathlib
import unittest

RUTA = pathlib.Path(__file__).with_name("telegram-puente.py")
SPEC = importlib.util.spec_from_file_location("telegram_puente_1214", RUTA)
P = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(P)

T0 = 1_800_000_000.0
TOKEN = ("clave TOKENROUTER_API_KEY (hermes) de tokenrouter agotada: sonda: clave rechazada (401) → paso a "
         "ninguna; sin claves de este proveedor, hasta %s")
ATASCO = "ATASCO: orquestador vivo, 0 trabajadores y %d min sin avanzar y no hay nada que yo pueda resolver solo"
DISCO = "DISCO al límite: quedan %d GB. Con el disco así no arranca nada pesado"


def _linea(texto, tipo="aviso", quien="enjambre"):
    return {"tipo": tipo, "quien": quien, "texto": texto}


def _repite(primera, segunda, ventana=None):
    ventana = ventana or P.CANAL_REPITE_S
    enviados = {}
    P.anotar_vigilancia(primera, enviados, T0, ventana)
    return P.vigilancia_reciente(segunda, enviados, T0 + 60, ventana)


class TestHorasYDuraciones(unittest.TestCase):
    def test_tokenrouter_con_otra_hora_es_el_mismo_aviso(self):
        self.assertTrue(_repite(_linea(TOKEN % "01:07"), _linea(TOKEN % "01:08")))
        self.assertTrue(_repite(_linea(TOKEN % "9:59"), _linea(TOKEN % "10:00:30")))

    def test_atasco_con_otros_minutos_es_el_mismo_aviso(self):
        a = _linea(ATASCO % 57, tipo="error", quien="director")
        b = _linea(ATASCO % 246, tipo="error", quien="director")
        self.assertTrue(_repite(a, b))

    def test_el_disco_que_baja_es_otro_aviso(self):
        a = _linea(DISCO % 4, tipo="error", quien="director")
        b = _linea(DISCO % 3, tipo="error", quien="director")
        self.assertFalse(_repite(a, b))
        self.assertTrue(_repite(a, _linea(DISCO % 4, tipo="error", quien="director")))

    def test_otro_texto_otro_quien_u_otra_tarea_no_se_juntan(self):
        a = _linea(TOKEN % "01:07")
        self.assertFalse(_repite(a, _linea("clave OTRA_KEY agotada, hasta 01:08")))
        self.assertFalse(_repite(a, _linea(TOKEN % "01:08", quien="director")))
        self.assertFalse(_repite(dict(a, tarea="A"), dict(_linea(TOKEN % "01:08"), tarea="B")))

    def test_ids_y_cuentas_no_se_tocan(self):
        a = _linea("Ola MGX1213 integrada · 9 tareas cruzadas a main", tipo="hecho", quien="telegram")
        b = _linea("Ola MGX1213 integrada · 10 tareas cruzadas a main", tipo="hecho", quien="telegram")
        self.assertFalse(_repite(a, b, P.VIGILANCIA_REPITE_S))
        clave = P._clave_vigilancia(_linea("LIB1213E4 y SUP1214C: 3 s, MGX1213-Hb"))
        self.assertIn("LIB1213E4", clave)
        self.assertIn("SUP1214C", clave)
        self.assertIn("MGX1213-Hb", clave)
        self.assertNotIn("3 s", clave)

    def test_la_clave_no_cambia_el_texto_que_se_envia(self):
        linea = _linea(TOKEN % "01:07")
        P._clave_vigilancia(linea)
        self.assertEqual(linea["texto"], TOKEN % "01:07")


if __name__ == "__main__":
    unittest.main()
