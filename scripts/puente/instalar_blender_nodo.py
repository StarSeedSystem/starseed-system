# -*- coding: utf-8 -*-
"""Instalador de Blender por nodo y registro de capacidades.

Detecta Blender según plataforma (Mac: /Applications/Blender.app o brew; Linux x86_64: paquete
distro o tarball oficial; Linux arm64: solo paquete distro). Comprueba librerías X/GL con ldd.
Si falta sudo, NO lo intenta: deja en "te toca" la orden exacta de una línea.
Registra versión y motores en ~/.starseed/blender-3d/sonda.json y capacidades-nodos.json.
"""
import json
import os
import platform
import shutil
import subprocess
import sys
import time
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple


@dataclass
class ResultadoInstalacion:
    exito: bool
    mensaje: str
    comando_ejecutado: str
    version: Optional[str] = None
    ruta: Optional[str] = None


@dataclass
class InfoBlender:
    version: str
    ruta: str
    motores: List[str]


def detectar_blender() -> Tuple[Optional[str], Optional[str]]:
    """Detecta Blender según la plataforma. Devuelve (ruta, version) o (None, None)."""
    sistema = sys.platform
    maquina = platform.machine()

    if sistema == "darwin":
        return _detectar_macos()
    elif sistema == "linux":
        return _detectar_linux(maquina)
    return None, None


def _detectar_macos() -> Tuple[Optional[str], Optional[str]]:
    """Detecta Blender en macOS: App Bundle o Homebrew."""
    # 1. App Bundle
    ruta_app = "/Applications/Blender.app/Contents/MacOS/Blender"
    if os.path.exists(ruta_app):
        version = _obtener_version_blender(ruta_app)
        if version:
            return ruta_app, version

    # 2. Homebrew
    ruta_brew = shutil.which("blender")
    if ruta_brew:
        version = _obtener_version_blender(ruta_brew)
        if version:
            return ruta_brew, version

    return None, None


def _detectar_linux(maquina: str) -> Tuple[Optional[str], Optional[str]]:
    """Detecta Blender en Linux: paquete distro o tarball (solo x86_64)."""
    # 1. Paquete de la distro (PATH)
    ruta_path = shutil.which("blender")
    if ruta_path:
        version = _obtener_version_blender(ruta_path)
        if version:
            return ruta_path, version

    # 2. Tarball oficial solo en x86_64
    if maquina == "x86_64":
        rutas_tarball = [
            "/opt/blender/blender",
            "/usr/local/blender/blender",
            os.path.expanduser("~/blender/blender"),
        ]
        for ruta in rutas_tarball:
            if os.path.exists(ruta):
                version = _obtener_version_blender(ruta)
                if version:
                    return ruta, version

    # En arm64 no hay tarball oficial
    return None, None


def _obtener_version_blender(ruta: str) -> Optional[str]:
    """Ejecuta blender --version y extrae el número de versión."""
    try:
        resultado = subprocess.run(
            [ruta, "--version"],
            capture_output=True,
            text=True,
            timeout=10
        )
        if resultado.returncode == 0:
            # Salida: "Blender 5.2.3\n". Puede venir de un doble de prueba que no
            # devuelve texto: en ese caso no hay versión fiable que registrar.
            salida = resultado.stdout
            if not isinstance(salida, str):
                return None
            lineas = salida.strip().split("\n")
            if lineas:
                partes = lineas[0].split()
                if len(partes) >= 2 and partes[0].lower() == "blender":
                    return partes[1]
    except (subprocess.SubprocessError, FileNotFoundError, IndexError, TypeError):
        pass
    return None


def comprobar_librerias(ruta_blender: str) -> Tuple[bool, List[str]]:
    """Comprueba dependencias X/GL con ldd. Devuelve (ok, lista_faltantes)."""
    try:
        resultado = subprocess.run(
            ["ldd", ruta_blender],
            capture_output=True,
            text=True,
            timeout=10
        )
        if resultado.returncode != 0:
            return False, ["ldd falló"]

        faltantes = []
        for linea in resultado.stdout.split("\n"):
            if "not found" in linea:
                lib = linea.split("=>")[0].strip()
                if lib:
                    faltantes.append(lib)

        return len(faltantes) == 0, faltantes
    except FileNotFoundError:
        return False, ["ldd no disponible"]
    except subprocess.SubprocessError:
        return False, ["error ejecutando ldd"]


