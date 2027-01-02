"""SUP1205F · pruebas de `lectoras_de_texto` y de su cableado (puerta de la Mac y comprobar-nube).

Caso de origen (2026-12-05, NEU1125A-d1bs): se borró una línea de native/src-tauri/build.rs y de
src/lib.rs y ninguna puerta corrió `contrato-rust.test.ts`, que lee lib.rs como texto.
"""
import os
import subprocess
import sys
import tempfile
import textwrap
import unittest

AQUI = os.path.dirname(os.path.abspath(__file__))
RAIZ = os.path.dirname(os.path.dirname(AQUI))
sys.path.insert(0, AQUI)

import alcance_pruebas as ap  # noqa: E402

CONTRATO = "src/lib/nativa/__tests__/contrato-rust.test.ts"
INVENTARIO = "src/lib/nativa/__tests__/inventario-nativo.test.ts"
BUILD = "src/lib/nativa/__tests__/contrato-build.test.ts"
AJENA = "src/lib/x/__tests__/ajena.test.ts"
EN_BASE = "src/lib/__tests__/lee-lib-rs.test.ts"

TEXTOS = {
    CONTRATO: 'const lib = leer("src/lib.rs"); expect(lib).toContain("x")',
    INVENTARIO: 'readFileSync("native/src-tauri/src/lib.rs")',
    BUILD: 'const b = leer("build.rs")',
    AJENA: 'import { a } from "../a"; // nada nativo',
    EN_BASE: 'leer("src/lib.rs")',
}


def listar():
    return sorted(TEXTOS)


def leer(r):
    return TEXTOS.get(r)


class LectorasDeTexto(unittest.TestCase):
    def test_lib_rs_selecciona_quien_lo_lee(self):
        r = ap.lectoras_de_texto(["native/src-tauri/src/lib.rs"], listar, leer)
        self.assertIn(CONTRATO, r)
        self.assertIn(INVENTARIO, r)
        self.assertNotIn(AJENA, r)
        self.assertNotIn(BUILD, r)
        self.assertEqual(r, sorted(set(r)))

    def test_build_rs(self):
        r = ap.lectoras_de_texto(["native/src-tauri/build.rs"], listar, leer)
        self.assertEqual(r, [BUILD])

    def test_fuente_ts_no_suma_nada(self):
        self.assertEqual(ap.lectoras_de_texto(["src/lib/nativa/lib.rs.ts", "src/app/page.tsx"], listar, leer), [])

    def test_archivo_de_prueba_no_suma_nada(self):
        self.assertEqual(ap.lectoras_de_texto([CONTRATO, "src/x/y.test.tsx"], listar, leer), [])

    def test_umbral(self):
        textos = {"src/t%d.test.ts" % i: 'leer("src/lib.rs")' for i in range(5)}
        li, le = (lambda: sorted(textos)), textos.get
        self.assertEqual(len(ap.lectoras_de_texto(["native/src-tauri/src/lib.rs"], li, le, umbral=5)), 5)
        self.assertEqual(ap.lectoras_de_texto(["native/src-tauri/src/lib.rs"], li, le, umbral=4), [])

    def test_umbral_por_archivo(self):
        textos = {"src/t%d.test.ts" % i: 'leer("package.json")' for i in range(3)}
        textos["src/u.test.ts"] = 'leer("build.rs")'
        li, le = (lambda: sorted(textos)), textos.get
        r = ap.lectoras_de_texto(["package.json", "native/src-tauri/build.rs"], li, le, umbral=2)
        self.assertEqual(r, ["src/u.test.ts"])

    def test_agujas_genericas_se_ignoran(self):
        self.assertEqual(ap._agujas_de("Makefile"), [])  # sin '/' ni extensión
        self.assertEqual(ap._agujas_de("a.rs"), [])  # < 6 caracteres
        self.assertEqual(ap._agujas_de("native/src-tauri/build.rs"), ["native/src-tauri/build.rs", "build.rs"])
        textos = {"src/t.test.ts": "lib mod Makefile a.rs"}
        li, le = (lambda: sorted(textos)), textos.get
        self.assertEqual(ap.lectoras_de_texto(["Makefile", "a.rs", "x/lib"], li, le), [])
        self.assertEqual(ap.lectoras_de_texto(["Makefile"], li, le), [])

    def test_nombre_entre_comillas_como_lo_lee_contrato_rust(self):
        # Así lee lib.rs la de verdad: ni la ruta entera ni «src/lib.rs» aparecen en su texto.
        textos = {CONTRATO: 'const RAIZ = join(process.cwd(), "native/src-tauri/src");\n'
                            'const rust = (f: string) => readFileSync(join(RAIZ, f), "utf8");\n'
                            'const lib = rust("lib.rs");',
                  AJENA: "// lib.rs sin comillas en un comentario no cuenta"}
        li, le = (lambda: sorted(textos)), textos.get
        self.assertEqual(ap.lectoras_de_texto(["native/src-tauri/src/lib.rs"], li, le), [CONTRATO])
        self.assertEqual(ap._agujas_de("native/src-tauri/src/lib.rs"),
                         ["native/src-tauri/src/lib.rs", "src/lib.rs", '"lib.rs"', "'lib.rs'", "`lib.rs`"])
        self.assertEqual(ap._agujas_de(".github/workflows/ci.yml"),
                         [".github/workflows/ci.yml", '"ci.yml"', "'ci.yml'", "`ci.yml`"])
        self.assertEqual(ap._agujas_de("package.json"), ["package.json"])  # ya es su propio nombre

    def test_sin_listar_o_leer(self):
        self.assertEqual(ap.lectoras_de_texto(["native/src-tauri/build.rs"]), [])

    def test_leer_que_falla(self):
        def mal(_r):
            raise OSError("x")
        self.assertEqual(ap.lectoras_de_texto(["native/src-tauri/build.rs"], listar, mal), [])

    def test_pruebas_a_sumar_incluye_lectoras_y_excluye_base(self):
        r = ap.pruebas_a_sumar(["native/src-tauri/src/lib.rs"], lambda x: True, listar=listar, leer=leer)
        self.assertIn(CONTRATO, r)
        self.assertIn(INVENTARIO, r)
        self.assertNotIn(EN_BASE, r)

    def test_pruebas_a_sumar_sin_listar_no_cambia(self):
        self.assertEqual(ap.pruebas_a_sumar(["native/src-tauri/src/lib.rs"], lambda x: True), [])

    def test_pruebas_a_sumar_respeta_existe(self):
        r = ap.pruebas_a_sumar(["native/src-tauri/src/lib.rs"], lambda x: x != CONTRATO, listar=listar, leer=leer)
        self.assertNotIn(CONTRATO, r)
        self.assertIn(INVENTARIO, r)


