#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Tests para tablero_produccion.py — HTML, grupos, fases, escape, sin navegador."""

import json
import os
import sys
import tempfile
from pathlib import Path
from unittest.mock import Mock, patch, MagicMock

import pytest

sys.path.insert(0, os.path.dirname(__file__))

import tablero_produccion as mod
from tablero_produccion import (
    CASO_EJEMPLO,
    GRUPOS,
    FASES,
    SIMBOLO_SVG,
    FUENTES_BASE64,
    html_escape,
    generar_html_caso,
    generar_html_grupo,
    generar_html_tablero,
    main,
)


CASOS_PRUEBA = [
    {
        "id": 1,
        "nombre": "Vídeo presentación StarSeed",
        "tipo": "video",
        "fase": 3,
        "estado": "trabajo",
        "hay": "Guion aprobado, storyboard en marcha",
        "falta": "Bocetos 3D y producción",
        "enlace": "https://drive.google.com/file/d/abc123/view",
        "mensaje_raiz": 1001,
        "historial": [
            {"fecha": "2026-11-28", "que": "Guion aprobado", "de": "Maggasukha", "prueba": "doc"},
            {"fecha": "2026-11-29", "que": "Storyboard iniciado", "de": "Astra", "prueba": "enlace"},
        ],
    },
    {
        "id": 2,
        "nombre": "Infografía sistema de diseño",
        "tipo": "infographic",
        "fase": 1,
        "estado": "decide",
        "hay": "Idea clara",
        "falta": "Aprobación de Maggasukha para empezar guion",
        "enlace": "",
        "mensaje_raiz": 1002,
        "historial": [
            {"fecha": "2026-11-30", "que": "Propuesta recibida", "de": "Astra", "prueba": ""},
        ],
    },
    {
        "id": 3,
        "nombre": "Audio podcast síntesis",
        "tipo": "audio",
        "fase": 5,
        "estado": "listo",
        "hay": "Audio generado y revisado",
        "falta": "",
        "enlace": "https://drive.google.com/file/d/def456/view",
        "mensaje_raiz": 1003,
        "historial": [
            {"fecha": "2026-11-25", "que": "Guion aprobado", "de": "Maggasukha", "prueba": "doc"},
            {"fecha": "2026-11-28", "que": "Grabado y editado", "de": "Astra", "prueba": "enlace"},
        ],
    },
    {
        "id": 4,
        "nombre": "Storyboard identidad visual",
        "tipo": "storyboard",
        "fase": 2,
        "estado": "espera",
        "hay": "Guion listo",
        "falta": "Material de referencia de Maggasukha",
        "enlace": "",
        "mensaje_raiz": 1004,
        "historial": [
            {"fecha": "2026-11-29", "que": "Guion entregado", "de": "Astra", "prueba": "doc"},
        ],
    },
]


def test_constantes_definidas():
    """Constantes principales existen."""
    assert GRUPOS == ["decide", "trabajo", "espera", "listo"]
    assert len(FASES) == 6
    assert FASES == ["Idea", "Guion", "Storyboard", "Bocetos 3D", "Producción", "Entrega"]
    assert isinstance(SIMBOLO_SVG, str) and len(SIMBOLO_SVG) > 100
    assert "Inter" in FUENTES_BASE64
    assert "Rajdhani" in FUENTES_BASE64


def test_html_escape_basico():
    """html_escape escapa caracteres HTML básicos."""
    assert html_escape("a<b>c") == "a&lt;b&gt;c"
    # Python usa &#x27; para comilla simple
    assert html_escape('a"b\'c') == "a&quot;b&#x27;c"
    assert html_escape("a&b") == "a&amp;b"
    assert html_escape("normal") == "normal"
    assert html_escape("") == ""


def test_html_escape_caracteres_especiales():
    """html_escape maneja caracteres que podrían romper HTML."""
    assert html_escape("<script>alert(1)</script>") == "&lt;script&gt;alert(1)&lt;/script&gt;"
    assert html_escape("a > b & c < d") == "a &gt; b &amp; c &lt; d"
    assert html_escape('onclick="alert(1)"') == "onclick=&quot;alert(1)&quot;"


