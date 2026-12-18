"""AG4 (dirección 12-12): Cloudroom no recibía trabajo.

1. Con la Mac EN su tope, lo listo que no empieza en su próxima ronda es cedible (sin esperar a dos rondas
   ni a que nadie lo espere).
2. «0 lanzadas» dice POR CADA tarea cuál de las razones fue (privada / espera a X / ya lanzada).
3. Con el tope mensual de hilos nuevos agotado: hilos ociosos reutilizables y máquinas propias, sin
   hilos de nube nuevos (y un 429 mensual en pleno lanzamiento reconduce lo que falta).
4. Antes del primer lanzamiento del día, el repo vinculado en el proyecto de la nube.

Todo simulado: ni room-cli, ni red, ni la carpeta real del hogar (disco temporal, `uso` inyectado).
"""
import json
import os
import sys
import tempfile
import unittest
from contextlib import nullcontext
from unittest import mock

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import cloudroom_lanzar as C  # noqa: E402
import cloudroom_modelos as CM  # noqa: E402
import repartir_nube as R  # noqa: E402

CM.PI_MODELOS = "/nonexistent/cloudroom-pi-modelos.json"

AHORA = 1_800_000_000.0  # 2027-01-15
NUBE = {"authenticated": True, "harnesses": [
    {"id": "codex", "models": [{"model": "gpt-6-luna"}, {"model": "gpt-5.6-terra"}]}]}
MAQUINAS = [
    {"name": "maggasukha", "status": "connected", "machineProviderId": "local", "platform": "darwin"},
    {"name": "starseed-a1", "status": "connected", "machineProviderId": "ssh", "platform": "linux"},
    {"name": "starseed-maggabox", "status": "connected", "machineProviderId": "ssh", "platform": "linux"},
]


class Hecho:
    def __init__(self, rc=0, out="", err=""):
        self.returncode, self.stdout, self.stderr = rc, out, err


def tarea(i, **extra):
    return dict({"id": i, "titulo": "t" + i, "prompt": "haz " + i}, **extra)


# ── 1. cesión con la Mac en su tope ────────────────────────────────────────────────────────────────
class CesionConLaMacAlTope(unittest.TestCase):
    TANDA = ["L1", "L2", "L3", "L4", "L5", "L6", "L7", "L8"]

    def colas(self):
        # L8 la espera una cadena X1..X6 de la tanda (7 con ella: no cabe en un job): antes frenaba su cesión.
        cadena = [tarea("X%d" % i, depende=["L8" if i == 1 else "X%d" % (i - 1)]) for i in range(1, 7)]
        return [("cola-a.json", [tarea(i) for i in self.TANDA] + cadena)]

    @property
    def tanda(self):
        return set(self.TANDA) | {"X%d" % i for i in range(1, 7)}

    def test_al_tope_se_cede_todo_menos_la_proxima_ronda(self):
        mac = {"listas": self.TANDA, "tope": 3, "ocupados": ["O1", "O2", "O3"]}
        ced, _ = R.cedibles_y_lote(self.tanda, mac, self.colas(), {})
        # próxima ronda de la Mac = 3 listas; antes se guardaba 2 rondas (6) y L8 (esperada) no se cedía nunca
        self.assertEqual(sorted(ced), ["L4", "L5", "L6", "L7", "L8"])

    def test_sin_estar_al_tope_se_conserva_el_reparto_de_siempre(self):
        mac = {"listas": self.TANDA, "tope": 3, "ocupados": ["O1"]}
        ced, _ = R.cedibles_y_lote(self.tanda, mac, self.colas(), {})
        self.assertEqual(sorted(ced), ["L7"])  # 2 rondas = 6 reservadas; L8 la espera una cadena que no cabe

    def test_al_tope_respeta_las_prestadas(self):
        mac = {"listas": self.TANDA, "tope": 3, "ocupados": ["O1", "O2", "O3"]}
        ced, _ = R.cedibles_y_lote(self.tanda, mac, self.colas(), {}, ajenas={"L5"})
        self.assertNotIn("L5", ced)


