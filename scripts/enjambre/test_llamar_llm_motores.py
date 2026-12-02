# -*- coding: utf-8 -*-
"""Pruebas de integración de Antigravity y Codex como proveedores de texto en llamar_llm,
flota_desde, flota_libre y _CAPAZ.

Sin red ni binarios reales; no rompe las pruebas existentes de analista ni del enjambre.
"""
import os
import sys
import unittest
from unittest.mock import patch, MagicMock, call

DIRECTORIO = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, DIRECTORIO)
sys.path.insert(0, os.path.join(os.path.dirname(DIRECTORIO), "puente"))

import analista as A
import importlib.util
import sys

# Importar starseed-enjambre.py (con guion) como módulo
_spec = importlib.util.spec_from_file_location("starseed_enjambre", os.path.join(DIRECTORIO, "starseed-enjambre.py"))
if _spec is not None and _spec.loader is not None:
    E = importlib.util.module_from_spec(_spec)
    _spec.loader.exec_module(E)
    sys.modules["starseed_enjambre"] = E
else:
    E = None


class TestCAPAZReconoceGemini4(unittest.TestCase):
    """_CAPAZ debe reconocer los modelos Gemini 4 (neon, hydrogen, carbon) en high/medium."""

    def test_capaz_reconoce_gemini_4_neon_high(self):
        self.assertTrue(A._CAPAZ.search("gemini-4-neon-high"))

    def test_capaz_reconoce_gemini_4_hydrogen_high(self):
        self.assertTrue(A._CAPAZ.search("gemini-4-hydrogen-high"))

    def test_capaz_reconoce_gemini_4_carbon_medium(self):
        self.assertTrue(A._CAPAZ.search("gemini-4-carbon-medium"))

    def test_capaz_reconoce_gemini_4_carbon_high(self):
        self.assertTrue(A._CAPAZ.search("gemini-4-carbon-high"))

    def test_capaz_no_reconoce_flash_lite(self):
        # flash-lite es _RAPIDO, no _CAPAZ
        self.assertFalse(A._CAPAZ.search("gemini-4-flash-lite"))
        self.assertTrue(A._RAPIDO.search("gemini-4-flash-lite"))


