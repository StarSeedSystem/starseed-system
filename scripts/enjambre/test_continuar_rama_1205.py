# -*- coding: utf-8 -*-
"""SIS1205B: una sucesora continúa la rama de su madre y «no disponible» no quema modelos.

Repositorios Git temporales y dobles de los escritores: sin red, sin credenciales y sin
tocar el progreso real."""
import contextlib
import json
import os
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch, MagicMock

from test_progreso_irreversible import enjambre

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "puente"))
import revisor_bloqueadas_logica as L  # noqa: E402


class Base(unittest.TestCase):
    def setUp(self):
        self.temporal = tempfile.TemporaryDirectory()
        self.addCleanup(self.temporal.cleanup)
        d = Path(self.temporal.name)
        self.raiz = d / "repo"
        self.raiz.mkdir()
        self.prog, self.eventos = {}, []
        self.prog_json = d / "progreso.json"
        (d / "cerrojos").mkdir()
        for nombre, valor in (
            ("CERROJOS", str(d / "cerrojos")),
            ("ROOT", str(self.raiz)), ("WT_BASE", str(d / "arboles")), ("LOGS", str(d / "logs")),
            ("OLAS", str(d)), ("PROG", self.prog), ("PROG_JSON", str(self.prog_json)),
            ("TAREAS_POR_ID", {}), ("MIAS", set()),
            ("guardar_prog", lambda p: None),
            ("evento", lambda *a, **k: self.eventos.append(a)),
        ):
            parche = patch.object(enjambre, nombre, valor)
            parche.start()
            self.addCleanup(parche.stop)
        # Mockear cerrojo y LOCK_ESTADO para reponer_modelos
        parche_cerrojo = patch.object(enjambre, "cerrojo", return_value=contextlib.nullcontext())
        parche_cerrojo.start()
        self.addCleanup(parche_cerrojo.stop)
        parche_lock = patch.object(enjambre, "LOCK_ESTADO", MagicMock())
        parche_lock.start()
        self.addCleanup(parche_lock.stop)
        self.git("init", "-q", "-b", "main")
        self.git("config", "user.name", "Prueba local")
        self.git("config", "user.email", "prueba@example.invalid")
        self.commit_en(self.raiz, "comun.txt", "base\n", "inicio")

    def git(self, *args, cwd=None):
        return subprocess.run(["git", *args], cwd=cwd or self.raiz,
                              check=True, capture_output=True, text=True).stdout.strip()

    def commit_en(self, donde, archivo, texto, mensaje):
        (Path(donde) / archivo).write_text(texto)
        self.git("add", archivo, cwd=donde)
        self.git("commit", "-q", "-m", mensaje, cwd=donde)

    def madre_con_trabajo(self, tid="MAL"):
        wt = enjambre.worktree(tid)
        self.commit_en(wt, "trabajo.txt", "934 líneas\n", "salvavidas")
        self.prog[tid] = {"estado": "sustituida",
                          "fallo_lineas": ["AssertionError: esperaba 5 y llegó 4"]}


class HeredarRamaTest(Base):
    def heredar(self, tarea):
        enjambre.TAREAS_POR_ID[tarea["id"]] = tarea
        wt = enjambre.worktree(tarea["id"])
        return wt, enjambre.heredar_rama(tarea["id"], wt)

    def test_la_sucesora_arranca_desde_la_rama_de_la_madre(self):
        self.madre_con_trabajo()
        wt, de = self.heredar({"id": "MAL-d1", "continua_de": "MAL"})
        self.assertEqual(de, "MAL")
        self.assertTrue((Path(wt) / "trabajo.txt").exists())
        self.assertFalse(self.prog["MAL-d1"]["heredada"]["escrita"])
        bloque = enjambre._bloque_continuacion("MAL-d1")
        self.assertIn("CONTINÚA LO HECHO", bloque)
        self.assertIn("AssertionError: esperaba 5 y llegó 4", bloque)

    def test_cadena_vieja_sin_campo_busca_la_abuela_con_trabajo(self):
        self.madre_con_trabajo()
        enjambre.worktree("MAL-d1")
        self.prog["MAL-d1"] = {"estado": "sustituida"}
        wt, de = self.heredar({"id": "MAL-d1-d1"})
        self.assertEqual(de, "MAL")
        self.assertTrue((Path(wt) / "trabajo.txt").exists())

    def test_la_parte_dos_y_quien_solo_depende_no_heredan(self):
        self.madre_con_trabajo()
        _, de = self.heredar({"id": "MAL-d2", "revisor": {"origen": "MAL"}})
        self.assertIsNone(de)
        _, de = self.heredar({"id": "MALb", "depende": ["MAL"]})
        self.assertIsNone(de)

    def test_no_pisa_trabajo_propio(self):
        self.madre_con_trabajo()
        wt = enjambre.worktree("MALb")
        self.commit_en(wt, "mio.txt", "propio\n", "mío")
        enjambre.TAREAS_POR_ID["MALb"] = {"id": "MALb", "continua_de": "MAL"}
        self.assertIsNone(enjambre.heredar_rama("MALb", wt))
        self.assertTrue((Path(wt) / "mio.txt").exists())

    def test_lineas_de_fallo_exactas(self):
        salida = "ruido\n ✓ bien\n × suma mal\nAssertionError: 4 != 5\nsrc/a.ts(3,1): error TS2322: x\n"
        self.assertEqual(enjambre.lineas_de_fallo(salida), [
            "× suma mal", "AssertionError: 4 != 5", "src/a.ts(3,1): error TS2322: x"])


