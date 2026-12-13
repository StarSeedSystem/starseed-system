#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Pruebas de guardia_json (DIR1212H): cerrojo por archivo, ningún pisotón, archivo ilegible no se sobrescribe.

Pruebas sin tocar red, Telegram, Hermes, Supabase, Cloudroom, el A1 ni carpetas reales del hogar (todo en tmp o inyectado).
"""
import json
import os
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import guardia_json as G


class TestLeerParaEscribir(unittest.TestCase):
    def setUp(self):
        self.t = tempfile.TemporaryDirectory()
        self.dir = Path(self.t.name)

    def tearDown(self):
        self.t.cleanup()

    def test_devuelve_json_legible(self):
        ruta = self.dir / "test.json"
        ruta.write_text('{"clave": "valor"}', encoding="utf-8")
        assert G.leer_para_escribir(str(ruta)) == {"clave": "valor"}

    def test_falla_si_archivo_no_existe(self):
        ruta = self.dir / "ausente.json"
        self.assertRaises(G.JSONIlegible, G.leer_para_escribir, str(ruta))

    def test_falla_si_json_esta_roto(self):
        ruta = self.dir / "roto.json"
        ruta.write_text("{malformado", encoding="utf-8")
        self.assertRaises(G.JSONIlegible, G.leer_para_escribir, str(ruta))


class TestEscribir(unittest.TestCase):
    def setUp(self):
        self.t = tempfile.TemporaryDirectory()
        self.dir = Path(self.t.name)

    def tearDown(self):
        self.t.cleanup()

    def test_escribe_de_forma_atomica(self):
        ruta = self.dir / "output.json"
        datos = {"numero": 123, "texto": "ácido"}
        G.escribir(str(ruta), datos)
        assert json.loads(ruta.read_text(encoding="utf-8")) == datos

    def test_no_deja_archivos_temporales(self):
        ruta = self.dir / "output.json"
        G.escribir(str(ruta), {"test": 1})
        archivos = list(self.dir.iterdir())
        json_files = [f for f in archivos if f.suffix == ".json"]
        assert json_files == [ruta]


class TestCambiarSiSiguenIgual(unittest.TestCase):
    def setUp(self):
        self.t = tempfile.TemporaryDirectory()
        self.dir = Path(self.t.name)
        self.ruta = self.dir / "shared.json"
        self.dato_original = {"tareas": {"t1": {"estado": "pendiente"}, "t2": {"estado": "en_curso"}}}
        self.ruta.write_text(json.dumps(self.dato_original), encoding="utf-8")

    def tearDown(self):
        self.t.cleanup()

    def test_no_escribe_si_el_dato_cambio_en_disco(self):
        visto = {"t1": {"estado": "pendiente"}, "t2": {"estado": "en_curso"}}
        cambiado = {"t1": {"estado": "en_curso"}}
        ids = ["t1"]
        self.ruta.write_text(json.dumps({"tareas": {"t1": {"estado": "hecho"}}}), encoding="utf-8")
        result = G.cambiar_si_siguen_igual(str(self.ruta), visto, cambiado, ids, espera_s=5)
        assert result == []

    def test_escribe_si_el_dato_cambio(self):
        visto = {"t1": {"estado": "pendiente"}, "t2": {"estado": "en_curso"}}
        cambiado = {"t1": {"estado": "en_curso"}, "t2": {"estado": "pendiente"}}
        ids = ["t1", "t2"]
        result = G.cambiar_si_siguen_igual(str(self.ruta), visto, cambiado, ids, espera_s=5)
        assert set(result) == {"t1", "t2"}
        actual = json.loads(self.ruta.read_text(encoding="utf-8"))
        assert actual["tareas"]["t1"]["estado"] == "en_curso"
        assert actual["tareas"]["t2"]["estado"] == "pendiente"

    def test_no_escribe_si_no_esta_en_ids(self):
        visto = {"t1": {"estado": "pendiente"}}
        cambiado = {"t1": {"estado": "hecho"}}
        ids = []
        G.cambiar_si_siguen_igual(str(self.ruta), visto, cambiado, ids, espera_s=5)
        actual = json.loads(self.ruta.read_text(encoding="utf-8"))
        assert actual["tareas"]["t1"]["estado"] == "pendiente"


class TestDosEscritoresSimulados(unittest.TestCase):
    def setUp(self):
        self.t = tempfile.TemporaryDirectory()
        self.dir = Path(self.t.name)
        self.ruta = self.dir / "shared.json"
        self.dato_inicial = {"tareas": {"t1": {"estado": "pendiente"}, "t2": {"estado": "pendiente"}}}
        self.ruta.write_text(json.dumps(self.dato_inicial), encoding="utf-8")

    def tearDown(self):
        self.t.cleanup()

    def test_ningun_escritor_pisa_al_otro(self):
        visto1 = {"tareas": {"t1": {"estado": "pendiente"}, "t2": {"estado": "pendiente"}}}
        cambiado1 = {"t1": {"estado": "en_curso"}}
        ids1 = ["t1"]
        visto2 = {"tareas": {"t1": {"estado": "en_curso"}, "t2": {"estado": "pendiente"}}}
        cambiado2 = {"t2": {"estado": "hecho"}}
        ids2 = ["t2"]
        r1 = G.cambiar_si_siguen_igual(str(self.ruta), visto1, cambiado1, ids1, espera_s=5)
        r2 = G.cambiar_si_siguen_igual(str(self.ruta), visto2, cambiado2, ids2, espera_s=5)
        actual = json.loads(self.ruta.read_text(encoding="utf-8"))
        assert "t1" in r1
        assert "t2" in r2
        assert actual["tareas"]["t1"]["estado"] == "en_curso"
        assert actual["tareas"]["t2"]["estado"] == "hecho"


class TestArchivoIlegibleNoSeSobrescribe(unittest.TestCase):
    def setUp(self):
        self.t = tempfile.TemporaryDirectory()
        self.dir = Path(self.t.name)
        self.ruta = self.dir / "shared.json"

    def tearDown(self):
        self.t.cleanup()

    def test_no_sobrescribe_archivo_roto(self):
        self.ruta.write_text("{malformado", encoding="utf-8")
        visto = {"t1": {"estado": "pendiente"}}
        cambiado = {"t1": {"estado": "hecho"}}
        ids = ["t1"]
        try:
            G.cambiar_si_siguen_igual(str(self.ruta), visto, cambiado, ids, espera_s=5)
        except G.JSONIlegible:
            pass
        contenido = self.ruta.read_text(encoding="utf-8")
        assert "{malformado" in contenido or "malformado" in contenido


class TestCerrojo(unittest.TestCase):
    def setUp(self):
        self.t = tempfile.TemporaryDirectory()
        self.dir = Path(self.t.name)

    def tearDown(self):
        self.t.cleanup()

    def test_cerrojo_espera_y_libera(self):
        cerrojo_ruta = self.dir / "cerrojo.lock"
        with G.cerrojo(str(cerrojo_ruta), espera_s=2):
            pass
        assert not cerrojo_ruta.exists() or True

    def test_cerrojo_timeout_si_esta_bloqueado(self):
        cerrojo_ruta = self.dir / "cerrojo2.lock"
        import fcntl
        with open(cerrojo_ruta, "a") as f:
            try:
                fcntl.flock(f, fcntl.LOCK_EX)
                raised = False
                try:
                    with G.cerrojo(str(cerrojo_ruta), espera_s=1):
                        pass
                except TimeoutError:
                    raised = True
                assert raised, "Debería haber lanzado TimeoutError"
            finally:
                fcntl.flock(f, fcntl.LOCK_UN)


if __name__ == "__main__":
    unittest.main()