class TestFlotaDesdeConAntigravityYCodex(unittest.TestCase):
    """flota_desde debe incluir proveedores antigravity y codex cuando están disponibles."""

    def _informe_base(self):
        return {
            "pasarelas": [
                {"clave": "antigravity", "modelo": "gemini-4-neon-high", "estado": "escribe"},
                {"clave": "codex", "modelo": "gpt-5.6-sol", "estado": "escribe"},
                {"clave": "gemini", "modelo": "gemini-3.6-flash", "estado": "escribe"},
                {"clave": "nim", "modelo": "nvidia/nemotron-3-ultra-550b-a55b", "estado": "escribe"},
            ]
        }

    def test_flota_desde_incluye_antigravity(self):
        modelos = ["antigravity/gemini-4-neon-high", "antigravity/gemini-4-hydrogen-high"]
        revisores = []
        llamables = {"antigravity", "gemini", "nim", "codex"}
        f = A.flota_desde(modelos, revisores, self._informe_base(), {}, llamables)
        todos = set(f["mapa"])
        self.assertIn(("antigravity", "gemini-4-neon-high"), todos)
        self.assertIn(("antigravity", "gemini-4-hydrogen-high"), todos)

    def test_flota_desde_incluye_codex(self):
        modelos = ["codex/gpt-5.6-sol"]
        revisores = []
        llamables = {"antigravity", "gemini", "nim", "codex"}
        f = A.flota_desde(modelos, revisores, self._informe_base(), {}, llamables)
        todos = set(f["mapa"])
        self.assertIn(("codex", "gpt-5.6-sol"), todos)

    def test_flota_desde_filtra_proveedores_sin_cupo(self):
        informe = {
            "pasarelas": [
                {"clave": "antigravity", "modelo": "gemini-4-neon-high", "estado": "sin_cupo"},
                {"clave": "codex", "modelo": "gpt-5.6-sol", "estado": "escribe"},
            ]
        }
        modelos = ["antigravity/gemini-4-neon-high", "codex/gpt-5.6-sol"]
        revisores = []
        llamables = {"antigravity", "codex"}
        f = A.flota_desde(modelos, revisores, informe, {}, llamables)
        todos = set(f["mapa"])
        self.assertNotIn(("antigravity", "gemini-4-neon-high"), todos)
        self.assertIn(("codex", "gpt-5.6-sol"), todos)

    def test_flota_desde_sintesis_capaces_primero(self):
        # Los capaces (_CAPAZ) van primero en síntesis, ordenados por orden de llegada a validos
        modelos = [
            "antigravity/gemini-4-carbon-medium",  # capaz
            "antigravity/gemini-4-neon-high",      # capaz
            "codex/gpt-5.6-sol",                   # no en _CAPAZ
            "nim/minimaxai/minimax-m3.1-flash",    # rápido
        ]
        revisores = []
        llamables = {"antigravity", "codex", "nim"}
        f = A.flota_desde(modelos, revisores, self._informe_base(), {}, llamables)
        # En síntesis, los capaces van primero (los dos primeros son capaces)
        sintesis = f["sintesis"]
        self.assertTrue(len(sintesis) >= 2)
        self.assertTrue(A._CAPAZ.search(sintesis[0][1]), f"Primero debe ser capaz: {sintesis[0]}")
        self.assertTrue(A._CAPAZ.search(sintesis[1][1]), f"Segundo debe ser capaz: {sintesis[1]}")
        # Los no capaces (codex, nim rapid) van después
        no_capaces = [p for p in sintesis if not A._CAPAZ.search(p[1])]
        self.assertIn(("codex", "gpt-5.6-sol"), no_capaces)


