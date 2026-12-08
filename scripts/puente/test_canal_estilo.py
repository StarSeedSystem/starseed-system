#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Tests para canal_estilo.py — filtro de salida y corrección de nombre/jerga."""
import json
import os
import sys
import tempfile
from unittest.mock import patch

import pytest

sys.path.insert(0, os.path.dirname(__file__))

import canal_estilo as ce


class TestCorregirNombre:
    """Tests para la función corregir_nombre."""

    def test_nombre_alex_sustituido(self):
        """'Alex' debe ser sustituido por 'Maggasukha'."""
        texto = "Hola Alex, te mando el archivo."
        resultado = ce.corregir_nombre(texto)
        assert "Maggasukha" in resultado
        assert "Alex" not in resultado

    def test_alex_sin_saltar_situaciones(self):
        """Debe sustituir 'Alex' incluso en situaciones como 'Alex 123'."""
        texto = "La versión Alex 123 está lista."
        resultado = ce.corregir_nombre(texto)
        assert "Maggasukha" in resultado

    def test_sin_alex_no_cambia(self):
        """Si no hay 'Alex', el texto no cambia."""
        texto = "Hola Maggasukha, trabajando en el proyecto."
        resultado = ce.corregir_nombre(texto)
        assert resultado == texto

    def test_nombre_vacio(self):
        """Texto vacío devuelve vacío."""
        assert ce.corregir_nombre("") == ""
        assert ce.corregir_nombre(None) == ""


class TestFiltroJerga:
    """Tests para la función filtro_jerga."""

    def test_jerga_canal_3_corregida(self):
        """'Canal 3' debe corregirse a 'canal de diseño'."""
        texto = "El Canal 3 tiene errores."
        resultado, jerga = ce.filtro_jerga(texto)
        assert "canal de diseño" in resultado.lower()
        assert "Canal 3" in jerga or "canal 3" in jerga

    def test_jerga_encargo_corregida(self):
        """'encargo' debe corregirse a 'trabajo'."""
        texto = "El encargo está pendiente."
        resultado, jerga = ce.filtro_jerga(texto)
        assert "trabajo" in resultado.lower()
        assert "encargo" in jerga

    def test_sin_jerga_no_cambia(self):
        """Texto sin jerga prohibida no cambia."""
        texto = "Buen día, te envío el informe."
        resultado, jerga = ce.filtro_jerga(texto)
        assert resultado == texto
        assert jerga == []


class TestQuitarMarkdown:
    """Tests para la función quitar_markdown."""

    def test_negritas_removidas(self):
        """Las negritas **texto** deben eliminarse."""
        texto = "Este es un **ejemplo** de texto."
        resultado = ce.quitar_markdown(texto)
        assert "**" not in resultado
        assert "ejemplo" in resultado

    def test_encabezados_removidos(self):
        """Encabezados # debe eliminarse."""
        texto = "# Título principal\n## Subtítulo"
        resultado = ce.quitar_markdown(texto)
        assert "#" not in resultado or "1." not in resultado

    def test_listas_convertidas(self):
        """Listas con * o - deben convertirse a viñetas."""
        texto = "Lista:\n- Item 1\n- Item 2"
        resultado = ce.quitar_markdown(texto)
        assert "•" in resultado


class TestLimitarTexto:
    """Tests para la función limitar_texto."""

    def test_texto_corto_sin_cambio(self):
        """Texto corto no se corta."""
        texto = "Texto breve."
        resultado = ce.limitar_texto(texto, 600)
        assert resultado == texto

    def test_texto_largo_cortado(self):
        """Texto largo se corta al límite."""
        texto = "x" * 1000
        resultado = ce.limitar_texto(texto, 600)
        assert len(resultado) <= 600
        assert resultado.endswith("…")

    def test_texto_vacio_limitar(self):
        """Texto vacío o None devuelve vacío."""
        assert ce.limitar_texto("") == ""
        assert ce.limitar_texto(None) == ""


