# -*- coding: utf-8 -*-
"""(2026-12-05, DIR1205E) El enjambre gasta Claude a un ritmo que dura toda la semana.

La semana del 28-11 se agotó el miércoles 03-12 y hasta el sábado no hubo Claude para dirigir ni para
reparar. Herméticas: lecturas en memoria; nunca el `~/.starseed/limites-claude.json` de la Mac, ni el
CLI, ni la red, ni ninguna cuenta.
"""
import importlib.util
import os
import unittest
from datetime import datetime, timedelta, timezone

AQUI = os.path.dirname(os.path.abspath(__file__))
_ESPEC = importlib.util.spec_from_file_location(
    "escritor_claude_plan_dir1205e", os.path.join(AQUI, "escritor_claude_plan.py"))
E = importlib.util.module_from_spec(_ESPEC)
_ESPEC.loader.exec_module(E)

UTC = timezone.utc
REINICIO = datetime(2026, 12, 12, 9, 59, tzinfo=UTC)   # sáb 12-12 a las 03:59 CST
INICIO = REINICIO - timedelta(days=7)                 # sáb 05-12 a las 03:59 CST


def lectura(semana, ahora, reinicio=REINICIO):
    lec = {"t": (ahora - timedelta(minutes=5)).isoformat(), "semana_pct": semana}
    if reinicio is not None:
        lec["semana_reinicio"] = reinicio.isoformat()
    return {"lecturas": [lec]}


class TopePorRitmo(unittest.TestCase):
    def test_empieza_en_la_base_y_sube_en_linea_recta(self):
        self.assertAlmostEqual(E.tope_semana_por_ritmo(REINICIO, INICIO), E.RITMO_BASE_PCT)
        a_mitad = INICIO + timedelta(days=3)          # la mitad de los 6 días con ritmo
        self.assertAlmostEqual(E.tope_semana_por_ritmo(REINICIO, a_mitad),
                               (E.RITMO_BASE_PCT + E.UMBRAL_SEMANA_PCT) / 2)
        antes = E.tope_semana_por_ritmo(REINICIO, INICIO + timedelta(days=1))
        despues = E.tope_semana_por_ritmo(REINICIO, INICIO + timedelta(days=2))
        self.assertLess(antes, despues)

    def test_el_ultimo_dia_vale_el_tope_de_siempre(self):
        for quedan in (timedelta(days=1), timedelta(hours=16), timedelta(minutes=1)):
            self.assertEqual(E.tope_semana_por_ritmo(REINICIO, REINICIO - quedan), E.UMBRAL_SEMANA_PCT, quedan)

    def test_sin_reinicio_o_ya_pasado_no_frena_a_ciegas(self):
        self.assertEqual(E.tope_semana_por_ritmo(None, INICIO), E.UMBRAL_SEMANA_PCT)
        self.assertEqual(E.tope_semana_por_ritmo(REINICIO, REINICIO + timedelta(hours=1)), E.UMBRAL_SEMANA_PCT)

    def test_nunca_pasa_del_tope_ni_baja_de_la_base(self):
        for dias in (-30, 0, 1, 3, 6, 7, 30):
            tope = E.tope_semana_por_ritmo(REINICIO, INICIO + timedelta(days=dias))
            self.assertGreaterEqual(tope, E.RITMO_BASE_PCT, dias)
            self.assertLessEqual(tope, E.UMBRAL_SEMANA_PCT, dias)


class VeredictoConRitmo(unittest.TestCase):
    def test_el_sabado_al_13_por_ciento_el_enjambre_sigue(self):
        # La lectura real del 05-12 a las 13:18 CST: semana al 13 %, nueve horas después del reinicio.
        ahora = INICIO + timedelta(hours=9, minutes=20)
        puede, motivo = E.veredicto_cupo(lectura(13, ahora), ahora)
        self.assertTrue(puede, motivo)

    def test_el_primer_dia_al_30_por_ciento_el_enjambre_para(self):
        ahora = INICIO + timedelta(hours=20)
        puede, motivo = E.veredicto_cupo(lectura(30, ahora), ahora)
        self.assertFalse(puede)
        self.assertIn("ritmo", motivo)
        self.assertIn("30", motivo)

    def test_lo_mismo_dos_dias_despues_ya_cabe(self):
        ahora = INICIO + timedelta(days=2, hours=20)
        self.assertTrue(E.veredicto_cupo(lectura(30, ahora), ahora)[0])

    def test_el_miercoles_el_enjambre_no_puede_haberla_agotado(self):
        # El 03-12 la semana estaba al 100 %. Con ritmo, el miércoles a mediodía el enjambre para en ~62 %.
        miercoles = INICIO + timedelta(days=4, hours=8)
        tope = E.tope_semana_por_ritmo(REINICIO, miercoles)
        self.assertLess(tope, 70)
        self.assertFalse(E.veredicto_cupo(lectura(tope + 1, miercoles), miercoles)[0])
        self.assertTrue(E.veredicto_cupo(lectura(tope - 1, miercoles), miercoles)[0])

    def test_la_anulacion_del_dueno_levanta_tambien_el_ritmo(self):
        ahora = INICIO + timedelta(hours=20)
        anulacion = {"hasta": REINICIO.isoformat()}
        puede, motivo = E.veredicto_cupo(lectura(30, ahora), ahora, anulacion)
        self.assertTrue(puede)
        self.assertIn("levantado por el dueño", motivo)

    def test_el_85_sigue_diciendo_lo_de_siempre(self):
        ahora = REINICIO - timedelta(hours=16)
        self.assertTrue(E.veredicto_cupo(lectura(84.9, ahora), ahora)[0])
        puede, motivo = E.veredicto_cupo(lectura(85, ahora), ahora)
        self.assertFalse(puede)
        self.assertIn("freno en el 85", motivo)

    def test_sin_fecha_de_reinicio_solo_manda_el_85(self):
        ahora = INICIO + timedelta(hours=20)
        self.assertTrue(E.veredicto_cupo(lectura(60, ahora, reinicio=None), ahora)[0])
        self.assertFalse(E.veredicto_cupo(lectura(86, ahora, reinicio=None), ahora)[0])


if __name__ == "__main__":
    unittest.main()