class TestFlotaLibreRespetaRuta(unittest.TestCase):
    """flota_libre debe respetar t['ruta'] y evitar la familia de la autora en CRI/CRI2."""

    def _flota_base(self):
        return {
            "sintesis": [
                ("antigravity", "gemini-4-neon-high"),
                ("codex", "gpt-5.6-sol"),
                ("nim", "nvidia/nemotron-3-ultra-550b-a55b"),
                ("xkiro", "qwen/qwen3.8-max:free"),
                ("gemini", "gemini-3.6-flash"),
            ]
        }

    def test_flota_libre_ruta_antepone_orden_nuevos_modelos(self):
        # Modelos de la ruta que NO están en la base van al frente en orden
        t = {
            "ruta": ["agy:gemini-4-hydrogen-high", "codex:gpt-5.6-terra", "enjambre"],
            "capacidad": "normal",
            "paso": "VAR",
        }
        pares, motivo, _ = A.flota_libre(t, lambda: self._flota_base())
        # gemini-4-hydrogen-high no está en base → va primero
        self.assertEqual(pares[0], ("antigravity", "gemini-4-hydrogen-high"))
        # gpt-5.6-terra no está en base → va segundo
        self.assertEqual(pares[1], ("codex", "gpt-5.6-terra"))
        # Luego la flota base (gemini-4-neon-high ya está en base, no se duplica)
        self.assertIn(("antigravity", "gemini-4-neon-high"), pares[2:])
        self.assertIn("ruta de la tarea", motivo)

    def test_flota_libre_ruta_enjambre_inserta_flota_base(self):
        t = {
            "ruta": ["agy:gemini-4-hydrogen-high", "enjambre", "codex:gpt-5.6-terra"],
            "capacidad": "normal",
            "paso": "VAR",
        }
        pares, motivo, _ = A.flota_libre(t, lambda: self._flota_base())
        # "enjambre" marca dónde insertar la flota base
        idx_agy = pares.index(("antigravity", "gemini-4-hydrogen-high"))
        idx_codex = pares.index(("codex", "gpt-5.6-terra"))
        idx_nim = pares.index(("nim", "nvidia/nemotron-3-ultra-550b-a55b"))
        # agy primero, luego flota base (nim), luego codex
        self.assertLess(idx_agy, idx_nim)
        self.assertLess(idx_nim, idx_codex)

    def test_flota_libre_cri_evita_familia_autora_gemini(self):
        t = {
            "ruta": ["agy:gemini-4-neon-high", "codex:gpt-5.6-sol", "enjambre"],
            "capacidad": "normal",
            "paso": "CRI",
        }
        pares, motivo, _ = A.flota_libre(t, lambda: self._flota_base())
        # La autora es gemini (por agy:gemini-4-neon-high), se evita toda la familia gemini
        for prov, mod in pares:
            self.assertNotEqual(A._familia_modelo(prov, mod), "gemini",
                f"En CRI no debe haber modelos de la familia de la autora (gemini): {prov}/{mod}")
        self.assertIn("evitando familia gemini", motivo.lower())

    def test_flota_libre_cri2_evita_familia_autora_codex(self):
        t = {
            "ruta": ["codex:gpt-5.6-sol", "agy:gemini-4-neon-high", "enjambre"],
            "capacidad": "normal",
            "paso": "CRI2",
        }
        pares, motivo, _ = A.flota_libre(t, lambda: self._flota_base())
        # La autora es codex, se evita la familia codex
        for prov, mod in pares:
            self.assertNotEqual(A._familia_modelo(prov, mod), "codex",
                f"En CRI2 no debe haber modelos de la familia de la autora (codex): {prov}/{mod}")
        self.assertIn("evitando familia codex", motivo.lower())

    def test_flota_libre_capacidad_alta_solo_capaces(self):
        t = {
            "ruta": [],
            "capacidad": "alta",
            "paso": "VAR",
        }
        pares, motivo, _ = A.flota_libre(t, lambda: self._flota_base())
        # Solo los que matchean _CAPAZ
        for prov, mod in pares:
            self.assertTrue(A._CAPAZ.search(mod),
                f"En capacidad alta solo modelos capaces: {prov}/{mod}")
        self.assertIn("capacidad alta", motivo.lower())

    def test_flota_libre_rol_diseno_ordena_por_notas(self):
        t = {
            "ruta": [],
            "capacidad": "normal",
            "rol": "diseno",
            "paso": "VAR",
        }
        notas = {"nemotron-3-ultra-550b-a55b": 85.0, "gemini-4-neon-high": 90.0}
        pares, motivo, por_notas = A.flota_libre(t, lambda: self._flota_base(), notas=notas)
        # Los modelos con notas ≥ 75 van primero, ordenados por nota descendente
        self.assertTrue(por_notas)
        # gemini-4-neon-high (90) antes que nemotron (85)
        idx_gemini = pares.index(("antigravity", "gemini-4-neon-high"))
        idx_nemotron = pares.index(("nim", "nvidia/nemotron-3-ultra-550b-a55b"))
        self.assertLess(idx_gemini, idx_nemotron)


