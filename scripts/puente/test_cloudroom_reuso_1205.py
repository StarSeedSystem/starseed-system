"""CLR1205C (parte 1): lo que faltaba para que Cloudroom cuente como capacidad real.

El reparto en hilos ociosos y en máquinas propias ya lo cubren `test_cloudroom_dir1212_ag4` y
`test_cloudroom_suenos_creditos_1214`. Aquí: el tope mensual sin fecha, los «pending» que no arrancan, la Mac
cargada que no enfría el medio una hora, y el panel con datos reales. Todo con `room-cli` inyectado y carpetas
temporales: nada de red ni de archivos de la persona.
"""
import json
import os
import subprocess
import sys
import tempfile
import time
import unittest
from unittest import mock

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import cloudroom_lanzar as C  # noqa: E402
import cloudroom_modelos as CM  # noqa: E402
import medio_cloudroom as MC  # noqa: E402
import test_cloudroom_dir1212_ag4 as AG4  # noqa: E402  (su `room-cli` simulado)

AHORA = AG4.AHORA
Hecho = AG4.Hecho
SIN_FECHA = "HTTP 429: You started 10 new cloud threads this month"
CON_FECHA = SIN_FECHA + " (resets 2027-01-24)"
MANANA = time.strftime("%Y-%m-%d", time.localtime(AHORA + 86400))
TOPE = {"tope_mensual_hasta": "2027-01-24"}
PI = "nvidia/minimaxai/minimax-m3.1-flash"


class Base(unittest.TestCase):
    def setUp(self):
        self.dir = tempfile.TemporaryDirectory()
        self.addCleanup(self.dir.cleanup)
        self.uso = os.path.join(self.dir.name, "uso.json")
        for p in (mock.patch.object(MC, "ESTADO_USO", self.uso),
                  mock.patch.object(C, "REGISTRO", os.path.join(self.dir.name, "hilos.json")),
                  mock.patch.object(C.traer_nube, "PROGRESO", os.path.join(self.dir.name, "progreso.json")),
                  mock.patch.object(C.traer_nube, "CERROJOS", self.dir.name)):
            p.start()
            self.addCleanup(p.stop)

    @staticmethod
    def escribir(ruta, d):
        with open(ruta, "w", encoding="utf-8") as f:
            json.dump(d, f)

    @staticmethod
    def leer(ruta):
        with open(ruta, encoding="utf-8") as f:
            return json.load(f)


class TopeMensual(Base):
    def test_no_se_reintenta_ni_con_otro_modelo(self):
        for clasificar in (CM.clasificar_error, MC.clasificar_error_cloudroom):
            r = clasificar(CON_FECHA)
            self.assertEqual((r["tipo"], r["reintentar"]), ("tope_mensual", False))
            # el 429 de un modelo sigue siendo cupo: ese sí se arregla con otro
            self.assertEqual(clasificar("429 Too Many Requests: monthly quota")["tipo"], "cupo")

    def test_se_anota_la_fecha_del_mensaje_o_manana_si_no_la_trae(self):
        self.assertEqual(MC.anotar_tope({"x": 1, "tope_mensual_estimado": True}, CON_FECHA, AHORA), {"x": 1, **TOPE})
        u = MC.anotar_tope({}, SIN_FECHA, AHORA)
        self.assertEqual(u, {"tope_mensual_hasta": MANANA, "tope_mensual_estimado": True})
        self.assertEqual(C.tope_mensual_vigente(u, AHORA), MANANA)  # hoy ya no se abre ninguno más
        self.assertEqual(C.tope_mensual_vigente(u, AHORA + 86400), "")  # mañana se prueba una vez


