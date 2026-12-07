"""Capacidades de nodos (NOD1206B): sondeo y catálogo de herramientas por nodo.

Guarda en ~/.starseed/espacios/capacidades.json con caducidad de 6 h.
Integra con `espacios_dedicados` (medir/medida_de_texto/ORDEN_MEDIR/remoto) y con reparto/cola nube (cloudroom_lanzar).
"""
from __future__ import annotations

import json
import os
import re
import subprocess
import sys
import time
from typing import Any

AQUI = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(os.path.dirname(AQUI))
DIR_DEFECTO = os.environ.get("STARSEED_ESPACIOS") or os.path.expanduser("~/.starseed/espacios")
RUTA_CAPS = os.path.join(DIR_DEFECTO, "capacidades.json")
CADUCIDAD_S = 6 * 3600

# Reutiliza helpers de espacios_dedicados si está disponible
try:
    import espacios_dedicados as E
except Exception:
    E = None  # type: ignore

# Reutiliza remoto/ORDEN_MEDIR si existen
def _remoto(nodo: str, orden: str, timeout: int = 40):
    if E is not None and hasattr(E, "remoto"):
        return E.remoto(nodo, orden, timeout=timeout)  # type: ignore
    # fallback mínimo
    try:
        r = subprocess.run(["bash", "-lc", orden], capture_output=True, text=True, timeout=timeout)
        return r.returncode, r.stdout or ""
    except Exception:
        return 1, ""


def _orden_medir_nodo():
    if E is not None and hasattr(E, "ORDEN_MEDIR"):
        return E.ORDEN_MEDIR
    return (
        "export LC_ALL=C; cut -d' ' -f1 /proc/loadavg; free -m | awk '/^Mem:/{print $7} /^Swap:/{print $2\" \"$3}'; "
        "pgrep -x blender | wc -l; nproc"
    )


def es_fresco(datos: dict[str, Any] | None, ahora: float | None = None) -> bool:
    """PURA. ¿El snapshot de capacidades tiene menos de CADUCIDAD_S segundos?"""
    if not datos or not isinstance(datos, dict):
        return False
    ts = datos.get("timestamp")
    if ts is None:
        return False
    try:
        tsf = float(ts)
    except (TypeError, ValueError):
        return False
    ahora = time.time() if ahora is None else float(ahora)
    return (ahora - tsf) >= 0 and (ahora - tsf) <= CADUCIDAD_S


def _parse_version(out: str) -> str | None:
    out = (out or "").strip().splitlines()[0] if out else ""
    m = re.search(r"(\d+\.\d+(?:\.\d+)?)", out)
    return m.group(1) if m else (out if out else None)