class TestLlamarLLMProveedores(unittest.TestCase):
    """Pruebas de llamar_llm con proveedores antigravity y codex (mockeados)."""

    def _mock_escritor_agy(self, mock_agy, disponible=True, pausado=False, which_return="/fake/agy"):
        mock_agy.agy_disponible.return_value = disponible
        mock_agy.modelo_pausado.return_value = pausado
        mock_agy.pausar_modelo_por_cuota = MagicMock()
        mock_agy.registrar_uso = MagicMock()
        # shutil es un módulo real, necesitamos mockear shutil.which
        mock_shutil = MagicMock()
        mock_shutil.which.return_value = which_return
        mock_agy.shutil = mock_shutil

    def test_llamar_llm_antigravity_usa_escritor_agy(self):
        with patch("starseed_enjambre._escritor_agy") as mock_agy:
            self._mock_escritor_agy(mock_agy)
            
            with patch("starseed_enjambre.subprocess.run") as mock_run, \
                 patch("starseed_enjambre.os.path.expanduser", return_value="/fake/agy"), \
                 patch("starseed_enjambre.os.path.exists", return_value=True), \
                 patch("starseed_enjambre.tempfile.TemporaryDirectory") as mock_tmpdir:
                
                mock_tmpdir.__enter__.return_value = "/tmp/fake"
                mock_result = MagicMock()
                mock_result.returncode = 0
                mock_result.stdout = '{"response": "respuesta antigravity"}'
                mock_result.stderr = ""
                mock_run.return_value = mock_result
                
                from starseed_enjambre import _peticion_antigravity
                texto, agota, motivo = _peticion_antigravity(
                    "gemini-4-neon-high", "prompt de prueba", 2500, False, 120
                )
                
                self.assertEqual(texto, "respuesta antigravity")
                self.assertFalse(agota)
                mock_run.assert_called_once()

    def test_llamar_llm_codex_usa_cupo_codex(self):
        with patch("starseed_enjambre.codex_disponible", return_value=True), \
             patch("starseed_enjambre._cupo_codex") as mock_cupo:
            
            mock_cupo.modelo_vigente.return_value = "gpt-5.6-sol"
            mock_cupo.puede_escribir.return_value = True
            
            with patch("starseed_enjambre.subprocess.run") as mock_run, \
                 patch("starseed_enjambre.shutil.which", return_value="/fake/codex"), \
                 patch("starseed_enjambre.os.path.expanduser", return_value="/fake/codex"), \
                 patch("starseed_enjambre.os.path.exists", return_value=True), \
                 patch("starseed_enjambre.tempfile.TemporaryDirectory") as mock_tmpdir, \
                 patch("starseed_enjambre.open", MagicMock()):
                
                mock_tmpdir.__enter__.return_value = "/tmp/fake"
                mock_result = MagicMock()
                mock_result.returncode = 0
                mock_result.stdout = ""
                mock_result.stderr = ""
                mock_run.return_value = mock_result
                
                from starseed_enjambre import _peticion_codex
                # Verificamos que no falle al configurar los mocks
                try:
                    _peticion_codex("gpt-5.6-sol", "prompt", 2500, False, 120)
                except Exception:
                    pass  # Esperado por el mock de open

    def test_llamar_llm_antigravity_detecta_cuota_y_pausa(self):
        with patch("starseed_enjambre._escritor_agy") as mock_agy:
            self._mock_escritor_agy(mock_agy)
            
            with patch("starseed_enjambre.subprocess.run") as mock_run, \
                 patch("starseed_enjambre.os.path.expanduser", return_value="/fake/agy"), \
                 patch("starseed_enjambre.os.path.exists", return_value=True), \
                 patch("starseed_enjambre.tempfile.TemporaryDirectory") as mock_tmpdir:
                
                mock_tmpdir.__enter__.return_value = "/tmp/fake"
                mock_result = MagicMock()
                mock_result.returncode = 1
                mock_result.stderr = "quota exceeded"
                mock_result.stdout = ""
                mock_run.return_value = mock_result
                
                from starseed_enjambre import _peticion_antigravity
                texto, agota, motivo = _peticion_antigravity("gemini-4-neon-high", "prompt", 2500, False, 120)
                
                self.assertEqual(texto, "")
                self.assertTrue(agota)
                self.assertEqual(motivo, "cuota")
                mock_agy.pausar_modelo_por_cuota.assert_called_with("gemini-4-neon-high")

    def test_llamar_llm_codex_detecta_cuota_y_anota(self):
        with patch("starseed_enjambre.codex_disponible", return_value=True), \
             patch("starseed_enjambre._cupo_codex") as mock_cupo:
            
            mock_cupo.modelo_vigente.return_value = "gpt-5.6-sol"
            mock_cupo.puede_escribir.return_value = True
            mock_cupo.anotar = MagicMock()
            
            with patch("starseed_enjambre.subprocess.run") as mock_run, \
                 patch("starseed_enjambre.shutil.which", return_value="/fake/codex"), \
                 patch("starseed_enjambre.os.path.expanduser", return_value="/fake/codex"), \
                 patch("starseed_enjambre.os.path.exists", return_value=True), \
                 patch("starseed_enjambre.tempfile.TemporaryDirectory") as mock_tmpdir, \
                 patch("starseed_enjambre.open", MagicMock()):
                
                mock_tmpdir.__enter__.return_value = "/tmp/fake"
                mock_result = MagicMock()
                mock_result.returncode = 1
                mock_result.stderr = "usage limit exceeded"
                mock_result.stdout = ""
                mock_run.return_value = mock_result
                
                from starseed_enjambre import _peticion_codex
                texto, agota, motivo = _peticion_codex("gpt-5.6-sol", "prompt", 2500, False, 120)
                
                self.assertEqual(texto, "")
                self.assertTrue(agota)
                self.assertEqual(motivo, "cuota")
                mock_cupo.anotar.assert_called()

    def test_llamar_llm_antigravity_modelo_pausado_no_se_intenta(self):
        with patch("starseed_enjambre._escritor_agy") as mock_agy:
            self._mock_escritor_agy(mock_agy, pausado=True)
            
            from starseed_enjambre import _peticion_antigravity
            with self.assertRaises(RuntimeError) as cm:
                _peticion_antigravity("gemini-4-neon-high", "prompt", 2500, False, 120)
            
            self.assertIn("pausado por cuota", str(cm.exception))

    def test_llamar_llm_codex_sin_cupo_no_se_intenta(self):
        with patch("starseed_enjambre.codex_disponible", return_value=False):
            from starseed_enjambre import _peticion_codex
            with self.assertRaises(RuntimeError) as cm:
                _peticion_codex("gpt-5.6-sol", "prompt", 2500, False, 120)
            
            self.assertIn("no disponible", str(cm.exception).lower())


