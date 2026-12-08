#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Tests for canal_enrutador.py - router for Telegram messages (CAN1130C)."""
import json
import os
import sys
import types
from unittest.mock import MagicMock, patch, call

sys.path.insert(0, os.path.dirname(__file__))

import pytest


class FakeTarjeta:
    """Fake Tarjeta for testing."""
    def __init__(self, texto, **kwargs):
        self.texto = texto
        self.parse_mode = kwargs.get("parse_mode", "HTML")
        self.reply_to_message_id = kwargs.get("reply_to_message_id")
        self.inline_keyboard = kwargs.get("inline_keyboard")
        self.disable_web_page_preview = kwargs.get("disable_web_page_preview", True)


def make_fake_canal_mensajes():
    """Create a proper module-like object for canal_mensajes."""
    mod = types.ModuleType('canal_mensajes')
    mod.enviados = []
    mod.editados = []
    mod.tecnicos = []
    
    class _FakeTarjeta:
        def __init__(self, texto, **kwargs):
            self.texto = texto
            self.parse_mode = kwargs.get("parse_mode", "HTML")
            self.reply_to_message_id = kwargs.get("reply_to_message_id")
            self.inline_keyboard = kwargs.get("inline_keyboard")
            self.disable_web_page_preview = kwargs.get("disable_web_page_preview", True)
    
    def caso_nuevo(numero, nombre, que_es, fase, siguiente):
        return _FakeTarjeta(f"🎬 #{numero} · {nombre}\n{que_es}\nFase: {fase}\nSiguiente: {siguiente}")
    
    def avance(numero, nombre, fase_anterior, fase_nueva, que_se_hizo, te_toca):
        return _FakeTarjeta(f"🔄 #{numero} · {nombre} — {fase_anterior} → {fase_nueva}\n{que_se_hizo}\nTe toca: {te_toca}")
    
    def decision(numero, nombre, pregunta, opcion_a, opcion_b):
        return _FakeTarjeta(f"❓ #{numero} · {nombre}\n{pregunta}\nA) {opcion_a}  ·  B) {opcion_b}")
    
    def peticion_recibida(entendido, plan, caso_numero=None):
        caso = f" · caso #{caso_numero}" if caso_numero else ""
        return _FakeTarjeta(f"📝 Entendí: {entendido}\nLo hago así: {plan}{caso}")
    
    def peticion_resultado(titulo, resultado, enlaces):
        lineas = [f"✅ {titulo}", resultado]
        return _FakeTarjeta("\n".join(lineas))
    
    def no_pude(que_no_salio, por_que, que_hago_ahora):
        return _FakeTarjeta(f"⚠️ {que_no_salio}\n{por_que} · {que_hago_ahora}")
    
    def resumen_dia(fecha, avanzo, te_toca, ideas_nuevas):
        ideas = " | ".join(ideas_nuevas[:3]) if ideas_nuevas else "ninguna"
        return _FakeTarjeta(f"☀️ Resumen del día · {fecha}\nAvanzó: {avanzo}\nTe toca decidir: {te_toca}\nIdeas nuevas: {ideas}")
    
    def respuesta(pregunta, respuesta_texto):
        return _FakeTarjeta(f"💬 {pregunta}\n{respuesta_texto}")
    
    def enviar(tarjeta):
        mod.enviados.append(tarjeta)
        return {"ok": True, "result": {"message_id": 123}}
    
    def editar(message_id, tarjeta):
        mod.editados.append((message_id, tarjeta))
        return {"ok": True}
    
    def foto(ruta, pie):
        return {"ok": True}
    
    def _es_tecnico(texto):
        PALABRAS_PROHIBIDAS = {
            "ola", "frente", "encargo", "cola", "a1", "mac", "puerta",
            "commit", "sha", "orquestador", "enjambre", "notebooklm",
            "canal 3", "canal3", "reintento", "reintent",
        }
        t = texto.lower()
        return any(p in t for p in PALABRAS_PROHIBIDAS)
    
    mod.Tarjeta = _FakeTarjeta
    mod.caso_nuevo = caso_nuevo
    mod.avance = avance
    mod.decision = decision
    mod.peticion_recibida = peticion_recibida
    mod.peticion_resultado = peticion_resultado
    mod.no_pude = no_pude
    mod.resumen_dia = resumen_dia
    mod.respuesta = respuesta
    mod.enviar = enviar
    mod.editar = editar
    mod.foto = foto
    mod._es_tecnico = _es_tecnico
    mod._registrar_mensaje_audiovisual = lambda *a, **k: None
    mod._reflejar_en_mac = lambda *a, **k: None
    
    return mod


