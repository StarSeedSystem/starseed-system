#!/usr/bin/env python3
"""Catálogo de capacidades por nodo (NOD1206B): sondea mac, maggabox, a1 y cloudroom
y guarda en ~/.starseed/espacios/capacidades.json con caducidad de 6 h.

Qué detecta por nodo:
- blender y versión
- ffmpeg
- venv de estudio (manim, librosa)
- acestep
- claude y gemini de línea de órdenes
- núcleos, RAM libre, disco libre
- cloudroom: cupo diario y hilos libres (agentes de código, no render)
"""
from __future__ import annotations

import json
import os
import shutil
import subprocess
import sys
import time
from typing import Any, Callable, Dict, List, Optional

AQUI = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(os.path.dirname(AQUI))
DIR_ESPACIOS = os.environ.get("STARSEED_ESPACIOS") or os.path.expanduser("~/.starseed/espacios")
RUTA_CAPACIDADES = os.path.join(DIR_ESPACIOS, "capacidades.json")
CADUCIDAD_S = 6 * 3600
NODOS = ("mac", "maggabox", "a1", "cloudroom")

MB = os.path.expanduser("~/.starseed/herramientas/mb.sh")


def _sh(args, timeout=20, cwd=None, entrada=None):
    try:
        p = subprocess.run(args, capture_output=True, text=True, timeout=timeout, cwd=cwd, input=entrada)
        return p.returncode, (p.stdout or "").strip(), (p.stderr or "").strip()
    except Exception as e:
        return 1, "", f"{type(e).__name__}: {e}"


def _json(url, token=None, timeout=12):
    import urllib.request
    cab = {"User-Agent": "StarSeed-Mando/1.0"}
    if token:
        cab["Authorization"] = "Bearer " + token
    try:
        with urllib.request.urlopen(urllib.request.Request(url, headers=cab), timeout=timeout) as r:
            return json.loads(r.read().decode("utf-8", "replace")), None
    except Exception as e:
        return None, f"{type(e).__name__}"


# ───────────────────────── decisiones puras ─────────────────────────

def version_blender(salida: str) -> str:
    """PURA. Extrae versión de `blender --version` o `blender -v`."""
    for linea in (salida or "").splitlines():
        linea = linea.strip()
        if "Blender" in linea:
            partes = linea.split()
            for i, p in enumerate(partes):
                if p == "Blender" and i + 1 < len(partes):
                    return partes[i + 1]
    return ""


def version_ffmpeg(salida: str) -> str:
    """PURA. Extrae versión de `ffmpeg -version`."""
    for linea in (salida or "").splitlines():
        if linea.startswith("ffmpeg version"):
            partes = linea.split()
            if len(partes) >= 3:
                return partes[2]
    return ""


def tiene_paquete_venv(salida_pip: str, nombre: str) -> bool:
    """PURA. ¿El paquete está en la salida de `pip list`?"""
    nombre_low = nombre.lower()
    for linea in (salida_pip or "").splitlines():
        partes = linea.split()
        if partes and partes[0].lower() == nombre_low:
            return True
    return False


def parse_capacidades_mac(datos: Dict[str, Any]) -> Dict[str, Any]:
    """PURA. Convierte datos crudos de la Mac en ficha de capacidades."""
    return {
        "nodo": "mac",
        "blender": datos.get("blender", ""),
        "ffmpeg": datos.get("ffmpeg", ""),
        "venv_manim": datos.get("venv_manim", False),
        "venv_librosa": datos.get("venv_librosa", False),
        "acestep": datos.get("acestep", False),
        "claude_cli": datos.get("claude_cli", False),
        "gemini_cli": datos.get("gemini_cli", False),
        "nucleos": int(datos.get("nucleos", 0)),
        "ram_libre_mb": int(datos.get("ram_libre_mb", 0)),
        "disco_libre_gb": float(datos.get("disco_libre_gb", 0.0)),
    }


