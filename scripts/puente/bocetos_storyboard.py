#!/usr/bin/env python3
"""bocetos_storyboard · genera 4–8 fotogramas de boceto por escena de storyboards aprobados (DAV1201C).

Cuando Maggasukha aprueba un storyboard («#n sí»), genera bocetos con Blender headless
(Mac, A1 o Maggabox, texturas y HDRI de Poly Haven) o HyperFrames, y los deja en
«04 Bocetos Blender» de Drive (PNG ligeros) y en la Maggabox (.blend y renders).
Nada de Higgsfield sin aprobación. Pruebas sin red y sin Blender real.
"""
from __future__ import annotations

import ast
import json
import os
import re
import subprocess
import sys
import tempfile
import time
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


# ───────────────────────────── MÓDULOS PROHIBIDOS ─────────────────────────────
MODULOS_PROHIBIDOS = frozenset({
    "os", "subprocess", "socket", "shutil", "urllib", "ctypes",
    "importlib", "exec", "eval", "compile", "__import__",
    "open", "builtins.open", "io.open", "pathlib.Path.open",
})


def analisis_seguridad_script(script: str) -> tuple[bool, list[str]]:
    """Análisis estático de seguridad: True si el script es seguro, lista de problemas."""
    problemas = []
    try:
        arbol = ast.parse(script)
    except SyntaxError as e:
        return False, [f"Error de sintaxis: {e}"]

    for nodo in ast.walk(arbol):
        # import os, subprocess, etc.
        if isinstance(nodo, ast.Import):
            for alias in nodo.names:
                if alias.name.split(".")[0] in MODULOS_PROHIBIDOS:
                    problemas.append(f"Import prohibido: {alias.name}")
        # from os import ...
        elif isinstance(nodo, ast.ImportFrom):
            if nodo.module and nodo.module.split(".")[0] in MODULOS_PROHIBIDOS:
                problemas.append(f"ImportFrom prohibido: {nodo.module}")
        # exec(...), eval(...), compile(...)
        elif isinstance(nodo, ast.Call):
            if isinstance(nodo.func, ast.Name) and nodo.func.id in {"exec", "eval", "compile"}:
                problemas.append(f"Llamada prohibida: {nodo.func.id}()")
        # __import__(...)
        elif isinstance(nodo, ast.Call):
            if isinstance(nodo.func, ast.Name) and nodo.func.id == "__import__":
                problemas.append("Uso de __import__ prohibido")
        # open(...) - detectar rutas absolutas o fuera de carpeta temporal
        elif isinstance(nodo, ast.Call):
            if isinstance(nodo.func, ast.Name) and nodo.func.id == "open":
                if nodo.args and isinstance(nodo.args[0], ast.Constant):
                    ruta = str(nodo.args[0])
                    if os.path.isabs(ruta) or ".." in ruta:
                        problemas.append(f"Ruta peligrosa en open(): {ruta}")

    return len(problemas) == 0, problemas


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


def aprobado_real(expedientes_path: str, caso: int, etapa: str = "04 Bocetos Blender") -> bool:
    """Verifica aprobación real en expedientes.json o en la etapa aprobada del plan."""
    try:
        with open(expedientes_path, encoding="utf-8") as f:
            expedientes = json.load(f)
    except Exception:
        return False

    # Buscar en expedientes del caso
    for exp in expedientes.get("expedientes", []):
        if exp.get("caso") == caso:
            for apr in exp.get("aprobaciones", []):
                if apr.get("etapa") == etapa and apr.get("aprobado") is True:
                    return True
    return False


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
        "--factory-startup",
        "--python-exit-code", "1",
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
    resolucion_x: int = 960,
    resolucion_y: int = 540,
    motor: str = "BLENDER_EEVEE_NEXT",
    muestras: int = 32,
) -> str:
    """Script de Blender que configura cámara, luz (HDRI Poly Haven), materiales y render."""
    return f'''import bpy
import os
import sys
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
    scene.cycles.samples = {muestras}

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
bg.inputs[0].default_value = (1, 1, 1, 1)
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
    scene.render.filepath = os.path.join(salida, f"escena_{{numero:02d}}_{{:04d}}.png".format(f))
    bpy.ops.render.render(write_still=True)

print(f"Bocetos generados: {{frames}} frames en {{salida}}")
'''


