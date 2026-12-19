"""SUP1219J (2026-12-19): Cloudroom entrega lo que hace y recoge sus copias.

Medido ese día: de 140 hilos de código, 133 acabaron «olvidados» a los pocos minutos y ninguno entregó; 17 de 83 sueños
se cerraron como «sin_tarea» con su informe escrito en el hilo; y 49 copias de hilos terminados ocupaban 9,9 GB en el A1
(3,1 GB libres de 96). Todo simulado menos git, que es de verdad en una carpeta temporal.
"""
import json
import os
import shutil
import subprocess
import sys
import tempfile
import unittest
from unittest import mock

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import cloudroom_archivar as AR  # noqa: E402
import cloudroom_lanzar as C  # noqa: E402
import cloudroom_suenos as S  # noqa: E402
import test_cloudroom_suenos_creditos_1214 as BASE  # noqa: E402

AHORA, Hecho, sueno = BASE.AHORA, BASE.Hecho, BASE.sueno
H = 3600


def fila(tid, hilo, hace_h=5.0, **extra):
    return dict({"tarea": tid, "hilo": hilo, "t": AHORA - hace_h * H, "medio": C.MEDIO_LOCAL, "maquina": "starseed-maggabox",
                 "harness": "acp-opencode", "modelo": "opencode/big-pickle", "rama_pedida": "nube/cr-x/ola/" + tid}, **extra)


def hilo(hid, estado="idle", hace_h=4.0, **extra):
    return dict({"id": hid, "status": estado, "environmentIsWorktree": True, "environmentId": "env_" + hid, "queuedWork": "none",
                 "environmentPath": "/home/x/host-data/worktrees/%s-1/repo" % hid, "lastActivityAt": (AHORA - hace_h * H) * 1000}, **extra)


class Decidir(unittest.TestCase):
    LIBRE, OTRO = {"A": {"estado": "pendiente", "medio": ""}}, {"A": {"estado": "en_curso", "medio": "mac-local"}}

    def decidir(self, progreso, estado, hace_h=1.0, ramas=frozenset()):
        return C.decidir(fila("A", "thr_aaaaaaaa", hace_h), set(ramas), {"thr_aaaaaaaa": hilo("thr_aaaaaaaa", estado)}, progreso, AHORA)[0]

    def test_un_hilo_vivo_ocupa_su_maquina_aunque_se_pierda_la_marca_del_prestamo(self):
        self.assertEqual(self.decidir(self.LIBRE, "active"), "esperar")
        self.assertEqual(self.decidir(self.OTRO, "active"), "esperar")  # otro la lleva, pero su opencode sigue dentro
        self.assertEqual(self.decidir(self.LIBRE, "active", hace_h=13), "devolver")  # ya no: pasó la gracia

    def test_lo_que_entrega_se_aprovecha_si_la_tarea_sigue_libre(self):
        self.assertEqual(self.decidir(self.LIBRE, "idle"), "parche")
        self.assertEqual(self.decidir(self.LIBRE, "idle", ramas=["nube/cr-x/ola/A"]), "traer")
        self.assertEqual(self.decidir({"A": {"estado": "fallo_tests", "medio": None}}, "idle"), "parche")

    def test_si_ya_la_lleva_o_la_cerro_otro_se_olvida_al_acabar(self):
        self.assertEqual(self.decidir(self.OTRO, "idle"), "olvidar")
        self.assertEqual(self.decidir({"A": {"estado": "commit", "medio": ""}}, "idle"), "olvidar")
        self.assertEqual(self.decidir({"A": {"estado": "reasignada", "medio": "nube"}}, "error"), "olvidar")


