# -*- coding: utf-8 -*-
"""Pruebas para instalar_blender_nodo.py"""
import json
import os
import platform
import shutil
import subprocess
import sys
import tempfile
import time
from pathlib import Path
from unittest.mock import MagicMock, patch, call

import pytest

# Importar el módulo a testear
sys.path.insert(0, os.path.dirname(__file__))
import instalar_blender_nodo as ibl


class TestDetectarBlender:
    """Pruebas para detección de Blender por plataforma."""

    @patch("instalar_blender_nodo.sys.platform", "darwin")
    @patch("instalar_blender_nodo.os.path.exists")
    @patch("instalar_blender_nodo._obtener_version_blender")
    def test_detectar_macos_app_bundle(self, mock_version, mock_exists):
        """Detecta Blender en /Applications/Blender.app en macOS."""
        mock_exists.return_value = True
        mock_version.return_value = "5.2.3"

        ruta, version = ibl._detectar_macos()

        assert ruta == "/Applications/Blender.app/Contents/MacOS/Blender"
        assert version == "5.2.3"
        mock_exists.assert_called_with("/Applications/Blender.app/Contents/MacOS/Blender")

    @patch("instalar_blender_nodo.sys.platform", "darwin")
    @patch("instalar_blender_nodo.os.path.exists")
    @patch("instalar_blender_nodo.shutil.which")
    @patch("instalar_blender_nodo._obtener_version_blender")
    def test_detectar_macos_homebrew(self, mock_version, mock_which, mock_exists):
        """Detecta Blender instalado vía Homebrew en macOS."""
        mock_exists.return_value = False  # No hay App Bundle
        mock_which.return_value = "/opt/homebrew/bin/blender"
        mock_version.return_value = "5.2.3"

        ruta, version = ibl._detectar_macos()

        assert ruta == "/opt/homebrew/bin/blender"
        assert version == "5.2.3"

    @patch("instalar_blender_nodo.sys.platform", "linux")
    @patch("instalar_blender_nodo.platform.machine", return_value="x86_64")
    @patch("instalar_blender_nodo.shutil.which")
    @patch("instalar_blender_nodo._obtener_version_blender")
    def test_detectar_linux_path(self, mock_version, mock_which, mock_machine):
        """Detecta Blender en PATH en Linux x86_64."""
        mock_which.return_value = "/usr/bin/blender"
        mock_version.return_value = "5.2.3"

        ruta, version = ibl._detectar_linux("x86_64")

        assert ruta == "/usr/bin/blender"
        assert version == "5.2.3"

    @patch("instalar_blender_nodo.sys.platform", "linux")
    @patch("instalar_blender_nodo.platform.machine", return_value="x86_64")
    @patch("instalar_blender_nodo.shutil.which", return_value=None)
    @patch("instalar_blender_nodo.os.path.exists")
    @patch("instalar_blender_nodo._obtener_version_blender")
    def test_detectar_linux_tarball(self, mock_version, mock_exists, mock_which, mock_machine):
        """Detecta Blender instalado vía tarball en Linux x86_64."""
        mock_exists.side_effect = lambda p: p == "/opt/blender/blender"
        mock_version.return_value = "5.2.3"

        ruta, version = ibl._detectar_linux("x86_64")

        assert ruta == "/opt/blender/blender"
        assert version == "5.2.3"

    @patch("instalar_blender_nodo.sys.platform", "linux")
    @patch("instalar_blender_nodo.platform.machine", return_value="aarch64")
    @patch("instalar_blender_nodo.shutil.which", return_value=None)
    def test_detectar_linux_arm64_sin_tarball(self, mock_which, mock_machine):
        """En arm64 no busca tarball (no existe oficial)."""
        ruta, version = ibl._detectar_linux("aarch64")

        assert ruta is None
        assert version is None


class TestObtenerVersionBlender:
    """Pruebas para extracción de versión."""

    @patch("instalar_blender_nodo.subprocess.run")
    def test_obtener_version_exitosa(self, mock_run):
        """Extrae versión correctamente de la salida de blender --version."""
        mock_run.return_value = MagicMock(
            returncode=0,
            stdout="Blender 5.2.3\n",
            stderr=""
        )

        version = ibl._obtener_version_blender("/fake/blender")

        assert version == "5.2.3"
        mock_run.assert_called_once_with(
            ["/fake/blender", "--version"],
            capture_output=True,
            text=True,
            timeout=10
        )

    @patch("instalar_blender_nodo.subprocess.run")
    def test_obtener_version_fallo(self, mock_run):
        """Devuelve None si blender --version falla."""
        mock_run.return_value = MagicMock(returncode=1, stdout="", stderr="error")

        version = ibl._obtener_version_blender("/fake/blender")

        assert version is None

    @patch("instalar_blender_nodo.subprocess.run", side_effect=FileNotFoundError())
    def test_obtener_version_archivo_no_existe(self, mock_run):
        """Devuelve None si el binario no existe."""
        version = ibl._obtener_version_blender("/no/existe/blender")
        assert version is None


