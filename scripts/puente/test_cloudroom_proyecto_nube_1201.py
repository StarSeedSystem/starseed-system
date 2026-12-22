#!/usr/bin/env python3
"""CLR1201N · los hilos de `--machine cloud` van a un proyecto de NUBE, nunca al proyecto local de la Mac.

Medido el 01-12 con room-cli v180: con el proyecto local, cada `thread spawn` moría con HTTP 400 «… threads in a cloud
folder …». Todo el CLI es simulado: aquí no se llama a room-cli ni se abre ningún hilo.
"""
import json
import os
import sys
import tempfile
import unittest
from contextlib import nullcontext
from unittest import mock

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import buscar_capacidad as BC  # noqa: E402
import cloudroom_lanzar as C  # noqa: E402

AHORA = 1_800_000_000.0
FALTA = "falta un proyecto de nube: créalo en Cloudroom desde el repo StarSeedSystem/starseed-system"
RECHAZO = ("Failed to create thread: HTTP 400: Cloud supports new Codex, Pi, Cursor, fx, opencode, Hermes Agent, Devin, "
           "Droid, Kimi Code, Antigravity, OpenClaw, Agent Zero and Claude Code threads in a cloud folder. Forks, "
           "scheduling and native machine targets are not supported.")
RAIZ = C.traer_nube.RAIZ
LOCAL = {"id": "p_local", "name": "starseed-os-main", "sources": [{"type": "local_path", "path": RAIZ}]}
NUBE = {"id": "p_nube", "name": "starseed-system", "sources": [{"type": "cloud", "path": "/workspace/starseed-system"}]}
ESTADO = {"authenticated": True, "harnesses": [{"id": "codex", "models": [{"model": "gpt-6-luna"}, {"model": "gpt-6-sol"}]}]}
MAGGABOX = [{"id": "m1", "name": "starseed-maggabox", "status": "connected"}]


class Hecho:
    def __init__(self, out="", err="", rc=0):
        self.returncode, self.stdout, self.stderr = rc, out, err


class EsDeNube(unittest.TestCase):
    def test_una_ruta_de_disco_sin_mas_es_local(self):
        for ruta in ("/Users/alex/Documents/starseed-os-main", "~/repo", "C:\\repo", "carpeta", "file:///x", ""):
            self.assertFalse(C.es_proyecto_de_nube({"id": "p", "sources": [{"path": ruta}]}), ruta)

    def test_los_campos_mandan_sobre_la_ruta(self):
        for campos in ({"type": "cloud"}, {"kind": "cloud_folder"}, {"machine": "cloud"}, {"isCloud": True}):
            self.assertTrue(C.es_proyecto_de_nube({"id": "p", "sources": [dict(campos, path="/workspace/x")]}), campos)
        self.assertTrue(C.es_proyecto_de_nube({"id": "p", "location": "cloud", "sources": [{"path": "/workspace/x"}]}))
        self.assertTrue(C.es_proyecto_de_nube({"id": "p", "kind": "cloud", "sources": []}))
        self.assertFalse(C.es_proyecto_de_nube({"id": "p", "sources": [{"type": "local", "path": "https://x.dev/y"}]}))
        self.assertFalse(C.es_proyecto_de_nube({"id": "p", "isCloud": False, "sources": [{"path": "s3://b/x"}]}))

    def test_cloudroom_no_es_cloud(self):
        self.assertFalse(C.es_proyecto_de_nube({"id": "p", "provider": "cloudroom", "sources": [{"path": "/x"}]}))

    def test_direcciones_remotas_y_fuentes_anidadas(self):
        for ruta in ("s3://b/x", "gs://b/x", "https://github.com/a/b", "git@github.com:a/b.git"):
            self.assertTrue(C.es_proyecto_de_nube({"id": "p", "data": {"sources": [{"path": ruta}]}}), ruta)


class ProyectoDeNube(unittest.TestCase):
    def test_elige_el_de_nube_y_no_el_local(self):
        self.assertEqual(C.proyecto_de_nube([LOCAL, NUBE]), "p_nube")
        self.assertEqual(C.proyecto_de_nube({"projects": [LOCAL, NUBE]}), "p_nube")
        self.assertEqual(C.proyecto_de_nube([LOCAL]), "")
        self.assertEqual(C.proyecto_de_nube([]), "")

    def test_el_local_sigue_valiendo_para_las_maquinas_propias(self):
        self.assertEqual(C.proyecto_del_repo([NUBE, LOCAL], RAIZ), "p_local")

    def test_prefiere_el_que_nombra_el_repo_y_no_manda_el_encargo_a_otro(self):
        cafe = {"id": "p_cafe", "sources": [{"type": "cloud", "repo": "alguien/Starseed-Cafe"}]}
        nuestro = {"id": "p_ss", "sources": [{"url": "https://github.com/StarSeedSystem/starseed-system.git"}]}
        self.assertEqual(C.proyecto_de_nube([cafe, nuestro]), "p_ss")
        self.assertEqual(C.proyecto_de_nube([cafe]), "")

    def test_sin_nombrar_repo_solo_vale_si_es_el_unico(self):
        a, b = ({"id": i, "sources": [{"type": "cloud", "path": "/workspace"}]} for i in ("a", "b"))
        self.assertEqual(C.proyecto_de_nube([LOCAL, a]), "a")
        self.assertEqual(C.proyecto_de_nube([a, b]), "")

    def test_una_respuesta_que_no_es_lista_es_una_duda(self):
        for raro in (None, {}, {"ok": True}, "x"):
            self.assertIsNone(C.proyecto_de_nube(raro))


