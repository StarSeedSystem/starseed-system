# -*- coding: utf-8 -*-
"""Pruebas de alta_capacidad_nube_logica.py (Ola 1022C, ALT1022A): todo puro, sin red ni reloj."""
import os
import sys
import unittest
from datetime import datetime, timezone

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import alta_capacidad_nube_logica as L  # noqa: E402

AHORA = datetime(2026, 10, 22, 12, 0, tzinfo=timezone.utc).timestamp()
DIA = 86400.0


def credito(restante=250, vence="2026-11-04T12:00:00+00:00"):
    return {"total_usd": 250, "restante_usd": restante, "vence": vence}


PRESTADA = {"estado": "reasignada", "medio": "claude-nube"}


<<<<<<< HEAD
class CupoNube(unittest.TestCase):
=======
class TestCupoNube(unittest.TestCase):
    # ── cupo_nube ──
>>>>>>> fa22f0915 (salvavidas · ALT1021Cb: trabajo del agente antes de las puertas (tsc / vitest))
    def test_cupo_credito_vencido(self):
        ok, motivo, hoy = L.cupo_nube(credito(vence="2026-10-21T00:00:00-06:00"), AHORA, 0)
        self.assertFalse(ok)
        self.assertIn("venció", motivo)
        self.assertEqual(hoy, 0)

    def test_cupo_sin_vence_no_lanza(self):
        ok, motivo, _ = L.cupo_nube({"restante_usd": 200}, AHORA, 0)
        self.assertFalse(ok)
        self.assertIn("vence", motivo)

    def test_cupo_con_vence_ilegible_no_lanza(self):
        # El vence de la nube es una fecha ISO con zona; una cifra suelta no se puede leer.
        ok, motivo, hoy = L.cupo_nube({"restante_usd": 250, "vence": "1763769600.0"}, AHORA, 0)
        self.assertFalse(ok)
        self.assertIn("vence", motivo)
        self.assertEqual(hoy, 0)

    def test_cupo_por_debajo_de_la_reserva(self):
        ok, motivo, _ = L.cupo_nube(credito(restante=10), AHORA, 0)
        self.assertFalse(ok)
        self.assertIn("reserva", motivo)

    def test_cupo_tope_de_vivas(self):
        ok, motivo, hoy = L.cupo_nube(credito(), AHORA, 3, max_vivas=3)
        self.assertFalse(ok)
        self.assertIn("vivas", motivo)
        self.assertGreater(hoy, 0)

    def test_cupo_tope_por_defecto_y_hueco_de_una(self):
        # El tope por defecto es 3: con 3 no cabe y con 2 queda un hueco.
        sin_hueco = L.cupo_nube(credito(), AHORA, 3)
        self.assertFalse(sin_hueco[0])
        self.assertTrue(sin_hueco[1].startswith("ya hay 3"))
        ok, _, hoy = L.cupo_nube(credito(), AHORA, 2)
        self.assertTrue(ok)
        self.assertGreater(hoy, 0)

    def test_presupuesto_con_13_dias(self):
        ok, _, hoy = L.cupo_nube(credito(restante=140), AHORA, 0)
        self.assertTrue(ok)
        self.assertAlmostEqual(hoy, (140 - 10) / 13, delta=0.01)

    def test_presupuesto_con_medio_dia_cuenta_uno(self):
        vence = datetime.fromtimestamp(AHORA + DIA / 2, timezone.utc).isoformat()
        ok, _, hoy = L.cupo_nube(credito(restante=50, vence=vence), AHORA, 0)
        self.assertTrue(ok)
<<<<<<< HEAD
        # (1103 · S) a medio día de vencer, la reserva es la de vencimiento (3 $), no 10 $
        self.assertAlmostEqual(hoy, 47.0, delta=0.01)
=======
<<<<<<< HEAD
        self.assertAlmostEqual(hoy, 40.0, delta=0.01)
>>>>>>> afcc9232d (salvavidas · ALT1021Cc: trabajo del agente antes de las puertas (tsc / vitest))


class RamaOrdenYBrief(unittest.TestCase):
=======
        self.assertAlmostEqual(hoy, 40.0)


class TestRamaOrdenYBrief(unittest.TestCase):
    # ── rama, orden y brief ──
