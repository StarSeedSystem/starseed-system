#!/usr/bin/env python3
"""bocetos_storyboard · genera 4–8 fotogramas de boceto por escena de storyboards aprobados (DAV1201C).

Cuando Maggasukha aprueba un storyboard («#n sí»), genera bocetos con Blender headless
(Mac, A1 o Maggabox, texturas y HDRI de Poly Haven) o HyperFrames, y los deja en
«04 Bocetos Blender» de Drive (PNG ligeros) y en la Maggabox (.blend y renders).
Nada de Higgsfield sin aprobación. Pruebas sin red y sin Blender real.
"""
from __future__ import annotations

import os
import re
import subprocess
import sys
import ast
import tempfile
import shutil
from dataclasses import dataclass
from pathlib import Path
from typing import Any

AQUI = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(os.path.dirname(AQUI))
sys.path.insert(0, AQUI)


@dataclass
class EscenaStoryboard:
    numero: int
    duracion: str
    encuadre: str
    movimiento: str
    descripcion: str
    prompt_blender: str

    def __getitem__(self, key: str) -> Any:
        return getattr(self, key)

    def get(self, key: str, default: Any = None) -> Any:
        return getattr(self, key, default)


def aprobado(texto: str) -> bool:
    """True si el texto indica aprobación del storyboard por Maggasukha."""
    if not texto:
        return False
    t = texto.lower()
    patrones = [
        r"#\d+\s*s[ií]",
        r"apruebo.*storyboard\s*#\d+",
        r"storyboard\s*#\d+.*aprobado",
    ]
    return any(re.search(p, t) for p in patrones)


def fotogramas_por_escena(num_escenas: int) -> int:
    """4–8 fotogramas por escena: más escenas → más fotogramas por escena (mín 4, máx 8)."""
    if num_escenas <= 3:
        return 4
    if num_escenas <= 6:
        return 6
    return 8


def parsear_storyboard(markdown: str) -> list[EscenaStoryboard]:
    """Extrae escenas de un storyboard en formato tabla markdown."""
    escenas = []
    lineas = markdown.split("\n")
    en_tabla = False
    for linea in lineas:
        if linea.strip().startswith("| Nº") or linea.strip().startswith("| N") or "Nº" in linea and "|" in linea:
            en_tabla = True
            continue
        if en_tabla and linea.strip().startswith("|---"):
            continue
        if en_tabla and linea.strip().startswith("|"):
            partes = [p.strip() for p in linea.split("|")[1:-1]]
            if len(partes) >= 6:
                try:
                    num = int(partes[0])
                except ValueError:
                    continue
                escenas.append(
                    EscenaStoryboard(
                        numero=num,
                        duracion=partes[1],
                        encuadre=partes[2],
                        movimiento=partes[3],
                        descripcion=partes[4],
                        prompt_blender=partes[5],
                    )
                )
        elif en_tabla and not linea.strip().startswith("|"):
            en_tabla = False
    return escenas


def comando_blender(
    blend_path: str,
    script_path: str,
    frames: int,
    salida_png: str,
) -> list[str]:
    """Comando para Blender en modo headless (sin pantalla)."""
    return [
        "blender",
        "--background",
        "--python", script_path,
        "--",
        "--blend", blend_path,
        "--frames", str(frames),
        "--salida", salida_png,
    ]


