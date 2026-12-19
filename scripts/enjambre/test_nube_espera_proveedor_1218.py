#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Test para NUB1218B: en la nube, si en 5 min ningún escritor tiene cupo,
la tarea se devuelve a la cola con el motivo exacto."""

import importlib.util
import os
import sys
import tempfile
import time
import json
import unittest
from unittest.mock import patch, MagicMock

RUTA = os.path.join(os.path.dirname(os.path.abspath(__file__)), "starseed-enjambre.py")
ESPEC = importlib.util.spec_from_file_location("enjambre", RUTA)
enjambre = importlib.util.module_from_spec(ESPEC)
sys.modules["enjambre"] = enjambre
ESPEC.loader.exec_module(enjambre)


def create_mocks():
    """Crea todos los mocks necesarios y retorna una lista de patches y el mock de time."""
    mock_mensajes = MagicMock()
    mock_mensajes.pendientes.return_value = []
    mock_mensajes.leer.return_value = []
    
    mock_fin = MagicMock()
    mock_fin.is_set.return_value = False
    def fin_wait(s):
        tiempo_actual[0] += s
    mock_fin.wait.side_effect = fin_wait
    
    tiempo_actual = [0.0]
    def time_side_effect():
        return tiempo_actual[0]
    def sleep_side_effect(s):
        tiempo_actual[0] += s
    
    patches = [
        patch.object(enjambre, "modelos_para", return_value=[
            "nvidia/nemotron-3-ultra-550b-a55b",
            "xkiro/qwen/qwen3-coder-plus:free",
            "openrouter/nvidia/nemotron-3-super-120b-a12b:free",
        ]),
        patch.object(enjambre, "proveedor_vivo", return_value=False),
        patch.object(enjambre, "apto_para_tarea", return_value=True),
        patch.object(enjambre, "puede_retomar", return_value=True),
        patch.object(enjambre, "escritor_listo", return_value=(False, "sin cupo")),
        patch.object(enjambre, "worktree", return_value="/tmp/test_wt"),
        patch.object(enjambre, "heredar_rama"),
        patch.object(enjambre, "poner_al_dia"),
        patch.object(enjambre, "sh", return_value=(0, "")),
        patch.object(enjambre, "_mensajes", mock_mensajes),
        patch.object(enjambre, "PROG", {}),
        patch.object(enjambre, "LATIDOS", {}),
        patch.object(enjambre, "FIN", mock_fin),
        patch.object(enjambre, "latir"),
        patch.object(enjambre, "evento"),
        # NO patch set_estado - necesitamos que la función real actualice PROG
        patch.object(enjambre, "guardar_prog", lambda p: None),  # evitar escritura a disco
        patch.object(enjambre, "commit_salvavidas", return_value=None),
        patch.object(enjambre, "nota_salvavidas"),
        patch.object(enjambre, "limpiar_worktree"),
        # Parchear time.time GLOBALMENTE para que el código use nuestro tiempo simulado
        patch("time.time", side_effect=time_side_effect),
        patch("time.sleep", side_effect=sleep_side_effect),
    ]
    return patches, tiempo_actual


def run_test_with_patches(patches, tarea, tid):
    """Ejecuta la tarea con los patches dados."""
    for p in patches:
        p.start()
    try:
        enjambre.ejecutar(tarea, intento=1)
        # Capturar estado ANTES de parar los patches (que restauran PROG original)
        estado = enjambre.PROG.get(tid, {}).get("estado")
        nota = enjambre.PROG.get(tid, {}).get("nota", "")
    finally:
        for p in patches:
            p.stop()
    return estado, nota


class NubeEsperaProveedorTest(unittest.TestCase):
    """Tests para NUB1218B: timeout de 5 min en nube esperando proveedores."""
    
    def setUp(self):
        self.dir = tempfile.mkdtemp(prefix="enj-test-1218-")
        self.antes_env = dict(os.environ)
        self.antes_modulos = (enjambre.OLAS, enjambre.MEDIOS_JSON, enjambre.PROG_JSON, list(sys.argv))
        enjambre.OLAS = self.dir
        enjambre.MEDIOS_JSON = os.path.join(self.dir, "medios.json")
        enjambre.PROG_JSON = os.path.join(self.dir, "progreso.json")
        sys.argv = ["starseed-enjambre.py", os.path.join(self.dir, "cola-test.json")]
        
        # Inicializar medios.json y progreso.json vacíos
        with open(enjambre.MEDIOS_JSON, "w") as f:
            json.dump({"version": 1, "medios": {}, "arriendos": {}, "historial": {}}, f)
        with open(enjambre.PROG_JSON, "w") as f:
            json.dump({}, f)
    
    def tearDown(self):
        enjambre.OLAS, enjambre.MEDIOS_JSON, enjambre.PROG_JSON, sys.argv[:] = self.antes_modulos
        os.environ.clear()
        os.environ.update(self.antes_env)
    
    def test_nube_espera_proveedor_timeout_5_min(self):
        """En la nube, tras 5 min sin proveedores disponibles, la tarea vuelve a la cola con motivo."""
        os.environ["STARSEED_DONDE"] = "nube"
        enjambre.declarar_donde()
        self.assertEqual(enjambre.os.environ.get("STARSEED_DONDE"), "nube")
        
        tid = "TEST1218A"
        tarea = {
            "id": tid,
            "titulo": "Test nube espera proveedor",
            "archivos": ["src/lib/test.ts"],
            "prompt": "Escribe un archivo de prueba",
            "ola": "1218",
        }
        
        patches, _ = create_mocks()
        estado, nota = run_test_with_patches(patches, tarea, tid)
        
        self.assertEqual(estado, "fallo", f"Estado esperado 'fallo', got '{estado}'")
        self.assertIn("proveedor", nota.lower(), f"Nota debe mencionar proveedores: {nota}")
        self.assertTrue(
            "5 min" in nota or "300" in nota or "nube" in nota.lower(),
            f"Nota debe mencionar timeout de 5 min en nube: {nota}"
        )
    
    def test_mac_no_cambia_comportamiento(self):
        """En la Mac, el comportamiento original se mantiene (espera hasta 45 min)."""
        os.environ["STARSEED_DONDE"] = "mac"
        enjambre.declarar_donde()
        self.assertEqual(enjambre.os.environ.get("STARSEED_DONDE"), "mac")
        self.assertEqual(enjambre.ESPERA_PROVEEDOR_S, 2700)
    
    def test_registro_motivo_exacto_proveedores(self):
        """El motivo registrado debe listar qué proveedores y por qué no están disponibles."""
        os.environ["STARSEED_DONDE"] = "nube"
        enjambre.declarar_donde()
        
        tid = "TEST1218B"
        tarea = {
            "id": tid,
            "titulo": "Test motivo exacto",
            "archivos": ["src/lib/test.ts"],
            "prompt": "Test",
            "ola": "1218",
        }
        
        patches, _ = create_mocks()
        estado, nota = run_test_with_patches(patches, tarea, tid)
        
        self.assertTrue(
            "nim" in nota.lower() or "nvidia" in nota.lower(),
            f"Debe mencionar proveedor nvidia/nim: {nota}"
        )
        self.assertIn("xkiro", nota.lower(), f"Debe mencionar proveedor xkiro: {nota}")
        self.assertIn("openrouter", nota.lower(), f"Debe mencionar proveedor openrouter: {nota}")


if __name__ == "__main__":
    unittest.main()
