# -*- coding: utf-8 -*-
<<<<<<< HEAD
"""Pruebas del CLI alta-capacidad-nube.py (Ola 1022C, ALT1022B y su ampliación).

Sin red ni `claude` real: el lanzador, `git ls-remote` y `traer_nube` se inyectan, y todas las
rutas (`~/.starseed`, `starseed_memory_root/olas/`, cerrojos) apuntan a una carpeta temporal."""
import importlib.util
import json
import os
import pathlib
import shutil
import sys
import tempfile
import time
import unittest
=======
"""Pruebas del CLI del carril de alta capacidad en la nube (ola 1022B).

Sin red y sin `claude` real: el lanzador, `git ls-remote`, el progreso y el registro se inyectan.
"""
import importlib.util
import json
import os
import sys
import tempfile
import unittest
from datetime import datetime, timezone
>>>>>>> da1e1e1af (salvavidas · ALT1022B: trabajo del agente antes de las puertas (tsc / vitest))

AQUI = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, AQUI)

<<<<<<< HEAD
import traer_nube  # noqa: E402

_espec = importlib.util.spec_from_file_location("alta_capacidad_nube_cli", os.path.join(AQUI, "alta-capacidad-nube.py"))
cli = importlib.util.module_from_spec(_espec)
_espec.loader.exec_module(cli)

AHORA = time.time()
SALIDA_OK = ("\x1b[>4m Created cloud session: Canal P2P\r\n"
             "View: https://claude.ai/code/session_01HW1xkHMRPYXUF5bjHiWxyd?from=cli&m=0")


class Lanzador:
    def __init__(self, salida=SALIDA_OK):
        self.salida, self.llamadas = salida, []

    def __call__(self, orden, log, teclas):
        self.llamadas.append(orden)
        return self.salida


class Entorno(unittest.TestCase):
    """El entorno del fixture: rutas a una carpeta temporal y la variable de control fuera."""

    def _pon(self, destino, nombre, valor):
        viejo = getattr(destino, nombre)
        setattr(destino, nombre, valor)
        self.addCleanup(setattr, destino, nombre, viejo)

    @staticmethod
    def _restaurar_env(nombre, viejo):
        if viejo is None:
            os.environ.pop(nombre, None)
        else:
            os.environ[nombre] = viejo

    def _quita_env(self, nombre):
        viejo = os.environ.pop(nombre, None)
        self.addCleanup(self._restaurar_env, nombre, viejo)

    def _pon_env(self, nombre, valor):
        viejo = os.environ.get(nombre)
        os.environ[nombre] = valor
        self.addCleanup(self._restaurar_env, nombre, viejo)

    def setUp(self):
        self.tmp = pathlib.Path(tempfile.mkdtemp())
        self.addCleanup(shutil.rmtree, str(self.tmp), True)
        olas = self.tmp / "olas"
        olas.mkdir()
        st = self.tmp / "starseed"
        self._pon(traer_nube, "OLAS", str(olas))
        self._pon(traer_nube, "PROGRESO", str(olas / "progreso.json"))
        self._pon(traer_nube, "CERROJOS", str(st / "cerrojos"))
        self._pon(cli, "REGISTRO", str(st / "alta-capacidad-nube.json"))
        self._pon(cli, "CREDITO", str(st / "credito-claude-nube.json"))
        self._pon(cli, "BRIEFS", str(st / "alta-capacidad-nube"))
        self._pon(cli, "PAUSA", str(st / "alta-nube-pausada.json"))
        self._pon(cli, "HISTORIAL", str(st / "alta-nube-historial.jsonl"))
        self._quita_env("STARSEED_ALTA_NUBE_MAX")
        self._quita_env("STARSEED_ALTA_NUBE_DIA")
        vence = time.strftime("%Y-%m-%dT%H:%M:%S+00:00", time.gmtime(AHORA + 13 * 86400))
        cli._escribir_json(cli.CREDITO, {"total_usd": 250, "restante_usd": 240, "vence": vence})
        tareas = [
            {"id": "T1", "titulo": "Uno", "archivos": ["a.py"], "prompt": "Haz {uno}."},
            {"id": "T2", "titulo": "Dos", "archivos": ["a", "b", "c"], "prompt": "Haz dos."},
            {"id": "T3", "titulo": "Tres", "archivos": ["a"], "depende": ["T9"]},
            {"id": "T4", "titulo": "Cuatro", "archivos": ["a"], "privada": True},
        ]
        (olas / "cola-1022-prueba.json").write_text(json.dumps({"tareas": tareas}), encoding="utf-8")

    def _progreso(self):
        return traer_nube._progreso()

    def _registro(self):
        return cli.leer_registro()["sesiones"]


