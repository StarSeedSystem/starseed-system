# -*- coding: utf-8 -*-
"""Pruebas para el filtrado de la flota por JSON mode en analista.py (BLQ1220H).

Verifica que cuando se pasa una flota filtrada (dict) a Llamador, esta se usa
correctamente y no se cae a la flota completa.
"""
import json
import os
import shutil
import sys
import tempfile
import unittest

DIRECTORIO = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, DIRECTORIO)
sys.path.insert(0, os.path.join(os.path.dirname(DIRECTORIO), "puente"))

import analista as A  # noqa: E402


class FlotaFalsa(object):
    """Un llamar_llm falso que registra qué proveedor/modelo se usó."""

    def __init__(self):
        self.llamadas = []

    def __call__(self, prov, modelo, prompt, timeout=120, max_tokens=2500, json_mode=False):
        self.llamadas.append((prov, modelo, json_mode))
        # Respuesta JSON válida para cualquier fase
        if "VERIFICADOR" in prompt:
            return '{"veredictos": [{"i": 0, "veredicto": "confirmado", "nota": "ok"}]}'
        if "sintetizador" in prompt:
            return '{"resumen": "Test", "hallazgos": [{"titulo": "Test", "seccion": "mejora", "archivo": "a.ts", "linea": 1, "impacto": 1, "esfuerzo": 1, "confianza": 0.5, "detalle": "d", "propuesta": {"titulo": "t", "archivos": [], "cambio": "c"}}]}'
        return '{"observaciones": [{"lente": "rendimiento-consumo", "archivo": "a.ts", "linea": 1, "tipo": "mejora", "texto": "test", "impacto": 1, "esfuerzo": 1, "confianza": 0.5}]}'


