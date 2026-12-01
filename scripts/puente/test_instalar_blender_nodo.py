# -*- coding: utf-8 -*-
"""Pruebas de instalar_blender_nodo.py (HGF1129Fb-d2).

Cubre la detección de Blender por plataforma, la comprobación de librerías X/GL,
la instalación sin sudo («te toca»), la sonda de versión/motores y el registro
de capacidades. La prueba de regresión del punto 1 de la reparación demuestra
que registrar Blender hace MERGE y no borra el resto de capacidades del nodo.
Sin red ni Blender real: todo se sustituye por dobles.
"""
import json
import os
import sys
import tempfile
import unittest
from unittest import mock

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import instalar_blender_nodo as IBN  # noqa: E402


def _ejecutable(rutas):
    """Doble de shutil.which: devuelve la primera ruta conocida pedida."""
    return lambda nombre: rutas.get(nombre)


class DeteccionBlender(unittest.TestCase):
    """Detección de Blender según la plataforma y su versión."""

    def test_macos_encuentra_app_bundle(self):
        ruta_app = "/Applications/Blender.app/Contents/MacOS/Blender"
        with mock.patch.object(sys, "platform", "darwin"), \
             mock.patch("os.path.exists", lambda ruta: ruta == ruta_app), \
             mock.patch.object(IBN, "_obtener_version_blender", return_value="5.2.3"):
            ruta, version = IBN.detectar_blender()
        self.assertEqual(ruta, ruta_app)
        self.assertEqual(version, "5.2.3")

    def test_macos_cae_a_homebrew(self):
        with mock.patch.object(sys, "platform", "darwin"), \
             mock.patch("os.path.exists", lambda ruta: False), \
             mock.patch("shutil.which", _ejecutable({"blender": "/opt/homebrew/bin/blender"})), \
             mock.patch.object(IBN, "_obtener_version_blender", return_value="5.2.3"):
            ruta, version = IBN.detectar_blender()
        self.assertEqual(ruta, "/opt/homebrew/bin/blender")
        self.assertEqual(version, "5.2.3")

    def test_linux_x86_64_usa_paquete_de_la_distro(self):
        with mock.patch.object(sys, "platform", "linux"), \
             mock.patch("platform.machine", lambda: "x86_64"), \
             mock.patch("shutil.which", _ejecutable({"blender": "/usr/bin/blender"})), \
             mock.patch.object(IBN, "_obtener_version_blender", return_value="4.3.2"):
            ruta, version = IBN.detectar_blender()
        self.assertEqual(ruta, "/usr/bin/blender")
        self.assertEqual(version, "4.3.2")

    def test_linux_x86_64_encuentra_tarball_oficial(self):
        ruta_tarball = "/opt/blender/blender"
        with mock.patch.object(sys, "platform", "linux"), \
             mock.patch("platform.machine", lambda: "x86_64"), \
             mock.patch("shutil.which", _ejecutable({})), \
             mock.patch("os.path.exists", lambda ruta: ruta == ruta_tarball), \
             mock.patch.object(IBN, "_obtener_version_blender", return_value="5.2.3"):
            ruta, version = IBN.detectar_blender()
        self.assertEqual(ruta, ruta_tarball)
        self.assertEqual(version, "5.2.3")

    def test_linux_arm64_ignora_tarball_no_oficial(self):
        """En arm64 no hay tarball oficial, aunque exista una ruta parecida."""
        with mock.patch.object(sys, "platform", "linux"), \
             mock.patch("platform.machine", lambda: "aarch64"), \
             mock.patch("shutil.which", _ejecutable({})), \
             mock.patch("os.path.exists", lambda ruta: True), \
             mock.patch.object(IBN, "_obtener_version_blender", return_value="5.2.3") as mversion, \
             mock.patch("subprocess.run") as mrun:
            ruta, version = IBN.detectar_blender()
        self.assertIsNone(ruta)
        self.assertIsNone(version)
        mversion.assert_not_called()
        mrun.assert_not_called()

    def test_sin_blender_devuelve_none(self):
        with mock.patch.object(sys, "platform", "linux"), \
             mock.patch("platform.machine", lambda: "x86_64"), \
             mock.patch("shutil.which", _ejecutable({})), \
             mock.patch("os.path.exists", lambda ruta: False):
            ruta, version = IBN.detectar_blender()
        self.assertIsNone(ruta)
        self.assertIsNone(version)


class LibreriasXGL(unittest.TestCase):
    """Comprobación de dependencias X/GL con ldd."""

    def test_ldd_sin_faltantes(self):
        with mock.patch("subprocess.run") as mrun:
            mrun.return_value = mock.Mock(
                returncode=0,
                stdout="linux-vdso.so.1\nlibGL.so.1 => /usr/lib/libGL.so.1\n",
            )
            ok, faltantes = IBN.comprobar_librerias("/usr/bin/blender")
        self.assertTrue(ok)
        self.assertEqual(faltantes, [])

    def test_ldd_detecta_faltantes(self):
        with mock.patch("subprocess.run") as mrun:
            mrun.return_value = mock.Mock(
                returncode=0,
                stdout="libGL.so.1 => not found\nlibX11.so.6 => not found\n",
            )
            ok, faltantes = IBN.comprobar_librerias("/usr/bin/blender")
        self.assertFalse(ok)
        self.assertIn("libGL.so.1", faltantes)
        self.assertIn("libX11.so.6", faltantes)

    def test_ldd_no_disponible(self):
        with mock.patch("subprocess.run", side_effect=FileNotFoundError()):
            ok, faltantes = IBN.comprobar_librerias("/usr/bin/blender")
        self.assertFalse(ok)
        self.assertEqual(faltantes, ["ldd no disponible"])


