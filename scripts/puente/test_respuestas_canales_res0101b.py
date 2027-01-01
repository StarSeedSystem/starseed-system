#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""RES0101B · General y Diseño contestan lo que se escribe desde MetaGenesis."""

import os
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import respuestas_canales as R

AHORA = 1_800_000_000.0


def msg(texto="¿Sigues ahí?", **k):
    return {"id": "gen-1", "t": AHORA - 10, "de": "alex", "rol": "alex", "tipo": "mensaje",
            "canal": "metagenesis", "texto": texto, **k}


class Pendientes(unittest.TestCase):
    def ver(self, m, canal="general", atendidos=(), esperas=None):
        return [r["id"] for r in R.pendientes([m], canal, atendidos, esperas or {}, AHORA)]

    def test_lo_escrito_en_metagenesis_se_contesta(self):
        self.assertEqual(self.ver(msg()), ["gen-1"])
        self.assertEqual(self.ver(msg("la opción 2"), "audiovisual"), ["gen-1"])

    def test_no_repite_ni_contesta_lo_de_otros_medios_ni_lo_viejo(self):
        self.assertEqual(self.ver(msg(), atendidos=["gen-1|general"]), [])
        for medio in R.SE_CONTESTAN_SOLOS:
            self.assertEqual(self.ver(msg(canal=medio)), [])
        self.assertEqual(self.ver(msg(t=AHORA - 2 * R.VENTANA_S)), [])
        self.assertEqual(self.ver(msg(rol="director")), [])
        self.assertEqual(self.ver(msg(), esperas={"gen-1": {"proximo": AHORA + 5}}), [])

    def test_un_pedido_de_diseno_lo_lleva_el_buzon(self):
        pedido = "Haz un vídeo de presentación de StarSeed con tres versiones"
        self.assertTrue(R.canal_direccion.es_pedido_de_trabajo(pedido))
        self.assertEqual(self.ver(msg(pedido), "audiovisual"), [])
        self.assertEqual(self.ver(msg(pedido), "general"), ["gen-1"])


class Atender(unittest.TestCase):
    def atender(self, respuesta, canal="general", estado=None, **_):
        self.publicado, self.encargos = [], []
        self.estado = estado if estado is not None else {}
        return R.atender(
            canal, msg(), [msg()], self.estado, preguntar_fn=lambda p, estado, **_: respuesta,
            publicar=lambda c, t, **k: self.publicado.append((c, t, k)),
            encargar=lambda d, m, r: self.encargos.append(d), ahora=AHORA)

    def test_publica_en_el_mismo_canal_y_no_se_reenruta(self):
        self.assertEqual(self.atender(("Sí, te leo.", "m")), "respondido")
        canal, texto, k = self.publicado[0]
        self.assertEqual((canal, texto, k["de"], k["enrutar_direccion"]),
                         ("general", "Sí, te leo.", "director-general", False))
        self.assertIn("gen-1|general", self.estado["atendidos"])

    def test_si_nadie_puede_reintenta_y_al_final_lo_dice(self):
        estado = {}
        for _ in R.ESPERAS_S:
            self.assertEqual(self.atender((None, "todo caído"), estado=estado), "espera")
            self.assertEqual(self.publicado, [])
        self.assertEqual(self.atender((None, "todo caído"), estado=estado), "respondido")
        self.assertIn("No se ha hecho nada", self.publicado[0][1])
        self.assertEqual(estado["canales_espera"], {})

    def test_elegir_una_opcion_de_diseno_es_un_encargo(self):
        self.atender(("Vale, la 2.\nENCARGO: cartel con la opción 2", "m"), "audiovisual")
        self.assertEqual(self.encargos, ["cartel con la opción 2"])
        self.assertNotIn("ENCARGO:", self.publicado[0][1])

    def test_en_general_no_hay_encargos_de_diseno(self):
        self.atender(("ENCARGO: algo", "m"))
        self.assertEqual(self.encargos, [])


class Preguntar(unittest.TestCase):
    CFG = {"orden_proveedores": ["agy", "hermes"], "proveedores_activos": {"claude": False, "chatgpt": False},
           "respaldo_flota_gratis": True}

    def test_salta_el_razonamiento_filtrado(self):
        with mock.patch.object(R.presidente, "_llamar_agy", return_value=("Here's a thinking process: a", "", {})), \
                mock.patch.object(R.presidente, "_llamar_hermes", return_value=("Hecho.", "", {})):
            self.assertEqual(R.preguntar("x", existe=lambda n: n != "claude", cfg=self.CFG)[0], "Hecho.")

    def test_ruta_gratuita_al_final(self):
        flota = lambda p: ("Hola.", "", {"provider": "google", "model": "g"})
        self.assertEqual(R.preguntar("x", existe=lambda n: False, cfg=self.CFG, flota=flota), ("Hola.", "google/g"))


class DePrincipioAFin(unittest.TestCase):
    def test_trabajos_lee_el_hilo_y_contesta_una_vez(self):
        with tempfile.TemporaryDirectory() as t:
            raiz = Path(t)
            publicar = lambda *a, **k: R.sincro.publicar_en_canal_especializado(
                *a, enviar_telegram=False, canales_cfg={}, **k)
            publicar("general", "¿Sigues ahí?", de="alex", origen="metagenesis", raiz=raiz)
            estado = {}
            with mock.patch.object(R, "preguntar", lambda p, estado, **_: ("Sí.", "m")), \
                    mock.patch.object(R.sincro, "enviar_telegram_canal", return_value=(True, "ok")) as tg:
                lista = R.trabajos(estado, raiz)
                self.assertEqual(len(lista), 1)
                lista[0][1]()
                self.assertEqual(R.trabajos(estado, raiz), [])
            tg.assert_called_once()
            hilo = R.sincro._leer_jsonl_canal(R.sincro._archivo_canal_jsonl("general", raiz=raiz))
            self.assertEqual([r["texto"] for r in hilo], ["¿Sigues ahí?", "Sí."])


if __name__ == "__main__":
    unittest.main()
