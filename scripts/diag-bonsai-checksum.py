#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Diagnóstico BNS0001 · compara SHA256 de los GGUF .Q2_0 de Ternary Bonsai.

Solo lee el disco: sin red, sin credenciales, sin tocar git. Escribe un JSON
legible en stdout. Recorre las dos rutas de diag-bonsai-verificar.py y, para
cada fichero cuyo nombre contenga «Q2_0», calcula su SHA256 y lo compara con la
lista esperada. Los esperados salen de scripts/puente/a1_bonsai.py (SHA_9B,
verificado 2026-11-04); el 27B aún no tiene SHA confirmado (None) y se informa
como «sin_esperado», sin darlo por bueno ni por malo.
"""
from __future__ import annotations
import hashlib, json, os, sys

RUTAS = ("~/StarSeed-almacen/modelos/bonsai", "~/Users/alex/.local/share/bonsai")
ESPERADOS = {
    "bonsai-9b.gguf": "3561df7ac7d26a71ffa991ac2db740b10841c3a350aa2676ccd3ff5d428b4e8b",
    "Ternary-Bonsai-2.5-27B-Q2_0.gguf": None,
}


def _sha256(ruta: str) -> str:
    """SHA256 de `ruta` leído por trozos de 1 MiB, en hexadecimal."""
    h = hashlib.sha256()
    with open(ruta, "rb") as f:
        for trozo in iter(lambda: f.read(1 << 20), b""):
            h.update(trozo)
    return h.hexdigest()


def _comparar(nombre: str, ruta: str) -> dict:
    """Calcula el SHA256 y lo enfrenta al esperado (None → sin_esperado)."""
    esperado = ESPERADOS.get(nombre)
    real = _sha256(ruta)
    if esperado is None:
        return {"modelo": nombre, "estado": "sin_esperado", "sha256": real}
    return {"modelo": nombre, "estado": "ok" if real == esperado else "sha_distinto",
            "esperado": esperado, "sha256": real}


def verificar() -> dict:
    """Recorre las dos bases y resume los .Q2_0 hallados en cada una."""
    bases = {}
    for cruda in RUTAS:
        base = os.path.expanduser(cruda)
        modelos = []
        if os.path.isdir(base):
            for nombre in sorted(os.listdir(base)):
                ruta = os.path.join(base, nombre)
                es_q2_0 = "q2_0" in nombre.lower() or nombre in ESPERADOS
                if os.path.isfile(ruta) and es_q2_0 and nombre.lower().endswith(".gguf"):
                    modelos.append(_comparar(nombre, ruta))
        bases[cruda] = {"existe": os.path.isdir(base), "modelos": modelos}
    return {"tarea": "BNS0001", "herramienta": "diag-bonsai-checksum", "bases": bases}


if __name__ == "__main__":
    json.dump(verificar(), sys.stdout, ensure_ascii=False, indent=2)
    sys.stdout.write("\n")