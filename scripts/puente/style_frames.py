#!/usr/bin/env python3
"""style_frames · Style frames de formato por escena (16:9, 9:16, 4:5) con HyperFrames.

Componen style frames desde el storyboard v3 de PAZ1201 y plantillas de IDA1201 «03»,
renderizan a PNG en tres formatos con tokens Trinity Liquid Crystal.
Si el CLI de HyperFrames no está, lo indica; no lo finge.
"""

from __future__ import annotations

import json
import os
import re
import shutil
import subprocess
import sys
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

AQUI = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(os.path.dirname(AQUI))
sys.path.insert(0, AQUI)


FORMATOS: dict[str, dict[str, int | str]] = {
    "16:9": {"width": 1920, "height": 1080, "aspect": "16:9", "nombre": "16x9"},
    "9:16": {"width": 1080, "height": 1920, "aspect": "9:16", "nombre": "9x16"},
    "4:5": {"width": 1080, "height": 1350, "aspect": "4:5", "nombre": "4x5"},
}

TOKENS_TRINITY: dict[str, str] = {
    "zenith": "#007FFF",
    "horizonte": "#10B981",
    "logica": "#FFBF00",
    "anchor": "#DC143C",
    "noche": "#0A0F1D",
    "cian": "#00F0FF",
    "esmeralda": "#10B981",
    "ambar": "#FFBF00",
    "carmesí": "#DC143C",
}


@dataclass
class StyleFrameData:
    composicion: str
    paleta: list[str]
    tipografia: str
    rotulos: str


@dataclass
class EscenaStoryboard:
    numero: int
    duracion: str
    encuadre: str
    movimiento: str
    descripcion: str
    prompt_blender: str
    style_frame: StyleFrameData | None = None

    def __getitem__(self, key: str) -> Any:
        return getattr(self, key)

    def get(self, key: str, default: Any = None) -> Any:
        return getattr(self, key, default)

    @classmethod
    def from_dict(cls, data: dict) -> "EscenaStoryboard":
        sf_data = data.get("style_frame")
        style_frame = None
        if sf_data and isinstance(sf_data, dict):
            style_frame = StyleFrameData(
                composicion=sf_data.get("composicion", ""),
                paleta=sf_data.get("paleta", []),
                tipografia=sf_data.get("tipografia", ""),
                rotulos=sf_data.get("rotulos", ""),
            )
        return cls(
            numero=data.get("numero", 0),
            duracion=data.get("duracion", ""),
            encuadre=data.get("encuadre", ""),
            movimiento=data.get("movimiento", ""),
            descripcion=data.get("descripcion", ""),
            prompt_blender=data.get("prompt_blender", ""),
            style_frame=style_frame,
        )


def hyperframes_disponible() -> bool:
    return shutil.which("hyperframes") is not None


def obtener_version_hyperframes() -> str | None:
    try:
        result = subprocess.run(
            ["hyperframes", "--version"],
            capture_output=True,
            text=True,
            timeout=10,
        )
        if result.returncode == 0:
            output = result.stdout.strip()
            if output.startswith("HyperFrames "):
                return output[len("HyperFrames "):]
            return output
    except (FileNotFoundError, subprocess.TimeoutExpired):
        pass
    return None


def parsear_storyboard_v3(markdown: str) -> list[EscenaStoryboard]:
    escenas = []
    lineas = markdown.split("\n")
    en_tabla = False
    headers = []

    for linea in lineas:
        linea_strip = linea.strip()
        if not linea_strip:
            continue

        if linea_strip.startswith("| Nº") or linea_strip.startswith("| N") or ("Nº" in linea_strip and "|" in linea_strip):
            en_tabla = True
            headers = [h.strip() for h in linea_strip.split("|")[1:-1]]
            continue

        if en_tabla and linea_strip.startswith("|---"):
            continue

        if en_tabla and linea_strip.startswith("|"):
            partes = [p.strip() for p in linea_strip.split("|")[1:-1]]
            if len(partes) >= 6:
                try:
                    num = int(partes[0])
                except ValueError:
                    continue

                style_frame = None
                if len(partes) >= 7 and partes[6]:
                    sf_text = partes[6]
                    sf_data = parsear_style_frame_texto(sf_text)
                    if sf_data:
                        style_frame = StyleFrameData(**sf_data)

                escenas.append(
                    EscenaStoryboard(
                        numero=num,
                        duracion=partes[1] if len(partes) > 1 else "",
                        encuadre=partes[2] if len(partes) > 2 else "",
                        movimiento=partes[3] if len(partes) > 3 else "",
                        descripcion=partes[4] if len(partes) > 4 else "",
                        prompt_blender=partes[5] if len(partes) > 5 else "",
                        style_frame=style_frame,
                    )
                )
        elif en_tabla and not linea_strip.startswith("|"):
            en_tabla = False

    return escenas


def parsear_style_frame_texto(texto: str) -> dict | None:
    if not texto or not texto.strip():
        return None

    resultado = {
        "composicion": "",
        "paleta": [],
        "tipografia": "",
        "rotulos": "",
    }

    campos = {
        "composicion": r"[Cc]omposici[oó]n[:\s]+([^;]+)",
        "paleta": r"[Pp]aleta[:\s]+([^;]+)",
        "tipografia": r"[Tt]ipograf[ií]a[:\s]+([^;]+)",
        "rotulos": r"[Rr][oó]tulos?[:\s]+([^;]+)",
    }

    for campo, patron in campos.items():
        match = re.search(patron, texto)
        if match:
            valor = match.group(1).strip()
            if campo == "paleta":
                tokens = [t.strip().lower() for t in valor.split(",")]
                resultado[campo] = [t for t in tokens if t in TOKENS_TRINITY or t]
            else:
                resultado[campo] = valor

    if not any(resultado.values()):
        return None

    return resultado


