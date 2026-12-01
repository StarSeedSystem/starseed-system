# -*- coding: utf-8 -*-
"""Pruebas de instalar_blender_nodo.py (HGF1129Fb, parte 2).

Cubren la detección por plataforma (Mac: App Bundle o brew; Linux x86_64:
paquete de la distro o tarball oficial; Linux arm64: solo paquete de la
distro), la comprobación de librerías X/GL con ldd, la instalación sin sudo
(deja la orden exacta en «te toca») y la sonda de versión y motores.

La prueba de reparación demuestra que ``registrar_capacidades_nodo`` hace
MERGE: instalar Blender no borra ``ram_libre_gb``, ``cpu_nucleos``, ``gpu``,
``so`` ni el resto de capacidades del nodo, así que el nodo sigue siendo
seleccionable para repartir trabajos después.
"""
import json
import os
import sys
import tempfile
import unittest
from unittest import mock

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import instalar_blender_nodo as IBN  # noqa: E402


class DetectarBlender(unittest.TestCase):
    """Detección de Blender por plataforma y arquitectura."""

    def test_macos_app_bundle(self):
        with mock.patch.object(sys, "platform", "darwin"), \
             mock.patch("instalar_blender_nodo.os.path.exists",
                        side_effect=lambda p: p == "/Applications/Blender.app/Contents/MacOS/Blender"), \
             mock.patch("instalar_blender_nodo._obtener_version_blender", return_value="5.2.3"):
            ruta, version = IBN.detectar_blender()
        self.assertEqual(ruta, "/Applications/Blender.app/Contents/MacOS/Blender")
        self.assertEqual(version, "5.2.3")

    def test_macos_homebrew(self):
        with mock.patch.object(sys, "platform", "darwin"), \
             mock.patch("instalar_blender_nodo.os.path.exists", return_value=False), \
             mock.patch("instalar_blender_nodo.shutil.which",
                        side_effect=lambda x: "/opt/homebrew/bin/blender" if x == "blender" else None), \
             mock.patch("instalar_blender_nodo._obtener_version_blender", return_value="4.3.2"):
            ruta, version = IBN.detectar_blender()
        self.assertEqual(ruta, "/opt/homebrew/bin/blender")
        self.assertEqual(version, "4.3.2")

    def test_linux_paquete_de_la_distro(self):
        with mock.patch.object(sys, "platform", "linux"), \
             mock.patch("instalar_blender_nodo.platform.machine", return_value="x86_64"), \
             mock.patch("instalar_blender_nodo.shutil.which",
                        side_effect=lambda x: "/usr/bin/blender" if x == "blender" else None), \
             mock.patch("instalar_blender_nodo._obtener_version_blender", return_value="4.3.2"):
            ruta, version = IBN.detectar_blender()
        self.assertEqual(ruta, "/usr/bin/blender")
        self.assertEqual(version, "4.3.2")

    def test_linux_tarball_x86_64(self):
        with mock.patch.object(sys, "platform", "linux"), \
             mock.patch("instalar_blender_nodo.platform.machine", return_value="x86_64"), \
             mock.patch("instalar_blender_nodo.shutil.which", return_value=None), \
             mock.patch("instalar_blender_nodo.os.path.exists",
                        side_effect=lambda p: p == "/opt/blender/blender"), \
             mock.patch("instalar_blender_nodo._obtener_version_blender", return_value="5.2.3"):
            ruta, version = IBN.detectar_blender()
        self.assertEqual(ruta, "/opt/blender/blender")
        self.assertEqual(version, "5.2.3")

    def test_linux_arm64_no_busca_tarball_oficial(self):
        with mock.patch.object(sys, "platform", "linux"), \
             mock.patch("instalar_blender_nodo.platform.machine", return_value="aarch64"), \
             mock.patch("instalar_blender_nodo.shutil.which", return_value=None), \
             mock.patch("instalar_blender_nodo.os.path.exists", return_value=False):
            ruta, version = IBN.detectar_blender()
        self.assertIsNone(ruta)
        self.assertIsNone(version)


class ComprobarLibrerias(unittest.TestCase):
    """Comprobación de librerías X/GL con ldd."""

    def test_sin_faltantes(self):
        salida = "linux-vdso.so.1 (0x00007fff)\nlibGL.so.1 => /usr/lib/libGL.so.1\n"
        with mock.patch("instalar_blender_nodo.subprocess.run",
                        return_value=mock.Mock(returncode=0, stdout=salida)):
            ok, faltantes = IBN.comprobar_librerias("/usr/bin/blender")
        self.assertTrue(ok)
        self.assertEqual(faltantes, [])

    def test_con_faltantes(self):
        salida = "libGL.so.1 => not found\nlibX11.so.6 => not found\n"
        with mock.patch("instalar_blender_nodo.subprocess.run",
                        return_value=mock.Mock(returncode=0, stdout=salida)):
            ok, faltantes = IBN.comprobar_librerias("/usr/bin/blender")
        self.assertFalse(ok)
        self.assertIn("libGL.so.1", faltantes)
        self.assertIn("libX11.so.6", faltantes)

    def test_ldd_no_disponible(self):
        with mock.patch("instalar_blender_nodo.subprocess.run", side_effect=FileNotFoundError()):
            ok, faltantes = IBN.comprobar_librerias("/usr/bin/blender")
        self.assertFalse(ok)
        self.assertEqual(faltantes, ["ldd no disponible"])

    def test_ldd_falla_devuelve_motivo(self):
        with mock.patch("instalar_blender_nodo.subprocess.run",
                        return_value=mock.Mock(returncode=1, stdout="")):
            ok, faltantes = IBN.comprobar_librerias("/usr/bin/blender")
        self.assertFalse(ok)
        self.assertEqual(faltantes, ["ldd falló"])


