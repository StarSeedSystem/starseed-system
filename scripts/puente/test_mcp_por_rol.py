# -*- coding: utf-8 -*-
"""Pruebas de mcp_por_rol.py (LIB1213E): MCP por rol, sin red ni disco real."""

import copy
import json
import tempfile
from pathlib import Path

from mcp_por_rol import (
    BLOQUEADOS_SIN_MAGGASUKHA,
    PAPELES,
    cargar_papeles,
    fragmento_claude,
    fragmento_opencode,
    fusionar,
    mcp_de_papel,
    papeles_de_mcp,
    validar,
)

RAIZ = Path(__file__).resolve().parents[2]
CONFIG_REAL = RAIZ / "config" / "mcp-por-rol-1213.json"


def _config_ejemplo() -> dict:
    return {
        "version": 1,
        "papeles": {
            "escritor": {
                "mcp": [
                    {"nombre": "context7", "repo": "upstash/context7",
                     "motivo": "documentación vigente al escribir"},
                    {"nombre": "supabase", "repo": "supabase/mcp",
                     "motivo": "esquema real antes de tocar datos"},
                ],
            },
            "revisor": {
                "mcp": [
                    {"nombre": "context7", "repo": "upstash/context7",
                     "motivo": "contrastar sin escribir código"},
                ],
            },
        },
        "bloqueados": [
            {"repo": "stripe/ai", "motivo": "mueve dinero: palabra de Maggasukha"},
        ],
    }


def test_cada_papel_tiene_su_lista_de_mcp():
    cfg = _config_ejemplo()
    assert [m["nombre"] for m in mcp_de_papel(cfg, "escritor")] == ["context7", "supabase"]
    assert mcp_de_papel(cfg, "papel_que_no_existe") == []


def test_inverso_papeles_de_un_mcp():
    cfg = _config_ejemplo()
    assert sorted(papeles_de_mcp(cfg, "context7")) == ["escritor", "revisor"]
    assert papeles_de_mcp(cfg, "n8n-mcp") == []


def test_validar_acepta_mi_config_y_detecta_errores():
    assert validar(_config_ejemplo()) == []
    malo = copy.deepcopy(_config_ejemplo())
    malo["papeles"]["escritor"]["mcp"].append(
        {"nombre": "ai", "repo": "stripe/ai", "motivo": "prohibido sin Maggasukha"})
    malo["papeles"]["revisor"]["mcp"][0]["motivo"] = ""
    errores = validar(malo)
    assert any("stripe/ai" in e for e in errores)
    assert any("motivo" in e.lower() for e in errores)


def test_fragmento_claude_en_formato_mcpservers():
    frag = fragmento_claude(_config_ejemplo(), "escritor")
    assert set(frag["mcpServers"]) == {"context7", "supabase"}
    assert frag["mcpServers"]["context7"]["url"].startswith("https://")


def test_fragmento_opencode_en_formato_mcp():
    frag = fragmento_opencode(_config_ejemplo(), "escritor")
    assert set(frag["mcp"]) == {"context7", "supabase"}
    assert frag["mcp"]["supabase"]["type"] == "remote"
    assert frag["mcp"]["supabase"]["enabled"] is True


def test_fusionar_no_borra_lo_que_ya_habia():
    existente = {"mcpServers": {"otro": {"command": "npx", "args": ["x"]},
                                "context7": {"command": "viejo"}}}
    nuevo = {"mcpServers": {"context7": {"url": "https://nuevo"}}}
    fusionado = fusionar(copy.deepcopy(existente), nuevo, "mcpServers")
    assert fusionado["mcpServers"]["otro"]["command"] == "npx"
    assert fusionado["mcpServers"]["context7"]["url"] == "https://nuevo"


def test_fusionar_conserva_claves_ajenas():
    existente = {"tema": "oscuro", "mcpServers": {}}
    fusionado = fusionar(existente, {"mcpServers": {"a": {}}}, "mcpServers")
    assert fusionado["tema"] == "oscuro"
    assert fusionado["mcpServers"] == {"a": {}}


def test_cargar_papeles_lee_el_fichero_y_tolerar_ausencia_de_motivo_falla():
    with tempfile.TemporaryDirectory() as tmp:
        ruta = Path(tmp) / "c.json"
        ruta.write_text(json.dumps(_config_ejemplo()), encoding="utf-8")
        assert cargar_papeles(ruta)["papeles"]["escritor"]["mcp"][0]["nombre"] == "context7"
        assert cargar_papeles(Path(tmp) / "no.json") == {"papeles": {}}


def test_la_config_real_existe_y_sin_stripe_en_papel_alguno():
    cfg = cargar_papeles(CONFIG_REAL)
    assert cfg["papeles"], "config/mcp-por-rol-1213.json debe traer papeles"
    for papel in PAPELES:
        assert papel in cfg["papeles"], papel
    assert validar(cfg) == []
    for papel, datos in cfg["papeles"].items():
        for m in datos.get("mcp", []):
            assert m["repo"] not in BLOQUEADOS_SIN_MAGGASUKHA, (papel, m)
            assert m["motivo"].strip(), (papel, m)
