import pytest
from boceto_storyboard import boceto_html, guardar
import os

def test_boceto_html_basic():
    storyboard = {
        "titulo": "Test",
        "escenas": [{"n": 1, "duracion_s": 5, "plano": "General", "texto": "Hola"}]
    }
    result = boceto_html(storyboard)
    assert "Escena 1" in result
    assert "Hola" in result
    assert "Total duración: 5s" in result

def test_boceto_html_escaping():
    storyboard = {
        "titulo": "Test",
        "escenas": [{"n": 1, "plano": "P", "texto": "<script>alert(1)</script>"}]
    }
    result = boceto_html(storyboard)
    assert "&lt;script&gt;alert(1)&lt;/script&gt;" in result
    assert "<script>" not in result

def test_boceto_html_limit():
    escenas = [{"n": i, "duracion_s": 1} for i in range(45)]
    storyboard = {"titulo": "Limit", "escenas": escenas}
    result = boceto_html(storyboard)
    assert "Aviso: Se han recortado" in result
    assert "Escena 1" in result
    assert "Escena 40" in result
    assert "Escena 41" not in result

def test_guardar():
    storyboard = {"titulo": "Guardar", "escenas": []}
    ruta = "test_boceto.html"
    from boceto_storyboard import guardar
    guardar(storyboard, ruta)
    assert os.path.exists(ruta)
    os.remove(ruta)
