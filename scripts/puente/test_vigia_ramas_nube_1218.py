"""(VIG1218A) Una tanda de la nube que dejó su trabajo en ramas nube-ola NO es una tanda «sin commits».

El 18-12 la nube volvió a pausarse 6 h por «las últimas 10 tandas dieron 0 commits». No era verdad: el workflow
marca en rojo «cero commits» cuando nada llega a la rama de entrega nube/<run>, pero esas tandas empujaron el trabajo
de sus tareas a nube-ola/<run>/ola/<id> (p. ej. 50380506732 dejó ola/MNU1217Q con 2 commits), y desde NUB1217A
`traer_nube` lo recupera para aprobación. El vigía contaba como vacías tandas que sí produjeron.
Nada toca la red, GitHub ni la casa."""
import os
import sys
import time
import unittest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import vigia_resultados as V  # noqa: E402

AHORA = time.mktime(time.strptime("2026-12-18 16:00:00", "%Y-%m-%d %H:%M:%S"))


def run(i, conclusion="failure"):
    t = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime(AHORA - i * 600))
    return {"databaseId": 50380000000 + i, "conclusion": conclusion, "createdAt": t}


LS_REMOTE = (
    "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa\trefs/heads/nube-ola/50380000003/ola/MNU1217Q\n"
    "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb\trefs/heads/nube-ola/50380000003/ola/GUI1217A\n"
    "cccccccccccccccccccccccccccccccccccccccc\trefs/heads/nube/50380000009\n"
    "dddddddddddddddddddddddddddddddddddddddd\trefs/heads/main\n"
    "línea rota sin tabulador\n"
)


class RamasNube(unittest.TestCase):
    def test_lee_los_runs_que_dejaron_ramas(self):
        self.assertEqual(V.runs_con_ramas(LS_REMOTE), {"50380000003"})
        self.assertEqual(V.runs_con_ramas(""), set())
        self.assertEqual(V.runs_con_ramas(None), set())

    def test_una_tanda_con_ramas_no_cuenta_como_vacia(self):
        runs = V.anotar_ramas([run(i) for i in range(10)], {"50380000003"})
        self.assertTrue(runs[3]["dejo_ramas"])
        self.assertFalse(V.medir([], [], runs, AHORA)["nube_sin_commits"])

    def test_diez_rojas_sin_ramas_siguen_pausando(self):
        runs = V.anotar_ramas([run(i) for i in range(10)], set())
        self.assertTrue(V.medir([], [], runs, AHORA)["nube_sin_commits"])

    def test_sin_id_no_se_anota(self):
        runs = V.anotar_ramas([{"conclusion": "failure", "createdAt": "2026-12-18T10:00:00Z"}], {"1"})
        self.assertFalse(runs[0].get("dejo_ramas"))


if __name__ == "__main__":
    unittest.main()
