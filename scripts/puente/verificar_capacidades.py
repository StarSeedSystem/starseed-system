#!/usr/bin/env python3
"""Verifica y reporta capacidades en cada neurona del sistema.

Recorre architecture/capacidades.json y usa herramientas del sistema (df, free, ls)
para reportar: nombre, RAM libre total, modelos locales con tamaños, si Bonsai 2.5 27B cabe.
Escribe JSON a stdout. Máximo 80 líneas.
"""
from __future__ import annotations
import json, subprocess, sys, time
from pathlib import Path
from typing import Any

RAIZ = Path(__file__).resolve().parent.parent.parent
CAPACIDADES_ARCH = RAIZ / "architecture" / "capacidades.json"


def _sh(*a: str) -> subprocess.CompletedProcess:
    return subprocess.run(list(a), capture_output=True, text=True, timeout=15)


def _ram_gb(t: str) -> float:
    for l in _sh("free", "-g").stdout.splitlines():
        if "Mem:" in l:
            p = l.split()
            if t == "total" and len(p) >= 2 and p[1].isdigit(): return float(p[1])
            if t == "libre" and len(p) >= 3 and p[2].isdigit(): return float(p[2])
    return 0.0


def _modelos_locales() -> list[dict[str, Any]]:
    modelos = []
    for d in [Path.home() / ".ollama" / "models", Path("/opt/ollama/models"), Path("/home/runner/.cache/ollama")]:
        if d.exists():
            for i in d.iterdir():
                if i.is_dir():
                    try:
                        tam = 0; s = d / "size"
                        if s.is_file():
                            try: tam = float(s.read_text().strip())
                            except: pass
                        modelos.append({"nombre": i.name, "ruta": str(i), "tamano_gb": tam})
                    except: pass
    return modelos


def _bonsai_cabe(t: float, r: float) -> bool: return t <= r * 0.8


def _leer_neuronas() -> list[dict[str, Any]]:
    if CAPACIDADES_ARCH.exists():
        try:
            d = json.loads(CAPACIDADES_ARCH.read_text(encoding="utf-8"))
            return d.get("neuronas", d.get("capacidades", [d]) if d else [])
        except: pass
    return [{"id": "neurona-principal", "nombre": "Neurona Principal", "modelos": []}]


def verificar() -> dict[str, Any]:
    rt, rl = _ram_gb("total"), _ram_gb("libre")
    ml = _modelos_locales()
    resultados = []
    for n in _leer_neuronas():
        id_n, nom = n.get("id", "desconocida"), n.get("nombre", n.get("id", "desconocida"))
        ms = [{"nombre": m["nombre"], "tamano_gb": m["tamano_gb"], "cabe_bonsai_2.5_27B": _bonsai_cabe(m["tamano_gb"], rl)} for m in ml]
        resultados.append({"id": id_n, "nombre": nom, "ram_total_gb": rt, "ram_libre_gb": rl, "modelos_locales": ms, "bonsai_2.5_27B_cabe": any(_bonsai_cabe(m["tamano_gb"], rl) for m in ml)})
    return {"generado": time.strftime("%Y-%m-%dT%H:%M:%S"), "neuronas": resultados}


def main() -> int:
    print(json.dumps(verificar(), ensure_ascii=False, indent=2))
    return 0


if __name__ == "__main__": sys.exit(main())