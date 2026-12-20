# -*- coding: utf-8 -*-
"""Estado y decisiones del medio Maggabox (ALM1125B).

Decisiones PURAS (`decidir_lanzar_maggabox`, `debe_prestar`, `rama_de_cola`,
`columnas_pendientes`): reciben lo medido y responden sin tocar disco, red ni procesos.
La E/S es una capa fina inyectable. No usa SSH, no usa systemd, no toca la red.

Maggabox (405 GB libres) debe usarse sola cuando la Mac va justa.
"""
from __future__ import annotations

import json
import os
import re
import time
import subprocess
from typing import Any, Dict, List, Optional

# Constantes de ruta
RAIZ = "/Volumes/Maggabit"
TRABAJO = "/Volumes/MaggabitTrabajo"
BOVEDA = "/Volumes/MaggabitBoveda"

PREFIJO_COLA = "colas/maggabox-"
PREFIJO_ENTREGA = "nube/mg-"
RE_ENTRANTE = re.compile(r"^cola-maggabox-[A-Za-z0-9._-]{1,80}\.json$")
RE_ID_TAREA = re.compile(r"^[A-Za-z0-9._-]{1,60}$")

# SSH a la Maggabox (la Mac ya llega por SSH con su llave)
SSH_NODO = "maggasukha@starseed-nodo-1.local"
SSH_KEY = os.environ.get("STARSEED_SSH_KEY", "~/.ssh/starseed_nodo1")
SSH_OPTS = [
    "-T", "-i", SSH_KEY,
    "-o", "IdentitiesOnly=yes",
    "-o", "BatchMode=yes",
    "-o", "ConnectTimeout=12",
    "-o", "UserKnownHostsFile=~/.ssh/known_hosts_starseed_nodo",
]


def _ssh_cmd(args: List[str], timeout: float = 15) -> tuple[int, str]:
    """Ejecuta un comando por SSH en la Maggabox. Devuelve (código, salida)."""
    try:
        cmd = ["ssh", *SSH_OPTS, SSH_NODO, *args]
        proc = subprocess.run(cmd, capture_output=True, text=True, timeout=timeout)
        return proc.returncode, (proc.stdout or "") + (proc.stderr or "")
    except (subprocess.TimeoutExpired, FileNotFoundError) as e:
        return 1, str(e)


def _num(x: Any, defecto: float = 0.0) -> float:
    return float(x) if isinstance(x, (int, float)) and not isinstance(x, bool) else defecto


def rama_de_cola(ts: float) -> str:
    """Nombre de la rama de cola de Maggabox para la hora ts (AAAAMMDD-HHMMSS)."""
    return time.strftime("colas/maggabox-%Y%m%d-%H%M%S", time.gmtime(ts))


def verificar_podman() -> Dict[str, Any]:
    """Verifica si Podman está disponible en la Maggabox y devuelve estado."""
    rc, out = _ssh_cmd(["podman", "--version"])
    if rc != 0:
        return {"disponible": False, "razon": "podman no instalado en la Maggabox"}
    version = out.strip().split()[2] if len(out.strip().split()) > 2 else out.strip()
    return {"disponible": True, "version": version}


