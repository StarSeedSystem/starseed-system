"""DIR1206A (06-12) · el reactivador completo de directores corre solo, con el ritmo de la agenda.

Maggasukha: «los directores se reactiven automáticamente periódicamente; en MetaGenesis dice que el último fue
hace 14 horas». La agenda saltaba al reactivador completo y nadie más lo lanzaba: solo corría con el botón.

Sin red, sin launchctl, sin chat y sin tocar ~/.starseed: funciones puras y funciones con sus dependencias
inyectadas. Nada de aquí lanza un proceso.
"""
import os
import sys
import time
import unittest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import autocuracion_mando as AM  # noqa: E402
import reactivar_mando as RM  # noqa: E402

AHORA = 1_800_000_000.0
MEDIA_HORA = 1800


def _t(segundos_atras):
    return time.strftime("%Y-%m-%d %H:%M:%S", time.localtime(AHORA - segundos_atras))


class Toca(unittest.TestCase):
    def test_nunca_corrio_toca(self):
        self.assertTrue(AM.toca_reactivador_completo(0, AHORA, MEDIA_HORA))

    def test_reciente_no_toca_y_pasado_el_intervalo_si(self):
        self.assertFalse(AM.toca_reactivador_completo(AHORA - 600, AHORA, MEDIA_HORA))
        self.assertTrue(AM.toca_reactivador_completo(AHORA - 1800, AHORA, MEDIA_HORA))
        self.assertTrue(AM.toca_reactivador_completo(AHORA - 14 * 3600, AHORA, MEDIA_HORA))

    def test_dentro_de_una_pasada_forzada_nunca(self):
        # La pasada forzada ES el reactivador (o el botón) llamando a la autocuración: no se lanza a sí mismo.
        self.assertFalse(AM.toca_reactivador_completo(0, AHORA, MEDIA_HORA, forzado=True))

    def test_con_otro_en_marcha_no(self):
        self.assertFalse(AM.toca_reactivador_completo(0, AHORA, MEDIA_HORA, en_marcha=True))


class Ultimo(unittest.TestCase):
    def test_el_boton_tambien_cuenta(self):
        ultimo, en_marcha = AM.leer_ultimo_reactivador({"t": _t(300), "enMarcha": False}, 0, AHORA)
        self.assertAlmostEqual(ultimo, AHORA - 300, delta=1)
        self.assertFalse(en_marcha)

    def test_gana_el_mas_reciente(self):
        ultimo, _ = AM.leer_ultimo_reactivador({"t": _t(5000)}, AHORA - 100, AHORA)
        self.assertAlmostEqual(ultimo, AHORA - 100, delta=1)

    def test_en_marcha_solo_si_es_reciente(self):
        self.assertTrue(AM.leer_ultimo_reactivador({"t": _t(60), "enMarcha": True}, 0, AHORA)[1])
        # Un «en marcha» de hace horas es un reactivador que murió a medias: no frena al siguiente.
        self.assertFalse(AM.leer_ultimo_reactivador({"t": _t(14 * 3600), "enMarcha": True}, 0, AHORA)[1])

    def test_sin_parte_o_con_parte_roto(self):
        self.assertEqual(AM.leer_ultimo_reactivador(None, 0, AHORA), (0.0, False))
        self.assertEqual(AM.leer_ultimo_reactivador({"t": "ayer"}, 0, AHORA), (0.0, False))
        self.assertEqual(AM.leer_ultimo_reactivador(["no", "es", "un", "parte"], 7.0, AHORA), (7.0, False))


class Agenda(unittest.TestCase):
    def _correr(self, informe, anotado=0, real=True, forzado=False, lanza=True):
        lanzados = []

        def lanzar():
            lanzados.append(1)
            return lanza

        estado_agenda = {}
        linea = AM.agenda_reactivador_completo({"ultimo_reactivador_completo": anotado}, estado_agenda, AHORA,
                                               MEDIA_HORA, real, forzado, informe_fn=lambda: informe,
                                               lanzar_fn=lanzar)
        return linea, len(lanzados), estado_agenda

    def test_el_caso_real_ultimo_hace_14_horas_se_lanza_solo(self):
        linea, lanzados, estado_agenda = self._correr({"t": _t(14 * 3600), "enMarcha": False})
        self.assertEqual(lanzados, 1)
        self.assertIn("reactivador completo lanzado", linea)
        self.assertIn("cada 30 min", linea)
        self.assertEqual(estado_agenda["ultimo_reactivador_completo"], AHORA)

    def test_reciente_no_se_lanza(self):
        linea, lanzados, estado_agenda = self._correr({"t": _t(600), "enMarcha": False})
        self.assertEqual((linea, lanzados, estado_agenda), ("", 0, {}))

    def test_en_una_prueba_o_en_pasada_forzada_no_se_lanza(self):
        self.assertEqual(self._correr(None, real=False)[1], 0)
        self.assertEqual(self._correr(None, forzado=True)[1], 0)

    def test_si_no_arranca_lo_dice_y_no_lo_da_por_hecho(self):
        linea, lanzados, estado_agenda = self._correr(None, lanza=False)
        self.assertEqual(lanzados, 1)
        self.assertIn("no pude lanzar", linea)
        self.assertNotIn("ultimo_reactivador_completo", estado_agenda)

    def test_el_lanzador_real_no_lanza_nada_en_pruebas(self):
        self.assertFalse(AM._reactivador_completo_en_fondo())


class PasadaAutomatica(unittest.TestCase):
    def test_la_automatica_no_fuerza_la_autocuracion(self):
        pasos = RM.pasos_para(RM.ORIGEN_AGENDA, RM.PASOS)
        self.assertEqual(len(pasos), len(RM.PASOS))
        self.assertNotIn(RM.paso_autocuracion, pasos)
        self.assertIn(RM.paso_autocuracion_a_su_ritmo, pasos)

    def test_el_boton_sigue_forzando(self):
        self.assertEqual(RM.pasos_para("boton", RM.PASOS), tuple(RM.PASOS))

    def test_solo_publica_si_reparo_o_fallo(self):
        bien = [{"estado": "ok"}, {"estado": "aviso"}]
        self.assertFalse(RM.conviene_publicar(RM.ORIGEN_AGENDA, bien))
        self.assertTrue(RM.conviene_publicar(RM.ORIGEN_AGENDA, bien + [{"estado": "reparado"}]))
        self.assertTrue(RM.conviene_publicar(RM.ORIGEN_AGENDA, [{"estado": "fallo"}]))
        self.assertTrue(RM.conviene_publicar("boton", bien))

    def test_la_pasada_automatica_guarda_su_parte_y_calla_si_todo_va_bien(self):
        guardados, publicados = [], []
        informe = RM.reactivar(RM.ORIGEN_AGENDA, pasos=(lambda: {"paso": "uno", "estado": "ok", "detalle": ""},),
                               guardar=lambda i: guardados.append(dict(i)), publicar=publicados.append)
        self.assertFalse(informe["enMarcha"])
        self.assertEqual(informe["origen"], "agenda")
        self.assertTrue(guardados)
        self.assertEqual(publicados, [])

    def test_la_pasada_automatica_avisa_si_repara(self):
        publicados = []
        RM.reactivar(RM.ORIGEN_AGENDA, pasos=(lambda: {"paso": "uno", "estado": "reparado", "detalle": "x"},),
                     guardar=lambda i: None, publicar=publicados.append)
        self.assertEqual(len(publicados), 1)


if __name__ == "__main__":
    unittest.main()
