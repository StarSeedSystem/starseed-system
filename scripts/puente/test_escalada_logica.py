#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Tests de la escalada de reintentos. Módulo puro sin I/O."""

import unittest
import escalada_logica
import escalada_logica as E
from datetime import datetime
from escalada_logica import (
    siguiente_paso,
    aplicar,
    contar_gasto,
    en_asuntos,
    ESTADOS_RECUPERABLES,
)


class SinNingunProveedor(unittest.TestCase):
    """(SUP1206D) Ningún escritor con cupo: la tarea espera una hora y no sube la escalera."""

    def paso(self, ahora, **campos):
        entrada = {"estado": "fallo", "nota": "ningún proveedor respondió (todos caídos)", "t": "2026-12-06 12:00:00"}
        entrada.update(campos)
        return siguiente_paso(entrada, {}, {"escalada": {"niveles": ["libre"] * 8}}, "2026-12-06", [], ahora)

    def test_recien_caida_no_se_reabre(self):
        for ahora in ("2026-12-06 12:00:00", "2026-12-06 12:00:10", "2026-12-06 12:59:59"):
            self.assertIsNone(self.paso(ahora), ahora)

    def test_a_la_hora_vuelve_sin_contar_intento(self):
        p = self.paso("2026-12-06 13:00:00")
        self.assertEqual((p["estado"], p["no_cuenta"]), ("pendiente", True))

    def test_nunca_acaba_en_requiere_una_persona(self):
        p = self.paso("2026-12-06 18:00:00", intentos_auto=8, reintentos_medio=6)
        self.assertEqual((p["estado"], p["no_cuenta"]), ("pendiente", True))

    def test_aplicar_no_sube_sus_intentos(self):
        prog = {"T1": {"estado": "fallo", "nota": "ningún proveedor respondió (todos caídos)", "t": "2026-12-06 12:00:00",
                       "intentos_auto": 7, "reintentos_medio": 6}}
        nuevo = aplicar(prog, "T1", self.paso("2026-12-06 13:30:00", intentos_auto=7, reintentos_medio=6), "2026-12-06 13:30:00")
        self.assertEqual(nuevo["T1"]["estado"], "pendiente")
        self.assertEqual((nuevo["T1"]["intentos_auto"], nuevo["T1"]["reintentos_medio"]), (7, 6))

    def test_cada_caida_es_un_peldano_nuevo_para_el_vigilante(self):
        """(SUP1206F) Sin contador que suba, la misma clave dejaba la tarea caída sin reabrir hasta la otra tanda."""
        import vigilante_logica as VL
        claves = []
        for cayo, ahora in (("12:00:00", "13:30:00"), ("13:31:00", "14:40:00")):
            e = {"estado": "fallo", "nota": "ningún proveedor respondió (todos caídos)", "t": "2026-12-06 " + cayo,
                 "intentos_auto": 7, "reintentos_medio": 6}
            ahora = "2026-12-06 " + ahora
            claves.append(VL.clave_reapertura(aplicar({"T1": e}, "T1", self.paso(ahora, **e), ahora)["T1"]))
        self.assertNotEqual(*claves)
        # Un fallo de verdad vuelve a la clave de siempre, aunque antes hubiera una caída.
        e = {"estado": "fallo_tsc", "nota": "3 errores tsc", "t": "2026-12-06 15:00:00", "caida": "2026-12-06 13:31:00"}
        real = aplicar({"T1": e}, "T1", self.paso("2026-12-06 15:05:00", **e), "2026-12-06 15:05:00")["T1"]
        self.assertEqual(VL.clave_reapertura(real).count("|"), 2)

    def test_un_fallo_de_la_tarea_sigue_subiendo_la_escalera(self):
        p = self.paso("2026-12-06 12:00:10", estado="fallo_tsc", nota="3 errores tsc", intentos_auto=8)
        self.assertEqual(p["estado"], "bloqueante")

    def test_sin_hora_clara_no_se_queda_esperando(self):
        for t in (None, "", "ayer"):
            self.assertEqual(self.paso("2026-12-06 12:00:10", t=t)["estado"], "pendiente", t)
        self.assertFalse(E.espera_a_un_proveedor({"nota": "ningún proveedor respondió (x)", "t": "2026-12-06 12:00:00"}, None))


