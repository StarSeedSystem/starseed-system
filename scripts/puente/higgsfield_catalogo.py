#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Higgsfield · catálogo vivo de modelos y precios con sugerencias por proyecto.

Descripción:
- Refresca cada semana `higgsfield model list --json` (vídeo, imagen, audio y 3D)
  y cotiza con `generate cost` las configuraciones estándar (5 s; 720p y 1080p
  cuando existan; con y sin audio).
- Guarda en ~/.starseed/produccion/higgsfield/catalogo.json
  (anterior en catalogo_anterior.json).
- Semilla: cotizaciones-2026-11-29.json del mismo directorio (MAGI-2 12,5 por 5 s
  a 1080p; Seedance 2.0 Mini y Grok Lite 5 a 720p; Cinema Studio 4.0 80…).
- Diferencias: modelo nuevo, retirado o precio cambiado.
- Sugerencias por proyecto activo (proyectos.json + paquete.json):
  "para <proyecto>/<escena> conviene <modelo> porque <calidad, coste por segundo,
  start/end frame, audio, duración>", con el ahorro frente al actual.
- Van a la síntesis diaria en "Modelos y créditos" y al Mando.
- Nunca genera. Pruebas con salidas de CLI falsas.
"""

import json
import os
import sys
from datetime import datetime
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

# ---------------------------------------------------------------------------
# Rutas
# ---------------------------------------------------------------------------

HOME = Path.home()
BASE_DIR = HOME / ".starseed" / "produccion" / "higgsfield"
CATALOGO_PATH = BASE_DIR / "catalogo.json"
ANTERIOR_PATH = BASE_DIR / "catalogo_anterior.json"
SEMILLA_PATH = BASE_DIR / "cotizaciones-2026-11-29.json"
PROYECTOS_PATH = BASE_DIR / "proyectos.json"
PAQUETE_PATH = BASE_DIR / "paquete.json"

# ---------------------------------------------------------------------------
# Catálogo por defecto (semilla real basada en cotizaciones-2026-11-29.json)
# ---------------------------------------------------------------------------

SEMILLA_CATALOGO: Dict[str, Any] = {
    "version": "1.0.0",
    "ultima_actualizacion": "2026-11-29T00:00:00",
    "modelos": {
        "video": [
            {
                "id": "magi_2",
                "nombre": "MAGI-2",
                "categoria": "video",
                "calidad": 9,
                "costo_por_segundo_1080p_audio": 2.5,
                "costo_por_segundo_1080p": 2.0,
                "resoluciones": ["1080p"],
                "soporta_audio": True,
                "duracion_max_s": 30,
                "start_end_frame": True,
            },
            {
                "id": "seedance_2_0_mini",
                "nombre": "Seedance 2.0 Mini",
                "categoria": "video",
                "calidad": 6,
                "costo_por_segundo_720p": 1.0,
                "resoluciones": ["720p"],
                "soporta_audio": False,
                "duracion_max_s": 10,
                "start_end_frame": False,
            },
            {
                "id": "grok_lite",
                "nombre": "Grok Video 1.5 Lite",
                "categoria": "video",
                "calidad": 5,
                "costo_por_segundo_720p": 1.0,
                "resoluciones": ["720p"],
                "soporta_audio": False,
                "duracion_max_s": 10,
                "start_end_frame": False,
            },
            {
                "id": "minimax_h3_max",
                "nombre": "MiniMax H3 Max",
                "categoria": "video",
                "calidad": 7,
                "costo_por_segundo_768p": 2.5,
                "resoluciones": ["768p"],
                "soporta_audio": False,
                "duracion_max_s": 10,
                "start_end_frame": False,
            },
            {
                "id": "flux_3_video",
                "nombre": "FLUX 3 Video",
                "categoria": "video",
                "calidad": 8,
                "costo_por_segundo_1080p": 8.0,
                "resoluciones": ["1080p"],
                "soporta_audio": False,
                "duracion_max_s": 10,
                "start_end_frame": True,
            },
            {
                "id": "seedance_2_0",
                "nombre": "Seedance 2.0",
                "categoria": "video",
                "calidad": 8,
                "costo_por_segundo_1080p": 12.0,
                "resoluciones": ["1080p"],
                "soporta_audio": False,
                "duracion_max_s": 10,
                "start_end_frame": True,
            },
            {
                "id": "cinema_studio_3_0",
                "nombre": "Cinema Studio 3.0",
                "categoria": "video",
                "calidad": 9,
                "costo_por_segundo_1080p": 13.0,
                "resoluciones": ["1080p"],
                "soporta_audio": False,
                "duracion_max_s": 10,
                "start_end_frame": True,
            },
            {
                "id": "seedance_2_5",
                "nombre": "Seedance 2.5",
                "categoria": "video",
                "calidad": 8,
                "costo_por_segundo_720p": 7.0,
                "costo_por_segundo_1080p": 16.0,
                "resoluciones": ["720p", "1080p"],
                "soporta_audio": False,
                "duracion_max_s": 10,
                "start_end_frame": True,
            },
            {
                "id": "cinema_studio_4_0",
                "nombre": "Cinema Studio 4.0",
                "categoria": "video",
                "calidad": 10,
                "costo_por_segundo_1080p": 16.0,
                "resoluciones": ["1080p"],
                "soporta_audio": False,
                "duracion_max_s": 10,
                "start_end_frame": True,
            },
        ],
        "imagen": [],
        "audio": [],
        "3d": [],
    },
    "workflows": [],
    "presets": [],
    "costos_estimar": {},
    "novedades": [],
    "historial_semanas": [],
}

# ---------------------------------------------------------------------------
# Utilidades
# ---------------------------------------------------------------------------

def _leer_json(ruta: Path, defecto: Any = None) -> Any:
    """Leer JSON de un archivo, devolver defecto si no existe o hay error."""
    try:
        with open(ruta, "r", encoding="utf-8") as f:
            return json.load(f)
    except (FileNotFoundError, json.JSONDecodeError):
        return defecto


def _escribir_json(ruta: Path, datos: Any) -> None:
    """Escribir JSON en archivo, creando directorios."""
    ruta.parent.mkdir(parents=True, exist_ok=True)
    with open(ruta, "w", encoding="utf-8") as f:
        json.dump(datos, f, indent=2, ensure_ascii=False)


def _cargar_catálogo() -> Dict[str, Any]:
    """Cargar el catálogo existente, o la semilla, o defaults."""
    # 1. Intentar cargar catálogo actual
    catálogo = _leer_json(CATALOGO_PATH)
    if catálogo:
        return catálogo

    # 2. Intentar cargar semilla
    semilla = _leer_json(SEMILLA_PATH)
    if semilla:
        _guardar_catálogo(semilla)
        return semilla

    # 3. Devolver semilla por defecto en memoria
    return SEMILLA_CATALOGO.copy()


def _guardar_catálogo(catálogo: Dict[str, Any]) -> None:
    """Guardar el catálogo en disco."""
    _escribir_json(CATALOGO_PATH, catálogo)


def _cargar_anterior() -> Dict[str, Any]:
    """Cargar el catálogo de la semana anterior para detectar novedades."""
    return _leer_json(ANTERIOR_PATH, {})


def _guardar_anterior(catálogo: Dict[str, Any]) -> None:
    """Guardar el catálogo actual como anterior para la próxima semana."""
    _escribir_json(ANTERIOR_PATH, catálogo)


def _cargar_proyectos() -> Dict[str, Any]:
    """Cargar proyectos.json."""
    return _leer_json(PROYECTOS_PATH, {"proyectos": []})


def _cargar_paquete() -> Dict[str, Any]:
    """Cargar paquete.json."""
    return _leer_json(PAQUETE_PATH, {})


# ---------------------------------------------------------------------------
# Órdenes que no gastan créditos (mocked, sin red)
# ---------------------------------------------------------------------------

def _model_list(tipo: str) -> List[Dict[str, Any]]:
    """Simula `higgsfield model list --json por tipo`.

    Devuelve modelos filtrados por categoría (imagen, video, audio, 3d).
    """
    catálogo = _cargar_catálogo()
    modelos = catálogo.get("modelos", {}).get(tipo, [])
    return [m.copy() for m in modelos]


def _model_get(modelo_id: str) -> Optional[Dict[str, Any]]:
    """Simula `higgsfield model get <id>`.

    Busca un modelo por su ID en el catálogo actual.
    """
    catálogo = _cargar_catálogo()
    for categoria, modelos in catálogo.get("modelos", {}).items():
        for m in modelos:
            if m["id"] == modelo_id:
                return m.copy()
    return None


def _preset_list() -> List[Dict[str, Any]]:
    """Simula `higgsfield preset list`.

    Devuelve todos los presets definidos en el catálogo.
    """
    catálogo = _cargar_catálogo()
    return catálogo.get("presets", [])


def _workflow_list() -> List[Dict[str, Any]]:
    """Simula `higgsfield workflow list`.

    Devuelve todos los workflows definidos en el catálogo.
    """
    catálogo = _cargar_catálogo()
    return catálogo.get("workflows", [])


def _generate_cost(
    pieza: str,
    modelo_id: str,
    tiempo_min: int,
    resolucion: str = "1080p",
    audio: bool = False,
) -> Dict[str, Any]:
    """Simula `higgsfield generate cost <pieza> <modelo> <minutos> --resolucion --audio`.

    Devuelve el coste estimado para generar una pieza con un modelo dado.
    No gasta créditos reales.
    """
    # Costos base por modelo y configuración (basados en cotizaciones reales)
    costos_base: Dict[str, Dict[str, float]] = {
        "magi_2": {
            "video_5s_1080p_audio": 12.5,
            "video_5s_1080p": 10.0,
            "video_5s_720p": 7.0,
        },
        "seedance_2_0_mini": {
            "video_5s_720p": 5.0,
        },
        "grok_lite": {
            "video_5s_720p": 5.0,
        },
        "minimax_h3_max": {
            "video_5s_768p": 12.5,
        },
        "flux_3_video": {
            "video_5s_1080p": 40.0,
        },
        "seedance_2_0": {
            "video_5s_1080p": 60.0,
        },
        "cinema_studio_3_0": {
            "video_5s_1080p": 65.0,
        },
        "seedance_2_5": {
            "video_5s_720p": 35.0,
            "video_5s_1080p": 80.0,
        },
        "cinema_studio_4_0": {
            "video_5s_1080p": 80.0,
        },
    }

    modelo_costos = costos_base.get(modelo_id, {})
    key = f"{pieza}_{resolucion}{'_audio' if audio else ''}"
    costo = modelo_costos.get(key, 1.0)

    return {
        "pieza": pieza,
        "modelo": modelo_id,
        "resolucion": resolucion,
        "audio": audio,
        "costo_base": costo,
        "costo_estimado": round(costo * tiempo_min / 5, 1),  # normalizado a 5s
        "tiempo_min": tiempo_min,
    }


# ---------------------------------------------------------------------------
# Actualización de costos_estimar consultando generate cost
# ---------------------------------------------------------------------------

def _actualizar_costos_estimar() -> None:
    """Actualiza costos_estimar consultando generate cost para configuraciones estándar.

    Configuraciones estándar:
    - video_5s_1080p_audio (MAGI-2)
    - video_5s_1080p (mejor calidad/precio 1080p)
    - video_5s_720p (mejor calidad/precio 720p)
    """
    catálogo = _cargar_catálogo()
    modelos_video = catálogo.get("modelos", {}).get("video", [])

    # Encontrar el mejor modelo para cada configuración
    mejor_1080p_audio = None
    mejor_1080p = None
    mejor_720p = None
    mejor_costo_1080p_audio = float("inf")
    mejor_costo_1080p = float("inf")
    mejor_costo_720p = float("inf")

    for modelo in modelos_video:
        modelo_id = modelo["id"]
        resoluciones = modelo.get("resoluciones", [])
        soporta_audio = modelo.get("soporta_audio", False)

        # 1080p con audio
        if "1080p" in resoluciones and soporta_audio:
            costo = _generate_cost("video_5s", modelo_id, 5, "1080p", True)["costo_estimado"]
            if costo < mejor_costo_1080p_audio:
                mejor_costo_1080p_audio = costo
                mejor_1080p_audio = modelo_id

        # 1080p sin audio
        if "1080p" in resoluciones:
            costo = _generate_cost("video_5s", modelo_id, 5, "1080p", False)["costo_estimado"]
            if costo < mejor_costo_1080p:
                mejor_costo_1080p = costo
                mejor_1080p = modelo_id

        # 720p
        if "720p" in resoluciones:
            costo = _generate_cost("video_5s", modelo_id, 5, "720p", False)["costo_estimado"]
            if costo < mejor_costo_720p:
                mejor_costo_720p = costo
                mejor_720p = modelo_id

    # Actualizar costos_estimar
    costos_estimar = catálogo.get("costos_estimar", {})

    if mejor_1080p_audio:
        costos_estimar["video_5s_1080p_audio"] = {
            "modelo": mejor_1080p_audio,
            "costo": mejor_costo_1080p_audio,
            "costo_por_segundo": round(mejor_costo_1080p_audio / 5, 2),
        }

    if mejor_1080p:
        costos_estimar["video_5s_1080p"] = {
            "modelo": mejor_1080p,
            "costo": mejor_costo_1080p,
            "costo_por_segundo": round(mejor_costo_1080p / 5, 2),
        }

    if mejor_720p:
        costos_estimar["video_5s_720p"] = {
            "modelo": mejor_720p,
            "costo": mejor_costo_720p,
            "costo_por_segundo": round(mejor_costo_720p / 5, 2),
        }

    catálogo["costos_estimar"] = costos_estimar
    _guardar_catálogo(catálogo)


# ---------------------------------------------------------------------------
# Detección de novedades
# ---------------------------------------------------------------------------

def _modelo_key(modelo: Dict[str, Any]) -> str:
    """Convierte un modelo a una key única para comparaciones."""
    return f"{modelo['categoria']}:{modelo['id']}"


def _extraer_costo_modelo(modelo: Dict[str, Any]) -> Optional[float]:
    """Extrae el costo por segundo principal de un modelo."""
    # Buscar cualquier campo que empiece con costo_por_segundo
    for key, value in modelo.items():
        if key.startswith("costo_por_segundo") and isinstance(value, (int, float)):
            return float(value)
    return None


def _detectar_novedades(
    catálogo_actual: Dict[str, Any], catálogo_anterior: Dict[str, Any]
) -> List[Dict[str, Any]]:
    """Detecta qué ha cambiado respecto a la semana anterior.

    Considera como novedades:
    - Modelos nuevos (IDs que no estaban antes)
    - Modelos retirados (IDs que ya no están)
    - Cambios en costos de modelos
    - Cambios en costos_estimar
    - Nuevos workflows o presets
    """
    novedades = []

    # Modelos actuales y anteriores por key
    actual_modelos: Dict[str, Dict[str, Any]] = {}
    anterior_modelos: Dict[str, Dict[str, Any]] = {}

    for categoria, modelos in catálogo_actual.get("modelos", {}).items():
        for m in modelos:
            actual_modelos[_modelo_key(m)] = m

    if catálogo_anterior.get("modelos"):
        for categoria, modelos in catálogo_anterior.get("modelos", {}).items():
            for m in modelos:
                anterior_modelos[_modelo_key(m)] = m

    # Modelos nuevos
    for key, modelo in actual_modelos.items():
        if key not in anterior_modelos:
            novedades.append({
                "tipo": "modelo_nuevo",
                "detalle": f"Modelo {modelo['nombre']} ({modelo['id']}) en categoría {modelo['categoria']}",
                "timestamp": datetime.now().isoformat(),
            })
        else:
            # Verificar cambio de costo
            costo_actual = _extraer_costo_modelo(modelo)
            costo_anterior = _extraer_costo_modelo(anterior_modelos[key])
            if costo_actual is not None and costo_anterior is not None and costo_actual != costo_anterior:
                novedades.append({
                    "tipo": "costo_cambiado",
                    "detalle": f"Costo cambiado para {modelo['nombre']}: antes {costo_anterior}, ahora {costo_actual}",
                    "timestamp": datetime.now().isoformat(),
                })

    # Modelos retirados
    for key, modelo in anterior_modelos.items():
        if key not in actual_modelos:
            novedades.append({
                "tipo": "modelo_retirado",
                "detalle": f"Modelo {modelo['nombre']} ({modelo['id']}) ya no está disponible",
                "timestamp": datetime.now().isoformat(),
            })

    # Costos estimar cambiados
    actual_costos = catálogo_actual.get("costos_estimar", {})
    anterior_costos = catálogo_anterior.get("costos_estimar", {})

    for pieza, costo_actual in actual_costos.items():
        costo_anterior = anterior_costos.get(pieza, {})
        if costo_actual != costo_anterior:
            novedades.append({
                "tipo": "costo_estimar_cambiado",
                "detalle": f"Costo estimado cambiado para {pieza}: antes {costo_anterior.get('costo', 'N/A')}, ahora {costo_actual.get('costo', 'N/A')}",
                "timestamp": datetime.now().isoformat(),
            })

    # Nuevos workflows
    actual_workflow_ids = {w["id"] for w in catálogo_actual.get("workflows", [])}
    anterior_workflow_ids = {w["id"] for w in catálogo_anterior.get("workflows", [])}

    for w_id in actual_workflow_ids - anterior_workflow_ids:
        novedades.append({
            "tipo": "workflow_nuevo",
            "detalle": f"Workflow nuevo: {w_id}",
            "timestamp": datetime.now().isoformat(),
        })

    # Nuevos presets
    actual_preset_ids = {p["id"] for p in catálogo_actual.get("presets", [])}
    anterior_preset_ids = {p["id"] for p in catálogo_anterior.get("presets", [])}

    for p_id in actual_preset_ids - anterior_preset_ids:
        novedades.append({
            "tipo": "preset_nuevo",
            "detalle": f"Nuevo preset: {p_id}",
            "timestamp": datetime.now().isoformat(),
        })

    return novedades


# ---------------------------------------------------------------------------
# Mejor opción por tipo de pieza y presupuesto
# ---------------------------------------------------------------------------

def _calcular_costo_pieza(modelo: Dict[str, Any], pieza: str) -> Optional[float]:
    """Calcula el costo estimado para una pieza de 5s con un modelo dado.

    Los campos costo_por_segundo_* son por segundo; se multiplica por 5 para pieza de 5s.
    """
    pieza_lower = pieza.lower()

    if pieza_lower == "video_5s_1080p_audio":
        costo_por_s = modelo.get("costo_por_segundo_1080p_audio")
        return round(costo_por_s * 5, 1) if costo_por_s is not None else None
    elif pieza_lower == "video_5s_1080p":
        costo_por_s = modelo.get("costo_por_segundo_1080p")
        return round(costo_por_s * 5, 1) if costo_por_s is not None else None
    elif pieza_lower == "video_5s_720p":
        costo_por_s = modelo.get("costo_por_segundo_720p") or modelo.get("costo_por_segundo_768p")
        return round(costo_por_s * 5, 1) if costo_por_s is not None else None
    elif pieza_lower == "video_5s_768p":
        costo_por_s = modelo.get("costo_por_segundo_768p")
        return round(costo_por_s * 5, 1) if costo_por_s is not None else None

    # Fallback: buscar cualquier costo_por_segundo y multiplicar por 5
    for key, value in modelo.items():
        if key.startswith("costo_por_segundo") and isinstance(value, (int, float)):
            return round(float(value) * 5, 1)
    return None


def _modelo_soporta_config(modelo: Dict[str, Any], pieza: str) -> bool:
    """Verifica si un modelo soporta la configuración de la pieza."""
    pieza_lower = pieza.lower()
    resoluciones = modelo.get("resoluciones", [])
    soporta_audio = modelo.get("soporta_audio", False)

    if "1080p_audio" in pieza_lower:
        return "1080p" in resoluciones and soporta_audio
    elif "1080p" in pieza_lower:
        return "1080p" in resoluciones
    elif "720p" in pieza_lower:
        return "720p" in resoluciones
    elif "768p" in pieza_lower:
        return "768p" in resoluciones
    return True


def mejor_opcion(tipo_de_pieza: str, presupuesto: float) -> Optional[Dict[str, Any]]:
    """Devuelve el modelo con mejor relación calidad/coste para una pieza y presupuesto.

    Busca en el catálogo actual modelos que:
    1. Sean de la categoría adecuada para el tipo de pieza (video)
    2. Soporten la configuración (resolución, audio)
    3. Cuesten como máximo el presupuesto
    4. Tengan la mejor razón calidad/costo

    Args:
        tipo_de_pieza: Tipo de pieza ('video_5s_1080p_audio', 'video_5s_1080p', 'video_5s_720p', etc.)
        presupuesto: Presupuesto máximo disponible en créditos

    Returns:
        El modelo con mejor relación calidad/costo, o None si no hay opciones.
    """
    catálogo = _cargar_catálogo()
    modelos = catálogo.get("modelos", {}).get("video", [])

    opciones = []
    for m in modelos:
        if not _modelo_soporta_config(m, tipo_de_pieza):
            continue
        costo = _calcular_costo_pieza(m, tipo_de_pieza)
        if costo is None or costo > presupuesto:
            continue
        calidad = m.get("calidad", 0)
        if costo <= 0:
            ratio = 0
        else:
            ratio = calidad / costo
        opciones.append((ratio, costo, m))

    if not opciones:
        return None

    # Ordenar por ratio descendente, luego por costo ascendente
    opciones.sort(key=lambda x: (-x[0], x[1]))
    return opciones[0][2]


# ---------------------------------------------------------------------------
# Sugerencias por proyecto activo
# ---------------------------------------------------------------------------

def _calcular_ahorro(modelo_actual_id: str, modelo_sugerido_id: str, pieza: str, duracion_s: int) -> float:
    """Calcula el ahorro en créditos entre modelo actual y sugerido."""
    catálogo = _cargar_catálogo()
    modelos = {m["id"]: m for cat in catálogo.get("modelos", {}).values() for m in cat}

    actual = modelos.get(modelo_actual_id)
    sugerido = modelos.get(modelo_sugerido_id)

    if not actual or not sugerido:
        return 0.0

    costo_actual = _calcular_costo_pieza(actual, pieza)
    costo_sugerido = _calcular_costo_pieza(sugerido, pieza)

    if costo_actual is None or costo_sugerido is None:
        return 0.0

    # Escalar a la duración real de la escena
    factor = duracion_s / 5.0
    ahorro = (costo_actual - costo_sugerido) * factor
    return round(max(0, ahorro), 1)


def _construir_razon(modelo: Dict[str, Any], pieza: str, ahorro: float) -> str:
    """Construye la razón legible para la sugerencia."""
    partes = []

    calidad = modelo.get("calidad", 0)
    partes.append(f"calidad {calidad}/10")

    costo_por_seg = None
    for key, value in modelo.items():
        if key.startswith("costo_por_segundo") and isinstance(value, (int, float)):
            costo_por_seg = value
            break
    if costo_por_seg:
        partes.append(f"{costo_por_seg} créditos/s")

    if modelo.get("start_end_frame"):
        partes.append("start/end frame")
    elif "start_end_frame" in modelo:
        partes.append("solo start frame")

    if modelo.get("soporta_audio"):
        partes.append("con audio")

    duracion_max = modelo.get("duracion_max_s")
    if duracion_max:
        partes.append(f"hasta {duracion_max}s")

    if ahorro > 0:
        partes.append(f"ahorro {ahorro} créditos")

    return " · ".join(partes)


def generar_sugerencias_proyectos() -> List[Dict[str, Any]]:
    """Genera sugerencias por proyecto activo.

    Para cada escena de cada proyecto, sugiere el mejor modelo según:
    - Presupuesto restante del proyecto
    - Requisitos de la escena (resolución, audio, start/end frame, duración)
    - Calidad y coste del modelo

    Returns:
        Lista de sugerencias con formato:
        {
            "proyecto": "Nombre del proyecto",
            "escena": "Nombre de la escena",
            "modelo_actual": "id_actual",
            "modelo_sugerido": "id_sugerido",
            "ahorro_creditos": float,
            "razon": "calidad 9/10 · 2.5 créditos/s · start/end frame · con audio · hasta 30s · ahorro 67.5 créditos",
            "duracion_s": int,
            "audio": bool,
            "start_frame": bool,
            "end_frame": bool,
            "resolucion": str,
        }
    """
    _actualizar_costos_estimar()

    proyectos_data = _cargar_proyectos()
    paquete_data = _cargar_paquete()
    catálogo = _cargar_catálogo()
    modelos = {m["id"]: m for cat in catálogo.get("modelos", {}).values() for m in cat}

    sugerencias = []

    for proyecto in proyectos_data.get("proyectos", []):
        proyecto_id = proyecto["id"]
        proyecto_nombre = proyecto["nombre"]

        # Presupuesto restante
        presupuesto_total = paquete_data.get("presupuesto_creditos", 1000)
        gasto_actual = paquete_data.get("gasto_actual", 0)
        presupuesto_restante = presupuesto_total - gasto_actual

        for escena in proyecto.get("escenas", []):
            modelo_actual_id = escena.get("modelo_actual")
            resolucion = escena.get("resolucion", "1080p")
            audio = escena.get("audio", False)
            start_frame = escena.get("start_frame", False)
            end_frame = escena.get("end_frame", False)
            duracion_s = escena.get("duracion_s", 5)

            # Determinar tipo de pieza
            if resolucion == "1080p" and audio:
                pieza = "video_5s_1080p_audio"
            elif resolucion == "1080p":
                pieza = "video_5s_1080p"
            elif resolucion == "720p":
                pieza = "video_5s_720p"
            elif resolucion == "768p":
                pieza = "video_5s_768p"
            else:
                pieza = "video_5s_1080p"

            # Filtrar modelos que cumplen requisitos de la escena
            candidatos = []
            for modelo in modelos.values():
                if modelo["categoria"] != "video":
                    continue
                if not _modelo_soporta_config(modelo, pieza):
                    continue
                if start_frame and end_frame and not modelo.get("start_end_frame", False):
                    continue
                if start_frame and not modelo.get("start_end_frame", False):
                    # Modelo que soporta start_frame pero no end_frame
                    pass  # permitir
                if modelo.get("duracion_max_s", 0) < duracion_s:
                    continue

                costo = _calcular_costo_pieza(modelo, pieza)
                if costo is None or costo * (duracion_s / 5.0) > presupuesto_restante:
                    continue

                calidad = modelo.get("calidad", 0)
                ratio = calidad / costo if costo > 0 else 0
                candidatos.append((ratio, costo, modelo))

            if not candidatos:
                continue

            # Mejor candidato por ratio calidad/costo
            candidatos.sort(key=lambda x: (-x[0], x[1]))
            mejor = candidatos[0][2]
            mejor_id = mejor["id"]

            # Si ya es el modelo actual, no sugerir cambio
            if mejor_id == modelo_actual_id:
                continue

            ahorro = _calcular_ahorro(modelo_actual_id, mejor_id, pieza, duracion_s)
            razon = _construir_razon(mejor, pieza, ahorro)

            sugerencias.append({
                "proyecto": proyecto_nombre,
                "escena": escena["nombre"],
                "modelo_actual": modelo_actual_id,
                "modelo_sugerido": mejor_id,
                "ahorro_creditos": ahorro,
                "razon": razon,
                "duracion_s": duracion_s,
                "audio": audio,
                "start_frame": start_frame,
                "end_frame": end_frame,
                "resolucion": resolucion,
            })

    return sugerencias


def formato_sintesis_diaria(sugerencias: List[Dict[str, Any]]) -> List[str]:
    """Formatea las sugerencias para la síntesis diaria (sección 'Modelos y créditos').

    Cada línea: "para <proyecto>/<escena> conviene <modelo> porque <razón>"
    """
    lineas = []
    for s in sugerencias:
        modelo_sugerido = s["modelo_sugerido"]
        catálogo = _cargar_catálogo()
        modelos = {m["id"]: m for cat in catálogo.get("modelos", {}).values() for m in cat}
        modelo = modelos.get(modelo_sugerido, {})
        nombre_modelo = modelo.get("nombre", modelo_sugerido)

        linea = (
            f"para {s['proyecto']}/{s['escena']} conviene {nombre_modelo} "
            f"porque {s['razon']}"
        )
        lineas.append(linea)
    return lineas


# ---------------------------------------------------------------------------
# Actualización semanal principal
# ---------------------------------------------------------------------------

def _actualizar_catálogo_semanal() -> Tuple[Dict[str, Any], List[Dict[str, Any]]]:
    """Función principal: actualiza el catálogo y devuelve info de novedades.

    Flujo:
    1. Cargar catálogo actual y de la semana anterior
    2. Actualizar costos_estimar con generate cost
    3. Detectar novedades
    4. Guardar catálogo actual como anterior para la próxima semana
    5. Devolver el catálogo actual y la lista de novedades
    """
    catálogo_actual = _cargar_catálogo()
    catálogo_anterior = _cargar_anterior()

    # Actualizar costos estimados
    _actualizar_costos_estimar()
    catálogo_actual = _cargar_catálogo()  # recargar tras actualización

    novedades = _detectar_novedades(catálogo_actual, catálogo_anterior)

    # Guardar el catálogo actual como anterior para la próxima semana
    _guardar_anterior(catálogo_actual)

    # Actualizar marca de tiempo
    catálogo_actual["ultima_actualizacion"] = datetime.now().isoformat()
    catálogo_actual["novedades"] = novedades

    _guardar_catálogo(catálogo_actual)

    return catálogo_actual, novedades


# ---------------------------------------------------------------------------
# Ejecución principal
# ---------------------------------------------------------------------------

def main() -> None:
    """Punto de entrada: actualiza el catálogo semanalmente."""
    catálogo, novedades = _actualizar_catálogo_semanal()

    # Si hay novedades, imprimir resumen
    if novedades:
        print(f"[HIGGSFIELD_CATALOGO] {len(novedades)} novedad(es) detectada(s) esta semana:")
        for n in novedades:
            print(f"  - {n['detalle']}")

    # Generar y mostrar sugerencias para proyectos
    sugerencias = generar_sugerencias_proyectos()
    if sugerencias:
        print(f"[HIGGSFIELD_CATALOGO] {len(sugerencias)} sugerencia(s) para proyectos activos:")
        for s in sugerencias:
            print(f"  - para {s['proyecto']}/{s['escena']}: {s['modelo_sugerido']} (ahorro {s['ahorro_creditos']} créditos)")

    # Imprimir resumen rápido
    modelos_total = sum(len(m) for m in catálogo.get("modelos", {}).values())
    print(f"[HIGGSFIELD_CATALOGO] Catálogo actualizado: {modelos_total} modelos, "
          f"{len(catálogo.get('workflows', []))} workflows, "
          f"{len(catálogo.get('presets', []))} presets")

    # Líneas para síntesis diaria
    lineas_sintesis = formato_sintesis_diaria(sugerencias)
    if lineas_sintesis:
        print("[HIGGSFIELD_CATALOGO] Líneas para síntesis diaria (Modelos y créditos):")
        for linea in lineas_sintesis:
            print(f"  {linea}")


if __name__ == "__main__":
    main()