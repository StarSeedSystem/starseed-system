# -*- coding: utf-8 -*-
"""(FLU1217B) Un tsc que no terminó tumbaba la tarea con UnboundLocalError (17-12).

Medido en la nube de GitHub el 17-12 (runs 50185471265 y 50192992508): SIM1217A, SIM1217B, SIM1217C y
SIM1217E acabaron en «excepción: cannot access local variable 'rc_esc' where it is not associated with a
value». Si tsc no termina (sin memoria, tiempo), el bucle de reparación sale sin escribir, `rc_esc` no
existe y el mensaje de fallo lo usaba. La tarea moría como excepción, su rama quedaba en `nube-ola/…`
y la tanda contaba «0 commits»: diez tandas así pausaron la nube 6 h.
"""
import importlib.util
import inspect
import os
import sys
import unittest

RUTA = os.path.join(os.path.dirname(os.path.abspath(__file__)), "starseed-enjambre.py")
ESPEC = importlib.util.spec_from_file_location("enjambre_1217", RUTA)
enjambre = importlib.util.module_from_spec(ESPEC)
sys.modules["enjambre_1217"] = enjambre
ESPEC.loader.exec_module(enjambre)


class NotaFalloTsc(unittest.TestCase):
    def test_tsc_sin_terminar_no_culpa_al_modelo(self):
        roto = enjambre.TSC_SIN_TERMINAR + " sin memoria"
        nota, mensaje = enjambre.nota_fallo_tsc([roto], True, False, None, "X1")
        self.assertIn("sin memoria", nota)
        self.assertNotIn("no pudo escribir", nota)
        self.assertIn("rama ola/X1 conservada", mensaje)

    def test_escritura_fallida(self):
        nota, mensaje = enjambre.nota_fallo_tsc(["a.ts(1,1): error TS2322: x"], False, False, -15, "X2")
        self.assertEqual(nota, "modelo no pudo escribir la reparación tsc (rc=-15)")
        self.assertIn("rama ola/X2 conservada", mensaje)

    def test_reparacion_intentada_que_no_basto(self):
        nota, mensaje = enjambre.nota_fallo_tsc(["e1", "e2"], False, True, 0, "X3")
        self.assertEqual(nota, "2 errores tsc")
        self.assertTrue(mensaje.startswith("tsc sigue con 2 errores"))

    def test_rc_esc_existe_antes_del_bucle(self):
        """La puerta de `ejecutar` inicializa rc_esc antes del bucle de reparación."""
        fuente = inspect.getsource(enjambre)
        i = fuente.index("reparacion_intentada = False\n    for intento_tsc in range(1, TOPE_REPARACIONES_TSC):")
        self.assertIn("rc_esc = None", fuente[i - 200:i])


if __name__ == "__main__":
    unittest.main()
