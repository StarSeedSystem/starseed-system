
import json
import os
import re
import sys
import pytest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import analista as A

CARPETA = "starseed_memory_root/imaginacion/agentes/"

def test_reparacion_rutas_derivadas():
    """Verifica que las tareas derivadas heredan rutas planas."""
    madre_id = "IMG-agentes-critico-direccion-1"
    hija_id = madre_id + "-d1c"
    
    ruta_hija = A._ruta_salida_desde_tarea_id(hija_id)
    
    expected_part = CARPETA
    assert ruta_hija.startswith(expected_part)
    
    nombre_archivo = os.path.basename(ruta_hija)
    assert "/" not in nombre_archivo
    assert nombre_archivo == A._nombre_seguro(hija_id) + ".json"
    
    raiz = "/tmp/fake"
    resultado = A.ruta_salida_segura(raiz, ruta_hija)
    assert resultado is not None


def test_familia_de_tarea_normaliza_ids():
    """Los IDs con derivaciones (-d1, -d1c, -r2) pertenecen a la familia base."""
    assert A._familia_de_tarea("IMG-agentes-critico-direccion-123-d1c") == "IMG-agentes-critico-direccion-123"
    assert A._familia_de_tarea("IRD12013-d3") == "IRD12013"
    assert A._familia_de_tarea("CAN1130A-d2-d2c") == "CAN1130A"
    assert A._familia_de_tarea("IMG-c") == "IMG-c"


def test_ruta_salida_segura_rechaza_subcarpetas():
    """ruta_salida_segura rechaza caminos con subcarpetas."""
    raiz = "/tmp/fake"
    
    # Subcarpeta dentro de agentes
    assert A.ruta_salida_segura(raiz, CARPETA + "sub/x.json") is None
    
    # Ruta absoluta
    assert A.ruta_salida_segura(raiz, "/etc/agentes.json") is None
    
    # Ruta relativa fuera
    assert A.ruta_salida_segura(raiz, "../fuera.json") is None
    
    # Archivo fuera de agentes
    assert A.ruta_salida_segura(raiz, "src/lib/x.json") is None


def test_ruta_salida_segura_acepta_plana_valida():
    """ruta_salida_segura acepta .json plano en agentes/."""
    raiz = "/tmp/fake"
    
    result = A.ruta_salida_segura(raiz, CARPETA + "img-c.json")
    assert result is not None
    assert result[1] == CARPETA + "img-c.json"


def test_salida_ajena_no_se_pisa():
    """Si otra tarea ya usó la salida, no se puede reutilizar."""
    # Simular archivo existente con tarea ajena
    import tempfile
    with tempfile.TemporaryDirectory() as tmp:
        carpeta = os.path.join(tmp, CARPETA)
        os.makedirs(carpeta)
        ruta = os.path.join(carpeta, "otros.json")
        with open(ruta, "w", encoding="utf-8") as f:
            json.dump({"tarea": "OTRA", "propuestas": []}, f)
        
        result = A.ruta_salida_segura(tmp, CARPETA + "otros.json")
        # La ruta es válida, pero _salida_previa detecta que es ajena
        previa, doc = A._salida_previa(ruta, {"id": "NUEVA"})
        assert previa == "ajena"
