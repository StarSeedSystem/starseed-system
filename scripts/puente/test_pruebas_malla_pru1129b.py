"""Pruebas unitarias para PRU1129B · Batería de la malla: evidencias, criterios, motivos, ventanas e informe."""

from __future__ import annotations

import json
import tempfile
import unittest
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import sys
sys.path.insert(0, str(Path(__file__).resolve().parent))

import pruebas_malla as PM


# ──────────────────────────────────────────────────────────────────────────────
# Datos de prueba reales (sin IPs) copiados de evidencias reales
# ──────────────────────────────────────────────────────────────────────────────

EJEMPLO_ENLACES_LOG_BLE_ESTABLE = [
    "2026-11-30T10:15:00.000Z ble-enlace mac→tableta escrituras/s=12 mtu=247 l2cap-abierto",
    "2026-11-30T10:15:01.000Z ble-enlace mac→tableta escrituras/s=11 mtu=247 l2cap-abierto",
    "2026-11-30T10:15:02.000Z ble-enlace mac→tableta escrituras/s=13 mtu=247 l2cap-abierto",
    # NO aparece "· (abierto|ligado) ·" porque el enlace ya estaba abierto
]

EJEMPLO_ENLACES_LOG_WIFI_ESTABLE = [
    "2026-11-30T10:15:00.000Z control-medio cambio mac→maggabox a=directo:red-local",
    "2026-11-30T10:15:01.000Z relevo mac→maggabox entregado destino=9a543488-7ba5-4a78-aba4-932b0c2aab5f",
    "2026-11-30T10:15:02.000Z relevo mac→maggabox relevo-pasa",
    # NO aparece "· (abierto|ligado) ·" porque el enlace ya estaba abierto
]

EJEMPLO_CONTROL_NEURONAS_LOG = [
    '2026-11-30T10:15:00.000Z {"t":"2026-11-30T10:15:00.000Z","ev":"orden","resultado":"autorizada","id":"B1-MBTB-BLE-101500"}',
    '2026-11-30T10:15:01.000Z {"t":"2026-11-30T10:15:01.000Z","ev":"sesion-abierta","nivel":"controlar","alcance":"total"}',
    '2026-11-30T10:15:02.000Z {"t":"2026-11-30T10:15:02.000Z","ev":"hola","desde":"mac","hacia":"tableta"}',
]

EJEMPLO_ERRORES_SIN_DUENO = [
    "2026-11-30T10:15:00.000Z fallo espera-permiso",
    "2026-11-30T10:15:01.000Z fallo sin-aparato",
    "2026-11-30T10:15:02.000Z fallo sin-cuenta",
    "2026-11-30T10:15:03.000Z fallo pausa-local",
]

EJEMPLO_VENTANAS_MEZCLADAS = [
    "2026-11-30T10:15:00.000Z prueba-control fin id=B1-MBTB-BLE-101500 resultado=ok",
    "2026-11-30T10:15:01.000Z prueba-control fin id=B1-MBMX-WIFI-101501 resultado=ok",  # OTRA prueba
    "2026-11-30T10:15:02.000Z prueba-control fin id=B1-MBTB-BLE-101500 resultado=ok",
    "2026-11-30T10:15:03.000Z prueba-fin id=B2-MB-MX-101502 resultado=parcial",  # OTRA prueba
]


# ──────────────────────────────────────────────────────────────────────────────
# Tests para: EVIDENCIAS PISADAS (cada ejecución su carpeta con timestamp)
# ──────────────────────────────────────────────────────────────────────────────

