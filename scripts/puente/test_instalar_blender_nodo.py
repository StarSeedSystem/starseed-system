# -*- coding: utf-8 -*-
"""Pruebas de instalar_blender_nodo.py: detección, instalación y registro de capacidades."""
import json
import os
import sys
import tempfile
import unittest
from unittest import mock

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import instalar_blender_nodo as IBN  # noqa: E402


class DetectarBlender(unittest.TestCase):
    """Pruebas de detección de Blender por plataforma."""

    def test_macos_app_bundle(self):
        with mock.patch("sys.platform", "darwin"), \
             mock.patch("os.path.exists", lambda p: p == "/Applications/Blender.app/Contents/MacOS/Blender"), \
             mock.patch("subprocess.run") as mrun:
            mrun.return_value = mock.Mock(stdout="Blender 5.2.3\n", returncode=0)
            ruta, version = IBN.detectar_blender()
            self.assertEqual(ruta, "/Applications/Blender.app/Contents/MacOS/Blender")
            self.assertEqual(version, "5.2.3")

    def test_macos_brew(self):
        with mock.patch("sys.platform", "darwin"), \
             mock.patch("os.path.exists", lambda p: False), \
             mock.patch("shutil.which", lambda x: "/opt/homebrew/bin/blender" if x == "blender" else None), \
             mock.patch("subprocess.run") as mrun:
            mrun.return_value = mock.Mock(stdout="Blender 4.3.2\n", returncode=0)
            ruta, version = IBN.detectar_blender()
            self.assertEqual(ruta, "/opt/homebrew/bin/blender")
            self.assertEqual(version, "4.3.2")

    def test_linux_x86_64_distro(self):
        with mock.patch("sys.platform", "linux"), \
             mock.patch("platform.machine", lambda: "x86_64"), \
             mock.patch("shutil.which", lambda x: "/usr/bin/blender" if x == "blender" else None), \
             mock.patch("subprocess.run") as mrun:
            mrun.return_value = mock.Mock(stdout="Blender 4.3.2\n", returncode=0)
            ruta, version = IBN.detectar_blender()
            self.assertEqual(ruta, "/usr/bin/blender")
            self.assertEqual(version, "4.3.2")

    def test_linux_arm64_sin_tarball_oficial(self):
        """En ARM64 no hay tarball oficial; solo paquete de la distro."""
        with mock.patch("sys.platform", "linux"), \
             mock.patch("platform.machine", lambda: "aarch64"), \
             mock.patch("shutil.which", lambda x: None), \
             mock.patch("subprocess.run") as mrun:
            mrun.side_effect = FileNotFoundError()
            ruta, version = IBN.detectar_blender()
            self.assertIsNone(ruta)
            self.assertIsNone(version)

    def test_no_blender_devuelve_none(self):
        with mock.patch("sys.platform", "linux"), \
             mock.patch("platform.machine", lambda: "x86_64"), \
             mock.patch("shutil.which", lambda x: None), \
             mock.patch("os.path.exists", lambda p: False):
            ruta, version = IBN.detectar_blender()
            self.assertIsNone(ruta)
            self.assertIsNone(version)


class ComprobarLibrerias(unittest.TestCase):
    """Pruebas de comprobación de librerías X/GL con ldd."""

    def test_ldd_ok(self):
        with mock.patch("subprocess.run") as mrun:
            mrun.return_value = mock.Mock(stdout="linux-vdso.so.1\nlibGL.so.1 => /usr/lib/libGL.so.1\n", returncode=0)
            ok, faltantes = IBN.comprobar_librerias("/usr/bin/blender")
            self.assertTrue(ok)
            self.assertEqual(faltantes, [])

    def test_ldd_faltantes(self):
        with mock.patch("subprocess.run") as mrun:
            mrun.return_value = mock.Mock(stdout="libGL.so.1 => not found\nlibX11.so.6 => not found\n", returncode=0)
            ok, faltantes = IBN.comprobar_librerias("/usr/bin/blender")
            self.assertFalse(ok)
            self.assertIn("libGL.so.1", faltantes)
            self.assertIn("libX11.so.6", faltantes)

    def test_ldd_error_devuelve_falso(self):
        with mock.patch("subprocess.run", side_effect=FileNotFoundError()):
            ok, faltantes = IBN.comprobar_librerias("/usr/bin/blender")
            self.assertFalse(ok)
            self.assertEqual(faltantes, ["ldd no disponible"])


