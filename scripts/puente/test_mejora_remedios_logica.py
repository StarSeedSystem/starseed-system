#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Tests for mejora_remedios_logica.py"""
from __future__ import annotations

import pytest

import mejora_remedios_logica as MRL


class TestResumirRemedios:
    """Tests for resumir_remedios function."""

    def test_libro_vacio(self):
        """Empty book returns empty dict."""
        res = MRL.resumir_remedios([])
        assert res == {}

    def test_entradas_sin_remedio_se_ignoran(self):
        """Entries without remedio are ignored."""
        ahora = 2_000_000_000.0
        libro = [
            {"resultado": "ok", "t": ahora},
            {"remedio": "alivio", "resultado": "ok", "t": ahora},
        ]
        res = MRL.resumir_remedios(libro, ahora=ahora)
        assert "alivio" in res
        assert res["alivio"]["intentos"] == 1

    def test_entradas_mal_formadas_se_ignoran(self):
        """Malformed entries are ignored."""
        ahora = 2_000_000_000.0
        libro = [
            "no es dict",
            {"remedio": "alivio", "resultado": "ok", "t": ahora},
            None,
            {"remedio": "buscar", "resultado": "ok", "t": ahora},
        ]
        res = MRL.resumir_remedios(libro, ahora=ahora)
        assert res["alivio"]["intentos"] == 1
        assert res["buscar"]["intentos"] == 1

    def test_resultados_exito_ok_hecho_resuelto(self):
        """Results 'ok', 'hecho', 'resuelto' count as success."""
        ahora = 2000.0
        libro = [
            {"remedio": "a", "resultado": "ok", "t": 1000.0},
            {"remedio": "a", "resultado": "hecho", "t": 1001.0},
            {"remedio": "a", "resultado": "resuelto", "t": 1002.0},
            {"remedio": "a", "resultado": "no_funciona", "t": 1003.0},
            {"remedio": "a", "resultado": "fallo", "t": 1004.0},
        ]
        res = MRL.resumir_remedios(libro, ahora=ahora)
        assert res["a"]["intentos"] == 5
        assert res["a"]["exitos"] == 3
        assert res["a"]["tasa"] == 0.60

    def test_ventana_dias_descarta_antiguos(self):
        """Entries older than ventana_dias are discarded."""
        ahora = 1_000_000.0  # some reference time
        # 15 days ago = 15 * 86400 = 1,296,000 seconds
        libro = [
            {"remedio": "viejo", "resultado": "ok", "t": ahora - 15 * 86400},
            {"remedio": "nuevo", "resultado": "ok", "t": ahora - 5 * 86400},
        ]
        res = MRL.resumir_remedios(libro, ahora=ahora, ventana_dias=14)
        assert "viejo" not in res
        assert "nuevo" in res
        assert res["nuevo"]["intentos"] == 1

    def test_tasa_redondeada_dos_decimales(self):
        """Rate is rounded to 2 decimal places."""
        ahora = 2_000_000_000.0
        libro = [
            {"remedio": "a", "resultado": "ok", "t": ahora},
            {"remedio": "a", "resultado": "no_funciona", "t": ahora + 1},
            {"remedio": "a", "resultado": "no_funciona", "t": ahora + 2},
        ]
        res = MRL.resumir_remedios(libro, ahora=ahora)
        # 1/3 = 0.333... -> 0.33
        assert res["a"]["tasa"] == 0.33

    def test_multiples_remedios_independientes(self):
        """Multiple remedies tracked independently."""
        ahora = 2_000_000_000.0
        libro = [
            {"remedio": "a", "resultado": "ok", "t": ahora},
            {"remedio": "a", "resultado": "ok", "t": ahora + 1},
            {"remedio": "b", "resultado": "no_funciona", "t": ahora + 2},
        ]
        res = MRL.resumir_remedios(libro, ahora=ahora)
        assert res["a"]["intentos"] == 2
        assert res["a"]["exitos"] == 2
        assert res["a"]["tasa"] == 1.0
        assert res["b"]["intentos"] == 1
        assert res["b"]["exitos"] == 0
        assert res["b"]["tasa"] == 0.0


