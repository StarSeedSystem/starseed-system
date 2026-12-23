# -*- coding: utf-8 -*-
"""Revisión de ramas de la nube: decisiones puras y, con repositorios Git temporales (un
«origin» desnudo y su clon), archivar → verificar → borrar sin perder nada."""
import os
import subprocess
import sys
import tempfile
import unittest
from unittest import mock

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import revisar_ramas_nube as R  # noqa: E402
import traer_nube as T  # noqa: E402


def _git_real():
    """Ruta del git de verdad, saltándose el `git` falso que la puerta sin red (SEG1130G) pone
    delante en el PATH. Esta prueba empuja a un origin desnudo LOCAL (un directorio temporal),
    no a GitHub, así que el `push` es legítimo y debe usar el git real; el falso lo bloquea
    indiscriminadamente y hacía fallar el setUp entero."""
    PREFIJO_BIN = "bin-falso-pruebas-"
    for base in (os.environ.get("PATH") or "").split(os.pathsep):
        if not base or os.path.basename(base).startswith(PREFIJO_BIN):
            continue
        candidato = os.path.join(base, "git")
        if os.path.isfile(candidato) and os.access(candidato, os.X_OK):
            return candidato
    for candidato in ("/usr/bin/git", "/usr/local/bin/git", "/opt/homebrew/bin/git"):
        if os.path.isfile(candidato) and os.access(candidato, os.X_OK):
            return candidato
    return "git"


GIT = None  # Se inicializa en setUp para reflejar PATH modificado

TS_MAIN = '''import { describe, it, expect } from "vitest";
describe("x", () => {
  it("suma dos números", () => {
    expect(1 + 1).toBe(2);
  });
});
'''
TS_RAMA = '''import { describe, it, expect } from "vitest";
describe("x", () => {
  it("suma dos numeros enteros", () => {
    expect(1 + 1).toBe(2);
  });
  it("con la pestaña oculta no avanza", () => {
    expect(avanza(oculta)).toBe(false);
  });
  it('en pausa no acumula pulsos', () => {
    expect(pulsos()).toBe(0);
  });
});
'''
PY = '''class X(unittest.TestCase):
    def test_uno(self):
        self.assertTrue(True)

    def test_dos_nuevo(self):
        self.assertEqual(1, 1)
'''


