#!/usr/bin/env python3
"""Pruebas para BLQ1220B: detección de 'degraded' y 'stream interrupted' como fallo del proveedor.

(2026-12-20) NVIDIA nemotron estuvo 'DEGRADED' y sus cortes 'stream interrupted' contaron como
fallos del MODELO en lugar de del proveedor. Esto causó que el modelo se retirara de la rotación
prematuramente, dejando la tarea sin escritores disponibles.

Las pistas 'degraded' y 'stream interrupted' deben ser detectadas en líneas de error de la API,
no en la salida de transcripción de herramientas del agente.
"""

import importlib.util
import sys
import unittest
from pathlib import Path

PISTA_TEST = "enjambre_test_1220"


def _importar_enjambre():
    ruta = Path(__file__).with_name("starseed-enjambre.py")
    spec = importlib.util.spec_from_file_location(PISTA_TEST, ruta)
    modulo = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(modulo)
    return modulo


enjambre = _importar_enjambre()


class TestProveedorDegradado(unittest.TestCase):
    def test_degraded_en_linea_error_api(self) -> None:
        """'degraded' como estado del servicio en una línea de error de la API."""
        salidas = (
            'Error: service degraded, try again later',
            'AI_APICallError: model status: degraded',
            '{"error": "Request failed with status code 503: degraded"}',
            'HTTP Error: 503 - service degraded',
        )
        for salida in salidas:
            with self.subTest(salida=salida):
                self.assertEqual(enjambre.fallo_de_proveedor(salida), "degraded")

    def test_stream_interrupted_en_linea_error_api(self) -> None:
        """'stream interrupted' como error de conexión en línea de error de la API."""
        salidas = (
            'Error: stream interrupted, connection lost',
            'AI_APICallError: stream interrupted',
            '{"error": "StreamingError: stream interrupted"}',
            'HTTP Error: stream interrupted while processing request',
        )
        for salida in salidas:
            with self.subTest(salida=salida):
                self.assertEqual(enjambre.fallo_de_proveedor(salida), "stream interrupted")

    def test_texto_normal_no_es_fallo_de_proveedor(self) -> None:
        """El agente menciona 'degraded' o 'stream interrupted' en su salida normal - no es fallo del proveedor."""
        salidas = (
            "\n".join([
                "$ opencode run --model nvidia/nemotron-3-super",
                "→ build · nemotron-3-super",
                "→ leyendo src/lib/archivo.ts",
                "Contenido mencionado: 'el servicio estaba degraded por unos minutos'",
                "Completed successfully",
            ]),
            "\n".join([
                "$ opencode run --model nvidia/nemotron-3-super",
                "→ build · nemotron-3-super",
                "→ leyendo src/lib/stream-utils.ts",
                "He probado el stream interrupted y funcionó correctamente",
                "Completed without modifying files",
            ]),
        )
        for salida in salidas:
            with self.subTest(salida=salida):
                self.assertIsNone(enjambre.fallo_de_proveedor(salida))

    def test_degraded_y_stream_interrupted_con_colores_ansi(self) -> None:
        """Las pistas deben detectarse aun con códigos ANSI de colores."""
        salidas = (
            '\x1b[31mError: stream interrupted\x1b[0m',
            '\x1b[31mError: service degraded\x1b[0m',
        )
        for salida in salidas:
            with self.subTest(salida=salida):
                result = enjambre.fallo_de_proveedor(salida)
                self.assertIsNotNone(result)
                self.assertIn(result, ("degraded", "stream interrupted"))


if __name__ == "__main__":
    unittest.main()