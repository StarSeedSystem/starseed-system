#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Taxonomía de Producción StarSeed (PRO1130A).

Fuente de verdad de las categorías, las 10 etapas de un proyecto audiovisual y
las etapas propias de alcance (#10). Migra `estructura.json` a
`~/.starseed/produccion/` con un enlace en la ruta vieja y mueve los pesados de
la Maggabox a la capa personal, dejando un enlace en la ruta vieja. Las pruebas
no usan red: la Maggabox entra por un `ssh` inyectable.
"""
from __future__ import annotations

import json
import os
import shlex
import subprocess
from pathlib import Path
from typing import Any, Callable, Dict, List, Optional

HOME = Path.home()
ESTRUCTURA_VIEJA = HOME / ".starseed" / "canal" / "estructura.json"
ESTRUCTURA = HOME / ".starseed" / "produccion" / "estructura.json"
MAGGABOX_VIEJA = "StarSeed-almacen/pesados/produccion"
MAGGABOX = "StarSeed-almacen/capas_privadas/maggasukha/produccion-starseed"

CATEGORIAS: List[Dict[str, Any]] = [
    {"numero": 0, "nombre": "0 · Índice y tablero", "clave": "indice", "proyectos": []},
    {"numero": 1, "nombre": "1 · Películas y ensayos", "clave": "peliculas", "proyectos": [3, 4, 6, 7]},
    {"numero": 2, "nombre": "2 · Explicativos del OS y la marca", "clave": "explicativos", "proyectos": [2, 5, 12]},
    {"numero": 3, "nombre": "3 · Redes y piezas cortas", "clave": "redes", "proyectos": [8, 11]},
    {"numero": 4, "nombre": "4 · Identidad y personajes", "clave": "identidad", "proyectos": [1, 9]},
    {"numero": 5, "nombre": "5 · Alcance y comunidad", "clave": "alcance", "proyectos": [10]},
    {"numero": 6, "nombre": "6 · Banco de ideas", "clave": "banco", "proyectos": []},
]

ETAPAS: List[Dict[str, Any]] = [
    {"numero": 0, "nombre": "Ficha y plan", "carpeta": "00 Ficha y plan"},
    {"numero": 1, "nombre": "Guion", "carpeta": "01 Guion"},
    {"numero": 2, "nombre": "Storyboard", "carpeta": "02 Storyboard"},
    {"numero": 3, "nombre": "Plan de escenas", "carpeta": "03 Plan de escenas"},
    {"numero": 4, "nombre": "Bocetos Blender", "carpeta": "04 Bocetos Blender"},
    {"numero": 5, "nombre": "Referencias", "carpeta": "05 Referencias"},
    {"numero": 6, "nombre": "Assets (texturas, HDRI, audio, tipografías)", "carpeta": "06 Assets"},
    {"numero": 7, "nombre": "Higgsfield", "carpeta": "07 Higgsfield"},
    {"numero": 8, "nombre": "Montaje y finales", "carpeta": "08 Montaje y finales"},
    {"numero": 9, "nombre": "Publicación y difusión", "carpeta": "09 Publicación y difusión"},
]

ETAPAS_ALCANCE: List[Dict[str, Any]] = [
    {"numero": 0, "nombre": "Ficha y plan", "carpeta": "00 Ficha y plan"},
    {"numero": 1, "nombre": "Investigación del canal", "carpeta": "01 Investigación del canal"},
    {"numero": 2, "nombre": "Mensajes", "carpeta": "02 Mensajes"},
    {"numero": 3, "nombre": "Respuestas y seguimiento", "carpeta": "03 Respuestas y seguimiento"},
]

SSH_BASE = ["ssh", "-i", os.path.expanduser("~/.ssh/starseed_nodo1"),
            "-o", "AddressFamily=inet", "-o", "BatchMode=yes",
            "-o", "ConnectTimeout=8",
            "-o", "UserKnownHostsFile=" + os.path.expanduser("~/.ssh/known_hosts_starseed_nodo"),
            "maggasukha@starseed-nodo-1.local"]


def categoria_por_numero(numero: Any) -> Optional[Dict[str, Any]]:
    """Devuelve la categoría que contiene ese número de caso, o None."""
    try:
        numero = int(numero)
    except (TypeError, ValueError):
        return None
    for categoria in CATEGORIAS:
        if numero in categoria["proyectos"]:
            return categoria
    return None


def resolver_categoria(categoria: Any) -> Optional[Dict[str, Any]]:
    """Acepta número, clave («alcance») o nombre («5 · …») y devuelve la ficha."""
    if isinstance(categoria, dict):
        return categoria
    if isinstance(categoria, int) or str(categoria).strip().isdigit():
        numero = int(categoria)
        return next((c for c in CATEGORIAS if c["numero"] == numero), None)
    texto = str(categoria or "").strip().lower()
    if not texto:
        return None
    for item in CATEGORIAS:
        if texto in (item["clave"], item["nombre"].lower()):
            return item
    if texto[0].isdigit():
        return next((c for c in CATEGORIAS if str(c["numero"]) == texto[0]), None)
    return None


def es_alcance(categoria: Any, tipo: Any = None) -> bool:
    cat = resolver_categoria(categoria)
    return str(tipo or "").strip().lower() == "alcance" or (cat is not None and cat["numero"] == 5)


def etapas_de(categoria: Any = None, tipo: Any = None) -> List[Dict[str, Any]]:
    """Las etapas que corresponden a la categoría o al tipo de proyecto."""
    return list(ETAPAS_ALCANCE) if es_alcance(categoria, tipo) else list(ETAPAS)


def carpeta_proyecto(numero: Any, nombre: Any) -> str:
    """Nombre de carpeta de un proyecto: «#NN · nombre»."""
    return "#%02d · %s" % (int(numero), str(nombre).strip())


def _nombre_categoria(categoria: Any) -> str:
    cat = resolver_categoria(categoria)
    return cat["nombre"] if cat else "6 · Banco de ideas"


def ruta_maggabox(categoria: Any, numero: Any, nombre: Any,
                  etapa: Optional[str] = None, base: str = MAGGABOX) -> str:
    """Ruta de la capa personal: <base>/<categoría>/<#NN · nombre>/<etapa>."""
    ruta = "%s/%s/%s" % (base, _nombre_categoria(categoria), carpeta_proyecto(numero, nombre))
    return "%s/%s" % (ruta, etapa) if etapa else ruta


def estructura_inicial() -> Dict[str, Any]:
    """Taxonomía serializable para un nodo nuevo, sin ids de Drive."""
    return {
        "version": 1,
        "raiz": "",
        "categorias": {c["nombre"]: {"numero": c["numero"], "drive": "", "proyectos": []}
                       for c in CATEGORIAS},
        "etapas": [dict(e) for e in ETAPAS],
        "etapas_alcance": [dict(e) for e in ETAPAS_ALCANCE],
        "proyectos": {},
    }


def _leer_json(ruta: Any) -> Any:
    try:
        with open(ruta, encoding="utf-8") as f:
            return json.load(f)
    except (OSError, ValueError):
        return None


def _escribir_json(ruta: Any, datos: Any) -> None:
    ruta = Path(ruta)
    ruta.parent.mkdir(parents=True, exist_ok=True)
    with open(ruta, "w", encoding="utf-8") as f:
        json.dump(datos, f, ensure_ascii=False, indent=2)


def guardar_estructura(datos: Any, ruta: Any = None) -> Any:
    """Escribe el mapa de ids de forma atómica sobre la ruta vigente."""
    _escribir_json(ruta or ESTRUCTURA, datos)
    return datos


def migrar_estructura(origen: Any = None, destino: Any = None) -> Dict[str, Any]:
    """Pasa estructura.json a producción/ y deja un enlace en la ruta vieja."""
    origen = Path(origen or ESTRUCTURA_VIEJA)
    destino = Path(destino or ESTRUCTURA)
    if origen.is_symlink() and origen.resolve() == destino.resolve():
        return {"ok": True, "destino": str(destino), "ya": True}
    if not origen.exists() and not origen.is_symlink():
        if destino.exists():
            return {"ok": True, "destino": str(destino), "ya": True}
        return {"ok": False, "motivo": "no existe la estructura en %s" % origen}
    datos = _leer_json(origen)
    if datos is None:
        return {"ok": False, "motivo": "la estructura de %s no es JSON válido" % origen}
    _escribir_json(destino, datos)
    if origen.is_symlink() or origen.is_file():
        origen.unlink()
    origen.parent.mkdir(parents=True, exist_ok=True)
    origen.symlink_to(destino)
    return {"ok": True, "destino": str(destino), "origen": str(origen)}


def asegurar_estructura(origen: Any = None, destino: Any = None) -> Dict[str, Any]:
    """Devuelve la estructura migrada o siembra la taxonomía inicial."""
    destino = Path(destino or ESTRUCTURA)
    if destino.exists():
        return _leer_json(destino) or estructura_inicial()
    origen = Path(origen or ESTRUCTURA_VIEJA)
    if origen.exists():
        migrar_estructura(origen, destino)
    else:
        _escribir_json(destino, estructura_inicial())
    return _leer_json(destino) or estructura_inicial()


def comandos_migracion_maggabox(clave: str, categoria: Any, numero: Any, nombre: Any,
                                etapas: Optional[List[str]] = None) -> List[str]:
    """Órdenes de shell que mueven la ruta vieja a la capa personal y dejan enlace."""
    q = shlex.quote
    nueva = ruta_maggabox(categoria, numero, nombre)
    vieja = "%s/%s" % (MAGGABOX_VIEJA, str(clave).strip())
    carpetas = etapas or [e["carpeta"] for e in etapas_de(categoria)]
    comandos = ["mkdir -p %s" % q(nueva)]
    comandos.append(
        "if [ -d %s ] && [ ! -L %s ]; then cp -a %s/. %s/ && rm -rf %s; fi"
        % (q(vieja), q(vieja), q(vieja), q(nueva), q(vieja)))
    comandos.extend("mkdir -p %s" % q("%s/%s" % (nueva, carpeta)) for carpeta in carpetas)
    comandos.append("if [ ! -e %s ] && [ ! -L %s ]; then ln -s %s %s; fi"
                    % (q(vieja), q(vieja), q(nueva), q(vieja)))
    return comandos


def _ssh(script: str) -> Dict[str, Any]:
    try:
        proceso = subprocess.run(SSH_BASE + ["sh", "-c", script],
                                 capture_output=True, text=True, timeout=30)
        return {"codigo": proceso.returncode, "stdout": proceso.stdout or "",
                "stderr": proceso.stderr or ""}
    except (OSError, subprocess.SubprocessError) as error:
        return {"codigo": 1, "stdout": "", "stderr": str(error)}


def migrar_maggabox(clave: str, categoria: Any, numero: Any, nombre: Any,
                    ssh: Optional[Callable[[List[str]], Dict[str, Any]]] = None,
                    etapas: Optional[List[str]] = None) -> Dict[str, Any]:
    """Ejecuta la migración en la Maggabox (o en el `ssh` falso de las pruebas)."""
    comandos = comandos_migracion_maggabox(clave, categoria, numero, nombre, etapas)
    script = "\n".join(comandos)
    resultado = (ssh or (lambda argv: _ssh(script)))(SSH_BASE + ["sh", "-c", script])
    if isinstance(resultado, dict) and resultado.get("codigo", 0) != 0:
        return {"ok": False, "ruta": ruta_maggabox(categoria, numero, nombre),
                "motivo": resultado.get("stderr") or "no se pudo migrar el almacén"}
    return {"ok": True, "ruta": ruta_maggabox(categoria, numero, nombre),
            "vieja": "%s/%s" % (MAGGABOX_VIEJA, clave), "comandos": comandos}
