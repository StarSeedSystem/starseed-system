#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Pruebas para el registro de canales y el comando `medios` (CAN1201M).

PROHIBIDO: Telegram, GitHub, Antigravity o cualquier red real y credenciales.
Nunca imprimir tokens ni ids de chat de Telegram.
"""
from __future__ import annotations

import json
import sys
import tempfile
from pathlib import Path
from typing import Any, Dict, List

import pytest

AQUI = Path(__file__).parent
if str(AQUI) not in sys.path:
    sys.path.insert(0, str(AQUI))

import sincronizador_direccion as S


REGISTRO_EJEMPLO: Dict[str, Dict[str, Any]] = {
    "principal": {
        "nombre": "Principal",
        "telegram_env_token": "TELEGRAM_MAGGACORTEX_BOT_TOKEN",
        "telegram_env_chat_id": "TELEGRAM_MAGGACORTEX_CHAT_ID",
        "telegram_bot": "@starseed_neurocortex_bot",
        "hermes_sesion": "hermes_sesion_principal",
        "hermes_sesion_titulo": "Dirección MetaGenesis",
        "antigravity_chat_id": "antigravity_chat_principal",
        "claude_cowork": True,
        "claude_cli_mac": False,
        "codex_chatgpt": True,
        "astraura_puente": "genesis",
        "espejo_jsonl": "mando/director/chat.jsonl",
        "nodos": [
            {"id": "mac", "nombre": "Mac M1", "papel": "cartero", "neuronas": ["MaggaBook"]},
            {"id": "a1", "nombre": "A1 Oracle", "papel": "nube", "neuronas": []},
        ],
        "capas_sincronizacion": {
            "directo_p2p": ["wifi_directo"],
            "router": ["wifi_router"],
        },
    },
    "general": {
        "nombre": "General",
        "telegram_env_token": "TELEGRAM_BOT_TOKEN",
        "telegram_env_chat_id": "TELEGRAM_CHAT_ID",
        "telegram_bot": "@starseed_puente_bot",
        "hermes_sesion": "hermes_sesion_general",
        "hermes_sesion_titulo": "Enlace general",
        "antigravity_chat_id": "antigravity_chat_general",
        "claude_cowork": False,
        "claude_cli_mac": False,
        "codex_chatgpt": False,
        "astraura_puente": "hermes-avisos",
        "espejo_jsonl": "mando/director/general.jsonl",
        "nodos": [],
        "capas_sincronizacion": {},
    },
    "audiovisual": {
        "nombre": "Audiovisual y diseño",
        "telegram_env_token": "TELEGRAM_SINTESIS_BOT_TOKEN",
        "telegram_env_chat_id": "TELEGRAM_SINTESIS_CHAT_ID",
        "telegram_bot": "@StarSeed_Design_bot",
        "hermes_sesion": "hermes_sesion_audiovisual",
        "hermes_sesion_titulo": "Producción Audiovisual",
        "antigravity_chat_id": "antigravity_chat_audiovisual",
        "claude_cowork": False,
        "claude_cli_mac": False,
        "codex_chatgpt": False,
        "astraura_puente": "peticiones",
        "espejo_jsonl": "mando/director/audiovisual.jsonl",
        "nodos": [],
        "capas_sincronizacion": {},
    },
}


class TestRegistroCanales:
    """Pruebas del registro ~/.starseed/canales-direccion.json."""

    def test_registro_tiene_tres_canales(self):
        assert set(REGISTRO_EJEMPLO.keys()) == {"principal", "general", "audiovisual"}

    def test_cada_canal_tiene_nombre(self):
        for canal in S.CANALES_ESPECIALIZADOS:
            assert "nombre" in REGISTRO_EJEMPLO[canal]
            assert isinstance(REGISTRO_EJEMPLO[canal]["nombre"], str)
            assert REGISTRO_EJEMPLO[canal]["nombre"].strip()

    def test_cada_canal_tiene_telegram_bot(self):
        for canal in S.CANALES_ESPECIALIZADOS:
            cfg = REGISTRO_EJEMPLO[canal]
            assert "telegram_bot" in cfg
            assert cfg["telegram_bot"].startswith("@")

    def test_cada_canal_tiene_hermes_sesion(self):
        for canal in S.CANALES_ESPECIALIZADOS:
            cfg = REGISTRO_EJEMPLO[canal]
            assert "hermes_sesion" in cfg
            assert "hermes_sesion_titulo" in cfg

    def test_cada_canal_tiene_antigravity_chat_id(self):
        for canal in S.CANALES_ESPECIALIZADOS:
            cfg = REGISTRO_EJEMPLO[canal]
            assert "antigravity_chat_id" in cfg
            assert isinstance(cfg["antigravity_chat_id"], str)

    def test_cada_canal_tiene_claude_codex_flags(self):
        for canal in S.CANALES_ESPECIALIZADOS:
            cfg = REGISTRO_EJEMPLO[canal]
            assert "claude_cowork" in cfg
            assert "claude_cli_mac" in cfg
            assert "codex_chatgpt" in cfg
            assert isinstance(cfg["claude_cowork"], bool)
            assert isinstance(cfg["claude_cli_mac"], bool)
            assert isinstance(cfg["codex_chatgpt"], bool)

    def test_cada_canal_tiene_astraura_puente(self):
        for canal in S.CANALES_ESPECIALIZADOS:
            cfg = REGISTRO_EJEMPLO[canal]
            assert "astraura_puente" in cfg
            assert cfg["astraura_puente"] in ("genesis", "hermes-avisos", "peticiones")

    def test_cada_canal_tiene_espejo_jsonl(self):
        for canal in S.CANALES_ESPECIALIZADOS:
            cfg = REGISTRO_EJEMPLO[canal]
            assert "espejo_jsonl" in cfg
            assert cfg["espejo_jsonl"].startswith("mando/director/")
            assert cfg["espejo_jsonl"].endswith(".jsonl")

    def test_cada_canal_tiene_nodos(self):
        for canal in S.CANALES_ESPECIALIZADOS:
            cfg = REGISTRO_EJEMPLO[canal]
            assert "nodos" in cfg
            assert isinstance(cfg["nodos"], list)
            for nodo in cfg["nodos"]:
                assert "id" in nodo
                assert "nombre" in nodo
                assert "papel" in nodo
                assert "neuronas" in nodo
                assert isinstance(nodo["neuronas"], list)

    def test_cada_canal_tiene_capas_sincronizacion(self):
        for canal in S.CANALES_ESPECIALIZADOS:
            cfg = REGISTRO_EJEMPLO[canal]
            assert "capas_sincronizacion" in cfg
            assert isinstance(cfg["capas_sincronizacion"], dict)
            for capa, medios in cfg["capas_sincronizacion"].items():
                assert isinstance(medios, list)

    def test_principal_tiene_claude_cowork_true(self):
        assert REGISTRO_EJEMPLO["principal"]["claude_cowork"] is True
        assert REGISTRO_EJEMPLO["principal"]["codex_chatgpt"] is True

    def test_general_y_audiovisual_no_tienen_claude_cowork(self):
        assert REGISTRO_EJEMPLO["general"]["claude_cowork"] is False
        assert REGISTRO_EJEMPLO["audiovisual"]["claude_cowork"] is False

    def test_no_hay_valores_secretos_en_registro(self):
        """Verifica que el registro solo contiene nombres de variables, no valores secretos reales."""
        # Patrones que indican valores secretos REALES (no nombres de variables)
        prohibidos = ["sk-", "Bearer ", "ghp_", "glpat-", "xoxb-", "xoxp-", "api_key=", "secret="]
        registro_str = json.dumps(REGISTRO_EJEMPLO)
        for p in prohibidos:
            assert p not in registro_str, f"Se encontró patrón prohibido '{p}' en el registro"

        # Verificar que los valores son nombres de variables de entorno (mayúsculas con guiones bajos)
        import re
        patron_env = re.compile(r"[A-Z_]+_[A-Z_]+")
        # Los campos *_env_* deben contener nombres de variables, no valores
        for canal, cfg in REGISTRO_EJEMPLO.items():
            for k, v in cfg.items():
                if k.endswith("_env_token") or k.endswith("_env_chat_id"):
                    assert isinstance(v, str)
                    assert patron_env.fullmatch(v), f"Campo {k} debe ser nombre de variable de entorno: {v}"


class TestComandoMedios:
    """Pruebas del comando `medios` de sincronizador_direccion.py."""

    def test_construir_lista_medios_devuelve_lista(self):
        medios = S._construir_lista_medios("principal", REGISTRO_EJEMPLO["principal"])
        assert isinstance(medios, list)
        assert len(medios) > 0

    def test_medios_tienen_campos_requeridos(self):
        medios = S._construir_lista_medios("principal", REGISTRO_EJEMPLO["principal"])
        for m in medios:
            assert "tipo" in m
            assert "nombre" in m
            assert "vivo" in m
            assert "recibe" in m
            assert "envia" in m
            assert "ultima_senal" in m
            assert isinstance(m["vivo"], bool)
            assert isinstance(m["recibe"], bool)
            assert isinstance(m["envia"], bool)

    def test_telegram_vivo_cuando_hay_token_y_chat_id(self):
        medios = S._construir_lista_medios("principal", REGISTRO_EJEMPLO["principal"])
        tg = next(m for m in medios if m["tipo"] == "telegram")
        assert tg["vivo"] is True
        assert tg["recibe"] is True
        assert tg["envia"] is True

    def test_hermes_vivo_cuando_hay_sesion(self):
        medios = S._construir_lista_medios("principal", REGISTRO_EJEMPLO["principal"])
        hm = next(m for m in medios if m["tipo"] == "hermes")
        assert hm["vivo"] is True

    def test_antigravity_vivo_cuando_hay_chat_id(self):
        medios = S._construir_lista_medios("principal", REGISTRO_EJEMPLO["principal"])
        ag = next(m for m in medios if m["tipo"] == "antigravity_cli")
        assert ag["vivo"] is True

    def test_claude_cowork_vivo_solo_en_principal(self):
        medios_prin = S._construir_lista_medios("principal", REGISTRO_EJEMPLO["principal"])
        medios_gen = S._construir_lista_medios("general", REGISTRO_EJEMPLO["general"])
        cc_prin = next(m for m in medios_prin if m["tipo"] == "claude_cowork")
        cc_gen = next(m for m in medios_gen if m["tipo"] == "claude_cowork")
        assert cc_prin["vivo"] is True
        assert cc_gen["vivo"] is False
        assert "No configurado" in (cc_gen.get("advertencia") or "")

    def test_claude_cli_mac_apagado_en_todos(self):
        for canal in S.CANALES_ESPECIALIZADOS:
            medios = S._construir_lista_medios(canal, REGISTRO_EJEMPLO[canal])
            cc = next(m for m in medios if m["tipo"] == "claude_cli_mac")
            assert cc["vivo"] is False
            assert "Apagado" in (cc.get("advertencia") or "")

    def test_astraura_vivo_cuando_hay_puente(self):
        for canal in S.CANALES_ESPECIALIZADOS:
            medios = S._construir_lista_medios(canal, REGISTRO_EJEMPLO[canal])
            as_ = next(m for m in medios if m["tipo"] == "astraura")
            assert as_["vivo"] is True

    def test_metagenesis_localhost_siempre_vivo(self):
        for canal in S.CANALES_ESPECIALIZADOS:
            medios = S._construir_lista_medios(canal, REGISTRO_EJEMPLO[canal])
            ml = next(m for m in medios if m["tipo"] == "metagenesis_localhost")
            assert ml["vivo"] is True
            assert ml["recibe"] is True
            assert ml["envia"] is True

    def test_cmd_medios_con_registro_valido(self, capsys, monkeypatch):
        """Prueba el comando `medios` con un registro temporal válido."""
        with tempfile.TemporaryDirectory() as tmp:
            ruta = Path(tmp) / "canales-direccion.json"
            ruta.write_text(json.dumps(REGISTRO_EJEMPLO, ensure_ascii=False))

            # Monkeypatch para usar el archivo temporal
            monkeypatch.setattr(S, "RUTA_CANALES_DEFECTO", str(ruta))

            # Ejecutar comando
            codigo = S._cmd_medios(None)

            # Capturar salida
            out = capsys.readouterr().out

            # El comando retorna 1 si hay advertencias (media caídos esperados como claude_cli_mac)
            # Lo importante es que la salida sea correcta
            assert codigo in (0, 1)
            assert "Principal" in out
            assert "General" in out
            assert "Audiovisual y diseño" in out
            assert "@starseed_neurocortex_bot" in out
            assert "Dirección MetaGenesis" in out
            assert "antigravity_chat_principal" in out
            assert "✓" in out or "✗" in out  # Algunos medios vivos, otros no

    def test_cmd_medios_filtra_por_canal(self, capsys, monkeypatch):
        with tempfile.TemporaryDirectory() as tmp:
            ruta = Path(tmp) / "canales-direccion.json"
            ruta.write_text(json.dumps(REGISTRO_EJEMPLO, ensure_ascii=False))
            monkeypatch.setattr(S, "RUTA_CANALES_DEFECTO", str(ruta))

            codigo = S._cmd_medios("general")
            out = capsys.readouterr().out

            assert codigo in (0, 1)
            assert "General" in out
            assert "Principal" not in out
            assert "Audiovisual" not in out

    def test_cmd_medios_canal_desconocido(self, capsys, monkeypatch):
        with tempfile.TemporaryDirectory() as tmp:
            ruta = Path(tmp) / "canales-direccion.json"
            ruta.write_text(json.dumps(REGISTRO_EJEMPLO, ensure_ascii=False))
            monkeypatch.setattr(S, "RUTA_CANALES_DEFECTO", str(ruta))

            codigo = S._cmd_medios("inexistente")
            out = capsys.readouterr().out

            assert codigo == 1
            assert "Canal desconocido" in out

    def test_cmd_medios_registro_vacio(self, capsys, monkeypatch):
        with tempfile.TemporaryDirectory() as tmp:
            ruta = Path(tmp) / "canales-direccion.json"
            ruta.write_text("{}")
            monkeypatch.setattr(S, "RUTA_CANALES_DEFECTO", str(ruta))

            codigo = S._cmd_medios(None)
            out = capsys.readouterr().out

            assert codigo == 1
            assert "no encontrado o vacío" in out


class TestPublicarCanal:
    """Pruebas de la función publicar_en_canal_especializado (sin red real)."""

    def test_publicar_devuelve_medios_entregados(self):
        """Verifica que el resultado incluye el detalle por medio."""
        # Usamos un registro mínimo para la prueba
        registro_min = {
            "principal": REGISTRO_EJEMPLO["principal"],
        }

        def enviar_fn_mock(tok: str, cid: str, texto: str):
            return True, "ok"

        def antigravity_fn_mock(chat_id: str, texto: str):
            return True, "enviado a antigravity"

        res = S.publicar_en_canal_especializado(
            "principal",
            "Mensaje de prueba",
            de="alex",
            origen="metagenesis",
            enviar_telegram=True,
            enviar_fn=enviar_fn_mock,
            antigravity_fn=antigravity_fn_mock,
            canales_cfg=registro_min,
            raiz=Path(tempfile.gettempdir()),
        )

        assert res["ok"] is True
        assert "medios_entregados" in res
        medios = res["medios_entregados"]
        assert "telegram" in medios
        assert "hermes" in medios
        assert "antigravity_cli" in medios
        assert "espejo_jsonl" in medios
        assert "metagenesis_localhost" in medios
        for medio, info in medios.items():
            assert "ok" in info
            assert "detalle" in info

    def test_publicar_sin_telegram(self):
        registro_min = {"principal": REGISTRO_EJEMPLO["principal"]}

        def antigravity_fn_mock(chat_id: str, texto: str):
            return True, "enviado a antigravity"

        res = S.publicar_en_canal_especializado(
            "principal",
            "Mensaje de prueba",
            de="alex",
            enviar_telegram=False,
            antigravity_fn=antigravity_fn_mock,
            canales_cfg=registro_min,
            raiz=Path(tempfile.gettempdir()),
        )

        assert res["ok"] is True
        assert res["telegram_ok"] is False
        assert res["medios_entregados"]["telegram"]["ok"] is False
        assert "desactivado" in res["medios_entregados"]["telegram"]["detalle"]


class TestNombresCanales:
    """Pruebas de la evaluación de nombres por medio."""

    def test_nombre_de_canal_usa_registro(self):
        nombre = S.nombre_de_canal("principal", REGISTRO_EJEMPLO)
        assert nombre == "Principal"

    def test_nombre_de_canal_fallback_canonico(self):
        nombre = S.nombre_de_canal("principal", {})
        assert nombre == "Principal"

    def test_evaluar_nombres_marca_coincidencias(self):
        from typing import Dict, Optional
        nombres_por_medio: Dict[str, Dict[str, Optional[str]]] = {
            "registro": {"principal": "Principal", "general": "General", "audiovisual": "Audiovisual y diseño"},
            "hermes": {"principal": "Dirección MetaGenesis", "general": "Enlace general", "audiovisual": "Producción Audiovisual"},
        }
        filas = S.evaluar_nombres(REGISTRO_EJEMPLO, nombres_por_medio)
        # El registro coincide consigo mismo
        reg_filas = [f for f in filas if f["medio"] == "registro"]
        assert all(f["coincide"] for f in reg_filas)
        # Hermes tiene nombres distintos (eso es correcto, son títulos de sesión)
        hermes_filas = [f for f in filas if f["medio"] == "hermes"]
        assert all(not f["coincide"] for f in hermes_filas)


if __name__ == "__main__":
    pytest.main([__file__, "-v"])