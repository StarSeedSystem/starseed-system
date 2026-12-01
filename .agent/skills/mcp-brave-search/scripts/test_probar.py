#!/usr/bin/env python3
"""Pruebas del probe MCP brave-search y de la visibilidad de la skill en git."""

import os
import shutil
import subprocess
import sys
from pathlib import Path

import pytest

_CARPETA = Path(__file__).resolve().parent
_RAIZ = _CARPETA.parents[3]
sys.path.insert(0, str(_CARPETA))

import probar


def test_los_archivos_de_la_skill_no_estan_ignorados():
    """SUP1124: .agent/ ignoraba la skill y la nube devolvía «sin_cambios»."""
    if not shutil.which("git"):
        pytest.skip("sin git en este entorno")
    archivos = [
        ".agent/skills/mcp-brave-search/SKILL.md",
        ".agent/skills/mcp-brave-search/scripts/probar.py",
        ".agent/skills/mcp-brave-search/scripts/test_probar.py",
    ]
    for ruta in archivos:
        hecho = subprocess.run(
            ["git", "-C", str(_RAIZ), "check-ignore", "-q", "--", ruta],
            capture_output=True, text=True, timeout=30,
        )
        assert hecho.returncode != 0, "%s está ignorado por .gitignore" % ruta


def test_simulado_conecta_y_no_filtra_la_clave():
    texto = probar.probar(q="StarSeed OS", simular=True)
    assert "MCP brave-search OK" in texto
    assert "Conexión OK con BRAVE_API_KEY" in texto
    assert probar.CLAVE_FALSA not in texto


def test_simulado_devuelve_resultados_de_busqueda():
    texto = probar.probar(q="hola mundo", simular=True)
    assert probar.RESULTADO_FALSO["url"] in texto
    assert probar.RESULTADO_FALSO["title"] in texto


def test_sin_clave_nombra_la_variable_a_definir():
    guardado = {v: os.environ.get(v) for v in probar.VARIABLES}
    url_guardada = os.environ.get("STARSEED_BRAVE_URL")
    for v in probar.VARIABLES:
        os.environ.pop(v, None)
    os.environ.pop("STARSEED_BRAVE_URL", None)
    try:
        with pytest.raises(ValueError) as fallo:
            probar.probar()
    finally:
        for v, valor in guardado.items():
            if valor is None:
                os.environ.pop(v, None)
            else:
                os.environ[v] = valor
        if url_guardada is None:
            os.environ.pop("STARSEED_BRAVE_URL", None)
        else:
            os.environ["STARSEED_BRAVE_URL"] = url_guardada
    assert "BRAVE_API_KEY" in str(fallo.value)
