# -*- coding: utf-8 -*-
"""CAP1026N (2026-10-26) · las puertas de lo que trae la nube, en GitHub: rama, veredicto y flujo asíncrono."""
import json
import os
import sys
import tempfile
import unittest
from unittest import mock

DIR = os.path.dirname(os.path.abspath(__file__))
if DIR not in sys.path:
    sys.path.insert(0, DIR)

import comprobar_en_github as G  # noqa: E402

BASE = "a" * 40
ARBOL = "b" * 40
CABEZA = "c" * 40
T = 1_800_000_000.0


class Puro(unittest.TestCase):
    def test_la_rama_lleva_la_base_entera(self):
        self.assertEqual(G.rama_para(BASE, ARBOL), "comprobar/%s/%s" % (BASE, "b" * 16))

    def test_veredictos(self):
        self.assertEqual(G.veredicto({"status": "in_progress"}, []), ("en_curso", ""))
        self.assertEqual(G.veredicto({"status": "completed", "conclusion": "success"}, []), ("ok", ""))
        tsc = [{"steps": [{"name": "Qué cambia", "conclusion": "success"}, {"name": "tsc", "conclusion": "failure"}]}]
        self.assertEqual(G.veredicto({"status": "completed", "conclusion": "failure"}, tsc), ("fallo", "tsc"))
        npm = [{"steps": [{"name": "Dependencias", "conclusion": "failure"}]}]
        self.assertEqual(G.veredicto({"status": "completed", "conclusion": "failure"}, npm), ("medio", "Dependencias"))
        self.assertEqual(G.veredicto({"status": "completed", "conclusion": "cancelled"}, []), ("medio", "cancelled"))

    def test_podar(self):
        e = {"viejo": {"estado": "ok", "t": T - G.OLVIDO_S - 1}, "perdido": {"estado": "en_curso", "t": T - G.CADUCA_S - 1},
             "vivo": {"estado": "en_curso", "t": T - 60}, "bueno": {"estado": "ok", "t": T - 3600}}
        self.assertEqual(sorted(G.podar(e, T)), ["bueno", "vivo"])
        self.assertEqual(G.en_vuelo(G.podar(e, T)), 1)


