# -*- coding: utf-8 -*-
"""AUD1217B-O1: sesiones_medios, hermes_capacidades y NotebookLM ya tienen director, cada 6 h y sin contar nada privado.

Sin red ni subprocesos reales: HOME y las carpetas son temporales y cada orden es un doble."""
import contextlib
import io
import json
import os
import signal
import subprocess
import sys
import tempfile
import unittest
from unittest import mock

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import actividad_notebooklm as AN  # noqa: E402
import actividad_notebooklm_web as AW  # noqa: E402
import agenda_directores as AD  # noqa: E402
import autocuracion_mando as AC  # noqa: E402
import hermes_capacidades as HC  # noqa: E402
import peticiones_notebooklm as PN  # noqa: E402
import sesiones_medios as SM  # noqa: E402

H, AHORA = 3600, 1_800_000_000.0
PRIVADO = "Cuaderno secreto de Alfa"
SECRETO = "persona@ejemplo.org"


def salida_sesiones(**estados):
    tabla = {s: {"estado": "no_pude_comprobar", "motivo": "no instalado: binario"} for s in SM.MEDIOS["mac"].sesiones}
    tabla.update({k: {"estado": v, "motivo": "login required " + SECRETO} for k, v in estados.items()})
    with contextlib.redirect_stdout(io.StringIO()) as f:
        SM._imprimir_tabla({"mac": tabla})
    return f.getvalue()


def salida_hermes(estado="ok"):
    r = {"captura": {"estado": estado, "detalle": SECRETO}, "control": {"estado": "ok"}, "lanzador": {"estado": "ok"}}
    return json.dumps(dict(r, linea=HC.linea_publicacion(r)))


class Base(unittest.TestCase):
    def setUp(self):
        carpeta = tempfile.TemporaryDirectory()
        self.addCleanup(carpeta.cleanup)
        self.dir, self.avisos, self.ordenes = carpeta.name, [], []
        for p in (mock.patch.dict(os.environ, {"HOME": self.dir}),
                  mock.patch.object(PN, "LOCK_PATH", os.path.join(self.dir, "nb", "cli.lock")),
                  mock.patch.object(subprocess, "Popen", side_effect=AssertionError("no debe lanzar nada"))):
            p.start()
            self.addCleanup(p.stop)
        self.salidas = {"sesiones_medios.py": (0, salida_sesiones(github="ok", vercel="sin_sesion"), ""),
                        "hermes_capacidades.py": (0, salida_hermes(), ""),
                        "agenda_directores.py": (0, json.dumps({"via": "CLI", "cuadernos": 4, "novedades": 0}), "")}


class Agenda(Base):
    def test_primera_vez_y_despues_cada_seis_horas(self):
        agenda = AD.DirectorSchedule(os.path.join(self.dir, "no-existe.json"))
        toca = lambda **u: agenda.schedule("medidores_sueltos", {"ahora": AHORA, "ultimo_disparo": u})["disparar"]  # noqa: E731
        self.assertEqual([toca(), toca(medidores_sueltos=AHORA - 5 * H), toca(medidores_sueltos=AHORA - 6 * H)],
                         [True, False, True])

    def test_la_autocuracion_lo_lanza_en_fondo_con_una_orden_que_existe(self):
        self.assertEqual(AC.ACCIONES_DIRECTOR_EN_FONDO["medidores_sueltos"], [("agenda_directores.py", ["--medidores"])])
        self.assertEqual(AC.PULSOS_DIRECTOR["medidores_sueltos"][0], AD.MEDIDORES_JSON)
        with mock.patch.object(AD, "pasada_medidores", return_value={"hecho": "x"}) as pasada, \
                mock.patch.object(signal, "signal"), contextlib.redirect_stdout(io.StringIO()):
            self.assertEqual(AD.main(["--medidores"]), 0)
        pasada.assert_called_once()


