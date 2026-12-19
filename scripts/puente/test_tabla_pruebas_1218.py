#!/usr/bin/env python3
"""PRU1218D · Tabla de pruebas: registro, importación sin duplicados, id estable (tmp)."""
from __future__ import annotations

import json
import os
import sys
import tempfile
import unittest
from contextlib import redirect_stdout
from io import StringIO
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import tabla_pruebas as TP  # noqa: E402


class Logica(unittest.TestCase):
    def setUp(self):
        self.dir = tempfile.mkdtemp()
        os.environ["STARSEED_PRODUCCION_DIR"] = self.dir

    def tearDown(self):
        os.environ.pop("STARSEED_PRODUCCION_DIR", None)

    def _leer_tabla(self) -> list[dict]:
        ruta = TP.ruta_tabla()
        if not ruta.exists():
            return []
        eventos = []
        for linea in ruta.read_text(encoding="utf-8").splitlines():
            linea = linea.strip()
            if linea:
                eventos.append(json.loads(linea))
        return eventos

    def test_registrar_y_no_duplica(self):
        ok1 = TP.registrar(
            id="pru-1",
            titulo="Primera prueba",
            tipo="unitaria",
            area="core",
            plataforma="linux",
            version="1.0.0",
        )
        self.assertTrue(ok1)
        ok2 = TP.registrar(
            id="pru-1",
            titulo="Segunda prueba (mismo id)",
            tipo="integracion",
            area="core",
            plataforma="linux",
            version="1.0.0",
        )
        self.assertFalse(ok2)
        eventos = self._leer_tabla()
        self.assertEqual(len(eventos), 1)
        self.assertEqual(eventos[0]["accion"]["prueba"]["id"], "pru-1")
        self.assertEqual(eventos[0]["accion"]["prueba"]["titulo"], "Primera prueba")

    def test_registrar_valida_tipo_estado_resultado(self):
        with self.assertRaises(ValueError):
            TP.registrar(id="x", titulo="x", tipo="invalido", area="x", plataforma="x", version="x")
        with self.assertRaises(ValueError):
            TP.registrar(id="x", titulo="x", tipo="unitaria", area="x", plataforma="x", version="x", estado="invalido")
        with self.assertRaises(ValueError):
            TP.registrar(id="x", titulo="x", tipo="unitaria", area="x", plataforma="x", version="x", resultado="invalido")

    def test_id_estable_determinista(self):
        a = TP._id_estable("comp", "36", "c1")
        b = TP._id_estable("comp", "36", "c1")
        self.assertEqual(a, b)
        self.assertEqual(len(a), 16)

    def test_importar_comprobaciones(self):
        # Crear archivo de comprobaciones
        datos = {
            "formato": 1,
            "pruebas": {
                "36": {
                    "version": "0.5.1-prueba.36",
                    "sha": "a8051ea953",
                    "comprobaciones": [
                        {"id": "c1", "texto": "Tres llamadas Bluetooth", "aparato": "Mac", "estado": "bien", "nota": "", "senal": "llamada-ble"},
                        {"id": "c2", "texto": "Cámara iPhone", "aparato": "Mac", "estado": "falla", "nota": "selector vacío"},
                    ],
                    "aprobacion": None,
                }
            },
        }
        TP.ruta_comprobaciones().write_text(json.dumps(datos), encoding="utf-8")

        n = TP._importar_comprobaciones(datos)
        self.assertEqual(n, 2)
        eventos = self._leer_tabla()
        self.assertEqual(len(eventos), 2)
        for ev in eventos:
            prueba = ev["accion"]["prueba"]
            self.assertEqual(prueba["tipo"], "aparato")
            self.assertEqual(prueba["area"], "prueba-36")
            self.assertIn("origen: comprobacion", prueba["observacionesFuturas"][0])

    def test_importar_comprobaciones_idempotente(self):
        datos = {
            "formato": 1,
            "pruebas": {
                "36": {
                    "version": "0.5.1-prueba.36",
                    "sha": "a8051ea953",
                    "comprobaciones": [{"id": "c1", "texto": "Tres llamadas", "aparato": "Mac", "estado": "bien"}],
                }
            },
        }
        TP.ruta_comprobaciones().write_text(json.dumps(datos), encoding="utf-8")
        TP._importar_comprobaciones(datos)
        TP._importar_comprobaciones(datos)  # segunda vez
        eventos = self._leer_tabla()
        self.assertEqual(len(eventos), 1)  # no duplica

    def test_importar_bateria(self):
        datos = {
            "bateria": "1128",
            "pruebas": [
                {"id": "B1-MBMX-WIFI", "titulo": "Enlace wifi Mac-Maggabox", "bloque": "B1", "antena": "wifi", "aparatos": ["mac", "maggabox"], "par": "mac↔maggabox"},
                {"id": "B2-MB-MX", "titulo": "Mensaje malla Mac→Maggabox", "bloque": "B2", "antena": "malla", "aparatos": ["mac", "maggabox"], "par": "mac→maggabox"},
            ],
        }
        TP.ruta_bateria().write_text(json.dumps(datos), encoding="utf-8")

        n = TP._importar_bateria(datos)
        self.assertEqual(n, 2)
        eventos = self._leer_tabla()
        self.assertEqual(len(eventos), 2)
        versiones = {ev["accion"]["prueba"]["version"] for ev in eventos}
        self.assertEqual(versiones, {"1128-B1", "1128-B2"})
        for ev in eventos:
            prueba = ev["accion"]["prueba"]
            self.assertIn(prueba["tipo"], ("aparato", "malla-por-capa"))

    def test_importar_bateria_idempotente(self):
        datos = {
            "bateria": "1128",
            "pruebas": [{"id": "B1-MBMX-WIFI", "titulo": "Enlace wifi", "bloque": "B1", "antena": "wifi", "aparatos": ["mac", "maggabox"]}],
        }
        TP.ruta_bateria().write_text(json.dumps(datos), encoding="utf-8")
        TP._importar_bateria(datos)
        TP._importar_bateria(datos)
        eventos = self._leer_tabla()
        self.assertEqual(len(eventos), 1)

    def test_importar_catalogo_malla_md_no_existe(self):
        # El archivo no existe en el repo de prueba
        n = TP._importar_catalogo_malla_md(Path("/no/existe/catalogo-malla-completo-1130.md"))
        self.assertEqual(n, 0)

    def test_importar_todo(self):
        # Comprobaciones
        comp = {"formato": 1, "pruebas": {"36": {"version": "v1", "sha": "abc", "comprobaciones": [{"id": "c1", "texto": "test", "aparato": "Mac", "estado": "bien"}]}}}
        TP.ruta_comprobaciones().write_text(json.dumps(comp), encoding="utf-8")
        # Batería
        bat = {"bateria": "1128", "pruebas": [{"id": "B1-TEST", "titulo": "Test", "bloque": "B1", "antena": "wifi", "aparatos": ["mac"]}]}
        TP.ruta_bateria().write_text(json.dumps(bat), encoding="utf-8")

        res = TP.importar_todo()
        self.assertEqual(res["comprobaciones"], 1)
        self.assertEqual(res["bateria"], 1)
        self.assertEqual(res["catalogo_malla"], 0)
        eventos = self._leer_tabla()
        self.assertEqual(len(eventos), 2)