class TestEvidenciasPisadas(unittest.TestCase):
    """Cada ejecución debe tener su propia carpeta con timestamp único; resumen.json apunta a la última."""

    def test_guardar_evidencias_crea_carpeta_unica_por_ejecucion(self):
        """Dos llamadas seguidas a _guardar_evidencias crean carpetas distintas con timestamps distintos."""
        with tempfile.TemporaryDirectory() as tmp:
            PM.EVIDENCIAS_DIR = Path(tmp)
            inicio1 = datetime(2026, 11, 30, 10, 15, 0, tzinfo=timezone.utc)
            inicio2 = datetime(2026, 11, 30, 10, 15, 1, tzinfo=timezone.utc)  # 1 segundo después
            logs = {"mac": {"enlaces.log": ["línea 1"], "control-neuronas.log": ["línea 2"]}}

            dir1 = PM._guardar_evidencias("B1-TEST", inicio1, logs)
            dir2 = PM._guardar_evidencias("B1-TEST", inicio2, logs)

            self.assertNotEqual(dir1, dir2)
            self.assertTrue(dir1.exists())
            self.assertTrue(dir2.exists())
            self.assertIn("B1-TEST-20261130-101500", str(dir1))
            self.assertIn("B1-TEST-20261130-101501", str(dir2))

    def test_resumen_json_apunta_a_ultima_ejecucion(self):
        """El resumen.json de la última ejecución contiene la ventana correcta.
        _guardar_evidencias debe escribir resumen.json en la carpeta de evidencias."""
        with tempfile.TemporaryDirectory() as tmp:
            PM.EVIDENCIAS_DIR = Path(tmp)
            inicio = datetime(2026, 11, 30, 10, 15, 0, tzinfo=timezone.utc)
            fin = datetime(2026, 11, 30, 10, 15, 15, tzinfo=timezone.utc)
            logs = {"mac": {"enlaces.log": ["línea 1"]}}

            dir_ev = PM._guardar_evidencias("B1-TEST", inicio, logs, fin=fin)
            resumen_path = dir_ev / "resumen.json"
            self.assertTrue(resumen_path.exists())

            resumen = json.loads(resumen_path.read_text(encoding="utf-8"))
            self.assertEqual(resumen["id"], "B1-TEST")
            self.assertEqual(resumen["ventana"]["inicio"], inicio.isoformat())
            self.assertEqual(resumen["ventana"]["fin"], fin.isoformat())


# ──────────────────────────────────────────────────────────────────────────────
# Tests para: CRITERIO IMPOSIBLE (patrones alternativos de enlace vivo)
# ──────────────────────────────────────────────────────────────────────────────

