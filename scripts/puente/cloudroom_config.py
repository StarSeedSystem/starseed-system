# -*- coding: utf-8 -*-
"""Cloudroom_config: carga y guarda configuración del servicio Cloudroom."""
from __future__ import annotations

import json
import os
from typing import Any

DIRECTORIO = os.path.dirname(os.path.abspath(__file__))
RUTA_DEFAULT = os.path.join(DIRECTORIO, "config", "cloudroom_config.json")
GUARDADO: str = os.environ.get("STARSEED_CLOUDROOM_CONFIG", RUTA_DEFAULT)


def cargar_config() -> dict[str, Any]:
    if os.path.exists(GUARDADO):
        with open(GUARDADO, "r", encoding="utf-8") as f:
            return json.load(f)
    return {"activo": False, "tope_dia": 3}


def guardar_config(cfg: dict[str, Any]) -> None:
    os.makedirs(os.path.dirname(GUARDADO), exist_ok=True)
    with open(GUARDADO, "w", encoding="utf-8") as f:
        json.dump(cfg, f, indent=2, ensure_ascii=False)