"""CLR1214A (dirección 14-12): Cloudroom hace trabajo de verdad y gasta sus créditos con ritmo.

A. Los sueños (tareas `tipo: analisis`) los ejecuta Cloudroom: máquinas propias (gratis) y hilos de nube
   REUTILIZADOS (sin abrir hilos nuevos: el cupo mensual da HTTP 429), con su informe y su estado «informe».
B. El código cedido a Cloudroom: máquinas propias con su proveedor (no el catálogo de la nube), la pausa de la
   nube no las para, sin modelos de nube no se aborta, y los hilos en error o «Security sweep» se reutilizan.
C. Tope de créditos por día configurable, medidor que dice la verdad (151/1000, qué corre ahora).

Todo simulado: ni room-cli, ni red, ni la carpeta real del hogar (disco y raíz temporales, `uso` inyectado).
"""
import json
import os
import sys
import tempfile
import unittest
from contextlib import nullcontext
from datetime import datetime, timezone
from unittest import mock

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import cloudroom_creditos_dia as CD  # noqa: E402
import cloudroom_lanzar as C  # noqa: E402
import cloudroom_suenos as S  # noqa: E402
import medidor_cloudroom as MED  # noqa: E402
import medio_cloudroom as MCR  # noqa: E402

C.CM.PI_MODELOS = "/nonexistent/cloudroom-pi-modelos.json"

AHORA = 1_800_000_000.0  # 2027-01-15 08:00 UTC
NUBE = {"authenticated": True, "repos": ["StarSeedSystem/starseed-system"], "harnesses": [
    {"id": "codex", "models": [{"model": "gpt-6-luna"}, {"model": "gpt-5.6-terra"}]}]}
MAQUINAS = [
    {"name": "maggasukha", "status": "connected", "machineProviderId": "local", "platform": "darwin"},
    {"name": "starseed-a1", "status": "connected", "machineProviderId": "ssh", "platform": "linux"},
    {"name": "starseed-maggabox", "status": "connected", "machineProviderId": "ssh", "platform": "linux"},
]
#: Lo que de verdad contesta `room-cli usage --json` (14-12): «151 of 1000 used in the last 30 days».
USAGE = {"credits": 151, "credits_limit": 1000, "extra_credits": 0, "resets_at": "2027-01-25T00:00:00Z"}
INFORME_JSON = json.dumps({"resumen": "Resumen del área.", "hallazgos": [
    {"titulo": "Unificar los sondeos de la cabecera", "seccion": "mejora", "archivo": "src/a.ts", "linea": 2,
     "impacto": 4, "esfuerzo": 2, "confianza": 0.8, "detalle": "Hay tres sondeos con el mismo intervalo.",
     "propuesta": {"titulo": "Unificar sondeos", "archivos": ["src/a.ts"], "cambio": "Un solo intervalo."}}]})


class Hecho:
    def __init__(self, rc=0, out="", err=""):
        self.returncode, self.stdout, self.stderr = rc, out, err


def sueno(i, **extra):
    return dict({"id": i, "tipo": "analisis", "titulo": "sueño " + i, "area": "nucleo", "area_nombre": "Núcleo",
                 "lente": "rendimiento-consumo", "sesion": "2026-12-14", "archivos": ["src/a.ts"],
                 "prompt": "analiza " + i}, **extra)


def codigo(i, **extra):
    return dict({"id": i, "titulo": "t" + i, "prompt": "haz " + i}, **extra)