class InstalacionBlender(unittest.TestCase):
    """Instalación sin sudo real: nunca se intenta y se deja la orden exacta."""

    def test_macos_brew_exito(self):
        with mock.patch.object(sys, "platform", "darwin"), \
             mock.patch("instalar_blender_nodo.subprocess.run", return_value=mock.Mock(returncode=0)), \
             mock.patch("instalar_blender_nodo._detectar_macos",
                        return_value=("/opt/homebrew/bin/blender", "5.2.3")):
            resultado = IBN.instalar_blender("macos-brew")
        self.assertTrue(resultado.exito)
        self.assertIn("brew install --cask blender", resultado.comando_ejecutado)

    def test_linux_apt_sin_sudo_deja_orden_exacta(self):
        with mock.patch.object(sys, "platform", "linux"), \
             mock.patch("instalar_blender_nodo.shutil.which", return_value=None):
            resultado = IBN.instalar_blender("linux-apt")
        self.assertFalse(resultado.exito)
        self.assertIn("te toca", resultado.mensaje.lower())
        self.assertEqual(resultado.comando_ejecutado, "sudo apt install -y blender")

    def test_linux_apt_con_sudo_instala(self):
        with mock.patch.object(sys, "platform", "linux"), \
             mock.patch("instalar_blender_nodo.shutil.which", return_value="/usr/bin/sudo"), \
             mock.patch("instalar_blender_nodo.subprocess.run", return_value=mock.Mock(returncode=0)), \
             mock.patch("instalar_blender_nodo._detectar_linux",
                        return_value=("/usr/bin/blender", "4.3.2")):
            resultado = IBN.instalar_blender("linux-apt")
        self.assertTrue(resultado.exito)
        self.assertEqual(resultado.version, "4.3.2")

    def test_linux_tarball_solo_x86_64(self):
        with mock.patch.object(sys, "platform", "linux"), \
             mock.patch("instalar_blender_nodo.platform.machine", return_value="aarch64"):
            resultado = IBN.instalar_blender("linux-tarball")
        self.assertFalse(resultado.exito)
        self.assertIn("solo disponible para x86_64", resultado.mensaje)


class SondaBlender(unittest.TestCase):
    """Sonda de versión y motores disponibles."""

    def test_version_y_motores(self):
        salida = json.dumps({"version": "5.2.3", "motores": ["EEVEE", "CYCLES", "WORKBENCH"]})
        with mock.patch("instalar_blender_nodo.subprocess.run",
                        return_value=mock.Mock(returncode=0, stdout=salida)):
            info = IBN.sonda_blender("/fake/blender")
        self.assertEqual(info["version"], "5.2.3")
        self.assertCountEqual(info["motores"], ["EEVEE", "CYCLES", "WORKBENCH"])

    def test_fallo_devuelve_valores_por_defecto(self):
        with mock.patch("instalar_blender_nodo.subprocess.run", side_effect=FileNotFoundError()):
            info = IBN.sonda_blender("/fake/blender")
        self.assertEqual(info, {"version": "desconocida", "motores": []})


