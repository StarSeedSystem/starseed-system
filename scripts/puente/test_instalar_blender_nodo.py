#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Tests para instalar_blender_nodo.py con mocks de subprocess y ficheros."""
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
    ruta = Path(__file__).parent / "instalar_blender_nodo.py"
    spec = importlib.util.spec_from_file_location("instalar_blender_nodo", ruta)
    assert spec and spec.loader
    modulo = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(modulo)
    return modulo


class TestInstalarBlenderNodo:
    """Tests para la detección e instalación de Blender por nodo."""

    def setup_method(self):
        self.M = _cargar_modulo()

    def test_detecta_blender_mac_applications(self, tmp_path, monkeypatch):
        """Detecta Blender en /Applications/Blender.app en Mac."""
        monkeypatch.setattr(sys, "platform", "darwin")
        blender_path = "/Applications/Blender.app/Contents/MacOS/Blender"

        def mock_run(argv, *args, **kwargs):
            if argv == [blender_path, "--version"]:
                return MockCompletedProcess(0, stdout="Blender 5.2.3")
            if "ldd" in argv:
                return MockCompletedProcess(0, stdout="linux-vdso.so.1\nlibGL.so.1 => /usr/lib/libGL.so.1")
            return MockCompletedProcess(1, stdout="")

        def mock_exists(path):
            return path == blender_path

        with patch("subprocess.run", side_effect=mock_run), \
             patch("os.path.exists", side_effect=mock_exists), \
             patch("os.path.isfile", side_effect=mock_exists):
            info = self.M.detectar_blender(run_fn=mock_run, exists_fn=mock_exists)
            assert info["encontrado"] is True
            assert info["ruta"] == blender_path
            assert info["version"] == "5.2.3"
            assert info["motor_gpu"] == "metal"

    def test_detecta_blender_brew_mac(self, tmp_path, monkeypatch):
        """Detecta Blender instalado con Homebrew en Mac."""
        monkeypatch.setattr(sys, "platform", "darwin")
        blender_path = "/opt/homebrew/bin/blender"

        def mock_run(argv, *args, **kwargs):
            if argv == [blender_path, "--version"]:
                return MockCompletedProcess(0, stdout="Blender 4.3.2")
            if "ldd" in argv:
                return MockCompletedProcess(0, stdout="")
            return MockCompletedProcess(1, stdout="")

        def mock_exists(path):
            return path == blender_path

        with patch("subprocess.run", side_effect=mock_run), \
             patch("os.path.exists", side_effect=mock_exists):
            info = self.M.detectar_blender(run_fn=mock_run, exists_fn=mock_exists)
            assert info["encontrado"] is True
            assert info["ruta"] == blender_path
            assert info["version"] == "4.3.2"

    def test_detecta_blender_linux_x86_64_paquete(self, tmp_path, monkeypatch):
        """Detecta Blender del paquete de la distro en Linux x86_64."""
        monkeypatch.setattr(sys, "platform", "linux")
        blender_path = "/usr/bin/blender"

        def mock_run(argv, *args, **kwargs):
            if argv == [blender_path, "--version"]:
                return MockCompletedProcess(0, stdout="Blender 4.3.2")
            if "ldd" in argv:
                return MockCompletedProcess(0, stdout="libGL.so.1 => /usr/lib/x86_64-linux-gnu/libGL.so.1\nlibX11.so.6 => /usr/lib/x86_64-linux-gnu/libX11.so.6")
            return MockCompletedProcess(1, stdout="")

        def mock_exists(path):
            return path == blender_path

        with patch("subprocess.run", side_effect=mock_run), \
             patch("os.path.exists", side_effect=mock_exists):
            info = self.M.detectar_blender(run_fn=mock_run, exists_fn=mock_exists)
            assert info["encontrado"] is True
            assert info["motor_gpu"] == "cpu"
            assert "libGL.so.1" in info["librerias_ok"]

    def test_detecta_blender_linux_arm64_sin_tarball(self, tmp_path, monkeypatch):
        """En Linux arm64 (A1) solo paquete de distro, no hay tarball oficial."""
        monkeypatch.setattr(sys, "platform", "linux")
        monkeypatch.setattr(os, "uname", lambda: type('uname', (), {"machine": "aarch64"})())
        blender_path = "/usr/bin/blender"

        def mock_run(argv, *args, **kwargs):
            if argv == [blender_path, "--version"]:
                return MockCompletedProcess(0, stdout="Blender 4.2.1")
            if "ldd" in argv:
                return MockCompletedProcess(0, stdout="libGL.so.1 => /usr/lib/aarch64-linux-gnu/libGL.so.1")
            return MockCompletedProcess(1, stdout="")

        def mock_exists(path):
            return path == blender_path

        with patch("subprocess.run", side_effect=mock_run), \
             patch("os.path.exists", side_effect=mock_exists):
            info = self.M.detectar_blender(run_fn=mock_run, exists_fn=mock_exists)
            assert info["encontrado"] is True
            assert info["motor_gpu"] == "cpu"

    def test_sin_blender_devuelve_instalacion_pendiente(self, tmp_path, monkeypatch):
        """Si no hay Blender, devuelve orden exacta para instalar (sin sudo)."""
        monkeypatch.setattr(sys, "platform", "linux")

        def mock_run(argv, *args, **kwargs):
            return MockCompletedProcess(1, stdout="")

        def mock_exists(path):
            return False

        with patch("subprocess.run", side_effect=mock_run), \
             patch("os.path.exists", side_effect=mock_exists):
            info = self.M.detectar_blender(run_fn=mock_run, exists_fn=mock_exists)
            assert info["encontrado"] is False
            assert "te toca" in info["instalacion_pendiente"].lower()
            assert "sudo apt install -y blender" in info["instalacion_pendiente"]

    def test_comprueba_librerias_x_gl_con_ldd(self, tmp_path, monkeypatch):
        """Comprueba librerías X/GL con ldd en Linux."""
        monkeypatch.setattr(sys, "platform", "linux")
        blender_path = "/usr/bin/blender"

        def mock_run(argv, *args, **kwargs):
            if argv == [blender_path, "--version"]:
                return MockCompletedProcess(0, stdout="Blender 4.3.2")
            if "ldd" in argv and blender_path in argv:
                return MockCompletedProcess(0, stdout="linux-vdso.so.1\nlibGL.so.1 => /usr/lib/x86_64-linux-gnu/libGL.so.1\nlibX11.so.6 => /usr/lib/x86_64-linux-gnu/libX11.so.6\nlibXi.so.6 => not found")
            return MockCompletedProcess(1, stdout="")

        def mock_exists(path):
            return path == blender_path

        with patch("subprocess.run", side_effect=mock_run), \
             patch("os.path.exists", side_effect=mock_exists):
            info = self.M.detectar_blender(run_fn=mock_run, exists_fn=mock_exists)
            assert "libGL.so.1" in info["librerias_ok"]
            assert "libX11.so.6" in info["librerias_ok"]
            assert "libXi.so.6" in info["librerias_faltantes"]

    def test_registra_capacidades_nodo_merge_no_reemplaza(self, tmp_path, monkeypatch):
        """REPARACIÓN: registrar_capacidades_nodo hace MERGE, no reemplaza todo el registro."""
        capacidades_path = tmp_path / "capacidades-nodos.json"
        capacidades_iniciales = {
            "nodos": [
                {"nodoId": "maggabox", "ramLibreMb": 220, "nucleos": 4, "cpu": 0.0,
                 "discoLibreGb": 418, "capas": ["docker"], "almacen": []}
            ]
        }
        capacidades_path.write_text(json.dumps(capacidades_iniciales))

        blender_info = {
            "encontrado": True,
            "ruta": "/usr/bin/blender",
            "version": "4.3.2",
            "motor_gpu": "cpu",
            "motores": ["EEVEE", "Cycles"],
            "librerias_ok": ["libGL.so.1"],
            "librerias_faltantes": []
        }

        # Primera llamada: registra blender
        self.M.registrar_capacidades_nodo("maggabox", blender_info, ruta_capacidades=str(capacidades_path))

        # Verificar que se hizo merge (se conservan ramLibreMb, nucleos, capas, almacen)
        with open(capacidades_path) as f:
            datos = json.load(f)

        nodo = next(n for n in datos["nodos"] if n["nodoId"] == "maggabox")
        assert "blender" in nodo
        assert nodo["blender"]["version"] == "4.3.2"
        assert nodo["ramLibreMb"] == 220  # Se conservó
        assert nodo["nucleos"] == 4       # Se conservó
        assert nodo["capas"] == ["docker"]  # Se conservó
        assert nodo["almacen"] == []      # Se conservó

    def test_registra_capacidades_nodo_crea_si_no_existe(self, tmp_path, monkeypatch):
        """Si no existe el archivo, lo crea con la estructura base."""
        capacidades_path = tmp_path / "capacidades-nodos.json"
        blender_info = {
            "encontrado": True,
            "ruta": "/usr/bin/blender",
            "version": "4.3.2",
            "motor_gpu": "cpu",
            "motores": ["EEVEE", "Cycles"],
            "librerias_ok": [],
            "librerias_faltantes": []
        }

        self.M.registrar_capacidades_nodo("nuevo-nodo", blender_info, ruta_capacidades=str(capacidades_path))

        with open(capacidades_path) as f:
            datos = json.load(f)

        assert "nodos" in datos
        nodo = next(n for n in datos["nodos"] if n["nodoId"] == "nuevo-nodo")
        assert nodo["blender"]["version"] == "4.3.2"

    def test_sonda_blender_guarda_en_ruta_correcta(self, tmp_path, monkeypatch):
        """La sonda de Blender guarda en ~/.starseed/blender-3d/sonda.json."""
        sonda_dir = tmp_path / ".starseed" / "blender-3d"
        sonda_dir.mkdir(parents=True)

        blender_info = {
            "encontrado": True,
            "ruta": "/usr/bin/blender",
            "version": "4.3.2",
            "motor_gpu": "cpu",
            "motores": ["EEVEE", "Cycles"],
            "librerias_ok": ["libGL.so.1"],
            "librerias_faltantes": []
        }

        ruta_sonda = self.M.guardar_sonda_blender(blender_info, base_dir=str(tmp_path / ".starseed"))

        assert Path(ruta_sonda).exists()
        with open(ruta_sonda) as f:
            datos = json.load(f)
        assert datos["version"] == "4.3.2"
        assert datos["motor_gpu"] == "cpu"


if __name__ == "__main__":
    pytest.main([__file__, "-v"])