# -*- coding: utf-8 -*-
"""BLQ1220C: un «NO APLICA: <motivo>» sin archivos tocados cierra la tarea como `no_aplica`.

Medido el 19-12: MNU1217Js, GEN1217As y GUI1217As criaron 18 sucesoras cada cadena y CRE1218B-d2 se escaló a
Codex con su prueba ya en main, porque la salida del agente se tiraba y quedaba «no tocó ninguno de sus archivos».
"""
import importlib.util
import json
import os
import sys
import tempfile
import unittest
from unittest import mock

AQUI = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, AQUI)

import desatascar as D  # noqa: E402

RUTA = os.path.join(AQUI, os.pardir, "enjambre", "starseed-enjambre.py")
ESPEC = importlib.util.spec_from_file_location("enjambre_blq1220c", RUTA)
enjambre = importlib.util.module_from_spec(ESPEC)
sys.modules["enjambre_blq1220c"] = enjambre
ESPEC.loader.exec_module(enjambre)

AHORA = 1_700_000_000.0
DICHO = "He leído el contrato y la prueba.\n\nNO APLICA: la prueba ya está en main, 57 en verde.\n"
MOTIVO = "la prueba ya está en main, 57 en verde"


class MotivoNoAplica(unittest.TestCase):
    def test_formas_claras(self):
        for texto in (
            DICHO,
            "**NO APLICA**: %s." % MOTIVO,
            "`NO APLICA: %s`" % MOTIVO,
            "\x1b[1mNO APLICA:\x1b[0m %s" % MOTIVO,
            "Respuesta: NO APLICA — %s" % MOTIVO,
            "NO APLICA\n\n%s" % MOTIVO,
            "NO APLICA: %s\n\nDetalle: lo comprobé con git log." % MOTIVO,
        ):
            with self.subTest(texto=texto):
                self.assertEqual(D.motivo_no_aplica(texto), MOTIVO)

    def test_lo_que_no_es_un_veredicto(self):
        for texto in (
            "", None, "Hecho: tres archivos y pruebas en verde.",
            "NO APLICA",  # sin motivo
            "NO APLICA: <motivo>",  # el hueco del encargo sin rellenar
            "Si ya está resuelto, responde «NO APLICA: por qué» y no toques nada.",  # el encargo citado
            "No aplica a este módulo, así que sigo con el otro.",  # prosa
            "NO APLICA la regla de estilo aquí",
            DICHO + "\nINTEGRABLE · rama x · en verde",  # se desdijo
            DICHO + "línea de trabajo\n" * 40,  # muy arriba: no es la salida final
        ):
            with self.subTest(texto=texto):
                self.assertEqual(D.motivo_no_aplica(texto), "")


class CierreNoAplica(unittest.TestCase):
    def test_las_cuatro_combinaciones(self):
        self.assertEqual(D.cierre_no_aplica(DICHO, []), MOTIVO)
        self.assertEqual(D.cierre_no_aplica(DICHO, ["a.py"]), "")
        self.assertEqual(D.cierre_no_aplica("Hecho.", []), "")
        self.assertEqual(D.cierre_no_aplica("Hecho.", ["a.py"]), "")


class PuertasParadas(unittest.TestCase):
    DECL = {"Z9": ["a.ts", "b.ts"]}

    def _prog(self, **extra):
        e = {"estado": "esperando_aprobacion", "t": AHORA - 600, "revisor": "respondio", "faltan": ["a.ts", "b.ts"]}
        e.update(extra)
        return {"Z9": e}

    def test_no_aplica_se_cierra_y_no_se_rechaza(self):
        prog = self._prog(nota=DICHO)
        self.assertEqual(D.clasificar_puertas(prog, AHORA, self.DECL), ([], [], []))
        self.assertEqual(D.puertas_no_aplica(prog, AHORA, self.DECL), [("Z9", MOTIVO)])

    def test_sin_no_aplica_se_rechaza_como_siempre(self):
        prog = self._prog(nota="rama lista")
        self.assertEqual([t for t, _ in D.clasificar_puertas(prog, AHORA, self.DECL)[0]], ["Z9"])
        self.assertEqual(D.puertas_no_aplica(prog, AHORA, self.DECL), [])

    def test_no_aplica_que_si_toco_sigue_el_camino_normal(self):
        parcial = self._prog(nota=DICHO, faltan=["b.ts"])
        self.assertEqual([t for t, _, _ in D.clasificar_puertas(parcial, AHORA, self.DECL)[1]], ["Z9"])
        ajeno = self._prog(nota=DICHO, tocados=["otro.ts"])
        self.assertEqual([t for t, _ in D.clasificar_puertas(ajeno, AHORA, self.DECL)[0]], ["Z9"])

    def test_el_cierre_queda_anotado_una_vez_y_conserva_lo_demas(self):
        with tempfile.TemporaryDirectory() as raiz:
            olas = os.path.join(raiz, "starseed_memory_root", "olas")
            os.makedirs(olas)
            ruta = os.path.join(olas, "progreso-correcciones.json")
            with open(ruta, "w", encoding="utf-8") as f:
                json.dump({"OTRA": {"estado": "pendiente"}}, f)
            self.assertEqual(len(D.cerrar_no_aplica([("Z9", MOTIVO)], raiz=raiz, ahora=AHORA)), 1)
            self.assertEqual(D.cerrar_no_aplica([("Z9", MOTIVO)], raiz=raiz, ahora=AHORA), [])
            with open(ruta, encoding="utf-8") as f:
                datos = json.load(f)
            self.assertEqual(datos["Z9"]["estado"], "no_aplica")
            self.assertIn(MOTIVO, datos["Z9"]["nota"])
            self.assertEqual(datos["OTRA"], {"estado": "pendiente"})


