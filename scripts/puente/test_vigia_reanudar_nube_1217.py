"""(FLU1217B) Reanudar la nube a mano no se deshace en la siguiente pasada del vigía.

El 17-12 la nube quedó pausada 6 h porque sus 10 últimas tandas acabaron en rojo. La causa era un fallo del
orquestador (`rc_esc` sin valor cuando tsc no terminaba), no la nube. Arreglado el fallo, al quitar la pausa el vigía
volvía a ver las mismas 10 tandas rojas y la pausaba otra vez. Las tandas de antes de la reanudación no cuentan.
Nada toca la red, GitHub ni la casa."""
import json
import os
import sys
import tempfile
import time
import unittest
from unittest import mock

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import vigia_resultados as V  # noqa: E402

AHORA = time.mktime(time.strptime("2026-12-17 21:00:00", "%Y-%m-%d %H:%M:%S"))


def run(hace_min, conclusion="failure"):
    t = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime(AHORA - hace_min * 60))
    return {"conclusion": conclusion, "createdAt": t}


class Reanudar(unittest.TestCase):
    def test_tandas_de_antes_de_reanudar_no_cuentan(self):
        rojas = [run(60 + i) for i in range(10)]
        quedan = V.runs_desde(rojas, AHORA - 30 * 60)
        self.assertEqual(quedan, [])
        self.assertFalse(V.medir([], [], quedan, AHORA)["nube_sin_commits"])

    def test_las_de_despues_si_cuentan(self):
        runs = [run(i) for i in range(10)] + [run(100 + i) for i in range(5)]
        quedan = V.runs_desde(runs, AHORA - 30 * 60)
        self.assertEqual(len(quedan), 10)
        self.assertTrue(V.medir([], [], quedan, AHORA)["nube_sin_commits"])

    def test_sin_marca_no_filtra(self):
        runs = [run(i) for i in range(3)]
        self.assertEqual(V.runs_desde(runs, None), runs)

    def test_reanudar_escribe_la_marca_y_quita_la_pausa(self):
        d = tempfile.mkdtemp()
        ruta = os.path.join(d, "nube-pausada.json")
        with open(ruta, "w", encoding="utf-8") as f:
            json.dump({"motivo": "las últimas 10 tandas dieron 0 commits", "hasta": "2099-01-01 00:00:00"}, f)
        import repartir_nube as RN
        with mock.patch.object(RN, "PAUSA_NUBE", ruta):
            antes = time.time()
            V.reanudar_nube("FLU1217B")
            self.assertIsNone(RN.nube_pausada(ruta))
            self.assertGreaterEqual(V.marca_reanudada(ruta), antes)


if __name__ == "__main__":
    unittest.main()
