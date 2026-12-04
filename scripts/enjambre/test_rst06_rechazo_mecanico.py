# -*- coding: utf-8 -*-
"""RST06c/RST06-d2c: la reapertura de una tarea propia no se pierde al fundir progreso
y el rechazo mecánico reabierto no se deshace ni se repite en bucle.

Objeciones literales cubiertas:
- «reabierta por el director: revisor: rechazo mecánico de las puertas (no tocó
  NINGUNO de sus 1 archivo(s)): se reescribe como tarea:alcance»
- «otra ola ya la cerró (rechazada según progreso.json) → no la repito»
"""
import importlib.util
import json
import os
import sys
import tempfile
import time
import unittest

DIR = os.path.dirname(os.path.abspath(__file__))
RUTA_ENJAMBRE = os.path.join(DIR, "starseed-enjambre.py")
spec = importlib.util.spec_from_file_location("starseed_enjambre", RUTA_ENJAMBRE)
enjambre = importlib.util.module_from_spec(spec)
sys.modules[spec.name] = enjambre
spec.loader.exec_module(enjambre)

DIR_PUENTE = os.path.join(os.path.dirname(DIR), "puente")
if DIR_PUENTE not in sys.path:
    sys.path.insert(0, DIR_PUENTE)

import revisor_bloqueadas_logica as L  # noqa: E402

AHORA = time.mktime(time.strptime("2026-11-21 08:10:02", "%Y-%m-%d %H:%M:%S"))
NOTA = "no toco NINGUNO de los 1 archivos que declaraba"
REABIERTA = "reabierta por el director: revisor: rechazo mecánico de las puertas (no tocó NINGUNO de sus 1 archivo(s)): se reescribe como tarea:alcance"
CIERRE = "otra ola ya la cerró (rechazada según progreso.json) → no la repito"
INSTANTES = ("2026-11-21 08:10:01", "2026-11-21 08:16:00")


def _t(minutos_antes=0):
    return time.strftime("%Y-%m-%d %H:%M:%S", time.localtime(AHORA - minutos_antes * 60))


def _foto(minutos_antes=5, nota=NOTA, estado="rechazada"):
    return {"RST06-d2b": {"estado": estado, "nota": nota, "t": _t(minutos_antes)}}


class ReaperturaMecanicaNoSePisa(unittest.TestCase):
    """La fusión de progreso respeta la reapertura explícita de esta tanda."""

    def test_rechazada_en_disco_no_pisa_pendiente_reabierta_de_la_misma_tanda(self):
        memoria = {"RST06-d2b": {"estado": "pendiente", "nota": REABIERTA, "t": _t(0)}}
        disco = _foto(5)
        fundido = enjambre.fusionar_progreso(memoria, disco, {"RST06-d2b"})
        self.assertEqual(fundido["RST06-d2b"]["estado"], "pendiente")
        self.assertIn("tarea:alcance", fundido["RST06-d2b"]["nota"])

    def test_rechazada_en_disco_si_gana_si_no_es_propia(self):
        memoria = {"RST06-d2b": {"estado": "pendiente", "nota": "revisor", "t": _t(0)}}
        disco = {"RST06-d2b": {"estado": "rechazada", "nota": NOTA, "t": _t(5)}}
        fundido = enjambre.fusionar_progreso(memoria, disco, set())
        self.assertEqual(fundido["RST06-d2b"]["estado"], "rechazada")

    def test_rechazo_por_decision_no_se_confunde_con_reapertura(self):
        memoria = {"RST06-d2b": {"estado": "pendiente", "nota": REABIERTA, "t": _t(0)}}
        disco = _foto(5, nota="Maggasukha decidió descartar: fuera de alcance")
        fundido = enjambre.fusionar_progreso(memoria, disco, {"RST06-d2b"})
        self.assertEqual(fundido["RST06-d2b"], disco["RST06-d2b"])

    def test_cierre_real_sigue_ganando(self):
        for estado in ("commit", "bloqueante", "sustituida"):
            with self.subTest(estado=estado):
                memoria = {"T1": {"estado": "pendiente", "nota": REABIERTA, "t": _t(0)}}
                disco = {"T1": {"estado": estado, "sha": "abc", "t": _t(1)}}
                fundido = enjambre.fusionar_progreso(memoria, disco, {"T1"})
                self.assertEqual(fundido["T1"]["estado"], estado)


