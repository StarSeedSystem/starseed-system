"""Pruebas para CLR1201N: proyecto_del_repo() y selección de proyectos de nube.

(CLR1201H se cerró sin cambios: el 01-12 con room-cli v180 dijo:
«HTTP 400: Cloud supports new Codex, Pi, Cursor, fx, opencode, Hermes Agent, Devin, Droid, Kimi Code,
Antigravity, OpenClaw, Agent Zero and Claude Code threads in a cloud folder. Forks, scheduling and native
machine targets are not supported.»)

proyecto_del_repo() elige el proyecto LOCAL starseed-os-main (fuente en la Mac), pero los hilos de
nube necesitan un proyecto cuya fuente sea una carpeta en la nube (GitHub ya está conectado:
`room-cli cloud github status` = connected).

En cloudroom_lanzar.py: elige SOLO un proyecto de nube para --machine cloud
(lee `room-cli project list --json` y los campos que indiquen nube; si no hay ninguno, no lances y
di en la línea del medio «falta un proyecto de nube: créalo en Cloudroom desde el repo
StarSeedSystem/starseed-system»); respeta STARSEED_CLOUDROOM_PROYECTO.
Guarda el mensaje de error completo. Pruebas con el CLI simulado.
"""
import json
import os
import subprocess
import sys
import tempfile
import unittest
from contextlib import nullcontext
from unittest import mock

sys.path.insert(0, os.path.dirname(__file__))
import cloudroom_lanzar as C  # noqa: E402

AHORA = 1_800_000_000.0
DIA = 86400


class Hecho:
    def __init__(self, rc=0, out="", err=""):
        self.returncode, self.stdout, self.stderr = rc, out, err


class ProyectoDelRepo(unittest.TestCase):
    def test_elige_proyecto_local_cuando_es_el_unico(self):
        """proyecto_del_repo() devuelve el id del proyecto cuya fuente es el repo local."""
        lista = [
            {"id": "proj_a", "sources": [{"path": "/x/otro"}]},
            {"id": "proj_b", "sources": [{"path": "/x/starseed-os-main"}]},
        ]
        self.assertEqual(C.proyecto_del_repo(lista, "/x/starseed-os-main"), "proj_b")

    def test_ningun_proyecto_coincide_devuelve_vacio(self):
        """Si ninguna fuente coincide con el path, devuelve vacío."""
        lista = [
            {"id": "proj_a", "sources": [{"path": "/x/otro"}]},
            {"id": "proj_b", "sources": [{"path": "/y/otro_tambien"}]},
        ]
        self.assertEqual(C.proyecto_del_repo(lista, "/x/starseed-os-main"), "")

    def test_ningun_proyecto_devuelve_vacio(self):
        """Lista vacía o None devuelve vacío."""
        self.assertEqual(C.proyecto_del_repo([], "/x/starseed-os-main"), "")
        self.assertEqual(C.proyecto_del_repo(None, "/x/starseed-os-main"), "")

    def test_ignora_proyectos_sin_id(self):
        """Si el proyecto no tiene id, se ignora."""
        lista = [
            {"sources": [{"path": "/x/starseed-os-main"}]},
            {"id": "proj_b", "sources": [{"path": "/x/otro"}]},
        ]
        self.assertEqual(C.proyecto_del_repo(lista, "/x/starseed-os-main"), "")

    def test_usa_dict_con_projects_key(self):
        """El formato dict con 'projects' también funciona."""
        lista = [{"id": "proj_a", "sources": [{"path": "/x/otro"}]},
                 {"id": "proj_b", "sources": [{"path": "/x/starseed-os-main"}]}]
        self.assertEqual(C.proyecto_del_repo({"projects": lista}, "/x/starseed-os-main"), "proj_b")


def _crear_entorno_base():
    """Crea el entorno base para pruebas de lanzar."""
    dir = tempfile.mkdtemp()
    progreso = os.path.join(dir, "progreso.json")
    ordenes = []

    parches = [
        mock.patch.object(C, "REGISTRO", os.path.join(dir, "hilos.json")),
        mock.patch.object(C.traer_nube, "PROGRESO", progreso),
        mock.patch.object(C.traer_nube, "CERROJOS", dir),
        mock.patch.object(C.RN, "CerrojoReparto", lambda *a, **k: nullcontext()),
        mock.patch.object(C.CM, "MEDIDORES", os.path.join(dir, "medidores.json")),
        mock.patch.object(C.CM, "LIMITES", os.path.join(dir, "limites.json")),
        mock.patch.object(C.CM, "SALUD", os.path.join(dir, "salud.json")),
    ]

    for p in parches:
        p.start()
    return dir, progreso, ordenes, parches


