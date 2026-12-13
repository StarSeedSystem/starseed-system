# -*- coding: utf-8 -*-
"""(2026-12-13, SUP1213B) «DISCO al límite» se repite como mucho cada hora, o antes si el disco empeora.

El director lo decía en cada pasada (≈3 min): 52 veces el 13-12 hasta las 11:44 y 60 en Telegram.
Sin disco real ni canal: `decir` de mentira y un estado propio de cada prueba.
"""
import importlib.util
import os
import unittest

AQUI = os.path.dirname(os.path.abspath(__file__))
_spec = importlib.util.spec_from_file_location("director_orquestacion_1213",
                                               os.path.join(AQUI, "director-orquestacion.py"))
D = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(D)

T0 = 1_800_000_000.0


class TestAvisoDisco(unittest.TestCase):
    def setUp(self):
        self.dichos = []
        self.estado = {"t": 0.0, "gb": None}

    def _avisa(self, gb, ahora):
        return D.avisar_disco(gb, ahora=ahora, estado=self.estado,
                              decir=lambda *a: self.dichos.append(a))

    def test_un_aviso_por_hora_con_el_mismo_disco(self):
        self.assertTrue(self._avisa(4, T0))
        for i in range(1, 20):  # cada 3 min durante casi una hora
            self.assertFalse(self._avisa(4, T0 + i * 180))
        self.assertEqual(len(self.dichos), 1)
        self.assertTrue(self._avisa(4, T0 + D.AVISO_DISCO_CADA_S))
        self.assertEqual(len(self.dichos), 2)
        self.assertIn("quedan 4 GB", self.dichos[0][0])
        self.assertEqual(self.dichos[0][1:], ("director", "error"))

    def test_si_empeora_un_gb_avisa_ya(self):
        self._avisa(4, T0)
        self.assertFalse(self._avisa(4, T0 + 60))
        self.assertTrue(self._avisa(3, T0 + 120))
        self.assertTrue(self._avisa(2, T0 + 180))
        self.assertFalse(self._avisa(3, T0 + 240))  # mejora: no hace falta repetirlo
        self.assertEqual(len(self.dichos), 3)

    def test_con_disco_suficiente_no_dice_nada(self):
        self.assertFalse(self._avisa(D.DISCO_MIN_GB, T0))
        self.assertFalse(self._avisa(999, T0))  # disco_gb() sin lectura
        self.assertEqual(self.dichos, [])

    def test_reloj_hacia_atras_no_lo_calla(self):
        self._avisa(4, T0)
        self.assertTrue(self._avisa(4, T0 - 10))


if __name__ == "__main__":
    unittest.main()
