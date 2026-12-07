# -*- coding: utf-8 -*-
"""Pruebas de higiene_lista: cierra lo viejo de generadores, respeta dirección y prioridad alta, tope por generador desvía a en-espera, nada se borra y reabrir lo recupera."""

import json
import os
import sys
import tempfile
import time
import unittest
from datetime import datetime
from typing import Any

DIRECTORIO = os.path.dirname(os.path.abspath(__file__))
if DIRECTORIO not in sys.path:
    sys.path.insert(0, DIRECTORIO)

from higiene_lista import (  # noqa: E402
    _generador_de_tarea,
    calcular_edad_dias,
    cerrar_tarea,
    contar_pendientes_por_generador,
    desviar_nuevas_a_espera,
    debe_cerrar_por_caducidad,
    generar_resumen,
    higiene_lista,
    reabrir_tarea,
)

AHORA = 1733000000.0  # 2024-12-01 00:00:00 UTC aprox
HACE_15_DIAS = AHORA - 15 * 86400
HACE_22_DIAS = AHORA - 22 * 86400
HACE_10_DIAS = AHORA - 10 * 86400
HACE_5_DIAS = AHORA - 5 * 86400


def _tarea_base(tid: str, **kwargs) -> dict[str, Any]:
    base = {
        "id": tid,
        "ola": "test-ola",
        "prioridad": 50,
        "titulo": f"Tarea {tid}",
        "archivos": ["archivo.ts"],
        "prompt": "hacer algo",
        "t": datetime.fromtimestamp(HACE_10_DIAS).strftime("%Y-%m-%d %H:%M:%S"),
    }
    base.update(kwargs)
    return base


class CaducidadTest(unittest.TestCase):
    """Pruebas de cálculo de edad y decisión de cierre."""

    def test_tarea_reciente_no_cierra(self):
        tarea = _tarea_base("T1", t=datetime.fromtimestamp(HACE_5_DIAS).strftime("%Y-%m-%d %H:%M:%S"))
        tarea["origen"] = "imaginación"
        cierra, motivo = debe_cerrar_por_caducidad(tarea, "", AHORA)
        self.assertFalse(cierra)

    def test_generador_auto_15_dias_cierra(self):
        tarea = _tarea_base("T2", t=datetime.fromtimestamp(HACE_15_DIAS).strftime("%Y-%m-%d %H:%M:%S"))
        tarea["origen"] = "imaginación"
        cierra, motivo = debe_cerrar_por_caducidad(tarea, "", AHORA)
        self.assertTrue(cierra)
        self.assertIn("generador automático", motivo)
        self.assertIn("imaginación", motivo)

    def test_generador_rescate_15_dias_cierra(self):
        tarea = _tarea_base("T3", t=datetime.fromtimestamp(HACE_15_DIAS).strftime("%Y-%m-%d %H:%M:%S"))
        tarea["origen"] = "rescate"
        cierra, motivo = debe_cerrar_por_caducidad(tarea, "", AHORA)
        self.assertTrue(cierra)
        self.assertIn("rescate", motivo)

    def test_prioridad_baja_22_dias_cierra(self):
        tarea = _tarea_base("T4", prioridad=30, t=datetime.fromtimestamp(HACE_22_DIAS).strftime("%Y-%m-%d %H:%M:%S"))
        tarea["origen"] = "manual"
        cierra, motivo = debe_cerrar_por_caducidad(tarea, "", AHORA)
        self.assertTrue(cierra)
        self.assertIn("prioridad baja", motivo)

    def test_prioridad_50_no_cierra_por_prioridad_baja(self):
        """Prioridad 50 es el umbral, no < 50."""
        tarea = _tarea_base("T5", prioridad=50, t=datetime.fromtimestamp(HACE_22_DIAS).strftime("%Y-%m-%d %H:%M:%S"))
        tarea["origen"] = "manual"
        cierra, motivo = debe_cerrar_por_caducidad(tarea, "", AHORA)
        self.assertFalse(cierra)

    def test_tarea_intentada_no_cierra(self):
        tarea = _tarea_base("T6", t=datetime.fromtimestamp(HACE_15_DIAS).strftime("%Y-%m-%d %H:%M:%S"))
        tarea["origen"] = "imaginación"
        tarea["intentos_auto"] = 3
        cierra, motivo = debe_cerrar_por_caducidad(tarea, "", AHORA)
        self.assertFalse(cierra)

    def test_tarea_con_modelos_fallidos_no_cierra(self):
        tarea = _tarea_base("T7", t=datetime.fromtimestamp(HACE_15_DIAS).strftime("%Y-%m-%d %H:%M:%S"))
        tarea["origen"] = "imaginación"
        tarea["modelos_fallidos"] = ["modelo1"]
        cierra, motivo = debe_cerrar_por_caducidad(tarea, "", AHORA)
        self.assertFalse(cierra)