class TestEscaladaLogica(unittest.TestCase):
    """Pruebas de la escalera de reintentos automáticos."""

    def setUp(self):
        """Configuración común para cada test."""
        self.config_escalada_activa = {
            "escalada": {
                "activa": True,
                "tope_haiku_dia": 20,
                "tope_sonnet_dia": 5,
            }
        }
        self.config_escalada_inactiva = {
            "escalada": {
                "activa": False,
                "tope_haiku_dia": 20,
                "tope_sonnet_dia": 5,
            }
        }
        self.modelos_anthropic = ["claude-haiku-4-5", "claude-sonnet-4"]
        self.hoy = "2026-09-13"
        self.ahora = "2026-09-13 14:30:00"
        self.gasto_vacío = {"fecha": self.hoy, "haiku": 0, "sonnet": 0}

    def test_estado_no_recuperable_devuelve_none(self):
        """Una tarea en estado commit no se reintenta."""
        entrada = {"estado": "commit", "id": "test1"}
        resultado = siguiente_paso(
            entrada,
            self.gasto_vacío,
            self.config_escalada_activa,
            self.hoy,
            self.modelos_anthropic,
            self.ahora,
        )
        self.assertIsNone(resultado)

    def test_entrada_no_diccionario_devuelve_none(self):
        """Una entrada inválida devuelve None."""
        resultado = siguiente_paso(
            "no es dict",
            self.gasto_vacío,
            self.config_escalada_activa,
            self.hoy,
            self.modelos_anthropic,
            self.ahora,
        )
        self.assertIsNone(resultado)

    def test_primer_reintento_libre(self):
        """El primer reintento automático (n=1) es nivel libre."""
        entrada = {"estado": "sin_cambios", "intentos_auto": 0, "modelo": "apinex/free/sparky"}
        paso = siguiente_paso(
            entrada,
            self.gasto_vacío,
            self.config_escalada_activa,
            self.hoy,
            self.modelos_anthropic,
            self.ahora,
        )
        self.assertEqual(paso["estado"], "pendiente")
        self.assertIsNone(paso["modelo"])
        self.assertIsNone(paso["cuenta"])
        self.assertIn("gratuito", paso["motivo"])

    def test_segundo_reintento_libre(self):
        """El segundo reintento automático (n=2) es nivel libre."""
        entrada = {"estado": "fallo", "intentos_auto": 1, "modelo": "xkiro/qwen"}
        paso = siguiente_paso(
            entrada,
            self.gasto_vacío,
            self.config_escalada_activa,
            self.hoy,
            self.modelos_anthropic,
            self.ahora,
        )
        self.assertEqual(paso["estado"], "pendiente")
        self.assertIsNone(paso["modelo"])
        self.assertIn("gratuito", paso["motivo"])

    def test_tercer_reintento_haiku(self):
        """El tercer reintento automático (n=2 → nivel 2) es haiku."""
        entrada = {"estado": "fallo_tsc", "intentos_auto": 2, "modelo": "aihubmix/free"}
        paso = siguiente_paso(
            entrada,
            self.gasto_vacío,
            self.config_escalada_activa,
            self.hoy,
            self.modelos_anthropic,
            self.ahora,
        )
        self.assertEqual(paso["estado"], "pendiente")
        self.assertEqual(paso["cuenta"], "haiku")
        self.assertIn("haiku", paso["modelo"])

    def test_cuarto_reintento_haiku(self):
        """El cuarto reintento automático (n=3 → nivel 3) es haiku."""
        entrada = {"estado": "conflicto", "intentos_auto": 3, "modelo": "tokenrouter/free"}
        paso = siguiente_paso(
            entrada,
            self.gasto_vacío,
            self.config_escalada_activa,
            self.hoy,
            self.modelos_anthropic,
            self.ahora,
        )
        self.assertEqual(paso["estado"], "pendiente")
        self.assertEqual(paso["cuenta"], "haiku")

    def test_quinto_reintento_sonnet(self):
        """El quinto reintento automático (n=4 → nivel 4) es sonnet."""
        entrada = {"estado": "interrumpida", "intentos_auto": 4, "modelo": "nimapi/deepseek"}
        paso = siguiente_paso(
            entrada,
            self.gasto_vacío,
            self.config_escalada_activa,
            self.hoy,
            self.modelos_anthropic,
            self.ahora,
        )
        self.assertEqual(paso["estado"], "pendiente")
        self.assertEqual(paso["cuenta"], "sonnet")
        self.assertIn("sonnet", paso["modelo"])

    def test_sexto_reintento_bloqueante(self):
        """El sexto intento (n=5 → nivel 5) agota la escalera."""
        entrada = {"estado": "sin_cambios", "intentos_auto": 5, "modelo": "xkiro/qwen"}
        paso = siguiente_paso(
            entrada,
            self.gasto_vacío,
            self.config_escalada_activa,
            self.hoy,
            self.modelos_anthropic,
            self.ahora,
        )
        self.assertEqual(paso["estado"], "bloqueante")
        self.assertIsNone(paso["modelo"])
        self.assertIn("escalada agotada", paso["motivo"])

    def test_escalada_desactivada_devuelve_bloqueante(self):
        """Sin escalada activa, pasa directamente a bloqueante."""
        entrada = {"estado": "fallo", "intentos_auto": 2, "modelo": "free"}
        paso = siguiente_paso(
            entrada,
            self.gasto_vacío,
            self.config_escalada_inactiva,
            self.hoy,
            self.modelos_anthropic,
            self.ahora,
        )
        self.assertEqual(paso["estado"], "bloqueante")
        self.assertIn("desactivada", paso["motivo"])

    def test_sin_modelos_anthropic_bloqueante(self):
        """Sin modelos Anthropic disponibles, resultado bloqueante."""
        entrada = {"estado": "fallo_tests", "intentos_auto": 2, "modelo": "free"}
        paso = siguiente_paso(
            entrada,
            self.gasto_vacío,
            self.config_escalada_activa,
            self.hoy,
            [],  # Sin modelos
            self.ahora,
        )
        self.assertEqual(paso["estado"], "bloqueante")
        self.assertIn("sin proveedor", paso["motivo"])

    def test_tope_haiku_alcanzado_salta_a_sonnet(self):
        """Con cuota de haiku agotada y sonnet disponible, salta a sonnet."""
        gasto = {"fecha": self.hoy, "haiku": 20, "sonnet": 0}  # haiku al tope
        entrada = {"estado": "fallo", "intentos_auto": 2, "modelo": "free"}
        paso = siguiente_paso(
            entrada,
            gasto,
            self.config_escalada_activa,
            self.hoy,
            self.modelos_anthropic,
            self.ahora,
        )
        self.assertEqual(paso["estado"], "pendiente")
        self.assertEqual(paso["cuenta"], "sonnet")

    def test_topes_ambos_bloqueante(self):
        """Con cuotas de haiku Y sonnet agotadas, resultado bloqueante."""
        gasto = {"fecha": self.hoy, "haiku": 20, "sonnet": 5}
        entrada = {"estado": "sin_cambios", "intentos_auto": 2, "modelo": "free"}
        paso = siguiente_paso(
            entrada,
            gasto,
            self.config_escalada_activa,
            self.hoy,
            self.modelos_anthropic,
            self.ahora,
        )
        self.assertEqual(paso["estado"], "bloqueante")
        self.assertIn("tope diario", paso["motivo"])

    def test_sonnet_en_nivel_sonnet(self):
        """Cuando se alcanza el nivel sonnet, lo usa si hay cuota."""
        gasto = {"fecha": self.hoy, "haiku": 25, "sonnet": 2}
        entrada = {"estado": "fallo", "intentos_auto": 4, "modelo": "free"}
        paso = siguiente_paso(
            entrada,
            gasto,
            self.config_escalada_activa,
            self.hoy,
            self.modelos_anthropic,
            self.ahora,
        )
        self.assertEqual(paso["estado"], "pendiente")
        self.assertEqual(paso["cuenta"], "sonnet")

    def test_sonnet_sin_cuota_bloqueante(self):
        """En nivel sonnet sin cuota, devuelve bloqueante."""
        gasto = {"fecha": self.hoy, "haiku": 25, "sonnet": 5}
        entrada = {"estado": "fallo_tsc", "intentos_auto": 4, "modelo": "free"}
        paso = siguiente_paso(
            entrada,
            gasto,
            self.config_escalada_activa,
            self.hoy,
            self.modelos_anthropic,
            self.ahora,
        )
        self.assertEqual(paso["estado"], "bloqueante")
        self.assertIn("sonnet", paso["motivo"])

    def test_aplicar_no_muta_original(self):
        """aplicar() devuelve una copia, no modifica el original."""
        progreso = {"tarea1": {"estado": "sin_cambios", "intentos_auto": 0, "modelo": "free"}}
        paso = {
            "estado": "pendiente",
            "modelo": None,
            "cuenta": None,
            "motivo": "reintento gratuito 1/2",
        }
        nuevo = aplicar(progreso, "tarea1", paso, self.ahora)

        # Original debe estar intacto
        self.assertEqual(progreso["tarea1"]["estado"], "sin_cambios")
        self.assertEqual(progreso["tarea1"]["intentos_auto"], 0)

        # Nuevo debe tener los cambios
        self.assertEqual(nuevo["tarea1"]["estado"], "pendiente")
        self.assertEqual(nuevo["tarea1"]["intentos_auto"], 1)
        self.assertIn("director:", nuevo["tarea1"]["nota"])

    def test_aplicar_modelo_siguiente(self):
        """aplicar() pone modelo_siguiente si el paso tiene modelo."""
        progreso = {"t1": {"estado": "fallo", "intentos_auto": 0}}
        paso = {
            "estado": "pendiente",
            "modelo": "anthropic/claude-haiku-4-5",
            "cuenta": "haiku",
            "motivo": "escalada a haiku",
        }
        nuevo = aplicar(progreso, "t1", paso, self.ahora)
        self.assertEqual(nuevo["t1"]["modelo_siguiente"], "anthropic/claude-haiku-4-5")

    def test_aplicar_sin_modelo_elimina_modelo_siguiente(self):
        """Si paso["modelo"] es None, se quita modelo_siguiente si existe."""
        progreso = {"t1": {"estado": "fallo", "intentos_auto": 0, "modelo_siguiente": "old"}}
        paso = {
            "estado": "pendiente",
            "modelo": None,
            "cuenta": None,
            "motivo": "reintento gratuito",
        }
        nuevo = aplicar(progreso, "t1", paso, self.ahora)
        self.assertNotIn("modelo_siguiente", nuevo["t1"])

    def test_aplicar_bloqueante_no_incrementa_intentos_auto(self):
        """Si paso["estado"] es bloqueante, no incrementar intentos_auto."""
        progreso = {"t1": {"estado": "sin_cambios", "intentos_auto": 5}}
        paso = {
            "estado": "bloqueante",
            "modelo": None,
            "cuenta": None,
            "motivo": "escalada agotada",
        }
        nuevo = aplicar(progreso, "t1", paso, self.ahora)
        # Se incrementaría a 6, pero se decrementa de vuelta a 5
        self.assertEqual(nuevo["t1"]["intentos_auto"], 5)

    def test_contar_gasto_reinicia_con_fecha_nueva(self):
        """contar_gasto reinicia cuando la fecha no coincide."""
        gasto_viejo = {"fecha": "2026-09-12", "haiku": 10, "sonnet": 2}
        paso = {"cuenta": "haiku"}
        nuevo = contar_gasto(gasto_viejo, paso, self.hoy)

        self.assertEqual(nuevo["fecha"], self.hoy)
        self.assertEqual(nuevo["haiku"], 1)
        self.assertEqual(nuevo["sonnet"], 0)

    def test_contar_gasto_suma_en_fecha_igual(self):
        """contar_gasto suma al contador si la fecha coincide."""
        gasto = {"fecha": self.hoy, "haiku": 3, "sonnet": 1}
        paso = {"cuenta": "haiku"}
        nuevo = contar_gasto(gasto, paso, self.hoy)

        self.assertEqual(nuevo["fecha"], self.hoy)
        self.assertEqual(nuevo["haiku"], 4)
        self.assertEqual(nuevo["sonnet"], 1)

    def test_contar_gasto_suma_sonnet(self):
        """contar_gasto suma correctamente a sonnet."""
        gasto = {"fecha": self.hoy, "haiku": 5, "sonnet": 0}
        paso = {"cuenta": "sonnet"}
        nuevo = contar_gasto(gasto, paso, self.hoy)

        self.assertEqual(nuevo["sonnet"], 1)
        self.assertEqual(nuevo["haiku"], 5)

    def test_contar_gasto_sin_cuenta(self):
        """contar_gasto no suma nada si paso sin cuenta."""
        gasto = {"fecha": self.hoy, "haiku": 2, "sonnet": 1}
        paso = {"cuenta": None}
        nuevo = contar_gasto(gasto, paso, self.hoy)

        self.assertEqual(nuevo["haiku"], 2)
        self.assertEqual(nuevo["sonnet"], 1)

    def test_en_asuntos_reconoce_id_completo(self):
        """en_asuntos() reconoce el id como token completo."""
        tid = "p319A"
        asuntos = [
            "Ola 319 · p319A: test",
            "Otro commit sin id",
            "p319B en la descripción",
        ]
        self.assertTrue(en_asuntos(tid, asuntos))

    def test_en_asuntos_no_reconoce_substring(self):
        """en_asuntos() no reconoce id como substring de otro."""
        tid = "p319"
        asuntos = ["Ola 319 · p319A: test", "p319B también"]
        self.assertFalse(en_asuntos(tid, asuntos))

    def test_en_asuntos_lista_vacía(self):
        """en_asuntos() con lista vacía devuelve False."""
        tid = "p319A"
        self.assertFalse(en_asuntos(tid, []))

    def test_en_asuntos_id_con_caracteres_especiales(self):
        """en_asuntos() maneja ids con guiones y números."""
        tid = "p-319-A"
        asuntos = ["integrada p-319-A", "otro"]
        self.assertTrue(en_asuntos(tid, asuntos))



