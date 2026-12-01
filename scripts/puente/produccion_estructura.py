#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Estructura y taxonomía de producción StarSeed (PRO1130A).

Migra estructura.json a ~/.starseed/produccion/ con enlace simbólico en la ruta vieja.
Define categorías, proyectos, etapas estándar y de alcance.
"""
from __future__ import annotations

import json
import os
import sys
from pathlib import Path
from typing import Any, Callable, Dict, List, Optional

def _home() -> Path:
    return Path.home()


def _ruta_nueva() -> Path:
    return _home() / ".starseed" / "produccion" / "estructura.json"


def _ruta_vieja() -> Path:
    return _home() / ".starseed" / "canal" / "estructura.json"

CATEGORIAS: Dict[str, Dict[str, Any]] = {
    "0": {
        "nombre": "Índice y tablero",
        "proyectos": {},
        "es_indice": True,
    },
    "1": {
        "nombre": "Películas y ensayos",
        "proyectos": {
            "3": {"nombre": "#3 · Película/Ensayo 3", "tipo": "pelicula"},
            "4": {"nombre": "#4 · Película/Ensayo 4", "tipo": "pelicula"},
            "6": {"nombre": "#6 · Película/Ensayo 6", "tipo": "pelicula"},
            "7": {"nombre": "#7 · Película/Ensayo 7", "tipo": "pelicula"},
        },
    },
    "2": {
        "nombre": "Explicativos del OS y la marca",
        "proyectos": {
            "2": {"nombre": "#2 · Explicativo OS", "tipo": "explicativo"},
            "5": {"nombre": "#5 · Explicativo Marca", "tipo": "explicativo"},
            "12": {"nombre": "#12 · Explicativo OS/Marca", "tipo": "explicativo"},
        },
    },
    "3": {
        "nombre": "Redes y piezas cortas",
        "proyectos": {
            "8": {"nombre": "#8 · Pieza corta 8", "tipo": "corta"},
            "11": {"nombre": "#11 · Pieza corta 11", "tipo": "corta"},
        },
    },
    "4": {
        "nombre": "Identidad y personajes",
        "proyectos": {
            "1": {"nombre": "#1 · Identidad/Personaje 1", "tipo": "identidad"},
            "9": {"nombre": "#9 · Identidad/Personaje 9", "tipo": "identidad"},
        },
    },
    "5": {
        "nombre": "Alcance y comunidad",
        "proyectos": {
            "10": {"nombre": "#10 · Alcance y comunidad", "tipo": "alcance"},
        },
        "es_alcance": True,
    },
    "6": {
        "nombre": "Banco de ideas",
        "proyectos": {},
        "es_banco": True,
    },
}

ETAPAS_ESTANDAR = [
    ("00", "Ficha y plan"),
    ("01", "Guion"),
    ("02", "Storyboard"),
    ("03", "Plan de escenas"),
    ("04", "Bocetos Blender"),
    ("05", "Referencias"),
    ("06", "Assets"),
    ("07", "Higgsfield"),
    ("08", "Montaje y finales"),
    ("09", "Publicación y difusión"),
]

ETAPAS_ALCANCE = [
    ("00", "Ficha y plan"),
    ("01", "Investigación del canal"),
    ("02", "Mensajes"),
    ("03", "Respuestas y seguimiento"),
]

ETAPAS_INDICE = [
    ("00", "Índice y tablero"),
]

RUTA_MAGGABOX_NUEVA = "StarSeed-almacen/capas_privadas/maggasukha/produccion-starseed"
RUTA_MAGGABOX_VIEJA = "StarSeed-almacen/pesados/produccion"


def _leer_json(ruta: Path, defecto: Any = None) -> Any:
    try:
        with open(ruta, encoding="utf-8") as f:
            return json.load(f)
    except (OSError, ValueError):
        return defecto


def _escribir_json(ruta: Path, datos: Any) -> None:
    ruta.parent.mkdir(parents=True, exist_ok=True)
    with open(ruta, "w", encoding="utf-8") as f:
        json.dump(datos, f, ensure_ascii=False, indent=2)


def obtener_estructura() -> Dict[str, Any]:
    """Devuelve la estructura completa con categorías, proyectos y etapas."""
    return {
        "version": 1,
        "categorias": CATEGORIAS,
        "etapas": {
            "estandar": ETAPAS_ESTANDAR,
            "alcance": ETAPAS_ALCANCE,
            "indice": ETAPAS_INDICE,
        },
        "rutas_maggabox": {
            "nueva": RUTA_MAGGABOX_NUEVA,
            "vieja": RUTA_MAGGABOX_VIEJA,
        },
    }


def migrar_estructura_json() -> Dict[str, Any]:
    """Migra estructura.json de la ruta vieja a la nueva, creando enlace simbólico."""
    estructura = obtener_estructura()
    ruta_nueva = _ruta_nueva()
    ruta_vieja = _ruta_vieja()

    # Si ya existe en la nueva, úsala
    if ruta_nueva.exists():
        existente = _leer_json(ruta_nueva)
        if isinstance(existente, dict) and existente.get("version") == 1:
            return {"ok": True, "mensaje": "estructura.json ya existe en la ruta nueva", "ruta": str(ruta_nueva)}

    # Si existe en la vieja, léela y muévela
    if ruta_vieja.exists():
        vieja = _leer_json(ruta_vieja)
        if isinstance(vieja, dict):
            _escribir_json(ruta_nueva, vieja)
        else:
            _escribir_json(ruta_nueva, estructura)
    else:
        _escribir_json(ruta_nueva, estructura)

    # Crear enlace simbólico en la ruta vieja
    try:
        if ruta_vieja.exists() and not ruta_vieja.is_symlink():
            ruta_vieja.unlink()
        if not ruta_vieja.exists():
            ruta_vieja.symlink_to(ruta_nueva)
    except OSError:
        pass  # En algunos sistemas no se pueden crear symlinks

    return {"ok": True, "mensaje": "Migración completada", "ruta_nueva": str(ruta_nueva), "ruta_vieja": str(ruta_vieja)}


def obtener_etapas_para_proyecto(numero_proyecto: str) -> List[tuple[str, str]]:
    """Devuelve las etapas según el tipo de proyecto."""
    # Proyecto de alcance (#10)
    if numero_proyecto == "10":
        return ETAPAS_ALCANCE
    # Proyectos estándar (todos los demás con número)
    if numero_proyecto.isdigit():
        return ETAPAS_ESTANDAR
    # Índice
    return ETAPAS_INDICE


def obtener_categoria_para_proyecto(numero_proyecto: str) -> Optional[str]:
    """Devuelve la clave de categoría (0-6) para un número de proyecto."""
    for cat_clave, cat_info in CATEGORIAS.items():
        if numero_proyecto in cat_info.get("proyectos", {}):
            return cat_clave
    return None


def obtener_nombre_proyecto(numero_proyecto: str) -> str:
    """Devuelve el nombre humano del proyecto."""
    cat = obtener_categoria_para_proyecto(numero_proyecto)
    if cat and numero_proyecto in CATEGORIAS[cat]["proyectos"]:
        return CATEGORIAS[cat]["proyectos"][numero_proyecto]["nombre"]
    return f"#{numero_proyecto} · Proyecto"


def obtener_ruta_maggabox_proyecto(numero_proyecto: str, base: Optional[Path] = None) -> Path:
    """Devuelve la ruta nueva en la Maggabox para un proyecto."""
    cat_clave = obtener_categoria_para_proyecto(numero_proyecto)
    if not cat_clave:
        cat_clave = "6"  # Banco de ideas por defecto
    cat_nombre = CATEGORIAS[cat_clave]["nombre"]
    nombre_proyecto = obtener_nombre_proyecto(numero_proyecto)
    base_path = base or Path.home()
    return base_path / RUTA_MAGGABOX_NUEVA / cat_nombre / nombre_proyecto


def mover_almacen_viejo_a_nuevo(numero_proyecto: str, ssh: Optional[Callable[..., Any]] = None) -> Dict[str, Any]:
    """Mueve archivos de la ruta vieja de la Maggabox a la nueva y deja enlace."""
    # Esta función se ejecutaría en la Maggabox via SSH
    # Por ahora retorna la estructura de lo que hay que hacer
    ruta_vieja = Path.home() / RUTA_MAGGABOX_VIEJA / numero_proyecto
    ruta_nueva = obtener_ruta_maggabox_proyecto(numero_proyecto)

    if not ruta_vieja.exists():
        return {"ok": True, "mensaje": "No hay archivos en la ruta vieja", "ruta_nueva": str(ruta_nueva)}

    # En implementación real: mover archivos via SSH y crear symlink
    return {
        "ok": True,
        "mensaje": "Estructura preparada para migración",
        "ruta_vieja": str(ruta_vieja),
        "ruta_nueva": str(ruta_nueva),
        "acciones": [
            f"mkdir -p {ruta_nueva.parent}",
            f"mv {ruta_vieja}/* {ruta_nueva}/ 2>/dev/null || true",
            f"rmdir {ruta_vieja} 2>/dev/null || true",
            f"ln -s {ruta_nueva} {ruta_vieja}",
        ],
    }


def main(argv: Optional[List[str]] = None) -> int:
    args = list(argv if argv is not None else sys.argv[1:])
    if not args:
        print("uso: produccion_estructura.py migrar|etapas|categoria|ruta|nombre <args>")
        return 2

    accion = args[0]

    if accion == "migrar":
        resultado = migrar_estructura_json()
        print(json.dumps(resultado, ensure_ascii=False, indent=2))
        return 0 if resultado.get("ok") else 1

    if accion == "etapas" and len(args) > 1:
        etapas = obtener_etapas_para_proyecto(args[1])
        print(json.dumps([{"numero": n, "nombre": nom} for n, nom in etapas], ensure_ascii=False, indent=2))
        return 0

    if accion == "categoria" and len(args) > 1:
        cat = obtener_categoria_para_proyecto(args[1])
        print(json.dumps({"categoria": cat, "nombre": CATEGORIAS[cat]["nombre"] if cat else None}, ensure_ascii=False, indent=2))
        return 0

    if accion == "ruta" and len(args) > 1:
        ruta = obtener_ruta_maggabox_proyecto(args[1])
        print(json.dumps({"ruta": str(ruta)}, ensure_ascii=False, indent=2))
        return 0

    if accion == "nombre" and len(args) > 1:
        nombre = obtener_nombre_proyecto(args[1])
        print(json.dumps({"nombre": nombre}, ensure_ascii=False, indent=2))
        return 0

    if accion == "estructura":
        print(json.dumps(obtener_estructura(), ensure_ascii=False, indent=2))
        return 0

    print(f"acción desconocida: {accion}")
    return 2


if __name__ == "__main__":
    raise SystemExit(main())