class InstalacionBlender(unittest.TestCase):
    """Instalación por método, siempre con binarios falsos y sin sudo real."""

    def test_linux_apt_sin_sudo_deja_te_toca_y_no_intenta(self):
        """Sin sudo NO se intenta: se deja la orden exacta de una línea."""
        with mock.patch.object(sys, "platform", "linux"), \
             mock.patch("shutil.which", _ejecutable({})), \
             mock.patch("subprocess.run") as mrun:
            resultado = IBN.instalar_blender("linux-apt")
        self.assertFalse(resultado.exito)
        self.assertIn("te toca", resultado.mensaje.lower())
        self.assertEqual(resultado.comando_ejecutado, "sudo apt install -y blender")
        mrun.assert_not_called()

    def test_linux_apt_con_sudo_instala(self):
        which = _ejecutable({"sudo": "/usr/bin/sudo", "blender": "/usr/bin/blender"})
        with mock.patch.object(sys, "platform", "linux"), \
             mock.patch("shutil.which", which), \
             mock.patch.object(IBN, "_obtener_version_blender", return_value="4.3.2"), \
             mock.patch("subprocess.run") as mrun:
            mrun.return_value = mock.Mock(returncode=0)
            resultado = IBN.instalar_blender("linux-apt")
        self.assertTrue(resultado.exito)
        self.assertEqual(resultado.version, "4.3.2")
        self.assertIn("sudo apt install -y blender", resultado.comando_ejecutado)

    def test_macos_brew_instala(self):
        with mock.patch.object(sys, "platform", "darwin"), \
             mock.patch("subprocess.run") as mrun, \
             mock.patch.object(IBN, "_detectar_macos", return_value=("/opt/homebrew/bin/blender", "5.2.3")):
            mrun.return_value = mock.Mock(returncode=0)
            resultado = IBN.instalar_blender("macos-brew")
        self.assertTrue(resultado.exito)
        self.assertIn("brew install --cask blender", resultado.comando_ejecutado)

    def test_tarball_no_soportado_en_arm64(self):
        with mock.patch("platform.machine", lambda: "aarch64"):
            resultado = IBN.instalar_blender("linux-tarball")
        self.assertFalse(resultado.exito)
        self.assertIn("x86_64", resultado.mensaje)

    def test_metodo_desconocido_no_instala(self):
        resultado = IBN.instalar_blender("metodo-inventado")
        self.assertFalse(resultado.exito)


class SondaBlender(unittest.TestCase):
    """Sonda de versión y motores que se guarda en sonda.json."""

    def test_sonda_extrae_version_y_motores(self):
        with mock.patch("subprocess.run") as mrun:
            mrun.return_value = mock.Mock(
                returncode=0,
                stdout='{"version": "5.2.3", "motores": ["EEVEE", "CYCLES", "WORKBENCH"]}',
            )
            info = IBN.sonda_blender("/fake/blender")
        self.assertEqual(info["version"], "5.2.3")
        self.assertEqual(set(info["motores"]), {"EEVEE", "CYCLES", "WORKBENCH"})

    def test_sonda_caida_devuelve_valores_seguros(self):
        with mock.patch("subprocess.run", side_effect=FileNotFoundError()):
            info = IBN.sonda_blender("/no/existe/blender")
        self.assertEqual(info["version"], "desconocida")
        self.assertEqual(info["motores"], [])

    def test_guardar_sonda_crea_directorio_y_escribe(self):
        with tempfile.TemporaryDirectory() as d:
            ruta = os.path.join(d, "blender-3d", "sonda.json")
            info = {"version": "5.2.3", "motores": ["CYCLES"]}
            IBN.guardar_sonda(info, ruta)
            self.assertTrue(os.path.exists(ruta))
            with open(ruta, "r", encoding="utf-8") as f:
                self.assertEqual(json.load(f)["version"], "5.2.3")


