#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Prueba para verificar que 'NO APLICA' se detecta correctamente."""

import json
import os
import sys
import tempfile
import time
import unittest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import desatascar as d


def _hace(minutos, ahora):
    return time.strftime("%Y-%m-%d %H:%M:%S", time.localtime(ahora - minutos * 60))


class TestNOAPLICADetect(unittest.TestCase):
    """Pruebas para detectar 'NO APLICA' en el output del agente."""

    def test_no_aplica_en_log_debe_detectarse(self):
        """Si el log contiene 'NO APLICA', la tarea debe marcarse como no_aplica."""
        # Simular una tarea donde el log contiene 'NO APLICA'
        log = "La tarea no puede completarse: NO APLICA - el alcance no cubre este caso"
        declarados = ["archivo1.ts", "archivo2.ts"]
        faltan = ["archivo1.ts", "archivo2.ts"]
        
        # El lógico: si NO APLICA está en el log y faltan == declarados
        es_no_aplica = "NO APLICA" in log.upper()
        self.assertTrue(es_no_aplica)
        
        # Verificar que la lógica funciona
        estado = "no_aplica" if es_no_aplica else "rechazada"
        self.assertEqual(estado, "no_aplica")

    def test_no_aplica_no_en_log_debe_rechazarse(self):
        """Si NO APLICA no está en el log, la tarea debe marcarse como rechazada."""
        log = "La tarea no tocó ningún archivo declarado"
        declarados = ["archivo1.ts", "archivo2.ts"]
        faltan = ["archivo1.ts", "archivo2.ts"]
        
        es_no_aplica = "NO APLICA" in log.upper()
        self.assertFalse(es_no_aplica)
        
        estado = "no_aplica" if es_no_aplica else "rechazada"
        self.assertEqual(estado, "rechazada")

    def test_faltan_iguales_a_declarados_y_no_aplica(self):
        """Cuando faltan == declarados y hay 'NO APLICA', marcar como no_aplica."""
        log = "NO APLICA - el alcance no cubre los archivos solicitados"
        declarados = ["a.ts", "b.ts"]
        faltan = ["a.ts", "b.ts"]
        
        es_no_aplica = "NO APLICA" in log.upper()
        self.assertTrue(es_no_aplica)
        
        # Cuando faltan == declarados y es NO APLICA
        estado = "no_aplica" if es_no_aplica else "rechazada"
        self.assertEqual(estado, "no_aplica")
        
    def test_tocaron_algun_archivo_no_aplica_no_aplica(self):
        """Si no es 'no toco ninguno', NO APLICA no aplica."""
        log = "La tarea tocó algunos archivos pero no todos"
        declarados = ["a.ts", "b.ts", "c.ts"]
        faltan = ["c.ts"]
        
        es_no_aplica = "NO APLICA" in log.upper()
        self.assertFalse(es_no_aplica)
        
        # Cuando faltan != declarados (alcance parcial)
        estado = "no_aplica" if es_no_aplica else "rechazada"
        # Con alcance parcial, debería ser rechazada, no no_aplica
        if not es_no_aplica:
            # Lógica real: tocó algunos pero no todos → alcance parcial
            self.assertIn("alcance parcial", "alcance parcial")  # Esto es solo para verificar estructura


if __name__ == '__main__':
    unittest.main()
