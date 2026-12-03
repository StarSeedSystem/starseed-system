#!/usr/bin/env python3
"""Validador de límites de módulos del enjambre.

Verifica que cada tarea/escritura cumpla: ≤3 archivos y ≤120 líneas/archivo.
Reporta violaciones sin ejecutar builds ni acceder a credenciales.
"""

import argparse, glob, json, os, sys
from dataclasses import dataclass
from typing import List

MAX_A, MAX_L = 3, 120
RAIZ = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
COLAS = os.path.join(RAIZ, "enjambre", "colas")


@dataclass
class Violacion:
    tarea_id: str
    tipo: str
    mensaje: str
    archivos: List[str]
    lineas: dict[str, int]


def leer_colas() -> List[dict]:
    out = []
    for r in sorted(glob.glob(os.path.join(COLAS, "cola-*.json"))):
        if "cola-auto-" in os.path.basename(r):
            continue
        try:
            with open(r, encoding="utf-8") as f:
                d = json.load(f)
            out.extend(d if isinstance(d, list) else d.get("tareas", []))
        except Exception:
            pass
    return out


def n_lineas(rel: str) -> int:
    try:
        with open(os.path.join(RAIZ, rel), encoding="utf-8", errors="ignore") as f:
            return sum(1 for _ in f)
    except OSError:
        return 0


def validar(t: dict) -> List[Violacion]:
    v, tid, archs = [], str(t.get("id") or "sin-id"), t.get("archivos") or []
    if len(archs) > MAX_A:
        v.append(Violacion(tid, "archivos", f"Tarea {tid}: {len(archs)} archivos (máx {MAX_A})", archs, {}))
    lineas = {}
    for a in archs:
        n = n_lineas(a)
        lineas[a] = n
        if n > MAX_L:
            v.append(Violacion(tid, "lineas", f"{a}: {n} líneas (máx {MAX_L})", [a], {a: n}))
    return v


def unicas(vs: List[Violacion]) -> List[Violacion]:
    vistos, out = set(), []
    for v in vs:
        k = (v.tarea_id, v.tipo, tuple(sorted(v.archivos)))
        if k not in vistos:
            vistos.add(k)
            out.append(v)
    return out


def validar_todas() -> List[Violacion]:
    return unicas([v for t in leer_colas() if isinstance(t, dict) for v in validar(t)])


def main() -> int:
    ap = argparse.ArgumentParser(description="Validador límites módulos enjambre")
    ap.add_argument("--json", action="store_true")
    ap.add_argument("--solo-violaciones", action="store_true")
    a = ap.parse_args()

    violaciones = unicas([v for t in leer_colas() if isinstance(t, dict) for v in validar(t)])

    if a.json:
        json.dump([{"tarea_id": v.tarea_id, "tipo": v.tipo, "mensaje": v.mensaje,
                    "archivos": v.archivos, "lineas_por_archivo": v.lineas} for v in violaciones],
                  sys.stdout, ensure_ascii=False, indent=1)
        print()
        return 1 if violaciones else 0

    if not violaciones:
        if not a.solo_violaciones:
            print("✓ Todas las tareas cumplen los límites (≤3 archivos, ≤120 líneas/archivo)")
        return 0

    print(f"✗ {len(violaciones)} violación(es):")
    for v in violaciones:
        print(f"  [{v.tipo}] {v.mensaje}")
        for arch, n in v.lineas.items():
            print(f"    {arch}: {n} líneas")
    return 1


if __name__ == "__main__":
    sys.exit(main())