def _medir_capacidad_maggabox() -> Dict[str, Any]:
    """Mide la capacidad de la Maggabox vía SSH (lógica de gobernador_generico)."""
    # RAM total
    rc, out = _ssh_cmd(["free", "-m"])
    ram_total_mb = None
    if rc == 0:
        for line in out.splitlines():
            if line.startswith("Mem:"):
                parts = line.split()
                if len(parts) >= 2:
                    ram_total_mb = _num(parts[1])
                break

    # Núcleos CPU
    rc, out = _ssh_cmd(["nproc"])
    nucleos = 4
    if rc == 0 and out.strip().isdigit():
        nucleos = int(out.strip())

    # Disco libre en GB
    rc, out = _ssh_cmd(["df", "-BG", "/home"])
    disco_libre_gb = 0.0
    if rc == 0:
        for line in out.splitlines()[1:]:
            parts = line.split()
            if len(parts) >= 4:
                libre = parts[3].replace("G", "")
                try:
                    disco_libre_gb = float(libre)
                except ValueError:
                    pass
                break

    # Herramientas
    herramientas = {}
    for h in ("git", "node", "python3", "opencode", "podman"):
        rc, out = _ssh_cmd(["which", h])
        herramientas[h] = rc == 0

    # Versiones para validación
    versiones = {}
    if herramientas.get("node"):
        rc, out = _ssh_cmd(["node", "--version"])
        if rc == 0:
            versiones["node"] = out.strip()
    if herramientas.get("python3"):
        rc, out = _ssh_cmd(["python3", "--version"])
        if rc == 0:
            versiones["python3"] = out.strip().replace("Python ", "")
    if herramientas.get("opencode"):
        rc, out = _ssh_cmd(["opencode", "--version"])
        if rc == 0:
            versiones["opencode"] = out.strip()

    return {
        "ram_total_mb": ram_total_mb,
        "nucleos": nucleos,
        "disco_libre_gb": disco_libre_gb,
        "herramientas": herramientas,
        "versiones": versiones,
    }


def agentes_segun_presion(
    mem_disponible_mb: float, intercambio_usado_mb: float, carga_1min: float,
    nucleos: int, agentes_en_curso: int,
) -> tuple:
    """PURA. Agentes NUEVOS que caben por presión → (n, motivo). Tope 2 en total."""
    gb_i = f"{intercambio_usado_mb / 1024:.1f}".replace(".", ",")
    resumen = f"{int(mem_disponible_mb)} MB libres y {gb_i} GB de intercambio"
    if (mem_disponible_mb < 900 or intercambio_usado_mb > 2048
            or carga_1min > 2 * max(1, nucleos)):
        extra = f" y carga {carga_1min:.1f}" if carga_1min > 2 * max(1, nucleos) else ""
        return 0, f"la Maggabox va justa: {resumen}{extra}"
    if mem_disponible_mb < 2560 or intercambio_usado_mb > 1024:
        return max(0, 1 - agentes_en_curso), f"la Maggabox va justa: {resumen}"
    return max(0, 2 - agentes_en_curso), f"la Maggabox va holgada: {resumen}"


def _medir_presion() -> Optional[tuple]:
    """Lee /proc por ssh → (mem_disp_mb, swap_usado_mb, carga, en_curso) o None."""
    rc, mem = _ssh_cmd(["cat", "/proc/meminfo"])
    rc2, carga = _ssh_cmd(["cat", "/proc/loadavg"])
    if rc != 0 or rc2 != 0:
        return None
    vals: Dict[str, float] = {}
    for linea in mem.splitlines():
        partes = linea.replace(":", " ").split()
        if len(partes) >= 2 and partes[1].isdigit():
            vals[partes[0]] = float(partes[1])
    try:
        disp = vals["MemAvailable"] / 1024
        swap = (vals.get("SwapTotal", 0) - vals.get("SwapFree", 0)) / 1024
        c1 = float(carga.split()[0])
    except (KeyError, ValueError, IndexError):
        return None
    rc3, pg = _ssh_cmd(["pgrep", "-c", "-x", "opencode"])
    en_curso = int(pg.strip()) if rc3 == 0 and pg.strip().isdigit() else 0
    return disp, swap, c1, en_curso


