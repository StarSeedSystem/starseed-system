#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Monitor de métricas de recursos del sistema para la malla StarSeed.
Recopila CPU, RAM, disco, red; calcula promedios móviles 5/15 min;
detecta umbrales configurables; genera eventos con timestamps.
Compatible macOS, Linux, Android (solo stdlib).
"""
from __future__ import annotations

import json
import os
import platform
import subprocess
import time
from dataclasses import dataclass, field
from datetime import datetime, timezone
from enum import Enum
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple, Union

try:
    import yaml
except ImportError:
    yaml = None


class RecursoTipo(Enum):
    CPU = "cpu"
    MEMORIA = "memoria"
    DISCO = "disco"
    RED = "red"


@dataclass
class UmbralRecurso:
    warning: float
    critical: float


@dataclass
class UmbralConfig:
    cpu: UmbralRecurso = field(default_factory=lambda: UmbralRecurso(70.0, 85.0))
    memoria: UmbralRecurso = field(default_factory=lambda: UmbralRecurso(75.0, 90.0))
    disco: UmbralRecurso = field(default_factory=lambda: UmbralRecurso(80.0, 95.0))
    red: UmbralRecurso = field(default_factory=lambda: UmbralRecurso(50.0, 80.0))

    @classmethod
    def desde_dict(cls, data: Dict[str, Dict[str, float]]) -> "UmbralConfig":
        return cls(
            cpu=UmbralRecurso(**data.get("cpu", {"warning": 70.0, "critical": 85.0})),
            memoria=UmbralRecurso(**data.get("memoria", {"warning": 75.0, "critical": 90.0})),
            disco=UmbralRecurso(**data.get("disco", {"warning": 80.0, "critical": 95.0})),
            red=UmbralRecurso(**data.get("red", {"warning": 50.0, "critical": 80.0})),
        )


@dataclass
class Metrica:
    recurso: RecursoTipo
    valor: float
    timestamp: str = field(default_factory=lambda: datetime.now(timezone.utc).isoformat())


@dataclass
class EventoUmbral:
    recurso: str
    valor: float
    nivel: str  # "warning" | "critical"
    umbral: float
    timestamp: str = field(default_factory=lambda: datetime.now(timezone.utc).isoformat())

    def a_dict(self) -> Dict[str, Any]:
        return {
            "recurso": self.recurso,
            "valor": self.valor,
            "nivel": self.nivel,
            "umbral": self.umbral,
            "timestamp": self.timestamp,
        }


def leer_configuracion_yaml(ruta: str) -> UmbralConfig:
    if yaml is None:
        raise RuntimeError("PyYAML no está instalado. Instala con: pip install pyyaml")
    path = Path(ruta)
    if not path.exists():
        raise FileNotFoundError(f"Archivo de configuración no encontrado: {ruta}")
    with open(path, "r", encoding="utf-8") as f:
        data = yaml.safe_load(f)
    if not isinstance(data, dict):
        raise ValueError("Configuración YAML inválida: se esperaba un diccionario")
    return UmbralConfig.desde_dict(data)


def calcular_promedio_movil(valores: List[float], ventana: int) -> List[Optional[float]]:
    if not valores or ventana <= 0:
        return []
    resultado: List[Optional[float]] = []
    for i in range(len(valores)):
        if i < ventana - 1:
            resultado.append(None)
        else:
            ventana_vals = valores[i - ventana + 1 : i + 1]
            resultado.append(sum(ventana_vals) / len(ventana_vals))
    return resultado


def detectar_umbrales(recurso: str, valor: float, config: UmbralConfig) -> List[EventoUmbral]:
    umbral_map = {
        "cpu": config.cpu,
        "memoria": config.memoria,
        "disco": config.disco,
        "red": config.red,
    }
    umbral = umbral_map.get(recurso)
    if not umbral:
        return []
    eventos: List[EventoUmbral] = []
    if valor >= umbral.critical:
        eventos.append(EventoUmbral(recurso, valor, "critical", umbral.critical))
        eventos.append(EventoUmbral(recurso, valor, "warning", umbral.warning))
    elif valor >= umbral.warning:
        eventos.append(EventoUmbral(recurso, valor, "warning", umbral.warning))
    return eventos


class MetricasRecursos:
    def __init__(self, config: UmbralConfig):
        self.config = config
        self.historial_cpu: List[Tuple[float, float]] = []
        self.historial_memoria: List[Tuple[float, float]] = []
        self.historial_disco: List[Tuple[float, float]] = []
        self.historial_red: List[Tuple[float, float]] = []
        self._ultima_red: Optional[Tuple[float, float]] = None  # (timestamp, bytes_totales)

    def recopilar_cpu(self) -> Metrica:
        valor = _leer_cpu()
        self.historial_cpu.append((time.time(), valor))
        self._podar_historial(self.historial_cpu)
        return Metrica(RecursoTipo.CPU, valor)

    def recopilar_memoria(self) -> Metrica:
        valor = _leer_memoria()
        self.historial_memoria.append((time.time(), valor))
        self._podar_historial(self.historial_memoria)
        return Metrica(RecursoTipo.MEMORIA, valor)

    def recopilar_disco(self) -> Metrica:
        valor = _leer_disco()
        self.historial_disco.append((time.time(), valor))
        self._podar_historial(self.historial_disco)
        return Metrica(RecursoTipo.DISCO, valor)

    def recopilar_red(self) -> Metrica:
        valor = _leer_red(self._ultima_red)
        self._ultima_red = (time.time(), _leer_bytes_red_total())
        self.historial_red.append((time.time(), valor))
        self._podar_historial(self.historial_red)
        return Metrica(RecursoTipo.RED, valor)

    def _podar_historial(self, historial: List[Tuple[float, float]], max_muestras: int = 1000) -> None:
        if len(historial) > max_muestras:
            historial[:] = historial[-max_muestras:]

    def calcular_promedios(self, recurso: str) -> Tuple[Optional[float], Optional[float]]:
        historial_map = {
            "cpu": self.historial_cpu,
            "memoria": self.historial_memoria,
            "disco": self.historial_disco,
            "red": self.historial_red,
        }
        historial = historial_map.get(recurso, [])
        if not historial:
            return (None, None)
        valores = [v for _, v in historial]
        prom_5 = calcular_promedio_movil(valores, 5)[-1] if len(valores) >= 5 else None
        prom_15 = calcular_promedio_movil(valores, 15)[-1] if len(valores) >= 15 else None
        return (prom_5, prom_15)

    def verificar_umbrales(self, recurso: str) -> List[EventoUmbral]:
        historial_map = {
            "cpu": self.historial_cpu,
            "memoria": self.historial_memoria,
            "disco": self.historial_disco,
            "red": self.historial_red,
        }
        historial = historial_map.get(recurso, [])
        if not historial:
            return []
        valor_actual = historial[-1][1]
        return detectar_umbrales(recurso, valor_actual, self.config)

    def obtener_estado_actual(self) -> Dict[str, Dict[str, Any]]:
        estado = {}
        for recurso in ("cpu", "memoria", "disco", "red"):
            historial_map = {
                "cpu": self.historial_cpu,
                "memoria": self.historial_memoria,
                "disco": self.historial_disco,
                "red": self.historial_red,
            }
            historial = historial_map[recurso]
            actual = historial[-1][1] if historial else None
            prom_5, prom_15 = self.calcular_promedios(recurso)
            eventos = self.verificar_umbrales(recurso)
            estado[recurso] = {
                "actual": actual,
                "promedio_5min": prom_5,
                "promedio_15min": prom_15,
                "eventos": [e.a_dict() for e in eventos],
            }
        return estado


def _leer_cpu() -> float:
    sistema = platform.system().lower()
    if sistema == "linux":
        return _leer_cpu_linux()
    elif sistema == "darwin":
        return _leer_cpu_macos()
    else:
        return _leer_cpu_fallback()


_ultimo_cpu_linux: Optional[Tuple[int, int]] = None


def _leer_cpu_linux() -> float:
    global _ultimo_cpu_linux
    try:
        with open("/proc/stat", "r") as f:
            linea = f.readline()
        if not linea.startswith("cpu "):
            return 0.0
        partes = linea.split()
        user, nice, system, idle = map(int, partes[1:5])
        total = user + nice + system + idle
        if _ultimo_cpu_linux is None:
            _ultimo_cpu_linux = (total, idle)
            return 0.0
        total_ant, idle_ant = _ultimo_cpu_linux
        delta_total = total - total_ant
        delta_idle = idle - idle_ant
        _ultimo_cpu_linux = (total, idle)
        if delta_total <= 0:
            return 0.0
        uso = 100.0 * (1.0 - delta_idle / delta_total)
        return max(0.0, min(100.0, uso))
    except Exception:
        return 0.0


def _leer_cpu_macos() -> float:
    try:
        resultado = subprocess.run(
            ["ps", "-A", "-o", "%cpu"],
            capture_output=True, text=True, timeout=2
        )
        lineas = resultado.stdout.strip().split("\n")[1:]  # saltar cabecera
        total = sum(float(l.strip()) for l in lineas if l.strip())
        return max(0.0, min(100.0, total))
    except Exception:
        return 0.0


def _leer_cpu_fallback() -> float:
    try:
        import psutil
        return psutil.cpu_percent(interval=0.1)
    except Exception:
        return 0.0


def _leer_memoria() -> float:
    sistema = platform.system().lower()
    if sistema == "linux":
        return _leer_memoria_linux()
    elif sistema == "darwin":
        return _leer_memoria_macos()
    else:
        try:
            import psutil
            return psutil.virtual_memory().percent
        except Exception:
            return 0.0


def _leer_memoria_linux() -> float:
    try:
        with open("/proc/meminfo", "r") as f:
            contenido = f.read()
        mem_total = mem_available = 0
        for linea in contenido.splitlines():
            if linea.startswith("MemTotal:"):
                mem_total = int(linea.split()[1])
            elif linea.startswith("MemAvailable:"):
                mem_available = int(linea.split()[1])
        if mem_total > 0:
            return 100.0 * (1.0 - mem_available / mem_total)
    except Exception:
        pass
    return 0.0


def _leer_memoria_macos() -> float:
    try:
        resultado = subprocess.run(
            ["vm_stat"], capture_output=True, text=True, timeout=2
        )
        paginas = {}
        for linea in resultado.stdout.splitlines():
            if ":" in linea:
                clave, valor = linea.split(":")
                paginas[clave.strip()] = int(valor.strip().rstrip("."))
        page_size = 4096
        total = (paginas.get("Pages free", 0) + paginas.get("Pages active", 0) +
                 paginas.get("Pages inactive", 0) + paginas.get("Pages speculative", 0) +
                 paginas.get("Pages wired down", 0) + paginas.get("Pages occupied by compressor", 0))
        libre = paginas.get("Pages free", 0) + paginas.get("Pages speculative", 0)
        if total > 0:
            return 100.0 * (1.0 - libre / total)
    except Exception:
        pass
    return 0.0


def _leer_disco() -> float:
    try:
        import shutil
        total, usado, libre = shutil.disk_usage("/")
        if total > 0:
            return 100.0 * usado / total
    except Exception:
        pass
    return 0.0


def _leer_bytes_red_total() -> float:
    sistema = platform.system().lower()
    if sistema == "linux":
        try:
            with open("/proc/net/dev", "r") as f:
                lineas = f.readlines()[2:]  # saltar cabeceras
            total = 0
            for linea in lineas:
                partes = linea.split()
                if len(partes) >= 10 and not partes[0].startswith("lo"):
                    total += int(partes[1]) + int(partes[9])  # rx + tx bytes
            return float(total)
        except Exception:
            return 0.0
    elif sistema == "darwin":
        try:
            resultado = subprocess.run(
                ["netstat", "-ib"], capture_output=True, text=True, timeout=2
            )
            total = 0
            for linea in resultado.stdout.splitlines()[1:]:
                partes = linea.split()
                if len(partes) >= 10 and not partes[0].startswith("lo"):
                    total += int(partes[6]) + int(partes[9])  # ibytes + obytes
            return float(total)
        except Exception:
            return 0.0
    else:
        try:
            import psutil
            contadores = psutil.net_io_counters()
            return float(contadores.bytes_sent + contadores.bytes_recv)
        except Exception:
            return 0.0


def _leer_red(ultima: Optional[Tuple[float, float]]) -> float:
    ahora = time.time()
    bytes_ahora = _leer_bytes_red_total()
    if ultima is None:
        return 0.0
    t_ant, bytes_ant = ultima
    dt = ahora - t_ant
    if dt <= 0:
        return 0.0
    kbps = (bytes_ahora - bytes_ant) / dt / 1024.0  # KB/s
    return max(0.0, kbps)