class SeguirCodigo(BASE.Base):
    def preparar(self, progreso, estado):
        json.dump(progreso, open(self.progreso, "w"))
        json.dump([fila("A", "thr_aaaaaaaa", 0.5)], open(C.REGISTRO, "w"))
        self.avisos = []
        base = self.cli([hilo("thr_aaaaaaaa", estado)])
        run = lambda orden, **kw: Hecho(out="") if orden[0] == "git" else base(orden, **kw)  # noqa: E731
        return C.seguir(ahora=AHORA, run=run, traer=None, cli="room-cli", soltar=lambda p: self.avisos.append(("soltar", p)),
                        reabrir=lambda ids, motivo: self.avisos.append(("reabrir", ids)))

    def test_vuelve_a_marcar_el_prestamo_que_piso_el_orquestador_y_avisa_a_la_tanda(self):
        r = self.preparar({"A": {"estado": "pendiente", "medio": "", "intentos_auto": 2}}, "active")
        self.assertEqual((r["acciones"], r["represtadas"]), ({"A": "esperar"}, ["A"]))
        p = self.prog()["A"]
        self.assertEqual((p["estado"], p["medio"], p["maquina"], p["intentos_auto"]), ("reasignada", "cloudroom-local", "starseed-maggabox", 2))
        self.assertEqual(self.avisos, [("soltar", {"A": "cloudroom-local"})])
        self.assertEqual(len(C.abiertos(C.leer_registro())), 1)

    def test_no_se_la_quita_a_quien_ya_la_esta_haciendo(self):
        r = self.preparar({"A": {"estado": "en_curso", "medio": "mac-local"}}, "active")
        self.assertEqual((r["acciones"], self.prog()["A"]["estado"], self.avisos), ({"A": "esperar"}, "en_curso", []))

    def test_al_devolverla_la_mac_se_entera(self):
        r = self.preparar({"A": {"estado": "reasignada", "medio": "cloudroom-local"}}, "error")
        self.assertEqual((r["acciones"], C.leer_registro()[0]["final"]), ({"A": "devolver"}, "devuelta"))
        self.assertEqual((self.prog()["A"]["estado"], self.avisos), ("pendiente", [("reabrir", ["A"])]))

    def test_sin_progreso_legible_no_se_cierra_ningun_hilo(self):
        r = self.preparar({}, "idle")
        self.assertEqual(r["acciones"], {})
        self.assertIn("no pude leer el progreso", r["errores"][0])
        self.assertEqual(len(C.abiertos(C.leer_registro())), 1)


class AvisarALaTanda(unittest.TestCase):
    def test_la_orden_va_solo_a_la_cola_viva_que_la_tiene_y_dice_su_medio(self):
        olas = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, olas, True)
        json.dump({"tareas": [{"id": "A"}, {"id": "B"}]}, open(os.path.join(olas, "cola-auto-1.json"), "w"))
        json.dump({"tareas": [{"id": "Z"}]}, open(os.path.join(olas, "cola-parada.json"), "w"))
        ps = "python3 scripts/enjambre/starseed-enjambre.py %s/cola-auto-1.json\n" % olas
        with mock.patch.object(os.path, "expanduser", lambda r: r.replace("~", olas)):
            self.assertEqual(C.soltar_de_la_tanda({"A": "cloudroom-local", "Z": "cloudroom"}, olas=olas, procesos=ps), ["A"])
            control = json.load(open(os.path.join(olas, "control-cola-auto-1.json")))
            self.assertEqual({k: control["A"][k] for k in ("accion", "medio", "solo_si_libre", "quien")},
                             {"accion": "soltar", "medio": "cloudroom-local", "solo_si_libre": True, "quien": "cloudroom"})
            self.assertEqual(C.reabrir_en_la_tanda(["A"], "vuelve", olas=olas, procesos=ps), ["A"])
            self.assertEqual(json.load(open(os.path.join(olas, "control-cola-auto-1.json")))["A"]["accion"], "reabrir")
        self.assertFalse(os.path.exists(os.path.join(olas, "control-cola-parada.json")))
        self.assertEqual(C.soltar_de_la_tanda({}, olas=olas, procesos=ps), [])


class SuenosConSuDefinicion(BASE.Base):
    def abrir(self, tarea, hace_h=0.2, **extra):
        S._registrar(lambda reg: reg.append(dict({"tarea": tarea["id"], "hilo": "h1", "t": AHORA - hace_h * H, "medio": "maquina",
                                                  "maquina": "starseed-a1", "harness": "acp-opencode", "modelo": "m"}, **extra)))
        json.dump({tarea["id"]: {"estado": "reasignada", "medio": S.MEDIO}}, open(self.progreso, "w"))

    def seguir(self, estado):
        return S.seguir_suenos(ahora=AHORA, run=self.cli([{"id": "h1", "status": estado}]), cli="room-cli", raiz=self.raiz)

    def test_al_lanzar_la_fila_lleva_la_definicion(self):
        self.poner(sueno("A"))
        self.lanzar_suenos(self.cli([]))
        self.assertEqual(S.leer_registro()[0]["definicion"]["area"], "nucleo")

    def test_el_informe_se_recoge_aunque_su_cola_no_se_lea(self):
        self.abrir(sueno("A"), definicion=sueno("A"))
        self.salidas["h1"] = BASE.INFORME_JSON
        self.assertTrue(self.seguir("idle")["acciones"]["A"].startswith("informe"))
        self.assertEqual(self.prog()["A"]["estado"], "informe")
        self.assertNotIn("definicion", S.leer_registro()[0])  # cerrada: ya no hace falta

    def test_un_sueno_trabajando_no_se_cierra_por_no_ver_su_cola(self):
        self.poner(sueno("OTRA"))
        self.abrir(sueno("A"))  # fila de antes de este arreglo: sin definición
        self.assertIn("sigue trabajando", self.seguir("active")["acciones"]["A"])
        self.assertEqual(len(S.abiertos()), 1)
        self.seguir("idle")  # acabó y no hay de dónde sacar la tarea: se cierra y la tarea vuelve, no queda prestada a nadie
        self.assertEqual((S.leer_registro()[0]["final"], S.leer_registro()[0]["t_final"]), ("sin_tarea", AHORA))
        self.assertEqual(self.prog()["A"]["estado"], "pendiente")

    def test_sin_ninguna_cola_legible_no_se_cierra_nada(self):
        self.abrir(sueno("A"))
        r = self.seguir("idle")
        self.assertIn("no pude leer las colas", r["errores"][0])
        self.assertEqual((len(S.abiertos()), self.prog()["A"]["estado"]), (1, "reasignada"))


