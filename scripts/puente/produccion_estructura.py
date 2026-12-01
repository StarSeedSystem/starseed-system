#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Taxonomía de Producción StarSeed (PRO1130A).

Fuente de verdad de categorías, proyectos y etapas: 10 etapas por proyecto y
las 4 propias de alcance. Migra `estructura.json` de `~/.starseed/canal/` a
`~/.starseed/produccion/` con enlace simbólico en la ruta vieja, y mueve el
almacén pesado de la Maggabox a la capa personal por categoría y proyecto.
Las pruebas usan un ssh falso: aquí no se toca la red.
"""
from __future__ import annotations

import json
import os
import shutil
import subprocess
import unicodedata
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Callable, Dict, List, Optional, Sequence, Tuple

HOME = Path.home()
DIR_PRODUCCION = HOME / ".starseed" / "produccion"
RUTA_ESTRUCTURA = DIR_PRODUCCION / "estructura.json"
RUTA_ESTRUCTURA_VIEJA = HOME / ".starseed" / "canal" / "estructura.json"
DIR_FICHAS = DIR_PRODUCCION / "fichas"

RAIZ_DRIVE = "1VdO_wGAMjJM4bGoIRIF_WovlZyYMuwqY"
NOMBRE_RAIZ = "Producción StarSeed"
BASE_MAGGABOX = "StarSeed-almacen/capas_privadas/maggasukha/produccion-starseed"
BASE_MAGGABOX_VIEJA = "StarSeed-almacen/pesados/produccion"

SSH_BASE = [
    "ssh",
    "-i", os.path.expanduser("~/.ssh/starseed_nodo1"),
    "-o", "AddressFamily=inet",
    "-o", "BatchMode=yes",
    "-o", "ConnectTimeout=8",
    "-o", "UserKnownHostsFile=" + os.path.expanduser("~/.ssh/known_hosts_starseed_nodo"),
    "maggasukha@starseed-nodo-1.local",
]

ETAPAS: Tuple[Tuple[int, str, str], ...] = (
    (0, "Ficha y plan", "00 Ficha y plan"),
    (1, "Guion", "01 Guion"),
    (2, "Storyboard", "02 Storyboard"),
    (3, "Plan de escenas", "03 Plan de escenas"),
    (4, "Bocetos Blender", "04 Bocetos Blender"),
    (5, "Referencias", "05 Referencias"),
    (6, "Assets", "06 Assets"),
    (7, "Higgsfield", "07 Higgsfield"),
    (8, "Montaje y finales", "08 Montaje y finales"),
    (9, "Publicación y difusión", "09 Publicación y difusión"),
)

ETAPAS_ALCANCE: Tuple[Tuple[int, str, str], ...] = (
    (0, "Ficha y plan", "00 Ficha y plan"),
    (1, "Investigación del canal", "01 Investigación del canal"),
    (2, "Mensajes", "02 Mensajes"),
    (3, "Respuestas y seguimiento", "03 Respuestas y seguimiento"),
)

CATEGORIAS: Tuple[Dict[str, Any], ...] = (
    {"numero": 0, "clave": "indice", "nombre": "Índice y tablero", "proyectos": ()},
    {"numero": 1, "clave": "peliculas", "nombre": "Películas y ensayos", "proyectos": (3, 4, 6, 7)},
    {"numero": 2, "clave": "explicativos", "nombre": "Explicativos del OS y la marca", "proyectos": (2, 5, 12)},
    {"numero": 3, "clave": "redes", "nombre": "Redes y piezas cortas", "proyectos": (8, 11)},
    {"numero": 4, "clave": "identidad", "nombre": "Identidad y personajes", "proyectos": (1, 9)},
    {"numero": 5, "clave": "alcance", "nombre": "Alcance y comunidad", "proyectos": (10,)},
    {"numero": 6, "clave": "banco", "nombre": "Banco de ideas", "proyectos": ()},
)

CATEGORIA_ALCANCE = 5


def _ahora(ahora: Optional[datetime] = None) -> str:
    return (ahora or datetime.now(timezone.utc)).isoformat()


def leer_json(ruta: Any, defecto: Any = None) -> Any:
    try:
        with open(ruta, encoding="utf-8") as f:
            return json.load(f)
    except (OSError, ValueError):
        return defecto


def guardar_json(ruta: Any, datos: Any) -> None:
    ruta = Path(ruta)
    ruta.parent.mkdir(parents=True, exist_ok=True)
    with open(ruta, "w", encoding="utf-8") as f:
        json.dump(datos, f, ensure_ascii=False, indent=2)


def normalizar_nombre(texto: Any) -> str:
    """Minúsculas, sin acentos y con espacios simples: sirve para no duplicar."""
    base = unicodedata.normalize("NFKD", str(texto or ""))
    base = "".join(c for c in base if not unicodedata.combining(c))
    return " ".join(base.lower().split())


def categoria(numero: Any) -> Optional[Dict[str, Any]]:
    try:
        buscado = int(numero)
    except (TypeError, ValueError):
        return None
    return next((c for c in CATEGORIAS if c["numero"] == buscado), None)


def numero_categoria(valor: Any) -> Optional[int]:
    """Acepta número, «#3», clave, nombre suelto o «1 · Películas y ensayos»."""
    if isinstance(valor, dict):
        return numero_categoria(valor.get("numero"))
    if isinstance(valor, bool):
        return None
    if isinstance(valor, int):
        return valor if categoria(valor) else None
    texto = normalizar_nombre(str(valor or "").lstrip("#"))
    if not texto:
        return None
    if texto.isdigit():
        return int(texto) if categoria(int(texto)) else None
    for item in CATEGORIAS:
        if normalizar_nombre(item["clave"]) == texto:
            return item["numero"]
        if normalizar_nombre(item["nombre"]) == texto:
            return item["numero"]
        if normalizar_nombre("%d · %s" % (item["numero"], item["nombre"])) == texto:
            return item["numero"]
    return None