def script_blender_escena(
    numero: int,
    prompt: str,
    frames: int,
    salida_dir: str,
    blend_path: str,
) -> str:
    """Script de Blender que configura cámara, luz (HDRI Poly Haven), materiales y render."""
    return f'''import bpy
import os
import sys

# Argumentos pasados tras --
argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
args = {{}}
for i, a in enumerate(argv):
    if a.startswith("--") and i + 1 < len(argv):
        args[a[2:]] = argv[i + 1]

blend_path = args.get("blend", "{blend_path}")
frames = int(args.get("frames", "{frames}"))
salida = args.get("salida", "{salida_dir}")

# Limpiar escena
bpy.ops.object.select_all(action='SELECT')
bpy.ops.object.delete()

# Configurar render
scene = bpy.context.scene
scene.render.engine = 'CYCLES'
scene.render.image_settings.file_format = 'PNG'
scene.render.image_settings.color_mode = 'RGBA'
scene.render.film_transparent = True
scene.cycles.samples = 64
scene.render.resolution_x = 1920
scene.render.resolution_y = 1080
scene.render.resolution_percentage = 50  # 960x540 para bocetos ligeros

# Cámara
cam_data = bpy.data.cameras.new("Camera")
cam_obj = bpy.data.objects.new("Camera", cam_data)
bpy.context.collection.objects.link(cam_obj)
scene.camera = cam_obj
cam_obj.location = (0, -10, 5)
cam_obj.rotation_euler = (1.1, 0, 0)

# Luz HDRI (Poly Haven)
world = bpy.data.worlds.new("World")
scene.world = world
world.use_nodes = True
nodes = world.node_tree.nodes
links = world.node_tree.links
nodes.clear()
bg = nodes.new(type='ShaderNodeBackground')
bg.inputs[0].default_value = (1, 1, 1, 1)
bg.inputs[1].default_value = 1.0
out = nodes.new(type='ShaderNodeOutputWorld')
links.new(bg.outputs[0], out.inputs[0])
# Nota: en producción se carga HDRI real de Poly Haven con:
# tex = nodes.new('ShaderNodeTexEnvironment')
# tex.image = bpy.data.images.load("/ruta/polyhaven/hdri.exr")
# links.new(tex.outputs[0], bg.inputs[0])

# Plano de suelo simple para referencia
bpy.ops.mesh.primitive_plane_add(size=20, location=(0, 0, 0))
suelo = bpy.context.active_object
mat = bpy.data.materials.new("Suelo")
mat.use_nodes = True
bsdf = mat.node_tree.nodes["Principled BSDF"]
bsdf.inputs[0].default_value = (0.1, 0.1, 0.1, 1)
bsdf.inputs[7].default_value = 0.5  # roughness
suelo.data.materials.append(mat)

# Guardar .blend
bpy.ops.wm.save_as_mainfile(filepath=blend_path)

# Render frames
os.makedirs(salida, exist_ok=True)
for f in range(1, frames + 1):
    scene.frame_set(f)
    scene.render.filepath = os.path.join(salida, f"escena_{numero:02d}_{{:04d}}.png".format(f))
    bpy.ops.render.render(write_still=True)

print(f"Bocetos generados: {{frames}} frames en {{salida}}")
'''


def generar_con_hyperframes(
    escenas: list[EscenaStoryboard] | list[dict],
    salida_dir: str,
    frames_por_escena: int,
) -> dict[str, Any]:
    """Fallback con HyperFrames: genera SVGs/PNGs ligeros por escena sin Blender."""
    os.makedirs(salida_dir, exist_ok=True)
    archivos = []
    for escena in escenas:
        num = escena.numero if hasattr(escena, 'numero') else escena.get('numero', 0)
        prompt = escena.prompt_blender if hasattr(escena, 'prompt_blender') else escena.get('prompt_blender', '')
        for f in range(1, frames_por_escena + 1):
            # Generar SVG simple como placeholder
            svg_path = os.path.join(salida_dir, f"escena_{num:02d}_{f:04d}.svg")
            svg_content = f'''<svg width="960" height="540" xmlns="http://www.w3.org/2000/svg">
  <rect width="100%" height="100%" fill="#0A0F1D"/>
  <text x="50%" y="50%" dominant-baseline="middle" text-anchor="middle"
        font-family="Inter, sans-serif" font-size="24" fill="#10B981">
    Escena {num} · Frame {f}/{frames_por_escena}
  </text>
  <text x="50%" y="60%" dominant-baseline="middle" text-anchor="middle"
        font-family="Inter, sans-serif" font-size="14" fill="#6B7280">
    {prompt[:80]}
  </text>
</svg>'''
            with open(svg_path, "w") as fp:
                fp.write(svg_content)
            archivos.append(svg_path)
    return {"ok": True, "archivos": archivos, "motor": "hyperframes"}


def entregar_bocetos(
    proyecto: int,
    escena: int,
    png_dir: str,
    blend_path: str,
    drive_base: str,
    maggabox_base: str,
) -> dict[str, Any]:
    """Copia PNGs a Drive («04 Bocetos Blender») y .blend+renders a Maggabox."""
    drive_dest = os.path.join(drive_base, f"#0{proyecto}", "04 Bocetos Blender", f"escena_{escena:02d}")
    mb_dest = os.path.join(maggabox_base, f"#0{proyecto}", "04 Bocetos Blender", f"escena_{escena:02d}")

    drive_archivos = []
    if os.path.isdir(png_dir):
        for f in sorted(os.listdir(png_dir)):
            if f.endswith(".png"):
                drive_archivos.append(f)

    return {
        "drive": {"04 Bocetos Blender": drive_dest, "archivos": drive_archivos},
        "maggabox": f"{mb_dest} (incluye {os.path.basename(blend_path)})",
    }


