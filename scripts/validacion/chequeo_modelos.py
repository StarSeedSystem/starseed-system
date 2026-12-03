#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Chequeo de capacidad de modelos locales disponibles (MC1201).

Valida tamaños de memoria, compatibilidad y disponibilidad de modelos
locales sin necesidad de conexión a red ni credenciales.
Funciones puras inyectables para pruebas.
"""

from __future__ import annotations

import os
import re
import json
import subprocess
import sys
from pathlib import Path
from typing import Any, Callable, Optional

# Rutas conocidas de modelos locales
RUTA_MODELO_MAC = os.path.expanduser("~/modelos")
RUTA_LLAMA_CPP_MAC = os.path.expanduser("~/herramientas/llama.cpp/build/bin/llama-server")
RUTA_OLLAMA_MODELS = os.path.expanduser("~/.ollama/models")

# Umbrales de memoria por modelo (GB)
UMBRALES_MEMORIA = {
    "bitnet-b1.58-2b": 2.5,
    "bitnet-bonsai-9b": 3.5,
    "bitnet-bonsai-27b": 10.0,
    "qwen-4b": 3.0,
    "qwen-7b": 5.0,
    "llama-3.2-1b": 1.5,
    "llama-3.2-3b": 2.5,
    "gemma-2b": 1.5,
    "gemma-7b": 5.0,
}

# Arquitecturas compatibles por plataforma
COMPATIBILIDAD = {
    "darwin": ["arm64", "x86_64"],
    "linux": ["arm64", "x86_64"],
}


def _leer_archivo(ruta: str, leer_fn: Optional[Callable[[str], str]] = None) -> str:
    """Lee un archivo; inyectable para pruebas."""
    if leer_fn is not None:
        return leer_fn(ruta)
    try:
        with open(ruta, encoding="utf-8") as f:
            return f.read()
    except OSError:
        return ""


def _ejecutar(orden: list[str], ejecutar_fn: Optional[Callable[[list[str]], tuple[int, str]]] = None,
              timeout: int = 30) -> tuple[int, str]:
    """Ejecuta una orden; inyectable para pruebas."""
    if ejecutar_fn is not None:
        return ejecutar_fn(orden)
    try:
        r = subprocess.run(orden, capture_output=True, text=True, timeout=timeout)
        return r.returncode, (r.stdout or "") + (r.stderr or "")
    except Exception as e:
        return 1, f"{type(e).__name__}: {e}"


def _memoria_libre_gb(meminfo: Optional[str] = None, leer_fn: Optional[Callable[[str], str]] = None) -> float:
    """Memoria disponible en GB (MemAvailable de /proc/meminfo en Linux, vm_stat en macOS)."""
    if meminfo is not None:
        texto = meminfo
    elif sys.platform == "darwin":
        # En macOS usar vm_stat
        rc, salida = _ejecutar(["vm_stat"], leer_fn=leer_fn)
        if rc != 0:
            return 0.0
        # Parsear vm_stat: "Pages free: 123456"
        paginas_libres = 0
        for linea in salida.splitlines():
            if "free" in linea.lower() and ":" in linea:
                try:
                    paginas_libres = int(linea.split(":")[1].strip().replace(".", ""))
                except ValueError:
                    pass
        return round(paginas_libres * 4096 / (1024 ** 3), 2)
    else:
        texto = _leer_archivo("/proc/meminfo", leer_fn)
    m = re.search(r"^MemAvailable:\s+(\d+)\s*kB", str(texto or ""), re.M)
    return round(int(m.group(1)) / 1024 / 1024, 2) if m else 0.0


def _existe_binario(ruta: str, leer_fn: Optional[Callable[[str], str]] = None) -> bool:
    """Verifica si un binario existe y es ejecutable."""
    if leer_fn is not None:
        try:
            return os.path.exists(ruta) and os.access(ruta, os.X_OK)
        except OSError:
            return False
    return os.path.exists(ruta) and os.access(ruta, os.X_OK)


def _tamano_modelo_gb(ruta: str, leer_fn: Optional[Callable[[str], str]] = None) -> float:
    """Tamaño de un archivo de modelo en GB."""
    try:
        if leer_fn is not None:
            # En pruebas, leer_fn puede devolver metadatos simulados
            stat = os.stat(ruta)
            return round(stat.st_size / (1024 ** 3), 2)
        stat = os.stat(ruta)
        return round(stat.st_size / (1024 ** 3), 2)
    except OSError:
        return 0.0


def _identificar_modelo_gguf(ruta: str, leer_fn: Optional[Callable[[str], str]] = None) -> dict[str, Any]:
    """Identifica metadatos de un archivo GGUF (nombre, arquitectura, cuantización)."""
    resultado: dict[str, Any] = {"ruta": ruta, "tamano_gb": _tamano_modelo_gb(ruta, leer_fn)}
    try:
        # Intentar con llama.cpp's gguf-dump si existe
        rc, salida = _ejecutar(["gguf-dump", ruta], ejecutar_fn=leer_fn and (lambda _: (0, "")) or None, timeout=10)
        if rc == 0 and salida:
            # Parsear salida de gguf-dump
            for linea in salida.splitlines():
                if "architecture" in linea.lower():
                    resultado["arquitectura"] = linea.split(":")[-1].strip()
                elif "quantization" in linea.lower():
                    resultado["cuantizacion"] = linea.split(":")[-1].strip()
                elif "name" in linea.lower() and "arch" not in linea.lower():
                    resultado["nombre"] = linea.split(":")[-1].strip()
    except Exception:
        pass
    # Fallback: inferir del nombre del archivo
    nombre = Path(ruta).stem.lower()
    resultado.setdefault("nombre", nombre)
    for clave in UMBRALES_MEMORIA:
        if clave in nombre:
            resultado["modelo_conocido"] = clave
            resultado["memoria_requerida_gb"] = UMBRALES_MEMORIA[clave]
            break
    return resultado


def _buscar_modelos_gguf(directorio: str, leer_fn: Optional[Callable[[str], str]] = None) -> list[dict[str, Any]]:
    """Busca archivos .gguf en un directorio y devuelve sus metadatos."""
    modelos = []
    try:
        if leer_fn is not None:
            # Simulado en pruebas
            pass
        else:
            for ruta in Path(directorio).rglob("*.gguf"):
                modelos.append(_identificar_modelo_gguf(str(ruta), leer_fn))
    except OSError:
        pass
    return modelos


def _buscar_modelos_ollama(ejecutar_fn: Optional[Callable[[list[str]], tuple[int, str]]] = None) -> list[dict[str, Any]]:
    """Lista modelos disponibles en Ollama."""
    modelos = []
    rc, salida = _ejecutar(["ollama", "list", "--json"], ejecutar_fn=ejecutar_fn)
    if rc == 0:
        try:
            datos = json.loads(salida)
            for m in datos if isinstance(datos, list) else []:
                nombre = str(m.get("name", "")).lower()
                tamano = float(m.get("size", 0)) / (1024 ** 3)
                modelo = {"nombre": nombre, "tamano_gb": round(tamano, 2), "fuente": "ollama"}
                for clave in UMBRALES_MEMORIA:
                    if clave in nombre:
                        modelo["modelo_conocido"] = clave
                        modelo["memoria_requerida_gb"] = UMBRALES_MEMORIA[clave]
                        break
                modelos.append(modelo)
        except json.JSONDecodeError:
            pass
    return modelos


def _comprobar_llama_cpp(binario: str = RUTA_LLAMA_CPP_MAC,
                         ejecutar_fn: Optional[Callable[[list[str]], tuple[int, str]]] = None) -> dict[str, Any]:
    """Comprueba si llama.cpp está instalado y su versión."""
    if not _existe_binario(binario):
        return {"instalado": False, "ruta": binario, "version": None}
    rc, salida = _ejecutar([binario, "--version"], ejecutar_fn=ejecutar_fn)
    version = salida.strip() if rc == 0 else "desconocida"
    return {"instalado": True, "ruta": binario, "version": version}


def _comprobar_compatibilidad(arquitectura: str) -> bool:
    """Verifica si la arquitectura es compatible con la plataforma actual."""
    plataforma = sys.platform
    if plataforma in COMPATIBILIDAD:
        return arquitectura in COMPATIBILIDAD[plataforma]
    return True  # Desconocida: asumir compatible


def chequear_modelos_locales(
    leer_fn: Optional[Callable[[str], str]] = None,
    ejecutar_fn: Optional[Callable[[list[str]], tuple[int, str]]] = None,
    meminfo: Optional[str] = None,
) -> dict[str, Any]:
    """Chequeo principal de capacidad de modelos locales.

    Returns:
        Dict con modelos encontrados, memoria disponible, compatibilidad y recomendaciones.
    """
    ram_libre = _memoria_libre_gb(meminfo, leer_fn)
    llama_cpp = _comprobar_llama_cpp(ejecutar_fn=ejecutar_fn)

    modelos_gguf_mac = _buscar_modelos_gguf(RUTA_MODELO_MAC, leer_fn)
    modelos_ollama = _buscar_modelos_ollama(ejecutar_fn)

    todos_modelos = modelos_gguf_mac + modelos_ollama

    # Evaluar cada modelo
    evaluaciones = []
    for m in todos_modelos:
        req = m.get("memoria_requerida_gb", 0)
        cabe = ram_libre >= req
        evaluaciones.append({
            "modelo": m.get("nombre") or m.get("modelo_conocido") or "desconocido",
            "ruta": m.get("ruta", ""),
            "tamano_gb": m.get("tamano_gb", 0),
            "memoria_requerida_gb": req,
            "cabe_en_ram": cabe,
            "fuente": m.get("fuente", "gguf"),
            "arquitectura": m.get("arquitectura"),
            "cuantizacion": m.get("cuantizacion"),
            "compatible": _comprobar_compatibilidad(m.get("arquitectura", "")) if m.get("arquitectura") else True,
        })

    # Modelos que caben y son compatibles
    disponibles = [e for e in evaluaciones if e["cabe_en_ram"] and e["compatible"]]

    # Sugerencias basando en RAM libre
    sugerencias = []
    for modelo, req in UMBRALES_MEMORIA.items():
        if ram_libre >= req and not any(modelo in e["modelo"] for e in disponibles):
            sugerencias.append({
                "modelo": modelo,
                "memoria_requerida_gb": req,
                "motivo": f"RAM libre {ram_libre} GB ≥ {req} GB requeridos",
            })

    return {
        "ram_libre_gb": ram_libre,
        "llama_cpp": llama_cpp,
        "modelos_encontrados": len(todos_modelos),
        "evaluaciones": evaluaciones,
        "disponibles": disponibles,
        "sugerencias": sugerencias,
        "plataforma": sys.platform,
    }


def formatear_resultado(resultado: dict[str, Any]) -> str:
    """Formatea el resultado para salida legible."""
    lineas = []
    lineas.append(f"=== Chequeo de Modelos Locales ===")
    lineas.append(f"Plataforma: {resultado['plataforma']} | RAM libre: {resultado['ram_libre_gb']} GB")
    lineas.append(f"llama.cpp: {'sí (' + resultado['llama_cpp']['version'] + ')' if resultado['llama_cpp']['instalado'] else 'no'}")
    lineas.append(f"Modelos encontrados: {resultado['modelos_encontrados']}")
    lineas.append("")

    if resultado["evaluaciones"]:
        lineas.append("--- Evaluación de modelos ---")
        for e in resultado["evaluaciones"]:
            estado = "✓" if e["cabe_en_ram"] and e["compatible"] else "✗"
            lineas.append(f"  {estado} {e['modelo']} ({e['fuente']}) · {e['tamano_gb']} GB · req {e['memoria_requerida_gb']} GB · {'cabe' if e['cabe_en_ram'] else 'NO cabe'} · {'compat' if e['compatible'] else 'INCOMPAT'}")
    else:
        lineas.append("No se encontraron modelos locales.")

    if resultado["sugerencias"]:
        lineas.append("")
        lineas.append("--- Sugerencias (modelos que cabrían) ---")
        for s in resultado["sugerencias"]:
            lineas.append(f"  → {s['modelo']} (req {s['memoria_requerida_gb']} GB): {s['motivo']}")

    return "\n".join(lineas)


if __name__ == "__main__":
    resultado = chequear_modelos_locales()
    if "--json" in sys.argv:
        print(json.dumps(resultado, ensure_ascii=False, indent=1))
    else:
        print(formatear_resultado(resultado))