class TestFalloDelMedio(unittest.TestCase):
    """(2026-10-10) Un fallo del MEDIO no sube la escalera, con tope."""

    def test_cerrojo_no_gasta_intento(self):
        entrada = {"estado": "conflicto", "nota": "ff falló: Unable to create index.lock", "intentos_auto": 1}
        paso = siguiente_paso(entrada, {}, {}, "2026-10-10", [])
        self.assertEqual(paso["estado"], "pendiente")
        self.assertTrue(paso.get("no_cuenta"))
        nuevo = aplicar({"T": entrada}, "T", paso, "2026-10-10 05:00:00")
        self.assertEqual(nuevo["T"]["intentos_auto"], 1)
        self.assertEqual(nuevo["T"]["reintentos_medio"], 1)

    def test_tsc_sin_terminar_y_worktree_son_del_medio(self):
        for nota in ("tsc no terminó (se pasó de tiempo): la puerta no da el visto bueno",
                     "worktree: no se pudo preparar worktree; rama y archivos conservados"):
            paso = siguiente_paso({"estado": "fallo", "nota": nota}, {}, {}, "2026-10-10", [])
            self.assertTrue(paso.get("no_cuenta"), nota)

    def test_tope_de_reintentos_del_medio(self):
        entrada = {"estado": "fallo", "nota": "worktree: no se pudo preparar worktree",
                   "reintentos_medio": E.TOPE_REINTENTOS_MEDIO}
        paso = siguiente_paso(entrada, {}, {}, "2026-10-10", [])
        self.assertFalse(paso.get("no_cuenta"))
        self.assertIn("reintento gratuito", paso["motivo"])

    def test_fallo_de_la_tarea_sigue_contando(self):
        paso = siguiente_paso({"estado": "fallo_tsc", "nota": "tsc sigue con 2 errores"}, {}, {}, "2026-10-10", [])
        self.assertFalse(paso.get("no_cuenta"))

    def test_nota_de_la_escalera_cuenta(self):
        self.assertFalse(E.es_fallo_del_medio({"nota": "director: reintento gratuito 1/8"}))


