#!/usr/bin/env python3
"""Capacidades de nodos (CAP1206 · 2026-12-08): sondea cada nodo y guarda el catálogo en ~/.starseed/espacios/capacidades.json.

El director audiovisual declara qué necesita cada tipo de paso (render, música con ACE-Step, transcripción,
montaje con ffmpeg, agente de texto) y pide el espacio con `ESP.pedir(..., necesita=["blender")]`; si ningún
nodo tiene la herramienta, la petición queda «sin_nodo» con el motivo y la orden exacta para instalarla.
"""
from __future__ import annotations

import json
import os
import subprocess
import sys
import time
from typing import Any, Dict, List, Optional

AQUI = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(os.path.dirname(AQUI))

CAPITALES = {
    "mac": "Mac",
    "maggabox": "Maggabox", 
    "a1": "A1",
    "cloudroom": "Cloudroom"
}

ORDEN_MEDIR = ("export LC_ALL=C; cut -d' ' -f1 /proc/loadavg; free -m | awk '/^Mem:/{print $7} /^Swap:/{print $2\" \"$3}'; pgrep -x blender | wc -l; nproc")

MB = os.path.expanduser("~/.starseed/herramientas/mb.sh")
CARPETA_CAPACIDADES = os.path.expanduser("~/.starseed/espacios")
RUTA_CAPACIDADES = os.path.join(CARPETA_CAPACIDADES, "capacidades.json")
CADUCIDAD_S = 6 * 3600


def _sale(cmd: List[str], timeout: int = 25) -> tuple[int, str]:
    try:
        r = subprocess.run(cmd, capture_output=True, text=True, timeout=timeout, stdin=subprocess.DEVNULL)
        return r.returncode, r.stdout or ""
    except (OSError, subprocess.SubprocessError):
        return 1, ""


def saber_blender() -> Optional[str]:
    rc, out = _sale(["which", "blender"])
    return out.strip() if rc == 0 else None


def saber_ffmpeg() -> Optional[str]:
    rc, out = _sale(["which", "ffmpeg"])
    return out.strip() if rc == 0 else None


def saber_nproc() -> Optional[int]:
    rc, out = _sale(["nproc"])
    return int(out.strip()) if rc == 0 and out.strip().isdigit() else None


def saber_claude_linea() -> bool:
    rc, _ = _sale(["which", "claude"])
    return rc == 0


def saber_gemini_linea() -> bool:
    rc, _ = _sale(["which", "gemini"])
    return rc == 0


def saber_acestep() -> bool:
    path = os.path.expanduser("~/.starseed/arsenal/acestep.cpp/build/ace-synth")
    return os.path.isfile(path) and os.access(path, os.X_OK)


def saber_manim() -> bool:
    rc, _ = _sale([sys.executable, "-c", "import manim; print(manim.__version__)"])
    return rc == 0


def saber_librosa() -> bool:
    rc, _ = _sale([sys.executable, "-c", "import librosa; print(librosa.__version__)"])
    return rc == 0


def saber_venv_estudio() -> bool:
    path = os.path.expanduser("~/.starseed/venvs/estudio/bin/python")
    return os.path.isfile(path)


def _sale_remoto(nodo: str, orden: str, timeout: int = 40) -> tuple[int, str]:
    if nodo == "maggabox":
        return _sale([MB, orden], timeout=timeout)
    if nodo == "a1":
        try:
            if AQUI not in sys.path:
                sys.path.insert(0, AQUI)
            import oracle_nodo as O
            rc, out = O.ssh(orden, timeout=timeout)
            return rc, out or ""
        except Exception:
            return 1, ""
    return 1, ""


def medir_remoto(nodo: str) -> Dict[str, Any]:
    orden = "export LC_ALL=C; cut -d' ' -f1 /proc/loadavg; free -m | awk '/^Mem:/{print $7} /^Swap:/{print $2\" \"$3}'; pgrep -x blender | wc -l; nproc"
    rc, out = _sale_remoto(nodo, orden, timeout=30)
    if rc != 0 or not out.strip():
        return {"alcanzable": False}
    
    l = [x.strip() for x in (out or "").strip().splitlines() if x.strip()]
    if len(l) < 5:
        return {"nodo": nodo, "alcanzable": False, "error": "salida insuficiente: %d líneas" % len(l)}
    
    try:
        carga_str = l[-5]
        ram_str = l[-4]
        swap_st_su = l[-3].split()
        nb_str = l[-2]
        nucleos_str = l[-1]
        
        carga = float(carga_str)
        ram = float(ram_str)
        st_su = [float(x) for x in swap_st_su] if len(swap_st_su) >= 2 else [0.0, 0.0]
        st, su = st_su[0], st_su[1]
        nb = int(nb_str) if nb_str.isdigit() else 0
        nucleos = int(nucleos_str) if nucleos_str.isdigit() else 1
    except (IndexError, ValueError):
        return {"nodo": nodo, "alcanzable": False, "error": "formato inesperado"}
    
    return {
        "nodo": nodo,
        "alcanzable": True,
        "carga": carga,
        "nucleos": nucleos,
        "ram_libre_mb": ram,
        "presion": None,
        "swap_pct": (100.0 * su / st) if st else 0.0,
        "procesos": ["Blender"] if nb else [],
        "conversando": False
    }


