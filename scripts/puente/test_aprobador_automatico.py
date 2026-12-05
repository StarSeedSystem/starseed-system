#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Tests para aprobador_automatico.py."""
import unittest
from unittest.mock import patch, MagicMock
import os
import tempfile
import json
import shutil
import aprobador_automatico as mod

class TestAprobadorAutomatico(unittest.TestCase):
    def setUp(self):
        self.test_dir = tempfile.mkdtemp()
        os.makedirs(os.path.join(self.test_dir, "starseed_memory_root", "olas"), exist_ok=True)
        os.makedirs(os.path.join(self.test_dir, "starseed_memory_root", "mando"), exist_ok=True)
        mod._configurar(self.test_dir)

    def tearDown(self):
        shutil.rmtree(self.test_dir)

    def test_flujo_rechazo_viva_pasa_a_revisar(self):
        """First rejection of live task passes to revisar with Antigravity follow-up."""
        tid = "TEST1234"
        c = {
            "_tarea": {"titulo": "Tarea Test"},
            "_rama": {"rama": "ola/TEST1234", "sha": "abcdef123456"}
        }
        d = {"tid": tid, "estado": "esperando_aprobacion", "accion": "rechazar", "motivo": "objeción alto impacto"}
        
        estado_ruta = os.path.join(self.test_dir, "starseed_memory_root", "mando", "aprobador-automatico.json")
        with open(estado_ruta, "w") as f:
            json.dump({"rechazos_temporal": {}}, f)

        with patch("aprobador_automatico._orden", return_value=True), \
             patch("aprobador_automatico._corregir") as mock_corregir, \
             patch("aprobador_automatico._encolar_seguimiento") as mock_encolar:
            
            frases = mod.aplicar([dict(d, contexto=c)])
            
            # Verificar que pasa a revisar (no a rechazada)
            mock_corregir.assert_called()
            args, kwargs = mock_corregir.call_args
            self.assertEqual(args[0], tid)
            self.assertEqual(args[1]["estado"], "revisar")
            self.assertIn("pasa a revisión", args[1]["nota"])
            
            # Verificar que encola seguimiento
            mock_encolar.assert_called()
            
            # Verificar frase
            self.assertTrue(any("paso a revisión" in f for f in frases))

    def test_flujo_rechazo_no_viva_pasa_a_revisar_primera_vez(self):
        """First rejection of pending task also passes to revisar (no ir a rechazada automáticamente)."""
        tid = "TEST5678"
        c = {
            "_tarea": {"titulo": "Tarea Test 2"},
            "_rama": {"rama": "ola/TEST5678", "sha": "1234567890ab"}
        }
        d = {"tid": tid, "estado": "pendiente_aprobacion", "accion": "rechazar", "motivo": "objeción sin resolver"}
        
        estado_ruta = os.path.join(self.test_dir, "starseed_memory_root", "mando", "aprobador-automatico.json")
        with open(estado_ruta, "w") as f:
            json.dump({"rechazos_temporal": {}}, f)

        with patch("aprobador_automatico._orden", return_value=True), \
             patch("aprobador_automatico._corregir") as mock_corregir, \
             patch("aprobador_automatico._encolar_seguimiento") as mock_encolar:
            
            frases = mod.aplicar([dict(d, contexto=c)])
            
            # En la primera vez, debería pasar a revisar, no a rechazada
            mock_corregir.assert_called()
            args, kwargs = mock_corregir.call_args
            self.assertEqual(args[0], tid)
            self.assertEqual(args[1]["estado"], "revisar")
            self.assertIn("antigravity", args[1]["por"])
            
            # Verificar que encola seguimiento
            mock_encolar.assert_called()
            
            # Verificar frase
            self.assertTrue(any("rechazo" in f and "revisión" in f for f in frases))

    def test_flujo_dos_rechazos_sin_viva_terminara_en_rechazada(self):
        """After 2 rejections without being alive, task becomes rechazada definitivamente."""
        tid = "TEST9999"
        c = {
            "_tarea": {"titulo": "Tarea Test 3"},
            "_rama": {"rama": "ola/TEST9999", "sha": "abcdef123456"}
        }
        
        # Simular 2 intentos previos
        estado_ruta = os.path.join(self.test_dir, "starseed_memory_root", "mando", "aprobador-automatico.json")
        with open(estado_ruta, "w") as f:
            json.dump({"rechazos_temporal": {tid: {"intentos": 1, "nota_original": "motivo 1"}}}, f)

        d = {"tid": tid, "estado": "pendiente_aprobacion", "accion": "rechazar", "motivo": "segunda objeción"}
        
        with patch("aprobador_automatico._orden", return_value=True), \
             patch("aprobador_automatico._corregir") as mock_corregir, \
             patch("aprobador_automatico._encolar_seguimiento") as mock_encolar:
            
            frases = mod.aplicar([dict(d, contexto=c)])
            
            # Segunda vez debería ir a rechazada definitivamente
            mock_corregir.assert_called()
            args, kwargs = mock_corregir.call_args
            self.assertEqual(args[0], tid)
            self.assertEqual(args[1]["estado"], "rechazada")
            self.assertIn("dos revisiones fallidas", args[1]["nota"])
            
            # Ya no debería encolar seguimiento en el estado rechazada
            # (aunque el mock puede haber sido llamado, el estado final es rechazada)

if __name__ == "__main__":
    unittest.main()