class CicloDeLanzamiento(Entorno):
    def test_cupo_agotado_no_lanza(self):
        cli._escribir_json(cli.CREDITO, {"restante_usd": 5, "vence": "2099-01-01T00:00:00+00:00"})
        lz, dicho = Lanzador(), []
        self.assertEqual(cli.lanzar(ids=["T1"], ahora=AHORA, lanzador=lz, decir=dicho.append), [])
        self.assertEqual(lz.llamadas, [])
        self.assertIn("sin cupo", dicho[0])
        self.assertEqual(self._progreso(), {})
        self.assertEqual(self._registro(), [])

    def test_lanzamiento_feliz_anota_y_marca(self):
        lz = Lanzador()
        filas = cli.lanzar(ids=["T1"], ahora=AHORA, lanzador=lz, decir=lambda *_: None)
        self.assertEqual(len(filas), 1)
        orden = lz.llamadas[0]
        self.assertEqual(orden[:4], ["claude", "--model", "sonnet", "--cloud"])
        self.assertIn("Haz {uno}.", orden[4])
        self.assertEqual(self._progreso()["T1"]["estado"], "reasignada")
        self.assertEqual(self._progreso()["T1"]["medio"], "claude-nube")
        s = self._registro()[0]
        self.assertEqual(s["sesion"], "session_01HW1xkHMRPYXUF5bjHiWxyd")
        self.assertEqual(s["coste_usd"], 1.0)
        self.assertEqual(s["rama_pedida"], "nube/cc-%s/ola/T1" % time.strftime("%Y%m%d", time.localtime(AHORA)))
        self.assertTrue(os.path.exists(os.path.join(cli.BRIEFS, "T1.md")))

    def test_modelo_forzado_por_opcion(self):
        lz = Lanzador()
        cli.lanzar(ids=["T1"], modelo="claude-opus-5-5", ahora=AHORA, lanzador=lz, decir=lambda *_: None)
        self.assertEqual(lz.llamadas[0][2], "claude-opus-5-5")
        self.assertEqual(self._registro()[0]["coste_usd"], 3.0)

    def test_salida_sin_sesion_devuelve_a_pendiente(self):
        lz, dicho = Lanzador("Error: --cloud requires an interactive terminal"), []
        self.assertEqual(cli.lanzar(ids=["T1"], ahora=AHORA, lanzador=lz, decir=dicho.append), [])
        self.assertEqual(self._progreso()["T1"]["estado"], "pendiente")
        self.assertEqual(self._registro(), [])
        self.assertTrue(any("no salió" in d for d in dicho))

    def test_seco_no_toca_nada(self):
        lz = Lanzador()
        cli.lanzar(ids=["T1"], seco=True, ahora=AHORA, lanzador=lz, decir=lambda *_: None)
        self.assertEqual(lz.llamadas, [])
        self.assertEqual(self._progreso(), {})
        self.assertEqual(self._registro(), [])


class Auto(Entorno):
    def test_auto_elige_sin_dependencias_ni_privadas_y_en_orden(self):
        lz = Lanzador()
        filas = cli.lanzar(auto=True, ahora=AHORA, lanzador=lz, decir=lambda *_: None, fuera_de_otros=set)
        self.assertEqual([f["tarea"] for f in filas], ["T2", "T1"])
        self.assertEqual([f["modelo"] for f in filas], ["claude-opus-5-5", "sonnet"])

    def test_auto_respeta_el_maximo(self):
        self._pon_env("STARSEED_ALTA_NUBE_MAX", "1")
        filas = cli.lanzar(auto=True, ahora=AHORA, lanzador=Lanzador(), decir=lambda *_: None, fuera_de_otros=set)
        self.assertEqual([f["tarea"] for f in filas], ["T2"])

    def test_auto_no_coge_lo_que_la_mac_se_queda(self):
        """(2026-10-22) CAP1018Ab-d1b se lanzó en la nube mientras la Mac la escribía."""
        filas = cli.lanzar(auto=True, ahora=AHORA, lanzador=Lanzador(), decir=lambda *_: None,
                           fuera_de_otros=lambda: {"T2"})
        self.assertEqual([f["tarea"] for f in filas], ["T1"])

    def test_auto_sin_foto_de_la_mac_no_lanza(self):
        dicho = []
        filas = cli.lanzar(auto=True, ahora=AHORA, lanzador=Lanzador(), decir=dicho.append,
                           fuera_de_otros=lambda: None)
        self.assertEqual(filas, [])
        self.assertTrue(any("sin la foto" in d for d in dicho))


