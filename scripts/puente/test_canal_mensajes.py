#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Tests for canal_mensajes.py - Mensajero único del canal de diseño."""
import json
import tempfile
import time
from unittest.mock import MagicMock, patch, call
import sys
import os

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import canal_mensajes as CM


class FakeTelegramClient:
    """Cliente falso que registra lo enviado sin red real."""
    def __init__(self):
        self.enviados = []
        self.editados = []
        self.fotos = []
        self.callbacks = []

    def sendMessage(self, chat_id, text, parse_mode=None, reply_markup=None, reply_to_message_id=None):
        self.enviados.append({
            "chat_id": chat_id,
            "text": text,
            "parse_mode": parse_mode,
            "reply_markup": reply_markup,
            "reply_to_message_id": reply_to_message_id,
        })
        return {"ok": True, "result": {"message_id": len(self.enviados)}}

    def editMessageText(self, chat_id, message_id, text, parse_mode=None, reply_markup=None):
        self.editados.append({
            "chat_id": chat_id,
            "message_id": message_id,
            "text": text,
            "parse_mode": parse_mode,
            "reply_markup": reply_markup,
        })
        return {"ok": True}

    def sendPhoto(self, chat_id, photo, caption=None, parse_mode=None, reply_markup=None, reply_to_message_id=None):
        self.fotos.append({
            "chat_id": chat_id,
            "photo": photo,
            "caption": caption,
            "parse_mode": parse_mode,
            "reply_markup": reply_markup,
            "reply_to_message_id": reply_to_message_id,
        })
        return {"ok": True, "result": {"message_id": len(self.fotos) + 100}}

    def answerCallbackQuery(self, callback_query_id, text=None, show_alert=False):
        self.callbacks.append({
            "callback_query_id": callback_query_id,
            "text": text,
            "show_alert": show_alert,
        })
        return {"ok": True}


def _reset():
    CM.MensajeroCanal.reset_para_tests()
    tmpdir = tempfile.mkdtemp()
    CM._usar_rutas_test(CM._rutas_para_test(tmpdir))


def test_plantilla_caso_nuevo():
    """🎬 Caso nuevo: plantilla con número, nombre, fase y botones."""
    tarjeta = CM.caso_nuevo(n=2, nombre="Video intro StarSeed", fase="Guion", siguiente="Validar guion con Maggasukha")
    assert "🎬 <b>#2 · Video intro StarSeed</b>" in tarjeta.texto
    assert "<b>Fase:</b> Guion" in tarjeta.texto
    assert "<b>Siguiente:</b> Validar guion con Maggasukha" in tarjeta.texto
    assert tarjeta.parse_mode == "HTML"
    assert tarjeta.reply_markup is not None
    botones = tarjeta.reply_markup["inline_keyboard"][0]
    textos = [b["text"] for b in botones]
    assert "📄 Ver" in textos
    assert "✅ Adelante" in textos
    assert "✏️ Cambiar" in textos
    assert "⏸ Después" in textos


def test_plantilla_avance():
    """🔄 Avance: muestra cambio de fase y qué se hizo."""
    tarjeta = CM.avance(n=2, nombre="Video intro StarSeed", fase_anterior="Guion", fase_nueva="Storyboard",
                        que_se_hizo="Storyboard aprobado, pasando a bocetos 3D", te_toca="Aprobar bocetos")
    assert "🔄 <b>#2 · Video intro StarSeed</b> — Guion → <b>Storyboard</b>" in tarjeta.texto
    assert "Storyboard aprobado" in tarjeta.texto
    assert "<b>Te toca:</b> Aprobar bocetos" in tarjeta.texto
    assert tarjeta.reply_markup is not None
    botones = tarjeta.reply_markup["inline_keyboard"][0]
    textos = [b["text"] for b in botones]
    assert "📄 Ver" in textos
    assert "✅ Aprobar" in textos
    assert "✏️ Cambios" in textos


