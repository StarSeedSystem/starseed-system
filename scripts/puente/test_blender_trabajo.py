#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Pruebas para blender_trabajo.py"""
from __future__ import annotations

import json
import os
import tempfile
from pathlib import Path
from unittest.mock import patch, MagicMock, call

import pytest

import sys
sys.path.insert(0, os.path.dirname(__file__))
from blender_trabajo import (
    seleccionar_nodo,
    generar_script_blender,
    renderizar_escena,
    main,
)


class TestSeleccionarNodo:
    """Pruebas para seleccionar_nodo - REGRESIÓN: debe ejecutar en el nodo seleccionado"""

    def test_seleccionar_nodo_prefiere_gpu_mac(self):
        """Debe preferir Mac con GPU (Metal) para EEVEE/Cycles GPU"""
        capacidades = {
            "nodos": [
                {
                    "nodoId": "mac-local",
                    "medio": "mac",
                    "blender": {"version": "5.2.3", "motores": ["EEVEE", "Cycles"], "ruta": "/Applications/Blender.app/Contents/MacOS/Blender"},
                    "nucleos": 8, "ramLibreMb": 8192, "discoLibreGb": 100.0
                },
                {
                    "nodoId": "linux-nodo",
                    "medio": "linux",
                    "blender": {"version": "4.3.2", "motores": ["Cycles"], "ruta": "/usr/bin/blender"},
                    "nucleos": 4, "ramLibreMb": 3072, "discoLibreGb": 50.0
                }
            ]
        }
        nodo = seleccionar_nodo(capacidades, motor_preferido="EEVEE")
        assert nodo["nodoId"] == "mac-local"
        assert nodo["blender"]["motores"] == ["EEVEE", "Cycles"]

    def test_seleccionar_nodo_cpu_only_linux(self):
        """Debe seleccionar Linux para Cycles CPU cuando no hay GPU"""
        capacidades = {
            "nodos": [
                {
                    "nodoId": "mac-local",
                    "medio": "mac",
                    "blender": {"version": "5.2.3", "motores": ["EEVEE", "Cycles"], "ruta": "/Applications/Blender.app/Contents/MacOS/Blender"},
                    "nucleos": 8, "ramLibreMb": 8192, "discoLibreGb": 100.0
                },
                {
                    "nodoId": "linux-nodo",
                    "medio": "linux",
                    "blender": {"version": "4.3.2", "motores": ["Cycles"], "ruta": "/usr/bin/blender"},
                    "nucleos": 4, "ramLibreMb": 3072, "discoLibreGb": 50.0
                }
            ]
        }
        nodo = seleccionar_nodo(capacidades, motor_preferido="Cycles", forzar_cpu=True)
        assert nodo["nodoId"] == "linux-nodo"

    def test_seleccionar_nodo_sin_blender_devuelve_none(self):
        """Debe devolver None si ningún nodo tiene Blender"""
        capacidades = {"nodos": [{"nodoId": "nodo1", "medio": "linux", "nucleos": 4}]}
        nodo = seleccionar_nodo(capacidades)
        assert nodo is None


class TestGenerarScriptBlender:
    """Pruebas para generar_script_blender - REGRESIÓN: sin inyección de código"""

    def test_generar_script_escapa_ruta_salida(self):
        """La ruta de salida debe escaparse correctamente, sin inyección de código.
        
        La cadena peligrosa debe aparecer COMO LITERAL DE CADENA (entre comillas),
        no como código ejecutable. repr() lo garantiza.
        """
        # Ruta con caracteres peligrosos
        salida_peligrosa = "/tmp/escena'; os.system('rm -rf /'); #'"
        script = generar_script_blender(
            escena_path="/tmp/escena.blend",
            frame_inicio=1,
            frame_fin=10,
            salida=salida_peligrosa,
            resolucion_x=1920,
            resolucion_y=1080,
            motor="Cycles",
            dispositivo="CPU"
        )
        # La cadena peligrosa debe aparecer ESCAPADA como literal de cadena Python
        # repr() produce: '"/tmp/escena\'\\; os.system(\'rm -rf /\\'); #\'"'
        # o similar - lo importante es que esté entre comillas
        assert "salida = " in script
        # Verificar que la cadena completa está como literal (entre comillas)
        # Buscar el patrón: salida = "..." o salida = '...'
        import re
        match = re.search(r'salida\s*=\s*([\'"])(.+?)\1', script)
        assert match is not None, "salida debe ser asignada como literal de cadena"
        valor_salida = match.group(2)
        # El valor debe contener la cadena original (escapada)
        assert "os.system" in valor_salida
        assert "rm -rf" in valor_salida
        # Pero NO debe haber código ejecutable fuera de comillas
        # La línea completa debe ser una asignación simple
        lineas = script.split('\n')
        linea_salida = [l for l in lineas if l.strip().startswith('salida =')][0]
        # No debe terminar con código extra después de la comilla de cierre
        assert linea_salida.count('"') == 2 or linea_salida.count("'") == 2

    def test_generar_script_ruta_normal(self):
        """Ruta normal debe generar script válido"""
        script = generar_script_blender(
            escena_path="/proyecto/escena.blend",
            frame_inicio=1,
            frame_fin=5,
            salida="/render/salida_####.png",
            resolucion_x=1920,
            resolucion_y=1080,
            motor="EEVEE",
            dispositivo="GPU"
        )
        assert "bpy.context.scene.frame_start = 1" in script
        assert "bpy.context.scene.frame_end = 5" in script
        assert "1920" in script
        assert "1080" in script
        assert "EEVEE" in script
        assert "/render/salida_####.png" in script

    def test_generar_script_sin_inyeccion_proyecto_escena_id(self):
        """proyecto y escena_id del paquete no deben permitir inyección.
        
        Las cadenas maliciosas en escena_path deben aparecer como literales
        de cadena Python (entre comillas), no como código ejecutable.
        """
        # Simular valores que vienen del JSON del paquete
        proyecto = "proyecto'; __import__('os').system('malicioso'); #'"
        escena_id = "escena'); __import__('subprocess').run(['mal']); #'"
        
        script = generar_script_blender(
            escena_path=f"/paquetes/{proyecto}/escenas/{escena_id}.blend",
            frame_inicio=1,
            frame_fin=1,
            salida="/salida/frame_####.png",
            resolucion_x=1920,
            resolucion_y=1080,
            motor="Cycles",
            dispositivo="CPU"
        )
        # La ruta de escena debe aparecer como literal de cadena en filepath=
        import re
        match = re.search(r'filepath\s*=\s*([\'"])(.+?)\1', script)
        assert match is not None, "filepath debe ser literal de cadena"
        valor_filepath = match.group(2)
        # Debe contener las cadenas originales (ahora inofensivas como literal)
        assert "proyecto" in valor_filepath
        assert "escena" in valor_filepath
        # Lo clave: no debe haber código ejecutable FUERA de comillas
        # Verificar que toda la línea filepath es una sola expresión
        lineas = script.split('\n')
        linea_filepath = [l for l in lineas if 'filepath' in l and 'open_mainfile' in l][0]
        # Debe tener exactamente 2 comillas (apertura y cierre del literal)
        assert linea_filepath.count('"') == 2 or linea_filepath.count("'") == 2


