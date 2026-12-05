#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Repara tareas de análisis libre atascadas (IMG1205A).

Uso:
    python3 scripts/enjambre/reparar_analisis_libre.py --cola cola.json --reparar
    python3 scripts/enjambre/reparar_analisis_libre.py --reparar  # usa la cola de hoy en olas/

Qué hace:
1. Escanea tareas de análisis libre (tipo=analisis, modo=libre/reimaginar) en la cola
2. Detecta las atascadas por:
   - "ruta de salida no permitida" → regenera salida plana única
   - "la salida ya es de otra tarea" → si es de su familia, la da por hecha; si es ajena, regenera salida
   - "sin proveedores" → reencola para reintento con enfriamiento
3. Reescribe la cola con las tareas corregidas
4. Imprime cuántas se repararon
"""
import json
import os
import re
import sys
from typing import Any, Dict, List, Optional

DIRECTORIO = os.path.dirname(os.path.abspath(__file__))
RAIZ = os.environ.get("STARSEED_ROOT") or os.path.expanduser("~/Documents/starseed-os-main")
MEM = os.path.join(RAIZ, "starseed_memory_root")
OLAS = os.path.join(MEM, "olas")
CARPETA_AGENTES = os.path.join("starseed_memory_root", "imaginacion", "agentes")
_NOMBRE_SALIDA = re.compile(r"^[A-Za-z0-9][A-Za-z0-9._-]{0,159}\.json$")
_DERIVACIONES = re.compile(r"(?:-[rde]\d+[a-z]*)+$")


def _nombre_seguro(s: str) -> str:
    return re.sub(r"[^a-z0-9-]+", "-", str(s or "").lower()).strip("-") or "x"


def _familia_de_tarea(tid: str) -> str:
    return _DERIVACIONES.sub("", str(tid or "").strip()) or tid


def _salida_analisis_libre(tid: str) -> str:
    """Ruta de salida plana para tareas de análisis libre."""
    return "starseed_memory_root/imaginacion/agentes/%s.json" % _nombre_seguro(tid)


def _salida_valida(salida: str) -> bool:
    """Verifica si la salida es un .json directo en CARPETA_AGENTES (sin subcarpetas)."""
    if not isinstance(salida, str) or not salida.strip():
        return False
    rel = salida.strip().replace("\\", "/")
    if rel.startswith(("/", "~")) or re.match(r"^[A-Za-z]:", rel) or ".." in rel.split("/"):
        return False
    rel = os.path.normpath(rel).replace(os.sep, "/")
    if os.path.dirname(rel) != CARPETA_AGENTES.replace(os.sep, "/") or not _NOMBRE_SALIDA.match(os.path.basename(rel)):
        return False
    return True


def _es_analisis_libre(t: Dict[str, Any]) -> bool:
    return (
        isinstance(t, dict)
        and str(t.get("tipo") or "").strip().lower() == "analisis"
        and str(t.get("modo") or "").strip().lower() in ("libre", "reimaginar")
    )


def _esta_atascada(t: Dict[str, Any], progreso: Dict[str, Any]) -> Optional[str]:
    """Devuelve el motivo por el que está atascada, o None si no lo está."""
    if not _es_analisis_libre(t):
        return None
    tid = t.get("id")
    if not tid:
        return None
    estado = progreso.get(tid, {}).get("estado")
    nota = str(progreso.get(tid, {}).get("nota") or "").lower()
    if estado != "fallo":
        return None
    if "ruta de salida no permitida" in nota:
        return "ruta_invalida"
    if "la salida ya es de otra tarea" in nota:
        return "salida_ajena"
    if "sin proveedores" in nota or "sin proveedores gratuitos" in nota:
        return "sin_proveedores"
    return None


def _tiene_salida_escrita(t: Dict[str, Any]) -> bool:
    """Verifica si ya hay un archivo de salida válido escrito por esta tarea o su familia."""
    salida = t.get("salida")
    if not salida:
        return False
    try:
        ruta_abs = os.path.join(RAIZ, salida)
        if not os.path.exists(ruta_abs):
            return False
        with open(ruta_abs, encoding="utf-8") as f:
            doc = json.load(f)
        if not isinstance(doc, dict):
            return False
        dueno = doc.get("tarea")
        if dueno and _familia_de_tarea(dueno) == _familia_de_tarea(t.get("id", "")):
            return True
        return False
    except Exception:
        return False


def reparar_tarea(t: Dict[str, Any], motivo: str) -> bool:
    """Repara una tarea según el motivo. Devuelve True si se modificó."""
    tid = t.get("id")
    if not tid:
        return False
    modificada = False
    if motivo == "ruta_invalida":
        t["salida"] = _salida_analisis_libre(tid)
        modificada = True
    elif motivo == "salida_ajena":
        if _tiene_salida_escrita(t):
            t["rehacer"] = False
            modificada = True
        else:
            t["salida"] = _salida_analisis_libre(tid)
            modificada = True
    elif motivo == "sin_proveedores":
        t.pop("rehacer", None)
        modificada = True
    return modificada


def encontrar_cola_hoy() -> str:
    """Encuentra el archivo de cola de hoy en olas/."""
    hoy = __import__("time").strftime("%Y%m%d")
    for nombre in ("cola-%s.json" % hoy, "cola.json", "cola-auto-salud.json"):
        ruta = os.path.join(OLAS, nombre)
        if os.path.exists(ruta):
            return ruta
    return os.path.join(OLAS, "cola.json")


def main():
    import argparse
    parser = argparse.ArgumentParser(description="Repara tareas de análisis libre atascadas")
    parser.add_argument("--cola", help="Archivo de cola JSON (por defecto: cola de hoy en olas/)")
    parser.add_argument("--reparar", action="store_true", help="Aplica las reparaciones (sin esto, solo informa)")
    parser.add_argument("--progreso", help="Archivo de progreso JSON (por defecto: olas/progreso.json)")
    args = parser.parse_args()

    cola_path = args.cola or encontrar_cola_hoy()
    progreso_path = args.progreso or os.path.join(OLAS, "progreso.json")

    if not os.path.exists(cola_path):
        print("No se encontró cola en %s" % cola_path)
        sys.exit(1)

    with open(cola_path, encoding="utf-8") as f:
        cola_data = json.load(f)
    tareas = cola_data if isinstance(cola_data, list) else cola_data.get("tareas") or []

    progreso = {}
    if os.path.exists(progreso_path):
        try:
            with open(progreso_path, encoding="utf-8") as f:
                progreso = json.load(f)
        except Exception:
            progreso = {}

    atascadas = []
    for t in tareas:
        motivo = _esta_atascada(t, progreso)
        if motivo:
            atascadas.append((t, motivo))

    if not atascadas:
        print("No hay tareas de análisis libre atascadas en %s" % cola_path)
        return

    print("Tareas atascadas encontradas: %d" % len(atascadas))
    for t, motivo in atascadas:
        print("  - %s: %s" % (t.get("id"), motivo))

    if not args.reparar:
        print("\nEjecuta con --reparar para aplicar las correcciones.")
        return

    reparadas = 0
    for t, motivo in atascadas:
        if reparar_tarea(t, motivo):
            reparadas += 1
            print("  Reparada %s (%s)" % (t.get("id"), motivo))
        else:
            print("  No se pudo reparar %s (%s)" % (t.get("id"), motivo))

    if reparadas > 0:
        salida = {"tareas": tareas} if not isinstance(cola_data, list) else tareas
        tmp = cola_path + ".tmp"
        with open(tmp, "w", encoding="utf-8") as f:
            json.dump(salida, f, ensure_ascii=False, indent=1)
        os.replace(tmp, cola_path)
        print("\nCola actualizada: %s" % cola_path)

    print("\nTotal reparadas: %d de %d" % (reparadas, len(atascadas)))


if __name__ == "__main__":
    main()