def test_generar_html_caso_estructura():
    """generar_html_caso produce HTML con estructura correcta."""
    caso = CASOS_PRUEBA[0]
    html = generar_html_caso(caso)

    # Contenedor principal
    assert 'class="caso"' in html
    assert f'data-id="{caso["id"]}"' in html
    assert f'data-fase="{caso["fase"]}"' in html
    assert f'data-estado="{caso["estado"]}"' in html

    # Nombre del caso (escapado)
    assert html_escape(caso["nombre"]) in html

    # Fase actual
    assert FASES[caso["fase"] - 1] in html

    # Barra de 6 fases
    assert 'class="barra-fases"' in html
    for i, fase in enumerate(FASES, 1):
        assert fase in html
        if i <= caso["fase"]:
            assert 'class="fase activa"' in html or f'data-fase="{i}"' in html

    # Qué hay / qué falta
    assert html_escape(caso["hay"]) in html
    assert html_escape(caso["falta"]) in html


def test_generar_html_caso_escape_en_nombre():
    """Nombres con caracteres especiales se escapan en el HTML."""
    caso = {
        "id": 99,
        "nombre": 'Caso "especial" <con> & símbolos',
        "tipo": "video",
        "fase": 1,
        "estado": "decide",
        "hay": "",
        "falta": "",
        "enlace": "",
        "mensaje_raiz": 0,
        "historial": [],
    }
    html = generar_html_caso(caso)
    assert "&quot;especial&quot;" in html
    assert "&lt;con&gt;" in html
    assert "&amp;" in html
    assert 'Caso "especial" <con> & símbolos' not in html  # No debe estar sin escapar


def test_generar_html_caso_grupo_decide():
    """Caso en estado 'decide' va al grupo 'Te toca decidir'."""
    caso = CASOS_PRUEBA[1]  # estado=decide
    html = generar_html_caso(caso)
    assert 'data-grupo="decide"' in html


def test_generar_html_caso_grupo_trabajo():
    """Caso en estado 'trabajo' va al grupo 'En trabajo'."""
    caso = CASOS_PRUEBA[0]  # estado=trabajo
    html = generar_html_caso(caso)
    assert 'data-grupo="trabajo"' in html


def test_generar_html_caso_grupo_espera():
    """Caso en estado 'espera' va al grupo 'En espera de tu pedido'."""
    caso = CASOS_PRUEBA[3]  # estado=espera
    html = generar_html_caso(caso)
    assert 'data-grupo="espera"' in html


def test_generar_html_caso_grupo_listo():
    """Caso en estado 'listo' va al grupo 'Listo'."""
    caso = CASOS_PRUEBA[2]  # estado=listo
    html = generar_html_caso(caso)
    assert 'data-grupo="listo"' in html


def test_generar_html_grupo_estructura():
    """generar_html_grupo produce contenedor con título y casos."""
    casos_grupo = [CASOS_PRUEBA[1]]  # solo decide
    html = generar_html_grupo("decide", "Te toca decidir", casos_grupo)

    assert 'class="grupo"' in html
    assert 'data-grupo="decide"' in html
    assert "Te toca decidir" in html
    assert f'data-id="{CASOS_PRUEBA[1]["id"]}"' in html


def test_generar_html_grupo_vacio():
    """Grupo sin casos muestra mensaje vacío."""
    html = generar_html_grupo("listo", "Listo", [])
    assert 'class="grupo"' in html
    assert "Sin casos en este grupo" in html


def test_generar_html_tablero_estructura_completa():
    """generar_html_tablero produce HTML completo con los 4 grupos."""
    html = generar_html_tablero(CASOS_PRUEBA)

    # Doctype y html
    assert html.startswith("<!DOCTYPE html>")
    assert "<html" in html
    assert "</html>" in html

    # Head con fuentes incrustadas
    assert "@font-face" in html
    assert "Inter" in html
    assert "Rajdhani" in html
    assert "base64" in html

    # Símbolo oficial
    assert SIMBOLO_SVG in html

    # Los 4 grupos con sus títulos humanos
    assert "Te toca decidir" in html
    assert "En trabajo" in html
    assert "En espera de tu pedido" in html
    assert "Listo" in html

    # Cada caso aparece en su grupo
    for caso in CASOS_PRUEBA:
        assert f'data-id="{caso["id"]}"' in html


def test_generar_html_tablero_orden_grupos():
    """Los grupos aparecen en el orden correcto."""
    html = generar_html_tablero(CASOS_PRUEBA)
    idx_decide = html.index("Te toca decidir")
    idx_trabajo = html.index("En trabajo")
    idx_espera = html.index("En espera de tu pedido")
    idx_listo = html.index("Listo")
    assert idx_decide < idx_trabajo < idx_espera < idx_listo


