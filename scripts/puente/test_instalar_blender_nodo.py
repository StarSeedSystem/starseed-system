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
        with mock.patch("sys.platform", "darwin"), \
             mock.patch("shutil.which", lambda x: "/opt/homebrew/bin/brew" if x == "brew" else None), \
             mock.patch("subprocess.run") as mrun:
            mrun.return_value = mock.Mock(returncode=0)
            resultado = IBN.instalar_blender("macos-brew")
            self.assertTrue(resultado.exito)
            self.assertIn("brew install", resultado.comando_ejecutado)

    def test_macos_brew_install_no_rompe_si_stdout_no_es_texto(self):
        """Regresión de la nube: un Mock sin stdout no debe tumbar la instalación."""
        with mock.patch("sys.platform", "darwin"), \
             mock.patch("shutil.which", lambda x: "/opt/homebrew/bin/brew"), \
             mock.patch("subprocess.run") as mrun:
            mrun.return_value = mock.Mock(returncode=0)
            resultado = IBN.instalar_blender("macos-brew")
            self.assertTrue(resultado.exito)
            self.assertIsNone(resultado.version)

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


class RobustezRegistro(unittest.TestCase):
    """Robustez del registro y la detección de versión (HGF1129Fc)."""

    def test_version_ignora_stdout_que_no_es_texto(self):
        """Un doble de prueba cuyo stdout no es str no debe romper la detección."""
        with mock.patch("subprocess.run") as mrun:
            # stdout queda como un Mock (no subscritable) si no se define
            mrun.return_value = mock.Mock(returncode=0)
            self.assertIsNone(IBN._obtener_version_blender("/fake/blender"))

    def test_registrar_con_ruta_sin_directorio(self):
        """ruta_registro sin directorio (solo nombre) no debe lanzar FileNotFoundError."""
        with tempfile.TemporaryDirectory() as d:
            previo = os.getcwd()
            os.chdir(d)
            try:
                IBN.registrar_capacidades_nodo(
                    nodo_id="nodo-suelto",
                    blender_info={"version": "5.2.3", "ruta": "/usr/bin/blender", "motores": ["CYCLES"]},
                    ruta_registro="capacidades.json"
                )
                with open("capacidades.json", "r", encoding="utf-8") as f:
                    registro = json.load(f)
                self.assertEqual(registro["nodo-suelto"]["blender"]["version"], "5.2.3")
            finally:
                os.chdir(previo)

    def test_registrar_conserva_otros_nodos(self):
        """Registrar un nodo no debe borrar las capacidades de los demás nodos."""
        with tempfile.TemporaryDirectory() as d:
            ruta_registro = os.path.join(d, "capacidades-nodos.json")
            with open(ruta_registro, "w", encoding="utf-8") as f:
                json.dump({"otro-nodo": {"ram_libre_gb": 16.0, "cpu_nucleos": 8}}, f)

            IBN.registrar_capacidades_nodo(
                nodo_id="nodo-nuevo",
                blender_info={"version": "4.3.2", "ruta": "/usr/bin/blender", "motores": ["CYCLES"]},
                ruta_registro=ruta_registro
            )

            with open(ruta_registro, "r", encoding="utf-8") as f:
                registro = json.load(f)
            self.assertEqual(registro["otro-nodo"]["ram_libre_gb"], 16.0)
            self.assertEqual(registro["otro-nodo"]["cpu_nucleos"], 8)
            self.assertIn("blender", registro["nodo-nuevo"])

    def test_registrar_no_reemplaza_entrada_nodo_completa(self):
        """Fix HGF1129Fb-d2: registrar_capacidades_nodo no debe reemplazar la entrada
        completa del nodo (borrando ram_libre_gb, cpu_nucleos, etc.), solo mergear blender."""
        with tempfile.TemporaryDirectory() as d:
            ruta_registro = os.path.join(d, "capacidades-nodos.json")
            # Nodo con capacidades completas previas
            registro_previo = {
                "nodo-produccion": {
                    "ram_libre_gb": 32.0,
                    "cpu_nucleos": 16,
                    "gpu": "nvidia-rtx-4090",
                    "so": "linux",
                    "blender": {"version": "4.0.0", "ruta": "/usr/bin/blender", "motores": ["CYCLES"]},
                    "ultima_actualizacion": "2026-11-20T10:00:00",
                    "etiquetas": ["render", "gpu"]
                }
            }
            with open(ruta_registro, "w", encoding="utf-8") as f:
                json.dump(registro_previo, f)

            # Actualizar solo blender (simula re-instalación o actualización)
            IBN.registrar_capacidades_nodo(
                nodo_id="nodo-produccion",
                blender_info={"version": "5.2.3", "ruta": "/opt/blender/blender", "motores": ["EEVEE", "CYCLES", "WORKBENCH"]},
                ruta_registro=ruta_registro
            )

            with open(ruta_registro, "r", encoding="utf-8") as f:
                registro = json.load(f)

            nodo = registro["nodo-produccion"]
            # Capacidades previas DEBEN conservarse
            self.assertEqual(nodo["ram_libre_gb"], 32.0, "ram_libre_gb no debe borrarse")
            self.assertEqual(nodo["cpu_nucleos"], 16, "cpu_nucleos no debe borrarse")
            self.assertEqual(nodo["gpu"], "nvidia-rtx-4090", "gpu no debe borrarse")
            self.assertEqual(nodo["so"], "linux", "so no debe borrarse")
            self.assertEqual(nodo["etiquetas"], ["render", "gpu"], "etiquetas no debe borrarse")
            # Blender DEBE actualizarse
            self.assertEqual(nodo["blender"]["version"], "5.2.3")
            self.assertEqual(nodo["blender"]["ruta"], "/opt/blender/blender")
            self.assertEqual(set(nodo["blender"]["motores"]), {"EEVEE", "CYCLES", "WORKBENCH"})
            # Timestamp debe actualizarse
            self.assertNotEqual(nodo["ultima_actualizacion"], "2026-11-20T10:00:00")


if __name__ == "__main__":
    unittest.main()