# ── 2. el motivo de «0 lanzadas» ───────────────────────────────────────────────────────────────────
class MotivoDeCero(unittest.TestCase):
    def test_cada_descarte_dice_su_razon(self):
        tareas = {"P": tarea("P", privada=True), "D": tarea("D", depende=["Z"]), "V": tarea("V")}
        progreso = {"Z": {"estado": "pendiente"}}
        registro = [{"tarea": "V", "hilo": "h1", "t": AHORA - 60}]  # abierta y reciente
        self.assertEqual(C.descartes(["P", "D", "V"], tareas, progreso, registro, AHORA),
                         [("P", "privada"), ("D", "espera a Z"), ("V", "ya lanzada")])
        m = C.motivo_cero(["P", "D", "V"], tareas, progreso, registro, AHORA, {"errores": []}, {})
        self.assertEqual(m, "0 lanzadas: ninguna de las 3 cedible(s) cabe (P privada; D espera a Z; V ya lanzada)")

    def test_si_caben_pero_no_hay_hueco_no_miente_con_privadas(self):
        m = C.motivo_cero(["A"], {"A": tarea("A")}, {}, [], AHORA, {"errores": []}, {"motivo": "sin cupo ahora"})
        self.assertIn("no hay hueco", m)
        self.assertNotIn("privadas", m)

    def test_seleccionar_sigue_igual(self):
        tareas = {"A": tarea("A"), "P": tarea("P", privada=True), "B": tarea("B")}
        self.assertEqual([t["id"] for t in C.seleccionar(["P", "A", "B"], tareas, {}, [], AHORA, 1)], ["A"])


# ── 4. repo vinculado (puras) ──────────────────────────────────────────────────────────────────────
class RepoVinculado(unittest.TestCase):
    def test_formas_de_la_salida(self):
        r = "StarSeedSystem/starseed-system"
        self.assertTrue(C.repo_vinculado({"repos": [r]}, r))
        self.assertTrue(C.repo_vinculado({"data": {"repos": [{"fullName": "starseedsystem/Starseed-System"}]}}, r))
        self.assertTrue(C.repo_vinculado({"repo": "https://github.com/%s.git" % r, "added": True}, r))
        self.assertFalse(C.repo_vinculado({"repos": []}, r))
        self.assertFalse(C.repo_vinculado({"repos": [{"fullName": "otro/repo"}]}, r))
        self.assertIsNone(C.repo_vinculado({"authenticated": True, "account": {"name": "x"}}, r))  # no se sabe
        self.assertIsNone(C.repo_vinculado(None, r))


