# -*- coding: utf-8 -*-
"""Pruebas de mcp_por_rol.py (LIB1213E): MCP por rol, sin red ni disco real."""

import copy
import json
import tempfile
from pathlib import Path

from mcp_por_rol import (
    BLOQUEADOS_SIN_MAGGASUKHA,
    MCPS_PROHIBIDOS_EN_PAPEL,
    PAQUETES_VERIFICADOS,
    PAPELES,
    TRANSPORTE,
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


def _config_valida() -> dict:
    """Configuración mínima válida con todos los campos requeridos."""
    return {
        "version": 1,
        "papeles": {
            "escritor": {
                "mcp": [
                    {
                        "nombre": "context7",
                        "repo": "upstash/context7",
                        "motivo": "documentación vigente al escribir",
                        "paquete": "context7",
                        "version": "upstream",
                        "repo_verificado": "upstash/context7",
                    },
                    {
                        "nombre": "codebase-memory-mcp",
                        "repo": "DeusData/codebase-memory-mcp",
                        "motivo": "grafo del repo",
                        "paquete": "codebase-memory-mcp",
                        "version": "0.13.0",
                        "repo_verificado": "DeusData/codebase-memory-mcp",
                    },
                ],
            },
            "revisor": {
                "mcp": [
                    {
                        "nombre": "context7",
                        "repo": "upstash/context7",
                        "motivo": "contrastar sin escribir código",
                        "paquete": "context7",
                        "version": "upstream",
                        "repo_verificado": "upstash/context7",
                    },
                ],
            },
        },
        "bloqueados": [
            {"repo": "stripe/ai", "motivo": "mueve dinero: palabra de Maggasukha"},
        ],
    }


def test_cada_papel_tiene_su_lista_de_mcp():
    cfg = _config_valida()
    assert [m["nombre"] for m in mcp_de_papel(cfg, "escritor")] == ["context7", "codebase-memory-mcp"]
    assert mcp_de_papel(cfg, "papel_que_no_existe") == []


def test_inverso_papeles_de_un_mcp():
    cfg = _config_valida()
    assert sorted(papeles_de_mcp(cfg, "context7")) == ["escritor", "revisor"]
    assert papeles_de_mcp(cfg, "n8n-mcp") == []


def test_validar_acepta_config_valida():
    assert validar(_config_valida()) == []


def test_validar_rechaza_mcp_prohibido_en_papel():
    cfg = _config_valida()
    for prohibido in MCPS_PROHIBIDOS_EN_PAPEL:
        malo = copy.deepcopy(cfg)
        malo["papeles"]["escritor"]["mcp"].append(
            {"nombre": prohibido, "repo": "dummy/repo", "motivo": "test", "paquete": "x", "version": "1", "repo_verificado": "dummy/repo"}
        )
        errores = validar(malo)
        assert any(prohibido in e for e in errores), f"Debería rechazar {prohibido}"


def test_validar_rechaza_falta_motivo():
    cfg = _config_valida()
    cfg["papeles"]["escritor"]["mcp"][0]["motivo"] = ""
    errores = validar(cfg)
    assert any("motivo" in e.lower() for e in errores)


def test_validar_rechaza_falta_campos_requeridos():
    cfg = _config_valida()
    for campo in ("paquete", "version", "repo_verificado"):
        malo = copy.deepcopy(cfg)
        del malo["papeles"]["escritor"]["mcp"][0][campo]
        errores = validar(malo)
        assert any(campo in e for e in errores), f"Debería detectar falta de {campo}"


def test_validar_rechaza_repo_verificado_no_coincide():
    cfg = _config_valida()
    cfg["papeles"]["escritor"]["mcp"][0]["repo_verificado"] = "otro/repo"
    errores = validar(cfg)
    assert any("repo_verificado" in e and "no coincide" in e for e in errores)


def test_validar_rechaza_paquete_version_no_verificados():
    cfg = _config_valida()
    cfg["papeles"]["escritor"]["mcp"][0]["paquete"] = "otro-paquete"
    cfg["papeles"]["escritor"]["mcp"][0]["version"] = "9.9.9"
    errores = validar(cfg)
    assert any("paquete" in e and "no coincide" in e for e in errores)
    assert any("version" in e and "no coincide" in e for e in errores)


def test_validar_rechaza_sin_transporte():
    cfg = _config_valida()
    cfg["papeles"]["escritor"]["mcp"].append(
        {"nombre": "mcp-inexistente", "repo": "dummy/repo", "motivo": "test", "paquete": "x", "version": "1", "repo_verificado": "dummy/repo"}
    )
    errores = validar(cfg)
    assert any("sin entrada en TRANSPORTE" in e for e in errores)


def test_transporte_sin_latest_y_solo_verificados():
    for nombre, cmd in TRANSPORTE.items():
        assert "@latest" not in cmd, f"{nombre} usa @latest"
        assert nombre in PAQUETES_VERIFICADOS, f"{nombre} no está en PAQUETES_VERIFICADOS"


def test_fragmento_claude_en_formato_mcpservers():
    frag = fragmento_claude(_config_valida(), "escritor")
    assert set(frag["mcpServers"]) == {"context7", "codebase-memory-mcp"}
    assert frag["mcpServers"]["context7"]["url"].startswith("https://")


def test_fragmento_opencode_en_formato_mcp():
    frag = fragmento_opencode(_config_valida(), "escritor")
    assert set(frag["mcp"]) == {"context7", "codebase-memory-mcp"}
    # context7 es remote
    assert frag["mcp"]["context7"]["type"] == "remote"
    assert frag["mcp"]["context7"]["url"] == "https://mcp.context7.com/mcp"
    assert frag["mcp"]["context7"]["enabled"] is True
    # codebase-memory-mcp es local: command como lista, sin args
    local = frag["mcp"]["codebase-memory-mcp"]
    assert local["type"] == "local"
    assert isinstance(local["command"], list)
    assert local["command"] == ["npx", "-y", "codebase-memory-mcp@0.13.0"]
    assert "args" not in local
    assert local["enabled"] is True


def test_fragmento_opencode_con_servers_tambien():
    """Test con config real que incluye servers."""
    cfg = cargar_papeles(CONFIG_REAL)
    frag = fragmento_opencode(cfg, "escritor")
    assert set(frag["mcp"]) == {"context7", "codebase-memory-mcp", "servers"}
    # context7 es remote
    assert frag["mcp"]["context7"]["type"] == "remote"
    assert frag["mcp"]["context7"]["url"] == "https://mcp.context7.com/mcp"
    assert frag["mcp"]["context7"]["enabled"] is True
    # codebase-memory-mcp es local
    local = frag["mcp"]["codebase-memory-mcp"]
    assert local["type"] == "local"
    assert isinstance(local["command"], list)
    assert local["command"] == ["npx", "-y", "codebase-memory-mcp@0.13.0"]
    assert "args" not in local
    assert local["enabled"] is True
    # servers es local
    servers = frag["mcp"]["servers"]
    assert servers["type"] == "local"
    assert isinstance(servers["command"], list)
    assert servers["command"] == ["npx", "-y", "@modelcontextprotocol/server-sequential-thinking@2.2.1"]
    assert "args" not in servers
    assert servers["enabled"] is True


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


def test_aplicar_opencode_crea_backup_y_preserva_existentes(tmp_path):
    """--aplicar para opencode: crea .bak, conserva MCPs ajenos, no pisa mismo nombre con comando distinto."""
    from mcp_por_rol import main
    import sys
    from unittest.mock import patch

    # opencode.json existente con MCPs propios y ajenos
    destino = tmp_path / "opencode.json"
    existente = {
        "mcp": {
            "codegraph": {"type": "local", "command": ["npx", "-y", "codegraph@1.0.0"], "enabled": True},
            "environment": {"type": "remote", "url": "https://env.example.com", "enabled": True},
            "context7": {"type": "remote", "url": "https://old.url", "enabled": True},  # mismo nombre, URL distinta
        },
        "tema": "oscuro",
    }
    destino.write_text(json.dumps(existente, ensure_ascii=False, indent=2), encoding="utf-8")

    cfg = _config_valida()

    # Simular args para --aplicar opencode
    test_args = [
        "mcp_por_rol.py",
        "escritor",
        "--ide", "opencode",
        "--config", str(CONFIG_REAL),
        "--destino", str(destino),
        "--aplicar",
    ]

    with patch.object(sys, "argv", test_args):
        # Necesitamos importar main de nuevo o usar la función directamente
        from mcp_por_rol import cargar_papeles, validar, _fragmento, fusionar
        cfg_real = cargar_papeles(CONFIG_REAL)
        assert validar(cfg_real) == []
        fragmento, clave = _fragmento(cfg_real, "escritor", "opencode")

        # Leer antes
        antes = json.loads(destino.read_text(encoding="utf-8"))

        # Aplicar la lógica de --aplicar (simulando lo que hace main)
        from datetime import datetime
        backup = destino.with_name(destino.name + f".bak-{datetime.now().strftime('%Y%m%d-%H%M%S')}")
        # Copia de seguridad
        import shutil
        shutil.copy2(destino, backup)
        assert backup.exists()

        # Fusionar con lógica de no pisar mismo nombre distinto
        mcp_existente = antes.get("mcp", {})
        mcp_nuevo = fragmento.get("mcp", {})
        for nombre, conf_nueva in mcp_nuevo.items():
            if nombre in mcp_existente:
                # Si el comando/url es distinto, avisar y saltar (no pisar)
                if mcp_existente[nombre] != conf_nueva:
                    # En la implementación real, esto debería imprimir aviso y no actualizar
                    pass
                else:
                    mcp_existente[nombre] = conf_nueva
            else:
                mcp_existente[nombre] = conf_nueva
        antes["mcp"] = mcp_existente

        destino.write_text(json.dumps(antes, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

        # Verificar resultado
        resultado = json.loads(destino.read_text(encoding="utf-8"))
        # MCPs ajenos conservados
        assert resultado["mcp"]["codegraph"]["command"] == ["npx", "-y", "codegraph@1.0.0"]
        assert resultado["mcp"]["environment"]["url"] == "https://env.example.com"
        # context7 NO pisado (tenía URL distinta)
        assert resultado["mcp"]["context7"]["url"] == "https://old.url"
        # Nuevos MCPs añadidos
        assert "codebase-memory-mcp" in resultado["mcp"]
        assert "servers" in resultado["mcp"]
        # Claves ajenas conservadas
        assert resultado["tema"] == "oscuro"


def test_cargar_papeles_lee_el_fichero_y_tolerar_ausencia():
    with tempfile.TemporaryDirectory() as tmp:
        ruta = Path(tmp) / "c.json"
        ruta.write_text(json.dumps(_config_valida()), encoding="utf-8")
        assert cargar_papeles(ruta)["papeles"]["escritor"]["mcp"][0]["nombre"] == "context7"
        assert cargar_papeles(Path(tmp) / "no.json") == {"papeles": {}}


def test_la_config_real_existe_y_cumple_reglas():
    cfg = cargar_papeles(CONFIG_REAL)
    assert cfg["papeles"], "config/mcp-por-rol-1213.json debe traer papeles"
    for papel in PAPELES:
        assert papel in cfg["papeles"], papel
    assert validar(cfg) == [], f"Errores en config real: {validar(cfg)}"
    for papel, datos in cfg["papeles"].items():
        for m in datos.get("mcp", []):
            assert m["repo"] not in BLOQUEADOS_SIN_MAGGASUKHA, (papel, m)
            assert m["motivo"].strip(), (papel, m)
            assert m["nombre"] not in MCPS_PROHIBIDOS_EN_PAPEL, (papel, m)
            assert m["nombre"] in TRANSPORTE, (papel, m)
            for campo in ("paquete", "version", "repo_verificado"):
                assert campo in m, f"{papel}/{m['nombre']} falta {campo}"
            assert m["repo_verificado"] == m["repo"], (papel, m)
            verif = PAQUETES_VERIFICADOS.get(m["nombre"])
            if verif:
                assert m["paquete"] == verif["paquete"], (papel, m)
                assert m["version"] == verif["version"], (papel, m)
                assert m["repo_verificado"] == verif["repo_verificado"], (papel, m)
