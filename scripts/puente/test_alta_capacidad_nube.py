# -*- coding: utf-8 -*-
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

AQUI = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, AQUI)

import traer_nube  # noqa: E402

_espec = importlib.util.spec_from_file_location("alta_capacidad_nube_cli", os.path.join(AQUI, "alta-capacidad-nube.py"))
if _espec is not None and _espec.loader is not None:
    cli = importlib.util.module_from_spec(_espec)
    _espec.loader.exec_module(cli)
else:
    raise ImportError("No se pudo cargar el módulo alta-capacidad-nube.py")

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
        self.assertEqual(orden[:4], ["claude", "--model", "claude-sonnet-5-6", "--cloud"])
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
        self.assertEqual(lz.llamadas[0][2], "claude-opus-5-6")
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
        self.assertEqual([f["modelo"] for f in filas], ["claude-opus-5-6", "sonnet"])

    def test_auto_respeta_el_maximo(self):
        self._pon_env("STARSEED_ALTA_NUBE_MAX", "1")
        filas = cli.lanzar(auto=True, ahora=AHORA, lanzador=Lanzador(), decir=lambda *_: None, fuera_de_otros=set)
        self.assertEqual([f["tarea"] for f in filas], ["T2"])

    def test_el_cerrojo_del_progreso_ocupado_no_tumba_el_ciclo(self):
        """(NIV1222B) El 21-12 un `TimeoutError` al anotar dejó el ciclo en 1 sesión de las que cabían."""
        real, veces = traer_nube._actualizar_progreso, []

        def ocupado(cambios):
            veces.append(cambios)
            if len(veces) > 1:  # la reserva en bloque sí entra; las anotaciones una a una, no
                raise TimeoutError("cerrojo progreso.lock ocupado")
            return real(cambios)

        self._pon(traer_nube, "_actualizar_progreso", ocupado)
        filas = cli.lanzar(auto=True, ahora=AHORA, lanzador=Lanzador(), decir=lambda *_: None, fuera_de_otros=set)
        self.assertEqual([f["tarea"] for f in filas], ["T2", "T1"])
        lz, dicho = Lanzador(), []
        self.assertEqual(cli.lanzar(ids=["T3"], ahora=AHORA, lanzador=lz, decir=dicho.append), [])
        self.assertEqual(lz.llamadas, [])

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

    def test_una_parada_vuelve_a_pendiente_y_se_puede_relanzar(self):
        cli.lanzar(ids=["T1"], ahora=AHORA - 600, lanzador=Lanzador(), decir=lambda *_: None)
        parada = self._registro()[0]["rama_parada"]
        self.assertFalse(parada.startswith("nube/"))
        self.assertIn("T1", cli.L.bloqueadas_por_historial(cli.leer_historial(), AHORA))
        acciones = cli.seguir(aplicar=True, ahora=AHORA, ramas=lambda: {parada}, traer=lambda: (0, ""),
                              decir=lambda *_: None)
        self.assertEqual(acciones, {"T1": "parada"})
        self.assertEqual(self._progreso()["T1"]["estado"], "pendiente")
        self.assertEqual(self._registro()[0]["final"], "parada")
        self.assertNotIn("T1", cli.L.bloqueadas_por_historial(cli.leer_historial(), AHORA))
        cands = cli.L.candidatas([("c", [{"id": "T1"}])], self._progreso(), cli.leer_registro(), cli.leer_historial(), AHORA)
        self.assertEqual([t["id"] for t, _cola in cands], ["T1"])

    def test_si_la_mac_pisa_la_marca_la_sesion_no_se_olvida(self):
        cli.lanzar(ids=["T1"], ahora=AHORA - 600, lanzador=Lanzador(), decir=lambda *_: None)
        for estado, accion, queda in (("pendiente", "reservar", "reasignada"), ("en_curso", "esperar", "en_curso")):
            traer_nube._actualizar_progreso({"T1": {"estado": estado, "medio": ""}})
            self.assertEqual(cli.L.sesiones_vivas(cli.leer_registro(), self._progreso()), 1)
            acciones = cli.seguir(aplicar=True, ahora=AHORA, ramas=set, traer=lambda: (0, ""), decir=lambda *_: None)
            self.assertEqual(acciones, {"T1": accion})
            self.assertEqual(self._progreso()["T1"]["estado"], queda)
            self.assertIsNone(self._registro()[0].get("final"))
        traer_nube._actualizar_progreso({"T1": {"estado": "pendiente", "medio": ""}})
        self.assertEqual(cli.L.seguir(cli.leer_registro(), set(), self._progreso(), AHORA + 9 * 3600), {"T1": "olvidar"})

    def test_dos_paradas_no_se_relanzan_sin_fin(self):
        h = [{"tarea": "X", "t": AHORA - 7200, "parada": True}, {"tarea": "X", "t": AHORA - 3600, "parada": True}]
        self.assertIn("X", cli.L.bloqueadas_por_historial(h, AHORA))

    def test_la_dependencia_cuenta_aunque_otra_cola_la_copie_sin_ella(self):
        colas = [("nueva", [{"id": "E", "depende": []}]), ("contrato", [{"id": "E", "depende": ["D"]}])]
        self.assertEqual(cli.L.candidatas(colas, {}, {}), [])
        self.assertEqual(len(cli.L.candidatas(colas, {"D": {"estado": "commit"}}, {})), 1)

    def test_lo_que_github_no_tiene_hace_esperar(self):
        f = cli.L.faltan_en_github
        self.assertEqual(f({"A1"}, {}, ["Ola · A1: pieza"], ["Ola · A1: pieza"]), ["A1"])
        self.assertEqual(f({"A1"}, {}, ["Ola · A12: otra"], ["Ola · A1: pieza"]), [])
        self.assertEqual(f({"A1"}, {"A1": {"medio": "nube"}}, [], []), ["A1"])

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


