# -*- coding: utf-8 -*-
"""Pruebas del aprobador automático (APR1201R): el flujo de rechazos, revisión por Antigravity
y notas en lenguaje llano, sin tocar red, GitHub, Telegram, Drive, A1 ni credenciales reales.
"""
from __future__ import annotations

import json
import os
import shutil
import tempfile
import unittest
import sys
from unittest.mock import patch

DIRECTORIO = os.path.dirname(os.path.abspath(__file__))
if DIRECTORIO not in sys.path:
    sys.path.insert(0, DIRECTORIO)

import aprobador_automatico as AA
import aprobador_logica as AL


def _mock_contextos_bloqueante(tid, impacto_alto=True, intento=3, viva=False):
    """Crea un contexto mockeado para una tarea con revisor bloqueante.
    - intento: número de intento en la cadena (1-3). Para rechazar directamente, usar >= 3 o impacto alto.
    - viva: True = esperando_aprobacion, False = pendiente_aprobacion
    """
    estado = "esperando_aprobacion" if viva else "pendiente_aprobacion"
    return [{
        "tid": tid,
        "estado": estado,
        "minutos": 15 if viva else 60,
        "revisor": "bloqueante",
        "faltan": [],
        "puertas_ok": True,
        "archivos": ["src/app/page.tsx"],
        "lineas": 50,
        "riesgo": "high" if impacto_alto else "low",
        "reserva": "",
        "sucesora": None,
        "hermana_en_curso": None,
        "objecion": "revisión bloqueante confirmada",
        "_rama": {
            "rama": "ola/" + tid,
            "existe": True,
            "sha": "abcdef123456",
            "archivos": ["src/app/page.tsx"],
            "lineas": 50,
        },
        "_tarea": {"titulo": "Tarea de prueba"},
    }]


