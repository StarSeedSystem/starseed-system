#!/usr/bin/env python3
"""Tests for analizar_quantizacion.py"""
import json
import subprocess
import sys

def test_output_structure():
    result = subprocess.run([sys.executable, "scripts/puente/analizar_quantizacion.py"], capture_output=True, text=True)
    assert result.returncode == 0, f"Script failed: {result.stderr}"
    data = json.loads(result.stdout)
    
    # Check top-level structure
    assert "modelos" in data
    assert "cuantizaciones" in data
    assert "resumen" in data
    
    # Check modelos
    modelos = data["modelos"]
    assert isinstance(modelos, list)
    assert len(modelos) > 0
    for m in modelos:
        assert "id" in m
        assert "nombre" in m
        assert "parametros_b" in m
        assert "cuantizacion_nativa" in m
    
    # Check cuantizaciones
    cuants = data["cuantizaciones"]
    assert isinstance(cuants, list)
    expected_quants = ["Q2_0", "Q3_0", "Q4_0", "Q5_0", "Q8_0"]
    for q in expected_quants:
        found = next((c for c in cuants if c["id"] == q), None)
        assert found is not None, f"Missing quantization {q}"
        assert "id" in found
        assert "bpp" in found
        assert "compatibilidad" in found
        assert found["compatibilidad"] in ["segura", "advertencia_precision", "no_aplicable", "optima_memoria"]
    
    # Check resumen
    resumen = data["resumen"]
    assert "seguras" in resumen
    assert "advertencias" in resumen
    assert "optimas_memoria" in resumen
    assert "no_aplicables" in resumen

def test_ternary_bonsai_models_present():
    result = subprocess.run([sys.executable, "scripts/puente/analizar_quantizacion.py"], capture_output=True, text=True)
    data = json.loads(result.stdout)
    modelos = data["modelos"]
    ids = [m["id"] for m in modelos]
    # Should have Ternary Bonsai models
    assert any("ternary-bonsai" in id for id in ids)
    assert any("2.5" in m.get("version", "") for m in modelos)

if __name__ == "__main__":
    test_output_structure()
    test_ternary_bonsai_models_present()
    print("All tests passed!")