class QueSePuedeRecoger(unittest.TestCase):
    def elegir(self, filas, *hilos, **kw):
        return [h for h, _m in AR.por_archivar(filas, {h["id"]: h for h in hilos}, AHORA, **kw)]

    def test_solo_lo_propio_cerrado_y_parado(self):
        cerrada = dict(final="informe", t_final=AHORA - 4 * H)
        filas = [fila("A", "thr_aaaaaaaa", **cerrada), fila("B", "thr_bbbbbbbb"), fila("C", "thr_cccccccc", **cerrada),
                 fila("D", "thr_dddddddd", **cerrada), fila("E", "thr_eeeeeeee", medio="nube", maquina="", **cerrada),
                 fila("F", "thr_ffffffff", **cerrada), fila("G", "thr_gggggggg", **cerrada), fila("I", "thr_iiiiiiii", **cerrada),
                 fila("J", "thr_jjjjjjjj", archivar_intentos=3, **cerrada)]
        elegidos = self.elegir(filas, hilo("thr_aaaaaaaa"), hilo("thr_bbbbbbbb"),  # B sigue abierta en el registro
                               hilo("thr_cccccccc", "active"),                     # «olvidada», pero aún trabaja
                               hilo("thr_dddddddd", hace_h=0.5),                   # acabó hace media hora
                               hilo("thr_eeeeeeee"),                               # de nube: se reutiliza
                               hilo("thr_ffffffff", pinnedAt=1), hilo("thr_gggggggg", queuedWork="queued"),
                               hilo("thr_iiiiiiii", archivedAt=1), hilo("thr_jjjjjjjj"),
                               hilo("thr_zzzzzzzz"))                               # lo abrió una persona
        self.assertEqual(elegidos, ["thr_aaaaaaaa"])

    def test_un_hilo_con_otra_tarea_abierta_no_se_toca(self):
        filas = [fila("A", "thr_aaaaaaaa", final="informe", t_final=AHORA - 9 * H), fila("B", "thr_aaaaaaaa")]
        self.assertEqual(self.elegir(filas, hilo("thr_aaaaaaaa")), [])

    def test_primero_lo_mas_viejo_con_tope_y_por_maquina(self):
        filas = [fila("A", "thr_aaaaaaaa", final="x", t_final=AHORA - 5 * H),
                 fila("B", "thr_bbbbbbbb", final="x", t_final=AHORA - 9 * H),
                 fila("C", "thr_cccccccc", final="x", t_final=AHORA - 7 * H, medio="maquina", maquina="starseed-a1")]
        hilos = [hilo("thr_" + x * 8, hace_h=3 + n) for x, n in (("a", 2), ("b", 6), ("c", 4))]
        self.assertEqual(self.elegir(filas, *hilos, maximo=2), ["thr_bbbbbbbb", "thr_cccccccc"])
        self.assertEqual(self.elegir(filas, *hilos, maquina="starseed-a1"), ["thr_cccccccc"])


