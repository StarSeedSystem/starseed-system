# -*- coding: utf-8 -*-
"""SUP1205G · la puerta de lo nativo de traer_nube ya no llama a cargo.

Antes: `cargo check --target linux` en una carpeta sin Cargo.toml → 118 rebotes desde ENJ1126A.
Todo aquí es hermético: un corredor falso que apunta las órdenes; no se ejecuta cargo, rustfmt ni vitest.
"""
import contextlib
import os
import sys
import tempfile
import unittest
from unittest import mock

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import traer_nube as T  # noqa: E402

LECTORA = "src/lib/nativa/__tests__/contrato-rust.test.ts"
LISTA = [LECTORA, "src/lib/nativa/__tests__/otra.test.ts"]
TEXTOS = {LECTORA: 'rust("lib.rs"); leer("src/lib.rs")', "src/lib/nativa/__tests__/otra.test.ts": "nada"}


class Corredor:
    """Apunta las órdenes; `respuestas` por nombre de programa → (rc, salida)."""

    def __init__(self, **respuestas):
        self.ordenes = []
        self.respuestas = respuestas

    def __call__(self, cwd, orden, timeout, memoria=None):
        self.ordenes.append(list(orden))
        prog = orden[0]
        if prog == "npx":
            prog = "vitest"
        return self.respuestas.get(prog, (0, ""))

    def programas(self):
        return [o[0] for o in self.ordenes]


class PuertaNativa(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.cwd = self.tmp.name
        os.makedirs(os.path.join(self.cwd, "native/src-tauri/src"))
        with open(os.path.join(self.cwd, "native/src-tauri/src/lib.rs"), "w") as f:
            f.write("fn main() {}\n")
        p = mock.patch.object(T.time, "sleep", lambda s: None)
        p.start()
        self.addCleanup(p.stop)
        self.addCleanup(self.tmp.cleanup)

    def correr(self, corredor, cambiados=("native/src-tauri/src/lib.rs",), lectoras=True):
        return T._puerta_nativa(self.cwd, list(cambiados), correr=corredor,
                                listar=lambda: LISTA if lectoras else [], leer=TEXTOS.get)

    def test_rs_llama_a_rustfmt_y_nunca_a_cargo(self):
        k = Corredor()
        ok, det = self.correr(k, lectoras=False)
        self.assertTrue(ok, det)
        self.assertEqual(k.ordenes, [["rustfmt", "--edition", "2021", "--emit", "stdout", "native/src-tauri/src/lib.rs"]])
        self.assertNotIn("cargo", k.programas())

    def test_rustfmt_rc_distinto_de_cero_falla(self):
        ok, det = self.correr(Corredor(rustfmt=(1, "error: expected item")), lectoras=False)
        self.assertFalse(ok)
        self.assertIn("rustfmt no analiza native/src-tauri/src/lib.rs", det)
        self.assertIn("expected item", det)

    def test_sin_rustfmt_pasa_y_lo_dice(self):
        for rc, salida in ((127, "not found"), (1, "FileNotFoundError: [Errno 2] 'rustfmt'")):
            ok, det = self.correr(Corredor(rustfmt=(rc, salida)), lectoras=False)
            self.assertTrue(ok, det)
            self.assertIn("rustfmt no está instalado", det)

    def test_lectoras_corren_vitest_run_exacto(self):
        k = Corredor()
        ok, det = self.correr(k)
        self.assertTrue(ok, det)
        self.assertEqual(k.ordenes[-1], ["npx", "vitest", "run", "--maxWorkers=2", "--minWorkers=1", LECTORA])
        self.assertNotIn("cargo", k.programas())

    def test_vitest_en_rojo_falla(self):
        ok, det = self.correr(Corredor(vitest=(1, "FAIL contrato-rust")))
        self.assertFalse(ok)
        self.assertTrue(det.startswith("pruebas que leen lo nativo: "))

    def test_sin_cambio_nativo_no_corre_nada(self):
        k = Corredor()
        ok, _ = self.correr(k, cambiados=["src/lib/x.ts", "scripts/puente/a.py"])
        self.assertTrue(ok)
        self.assertEqual(k.ordenes, [])

    def test_rs_inexistente_se_ignora(self):
        k = Corredor()
        self.correr(k, cambiados=["native/src-tauri/src/borrado.rs"], lectoras=False)
        self.assertNotIn("rustfmt", k.programas())


class PuertasSoloNativo(unittest.TestCase):
    def test_puertas_nativo_sin_cargo_y_en_verde(self):
        with tempfile.TemporaryDirectory() as cwd:
            os.makedirs(os.path.join(cwd, "native/src-tauri/src"))
            with open(os.path.join(cwd, "native/src-tauri/src/lib.rs"), "w") as f:
                f.write("fn main() {}\n")
            k = Corredor()
            turnos = []

            @contextlib.contextmanager
            def turno():
                turnos.append(1)
                yield

            import turno_pesado
            with mock.patch.object(T, "_correr_en", k), \
                    mock.patch.object(T, "_lectoras_nativas", lambda *a, **kw: [LECTORA]), \
                    mock.patch.object(T, "pruebas_python", lambda *a, **kw: []), \
                    mock.patch.object(T.time, "sleep", lambda s: None), \
                    mock.patch.object(turno_pesado, "turno", turno), \
                    mock.patch.object(turno_pesado, "esperar_ronda", lambda **kw: None):
                ok, det = T._puertas("base", ["sha"], ["native/src-tauri/src/lib.rs"], cwd=cwd)
        self.assertTrue(ok, det)
        self.assertNotIn("cargo", k.programas())
        self.assertEqual(k.programas(), ["rustfmt", "npx"])
        self.assertEqual(turnos, [1], "con lectoras el turno pesado debe tomarse")

    def test_puertas_nativo_rustfmt_roto_falla(self):
        with tempfile.TemporaryDirectory() as cwd:
            os.makedirs(os.path.join(cwd, "native"))
            with open(os.path.join(cwd, "native/a.rs"), "w") as f:
                f.write("fn {")
            import turno_pesado
            with mock.patch.object(T, "_correr_en", Corredor(rustfmt=(1, "boom"))), \
                    mock.patch.object(T, "_lectoras_nativas", lambda *a, **kw: []), \
                    mock.patch.object(T, "pruebas_python", lambda *a, **kw: []), \
                    mock.patch.object(turno_pesado, "esperar_ronda", lambda **kw: None):
                ok, det = T._puertas("base", ["sha"], ["native/a.rs"], cwd=cwd)
        self.assertFalse(ok)
        self.assertIn("rustfmt no analiza", det)


class SinAlcancePruebas(unittest.TestCase):
    def test_sin_el_modulo_no_hay_lectoras_y_no_se_cae(self):
        from unittest import mock
        with mock.patch.dict(sys.modules, {"alcance_pruebas": None}):
            self.assertEqual(T._lectoras_nativas("/no/existe", ["native/src-tauri/src/lib.rs"],
                                                  listar=lambda: ["src/a.test.ts"], leer=lambda r: '"lib.rs"'), [])


if __name__ == "__main__":
    unittest.main()