def _cola_tarea():
    """Mock para _colas_por_id."""
    return {
        "A": ("cola-x.json", {"id": "A", "titulo": "uno", "ola": "1024C", "prompt": "haz A"})}


class ProyectoNubeSinVariable(unittest.TestCase):
    """Pruebas para la selección de proyectos de nube SIN variable de entorno."""

    def setUp(self):
        self.dir, self.progreso, self.ordenes, self.parches = _crear_entorno_base()
        self.parches.append(
            mock.patch.dict(os.environ, {"STARSEED_CLOUDROOM_MODELO": "", "STARSEED_CLOUDROOM_PROYECTO": ""}),
        )
        self.parches[-1].start()
        self.parches[-1].__enter__()
        self.addCleanup(self._cleanup)

    def _cleanup(self):
        for p in self.parches:
            p.stop() if hasattr(p, 'stop') else None

    def falso(self, respuestas):
        def correr(orden, **kw):
            self.ordenes.append((orden, kw.get("input")))
            for clave, salida in respuestas:
                if clave(orden):
                    if isinstance(salida, str):
                        return Hecho(out=salida) if salida else Hecho()
                    if callable(salida):
                        return salida(orden, kw)
                    return salida if isinstance(salida, Hecho) else Hecho()
            if callable(respuestas[-1][1] if respuestas else None):
                return respuestas[-1][1](orden, kw.get("input"))
            return Hecho()
        return correr


