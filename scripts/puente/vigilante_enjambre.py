# -*- coding: utf-8 -*-
"""Funciones puras para la gestión de colas auto del vigilante del enjambre."""

from datetime import datetime
from typing import List, Dict, Any, Set


def nombre_cola_auto_diaria(ahora: datetime | None = None) -> str:
    """Genera el nombre de la cola auto para el día actual (formato YYYYMMDD).

    Un solo archivo por día que se actualiza, en lugar de crear uno nuevo cada vez.
    """
    if ahora is None:
        ahora = datetime.now()
    return f"cola-auto-{ahora.strftime('%Y%m%d')}.json"


def filtrar_tareas_nuevas(
    tareas: List[Dict[str, Any]],
    progreso: Dict[str, Dict[str, Any]],
    colas_existentes: Dict[str, List[Dict[str, Any]]],
) -> List[Dict[str, Any]]:
    """Filtra tareas que ya están en otra cola o tienen estado terminal.

    Estados terminales que no se re-encolan: commit, integrada, sustituida, rechazada.
    """
    ESTADOS_TERMINALES = {"commit", "integrada", "sustituida", "rechazada"}

    # Recopilar IDs de tareas ya en otras colas
    ids_en_otras_colas: Set[str] = set()
    for cola_tareas in colas_existentes.values():
        for t in cola_tareas:
            if isinstance(t, dict) and t.get("id"):
                ids_en_otras_colas.add(str(t["id"]))

    nuevas = []
    for tarea in tareas:
        if not isinstance(tarea, dict) or not tarea.get("id"):
            continue
        tid = str(tarea["id"])

        # Ya está en otra cola
        if tid in ids_en_otras_colas:
            continue

        # Estado terminal en progreso
        estado_info = progreso.get(tid)
        if isinstance(estado_info, dict):
            estado = estado_info.get("estado")
            if estado in ESTADOS_TERMINALES:
                continue

        nuevas.append(tarea)

    return nuevas


def archivar_colas_auto_terminales(olas: str, archivo: str) -> List[str]:
    """Mueve colas-auto cuyas tareas son TODAS terminales a olas/archivo/.

    No borra: mueve (os.replace). Solo afecta a archivos cola-auto-*.json.
    Una cola se mueve si TODAS sus tareas tienen estado terminal en progreso.json.
    """
    import json
    import os

    ESTADOS_TERMINALES = {"commit", "integrada", "sustituida", "rechazada"}

    # Leer progreso.json
    progreso_path = os.path.join(olas, "progreso.json")
    try:
        with open(progreso_path, encoding="utf-8") as f:
            progreso = json.load(f)
    except Exception:
        progreso = {}

    if not isinstance(progreso, dict):
        progreso = {}

    movidas = []

    for nombre in os.listdir(olas):
        if not nombre.startswith("cola-auto-") or not nombre.endswith(".json"):
            continue

        ruta = os.path.join(olas, nombre)
        try:
            with open(ruta, encoding="utf-8") as f:
                data = json.load(f)
        except Exception:
            continue

        tareas = data.get("tareas", data) if isinstance(data, dict) else data
        if not isinstance(tareas, list):
            continue

        # Verificar si TODAS las tareas son terminales
        todas_terminales = True
        for tarea in tareas:
            if not isinstance(tarea, dict) or not tarea.get("id"):
                todas_terminales = False
                break
            tid = str(tarea["id"])
            estado_info = progreso.get(tid)
            if not isinstance(estado_info, dict):
                todas_terminales = False
                break
            estado = estado_info.get("estado")
            if estado not in ESTADOS_TERMINALES:
                todas_terminales = False
                break

        if todas_terminales and tareas:  # Solo mover si hay tareas y todas son terminales
            destino = os.path.join(archivo, nombre)
            try:
                os.makedirs(archivo, exist_ok=True)
                os.replace(ruta, destino)
                movidas.append(nombre)
            except OSError:
                pass

    return movidas