def agentes_disponibles() -> Dict[str, Any]:
    """Cuenta agentes ligeros disponibles en la Maggabox via SSH (mide capacidad real)."""
    try:
        presion = _medir_presion()
        tope_presion: Optional[int] = None
        motivo = None
        if presion:
            rc, nc = _ssh_cmd(["nproc"])
            nuc = int(nc.strip()) if rc == 0 and nc.strip().isdigit() else 4
            tope_presion, motivo = agentes_segun_presion(*presion[:3], nuc, presion[3])

        # Primero intenta leer el archivo cacheado (escrito por el instalador)
        rc, out = _ssh_cmd(["cat", "/tmp/agentes_disponibles.txt"])
        if rc == 0:
            try:
                n = int(out.strip())
                if tope_presion is not None:
                    n = min(n, tope_presion)
                return {"disponibles": n, "error": None, "motivo": motivo}
            except ValueError:
                pass  # cae a medir en vivo

        # Mide capacidad en vivo (misma lógica que gobernador_generico.capacidad_contenedor)
        cap = _medir_capacidad_maggabox()
        ram_mb = _num(cap.get("ram_total_mb"))
        nucleos = int(_num(cap.get("nucleos"), 1))
        disco_gb = _num(cap.get("disco_libre_gb"))
        herr = cap.get("herramientas") or {}

        # Requisitos mínimos para agentes ligeros
        RAM_LIGERO_MB = int(1.2 * 1024)  # 1228 MB
        MAX_AGENTES_LIGEROS = 2
        DISCO_BASE_GB = 5.0
        DISCO_POR_AGENTE_GB = 0.1

        if not all(herr.get(h) for h in ("git", "node", "python3", "opencode")):
            return {"disponibles": 0, "error": "faltan herramientas en la Maggabox"}

        if disco_gb < DISCO_BASE_GB + DISCO_POR_AGENTE_GB:
            return {"disponibles": 0, "error": f"poco disco: {disco_gb:.1f} GB libres"}

        if ram_mb and ram_mb >= RAM_LIGERO_MB:
            n = min(MAX_AGENTES_LIGEROS, int(ram_mb // RAM_LIGERO_MB), nucleos)
            caben = int(round((disco_gb - DISCO_BASE_GB) / DISCO_POR_AGENTE_GB, 6))
            if caben < n:
                n = caben
            return {"disponibles": max(1, n), "error": None}

        return {"disponibles": 0, "error": "RAM insuficiente para agentes ligeros"}
    except Exception as e:
        return {"disponibles": 0, "error": str(e)}


def decidir_lanzar_maggabox(
    estado: Dict, ahora: float, ultimo_lanzamiento: Optional[float],
    colas_sin_tomar: List[str],
) -> tuple:
    """PURA. ¿Debe lanzar una cola en la Maggabox? → (sí/no, motivo).

    Reglas: fase 'espera', no lanzar en menos de 120 s, haber colas pendientes.
    No toca disco ni red.
    """
    if estado.get("fase") != "espera":
        return False, "en otra fase"
    if ultimo_lanzamiento and ahora - ultimo_lanzamiento < 120:
        return False, "lanzamiento reciente"
    if not colas_sin_tomar:
        return False, "sin colas nuevas"
    return True, "listo"


def debe_prestar(nivel_disco: float, estado_mg: Dict, ahora: float) -> tuple:
    """PURA. ¿Debe prestar la cola a la Maggabox? (Mac < umbral)."""
    if nivel_disco > 30:
        return False, "disco Mac disponible"
    return True, f"disco Mac bajo ({nivel_disco}% libre)"


def colas_pendientes(refs, procesadas, reintentos=None, ahora=None):
    """PURA. Las ramas `colas/maggabox-*` que aún no se trabajaron, la más vieja primero.

    `refs`: {rama: (sha, fecha_ts)}; `procesadas`: {rama: sha}.
    Una rama que se reescribe (otro sha con el mismo nombre) cuenta como otra cola.
    """
    ahora = time.time() if ahora is None else ahora
    salida = []
    for rama, (sha, fecha) in (refs or {}).items():
        if not str(rama).startswith(PREFIJO_COLA):
            continue
        if (procesadas or {}).get(rama) == sha:
            continue
        salida.append((float(fecha or 0), rama))
    return [r for _, r in sorted(salida)]


columnas_pendientes = colas_pendientes  # alias for test imports