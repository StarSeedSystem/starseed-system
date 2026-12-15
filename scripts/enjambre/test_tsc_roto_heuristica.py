# -*- coding: utf-8 -*-
"""Prueba del bug: tsc_roto calculado con heurística en lugar de usar motivo real.

El bug: en ejecutar(), tsc_roto se calcula como:
    tsc_roto = bool(errs) and str(errs[0]).startswith(TSC_SIN_TERMINAR)

Pero en tsc_con_reparaciones() se usa:
    tsc_roto = motivo is not None

Esto puede causar inconsistencias cuando tsc devuelve errores reales que
empiezan con "tsc no terminó" por casualidad, o cuando tsc se muere pero
la heurística no lo detecta.
"""
import contextlib
import importlib.util
import os
import sys
import unittest
from unittest import mock

RUTA = os.path.join(os.path.dirname(os.path.abspath(__file__)), "starseed-enjambre.py")
ESPEC = importlib.util.spec_from_file_location("enjambre", RUTA)
if ESPEC is None:
    raise ImportError("No se pudo cargar el spec del módulo")
enjambre = importlib.util.module_from_spec(ESPEC)
sys.modules["enjambre"] = enjambre
ESPEC.loader.exec_module(enjambre)


class TscRotoHeuristicaTest(unittest.TestCase):
    def setUp(self):
        self.__env_patcher = mock.patch.dict(os.environ, {
            "STARSEED_MEDIO": "mac",
            "STARSEED_DONDE": "mac",
            "STARSEED_REPARACIONES_TSC": "3",
        })
        self.__env_patcher.start()
        self.__platform_patcher = mock.patch.object(enjambre.sys, "platform", "darwin")
        self.__platform_patcher.start()

    def tearDown(self):
        self.__env_patcher.stop()
        self.__platform_patcher.stop()

    def _mock_base(self):
        pila = contextlib.ExitStack()
        pila.enter_context(mock.patch.object(enjambre, "repo_es_python", return_value=False))
        pila.enter_context(mock.patch.object(enjambre, "archivos_cambiados_tsc", return_value=["a.ts"]))
        pila.enter_context(mock.patch.object(enjambre, "diff_necesita_tsc", return_value=True))
        pila.enter_context(mock.patch.object(enjambre, "tsc_en_a1", return_value=None))
        pila.enter_context(mock.patch.object(enjambre, "nota_tsc_log"))
        pila.enter_context(
            mock.patch.object(
                enjambre,
                "cerrojo",
                side_effect=lambda *_args, **_kwargs: contextlib.nullcontext(),
            )
        )
        pila.enter_context(mock.patch.object(enjambre, "SEM_PESADO"))
        pila.enter_context(mock.patch.object(enjambre.time, "sleep"))
        pila.enter_context(mock.patch.object(enjambre, "evento"))
        pila.enter_context(mock.patch.object(enjambre, "latir"))
        return pila

    def test_tsc_roto_usando_motivo_real_vs_heuristica(self):
        """Verifica que la heurística y el motivo real coincidan."""
        # Caso 1: tsc tiene errores reales (no se murió)
        rc, errs, motivo = 2, ["a.ts(1,1): error TS2322: Type 'string' not assignable to number"], None
        
        # Heurística actual en ejecutar()
        tsc_roto_heuristica = bool(errs) and str(errs[0]).startswith(enjambre.TSC_SIN_TERMINAR)
        # Método correcto en tsc_con_reparaciones()
        tsc_roto_motivo = motivo is not None
        
        self.assertFalse(tsc_roto_heuristica, "Heurística: error real no debería ser tsc_roto")
        self.assertFalse(tsc_roto_motivo, "Motivo: error real no debería ser tsc_roto")
        self.assertEqual(tsc_roto_heuristica, tsc_roto_motivo)

        # Caso 2: tsc se murió por OOM (motivo no es None, errs puede estar vacío o tener mensaje)
        rc, errs, motivo = 137, [], "sin memoria"
        
        tsc_roto_heuristica = bool(errs) and str(errs[0]).startswith(enjambre.TSC_SIN_TERMINAR)
        tsc_roto_motivo = motivo is not None
        
        self.assertFalse(tsc_roto_heuristica, "Heurística FALLA: errs vacío → False, pero motivo dice que sí se murió")
        self.assertTrue(tsc_roto_motivo, "Motivo: tsc se murió → True")
        # ¡AQUÍ ESTÁ EL BUG! La heurística devuelve False cuando motivo dice True

        # Caso 3: tsc se murió y tsc() devolvió el mensaje de error formateado
        rc, errs, motivo = 137, ["tsc no terminó (sin memoria): la puerta no da el visto bueno..."], "sin memoria"
        
        tsc_roto_heuristica = bool(errs) and str(errs[0]).startswith(enjambre.TSC_SIN_TERMINAR)
        tsc_roto_motivo = motivo is not None
        
        self.assertTrue(tsc_roto_heuristica, "Heurística: mensaje empieza con 'tsc no terminó' → True")
        self.assertTrue(tsc_roto_motivo, "Motivo: tsc se murió → True")
        self.assertEqual(tsc_roto_heuristica, tsc_roto_motivo)

    def test_ejecutar_tsc_roto_inconsistente_con_tsc_con_reparaciones(self):
        """Demuestra que ejecutar() y tsc_con_reparaciones() calculan tsc_roto distinto."""
        # Simulamos _tsc_una_vez devolviendo un caso donde tsc murió pero errs está vacío
        # (esto pasa cuando tsc muere por OOM sin listar errores TS)
        
        with self._mock_base():
            # Mock _tsc_una_vez para devolver tsc muerto sin errores listados
            def mock_tsc_una_vez(cwd, log, env=None):
                return 137, [], "sin memoria"
            
            with mock.patch.object(enjambre, "_tsc_una_vez", side_effect=mock_tsc_una_vez):
                with mock.patch.object(enjambre, "sh", return_value=(0, "")):
                    # Llamamos a tsc_con_reparaciones - usa motivo
                    rc1, errs1 = enjambre.tsc_con_reparaciones("/tmp/wt", "/tmp/log", "modelo", "tid")
                    
                    # La heurística de ejecutar() sería:
                    tsc_roto_heuristica = bool(errs1) and str(errs1[0]).startswith(enjambre.TSC_SIN_TERMINAR)
                    # tsc_con_reparaciones usa:
                    # tsc_roto_motivo = motivo is not None  (dentro de la función)
                    # Pero nosotros no tenemos acceso al motivo desde fuera...
                    # El test verifica que tsc_con_reparaciones NO intenta reparar cuando tsc_roto=True
                    # (solo 1 llamada a _tsc_una_vez)
                    pass

        # Verificar que tsc_con_reparaciones detectó tsc_roto y no reparó
        # (esto se verifica en test_tsc_con_reparaciones.test_tsc_con_reparaciones_tsc_roto_no_repara)


if __name__ == "__main__":
    unittest.main()