class GuardarConGitDeVerdad(unittest.TestCase):
    HILO = "thr_abc123xyz9"

    def setUp(self):
        self.dir = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, self.dir, True)
        self.repo, self.copia = os.path.join(self.dir, "repo"), os.path.join(self.dir, "worktrees", self.HILO + "-1", "repo")
        os.makedirs(self.repo)
        self.git(self.repo, "init", "-q", "-b", "main")
        self.escribir(self.repo, "a.txt", "uno\n")
        self.escribir(self.repo, ".gitignore", "node_modules/\n")
        self.git(self.repo, "add", "-A")
        self.git(self.repo, "commit", "-q", "-m", "base")
        self.git(self.repo, "worktree", "add", "-q", "-b", "room/x", self.copia)

    @staticmethod
    def escribir(base, nombre, texto):
        os.makedirs(os.path.dirname(os.path.join(base, nombre)), exist_ok=True)
        with open(os.path.join(base, nombre), "w", encoding="utf-8") as f:
            f.write(texto)

    def git(self, donde, *args):
        return subprocess.run(["git", "-C", donde, "-c", "user.name=p", "-c", "user.email=p@p", "-c", "commit.gpgsign=false", *args],
                              check=True, capture_output=True, text=True).stdout.strip()

    @staticmethod
    def ssh(guion):
        p = subprocess.run(["bash", "-c", guion], capture_output=True, text=True, timeout=60)
        return p.returncode, p.stdout + p.stderr

    def guardar(self, ruta=None, ssh=None):
        return AR.guardar_trabajo(self.HILO, self.copia if ruta is None else ruta, ssh or self.ssh)

    def test_limpia_o_sin_carpeta(self):
        self.escribir(self.copia, "node_modules/x/y.js", "lo ignorado no cuenta\n")
        self.assertEqual(self.guardar(), ("limpio", ""))
        self.assertEqual(self.guardar(self.copia.replace("abc123xyz9-1", "abc123xyz9-2")), ("limpio", ""))
        self.assertEqual(self.git(self.repo, "for-each-ref", "refs/heads/rescate"), "")

    def test_lo_que_no_tenia_commit_queda_en_su_rama_de_rescate(self):
        self.escribir(self.copia, "a.txt", "dos\n")
        self.escribir(self.copia, "nuevo.txt", "nuevo\n")
        trabajo, error = self.guardar()
        self.assertEqual((trabajo.split()[0], error), ("guardado", ""))
        rama = "rescate/" + self.HILO
        self.assertEqual(self.git(self.repo, "rev-parse", rama), trabajo.split()[1])
        self.git(self.repo, "worktree", "remove", "--force", self.copia)  # ya se puede quitar la copia
        self.assertEqual((self.git(self.repo, "show", rama + ":a.txt"), self.git(self.repo, "show", rama + ":nuevo.txt")), ("dos", "nuevo"))
        self.assertEqual(self.git(self.repo, "show", "room/x:a.txt"), "uno")  # su rama no se toca

    def test_un_commit_suelto_tambien_se_guarda(self):
        self.git(self.copia, "checkout", "-q", "--detach")
        self.escribir(self.copia, "b.txt", "suelto\n")
        self.git(self.copia, "add", "-A")
        self.git(self.copia, "commit", "-q", "-m", "suelto")
        self.assertTrue(self.guardar()[0].startswith("guardado "))
        self.assertEqual(self.git(self.repo, "show", "rescate/%s:b.txt" % self.HILO), "suelto")

    def test_ante_la_duda_no_se_da_por_guardado(self):
        self.assertEqual(self.guardar(os.path.join(self.dir, "otra", "carpeta"))[0], "")
        self.assertEqual(self.guardar(ssh=lambda g: (255, "Connection refused"))[0], "")
        self.assertEqual(self.guardar(ssh=lambda g: (0, ""))[0], "")  # ni una respuesta vacía
        self.assertEqual(AR.guardar_trabajo(self.HILO, self.copia, None)[0], "")


