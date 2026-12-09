"""CLR1205C-d1 (parte 1): Cloudroom como capacidad real.

- Los hilos «idle» reutilizables cuentan como capacidad: se reparten con la receta
  `thread update --provider … --model …` (con un reintento si da HTTP 500),
  `vm run --thread …` (preparar rama y modelos) y `thread tell …`, y quedan
  registrados hilo↔tarea en cloudroom-hilos.json. Un hilo cuya última tarea
  sigue en marcha (abierta en el registro) nunca se pisa.
- Un 429 del tope mensual de hilos NUEVOS no se reintenta: se apunta hasta
  cuándo dura (la fecha viene en el mensaje) y el medio vive de los reutilizables.
  Los hilos «pending» que ya no van a arrancar vuelven a la cola.
- Un TimeoutExpired de room-cli con la Mac cargada se reintenta una vez con más
  plazo; si sigue, se enfría 5 min diciendo «la Mac tardó».
- El medio dice la verdad: créditos usados/libres, reutilizables, tope y tareas hoy.
- Las máquinas propias starseed-a1 / starseed-maggabox cuentan como capacidad local.

Todo con room-cli inyectado y carpetas temporales: nunca se toca la red ni disco real.
"""
import json
import os
import subprocess
import sys
import tempfile
import unittest
from contextlib import nullcontext
from datetime import datetime, timezone
from unittest import mock

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import cloudroom_lanzar as C  # noqa: E402
import cloudroom_modelos as CM  # noqa: E402
import medio_cloudroom as MC  # noqa: E402

CM.PI_MODELOS = "/nonexistent/cloudroom-pi-modelos.json"

AHORA = datetime(2026, 12, 5, 12, 0, tzinfo=timezone.utc).timestamp()
TOPE_HASTA = datetime(2026, 12, 24, tzinfo=timezone.utc).timestamp()


class Hecho:
    def __init__(self, rc=0, out="", err=""):
        self.returncode, self.stdout, self.stderr = rc, out, err


def fila(tarea, t, hilo=None, **extra):
    return dict({"tarea": tarea, "hilo": hilo or "h-" + tarea, "t": t}, **extra)


NUBE = {"authenticated": True, "harnesses": [
    {"id": "pi", "models": [{"model": "nvidia/minimaxai/minimax-m3.1-flash"}]}]}
PI_MODEL = "nvidia/minimaxai/minimax-m3.1-flash"
LISTA_IDLE = {"threads": [
    {"id": "h-idle-1", "status": "idle", "executionTarget": "cloud",
     "model": "nvidia/z-ai/glm-5.3", "provider": "pi"},
    {"id": "h-idle-2", "status": "idle", "executionTarget": "cloud",
     "model": "nvidia/z-ai/glm-5.3", "provider": "pi"},
    {"id": "h-running", "status": "running", "executionTarget": "cloud",
     "model": "nvidia/z-ai/glm-5.3", "provider": "pi"},
    {"id": "h-pending", "status": "pending", "executionTarget": "cloud",
     "model": "pi", "provider": "pi"},
]}


