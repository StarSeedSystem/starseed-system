# -*- coding: utf-8 -*-
"""Pruebas de higiene_lista: cierra lo viejo de generadores, respeta dirección y prioridad alta,
tope por generador desvía a en-espera, nada se borra y reabrir recupera."""

import os
import sys
import tempfile
import time
import unittest
from datetime import datetime, timedelta

DIRECTORIO = os.path.dirname(os.path.abspath(__file__))
if DIRECTORIO not in sys.path:
    sys.path.insert(0, DIRECTORIO)

from higiene_lista import (  # noqa: E402
    calcular_edad_tarea,
    cerrar_tarea,
    es_generador_automatico,
    es_tarea_direccion,
    filtrar_tareas_por_generador,
    generar_resumen,
    higiene_lista,
    reabrir_tarea,
    TAREA_NUNCA_INTENTADA,
)

# Generadores automáticos conocidos
GENERADORES_AUTO = {
    "rescate": "rescate de ramas de la nube",
    "imaginacion": "entregables de la imaginación",
    "suenos": "sueños",
    "relleno": "relleno capacidad-1002",
    "vigia": "vigía de resultados",
    "revisor": "revisor (divide en -d1/-d2...)",
}

# (SUP1212B) El día para el que se escribieron las pruebas de edad: con el reloj de verdad caducan.
_AHORA_1209 = datetime(2026, 12, 9, 12, 0, 0)

# Colas de dirección conocidas
COLAS_DIRECCION = {"cola-direccion-audiovisual", "cola-direccion-1201", "cola-direccion-1130"}


class CalcularEdadTareaTest(unittest.TestCase):
    """Pruebas para calcular la edad de una tarea."""

    def test_edad_desde_campo_t(self):
        """Edad calculada desde el campo 't' (timestamp ISO)."""
        hace_15_dias = (datetime.now() - timedelta(days=15)).strftime("%Y-%m-%d %H:%M:%S")
        tarea = {"t": hace_15_dias}
        self.assertGreaterEqual(calcular_edad_tarea(tarea), 14)
        self.assertLessEqual(calcular_edad_tarea(tarea), 16)

    def test_edad_desde_campo_ola(self):
        """Edad calculada desde el campo 'ola' si no hay 't'."""
        # Ola con formato de fecha implícita (fecha reciente para que la prueba no caduque)
        tarea = {"ola": "2026-11-22"}  # 17 días antes del 09-12-2026
        # (SUP1212B) Con su «ahora» fijo: con el reloj de verdad caducó el 12-12 (daba 20).
        edad = calcular_edad_tarea(tarea, ahora=_AHORA_1209)
        self.assertGreaterEqual(edad, 16)
        self.assertLessEqual(edad, 18)

    def test_edad_desde_id_con_fecha(self):
        """Edad calculada desde el id si contiene fecha (ej: CAN1130A)."""
        tarea = {"id": "CAN1130A-d1"}  # 30 de noviembre
        edad = calcular_edad_tarea(tarea, ahora=_AHORA_1209)
        self.assertGreaterEqual(edad, 7)
        self.assertLessEqual(edad, 9)

    def test_tarea_sin_fecha_edad_cero(self):
        """Tarea sin fecha conocida devuelve edad 0 (no se cierra por antigüedad)."""
        tarea = {"id": "XYZ123"}
        self.assertEqual(calcular_edad_tarea(tarea), 0)