class Flujo(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.estado = os.path.join(self.tmp.name, "comprobar-github.json")
        self.p = [mock.patch.object(G, "ESTADO", self.estado), mock.patch.object(G.time, "sleep", lambda s: None)]
        for x in self.p:
            x.start()
            self.addCleanup(x.stop)
        self.empujes, self.borradas = [], []

    def _git(self, cwd, args, timeout=180):
        if args[:2] == ["rev-parse", "HEAD^{tree}"]:
            return 0, ARBOL + "\n"
        if args[:2] == ["rev-parse", "HEAD"]:
            return 0, CABEZA + "\n"
        if args[:3] == ["remote", "get-url", "origin"]:
            return 0, "https://github.com/StarSeedSystem/starseed-system.git\n"
        if args[:1] == ["push"]:
            if "--delete" in args:
                self.borradas.append(args[-1])
            else:
                self.empujes.append(args[-1])
            return 0, ""
        return 1, "?"

    def _gh_con(self, run):
        def gh(args, timeout=60):
            ruta = args[1] if len(args) > 1 else ""
            if "actions/runs?" in ruta:
                return 0, json.dumps([dict(run, name="comprobar-nube")]), ""
            if ruta.endswith("/jobs"):
                return 0, json.dumps([{"steps": [{"name": "tsc", "conclusion": run.get("paso_falla", "success")}]}]), ""
            if "actions/runs/" in ruta:
                return 0, json.dumps({"status": run["status"], "conclusion": run.get("conclusion")}), ""
            if args[:2] == ["run", "view"]:
                return 0, "puertas\ttsc\terror TS2322: Type 'x' is not assignable", ""
            return 1, "", "?"
        return gh

    def test_sin_repo_no_aplica(self):
        self.assertIsNone(G.comprobar(BASE, [], ["src/a.ts"], cwd=os.path.join(self.tmp.name, "no-existe")))
        with mock.patch.dict(os.environ, {"STARSEED_COMPROBAR_GITHUB": "0"}):
            self.assertIsNone(G.comprobar(BASE, [], ["src/a.ts"], cwd=self.tmp.name))

    def test_un_repo_de_prueba_con_otro_origin_no_empuja(self):
        def git(cwd, args, timeout=180):
            if args[:3] == ["remote", "get-url", "origin"]:
                return (0, "/tmp/bare.git\n") if cwd != G.RAIZ else (0, "https://github.com/StarSeedSystem/starseed-system.git\n")
            return self._git(cwd, args, timeout)
        with mock.patch.object(G, "_git", git), mock.patch.object(G, "_gh") as gh:
            self.assertIsNone(G.comprobar(BASE, [], ["src/a.ts"], cwd=self.tmp.name, ahora=T))
        gh.assert_not_called()
        self.assertEqual(self.empujes, [])

    def test_lanza_espera_y_lee_el_verde(self):
        with mock.patch.object(G, "_git", self._git), \
                mock.patch.object(G, "_gh", self._gh_con({"id": 77, "status": "in_progress"})):
            ok, detalle, medio = G.comprobar(BASE, [], ["src/a.ts"], cwd=self.tmp.name, ahora=T)
            self.assertEqual((ok, medio), (False, True))
            self.assertIn(G.ESPERANDO, detalle)
            self.assertEqual(self.empujes, ["%s:refs/heads/%s" % (CABEZA, G.rama_para(BASE, ARBOL))])
            # la pasada siguiente, todavía en marcha: no se vuelve a empujar
            ok, detalle, medio = G.comprobar(BASE, [], ["src/a.ts"], cwd=self.tmp.name, ahora=T + 300)
            self.assertIn(G.ESPERANDO, detalle)
            self.assertEqual(len(self.empujes), 1)
        with mock.patch.object(G, "_git", self._git), \
                mock.patch.object(G, "_gh", self._gh_con({"id": 77, "status": "completed", "conclusion": "success"})):
            ok, detalle, medio = G.comprobar(BASE, [], ["src/a.ts"], cwd=self.tmp.name, ahora=T + 900)
        self.assertEqual((ok, medio), (True, False))
        self.assertIn("run 77", detalle)
        self.assertEqual(self.borradas, [G.rama_para(BASE, ARBOL)])

    def test_un_tsc_rojo_es_de_la_tarea(self):
        with mock.patch.object(G, "_git", self._git), \
                mock.patch.object(G, "_gh", self._gh_con({"id": 78, "status": "in_progress"})):
            G.comprobar(BASE, [], ["src/a.ts"], cwd=self.tmp.name, ahora=T)
        run = {"id": 78, "status": "completed", "conclusion": "failure", "paso_falla": "failure"}
        with mock.patch.object(G, "_git", self._git), mock.patch.object(G, "_gh", self._gh_con(run)):
            ok, detalle, medio = G.comprobar(BASE, [], ["src/a.ts"], cwd=self.tmp.name, ahora=T + 900)
        self.assertEqual((ok, medio), (False, False))
        self.assertTrue(detalle.startswith("en GitHub"))
        self.assertIn("TS2322", detalle)

    def test_tope_de_comprobaciones_a_la_vez(self):
        lleno = {"k%d" % i: {"estado": "en_curso", "t": T, "rama": "comprobar/x/%d" % i} for i in range(G.MAX_EN_VUELO)}
        with open(self.estado, "w") as f:
            json.dump(lleno, f)
        with mock.patch.object(G, "_git", self._git), mock.patch.object(G, "_gh", self._gh_con({"id": 1, "status": "queued"})):
            ok, detalle, medio = G.comprobar(BASE, [], ["src/a.ts"], cwd=self.tmp.name, ahora=T + 10)
        self.assertTrue(medio)
        self.assertIn("ya hay", detalle)
        self.assertEqual(self.empujes, [])


class MainSeMueve(unittest.TestCase):
    """(CAP1026R) La noche del 26-10: 6 comprobaciones verdes sobre un main que avanzó se quedaron «en curso»
    para siempre y llenaron los 6 sitios. Ahora se leen igual, se reutilizan si es el mismo cambio y no se tocó lo
    suyo, y lo caducado borra su rama."""

    def test_reutilizable(self):
        e = {"parche": "p1", "archivos": ["src/a.ts", "scripts/puente/x.py"]}
        self.assertTrue(G.reutilizable(e, "p1", []))
        self.assertTrue(G.reutilizable(e, "p1", ["src/otra.ts", "docs/y.md"]))
        self.assertFalse(G.reutilizable(e, "p1", ["src/a.ts"]))  # main tocó lo suyo
        self.assertFalse(G.reutilizable(e, "p1", ["package-lock.json"]))  # dependencias: todo cambia
        self.assertFalse(G.reutilizable(e, "p2", []))  # otro cambio
        self.assertFalse(G.reutilizable(e, "p1", None))  # la base vieja no es antecesora
        self.assertFalse(G.reutilizable(e, "", []))
        self.assertFalse(G.reutilizable(None, "p1", []))

    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.estado = os.path.join(self.tmp.name, "comprobar-github.json")
        for x in (mock.patch.object(G, "ESTADO", self.estado), mock.patch.object(G.time, "sleep", lambda s: None)):
            x.start()
            self.addCleanup(x.stop)
        self.empujes, self.borradas = [], []

    def _git(self, cwd, args, timeout=180):
        if args[:2] == ["rev-parse", "HEAD^{tree}"]:
            return 0, ARBOL + "\n"
        if args[:2] == ["rev-parse", "HEAD"]:
            return 0, CABEZA + "\n"
        if args[:3] == ["remote", "get-url", "origin"]:
            return 0, "https://github.com/StarSeedSystem/starseed-system.git\n"
        if args[:1] == ["push"]:
            (self.borradas if "--delete" in args else self.empujes).append(args[-1])
            return 0, ""
        return 1, "?"

    def _gh(self, completados):
        def gh(args, timeout=60):
            ruta = args[1] if len(args) > 1 else ""
            if "actions/runs?" in ruta:
                return 0, json.dumps([{"id": 99, "status": "queued", "name": "comprobar-nube"}]), ""
            if ruta.endswith("/jobs"):
                return 0, json.dumps([{"steps": [{"name": "tsc", "conclusion": "success"}]}]), ""
            if "actions/runs/" in ruta:
                run = int(ruta.rsplit("/", 1)[-1])
                return 0, json.dumps({"status": "completed", "conclusion": "success"} if run in completados
                                     else {"status": "in_progress"}), ""
            return 1, "", "?"
        return gh

    def _guardar(self, datos):
        with open(self.estado, "w") as f:
            json.dump(datos, f)

    def test_las_de_un_main_viejo_se_leen_y_dejan_sitio(self):
        viejo = "d" * 40
        self._guardar({"%s:%d" % (viejo[:12], i): {"estado": "en_curso", "rama": "comprobar/%s/%d" % (viejo, i),
                                                   "run": 100 + i, "t": T, "visto": T, "base": viejo}
                       for i in range(G.MAX_EN_VUELO)})
        with mock.patch.object(G, "_git", self._git), mock.patch.object(G, "_gh", self._gh({100, 101, 102, 103, 104, 105})), \
                mock.patch.object(G, "_parche", lambda cwd, base: "pX"), mock.patch.object(G, "_movidos", lambda *a: None):
            ok, detalle, medio = G.comprobar(BASE, [], ["src/a.ts"], cwd=self.tmp.name, ahora=T + 600)
        self.assertNotIn("ya hay", detalle)
        self.assertEqual(len(self.empujes), 1)  # la de ahora sí se lanzó
        self.assertEqual(len(self.borradas), G.MAX_EN_VUELO)  # las viejas, leídas y sus ramas borradas
        with open(self.estado) as f:
            d = json.load(f)
        self.assertEqual(sum(1 for e in d.values() if e["estado"] == "ok"), G.MAX_EN_VUELO)
        nueva = d[G.clave_de(BASE, ARBOL)]
        self.assertEqual((nueva["parche"], nueva["base"], nueva["archivos"]), ("pX", BASE, ["src/a.ts"]))

    def test_el_mismo_cambio_sobre_un_main_anterior_vale_si_no_se_toco_lo_suyo(self):
        viejo = "d" * 40
        self._guardar({"%s:%s" % (viejo[:12], "e" * 40): {"estado": "ok", "run": 7, "t": T, "base": viejo, "parche": "pX",
                                                          "archivos": ["src/a.ts"], "rama": "comprobar/x/y"}})
        with mock.patch.object(G, "_git", self._git), mock.patch.object(G, "_gh", self._gh(set())), \
                mock.patch.object(G, "_parche", lambda cwd, base: "pX"), \
                mock.patch.object(G, "_movidos", lambda cwd, a, b: ["src/otra.ts"]):
            ok, detalle, medio = G.comprobar(BASE, [], ["src/a.ts"], cwd=self.tmp.name, ahora=T + 600)
        self.assertEqual((ok, medio), (True, False))
        self.assertIn("run 7", detalle)
        self.assertEqual(self.empujes, [])
        with mock.patch.object(G, "_git", self._git), mock.patch.object(G, "_gh", self._gh(set())), \
                mock.patch.object(G, "_parche", lambda cwd, base: "pX"), \
                mock.patch.object(G, "_movidos", lambda cwd, a, b: ["src/a.ts"]):
            ok, detalle, medio = G.comprobar(BASE, [], ["src/a.ts"], cwd=self.tmp.name, ahora=T + 700)
        self.assertEqual(medio, True)  # main tocó su archivo: se comprueba de nuevo
        self.assertEqual(len(self.empujes), 1)

    def _con_un_rojo_de_otro_main(self, paso, detalle, ahora=T + 600):
        viejo = "d" * 40
        self._guardar({"%s:%s" % (viejo[:12], "e" * 40): {
            "estado": "fallo", "run": 7, "paso": paso, "detalle": detalle, "t": T, "base": viejo, "parche": "pX",
            "archivos": ["src/a.ts"], "rama": "comprobar/x/y"}})
        with mock.patch.object(G, "_git", self._git), mock.patch.object(G, "_gh", self._gh(set())), \
                mock.patch.object(G, "_parche", lambda cwd, base: "pX"), \
                mock.patch.object(G, "_movidos", lambda cwd, a, b: ["src/otra.ts"]):
            return G.comprobar(BASE, [], ["src/a.ts"], cwd=self.tmp.name, ahora=ahora)

    def test_un_tsc_rojo_de_lo_suyo_sobre_otro_main_sigue_valiendo(self):
        ok, detalle, medio = self._con_un_rojo_de_otro_main("tsc", "##[error]src/a.ts(3,1): error TS2322: no encaja")
        self.assertEqual((ok, medio), (False, False))
        self.assertIn("run 7", detalle)
        self.assertEqual(self.empujes, [])  # no gasta otro runner

    def test_unas_pruebas_rojas_sobre_otro_main_se_comprueban_otra_vez(self):
        # 07-12: SIN1114Ac-d1-d3b, con el rojo de las pruebas de un main de 35 h antes.
        ok, detalle, medio = self._con_un_rojo_de_otro_main("pruebas del puente", "AssertionError: {'ok': True} != {}")
        self.assertEqual(medio, True)
        self.assertEqual(len(self.empujes), 1)

    def test_un_tsc_rojo_de_archivos_ajenos_sobre_otro_main_se_comprueba_otra_vez(self):
        # 06-12: main con `conexion.ts` roto; ese rojo no era de la tarea.
        ok, detalle, medio = self._con_un_rojo_de_otro_main("tsc", "##[error]src/lib/conexion.ts(106,25): error TS2304")
        self.assertEqual(medio, True)
        self.assertEqual(len(self.empujes), 1)

    def test_rojo_de_la_tarea(self):
        rojo = {"estado": "fallo", "paso": "tsc", "detalle": "src/a.ts(1,1): error TS1", "archivos": ["src/a.ts"]}
        self.assertTrue(G.rojo_de_la_tarea(rojo))
        self.assertTrue(G.rojo_de_la_tarea({"estado": "ok"}))
        self.assertTrue(G.rojo_de_la_tarea({"estado": "en_curso"}))
        self.assertFalse(G.rojo_de_la_tarea(dict(rojo, paso="pruebas TS")))
        self.assertFalse(G.rojo_de_la_tarea(dict(rojo, detalle="")))
        self.assertFalse(G.rojo_de_la_tarea(dict(rojo, archivos=[])))

    def test_parche_y_movidos_con_git_de_verdad(self):
        import subprocess as sp
        repo = os.path.join(self.tmp.name, "repo")
        os.makedirs(repo)

        def git(*a):
            return sp.run(["git", *a], cwd=repo, check=True, capture_output=True, text=True).stdout.strip()
        git("init", "-q", "-b", "main")
        git("config", "user.email", "t@t")
        git("config", "user.name", "t")
        for n in ("a.ts", "b.ts"):
            with open(os.path.join(repo, n), "w") as f:
                f.write("export const x = 1;\n")
        git("add", ".")
        git("commit", "-qm", "base")
        b0 = git("rev-parse", "HEAD")
        git("checkout", "-q", "-b", "tarea")
        with open(os.path.join(repo, "a.ts"), "a") as f:
            f.write("export const y = 2;\n")
        git("commit", "-qam", "tarea")
        p0 = G._parche(repo, b0)
        self.assertTrue(p0)
        git("checkout", "-q", "main")
        with open(os.path.join(repo, "b.ts"), "a") as f:
            f.write("export const z = 3;\n")
        git("commit", "-qam", "main avanza")
        b1 = git("rev-parse", "HEAD")
        git("checkout", "-q", "-b", "tarea2")
        git("cherry-pick", "tarea")
        self.assertEqual(G._parche(repo, b1), p0)  # el mismo cambio sobre el main nuevo
        self.assertEqual(G._movidos(repo, b0, b1), ["b.ts"])
        self.assertEqual(G._movidos(repo, b1, b0), None)  # al revés no es antecesora
        self.assertEqual(G._movidos(repo, b1, b1), [])

    def test_lo_caducado_borra_su_rama(self):
        self._guardar({"vieja": {"estado": "en_curso", "rama": "comprobar/v/1", "t": T - G.CADUCA_S - 10}})
        with mock.patch.object(G, "_git", self._git), mock.patch.object(G, "_gh", self._gh(set())), \
                mock.patch.object(G, "_parche", lambda cwd, base: ""), mock.patch.object(G, "_movidos", lambda *a: None):
            G.comprobar(BASE, [], ["src/a.ts"], cwd=self.tmp.name, ahora=T)
        self.assertIn("comprobar/v/1", self.borradas)


class Rapido(unittest.TestCase):
    """(SUP0211X, 02-11 23:07) La puerta tsc del orquestador espera con rapido=True: las ajenas dejan su
    borrado de rama (y su detalle de fallo) para la próxima llamada lenta; la propia se completa siempre."""

    def test_diferir(self):
        self.assertFalse(G.diferir("a", "a", True))  # la propia: se completa siempre
        self.assertFalse(G.diferir("a", "b", False))  # llamada lenta: nada se difiere
        self.assertTrue(G.diferir("a", "b", True))  # ajena en una llamada rápida: se difiere

    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.estado = os.path.join(self.tmp.name, "comprobar-github.json")
        for x in (mock.patch.object(G, "ESTADO", self.estado), mock.patch.object(G.time, "sleep", lambda s: None)):
            x.start()
            self.addCleanup(x.stop)
        self.empujes, self.borradas, self.vistos = [], [], []

    def _git(self, cwd, args, timeout=180):
        if args[:2] == ["rev-parse", "HEAD^{tree}"]:
            return 0, ARBOL + "\n"
        if args[:2] == ["rev-parse", "HEAD"]:
            return 0, CABEZA + "\n"
        if args[:3] == ["remote", "get-url", "origin"]:
            return 0, "https://github.com/StarSeedSystem/starseed-system.git\n"
        if args[:1] == ["push"]:
            (self.borradas if "--delete" in args else self.empujes).append(args[-1])
            return 0, ""
        return 1, "?"

    def _gh(self, run):
        def gh(args, timeout=60):
            ruta = args[1] if len(args) > 1 else ""
            if "actions/runs?" in ruta:
                return 0, json.dumps([dict(run, name="comprobar-nube")]), ""
            if ruta.endswith("/jobs"):
                return 0, json.dumps([{"steps": [{"name": "tsc", "conclusion": run.get("paso_falla", "success")}]}]), ""
            if "actions/runs/" in ruta:
                return 0, json.dumps({"status": run["status"], "conclusion": run.get("conclusion")}), ""
            if args[:2] == ["run", "view"]:
                self.vistos.append(ruta)
                return 0, "puertas\ttsc\terror TS2322: Type 'x' is not assignable", ""
            return 1, "", "?"
        return gh

    def test_rapido_no_borra_rama_ajena_y_la_marca(self):
        ajena = {"estado": "en_curso", "rama": "comprobar/otra/1", "run": 55, "t": T, "visto": T - 600}
        with open(self.estado, "w") as f:
            json.dump({"otra": ajena}, f)
        with mock.patch.object(G, "_git", self._git), \
                mock.patch.object(G, "_gh", self._gh({"id": 55, "status": "completed", "conclusion": "success"})):
            G.comprobar(BASE, [], ["src/a.ts"], cwd=self.tmp.name, ahora=T + 900, rapido=True)
        self.assertEqual(self.borradas, [])  # nada se borra mientras la puerta espera
        self.assertEqual(len(self.empujes), 1)  # la propia sí se lanzó
        with open(self.estado) as f:
            d = json.load(f)
        e = d["otra"]
        self.assertEqual(e["estado"], "ok")
        self.assertTrue(e["pendiente_borrar"])

    def test_rapido_difiere_tambien_el_detalle_del_fallo(self):
        ajena = {"estado": "en_curso", "rama": "comprobar/otra/2", "run": 56, "t": T, "visto": T - 600}
        with open(self.estado, "w") as f:
            json.dump({"otra": ajena}, f)
        run = {"id": 56, "status": "completed", "conclusion": "failure", "paso_falla": "failure"}
        with mock.patch.object(G, "_git", self._git), mock.patch.object(G, "_gh", self._gh(run)):
            G.comprobar(BASE, [], ["src/a.ts"], cwd=self.tmp.name, ahora=T + 900, rapido=True)
        self.assertEqual(self.vistos, [])  # ni gh log-failed: eso lo paga la llamada lenta
        with open(self.estado) as f:
            d = json.load(f)
        e = d["otra"]
        self.assertEqual(e["estado"], "fallo")
        self.assertTrue(e["pendiente_detalle"])

    def test_una_llamada_normal_completa_lo_pendiente(self):
        ajena = {"estado": "fallo", "paso": "tsc", "rama": "comprobar/otra/3", "run": 57, "t": T,
                 "visto": T - 600, "detalle": "", "pendiente_borrar": True, "pendiente_detalle": True}
        with open(self.estado, "w") as f:
            json.dump({"otra": ajena}, f)
        with mock.patch.object(G, "_git", self._git), \
                mock.patch.object(G, "_gh", self._gh({"id": 57, "status": "completed", "conclusion": "success"})):
            G.comprobar(BASE, [], ["src/a.ts"], cwd=self.tmp.name, ahora=T + 900)
        self.assertIn("comprobar/otra/3", self.borradas)
        with open(self.estado) as f:
            d = json.load(f)
        e = d["otra"]
        self.assertFalse(e.get("pendiente_borrar"))
        self.assertFalse(e.get("pendiente_detalle"))
        self.assertIn("TS2322", e.get("detalle") or "")


class LaPuertaDelOrquestadorEspera(unittest.TestCase):
    """(CAP1026P) La puerta tsc del orquestador de la Mac: lanza en GitHub y ESPERA el veredicto del paso tsc."""

    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        p = mock.patch.object(G, "ESTADO", os.path.join(self.tmp.name, "comprobar-github.json"))
        p.start()
        self.addCleanup(p.stop)
        self.t = [T]
        self.dormidas = []

    def _reloj(self):
        return self.t[0]

    def _dormir(self, s):
        self.dormidas.append(s)
        self.t[0] += s

    def _correr(self, respuestas, entrada=None, jobs=None, esperar_s=600):
        seq = list(respuestas)

        def comprobar(base, shas, cambiados, cwd=None, rapido=False):
            return seq.pop(0) if len(seq) > 1 else seq[0]
        with mock.patch.object(G, "comprobar", comprobar), \
                mock.patch.object(G, "_entrada", lambda b, c: entrada), \
                mock.patch.object(G, "_jobs", lambda run: jobs or []):
            return G.esperar_tsc(BASE, ["src/a.ts"], self.tmp.name, esperar_s, dormir=self._dormir, reloj=self._reloj)

    def test_paso_tsc(self):
        self.assertEqual(G.paso_tsc([{"steps": [{"name": "tsc", "conclusion": "success"}]}]), "success")
        self.assertEqual(G.paso_tsc([{"steps": [{"name": "tsc", "conclusion": None}]}]), "")
        self.assertEqual(G.paso_tsc([{"steps": [{"name": "tsc", "conclusion": "skipped"}]}]), "skipped")
        self.assertEqual(G.paso_tsc([]), "")

    def test_espera_y_da_el_verde(self):
        esperando = (False, G.ESPERANDO + " (run 9): lanzada", True)
        r = self._correr([esperando, esperando, (True, "tsc y pruebas en verde en GitHub (run 9)", False)])
        self.assertEqual(r[0], True)
        self.assertEqual(self.dormidas, [G.SONDEO_S, G.SONDEO_S])

    def test_el_paso_tsc_en_verde_no_espera_a_las_pruebas(self):
        esperando = (False, G.ESPERANDO + " (run 9, 3 min): en la próxima pasada", True)
        jobs = [{"steps": [{"name": "tsc", "conclusion": "success"}, {"name": "pruebas TS", "conclusion": None}]}]
        r = self._correr([esperando], entrada={"run": 9, "estado": "en_curso"}, jobs=jobs)
        self.assertEqual(r[0], True)
        self.assertIn("run 9", r[1])
        self.assertEqual(self.dormidas, [])

    def test_unas_pruebas_rojas_no_son_un_tsc_rojo(self):
        r = self._correr([(False, "en GitHub (run 5) falla «pruebas TS»: x", False)], entrada={"paso": "pruebas TS", "run": 5})
        self.assertEqual(r[0], True)
        r = self._correr([(False, "en GitHub (run 5) falla «tsc»: error TS1", False)], entrada={"paso": "tsc", "run": 5})
        self.assertEqual(r, (False, "en GitHub (run 5) falla «tsc»: error TS1"))

    def test_unas_pruebas_rojas_guardadas_con_otro_main_tampoco_son_un_tsc_rojo(self):
        # 07-12: el rojo venía de la clave de otro main; aquí no había entrada y «pruebas del puente» pasó por tsc.
        r = self._correr([(False, "en GitHub (run 5) falla «pruebas del puente»: x", False)], entrada=None)
        self.assertEqual(r[0], True)
        self.assertIn("run 5", r[1])
        r = self._correr([(False, "en GitHub (run 5) falla «tsc»: error TS1", False)], entrada=None)
        self.assertEqual(r, (False, "en GitHub (run 5) falla «tsc»: error TS1"))

    def test_sin_veredicto_cae_al_a1_o_a_la_mac(self):
        self.assertIsNone(self._correr([None]))
        self.assertIsNone(self._correr([(False, G.ESPERANDO + ": ya hay 6 comprobaciones en marcha", True)]))
        self.assertIsNone(self._correr([(False, "GitHub: no pude subir la rama de comprobación (x)", True)]))
        self.assertIsNone(self._correr([(False, G.ESPERANDO + ": el run 3 acabó «Dependencias» (del medio): se repite", True)]))
        self.assertEqual(self.dormidas, [])
        # y si pasa el tiempo sin veredicto, tampoco se queda esperando para siempre
        self.assertIsNone(self._correr([(False, G.ESPERANDO + " (run 4): lanzada", True)], entrada={"run": 4}, esperar_s=95))
        self.assertEqual(len(self.dormidas), 4)

    def test_sin_run_en_github_no_espera_a_ciegas(self):
        self.assertIsNone(self._correr([(False, G.ESPERANDO + " (run ?): lanzada", True)], entrada={"estado": "en_curso"}))
        self.assertEqual(len(self.dormidas), G.SIN_RUN_S // G.SONDEO_S + 1)


    def _lenta(self, primera_s, run_en_s=None, paso="success"):
        """(SUP0211U) La primera llamada tarda `primera_s` (el push y el refresco de las demás con la Mac
        cargada); el run aparece `run_en_s` después de esa llamada (None: nunca)."""
        esperando = (False, G.ESPERANDO + " (run ?): lanzada", True)
        llamadas = []

        def comprobar(base, shas, cambiados, cwd=None, rapido=False):
            if not llamadas:
                self.t[0] += primera_s
                llamadas.append(self.t[0])
            return esperando

        def entrada(b, c):
            if run_en_s is not None and self.t[0] >= llamadas[0] + run_en_s:
                return {"estado": "en_curso", "run": 9}
            return {"estado": "en_curso"}

        jobs = [{"steps": [{"name": "tsc", "conclusion": paso}]}]
        with mock.patch.object(G, "comprobar", comprobar), mock.patch.object(G, "_entrada", entrada), \
                mock.patch.object(G, "_jobs", lambda run: jobs):
            return G.esperar_tsc(BASE, ["src/a.ts"], self.tmp.name, 1500, dormir=self._dormir, reloj=self._reloj)

    def test_el_plazo_sin_run_cuenta_desde_el_push(self):
        # 02-11, 23:07: la primera llamada tardó ~4 min; el run nació 21 s después de que la puerta se rindiera
        # («GitHub sin veredicto en 268 s») y salió en verde mientras la Mac compilaba 30 min.
        r = self._lenta(250, run_en_s=60)
        self.assertIsNotNone(r)
        self.assertEqual(r[0], True)
        self.assertIn("run 9", r[1])

    def test_sin_run_se_rinde_el_plazo_despues_del_push(self):
        self.assertIsNone(self._lenta(250, run_en_s=None))
        self.assertEqual(len(self.dormidas), G.SIN_RUN_S // G.SONDEO_S + 1)
        self.assertGreaterEqual(self.t[0] - T, 250 + G.SIN_RUN_S)

    def test_github_puede_tardar_minutos_en_crear_el_run(self):
        # Con GitHub cargado el run tarda en aparecer: el plazo deja margen (no 3 min justos).
        self.assertGreaterEqual(G.SIN_RUN_S, 300)
        r = self._lenta(5, run_en_s=270)
        self.assertEqual(r[0], True)


class EnTraerNube(unittest.TestCase):
    def test_comprobandose_es_del_medio_y_no_toca_el_a1(self):
        import traer_nube as Tn

        a1 = mock.Mock()
        with mock.patch.object(G, "comprobar", return_value=(False, G.ESPERANDO + " (run 5): lanzada", True)), \
                mock.patch.dict(sys.modules, {"comprobar_en_a1": a1}), mock.patch.object(Tn, "_correr_en") as correr:
            ok, detalle = Tn._puertas("abc", ["def"], ["src/lib/x.ts"], cwd="/tmp")
        self.assertFalse(ok)
        self.assertTrue(Tn.es_fallo_del_medio(detalle))
        a1.comprobar.assert_not_called()
        correr.assert_not_called()

    def test_el_veredicto_de_github_manda(self):
        import traer_nube as Tn

        with mock.patch.object(G, "comprobar", return_value=(True, "verde en GitHub", False)):
            self.assertEqual(Tn._puertas("abc", ["def"], ["src/lib/x.ts"], cwd="/tmp"), (True, "verde en GitHub"))


if __name__ == "__main__":
    unittest.main()