class Maquina(unittest.TestCase):
    def setUp(self):
        self.dir = tempfile.mkdtemp()
        self.progreso = os.path.join(self.dir, "progreso.json")
        self.registro = os.path.join(self.dir, "hilos.json")
        self.ordenes = []
        parches = [
            mock.patch.object(C, "REGISTRO", self.registro),
            mock.patch.object(C.traer_nube, "PROGRESO", self.progreso),
            mock.patch.object(C.traer_nube, "CERROJOS", self.dir),
            mock.patch.object(C.RN, "CerrojoReparto", lambda *a, **k: nullcontext()),
            mock.patch.object(C.CM, "MEDIDORES", os.path.join(self.dir, "m.json")),
            mock.patch.object(C.CM, "LIMITES", os.path.join(self.dir, "l.json")),
            mock.patch.object(C.CM, "SALUD", os.path.join(self.dir, "s.json")),
            mock.patch.object(CM, "PI_MODELOS", "/nonexistent/x.json"),
            mock.patch.object(C.CM, "pi_declarados", lambda ruta=None: [PI_MODEL]),
            mock.patch.dict(os.environ, {"STARSEED_CLOUDROOM_MODELO": "",
                                          "STARSEED_CLOUDROOM_PROYECTO": "proj"}),
            mock.patch.object(C.traer_nube, "_colas_por_id", lambda: {
                "A": ("c.json", {"id": "A", "titulo": "uno", "ola": "1205C", "prompt": "haz A"}),
                "B": ("c.json", {"id": "B", "titulo": "dos", "ola": "1205C", "prompt": "haz B"}),
                "C": ("c.json", {"id": "C", "titulo": "tres", "ola": "1205C", "prompt": "haz C"}),
            }),
        ]
        for p in parches:
            p.start()
            self.addCleanup(p.stop)

    def correr(self, *, estado=None, lista=None, update_falla_veces=0, tell_ok=True):
        """room-cli falso: cuenta los intentos por orden, sin red ni disco real."""
        cont = {"update": 0}

        def run(orden, **kw):
            self.ordenes.append(list(orden))
            cuerpo = orden[1:3]
            if cuerpo == ["cloud", "status"]:
                return Hecho(out=json.dumps(estado or {"authenticated": True, "harnesses": NUBE["harnesses"],
                                                        "planUsage": {"agentsUsed": 100, "agentsTotal": 100}}))
            if cuerpo == ["cloud", "env", "list"]:
                return Hecho(out=json.dumps({"variables": [{"name": "NVIDIA_API_KEY"}]}))
            if cuerpo == ["thread", "list"]:
                return Hecho(out=json.dumps(lista if lista is not None else LISTA_IDLE))
            if cuerpo == ["thread", "update"]:
                cont["update"] += 1
                if cont["update"] <= update_falla_veces:
                    return Hecho(rc=1, err="HTTP 500: internal")
                return Hecho(out=json.dumps({"ok": True}))
            if orden[1:3] == ["vm", "run"]:
                return Hecho(out="preparado")
            if cuerpo == ["thread", "tell"]:
                return Hecho(out=json.dumps({"ok": True})) if tell_ok else Hecho(rc=1, err="sin hilo")
            if cuerpo == ["thread", "spawn"]:
                return Hecho(rc=1, err="HTTP 429: You started 10 new cloud threads this month")
            if orden[:2] == ["git", "rev-parse"]:
                return Hecho(out="base123\n")
            return Hecho()
        return run

    def de(self, *cuerpo):
        return [o for o in self.ordenes if o[1:1 + len(cuerpo)] == list(cuerpo)]

    def preparar_registro(self, filas):
        json.dump(filas, open(self.registro, "w"))

    def preparar_progreso(self, d):
        json.dump(d, open(self.progreso, "w"))


class ReutilizarIdle(Maquina):
    def test_reparte_en_hilos_idle_y_registra_hilo_tarea(self):
        self.preparar_progreso({})
        self.preparar_registro([])
        r = C.lanzar(["A", "B"], medio={"estado": "usable"}, ahora=AHORA,
                     run=self.correr(), cli="room-cli")
        self.assertEqual(sorted(r["lanzadas"]), ["A", "B"])
        updates = self.de("thread", "update")
        self.assertEqual(len(updates), 2)
        for o in updates:
            self.assertIn("--provider", o)
            self.assertIn("--model", o)
            self.assertIn(PI_MODEL, o)
        vms = self.de("vm", "run")
        self.assertEqual(len(vms), 2)
        tells = self.de("thread", "tell")
        self.assertEqual(len(tells), 2)
        hilos_tell = {o[3] for o in tells}
        self.assertEqual(hilos_tell, {"h-idle-1", "h-idle-2"})
        self.assertEqual(self.de("thread", "spawn"), [])
        reg = C.leer_registro()
        pares = {(x["tarea"], x["hilo"]) for x in reg}
        self.assertEqual(pares, {("A", "h-idle-1"), ("B", "h-idle-2")})
        self.assertTrue(all(x.get("harness") == "pi" and x.get("modelo") == PI_MODEL for x in reg))
        self.assertTrue(all(x.get("reutilizado") for x in reg))
        p = json.load(open(self.progreso))
        self.assertEqual(p["A"]["estado"], "reasignada")
        self.assertEqual(p["A"]["medio"], "cloudroom")

    def test_update_500_se_repite_una_vez(self):
        self.preparar_progreso({})
        self.preparar_registro([])
        r = C.lanzar(["A"], medio={"estado": "usable"}, ahora=AHORA,
                     run=self.correr(update_falla_veces=1), cli="room-cli")
        self.assertEqual(r["lanzadas"], ["A"])
        self.assertEqual(len(self.de("thread", "update")), 2)

    def test_hilo_ocupado_no_se_pisa(self):
        # h-idle-1 tiene su última tarea en marcha (abierta): no se reutiliza.
        self.preparar_progreso({"X": {"estado": "reasignada", "medio": "cloudroom"},
                                  "A": {"estado": "pendiente"}})
        self.preparar_registro([fila("X", AHORA - 3600, hilo="h-idle-1",
                                     harness="pi", modelo="nvidia/z-ai/glm-5.3",
                                     rama_pedida="nube/cr-1/ola/X")])
        r = C.lanzar(["A"], medio={"estado": "usable"}, ahora=AHORA,
                     run=self.correr(), cli="room-cli")
        self.assertEqual(r["lanzadas"], ["A"])
        tells = {o[3] for o in self.de("thread", "tell")}
        self.assertNotIn("h-idle-1", tells)
        self.assertIn("h-idle-2", tells)

    def test_los_pending_que_no_arrancan_vuelven_a_la_cola(self):
        # Un hilo «pending» registrado ya no va a arrancar: su tarea vuelve (sin gastarse).
        self.preparar_progreso({"P": {"estado": "reasignada", "medio": "cloudroom"},
                                  "A": {"estado": "pendiente"}})
        self.preparar_registro([fila("P", AHORA - 48 * 3600, hilo="h-pending",
                                     harness="pi", modelo=PI_MODEL,
                                     rama_pedida="nube/cr-1/ola/P")])
        self.correr()( ["room-cli", "thread", "list", "--json"] )
        r = C.lanzar(["A"], medio={"estado": "usable"}, ahora=AHORA,
                     run=self.correr(), cli="room-cli")
        self.assertEqual(r["lanzadas"], ["A"])
        p = json.load(open(self.progreso))
        self.assertEqual(p["P"]["estado"], "pendiente")
        self.assertNotEqual(p["P"].get("medio"), "cloudroom")