class TestComprobarLibrerias:
    """Pruebas para comprobación de dependencias con ldd."""

    @patch("instalar_blender_nodo.subprocess.run")
    def test_comprobar_librerias_ok(self, mock_run):
        """Devuelve (True, []) si todas las librerías están presentes."""
        mock_run.return_value = MagicMock(
            returncode=0,
            stdout="linux-vdso.so.1 => (0x00007fff...)\nlibGL.so.1 => /usr/lib/libGL.so.1\n",
            stderr=""
        )

        ok, faltantes = ibl.comprobar_librerias("/fake/blender")

        assert ok is True
        assert faltantes == []

    @patch("instalar_blender_nodo.subprocess.run")
    def test_comprobar_librerias_faltantes(self, mock_run):
        """Detecta librerías faltantes en la salida de ldd."""
        mock_run.return_value = MagicMock(
            returncode=0,
            stdout="libGL.so.1 => not found\nlibX11.so.6 => /usr/lib/libX11.so.6\n",
            stderr=""
        )

        ok, faltantes = ibl.comprobar_librerias("/fake/blender")

        assert ok is False
        assert "libGL.so.1" in faltantes

    @patch("instalar_blender_nodo.subprocess.run", side_effect=FileNotFoundError())
    def test_comprobar_librerias_ldd_no_disponible(self, mock_run):
        """Devuelve error si ldd no está instalado."""
        ok, faltantes = ibl.comprobar_librerias("/fake/blender")
        assert ok is False
        assert "ldd no disponible" in faltantes


class TestInstalarBlender:
    """Pruebas para métodos de instalación (mocked, sin sudo real)."""

    @patch("instalar_blender_nodo.subprocess.run")
    @patch("instalar_blender_nodo._detectar_macos")
    def test_instalar_macos_brew_exitoso(self, mock_detectar, mock_run):
        """Instalación vía Homebrew en macOS."""
        mock_run.return_value = MagicMock(returncode=0)
        mock_detectar.return_value = ("/opt/homebrew/bin/blender", "5.2.3")

        resultado = ibl._instalar_macos_brew()

        assert resultado.exito is True
        assert resultado.version == "5.2.3"
        assert resultado.ruta == "/opt/homebrew/bin/blender"
        assert "brew install --cask blender" in resultado.comando_ejecutado

    @patch("instalar_blender_nodo.subprocess.run", side_effect=subprocess.CalledProcessError(1, "brew"))
    def test_instalar_macos_brew_fallo(self, mock_run):
        """Fallo en instalación Homebrew."""
        resultado = ibl._instalar_macos_brew()
        assert resultado.exito is False

    @patch("instalar_blender_nodo.shutil.which", return_value=None)
    def test_instalar_linux_apt_sin_sudo(self, mock_which):
        """Si no hay sudo, devuelve orden exacta para ejecutar manualmente."""
        resultado = ibl._instalar_linux_apt()
        assert resultado.exito is False
        assert "Te toca" in resultado.mensaje
        assert resultado.comando_ejecutado == "sudo apt install -y blender"

    @patch("instalar_blender_nodo.shutil.which", return_value="/usr/bin/sudo")
    @patch("instalar_blender_nodo.subprocess.run")
    @patch("instalar_blender_nodo._detectar_linux")
    def test_instalar_linux_apt_exitoso(self, mock_detectar, mock_run, mock_which):
        """Instalación vía apt exitosa."""
        mock_run.return_value = MagicMock(returncode=0)
        mock_detectar.return_value = ("/usr/bin/blender", "5.2.3")

        resultado = ibl._instalar_linux_apt()

        assert resultado.exito is True
        assert resultado.version == "5.2.3"

    @patch("instalar_blender_nodo.platform.machine", return_value="aarch64")
    def test_instalar_linux_tarball_no_soportado_arm64(self, mock_machine):
        """Tarball no disponible en arm64."""
        resultado = ibl._instalar_linux_tarball()
        assert resultado.exito is False
        assert "solo disponible para x86_64" in resultado.mensaje


class TestSondaBlender:
    """Pruebas para sonda de Blender (ejecución de script Python interno)."""

    @patch("instalar_blender_nodo.subprocess.run")
    def test_sonda_blender_exitosa(self, mock_run):
        """Ejecuta script y parsea JSON con versión y motores."""
        mock_run.return_value = MagicMock(
            returncode=0,
            stdout='{"version": "5.2.3", "motores": ["BLENDER_EEVEE", "BLENDER_WORKBENCH", "CYCLES"]}',
            stderr=""
        )

        info = ibl.sonda_blender("/fake/blender")

        assert info["version"] == "5.2.3"
        assert "CYCLES" in info["motores"]
        assert "BLENDER_EEVEE" in info["motores"]

    @patch("instalar_blender_nodo.subprocess.run", side_effect=FileNotFoundError())
    def test_sonda_blender_fallo(self, mock_run):
        """Devuelve valores por defecto si falla."""
        info = ibl.sonda_blender("/no/existe/blender")
        assert info["version"] == "desconocida"
        assert info["motores"] == []