def _sondear_mac() -> dict[str, Any]:
    """Sondea el nodo local (mac). No requiere red."""
    info: dict[str, Any] = {
        "alcanzable": True,
        "blender": None,
        "blender_path": None,
        "ffmpeg": None,
        "ffmpeg_path": None,
        "venv_estudio": {"existe": False, "manim": None, "librosa": None},
        "acestep": False,
        "acestep_path": None,
        "claude": False,
        "gemini": False,
        "nucleos": os.cpu_count() or 0,
        "ram_mb": None,
        "disco_libre_mb": None,
    }
    # blender
    try:
        r = subprocess.run(["bash", "-lc", "command -v blender || true"], capture_output=True, text=True, timeout=10)
        p = (r.stdout or "").strip()
        if p:
            info["blender_path"] = p
            r2 = subprocess.run(["blender", "--version"], capture_output=True, text=True, timeout=10)
            info["blender"] = _parse_version((r2.stdout or "") + "\n" + (r2.stderr or ""))
    except Exception:
        pass
    # ffmpeg
    try:
        r = subprocess.run(["bash", "-lc", "command -v ffmpeg || true"], capture_output=True, text=True, timeout=10)
        p = (r.stdout or "").strip()
        if p:
            info["ffmpeg_path"] = p
            r2 = subprocess.run(["ffmpeg", "-version"], capture_output=True, text=True, timeout=10)
            info["ffmpeg"] = _parse_version((r2.stdout or "") + "\n" + (r2.stderr or ""))
    except Exception:
        pass
    # venv estudio
    venv_py = os.path.expanduser("~/starseed-venv-studio/bin/python")
    if os.path.exists(venv_py):
        info["venv_estudio"]["existe"] = True
        try:
            r = subprocess.run([venv_py, "-c", "import manim; print(getattr(manim,'__version__','ok'))"], capture_output=True, text=True, timeout=15)
            if r.returncode == 0:
                info["venv_estudio"]["manim"] = _parse_version(r.stdout or "")
        except Exception:
            pass
        try:
            r = subprocess.run([venv_py, "-c", "import librosa; print(getattr(librosa,'__version__','ok'))"], capture_output=True, text=True, timeout=15)
            if r.returncode == 0:
                info["venv_estudio"]["librosa"] = _parse_version(r.stdout or "")
        except Exception:
            pass
    # acestep
    try:
        r = subprocess.run(["bash", "-lc", "command -v acestep || true"], capture_output=True, text=True, timeout=10)
        p = (r.stdout or "").strip()
        if p:
            info["acestep_path"] = p
            info["acestep"] = True
    except Exception:
        pass
    # claude/gemini cli
    try:
        r = subprocess.run(["bash", "-lc", "command -v claude || true"], capture_output=True, text=True, timeout=10)
        info["claude"] = bool((r.stdout or "").strip())
    except Exception:
        pass
    try:
        r = subprocess.run(["bash", "-lc", "command -v gemini || true"], capture_output=True, text=True, timeout=10)
        info["gemini"] = bool((r.stdout or "").strip())
    except Exception:
        pass
    # ram/disco libres (aprox)
    try:
        r = subprocess.run(["bash", "-lc", "df -k / | tail -1 | awk '{print $4}'"], capture_output=True, text=True, timeout=10)
        kb = (r.stdout or "").strip()
        if kb.isdigit():
            info["disco_libre_mb"] = int(int(kb) / 1024)
    except Exception:
        pass
    try:
        # mac: sysctl o vm_stat simple
        r = subprocess.run(["bash", "-lc", "sysctl -n hw.memsize 2>/dev/null || true"], capture_output=True, text=True, timeout=5)
        b = (r.stdout or "").strip()
        if b.isdigit():
            info["ram_mb"] = int(int(b) / (1024 * 1024))
    except Exception:
        pass
    return info


def _sondear_remoto_generico(nodo: str) -> dict[str, Any]:
    info: dict[str, Any] = {
        "alcanzable": False,
        "blender": None,
        "blender_path": None,
        "ffmpeg": None,
        "ffmpeg_path": None,
        "venv_estudio": {"existe": False, "manim": None, "librosa": None},
        "acestep": False,
        "acestep_path": None,
        "claude": False,
        "gemini": False,
        "nucleos": None,
        "ram_mb": None,
        "disco_libre_mb": None,
    }
    rc, out = _remoto(nodo, _orden_medir_nodo())
    if rc != 0 or not out.strip():
        return info
    info["alcanzable"] = True
    # intenta parsear carga/nucleos básicos si viene como en ORDEN_MEDIR
    try:
        if E is not None and hasattr(E, "medida_de_texto"):
            med = E.medida_de_texto(nodo, out)  # type: ignore
            info["nucleos"] = med.get("nucleos")
    except Exception:
        pass
    # sondajes adicionales (best effort)
    rc2, out2 = _remoto(nodo, "command -v blender || true")
    if rc2 == 0 and out2.strip():
        info["blender_path"] = out2.strip().splitlines()[0]
        rc3, out3 = _remoto(nodo, "blender --version 2>&1 | head -1 || true")
        info["blender"] = _parse_version(out3)
    rc2, out2 = _remoto(nodo, "command -v ffmpeg || true")
    if rc2 == 0 and out2.strip():
        info["ffmpeg_path"] = out2.strip().splitlines()[0]
        rc3, out3 = _remoto(nodo, "ffmpeg -version 2>&1 | head -1 || true")
        info["ffmpeg"] = _parse_version(out3)
    # venv estudio
    rc2, out2 = _remoto(nodo, "test -x ~/starseed-venv-studio/bin/python && echo SI || true")
    if rc2 == 0 and "SI" in out2:
        info["venv_estudio"]["existe"] = True
        rc3, out3 = _remoto(nodo, "~/starseed-venv-studio/bin/python -c \"import manim; print(getattr(manim,'__version__','ok'))\" 2>&1 | head -1 || true")
        info["venv_estudio"]["manim"] = _parse_version(out3) if rc3 == 0 else None
        rc3, out3 = _remoto(nodo, "~/starseed-venv-studio/bin/python -c \"import librosa; print(getattr(librosa,'__version__','ok'))\" 2>&1 | head -1 || true")
        info["venv_estudio"]["librosa"] = _parse_version(out3) if rc3 == 0 else None
    rc2, out2 = _remoto(nodo, "command -v acestep || true")
    if rc2 == 0 and out2.strip():
        info["acestep_path"] = out2.strip().splitlines()[0]
        info["acestep"] = True
    rc2, out2 = _remoto(nodo, "command -v claude || true")
    info["claude"] = bool(rc2 == 0 and out2.strip())
    rc2, out2 = _remoto(nodo, "command -v gemini || true")
    info["gemini"] = bool(rc2 == 0 and out2.strip())
    # ram/disco (linux)
    rc2, out2 = _remoto(nodo, "free -m 2>&1 | awk '/^Mem:/{print $2}' | head -1 || true")
    if rc2 == 0 and (out2 or "").strip().isdigit():
        info["ram_mb"] = int((out2 or "").strip())
    rc2, out2 = _remoto(nodo, "df -k / 2>&1 | tail -1 | awk '{print $4}' || true")
    if rc2 == 0 and (out2 or "").strip().isdigit():
        info["disco_libre_mb"] = int(int((out2 or "").strip()) / 1024)
    return info


