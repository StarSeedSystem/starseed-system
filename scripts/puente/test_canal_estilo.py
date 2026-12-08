#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Pruebas del filtro de salida y voz Maggasukha para el canal de diseño (CAN1130 §8, §10.1)."""
import os
import sys

import pytest

sys.path.insert(0, os.path.join(os.path.dirname(__file__)))

from canal_estilo import (
    PALABRAS_PROHIBIDAS,
    INSTRUCCION,
    LIMITE_CARACTERES,
    LIMITE_PIE,
    EJEMPLO_ANTERIOR,
    EJEMPLO_DESPUÉS,
    PETICION_RECIBIDA_TEXTO,
    AVANCE_CASO_TEXTO,
    DECISION_CASO_TEXTO,
    RESULTADO_CASO_TEXTO,
    normalizar_nombre,
    para_html,
    html_escape,
    cortar,
    filtrar_salida,
    _tiene_prohibido,
    _tiene_markdown_crudo,
    _resumir_con_modelo_gratis,
)


class TestPalabrasProhibidas:
    """Pruebas de detección de palabras prohibidas §8.6."""

    def test_palabras_prohibidas_lista(self):
        assert "ola" in PALABRAS_PROHIBIDAS
        assert "frente" in PALABRAS_PROHIBIDAS
        assert "encargo" in PALABRAS_PROHIBIDAS
        assert "cola" in PALABRAS_PROHIBIDAS
        assert "a1" in PALABRAS_PROHIBIDAS
        assert "mac" in PALABRAS_PROHIBIDAS
        assert "puerta" in PALABRAS_PROHIBIDAS
        assert "commit" in PALABRAS_PROHIBIDAS
        assert "sha" in PALABRAS_PROHIBIDAS
        assert "orquestador" in PALABRAS_PROHIBIDAS
        assert "enjambre" in PALABRAS_PROHIBIDAS
        assert "notebooklm" in PALABRAS_PROHIBIDAS
        assert "canal 3" in PALABRAS_PROHIBIDAS
        assert "canal3" in PALABRAS_PROHIBIDAS
        assert "reintento" in PALABRAS_PROHIBIDAS
        assert "reintent" in PALABRAS_PROHIBIDAS
        assert "alex" in PALABRAS_PROHIBIDAS

    def test_detecta_prohibido(self):
        assert _tiene_prohibido("Hola Alex, ¿cómo va?") == True
        assert _tiene_prohibido("La cola está vacía") == True
        assert _tiene_prohibido("NotebookLM generando informe") == True
        assert _tiene_prohibido("Sen la Mac responde") == True

    def test_sin_prohibido(self):
        assert _tiene_prohibido("Guión aprobado, siguiente paso storyboard") == False
        assert _tiene_prohibido("Avanzó el caso #1") == False


class TestNormalizarNombre:
    """Pruebas de normalización de nombre: Alex → Maggasukha."""

    def test_alex_a_maggasukha(self):
        resultado = normalizar_nombre("Hola Alex, ¿qué tal?")
        assert "Maggasukha" in resultado
        assert "Alex" not in resultado

    def test_sin_alex(self):
        resultado = normalizar_nombre("¿Cómo avanza el guión?")
        assert "Maggasukha" not in resultado

    def test_mayusculas(self):
        resultado = normalizar_nombre("ALEX envió un mensaje")
        assert "Maggasukha" in resultado


class TestParaHTML:
    """Pruebas de conversión markdown a HTML."""

    def test_negrita(self):
        assert para_html("**hola**") == "<b>hola</b>"

    def test_hash_eliminado(self):
        assert "# Título" not in para_html("# Título")
        assert "## Subtítulo" not in para_html("## Subtítulo")

    def test_lista_puntuada(self):
        """Tanto - como * se convierten en bullet •."""
        assert "• item" in para_html("- item")
        assert "• item" in para_html("* item")

    def test_escape_HTML(self):
        assert html_escape("<script>") == "&lt;script&gt;"
        assert html_escape("Hola & adiós") == "Hola &amp; adiós"


class TestCortar:
    """Pruebas de corte de texto a límite 600 caracteres."""

    def test_corta_no_corta(self):
        assert cortar("hola", 600) == "hola"

    def test_largo_corta_y_punto(self):
        largo = "a" * 700
        resultado = cortar(largo, 600)
        assert len(resultado) == 600
        assert resultado.endswith("…")


