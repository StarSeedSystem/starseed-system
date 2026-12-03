#!/usr/bin/env python3
"""
Estadísticas básicas de red y sistema para StarSeed OS.

Recolecta métricas locales sin conexiones externas: uso de memoria, CPU, disco,
interfaces de red y estado de servicios locales. Diseñado para ser llamado desde
el indicador de recursos de IA o desde la línea de comandos.
"""

from __future__ import annotations

import json
import platform
import shutil
import subprocess
import sys
import time
from dataclasses import asdict, dataclass
from pathlib import Path
from typing import Any


@dataclass
class MemoriaSistema:
    """Uso de memoria del sistema (RAM)."""
    total_gb: float
    libre_gb: float
    usado_gb: float
    porcentaje_usado: float


@dataclass
class DiscoSistema:
    """Uso de disco de la partición raíz."""
    total_gb: float
    libre_gb: float
    usado_gb: float
    porcentaje_usado: float


@dataclass
class CpuSistema:
    """Estado de la CPU."""
    nucleos_logicos: int
    nucleos_fisicos: int | None
    frecuencia_actual_mhz: float | None
    frecuencia_max_mhz: float | None
    carga_1m: float | None
    carga_5m: float | None
    carga_15m: float | None


@dataclass
class InterfazRed:
    """Información de una interfaz de red."""
    nombre: str
    tipo: str  # "ethernet", "wifi", "loopback", "otro"
    ipv4: list[str]
    ipv6: list[str]
    mac: str | None
    estado: str  # "up", "down", "unknown"
    velocidad_mbps: int | None


@dataclass
class ServicioLocal:
    """Estado de un servicio local (puerto, proceso)."""
    nombre: str
    puerto: int
    proceso: str | None
    pid: int | None
    escuchando: bool


@dataclass
class EstadisticasCompletas:
    """Todas las estadísticas reunidas."""
    timestamp: float
    hostname: str
    sistema_operativo: str
    arquitectura: str
    memoria: MemoriaSistema
    disco: DiscoSistema
    cpu: CpuSistema
    interfaces: list[InterfazRed]
    servicios: list[ServicioLocal]


def obtener_memoria() -> MemoriaSistema:
    """Lee /proc/meminfo en Linux o usa psutil/vm_stat en macOS."""
    sistema = platform.system().lower()

    if sistema == "linux":
        try:
            with open("/proc/meminfo", "r") as f:
                lineas = f.readlines()
            datos = {}
            for linea in lineas:
                if ":" in linea:
                    clave, valor = linea.split(":", 1)
                    datos[clave.strip()] = int(valor.split()[0])  # KB
            total_kb = datos.get("MemTotal", 0)
            libre_kb = datos.get("MemAvailable", datos.get("MemFree", 0))
            usado_kb = total_kb - libre_kb
            return MemoriaSistema(
                total_gb=round(total_kb / 1024 / 1024, 2),
                libre_gb=round(libre_kb / 1024 / 1024, 2),
                usado_gb=round(usado_kb / 1024 / 1024, 2),
                porcentaje_usado=round(usado_kb / total_kb * 100, 1) if total_kb > 0 else 0.0,
            )
        except Exception:
            pass

    elif sistema == "darwin":
        try:
            # vm_stat da páginas de 4KB
            rc, salida, _ = ejecutar_comando(["vm_stat"])
            if rc == 0:
                paginas = {}
                for linea in salida.splitlines():
                    if ":" in linea:
                        clave, valor = linea.split(":", 1)
                        paginas[clave.strip()] = int(valor.strip().rstrip("."))
                tamano_pagina = 4096
                libre = (paginas.get("Pages free", 0) + paginas.get("Pages speculative", 0)) * tamano_pagina
                activo = paginas.get("Pages active", 0) * tamano_pagina
                inactivo = paginas.get("Pages inactive", 0) * tamano_pagina
                cableado = paginas.get("Pages wired down", 0) * tamano_pagina
                compresionado = paginas.get("Pages occupied by compressor", 0) * tamano_pagina
                total = libre + activo + inactivo + cableado + compresionado
                usado = total - libre
                return MemoriaSistema(
                    total_gb=round(total / 1024 / 1024 / 1024, 2),
                    libre_gb=round(libre / 1024 / 1024 / 1024, 2),
                    usado_gb=round(usado / 1024 / 1024 / 1024, 2),
                    porcentaje_usado=round(usado / total * 100, 1) if total > 0 else 0.0,
                )
        except Exception:
            pass

    # Fallback genérico
    try:
        import psutil  # type: ignore
        mem = psutil.virtual_memory()
        return MemoriaSistema(
            total_gb=round(mem.total / 1024 / 1024 / 1024, 2),
            libre_gb=round(mem.available / 1024 / 1024 / 1024, 2),
            usado_gb=round(mem.used / 1024 / 1024 / 1024, 2),
            porcentaje_usado=round(mem.percent, 1),
        )
    except Exception:
        return MemoriaSistema(0.0, 0.0, 0.0, 0.0)


