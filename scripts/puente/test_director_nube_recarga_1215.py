"""SUP1215C · director-nube se recarga con código nuevo también mientras espera (cuando no es su turno).

Del 14-12 a las 21:24 al 15-12 el director de la Mac estuvo en «espero» y ese camino saltaba la recarga del final del
bucle: un arreglo integrado no le llegaba nunca por sí mismo (solo con el relanzamiento de servicios_al_dia).
"""
import importlib.util
import io
import os
import sys
import unittest
from unittest import mock

DIRECTORIO = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, DIRECTORIO)
_spec = importlib.util.spec_from_file_location("director_nube_sup1215c", os.path.join(DIRECTORIO, "director-nube.py"))
DN = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(DN)

ARCHIVO = "/x/scripts/puente/director-nube.py"


class Salir(BaseException):  # como os.execv, no vuelve: el «except Exception» del bucle no la coge
    pass


class EnEsperaTambienSeRecarga(unittest.TestCase):
    def correr(self, huellas, pasadas=3):
        seguidas = iter(huellas + [huellas[-1]] * 10)
        execs, suenos = [], []

        def dormir(s):
            suenos.append(s)
            if len(suenos) >= pasadas:
                raise Salir("fin")

        def execv(*a):
            execs.append(a)
            raise Salir("recargo")

        with mock.patch.object(DN.DS, "decidir", return_value={"corro": False, "motivo": "dueño maggabox vivo, espero"}), \
                mock.patch.object(DN.DS, "leer_config", return_value={}), \
                mock.patch.object(DN, "huellas_del_puente", side_effect=lambda: next(seguidas)), \
                mock.patch.object(DN.time, "sleep", side_effect=dormir), \
                mock.patch.object(DN.os, "execv", side_effect=execv), \
                mock.patch("sys.stdout", new_callable=io.StringIO) as salida:
            with self.assertRaises(Salir):
                DN.main()
        return execs, salida.getvalue()

    def test_se_recarga_si_cambia_su_codigo(self):
        execs, salida = self.correr([{ARCHIVO: (1, 10)}, {ARCHIVO: (2, 10)}])
        self.assertEqual(len(execs), 1, salida)
        self.assertIn("espero:", salida)
        self.assertIn("código nuevo en director-nube.py: me recargo", salida)

    def test_sin_cambios_sigue_esperando(self):
        execs, salida = self.correr([{ARCHIVO: (1, 10)}])
        self.assertEqual(execs, [])
        self.assertEqual(salida.count("espero:"), 3)


if __name__ == "__main__":
    unittest.main()
