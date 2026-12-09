#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Tests para tablero_produccion.py — generación de HTML del tablero de casos (sin navegador)."""
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))

import tablero_produccion as mod
from tablero_produccion import (
    agrupar_casos,
    fase_a_texto,
    estado_a_grupo,
    generar_barra_fases,
    escapar_html,
    generar_html_tablero,
    leer_expedientes,
)


CASOS_EJEMPLO = [
    {
        "id": 1,
        "nombre": "Vídeo presentación StarSeed",
        "tipo": "video",
        "fase": 2,
        "estado": "decides",
        "hay": "Guion aprobado",
        "falta": "Storyboard y bocetos 3D",
        "enlace": "https://drive.google.com/file/d/abc123",
        "mensaje_raiz": 1001,
        "historial": [
            {"fecha": "2026-11-28", "que": "Creado", "de": "sistema", "prueba": ""},
            {"fecha": "2026-11-29", "que": "Guion aprobado por Maggasukha", "de": "maggasukha", "prueba": "drive.google.com/..."},
        ],
    },
    {
        "id": 2,
        "nombre": "Infografía arquitectura SOSD",
        "tipo": "infografia",
        "fase": 1,
        "estado": "trabajo",
        "hay": "Investigación hecha",
        "falta": "Guion y storyboard",
        "enlace": "",
        "mensaje_raiz": 1002,
        "historial": [
            {"fecha": "2026-11-27", "que": "Creado", "de": "sistema", "prueba": ""},
        ],
    },
    {
        "id": 3,
        "nombre": "Audio podcast síntesis semanal",
        "tipo": "audio",
        "fase": 5,
        "estado": "listo",
        "hay": "Todo completado",
        "falta": "",
        "enlace": "https://drive.google.com/file/d/def456",
        "mensaje_raiz": 1003,
        "historial": [
            {"fecha": "2026-11-25", "que": "Creado", "de": "sistema", "prueba": ""},
            {"fecha": "2026-11-28", "que": "Entregado", "de": "produccion", "prueba": "drive.google.com/..."},
        ],
    },
    {
        "id": 4,
        "nombre": "Mapa mental gobernanza",
        "tipo": "mapa_mental",
        "fase": 0,
        "estado": "espera",
        "hay": "",
        "falta": "Idea y definición",
        "enlace": "",
        "mensaje_raiz": 1004,
        "historial": [
            {"fecha": "2026-11-30", "que": "Creado", "de": "sistema", "prueba": ""},
        ],
    },
    {
        "id": 5,
        "nombre": "Presentación inversores",
        "tipo": "presentacion",
        "fase": 3,
        "estado": "pausa",
        "hay": "Bocetos 3D listos",
        "falta": "Reanudar producción",
        "enlace": "",
        "mensaje_raiz": 1005,
        "historial": [
            {"fecha": "2026-11-20", "que": "Creado", "de": "sistema", "prueba": ""},
            {"fecha": "2026-11-28", "que": "Pausado por Maggasukha", "de": "maggasukha", "prueba": ""},
        ],
    },
]


def test_fase_a_texto():
    """fase_a_texto mapea 0-5 a nombres correctos."""
    assert fase_a_texto(0) == "Idea"
    assert fase_a_texto(1) == "Guion"
    assert fase_a_texto(2) == "Storyboard"
    assert fase_a_texto(3) == "Bocetos 3D"
    assert fase_a_texto(4) == "Producción"
    assert fase_a_texto(5) == "Entrega"
    assert fase_a_texto(99) == "Fase 99"


def test_estado_a_grupo():
    """estado_a_grupo clasifica cada estado en su grupo visual."""
    assert estado_a_grupo("decides") == "Te toca decidir"
    assert estado_a_grupo("trabajo") == "En trabajo"
    assert estado_a_grupo("espera") == "En espera de tu pedido"
    assert estado_a_grupo("listo") == "Listo"
    assert estado_a_grupo("pausa") == "En espera de tu pedido"
    assert estado_a_grupo("descartado") == "En espera de tu pedido"
    assert estado_a_grupo("desconocido") == "En espera de tu pedido"


def test_agrupar_casos():
    """agrupar_casos devuelve los cuatro grupos en orden fijo con casos correctos."""
    grupos = agrupar_casos(CASOS_EJEMPLO)
    assert list(grupos.keys()) == ["Te toca decidir", "En trabajo", "En espera de tu pedido", "Listo"]
    assert [c["id"] for c in grupos["Te toca decidir"]] == [1]
    assert [c["id"] for c in grupos["En trabajo"]] == [2]
    assert [c["id"] for c in grupos["En espera de tu pedido"]] == [4, 5]
    assert [c["id"] for c in grupos["Listo"]] == [3]