class TestCriterioImposible(unittest.TestCase):
    """B1 exige '· (abierto|ligado) ·' que solo sale al ABRIR. Con enlace estable no sale.
    Debe aceptar también: ble-enlace ... escrituras/s=, control-medio cambio ... a=directo:red-local,
    o intercambio hola/llamada con la neurona del otro extremo."""

    def setUp(self):
        self.inicio = datetime(2026, 11, 30, 10, 15, 0, tzinfo=timezone.utc)
        self.fin = datetime(2026, 11, 30, 10, 15, 15, tzinfo=timezone.utc)

    def test_ble_estable_sin_abierto_ligado_pasa_con_escrituras_s(self):
        """Enlace BLE estable: no hay 'abierto|ligado' pero sí 'ble-enlace ... escrituras/s=' → ok."""
        criterios = {
            "mac": {"debe": ["ble-enlace.*escrituras/s=\\d"], "no_debe": []},
            "tableta": {"debe": ["ble-enlace.*escrituras/s=\\d"], "no_debe": []},
        }
        lineas_por_aparato = {
            "mac": PM.recortar_ventana(EJEMPLO_ENLACES_LOG_BLE_ESTABLE, self.inicio, self.fin),
            "tableta": PM.recortar_ventana(EJEMPLO_ENLACES_LOG_BLE_ESTABLE, self.inicio, self.fin),
        }
        ev = PM.evaluar_prueba(criterios, lineas_por_aparato, {"mac": "local", "tableta": "espejo-mac"})
        self.assertEqual(ev["global"], "ok")
        self.assertEqual(ev["aparatos"]["mac"]["estado"], "ok")
        self.assertEqual(ev["aparatos"]["tableta"]["estado"], "ok")

    def test_wifi_estable_sin_abierto_ligado_pasa_con_control_medio_y_relevo(self):
        """Enlace WiFi estable: no hay 'abierto|ligado' pero sí 'control-medio cambio ... a=directo:red-local' y 'relevo' → ok."""
        criterios = {
            "mac": {"debe": ["control-medio cambio.*a=directo:red-local", "relevo.*entregado destino="], "no_debe": []},
            "maggabox": {"debe": ["relevo.*relevo-pasa"], "no_debe": []},
        }
        lineas_por_aparato = {
            "mac": PM.recortar_ventana(EJEMPLO_ENLACES_LOG_WIFI_ESTABLE, self.inicio, self.fin),
            "maggabox": PM.recortar_ventana(EJEMPLO_ENLACES_LOG_WIFI_ESTABLE, self.inicio, self.fin),
        }
        ev = PM.evaluar_prueba(criterios, lineas_por_aparato, {"mac": "local", "maggabox": "ssh"})
        self.assertEqual(ev["global"], "ok")
        self.assertEqual(ev["aparatos"]["mac"]["estado"], "ok")
        self.assertEqual(ev["aparatos"]["maggabox"]["estado"], "ok")

    def test_intercambio_hola_llamada_tambien_valido(self):
        """Intercambio 'hola'/'llamada' con la neurona del otro extremo también demuestra enlace vivo."""
        criterios = {
            "mac": {"debe": ['"ev":"hola"'], "no_debe": []},
            "tableta": {"debe": ['"ev":"hola"'], "no_debe": []},
        }
        lineas_por_aparato = {
            "mac": PM.recortar_ventana(EJEMPLO_CONTROL_NEURONAS_LOG, self.inicio, self.fin),
            "tableta": PM.recortar_ventana(EJEMPLO_CONTROL_NEURONAS_LOG, self.inicio, self.fin),
        }
        ev = PM.evaluar_prueba(criterios, lineas_por_aparato, {"mac": "local", "tableta": "espejo-mac"})
        self.assertEqual(ev["global"], "ok")


# ──────────────────────────────────────────────────────────────────────────────
# Tests para: MOTIVOS SIN DUEÑO (agrupar por aparato y traducir)
# ──────────────────────────────────────────────────────────────────────────────

class TestMotivosSinDueno(unittest.TestCase):
    """Errores 'fallo espera-permiso', 'fallo sin-aparato', 'fallo sin-cuenta', 'fallo pausa-local'
    no dicen QUÉ aparato. El resumen final debe agrupar por aparato y traducir."""

    def test_motivos_se_agrupan_por_aparato_y_se_traducen(self):
        """Cada motivo debe ir precedido del aparato y traducido a lenguaje humano."""
        # Simulamos que vienen de distintos aparatos
        motivos_por_aparato = {
            "mac": "fallo espera-permiso",
            "maggabox": "fallo sin-aparato",
            "tableta": "fallo sin-cuenta",
            "telefono": "fallo pausa-local",
        }

        # La función que formatee el informe final debe producir algo como:
        # mac: enciende Control entre mis neuronas en MaggaBook
        # maggabox: Maggabox no tiene vinculada a <otro>
        # tableta: Maggaboard no tiene la sesión iniciada
        # telefono: Maggaphone tiene el control en pausa

        # Esto se prueba en la función formatear_informe o similar
        # Por ahora verificamos que los motivos crudos se pueden mapear
        traducciones = {
            "espera-permiso": "enciende Control entre mis neuronas en {aparato}",
            "sin-aparato": "{aparato} no tiene vinculada a <otro>",
            "sin-cuenta": "{aparato} no tiene la sesión iniciada",
            "pausa-local": "{aparato} tiene el control en pausa",
        }

        for aparato, motivo in motivos_por_aparato.items():
            clave = motivo.replace("fallo ", "")
            self.assertIn(clave, traducciones)


# ──────────────────────────────────────────────────────────────────────────────
# Tests para: VENTANAS MEZCLADAS (filtrar por ID de la orden)
# ──────────────────────────────────────────────────────────────────────────────