class EsGeneradorAutomaticoTest(unittest.TestCase):
    """Pruebas para detectar generadores automáticos."""

    def test_rescate_es_generador_auto(self):
        tarea = {"ola": "rescate-nube-octubre", "id": "RES123"}
        self.assertTrue(es_generador_automatico(tarea))

    def test_imaginacion_es_generador_auto(self):
        tarea = {"ola": "Imaginación · entregables 2026-12-01", "id": "ENT-xyz"}
        self.assertTrue(es_generador_automatico(tarea))

    def test_suenos_es_generador_auto(self):
        tarea = {"ola": "sueños", "id": "SUE123"}
        self.assertTrue(es_generador_automatico(tarea))

    def test_relleno_es_generador_auto(self):
        tarea = {"ola": "capacidad-1002", "id": "CAP123"}
        self.assertTrue(es_generador_automatico(tarea))

    def test_vigia_es_generador_auto(self):
        tarea = {"ola": "vigía de resultados", "id": "VIG123"}
        self.assertTrue(es_generador_automatico(tarea))

    def test_revisor_es_generador_auto(self):
        tarea = {"id": "REV123-d1", "revisor": {"origen": "ABC", "accion": "dividir"}}
        self.assertTrue(es_generador_automatico(tarea))

    def test_direccion_no_es_generador_auto(self):
        tarea = {"ola": "direccion-1201", "id": "DIR123", "prioridad": 95}
        self.assertFalse(es_generador_automatico(tarea))

    def test_prioridad_alta_no_es_generador_auto(self):
        tarea = {"ola": "algo", "id": "ALTA123", "prioridad": 90}
        self.assertFalse(es_generador_automatico(tarea))


class EsTareaDireccionTest(unittest.TestCase):
    """Pruebas para detectar tareas de la dirección."""

    def test_cola_direccion_es_direccion(self):
        tarea = {"id": "DIR123", "cola": "cola-direccion-audiovisual"}
        self.assertTrue(es_tarea_direccion(tarea, COLAS_DIRECCION))

    def test_prioridad_90_o_mas_es_direccion(self):
        tarea = {"id": "ALTA123", "prioridad": 90}
        self.assertTrue(es_tarea_direccion(tarea, COLAS_DIRECCION))

    def test_prioridad_95_es_direccion(self):
        tarea = {"id": "ALTA123", "prioridad": 95}
        self.assertTrue(es_tarea_direccion(tarea, COLAS_DIRECCION))

    def test_adelantar_maggasukha_es_direccion(self):
        tarea = {"id": "MAG123", "adelantar": "2026-12-01 · Maggasukha: arregla esto"}
        self.assertTrue(es_tarea_direccion(tarea, COLAS_DIRECCION))

    def test_tarea_normal_no_es_direccion(self):
        tarea = {"id": "NORMAL123", "prioridad": 50, "ola": "algo"}
        self.assertFalse(es_tarea_direccion(tarea, COLAS_DIRECCION))

    def test_prioridad_89_no_es_direccion(self):
        tarea = {"id": "CASI123", "prioridad": 89}
        self.assertFalse(es_tarea_direccion(tarea, COLAS_DIRECCION))


class TAREANuncaIntentadaTest(unittest.TestCase):
    """Pruebas para detectar tareas nunca intentadas."""

    def test_sin_intentos_auto_es_nunca_intentada(self):
        tarea = {"id": "T1", "intentos_auto": 0}
        self.assertTrue(TAREA_NUNCA_INTENTADA(tarea))

    def test_sin_campo_intentos_auto_es_nunca_intentada(self):
        tarea = {"id": "T1"}
        self.assertTrue(TAREA_NUNCA_INTENTADA(tarea))

    def test_con_intentos_auto_no_es_nunca_intentada(self):
        tarea = {"id": "T1", "intentos_auto": 3}
        self.assertFalse(TAREA_NUNCA_INTENTADA(tarea))

    def test_con_modelos_fallidos_no_es_nunca_intentada(self):
        tarea = {"id": "T1", "modelos_fallidos": ["modelo1"]}
        self.assertFalse(TAREA_NUNCA_INTENTADA(tarea))

    def test_con_t_reasignada_no_es_nunca_intentada(self):
        tarea = {"id": "T1", "t_reasignada": 1234567890}
        self.assertFalse(TAREA_NUNCA_INTENTADA(tarea))