class Comando(unittest.TestCase):
    def setUp(self):
        self.dir = tempfile.mkdtemp()
        os.environ["STARSEED_PRODUCCION_DIR"] = self.dir

    def tearDown(self):
        os.environ.pop("STARSEED_PRODUCCION_DIR", None)

    def _correr(self, *args: str) -> tuple[int, str]:
        out = StringIO()
        with redirect_stdout(out):
            rc = TP.main(list(args))
        return rc, out.getvalue()

    def test_cli_registrar(self):
        rc, out = self._correr("registrar", "cli-1", "Prueba CLI", "unitaria", "core", "linux", "1.0.0")
        self.assertEqual(rc, 0)
        self.assertIn("registrada: cli-1", out)
        rc2, out2 = self._correr("registrar", "cli-1", "Otra", "integracion", "core", "linux", "1.0.0")
        self.assertEqual(rc2, 1)
        self.assertIn("ya existe: cli-1", out2)

    def test_cli_importar(self):
        comp = {"formato": 1, "pruebas": {"36": {"version": "v1", "sha": "abc", "comprobaciones": [{"id": "c1", "texto": "test", "aparato": "Mac", "estado": "bien"}]}}}
        TP.ruta_comprobaciones().write_text(json.dumps(comp), encoding="utf-8")
        rc, out = self._correr("importar")
        self.assertEqual(rc, 0)
        self.assertIn("comprobaciones: 1", out)
        self.assertIn("total: 1", out)


if __name__ == "__main__":
    unittest.main()
