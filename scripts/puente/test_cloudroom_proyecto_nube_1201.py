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

    def test_proyecto_nube_por_campos_explicitos(self):
        """Los campos que indican nube (GitHub conectado, bandera cloud) bastan sin un `path`."""
        github = [{"id": "gh", "sources": [{"type": "github", "repo": "StarSeedSystem/starseed-system"}]}]
        self.assertEqual(C.proyecto_del_repo(github, "/local"), "gh")
        self.assertEqual(C.proyecto_del_repo([{"id": "c", "cloud": True}], "/local"), "c")
        self.assertEqual(C.proyecto_del_repo(
            [{"id": "s", "sources": [{"kind": "remote", "url": "https://github.com/x/y"}]}], "/local"), "s")

    def test_rutas_de_casa_y_windows_son_locales(self):
        """`~/...` y `C:\\...` son la Mac/el disco, no una carpeta de la nube."""
        self.assertFalse(C.es_fuente_nube("~/Documents/starseed-os-main"))
        self.assertFalse(C.es_fuente_nube("C:\\Users\\alex\\starseed-os-main"))
        self.assertFalse(C.es_fuente_nube("/Users/alex/Documents/starseed-os-main"))
        self.assertTrue(C.es_fuente_nube("starseed-cloud"))


class FaltaProyecto(unittest.TestCase):
    MOTIVO = "falta un proyecto de nube: créalo en Cloudroom desde el repo StarSeedSystem/starseed-system"

    def test_falta_proyecto_nube_mensaje_claros(self):
        """Cuando no hay proyecto de nube configurado, el mensaje indica crear uno en Cloudroom."""
        def falso_run(orden, **kw):
            if orden[1:3] == ["cloud", "status"]:
                return Hecho(out='{"authenticated":true,"harnesses":[{"id":"codex","models":[{"model":"gpt-4"}]}]}')
            if orden[1:3] == ["project", "list"]:
                return Hecho(out=json.dumps({"projects": []}))
            return Hecho()

        # Aseguramos que STARSEED_CLOUDROOM_PROYECTO no esté configurado
        with mock.patch.dict(os.environ, {"STARSEED_CLOUDROOM_PROYECTO": ""}):
            res = C.lanzar(["T"], medio={"estado": "usable"}, ahora=AHORA, cli="room-cli",
                           run=falso_run)
        # Sin proyecto de nube disponible, no se lanzan hilos
        self.assertEqual(res["motivo"], self.MOTIVO)

    def test_falta_proyecto_gana_aunque_no_queden_modelos(self):
        """El fallo real del 01-12: con Codex al 100 % no había candidatos y el parte decía «sin modelos»
        en vez de «falta un proyecto de nube». Sin proyecto, ese es el motivo: ni se prueba a lanzar."""
        carpeta = tempfile.mkdtemp()
        spawn = []

        def falso_run(orden, **kw):
            if orden[1:3] == ["project", "list"]:
                return Hecho(out=json.dumps({"projects": [
                    {"id": "local", "sources": [{"path": "/Users/alex/Documents/starseed-os-main"}]}]}))
            if orden[1:3] == ["thread", "spawn"]:
                spawn.append(orden)
            return Hecho(out=json.dumps({"authenticated": True, "harnesses": [
                {"id": "codex", "models": [{"model": "gpt-4"}]}]}))

        medidores = os.path.join(carpeta, "medidores.json")
        with open(medidores, "w", encoding="utf-8") as f:
            json.dump({"medidores": {"codex": {"ventanas": [{"usado_pct": 100}]}}}, f)
        parches = [mock.patch.dict(os.environ, {"STARSEED_CLOUDROOM_PROYECTO": ""}),
                   mock.patch.object(C.CM, "MEDIDORES", medidores),
                   mock.patch.object(C.CM, "LIMITES", os.path.join(carpeta, "limites.json")),
                   mock.patch.object(C.CM, "SALUD", os.path.join(carpeta, "salud.json"))]
        for p in parches:
            p.start()
            self.addCleanup(p.stop)
        res = C.lanzar(["T"], medio={"estado": "usable"}, ahora=AHORA, cli="room-cli", run=falso_run)
        self.assertEqual(res["motivo"], self.MOTIVO)
        self.assertEqual(spawn, [])  # no se abre ningún hilo sin proyecto de nube
        self.assertEqual(res["lanzadas"], [])


if __name__ == "__main__":
    unittest.main()