def test_plantilla_decision():
    """❓ Decisión: una pregunta con opciones A/B."""
    tarjeta = CM.decision(n=3, nombre="Estilo visual", pregunta="¿Qué paleta prefieres?",
                          opcion_a="Trinity (azul/lima/ámbar/carmesí)", opcion_b="Astraura (cian/oscuro)")
    assert "❓ <b>#3 · Estilo visual</b>" in tarjeta.texto
    assert "¿Qué paleta prefieres?" in tarjeta.texto
    assert "A) Trinity" in tarjeta.texto
    assert "B) Astraura" in tarjeta.texto
    assert tarjeta.reply_markup is not None
    botones = tarjeta.reply_markup["inline_keyboard"][0]
    textos = [b["text"] for b in botones]
    assert "A" in textos
    assert "B" in textos
    assert "✏️ Otra cosa" in textos


def test_plantilla_peticion():
    """📝 Petición recibida: tarjeta que se edita hasta el resultado."""
    tarjeta = CM.peticion(recibido="Quiero un vídeo de presentación del OS",
                          plan="Guion → Storyboard → Producción", caso_n=5)
    assert "📝 <b>Entendí:</b> Quiero un vídeo de presentación del OS" in tarjeta.texto
    assert "<b>Lo hago así:</b> Guion → Storyboard → Producción · caso #5" in tarjeta.texto


def test_plantilla_resultado():
    """✅ Resultado: contenido esencial + enlaces."""
    tarjeta = CM.resultado(titulo="Vídeo intro StarSeed listo",
                           lineas=["Guion validado", "Storyboard aprobado", "Render 1080p completado"],
                           enlaces={"📄 Documento": "https://drive.google.com/...", "🎧 Audio": "https://drive.google.com/..."})
    assert "✅ <b>Vídeo intro StarSeed listo</b>" in tarjeta.texto
    assert "Guion validado" in tarjeta.texto
    assert "Render 1080p completado" in tarjeta.texto
    assert tarjeta.reply_markup is not None
    botones = tarjeta.reply_markup["inline_keyboard"][0]
    textos = [b["text"] for b in botones]
    assert "📄 Documento" in textos
    assert "🎧 Audio" in textos


def test_plantilla_no_pude():
    """⚠️ No pude: una vez, sin contradicciones."""
    tarjeta = CM.no_pude(que_no_salio="Render del vídeo", por_que="Falta de créditos en Higgsfield",
                         que_hago_ahora="reintento a las 15:00")
    assert "⚠️ <b>Render del vídeo</b>" in tarjeta.texto
    assert "Falta de créditos en Higgsfield" in tarjeta.texto
    assert "reintento a las 15:00" in tarjeta.texto
    assert tarjeta.reply_markup is not None
    botones = tarjeta.reply_markup["inline_keyboard"][0]
    textos = [b["text"] for b in botones]
    assert "🔁 Reintentar ya" in textos
    assert "⏸ Dejarlo" in textos


def test_plantilla_resumen_dia():
    """☀️ Resumen del día: tablero + pie."""
    tarjeta = CM.resumen_dia(fecha="1 dic", avanzó="#2 Guion → Storyboard | #5 Producción completada",
                             te_toca="#3 Paleta", ideas_nuevas=["Contacto canal X", "Nueva pieza Y"])
    assert "☀️ <b>Resumen del día · 1 dic</b>" in tarjeta.texto
    assert "<b>Avanzó:</b> #2 Guion → Storyboard | #5 Producción completada" in tarjeta.texto
    assert "<b>Te toca decidir:</b> #3 Paleta" in tarjeta.texto
    assert "<b>Ideas nuevas:</b> Contacto canal X, Nueva pieza Y" in tarjeta.texto
    assert tarjeta.reply_markup is not None
    botones = tarjeta.reply_markup["inline_keyboard"][0]
    textos = [b["text"] for b in botones]
    assert "📄 Síntesis completa" in textos
    assert "🎧 Audio, vídeo e infografía" in textos
    assert "💡 Ver ideas" in textos


