"""CLR1201H: los hilos de la nube de Cloudroom solo se abren con los ids EXACTOS del catálogo de
`cloud status` (los gratuitos primero) y el mensaje COMPLETO del CLI se guarda en el estado.

Todo simulado: nunca se ejecuta room-cli de verdad ni se sale a la red (el disco es una carpeta
temporal). El catálogo es el del 01-12: opencode con 304 modelos (los gratis de Zen y los de
proveedores que necesitan su clave en la nube) y codex con los suyos.
"""
import json
import os
import sys
import tempfile
import unittest
from contextlib import nullcontext
from unittest import mock

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import cloudroom_lanzar as C  # noqa: E402
import cloudroom_modelos as CM  # noqa: E402

AHORA = 1_800_000_000.0
DIA = 86400

#: El mensaje real de la nube (01-12), largo a propósito: se guardaba cortado en 200 caracteres.
RECHAZO = ("Failed to create thread: HTTP 400: Cloud supports new Codex, Pi, Cursor, fx, opencode, Hermes "
           "Agent, Devin, Droid, Kimi Code, Antigravity, OpenClaw, Agent Zero and Claude Code threads in a "
           "cloud environment; the model needs its provider key in the cloud (room-cli cloud env set NOMBRE).")

#: El catálogo de hoy: opencode con los gratis de Zen y los de proveedores con clave, y codex.
OPENCODE = {"id": "opencode", "models": [{"model": m} for m in (
    "big-pickle", "deepseek-v4.1-flash-free", "glm-5.3-flash-free",
    "nvidia/kimi-k3", "nvidia/deepseek-v4-pro", "xkiro/qwen3-coder-plus")]}
CODEX = {"id": "codex", "models": [{"model": "gpt-6-luna"}]}
NUBE = {"authenticated": True, "harnesses": [OPENCODE, CODEX]}

#: Las claves que la cuenta tiene en la nube (`cloud env list`): solo GEMINI.
SOLO_GEMINI = {"variables": [{"name": "GEMINI_API_KEY"}]}


class Hecho:
    def __init__(self, rc=0, out="", err=""):
        self.returncode, self.stdout, self.stderr = rc, out, err


class Maquina(unittest.TestCase):
    """`lanzar` de punta a punta con room-cli y git simulados y el disco en una carpeta temporal."""

    def setUp(self):
        self.dir = tempfile.mkdtemp()
        self.progreso = os.path.join(self.dir, "progreso.json")
        self.ordenes = []
        parches = [mock.patch.object(C, "REGISTRO", os.path.join(self.dir, "hilos.json")),
                   mock.patch.object(C.traer_nube, "PROGRESO", self.progreso),
                   mock.patch.object(C.traer_nube, "CERROJOS", self.dir),
                   mock.patch.object(C.RN, "CerrojoReparto", lambda *a, **k: nullcontext()),
                   mock.patch.object(C.CM, "MEDIDORES", os.path.join(self.dir, "medidores.json")),
                   mock.patch.object(C.CM, "LIMITES", os.path.join(self.dir, "limites.json")),
                   mock.patch.object(C.CM, "SALUD", os.path.join(self.dir, "salud.json")),
                   mock.patch.object(CM, "PI_MODELOS", "/nonexistent/cloudroom-pi-modelos.json"),
                   mock.patch.dict(os.environ, {"STARSEED_CLOUDROOM_MODELO": "", "STARSEED_CLOUDROOM_PROYECTO": "proj"}),
                   mock.patch.object(C.traer_nube, "_colas_por_id", lambda: {
                       "A": ("cola-x.json", {"id": "A", "titulo": "uno", "ola": "1201H", "prompt": "haz A"}),
                       "B": ("cola-x.json", {"id": "B", "titulo": "dos", "prompt": "haz B"}),
                       "C": ("cola-x.json", {"id": "C", "titulo": "tres", "prompt": "haz C"})})]
        for p in parches:
            p.start()
            self.addCleanup(p.stop)

    @staticmethod
    def es(orden, *args):
        return orden[1:1 + len(args)] == list(args)

    def campo(self, orden, flag):
        return orden[orden.index(flag) + 1]

    def correr(self, spawn=None, env=None):
        """room-cli simulado: `cloud status` da NUBE, `cloud env list` las claves dadas y cada spawn
        abre un hilo (o lo que diga `spawn`)."""
        def run(orden, **kw):
            self.ordenes.append(orden)
            if self.es(orden, "cloud", "status"):
                return Hecho(out=json.dumps(NUBE))
            if self.es(orden, "cloud", "env", "list"):
                return Hecho(out=json.dumps(SOLO_GEMINI if env is None else env))
            if self.es(orden, "thread", "spawn"):
                if spawn:
                    return spawn(orden)
                return Hecho(out=json.dumps({"thread": {"id": "h-" + self.campo(orden, "--model")}}))
            return Hecho()
        return run

    def modelos(self):
        return [self.campo(o, "--model") for o in self.ordenes if self.es(o, "thread", "spawn")]