def _get_sf_attr(sf: StyleFrameData | dict | None, attr: str, default: Any = "") -> Any:
    if sf is None:
        return default
    if isinstance(sf, dict):
        return sf.get(attr, default)
    return getattr(sf, attr, default)


def construir_comando_hyperframes(
    escena: EscenaStoryboard,
    formato: str,
    salida_dir: str,
) -> list[str]:
    fmt = FORMATOS[formato]
    nombre_fmt = str(fmt["nombre"])
    salida_base = Path(salida_dir) / nombre_fmt / f"escena_{escena.numero:02d}"

    cmd = [
        "hyperframes",
        "render",
        "--format", formato,
        "--width", str(fmt["width"]),
        "--height", str(fmt["height"]),
        "--output", str(salida_base),
    ]

    sf = escena.style_frame
    if sf:
        composicion = _get_sf_attr(sf, "composicion")
        if composicion:
            cmd.extend(["--composition", composicion])
        paleta = _get_sf_attr(sf, "paleta", [])
        if paleta:
            colores = ",".join(TOKENS_TRINITY.get(p, p) for p in paleta if p)
            cmd.extend(["--palette", colores])
        tipografia = _get_sf_attr(sf, "tipografia")
        if tipografia:
            cmd.extend(["--font", tipografia])
        rotulos = _get_sf_attr(sf, "rotulos")
        if rotulos:
            cmd.extend(["--labels", rotulos])

    return cmd


def generar_style_frames_escena(
    escena: EscenaStoryboard,
    salida_dir: str,
) -> dict[str, Any]:
    if not escena.style_frame:
        return {"ok": False, "error": "Escena sin style frame definido", "archivos": []}

    if not hyperframes_disponible():
        return {
            "ok": False,
            "error": "HyperFrames CLI no disponible. Instalar con: npm install -g @hyperframes/cli",
            "archivos": [],
        }

    os.makedirs(salida_dir, exist_ok=True)
    archivos_generados = []

    for formato_key in FORMATOS:
        fmt = FORMATOS[formato_key]
        nombre_fmt = str(fmt["nombre"])
        fmt_dir = Path(salida_dir) / nombre_fmt
        fmt_dir.mkdir(exist_ok=True)

        cmd = construir_comando_hyperframes(escena, formato_key, salida_dir)

        try:
            result = subprocess.run(cmd, capture_output=True, text=True, timeout=120)
            if result.returncode == 0:
                png_path = fmt_dir / f"escena_{escena.numero:02d}_{nombre_fmt}.png"
                if png_path.exists():
                    archivos_generados.append(str(png_path))
        except (subprocess.TimeoutExpired, FileNotFoundError) as e:
            return {"ok": False, "error": f"Error ejecutando HyperFrames: {e}", "archivos": []}

    return {
        "ok": True,
        "archivos": archivos_generados,
        "formatos": list(FORMATOS.keys()),
    }


def preparar_entrega_mat1201b(
    proyecto: int,
    png_dir: str,
    drive_base: str,
    maggabox_base: str,
) -> dict[str, Any]:
    drive_entrega = {}
    maggabox_entrega = {}

    for formato_key, fmt in FORMATOS.items():
        nombre_fmt = str(fmt["nombre"])
        fmt_dir = Path(png_dir) / nombre_fmt
        archivos = []
        if fmt_dir.exists():
            for f in sorted(fmt_dir.glob("*.png")):
                archivos.append(f.name)

        if archivos:
            drive_entrega[formato_key] = {
                "carpeta": f"{drive_base}/#0{proyecto}/04 Style Frames/{formato_key}",
                "archivos": archivos,
            }
            maggabox_entrega[formato_key] = {
                "carpeta": f"{maggabox_base}/#0{proyecto}/04 Style Frames/{formato_key}",
                "archivos": archivos,
            }

    return {
        "drive": drive_entrega,
        "maggabox": maggabox_entrega,
    }


def main(argv: list[str] | None = None) -> int:
    argv = argv or sys.argv[1:]
    if not argv:
        print("Uso: style_frames.py <comando> [args...]")
        print("Comandos: parsear, hyperframes, version, formatos")
        return 1

    cmd = argv[0]

    if cmd == "version":
        version = obtener_version_hyperframes()
        if version:
            print(f"HyperFrames {version}")
        else:
            print("HyperFrames no instalado")
        return 0

    if cmd == "formatos":
        print(json.dumps(FORMATOS, ensure_ascii=False, indent=2))
        return 0

    if cmd == "parsear":
        if len(argv) < 2:
            print("Falta archivo markdown del storyboard")
            return 1
        with open(argv[1], encoding="utf-8") as fp:
            md = fp.read()
        escenas = parsear_storyboard_v3(md)
        print(json.dumps([e.__dict__ for e in escenas], ensure_ascii=False, indent=2))
        return 0

    if cmd == "hyperframes":
        if len(argv) < 4:
            print("Uso: style_frames.py hyperframes <escenas_json> <salida_dir> <frames_por_escena>")
            return 1
        escenas_data = json.loads(argv[1])
        escenas = [EscenaStoryboard(**e) for e in escenas_data]
        salida_dir = argv[2]
        resultados = []
        for escena in escenas:
            res = generar_style_frames_escena(escena, salida_dir)
            resultados.append(res)
        print(json.dumps(resultados, ensure_ascii=False))
        return 0

    print(f"Comando desconocido: {cmd}")
    return 1


if __name__ == "__main__":
    raise SystemExit(main())