class Seguir(Entorno):
    def test_seguir_trae_y_devuelve(self):
        cli.lanzar(ids=["T1", "T2"], ahora=AHORA - 10 * 3600, lanzador=Lanzador(), decir=lambda *_: None)
        rama_t1 = self._registro()[0]["rama_pedida"]
        traidas = []

        def traer():
            traidas.append(self._progreso()["T1"]["estado"])
            return 0, ""

        ls = "abc\trefs/heads/%s\n" % rama_t1
        acciones = cli.seguir(aplicar=True, ahora=AHORA, ramas=lambda: cli.ramas_de_ls_remote(ls),
                              traer=traer, decir=lambda *_: None)
        self.assertEqual(acciones, {"T1": "traer", "T2": "devolver"})
        self.assertEqual(traidas, ["pendiente"])
        self.assertIn("sin rama tras 10 h", self._progreso()["T2"]["nota"])
        finales = {s["tarea"]: s.get("final") for s in self._registro()}
        self.assertEqual(finales, {"T1": "traida", "T2": "devuelta"})

    def test_seguir_sin_aplicar_solo_informa(self):
        cli.lanzar(ids=["T1"], ahora=AHORA - 10 * 3600, lanzador=Lanzador(), decir=lambda *_: None)
        antes = self._progreso()
        llamado = []
        cli.seguir(aplicar=False, ahora=AHORA, ramas=set, traer=lambda: llamado.append(1), decir=lambda *_: None)
        self.assertEqual(self._progreso(), antes)
        self.assertEqual(llamado, [])
        self.assertIsNone(self._registro()[0].get("final"))

    def test_seguir_olvida_lo_que_ya_no_esta_prestada(self):
        cli.lanzar(ids=["T1"], ahora=AHORA, lanzador=Lanzador(), decir=lambda *_: None)
        traer_nube._actualizar_progreso({"T1": {"estado": "commit", "medio": ""}})
        cli.seguir(aplicar=True, ahora=AHORA, ramas=set, traer=lambda: (0, ""), decir=lambda *_: None)
        self.assertEqual(self._registro(), [])


class NoHayRueda(Entorno):
    """(2026-10-23, medido) Otro actor devolvía la tarea a «pendiente», `seguir` la olvidaba y el
    ciclo la relanzaba: 284 sesiones en 21 h, el crédito de 236 a 50 $."""

    def test_lo_olvidado_no_se_relanza_el_mismo_dia(self):
        lz = Lanzador()
        primeras = cli.lanzar(auto=True, ahora=AHORA, lanzador=lz, decir=lambda *_: None, fuera_de_otros=set)
        self.assertEqual(len(primeras), 2)
        # Otro actor (traer_nube, el revisor, el orquestador) las devuelve a pendiente.
        traer_nube._actualizar_progreso({"T1": {"estado": "pendiente", "medio": ""},
                                         "T2": {"estado": "pendiente", "medio": ""}})
        dicho = []
        cli.seguir(aplicar=True, ahora=AHORA + 900, ramas=set, traer=lambda: (0, ""), decir=dicho.append)
        otra = cli.lanzar(auto=True, ahora=AHORA + 900, lanzador=lz, decir=dicho.append, fuera_de_otros=set)
        self.assertEqual(otra, [])
        self.assertEqual(len(lz.llamadas), 2)
        self.assertEqual(len(cli.leer_historial()), 2)

    def test_tope_de_lanzamientos_del_dia(self):
        self._pon_env("STARSEED_ALTA_NUBE_DIA", "1")
        filas = cli.lanzar(auto=True, ahora=AHORA, lanzador=Lanzador(), decir=lambda *_: None, fuera_de_otros=set)
        self.assertEqual(len(filas), 1)

    def test_prestada_sin_sesion_se_devuelve(self):
        traer_nube._actualizar_progreso({"T9": {"estado": "reasignada", "medio": "claude-nube"}})
        acciones = cli.seguir(aplicar=True, ahora=AHORA, ramas=set, traer=lambda: (0, ""), decir=lambda *_: None)
        self.assertEqual(acciones.get("T9"), "devolver")
        self.assertEqual(self._progreso()["T9"]["estado"], "pendiente")