class TestRegistrarCapacidadesNodo:
    """Pruebas para registro de capacidades - REGRESIÓN: merge no replace."""

    def test_registrar_capacidades_merge_no_reemplaza(self):
        """MERGE: conserva capacidades existentes (ram_libre_gb, cpu_nucleos, etc.)."""
        with tempfile.TemporaryDirectory() as tmpdir:
            registro_path = os.path.join(tmpdir, "capacidades-nodos.json")

            # Registro previo con otras capacidades
            registro_inicial = {
                "nodo-test": {
                    "ram_libre_gb": 16.0,
                    "cpu_nucleos": 8,
                    "gpu": "NVIDIA RTX 3080",
                    "so": "linux",
                    "ultima_actualizacion": "2026-01-01T00:00:00"
                }
            }
            with open(registro_path, "w") as f:
                json.dump(registro_inicial, f)

            # Registrar Blender
            blender_info = {
                "version": "5.2.3",
                "ruta": "/usr/bin/blender",
                "motores": ["CYCLES", "BLENDER_EEVEE"]
            }
            ibl.registrar_capacidades_nodo("nodo-test", blender_info, registro_path)

            # Verificar que se hizo MERGE
            with open(registro_path, "r") as f:
                registro = json.load(f)

            nodo = registro["nodo-test"]
            # Capacidades previas conservadas
            assert nodo["ram_libre_gb"] == 16.0
            assert nodo["cpu_nucleos"] == 8
            assert nodo["gpu"] == "NVIDIA RTX 3080"
            assert nodo["so"] == "linux"
            # Nueva sección blender añadida
            assert "blender" in nodo
            assert nodo["blender"]["version"] == "5.2.3"
            assert nodo["blender"]["ruta"] == "/usr/bin/blender"
            assert nodo["blender"]["motores"] == ["CYCLES", "BLENDER_EEVEE"]
            # Timestamp actualizado
            assert "ultima_actualizacion" in nodo

    def test_registrar_capacidades_nodo_nuevo(self):
        """Crea entrada nueva si el nodo no existía."""
        with tempfile.TemporaryDirectory() as tmpdir:
            registro_path = os.path.join(tmpdir, "capacidades-nodos.json")

            blender_info = {
                "version": "5.2.3",
                "ruta": "/usr/bin/blender",
                "motores": ["CYCLES"]
            }
            ibl.registrar_capacidades_nodo("nodo-nuevo", blender_info, registro_path)

            with open(registro_path, "r") as f:
                registro = json.load(f)

            assert "nodo-nuevo" in registro
            assert registro["nodo-nuevo"]["blender"]["version"] == "5.2.3"

    def test_registrar_capacidades_registro_corrupto(self):
        """Maneja archivo JSON corrupto creando registro nuevo."""
        with tempfile.TemporaryDirectory() as tmpdir:
            registro_path = os.path.join(tmpdir, "capacidades-nodos.json")
            with open(registro_path, "w") as f:
                f.write("{ invalid json }")

            blender_info = {"version": "5.2.3", "ruta": "/x", "motores": []}
            ibl.registrar_capacidades_nodo("nodo-1", blender_info, registro_path)

            with open(registro_path, "r") as f:
                registro = json.load(f)

            assert "nodo-1" in registro


class TestGuardarSonda:
    """Pruebas para guardado de sonda."""

    def test_guardar_sonda_crea_directorio(self):
        """Crea directorio padre si no existe."""
        with tempfile.TemporaryDirectory() as tmpdir:
            sonda_path = os.path.join(tmpdir, "blender-3d", "sonda.json")
            info = {"version": "5.2.3", "motores": ["CYCLES"]}

            ibl.guardar_sonda(info, sonda_path)

            assert os.path.exists(sonda_path)
            with open(sonda_path, "r") as f:
                guardado = json.load(f)
            assert guardado["version"] == "5.2.3"


class TestMain:
    """Pruebas de integración para main()."""

    @patch("instalar_blender_nodo.detectar_blender", return_value=(None, None))
    @patch("instalar_blender_nodo.instalar_blender")
    @patch("instalar_blender_nodo.registrar_capacidades_nodo")
    @patch("instalar_blender_nodo.guardar_sonda")
    @patch("instalar_blender_nodo.sonda_blender")
    @patch("instalar_blender_nodo.comprobar_librerias")
    @patch("sys.argv", ["instalar_blender_nodo.py", "--nodo-id", "test-nodo", "--instalar", "linux-apt"])
    def test_main_instala_si_no_hay_blender(
        self, mock_libs, mock_sonda, mock_guardar, mock_registrar, mock_instalar, mock_detectar
    ):
        """Si no hay Blender, intenta instalar con el método indicado."""
        mock_instalar.return_value = ibl.ResultadoInstalacion(
            exito=True, mensaje="OK", comando_ejecutado="cmd", version="5.2.3", ruta="/usr/bin/blender"
        )
        mock_libs.return_value = (True, [])
        mock_sonda.return_value = {"version": "5.2.3", "motores": ["CYCLES"]}

        # main() retorna 0 en éxito
        resultado = ibl.main()
        assert resultado == 0

        mock_instalar.assert_called_once_with("linux-apt")
        mock_registrar.assert_called_once()


if __name__ == "__main__":
    pytest.main([__file__, "-v"])