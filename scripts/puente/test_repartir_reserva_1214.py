"""DIR1214 · La Mac solo se guarda unas pocas tareas prioritarias; el resto puede ir a la nube o a Cloudroom."""
import os
import sys
import time
import unittest
from unittest import mock

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import repartir_nube as RN  # noqa: E402


def _t(tid, prio, archivos=("src/x.ts",)):
    return {"id": tid, "ola": "BKL1214", "titulo": tid, "archivos": list(archivos), "depende": [], "prioridad": prio}


class ReservaUrgenteMac(unittest.TestCase):
    def setUp(self):
        # La retención depende de `urgencia_tarea.MAC_LIBRE` (global del módulo, que otras pruebas o el entorno
        # cambian): en la suite completa de la autopublicación valía False y estas pruebas fallaban (14-12 22:25).
        libre = mock.patch.object(RN.urgencia_tarea, "MAC_LIBRE", True)
        libre.start()
        self.addCleanup(libre.stop)
        self.ahora = time.time()
        self.colas = [("cola-direccion-x.json", [_t("A%02d" % i, 60 + i) for i in range(10)])]

    def test_reserva_solo_las_de_mas_prioridad(self):
        r = RN.reservadas_para_la_mac(self.colas, {}, n=4)
        self.assertEqual(r, {"A09", "A08", "A07", "A06"})

    def test_las_demas_prioritarias_son_elegibles(self):
        elegidas = {t["id"] for t in RN.elegir(self.colas, {}, [], "", tope=100, envios={}, ahora=self.ahora)}
        self.assertEqual(len(elegidas), 10 - RN.RESERVA_URGENTE_MAC)
        for tid in RN.reservadas_para_la_mac(self.colas, {}):
            self.assertNotIn(tid, elegidas)

    def test_clasificar_cuenta_urgentes_solo_las_reservadas(self):
        clases = RN.clasificar(self.colas, {}, [], "", envios={}, ahora=self.ahora)
        self.assertEqual(len(clases.get("urgente", [])), RN.RESERVA_URGENTE_MAC)
        self.assertEqual(len(clases["elegibles"]), 10 - RN.RESERVA_URGENTE_MAC)

    def test_empezadas_no_cuentan_para_la_reserva(self):
        progreso = {"A09": {"estado": "en_curso"}, "A08": {"estado": "commit"}}
        r = RN.reservadas_para_la_mac(self.colas, progreso, n=2)
        self.assertEqual(r, {"A07", "A06"})

    def test_sin_reservadas_el_filtro_es_el_de_siempre(self):
        t = self.colas[0][1][0]
        self.assertEqual(RN.motivo_fuera(t, {}, [], None, {}, ahora=self.ahora), "urgente")
        self.assertIsNone(RN.motivo_fuera(t, {}, [], None, {}, ahora=self.ahora, reservadas=set()))


if __name__ == "__main__":
    unittest.main()