class ObjecionRST06(unittest.TestCase):
    """Los cuatro eventos del canal, con sus dos horas y las dos reaperturas."""

    def test_ambas_reaperturas_sobreviven_al_guardado(self):
        for minutos_antes in (0, 6):
            with self.subTest(minutos_antes=minutos_antes):
                memoria = {"RST06-d2b": {"estado": "pendiente", "nota": REABIERTA, "t": _t(minutos_antes)}}
                disco = _foto(minutos_antes + 5, nota=NOTA + " | " + CIERRE)
                fundido = enjambre.fusionar_progreso(memoria, disco, {"RST06-d2b"})
                self.assertEqual(fundido["RST06-d2b"]["estado"], "pendiente")
                self.assertEqual(fundido["RST06-d2b"]["nota"], REABIERTA)

    def test_otra_ola_no_aparta_las_reaperturas_de_la_tanda(self):
        from unittest import mock

        with tempfile.TemporaryDirectory() as temporal:
            ruta = os.path.join(temporal, "progreso.json")
            with open(ruta, "w", encoding="utf-8") as f:
                json.dump({"RST06-d2b": {"estado": "rechazada", "nota": NOTA + " | " + CIERRE}}, f)
            with mock.patch.dict(enjambre._CERRADAS_DISCO, {"t": 0.0, "ids": frozenset()}):
                cerradas = enjambre.cerradas_en_disco(cada_s=0, ruta=ruta)
        self.assertNotIn("RST06-d2b", cerradas)


class RevisorNoRepiteRechazoMecanicoReabierto(unittest.TestCase):
    """Si el revisor ya la reabrió, no debe volver a reescribirla en bucle."""

    def _foto(self, nota_prog="revisor: se reescribe como tarea:alcance", historial=None):
        tid = "RST06-d2b"
        tarea = {"id": tid, "titulo": "", "archivos": ["src/lib/x.ts"], "depende": [], "prompt": "x"}
        prog = {tid: {"estado": "pendiente", "nota": nota_prog, "t": _t(0)}}
        mem = {"historial": list(historial or [])}
        return {
            "tareas": {tid: tarea},
            "colas": {"cola-viva.json": [tid]},
            "cola_viva": "cola-viva.json",
            "progreso": prog,
            "asuntos": [],
            "fallos": {},
            "memoria": mem,
            "ahora": AHORA,
            "head": "abc1234",
        }

    def test_reapertura_reciente_no_genera_otra_reescritura(self):
        hist = [
            {"t": _t(1), "tid": "RST06-d2b", "accion": "reescribir",
             "clase": "tarea:alcance", "motivo": "rechazo mecánico de las puertas: se reescribe como tarea:alcance"},
        ]
        dec = L.decidir(self._foto(historial=hist))
        self.assertEqual([a for a in dec["acciones"] if a["tid"] == "RST06-d2b"], [])

    def test_rechazo_mecanico_rechazado_sigue_reescribiendose(self):
        foto = self._foto()
        foto["progreso"]["RST06-d2b"] = {"estado": "rechazada", "nota": NOTA, "t": _t(1)}
        dec = L.decidir(foto)
        acciones = [a for a in dec["acciones"] if a["tid"] == "RST06-d2b"]
        self.assertEqual(len(acciones), 1)
        self.assertEqual(acciones[0]["accion"], "reescribir")
        self.assertEqual(acciones[0]["clase"], "tarea:alcance")


if __name__ == "__main__":
    unittest.main()