class TestAltaCapacidad(unittest.TestCase):
    """(2026-10-22) Escalera agotada → la tarea queda marcada para el carril de alta
    capacidad (memoria orquestación §0); un reintento posterior quita la marca."""

    def setUp(self):
        self.hoy = "2026-10-22"
        self.ahora = "2026-10-22 10:00:00"
        self.tarea = {"estado": "fallo_tests", "intentos_auto": 5,
                      "nota": "vitest falla (rama conservada)"}

    def paso_agotado(self):
        return siguiente_paso(self.tarea, {}, {}, self.hoy, [], self.ahora)

    def test_escalada_agotada_marca_el_paso(self):
        paso = self.paso_agotado()
        self.assertEqual("bloqueante", paso["estado"])
        self.assertTrue(paso.get("alta_capacidad"))
        self.assertIn("escalada agotada", paso["motivo"])

    def test_aplicar_copia_la_marca_a_la_entrada(self):
        paso = self.paso_agotado()
        nuevo = aplicar({"T": dict(self.tarea)}, "T", paso, self.ahora)
        self.assertTrue(nuevo["T"].get("alta_capacidad"))
        self.assertEqual("bloqueante", nuevo["T"]["estado"])

    def test_aplicar_sin_marca_no_toca_la_entrada(self):
        paso = {
            "estado": "bloqueante",
            "modelo": None,
            "cuenta": None,
            "motivo": "escalada desactivada: requiere una persona",
        }
        nuevo = aplicar({"T": {}}, "T", paso, self.ahora)
        self.assertNotIn("alta_capacidad", nuevo["T"])

    def test_un_reintento_posterior_quita_la_marca(self):
        entrada = {
            "estado": "bloqueante",
            "intentos_auto": 5,
            "alta_capacidad": True,
            "nota": "director: escalada agotada tras 5 intentos (libre×5): requiere una persona",
        }
        niveles = ("libre",) * 6  # aparecen peldaños nuevos: vuelve a subir la escalera
        self.assertTrue(E.reabrible(entrada, niveles))
        paso = siguiente_paso(entrada, {}, {"escalada": {"niveles": list(niveles)}}, self.hoy, [], self.ahora)
        self.assertEqual("pendiente", paso["estado"])
        nuevo = aplicar({"T": dict(entrada)}, "T", paso, self.ahora)
        self.assertNotIn("alta_capacidad", nuevo["T"])
        # aplicar() no muta el original: la entrada fuente conserva la marca puesta
        self.assertTrue(entrada.get("alta_capacidad"))


