"""Tests para analizar_quantizacion.py - compatibilidad de cuantización con Ternary Bonsai 2.5"""

import json
import subprocess
import sys


def test_salida_es_json_valido():
    """La salida debe ser JSON válido con estructura esperada."""
    result = subprocess.run(
        [sys.executable, "scripts/puente/analizar_quantizacion.py"],
        capture_output=True,
        text=True,
        cwd="/home/runner/work/_temp/starseed-wt/MP1204"
    )
    assert result.returncode == 0, f"Error: {result.stderr}"
    
    data = json.loads(result.stdout)
    assert isinstance(data, dict), "Salida debe ser un diccionario"
    
    assert "modelos" in data, "Debe tener clave 'modelos'"
    assert "timestamp" in data, "Debe tener clave 'timestamp'"
    assert "version" in data, "Debe tener clave 'version'"


def test_estructura_por_modelo():
    """Cada modelo debe tener su cuantización compatible y advertencias."""
    result = subprocess.run(
        [sys.executable, "scripts/puente/analizar_quantizacion.py"],
        capture_output=True,
        text=True,
        cwd="/home/runner/work/_temp/starseed-wt/MP1204"
    )
    data = json.loads(result.stdout)
    
    for modelo_id, modelo in data["modelos"].items():
        assert "cuantizaciones_seguras" in modelo, f"{modelo_id} debe tener 'cuantizaciones_seguras'"
        assert "cuantizaciones_optimas" in modelo, f"{modelo_id} debe tener 'cuantizaciones_optimas'"
        assert "advertencias_precision" in modelo, f"{modelo_id} debe tener 'advertencias_precision'"
        assert "memoria_limitada" in modelo, f"{modelo_id} debe tener 'memoria_limitada'"
        
        for q in modelo["cuantizaciones_seguras"]:
            assert q in ["Q2_0", "Q3_0", "Q4_0", "Q5_0", "Q8_0", "ternaria_1_58bit"], \
                f"Cuantización inválida: {q}"


def test_solo_cuantizaciones_validas():
    """Las cuantizaciones reportadas deben ser de las definidas."""
    result = subprocess.run(
        [sys.executable, "scripts/puente/analizar_quantizacion.py"],
        capture_output=True,
        text=True,
        cwd="/home/runner/work/_temp/starseed-wt/MP1204"
    )
    data = json.loads(result.stdout)
    
    validas = {"Q2_0", "Q3_0", "Q4_0", "Q5_0", "Q8_0", "ternaria_1_58bit"}
    
    for modelo_id, modelo in data["modelos"].items():
        for q in modelo["cuantizaciones_seguras"]:
            assert q in validas, f"Cuantización no válida en {modelo_id}: {q}"
        for q in modelo["cuantizaciones_optimas"]:
            assert q in validas, f"Cuantización óptima no válida en {modelo_id}: {q}"


def test_ternary_bonsai_25_tiene_resultados():
    """El modelo Ternary Bonsai 2.5 debe estar en los resultados."""
    result = subprocess.run(
        [sys.executable, "scripts/puente/analizar_quantizacion.py"],
        capture_output=True,
        text=True,
        cwd="/home/runner/work/_temp/starseed-wt/MP1204"
    )
    data = json.loads(result.stdout)
    
    assert "ternary_bonsai_2_5" in data["modelos"], "Debe incluir 'ternary_bonsai_2_5'"
    
    modelo = data["modelos"]["ternary_bonsai_2_5"]
    assert isinstance(modelo["cuantizaciones_seguras"], list)
    assert isinstance(modelo["cuantizaciones_optimas"], list)
    assert isinstance(modelo["advertencias_precision"], list)
    assert isinstance(modelo["memoria_limitada"], list)


def test_temporal_es_iso8601():
    """El timestamp debe estar en formato ISO 8601 válido."""
    result = subprocess.run(
        [sys.executable, "scripts/puente/analizar_quantizacion.py"],
        capture_output=True,
        text=True,
        cwd="/home/runner/work/_temp/starseed-wt/MP1204"
    )
    data = json.loads(result.stdout)
    
    from datetime import datetime
    try:
        datetime.fromisoformat(data["timestamp"].replace("Z", "+00:00"))
    except ValueError:
        assert False, f"Timestamp no es ISO 8601 válido: {data['timestamp']}"


def test_version_es_entero():
    """La versión debe ser un entero."""
    result = subprocess.run(
        [sys.executable, "scripts/puente/analizar_quantizacion.py"],
        capture_output=True,
        text=True,
        cwd="/home/runner/work/_temp/starseed-wt/MP1204"
    )
    data = json.loads(result.stdout)
    assert isinstance(data["version"], int), "Versión debe ser entero"


if __name__ == "__main__":
    import pytest
    pytest.main([__file__, "-v"])