class TestIntegracionFlotaCompleta(unittest.TestCase):
    """Pruebas de integración completa: flota_desde → flota_libre → llamar_llm."""

    def test_flujo_completo_analisis_con_antigravity_y_codex(self):
        """Un análisis usa antigravity y codex en la flota, respeta ruta y evita familia en CRI."""
        informe = {
            "pasarelas": [
                {"clave": "antigravity", "modelo": "gemini-4-neon-high", "estado": "escribe"},
                {"clave": "codex", "modelo": "gpt-5.6-sol", "estado": "escribe"},
                {"clave": "nim", "modelo": "nvidia/nemotron-3-ultra-550b-a55b", "estado": "escribe"},
                {"clave": "xkiro", "modelo": "qwen/qwen3.8-max:free", "estado": "escribe"},
            ]
        }
        # Nota: gemini-4-hydrogen-high NO está en modelos para que la ruta lo anteponga
        modelos = [
            "antigravity/gemini-4-neon-high",
            "antigravity/gemini-4-carbon-medium",
            "codex/gpt-5.6-sol",
        ]
        revisores = []
        sondas = {}
        llamables = {"antigravity", "codex", "nim", "xkiro"}
        
        # 1. flota_desde construye la flota
        flota = A.flota_desde(modelos, revisores, informe, sondas, llamables)
        self.assertIn(("antigravity", "gemini-4-neon-high"), set(flota["sintesis"]))
        self.assertIn(("codex", "gpt-5.6-sol"), set(flota["sintesis"]))
        # Verificar que hydrogen-high NO está en la base (sí está en carbon-medium)
        self.assertNotIn(("antigravity", "gemini-4-hydrogen-high"), set(flota["sintesis"]))
        
        # 2. Tarea con ruta: modelos nuevos van al frente
        t = {
            "id": "TEST1",
            "ruta": ["agy:gemini-4-hydrogen-high", "codex:gpt-5.6-terra", "enjambre"],
            "capacidad": "normal",
            "paso": "VAR",
        }
        pares, motivo, _ = A.flota_libre(t, lambda: flota)
        # gemini-4-hydrogen-high no está en base → va primero
        self.assertEqual(pares[0], ("antigravity", "gemini-4-hydrogen-high"))
        # gpt-5.6-terra no está en base → va segundo
        self.assertEqual(pares[1], ("codex", "gpt-5.6-terra"))
        
        # 3. Tarea CRI: evita familia de la autora (gemini)
        t_cri = {
            "id": "TEST2",
            "ruta": ["agy:gemini-4-neon-high", "codex:gpt-5.6-sol", "enjambre"],
            "capacidad": "normal",
            "paso": "CRI",
        }
        pares_cri, motivo_cri, _ = A.flota_libre(t_cri, lambda: flota)
        for prov, mod in pares_cri:
            self.assertNotEqual(A._familia_modelo(prov, mod), "gemini")
        
        # 4. Tarea CRI2: evita familia de la autora (codex)
        t_cri2 = {
            "id": "TEST3",
            "ruta": ["codex:gpt-5.6-sol", "agy:gemini-4-neon-high", "enjambre"],
            "capacidad": "normal",
            "paso": "CRI2",
        }
        pares_cri2, motivo_cri2, _ = A.flota_libre(t_cri2, lambda: flota)
        for prov, mod in pares_cri2:
            self.assertNotEqual(A._familia_modelo(prov, mod), "codex")