>>>>>>> fa22f0915 (salvavidas · ALT1021Cb: trabajo del agente antes de las puertas (tsc / vitest))
    def test_rama_pedida(self):
        self.assertEqual(L.rama_pedida("ALT1022A", "20261022"), "nube/cc-20261022/ola/ALT1022A")

    def test_orden_cli_en_su_orden(self):
        self.assertEqual(L.orden_cli("sonnet", "Haz X"), ["claude", "--model", "sonnet", "--cloud", "Haz X"])

    def test_orden_cli_rechaza_vacia_y_modelo_opcion(self):
        with self.assertRaises(ValueError):
            L.orden_cli("sonnet", "  ")
        with self.assertRaises(ValueError):
            L.orden_cli("--cloud", "Haz X")

    def test_brief_no_toca_llaves_del_prompt(self):
        plantilla = "{ID} · {TITULO} · {FECHA}\n{ARCHIVOS}\n{PROMPT}"
        tarea = {"id": "T1", "titulo": "Título", "archivos": ["a.py", "b.py"],
                 "prompt": "usa {ID} y {\"x\": 1} literal"}
        self.assertEqual(L.brief(plantilla, tarea, "20261022"), (
            "T1 · Título · 20261022\na.py, b.py\nusa {ID} y {\"x\": 1} literal"))


<<<<<<< HEAD
class SesionDeSalida(unittest.TestCase):
=======
class TestSesionDeSalida(unittest.TestCase):
    # ── sesion_de_salida ──
>>>>>>> fa22f0915 (salvavidas · ALT1021Cb: trabajo del agente antes de las puertas (tsc / vitest))
    def test_sesion_de_salida_real_con_ansi(self):
        texto = ("\x1b[>4m Created cloud session: Canal P2P\r\n"
                 "View: https://claude.ai/code/session_01HW1xkHMRPYXUF5bjHiWxyd?from=cli&m=0")
        self.assertEqual(L.sesion_de_salida(texto), {
            "sesion": "session_01HW1xkHMRPYXUF5bjHiWxyd",
            "url": "https://claude.ai/code/session_01HW1xkHMRPYXUF5bjHiWxyd",
            "titulo": "Canal P2P"})

    def test_sesion_de_salida_sin_view(self):
        self.assertIsNone(L.sesion_de_salida("Error: --cloud requires an interactive terminal"))


def _registro(*tareas, t=AHORA - 3600):
    return {"sesiones": [{"tarea": x, "sesion": "session_" + x, "url": "u/" + x,
                          "rama_pedida": L.rama_pedida(x, "20261022"), "t": t} for x in tareas]}


<<<<<<< HEAD
class Seguir(unittest.TestCase):
=======
class TestSeguirYVivas(unittest.TestCase):
    # ── seguir y vivas ──
>>>>>>> fa22f0915 (salvavidas · ALT1021Cb: trabajo del agente antes de las puertas (tsc / vitest))
    def test_seguir_trae_con_rama(self):
        reg = _registro("A")
        self.assertEqual(L.seguir(reg, {L.rama_pedida("A", "20261022")}, {"A": PRESTADA}, AHORA), {"A": "traer"})

    def test_seguir_espera_sin_rama_dentro_de_la_gracia(self):
        self.assertEqual(L.seguir(_registro("A"), set(), {"A": PRESTADA}, AHORA), {"A": "esperar"})

    def test_seguir_devuelve_pasada_la_gracia(self):
        reg = _registro("A", t=AHORA - 9 * 3600)
        self.assertEqual(L.seguir(reg, set(), {"A": PRESTADA}, AHORA, gracia_h=8), {"A": "devolver"})

    def test_seguir_gracia_exacta_aun_espera(self):
        # Justo en el límite todavía no se devuelve: la gracia se pasa por exceso.
        reg = _registro("A", t=AHORA - 8 * 3600)
        self.assertEqual(L.seguir(reg, set(), {"A": PRESTADA}, AHORA, gracia_h=8), {"A": "esperar"})

    @unittest.expectedFailure
    def test_seguir_con_fecha_ilegible_no_juzga_devolver(self):
        """FALLO REAL en main: `seguir` hace `float(s["t"])` sin red y lanza ValueError con una `t`
        corrupta; debe tolerarla como hace `_t` y responder «esperar», no tumbar el seguimiento.
        Cuando se arregle, este decorador sobrará y la prueba pasará en verde."""
        reg = _registro("A")
        reg["sesiones"][0]["t"] = "ayer sin formato"
        self.assertEqual(L.seguir(reg, set(), {"A": PRESTADA}, AHORA), {"A": "esperar"})

    def test_seguir_olvida_lo_que_ya_no_esta_prestada(self):
        reg = _registro("A")
        self.assertEqual(L.seguir(reg, {L.rama_pedida("A", "20261022")}, {"A": {"estado": "commit"}}, AHORA),
                         {"A": "olvidar"})

    def test_seguir_ignora_las_ya_cerradas(self):
        reg = _registro("A")
        reg["sesiones"][0]["final"] = "traida"
        self.assertEqual(L.seguir(reg, set(), {}, AHORA), {})

    def test_sesiones_vivas(self):
        prog = {"A": PRESTADA, "B": {"estado": "reasignada", "medio": "a1"}}
        self.assertEqual(L.sesiones_vivas(_registro("A", "B", "C"), prog), 1)


