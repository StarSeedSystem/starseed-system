"""Pruebas de reparto Cloudroom (CLR1212A): Cloudroom recibe trabajo real con hilos reutilizables y máquinas propias.

Prueba que con la Mac en su tope, Cloudroom toma tareas listas que la Mac no va a empezar
en su próxima ronda (no solo las «cedibles» tras dos rondas), reutiliza hilos idle y abre
hilos locales en starseed-a1/starseed-maggabox. El medidor dice cuántos créditos gastó cada tarea.

Todo simulado: ni room-cli, ni red, ni disco real (carpeta temporal, `uso` inyectado).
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
DIA = 86400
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
    return dict({"id": i, "titulo": "t" + i, "prompt": "haz " + i, "archivos": ["a.py"]}, **extra)


# ── 1. Mac en su tope: reserva de 1 ronda, no 2 ────────────────────────────────────────────────────
class MacAlTopeReservaUnaRonda(unittest.TestCase):
    """Cuando la Mac tiene todos sus trabajadores ocupados, Cloudroom debe ceder
    todo menos UNA ronda (tope_mac listas), no dos."""
    TANDA = ["L1", "L2", "L3", "L4", "L5", "L6", "L7", "L8"]

    def colas(self):
        return [("cola-a.json", [tarea(i) for i in self.TANDA])]

    @property
    def tanda(self):
        return set(self.TANDA)

    def test_cedibles_con_mac_al_tope_solo_reserva_una_ronda(self):
        """Mac tope=3, ocupados=3 → reserva 3 (1 ronda), cede L4-L8."""
        mac = {"listas": self.TANDA, "tope": 3, "ocupados": ["O1", "O2", "O3"]}
        ced, _ = R.cedibles_y_lote(self.tanda, mac, self.colas(), {})
        # Antes (2 rondas): reservaba 6, cedía solo L7-L8
        # Ahora (1 ronda al tope): reserva 3, cede L4-L8
        self.assertEqual(sorted(ced), ["L4", "L5", "L6", "L7", "L8"])

    def test_cedibles_sin_mac_al_tope_reserva_dos_rondas(self):
        """Mac tope=3, ocupados=1 → reserva 6 (2 rondas), cede solo L7-L8."""
        mac = {"listas": self.TANDA, "tope": 3, "ocupados": ["O1"]}
        ced, _ = R.cedibles_y_lote(self.tanda, mac, self.colas(), {})
        self.assertEqual(sorted(ced), ["L7", "L8"])

    def test_al_tope_con_disco_bajo_reserva_cero(self):
        """Mac tope=3, ocupados=3, disco<1GB → reserva 0, cede todo."""
        mac = {"listas": self.TANDA, "tope": 3, "ocupados": ["O1", "O2", "O3"], "disco_gb": 0.5}
        ced, _ = R.cedibles_y_lote(self.tanda, mac, self.colas(), {})
        self.assertEqual(sorted(ced), self.TANDA)


# ── 2. Hilos reutilizables (CLR1205C) ──────────────────────────────────────────────────────────────
class HilosReutilizables(unittest.TestCase):
    """Cloudroom reutiliza hilos 'idle', 'completed' de la nube que ABRIÓ EL LANZADOR.
    Solo se activa cuando el tope mensual de hilos NUEVOS se agotó."""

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
                   mock.patch.dict(os.environ, {"STARSEED_CLOUDROOM_MODELO": "", "STARSEED_CLOUDROOM_PROYECTO": "proj", "STARSEED_CLOUDROOM_SOLO_SUENOS": ""}),
                   mock.patch.object(C.traer_nube, "_colas_por_id", lambda: dict(cola))]
        for p in parches:
            p.start()
            self.addCleanup(p.stop)

    def cli(self, hilos=None, maquinas=MAQUINAS, nube=NUBE, spawn=None):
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
                maq = orden[orden.index("--machine") + 1]
                return Hecho(out=json.dumps({"thread": {"id": "h-%s-%s" % (titulo[0], maq)}}))
            if orden[1:3] == ["thread", "update"]:
                return Hecho(out=json.dumps({"ok": True}))
            if orden[1:3] == ["thread", "tell"]:
                return Hecho(out=json.dumps({"ok": True, "delivery": "sent"}))
            if orden[1:3] == ["cloud", "repo"]:
                return Hecho(out="")
            if orden[1:4] == ["vm", "run"]:
                return Hecho(out=json.dumps({"ok": True}))
            return Hecho(out=json.dumps({"ok": True}))
        return correr

    def spawns(self):
        return [o for o in self.ordenes if o[1:3] == ["thread", "spawn"]]

    def updates(self):
        return [o for o in self.ordenes if o[1:3] == ["thread", "update"]]

    def tells(self):
        return [o for o in self.ordenes if o[1:3] == ["thread", "tell"]]

    @staticmethod
    def campo(orden, flag):
        return orden[orden.index(flag) + 1]

    def nuestros(self, *hilos):
        """Deja en el registro hilos de nube que abrió el lanzador (ciclo anterior, cerrados)."""
        with open(C.REGISTRO, "w", encoding="utf-8") as f:
            json.dump([{"tarea": "VIEJA-%s" % h, "hilo": h, "t": AHORA - 45 * DIA, "final": "traida",
                        "harness": "codex", "modelo": "gpt-6-luna"} for h in hilos], f)

    def test_reutiliza_hilos_idle_y_completed_con_tope_mensual_agotado(self):
        """Con tope mensual agotado: reutiliza idle/completed; ignora error, running, archivados, ajenos."""
        hilos = [
            {"id": "i1", "status": "idle"},           # reutilizable
            {"id": "i2", "status": "completed"},      # reutilizable
            {"id": "e1", "status": "error"},          # NO: error necesita mirarse
            {"id": "w1", "status": "running"},        # NO: trabajando
            {"id": "a1", "status": "idle", "archived": True},  # NO: archivado
            {"id": "ajeno", "status": "idle", "providerId": "acp-hermes-agent",
             "environmentHostId": "host_mac", "environmentProviderId": "project-checkout"},  # NO: ajeno
        ]
        self.nuestros("i1", "i2", "e1", "w1", "a1", "ajeno")
        # Tope mensual agotado → sin hilos nuevos de nube
        r = C.lanzar(["A", "B"], medio={"estado": "usable"}, ahora=AHORA,
                     uso={"tope_mensual_hasta": "2027-01-24"}, run=self.cli(hilos), cli="room-cli")
        self.assertEqual(r["lanzadas"], ["A", "B"])
        self.assertEqual(len(self.spawns()), 0)  # no hilos nuevos
        # thread update: el hilo es el 4º argumento (índice 3)
        self.assertEqual([o[3] for o in self.updates()], ["i1", "i2"])
        # thread tell: el hilo es el 4º argumento
        self.assertEqual([o[3] for o in self.tells()], ["i1", "i2"])
        reg = C.leer_registro()
        hoy = [x for x in reg if not str(x["tarea"]).startswith("VIEJA-")]
        self.assertEqual([(x["tarea"], x["hilo"], x["reusado"]) for x in hoy],
                         [("A", "i1", True), ("B", "i2", True)])
        self.assertEqual(r.get("reutilizadas"), ["A", "B"])

    def test_hilos_persona_nunca_se_tocan(self):
        """Hilos de conversaciones personales (Hermes, Claude, Codex) no se reutilizan."""
        hilos = [
            {"id": "p1", "status": "idle", "providerId": "acp-hermes-agent",
             "environmentHostId": "host_mac", "environmentProviderId": "project-checkout"},
            {"id": "p2", "status": "idle", "providerId": "claude-code"},
            {"id": "p3", "status": "idle", "providerId": "codex", "environmentProviderId": "project-checkout"},
        ]
        r = C.lanzar(["A"], medio={"estado": "usable"}, ahora=AHORA, uso={"tope_mensual_hasta": "2027-01-24"},
                     run=self.cli(hilos), cli="room-cli")
        self.assertEqual(self.updates(), [])
        self.assertEqual(self.tells(), [])
        self.assertEqual(r["lanzadas"], ["A"])
        # Sale por máquina propia
        self.assertEqual([self.campo(o, "--machine") for o in self.spawns()], ["starseed-maggabox"])


# ── 3. Máquinas propias sin tope mensual ──────────────────────────────────────────────────────────
class MaquinasPropias(unittest.TestCase):
    """Cuando el tope mensual de hilos nuevos se agota, Cloudroom usa máquinas propias."""

    def setUp(self):
        self.dir = tempfile.mkdtemp()
        self.progreso = os.path.join(self.dir, "progreso.json")
        self.ordenes = []
        cola = {i: ("cola-x.json", tarea(i)) for i in "ABCDEFGH"}
        parches = [mock.patch.object(C, "REGISTRO", os.path.join(self.dir, "hilos.json")),
                   mock.patch.object(C.traer_nube, "PROGRESO", self.progreso),
                   mock.patch.object(C.traer_nube, "CERROJOS", self.dir),
                   mock.patch.object(C.RN, "CerrojoReparto", lambda *a, **k: nullcontext()),
                   mock.patch.object(C.CM, "MEDIDORES", os.path.join(self.dir, "medidores.json")),
                   mock.patch.object(C.CM, "LIMITES", os.path.join(self.dir, "limites.json")),
                   mock.patch.object(C.CM, "SALUD", os.path.join(self.dir, "salud.json")),
                   mock.patch.dict(os.environ, {"STARSEED_CLOUDROOM_MODELO": "", "STARSEED_CLOUDROOM_PROYECTO": "proj", "STARSEED_CLOUDROOM_SOLO_SUENOS": ""}),
                   mock.patch.object(C.traer_nube, "_colas_por_id", lambda: dict(cola))]
        for p in parches:
            p.start()
            self.addCleanup(p.stop)

    def cli(self, hilos=None, maquinas=MAQUINAS, nube=NUBE, spawn=None):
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
                maq = orden[orden.index("--machine") + 1]
                return Hecho(out=json.dumps({"thread": {"id": "h-%s-%s" % (titulo[0], maq)}}))
            if orden[1:3] == ["cloud", "repo"]:
                return Hecho(out="")
            return Hecho(out=json.dumps({"ok": True}))
        return correr

    def spawns(self):
        return [o for o in self.ordenes if o[1:3] == ["thread", "spawn"]]

    @staticmethod
    def campo(orden, flag):
        return orden[orden.index(flag) + 1]

    def maquina(self, orden):
        return self.campo(orden, "--machine")

    def test_tope_mensual_usa_maggabox_y_a1_en_orden(self):
        """Tope mensual agotado → 4 tareas: CLR1214B, 1 a la vez por máquina (Maggabox y A1); el resto espera."""
        r = C.lanzar(["A", "B", "C", "D"], medio={"estado": "usable"}, ahora=AHORA,
                     uso={"tope_mensual_hasta": "2027-01-24"}, run=self.cli([]), cli="room-cli")
        self.assertEqual(r["lanzadas"], ["A", "B"])
        maqs = [self.maquina(o) for o in self.spawns()]
        self.assertEqual(maqs, ["starseed-maggabox", "starseed-a1"])
        self.assertNotIn("cloud", maqs)
        self.assertNotIn("maggasukha", maqs)
        # Todas MEDIO_LOCAL, gasto 0
        reg = C.leer_registro()
        for x in reg:
            if not str(x["tarea"]).startswith("VIEJA-"):
                self.assertEqual(x["medio"], C.MEDIO_LOCAL)
                self.assertEqual(x["gasto"], 0)

    def test_tope_mensual_sin_maquinas_propias_dice_motivo(self):
        """Sin hilos nuevos, sin ociosos, sin máquinas → dice por qué y no lanza."""
        r = C.lanzar(["A"], medio={"estado": "usable"}, ahora=AHORA,
                     uso={"tope_mensual_hasta": "2027-01-24"}, run=self.cli([], maquinas=[]), cli="room-cli")
        self.assertEqual(r["lanzadas"], [])
        self.assertIn("tope mensual hasta 2027-01-24", r["motivo"])
        self.assertEqual(self.spawns(), [])

    def test_tope_mensual_ya_pasado_usa_nube_normal(self):
        """Fecha de reset ya pasó → vuelve a usar hilos de nube normales (sin máquinas propias si no hace falta)."""
        # Mockear app_cloudroom_abierta y mac_tiene_hueco_y_guardia_ok para que devuelvan False
        with mock.patch.object(C, "app_cloudroom_abierta", return_value=False):
            with mock.patch.object(C, "mac_tiene_hueco_y_guardia_ok", return_value=(False, "mock")):
                r = C.lanzar(["A"], medio={"estado": "usable"}, ahora=AHORA,
                             uso={"tope_mensual_hasta": "2027-01-15"}, run=self.cli([]), cli="room-cli")
        self.assertEqual([self.maquina(o) for o in self.spawns()], ["cloud"])
        self.assertEqual(r["lanzadas"], ["A"])


# ── 4. Créditos por tarea en el medidor ────────────────────────────────────────────────────────────
class CreditosPorTarea(unittest.TestCase):
    """El registro guarda gasto por tarea: 1 para hilos nuevos de nube, 0 para reutilizados y locales."""

    def test_registro_guarda_gasto_por_tarea(self):
        """Cada hilo lanzado anota su gasto (1 para nube nuevo, 0 para local/reuso)."""
        dir = tempfile.mkdtemp()
        progreso = os.path.join(dir, "progreso.json")
        cola = {i: ("cola-x.json", tarea(i)) for i in "AB"}
        parches = [mock.patch.object(C, "REGISTRO", os.path.join(dir, "hilos.json")),
                   mock.patch.object(C.traer_nube, "PROGRESO", progreso),
                   mock.patch.object(C.traer_nube, "CERROJOS", dir),
                   mock.patch.object(C.RN, "CerrojoReparto", lambda *a, **k: nullcontext()),
                   mock.patch.object(C.CM, "MEDIDORES", os.path.join(dir, "medidores.json")),
                   mock.patch.object(C.CM, "LIMITES", os.path.join(dir, "limites.json")),
                   mock.patch.object(C.CM, "SALUD", os.path.join(dir, "salud.json")),
                   mock.patch.dict(os.environ, {"STARSEED_CLOUDROOM_MODELO": "", "STARSEED_CLOUDROOM_PROYECTO": "proj", "STARSEED_CLOUDROOM_SOLO_SUENOS": ""}),
                   mock.patch.object(C.traer_nube, "_colas_por_id", lambda: dict(cola))]
        for p in parches:
            p.start()
            self.addCleanup(p.stop)

        # Mockear app_cloudroom_abierta y mac_tiene_hueco_y_guardia_ok para forzar nube
        with mock.patch.object(C, "app_cloudroom_abierta", return_value=False):
            with mock.patch.object(C, "mac_tiene_hueco_y_guardia_ok", return_value=(False, "mock")):
                def cli_nube(orden, **kw):
                    if orden[1:3] == ["cloud", "status"]:
                        return Hecho(out=json.dumps(NUBE))
                    if orden[1:3] == ["machine", "list"]:
                        return Hecho(out=json.dumps(MAQUINAS))
                    if orden[1:3] == ["thread", "list"]:
                        return Hecho(out=json.dumps({"threads": []}))
                    if orden[1:3] == ["thread", "spawn"]:
                        titulo = orden[orden.index("--title") + 1]
                        return Hecho(out=json.dumps({"thread": {"id": "h-%s-cloud" % titulo[0]}}))
                    if orden[1:3] == ["cloud", "repo"]:
                        return Hecho(out="")
                    return Hecho(out=json.dumps({"ok": True}))

                r = C.lanzar(["A", "B"], medio={"estado": "usable"}, ahora=AHORA,
                             uso={}, run=cli_nube, cli="room-cli")

        reg = C.leer_registro()
        for x in reg:
            self.assertIn("gasto", x, f"Falta 'gasto' en {x}")
            self.assertIsInstance(x["gasto"], int)
            self.assertGreaterEqual(x["gasto"], 0)
        # Hilos nuevos de nube: gasto 1
        self.assertEqual(reg[0]["gasto"], 1)
        self.assertEqual(reg[1]["gasto"], 1)

    def test_registro_gasto_cero_para_reuso_y_local(self):
        """Hilos reutilizados y máquinas propias: gasto 0."""
        dir = tempfile.mkdtemp()
        progreso = os.path.join(dir, "progreso.json")
        cola = {i: ("cola-x.json", tarea(i)) for i in "AB"}
        parches = [mock.patch.object(C, "REGISTRO", os.path.join(dir, "hilos.json")),
                   mock.patch.object(C.traer_nube, "PROGRESO", progreso),
                   mock.patch.object(C.traer_nube, "CERROJOS", dir),
                   mock.patch.object(C.RN, "CerrojoReparto", lambda *a, **k: nullcontext()),
                   mock.patch.object(C.CM, "MEDIDORES", os.path.join(dir, "medidores.json")),
                   mock.patch.object(C.CM, "LIMITES", os.path.join(dir, "limites.json")),
                   mock.patch.object(C.CM, "SALUD", os.path.join(dir, "salud.json")),
                   mock.patch.dict(os.environ, {"STARSEED_CLOUDROOM_MODELO": "", "STARSEED_CLOUDROOM_PROYECTO": "proj", "STARSEED_CLOUDROOM_SOLO_SUENOS": ""}),
                   mock.patch.object(C.traer_nube, "_colas_por_id", lambda: dict(cola))]
        for p in parches:
            p.start()
            self.addCleanup(p.stop)

        # Tope mensual agotado + hilo ocioso → reuso (gasto 0)
        hilos = [{"id": "i1", "status": "idle"}]
        with open(C.REGISTRO, "w", encoding="utf-8") as f:
            json.dump([{"tarea": "VIEJA-i1", "hilo": "i1", "t": AHORA - 45 * DIA, "final": "traida",
                        "harness": "codex", "modelo": "gpt-6-luna"}], f)

        def cli_mixto(orden, **kw):
            if orden[1:3] == ["cloud", "status"]:
                return Hecho(out=json.dumps(NUBE))
            if orden[1:3] == ["machine", "list"]:
                return Hecho(out=json.dumps(MAQUINAS))
            if orden[1:3] == ["thread", "list"]:
                return Hecho(out=json.dumps({"threads": hilos}))
            if orden[1:3] == ["thread", "update"]:
                return Hecho(out=json.dumps({"ok": True}))
            if orden[1:3] == ["thread", "tell"]:
                return Hecho(out=json.dumps({"ok": True, "delivery": "sent"}))
            if orden[1:3] == ["thread", "spawn"]:
                titulo = orden[orden.index("--title") + 1]
                maq = orden[orden.index("--machine") + 1]
                return Hecho(out=json.dumps({"thread": {"id": "h-%s-%s" % (titulo[0], maq)}}))
            if orden[1:3] == ["cloud", "repo"]:
                return Hecho(out="")
            if orden[1:4] == ["vm", "run"]:
                return Hecho(out=json.dumps({"ok": True}))
            return Hecho(out=json.dumps({"ok": True}))

        r = C.lanzar(["A", "B"], medio={"estado": "usable"}, ahora=AHORA,
                     uso={"tope_mensual_hasta": "2027-01-24"}, run=cli_mixto, cli="room-cli")

        reg = C.leer_registro()
        hoy = [x for x in reg if not str(x["tarea"]).startswith("VIEJA-")]
        for x in hoy:
            self.assertEqual(x["gasto"], 0, f"Gasto debería ser 0 para reuso/local, es {x['gasto']} en {x}")


# ── 5. 429 mensual en pleno lanzamiento reconduce ─────────────────────────────────────────────────
class CuarentaYDosNueveEnLanzamiento(unittest.TestCase):
    """Si room-cli devuelve 429 mensual durante el lanzamiento, reconduce lo que falta a ociosos/maquinas."""

    def setUp(self):
        self.dir = tempfile.mkdtemp()
        self.progreso = os.path.join(self.dir, "progreso.json")
        self.ordenes = []
        cola = {i: ("cola-x.json", tarea(i)) for i in "ABC"}
        parches = [mock.patch.object(C, "REGISTRO", os.path.join(self.dir, "hilos.json")),
                   mock.patch.object(C.traer_nube, "PROGRESO", self.progreso),
                   mock.patch.object(C.traer_nube, "CERROJOS", self.dir),
                   mock.patch.object(C.RN, "CerrojoReparto", lambda *a, **k: nullcontext()),
                   mock.patch.object(C.CM, "MEDIDORES", os.path.join(self.dir, "medidores.json")),
                   mock.patch.object(C.CM, "LIMITES", os.path.join(self.dir, "limites.json")),
                   mock.patch.object(C.CM, "SALUD", os.path.join(self.dir, "salud.json")),
                   mock.patch.dict(os.environ, {"STARSEED_CLOUDROOM_MODELO": "", "STARSEED_CLOUDROOM_PROYECTO": "proj", "STARSEED_CLOUDROOM_SOLO_SUENOS": ""}),
                   mock.patch.object(C.traer_nube, "_colas_por_id", lambda: dict(cola))]
        for p in parches:
            p.start()
            self.addCleanup(p.stop)

    def test_429_mensual_reconduce_a_ociosos_y_propias(self):
        """Primer spawn en nube da 429 → anota fecha reset, siguientes usan ocioso y Maggabox."""
        hilos = [{"id": "i1", "status": "idle"}]
        with open(C.REGISTRO, "w", encoding="utf-8") as f:
            json.dump([{"tarea": "VIEJA-i1", "hilo": "i1", "t": AHORA - 45 * DIA, "final": "traida",
                        "harness": "codex", "modelo": "gpt-6-luna"}], f)
    
        def spawn_429_luego_local(orden, **kw):
            self.ordenes.append(orden)
            if orden[1:3] == ["cloud", "status"]:
                return Hecho(out=json.dumps(NUBE))
            if orden[1:3] == ["machine", "list"]:
                return Hecho(out=json.dumps(MAQUINAS))
            if orden[1:3] == ["thread", "list"]:
                return Hecho(out=json.dumps({"threads": hilos}))
            if orden[1:3] == ["thread", "spawn"]:
                maq = orden[orden.index("--machine") + 1]
                if maq == "cloud":
                    return Hecho(rc=1, err="HTTP 429: You started 10 new cloud threads this month (resets 2027-02-01)")
                titulo = orden[orden.index("--title") + 1]
                return Hecho(out=json.dumps({"thread": {"id": "h-%s-%s" % (titulo[0], maq)}}))
            if orden[1:3] == ["thread", "update"]:
                return Hecho(out=json.dumps({"ok": True}))
            if orden[1:3] == ["thread", "tell"]:
                return Hecho(out=json.dumps({"ok": True, "delivery": "sent"}))
            if orden[1:3] == ["cloud", "repo"]:
                return Hecho(out="")
            return Hecho(out=json.dumps({"ok": True}))
    
        # Mockear para forzar uso de nube primero (app cerrada, gobernador sin hueco)
        with mock.patch.object(C, "app_cloudroom_abierta", return_value=False):
            with mock.patch.object(C, "mac_tiene_hueco_y_guardia_ok", return_value=(False, "mock")):
                r = C.lanzar(["A", "B", "C"], medio={"estado": "usable"}, ahora=AHORA,
                             run=spawn_429_luego_local, cli="room-cli")
        self.assertEqual(r["tope_mensual_detectado"], "2027-02-01")
        self.assertEqual(r["lanzadas"], ["A", "B", "C"])
        self.assertEqual(r["reutilizadas"], ["A"])
        maqs = [orden[orden.index("--machine") + 1] for orden in self.ordenes if orden[1:3] == ["thread", "spawn"]]
        # Primer spawn fue cloud (falló), siguientes Maggabox
        self.assertEqual(maqs[0], "cloud")
        self.assertEqual(maqs[1:], ["starseed-maggabox", "starseed-a1"])  # CLR1214B: 1 por máquina


# ── 6. Repo vinculado antes del primer lanzamiento del día ────────────────────────────────────────
class RepoVinculadoDiario(unittest.TestCase):
    """Antes del primer lanzamiento del día, verifica que el repo está vinculado en el proyecto de la nube."""

    def setUp(self):
        self.dir = tempfile.mkdtemp()
        self.progreso = os.path.join(self.dir, "progreso.json")
        self.ordenes = []
        cola = {i: ("cola-x.json", tarea(i)) for i in "AB"}
        parches = [mock.patch.object(C, "REGISTRO", os.path.join(self.dir, "hilos.json")),
                   mock.patch.object(C.traer_nube, "PROGRESO", self.progreso),
                   mock.patch.object(C.traer_nube, "CERROJOS", self.dir),
                   mock.patch.object(C.RN, "CerrojoReparto", lambda *a, **k: nullcontext()),
                   mock.patch.object(C.CM, "MEDIDORES", os.path.join(self.dir, "medidores.json")),
                   mock.patch.object(C.CM, "LIMITES", os.path.join(self.dir, "limites.json")),
                   mock.patch.object(C.CM, "SALUD", os.path.join(self.dir, "salud.json")),
                   mock.patch.dict(os.environ, {"STARSEED_CLOUDROOM_MODELO": "", "STARSEED_CLOUDROOM_PROYECTO": "proj", "STARSEED_CLOUDROOM_SOLO_SUENOS": ""}),
                   mock.patch.object(C.traer_nube, "_colas_por_id", lambda: dict(cola))]
        for p in parches:
            p.start()
            self.addCleanup(p.stop)

    def cli(self, nube=NUBE, repo_check=""):
        def correr(orden, **kw):
            self.ordenes.append(orden)
            if orden[1:3] == ["cloud", "status"]:
                return Hecho(out=json.dumps(nube))
            if orden[1:3] == ["machine", "list"]:
                return Hecho(out=json.dumps([]))  # Sin máquinas para forzar nube
            if orden[1:3] == ["thread", "list"]:
                return Hecho(out=json.dumps({"threads": []}))
            if orden[1:3] == ["thread", "spawn"]:
                titulo = orden[orden.index("--title") + 1]
                return Hecho(out=json.dumps({"thread": {"id": "h-%s-cloud" % titulo[0]}}))
            if orden[1:3] == ["cloud", "repo"]:
                if orden[3] == "list":
                    return Hecho(out=repo_check)
                return Hecho(out="")
            return Hecho(out=json.dumps({"ok": True}))
        return correr

    def test_sin_repo_vinculado_no_abre_hilos_nube_dice_motivo(self):
        """Sin máquinas propias y sin repo vinculado → no lanza y dice motivo."""
        nube = dict(NUBE, repos=[])
        r = C.lanzar(["A"], medio={"estado": "usable"}, ahora=AHORA, run=self.cli(nube=nube, repo_check="[]"), cli="room-cli")
        self.assertEqual(r["lanzadas"], [])
        self.assertIn("no tiene vinculado el repo StarSeedSystem/starseed-system", r["motivo"])
        # No spawns, pero sí llamadas de sondeo (cloud env list, status, machine list, thread list)
        spawns = [o for o in self.ordenes if o[1:3] == ["thread", "spawn"]]
        self.assertEqual(spawns, [])

    def test_sin_repo_vinculado_usa_maquinas_propias_si_hay(self):
        """Sin repo vinculado pero con máquinas propias → usa máquinas propias."""
        def cli_con_maquinas(orden, **kw):
            self.ordenes.append(orden)
            if orden[1:3] == ["cloud", "status"]:
                return Hecho(out=json.dumps(dict(NUBE, repos=[])))
            if orden[1:3] == ["machine", "list"]:
                return Hecho(out=json.dumps(MAQUINAS))
            if orden[1:3] == ["thread", "list"]:
                return Hecho(out=json.dumps({"threads": []}))
            if orden[1:3] == ["thread", "spawn"]:
                titulo = orden[orden.index("--title") + 1]
                maq = orden[orden.index("--machine") + 1]
                return Hecho(out=json.dumps({"thread": {"id": "h-%s-%s" % (titulo[0], maq)}}))
            if orden[1:3] == ["cloud", "repo"]:
                return Hecho(out="")
            return Hecho(out=json.dumps({"ok": True}))

        r = C.lanzar(["A"], medio={"estado": "usable"}, ahora=AHORA, run=cli_con_maquinas, cli="room-cli")
        self.assertEqual(r["lanzadas"], ["A"])
        spawns = [o for o in self.ordenes if o[1:3] == ["thread", "spawn"]]
        self.assertEqual([o[o.index("--machine") + 1] for o in spawns], ["starseed-maggabox"])
        self.assertIn("repo_nube", r)

    def test_repo_vinculado_abre_hilos_nube_normal(self):
        """Repo vinculado → abre hilos de nube normales (sin máquinas propias si no hace falta)."""
        # Mockear para forzar nube (sin máquinas, app cerrada, gobernador sin hueco)
        nube = dict(NUBE, repos=["StarSeedSystem/starseed-system"])
        r = C.lanzar(["A"], medio={"estado": "usable"}, ahora=AHORA, run=self.cli(nube=nube), cli="room-cli")
        spawns = [o for o in self.ordenes if o[1:3] == ["thread", "spawn"]]
        self.assertEqual([o[o.index("--machine") + 1] for o in spawns], ["cloud"])
        self.assertEqual(r["lanzadas"], ["A"])

    def test_repo_ya_comprobado_hoy_no_vuelve_a_preguntar(self):
        """Si ya se comprobó hoy, no vuelve a preguntar a cloud repo list."""
        nube = dict(NUBE, repos=[])
        r = C.lanzar(["A"], medio={"estado": "usable"}, ahora=AHORA,
                     uso={"repo_nube_ok": "2027-01-15"}, run=self.cli(nube=nube), cli="room-cli")
        self.assertEqual(r["lanzadas"], ["A"])
        # No llamó a cloud repo list
        repo_list = [o for o in self.ordenes if o[1:3] == ["cloud", "repo"] and len(o) > 3 and o[3] == "list"]
        self.assertEqual(repo_list, [])


# ── 7. Motivo «0 lanzadas» dice razón por tarea ───────────────────────────────────────────────────
class MotivoCeroDetallado(unittest.TestCase):
    """El motivo de «0 lanzadas» dice POR CADA TAREA cuál fue la razón."""

    def test_motivo_cero_lista_cada_descarte(self):
        tareas = {"P": tarea("P", privada=True), "D": tarea("D", depende=["Z"]), "V": tarea("V")}
        progreso = {"Z": {"estado": "pendiente"}}
        registro = [{"tarea": "V", "hilo": "h1", "t": AHORA - 60}]
        m = C.motivo_cero(["P", "D", "V"], tareas, progreso, registro, AHORA, {"errores": []}, {})
        self.assertEqual(m, "0 lanzadas: ninguna de las 3 cedible(s) cabe (P privada; D espera a Z; V ya lanzada)")

    def test_si_caben_pero_sin_hueco_no_miente_con_privadas(self):
        m = C.motivo_cero(["A"], {"A": tarea("A")}, {}, [], AHORA, {"errores": []}, {"motivo": "sin cupo ahora"})
        self.assertIn("no hay hueco", m)
        self.assertNotIn("privadas", m)


if __name__ == "__main__":
    unittest.main()