class Pasada(Base):
    def correr(self, guion, args):
        self.ordenes.append((guion, args))
        r = self.salidas[guion]
        if isinstance(r, Exception):
            raise r
        return r

    def pasar(self, medio="mac"):
        AD.pasada_medidores(AHORA, correr=self.correr, avisar=self.avisos.append, medio=medio)
        with open(os.path.join(self.dir, ".starseed", "medidores-sueltos.json"), encoding="utf-8") as f:
            return json.load(f)

    def test_usa_las_ordenes_reales_y_solo_avisa_si_algo_cambia(self):
        self.pasar()
        self.assertEqual(self.ordenes, [("sesiones_medios.py", ["comprobar", "mac"]),
                                        ("hermes_capacidades.py", ["comprobar", "--sin-publicar"]),
                                        ("agenda_directores.py", ["--notebooklm"])])
        self.pasar()
        self.assertEqual(len(self.avisos), 1)
        self.assertIn("sin sesión: vercel", self.avisos[0])
        self.salidas["agenda_directores.py"] = (0, json.dumps({"via": "CLI", "cuadernos": 4, "novedades": 3}), "")
        self.pasar()
        self.assertIn("3 novedades", self.avisos[1])
        self.assertNotIn("vercel", self.avisos[1])

    def test_ni_el_aviso_ni_el_parte_llevan_datos_privados(self):
        self.salidas["agenda_directores.py"] = (0, json.dumps({"via": "CLI", "cuadernos": 1, "novedades": 1, "fichas": [PRIVADO]}), "")
        todo = json.dumps(self.pasar()) + "".join(self.avisos)
        self.assertNotIn(PRIVADO, todo)
        self.assertNotIn(SECRETO, todo)

    def test_un_fallo_del_medio_se_anota_no_se_avisa_y_no_para_a_los_demas(self):
        self.pasar()
        self.salidas.update({"sesiones_medios.py": (None, "", "pasó de 8 min"), "hermes_capacidades.py": OSError(SECRETO)})
        d = self.pasar()
        self.assertEqual((len(self.ordenes), len(self.avisos)), (6, 1))
        self.assertIn("pasó de 8 min", d["resumen"])
        self.assertNotIn(SECRETO, json.dumps(d))
        self.salidas.update({"sesiones_medios.py": (0, "", ""), "hermes_capacidades.py": (0, "no es json", "")})
        self.assertIn("1 de 3", self.pasar()["resumen"])
        self.salidas.update({"sesiones_medios.py": (0, salida_sesiones(github="ok", vercel="sin_sesion"), ""),
                             "hermes_capacidades.py": (0, salida_hermes(), "")})
        self.pasar()
        self.assertEqual(len(self.avisos), 1)  # volver a medir lo mismo no es un cambio

    def test_fuera_de_la_mac_no_mide_hermes_y_dice_por_que(self):
        self.assertIn("solo se mide en la Mac", self.pasar(medio="a1")["piezas"]["hermes"]["texto"])
        self.assertNotIn("hermes_capacidades.py", [g for g, _ in self.ordenes])
        self.salidas["agenda_directores.py"] = (0, json.dumps({"via": None, "motivo": "sin CLI de NotebookLM"}), "")
        self.assertIn("notebooklm: sin CLI de NotebookLM", self.pasar()["resumen"])

    def test_si_el_aviso_falla_se_repite_en_la_siguiente(self):
        AD.pasada_medidores(AHORA, correr=self.correr, avisar=mock.Mock(side_effect=OSError("x")), medio="mac")
        self.pasar()
        self.assertEqual(len(self.avisos), 1)

    def test_una_sola_pasada_a_la_vez_y_el_cerrojo_se_suelta(self):
        dentro = []
        AD.pasada_medidores(AHORA, medio="mac", avisar=self.avisos.append, correr=lambda *a: dentro.append(
            AD.pasada_medidores(AHORA, correr=self.correr, medio="mac")["hecho"]) or (1, "", ""))
        self.assertTrue(all("ya hay una pasada" in x for x in dentro))
        self.assertEqual(self.ordenes, [])
        self.pasar()
        self.assertEqual(len(self.ordenes), 3)


