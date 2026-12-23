#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Comprobación de disco del A1 para la autocuración (POT1223L).

Se ejecuta en cada pasada de a1_autocuracion.py, como mucho cada 30 minutos
y solo si el A1 responde por SSH. Un fallo se anota y no rompe la reparación
normal. Cuando el disco vuelve a permitir trabajar, se quita la espera para
mandarle trabajo (igual que tras un reinicio).
"""
from __future__ import annotations

import json
import os
import subprocess
import sys
import time

DIRECTORIO = os.path.dirname(os.path.abspath(__file__))
if DIRECTORIO not in sys.path:
    sys.path.insert(0, DIRECTORIO)

# Umbrales (coherentes con salud_medios.py)
DISCO_MIN_GB = 6.0          # Por debajo: bloquear envío de trabajo nuevo
DISCO_CRITICO_GB = 2.0      # Por debajo: esperar, no intentar limpiar en bucle
COMPROBAR_CADA_S = 30 * 60  # 30 minutos

HOME = os.path.expanduser("~")
ESTADO_DISCO = os.path.join(HOME, ".starseed", "a1-disco.json")


# ── Lógica pura ────────────────────────────────────────────────────────────────

def decidir_disco(sonda_disco: dict | None, estado: dict | float, ahora: float | None = None) -> tuple[str, str]:
    """PURA. Decide qué hacer según el estado del disco.

    `sonda_disco`: {"disco_libre_gb": float} o None si no hubo respuesta SSH.
    `estado`: dict guardado o timestamp float (compatibilidad).
    Devuelve (accion, motivo). Acciones: nada · bloquear · esperar · desbloquear.
    """
    ahora = time.time() if ahora is None else ahora
    
    # Normalizar estado a dict
    if isinstance(estado, (int, float)):
        estado = {"ultima_comprobacion_disco": estado}
    estado = estado or {}

    # Sin respuesta SSH -> no se consulta el disco
    if sonda_disco is None:
        return "nada", "sin SSH: no se consulta el disco"

    # Intervalo mínimo entre comprobaciones
    ultima = float(estado.get("ultima_comprobacion_disco") or 0)
    if ahora - ultima < COMPROBAR_CADA_S:
        return "nada", f"comprobado hace {(ahora - ultima) // 60:.0f} min"

    disco_gb = float(sonda_disco.get("disco_libre_gb") or 0)
    bloqueo_hasta = float(estado.get("disco_bloqueo_hasta") or 0)

    # Disco suficiente (>= 6 GB)
    if disco_gb >= DISCO_MIN_GB:
        if bloqueo_hasta and ahora < bloqueo_hasta:
            # Estaba bloqueado y ahora hay espacio -> desbloquear y mandar trabajo ya
            return "desbloquear", f"disco recuperado ({disco_gb:.1f} GB): se quita bloqueo y se manda trabajo"
        return "nada", f"disco suficiente ({disco_gb:.1f} GB)"

    # Disco crítico (< 2 GB): solo esperar, no intentar limpiar en bucle
    if disco_gb < DISCO_CRITICO_GB:
        return "esperar", f"disco crítico ({disco_gb:.1f} GB): se espera sin actuar"

    # Disco bajo (2-6 GB): bloquear envío de trabajo nuevo
    if not bloqueo_hasta or ahora >= bloqueo_hasta:
        # Nuevo bloqueo: dura hasta que el disco se recupere (se comprueba cada pasada)
        return "bloquear", f"disco bajo ({disco_gb:.1f} GB): se bloquea envío de trabajo nuevo"
    
    return "esperar", f"disco bajo ({disco_gb:.1f} GB): bloqueo activo"


def sondear_disco() -> dict | None:
    """Ejecuta `df -BG /home/starseed` por SSH y devuelve {"disco_libre_gb": float} o None si falla."""
    import oracle_nodo as O

    if not O._ip():
        return None
    
    # Comando para obtener espacio libre en /home/starseed en GB
    cmd = "df -BG /home/starseed 2>/dev/null | tail -1 | awk '{print $4}' | sed 's/G//'"
    rc, salida = O.ssh(cmd, timeout=30)
    
    if rc != 0:
        return None
    
    try:
        libre_gb = float(salida.strip())
        return {"disco_libre_gb": libre_gb}
    except (ValueError, AttributeError):
        return None


def _leer_estado() -> dict:
    try:
        with open(ESTADO_DISCO, encoding="utf-8") as f:
            return json.load(f)
    except (OSError, json.JSONDecodeError):
        return {}


def _guardar_estado(datos: dict) -> None:
    os.makedirs(os.path.dirname(ESTADO_DISCO), exist_ok=True)
    tmp = ESTADO_DISCO + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(datos, f, ensure_ascii=False, indent=1)
    os.replace(tmp, ESTADO_DISCO)


def pasada_disco(estado_autocuracion: dict, sonda_ssh: dict, ahora: float | None = None) -> dict:
    """Ejecuta la comprobación de disco y actualiza el estado.

    `estado_autocuracion`: el estado principal de a1_autocuracion (para leer/escribir disco_bloqueo_hasta).
    `sonda_ssh`: resultado de `sondear()` ({"ssh": bool, ...}).
    Devuelve dict con el resultado para integrar en la respuesta de la pasada.
    """
    ahora = time.time() if ahora is None else ahora
    estado = _leer_estado()

    # Solo comprobar si SSH responde
    if not sonda_ssh.get("ssh"):
        return {"hecho": "nada", "motivo": "sin SSH: no se consulta el disco", "disco_libre_gb": None}

    sonda_disco = sondear_disco()
    accion, motivo = decidir_disco(sonda_disco, estado, ahora)

    # Actualizar estado
    estado["ultima_comprobacion_disco"] = ahora
    if sonda_disco:
        estado["ultimo_disco_gb"] = sonda_disco.get("disco_libre_gb")
    
    if accion == "bloquear":
        # Bloqueo indefinido hasta que el disco se recupere
        estado["disco_bloqueo_hasta"] = float("inf")
    elif accion == "desbloquear":
        estado["disco_bloqueo_hasta"] = 0
    
    _guardar_estado(estado)

    # También actualizar el estado principal de autocuración para que oracle_nodo lo vea
    if accion in ("bloquear", "desbloquear"):
        estado_autocuracion["disco_bloqueo_hasta"] = estado["disco_bloqueo_hasta"]

    resultado = {
        "hecho": accion,
        "motivo": motivo,
        "disco_libre_gb": sonda_disco.get("disco_libre_gb") if sonda_disco else None,
        "disco_bloqueo_hasta": estado.get("disco_bloqueo_hasta"),
    }
    return resultado


if __name__ == "__main__":
    # Prueba manual
    import a1_autocuracion as A
    estado = _leer_estado()
    sonda = A.sondear()
    res = pasada_disco({}, sonda)
    print(json.dumps(res, ensure_ascii=False, indent=1))
