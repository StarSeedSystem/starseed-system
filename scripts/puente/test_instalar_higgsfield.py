#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""HGF1129H · pruebas de instalar_higgsfield sin red ni créditos.

El binario y los checksums son falsos (tar.gz y JSON en directorios temporales);
la guardia es un archivo de texto. Nada sale del tmp y ninguna generación se
ejecuta: solo se comprueba el contrato de instalación.
"""
import hashlib
import io
import json
import os
import shutil
import sys
import tarfile
import tempfile
import unittest
from pathlib import Path

DIR = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, DIR)
import instalar_higgsfield as H  # noqa: E402

SHA = "a" * 64


def _tar_con_binario(ruta, contenido=b"#!/bin/sh\necho higgsfield\n"):
    with tarfile.open(ruta, "w:gz") as tar:
        info = tarfile.TarInfo("hf/higgsfield")
        info.size = len(contenido)
        info.mode = 0o755
        tar.addfile(info, io.BytesIO(contenido))


class Nombres(unittest.TestCase):
    def test_seis_plataformas_y_url_por_version(self):
        for so in ("macos", "linux", "windows"):
            for arch in ("x64", "arm64"):
                nombre = H.nombre_binario("1.2.2", so, arch)
                self.assertEqual(nombre, "hf_1.2.2_%s_%s.tar.gz" % (so, arch))
                self.assertIn("/v1.2.2/" + nombre, H.url_binario("1.2.2", so, arch))
        self.assertIn("@higgsfield/cli@1.2.2/checksums.json", H.url_checksums("1.2.2"))

    def test_normaliza_y_rechaza_plataformas(self):
        self.assertEqual(H.normalizar_plataforma("darwin", "arm64"), ("macos", "arm64"))
        self.assertEqual(H.normalizar_plataforma("linux", "aarch64"), ("linux", "arm64"))
        with self.assertRaises(SystemExit):
            H.normalizar_plataforma("plan9", "x64")


class Checksums(unittest.TestCase):
    def test_dict_plano_anidado_y_lista(self):
        nombre = "hf_1.2.2_linux_x64.tar.gz"
        self.assertEqual(H.sha_de_checksums({nombre: SHA}, nombre), SHA)
        self.assertEqual(H.sha_de_checksums({"files": {nombre: {"sha256": SHA}}}, nombre), SHA)
        self.assertEqual(H.sha_de_checksums([{"name": nombre, "sha256": SHA}], nombre), SHA)
        self.assertIsNone(H.sha_de_checksums({"otro": SHA}, nombre))

    def test_sha256_de_archivo(self):
        with tempfile.NamedTemporaryFile() as f:
            f.write(b"hola")
            f.flush()
            self.assertEqual(H.sha256_de_archivo(f.name), hashlib.sha256(b"hola").hexdigest())


class Tunel(unittest.TestCase):
    def test_receta_y_pasos(self):
        receta = H.receta_tunel("a1.example", usuario="maggasukha")
        self.assertIn("ssh", receta)
        self.assertIn("8765:localhost:8765", receta)
        self.assertIn("maggasukha@a1.example", receta)
        pasos = " | ".join(H.pasos_login("a1.example"))
        self.assertIn("auth login", pasos)
        self.assertIn("workspace set", pasos)


class Instalacion(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.home = Path(self.tmp.name) / "home"
        self.repo = Path(self.tmp.name) / "repo"
        (self.repo / "deploy" / "nodo").mkdir(parents=True)
        (self.repo / "deploy" / "nodo" / "higgsfield-guardia.sh").write_text(
            "#!/usr/bin/env bash\necho guardia\n", encoding="utf-8")
        self.tar = Path(self.tmp.name) / "hf_1.2.2_linux_x64.tar.gz"
        _tar_con_binario(self.tar)
        self.checks = Path(self.tmp.name) / "checksums.json"
        self.checks.write_text(
            json.dumps({"hf_1.2.2_linux_x64.tar.gz": H.sha256_de_archivo(str(self.tar))}),
            encoding="utf-8")
        self.fuente = Path(self.tmp.name) / "origen"
        self.fuente.mkdir()
        (self.fuente / "proyectos.json").write_text('{"p": 1}', encoding="utf-8")
        (self.fuente / "cuenta.json").write_text('{"creditos_mes": 1000}', encoding="utf-8")
        (self.fuente / "credenciales.json").write_text('{"token": "NO"}', encoding="utf-8")

    def _descargar(self, url, destino):
        shutil.copyfile(self.checks if "checksums.json" in url else self.tar, destino)

    def _instalar(self, **extra):
        return H.instalar(home=str(self.home), repo=str(self.repo), so="linux", arch="x64",
                          host="a1.example", desde=str(self.fuente),
                          descargar=self._descargar, log=lambda *_: None, **extra)

    def test_instala_binario_guardia_y_datos_sin_credenciales(self):
        r = self._instalar()
        cli = self.home / ".local" / "bin" / "higgsfield-cli"
        guardia = self.home / ".local" / "bin" / "higgsfield"
        datos = self.home / ".starseed" / "produccion" / "higgsfield"
        self.assertTrue(r["ok"])
        self.assertEqual(cli.stat().st_mode & 0o777, 0o755)
        self.assertIn("guardia", guardia.read_text(encoding="utf-8"))
        self.assertEqual((datos / "proyectos.json").read_text(encoding="utf-8"), '{"p": 1}')
        self.assertTrue((datos / "cuenta.json").exists())
        self.assertFalse((datos / "credenciales.json").exists())
        self.assertTrue((self.home / ".local" / "bin" / "higgsfield.real").is_symlink())
        self.assertIn("8765", r["tunel"])
        self.assertIn("auth login", r["login"])
        self.assertIn("workspace set", r["login"])
        receta = self.home / ".local" / "bin" / "hf-login-remoto.sh"
        self.assertTrue(receta.exists())
        self.assertIn("8765", receta.read_text(encoding="utf-8"))

    def test_sha_incorrecto_no_escribe_binario(self):
        self.checks.write_text(
            json.dumps({"hf_1.2.2_linux_x64.tar.gz": "b" * 64}), encoding="utf-8")
        with self.assertRaises(SystemExit):
            self._instalar()
        self.assertFalse((self.home / ".local" / "bin" / "higgsfield-cli").exists())


if __name__ == "__main__":
    unittest.main()
