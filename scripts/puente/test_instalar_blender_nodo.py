# -*- coding: utf-8 -*-
"""Pruebas para instalar_blender_nodo.py

Verifica:
1. registrar_capacidades_nodo hace MERGE con capacidades existentes (no borra ram_libre_gb, etc.)
2. Detección de Blender por plataforma
3. Comprobación de librerías con ldd
4. Instalación sin sudo deja orden exacta "te toca"
5. Sonda de Blender obtiene versión y motores
"""
import json
import os
import platform
import shutil
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import MagicMock, patch, call

# Añadir scripts/puente al path
sys.path.insert(0, os.path.join(os.path.dirname(__file__)))

import instalar_blender_nodo as modulo


class TestDetectarBlender(unittest.TestCase):
    """Pruebas de detección de Blender por plataforma."""

    @patch("instalar_blender_nodo.shutil.which")
    @patch("instalar_blender_nodo.os.path.exists")
    @patch("instalar_blender_nodo._obtener_version_blender")
    def test_detectar_macos_app_bundle(self, mock_version, mock_exists, mock_which):
        """Detecta Blender en /Applications/Blender.app en macOS."""
        mock_exists.return_value = True
        mock_version.return_value = "5.2.3"
        mock_which.return_value = None

        with patch("instalar_blender_nodo.sys.platform", "darwin"):
            ruta, version = modulo.detectar_blender()

        self.assertEqual(ruta, "/Applications/Blender.app/Contents/MacOS/Blender")
        self.assertEqual(version, "5.2.3")

    @patch("instalar_blender_nodo.shutil.which")
    @patch("instalar_blender_nodo._obtener_version_blender")
    def test_detectar_macos_homebrew(self, mock_version, mock_which):
        """Detecta Blender vía Homebrew en macOS."""
        mock_which.return_value = "/opt/homebrew/bin/blender"
        mock_version.return_value = "4.2.1"

        with patch("instalar_blender_nodo.sys.platform", "darwin"):
            with patch("instalar_blender_nodo.os.path.exists", return_value=False):
                ruta, version = modulo.detectar_blender()

        self.assertEqual(ruta, "/opt/homebrew/bin/blender")
        self.assertEqual(version, "4.2.1")

    @patch("instalar_blender_nodo.shutil.which")
    @patch("instalar_blender_nodo._obtener_version_blender")
    def test_detectar_linux_path(self, mock_version, mock_which):
        """Detecta Blender en PATH en Linux."""
        mock_which.return_value = "/usr/bin/blender"
        mock_version.return_value = "3.6.5"

        with patch("instalar_blender_nodo.sys.platform", "linux"):
            with patch("instalar_blender_nodo.platform.machine", return_value="x86_64"):
                ruta, version = modulo.detectar_blender()

        self.assertEqual(ruta, "/usr/bin/blender")
        self.assertEqual(version, "3.6.5")

    @patch("instalar_blender_nodo.os.path.exists")
    @patch("instalar_blender_nodo._obtener_version_blender")
    def test_detectar_linux_tarball_x86_64(self, mock_version, mock_exists):
        """Detecta Blender en tarball oficial en Linux x86_64."""
        mock_exists.side_effect = lambda p: p == "/opt/blender/blender"
        mock_version.return_value = "5.2.3"

        with patch("instalar_blender_nodo.sys.platform", "linux"):
            with patch("instalar_blender_nodo.shutil.which", return_value=None):
                with patch("instalar_blender_nodo.platform.machine", return_value="x86_64"):
                    ruta, version = modulo.detectar_blender()

        self.assertEqual(ruta, "/opt/blender/blender")
        self.assertEqual(version, "5.2.3")

    def test_detectar_linux_arm64_sin_tarball(self):
        """En Linux arm64 NO busca tarball (no existe oficial)."""
        with patch("instalar_blender_nodo.sys.platform", "linux"):
            with patch("instalar_blender_nodo.shutil.which", return_value=None):
                with patch("instalar_blender_nodo.platform.machine", return_value="aarch64"):
                    ruta, version = modulo.detectar_blender()

        self.assertIsNone(ruta)
        self.assertIsNone(version)


