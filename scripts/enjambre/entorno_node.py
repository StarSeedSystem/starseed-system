# -*- coding: utf-8 -*-
"""Entorno de node del enjambre (ENT1129A · 2026-11-29).

EL CASO REAL. A las 13:33 algo ejecutó `npm install` con `NODE_ENV=production`: npm entonces usa
`omit=dev` y PODA typescript, vitest y eslint de `node_modules`. Los worktrees comparten ese
`node_modules` por enlace simbólico, así que las puertas (`npx vitest`, `npx tsc`) dejaron de existir
para todos los agentes y podían dar falsos verdes o rojos.

Dos cosas, ambas puras salvo `reparar`:
  · `sanear_env`: un NODE_ENV=production heredado se cambia por development en los procesos hijo.
  · `faltan_herramientas`: decide si hay que reparar (faltan `.bin/vitest` o `.bin/tsc`).
"""
import os
import subprocess

HERRAMIENTAS = ("vitest", "tsc")
ORDEN_REPARAR = [
    "npm", "install", "--offline", "--ignore-scripts", "--include=dev", "--include=optional",
]


def sanear_env(env):
    """Copia de `env` sin NODE_ENV=production (lo pasa a development). No toca otros valores."""
    e = dict(env)
    if (e.get("NODE_ENV") or "").strip().lower() == "production":
        e["NODE_ENV"] = "development"
    # npm lee `npm_config_omit=dev` / `NPM_CONFIG_PRODUCTION=true` igual que NODE_ENV=production.
    for clave in ("npm_config_omit", "NPM_CONFIG_OMIT"):
        if (e.get(clave) or "").strip().lower() == "dev":
            e.pop(clave)
    for clave in ("npm_config_production", "NPM_CONFIG_PRODUCTION"):
        if (e.get(clave) or "").strip().lower() == "true":
            e.pop(clave)
    return e


def faltan_herramientas(raiz, existe=os.path.exists):
    """Lista de herramientas de `node_modules/.bin` que no existen (vacía = todo bien)."""
    return [h for h in HERRAMIENTAS if not existe(os.path.join(raiz, "node_modules", ".bin", h))]


def _ejecutar_npm(cmd, cwd, timeout=600):
    p = subprocess.run(
        cmd, cwd=cwd, capture_output=True, text=True, errors="replace", timeout=timeout,
        env=sanear_env(os.environ),
    )
    return p.returncode, (p.stdout or "") + (p.stderr or "")


def reparar(raiz, ejecutar=_ejecutar_npm, existe=os.path.exists):
    """Repara node_modules si faltan herramientas. Devuelve None si no hacía falta, o un dict
    `{"faltaban": [...], "ok": bool, "salida": str}`. Sin red (`--offline`)."""
    faltan = faltan_herramientas(raiz, existe)
    if not faltan:
        return None
    try:
        rc, salida = ejecutar(ORDEN_REPARAR, raiz)
    except Exception as exc:  # sin npm, tiempo agotado…: se avisa, no se tumba la tanda
        return {"faltaban": faltan, "ok": False, "salida": "%s: %s" % (type(exc).__name__, exc)}
    ok = rc == 0 and not faltan_herramientas(raiz, existe)
    return {"faltaban": faltan, "ok": ok, "salida": (salida or "")[-400:]}
