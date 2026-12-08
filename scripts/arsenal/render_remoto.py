#!/usr/bin/env python3
"""Render remoto de Blender sin interfaz (SOL1206A · NOD1206).

Render en la Maggabox (Blender 5.2.3 oficial en ~/StarSeed-almacen/arsenal/blender/blender)
y en el A1, dejando libre la Mac (8 GB) para el enjambre. Uso:

    render_remoto.py <nodo> <carpeta_taller> <spec.json> [--formato 16x9]

Ejemplo:
    python3 render_remoto.py maggabox /proyecto/taller spec.json --formato 16x9

El spec.json define:
    {
        "escena": "scene.blend",
        "frame_inicio": 1,
        "frame_fin": 10,
        "motor": "CYCLES",
        "salida": "out_####.png",
        "formato": "16:9"
    }

La Maggabox (4 núcleos, 3 GB libres, carga ~0.2) recibe el render con CYCLES en CPU,
hilos = núcleos-1, tope de tiempo y de memoria. Trae de vuelta los fotogramas y
el registro a la misma ruta `salida/` que usa la Mac.

Requisitos:
    - Blender 5.2.3 oficial en ~/StarSeed-almacen/arsenal/blender/blender
    - Script motor.py que ejecuta el render
    - Acceso SSH al nodo (maggabox mediante mb.sh, a1 mediante oracle_nodo)
    - Poly Haven cache disponible (opcional, para recursos compartidos)

Salida: JSON con {"ok": bool, "salida": [paths], "registro": "path.log", "error": "..."}
"""
from __future__ import annotations

import json
import os
import shutil
import subprocess
import tarfile
import sys
import time

AQUI = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(os.path.dirname(AQUI))

# Ruta por defecto de Blender 5.2.3 en la Maggabox
BLENDER_MAGGA = os.path.expanduser("~/StarSeed-almacen/arsenal/blender/blender")

# Rutas absolutas de Blender por nodo (sin PATH, rutas completas)
BLANDER_PATHS = {
    "maggabox": os.path.expanduser("~/StarSeed-almacen/arsenal/blender/blender"),
    "a1": os.path.expanduser("~/StarSeed-almacen/arsenal/blender/blender"),
    "mac": os.path.expanduser("/Applications/Blender.app/Contents/MacOS/Blender"),
}

# Formatos de aspecto válidos
FORMATOS_VALIDOS = ("16:9", "4:3", "1:1", "9:16", "4:5")

# Nodos disponibles (en orden de preferencia para renders)
NODOS_DISPONIBLES = ("maggabox", "a1", "mac")

# Límites por nodo
LIMITES_NODO = {
    "maggabox": {"tope_segundos": 3600, "hilos": 3, "ram_min_mb": 1400},
    "a1": {"tope_segundos": 7200, "hilos": 7, "ram_min_mb": 3000},
    "mac": {"tope_segundos": 3600, "hilos": 6, "ram_min_mb": 1800},
}


def seleccionar_nodo(nodos: dict, ram_min_mb: int = 1400, preferir_maggabox: bool = True) -> tuple[str | None, str]:
    """Selecciona el mejor nodo para render.

    Regla: preferir Maggabox primero, luego A1 si está libre, Mac solo como último recurso.
    Requisitos: RAM libre >= ram_min_mb, Blender disponible (clave="Blender" o procesos sin Blender).
    """
    for nodo in NODOS_DISPONIBLES:
        if nodo not in nodos:
            continue
        m = nodos[nodo]
        if not m.get("alcanzable", True):
            continue
        if m.get("ram_libre_mb", 0) < ram_min_mb:
            continue
        # Verificar que Blender esté disponible: por clave o por ausencia en procesos
        tiene_blender = m.get("clave") == "Blender" or "Blender" not in m.get("procesos", [])
        if not tiene_blender:
            continue
        return nodo, "cumple requisitos"
    return None, "no hay nodo libre con suficiente RAM"


def verificar_blender_maggabox(ruta: str = BLENDER_MAGGA) -> tuple[bool, str]:
    """Verifica que Blender 5.2.3 exista en la Maggabox."""
    if not os.path.exists(ruta):
        return False, f"Blender no existe en {ruta}"
    if not os.access(ruta, os.X_OK):
        return False, f"Blender no es ejecutable en {ruta}"
    return True, "Blender disponible"


def validar_ruta_salida(ruta: str) -> str:
    """Valida y devuelve la ruta de salida. Rechaza caracteres de inyección."""
    if not ruta:
        raise ValueError("Ruta de salida vacía")
    import re
    patrones_peligrosos = ['"', "'", "`", ";", "\n", "\\", "$", "(", ")", "<", ">", "import", "exec", "eval", "os.system", "subprocess"]
    for p in patrones_peligrosos:
        if p in ruta:
            raise ValueError(f"Ruta de salida insegura: contiene '{p}'")
    return ruta


