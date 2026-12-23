# -*- coding: utf-8 -*-
"""POT1223F: avisar cuando se acaban las tareas. Lectura y aviso son dobles; el estado va a una carpeta temporal."""
import os
import sys
import tempfile
import unittest
from unittest import mock

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import autocuracion_mando as AC  # noqa: E402
import vigia_cola_vacia as V  # noqa: E402

AHORA, H = 1_000_000.0, 3600


class Evaluar(unittest.TestCase):
    def test_niveles(self):
        for listas, agentes, nivel in ((6, 3, ""), (5, 3, "baja"), (0, 3, "vacia"), (0, 0, "vacia"), (1, 0, "")):
            r = V.evaluar(listas, agentes, None, AHORA)
            self.assertEqual((r["nivel"], r["avisar"]), (nivel, bool(nivel)), (listas, agentes))

    def test_avisa_al_cambiar_de_nivel_y_luego_cada_seis_horas(self):
        ultimo = V.evaluar(5, 3, None, AHORA)["ultimo"]
        self.assertFalse(V.evaluar(4, 3, ultimo, AHORA + 5 * H)["avisar"])
        self.assertTrue(V.evaluar(4, 3, ultimo, AHORA + 6 * H)["avisar"])
        self.assertTrue(V.evaluar(0, 3, ultimo, AHORA + 60)["avisar"])

    def test_ir_y_venir_no_repite_pero_una_cola_rellena_empieza_de_cero(self):
        ultimo, avisos = None, []
        for i, listas in enumerate((5, 0, 1, 0, 6, 5, 0, 9, 0)):
            r = V.evaluar(listas, 3, ultimo, AHORA + i * 600)
            ultimo = r["ultimo"]
            avisos += [i] * r["avisar"]
        self.assertEqual(avisos, [0, 1, 8])

    def test_un_estado_ilegible_o_del_futuro_no_calla_el_aviso(self):
        for ultimo in ("roto", {"vacia": "ayer"}, {"vacia": AHORA + 9 * H}):
            self.assertTrue(V.evaluar(0, 3, ultimo, AHORA)["avisar"], ultimo)


class Contar(unittest.TestCase):
    def test_lista_es_solo_la_que_tiene_sus_dependencias_cumplidas(self):
        colas = [("cola-x.json", [{"id": "HECHA1"}, {"id": "CURSO1"}, {"id": "LIBRE1"},
                                  {"id": "TRAS-HECHA1", "depende": ["HECHA1"]},
                                  {"id": "TRAS-CURSO1", "depende": ["CURSO1"]},
                                  {"id": "TRAS-MAIN1", "depende": ["MAIN1"]}])]
        progreso = {"HECHA1": {"estado": "commit"}, "CURSO1": {"estado": "en_curso"}}
        main = ["Ola 9 · MAIN1: algo", "Ola 9 · HECHA1: algo"]
        for nuevos, sin_publicar in ((main[1:], ["TRAS-HECHA1"]), ([], []), (None, None)):
            self.assertEqual(V.contar(colas, progreso, main, nuevos), {
                "listas": ["LIBRE1", "TRAS-HECHA1", "TRAS-MAIN1"], "esperan": ["TRAS-CURSO1"],
                "sin_publicar": sin_publicar})


class Revisar(unittest.TestCase):
    def setUp(self):
        carpeta = tempfile.TemporaryDirectory()
        self.addCleanup(carpeta.cleanup)
        self.ruta, self.avisos = os.path.join(carpeta.name, "sub", "cola-vacia.json"), []

    def pasar(self, listas=2, ahora=AHORA, avisar=None, sin_publicar=("L",)):
        datos = {"listas": ["L"] * listas, "esperan": ["E"] * 7, "sin_publicar": sin_publicar, "agentes": 4}
        return V.revisar(ahora, avisar or self.avisos.append, leer_fn=lambda a: datos, ruta=self.ruta)

    def test_avisa_una_vez_con_los_numeros_reales(self):
        self.pasar()
        self.pasar(ahora=AHORA + 600)
        self.pasar(listas=0, ahora=AHORA + 1200, sin_publicar=None)
        self.assertEqual(self.avisos, [
            "Quedan pocas tareas: 2 tareas listas para 4 agentes posibles. 7 esperan a otra tarea y 1 espera a que se "
            "publique su dependencia. Hace falta preparar más tareas.",
            "No queda ninguna tarea lista para 4 agentes posibles. 7 esperan a otra tarea y no pude mirar cuántas "
            "esperan a que se publique su dependencia. Hace falta preparar más tareas."])

    def test_si_no_se_puede_guardar_no_avisa(self):
        with mock.patch.object(V.os, "replace", side_effect=OSError("disco lleno")):
            self.assertIn("disco lleno", self.pasar())
        self.assertEqual((self.avisos, os.listdir(os.path.dirname(self.ruta))), ([], []))

    def test_si_el_aviso_falla_lo_reintenta_en_la_siguiente(self):
        self.assertIn("chat caído", self.pasar(avisar=mock.Mock(side_effect=RuntimeError("chat caído"))))
        self.pasar(ahora=AHORA + 600)
        self.assertEqual(len(self.avisos), 1)

    def test_un_fallo_del_medio_no_es_una_cola_vacia(self):
        bien = {"_leer_json": lambda r, d: {"A1": {"estado": "commit"}}, "_asuntos_git": lambda: ["Ola 1 · A1: x"],
                "_colas_fuente": lambda: [("cola-x.json", [])]}
        for roto in ({"_leer_json": lambda r, d: d}, {"_colas_fuente": list}, {"_asuntos_git": list}):
            with self.subTest(list(roto)), mock.patch.multiple(V.AH, **dict(bien, **roto)):
                self.assertIn("no pude leer", V.revisar(AHORA, self.avisos.append, ruta=self.ruta))
        self.assertEqual((self.avisos, os.path.exists(self.ruta)), ([], False))


class EnLaAutocuracion(unittest.TestCase):
    def pasar(self, cola_fn, estado, ahora=AHORA):
        with mock.patch.multiple(AC, _leer_json=lambda r, d: dict(estado) if r == AC.ESTADO else d,
                                 _guardar=estado.update), \
                mock.patch.object(AC.guardia_config_raiz, "revisar", return_value={}):
            return AC.revisar(ahora=ahora, sondear_fn=lambda: True, reiniciar_fn=lambda: None, limpiar_fn=lambda ids: {},
                              libre_fn=lambda: 40.0, avisar_fn=lambda t: None, servicios_fn=lambda: {"estado": "ok"},
                              medidores_fn=lambda a: [], cola_fn=cola_fn, lider_fn=lambda: {
                                  "soy": False, "arriendo": {"dueno": "a1", "caduca": AHORA * 2}})["hechos"]

    def test_corre_cada_diez_minutos_aunque_dirija_otra_neurona(self):
        estado, vistas = {}, []
        for ahora in (AHORA, AHORA + 120, AHORA + AC.COLA_VACIA_MINIMO_S):
            hechos = self.pasar(lambda a, avisar: vistas.append(a) or "tareas: 2 listas", estado, ahora)
        self.assertEqual(vistas, [AHORA, AHORA + AC.COLA_VACIA_MINIMO_S])
        self.assertIn("tareas: 2 listas", hechos)

    def test_un_fallo_suyo_no_tumba_la_pasada(self):
        self.assertIn("no pude contar las tareas que quedan: OSError: sin disco",
                      self.pasar(mock.Mock(side_effect=OSError("sin disco")), {}))


if __name__ == "__main__":
    unittest.main()
