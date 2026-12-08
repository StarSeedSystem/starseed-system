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


class FaltaProyecto(unittest.TestCase):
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
        self.assertEqual(res["motivo"], "falta un proyecto de nube: créalo en Cloudroom desde el repo StarSeedSystem/starseed-system")
        self.assertEqual(res["lanzadas"], [])

    def test_respeta_proyecto_nube_fijado_por_entorno(self):
        """STARSEED_CLOUDROOM_PROYECTO fijo evita la búsqueda y permite lanzar."""
        ordenes = []

        def falso_run(orden, **kw):
            ordenes.append(orden)
            if orden[1:3] == ["cloud", "status"]:
                return Hecho(out='{"authenticated":true,"harnesses":[{"id":"codex","models":[{"model":"gpt-4"}]}]}')
            if orden[:2] == ["git", "rev-parse"]:
                return Hecho(out="base123\n")
            if orden[1:3] == ["thread", "spawn"]:
                return Hecho(out=json.dumps({"thread": {"id": "h1"}}))
            if orden[1:3] == ["project", "list"]:
                return Hecho(out=json.dumps({"projects": []}))
            return Hecho()

        with mock.patch.dict(os.environ, {"STARSEED_CLOUDROOM_PROYECTO": "proj-nube-fijo"}):
            with mock.patch.object(C, "leer_registro", return_value=[]), \
                 mock.patch.object(C, "_registrar", lambda fn: None), \
                 mock.patch.object(C, "traer_nube") as tn:
                tn.RAIZ = "/tmp/repo"
                tn._colas_por_id.return_value = {"T": ("c.json", {"id": "T", "titulo": "t"})}
                tn._progreso.return_value = {}
                tn._actualizar_progreso = lambda x: None
                tn.CERROJOS = "/tmp"
                res = C.lanzar(["T"], medio={"estado": "usable"}, ahora=AHORA, cli="room-cli", run=falso_run)
        self.assertIn("T", res["lanzadas"])
        # No consultó project list porque el proyecto estaba fijado por entorno
        self.assertFalse(any(o[1:3] == ["project", "list"] for o in ordenes))
        spawn = [o for o in ordenes if o[1:3] == ["thread", "spawn"]][0]
        self.assertEqual(spawn[spawn.index("--project") + 1], "proj-nube-fijo")

    def test_guarda_error_completo_al_no_haber_proyecto(self):
        """El mensaje completo del CLI se conserva cuando falla la lectura de proyectos."""
        def falso_run(orden, **kw):
            if orden[1:3] == ["cloud", "status"]:
                return Hecho(out='{"authenticated":true,"harnesses":[{"id":"codex","models":[{"model":"gpt-4"}]}]}')
            if orden[1:3] == ["project", "list"]:
                return Hecho(returncode=1, err="HTTP 400: Cloud supports new Codex, Pi, Cursor, fx, opencode, Hermes Agent, Devin, Droid, Kimi Code, Antigravity, OpenClaw, Agent Zero and Claude Code threads in a cloud folder. Forks, scheduling and native machine targets are not supported.")
            return Hecho()

        with mock.patch.dict(os.environ, {"STARSEED_CLOUDROOM_PROYECTO": ""}):
            res = C.lanzar(["T"], medio={"estado": "usable"}, ahora=AHORA, cli="room-cli", run=falso_run)
        self.assertEqual(res["motivo"], "falta un proyecto de nube: créalo en Cloudroom desde el repo StarSeedSystem/starseed-system")
        self.assertTrue(any("cloud folder" in e for e in res["errores"]))


if __name__ == "__main__":
    unittest.main()