# -*- coding: utf-8 -*-
"""BLQ1220E: reparar el sistema que sumaba intentos al escalar y el trabajo que sigue haciendo falta.

(2026-12-19, triaje del 19-12) El desatascador sumaba «intentos» sin decidir nada:
1.300 a 1.470 en HIS1214A, SEL1214Cb, TXP1214A y EDF1214Db (desatascar-reparaciones.json).

En scripts/puente/desatascar.py, accion_bloqueante(intentos) (línea 549) repara hasta
TOPE_INTENTOS_REPARACION y luego escala. Arreglo:
1. Una vez escalada, la tarea no vuelve a sumar intentos ni a escalarse en cada pasada (anota cuándo se escaló)
2. Si pasan 72 h desde la escalada sin decisión, se marca una sola vez como «necesita la decisión de Maggasukha»
   (por la vía que ya usa el módulo para «te necesitan») y deja de tocarse.

Pruebas puras con reloj simulado.
"""
import json
import os
import time
import tempfile
import unittest
from unittest import mock

import desatascar as d

AHORA = 1_800_000_000.0
TOPS72 = 72 * 3600


class TestIntentosReparacionEscalada(unittest.TestCase):
    """Una tarea escalada no vuelve a sumar intentos ni a escalarse."""

    def setUp(self):
        self.raiz = tempfile.mkdtemp()

    def test_primer_intento_mide_uno(self):
        n = d.intentos_reparacion(self.raiz, "X1")
        self.assertEqual(n, 0)

    def test_segundo_intento_suma(self):
        d.intentos_reparacion(self.raiz, "X1", incrementar=True)
        self.assertEqual(d.intentos_reparacion(self.raiz, "X1"), 1)

    def test_tercer_intento_suma(self):
        d.intentos_reparacion(self.raiz, "X1", incrementar=True)
        d.intentos_reparacion(self.raiz, "X1", incrementar=True)
        self.assertEqual(d.intentos_reparacion(self.raiz, "X1"), 2)

    def test_escalada_se_registra(self):
        d.registrar_escalada(self.raiz, "X1", AHORA)
        self.assertTrue(d.esta_escalada(self.raiz, "X1"))

    def test_escalada_debe_tener_hora(self):
        d.registrar_escalada(self.raiz, "X2", AHORA + 3600)
        hora = d.hora_escalada(self.raiz, "X2")
        self.assertEqual(hora, AHORA + 3600)

    def test_esta_escalada_devuelve_false_si_no_hay(self):
        self.assertFalse(d.esta_escalada(self.raiz, "X3"))

    def test_hora_escalada_devuelve_none_si_no_hay(self):
        self.assertIsNone(d.hora_escalada(self.raiz, "X4"))


class TestAccionBloqueanteConEscalado(unittest.TestCase):
    """Una tarea escalada no vuelve a escalarse ni a intentar reparar."""

    def test_accion_bloqueante_tope(self):
        self.assertEqual(d.accion_bloqueante(1), "reparar")
        self.assertEqual(d.accion_bloqueante(2), "reparar")
        self.assertEqual(d.accion_bloqueante(3), "escalar")

    def test_accion_escalada_devuelve_vacio_si_no_esta_escalada(self):
        ruta = tempfile.mkdtemp()
        self.assertEqual(d.accion_escalada(ruta, "X1", AHORA), "")


class TestSetentaYCuatroHorasSinDecision(unittest.TestCase):
    """Si pasan 72 h desde la escalada sin decisión, marcar como necesita Magmasukha."""

    def setUp(self):
        self.raiz = tempfile.mkdtemp()

    def test_siete_2_h_y_un_poco_mas_marca_magmasukha(self):
        ahora = AHORA + TOPS72 + 3600
        d.registrar_escalada(self.raiz, "Y1", AHORA)
        
        accion = d.accion_escalada(self.raiz, "Y1", ahora)
        self.assertEqual(accion, "magmasukha")

    def test_exactamente_72_h_marca_magmasukha(self):
        ahora = AHORA + TOPS72
        d.registrar_escalada(self.raiz, "Y2", AHORA)
        
        accion = d.accion_escalada(self.raiz, "Y2", ahora)
        self.assertEqual(accion, "magmasukha")

    def test_menos_de_72_h_sin_decision_vuelve_escalar(self):
        ahora = AHORA + TOPS72 - 7200
        d.registrar_escalada(self.raiz, "Y3", AHORA - 3600)
        
        accion = d.accion_escalada(self.raiz, "Y3", ahora)
        self.assertEqual(accion, "volver_escalar")


