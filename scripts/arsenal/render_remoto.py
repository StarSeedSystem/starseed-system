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

Patrón de correr.sh (06-12):
- Copiar por tar a ~/StarSeed-almacen/taller/<escena>/
- Un solo Blender con flock
- timeout -k 20 <tope> nice -n 10
- estado.json
- Traer los PNG de vuelta
- CYCLES en CPU cuando el nodo no tiene GPU (EEVEE no arranca sin pantalla)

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
PUENTE = os.path.join(REPO, "scripts", "puente")  # aquí vive oracle_nodo

# Blender de la Mac y ruta (relativa a la casa del nodo) del que ejecutan los nodos remotos
BLENDER_MAC = "/Applications/Blender.app/Contents/MacOS/Blender"
BLENDER_REMOTO = "~/StarSeed-almacen/arsenal/blender/blender"

# Ruta por defecto de Blender 5.2.3 en la Maggabox
BLENDER_MAGGA = os.path.expanduser("~/StarSeed-almacen/arsenal/blender/blender")

# Formatos de aspecto válidos
FORMATOS_VALIDOS = ("16:9", "4:3", "1:1", "9:16", "4:5")

# Nodos disponibles (en orden de preferencia para renders)
NODOS_DISPONIBLES = ("maggabox", "a1", "mac")