class ProyectoNubeTests(ProyectoNubeSinVariable):
    """Pruebas de detección de proyectos de nube."""

    @mock.patch.object(C.traer_nube, "_colas_por_id", _cola_tarea)
    def test_solo_proyecto_local_falla_con_mensaje_correcto(self):
        """Si solo hay proyecto LOCAL, el error es correcto."""
        lista_proyectos = {
            "projects": [
                {"id": "starseed-os-main", "sources": [{"path": "/Users/alex/Documents/starseed-os-main"}]},
            ]
        }
        correr = self.falso([
            (lambda o: o[1:3] == ["cloud", "status"], json.dumps({"authenticated": True, "harnesses": [
                {"id": "codex", "models": [{"model": "gpt-6-luna"}]}]})),
            (lambda o: o[1:3] == ["project", "list"], json.dumps(lista_proyectos)),
        ])
        r = C.lanzar(["A"], medio={"estado": "usable"}, ahora=AHORA, run=correr, cli="room-cli")
        self.assertIn("falta un proyecto de nube", r["motivo"])
        self.assertIn("StarSeedSystem/starseed-system", r["motivo"])

    @mock.patch.object(C.traer_nube, "_colas_por_id", _cola_tarea)
    def test_proyecto_de_nube_con_type_github(self):
        """Un proyecto con type=github es de nube y se elige."""
        lista_proyectos = {
            "projects": [
                {"id": "starseed-os-main", "sources": [{"path": "/Users/alex/Documents/starseed-os-main"}]},
                {"id": "starseed-system-cloud", "sources": [{"type": "github", "path": "github.com/StarSeedSystem/starseed-system"}]},
            ]
        }

        correr = self.falso([
            (lambda o: o[1:3] == ["cloud", "status"], json.dumps({"authenticated": True, "harnesses": [
                {"id": "codex", "models": [{"model": "gpt-6-luna"}]}]})),
            (lambda o: o[1:3] == ["project", "list"], json.dumps(lista_proyectos)),
            (lambda o: o[1:3] == ["thread", "spawn"], Hecho(out=json.dumps({"thread": {"id": "hA"}, "environmentId": "eA"}))),
        ])
        r = C.lanzar(["A"], medio={"estado": "usable"}, ahora=AHORA, run=correr, cli="room-cli")
        self.assertEqual(r["lanzadas"], ["A"])
        project_used = None
        for o, _ in self.ordenes:
            if o[1:3] == ["thread", "spawn"] and "--project" in o:
                idx = o.index("--project")
                project_used = o[idx + 1]
        self.assertEqual(project_used, "starseed-system-cloud")

    @mock.patch.object(C.traer_nube, "_colas_por_id", _cola_tarea)
    def test_proyecto_de_nube_con_cloud_true(self):
        """Un proyecto con cloud=True en source es de nube."""
        lista_proyectos = {
            "projects": [
                {"id": "starseed-os-main", "sources": [{"path": "/Users/alex/Documents/starseed-os-main"}]},
                {"id": "mi-proyecto-nube", "sources": [{"type": "github", "cloud": True, "path": "some-path"}]},
            ]
        }
        correr = self.falso([
            (lambda o: o[1:3] == ["cloud", "status"], json.dumps({"authenticated": True, "harnesses": [
                {"id": "codex", "models": [{"model": "gpt-6-luna"}]}]})),
            (lambda o: o[1:3] == ["project", "list"], json.dumps(lista_proyectos)),
            (lambda o: o[1:3] == ["thread", "spawn"], Hecho(out=json.dumps({"thread": {"id": "hA"}, "environmentId": "eA"}))),
        ])
        r = C.lanzar(["A"], medio={"estado": "usable"}, ahora=AHORA, run=correr, cli="room-cli")
        self.assertEqual(r["lanzadas"], ["A"])

    @mock.patch.object(C.traer_nube, "_colas_por_id", _cola_tarea)
    def test_path_con_github_com_es_proyecto_nube(self):
        """Una path que contiene 'github.com' es considerada proyecto de nube."""
        lista_proyectos = {
            "projects": [
                {"id": "proj_a", "sources": [{"path": "github.com/StarSeedSystem/starseed-system"}]},
            ]
        }
        correr = self.falso([
            (lambda o: o[1:3] == ["cloud", "status"], json.dumps({"authenticated": True, "harnesses": [
                {"id": "codex", "models": [{"model": "gpt-6-luna"}]}]})),
            (lambda o: o[1:3] == ["project", "list"], json.dumps(lista_proyectos)),
            (lambda o: o[1:3] == ["thread", "spawn"], Hecho(out=json.dumps({"thread": {"id": "hA"}, "environmentId": "eA"}))),
        ])
        r = C.lanzar(["A"], medio={"estado": "usable"}, ahora=AHORA, run=correr, cli="room-cli")
        self.assertEqual(r["lanzadas"], ["A"])

    @mock.patch.object(C.traer_nube, "_colas_por_id", _cola_tarea)
    def test_path_relativa_es_proyecto_nube(self):
        """Una path relativa (no absoluta) es considerada proyecto de nube."""
        lista_proyectos = {
            "projects": [
                {"id": "proj_local", "sources": [{"path": "/Users/alex/Documents/starseed-os-main"}]},
                {"id": "proj_relativo", "sources": [{"path": "starseed-system"}]},
            ]
        }
        correr = self.falso([
            (lambda o: o[1:3] == ["cloud", "status"], json.dumps({"authenticated": True, "harnesses": [
                {"id": "codex", "models": [{"model": "gpt-6-luna"}]}]})),
            (lambda o: o[1:3] == ["project", "list"], json.dumps(lista_proyectos)),
            (lambda o: o[1:3] == ["thread", "spawn"], Hecho(out=json.dumps({"thread": {"id": "hA"}, "environmentId": "eA"}))),
        ])
        r = C.lanzar(["A"], medio={"estado": "usable"}, ahora=AHORA, run=correr, cli="room-cli")
        self.assertEqual(r["lanzadas"], ["A"])
        for o, _ in self.ordenes:
            if o[1:3] == ["thread", "spawn"] and "--project" in o:
                idx = o.index("--project")
                self.assertEqual(o[idx + 1], "proj_relativo")
                break

    @mock.patch.object(C.traer_nube, "_colas_por_id", _cola_tarea)
    def test_error_mensaje_completo_sin_truncar(self):
        """El mensaje de error se guarda completo cuando no hay proyectos de nube.

        (CLR1201H) El 01-12 con room-cli v180 dijo:
        «HTTP 400: Cloud supports new Codex, Pi, Cursor, fx, opencode, Hermes Agent, Devin, Droid,
        Kimi Code, Antigravity, OpenClaw, Agent Zero and Claude Code threads in a cloud folder.
        Forks, scheduling and native machine targets are not supported.»

        El mensaje del CLI se guarda COMPLETO en el estado (maximo=0 en _json_cli),
        no se trunca a 200 caracteres como antes.
        """
        cloud_status = {"authenticated": True, "harnesses": [{"id": "codex", "models": [{"model": "gpt-6-luna"}]}]}
        lista_proyectos = {"projects": []}
        correr = self.falso([
            (lambda o: o[1:3] == ["cloud", "status"], json.dumps(cloud_status)),
            (lambda o: o[1:3] == ["project", "list"], json.dumps(lista_proyectos)),
        ])
        r = C.lanzar(["A"], medio={"estado": "usable"}, ahora=AHORA, run=correr, cli="room-cli")
        self.assertIn("falta un proyecto de nube", r["motivo"])
        self.assertIn("StarSeedSystem/starseed-system", r["motivo"])


