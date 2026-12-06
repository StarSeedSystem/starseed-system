#!/usr/bin/env python3
"""Pruebas unitarias para verificar_capacidades.py: assert sobre la estructura del JSON de salida."""

import json
import subprocess
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

import verificar_capacidades as vc


def test_salida_json_estructura():
    """Test que la salida JSON tiene la estructura esperada."""
    # Ejecutar el módulo y capturar salida
    from io import StringIO
    import io
    
    old_stdout = sys.stdout
    sys.stdout = StringIO()
    try:
        vc.main()
        salida = sys.stdout.getvalue()
    finally:
        sys.stdout = old_stdout
    
    # Parsear JSON
    datos = json.loads(salida)
    
    # Assert sobre estructura
    assert "generado" in datos, "Falta 'generado' en la salida"
    assert "neuronas" in datos, "Falta 'neuronas' en la salida"
    assert isinstance(datos["neuronas"], list), "'neuronas' debe ser una lista"
    
    # Verificar al menos una neurona
    assert len(datos["neuronas"]) > 0, "Debe haber al menos una neurona"
    
    neurona = datos["neuronas"][0]
    assert "id" in neurona, "Cada neurona debe tener 'id'"
    assert "nombre" in neurona, "Cada neurona debe tener 'nombre'"
    assert "ram_total_gb" in neurona, "Cada neurona debe tener 'ram_total_gb'"
    assert "ram_libre_gb" in neurona, "Cada neurona debe tener 'ram_libre_gb'"
    assert "modelos_locales" in neurona, "Cada neurona debe tener 'modelos_locales'"
    assert "bonsai_2.5_27B_cabe" in neurona, "Cada neurona debe tener 'bonsai_2.5_27B_cabe'"
    
    # Verificar estructura de modelos_locales
    modelos = neurona["modelos_locales"]
    assert isinstance(modelos, list), "'modelos_locales' debe ser una lista"
    for m in modelos:
        assert "nombre" in m, "Cada modelo debe tener 'nombre'"
        assert "tamano_gb" in m, "Cada modelo debe tener 'tamano_gb'"
        assert "cabe_bonsai_2.5_27B" in m, "Cada modelo debe tener 'cabe_bonsai_2.5_27B'"
    
    print("✓ test_salida_json_estructura")


def test_salida_tiene_cabe_bonsai():
    """Test que verifica que la propiedad bonsai_2.5_27B_cabe es booleano."""
    import subprocess
    resultado = subprocess.run(
        [sys.executable, "scripts/puente/verificar_capacidades.py"],
        capture_output=True, text=True, timeout=30
    )
    assert resultado.returncode == 0, f"Script falló: {resultado.stderr}"
    datos = json.loads(resultado.stdout)
    
    for neurona in datos["neuronas"]:
        assert isinstance(neurona["bonsai_2.5_27B_cabe"], bool), \
            f"bonsai_2.5_27B_cabe debe ser booleano en {neurona['id']}"
    
    print("✓ test_salida_tiene_cabe_bonsai")


def test_salida_ram_es_numerico():
    """Test que RAM total y libre son números."""
    import subprocess
    resultado = subprocess.run(
        [sys.executable, "scripts/puente/verificar_capacidades.py"],
        capture_output=True, text=True, timeout=30
    )
    assert resultado.returncode == 0, f"Script falló: {resultado.stderr}"
    datos = json.loads(resultado.stdout)
    
    for neurona in datos["neuronas"]:
        assert isinstance(neurona["ram_total_gb"], (int, float)), \
            f"ram_total_gb debe ser número en {neurona['id']}"
        assert isinstance(neurona["ram_libre_gb"], (int, float)), \
            f"ram_libre_gb debe ser número en {neurona['id']}"
        assert neurona["ram_libre_gb"] <= neurona["ram_total_gb"], \
            f"RAM libre no puede ser mayor que RAM total en {neurona['id']}"
    
    print("✓ test_salida_ram_es_numerico")


def test_main_imprime_json():
    """Test que main() imprime JSON válido a stdout."""
    import subprocess
    resultado = subprocess.run(
        [sys.executable, "scripts/puente/verificar_capacidades.py"],
        capture_output=True, text=True, timeout=30
    )
    
    assert resultado.returncode == 0, f"main() falló con code {resultado.returncode}: {resultado.stderr}"
    
    # Parsear la salida JSON
    datos = json.loads(resultado.stdout)
    assert "neuronas" in datos, "La salida JSON debe tener 'neuronas'"
    assert len(datos["neuronas"]) > 0, "Debe haber al menos una neurona"
    
    print("✓ test_main_imprime_json")


if __name__ == "__main__":
    test_salida_json_estructura()
    test_salida_tiene_cabe_bonsai()
    test_salida_ram_es_numerico()
    test_main_imprime_json()
    print("\n✅ TODAS LAS PRUEBAS PASARON")