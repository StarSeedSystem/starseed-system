#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Instala y detecta Blender por nodo (Mac, Linux x86_64, Linux arm64).
Registra versión, motores y librerías X/GL en capacidades-nodos.json y sonda.json."""
from __future__ import annotations

import json
import os
import platform
import subprocess
import sys
from pathlib import Path
from typing import Any, Callable, Dict, List, Optional

HOME = Path.home()
RUTA_CAPACIDADES = HOME / ".starseed" / "capacidades-nodos.json"
RUTA_SONDA_BLENDER = HOME / ".starseed" / "blender-3d" / "sonda.json"

BLENDER_RUTAS_MAC = [
    "/Applications/Blender.app/Contents/MacOS/Blender",
    "/opt/homebrew/bin/blender",
    "/usr/local/bin/blender",
]
BLENDER_RUTAS_LINUX = [
    "/usr/bin/blender",
    "/usr/local/bin/blender",
    "/snap/bin/blender",
    "/var/lib/flatpak/exports/bin/org.blender.Blender",
    "~/.local/bin/blender",
]


def _ejecutar(argv: List[str], run_fn: Optional[Callable[[List[str]], Any]] = None) -> subprocess.CompletedProcess:
    if run_fn:
        return run_fn(argv)
    return subprocess.run(argv, capture_output=True, text=True, timeout=30)


def _existe(ruta: str, exists_fn: Optional[Callable[[str], bool]] = None) -> bool:
    if exists_fn:
        return exists_fn(ruta)
    return Path(ruta).expanduser().is_file()


def _parsear_version(stdout: str) -> str:
    for linea in stdout.splitlines():
        if linea.startswith("Blender "):
            return linea.split("Blender ")[1].strip()
    return "desconocida"


def _comprobar_librerias_ldd(ruta_blender: str, run_fn: Optional[Callable[[List[str]], Any]] = None) -> Dict[str, List[str]]:
    """Ejecuta ldd sobre el binario de Blender y devuelve librerías OK y faltantes."""
    resultado = _ejecutar(["ldd", ruta_blender], run_fn)
    ok: List[str] = []
    faltantes: List[str] = []
    if resultado.returncode == 0:
        for linea in resultado.stdout.splitlines():
            linea = linea.strip()
            if "=>" in linea:
                lib = linea.split("=>")[0].strip()
                destino = linea.split("=>")[1].strip()
                if "not found" in destino:
                    faltantes.append(lib)
                else:
                    ok.append(lib)
            elif linea and not linea.startswith("linux-vdso"):
                ok.append(linea.split(" ")[0])
    return {"ok": ok, "faltantes": faltantes}


def detectar_blender(
    run_fn: Optional[Callable[[List[str]], Any]] = None,
    exists_fn: Optional[Callable[[str], bool]] = None,
) -> Dict[str, Any]:
    """Detecta Blender según el SO y arquitectura. Devuelve info completa o instalacion_pendiente."""
    sistema = sys.platform
    arquit = platform.machine().lower()
    rutas: List[str] = []

    if sistema == "darwin":
        rutas = BLENDER_RUTAS_MAC
        motor_gpu_defecto = "metal"
    elif sistema == "linux":
        rutas = [str(Path(r).expanduser()) for r in BLENDER_RUTAS_LINUX]
        motor_gpu_defecto = "cpu"
    else:
        return {
            "encontrado": False,
            "instalacion_pendiente": "SO no soportado para Blender automático.",
            "sistema": sistema,
        }

    for ruta in rutas:
        if _existe(ruta, exists_fn):
            version_proc = _ejecutar([ruta, "--version"], run_fn)
            if version_proc.returncode == 0:
                version = _parsear_version(version_proc.stdout)
                librerias = {"ok": [], "faltantes": []}
                motores = ["EEVEE", "Cycles"]
                if sistema == "linux":
                    librerias = _comprobar_librerias_ldd(ruta, run_fn)
                return {
                    "encontrado": True,
                    "ruta": ruta,
                    "version": version,
                    "motor_gpu": motor_gpu_defecto,
                    "motores": motores,
                    "librerias_ok": librerias["ok"],
                    "librerias_faltantes": librerias["faltantes"],
                    "sistema": sistema,
                    "arquitectura": arquit,
                }

    # No encontrado: orden de instalación según SO
    if sistema == "darwin":
        orden = "brew install --cask blender"
    elif sistema == "linux" and arquit in ("x86_64", "amd64"):
        orden = "sudo apt install -y blender"
    elif sistema == "linux" and arquit in ("aarch64", "arm64"):
        orden = "sudo apt install -y blender  # (A1: paquete de la distro, no hay tarball oficial)"
    else:
        orden = "Instala Blender manualmente para tu SO/arquitectura."

    return {
        "encontrado": False,
        "instalacion_pendiente": f"te toca: {orden}",
        "sistema": sistema,
        "arquitectura": arquit,
    }


def guardar_sonda_blender(info: Dict[str, Any], base_dir: Optional[str] = None) -> str:
    """Guarda la sonda de Blender en ~/.starseed/blender-3d/sonda.json."""
    base = Path(base_dir) if base_dir else HOME / ".starseed"
    ruta = base / "blender-3d" / "sonda.json"
    ruta.parent.mkdir(parents=True, exist_ok=True)
    with open(ruta, "w", encoding="utf-8") as f:
        json.dump(info, f, ensure_ascii=False, indent=1)
    return str(ruta)


def _cargar_capacidades(ruta: str) -> Dict[str, Any]:
    try:
        with open(ruta, encoding="utf-8") as f:
            return json.load(f)
    except Exception:
        return {"nodos": []}


def _guardar_capacidades(datos: Dict[str, Any], ruta: str, write_fn: Optional[Callable[[str, str], Any]] = None) -> None:
    texto = json.dumps(datos, ensure_ascii=False, indent=1)
    if write_fn:
        write_fn(ruta, texto)
    else:
        Path(ruta).parent.mkdir(parents=True, exist_ok=True)
        tmp = ruta + ".tmp"
        with open(tmp, "w", encoding="utf-8") as f:
            f.write(texto)
        os.replace(tmp, ruta)


def registrar_capacidades_nodo(
    nodo_id: str,
    info_blender: Dict[str, Any],
    ruta_capacidades: Optional[str] = None,
    write_fn: Optional[Callable[[str, str], Any]] = None,
) -> Dict[str, Any]:
    """REPARACIÓN: Hace MERGE de la info de Blender en el nodo existente, no reemplaza."""
    ruta = ruta_capacidades or str(RUTA_CAPACIDADES)
    datos = _cargar_capacidades(ruta)

    nodo_idx = next((i for i, n in enumerate(datos.get("nodos", [])) if n.get("nodoId") == nodo_id), None)
    blender_data = {
        "version": info_blender.get("version"),
        "ruta": info_blender.get("ruta"),
        "motor_gpu": info_blender.get("motor_gpu"),
        "motores": info_blender.get("motores", []),
        "librerias_ok": info_blender.get("librerias_ok", []),
        "librerias_faltantes": info_blender.get("librerias_faltantes", []),
        "encontrado": info_blender.get("encontrado", False),
    }

    if nodo_idx is not None:
        # MERGE: conservar campos existentes, añadir/actualizar blender
        nodo = datos["nodos"][nodo_idx]
        nodo["blender"] = blender_data
    else:
        # Nodo nuevo: crear con blender y campos base a cero
        datos.setdefault("nodos", []).append({
            "nodoId": nodo_id,
            "medio": "linux" if sys.platform == "linux" else "mac",
            "nucleos": 0,
            "ramLibreMb": 0,
            "cpu": 0.0,
            "discoLibreGb": 0.0,
            "movidoGb": 0.0,
            "indiceEnlace": "",
            "almacen": [],
            "capas": [],
            "blender": blender_data,
        })

    _guardar_capacidades(datos, ruta, write_fn)
    return datos


def instalar_blender_nodo(
    nodo_id: Optional[str] = None,
    run_fn: Optional[Callable[[List[str]], Any]] = None,
    exists_fn: Optional[Callable[[str], bool]] = None,
    ruta_capacidades: Optional[str] = None,
    write_fn: Optional[Callable[[str, str], Any]] = None,
    base_dir: Optional[str] = None,
) -> Dict[str, Any]:
    """Flujo completo: detecta Blender, guarda sonda, registra en capacidades-nodos.json."""
    info = detectar_blender(run_fn, exists_fn)
    if info.get("encontrado"):
        guardar_sonda_blender(info, base_dir)
        if nodo_id:
            registrar_capacidades_nodo(nodo_id, info, ruta_capacidades, write_fn)
    return info


if __name__ == "__main__":
    import argparse
    parser = argparse.ArgumentParser(description="Instala/detecta Blender en el nodo actual")
    parser.add_argument("--nodo-id", help="ID del nodo para registrar en capacidades-nodos.json")
    parser.add_argument("--ruta-capacidades", help="Ruta alternativa para capacidades-nodos.json")
    parser.add_argument("--base-dir", help="Directorio base para ~/.starseed")
    args = parser.parse_args()
    resultado = instalar_blender_nodo(nodo_id=args.nodo_id, ruta_capacidades=args.ruta_capacidades, base_dir=args.base_dir)
    print(json.dumps(resultado, ensure_ascii=False, indent=1))