def test_generar_html_tablero_fases_orden():
    """Las 6 fases aparecen en orden en la barra de cada caso."""
    html = generar_html_caso(CASOS_PRUEBA[0])
    indices = [html.index(fase) for fase in FASES]
    assert indices == sorted(indices)


def test_caso_ejemplo_valido():
    """CASO_EJEMPLO tiene todos los campos requeridos."""
    assert "id" in CASO_EJEMPLO
    assert "nombre" in CASO_EJEMPLO
    assert "tipo" in CASO_EJEMPLO
    assert "fase" in CASO_EJEMPLO
    assert "estado" in CASO_EJEMPLO
    assert "hay" in CASO_EJEMPLO
    assert "falta" in CASO_EJEMPLO
    assert "enlace" in CASO_EJEMPLO
    assert "mensaje_raiz" in CASO_EJEMPLO
    assert "historial" in CASO_EJEMPLO
    assert 1 <= CASO_EJEMPLO["fase"] <= 6
    assert CASO_EJEMPLO["estado"] in GRUPOS


def test_main_escribe_archivo(tmp_path, monkeypatch):
    """main escribe el HTML en el archivo de salida."""
    salida = tmp_path / "tablero.html"
    monkeypatch.setattr(sys, "argv", ["tablero_produccion.py", str(salida)])

    # Mock de leer expedientes
    with patch("tablero_produccion.leer_expedientes", return_value=CASOS_PRUEBA):
        main()

    assert salida.exists()
    contenido = salida.read_text(encoding="utf-8")
    assert "<!DOCTYPE html>" in contenido
    assert "Te toca decidir" in contenido


def test_main_sin_argumentos_usa_ruta_defecto(tmp_path, monkeypatch):
    """main sin argumentos usa ruta por defecto ~/.starseed/canal/tablero.html."""
    monkeypatch.setattr(sys, "argv", ["tablero_produccion.py"])
    monkeypatch.setenv("HOME", str(tmp_path))

    # Patch de la función interna que resuelve rutas
    def mock_rutas():
        casa = Path(tmp_path)
        dir_canal = casa / ".starseed" / "canal"
        return dir_canal / "expedientes.json", dir_canal / "tablero.html", dir_canal

    with patch("tablero_produccion._rutas", mock_rutas), \
         patch("tablero_produccion.leer_expedientes", return_value=CASOS_PRUEBA):
        main()

    salida = tmp_path / ".starseed" / "canal" / "tablero.html"
    assert salida.exists()


def test_leer_expedientes_maneja_archivo_faltante(tmp_path, monkeypatch):
    """leer_expedientes devuelve lista vacía si no existe el archivo."""
    def mock_ruta_expedientes():
        return tmp_path / "noexiste.json"
    monkeypatch.setattr(mod, "_ruta_expedientes", mock_ruta_expedientes)
    casos = mod.leer_expedientes()
    assert casos == []


def test_leer_expedientes_lee_json_valido(tmp_path, monkeypatch):
    """leer_expedientes lee y parsea JSON válido."""
    ruta = tmp_path / "expedientes.json"
    ruta.write_text(json.dumps(CASOS_PRUEBA), encoding="utf-8")
    def mock_ruta_expedientes():
        return ruta
    monkeypatch.setattr(mod, "_ruta_expedientes", mock_ruta_expedientes)
    casos = mod.leer_expedientes()
    assert len(casos) == 4
    assert casos[0]["id"] == 1


def test_simbolo_svg_es_valido():
    """SIMBOLO_SVG es un SVG válido con viewBox."""
    assert SIMBOLO_SVG.strip().startswith("<svg")
    assert "viewBox" in SIMBOLO_SVG
    assert SIMBOLO_SVG.strip().endswith("</svg>")


def test_fuentes_base64_tienen_contenido():
    """FUENTES_BASE64 contiene datos base64 para ambas fuentes."""
    for fuente in ["Inter", "Rajdhani"]:
        assert fuente in FUENTES_BASE64
        datos = FUENTES_BASE64[fuente]
        assert isinstance(datos, dict)
        assert "regular" in datos
        assert "bold" in datos
        assert len(datos["regular"]) > 1000  # Base64 de fuente real
        assert len(datos["bold"]) > 1000


if __name__ == "__main__":
    pytest.main([__file__, "-v"])