class CerrarTareaTest(unittest.TestCase):
    """Pruebas para cerrar tareas (marcar como descartada)."""

    def setUp(self):
        self.tarea = {
            "id": "TEST123",
            "titulo": "Tarea de prueba",
            "ola": "rescate-nube",
            "prioridad": 30,
            "intentos_auto": 0,
        }

    def test_cerrar_agrega_estado_descartada_y_motivo(self):
        cerrada = cerrar_tarea(self.tarea, "antigua de generador automático (>14 días)")
        self.assertEqual(cerrada["estado"], "descartada")
        self.assertIn("motivo_descarte", cerrada)
        self.assertIn("generador", cerrada["motivo_descarte"])

    def test_cerrar_archivada_1206_true(self):
        cerrada = cerrar_tarea(self.tarea, "test")
        self.assertTrue(cerrada.get("archivada_1206"))

    def test_cerrar_no_modifica_original(self):
        original_id = self.tarea["id"]
        cerrada = cerrar_tarea(self.tarea, "test")
        self.assertEqual(self.tarea["id"], original_id)
        self.assertNotIn("estado", self.tarea)


class ReabrirTareaTest(unittest.TestCase):
    """Pruebas para reabrir tareas descartadas."""

    def setUp(self):
        self.tarea_cerrada = {
            "id": "TEST123",
            "titulo": "Tarea de prueba",
            "ola": "rescate-nube",
            "prioridad": 30,
            "estado": "descartada",
            "motivo_descarte": "antigua de generador automático (>14 días)",
            "archivada_1206": True,
        }

    def test_reabrir_quita_estado_y_motivo(self):
        reabierta = reabrir_tarea(self.tarea_cerrada)
        self.assertNotIn("estado", reabierta)
        self.assertNotIn("motivo_descarte", reabierta)
        self.assertFalse(reabierta.get("archivada_1206"))

    def test_reabrir_no_afecta_si_no_esta_cerrada(self):
        tarea_normal = {"id": "T1", "titulo": "Normal"}
        reabierta = reabrir_tarea(tarea_normal)
        self.assertEqual(reabierta, tarea_normal)


class FiltrarTareasPorGeneradorTest(unittest.TestCase):
    """Pruebas para el tope por generador (máx 40 pendientes sin intentar)."""

    def test_generador_con_41_tareas_desvia_la_41_a_en_espera(self):
        """Si un generador tiene >40 pendientes sin intentar, la 41 va a en-espera."""
        tareas = []
        for i in range(41):
            tareas.append({
                "id": f"GEN{i}",
                "ola": "imaginacion",
                "intentos_auto": 0,
                "prioridad": 30,
            })

        en_lista, en_espera = filtrar_tareas_por_generador(tareas, max_por_generador=40)
        self.assertEqual(len(en_lista), 40)
        self.assertEqual(len(en_espera), 1)
        self.assertEqual(en_espera[0]["id"], "GEN40")

    def test_generador_con_40_tareas_todas_en_lista(self):
        tareas = []
        for i in range(40):
            tareas.append({
                "id": f"GEN{i}",
                "ola": "imaginacion",
                "intentos_auto": 0,
                "prioridad": 30,
            })

        en_lista, en_espera = filtrar_tareas_por_generador(tareas, max_por_generador=40)
        self.assertEqual(len(en_lista), 40)
        self.assertEqual(len(en_espera), 0)

    def test_tareas_intentadas_no_cuentan_para_tope(self):
        """Tareas ya intentadas no cuentan para el tope de 40."""
        tareas = []
        # 40 nunca intentadas
        for i in range(40):
            tareas.append({
                "id": f"GEN{i}",
                "ola": "imaginacion",
                "intentos_auto": 0,
                "prioridad": 30,
            })
        # 10 ya intentadas
        for i in range(10):
            tareas.append({
                "id": f"GEN_INTENTADA{i}",
                "ola": "imaginacion",
                "intentos_auto": 3,
                "prioridad": 30,
            })

        en_lista, en_espera = filtrar_tareas_por_generador(tareas, max_por_generador=40)
        self.assertEqual(len(en_lista), 50)
        self.assertEqual(len(en_espera), 0)

    def test_tareas_direccion_no_cuentan_para_tope(self):
        """Tareas de dirección no cuentan para el tope."""
        tareas = []
        for i in range(45):
            tareas.append({
                "id": f"DIR{i}",
                "ola": "direccion-1201",
                "intentos_auto": 0,
                "prioridad": 95,
            })

        en_lista, en_espera = filtrar_tareas_por_generador(tareas, max_por_generador=40)
        self.assertEqual(len(en_lista), 45)
        self.assertEqual(len(en_espera), 0)