def parse_capacidades_maggabox(datos: Dict[str, Any]) -> Dict[str, Any]:
    """PURA. Convierte datos crudos de Maggabox en ficha de capacidades."""
    return {
        "nodo": "maggabox",
        "blender": datos.get("blender", ""),
        "ffmpeg": datos.get("ffmpeg", ""),
        "venv_manim": datos.get("venv_manim", False),
        "venv_librosa": datos.get("venv_librosa", False),
        "acestep": datos.get("acestep", False),
        "claude_cli": datos.get("claude_cli", False),
        "gemini_cli": datos.get("gemini_cli", False),
        "nucleos": int(datos.get("cpu", 0)),
        "ram_libre_mb": int(datos.get("ramLibreMb", 0)),
        "disco_libre_gb": float(datos.get("discoLibreGb", 0.0)),
    }


def parse_capacidades_a1(datos: Dict[str, Any]) -> Dict[str, Any]:
    """PURA. Convierte datos crudos del A1 en ficha de capacidades."""
    return {
        "nodo": "a1",
        "blender": datos.get("blender", ""),
        "ffmpeg": datos.get("ffmpeg", ""),
        "venv_manim": datos.get("venv_manim", False),
        "venv_librosa": datos.get("venv_librosa", False),
        "acestep": datos.get("acestep", False),
        "claude_cli": datos.get("claude_cli", False),
        "gemini_cli": datos.get("gemini_cli", False),
        "nucleos": int(datos.get("nucleos", 0)),
        "ram_libre_mb": int(datos.get("ram_libre_mb", 0)),
        "disco_libre_gb": float(datos.get("disco_libre_gb", 0.0)),
    }


def parse_capacidades_cloudroom(datos: Dict[str, Any]) -> Dict[str, Any]:
    """PURA. Convierte datos crudos de Cloudroom en ficha de capacidades (solo agentes de código)."""
    hilos = int(datos.get("hilos_libres", 0))
    cupo_dia = int(datos.get("cupo_dia", 0))
    return {
        "nodo": "cloudroom",
        "blender": "",
        "ffmpeg": "",
        "venv_manim": False,
        "venv_librosa": False,
        "acestep": False,
        "claude_cli": False,
        "gemini_cli": False,
        "nucleos": 0,
        "ram_libre_mb": 0,
        "disco_libre_gb": 0.0,
        "hilos_libres": hilos,
        "cupo_diario": cupo_dia,
        "es_render": False,
    }


def filtrar_por_necesita(capacidades: List[Dict[str, Any]], necesita: List[str]) -> List[Dict[str, Any]]:
    """PURA. Filtra nodos que tienen TODAS las herramientas en `necesita` y los ordena por carga (menor primero)."""
    def tiene_herramienta(cap, herramienta):
        h = herramienta.lower()
        if h == "blender":
            return bool(cap.get("blender"))
        if h == "ffmpeg":
            return bool(cap.get("ffmpeg"))
        if h == "manim":
            return bool(cap.get("venv_manim"))
        if h == "librosa":
            return cap.get("venv_librosa", False)
        if h == "acestep":
            return cap.get("acestep", False)
        if h == "claude":
            return cap.get("claude_cli", False)
        if h == "gemini":
            return cap.get("gemini_cli", False)
        return False

    filtrados = [c for c in capacidades if all(tiene_herramienta(c, h) for h in necesita)]
    # Ordenar por carga estimada: menos núcleos ocupados = más libre
    # Usamos disco_libre_gb como proxy inverso de carga (más libre = menos cargado)
    filtrados.sort(key=lambda c: (-(c.get("disco_libre_gb", 0) or 0), -(c.get("ram_libre_mb", 0) or 0)))
    return filtrados