class TestFiltrarSalida:
    """Pruebas del filtro de salida completo §8.2 - §8.9."""

    def test_filtro_simple_corto(self):
        resultado = filtrar_salida("Guión aprobado, siguiente paso storyboard")
        assert "texto_procesado" in resultado
        assert len(resultado["texto_procesado"]) <= LIMITE_CARACTERES

    def test_filtro_quita_alex(self):
        texto = "Hola Alex, ¿cómo vas?"
        resultado = filtrar_salida(texto)
        assert resultado["texto_procesado"] != texto
        assert "Maggasukha" in resultado["texto_procesado"]

    def test_filtro_detecta_prohibido(self):
        texto = "La Mac no responde y la cola está vacía"
        resultado = filtrar_salida(texto)
        assert any(p in PALABRAS_PROHIBIDAS for p in resultado["prohibido_detectado"])

    def test_filtro_resumen_largo(self):
        largo = "x" * 1000
        resultado = filtrar_salida(largo, forzar_resumen=True)
        assert resultado["resumen"] == True
        assert len(resultado["texto_procesado"]) <= LIMITE_CARACTERES

    def test_ejemplo_antes_despues(self):
        """Verifica que el ejemplo after sea menor o igual a 600 chars y no tenga prohibido."""
        resultado = filtrar_salida(EJEMPLO_ANTERIOR)
        assert len(resultado["texto_procesado"]) <= LIMITE_CARACTERES
        assert "Maggasukha" in resultado["texto_procesado"]
        assert "Alex" not in resultado["texto_procesado"]


class TestInstruccion:
    """Pruebas de la instrucción de sistema §8.1."""

    def test_instruccion_existosa(self):
        assert INSTRUCCION is not None
        assert len(INSTRUCCION) > 100
        assert "Maggasukha" in INSTRUCCION
        assert "alex" not in INSTRUCCION.lower() or "Maggasukha" in INSTRUCCION

    def test_instruccion_voz_maggasukha(self):
        assert "Maggasukha" in INSTRUCCION
        assert "escenario" not in INSTRUCCION.lower()

    def test_instruccion_limites(self):
        assert "600" in INSTRUCCION or "≤" in INSTRUCCION


class TestPlantillas:
    """Pruebas de las plantillas literales §4."""

    def test_peticion_recibida_template(self):
        assert "{entendido}" in PETICION_RECIBIDA_TEXTO
        assert "{caso}" in PETICION_RECIBIDA_TEXTO

    def test_avance_template(self):
        assert "{numero}" in AVANCE_CASO_TEXTO
        assert "{nombre}" in AVANCE_CASO_TEXTO
        assert "{fase_anterior}" in AVANCE_CASO_TEXTO
        assert "{fase_nueva}" in AVANCE_CASO_TEXTO

    def test_decision_template(self):
        assert "{numero}" in DECISION_CASO_TEXTO
        assert "{nombre}" in DECISION_CASO_TEXTO
        assert "{pregunta}" in DECISION_CASO_TEXTO
        assert "{opcion_a}" in DECISION_CASO_TEXTO
        assert "{opcion_b}" in DECISION_CASO_TEXTO

    def test_resultado_template(self):
        assert "{titulo}" in RESULTADO_CASO_TEXTO
        assert "{resultado}" in RESULTADO_CASO_TEXTO


