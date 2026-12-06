#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Prueba de carga pura para Ternary Bonsai 2 Q2_0 en neuronas 4-8GB (capacidad-1002).

Mide tiempo de carga, consumo de memoria y primer token. Sin red, sin credenciales,
solo hardware local. Genera reporte JSON con compatibilidad y rendimiento.
"""

from __future__ import annotations

import json
import os
import subprocess
import sys
import time
from dataclasses import asdict, dataclass
from pathlib import Path
from typing import Optional


@dataclass
class LoadTestResult:
    """Resultado de la prueba de carga del modelo."""
    modelo: str
    cuantizacion: str
    ram_total_gb: float
    ram_libre_gb: float
    carga_exitosa: bool
    tiempo_carga_ms: Optional[float]
    memoria_pico_mb: Optional[float]
    primer_token_ms: Optional[float]
    tokens_por_segundo: Optional[float]
    error: Optional[str] = None


def leer_meminfo() -> tuple[float, float]:
    """Lee MemTotal y MemAvailable de /proc/meminfo en GB. PURA (solo lectura)."""
    try:
        with open("/proc/meminfo", encoding="utf-8") as f:
            texto = f.read()
    except OSError:
        return 0.0, 0.0

    total = 0.0
    libre = 0.0
    for linea in texto.splitlines():
        if linea.startswith("MemTotal:"):
            total = int(linea.split()[1]) / 1024 / 1024
        elif linea.startswith("MemAvailable:"):
            libre = int(linea.split()[1]) / 1024 / 1024
    return total, libre


def encontrar_modelo_q2_0() -> Optional[Path]:
    """Busca el modelo Ternary Bonsai 2 Q2_0 en rutas habituales. PURA (solo fs)."""
    rutas = [
        Path.home() / "modelos" / "bonsai-9b-q2_0.gguf",
        Path.home() / "modelos" / "Ternary-Bonsai-2-9B-Q2_0.gguf",
        Path("/home/starseed/modelos/bonsai-9b.gguf"),
        Path("/home/starseed/modelos/Ternary-Bonsai-2-9B-Q2_0.gguf"),
    ]
    for ruta in rutas:
        if ruta.exists():
            return ruta
    return None


def medir_carga_modelo(ruta_modelo: Path, timeout_s: int = 120) -> LoadTestResult:
    """Mide la carga del modelo con llama-server. Sin red, solo proceso local."""
    ram_total, ram_libre = leer_meminfo()

    if not ruta_modelo.exists():
        return LoadTestResult(
            modelo="Ternary Bonsai 2 9B",
            cuantizacion="Q2_0",
            ram_total_gb=round(ram_total, 2),
            ram_libre_gb=round(ram_libre, 2),
            carga_exitosa=False,
            tiempo_carga_ms=None,
            memoria_pico_mb=None,
            primer_token_ms=None,
            tokens_por_segundo=None,
            error=f"Modelo no encontrado en {ruta_modelo}",
        )

    # Buscar llama-server
    binarios = [
        Path.home() / "herramientas" / "llama.cpp" / "build" / "bin" / "llama-server",
        Path("/home/starseed/herramientas/llama.cpp/build/bin/llama-server"),
        Path("/usr/local/bin/llama-server"),
        Path("/usr/bin/llama-server"),
    ]
    llama_server = next((b for b in binarios if b.exists()), None)

    if not llama_server:
        return LoadTestResult(
            modelo="Ternary Bonsai 2 9B",
            cuantizacion="Q2_0",
            ram_total_gb=round(ram_total, 2),
            ram_libre_gb=round(ram_libre, 2),
            carga_exitosa=False,
            tiempo_carga_ms=None,
            memoria_pico_mb=None,
            primer_token_ms=None,
            tokens_por_segundo=None,
            error="llama-server no encontrado",
        )

    # Iniciar servidor y medir
    puerto = 18791  # Puerto de prueba aislado
    inicio = time.perf_counter()
    proceso = None
    memoria_pico = 0.0
    primer_token = None

    try:
        # Lanzar llama-server en background
        cmd = [
            str(llama_server),
            "--model", str(ruta_modelo),
            "--host", "127.0.0.1",
            "--port", str(puerto),
            "--ctx-size", "4096",
            "--parallel", "1",
            "--n-gpu-layers", "0",
        ]
        proceso = subprocess.Popen(
            cmd,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            text=True,
        )

        # Esperar a que el servidor responda en /health
        salud_ok = False
        for _ in range(timeout_s * 10):
            try:
                import urllib.request
                with urllib.request.urlopen(f"http://127.0.0.1:{puerto}/health", timeout=1) as r:
                    if r.status == 200:
                        salud_ok = True
                        break
            except Exception:
                pass
            time.sleep(0.1)

            # Muestrear memoria del proceso
            if proceso.poll() is not None:
                break
            try:
                import psutil
                p = psutil.Process(proceso.pid)
                mem = p.memory_info().rss / 1024 / 1024  # MB
                if mem > memoria_pico:
                    memoria_pico = mem
            except Exception:
                pass

        if not salud_ok:
            raise RuntimeError("Servidor no respondió en /health")

        tiempo_carga = (time.perf_counter() - inicio) * 1000  # ms

        # Medir primer token
        import urllib.request
        import urllib.parse
        payload = json.dumps({
            "messages": [{"role": "user", "content": "Hola"}],
            "max_tokens": 10,
            "temperature": 0.1,
            "stream": False,
        }).encode()
        req = urllib.request.Request(
            f"http://127.0.0.1:{puerto}/v1/chat/completions",
            data=payload,
            headers={"Content-Type": "application/json"},
        )
        t0 = time.perf_counter()
        with urllib.request.urlopen(req, timeout=30) as r:
            r.read()
        primer_token = (time.perf_counter() - t0) * 1000  # ms

        # Estimar tokens/segundo con una respuesta más larga
        payload2 = json.dumps({
            "messages": [{"role": "user", "content": "Cuenta hasta 20."}],
            "max_tokens": 50,
            "temperature": 0.1,
            "stream": False,
        }).encode()
        req2 = urllib.request.Request(
            f"http://127.0.0.1:{puerto}/v1/chat/completions",
            data=payload2,
            headers={"Content-Type": "application/json"},
        )
        t0 = time.perf_counter()
        with urllib.request.urlopen(req2, timeout=30) as r:
            data = json.loads(r.read().decode())
        t1 = time.perf_counter()
        texto = data.get("choices", [{}])[0].get("message", {}).get("content", "")
        tokens_estimados = len(texto) / 3.5
        tok_s = tokens_estimados / (t1 - t0) if t1 > t0 else 0.0

        return LoadTestResult(
            modelo="Ternary Bonsai 2 9B",
            cuantizacion="Q2_0",
            ram_total_gb=round(ram_total, 2),
            ram_libre_gb=round(ram_libre, 2),
            carga_exitosa=True,
            tiempo_carga_ms=round(tiempo_carga, 1),
            memoria_pico_mb=round(memoria_pico, 1),
            primer_token_ms=round(primer_token, 1),
            tokens_por_segundo=round(tok_s, 1),
        )

    except Exception as e:
        return LoadTestResult(
            modelo="Ternary Bonsai 2 9B",
            cuantizacion="Q2_0",
            ram_total_gb=round(ram_total, 2),
            ram_libre_gb=round(ram_libre, 2),
            carga_exitosa=False,
            tiempo_carga_ms=None,
            memoria_pico_mb=None,
            primer_token_ms=None,
            tokens_por_segundo=None,
            error=str(e),
        )
    finally:
        if proceso and proceso.poll() is None:
            proceso.terminate()
            try:
                proceso.wait(timeout=5)
            except subprocess.TimeoutExpired:
                proceso.kill()


def generar_reporte_json(resultado: LoadTestResult, salida: Optional[Path] = None) -> str:
    """Genera reporte JSON. PURA (solo serialización)."""
    datos = asdict(resultado)
    datos["compatibilidad"] = {
        "ram_suficiente": resultado.ram_libre_gb >= 3.5,
        "modelo_encontrado": resultado.error is None or "no encontrado" not in (resultado.error or ""),
        "llama_server_disponible": resultado.error != "llama-server no encontrado",
    }
    datos["rendimiento"] = {
        "carga_rapida_ms": resultado.tiempo_carga_ms is not None and resultado.tiempo_carga_ms < 30000,
        "primer_token_rapido_ms": resultado.primer_token_ms is not None and resultado.primer_token_ms < 5000,
        "throughput_aceptable": resultado.tokens_por_segundo is not None and resultado.tokens_por_segundo > 5.0,
    }
    json_str = json.dumps(datos, ensure_ascii=False, indent=2)
    if salida:
        salida.write_text(json_str, encoding="utf-8")
    return json_str


def main() -> int:
    """Ejecuta la prueba completa e imprime JSON."""
    ruta_modelo = encontrar_modelo_q2_0()
    resultado = medir_carga_modelo(ruta_modelo) if ruta_modelo else LoadTestResult(
        modelo="Ternary Bonsai 2 9B",
        cuantizacion="Q2_0",
        ram_total_gb=0.0,
        ram_libre_gb=0.0,
        carga_exitosa=False,
        tiempo_carga_ms=None,
        memoria_pico_mb=None,
        primer_token_ms=None,
        tokens_por_segundo=None,
        error="Modelo Q2_0 no encontrado en rutas habituales",
    )
    print(generar_reporte_json(resultado))
    return 0 if resultado.carga_exitosa else 1


if __name__ == "__main__":
    sys.exit(main())
