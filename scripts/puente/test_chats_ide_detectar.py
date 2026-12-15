# -*- coding: utf-8 -*-
"""Pruebas de detección de chats instalados de Claude, Codex, Hermes y Antigravity."""
import json
import os
import sys
from pathlib import Path

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import chats_ide_detectar as C  # noqa: E402


def _jsonl(ruta, filas):
    ruta.parent.mkdir(parents=True, exist_ok=True)
    ruta.write_text(
        "".join(json.dumps(fila, ensure_ascii=False) + "\n" for fila in filas),
        encoding="utf-8",
    )


def test_detecta_los_cuatro_ides_con_titulo_y_ruta_relativa(tmp_path):
    claude = tmp_path / ".claude" / "projects" / "repo" / "claude-1.jsonl"
    codex = tmp_path / ".codex" / "sessions" / "2026" / "12" / "codex-1.jsonl"
    hermes = tmp_path / ".hermes" / "sessions" / "hermes-1.jsonl"
    antigravity = tmp_path / ".gemini" / "antigravity" / "conversations" / "antigravity-1"
    _jsonl(claude, [{"type": "user", "message": {"role": "user", "content": "Hola Claude"}}])
    _jsonl(codex, [{"type": "response_item", "payload": {
        "type": "message", "role": "user",
        "content": [{"type": "input_text", "text": "Hola Codex"}],
    }}])
    _jsonl(hermes, [{"role": "user", "content": "Hola Hermes"}])
    antigravity.parent.mkdir(parents=True, exist_ok=True)
    antigravity.write_text("conversación", encoding="utf-8")

    chats = C.detectar_chats(tmp_path)

    assert {chat["ide"] for chat in chats} == {"claude", "codex", "hermes", "antigravity"}
    assert {chat["id"] for chat in chats} == {
        "claude-1", "codex-1", "hermes-1", "antigravity-1",
    }
    titulos = {chat["ide"]: chat["titulo"] for chat in chats}
    assert titulos["claude"] == "Hola Claude"
    assert titulos["codex"] == "Hola Codex"
    assert titulos["hermes"] == "Hola Hermes"
    assert titulos["antigravity"] == "Chat sin título"
    assert all(not Path(chat["ruta_relativa"]).is_absolute() for chat in chats)


def test_ordena_por_modificado_descendente_y_recorta_por_ide(tmp_path):
    viejo = tmp_path / ".claude" / "projects" / "repo" / "viejo.jsonl"
    nuevo = tmp_path / ".claude" / "projects" / "repo" / "nuevo.jsonl"
    codex = tmp_path / ".codex" / "sessions" / "codex.jsonl"
    for ruta in (viejo, nuevo, codex):
        ruta.parent.mkdir(parents=True, exist_ok=True)
        ruta.write_text("{}", encoding="utf-8")
    os.utime(viejo, (100, 100))
    os.utime(nuevo, (200, 200))
    os.utime(codex, (300, 300))

    chats = C.detectar_chats(tmp_path, maximo_por_ide=1)

    assert [chat["id"] for chat in chats] == ["codex", "nuevo"]
    assert [chat["modificado"] for chat in chats] == [300, 200]
    assert C.resumen_por_ide(chats) == {"codex": 1, "claude": 1}


def test_sin_carpetas_devuelve_lista_vacia(tmp_path):
    assert C.detectar_chats(tmp_path) == []


def test_jsonl_roto_conserva_el_chat_sin_titulo(tmp_path):
    roto = tmp_path / ".hermes" / "sessions" / "roto.jsonl"
    roto.parent.mkdir(parents=True)
    roto.write_text("{no es json}\n", encoding="utf-8")

    chats = C.detectar_chats(tmp_path)

    assert len(chats) == 1
    assert chats[0]["titulo"] == "Chat sin título"


def test_omite_archivos_grandes_y_enlaces_fuera_de_home(tmp_path):
    home = tmp_path / "home"
    fuera = tmp_path / "fuera.jsonl"
    grande = home / ".codex" / "sessions" / "grande.jsonl"
    enlace = home / ".claude" / "projects" / "repo" / "enlace.jsonl"
    fuera.write_text("{}", encoding="utf-8")
    grande.parent.mkdir(parents=True)
    grande.write_bytes(b"x" * (2 * 1024 * 1024 + 1))
    enlace.parent.mkdir(parents=True)
    enlace.symlink_to(fuera)

    assert C.detectar_chats(home) == []
