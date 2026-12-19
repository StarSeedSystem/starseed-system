# -*- coding: utf-8 -*-
"""(SUP1219D, 2026-12-19) Las pruebas de Python en rojo se reparan una vez, como tsc y vitest.

A503DDFBB y AAB6258D0 tenían que desbloquear la publicación: arreglaron una de las dos pruebas caducadas, la puerta
siguió en rojo por la otra y cada reintento volvía a la puerta («salto a tsc») sin escribir nada."""
import inspect
import unittest
from unittest import mock

from test_progreso_irreversible import enjambre

FALLO = "FAIL: test_inventario (test_traer.Inventario.test_inventario)\nAssertionError: 0 != 1\nFAILED (failures=1)"


class RepararLaPuertaDePython(unittest.TestCase):
    def correr(self, salida, despues):
        """Repara con este rojo; `despues` es lo que da la puerta al repetirla. → ((rc, salida), dobles)"""
        with mock.patch.multiple(enjambre, _puerta_python=mock.DEFAULT, escribir=mock.DEFAULT, latir=mock.DEFAULT,
                                 paso=mock.DEFAULT, evento=mock.DEFAULT) as dobles:
            dobles["_puerta_python"].return_value = despues
            dobles["escribir"].return_value = (0, "")
            return enjambre._reparar_puerta_python("T1", "/wt/T1", "/logs/T1.log", "claude/sonnet", salida), dobles

    def test_escribe_con_el_error_delante_y_repite_la_puerta(self):
        (rc, _), d = self.correr(FALLO, (0, "OK"))
        self.assertEqual(0, rc)
        d["escribir"].assert_called_once()
        self.assertIn("AssertionError: 0 != 1", d["escribir"].call_args.args[0])
        self.assertIn("TODAS", d["escribir"].call_args.args[0])
        d["_puerta_python"].assert_called_once_with("/wt/T1", "T1", "/logs/T1.log")

    def test_si_sigue_en_rojo_lo_dice_y_no_insiste(self):
        (rc, salida), d = self.correr(FALLO, (1, "FAIL: otra"))
        self.assertEqual((1, "FAIL: otra"), (rc, salida))
        d["escribir"].assert_called_once()

    def test_un_rojo_del_medio_no_se_repara_escribiendo(self):
        for salida in ("TIMEOUT 600s\nFAILED ruido de otras", "%s: no se pudieron correr 3 pruebas" % enjambre.PREFIJO_SIN_PYTEST):
            (rc, igual), d = self.correr(salida, (0, "OK"))
            self.assertEqual((1, salida), (rc, igual))
            d["escribir"].assert_not_called()
            d["_puerta_python"].assert_not_called()

    def test_la_tarea_repara_antes_de_rendirse_y_vuelve_a_pasar_tsc(self):
        nombre = next(n for n, f in inspect.getmembers(enjambre, inspect.isfunction)
                      if "_reparar_puerta_python(tid, wt, log, modelo_ok" in inspect.getsource(f))
        fuente = inspect.getsource(getattr(enjambre, nombre))
        puerta = fuente.index("_puerta_python(wt, tid, log)")
        reparar = fuente.index("_reparar_puerta_python(tid, wt, log, modelo_ok, out_py)")
        tsc = fuente.index("if rc_py == 0 and _parar_si_tsc_tras_reparar(")
        rendirse = fuente.index('"tests python fallan: %s; rama ola/%s conservada"')
        self.assertEqual(sorted((puerta, reparar, tsc, rendirse)), [puerta, reparar, tsc, rendirse])


if __name__ == "__main__":
    unittest.main()
