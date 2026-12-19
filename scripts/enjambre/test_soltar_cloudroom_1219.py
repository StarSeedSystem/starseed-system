# -*- coding: utf-8 -*-
"""(SUP1219J, 2026-12-19) Lo que este orquestador soltó a un hilo de Cloudroom ya no es suyo: manda el disco.

Ese día 133 de 140 hilos de código acabaron «olvidados»: la copia en memoria («pendiente») borraba la marca del préstamo
en cada guardado y Cloudroom daba la tarea por no prestada con el agente aún trabajando."""
import importlib.util
import os
import sys
import unittest
from unittest import mock

RUTA = os.path.join(os.path.dirname(os.path.abspath(__file__)), "starseed-enjambre.py")
ESPEC = importlib.util.spec_from_file_location("enjambre_soltar_cloudroom_1219", RUTA)
enjambre = importlib.util.module_from_spec(ESPEC)
sys.modules["enjambre_soltar_cloudroom_1219"] = enjambre
ESPEC.loader.exec_module(enjambre)

PRESTAMO = {"estado": "reasignada", "medio": "cloudroom-local", "maquina": "starseed-maggabox", "t": 1797703694.8}


class Fusion(unittest.TestCase):
    MIA = {"T": {"estado": "pendiente", "t": "2026-12-19 12:00:00"}}

    def test_de_lo_que_solto_manda_el_disco(self):
        self.assertEqual(PRESTAMO, enjambre.fusionar_progreso(self.MIA, {"T": PRESTAMO}, {"T"}, {"T"})["T"])

    def test_de_lo_que_no_solto_sigue_mandando_su_memoria(self):
        self.assertEqual(self.MIA["T"], enjambre.fusionar_progreso(self.MIA, {"T": PRESTAMO}, {"T"})["T"])

    def test_guardar_usa_las_soltadas_de_este_proceso(self):
        escrito = {}
        prog = {"T": dict(self.MIA["T"])}
        with mock.patch.object(enjambre, "_leer_prog_del_disco", lambda: {"T": dict(PRESTAMO)}), \
                mock.patch.object(enjambre, "MIAS", {"T"}), mock.patch.object(enjambre, "SOLTADAS", {"T"}), \
                mock.patch.object(enjambre, "_escribir_atomico", lambda ruta, texto: escrito.update({ruta: texto})):
            self.assertFalse(enjambre.guardar_prog(prog))  # nada que cambiar: la marca del préstamo se queda
        self.assertEqual(("cloudroom-local", {}), (prog["T"]["medio"], escrito))


class Atender(unittest.TestCase):
    def atender(self, estado, vivo=False):
        proceso = mock.Mock()
        proceso.poll.return_value = None if vivo else 0
        orden = {"accion": "soltar", "donde": "Cloudroom", "medio": "cloudroom-local", "solo_si_libre": True, "quien": "cloudroom"}
        self.estados, self.eventos = [], []
        with mock.patch.object(enjambre, "entregar_mensajes", lambda: None), \
                mock.patch.object(enjambre, "consumir_control", lambda: {"T": orden}), \
                mock.patch.object(enjambre, "MIAS", {"T"}), mock.patch.object(enjambre, "PROCESOS", {"T": proceso}), \
                mock.patch.object(enjambre, "LATIDOS", {}), mock.patch.object(enjambre, "PROG", {"T": {"estado": estado}}), \
                mock.patch.object(enjambre, "SOLTADAS", set()) as soltadas, \
                mock.patch.object(enjambre, "CORTADOS", set()) as cortados, \
                mock.patch.object(enjambre, "matar_grupo") as matar, \
                mock.patch.object(enjambre, "set_estado", lambda tid, **k: self.estados.append(k)), \
                mock.patch.object(enjambre, "evento", lambda *a, **k: self.eventos.append(a)):
            enjambre.atender_control()
        matar.assert_not_called()
        self.assertEqual(set(), cortados)
        return soltadas

    def test_si_esta_libre_la_suelta_con_su_medio(self):
        self.assertEqual({"T"}, self.atender("pendiente"))
        self.assertEqual(("reasignada", "cloudroom-local"), (self.estados[0]["estado"], self.estados[0]["medio"]))

    def test_si_ya_la_esta_haciendo_no_la_corta(self):
        for estado, vivo in (("en_curso", False), ("pendiente", True)):
            self.assertEqual((set(), []), (self.atender(estado, vivo), self.estados), estado)
            self.assertEqual("aviso", self.eventos[0][0])


if __name__ == "__main__":
    unittest.main()
