#!/usr/bin/env python3
"""Catálogo de capacidades de nodos (NOD1206B): sondea mac, maggabox, a1 y guarda en
~/.starseed/espacios/capacidades.json con caducidad de 6 h. Cloudroom entra como nodo de
agentes de código (cupo diario y hilos libres), no de render.
"""
from __future__ import annotations

import json
import os
import shutil
import subprocess
import sys
import time
from dataclasses import dataclass, asdict
from typing import Any, Callable, Dict, List, Optional

AQUI = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(os.path.dirname(AQUI))
DIR_ESPACIOS = os.path.expanduser("~/.starseed/espacios")
RUTA_CAPACIDADES = os.path.join(DIR_ESPACIOS, "capacidades.json")
CADUCIDAD_S = 6 * 3600
MB = os.path.expanduser("~/.starseed/herramientas/mb.sh")
NODOS_RENDER = ("mac", "maggabox", "a1")
NODOS_CODIGO = ("cloudroom",)


@dataclass
class CapacidadNodo:
    nodo: str
    tipo: str
    blender: Optional[Dict[str, Any]] = None
    ffmpeg: Optional[str] = None
    manim: Optional[str] = None
    librosa: Optional[str] = None
    acestep: Optional[str] = None
    claude_cli: Optional[str] = None
    gemini_cli: Optional[str] = None
    nucleos: int = 0
    ram_libre_mb: int = 0
    disco_libre_gb: float = 0.0
    actualizado: float = 0.0
    error: Optional[str] = None

    def tiene(self, herramienta: str) -> bool:
        h = herramienta.lower()
        if h == "blender":
            return self.blender is not None
        if h == "ffmpeg":
            return self.ffmpeg is not None
        if h == "manim":
            return self.manim is not None
        if h == "librosa":
            return self.librosa is not None
        if h == "acestep":
            return self.acestep is not None
        if h == "claude":
            return self.claude_cli is not None
        if h == "gemini":
            return self.gemini_cli is not None
        return False

    def version(self, herramienta: str) -> Optional[str]:
        h = herramienta.lower()
        info = getattr(self, h, None)
        if isinstance(info, dict):
            return info.get("version")
        if isinstance(info, str):
            return info
        return None

    def orden_instalacion(self, herramienta: str) -> Optional[str]:
        h = herramienta.lower()
        if h == "blender":
            if self.tipo == "mac":
                return "brew install --cask blender"
            if self.tipo == "linux":
                return "snap install blender --classic  # o: apt install blender"
        if h == "ffmpeg":
            if self.tipo == "mac":
                return "brew install ffmpeg"
            if self.tipo == "linux":
                return "apt install ffmpeg"
        if h == "manim":
            return "pip install manim"
        if h == "librosa":
            return "pip install librosa"
        if h == "acestep":
            return "cd ~/StarSeed-almacen/arsenal/acestep.cpp && make  # requiere CUDA"
        if h == "claude":
            return "npm install -g @anthropic-ai/claude-code"
        if h == "gemini":
            return "npm install -g @google/generative-ai-cli"
        return None


def _ejecutar(cmd: List[str], timeout: int = 15) -> tuple[int, str]:
    try:
        r = subprocess.run(cmd, capture_output=True, text=True, timeout=timeout, stdin=subprocess.DEVNULL)
        return r.returncode, (r.stdout or "").strip()
    except (OSError, subprocess.SubprocessError, subprocess.TimeoutExpired):
        return 1, ""


def _version_blender(ruta: str) -> Optional[str]:
    rc, out = _ejecutar([ruta, "--version"], timeout=10)
    if rc == 0:
        for line in out.splitlines():
            if "blender" in line.lower():
                parts = line.split()
                for p in parts:
                    if p[0].isdigit() and "." in p:
                        return p
    return None


def _sondear_mac(ssh_fn: Optional[Callable] = None) -> CapacidadNodo:
    cap = CapacidadNodo(nodo="mac", tipo="mac", actualizado=time.time())
    try:
        cap.nucleos = os.cpu_count() or 8
    except Exception:
        cap.nucleos = 8
    try:
        import psutil
        vm = psutil.virtual_memory()
        cap.ram_libre_mb = vm.available // (1024 * 1024)
        du = psutil.disk_usage("/")
        cap.disco_libre_gb = round(du.free / (1024**3), 1)
    except Exception:
        pass
    for nombre, cmd in (
        ("blender", ["blender", "--version"]),
        ("ffmpeg", ["ffmpeg", "-version"]),
        ("manim", [sys.executable, "-m", "manim", "--version"]),
        ("librosa", [sys.executable, "-c", "import librosa; print(librosa.__version__)"]),
        ("acestep", [os.path.expanduser("~/StarSeed-almacen/arsenal/acestep.cpp/build/ace-synth"), "--version"]),
        ("claude_cli", ["claude", "--version"]),
        ("gemini_cli", ["gemini", "--version"]),
    ):
        if nombre == "blender":
            for ruta in ("/Applications/Blender.app/Contents/MacOS/Blender",
                         "/usr/local/bin/blender", "/opt/homebrew/bin/blender", shutil.which("blender")):
                if ruta and os.path.exists(ruta):
                    ver = _version_blender(ruta)
                    if ver:
                        cap.blender = {"version": ver, "ruta": ruta}
                    break
        elif nombre == "acestep":
            rc, out = _ejecutar(cmd)
            if rc == 0 and out:
                cap.acestep = out.splitlines()[0]
        else:
            rc, out = _ejecutar(cmd)
            if rc == 0 and out:
                setattr(cap, nombre, out.splitlines()[0])
    return cap