class Ciclo(Entorno):
    def test_ciclo_no_lanza_con_la_pausa(self):
        cli._escribir_json(cli.PAUSA, {"motivo": "Alex lo pidió"})
        lz, dicho = Lanzador(), []
        self.assertEqual(cli.ciclo(ahora=AHORA, ramas=set, traer=lambda: (0, ""), lanzador=lz, decir=dicho.append), [])
        self.assertEqual(lz.llamadas, [])
        self.assertTrue(any("pausa" in d for d in dicho))

    def test_ciclo_sin_pausa_lanza(self):
        filas = cli.ciclo(ahora=AHORA, ramas=set, traer=lambda: (0, ""), lanzador=Lanzador(), decir=lambda *_: None)
        self.assertEqual(len(filas), 2)

    def test_ver_resume_sin_claves(self):
        cli.lanzar(ids=["T1"], ahora=AHORA, lanzador=Lanzador(), decir=lambda *_: None)
        v = cli.ver(ahora=AHORA)
        self.assertEqual(v["vivas"], 1)
        # (2026-10-23) El saldo de `ver` es el estimado: lo declarado menos lo lanzado después.
        self.assertEqual(v["restante_declarado_usd"], 240)
        self.assertEqual(v["restante_usd"], 239)
        self.assertEqual((v["lanzadas_hoy"], v["gastado_hoy_usd"]), (1, 1.0))
        self.assertGreater(v["presupuesto_hoy_usd"], 0)
        self.assertTrue(v["sesiones"][0]["url"].startswith("https://claude.ai/code/session_"))


class LanzarAutoSinSesionDelCli(Entorno):
    """(2026-11-02, SUP0211S) `buscar_capacidad` llama a `lanzar --auto` sin pasar por `ciclo`: la comprobación
    de la sesión del CLI tiene que estar en `lanzar` y no solo en `ciclo`."""

    def test_lanzar_auto_sin_sesion_no_presta_nada(self):
        lz, dicho = Lanzador(), []
        filas = cli.lanzar(auto=True, ahora=AHORA, lanzador=lz, decir=dicho.append, fuera_de_otros=set,
                           sesion_cli=lambda: '{"loggedIn": false, "authMethod": "none"}')
        self.assertEqual((filas, lz.llamadas, self._progreso()), ([], [], {}))
        self.assertTrue(any("claude auth login" in d for d in dicho))

    def test_lanzar_auto_con_sesion_lanza(self):
        filas = cli.lanzar(auto=True, ahora=AHORA, lanzador=Lanzador(), decir=lambda *_: None, fuera_de_otros=set,
                           sesion_cli=lambda: '{"loggedIn": true}')
        self.assertEqual(len(filas), 2)

    def test_lanzar_a_mano_no_pregunta(self):
        preguntas = []
        filas = cli.lanzar(ids=["T1"], ahora=AHORA, lanzador=Lanzador(), decir=lambda *_: None,
                           sesion_cli=lambda: preguntas.append(1) or '{"loggedIn": false}')
        self.assertEqual((len(filas), preguntas), (1, []))

    def test_el_ciclo_pregunta_una_sola_vez(self):
        preguntas = []

        def sesion():
            preguntas.append(1)
            return '{"loggedIn": true}'
        filas = cli.ciclo(ahora=AHORA, ramas=set, traer=lambda: (0, ""), lanzador=Lanzador(), decir=lambda *_: None,
                          sesion_cli=sesion)
        self.assertEqual((len(filas), len(preguntas)), (2, 1))

class Plist(unittest.TestCase):
    def test_plist_del_servicio_corre_ciclo_cada_15_min(self):
        import plistlib

        with open(os.path.join(AQUI, "com.starseed.alta-nube.plist"), "rb") as f:
            p = plistlib.load(f)
        self.assertEqual(p["Label"], "com.starseed.alta-nube")
        self.assertEqual(p["StartInterval"], 900)
        self.assertEqual(p["Nice"], 10)
        self.assertEqual(p["ProgramArguments"][-2:], [os.path.join(
            "/Users/alex/Documents/starseed-os-main/scripts/puente", "alta-capacidad-nube.py"), "ciclo"])
        self.assertTrue(p["EnvironmentVariables"]["PATH"].startswith("/Users/alex/.local/bin:"))
        self.assertTrue(p["StandardOutPath"].endswith("/.starseed/alta-nube.log"))
        self.assertNotIn("KeepAlive", p)

    def test_instalar_servicios_solo_alta_nube_adapta_rutas(self):
        import plistlib

        sys.path.insert(0, AQUI)
        from test_instalar_servicios_produccion import _cargar_con_solo

        tmp = pathlib.Path(tempfile.mkdtemp())
        self.addCleanup(shutil.rmtree, str(tmp), True)
        mod = _cargar_con_solo(str(tmp), solo="alta-nube")
        ag = tmp / "Library" / "LaunchAgents"
        self.assertEqual(sorted(os.listdir(ag)), ["com.starseed.alta-nube.plist"])
        with open(ag / "com.starseed.alta-nube.plist", "rb") as f:
            p = plistlib.load(f)
        # La raíz la decide el entorno de quien corre la prueba (la Mac, la carpeta de traer_nube, la nube):
        # basta con que el servicio apunte al lanzador de ESTE repo.
        self.assertTrue(p["ProgramArguments"][2].endswith(os.path.join("scripts", "puente", "alta-capacidad-nube.py")))
        self.assertTrue(p["EnvironmentVariables"]["PATH"].startswith(str(tmp) + "/.local/bin:"))
        self.assertEqual(p["StandardOutPath"], str(tmp) + "/.starseed/alta-nube.log")
        self.assertEqual(p["StartInterval"], 900)