class DireccionTest(unittest.TestCase):
    """Pruebas de que las tareas de dirección NUNCA se cierran."""

    def test_cola_direccion_no_cierra(self):
        tarea = _tarea_base("DIR1", t=datetime.fromtimestamp(HACE_15_DIAS).strftime("%Y-%m-%d %H:%M:%S"))
        tarea["origen"] = "imaginación"
        cierra, motivo = debe_cerrar_por_caducidad(tarea, "cola-direccion-audiovisual", AHORA)
        self.assertFalse(cierra)

    def test_prioridad_90_no_cierra(self):
        tarea = _tarea_base("DIR2", prioridad=90, t=datetime.fromtimestamp(HACE_15_DIAS).strftime("%Y-%m-%d %H:%M:%S"))
        tarea["origen"] = "imaginación"
        cierra, motivo = debe_cerrar_por_caducidad(tarea, "", AHORA)
        self.assertFalse(cierra)

    def test_prioridad_99_no_cierra(self):
        tarea = _tarea_base("DIR3", prioridad=99, t=datetime.fromtimestamp(HACE_15_DIAS).strftime("%Y-%m-%d %H:%M:%S"))
        tarea["origen"] = "imaginación"
        cierra, motivo = debe_cerrar_por_caducidad(tarea, "", AHORA)
        self.assertFalse(cierra)

    def test_adelantar_maggasukha_no_cierra(self):
        tarea = _tarea_base("DIR4", t=datetime.fromtimestamp(HACE_15_DIAS).strftime("%Y-%m-%d %H:%M:%S"))
        tarea["origen"] = "imaginación"
        tarea["adelantar"] = "2026-11-30 · Maggasukha: haz esto"
        cierra, motivo = debe_cerrar_por_caducidad(tarea, "", AHORA)
        self.assertFalse(cierra)

    def test_ola_direccion_no_cierra(self):
        tarea = _tarea_base("DIR5", t=datetime.fromtimestamp(HACE_15_DIAS).strftime("%Y-%m-%d %H:%M:%S"))
        tarea["origen"] = "imaginación"
        tarea["ola"] = "direccion-1201"
        cierra, motivo = debe_cerrar_por_caducidad(tarea, "", AHORA)
        self.assertFalse(cierra)


class GeneradorTest(unittest.TestCase):
    """Pruebas de identificación de generadores."""

    def test_generador_imaginacion(self):
        tarea = _tarea_base("G1", origen="imaginación")
        self.assertEqual(_generador_de_tarea(tarea), "imaginación")

    def test_generador_rescate(self):
        tarea = _tarea_base("G2", origen="rescate")
        self.assertEqual(_generador_de_tarea(tarea), "rescate")

    def test_generador_suenos(self):
        tarea = _tarea_base("G3", origen="sueños")
        self.assertEqual(_generador_de_tarea(tarea), "sueños")

    def test_generador_relleno(self):
        tarea = _tarea_base("G4", origen="relleno")
        self.assertEqual(_generador_de_tarea(tarea), "relleno")

    def test_generador_vigia(self):
        tarea = _tarea_base("G5", origen="vigía")
        self.assertEqual(_generador_de_tarea(tarea), "vigía")

    def test_generador_revisor(self):
        tarea = _tarea_base("G6", origen="revisor")
        self.assertEqual(_generador_de_tarea(tarea), "revisor")

    def test_generador_nube_reparar(self):
        tarea = _tarea_base("G7", origen="nube-reparar")
        self.assertEqual(_generador_de_tarea(tarea), "nube-reparar")

    def test_generador_metagenesis(self):
        tarea = _tarea_base("G8", origen="metagenesis")
        self.assertEqual(_generador_de_tarea(tarea), "metagenesis")

    def test_generador_desconocido(self):
        tarea = _tarea_base("G9", origen="otro")
        self.assertEqual(_generador_de_tarea(tarea), "desconocido")