def sondear_mac() -> Dict[str, Any]:
    info = {
        "nodo": "mac",
        "alcanzable": True,
        "nucleos": os.cpu_count() or 8,
        "ram_total_mb": None,
        "ram_libre_mb": None,
        "swap_pct": None,
        "carga": None,
        "disco_libre_gb": None,
    }
    
    try:
        import psutil
        mem = psutil.virtual_memory()
        info["ram_total_mb"] = int(mem.total / 1024 / 1024)
        info["ram_libre_mb"] = int(mem.available / 1024 / 1024)
    except ImportError:
        with open("/proc/meminfo", "r") as f:
            for line in f:
                if line.startswith("MemTotal:"):
                    info["ram_total_mb"] = int(line.split()[1])
                elif line.startswith("MemAvailable:"):
                    info["ram_libre_mb"] = int(line.split()[1])
    
    try:
        with open("/proc/loadavg", "r") as f:
            info["carga"] = float(f.read().split()[0])
    except (OSError, ValueError):
        pass
    
    try:
        stat = os.statvfs("/")
        info["disco_libre_gb"] = int(stat.f_bavail * stat.f_frsize / 1024 / 1024 / 1024)
    except OSError:
        pass
    
    return info


def sondear_maggabox() -> Dict[str, Any]:
    info = {
        "nodo": "maggabox",
        "alcanzable": True,
        "blender": saber_blender(),
        "version_blender": None,
        "ffmpeg": saber_ffmpeg(),
        "claude": saber_claude_linea(),
        "gemini": saber_gemini_linea(),
        "acestep": saber_acestep(),
        "manim": saber_manim(),
        "librosa": saber_librosa(),
        "venv_estudio": saber_venv_estudio(),
        "nucleos": saber_nproc(),
        "ram_libre_mb": None,
        "disco_libre_gb": None,
    }
    
    if info["blender"]:
        rc, out = _sale(["blender", "--version"])
        if rc == 0:
            for line in out.splitlines():
                if "blender" in line.lower():
                    info["version_blender"] = line.strip()
                    break
    
    rc, out = _sale_remoto("maggabox", "free -m | awk '/^Mem:/{print $7}'", timeout=20)
    if rc == 0 and out.strip():
        try:
            info["ram_libre_mb"] = int(out.strip().split()[0])
        except ValueError:
            pass
    
    rc, out = _sale_remoto("maggabox", "df -BG / | tail -1 | awk '{print $4}'", timeout=20)
    if rc == 0 and out.strip():
        try:
            info["disco_libre_gb"] = int(out.strip().rstrip("G"))
        except ValueError:
            pass
    
    return info


def sondear_a1() -> Dict[str, Any]:
    info = {
        "nodo": "a1",
        "alcanzable": True,
        "blender": None,
        "ffmpeg": None,
        "claude": saber_claude_linea(),
        "gemini": saber_gemini_linea(),
        "acestep": None,
        "manim": None,
        "librosa": None,
        "venv_estudio": None,
        "nucleos": saber_nproc(),
        "ram_libre_mb": None,
        "disco_libre_gb": None,
    }
    
    rc, out = _sale_remoto("a1", "which blender 2>/dev/null || echo ''", timeout=10)
    if rc == 0 and out.strip():
        info["blender"] = out.strip()
    
    rc, out = _sale_remoto("a1", "which ffmpeg 2>/dev/null || echo ''", timeout=10)
    if rc == 0 and out.strip():
        info["ffmpeg"] = out.strip()
    
    medida = medir_remoto("a1")
    if medida.get("alcanzable"):
        info["carga"] = medida.get("carga")
        info["ram_libre_mb"] = medida.get("ram_libre_mb")
        info["swap_pct"] = medida.get("swap_pct")
        info["nucleos"] = medida.get("nucleos")
    
    return info