class HigieneListaTest(unittest.TestCase):
    """Pruebas de integración de higiene_lista."""

    def setUp(self):
        self.temp_dir = tempfile.mkdtemp()
        self.olas_dir = os.path.join(self.temp_dir, "starseed_memory_root", "olas")
        self.en_espera_dir = os.path.join(self.olas_dir, "en-espera")
        os.makedirs(self.olas_dir, exist_ok=True)
        os.makedirs(self.en_espera_dir, exist_ok=True)

    def _escribir_cola(self, nombre, tareas):
        import json
        ruta = os.path.join(self.olas_dir, nombre)
        with open(ruta, "w", encoding="utf-8") as f:
            json.dump(tareas, f, ensure_ascii=False)

    def _leer_cola(self, nombre):
        import json
        ruta = os.path.join(self.olas_dir, nombre)
        with open(ruta, encoding="utf-8") as f:
            return json.load(f)

    def test_cierra_tareas_viejas_de_generador_auto_mas_14_dias(self):
        """Tareas de generador automático >14 días sin intentar se cierran."""
        hace_20_dias = (datetime.now() - timedelta(days=20)).strftime("%Y-%m-%d %H:%M:%S")
        tareas = [{
            "id": "VIEJA1",
            "titulo": "Tarea vieja rescate",
            "ola": "rescate-nube-octubre",
            "prioridad": 30,
            "t": hace_20_dias,
            "intentos_auto": 0,
        }]
        self._escribir_cola("cola-test.json", tareas)

        cerradas, resumen = higiene_lista(self.temp_dir, simular=True)
        self.assertEqual(len(cerradas), 1)
        self.assertEqual(cerradas[0]["id"], "VIEJA1")
        self.assertEqual(cerradas[0]["estado"], "descartada")

    def test_no_cierra_tareas_direccion_aunque_viejas(self):
        """Tareas de dirección (cola-direccion-*, prioridad>=90, Maggasukha) NUNCA se cierran."""
        hace_30_dias = (datetime.now() - timedelta(days=30)).strftime("%Y-%m-%d %H:%M:%S")
        tareas = [{
            "id": "DIR_VIEJA1",
            "titulo": "Tarea dirección vieja",
            "ola": "direccion-1201",
            "prioridad": 95,
            "t": hace_30_dias,
            "intentos_auto": 0,
        }]
        self._escribir_cola("cola-direccion-test.json", tareas)

        cerradas, resumen = higiene_lista(self.temp_dir, simular=True)
        self.assertEqual(len(cerradas), 0)

    def test_no_cierra_prioridad_alta_aunque_vieja(self):
        """Tareas con prioridad >=90 no se cierran aunque sean viejas."""
        hace_30_dias = (datetime.now() - timedelta(days=30)).strftime("%Y-%m-%d %H:%M:%S")
        tareas = [{
            "id": "ALTA_VIEJA1",
            "titulo": "Tarea prioridad alta vieja",
            "ola": "algo",
            "prioridad": 90,
            "t": hace_30_dias,
            "intentos_auto": 0,
        }]
        self._escribir_cola("cola-test.json", tareas)

        cerradas, resumen = higiene_lista(self.temp_dir, simular=True)
        self.assertEqual(len(cerradas), 0)

    def test_cierra_prioridad_baja_mas_21_dias(self):
        """Tareas prioridad <50 y >21 días se cierran."""
        hace_25_dias = (datetime.now() - timedelta(days=25)).strftime("%Y-%m-%d %H:%M:%S")
        tareas = [{
            "id": "BAJA_VIEJA1",
            "titulo": "Tarea prioridad baja vieja",
            "ola": "algo",
            "prioridad": 40,
            "t": hace_25_dias,
            "intentos_auto": 0,
        }]
        self._escribir_cola("cola-test.json", tareas)
    
        cerradas, resumen = higiene_lista(self.temp_dir, simular=True)
        self.assertEqual(len(cerradas), 1)
        self.assertEqual(cerradas[0]["id"], "BAJA_VIEJA1")

    def test_no_cierra_prioridad_baja_menos_21_dias(self):
        """Tareas prioridad <50 pero <21 días NO se cierran."""
        hace_15_dias = (datetime.now() - timedelta(days=15)).strftime("%Y-%m-%d %H:%M:%S")
        tareas = [{
            "id": "BAJA_RECIENTE1",
            "titulo": "Tarea prioridad baja reciente",
            "ola": "algo",
            "prioridad": 40,
            "t": hace_15_dias,
            "intentos_auto": 0,
        }]
        self._escribir_cola("cola-test.json", tareas)

        cerradas, resumen = higiene_lista(self.temp_dir, simular=True)
        self.assertEqual(len(cerradas), 0)

    def test_tope_generador_desvia_a_en_espera(self):
        """Si generador tiene >40 pendientes sin intentar, nuevas van a en-espera."""
        tareas = []
        for i in range(45):
            tareas.append({
                "id": f"GEN{i}",
                "titulo": f"Tarea generador {i}",
                "ola": "imaginacion",
                "prioridad": 30,
                "intentos_auto": 0,
            })
        self._escribir_cola("cola-test.json", tareas)

        cerradas, resumen = higiene_lista(self.temp_dir, simular=True)
        # 40 en lista, 5 en en-espera (simular no escribe, pero resumen debe reflejarlo)
        self.assertIn("en_espera", resumen)
        self.assertEqual(resumen["en_espera"], 5)

    def test_nada_se_borra_solo_se_marca_descartada(self):
        """Las tareas cerradas quedan marcadas como descartada, no se borran."""
        hace_20_dias = (datetime.now() - timedelta(days=20)).strftime("%Y-%m-%d %H:%M:%S")
        tareas = [{
            "id": "VIEJA1",
            "titulo": "Tarea vieja",
            "ola": "rescate-nube",
            "prioridad": 30,
            "t": hace_20_dias,
            "intentos_auto": 0,
        }]
        self._escribir_cola("cola-test.json", tareas)

        cerradas, resumen = higiene_lista(self.temp_dir, simular=False)
        # Leer la cola actualizada
        cola_actual = self._leer_cola("cola-test.json")
        self.assertEqual(len(cola_actual), 1)
        self.assertEqual(cola_actual[0]["estado"], "descartada")
        self.assertIn("motivo_descarte", cola_actual[0])

    def test_reabrir_recupera_tarea_descartada(self):
        """reabrir_tarea recupera una tarea marcada como descartada."""
        hace_20_dias = (datetime.now() - timedelta(days=20)).strftime("%Y-%m-%d %H:%M:%S")
        tareas = [{
            "id": "VIEJA1",
            "titulo": "Tarea vieja",
            "ola": "rescate-nube",
            "prioridad": 30,
            "t": hace_20_dias,
            "intentos_auto": 0,
        }]
        self._escribir_cola("cola-test.json", tareas)

        higiene_lista(self.temp_dir, simular=False)
        cola_actual = self._leer_cola("cola-test.json")
        self.assertEqual(cola_actual[0]["estado"], "descartada")

        # Reabrir
        reabierta = reabrir_tarea(cola_actual[0])
        self.assertNotIn("estado", reabierta)
        self.assertNotIn("motivo_descarte", reabierta)

    def test_resumen_incluye_contadores_correctos(self):
        """El resumen incluye: totales, nunca intentadas, por generador, dirección, cerradas hoy."""
        hace_25_dias = (datetime.now() - timedelta(days=25)).strftime("%Y-%m-%d %H:%M:%S")
        hace_5_dias = (datetime.now() - timedelta(days=5)).strftime("%Y-%m-%d %H:%M:%S")
        tareas = [
            # 3 viejas de generador auto (deben cerrarse)
            {"id": "GEN1", "ola": "rescate-nube", "prioridad": 30, "t": hace_25_dias, "intentos_auto": 0},
            {"id": "GEN2", "ola": "imaginacion", "prioridad": 30, "t": hace_25_dias, "intentos_auto": 0},
            {"id": "GEN3", "ola": "sueños", "prioridad": 30, "t": hace_25_dias, "intentos_auto": 0},
            # 2 dirección (no se cierran)
            {"id": "DIR1", "ola": "direccion-1201", "prioridad": 95, "t": hace_25_dias, "intentos_auto": 0},
            {"id": "DIR2", "ola": "direccion-1130", "prioridad": 90, "t": hace_25_dias, "intentos_auto": 0},
            # 2 recientes generador auto (no se cierran)
            {"id": "GEN4", "ola": "rescate-nube", "prioridad": 30, "t": hace_5_dias, "intentos_auto": 0},
            {"id": "GEN5", "ola": "imaginacion", "prioridad": 30, "t": hace_5_dias, "intentos_auto": 0},
            # 1 prioridad baja vieja (debe cerrarse)
            {"id": "BAJA1", "ola": "otro", "prioridad": 40, "t": hace_25_dias, "intentos_auto": 0},
        ]
        self._escribir_cola("cola-test.json", tareas)
    
        cerradas, resumen = higiene_lista(self.temp_dir, simular=True)
    
        self.assertEqual(resumen["total_pendientes"], 8)
        self.assertEqual(resumen["nunca_intentadas"], 8)
        self.assertEqual(resumen["cerradas_hoy"], 4)  # 3 generador + 1 prioridad baja
        self.assertEqual(resumen["tareas_direccion"], 2)
        self.assertIn("por_generador", resumen)
        self.assertEqual(resumen["por_generador"]["rescate"], 2)
        self.assertEqual(resumen["por_generador"]["imaginacion"], 2)
        self.assertEqual(resumen["por_generador"]["suenos"], 1)
        self.assertEqual(resumen["por_generador"]["otro"], 1)


