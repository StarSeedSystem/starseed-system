#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Pruebas del mensajero único del canal de diseño (CAN1130A §10.1 y §10.5)."""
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
    aviso_tecnico,
    aviso_diseno,
    DESTINO_DISENO,
    DESTINO_TECNICO,
    TECNICOS_LOG,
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


class TestTecnicoConPalabrasCompletas:
    """CAN1130G §10.5: detectar lo técnico sin falsos positivos por subcadena."""

    def test_detecta_avisos_tecnicos(self):
        for texto in (
            "La sesión caducó y no se pudo renovar",
            "El servicio se reinicia solo",
            "Sin acceso al cuaderno: 401",
            "La Mac no responde",
            "Retiro de la cola tras 24 h",
            "Reintento en cinco minutos",
            "El orquestador falló",
        ):
            assert _es_tecnico(texto), texto

    def test_no_marca_texto_de_diseno(self):
        for texto in (
            "Hola Maggasukha, el guion está listo",
            "Colaboramos en el vídeo del caso #2",
            "El caso #2 pasó de Idea a Guion",
            "Propuesta enviada a Maggasukha",
        ):
            assert not _es_tecnico(texto), texto


class TestDestinos:
    """CAN1130G §10.5: lo técnico va al Mando; lo del caso se queda en diseño."""

    def _chat_de(self, mock_tg):
        payload = mock_tg.call_args[0][1]
        return payload["chat_id"]

    def test_aviso_tecnico_siempre_al_mando(self):
        with patch("canal_mensajes.tg") as mock_tg:
            mock_tg.return_value = {"ok": True, "result": {"message_id": 1}}
            aviso_tecnico("Todo listo, sin palabras internas")
            assert self._chat_de(mock_tg) == "654321"

    def test_aviso_diseno_se_queda_en_diseno(self):
        with patch("canal_mensajes.tg") as mock_tg:
            mock_tg.return_value = {"ok": True, "result": {"message_id": 1}}
            aviso_diseno("Caso #2: guion aprobado")
            assert self._chat_de(mock_tg) == "123456"

    def test_enviar_respeta_destino_explicito(self):
        t = respuesta("", "Caso #2 avanzó")
        with patch("canal_mensajes.tg") as mock_tg:
            mock_tg.return_value = {"ok": True, "result": {"message_id": 1}}
            enviar(t, destino=DESTINO_TECNICO)
            assert self._chat_de(mock_tg) == "654321"

    def test_tecnico_sin_mando_no_cae_en_diseno(self, monkeypatch, tmp_path):
        monkeypatch.delenv("TELEGRAM_MANDO_CHAT_ID", raising=False)
        monkeypatch.setattr("canal_mensajes.ENV", {})
        monkeypatch.setattr("canal_mensajes.TECNICOS_LOG", str(tmp_path / "tecnicos.log"))
        with patch("canal_mensajes.tg") as mock_tg:
            r = aviso_tecnico("La sesión caducó")
            assert r is None
            assert mock_tg.call_count == 0
        assert (tmp_path / "tecnicos.log").exists()


class TestDecirEnrutaTecnico:
    """CAN1130G §10.5: `decir` decide por el texto original, antes de quitar la jerga."""

    def test_tecnico_va_al_mando_aunque_el_filtro_quite_las_palabras(self, monkeypatch):
        import peticiones_telegram as P
        llamadas = []
        monkeypatch.setattr(P, "enviar", lambda tarjeta, **kw: llamadas.append(kw))
        P.decir("La Mac no responde: retiro de la cola tras 24 h")
        assert llamadas
        assert llamadas[0].get("destino") == DESTINO_TECNICO

    def test_diseno_se_queda_en_diseno(self, monkeypatch):
        import peticiones_telegram as P
        llamadas = []
        monkeypatch.setattr(P, "enviar", lambda tarjeta, **kw: llamadas.append(kw))
        P.decir("El caso #2 pasó de Idea a Guion")
        assert llamadas
        assert llamadas[0].get("destino") == DESTINO_DISENO


class TestCasosBloqueados:
    """CAN1130G: un caso parado más de 24 h avisa UNA vez y en el chat de diseño."""

    def _caso(self, numero, estado, fecha):
        return {"id": str(numero), "nombre": "Caso %s" % numero, "estado": estado,
                "falta": "una decisión", "historial": [{"fecha": fecha}]}

    def test_solo_los_parados(self):
        import peticiones_telegram as P
        ahora = 1_000_000.0
        parado = time.strftime("%Y-%m-%dT%H:%M:%S", time.localtime(ahora - 25 * 3600))
        movido = time.strftime("%Y-%m-%dT%H:%M:%S", time.localtime(ahora - 3600))
        casos = [self._caso(2, "trabajo", parado), self._caso(3, "trabajo", movido),
                 self._caso(4, "listo", parado), self._caso(5, "pausa", parado)]
        assert [c["id"] for c in P.casos_bloqueados(casos, ahora=ahora)] == ["2"]

    def test_avisa_una_sola_vez_y_en_diseno(self, tmp_path):
        import peticiones_telegram as P
        ahora = time.time()
        parado = time.strftime("%Y-%m-%dT%H:%M:%S", time.localtime(ahora - 25 * 3600))
        ruta = tmp_path / "expedientes.json"
        ruta.write_text(json.dumps({"casos": [self._caso(2, "trabajo", parado)]}), encoding="utf-8")
        avisados = tmp_path / "avisados.json"
        enviados = []
        n1 = P.avisar_casos_bloqueados(ahora=ahora, ruta=str(ruta),
                                       avisados_ruta=str(avisados), enviar_fn=enviados.append)
        n2 = P.avisar_casos_bloqueados(ahora=ahora, ruta=str(ruta),
                                       avisados_ruta=str(avisados), enviar_fn=enviados.append)
        assert (n1, n2) == (1, 0)
        assert len(enviados) == 1
        assert "⚠️" in enviados[0].texto and "24" in enviados[0].texto
        assert not _es_tecnico(enviados[0].texto)


class TestPreferenciasMalGuardadas:
    """CAN1130G: las preferencias genéricas que eran pedidos de trabajo se limpian."""

    def test_limpia_la_generica_y_conserva_las_buenas(self, tmp_path):
        import peticiones_telegram as P
        ruta = tmp_path / "preferencias.json"
        P.escribir_json(str(ruta), {"preferencia": "Enviame antes la idea para validar",
                                    "nombre": "Maggasukha",
                                    "recordatorio": "revisa el guion"})
        quitadas = P.limpiar_preferencias_mal_guardadas(str(ruta))
        datos = P.leer_json(str(ruta), {})
        assert quitadas == 1
        assert "preferencia" not in datos
        assert datos["nombre"] == "Maggasukha"
        assert datos["recordatorio"] == "revisa el guion"


if __name__ == "__main__":
    pytest.main([__file__, "-v"])