def _sondear_nodo(nodo: str, remoto_fn=None) -> dict[str, Any]:
    """Punto de extensión para pruebas: permite inyectar remoto_fn si hace falta."""
    if nodo == "mac":
        return _sondear_mac()
    if nodo in ("maggabox", "a1"):
        return _sondear_remoto_generico(nodo)
    return {"alcanzable": False}


def sondear_y_guardar(ruta: str | None = None, ahora: float | None = None) -> dict[str, Any]:
    """Sondea mac/maggabox/a1 y guarda en `ruta` (por defecto RUTA_CAPS). Devuelve el diccionario."""
    ruta = ruta or RUTA_CAPS
    ahora = time.time() if ahora is None else float(ahora)
    datos: dict[str, Any] = {
        "timestamp": ahora,
        "nodos": {
            "mac": _sondear_nodo("mac"),
            "maggabox": _sondear_nodo("maggabox"),
            "a1": _sondear_nodo("a1"),
        },
        "cloudroom": {
            "nota": "nodo de agentes de código (cupo diario/hilos libres desde cloudroom_lanzar/cola_nube), no de render",
        },
    }
    os.makedirs(os.path.dirname(ruta), exist_ok=True)
    tmp = ruta + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(datos, f, ensure_ascii=False, indent=2)
    os.replace(tmp, ruta)
    return datos


def cargar_si_fresco(ruta: str | None = None, ahora: float | None = None) -> dict[str, Any] | None:
    """Carga capacidades.json si existe y está fresco (< 6h). Si no, devuelve None."""
    ruta = ruta or RUTA_CAPS
    try:
        with open(ruta, encoding="utf-8") as f:
            datos = json.load(f)
    except (OSError, ValueError, TypeError):
        return None
    if not es_fresco(datos, ahora=ahora):
        return None
    return datos


def _tiene_herramienta(nodo_info: dict[str, Any], clave: str) -> bool:
    clave = (clave or "").lower()
    if clave == "blender":
        return bool(nodo_info.get("blender") or nodo_info.get("blender_path"))
    if clave == "ffmpeg":
        return bool(nodo_info.get("ffmpeg") or nodo_info.get("ffmpeg_path"))
    if clave == "venv_estudio":
        v = nodo_info.get("venv_estudio") or {}
        return bool(v.get("existe") or v.get("manim") or v.get("librosa"))
    if clave == "manim":
        v = nodo_info.get("venv_estudio") or {}
        return bool(v.get("manim"))
    if clave == "librosa":
        v = nodo_info.get("venv_estudio") or {}
        return bool(v.get("librosa"))
    if clave == "acestep":
        return bool(nodo_info.get("acestep"))
    if clave == "claude":
        return bool(nodo_info.get("claude"))
    if clave == "gemini":
        return bool(nodo_info.get("gemini"))
    return False