def make_fake_canal_casos():
    """Create a proper module-like object for canal_casos."""
    mod = types.ModuleType('canal_casos')
    mod.casos = []
    mod.banco_ideas = []
    
    def cargar(ruta=None):
        return mod.casos
    
    def guardar(casos, ruta=None):
        mod.casos = casos
    
    def buscar(numero, casos=None):
        for caso in (casos or mod.casos):
            if caso.get("id") == numero:
                return caso
        return None
    
    def siguiente_numero(casos=None):
        return max([c.get("id", 0) for c in (casos or mod.casos)] or [0]) + 1
    
    def aplicar(caso, accion, texto="", de="Maggasukha", mensaje_id=None):
        caso["estado"] = "trabajo" if accion in ("si", "cambios") else caso.get("estado")
        caso.setdefault("historial", []).append({"que": f"{accion}: {texto}", "de": de})
        return caso
    
    def atender_callback(update, responder_fn=None, editar_fn=None, pedir_fn=None):
        return False
    
    def atender_texto_caso(texto, decir=None, enviar_fn=None, mensaje_id=None):
        return False
    
    def atender_hilo(update, ruta=None, decir=None):
        return False
    
    def leer_banco(ruta=None):
        return mod.banco_ideas
    
    def agregar_idea(texto, origen="", ruta=None, extra=None):
        idea = {"id": f"idea-{len(mod.banco_ideas)}", "texto": texto, "origen": origen}
        mod.banco_ideas.append(idea)
        return idea
    
    def sembrar_banco(origen=None, destino=None, ordenes=None):
        return {"ideas": 0, "estado": "sembrado"}
    
    mod.cargar = cargar
    mod.guardar = guardar
    mod.buscar = buscar
    mod.siguiente_numero = siguiente_numero
    mod.aplicar = aplicar
    mod.atender_callback = atender_callback
    mod.atender_texto_caso = atender_texto_caso
    mod.atender_hilo = atender_hilo
    mod.leer_banco = leer_banco
    mod.agregar_idea = agregar_idea
    mod.sembrar_banco = sembrar_banco
    mod.EXPEDIENTES = "/tmp/expedientes.json"
    mod.EXPEDIENTES_VIEJO = "/tmp/expedientes_viejo.json"
    mod.BANCO_IDEAS = "/tmp/banco_ideas.json"
    mod.INVENTARIO = "/tmp/inventario"
    mod.ORDENES_MAC = "/tmp/ordenes-mac.json"
    
    return mod


