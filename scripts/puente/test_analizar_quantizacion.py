#!/usr/bin/env python3
"""Tests for analizar_quantizacion.py"""
import json
import subprocess
import sys

def test_output_structure():
    result = subprocess.run([sys.executable, "scripts/puente/analizar_quantizacion.py"], capture_output=True, text=True)
    assert result.returncode == 0, f"Script failed: {result.stderr}"
    data = json.loads(result.stdout)
    
    assert "modelos" in data
    assert "cuantizaciones" in data
    assert "resumen" in data
    
    for modelo in data["modelos"]:
        assert "id" in modelo
        assert "nombre" in modelo
        assert "parametros_b" in modelo
        assert "cuantizaciones_seguras" in modelo
        assert "advertencias_precision" in modelo
        assert "optimas_memoria_limitada" in modelo
    
    for q in data["cuantizaciones"]:
        assert "id" in q
        assert "bits_por_peso" in q
        assert "memoria_relativa" in q
        assert "calidad_relativa" in q
    
    assert "total_modelos" in data["resumen"]
    assert "cuantizacion_recomendada_general" in data["resumen"]

if __name__ == "__main__":
    test_output_structure()
    print("All tests passed")