class TestAprobadorAutomaticoRechazos(unittest.TestCase):
    def setUp(self):
        self.temp_dir = tempfile.mkdtemp(prefix="test-aprobador-")
        self.olas_dir = os.path.join(self.temp_dir, "starseed_memory_root", "olas")
        self.mando_dir = os.path.join(self.temp_dir, "starseed_memory_root", "mando")
        os.makedirs(self.olas_dir, exist_ok=True)
        os.makedirs(self.mando_dir, exist_ok=True)
        
        AA._configurar(self.temp_dir)
        
        self._orig_git = AA._git
        AA._git = lambda args, timeout=60: (0, "main\n")
        
        self._orig_puertas_ok = AA.puertas_ok
        AA.puertas_ok = lambda tid: True
        
        self._orig_cola = AA._cola_de
        AA._cola_de = lambda tid: "testcola"
        
        # Mock intento_de_cadena to return 3 for all tasks
        self._orig_intento = AL.intento_de_cadena
        AL.intento_de_cadena = lambda tid: 3

    def tearDown(self):
        AA._git = self._orig_git
        AA.puertas_ok = self._orig_puertas_ok
        AA._cola_de = self._orig_cola
        AL.intento_de_cadena = self._orig_intento
        shutil.rmtree(self.temp_dir, ignore_errors=True)

    def test_primer_rechazo_pasa_a_revisar_y_encola_antigravity(self):
        """Cuando hay un rechazo automático por impacto alto con revisor bloqueante,
        la tarea pasa a 'revisar' y se encola seguimiento para Antigravity."""
        tid = "NOM1125D-d4"
        
        estado_path = AA.ESTADO
        AA._escribir_json(estado_path, {"rechazos_temporal": {}})
        
        progreso = {
            tid: {
                "estado": "esperando_aprobacion",
                "t": "2026-12-01 05:00:00",
                "revisor": "bloqueante",
                "impacto": {"riesgo": "high"},
            }
        }
        with open(os.path.join(self.olas_dir, "progreso.json"), "w", encoding="utf-8") as f:
            json.dump(progreso, f)

        orig_contextos = AA.contextos
        orig_datos = AA.datos_de_rama
        
        orig_decidir = AL.decidir
        
        def mock_decidir(c):
            if c.get("tid") == tid and c.get("revisor") == "bloqueante":
                if c.get("impacto") == "alto":
                    return {"accion": "rechazar", "motivo": "intento 3 con la objeción sin resolver e impacto alto: no se integra; objeción: revisión bloqueante confirmada"}
            return orig_decidir(c)
        
        AL.decidir = mock_decidir
        
        AA.contextos = lambda ahora=None, progreso=None, tareas=None: _mock_contextos_bloqueante(tid, impacto_alto=True, intento=3, viva=True)
        AA.datos_de_rama = lambda tid, e: {
            "rama": "ola/" + tid,
            "existe": True,
            "sha": "abcdef123456",
            "archivos": ["src/app/page.tsx"],
            "lineas": 50,
            "secretos": 0,
            "deps": {},
            "licencias": {},
        }

        try:
            frases, decs = AA.pasada(aplicar_cambios=True, con_jev=False, raiz=self.temp_dir)
        finally:
            AL.decidir = orig_decidir
            AA.contextos = orig_contextos
            AA.datos_de_rama = orig_datos

        correcciones = AA._leer_json(os.path.join(self.olas_dir, "progreso-correcciones.json"), {})
        self.assertIn(tid, correcciones, f"correcciones = {correcciones}")
        self.assertEqual(correcciones[tid].get("estado"), "revisar")
        self.assertEqual(correcciones[tid].get("por"), "antigravity")
        
        nota = correcciones[tid].get("nota", "")
        self.assertIn("pasa a revisión", nota.lower())
        self.assertIn("antigravity", nota.lower())
        
        seguimientos = AA._leer_json(os.path.join(self.olas_dir, "cola-seguimientos.json"), [])
        self.assertEqual(len(seguimientos), 1)
        self.assertEqual(seguimientos[0].get("id"), tid + "-revisar-ag")
        self.assertEqual(seguimientos[0].get("director"), "antigravity")

    def test_segundo_rechazo_confirma_rechazo_definitivo(self):
        """Tras dos intentos fallidos de rechazo, la tarea pasa a 'rechazada' definitivamente."""
        tid = "NOM1125D-d4"
        
        estado_path = AA.ESTADO
        AA._escribir_json(estado_path, {
            "rechazos_temporal": {
                tid: {
                    "intentos": 1,
                    "nota_original": "objeción previa"
                }
            }
        })

        progreso = {
            tid: {
                "estado": "pendiente_aprobacion",
                "t": "2026-12-01 12:00:00",
                "revisor": "bloqueante",
            }
        }
        with open(os.path.join(self.olas_dir, "progreso.json"), "w", encoding="utf-8") as f:
            json.dump(progreso, f)

        orig_contextos = AA.contextos
        orig_datos = AA.datos_de_rama
        
        orig_decidir = AL.decidir
        
        def mock_decidir(c):
            if c.get("tid") == tid and c.get("revisor") == "bloqueante":
                return {"accion": "rechazar", "motivo": "intento 2 con la objeción sin resolver e impacto bajo: no se integra; objeción: revisión bloqueante confirmada"}
            return orig_decidir(c)
        
        AL.decidir = mock_decidir
        
        AA.contextos = lambda ahora=None, progreso=None, tareas=None: _mock_contextos_bloqueante(tid, impacto_alto=True)
        AA.datos_de_rama = lambda tid, e: {
            "rama": "ola/" + tid,
            "existe": True,
            "sha": "abcdef123456",
            "archivos": ["src/app/page.tsx"],
            "lineas": 50,
            "secretos": 0,
            "deps": {},
            "licencias": {},
        }

        try:
            frases, decs = AA.pasada(aplicar_cambios=True, con_jev=False, raiz=self.temp_dir)
        finally:
            AL.decidir = orig_decidir
            AA.contextos = orig_contextos
            AA.datos_de_rama = orig_datos

        correcciones = AA._leer_json(os.path.join(self.olas_dir, "progreso-correcciones.json"), {})
        self.assertIn(tid, correcciones, f"correcciones = {correcciones}")
        self.assertEqual(correcciones[tid].get("estado"), "rechazada")
        nota = correcciones[tid].get("nota", "")
        self.assertIn("rechazada definitivamente", nota.lower())
        self.assertIn("dos revisiones fallidas", nota.lower())


if __name__ == "__main__":
    unittest.main()