def _sondear_maggabox(ssh_fn: Optional[Callable] = None) -> CapacidadNodo:
    cap = CapacidadNodo(nodo="maggabox", tipo="linux", actualizado=time.time())
    def _ssh(cmd, **kw):
        return subprocess.run(cmd, **kw)
    run_ssh = ssh_fn or _ssh
    try:
        rc, out = run_ssh([MB, "nproc"], capture_output=True, text=True, timeout=15)
        if rc == 0 and out.strip().isdigit():
            cap.nucleos = int(out.strip())
    except Exception:
        pass
    try:
        rc, out = run_ssh([MB, "free -m | awk '/^Mem:/{print $7}'"], capture_output=True, text=True, timeout=15)
        if rc == 0 and out.strip().isdigit():
            cap.ram_libre_mb = int(out.strip())
    except Exception:
        pass
    try:
        rc, out = run_ssh([MB, "df -BG / | awk 'NR==2{print $4}' | sed 's/G//'"], capture_output=True, text=True, timeout=15)
        if rc == 0 and out.strip().isdigit():
            cap.disco_libre_gb = float(out.strip())
    except Exception:
        pass
    for nombre, cmd in (
        ("blender", "~/StarSeed-almacen/arsenal/blender/blender --version"),
        ("ffmpeg", "ffmpeg -version"),
        ("manim", "python3 -m manim --version"),
        ("librosa", "python3 -c 'import librosa; print(librosa.__version__)'"),
        ("acestep", "~/StarSeed-almacen/arsenal/acestep.cpp/build/ace-synth --version"),
        ("claude_cli", "claude --version"),
        ("gemini_cli", "gemini --version"),
    ):
        rc, out = run_ssh([MB, cmd], capture_output=True, text=True, timeout=15)
        if rc == 0 and out.strip():
            if nombre == "blender":
                ver = None
                for line in out.splitlines():
                    if "blender" in line.lower():
                        parts = line.split()
                        for p in parts:
                            if p[0].isdigit() and "." in p:
                                ver = p
                                break
                if ver:
                    cap.blender = {"version": ver, "ruta": "~/StarSeed-almacen/arsenal/blender/blender"}
            else:
                setattr(cap, nombre, out.splitlines()[0])
    return cap


def _sondear_a1(ssh_fn: Optional[Callable] = None) -> CapacidadNodo:
    cap = CapacidadNodo(nodo="a1", tipo="linux", actualizado=time.time())
    run_ssh = ssh_fn
    if run_ssh is None:
        try:
            if AQUI not in sys.path:
                sys.path.insert(0, AQUI)
            import oracle_nodo as O
            run_ssh = O.ssh
        except Exception:
            cap.error = "sin oracle_nodo"
            return cap
    try:
        rc, out = run_ssh("nproc", timeout=15)
        if rc == 0 and out.strip().isdigit():
            cap.nucleos = int(out.strip())
    except Exception:
        pass
    try:
        rc, out = run_ssh("free -m | awk '/^Mem:/{print $7}'", timeout=15)
        if rc == 0 and out.strip().isdigit():
            cap.ram_libre_mb = int(out.strip())
    except Exception:
        pass
    try:
        rc, out = run_ssh("df -BG / | awk 'NR==2{print $4}' | sed 's/G//'", timeout=15)
        if rc == 0 and out.strip().isdigit():
            cap.disco_libre_gb = float(out.strip())
    except Exception:
        pass
    for nombre, cmd in (
        ("blender", "blender --version"),
        ("ffmpeg", "ffmpeg -version"),
        ("manim", "python3 -m manim --version"),
        ("librosa", "python3 -c 'import librosa; print(librosa.__version__)'"),
        ("acestep", "~/acestep.cpp/build/ace-synth --version"),
        ("claude_cli", "claude --version"),
        ("gemini_cli", "gemini --version"),
    ):
        rc, out = run_ssh(cmd, timeout=15)
        if rc == 0 and out.strip():
            if nombre == "blender":
                ver = None
                for line in out.splitlines():
                    if "blender" in line.lower():
                        parts = line.split()
                        for p in parts:
                            if p[0].isdigit() and "." in p:
                                ver = p
                                break
                if ver:
                    cap.blender = {"version": ver, "ruta": "blender"}
            else:
                setattr(cap, nombre, out.splitlines()[0])
    return cap