def nombre_categoria(valor: Any) -> Optional[str]:
    numero = numero_categoria(valor)
    if numero is None:
        return None
    item = categoria(numero)
    if item is None:
        return None
    return "%d · %s" % (item["numero"], item["nombre"])


def categoria_de_proyecto(numero_proyecto: Any) -> Optional[Dict[str, Any]]:
    try:
        buscado = int(numero_proyecto)
    except (TypeError, ValueError):
        return None
    for item in CATEGORIAS:
        if buscado in item["proyectos"]:
            return item
    return None


def es_alcance(valor: Any) -> bool:
    numero = numero_categoria(valor)
    if numero is not None:
        return numero == CATEGORIA_ALCANCE
    return (categoria_de_proyecto(valor) or {}).get("numero") == CATEGORIA_ALCANCE


def etapas_para(valor: Any) -> Tuple[Tuple[int, str, str], ...]:
    return ETAPAS_ALCANCE if es_alcance(valor) else ETAPAS


def carpetas_de(valor: Any) -> List[str]:
    return [etapa[2] for etapa in etapas_para(valor)]


def clave_proyecto(numero: Any, nombre: Any) -> str:
    try:
        numero_int = int(numero)
    except (TypeError, ValueError):
        return str(nombre or "").strip()
    return "#%02d · %s" % (numero_int, str(nombre or "").strip())


def ruta_maggabox_vieja(clave: Any) -> str:
    return "%s/%s" % (BASE_MAGGABOX_VIEJA, str(clave).strip())


def _etapas_json(etapas: Sequence[Tuple[int, str, str]]) -> List[Dict[str, Any]]:
    return [{"numero": n, "nombre": nombre, "carpeta": carpeta} for n, nombre, carpeta in etapas]


def estructura_inicial(ahora: Optional[datetime] = None) -> Dict[str, Any]:
    categorias: Dict[str, Any] = {}
    for item in CATEGORIAS:
        categorias[str(item["numero"])] = {
            "numero": item["numero"],
            "clave": item["clave"],
            "nombre": item["nombre"],
            "proyectos": list(item["proyectos"]),
            "drive": "",
        }
    return {
        "version": 1,
        "raiz": {"id": RAIZ_DRIVE, "nombre": NOMBRE_RAIZ},
        "categorias": categorias,
        "proyectos": {},
        "etapas": _etapas_json(ETAPAS),
        "etapas_alcance": _etapas_json(ETAPAS_ALCANCE),
        "actualizado": _ahora(ahora),
    }


def cargar_estructura(ruta: Any = None) -> Dict[str, Any]:
    datos = leer_json(ruta or RUTA_ESTRUCTURA, None)
    if isinstance(datos, dict):
        return datos
    return estructura_inicial()


def guardar_estructura(estructura: Dict[str, Any], ruta: Any = None) -> None:
    guardar_json(ruta or RUTA_ESTRUCTURA, estructura)


def siguiente_numero(estructura: Dict[str, Any]) -> int:
    numeros: List[int] = []
    for clave, proyecto in (estructura.get("proyectos") or {}).items():
        valor = proyecto.get("numero") if isinstance(proyecto, dict) else None
        try:
            numeros.append(int(valor if valor is not None else str(clave).lstrip("#")))
        except (TypeError, ValueError):
            continue
    return max(numeros, default=0) + 1


def buscar_proyecto(estructura: Dict[str, Any], nombre: Any) -> Tuple[Optional[str], Optional[Dict[str, Any]]]:
    objetivo = normalizar_nombre(nombre)
    for clave, proyecto in (estructura.get("proyectos") or {}).items():
        if not isinstance(proyecto, dict):
            continue
        if normalizar_nombre(proyecto.get("nombre") or clave) == objetivo:
            return str(clave), proyecto
    return None, None


