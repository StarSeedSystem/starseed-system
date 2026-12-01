"""Configuración y activación de Cloudroom (CAP1119)."""
from __future__ import annotations

import json
import os
from typing import Any

CONFIG_PATH = os.path.expanduser("~/.starseed/cloudroom-config.json")


def verificar_configuracion(cfg: dict[str, Any] | None) -> dict[str, Any]:
    if not cfg or not cfg.get("activo"):
        return {"ok": False, "motivo": "Cloudroom no está activo en la configuración"}
    modelo = cfg.get("modelo")
    if not modelo:
        return {"ok": False, "motivo": "Falta definir el modelo en la configuración de Cloudroom"}
    return {"ok": True, "modelo": modelo}


def cargar_config() -> dict[str, Any]:
    if not os.path.exists(CONFIG_PATH):
        return {"activo": False, "modelo": "gpt-5.6-luna"}
    try:
        with open(CONFIG_PATH, "r", encoding="utf-8") as f:
            return json.load(f)
    except Exception:
        return {"activo": False, "modelo": "gpt-5.6-luna"}


def guardar_config(cfg: dict[str, Any]) -> None:
    os.makedirs(os.path.dirname(CONFIG_PATH), exist_ok=True)
    with open(CONFIG_PATH, "w", encoding="utf-8") as f:
        json.dump(cfg, f, ensure_ascii=False, indent=2)


def activar(modelo: str = "gpt-5.6-luna") -> dict[str, Any]:
    cfg = {"activo": True, "modelo": modelo}
    guardar_config(cfg)
    return verificar_configuracion(cfg)

