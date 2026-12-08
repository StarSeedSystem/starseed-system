#!/usr/bin/env python3
"""Pruebas para CLR1201N: Cloudroom debe usar proyectos de nube (source = folder en la nube).

El error medido el 01-12:
  HTTP 400: Cloud supports new Codex, Pi, Cursor, fx, opencode, Hermes Agent, Devin, Droid,
  Kimi Code, Antigravity, OpenClaw, Agent Zero and Claude Code threads in a cloud folder.
  Forks, scheduling and native machine targets are not supported.

--machine cloud exige un proyecto cuya fuente sea una carpeta en la nube (S3, etc.).
Los proyectos con fuente local (path = raíz del repo) NO funcionan.
"""
import json
import os
import sys
import tempfile
import unittest
from contextlib import nullcontext
from unittest import mock

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import cloudroom_lanzar as C


AHORA = 1_800_000_000.0


class Hecho:
    def __init__(self, returncode=0, out="", err=""):
        self.returncode, self.stdout, self.stderr = returncode, out, err


class ProyectoNube(unittest.TestCase):
    def test_proyecto_local_no_funciona_con_cloud_machine(self):
        """Un proyecto con source local NO es válido para --machine cloud."""
        lista = [
            {"id": "local_proj", "sources": [{"path": "/Users/alex/Documents/starseed-os-main"}]},
            {"id": "otro", "sources": [{"path": "/x/otro"}]}
        ]
        self.assertEqual(C.proyecto_del_repo(lista, "/Users/alex/Documents/starseed-os-main"), "")

    def test_proyecto_nube_con_source_en_s3_es_valido(self):
        """Un proyecto con source en S3 es válido para --machine cloud."""
        lista = [
            {"id": "cloud_proj", "sources": [{"path": "s3://bucket/starseed-cloud"}]},
            {"id": "local_proj", "sources": [{"path": "/Users/alex/Documents/starseed-os-main"}]}
        ]
        self.assertEqual(C.proyecto_del_repo(lista, "/Users/alex/Documents/starseed-os-main"), "cloud_proj")

    def test_proyecto_nube_con_source_en_cloud_storage_es_valido(self):
        """Un proyecto con source en Google Cloud Storage es válido."""
        lista = [
            {"id": "gcs_proj", "sources": [{"path": "gs://starseed-cloud-folder"}]}
        ]
        self.assertEqual(C.proyecto_del_repo(lista, "/any/path"), "gcs_proj")

    def test_proyecto_sin_fuentes_cloud_devuelve_vacio(self):
        """Si ningún proyecto tiene source en la nube, devuelve vacío."""
        lista = [
            {"id": "proj_a", "sources": [{"path": "/local/path"}]},
            {"id": "proj_b", "sources": []}
        ]
        self.assertEqual(C.proyecto_del_repo(lista, "/local/path"), "")

    def test_proyecto_nube_prioriza_la_primera_cloud(self):
        """Si hay varios proyectos de nube, devuelve el primero válido."""
        lista = [
            {"id": "nube_a", "sources": [{"path": "s3://bucket/a"}]},
            {"id": "nube_b", "sources": [{"path": "s3://bucket/b"}]},
            {"id": "local", "sources": [{"path": "/local"}]}
        ]
        self.assertEqual(C.proyecto_del_repo(lista, "/local"), "nube_a")

    def test_proyecto_con_sources_anidados(self):
        """Los sources pueden estar anidados en 'data'."""
        lista = [
            {"id": "cloud_proj", "data": {"sources": [{"path": "s3://bucket/cloud"}]}}
        ]
        self.assertEqual(C.proyecto_del_repo(lista, "/any"), "cloud_proj")

    def test_sin_proyectos_sino_error(self):
        """Si no hay proyectos, devuelve vacío (el CLI guardaría el error completo)."""
        self.assertEqual(C.proyecto_del_repo([], "/any"), "")
        self.assertEqual(C.proyecto_del_repo(None, "/any"), "")
        self.assertEqual(C.proyecto_del_repo({}, "/any"), "")

    def test_proyecto_cuenta_como_cloud_si_source_no_es_local(self):
        """Cualquier path que no sea local absoluto se considera 'nube'."""
        # AWS paths
        self.assertEqual(C.proyecto_del_repo([{"id": "p", "sources": [{"path": "s3://bucket/path"}]}], "/local"), "p")
        # GCS paths
        self.assertEqual(C.proyecto_del_repo([{"id": "p", "sources": [{"path": "gs://bucket/path"}]}], "/local"), "p")
        # Azure paths
        self.assertEqual(C.proyecto_del_repo([{"id": "p", "sources": [{"path": "azure://container/path"}]}], "/local"), "p")
        # Relative paths (cloud folder)
        self.assertEqual(C.proyecto_del_repo([{"id": "p", "sources": [{"path": "cloud-folder-name"}]}], "/local"), "p")
        # URL paths
        self.assertEqual(C.proyecto_del_repo([{"id": "p", "sources": [{"path": "https://example.com/folder"}]}], "/local"), "p")


