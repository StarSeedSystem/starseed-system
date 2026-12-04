# -*- coding: utf-8 -*-
"""CAN1130A-d2: el sincronizador de dirección entrega el chat de diseño por el mensajero único."""
from __future__ import annotations

import sys
from pathlib import Path
from typing import Any, Dict, List

import pytest

AQUI = Path(__file__).resolve().parent
if str(AQUI) not in sys.path:
    sys.path.insert(0, str(AQUI))

import canal_mensajes as CM
import sincronizador_direccion as SD


@pytest.fixture()
def mensajero(tmp_path, monkeypatch):
    """Cliente falso del mensajero: registra lo que saldría a Telegram, sin red."""
    enviados: List[tuple[str, Dict[str, Any]]] = []
    monkeypatch.setattr(CM, "MENSAJES_ENVIADOS", str(tmp_path / "mensajes_enviados.json"))
    monkeypatch.setattr(CM, "CANAL_DIR", str(tmp_path / "canal"))
    monkeypatch.setattr(CM, "TECNICOS_LOG", str(tmp_path / "tecnicos.log"))
    monkeypatch.setattr(CM, "CHAT", "chat-diseno")
    monkeypatch.setattr(
        CM,
        "tg",
        lambda metodo, datos=None, timeout=70: (
            enviados.append((metodo, datos or {}))
            or {"ok": True, "result": {"message_id": len(enviados)}}
        ),
    )
    monkeypatch.setattr(CM, "_registrar_mensaje_audiovisual", lambda *a, **k: None)
    monkeypatch.setattr(CM, "_reflejar_en_mac", lambda *a, **k: None)
    return enviados


def _publicar(tmp_path, texto: str, **extra):
    return SD.publicar_en_canal_especializado(
        "audiovisual",
        texto,
        de="metagenesis",
        origen="metagenesis",
        enviar_telegram=True,
        raiz=tmp_path,
        espejar_hermes=False,
        enrutar_direccion=False,
        **extra,
    )


@pytest.mark.parametrize(
    "texto",
    [
        "Hola Alex **negrita**\n# Título\n" + ("detalle " * 200),
        "**Otro** de Alex con markdown y muchísimo texto\n" + ("más " * 400),
    ],
)
def test_mensaje_de_diseno_sale_html_cortado_y_sin_markdown_crudo(mensajero, tmp_path, texto):
    res = _publicar(tmp_path, texto)
    assert res["ok"] and res["telegram_ok"]
    assert len(mensajero) == 1
    metodo, payload = mensajero[0]
    assert metodo == "sendMessage"
    assert payload["parse_mode"] == "HTML"
    assert len(payload["text"]) <= CM.LIMITE_TEXTO
    for crudo in ("**", "Alex"):
        assert crudo not in payload["text"]
    assert not payload["text"].lstrip().startswith("#")
    assert "Maggasukha" in payload["text"]


def test_aviso_tecnico_no_llega_al_chat_de_diseno_y_va_al_mando(mensajero, tmp_path, monkeypatch):
    monkeypatch.setenv("TELEGRAM_MANDO_CHAT_ID", "chat-mando")
    res = _publicar(tmp_path, "La Mac no responde (la puerta contestó 401)")
    assert res["telegram_ok"]
    assert len(mensajero) == 1
    assert mensajero[0][1]["chat_id"] == "chat-mando"


def test_cliente_falso_inyectado_sigue_recibiendo_el_texto(tmp_path):
    vistos = []
    ok, detalle = SD.enviar_telegram_canal(
        "audiovisual",
        "Propuesta DESIGN.md lista para aprobación",
        enviar_fn=lambda token, chat, cuerpo: (vistos.append((token, chat, cuerpo)) or True, "ok"),
    )
    assert ok and detalle == "ok"
    assert vistos and "Propuesta DESIGN.md" in vistos[0][2]


def test_canal_principal_no_pasa_por_el_mensajero_de_diseno(mensajero, tmp_path):
    vistos = []
    res = SD.publicar_en_canal_especializado(
        "principal",
        "Aviso del canal principal",
        de="metagenesis",
        enviar_telegram=True,
        raiz=tmp_path,
        espejar_hermes=False,
        enviar_fn=lambda token, chat, cuerpo: (vistos.append((token, chat, cuerpo)) or True, "ok"),
    )
    assert res["telegram_ok"]
    assert vistos and "Aviso del canal principal" in vistos[0][2]
    assert mensajero == []


def test_mismo_aviso_de_diseno_no_se_repite_en_24_horas(mensajero, tmp_path):
    SD.enviar_telegram_canal("audiovisual", "Mismo aviso de diseño")
    SD.enviar_telegram_canal("audiovisual", "Mismo aviso de diseño")
    assert len(mensajero) == 1