class RepartoConReceta(AG4.Lanzar):
    """La receta entera sobre un hilo de Pi, y el 429 sin fecha en pleno lanzamiento."""

    def test_hilo_de_pi_update_con_500_vm_run_y_tell_en_ese_orden(self):
        self.nuestros("i1")
        nube = {"authenticated": True, "harnesses": [{"id": "pi", "models": [{"model": PI}]}]}
        base = self.cli([{"id": "i1", "status": "idle", "providerId": "pi"}], nube=nube)
        fallos = [Hecho(rc=1, err="HTTP 500: internal")]

        def run(orden, **kw):
            r = base(orden, **kw)
            return fallos.pop() if orden[1:3] == ["thread", "update"] and fallos else r
        with mock.patch.object(C.CM, "pi_declarados", lambda *a: [PI]), \
                mock.patch.object(C, "pi_disponibles", lambda *a: [PI]), \
                mock.patch.object(MC.actualizar_hilo, "__defaults__",
                                  tuple((lambda s: None) if d is time.sleep else d for d in MC.actualizar_hilo.__defaults__)):
            r = self.lanzar(["A"], uso=TOPE, run=run)
        self.assertEqual(r["reutilizadas"], ["A"])
        self.assertEqual([o[1:3] for o in self.ordenes if o[1:3] in (["thread", "update"], ["vm", "run"], ["thread", "tell"])],
                         [["thread", "update"], ["thread", "update"], ["vm", "run"], ["thread", "tell"]])
        fila = self.de_hoy()[0]
        self.assertEqual((fila["tarea"], fila["hilo"], fila["harness"], fila["modelo"], fila["gasto"]), ("A", "i1", "pi", PI, 0))
        self.assertTrue(fila["rama_pedida"].endswith("/ola/A"))  # la recogida de siempre la encuentra por aquí

    def test_hilo_con_su_ultima_tarea_en_marcha_no_se_pisa(self):
        self.nuestros("i1", "i2")
        filas = C.leer_registro() + [{"tarea": "X", "hilo": "i1", "t": AHORA - 3600, "harness": "pi", "modelo": PI}]
        Base.escribir(C.REGISTRO, filas)
        r = self.lanzar(["A"], uso=TOPE, run=self.cli([{"id": "i1", "status": "idle"}, {"id": "i2", "status": "idle"}]))
        self.assertEqual(r["reutilizadas"], ["A"])
        self.assertEqual([o[3] for o in self.de("thread", "tell")], ["i2"])

    def test_429_sin_fecha_solo_se_prueba_una_vez(self):
        def spawn(o):
            if self.maquina(o) == "cloud":
                return Hecho(rc=1, err=SIN_FECHA)
            return Hecho(out=json.dumps({"thread": {"id": "h-local"}}))
        r = self.lanzar(["A", "B"], run=self.cli([], spawn=spawn))
        self.assertEqual(r["tope_mensual_detectado"], MANANA)
        self.assertEqual(len([o for o in self.spawns() if self.maquina(o) == "cloud"]), 1)


# Solo las pruebas de esta clase, no las que hereda de AG4 (ya corren en su archivo).
for _n in [n for n in dir(AG4.Lanzar) if n.startswith("test_")]:
    setattr(RepartoConReceta, _n, None)


class Pending(Base):
    def seguir(self, fila, hilo, uso):
        self.escribir(C.REGISTRO, [dict({"tarea": "P", "hilo": "h1", "t": AHORA - 1800, "rama_pedida": "nube/cr-1/ola/P",
                                         "harness": "pi", "modelo": PI, "gasto": 1}, **fila)])
        self.escribir(C.traer_nube.PROGRESO, {"P": {"estado": "reasignada", "medio": fila.get("medio") or "cloudroom"}})

        def run(orden, **kw):
            return Hecho(out=json.dumps({"threads": [dict({"id": "h1"}, **hilo)]}) if orden[1:3] == ["thread", "list"] else "")
        r = C.seguir(ahora=AHORA, run=run, traer=None, cli="room-cli", uso=uso)
        return r["acciones"]["P"], self.leer(C.traer_nube.PROGRESO)["P"], C.leer_registro()[0]

    def test_con_el_tope_agotado_vuelve_a_la_cola_sin_gastar_la_tarea(self):
        for hilo in ({"status": "pending"}, {"status": "pending", "error": SIN_FECHA}):
            accion, tarea, fila = self.seguir({}, hilo, TOPE)
            self.assertEqual((accion, tarea["estado"], tarea["medio"]), ("devolver", "pendiente", ""))
            self.assertIn("2027-01-24", tarea["nota"])
            self.assertEqual((fila["final"], fila["gasto"], fila["sin_arrancar"]), ("devuelta", 0, True))
            self.assertNotIn("P", C.no_relanzar([fila], AHORA))

    def test_lo_que_si_puede_arrancar_se_espera(self):
        pend = {"status": "pending"}
        for fila, hilo, uso in (({}, pend, {}), ({}, {"status": "running"}, TOPE), ({"reusado": True}, pend, TOPE),
                                ({"medio": C.MEDIO_LOCAL, "maquina": "starseed-a1"}, pend, TOPE),
                                ({"t": AHORA - 60}, pend, TOPE)):
            self.assertEqual(self.seguir(fila, hilo, uso)[0], "esperar", (fila, hilo, uso))


