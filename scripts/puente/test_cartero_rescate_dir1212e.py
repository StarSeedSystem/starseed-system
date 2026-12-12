# -*- coding: utf-8 -*-
"""DIR1212E · El Director presidente rescata los mensajes de Maggasukha que sus medios no contestan."""
import os
import sys
import unittest
from datetime import datetime, timezone

DIRECTORIO = os.path.dirname(os.path.abspath(__file__))
if DIRECTORIO not in sys.path:
    sys.path.insert(0, DIRECTORIO)

import cartero_director as C  # noqa: E402

AHORA = 1797100000.0
PRES = C.director_presidente.CANAL


def _t(seg_antes):
    return datetime.fromtimestamp(AHORA - seg_antes, timezone.utc).isoformat()


def _msg(id_, canales, seg_antes=60, rol="alex"):
    return {"id": id_, "rol": rol, "de": rol, "tipo": "mensaje", "texto": "hola",
            "canal": "mando", "canales": canales, "t": _t(seg_antes)}


def _entrega(id_, canal, estado):
    return {"tipo": "entrega", "de_id": id_, "canal": canal, "estado": estado, "t": _t(0)}


class TestRescatePresidente(unittest.TestCase):
    def setUp(self):
        self.estado = {"atendidos": []}

    def rescates(self, registros):
        return C.rescates_presidente(registros, self.estado, ahora=AHORA)

    def test_hermes_fallo_se_rescata_al_momento(self):
        r = [_msg("md-1", ["hermes"]), _entrega("md-1", "hermes", "fallo")]
        self.assertEqual([("md-1", PRES)], self.rescates(r))

    def test_pendiente_reciente_espera(self):
        r = [_msg("md-1", ["claude-cowork"], seg_antes=120), _entrega("md-1", "claude-cowork", "pendiente")]
        self.assertEqual([], self.rescates(r))

    def test_pendiente_pasada_la_espera_se_rescata(self):
        r = [_msg("md-1", ["antigravity", "claude-cowork"], seg_antes=C.RESCATE_ESPERA_S + 5)]
        self.assertEqual([("md-1", PRES)], self.rescates(r))

    def test_con_respuesta_no_se_rescata(self):
        r = [_msg("md-1", ["hermes"]), _entrega("md-1", "hermes", "fallo"),
             {"id": "md-2", "rol": "director", "tipo": "respuesta", "responde_a": "md-1", "t": _t(0)}]
        self.assertEqual([], self.rescates(r))

    def test_ya_va_al_presidente(self):
        r = [_msg("md-1", [PRES, "hermes"]), _entrega("md-1", "hermes", "fallo")]
        self.assertEqual([], self.rescates(r))

    def test_presidente_ya_respondio_o_atendido(self):
        r = [_msg("md-1", ["hermes"]), _entrega("md-1", "hermes", "fallo"), _entrega("md-1", PRES, "respondido")]
        self.assertEqual([], self.rescates(r))
        self.estado["atendidos"].append("md-2|%s" % PRES)
        r = [_msg("md-2", ["hermes"]), _entrega("md-2", "hermes", "fallo")]
        self.assertEqual([], self.rescates(r))

    def test_viejo_o_ajeno_no_se_rescata(self):
        r = [_msg("md-1", ["hermes"], seg_antes=C.RESCATE_VENTANA_S + 60), _entrega("md-1", "hermes", "fallo"),
             _msg("md-2", ["hermes"], rol="director"), _entrega("md-2", "hermes", "fallo"),
             dict(_msg("md-3", None), canales=None)]
        self.assertEqual([], self.rescates(r))


if __name__ == "__main__":
    unittest.main()