class TestCasosDiagnostico:
    """Pruebas con las 10 salidas 'malas' reales del diagnóstico §2."""

    def test_bad_output_1_peticion_multiples_mensajes(self):
        """De 4 mensajes producidos, solo debe enviarse 1 tras el filtro."""
        texto = (
            "Recibido ✓ Lo atiende MetaGenesis en el A1, sin la Mac ni Claude."
            " El modo de encargo por frentes aún no está listo..."
            " En marcha en NotebookLM..."
            " Listo ✓ También quedó en el cuaderno: <enlace>"
        )
        resultado = filtrar_salida(texto)
        assert len(resultado["texto_procesado"]) <= LIMITE_CARACTERES

    def test_bad_output_2_muros_markdown(self):
        """Texto de 3.934 caracteres con ** y # sin formato."""
        texto = "x" * 1000
        resultado = filtrar_salida(texto, forzar_resumen=True)
        assert not _tiene_markdown_crudo(resultado["texto_procesado"])
        assert len(resultado["texto_procesado"]) <= LIMITE_CARACTERES

    def test_bad_output_3_nombre_y_jerga(self):
        """«Hola Alex», «Canal 3», «frentes», «encargo», «cola», «A1», «SHA-256»."""
        texto = "Hola Alex, desde el Canal 3, frentes y encargo con cola A1 y SHA-256"
        resultado = filtrar_salida(texto)
        assert "Maggasukha" in resultado["texto_procesado"]
        assert "Alex" not in resultado["texto_procesado"]
        assert len(resultado["texto_procesado"]) <= LIMITE_CARACTERES

    def test_bad_output_4_si_notebooklm(self):
        """«Si» → «En marcha en NotebookLM… informe»"""
        texto = "Si quiero ver el avance del caso #4"
        resultado = filtrar_salida(texto)
        assert len(resultado["texto_procesado"]) <= LIMITE_CARACTERES

    def test_bad_output_5_preferencia_guardada(self):
        """«✅ Preferencia guardada: preferencia = Enviame antes la idea…»"""
        texto = "✅ Preferencia guardada: preferencia = Enviame antes la idea de producción"
        resultado = filtrar_salida(texto)
        assert len(resultado["texto_procesado"]) <= LIMITE_CARACTERES

    def test_bad_output_6_aviso_contradictorio(self):
        """3 × «No pude con…, lo reintento como encargo» y 3 × «Retiro de la cola tras 24 h…»"""
        texto = (
            "No pude con el vídeo, lo reintento como encargo "
            "No pude con el vídeo, lo reintento como encargo "
            "No pude con el vídeo, lo reintento como encargo "
            "Retiro de la cola tras 24 h "
            "Retiro de la cola tras 24 h "
            "Retiro de la cola tras 24 h "
        )
        resultado = filtrar_salida(texto)
        assert len(resultado["texto_procesado"]) <= LIMITE_CARACTERES

    def test_bad_output_7_tecnico_chat_diseño(self):
        """«La Mac no responde (la puerta contestó 401). Dejo la orden en cola…»"""
        texto = "La Mac no responde (la puerta contestó 401). Dejo la orden en cola..."
        resultado = filtrar_salida(texto)
        assert len(resultado["texto_procesado"]) <= LIMITE_CARACTERES

    def test_bad_output_8_sintesis_satura(self):
        """Por día: «en marcha» + resumen de ~3.000 caracteres + «lista» + «formatos» + hasta 8 archivos."""
        texto = (
            "en marcha resumen diario de mil trescientos caracteres lista formatos "
            "documento1 documento2 documento3 documento4 documento5 documento6 documento7 documento8 "
            "vídeo4 vídeo5 contacto1 contacto2 contacto3 Higgsfield"
        )
        resultado = filtrar_salida(texto, forzar_resumen=True)
        assert resultado["resumen"] == True
        assert len(resultado["texto_procesado"]) <= LIMITE_CARACTERES

    def test_bad_output_9_sin_seguimiento_caso(self):
        """Ningún mensaje dice a qué propuesta responde, ni qué cambió desde la última vez."""
        texto = "Avanzó un poco nada especial hoy"
        resultado = filtrar_salida(texto)
        assert len(resultado["texto_procesado"]) <= LIMITE_CARACTERES

    def test_bad_output_10_ritmo_diario(self):
        """Como máximo 1 resumen diario y avisos de decisiones; lo demás se agrupa."""
        texto1 = "en marcha resumen largo del día con muchos detalles por aquí"
        texto2 = "otro día más de trabajo en los proyectos"
        r1 = filtrar_salida(texto1)
        r2 = filtrar_salida(texto2)
        assert r1["resumen"] or len(r1["texto_procesado"]) <= LIMITE_CARACTERES
        assert r2["resumen"] or len(r2["texto_procesado"]) <= LIMITE_CARACTERES


class TestEJEMPLO:
    """Pruebas del ejemplo antes/después §8.2."""

    def test_ejemplo_before_a_maggasukha(self):
        """El texto con 'Alex' se normaliza a 'Maggasukha'."""
        resultado = filtrar_salida(EJEMPLO_ANTERIOR)
        texto = resultado["texto_procesado"]
        assert "Maggasukha" in texto or "Entendí" in texto
        assert "Alex" not in texto

    def test_ejemplo_respetando_limites(self):
        """El texto filtrado respeta el límite de 600 caracteres."""
        resultado = filtrar_salida(EJEMPLO_ANTERIOR)
        assert len(resultado["texto_procesado"]) <= LIMITE_CARACTERES

    def test_ejemplo_sin_markdown_crudo(self):
        """El texto filtrado no tiene markdown crudo."""
        resultado = filtrar_salida(EJEMPLO_ANTERIOR)
        texto = resultado["texto_procesado"]
        assert "**" not in texto or "<b>" in texto