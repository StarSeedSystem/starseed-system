#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Pruebas del nivelador de potencia de Claude (NIV1222A)."""
import importlib.util
import json
import os
import subprocess
import sys
import tempfile
import unittest
from datetime import datetime, timedelta, timezone
from unittest import mock

AQUI = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, AQUI)
import alta_capacidad_nube_logica as CARRIL  # noqa: E402
import enrutador_directores as ENRUTADOR  # noqa: E402
import equipo_claude  # noqa: E402
import escalada_logica as ESCALADA  # noqa: E402
import motores_director as MOTORES  # noqa: E402
import nivelador_claude as N  # noqa: E402
import opus_director  # noqa: E402
import revision_opus  # noqa: E402

spec = importlib.util.spec_from_file_location(
    "escritor_niv", os.path.join(AQUI, "..", "enjambre", "escritor_claude_plan.py"))
ESCRITOR = importlib.util.module_from_spec(spec)
spec.loader.exec_module(ESCRITOR)

AHORA = datetime(2026, 12, 22, 12, 0, tzinfo=timezone.utc)
FLOTA = ["nim/kimi-k3", "xkiro/minimax-m3", "claude/sonnet", "claude/opus"]


def nivel(n, **modelos):
    return N.ajustes_de({"nivel": n, "modelos": modelos})


def lectura(semana, sesion):
    return {"lecturas": [{"t": AHORA.isoformat(), "semana_pct": semana, "sesion_pct": sesion,
                          "semana_reinicio": (AHORA + timedelta(days=4)).isoformat(),
                          "sesion_reinicio": (AHORA + timedelta(hours=3)).isoformat()}]}


class ConNivel(unittest.TestCase):
    def setUp(self):
        self.dir = tempfile.TemporaryDirectory()
        self.addCleanup(self.dir.cleanup)
        self.ruta = os.path.join(self.dir.name, "nivel.json")
        p = mock.patch.dict(os.environ, {"STARSEED_NIVELADOR_CLAUDE": self.ruta})
        p.start()
        self.addCleanup(p.stop)


class Estado(ConNivel):
    def test_sin_archivo_todo_sigue_como_antes(self):
        self.assertIsNone(N.ajustes())
        self.assertEqual(N.anteponer_claude(FLOTA, {}, None), FLOTA)
        self.assertEqual(equipo_claude.topes(self.dir.name), equipo_claude.TOPE_DIA)
        self.assertEqual(revision_opus.cada_s(), revision_opus.CADA_S)

    def test_poner_guarda_y_no_caduca(self):
        N.poner("Máximo", por="Maggasukha", ahora=0)
        self.assertEqual(N.ajustes()["id"], "maximo")
        N.elegir_modelo("interfaz", "fable")
        N.poner("alto")
        self.assertEqual(N.ajustes()["modelos"], {"interfaz": "fable"})
        N.elegir_modelo("interfaz", "auto")
        self.assertEqual(N.ajustes()["modelos"], {})

    def test_valores_desconocidos_no_tocan_el_archivo(self):
        for hacer in (lambda: N.poner("turbo"), lambda: N.elegir_modelo("interfaz", "gpt"),
                      lambda: N.elegir_modelo("nadie", "opus")):
            with self.assertRaises(ValueError):
                hacer()
        self.assertFalse(os.path.exists(self.ruta))

    def test_un_archivo_roto_no_tumba_nada(self):
        for texto in ("{", "[]", '{"nivel": "x"}', '{"nivel": "alto", "modelos": {"interfaz": "gpt"}}'):
            with open(self.ruta, "w") as f:
                f.write(texto)
            self.assertEqual((N.ajustes() or {}).get("modelos", {}), {})

    def test_en_pruebas_no_se_lee_el_nivel_de_la_maquina(self):
        with mock.patch.dict(os.environ):
            os.environ.pop("STARSEED_NIVELADOR_CLAUDE")
            with mock.patch.dict(sys.modules, {"pytest": mock.Mock()}):
                self.assertIsNone(N.ruta_estado())

    def test_la_orden_de_terminal(self):
        env = dict(os.environ, PATH="/usr/bin:/bin", HOME=self.dir.name)
        orden = [sys.executable, os.path.join(AQUI, "nivelador_claude.py")]
        self.assertEqual(subprocess.run(orden + ["poner", "maximo"], env=env, capture_output=True).returncode, 0)
        r = subprocess.run(orden + ["estado", "--json"], env=env, capture_output=True, text=True)
        self.assertEqual(json.loads(r.stdout)["nivel"], "maximo")
        self.assertEqual(subprocess.run(orden + ["poner", "x"], env=env, capture_output=True).returncode, 2)