class TestProponerPausas:
    """Tests for proponer_pausas function."""

    def test_sin_resumen_vacio(self):
        """Empty summary returns empty list."""
        assert MRL.proponer_pausas({}) == []

    def test_pocos_intentos_no_propone(self):
        """Less than minimo_intentos doesn't propose."""
        resumen = {"a": {"intentos": 4, "exitos": 0, "tasa": 0.0}}
        assert MRL.proponer_pausas(resumen, minimo_intentos=5) == []

    def test_tasa_alta_no_propone(self):
        """Rate >= tasa_minima doesn't propose."""
        resumen = {"a": {"intentos": 10, "exitos": 5, "tasa": 0.5}}
        assert MRL.proponer_pausas(resumen, tasa_minima=0.3) == []

    def test_propone_pausar_si_cumple_criterios(self):
        """Proposes pause when attempts >= min and rate < threshold."""
        resumen = {"a": {"intentos": 6, "exitos": 1, "tasa": 0.17}}
        prop = MRL.proponer_pausas(resumen, minimo_intentos=5, tasa_minima=0.3)
        assert len(prop) == 1
        assert prop[0]["remedio"] == "a"
        assert prop[0]["intentos"] == 6
        assert prop[0]["tasa"] == 0.17
        assert prop[0]["propuesta"] == "pausar"
        assert prop[0]["motivo"] == "Falló 5 de 6 intentos."

    def test_ordenado_peor_a_mejor_tasa(self):
        """Sorted from worst to best rate."""
        resumen = {
            "a": {"intentos": 10, "exitos": 1, "tasa": 0.10},
            "b": {"intentos": 10, "exitos": 2, "tasa": 0.20},
            "c": {"intentos": 10, "exitos": 3, "tasa": 0.30},  # not < 0.3
        }
        prop = MRL.proponer_pausas(resumen, minimo_intentos=5, tasa_minima=0.3)
        assert len(prop) == 2
        assert prop[0]["remedio"] == "a"  # 0.10 worse
        assert prop[1]["remedio"] == "b"  # 0.20 better

    def test_cuatro_intentos_cero_exitos_no_propone(self):
        """4 attempts with 0 successes doesn't propose (too few data)."""
        resumen = {"a": {"intentos": 4, "exitos": 0, "tasa": 0.0}}
        assert MRL.proponer_pausas(resumen, minimo_intentos=5) == []


class TestProponerDestacados:
    """Tests for proponer_destacados function."""

    def test_sin_resumen_vacio(self):
        """Empty summary returns empty list."""
        assert MRL.proponer_destacados({}) == []

    def test_pocos_intentos_no_propone(self):
        """Less than minimo_intentos doesn't propose."""
        resumen = {"a": {"intentos": 4, "exitos": 4, "tasa": 1.0}}
        assert MRL.proponer_destacados(resumen, minimo_intentos=5) == []

    def test_tasa_baja_no_propone(self):
        """Rate < tasa_minima doesn't propose."""
        resumen = {"a": {"intentos": 10, "exitos": 5, "tasa": 0.5}}
        assert MRL.proponer_destacados(resumen, tasa_minima=0.8) == []

    def test_propone_destacado_si_cumple_criterios(self):
        """Proposes highlight when attempts >= min and rate >= threshold."""
        resumen = {"a": {"intentos": 10, "exitos": 9, "tasa": 0.90}}
        prop = MRL.proponer_destacados(resumen, minimo_intentos=5, tasa_minima=0.8)
        assert len(prop) == 1
        assert prop[0]["remedio"] == "a"
        assert prop[0]["intentos"] == 10
        assert prop[0]["tasa"] == 0.90
        assert prop[0]["propuesta"] == "destacar"
        assert "Funcionó 9 de 10 intentos" in prop[0]["motivo"]

    def test_ordenado_mejor_a_peor_tasa(self):
        """Sorted from best to worst rate."""
        resumen = {
            "a": {"intentos": 10, "exitos": 9, "tasa": 0.90},
            "b": {"intentos": 10, "exitos": 8, "tasa": 0.80},
            "c": {"intentos": 10, "exitos": 7, "tasa": 0.70},  # not >= 0.8
        }
        prop = MRL.proponer_destacados(resumen, minimo_intentos=5, tasa_minima=0.8)
        assert len(prop) == 2
        assert prop[0]["remedio"] == "a"  # 0.90 better
        assert prop[1]["remedio"] == "b"  # 0.80 worse


if __name__ == "__main__":
    pytest.main([__file__, "-v"])