if __name__ == "__main__":
    unittest.main()


class TestNivelesConfigurables(unittest.TestCase):
    """La escalera la manda la configuración: por defecto, trabajo gratuito."""

    def test_sin_config_usa_los_niveles_por_defecto(self):
        self.assertEqual(escalada_logica.niveles_de({}), escalada_logica.NIVELES)
        self.assertEqual(escalada_logica.niveles_de(None), escalada_logica.NIVELES)

    def test_config_manda_sobre_los_niveles_por_defecto(self):
        cfg = {"escalada": {"niveles": ["libre"] * 8}}
        self.assertEqual(escalada_logica.niveles_de(cfg), ("libre",) * 8)

    def test_escalera_solo_gratis_reintenta_ocho_veces_y_luego_bloquea(self):
        cfg = {"escalada": {"activa": False, "niveles": ["libre"] * 8}}
        for n in range(8):
            paso = escalada_logica.siguiente_paso(
                {"estado": "sin_cambios", "intentos_auto": n}, {}, cfg, "2026-09-13", [], "2026-09-13 21:00:00"
            )
            self.assertEqual(paso["estado"], "pendiente")
            self.assertIsNone(paso["modelo"])
            self.assertIsNone(paso["cuenta"])
            self.assertIn("%d/8" % (n + 1), paso["motivo"])
        paso = escalada_logica.siguiente_paso(
            {"estado": "sin_cambios", "intentos_auto": 8}, {}, cfg, "2026-09-13", [], "2026-09-13 21:00:00"
        )
        self.assertEqual(paso["estado"], "bloqueante")
        self.assertIn("libre×8", paso["motivo"])