class TestComprobarLibrerias(unittest.TestCase):
    """Pruebas de comprobación de dependencias con ldd."""

    @patch("instalar_blender_nodo.subprocess.run")
    def test_comprobar_librerias_ok(self, mock_run):
        """ldd sin librerías faltantes devuelve (True, [])."""
        mock_run.return_value = MagicMock(
            returncode=0,
            stdout="linux-vdso.so.1 => (0x00007fff...)\nlibGL.so.1 => /usr/lib/libGL.so.1\n"
        )
        ok, faltantes = modulo.comprobar_librerias("/fake/blender")
        self.assertTrue(ok)
        self.assertEqual(faltantes, [])

    @patch("instalar_blender_nodo.subprocess.run")
    def test_comprobar_librerias_faltantes(self, mock_run):
        """ldd con librerías faltantes devuelve (False, [lista])."""
        mock_run.return_value = MagicMock(
            returncode=0,
            stdout="libX11.so.6 => not found\nlibGL.so.1 => /usr/lib/libGL.so.1\n"
        )
        ok, faltantes = modulo.comprobar_librerias("/fake/blender")
        self.assertFalse(ok)
        self.assertIn("libX11.so.6", faltantes)

    @patch("instalar_blender_nodo.subprocess.run")
    def test_comprobar_librerias_ldd_falla(self, mock_run):
        """ldd fallando devuelve (False, ['ldd falló'])."""
        mock_run.return_value = MagicMock(returncode=1, stderr="error")
        ok, faltantes = modulo.comprobar_librerias("/fake/blender")
        self.assertFalse(ok)
        self.assertEqual(faltantes, ["ldd falló"])

    @patch("instalar_blender_nodo.shutil.which", return_value=None)
    def test_comprobar_librerias_sin_ldd(self, mock_which):
        """Sin ldd disponible devuelve (False, ['ldd no disponible'])."""
        ok, faltantes = modulo.comprobar_librerias("/fake/blender")
        self.assertFalse(ok)
        self.assertEqual(faltantes, ["ldd no disponible"])


class TestInstalarBlender(unittest.TestCase):
    """Pruebas de instalación de Blender."""

    @patch("instalar_blender_nodo.subprocess.run")
    @patch("instalar_blender_nodo._detectar_macos")
    @patch("instalar_blender_nodo.shutil.which")
    def test_instalar_macos_brew_exitoso(self, mock_which, mock_detectar, mock_run):
        """Instalación Homebrew exitosa en macOS."""
        mock_run.return_value = MagicMock(returncode=0)
        mock_detectar.return_value = ("/opt/homebrew/bin/blender", "5.2.3")
        mock_which.return_value = "/opt/homebrew/bin/brew"

        resultado = modulo._instalar_macos_brew()

        self.assertTrue(resultado.exito)
        self.assertEqual(resultado.version, "5.2.3")
        self.assertIn("brew install --cask blender", resultado.comando_ejecutado)

    @patch("instalar_blender_nodo.subprocess.run")
    def test_instalar_macos_brew_falla(self, mock_run):
        """Instalación Homebrew fallida devuelve error."""
        mock_run.side_effect = subprocess.CalledProcessError(1, "brew", stderr="Error")

        resultado = modulo._instalar_macos_brew()

        self.assertFalse(resultado.exito)
        self.assertIn("Error instalando", resultado.mensaje)

    @patch("instalar_blender_nodo.shutil.which", return_value=None)
    def test_instalar_linux_apt_sin_sudo(self, mock_which):
        """Sin sudo devuelve orden exacta 'te toca'."""
        resultado = modulo._instalar_linux_apt()

        self.assertFalse(resultado.exito)
        self.assertIn("Te toca", resultado.mensaje)
        self.assertEqual(resultado.comando_ejecutado, "sudo apt install -y blender")

    @patch("instalar_blender_nodo.shutil.which", return_value="/usr/bin/sudo")
    @patch("instalar_blender_nodo.subprocess.run")
    def test_instalar_linux_apt_con_sudo_exitoso(self, mock_run, mock_which):
        """Con sudo y apt exitosa."""
        mock_run.return_value = MagicMock(returncode=0)
        with patch("instalar_blender_nodo._detectar_linux", return_value=("/usr/bin/blender", "4.2.1")):
            resultado = modulo._instalar_linux_apt()

        self.assertTrue(resultado.exito)
        self.assertEqual(resultado.version, "4.2.1")

    @patch("instalar_blender_nodo.shutil.which", return_value="/usr/bin/sudo")
    @patch("instalar_blender_nodo.subprocess.run")
    def test_instalar_linux_apt_error_permisos(self, mock_run, mock_which):
        """Error de permisos devuelve orden exacta."""
        mock_run.side_effect = subprocess.CalledProcessError(1, "apt", stderr="permission denied")

        resultado = modulo._instalar_linux_apt()

        self.assertFalse(resultado.exito)
        self.assertIn("Te toca", resultado.mensaje)
        self.assertEqual(resultado.comando_ejecutado, "sudo apt install -y blender")

    def test_instalar_linux_tarball_solo_x86_64(self):
        """Tarball solo disponible en x86_64."""
        with patch("instalar_blender_nodo.platform.machine", return_value="aarch64"):
            resultado = modulo._instalar_linux_tarball()

        self.assertFalse(resultado.exito)
        self.assertIn("solo disponible para x86_64", resultado.mensaje)