def obtener_disco(ruta: str = "/") -> DiscoSistema:
    """Uso de disco de la ruta dada."""
    try:
        uso = shutil.disk_usage(ruta)
        return DiscoSistema(
            total_gb=round(uso.total / 1024 / 1024 / 1024, 2),
            libre_gb=round(uso.free / 1024 / 1024 / 1024, 2),
            usado_gb=round((uso.total - uso.free) / 1024 / 1024 / 1024, 2),
            porcentaje_usado=round((uso.total - uso.free) / uso.total * 100, 1) if uso.total > 0 else 0.0,
        )
    except Exception:
        return DiscoSistema(0.0, 0.0, 0.0, 0.0)


def obtener_cpu() -> CpuSistema:
    """Información de la CPU."""
    nucleos_logicos = 0
    nucleos_fisicos = None
    frecuencia_actual = None
    frecuencia_max = None
    carga_1m = carga_5m = carga_15m = None

    sistema = platform.system().lower()

    if sistema == "linux":
        try:
            with open("/proc/cpuinfo", "r") as f:
                contenido = f.read()
            nucleos_logicos = contenido.count("processor\t:")
            # Núcleos físicos únicos
            ids_fisicos = set()
            for linea in contenido.splitlines():
                if linea.startswith("physical id"):
                    ids_fisicos.add(linea.split(":")[1].strip())
            if ids_fisicos:
                nucleos_fisicos = len(ids_fisicos)
            # Frecuencias
            try:
                with open("/proc/cpuinfo", "r") as f:
                    for linea in f:
                        if "cpu MHz" in linea and frecuencia_actual is None:
                            frecuencia_actual = float(linea.split(":")[1].strip())
                        if "max MHz" in linea or "cpu MHz" in linea:
                            val = float(linea.split(":")[1].strip())
                            if frecuencia_max is None or val > frecuencia_max:
                                frecuencia_max = val
            except Exception:
                pass
        except Exception:
            pass

        # Load average
        try:
            with open("/proc/loadavg", "r") as f:
                partes = f.read().split()
                carga_1m = float(partes[0])
                carga_5m = float(partes[1])
                carga_15m = float(partes[2])
        except Exception:
            pass

    elif sistema == "darwin":
        try:
            rc, salida, _ = ejecutar_comando(["sysctl", "-n", "hw.ncpu"])
            if rc == 0:
                nucleos_logicos = int(salida.strip())
            rc, salida, _ = ejecutar_comando(["sysctl", "-n", "hw.physicalcpu"])
            if rc == 0:
                nucleos_fisicos = int(salida.strip())
            rc, salida, _ = ejecutar_comando(["sysctl", "-n", "hw.cpufrequency_max"])
            if rc == 0:
                frecuencia_max = int(salida.strip()) / 1_000_000  # Hz -> MHz
        except Exception:
            pass
        try:
            rc, salida, _ = ejecutar_comando(["sysctl", "-n", "vm.loadavg"])
            if rc == 0:
                # Formato: { 1.23 1.45 1.67 }
                import re
                nums = re.findall(r"[\d.]+", salida)
                if len(nums) >= 3:
                    carga_1m, carga_5m, carga_15m = map(float, nums[:3])
        except Exception:
            pass

    # Fallback psutil
    if nucleos_logicos == 0:
        try:
            import psutil  # type: ignore
            nucleos_logicos = psutil.cpu_count(logical=True) or 0
            nucleos_fisicos = psutil.cpu_count(logical=False)
            freqs = psutil.cpu_freq()
            if freqs:
                frecuencia_actual = freqs.current
                frecuencia_max = freqs.max
            carga = psutil.getloadavg()
            carga_1m, carga_5m, carga_15m = carga
        except Exception:
            pass

    return CpuSistema(
        nucleos_logicos=nucleos_logicos,
        nucleos_fisicos=nucleos_fisicos,
        frecuencia_actual_mhz=frecuencia_actual,
        frecuencia_max_mhz=frecuencia_max,
        carga_1m=carga_1m,
        carga_5m=carga_5m,
        carga_15m=carga_15m,
    )