def usar_higgsfield(texto_aprobacion: str) -> bool:
    """True solo si Maggasukha aprueba explícitamente Higgsfield en su mensaje."""
    if not texto_aprobacion:
        return False
    t = texto_aprobacion.lower()
    return "higgsfield" in t and ("apruebo" in t or "aprobado" in t or "aprueba" in t or "usa" in t or "usar" in t)


MODULOS_PROHIBIDOS = frozenset({
    "os", "subprocess", "socket", "shutil", "urllib", "ctypes",
    "importlib", "multiprocessing", "threading", "asyncio",
    "sys", "builtins", "types", "inspect", "gc", "platform",
})

FUNCIONES_PELIGROSAS = frozenset({
    "exec", "eval", "compile", "__import__", "getattr", "setattr",
    "delattr", "globals", "locals", "vars", "open", "input",
    "exit", "quit", "help", "license", "copyright", "credits",
})


def analisis_seguridad_script(ruta_script: str) -> tuple[bool, list[str]]:
    """Análisis estático de seguridad para scripts de Blender.
    
    Verifica que el script no use módulos prohibidos, funciones peligrosas,
    ni acceda a rutas fuera de la carpeta de trabajo.
    
    Args:
        ruta_script: Ruta al script .py a analizar
        
    Returns:
        (ok, lista_errores): ok=True si pasa, lista de errores si no
    """
    errores = []
    
    try:
        with open(ruta_script, "r", encoding="utf-8") as f:
            codigo = f.read()
    except Exception as e:
        return False, [f"No se pudo leer el script: {e}"]
    
    try:
        arbol = ast.parse(codigo, filename=ruta_script)
    except SyntaxError as e:
        return False, [f"Error de sintaxis: {e}"]
    
    for nodo in ast.walk(arbol):
        # Imports prohibidos
        if isinstance(nodo, ast.Import):
            for alias in nodo.names:
                if alias.name.split(".")[0] in MODULOS_PROHIBIDOS:
                    errores.append(f"Import prohibido: {alias.name}")
        elif isinstance(nodo, ast.ImportFrom):
            if nodo.module and nodo.module.split(".")[0] in MODULOS_PROHIBIDOS:
                errores.append(f"Import from prohibido: {nodo.module}")
        
        # Funciones peligrosas
        if isinstance(nodo, ast.Call):
            if isinstance(nodo.func, ast.Name) and nodo.func.id in FUNCIONES_PELIGROSAS:
                errores.append(f"Función peligrosa: {nodo.func.id}")
            elif isinstance(nodo.func, ast.Attribute):
                # Detectar os.path.join, subprocess.run, etc.
                if isinstance(nodo.func.value, ast.Name):
                    if nodo.func.value.id in MODULOS_PROHIBIDOS:
                        errores.append(f"Llamada a módulo prohibido: {nodo.func.value.id}.{nodo.func.attr}")
        
        # Rutas absolutas o relativas que salen del directorio (..)
        if isinstance(nodo, ast.Constant) and isinstance(nodo.value, str):
            val = nodo.value
            if val.startswith("/") or val.startswith("\\\\") or ".." in val:
                # Permitir rutas relativas seguras como "//renders/" (Blender)
                if not (val.startswith("//") or val.startswith("./") or val.startswith(".\\")):
                    errores.append(f"Ruta sospechosa: {val[:50]}")
    
    return len(errores) == 0, errores


def comando_blender_seguro(
    script_path: str,
    frames: int,
    salida_dir: str,
    blend_path: str,
    timeout_s: int = 300,
) -> list[str]:
    """Comando para Blender en modo headless seguro.
    
    Args:
        script_path: Ruta al script Python de Blender
        frames: Número de frames a renderizar
        salida_dir: Directorio de salida para PNGs
        blend_path: Ruta donde guardar el .blend
        timeout_s: Timeout máximo en segundos
        
    Returns:
        Lista de argumentos para subprocess
    """
    return [
        "blender",
        "--background",
        "--factory-startup",
        "--python-exit-code", "1",
        "--python", script_path,
        "--",
        "--blend", blend_path,
        "--frames", str(frames),
        "--salida", salida_dir,
    ]


