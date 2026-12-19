# -*- coding: utf-8 -*-
"""(SUP1219P, 2026-12-19) Lo que ya gobierna un orquestador vivo no lo repite otro en la misma máquina."""
import importlib.util
import os
import sys
import unittest

RUTA = os.path.join(os.path.dirname(os.path.abspath(__file__)), "starseed-enjambre.py")
ESPEC = importlib.util.spec_from_file_location("enjambre_unico_1219", RUTA)
enjambre = importlib.util.module_from_spec(ESPEC)
sys.modules["enjambre_unico_1219"] = enjambre
ESPEC.loader.exec_module(enjambre)

VIVO = """  501   500 /x/venv/bin/python3 -u /Users/a/.local/bin/starseed-enjambre.py olas/cola-auto-1.json --workers 3 --reanudar
  500     1 /x/venv/bin/python3 /r/scripts/puente/demonio.py /tmp/enjambre.log /Users/a/.local/bin/starseed-enjambre.py olas/cola-auto-1.json
  777   501 /Users/a/.opencode/bin/opencode run lee scripts/enjambre/starseed-enjambre.py olas/cola-auto-1.json
  778     1 /bin/zsh -c grep starseed-enjambre.py olas/cola-auto-1.json
"""


def tareas(*ids):
    return [{"id": i} for i in ids]


class QuienVive(unittest.TestCase):
    def test_solo_los_orquestadores_de_verdad(self):
        self.assertEqual([(501, "olas/cola-auto-1.json")], enjambre.colas_de_otros(VIVO, yo=1, mi_padre=2))
        self.assertEqual([], enjambre.colas_de_otros(VIVO, yo=501, mi_padre=500))
        self.assertEqual([], enjambre.colas_de_otros("", 1, 2))


class Reparto(unittest.TestCase):
    def repartir(self, mias, suyas, procesos=lambda: VIVO):
        self.pausas = []
        return enjambre.sin_lo_de_otro_orquestador(tareas(*mias), procesos, lambda _c: set(suyas), dormir=self.pausas.append)

    def test_con_la_mayoria_repetida_no_arranca_y_dice_quien_las_lleva(self):
        quedan, motivo = self.repartir("ABCD", "ABCX")
        self.assertEqual([], quedan)
        self.assertIn("3 de mis 4 tareas", motivo)
        self.assertIn("cola-auto-1.json (PID 501)", motivo)

    def test_con_pocas_repetidas_hace_el_resto(self):
        quedan, motivo = self.repartir("ABCDE", "AX")
        self.assertEqual((["B", "C", "D", "E"], ""), ([t["id"] for t in quedan], motivo))

    def test_sin_repetidas_ni_espera_ni_cambia_nada(self):
        self.assertEqual((tareas("A", "B"), ""), self.repartir("AB", "XY"))
        self.assertEqual([], self.pausas)

    def test_en_un_relevo_espera_a_que_el_viejo_se_vaya(self):
        fotos = [VIVO, VIVO, ""]
        quedan, motivo = self.repartir("AB", "AB", procesos=lambda: fotos.pop(0))
        self.assertEqual((2, "", [5, 5]), (len(quedan), motivo, self.pausas))


if __name__ == "__main__":
    unittest.main()