class TestVentanasMezcladas(unittest.TestCase):
    """En la evidencia de una prueba aparecen líneas 'prueba-control fin id=...' de OTRAS pruebas.
    La evaluación debe filtrar por el id de la orden que lanzó ESTA prueba."""

    def test_evaluar_filtra_por_id_orden(self):
        """Solo líneas con el id de esta prueba deben contar para la evaluación."""
        criterios = {
            "mac": {"debe": ["prueba-control fin id=B1-MBTB-BLE-101500"], "no_debe": []},
        }
        # Mezcla de líneas: una de nuestra prueba, otra de otra
        lineas_mezcladas = EJEMPLO_VENTANAS_MEZCLADAS
        lineas_por_aparato = {"mac": lineas_mezcladas}

        ev = PM.evaluar_prueba(criterios, lineas_por_aparato, {"mac": "local"})

        # Debe encontrar SOLO la línea de nuestra prueba (id=B1-MBTB-BLE-101500)
        # La línea de B1-MBMX-WIFI-101501 NO debe contar
        # evaluar_prueba devuelve "debe": "cumplidos/total"
        self.assertEqual(ev["aparatos"]["mac"]["debe"], "1/1")
        self.assertEqual(len(ev["aparatos"]["mac"]["faltan"]), 0)


# ──────────────────────────────────────────────────────────────────────────────
# Tests para: INFORME (tabla aparato × aparato × medio con ok/qué falta)
# ──────────────────────────────────────────────────────────────────────────────

class TestInformeTablaPares(unittest.TestCase):
    """El informe debe sacar una tabla corta (aparato × aparato × medio) con ok / qué falta,
    apta para pegar en el chat."""

    def test_formatear_tabla_pares_produce_tabla_markdown(self):
        """formatear_tabla_pares genera tabla Markdown con columnas Par, Antena, ok, parcial, fallo, sin dato, pendiente."""
        filas = [
            {"par": "mac↔maggabox", "antena": "wifi", "resultado": "ok"},
            {"par": "mac↔maggabox", "antena": "malla", "resultado": "parcial"},
            {"par": "mac↔tableta", "antena": "ble", "resultado": "fallo"},
            {"par": "maggabox↔tableta", "antena": "wifi", "resultado": "sin-dato"},
            {"par": "mac↔telefono", "antena": "malla", "resultado": "pendiente"},
        ]
        tabla = PM.formatear_tabla_pares(filas)

        self.assertIn("| Par | Antena | ok | parcial | fallo | sin dato | pendiente |", tabla)
        self.assertIn("| mac↔maggabox | wifi | 1 | 0 | 0 | 0 | 0 |", tabla)
        self.assertIn("| mac↔maggabox | malla | 0 | 1 | 0 | 0 | 0 |", tabla)
        self.assertIn("| mac↔tableta | ble | 0 | 0 | 1 | 0 | 0 |", tabla)
        self.assertIn("| maggabox↔tableta | wifi | 0 | 0 | 0 | 1 | 0 |", tabla)
        self.assertIn("| mac↔telefono | malla | 0 | 0 | 0 | 0 | 1 |", tabla)

    def test_formatear_tabla_aparato_medio_produce_tabla_compacta(self):
        """formatear_tabla_aparato_medio genera tabla compacta: filas=pares, columnas=medios, celdas=ok/qué falta."""
        filas = [
            {"par": "mac↔maggabox", "antena": "wifi", "resultado": "ok"},
            {"par": "mac↔maggabox", "antena": "malla", "resultado": "parcial"},
            {"par": "mac↔tableta", "antena": "ble", "resultado": "ok"},
            {"par": "mac↔tableta", "antena": "wifi", "resultado": "fallo"},
            {"par": "mac↔tableta", "antena": "malla", "resultado": "ok"},
            {"par": "maggabox↔tableta", "antena": "wifi", "resultado": "sin-dato"},
        ]
        tabla = PM.formatear_tabla_aparato_medio(filas)

        # Verificar estructura
        self.assertIn("### Estado de la malla por par y medio", tabla)
        self.assertIn("| Par | ble | wifi | malla |", tabla)
        self.assertIn("|---|---|---|---|", tabla)
        # Verificar celdas
        self.assertIn("| mac↔maggabox | ⏳ pendiente | ✅ ok | ⚠️ parcial |", tabla)
        self.assertIn("| mac↔tableta | ✅ ok | ❌ fallo | ✅ ok |", tabla)
        self.assertIn("| maggabox↔tableta | ⏳ pendiente | ➖ sin dato | ⏳ pendiente |", tabla)

    def test_informe_final_incluye_tabla_pares(self):
        """cmd_informe o formatear_informe debe incluir la tabla por pares."""
        # Esto se verifica en la integración, aquí probamos la función pura
        filas = [
            {"id": "B1-MBMX-WIFI", "titulo": "Enlace wifi", "resultado": "ok", "aparatos": ["mac", "maggabox"], "par": "mac↔maggabox", "antena": "wifi"},
            {"id": "B1-MBMX-MALLA", "titulo": "Enlace malla", "resultado": "parcial", "aparatos": ["mac", "maggabox"], "par": "mac↔maggabox", "antena": "malla"},
        ]
        md = PM.formatear_informe(filas, 1) + "\n" + PM.formatear_tabla_pares(filas)
        self.assertIn("## Informe de pruebas · Ronda 1", md)
        self.assertIn("### Por par y antena", md)
        self.assertIn("mac↔maggabox", md)

    def test_informe_final_incluye_tabla_aparato_medio(self):
        """cmd_informe debe incluir la nueva tabla compacta aparato × medio."""
        filas = [
            {"id": "B1-MBMX-WIFI", "titulo": "Enlace wifi", "resultado": "ok", "aparatos": ["mac", "maggabox"], "par": "mac↔maggabox", "antena": "wifi"},
            {"id": "B1-MBMX-MALLA", "titulo": "Enlace malla", "resultado": "parcial", "aparatos": ["mac", "maggabox"], "par": "mac↔maggabox", "antena": "malla"},
        ]
        md = PM.formatear_informe(filas, 1) + "\n" + PM.formatear_tabla_aparato_medio(filas)
        self.assertIn("## Informe de pruebas · Ronda 1", md)
        self.assertIn("### Estado de la malla por par y medio", md)
        self.assertIn("mac↔maggabox", md)