class TopeGeneradorTest(unittest.TestCase):
    """Pruebas del tope de 40 pendientes por generador."""

    def setUp(self):
        self.tempdir = tempfile.mkdtemp()
        self.raiz_olas = self.tempdir

    def tearDown(self):
        import shutil
        shutil.rmtree(self.tempdir, ignore_errors=True)

    def test_generador_sobre_tope_desvia_nuevas(self):
        # Crear 41 tareas de imaginación nunca intentadas
        tareas = []
        for i in range(41):
            tareas.append(_tarea_base(f"IMG{i}", origen="imaginación"))

        colas = {"cola-test.json": tareas}
        principales = desviar_nuevas_a_espera(tareas, {"imaginación"}, self.raiz_olas)

        # Solo 40 deben ir a la principal (las que ya estaban), la 41 se desvía
        # En realidad, la función desvía las NUEVAS que llegan cuando el generador ya está lleno
        # Aquí simulamos que llegan 5 nuevas cuando ya hay 41
        tareas_nuevas = [_tarea_base(f"NUEVA{i}", origen="imaginación") for i in range(5)]
        principales = desviar_nuevas_a_espera(tareas_nuevas, {"imaginación"}, self.raiz_olas)
        self.assertEqual(len(principales), 0)  # Todas desviadas

    def test_generador_bajo_tope_no_desvia(self):
        tareas = [_tarea_base(f"IMG{i}", origen="imaginación") for i in range(10)]
        colas = {"cola-test.json": tareas}
        principales = desviar_nuevas_a_espera(tareas, set(), self.raiz_olas)
        self.assertEqual(len(principales), 10)

    def test_tarea_direccion_nunca_se_desvia(self):
        tareas = [_tarea_base(f"DIR{i}", origen="imaginación", prioridad=95) for i in range(5)]
        principales = desviar_nuevas_a_espera(tareas, {"imaginación"}, self.raiz_olas)
        self.assertEqual(len(principales), 5)


