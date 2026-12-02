#!/usr/bin/env python3
"""style_frames · compone style frames con HyperFrames CLI y los renderiza a PNG
en 16:9, 9:16 y 4:5 con los tokens de la marca Trinity Liquid Crystal.

Entrada: storyboard v3 de PAZ1201 (bocetos de formato y estilo por escena)
y plantillas de IDA1201 «03 Plantillas por formato y red».
Salida: PNGs en Drive y Maggabox como MAT1201B.
Si HyperFrames CLI no está, lo reporta; no lo finge.
Pruebas sin red.
"""
from __future__ import annotations

import json
import os
import re
import shutil
import subprocess
import sys
from dataclasses import dataclass, asdict
from pathlib import Path
from typing import Any

AQUI = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(os.path.dirname(AQUI))
sys.path.insert(0, AQUI)


@dataclass
class Formato:
    """Formato de salida con sus dimensiones."""
    nombre: str
    ancho: int
    alto: int
    proporcion: str

    def __post_init__(self):
        if self.ancho <= 0 or self.alto <= 0:
            raise ValueError("Dimensiones deben ser positivas")


@dataclass
class TokensTrinity:
    """Tokens de la marca Trinity Liquid Crystal."""
    zenith: str = "#007FFF"
    zenith_rgb: str = "0, 127, 255"
    horizonte: str = "#10B981"
    horizonte_rgb: str = "16, 185, 129"
    logica: str = "#FFBF00"
    logica_rgb: str = "255, 191, 0"
    anchor: str = "#DC143C"
    anchor_rgb: str = "220, 20, 60"
    noche: str = "#0A0F1D"
    noche_rgb: str = "10, 15, 29"
    cyan: str = "#00F0FF"
    cyan_rgb: str = "0, 240, 255"
    magenta: str = "#D946EF"
    magenta_rgb: str = "217, 70, 239"
    violet: str = "#A855F7"
    violet_rgb: str = "168, 85, 247"

    def a_css_vars(self) -> dict[str, str]:
        return {
            "--trinity-zenith": self.zenith,
            "--trinity-zenith-rgb": self.zenith_rgb,
            "--trinity-horizonte": self.horizonte,
            "--trinity-horizonte-rgb": self.horizonte_rgb,
            "--trinity-logica": self.logica,
            "--trinity-logica-rgb": self.logica_rgb,
            "--trinity-anchor": self.anchor,
            "--trinity-anchor-rgb": self.anchor_rgb,
            "--trinity-noche": self.noche,
            "--trinity-noche-rgb": self.noche_rgb,
            "--trinity-cyan": self.cyan,
            "--trinity-cyan-rgb": self.cyan_rgb,
            "--trinity-magenta": self.magenta,
            "--trinity-magenta-rgb": self.magenta_rgb,
            "--trinity-violet": self.violet,
            "--trinity-violet-rgb": self.violet_rgb,
        }


@dataclass
class EscenaStyleFrame:
    """Escena del storyboard con su style frame descrito."""
    numero: int
    duracion: str
    encuadre: str
    movimiento: str
    descripcion: str
    prompt_blender: str
    estilo_16_9: str = ""
    estilo_9_16: str = ""
    estilo_4_5: str = ""
    paleta_tokens: str = ""
    tipografia: str = ""
    rotulos: str = ""

    def __getitem__(self, key: str) -> Any:
        return getattr(self, key)

    def get(self, key: str, default: Any = None) -> Any:
        return getattr(self, key, default)


FORMATOS_SALIDA = [
    Formato("16:9", 1920, 1080, "16:9"),
    Formato("9:16", 1080, 1920, "9:16"),
    Formato("4:5", 1080, 1350, "4:5"),
]

TOKENS_TRINITY = TokensTrinity()


def hyperframes_disponible() -> tuple[bool, str]:
    """Verifica si HyperFrames CLI está instalado y disponible.
    
    Returns:
        (bool, str): (disponible, mensaje/ruta)
    """
    for cmd in ("hyperframes", "npx hyperframes"):
        partes = cmd.split()
        try:
            r = subprocess.run(
                partes + ["--version"],
                capture_output=True,
                text=True,
                timeout=10,
            )
            if r.returncode == 0:
                version = r.stdout.strip()
                return True, f"{cmd} ({version})"
        except (FileNotFoundError, subprocess.TimeoutExpired):
            continue
    return False, "HyperFrames CLI no encontrado (probado 'hyperframes' y 'npx hyperframes')"


