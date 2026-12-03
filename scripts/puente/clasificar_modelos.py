#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Clasifica modelos GGUF por tamaño y cuantización, determinando categoría de neurona.

Recorre ~/StarSeed-almacen/modelos/ y usa df/free. Escribe JSON a stdout. Máx 70 líneas.
"""
import json, os, re, subprocess as S

HOME = os.path.expanduser("~")
MODELOS_DIR = os.path.join(HOME, "StarSeed-almacen", "modelos")
QRE = re.compile(r"(ternary|q[0-9]_k[_]?(?:m|s)?|q[0-9]_0|fp[0-9])", re.I)

UMBRAL = {"web": 512, "telefono": 2048, "maggabox": 4096, "mac": 8192, "a1": 16384}


def _cq(n):
    m = QRE.search(n)
    return m.group(1).lower() if m else "desconocida"


def _sb(b):
    return round(b / 1024 ** 3, 2)


def _clasificar(size_gb, q):
    if q in ("ternary", "ternaria"):
        return "a1"
    if size_gb < 0.5:
        return "web"
    if size_gb < 2:
        return "telefono"
    if size_gb < 8:
        return "maggabox"
    if size_gb < 16:
        return "mac"
    return "a1"


def main():
    r = []
    try: rm = int(S.check_output(["free", "-m"], text=True).split("\n")[1].split()[1])
    except: rm = 0
    if os.path.isdir(MODELOS_DIR):
        for f in sorted(os.listdir(MODELOS_DIR)):
            if not f.endswith(".gguf"): continue
            p = os.path.join(MODELOS_DIR, f)
            g = _sb(os.path.getsize(p))
            q = _cq(f)
            c = _clasificar(g, q) if q != "desconocida" else "web"
            r += [{"nombre": f, "size_gb": g, "cuantizacion": q,
                   "ram_minima_mb": UMBRAL[c], "categoria_neurona": c}]
    print(json.dumps(r, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
    assert _cq("llama2-7b-q4_k_m.gguf") == "q4_k_m"
    assert _cq("mistral-q2_k.gguf") == "q2_k"
    assert _cq("phi-q8_0.gguf") == "q8_0"
    assert _cq("tiny-ternary.gguf") in ("ternary", "ternaria")
    assert _cq("unknown.gguf") == "desconocida"
    g = _sb(4_831_838_208); assert 4.5 == g
    assert _clasificar(0.1, "q2_k") == "web"
    assert _clasificar(0.6, "q2_k") == "telefono"
    assert _clasificar(4.5, "q4_k_m") == "maggabox"
    assert _clasificar(8, "q8_0") == "mac"
    assert _clasificar(1, "ternary") == "a1"
    assert _clasificar(0.05, "q3_k") == "web"
    print("Pruebas unitarias OK")