class CicloSinSesionDelCli(Entorno):
    """(2026-11-02, SUP0211M) Desde el 31-10 13:46 cada sesión acababa en «Claude Code cloud sessions
    require authentication with a Claude.ai account» y cuatro tareas iban y venían cada 15 min."""

    def test_sin_sesion_no_lanza_ni_presta_nada(self):
        lz, dicho = Lanzador(), []
        filas = cli.ciclo(ahora=AHORA, ramas=set, traer=lambda: (0, ""), lanzador=lz, decir=dicho.append,
                          sesion_cli=lambda: '{"loggedIn": false, "authMethod": "none"}')
        self.assertEqual(filas, [])
        self.assertEqual(lz.llamadas, [])
        self.assertEqual(self._progreso(), {})
        self.assertTrue(any("claude auth login" in d for d in dicho))

    def test_con_sesion_lanza_como_siempre(self):
        filas = cli.ciclo(ahora=AHORA, ramas=set, traer=lambda: (0, ""), lanzador=Lanzador(),
                          decir=lambda *_: None, sesion_cli=lambda: '{"loggedIn": true, "authMethod": "claude.ai"}')
        self.assertEqual(len(filas), 2)

    def test_con_un_lanzador_de_pruebas_no_se_pregunta_al_cli(self):
        preguntas = []
        filas = cli.ciclo(ahora=AHORA, ramas=set, traer=lambda: (0, ""), lanzador=Lanzador(), decir=lambda *_: None)
        self.assertEqual((len(filas), preguntas), (2, []))
=======
import alta_capacidad_nube_logica as L  # noqa: E402

_spec = importlib.util.spec_from_file_location(
    "alta_capacidad_nube_cli", os.path.join(AQUI, "alta-capacidad-nube.py"))
A = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(A)

VENCE = "2099-01-01T00:00:00+00:00"
AHORA = datetime(2026, 10, 22, 12, 0, tzinfo=timezone.utc).timestamp()
PLANTILLA = "Ola: {ID} · Carril en la nube\nFecha: {FECHA}\nArchivos: {ARCHIVOS}\n{PROMPT}"
SALIDA = ("\x1b[>4m Created cloud session: Canal P2P\r\n"
          "View: https://claude.ai/code/session_01HW1xkHMRPYXUF5bjHiWxyd?from=cli&m=0")


