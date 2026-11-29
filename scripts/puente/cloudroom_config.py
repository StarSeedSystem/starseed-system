#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Configuración y prueba de Cloudroom (CAP1119).
- Configura modelos de Pi (config/cloudroom-pi-modelos.json)
- Verifica claves disponibles (solo nombres, nunca valores)
- Prueba la configuración completa
Todo puro: sin room-cli, sin red, sin claves en claro."""
from __future__ import annotations
import json
import os
from pathlib import Path
from typing import Any, Mapping


# Modelos de Pi declarados (coinciden con scripts/cloudroom/setup-nube.sh)
MODELOS_PI = [
    "nvidia/z-ai/glm-5.3",
    "xkiro/qwen/qwen3-coder-plus:free",
    "xkiro/minimax/minimax-m3:free",
    "xkiro/qwen/qwen3.8-max:free",
    "gemini/gemini-3.6-flash",
    "mistral/devstral-medium-latest",
]

# Nombres de variables de entorno para las claves (solo nombres, nunca valores)
CLAVES_PI = {
    "nvidia": "NVIDIA_API_KEY",
    "xkiro": "XKIRO_API_KEY",
    "gemini": "GEMINI_API_KEY",
    "mistral": "MISTRAL_API_KEY",
}

# Topes de hilos vivos a la vez por proveedor gratuito (CRM1024K)
SIMULTANEOS_PI = {
    "nvidia": 2,
    "xkiro": 2,
    "gemini": 1,
    "mistral": 1,
}

# Ruta del archivo de configuración
CONFIG_PI = os.path.join(
    os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))),
    "config", "cloudroom-pi-modelos.json"
)


def configurar_pi(base: dict[str, Any] | None = None) -> dict[str, Any]:
    """Devuelve la configuración de modelos de Pi (modelos, claves, simultaneos).
    No muta `base`: devuelve un dict nuevo con los campos asegurados.
    Los campos principales (modelos, claves, simultaneos) se establecen a los valores correctos;
    los demás campos de `base` se conservan."""
    if base is None:
        base = {}
    salida = dict(base)
    salida["modelos"] = list(MODELOS_PI)
    salida["claves"] = dict(CLAVES_PI)
    salida["simultaneos"] = dict(SIMULTANEOS_PI)
    return salida


def verificar_pi(cfg: dict[str, Any]) -> dict[str, Any]:
    """Verifica que la config de Pi está completa.
    Devuelve {"configurado": bool, "faltan_modelos": [...], "faltan_claves": [...]}"""
    modelos = set(cfg.get("modelos") or [])
    claves = cfg.get("claves") or {}
    faltan_modelos = [m for m in MODELOS_PI if m not in modelos]
    faltan_claves = [CLAVES_PI[p] for p in CLAVES_PI if CLAVES_PI[p] not in claves.values()]
    return {
        "configurado": not faltan_modelos and not faltan_claves,
        "faltan_modelos": faltan_modelos,
        "faltan_claves": faltan_claves,
    }


def clave_disponible(nombre: str, env: Mapping[str, str] | None = None) -> bool:
    """PURA: ¿está la variable de entorno definida y no vacía?"""
    env = env or os.environ
    valor = env.get(nombre, "")
    return isinstance(valor, str) and valor.strip() != ""


def claves_faltantes_pi(cfg: dict[str, Any], env: Mapping[str, str] | None = None) -> list[str]:
    """PURA: lista de nombres de variables que faltan para los modelos de Pi."""
    claves_cfg = cfg.get("claves") or {}
    env = env or os.environ
    faltan = []
    valores_cfg = claves_cfg.values() if isinstance(claves_cfg, dict) else []
    for prov, var in CLAVES_PI.items():
        if var not in valores_cfg:
            continue
        if not clave_disponible(var, env):
            faltan.append(var)
    return faltan


def leer_archivo(ruta: str) -> dict[str, Any] | None:
    """Lee JSON de archivo; {} si no existe, None si JSON inválido."""
    try:
        with open(ruta, encoding="utf-8") as f:
            return json.load(f)
    except FileNotFoundError:
        return {}
    except (OSError, ValueError):
        return None


def escribir_atomico(ruta: str, datos: dict[str, Any]) -> None:
    """Escribe JSON atómicamente (crea directorios si faltan)."""
    Path(os.path.dirname(ruta)).mkdir(parents=True, exist_ok=True)
    tmp = ruta + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(datos, f, ensure_ascii=False, indent=1)
    os.replace(tmp, ruta)


def configurar(base: dict[str, Any] | None = None) -> dict[str, Any]:
    """Configuración completa: Pi + validación."""
    if base is None:
        base = {}
    salida = dict(base)
    salida["pi"] = configurar_pi(salida.get("pi"))
    return salida


def verificar(cfg: dict[str, Any], env: Mapping[str, str] | None = None) -> dict[str, Any]:
    """Verificación completa de la configuración."""
    pi = cfg.get("pi") or {}
    vpi = verificar_pi(pi)
    faltan_claves = claves_faltantes_pi(pi, env)
    return {
        "ok": vpi["configurado"] and not faltan_claves,
        "pi": vpi,
        "faltan_claves_nube": faltan_claves,
    }


if __name__ == "__main__":
    import sys
    if len(sys.argv) > 1 and sys.argv[1] == "configurar":
        cfg = configurar()
        escribir_atomico(CONFIG_PI, cfg["pi"])
        print(json.dumps(cfg, ensure_ascii=False, indent=1))
    elif len(sys.argv) > 1 and sys.argv[1] == "verificar":
        cfg = leer_archivo(CONFIG_PI) or {}
        env = dict(os.environ)
        res = verificar({"pi": cfg}, env)
        print(json.dumps(res, ensure_ascii=False, indent=1))
    else:
        print("Uso: python3 cloudroom_config.py [configurar|verificar]")