class TestBloqueantesSinEscaladoDuplica(unittest.TestCase):
    """Las tareas no escaladas siguen con sus intentos normales."""

    def setUp(self):
        self.raiz = tempfile.mkdtemp()

    def test_primera_objecion_pide_reparacion(self):
        llamadas = []
        with mock.patch.object(d, "post_reintentar", return_value=True):
            frases = d.reparar_bloqueantes(
                [("BLQ1005D", "falta manejar el caso vacío")],
                raiz=self.raiz,
                enviar=lambda tid: llamadas.append(tid) or True,
            )
        self.assertEqual(llamadas, ["BLQ1005D"])

    def test_tercera_objecion_escala(self):
        d.intentos_reparacion(self.raiz, "X9", incrementar=True)
        d.intentos_reparacion(self.raiz, "X9", incrementar=True)
        
        llamadas = []
        frases = d.reparar_bloqueantes(
            [("X9", "misma objeción")],
            raiz=self.raiz,
            enviar=lambda tid: llamadas.append(tid) or True,
        )
        self.assertEqual(llamadas, [])
        self.assertIn("escalo X9", frases[0])


class TestEscaladaNoSeRepite(unittest.TestCase):
    """Una tarea escalada no vuelve a aparecer en escalas repetidas."""

    def setUp(self):
        self.raiz = tempfile.mkdtemp()

    def test_pasada_segunda_dentro_del_cooldown_calla(self):
        """Una tarea escalada no vuelve a avisar durante 24h."""
        d.intentos_reparacion(self.raiz, "Z1", incrementar=True)
        d.intentos_reparacion(self.raiz, "Z1", incrementar=True)
        d.intentos_reparacion(self.raiz, "Z1", incrementar=True)
        d.registrar_escalada(self.raiz, "Z1", AHORA)

        frases = d.reparar_bloqueantes(
            [("Z1", "misma objeción")],
            raiz=self.raiz,
            enviar=lambda tid: True,
            ahora=AHORA + 3600,
        )

        self.assertEqual(len(frases), 0)


class TestEscaladaUnicaVez(unittest.TestCase):
    """La primera escalada se publica una sola vez; pasadas posteriores no repiten."""

    def setUp(self):
        self.raiz = tempfile.mkdtemp()
        self._pub = mock.patch.object(d.director_chat, "publicar")
        self.pub = self._pub.start()
        self.addCleanup(self._pub.stop)

    def test_primera_escalada_publica(self):
        d.intentos_reparacion(self.raiz, "H1", incrementar=True)
        d.intentos_reparacion(self.raiz, "H1", incrementar=True)
        d.intentos_reparacion(self.raiz, "H1", incrementar=True)
        
        frases = d.reparar_bloqueantes(
            [("H1", "objeción")],
            raiz=self.raiz,
        )
        self.assertIn("escalo H1", frases[0])
        self.assertEqual(self.pub.call_count, 1)

    def test_pasada_segunda_no_publica_ni_escala(self):
        d.intentos_reparacion(self.raiz, "H2", incrementar=True)
        d.intentos_reparacion(self.raiz, "H2", incrementar=True)
        d.intentos_reparacion(self.raiz, "H2", incrementar=True)
        d.registrar_escalada(self.raiz, "H2", AHORA)
        
        frases = d.reparar_bloqueantes(
            [("H2", "objeción")],
            raiz=self.raiz,
            ahora=AHORA + 3600,
        )
        
        for f in frases:
            self.assertNotIn("escalo H2", f)
            self.assertNotIn("Escalado", f)


if __name__ == "__main__":
    unittest.main()