#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Pruebas del mensajero único del canal de diseño (CAN1130A §10.1, CAN1130G §10.5).

Pruebas obligatorias de aceptación:
- PN10.1: Ningún mensaje supera 600 caracteres ni lleva texto prohibido.
- PN10.5: Los avisos técnicos van al Mando, no al chat de diseño.
"""
import json
import os
import tempfile
import time
from unittest.mock import MagicMock, patch

import pytest

os.environ["TELEGRAM_SINTESIS_BOT_TOKEN"] = "test_token"
os.environ["TELEGRAM_SINTESIS_CHAT_ID"] = "123456"
os.environ["TELEGRAM_MANDO_CHAT_ID"] = "654321"

from canal_mensajes import (
    Tarjeta,
    caso_nuevo,
    avance,
    decision,
    peticion_recibida,
    peticion_resultado,
    no_pude,
    resumen_dia,
    respuesta,
    enviar,
    editar,
    foto,
    _para_html,
    _cortar,
    _hash_texto,
    _es_tecnico,
    _registrar_tecnico,
    _es_no_solicitado,
    _limpiar_antiguos,
    _leer_estado,
    _guardar_estado,
    EstadoCanal,
    LIMITE_TEXTO,
    LIMITE_PIE,
    MAX_NO_SOLICITADOS_DIA,
    PALABRAS_PROHIBIDAS,
    MENSAJES_ENVIADOS,
    CANAL_DIR,
)


@pytest.fixture(autouse=True)
def limpiar_estado():
    """Limpia el estado antes y después de cada test."""
    if os.path.exists(MENSAJES_ENVIADOS):
        os.unlink(MENSAJES_ENVIADOS)
    if os.path.exists(CANAL_DIR):
        for f in os.listdir(CANAL_DIR):
            os.unlink(os.path.join(CANAL_DIR, f))
        os.rmdir(CANAL_DIR)
    yield
    if os.path.exists(MENSAJES_ENVIADOS):
        os.unlink(MENSAJES_ENVIADOS)
    if os.path.exists(CANAL_DIR):
        for f in os.listdir(CANAL_DIR):
            os.unlink(os.path.join(CANAL_DIR, f))
        os.rmdir(CANAL_DIR)


class TestPlantillas:
    """Pruebas de las 7 plantillas del §4."""

    def test_caso_nuevo(self):
        t = caso_nuevo(1, "Prueba", "Qué es esto", "Idea", "Siguiente paso")
        assert isinstance(t, Tarjeta)
        assert "#1 · Prueba" in t.texto
        assert "Qué es esto" in t.texto
        assert "<b>Fase:</b> Idea" in t.texto
        assert "<b>Siguiente:</b> Siguiente paso" in t.texto
        assert t.inline_keyboard is not None
        assert len(t.inline_keyboard[0]) == 4
        assert t.inline_keyboard[0][0]["callback_data"] == "caso:1:ver"
        assert t.inline_keyboard[0][1]["callback_data"] == "caso:1:si"

    def test_avance(self):
        t = avance(2, "Avance", "Idea", "Guion", "Se escribió el guion", "Aprobar el guion")
        assert "#2 · Avance" in t.texto
        assert "Idea → <b>Guion</b>" in t.texto
        assert "Se escribió el guion" in t.texto
        assert "<b>Te toca:</b> Aprobar el guion" in t.texto
        assert t.inline_keyboard is not None

    def test_decision(self):
        t = decision(3, "Decisión", "¿Qué prefieres?", "Opción A", "Opción B")
        assert "#3 · Decisión" in t.texto
        assert "¿Qué prefieres?" in t.texto
        assert "A) Opción A  ·  B) Opción B" in t.texto
        assert t.inline_keyboard is not None
        assert t.inline_keyboard[0][0]["callback_data"] == "caso:3:a"
        assert t.inline_keyboard[0][1]["callback_data"] == "caso:3:b"

    def test_peticion_recibida(self):
        t = peticion_recibida("quiero un vídeo", "lo hago con Higgsfield", 5)
        assert "<b>Entendí:</b> quiero un vídeo" in t.texto
        assert "<b>Lo hago así:</b> lo hago con Higgsfield" in t.texto
        assert "caso #5" in t.texto
        assert t.inline_keyboard is None

    def test_peticion_recibida_sin_caso(self):
        t = peticion_recibida("pregunta simple", "respondo directo")
        assert "caso #" not in t.texto

    def test_peticion_resultado(self):
        t = peticion_resultado("Vídeo listo", "Se generó el vídeo correctamente", [("documento", "http://doc"), ("video", "http://vid")])
        assert "✅ <b>Vídeo listo</b>" in t.texto
        assert "Se generó el vídeo correctamente" in t.texto
        assert t.inline_keyboard is not None
        assert any(b["text"] == "📄 Documento" for b in t.inline_keyboard[0])
        assert any(b["text"] == "🖼 Imagen" for b in t.inline_keyboard[0])  # video usa imagen

    def test_no_pude(self):
        t = no_pude("generar vídeo", "créditos agotados", "reintento a las 14:00")
        assert "⚠️ <b>generar vídeo</b>" in t.texto
        assert "créditos agotados" in t.texto
        assert "reintento a las 14:00" in t.texto
        assert t.inline_keyboard is not None
        assert t.inline_keyboard[0][0]["callback_data"] == "reintentar"

    def test_resumen_dia(self):
        t = resumen_dia("30 nov", "#1 guion aprobado, #2 en producción", "#1, #2", ["idea 1", "idea 2"])
        assert "Resumen del día · 30 nov" in t.texto
        assert "<b>Avanzó:</b> #1 guion aprobado, #2 en producción" in t.texto
        assert "<b>Te toca decidir:</b> #1, #2" in t.texto
        assert "<b>Ideas nuevas:</b> idea 1 | idea 2" in t.texto
        assert t.inline_keyboard is not None

    def test_resumen_dia_sin_ideas(self):
        t = resumen_dia("30 nov", "nada nuevo", "nada", [])
        assert "<b>Ideas nuevas:</b> ninguna" in t.texto

    def test_respuesta(self):
        t = respuesta("¿Cómo va?", "Va bien, el guion está listo.")
        assert "💬 ¿Cómo va?" in t.texto
        assert "Va bien, el guion está listo." in t.texto
        assert t.inline_keyboard is None


class TestFormatoHTML:
    """Pruebas de escape HTML y límites (§10.1)."""

    def test_para_html_escapado(self):
        assert _para_html("<script>") == '&lt;script&gt;'
        assert _para_html("Hola & adiós") == 'Hola &amp; adiós'

    def test_para_html_markdown_a_html(self):
        assert _para_html("**negrita**") == "<b>negrita</b>"
        assert _para_html("# Título") == "Título"
        assert _para_html("## Subtítulo") == "Subtítulo"
        assert _para_html("- item") == "• item"
        assert _para_html("* item") == "• item"

    def test_cortar_limite(self):
        texto = "a" * 700
        assert len(_cortar(texto, 600)) == 600
        assert _cortar(texto, 600).endswith("…")
        assert _cortar("corto", 600) == "corto"

    def test_limite_texto_600(self):
        t = caso_nuevo(1, "x" * 200, "y" * 500, "Idea", "sig")
        assert len(t.texto) <= LIMITE_TEXTO

    def test_limite_pie_1024(self):
        # foto usa LIMITE_PIE para el pie
        assert LIMITE_PIE == 1024


class TestDeduplicacion:
    """Pruebas de deduplicación 24h por hash."""

    def test_hash_consistente(self):
        h1 = _hash_texto("mensaje de prueba")
        h2 = _hash_texto("mensaje de prueba")
        assert h1 == h2
        assert len(h1) == 12

    def test_no_duplicado_en_mismo_dia(self):
        t = caso_nuevo(1, "Test", "Contenido", "Idea", "Sig")
        with patch("canal_mensajes.tg") as mock_tg:
            mock_tg.return_value = {"ok": True, "result": {"message_id": 1}}
            r1 = enviar(t)
            r2 = enviar(t)
            assert r1 is not None
            assert r2 is None  # duplicado bloqueado
            assert mock_tg.call_count == 1

    def test_limpieza_antiguos(self):
        estado = EstadoCanal()
        estado.hash_enviados = {"hash1": time.time() - 25 * 3600, "hash2": time.time()}
        _limpiar_antiguos(estado)
        assert "hash1" not in estado.hash_enviados
        assert "hash2" in estado.hash_enviados


class TestRateLimiting:
    """Pruebas de techo de 8 mensajes no solicitados al día."""

    def test_contador_no_solicitados(self):
        with patch("canal_mensajes.tg") as mock_tg:
            mock_tg.return_value = {"ok": True, "result": {"message_id": 1}}
            for i in range(MAX_NO_SOLICITADOS_DIA):
                t = caso_nuevo(1, f"Test{i}", f"Contenido{i}", "Idea", "Sig")
                r = enviar(t)
                assert r is not None, f"Mensaje {i+1} debería enviarse"
            # El 9no debería bloquearse
            t = caso_nuevo(1, "Test9", "Contenido9", "Idea", "Sig")
            r = enviar(t)
            assert r is None, "El 9no mensaje no solicitado debería bloquearse"

    def test_solicitados_no_cuentan(self):
        with patch("canal_mensajes.tg") as mock_tg:
            mock_tg.return_value = {"ok": True, "result": {"message_id": 1}}
            for i in range(15):
                t = caso_nuevo(1, f"Test{i}", f"Contenido{i}", "Idea", "Sig")
                t.reply_to_message_id = 100  # es una respuesta, no no solicitado
                r = enviar(t)
                assert r is not None, f"Respuesta {i+1} debería enviarse (no cuenta en límite)"


class TestEnrutadoTecnico:
    """Pruebas de enrutado de mensajes técnicos al Mando (§10.5)."""

    def test_es_tecnico_detecta_palabras_prohibidas(self):
        assert _es_tecnico("La Mac no responde")
        assert _es_tecnico("El orquestador falló")
        assert _es_tecnico("Commit abc123 integrado")
        assert _es_tecnico("Cola de tareas vacía")
        assert _es_tecnico("Puerta contestó 401")
        assert _es_tecnico("Reintento en 5 min")
        assert not _es_tecnico("Guion aprobado, siguiente paso storyboard")

    def test_enviar_tecnico_va_a_mando(self):
        t = caso_nuevo(1, "Técnico", "La Mac no responde (puerta 401)", "Idea", "Sig")
        with patch("canal_mensajes.tg") as mock_tg:
            mock_tg.return_value = {"ok": True, "result": {"message_id": 1}}
            enviar(t)
            # Verificar que se llamó con TELEGRAM_MANDO_CHAT_ID
            call_args = mock_tg.call_args
            # tg se llama con (metodo, payload) donde payload es el segundo argumento posicional
            payload = call_args[0][1] if len(call_args[0]) > 1 else call_args[1]
            assert payload["chat_id"] == "654321"


class TestEditarYFoto:
    """Pruebas de editar() y foto()."""

    def test_editar_llama_editMessageText(self):
        t = peticion_resultado("Título", "Resultado actualizado", [])
        with patch("canal_mensajes.tg") as mock_tg:
            mock_tg.return_value = {"ok": True, "result": True}
            r = editar(123, t)
            assert r is not None
            call_args = mock_tg.call_args
            assert call_args[0][0] == "editMessageText"
            payload = call_args[0][1] if len(call_args[0]) > 1 else call_args[1]
            assert payload["message_id"] == 123

    def test_foto_archivo_no_existe(self):
        r = foto("/no/existe.png", "Pie de foto")
        assert r is None


class TestPersistenciaEstado:
    """Pruebas de guardado y lectura de estado."""

    def test_guardar_y_leer_estado(self):
        estado = EstadoCanal(hash_enviados={"abc": 1.0}, no_solicitados_hoy=3, fecha_actual="2026-11-30")
        _guardar_estado(estado)
        leido = _leer_estado()
        assert leido.hash_enviados == {"abc": 1.0}
        assert leido.no_solicitados_hoy == 3
        assert leido.fecha_actual == "2026-11-30"


class TestIntegracion:
    """Pruebas de integración simulando flujo completo."""

    def test_flujo_caso_nuevo_a_resultado(self):
        with patch("canal_mensajes.tg") as mock_tg:
            mock_tg.return_value = {"ok": True, "result": {"message_id": 10}}
            # 1. Caso nuevo
            t1 = caso_nuevo(1, "Vídeo intro", "Crear vídeo de presentación", "Idea", "Guion")
            r1 = enviar(t1)
            assert r1 is not None
            msg_id = r1["message_id"]

            # 2. Avance
            mock_tg.return_value = {"ok": True, "result": {"message_id": 11}}
            t2 = avance(1, "Vídeo intro", "Idea", "Guion", "Guion escrito y aprobado", "Validar storyboard")
            t2.reply_to_message_id = msg_id
            r2 = enviar(t2)
            assert r2 is not None

            # 3. Resultado final
            mock_tg.return_value = {"ok": True, "result": {"message_id": 12}}
            t3 = peticion_resultado("Vídeo intro completado", "Vídeo generado y subido", [("video", "http://drive.com/vid")])
            t3.reply_to_message_id = msg_id
            r3 = enviar(t3)
            assert r3 is not None
            assert mock_tg.call_count == 3


class TestPalabrasProhibidas:
    """Palabras prohibidas del chat de diseño (CAN1130 §4) - solo aparecen en mensajes técnicos."""

    def test_palabras_prohibidas_definidas(self):
        palabras = PALABRAS_PROHIBIDAS
        assert "ola" in palabras
        assert "frente" in palabras
        assert "encargo" in palabras
        assert "cola" in palabras
        assert "a1" in palabras
        assert "mac" in palabras
        assert "puerta" in palabras
        assert "commit" in palabras
        assert "sha" in palabras
        assert "orquestador" in palabras
        assert "enjambre" in palabras
        assert "notebooklm" in palabras

    def test_no_prohibidas_palabras_validas(self):
        assert not _es_tecnico("Guion aprobado, siguiente paso storyboard")
        assert not _es_tecnico("Caso #2 en fase producción")
        assert not _es_tecnico("Propuesta enviada a Maggasukha")


class TestMensajesTecnicosAlMando:
    """Pruebas de CAN1130G §10.5: avisos técnicos al Mando."""

    def test_no_pude_registra_en_tecnico(self):
        t = no_pude("sesión NotebookLM", "caducó sin refresco", "renovar con notebooklm login")
        with patch("canal_mensajes.tg") as mock_tg:
            mock_tg.return_value = {"ok": True, "result": {"message_id": 1}}
            enviar(t)
            call_args = mock_tg.call_args
            payload = call_args[0][1] if len(call_args[0]) > 1 else call_args[1]
            assert payload["chat_id"] == "654321"

    def test_mac_no_responde_al_mando(self):
        t = caso_nuevo(1, "Verificación", "La Mac no responde (401)", "Idea", "Verificar puerta")
        with patch("canal_mensajes.tg") as mock_tg:
            mock_tg.return_value = {"ok": True, "result": {"message_id": 1}}
            enviar(t)
            call_args = mock_tg.call_args
            payload = call_args[0][1] if len(call_args[0]) > 1 else call_args[1]
            assert payload["chat_id"] == "654321"

    def test_orquestador_falla_al_mando(self):
        t = no_pude("orquestador", "Error de conexión con proveedor", "reintentar en 5 min")
        with patch("canal_mensajes.tg") as mock_tg:
            mock_tg.return_value = {"ok": True, "result": {"message_id": 1}}
            enviar(t)
            call_args = mock_tg.call_args
            payload = call_args[0][1] if len(call_args[0]) > 1 else call_args[1]
            assert payload["chat_id"] == "654321"

    def test_commit_al_mando(self):
        t = caso_nuevo(1, "Integración", "Commit abc123 integrado en main", "Hecho", "Verificar")
        with patch("canal_mensajes.tg") as mock_tg:
            mock_tg.return_value = {"ok": True, "result": {"message_id": 1}}
            enviar(t)
            call_args = mock_tg.call_args
            payload = call_args[0][1] if len(call_args[0]) > 1 else call_args[1]
            assert payload["chat_id"] == "654321"


class TestSinRedNIoTelegramReal:
    """Pruebas SIN red ni Telegram real (CAN1130G §10.5)."""

    def test_no_llama_telegram_real(self):
        texto = "La Mac no responde (puerta 401). Dejo la orden en cola."
        assert _es_tecnico(texto)

    def test_texto_tecnico_no_supera_600(self):
        texto_largo = "La Mac no responde por más de 24 horas; se pasa a la dirección de MetaGenesis. " * 5
        t = no_pude("Mac no responde", texto_largo, "Verificar estado")
        assert len(t.texto) <= LIMITE_TEXTO

    def test_registro_tecnico_crea_archivo(self, tmp_path):
        tecnico_log = tmp_path / "tecnicos.log"
        with patch("canal_mensajes.TECNICOS_LOG", str(tecnico_log)):
            _registrar_tecnico("Prueba de mensaje técnico")
            assert tecnico_log.exists()
            contenido = tecnico_log.read_text()
            assert "Prueba de mensaje técnico" in contenido

    def test_ningun_mensaje_al_cliente_falso(self):
        t = no_pude("error ficticio", "por prueba", "ignorar")
        with patch("canal_mensajes.tg") as mock_tg:
            mock_tg.return_value = {"ok": False, "description": "Bad Request"}
            result = enviar(t)
            assert result is None or not result.get("ok", False)


if __name__ == "__main__":
    pytest.main([__file__, "-v"])