# ── (DIR1212V) qué hilos se pueden reutilizar ──────────────────────────────────────────────────────
class HilosReutilizables(unittest.TestCase):
    REG = [{"tarea": "T1", "hilo": "n1", "t": 1, "final": "traida"},
           {"tarea": "T2", "hilo": "n2", "t": 2},  # sigue abierta
           {"tarea": "T3", "hilo": "m1", "t": 3, "final": "traida", "medio": C.MEDIO_LOCAL},
           {"tarea": "T4", "hilo": "n4", "t": 4, "final": "parche"},
           {"tarea": "T5", "hilo": "n5", "t": 5, "final": "parche"},
           {"tarea": "T6", "hilo": "n6", "t": 6, "final": "parche"}]

    def test_solo_los_que_abrio_el_lanzador_y_siguen_en_la_nube(self):
        hilos = [{"id": "n1", "status": "idle"},  # nuestro, de nube y ocioso: el único que vale
                 {"id": "n2", "status": "idle"},  # nuestro, pero con su tarea aún abierta
                 {"id": "m1", "status": "idle"},  # nuestro, pero de una máquina propia
                 {"id": "n4", "status": "idle", "environmentHostId": "host_x"},  # ya no está en la nube
                 {"id": "n5", "status": "idle", "archivedAt": 123},  # archivado
                 {"id": "n6", "status": "running"},  # trabajando
                 {"id": "ajeno", "status": "idle"},  # no lo abrimos nosotros
                 {"id": "hermes", "status": "idle", "providerId": "acp-hermes-agent",
                  "environmentHostId": "host_mac", "environmentProviderId": "project-checkout"}]
        self.assertEqual(C.hilos_idle({"threads": hilos}, self.REG), ["n1"])

    def test_la_lista_medida_el_12_12_no_da_ninguno(self):
        # 91 conversaciones de Hermes en la Mac, ociosas: antes salían las 91 como «reutilizables».
        hilos = [{"id": "thr_%d" % i, "status": "idle", "providerId": "acp-hermes-agent", "model": None,
                  "environmentHostId": "host_mac", "environmentProviderId": "project-checkout"} for i in range(91)]
        self.assertEqual(C.hilos_idle(hilos, [{"tarea": "X", "hilo": "thr_otro", "t": 1, "final": "traida"}]), [])
        self.assertEqual(C.hilos_idle(hilos, []), [])

    def test_es_hilo_de_nube(self):
        self.assertTrue(C.es_hilo_de_nube({"id": "a", "providerId": "pi", "environmentHostId": None}))
        self.assertFalse(C.es_hilo_de_nube({"id": "a", "environmentHostId": "host_mac"}))
        self.assertFalse(C.es_hilo_de_nube({"id": "a", "environmentProviderId": "project-checkout"}))
        self.assertFalse(C.es_hilo_de_nube({"id": "a", "machine": "starseed-a1"}))
        self.assertFalse(C.es_hilo_de_nube(None))


