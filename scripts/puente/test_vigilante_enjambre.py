# -*- coding: utf-8 -*-
"""Pruebas de COL1201D: una cola auto por día, sin duplicados, y archivado manual.

Todo corre sobre carpetas temporales: ni red, ni GitHub, ni Telegram, ni A1,
ni credenciales reales, ni procesos.
"""

import datetime
import importlib.util
import json
import os
import sys
import tempfile
import unittest
from unittest import mock

DIRECTORIO = os.path.dirname(os.path.abspath(__file__))
if DIRECTORIO not in sys.path:
    sys.path.insert(0, DIRECTORIO)

_spec = importlib.util.spec_from_file_location(
    "vigilante_enjambre", os.path.join(DIRECTORIO, "vigilante-enjambre.py")
)
vig = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(vig)


def _escribir(ruta, contenido):
    with open(ruta, "w", encoding="utf-8") as f:
        json.dump(contenido, f, ensure_ascii=False)


def _leer(ruta):
    with open(ruta, encoding="utf-8") as f:
        return json.load(f)


class TestColaDelDia(unittest.TestCase):
    def test_un_solo_archivo_por_dia(self):
        fijo = datetime.datetime(2026, 12, 2, 9, 30, 15)
        self.assertEqual(vig.cola_del_dia(fijo), "cola-auto-20261202.json")

    def test_dos_arranques_del_mismo_dia_actualizan_el_mismo_archivo(self):
        with tempfile.TemporaryDirectory() as olas:
            nombre = vig.cola_del_dia(datetime.datetime(2026, 12, 2, 8, 0))
            uno = vig.preparar_cola(olas, nombre, [{"id": "A1"}], {})
            vig._escribir_cola(os.path.join(olas, nombre), uno)
            dos = vig.preparar_cola(olas, nombre, [{"id": "B2"}], {})
            vig._escribir_cola(os.path.join(olas, nombre), dos)
            self.assertEqual([t["id"] for t in _leer(os.path.join(olas, nombre))], ["A1", "B2"])
            self.assertEqual(os.listdir(olas), [nombre])


class TestFiltradoDeTandas(unittest.TestCase):
    def test_no_reencola_lo_que_ya_esta_en_otra_cola_auto(self):
        with tempfile.TemporaryDirectory() as olas:
            _escribir(os.path.join(olas, "cola-auto-20261201.json"), [{"id": "YA"}])
            nueva = vig.preparar_cola(olas, "cola-auto-20261202.json", [{"id": "YA"}, {"id": "NO"}], {})
            self.assertEqual([t["id"] for t in nueva], ["NO"])

    def test_no_reencola_estados_terminales(self):
        progreso = {
            "commit": {"estado": "commit"},
            "integrada": {"estado": "integrada"},
            "sustituida": {"estado": "sustituida"},
            "rechazada": {"estado": "rechazada"},
            "pendiente": {"estado": "pendiente"},
        }
        tareas = [{"id": k} for k in progreso]
        salida = vig.filtrar_tanda(tareas, set(), progreso)
        self.assertEqual([t["id"] for t in salida], ["pendiente"])

    def test_deduplica_dentro_de_la_misma_tanda(self):
        salida = vig.filtrar_tanda([{"id": "A"}, {"id": "A"}, {"id": "B"}], set(), {})
        self.assertEqual([t["id"] for t in salida], ["A", "B"])

    def test_lanzar_escribe_el_archivo_del_dia_y_no_arranca_dos_veces(self):
        with tempfile.TemporaryDirectory() as olas:
            with mock.patch.object(vig, "OLAS", olas), mock.patch.object(vig, "subprocess"):
                vig.lanzar([{"id": "A"}], trabajadores=2)
                vig.lanzar([{"id": "A"}, {"id": "B"}], trabajadores=2)
            nombres = [n for n in os.listdir(olas) if n.endswith(".json")]
            self.assertEqual(nombres, [vig.cola_del_dia()])
            self.assertEqual(
                [t["id"] for t in _leer(os.path.join(olas, nombres[0]))], ["A", "B"]
            )


class TestArchivado(unittest.TestCase):
    def test_solo_mueve_colas_con_todas_las_tareas_terminales(self):
        with tempfile.TemporaryDirectory() as olas:
            _escribir(os.path.join(olas, "cola-auto-20261130.json"), [{"id": "A"}])
            _escribir(os.path.join(olas, "cola-auto-20261201.json"), [{"id": "B"}])
            _escribir(
                os.path.join(olas, "progreso.json"),
                {"A": {"estado": "commit"}, "B": {"estado": "pendiente"}},
            )
            movidos = vig.archivar(olas=olas)
            self.assertEqual(movidos, ["cola-auto-20261130.json"])
            self.assertTrue(os.path.isfile(os.path.join(olas, "archivo", movidos[0])))
            self.assertTrue(os.path.isfile(os.path.join(olas, "cola-auto-20261201.json")))

    def test_nunca_borra_y_arrastra_el_latido(self):
        with tempfile.TemporaryDirectory() as olas:
            _escribir(os.path.join(olas, "cola-auto-20261130.json"), [{"id": "A"}])
            _escribir(os.path.join(olas, "latidos-cola-auto-20261130.json"), {})
            _escribir(os.path.join(olas, "progreso.json"), {"A": {"estado": "rechazada"}})
            vig.archivar(olas=olas)
            destino = os.path.join(olas, "archivo")
            self.assertTrue(os.path.isfile(os.path.join(destino, "cola-auto-20261130.json")))
            self.assertTrue(os.path.isfile(os.path.join(destino, "latidos-cola-auto-20261130.json")))
            self.assertFalse(os.path.exists(os.path.join(olas, "cola-auto-20261130.json")))

    def test_simular_no_mueve_nada(self):
        with tempfile.TemporaryDirectory() as olas:
            _escribir(os.path.join(olas, "cola-auto-20261130.json"), [{"id": "A"}])
            _escribir(os.path.join(olas, "progreso.json"), {"A": {"estado": "integrada"}})
            movidos = vig.archivar(olas=olas, simular=True)
            self.assertEqual(movidos, ["cola-auto-20261130.json"])
            self.assertTrue(os.path.isfile(os.path.join(olas, "cola-auto-20261130.json")))
            self.assertFalse(os.path.isdir(os.path.join(olas, "archivo")))

    def test_el_modo_archivar_por_cli_simula_sin_mover(self):
        with tempfile.TemporaryDirectory() as olas:
            _escribir(os.path.join(olas, "cola-auto-20261130.json"), [{"id": "A"}])
            _escribir(os.path.join(olas, "progreso.json"), {"A": {"estado": "commit"}})
            with mock.patch.object(vig, "OLAS", olas), mock.patch("builtins.print"):
                self.assertEqual(vig.main(["--archivar", "--simular"]), 0)
            self.assertTrue(os.path.isfile(os.path.join(olas, "cola-auto-20261130.json")))

    def test_una_cola_ilegible_se_deja_quieta(self):
        with tempfile.TemporaryDirectory() as olas:
            with open(os.path.join(olas, "cola-auto-20261130.json"), "w", encoding="utf-8") as f:
                f.write("{roto")
            self.assertEqual(vig.archivar(olas=olas), [])
            self.assertTrue(os.path.isfile(os.path.join(olas, "cola-auto-20261130.json")))


if __name__ == "__main__":
    unittest.main()
