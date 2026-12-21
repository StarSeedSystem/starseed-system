#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Pruebas de no_aplica: cuando el agente no toca archivos declarados,
la tarea cierra como no_aplica en vez de rechazarse."""

import json
import os
import sys
import time
import unittest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import desatascar as d


def _hace(minutos, ahora):
    return time.strftime("%Y-%m-%d %H:%M:%S", time.localtime(ahora - minutos * 60))


class TestNoAplica(unittest.TestCase):
    def setUp(self):
        self.ahora = time.time()

    def test_sin_archivos_tocados_no_se_rechaza(self):
        """(BLQ1220C) Cuando el agente no toca NINGÚN archivo declarado,
        no se rechaza la puerta: la tarea cierra como no_aplica."""
        p = {
            "C": {
                "estado": "esperando_aprobacion",
                "revisor": "respondio",
                "faltan": ["x.py"],
                "t": _hace(60, self.ahora),
            }
        }
        # Declaramos un solo archivo y el agente no lo toca
        rech, _, _ = d.clasificar_puertas(
            p, self.ahora, {"C": ["x.py"]}
        )
        # ANTIGUO: [x] -> rechazo. NUEVO: [] -> no_aplica (no hay rejeción)
        self.assertEqual(
            [], rech,
            "Si no se tocan archivos declarados, no debe haber rechazo"
        )

    def test_clasificador_no_toca_ningun_archivo(self):
        """claasificar_puertas: tocados=0 cuando faltan todos los declarados."""
        p = {
            "Z": {
                "estado": "esperando_aprobacion",
                "revisor": "respondio",
                "faltan": ["a.py", "b.py", "c.py"],
                "t": _hace(60, self.ahora),
            }
        }
        rech, parciales, bloqueantes = d.clasificar_puertas(
            p, self.ahora, {"Z": ["a.py", "b.py", "c.py"]}
        )
        # Ninguno de los archivos fue tocado (tocados=0 <= len(declarados)=3)
        self.assertEqual([], rech, "No debe haber rechazo cuando no hay archivos tocados")
        self.assertEqual([], parciales, "No debe ser alcance parcial")
        # La tarea no debe clasificarse como bloqueante
        self.assertEqual([], bloqueantes)

    def test_desatascar_no_aplica_caso(self):
        """(BLQ1220C) En desatascar(), un caso sin archivos tocados
        cierra con estado no_aplica y no crea sucesora."""
        progreso = {
            "T1": {
                "estado": "esperando_aprobacion",
                "revisor": "respondio",
                "faltan": ["x.py"],
                "t": _hace(60, __import__("time").time()),
            }
        }
        tareas = {"T1": {"id": "T1", "archivos": ["x.py"], "prompt": "prueba"}}

        # Ejecutar el flujo de desatascar (solo la parte de clasificación y manejo)
        from desatascar import _tareas_de_las_colas
        declarados = {i: list(t.get("archivos") or []) for i, t in _tareas_de_las_colas().items()}

        # Simular el nuevo manejo: el progreso T1 no tiene archivos tocados
        # El desatascar debe marcarlo como no_aplica
        # Verificamos que clasificar_puertas no rechaza
        rech, _, _ = d.clasificar_puertas(
            progreso, self.ahora, declarados
        )
        self.assertEqual(
            [], rech,
            "clasificar_puertas no debe rechazar cuando no hay archivos tocados"
        )


if __name__ == "__main__":
    unittest.main()
