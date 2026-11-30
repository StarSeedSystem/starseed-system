#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Higgsfield · catálogo vivo de modelos y precios con sugerencias por proyecto.

HGF1129D:
- Refresca cada semana `higgsfield model list --json` (vídeo, imagen, audio y 3D)
  y cotiza con `generate cost` las configuraciones estándar: 5 s, 720p y 1080p
  cuando existan, con y sin audio. Nunca ejecuta `generate create`.
- Guarda ~/.starseed/produccion/higgsfield/catalogo.json y deja el anterior en
  catalogo_anterior.json. Semilla de arranque: cotizaciones-2026-11-29.json.
- Detecta modelo nuevo, retirado o precio cambiado.
- Sugiere por proyecto/escena el modelo que conviene, con su motivo (calidad,
  coste por segundo, start/end frame, audio, duración) y el ahorro frente al
  actual; el bloque va a la síntesis diaria («Modelos y créditos») y al Mando.
- Las pruebas inyectan un lanzador falso: sin red y sin gastar créditos.
"""
from __future__ import annotations

import json
import subprocess
from datetime import datetime
from pathlib import Path
from typing import Any, Callable, Dict, List, Optional, Tuple

HOME = Path.home()
DIR = HOME / ".starseed" / "produccion" / "higgsfield"
CATEGORIAS = ("video", "image", "audio", "3d")
DURACION_ESTANDAR_S = 5
RESOLUCIONES_ESTANDAR = ("720p", "1080p")
VERSION = "2.0.0"

# Calidad de referencia (0-10) cuando el CLI no la publica: ordena calidad/coste.
CALIDAD_CONOCIDA = {
    "magi_2": 9.0, "cinema_studio_4_0": 10.0, "cinema_studio_3_0": 9.0,
    "seedance_2_0": 8.0, "seedance_2_5": 9.0, "seedance_2_0_mini": 5.0,
    "grok_video_1_5_lite": 5.0, "grok_lite": 5.0, "flux_3_video": 8.0,
    "minimax_h3_max": 8.0, "hunyuan_3d": 7.0, "flux_image": 7.0, "eleven_v3": 8.0,
}

Lanzar = Callable[[List[str]], Dict[str, Any]]


# ---------------------------------------------------------------------------
# Utilidades de datos
# ---------------------------------------------------------------------------

def _leer_json(ruta: Path, defecto: Any = None) -> Any:
    """Leer JSON; devolver el defecto si no existe o está corrupto."""
    try:
        with open(ruta, "r", encoding="utf-8") as f:
            return json.load(f)
    except (FileNotFoundError, json.JSONDecodeError, OSError):
        return defecto


def _escribir_json(ruta: Path, datos: Any) -> None:
    """Escribir JSON creando el directorio padre."""
    ruta.parent.mkdir(parents=True, exist_ok=True)
    with open(ruta, "w", encoding="utf-8") as f:
        json.dump(datos, f, indent=2, ensure_ascii=False)


def _escribir_texto(ruta: Path, texto: str) -> None:
    """Escribir texto plano en UTF-8 creando el directorio padre."""
    ruta.parent.mkdir(parents=True, exist_ok=True)
    ruta.write_text(texto + "\n", encoding="utf-8")


def _primero(datos: Dict[str, Any], claves: Tuple[str, ...], defecto: Any = None) -> Any:
    """Primer valor presente (aunque sea False o 0) de una lista de claves."""
    for clave in claves:
        if clave in datos and datos[clave] is not None:
            return datos[clave]
    return defecto


def _num(valor: Any, defecto: Optional[float]) -> Optional[float]:
    """Convertir a número sin romper con textos vacíos."""
    try:
        return float(valor)
    except (TypeError, ValueError):
        return defecto


def _slug(texto: Any) -> str:
    """Normalizar un id o nombre para buscar en la tabla de calidad."""
    limpio = "".join(c.lower() if c.isalnum() else "_" for c in str(texto or ""))
    return "_".join(parte for parte in limpio.split("_") if parte)


# ---------------------------------------------------------------------------
# Modelos: normalización y configuraciones estándar
# ---------------------------------------------------------------------------

def _lista_modelos(datos: Any) -> List[Dict[str, Any]]:
    """Sacar la lista de modelos de las formas habituales del CLI."""
    if isinstance(datos, list):
        return [m for m in datos if isinstance(m, dict)]
    if isinstance(datos, dict):
        for clave in ("models", "data", "items", "resultados", "modelos"):
            valor = datos.get(clave)
            if isinstance(valor, list):
                return [m for m in valor if isinstance(m, dict)]
        sueltos = [v for v in datos.values() if isinstance(v, dict)]
        if sueltos:
            return sueltos
    return []


def _categoria_canonica(categoria: Any) -> str:
    """Mapear nombres del CLI (image, imagen, 3D) a las claves del catálogo."""
    clave = _slug(categoria)
    if clave in ("imagen", "image", "images", "imagenes"):
        return "image"
    if clave in ("video", "videos", "vídeo", "vídeos"):
        return "video"
    if clave in ("audio", "audios", "voz", "voice"):
        return "audio"
    if clave in ("3d", "3_d", "tres_d"):
        return "3d"
    return clave or "video"


def normalizar_modelos(datos: Any, categoria: str) -> List[Dict[str, Any]]:
    """Normalizar la salida de `model list --json` a entradas del catálogo."""
    salida: List[Dict[str, Any]] = []
    for bruto in _lista_modelos(datos):
        modelo_id = _primero(bruto, ("id", "slug", "model", "modelo", "name"))
        if not modelo_id:
            continue
        resoluciones = _primero(bruto, ("resoluciones", "resolutions", "res"), [])
        if isinstance(resoluciones, str):
            resoluciones = [resoluciones]
        resoluciones = [str(r) for r in resoluciones if r]
        salida.append({
            "id": str(modelo_id),
            "nombre": str(_primero(bruto, ("nombre", "name", "title", "modelo"), modelo_id)),
            "categoria": _categoria_canonica(_primero(bruto, ("categoria", "category", "type", "kind"), categoria)),
            "resoluciones": resoluciones,
            "audio": bool(_primero(bruto, ("audio", "supports_audio", "con_audio"), False)),
            "start_image": bool(_primero(bruto, ("start_image", "start_frame", "supports_start_image"), False)),
            "end_image": bool(_primero(bruto, ("end_image", "end_frame", "supports_end_image"), False)),
            "duracion_max_s": _num(_primero(bruto, ("duracion_max_s", "max_duration", "duracion_max")), None),
            "calidad": _num(bruto.get("calidad"), None),
            "cotizaciones": [c for c in (bruto.get("cotizaciones") or []) if isinstance(c, dict)],
        })
    return salida


def configuraciones_estandar(modelo: Dict[str, Any]) -> List[Dict[str, Any]]:
    """5 s en 720p/1080p disponibles; con y sin audio si el modelo lo soporta."""
    resoluciones = [r for r in (modelo.get("resoluciones") or []) if r in RESOLUCIONES_ESTANDAR]
    configuraciones: List[Dict[str, Any]] = []
    for resolucion in resoluciones:
        configuraciones.append({"duracion_s": DURACION_ESTANDAR_S, "resolucion": resolucion, "audio": False})
        if modelo.get("audio"):
            configuraciones.append({"duracion_s": DURACION_ESTANDAR_S, "resolucion": resolucion, "audio": True})
    return configuraciones


# ---------------------------------------------------------------------------
# CLI que no gasta créditos: model list y generate cost
# ---------------------------------------------------------------------------

def _lanzar(argv: List[str]) -> Dict[str, Any]:
    """Ejecutar el CLI real; nunca pasa por `generate create`."""
    proceso = subprocess.run(argv, capture_output=True, text=True, stdin=subprocess.DEVNULL)
    return {"codigo": proceso.returncode, "stdout": proceso.stdout, "stderr": proceso.stderr}


def _json_salida(resultado: Dict[str, Any]) -> Any:
    """Leer el JSON de stdout; devolver {} si no lo hay."""
    try:
        return json.loads(resultado.get("stdout") or "{}")
    except (TypeError, ValueError):
        return {}


def _argv_model_list(categoria: str) -> List[str]:
    """Orden inocua que lista modelos de una categoría."""
    return ["higgsfield", "model", "list", "--json", "--type", categoria]


def _argv_generate_cost(modelo_id: str, config: Dict[str, Any]) -> List[str]:
    """Orden inocua que cotiza una configuración; jamás genera."""
    argv = ["higgsfield", "generate", "cost", modelo_id,
            "--duration", str(config["duracion_s"]),
            "--resolution", config["resolucion"], "--json"]
    argv.append("--generate-audio" if config.get("audio") else "--no-audio")
    return argv


def _creditos(resultado: Dict[str, Any]) -> Optional[float]:
    """Sacar los créditos cotizados de las claves habituales del CLI."""
    dato = _json_salida(resultado)
    if not isinstance(dato, dict):
        return None
    for clave in ("credits", "creditos", "cost", "price", "creditos_estimados"):
        if clave in dato:
            return _num(dato[clave], None)
    return None


def cotizar_modelo(modelo: Dict[str, Any], lanzar: Lanzar) -> Dict[str, Any]:
    """Cotizar con `generate cost` las configuraciones estándar del modelo."""
    cotizado = dict(modelo)
    cotizaciones: List[Dict[str, Any]] = []
    for config in configuraciones_estandar(modelo):
        resultado = lanzar(_argv_generate_cost(str(modelo["id"]), config))
        if resultado.get("codigo") != 0:
            continue
        creditos = _creditos(resultado)
        if creditos is None:
            continue
        cotizaciones.append({**config, "creditos": creditos,
                             "por_segundo": round(creditos / config["duracion_s"], 4)})
    cotizado["cotizaciones"] = cotizaciones
    return cotizado
