# -*- coding: utf-8 -*-
"""(SUP1206B) Cuatro agujeros del orquestador medidos el 06-12.

· MOT1205A llegó a main con un error de tipos: tsc en verde, vitest en rojo, la reparación metió el error y nadie
  volvió a pasar tsc. La CI y la puerta tsc de todas las tareas, en rojo 4 h y media.
· «claude ha vuelto → retomo la tarea» 590 veces en 11 h con Claude frenado por el ritmo de la semana.
· Dos modelos retirados de OpenCode Zen se intentaban en cada tarea: su «Error:» lleva códigos de color.
· Con el disco justo, el mismo aviso de un worktree cada 3 s (329 líneas en 20 min) y progreso.json leído en cada vuelta.
"""
import inspect
import os
import sys
import unittest
from unittest import mock

from test_progreso_irreversible import enjambre

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "puente"))
import revisor_bloqueadas_logica as rev  # noqa: E402

ERROR_TS = "src/lib/metagenesis/conexion.ts(183,13): error TS2322: Type '\"a1\"' is not assignable"
VERDE, ROJO = (0, []), (2, [ERROR_TS])


class TscTrasRepararLasPruebas(unittest.TestCase):
    def correr(self, tsc, vitest=((0, "ok"),)):
        """Corre la puerta con estos veredictos en orden. → (¿se para?, dobles)"""
        dobles = {}
        with mock.patch.multiple(
            enjambre,
            tsc=mock.DEFAULT, vitest=mock.DEFAULT, escribir=mock.DEFAULT, latir=mock.DEFAULT, paso=mock.DEFAULT,
            set_estado=mock.DEFAULT, evento=mock.DEFAULT, limpiar_worktree=mock.DEFAULT,
        ) as dobles:
            dobles["tsc"].side_effect = list(tsc)
            dobles["vitest"].side_effect = list(vitest)
            dobles["escribir"].return_value = (0, "")
            parada = enjambre._parar_si_tsc_tras_reparar("T1", "/wt/T1", "/logs/T1.log", "nvidia/m", 0)
        return parada, dobles

    def test_en_verde_sigue_sin_escribir_nada(self):
        parada, d = self.correr([VERDE])
        self.assertFalse(parada)
        d["escribir"].assert_not_called()
        d["set_estado"].assert_not_called()

    def test_en_rojo_se_repara_una_vez_y_se_repiten_las_pruebas(self):
        parada, d = self.correr([ROJO, VERDE])
        self.assertFalse(parada)
        d["escribir"].assert_called_once()
        self.assertIn(ERROR_TS, d["escribir"].call_args.args[0])
        d["vitest"].assert_called_once()
        d["limpiar_worktree"].assert_not_called()

    def test_si_sigue_en_rojo_no_se_integra(self):
        parada, d = self.correr([ROJO, ROJO])
        self.assertTrue(parada)
        self.assertEqual(d["set_estado"].call_args.kwargs["estado"], "fallo_tsc")
        self.assertIn("1 errores tsc", d["set_estado"].call_args.kwargs["nota"])
        self.assertEqual(d["set_estado"].call_args.kwargs["fallo_lineas"], [ERROR_TS])
        d["limpiar_worktree"].assert_called_once_with("T1", borrar_rama=False)
        self.assertEqual(d["escribir"].call_count, 1)

    def test_si_sigue_en_rojo_anota_modelo_como_fallido(self):
        """Cuando la reparación tsc falla, el modelo se anota en modelos_fallidos para no reintentarlo."""
        with mock.patch.multiple(
            enjambre,
            tsc=mock.DEFAULT, vitest=mock.DEFAULT, escribir=mock.DEFAULT, latir=mock.DEFAULT, paso=mock.DEFAULT,
            set_estado=mock.DEFAULT, evento=mock.DEFAULT, limpiar_worktree=mock.DEFAULT,
            _anotar_fallido=mock.DEFAULT,
        ) as dobles:
            dobles["tsc"].side_effect = [ROJO, ROJO]
            dobles["vitest"].side_effect = [(0, "ok")]
            dobles["escribir"].return_value = (0, "")
            parada = enjambre._parar_si_tsc_tras_reparar("T1", "/wt/T1", "/logs/T1.log", "nvidia/modelo-test", 0)
        self.assertTrue(parada)
        dobles["_anotar_fallido"].assert_called_once_with("T1", "nvidia/modelo-test")

    def test_si_el_arreglo_de_tipos_rompe_las_pruebas_tampoco(self):
        parada, d = self.correr([ROJO, VERDE], vitest=[(1, "FAIL src/a.test.ts")])
        self.assertTrue(parada)
        self.assertEqual(d["set_estado"].call_args.kwargs["estado"], "fallo_tests")
        d["limpiar_worktree"].assert_called_once_with("T1", borrar_rama=False)

    def test_un_tsc_que_no_termino_no_se_repara_y_es_del_medio(self):
        sin_acabar = (134, ["%s (sin memoria): la puerta no da el visto bueno sin un tsc completo" % enjambre.TSC_SIN_TERMINAR])
        parada, d = self.correr([sin_acabar])
        self.assertTrue(parada)
        d["escribir"].assert_not_called()
        self.assertTrue(rev.clase_de_fallo(d["set_estado"].call_args.kwargs["nota"]).startswith("medio:"))

    def test_ejecutar_la_pasa_tras_reparar_y_antes_de_las_puertas_siguientes(self):
        fuente = inspect.getsource(enjambre.ejecutar)
        reparar = fuente.index('"vitest falló → reparación"')
        puerta = fuente.index("_parar_si_tsc_tras_reparar(tid, wt, log, modelo_ok, t0)")
        python = fuente.index("_puerta_python(wt, tid, log)")
        self.assertLess(reparar, puerta)
        self.assertLess(puerta, python)