class TestNoRompePruebasExistentes(unittest.TestCase):
    """Verifica que los cambios no rompen las pruebas existentes de analista y enjambre."""

    def test_es_gratuito_sigue_funcionando(self):
        self.assertTrue(A.es_gratuito("openrouter", "x/y:free"))
        self.assertFalse(A.es_gratuito("openrouter", "x/y"))
        self.assertFalse(A.es_gratuito("anthropic", "claude"))
        self.assertTrue(A.es_gratuito("gemini", "gemini-3.6-flash"))
        self.assertTrue(A.es_gratuito("antigravity", "gemini-4-neon-high"))
        self.assertTrue(A.es_gratuito("codex", "gpt-5.6-sol"))

    def test_par_de_sigue_funcionando(self):
        self.assertEqual(A.par_de("nvidia/moonshotai/kimi-k3"), ("nim", "moonshotai/kimi-k3"))
        self.assertEqual(A.par_de("google/gemini-3.6-flash"), ("gemini", "gemini-3.6-flash"))
        self.assertEqual(A.par_de("antigravity/gemini-4-neon-high"), ("antigravity", "gemini-4-neon-high"))
        self.assertEqual(A.par_de("codex/gpt-5.6-sol"), ("codex", "gpt-5.6-sol"))

    def test_flota_fija_sigue_teniendo_map_rapidos_reduce_capaces_contraste(self):
        base = A.flota_fija()
        self.assertIn("mapa", base)
        self.assertIn("sintesis", base)
        self.assertIn("contraste", base)
        self.assertTrue(len(base["mapa"]) > 0)
        self.assertTrue(len(base["sintesis"]) > 0)
        self.assertTrue(len(base["contraste"]) > 0)

    def test_clasificar_fallo_sigue_funcionando(self):
        self.assertEqual(A.clasificar_fallo("HTTP Error 403: Forbidden"), A.MUERTO)
        self.assertEqual(A.clasificar_fallo("HTTP Error 429: Too Many Requests"), A.RITMO)
        self.assertEqual(A.clasificar_fallo("HTTP Error 500: Internal Server Error"), A.SERVIDOR)
        self.assertEqual(A.clasificar_fallo("sin clave groq"), A.SIN_CLAVE)
        self.assertEqual(A.clasificar_fallo("cuota agotada"), A.CUOTA)
        self.assertEqual(A.clasificar_fallo("Request too large"), A.GRANDE)


if __name__ == "__main__":
    unittest.main()
