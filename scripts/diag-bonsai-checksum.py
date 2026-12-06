#!/usr/bin/env python3
"""Compara SHA256 de archivos .Q2_0 contra lista esperada. Sin red, sin credenciales, sin git. JSON a stdout."""

import hashlib
import json
from pathlib import Path
from typing import Any

RUTAS = [
    Path.home() / "StarSeed-almacen" / "modelos" / "bonsai",
    Path.home() / ".local" / "share" / "bonsai",
]

ESPERADOS: dict[str, str] = {
    # "archivo.Q2_0.gguf": "sha256_esperado",
    # Documentar tamaños reales observados vs esperados aquí cuando estén disponibles
}


def sha256_archivo(ruta: Path) -> str:
    h = hashlib.sha256()
    with ruta.open("rb") as f:
        for b in iter(lambda: f.read(1048576), b""):
            h.update(b)
    return h.hexdigest()


def main() -> None:
    archivos = [f for r in RUTAS if r.exists() for f in r.rglob("*") if f.is_file() and f.name.upper().endswith(".Q2_0")]
    resultados = []
    for a in archivos:
        try:
            calc = sha256_archivo(a)
            esp = ESPERADOS.get(a.name)
            resultados.append({"archivo": a.name, "ruta": str(a), "sha256": calc, "esperado": esp,
                               "ok": esp is not None and calc.lower() == esp.lower(), "bytes": a.stat().st_size})
        except OSError as e:
            resultados.append({"archivo": a.name, "ruta": str(a), "error": str(e), "ok": False})
    print(json.dumps({"directorios": [str(r) for r in RUTAS], "esperados": len(ESPERADOS),
                      "resultados": resultados,
                      "resumen": {"total": len(resultados), "ok": sum(1 for r in resultados if r.get("ok")),
                                  "sin_esperado": sum(1 for r in resultados if not r.get("esperado")),
                                  "errores": sum(1 for r in resultados if "error" in r)},
                      "nota": "Añadir checksums reales a ESPERADOS cuando haya modelos de referencia"},
                     indent=2, ensure_ascii=False))


if __name__ == "__main__":
    main()