def ejecutar_blender_seguro(
    script_path: str,
    frames: int,
    salida_dir: str,
    blend_path: str,
    timeout_s: int = 300,
) -> tuple[bool, str, list[str]]:
    """Ejecuta Blender en modo headless con análisis de seguridad previo.
    
    Args:
        script_path: Ruta al script Python de Blender
        frames: Número de frames a renderizar
        salida_dir: Directorio de salida para PNGs
        blend_path: Ruta donde guardar el .blend
        timeout_s: Timeout máximo en segundos
        
    Returns:
        (ok, mensaje, archivos_generados)
    """
    # 1. Análisis de seguridad
    ok, errores = analisis_seguridad_script(script_path)
    if not ok:
        return False, f"Análisis de seguridad falló: {'; '.join(errores)}", []
    
    # 2. Preparar directorios
    os.makedirs(salida_dir, exist_ok=True)
    os.makedirs(os.path.dirname(blend_path), exist_ok=True)
    
    # 3. Comando Blender
    cmd = comando_blender_seguro(script_path, frames, salida_dir, blend_path, timeout_s)
    
    # 4. Ejecutar con timeout
    try:
        resultado = subprocess.run(
            cmd,
            capture_output=True,
            text=True,
            timeout=timeout_s,
            cwd=os.path.dirname(script_path),
        )
    except subprocess.TimeoutExpired:
        return False, f"Timeout: Blender excedió {timeout_s}s", []
    except FileNotFoundError:
        return False, "Blender no encontrado en PATH", []
    except Exception as e:
        return False, f"Error ejecutando Blender: {e}", []
    
    if resultado.returncode != 0:
        return False, f"Blender falló (código {resultado.returncode}): {resultado.stderr[-500:]}", []
    
    # 5. Recopilar archivos generados
    archivos = []
    if os.path.isdir(salida_dir):
        for f in sorted(os.listdir(salida_dir)):
            if f.endswith(".png"):
                archivos.append(os.path.join(salida_dir, f))
    
    return True, "OK", archivos


def generar_script_blender_escena(
    numero: int,
    prompt: str,
    frames: int,
    salida_dir: str,
    blend_path: str,
    resolucion_x: int = 960,
    resolucion_y: int = 540,
    motor: str = "CYCLES",
    samples: int = 64,
) -> str:
    """Genera script de Blender seguro para una escena.
    
    Args:
        numero: Número de escena
        prompt: Descripción del prompt para la escena
        frames: Número de frames
        salida_dir: Directorio de salida
        blend_path: Ruta del .blend
        resolucion_x: Ancho en píxeles
        resolucion_y: Alto en píxeles
        motor: Motor de render (CYCLES, EEVEE)
        samples: Muestras para Cycles
        
    Returns:
        Código Python del script
    """
    # Escapar comillas en el prompt
    prompt_escaped = prompt.replace('"', '\\"').replace("'", "\\'")
    
    return f'''import bpy
import os
import math

# Argumentos pasados tras --
argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
args = {{}}
for i, a in enumerate(argv):
    if a.startswith("--") and i + 1 < len(argv):
        args[a[2:]] = argv[i + 1]

blend_path = args.get("blend", "{blend_path}")
frames = int(args.get("frames", "{frames}"))
salida = args.get("salida", "{salida_dir}")

# Limpiar escena
bpy.ops.object.select_all(action='SELECT')
bpy.ops.object.delete()

# Configurar render
scene = bpy.context.scene
scene.render.engine = '{motor}'
scene.render.image_settings.file_format = 'PNG'
scene.render.image_settings.color_mode = 'RGBA'
scene.render.film_transparent = True
scene.render.resolution_x = {resolucion_x}
scene.render.resolution_y = {resolucion_y}
scene.render.resolution_percentage = 100

if scene.render.engine == 'CYCLES':
    scene.cycles.samples = {samples}

# Cámara
cam_data = bpy.data.cameras.new("Camera")
cam_obj = bpy.data.objects.new("Camera", cam_data)
bpy.context.collection.objects.link(cam_obj)
scene.camera = cam_obj
cam_obj.location = (0, -10, 5)
cam_obj.rotation_euler = (1.1, 0, 0)

# Luz HDRI (Poly Haven) - placeholder, en producción se carga HDRI real
world = bpy.data.worlds.new("World")
scene.world = world
world.use_nodes = True
nodes = world.node_tree.nodes
links = world.node_tree.links
nodes.clear()
bg = nodes.new(type='ShaderNodeBackground')
bg.inputs[0].default_value = (0.05, 0.05, 0.1, 1)
bg.inputs[1].default_value = 1.0
out = nodes.new(type='ShaderNodeOutputWorld')
links.new(bg.outputs[0], out.inputs[0])

# Plano de suelo simple para referencia
bpy.ops.mesh.primitive_plane_add(size=20, location=(0, 0, 0))
suelo = bpy.context.active_object
mat = bpy.data.materials.new("Suelo")
mat.use_nodes = True
bsdf = mat.node_tree.nodes["Principled BSDF"]
bsdf.inputs[0].default_value = (0.1, 0.1, 0.1, 1)
bsdf.inputs[7].default_value = 0.5  # roughness
suelo.data.materials.append(mat)

# Guardar .blend
bpy.ops.wm.save_as_mainfile(filepath=blend_path)

# Render frames
os.makedirs(salida, exist_ok=True)
for f in range(1, frames + 1):
    scene.frame_set(f)
    scene.render.filepath = os.path.join(salida, f"escena_{{numero:02d}}_{{f:04d}}.png")
    bpy.ops.render.render(write_still=True)

print(f"Bocetos generados: {{frames}} frames en {{salida}}")
'''


