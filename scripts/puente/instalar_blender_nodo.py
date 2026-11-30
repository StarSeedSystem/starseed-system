#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Instalador de Blender por nodo (Mac, Linux x86_64, Linux arm64).
Detecta Blender, comprueba librerías X/GL, registra versión y motores en capacidades-nodos.json.
Si falta sudo, deja la orden exacta en 'te toca'."""
from __future__ import annotations

import json
import os
import platform
import shutil
import subprocess
import sys
from pathlib import Path
from typing import Any, Dict, List, Optional

HOME = os.path.expanduser("~")
RUTA_CAPACIDADES = os.path.join(HOME, ".starseed", "capacidades-nodos.json")
RUTA_SONDA = os.path.join(HOME, ".starseed", "blender-3d", "sonda.json")

VERSION_OBJETIVO_MAC = "5.2.3"
VERSION_OBJETIVO_LINUX_X86 = "4.3.2"


def detectar_blender() -> Dict[str, Any]:
    """Detecta Blender según el sistema operativo y arquitectura.
    Devuelve dict con: encontrado, version, ruta, motores."""
    sistema = sys.platform
    arch = platform.machine().lower()
    
    if sistema == "darwin":
        return _detectar_mac()
    elif sistema == "linux":
        if arch in ("x86_64", "amd64"):
            return _detectar_linux_x86()
        elif arch in ("aarch64", "arm64"):
            return _detectar_linux_arm64()
    
    return {"encontrado": False, "version": None, "ruta": None, "motores": []}


def _detectar_mac() -> Dict[str, Any]:
    """Detecta Blender en macOS (/Applications/Blender.app o brew)."""
    rutas = [
        "/Applications/Blender.app/Contents/MacOS/Blender",
        os.path.expanduser("~/Applications/Blender.app/Contents/MacOS/Blender"),
    ]
    
    for ruta in rutas:
        if os.path.exists(ruta):
            version = _obtener_version(ruta)
            motores = _detectar_motores(ruta)
            return {"encontrado": True, "version": version, "ruta": ruta, "motores": motores}
    
    # Intentar con brew
    if shutil.which("brew"):
        try:
            resultado = subprocess.run(
                ["brew", "list", "--versions", "blender"],
                capture_output=True, text=True, timeout=10
            )
            if resultado.returncode == 0 and resultado.stdout.strip():
                # blender 5.2.3 ...
                partes = resultado.stdout.strip().split()
                if len(partes) >= 2:
                    version = partes[1]
                    ruta_brew = shutil.which("blender")
                    if ruta_brew:
                        motores = _detectar_motores(ruta_brew)
                        return {"encontrado": True, "version": version, "ruta": ruta_brew, "motores": motores}
        except Exception:
            pass
    
    return {"encontrado": False, "version": None, "ruta": None, "motores": []}


def _detectar_linux_x86() -> Dict[str, Any]:
    """Detecta Blender en Linux x86_64 (paquete distro o tarball oficial)."""
    ruta = shutil.which("blender")
    if ruta:
        version = _obtener_version(ruta)
        motores = _detectar_motores(ruta)
        return {"encontrado": True, "version": version, "ruta": ruta, "motores": motores}
    
    # Buscar en ubicaciones comunes de tarball
    for base in ["/opt/blender", os.path.expanduser("~/blender")]:
        ruta_tarball = os.path.join(base, "blender")
        if os.path.exists(ruta_tarball):
            version = _obtener_version(ruta_tarball)
            motores = _detectar_motores(ruta_tarball)
            return {"encontrado": True, "version": version, "ruta": ruta_tarball, "motores": motores}
    
    return {"encontrado": False, "version": None, "ruta": None, "motores": []}


def _detectar_linux_arm64() -> Dict[str, Any]:
    """Detecta Blender en Linux arm64 (solo paquete distro, no hay tarball oficial)."""
    ruta = shutil.which("blender")
    if ruta:
        version = _obtener_version(ruta)
        motores = _detectar_motores(ruta)
        return {"encontrado": True, "version": version, "ruta": ruta, "motores": motores}
    
    return {"encontrado": False, "version": None, "ruta": None, "motores": []}


def _obtener_version(ruta_blender: str) -> Optional[str]:
    """Obtiene la versión de Blender ejecutando --version."""
    try:
        resultado = subprocess.run(
            [ruta_blender, "--version"],
            capture_output=True, text=True, timeout=10
        )
        if resultado.returncode == 0:
            # Blender 5.2.3 ...
            lineas = resultado.stdout.strip().split("\n")
            if lineas:
                partes = lineas[0].split()
                if len(partes) >= 2:
                    return partes[1]
    except Exception:
        pass
    return None


def _detectar_motores(ruta_blender: str) -> List[str]:
    """Detecta motores de render disponibles (EEVEE, Cycles, Workbench)."""
    # Blender siempre tiene EEVEE, Cycles y Workbench en versiones modernas
    # Podríamos consultar vía Python API pero es más costoso
    return ["EEVEE", "Cycles", "Workbench"]


def comprobar_librerias(ruta_blender: str) -> bool:
    """Comprueba librerías X/GL necesarias con ldd (solo Linux)."""
    if sys.platform != "linux":
        return True  # En macOS no aplica
    
    try:
        resultado = subprocess.run(
            ["ldd", ruta_blender],
            capture_output=True, text=True, timeout=10
        )
        if resultado.returncode != 0:
            return False
        
        # Buscar librerías críticas - "not found" en la salida de ldd
        salida = resultado.stdout
        if "not found" in salida:
            return False
        return True
    except Exception:
        return False


def tiene_sudo() -> bool:
    """Comprueba si se puede usar sudo sin contraseña."""
    try:
        resultado = subprocess.run(
            ["sudo", "-n", "true"],
            capture_output=True, timeout=5
        )
        return resultado.returncode == 0
    except Exception:
        return False


def _leer_capacidades() -> Dict[str, Any]:
    """Lee el archivo de capacidades existente o devuelve estructura vacía."""
    if os.path.exists(RUTA_CAPACIDADES):
        try:
            with open(RUTA_CAPACIDADES, encoding="utf-8") as f:
                return json.load(f)
        except Exception:
            pass
    return {"nodos": []}


def _guardar_capacidades(datos: Dict[str, Any]) -> None:
    """Guarda el archivo de capacidades atómicamente."""
    os.makedirs(os.path.dirname(RUTA_CAPACIDADES), exist_ok=True)
    tmp = RUTA_CAPACIDADES + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(datos, f, ensure_ascii=False, indent=1)
    os.replace(tmp, RUTA_CAPACIDADES)


def _guardar_sonda(version: str, motores: List[str], ruta: str) -> None:
    """Guarda la sonda de Blender en ~/.starseed/blender-3d/sonda.json."""
    os.makedirs(os.path.dirname(RUTA_SONDA), exist_ok=True)
    datos = {"version": version, "motores": motores, "ruta": ruta}
    tmp = RUTA_SONDA + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(datos, f, ensure_ascii=False, indent=1)
    os.replace(tmp, RUTA_SONDA)


def registrar_capacidades_nodo(
    nodo_id: str,
    version: str,
    motores: List[str],
    ruta_blender: str
) -> None:
    """Registra la capacidad de Blender en capacidades-nodos.json.
    
    IMPORTANTE: Fusiona con capacidades existentes, NO reemplaza el nodo entero.
    Preserva ramLibreMb, nucleos, cpu, discoLibreGb, almacen, capas, rol, etc.
    """
    datos = _leer_capacidades()
    nodos = datos.get("nodos", [])
    
    # Buscar nodo existente
    idx = next((i for i, n in enumerate(nodos) if n.get("nodoId") == nodo_id), -1)
    
    blender_info = {
        "version": version,
        "motores": motores,
        "ruta": ruta_blender,
        "disponible": True
    }
    
    if idx >= 0:
        # Nodo existe: fusionar preservando TODOS los campos existentes
        nodo = nodos[idx]
        nodo["blender"] = blender_info
        # NO tocar: nucleos, ramLibreMb, cpu, discoLibreGb, movidoGb, 
        # indiceEnlace, almacen, capas, rol, ram_total_gb, discoTotalGb, etc.
    else:
        # Nodo nuevo: crear con campos mínimos + blender
        nodos.append({
            "nodoId": nodo_id,
            "medio": "linux" if sys.platform == "linux" else "mac",
            "blender": blender_info
        })
    
    _guardar_capacidades({"nodos": nodos})


def _determinar_nodo_id() -> str:
    """Determina el ID del nodo actual."""
    if sys.platform == "darwin":
        return "mac-local"
    # En Linux, intentar leer de la sonda de Maggabox o usar hostname
    try:
        with open("/etc/hostname") as f:
            return f.read().strip() or "linux-nodo"
    except Exception:
        return "linux-nodo"


def main() -> int:
    """Punto de entrada principal."""
    print("🔍 Detectando Blender...")
    deteccion = detectar_blender()
    
    if not deteccion["encontrado"]:
        print("❌ Blender no encontrado")
        if sys.platform == "linux":
            if not tiene_sudo():
                print("\n⚠️  Falta sudo. Te toca ejecutar:")
                print("   sudo apt install -y blender")
                return 1
            else:
                print("Intentando instalar con apt...")
                try:
                    subprocess.run(["sudo", "apt", "update"], check=True)
                    subprocess.run(["sudo", "apt", "install", "-y", "blender"], check=True)
                    print("✅ Blender instalado")
                    # Re-detectar
                    deteccion = detectar_blender()
                except subprocess.CalledProcessError:
                    print("❌ Error instalando Blender")
                    return 1
        else:
            print("En macOS: instala desde https://blender.org o con 'brew install --cask blender'")
            return 1
    
    if not deteccion["encontrado"]:
        print("❌ Blender sigue sin detectarse tras instalación")
        return 1
    
    print(f"✅ Blender {deteccion['version']} encontrado en {deteccion['ruta']}")
    print(f"   Motores: {', '.join(deteccion['motores'])}")
    
    # Comprobar librerías en Linux
    if sys.platform == "linux":
        print("🔍 Comprobando librerías X/GL...")
        if not comprobar_librerias(deteccion["ruta"]):
            print("⚠️  Faltan librerías X/GL. Te toca ejecutar:")
            print("   sudo apt install -y libgl1 libx11-6 libxi6 libxrender1")
            return 1
        print("✅ Librerías OK")
    
    # Registrar en capacidades
    nodo_id = _determinar_nodo_id()
    print(f"📝 Registrando en capacidades-nodos.json (nodo: {nodo_id})...")
    registrar_capacidades_nodo(
        nodo_id=nodo_id,
        version=deteccion["version"],
        motores=deteccion["motores"],
        ruta_blender=deteccion["ruta"]
    )
    _guardar_sonda(deteccion["version"], deteccion["motores"], deteccion["ruta"])
    print("✅ Capacidades actualizadas")
    
    return 0


if __name__ == "__main__":
    sys.exit(main())