#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""SUP1128F (28-11): el freno del 85 % del escritor Claude mira el semanal de verdad, y en vivo.

Antes `lector_limites_claude()` buscaba «weekly» en `claude auth status`, que no lo trae: daba 0 % y
«válido» siempre (también con la sesión del CLI cerrada). Y el orquestador lo miraba una sola vez, al
arrancar (`CLAUDE_DISPONIBLE`). El 27-11 el enjambre escribía con claude/sonnet y claude/opus con la
semana al 97–98 % (45.ª pasada de la supervisión, §45.2 y §45.4).

Herméticas: las lecturas y la anulación van en memoria (`datos=`, `anulacion=`) o con los lectores
parcheados; nunca el `~/.starseed/limites-claude.json` de la Mac, nunca el CLI ni el lector de verdad.
"""
import importlib.util
import os
import tempfile
import unittest
from datetime import datetime, timedelta, timezone
from unittest import mock

AQUI = os.path.dirname(os.path.abspath(__file__))
_ESPEC = importlib.util.spec_from_file_location(
    "escritor_claude_plan_sup1128f", os.path.join(AQUI, "escritor_claude_plan.py"))
E = importlib.util.module_from_spec(_ESPEC)
_ESPEC.loader.exec_module(E)

UTC = timezone.utc
AHORA = datetime(2026, 11, 27, 17, 47, tzinfo=UTC)  # 11:47 CST del 27-11 (45.ª pasada)


def lectura(semana=None, sesion=None, t=None, semana_reinicio="2026-11-28T10:00:00Z", sesion_reinicio=None,
            ahora=AHORA):
    """Un `limites-claude.json` en memoria con una sola lectura (la forma de `limites_claude.py declarar`)."""
    lec = {"t": (t or ahora - timedelta(minutes=5)).isoformat()}
    if semana is not None:
        lec.update(semana_pct=semana, semana_reinicio=semana_reinicio)
    if sesion is not None:
        lec.update(sesion_pct=sesion, sesion_reinicio=sesion_reinicio or (ahora + timedelta(hours=3)).isoformat())
    return {"lecturas": [lec], "umbral_pct": 90}


def lectura_de_hoy(semana, hace_min=5):
    """Una lectura relativa al reloj de verdad (para lo que mira `datetime.now`)."""
    ahora = datetime.now(UTC)
    return lectura(semana=semana, t=ahora - timedelta(minutes=hace_min),
                   semana_reinicio=(ahora + timedelta(days=3)).isoformat(), ahora=ahora)


class PctDeclarado(unittest.TestCase):
    def test_la_lectura_del_27_11_frena(self):
        # La lectura real de la 45.ª pasada: semana al 98 %, reinicio el sáb 28-11 a las 04:00 CST.
        datos = {"lecturas": [{"t": "2026-11-27T11:44:56.909968-06:00", "sesion_pct": 9.0, "semana_pct": 98.0,
                               "semana_reinicio": "2026-11-28T10:00:00Z"}]}
        self.assertEqual(E.pct_declarado(datos, "semana", AHORA), 98.0)
        puede, motivo = E.veredicto_cupo(datos, AHORA)
        self.assertFalse(puede)
        self.assertIn("98", motivo)

    def test_tras_el_reinicio_cuenta_cero(self):
        despues = datetime(2026, 11, 28, 10, 1, tzinfo=UTC)
        self.assertEqual(E.pct_declarado(lectura(semana=98), "semana", despues), 0.0)
        self.assertTrue(E.veredicto_cupo(lectura(semana=98), despues)[0])

    def test_una_lectura_vieja_vale_como_suelo(self):
        # Hasta el reinicio el % solo sube: 20 h después sigue frenando.
        self.assertFalse(E.veredicto_cupo(lectura(semana=90, t=AHORA - timedelta(hours=20)), AHORA)[0])

    def test_sin_lectura_no_frena_a_ciegas(self):
        for datos in ({}, None, {"lecturas": []}, {"lecturas": "x"},
                      {"lecturas": [{"t": "no es una fecha", "semana_pct": 99}]}):
            self.assertIsNone(E.pct_declarado(datos, "semana", AHORA), datos)
            self.assertTrue(E.veredicto_cupo(datos, AHORA)[0], datos)

    def test_manda_la_ultima_lectura(self):
        datos = {"lecturas": lectura(semana=97, t=AHORA - timedelta(hours=2))["lecturas"]
                 + lectura(semana=7, t=AHORA - timedelta(minutes=1))["lecturas"]}
        self.assertEqual(E.pct_declarado(datos, "semana", AHORA), 7.0)

    def test_valores_raros_no_cuentan(self):
        for valor in ("x", None, True, [1]):
            datos = {"lecturas": [{"t": AHORA.isoformat(), "semana_pct": valor}]}
            self.assertIsNone(E.pct_declarado(datos, "semana", AHORA), valor)


class Umbrales(unittest.TestCase):
    def test_semana_85(self):
        self.assertTrue(E.veredicto_cupo(lectura(semana=84.9), AHORA)[0])
        self.assertFalse(E.veredicto_cupo(lectura(semana=85), AHORA)[0])

    def test_sesion_de_5_h_al_90(self):
        # (DIR1205G) El tope de la sesión es del módulo (bajó de 90 a 60): un punto por debajo, sí.
        self.assertTrue(E.veredicto_cupo(lectura(semana=10, sesion=E.UMBRAL_SESION_PCT - 1), AHORA)[0])
        self.assertFalse(E.veredicto_cupo(lectura(semana=10, sesion=E.UMBRAL_SESION_PCT), AHORA)[0])
        self.assertLessEqual(E.UMBRAL_SESION_PCT, 60)
        puede, motivo = E.veredicto_cupo(lectura(semana=10, sesion=92), AHORA)
        self.assertFalse(puede)
        self.assertIn("sesión", motivo)
        # La ventana de 5 h ya se renovó: no frena.
        renovada = lectura(semana=10, sesion=92, sesion_reinicio=(AHORA - timedelta(minutes=1)).isoformat())
        self.assertTrue(E.veredicto_cupo(renovada, AHORA)[0])


class AnulacionDelDueno(unittest.TestCase):
    """`presupuesto_claude.py levantar` («gastar hasta el reinicio»): la misma regla de vigencia."""

    def test_levantar_deja_escribir_hasta_el_reinicio(self):
        puede, motivo = E.veredicto_cupo(lectura(semana=97), AHORA, {"hasta": "2026-11-28T10:00:00Z"})
        self.assertTrue(puede)
        self.assertIn("levant", motivo)

    def test_caduca_sola(self):
        anulacion = {"hasta": (AHORA - timedelta(minutes=1)).isoformat()}
        self.assertFalse(E.veredicto_cupo(lectura(semana=97), AHORA, anulacion)[0])

    def test_no_vale_para_la_semana_siguiente(self):
        siguiente = lectura(semana=97, semana_reinicio="2026-12-05T10:00:00Z")
        self.assertFalse(E.veredicto_cupo(siguiente, AHORA, {"hasta": "2026-11-28T10:00:00Z"})[0])

    def test_no_levanta_la_sesion_de_5_h(self):
        anulacion = {"hasta": "2026-11-28T10:00:00Z"}
        self.assertFalse(E.veredicto_cupo(lectura(semana=97, sesion=95), AHORA, anulacion)[0])

    def test_anulaciones_raras_no_cuentan(self):
        for anulacion in (None, {}, {"hasta": "x"}, "texto", ["hasta"]):
            self.assertFalse(E.veredicto_cupo(lectura(semana=97), AHORA, anulacion)[0], anulacion)


class SesionDelCli(unittest.TestCase):
    def test_el_json_de_auth_status_manda(self):
        # Hoy `claude auth status` da JSON: con la sesión cerrada antes salía «válido».
        with mock.patch.object(E, "subprocess") as sp:
            sp.run.return_value = mock.Mock(stdout='{"loggedIn": false, "authMethod": "none"}', stderr="")
            self.assertFalse(E.lector_limites_claude()["valido"])
            sp.run.return_value = mock.Mock(stdout='{"loggedIn": true, "authMethod": "claude.ai"}', stderr="")
            self.assertTrue(E.lector_limites_claude()["valido"])


    def test_si_la_maquina_no_contesta_no_es_sin_sesion(self):
        """(CAP1222A) 22-12: con la Mac sin memoria el CLI pasaba de 10 s y Claude quedaba «sin sesión» media hora."""
        with mock.patch.object(E.subprocess, "run", side_effect=E.subprocess.TimeoutExpired("claude", 10)):
            self.assertTrue(E.sesion_cli_valida(E.lector_limites_claude()))
        with mock.patch.object(E.subprocess, "run", return_value=mock.Mock(stdout="", stderr="")):
            self.assertTrue(E.sesion_cli_valida(E.lector_limites_claude()))
        with mock.patch.object(E.subprocess, "run", return_value=mock.Mock(stdout='{"loggedIn": false}', stderr="")):
            self.assertFalse(E.sesion_cli_valida(E.lector_limites_claude()))


class ClaudeEstaDisponible(unittest.TestCase):
    """Lo que el orquestador mira al arrancar: con sesión pero la semana declarada al 97 %, no."""

    def _con(self, datos, valido=True):
        with mock.patch.object(E, "shutil") as sh, \
                mock.patch.object(E, "lector_limites_claude", return_value={"valido": valido}), \
                mock.patch.object(E, "leer_lecturas", return_value=datos), \
                mock.patch.object(E, "leer_anulacion", return_value=None):
            sh.which.return_value = "/usr/local/bin/claude"
            return E.claude_esta_disponible()

    def test_sesion_valida_pero_semana_al_97(self):
        self.assertFalse(self._con(lectura_de_hoy(97)))

    def test_sesion_valida_y_semana_al_7(self):
        self.assertTrue(self._con(lectura_de_hoy(7)))

    def test_sin_sesion_no(self):
        self.assertFalse(self._con(lectura_de_hoy(7), valido=False))


class EnVivo(unittest.TestCase):
    """`claude_disponible_ahora`: el cupo cada 60 s, la sesión del CLI cada 30 min y la lectura vieja renovada."""

    def setUp(self):
        E._CACHE_CUPO.update(t=None, puede=False, motivo="sin mirar")
        E._CACHE_SESION_CLI.update(t=None, ok=False)
        E._ULTIMA_RENOVACION["t"] = 0.0
        self.t = [1000.0]
        self.datos = [lectura_de_hoy(7)]
        parches = {
            "shutil": mock.patch.object(E, "shutil"),
            "sesion": mock.patch.object(E, "lector_limites_claude", return_value={"valido": True}),
            "lecturas": mock.patch.object(E, "leer_lecturas", side_effect=lambda *a, **k: self.datos[0]),
            "anulacion": mock.patch.object(E, "leer_anulacion", return_value=None),
            "lanzar": mock.patch.object(E, "_lanzar_lector", return_value=True),
        }
        self.m = {k: p.start() for k, p in parches.items()}
        for p in parches.values():
            self.addCleanup(p.stop)
        self.m["shutil"].which.return_value = "/usr/local/bin/claude"
        self.addCleanup(E._CACHE_CUPO.update, t=None, puede=False, motivo="sin mirar")
        self.addCleanup(E._CACHE_SESION_CLI.update, t=None, ok=False)
        self.addCleanup(E._ULTIMA_RENOVACION.update, t=0.0)

    def reloj(self):
        return self.t[0]

    def mirar(self, avanza=0.0):
        self.t[0] += avanza
        return E.claude_disponible_ahora(reloj=self.reloj)

    def test_vuelve_a_mirar_pasado_el_minuto(self):
        self.assertTrue(self.mirar())
        self.datos[0] = lectura_de_hoy(97)
        self.assertTrue(self.mirar(30))  # dentro del minuto: la caché
        self.assertFalse(self.mirar(31))
        self.assertIn("97", E.motivo_cupo_claude())
        self.datos[0] = lectura_de_hoy(7)
        self.assertTrue(self.mirar(61))

    def test_la_sesion_del_cli_cada_30_min(self):
        self.mirar()
        self.mirar(61)
        self.assertEqual(self.m["sesion"].call_count, 1)
        self.mirar(30 * 60)
        self.assertEqual(self.m["sesion"].call_count, 2)

    def test_sin_sesion_en_el_cli_no_y_se_reintenta_antes(self):
        self.m["sesion"].return_value = {"valido": False}
        self.assertFalse(self.mirar())
        self.assertIn("sesión", E.motivo_cupo_claude())
        self.m["sesion"].return_value = {"valido": True}
        self.assertTrue(self.mirar(6 * 60))  # un fallo se recuerda 5 min, no 30

    def test_sin_binario_no(self):
        self.m["shutil"].which.return_value = None
        self.assertFalse(self.mirar())
        self.m["sesion"].assert_not_called()

    def test_renueva_la_lectura_vieja_en_segundo_plano(self):
        self.datos[0] = lectura_de_hoy(7, hace_min=90)
        self.mirar()
        self.mirar(61)  # sigue vieja: no relanza antes de 30 min
        self.assertEqual(self.m["lanzar"].call_count, 1)
        self.mirar(30 * 60)
        self.assertEqual(self.m["lanzar"].call_count, 2)

    def test_la_lectura_fresca_no_se_renueva(self):
        self.mirar()
        self.mirar(61)
        self.m["lanzar"].assert_not_called()


class EscribirConClaude(unittest.TestCase):
    def test_no_escribe_si_el_cupo_se_acabo_despues_de_arrancar(self):
        # Al arrancar había cupo (la constante en True); ahora la semana va al 97 %.
        with mock.patch.object(E, "ESCRITOR_CLAUDE_DISPONIBLE", True), \
                mock.patch.object(E, "claude_disponible_ahora", return_value=False), \
                mock.patch.object(E, "motivo_cupo_claude", return_value="semana al 97 % (freno en el 85 %)"), \
                mock.patch.object(E, "subprocess") as sp, tempfile.TemporaryDirectory() as tmp:
            rc, salida = E.escribir_con_claude("prompt", "claude/sonnet", tmp, os.path.join(tmp, "log"))
        self.assertEqual(rc, E.CODIGO_FALLO)
        self.assertIn("97", salida)
        sp.Popen.assert_not_called()

    def test_planificar_ya_no_revienta_al_desempaquetar(self):
        # `escribir_con_claude` devuelve (rc, salida); planificar_tarea esperaba tres valores.
        with mock.patch.object(E, "claude_disponible_ahora", return_value=True), \
                mock.patch.object(E, "escribir_con_claude", return_value=(0, "plan")):
            rc, texto, meta = E.planificar_tarea("t", [], "base", "/tmp", "/tmp/plan.log")
        self.assertEqual((rc, texto), (0, "plan"))
        self.assertIsInstance(meta, dict)


class Orquestador(unittest.TestCase):
    """El orquestador pregunta en vivo (antes: `CLAUDE_DISPONIBLE`, una vez al arrancar)."""

    @classmethod
    def setUpClass(cls):
        espec = importlib.util.spec_from_file_location("enjambre_sup1128f", os.path.join(AQUI, "starseed-enjambre.py"))
        cls.O = importlib.util.module_from_spec(espec)
        espec.loader.exec_module(cls.O)

    def _escritor(self, puede):
        falso = mock.Mock()
        falso.claude_disponible_ahora.return_value = puede
        falso.motivo_cupo_claude.return_value = "semana al 97 % (freno en el 85 %)"
        return falso

    def test_asegurar_modelo_claude_sigue_al_freno_en_vivo(self):
        falso = self._escritor(False)
        with mock.patch.object(self.O, "_escritor_claude", falso), mock.patch.object(self.O, "CLAUDE_DISPONIBLE", True):
            self.assertFalse(self.O.asegurar_modelo_opencode("claude/sonnet"))
            falso.claude_disponible_ahora.return_value = True
            self.assertTrue(self.O.asegurar_modelo_opencode("claude/opus"))

    def test_escribir_con_claude_func_no_lanza_con_el_cupo_acabado(self):
        falso = self._escritor(False)
        with mock.patch.object(self.O, "_escritor_claude", falso), mock.patch.object(self.O, "CLAUDE_DISPONIBLE", True):
            rc, salida = self.O.escribir_con_claude_func("prompt", "claude/sonnet", "/tmp", "/tmp/x.log")
        self.assertEqual(rc, 126)
        self.assertIn("97", salida)
        falso.escribir_con_claude.assert_not_called()

    def test_con_el_escritor_viejo_se_comporta_como_antes(self):
        # La copia de scripts/puente (la que se importa cuando el orquestador corre desde el repo) no trae
        # `claude_disponible_ahora`: manda la constante del arranque, como hasta hoy.
        viejo = mock.Mock(spec=["escribir_con_claude", "MODELOS_CLAUDE", "claude_esta_disponible"])
        for constante in (True, False):
            with mock.patch.object(self.O, "_escritor_claude", viejo), \
                    mock.patch.object(self.O, "CLAUDE_DISPONIBLE", constante):
                self.assertIs(self.O.claude_disponible_ahora(), constante)

    def test_si_el_escritor_revienta_no_escribe(self):
        roto = mock.Mock()
        roto.claude_disponible_ahora.side_effect = RuntimeError("roto")
        with mock.patch.object(self.O, "_escritor_claude", roto), mock.patch.object(self.O, "CLAUDE_DISPONIBLE", True):
            self.assertFalse(self.O.claude_disponible_ahora())


if __name__ == "__main__":
    unittest.main()