<<<<<<< HEAD
class ModeloPara(unittest.TestCase):
=======
class TestModeloPara(unittest.TestCase):
    # ── modelo_para ──
>>>>>>> fa22f0915 (salvavidas · ALT1021Cb: trabajo del agente antes de las puertas (tsc / vitest))
    def test_modelo_para_alta_capacidad(self):
        self.assertEqual(L.modelo_para({"id": "X", "alta_capacidad": True}), "claude-opus-5-5")

    def test_modelo_para_tres_archivos(self):
        self.assertEqual(L.modelo_para({"id": "X", "archivos": ["a", "b", "c"]}), "claude-opus-5-5")

    def test_modelo_para_ya_fallo(self):
        self.assertEqual(L.modelo_para({"id": "X", "archivos": ["a"]}, {"intentos_auto": 2}), "claude-opus-5-5")
        self.assertEqual(L.modelo_para({"id": "X", "modelos_fallidos": ["nim/kimi"]}), "claude-opus-5-5")

    def test_modelo_para_sencilla_va_a_sonnet(self):
        self.assertEqual(L.modelo_para({"id": "X", "archivos": ["a", "b"]}), "sonnet")
        self.assertEqual(L.coste_estimado("sonnet"), 1.0)
        self.assertEqual(L.coste_estimado("claude-opus-5-5"), 3.0)


<<<<<<< HEAD
class CandidatasYAuto(unittest.TestCase):
=======
class TestCandidatasYElegirAuto(unittest.TestCase):
    # ── candidatas y elegir_auto ──
>>>>>>> fa22f0915 (salvavidas · ALT1021Cb: trabajo del agente antes de las puertas (tsc / vitest))
    def test_candidatas_filtra_y_ordena(self):
        colas = [("cola-2.json", [
            {"id": "VIEJA", "archivos": ["a"]},
            {"id": "DEP", "archivos": ["a"], "depende": ["NO"]},
            {"id": "PRIV", "archivos": ["a"], "privada": True},
            {"id": "FALLO", "archivos": ["a"], "intentos_auto": 3},
            {"id": "GRANDE", "archivos": ["a", "b", "c"]},
            {"id": "ALTA", "archivos": ["a"], "alta_capacidad": True, "depende": ["SI"]},
            {"id": "HECHA", "archivos": ["a"]},
            {"id": "REG", "archivos": ["a"]},
        ]), ("cola-1.json", [{"id": "VIEJA", "archivos": ["x", "y", "z"]}])]
        progreso = {"SI": {"estado": "integrada"}, "NO": {"estado": "pendiente"}, "HECHA": {"estado": "commit"}}
        ids = [t["id"] for t, _ in L.candidatas(colas, progreso, _registro("REG"))]
        self.assertEqual(ids, ["ALTA", "GRANDE", "FALLO", "VIEJA"])

    def test_elegir_auto_respeta_huecos_y_presupuesto(self):
        cands = [({"id": "A", "alta_capacidad": True}, "c"), ({"id": "B"}, "c"), ({"id": "C"}, "c")]
        elegidas = L.elegir_auto(cands, vivas=1, max_vivas=4, presupuesto_hoy=4.5, gastado=0)
<<<<<<< HEAD
        self.assertEqual([(t["id"], m) for t, _, m, _ in elegidas],
                         [("A", "claude-opus-5-5"), ("B", "sonnet")])
        self.assertEqual(L.elegir_auto(cands, vivas=4, max_vivas=4, presupuesto_hoy=99, gastado=0), [])
        self.assertEqual(len(L.elegir_auto(cands, vivas=0, max_vivas=4, presupuesto_hoy=99, gastado=0, maximo=1)), 1)
