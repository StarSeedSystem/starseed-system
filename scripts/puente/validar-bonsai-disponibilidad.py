#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Disponibilidad de modelos Bonsai según la RAM libre (TST1201 · capacidad-1002).

Script PURO: lee la memoria del sistema y decide qué tamaños Bonsai (2B, 4B, 27B) pueden
ejecutarse. No importa credenciales, red ni git. Salida JSON simple. Base: los pesos
ternarios Q2_0 ocupan ~2 bits/parámetro (un 9B pesa ~2,56 GB y arranca con ~3,5 GB libres,
ver scripts/puente/a1_bonsai.py); cada tamaño declara mínimo y holgura en GB de RAM libre.
"""
from __future__ import annotations
import argparse
import json
import os
import platform
import re
import subprocess
import sys
from typing import Any, Optional
# (tamaño, parámetros en miles de millones, RAM mínima GB, RAM holgada GB)
MODELOS: tuple[tuple[str, float, float, float], ...] = (
    ("2B", 2.0, 1.0, 2.0),
    ("4B", 4.0, 2.0, 4.0),
    ("27B", 27.0, 10.0, 14.0),
)

def _gb(kb: float) -> float:
    """Convierte kB a GB redondeando a una décima."""
    return round(float(kb) / 1024 / 1024, 1)

def parsear_meminfo(texto: str) -> dict[str, float]:
    """PURA. De /proc/meminfo saca total y disponible en GB (0.0 si falta)."""
    valores: dict[str, float] = {}
    for clave in ("MemTotal", "MemAvailable"):
        m = re.search(r"^%s:\s+(\d+)\s*kB" % clave, texto or "", re.M)
        valores[clave] = _gb(int(m.group(1))) if m else 0.0
    return {"total_gb": valores["MemTotal"], "disponible_gb": valores["MemAvailable"]}

def parsear_vm_stat(texto: str, pagina: int) -> float:
    """PURA. RAM disponible en macOS: libre + inactiva + especulativa, en GB."""
    def paginas(nombre: str) -> int:
        m = re.search(r"^%s:\s+(\d+)\." % re.escape(nombre), texto or "", re.M)
        return int(m.group(1)) if m else 0

    total = paginas("Pages free") + paginas("Pages inactive") + paginas("Pages speculative")
    return round(total * pagina / 1024 ** 3, 1)

def _salida(orden: list[str]) -> str:
    """Ejecuta una orden del sistema y devuelve su stdout (vacío si falla)."""
    try:
        return subprocess.run(orden, capture_output=True, text=True, timeout=5).stdout
    except (OSError, subprocess.SubprocessError):
        return ""

def leer_ram_gb() -> tuple[Optional[float], Optional[float]]:
    """Lee (total, disponible) en GB según la plataforma. (None, None) si no se puede."""
    so = platform.system()
    if so == "Linux":
        try:
            with open("/proc/meminfo", encoding="utf-8") as f:
                datos = parsear_meminfo(f.read())
        except OSError:
            return None, None
        return (datos["total_gb"] or None), (datos["disponible_gb"] or None)
    if so == "Darwin":
        crudo = _salida(["sysctl", "-n", "hw.memsize"]).strip()
        pagina = _salida(["sysctl", "-n", "hw.pagesize"]).strip()
        total_gb = round(int(crudo) / 1024 ** 3, 1) if crudo.isdigit() else None
        disponible = parsear_vm_stat(_salida(["vm_stat"]), int(pagina) if pagina.isdigit() else 4096)
        return total_gb, (disponible or None)
    try:
        return round(os.sysconf("SC_PHYS_PAGES") * os.sysconf("SC_PAGE_SIZE") / 1024 ** 3, 1), None
    except (ValueError, OSError, AttributeError):
        return None, None

def evaluar_modelos(disponible_gb: Optional[float]) -> list[dict[str, Any]]:
    """PURA. Para cada tamaño Bonsai dice si cabe, si cabe holgado y cuánto le falta."""
    salida = []
    for tamano, parametros, minimo, holgado in MODELOS:
        if disponible_gb is None:
            cabe = cabe_holgado = faltan = None
        else:
            cabe = disponible_gb >= minimo
            cabe_holgado = disponible_gb >= holgado
            faltan = round(max(0.0, minimo - disponible_gb), 1)
        salida.append({
            "tamano": tamano, "parametros_b": parametros,
            "ram_minima_gb": minimo, "ram_holgada_gb": holgado,
            "puede_ejecutar": cabe, "holgado": cabe_holgado, "faltan_gb": faltan,
        })
    return salida

def recomendado(modelos: list[dict[str, Any]]) -> Optional[str]:
    """PURA. El mayor que cabe holgado; si ninguno, el mayor que cabe; si no, None."""
    for clave in ("holgado", "puede_ejecutar"):
        aptos = [m for m in modelos if m.get(clave)]
        if aptos:
            return max(aptos, key=lambda m: m["parametros_b"])["tamano"]
    return None

def evaluar(disponible_gb: Optional[float], total_gb: Optional[float], plataforma: str) -> dict[str, Any]:
    """PURA. Construye el informe JSON: sistema, modelos, disponibles y recomendado."""
    modelos = evaluar_modelos(disponible_gb)
    sistema = {"plataforma": plataforma, "ram_total_gb": total_gb, "ram_disponible_gb": disponible_gb}
    disponibles = [m["tamano"] for m in modelos if m["puede_ejecutar"]]
    return {"ok": disponible_gb is not None, "sistema": sistema, "modelos": modelos,
            "disponibles": disponibles, "recomendado": recomendado(modelos),
            "motivo": None if disponible_gb is not None else "no se pudo leer la RAM disponible"}

def main(argv: Optional[list[str]] = None) -> int:
    """Lee la RAM, evalúa los modelos e imprime el informe JSON."""
    parser = argparse.ArgumentParser(description="Disponibilidad de modelos Bonsai (2B, 4B, 27B).")
    parser.add_argument("--bonito", action="store_true", help="JSON con sangría legible")
    args = parser.parse_args(argv)
    total_gb, disponible_gb = leer_ram_gb()
    informe = evaluar(disponible_gb, total_gb, platform.system())
    print(json.dumps(informe, ensure_ascii=False, indent=2 if args.bonito else None))
    return 0 if informe["ok"] else 1

if __name__ == "__main__":
    sys.exit(main())