def orden_instalacion(herramienta: str, nodo: str) -> str:
    """PURA. Orden exacta para instalar la herramienta en el nodo."""
    h = herramienta.lower()
    if h == "blender":
        if nodo == "mac":
            return "brew install --cask blender"
        if nodo == "maggabox":
            return "sudo apt update && sudo apt install -y blender"
        if nodo == "a1":
            return "sudo apt update && sudo apt install -y blender"
    if h == "ffmpeg":
        if nodo == "mac":
            return "brew install ffmpeg"
        if nodo in ("maggabox", "a1"):
            return "sudo apt update && sudo apt install -y ffmpeg"
    if h == "manim":
        return "python3 -m venv ~/.starseed/venvs/estudio && ~/.starseed/venvs/estudio/bin/pip install manim"
    if h == "librosa":
        return "python3 -m venv ~/.starseed/venvs/estudio && ~/.starseed/venvs/estudio/bin/pip install librosa"
    if h == "acestep":
        if nodo == "mac":
            return "git clone https://github.com/ACE-Step/ACE-Step.git ~/ACE-Step && cd ~/ACE-Step && pip install -e ."
        if nodo in ("maggabox", "a1"):
            return "git clone https://github.com/ACE-Step/ACE-Step.git ~/ACE-Step && cd ~/ACE-Step && pip install -e ."
    if h == "claude":
        return "npm install -g @anthropic-ai/claude-code"
    if h == "gemini":
        return "npm install -g @google/gemini-cli"
    return ""


# ───────────────────────── sondas ─────────────────────────

def sondear_mac(ssh_fn: Optional[Callable] = None) -> Dict[str, Any]:
    """Sondea la Mac local."""
    datos = {}
    # blender
    rc, out, _ = _sh(["blender", "--version"])
    if rc == 0:
        datos["blender"] = version_blender(out)
    # ffmpeg
    rc, out, _ = _sh(["ffmpeg", "-version"])
    if rc == 0:
        datos["ffmpeg"] = version_ffmpeg(out)
    # venv estudio
    venv = os.path.expanduser("~/.starseed/venvs/estudio")
    if os.path.isdir(venv):
        pip = os.path.join(venv, "bin", "pip")
        rc, out, _ = _sh([pip, "list"])
        if rc == 0:
            datos["venv_manim"] = tiene_paquete_venv(out, "manim")
            datos["venv_librosa"] = tiene_paquete_venv(out, "librosa")
    # acestep
    datos["acestep"] = os.path.isdir(os.path.expanduser("~/ACE-Step"))
    # claude cli
    rc, _, _ = _sh(["claude", "--version"])
    datos["claude_cli"] = rc == 0
    # gemini cli
    rc, _, _ = _sh(["gemini", "--version"])
    datos["gemini_cli"] = rc == 0
    # núcleos, RAM, disco
    datos["nucleos"] = os.cpu_count() or 0
    try:
        import psutil
        mem = psutil.virtual_memory()
        datos["ram_libre_mb"] = int(mem.available / 1024 / 1024)
        disk = psutil.disk_usage("/")
        datos["disco_libre_gb"] = round(disk.free / 1024 / 1024 / 1024, 1)
    except Exception:
        # fallback sin psutil
        rc, out, _ = _sh(["sysctl", "-n", "hw.ncpu"])
        if rc == 0 and out.isdigit():
            datos["nucleos"] = int(out)
        rc, out, _ = _sh(["vm_stat"])
        # approx
        datos.setdefault("ram_libre_mb", 0)
        rc, out, _ = _sh(["df", "-BG", "/"])
        for line in out.splitlines()[1:]:
            parts = line.split()
            if len(parts) >= 4:
                datos["disco_libre_gb"] = float(parts[3].rstrip("G"))
                break
    return parse_capacidades_mac(datos)


