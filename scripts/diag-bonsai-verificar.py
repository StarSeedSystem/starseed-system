#!/usr/bin/env python3
"""Verifica tamaños y rutas de modelos GGUF Ternary Bonsai. Sin red, sin credenciales, sin git. JSON a stdout."""

import json
import os
from pathlib import Path
from typing import Any

RUTAS = [
    Path.home() / "StarSeed-almacen" / "modelos" / "bonsai",
    Path.home() / ".local" / "share" / "bonsai",
]
EXTS = {".gguf", ".GGUF"}


def escanear(ruta: Path) -> list[dict[str, Any]]:
    if not ruta.exists():
        return []
    out = []
    for f in ruta.rglob("*"):
        if f.is_file() and f.suffix in EXTS:
            try:
                s = f.stat()
                out.append({"ruta": str(f), "nombre": f.name, "tamano_bytes": s.st_size,
                            "tamano_mib": round(s.st_size / 1048576, 2), "padre": str(f.parent)})
            except OSError as e:
                out.append({"ruta": str(f), "nombre": f.name, "error": str(e)})
    return out


def main() -> None:
    modelos = []
    dirs_ok = 0
    for r in RUTAS:
        if r.exists():
            dirs_ok += 1
        modelos.extend(escanear(r))
    total = sum(m.get("tamano_bytes", 0) for m in modelos)
    print(json.dumps({"directorios": [str(r) for r in RUTAS], "modelos": modelos,
                      "resumen": {"archivos": len(modelos), "bytes": total, "mib": round(total/1048576,2),
                                  "dirs_existentes": dirs_ok}}, indent=2, ensure_ascii=False))


if __name__ == "__main__":
    main()