def validar_formato(formato: str) -> str:
    """Valida el formato de aspecto."""
    fmt = str(formato).strip()
    if fmt not in FORMATOS_VALIDOS:
        raise ValueError(f"Formato inválido: {fmt}. Usa: {', '.join(FORMATOS_VALIDOS)}")
    return fmt


def validar_spec(spec_path: str) -> dict:
    """Carga y valida el archivo spec.json."""
    with open(spec_path, "r", encoding="utf-8") as f:
        spec = json.load(f)
    campos = ["escena", "frame_inicio", "frame_fin", "motor"]
    for c in campos:
        if c not in spec:
            raise ValueError(f"spec.json falta campo: {c}")
    if spec["frame_fin"] < spec["frame_inicio"]:
        raise ValueError("frame_fin < frame_inicio")
    if spec["motor"] not in ("CYCLES", "EEVEE"):
        raise ValueError(f"Motor inválido: {spec['motor']}. Usa: CYCLES, EEVEE")
    return spec


def preparar_copia_necessaria(spec_path: str, motor_py_path: str, cache_path: str, escena: str) -> tuple[list[str], tuple[str, str] | None]:
    """Prepara los archivos necesarios para el render remoto."""
    if not os.path.exists(spec_path) or not os.path.exists(motor_py_path):
        return [], None
    spec_abs = os.path.abspath(os.path.expanduser(spec_path))
    motor_abs = os.path.abspath(os.path.expanduser(motor_py_path))
    return [os.path.basename(spec_path), os.path.basename(motor_py_path)], (spec_abs, motor_abs)


def remoto(nodo: str, orden: str, timeout: int = 40) -> tuple[int, str]:
    """Ejecuta una orden en un nodo remoto.

    - maggabox: usa mb.sh
    - a1: usa oracle_nodo.ssh
    - mac: ejecución local
    """
    if nodo == "mac":
        return _sale_local(orden, timeout)

    if nodo == "maggabox":
        mb = os.path.expanduser("~/.starseed/herramientas/mb.sh")
        if not os.path.exists(mb):
            return 1, "mb.sh no existe"
        try:
            r = subprocess.run([mb, orden], capture_output=True, text=True, timeout=timeout, stdin=subprocess.DEVNULL)
            return r.returncode, r.stdout or ""
        except Exception as e:
            return 1, str(e)

    if nodo == "a1":
        try:
            sys.path.insert(0, AQUI)
            import oracle_nodo as O
            return O.ssh(orden, timeout=timeout)
        except Exception:
            return 1, ""

    return 1, f"nodo desconocido: {nodo}"


def _sale_local(orden: str, timeout: int = 40) -> tuple[int, str]:
    """Ejecuta una orden localmente y devuelve (rc, stdout)."""
    try:
        r = subprocess.run(["/bin/sh", "-c", orden], capture_output=True, text=True, timeout=timeout, stdin=subprocess.DEVNULL)
        return r.returncode, r.stdout or ""
    except Exception as e:
        return 1, str(e)


def traer_archivos_remoto(nodo: str, origen: str, destino: str) -> tuple[int, str]:
    """Trae archivos de un nodo remoto al local. Usa rsync+ssh para Maggabox y A1."""
    if nodo == "mac":
        try:
            shutil.copytree(origen, destino, dirs_exist_ok=True)
            return 0, ""
        except Exception as e:
            return 1, str(e)

    if nodo == "maggabox":
        mb = os.path.expanduser("~/.starseed/herramientas/mb.sh")
        if not os.path.exists(mb):
            return 1, "mb.sh no existe"
        try:
            cmd = f"rsync -avz {origen}/ {destino}/"
            r = subprocess.run([mb, "sh", "-c", cmd], capture_output=True, text=True, timeout=120)
            return r.returncode, r.stderr or ""
        except Exception as e:
            return 1, str(e)

    if nodo == "a1":
        try:
            sys.path.insert(0, AQUI)
            import oracle_nodo as O
            rc, out = O.ssh(f"rsync -avz {origen}/ {destino}/", timeout=120)
            return rc, out or ""
        except Exception as e:
            return 1, str(e)

    return 1, f"nodo desconocido: {nodo}"


def traer_resultados(nodo: str, carpeta_remota: str, carpeta_local: str) -> tuple[list[str], str | None]:
    """Trae los fotogramas y el registro del render remoto."""
    os.makedirs(carpeta_local, exist_ok=True)
    rc, out = traer_archivos_remoto(nodo, carpeta_remota, carpeta_local)
    if rc != 0:
        return [], out
    # Buscar archivos PNG y log
    destinos = []
    for root, _, files in os.walk(carpeta_local):
        for f in files:
            if f.endswith(".png") or f.endswith(".log"):
                destinos.append(os.path.join(root, f))
    return destinos, None


