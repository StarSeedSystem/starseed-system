#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Pruebas del tablero de producción (CAN1130F): HTML, grupos, fases y escape."""
import json
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import tablero_produccion as T


def caso(numero, estado="trabajo", fase=0, **extra):
    datos = {
        "id": numero,
        "nombre": "Caso %d" % numero,
        "estado": estado,
        "fase": fase,
        "hay": "algo hecho",
        "falta": "algo pendiente",
        "enlace": "https://drive.google.com/doc/%d" % numero,
    }
    datos.update(extra)
    return datos


class TestNormalizar:
    def test_clampa_fase_y_estado(self):
        visto = T.normalizar_caso({"id": 3, "fase": 99, "estado": "desconocido"})
        assert visto is not None
        assert visto["fase"] == 5
        assert visto["estado"] == "trabajo"
        bajo = T.normalizar_caso({"id": 4, "fase": -7})
        assert bajo is not None
        assert bajo["fase"] == 0

    def test_ignora_sin_numero_valido(self):
        assert T.normalizar_caso({"nombre": "sin id"}) is None
        assert T.normalizar_caso({"id": "x"}) is None
        assert T.normalizar_caso("texto") is None
        assert T.normalizar_casos([None, {"id": 0}, {"id": 2}])[0]["id"] == 2


class TestGrupos:
    def test_orden_y_destino_de_estados(self):
        casos = [
            caso(5, "listo"),
            caso(4, "pausa"),
            caso(3, "trabajo"),
            caso(2, "decides"),
            caso(1, "descartado"),
        ]
        grupos = T.agrupar(casos)
        assert [g[0] for g in grupos] == ["decides", "trabajo", "espera", "listo"]
        assert [c["id"] for c in grupos[0][3]] == [2]
        assert [c["id"] for c in grupos[1][3]] == [3]
        assert [c["id"] for c in grupos[2][3]] == [4]
        assert [c["id"] for c in grupos[3][3]] == [5]
        assert 1 not in [c["id"] for _, _, _, lista in grupos for c in lista]


class TestHTML:
    def test_pinta_los_cuatro_grupos_en_orden(self):
        html = T.generar_html([caso(1, "decides"), caso(2, "trabajo"), caso(3, "espera"), caso(4, "listo")])
        posiciones = [html.index('data-grupo="%s"' % clave) for clave in ("decides", "trabajo", "espera", "listo")]
        assert posiciones == sorted(posiciones)
        for titulo in ("Te toca decidir", "En trabajo", "En espera de tu pedido", "Listo"):
            assert titulo in html

    def test_barra_de_seis_fases_marca_la_actual(self):
        html = T.generar_html([caso(7, fase=2)])
        assert html.count('data-fase="') >= 6
        assert 'data-fase="2" data-estado="activa"' in html
        assert 'data-fase="0" data-estado="completada"' in html
        assert 'data-fase="5" data-estado="pendiente"' in html
        assert "Fase 3 de 6 · Storyboard" in html

    def test_escapa_texto_y_atributos(self):
        html = T.generar_html(
            [caso(8, nombre='<b>hola & "mundo"</b>', hay="<script>alert(1)</script>", falta="a > b")]
        )
        assert "<b>hola" not in html
        assert "&lt;b&gt;hola &amp; &quot;mundo&quot;&lt;/b&gt;" in html
        assert "<script>alert(1)</script>" not in html
        assert "&lt;script&gt;alert(1)&lt;/script&gt;" in html
        assert "a &gt; b" in html

    def test_descarta_enlaces_peligrosos(self):
        html = T.generar_html([caso(9, enlace="javascript:alert(1)")])
        assert "javascript:" not in html
        assert 'class="enlace"' not in html
        seguro = T.generar_html([caso(10, enlace="https://drive.google.com/x?a=1&b=2")])
        assert "https://drive.google.com/x?a=1&amp;b=2" in seguro

    def test_simbolo_y_fuentes_incrustadas(self):
        html = T.generar_html([caso(1)], fuentes_css="@font-face{font-family:'Inter'}", simbolo="data:image/webp;base64,AAA")
        assert "@font-face" in html
        assert 'src="data:image/webp;base64,AAA"' in html
        sin_assets = T.generar_html([caso(1)])
        assert "class=\"simbolo\"" in sin_assets

    def test_grupos_vacios_no_rompen(self):
        html = T.generar_html([])
        assert html.count('class="grupo"') == 4
        assert html.count("Nada por aquí ahora mismo.") == 4

    def test_caso_minimo_no_rompe(self):
        html = T.generar_html([{"id": 11, "nombre": "Solo nombre"}])
        assert "#11" in html and "Solo nombre" in html


class TestCarga:
    def test_lee_lista_o_objeto_con_casos(self, tmp_path):
        lista = tmp_path / "lista.json"
        lista.write_text(json.dumps([caso(2), caso(1)]), encoding="utf-8")
        assert [c["id"] for c in T.cargar_casos(lista)] == [1, 2]

        objeto = tmp_path / "objeto.json"
        objeto.write_text(json.dumps({"casos": [caso(3)]}), encoding="utf-8")
        assert [c["id"] for c in T.cargar_casos(objeto)] == [3]

    def test_json_roto_devuelve_vacio(self, tmp_path):
        roto = tmp_path / "roto.json"
        roto.write_text("{no es json", encoding="utf-8")
        assert T.cargar_casos(roto) == []
