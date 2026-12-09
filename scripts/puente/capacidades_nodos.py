#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Catálogo de capacidades por nodo (NOD1206B): sondea mac, maggabox, a1 y cloudroom,
guarda en ~/.starseed/espacios/capacidades.json con caducidad 6 h, y filtra/ordena
nodos por herramienta requerida y carga. Reutiliza lógica de CA1201, MDL1201, etc."""
from __future__ import annotations

import json
import os
import time
from typing import Any, Callable, Dict, List, Optional, Union

HOME = os.path.expanduser("~")
DIR_ESPACIOS = os.path.join(HOME, ".starseed", "espacios")
RUTA_CAPACIDADES = os.path.join(DIR_ESPACIOS, "capacidades.json")
CADUCIDAD_POR_DEFECTO_H = 6

NODOS_RENDER = ["maggabox", "a1", "mac"]
NODOS_MONTAJE_FFMPEG = ["maggabox", "a1", "mac"]
NODOS_MUSICA_ACESTEP = ["maggabox", "mac"]
NODOS_TRANSCRIPCION = ["maggabox", "a1", "mac"]
NODOS_AGENTE_TEXTO = ["cloudroom", "mac", "a1"]


def cargar_capacidades(
    ruta: str = RUTA_CAPACIDADES,
    caducidad_h: float = CADUCIDAD_POR_DEFECTO_H,
    ahora: Optional[float] = None
) -> Dict[str, Any]:
    """Carga el JSON de capacidades si no ha caducado (6 h por defecto)."""
    ahora = time.time() if ahora is None else ahora
    if not os.path.exists(ruta):
        return {}
    try:
        with open(ruta, encoding="utf-8") as f:
            datos = json.load(f)
    except (json.JSONDecodeError, OSError):
        return {}
    ts = datos.get("timestamp")
    if ts is None:
        return {}
    if ahora - float(ts) > caducidad_h * 3600:
        return {}
    return datos.get("nodos", {})


def _guardar_capacidades(nodos: Dict[str, Any], ruta: str = RUTA_CAPACIDADES, ahora: Optional[float] = None) -> None:
    """Guarda el catálogo de capacidades con timestamp."""
    ahora = time.time() if ahora is None else ahora
    os.makedirs(os.path.dirname(ruta), exist_ok=True)
    payload = {"timestamp": ahora, "nodos": nodos}
    tmp = ruta + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(payload, f, ensure_ascii=False, indent=1)
    os.replace(tmp, ruta)


def sondear_nodos(
    ruta: str = RUTA_CAPACIDADES,
    leer_mac: Optional[Callable[[], Dict[str, Any]]] = None,
    leer_maggabox: Optional[Callable[[], Dict[str, Any]]] = None,
    leer_a1: Optional[Callable[[], Dict[str, Any]]] = None,
    leer_cloudroom: Optional[Callable[[], Dict[str, Any]]] = None,
    caducidad_h: float = CADUCIDAD_POR_DEFECTO_H,
    ahora: Optional[float] = None
) -> Dict[str, Any]:
    """Sondea los cuatro nodos y guarda sus capacidades en JSON."""
    ahora = time.time() if ahora is None else ahora
    nodos = {}

    # Mac
    if leer_mac:
        try:
            nodos["mac"] = leer_mac() or {}
        except Exception:
            nodos["mac"] = {}
    else:
        nodos["mac"] = {}

    # Maggabox
    if leer_maggabox:
        try:
            nodos["maggabox"] = leer_maggabox() or {}
        except Exception:
            nodos["maggabox"] = {}
    else:
        nodos["maggabox"] = {}

    # A1
    if leer_a1:
        try:
            nodos["a1"] = leer_a1() or {}
        except Exception:
            nodos["a1"] = {}
    else:
        nodos["a1"] = {}

    # Cloudroom (nodo de agentes de código, no de render)
    if leer_cloudroom:
        try:
            cr = leer_cloudroom() or {}
            cr = dict(cr)
            cr["tipo"] = "agentes_codigo"
            nodos["cloudroom"] = cr
        except Exception:
            nodos["cloudroom"] = {"tipo": "agentes_codigo"}
    else:
        nodos["cloudroom"] = {"tipo": "agentes_codigo"}

    _guardar_capacidades(nodos, ruta, ahora)
    return nodos


def _tiene_herramienta(nodo: Dict[str, Any], herramienta: str) -> bool:
    """Verifica si un nodo tiene una herramienta (valor no None y no False)."""
    val = nodo.get(herramienta)
    if val is None or val is False:
        return False
    if isinstance(val, dict):
        return bool(val.get("version") or val.get("ruta"))
    return bool(val)


def _orden_preferencia(tipo_tarea: Optional[str], herramienta: str) -> List[str]:
    """Devuelve el orden de preferencia de nodos para una tarea/herramienta."""
    if tipo_tarea == "render" or (tipo_tarea is None and herramienta == "blender"):
        return NODOS_RENDER
    if tipo_tarea == "montaje_ffmpeg" or (tipo_tarea is None and herramienta == "ffmpeg"):
        return NODOS_MONTAJE_FFMPEG
    if tipo_tarea == "musica_acestep" or (tipo_tarea is None and herramienta == "acestep"):
        return NODOS_MUSICA_ACESTEP
    if tipo_tarea == "transcripcion" or (tipo_tarea is None and herramienta == "ffmpeg"):
        return NODOS_TRANSCRIPCION
    if tipo_tarea == "agente_texto":
        return NODOS_AGENTE_TEXTO
    return NODOS_RENDER


def filtrar_nodos_por_necesita(
    necesita: List[str],
    capacidades: Dict[str, Any],
    carga_actual: Optional[Dict[str, float]] = None,
    tipo_tarea: Optional[str] = None
) -> Union[List[Dict[str, Any]], str]:
    """Filtra nodos que tienen TODAS las herramientas en `necesita`, ordena por preferencia y carga.
    Devuelve lista de dicts con nodo, carga, herramientas; o "sin_nodo" si ninguno cumple."""
    if not capacidades:
        return "sin_nodo"

    carga_actual = carga_actual or {}
    candidatos = []

    for nodo_id, info in capacidades.items():
        if not isinstance(info, dict):
            continue
        # Cloudroom solo para agentes de texto
        if nodo_id == "cloudroom" and tipo_tarea != "agente_texto":
            if necesita:  # Si se piden herramientas, cloudroom no califica
                continue
        # Verificar que tiene todas las herramientas requeridas
        if all(_tiene_herramienta(info, h) for h in necesita):
            carga = carga_actual.get(nodo_id, info.get("carga", 0.0))
            candidatos.append({"nodo": nodo_id, "carga": carga, "info": info})

    if not candidatos:
        return "sin_nodo"

    # Ordenar por preferencia de tipo de tarea, luego por carga
    orden_pref = _orden_preferencia(tipo_tarea, necesita[0] if necesita else "")
    # Crear mapa de prioridad
    prioridad = {nodo: i for i, nodo in enumerate(orden_pref)}

    def clave_orden(c: Dict[str, Any]) -> tuple:
        nodo = c.get("nodo", "")
        return (prioridad.get(nodo, 999), c.get("carga", 0.0))

    candidatos.sort(key=clave_orden)
    return candidatos


def motivo_y_orden_instalar(herramienta: str, nodo_sugerido: str = "mac") -> Dict[str, str]:
    """Devuelve el motivo y la orden exacta para instalar una herramienta en un nodo."""
    ordenes = {
        "blender": {
            "mac": "brew install --cask blender",
            "maggabox": "sudo apt update && sudo apt install -y blender",
            "a1": "sudo apt update && sudo apt install -y blender",
        },
        "ffmpeg": {
            "mac": "brew install ffmpeg",
            "maggabox": "sudo apt update && sudo apt install -y ffmpeg",
            "a1": "sudo apt update && sudo apt install -y ffmpeg",
        },
        "acestep": {
            "mac": "pip install acestep  # requiere GPU y setup específico",
            "maggabox": "pip install acestep  # requiere GPU",
            "a1": "pip install acestep  # requiere GPU",
        },
        "claude_cli": {
            "mac": "npm install -g @anthropic-ai/claude-code",
            "maggabox": "npm install -g @anthropic-ai/claude-code",
            "a1": "npm install -g @anthropic-ai/claude-code",
        },
        "gemini_cli": {
            "mac": "npm install -g @google/generative-ai-cli",
            "maggabox": "npm install -g @google/generative-ai-cli",
            "a1": "npm install -g @google/generative-ai-cli",
        },
        "venv_estudio": {
            "mac": "python3 -m venv ~/venv-estudio && ~/venv-estudio/bin/pip install manim librosa",
            "maggabox": "python3 -m venv ~/venv-estudio && ~/venv-estudio/bin/pip install manim librosa",
            "a1": "python3 -m venv ~/venv-estudio && ~/venv-estudio/bin/pip install manim librosa",
        },
    }
    orden = ordenes.get(herramienta, {}).get(nodo_sugerido, f"# Instalar {herramienta} en {nodo_sugerido} manualmente")
    return {
        "motivo": f"Ningún nodo tiene '{herramienta}' instalado",
        "orden_instalar": orden,
        "nodo_sugerido": nodo_sugerido
    }


def nodos_para_tipo_tarea(tipo_tarea: str, capacidades: Dict[str, Any], necesita: Optional[List[str]] = None) -> List[str]:
    """Devuelve la lista de nodos preferidos para un tipo de tarea, filtrados por capacidades."""
    mapa_tarea = {
        "render": (["blender"], NODOS_RENDER),
        "montaje_ffmpeg": (["ffmpeg"], NODOS_MONTAJE_FFMPEG),
        "musica_acestep": (["acestep"], NODOS_MUSICA_ACESTEP),
        "transcripcion": (["ffmpeg"], NODOS_TRANSCRIPCION),
        "agente_texto": ([], NODOS_AGENTE_TEXTO),
    }
    necesita_tarea, orden = mapa_tarea.get(tipo_tarea, (necesita or [], NODOS_RENDER))
    necesita_final = necesita or necesita_tarea
    filtrados = filtrar_nodos_por_necesita(necesita_final, capacidades, tipo_tarea=tipo_tarea)
    if filtrados == "sin_nodo" or not isinstance(filtrados, list):
        return []
    return [n["nodo"] for n in filtrados]


if __name__ == "__main__":
    # Demo: sondear con stubs e imprimir
    def demo_mac():
        return {
            "blender": {"version": "5.2.3", "ruta": "/Applications/Blender.app/Contents/MacOS/Blender"},
            "ffmpeg": {"version": "7.1", "ruta": "/opt/homebrew/bin/ffmpeg"},
            "venv_estudio": {"manim": "0.18.1", "librosa": "0.11.0"},
            "acestep": {"version": "1.0.0", "ruta": "/Users/alex/acestep"},
            "claude_cli": {"version": "1.0.45", "ruta": "/Users/alex/.local/bin/claude"},
            "gemini_cli": {"version": "0.1.0", "ruta": "/Users/alex/.local/bin/gemini"},
            "nucleos": 8, "ram_libre_mb": 4096, "disco_libre_gb": 50.0, "carga": 0.5
        }

    def demo_maggabox():
        return {
            "blender": None,
            "ffmpeg": {"version": "6.0", "ruta": "/usr/bin/ffmpeg"},
            "nucleos": 4, "ram_libre_mb": 2048, "disco_libre_gb": 400.0, "carga": 0.2
        }

    def demo_a1():
        return {
            "blender": {"version": "4.3.2", "ruta": "/usr/bin/blender"},
            "ffmpeg": {"version": "5.1", "ruta": "/usr/bin/ffmpeg"},
            "nucleos": 8, "ram_libre_mb": 6144, "disco_libre_gb": 100.0, "carga": 0.1
        }

    def demo_cloudroom():
        return {"cupo_diario": 100, "hilos_libres": 3, "modelos": ["gpt-6-luna"]}

    sondear_nodos(
        leer_mac=demo_mac,
        leer_maggabox=demo_maggabox,
        leer_a1=demo_a1,
        leer_cloudroom=demo_cloudroom
    )
    caps = cargar_capacidades()
    print(json.dumps(caps, ensure_ascii=False, indent=2))
