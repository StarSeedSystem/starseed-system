# -*- coding: utf-8 -*-
"""(SUP1219G, 2026-12-19) `starseed-puente integrada` solo marca lo que está en main de verdad.

Del 15 al 18-12 una pasada automática dio por integradas unas cuarenta tareas que habían fallado o esperaban decisión;
su trabajo se quedó en las ramas y nadie volvió a tocarlas."""
import contextlib
import importlib.util
import io
import json
import os
import shutil
import subprocess
import tempfile
import unittest
from unittest import mock

_ESPEC = importlib.util.spec_from_file_location(
    "puente_cli_integrada_1219", os.path.join(os.path.dirname(os.path.abspath(__file__)), "puente.py"))
puente = importlib.util.module_from_spec(_ESPEC)
_ESPEC.loader.exec_module(puente)

ENTORNO = dict(os.environ, GIT_CONFIG_GLOBAL="/dev/null", GIT_CONFIG_SYSTEM="/dev/null", GIT_AUTHOR_NAME="p",
               GIT_AUTHOR_EMAIL="p@p", GIT_COMMITTER_NAME="p", GIT_COMMITTER_EMAIL="p@p")


class Integrada(unittest.TestCase):
    def setUp(self):
        self.raiz = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, self.raiz, True)
        self._git("init", "-q", "-b", "main")
        self.hecho = self._commit("1214 · Traductor · TRD1214Ab: subtítulos")
        self.otro = self._commit("arreglo a mano, sin nombrar la tarea")
        self._git("checkout", "-q", "-b", "ola/TRD1214A")
        self.en_rama = self._commit("salvavidas · TRD1214A: trabajo del agente antes de las puertas")
        self._git("checkout", "-q", "main")
        self.progreso = os.path.join(self.raiz, "progreso.json")
        with open(self.progreso, "w", encoding="utf-8") as f:
            json.dump({"TRD1214A": {"estado": "fallo_tsc"}, "TRD1214Ab": {"estado": "en_curso"}}, f)
        for p in (mock.patch.object(puente, "RAIZ", self.raiz), mock.patch.object(puente, "OLAS", self.raiz),
                  mock.patch.object(puente, "CERROJO_PROGRESO", os.path.join(self.raiz, "c.lock")),
                  mock.patch.object(puente, "decir", lambda *a, **k: {})):
            p.start()
            self.addCleanup(p.stop)

    def _git(self, *args):
        return subprocess.run(["git", "-C", self.raiz, *args], env=ENTORNO, check=True, capture_output=True, text=True).stdout.strip()

    def _commit(self, asunto):
        self._git("commit", "-q", "--allow-empty", "-m", asunto)
        return self._git("rev-parse", "HEAD")

    def _integrada(self, ids, sha=""):
        salida = io.StringIO()
        with contextlib.redirect_stdout(salida):
            rc = puente.cmd_integrada(ids, sha)
        with open(self.progreso, encoding="utf-8") as f:
            return rc, json.load(f), salida.getvalue()

    def test_lo_que_solo_esta_en_su_rama_no_se_marca(self):
        rc, p, salida = self._integrada(["TRD1214A"])
        self.assertEqual((1, "fallo_tsc"), (rc, p["TRD1214A"]["estado"]))
        self.assertIn("Ningún commit de main la nombra", salida)

    def test_lo_que_esta_en_main_se_marca_con_su_commit(self):
        _, p, salida = self._integrada(["TRD1214Ab", "TRD1214A"])
        self.assertEqual("commit", p["TRD1214Ab"]["estado"])
        self.assertTrue(self.hecho.startswith(p["TRD1214Ab"]["sha"]))
        self.assertEqual("fallo_tsc", p["TRD1214A"]["estado"])
        self.assertIn("TRD1214A: no la marco", salida)

    def test_con_sha_tiene_que_ser_un_commit_de_main(self):
        self.assertEqual("commit", self._integrada(["TRD1214A"], self.otro)[1]["TRD1214A"]["estado"])
        for malo in (self.en_rama, "auto", "f" * 40):
            self.assertEqual(1, self._integrada(["TRD1214Ab"], malo)[0], malo)


if __name__ == "__main__":
    unittest.main()