class TopeMensual(Maquina):
    ERR = "HTTP 429: You started 10 new cloud threads this month (resets 2026-12-24)"

    def test_429_mensual_no_se_reintenta_y_se_apunta_hasta_cuando(self):
        c = CM.clasificar_error(self.ERR)
        self.assertEqual(c["tipo"], "tope_mensual")
        self.assertFalse(c["reintentar"])
        self.assertEqual(c.get("tope_hasta"), TOPE_HASTA)
        c2 = MC.clasificar_error_cloudroom(self.ERR)
        self.assertEqual(c2["tipo"], "tope_mensual")
        self.assertFalse(c2["reintentar"])
        self.assertEqual(C.tope_mensual_hasta(self.ERR), TOPE_HASTA)

    def test_spawn_429_no_reintenta_y_vive_de_reutilizables(self):
        # Sin hilos idle y con cupo de ritmo: el spawn da el 429 del tope, no se
        # reintenta con otro modelo y la tarea vuelve sin gastarse.
        self.preparar_progreso({})
        self.preparar_registro([])
        vacia = {"threads": [{"id": "h-busy", "status": "running", "executionTarget": "cloud"}]}
        estado = {"authenticated": True, "harnesses": NUBE["harnesses"],
                  "planUsage": {"agentsUsed": 10, "agentsTotal": 100}}
        r = C.lanzar(["A"], medio={"estado": "usable"}, ahora=AHORA,
                     run=self.correr(estado=estado, lista=vacia), cli="room-cli")
        self.assertEqual(r["lanzadas"], [])
        self.assertLessEqual(len(self.de("thread", "spawn")), 1)
        self.assertEqual(r.get("tope_mensual_hasta"), TOPE_HASTA)
        p = json.load(open(self.progreso))
        self.assertEqual(p["A"]["estado"], "pendiente")

    def test_con_idle_aunque_spawn_de_429_se_reutiliza(self):
        self.preparar_progreso({})
        self.preparar_registro([])
        r = C.lanzar(["A"], medio={"estado": "usable"}, ahora=AHORA,
                     run=self.correr(), cli="room-cli")
        self.assertEqual(r["lanzadas"], ["A"])  # reutilizó, no spawnó
        self.assertEqual(self.de("thread", "spawn"), [])