def test_plantilla_respuesta():
    """💬 Respuesta: 2-6 líneas, sin saludos largos."""
    tarjeta = CM.respuesta("El vídeo #2 está en fase Storyboard. Los bocetos 3D se entregan mañana.")
    assert "El vídeo #2 está en fase Storyboard" in tarjeta.texto
    assert "bocetos 3D se entregan mañana" in tarjeta.texto
    assert tarjeta.parse_mode == "HTML"


def test_limite_caracteres_mensaje_600():
    """Ningún mensaje supera 600 caracteres (1024 en pie de foto)."""
    largo = "x" * 1000
    tarjeta = CM.caso_nuevo(n=1, nombre="Test", fase="Idea", siguiente="Algo " + largo)
    assert len(tarjeta.texto) <= 600, f"Mensaje de 600 chars excedido: {len(tarjeta.texto)}"

    tarjeta_foto = CM.foto(ruta="/tmp/test.png", pie="Pie " + "y" * 1500)
    assert len(tarjeta_foto.texto) <= 1024, f"Pie de foto excede 1024: {len(tarjeta_foto.texto)}"


def test_html_escapado():
    """parse_mode=HTML con escapado correcto (sin markdown crudo)."""
    tarjeta = CM.caso_nuevo(n=1, nombre="Test <script> & 'comillas'", fase="Idea", siguiente="Plan")
    # HTML special chars deben estar escapados
    assert "<script>" not in tarjeta.texto  # debe estar escapado
    assert "&" in tarjeta.texto
    assert "**" not in tarjeta.texto
    assert tarjeta.texto.count("#") == 1  # solo el #1 del caso


def test_nombre_maggasukha_nunca_alex():
    """El nombre Alex nunca aparece, siempre Maggasukha."""
    tarjeta = CM.respuesta("Hola Alex, esto es para Alex")
    assert "Alex" not in tarjeta.texto
    assert "Maggasukha" in tarjeta.texto


def test_deduplicacion_24h_por_hash():
    """Mismo contenido en 24h no se reenvía (hash deduplicación)."""
    _reset()
    cliente = FakeTelegramClient()
    mensajero = CM.MensajeroCanal(cliente=cliente, chat_diseño="123", chat_mando="456")

    tarjeta = CM.caso_nuevo(n=1, nombre="Test dedup", fase="Idea", siguiente="Plan")
    mensajero.enviar(tarjeta)
    mensajero.enviar(tarjeta)  # duplicado inmediato

    assert len(cliente.enviados) == 1, "Duplicado debería ser filtrado"


def test_techo_8_no_pedidos_dia():
    """Máx 8 mensajes no pedidos al día; el resto va al resumen."""
    _reset()
    cliente = FakeTelegramClient()
    mensajero = CM.MensajeroCanal(cliente=cliente, chat_diseño="123", chat_mando="456")

    for i in range(10):
        tarjeta = CM.resumen_dia(fecha=f"1 dic", avanzó=f"#i algo", te_toca="", ideas_nuevas=[])
        tarjeta.es_pedido = False  # no solicitado
        mensajero.enviar(tarjeta)

    # Solo 8 deberían haberse enviado al chat de diseño
    enviados_diseño = [m for m in cliente.enviados if m["chat_id"] == "123"]
    assert len(enviados_diseño) <= 8, f"Más de 8 no pedidos: {len(enviados_diseño)}"


def test_tecnico_va_al_mando_no_diseno():
    """Avisos técnicos (Mac 401, sesión, reintento) van al Mando, no al chat de diseño."""
    _reset()
    cliente = FakeTelegramClient()
    mensajero = CM.MensajeroCanal(cliente=cliente, chat_diseño="123", chat_mando="456")

    tarjeta = CM.tecnico("La Mac no responde (puerta 401). Reintentando...")
    mensajero.enviar(tarjeta)

    assert len(cliente.enviados) == 1
    assert cliente.enviados[0]["chat_id"] == "456"  # Mando