class MacCargada(Base):
    def test_las_lecturas_se_repiten_una_vez_con_mas_plazo_y_los_encargos_no(self):
        plazos = []

        def run(orden, **kw):
            plazos.append(kw["timeout"])
            raise subprocess.TimeoutExpired(orden, kw["timeout"])
        for orden in (["cloud", "status"], ["thread", "list"], ["machine", "list"], ["cloud", "env", "list"]):
            del plazos[:]
            self.assertEqual(C._json_cli(run, ["room-cli", *orden, "--json"], timeout=30), (None, "TimeoutExpired"))
            self.assertEqual(plazos, [30, 60])
        for orden in (["thread", "tell", "list", "status"], ["thread", "spawn"], ["vm", "run"]):
            del plazos[:]
            C._json_cli(run, ["room-cli", *orden], timeout=30)
            self.assertEqual(plazos, [30])

    def sondear(self, tarda, **kw):
        plazos = []

        def run(orden, **k):
            if orden[1:3] == ["cloud", "status"]:
                plazos.append(k["timeout"])
                if len(plazos) <= tarda:
                    raise subprocess.TimeoutExpired(orden, k["timeout"])
                return Hecho(out=json.dumps({"authenticated": True}))
            return Hecho(out=json.dumps({"count": 1}))
        with mock.patch.object(MC, "cli_path", return_value="room-cli"):
            return MC.sondear(run=run, **kw), plazos

    def test_la_sonda_de_rutina_tambien_reintenta(self):
        m, plazos = self.sondear(1)
        self.assertEqual(m["estado"], "usable")
        self.assertEqual(plazos, [MC.TOPE_CLI_S, MC.TOPE_CLI_REINTENTO_S])

    def test_si_persiste_dice_la_mac_y_la_pasada_enfria_5_minutos_no_una_hora(self):
        m, _ = self.sondear(9)
        motivo = C.motivo_medio(m)
        self.assertIn("la Mac tardó", motivo)
        self.assertNotIn("no disponible", motivo)
        cr = mock.Mock(leer_registro=lambda: [], abiertos=lambda _r: [])
        for texto in (motivo, "sin modelos en la nube para esta cuenta (TimeoutExpired)"):
            MC.tras_la_pasada({"lanzadas": [], "motivo": texto}, cr, AHORA, cerrar=lambda: False)
            uso = self.leer(self.uso)
            self.assertEqual(uso["enfriar_hasta"], AHORA + 300)
            self.assertEqual(uso["enfriar_motivo"], MC.MOTIVO_MAC_TARDO)

    def test_con_la_app_abierta_un_timeout_no_la_reabre(self):
        abrir = mock.Mock(return_value=True)
        with mock.patch.object(MC, "cli_path", return_value="room-cli"):
            MC.sondear(run=mock.Mock(side_effect=subprocess.TimeoutExpired("room-cli", 45)), abrir=abrir,
                       esperar=lambda s: None, hay_trabajo=True, abierta=lambda: True)
        abrir.assert_not_called()


class Panel(Base):
    CREDITOS = {"t": AHORA - 3600, "usado": 151, "limite": 1000, "reinicia": AHORA + 9 * 86400}

    def detalle(self, uso, **kw):
        with mock.patch.object(MC.time, "time", return_value=AHORA):
            return MC.interpretar({}, {"authenticated": True}, {"count": 12}, uso=uso, **kw)["detalle"]

    def test_dice_creditos_reutilizables_maquinas_tope_y_tareas_de_hoy(self):
        self.escribir(C.REGISTRO, [{"tarea": "A", "hilo": "h", "t": AHORA}, {"tarea": "B", "hilo": "h", "t": AHORA - 3 * 86400}])
        d = self.detalle({"creditos": self.CREDITOS, **TOPE}, extra=(8, 2))
        for trozo in ("151/1000 (849 libres)", "8 reutilizable(s)", "2 máquina(s) propia(s)", "tope mensual hasta 2027-01-24",
                      "1 tarea(s) hoy"):
            self.assertIn(trozo, d)

    def test_no_ensena_un_tope_ni_unos_creditos_que_ya_caducaron(self):
        d = self.detalle({"creditos": dict(self.CREDITOS, reinicia=AHORA - 60), "tope_mensual_hasta": "2027-01-01"})
        self.assertNotIn("créditos", d)
        self.assertNotIn("tope", d)

    def test_un_tope_sin_fecha_lo_dice(self):
        self.assertIn("sin fecha: se vuelve a probar el " + MANANA, self.detalle({}, errores=(SIN_FECHA,)))

    def test_en_reposo_se_recuerda_lo_ultimo_visto(self):
        d = MC.reposo(AHORA, {"ultimo_ok": AHORA - 60, "reutilizables": 8, "creditos": self.CREDITOS, **TOPE})["detalle"]
        for trozo in ("en reposo", "8 reutilizable(s)", "849 libres", "tope mensual hasta 2027-01-24"):
            self.assertIn(trozo, d)


if __name__ == "__main__":
    unittest.main()