class Base(unittest.TestCase):
    def setUp(self):
        self.dir = tempfile.mkdtemp()
        self.raiz = os.path.join(self.dir, "repo")
        os.makedirs(os.path.join(self.raiz, "src"))
        with open(os.path.join(self.raiz, "src", "a.ts"), "w", encoding="utf-8") as f:
            f.write("const a = 1;\nsetInterval(poll, 1000);\nexport {};\n")
        self.progreso = os.path.join(self.dir, "progreso.json")
        self.ordenes = []
        self.colas = {}
        self.salidas = {}  # hilo -> texto que devuelve `thread output`
        parches = [mock.patch.object(C, "REGISTRO", os.path.join(self.dir, "hilos.json")),
                   mock.patch.object(C, "REGISTRO_SUENOS", os.path.join(self.dir, "suenos.json")),
                   mock.patch.object(C.traer_nube, "PROGRESO", self.progreso),
                   mock.patch.object(C.traer_nube, "CERROJOS", self.dir),
                   mock.patch.object(C.traer_nube, "RAIZ", self.raiz),
                   mock.patch.object(C.RN, "CerrojoReparto", lambda *a, **k: nullcontext()),
                   mock.patch.object(C.CM, "MEDIDORES", os.path.join(self.dir, "medidores.json")),
                   mock.patch.object(C.CM, "LIMITES", os.path.join(self.dir, "limites.json")),
                   mock.patch.object(C.CM, "SALUD", os.path.join(self.dir, "salud.json")),
                   mock.patch.object(MCR, "ESTADO_USO", os.path.join(self.dir, "uso.json")),
                   mock.patch.dict(os.environ, {"STARSEED_CLOUDROOM_MODELO": "", "STARSEED_CLOUDROOM_PROYECTO": "proj",
                                                "STARSEED_CLOUDROOM_SOLO_SUENOS": "",  # CLR1217D: el A1 «solo sueños» se prueba aparte
                                                "STARSEED_CLOUDROOM_CREDITOS_DIA": "",
                                                # la adopción por título se prueba explícita (por defecto está apagada)
                                                "STARSEED_CLOUDROOM_REUSO_TITULOS": "security sweep"}),
                   mock.patch.object(C.traer_nube, "_colas_por_id", lambda: dict(self.colas))]
        for p in parches:
            p.start()
            self.addCleanup(p.stop)

    def poner(self, *tareas):
        self.colas.update({t["id"]: ("cola-suenos-x.json", t) for t in tareas})

    def cli(self, hilos=None, maquinas=MAQUINAS, nube=NUBE, usage=USAGE, spawn=None):
        """room-cli simulado."""
        def correr(orden, **kw):
            self.ordenes.append(orden)
            sub = orden[1:3]
            if sub == ["cloud", "status"]:
                return Hecho(out=json.dumps(nube))
            if sub == ["machine", "list"]:
                return Hecho(out=json.dumps(maquinas))
            if sub == ["thread", "list"]:
                return Hecho(out=json.dumps({"threads": hilos or []}))
            if sub == ["usage", "--json"]:
                return Hecho(out=json.dumps(usage)) if usage is not None else Hecho(rc=1, err="sin usage")
            if sub == ["thread", "output"]:
                return Hecho(out=json.dumps({"output": self.salidas.get(orden[3], "")}))
            if sub == ["thread", "spawn"]:
                if spawn:
                    return spawn(orden)
                titulo = orden[orden.index("--title") + 1]
                return Hecho(out=json.dumps({"thread": {"id": "h-%s-%s" % (titulo.split()[0], orden[orden.index("--machine") + 1])}}))
            return Hecho(out=json.dumps({"ok": True}))
        return correr

    def de(self, *clave):
        return [o for o in self.ordenes if o[1:1 + len(clave)] == list(clave)]

    def spawns(self):
        return self.de("thread", "spawn")

    @staticmethod
    def campo(o, flag):
        return o[o.index(flag) + 1] if flag in o else None

    def prog(self):
        try:
            return json.load(open(self.progreso))
        except OSError:
            return {}

    def nuestros(self, *hilos):
        """Hilos de nube que abrió el lanzador de código en un ciclo anterior (ya cerrados)."""
        with open(C.REGISTRO, "w", encoding="utf-8") as f:
            json.dump([{"tarea": "VIEJA-%s" % h, "hilo": h, "t": AHORA - 45 * 86400, "final": "traida",
                        "harness": "codex", "modelo": "gpt-6-luna"} for h in hilos], f)

    def lanzar_suenos(self, run, **kw):
        kw.setdefault("uso", {"repo_nube_ok": "2027-01-15"})
        return S.lanzar_suenos(medio={"estado": "usable"}, ahora=AHORA, cli="room-cli", run=run, raiz=self.raiz, **kw)


