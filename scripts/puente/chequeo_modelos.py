#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Chequeo de modelos Ternary Bonsai locales disponibles.

Inspecciona modelos Ternary Bonsai disponibles en el almacenamiento local,
reporte su tamaño en GB y estado de carga, sin conexiones de red, sin
credenciales y sin modificar archivos del repo. Solo lee rutas de configuración
y archivos de modelo existentes.

Uso: python3 scripts/puente/chequeo_modelos.py
"""
from __future__ import annotations

import json
import os
import re
import sys
from pathlib import Path
from typing import Any, Dict, List, Tuple

RAIZ = Path(__file__).resolve().parent.parent.parent
CONFIG = RAIZ / "config"
HOME = Path.home()

EXT_GGUF = ".gguf"
PALABRAS_BONSAI = ("bonsai", "ternary")


def _es_bonsai(nombre: str) -> bool:
    """PURA. Dice si el nombre menciona Bonsai o Ternary."""
    n = str(nombre or "").lower()
    return any(p in n for p in PALABRAS_BONSAI)


def _es_modelo_gguf(nombre: str) -> bool:
    """PURA. Dice si el nombre termina en .gguf."""
    return str(nombre or "").lower().endswith(EXT_GGUF)


def _leer_config_modelos() -> Dict[str, Any]:
    """Lee el manifiesto de modelos desde la config del repositorio."""
    ruta = CONFIG / "astraura-models.json"
    try:
        return json.loads(ruta.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {"modelos_base": [], "conciencia_colectiva": []}


def _raices_modelos() -> List[Path]:
    """Devuelve las carpetas donde buscar modelos en esta máquina."""
    raices = [
        HOME / "StarSeed-almacen" / "modelos",
        HOME / "modelos",
        HOME / ".starseed" / "modelos",
        RAIZ / "modelos",
    ]
    return [r for r in raices if r.is_dir()]


def _escaneo_carpeta(raiz: Path) -> List[Dict[str, Any]]:
    """Escanea una carpeta y devuelve los modelos .gguf que parecen Bonsai."""
    hallados: List[Dict[str, Any]] = []
    if not raiz.is_dir():
        return hallados
    for dirpath, dirnames, filenames in os.walk(raiz, topdown=True):
        dirnames[:] = sorted(d for d in dirnames if not d.startswith("."))
        for nombre in sorted(filenames):
            ruta = Path(dirpath) / nombre
            if ruta.is_file() and _es_modelo_gguf(nombre) and _es_bonsai(nombre):
                try:
                    tamano_bytes = ruta.stat().st_size
                    tamano_gb = round(tamano_bytes / (1024 ** 3), 3)
                    hallados.append({
                        "nombre": ruta.name,
                        "ruta": str(ruta),
                        "tamano_gb": tamano_gb,
                        "estado": "cargado" if tamano_gb > 0 else "disponible",
                    })
                except OSError:
                    pass
        dirnames[:] = []
    return hallados


def chequear() -> Dict[str, Any]:
    """Inspecciona todos los directorios locales y retorna el informe completo."""
    config = _leer_config_modelos()
    modelos_catalogo: List[Dict[str, Any]] = config.get("modelos_base", [])
    raices = _raices_modelos()

    hallados: Dict[str, Dict[str, Any]] = {}
    for raiz in raices:
        for modelo in _escaneo_carpeta(raiz):
            nombre = modelo["nombre"]
            if nombre not in hallados:
                hallados[nombre] = modelo

    # Integrar información del catálogo si existe
    for m in modelos_catalogo:
        id_catalogo = m.get("id", "")
        nombre_catalogo = m.get("nombre", "")
        for nombre_archivo, info in hallados.items():
            if _es_bonsai(nombre_archivo) and (id_catalogo in nombre_archivo or nombre_catalogo in nombre_archivo):
                info["estado_catalogo"] = m.get("estado", "")
                info["parametros"] = m.get("parametros", "")
                break

    # Si no hay hallados, intentar buscar solo por nombre de catálogo
    if not hallados:
        for m in modelos_catalogo:
            nombre = m.get("nombre", "")
            if nombre and _es_bonsai(nombre):
                hallados[nombre] = {
                    "nombre": nombre,
                    "ruta": "",
                    "tamano_gb": 0.0,
                    "estado": m.get("estado", "desconocido"),
                    "parametros": m.get("parametros", ""),
                    "fuente": "catálogo",
                }

    return {
        "generado": os.popen("date -Iseconds 2>/dev/null || date +%Y-%m-%dT%H:%M:%S%z").read().strip(),
        "maquina": os.uname().nodename if hasattr(os, "uname") else "desconocido",
        "sistema": os.sys.platform,
        "modelos_encontrados": len(hallados),
        "modelos": sorted(hallados.values(), key=lambda m: m.get("tamano_gb", 0), reverse=True),
    }


def main() -> int:
    datos = chequear()
    print(json.dumps(datos, ensure_ascii=False, indent=2))
    return 0


if __name__ == "__main__":
    sys.exit(main())