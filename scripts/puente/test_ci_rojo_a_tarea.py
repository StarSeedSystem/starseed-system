"""Pruebas de ci_rojo_a_tarea (SUP1128A): registros de ejemplo de cargo, vitest y tsc."""
import json
import os
import sys
import tempfile
import unittest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import ci_rojo_a_tarea as c  # noqa: E402

CARGO = (
    "Build native\tCompilar\t2026-11-28T10:00:00Z error[E0432]: unresolved import `crate::x`\n"
    "Build native\tCompilar\t2026-11-28T10:00:00Z  --> native/src-tauri/src/lib.rs:42:5\n"
    "Build native\tCompilar\t2026-11-28T10:00:01Z error: could not compile `app`\n"
)
VITEST = (
    "Pruebas\tvitest\t2026-11-28T10:00:00Z  FAIL  src/lib/__tests__/a.test.ts > grupo > caso\n"
    "Pruebas\tvitest\t2026-11-28T10:00:00Z AssertionError: expected 1 to be 2\n"
)
TSC = "Tipos\ttsc\t2026-11-28T10:00:00Z src/lib/foo.ts(12,5): error TS2322: Type 'a' is not assignable.\n"
AHORA = 1795900000.0


class PruebasFallos(unittest.TestCase):
    def test_cargo(self):
        f = c.fallos_de_registro(CARGO)
        self.assertEqual(len(f), 1)
        self.assertEqual((f[0]["tipo"], f[0]["archivo"], f[0]["linea"]), ("cargo", "native/src-tauri/src/lib.rs", 42))
        self.assertEqual((f[0]["trabajo"], f[0]["paso"]), ("Build native", "Compilar"))

    def test_vitest(self):
        f = c.fallos_de_registro(VITEST)
        self.assertEqual(f[0]["tipo"], "vitest")
        self.assertEqual(f[0]["archivo"], "src/lib/__tests__/a.test.ts")
        self.assertIn("expected 1 to be 2", f[0]["mensaje"])

    def test_tsc(self):
        f = c.fallos_de_registro(TSC)
        self.assertEqual((f[0]["tipo"], f[0]["archivo"], f[0]["linea"]), ("tsc", "src/lib/foo.ts", 12))
        self.assertIn("TS2322", f[0]["mensaje"])

    def test_texto_vacio_o_sin_fallos(self):
        self.assertEqual(c.fallos_de_registro(""), [])
        self.assertEqual(c.fallos_de_registro("todo bien\n"), [])

    def test_mezcla_en_orden(self):
        tipos = [x["tipo"] for x in c.fallos_de_registro(CARGO + VITEST + TSC)]
        self.assertEqual(tipos, ["cargo", "vitest", "tsc"])


class PruebasTareas(unittest.TestCase):
    def test_formato_de_la_tarea(self):
        t = c.tareas_de(c.fallos_de_registro(TSC), "abcdef123456", AHORA)[0]
        self.assertTrue(t["id"].startswith("CIR"))
        self.assertEqual((t["ola"], t["prioridad"]), ("arreglos-ci", 99))
        self.assertIn("src/lib/foo.ts", t["archivos"])
        self.assertIn("src/lib/__tests__/foo.test.ts", t["archivos"])
        self.assertIn("NUNCA borres pruebas", t["prompt"])
        self.assertLessEqual(len(t["prompt"]), 1500 + 700)

    def test_tope_de_tres(self):
        txt = "".join("x\ty\t2026-11-28T10:00:00Z src/a%d.ts(1,1): error TS1000: m\n" % i for i in range(8))
        self.assertEqual(len(c.tareas_de(c.fallos_de_registro(txt), "abc", AHORA)), 3)

    def test_ids_distintos(self):
        txt = "".join("x\ty\t2026-11-28T10:00:00Z src/a%d.ts(1,1): error TS1000: m\n" % i for i in range(3))
        ids = [t["id"] for t in c.tareas_de(c.fallos_de_registro(txt), "abc", AHORA)]
        self.assertEqual(len(set(ids)), 3)

    def test_clave_estable_y_distinta_por_sha(self):
        f = c.fallos_de_registro(TSC)[0]
        self.assertEqual(c.clave("aaa", f), c.clave("aaa", f))
        self.assertNotEqual(c.clave("aaa", f), c.clave("bbb", f))


class PruebasPasada(unittest.TestCase):
    def _ctx(self, estado):
        d = tempfile.mkdtemp()
        ruta = os.path.join(d, "estado.json")
        json.dump(estado, open(ruta, "w"))
        return d, ruta

    def _correr(self, estado, llamadas):
        d, ruta = self._ctx(estado)

        def ejecutar(cmd):
            llamadas.append(cmd)
            if "list" in cmd:
                return json.dumps([{"databaseId": 7, "headSha": "abcdef123456", "conclusion": "failure"}])
            if "view" in cmd:
                return TSC
            return "{}"
        r = c.una_pasada(ruta, os.path.join(d, "marca.json"), d, ejecutar, AHORA)
        return d, r

    def test_estado_no_bloqueado_no_hace_nada(self):
        llamadas = []
        _, r = self._correr({"fase": "ci", "detalle": "CI en rojo", "sha": "abcdef123456"}, llamadas)
        self.assertEqual((r, llamadas), (None, []))

    def test_bloqueado_por_otra_cosa_no_hace_nada(self):
        llamadas = []
        _, r = self._correr({"fase": "bloqueado", "detalle": "Jev frena", "sha": "abcdef123456"}, llamadas)
        self.assertIsNone(r)

    def test_ci_en_rojo_escribe_cola_y_avisa_una_vez(self):
        estado = {"fase": "bloqueado", "detalle": "CI en rojo · espero", "sha": "abcdef123456"}
        llamadas = []
        d, r = self._correr(estado, llamadas)
        cola = os.path.join(d, "cola-arreglos-ci-abcdef12.json")
        self.assertTrue(os.path.exists(cola))
        self.assertEqual(json.load(open(cola))["ola"], "arreglos-ci")
        self.assertTrue(any("publicar-canal" in x for x in llamadas))
        n = len(llamadas)
        self.assertIsNone(c.una_pasada(os.path.join(d, "estado.json"), os.path.join(d, "marca.json"), d,
                                       lambda cmd: llamadas.append(cmd) or "", AHORA))
        self.assertEqual(len(llamadas), n)


if __name__ == "__main__":
    unittest.main()