# ── A · los sueños ───────────────────────────────────────────────────────────────────────────────
class Suenos(Base):
    def test_lo_privado_no_se_cede(self):
        self.assertTrue(S.es_cedible(sueno("A")))
        self.assertFalse(S.es_cedible(sueno("P", privado=True)))
        self.assertFalse(S.es_cedible(sueno("P2", lente="seguridad-privacidad")))
        self.assertFalse(S.es_cedible(sueno("P3", prompt="🔒 PRIVADO · no sale de la Mac")))
        self.assertFalse(S.es_cedible(codigo("C")))  # el código no es un sueño

    def test_pendientes_excluye_hechos_prestados_y_en_curso(self):
        self.poner(sueno("A"), sueno("B"), sueno("C"), sueno("D"), sueno("P", privado=True),
                   sueno("L", lente="arquitectura-deuda"))
        informe = os.path.join(self.raiz, "starseed_memory_root", "dream", "profundo", "2026-12-14")
        os.makedirs(informe)
        json.dump({"id": "L", "hallazgos": []}, open(os.path.join(informe, "nucleo--arquitectura-deuda.json"), "w"))
        json.dump({"B": {"estado": "reasignada", "medio": "cloudroom"}, "C": {"estado": "en_curso"}}, open(self.progreso, "w"))
        self.assertEqual(S.pendientes(self.colas, self.prog(), [], self.raiz), ["A", "D"])
        # y un sueño con dos hilos ya usados no vuelve a salir
        reg = [{"tarea": "A", "hilo": "x1", "final": "sin_formato"}, {"tarea": "A", "hilo": "x2", "final": "sin_formato"}]
        self.assertEqual(S.pendientes(self.colas, self.prog(), reg, self.raiz), ["D"])

    def test_los_suenos_van_primero_a_las_maquinas_propias_sin_gastar_creditos(self):
        self.poner(sueno("A"), sueno("B"), sueno("C"))
        r = self.lanzar_suenos(self.cli([]))
        self.assertEqual(sorted(r["lanzadas"]), ["A", "B"])  # 1 por máquina propia; la Mac no cuenta
        spawns = self.spawns()
        self.assertEqual(sorted(self.campo(o, "--machine") for o in spawns), ["starseed-a1", "starseed-maggabox"])
        for o in spawns:  # el proveedor de la máquina, un modelo gratis de opencode (CLR1217A), en solo lectura
            self.assertEqual(self.campo(o, "--provider"), "acp-opencode")
            self.assertIn(self.campo(o, "--model"), C.MODELOS_MAQUINA_DEFECTO)
            self.assertEqual(self.campo(o, "--new-environment"), "worktree")
            self.assertIn("SOLO LECTURA", o[-1])
        self.assertEqual(self.prog()["A"]["estado"], "reasignada")
        self.assertEqual(self.prog()["A"]["medio"], "cloudroom-suenos")
        self.assertEqual(sorted(x["tarea"] for x in S.abiertos()), ["A", "B"])
        self.assertTrue(all(x["gasto"] == 0 for x in S.leer_registro()))
        self.assertNotIn("C", self.prog())  # lo que no cupo sigue pendiente, intacto

    def test_sin_maquinas_reutiliza_hilos_de_nube_ociosos_y_en_error_sin_abrir_hilos_nuevos(self):
        self.poner(sueno("A"), sueno("B"), sueno("C"))
        self.nuestros("i1", "e1")
        hilos = [{"id": "e1", "status": "error"}, {"id": "i1", "status": "idle"}, {"id": "w1", "status": "running"}]
        r = self.lanzar_suenos(self.cli(hilos, maquinas=[]))
        self.assertEqual(r["lanzadas"], ["A", "B"])  # MAX_NUBE = 2
        self.assertEqual(self.spawns(), [])  # ni un hilo nuevo: el cupo mensual da 429
        self.assertEqual([o[3] for o in self.de("thread", "update")], ["i1", "e1"])  # primero el ocioso, el de error al final
        tells = self.de("thread", "tell")
        self.assertEqual([o[3] for o in tells], ["i1", "e1"])
        self.assertIn("TAREA NUEVA", tells[0][4])
        self.assertIn("SOLO LECTURA", tells[0][4])
        self.assertEqual(self.prog()["A"]["medio"], "cloudroom-suenos")
        self.assertEqual(S.estado(self.raiz)["en_curso"][0]["hilo"], "i1")

    def test_el_tope_de_creditos_del_dia_frena_la_nube_pero_no_las_maquinas(self):
        self.poner(sueno("A"), sueno("B"))
        self.nuestros("i1")
        agotado = {"credits": 995, "credits_limit": 1000, "resets_at": "2027-01-25T00:00:00Z"}
        r = self.lanzar_suenos(self.cli([{"id": "i1", "status": "idle"}], usage=agotado, maquinas=[]))
        self.assertEqual(r["lanzadas"], [])
        self.assertIn("tope de créditos", r["motivo"])
        self.assertEqual(self.de("thread", "tell"), [])
        r2 = self.lanzar_suenos(self.cli([{"id": "i1", "status": "idle"}], usage=agotado))
        self.assertEqual(len(r2["lanzadas"]), 2)  # las máquinas propias no gastan créditos
        self.assertEqual(self.de("thread", "tell"), [])

    def test_en_seco_no_escribe_ni_lanza_nada(self):
        self.poner(sueno("A"))
        r = self.lanzar_suenos(self.cli([]), seco=True)
        self.assertEqual(r["lanzadas"], ["A"])
        self.assertTrue(r["motivo"].startswith("en seco"))
        self.assertEqual(self.spawns(), [])
        self.assertEqual(self.prog(), {})
        self.assertEqual(S.leer_registro(), [])

    def test_un_hilo_con_un_sueno_sin_recoger_no_se_reutiliza_para_codigo(self):
        S._registrar(lambda reg: reg.append({"tarea": "A", "hilo": "n1", "t": AHORA, "medio": "nube"}))
        self.nuestros("n1", "n2")
        hilos = [{"id": "n1", "status": "idle"}, {"id": "n2", "status": "idle"}]
        self.assertEqual(C.hilos_idle(hilos, C.leer_registro()), ["n2"])
        self.assertEqual(C.hilos_reutilizables(hilos, C.leer_registro()), ["n2"])

    # seguir ---------------------------------------------------------------------------------------
    def abrir(self, tarea, hilo="h1", **fila):
        self.poner(tarea)
        S._registrar(lambda reg: reg.append(dict({"tarea": tarea["id"], "hilo": hilo, "t": AHORA - 600, "medio": "maquina",
                                                  "maquina": "starseed-a1", "harness": "acp-opencode", "modelo": ""}, **fila)))
        json.dump({tarea["id"]: {"estado": "reasignada", "medio": "cloudroom-suenos"}}, open(self.progreso, "w"))

    def test_seguir_valida_escribe_el_informe_y_pasa_a_informe(self):
        self.abrir(sueno("A"))
        self.salidas["h1"] = "Aquí está:\n```json\n%s\n```" % INFORME_JSON
        r = S.seguir_suenos(ahora=AHORA, run=self.cli([{"id": "h1", "status": "idle"}]), cli="room-cli", raiz=self.raiz)
        self.assertTrue(r["acciones"]["A"].startswith("informe"))
        base = os.path.join(self.raiz, "starseed_memory_root", "dream", "profundo", "2026-12-14", "nucleo--rendimiento-consumo")
        inf = json.load(open(base + ".json"))
        self.assertEqual((inf["id"], inf["medio"], len(inf["hallazgos"])), ("A", "cloudroom-suenos", 1))
        self.assertTrue(inf["hallazgos"][0]["cita_valida"])  # la cita archivo:línea se comprueba contra el repo
        self.assertIn("Unificar los sondeos", open(base + ".md").read())
        p = self.prog()["A"]
        self.assertEqual((p["estado"], p["hallazgos"], p["tipo"]), ("informe", 1, "analisis"))
        self.assertTrue(p["informe"].endswith("nucleo--rendimiento-consumo.md"))
        self.assertEqual(S.abiertos(), [])
        self.assertEqual(S.leer_registro()[0]["final"], "informe")

    def test_seguir_libre_escribe_la_salida_de_la_tarea(self):
        t = sueno("LIB", modo="libre", salida="starseed_memory_root/imaginacion/agentes/lib.json", prompt="imagina cosas")
        self.abrir(t)
        self.salidas["h1"] = json.dumps({"propuestas": [{"titulo": "Una idea", "cuerpo": "Con su cuerpo."}]})
        r = S.seguir_suenos(ahora=AHORA, run=self.cli([{"id": "h1", "status": "completed"}]), cli="room-cli", raiz=self.raiz)
        self.assertTrue(r["acciones"]["LIB"].startswith("informe"))
        doc = json.load(open(os.path.join(self.raiz, "starseed_memory_root", "imaginacion", "agentes", "lib.json")))
        self.assertEqual((doc["tarea"], doc["propuestas"][0]["titulo"]), ("LIB", "Una idea"))
        self.assertEqual(self.prog()["LIB"]["estado"], "informe")

    def test_una_respuesta_mala_pide_el_json_una_vez_y_luego_vuelve_a_pendiente(self):
        self.abrir(sueno("A"))
        self.salidas["h1"] = "Creo que el área está bien, no hay mucho que decir."
        run = self.cli([{"id": "h1", "status": "idle"}])
        r = S.seguir_suenos(ahora=AHORA, run=run, cli="room-cli", raiz=self.raiz)
        self.assertIn("solo el JSON", r["acciones"]["A"])
        self.assertEqual(len(self.de("thread", "tell")), 1)
        self.assertEqual(len(S.abiertos()), 1)  # sigue abierto: esperando la corrección
        self.assertEqual(self.prog()["A"]["estado"], "reasignada")
        r2 = S.seguir_suenos(ahora=AHORA + 60, run=run, cli="room-cli", raiz=self.raiz)
        self.assertIn("vuelve a pendiente", r2["acciones"]["A"])
        self.assertEqual(len(self.de("thread", "tell")), 1)  # no insiste más
        self.assertEqual((self.prog()["A"]["estado"], self.prog()["A"]["medio"]), ("pendiente", ""))
        self.assertEqual(S.abiertos(), [])

    def test_hilo_en_error_perdido_o_eterno_devuelven_la_tarea(self):
        self.abrir(sueno("A"), hilo="e1")
        self.abrir(sueno("B"), hilo="p1")
        self.abrir(sueno("C"), hilo="w1", t=AHORA - 5 * 3600)
        self.abrir(sueno("D"), hilo="w2", t=AHORA - 60)
        json.dump({k: {"estado": "reasignada", "medio": "cloudroom-suenos"} for k in "ABCD"}, open(self.progreso, "w"))
        hilos = [{"id": "e1", "status": "error"}, {"id": "w1", "status": "running"}, {"id": "w2", "status": "running"}]
        r = S.seguir_suenos(ahora=AHORA, run=self.cli(hilos), cli="room-cli", raiz=self.raiz)
        self.assertEqual({k: self.prog()[k]["estado"] for k in "ABCD"},
                         {"A": "pendiente", "B": "pendiente", "C": "pendiente", "D": "reasignada"})
        self.assertEqual(r["acciones"]["D"], "sigue trabajando")

    def test_no_pisa_la_salida_de_otra_tarea(self):
        t = sueno("LIB", modo="libre", salida="starseed_memory_root/imaginacion/agentes/lib.json")
        destino = os.path.join(self.raiz, "starseed_memory_root", "imaginacion", "agentes")
        os.makedirs(destino)
        json.dump({"tarea": "OTRA", "propuestas": [{"titulo": "x", "cuerpo": "y"}]}, open(os.path.join(destino, "lib.json"), "w"))
        self.abrir(t)
        self.salidas["h1"] = json.dumps({"propuestas": [{"titulo": "Mía", "cuerpo": "z"}]})
        S.seguir_suenos(ahora=AHORA, run=self.cli([{"id": "h1", "status": "idle"}]), cli="room-cli", raiz=self.raiz)
        self.assertEqual(json.load(open(os.path.join(destino, "lib.json")))["tarea"], "OTRA")
        self.assertNotEqual(self.prog()["LIB"]["estado"], "informe")