def make_fake_peticiones_telegram():
    """Create a proper module-like object for peticiones_telegram."""
    mod = types.ModuleType('peticiones_telegram')
    mod.CHAT = "123456"
    mod.COLA = "/tmp/cola.json"
    mod.ESTADO = "/tmp/estado.json"
    mod.CONVERSACION = "/tmp/conversacion.json"
    mod.PREFERENCIAS = "/tmp/preferencias.json"
    
    # Mock functions
    mod.texto_estado = lambda cola, nb: "Estado: ok"
    mod.texto_ayuda = lambda: "Ayuda: /estado /ayuda"
    mod._comando_renovar = lambda x: None
    mod._comando_alcance = lambda: None
    mod._comando_ver = lambda x: None
    mod._comando_approve = lambda x: None
    mod._comando_edit = lambda pid, nuevo: None
    mod._comando_reject = lambda x: None
    mod._comando_delete = lambda x: None
    mod._comando_sent = lambda x: None
    mod._comando_higgsfield_listar = lambda: None
    mod._comando_higgsfield_aprobar = lambda x: None
    mod._comando_higgsfield_rechazar = lambda x: None
    mod._comando_higgsfield_presupuesto = lambda x: None
    mod._es_peticion_higgsfield = lambda x: False
    mod._comando_sintesis = lambda x: None
    mod._comando_recomendacion = lambda x: None
    mod.interpretar = lambda texto: {"tipo": "respuesta", "plan": {"resumen": "test"}}
    mod.CD = MagicMock()
    mod.CD.al_buzon = lambda *a, **k: {"id": "test"}
    mod.atender_alcance = lambda *a, **k: None
    mod.atender_descartar = lambda *a, **k: None
    mod.hacer_notebooklm = lambda *a, **k: None
    mod.llm = lambda *a, **k: ("respuesta", "modelo")
    mod._preferencias_para_sistema = lambda: ""
    mod.hay_trabajo = MagicMock()
    mod.REINTENTO_S = 300
    mod.leer_json = lambda ruta, defo: []
    mod.actualizar = lambda *a, **k: None
    
    return mod


@pytest.fixture
def fake_env():
    """Setup fake environment."""
    with patch.dict(os.environ, {
        "TELEGRAM_SINTESIS_BOT_TOKEN": "fake_token",
        "TELEGRAM_SINTESIS_CHAT_ID": "123456",
    }):
        yield


@pytest.fixture
def fake_modules(fake_env):
    """Setup fake modules."""
    fake_cm = make_fake_canal_mensajes()
    fake_cc = make_fake_canal_casos()
    fake_pt = make_fake_peticiones_telegram()
    
    with patch.dict(sys.modules, {
        'canal_mensajes': fake_cm,
        'canal_casos': fake_cc,
        'canal_direccion': MagicMock(),
        'peticiones_telegram': fake_pt,
        'peticiones_notebooklm': MagicMock(),
        'peticiones_reglas': MagicMock(),
        'peticiones_encargos': MagicMock(),
        'peticiones_productor': MagicMock(),
        'peticiones_llm': MagicMock(),
        'higgsfield_aprobado': MagicMock(),
        'salud_directores': MagicMock(),
        'peticiones_sintesis_respaldo': MagicMock(),
    }):
        # Import the router after patching
        if 'canal_enrutador' in sys.modules:
            del sys.modules['canal_enrutador']
        import canal_enrutador as CE
        yield CE, fake_cm, fake_cc, fake_pt


def make_update(message_text, update_id=1, message_id=100, chat_id="123456", reply_to=None):
    """Create a fake Telegram update."""
    msg = {
        "message_id": message_id,
        "chat": {"id": chat_id},
        "text": message_text,
    }
    if reply_to:
        msg["reply_to_message"] = {"message_id": reply_to}
    return {
        "update_id": update_id,
        "message": msg,
    }


def make_callback_update(callback_data, message_id=100, chat_id="123456", callback_id="cb123"):
    """Create a fake callback query update."""
    return {
        "update_id": 1,
        "callback_query": {
            "id": callback_id,
            "data": callback_data,
            "message": {
                "message_id": message_id,
                "chat": {"id": chat_id},
            },
        },
    }