def parsear_storyboard_v3(markdown: str) -> list[EscenaStyleFrame]:
    """Extrae escenas del storyboard v3 con sus bocetos de formato y estilo.
    
    El storyboard v3 incluye por escena: nº, duración, encuadre, movimiento,
    descripción visual, fase de la Matriz, paleta (tokens), transición,
    sonido, herramienta, y BOCETO DE FORMATO Y ESTILO para 16:9, 9:16, 4:5.
    """
    escenas = []
    lineas = markdown.split("\n")
    en_tabla = False
    
    for linea in lineas:
        if linea.strip().startswith("| N") and ("nº" in linea.lower() or "escena" in linea.lower()):
            en_tabla = True
            continue
        if en_tabla and linea.strip().startswith("|---"):
            continue
        if en_tabla and linea.strip().startswith("|"):
            partes = [p.strip() for p in linea.split("|")[1:-1]]
            if len(partes) >= 7:
                try:
                    num = int(partes[0])
                except ValueError:
                    continue
                # Columnas esperadas: Nº, Duración, Encuadre, Movimiento, Descripción, Prompt Blender, Estilo 16:9, Estilo 9:16, Estilo 4:5, Paleta, Tipografía, Rótulos
                escenas.append(
                    EscenaStyleFrame(
                        numero=num,
                        duracion=partes[1] if len(partes) > 1 else "",
                        encuadre=partes[2] if len(partes) > 2 else "",
                        movimiento=partes[3] if len(partes) > 3 else "",
                        descripcion=partes[4] if len(partes) > 4 else "",
                        prompt_blender=partes[5] if len(partes) > 5 else "",
                        estilo_16_9=partes[6] if len(partes) > 6 else "",
                        estilo_9_16=partes[7] if len(partes) > 7 else "",
                        estilo_4_5=partes[8] if len(partes) > 8 else "",
                        paleta_tokens=partes[9] if len(partes) > 9 else "",
                        tipografia=partes[10] if len(partes) > 10 else "",
                        rotulos=partes[11] if len(partes) > 11 else "",
                    )
                )
        elif en_tabla and not linea.strip().startswith("|"):
            en_tabla = False
    return escenas


def generar_composicion_hyperframes(
    escena: EscenaStyleFrame,
    formato: Formato,
    tokens: TokensTrinity,
    plantilla_base: str = "",
) -> str:
    """Genera el HTML de composición HyperFrames para una escena y formato.
    
    Args:
        escena: Datos de la escena con style frame descrito
        formato: Formato de salida (16:9, 9:16, 4:5)
        tokens: Tokens de marca Trinity
        plantilla_base: Plantilla opcional de IDA1201 «03»
    
    Returns:
        HTML string listo para HyperFrames
    """
    estilo = {
        "16:9": escena.estilo_16_9,
        "9:16": escena.estilo_9_16,
        "4:5": escena.estilo_4_5,
    }.get(formato.proporcion, "")
    
    css_vars = tokens.a_css_vars()
    css_vars_str = "\n".join(f"  {k}: {v};" for k, v in css_vars.items())
    
    # Estilo base del formato
    estilo_formato = f"""
    <style>
    :root {{
{css_vars_str}
      --format-width: {formato.ancho}px;
      --format-height: {formato.alto}px;
      --aspect-ratio: {formato.proporcion};
    }}
    * {{ box-sizing: border-box; margin: 0; padding: 0; }}
    body {{
      width: var(--format-width);
      height: var(--format-height);
      background: var(--trinity-noche);
      color: white;
      font-family: 'Rajdhani', 'Inter', sans-serif;
      overflow: hidden;
      position: relative;
    }}
    .frame {{
      width: 100%;
      height: 100%;
      display: grid;
      place-items: center;
      position: relative;
    }}
    .safe-zone {{
      width: 90%;
      height: 90%;
      border: 1px dashed var(--trinity-cyan);
      pointer-events: none;
    }}
    .content {{
      max-width: 90%;
      text-align: center;
      padding: 2rem;
    }}
    .title {{ font-size: clamp(2rem, 5vw, 4rem); font-weight: 700; margin-bottom: 1rem; }}
    .subtitle {{ font-size: clamp(1rem, 2.5vw, 1.5rem); opacity: 0.8; margin-bottom: 2rem; }}
    .tokens {{ font-size: 0.875rem; font-family: 'JetBrains Mono', monospace; opacity: 0.6; }}
    .zenith {{ color: var(--trinity-zenith); }}
    .horizonte {{ color: var(--trinity-horizonte); }}
    .logica {{ color: var(--trinity-logica); }}
    .anchor {{ color: var(--trinity-anchor); }}
    .cyan {{ color: var(--trinity-cyan); }}
    </style>
    """
    
    contenido = f"""
    <div class="frame">
      <div class="safe-zone" aria-hidden="true"></div>
      <div class="content">
        <h1 class="title">Escena {escena.numero:02d}</h1>
        <p class="subtitle">{escena.descripcion[:120]}{'…' if len(escena.descripcion) > 120 else ''}</p>
        <div class="tokens">
          <span class="zenith">● zenith</span> · 
          <span class="horizonte">● horizonte</span> · 
          <span class="logica">● lógica</span> · 
          <span class="anchor">● anchor</span>
        </div>
        <div class="tokens" style="margin-top: 1rem;">
          Formato: <strong>{formato.proporcion}</strong> · 
          {formato.ancho}×{formato.alto}
        </div>
        {f'<div class="tokens" style="margin-top: 1rem; opacity: 0.7;">{estilo[:200]}</div>' if estilo else ''}
      </div>
    </div>
    """
    
    html = f"""<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width={formato.ancho}, height={formato.alto}">
  <title>Style Frame - Escena {escena.numero:02d} - {formato.proporcion}</title>
  {estilo_formato}
</head>
<body>
{contenido}
</body>
</html>"""
    
    return html