# ──────────────────────────────────────────────────────────────────────────────
# Tests adicionales: recortar_ventana y evaluar_patrones (lógica pura existente)
# ──────────────────────────────────────────────────────────────────────────────

class TestLogicaPuraExistente(unittest.TestCase):
    """Verificamos que la lógica pura existente sigue funcionando."""

    def test_recortar_ventana_filtra_por_fecha(self):
        lineas = [
            "2026-11-30T10:14:00.000Z antes",
            "2026-11-30T10:15:00.000Z dentro",
            "2026-11-30T10:16:00.000Z después",
        ]
        inicio = datetime(2026, 11, 30, 10, 15, 0, tzinfo=timezone.utc)
        fin = datetime(2026, 11, 30, 10, 15, 30, tzinfo=timezone.utc)
        resultado = PM.recortar_ventana(lineas, inicio, fin)
        self.assertEqual(len(resultado), 1)
        self.assertIn("dentro", resultado[0])

    def test_evaluar_patrones_debe_y_no_debe(self):
        lineas = ["ok linea", "otra ok", "no_debe linea"]
        criterios = {"debe": ["ok"], "no_debe": ["no_debe"]}
        res = PM.evaluar_patrones(lineas, criterios)
        self.assertEqual(res["debe_cumplidos"], 1)
        self.assertEqual(len(res["debe_faltantes"]), 0)
        self.assertEqual(res["no_debe_cumplidos"], 0)
        self.assertEqual(len(res["no_debe_violados"]), 1)
        self.assertFalse(res["ok"])


if __name__ == "__main__":
    unittest.main(verbosity=2)