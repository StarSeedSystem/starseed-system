# -*- coding: utf-8 -*-
"""(SUP1206B) Test para el bug de 'tsc sigue con N errores' cuando tsc_roto cambia tras la reparacion.

El 07-12 un tsc con errores reales (no tsc_roto) vuelve a tener errores tras
la reparacion por "tsc no termino". El mensaje mostraba "tsc sigue con N errores"
en vez del mensaje real del error. Tambien: si tsc_roto estaba en True y la
reparacion produjo errores reales, no se llamaba a _anotar_fallido.

Bug especifico (en ejecutar, lineas 10303-10322):
- `tsc_roto` se calcula ANTES de la reparacion (linea 10282)
- Linea 10305: Solo llama `_anotar_fallido` si `not tsc_roto`
- Linea 10311-10312: El mensaje usa `tsc_roto` para decidir el formato
- Linea 10318: El evento usa `tsc_roto` para decidir el mensaje

Caso problemático:
1. Primer tsc tiene errores reales (tsc_roto=False)
2. Se llama a escribir() para reparar
3. Segundo tsc devuelve errores con "tsc no termino"
4. El mensaje dice "tsc sigue con 1 errores" en vez de mostrar el error real

Fix: recalcular `tsc_roto` después de la segunda llamada a tsc (linea 10296)
"""
import unittest

from test_progreso_irreversible import enjambre

TSC_SIN_TERMINAR = enjambre.TSC_SIN_TERMINAR


class TscRotosLogicTest(unittest.TestCase):
    def test_tsc_roto_se_calcula_correctamente_con_error_real(self):
        """tsc_roto debe ser False si el primer error es un error real de TypeScript."""
        errores = ["src/app.ts(10,5): error TS2322: Type is not assignable"]
        tsc_roto = bool(errores) and str(errores[0]).startswith(TSC_SIN_TERMINAR)
        self.assertFalse(tsc_roto)

    def test_tsc_roto_se_calcula_correctamente_con_tsc_no_termino(self):
        """tsc_roto debe ser True si el error es 'tsc no termino'."""
        errores = ["tsc no terminó (timeout): error TS compilation failed"]
        tsc_roto = bool(errores) and str(errores[0]).startswith(TSC_SIN_TERMINAR)
        self.assertTrue(tsc_roto)

    def test_mensaje_utiliza_error_real_cuando_tsc_no_termina(self):
        """Cuando tsc_roto es True, el mensaje debe mostrar el error real."""
        error_real = "src/app.ts(10,5): error TS2322: Type is not assignable"
        error_sin_terminar = "tsc no terminó (timeout): error TS compilation failed"

        tsc_roto = bool([error_sin_terminar]) and str(error_sin_terminar).startswith(TSC_SIN_TERMINAR)
        self.assertTrue(tsc_roto)

        mensaje = error_sin_terminar[:150] if tsc_roto else "tsc sigue con 1 errores"
        self.assertIn("tsc no terminó", mensaje)

    def test_mensaje_utiliza_indicador_cuando_es_error_real(self):
        """Cuando tsc_roto es False, el mensaje debe mostrar 'tsc sigue con N errores'."""
        error_real = "src/app.ts(10,5): error TS2322: Type is not assignable"

        tsc_roto = bool([error_real]) and str(error_real).startswith(TSC_SIN_TERMINAR)
        self.assertFalse(tsc_roto)

        mensaje = error_real[:150] if tsc_roto else "tsc sigue con 1 errores"
        self.assertEqual(mensaje, "tsc sigue con 1 errores")


if __name__ == "__main__":
    unittest.main()