class RegistroCapacidadesMerge(unittest.TestCase):
    """Reparación del punto 1: registrar Blender hace MERGE, no reemplaza el nodo.

    El fallo original escribía solo la sección `blender` en el nodo y borraba
    capacidades como `ram_libre_gb`, `cpu_nucleos` o `disco_libre_gb`, dejando al
    nodo inutilizable para la selección posterior. Estas pruebas fallan si el
    registro vuelve a reemplazar en vez de fusionar.
    """

    def _leer(self, ruta):
        with open(ruta, "r", encoding="utf-8") as f:
            return json.load(f)

    def test_merge_conserva_capacidades_existentes_del_nodo(self):
        with tempfile.TemporaryDirectory() as d:
            ruta = os.path.join(d, "capacidades-nodos.json")
            previo = {
                "nodo-maggabox": {
                    "ram_libre_gb": 3.0,
                    "cpu_nucleos": 4,
                    "disco_libre_gb": 390.0,
                    "gpu": "none",
                    "so": "linux",
                    "almacen": ["~/StarSeed-almacen/pesados"],
                    "capas": ["needle@1.2"],
                    "ultima_actualizacion": "2026-11-29T10:00:00",
                }
            }
            with open(ruta, "w", encoding="utf-8") as f:
                json.dump(previo, f)

            IBN.registrar_capacidades_nodo(
                nodo_id="nodo-maggabox",
                blender_info={"version": "4.3.2", "ruta": "/usr/bin/blender", "motores": ["CYCLES"]},
                ruta_registro=ruta,
            )

            nodo = self._leer(ruta)["nodo-maggabox"]
            self.assertEqual(nodo["ram_libre_gb"], 3.0)
            self.assertEqual(nodo["cpu_nucleos"], 4)
            self.assertEqual(nodo["disco_libre_gb"], 390.0)
            self.assertEqual(nodo["gpu"], "none")
            self.assertEqual(nodo["so"], "linux")
            self.assertEqual(nodo["almacen"], ["~/StarSeed-almacen/pesados"])
            self.assertEqual(nodo["capas"], ["needle@1.2"])
            self.assertEqual(nodo["blender"]["version"], "4.3.2")
            self.assertEqual(nodo["blender"]["motores"], ["CYCLES"])

    def test_merge_no_borra_otros_nodos_del_registro(self):
        with tempfile.TemporaryDirectory() as d:
            ruta = os.path.join(d, "capacidades-nodos.json")
            previo = {
                "mac-local": {"ram_libre_gb": 8.0, "blender": {"version": "5.2.3"}},
                "maggabox": {"ram_libre_gb": 3.0, "cpu_nucleos": 4},
            }
            with open(ruta, "w", encoding="utf-8") as f:
                json.dump(previo, f)

            IBN.registrar_capacidades_nodo(
                nodo_id="maggabox",
                blender_info={"version": "4.3.2", "ruta": "/usr/bin/blender", "motores": ["CYCLES"]},
                ruta_registro=ruta,
            )

            registro = self._leer(ruta)
            self.assertIn("mac-local", registro)
            self.assertEqual(registro["mac-local"]["ram_libre_gb"], 8.0)
            self.assertEqual(registro["maggabox"]["ram_libre_gb"], 3.0)
            self.assertEqual(registro["maggabox"]["blender"]["version"], "4.3.2")

    def test_nodo_nuevo_se_crea_con_blender(self):
        with tempfile.TemporaryDirectory() as d:
            ruta = os.path.join(d, "capacidades-nodos.json")
            IBN.registrar_capacidades_nodo(
                nodo_id="nodo-nuevo",
                blender_info={"version": "5.2.3", "ruta": "/usr/bin/blender", "motores": ["EEVEE"]},
                ruta_registro=ruta,
            )
            nodo = self._leer(ruta)["nodo-nuevo"]
            self.assertEqual(nodo["blender"]["version"], "5.2.3")
            self.assertIn("ultima_actualizacion", nodo)

    def test_registrar_actualiza_blender_sin_perder_lo_demas(self):
        with tempfile.TemporaryDirectory() as d:
            ruta = os.path.join(d, "capacidades-nodos.json")
            previo = {
                "nodo-1": {
                    "ram_libre_gb": 16.0,
                    "blender": {"version": "4.0.0", "ruta": "/viejo", "motores": ["CYCLES"]},
                    "ultima_actualizacion": "2026-11-28T10:00:00",
                }
            }
            with open(ruta, "w", encoding="utf-8") as f:
                json.dump(previo, f)

            IBN.registrar_capacidades_nodo(
                nodo_id="nodo-1",
                blender_info={"version": "5.2.3", "ruta": "/nuevo", "motores": ["EEVEE", "CYCLES"]},
                ruta_registro=ruta,
            )

            nodo = self._leer(ruta)["nodo-1"]
            self.assertEqual(nodo["ram_libre_gb"], 16.0)
            self.assertEqual(nodo["blender"]["version"], "5.2.3")
            self.assertEqual(nodo["blender"]["ruta"], "/nuevo")
            self.assertNotEqual(nodo["ultima_actualizacion"], "2026-11-28T10:00:00")

    def test_registro_corrupto_se_rehace(self):
        with tempfile.TemporaryDirectory() as d:
            ruta = os.path.join(d, "capacidades-nodos.json")
            with open(ruta, "w", encoding="utf-8") as f:
                f.write("{ esto no es json }")

            IBN.registrar_capacidades_nodo(
                nodo_id="nodo-1",
                blender_info={"version": "5.2.3", "ruta": "/x", "motores": []},
                ruta_registro=ruta,
            )
            self.assertIn("nodo-1", self._leer(ruta))


if __name__ == "__main__":
    unittest.main()
