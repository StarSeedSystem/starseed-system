#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""CAN0102A · El filtro de los canales da formato y nunca quita contenido, y toda opción se puede pulsar."""
import json
import re

import pytest

import canal_estilo as CE


def _html_valido(t):
    abiertas = []
    for cierre, nombre in re.findall(r"<(/?)(\w+)[^>]*>", t):
        if cierre:
            assert abiertas and abiertas.pop() == nombre, t
        else:
            abiertas.append(nombre)
    assert not abiertas and not re.search(r"&(?!(?:amp|lt|gt|quot|#x27);)", t) and "**" not in t, t


def test_nombre_y_jerga_se_traducen_sin_borrar_palabras():
    t = CE.en_llano("Alex, el orquestador del enjambre lanzó una ola.\n\nLa Mac y NotebookLM siguen con el encargo; quedó en cola el commit.")
    assert t == ("Maggasukha, el coordinador de agentes del equipo de agentes lanzó una tanda.\n\n"
                 "La Mac y NotebookLM siguen con el encargo; quedó en la lista de espera el cambio.")


@pytest.mark.parametrize("texto", [
    "Las olas del mar y la cola del perro.", "Hola, la puerta de casa y el frente cultural.",
    "Mira `git commit -m ola` y https://x.org/ola-1/enjambre?a=commit", "```\norquestador en cola\n```"])
def test_las_palabras_corrientes_el_codigo_y_los_enlaces_no_se_tocan(texto):
    assert CE.en_llano(texto) == texto


def test_un_texto_largo_llega_entero_y_sin_el_falso_documento():
    partes = ["Párrafo %d con **negrita** y datos suficientes para ocupar sitio. " % i * 6 for i in range(40)]
    salida = CE.trozos("\n\n".join(partes))
    assert len(salida) > 1 and all(len(t) < 4096 for t in salida)
    assert all(any("Párrafo %d con" % i in t for t in salida) for i in range(40))
    assert not any("600 caracteres" in t or "Documento detallado" in t for t in salida)
    for t in salida:
        _html_valido(t)


def test_formato_de_telegram():
    h = CE.a_html("# Plan\n- uno\n* **dos** & <tres>\n\n---\n| a | b |\n|---|---|\n| 1 | 2 |\n`x<y`\n*suave* 2*3*4\n#4 sigue")
    assert h == ("<b>Plan</b>\n• uno\n• <b>dos</b> &amp; &lt;tres&gt;\n\n• a · b\n• 1 · 2\n<code>x&lt;y</code>\n<i>suave</i> 2*3*4\n#4 sigue")
    _html_valido(h)


def test_solo_quedan_enlaces_que_se_abren():
    h = CE.a_html("[Ver](/library?tab=personal&ruta=x) [roto](archivo.md) [bien](https://a.org/b) [a medias](https://a.o")
    assert '<a href="https://starseed-os.vercel.app/library?tab=personal&amp;ruta=x">Ver</a>' in h
    assert " roto " in h and '<a href="https://a.org/b">bien</a>' in h and h.endswith("a medias")


def test_el_html_que_ya_venia_escrito_se_respeta():
    h = CE.a_html('<b>hola</b> <a href="https://a.org/?x=1&y=2">ver</a> <script>')
    assert h == '<b>hola</b> <a href="https://a.org/?x=1&amp;y=2">ver</a> &lt;script&gt;'


@pytest.mark.parametrize("tope", range(40, 130, 7))
def test_cortar_nunca_rompe_una_etiqueta(tope):
    for base in ("<b>hola qué tal</b> &amp; <a href=\"https://a.org\">un enlace</a> " * 5, "a" * 300, "&amp;" * 90):
        t = CE.cortar_html(base, tope)
        assert len(t) <= tope
        _html_valido(t)


def test_texto_plano_conserva_los_enlaces():
    assert CE.texto_plano('<b>a</b> &lt; <a href="https://a.org">ver</a>') == "a < ver (https://a.org)"


PREGUNTA = "¿Por dónde sigo?\n\nA) **Guion**: lo escribo hoy\nB) Bocetos: tardan dos días\nC) Nada por ahora"


def test_las_opciones_se_convierten_en_botones_que_se_leen():
    filas = CE.teclado_opciones(PREGUNTA)["inline_keyboard"]
    assert [f[0]["text"] for f in filas] == ["A · Guion", "B · Bocetos", "C · Nada por ahora"]
    assert [f[0]["callback_data"] for f in filas] == ["opc:A", "opc:B", "opc:C"]
    assert CE.opciones(CE.a_html(PREGUNTA)) == CE.opciones(PREGUNTA)  # igual antes y después de dar formato


@pytest.mark.parametrize("texto", ["1. Hice esto\n2. Y esto otro", "A) una sola", "Plan a) b)", "B) b\nC) c"])
def test_lo_que_no_es_una_eleccion_no_lleva_botones(texto):
    assert CE.teclado_opciones(texto) is None


def test_una_lista_numerada_lleva_botones_solo_si_se_pide_elegir():
    assert CE.teclado_opciones("¿Cuál prefieres?\n1. Azul\n2. Verde")["inline_keyboard"][1][0]["callback_data"] == "opc:2"


def _pulsar(dato, texto=PREGUNTA):
    return {"update_id": 9, "callback_query": {"id": "c", "data": dato, "from": {"id": 5},
                                               "message": {"message_id": 3, "chat": {"id": 7}, "text": texto}}}


def test_pulsar_equivale_a_escribir_la_opcion_y_la_deja_marcada():
    llamadas = []
    u = CE.opcion_como_mensaje(_pulsar("opc:B", CE.texto_plano(CE.a_html(PREGUNTA))), lambda m, d: llamadas.append((m, d)), 100)
    assert u == {"update_id": 9, "message": {"message_id": 3, "chat": {"id": 7}, "from": {"id": 5}, "date": 100,
                                             "text": "Elijo la opción B: Bocetos: tardan dos días"}}
    assert [m for m, _ in llamadas] == ["answerCallbackQuery", "editMessageReplyMarkup"]
    assert json.loads(llamadas[1][1]["reply_markup"])["inline_keyboard"][0][0]["callback_data"] == "opc:hecha"


@pytest.mark.parametrize("dato,texto", [("opc:hecha", PREGUNTA), ("opc:F", PREGUNTA), ("opc:A", "sin opciones")])
def test_un_boton_gastado_contesta_y_no_encarga_nada(dato, texto):
    llamadas = []
    assert CE.opcion_como_mensaje(_pulsar(dato, texto), lambda m, d: llamadas.append(m)) is None
    assert llamadas == ["answerCallbackQuery"]
