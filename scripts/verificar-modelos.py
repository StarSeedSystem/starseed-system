#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Verificador de disponibilidad de modelos de IA locales.

Módulo puro: detecta hardware disponible, lista modelos .gguf instalados
con sus tamaños, informa cuáles pueden cargarse según memoria disponible y
sale con código 0 si todo ok, 1 si hay advertencias.

No hace redes, no usa credenciales, es autónomo.
"""
from __future__ import annotations

import json
import math
import os
import sys
from typing import Any, Dict, List, Optional

# Aparatos con su capacidad de RAM en GB
APARATOS: list = [
    {"id": "mac", "nombre": "Esta Mac", "capacidad_gb": 8.0},
    {"id": "a1", "nombre": "A1 12 GB", "capacidad_gb": 12.0},
    {"id": "maggabox", "nombre": "Maggabox 3 GB", "capacidad_gb": 3.0},
]

MB = 1024 * 1024
GB = 1024 ** 3


def _detectar_ram_total_mb() -> int:
    """Detecta la RAM total del sistema en MB usando /proc/meminfo."""
    try:
        with open("/proc/meminfo", encoding="utf-8") as f:
            for linea in f:
                if linea.startswith("MemTotal:"):
                    return int(linea.split()[1])
    except (OSError, ValueError):
        pass
    return 8192  # fallback: 8 GB


def _detectar_cpu_count() -> int:
    """Detecta el número de CPUs disponibles."""
    try:
        with open("/proc/cpuinfo", encoding="utf-8") as f:
            return sum(1 for linea in f if linea.startswith("processor"))
    except (OSError, ValueError):
        pass
    return os.cpu_count() or 1


def _formato_bytes(bytes_: int) -> str:
    """Formatea bytes a un formato legible (KB, MB, GB)."""
    if bytes_ >= GB:
        return f"{bytes_ / GB:.2f} GB"
    if bytes_ >= MB:
        return f"{bytes_ / MB:.2f} MB"
    return f"{bytes_} bytes"


def _requisito_ram_minimo_mb(tamano_mb: float) -> int:
    """RAM mínima estimada en MB: ceil((tamano_mb × 1,5 + 1024) / 512) × 512."""
    return int(math.ceil((max(0.0, tamano_mb) * 1.5 + 1024) / 512) * 512)


def _es_apto(requisito_mb: int, capacidad_gb: float) -> bool:
    """Un modelo es apto si su RAM mínima cabe en la capacidad del aparato."""
    return requisito_mb <= capacidad_gb * 1024


def _leer_modelos_local(directorio: str) -> List[Dict[str, Any]]:
    """Lee un directorio local y devuelve los archivos .gguf con su tamaño real.

    PURA: solo directorios locales, sin red, sin credenciales.
    """
    if not str(directorio).strip():
        return []
    ruta = os.path.expanduser(str(directorio))
    if not os.path.isdir(ruta):
        return []
    modelos: List[Dict[str, Any]] = []
    try:
        with os.scandir(ruta) as entradas:
            for entrada in sorted(entradas, key=lambda e: e.name):
                if entrada.name.lower().endswith(".gguf") and entrada.is_file():
                    try:
                        modelos.append({
                            "nombre": entrada.name,
                            "bytes_en_disco": entrada.stat().st_size,
                        })
                    except OSError:
                        continue
    except OSError:
        pass
    return modelos


def _directorios_modelos_localos() -> List[str]:
    """Devuelve una lista de directorios estándar donde pueden estar los modelos .gguf."""
    directorios: List[str] = []

    # Directorios comunes
    comunes = [
        "~/.cache/ollama",
        "~/.ollama",
        "~/.local/share/ollama",
        "~/.lmstudio",
        "~/.cache/lmstudio",
        "~/Models",
        "~/models",
    ]

    for d in comunes:
        expandido = os.path.expanduser(d)
        if os.path.isdir(expandido):
            directorios.append(expandido)

    # Agregar directorios desde STARSEED_ROOT
    raiz = os.environ.get("STARSEED_ROOT") or os.path.expanduser("~/Documents/starseed-os-main")
    for sub in ("src/ai/astraura/models", "models", "modelos"):
        p = os.path.join(raiz, sub)
        if os.path.isdir(p):
            directorios.append(p)

    return directorios


def _catalizar_tamano_gb(bytes_en_disco: int) -> float:
    """Convierte bytes a GB con 3 decimales."""
    return round(max(0, bytes_en_disco) / GB, 3)


def evaluar_modelo(
    nombre: str,
    bytes_en_disco: int,
    aparatos: list | None = None,
) -> Dict[str, Any]:
    """Evalúa un modelo individual: tamaño, RAM mínima y compatibilidad por aparato.

    PURA. Sin red, sin credenciales.
    """
    if aparatos is None:
        aparatos = APARATOS

    peso = max(0, int(bytes_en_disco))
    tamano_gb = _catalizar_tamano_gb(peso)
    ram_min_mb = _requisito_ram_minimo_mb(math.ceil(peso / MB))
    ram_min_gb = round(ram_min_mb / 1024, 2)

    resultados: List[Dict[str, Any]] = []
    for aparato in aparatos:
        apto = _es_apto(ram_min_mb, aparato["capacidad_gb"])
        resultados.append(
            {
                "aparato": aparato["id"],
                "nombre": aparato["nombre"],
                "capacidad_gb": aparato["capacidad_gb"],
                "apto": apto,
            }
        )

    return {
        "nombre": nombre,
        "tamano_gb": tamano_gb,
        "ram_min_gb": ram_min_gb,
        "compatibilidad": resultados,
    }


def listar_modelos() -> list:
    """Detecta y evalúa todos los modelos .gguf disponibles localmente.

    PURA. Escanea directorios estándar, sin red, sin credenciales.
    """
    modelos: List[Dict[str, Any]] = []
    directorios = _directorios_modelos_localos()

    for directorio in directorios:
        modelos_local = _leer_modelos_local(directorio)
        for m in modelos_local:
            eval_resultado = evaluar_modelo(m["nombre"], m["bytes_en_disco"])
            eval_resultado["ubicacion"] = directorio
            modelos.append(eval_resultado)

    return modelos


def _contar_advertencias(resultados: list) -> int:
    """Cuenta el número de advertencias (modelos que no caben en ningún aparato)."""
    count = 0
    for m in resultados:
        for c in m.get("compatibilidad", []):
            if not c.get("apto", False):
                count += 1
    return count


def generar_reporte(resultados: list) -> Dict[str, Any]:
    """Genera un reporte resumido de los modelos evaluados."""
    if not resultados:
        return {
            "total": 0,
            "apta": 0,
            "advertencias": 0,
            "por_aparato": {a["id"]: 0 for a in APARATOS},
        }

    total = len(resultados)
    total_apta = sum(
        1 for m in resultados
        if any(c.get("apto", False) for c in m.get("compatibilidad", []))
    )
    total_advertencias = _contar_advertencias(resultados)

    por_aparato: Dict[str, int] = {a["id"]: 0 for a in APARATOS}
    for m in resultados:
        for c in m.get("compatibilidad", []):
            if c.get("apto", False):
                por_aparato[c["aparato"]] += 1

    return {
        "total": total,
        "apta": total_apta,
        "advertencias": total_advertencias,
        "por_aparato": por_aparato,
    }


def main(argv: Optional[list] = None) -> int:
    """CLI: lista modelos locales y reporta disponibilidad.

    Sale con código 0 si todo ok, 1 si hay advertencias (modelos que no caben).
    """
    if argv is None:
        argv = sys.argv[1:]

    resultados = listar_modelos()
    reporte = generar_reporte(resultados)

    # Imprimir reporte JSON en stdout
    print(json.dumps(reporte, ensure_ascii=False, indent=2))

    # Determinar código de salida
    if reporte["advertencias"] > 0:
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())