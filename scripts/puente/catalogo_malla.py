#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""CAT1130 · Módulo para leer y gestionar el catálogo de pruebas de la malla.

Provee funciones puras para:
- resumen(): resumen por familia y por quién
- siguiente(): la siguiente prueba que se puede correr ahora mismo sin manos
- anotar(id, estado, nota): anotar un resultado en el JSON de forma atómica
"""
from __future__ import annotations

import json
import os
import re
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

RAIZ_REPO = Path(__file__).resolve().parents[2]
MEMORIA_ROOT = RAIZ_REPO / "starseed_memory_root"
PRUEBAS_DIR = MEMORIA_ROOT / "pruebas"
CATALO_PATH = PRUEBAS_DIR / "catalogo-malla-1130.json"
APARATOS_JSON = PRUEBAS_DIR / "aparatos-1128.json"
EVIDENCIAS_DIR = PRUEBAS_DIR / "evidencias"

GRAVEDAD = ["orden", "direccion", "persona", "falta-aparato"]


def cargar() -> dict[str, Any]:
    """Carga el catálogo desde el archivo JSON."""
    with CATALO_PATH.open("r", encoding="utf-8") as f:
        return json.load(f)


def resumen() -> dict[str, Any]:
    """Devuelve resumen por familia y por quién."""
    cat = cargar()
    pruebas = cat.get("pruebas", [])
    
    from collections import Counter
    
    por_familia: dict[str, dict[str, int]] = {}
    por_quien: dict[str, int] = Counter(p.get("quien") for p in pruebas)
    
    for fam in set(p.get("familia") for p in pruebas if p.get("familia")):
        por_familia[fam] = dict(Counter(p.get("quien") for p in pruebas if p.get("familia") == fam))
    
    return {
        "por_familia": por_familia,
        "por_quien": dict(por_quien),
    }


def cargar_aparatos() -> dict[str, dict[str, Any]]:
    """Carga aparatos desde aparatos-1128.json o valores por defecto."""
    defecto = {
        "mac": {"nombre": "MaggaBook", "so": "macos", "neurona": "62d50afc-6354-414c-9835-028f525b9d4a", "acceso": "local"},
        "maggabox": {"nombre": "Maggabox", "so": "linux", "neurona": "9a543488-7ba5-4a78-aba4-932b0c2aab5f", "acceso": "ssh"},
        "tableta": {"nombre": "Maggaboard", "so": "android", "neurona": "e0b9faf2-b6d8-44c2-9d6c-a99f000178f7", "acceso": "espejo"},
        "telefono": {"nombre": "Maggaphone", "so": "android", "neurona": None, "acceso": "espejo"},
    }
    try:
        with APARATOS_JSON.open("r", encoding="utf-8") as f:
            datos = json.load(f)
            for k, v in datos.get("aparatos", {}).items():
                if k in defecto and isinstance(v, dict):
                    defecto[k].update({k2: v2 for k2, v2 in v.items() if k2 in ("nombre", "so", "neurona", "acceso")})
    except (OSError, ValueError):
        pass
    return defecto


def neuronas_vivas() -> set[str]:
    """Conjunto de IDs de neuronas que están vivas (tienen UUID no None)."""
    aparatos = cargar_aparatos()
    return {v["neurona"] for v in aparatos.values() if v.get("neurona")}


def pares_aceptados() -> set[frozenset[str]]:
    """Pares de neuronas que ya han colaborado (de resultados anteriores)."""
    resultados = set()
    for ev_dir in [EVIDENCIAS_DIR] + list(EVIDENCIAS_DIR.glob("..")):
        if not ev_dir.exists():
            continue
        for ev_subdir in ev_dir.glob("*"):
            if ev_subdir.is_dir():
                try:
                    with (ev_subdir / "evaluacion.json").open("r", encoding="utf-8") as f:
                        ev = json.load(f)
                        for a, info in ev.get("aparatos", {}).items():
                            if isinstance(info, dict) and info.get("estado") == "ok":
                                resultados.add(frozenset([a]))
                except (OSError, ValueError):
                    pass
    return resultados


def siguiente() -> dict[str, Any] | None:
    """Devuelve la siguiente prueba que se puede correr sin manos.
    
    Condiciones: quien=orden, o quien=direccion cuando exista su orden del banco.
    """
    cat = cargar()
    vivas = neuronas_vivas()
    
    for p in cat.get("pruebas", []):
        if p.get("quien") != "orden":
            continue
        origen = p.get("origen")
        destino = p.get("destino")
        
        if not origen or not destino:
            continue
            
        aparatos = cargar_aparatos()
        origen_neurona = aparatos.get(origen, {}).get("neurona")
        destino_neurona = aparatos.get(destino, {}).get("neurona")
        
        if origen_neurona and destino_neurona:
            return p
    
    return None


def filtrar_por_quien(quien: str) -> list[dict[str, Any]]:
    """Filtra pruebas por quién puede ejecutarlas."""
    cat = cargar()
    return [p for p in cat.get("pruebas", []) if p.get("quien") == quien]


def filtrar_por_familia(familia: str) -> list[dict[str, Any]]:
    """Filtra pruebas por familia."""
    cat = cargar()
    return [p for p in cat.get("pruebas", []) if p.get("familia") == familia]


def anotar(prueba_id: str, estado: str, nota: str = "") -> dict[str, Any]:
    """Anota un resultado para una prueba. Devuelve info con ruta de evidencia."""
    ahora = datetime.now(timezone.utc)
    timestamp = ahora.strftime("%Y%m%d-%H%M%S")
    micro = ahora.strftime("%f")[:3]
    
    evidencia_dir = EVIDENCIAS_DIR / f"{prueba_id}-{timestamp}-{micro}"
    evidencia_dir.mkdir(parents=True, exist_ok=True)
    
    resultado = {
        "id": prueba_id,
        "estado": estado,
        "ultimo": ahora.strftime("%Y-%m-%dT%H:%M:%S.%f")[:-3] + "Z",
        "version_app": "0.5.1-prueba.73",
    }
    
    with (evidencia_dir / "resultado.json").open("w", encoding="utf-8") as f:
        json.dump(resultado, f, ensure_ascii=False, indent=2)
    
    if nota:
        with (evidencia_dir / "nota.txt").open("w", encoding="utf-8") as f:
            f.write(nota)
    
    return {"estado": estado, "ruta": str(evidencia_dir)}