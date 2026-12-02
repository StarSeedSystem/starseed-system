#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Reparación de la objeción A018C6A91: desbloqueo de publicación."""

import os
import sys
import unittest
import time

DIR = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, DIR)

import revisor_bloqueadas_logica as L
import escalada_motores as EM

AHORA = time.mktime(time.strptime("2026-11-22 12:00:00", "%Y-%m-%d %H:%M:%S"))
NOTA_MECANICA = "no toco NINGUNO de los 1 archivos que declaraba"

class TestReparacionA018C6A91(unittest.TestCase):
    """Pruebas para asegurar que A018C6A91 se cierra correctamente."""

    def setUp(self):
        self.tid = "A018C6A91"
        self.sha = "70f48b3c2"
        self.titulo = "URGENTE · Desbloquear la publicación (%s)" % self.sha
        self.tarea = {
            "id": self.tid,
            "titulo": self.titulo,
            "archivos": ["scripts/puente/revisor_bloqueadas_logica.py"],
            "prompt": "haz algo"
        }

    def test_cierre_inmediato_si_sha_en_asuntos(self):
        """Si el SHA ya está en los asuntos, debe cerrarse al primer rechazo mecánico."""
        progreso = {self.tid: {"estado": "rechazada", "nota": NOTA_MECANICA, "t": "2026-11-22 11:30:00"}}
        asuntos = ["Ola 22 · publicada " + self.sha]
        
        foto = {
            "tareas": {self.tid: self.tarea},
            "progreso": progreso,
            "asuntos": asuntos,
            "memoria": {"historial": []},
            "ahora": AHORA,
            "disponibilidad": {"modelos_libres": ["openrouter/free/gemma"]},
            "presupuesto": {}
        }
        
        resultado = L.decidir(foto)
        acciones = [a for a in resultado["acciones"] if a["tid"] == self.tid]
        
        self.assertEqual(len(acciones), 1)
        self.assertEqual(acciones[0]["accion"], "ya_hecha")
        self.assertIn(self.sha, acciones[0]["motivo"])

    def test_sin_reescritura_automatica_si_sha_no_en_asuntos(self):
        """Si el SHA NO está en los asuntos, NO se reescribe automáticamente."""
        progreso = {self.tid: {"estado": "rechazada", "nota": NOTA_MECANICA, "t": "2026-11-22 11:30:00"}}
        asuntos = ["Ola 22 · commit irrelevante"]
        
        foto = {
            "tareas": {self.tid: self.tarea},
            "progreso": progreso,
            "asuntos": asuntos,
            "memoria": {"historial": []},
            "ahora": AHORA,
            "disponibilidad": {"modelos_libres": ["openrouter/free/gemma"]},
            "presupuesto": {}
        }
        
        resultado = L.decidir(foto)
        acciones = [a for a in resultado["acciones"] if a["tid"] == self.tid]
        
        self.assertEqual(len(acciones), 0, "No debería haber acciones automáticas para una publicación no encontrada en main")

    def test_reconocimiento_sha_con_parentesis_pegado(self):
        """Asegura que reconoce el SHA incluso si el título tiene formato variado."""
        titulos_validos = [
            "Desbloquear la publicación 70f48b3c2",
            "Desbloquear la publicación (70f48b3c2)",
            "URGENTE · Desbloquear la publicación(70f48b3c2)",
            "Desbloquear la publicación  (  70f48b3c2  )"
        ]
        asuntos = ["Ola 22 · 70f48b3c2"]
        
        for titulo in titulos_validos:
            tarea = {"id": self.tid, "titulo": titulo, "archivos": []}
            self.assertTrue(EM.es_tarea_publicacion(tarea, asuntos), f"Falló con título: {titulo}")

if __name__ == "__main__":
    unittest.main()