class HigieneCompletaTest(unittest.TestCase):
    """Pruebas integradas de higiene_lista."""

    def test_cierra_viejas_respeta_direccion(self):
        tareas = [
            _tarea_base("VIEJA1", origen="imaginación", t=datetime.fromtimestamp(HACE_15_DIAS).strftime("%Y-%m-%d %H:%M:%S")),
            _tarea_base("VIEJA2", origen="rescate", t=datetime.fromtimestamp(HACE_15_DIAS).strftime("%Y-%m-%d %H:%M:%S")),
            _tarea_base("DIR1", origen="imaginación", prioridad=95, t=datetime.fromtimestamp(HACE_15_DIAS).strftime("%Y-%m-%d %H:%M:%S")),
            _tarea_base("RECIENTE1", origen="imaginación", t=datetime.fromtimestamp(HACE_5_DIAS).strftime("%Y-%m-%d %H:%M:%S")),
            _tarea_base("PRIO_BAJA", origen="manual", prioridad=30, t=datetime.fromtimestamp(HACE_22_DIAS).strftime("%Y-%m-%d %H:%M:%S")),
        ]
        colas = {"cola-test.json": tareas}
        resultado = higiene_lista(colas, ahora=AHORA, simular=True)

        self.assertEqual(resultado["cerradas_count"], 3)  # VIEJA1, VIEJA2, PRIO_BAJA
        self.assertEqual(resultado["totales"]["de_direccion"], 1)
        ids_cerradas = {c["id"] for c in resultado["cerradas"]}
        self.assertIn("VIEJA1", ids_cerradas)
        self.assertIn("VIEJA2", ids_cerradas)
        self.assertIn("PRIO_BAJA", ids_cerradas)
        self.assertNotIn("DIR1", ids_cerradas)
        self.assertNotIn("RECIENTE1", ids_cerradas)

    def test_no_borra_tareas_cerradas_solo_marca(self):
        tarea = _tarea_base("T1", origen="imaginación", t=datetime.fromtimestamp(HACE_15_DIAS).strftime("%Y-%m-%d %H:%M:%S"))
        cerrada = cerrar_tarea(tarea, "test motivo", AHORA)
        self.assertEqual(cerrada["estado"], "descartada")
        self.assertEqual(cerrada["motivo_cierre"], "test motivo")
        self.assertTrue(cerrada["archivada_1206"])
        self.assertIn("cerrada_en", cerrada)
        # Campos originales preservados
        self.assertEqual(cerrada["id"], "T1")
        self.assertEqual(cerrada["origen"], "imaginación")

    def test_reabrir_recupera_tarea(self):
        tarea = _tarea_base("T1", origen="imaginación", t=datetime.fromtimestamp(HACE_15_DIAS).strftime("%Y-%m-%d %H:%M:%S"))
        cerrada = cerrar_tarea(tarea, "test motivo", AHORA)
        recuperada = reabrir_tarea(cerrada)
        self.assertNotIn("estado", recuperada)
        self.assertNotIn("motivo_cierre", recuperada)
        self.assertNotIn("cerrada_en", recuperada)
        self.assertNotIn("archivada_1206", recuperada)
        self.assertEqual(recuperada["id"], "T1")
        self.assertEqual(recuperada["origen"], "imaginación")

    def test_resumen_incluye_todo(self):
        tareas = [
            _tarea_base("VIEJA1", origen="imaginación", t=datetime.fromtimestamp(HACE_15_DIAS).strftime("%Y-%m-%d %H:%M:%S")),
            _tarea_base("DIR1", origen="imaginación", prioridad=95),
        ]
        colas = {"cola-test.json": tareas}
        resultado = higiene_lista(colas, ahora=AHORA, simular=True)
        resumen = generar_resumen(resultado)

        self.assertIn("Higiene de la lista", resumen)
        self.assertIn("1 pendientes", resumen)  # 2 totales pero 1 cerrada
        self.assertIn("nunca intentadas", resumen)
        self.assertIn("de la dirección", resumen)
        self.assertIn("Cerradas hoy:** 1", resumen)  # Formato con emoji y negrita
        self.assertIn("VIEJA1", resumen)
        self.assertIn("imaginación", resumen)


class ContarGeneradoresTest(unittest.TestCase):
    """Pruebas de conteo por generador."""

    def test_conteo_por_generador(self):
        tareas = [
            _tarea_base("I1", origen="imaginación"),
            _tarea_base("I2", origen="imaginación"),
            _tarea_base("R1", origen="rescate"),
            _tarea_base("D1", origen="imaginación", prioridad=95),  # dirección, no cuenta
        ]
        colas = {"cola-test.json": tareas}
        conteo = contar_pendientes_por_generador(colas)
        self.assertEqual(conteo.get("imaginación", 0), 2)  # D1 no cuenta por ser dirección
        self.assertEqual(conteo.get("rescate", 0), 1)


class EnEsperaTest(unittest.TestCase):
    """Pruebas de la carpeta en-espera/."""

    def setUp(self):
        self.tempdir = tempfile.mkdtemp()
        self.raiz_olas = self.tempdir

    def tearDown(self):
        import shutil
        shutil.rmtree(self.tempdir, ignore_errors=True)

    def test_archivos_en_espera_se_crean(self):
        tareas_nuevas = [_tarea_base(f"NUEVA{i}", origen="imaginación", id=f"NUEVA{i}") for i in range(3)]
        principales = desviar_nuevas_a_espera(tareas_nuevas, {"imaginación"}, self.raiz_olas)

        self.assertEqual(len(principales), 0)
        espera_dir = os.path.join(self.raiz_olas, "en-espera")
        self.assertTrue(os.path.isdir(espera_dir))
        archivos = os.listdir(espera_dir)
        self.assertEqual(len(archivos), 3)
        for arch in archivos:
            self.assertTrue(arch.startswith("imaginación_"))
            self.assertTrue(arch.endswith(".json"))


if __name__ == "__main__":
    unittest.main()