class PeldanoCodex(unittest.TestCase):
    """(2026-10-09) Alex: «Fallidas sin resolver tampoco se han autoresuelto». CPA1007Kb falló
    ocho veces con la flota gratuita y se rindió con Codex libre y con cupo."""

    CFG = {"escalada": {"activa": False, "niveles": ["libre"] * 8, "tope_haiku_dia": 0, "tope_sonnet_dia": 0}}

    def entrada(self, n, estado="fallo_tests", nota="vitest falla (rama conservada)"):
        return {"estado": estado, "intentos_auto": n, "nota": nota}

    def test_agotados_los_gratuitos_sube_a_codex(self):
        paso = E.siguiente_paso(self.entrada(8), {}, self.CFG, "2026-10-09", [], codex_ok=True)
        self.assertEqual("pendiente", paso["estado"])
        self.assertEqual(E.MODELO_CODEX, paso["modelo"])
        self.assertEqual("codex", paso["cuenta"])
        self.assertIn("Codex", paso["motivo"])

    def test_sin_codex_se_rinde_como_antes(self):
        paso = E.siguiente_paso(self.entrada(8), {}, self.CFG, "2026-10-09", [], codex_ok=False)
        self.assertEqual("bloqueante", paso["estado"])

    def test_tras_los_dos_de_codex_requiere_una_persona(self):
        paso = E.siguiente_paso(self.entrada(10), {}, self.CFG, "2026-10-09", [], codex_ok=True)
        self.assertEqual("bloqueante", paso["estado"])

    def test_una_bloqueante_de_la_escalera_vuelve_a_subir_si_aparece_codex(self):
        e = self.entrada(8, "bloqueante", "director: escalada agotada tras 8 intentos (libre×8): requiere una persona")
        self.assertTrue(E.reabrible(e, E.niveles_de(self.CFG, True)))
        self.assertFalse(E.reabrible(e, E.niveles_de(self.CFG, False)))
        paso = E.siguiente_paso(e, {}, self.CFG, "2026-10-09", [], codex_ok=True)
        self.assertEqual(E.MODELO_CODEX, paso["modelo"])

    def test_una_bloqueante_puesta_por_una_persona_no_se_toca(self):
        e = self.entrada(2, "bloqueante", "Alex: no la quiero así")
        self.assertIsNone(E.siguiente_paso(e, {}, self.CFG, "2026-10-09", [], codex_ok=True))

    def test_codex_0_quita_el_peldano(self):
        cfg = {"escalada": dict(self.CFG["escalada"], codex=0)}
        self.assertNotIn("codex", E.niveles_de(cfg, True))


