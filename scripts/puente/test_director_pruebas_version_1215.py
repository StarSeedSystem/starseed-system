"""DIR1214 noche · El director numera la prueba como el workflow (última publicada + 1), no por el número de ejecución."""
import os
import sys
import unittest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import director_pruebas as DP  # noqa: E402
import director_pruebas_logica as D  # noqa: E402


class VersionComoElWorkflow(unittest.TestCase):
    def test_ultima_publicada_mas_uno(self):
        # Medido el 15-12: run 89, última publicada 0.5.1-prueba.86, base 0.6.0 → el workflow publicó 0.6.1-prueba.87
        self.assertEqual(D.version_siguiente("0.6.0", 89, "0.5.1-prueba.86"), "0.6.1-prueba.87")

    def test_sin_ultima_publicada_usa_la_ejecucion(self):
        self.assertEqual(D.version_siguiente("0.6.0", 89, None), "0.6.1-prueba.89")
        self.assertEqual(D.version_siguiente("0.6.0", 89, "0.6.0"), "0.6.1-prueba.89")

    def test_base_rara(self):
        self.assertIsNone(D.version_siguiente("x", 3, "0.5.1-prueba.2"))


class _M:
    def __init__(self, escritorio="0.5.1-prueba.86", falla=False):
        self.escritorio, self.falla, self.llamadas = escritorio, falla, 0

    def manifiestos(self):
        self.llamadas += 1
        if self.falla:
            raise OSError("sin red")
        return {"escritorio": self.escritorio, "android": self.escritorio}

    def version_base(self, sha):
        return "0.6.0"


class EnCurso(unittest.TestCase):
    def test_lanzada_ahora_guarda_la_ultima_y_completa_la_version(self):
        m = _M()
        ec = DP._nueva_en_curso({"number": 89, "databaseId": 1, "headSha": "a" * 40, "status": "queued"}, "peticion", "alex", m)
        self.assertEqual(ec["ultima_publicada"], "0.5.1-prueba.86")
        DP._completar_version(m, ec)
        self.assertEqual(ec["version"], "0.6.1-prueba.87")

    def test_run_ya_terminado_no_mira_el_manifiesto(self):
        m = _M()
        ec = DP._nueva_en_curso({"number": 89, "databaseId": 1, "headSha": "a" * 40, "status": "completed"}, "encontrada", None, m)
        self.assertIsNone(ec["ultima_publicada"])
        self.assertEqual(m.llamadas, 0)

    def test_sin_red_numera_como_antes(self):
        m = _M(falla=True)
        ec = DP._nueva_en_curso({"number": 89, "databaseId": 1, "headSha": "a" * 40}, "peticion", "alex", m)
        DP._completar_version(m, ec)
        self.assertEqual(ec["version"], "0.6.1-prueba.89")


if __name__ == "__main__":
    unittest.main()