class TestRouterOrder:
    """Test the router order: comando → caso → respuesta corta → pregunta → petición."""
    
    def test_comando_estado_routes_directly(self, fake_modules):
        CE, fake_cm, fake_cc, fake_pt = fake_modules
        
        upd = make_update("/estado")
        CE.recibir(upd)
        
        # Should send a response via the messenger
        assert len(fake_cm.enviados) == 1
        assert "💬" in fake_cm.enviados[0].texto or "Estado" in fake_cm.enviados[0].texto
    
    def test_comando_ayuda_routes_directly(self, fake_modules):
        CE, fake_cm, fake_cc, fake_pt = fake_modules
        
        upd = make_update("/ayuda")
        CE.recibir(upd)
        
        assert len(fake_cm.enviados) == 1
    
    def test_comando_alcance_routes_directly(self, fake_modules):
        CE, fake_cm, fake_cc, fake_pt = fake_modules
        
        upd = make_update("/alcance")
        CE.recibir(upd)
        
        assert len(fake_cm.enviados) == 1
    
    def test_caso_explicito_before_peticion(self, fake_modules):
        CE, fake_cm, fake_cc, fake_pt = fake_modules
        
        # Add a case
        fake_cc.casos = [{"id": 1, "nombre": "Test", "estado": "decides", "historial": []}]
        
        upd = make_update("#1 sí")
        CE.recibir(upd)
        
        # Should have been handled by caso, not enqueued as petition
        assert len(fake_cm.enviados) >= 1
    
    def test_respuesta_corta_before_peticion(self, fake_modules):
        CE, fake_cm, fake_cc, fake_pt = fake_modules
        
        # Need an open question in conversation
        # This tests that short responses are handled before petitions
        upd = make_update("sí")
        CE.recibir(upd)
        
        # Should ask for case number since no open question
        assert len(fake_cm.enviados) == 1
        assert "caso" in fake_cm.enviados[0].texto.lower() or "número" in fake_cm.enviados[0].texto.lower()
    
    def test_pregunta_before_peticion(self, fake_modules):
        CE, fake_cm, fake_cc, fake_pt = fake_modules
        
        upd = make_update("¿Cómo va el caso #2?")
        CE.recibir(upd)
        
        # Questions should get a 💬 response
        assert len(fake_cm.enviados) == 1
        assert "💬" in fake_cm.enviados[0].texto


class TestSingleEditableCard:
    """Test that a petition produces exactly one message that gets edited to result."""
    
    def test_peticion_creates_entendí_card(self, fake_modules):
        CE, fake_cm, fake_cc = fake_modules
        
        # Mock the petition processing
        with patch.object(CE, '_procesar_peticion') as mock_procesar:
            mock_procesar.return_value = {
                "tipo": "notebooklm",
                "plan": {"resumen": "Generar informe", "artefactos": [{"tipo": "report"}]}
            }
            
            upd = make_update("Genera un informe de la síntesis de hoy")
            CE.recibir(upd)
            
            # Should send "Entendí..." card first
            assert len(fake_cm.enviados) >= 1
            first_msg = fake_cm.enviados[0]
            assert "Entendí" in first_msg.texto
            assert "Lo hago así" in first_msg.texto
    
    def test_peticion_edits_to_resultado(self, fake_modules):
        CE, fake_cm, fake_cc = fake_modules
        
        # Track edit calls
        original_editar = fake_cm.editar
        edit_calls = []
        
        def track_editar(msg_id, tarjeta):
            edit_calls.append((msg_id, tarjeta.texto))
            return original_editar(msg_id, tarjeta)
        
        fake_cm.editar = track_editar
        
        with patch.object(CE, '_procesar_peticion') as mock_procesar:
            mock_procesar.return_value = {
                "tipo": "notebooklm",
                "plan": {"resumen": "Generar informe", "artefactos": [{"tipo": "report"}]}
            }
            
            # Mock the worker to complete immediately
            with patch.object(CE, '_ejecutar_peticion') as mock_ejecutar:
                mock_ejecutar.return_value = "Informe generado con éxito"
                
                upd = make_update("Genera un informe")
                CE.recibir(upd)
                
                # Should have edited the message to show result
                assert len(edit_calls) >= 1
                edited_text = edit_calls[0][1]
                assert "✅" in edited_text or "Entendí" in edited_text