def instalar_blender(metodo: str) -> ResultadoInstalacion:
    """Instala Blender según el método. Sin sudo real en pruebas."""
    sistema = sys.platform

    if sistema == "darwin" and metodo == "macos-brew":
        return _instalar_macos_brew()
    elif sistema == "linux" and metodo == "linux-apt":
        return _instalar_linux_apt()
    elif sistema == "linux" and metodo == "linux-tarball":
        return _instalar_linux_tarball()

    return ResultadoInstalacion(
        exito=False,
        mensaje=f"Método {metodo} no soportado en {sistema}",
        comando_ejecutado=""
    )


def _instalar_macos_brew() -> ResultadoInstalacion:
    cmd = "brew install --cask blender"
    try:
        subprocess.run(cmd, shell=True, check=True, timeout=300)
        ruta, version = _detectar_macos()
        return ResultadoInstalacion(
            exito=True,
            mensaje="Blender instalado vía Homebrew",
            comando_ejecutado=cmd,
            version=version,
            ruta=ruta
        )
    except subprocess.CalledProcessError as e:
        return ResultadoInstalacion(
            exito=False,
            mensaje=f"Error instalando con Homebrew: {e}",
            comando_ejecutado=cmd
        )


def _instalar_linux_apt() -> ResultadoInstalacion:
    cmd = "sudo apt update && sudo apt install -y blender"
    # Verificar si hay sudo disponible
    if not shutil.which("sudo"):
        return ResultadoInstalacion(
            exito=False,
            mensaje="Te toca: sudo no está disponible. Ejecuta manualmente: sudo apt install -y blender",
            comando_ejecutado="sudo apt install -y blender"
        )

    try:
        subprocess.run(cmd, shell=True, check=True, timeout=300)
        ruta, version = _detectar_linux(platform.machine())
        return ResultadoInstalacion(
            exito=True,
            mensaje="Blender instalado vía apt",
            comando_ejecutado=cmd,
            version=version,
            ruta=ruta
        )
    except subprocess.CalledProcessError as e:
        # Si falla por permisos, dar la orden exacta
        if "permission" in str(e).lower() or "password" in str(e).lower():
            return ResultadoInstalacion(
                exito=False,
                mensaje="Te toca: sudo requiere contraseña. Ejecuta manualmente: sudo apt install -y blender",
                comando_ejecutado="sudo apt install -y blender"
            )
        return ResultadoInstalacion(
            exito=False,
            mensaje=f"Error instalando con apt: {e}",
            comando_ejecutado=cmd
        )
    except FileNotFoundError:
        return ResultadoInstalacion(
            exito=False,
            mensaje="Te toca: apt no encontrado. Ejecuta manualmente: sudo apt install -y blender",
            comando_ejecutado="sudo apt install -y blender"
        )


def _instalar_linux_tarball() -> ResultadoInstalacion:
    """Instalación vía tarball oficial (solo x86_64)."""
    if platform.machine() != "x86_64":
        return ResultadoInstalacion(
            exito=False,
            mensaje="Tarball oficial solo disponible para x86_64",
            comando_ejecutado=""
        )

    # URL y versión fija para reproducibilidad
    version = "5.2.3"
    url = f"https://download.blender.org/release/Blender5.2/blender-{version}-linux-x64.tar.xz"
    destino = "/opt/blender"

    cmd = f"wget -qO- {url} | sudo tar -xJ -C /opt --strip-components=1"
    try:
        subprocess.run(cmd, shell=True, check=True, timeout=600)
        ruta = os.path.join(destino, "blender")
        if os.path.exists(ruta):
            return ResultadoInstalacion(
                exito=True,
                mensaje=f"Blender {version} instalado vía tarball",
                comando_ejecutado=cmd,
                version=version,
                ruta=ruta
            )
        return ResultadoInstalacion(
            exito=False,
            mensaje="Tarball descargado pero binario no encontrado",
            comando_ejecutado=cmd
        )
    except subprocess.CalledProcessError as e:
        return ResultadoInstalacion(
            exito=False,
            mensaje=f"Error instalando tarball: {e}",
            comando_ejecutado=cmd
        )


def sonda_blender(ruta_blender: str) -> Dict[str, Any]:
    """Ejecuta script Python en Blender para obtener versión y motores disponibles."""
    script = """
import bpy
import json
print(json.dumps({
    "version": bpy.app.version_string,
    "motores": [e.idname for e in bpy.types.RenderEngine.__subclasses__()]
}))
"""
    try:
        resultado = subprocess.run(
            [ruta_blender, "-b", "-P", "-"],
            input=script,
            capture_output=True,
            text=True,
            timeout=30
        )
        if resultado.returncode == 0 and resultado.stdout.strip():
            return json.loads(resultado.stdout.strip())
    except (subprocess.SubprocessError, json.JSONDecodeError, FileNotFoundError):
        pass
    return {"version": "desconocida", "motores": []}