def obtener_interfaces_red() -> list[InterfazRed]:
    """Lista interfaces de red con sus IPs y estado."""
    interfaces: list[InterfazRed] = []
    sistema = platform.system().lower()

    if sistema == "linux":
        try:
            rc, salida, _ = ejecutar_comando(["ip", "-j", "addr", "show"])
            if rc == 0:
                import json as json_mod
                datos = json_mod.loads(salida)
                for iface in datos:
                    nombre = iface.get("ifname", "")
                    if nombre == "lo":
                        continue
                    flags = iface.get("flags", [])
                    estado = "up" if "UP" in flags else "down"
                    tipo = "ethernet"
                    if nombre.startswith("wl") or nombre.startswith("wlan"):
                        tipo = "wifi"
                    elif nombre.startswith("docker") or nombre.startswith("veth") or nombre.startswith("br-"):
                        tipo = "virtual"

                    ipv4 = []
                    ipv6 = []
                    mac = iface.get("address")
                    for addr in iface.get("addr_info", []):
                        if addr.get("family") == "inet":
                            ipv4.append(addr.get("local", ""))
                        elif addr.get("family") == "inet6":
                            ipv6.append(addr.get("local", ""))

                    interfaces.append(InterfazRed(
                        nombre=nombre,
                        tipo=tipo,
                        ipv4=ipv4,
                        ipv6=ipv6,
                        mac=mac,
                        estado=estado,
                        velocidad_mbps=None,  # Requiere ethtool
                    ))
        except Exception:
            pass

    elif sistema == "darwin":
        try:
            rc, salida, _ = ejecutar_comando(["networksetup", "-listallhardwareports"])
            if rc == 0:
                # Parseo simple de la salida
                lineas = salida.splitlines()
                nombre_actual = ""
                dispositivo_actual = ""
                mac_actual = ""
                for linea in lineas:
                    if linea.startswith("Hardware Port:"):
                        nombre_actual = linea.split(":", 1)[1].strip()
                    elif linea.startswith("Device:"):
                        dispositivo_actual = linea.split(":", 1)[1].strip()
                    elif linea.startswith("Ethernet Address:"):
                        mac_actual = linea.split(":", 1)[1].strip()
                        if nombre_actual and dispositivo_actual:
                            # Obtener IPs con ifconfig
                            rc2, ip_salida, _ = ejecutar_comando(["ifconfig", dispositivo_actual])
                            ipv4, ipv6 = [], []
                            estado = "down"
                            if rc2 == 0:
                                for l in ip_salida.splitlines():
                                    if "status: active" in l:
                                        estado = "up"
                                    if "inet " in l and "inet6" not in l:
                                        ipv4.append(l.split("inet ")[1].split()[0])
                                    if "inet6 " in l:
                                        ipv6.append(l.split("inet6 ")[1].split()[0])
                            tipo = "ethernet"
                            if "Wi-Fi" in nombre_actual or "AirPort" in nombre_actual:
                                tipo = "wifi"
                            interfaces.append(InterfazRed(
                                nombre=dispositivo_actual,
                                tipo=tipo,
                                ipv4=ipv4,
                                ipv6=ipv6,
                                mac=mac_actual,
                                estado=estado,
                                velocidad_mbps=None,
                            ))
        except Exception:
            pass

    # Fallback psutil
    if not interfaces:
        try:
            import psutil  # type: ignore
            for nombre, addrs in psutil.net_if_addrs().items():
                if nombre == "lo":
                    continue
                ipv4, ipv6, mac = [], [], None
                for addr in addrs:
                    if addr.family.name == "AF_INET":
                        ipv4.append(addr.address)
                    elif addr.family.name == "AF_INET6":
                        ipv6.append(addr.address)
                    elif addr.family.name == "AF_LINK":
                        mac = addr.address
                stats = psutil.net_if_stats().get(nombre)
                estado = "up" if stats and stats.isup else "down"
                tipo = "wifi" if nombre.startswith(("wl", "wlan", "Wi-Fi")) else "ethernet"
                interfaces.append(InterfazRed(
                    nombre=nombre,
                    tipo=tipo,
                    ipv4=ipv4,
                    ipv6=ipv6,
                    mac=mac,
                    estado=estado,
                    velocidad_mbps=stats.speed if stats else None,
                ))
        except Exception:
            pass

    return interfaces