def nodos_con_herramienta(caps: dict[str, Any], necesita: list[str] | tuple[str, ...] | None, medidas_carga: dict[str, float] | None = None) -> list[tuple[str, dict[str, Any]]]:
    """Devuelve lista [(nodo, info)] de nodos que tienen TODAS las herramientas de `necesita`, ordenados por carga (menor primero)."""
    necesita = [str(x).lower() for x in (necesita or []) if x]
    medidas_carga = medidas_carga or {}
    nodos = (caps or {}).get("nodos") or {}
    candidatos: list[tuple[str, dict[str, Any]]] = []
    for nodo, info in nodos.items():
        if not isinstance(info, dict) or not info.get("alcanzable", False):
            continue
        if all(_tiene_herramienta(info, k) for k in necesita):
            candidatos.append((nodo, dict(info)))
    # ordenar por carga si se provee, si no por nombre
    def _carga(n: str) -> float:
        if n in medidas_carga:
            try:
                return float(medidas_carga.get(n) or 9999.0)
            except (TypeError, ValueError):
                return 9999.0
        info_n = nodos.get(n) or {}
        v = info_n.get("carga") if isinstance(info_n, dict) else None
        try:
            return float(v) if v is not None else 9999.0
        except (TypeError, ValueError):
            return 9999.0
    candidatos.sort(key=lambda par: _carga(par[0]))
    return candidatos


def filtrar_pedido(caps: dict[str, Any], necesita: list[str] | tuple[str, ...] | None, medidas_carga: dict[str, float] | None = None) -> dict[str, Any]:
    """Si ningún nodo tiene la(s) herramienta(s), devuelve {'estado':'sin_nodo','motivo':..., 'orden':...} con orden exacto para instalar."""
    necesita = [str(x).lower() for x in (necesita or []) if x]
    if not necesita:
        return {"estado": "ok", "nodos": list((caps or {}).get("nodos") or {}).keys()}
    ordenados = nodos_con_herramienta(caps, necesita, medidas_carga=medidas_carga)
    if ordenados:
        return {"estado": "ok", "nodos": [n for n, _ in ordenados]}
    # generar motivo y orden de instalación (simple, por herramienta)
    ordenes: list[str] = []
    for k in necesita:
        if k == "blender":
            ordenes.append("Instalar Blender oficial en el nodo (ver docs/arsenal o arquitectura/espacios-dedicados-1205.md) y añadir al PATH.")
        elif k == "ffmpeg":
            ordenes.append("Instalar ffmpeg en el nodo (ej. apt/brew) y asegurarse de que esté en PATH.")
        elif k == "venv_estudio" or k == "manim" or k == "librosa":
            ordenes.append("Crear/activar venv de estudio en ~/starseed-venv-studio e instalar manim/librosa según corresponda.")
        elif k == "acestep":
            ordenes.append("Instalar/configurar ACE-Step en el nodo y exponer ejecutable/servicio accesible.")
        else:
            ordenes.append("Instalar/habilitar '" + k + "' en algún nodo (Mac/Maggabox/A1) y volver a sondear capacidades.")
    motivo = "Ningún nodo tiene: " + ", ".join(necesita)
    return {"estado": "sin_nodo", "motivo": motivo, "orden": " ".join(ordenes), "necesita": necesita}


def main(argv=None):
    import argparse
    ap = argparse.ArgumentParser(prog="capacidades_nodos")
    ap.add_argument("cmd", nargs="?", default="estado", choices=["sondear", "estado", "filtrar"])
    ap.add_argument("--ruta", default=None)
    ap.add_argument("--necesita", default=None, help="coma separada: blender,ffmpeg,manim,...")
    args = ap.parse_args(argv)
    if args.cmd == "sondear":
        datos = sondear_y_guardar(ruta=args.ruta)
        print(json.dumps({"ok": True, "ruta": args.ruta or RUTA_CAPS, "timestamp": datos.get("timestamp")}, ensure_ascii=False))
        return 0
    if args.cmd == "filtrar":
        caps = cargar_si_fresco(ruta=args.ruta) or sondear_y_guardar(ruta=args.ruta)
        necesita = [s.strip() for s in (args.necesita or "").split(",") if s.strip()]
        print(json.dumps(filtrar_pedido(caps, necesita), ensure_ascii=False, indent=2))
        return 0
    # estado
    caps = cargar_si_fresco(ruta=args.ruta)
    if caps is None:
        print(json.dumps({"ok": False, "motivo": "sin capacidades frescas (usa 'sondear')", "ruta": args.ruta or RUTA_CAPS}, ensure_ascii=False, indent=2))
        return 1
    nodos = caps.get("nodos") or {}
    claves = list(nodos.keys()) if isinstance(nodos, dict) else []
    print(json.dumps({"ok": True, "timestamp": caps.get("timestamp"), "nodos": claves}, ensure_ascii=False, indent=2))
    return 0


if __name__ == "__main__":
    sys.exit(main())