class YaViajaEnGitHub(unittest.TestCase):
    def test_lo_que_acaba_de_irse_a_github_no_se_lanza_otra_vez(self):
        """22-12: MNU1217P salió en un job de GitHub y ocho minutos después también en una sesión de Claude."""
        import repartir_nube as RN
        from unittest import mock
        reciente = "cola-nube-%s.json" % time.strftime("%Y%m%d-%H%M", time.localtime(time.time() - 480))
        with mock.patch.object(RN, "leer_colas_nube", return_value=[(reciente, ["T1"])]), \
                mock.patch.object(RN, "leer_prestadas", return_value=["T2"]), \
                mock.patch.object(RN, "colas_de_la_tanda_viva", return_value=[]):
            self.assertEqual(cli.fuera_por_otros_medios([], {}), {"T1", "T2"})


    def test_al_maximo_la_mac_solo_se_queda_lo_que_ya_escribe(self):
        """(CAP1222A) 22-12: 5 tareas de código listas guardadas para la Mac, ocupada, y la nube a 0 sesiones."""
        import asignar_huecos
        import repartir_nube as RN
        from unittest import mock
        with mock.patch.object(RN, "leer_colas_nube", return_value=[]), \
                mock.patch.object(RN, "leer_prestadas", return_value=[]), \
                mock.patch.object(RN, "colas_de_la_tanda_viva", return_value=[("c", ["A", "B", "C"])]), \
                mock.patch.object(asignar_huecos, "reunir",
                                  return_value={"ocupados": ["A"], "listas": ["B", "C"], "tope": 2}):
            self.assertEqual(cli.fuera_por_otros_medios([], {}, toda_la_tanda=True), {"A"})
            self.assertIn("B", cli.fuera_por_otros_medios([], {}))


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


# ── Pruebas de la lógica pura (alta_capacidad_nube_logica.py) ────────────────────────────────