def _sondear_cloudroom() -> CapacidadNodo:
    cap = CapacidadNodo(nodo="cloudroom", tipo="nube", actualizado=time.time())
    try:
        if AQUI not in sys.path:
            sys.path.insert(0, AQUI)
        import contenedores_nube as CN
        inv = CN.inventario()
        for c in inv.get("contenedores", []):
            if c.get("id") == "cloudroom":
                cap.nucleos = c.get("agentes_libres", 0)
                cap.ram_libre_mb = 8192  # Cloudroom tiene 8 GB por hilo
                cap.disco_libre_gb = 50.0  # Estimado
                cap.claude_cli = "disponible" if c.get("servicio") == "claude" else None
                cap.gemini_cli = "disponible" if c.get("servicio") in ("gemini", "opencode") else None
                break
    except Exception as e:
        cap.error = str(e)
    return cap


def sondear_todos(ssh_fn: Optional[Callable] = None,
                  mac_fn: Optional[Callable] = None,
                  maggabox_fn: Optional[Callable] = None,
                  a1_fn: Optional[Callable] = None,
                  cloudroom_fn: Optional[Callable] = None) -> Dict[str, CapacidadNodo]:
    return {
        "mac": (mac_fn or _sondear_mac)(ssh_fn),
        "maggabox": (maggabox_fn or _sondear_maggabox)(ssh_fn),
        "a1": (a1_fn or _sondear_a1)(ssh_fn),
        "cloudroom": (cloudroom_fn or _sondear_cloudroom)(),
    }


def cargar_capacidades(ruta: str = RUTA_CAPACIDADES) -> Dict[str, Any]:
    if not os.path.exists(ruta):
        return {}
    try:
        with open(ruta, encoding="utf-8") as f:
            return json.load(f)
    except (OSError, json.JSONDecodeError):
        return {}


def guardar_capacidades(datos: Dict[str, Any], ruta: str = RUTA_CAPACIDADES) -> None:
    os.makedirs(os.path.dirname(ruta), exist_ok=True)
    tmp = ruta + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(datos, f, ensure_ascii=False, indent=1)
    os.replace(tmp, ruta)


def capacidades_vigentes(ruta: str = RUTA_CAPACIDADES, ahora: Optional[float] = None) -> Dict[str, CapacidadNodo]:
    ahora = time.time() if ahora is None else ahora
    crudo = cargar_capacidades(ruta)
    nodos = crudo.get("nodos", {})
    vigentes = {}
    for nodo_id, info in nodos.items():
        if ahora - float(info.get("actualizado", 0)) <= CADUCIDAD_S:
            vigentes[nodo_id] = CapacidadNodo(**info)
    return vigentes


def actualizar_si_caducado(ruta: str = RUTA_CAPACIDADES,
                           ssh_fn: Optional[Callable] = None,
                           ahora: Optional[float] = None) -> Dict[str, CapacidadNodo]:
    ahora = time.time() if ahora is None else ahora
    vigentes = capacidades_vigentes(ruta, ahora)
    if len(vigentes) == 4:
        return vigentes
    nuevas = sondear_todos(ssh_fn)
    datos = {"nodos": {k: asdict(v) for k, v in nuevas.items()}, "actualizado": ahora}
    guardar_capacidades(datos, ruta)
    return nuevas


def filtrar_por_herramienta(nodos: Dict[str, CapacidadNodo], necesita: List[str]) -> List[CapacidadNodo]:
    candidatos = []
    for cap in nodos.values():
        if all(cap.tiene(h) for h in necesita):
            candidatos.append(cap)
    candidatos.sort(key=lambda c: (-c.ram_libre_mb, -c.nucleos))
    return candidatos


def mejor_nodo_para(nodos: Dict[str, CapacidadNodo], necesita: List[str]) -> Optional[CapacidadNodo]:
    candidatos = filtrar_por_herramienta(nodos, necesita)
    return candidatos[0] if candidatos else None


def main(argv: List[str]) -> int:
    if not argv or argv[0] == "actualizar":
        caps = actualizar_si_caducado()
        for k, v in caps.items():
            print(f"{k}: blender={v.version('blender')}, ffmpeg={v.ffmpeg is not None}, "
                  f"manim={v.manim is not None}, librosa={v.librosa is not None}, "
                  f"acestep={v.acestep is not None}, claude={v.claude_cli is not None}, "
                  f"gemini={v.gemini_cli is not None}, núcleos={v.nucleos}, "
                  f"RAM={v.ram_libre_mb}MB, disco={v.disco_libre_gb}GB")
        return 0
    if argv[0] == "filtrar":
        necesita = argv[1].split(",") if len(argv) > 1 else []
        caps = capacidades_vigentes()
        for c in filtrar_por_herramienta(caps, necesita):
            print(f"{c.nodo}: RAM={c.ram_libre_mb}MB, núcleos={c.nucleos}")
        return 0
    if argv[0] == "mejor":
        necesita = argv[1].split(",") if len(argv) > 1 else []
        caps = capacidades_vigentes()
        m = mejor_nodo_para(caps, necesita)
        if m:
            print(m.nodo)
        else:
            print("sin_nodo")
        return 0
    print("Uso: capacidades_nodos.py [actualizar|filtrar <herramientas>|mejor <herramientas>]")
    return 1


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
