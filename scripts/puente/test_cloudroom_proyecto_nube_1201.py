"""CLR1201N: para --machine cloud se elige SOLO un proyecto de nube (carpeta en la nube), nunca el
proyecto local de la Mac (CLR1201H). Las pruebas usan room-cli simulado: nunca ejecutan room-cli ni
abren hilos, y el disco es una carpeta temporal."""
import json
import os
import sys
import tempfile
import unittest
from contextlib import nullcontext
from unittest import mock

sys.path.insert(0, os.path.dirname(__file__))
import cloudroom_lanzar as C  # noqa: E402
import cloudroom_modelos as _CMP  # noqa: E402
_CMP.PI_MODELOS = "/nonexistent/cloudroom-pi-modelos.json"

AHORA = 1_800_000_000.0
FALTA = ("falta un proyecto de nube: créalo en Cloudroom desde el repo "
         "StarSeedSystem/starseed-system")


def fuente(local_path=None, nube=False, tipo=None, remoto=None):
    f = {}
    if nube:
        f["cloud"] = True
    if tipo:
        f["tipo"] = tipo
    if remoto:
        f["path"] = remoto
    elif local_path:
        f["path"] = local_path
    return f


def proyecto(local_path=None, nube=False, tipo=None, remoto=None):
    return {"id": "p-%s" % (tipo or remoto or local_path or "x"),
            "sources": [fuente(local_path, nube, tipo, remoto)]}


def cloud_status(modelos):
    return {"authenticated": True,
            "harnesses": [{"id": "opencode", "models": [{"model": m} for m in modelos]}]}


class ProyectoNube(unittest.TestCase):
    def test_elige_el_proyecto_cuya_fuente_es_nube(self):
        lista = [proyecto("/Users/alex/Documents/starseed-os-main"),
                 proyecto(nube=True),
                 proyecto(tipo="github")]
        self.assertEqual(C.proyecto_de_nube(lista), "p-x")
        self.assertEqual(C.proyecto_de_nube({"projects": lista}), "p-x")

    def test_otras_formas_de_indicar_nube(self):
        self.assertEqual(C.proyecto_de_nube([proyecto(tipo="cloud")]), "p-cloud")
        self.assertEqual(C.proyecto_de_nube([proyecto(remoto="https://github.com/StarSeedSystem/starseed-system")]),
                         "p-https://github.com/StarSeedSystem/starseed-system")
        self.assertEqual(C.proyecto_de_nube([proyecto(remoto="git@github.com:StarSeedSystem/starseed-system.git")]),
                         "p-git@github.com:StarSeedSystem/starseed-system.git")

    def test_no_devuelve_el_proyecto_local_de_la_mac(self):
        lista = [proyecto("/Users/alex/Documents/starseed-os-main"), proyecto("/x/otro")]
        self.assertEqual(C.proyecto_de_nube(lista), "")

    def test_sin_proyectos_devuelve_vacio(self):
        self.assertEqual(C.proyecto_de_nube([]), "")
        self.assertEqual(C.proyecto_de_nube(None), "")
        self.assertEqual(C.proyecto_de_nube({}), "")
        self.assertEqual(C.proyecto_de_nube({"projects": []}), "")


class Hecho:
    def __init__(self, rc=0, out="", err=""):
        self.returncode, self.stdout, self.stderr = rc, out, err


