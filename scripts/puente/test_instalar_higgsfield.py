#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Pruebas sin red de instalar_higgsfield.py (HGF1129H).

La descarga, el sha256 y el tar.gz se inyectan: nada sale a la red, no se gasta
un crédito y no se ejecuta `generate create`. Todo lo que escribe va a un
directorio temporal.
"""
import io
import os
import shutil
import sys
import tarfile
import tempfile
import unittest
from pathlib import Path

DIRECTORIO = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, DIRECTORIO)
import instalar_higgsfield as I  # noqa: E402


class Nombres(unittest.TestCase):
    def test_las_seis_plataformas_y_sus_sha(self):
        esperado = {
            ("mac", "x64"): "hf_1.2.2_darwin_amd64.tar.gz",
            ("mac", "arm64"): "hf_1.2.2_darwin_arm64.tar.gz",
            ("linux", "x64"): "hf_1.2.2_linux_amd64.tar.gz",
            ("linux", "arm64"): "hf_1.2.2_linux_arm64.tar.gz",
            ("windows", "x64"): "hf_1.2.2_windows_amd64.tar.gz",
            ("windows", "arm64"): "hf_1.2.2_windows_arm64.tar.gz",
        }
        for (sistema, arch), archivo in esperado.items():
            self.assertEqual(I.archivo_de(sistema=sistema, arch=arch), archivo)
            self.assertEqual(len(I.sha_esperado(archivo)), 64)

    def test_sistema_o_arquitectura_no_soportados(self):
        with self.assertRaises(ValueError):
            I.archivo_de(sistema="android", arch="x64")
        with self.assertRaises(ValueError):
            I.archivo_de(sistema="linux", arch="riscv")
        with self.assertRaises(ValueError):
            I.sha_esperado("hf_1.2.2_plan9_amd64.tar.gz")

    def test_url_oficial_del_release(self):
        self.assertEqual(
            I.url_de("1.2.2", "hf_1.2.2_linux_amd64.tar.gz"),
            "https://github.com/higgsfield-ai/cli/releases/download/v1.2.2/hf_1.2.2_linux_amd64.tar.gz",
        )


class Descarga(unittest.TestCase):
    def test_verificar_acepta_la_huella_y_rechaza_otra(self):
        with tempfile.TemporaryDirectory() as tmp:
            ruta = os.path.join(tmp, "archivo")
            Path(ruta).write_bytes(b"contenido")
            buena = I.sha256_de(ruta)
            self.assertTrue(I.verificar(ruta, buena))
            self.assertFalse(I.verificar(ruta, "0" * 64))

    def test_extrae_hf_del_tar_sin_rutas_de_escape(self):
        with tempfile.TemporaryDirectory() as tmp:
            archivo = os.path.join(tmp, "hf.tar.gz")
            with tarfile.open(archivo, "w:gz") as tar:
                info = tarfile.TarInfo("hf")
                info.size = len(b"binario hf")
                info.mode = 0o644
                tar.addfile(info, io.BytesIO(b"binario hf"))
            destino = os.path.join(tmp, "bin", "higgsfield-cli")
            I.extraer_binario(archivo, destino)
            self.assertEqual(Path(destino).read_bytes(), b"binario hf")
            self.assertEqual(os.stat(destino).st_mode & 0o777, 0o755)


class Instalacion(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.raiz = Path(self.tmp.name)
        self.binario = self.raiz / "bin" / "higgsfield-cli"
        self.enlace_real = self.raiz / "bin" / "higgsfield.real"
        self.guardia = self.raiz / "bin" / "higgsfield"
        self.receta = self.raiz / "bin" / "hf-login-remoto.sh"
        self.tar = self.raiz / "hf_1.2.2_linux_amd64.tar.gz"
        self._tar_con_hf(self.tar)
        self.guardia_fuente = self.raiz / "guardia.sh"
        self.guardia_fuente.write_text("#!/usr/bin/env bash\necho guardia\n", encoding="utf-8")
        self.datos_origen = self.raiz / "origen"
        self.datos_origen.mkdir()
        (self.datos_origen / "proyectos.json").write_text('{"p": 1}', encoding="utf-8")
        (self.datos_origen / "cuenta.json").write_text('{"plan": "plus"}', encoding="utf-8")
        for prohibido in ("credenciales.json", "auth.json", ".env", "token.txt"):
            (self.datos_origen / prohibido).write_text("secreto", encoding="utf-8")
        self.datos_destino = self.raiz / "datos"

    def _tar_con_hf(self, ruta, contenido=b"binario hf"):
        with tarfile.open(ruta, "w:gz") as tar:
            info = tarfile.TarInfo("hf")
            info.size = len(contenido)
            tar.addfile(info, io.BytesIO(contenido))

    def _descargar(self, url, destino):
        self.url_vista = url
        shutil.copyfile(self.tar, destino)

    def _instalar(self, **cambios):
        datos = {
            "sistema": "linux",
            "arch": "x64",
            "binario": self.binario,
            "enlace_real": self.enlace_real,
            "guardia": self.guardia,
            "receta": self.receta,
            "guardia_fuente": self.guardia_fuente,
            "datos_origen": self.datos_origen,
            "datos_destino": self.datos_destino,
            "descargar": self._descargar,
            "sha": lambda _ruta: I.sha_esperado("hf_1.2.2_linux_amd64.tar.gz"),
        }
        datos.update(cambios)
        return I.instalar(**datos)

    def test_plan_no_descarga_ni_escribe(self):
        llamadas = []
        resultado = self._instalar(descargar=lambda *args: llamadas.append(args), solo_plan=True)
        self.assertEqual(llamadas, [])
        self.assertFalse(self.binario.exists() or self.guardia.exists() or self.receta.exists())
        self.assertEqual(resultado["archivo"], "hf_1.2.2_linux_amd64.tar.gz")
        self.assertEqual(resultado["binario"], str(self.binario))
        self.assertEqual(resultado["guardia"], str(self.guardia))
        self.assertIn("hf-login-remoto.sh", resultado["login"])

    def test_instala_binario_y_guardia_sin_sudo(self):
        resultado = self._instalar()
        self.assertEqual(self.url_vista, I.url_de("1.2.2", "hf_1.2.2_linux_amd64.tar.gz"))
        self.assertEqual(self.binario.read_bytes(), b"binario hf")
        self.assertEqual(os.stat(self.binario).st_mode & 0o777, 0o755)
        self.assertEqual(self.enlace_real.resolve(), self.binario.resolve())
        self.assertEqual(self.guardia.read_text(encoding="utf-8"), self.guardia_fuente.read_text(encoding="utf-8"))
        self.assertEqual(os.stat(self.guardia).st_mode & 0o777, 0o755)
        receta = self.receta.read_text(encoding="utf-8")
        self.assertIn("ssh -N -L", receta)
        self.assertIn("higgsfield auth login", receta)
        self.assertIn("8765", receta)
        self.assertNotIn("generate create", receta)
        self.assertNotIn("HIGGSFIELD_API_KEY", receta)
        self.assertEqual(os.stat(self.receta).st_mode & 0o777, 0o755)
        self.assertEqual(resultado["datos_copiados"], ["proyectos.json", "cuenta.json"])

    def test_sha_malo_aborta_antes_de_instalar(self):
        with self.assertRaises(SystemExit):
            self._instalar(sha=lambda _ruta: "0" * 64)
        self.assertFalse(self.binario.exists())
        self.assertFalse(self.enlace_real.exists())
        self.assertFalse(self.guardia.exists())
        self.assertFalse(self.receta.exists())

    def test_copia_solo_proyectos_y_cuenta(self):
        self._instalar()
        nombres = sorted(p.name for p in self.datos_destino.iterdir())
        self.assertEqual(nombres, ["cuenta.json", "proyectos.json"])
        self.assertFalse((self.datos_destino / "credenciales.json").exists())
        self.assertFalse((self.datos_destino / ".env").exists())

    def test_receta_de_login_es_paso_de_maggasukha(self):
        receta = I.receta_login()
        self.assertIn("hf-login-remoto.sh", receta)
        self.assertIn("ssh -N -L 8765", receta)
        self.assertIn("higgsfield auth login", receta)
        self.assertIn("higgsfield workspace set", receta)
        self.assertIn("Maggasukha", receta)
        self.assertNotIn("generate create", receta)
        self.assertNotIn("HIGGSFIELD_API_KEY", receta)


if __name__ == "__main__":
    unittest.main()