class RuedaDelCatalogo(Maquina):
    """La rueda solo usa ids del catálogo de la nube, gratis primero, y nunca los que piden clave."""

    def test_gratis_primero_y_solo_los_ids_del_catalogo(self):
        c = CM.evaluar_modelos(NUBE, {}, {}, {}, AHORA, declarados=[], nombres={"GEMINI_API_KEY"}, claves={})
        self.assertEqual([(h, m) for h, m, _ in c["candidatos"]],
                         [("opencode", "big-pickle"), ("opencode", "deepseek-v4.1-flash-free"),
                          ("opencode", "glm-5.3-flash-free"), ("codex", "gpt-6-luna")])

    def test_los_de_nvidia_que_piden_clave_fuera_de_la_rueda(self):
        c = CM.evaluar_modelos(NUBE, {}, {}, {}, AHORA, declarados=[], nombres={"GEMINI_API_KEY"}, claves={})
        self.assertFalse([m for _h, m, _ in c["candidatos"] if m.startswith(("nvidia/", "xkiro/"))])
        motivos = CM.texto_descartes(c["descartes"], maximo=9)
        self.assertIn("nvidia", motivos)

    def test_con_la_clave_de_nvidia_en_la_nube_entra_detras_de_los_gratis(self):
        claves = {"nvidia": "NVIDIA_API_KEY", "xkiro": "XKIRO_API_KEY"}
        nombres = {"NVIDIA_API_KEY", "XKIRO_API_KEY"}
        c = CM.evaluar_modelos(NUBE, {}, {}, {}, AHORA, declarados=[], nombres=nombres, claves=claves)
        self.assertEqual([(h, m) for h, m, _ in c["candidatos"]],
                         [("opencode", "big-pickle"), ("opencode", "deepseek-v4.1-flash-free"),
                          ("opencode", "glm-5.3-flash-free"), ("opencode", "nvidia/kimi-k3"),
                          ("opencode", "xkiro/qwen3-coder-plus"), ("opencode", "nvidia/deepseek-v4-pro"),
                          ("codex", "gpt-6-luna")])

    def test_sin_poder_leer_las_claves_no_se_filtra_nada(self):
        c = CM.evaluar_modelos(NUBE, {}, {}, {}, AHORA, declarados=[], nombres=None, claves={})
        self.assertEqual(len(c["candidatos"]), 7)  # los 6 de opencode y el de codex

    def test_la_rueda_de_lanzar_no_prueba_los_de_nvidia(self):
        r = C.lanzar(["A", "B", "C"], medio={"estado": "usable"}, ahora=AHORA, run=self.correr(), cli="room-cli")
        self.assertEqual(r["lanzadas"], ["A", "B", "C"])
        self.assertEqual(self.modelos(), ["big-pickle", "deepseek-v4.1-flash-free", "glm-5.3-flash-free"])
        catalogo = {m for h in NUBE["harnesses"] for m in [x["model"] for x in h["models"]]}
        self.assertTrue(set(self.modelos()) <= catalogo)  # nunca un id inventado

    def test_las_pruebas_nunca_ejecutan_room_cli_de_verdad(self):
        with mock.patch.object(C.subprocess, "run", side_effect=AssertionError("room-cli real")):
            r = C.lanzar(["A"], medio={"estado": "usable"}, ahora=AHORA, run=self.correr(), cli="room-cli")
        self.assertEqual(r["lanzadas"], ["A"])


class MensajeCompleto(Maquina):
    """El 400 de la nube se guarda ENTERO en el estado (antes se cortaba en 200 caracteres)."""

    def test_el_400_no_gasta_la_tarea_y_guarda_el_mensaje_completo(self):
        r = C.lanzar(["A"], medio={"estado": "usable"}, ahora=AHORA, cli="room-cli",
                     run=self.correr(spawn=lambda o: Hecho(rc=1, err=RECHAZO)))
        self.assertEqual(r["lanzadas"], [])
        self.assertEqual(len(self.modelos()), CM.MAX_MODELOS_POR_TAREA)  # probó los 3 candidatos
        p = json.load(open(self.progreso))
        self.assertEqual(p["A"]["estado"], "pendiente")  # la tarea no se gastó
        self.assertIn(RECHAZO, p["A"]["nota"])
        self.assertIn(RECHAZO, r["errores"][0])
        self.assertGreater(len(r["errores"][0]), 200)
        self.assertEqual(C.leer_registro(), [])

    def test_un_400_en_el_primero_se_releva_al_siguiente(self):
        def spawn(o):
            if self.campo(o, "--model") == "big-pickle":
                return Hecho(rc=1, err=RECHAZO)
            return Hecho(out=json.dumps({"thread": {"id": "h-ok"}}))
        r = C.lanzar(["A"], medio={"estado": "usable"}, ahora=AHORA, cli="room-cli", run=self.correr(spawn))
        self.assertEqual(r["lanzadas"], ["A"])
        self.assertEqual(r["modelos"], {"A": "opencode/deepseek-v4.1-flash-free"})
        self.assertEqual(C.leer_registro()[0]["modelos_rechazados"], ["opencode/big-pickle"])

    def test_el_mensaje_del_cli_se_corta_solo_donde_manda_la_prueba(self):
        self.assertEqual(C._json_cli(lambda o, **k: Hecho(rc=1, err="x" * 500), ["room-cli"], maximo=0)[1], "x" * 500)
        self.assertEqual(len(C._json_cli(lambda o, **k: Hecho(rc=1, err="y" * 500), ["room-cli"])[1]), 200)


if __name__ == "__main__":
    unittest.main()