class Cupo(unittest.TestCase):
    def test_al_maximo_solo_frena_el_limite_de_verdad(self):
        m = nivel("maximo")
        self.assertTrue(ESCRITOR.veredicto_cupo(lectura(99, 97), AHORA, None, m)[0])
        self.assertFalse(ESCRITOR.veredicto_cupo(lectura(100, 10), AHORA, None, m)[0])
        self.assertFalse(ESCRITOR.veredicto_cupo(lectura(80, 100), AHORA, None, m)[0])

    def test_la_misma_lectura_frena_sin_nivelador_y_en_equilibrado(self):
        self.assertFalse(ESCRITOR.veredicto_cupo(lectura(78, 24), AHORA)[0])
        self.assertFalse(ESCRITOR.veredicto_cupo(lectura(78, 24), AHORA, None, nivel("equilibrado"))[0])
        self.assertTrue(ESCRITOR.veredicto_cupo(lectura(78, 24), AHORA, None, nivel("alto"))[0])

    def test_apagado_no_trabaja_ni_con_el_plan_entero(self):
        self.assertFalse(ESCRITOR.veredicto_cupo(lectura(0, 0), AHORA, None, nivel("apagado"))[0])

    def test_el_limite_que_dice_claude_frena_el_maximo_y_se_levanta_al_reiniciar(self):
        datos = lectura(80, 100)
        self.assertFalse(ESCRITOR.veredicto_cupo(datos, AHORA, None, nivel("maximo"))[0])
        self.assertTrue(ESCRITOR.veredicto_cupo(datos, AHORA + timedelta(hours=4), None, nivel("maximo"))[0])


class Reparto(unittest.TestCase):
    def test_especialista_y_modelo_por_tarea(self):
        casos = [
            (["src/ai/astraura/mesh/sync.ts"], "malla", "opus"),
            (["supabase/migrations/1.sql"], "seguridad", "opus"),
            (["native/android/App.kt"], "nativo", "opus"),
            (["scripts/puente/x.py"], "orquestacion", "opus"),
            (["src/components/dock/boton.tsx"], "interfaz", "sonnet"),
            (["docs/guia.md"], "documentos", "haiku"),
            (["src/lib/fechas.ts"], "general", "sonnet"),
            ([], "general", "sonnet"),
        ]
        for archivos, especialista, modelo in casos:
            t = {"archivos": archivos}
            self.assertEqual(N.especialista_para(t)["id"], especialista, archivos)
            self.assertEqual(N.modelo_para(t), modelo, archivos)

    def test_lo_complejo_o_ya_fallado_sube_a_opus(self):
        self.assertEqual(N.modelo_para({"archivos": ["a.tsx", "b.tsx", "c.tsx"]}), "opus")
        self.assertEqual(N.modelo_para({"archivos": ["a.tsx"], "capacidad": "alta"}), "opus")
        self.assertEqual(N.modelo_para({"archivos": ["a.md"]}, None, ["claude/haiku"]), "opus")

    def test_lo_elegido_a_mano_manda(self):
        t = {"archivos": ["a.tsx", "b.tsx", "c.tsx"]}
        self.assertEqual(N.modelo_para(t, nivel("maximo", interfaz="fable")), "fable")

    def test_orden_por_nivel(self):
        simple, dificil = {"archivos": ["src/a.tsx"]}, {"archivos": ["a.tsx", "b.tsx", "c.tsx"]}
        self.assertEqual(N.anteponer_claude(FLOTA, simple, nivel("maximo"))[:3],
                         ["claude/sonnet", "claude/opus", "nim/kimi-k3"])
        self.assertEqual(N.anteponer_claude(FLOTA, simple, nivel("alto")), FLOTA)
        self.assertEqual(N.anteponer_claude(FLOTA, dificil, nivel("alto"))[0], "claude/opus")
        self.assertEqual(N.anteponer_claude(FLOTA, dificil, nivel("equilibrado")), FLOTA)
        self.assertEqual(N.anteponer_claude(FLOTA, simple, nivel("apagado")), FLOTA[:2])

    def test_no_repite_modelos_ni_antepone_el_que_ya_fallo(self):
        o = N.anteponer_claude(FLOTA, {"archivos": ["a.tsx"]}, nivel("maximo"), ["claude/opus"])
        self.assertEqual(o[0], "nim/kimi-k3")
        self.assertEqual(sorted(o), sorted(FLOTA))


