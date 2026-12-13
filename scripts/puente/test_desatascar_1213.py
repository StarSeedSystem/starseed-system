#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""(2026-12-13, SUP1213A) El escalado de una bloqueante se avisa una vez al día, no en cada pasada.

DIR1212Os salió 235 veces en el canal y en Telegram («escalo DIR1212Os al director: tercer intento
con objeción de la misma cadena»), una por pasada del director durante 16 h, con su sucesora de
objeción DIR1212Osobj ya integrada en main con otro sha. Todo en un temporal: ni el chat del
director, ni la memoria de la Mac, ni git del repo vivo.
"""

import os
import sys
import tempfile
import unittest
import unittest.mock as m

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import desatascar as d  # noqa: E402

T0 = 1_800_000_000.0


class TestEscaladoUnaVezAlDia(unittest.TestCase):
    def setUp(self):
        self.raiz = tempfile.mkdtemp()
        p = m.patch.object(d.director_chat, "publicar")
        self.pub = p.start()
        self.addCleanup(p.stop)

    def _pasada(self, ahora):
        return d.reparar_bloqueantes([("X9", "misma objeción")], raiz=self.raiz,
                                     enviar=lambda tid: True, ahora=ahora)

    def test_tras_escalar_las_pasadas_siguientes_callan(self):
        d.intentos_reparacion(self.raiz, "X9", incrementar=True)
        d.intentos_reparacion(self.raiz, "X9", incrementar=True)
        primera = self._pasada(T0)
        self.assertTrue(any("escalo X9" in f for f in primera))
        self.assertEqual(self.pub.call_count, 1)
        for i in range(1, 6):  # cinco pasadas más, cada 3,5 min
            self.assertEqual(self._pasada(T0 + i * 210), [])
        self.assertEqual(self.pub.call_count, 1)

    def test_pasado_un_dia_se_recuerda_otra_vez(self):
        d.intentos_reparacion(self.raiz, "X9", incrementar=True)
        d.intentos_reparacion(self.raiz, "X9", incrementar=True)
        self._pasada(T0)
        self.assertEqual(self._pasada(T0 + d.ESCALAR_CADA_S - 1), [])
        otra = self._pasada(T0 + d.ESCALAR_CADA_S + 1)
        self.assertTrue(any("escalo X9" in f for f in otra))
        self.assertEqual(self.pub.call_count, 2)

    def test_cada_tarea_lleva_su_cuenta(self):
        self.assertTrue(d.toca_escalar(self.raiz, "A", T0))
        self.assertTrue(d.toca_escalar(self.raiz, "B", T0 + 5))
        self.assertFalse(d.toca_escalar(self.raiz, "A", T0 + 10))

    def test_archivo_roto_cuenta_como_vacio(self):
        ruta = d._ruta_escalados(self.raiz)
        os.makedirs(os.path.dirname(ruta), exist_ok=True)
        with open(ruta, "w", encoding="utf-8") as fh:
            fh.write("{no es json")
        self.assertTrue(d.toca_escalar(self.raiz, "A", T0))
        self.assertFalse(d.toca_escalar(self.raiz, "A", T0 + 60))


class TestSucesoraDeObjecionIntegrada(unittest.TestCase):
    def setUp(self):
        self.raiz = tempfile.mkdtemp()  # sin git: ni sha ni rama que mirar

    def test_obj_en_commit_cuenta_como_dentro(self):
        p = {"T1": {"estado": "esperando_aprobacion"}, "T1obj": {"estado": "commit"}}
        self.assertTrue(d.tarea_ya_integrada("T1", raiz=self.raiz, progreso=p))

    def test_obj_sin_terminar_no_cuenta(self):
        for estado in ("pendiente", "en_curso", "bloqueante", "rechazada"):
            p = {"T1": {"estado": "esperando_aprobacion"}, "T1obj": {"estado": estado}}
            self.assertFalse(d.tarea_ya_integrada("T1", raiz=self.raiz, progreso=p), estado)

    def test_sin_obj_sigue_como_siempre(self):
        p = {"T1": {"estado": "esperando_aprobacion"}}
        self.assertFalse(d.tarea_ya_integrada("T1", raiz=self.raiz, progreso=p))


if __name__ == "__main__":
    unittest.main()
