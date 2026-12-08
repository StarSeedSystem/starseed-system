#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Pruebas del estilo y filtro de salida del canal (CAN1130E §10)."""
import pytest
import sys
import os

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

try:
    import canal_estilo as CE
except ImportError:
    CE = None

SALIDAS_MALAS = [
    # 1. Nombre equivocado y jerga
    "Hola Alex, el frente de la cola A1 ya terminó el commit.",
    # 2. Markdown crudo
    "**Resultado:** #1 listo. Ver aquí: [enlace](http://test.com)",
    # 3. Muro de texto (> 600 caracteres)
    "Resumen: " + ("blabla " * 100),
    # 4. Jerga técnica y orquestador
    "El orquestador del enjambre lanzó el SHA-256 en la Mac.",
    # 5. Canal 3 y otros nombres internos
    "Desde el Canal 3 te informamos del estado de la puerta.",
    # 6. Saludo largo y repetitivo
    "Hola Maggasukha, espero que estés bien. Aquí tienes el reporte que pediste sobre los frentes.",
    # 7. NotebookLM mencionado innecesariamente
    "He procesado esto en NotebookLM y el resultado es excelente.",
    # 8. Markdown con títulos '#'
    "# Título\nContenido del caso #2.",
    # 9. Mezcla de jerga y nombre Alex
    "Alex, la cola del A1 tiene 5 tareas esperando.",
    # 10. Texto con múltiples errores
    "Hola Alex. El frente #1 en el Canal 3 está en la cola del orquestador. **Listo**."
]

def test_filtro_corrige_nombre():
    if not CE: pytest.skip("canal_estilo.py no existe")
    assert "Alex" not in CE.filtrar("Hola Alex")
    assert "Maggasukha" in CE.filtrar("Hola Alex")

def test_filtro_quita_markdown_crudo():
    if not CE: pytest.skip("canal_estilo.py no existe")
    filtrado = CE.filtrar("**Negrita** y [enlace](http://a.com)")
    assert "**" not in filtrado
    assert "<b>" in filtrado or "Negrita" in filtrado
    assert "[" not in filtrado

def test_filtro_limita_longitud():
    if not CE: pytest.skip("canal_estilo.py no existe")
    largo = "Dato " * 200
    filtrado = CE.filtrar(largo)
    assert len(filtrado) <= 650 # Un poco más por el HTML

def test_filtro_prohibe_jerga():
    if not CE: pytest.skip("canal_estilo.py no existe")
    prohibidas = ["ola", "frente", "cola", "a1", "mac", "puerta", "commit", "sha", "orquestador", "enjambre"]
    for palabra in prohibidas:
        assert palabra not in CE.filtrar(f"El {palabra} está listo").lower()

def test_instruccion_sistema_contiene_principios():
    if not CE: pytest.skip("canal_estilo.py no existe")
    ins = CE.instruccion_sistema()
    assert "Maggasukha" in ins
    assert "6 líneas" in ins or "600 caracteres" in ins
    assert "HTML" in ins

@pytest.mark.parametrize("mala", SALIDAS_MALAS)
def test_salidas_reales_mejoradas(mala):
    if not CE: pytest.skip("canal_estilo.py no existe")
    buena = CE.filtrar(mala)
    # No debe contener nada de la jerga ni el nombre Alex
    assert "Alex" not in buena
    assert "frente" not in buena.lower()
    assert "cola" not in buena.lower()
    assert "**" not in buena
    assert len(buena) < len(mala) or len(buena) < 700