class Tope(Base):
    def test_al_pasar_de_ocho_minutos_cierra_el_grupo_entero(self):
        p = mock.Mock(pid=4242, returncode=None)
        p.communicate.side_effect = subprocess.TimeoutExpired("x", 480)
        p.wait.side_effect = [subprocess.TimeoutExpired("x", 5), 0]
        with mock.patch.object(subprocess, "Popen", return_value=p) as popen, mock.patch.object(os, "killpg") as matar:
            self.assertEqual(AD._correr_medidor("x.py", []), (None, "", "pasó de 8 min"))
        self.assertTrue(popen.call_args.kwargs["start_new_session"])
        p.communicate.assert_called_once_with(timeout=480)
        self.assertEqual([c.args for c in matar.call_args_list], [(4242, signal.SIGTERM), (4242, signal.SIGKILL)])


class NotebookLM(Base):
    def leer(self, cli=None, web=None, binario="/x/notebooklm"):
        with mock.patch.object(AN, "buscar_cli", return_value=binario), \
                mock.patch.object(AW, "leer", web or mock.Mock(return_value={"ok": False, "motivo": SECRETO})), \
                mock.patch.object(AN, "ejecutar_cli", side_effect=cli or self.cli):
            return AD.leer_notebooklm(self.dir)

    def cli(self, args, binario, timeout=90):
        fila = {"id": "nb1", "title": PRIVADO}
        if "list" == args[2]:
            return {"codigo": 0, "stdout": json.dumps({"notebooks": [fila]})}
        return {"codigo": 0, "stdout": json.dumps([{"id": i, "title": PRIVADO + i} for i in self.fuentes])}

    fuentes = ("f1",)

    def fichas(self):
        carpeta = os.path.join(self.dir, "fichas")
        with open(os.path.join(carpeta, sorted(os.listdir(carpeta))[0]), encoding="utf-8") as f:
            data = json.load(f)
        return [f for n in sorted(os.listdir(carpeta)) for f in data["fichas"]]

    def test_sin_web_usa_el_cli_da_solo_numeros_y_no_pisa_las_fichas_del_dia(self):
        r = self.leer()
        self.assertEqual((r["via"], r["cuadernos"], r["novedades"]), ("CLI", 2, 4))
        self.assertNotIn(PRIVADO, json.dumps(r))
        self.fuentes = ("f1", "f2")
        self.assertEqual(self.leer()["novedades"], 4)
        self.assertEqual(self.leer()["novedades"], 0)
        self.assertEqual(len(self.fichas()), 8)
        self.assertTrue(all(f["privado"] for f in self.fichas()))

    def test_sin_herramienta_o_sin_sesion_dice_el_motivo(self):
        self.assertIn("sin CLI", self.leer(binario=None)["motivo"])
        r = self.leer(cli=lambda *a, **k: {"codigo": 1, "stderr": "not logged in " + SECRETO})
        self.assertIn("sesión", r["motivo"])
        self.assertNotIn(SECRETO, json.dumps(r))
        self.assertFalse(os.path.exists(os.path.join(self.dir, "fichas")))

    def test_la_web_va_primero_y_suelta_su_cerrojo_aunque_falle(self):
        ficha = {"cuaderno_id": "nb1", "tipo": "nota", "titulo": PRIVADO, "privado": True}
        bien = {"ok": True, "cuadernos": [1], "fichas": [ficha], "errores": [], "estado": {"ultima_pasada": "2026"}}
        self.assertEqual(self.leer(web=mock.Mock(return_value=bien), cli=AssertionError)["via"], "web")
        self.assertEqual(AN.leer_estado(os.path.join(self.dir, AN.NOMBRE_ESTADO))["web"], {"ultima_pasada": "2026"})
        with mock.patch.object(AW.NC, "_tomado", True), mock.patch.object(AW.NC, "cerrar") as cerrar:
            self.assertEqual(self.leer(web=mock.Mock(side_effect=ValueError(SECRETO)))["via"], "CLI")
        cerrar.assert_called_once()


if __name__ == "__main__":
    unittest.main()
