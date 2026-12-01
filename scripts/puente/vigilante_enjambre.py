#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Funciones puras para colas automáticas: un archivo por día y archivado."""

import json
import os
from datetime import datetime


# Estados que se consideran terminales (el trabajo ya no necesita reencolarse)
ESTADOS_TERMINALES = frozenset({
    "commit",
    "integrada",
    "sustituida",
    "rechazada",
})


def cola_auto_del_dia(fecha: datetime | None = None) -> str:
    """Nombre del archivo de cola automática para un día: cola-auto-YYYYMMDD.json."""
    if fecha is None:
        fecha = datetime.now()
    return f"cola-auto-{fecha.strftime('%Y%m%d')}.json"


def tareas_terminales(progreso: dict) -> set:
    """IDs de tareas cuyo estado en progreso es terminal."""
    if not isinstance(progreso, dict):
        return set()
    terminales = set()
    for tid, estado in progreso.items():
        if isinstance(estado, dict) and estado.get("estado") in ESTADOS_TERMINALES:
            terminales.add(str(tid))
    return terminales


def _leer_cola_auto(olas: str, nombre: str) -> list:
    """Lee una cola-auto del directorio olas; devuelve lista vacía si no existe o error."""
    ruta = os.path.join(olas, nombre)
    try:
        with open(ruta, encoding="utf-8") as f:
            datos = json.load(f)
        return datos if isinstance(datos, list) else []
    except Exception:
        return []


def filtrar_tareas_nuevas(candidatas: list, colas_fuente: list, progreso: dict, olas: str, fecha: datetime | None = None) -> list:
    """Filtra candidatas excluyendo las que ya están en otra cola fuente, en la cola-auto del día,
    o tienen progreso terminal."""
    # IDs en colas fuente (colas-* pero no cola-auto-*)
    ids_en_fuente = set()
    for nombre, tareas in colas_fuente:
        if nombre.startswith("cola-") and not nombre.startswith("cola-auto-"):
            for t in tareas or []:
                if isinstance(t, dict) and t.get("id"):
                    ids_en_fuente.add(str(t["id"]))

    # IDs en cola-auto del día actual
    nombre_auto = cola_auto_del_dia(fecha)
    ids_en_auto = set()
    for t in _leer_cola_auto(olas, nombre_auto):
        if isinstance(t, dict) and t.get("id"):
            ids_en_auto.add(str(t["id"]))

    # IDs con progreso terminal
    ids_terminales = tareas_terminales(progreso)

    # Filtrar
    nuevas = []
    for t in candidatas:
        if not isinstance(t, dict) or not t.get("id"):
            continue
        tid = str(t["id"])
        if tid in ids_en_fuente or tid in ids_en_auto or tid in ids_terminales:
            continue
        nuevas.append(t)
    return nuevas


def _todas_terminales(tareas: list, progreso: dict) -> bool:
    """True si todas las tareas de la cola tienen estado terminal en progreso."""
    if not isinstance(tareas, list) or not tareas:
        return False  # cola vacía no se archiva
    for t in tareas:
        if not isinstance(t, dict) or not t.get("id"):
            continue
        tid = str(t["id"])
        estado = progreso.get(tid) if isinstance(progreso, dict) else None
        est = estado.get("estado") if isinstance(estado, dict) else ""
        if est not in ESTADOS_TERMINALES:
            return False
    return True


def archivar_colas_auto(olas: str, archivo: str, progreso: dict, simular: bool = False) -> list:
    """Mueve colas cola-auto-*.json cuyas tareas son todas terminales a archivo/.
    Devuelve lista de nombres movidos (o que se moverían en simular)."""
    os.makedirs(archivo, exist_ok=True)
    movidas = []
    for nombre in sorted(os.listdir(olas)):
        if not (nombre.startswith("cola-auto-") and nombre.endswith(".json")):
            continue
        tareas = _leer_cola_auto(olas, nombre)
        if _todas_terminales(tareas, progreso):
            movidas.append(nombre)
            if not simular:
                origen = os.path.join(olas, nombre)
                destino = os.path.join(archivo, nombre)
                os.replace(origen, destino)
    return movidas