#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Pruebas del registro de versiones por capa y de la petición de compilar. Todo en tmp."""
import json
import os
import subprocess
import sys
import tempfile
import unittest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import versiones_capas as V  # noqa: E402

SHA = "b" * 40


class Registro(unittest.TestCase):
    def setUp(self):
        self.d = tempfile.mkdtemp()
        self.ruta = os.path.join(self.d, "mando", "versiones-capas.jsonl")

    def test_fila_valida_y_rechaza(self):
        f = V.fila("interfaz", "la web", SHA, cambios=["a"] * 20, tareas=["T1"])
        self.assertEqual((f["estado"], f["canal"], f["quien"]), ("aplicada", "general", "autopublicacion"))
        self.assertEqual(len(f["cambios"]), 12)
        for malo in (dict(capa="x"), dict(capa="datos", estado="rara"), dict(capa="datos", canal="otro")):
            with self.assertRaises(ValueError):
                V.fila(malo.pop("capa"), "m", SHA, **malo)

    def test_escribe_y_lee_saltando_lineas_rotas(self):
        n = V.registrar([V.fila("datos", "m", SHA), V.fila("nativa", "m2", SHA, estado="en-lista")], ruta=self.ruta)
        self.assertEqual(n, 2)
        with open(self.ruta, "a") as f:
            f.write("esto no es json\n\n[1,2]\n")
        V.registrar([V.fila("sw", "m3", SHA)], ruta=self.ruta)
        filas = V.leer(ruta=self.ruta)
        self.assertEqual([x["capa"] for x in filas], ["datos", "nativa", "sw"])
        self.assertEqual([x["capa"] for x in V.leer(limite=2, ruta=self.ruta)], ["nativa", "sw"])
        with open(self.ruta) as f:
            self.assertEqual(sum(1 for _ in f), 6)  # solo se añade

    def test_leer_sin_archivo_y_registrar_vacio(self):
        self.assertEqual(V.leer(ruta=os.path.join(self.d, "no.jsonl")), [])
        self.assertEqual(V.registrar([], ruta=self.ruta), 0)
        self.assertFalse(os.path.exists(self.ruta))

    def test_gitignore_se_completa_si_no_estaba_ignorado(self):
        raiz = os.path.join(self.d, "repo")
        os.makedirs(raiz)
        subprocess.run(["git", "init", "-q"], cwd=raiz, check=True)
        ruta = V.ruta_por_defecto(raiz)
        self.assertTrue(V.asegurar_ignorado(ruta, raiz))
        with open(os.path.join(raiz, ".gitignore")) as f:
            gi = f.read()
        self.assertIn(V.RUTA_RELATIVA, gi.splitlines())
        self.assertTrue(V.asegurar_ignorado(ruta, raiz))  # ya ignorado: no duplica
        with open(os.path.join(raiz, ".gitignore")) as f:
            self.assertEqual(f.read().count(V.RUTA_RELATIVA), 1)

    def test_gitignore_fuera_de_un_repo_no_lanza(self):
        self.assertFalse(V.asegurar_ignorado(os.path.join(self.d, "x", "a.jsonl"), self.d))


class PeticionCompilar(unittest.TestCase):
    def test_peticion_valida_con_campos_del_contrato(self):
        import director_pruebas_logica as D
        d = tempfile.mkdtemp()
        pid = V.pedir_compilacion(d, SHA, ["uno", "dos"], importante=False, ahora=1_800_000_000)
        ruta = os.path.join(d, "pruebas-peticiones", pid + ".json")
        with open(ruta) as f:
            pet = json.load(f)
        self.assertEqual((pet["accion"], pet["sha"], pet["origen"], pet["importante"]),
                         ("compilar", SHA, "autopublicacion", False))
        self.assertEqual(pet["cambios"], ["uno", "dos"])
        self.assertNotIn("aprobada_por_dueno", pet)
        ok, motivo = D.validar_peticion(pet, pid + ".json", 1_800_000_000)
        self.assertIsNotNone(ok, motivo)

    def test_sha_malo_no_deja_archivo(self):
        d = tempfile.mkdtemp()
        with self.assertRaises(ValueError):
            V.pedir_compilacion(d, "zzz", [])
        self.assertFalse(os.path.exists(os.path.join(d, "pruebas-peticiones")))


if __name__ == "__main__":
    unittest.main()