def test_editar_mensaje_existente():
    """editMessageText para actualizar tarjeta en lugar de enviar varias."""
    _reset()
    cliente = FakeTelegramClient()
    mensajero = CM.MensajeroCanal(cliente=cliente, chat_diseño="123", chat_mando="456")

    tarjeta = CM.peticion(recibido="Haz X", plan="Plan X")
    r = mensajero.enviar(tarjeta)
    msg_id = r["result"]["message_id"]

    tarjeta_editada = CM.resultado(titulo="X listo", lineas=["Hecho"])
    mensajero.editar(msg_id, tarjeta_editada)

    assert len(cliente.editados) == 1
    assert cliente.editados[0]["message_id"] == msg_id
    assert "✅ <b>X listo</b>" in cliente.editados[0]["text"]


def test_foto_con_pie_y_botones():
    """sendPhoto con pie ≤1024 y inline_keyboard."""
    _reset()
    cliente = FakeTelegramClient()
    mensajero = CM.MensajeroCanal(cliente=cliente, chat_diseño="123", chat_mando="456")

    tarjeta = CM.foto(ruta="/tmp/tablero.png", pie="Tablero del día #1")
    tarjeta.reply_markup = {"inline_keyboard": [[{"text": "📄 Ver", "url": "https://..."}]]}
    r = mensajero.foto(tarjeta)

    assert len(cliente.fotos) == 1
    assert cliente.fotos[0]["caption"] == "Tablero del día #1"
    assert cliente.fotos[0]["parse_mode"] == "HTML"


def test_reply_to_message_id_hilo():
    """Los mensajes de caso usan reply_to_message_id del mensaje raíz."""
    _reset()
    cliente = FakeTelegramClient()
    mensajero = CM.MensajeroCanal(cliente=cliente, chat_diseño="123", chat_mando="456")

    # Primer mensaje del caso (raíz)
    tarjeta_raiz = CM.caso_nuevo(n=5, nombre="Nuevo caso", fase="Idea", siguiente="Plan")
    r = mensajero.enviar(tarjeta_raiz)
    root_id = r["result"]["message_id"]

    # Avance en el hilo
    tarjeta_avance = CM.avance(n=5, nombre="Nuevo caso", fase_anterior="Idea", fase_nueva="Guion",
                               que_se_hizo="Guion escrito", te_toca="Validar")
    tarjeta_avance.reply_to_message_id = root_id
    mensajero.enviar(tarjeta_avance)

    # Verificar que el avance tiene reply_to_message_id
    avance_enviado = cliente.enviados[1]
    assert avance_enviado["reply_to_message_id"] == root_id


def test_palabras_prohibidas_no_aparecen():
    """Palabras prohibidas §3.6 no aparecen en mensajes de diseño."""
    prohibidas = ["ola", "frente", "encargo", "cola", "A1", "Mac", "puerta", "commit", "SHA",
                  "orquestador", "enjambre", "NotebookLM", "Canal 3"]
    for p in prohibidas:
        tarjeta = CM.respuesta(f"Esto menciona {p} en el texto")
        assert p.lower() not in tarjeta.texto.lower(), f"Palabra prohibida '{p}' encontrada"


def test_callback_query_caso_acciones():
    """callback_data = caso:{n}:{accion} con acciones si|cambios|pausa|ver|a|b."""
    tarjeta = CM.caso_nuevo(n=7, nombre="Test callback", fase="Idea", siguiente="Plan")
    assert tarjeta.reply_markup is not None
    botones = tarjeta.reply_markup["inline_keyboard"][0]
    for b in botones:
        assert b["callback_data"].startswith("caso:7:"), f"callback_data mal formado: {b['callback_data']}"
        accion = b["callback_data"].split(":")[2]
        assert accion in ["si", "cambios", "pausa", "ver", "a", "b", "adelante", "cambiar", "despues"]


