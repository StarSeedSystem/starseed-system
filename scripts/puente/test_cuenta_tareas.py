#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""POT1223A · cada tarea cae en una sola clase, la suma es el total y lo desconocido nunca es «hecha»."""
import contextlib
import io
import json
import os
import subprocess
import sys
import tempfile
import unittest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import cuenta_tareas as C  # noqa: E402

PUB, LOCAL = "a1b2c3d" + "0" * 33, "b2c3d4e" + "1" * 33


def clase(entrada, publicados=frozenset({PUB}), locales=frozenset({PUB, LOCAL})):
    r = C.contar([[{"id": "X"}]], {"X": entrada}, publicados, locales)
    assert r["total"] == sum(r["clases"].values()) == 1
    return next(c for c, n in r["clases"].items() if n)


class Contar(unittest.TestCase):
    def test_cada_estado_en_su_clase(self):
        for entrada, esperada in (
            ({"estado": "commit", "sha": PUB}, "publicada"),
            ({"estado": "commit", "nota": "a1b2c3d · revisión ok"}, "publicada"),
            ({"estado": "hecho", "sha": "b2c3d4e"}, "solo_en_la_mac"),
            ({"estado": "commit", "sha": "reconciliado-en-main"}, "integrada_sin_sha"),
            ({"estado": "integrada", "sha": "fffffff"}, "integrada_sin_sha"),
            ({"estado": "commit", "nota": "integrada en main desde un IDE"}, "integrada_sin_sha"),
            ({"estado": "informe"}, "informe"),
            ({"estado": "sustituida", "sha": PUB}, "sustituida"),
            ({"estado": "descartada"}, "no_aplicada"),
            ({"estado": "rechazada"}, "no_aplicada"),
            ({"estado": "no_aplica"}, "no_aplicada"),
            ({"estado": "no-aplica"}, "no_aplicada"),
            ({"estado": "sin_cambios"}, "abierta"),
            ({"estado": "fallo_tsc"}, "abierta"),
            ({}, "abierta"),
            ({"estado": "terminadísima", "sha": PUB}, "sin_clasificar"),
        ):
            with self.subTest(entrada=entrada):
                self.assertEqual(clase(entrada), esperada)

    def test_sin_origin_no_se_afirma_que_solo_esta_en_la_mac(self):
        self.assertEqual(clase({"estado": "commit", "sha": LOCAL}, publicados=None), "integrada_sin_sha")

    def test_sin_repetir_ids_y_la_suma_es_el_total(self):
        colas = [[{"id": "A"}, {"id": "B"}, "ruido", {"titulo": "sin id"}], {"tareas": [{"id": "B"}, {"id": "C"}]}, {}]
        prog = {"A": {"estado": "commit", "sha": PUB}, "B": {"estado": "raro"}, "Z": {"estado": "informe"}, "_v": 3}
        r = C.contar(colas, prog, {PUB}, {PUB})
        self.assertEqual((r["total"], sum(r["clases"].values()), r["fuera_de_colas"]), (4, 4, 1))
        self.assertEqual(r["clases"]["abierta"], 1)  # C, que nadie ha empezado
        self.assertEqual(r["estados_desconocidos"], {"raro": 1})


class Orden(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.raiz, self.salida = tmp.name, os.path.join(tmp.name, "casa", "cuenta-tareas.json")
        self.olas = os.path.join(self.raiz, "starseed_memory_root", "olas")
        os.makedirs(self.olas)

    def git(self, *args):
        return subprocess.run(["git", "-c", "user.name=p", "-c", "user.email=p@example.invalid",
                               "-c", "commit.gpgsign=false", *args],
                              cwd=self.raiz, check=True, capture_output=True, text=True).stdout.strip()

    def guardar(self, nombre, texto):
        with open(os.path.join(self.olas, nombre), "w", encoding="utf-8") as f:
            f.write(texto)

    def correr(self, *argv):
        fuera = io.StringIO()
        with contextlib.redirect_stdout(fuera), contextlib.redirect_stderr(io.StringIO()):
            return C.main(list(argv), raiz=self.raiz, salida=self.salida), fuera.getvalue()

    def test_de_las_colas_y_git_al_archivo(self):
        self.git("init", "-q", "-b", "main")
        self.git("commit", "-q", "--allow-empty", "-m", "uno")
        self.git("update-ref", "refs/remotes/origin/main", "HEAD")
        uno = self.git("rev-parse", "--short", "HEAD")
        self.git("commit", "-q", "--allow-empty", "-m", "dos")
        dos = self.git("rev-parse", "--short", "HEAD")
        self.guardar("cola-a.json", json.dumps([{"id": "A"}, {"id": "B"}]))
        self.guardar("cola-b.json", json.dumps({"tareas": [{"id": "C"}]}))
        self.guardar("cola-rota.json", "{")
        self.guardar("progreso.json", json.dumps({"A": {"estado": "commit", "nota": uno + " · revisión ok"},
                                                  "B": {"estado": "commit", "nota": dos + " · revisión ok"}}))
        rc, texto = self.correr("--json")
        with open(self.salida, encoding="utf-8") as f:
            datos = json.load(f)
        self.assertEqual((rc, json.loads(texto)), (0, datos))
        self.assertEqual({c: n for c, n in datos["clases"].items() if n},
                         {"publicada": 1, "solo_en_la_mac": 1, "abierta": 1})
        self.assertEqual((datos["colas_ilegibles"], datos["ramas_sin_leer"]), (["cola-rota.json"], []))
        self.assertTrue(datos["generado"])
        self.assertEqual(os.listdir(os.path.dirname(self.salida)), ["cuenta-tareas.json"])  # sin temporales

    def test_sin_progreso_legible_no_da_cifra(self):
        self.guardar("progreso.json", "{medio")
        self.assertEqual(self.correr()[0], 1)
        self.assertFalse(os.path.exists(self.salida))


if __name__ == "__main__":
    unittest.main()