def renderizar_con_hyperframes(
    html_path: str,
    salida_path: str,
    formato: Formato,
) -> dict[str, Any]:
    """Renderiza una composición HyperFrames a PNG usando el CLI.
    
    HyperFrames espera una carpeta de proyecto con index.html, no un archivo HTML directo.
    Crea una carpeta temporal con index.html y la renderiza.
    
    Args:
        html_path: Ruta al archivo HTML de composición (se ignora, se usa el contenido)
        salida_path: Ruta de salida para el PNG
        formato: Formato de salida
    
    Returns:
        Dict con ok, archivo, error si aplica
    """
    disponible, info = hyperframes_disponible()
    if not disponible:
        return {"ok": False, "error": info, "archivo": None}
    
    # Leer el HTML generado
    try:
        with open(html_path, "r", encoding="utf-8") as f:
            html_content = f.read()
    except Exception as e:
        return {"ok": False, "error": f"Error leyendo HTML: {e}", "archivo": None}
    
    # Crear carpeta de proyecto temporal con index.html
    import tempfile
    with tempfile.TemporaryDirectory(prefix="hyperframes_proj_") as proj_dir:
        index_path = os.path.join(proj_dir, "index.html")
        with open(index_path, "w", encoding="utf-8") as f:
            f.write(html_content)
        
        cmd = ["hyperframes", "render", proj_dir, "--output", salida_path]
        if "npx" in info:
            cmd = ["npx", "hyperframes", "render", proj_dir, "--output", salida_path]
        
        try:
            r = subprocess.run(cmd, capture_output=True, text=True, timeout=120)
            if r.returncode == 0 and os.path.exists(salida_path):
                return {"ok": True, "archivo": salida_path, "error": None}
            return {"ok": False, "error": r.stderr.strip() or r.stdout.strip(), "archivo": None}
        except subprocess.TimeoutExpired:
            return {"ok": False, "error": "Timeout renderizando (120s)", "archivo": None}
        except Exception as e:
            return {"ok": False, "error": str(e), "archivo": None}


def procesar_style_frames(
    storyboard_md: str,
    salida_base: str,
    plantilla_ida1201: str = "",
) -> dict[str, Any]:
    """Procesa el storyboard y genera style frames en todos los formatos.
    
    Args:
        storyboard_md: Contenido del storyboard v3 en markdown
        salida_base: Directorio base de salida
        plantilla_ida1201: Plantilla opcional de IDA1201 etapa 03
    
    Returns:
        Dict con resultados por escena y formato
    """
    disponible, info = hyperframes_disponible()
    if not disponible:
        return {
            "ok": False,
            "error": f"HyperFrames CLI no disponible: {info}",
            "escenas": [],
            "formatos": [f.proporcion for f in FORMATOS_SALIDA],
        }
    
    escenas = parsear_storyboard_v3(storyboard_md)
    if not escenas:
        return {
            "ok": False,
            "error": "No se encontraron escenas en el storyboard",
            "escenas": [],
            "formatos": [f.proporcion for f in FORMATOS_SALIDA],
        }
    
    resultados = {"ok": True, "escenas": [], "formatos": [f.proporcion for f in FORMATOS_SALIDA], "hyperframes": info}
    
    for escena in escenas:
        escena_resultado = {"numero": escena.numero, "formatos": {}}
        for formato in FORMATOS_SALIDA:
            # Crear directorio de salida
            formato_dir = os.path.join(salida_base, f"escena_{escena.numero:02d}", formato.nombre.replace(":", "x"))
            os.makedirs(formato_dir, exist_ok=True)
            
            # Generar HTML de composición
            html = generar_composicion_hyperframes(escena, formato, TOKENS_TRINITY, plantilla_ida1201)
            html_path = os.path.join(formato_dir, f"composicion_{formato.nombre.replace(':', 'x')}.html")
            with open(html_path, "w", encoding="utf-8") as f:
                f.write(html)
            
            # Renderizar a PNG
            png_path = os.path.join(formato_dir, f"styleframe_{escena.numero:02d}_{formato.nombre.replace(':', 'x')}.png")
            render_result = renderizar_con_hyperframes(html_path, png_path, formato)
            
            escena_resultado["formatos"][formato.proporcion] = {
                "html": html_path,
                "png": png_path if render_result["ok"] else None,
                "ok": render_result["ok"],
                "error": render_result.get("error"),
            }
        
        resultados["escenas"].append(escena_resultado)
    
    return resultados