# ── B · el código cedido ─────────────────────────────────────────────────────────────────────────
class CodigoEnCloudroom(Base):
    def lanzar(self, ids, uso=None, **kw):
        self.poner(*[codigo(i) for i in ids])
        return C.lanzar(ids, medio={"estado": "usable"}, ahora=AHORA, cli="room-cli",
                        uso={} if uso is None else uso, **kw)

    def test_una_maquina_propia_no_recibe_el_proveedor_de_la_nube(self):
        o = C.orden_spawn("room-cli", codigo("X"), "brief", "acp-opencode", "", "p-1", maquina="starseed-a1")
        self.assertEqual((self.campo(o, "--provider"), "--model" in o), ("acp-opencode", False))
        with self.assertRaises(ValueError):  # en la nube sigue exigiendo modelo
            C.orden_spawn("room-cli", codigo("X"), "brief", "pi", "", "p-1")

    def test_el_codigo_en_maquinas_usa_su_proveedor_y_no_el_de_la_rueda(self):
        r = self.lanzar(["A", "B"], uso={"tope_mensual_hasta": "2027-01-24"}, run=self.cli([]))
        self.assertEqual(r["lanzadas"], ["A", "B"])
        for o in self.spawns():  # (CLR1217A) un modelo gratis de opencode de la rueda, nunca uno de la nube
            self.assertEqual(self.campo(o, "--provider"), "acp-opencode")
            self.assertIn(self.campo(o, "--model"), C.MODELOS_MAQUINA_DEFECTO)
        self.assertIn(r["modelos"]["A"].split("/", 1)[1], C.MODELOS_MAQUINA_DEFECTO)

    def test_la_pausa_de_la_nube_no_para_las_maquinas_propias(self):
        reg = [{"tarea": "X1", "hilo": "p1", "t": AHORA - 7200, "final": "medio", "t_final": AHORA - 3600},
               {"tarea": "X2", "hilo": "p2", "t": AHORA - 7200, "final": "medio", "t_final": AHORA - 60}]
        json.dump(reg, open(C.REGISTRO, "w"))
        r = self.lanzar(["A"], run=self.cli([]))
        self.assertEqual(r["lanzadas"], ["A"])
        self.assertIn("pausa", r["pausa_nube"])
        self.assertTrue(all(self.campo(o, "--machine") != "cloud" for o in self.spawns()))
        # sin máquinas propias la pausa sigue parándolo todo
        r2 = self.lanzar(["B"], run=self.cli([], maquinas=[]))
        self.assertEqual(r2["lanzadas"], [])
        self.assertTrue(r2["motivo"].startswith("pausa:"))

    def test_sin_modelos_de_nube_no_aborta_y_usa_las_maquinas(self):
        r = self.lanzar(["A"], run=self.cli([], nube={"authenticated": True, "harnesses": []}))
        self.assertEqual(r["lanzadas"], ["A"])
        self.assertTrue(r["sin_modelos_nube"])
        self.assertEqual([self.campo(o, "--machine") for o in self.spawns()], ["starseed-maggabox"])
        r2 = self.lanzar(["B"], run=self.cli([], maquinas=[], nube={"authenticated": True, "harnesses": []}))
        self.assertIn("sin modelos en la nube", r2["motivo"])

    def test_se_reutilizan_los_hilos_en_error_y_los_security_sweep_detras_de_los_ociosos(self):
        self.nuestros("i1", "e1")
        hilos = [{"id": "ss1", "status": "error", "title": "Security sweep · 2026-12-01"},
                 {"id": "e1", "status": "error"}, {"id": "i1", "status": "idle"},
                 {"id": "aj", "status": "error", "title": "Mi conversación"},
                 {"id": "ss2", "status": "error", "title": "Security sweep", "environmentHostId": "host_mac"}]
        self.assertEqual(C.hilos_reutilizables({"threads": hilos}, C.leer_registro()), ["i1", "e1", "ss1"])
        self.assertEqual(C.hilos_reutilizables({"threads": hilos}, C.leer_registro(), titulos=()), ["i1", "e1"])
        r = self.lanzar(["A", "B", "C"], uso={"tope_mensual_hasta": "2027-01-24"}, run=self.cli(hilos, maquinas=[]))
        self.assertEqual(r["lanzadas"], ["A", "B", "C"])
        self.assertEqual([o[3] for o in self.de("thread", "tell")], ["i1", "e1", "ss1"])
        self.assertEqual(self.spawns(), [])

    def test_el_tope_de_creditos_del_dia_limita_los_hilos_de_nube_del_codigo(self):
        agotado = {"credits": 995, "credits_limit": 1000, "resets_at": "2027-01-25T00:00:00Z"}
        r = self.lanzar(["A"], run=self.cli([], maquinas=[], usage=agotado))
        self.assertEqual(r["lanzadas"], [])
        self.assertIn("tope de créditos", r["motivo"])
        self.assertEqual(self.spawns(), [])
        r2 = self.lanzar(["A"], run=self.cli([], maquinas=[]))  # con 849 libres sí cabe
        self.assertEqual(r2["lanzadas"], ["A"])
        self.assertIn("créditos 151/1000", r2["creditos"])