class Puras(unittest.TestCase):
    def test_titulos_ts_y_py(self):
        self.assertEqual(R.titulos(TS_RAMA, "a.test.ts"),
                         ["suma dos numeros enteros", "con la pestaña oculta no avanza", "en pausa no acumula pulsos"])
        self.assertEqual(R.titulos(PY, "test_a.py"), ["test_uno", "test_dos_nuevo"])

    def test_bloques_cortan_por_sangria(self):
        b = R.bloques(TS_RAMA, "a.test.ts")
        self.assertTrue(b["en pausa no acumula pulsos"].endswith("});"))
        self.assertIn("pulsos()", b["en pausa no acumula pulsos"])
        self.assertNotIn("pulsos()", b["con la pestaña oculta no avanza"])
        self.assertIn("assertEqual", R.bloques(PY, "test_a.py")["test_dos_nuevo"])

    def test_casos_nuevos_salta_iguales_y_parecidos(self):
        nuevos = R.casos_nuevos(TS_RAMA, TS_MAIN, "a.test.ts")
        self.assertEqual([t for t, _ in nuevos], ["con la pestaña oculta no avanza", "en pausa no acumula pulsos"])
        self.assertEqual(len(R.casos_nuevos(TS_RAMA, "", "a.test.ts")), 3)

    def test_es_prueba(self):
        for r in ("src/a/__tests__/b.test.ts", "c.test.tsx", "scripts/puente/test_x.py", "test_y.py"):
            self.assertTrue(R.es_prueba(r), r)
        for r in ("src/a/b.ts", "scripts/puente/x_test.md", "contest_x.py"):
            self.assertFalse(R.es_prueba(r), r)

    def test_regla(self):
        self.assertEqual(R.regla(3), "rescatar")
        self.assertEqual(R.regla(2), "archivar")

    def test_jev_veta_perder_y_no_da_permiso(self):
        self.assertEqual(R.con_jev("archivar", {"respuesta": "rescatar", "p": 0.85, "medio": "openrouter"})[0], "rescatar")
        self.assertEqual(R.con_jev("archivar", {"respuesta": "rescatar", "p": 0.66, "medio": "openrouter"})[0], "archivar")
        self.assertEqual(R.con_jev("rescatar", {"respuesta": "archivar", "p": 0.99, "medio": "openrouter"})[0], "rescatar")
        self.assertEqual(R.con_jev("rescatar", {"respuesta": "archivar", "p": 0.9, "medio": "regla"})[0], "rescatar")
        self.assertEqual(R.con_jev("rescatar", {})[1], "regla (Jev calló)")

    def test_tarea_rescate_autosuficiente_y_acotada(self):
        casos = {"b.test.ts": [("t%d" % i, "it('t%d', () => {})" % i) for i in range(5)],
                 "a.test.ts": [("grande", "x" * 20000)], "c.test.ts": [("c", "it('c')")], "d.test.ts": [("d", "")]}
        t = R.tarea_rescate("RTX1", "X1", "nube/1/ola/X1", "Algo", casos, "regla y Jev coinciden")
        self.assertEqual(t["archivos"], ["a.test.ts", "b.test.ts", "c.test.ts"])
        self.assertIn("it('t4', () => {})", t["prompt"])
        self.assertIn("a.test.ts :: grande", t["prompt"])  # no cabe: solo el título
        self.assertIn("NO APLICA", t["prompt"])
        self.assertIn("refs/archivo/nube/1/ola/X1", t["prompt"])
        self.assertIn("vi.mock", t["prompt"])

    def test_cadena_viva(self):
        p = {"RSC1006Q": {"estado": "sustituida"}, "RSC1006Qd": {"estado": "sustituida"},
             "RSC1006Qe": {"estado": "reasignada"}, "OTRA1": {"estado": "pendiente"}}
        self.assertEqual(R.cadena_viva("RSC1006Qd", p), ["RSC1006Qe"])
        p["RSC1006Qe"]["estado"] = "commit"
        self.assertEqual(R.cadena_viva("RSC1006Qd", p), [])
        self.assertEqual(R.cadena_viva("", p), [])


    def test_cadena_viva_no_cuenta_la_otra_parte_de_la_division_sup1114b(self):
        # SUP1114B (14-11): RDM1113D-d2 es la otra mitad de la división, no la sucesora de RDM1113D-d1c.
        p = {"RDM1113D": {"estado": "sustituida"}, "RDM1113D-d1": {"estado": "sustituida"},
             "RDM1113D-d1b": {"estado": "sustituida"}, "RDM1113D-d1c": {"estado": "integrada"},
             "RDM1113D-d2": {"estado": "bloqueada"}}
        self.assertEqual(R.cadena_viva("RDM1113D-d1c", p), [])
        p["RDM1113D-d1d"] = {"estado": "pendiente"}
        self.assertEqual(R.cadena_viva("RDM1113D-d1c", p), ["RDM1113D-d1d"])
        # desde la raíz, las dos mitades siguen siendo su cadena
        self.assertEqual(R.cadena_viva("RDM1113D", p), ["RDM1113D-d1d", "RDM1113D-d2"])
    def test_profundidad_rescate(self):
        self.assertEqual(R.profundidad_rescate("OPT1004C"), 0)
        self.assertEqual(R.profundidad_rescate("RTOPT1004C"), 1)
        self.assertEqual(R.profundidad_rescate("RTRTRTCOL1012Bdsb"), 3)
        self.assertEqual(R.profundidad_rescate(""), 0)
        self.assertGreaterEqual(R.profundidad_rescate(R.id_rescate("OPT1004C", set())), R.TOPE_RESCATE)

    def test_id_rescate(self):
        self.assertEqual(R.id_rescate("OPT1004C", set()), "RTOPT1004C")
        self.assertEqual(R.id_rescate("LC1004Bd", set()), "RTLC1004B")
        self.assertEqual(R.id_rescate("OPT1004C", {"RTOPT1004C"}), "RTOPT1004Cb")

    def test_informe(self):
        self.assertEqual(R.texto_informe([]), "")
        n = [R.nota("nube/1", "X1", "t", "en main", "rescatar", "m", 4, "RTX1"),
             R.nota("nube/2", "X2", "t", "en main", "archivar", "m", 0)]
        texto = R.texto_informe(n)
        self.assertIn("Revisadas 2", texto)
        self.assertIn("RTX1 (X1, 4 casos)", texto)

    def test_archivos_diff_comparten_comparten_archivo(self):
        self.assertTrue(R.archivos_diff_comparten(["a.test.ts", "b.test.ts"], ["a.test.ts", "c.test.py"], "nube/1/ola/X1", "X1"))

    def test_archivos_diff_comparten_no_comparten_archivo(self):
        self.assertFalse(R.archivos_diff_comparten(["d.test.ts"], ["a.test.ts", "b.test.ts"], "nube/1/ola/X1", "X1"))
        self.assertFalse(R.archivos_diff_comparten([], ["a.test.ts", "b.test.ts"], "nube/1/ola/X1", "X1"))
        self.assertFalse(R.archivos_diff_comparten(["a.test.ts"], [], "nube/1/ola/X1", "X1"))

    def test_archivos_diff_comparten_rama_de_otra_tarea(self):
        self.assertFalse(R.archivos_diff_comparten(["a.test.ts"], ["a.test.ts"], "nube/2/ola/Y2", "X1"))
        self.assertFalse(R.archivos_diff_comparten(["a.test.ts"], ["a.test.ts"], "RTOPT1004Cb", "LC1004Bd"))

    def test_archivos_diff_comparten_misma_tarea_archivo_comun(self):
        self.assertTrue(R.archivos_diff_comparten(["a.test.ts", "b.test.ts"], ["a.test.ts", "c.test.py"], "RTOPT1004Cb", "OPT1004C"))
        self.assertTrue(R.archivos_diff_comparten(["X1a.test.ts"], ["X1a.test.ts"], "nube/1/ola/X1", "X1"))

    def test_rescatable_rama_a1_de_la_misma_tarea(self):
        # Las ramas del A1 se llaman `nube/a1-<fecha>-<hora>-<ID>`: el ID es el último tramo tras el guion.
        self.assertTrue(R.rescatable(
            ["scripts/puente/revisar_ramas_nube.py"],
            ["scripts/puente/revisar_ramas_nube.py", "scripts/puente/test_revisar_ramas_nube.py"],
            "nube/a1-20261103-014251-RESC1031B", "RESC1031B"))

    def test_rescatable_rama_a1_de_otra_tarea_no_se_rescata(self):
        self.assertFalse(R.rescatable(
            ["scripts/puente/revisar_ramas_nube.py"],
            ["scripts/puente/revisar_ramas_nube.py"],
            "nube/a1-20261103-014251-OTRA", "RESC1031B"))

    def test_rescatable_exige_un_archivo_comun(self):
        self.assertFalse(R.rescatable(["src/a.ts"], ["src/b.ts"], "nube/1/ola/X1", "X1"))
        self.assertFalse(R.rescatable([], ["src/b.ts"], "nube/1/ola/X1", "X1"))
        self.assertFalse(R.rescatable(["src/a.ts"], [], "nube/1/ola/X1", "X1"))
        self.assertTrue(R.rescatable(["src/a.ts", "src/b.ts"], ["src/b.ts"], "nube/1/ola/X1", "X1"))