class NoDisponibleTest(unittest.TestCase):
    def test_casos_que_no_cuentan(self):
        for rc, salida, seg in ((126, "sin sesión", 300), (0, "", 4), (1, "  \n", 19),
                                (1, "Not logged in · Please run /login", 8),
                                (1, "Error: HTTP 401 Unauthorized", 30),
                                (1, "API error: 429 Too Many Requests", 90)):
            self.assertTrue(enjambre.no_disponible(rc, salida, seg), (rc, salida, seg))

    def test_un_intento_de_verdad_si_cuenta(self):
        self.assertFalse(enjambre.no_disponible(0, "He leído los archivos y no cambio nada.", 200))
        self.assertFalse(enjambre.no_disponible(0, "", 900))

    def test_fijada_a_un_modelo_no_disponible_usa_el_siguiente_capaz(self):
        base = ["nim/nemotron", "claude/sonnet", "xkiro/minimax"]
        orden, pedido = enjambre.orden_si_fijado_no_disponible(
            base, "codex/gpt-5.6-sol", lambda m: not m.startswith("codex/"))
        self.assertIsNone(pedido)
        self.assertEqual(orden, ["claude/sonnet", "nim/nemotron", "xkiro/minimax"])
        orden, pedido = enjambre.orden_si_fijado_no_disponible(base, "claude/sonnet", lambda m: True)
        self.assertEqual((orden, pedido), (base, "claude/sonnet"))


class ReponerModelosTest(Base):
    def foto(self):
        return {
            "A": {"estado": "sin_cambios", "intentos_auto": 10,
                  "modelos_fallidos": ["codex/gpt-5.6-sol", "claude/sonnet", "nim/nemotron"]},
            "B": {"estado": "commit", "modelos_fallidos": ["claude/opus"]},
            "C": {"estado": "pendiente", "modelos_fallidos": ["nim/nemotron"]},
        }

    def test_repone_solo_las_pendientes_y_solo_lo_que_volvio(self):
        self.prog_json.write_text(json.dumps(self.foto()))
        n = enjambre.reponer_modelos({"claude", "codex"})
        disco = json.loads(self.prog_json.read_text())
        self.assertEqual(n, 1)
        self.assertEqual(disco["A"]["modelos_fallidos"], ["nim/nemotron"])
        self.assertEqual(disco["A"]["modelo_siguiente"], "codex/gpt-5.6-sol")
        self.assertEqual(disco["A"]["intentos_auto"], 8)
        self.assertEqual(disco["B"]["modelos_fallidos"], ["claude/opus"])
        self.assertEqual(self.prog["A"]["modelos_fallidos"], ["nim/nemotron"])

    def test_al_volver_un_proveedor_se_repone_una_sola_vez(self):
        self.prog_json.write_text(json.dumps(self.foto()))
        vivo = {"claude": False}
        mirar = lambda p: vivo.get(p, False)
        self.assertEqual(enjambre.vigilar_vuelta(mirar), 0)
        vivo["claude"] = True
        self.assertEqual(enjambre.vigilar_vuelta(mirar), 1)
        self.assertEqual(enjambre.vigilar_vuelta(mirar), 0)

    def test_progreso_ilegible_no_se_pisa(self):
        self.prog_json.write_text('{"A": ')
        self.assertEqual(enjambre.reponer_modelos({"claude"}), 0)
        self.assertEqual(self.prog_json.read_text(), '{"A": ')


class RevisorTest(unittest.TestCase):
    def test_generaciones(self):
        for tid, n in (("MAL1201A", 0), ("MAL1201A-d1", 1), ("MAL1201A-d1-d1", 2),
                       ("MAL1201A-d1-d1b", 3), ("MAL1201A-d1-d1c", 4), ("VID1130Fb", 1)):
            self.assertEqual(L.generacion(tid), n, tid)

    def test_a_la_tercera_se_aparta_para_un_escritor_capaz(self):
        self.assertFalse(L.rescate_agotado("MAL1201A-d1-d1"))
        self.assertTrue(L.rescate_agotado("MAL1201A-d1-d1b"))
        marcas = L.rescates_agotados({"MAL1201A-d1-d1b": {"estado": "sin_cambios"}})
        self.assertTrue(marcas["MAL1201A-d1-d1b"]["alta_capacidad"])
        self.assertIn("generaci", marcas["MAL1201A-d1-d1b"]["nota"])

    def decidir(self, tid, entrada):
        tarea = {"id": tid, "titulo": "t", "prompt": "p", "archivos": ["a.ts", "b.ts"]}
        entrada = dict({"estado": "fallo_tests", "intentos_auto": 5, "t": "2026-12-05 00:00:00"}, **entrada)
        r = L.decidir({"tareas": {tid: tarea}, "colas": {"cola-x": [tid]}, "progreso": {tid: entrada},
                       "fallos": {tid: [{"texto": "vitest sigue fallando"}] * 3},
                       "memoria": {"aprendizaje": {}}, "ahora": 1796500000.0, "codex_ok": False})
        return [a["accion"] for a in r["acciones"] if a["tid"] == tid]

    def test_con_trabajo_en_la_rama_no_se_parte(self):
        for entrada in ({"trabajo_en_rama": True}, {"nota": "vitest falla (rama ola/X1 conservada)"},
                        {"nota": "vitest falla (rama conservada)"}):
            acciones = self.decidir("X1", entrada)
            self.assertTrue(acciones, entrada)
            self.assertNotIn("dividir", acciones, entrada)

    def test_en_la_segunda_generacion_no_se_parte(self):
        self.assertNotIn("dividir", self.decidir("X1-d1-d1", {}))

    def test_la_primera_parte_continua_a_la_madre(self):
        partes = L.partes_de({"id": "X1", "archivos": ["a", "b"], "prompt": "p"}, "m")
        self.assertEqual(partes[0].get("continua_de"), "X1")
        self.assertNotIn("continua_de", partes[1])


if __name__ == "__main__":
    unittest.main()