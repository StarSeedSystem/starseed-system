#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Diagnóstico de memoria y recursos del aparato actual (capacidad-1002).

Módulo PURO: lee información del sistema sin credenciales, salida JSON con
RAM total, RAM libre, swap, uso de CPU, clasificación del aparato
(Mac/A1/Maggabox/celular) y recomendación de modelo Bonsai que cabe.
Solo stdlib, sin red.
"""
from __future__ import annotations

import json
import os
import platform
import re
import subprocess
import sys
import time
from typing import Any, Dict, List, Optional, Tuple

# ─── Constantes ──────────────────────────────────────────────────────────────

MB = 1024 * 1024
GB = 1024 ** 3

# Modelos Bonsai conocidos con su tamaño aproximado en GB
MODELOS_BONSAI: List[Dict[str, Any]] = [
    {"id": "bonsai-1bit-1b7", "nombre": "Bonsai 1-bit 1.7B", "tamano_gb": 0.25, "ram_min_gb": 1.0},
    {"id": "ternary-bonsai-4b", "nombre": "Ternary Bonsai 4B", "tamano_gb": 0.86, "ram_min_gb": 1.5},
    {"id": "ternary-bonsai-8b", "nombre": "Ternary Bonsai 8B", "tamano_gb": 1.75, "ram_min_gb": 3.0},
    {"id": "ternary-bonsai-2-9b", "nombre": "Ternary Bonsai 2 9B", "tamano_gb": 2.56, "ram_min_gb": 4.0},
    {"id": "ternary-bonsai-2-27b", "nombre": "Ternary Bonsai 2 27B", "tamano_gb": 5.93, "ram_min_gb": 8.0},
]

# Perfiles de aparato conocidos
PERFILES_APARATO: Dict[str, Dict[str, Any]] = {
    "mac": {"nombre": "Mac", "ram_tipica_gb": 8.0, "es_servidor": False},
    "a1": {"nombre": "A1", "ram_tipica_gb": 12.0, "es_servidor": True},
    "maggabox": {"nombre": "Maggabox", "ram_tipica_gb": 3.0, "es_servidor": False},
    "celular": {"nombre": "Celular", "ram_tipica_gb": 4.0, "es_servidor": False},
}


# ─── Utilidades de formato ──────────────────────────────────────────────────

def _formato_bytes(bytes_: int) -> str:
    """Formatea bytes a GB con 2 decimales."""
    return f"{bytes_ / GB:.2f} GB"


def _formato_mb(bytes_: int) -> str:
    """Formatea bytes a MB con 1 decimal."""
    return f"{bytes_ / MB:.1f} MB"


# ─── Detección de hardware (Linux / macOS) ──────────────────────────────────

def _leer_meminfo_linux() -> Dict[str, int]:
    """Lee /proc/meminfo en Linux. Devuelve dict con claves en bytes."""
    datos: Dict[str, int] = {"total": 0, "free": 0, "available": 0, "swap_total": 0, "swap_free": 0}
    try:
        with open("/proc/meminfo", encoding="utf-8") as f:
            for linea in f:
                if linea.startswith("MemTotal:"):
                    datos["total"] = int(linea.split()[1]) * 1024
                elif linea.startswith("MemFree:"):
                    datos["free"] = int(linea.split()[1]) * 1024
                elif linea.startswith("MemAvailable:"):
                    datos["available"] = int(linea.split()[1]) * 1024
                elif linea.startswith("SwapTotal:"):
                    datos["swap_total"] = int(linea.split()[1]) * 1024
                elif linea.startswith("SwapFree:"):
                    datos["swap_free"] = int(linea.split()[1]) * 1024
    except (OSError, ValueError):
        pass
    return datos


def _leer_meminfo_macos() -> Dict[str, int]:
    """Lee información de memoria en macOS usando vm_stat y sysctl."""
    datos: Dict[str, int] = {"total": 0, "free": 0, "available": 0, "swap_total": 0, "swap_free": 0}
    try:
        # RAM total via sysctl
        result = subprocess.run(["sysctl", "-n", "hw.memsize"], capture_output=True, text=True, timeout=2)
        if result.returncode == 0:
            datos["total"] = int(result.stdout.strip())
        # vm_stat para páginas libres/activas/inactivas
        result = subprocess.run(["vm_stat"], capture_output=True, text=True, timeout=2)
        if result.returncode == 0:
            page_size = 4096  # default en macOS
            for linea in result.stdout.splitlines():
                if "page size of" in linea:
                    m = re.search(r"page size of (\d+)", linea)
                    if m:
                        page_size = int(m.group(1))
                elif "Pages free:" in linea:
                    m = re.search(r"(\d+)", linea)
                    if m:
                        datos["free"] = int(m.group(1)) * page_size
                elif "Pages inactive:" in linea:
                    m = re.search(r"(\d+)", linea)
                    if m:
                        datos["available"] = datos.get("available", 0) + int(m.group(1)) * page_size
                elif "Pages speculative:" in linea:
                    m = re.search(r"(\d+)", linea)
                    if m:
                        datos["available"] = datos.get("available", 0) + int(m.group(1)) * page_size
        # Swap via sysctl
        result = subprocess.run(["sysctl", "-n", "vm.swapusage"], capture_output=True, text=True, timeout=2)
        if result.returncode == 0:
            # formato: "total = 1024.00M  used = 128.00M  free = 896.00M  (encrypted)"
            m = re.search(r"total = ([\d.]+)([GM])", result.stdout)
            if m:
                val, unit = float(m.group(1)), m.group(2)
                datos["swap_total"] = int(val * (GB if unit == "G" else MB))
            m = re.search(r"free = ([\d.]+)([GM])", result.stdout)
            if m:
                val, unit = float(m.group(1)), m.group(2)
                datos["swap_free"] = int(val * (GB if unit == "G" else MB))
    except (OSError, ValueError, subprocess.TimeoutExpired):
        pass
    return datos


def _leer_cpu_usage_linux() -> float:
    """Lee uso de CPU en Linux desde /proc/stat. Devuelve porcentaje 0-100."""
    try:
        with open("/proc/stat", encoding="utf-8") as f:
            primera = f.readline()
        if not primera.startswith("cpu "):
            return 0.0
        valores1 = list(map(int, primera.split()[1:8]))
        total1 = sum(valores1)
        idle1 = valores1[3] + valores1[4]  # idle + iowait
        time.sleep(0.1)
        with open("/proc/stat", encoding="utf-8") as f:
            segunda = f.readline()
        valores2 = list(map(int, segunda.split()[1:8]))
        total2 = sum(valores2)
        idle2 = valores2[3] + valores2[4]
        delta_total = total2 - total1
        delta_idle = idle2 - idle1
        if delta_total > 0:
            return round(100.0 * (1.0 - delta_idle / delta_total), 1)
    except (OSError, ValueError, IndexError):
        pass
    return 0.0


def _leer_cpu_usage_macos() -> float:
    """Lee uso de CPU en macOS via ps/top. Devuelve porcentaje 0-100."""
    try:
        result = subprocess.run(
            ["ps", "-A", "-o", "%cpu"],
            capture_output=True, text=True, timeout=2
        )
        if result.returncode == 0:
            total = sum(float(line.strip()) for line in result.stdout.splitlines()[1:] if line.strip())
            return round(min(total, 100.0), 1)
    except (OSError, ValueError, subprocess.TimeoutExpired):
        pass
    return 0.0


def _detectar_ram_total_gb() -> float:
    """Detecta RAM total en GB (fallback multiplataforma)."""
    sistema = platform.system().lower()
    if sistema == "linux":
        datos = _leer_meminfo_linux()
        return round(datos["total"] / GB, 2)
    elif sistema == "darwin":
        datos = _leer_meminfo_macos()
        return round(datos["total"] / GB, 2)
    # Fallback genérico
    try:
        import psutil  # type: ignore
        return round(psutil.virtual_memory().total / GB, 2)
    except Exception:
        return 8.0


def _obtener_memoria() -> Dict[str, Any]:
    """Obtiene información completa de memoria en bytes y GB."""
    sistema = platform.system().lower()
    if sistema == "linux":
        datos = _leer_meminfo_linux()
    elif sistema == "darwin":
        datos = _leer_meminfo_macos()
    else:
        # Fallback
        try:
            import psutil  # type: ignore
            vm = psutil.virtual_memory()
            sm = psutil.swap_memory()
            datos = {
                "total": vm.total,
                "free": vm.free,
                "available": vm.available,
                "swap_total": sm.total,
                "swap_free": sm.free,
            }
        except Exception:
            datos = {"total": 8 * GB, "free": 2 * GB, "available": 3 * GB, "swap_total": 0, "swap_free": 0}

    ram_libre_gb = round(datos["available"] / GB, 2) if datos["available"] else round(datos["free"] / GB, 2)
    ram_total_gb = round(datos["total"] / GB, 2)
    swap_total_gb = round(datos["swap_total"] / GB, 2)
    swap_libre_gb = round(datos["swap_free"] / GB, 2)

    return {
        "ram_total_bytes": datos["total"],
        "ram_total_gb": ram_total_gb,
        "ram_libre_bytes": datos["available"] or datos["free"],
        "ram_libre_gb": ram_libre_gb,
        "swap_total_bytes": datos["swap_total"],
        "swap_total_gb": swap_total_gb,
        "swap_libre_bytes": datos["swap_free"],
        "swap_libre_gb": swap_libre_gb,
    }


def _obtener_cpu() -> Dict[str, Any]:
    """Obtiene información de CPU: núcleos y uso actual."""
    sistema = platform.system().lower()
    nucleos = os.cpu_count() or 1

    if sistema == "linux":
        uso = _leer_cpu_usage_linux()
    elif sistema == "darwin":
        uso = _leer_cpu_usage_macos()
    else:
        try:
            import psutil  # type: ignore
            uso = psutil.cpu_percent(interval=0.1)
        except Exception:
            uso = 0.0

    return {
        "nucleos": nucleos,
        "uso_porcentaje": round(uso, 1),
    }


# ─── Clasificación del aparato ──────────────────────────────────────────────

def _clasificar_aparato(ram_total_gb: float, nucleos: int, hostname: str = "") -> str:
    """Clasifica el aparato actual: mac, a1, maggabox, celular."""
    host_lower = hostname.lower()

    # Pistas por hostname
    if any(p in host_lower for p in ("a1", "servidor", "server")):
        return "a1"
    if any(p in host_lower for p in ("maggabox", "magga-box")):
        return "maggabox"
    if any(p in host_lower for p in ("iphone", "android", "pixel", "galaxy", "mobile", "celular")):
        return "celular"

    # Heurística por RAM y núcleos
    if ram_total_gb >= 16 and nucleos >= 8:
        return "a1"
    elif ram_total_gb >= 8 and nucleos >= 4:
        return "mac"
    elif ram_total_gb <= 4:
        return "celular"
    else:
        return "maggabox"


def _recomendar_bonsai(ram_libre_gb: float, aparato: str) -> Dict[str, Any]:
    """Recomienda el mayor modelo Bonsai que cabe en la RAM libre."""
    # Margen de seguridad: dejar 1 GB para el SO
    ram_utilizable = max(0.0, ram_libre_gb - 1.0)

    aptos = [m for m in MODELOS_BONSAI if m["ram_min_gb"] <= ram_utilizable]
    if not aptos:
        # Ninguno cabe: devolver el más pequeño con advertencia
        mas_pequeno = min(MODELOS_BONSAI, key=lambda m: m["tamano_gb"])
        return {
            "modelo_id": mas_pequeno["id"],
            "modelo_nombre": mas_pequeno["nombre"],
            "tamano_gb": mas_pequeno["tamano_gb"],
            "ram_min_gb": mas_pequeno["ram_min_gb"],
            "cabe": False,
            "nota": f"RAM libre ({ram_libre_gb:.1f} GB) insuficiente incluso para el modelo más pequeño. Se necesita al menos {mas_pequeno['ram_min_gb']:.1f} GB libres."
        }

    recomendado = max(aptos, key=lambda m: m["tamano_gb"])
    return {
        "modelo_id": recomendado["id"],
        "modelo_nombre": recomendado["nombre"],
        "tamano_gb": recomendado["tamano_gb"],
        "ram_min_gb": recomendado["ram_min_gb"],
        "cabe": True,
        "nota": f"Cabe en RAM libre ({ram_libre_gb:.1f} GB) con margen de {ram_libre_gb - recomendado['ram_min_gb']:.1f} GB."
    }


# ─── API principal ──────────────────────────────────────────────────────────

def diagnosticar() -> Dict[str, Any]:
    """Ejecuta el diagnóstico completo y devuelve un dict listo para JSON."""
    hostname = platform.node()
    memoria = _obtener_memoria()
    cpu = _obtener_cpu()
    aparato_id = _clasificar_aparato(memoria["ram_total_gb"], cpu["nucleos"], hostname)
    perfil = PERFILES_APARATO.get(aparato_id, PERFILES_APARATO["mac"])
    recomendacion = _recomendar_bonsai(memoria["ram_libre_gb"], aparato_id)

    return {
        "timestamp": time.time(),
        "hostname": hostname,
        "sistema": platform.system(),
        "arquitectura": platform.machine(),
        "aparato": {
            "id": aparato_id,
            "nombre": perfil["nombre"],
            "es_servidor": perfil["es_servidor"],
            "ram_tipica_gb": perfil["ram_tipica_gb"],
        },
        "memoria": {
            "ram_total_gb": memoria["ram_total_gb"],
            "ram_libre_gb": memoria["ram_libre_gb"],
            "swap_total_gb": memoria["swap_total_gb"],
            "swap_libre_gb": memoria["swap_libre_gb"],
        },
        "cpu": {
            "nucleos": cpu["nucleos"],
            "uso_porcentaje": cpu["uso_porcentaje"],
        },
        "recomendacion_bonsai": recomendacion,
    }


def main(argv: Optional[List[str]] = None) -> int:
    """CLI: imprime diagnóstico en JSON."""
    if argv is None:
        argv = sys.argv[1:]

    resultado = diagnosticar()
    print(json.dumps(resultado, ensure_ascii=False, indent=2))
    return 0


if __name__ == "__main__":
    sys.exit(main())