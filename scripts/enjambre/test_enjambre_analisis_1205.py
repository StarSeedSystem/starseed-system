# -*- coding: utf-8 -*-
"""IMG1205A (parte 2): el orquestador corrige la salida, no reintenta lo mal formado, usa la
rotación de escritores en el análisis libre, espera sin proveedores y repara lo atascado.
Sin red, sin procesos reales y con el disco en una carpeta temporal."""
import json
import os
import tempfile
import unittest
from unittest import mock

from test_progreso_irreversible import enjambre as E

CARPETA = "starseed_memory_root/imaginacion/agentes/"


def tarea(tid, salida=None, prompt="encargo"):
    t = {"id": tid, "tipo": "analisis", "modo": "libre", "prompt": prompt}
    if salida is not None:
        t["salida"] = salida
    return t


class Salida(unittest.TestCase):
    def setUp(self):
        d = tempfile.TemporaryDirectory()
        self.addCleanup(d.cleanup)
        self.raiz = d.name

    def corregir(self, t, otras=()):
        return E.corregir_salida_analisis(t, self.raiz, otras)["salida"]

    def test_subcarpeta_o_ausente_pasa_a_ruta_plana_propia(self):
        self.assertEqual(self.corregir(tarea("IMG-a-d1c", CARPETA + "sub/x.json")), CARPETA + "img-a-d1c.json")
        self.assertEqual(self.corregir(tarea("IMG-a-d1")), CARPETA + "img-a-d1.json")

    def test_derivada_no_comparte_la_ruta_de_la_madre(self):
        madre = tarea("IMG-a", CARPETA + "img-a.json")
        self.assertEqual(self.corregir(tarea("IMG-a-d1", madre["salida"]), [madre]), CARPETA + "img-a-d1.json")

    def test_salida_de_otra_familia_no_se_reutiliza(self):
        os.makedirs(os.path.join(self.raiz, CARPETA))
        with open(os.path.join(self.raiz, CARPETA, "x.json"), "w", encoding="utf-8") as f:
            json.dump({"tarea": "OTRA", "propuestas": []}, f)
        self.assertEqual(self.corregir(tarea("IMG-b", CARPETA + "x.json")), CARPETA + "img-b.json")

    def test_salida_valida_y_libre_se_respeta(self):
        self.assertEqual(self.corregir(tarea("IMG-c", CARPETA + "informe.json")), CARPETA + "informe.json")

    def test_id_larguisimo_da_un_nombre_permitido(self):
        ruta = self.corregir(tarea("IMG-" + "a" * 300))
        self.assertIsNotNone(E._analista.ruta_salida_segura(self.raiz, ruta))


class Ejecucion(unittest.TestCase):
    def setUp(self):
        d = tempfile.TemporaryDirectory()
        self.addCleanup(d.cleanup)
        self.estados, self.eventos = [], []
        for nombre, valor in (
            ("ROOT", d.name), ("LOGS", d.name), ("_consejo_jev_analisis", lambda: None),
            ("set_estado", lambda tid, **kw: self.estados.append(kw)),
            ("evento", lambda *a, **k: self.eventos.append(a)),
            ("latir", lambda *a, **k: None),
        ):
            p = mock.patch.object(E, nombre, valor)
            p.start()
            self.addCleanup(p.stop)

    def test_sin_encargo_se_aparta_sin_llamar_al_analista(self):
        with mock.patch.object(E._analista, "ejecutar") as ej:
            E._ejecutar_analisis(tarea("IMG-v", prompt=""))
        ej.assert_not_called()
        self.assertEqual(self.estados[-1]["estado"], "bloqueada")
        self.assertIn("prompt", self.estados[-1]["nota"])

    def _sin_proveedor(self, t, llm, evento=None, set_estado=None, **kw):
        set_estado(t["id"], estado="fallo", nota="todos muertos")
        evento("fallo", t["id"], "análisis libre sin proveedores: todos muertos")

    def test_sin_proveedores_espera_y_reintenta(self):
        vueltas = []

        def ejecutar(t, llm, **kw):
            vueltas.append(1)
            if len(vueltas) == 1:
                return self._sin_proveedor(t, llm, **kw)
            return {"ok": True}

        with mock.patch.object(E._analista, "ejecutar", ejecutar), mock.patch.object(E.time, "sleep") as dormir:
            self.assertEqual(E._ejecutar_analisis(tarea("IMG-e")), {"ok": True})
        self.assertTrue(dormir.called)
        self.assertNotIn("fallo", [e.get("estado") for e in self.estados])
        self.assertNotIn("fallo", [a[0] for a in self.eventos])

    def test_si_nunca_hay_queda_pendiente_no_fallo(self):
        with mock.patch.object(E._analista, "ejecutar", self._sin_proveedor), mock.patch.object(E.time, "sleep"):
            self.assertIsNone(E._ejecutar_analisis(tarea("IMG-n")))
        self.assertEqual(self.estados[-1]["estado"], "pendiente")