# ── 3 y 4. lanzar de punta a punta ─────────────────────────────────────────────────────────────────
class Lanzar(unittest.TestCase):
    def setUp(self):
        self.dir = tempfile.mkdtemp()
        self.progreso = os.path.join(self.dir, "progreso.json")
        self.ordenes = []
        cola = {i: ("cola-x.json", tarea(i)) for i in "ABCD"}
        parches = [mock.patch.object(C, "REGISTRO", os.path.join(self.dir, "hilos.json")),
                   mock.patch.object(C.traer_nube, "PROGRESO", self.progreso),
                   mock.patch.object(C.traer_nube, "CERROJOS", self.dir),
                   mock.patch.object(C.RN, "CerrojoReparto", lambda *a, **k: nullcontext()),
                   mock.patch.object(C.CM, "MEDIDORES", os.path.join(self.dir, "medidores.json")),
                   mock.patch.object(C.CM, "LIMITES", os.path.join(self.dir, "limites.json")),
                   mock.patch.object(C.CM, "SALUD", os.path.join(self.dir, "salud.json")),
                   mock.patch.dict(os.environ, {"STARSEED_CLOUDROOM_MODELO": "", "STARSEED_CLOUDROOM_PROYECTO": "proj",
                                                "STARSEED_CLOUDROOM_SOLO_SUENOS": ""}),  # CLR1217D aparte
                   mock.patch.object(C.traer_nube, "_colas_por_id", lambda: dict(cola))]
        for p in parches:
            p.start()
            self.addCleanup(p.stop)

    def cli(self, hilos=None, maquinas=MAQUINAS, nube=NUBE, spawn=None):
        """room-cli simulado. `spawn(orden)` → Hecho; por defecto abre «h-<tarea>-<máquina>»."""
        def correr(orden, **kw):
            self.ordenes.append(orden)
            if orden[1:3] == ["cloud", "status"]:
                return Hecho(out=json.dumps(nube))
            if orden[1:3] == ["machine", "list"]:
                return Hecho(out=json.dumps(maquinas))
            if orden[1:3] == ["thread", "list"]:
                return Hecho(out=json.dumps({"threads": hilos or []}))
            if orden[1:3] == ["thread", "spawn"]:
                if spawn:
                    return spawn(orden)
                titulo = orden[orden.index("--title") + 1]
                return Hecho(out=json.dumps({"thread": {"id": "h-%s-%s" % (titulo[0], orden[orden.index("--machine") + 1])}}))
            if orden[1:3] == ["cloud", "repo"]:
                return Hecho(out="")
            return Hecho(out=json.dumps({"ok": True}))
        return correr

    def de(self, *clave):
        return [o for o in self.ordenes if o[1:1 + len(clave)] == list(clave)]

    def spawns(self):
        return self.de("thread", "spawn")

    @staticmethod
    def maquina(o):
        return o[o.index("--machine") + 1]

    def lanzar(self, ids, uso=None, **kw):
        return C.lanzar(ids, medio={"estado": "usable"}, ahora=AHORA, cli="room-cli", uso={} if uso is None else uso, **kw)

    def nuestros(self, *hilos):
        """(DIR1212V) Deja en el registro, ya cerrados y de un ciclo anterior, los hilos de nube que abrió el
        lanzador: solo esos se reutilizan."""
        with open(C.REGISTRO, "w", encoding="utf-8") as f:
            json.dump([{"tarea": "VIEJA-%s" % h, "hilo": h, "t": AHORA - 45 * 86400, "final": "traida",
                        "harness": "codex", "modelo": "gpt-6-luna"} for h in hilos], f)

    @staticmethod
    def de_hoy():
        return [x for x in C.leer_registro() if not str(x["tarea"]).startswith("VIEJA-")]

    # tope mensual agotado -------------------------------------------------------------------------
    def test_tope_mensual_usa_primero_los_hilos_ociosos_y_no_abre_hilos_de_nube(self):
        hilos = [{"id": "i1", "status": "idle"}, {"id": "i2", "status": "completed"},
                 {"id": "e1", "status": "error"}, {"id": "w1", "status": "running"},
                 {"id": "a1", "status": "idle", "archived": True}]
        self.nuestros("i1", "i2", "e1", "w1", "a1")
        r = self.lanzar(["A", "B"], uso={"tope_mensual_hasta": "2027-01-24"}, run=self.cli(hilos))
        self.assertEqual(r["lanzadas"], ["A", "B"])
        self.assertEqual(self.spawns(), [])  # ni un hilo de nube nuevo (ni local: bastan los ociosos)
        # update de modelo + tell, en el MISMO hilo ocioso; nunca el error, el que trabaja ni el archivado
        self.assertEqual([o[3] for o in self.de("thread", "update")], ["i1", "i2"])
        self.assertEqual([o[3] for o in self.de("thread", "tell")], ["i1", "i2"])
        self.assertIn("TAREA NUEVA", self.de("thread", "tell")[0][4])
        reg = self.de_hoy()
        self.assertEqual([(x["tarea"], x["hilo"], x["gasto"], x["reusado"]) for x in reg],
                         [("A", "i1", 0, True), ("B", "i2", 0, True)])
        self.assertEqual(r["reutilizadas"], ["A", "B"])
        self.assertEqual(r["quedan"], 100)  # no gastó ciclo
        self.assertEqual(json.load(open(self.progreso))["A"]["estado"], "reasignada")

    def test_tope_mensual_sin_ociosos_va_a_las_maquinas_propias_y_no_a_la_mac(self):
        r = self.lanzar(["A", "B", "C", "D"], uso={"tope_mensual_hasta": "2027-01-24"}, run=self.cli([]))
        self.assertEqual(r["lanzadas"], ["A", "B"])
        self.assertEqual([self.maquina(o) for o in self.spawns()],
                         ["starseed-maggabox", "starseed-a1"])  # CLR1214B: 1 a la vez por máquina (RAM de la Maggabox)
        self.assertNotIn("maggasukha", [self.maquina(o) for o in self.spawns()])
        self.assertNotIn("cloud", [self.maquina(o) for o in self.spawns()])
        self.assertTrue(all(x["medio"] == C.MEDIO_LOCAL and x["gasto"] == 0 for x in C.leer_registro()))
        self.assertEqual(r["medio"], C.MEDIO_LOCAL)

    def test_los_hilos_de_la_persona_no_se_tocan_nunca(self):
        # (DIR1212V) Ociosos, sí, pero no los abrió el lanzador: son sus conversaciones con Hermes, Claude Code
        # y Codex. Ni `thread update` (les cambiaría el agente) ni `thread tell` (les escribiría un encargo).
        hilos = [{"id": "p1", "status": "idle", "providerId": "acp-hermes-agent", "environmentHostId": "host_mac",
                  "environmentProviderId": "project-checkout"},
                 {"id": "p2", "status": "idle", "providerId": "claude-code"},
                 {"id": "p3", "status": "idle", "providerId": "codex", "environmentProviderId": "project-checkout"}]
        r = self.lanzar(["A"], uso={"tope_mensual_hasta": "2027-01-24"}, run=self.cli(hilos))
        self.assertEqual(self.de("thread", "update"), [])
        self.assertEqual(self.de("thread", "tell"), [])
        self.assertEqual(r["lanzadas"], ["A"])  # el trabajo sale por una máquina propia
        self.assertEqual([self.maquina(o) for o in self.spawns()], ["starseed-maggabox"])
        self.assertFalse(r.get("reutilizadas"))

    def test_tope_mensual_con_ociosos_y_propias_reparte_ociosos_primero(self):
        hilos = [{"id": "i1", "status": "idle"}]
        self.nuestros("i1")
        r = self.lanzar(["A", "B"], uso={"tope_mensual_hasta": "2027-01-24"}, run=self.cli(hilos))
        self.assertEqual(r["lanzadas"], ["A", "B"])
        self.assertEqual(r["reutilizadas"], ["A"])
        self.assertEqual([(self.maquina(o), o[o.index("--title") + 1][0]) for o in self.spawns()], [("starseed-maggabox", "B")])

    def test_tope_mensual_ya_pasado_no_frena(self):
        r = self.lanzar(["A"], uso={"tope_mensual_hasta": "2027-01-15"}, run=self.cli([]))  # el día del reset ya vale
        self.assertEqual([self.maquina(o) for o in self.spawns()], ["cloud"])
        self.assertEqual(r["lanzadas"], ["A"])

    def test_sin_hilos_nuevos_ni_ociosos_ni_maquinas_lo_dice(self):
        r = self.lanzar(["A"], uso={"tope_mensual_hasta": "2027-01-24"}, run=self.cli([], maquinas=[]))
        self.assertEqual(r["lanzadas"], [])
        self.assertIn("tope mensual hasta 2027-01-24", r["motivo"])
        self.assertEqual(self.spawns(), [])

    def test_un_429_mensual_en_pleno_lanzamiento_reconduce_lo_que_falta(self):
        def spawn(o):
            if self.maquina(o) == "cloud":
                return Hecho(rc=1, err="HTTP 429: You started 10 new cloud threads this month (resets 2027-02-01)")
            return Hecho(out=json.dumps({"thread": {"id": "h-%s" % o[o.index("--title") + 1][0]}}))
        hilos = [{"id": "i1", "status": "idle"}]
        self.nuestros("i1")
        r = self.lanzar(["A", "B", "C"], run=self.cli(hilos, spawn=spawn))
        self.assertEqual(r["tope_mensual_detectado"], "2027-02-01")
        self.assertEqual(len([o for o in self.spawns() if self.maquina(o) == "cloud"]), 1)  # no insiste con la nube
        self.assertEqual(sorted(r["lanzadas"]), ["A", "B", "C"])
        self.assertEqual(r["reutilizadas"], ["A"])  # tras el 429 sale por el hilo ocioso…
        self.assertEqual(sorted(x["tarea"] for x in C.leer_registro() if x.get("medio") == C.MEDIO_LOCAL), ["B", "C"])  # …y propias

    # repo vinculado ------------------------------------------------------------------------------
    def test_repo_sin_vincular_no_abre_hilos_de_nube_y_lo_dice(self):
        nube = dict(NUBE, repos=[])
        r = self.lanzar(["A"], run=self.cli([], maquinas=[], nube=nube))
        self.assertEqual(r["lanzadas"], [])
        self.assertIn("no tiene vinculado el repo StarSeedSystem/starseed-system", r["motivo"])
        self.assertEqual(self.spawns(), [])

    def test_repo_sin_vincular_sigue_usando_las_maquinas_propias(self):
        nube = dict(NUBE, repos=[{"fullName": "otro/repo"}])
        r = self.lanzar(["A"], run=self.cli([], nube=nube))
        self.assertEqual([self.maquina(o) for o in self.spawns()], ["starseed-maggabox"])
        self.assertIn("repo_nube", r)

    def test_repo_sin_vincular_no_reutiliza_hilos_de_nube(self):
        # (DIR1212Os) Un hilo ocioso de nube volvería al MISMO sandbox que ya falló sin repo:
        # con el repo sin vincular ni el reuso abre camino; la tarea sale por una máquina propia.
        nube = dict(NUBE, repos=[])
        self.nuestros("i1")
        r = self.lanzar(["A"], run=self.cli([{"id": "i1", "status": "idle"}], nube=nube))
        self.assertEqual(self.de("thread", "update"), [])
        self.assertEqual(self.de("thread", "tell"), [])
        self.assertEqual([self.maquina(o) for o in self.spawns()], ["starseed-maggabox"])
        self.assertEqual(r["lanzadas"], ["A"])
        self.assertFalse(r.get("reutilizadas"))
        self.assertIn("repo_nube", r)

    def test_repo_vinculado_abre_hilos_de_nube_como_siempre(self):
        nube = dict(NUBE, repos=["StarSeedSystem/starseed-system"])
        r = self.lanzar(["A"], run=self.cli([], maquinas=[], nube=nube))
        self.assertEqual([self.maquina(o) for o in self.spawns()], ["cloud"])
        self.assertEqual(r["lanzadas"], ["A"])

    def test_repo_ya_comprobado_hoy_no_vuelve_a_preguntar(self):
        nube = dict(NUBE, repos=[])
        r = self.lanzar(["A"], uso={"repo_nube_ok": "2027-01-15"}, run=self.cli([], maquinas=[], nube=nube))
        self.assertEqual(r["lanzadas"], ["A"])

    def test_repo_desconocido_no_bloquea_y_pregunta_a_cloud_repo_list(self):
        r = self.lanzar(["A"], run=self.cli([], maquinas=[]))
        self.assertEqual(r["lanzadas"], ["A"])
        self.assertEqual(len(self.de("cloud", "repo", "list")), 1)
        self.assertEqual(self.de("cloud", "repo", "add"), [])  # jamás cambia ajustes de Cloudroom

    # el motivo, de punta a punta -----------------------------------------------------------------
    def test_cero_lanzadas_dice_la_razon_de_cada_tarea(self):
        C.traer_nube._colas_por_id  # noqa: B018 (parcheado en setUp)
        cola = {"A": ("c.json", tarea("A", privada=True)), "B": ("c.json", tarea("B", depende=["Z"])), "C": ("c.json", tarea("C"))}
        with mock.patch.object(C.traer_nube, "_colas_por_id", lambda: dict(cola)):
            json.dump({"Z": {"estado": "pendiente"}}, open(self.progreso, "w"))
            json.dump([{"tarea": "C", "hilo": "hC", "t": AHORA - 60}], open(C.REGISTRO, "w"))
            r = self.lanzar(["A", "B", "C"], run=self.cli([], maquinas=[], nube=dict(NUBE, repos=["StarSeedSystem/starseed-system"])))
        self.assertEqual(r["lanzadas"], [])
        self.assertEqual(r["motivo"], "0 lanzadas: ninguna de las 3 cedible(s) cabe (A privada; B espera a Z; C ya lanzada)")


if __name__ == "__main__":
    unittest.main()