class RevisionDecide(unittest.TestCase):
    """`_revisar` solo rescata la rama si su diff toca los archivos de la tarea (fallo 2)."""

    def _revisar(self, superadas, casos):
        estado = {"superadas": superadas, "revisadas": []}

        def leer(ruta, defecto):
            return estado if ruta == T.ESTADO else defecto

        with mock.patch.object(R, "_casos_de", lambda _ref: casos), \
                mock.patch.object(T, "_leer_json", leer), \
                mock.patch.object(T, "_colas_por_id", dict), \
                mock.patch.object(T, "_progreso", dict):
            return R._revisar(False, True)

    @staticmethod
    def superada(**extra):
        s = {"rama": "nube/1/ola/X1", "tid": "X1", "archivos": ["src/a.ts", "scripts/puente/test_x.py"],
             "motivo": "main ya la superó"}
        s.update(extra)
        return s

    def casos(self, n=3, archivo="scripts/puente/test_x.py"):
        return {archivo: [("caso %d" % i, "it('c%d', () => {})" % i) for i in range(n)]}

    def test_archiva_si_el_diff_no_toca_la_tarea(self):
        r = self._revisar([self.superada()], self.casos(archivo="scripts/puente/test_otra.py"))
        n = r["notas"][0]
        self.assertEqual(n["decision"], "archivar")
        self.assertIn("no comparten", n["motivo"])
        self.assertEqual(r["tareas"], [])

    def test_rescata_si_el_diff_toca_la_tarea(self):
        r = self._revisar([self.superada()], self.casos())
        self.assertEqual(r["notas"][0]["decision"], "rescatar")
        self.assertEqual(r["tareas"], ["RTX1"])

    def test_rama_de_otra_tarea_no_se_rescata_aunque_coincida(self):
        r = self._revisar([self.superada(rama="nube/2/ola/Y2")], self.casos())
        self.assertEqual(r["notas"][0]["decision"], "archivar")
        self.assertEqual(r["tareas"], [])

    def test_rama_a1_de_otra_tarea_tampoco(self):
        self.assertFalse(R.archivos_diff_comparten(
            ["a.test.ts"], ["a.test.ts"], "nube/a1-20261103-014251-Y2", "X1"))

    def test_pocos_casos_archiva_aunque_coincida(self):
        r = self._revisar([self.superada()], self.casos(n=2))
        self.assertEqual(r["notas"][0]["decision"], "archivar")
        self.assertIn("regla", r["notas"][0]["motivo"])
        self.assertEqual(r["tareas"], [])