class GenerarResumenTest(unittest.TestCase):
    """Pruebas para la generación del resumen legible."""

    def test_resumen_formato_legible(self):
        resumen = {
            "total_pendientes": 100,
            "nunca_intentadas": 80,
            "cerradas_hoy": 10,
            "tareas_direccion": 5,
            "por_generador": {"rescate": 30, "imaginacion": 25, "sueños": 15, "otro": 10},
            "motivos_cierre": {"generador_auto_14d": 8, "prioridad_baja_21d": 2},
        }
        texto = generar_resumen(resumen)
        self.assertIn("100 pendientes", texto)
        self.assertIn("80 nunca intentadas", texto)
        self.assertIn("10 cerradas hoy", texto)
        self.assertIn("5 de la dirección", texto)
        self.assertIn("rescate: 30", texto)
        self.assertIn("imaginacion: 25", texto)
        self.assertIn("generador automático >14d: 8", texto)
        self.assertIn("prioridad <50 >21d: 2", texto)


if __name__ == "__main__":
    unittest.main()


class PrioridadEnTextoTest(unittest.TestCase):
    """(2026-12-12, SUP1212B) «prioridad»: "80" (texto) tiraba la higiene entera en cada pasada de la agenda."""

    def _cola(self, olas, nombre, tareas):
        import json
        with open(os.path.join(olas, nombre), "w", encoding="utf-8") as f:
            json.dump({"tareas": tareas}, f)

    def test_prioridad_en_texto_no_tira_la_higiene(self):
        hace_30 = (datetime.now() - timedelta(days=30)).strftime("%Y-%m-%d %H:%M:%S")
        with tempfile.TemporaryDirectory() as raiz:
            olas = os.path.join(raiz, "starseed_memory_root", "olas")
            os.makedirs(olas)
            self._cola(olas, "cola-revisor-20261211.json", [
                {"id": "PRI1111A", "titulo": "x", "prioridad": "80", "t": hace_30},
                {"id": "BAJ1111A", "titulo": "y", "prioridad": "10", "t": hace_30},
            ])
            cerradas, resumen = higiene_lista(raiz, simular=True)
        ids = {c.get("id") for c in cerradas}
        self.assertNotIn("PRI1111A", ids)  # 80 no es prioridad baja
        self.assertIn("BAJ1111A", ids)  # «10» sí, y lleva más de 21 días

    def test_prioridad_en_texto_alta_cuenta_como_direccion(self):
        self.assertTrue(es_tarea_direccion({"id": "X", "prioridad": "95"}))
        self.assertFalse(es_tarea_direccion({"id": "X", "prioridad": "alta"}))