def sondear_maggabox(ssh_fn: Optional[Callable] = None) -> Dict[str, Any]:
    """Sondea Maggabox vía SSH (usa mb.sh). ssh_fn debe devolver (rc, salida)."""
    def run_remoto(cmd):
        if ssh_fn:
            try:
                return ssh_fn(cmd)
            except Exception:
                return 1, ""
        rc, out, _ = _sh([MB, cmd], timeout=30)
        return rc, out

    datos = {}
    rc, out = run_remoto("blender --version")
    if rc == 0:
        datos["blender"] = version_blender(out)
    rc, out = run_remoto("ffmpeg -version")
    if rc == 0:
        datos["ffmpeg"] = version_ffmpeg(out)
    # venv
    rc, out = run_remoto("test -d ~/.starseed/venvs/estudio && ~/.starseed/venvs/estudio/bin/pip list || true")
    if rc == 0 and out:
        datos["venv_manim"] = tiene_paquete_venv(out, "manim")
        datos["venv_librosa"] = tiene_paquete_venv(out, "librosa")
    else:
        datos["venv_manim"] = False
        datos["venv_librosa"] = False
    # acestep
    rc, out = run_remoto("test -d ~/ACE-Step && echo SI || echo NO")
    datos["acestep"] = "SI" in out
    # claude
    rc, out = run_remoto("which claude")
    datos["claude_cli"] = rc == 0
    # gemini
    rc, out = run_remoto("which gemini")
    datos["gemini_cli"] = rc == 0
    # cpu, ram, disco (ya vienen de sonda_maggabox)
    return parse_capacidades_maggabox(datos)


def sondear_a1(ssh_fn: Optional[Callable] = None) -> Dict[str, Any]:
    """Sondea A1 vía SSH (usa oracle_nodo). ssh_fn debe devolver (rc, salida)."""
    if ssh_fn is None:
        try:
            if AQUI not in sys.path:
                sys.path.insert(0, AQUI)
            import oracle_nodo as ON
            ssh_fn = ON.ssh
        except Exception:
            return parse_capacidades_a1({})

    def _ssh(cmd):
        try:
            return ssh_fn(cmd)
        except Exception:
            return 1, ""

    datos = {}
    rc, out = _ssh("blender --version")
    if rc == 0:
        datos["blender"] = version_blender(out)
    rc, out = _ssh("ffmpeg -version")
    if rc == 0:
        datos["ffmpeg"] = version_ffmpeg(out)
    rc, out = _ssh("test -d ~/.starseed/venvs/estudio && ~/.starseed/venvs/estudio/bin/pip list || true")
    if rc == 0 and out:
        datos["venv_manim"] = tiene_paquete_venv(out, "manim")
        datos["venv_librosa"] = tiene_paquete_venv(out, "librosa")
    else:
        datos["venv_manim"] = False
        datos["venv_librosa"] = False
    rc, out = _ssh("test -d ~/ACE-Step && echo SI || echo NO")
    datos["acestep"] = "SI" in out
    rc, out = _ssh("which claude")
    datos["claude_cli"] = rc == 0
    rc, out = _ssh("which gemini")
    datos["gemini_cli"] = rc == 0
    # núcleos, ram, disco
    rc, out = _ssh("nproc")
    if rc == 0 and out.isdigit():
        datos["nucleos"] = int(out)
    rc, out = _ssh("free -m | awk '/^Mem:/{print $7}'")
    if rc == 0 and out.isdigit():
        datos["ram_libre_mb"] = int(out)
    rc, out = _ssh("df -BG / | awk 'NR==2{print $4}'")
    if rc == 0:
        datos["disco_libre_gb"] = float(out.rstrip("G"))
    return parse_capacidades_a1(datos)


def sondear_cloudroom() -> Dict[str, Any]:
    """Sondea Cloudroom para cupo diario y hilos libres (solo agentes de código)."""
    try:
        if AQUI not in sys.path:
            sys.path.insert(0, AQUI)
        import medio_cloudroom as MC
        # Usar la sonda existente
        m = MC.sondear(hay_trabajo=False)
        # Extraer hilos libres y cupo del registro local
        uso = MC.leer_uso()
        # Intentar obtener hilos libres
        hilos = 0
        cupo_dia = 6  # tope por defecto STARSEED_CLOUDROOM_TOPE_DIA
        try:
            # La sonda devuelve estado usable/listo con detalle "cuenta conectada · X hilo(s)"
            if m.get("estado") in ("listo", "usable"):
                detalle = m.get("detalle", "")
                if "hilo" in detalle:
                    import re
                    match = re.search(r"(\d+)\s*hilo", detalle)
                    if match:
                        hilos = int(match.group(1))
        except Exception:
            pass
        return parse_capacidades_cloudroom({"hilos_libres": hilos, "cupo_dia": cupo_dia})
    except Exception:
        return parse_capacidades_cloudroom({"hilos_libres": 0, "cupo_dia": 0})