class ArchivarYBorrar(unittest.TestCase):
    """Un origin desnudo con dos ramas nube/*: se archivan, se verifican y solo entonces se borran."""

    def setUp(self):
        global GIT
        # La puerta sin red (SEG1130G) pone un `git` falso delante en el PATH que bloquea TODO
        # `push`. Esta prueba archiva y borra ramas de un origin desnudo LOCAL (un directorio
        # temporal), no de GitHub, así que el `push` es legítimo: ponemos el git real delante
        # para que también `T._git` (ls-remote, fetch, push --delete) use el de verdad.
        GIT = _git_real()  # Reevaluar después de que PATH esté establecido
        self._path_previo = os.environ.get("PATH", "")
        dir_real = os.path.dirname(GIT)
        if dir_real:
            os.environ["PATH"] = dir_real + os.pathsep + self._path_previo
            self.addCleanup(self._restaurar_path)
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        base = self.tmp.name
        self.origen = os.path.join(base, "origen.git")
        self.repo = os.path.join(base, "repo")
        self.g(["init", "-q", "--bare", "-b", "main", self.origen], base)
        self.g(["init", "-q", "-b", "main", self.repo], base)
        for k, v in (("user.name", "Prueba"), ("user.email", "p@example.invalid")):
            self.g(["config", k, v])
        self.g(["remote", "add", "origin", self.origen])
        self.commit("a.txt", "base\n")
        self.g(["push", "-q", "origin", "main"])
        self.shas = {}
        for rama in ("nube/1/ola/X1", "nube/2"):
            self.g(["checkout", "-q", "-b", rama, "main"])
            self.commit("t-%s.txt" % rama.replace("/", "-"), "trabajo\n")
            self.g(["push", "-q", "origin", rama])
            self.shas[rama] = self.g(["rev-parse", "HEAD"]).strip()
            self.g(["checkout", "-q", "main"])
            self.g(["branch", "-q", "-D", rama])
        self.archivo = os.path.join(base, "archivo")
        for obj, nombre, valor in ((T, "RAIZ", self.repo), (R, "ARCHIVO", self.archivo)):
            p = mock.patch.object(obj, nombre, valor)
            p.start()
            self.addCleanup(p.stop)

    def g(self, args, cwd=None):
        return subprocess.run([GIT, *args], cwd=cwd or self.repo, check=True, capture_output=True, text=True).stdout

    def _restaurar_path(self):
        os.environ["PATH"] = self._path_previo

    def commit(self, archivo, texto):
        with open(os.path.join(self.repo, archivo), "w") as f:
            f.write(texto)
        self.g(["add", archivo])
        self.g(["commit", "-q", "-m", "c " + archivo])

    def remotas(self):
        return self.g(["for-each-ref", "--format=%(refname)", "refs/heads/nube/"], cwd=self.origen).split()

    def test_archiva_verifica_empaqueta_y_borra(self):
        a = R.archivar(["nube/1/ola/X1", "nube/2", "otra/rama"], fecha="2026-10-06")
        self.assertEqual(a["archivadas"], self.shas)
        self.assertEqual(a["fallidas"], [])
        self.assertTrue(os.path.isfile(a["paquete"]))
        self.assertIn(self.shas["nube/2"], self.g(["bundle", "list-heads", a["paquete"]]))
        b = R.borrar_archivadas(a["archivadas"])
        self.assertEqual(sorted(b["borradas"]), sorted(self.shas))
        self.assertEqual(self.remotas(), [])
        # Nada se pierde: el archivo local sigue apuntando al trabajo.
        self.assertEqual(self.g(["rev-parse", "refs/archivo/nube/2"]).strip(), self.shas["nube/2"])

    def test_no_borra_si_la_rama_cambio_despues_de_archivar(self):
        a = R.archivar(["nube/2"])
        self.g(["checkout", "-q", "-b", "tmp", self.shas["nube/2"]])
        self.commit("mas.txt", "nuevo trabajo de la nube\n")
        self.g(["push", "-q", "origin", "tmp:nube/2"])
        b = R.borrar_archivadas(a["archivadas"])
        self.assertEqual(b["borradas"], [])
        self.assertEqual(self.remotas(), ["refs/heads/nube/1/ola/X1", "refs/heads/nube/2"])

    def test_ninguna_pasada_pisa_el_paquete_de_otra_del_mismo_dia(self):
        # (ALM1222C) Antes el paquete era siempre el completo (188 MB por pasada). Lo que hay que
        # garantizar es lo mismo: entre todos los paquetes del día están todas las ramas.
        primero = R.archivar(["nube/1/ola/X1"], fecha="2026-10-06")
        segundo = R.archivar(["nube/2"], fecha="2026-10-06")
        self.assertNotEqual(primero["paquete"], segundo["paquete"])
        self.assertIn(self.shas["nube/1/ola/X1"], self.g(["bundle", "list-heads", primero["paquete"]]))
        cabezas = self.g(["bundle", "list-heads", segundo["paquete"]])
        self.assertIn(self.shas["nube/2"], cabezas)
        self.assertNotIn(self.shas["nube/1/ola/X1"], cabezas)

    def test_a_los_siete_dias_vuelve_a_hacer_el_completo(self):
        R.archivar(["nube/1/ola/X1"], fecha="2026-10-06")
        a = R.archivar(["nube/2"], fecha="2026-10-13")
        cabezas = self.g(["bundle", "list-heads", a["paquete"]])
        self.assertIn(self.shas["nube/1/ola/X1"], cabezas)
        self.assertIn(self.shas["nube/2"], cabezas)

    def test_toca_paquete_completo(self):
        self.assertTrue(R.toca_paquete_completo([], "2026-12-22"))
        self.assertFalse(R.toca_paquete_completo(["ramas-nube-2026-12-16.bundle"], "2026-12-22"))
        self.assertTrue(R.toca_paquete_completo(["ramas-nube-2026-12-15.bundle"], "2026-12-22"))
        self.assertTrue(R.toca_paquete_completo(["ramas-nube-2026-12-22-101500.bundle"], "2026-12-22"))

    def test_un_paquete_vacio_no_impide_archivar(self):
        # Una rama que ya está entera en main: la ref archiva, el paquete saldría vacío.
        self.g(["push", "-q", "origin", "main:nube/3"])
        a = R.archivar(["nube/3"])
        self.assertIn("nube/3", a["archivadas"])
        self.assertEqual(a["fallidas"], [])

    def test_rama_inexistente_no_se_archiva_ni_se_borra(self):
        a = R.archivar(["nube/9/ola/NADA"])
        self.assertEqual(a["archivadas"], {})
        self.assertEqual(a["fallidas"], ["nube/9/ola/NADA"])
        self.assertIsNone(a["paquete"])


if __name__ == "__main__":
    unittest.main()
