#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""CAN1130C §10: orden del enrutador y ciclo de UNA tarjeta por petición.

Sin red ni Telegram real: se captura lo que recibir() pasa a canal_mensajes.enviar.
"""
import os
import sys

sys.path.insert(0, os.path.dirname(__file__))

import canal_enrutador as CE
import peticiones_telegram as mod
from peticiones_telegram import recibir


def test_orden_comando_caso_respuesta_corta_pregunta_peticion():
    """§3/§10.2: comando → caso → respuesta corta → pregunta → petición."""
    assert CE.clasificar("/estado", es_caso=True) == "comando"
    assert CE.clasificar("aprobar rec-1") == "comando"
    assert CE.clasificar("#4 cambios: más corto", es_caso=True) == "caso"
    assert CE.clasificar("sí") == "respuesta_corta"
    assert CE.clasificar("opción 2") == "respuesta_corta"
    assert CE.clasificar("¿cómo va el caso?") == "pregunta"
    assert CE.clasificar("haz una infografía de la síntesis") == "peticion"


def _preparar(monkeypatch, tmp_path):
    for k, v in (("CHAT", "123456"), ("TOKEN", "fake"), ("DIR", str(tmp_path)),
                 ("COLA", str(tmp_path / "cola.json")), ("ESTADO", str(tmp_path / "estado.json")),
                 ("SALIDAS", str(tmp_path / "salidas")),
                 ("PREFERENCIAS", str(tmp_path / "preferencias.json")),
                 ("RUTINAS", str(tmp_path / "rutinas.json"))):
        monkeypatch.setattr(mod, k, v)
    tarjetas, respuestas = [], []
    monkeypatch.setattr(mod, "enviar",
                        lambda t: tarjetas.append(t) or {"message_id": 777})
    monkeypatch.setattr("canal_mensajes.enviar",
                        lambda t: tarjetas.append(t) or {"message_id": 777})
    monkeypatch.setattr(mod, "decir", respuestas.append)
    return tarjetas, respuestas


def test_una_peticion_produce_una_tarjeta_entendi_sin_recibido_suelto(tmp_path, monkeypatch):
    """§10.2: una petición = 1 mensaje (📝 Entendí) + 0 ediciones; sin «Recibido ✓» suelto."""
    tarjetas, respuestas = _preparar(monkeypatch, tmp_path)
    recibir({"update_id": 1, "message": {"chat": {"id": "123456"},
                                          "text": "haz una infografía de la síntesis"}})
    assert len(tarjetas) == 1
    assert "📝" in tarjetas[0].texto and "Entendí" in tarjetas[0].texto
    assert not any("Recibido" in r for r in respuestas)
    cola = mod.leer_json(mod.COLA, [])
    assert cola[0]["message_id"] == 777  # la tarjeta se edita después, no se reenvía


def test_si_sin_pregunta_abierta_pregunta_por_el_caso_y_no_encola(tmp_path, monkeypatch):
    """§10.2: «Sí» sin pregunta abierta → 1 mensaje que pide el número del caso, sin encolar."""
    tarjetas, respuestas = _preparar(monkeypatch, tmp_path)
    monkeypatch.setattr(mod, "CONVERSACION", str(tmp_path / "conversacion.json"))
    recibir({"update_id": 2, "message": {"chat": {"id": "123456"}, "text": "sí"}})
    assert any("sí a qué" in r.lower() for r in respuestas)
    assert mod.leer_json(mod.COLA, []) == []


def test_fallo_en_procesado_produce_una_sola_tarjeta_sin_contradicciones(tmp_path, monkeypatch):
    """§10.6: un fallo = UNA tarjeta ⚠️ (nunca «lo reintento» + «lo retiro» a la vez)."""
    tarjetas, respuestas = _preparar(monkeypatch, tmp_path)

    def fallar(texto):
        raise RuntimeError("fallo simulado")

    monkeypatch.setattr(mod, "_responder_con_regla_permanente", fallar)
    recibir({"update_id": 3, "message": {"chat": {"id": "123456"},
                                          "text": "Recuerda: usa tono formal"}})
    avisos = [t.texto for t in tarjetas if "⚠️" in t.texto]
    assert len(avisos) == 1
    assert "retiro" not in avisos[0].lower()
    cola = mod.leer_json(mod.COLA, [])
    assert cola[0]["estado"] == "reintentar"
