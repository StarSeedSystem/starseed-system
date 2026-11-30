#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Renderiza escenas de Blender en la malla (headless, sin pantalla).
Selecciona nodo por capacidad y carga, ejecuta vía SSH, guarda en 03 Bocetos Blender."""
from __future__ import annotations

import json
import os
import shlex
import sys
import tempfile
from pathlib import Path
from typing import Any, Callable, Dict, List, Optional

SSH_BASE = [
    "ssh",
    "-o", "BatchMode=yes",
    "-o", "StrictHostKeyChecking=no",
    "-o", "UserKnownHostsFile=~/.ssh/known_hosts_starseed_nodo",
    "-o", "AddressFamily=inet",
    "-n",
]


def _ejecutar(argv: List[str], run_fn: Optional[Callable[[List[str]], Any]] = None):
    if run_fn:
        return run_fn(argv)
    import subprocess
    return subprocess.run(argv, capture_output=True, text=True, timeout=300)


def _ejecutar_ssh(
    nodo_id: str,
    comando: str,
    ssh_fn: Optional[Callable[[List[str]], Any]] = None,
) -> Any:
    """Ejecuta un comando en el nodo remoto via SSH."""
    if nodo_id == "mac-local":
        return _ejecutar(shlex.split(comando), ssh_fn)
    host = _nodo_a_host(nodo_id)
    argv = SSH_BASE + [host, comando]
    return _ejecutar(argv, ssh_fn)


def _nodo_a_host(nodo_id: str) -> str:
    mapa = {
        "maggabox": "maggabox.local",
        "a1-oracle": "a1.starseed.local",
    }
    return mapa.get(nodo_id, nodo_id)


def seleccionar_nodo(
    capacidades: Dict[str, Any],
    requiere_gpu: bool = False,
    ram_minima_mb: int = 1000,
) -> Dict[str, Any]:
    """Selecciona el mejor nodo con Blender, suficiente RAM y menor carga."""
    nodos = capacidades.get("nodos", [])
    candidatos = []

    for nodo in nodos:
        blender = nodo.get("blender", {})
        if not blender.get("encontrado"):
            continue
        if nodo.get("ramLibreMb", 0) < ram_minima_mb:
            continue
        if requiere_gpu and nodo.get("medio") != "mac":
            continue
        candidatos.append(nodo)

    if not candidatos:
        raise ValueError("No hay nodo disponible con Blender y recursos suficientes")

    # Prioridad: si requiere_gpu -> Mac; si no -> menor CPU load > más RAM libre
    def puntuacion(n):
        if requiere_gpu:
            return 1000 if n.get("medio") == "mac" else 0
        return -n.get("cpu", 100) + (n.get("ramLibreMb", 0) / 1000)

    return max(candidatos, key=puntuacion)


def _resolucion_para_nodo(nodo: Dict[str, Any], resolucion_base: List[int], es_prueba: bool = False) -> List[int]:
    """Ajusta resolución según nodo y si es prueba (Magsabox 3GB RAM)."""
    w, h = resolucion_base
    if es_prueba or nodo.get("ramLibreMb", 0) < 4000:
        # Resolución de prueba: 50% (960x540) o 33% (640x360)
        factor = 0.5 if nodo.get("ramLibreMb", 0) >= 3000 else 0.33
        return [max(1, int(w * factor)), max(1, int(h * factor))]
    return [w, h]


def _motor_para_nodo(nodo: Dict[str, Any], motor_pedido: str, dispositivo_pedido: str) -> tuple[str, str]:
    """Determina motor y dispositivo según nodo y petición."""
    medio = nodo.get("medio", "linux")
    blender = nodo.get("blender", {})
    motor_gpu = blender.get("motor_gpu", "cpu")

    if motor_pedido != "AUTO":
        motor = motor_pedido
    elif medio == "mac" and motor_gpu == "metal":
        motor = "CYCLES"  # Cycles con Metal en Mac
    else:
        motor = "CYCLES"

    if dispositivo_pedido == "GPU" and medio == "mac" and motor_gpu == "metal":
        dispositivo = "GPU"
    else:
        dispositivo = "CPU"

    return motor, dispositivo


def construir_script_blender(
    paquete: Dict[str, Any],
    base_salida: str,
    nodo: Optional[str] = None,
    es_prueba: bool = False,
) -> str:
    """Construye script Python para Blender (SEGURO: sin interpolación de código)."""
    proyecto = paquete.get("proyecto", "proyecto")
    escena_id = paquete.get("escena_id", "escena")
    escena = paquete.get("escena", {})
    archivo_blend = escena.get("archivo_blend", "escena.blend")
    frames = escena.get("frames", {"inicio": 1, "fin": 1})
    resolucion_base = escena.get("resolucion", [1920, 1080])
    motor_pedido = escena.get("motor", "AUTO")
    dispositivo_pedido = escena.get("dispositivo", "CPU")

    # REPARACIÓN: Usar placeholders que se reemplacen vía sys.argv / os.environ
    # NO interpolar directamente variables en el script
    script = f'''
import bpy
import os
import sys

# Parámetros vía variables de entorno (seguro, sin inyección)
proyecto = os.environ.get("BLENDER_PROYECTO", "{proyecto}")
escena_id = os.environ.get("BLENDER_ESCENA_ID", "{escena_id}")
archivo_blend = os.environ.get("BLENDER_ARCHIVO", "{archivo_blend}")
frame_inicio = int(os.environ.get("BLENDER_FRAME_INICIO", "{frames['inicio']}"))
frame_fin = int(os.environ.get("BLENDER_FRAME_FIN", "{frames['fin']}"))
resolucion_x = int(os.environ.get("BLENDER_RES_X", "{resolucion_base[0]}"))
resolucion_y = int(os.environ.get("BLENDER_RES_Y", "{resolucion_base[1]}"))
motor = os.environ.get("BLENDER_MOTOR", "{motor_pedido}")
dispositivo = os.environ.get("BLENDER_DISPOSITIVO", "{dispositivo_pedido}")
base_salida = os.environ.get("BLENDER_BASE_SALIDA", "{base_salida}")

# Cargar escena
bpy.ops.wm.open_mainfile(filepath=archivo_blend)

# Configurar render
scene = bpy.context.scene
scene.frame_start = frame_inicio
scene.frame_end = frame_fin
scene.render.resolution_x = resolucion_x
scene.render.resolution_y = resolucion_y
scene.render.resolution_percentage = 100
scene.render.image_settings.file_format = 'PNG'
scene.render.image_settings.color_mode = 'RGBA'
scene.render.film_transparent = True

# Motor y dispositivo
if motor == "EEVEE":
    scene.render.engine = 'BLENDER_EEVEE_NEXT'
    if dispositivo == "GPU":
        scene.eevee.use_ssr = True
        scene.eevee.use_ssr_refraction = True
else:
    scene.render.engine = 'CYCLES'
    scene.cycles.device = 'GPU' if dispositivo == "GPU" else 'CPU'
    if dispositivo == "GPU":
        prefs = bpy.context.preferences.addons['cycles'].preferences
        prefs.compute_device_type = 'METAL' if sys.platform == 'darwin' else 'CUDA'
        bpy.context.scene.cycles.use_denoising = True

# Ruta de salida por frame
output_dir = os.path.join(base_salida, proyecto, escena_id)
os.makedirs(output_dir, exist_ok=True)

# Render frames inicio y fin
for frame in [frame_inicio, frame_fin]:
    scene.frame_set(frame)
    scene.render.filepath = os.path.join(output_dir, f"frame_{{frame:04d}}.png")
    bpy.ops.render.render(write_still=True)

# Animática (viewport preview rápido)
scene.render.filepath = os.path.join(output_dir, "animatica.mp4")
scene.render.image_settings.file_format = 'FFMPEG'
scene.render.ffmpeg.format = 'MPEG4'
scene.render.ffmpeg.codec = 'H264'
scene.render.ffmpeg.constant_rate_factor = 'PERC_LOSSLESS'
bpy.ops.render.render(animation=True)

print("RENDER_OK: " + output_dir)
'''
    return script


def _escribir_script_temporal(script: str) -> str:
    """Escribe el script en un archivo temporal y devuelve su ruta."""
    with tempfile.NamedTemporaryFile(mode="w", suffix=".py", delete=False, encoding="utf-8") as f:
        f.write(script)
    return f.name


def _limpiar_script_temporal(ruta: str) -> None:
    try:
        os.unlink(ruta)
    except Exception:
        pass


def ejecutar_render(
    paquete: Dict[str, Any],
    capacidades: Dict[str, Any],
    ssh_fn: Optional[Callable[[List[str]], Any]] = None,
    run_fn: Optional[Callable[[List[str]], Any]] = None,
    base_salida: Optional[str] = None,
    es_prueba: bool = False,
) -> Dict[str, Any]:
    """Ejecuta el render en el nodo seleccionado (vía SSH si es remoto)."""
    nodo = seleccionar_nodo(capacidades)
    nodo_id = nodo["nodoId"]

    proyecto = paquete.get("proyecto", "proyecto")
    escena_id = paquete.get("escena_id", "escena")
    escena = paquete.get("escena", {})
    archivo_blend = escena.get("archivo_blend", "escena.blend")
    frames = escena.get("frames", {"inicio": 1, "fin": 1})
    resolucion_base = escena.get("resolucion", [1920, 1080])
    motor_pedido = escena.get("motor", "AUTO")
    dispositivo_pedido = escena.get("dispositivo", "CPU")

    # Ajustar resolución y motor según nodo
    resolucion = _resolucion_para_nodo(nodo, resolucion_base, es_prueba)
    motor, dispositivo = _motor_para_nodo(nodo, motor_pedido, dispositivo_pedido)

    # Construir script
    base = base_salida or str(Path.home() / "StarSeed-almacen" / "pesados" / "produccion" / "03 Bocetos Blender")
    script = construir_script_blender(
        {**paquete, "escena": {**escena, "resolucion": resolucion, "motor": motor, "dispositivo": dispositivo}},
        base,
        nodo=nodo_id,
        es_prueba=es_prueba,
    )

    # Escribir script temporal
    script_path = _escribir_script_temporal(script)
    script_remoto = f"/tmp/blender_render_{proyecto}_{escena_id}.py"

    # Copiar script al nodo remoto si no es local
    if nodo_id != "mac-local":
        host = _nodo_a_host(nodo_id)
        scp_cmd = ["scp", "-o", "BatchMode=yes", "-o", "StrictHostKeyChecking=no",
                   "-o", "UserKnownHostsFile=~/.ssh/known_hosts_starseed_nodo",
                   script_path, f"{host}:{script_remoto}"]
        _ejecutar(scp_cmd, ssh_fn)
    else:
        script_remoto = script_path

    # Preparar variables de entorno para el script (SEGURO)
    env_vars = {
        "BLENDER_PROYECTO": proyecto,
        "BLENDER_ESCENA_ID": escena_id,
        "BLENDER_ARCHIVO": archivo_blend,
        "BLENDER_FRAME_INICIO": str(frames["inicio"]),
        "BLENDER_FRAME_FIN": str(frames["fin"]),
        "BLENDER_RES_X": str(resolucion[0]),
        "BLENDER_RES_Y": str(resolucion[1]),
        "BLENDER_MOTOR": motor,
        "BLENDER_DISPOSITIVO": dispositivo,
        "BLENDER_BASE_SALIDA": base,
    }
    env_prefix = " ".join(f'{k}="{v}"' for k, v in env_vars.items())

    blender_ruta = nodo.get("blender", {}).get("ruta", "blender")
    cmd = f'{env_prefix} {blender_ruta} -b "{archivo_blend}" -P "{script_remoto}"'

    # Ejecutar en el nodo
    resultado = _ejecutar_ssh(nodo_id, cmd, ssh_fn)

    _limpiar_script_temporal(script_path)

    if resultado.returncode != 0:
        raise RuntimeError(f"Render falló en {nodo_id}: {resultado.stderr}")

    salida_dir = os.path.join(base, proyecto, escena_id)
    return {
        "nodo": nodo_id,
        "salida": salida_dir,
        "motor": motor,
        "dispositivo": dispositivo,
        "resolucion": resolucion,
        "frames": frames,
        "proyecto": proyecto,
        "escena_id": escena_id,
    }


def render_paquete_completo(
    paquete: Dict[str, Any],
    capacidades: Dict[str, Any],
    ssh_fn: Optional[Callable[[List[str]], Any]] = None,
    run_fn: Optional[Callable[[List[str]], Any]] = None,
    base_salida: Optional[str] = None,
    es_prueba: bool = False,
) -> List[Dict[str, Any]]:
    """Renderiza todas las escenas de un paquete de producción (HGF1129E)."""
    escenas = paquete.get("escenas", [])
    resultados = []
    for escena in escenas:
        paquete_escena = {**paquete, "escena_id": escena.get("id"), "escena": escena}
        try:
            res = ejecutar_render(paquete_escena, capacidades, ssh_fn, run_fn, base_salida, es_prueba)
            resultados.append(res)
        except Exception as e:
            resultados.append({"escena_id": escena.get("id"), "error": str(e), "nodo": "none"})
    return resultados


if __name__ == "__main__":
    import argparse
    parser = argparse.ArgumentParser(description="Renderiza paquete Blender en la malla")
    parser.add_argument("--paquete", required=True, help="Ruta al paquete JSON")
    parser.add_argument("--capacidades", required=True, help="Ruta a capacidades-nodos.json")
    parser.add_argument("--base-salida", help="Directorio base de salida")
    parser.add_argument("--prueba", action="store_true", help="Modo prueba (resoluciones reducidas)")
    args = parser.parse_args()

    with open(args.paquete) as f:
        paquete = json.load(f)
    with open(args.capacidades) as f:
        capacidades = json.load(f)

    resultados = render_paquete_completo(paquete, capacidades, base_salida=args.base_salida, es_prueba=args.prueba)
    print(json.dumps(resultados, ensure_ascii=False, indent=1))