class Base(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.olas = os.path.join(self.tmp.name, "starseed_memory_root", "olas")
        os.makedirs(self.olas)
        self.briefs = os.path.join(self.tmp.name, "briefs")
        self.tarea = {"id": "ALT1022B", "titulo": "CLI del carril",
                      "archivos": ["a.ts", "b.py"], "prompt": "Haz {ID} sin tocar {OTRA}"}
        self._cola("cola-1.json", self.tarea)

    def _cola(self, nombre, tarea):
        with open(os.path.join(self.olas, nombre), "w", encoding="utf-8") as f:
            json.dump({"tareas": [tarea]}, f)

    def _credito(self, restante=250.0):
        return {"total_usd": 250.0, "restante_usd": restante, "vence": VENCE}

    def _vivo(self):
        return {"ALT1022B": {"estado": "reasignada", "medio": "claude-nube"}}

    def _lanzar(self, **extra):
        datos = dict(ahora=AHORA, fecha="20261022", raiz=self.tmp.name,
                     credito=self._credito(), registro={"sesiones": []}, progreso={},
                     marcar=lambda c: None, briefs_dir=self.briefs, plantilla=PLANTILLA)
        datos.update(extra)
        return A.lanzar(["ALT1022B"], **datos)


class Lanzar(Base):
    def test_cupo_agotado_no_lanza_ni_marca(self):
        llamadas = []
        res = self._lanzar(credito=self._credito(5.0),
                           marcar=lambda c: llamadas.append(c),
                           lanzador=lambda *a: llamadas.append("lanza"))
        self.assertEqual(res[0]["accion"], "sin_cupo")
        self.assertIn("reserva", res[0]["motivo"])
        self.assertEqual(llamadas, [])
        self.assertFalse(os.path.exists(os.path.join(self.briefs, "ALT1022B.md")))

    def test_lanzamiento_feliz_anota_y_marca(self):
        marcas, guardados, ordenes = [], [], []

        def lanzador(orden, log, teclas):
            ordenes.append(orden)
            with open(log, "w", encoding="utf-8") as f:
                f.write(SALIDA)
            return None, None

        registro = {"sesiones": []}
        res = self._lanzar(registro=registro, espera_s=0, lanzador=lanzador,
                           marcar=lambda c: marcas.append(c),
                           guardar_registro=lambda r: guardados.append(r))
        self.assertEqual(res[0]["accion"], "lanzada")
        self.assertEqual(ordenes[0][:4], ["claude", "--model", "claude-opus-5-5", "--cloud"])
        self.assertTrue(marcas[0]["ALT1022B"]["estado"] == "reasignada")
        self.assertEqual(marcas[0]["ALT1022B"]["medio"], "claude-nube")
        self.assertEqual(registro["sesiones"][0]["sesion"], "session_01HW1xkHMRPYXUF5bjHiWxyd")
        self.assertEqual(registro["sesiones"][0]["rama_pedida"], "nube/cc-20261022/ola/ALT1022B")
        self.assertTrue(guardados)
        self.assertTrue(os.path.exists(os.path.join(self.briefs, "ALT1022B.md")))

    def test_salida_sin_sesion_devuelve_a_pendiente(self):
        marcas, registro = [], {"sesiones": []}

        def lanzador(orden, log, teclas):
            with open(log, "w", encoding="utf-8") as f:
                f.write("Created cloud session: a medias, sin View")
            return None, None

        res = self._lanzar(registro=registro, espera_s=0, lanzador=lanzador,
                           marcar=lambda c: marcas.append(c))
        self.assertEqual(res[0]["accion"], "sin_sesion")
        self.assertEqual([m["ALT1022B"]["estado"] for m in marcas], ["reasignada", "pendiente"])
        self.assertEqual(registro["sesiones"], [])

    def test_seco_no_lanza_ni_marca_pero_escribe_el_brief(self):
        res = self._lanzar(seco=True, lanzador=lambda *a: 1 / 0, marcar=lambda c: 1 / 0)
        self.assertEqual(res[0]["accion"], "seco")
        self.assertEqual(res[0]["rama"], "nube/cc-20261022/ola/ALT1022B")
        self.assertTrue(os.path.exists(os.path.join(self.briefs, "ALT1022B.md")))

    def test_fallo_al_lanzar_devuelve_a_pendiente(self):
        marcas = []

        def lanzador(orden, log, teclas):
            raise FileNotFoundError("no hay claude")

        res = self._lanzar(lanzador=lanzador, marcar=lambda c: marcas.append(c))
        self.assertEqual(res[0]["accion"], "error")
        self.assertIn("no hay claude", res[0]["motivo"])
        self.assertEqual([m["ALT1022B"]["estado"] for m in marcas], ["reasignada", "pendiente"])

    def test_modelo_invalido_no_marca_la_tarea(self):
        marcas = []
        res = self._lanzar(modelo="-cloud", marcar=lambda c: marcas.append(c),
                           lanzador=lambda *a: 1 / 0)
        self.assertEqual(res[0]["accion"], "error")
        self.assertEqual(marcas, [])

    def test_no_pasa_del_tope_de_tres_sesiones_vivas(self):
        tareas = [self.tarea, dict(self.tarea, id="X1"), dict(self.tarea, id="X2")]
        with open(os.path.join(self.olas, "cola-3.json"), "w", encoding="utf-8") as f:
            json.dump({"tareas": tareas}, f)
        registro = {"sesiones": [{"tarea": "A", "t": 1.0}, {"tarea": "B", "t": 1.0}]}
        progreso = {"A": {"estado": "reasignada", "medio": "claude-nube"},
                    "B": {"estado": "reasignada", "medio": "claude-nube"}}

        def lanzador(orden, log, teclas):
            with open(log, "w", encoding="utf-8") as f:
                f.write(SALIDA)
            return None, None

        res = A.lanzar(["ALT1022B", "X1", "X2"], ahora=AHORA, fecha="20261022",
                       raiz=self.tmp.name, credito=self._credito(), registro=registro,
                       progreso=progreso, marcar=lambda c: None, lanzador=lanzador,
                       espera_s=0, briefs_dir=self.briefs, plantilla=PLANTILLA)
        self.assertEqual([r["accion"] for r in res], ["lanzada", "sin_cupo", "sin_cupo"])

    def test_sin_tarea_lo_dice(self):
        res = A.lanzar(["NOEXISTE"], ahora=AHORA, fecha="20261022", raiz=self.tmp.name,
                       credito=self._credito(), registro={"sesiones": []}, progreso={},
                       marcar=lambda c: None, briefs_dir=self.briefs, plantilla=PLANTILLA)
        self.assertEqual(res[0]["accion"], "sin_tarea")

    def test_busca_la_cola_mas_reciente(self):
        otra = dict(self.tarea, titulo="la nueva")
        self._cola("cola-2.json", otra)
        tarea, ruta = A.buscar_tarea("ALT1022B", self.tmp.name)
        self.assertEqual(tarea["titulo"], "la nueva")
        self.assertTrue(ruta.endswith("cola-2.json"))


class Seguir(Base):
    def _registro(self, t=AHORA, url="https://claude.ai/code/session_abc"):
        return {"sesiones": [{"tarea": "ALT1022B", "sesion": "session_abc", "url": url,
                              "rama_pedida": "nube/cc-20261022/ola/ALT1022B",
                              "modelo": "claude-opus-5-5", "t": t}]}

    def _seguir(self, **extra):
        datos = dict(ahora=AHORA, registro=self._registro(), progreso=self._vivo(),
                     ramas=set(), marcar=lambda c: None,
                     guardar_registro=lambda r: None, traer=lambda: 0)
        datos.update(extra)
        return A.seguir_carril(True, **datos)

    def test_trae_pasa_a_pendiente_y_corre_traer_nube_una_vez(self):
        marcas, traidas = [], []
        res = self._seguir(ramas={"nube/cc-20261022/ola/ALT1022B"},
                           marcar=lambda c: marcas.append(c),
                           traer=lambda: traidas.append(1) or 0)
        self.assertEqual(res[0]["accion"], "traer")
        self.assertEqual(marcas[0]["ALT1022B"]["estado"], "pendiente")
        self.assertEqual(marcas[0]["ALT1022B"]["medio"], "")
        self.assertEqual(len(traidas), 1)
        self.assertEqual(res[-1]["accion"], "traer_nube")

    def test_devuelve_tras_la_gracia_con_la_nota_y_la_url(self):
        marcas, traidas = [], []
        res = self._seguir(registro=self._registro(t=AHORA - 9 * 3600.0),
                           marcar=lambda c: marcas.append(c),
                           traer=lambda: traidas.append(1) or 0)
        self.assertEqual(res[0]["accion"], "devolver")
        nota = marcas[0]["ALT1022B"]["nota"]
        self.assertIn("devuelta del carril en la nube: sin rama tras 8 h", nota)
        self.assertIn("https://claude.ai/code/session_abc", nota)
        self.assertEqual(traidas, [])

    def test_olvidar_quita_la_sesion_del_registro(self):
        guardados = []
        registro = self._registro()
        res = self._seguir(registro=registro, progreso={"ALT1022B": {"estado": "pendiente"}},
                           guardar_registro=lambda r: guardados.append(r))
        self.assertEqual(res[0]["accion"], "olvidar")
        self.assertEqual(registro["sesiones"], [])
        self.assertEqual(len(guardados), 1)

    def test_sin_aplicar_solo_informa(self):
        marcas, traidas = [], []
        registro = self._registro()
        res = A.seguir_carril(False, ahora=AHORA, registro=registro, progreso=self._vivo(),
                              ramas={"nube/cc-20261022/ola/ALT1022B"},
                              marcar=lambda c: marcas.append(c),
                              guardar_registro=lambda r: None,
                              traer=lambda: traidas.append(1) or 0)
        self.assertEqual(res[0]["accion"], "traer")
        self.assertEqual(marcas, [])
        self.assertEqual(traidas, [])
        self.assertEqual(len(registro["sesiones"]), 1)


class Ver(Base):
    def test_ver_json_da_presupuesto_y_sesiones_vivas(self):
        import io
        from contextlib import redirect_stdout
        buf = io.StringIO()
        with redirect_stdout(buf):
            datos = A.ver(True, ahora=AHORA, credito=self._credito(), registro={
                "sesiones": [{"tarea": "ALT1022B", "url": "https://claude.ai/code/session_abc",
                              "t": AHORA}],
            }, progreso=self._vivo())
        self.assertGreater(datos["presupuesto_hoy"], 0)
        self.assertEqual(datos["sesiones_vivas"], 1)
        self.assertEqual(datos["sesiones"][0]["url"], "https://claude.ai/code/session_abc")
        self.assertIn("reasignada", datos["sesiones"][0]["estado"])
        buf = io.StringIO()
        with redirect_stdout(buf):
            A.ver(False, ahora=AHORA, credito=self._credito(), registro={"sesiones": []},
                  progreso={})
        self.assertIn("Sesiones vivas: 0", buf.getvalue())


class Logica(unittest.TestCase):
    def test_cupo_vencido_y_sin_vence(self):
        self.assertFalse(L.cupo_nube({"restante_usd": 250}, AHORA, 0)[0])
        se_lanza, motivo, presupuesto = L.cupo_nube(
            {"restante_usd": 250, "vence": "2020-01-01T00:00:00+00:00"}, AHORA, 0)
        self.assertFalse(se_lanza)
        self.assertEqual(presupuesto, 0.0)
        self.assertIn("venció", motivo)

    def test_presupuesto_con_13_dias_y_medio_dia(self):
        trece = AHORA + 13 * 86400.0
        vence = datetime.fromtimestamp(trece, timezone.utc).isoformat()
        _, _, presupuesto = L.cupo_nube({"restante_usd": 250, "vence": vence}, AHORA, 0)
        self.assertAlmostEqual(presupuesto, 240.0 / 13.0, places=6)
        medio = datetime.fromtimestamp(AHORA + 0.5 * 86400.0, timezone.utc).isoformat()
        _, _, presupuesto = L.cupo_nube({"restante_usd": 250, "vence": medio}, AHORA, 0)
        self.assertAlmostEqual(presupuesto, 240.0, places=6)

    def test_tope_de_sesiones_vivas(self):
        credito = {"restante_usd": 250, "vence": VENCE}
        self.assertFalse(L.cupo_nube(credito, AHORA, 3)[0])
        self.assertTrue(L.cupo_nube(credito, AHORA, 3)[1].startswith("ya hay 3"))
        self.assertTrue(L.cupo_nube(credito, AHORA, 2)[0])

    def test_orden_cli_y_rechazos(self):
        self.assertEqual(L.orden_cli("claude-opus-5-5", "carril"),
                         ["claude", "--model", "claude-opus-5-5", "--cloud", "carril"])
        for modelo, descripcion in (("-cloud", "algo"), ("m", ""), ("m", "   ")):
            with self.assertRaises(ValueError):
                L.orden_cli(modelo, descripcion)

    def test_brief_conserva_las_llaves_del_prompt(self):
        tarea = {"id": "ALT1022A", "titulo": "Carril", "archivos": ["x.ts", "y.py"],
                 "prompt": "Haz {ID} con {FECHA} y {PROMPT}"}
        salida = L.brief(PLANTILLA, tarea, "20261022")
        self.assertTrue(salida.startswith("Ola: ALT1022A · Carril en la nube"))
        self.assertIn("Archivos: x.ts, y.py", salida)
        self.assertTrue(salida.endswith("Haz {ID} con {FECHA} y {PROMPT}"))

    def test_sesion_de_salida_con_ansi_y_sin_view(self):
        self.assertEqual(L.sesion_de_salida(SALIDA), {
            "sesion": "session_01HW1xkHMRPYXUF5bjHiWxyd",
            "url": "https://claude.ai/code/session_01HW1xkHMRPYXUF5bjHiWxyd",
            "titulo": "Canal P2P"})
        self.assertIsNone(L.sesion_de_salida("\x1b[>4m sin nada útil\r\notra línea"))

    def test_seguir_en_sus_cuatro_salidas_y_sesiones_vivas(self):
        progreso = {"ALT1022B": {"estado": "reasignada", "medio": "claude-nube"}}
        registro = {"sesiones": [{"tarea": "ALT1022B", "rama_pedida": "nube/cc-1/ola/ALT1022B",
                                  "t": AHORA}]}
        self.assertEqual(L.seguir(registro, {"nube/cc-1/ola/ALT1022B"}, progreso, AHORA),
                         {"ALT1022B": "traer"})
        self.assertEqual(L.seguir(registro, set(), progreso, AHORA), {"ALT1022B": "esperar"})
        self.assertEqual(L.seguir(registro, set(), progreso, AHORA + 9 * 3600.0),
                         {"ALT1022B": "devolver"})
        self.assertEqual(L.seguir(registro, set(), {}, AHORA), {"ALT1022B": "olvidar"})
        self.assertEqual(L.sesiones_vivas(registro, progreso), 1)
        self.assertEqual(L.sesiones_vivas({}, progreso), 0)

>>>>>>> da1e1e1af (salvavidas · ALT1022B: trabajo del agente antes de las puertas (tsc / vitest))

if __name__ == "__main__":
    unittest.main()