def ejecutar_render_remoto(
    nodo: str,
    carpeta_taller: str,
    spec_path: str,
    motor_py_path: str | None = None,
    formato: str = "16:9",
    tope_segundos: int | None = None
) -> tuple[bool, dict]:
    """Ejecuta el render remoto.

    Args:
        nodo: 'maggabox', 'a1' o 'mac'
        carpeta_taller: carpeta donde está la escena
        spec_path: ruta al spec.json
        motor_py_path: ruta al motor.py (por defecto: taller/motor.py)
        formato: formato de aspecto ('16:9', '4:3', etc.)
        tope_segundos: tope máximo de tiempo (por nodo)

    Returns:
        (ok: bool, info: dict con 'salida', 'registro', 'error', 'segundos')
    """
    t0 = time.time()

    try:
        spec = validar_spec(spec_path)
    except Exception as e:
        return False, {"error": f"spec.json inválido: {e}", "segundos": time.time() - t0}

    validar_formato(formato)

    if motor_py_path is None:
        motor_py_path = os.path.join(carpeta_taller, "motor.py")

    cache_path = os.path.expanduser("~/.starseed/produccion/taller/cache/polyhaven")

    archivos, absolut_paths = preparar_copia_necessaria(
        spec_path=spec_path,
        motor_py_path=motor_py_path,
        cache_path=cache_path,
        escena=spec["escena"]
    )

    if absolut_paths is None:
        return False, {"error": error_preparar, "segundos": time.time() - t0}

    spec_abs, motor_abs = absolut_paths

    limite = LIMITES_NODO.get(nodo, {})
    tope = tope_segundos or limite.get("tope_segundos", 3600)

    carpeta_salida = spec.get("salida", "salida")

    # Crear tar con los archivos necesarios para el render remoto (usando rutas absolutas)
    tar_name = f"render_assets_{spec['escena']}.tar.gz"
    cache_path = os.path.expanduser("~/.starseed/produccion/taller/cache/polyhaven")
    with tarfile.open(tar_name, "w:gz") as tar:
        tar.add(spec_abs, arcname=os.path.basename(spec_path))
        tar.add(motor_abs, arcname=os.path.basename(motor_py_path))

    # Rutas absolutas para el comando remoto
    blender_path = BLANDER_PATHS.get(nodo, "")
    motor_script = os.path.basename(motor_abs)

    orden = f"cd ~ && rm -rf salida && mkdir -p salida && cd salida && "
    orden += f"tar xzf {tar_name} && rm {tar_name} && "
    orden += f"{blender_path} -b --factory-startup -P {motor_script} -- {spec_abs} {carpeta_salida} {cache_path} "
    orden += f"-o estado.json 2>&1 | tee render.log"

    rc, out = remoto(nodo, orden, timeout=tope + 60)

    segundos = time.time() - t0

    salida_files = []
    registro_path = ""

    if rc == 0:
        rc2, salida_files_r = remoto(nodo, f"find ~ -name '*.png' -newer ~/salida/spec.json 2>/dev/null || true", timeout=30)
        salida_files = [f for f in salida_files_r.strip().split("\n") if f]

        rc3, reg = remoto(nodo, "cat ~/salida/render.log 2>/dev/null || echo 'sin registro'", timeout=10)
        registro_path = "~/salida/render.log" if reg else ""

        if not salida_files and "fotograma" in out.lower():
            return False, {"error": "Blender terminó sin fotogramas", "registro": out, "segundos": segundos}

    if rc != 0:
        return False, {"error": f"Blender falló con código {rc}", "salida": salida_files, "registro": out, "segundos": segundos}

    return True, {
        "salida": salida_files,
        "registro": registro_path,
        "segundos": segundos,
        "formato": formato,
        "motor": spec["motor"],
        "fotogramas": list(range(spec["frame_inicio"], spec["frame_fin"] + 1))
    }


def main(argv: list[str] = None) -> int:
    """CLI principal."""
    argv = argv or sys.argv[1:]

    if not argv or argv[0] in ("--help", "-h"):
        print(__doc__)
        return 0

    if len(argv) < 3:
        print(json.dumps({"error": f"Uso: render_remoto.py <nodo> <carpeta_taller> <spec.json> [--formato 16:9]"}))
        return 1

    nodo = argv[0]
    if nodo not in NODOS_DISPONIBLES:
        print(json.dumps({"error": f"nodo inválido: {nodo}. Usa: {', '.join(NODOS_DISPONIBLES)}"}))
        return 1

    carpeta_taller = argv[1]
    spec_path = argv[2]

    formato = "16:9"
    if "--formato" in argv:
        idx = argv.index("--formato")
        if idx + 1 < len(argv):
            formato = argv[idx + 1]

    ok, info = ejecutar_render_remoto(
        nodo=nodo,
        carpeta_taller=carpeta_taller,
        spec_path=spec_path,
        formato=formato
    )

    info["ok"] = ok
    print(json.dumps(info, ensure_ascii=False, indent=2))

    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main())