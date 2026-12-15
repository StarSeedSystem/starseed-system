#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Pruebas de la lógica de mejora de remedios (DMC1214C / BKL1214).

Testa `resumir_remedios`, `proponer_pausas` y `proponer_destacados` con casos
de ventana de días, entradas rotas y criterios de umbral.
"""
import time
import unittest

import mejora_remedios_logica as MRL


class TestResumirRemedios(unittest.TestCase):
    def setUp(self):
        self.ahora = time.time()

    def test_libro_vacio(self):
        res = MRL.resumir_remedios([], ahora=self.ahora)
        self.assertEqual(res, {})

    def test_entradas_sin_remedio_se_ignoran(self):
        libro = [
            {"remedio": "alivio_temporales", "resultado": "ok", "t": self.ahora - 1000},
            {"resultado": "ok", "t": self.ahora - 1000},  # sin remedio
            {"remedio": "", "resultado": "ok", "t": self.ahora - 1000},  # remedio vacío
        ]
        res = MRL.resumir_remedios(libro, ahora=self.ahora)
        self.assertIn("alivio_temporales", res)
        self.assertEqual(res["alivio_temporales"]["intentos"], 1)
        self.assertEqual(res["alivio_temporales"]["exitos"], 1)
        self.assertEqual(res["alivio_temporales"]["tasa"], 1.0)

    def test_entradas_mal_formadas_se_ignoran(self):
        libro = [
            {"remedio": "alivio_temporales", "resultado": "ok", "t": self.ahora - 1000},
            "no es dict",
            {"remedio": "buscar_capacidad_aplicar"},  # sin resultado ni t
            None,
        ]
        res = MRL.resumir_remedios(libro, ahora=self.ahora)
        self.assertEqual(res["alivio_temporales"]["intentos"], 1)

    def test_resultados_exito_ok_hecho_resuelto(self):
        libro = [
            {"remedio": "r1", "resultado": "ok", "t": self.ahora - 1000},
            {"remedio": "r1", "resultado": "hecho", "t": self.ahora - 2000},
            {"remedio": "r1", "resultado": "resuelto", "t": self.ahora - 3000},
            {"remedio": "r1", "resultado": "no_funciona", "t": self.ahora - 4000},
            {"remedio": "r1", "resultado": "fallo", "t": self.ahora - 5000},
            {"remedio": "r1", "resultado": "esperando", "t": self.ahora - 6000},
        ]
        res = MRL.resumir_remedios(libro, ahora=self.ahora)
        self.assertEqual(res["r1"]["intentos"], 6)
        self.assertEqual(res["r1"]["exitos"], 3)
        self.assertEqual(res["r1"]["tasa"], 0.5)

    def test_ventana_dias_descarta_antiguas(self):
        dia = 24 * 3600
        libro = [
            {"remedio": "r1", "resultado": "ok", "t": self.ahora - 5 * dia},      # dentro
            {"remedio": "r1", "resultado": "ok", "t": self.ahora - 10 * dia},     # dentro
            {"remedio": "r1", "resultado": "no_funciona", "t": self.ahora - 15 * dia},  # fuera (ventana 14)
            {"remedio": "r1", "resultado": "no_funciona", "t": self.ahora - 20 * dia},  # fuera
        ]
        # ventana por defecto 14 días
        res = MRL.resumir_remedios(libro, ahora=self.ahora, ventana_dias=14)
        self.assertEqual(res["r1"]["intentos"], 2)
        self.assertEqual(res["r1"]["exitos"], 2)
        self.assertEqual(res["r1"]["tasa"], 1.0)

        # ventana 7 días
        res = MRL.resumir_remedios(libro, ahora=self.ahora, ventana_dias=7)
        self.assertEqual(res["r1"]["intentos"], 1)
        self.assertEqual(res["r1"]["exitos"], 1)

    def test_sin_ahora_no_filtra_por_tiempo(self):
        libro = [
            {"remedio": "r1", "resultado": "ok", "t": 0},  # epoch 0, muy viejo
            {"remedio": "r1", "resultado": "no_funciona", "t": 1000},
        ]
        # Sin `ahora` no se filtra por ventana
        res = MRL.resumir_remedios(libro, ahora=None)
        self.assertEqual(res["r1"]["intentos"], 2)
        self.assertEqual(res["r1"]["exitos"], 1)
        self.assertEqual(res["r1"]["tasa"], 0.5)

    def test_tasa_redondeada_a_dos_decimales(self):
        libro = [
            {"remedio": "r1", "resultado": "ok", "t": self.ahora - 1000},
            {"remedio": "r1", "resultado": "no_funciona", "t": self.ahora - 2000},
            {"remedio": "r1", "resultado": "no_funciona", "t": self.ahora - 3000},
        ]
        # 1/3 = 0.333... -> 0.33
        res = MRL.resumir_remedios(libro, ahora=self.ahora)
        self.assertEqual(res["r1"]["tasa"], 0.33)

        libro2 = [
            {"remedio": "r2", "resultado": "ok", "t": self.ahora - 1000},
            {"remedio": "r2", "resultado": "ok", "t": self.ahora - 2000},
            {"remedio": "r2", "resultado": "no_funciona", "t": self.ahora - 3000},
        ]
        # 2/3 = 0.666... -> 0.67
        res = MRL.resumir_remedios(libro2, ahora=self.ahora)
        self.assertEqual(res["r2"]["tasa"], 0.67)

    def test_varios_remedios_se_agrupan_bien(self):
        libro = [
            {"remedio": "a", "resultado": "ok", "t": self.ahora - 1000},
            {"remedio": "a", "resultado": "no_funciona", "t": self.ahora - 2000},
            {"remedio": "b", "resultado": "ok", "t": self.ahora - 1000},
            {"remedio": "b", "resultado": "ok", "t": self.ahora - 2000},
            {"remedio": "b", "resultado": "ok", "t": self.ahora - 3000},
        ]
        res = MRL.resumir_remedios(libro, ahora=self.ahora)
        self.assertEqual(res["a"]["intentos"], 2)
        self.assertEqual(res["a"]["exitos"], 1)
        self.assertEqual(res["a"]["tasa"], 0.5)
        self.assertEqual(res["b"]["intentos"], 3)
        self.assertEqual(res["b"]["exitos"], 3)
        self.assertEqual(res["b"]["tasa"], 1.0)


class TestProponerPausas(unittest.TestCase):
    def test_sin_datos_no_propone(self):
        self.assertEqual(MRL.proponer_pausas({}), [])

    def test_pocos_intentos_no_propone(self):
        # 4 intentos, 0 éxitos -> no propone (minimo_intentos=5)
        resumen = {"r1": {"intentos": 4, "exitos": 0, "tasa": 0.0}}
        self.assertEqual(MRL.proponer_pausas(resumen), [])

    def test_tasa_alta_no_propone(self):
        # 10 intentos, 8 éxitos -> tasa 0.8 >= 0.3, no propone
        resumen = {"r1": {"intentos": 10, "exitos": 8, "tasa": 0.8}}
        self.assertEqual(MRL.proponer_pausas(resumen), [])

    def test_propone_pausar_si_tasa_baja_y_suficientes_intentos(self):
        # 6 intentos, 1 éxito -> tasa 0.17 < 0.3, propone
        resumen = {"r1": {"intentos": 6, "exitos": 1, "tasa": 0.17}}
        prop = MRL.proponer_pausas(resumen)
        self.assertEqual(len(prop), 1)
        self.assertEqual(prop[0]["remedio"], "r1")
        self.assertEqual(prop[0]["intentos"], 6)
        self.assertEqual(prop[0]["tasa"], 0.17)
        self.assertEqual(prop[0]["propuesta"], "pausar")
        self.assertIn("Falló 5 de 6 intentos", prop[0]["motivo"])

    def test_orden_peor_a_mejor_tasa(self):
        resumen = {
            "r1": {"intentos": 10, "exitos": 1, "tasa": 0.1},
            "r2": {"intentos": 10, "exitos": 2, "tasa": 0.2},
            "r3": {"intentos": 10, "exitos": 3, "tasa": 0.3},  # igual al umbral, no propone
        }
        prop = MRL.proponer_pausas(resumen)
        self.assertEqual(len(prop), 2)
        self.assertEqual(prop[0]["remedio"], "r1")  # peor tasa primero
        self.assertEqual(prop[1]["remedio"], "r2")

    def test_umbrales_personalizados(self):
        resumen = {"r1": {"intentos": 3, "exitos": 0, "tasa": 0.0}}
        # minimo_intentos=3, tasa_minima=0.5
        prop = MRL.proponer_pausas(resumen, minimo_intentos=3, tasa_minima=0.5)
        self.assertEqual(len(prop), 1)
        self.assertEqual(prop[0]["motivo"], "Falló 3 de 3 intentos.")


class TestProponerDestacados(unittest.TestCase):
    def test_sin_datos_no_propone(self):
        self.assertEqual(MRL.proponer_destacados({}), [])

    def test_pocos_intentos_no_propone(self):
        resumen = {"r1": {"intentos": 4, "exitos": 4, "tasa": 1.0}}
        self.assertEqual(MRL.proponer_destacados(resumen), [])

    def test_tasa_baja_no_propone(self):
        resumen = {"r1": {"intentos": 10, "exitos": 5, "tasa": 0.5}}
        self.assertEqual(MRL.proponer_destacados(resumen), [])

    def test_propone_destacado_si_tasa_alta_y_suficientes_intentos(self):
        resumen = {"r1": {"intentos": 10, "exitos": 9, "tasa": 0.9}}
        prop = MRL.proponer_destacados(resumen)
        self.assertEqual(len(prop), 1)
        self.assertEqual(prop[0]["remedio"], "r1")
        self.assertEqual(prop[0]["propuesta"], "destacado")
        self.assertIn("Funcionó 9 de 10 intentos", prop[0]["motivo"])

    def test_orden_mejor_a_peor_tasa(self):
        resumen = {
            "r1": {"intentos": 10, "exitos": 9, "tasa": 0.9},
            "r2": {"intentos": 10, "exitos": 8, "tasa": 0.8},
            "r3": {"intentos": 10, "exitos": 7, "tasa": 0.7},  # por debajo del umbral
        }
        prop = MRL.proponer_destacados(resumen)
        self.assertEqual(len(prop), 2)
        self.assertEqual(prop[0]["remedio"], "r1")  # mejor tasa primero
        self.assertEqual(prop[1]["remedio"], "r2")

    def test_umbrales_personalizados(self):
        resumen = {"r1": {"intentos": 3, "exitos": 3, "tasa": 1.0}}
        prop = MRL.proponer_destacados(resumen, minimo_intentos=3, tasa_minima=0.9)
        self.assertEqual(len(prop), 1)


if __name__ == "__main__":
    unittest.main()