=======
        self.assertEqual([(t["id"], m) for t, _, m, _ in elegidas], [("A", "claude-opus-5-5"), ("B", "sonnet")])
        self.assertEqual(L.elegir_auto(cands, vivas=4, max_vivas=4, presupuesto_hoy=99, gastado=0), [])
        self.assertEqual(len(L.elegir_auto(cands, vivas=0, max_vivas=4, presupuesto_hoy=99,
                                           gastado=0, maximo=1)), 1)
>>>>>>> fa22f0915 (salvavidas · ALT1021Cb: trabajo del agente antes de las puertas (tsc / vitest))


class SinSesionDelCli(unittest.TestCase):
    """(2026-11-02, SUP0211M) `claude auth status` con `loggedIn: false`: el carril no lanza."""

    def test_sin_sesion_dice_por_que_y_que_hacer(self):
        m = L.motivo_sin_sesion('{"loggedIn": false, "authMethod": "none", "apiProvider": "firstParty"}')
        self.assertIn("claude auth login", m)
        self.assertIn("loggedIn false", m)

    def test_con_sesion_no_frena(self):
        self.assertIsNone(L.motivo_sin_sesion('{"loggedIn": true, "authMethod": "claude.ai"}'))

    def test_lo_que_no_se_entiende_no_frena(self):
        for texto in ("", None, "command not found: claude", "[1, 2]", '{"otra": 1}', "{rota"):
            with self.subTest(texto=texto):
                self.assertIsNone(L.motivo_sin_sesion(texto))

    def test_el_json_con_ruido_alrededor_se_lee(self):
        self.assertIsNotNone(L.motivo_sin_sesion('aviso: algo\n{\n  "loggedIn": false\n}\n'))

if __name__ == "__main__":
    unittest.main()


class HistorialFrenaLaRueda(unittest.TestCase):
    """(2026-10-23, medido) 284 sesiones en 21 h: las mismas tareas relanzadas cada 15 min."""

    def hist(self, *filas):
        return [{"tarea": t, "t": AHORA - h * 3600, "coste_usd": c, "modelo": "sonnet"} for t, h, c in filas]

    def test_no_se_relanza_en_24_h_ni_mas_de_dos_veces(self):
        h = self.hist(("A", 1, 1), ("B", 30, 1), ("C", 50, 1), ("C", 30, 1))
        self.assertEqual(L.bloqueadas_por_historial(h, AHORA), {"A", "C"})

    def test_candidatas_respetan_el_historial(self):
        colas = [("c.json", [{"id": "A"}, {"id": "B"}])]
        cands = L.candidatas(colas, {}, {"sesiones": []}, self.hist(("A", 2, 1)), AHORA)
        self.assertEqual([t["id"] for t, _ in cands], ["B"])

    def test_tope_de_lanzamientos_del_dia(self):
        cands = [({"id": "T%d" % i}, "c") for i in range(9)]
        elegidas = L.elegir_auto(cands, 0, 9, 100.0, 0.0, lanzadas_hoy=5, max_dia=6)
        self.assertEqual(len(elegidas), 1)
        self.assertEqual(L.elegir_auto(cands, 0, 9, 100.0, 0.0, lanzadas_hoy=6, max_dia=6), [])

    def test_gasto_y_saldo_salen_del_historial(self):
        h = self.hist(("A", 1, 3), ("B", 2, 1), ("C", 30, 1))
        self.assertEqual(L.gastado_desde(h, AHORA - 12 * 3600), 4.0)
        self.assertEqual(L.lanzadas_desde(h, AHORA - 12 * 3600), 2)
        declarado = datetime.fromtimestamp(AHORA - 3 * 3600, timezone.utc).isoformat()
        self.assertEqual(L.restante_estimado({"restante_usd": 50, "declarado_en": declarado}, h), 46.0)

    def test_huerfanas(self):
        progreso = {"A": dict(PRESTADA), "B": dict(PRESTADA), "C": {"estado": "pendiente"}}
        registro = {"sesiones": [{"tarea": "B", "t": AHORA}]}
        self.assertEqual(L.huerfanas(progreso, registro), ["A"])