class Lanzar(unittest.TestCase):
    def setUp(self):
        self.dir = tempfile.mkdtemp()
        self.ordenes = []
        cola = {"A": ("cola-x.json", {"id": "A", "titulo": "A", "archivos": ["a.py"], "prompt": "haz A"})}
        self.progreso = os.path.join(self.dir, "progreso.json")
        for p in (mock.patch.object(C, "REGISTRO", os.path.join(self.dir, "hilos.json")),
                  mock.patch.object(C.traer_nube, "PROGRESO", self.progreso),
                  mock.patch.object(C.traer_nube, "CERROJOS", self.dir),
                  mock.patch.object(C.traer_nube, "_colas_por_id", lambda: dict(cola)),
                  mock.patch.object(C.RN, "CerrojoReparto", lambda *a, **k: nullcontext()),
                  # Hermético: la cuota de Codex de la Mac no decide estas pruebas (fallo de CLR1201Nc).
                  mock.patch.object(C.CM, "MEDIDORES", os.path.join(self.dir, "medidores.json")),
                  mock.patch.object(C.CM, "LIMITES", os.path.join(self.dir, "limites.json")),
                  mock.patch.object(C.CM, "SALUD", os.path.join(self.dir, "salud.json")),
                  mock.patch.dict(os.environ, {"STARSEED_CLOUDROOM_MODELO": "", "STARSEED_CLOUDROOM_PROYECTO": "",
                                               "STARSEED_CLOUDROOM_REPO": "", "STARSEED_CLOUDROOM_SOLO_SUENOS": ""})):
            p.start()
            self.addCleanup(p.stop)

    def lanzar(self, proyectos, maquinas=(), spawn=None, **kw):
        def correr(orden, **_kw):
            self.ordenes.append(orden)
            sub = orden[1:3]
            if sub == ["cloud", "status"]:
                return Hecho(json.dumps(ESTADO))
            if sub == ["machine", "list"]:
                return Hecho(json.dumps(list(maquinas)))
            if sub == ["project", "list"]:
                return proyectos if isinstance(proyectos, Hecho) else Hecho(json.dumps(proyectos))
            if sub == ["thread", "spawn"]:
                return spawn or Hecho(json.dumps({"thread": {"id": "h1"}}))
            return Hecho()
        return C.lanzar(["A"], medio={"estado": "usable"}, ahora=AHORA, cli="room-cli", run=correr, uso={}, **kw)

    def spawns(self):
        return [(o[o.index("--machine") + 1], o[o.index("--project") + 1] if "--project" in o else "")
                for o in self.ordenes if o[1:3] == ["thread", "spawn"]]

    def test_lanza_en_el_proyecto_de_nube(self):
        self.assertEqual(self.lanzar([LOCAL, NUBE])["lanzadas"], ["A"])
        self.assertEqual(self.spawns(), [("cloud", "p_nube")])

    def test_sin_proyecto_de_nube_no_lanza_y_lo_dice_en_la_linea(self):
        for seco in (False, True):
            r = self.lanzar([LOCAL], seco=seco)
            self.assertEqual((r["lanzadas"], r["motivo"]), ([], FALTA))
            self.assertIn(FALTA, BC.texto_cloudroom(r))
        self.assertEqual(self.spawns(), [])
        self.assertFalse(os.path.exists(self.progreso))  # la tarea no se tocó

    def test_sin_proyecto_de_nube_las_maquinas_propias_siguen_con_el_local(self):
        r = self.lanzar([LOCAL], maquinas=MAGGABOX)
        self.assertEqual(r["lanzadas"], ["A"])
        self.assertEqual(self.spawns(), [("starseed-maggabox", "p_local")])
        self.assertIn(FALTA, BC.texto_cloudroom(r))

    def test_la_variable_de_entorno_manda(self):
        with mock.patch.dict(os.environ, {"STARSEED_CLOUDROOM_PROYECTO": "p_mio"}):
            self.assertEqual(self.lanzar([LOCAL])["lanzadas"], ["A"])
        self.assertEqual(self.spawns(), [("cloud", "p_mio")])

    def test_si_el_cli_falla_al_listar_no_lanza_y_guarda_el_mensaje_entero(self):
        largo = "HTTP 500: " + "detalle " * 60 + "fin"
        r = self.lanzar(Hecho(err=largo, rc=1))
        self.assertIn(largo, r["motivo"])
        self.assertEqual(self.spawns(), [])

    def test_el_400_del_proyecto_se_guarda_entero_y_no_gasta_otros_modelos(self):
        r = self.lanzar([NUBE], spawn=Hecho(err=RECHAZO, rc=1))
        self.assertEqual(len(self.spawns()), 1)
        self.assertIn(RECHAZO, r["errores"][0])
        with open(self.progreso, encoding="utf-8") as f:
            fila = json.load(f)["A"]
        self.assertEqual(fila["estado"], "pendiente")
        self.assertIn(RECHAZO, fila["nota"])


if __name__ == "__main__":
    unittest.main()