def sondear_todos(
    ssh_maggabox: Optional[Callable] = None,
    ssh_a1: Optional[Callable] = None,
) -> List[Dict[str, Any]]:
    """Sondea todos los nodos y devuelve lista de fichas de capacidades."""
    capacidades = []
    capacidades.append(sondear_mac())
    capacidades.append(sondear_maggabox(ssh_maggabox))
    capacidades.append(sondear_a1(ssh_a1))
    capacidades.append(sondear_cloudroom())
    return capacidades


# ───────────────────────── persistencia ─────────────────────────

def cargar(write_fn: Optional[Callable[[str, str], Any]] = None) -> Dict[str, Any]:
    """Carga el catálogo desde disco. Si caducó o no existe, devuelve dict vacío."""
    try:
        if write_fn is None:
            with open(RUTA_CAPACIDADES, encoding="utf-8") as f:
                datos = json.load(f)
        else:
            # En pruebas no se usa write_fn para leer
            with open(RUTA_CAPACIDADES, encoding="utf-8") as f:
                datos = json.load(f)
        if time.time() - float(datos.get("timestamp", 0)) > CADUCIDAD_S:
            return {}
        return datos
    except Exception:
        return {}


def guardar(capacidades: List[Dict[str, Any]], write_fn: Optional[Callable[[str, str], Any]] = None) -> Dict[str, Any]:
    """Guarda el catálogo con timestamp."""
    datos = {"timestamp": time.time(), "nodos": capacidades}
    os.makedirs(DIR_ESPACIOS, exist_ok=True)
    texto = json.dumps(datos, ensure_ascii=False, indent=1)
    if write_fn is not None:
        write_fn(RUTA_CAPACIDADES, texto)
        return datos
    tmp = RUTA_CAPACIDADES + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        f.write(texto)
    os.replace(tmp, RUTA_CAPACIDADES)
    return datos


def obtener_catalogo(
    forzar: bool = False,
    ssh_maggabox: Optional[Callable] = None,
    ssh_a1: Optional[Callable] = None,
    write_fn: Optional[Callable[[str, str], Any]] = None,
) -> List[Dict[str, Any]]:
    """Obtiene el catálogo (caché 6 h o sondeo fresco si forzar)."""
    if not forzar:
        cache = cargar()
        if cache and "nodos" in cache:
            return cache["nodos"]
    caps = sondear_todos(ssh_maggabox, ssh_a1)
    guardar(caps, write_fn)
    return caps


# ───────────────────────── CLI ─────────────────────────

def main(argv):
    if not argv or argv[0] in ("-h", "--help"):
        print("Uso: capacidades_nodos.py [sondear|filtrar <herramienta1,herramienta2...>]")
        return 0
    orden = argv[0]
    if orden == "sondear":
        caps = sondear_todos()
        print(json.dumps(caps, ensure_ascii=False, indent=1))
    elif orden == "filtrar":
        necesita = argv[1].split(",") if len(argv) > 1 else []
        caps = obtener_catalogo()
        filtrados = filtrar_por_necesita(caps, necesita)
        print(json.dumps(filtrados, ensure_ascii=False, indent=1))
    elif orden == "instalar":
        if len(argv) < 3:
            print("Uso: capacidades_nodos.py instalar <herramienta> <nodo>")
            return 1
        print(orden_instalacion(argv[1], argv[2]))
    else:
        print(f"Orden desconocida: {orden}")
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))