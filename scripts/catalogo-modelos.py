#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Catálogo de capacidades de modelos de IA en StarSeed OS.
Lista modelos .gguf locales con tamaño (GB) y dispositivo objetivo.
Sin red, sin credenciales, solo librería estándar.
"""
import json, os, sys
APARATOS = [{"id": "mac", "capacidad_gb": 8.0}, {"id": "a1", "capacidad_gb": 12.0}, {"id": "maggabox", "capacidad_gb": 3.0}]
GB, MB = 1024**3, 1024*1024

def _leer(d: str):
    r = os.path.expanduser(d)
    if not os.path.isdir(r): return []
    out = []
    try:
        for e in sorted(os.scandir(r), key=lambda x: x.name):
            if e.name.lower().endswith(".gguf") and e.is_file():
                try: out.append({"n": e.name, "b": e.stat().st_size})
                except OSError: pass
    except OSError: pass
    return out

def _dirs():
    d = []
    for p in ["~/.cache/ollama","~/.ollama","~/.local/share/ollama","~/.lmstudio","~/.cache/lmstudio","~/Models","~/models"]:
        x = os.path.expanduser(p)
        if os.path.isdir(x): d.append(x)
    r = os.environ.get("STARSEED_ROOT") or os.path.expanduser("~/Documents/starseed-os-main")
    for s in ("src/ai/astraura/models","models","modelos"):
        x = os.path.join(r, s)
        if os.path.isdir(x): d.append(x)
    return d

def _ram_gb(b: int) -> float:
    mb = max(0, b) / MB
    return round((int((mb * 1.5 + 1024) / 512 + 0.999) * 512) / 1024, 2)

def main():
    cat = []
    for d in _dirs():
        for m in _leer(d):
            gb = round(max(0, m["b"]) / GB, 3)
            ram = _ram_gb(m["b"])
            disp = [a["id"] for a in APARATOS if ram <= a["capacidad_gb"]]
            cat.append({"nombre": m["n"], "tamano_gb": gb, "dispositivo_objetivo": disp})
    print(json.dumps(cat, ensure_ascii=False, indent=2))

if __name__ == "__main__":
    main()