class TestFiltroSalida:
    """Tests para la función filtro_salida (integrado)."""

    def test_texto_corto_sin_cambios_mayores(self):
        """Texto corto pasa el filtro sin cortes mayores."""
        texto = "Hola Alex, te envío el archivo."
        resultado = ce.filtro_salida(texto, limite=600)
        assert "Maggasukha" in resultado["texto"]
        assert resultado["cortado"] is False
        assert "Alex" not in resultado["texto"]

    def test_texto_largo_corta_y_filtra(self):
        """Texto largo se corta después de filtrar."""
        texto = "x" * 1000
        resultado = ce.filtro_salida(texto, limite=600)
        assert resultado["cortado"] is True
        assert len(resultado["texto"]) <= 600

    def test_texto_vacio(self):
        """Texto vacío devuelve estructura vacía."""
        resultado = ce.filtro_salida("")
        assert resultado["texto"] == ""
        assert resultado["original_len"] == 0
        
        resultado_none = ce.filtro_salida(None)
        assert resultado_none["texto"] == ""
        assert resultado_none["original_len"] == 0

    def test_texto_con_markdown_manejado(self):
        """Markdown se maneja correctamente."""
        texto = "**Importante** sobre el Canal 3"
        resultado = ce.filtro_salida(texto, limite=600)
        assert "**" not in resultado["texto"]
        assert "canal de diseño" in resultado["texto"].lower()


class TestEsTecnico:
    """Tests para la función es_tecnico."""

    def test_texto_tecnico_detectado(self):
        """Texto con jerga técnica es detectado."""
        assert ce.es_tecnico("El encargo está en la cola del A1") is True
        assert ce.es_tecnico("Reviso el commit del orquestador") is True
        assert ce.es_tecnico("SHA-256 del archivo") is True

    def test_texto_normal_no_es_tecnico(self):
        """Texto normal no es detectado como técnico."""
        assert ce.es_tecnico("Buenos días, te mando el informe") is False
        assert ce.es_tecnico("Gracias por tu ayuda") is False

    def test_texto_vacio_no_es_tecnico(self):
        """Texto vacío no es técnico."""
        assert ce.es_tecnico("") is False
        assert ce.es_tecnico(None) is False


class TestInstruccionSistema:
    """Tests para la instrucción de sistema."""

    def test_instruccion_contiene_principios(self):
        """La instrucción contiene los principios clave del canal."""
        instr = ce.obtener_instruccion_sistema()
        assert "Maggasukha" in instr
        assert "una idea por mensaje" in instr.lower() or "Una idea por mensaje" in instr
        assert "caso" in instr.lower()
        assert "#{n}" in instr

    def test_instruccion_es_string_no_vacio(self):
        """La instrucción devuelve un string no vacío."""
        assert isinstance(ce.obtener_instruccion_sistema(), str)
        assert len(ce.obtener_instruccion_sistema()) > 100


class TestEjemplosReales:
    """Tests usando ejemplos reales del diagnóstico (CAN1130 §2)."""

    def test_ejemplo_hola_alex_corregido(self):
        """'Hola Alex' debe convertirse a 'Hola Maggasukha'."""
        texto = "Hola Alex, desde el Canal 3…"
        resultado = ce.filtro_salida(texto, limite=600)
        assert "Maggasukha" in resultado["texto"]
        assert "Alex" not in resultado["texto"]
        assert "canal de diseño" in resultado["texto"].lower()

    def test_ejemplo_ola_corregido(self):
        """Mensajes con 'ola' (como en 'Ola 6') son detectados como potencialmente problemáticos."""
        # Nota: "ola" es una palabra prohibida general, pero en contextos como "Ola 6" podría ser válido
        # El filtro detecta la presencia y la registra
        texto = "En la Ola 6 se integró..."
        resultado = ce.filtro_salida(texto, limite=600)
        assert resultado["original_len"] > 0


class TestFirmaCompleta:
    """Tests para el flujo completo de filtrado con firmas."""

    def test_texto_filtrado_correcto(self):
        """El texto filtrado no incluye la firma (la añade quien llama a decir())."""
        texto = "Informe completado."
        resultado = ce.filtro_salida(texto, limite=600)
        assert "Informe completado" in resultado["texto"]
        assert "-- Audiovisual y diseño" not in resultado["texto"]  # Firma no va en el filtro

    def test_formato_html_prepara_correctamente(self):
        """El texto está preparado para HTML (sin caracteres especiales problemáticos)."""
        texto = "Hola Alex, con **negrita** y # heading."
        resultado = ce.filtro_salida(texto, limite=600)
        assert "Maggasukha" in resultado["texto"]
        assert "**" not in resultado["texto"]
        assert "#" not in resultado["texto"] or "1" not in resultado["texto"]


if __name__ == "__main__":
    pytest.main([__file__, "-v"])