def entregar_style_frames(
    resultados: dict[str, Any],
    drive_base: str,
    maggabox_base: str,
    proyecto: int = 3,
) -> dict[str, Any]:
    """Copia los PNGs a Drive («04 Style frames») y a Maggabox.
    
    Args:
        resultados: Resultado de procesar_style_frames
        drive_base: Base de Drive para el proyecto
        maggabox_base: Base de Maggabox
        proyecto: Número de proyecto
    
    Returns:
        Dict con rutas de entrega
    """
    if not resultados.get("ok"):
        return {"ok": False, "error": resultados.get("error"), "drive": None, "maggabox": None}
    
    drive_entregados = []
    maggabox_entregados = []
    
    for escena in resultados["escenas"]:
        num = escena["numero"]
        for proporcion, datos in escena["formatos"].items():
            if datos["ok"] and datos["png"] and os.path.exists(datos["png"]):
                png_src = datos["png"]
                nombre = os.path.basename(png_src)
                
                # Drive
                drive_dest = os.path.join(
                    drive_base, f"#0{proyecto}", "04 Style frames", f"escena_{num:02d}", nombre
                )
                os.makedirs(os.path.dirname(drive_dest), exist_ok=True)
                shutil.copy2(png_src, drive_dest)
                drive_entregados.append(drive_dest)
                
                # Maggabox
                mb_dest = os.path.join(
                    maggabox_base, f"#0{proyecto}", "04 Style frames", f"escena_{num:02d}", nombre
                )
                os.makedirs(os.path.dirname(mb_dest), exist_ok=True)
                shutil.copy2(png_src, mb_dest)
                maggabox_entregados.append(mb_dest)
    
    return {
        "ok": True,
        "drive": {"carpeta": f"#0{proyecto}/04 Style frames", "archivos": drive_entregados},
        "maggabox": {"carpeta": f"#0{proyecto}/04 Style frames", "archivos": maggabox_entregados},
    }


def main(argv: list[str] | None = None) -> int:
    argv = argv or sys.argv[1:]
    if not argv:
        print("Uso: style_frames.py <comando> [args...]")
        print("Comandos: check, parsear, generar, renderizar, entregar")
        return 1
    
    cmd = argv[0]
    
    if cmd == "check":
        disponible, info = hyperframes_disponible()
        print(json.dumps({"disponible": disponible, "info": info}, ensure_ascii=False))
        return 0 if disponible else 1
    
    elif cmd == "parsear":
        if len(argv) < 2:
            print("Uso: style_frames.py parsear <archivo_storyboard.md>")
            return 1
        with open(argv[1], encoding="utf-8") as f:
            md = f.read()
        escenas = parsear_storyboard_v3(md)
        print(json.dumps([asdict(e) for e in escenas], ensure_ascii=False, indent=2))
        return 0
    
    elif cmd == "generar":
        if len(argv) < 3:
            print("Uso: style_frames.py generar <storyboard.md> <salida_dir> [plantilla_ida1201.md]")
            return 1
        storyboard_path = argv[1]
        salida_dir = argv[2]
        plantilla = ""
        if len(argv) > 3:
            with open(argv[3], encoding="utf-8") as f:
                plantilla = f.read()
        
        with open(storyboard_path, encoding="utf-8") as f:
            storyboard = f.read()
        
        res = procesar_style_frames(storyboard, salida_dir, plantilla)
        print(json.dumps(res, ensure_ascii=False, indent=2))
        return 0 if res.get("ok") else 1
    
    elif cmd == "entregar":
        if len(argv) < 4:
            print("Uso: style_frames.py entregar <resultados.json> <drive_base> <maggabox_base> [proyecto]")
            return 1
        with open(argv[1], encoding="utf-8") as f:
            resultados = json.load(f)
        drive_base = argv[2]
        maggabox_base = argv[3]
        proyecto = int(argv[4]) if len(argv) > 4 else 3
        
        res = entregar_style_frames(resultados, drive_base, maggabox_base, proyecto)
        print(json.dumps(res, ensure_ascii=False, indent=2))
        return 0 if res.get("ok") else 1
    
    else:
        print(f"Comando desconocido: {cmd}")
        return 1


if __name__ == "__main__":
    raise SystemExit(main())