class MaquinaNube(unittest.TestCase):
    """`lanzar` con room-cli simulado y el disco (registro, progreso y cuotas) en una carpeta temporal:
    las pruebas no dependen de lo que haya en ~/.starseed de la máquina que las corre."""

    def setUp(self):
        self.dir = tempfile.mkdtemp()
        self.ordenes = []
        parches = [
            mock.patch.object(C, "REGISTRO", os.path.join(self.dir, "hilos.json")),
            mock.patch.object(C.traer_nube, "PROGRESO", os.path.join(self.dir, "progreso.json")),
            mock.patch.object(C.traer_nube, "CERROJOS", self.dir),
            mock.patch.object(C.RN, "CerrojoReparto", lambda *a, **k: nullcontext()),
            mock.patch.object(C.CM, "MEDIDORES", os.path.join(self.dir, "medidores.json")),
            mock.patch.object(C.CM, "LIMITES", os.path.join(self.dir, "limites.json")),
            mock.patch.object(C.CM, "SALUD", os.path.join(self.dir, "salud.json")),
            mock.patch.object(C.CM, "PI_MODELOS", os.path.join(self.dir, "pi.json")),
            mock.patch.object(C.traer_nube, "_colas_por_id", lambda: {
                "T": ("cola.json", {"id": "T", "titulo": "uno", "ola": "1201", "prompt": "haz T"})}),
        ]
        for p in parches:
            p.start()
            self.addCleanup(p.stop)

    def correr(self, proyectos, estado):
        def run(orden, **kw):
            self.ordenes.append(orden)
            if orden[1:3] == ["project", "list"]:
                return Hecho(out=json.dumps(proyectos))
            if orden[1:3] == ["cloud", "status"]:
                return Hecho(out=json.dumps(estado))
            if orden[1:3] == ["thread", "spawn"]:
                return Hecho(out=json.dumps({"thread": {"id": "h1"}}))
            if orden[:2] == ["git", "rev-parse"]:
                return Hecho(out="base123")
            return Hecho()
        return run

    def test_falta_proyecto_nube_mensaje_claro(self):
        """Sin proyecto de nube no se lanza y se dice que hay que crear uno en Cloudroom."""
        with mock.patch.dict(os.environ, {"STARSEED_CLOUDROOM_PROYECTO": "", "STARSEED_CLOUDROOM_MODELO": ""}):
            res = C.lanzar(["T"], medio={"estado": "usable"}, ahora=AHORA, cli="room-cli",
                           run=self.correr({"projects": []}, {"authenticated": True, "harnesses": []}))
        self.assertEqual(res["motivo"], "falta un proyecto de nube: créalo en Cloudroom desde el repo StarSeedSystem/starseed-system")
        self.assertEqual([o for o in self.ordenes if o[1:3] == ["thread", "spawn"]], [])

    def test_el_proyecto_se_mira_antes_que_la_cuota_de_los_modelos(self):
        """El fallo de la nube (06-12): con Codex al 100 % decía «sin modelos» antes de mirar el proyecto.
        El proyecto de nube manda: sin él no hay nada que lanzar, diga lo que diga la cuota."""
        json.dump({"medidores": {"codex": {"ventanas": [{"usado_pct": 100}]}}}, open(C.CM.MEDIDORES, "w"))
        with mock.patch.dict(os.environ, {"STARSEED_CLOUDROOM_PROYECTO": "", "STARSEED_CLOUDROOM_MODELO": ""}):
            res = C.lanzar(["T"], medio={"estado": "usable"}, ahora=AHORA, cli="room-cli",
                           run=self.correr({"projects": []},
                                           {"authenticated": True,
                                            "harnesses": [{"id": "codex", "models": [{"model": "gpt-6-luna"}]}]}))
        self.assertEqual(res["motivo"], "falta un proyecto de nube: créalo en Cloudroom desde el repo StarSeedSystem/starseed-system")

    def test_lanza_con_el_proyecto_de_nube_y_nunca_con_el_local(self):
        """Con proyectos local y de nube, el spawn lleva `--project` del de nube (el local no sirve)."""
        proyectos = {"projects": [
            {"id": "local", "sources": [{"path": "/Users/alex/Documents/starseed-os-main"}]},
            {"id": "nube", "sources": [{"path": "github://StarSeedSystem/starseed-system"}]}]}
        estado = {"authenticated": True, "harnesses": [{"id": "opencode", "models": [{"model": "big-pickle"}]}]}
        with mock.patch.dict(os.environ, {"STARSEED_CLOUDROOM_PROYECTO": "", "STARSEED_CLOUDROOM_MODELO": ""}):
            res = C.lanzar(["T"], medio={"estado": "usable"}, ahora=AHORA, cli="room-cli",
                           run=self.correr(proyectos, estado))
        self.assertEqual(res["lanzadas"], ["T"])
        spawn = next(o for o in self.ordenes if o[1:3] == ["thread", "spawn"])
        self.assertEqual(spawn[spawn.index("--project") + 1], "nube")
        self.assertNotEqual(spawn[spawn.index("--project") + 1], "local")


if __name__ == "__main__":
    unittest.main()