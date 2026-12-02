#!/usr/bin/env python3
"""montaje_referencia.py — crea montaje de referencia y capsulas 9:16 (TPR1201C)"""
from __future__ import annotations
import json
import os
import subprocess
import tempfile
from dataclasses import dataclass
from typing import Sequence

@dataclass
class Tiempo:
    segundo: float
    imagen: str
    texto: str

@dataclass
class BloqueMontaje:
    nombre: str
    duracion_s: int
    formatos: list
    tiene_intro: bool = False

def crear_bloques_de_montaje(guion: Sequence, duracion_target: int = 60) -> list[BloqueMontaje]:
    bloques: list[BloqueMontaje] = []
    total_s = sum(t.segundo for t in guion)
    pelicula_duracion = min(duracion_target, int(total_s))
    bloques.append(BloqueMontaje(nombre="pelicula_completa", duracion_s=pelicula_duracion,
        formatos=["16:9"], tiene_intro=pelicula_duracion >= 60))
    for i, d in enumerate([52, 48, 35]):
        bloques.append(BloqueMontaje(nombre=f"capsula_{i + 1}", duracion_s=d,
            formatos=["9:16"], tiene_intro=d >= 60))
    return bloques

def fusionar_con_ffmpeg(carpeta_salida: str, lista_archivos: str, extension: str, duracion_max: int) -> dict:
    salida = os.path.join(carpeta_salida, f"montaje.{extension}")
    cmd = ["ffmpeg", "-y", "-f", "concat", "-safe", "0", "-i", lista_archivos,
           "-c:v", "libx264", "-pix_fmt", "yuv420p", "-t", str(duracion_max), salida]
    result = subprocess.run(cmd, capture_output=True, text=True, timeout=120)
    return {"exitos": 1 if result.returncode == 0 else 0,
            "ruta": salida if result.returncode == 0 else None,
            "error": result.stderr if result.returncode != 0 else None}

def anadir_intro_si_duracion_gte_60(intro_path: str, main_path: str, salida: str, duracion_min: int) -> dict:
    with tempfile.NamedTemporaryFile(mode='w', suffix='.txt', delete=False) as f:
        f.write(f"file '{intro_path}'\nfile '{main_path}'\n")
        lista_temp = f.name
    try:
        cmd = ["ffmpeg", "-y", "-f", "concat", "-safe", "0", "-i", lista_temp, "-c", "copy", salida]
        result = subprocess.run(cmd, capture_output=True, text=True, timeout=120)
    finally:
        os.unlink(lista_temp)
    return {"exitos": 1 if result.returncode == 0 else 0,
            "ruta": salida if result.returncode == 0 else None}

def crear_capsulas_9x16(ruta_principal: str, duraciones: list, salida_dir: str) -> list:
    salidas = []
    os.makedirs(salida_dir, exist_ok=True)
    for i, d in enumerate(duraciones):
        salida = os.path.join(salida_dir, f"capsula_{i + 1}.mp4")
        cmd = ["ffmpeg", "-y", "-i", ruta_principal, "-t", str(d),
               "-c:v", "libx264", "-pix_fmt", "yuv420p", salida]
        subprocess.run(cmd, capture_output=True, timeout=120)
        if os.path.exists(salida): salidas.append(salida)
    return salidas

if __name__ == "__main__":
    import sys
    if len(sys.argv) < 2:
        print("Uso: montaje_referencia.py <guion.json> [salida_dir]")
        exit(1)
    guion_path, salida_dir = sys.argv[1], sys.argv[2] if len(sys.argv) > 2 else "material"
    with open(guion_path, encoding="utf-8") as f:
        guion = [Tiempo(**t) for t in json.load(f).get("tiempos", [])]
    bloques = crear_bloques_de_montaje(guion)
    material_dir = os.path.join(salida_dir, "material")
    os.makedirs(material_dir, exist_ok=True)
    resumen = {"bloques": [{"nombre": b.nombre, "duracion_s": b.duracion_s, "formatos": b.formatos, "tiene_intro": b.tiene_intro} for b in bloques],
               "total_bloques": len(bloques), "notas": "Intro canonica 'Genesis del simbolo' se antepone a capsulas de >= 60s"}
    print(json.dumps(resumen, indent=2, ensure_ascii=False))