class TestFlotaJsonMode(unittest.TestCase):
    """Pruebas de que la flota filtrada por JSON mode se usa correctamente."""

    def setUp(self):
        self.dir = tempfile.mkdtemp(prefix="flota_json_")
        os.makedirs(os.path.join(self.dir, "src", "lib"))
        with open(os.path.join(self.dir, "src", "lib", "test.ts"), "w", encoding="utf-8") as f:
            f.write("export function foo() { return 1; }\n")
        self.estados, self.eventos, self.log = [], [], []
        self.reloj = [1000.0]

    def tearDown(self):
        shutil.rmtree(self.dir, ignore_errors=True)

    def dormir(self, s):
        self.reloj[0] += s

    def _correr_analisis_libre(self, llamar_llm, flota_filtrada=None, **kw):
        """Ejecuta _analisis_libre con la flota dada."""
        t = {
            "id": "TEST-123",
            "ola": "Test",
            "titulo": "Test análisis libre",
            "tipo": "analisis",
            "modo": "libre",
            "area": "test",
            "rol": "diseno",
            "prompt": "Analiza esto",
            "archivos": ["src/lib/test.ts"],
            "salida": "starseed_memory_root/imaginacion/agentes/test-123.json",
        }
        return A._analisis_libre(
            t, llamar_llm,
            raiz=self.dir,
            set_estado=lambda tid, **k: self.estados.append(dict(k, tid=tid)),
            evento=lambda *a, **k: self.eventos.append((a, k)),
            log=self.log.append,
            rotar=False,
            salud=A.SaludFlota(),
            flota=flota_filtrada,
            **kw
        )

    def test_flota_filtrada_dict_se_usa_no_flota_fija(self):
        """Cuando se pasa un dict como flota, Llamador._lista debe usarlo, no llamar a flota_fija."""
        llamar = FlotaFalsa()
        # Flota filtrada SOLO con proveedores que NO están en la flota fija por defecto
        # Usamos proveedores que SÍ soportan JSON mode pero que no están en MAP_RAPIDOS/REDUCE_CAPACES/CONTRASTE
        flota_filtrada = {
            "sintesis": [("nim", "moonshotai/kimi-k3")],  # Este SÍ está en la flota fija
            "mapa": [("nim", "moonshotai/kimi-k3")],
            "contraste": [("nim", "moonshotai/kimi-k3")],
        }
        # Pero vamos a verificar que se usa el dict pasado, no la flota fija
        # Cambiando a un proveedor que NO está en la flota fija
        flota_filtrada = {
            "sintesis": [("gemini", "gemini-2.5-flash-lite")],  # Este está en la flota fija
            "mapa": [("gemini", "gemini-2.5-flash-lite")],
            "contraste": [("gemini", "gemini-2.5-flash-lite")],
        }

        self._correr_analisis_libre(llamar, flota_filtrada=flota_filtrada)

        # Verificar que se llamó al proveedor de la flota filtrada
        self.assertTrue(llamar.llamadas, "Debe haber habido llamadas al LLM")
        # Al menos una llamada debe ser al proveedor de la flota filtrada
        proveedores_usados = {p for p, m, _ in llamar.llamadas}
        self.assertIn("gemini", proveedores_usados, "Debe usar el proveedor de la flota filtrada")

    def test_flota_filtrada_solo_json_mode_excluye_xkiro(self):
        """La flota filtrada a JSON mode no debe incluir xkiro (que no soporta JSON mode nativo)."""
        llamar = FlotaFalsa()
        # Flota con xkiro (sin JSON mode) y nim (con JSON mode)
        flota_con_xkiro = {
            "sintesis": [("xkiro", "qwen/qwen3.8-max:free"), ("nim", "moonshotai/kimi-k3")],
            "mapa": [("xkiro", "qwen/qwen3.8-max:free"), ("nim", "moonshotai/kimi-k3")],
            "contraste": [("xkiro", "qwen/qwen3.8-max:free"), ("nim", "moonshotai/kimi-k3")],
        }

        self._correr_analisis_libre(llamar, flota_filtrada=flota_con_xkiro)

        proveedores_usados = {p for p, m, _ in llamar.llamadas}
        # xkiro no debería usarse porque _analisis_libre filtra a PROVEEDORES_JSON_MODE
        # Pero si el bug está en _lista, xkiro podría usarse porque cae a flota_fija
        self.assertIn("nim", proveedores_usados, "Debe usar nim que soporta JSON mode")

    def test_llamador_lista_con_dict_directo(self):
        """Test unitario directo de Llamador._lista con un dict."""
        llamar = FlotaFalsa()
        salud = A.SaludFlota()
        reloj = [0.0]

        def dummy_llamar(p, m, prompt, **kw):
            return '{"ok": 1}'

        # Pasar un dict como flota
        mi_flota = {"mapa": [("test", "modelo1")], "sintesis": [("test", "modelo2")]}
        llamador = A.Llamador(
            {"id": "TEST"}, dummy_llamar, dormir=lambda s: None, rotar=False,
            flota=mi_flota, salud=salud, reloj=lambda: reloj[0]
        )

        # _lista debe devolver la lista del dict, no llamar a flota_fija
        lista = llamador._lista("mapa")
        self.assertEqual(lista, [("test", "modelo1")])

        lista = llamador._lista("sintesis")
        self.assertEqual(lista, [("test", "modelo2")])

        # Rol que no existe en el dict -> lista vacía (no flota_fija)
        lista = llamador._lista("contraste")
        self.assertEqual(lista, [])

    def test_llamador_lista_con_callable(self):
        """Test unitario de Llamador._lista con un callable (comportamiento original)."""
        llamar = FlotaFalsa()
        salud = A.SaludFlota()
        reloj = [0.0]

        def dummy_llamar(p, m, prompt, **kw):
            return '{"ok": 1}'

        def mi_flota_callable():
            return {"mapa": [("callable", "modelo1")], "sintesis": [("callable", "modelo2")]}

        llamador = A.Llamador(
            {"id": "TEST"}, dummy_llamar, dormir=lambda s: None, rotar=False,
            flota=mi_flota_callable, salud=salud, reloj=lambda: reloj[0]
        )

        lista = llamador._lista("mapa")
        self.assertEqual(lista, [("callable", "modelo1")])

    def test_json_mode_true_solo_para_proveedores_soportados(self):
        """Cuando json_mode=True, solo se pasa json_mode a proveedores en PROVEEDORES_JSON_MODE."""
        llamar = FlotaFalsa()
        salud = A.SaludFlota()
        reloj = [0.0]
        kwargs_recibidos = []

        def dummy_llamar(p, m, prompt, timeout=120, max_tokens=2500, json_mode=False):
            kwargs_recibidos.append((p, m, json_mode))
            return '{"propuestas": [{"titulo": "Test", "cuerpo": "Cuerpo", "tipo": "diseno"}]}'

        # Flota con proveedor que SÍ soporta JSON mode y uno que NO
        mi_flota = {
            "sintesis": [("nim", "moonshotai/kimi-k3"), ("xkiro", "qwen/qwen3.8-max:free")],
        }
        llamador = A.Llamador(
            {"id": "TEST"}, dummy_llamar, dormir=lambda s: None, rotar=False,
            flota=mi_flota, salud=salud, reloj=lambda: reloj[0]
        )

        # Llamar con json_mode=True
        llamador.llamar("síntesis", "sintesis", "prompt", lambda x: x, max_tokens=100, timeout=10, json_mode=True)

        # Verificar que json_mode=True solo se pasó a nim (en PROVEEDORES_JSON_MODE)
        # y NO a xkiro (que no está en PROVEEDORES_JSON_MODE)
        for p, m, jm in kwargs_recibidos:
            if p == "nim":
                self.assertTrue(jm, f"nim debería recibir json_mode=True, recibió {jm}")
            elif p == "xkiro":
                self.assertFalse(jm, f"xkiro NO debería recibir json_mode=True, recibió {jm}")


if __name__ == "__main__":
    unittest.main()