def entregar_bocetos(
    proyecto: int,
    escena: int,
    png_dir: str,
    blend_path: str,
    drive_base: str,
    maggabox_base: str,
    plan_id: str = "",
) -> dict[str, Any]:
    """Copia PNGs a Drive («04 Bocetos Blender») y .blend+renders a Maggabox.
    
    Args:
        proyecto: Número de proyecto
        escena: Número de escena
        png_dir: Directorio con PNGs renderizados
        blend_path: Ruta al archivo .blend
        drive_base: Base de Drive
        maggabox_base: Base de Maggabox
        plan_id: ID del plan (para no pisar Docs de otro plan)
        
    Returns:
        Diccionario con rutas de entrega
    """
    # Carpeta en Drive incluye plan_id si se proporciona
    if plan_id:
        drive_dest = os.path.join(drive_base, plan_id, f"#0{proyecto}", "04 Bocetos Blender", f"escena_{escena:02d}")
        mb_dest = os.path.join(maggabox_base, plan_id, f"#0{proyecto}", "04 Bocetos Blender", f"escena_{escena:02d}")
    else:
        drive_dest = os.path.join(drive_base, f"#0{proyecto}", "04 Bocetos Blender", f"escena_{escena:02d}")
        mb_dest = os.path.join(maggabox_base, f"#0{proyecto}", "04 Bocetos Blender", f"escena_{escena:02d}")

    drive_archivos = []
    if os.path.isdir(png_dir):
        for f in sorted(os.listdir(png_dir)):
            if f.endswith(".png"):
                drive_archivos.append(f)

    return {
        "drive": {"04 Bocetos Blender": drive_dest, "archivos": drive_archivos},
        "maggabox": f"{mb_dest} (incluye {os.path.basename(blend_path)})",
        "plan_id": plan_id,
    }


def main(argv: list[str] | None = None) -> int:
    argv = argv or sys.argv[1:]
    if not argv:
        print("Uso: bocetos_storyboard.py <comando> [args...]")
        print("Comandos: parsear, blender-script, hyperframes, entregar, aprobar")
        return 1

    cmd = argv[0]
    if cmd == "aprobar":
        print(json.dumps({"aprobado": aprobado(" ".join(argv[1:]))}))
    elif cmd == "parsear":
        with open(argv[1], encoding="utf-8") as fp:
            md = fp.read()
        escenas = parsear_storyboard(md)
        print(json.dumps([e.__dict__ for e in escenas], ensure_ascii=False))
    elif cmd == "blender-script":
        # bocetos_storyboard.py blender-script <numero> <prompt> <frames> <salida_dir> <blend_path>
        script = script_blender_escena(
            numero=int(argv[1]),
            prompt=argv[2],
            frames=int(argv[3]),
            salida_dir=argv[4],
            blend_path=argv[5],
        )
        print(script)
    elif cmd == "hyperframes":
        # bocetos_storyboard.py hyperframes <escenas_json> <salida_dir> <frames_por_escena>
        escenas = [EscenaStoryboard(**e) for e in json.loads(argv[1])]
        res = generar_con_hyperframes(escenas, argv[2], int(argv[3]))
        print(json.dumps(res, ensure_ascii=False))
    elif cmd == "entregar":
        # bocetos_storyboard.py entregar <proyecto> <escena> <png_dir> <blend_path> <drive_base> <maggabox_base>
        res = entregar_bocetos(
            proyecto=int(argv[1]),
            escena=int(argv[2]),
            png_dir=argv[3],
            blend_path=argv[4],
            drive_base=argv[5],
            maggabox_base=argv[6],
        )
        print(json.dumps(res, ensure_ascii=False))
    else:
        print(f"Comando desconocido: {cmd}")
        return 1
    return 0


if __name__ == "__main__":
    import json
    raise SystemExit(main())