#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Pruebas del aprobador automático (APR1201R): flujo de rechazos con revisión humana.

NOM1125D-d4 se rechazó con «rechazada automáticamente por aprobador (sin revisión humana)».
El nuevo flujo:
  1ª vez → pasa a 'revisar' (rama conservada) + encola tarea para director Antigravity
  2ª vez → pasa a 'revisar' de nuevo (contador sube)
  3ª vez (tras 2 revisiones fallidas) → 'rechazada' definitiva con nota en lenguaje llano
"""
import json
import os
import sys
import tempfile
import time
import unittest
from unittest import mock

DIR = os.path.dirname(os.path.abspath(__file__))
if DIR not in sys.path:
    sys.path.insert(0, DIR)

import aprobador_automatico as A  # noqa: E402
import aprobador_logica as L  # noqa: E402

AHORA = time.mktime(time.strptime("2026-12-03 10:00:00", "%Y-%m-%d %H:%M:%S"))


def _t(minutos_antes):
    return time.strftime("%Y-%m-%d %H:%M:%S", time.localtime(AHORA - minutos_antes * 60))


def T(tid, archivos=("src/a.ts",), titulo=None, **extra):
    d = {"id": tid, "titulo": titulo or "tarea " + tid, "archivos": list(archivos), "depende": [],
         "prompt": "haz " + tid}
    d.update(extra)
    return d


def contexto_base(tid, estado="esperando_aprobacion", revisor="bloqueante", minutos=10, **extra):
    base = {
        "tid": tid,
        "estado": estado,
        "minutos": minutos,
        "revisor": revisor,
        "faltan": [],
        "puertas_ok": True,
        "archivos": ["src/a.ts"],
        "lineas": 100,
        "riesgo": None,
        "reserva": "",
        "sucesora": None,
        "hermana_en_curso": None,
        "objecion": "revisión bloqueante confirmada: la lógica no cubre el caso X",
        "jev": None,
        "_rama": {"rama": f"ola/{tid}", "existe": True, "sha": "abc1234567890abcdef", "archivos": ["src/a.ts"],
                  "lineas": 100, "secretos": 0, "deps": {}, "licencias": {}},
        "_tarea": T(tid),
    }
    base.update(extra)
    return base


class RechazoFlujo(unittest.TestCase):
    """El flujo de 3 pasos: revisar → revisar → rechazada definitivamente."""

    def setUp(self):
        self.tmp = tempfile.mkdtemp()
        self.olas = os.path.join(self.tmp, "starseed_memory_root", "olas")
        os.makedirs(self.olas)
        self.mando = os.path.join(self.tmp, "starseed_memory_root", "mando")
        os.makedirs(self.mando)

        # Parchear rutas globales
        self.parches = [
            mock.patch.object(A, "RAIZ", self.tmp),
            mock.patch.object(A, "OLAS", self.olas),
            mock.patch.object(A, "ESTADO", os.path.join(self.mando, "aprobador-automatico.json")),
            mock.patch.object(A, "_git", lambda *a, **k: (0, "")),
        ]
        for p in self.parches:
            p.start()
        self.addCleanup(lambda: [p.stop() for p in self.parches])

    def _escribir_progreso(self, datos):
        with open(os.path.join(self.olas, "progreso.json"), "w", encoding="utf-8") as f:
            json.dump(datos, f)

    def _escribir_correcciones(self, datos):
        with open(os.path.join(self.olas, "progreso-correcciones.json"), "w", encoding="utf-8") as f:
            json.dump(datos, f)

    def _escribir_seguimientos(self, datos):
        with open(os.path.join(self.olas, "cola-seguimientos.json"), "w", encoding="utf-8") as f:
            json.dump(datos, f)

    def _leer_correcciones(self):
        ruta = os.path.join(self.olas, "progreso-correcciones.json")
        try:
            with open(ruta, encoding="utf-8") as f:
                return json.load(f)
        except (OSError, ValueError):
            return {}

    def _leer_seguimientos(self):
        ruta = os.path.join(self.olas, "cola-seguimientos.json")
        try:
            with open(ruta, encoding="utf-8") as f:
                return json.load(f)
        except (OSError, ValueError):
            return []

    def test_primer_rechazo_viva_pasa_a_revisar_y_encola_antigravity(self):
        """1er rechazo en rama viva → estado 'revisar', contador=1, tarea Antigravity encolada."""
        tid = "NOM1125D-d4"
        self._escribir_progreso({tid: {"estado": "esperando_aprobacion", "t": _t(10), "revisor": "bloqueante",
                                        "impacto": {"riesgo": "high"}}})

        c = contexto_base(tid, estado="esperando_aprobacion", revisor="bloqueante", minutos=10)
        # Forzar decisión de rechazo (impacto alto, intento >= 3)
        with mock.patch.object(L, "decidir", return_value={"accion": "rechazar", "motivo": "impacto alto y objeción sin resolver",
                                                            "pide_jev": False, "objecion": c["objecion"]}):
            decs = [{"tid": tid, "accion": "rechazar", "motivo": "impacto alto y objeción sin resolver",
                     "estado": "esperando_aprobacion", "contexto": c}]
            A.aplicar(decs)

        corr = self._leer_correcciones()
        self.assertIn(tid, corr)
        self.assertEqual(corr[tid]["estado"], "revisar")
        self.assertEqual(corr[tid]["por"], "antigravity")
        self.assertEqual(corr[tid]["intentos_rechazo"], 1)
        self.assertIn("pasa a revisión", corr[tid]["nota"])
        self.assertIn("Antigravity", corr[tid]["nota"])
        self.assertIn("rama conservada", corr[tid]["nota"])

        segs = self._leer_seguimientos()
        self.assertTrue(any(s["id"] == f"{tid}-revisar-ag" for s in segs))
        seg = next(s for s in segs if s["id"] == f"{tid}-revisar-ag")
        self.assertEqual(seg["director"], "antigravity")
        self.assertIn("REVISIÓN", seg["prompt"])

    def test_segundo_rechazo_viva_pasa_a_revisar_contador_sube(self):
        """2º rechazo en rama viva → estado 'revisar', contador=2, NO se rechaza definitivamente."""
        tid = "NOM1125D-d4"
        self._escribir_progreso({tid: {"estado": "esperando_aprobacion", "t": _t(10), "revisor": "bloqueante",
                                        "impacto": {"riesgo": "high"}}})
        # Simular 1 intento previo
        self._escribir_correcciones({tid: {"intentos_rechazo": 1, "nota_original": "motivo original"}})

        c = contexto_base(tid, estado="esperando_aprobacion", revisor="bloqueante", minutos=10)
        with mock.patch.object(L, "decidir", return_value={"accion": "rechazar", "motivo": "impacto alto y objeción sin resolver",
                                                            "pide_jev": False, "objecion": c["objecion"]}):
            decs = [{"tid": tid, "accion": "rechazar", "motivo": "impacto alto y objeción sin resolver",
                     "estado": "esperando_aprobacion", "contexto": c}]
            A.aplicar(decs)

        corr = self._leer_correcciones()
        self.assertEqual(corr[tid]["estado"], "revisar")
        self.assertEqual(corr[tid]["intentos_rechazo"], 2)
        self.assertIn("intentos: 2", corr[tid]["nota"])
        # NO debe estar 'rechazada'
        self.assertNotEqual(corr[tid]["estado"], "rechazada")

    def test_tercer_rechazo_suelta_rechazada_definitivamente(self):
        """3º rechazo (2 revisiones fallidas) en rama suelta → 'rechazada' definitiva con nota clara."""
        tid = "NOM1125D-d4"
        self._escribir_progreso({tid: {"estado": "pendiente_aprobacion", "t": _t(60), "revisor": "bloqueante",
                                        "impacto": {"riesgo": "high"}}})
        # Simular 2 intentos previos (2 revisiones fallidas)
        self._escribir_correcciones({tid: {"intentos_rechazo": 2, "nota_original": "objeción sin resolver: la lógica no cubre el caso X"}})

        c = contexto_base(tid, estado="pendiente_aprobacion", revisor="bloqueante", minutos=60)
        with mock.patch.object(L, "decidir", return_value={"accion": "rechazar", "motivo": "impacto alto y objeción sin resolver",
                                                            "pide_jev": False, "objecion": c["objecion"]}):
            decs = [{"tid": tid, "accion": "rechazar", "motivo": "impacto alto y objeción sin resolver",
                     "estado": "pendiente_aprobacion", "contexto": c}]
            A.aplicar(decs)

        corr = self._leer_correcciones()
        self.assertEqual(corr[tid]["estado"], "rechazada")
        self.assertIn("rechazada definitivamente", corr[tid]["nota"])
        self.assertIn("dos revisiones fallidas", corr[tid]["nota"])
        self.assertIn("director de Antigravity", corr[tid]["nota"])
        self.assertIn("objeción sin resolver", corr[tid]["nota"])
        self.assertIn("rama conservada", corr[tid]["nota"])

    def test_rechazo_suelta_primer_intento_pasa_a_revisar(self):
        """1er rechazo en rama suelta → 'revisar' (no 'rechazada' directamente)."""
        tid = "TST1125R"
        self._escribir_progreso({tid: {"estado": "pendiente_aprobacion", "t": _t(60), "revisor": "bloqueante",
                                        "impacto": {"riesgo": "high"}}})

        c = contexto_base(tid, estado="pendiente_aprobacion", revisor="bloqueante", minutos=60)
        with mock.patch.object(L, "decidir", return_value={"accion": "rechazar", "motivo": "impacto alto",
                                                            "pide_jev": False, "objecion": c["objecion"]}):
            decs = [{"tid": tid, "accion": "rechazar", "motivo": "impacto alto",
                     "estado": "pendiente_aprobacion", "contexto": c}]
            A.aplicar(decs)

        corr = self._leer_correcciones()
        self.assertEqual(corr[tid]["estado"], "revisar")
        self.assertEqual(corr[tid]["por"], "antigravity")
        self.assertEqual(corr[tid]["intentos_rechazo"], 1)
        self.assertNotEqual(corr[tid]["estado"], "rechazada")

    def test_nota_explica_motivo_en_lenguaje_llano(self):
        """La nota de rechazo definitivo explica el motivo en lenguaje llano, sin jerga técnica."""
        tid = "NOM1125D-d4"
        self._escribir_progreso({tid: {"estado": "pendiente_aprobacion", "t": _t(60), "revisor": "bloqueante",
                                        "impacto": {"riesgo": "high"}}})
        self._escribir_correcciones({tid: {"intentos_rechazo": 2, "nota_original": "la lógica no cubre el caso X"}})

        c = contexto_base(tid, estado="pendiente_aprobacion", revisor="bloqueante", minutos=60)
        with mock.patch.object(L, "decidir", return_value={"accion": "rechazar", "motivo": "impacto alto",
                                                            "pide_jev": False, "objecion": c["objecion"]}):
            decs = [{"tid": tid, "accion": "rechazar", "motivo": "impacto alto",
                     "estado": "pendiente_aprobacion", "contexto": c}]
            A.aplicar(decs)

        corr = self._leer_correcciones()
        nota = corr[tid]["nota"]
        # Debe ser lenguaje llano
        self.assertIn("rechazada definitivamente", nota.lower())
        self.assertIn("dos revisiones fallidas", nota.lower())
        self.assertIn("director de antigravity", nota.lower())
        self.assertIn("objeción sin resolver", nota.lower())
        self.assertIn("la lógica no cubre el caso x", nota.lower())
        # No debe tener jerga como "NOM1125D pasa a revisión" (esa era la nota del primer paso)
        self.assertNotIn("pasa a revisión", nota)

    def test_rama_conservada_en_todos_los_casos(self):
        """La rama siempre se conserva (nunca se borra) en el flujo de rechazo."""
        for estado_inicial, intentos_previos, estado_esperado in [
            ("esperando_aprobacion", 0, "revisar"),
            ("esperando_aprobacion", 1, "revisar"),
            ("pendiente_aprobacion", 2, "rechazada"),
        ]:
            with self.subTest(estado=estado_inicial, intentos=intentos_previos):
                tid = f"TEST-{estado_inicial}-{intentos_previos}"
                self._escribir_progreso({tid: {"estado": estado_inicial, "t": _t(10), "revisor": "bloqueante",
                                                "impacto": {"riesgo": "high"}}})
                if intentos_previos > 0:
                    self._escribir_correcciones({tid: {"intentos_rechazo": intentos_previos, "nota_original": "motivo"}})

                c = contexto_base(tid, estado=estado_inicial, revisor="bloqueante", minutos=10)
                with mock.patch.object(L, "decidir", return_value={"accion": "rechazar", "motivo": "impacto alto",
                                                                    "pide_jev": False, "objecion": c["objecion"]}):
                    decs = [{"tid": tid, "accion": "rechazar", "motivo": "impacto alto",
                             "estado": estado_inicial, "contexto": c}]
                    A.aplicar(decs)

                corr = self._leer_correcciones()
                self.assertEqual(corr[tid]["estado"], estado_esperado)
                self.assertIn("rama conservada", corr[tid]["nota"])
                self.assertIn(c["_rama"]["rama"], corr[tid]["nota"])


class DecisionLogica(unittest.TestCase):
    """Pruebas de la lógica de decisión en aprobador_logica.py"""

    def test_rechazo_por_impacto_alto_y_objecion_sin_resolver(self):
        """Con revisor bloqueante, intento >= 3 e impacto alto → rechazar."""
        c = {
            "tid": "TEST1c", "estado": "esperando_aprobacion", "minutos": 20,
            "revisor": "bloqueante", "faltan": [], "puertas_ok": True,
            "archivos": ["src/a.ts", "src/b.ts", "src/c.ts", "src/d.ts", "src/e.ts", "src/f.ts", "src/g.ts"],
            "lineas": 100, "riesgo": "high", "reserva": "", "sucesora": None,
            "hermana_en_curso": None, "objecion": "falta caso X", "jev": None,
        }
        d = L.decidir(c)
        self.assertEqual(d["accion"], "rechazar")
        self.assertIn("impacto alto", d["motivo"])
        self.assertIn("objeción sin resolver", d["motivo"])

    def test_esperar_si_intento_menor_3(self):
        """Con revisor bloqueante, intento < 3 → esperar (el desatascador repara)."""
        c = {
            "tid": "TEST2a", "estado": "esperando_aprobacion", "minutos": 20,
            "revisor": "bloqueante", "faltan": [], "puertas_ok": True,
            "archivos": ["src/a.ts"], "lineas": 100, "riesgo": None, "reserva": "",
            "sucesora": None, "hermana_en_curso": None, "objecion": "falta caso X", "jev": None,
        }
        d = L.decidir(c)
        self.assertEqual(d["accion"], "esperar")
        self.assertIn("intento 1 de 3", d["motivo"])

    def test_aprobar_con_seguimiento_si_impacto_bajo(self):
        """Con revisor bloqueante, intento >= 3 e impacto bajo → aprobar_con_seguimiento."""
        c = {
            "tid": "TEST3c", "estado": "esperando_aprobacion", "minutos": 20,
            "revisor": "bloqueante", "faltan": [], "puertas_ok": True,
            "archivos": ["src/a.ts"], "lineas": 100, "riesgo": None, "reserva": "",
            "sucesora": None, "hermana_en_curso": None, "objecion": "falta caso X", "jev": None,
        }
        d = L.decidir(c)
        self.assertEqual(d["accion"], "aprobar_con_seguimiento")
        self.assertIn("impacto bajo", d["motivo"])

    def test_jev_veta_integracion(self):
        """Jev con p >= 0.8 y respuesta 'no' veta la integración."""
        c = {
            "tid": "TEST4", "estado": "esperando_aprobacion", "minutos": 20,
            "revisor": "respondio", "faltan": [], "puertas_ok": True,
            "archivos": ["src/a.ts"], "lineas": 100, "riesgo": None, "reserva": "",
            "sucesora": None, "hermana_en_curso": None, "objecion": "",
            "jev": {"respuesta": "no", "p": 0.9, "medio": "jev-local"},
        }
        d = L.decidir(c)
        self.assertEqual(d["accion"], "rechazar")
        self.assertIn("Jev veta", d["motivo"])

    def test_jev_no_veta_si_p_bajo_o_medio_regla(self):
        """Jev con p < 0.8 o medio='regla' NO veta."""
        for p, medio in [(0.6, "jev-local"), (0.9, "regla"), (0.99, "regla")]:
            with self.subTest(p=p, medio=medio):
                c = {
                    "tid": "TEST5", "estado": "esperando_aprobacion", "minutos": 20,
                    "revisor": "respondio", "faltan": [], "puertas_ok": True,
                    "archivos": ["src/a.ts"], "lineas": 100, "riesgo": None, "reserva": "",
                    "sucesora": None, "hermana_en_curso": None, "objecion": "",
                    "jev": {"respuesta": "no", "p": p, "medio": medio},
                }
                d = L.decidir(c)
                self.assertEqual(d["accion"], "aprobar")

    def test_reservar_alex_para_migraciones_y_claves(self):
        """Migraciones, .env, publicación nativa → reserva_para_alex devuelve motivo."""
        # Probar la función pura directamente
        self.assertIn("migración", L.reserva_para_alex(["supabase/migrations/2026_x.sql"], {}, {}, 0))
        self.assertIn("claves", L.reserva_para_alex([".env.production"], {}, {}, 0))
        self.assertIn("publicación de las apps nativas", L.reserva_para_alex(["native/src-tauri/tauri.conf.json"], {}, {}, 0))
        # Sin reserva
        self.assertEqual(L.reserva_para_alex(["src/a.ts"], {}, {}, 0), "")


class Utilidades(unittest.TestCase):
    """Funciones auxiliares."""

    def test_intento_de_cadena(self):
        self.assertEqual(L.intento_de_cadena("PM1010F2F"), 1)
        self.assertEqual(L.intento_de_cadena("CNS1010Mb"), 2)
        self.assertEqual(L.intento_de_cadena("S1010-TU-LL1c"), 3)
        # "ABC123Xy": 'y' es sufijo válido, 'X' es alnum y no minúscula → 1 + ord('y') - ord('a') = 25
        self.assertEqual(L.intento_de_cadena("ABC123Xy"), 25)
        self.assertEqual(L.intento_de_cadena(""), 1)
        # Sin sufijo válido
        self.assertEqual(L.intento_de_cadena("ABC123"), 1)
        # '3' es alnum y no minúscula, 'x' es sufijo válido → 1 + ord('x') - ord('a') = 24
        self.assertEqual(L.intento_de_cadena("ABC123x"), 24)
        # '1' es alnum y no minúscula, 'x' es sufijo válido → 24
        self.assertEqual(L.intento_de_cadena("ABC-1x"), 24)
        # Sufijo inválido: penúltimo no alnum
        self.assertEqual(L.intento_de_cadena("ABC-x"), 1)

    def test_licencia_libre(self):
        self.assertTrue(L.licencia_libre("MIT"))
        self.assertTrue(L.licencia_libre("Apache-2.0"))
        self.assertTrue(L.licencia_libre("MIT OR Apache-2.0"))
        self.assertTrue(L.licencia_libre("LGPL-3.0"))
        self.assertFalse(L.licencia_libre("GPL-3.0"))
        self.assertFalse(L.licencia_libre("AGPL-3.0"))
        self.assertFalse(L.licencia_libre(""))
        self.assertFalse(L.licencia_libre("UNKNOWN"))

    def test_radio_de_impacto(self):
        self.assertEqual(L.radio_de_impacto(["src/a.ts"], 100), "bajo")
        self.assertEqual(L.radio_de_impacto(["src/app/layout.tsx"], 100), "alto (toca el núcleo: src/app/layout.tsx)")
        self.assertEqual(L.radio_de_impacto([f"src/a{i}.ts" for i in range(10)], 100), "alto (10 archivos)")
        self.assertEqual(L.radio_de_impacto(["src/a.ts"], 700), "alto (700 líneas)")
        self.assertEqual(L.radio_de_impacto(["src/a.ts"], 100, "high"), "alto (grafo del código: high)")

    def test_cambios_de_dependencias(self):
        antes = {"dependencies": {"a": "1.0"}, "devDependencies": {"b": "2.0"}}
        despues = {"dependencies": {"a": "1.1", "c": "3.0"}, "devDependencies": {"b": "2.0", "d": "4.0"}}
        d = L.cambios_de_dependencias(antes, despues)
        self.assertEqual(d["anadidas"], ["c"])
        self.assertEqual(d["cambiadas"], ["a"])
        self.assertEqual(d["quitadas"], [])
        self.assertEqual(d["dev_anadidas"], ["d"])
        self.assertEqual(d["dev_cambiadas"], [])
        self.assertEqual(d["dev_quitadas"], [])

    def test_reserva_para_alex(self):
        # Solo package-lock sin package.json
        self.assertIn("package-lock sin package.json", L.reserva_para_alex(["package-lock.json"], {}, {}, 0))
        # Cambia dependencias de producción
        self.assertIn("cambia o quita dependencias de producción", L.reserva_para_alex(
            ["package.json"], {"cambiadas": ["react"]}, {}, 0))
        # Añade dependencias con licencia no libre
        self.assertIn("licencia no permisiva", L.reserva_para_alex(
            ["package.json"], {"anadidas": ["pkg-gpl"]}, {"pkg-gpl": "GPL-3.0"}, 0))
        # Sin reserva
        self.assertEqual(L.reserva_para_alex(["src/a.ts"], {}, {}, 0), "")


if __name__ == "__main__":
    unittest.main()
