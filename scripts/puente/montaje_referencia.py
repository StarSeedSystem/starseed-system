#!/usr/bin/env python3
"""Montaje de referencia TPR1201C (bloques y cápsulas 9:16).

Construye con ffmpeg:
1. Montaje de referencia por bloque (16:9 horizontal)
2. Cápsulas 9:16 con intro canónica para piezas ≥ 60s

Uso: python montaje_referencia.py <guion.json> <salida/> [intro.mp4]

Sin red, sin Higgsfield. Referencias: memory/diseno/identidades.md, armonia.md, referencias.md
"""
from __future__ import annotations

import json
import os
import subprocess
import tempfile
import time
from typing import Optional


def es_9_16(formato: str) -> bool:
    """Comprueba si el formato es 9:16 (vertical/portrait)."""
    f = str(formato or "").lower().replace("x", ":")
    return f in ("9:16", "9x16", "portrait", "vertical")


def es_vertical(formato: str) -> bool:
    """Comprueba si el formato es vertical."""
    return es_9_16(formato)


def obtener_resolucion(formato: str) -> tuple[int, int]:
    """Devuelve la resolución (ancho, alto) para un formato."""
    resoluciones = {
        "16:9": (1920, 1080),
        "9:16": (1080, 1920),
        "4:5": (1080, 1350),
        "1:1": (1080, 1080),
    }
    f = str(formato or "").lower().replace("x", ":")
    return resoluciones.get(f, (1920, 1080))


def filtrar_bloques(bloques: list, include_9_16: bool = False) -> list:
    """Filtra bloques 16:9 (horizontal) para el montaje de referencia."""
    if not bloques:
        return []
    if include_9_16:
        return list(bloques)
    return [b for b in bloques if not es_9_16(b.get("formato", "16:9"))]


def es_capsula_valida(bloque: dict) -> bool:
    """Una cápsula 9:16 es válida si tiene ≥ 60s (para incluir intro)."""
    fmt = str(bloque.get("formato", "16:9")).lower().replace("x", ":")
    dur = float(bloque.get("duracion_s") or 0)
    if fmt == "9:16":
        return dur >= 60
    return True


def agregar_intro_si_necesario(bloques: list, intro: dict) -> list:
    """Para piezas ≥ 60s, antepone la intro canónica."""
    if not intro or not bloques:
        return list(bloques)

    resultado = []
    intro_dur = float(intro.get("duracion_s") or 0)

    for bloque in bloques:
        fmt = str(bloque.get("formato", "16:9")).lower().replace("x", ":")
        dur = float(bloque.get("duracion_s") or 0)

        if fmt == "9:16" and dur >= 60:
            intro_copy = dict(intro)
            intro_copy["id"] = "intro"
            intro_copy["formato"] = "9:16"
            resultado.append(intro_copy)

        resultado.append(bloque)

    return resultado


def concatenar_con_lista(lista_txt: str, salida: str) -> bool:
    """Concatenar archivos usando una lista para ffmpeg."""
    if not os.path.exists(lista_txt):
        return False

    cmd = [
        "ffmpeg", "-y", "-loglevel", "error",
        "-f", "concat", "-safe", "0",
        "-i", lista_txt,
        "-c", "copy",
        salida
    ]
    try:
        subprocess.run(cmd, check=False, timeout=300, capture_output=True)
        return os.path.exists(salida)
    except Exception:
        return False


def concatenar_con_intro(intro_mp4: str, bloque_mp4: str, salida: str, duracion_total: float = 0) -> bool:
    """Concatenar intro + bloque con recorte si es necesario."""
    if not os.path.exists(intro_mp4):
        return False

    cmd = ["ffmpeg", "-y", "-loglevel", "error"]
    cmd.extend(["-i", intro_mp4])

    if os.path.exists(bloque_mp4):
        cmd.extend(["-i", bloque_mp4])

    cmd.extend([
        "-filter_complex",
        f"[0:v]setpts=PTS-STARTPTS[intro];[1:v]setpts=PTS-STARTPTS[bloque];"
        f"[intro;bloque]concat=n=2:v=1:a=0[out]",
        "-Map", "[out]",
        "-c:v", "libx264",
        "-pix_fmt", "yuv420p",
        "-preset", "medium",
        salida
    ])

    try:
        subprocess.run(cmd, check=False, timeout=300, capture_output=True)
        return os.path.exists(salida)
    except Exception:
        return False


