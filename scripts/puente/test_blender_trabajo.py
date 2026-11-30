#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Tests para blender_trabajo.py con mocks de subprocess y SSH."""
from __future__ import annotations

import json
import os
import sys
import tempfile
from pathlib import Path
from typing import Any, Dict, List, Optional
from unittest.mock import MagicMock, patch

import pytest


class MockCompletedProcess:
    def __init__(self, returncode: int, stdout: str = "", stderr: str = ""):
        self.returncode = returncode
        self.stdout = stdout
        self.stderr = stderr


def _cargar_modulo():
    import importlib.util
    ruta = Path(__file__).parent / "blender_trabajo.py"
    spec = importlib.util.spec_from_file_location("blender_trabajo", ruta)
    assert spec and spec.loader
    modulo = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(modulo)
    return modulo


class TestBlenderTrabajo:
    """Tests para renderizado headless de Blender en la malla."""

    def setup_method(self):
        self.M = _cargar_modulo()

    def test_construye_script_blender_seguro_sin_inyeccion(self, tmp_path, monkeypatch):
        """REPARACIÓN: El script de Blender usa variables de entorno, NO interpola valores de usuario directamente en código ejecutable."""
        paquete = {
            "proyecto": "test-proyecto",
            "escena_id": "escena-1",
            "escena": {
                "archivo_blend": "escena.blend",
                "frames": {"inicio": 1, "fin": 10},
                "resolucion": [1920, 1080],
                "motor": "CYCLES",
                "dispositivo": "CPU",
            }
        }
        salida_base = tmp_path / "03 Bocetos Blender"
        script = self.M.construir_script_blender(paquete, str(salida_base))

        # Verificar que usa os.environ.get para parámetros dinámicos (seguro)
        assert 'os.environ.get("BLENDER_PROYECTO"' in script
        assert 'os.environ.get("BLENDER_ESCENA_ID"' in script
        assert 'os.environ.get("BLENDER_ARCHIVO"' in script
        assert 'os.environ.get("BLENDER_BASE_SALIDA"' in script

        # Verificar que NO hay eval/exec ni código interpolado directamente desde el paquete
        assert "eval(" not in script
        assert "exec(" not in script

        # La ruta de salida se construye dentro del script de forma segura
        assert "BLENDER_BASE_SALIDA" in script

    def test_construye_script_blender_parametros_validos(self, tmp_path, monkeypatch):
        """El script generado usa parámetros válidos para renderizar frames inicio/fin y animática."""
        paquete = {
            "proyecto": "test-proyecto",
            "escena_id": "escena-1",
            "escena": {
                "archivo_blend": "escena.blend",
                "frames": {"inicio": 1, "fin": 10},
                "resolucion": [1920, 1080],
                "motor": "CYCLES",
                "dispositivo": "CPU",
            }
        }
        salida_base = tmp_path / "03 Bocetos Blender"
        script = self.M.construir_script_blender(paquete, str(salida_base))

        # Verificar elementos clave del script (usa variables de entorno, luego scene.frame_start = frame_inicio)
        assert "scene.frame_start = frame_inicio" in script
        assert "scene.frame_end = frame_fin" in script
        assert "1920" in script and "1080" in script
        assert "CYCLES" in script or "EEVEE" in script
        assert "render" in script.lower()
        assert "animatica.mp4" in script

    def test_selecciona_nodo_por_capacidad_y_carga(self, tmp_path, monkeypatch):
        """Selecciona nodo basándose en capacidad (blender, RAM) y carga actual."""
        capacidades = {
            "nodos": [
                {
                    "nodoId": "mac-local",
                    "medio": "mac",
                    "ramLibreMb": 8000,
                    "nucleos": 8,
                    "cpu": 80.0,  # Mac ocupada
                    "blender": {"encontrado": True, "motor_gpu": "metal", "version": "5.2.3"},
                    "capas": [],
                },
                {
                    "nodoId": "maggabox",
                    "medio": "linux",
                    "ramLibreMb": 3000,
                    "nucleos": 4,
                    "cpu": 10.0,  # Maggabox libre
                    "blender": {"encontrado": True, "motor_gpu": "cpu", "version": "4.3.2"},
                    "capas": [],
                },
                {
                    "nodoId": "a1-oracle",
                    "medio": "nube",
                    "ramLibreMb": 16000,
                    "nucleos": 4,
                    "cpu": 5.0,
                    "blender": {"encontrado": False},
                    "capas": [],
                },
            ]
        }

        # Escena que necesita GPU (Mac preferida aunque ocupada)
        nodo = self.M.seleccionar_nodo(capacidades, requiere_gpu=True, ram_minima_mb=2000)
        assert nodo["nodoId"] == "mac-local"

        # Escena solo CPU, Maggabox tiene menos carga
        nodo = self.M.seleccionar_nodo(capacidades, requiere_gpu=False, ram_minima_mb=2500)
        assert nodo["nodoId"] == "maggabox"

        # Sin Blender en A1, no se selecciona aunque tenga RAM
        nodo = self.M.seleccionar_nodo(capacidades, requiere_gpu=False, ram_minima_mb=1000)
        assert nodo["nodoId"] in ("mac-local", "maggabox")

    def test_ejecuta_render_en_nodo_seleccionado_via_ssh(self, tmp_path, monkeypatch):
        """REPARACIÓN: El render se ejecuta EN el nodo seleccionado (via SSH), no en local."""
        paquete = {
            "proyecto": "test-proyecto",
            "escena_id": "escena-1",
            "escena": {
                "archivo_blend": "escena.blend",
                "frames": {"inicio": 1, "fin": 2},
                "resolucion": [1920, 1080],
                "motor": "CYCLES",
                "dispositivo": "CPU",
            }
        }
        capacidades = {
            "nodos": [
                {
                    "nodoId": "maggabox",
                    "medio": "linux",
                    "ramLibreMb": 3000,
                    "nucleos": 4,
                    "cpu": 10.0,
                    "blender": {"encontrado": True, "motor_gpu": "cpu", "version": "4.3.2", "ruta": "/usr/bin/blender"},
                    "capas": [],
                }
            ]
        }

        ssh_comandos: List[List[str]] = []

        def mock_ssh(argv, *args, **kwargs):
            ssh_comandos.append(argv)
            return MockCompletedProcess(0, stdout="Render completado")

        def mock_run(argv, *args, **kwargs):
            # No debería llamarse para el render principal
            return MockCompletedProcess(0, stdout="")

        resultado = self.M.ejecutar_render(
            paquete,
            capacidades,
            ssh_fn=mock_ssh,
            run_fn=mock_run,
            base_salida=str(tmp_path / "03 Bocetos Blender"),
        )

        # Verificar que se llamó a SSH (incluye scp + ssh)
        assert len(ssh_comandos) >= 2  # scp + ssh
        # El último comando debe ser el de blender via ssh
        cmd_blender = " ".join(ssh_comandos[-1])
        assert "blender" in cmd_blender.lower()
        assert "-b" in cmd_blender
        assert "-P" in cmd_blender
        assert resultado["nodo"] == "maggabox"
        assert "salida" in resultado

    def test_render_mac_usa_eevee_o_cycles_gpu(self, tmp_path, monkeypatch):
        """En Mac usa EEVEE o Cycles GPU (Metal)."""
        paquete = {
            "proyecto": "test-proyecto",
            "escena_id": "escena-1",
            "escena": {
                "archivo_blend": "escena.blend",
                "frames": {"inicio": 1, "fin": 1},
                "resolucion": [1920, 1080],
                "motor": "AUTO",
                "dispositivo": "GPU",
            }
        }
        capacidades = {
            "nodos": [
                {
                    "nodoId": "mac-local",
                    "medio": "mac",
                    "ramLibreMb": 8000,
                    "nucleos": 8,
                    "cpu": 10.0,
                    "blender": {"encontrado": True, "motor_gpu": "metal", "version": "5.2.3", "ruta": "/Applications/Blender.app/Contents/MacOS/Blender"},
                    "capas": [],
                }
            ]
        }

        def mock_ssh(argv, *args, **kwargs):
            return MockCompletedProcess(0, stdout="OK")

        script = self.M.construir_script_blender(paquete, str(tmp_path), nodo="mac-local")
        assert "EEVEE" in script or "CYCLES" in script
        assert "metal" in script.lower() or "gpu" in script.lower()

    def test_render_linux_usa_cycles_cpu(self, tmp_path, monkeypatch):
        """En Linux usa Cycles CPU."""
        paquete = {
            "proyecto": "test-proyecto",
            "escena_id": "escena-1",
            "escena": {
                "archivo_blend": "escena.blend",
                "frames": {"inicio": 1, "fin": 1},
                "resolucion": [1920, 1080],
                "motor": "AUTO",
                "dispositivo": "CPU",
            }
        }
        capacidades = {
            "nodos": [
                {
                    "nodoId": "maggabox",
                    "medio": "linux",
                    "ramLibreMb": 3000,
                    "nucleos": 4,
                    "cpu": 10.0,
                    "blender": {"encontrado": True, "motor_gpu": "cpu", "version": "4.3.2", "ruta": "/usr/bin/blender"},
                    "capas": [],
                }
            ]
        }

        script = self.M.construir_script_blender(paquete, str(tmp_path), nodo="maggabox")
        assert "CYCLES" in script
        assert "CPU" in script or "cpu" in script.lower()

    def test_resoluciones_prueba_en_maggabox_3gb_ram(self, tmp_path, monkeypatch):
        """En Maggabox (3 GB RAM) usa resoluciones de prueba reducidas (via variables de entorno)."""
        paquete = {
            "proyecto": "test-proyecto",
            "escena_id": "escena-1",
            "escena": {
                "archivo_blend": "escena.blend",
                "frames": {"inicio": 1, "fin": 1},
                "resolucion": [1920, 1080],
                "motor": "CYCLES",
                "dispositivo": "CPU",
            }
        }
        capacidades = {
            "nodos": [
                {
                    "nodoId": "maggabox",
                    "medio": "linux",
                    "ramLibreMb": 3000,
                    "nucleos": 4,
                    "cpu": 10.0,
                    "blender": {"encontrado": True, "motor_gpu": "cpu", "version": "4.3.2", "ruta": "/usr/bin/blender"},
                    "capas": [],
                }
            ]
        }

        # Verificar que _resolucion_para_nodo devuelve resolución reducida
        nodo = capacidades["nodos"][0]
        resolucion = self.M._resolucion_para_nodo(nodo, [1920, 1080], es_prueba=True)
        assert resolucion[0] < 1920  # Reducida
        assert resolucion[1] < 1080  # Reducida
        # 50% para 3GB RAM
        assert resolucion[0] == 960
        assert resolucion[1] == 540

    def test_guarda_resultados_en_03_bocetos_blender(self, tmp_path, monkeypatch):
        """Los renders se guardan en la carpeta '03 Bocetos Blender' del proyecto."""
        paquete = {
            "proyecto": "test-proyecto",
            "escena_id": "escena-1",
            "escena": {
                "archivo_blend": "escena.blend",
                "frames": {"inicio": 1, "fin": 2},
                "resolucion": [1920, 1080],
                "motor": "CYCLES",
                "dispositivo": "CPU",
            }
        }
        capacidades = {
            "nodos": [
                {
                    "nodoId": "maggabox",
                    "medio": "linux",
                    "ramLibreMb": 3000,
                    "nucleos": 4,
                    "cpu": 10.0,
                    "blender": {"encontrado": True, "motor_gpu": "cpu", "version": "4.3.2", "ruta": "/usr/bin/blender"},
                    "capas": [],
                }
            ]
        }

        def mock_ssh(argv, *args, **kwargs):
            return MockCompletedProcess(0, stdout="OK")

        base_salida = tmp_path / "03 Bocetos Blender"
        resultado = self.M.ejecutar_render(
            paquete,
            capacidades,
            ssh_fn=mock_ssh,
            run_fn=lambda *a, **k: MockCompletedProcess(0),
            base_salida=str(base_salida),
        )

        # Verificar estructura de salida (directorio base)
        assert "salida" in resultado
        assert "test-proyecto" in resultado["salida"]
        assert "escena-1" in resultado["salida"]
        assert "03 Bocetos Blender" in resultado["salida"]

    def test_ejemplo_escena_dispositivos_blender(self, tmp_path, monkeypatch):
        """Test basado en el ejemplo de claude/estudio/escena-dispositivos-blender.py."""
        # Este test verifica que el formato de paquete esperado funciona
        paquete = {
            "proyecto": "dispositivos",
            "escena_id": "escena_01",
            "escena": {
                "archivo_blend": "dispositivos.blend",
                "frames": {"inicio": 1, "fin": 24},
                "resolucion": [1920, 1080],
                "motor": "CYCLES",
                "dispositivo": "GPU",
                "camara": "Camera",
                "world_hdri": "polyhaven_hdri.exr",
            }
        }
        capacidades = {
            "nodos": [
                {
                    "nodoId": "mac-local",
                    "medio": "mac",
                    "ramLibreMb": 8000,
                    "nucleos": 8,
                    "cpu": 10.0,
                    "blender": {"encontrado": True, "motor_gpu": "metal", "version": "5.2.3", "ruta": "/Applications/Blender.app/Contents/MacOS/Blender"},
                    "capas": [],
                }
            ]
        }

        script = self.M.construir_script_blender(paquete, str(tmp_path), nodo="mac-local")
        assert "dispositivos.blend" in script
        assert "frame_start" in script
        assert "frame_end" in script


if __name__ == "__main__":
    pytest.main([__file__, "-v"])