class Lanzar(unittest.TestCase):
    def setUp(self):
        self.dir = tempfile.mkdtemp()
        self.ordenes = []
        self.progreso = os.path.join(self.dir, "progreso.json")
        parches = [
            mock.patch.object(C, "REGISTRO", os.path.join(self.dir, "hilos.json")),
            mock.patch.object(C.traer_nube, "PROGRESO", self.progreso),
            mock.patch.object(C.traer_nube, "CERROJOS", self.dir),
            mock.patch.object(C.RN, "CerrojoReparto", lambda *a, **k: nullcontext()),
            mock.patch.object(C.CM, "MEDIDORES", os.path.join(self.dir, "medidores.json")),
            mock.patch.object(C.CM, "LIMITES", os.path.join(self.dir, "limites.json")),
            mock.patch.object(C.CM, "SALUD", os.path.join(self.dir, "salud.json")),
            mock.patch.dict(os.environ, {"STARSEED_CLOUDROOM_MODELO": "", "STARSEED_CLOUDROOM_PROYECTO": ""}),
            mock.patch.object(C.traer_nube, "_colas_por_id", lambda: {
                "A": ("cola-x.json", {"id": "A", "titulo": "uno", "ola": "1024C", "prompt": "haz A"}),
            }),
        ]
        for p in parches:
            p.start()
            self.addCleanup(p.stop)

    def falso(self, respuestas):
        def correr(orden, **kw):
            self.ordenes.append((orden, kw.get("input")))
            for clave, salida in respuestas:
                if clave(orden):
                    return salida
            return Hecho()
        return correr

    @staticmethod
    def campo(orden, flag):
        return orden[orden.index(flag) + 1]

    def spawns(self):
        return [o for o, _ in self.ordenes if o[1:3] == ["thread", "spawn"]]

    def _respuestas_sin_nube(self):
        status = Hecho(out=json.dumps(cloud_status(["nvidia/kimi-k3"])))
        plist = Hecho(out=json.dumps({"projects": [proyecto("/Users/alex/Documents/starseed-os-main")]}))
        return [(lambda o: o[1:3] == ["cloud", "status"], status),
                (lambda o: o[1:3] == ["project", "list"], plist)]

    def test_sin_proyecto_de_nube_no_lanza_y_dice_el_motivo_entero(self):
        """No hay proyecto de nube: no se llama a thread spawn y el motivo es exacto y completo."""
        run = self.falso(self._respuestas_sin_nube())
        r = C.lanzar(["A"], medio={"estado": "usable"}, ahora=AHORA, run=run, cli="room-cli")
        self.assertEqual(r["lanzadas"], [])
        self.assertEqual(r["motivo"], FALTA)
        self.assertEqual(self.spawns(), [])
        self.assertEqual(r["errores"], [])

    def test_respeta_star_seed_cloudroom_proyecto_sin_leer_project_list(self):
        """Con STARSEED_CLOUDROOM_PROYECTO se usa ese id y no se lee `project list`."""
        with mock.patch.dict(os.environ, {"STARSEED_CLOUDROOM_PROYECTO": "mi-nube"}):
            status = Hecho(out=json.dumps(cloud_status(["nvidia/kimi-k3"])))
            spawn = Hecho(out=json.dumps({"thread": {"id": "hA"}}))
            run = self.falso([(lambda o: o[1:3] == ["cloud", "status"], status),
                              (lambda o: o[1:3] == ["thread", "spawn"], spawn)])
            r = C.lanzar(["A"], medio={"estado": "usable"}, ahora=AHORA, run=run, cli="room-cli")
            self.assertEqual(r["lanzadas"], ["A"])
            self.assertEqual([o for o, _ in self.ordenes if o[1:3] == ["project", "list"]], [])
            self.assertEqual(self.campo(self.spawns()[0], "--project"), "mi-nube")

    def test_lanza_con_el_proyecto_de_nube(self):
        status = Hecho(out=json.dumps(cloud_status(["nvidia/kimi-k3"])))
        plist = Hecho(out=json.dumps({"projects": [proyecto("/Users/alex/Documents/starseed-os-main"),
                                                   proyecto(nube=True)]}))
        spawn = Hecho(out=json.dumps({"thread": {"id": "hA"}, "environmentId": "eA"}))
        run = self.falso([(lambda o: o[1:3] == ["cloud", "status"], status),
                          (lambda o: o[1:3] == ["project", "list"], plist),
                          (lambda o: o[1:3] == ["thread", "spawn"], spawn)])
        r = C.lanzar(["A"], medio={"estado": "usable"}, ahora=AHORA, run=run, cli="room-cli")
        self.assertEqual(r["lanzadas"], ["A"])
        self.assertEqual(self.campo(self.spawns()[0], "--project"), "p-x")
        reg = C.leer_registro()
        self.assertEqual(reg[0]["hilo"], "hA")
        self.assertEqual(reg[0]["harness"], "opencode")
        self.assertEqual(reg[0]["modelo"], "nvidia/kimi-k3")

    def test_guarda_el_mensaje_de_error_completo_de_spawn(self):
        largo = ("HTTP 400: Cloud supports new Codex, Pi, Cursor, fx, opencode, Hermes Agent, Devin, "
                 "Droid, Kimi Code, Antigravity, OpenClaw, Agent Zero and Claude Code threads in a "
                 "cloud folder. Forks, scheduling and native machine targets are not supported.")
        status = Hecho(out=json.dumps(cloud_status(["nvidia/kimi-k3"])))
        plist = Hecho(out=json.dumps({"projects": [proyecto(nube=True)]}))
        spawn = Hecho(rc=1, err=largo)
        run = self.falso([(lambda o: o[1:3] == ["cloud", "status"], status),
                          (lambda o: o[1:3] == ["project", "list"], plist),
                          (lambda o: o[1:3] == ["thread", "spawn"], spawn)])
        r = C.lanzar(["A"], medio={"estado": "usable"}, ahora=AHORA, run=run, cli="room-cli")
        self.assertEqual(r["lanzadas"], [])
        self.assertEqual(r["errores"][0].count(largo), 1)
        self.assertIn("native machine targets are not supported", r["errores"][0])
        p = json.load(open(self.progreso))
        self.assertEqual(p["A"]["estado"], "pendiente")


if __name__ == "__main__":
    unittest.main()