class DireccionPorArchivoYFormaTest(unittest.TestCase):
    """(2026-12-12, SUP1212E) La primera pasada que no se cayó descartó tareas de colas de la dirección (sin campo
    «cola») y una cola {ola, tareas} se habría escrito como lista suelta."""

    def _escribir(self, olas, nombre, contenido):
        import json
        with open(os.path.join(olas, nombre), "w", encoding="utf-8") as f:
            json.dump(contenido, f)

    def _leer(self, olas, nombre):
        import json
        with open(os.path.join(olas, nombre), encoding="utf-8") as f:
            return json.load(f)

    def test_una_tarea_de_cola_de_direccion_sin_campo_cola_no_se_cierra(self):
        hace_30 = (datetime.now() - timedelta(days=30)).strftime("%Y-%m-%d %H:%M:%S")
        with tempfile.TemporaryDirectory() as raiz:
            olas = os.path.join(raiz, "starseed_memory_root", "olas")
            os.makedirs(olas)
            self._escribir(olas, "cola-direccion-audiovisual.json", [
                {"id": "ALC1125B-d2s-d2", "titulo": "parte 2 de 3", "t": hace_30}])
            self._escribir(olas, "cola-revisor-20261105.json", [
                {"id": "REV1105A-d2", "titulo": "parte 2", "t": hace_30}])
            cerradas, _ = higiene_lista(raiz, simular=False)
            ids = {c.get("id") for c in cerradas}
            self.assertNotIn("ALC1125B-d2s-d2", ids)
            self.assertIn("REV1105A-d2", ids)  # la del revisor, fuera de la dirección, sí
            self.assertNotEqual(self._leer(olas, "cola-direccion-audiovisual.json")[0].get("estado"), "descartada")

    def test_una_cola_con_ola_y_tareas_conserva_su_forma(self):
        hace_30 = (datetime.now() - timedelta(days=30)).strftime("%Y-%m-%d %H:%M:%S")
        with tempfile.TemporaryDirectory() as raiz:
            olas = os.path.join(raiz, "starseed_memory_root", "olas")
            os.makedirs(olas)
            self._escribir(olas, "cola-capacidad-20261002.json", {"ola": "capacidad-1002", "tareas": [
                {"id": "CAP1002A-d1", "titulo": "relleno", "t": hace_30}]})
            cerradas, _ = higiene_lista(raiz, simular=False)
            self.assertEqual({c.get("id") for c in cerradas}, {"CAP1002A-d1"})
            d = self._leer(olas, "cola-capacidad-20261002.json")
            self.assertIsInstance(d, dict)
            self.assertEqual(d.get("ola"), "capacidad-1002")
            self.assertEqual(d["tareas"][0].get("estado"), "descartada")