class Orquestador(unittest.TestCase):
    """`ejecutar` entero con un escritor de mentira: los archivos declarados YA existen en main (el caso real)."""

    def _correr(self, salida, tocados=(), rc=0):
        modelos = ["nim/uno", "xkiro/dos"]
        self.escritor = mock.Mock(return_value=(rc, salida))
        self.puertas = mock.Mock(side_effect=RuntimeError("llegó a las puertas"))
        prog = {}

        def sh(cmd, *a, **k):
            if isinstance(cmd, list) and cmd[:2] == ["git", "ls-files"]:
                return 0, "a.py\n"
            return 0, ""

        with tempfile.TemporaryDirectory() as d:
            with mock.patch.multiple(
                enjambre, LOGS=d, OLAS=d, PROG=prog, SOLTADAS=set(), CORTADOS=set(), REASIGNADOS={},
                modelos_para=mock.Mock(return_value=modelos), proveedor_vivo=mock.Mock(return_value=True),
                apto_para_tarea=mock.Mock(return_value=True), escritor_listo=mock.Mock(return_value=(True, "")),
                worktree=mock.Mock(return_value=d), heredar_rama=mock.Mock(), poner_al_dia=mock.Mock(),
                contexto_tarea=mock.Mock(return_value="encargo"), escribir=self.escritor, sh=mock.Mock(side_effect=sh),
                _tocados_por_la_tarea=mock.Mock(return_value=list(tocados)), alcance_tarea=self.puertas,
                guardar_prog=mock.Mock(), evento=mock.Mock(), latir=mock.Mock(), paso=mock.Mock(),
                limpiar_worktree=mock.Mock(), _anotar_fallido=mock.Mock(), _consejo_enjambre=mock.Mock(return_value=None),
                reaccionar_al_fallo=mock.Mock(return_value=None), apartar_si_pide_pago=mock.Mock(return_value=False),
            ):
                try:
                    enjambre.ejecutar({"id": "T1", "titulo": "x", "archivos": ["a.py"], "prompt": "p"})
                except RuntimeError as e:
                    self.assertIn("puertas", str(e))
        return prog["T1"]

    def test_no_aplica_cierra_sin_puertas_ni_mas_escritores(self):
        e = self._correr(DICHO)
        self.assertEqual(e["estado"], "no_aplica")
        self.assertIn(MOTIVO, e["nota"])
        self.assertEqual(self.escritor.call_count, 1)
        self.puertas.assert_not_called()
        self.assertIn(e["estado"], enjambre.CERRADAS_SIN_CODIGO)
        self.assertFalse(enjambre.es_rechazo_mecanico(e))

    def test_sin_no_aplica_con_archivos_o_con_error_sigue_el_camino_normal(self):
        for caso in ({"salida": "No vi nada que hacer."}, {"salida": DICHO, "tocados": ["a.py"]},
                     {"salida": DICHO, "rc": 1}):
            with self.subTest(caso=caso):
                self.assertNotEqual(self._correr(**caso)["estado"], "no_aplica")
                self.puertas.assert_called()

    def test_quien_depende_de_una_no_aplica_puede_seguir(self):
        prog = {"A": {"estado": "no_aplica"}, "B": {"estado": "descartada"}}
        self.assertEqual(enjambre.estados_de_dependencias(["A", "B"], prog=prog, tareas={}), ["integrada", "descartada"])


if __name__ == "__main__":
    unittest.main()
