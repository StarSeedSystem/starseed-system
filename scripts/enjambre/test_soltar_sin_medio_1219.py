# -*- coding: utf-8 -*-
"""(SUP1219B, 2026-12-19) Soltar una tarea hacia «agentes-ia», que no es un medio, no la deja huérfana.

El 19-12 nueve tareas (SAL1219B, A76371AEC, CAL1218D-d1…) llevaban hasta 6 h «en curso» sin nadie: el orquestador las
cortaba y las apuntaba en SOLTADAS, y la marca «reasignada» no llegaba al disco porque la fusión le daba la razón a su
propio «en_curso» de antes."""
import importlib.util
import os
import sys
import unittest
from unittest import mock

RUTA = os.path.join(os.path.dirname(os.path.abspath(__file__)), "starseed-enjambre.py")
ESPEC = importlib.util.spec_from_file_location("enjambre_soltar_1219", RUTA)
enjambre = importlib.util.module_from_spec(ESPEC)
sys.modules["enjambre_soltar_1219"] = enjambre
ESPEC.loader.exec_module(enjambre)


class FusionDeUnaSoltada(unittest.TestCase):
    MEMORIA = {"T": {"estado": "reasignada", "t": "2026-12-19 05:18:39"}}

    def _fundir(self, disco):
        return enjambre.fusionar_progreso(self.MEMORIA, {"T": disco}, {"T"})["T"]

    def test_la_marca_gana_al_en_curso_que_escribio_este_mismo_orquestador(self):
        self.assertEqual("reasignada", self._fundir({"estado": "en_curso", "t": "2026-12-19 05:03:02"})["estado"])

    def test_si_otro_medio_ya_la_lleva_manda_el_disco(self):
        self.assertEqual("en_curso", self._fundir({"estado": "en_curso", "t": "2026-12-19 05:40:00"})["estado"])

    def test_si_la_devolvieron_manda_el_disco_aunque_su_hora_sea_vieja(self):
        self.assertEqual("pendiente", self._fundir({"estado": "pendiente", "t": "2026-12-19 05:03:02"})["estado"])


class AtenderSoltar(unittest.TestCase):
    def _atender(self, donde, fase="escribiendo", vivo=True):
        proceso = mock.Mock()
        proceso.poll.return_value = None if vivo else 0
        self.estados, self.eventos = [], []
        with mock.patch.object(enjambre, "entregar_mensajes", lambda: None), \
                mock.patch.object(enjambre, "consumir_control",
                                  lambda: {"T": {"accion": "soltar", "donde": donde, "quien": "ide"}}), \
                mock.patch.object(enjambre, "MIAS", {"T"}), \
                mock.patch.object(enjambre, "PROCESOS", {"T": proceso} if vivo is not None else {}), \
                mock.patch.object(enjambre, "LATIDOS", {"T": {"fase": fase}} if fase else {}), \
                mock.patch.object(enjambre, "SOLTADAS", set()) as soltadas, \
                mock.patch.object(enjambre, "CORTADOS", set()) as cortados, \
                mock.patch.object(enjambre, "matar_grupo") as matar, \
                mock.patch.object(enjambre, "set_estado", lambda tid, **k: self.estados.append(k)), \
                mock.patch.object(enjambre, "evento", lambda *a, **k: self.eventos.append(a)):
            enjambre.atender_control()
        return soltadas, cortados, matar

    def test_a_agentes_ia_corta_el_escritor_y_la_tarea_sigue_en_la_tanda(self):
        soltadas, cortados, matar = self._atender("agentes-ia")
        self.assertEqual((set(), {"T"}), (soltadas, cortados))
        matar.assert_called_once()
        self.assertEqual([], self.estados)  # no pasa a «reasignada»: nadie la recogería
        self.assertEqual("reenrutado", self.eventos[0][0])

    def test_a_agentes_ia_fuera_de_la_escritura_no_se_toca(self):
        for fase, vivo in (("tsc", True), (None, None), ("escribiendo", False)):
            soltadas, cortados, matar = self._atender("agentes-ia", fase=fase, vivo=vivo)
            self.assertEqual((set(), set()), (soltadas, cortados), fase)
            matar.assert_not_called()

    def test_a_un_medio_de_verdad_se_va_como_siempre(self):
        soltadas, cortados, _ = self._atender("nube-gh (run 1)")
        self.assertEqual(({"T"}, {"T"}), (soltadas, cortados))
        self.assertEqual(("reasignada", "nube"), (self.estados[0]["estado"], self.estados[0]["medio"]))


if __name__ == "__main__":
    unittest.main()
