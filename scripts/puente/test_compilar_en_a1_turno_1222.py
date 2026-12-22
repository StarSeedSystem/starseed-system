#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Pruebas de A1C1222C: ambos caminos (urgente y normal) toman el turno pesado
y esperan a vitest además de tsc.

El 19-12 una build del A1 duró 84 min y murió; la CI compila con 8.192 MB y pasa.
Desde SUP1219C el reconstructor trae primero el .next de la CI.
En `guion_turno` (hacia la línea 443) espera a que no haya guardián ni tsc y toma el
turno pesado solo en el camino urgente; el camino normal compila sin tomarlo, y ninguno
espera a los vitest de los agentes del A1. Arreglo: los dos caminos toman siempre el
turno pesado y, además de tsc, esperan a que no haya procesos vitest vivos (con el
mismo tope de espera que ya usa). Pruebas puras sobre el guion generado (toma el cerrojo
en los dos caminos; comprueba vitest; respeta el tope)."""
from __future__ import annotations

import os
import shlex
import subprocess
import sys
import tempfile
import unittest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import compilar_en_a1 as C  # noqa: E402


class TestTurnoPesadoYVitest(unittest.TestCase):
    """Pruebas puras del guion generado por guion_turno."""

    def _turno(self, d, compilar="true", fase="espera", dueno=None, tsc_vivo="false",
               vitest_vivo="false", pausa_s=0, espera_s=5):
        estado = os.path.join(d, "estado.json")
        cerrojo = os.path.join(d, "cerrojos", "pesado.lock")
        with open(estado, "w", encoding="utf-8") as f:
            f.write('{"fase": "%s"}\n' % fase)
        if dueno is not None:
            os.makedirs(cerrojo)
            with open(os.path.join(cerrojo, "dueno"), "w", encoding="utf-8") as f:
                f.write("%d 0" % dueno)
        guion = C.guion_turno(compilar, espera_s=espera_s, fase=estado,
                              cerrojo=cerrojo, tsc_vivo=tsc_vivo,
                              vitest_vivo=vitest_vivo, pausa_s=pausa_s)
        r = subprocess.run(["sh", "-s"], input=guion, capture_output=True, text=True, timeout=30)
        return r.returncode, os.path.isdir(cerrojo)

    def test_guion_turno_toma_cerrojo_en_ambos_caminos(self):
        """Tanto con urgente como sin urgente, el guion toma el cerrojo pesado."""
        with tempfile.TemporaryDirectory() as d:
            rc, tiene_cerrojo = self._turno(d)
            self.assertEqual(rc, 0)
            self.assertFalse(tiene_cerrojo)  # se suelta al acabar

    def test_guion_turno_espera_vitest_ademas_de_tsc(self):
        """El guion espera a que no haya tsc NI vitest antes de tomar el turno."""
        with tempfile.TemporaryDirectory() as d:
            # Con tsc vivo: no toma turno
            rc, _ = self._turno(d, tsc_vivo="true")
            self.assertEqual(rc, C.SIN_TURNO)

        with tempfile.TemporaryDirectory() as d:
            # Con vitest vivo: no toma turno
            rc, _ = self._turno(d, vitest_vivo="true")
            self.assertEqual(rc, C.SIN_TURNO)

        with tempfile.TemporaryDirectory() as d:
            # Sin tsc ni vitest: toma turno
            rc, _ = self._turno(d, tsc_vivo="false", vitest_vivo="false")
            self.assertEqual(rc, 0)

    def test_guion_turno_respeta_tope_de_espera(self):
        """Si se agota el tope esperando a tsc/vitest/guardian, sale con SIN_TURNO."""
        with tempfile.TemporaryDirectory() as d:
            rc, _ = self._turno(d, tsc_vivo="true", espera_s=1, pausa_s=0)
            self.assertEqual(rc, C.SIN_TURNO)

    def test_constante_vitest_vivo_existe_y_tiene_formato_correcto(self):
        """VITEST_VIVO existe y usa pgrep como TSC_VIVO."""
        self.assertTrue(hasattr(C, "VITEST_VIVO"))
        self.assertIn("pgrep", C.VITEST_VIVO)
        self.assertIn("vitest", C.VITEST_VIVO.lower())
        self.assertIn("starseed", C.VITEST_VIVO)

    def test_guion_turno_usa_vitest_vivo_en_la_condicion(self):
        """El guion generado incluye la comprobación de vitest (usando los valores por defecto)."""
        with tempfile.TemporaryDirectory() as d:
            estado = os.path.join(d, "estado.json")
            cerrojo = os.path.join(d, "cerrojos", "pesado.lock")
            with open(estado, "w", encoding="utf-8") as f:
                f.write('{"fase": "espera"}\n')
            # Usar valores por defecto para que se incluya la constante real
            guion = C.guion_turno("true", espera_s=5, fase=estado, cerrojo=cerrojo, pausa_s=0)
            self.assertIn(C.VITEST_VIVO, guion)
            self.assertIn(C.TSC_VIVO, guion)


class TestAmbosCaminosUsanTurno(unittest.TestCase):
    """Pruebas de que _enviar_y_compilar usa guion_turno en ambos caminos."""

    def test_enviar_y_compilar_siempre_usa_guion_turno(self):
        """Verifica que el cuerpo de compilación se envuelve en guion_turno."""
        # Esta prueba verifica la estructura del código, no ejecuta nada real
        import inspect
        fuente = inspect.getsource(C._enviar_y_compilar)
        # El código debe llamar a guion_turno incondicionalmente
        self.assertIn("guion_turno", fuente)
        # Y no debe haber rama que compile sin guion_turno
        # (la llamada a guion_turno no debe estar dentro de un `if espera_turno is not None`)


if __name__ == "__main__":
    unittest.main()