# ── C · créditos ─────────────────────────────────────────────────────────────────────────────────
def creditos(usado=151, limite=1000, reinicia="2027-01-25T00:00:00Z"):
    return {"ok": True, "usado": usado, "limite": limite, "restante": limite - usado, "reinicia": reinicia}


class TopeDiario(Base):
    def test_reparte_lo_que_queda_entre_los_dias_que_faltan(self):
        p = CD.plan(creditos(), {}, AHORA, env={})
        self.assertTrue(p["ok"])
        self.assertEqual((p["dias"], p["reparto"], p["tope_dia"], p["origen_tope"]), (10, 85, 90, "defecto"))
        self.assertEqual(p["libres_hoy"], 85)  # min(tope 90, reparto 85): 849 créditos en ~10 días, no de golpe
        self.assertEqual(p["tareas_hoy"], 85 // CD.COSTE_TAREA_DEFECTO)

    def test_el_tope_es_configurable_por_entorno_y_por_el_archivo_de_uso(self):
        self.assertEqual(CD.plan(creditos(), {"tope_creditos_dia": 40}, AHORA, env={})["libres_hoy"], 40)
        self.assertEqual(CD.plan(creditos(), {"tope_creditos_dia": 40}, AHORA, env={})["origen_tope"], "uso")
        p = CD.plan(creditos(), {"tope_creditos_dia": 40}, AHORA, env={CD.ENV_TOPE: "25"})
        self.assertEqual((p["libres_hoy"], p["origen_tope"]), (25, "entorno"))
        self.assertEqual(CD.plan(creditos(), {}, AHORA, env={CD.ENV_TOPE: "0"})["tareas_hoy"], 0)  # 0 = no gastar
        self.assertEqual(CD.plan(creditos(), {"tope_creditos_dia": 500}, AHORA, env={})["libres_hoy"], 85)  # nunca más que el reparto

    def test_lo_gastado_hoy_se_descuenta_medido_o_lanzado(self):
        uso = CD.marcar_dia({}, 151, AHORA)  # línea base: 151 usados al empezar el día
        self.assertEqual(uso["creditos_dia"]["usados_al_empezar"], 151)
        self.assertEqual(CD.marcar_dia(uso, 999, AHORA + 60)["creditos_dia"]["usados_al_empezar"], 151)  # no se mueve
        p = CD.plan(creditos(usado=191), uso, AHORA + 3600, env={})  # el contador subió 40
        self.assertEqual((p["gastados_hoy"], p["libres_hoy"]), (40, 45))
        lanzado = CD.anotar_lanzados(uso, 4, AHORA + 3600)  # 4 tareas × 12 = 48 aún sin reflejar en el contador
        self.assertEqual(CD.plan(creditos(), lanzado, AHORA + 3600, env={})["gastados_hoy"], 48)
        # al día siguiente la cuenta vuelve a empezar
        self.assertEqual(CD.plan(creditos(usado=191), uso, AHORA + 86400, env={})["gastados_hoy"], 0)

    def test_sin_lectura_de_creditos_no_frena(self):
        p = CD.plan(None, {}, AHORA, env={})
        self.assertFalse(p["ok"])
        self.assertIsNone(p["libres_hoy"])

    def test_leer_plan_lee_usage_json(self):
        p, c = CD.leer_plan(run=self.cli([]), cli="room-cli", uso={}, ahora=AHORA)
        self.assertEqual((c["usado"], c["limite"], p["libres_hoy"]), (151, 1000, 85))
        p2, c2 = CD.leer_plan(run=self.cli([], usage=None), cli="room-cli", uso={}, ahora=AHORA)
        self.assertFalse(p2["ok"])


class Medidor(Base):
    AHORA_DT = datetime.fromtimestamp(AHORA, timezone.utc)

    def test_el_medidor_lee_los_creditos_reales_y_no_los_estima_por_hilos(self):
        m = MED.interpretar({"authenticated": True, "account": {"id": "x"}}, {"count": 3}, [], self.AHORA_DT, usage=USAGE)
        self.assertEqual(m["fuente"], "API Cloudroom")
        c = next(v for v in m["ventanas"] if v["id"] == "creditos_cloud")
        self.assertEqual((c["usado"], c["total"]), (151, 1000))
        self.assertEqual(m["extras"]["creditos"]["restante"], 849)
        # el JSON viejo (used/total) sigue valiendo
        v = MED.interpretar({"authenticated": True}, {}, [], self.AHORA_DT, usage={"used": 10, "total": 100})
        self.assertEqual(v["fuente"], "API Cloudroom")
        # un usage sin créditos no se hace pasar por lectura
        n = MED.interpretar({"authenticated": True}, {}, [], self.AHORA_DT, usage={"plan": "free"})
        self.assertIn("usage no contestó", n["fuente"])

    def test_el_medidor_dice_que_corre_ahora_y_el_ritmo(self):
        S._registrar(lambda reg: reg.append({"tarea": "A", "hilo": "h1", "t": AHORA, "medio": "maquina", "maquina": "starseed-a1"}))
        json.dump([{"tarea": "C1", "hilo": "c1", "t": AHORA, "medio": C.MEDIO_LOCAL, "maquina": "starseed-maggabox"},
                   {"tarea": "C2", "hilo": "c2", "t": AHORA, "final": "traida"}], open(C.REGISTRO, "w"))
        en_curso, ritmo = MED._en_curso_y_ritmo(USAGE, {}, [], self.AHORA_DT)
        self.assertEqual(sorted((x["tipo"], x["tarea"], x["donde"]) for x in en_curso),
                         [("codigo", "C1", "starseed-maggabox"), ("sueno", "A", "starseed-a1")])
        self.assertTrue(ritmo["ok"])
        self.assertEqual(ritmo["libres_hoy"], 85)
        m = MED.interpretar({"authenticated": True}, {}, [], self.AHORA_DT, usage=USAGE, en_curso=en_curso, ritmo_creditos=ritmo)
        self.assertEqual(len(m["extras"]["en_curso"]), 2)
        self.assertEqual(m["extras"]["ritmo_creditos"]["tope_dia"], 90)


class SondaVeLoQueHay(Base):
    def test_la_sonda_anota_reutilizables_maquinas_y_creditos(self):
        """`thread count` no trae lista y `machine list` solo se pedía tras un 429: el uso quedaba sin datos."""
        self.nuestros("i1")
        hilos = [{"id": "i1", "status": "idle"}, {"id": "e9", "status": "error", "title": "Security sweep"}]
        base = self.cli(hilos)

        def run(orden, **kw):
            if orden[1:] == ["status", "--json"]:
                return Hecho(out=json.dumps({"ok": True}))
            if orden[1:] == ["thread", "count", "--json"]:
                return Hecho(out=json.dumps({"count": 2}))
            return base(orden, **kw)

        with mock.patch.object(MCR, "cli_path", return_value="room-cli"), \
             mock.patch.object(MCR.subprocess, "run", run):
            m = MCR.sondear(run=run, hay_trabajo=True, leer_extra=True, abierta=lambda: True)
        self.assertEqual(m["estado"], "usable")
        uso = MCR.leer_uso()
        self.assertEqual((uso["reutilizables"], uso["maquinas_propias"]), (2, 2))
        self.assertEqual((uso["creditos"]["usado"], uso["creditos"]["restante"]), (151, 849))
        self.assertEqual(uso["creditos_dia"]["usados_al_empezar"], 151)

    def test_no_se_abre_ni_se_cierra_con_suenos_en_marcha(self):
        class Cr:
            @staticmethod
            def leer_registro():
                return []

            @staticmethod
            def abiertos(_):
                return []

        self.assertTrue(MCR.decidir_uso(True, [], AHORA, Cr, uso={}, abiertos_extra=1)["abrir"])
        self.assertFalse(MCR.decidir_uso(True, [], AHORA, Cr, uso={}, abiertos_extra=0)["abrir"])
        ruta = os.path.join(self.dir, "uso2.json")
        MCR.guardar_uso({"abierta_por_direccion": AHORA - 7200, "ultima_actividad": AHORA - 7200}, ruta)
        cerradas = []
        hecho = MCR.tras_la_pasada({}, Cr, AHORA, cerrar=lambda: cerradas.append(1) or True, ruta=ruta, apagar=lambda: "",
                                   abiertos_extra=1)
        self.assertEqual((hecho, cerradas), ("abierta", []))  # con un sueño en marcha no se cierra
        hecho = MCR.tras_la_pasada({}, Cr, AHORA + MCR.OCIO_S + 10, cerrar=lambda: cerradas.append(1) or True, ruta=ruta,
                                   apagar=lambda: "")
        self.assertEqual((hecho, cerradas), ("cerrada", [1]))  # sin nada en marcha y ocioso, sí (la abrió la dirección)


if __name__ == "__main__":
    unittest.main()


class LineaDeLaPasada(unittest.TestCase):
    def test_texto_de_suenos_dice_lanzados_destino_informes_y_creditos(self):
        import buscar_capacidad as B

        lanzado = {"lanzadas": ["A", "B"], "destino": {"A": "maquina:starseed-a1", "B": "nube:h9"},
                   "creditos": "créditos 151/1000 · hoy 0 de 85"}
        t = B.texto_suenos(lanzado, {"acciones": {"X": "informe · x.md", "Y": "sigue trabajando"}})
        self.assertIn("lanzados 2 (A, B · maquina/nube)", t)
        self.assertIn("1 informe(s) recogido(s)", t)
        self.assertIn("créditos 151/1000", t)
        self.assertEqual(B.texto_suenos({}, None), "")
        self.assertIn("lanzaría 1", B.texto_suenos({"lanzadas": ["A"]}, None, aplicado=False))
        linea = B.texto_cloudroom({"lanzadas": [], "motivo": "no hay tareas cedibles"}, suenos=lanzado)
        self.assertIn("· sueños: lanzados 2", linea)


# ── CLR1214B (segunda vuelta, medido en vivo 14-12 19:47) ────────────────────────────────────────

class TopePorMaquinaYProveedor(Base):
    """A. Un hilo a la vez por máquina propia contando código + sueños (opencode ~2,4 GB; la Maggabox tiene 3,9 GB).
    B. El reuso de un hilo de la nube elige el modelo del catálogo de SU proveedor."""

    TOPE = {"tope_mensual_hasta": "2027-01-24"}

    def lanzar(self, ids, uso=None, **kw):
        self.poner(*[codigo(i) for i in ids])
        return C.lanzar(ids, medio={"estado": "usable"}, ahora=AHORA, cli="room-cli",
                        uso={} if uso is None else uso, **kw)

    def sueno_abierto(self, hilo, maquina):
        with open(C.REGISTRO_SUENOS, "w", encoding="utf-8") as f:
            json.dump([{"tarea": "SA1", "hilo": hilo, "t": AHORA - 60, "medio": "maquina", "maquina": maquina}], f)

    def test_un_sueno_corriendo_en_la_maggabox_la_cierra_al_codigo(self):
        self.sueno_abierto("hs1", "starseed-maggabox")
        r = self.lanzar(["A", "B", "C"], uso=self.TOPE, run=self.cli([]))
        self.assertEqual([self.campo(o, "--machine") for o in self.spawns()], ["starseed-a1"])
        self.assertEqual(len(r["lanzadas"]), 1)

    def test_el_tope_cuenta_el_codigo_y_se_sube_con_el_entorno(self):
        r = self.lanzar(["A", "B", "C", "D"], uso=self.TOPE, run=self.cli([]))
        self.assertEqual(sorted(self.campo(o, "--machine") for o in self.spawns()),
                         ["starseed-a1", "starseed-maggabox"])
        self.assertEqual(len(r["lanzadas"]), 2)
        with mock.patch.dict(os.environ, {"STARSEED_CLOUDROOM_POR_MAQUINA": "2"}):
            self.assertEqual(C.por_maquina(), 2)
            self.assertEqual(C.hueco_maquina("starseed-a1", C.leer_registro()), 1)

    def test_con_la_maquina_pedida_expresamente_tambien_manda_el_tope(self):
        self.sueno_abierto("hs1", "starseed-a1")
        r = self.lanzar(["A"], run=self.cli([]), maquina="starseed-a1")
        self.assertEqual(r["lanzadas"], [])
        self.assertEqual(self.spawns(), [])

    def test_el_codigo_abierto_en_una_maquina_cierra_los_suenos_alli(self):
        with open(C.REGISTRO, "w", encoding="utf-8") as f:
            json.dump([{"tarea": "APP1", "hilo": "hc1", "t": AHORA - 60, "medio": C.MEDIO_LOCAL,
                        "maquina": "starseed-maggabox"}], f)
        self.poner(sueno("S1"), sueno("S2"), sueno("S3"))
        r = self.lanzar_suenos(self.cli([]))
        self.assertEqual([self.campo(o, "--machine") for o in self.spawns()], ["starseed-a1"])
        self.assertEqual(len(r["lanzadas"]), 1)

    def test_por_defecto_no_se_adopta_ningun_hilo_ajeno(self):
        # (DIR1214 noche) los «Security sweep» son hilos de la Mac, no de la nube: adoptarlos pondría opencode en la Mac
        self.assertEqual(C.titulos_reutilizables({}), ())
        self.assertEqual(C.titulos_reutilizables({"STARSEED_CLOUDROOM_REUSO_TITULOS": "a | B"}), ("a", "b"))

    def test_catalogo_por_proveedor(self):
        intentos = [("pi", "nvidia/mistral", "x")]
        for prov in ("opencode", "acp-opencode", "claude-code", "codex"):  # el id real es «acp-opencode»
            self.assertEqual([c[:2] for c in C.candidatos_reuso({"provider": prov}, intentos)],
                             [("acp-opencode", "opencode/big-pickle")])
        self.assertEqual(C.candidatos_reuso({"provider": "pi"}, intentos), intentos)
        with mock.patch.dict(os.environ, {"STARSEED_CLOUDROOM_MODELOS_OPENCODE": "opencode/a|opencode/b"}):
            self.assertEqual([c[1] for c in C.candidatos_reuso({"provider": "opencode"}, [])],
                             ["opencode/a", "opencode/b"])

    def test_reusar_un_hilo_opencode_pide_un_modelo_de_opencode(self):
        self.nuestros("o1")
        hilos = [{"id": "o1", "status": "idle", "provider": "opencode", "model": "opencode/big-pickle"}]
        r = self.lanzar(["A"], uso=self.TOPE, run=self.cli(hilos, maquinas=[]))
        self.assertEqual(r["lanzadas"], ["A"])
        act = self.de("thread", "update")
        self.assertEqual(len(act), 1)
        self.assertEqual((self.campo(act[0], "--provider"), self.campo(act[0], "--model")),
                         ("acp-opencode", "opencode/big-pickle"))
        self.assertNotIn("nvidia", " ".join(act[0]))

    def test_un_hilo_de_pago_se_pasa_a_opencode_y_si_no_se_puede_no_se_reutiliza(self):
        hilos = [{"id": "ss1", "status": "error", "title": "Security sweep", "provider": "claude-code"},
                 {"id": "ss2", "status": "error", "title": "Security sweep", "provider": "claude-code"}]
        base = self.cli(hilos, maquinas=[])

        def run(orden, **kw):
            if orden[1:3] == ["thread", "update"]:
                self.ordenes.append(orden)
                return Hecho(rc=1, err="Error: HTTP 403: provider cannot be changed on this thread")
            return base(orden, **kw)
        r = self.lanzar(["A"], uso=self.TOPE, run=run)
        self.assertEqual(r["lanzadas"], [])
        self.assertEqual(self.de("thread", "tell"), [])
        for o in self.de("thread", "update"):  # nunca un modelo que gaste la cuenta de Claude o ChatGPT
            self.assertEqual(self.campo(o, "--provider"), "acp-opencode")
        self.assertEqual(len(self.de("thread", "update")), 1)  # el rechazo (proveedor→opencode) no se repite con el 2.º hilo
        self.assertTrue(any("no pude cambiar el modelo de ss1" in e for e in r["errores"]))

    def test_si_falla_el_modelo_se_prueba_el_siguiente_del_mismo_proveedor_sin_repetir(self):
        hilos = [{"id": "o1", "status": "idle", "provider": "opencode"}, {"id": "o2", "status": "idle", "provider": "opencode"}]
        self.nuestros("o1", "o2")
        base = self.cli(hilos, maquinas=[])

        def run(orden, **kw):
            if orden[1:3] == ["thread", "update"] and self.campo(orden, "--model") == "opencode/uno":
                self.ordenes.append(orden)
                return Hecho(rc=1, err='Error: HTTP 400: Model "opencode/uno" is not available in this thread\'s opencode model catalog. Choose a model')
            return base(orden, **kw)
        with mock.patch.dict(os.environ, {"STARSEED_CLOUDROOM_MODELOS_OPENCODE": "opencode/uno|opencode/dos"}):
            r = self.lanzar(["A", "B"], uso=self.TOPE, run=run)
        self.assertEqual(r["lanzadas"], ["A", "B"])
        modelos = [self.campo(o, "--model") for o in self.de("thread", "update")]
        self.assertEqual(modelos, ["opencode/uno", "opencode/dos", "opencode/dos"])  # «uno» no se repite con el 2.º hilo

    def test_los_suenos_tambien_eligen_el_modelo_del_proveedor_del_hilo(self):
        self.nuestros("o1")
        hilos = [{"id": "o1", "status": "idle", "provider": "opencode"}]
        self.poner(sueno("S1"))
        r = self.lanzar_suenos(self.cli(hilos, maquinas=[]))
        self.assertEqual(r["lanzadas"], ["S1"])
        act = self.de("thread", "update")
        self.assertEqual((self.campo(act[0], "--provider"), self.campo(act[0], "--model")),
                         ("acp-opencode", "opencode/big-pickle"))