import alta_capacidad_nube_logica as L  # noqa: E402
from datetime import datetime, timezone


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
        self.assertAlmostEqual(presupuesto, round(240.0 / 13.0, 2), places=2)
        # Con menos de DIAS_AL_VENCER (3) días, la reserva baja a RESERVA_AL_VENCER (3)
        medio = datetime.fromtimestamp(AHORA + 0.5 * 86400.0, timezone.utc).isoformat()
        _, _, presupuesto = L.cupo_nube({"restante_usd": 250, "vence": medio}, AHORA, 0)
        self.assertAlmostEqual(presupuesto, 247.0, places=2)

    def test_tope_de_sesiones_vivas(self):
        credito = {"restante_usd": 250, "vence": "2099-01-01T00:00:00+00:00"}
        self.assertFalse(L.cupo_nube(credito, AHORA, 3)[0])
        self.assertTrue(L.cupo_nube(credito, AHORA, 3)[1].startswith("ya hay 3"))
        self.assertTrue(L.cupo_nube(credito, AHORA, 2)[0])

    def test_orden_cli_y_rechazos(self):
        self.assertEqual(L.orden_cli("claude-opus-5-5", "carril"),
                         ["claude", "--model", "claude-opus-5-6", "--cloud", "carril"])
        for modelo, descripcion in (("-cloud", "algo"), ("m", ""), ("m", "   ")):
            with self.assertRaises(ValueError):
                L.orden_cli(modelo, descripcion)

    def test_brief_conserva_las_llaves_del_prompt(self):
        PLANTILLA = "Ola: {ID} · Carril en la nube\nFecha: {FECHA}\nArchivos: {ARCHIVOS}\n{PROMPT}"
        tarea = {"id": "ALT1022A", "titulo": "Carril", "archivos": ["x.ts", "y.py"],
                 "prompt": "Haz {ID} con {FECHA} y {PROMPT}"}
        salida = L.brief(PLANTILLA, tarea, "20261022")
        self.assertTrue(salida.startswith("Ola: ALT1022A · Carril en la nube"))
        self.assertIn("Archivos: x.ts, y.py", salida)
        self.assertTrue(salida.endswith("Haz {ID} con {FECHA} y {PROMPT}"))

    def test_sesion_de_salida_con_ansi_y_sin_view(self):
        self.assertEqual(L.sesion_de_salida(SALIDA_OK), {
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

    def test_cupo_con_potenciado(self):
        """Con potenciado=True, el presupuesto de hoy es todo lo que queda sobre la reserva."""
        vence = datetime.fromtimestamp(AHORA + 10 * 86400.0, timezone.utc).isoformat()
        credito = {"restante_usd": 100, "vence": vence}
        # Sin potenciar: 90 $ / 10 días = 9 $/día
        _, _, normal = L.cupo_nube(credito, AHORA, 0, potenciado=False)
        # Con potenciar: 90 $ / 1 día = 90 $/día
        _, _, pot = L.cupo_nube(credito, AHORA, 0, potenciado=True)
        self.assertAlmostEqual(pot, 90.0, places=1)
        self.assertAlmostEqual(normal, 9.0, places=1)

    def test_bloqueadas_por_historial(self):
        historial = [
            {"tarea": "T1", "t": AHORA - 1000, "coste_usd": 1.0},
            {"tarea": "T1", "t": AHORA - 2000, "coste_usd": 1.0},
        ]
        # T1 lanzado hace poco (< 24h) y 2 veces (máximo)
        bloqueadas = L.bloqueadas_por_historial(historial, AHORA)
        self.assertIn("T1", bloqueadas)
        # T2 no está en el historial
        self.assertNotIn("T2", bloqueadas)

    def test_candidatas_orden_y_filtros(self):
        progreso = {}
        registro = {"sesiones": []}
        historial = []
        colas = [("cola-1.json", [
            {"id": "T1", "titulo": "Uno", "archivos": ["a.py"], "prompt": "p1"},
            {"id": "T2", "titulo": "Dos", "archivos": ["a", "b", "c"], "prompt": "p2"},
            {"id": "T3", "titulo": "Tres", "archivos": ["a"], "depende": ["T9"], "prompt": "p3"},
            {"id": "T4", "titulo": "Cuatro", "archivos": ["a"], "privada": True, "prompt": "p4"},
            {"id": "T5", "titulo": "Cinco", "archivos": ["a"], "tipo": "analisis", "prompt": "p5"},
        ])]
        cands = L.candidatas(colas, progreso, registro, historial, AHORA)
        ids = [t["id"] for t, _ in cands]
        # T3 tiene dependencia no cumplida, T4 es privada, T5 es tipo analisis
        # Orden: alta_capacidad (ninguna), ≥3 archivos (T2), ya_fallo (ninguna), antigüedad (T1)
        self.assertEqual(ids, ["T2", "T1"])

    def test_elegir_auto_respeta_presupuesto_y_tope(self):
        import alta_capacidad_nube_logica as L
        tareas = [
            ({"id": "T1", "archivos": ["a"]}, "cola"),
            ({"id": "T2", "archivos": ["a", "b", "c"]}, "cola"),
        ]
        # presupuesto_hoy = 2, gastado = 0, max_dia = 6, max_vivas = 4
        # T1 cuesta 1 (sonnet), T2 cuesta 3 (opus)
        elegidas = L.elegir_auto(tareas, vivas=0, max_vivas=4, presupuesto_hoy=2.0, gastado=0.0, max_dia=6)
        # Solo T1 cabe en el presupuesto de 2
        self.assertEqual([t["id"] for t, _, _, _ in elegidas], ["T1"])


if __name__ == "__main__":
    unittest.main()