def test_respuesta_corta_si_sin_pregunta_pide_numero():
    """'Sí' sin pregunta abierta produce mensaje preguntando número de caso."""
    _reset()
    cliente = FakeTelegramClient()
    mensajero = CM.MensajeroCanal(cliente=cliente, chat_diseño="123", chat_mando="456")

    # Simular recibir "sí" sin pregunta previa
    mensajero.procesar_entrada("sí", update_id=999)

    assert len(cliente.enviados) >= 1
    ultimo = cliente.enviados[-1]
    assert "Dime el número del caso" in ultimo["text"]


def test_hashtag_caso_aplica_al_caso():
    """'#4 cambios: X' guarda X en el caso 4."""
    _reset()
    cliente = FakeTelegramClient()
    mensajero = CM.MensajeroCanal(cliente=cliente, chat_diseño="123", chat_mando="456")

    mensajero.procesar_entrada("#4 cambios: quiero otro color", update_id=1000)

    # Verificar que se registró en el caso 4
    caso = mensajero.obtener_caso(4)
    assert caso is not None
    assert "quiero otro color" in str(caso.get("cambios", ""))


def test_dos_dias_sin_cambios_resumen_dice_nada_nuevo():
    """Dos días seguidos sin cambios: resumen dice 'nada nuevo'."""
    _reset()
    cliente = FakeTelegramClient()
    mensajero = CM.MensajeroCanal(cliente=cliente, chat_diseño="123", chat_mando="456")

    # Simular dos días sin actividad
    tarjeta = CM.resumen_dia(fecha="1 dic", avanzó="", te_toca="", ideas_nuevas=[])
    mensajero.enviar(tarjeta)

    # El resumen debería decir "nada nuevo en tus casos desde ayer"
    assert "nada nuevo" in cliente.enviados[-1]["text"].lower()


def test_fallo_un_solo_aviso_sin_contradicciones():
    """Un fallo produce un solo aviso ⚠️, nunca 'reintento' y 'retiro' a la vez."""
    _reset()
    cliente = FakeTelegramClient()
    mensajero = CM.MensajeroCanal(cliente=cliente, chat_diseño="123", chat_mando="456")

    tarjeta = CM.no_pude(que_no_salio="Render", por_que="Sin créditos", que_hago_ahora="reintento a las 15:00")
    mensajero.enviar(tarjeta)

    # Verificar que no hay contradicción
    texto = cliente.enviados[-1]["text"]
    assert "reintento" in texto.lower() or "dejarlo" in texto.lower()
    # No debería tener AMBOS "reintento" Y "retiro" simultáneamente
    assert not ("reintento" in texto.lower() and "retiro" in texto.lower())


def test_todas_plantillas_tienen_parse_mode_html():
    """Todas las 7 plantillas devuelven parse_mode=HTML."""
    plantillas = [
        CM.caso_nuevo(1, "A", "I", "S"),
        CM.avance(1, "A", "I", "G", "H", "T"),
        CM.decision(1, "A", "Q", "A", "B"),
        CM.peticion("R", "P"),
        CM.resultado("T", ["L"]),
        CM.no_pude("Q", "P", "R"),
        CM.resumen_dia("F", "A", "T", ["I"]),
        CM.respuesta("R"),
    ]
    for t in plantillas:
        assert t.parse_mode == "HTML", f"Plantilla {type(t).__name__} sin parse_mode HTML"


def test_mensajero_instancia_unica():
    """MensajeroCanal es singleton por proceso."""
    _reset()
    m1 = CM.MensajeroCanal(cliente=None, chat_diseño="1", chat_mando="2")
    m2 = CM.MensajeroCanal(cliente=None, chat_diseño="1", chat_mando="2")
    assert m1 is m2, "Debe ser singleton"


if __name__ == "__main__":
    import pytest
    pytest.main([__file__, "-v"])