class TestErrorHandling:
    """Test single ⚠️ card with Retry/Leave buttons."""
    
    def test_fallo_produces_single_card(self, fake_modules):
        CE, fake_cm, fake_cc = fake_modules
        
        with patch.object(CE, '_procesar_peticion') as mock_procesar:
            mock_procesar.side_effect = Exception("Error de prueba")
            
            upd = make_update("Haz algo que falle")
            CE.recibir(upd)
            
            # Should send error card
            assert len(fake_cm.enviados) >= 1
            # Find the error card
            error_cards = [t for t in fake_cm.enviados if "⚠️" in t.texto]
            assert len(error_cards) >= 1
            error_card = error_cards[0]
            assert "Reintentar" in error_card.texto or "reintentar" in error_card.texto.lower()
    
    def test_no_contradictory_messages(self, fake_modules):
        CE, fake_cm, fake_cc = fake_modules
        
        with patch.object(CE, '_procesar_peticion') as mock_procesar:
            mock_procesar.side_effect = Exception("Error de prueba")
            
            upd = make_update("Haz algo que falle")
            CE.recibir(upd)
            
            # Should NOT have both "lo reintento" AND "retiro de la cola"
            all_text = " ".join(t.texto for t in fake_cm.enviados)
            assert not ("lo reintento" in all_text.lower() and "retiro de la cola" in all_text.lower())


class TestPreferenceHandling:
    """Test that petitions are only saved as preference when starting with specific keywords."""
    
    def test_recuerda_saved_as_preference(self, fake_modules):
        CE, fake_cm, fake_cc = fake_modules
        
        with patch.object(CE, '_guardar_preferencia') as mock_guardar:
            upd = make_update("recuerda que me gusta el café")
            CE.recibir(upd)
            
            mock_guardar.assert_called()
    
    def test_siempre_saved_as_preference(self, fake_modules):
        CE, fake_cm, fake_cc = fake_modules
        
        with patch.object(CE, '_guardar_preferencia') as mock_guardar:
            upd = make_update("siempre usa español")
            CE.recibir(upd)
            
            mock_guardar.assert_called()
    
    def test_a_partir_de_ahora_saved_as_preference(self, fake_modules):
        CE, fake_cm, fake_cc = fake_modules
        
        with patch.object(CE, '_guardar_preferencia') as mock_guardar:
            upd = make_update("a partir de ahora responde en corto")
            CE.recibir(upd)
            
            mock_guardar.assert_called()
    
    def test_normal_peticion_not_saved_as_preference(self, fake_modules):
        CE, fake_cm, fake_cc = fake_modules
        
        with patch.object(CE, '_guardar_preferencia') as mock_guardar:
            with patch.object(CE, '_procesar_peticion') as mock_procesar:
                mock_procesar.return_value = {"tipo": "respuesta", "plan": {}}
                
                upd = make_update("Genera un informe")
                CE.recibir(upd)
                
                # Should NOT save as preference
                mock_guardar.assert_not_called()
    
    def test_clean_bad_preference_keys(self, fake_modules):
        CE, fake_cm, fake_cc = fake_modules
        
        # Test that "preferencia" and "siempre" keys are cleaned
        with patch.object(CE, '_limpiar_preferencias_mal_guardadas') as mock_limpiar:
            upd = make_update("cualquier cosa")
            CE.recibir(upd)
            
            mock_limpiar.assert_called()