class Flota(unittest.TestCase):
    def test_zen_y_agy_entran_en_la_flota(self):
        # El gratuito de Zen sale de la lista viva (ZEN-RETIRAR, 12-12, quitó glm-5.3-flash-free del catálogo):
        # la prueba sigue a la lista y no a un nombre de modelo que puede retirarse.
        gratis = E.MODELOS_ZEN_GRATIS[0]
        pares = E.escritores_para_analisis(
            [gratis, "opencode/claude-de-pago", "agy/gemini-x", "nvidia/z-ai/glm-5.3"])
        self.assertEqual(pares, [gratis, "antigravity/gemini-x", "nvidia/z-ai/glm-5.3"])

    def test_zen_se_llama_por_opencode_y_el_resto_por_http(self):
        with mock.patch.object(E, "_texto_por_opencode", return_value="Z") as z, \
             mock.patch.object(E, "llamar_llm", return_value="H") as h:
            self.assertEqual(E.llamar_llm_analisis("opencode", "big-pickle", "p", timeout=9), "Z")
            self.assertEqual(E.llamar_llm_analisis("nim", "m", "p", timeout=9, max_tokens=500), "H")
        z.assert_called_once_with("opencode/big-pickle", "p", 9)
        h.assert_called_once()


class Reparar(unittest.TestCase):
    PROG = {
        "A": {"estado": "fallo", "tipo": "analisis", "t": "2026-12-05 01:00:00",
              "nota": "ruta de salida no permitida: tiene que ser un .json"},
        "B": {"estado": "fallo", "tipo": "analisis", "t": "2026-12-05 02:00:00",
              "nota": "síntesis libre: todos los modelos gratuitos están muertos, sin clave o sin cuota"},
        "C": {"estado": "fallo", "tipo": "analisis", "t": "2026-12-05 03:00:00",
              "nota": "la salida x.json ya es de otra tarea: no la piso"},
        "D": {"estado": "fallo", "tipo": "analisis", "t": "2026-12-05 03:00:00", "nota": "otra cosa"},
        "E": {"estado": "fallo", "tipo": "analisis", "t": "2026-12-01 03:00:00",
              "nota": "ruta de salida no permitida"},
        "F": {"estado": "commit", "t": "2026-12-05 03:00:00", "nota": "ruta de salida no permitida"},
    }

    def test_solo_las_tres_causas_de_hoy(self):
        self.assertEqual(E.atascadas_de_analisis(self.PROG, "2026-12-05"), ["A", "B", "C"])

    def test_reparar_las_deja_pendientes_y_simular_no_escribe(self):
        hechas = []
        with mock.patch.object(E, "PROG", dict(self.PROG)), \
             mock.patch.object(E, "set_estado", lambda tid, **kw: hechas.append((tid, kw["estado"]))):
            self.assertEqual(E.reparar_analisis("2026-12-05", simular=True), ["A", "B", "C"])
            self.assertEqual(hechas, [])
            E.reparar_analisis("2026-12-05")
        self.assertEqual(hechas, [("A", "pendiente"), ("B", "pendiente"), ("C", "pendiente")])


if __name__ == "__main__":
    unittest.main()