class InstalarBlender(unittest.TestCase):
    """Pruebas de instalación de Blender (sin sudo real)."""

    def test_macos_brew_install(self):
        # os.path.exists se fija a False para que la prueba no dependa de que la Mac
        # tenga /Applications/Blender.app: si existe, se iría por el App Bundle y el
        # subprocess.run simulado (sin stdout de texto) reventaba la detección.
        with mock.patch("sys.platform", "darwin"), \
             mock.patch("os.path.exists", lambda p: False), \
             mock.patch("shutil.which", lambda x: "/opt/homebrew/bin/brew" if x == "brew" else None), \
             mock.patch("subprocess.run") as mrun:
            mrun.return_value = mock.Mock(returncode=0, stdout="")
            resultado = IBN.instalar_blender("macos-brew")
            self.assertTrue(resultado.exito)
            self.assertIn("brew install", resultado.comando_ejecutado)

    def test_version_con_stdout_no_texto_no_revienta(self):
        """Un stdout que no sea texto (Mock, bytes) no debe lanzar TypeError."""
        with mock.patch("subprocess.run") as mrun:
            mrun.return_value = mock.Mock(returncode=0, stdout=mock.Mock())
            self.assertIsNone(IBN._obtener_version_blender("/fake/blender"))

    def test_linux_apt_install_sin_sudo_deja_orden(self):
        """Si no hay sudo, NO lo intenta: deja en 'te toca' la orden exacta."""
        with mock.patch("sys.platform", "linux"), \
             mock.patch("shutil.which", lambda x: None if x == "sudo" else "/usr/bin/apt"), \
             mock.patch("subprocess.run") as mrun:
            mrun.side_effect = PermissionError("sudo: no password")
            resultado = IBN.instalar_blender("linux-apt")
            self.assertFalse(resultado.exito)
            self.assertIn("te toca", resultado.mensaje.lower())
            self.assertIn("sudo apt install -y blender", resultado.comando_ejecutado)

    def test_linux_apt_install_con_sudo(self):
        with mock.patch("sys.platform", "linux"), \
             mock.patch("shutil.which", lambda x: "/usr/bin/blender" if x == "blender" else ("/usr/bin/sudo" if x == "sudo" else "/usr/bin/apt")), \
             mock.patch("instalar_blender_nodo._obtener_version_blender", return_value="4.3.2"), \
             mock.patch("subprocess.run") as mrun:
            mrun.return_value = mock.Mock(returncode=0)
            resultado = IBN.instalar_blender("linux-apt")
            self.assertTrue(resultado.exito)
            self.assertIn("sudo apt install -y blender", resultado.comando_ejecutado)