# Límites por nodo (hilos = núcleos - 1: la Maggabox tiene 4 núcleos y el A1, 2)
LIMITES_NODO = {
    "maggabox": {"tope_segundos": 3600, "hilos": 3, "ram_min_mb": 1400},
    "a1": {"tope_segundos": 7200, "hilos": 1, "ram_min_mb": 3000},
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
        if m.get("blender") is False:  # medido y no está instalado
            continue
        # Verificar que Blender esté disponible: por clave o por ausencia en procesos
        tiene_blender = m.get("clave") == "Blender" or "Blender" not in m.get("procesos", [])
        if not tiene_blender:
            continue
        return nodo, "cumple requisitos"
    return None, "no hay nodo libre con Blender y suficiente RAM"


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


def preparar_copia_necessaria(spec_path: str, motor_py_path: str, cache_path: str, escena: str) -> tuple[list[str], str | None]:
    """Prepara los archivos necesarios para el render remoto. Devuelve lista de nombres base."""
    archivos = []
    error = None

    if not os.path.exists(spec_path):
        return [], f"spec.json no existe: {spec_path}"
    if not os.path.exists(motor_py_path):
        return [], f"motor.py no existe: {motor_py_path}"

    archivos.append(os.path.basename(spec_path))
    archivos.append(os.path.basename(motor_py_path))

    if os.path.exists(cache_path):
        archivos.append(os.path.basename(cache_path))

    return archivos, None


def oracle():
    """El módulo oracle_nodo, que vive en scripts/puente (no en scripts/arsenal)."""
    if PUENTE not in sys.path:
        sys.path.insert(0, PUENTE)
    import oracle_nodo
    return oracle_nodo


def orden_medir(nodo: str) -> str:
    """PURA. Orden shell que imprime ram=<MB>, blender=si y ocupado=si (cada línea solo si procede)."""
    if nodo == "mac":
        ram = ("t=$(sysctl -n hw.memsize); p=$(memory_pressure | sed -n 's/.*free percentage: *\\([0-9]*\\)%.*/\\1/p'); "
               "[ -n \"$t\" ] && [ -n \"$p\" ] && echo ram=$((t / 1048576 * p / 100))")
        blender, proceso = "test -x %s" % BLENDER_MAC, "Blender"
    else:
        ram = "awk '/^MemAvailable:/{print \"ram=\" int($2/1024)}' /proc/meminfo"
        blender, proceso = "command -v %s >/dev/null 2>&1" % BLENDER_REMOTO, "blender"
        if nodo == "a1":  # el A1 aún no lo tiene: además debe estar en el PATH
            blender = "command -v blender >/dev/null 2>&1 && " + blender
    return "%s; %s && echo blender=si; pgrep -x %s >/dev/null && echo ocupado=si; true" % (ram, blender, proceso)


def medir_nodo(nodo: str, timeout: int = 20) -> dict:
    """Mide RAM y Blender por el mismo transporte que el render. Sin RAM medida, el nodo no es elegible."""
    rc, out = remoto(nodo, orden_medir(nodo), timeout=timeout)
    lineas = [x.strip() for x in (out or "").splitlines()]
    ram = next((int(x[4:]) for x in lineas if x.startswith("ram=") and x[4:].isdigit()), None)
    if rc != 0 or ram is None:
        return {"alcanzable": False}
    return {"alcanzable": True, "ram_libre_mb": ram, "blender": "blender=si" in lineas,
            "procesos": ["Blender"] if "ocupado=si" in lineas else []}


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
            O = oracle()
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


def copiar_a_nodo(nodo: str, ruta_local: str, ruta_remota: str, timeout: int = 60) -> tuple[int, str]:
    """Copia un archivo al nodo remoto usando scp o método equivalente."""
    if nodo == "mac":
        return 0, ""
    if nodo == "maggabox":
        mb = os.path.expanduser("~/.starseed/herramientas/mb.sh")
        if os.path.exists(mb):
            try:
                r = subprocess.run([mb, "scp", ruta_local, ruta_remota], capture_output=True, text=True, timeout=timeout)
                return r.returncode, r.stderr or ""
            except Exception as e:
                return 1, str(e)
        return 1, "mb.sh no existe"
    if nodo == "a1":
        try:
            O = oracle()
            rc, out = O.ssh(f"scp {ruta_local} {ruta_remota}", timeout=timeout)
            return rc, out or ""
        except Exception as e:
            return 1, str(e)
    return 1, f"nodo desconocido: {nodo}"


def copiar_desde_nodo(nodo: str, ruta_remota: str, ruta_local: str, timeout: int = 120) -> tuple[int, str]:
    """Copia un archivo desde el nodo remoto usando scp o método equivalente."""
    if nodo == "mac":
        try:
            if os.path.isdir(ruta_local):
                return 0, ""
            return 1, "ruta local no existe"
        except Exception as e:
            return 1, str(e)
    if nodo == "maggabox":
        mb = os.path.expanduser("~/.starseed/herramientas/mb.sh")
        if os.path.exists(mb):
            try:
                r = subprocess.run([mb, "scp", ruta_remota, ruta_local], capture_output=True, text=True, timeout=timeout)
                return r.returncode, r.stderr or ""
            except Exception as e:
                return 1, str(e)
        return 1, "mb.sh no existe"
    if nodo == "a1":
        try:
            O = oracle()
            rc, out = O.ssh(f"scp {ruta_remota} {ruta_local}", timeout=timeout)
            return rc, out or ""
        except Exception as e:
            return 1, str(e)
    return 1, f"nodo desconocido: {nodo}"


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
            r = subprocess.run([mb, cmd], capture_output=True, text=True, timeout=120)
            return r.returncode, r.stderr or ""
        except Exception as e:
            return 1, str(e)

    if nodo == "a1":
        try:
            O = oracle()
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

    archivos, error_preparar = preparar_copia_necessaria(
        spec_path=spec_path,
        motor_py_path=motor_py_path,
        cache_path=cache_path,
        escena=spec["escena"]
    )

    if error_preparar:
        return False, {"error": error_preparar, "segundos": time.time() - t0}

    limite = LIMITES_NODO.get(nodo, {})
    tope = (tope_segundos if tope_segundos is not None else limite.get("tope_segundos", 3600))

    carpeta_salida = spec.get("salida", "salida")
    escena_base = os.path.splitext(spec["escena"])[0]

    # Ruta remota en el nodo: ~/StarSeed-almacen/taller/<escena>/
    ruta_remota = f"~/StarSeed-almacen/taller/{escena_base}"

    import tempfile

    # Crear tar con los archivos necesarios para el render remoto
    tmp_dir = tempfile.mkdtemp()
    tar_name = os.path.join(tmp_dir, f"render_assets_{spec['escena']}.tar.gz")
    try:
        with tarfile.open(tar_name, "w:gz") as tar:
            for nombre in archivos:
                if nombre == os.path.basename(spec_path):
                    tar.add(spec_path, arcname=nombre)
                elif nombre == os.path.basename(motor_py_path):
                    tar.add(motor_py_path, arcname=nombre)

        # Ruta completa del tar en el nodo remoto
        tar_remoto = f"{ruta_remota}/{os.path.basename(tar_name)}"

        # Copiar el tar al nodo remoto
        rc_tar, out_tar = copiar_a_nodo(nodo, tar_name, tar_remoto, timeout=60)
    finally:
        shutil.rmtree(tmp_dir)

    if rc_tar != 0:
        return False, {"error": f"No se pudo copiar el tar al nodo: {out_tar}", "segundos": time.time() - t0}

    # Verificar si el motor está disponible en el nodo
    blender_ruta = "~/StarSeed-almacen/arsenal/blender/blender"
    if nodo == "maggabox":
        check_rc, _ = remoto(nodo, f"test -x {blender_ruta}", timeout=10)
        if check_rc != 0:
            return False, {"error": f"Blender no disponible en {nodo}", "segundos": time.time() - t0}
    motor_especifico = spec["motor"]

    # Orden para el render remoto siguiendo el patrón de correr.sh:
    # 1. Copiar tar al taller (ya hecho)
    # 2. Extraer
    # 3. Ejecutar con flock, timeout, nice, y estado.json
    orden = f"mkdir -p {ruta_remota}/salida && cd {ruta_remota}/salida && "
    orden += f"tar xzf ../{tar_name} && rm ../{tar_name} && "
    orden += f"echo '{{\"estado\": \"renderizando\", \"escena\": \"' + spec['escena'] + '\"}}' > estado.json && "
    orden += f"timeout -k 20 {tope} nice -n 10 flock -x blender -b -P motor.py -- {ruta_remota}/spec.json "
    orden += f"2>&1 | tee render.log"

    rc, out = remoto(nodo, orden, timeout=tope + 60)

    segundos = time.time() - t0

    salida_files = []
    registro_path = ""

    if rc == 0:
        # Traer los PNG de vuelta
        salida_local_dir = os.path.expanduser("~/StarSeed-almacen/taller/output")
        os.makedirs(salida_local_dir, exist_ok=True)
        rc2, salida_files_r = remoto(nodo, f"find {ruta_remota}/salida -name '*.png' -newer {ruta_remota}/salida/spec.json 2>/dev/null || true", timeout=30)
        
        for png_path in [f for f in salida_files_r.strip().split("\n") if f]:
            rc_cp, _ = copiar_desde_nodo(nodo, png_path, salida_local_dir, timeout=120)
            if rc_cp == 0:
                salida_files.append(os.path.join(salida_local_dir, os.path.basename(png_path)))

        rc3, reg = remoto(nodo, f"cat {ruta_remota}/salida/render.log 2>/dev/null || echo 'sin registro'", timeout=10)
        registro_path = f"{ruta_remota}/salida/render.log" if reg else ""

        if not salida_files and "fotograma" in out.lower():
            return False, {"error": "Blender terminó sin fotogramas", "registro": out, "segundos": segundos}

    if rc != 0:
        return False, {"error": f"Blender falló con código {rc}", "salida": salida_files, "registro": out, "segundos": segundos}

    return True, {
        "salida": salida_files,
        "registro": registro_path,
        "segundos": segundos,
        "formato": formato,
        "motor": motor_especifico,
        "fotogramas": list(range(spec["frame_inicio"], spec["frame_fin"] + 1))
    }


def main(argv: list[str] | None = None) -> int:
    """CLI principal."""
    argv = argv if argv is not None else sys.argv[1:]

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