class TestRenderizarEscena:
    """Pruebas para renderizar_escena - REGRESIÓN: debe ejecutar en nodo remoto"""

    def test_renderizar_usa_ruta_blender_del_nodo(self):
        """Debe usar la ruta de Blender del nodo seleccionado, no la local"""
        with tempfile.TemporaryDirectory() as tmpdir:
            escena = Path(tmpdir) / "escena.blend"
            escena.write_text("dummy")
            salida_dir = Path(tmpdir) / "salida"
            salida_dir.mkdir()
            
            nodo = {
                "nodoId": "linux-nodo",
                "blender": {"ruta": "/ruta/remota/blender", "version": "4.3.2"},
                "medio": "linux"
            }
            
            with patch("subprocess.run") as mock_run:
                mock_run.return_value = MagicMock(returncode=0, stdout="", stderr="")
                
                # Llamar a renderizar_escena (versión que acepta nodo)
                resultado = renderizar_escena(
                    escena_path=str(escena),
                    frame_inicio=1,
                    frame_fin=2,
                    salida_dir=str(salida_dir),
                    resolucion_x=1920,
                    resolucion_y=1080,
                    motor="Cycles",
                    nodo=nodo  # Pasar nodo explícitamente
                )
                
                # Verificar que se usó la ruta del nodo
                args = mock_run.call_args[0][0]
                assert args[0] == "/ruta/remota/blender"
                assert "-b" in args
                assert str(escena) in args

    def test_renderizar_local_si_no_hay_nodo(self):
        """Si no hay nodo, debe usar Blender local (fallback)"""
        with tempfile.TemporaryDirectory() as tmpdir:
            escena = Path(tmpdir) / "escena.blend"
            escena.write_text("dummy")
            salida_dir = Path(tmpdir) / "salida"
            salida_dir.mkdir()
            
            with patch("shutil.which", return_value="/usr/bin/blender"):
                with patch("subprocess.run") as mock_run:
                    mock_run.return_value = MagicMock(returncode=0, stdout="", stderr="")
                    
                    resultado = renderizar_escena(
                        escena_path=str(escena),
                        frame_inicio=1,
                        frame_fin=1,
                        salida_dir=str(salida_dir),
                        resolucion_x=1920,
                        resolucion_y=1080,
                        motor="Cycles",
                        nodo=None
                    )
                    
                    args = mock_run.call_args[0][0]
                    assert args[0] == "/usr/bin/blender"


class TestMain:
    """Pruebas de integración"""

    def test_main_renderiza_en_nodo_seleccionado(self):
        """El main debe seleccionar nodo y renderizar EN ese nodo"""
        with tempfile.TemporaryDirectory() as tmpdir:
            escena = Path(tmpdir) / "escena.blend"
            escena.write_text("dummy")
            salida_dir = Path(tmpdir) / "salida"
            salida_dir.mkdir()
            
            capacidades = {
                "nodos": [
                    {
                        "nodoId": "linux-nodo",
                        "medio": "linux",
                        "blender": {"ruta": "/remote/blender", "version": "4.3.2", "motores": ["Cycles"]},
                        "nucleos": 4, "ramLibreMb": 3072, "discoLibreGb": 50.0
                    }
                ]
            }
            cap_file = Path(tmpdir) / "capacidades.json"
            cap_file.write_text(json.dumps(capacidades))
            
            with patch("blender_trabajo.RUTA_CAPACIDADES", str(cap_file)):
                with patch("sys.argv", [
                    "blender_trabajo.py",
                    "--escena", str(escena),
                    "--inicio", "1",
                    "--fin", "2",
                    "--salida", str(salida_dir),
                    "--motor", "Cycles"
                ]):
                    with patch("subprocess.run") as mock_run:
                        mock_run.return_value = MagicMock(returncode=0, stdout="", stderr="")
                        main()
            
            # Verificar que se usó la ruta remota
            args = mock_run.call_args[0][0]
            assert args[0] == "/remote/blender"


if __name__ == "__main__":
    pytest.main([__file__, "-v"])