class Pasada(BASE.Base):
    def preparar(self, *hilos):
        json.dump([fila("A", "thr_aaaaaaaa", final="olvidada", t_final=AHORA - 5 * H)], open(C.REGISTRO, "w"))
        S._registrar(lambda reg: reg.append(fila("B", "thr_bbbbbbbb", medio="maquina", maquina="starseed-a1", final="informe",
                                                 t_final=AHORA - 4 * H)))
        return self.cli(list(hilos) or [hilo("thr_aaaaaaaa", hace_h=5), hilo("thr_bbbbbbbb", hace_h=4)])

    def pasada(self, run, ssh, **kw):
        return AR.pasada(ahora=AHORA, run=run, cli="room-cli", ssh=ssh, **kw)

    def test_guarda_archiva_quita_y_lo_anota_en_los_dos_registros(self):
        sha = "a" * 40
        r = self.pasada(self.preparar(), lambda m: lambda g: (0, "GUARDADO %s\n" % sha if "thr_aaaaaaaa" in g else "LIMPIO\n"))
        self.assertEqual((r["archivados"], r["guardados"], r["errores"]), (["thr_aaaaaaaa", "thr_bbbbbbbb"], {"thr_aaaaaaaa": sha}, []))
        self.assertEqual([o[1:4] for o in self.ordenes if o[1:3] != ["thread", "list"]],
                         [["thread", "archive", "thr_aaaaaaaa"], ["environment", "delete", "env_thr_aaaaaaaa"],
                          ["thread", "archive", "thr_bbbbbbbb"], ["environment", "delete", "env_thr_bbbbbbbb"]])
        self.assertEqual((C.leer_registro()[0]["archivado"], C.leer_registro()[0]["rescate"], S.leer_registro()[0]["archivado"]), (AHORA, sha, AHORA))
        self.assertEqual(AR.texto(r), "recogidas 2 copias de hilos terminados")

    def test_si_no_se_pudo_guardar_no_se_quita_nada_y_los_demas_siguen(self):
        r = self.pasada(self.preparar(), lambda m: lambda g: (255, "sin red") if m == "starseed-maggabox" else (0, "LIMPIO"))
        self.assertEqual(r["archivados"], ["thr_bbbbbbbb"])
        self.assertEqual(self.de("thread", "archive", "thr_aaaaaaaa") + self.de("environment", "delete", "env_thr_aaaaaaaa"), [])
        self.assertEqual((C.leer_registro()[0]["archivar_intentos"], "archivado" in C.leer_registro()[0]), (1, False))

    def test_en_seco_solo_dice_y_sin_nada_cerrado_ni_pregunta(self):
        r = self.pasada(self.preparar(), None, aplicar=False)
        self.assertEqual((len(r["candidatos"]), r["archivados"], self.de("thread", "archive")), (2, [], []))
        json.dump([fila("A", "thr_aaaaaaaa")], open(C.REGISTRO, "w"))
        os.remove(C.ruta_suenos())
        self.ordenes.clear()
        self.assertEqual(self.pasada(self.cli([]), None)["candidatos"], [])
        self.assertEqual(self.ordenes, [])


class DescansoDeUnaMaquina(BASE.Base):
    """SUP1219K: 37 hilos seguidos de la Maggabox acabaron en error y cada préstamo le quitaba la tarea a los demás."""

    @staticmethod
    def racha(n, ultimo_h=1.0, **extra):
        return [fila("F%d" % i, "thr_fallo%03d" % i, ultimo_h + n - i, final="devuelta", t_final=AHORA - (ultimo_h + n - 1 - i) * H, **extra)
                for i in range(n)]

    def test_seis_fallos_seguidos_la_paran_tres_horas(self):
        self.assertIn("descansa hasta las", C.descanso_maquina(self.racha(6), "starseed-maggabox", AHORA))
        self.assertEqual(C.descanso_maquina(self.racha(5), "starseed-maggabox", AHORA), "")
        self.assertEqual(C.descanso_maquina(self.racha(6, ultimo_h=3.1), "starseed-maggabox", AHORA), "")  # toca probar con uno
        self.assertEqual(C.descanso_maquina(self.racha(6), "starseed-a1", AHORA), "")
        self.assertEqual(C.descanso_maquina(self.racha(6, medio="maquina"), "starseed-maggabox", AHORA), "")  # sueños: no cuentan

    def test_una_entrega_corta_la_racha(self):
        filas = self.racha(6)
        filas[3]["final"] = "parche"
        self.assertEqual(C.descanso_maquina(filas, "starseed-maggabox", AHORA), "")

    def lanzar(self, **kw):
        json.dump(self.racha(6), open(C.REGISTRO, "w"))
        self.poner(BASE.codigo("A"))
        return C.lanzar(["A"], medio={"estado": "usable"}, ahora=AHORA, cli="room-cli", uso={"tope_mensual_hasta": "2027-01-24"}, **kw)

    def test_mientras_descansa_no_recibe_codigo_y_lo_dice(self):
        solo = [m for m in BASE.MAQUINAS if m["name"] == "starseed-maggabox"]
        r = self.lanzar(run=self.cli([], maquinas=solo))
        self.assertEqual((r["lanzadas"], self.spawns()), ([], []))
        self.assertIn("starseed-maggabox descansa hasta las", r["motivo"])
        r = self.lanzar(run=self.cli([]))  # con otra máquina propia libre, va a esa
        self.assertEqual([self.campo(o, "--machine") for o in self.spawns()], ["starseed-a1"])

    def test_pedirla_por_su_nombre_la_prueba_ya(self):
        r = self.lanzar(run=self.cli([]), maquina="starseed-maggabox")
        self.assertEqual((r["lanzadas"], [self.campo(o, "--machine") for o in self.spawns()]), (["A"], ["starseed-maggabox"]))


if __name__ == "__main__":
    unittest.main()