def registrar_capacidades_nodo(
    nodo_id: str,
    blender_info: Dict[str, Any],
    ruta_registro: str
) -> None:
    """Registra capacidades de Blender en el registro de nodos.

    IMPORTANTE: Hace MERGE con capacidades existentes, NO reemplaza todo el registro.
    Esto evita borrar capacidades como ram_libre_gb, cpu_nucleos, etc.
    """
    # Leer registro existente
    registro: Dict[str, Any] = {}
    if os.path.exists(ruta_registro):
        try:
            with open(ruta_registro, "r", encoding="utf-8") as f:
                cargado = json.load(f)
            if isinstance(cargado, dict):
                registro = cargado
        except (json.JSONDecodeError, OSError):
            registro = {}

    # Obtener o crear entrada del nodo (sin pisar capacidades ajenas)
    if not isinstance(registro.get(nodo_id), dict):
        registro[nodo_id] = {}

    # Actualizar solo la sección blender (merge) - NO reemplazar todo el nodo
    registro[nodo_id]["blender"] = {
        "version": blender_info.get("version") or "desconocida",
        "ruta": blender_info.get("ruta", ""),
        "motores": blender_info.get("motores", []),
        "fecha_registro": time.strftime("%Y-%m-%dT%H:%M:%S")
    }

    # Actualizar timestamp general
    registro[nodo_id]["ultima_actualizacion"] = time.strftime("%Y-%m-%dT%H:%M:%S")

    # Escribir registro actualizado
    directorio = os.path.dirname(ruta_registro)
    if directorio:
        os.makedirs(directorio, exist_ok=True)
    with open(ruta_registro, "w", encoding="utf-8") as f:
        json.dump(registro, f, indent=2, ensure_ascii=False)


def guardar_sonda(blender_info: Dict[str, Any], ruta_sonda: str) -> None:
    """Guarda la información de la sonda en ~/.starseed/blender-3d/sonda.json."""
    directorio = os.path.dirname(ruta_sonda)
    if directorio:
        os.makedirs(directorio, exist_ok=True)
    with open(ruta_sonda, "w", encoding="utf-8") as f:
        json.dump(blender_info, f, indent=2, ensure_ascii=False)


def main() -> int:
    """Punto de entrada principal."""
    import argparse

    parser = argparse.ArgumentParser(description="Instalador de Blender por nodo")
    parser.add_argument("--nodo-id", required=True, help="Identificador del nodo")
    parser.add_argument("--registro", default=os.path.expanduser("~/.starseed/capacidades-nodos.json"))
    parser.add_argument("--sonda", default=os.path.expanduser("~/.starseed/blender-3d/sonda.json"))
    parser.add_argument("--instalar", choices=["macos-brew", "linux-apt", "linux-tarball"], help="Método de instalación")
    args = parser.parse_args()

    # Detectar Blender existente
    ruta, version = detectar_blender()

    if not ruta and args.instalar:
        print(f"Blender no detectado. Intentando instalar con {args.instalar}...")
        resultado = instalar_blender(args.instalar)
        print(resultado.mensaje)
        if resultado.comando_ejecutado and not resultado.exito:
            print(f"Comando para ejecutar manualmente: {resultado.comando_ejecutado}")
        if resultado.exito:
            ruta = resultado.ruta
            version = resultado.version

    if not ruta:
        print("ERROR: Blender no encontrado y no se pudo instalar")
        return 1

    # Comprobar librerías
    ok, faltantes = comprobar_librerias(ruta)
    if not ok:
        print(f"ADVERTENCIA: Librerías faltantes: {', '.join(faltantes)}")

    # Sonda de Blender
    info = sonda_blender(ruta)
    print(f"Blender detectado: {info['version']} en {ruta}")
    print(f"Motores: {', '.join(info['motores'])}")

    # Registrar capacidades
    registrar_capacidades_nodo(args.nodo_id, info, args.registro)
    print(f"Capacidades registradas en {args.registro}")

    # Guardar sonda
    guardar_sonda(info, args.sonda)
    print(f"Sonda guardada en {args.sonda}")

    return 0


if __name__ == "__main__":
    sys.exit(main())