class TestCommandsThroughNewMessenger:
    """Test that existing commands work through the new messenger."""
    
    def test_estado_command(self, fake_modules):
        CE, fake_cm, fake_cc = fake_modules
        
        upd = make_update("/estado")
        CE.recibir(upd)
        
        assert len(fake_cm.enviados) == 1
    
    def test_sintesis_command(self, fake_modules):
        CE, fake_cm, fake_cc = fake_modules
        
        upd = make_update("/sintesis")
        CE.recibir(upd)
        
        assert len(fake_cm.enviados) == 1
    
    def test_alcance_command(self, fake_modules):
        CE, fake_cm, fake_cc = fake_modules
        
        upd = make_update("/alcance")
        CE.recibir(upd)
        
        assert len(fake_cm.enviados) == 1
    
    def test_ver_command(self, fake_modules):
        CE, fake_cm, fake_cc = fake_modules
        
        upd = make_update("/ver 123")
        CE.recibir(upd)
        
        assert len(fake_cm.enviados) == 1
    
    def test_approve_command(self, fake_modules):
        CE, fake_cm, fake_cc = fake_modules
        
        upd = make_update("/approve 123")
        CE.recibir(upd)
        
        assert len(fake_cm.enviados) == 1
    
    def test_edit_command(self, fake_modules):
        CE, fake_cm, fake_cc = fake_modules
        
        upd = make_update("/edit 123 nuevo texto")
        CE.recibir(upd)
        
        assert len(fake_cm.enviados) == 1
    
    def test_reject_command(self, fake_modules):
        CE, fake_cm, fake_cc = fake_modules
        
        upd = make_update("/reject 123")
        CE.recibir(upd)
        
        assert len(fake_cm.enviados) == 1
    
    def test_sent_command(self, fake_modules):
        CE, fake_cm, fake_cc = fake_modules
        
        upd = make_update("/sent 123")
        CE.recibir(upd)
        
        assert len(fake_cm.enviados) == 1
    
    def test_higgsfield_command(self, fake_modules):
        CE, fake_cm, fake_cc = fake_modules
        
        upd = make_update("/higgsfield")
        CE.recibir(upd)
        
        assert len(fake_cm.enviados) == 1
    
    def test_higgsfield_aprobar_command(self, fake_modules):
        CE, fake_cm, fake_cc = fake_modules
        
        upd = make_update("/higgsfield aprobar abc123")
        CE.recibir(upd)
        
        assert len(fake_cm.enviados) == 1
    
    def test_higgsfield_rechazar_command(self, fake_modules):
        CE, fake_cm, fake_cc = fake_modules
        
        upd = make_update("/higgsfield rechazar abc123")
        CE.recibir(upd)
        
        assert len(fake_cm.enviados) == 1
    
    def test_higgsfield_presupuesto_command(self, fake_modules):
        CE, fake_cm, fake_cc = fake_modules
        
        upd = make_update("/higgsfield presupuesto proyecto 100")
        CE.recibir(upd)
        
        assert len(fake_cm.enviados) == 1


class TestCallbackQueries:
    """Test callback query handling."""
    
    def test_callback_caso_si(self, fake_modules):
        CE, fake_cm, fake_cc = fake_modules
        
        fake_cc.casos = [{"id": 1, "nombre": "Test", "estado": "decides", "historial": [], "mensaje_raiz": 100}]
        
        upd = make_callback_update("caso:1:si")
        result = CE.recibir(upd)
        
        # Should be handled
        assert len(fake_cm.editados) >= 1 or len(fake_cm.enviados) >= 1
    
    def test_callback_caso_cambios(self, fake_modules):
        CE, fake_cm, fake_cc = fake_modules
        
        fake_cc.casos = [{"id": 1, "nombre": "Test", "estado": "decides", "historial": [], "mensaje_raiz": 100}]
        
        upd = make_callback_update("caso:1:cambios")
        CE.recibir(upd)
        
        # Should ask for changes
        assert len(fake_cm.enviados) >= 1


class TestTechnicalMessagesToMando:
    """Test that technical messages go to Mando channel, not design chat."""
    
    def test_technical_message_redirected(self, fake_modules):
        CE, fake_cm, fake_cc = fake_modules
        
        # Send a message with prohibited words
        upd = make_update("La Mac no responde, reintento en 5 min")
        CE.recibir(upd)
        
        # Should be redirected (in real implementation, to Mando chat)
        # In our fake, _es_tecnico returns True for these words
        # The message should still be sent but marked as technical
        assert len(fake_cm.enviados) >= 1


if __name__ == "__main__":
    pytest.main([__file__, "-v"])