class RegistrarCapacidadesNodo(unittest.TestCase):
    """Pruebas del registro de capacidades: merge, no replace (fix HGF1129Fb-d1)."""

    def test_registrar_merge_conserva_capacidades_existentes(self):
        """registrar_capacidades_nodo debe hacer merge, no reemplazar todo el registro."""
        with tempfile.TemporaryDirectory() as d:
            ruta_registro = os.path.join(d, "capacidades-nodos.json")
            # Registro previo con capacidades existentes
            registro_previo = {
                "nodo-test": {
                    "ram_libre_gb": 3.5,
                    "cpu_nucleos": 4,
                    "gpu": "none",
                    "ultima_actualizacion": "2026-11-29T10:00:00"
                }
            }
            with open(ruta_registro, "w", encoding="utf-8") as f:
                json.dump(registro_previo, f)

            # Registrar solo blender
            IBN.registrar_capacidades_nodo(
                nodo_id="nodo-test",
                blender_info={"version": "4.3.2", "ruta": "/usr/bin/blender", "motores": ["EEVEE", "CYCLES"]},
                ruta_registro=ruta_registro
            )

            with open(ruta_registro, "r", encoding="utf-8") as f:
                registro = json.load(f)

            # Verificar que las capacidades previas se conservan
            self.assertEqual(registro["nodo-test"]["ram_libre_gb"], 3.5)
            self.assertEqual(registro["nodo-test"]["cpu_nucleos"], 4)
            self.assertEqual(registro["nodo-test"]["gpu"], "none")
            # Verificar que se añadió blender
            self.assertIn("blender", registro["nodo-test"])
            self.assertEqual(registro["nodo-test"]["blender"]["version"], "4.3.2")
            self.assertEqual(registro["nodo-test"]["blender"]["ruta"], "/usr/bin/blender")
            self.assertEqual(registro["nodo-test"]["blender"]["motores"], ["EEVEE", "CYCLES"])

    def test_registrar_conserva_otros_nodos_y_sus_capacidades(self):
        """Registrar un nodo no debe borrar los demás nodos del registro."""
        with tempfile.TemporaryDirectory() as d:
            ruta_registro = os.path.join(d, "capacidades-nodos.json")
            registro_previo = {
                "mac": {"ram_libre_gb": 8.0, "cpu_nucleos": 8, "gpu": "metal"},
                "maggabox": {"ram_libre_gb": 3.0, "cpu_nucleos": 4, "es_maggabox": True},
            }
            with open(ruta_registro, "w", encoding="utf-8") as f:
                json.dump(registro_previo, f)

            IBN.registrar_capacidades_nodo(
                nodo_id="maggabox",
                blender_info={"version": "4.3.2", "ruta": "/usr/bin/blender", "motores": ["CYCLES"]},
                ruta_registro=ruta_registro
            )

            with open(ruta_registro, "r", encoding="utf-8") as f:
                registro = json.load(f)

            self.assertEqual(set(registro), {"mac", "maggabox"})
            self.assertEqual(registro["mac"], registro_previo["mac"])
            self.assertEqual(registro["maggabox"]["ram_libre_gb"], 3.0)
            self.assertTrue(registro["maggabox"]["es_maggabox"])
            self.assertEqual(registro["maggabox"]["blender"]["version"], "4.3.2")

    def test_registrar_crea_nuevo_nodo_si_no_existe(self):
        """Si el nodo no existe, lo crea con blender y campos por defecto."""
        with tempfile.TemporaryDirectory() as d:
            ruta_registro = os.path.join(d, "capacidades-nodos.json")
            IBN.registrar_capacidades_nodo(
                nodo_id="nuevo-nodo",
                blender_info={"version": "5.2.3", "ruta": "/Applications/Blender.app/Contents/MacOS/Blender", "motores": ["EEVEE", "CYCLES"]},
                ruta_registro=ruta_registro
            )

            with open(ruta_registro, "r", encoding="utf-8") as f:
                registro = json.load(f)

            self.assertIn("nuevo-nodo", registro)
            self.assertEqual(registro["nuevo-nodo"]["blender"]["version"], "5.2.3")
            # Debe tener timestamp de actualización
            self.assertIn("ultima_actualizacion", registro["nuevo-nodo"])

    def test_registrar_actualiza_blender_si_ya_existe(self):
        """Si blender ya está registrado, actualiza sus datos."""
        with tempfile.TemporaryDirectory() as d:
            ruta_registro = os.path.join(d, "capacidades-nodos.json")
            registro_previo = {
                "nodo-test": {
                    "ram_libre_gb": 3.5,
                    "blender": {"version": "4.0.0", "ruta": "/usr/bin/blender", "motores": ["CYCLES"]},
                    "ultima_actualizacion": "2026-11-28T10:00:00"
                }
            }
            with open(ruta_registro, "w", encoding="utf-8") as f:
                json.dump(registro_previo, f)

            IBN.registrar_capacidades_nodo(
                nodo_id="nodo-test",
                blender_info={"version": "4.3.2", "ruta": "/usr/bin/blender", "motores": ["EEVEE", "CYCLES"]},
                ruta_registro=ruta_registro
            )

            with open(ruta_registro, "r", encoding="utf-8") as f:
                registro = json.load(f)

            self.assertEqual(registro["nodo-test"]["blender"]["version"], "4.3.2")
            self.assertEqual(registro["nodo-test"]["blender"]["motores"], ["EEVEE", "CYCLES"])
            # Timestamp debe actualizarse
            self.assertNotEqual(registro["nodo-test"]["ultima_actualizacion"], "2026-11-28T10:00:00")


class SondaBlender(unittest.TestCase):
    """Pruebas de la sonda de Blender (versión y motores)."""

    def test_sonda_extrae_version_y_motores(self):
        with mock.patch("subprocess.run") as mrun:
            # Simular salida de blender -b -P script
            mrun.return_value = mock.Mock(
                stdout='{"version": "5.2.3", "motores": ["EEVEE", "CYCLES", "WORKBENCH"]}',
                returncode=0
            )
            info = IBN.sonda_blender("/fake/blender")
            self.assertEqual(info["version"], "5.2.3")
            self.assertEqual(set(info["motores"]), {"EEVEE", "CYCLES", "WORKBENCH"})


if __name__ == "__main__":
    unittest.main()