def migrar_estructura(ruta_vieja: Any = None, ruta_nueva: Any = None,
                      ahora: Optional[datetime] = None) -> Dict[str, Any]:
    """Mueve estructura.json a producción y deja un enlace en la ruta vieja."""
    vieja = Path(ruta_vieja or RUTA_ESTRUCTURA_VIEJA)
    nueva = Path(ruta_nueva or RUTA_ESTRUCTURA)
    nueva.parent.mkdir(parents=True, exist_ok=True)
    migrada = False
    if not nueva.exists() and vieja.exists() and not vieja.is_symlink():
        shutil.move(str(vieja), str(nueva))
        migrada = True
    if not nueva.exists():
        guardar_json(nueva, estructura_inicial(ahora))
    if vieja.is_symlink():
        if Path(os.path.realpath(vieja)) != Path(os.path.realpath(nueva)):
            vieja.unlink()
            vieja.symlink_to(nueva)
    else:
        if vieja.exists():
            respaldo = vieja.with_name(vieja.name + ".obsoleta")
            if respaldo.exists():
                vieja.unlink()
            else:
                shutil.move(str(vieja), str(respaldo))
        vieja.parent.mkdir(parents=True, exist_ok=True)
        vieja.symlink_to(nueva)
    return {"ok": True, "ruta": str(nueva), "enlace": str(vieja), "migrada": migrada}


def _nombre_proyecto(proyecto: Any) -> str:
    if isinstance(proyecto, dict):
        nombre = proyecto.get("nombre") or proyecto.get("folder_name") or ""
        numero = proyecto.get("numero")
        return clave_proyecto(numero, nombre) if numero is not None else str(nombre)
    return str(proyecto or "").strip()


def _carpeta_etapa(etapa: Any) -> str:
    if isinstance(etapa, (tuple, list)):
        return str(etapa[2])
    if isinstance(etapa, dict):
        return str(etapa.get("carpeta") or etapa.get("nombre") or "")
    return str(etapa or "").strip()


def ruta_maggabox(categoria_valor: Any, proyecto: Any, etapa: Any) -> str:
    nombre_cat = nombre_categoria(categoria_valor)
    if not nombre_cat:
        raise ValueError("categoría desconocida: %r" % (categoria_valor,))
    return "%s/%s/%s/%s" % (BASE_MAGGABOX, nombre_cat, _nombre_proyecto(proyecto),
                            _carpeta_etapa(etapa))


def _ssh(argv: List[str]) -> Dict[str, Any]:
    try:
        proceso = subprocess.run(argv, capture_output=True, text=True, timeout=20)
        return {"codigo": proceso.returncode, "stdout": proceso.stdout or "",
                "stderr": proceso.stderr or ""}
    except (OSError, subprocess.SubprocessError) as error:
        return {"codigo": 1, "stdout": "", "stderr": str(error)}


def _guion_mover(viejo: str, nuevo: str, etapas: Sequence[Tuple[int, str, str]]) -> str:
    lineas = [
        "set -e",
        "mkdir -p \"$(dirname '%s')\"" % viejo,
        "mkdir -p '%s'" % nuevo,
    ]
    for _numero, _nombre, carpeta in etapas:
        lineas.append("mkdir -p '%s/%s'" % (nuevo, carpeta))
    lineas.extend([
        "if [ -d '%s' ] && [ ! -L '%s' ]; then" % (viejo, viejo),
        "  if [ -d '%s' ]; then cp -a '%s'/. '%s'/ && rm -rf '%s'; else mv '%s' '%s'; fi"
        % (nuevo, viejo, nuevo, viejo, viejo, nuevo),
        "fi",
        "ln -sfn '%s' '%s'" % (nuevo, viejo),
    ])
    return "\n".join(lineas)


def mover_almacen(clave: Any, categoria_valor: Any, proyecto: Any, *,
                  etapas: Optional[Sequence[Tuple[int, str, str]]] = None,
                  ssh: Optional[Callable[..., Any]] = None) -> Dict[str, Any]:
    """Mueve `pesados/produccion/<clave>` a la capa personal y deja enlace."""
    nombre_cat = nombre_categoria(categoria_valor)
    if not nombre_cat:
        return {"ok": False, "motivo": "categoría desconocida: %r" % (categoria_valor,)}
    nuevo = "%s/%s/%s" % (BASE_MAGGABOX, nombre_cat, _nombre_proyecto(proyecto))
    viejo = ruta_maggabox_vieja(clave)
    guion = _guion_mover(viejo, nuevo, etapas or etapas_para(categoria_valor))
    resultado = (ssh or _ssh)(SSH_BASE + ["sh", "-lc", guion])
    if isinstance(resultado, dict) and resultado.get("codigo", 0) != 0:
        return {"ok": False, "ruta": nuevo, "anterior": viejo,
                "motivo": resultado.get("stderr") or "no se pudo mover el almacén"}
    return {"ok": True, "ruta": nuevo, "anterior": viejo, "movido": True}