class QuienHaVueltoDeVerdad(unittest.TestCase):
    def test_claude_y_codex_solo_si_pueden_escribir(self):
        for modelo in ("claude/sonnet", "claude/opus", "codex/gpt-5.6-sol"):
            for puede in (False, True):
                with mock.patch.object(enjambre, "proveedor_disponible_para_escribir", return_value=puede) as d:
                    self.assertIs(enjambre.puede_retomar(modelo), puede, modelo)
                    d.assert_called_once_with(modelo.split("/")[0])

    def test_a_los_demas_los_dice_su_sonda(self):
        with mock.patch.object(enjambre, "proveedor_disponible_para_escribir", side_effect=AssertionError("no toca")):
            for modelo in ("nvidia/z-ai/glm-5.3", "openrouter/x:free", "opencode/big-pickle"):
                self.assertTrue(enjambre.puede_retomar(modelo), modelo)

    def test_la_espera_lo_pregunta_antes_de_dar_por_vuelto(self):
        fuente = inspect.getsource(enjambre.ejecutar)
        espera = fuente[fuente.index("t_esp = time.time()"):fuente.index('"%s ha vuelto → retomo la tarea con %s"')]
        self.assertIn("puede_retomar(m)", espera)


class ModeloRetirado(unittest.TestCase):
    SALIDA = ("ProviderModelNotFoundError: ProviderModelNotFoundError\n"
              "\x1b[91m\x1b[1mError: \x1b[0mModel not found: opencode/glm-5.3-flash-free.\n")

    def test_el_error_en_color_de_opencode_cuenta(self):
        retirar, motivo = enjambre.debe_retirar("opencode/glm-5.3-flash-free", self.SALIDA)
        self.assertTrue(retirar)
        self.assertNotIn("\x1b", motivo)

    def test_la_salida_de_una_herramienta_sigue_sin_contar(self):
        self.assertFalse(enjambre.debe_retirar("llm7/m", "fatal: path 'x' does not exist in 'main'")[0])


class AvisosDeWorktreeConElDiscoJusto(unittest.TestCase):
    def test_el_mismo_aviso_una_vez_por_hora(self):
        with mock.patch.dict(enjambre._AVISOS_WORKTREE, clear=True), mock.patch.object(enjambre, "evento") as ev:
            for t in range(0, 3600, 3):
                enjambre._decir_worktree("SE QUEDA   T9", 1000.0 + t)
            self.assertEqual(ev.call_count, 1)
            enjambre._decir_worktree("no podado T8", 1001.0)
            enjambre._decir_worktree("SE QUEDA   T9", 1000.0 + 3600)
            self.assertEqual([c.args[2] for c in ev.call_args_list],
                             ["worktrees: SE QUEDA   T9", "worktrees: no podado T8", "worktrees: SE QUEDA   T9"])

    def test_libera_como_mucho_una_vez_por_minuto(self):
        with mock.patch.dict(enjambre._ULTIMA_LIBERACION, {"t": 0.0}), \
                mock.patch.object(enjambre, "liberar_worktrees", return_value=["T9"]) as lib:
            for t in range(0, 120, 3):
                enjambre.liberar_por_disco(1000.0 + t)
            self.assertEqual(lib.call_count, 2)
            lib.assert_called_with(min_edad_s=60)


if __name__ == "__main__":
    unittest.main()