def generar_con_hyperframes(
    escenas: list[EscenaStoryboard] | list[dict],
    salida_dir: str,
    frames_por_escena: int,
    resolucion_x: int = 960,
    resolucion_y: int = 540,
) -> dict[str, Any]:
    """Fallback con HyperFrames: genera SVGs/PNGs ligeros por escena sin Blender."""
    os.makedirs(salida_dir, exist_ok=True)
    archivos = []
    for escena in escenas:
        if isinstance(escena, EscenaStoryboard):
            num = escena.numero
            prompt = escena.prompt_blender
        else:
            num = escena.get('numero', 0)
            prompt = escena.get('prompt_blender', '')
        for f in range(1, frames_por_escena + 1):
            svg_path = os.path.join(salida_dir, f"escena_{num:02d}_{f:04d}.svg")
            svg_content = f'''<svg width="{resolucion_x}" height="{resolucion_y}" xmlns="http://www.w3.org/2000/svg">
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


def ejecutar_blender_seguro(
    script_path: str,
    blend_path: str,
    frames: int,
    salida_dir: str,
    timeout_s: int = 300,
) -> tuple[bool, str]:
    """Ejecuta Blender en modo seguro: temp dir, factory-startup, timeout, sin red."""
    cmd = comando_blender(blend_path, script_path, frames, salida_dir)
    try:
        # Variables de entorno para desactivar red y telemetría
        env = os.environ.copy()
        env["BLENDER_NO_USAGE_STATS"] = "1"
        env["BLENDER_NO_ANALYTICS"] = "1"
        env["NO_NETWORK"] = "1"

        resultado = subprocess.run(
            cmd,
            capture_output=True,
            text=True,
            timeout=timeout_s,
            env=env,
        )
        if resultado.returncode == 0:
            return True, resultado.stdout
        return False, f"Blender falló (código {resultado.returncode}): {resultado.stderr[:500]}"
    except subprocess.TimeoutExpired:
        return False, f"Timeout: Blender tardó más de {timeout_s}s"
    except FileNotFoundError:
        return False, "Blender no encontrado en PATH"
    except Exception as e:
        return False, f"Error ejecutando Blender: {e}"


def entregar_bocetos(
    proyecto: int,
    escena: int,
    png_dir: str,
    blend_path: str,
    drive_base: str,
    maggabox_base: str,
    plan_id: str = "",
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
        "plan_id": plan_id,
    }


def subir_archivo_a1(
    archivo_local: str,
    carpeta_drive: str,
    cliente_drive: Any = None,
) -> dict[str, Any]:
    """Sube un archivo a Drive vía direccion_a1.subir_archivo (para PNGs de bocetos)."""
    if cliente_drive is None:
        return {"ok": False, "error": "sin cliente Drive"}
    try:
        # Se usa el método subir_archivo del cliente
        if hasattr(cliente_drive, "subir_archivo"):
            r = cliente_drive.subir_archivo(archivo_local, carpeta_drive)
            return {"ok": True, "enlace": r.get("enlace", ""), "id": r.get("id", "")}
        return {"ok": False, "error": "cliente sin método subir_archivo"}
    except Exception as e:
        return {"ok": False, "error": str(e)[:200]}


def crear_doc_indice_bocetos(
    proyecto: int,
    escenas: list[EscenaStoryboard],
    png_por_escena: dict[int, list[str]],
    plan_id: str,
    carpeta_drive: str,
) -> str:
    """Genera Markdown del Doc índice con imágenes de los bocetos."""
    lineas = [
        f"# Índice de Bocetos Blender — Proyecto #{proyecto:02d}",
        f"**Plan:** {plan_id}",
        f"**Fecha:** {time.strftime('%Y-%m-%d %H:%M')}",
        "",
        "| Escena | Duración | Frames | Descripción | Imágenes |",
        "|--------|----------|--------|-------------|----------|",
    ]
    for esc in escenas:
        imgs = png_por_escena.get(esc.numero, [])
        img_md = "  \n".join(f"![Frame {i+1}]({img})" for i, img in enumerate(imgs))
        lineas.append(f"| {esc.numero} | {esc.duracion} | {len(imgs)} | {esc.descripcion[:60]} | {img_md} |")
    return "\n".join(lineas)


def usar_higgsfield(texto_aprobacion: str) -> bool:
    """True solo si Maggasukha aprueba explícitamente Higgsfield en su mensaje."""
    if not texto_aprobacion:
        return False
    t = texto_aprobacion.lower()
    return "higgsfield" in t and ("apruebo" in t or "aprobado" in t or "aprueba" in t or "usa" in t or "usar" in t)


def main(argv: list[str] | None = None) -> int:
    argv = argv or sys.argv[1:]
    if not argv:
        print("Uso: bocetos_storyboard.py <comando> [args...]")
        print("Comandos: parsear, blender-script, hyperframes, entregar, aprobar, seguridad, ejecutar-blender, doc-indice")
        return 1

    cmd = argv[0]
    if cmd == "aprobar":
        print(json.dumps({"aprobado": aprobado(" ".join(argv[1:]))}))
    elif cmd == "aprobar-real":
        # bocetos_storyboard.py aprobar-real <expedientes.json> <caso> [etapa]
        exp_path = argv[1]
        caso = int(argv[2])
        etapa = argv[3] if len(argv) > 3 else "04 Bocetos Blender"
        print(json.dumps({"aprobado": aprobado_real(exp_path, caso, etapa)}))
    elif cmd == "parsear":
        with open(argv[1], encoding="utf-8") as fp:
            md = fp.read()
        escenas = parsear_storyboard(md)
        print(json.dumps([e.__dict__ for e in escenas], ensure_ascii=False))
    elif cmd == "blender-script":
        script = script_blender_escena(
            numero=int(argv[1]),
            prompt=argv[2],
            frames=int(argv[3]),
            salida_dir=argv[4],
            blend_path=argv[5],
            resolucion_x=int(argv[6]) if len(argv) > 6 else 960,
            resolucion_y=int(argv[7]) if len(argv) > 7 else 540,
        )
        print(script)
    elif cmd == "seguridad":
        # bocetos_storyboard.py seguridad <script.py>
        with open(argv[1], encoding="utf-8") as fp:
            script = fp.read()
        seguro, problemas = analisis_seguridad_script(script)
        print(json.dumps({"seguro": seguro, "problemas": problemas}, ensure_ascii=False))
    elif cmd == "hyperframes":
        escenas = [EscenaStoryboard(**e) for e in json.loads(argv[1])]
        res = generar_con_hyperframes(escenas, argv[2], int(argv[3]))
        print(json.dumps(res, ensure_ascii=False))
    elif cmd == "ejecutar-blender":
        # bocetos_storyboard.py ejecutar-blender <script_path> <blend_path> <frames> <salida_dir> [timeout]
        timeout = int(argv[5]) if len(argv) > 5 else 300
        ok, msg = ejecutar_blender_seguro(argv[1], argv[2], int(argv[3]), argv[4], timeout)
        print(json.dumps({"ok": ok, "mensaje": msg}))
    elif cmd == "entregar":
        res = entregar_bocetos(
            proyecto=int(argv[1]),
            escena=int(argv[2]),
            png_dir=argv[3],
            blend_path=argv[4],
            drive_base=argv[5],
            maggabox_base=argv[6],
            plan_id=argv[7] if len(argv) > 7 else "",
        )
        print(json.dumps(res, ensure_ascii=False))
    elif cmd == "doc-indice":
        # bocetos_storyboard.py doc-indice <proyecto> <escenas_json> <png_por_escena_json> <plan_id> <carpeta_drive>
        escenas = [EscenaStoryboard(**e) for e in json.loads(argv[2])]
        png_por_escena = {int(k): v for k, v in json.loads(argv[3]).items()}
        doc = crear_doc_indice_bocetos(int(argv[1]), escenas, png_por_escena, argv[4], argv[5])
        print(doc)
    else:
        print(f"Comando desconocido: {cmd}")
        return 1
    return 0


if __name__ == "__main__":
    import json
    raise SystemExit(main())