class TestSondaBlender(unittest.TestCase):
    """Pruebas de sonda de Blender (versión y motores)."""

    @patch("instalar_blender_nodo.subprocess.run")
    def test_sonda_blender_exitosa(self, mock_run):
        """Sonda exitosa devuelve versión y motores."""
        mock_run.return_value = MagicMock(
            returncode=0,
            stdout=json.dumps({"version": "5.2.3", "motores": ["CYCLES", "EEVEE", "WORKBENCH"]})
        )

        info = modulo.sonda_blender("/fake/blender")

        self.assertEqual(info["version"], "5.2.3")
        self.assertIn("CYCLES", info["motores"])
        self.assertIn("EEVEE", info["motores"])

    @patch("instalar_blender_nodo.subprocess.run")
    def test_sonda_blender_falla(self, mock_run):
        """Sonda fallida devuelve valores por defecto."""
        mock_run.side_effect = FileNotFoundError()

        info = modulo.sonda_blender("/fake/blender")

        self.assertEqual(info["version"], "desconocida")
        self.assertEqual(info["motores"], [])


class TestRegistrarCapacidadesNodo(unittest.TestCase):
    """PRUEBA CLAVE: registrar_capacidades_nodo hace MERGE, no reemplaza.

    Bug original: reemplazaba todo el registro del nodo por solo 'blender',
    borrando capacidades como ram_libre_gb, cpu_nucleos, etc.
    """

    def setUp(self):
        self.temp_dir = tempfile.mkdtemp()
        self.registro_path = os.path.join(self.temp_dir, "capacidades-nodos.json")

    def tearDown(self):
        shutil.rmtree(self.temp_dir, ignore_errors=True)

    def test_registrar_capacidades_merge_con_existentes(self):
        """MERGE: capacidades previas (ram_libre_gb, cpu_nucleos) se conservan."""
        # Registro previo con capacidades de hardware
        registro_inicial = {
            "nodo-test-1": {
                "ram_libre_gb": 16.0,
                "cpu_nucleos": 8,
                "gpu": "NVIDIA RTX 3080",
                "so": "linux",
                "ultima_actualizacion": "2026-01-01T00:00:00"
            }
        }
        with open(self.registro_path, "w") as f:
            json.dump(registro_inicial, f)

        # Registrar Blender
        blender_info = {
            "version": "5.2.3",
            "ruta": "/usr/bin/blender",
            "motores": ["CYCLES", "EEVEE"]
        }
        modulo.registrar_capacidades_nodo("nodo-test-1", blender_info, self.registro_path)

        # Verificar: capacidades originales SE CONSERVAN + se añade blender
        with open(self.registro_path, "r") as f:
            registro = json.load(f)

        nodo = registro["nodo-test-1"]
        self.assertEqual(nodo["ram_libre_gb"], 16.0)
        self.assertEqual(nodo["cpu_nucleos"], 8)
        self.assertEqual(nodo["gpu"], "NVIDIA RTX 3080")
        self.assertEqual(nodo["so"], "linux")

        # Nueva sección blender
        self.assertIn("blender", nodo)
        self.assertEqual(nodo["blender"]["version"], "5.2.3")
        self.assertEqual(nodo["blender"]["ruta"], "/usr/bin/blender")
        self.assertEqual(nodo["blender"]["motores"], ["CYCLES", "EEVEE"])
        self.assertIn("fecha_registro", nodo["blender"])

        # Timestamp actualizado
        self.assertIn("ultima_actualizacion", nodo)

    def test_registrar_capacidades_nodo_nuevo(self):
        """Nodo nuevo: crea entrada con solo blender (sin capacidades previas)."""
        blender_info = {
            "version": "4.2.1",
            "ruta": "/opt/homebrew/bin/blender",
            "motores": ["CYCLES", "EEVEE", "WORKBENCH"]
        }
        modulo.registrar_capacidades_nodo("nodo-nuevo-1", blender_info, self.registro_path)

        with open(self.registro_path, "r") as f:
            registro = json.load(f)

        nodo = registro["nodo-nuevo-1"]
        self.assertIn("blender", nodo)
        self.assertEqual(nodo["blender"]["version"], "4.2.1")
        # No debe tener campos de hardware que no se proveyeron
        self.assertNotIn("ram_libre_gb", nodo)
        self.assertNotIn("cpu_nucleos", nodo)

    def test_registrar_capacidades_actualiza_blender_existente(self):
        """Actualiza información de Blender si ya existía."""
        registro_inicial = {
            "nodo-1": {
                "blender": {"version": "3.6.0", "ruta": "/old/blender", "motores": ["CYCLES"]},
                "ram_libre_gb": 8.0
            }
        }
        with open(self.registro_path, "w") as f:
            json.dump(registro_inicial, f)

        blender_info = {"version": "5.2.3", "ruta": "/new/blender", "motores": ["CYCLES", "EEVEE"]}
        modulo.registrar_capacidades_nodo("nodo-1", blender_info, self.registro_path)

        with open(self.registro_path, "r") as f:
            registro = json.load(f)

        nodo = registro["nodo-1"]
        self.assertEqual(nodo["blender"]["version"], "5.2.3")
        self.assertEqual(nodo["blender"]["ruta"], "/new/blender")
        self.assertEqual(nodo["blender"]["motores"], ["CYCLES", "EEVEE"])
        # RAM se conserva
        self.assertEqual(nodo["ram_libre_gb"], 8.0)


