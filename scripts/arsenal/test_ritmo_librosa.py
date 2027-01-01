"""Pruebas de ritmo_librosa · sin audio real: librosa va con un doble (o no hace falta)."""
import contextlib
import io
import json
import os
import sys
import tempfile
import types
import unittest
from unittest import mock

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import ritmo_librosa as R


def _librosa_falso(cuadros, env, visto):
    """Doble mínimo: 1 cuadro = 0,5 s."""
    def beat_track(**k):
        visto.update(k)
        return 120.0, np.array(cuadros, dtype=int)

    def cqt(**k):
        raise RuntimeError("sin croma en la prueba")

    return types.SimpleNamespace(
        load=lambda ruta, **k: (np.zeros(10), 22050),
        get_duration=lambda **k: 8.0,
        beat=types.SimpleNamespace(beat_track=beat_track),
        frames_to_time=lambda c, sr: np.asarray(list(c), dtype=float) * 0.5,
        onset=types.SimpleNamespace(onset_strength=lambda **k: np.array(env, dtype=float),
                                    onset_detect=lambda **k: np.array([])),
        feature=types.SimpleNamespace(rms=lambda y: np.ones((1, 16)), chroma_cqt=cqt))


class Desfase(unittest.TestCase):
    def test_elige_el_desfase_con_mas_fuerza(self):
        for d in range(4):
            fuerzas = [5.0 if i % 4 == d else 1.0 for i in range(18)]
            self.assertEqual(R.elegir_desfase(fuerzas), d)

    def test_empate_vacio_y_pocos_pulsos(self):
        self.assertEqual(R.elegir_desfase([1, 1, 1, 1, 1]), 0)
        self.assertEqual(R.elegir_desfase([]), 0)
        self.assertEqual(R.elegir_desfase([1, 3]), 1)

    def test_primer_tiempo_a_mano(self):
        pulsos = [1.0, 1.5, 2.0, 2.5, 3.0, 3.5]
        self.assertEqual(R.desfase_de_primer_tiempo(pulsos, 2.05), 2)
        self.assertEqual(R.desfase_de_primer_tiempo(pulsos, 3.0), 0)
        self.assertEqual(R.desfase_de_primer_tiempo(pulsos, 0.5), 3)  # un pulso antes del primero
        self.assertEqual(R.desfase_de_primer_tiempo([1.0], 7.0), 0)


class Mapa(unittest.TestCase):
    def _main(self, cuadros, env, *args):
        visto, out, err = {}, io.StringIO(), io.StringIO()
        with mock.patch.dict(sys.modules, {"librosa": _librosa_falso(cuadros, env, visto)}), \
                contextlib.redirect_stdout(out), contextlib.redirect_stderr(err):
            rc = R.main(["pista.wav", *args])
        return rc, out.getvalue(), err.getvalue(), visto

    def test_compases_y_rejilla_siguen_al_tiempo_fuerte_y_no_recorta_pulsos(self):
        env = [9 if i % 4 == 2 else 1 for i in range(12)]
        rc, out, _, visto = self._main(range(12), env)
        m = json.loads(out)
        self.assertEqual(rc, 0)
        self.assertIs(visto["trim"], False)
        self.assertEqual((m["desfase_compas"], m["desfase_origen"]), (2, "fuerza"))
        self.assertEqual(m["compases_s"], [1.0, 3.0, 5.0])
        self.assertEqual(m["rejilla_cortes_cuadros"], [24, 72, 120])

    def test_primer_tiempo_manda_sobre_la_fuerza(self):
        env = [9 if i % 4 == 2 else 1 for i in range(12)]
        m = json.loads(self._main(range(12), env, "--primer-tiempo", "0.5")[1])
        self.assertEqual((m["desfase_compas"], m["desfase_origen"]), (1, "manual"))
        self.assertEqual(m["compases_s"][0], 0.5)

    def test_silencio_avisa_y_no_escribe_nada(self):
        with tempfile.TemporaryDirectory() as d:
            salida = os.path.join(d, "mapa.json")
            rc, out, err, _ = self._main([], [0] * 12, "--salida", salida)
            self.assertFalse(os.path.exists(salida))
        self.assertNotEqual(rc, 0)
        self.assertEqual(out, "")
        self.assertIn("no encontré pulsos", err)


if __name__ == "__main__":
    unittest.main()
