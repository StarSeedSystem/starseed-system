#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""(2026-12-13, SUP1213A) Telegram: la cola del canal y los avisos de la vigilancia sin repetir.

El puente leía entero canal.jsonl (26 MB) cada ~6 s, y un aviso de la vigilancia volvía a sonar
cada vez que un mensaje del canal se colaba en medio (39 veces «Ola LIB1213 integrada»). Sin red:
solo archivos en un temporal y funciones puras.
"""
import importlib.util
import json
import os
import pathlib
import tempfile
import unittest

RUTA = pathlib.Path(__file__).with_name("telegram-puente.py")
SPEC = importlib.util.spec_from_file_location("telegram_puente_1213", RUTA)
P = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(P)

T0 = 1_800_000_000.0


def _canal(n, ancho=200):
    d = tempfile.mkdtemp()
    ruta = os.path.join(d, "canal.jsonl")
    with open(ruta, "w", encoding="utf-8") as fh:
        for i in range(n):
            fh.write(json.dumps({"epoch": T0 + i, "texto": "x" * ancho, "i": i}) + "\n")
    return ruta


class TestColaDelCanal(unittest.TestCase):
    def test_corte_en_la_frontera_de_una_linea(self):
        d = tempfile.mkdtemp()
        ruta = os.path.join(d, "c.jsonl")
        with open(ruta, "wb") as fh:
            fh.write(b"a\nb\nc\n")
        self.assertEqual(P._lineas_finales(ruta, 2), ["c"])        # «c\n»
        self.assertEqual(P._lineas_finales(ruta, 3), ["c"])        # «\nc\n»
        self.assertEqual(P._lineas_finales(ruta, 4), ["b", "c"])   # «b\nc\n»
        self.assertEqual(P._lineas_finales(ruta, 99), ["a", "b", "c"])

    def test_lee_solo_la_cola_y_da_lo_nuevo(self):
        ruta = _canal(3000)  # ~700 KB
        nuevas = P.mensajes_canal_desde(ruta, desde_epoch=T0 + 2990, max_bytes=64 * 1024)
        self.assertEqual([f["i"] for f in nuevas], list(range(2991, 3000)))
        cola = P._lineas_finales(ruta, 64 * 1024)
        self.assertLess(len(cola), 3000)
        for linea in cola:  # todas enteras
            json.loads(linea)

    def test_igual_que_leer_entero_para_las_ultimas_lineas(self):
        ruta = _canal(500)
        entero = P.mensajes_canal_desde(ruta, desde_epoch=T0 + 400, max_bytes=1 << 30)
        cola = P.mensajes_canal_desde(ruta, desde_epoch=T0 + 400, max_bytes=32 * 1024)
        self.assertEqual(entero, cola)

    def test_archivo_que_falta_no_rompe(self):
        self.assertEqual(P.mensajes_canal_desde("/no/existe/canal.jsonl", desde_epoch=0), [])


class TestVigilanciaSinRepetir(unittest.TestCase):
    AVISO = {"tipo": "hecho", "quien": "telegram", "texto": "Ola LIB1213 integrada · 9 tareas cruzadas a main"}

    def test_no_repite_aunque_el_canal_hable_en_medio(self):
        enviados = {}
        self.assertFalse(P.vigilancia_reciente(self.AVISO, enviados, T0))
        P.anotar_vigilancia(self.AVISO, enviados, T0)
        for i in range(1, 40):  # cada ~3 min, con mensajes del canal entre medias
            self.assertTrue(P.vigilancia_reciente(self.AVISO, enviados, T0 + i * 180))

    def test_otro_texto_si_sale(self):
        enviados = {}
        P.anotar_vigilancia(self.AVISO, enviados, T0)
        otro = dict(self.AVISO, texto="Ola LIB1213 integrada · 10 tareas cruzadas a main")
        self.assertFalse(P.vigilancia_reciente(otro, enviados, T0 + 60))

    def test_pasado_el_plazo_vuelve_a_salir_y_la_memoria_no_crece(self):
        enviados = {}
        for i in range(50):
            P.anotar_vigilancia(dict(self.AVISO, texto=str(i)), enviados, T0 + i)
        self.assertFalse(P.vigilancia_reciente(dict(self.AVISO, texto="3"), enviados,
                                               T0 + 3 + P.VIGILANCIA_REPITE_S))
        P.anotar_vigilancia(self.AVISO, enviados, T0 + P.VIGILANCIA_REPITE_S + 100)
        self.assertEqual(len(enviados), 1)


class TestCanalSinRepetir(unittest.TestCase):
    """(SUP1213C) Las líneas del canal: la misma no vuelve a Telegram antes de 55 min."""

    LINEA = {"t": "2026-12-13 11:44:27", "epoch": T0, "quien": "director", "tipo": "error",
             "texto": "DISCO al límite: quedan 4 GB."}

    def test_la_misma_linea_cada_3_min_sale_una_vez_por_hora(self):
        enviados, salen = {}, 0
        for i in range(0, 41):  # dos horas, cada 3 min, con su propia hora y epoch
            ahora = T0 + i * 180
            linea = dict(self.LINEA, epoch=ahora)
            if not P.vigilancia_reciente(linea, enviados, ahora, P.CANAL_REPITE_S):
                P.anotar_vigilancia(linea, enviados, ahora, P.CANAL_REPITE_S)
                salen += 1
        self.assertEqual(salen, 3)  # a los 0, 57 y 114 min (en vez de 41 veces)

    def test_el_recordatorio_horario_del_director_cabe(self):
        self.assertLess(P.CANAL_REPITE_S, 3600)


if __name__ == "__main__":
    unittest.main()
