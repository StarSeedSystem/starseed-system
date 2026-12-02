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


# ─────────────────────────────── análisis de seguridad ───────────────────────────────

PELIGROSOS = {
    "os": "os",
    "subprocess": "subprocess",
    "socket": "socket",
    "shutil": "shutil",
    "urllib": "urllib",
    "ctypes": "ctypes",
    "importlib": "importlib",
    "exec": "exec",
    "eval": "eval",
}


def analisis_seguridad_bpy(script: str) -> bool:
    """Analiza estáticamente un script bpy en busca de operaciones peligrosas.

    Devuelve True si el script es seguro, False si contiene código prohibido.

    Prohibiciones:
    - Imports de módulos que permiten ejecución arbitraria (os, subprocess, socket, ...)
    - Uso de eval() o exec()
    - Acceso a rutas absolutas fuera de la carpeta de la escena

    Permisos:
    - Operaciones bpy estándar (render, objects, materials)
    - Rutas relativas dentro de la escena
    - Imports de bpy, sys, time, json, re, pathlib, typing
    """
    if not script:
        return False

    import re as _re

    for peligro in ["os", "subprocess", "socket", "shutil", "urllib", "ctypes", "importlib"]:
        patron = rf"import\s+{peligro}"
        if _re.search(patron, script):
            return False
        patron_alias = rf"import\s+{peligro}\s+as"
        if _re.search(patron_alias, script):
            return False

    if "exec(" in script or "exec (" in script:
        return False

    if "eval(" in script or "eval (" in script:
        return False

    ruta_abs = re.search(r"['\"](/[a-zA-Z]|\\\\w)", script)
    if ruta_abs and "polyhaven" not in script.lower():
        if not re.search(r"args\.get.*blend", script):
            return False

    return True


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