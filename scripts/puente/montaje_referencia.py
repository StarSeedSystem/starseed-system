#!/usr/bin/env python3
"""montaje_referencia.py — crea montaje de referencia y capsulas 9:16 (TPR1201C)"""
from __future__ import annotations
import json
import os
import subprocess
import tempfile
import csv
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

def anadir_intro_si_duracion_gte_60(intro_path: str, main_path: str, salida: str, duracion_min: int = 60) -> dict:
    with tempfile.NamedTemporaryFile(mode='w', suffix='.txt', delete=False) as f:
        f.write(f"file '{intro_path}'\nfile '{main_path}'\n")
        lista_temp = f.name
    try:
        cmd = ["ffmpeg", "-y", "-f", "concat", "-safe", "0", "-i", lista_temp,
               "-c:v", "libx264", "-pix_fmt", "yuv420p", "-t", str(duracion_min + 100), salida]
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
    if len(sys.argv) < 4:
        print("Uso: montaje_referencia.py <guion.json> <salida_dir> <intro_canonica.mp4>")
        sys.exit(1)
    guion_path, salida_dir, intro_path = sys.argv[1], sys.argv[2], sys.argv[3]
    with open(guion_path, encoding="utf-8") as f:
        datos_guion = json.load(f)
    tiempos = datos_guion.get("tiempos", [])
    guion = [Tiempo(**t) for t in tiempos]
    bloques = crear_bloques_de_montaje(guion)
    material_dir = os.path.join(salida_dir, "material")
    os.makedirs(material_dir, exist_ok=True)
    capsulas_salida = os.path.join(material_dir, "capsulas")
    os.makedirs(capsulas_salida, exist_ok=True)
    guion_txt = os.path.join(material_dir, "guion.txt")
    animaticas_lista = []
    animaticas_dir = os.path.join(salida_dir, "animaticas")
    if os.path.isdir(animaticas_dir):
        for f in sorted(os.listdir(animaticas_dir)):
            if f.endswith(".mp4"):
                animaticas_lista.append(f"file '{os.path.join(animaticas_dir, f)}'")
    with open(guion_txt, "w", encoding="utf-8") as f:
        f.write("\n".join(animaticas_lista))
    resultados = {}
    for i, bloque in enumerate(bloques):
        nombre = bloque.nombre
        ruta_salida = os.path.join(material_dir, f"{nombre}.mp4")
        dur_target = bloque.duracion_s
        cmd = ["ffmpeg", "-y", "-f", "concat", "-safe", "0", "-i", guion_txt,
               "-t", str(dur_target), "-c:v", "libx264", "-pix_fmt", "yuv420p", ruta_salida]
        r = subprocess.run(cmd, capture_output=True, text=True, timeout=600)
        if r.returncode == 0:
            resultados[nombre] = {"ruta": ruta_salida, "duracion": dur_target}
            if bloque.tiene_intro and dur_target >= 60 and os.path.exists(intro_path):
                intro_salida = os.path.join(material_dir, f"{nombre}_con_intro.mp4")
                with tempfile.NamedTemporaryFile(mode='w', suffix='.txt', delete=False, encoding='utf-8') as tmp:
                    tmp.write(f"file '{intro_path}'\nfile '{ruta_salida}'\n")
                r2 = subprocess.run(["ffmpeg", "-y", "-f", "concat", "-safe", "0", "-i", tmp.name,
                                     "-c:v", "libx264", "-pix_fmt", "yuv420p", intro_salida],
                                    capture_output=True, text=True, timeout=120)
                if r2.returncode == 0:
                    resultados[nombre]["ruta_con_intro"] = intro_salida
                os.unlink(tmp.name)
    if resultados.get("pelicula_completa"):
        ruta_principal = resultados["pelicula_completa"].get("ruta")
        if ruta_principal and os.path.exists(ruta_principal):
            duraciones_capsulas = [b.duracion_s for b in bloques if "capsula" in b.nombre]
            if duraciones_capsulas:
                crear_capsulas_9x16(ruta_principal, duraciones_capsulas, capsulas_salida)
    cap_lista = []
    if os.path.isdir(capsulas_salida):
        for i in range(1, 4):
            c = os.path.join(capsulas_salida, f"capsula_{i}.mp4")
            if os.path.exists(c):
                cap_lista.append(c)
    resumen = {
        "bloques": [{"nombre": b.nombre, "duracion_s": b.duracion_s, "formatos": b.formatos, "tiene_intro": b.tiene_intro} for b in bloques],
        "total_bloques": len(bloques),
        "notas": "Intro canonica 'Genesis del simbolo' se antepone a capsulas de >= 60s",
        "resultados": resultados,
        "capsulas": cap_lista
    }
    print(json.dumps(resumen, indent=2, ensure_ascii=False))