class RegistrarCapacidadesNodo(unittest.TestCase):
    """Reparación HGF1129Fb: el registro hace MERGE, no reemplaza el nodo.

    El fallo original sustituía toda la entrada del nodo por ``blender`` y
    borraba ``ram_libre_gb`` y compañía, dejando el nodo inservible para la
    selección posterior de la malla. Estas pruebas fijan el comportamiento
    correcto.
    """

    def setUp(self):
        self._tmp = tempfile.TemporaryDirectory()
        self.ruta = os.path.join(self._tmp.name, "capacidades-nodos.json")

    def tearDown(self):
        self._tmp.cleanup()

    def _escribir(self, registro):
        with open(self.ruta, "w", encoding="utf-8") as f:
            json.dump(registro, f)

    def _leer(self):
        with open(self.ruta, "r", encoding="utf-8") as f:
            return json.load(f)

    def test_conserva_capacidades_previas_del_nodo(self):
        self._escribir({"maggabox": {
            "ram_libre_gb": 3.0,
            "cpu_nucleos": 4,
            "gpu": "ninguna",
            "so": "linux",
            "es_maggabox": True,
        }})
        IBN.registrar_capacidades_nodo(
            "maggabox",
            {"version": "4.3.2", "ruta": "/usr/bin/blender", "motores": ["CYCLES"]},
            self.ruta,
        )
        nodo = self._leer()["maggabox"]
        self.assertEqual(nodo["ram_libre_gb"], 3.0)
        self.assertEqual(nodo["cpu_nucleos"], 4)
        self.assertEqual(nodo["gpu"], "ninguna")
        self.assertEqual(nodo["so"], "linux")
        self.assertTrue(nodo["es_maggabox"])
        self.assertEqual(nodo["blender"]["version"], "4.3.2")
        self.assertEqual(nodo["blender"]["ruta"], "/usr/bin/blender")
        self.assertEqual(nodo["blender"]["motores"], ["CYCLES"])
        self.assertIn("fecha_registro", nodo["blender"])

    def test_no_borra_otros_nodos_del_registro(self):
        self._escribir({
            "mac": {"ram_libre_gb": 8.0, "so": "darwin"},
            "maggabox": {"ram_libre_gb": 3.0, "so": "linux"},
        })
        IBN.registrar_capacidades_nodo(
            "maggabox",
            {"version": "4.3.2", "ruta": "/usr/bin/blender", "motores": ["CYCLES"]},
            self.ruta,
        )
        registro = self._leer()
        self.assertEqual(registro["mac"], {"ram_libre_gb": 8.0, "so": "darwin"})
        self.assertIn("blender", registro["maggabox"])

    def test_nodo_nuevo_solo_registra_blender(self):
        IBN.registrar_capacidades_nodo(
            "a1",
            {"version": "5.2.3", "ruta": "/usr/bin/blender", "motores": ["CYCLES"]},
            self.ruta,
        )
        nodo = self._leer()["a1"]
        self.assertEqual(nodo["blender"]["version"], "5.2.3")
        self.assertNotIn("ram_libre_gb", nodo)
        self.assertIn("ultima_actualizacion", nodo)

    def test_actualizar_blender_conserva_ram(self):
        self._escribir({"nodo": {
            "ram_libre_gb": 16.0,
            "blender": {"version": "3.6.0", "ruta": "/old", "motores": ["CYCLES"]},
        }})
        IBN.registrar_capacidades_nodo(
            "nodo",
            {"version": "5.2.3", "ruta": "/new", "motores": ["CYCLES", "EEVEE"]},
            self.ruta,
        )
        nodo = self._leer()["nodo"]
        self.assertEqual(nodo["ram_libre_gb"], 16.0)
        self.assertEqual(nodo["blender"]["version"], "5.2.3")
        self.assertEqual(nodo["blender"]["ruta"], "/new")


class GuardarSonda(unittest.TestCase):
    """La sonda se guarda en ~/.starseed/blender-3d/sonda.json."""

    def test_crea_directorio_y_archivo(self):
        with tempfile.TemporaryDirectory() as d:
            ruta = os.path.join(d, "blender-3d", "sonda.json")
            info = {"version": "5.2.3", "motores": ["EEVEE", "CYCLES"]}
            IBN.guardar_sonda(info, ruta)
            self.assertTrue(os.path.exists(ruta))
            with open(ruta, "r", encoding="utf-8") as f:
                self.assertEqual(json.load(f), info)


class Main(unittest.TestCase):
    """Punto de entrada: registra capacidades y guarda la sonda."""

    def test_registra_y_guarda_cuando_hay_blender(self):
        with tempfile.TemporaryDirectory() as d, \
             mock.patch.object(sys, "argv", [
                 "instalar_blender_nodo.py", "--nodo-id", "nodo",
                 "--registro", os.path.join(d, "reg.json"),
                 "--sonda", os.path.join(d, "sonda.json"),
             ]), \
             mock.patch("instalar_blender_nodo.detectar_blender",
                        return_value=("/usr/bin/blender", "5.2.3")), \
             mock.patch("instalar_blender_nodo.comprobar_librerias", return_value=(True, [])), \
             mock.patch("instalar_blender_nodo.sonda_blender",
                        return_value={"version": "5.2.3", "motores": ["CYCLES"]}), \
             mock.patch("instalar_blender_nodo.registrar_capacidades_nodo") as mreg, \
             mock.patch("instalar_blender_nodo.guardar_sonda") as mguardar:
            self.assertEqual(IBN.main(), 0)
        mreg.assert_called_once()
        mguardar.assert_called_once()

    def test_falla_si_no_hay_blender(self):
        with mock.patch.object(sys, "argv", ["instalar_blender_nodo.py", "--nodo-id", "nodo"]), \
             mock.patch("instalar_blender_nodo.detectar_blender", return_value=(None, None)):
            self.assertEqual(IBN.main(), 1)


if __name__ == "__main__":
    unittest.main()