class PeldanoAntigravity(unittest.TestCase):
    """(ESC1201E) Hoy 10 tareas acabaron en «escalada agotada tras 8 intentos (libre×8)»
    sin probar nunca Antigravity. `agy` es un peldaño gratuito por cuota: va DESPUÉS de
    los libres y ANTES de codex. Ninguna prueba llama a `agy` de verdad."""

    CFG = {"escalada": {"activa": False, "niveles": ["libre"] * 8, "tope_haiku_dia": 0, "tope_sonnet_dia": 0}}

    def entrada(self, n, estado="fallo_tests", nota="vitest falla (rama conservada)"):
        return {"estado": estado, "intentos_auto": n, "nota": nota}

    def test_sin_agy_no_cambia_la_escalera(self):
        niveles = E.niveles_de(self.CFG, codex_ok=False, agy_ok=False)
        self.assertNotIn("agy", niveles)
        self.assertEqual(("libre",) * 8, niveles)

    def test_con_agy_suma_dos_peldanos_tras_los_gratuitos(self):
        niveles = E.niveles_de(self.CFG, codex_ok=False, agy_ok=True)
        self.assertEqual(("libre",) * 8 + ("agy", "agy"), niveles)

    def test_orden_libre_agy_codex(self):
        niveles = E.niveles_de(self.CFG, codex_ok=True, agy_ok=True)
        self.assertEqual(("libre",) * 8 + ("agy", "agy") + ("codex", "codex"), niveles)
        self.assertLess(niveles.index("agy"), niveles.index("codex"))

    def test_agotados_los_gratuitos_sube_a_agy(self):
        paso = E.siguiente_paso(self.entrada(8), {}, self.CFG, "2026-12-01", [], agy_ok=True)
        self.assertEqual("pendiente", paso["estado"])
        self.assertEqual("agy/gemini-4-neon-medium", paso["modelo"])
        self.assertEqual("agy", paso["cuenta"])
        self.assertIn("Antigravity", paso["motivo"])
        self.assertIn("1/2", paso["motivo"])
        self.assertIn("8 intentos gratuitos", paso["motivo"])

    def test_tras_los_dos_de_agy_sube_a_codex(self):
        paso = E.siguiente_paso(self.entrada(10), {}, self.CFG, "2026-12-01", [], codex_ok=True, agy_ok=True)
        self.assertEqual("pendiente", paso["estado"])
        self.assertEqual("codex", paso["cuenta"])

    def test_sin_agy_se_rinde_como_antes(self):
        paso = E.siguiente_paso(self.entrada(8), {}, self.CFG, "2026-12-01", [], agy_ok=False)
        self.assertEqual("bloqueante", paso["estado"])

    def test_config_con_agy_en_niveles_manda(self):
        cfg = {"escalada": {"niveles": ["libre"] * 3 + ["agy", "codex"]}}
        self.assertEqual(("libre",) * 3 + ("agy", "codex"), E.niveles_de(cfg, codex_ok=True, agy_ok=True))
        self.assertEqual(("libre",) * 3 + ("codex",), E.niveles_de(cfg, codex_ok=True, agy_ok=False))

    def test_agy_0_en_config_quita_el_peldano(self):
        cfg = {"escalada": dict(self.CFG["escalada"], agy=0)}
        self.assertNotIn("agy", E.niveles_de(cfg, agy_ok=True))
        cfg1 = {"escalada": dict(self.CFG["escalada"], agy=1)}
        self.assertEqual(("agy",), E.niveles_de(cfg1, agy_ok=True)[8:])

    def test_una_bloqueante_de_la_escalera_vuelve_a_subir_si_aparece_agy(self):
        e = self.entrada(8, "bloqueante", "director: escalada agotada tras 8 intentos (libre×8): requiere una persona")
        self.assertTrue(E.reabrible(e, E.niveles_de(self.CFG, agy_ok=True)))
        self.assertFalse(E.reabrible(e, E.niveles_de(self.CFG, agy_ok=False)))
        paso = E.siguiente_paso(e, {}, self.CFG, "2026-12-01", [], agy_ok=True)
        self.assertEqual("agy", paso["cuenta"])

    def test_nunca_ejecuta_agy_de_verdad(self):
        import subprocess

        original = subprocess.run

        def _prohibido(*_a, **_k):
            raise AssertionError("la escalera es pura: no debe lanzar procesos")

        subprocess.run = _prohibido
        try:
            paso = E.siguiente_paso(self.entrada(8), {}, self.CFG, "2026-12-01", [], agy_ok=True)
            self.assertEqual("agy", paso["cuenta"])
        finally:
            subprocess.run = original