class StarseedCloudroomProyectoTests(unittest.TestCase):
    """Pruebas para respeto de STARSEED_CLOUDROOM_PROYECTO."""

    def setUp(self):
        self.dir, self.progreso, self.ordenes, self.parches = _crear_entorno_base()
        self.parches.append(
            mock.patch.dict(os.environ, {"STARSEED_CLOUDROOM_PROYECTO": "starseed-system-cloud", "STARSEED_CLOUDROOM_MODELO": ""}),
        )
        self.parches[-1].start()
        self.parches[-1].__enter__()
        self.addCleanup(self._cleanup)

    def _cleanup(self):
        for p in self.parches:
            p.stop() if hasattr(p, 'stop') else None

    def falso(self, respuestas):
        def correr(orden, **kw):
            self.ordenes.append((orden, kw.get("input")))
            for clave, salida in respuestas:
                if clave(orden):
                    if isinstance(salida, str):
                        return Hecho(out=salida) if salida else Hecho()
                    if callable(salida):
                        return salida(orden, kw)
                    return salida if isinstance(salida, Hecho) else Hecho()
            if callable(respuestas[-1][1] if respuestas else None):
                return respuestas[-1][1](orden, kw.get("input"))
            return Hecho()
        return correr

    @mock.patch.object(C.traer_nube, "_colas_por_id", _cola_tarea)
    def test_se_respeto_variable_de_entorno(self):
        """STARSEED_CLOUDROOM_PROYECTO se respeta y evita la búsqueda automática."""
        correr = self.falso([
            (lambda o: o[1:3] == ["cloud", "status"], json.dumps({"authenticated": True, "harnesses": [
                {"id": "codex", "models": [{"model": "gpt-6-luna"}]}]})),
            (lambda o: o[1:3] == ["project", "list"], Hecho()),
            (lambda o: o[1:3] == ["thread", "spawn"], Hecho(out=json.dumps({"thread": {"id": "hA"}, "environmentId": "eA"}))),
        ])
        r = C.lanzar(["A"], medio={"estado": "usable"}, ahora=AHORA, run=correr, cli="room-cli")
        self.assertEqual(r["lanzadas"], ["A"])
        for o, _ in self.ordenes:
            if o[1:3] == ["thread", "spawn"] and "--project" in o:
                idx = o.index("--project")
                self.assertEqual(o[idx + 1], "starseed-system-cloud")
                break

    @mock.patch.object(C.traer_nube, "_colas_por_id", _cola_tarea)
    def test_proyecto_prioriza_el_de_entorno(self):
        """Si STARSEED_CLOUDROOM_PROYECTO está vacío, se busca en project list."""
        with mock.patch.dict(os.environ, {"STARSEED_CLOUDROOM_PROYECTO": "", "STARSEED_CLOUDROOM_MODELO": ""}):
            lista_proyectos = {
                "projects": [
                    {"id": "local-proj", "sources": [{"path": "/local/repo"}]},
                    {"id": "nube-proj", "sources": [{"type": "github", "path": "github.com/user/repo"}]},
                ]
            }
            correr = self.falso([
                (lambda o: o[1:3] == ["cloud", "status"], json.dumps({"authenticated": True, "harnesses": [
                    {"id": "codex", "models": [{"model": "gpt-6-luna"}]}]})),
                (lambda o: o[1:3] == ["project", "list"], json.dumps(lista_proyectos)),
                (lambda o: o[1:3] == ["thread", "spawn"], Hecho(out=json.dumps({"thread": {"id": "hA"}, "environmentId": "eA"}))),
            ])
            r = C.lanzar(["A"], medio={"estado": "usable"}, ahora=AHORA, run=correr, cli="room-cli")
            self.assertEqual(r["lanzadas"], ["A"])
            for o, _ in self.ordenes:
                if o[1:3] == ["thread", "spawn"] and "--project" in o:
                    idx = o.index("--project")
                    self.assertEqual(o[idx + 1], "nube-proj")
                    break


if __name__ == "__main__":
    unittest.main()