class Ordenes(ConNivel):
    def test_toda_orden_automatica_va_sin_los_conectores_de_la_cuenta(self):
        ordenes = [
            ESCRITOR.orden_claude_escribir("p", "/tmp", 10, "opus", "malla"),
            ESCRITOR.orden_claude_plan("p", "/tmp"),
            equipo_claude.orden(next(iter(equipo_claude.POR_ID)), "p"),
            MOTORES.orden_claude("p"),
        ]
        with mock.patch.object(opus_director, "ejecutable", return_value="claude"):
            ordenes.append(opus_director._orden({}, "p"))
        for o in ordenes:
            self.assertIn("--strict-mcp-config", o)
            self.assertIn(o[o.index("--model") + 1], N.MODELOS.values())

    def test_el_escritor_lleva_ficha_y_esfuerzo(self):
        o = ESCRITOR.orden_claude_escribir("p", "/tmp", 10, "opus", "malla")
        self.assertEqual(o[o.index("--effort") + 1], "high")
        self.assertEqual(o[o.index("--append-system-prompt") + 1], N.POR_ID["malla"]["ficha"])


class Conexiones(ConNivel):
    def test_topes_y_cadencia_siguen_el_nivel(self):
        N.poner("maximo")
        self.assertGreater(equipo_claude.topes(self.dir.name)["opus"], equipo_claude.TOPE_DIA["opus"])
        self.assertGreater(opus_director.topes()[0], opus_director.TOPE_DIA)
        self.assertEqual(revision_opus.cada_s(), 3600)
        N.poner("apagado")
        self.assertEqual(set(equipo_claude.topes(self.dir.name).values()), {0})
        self.assertIn("tope", opus_director._rebasado({}, 0))

    def test_presidente(self):
        self.assertEqual(MOTORES.orden_proveedores_presidente()[0], "hermes")
        N.poner("maximo")
        self.assertEqual(MOTORES.orden_proveedores_presidente()[0], "claude")
        self.assertEqual(sorted(MOTORES.orden_proveedores_presidente()), ["agy", "chatgpt", "claude", "hermes"])
        self.assertEqual(MOTORES.modelo_presidente(False), MOTORES.MODELO_DIRECTOR)

    def test_enrutador(self):
        med = {"ok": True, "ventanas": [{"id": "semana", "usado_pct": 93, "reinicia": "2099-01-01T00:00:00Z"}]}
        ver = lambda: ENRUTADOR._evaluar_claude(med, {}, {}, True, AHORA.timestamp())  # noqa: E731
        self.assertFalse(ver()["disponible"])
        N.poner("maximo")
        self.assertTrue(ver()["disponible"])
        N.poner("apagado")
        self.assertEqual(ver()["estado"], "apagado")

    def test_escalera_suma_claude_tras_lo_gratuito_y_antes_de_lo_de_pago(self):
        self.assertEqual(ESCALADA.niveles_de({}, claude_n=2)[:4], ("libre", "libre", "claude", "claude"))
        self.assertEqual(ESCALADA.niveles_de({}), ESCALADA.NIVELES)
        paso = ESCALADA.siguiente_paso({"estado": "fallo_tests", "intentos_auto": 2}, {}, {}, "2026-12-22", [],
                                       claude_n=2)
        self.assertEqual((paso["estado"], paso["modelo"]), ("pendiente", "claude/opus"))

    def test_carril_de_nube_con_el_plan(self):
        vencido = {"vence": "2026-11-05T07:59:00+00:00", "restante_usd": 0}
        self.assertFalse(CARRIL.cupo_nube(vencido, AHORA.timestamp(), 0)[0])
        self.assertTrue(CARRIL.cupo_nube(vencido, AHORA.timestamp(), 5, max_vivas=6, plan=True)[0])
        self.assertFalse(CARRIL.cupo_nube(vencido, AHORA.timestamp(), 6, max_vivas=6, plan=True)[0])


if __name__ == "__main__":
    unittest.main()