class TimeoutMac(unittest.TestCase):
    def test_timeout_se_reintenta_una_vez_con_mas_plazo(self):
        ordenes = []
        veces = {"n": 0}

        def run(orden, **kw):
            ordenes.append((list(orden), kw.get("timeout")))
            veces["n"] += 1
            if veces["n"] == 1:
                raise subprocess.TimeoutExpired(orden, 30)
            return Hecho(out=json.dumps({"ok": True}))

        datos, err = C._json_cli(run, ["room-cli", "cloud", "status", "--json"], timeout=30)
        self.assertEqual(datos, {"ok": True})
        self.assertEqual(err, "")
        self.assertEqual(len(ordenes), 2)
        self.assertGreater(ordenes[1][1], ordenes[0][1])

    def test_tras_la_pasada_timeout_enfria_5min_diciendo_la_mac_tardo(self):
        with tempfile.TemporaryDirectory() as d:
            ruta = os.path.join(d, "uso.json")

            class Cr:
                def leer_registro(self):
                    return []

                def abiertos(self, registro):
                    return []

            MC.guardar_uso({}, ruta)
            MC.tras_la_pasada({"lanzadas": [], "motivo": "TimeoutExpired: room-cli tardó (la Mac tardó)"},
                              Cr(), AHORA, cerrar=lambda: False, ruta=ruta)
            uso = MC.leer_uso(ruta)
            self.assertEqual(uso["enfriar_hasta"], AHORA + 5 * 60)
            self.assertIn("la Mac tardó", uso["enfriar_motivo"])
            self.assertNotIn("no disponible", uso["enfriar_motivo"])

    def test_sondear_timeout_reintenta_y_no_dice_no_disponible(self):
        ordenes, veces = [], {"status": 0}

        def run(orden, **kw):
            ordenes.append((list(orden), kw.get("timeout")))
            if orden[1:3] == ["status", "--json"] or orden[1:] == ["status", "--json"]:
                veces["status"] += 1
                if veces["status"] == 1:
                    raise subprocess.TimeoutExpired(orden, kw.get("timeout") or 30)
            if "cloud" in orden:
                return Hecho(out=json.dumps({"authenticated": True, "account": {"id": "x"}}))
            if "count" in orden:
                return Hecho(out=json.dumps({"count": 2}))
            return Hecho(out="{}")

        with mock.patch("os.path.isfile", return_value=True):
            r = MC.sondear(run=run, env={"CLOUDROOM_CLI": "room-cli"}, abierta=lambda: True,
                           esperar=lambda s: None, hay_trabajo=True)
        self.assertEqual(r["estado"], "usable")
        self.assertNotIn("TimeoutExpired", r.get("detalle", ""))


class PanelYMaquinas(unittest.TestCase):
    def test_interpretar_dice_creditos_reutilizables_tope_y_hoy(self):
        hilos = {"count": 12, "reutilizables": 3}
        nube = {"authenticated": True,
                "planUsage": {"agentsUsed": 151, "agentsTotal": 1000}}
        m = MC.interpretar({"running": True}, nube, hilos, tope_hasta=TOPE_HASTA,
                           tareas_hoy=4, registro=[], ahora=AHORA)
        txt = m["detalle"] + " " + m["capacidad"]
        self.assertIn("151", txt)
        self.assertIn("849", txt)  # 1000 − 151 libres
        self.assertIn("3", txt)
        self.assertIn("reutilizable", txt)
        self.assertIn("24", txt)  # hasta el 24-12 dura el tope
        self.assertIn("4", txt)
        self.assertIn("hoy", txt)

    def test_maquinas_propias_cuentan_como_capacidad(self):
        maquinas = [
            {"id": "starseed-a1", "status": "connected", "provider": "ssh",
             "memoria_libre_gb": 1.6, "providers": ["acp-opencode"]},
            {"id": "starseed-maggabox", "status": "connected", "provider": "ssh",
             "memoria_libre_gb": 1.3, "providers": ["acp-opencode"]},
            {"id": "otra-remota", "status": "connected", "provider": "ssh",
             "memoria_libre_gb": 8.0, "providers": []},
        ]
        locales = MC.maquinas_locales(maquinas)
        self.assertEqual({m["id"] for m in locales}, {"starseed-a1", "starseed-maggabox"})
        cap = MC.capacidad_maquinas_locales(maquinas, tareas_hoy=2)
        self.assertIn("2", cap)
        self.assertIn("local", cap)
        estado = {"maquinas_locales": maquinas}
        self.assertEqual(C.capacidad_local(estado), 2)


if __name__ == "__main__":
    unittest.main()