class ComprobarNube(unittest.TestCase):
    RUTA = os.path.join(RAIZ, ".github", "workflows", "comprobar-nube.yml")

    def setUp(self):
        import yaml
        with open(self.RUTA, encoding="utf-8") as f:
            self.job = yaml.safe_load(f)["jobs"]["puertas"]
        self.pasos = {p.get("name"): p for p in self.job["steps"] if p.get("name")}

    def test_la_suite_casi_entera_cabe_en_su_tope(self):
        """(2027-01-02) 1061 archivos en verde tardaron 1206 s y el tope de 20 min los dio por rojos."""
        import comprobar_en_github as G
        self.assertGreaterEqual(self.pasos["pruebas TS"]["timeout-minutes"] * 60, 1206 * 1.25)
        self.assertLess(self.job["timeout-minutes"] * 60, G.CADUCA_S)

    def test_pasos_nuevos(self):
        self.assertIn("lectoras_de_texto", self.pasos["Qué cambia"]["run"])
        self.assertIn("lectoras=", self.pasos["Qué cambia"]["run"])
        self.assertIn("steps.cambia.outputs.lectoras != ''", self.pasos["Dependencias"]["if"])
        nuevo = self.pasos["pruebas que leen archivos nativos"]
        self.assertEqual(nuevo["if"], "steps.cambia.outputs.lectoras != ''")
        self.assertIn("npx vitest run", nuevo["run"])
        self.assertIn("$LECTORAS", nuevo["run"])
        orden = list(self.pasos)
        self.assertLess(orden.index("pruebas TS"), orden.index("pruebas que leen archivos nativos"))

    def _python_en_linea(self):
        run = self.pasos["Qué cambia"]["run"]
        ini = run.index("<<'PY'\n") + len("<<'PY'\n")
        fin = run.rindex("PY")
        return run[ini:fin]

    def test_python_en_linea_compila(self):
        compile(self._python_en_linea(), "qué-cambia", "exec")

    def test_python_en_linea_corre_sobre_un_arbol_falso(self):
        with tempfile.TemporaryDirectory() as t:
            def w(rel, txt):
                p = os.path.join(t, rel)
                os.makedirs(os.path.dirname(p), exist_ok=True)
                with open(p, "w", encoding="utf-8") as f:
                    f.write(txt)
            w("scripts/puente/alcance_pruebas.py", open(os.path.join(AQUI, "alcance_pruebas.py"), encoding="utf-8").read())
            w("src/lib/nativa/__tests__/contrato-rust.test.ts", 'leer("src/lib.rs")')
            w("src/lib/nativa/__tests__/otra.test.ts", "nada")
            w("cambiados.txt", "native/src-tauri/src/lib.rs\n")
            w("prog.py", textwrap.dedent(self._python_en_linea()))
            r = subprocess.run([sys.executable, "prog.py", "cambiados.txt"], cwd=t, capture_output=True, text=True)
            self.assertEqual(r.returncode, 0, r.stderr)
            salida = dict(l.split("=", 1) for l in r.stdout.splitlines() if "=" in l)
            self.assertEqual(salida["lectoras"], "src/lib/nativa/__tests__/contrato-rust.test.ts")
            self.assertEqual(salida["ts"], "0")
            self.assertEqual(salida["codigo"], "")


if __name__ == "__main__":
    unittest.main()