def obtener_servicios_locales(puertos: list[int] | None = None) -> list[ServicioLocal]:
    """Comprueba si hay servicios escuchando en puertos locales."""
    if puertos is None:
        puertos = [3000, 4000, 4480, 8000, 8080, 8790, 9002, 9003, 11434]  # Puertos comunes del OS

    servicios: list[ServicioLocal] = []
    sistema = platform.system().lower()

    for puerto in puertos:
        escuchando = False
        pid = None
        proceso = None

        if sistema == "linux":
            try:
                rc, salida, _ = ejecutar_comando(["ss", "-ltnp", f"sport = :{puerto}"])
                if rc == 0 and salida.strip():
                    for linea in salida.splitlines()[1:]:  # Saltar cabecera
                        if f":{puerto} " in linea:
                            escuchando = True
                            # Extraer PID y nombre de proceso
                            import re
                            m = re.search(r"pid=(\d+),comm=([^,]+)", linea)
                            if m:
                                pid = int(m.group(1))
                                proceso = m.group(2).strip('"')
                            break
            except Exception:
                pass
        elif sistema == "darwin":
            try:
                rc, salida, _ = ejecutar_comando(["lsof", "-i", f"tcp:{puerto}", "-sTCP:LISTEN", "-P", "-n"])
                if rc == 0 and salida.strip():
                    lineas = salida.splitlines()
                    if len(lineas) > 1:
                        partes = lineas[1].split()
                        if len(partes) >= 2:
                            proceso = partes[0]
                            pid = int(partes[1])
                            escuchando = True
            except Exception:
                pass

        # Fallback psutil
        if not escuchando:
            try:
                import psutil  # type: ignore
                for conn in psutil.net_connections(kind="inet"):
                    laddr = getattr(conn, "laddr", None)
                    if laddr:
                        port = getattr(laddr, "port", None)
                        if port is None and isinstance(laddr, tuple) and len(laddr) >= 2:
                            port = laddr[1]
                        if port == puerto and getattr(conn, "status", "") == "LISTEN":
                            escuchando = True
                            pid = getattr(conn, "pid", None)
                            if pid:
                                try:
                                    proceso = psutil.Process(pid).name()
                                except Exception:
                                    proceso = "desconocido"
                            break
            except Exception:
                pass

        servicios.append(ServicioLocal(
            nombre=f"puerto-{puerto}",
            puerto=puerto,
            proceso=proceso,
            pid=pid,
            escuchando=escuchando,
        ))

    return servicios


def ejecutar_comando(argv: list[str], timeout: float = 5.0) -> tuple[int, str, str]:
    """Ejecuta un comando y devuelve (código, stdout, stderr)."""
    try:
        proc = subprocess.run(
            argv,
            capture_output=True,
            text=True,
            timeout=timeout,
            check=False,
        )
        return proc.returncode, proc.stdout, proc.stderr
    except subprocess.TimeoutExpired:
        return -1, "", f"Timeout ({timeout}s)"
    except Exception as e:
        return -1, "", str(e)


def recopilar_estadisticas(puertos_extra: list[int] | None = None) -> EstadisticasCompletas:
    """Recopila todas las estadísticas en un solo objeto."""
    puertos = [3000, 4000, 4480, 8000, 8080, 8790, 9002, 9003, 11434]
    if puertos_extra:
        puertos.extend(puertos_extra)

    return EstadisticasCompletas(
        timestamp=time.time(),
        hostname=platform.node(),
        sistema_operativo=f"{platform.system()} {platform.release()}",
        arquitectura=platform.machine(),
        memoria=obtener_memoria(),
        disco=obtener_disco(),
        cpu=obtener_cpu(),
        interfaces=obtener_interfaces_red(),
        servicios=obtener_servicios_locales(puertos),
    )


def main() -> int:
    """Punto de entrada CLI: imprime JSON a stdout."""
    import argparse

    parser = argparse.ArgumentParser(description="Estadísticas básicas de sistema y red (solo local)")
    parser.add_argument("--puerto", "-p", type=int, action="append", help="Puertos extra a comprobar")
    parser.add_argument("--compacto", "-c", action="store_true", help="Salida compacta (solo resumen)")
    args = parser.parse_args()

    stats = recopilar_estadisticas(args.puerto)

    if args.compacto:
        # Salida resumida para el indicador de IA
        resumen = {
            "memoria": {
                "total_gb": stats.memoria.total_gb,
                "libre_gb": stats.memoria.libre_gb,
                "porcentaje_usado": stats.memoria.porcentaje_usado,
            },
            "disco": {
                "total_gb": stats.disco.total_gb,
                "libre_gb": stats.disco.libre_gb,
                "porcentaje_usado": stats.disco.porcentaje_usado,
            },
            "cpu": {
                "nucleos": stats.cpu.nucleos_logicos,
                "carga_1m": stats.cpu.carga_1m,
            },
            "servicios_activos": sum(1 for s in stats.servicios if s.escuchando),
            "interfaces_up": sum(1 for i in stats.interfaces if i.estado == "up"),
        }
        json.dump(resumen, sys.stdout, ensure_ascii=False, separators=(",", ":"))
    else:
        # Salida completa
        json.dump(asdict(stats), sys.stdout, ensure_ascii=False, indent=2)
    print()  # newline final
    return 0


if __name__ == "__main__":
    sys.exit(main())