class TestGuardarSonda(unittest.TestCase):
    """Pruebas de guardado de sonda."""

    def setUp(self):
        self.temp_dir = tempfile.mkdtemp()

    def tearDown(self):
        shutil.rmtree(self.temp_dir, ignore_errors=True)

    def test_guardar_sonda_crea_directorio_y_archivo(self):
        """Crea directorio y archivo JSON con la info."""
        ruta_sonda = os.path.join(self.temp_dir, "blender-3d", "sonda.json")
        info = {"version": "5.2.3", "motores": ["CYCLES", "EEVEE"]}

        modulo.guardar_sonda(info, ruta_sonda)

        self.assertTrue(os.path.exists(ruta_sonda))
        with open(ruta_sonda, "r") as f:
            guardado = json.load(f)
        self.assertEqual(guardado["version"], "5.2.3")
        self.assertEqual(guardado["motores"], ["CYCLES", "EEVEE"])


class TestMain(unittest.TestCase):
    """Pruebas de punto de entrada main()."""

    @patch("instalar_blender_nodo.detectar_blender")
    @patch("instalar_blender_nodo.comprobar_librerias")
    @patch("instalar_blender_nodo.sonda_blender")
    @patch("instalar_blender_nodo.registrar_capacidades_nodo")
    @patch("instalar_blender_nodo.guardar_sonda")
    def test_main_blender_detectado(self, mock_guardar, mock_registrar, mock_sonda, mock_libs, mock_detectar):
        """Main con Blender detectado: registra y guarda sonda."""
        mock_detectar.return_value = ("/fake/blender", "5.2.3")
        mock_libs.return_value = (True, [])
        mock_sonda.return_value = {"version": "5.2.3", "motores": ["CYCLES", "EEVEE"]}

        with patch("sys.argv", ["instalar_blender_nodo.py", "--nodo-id", "test-nodo"]):
            resultado = modulo.main()

        self.assertEqual(resultado, 0)
        mock_registrar.assert_called_once()
        mock_guardar.assert_called_once()

    @patch("instalar_blender_nodo.detectar_blender")
    @patch("instalar_blender_nodo.instalar_blender")
    @patch("instalar_blender_nodo.comprobar_librerias")
    @patch("instalar_blender_nodo.sonda_blender")
    @patch("instalar_blender_nodo.registrar_capacidades_nodo")
    @patch("instalar_blender_nodo.guardar_sonda")
    def test_main_instala_si_no_detectado(self, mock_guardar, mock_registrar, mock_sonda, mock_libs, mock_instalar, mock_detectar):
        """Main instala si no detectado y --instalar dado."""
        mock_detectar.return_value = (None, None)
        mock_instalar.return_value = modulo.ResultadoInstalacion(
            exito=True, mensaje="OK", comando_ejecutado="brew install...",
            version="5.2.3", ruta="/opt/homebrew/bin/blender"
        )
        mock_libs.return_value = (True, [])
        mock_sonda.return_value = {"version": "5.2.3", "motores": ["CYCLES"]}

        with patch("sys.argv", ["instalar_blender_nodo.py", "--nodo-id", "test-nodo", "--instalar", "macos-brew"]):
            resultado = modulo.main()

        self.assertEqual(resultado, 0)
        mock_instalar.assert_called_once_with("macos-brew")

    @patch("instalar_blender_nodo.detectar_blender")
    def test_main_falla_si_sin_blender_ni_instalar(self, mock_detectar):
        """Main falla (exit 1) si no hay Blender y no se pide instalar."""
        mock_detectar.return_value = (None, None)

        with patch("sys.argv", ["instalar_blender_nodo.py", "--nodo-id", "test-nodo"]):
            resultado = modulo.main()

        self.assertEqual(resultado, 1)


if __name__ == "__main__":
    unittest.main()