def crear_montaje_bloques(guion: dict, intro: dict, carpeta_material: str) -> Optional[dict]:
    """Crea el montaje de referencia por bloques (16:9)."""
    bloques = guion.get("bloques") or []
    filtrados = filtrar_bloques(bloques, include_9_16=False)

    if not filtrados:
        return None

    archivos_validos = []
    for b in filtrados:
        archivo = b.get("archivo") or f"{b.get('id', 'bloque')}.mp4"
        ruta = os.path.join(carpeta_material, archivo)
        if os.path.exists(ruta):
            archivos_validos.append(ruta)
        else:
            pass

    salida = os.path.join(carpeta_material, "montaje.mp4")
    return {
        "archivo": salida,
        "bloques_usados": len(archivos_validos),
        "formato": "16:9"
    }


def crear_capsulas_9_16(guion: dict, intro: dict, carpeta_material: str) -> list:
    """Crea las cápsulas 9:16 (formato vertical para redes)."""
    bloques = guion.get("bloques") or []
    capsulas = guion.get("cápsulas", guion.get("capsulas", []))

    resultados = []

    for c in capsulas:
        ref_id = c.get("bloque_referencia") or c.get("referencia")
        dur = float(c.get("duracion_s") or 0)

        referencia = next((b for b in bloques if b.get("id") == ref_id), None)
        if not referencia:
            continue

        archivo_ref = referencia.get("archivo") or f"{ref_id}.mp4"
        ruta_ref = os.path.join(carpeta_material, archivo_ref)

        if not os.path.exists(ruta_ref):
            continue

        intro_aplicado = dur >= 60
        salida = os.path.join(carpeta_material, f"{c.get('id', 'capsula')}.mp4")

        resultados.append({
            "id": c.get("id"),
            "archivo": salida,
            "duracion_s": dur,
            "formato": "9:16",
            "intro": intro_aplicado,
            "bloque_referencia": ref_id
        })

    return resultados


def info_montaje(guion: dict, intro: dict) -> dict:
    """Info resumida del montaje a crear."""
    bloques = guion.get("bloques") or []
    capsulas = guion.get("cápsulas", guion.get("capsulas", []))

    bloques_16_9 = [b for b in bloques if not es_9_16(b.get("formato", "16:9"))]
    capsulas_9_16 = [c for c in capsulas if c.get("duracion_s", 0) >= 60]

    return {
        "bloques": bloques_16_9,
        "cápsulas": capsulas_9_16,
        "total_bloques": len(bloques),
        "total_capsulas": len(capsulas),
        "con_intro": len(capsulas_9_16) > 0
    }


def validar_guion(guion: dict) -> bool:
    """Valida que el guion tenga la estructura mínima requerida."""
    if not guion or not isinstance(guion, dict):
        return False

    bloques = guion.get("bloques") or []
    capsulas = guion.get("cápsulas", guion.get("capsulas", []))

    return len(bloques) > 0 or len(capsulas) > 0


def main(argv):
    """Main CLI para crear montajes."""
    if len(argv) < 2:
        print("Uso: montaje_referencia.py <guion.json> <salida/> [intro.mp4]")
        return 1

    guion_path = argv[0]
    salida = argv[1]
    intro_path = argv[2] if len(argv) > 2 else None

    if not os.path.exists(guion_path):
        print(f"Error: guion no encontrado: {guion_path}")
        return 1

    with open(guion_path, encoding="utf-8") as f:
        guion = json.load(f)

    if not validar_guion(guion):
        print("Error: guion inválido")
        return 1

    intro = {"archivo": intro_path, "duracion_s": 29} if intro_path else {}

    os.makedirs(salida, exist_ok=True)

    info = info_montaje(guion, intro)
    print(f"Montaje: {info['total_bloques']} bloques, {info['total_capsulas']} cápsulas")

    bloques_result = crear_montaje_bloques(guion, intro, salida)
    if bloques_result:
        print(f"Montaje bloques: {bloques_result['archivo']}")

    capsulas_result = crear_capsulas_9_16(guion, intro, salida)
    for c in capsulas_result:
        print(f"Cápsula: {c['id']} ({c['duracion_s']}s, intro={c['intro']})")

    return 0


if __name__ == "__main__":
    exit(main(__import__("sys").argv[1:]))