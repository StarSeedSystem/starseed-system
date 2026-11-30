#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Pruebas para instalar_blender_nodo.py"""
from __future__ import annotations

import json
import os
import tempfile
from pathlib import Path
from unittest.mock import patch, MagicMock

import pytest

# Import the module under test
import sys
sys.path.insert(0, os.path.dirname(__file__))
from instalar_blender_nodo import (
    detectar_blender,
    comprobar_librerias,
    registrar_capacidades_nodo,
    main,
)


class TestDetectarBlender:
    """Pruebas para detectar_blender"""

    def test_detectar_blender_mac(self):
        """Debe detectar Blender en /Applications/Blender.app en macOS"""
        with patch("sys.platform", "darwin"):
            with patch("os.path.exists", return_value=True):
                with patch("subprocess.run") as mock_run:
                    mock_run.return_value = MagicMock(
                        stdout="Blender 5.2.3\n", returncode=0
                    )
                    resultado = detectar_blender()
                    assert resultado["encontrado"] is True
                    assert "5.2.3" in resultado["version"]
                    assert resultado["ruta"].endswith("Blender.app/Contents/MacOS/Blender")

    def test_detectar_blender_linux_x86_64(self):
        """Debe detectar Blender en Linux x86_64"""
        with patch("sys.platform", "linux"):
            with patch("platform.machine", return_value="x86_64"):
                with patch("shutil.which", return_value="/usr/bin/blender"):
                    with patch("subprocess.run") as mock_run:
                        mock_run.return_value = MagicMock(
                            stdout="Blender 4.3.2\n", returncode=0
                        )
                        resultado = detectar_blender()
                        assert resultado["encontrado"] is True
                        assert "4.3.2" in resultado["version"]
                        assert resultado["ruta"] == "/usr/bin/blender"

    def test_detectar_blender_no_encontrado(self):
        """Debe devolver encontrado=False cuando no hay Blender"""
        with patch("sys.platform", "linux"):
            with patch("shutil.which", return_value=None):
                with patch("os.path.exists", return_value=False):
                    resultado = detectar_blender()
                    assert resultado["encontrado"] is False
                    assert resultado["version"] is None
                    assert resultado["ruta"] is None


class TestComprobarLibrerias:
    """Pruebas para comprobar_librerias"""

    def test_comprobar_librerias_ok(self):
        """Debe devolver True cuando todas las librerías están presentes"""
        with patch("subprocess.run") as mock_run:
            mock_run.return_value = MagicMock(
                stdout="linux-vdso.so.1\nlibGL.so.1 => /usr/lib/libGL.so.1\n",
                returncode=0
            )
            resultado = comprobar_librerias("/usr/bin/blender")
            assert resultado is True

    def test_comprobar_librerias_falta(self):
        """Debe devolver False cuando falta alguna librería"""
        with patch("subprocess.run") as mock_run:
            mock_run.return_value = MagicMock(
                stdout="linux-vdso.so.1\nlibGL.so.1 => not found\n",
                returncode=0
            )
            resultado = comprobar_librerias("/usr/bin/blender")
            assert resultado is False


class TestRegistrarCapacidadesNodo:
    """Pruebas para registrar_capacidades_nodo - REGRESIÓN: no debe borrar capacidades existentes"""

    def test_registrar_capacidades_no_borra_existentes(self):
        """No debe reemplazar todo el registro; debe fusionar con capacidades existentes"""
        with tempfile.TemporaryDirectory() as tmpdir:
            ruta_capacidades = Path(tmpdir) / "capacidades-nodos.json"
            
            # Capacidades existentes ANTES de instalar Blender
            capacidades_existentes = {
                "nodos": [
                    {
                        "nodoId": "test-nodo",
                        "medio": "linux",
                        "nucleos": 4,
                        "ramLibreMb": 3072,
                        "cpu": 10.5,
                        "discoLibreGb": 100.0,
                        "movidoGb": 0.0,
                        "indiceEnlace": "",
                        "almacen": [],
                        "capas": [],
                        "rol": "test",
                        "ram_total_gb": 4,
                        "blender": None  # Sin Blender aún
                    }
                ]
            }
            ruta_capacidades.write_text(json.dumps(capacidades_existentes))
            
            # Llamar a registrar_capacidades_nodo
            with patch("instalar_blender_nodo.RUTA_CAPACIDADES", str(ruta_capacidades)):
                registrar_capacidades_nodo(
                    nodo_id="test-nodo",
                    version="5.2.3",
                    motores=["EEVEE", "Cycles"],
                    ruta_blender="/usr/bin/blender"
                )
            
            # Verificar que las capacidades existentes NO se perdieron
            resultado = json.loads(ruta_capacidades.read_text())
            nodo = resultado["nodos"][0]
            
            # Capacidades originales preservadas
            assert nodo["nucleos"] == 4
            assert nodo["ramLibreMb"] == 3072
            assert nodo["cpu"] == 10.5
            assert nodo["discoLibreGb"] == 100.0
            assert nodo["rol"] == "test"
            assert nodo["ram_total_gb"] == 4
            
            # Nueva capacidad de Blender añadida
            assert nodo["blender"] is not None
            assert nodo["blender"]["version"] == "5.2.3"
            assert nodo["blender"]["motores"] == ["EEVEE", "Cycles"]
            assert nodo["blender"]["ruta"] == "/usr/bin/blender"

    def test_registrar_capacidades_crea_nuevo_si_no_existe(self):
        """Debe crear el registro si no existe"""
        with tempfile.TemporaryDirectory() as tmpdir:
            ruta_capacidades = Path(tmpdir) / "capacidades-nodos.json"
            
            with patch("instalar_blender_nodo.RUTA_CAPACIDADES", str(ruta_capacidades)):
                registrar_capacidades_nodo(
                    nodo_id="nuevo-nodo",
                    version="4.3.2",
                    motores=["Cycles"],
                    ruta_blender="/usr/bin/blender"
                )
            
            resultado = json.loads(ruta_capacidades.read_text())
            assert len(resultado["nodos"]) == 1
            nodo = resultado["nodos"][0]
            assert nodo["nodoId"] == "nuevo-nodo"
            assert nodo["blender"]["version"] == "4.3.2"


class TestMain:
    """Pruebas de integración para main"""

    def test_main_sin_sudo_deja_orden_te_toca(self, capsys):
        """Si falta sudo, debe dejar la orden exacta en 'te toca'"""
        with patch("instalar_blender_nodo.detectar_blender", return_value={"encontrado": False}):
            with patch("instalar_blender_nodo.tiene_sudo", return_value=False):
                with patch("sys.argv", ["instalar_blender_nodo.py"]):
                    main()
        
        captured = capsys.readouterr()
        assert "te toca" in captured.out.lower()
        assert "sudo apt install -y blender" in captured.out


if __name__ == "__main__":
    pytest.main([__file__, "-v"])