def sondear_cloudroom() -> Dict[str, Any]:
    info = {
        "nodo": "cloudroom",
        "alcanzable": True,
        "tipo": "agentes_codigo",
        "blender": False,
        "ffmpeg": saber_ffmpeg(),
        "claude": False,
        "gemini": False,
        "acestep": False,
        "manim": saber_manim(),
        "librosa": saber_librosa(),
        "venv_estudio": saber_venv_estudio(),
        "nucleos": saber_nproc(),
        "ram_libre_mb": None,
        "disco_libre_gb": None,
        "cupo_diario": None,
        "hilos_libres": None,
    }
    
    cupo_path = os.path.expanduser("~/.starseed/cloudroom-hilos.json")
    if os.path.exists(cupo_path):
        try:
            with open(cupo_path, "r", encoding="utf-8") as f:
                hilos = json.load(f)
            if isinstance(hilos, list):
                activos = [h for h in hilos if isinstance(h, dict) and h.get("tarea") and not h.get("final")]
                info["hilos_libres"] = max(0, len(activos))
        except (OSError, ValueError):
            pass
    
    rc_venvs = _sale(["ls", os.path.expanduser("~/.local/bin")], timeout=10)
    if rc_venvs == 0 and "room-cli" in rc_venvs[1]:
        rc, out = _sale(["room-cli", "cloud", "status", "--json"], timeout=10)
        if rc == 0:
            try:
                estatus = json.loads(out)
                total = estatus.get("totalThreads") or estatus.get("total") or 100
                usados = len([h for h in estatus.get("threads", []) if h.get("status") not in ("completed", "completed", "done")])
                info["cupo_diario"] = max(0, int(total) - usados)
                info["hilos_libres"] = max(0, info.get("hilos_libres", 0) or 0)
            except (json.JSONDecodeError, TypeError):
                pass
    
    return info


def capacidades_actualizadas() -> Dict[str, Any]:
    ahora = time.time()
    medidas = {}
    
    medidas["mac"] = sondear_mac()
    medidas["mac"]["uuid"] = "mac"
    medidas["mac"]["tipo"] = "estacion_de_trabajo"
    
    medidas["maggabox"] = sondear_maggabox()
    medidas["maggabox"]["uuid"] = "maggabox"
    medidas["maggabox"]["tipo"] = "nodo_linux"
    
    medidas["a1"] = sondear_a1()
    medidas["a1"]["uuid"] = "a1"
    medidas["a1"]["tipo"] = "servidor_datacenter"
    
    medidas["cloudroom"] = sondear_cloudroom()
    medidas["cloudroom"]["uuid"] = "cloudroom"
    medidas["cloudroom"]["tipo"] = "nube_agentes"
    
    return {
        "version": 1,
        "timestamp": time.strftime("%Y-%m-%dT%H:%M:%S", time.localtime(ahora)),
        "caducidad": ahora + CADUCIDAD_S,
        "nodos": medidas
    }


def leer_capacidades() -> Optional[Dict[str, Any]]:
    if not os.path.exists(RUTA_CAPACIDADES):
        return None
    try:
        with open(RUTA_CAPACIDADES, "r", encoding="utf-8") as f:
            datos = json.load(f)
        if isinstance(datos, dict):
            caducidad = datos.get("caducidad", 0)
            if time.time() < caducidad:
                return datos
    except (OSError, ValueError, TypeError):
        pass
    return None


def guardar_capacidades(datos: Dict[str, Any]) -> None:
    os.makedirs(CARPETA_CAPACIDADES, exist_ok=True)
    tmp = RUTA_CAPACIDADES + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(datos, f, ensure_ascii=False, indent=2)
    os.replace(tmp, RUTA_CAPACIDADES)


def sondear() -> Dict[str, Any]:
    nodos_a_sondear = ["maggabox", "a1", "mac"]
    nodos_disponibles = []
    
    for nodo in nodos_a_sondear:
        rc, _ = _sale_remoto(nodo, "echo alive", timeout=5)
        if rc == 0:
            nodos_disponibles.append(nodo)
    
    cap = capacidades_actualizadas()
    guardar_capacidades(cap)
    return cap


def obtener_capacidades() -> Dict[str, Any]:
    existentes = leer_capacidades()
    if existentes is None:
        existentes = sondear()
    return existentes


def herramientas_disponibles(nodo: str) -> Dict[str, Any]:
    cap = obtener_capacidades()
    nodo_data = cap.get("nodos", {}).get(nodo, {})
    return {
        "blender": bool(nodo_data.get("blender")),
        "version_blender": nodo_data.get("version_blender"),
        "ffmpeg": bool(nodo_data.get("ffmpeg")),
        "claude": bool(nodo_data.get("claude")),
        "gemini": bool(nodo_data.get("gemini")),
        "acestep": bool(nodo_data.get("acestep")),
        "manim": bool(nodo_data.get("manim")),
        "librosa": bool(nodo_data.get("librosa")),
    }


def filtrar_nodos_por_herramienta(herramienta: str, cap: Optional[Dict[str, Any]] = None) -> List[Dict[str, Any]]:
    cap = cap or obtener_capacidades()
    nodos = []
    for uuid, data in cap.get("nodos", {}).items():
        if data.get("alcanzable") and data.get(herramienta):
            nodos.append({
                "uuid": uuid,
                "nombre": CAPITALES.get(uuid, uuid),
                "capacidad": herramienta,
                "nucleos": data.get("nucleos"),
                "ram_libre_mb": data.get("ram_libre_mb"),
                "disco_libre_gb": data.get("disco_libre_gb"),
                "carga": data.get("carga")
            })
    nodos.sort(key=lambda x: -(x.get("ram_libre_mb") or 0))
    return nodos


if __name__ == "__main__":
    cap = sondear()
    print(json.dumps(cap, ensure_ascii=False, indent=2))