def test_generar_barra_fases():
    """generar_barra_fases produce HTML con 6 segmentos y fase actual marcada."""
    html = generar_barra_fases(2)  # Storyboard (fase 2)
    assert 'class="barra-fases"' in html
    assert html.count('class="segmento"') == 6
    # Fases 0, 1, 2 completadas/actual; 3, 4, 5 pendientes
    assert 'class="segmento completado"' in html  # fase 0
    assert 'class="segmento completado"' in html  # fase 1
    assert 'class="segmento actual"' in html      # fase 2
    assert 'class="segmento pendiente"' in html   # fase 3
    assert 'class="segmento pendiente"' in html   # fase 4
    assert 'class="segmento pendiente"' in html   # fase 5
    # Nombres de fases en tooltips o data-attrs
    assert "Idea" in html
    assert "Guion" in html
    assert "Storyboard" in html
    assert "Bocetos 3D" in html
    assert "Producción" in html
    assert "Entrega" in html


def test_escapar_html():
    """escapar_html neutraliza caracteres peligrosos."""
    assert escapar_html("<script>alert(1)</script>") == "&lt;script&gt;alert(1)&lt;/script&gt;"
    assert escapar_html('"comillas" & <tag>') == "&quot;comillas&quot; &amp; &lt;tag&gt;"
    assert escapar_html("texto normal") == "texto normal"
    assert escapar_html("") == ""


def test_generar_html_tablero_estructura():
    """generar_html_tablero produce HTML válido con estructura esperada."""
    html = generar_html_tablero(CASOS_EJEMPLO, titulo="Tablero de prueba", fecha="2026-11-30")
    # Estructura base
    assert "<!DOCTYPE html>" in html
    assert "<html" in html
    assert "<head>" in html
    assert "<body>" in html
    # Título y fecha
    assert "Tablero de prueba" in html
    assert "2026-11-30" in html
    # Fuentes incrustadas (Inter y Rajdhani)
    assert "Inter" in html
    assert "Rajdhani" in html
    # Símbolo oficial (data-uri o referencia)
    assert "simbolo" in html.lower() or "starseed" in html.lower()
    # Cuatro grupos
    assert "Te toca decidir" in html
    assert "En trabajo" in html
    assert "En espera de tu pedido" in html
    assert "Listo" in html
    # Casos con sus nombres
    assert "Vídeo presentación StarSeed" in html
    assert "Infografía arquitectura SOSD" in html
    assert "Audio podcast síntesis semanal" in html
    assert "Mapa mental gobernanza" in html
    assert "Presentación inversores" in html
    # Barras de fases (6 segmentos por caso)
    assert html.count('class="barra-fases"') == 5
    # Botones de acción (callback_data estilo caso:n:accion)
    assert 'caso:1:' in html or 'caso:1' in html
    assert 'caso:2:' in html or 'caso:2' in html


def test_generar_html_tablero_sin_casos():
    """generar_html_tablero maneja lista vacía."""
    html = generar_html_tablero([], titulo="Vacío", fecha="2026-11-30")
    assert "Te toca decidir" in html
    assert "En trabajo" in html
    assert "En espera de tu pedido" in html
    assert "Listo" in html
    # Grupos vacíos pero presentes
    assert "Sin casos" in html or "vacío" in html.lower() or "ninguno" in html.lower()


def test_leer_expedientes_json(tmp_path):
    """leer_expedientes carga JSON y normaliza campos."""
    ruta = tmp_path / "expedientes.json"
    ruta.write_text(json.dumps(CASOS_EJEMPLO, ensure_ascii=False), encoding="utf-8")
    casos = leer_expedientes(str(ruta))
    assert len(casos) == 5
    assert casos[0]["id"] == 1
    assert casos[0]["nombre"] == "Vídeo presentación StarSeed"
    assert "fase" in casos[0]
    assert "estado" in casos[0]


def test_html_valido_sin_etiquetas_sueltas():
    """El HTML generado no tiene etiquetas sin cerrar obvias."""
    html = generar_html_tablero(CASOS_EJEMPLO)
    # Cada <div> tiene su </div> (aproximado: cuenta de apertura = cierre para tags principales)
    assert html.count("<div") == html.count("</div>")
    assert html.count("<section") == html.count("</section>")
    assert html.count("<li") == html.count("</li>")


if __name__ == "__main__":
    import pytest
    pytest.main([__file__, "-v"])
