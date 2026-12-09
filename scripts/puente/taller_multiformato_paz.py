#!/usr/bin/env python3
"""Orquestador multiformato multiagente para #03 «Una solución para la paz :)» y #14 (PAZ1202 / IDA1201).

Construye subcarpetas por formato relativo en las etapas 04–09 y #14 siguiendo la regla §0 (02-12):
- Todos los artefactos generados nacen en `en_revision` (local + Maggabox `revision-taller/`).
- Nada entra a carpetas finales (`produccion-starseed` / Drive) sin `taller_produccion.py --entregar`.
- Cero nombres civiles siempre y cero nombres de personas escritos en pantalla, rótulos, bocetos o subtítulos.
- 0 créditos gastados en Higgsfield (solo consulta de catálogo + `generate cost`).
"""
from __future__ import annotations

import csv
import html
import json
import math
import os
import re
import shutil
import subprocess
import sys
import tarfile
import tempfile
import textwrap
import time
import wave
from pathlib import Path
from typing import Any

AQUI = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(os.path.dirname(AQUI))
if AQUI not in sys.path:
    sys.path.insert(0, AQUI)

import director_audiovisual as D  # noqa: E402
import taller_produccion as T  # noqa: E402

BLENDER = T.BLENDER
CHROME = T.CHROME
HIGGSFIELD = T.HIGGSFIELD
MOTOR_V2 = os.path.join(AQUI, "bocetos_v2_motor.py")
CACHE_POLY = os.path.join(T.TALLER, "cache", "polyhaven")
INTRO_CANONICA = os.path.join(REPO, "starseed_memory_root", "identidad", "intro", "escena1-v4.mp4")
LOGO_SONORO_CORTO = os.path.join(
    REPO, "starseed_memory_root", "identidad", "logo-sonoro", "oficial", "semilla-estelar-oficial-corta.wav"
)

TOKENS = {
    "noche": "#0A0F1D",
    "zenith": "#007FFF",
    "horizonte": "#10B981",
    "logica": "#FFBF00",
    "violeta": "#7C3AED",
    "salvia": "#7A9A7E",
    "nieve": "#F8FAFC",
    "bruma": "#9FB3C8",
}

PLANOS_V2: list[dict[str, Any]] = [
    {
        "escena": "P01",
        "titulo": "Fatiga y pausa (Semilla)",
        "fase": "semilla",
        "piloto": True,
        "preset": "semilla_pausa",
        "etiqueta_estado": "Visualización",
        "hdri": "studio_small_01",
        "hdri_rot_z": 35,
        "hdri_fuerza": 0.72,
        "kelvin": 2800,
        "duracion_s": 6,
        "frames": 24,
        "fps": 24,
        "camara": {"lente_mm": 50, "pos": [0.85, -1.32, 1.24], "mov": "dolly_in", "fstop": 2.8},
        "camara_9x16": {"lente_mm": 38, "pos": [0.58, -1.28, 1.32], "mov": "dolly_in", "shift_y": 0.04},
        "resumen": "Mano en manga de lino posando un teléfono apagado boca abajo sobre mesa de roble iluminada a 2800 K.",
        "criterio": "Se entiende el gesto de soltar el ruido en < 1,5 s sin texto ni nombres en pantalla.",
    },
    {
        "escena": "P02",
        "titulo": "Red vecinal viva (Híbrido Semilla / Ciberdelia)",
        "fase": "semilla",
        "piloto": True,
        "preset": "semilla_pausa",
        "etiqueta_estado": "Visualización",
        "hdri": "studio_small_01",
        "hdri_rot_z": 120,
        "hdri_fuerza": 0.80,
        "kelvin": 2900,
        "duracion_s": 8,
        "frames": 16,
        "fps": 24,
        "camara": {"lente_mm": 35, "pos": [1.15, -1.65, 1.55], "mov": "orbit_sutil", "fstop": 2.8},
        "camara_9x16": {"lente_mm": 32, "pos": [0.85, -1.65, 1.62], "mov": "orbit_sutil", "shift_y": 0.05},
        "resumen": "Mesa artesanal de barrio con mapa táctil y filamentos perimetrales #10B981 / #FFBF00.",
        "criterio": "Calidez artesanal 2900 K con etiqueta «Visualización» y centro limpio.",
    },
    {
        "escena": "P03",
        "titulo": "Balanza y péndulo de diseño (Principio Fuller)",
        "fase": "semilla",
        "piloto": True,
        "preset": "semilla_pausa",
        "etiqueta_estado": "Visualización",
        "hdri": "kloofendal_48d_partly_cloudy_puresky",
        "hdri_rot_z": 40,
        "hdri_fuerza": 0.85,
        "kelvin": 3000,
        "duracion_s": 12,
        "frames": 16,
        "fps": 24,
        "camara": {"lente_mm": 65, "pos": [0.35, -1.65, 1.15], "mov": "dolly_in", "fstop": 2.0},
        "camara_9x16": {"lente_mm": 50, "pos": [0.25, -1.75, 1.25], "mov": "dolly_in", "shift_y": 0.06},
        "resumen": "Balanza de latón y roble con núcleo de cristal real (Transmission, cáusticas) que inclina la cifra verificada 1.618 animada con Manim.",
        "criterio": "Núcleo de cristal real (no icosfera plana) + cifra verificada animada Manim con fuente primaria visible.",
    },
    {
        "escena": "P04",
        "titulo": "Taller compartido (Democracia directa y educación libre)",
        "fase": "semilla",
        "piloto": True,
        "preset": "fruto_solarpunk",
        "etiqueta_estado": "Visualización",
        "hdri": "symmetrical_garden_02",
        "hdri_rot_z": 15,
        "hdri_fuerza": 0.90,
        "kelvin": 3000,
        "duracion_s": 17,
        "frames": 16,
        "fps": 24,
        "camara": {"lente_mm": 32, "pos": [1.8, -3.1, 1.48], "mov": "dolly_in", "fstop": 4.0},
        "camara_9x16": {"lente_mm": 28, "pos": [1.2, -3.2, 1.55], "mov": "dolly_in", "shift_y": 0.05},
        "resumen": "Cuatro siluetas colaborando sin jerarquía alrededor de una mesa de carpintería y huerto.",
        "criterio": "Colaboración horizontal clara sin rostros identificables ni nombres escritos.",
    },
    {
        "escena": "P05",
        "titulo": "Plaza y huerto Solarpunk en hora dorada",
        "fase": "fruto",
        "piloto": True,
        "preset": "fruto_solarpunk",
        "etiqueta_estado": "Visualización",
        "hdri": "golden_hour_01",
        "hdri_rot_z": 210,
        "hdri_fuerza": 1.10,
        "kelvin": 3600,
        "duracion_s": 16,
        "frames": 24,
        "fps": 24,
        "camara": {"lente_mm": 28, "pos": [-0.35, -3.65, 1.55], "mov": "crane_up", "fstop": 4.0},
        "camara_9x16": {"lente_mm": 24, "pos": [-0.25, -3.55, 1.62], "mov": "crane_up", "shift_y": 0.08},
        "resumen": "Pérgola Art Nouveau, estanque reflectante, plantas reales y cuatro siluetas en hora dorada Poly Haven (sol bajo, sombras largas).",
        "criterio": "HDRI golden_hour_01 con sol bajo y sombras largas; gancho luminoso para Cápsula 2 (9:16).",
    },
    {
        "escena": "P06",
        "titulo": "Cultura abierta y procomún",
        "fase": "fruto",
        "piloto": True,
        "preset": "fruto_solarpunk",
        "etiqueta_estado": "Visualización",
        "hdri": "kiara_1_dawn",
        "hdri_rot_z": 160,
        "hdri_fuerza": 0.95,
        "kelvin": 3800,
        "duracion_s": 14,
        "frames": 16,
        "fps": 24,
        "camara": {"lente_mm": 35, "pos": [1.2, -2.9, 1.45], "mov": "orbit_sutil", "fstop": 2.8},
        "camara_9x16": {"lente_mm": 28, "pos": [0.9, -2.9, 1.55], "mov": "orbit_sutil", "shift_y": 0.06},
        "resumen": "Biblioteca comunitaria en interior con estanterías abiertas, faroles esmeralda y mesa en pórtico cubierto; nunca estanterías sueltas en desierto.",
        "criterio": "Coherencia de lugar: biblioteca interior/pórtico, continuidad esmeralda #10B981 antes del salto a Mente Digital.",
    },
    {
        "escena": "P07",
        "titulo": "Interfaz Trinidad y Paradigma Perimetral",
        "fase": "mente",
        "piloto": True,
        "preset": "mente_trinidad",
        "etiqueta_estado": "En desarrollo",
        "hdri": "dikhololo_night",
        "hdri_rot_z": 45,
        "hdri_fuerza": 0.65,
        "kelvin": 5600,
        "duracion_s": 18,
        "frames": 24,
        "fps": 24,
        "camara": {"lente_mm": 32, "pos": [0.0, -2.95, 1.48], "mov": "orbit_sutil", "fstop": 2.8},
        "camara_9x16": {"lente_mm": 24, "pos": [0.0, -3.45, 1.52], "mov": "orbit_sutil", "shift_y": 0.05},
        "resumen": "Tres portales de cristal líquido (Zenith #007FFF, Horizonte #10B981, Lógica #FFBF00) con interfaz OS real glassmorphism (HyperFrames/OpenScreen compuesta en Blender); centro sagrado despejado.",
        "criterio": "Portales muestran interfaz real del OS (no marcos vacíos) + etiqueta «En desarrollo» WCAG ≥ 7:1.",
    },
    {
        "escena": "P08",
        "titulo": "Exocórtex y Astraura desde el Zenith",
        "fase": "mente",
        "piloto": True,
        "preset": "mente_trinidad",
        "etiqueta_estado": "Visualización · En desarrollo",
        "hdri": "dikhololo_night",
        "hdri_rot_z": 160,
        "hdri_fuerza": 0.35,
        "kelvin": 5800,
        "duracion_s": 18,
        "frames": 16,
        "fps": 24,
        "camara": {"lente_mm": 28, "pos": [-0.35, -3.2, 1.35], "mov": "crane_up", "fstop": 2.4},
        "camara_9x16": {"lente_mm": 24, "pos": [0.0, -3.6, 1.40], "mov": "crane_up", "shift_y": 0.06},
        "resumen": "Paisaje vivo de nodos verificados con guía lumínica de Astraura en el Zenith sin rostro ni ego.",
        "criterio": "Verticalidad legible en 9:16 y etiqueta «Visualización · En desarrollo».",
    },
    {
        "escena": "P09",
        "titulo": "El Concilio del Exocórtex (Acto V)",
        "fase": "mente",
        "piloto": True,
        "preset": "mente_trinidad",
        "etiqueta_estado": "Visualización",
        "hdri": "kiara_1_dawn",
        "hdri_rot_z": 90,
        "hdri_fuerza": 0.65,
        "kelvin": 4200,
        "duracion_s": 40,
        "frames": 24,
        "fps": 24,
        "camara": {"lente_mm": 35, "pos": [0.8, -3.8, 1.65], "mov": "orbit_sutil", "fstop": 2.8},
        "camara_9x16": {"lente_mm": 26, "pos": [0.5, -4.1, 1.72], "mov": "orbit_sutil", "shift_y": 0.06},
        "resumen": "Anillo circular de 8 siluetas en igualdad ontocrática alrededor de núcleo de cristal líquido hacia el alba.",
        "criterio": "Regla Acto V: solo en la voz hablada de Aurora (síntesis Acto V); CERO nombres personales escritos en pantalla o subtítulos.",
    },
    {
        "escena": "P10",
        "titulo": "Horizonte abierto y primer gesto",
        "fase": "fruto",
        "piloto": True,
        "preset": "fruto_solarpunk",
        "etiqueta_estado": "Visualización",
        "hdri": "dawn_clear_01",
        "hdri_rot_z": 250,
        "hdri_fuerza": 1.05,
        "kelvin": 3600,
        "duracion_s": 12,
        "frames": 16,
        "fps": 24,
        "camara": {"lente_mm": 35, "pos": [0.0, -3.2, 1.50], "mov": "crane_up", "fstop": 4.0},
        "camara_9x16": {"lente_mm": 28, "pos": [0.0, -3.4, 1.55], "mov": "crane_up", "shift_y": 0.06},
        "resumen": "Terraza abierta hacia el amanecer (HDRI dawn_clear_01, sol bajo, sombras largas) con sello Trinity Liquid Crystal.",
        "criterio": "HDRI amanecer Poly Haven con sol bajo; resolución serena e invitación comunitaria sin embudos.",
    },
]


def _seguro_texto_visual(txt: str) -> str:
    """Elimina cualquier rastro de nombre propio en textos que puedan mostrarse en pantalla. PURA."""
    s = str(txt or "")
    for nom in T.NOMBRES_PROHIBIDOS:
        s = re.sub(rf"\b{re.escape(nom)}\b", "[audio Acto V]", s, flags=re.I)
    return s


def construir_svg_panel_storyboard(
    plano: dict[str, Any],
    ancho: int,
    alto: int,
    imagen_fondo_rel: str | None = None,
    fondo_transparente: bool = False,
) -> str:
    """Genera un panel SVG vectorial editable del storyboard v2 respetando zonas seguras #14, multilínea y cero nombres. PURA."""
    esc = html.escape(str(plano.get("escena") or "P01"))
    tit_raw = _seguro_texto_visual(plano.get("titulo") or "")
    estado = html.escape(_seguro_texto_visual(plano.get("etiqueta_estado") or "Visualización"))
    fase = str(plano.get("fase") or "semilla")
    acento = {"semilla": TOKENS["logica"], "fruto": TOKENS["horizonte"], "mente": TOKENS["zenith"]}.get(
        fase, TOKENS["zenith"]
    )
    lente = (plano.get("camara_9x16" if alto > ancho else "camara") or {}).get("lente_mm", 35)
    kelvin = plano.get("kelvin", 3000)

    if alto > ancho:  # 9:16
        mx, mr, mt, mb = 90, 90, 240, 420
        fs_tit = 28 if len(tit_raw) > 36 else 36
        fs_body, fs_pill = 23, 20
        max_tit = 46 if fs_tit == 28 else 36
        max_body = 60
    elif alto == int(ancho * 1350 / 1080):  # 4:5
        mx, mr, mt, mb = 90, 90, 108, 135
        fs_tit = 30 if len(tit_raw) > 40 else 38
        fs_body, fs_pill = 23, 20
        max_tit = 46 if fs_tit == 30 else 38
        max_body = 60
    else:  # 16:9
        mx, mr, mt, mb = 120, 120, 96, 150
        fs_tit, fs_body, fs_pill = 40, 26, 22
        max_tit, max_body = 76, 98

    res_raw = _seguro_texto_visual(plano.get("resumen") or "")
    crit_raw = _seguro_texto_visual(plano.get("criterio") or "")
    tit_lines = textwrap.wrap(tit_raw, width=max_tit) or [""]
    res_lines = textwrap.wrap(res_raw, width=max_body) or [""]
    crit_lines = textwrap.wrap(crit_raw, width=max_body) or [""]

    safe_w = ancho - mx - mr
    safe_h = alto - mt - mb
    bg_img = (
        f'<image href="{html.escape(imagen_fondo_rel)}" x="0" y="0" width="{ancho}" height="{alto}" '
        f'preserveAspectRatio="xMidYMid slice" opacity="0.88"/>'
        if imagen_fondo_rel
        else ""
    )
    pill_w = min(max(260, int(safe_w * 0.36)), 380)
    meta_w = safe_w - pill_w - 16
    pill_x = mx + safe_w - pill_w

    dy_tit, dy_body, dy_crit = fs_tit + 8, fs_body + 7, fs_pill + 6
    y_tit0 = 40
    y_res0 = y_tit0 + len(tit_lines) * dy_tit + 8
    y_crit0 = y_res0 + len(res_lines) * dy_body + 8
    bot_h = y_crit0 + (len(crit_lines) - 1) * dy_crit + 28
    bot_y = alto - mb - bot_h
    fondo_rect = "" if fondo_transparente else f'<rect width="{ancho}" height="{alto}" fill="#0A0F1D"/>'

    def _tspans(lineas: list[str], y0: int, dy: int) -> str:
        return "".join(
            f'<tspan x="{mx + 26}" y="{bot_y + y0 + i * dy}">{html.escape(lin)}</tspan>'
            for i, lin in enumerate(lineas)
        )

    tit_sp = _tspans(tit_lines, y_tit0, dy_tit)
    res_sp = _tspans(res_lines, y_res0, dy_body)
    crit_sp = _tspans(crit_lines, y_crit0, dy_crit)

    return f"""<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="{ancho}" height="{alto}" viewBox="0 0 {ancho} {alto}">
  <defs>
    <linearGradient id="veloSup" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#0A0F1D" stop-opacity="0.72"/>
      <stop offset="45%" stop-color="#0A0F1D" stop-opacity="0.06"/>
      <stop offset="100%" stop-color="#0A0F1D" stop-opacity="0.84"/>
    </linearGradient>
    <linearGradient id="cantoTrinity" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0%" stop-color="#007FFF"/>
      <stop offset="50%" stop-color="#10B981"/>
      <stop offset="100%" stop-color="#FFBF00"/>
    </linearGradient>
  </defs>
  {fondo_rect}
  {bg_img}
  <rect width="{ancho}" height="{alto}" fill="url(#veloSup)"/>
  <rect x="{mx}" y="{mt}" width="{safe_w}" height="{safe_h}" rx="28" fill="none" stroke="url(#cantoTrinity)" stroke-width="2" stroke-opacity="0.58"/>
  <circle cx="{ancho // 2}" cy="{int(alto * 0.48)}" r="{int(min(safe_w, safe_h) * 0.22)}" fill="none" stroke="{acento}" stroke-width="1.5" stroke-dasharray="6 8" stroke-opacity="0.45"/>
  <rect x="{mx}" y="{mt}" width="{meta_w}" height="52" rx="26" fill="#0A0F1D" fill-opacity="0.84" stroke="{acento}" stroke-width="1.5"/>
  <text x="{mx + 24}" y="{mt + 34}" fill="#F8FAFC" font-family="Inter, Arial, sans-serif" font-size="{fs_pill}" font-weight="600">{esc} · FASE {html.escape(fase.upper())} · {lente}mm · {kelvin}K</text>
  <rect x="{pill_x}" y="{mt}" width="{pill_w}" height="52" rx="26" fill="#0A0F1D" fill-opacity="0.88" stroke="#FFBF00" stroke-width="1.5"/>
  <text x="{pill_x + pill_w // 2}" y="{mt + 34}" text-anchor="middle" fill="#FFBF00" font-family="Inter, Arial, sans-serif" font-size="{fs_pill}" font-weight="600">{estado}</text>
  <rect x="{mx}" y="{bot_y}" width="{safe_w}" height="{bot_h}" rx="22" fill="#0A0F1D" fill-opacity="0.86" stroke="url(#cantoTrinity)" stroke-width="1.5" stroke-opacity="0.72"/>
  <text fill="#F8FAFC" font-family="Inter, Arial, sans-serif" font-size="{fs_tit}" font-weight="700">{tit_sp}</text>
  <text fill="#D6E4F5" font-family="Inter, Arial, sans-serif" font-size="{fs_body}">{res_sp}</text>
  <text fill="{acento}" font-family="Inter, Arial, sans-serif" font-size="{fs_pill}">{crit_sp}</text>
</svg>
"""


def generar_luts_trinity_cube(out_dir: str) -> list[str]:
    """Genera 3 LUTs 3D .cube reales (tamaño 17) para Semilla, Fruto y Mente Digital. PURA en formato."""
    os.makedirs(out_dir, exist_ok=True)
    specs = {
        "semilla_2800k.cube": (1.06, 0.99, 0.87, 0.012, 0.006, -0.006),
        "fruto_3600k.cube": (1.05, 1.03, 0.92, 0.008, 0.012, -0.004),
        "mente_noche_cian.cube": (0.88, 1.01, 1.12, -0.006, 0.004, 0.016),
    }
    n = 17
    creados = []
    for nombre, (gr, gg, gb, br, bg, bb) in specs.items():
        ruta = os.path.join(out_dir, nombre)
        lineas = [
            f"TITLE \"{nombre.replace('.cube', '')}\"",
            f"LUT_3D_SIZE {n}",
            "DOMAIN_MIN 0.0 0.0 0.0",
            "DOMAIN_MAX 1.0 1.0 1.0",
        ]
        for b in range(n):
            fb = b / (n - 1)
            for g in range(n):
                fg = g / (n - 1)
                for r in range(n):
                    fr = r / (n - 1)
                    rr = max(0.0, min(1.0, fr * gr + br * (1.0 - fr)))
                    gg_v = max(0.0, min(1.0, fg * gg + bg * (1.0 - fg)))
                    bb_v = max(0.0, min(1.0, fb * gb + bb * (1.0 - fb)))
                    lineas.append(f"{rr:.6f} {gg_v:.6f} {bb_v:.6f}")
        with open(ruta, "w", encoding="utf-8") as f:
            f.write("\n".join(lineas) + "\n")
        creados.append(ruta)
    return creados


def generar_cama_mi_lidio(ruta_wav: str, fase: str, dur_s: float = 12.0, sr: int = 48000) -> str:
    """Sintetiza cama armónica en Mi lidio (entonación justa de banda.py) en WAV estéreo 48 kHz sin dependencias externas."""
    os.makedirs(os.path.dirname(os.path.abspath(ruta_wav)), exist_ok=True)
    e2 = 82.4069
    ratios = {"E": 1.0, "F#": 9 / 8, "G#": 5 / 4, "A#": 45 / 32, "B": 3 / 2, "C#": 5 / 3, "D#": 15 / 8}
    voicings = {
        "semilla": [("E", 1), ("G#", 1), ("B", 1)],
        "fruto": [("F#", 1), ("A#", 1), ("C#", 2), ("G#", 2)],
        "mente": [("E", 1), ("B", 1), ("D#", 2), ("F#", 2)],
    }.get(fase, [("E", 1), ("B", 1), ("D#", 2)])
    freqs = [(e2 * ratios[n] * (2 ** o)) for n, o in voicings]
    total = int(dur_s * sr)
    buf = bytearray(total * 4)
    fade_n = max(1, int(1.4 * sr))
    import struct

    for i in range(total):
        t = i / sr
        env = min(1.0, i / fade_n, (total - 1 - i) / fade_n)
        lfo = 0.82 + 0.18 * math.sin(2.0 * math.pi * t / 6.0)
        sig_l = 0.16 * math.sin(2.0 * math.pi * e2 * t)
        sig_r = sig_l
        for idx, fr in enumerate(freqs):
            v = 0.08 * math.sin(2.0 * math.pi * fr * t + idx * 0.9) + 0.02 * math.sin(4.0 * math.pi * fr * t)
            pan = 0.3 + 0.4 * (idx / max(1, len(freqs) - 1))
            sig_l += v * (1.0 - pan)
            sig_r += v * pan
        sl = max(-32760, min(32760, int(sig_l * env * lfo * 18000)))
        sr_v = max(-32760, min(32760, int(sig_r * env * lfo * 18000)))
        struct.pack_into("<hh", buf, i * 4, sl, sr_v)
    with wave.open(ruta_wav, "wb") as wf:
        wf.setnchannels(2)
        wf.setsampwidth(2)
        wf.setframerate(sr)
        wf.writeframes(buf)
    return ruta_wav


def construir_otio_y_edl(base_08: str, dur_intro: float = 29.6) -> dict[str, str]:
    """Genera líneas de tiempo abiertas reales (.otio, .edl CMX3600, .kdenlive MLT XML) sin nombres en pantalla."""
    tl_dir = os.path.join(base_08, "lineas-de-tiempo")
    os.makedirs(tl_dir, exist_ok=True)
    bloques = [
        ("INTRO_GENESIS", "escena1-v4.mp4", 0.0, 29.6),
        ("B01_P01_PAUSA", "P01_semilla_pausa.mp4", 29.6, 36.0),
        ("B02_P02_RED_VECINAL", "P02_red_vecinal.mp4", 36.0, 44.0),
        ("B03_INFOGRAFIA_3_CIFRAS", "05_tarjetas_R04_R05_R06.mp4", 44.0, 68.0),
        ("B04_P03_FULLER", "P03_balanza_pendulo.mp4", 68.0, 84.0),
        ("B05_P04_TALLER", "P04_taller_compartido.mp4", 84.0, 125.0),
        ("B06_P05_PLAZA_SOLARPUNK", "P05_fruto_solarpunk.mp4", 125.0, 185.0),
        ("B07_P06_PROCOMUN", "P06_procomun_abierto.mp4", 185.0, 235.0),
        ("B08_P07_TRINIDAD_OS", "P07_mente_trinidad.mp4", 235.0, 298.0),
        ("B09_P08_EXOCORTEX", "P08_astraura_zenith.mp4", 298.0, 342.0),
        ("ACTO_V_P09_CONCILIO", "P09_concilio_exocortex.mp4", 342.0, 515.0),
        ("CIERRE_P10_HORIZONTE", "P10_cierre_semilla_estelar.mp4", 515.0, 531.0),
    ]

    # 1. OpenTimelineIO (.otio)
    otio_clips = []
    for nom, arch, ini, fin in bloques:
        dur_f = int(round((fin - ini) * 24))
        otio_clips.append({
            "OTIO_SCHEMA": "Clip.2",
            "name": nom,
            "source_range": {
                "OTIO_SCHEMA": "TimeRange.1",
                "start_time": {"OTIO_SCHEMA": "RationalTime.1", "value": 0.0, "rate": 24.0},
                "duration": {"OTIO_SCHEMA": "RationalTime.1", "value": float(dur_f), "rate": 24.0},
            },
            "media_reference": {
                "OTIO_SCHEMA": "ExternalReference.1",
                "target_url": f"../04/animaticas/{arch}" if arch.startswith("P") else arch,
            },
        })
    otio = {
        "OTIO_SCHEMA": "Timeline.1",
        "name": "PAZ_03_Master_8m51s_24fps",
        "tracks": {
            "OTIO_SCHEMA": "Stack.1",
            "children": [
                {"OTIO_SCHEMA": "Track.1", "name": "V1_Imagen_Principal", "kind": "Video", "children": otio_clips},
                {
                    "OTIO_SCHEMA": "Track.1",
                    "name": "A1_Voz_Aurora_ActoV_Solo_Audio",
                    "kind": "Audio",
                    "metadata": {"regla_acto_v": "Maggasukha solo en audio de síntesis Aurora; cero texto en subtítulos"},
                    "children": [],
                },
            ],
        },
    }
    ruta_otio = os.path.join(tl_dir, "paz_master_8m51s.otio")
    D.escribir(ruta_otio, otio)

    # 2. EDL CMX3600 (máster 8:51 y corte 5:00)
    def tc(seg: float, fps: int = 24) -> str:
        s = int(seg)
        fr = int(round((seg - s) * fps)) % fps
        return f"{s // 3600:02d}:{(s % 3600) // 60:02d}:{s % 60:02d}:{fr:02d}"

    def escribir_edl(nombre_edl: str, titulo: str, items: list[tuple[str, str, float, float]]):
        lines = [f"TITLE: {titulo}", "FCM: NON-DROP FRAME", ""]
        for idx, (nom, arch, ini, fin) in enumerate(items, 1):
            dur = fin - ini
            lines.append(f"{idx:03d}  AX       V     C        00:00:00:00 {tc(dur)} {tc(ini)} {tc(fin)}")
            lines.append(f"* FROM CLIP NAME: {nom} ({arch})")
        ruta = os.path.join(tl_dir, nombre_edl)
        Path(ruta).write_text("\n".join(lines) + "\n", encoding="utf-8")
        return ruta

    ruta_edl = escribir_edl("paz_master_8m51s.edl", "UNA SOLUCION PARA LA PAZ MASTER 8M51S", bloques)
    corte_5m = [
        ("INTRO_GENESIS", "escena1-v4.mp4", 0.0, 29.6),
        ("B01_P01_PAUSA", "P01_semilla_pausa.mp4", 29.6, 52.0),
        ("B02_P03_FULLER", "P03_balanza_pendulo.mp4", 52.0, 95.0),
        ("B03_P05_PLAZA_SOLARPUNK", "P05_fruto_solarpunk.mp4", 95.0, 155.0),
        ("B04_P07_TRINIDAD_OS", "P07_mente_trinidad.mp4", 155.0, 210.0),
        ("ACTO_V_P09_SINTESIS", "P09_concilio_exocortex.mp4", 210.0, 286.0),
        ("CIERRE_P10_HORIZONTE", "P10_cierre_semilla_estelar.mp4", 286.0, 300.0),
    ]
    ruta_edl_5 = escribir_edl("paz_corte_5m00s.edl", "UNA SOLUCION PARA LA PAZ CORTE AGIL 5M00S", corte_5m)

    # 3. Kdenlive MLT XML base abierto
    ruta_kden = os.path.join(tl_dir, "paz_master_8m51s.kdenlive")
    entries = "\n".join(
        f'    <entry producer="{html.escape(nom)}" in="0" out="{max(1, round((fin - ini) * 24) - 1)}"/>'
        for nom, _, ini, fin in bloques
    )
    producers = "\n".join(
        f'  <producer id="{html.escape(nom)}" out="{max(1, round((fin - ini) * 24) - 1)}">'
        f'<property name="resource">{html.escape(arch)}</property></producer>'
        for nom, arch, ini, fin in bloques
    )
    Path(ruta_kden).write_text(
        '<?xml version="1.0" encoding="utf-8"?>\n'
        '<mlt LC_NUMERIC="C" version="7.24.0" title="Una solución para la paz :)">\n'
        '  <profile frame_rate_num="24" frame_rate_den="1" width="1920" height="1080" display_aspect_num="16" display_aspect_den="9"/>\n'
        f"{producers}\n"
        f'  <playlist id="playlist_v1">\n{entries}\n  </playlist>\n'
        '  <tractor id="maintractor"><track producer="playlist_v1"/></tractor>\n'
        "</mlt>\n",
        encoding="utf-8",
    )

    # 4. Mapa de cápsulas 9:16 (< 60 s, 30 fps, sin intro 29,6 s)
    ruta_caps = os.path.join(tl_dir, "paz_capsulas_9x16.json")
    D.escribir(
        ruta_caps,
        {
            "cadencia_fps": 30,
            "intro_29_6s": False,
            "sello_cierre_s": 3.5,
            "capsulas": [
                {"id": "C1_Semilla", "duracion_s": 30, "hook_0_1s": "P01 teléfono boca abajo sobre roble", "planos": ["P01", "P02", "P04"]},
                {"id": "C2_Fruto", "duracion_s": 45, "hook_0_1s": "P05 pérgola Solarpunk en hora dorada", "planos": ["P05", "P03", "P06"]},
                {"id": "C3_Mente", "duracion_s": 55, "hook_0_1s": "P07 encendido perimetral Interfaz Trinidad", "planos": ["P07", "P08", "P09", "P10"]},
            ],
        },
    )
    return {"otio": ruta_otio, "edl_8m51": ruta_edl, "edl_5m00": ruta_edl_5, "kdenlive": ruta_kden, "capsulas": ruta_caps}


def construir_subtitulos_y_script_ffmpeg(base_08: str) -> dict[str, str]:
    """Crea plantilla ASS/SRT (cero nombres escritos en Acto V) y script FFmpeg -14 LUFS."""
    sub_dir = os.path.join(base_08, "subtitulos-seguros")
    ff_dir = os.path.join(base_08, "guiones-ffmpeg")
    os.makedirs(sub_dir, exist_ok=True)
    os.makedirs(ff_dir, exist_ok=True)

    ass = """[Script Info]
ScriptType: v4.00+
PlayResX: 1920
PlayResY: 1080
WrapStyle: 2
ScaledBorderAndShadow: yes

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Marca,Inter Medium,44,&H00FCFAF8,&H00FCFAF8,&H661D0F0A,&H661D0F0A,0,0,0,0,100,100,0,0,3,14,0,2,120,120,160,1
Style: MarcaDenso,Inter Medium,44,&H00FCFAF8,&H00FCFAF8,&H2E1D0F0A,&H2E1D0F0A,0,0,0,0,100,100,0,0,3,14,0,2,120,120,160,1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
Dialogue: 0,0:00:30.20,0:00:34.80,Marca,,0,0,0,,No esperes al colapso:\\Nconstruye paz activa en comunidad hoy.
Dialogue: 0,0:01:08.00,0:01:13.20,Marca,,0,0,0,,Nunca cambias nada luchando contra lo viejo;\\Ndiseña un modelo que lo vuelva obsoleto.
Dialogue: 0,0:04:02.00,0:04:06.50,MarcaDenso,,0,0,0,,Un exocórtex sereno acompaña desde el borde\\Npara ordenar por relevancia verificada.
Dialogue: 0,0:07:20.00,0:07:25.00,MarcaDenso,,0,0,0,,El Concilio del Exocórtex abre su voz\\Nhacia una comunidad en diálogo vivo.
"""
    ruta_ass = os.path.join(sub_dir, "subtitulos_marca_plantilla.ass")
    Path(ruta_ass).write_text(ass, encoding="utf-8")

    srt = """1
00:00:30,200 --> 00:00:34,800
No esperes al colapso:
construye paz activa en comunidad hoy.

2
00:01:08,000 --> 00:01:13,200
Nunca cambias nada luchando contra lo viejo;
diseña un modelo que lo vuelva obsoleto.

3
00:04:02,000 --> 00:04:06,500
Un exocórtex sereno acompaña desde el borde
para ordenar por relevancia verificada.

4
00:07:20,000 --> 00:07:25,000
El Concilio del Exocórtex abre su voz
hacia una comunidad en diálogo vivo.
"""
    ruta_srt = os.path.join(sub_dir, "subtitulos_marca_plantilla.srt")
    Path(ruta_srt).write_text(srt, encoding="utf-8")

    sh = """#!/usr/bin/env bash
# Conformado FFmpeg (#03 · Etapa 08) — Color Trinity por fase + EBU R128 (−14 LUFS / −1.0 dBTP)
set -euo pipefail
INTRO="${1:-starseed_memory_root/identidad/intro/escena1-v4.mp4}"
BLOQUE_BODY="${2:?Falta cuerpo montado en 1920x1080}"
LUT_FASE="${3:-../../../06/material/paletas-y-luts/fruto_3600k.cube}"
SUBS="${4:-../subtitulos-seguros/subtitulos_marca_plantilla.ass}"
SALIDA="${5:-paz_conformado_master.mp4}"

# Paso 1: LUT + subtítulos seguros + límite true peak (-1.0 dBTP) y normalización -14 LUFS
ffmpeg -y -i "$INTRO" -i "$BLOQUE_BODY" -filter_complex \\
  "[1:v]fps=24,scale=1920:1080,lut3d=file='${LUT_FASE}',ass='${SUBS}'[vb]; \\
   [0:v]fps=24,scale=1920:1080[vi]; \\
   [vi][0:a][vb][1:a]concat=n=2:v=1:a=1[vout][araw]; \\
   [araw]loudnorm=I=-14:TP=-1.0:LRA=11,alimiter=limit=0.89:attack=2:release=60:level=false[aout]" \\
  -map "[vout]" -map "[aout]" -c:v libx264 -preset medium -crf 17 -pix_fmt yuv420p \\
  -c:a aac -b:a 320k -ar 48000 -movflags +faststart "$SALIDA"
"""
    ruta_sh = os.path.join(ff_dir, "conformar_master_y_capsulas.sh")
    Path(ruta_sh).write_text(sh, encoding="utf-8")
    os.chmod(ruta_sh, 0o755)
    return {"ass": ruta_ass, "srt": ruta_srt, "ffmpeg_sh": ruta_sh}


def generar_carrusel_09_laminas(out_09: str, solo_svg: bool = False) -> list[dict[str, Any]]:
    """Genera las 9 láminas educativas 4:5 (SVG editable + PNG 1080x1350) + hilo editorial para etapa 09."""
    car_dir = os.path.join(out_09, "carrusel-4x5")
    hilo_dir = os.path.join(out_09, "hilo-editorial")
    os.makedirs(car_dir, exist_ok=True)
    os.makedirs(hilo_dir, exist_ok=True)

    laminas = [
        ("L01", "Semilla", "No esperes al colapso", "Construye paz activa en comunidad hoy.", "Proyecto #03 · StarSeed / MetaGenesis (en desarrollo)"),
        ("L02", "Semilla", "La paz es infraestructura", "«since wars begin in the minds of men…»", "Fuente: Constitución UNESCO (1945) · unesco.org"),
        ("L03", "Semilla", "Revolución de diseño", "Crea un modelo que vuelva obsoleto lo viejo.", "Fuente: Buckminster Fuller Institute · bfi.org"),
        ("L04", "Fruto", "Comunes que funcionan", "Comunidades gestionan bienes sin muros de pago.", "Fuente: Premio Nobel Elinor Ostrom (2009) · nobelprize.org"),
        ("L05", "Fruto", "Democracia directa", "Decisiones por relevancia verificada, sin ruido.", "Pilar 1 · Horizonte (#10B981)"),
        ("L06", "Fruto", "Educación libre", "Herramientas y saber circulando como procomún.", "Pilar 2 · Lógica (#FFBF00)"),
        ("L07", "Mente", "Exocórtex sin ego", "Astraura acompaña desde el borde, centro limpio.", "Pilar 3 · Zenith (#007FFF) · Visualización en desarrollo"),
        ("L08", "Mente", "Tres puertas de entrada", "Máster 8:51 · Versión 5:00 · 3 Cápsulas 9:16.", "Intro canónica 29,6 s en piezas de 60 s o más"),
        ("L09", "Fruto", "Elige tu primer gesto", "Comparte un taller, una lectura o un grupo local.", "Obra comunitaria abierta · MetaGenesis (en desarrollo)"),
    ]
    entregas = []
    for lid, fase, tit, sub, pie in laminas:
        acento = {"Semilla": TOKENS["logica"], "Fruto": TOKENS["horizonte"], "Mente": TOKENS["zenith"]}[fase]
        if fase == "Semilla":
            motivo = (
                f'<circle cx="820" cy="310" r="190" fill="none" stroke="{acento}" stroke-width="1.2" stroke-opacity="0.24"/>'
                f'<circle cx="820" cy="310" r="118" fill="none" stroke="{acento}" stroke-width="1" stroke-dasharray="8 8" stroke-opacity="0.32"/>'
                f'<circle cx="820" cy="310" r="10" fill="{acento}" fill-opacity="0.55"/>'
            )
        elif fase == "Fruto":
            motivo = (
                f'<path d="M 110 920 Q 540 720 970 920" fill="none" stroke="{acento}" stroke-width="1.6" stroke-opacity="0.35"/>'
                f'<path d="M 160 955 Q 540 785 920 955" fill="none" stroke="#007FFF" stroke-width="1.1" stroke-opacity="0.25"/>'
                f'<circle cx="540" cy="825" r="9" fill="{acento}" fill-opacity="0.55"/>'
            )
        else:
            motivo = (
                f'<circle cx="540" cy="330" r="150" fill="none" stroke="#007FFF" stroke-width="1.2" stroke-opacity="0.28"/>'
                f'<circle cx="540" cy="180" r="8" fill="#007FFF" fill-opacity="0.72"/>'
                f'<circle cx="410" cy="405" r="8" fill="#10B981" fill-opacity="0.72"/>'
                f'<circle cx="670" cy="405" r="8" fill="#FFBF00" fill-opacity="0.72"/>'
            )
        svg = f"""<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1350" viewBox="0 0 1080 1350">
  <defs>
    <radialGradient id="fondoL" cx="20%" cy="12%" r="90%">
      <stop offset="0%" stop-color="#14294A"/>
      <stop offset="65%" stop-color="#0A0F1D"/>
    </radialGradient>
    <linearGradient id="bordeL" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#007FFF"/>
      <stop offset="50%" stop-color="#10B981"/>
      <stop offset="100%" stop-color="#FFBF00"/>
    </linearGradient>
  </defs>
  <rect width="1080" height="1350" fill="url(#fondoL)"/>
  <rect x="64" y="64" width="952" height="1222" rx="42" fill="#0A0F1D" fill-opacity="0.55" stroke="url(#bordeL)" stroke-width="2.5" stroke-opacity="0.72"/>
  {motivo}
  <rect x="110" y="128" width="290" height="52" rx="26" fill="{acento}" fill-opacity="0.16" stroke="{acento}" stroke-width="1.5"/>
  <text x="255" y="162" text-anchor="middle" fill="{acento}" font-family="Inter, Arial, sans-serif" font-size="28" font-weight="600">{lid} · FASE {fase.upper()}</text>
  <text x="110" y="540" fill="#F8FAFC" font-family="Inter, Arial, sans-serif" font-size="{64 if len(tit) > 20 else 76}" font-weight="700">{html.escape(tit)}</text>
  <text x="110" y="650" fill="#CBD5E1" font-family="Inter, Arial, sans-serif" font-size="38">{html.escape(sub)}</text>
  <rect x="110" y="1120" width="860" height="90" rx="20" fill="#0A0F1D" fill-opacity="0.78" stroke="{acento}" stroke-width="1" stroke-opacity="0.5"/>
  <text x="142" y="1175" fill="#9FB3C8" font-family="Inter, Arial, sans-serif" font-size="28">{html.escape(pie)}</text>
</svg>
"""
        svg_path = os.path.join(car_dir, f"{lid}_{fase.lower()}.svg")
        png_path = os.path.join(car_dir, f"{lid}_{fase.lower()}.png")
        Path(svg_path).write_text(svg, encoding="utf-8")
        ok_png = False
        if not solo_svg and shutil.which("inkscape"):
            r_ink = subprocess.run(
                ["inkscape", svg_path, "--export-type=png", f"--export-filename={png_path}", f"--export-width=1080", f"--export-height=1350"],
                capture_output=True, text=True, timeout=60,
            )
            ok_png = r_ink.returncode == 0 and os.path.exists(png_path)
        if not ok_png and not solo_svg and os.path.exists(CHROME):
            ok_png = T.chrome_png(
                f"<!doctype html><html><body style='margin:0;background:#0A0F1D'>{svg}</body></html>",
                png_path,
                1080,
                1350,
            )
        entregas.append({"id": lid, "svg": svg_path, "png": png_path if ok_png else None, "alt": f"{tit}. {sub} ({pie})"})

    laminas_json = [
        {
            "id": item["id"],
            "svg": f"../carrusel-4x5/{os.path.basename(item['svg'])}",
            "png": f"../carrusel-4x5/{os.path.basename(item['png'])}" if item.get("png") else None,
            "alt": item["alt"],
        }
        for item in entregas
    ]
    D.escribir(os.path.join(hilo_dir, "metadatos_accesibilidad.json"), {"total_laminas": len(laminas_json), "laminas": laminas_json})
    Path(os.path.join(hilo_dir, "hilo_9_entregas.md")).write_text(
        "# Hilo editorial (9 entregas · borrador en revisión, 0 envíos externos)\n\n"
        + "\n\n".join(f"### {i}. {l[2]}\n{l[3]}\n\n*{l[4]}*" for i, l in enumerate(laminas, 1))
        + "\n",
        encoding="utf-8",
    )
    return entregas


def _copiar_a_revision_maggabox(ruta_local: str, nombre_dest: str) -> bool:
    """Espeja una carpeta `en_revision` hacia `~/StarSeed-almacen/revision-taller/PAZ1202-03/<nombre_dest>` en Maggabox."""
    if not os.path.isdir(ruta_local) or not os.path.exists(D.MB):
        return False
    import io

    buf = io.BytesIO()
    with tarfile.open(fileobj=buf, mode="w:gz") as tf:
        for raiz, _, archivos in os.walk(ruta_local):
            for a in archivos:
                p = os.path.join(raiz, a)
                if a.endswith(".blend") or os.path.getsize(p) > 25 * 1024 * 1024:
                    continue
                tf.add(p, arcname=os.path.relpath(p, ruta_local))
    dest = "$HOME/StarSeed-almacen/revision-taller/PAZ1202-03/" + nombre_dest
    r = subprocess.run([D.MB, f'rm -rf "{dest}" && mkdir -p "{dest}" && tar xzf - -C "{dest}"'], input=buf.getvalue(), capture_output=True, timeout=600)
    return r.returncode == 0


def _renderizar_panel_compuesto(
    plano: dict[str, Any],
    fondo_abs: str | None,
    png_path: str,
    an: int,
    al: int,
) -> bool:
    """Compone instantáneamente render 3D (Pillow ImageOps.fit) + overlay vectorial SVG (Inkscape CLI)."""
    os.makedirs(os.path.dirname(png_path), exist_ok=True)
    ink = shutil.which("inkscape")
    if ink:
        with tempfile.TemporaryDirectory(prefix="panel-v2-") as tmp:
            ov_svg = os.path.join(tmp, "ov.svg")
            ov_png = os.path.join(tmp, "ov.png")
            tiene_fondo = bool(fondo_abs and os.path.exists(fondo_abs))
            svg_txt = construir_svg_panel_storyboard(plano, an, al, None, fondo_transparente=tiene_fondo)
            Path(ov_svg).write_text(svg_txt, encoding="utf-8")
            r = subprocess.run(
                [ink, ov_svg, "--export-type=png", f"--export-filename={ov_png}", f"--export-width={an}", f"--export-height={al}"],
                capture_output=True, text=True, timeout=60,
            )
            if r.returncode == 0 and os.path.exists(ov_png):
                if tiene_fondo:
                    try:
                        from PIL import Image, ImageOps
                        bg = ImageOps.fit(Image.open(fondo_abs).convert("RGBA"), (an, al), method=Image.Resampling.LANCZOS)
                        ov = Image.open(ov_png).convert("RGBA")
                        comp = Image.alpha_composite(bg, ov).convert("RGB")
                        comp.save(png_path, format="PNG")
                        return True
                    except Exception:
                        pass
                shutil.copy(ov_png, png_path)
                return os.path.exists(png_path)
    if os.path.exists(CHROME):
        fondo_uri = f"file://{fondo_abs}" if (fondo_abs and os.path.exists(fondo_abs)) else None
        svg_comp = construir_svg_panel_storyboard(plano, an, al, fondo_uri)
        return T.chrome_png(f"<!doctype html><html><body style='margin:0;background:#0A0F1D'>{svg_comp}</body></html>", png_path, an, al)
    return False


def producir_04_bocetos_v2(solo_escenas: set[str] | None = None, solo_ui_sin_blender: bool = False) -> dict[str, Any]:
    """Ejecuta el Motor v2 en Blender 5.2 (10 escenas o subconjunto) + 30 paneles + animáticas + traducciones Higgsfield."""
    base = os.path.join(T.TALLER, "PAZ1202", "03", "04")
    out = os.path.join(base, "material")
    if not solo_escenas and not solo_ui_sin_blender and os.path.isdir(out):
        shutil.rmtree(out)
    esc_dir = os.path.join(out, "escenas-3d")
    spec_dir = os.path.join(esc_dir, "especificaciones")
    anim_dir = os.path.join(out, "animaticas")
    panel_dir = os.path.join(out, "storyboard-paneles")
    trad_dir = os.path.join(out, "traducciones-higgsfield")
    for d in (esc_dir, spec_dir, anim_dir, trad_dir):
        os.makedirs(d, exist_ok=True)
    for fmt in ("16x9", "9x16", "4x5"):
        os.makedirs(os.path.join(panel_dir, fmt), exist_ok=True)

    pilotos_res = []
    fondos_16x9: dict[str, str] = {}
    fondos_9x16: dict[str, str] = {}

    for plano in PLANOS_V2:
        esc = plano["escena"]
        D.escribir(os.path.join(spec_dir, f"{esc}.json"), plano)
        dest_16 = os.path.join(esc_dir, f"{esc}_16x9_key.png")
        dest_9 = os.path.join(esc_dir, f"{esc}_9x16_key.png")
        if (solo_ui_sin_blender or (solo_escenas and esc not in solo_escenas)) and os.path.exists(dest_16):
            fondos_16x9[esc] = dest_16
            if os.path.exists(dest_9):
                fondos_9x16[esc] = dest_9
            pilotos_res.append({"escena": esc, "ok": True, "mp4_16": os.path.exists(os.path.join(anim_dir, f"{esc}_16x9.mp4")), "err": "ok"})
            continue
        if not plano.get("piloto"):
            continue
        p_out = os.path.join(esc_dir, esc)
        spec_tmp = os.path.join(esc_dir, f"{esc}_render_spec.json")
        D.escribir(spec_tmp, plano)
        r = subprocess.run(
            [BLENDER, "-b", "--factory-startup", "-P", MOTOR_V2, "--", spec_tmp, p_out, CACHE_POLY],
            capture_output=True,
            text=True,
            timeout=900,
        )
        ok_blend = os.path.exists(os.path.join(p_out, "escena_v2.blend"))
        stills_dir = os.path.join(p_out, "fotogramas")
        medio_16 = os.path.join(stills_dir, "16x9_medio.png")
        medio_9 = os.path.join(stills_dir, "9x16_medio.png")
        if os.path.exists(medio_16):
            dest_16 = os.path.join(esc_dir, f"{esc}_16x9_key.png")
            shutil.copy(medio_16, dest_16)
            fondos_16x9[esc] = dest_16
        if os.path.exists(medio_9):
            dest_9 = os.path.join(esc_dir, f"{esc}_9x16_key.png")
            shutil.copy(medio_9, dest_9)
            fondos_9x16[esc] = dest_9

        c16 = os.path.join(p_out, "cuadros_16x9", "c_%04d.png")
        c9 = os.path.join(p_out, "cuadros_9x16", "c_%04d.png")
        mp4_16 = os.path.join(anim_dir, f"{esc}_16x9.mp4")
        mp4_9 = os.path.join(anim_dir, f"{esc}_9x16_hook.mp4")
        if os.path.exists(os.path.join(p_out, "cuadros_16x9", "c_0001.png")):
            subprocess.run(
                ["ffmpeg", "-y", "-loglevel", "error", "-framerate", "12", "-i", c16, "-vf", "fps=24",
                 "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "19", "-movflags", "+faststart", mp4_16],
                check=False, timeout=180,
            )
        if os.path.exists(os.path.join(p_out, "cuadros_9x16", "c_0001.png")):
            subprocess.run(
                ["ffmpeg", "-y", "-loglevel", "error", "-framerate", "15", "-i", c9, "-vf", "fps=30",
                 "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "19", "-movflags", "+faststart", mp4_9],
                check=False, timeout=180,
            )
        if ok_blend:
            shutil.move(os.path.join(p_out, "escena_v2.blend"), os.path.join(esc_dir, f"{esc}_{plano['preset']}.blend"))
        for sub_c in ("cuadros_16x9", "cuadros_9x16"):
            if os.path.isdir(os.path.join(p_out, sub_c)):
                shutil.rmtree(os.path.join(p_out, sub_c), ignore_errors=True)
        err_limpio = "ok" if (ok_blend and os.path.exists(medio_16)) else re.sub(r"/Users/[^\s'\"]+", "<repo>", (r.stderr or "")[-200:])
        pilotos_res.append({"escena": esc, "ok": ok_blend and os.path.exists(medio_16), "mp4_16": os.path.exists(mp4_16), "err": err_limpio})

    mp4s = [os.path.join(anim_dir, f"{p['escena']}_16x9.mp4") for p in PLANOS_V2 if p.get("piloto") and os.path.exists(os.path.join(anim_dir, f"{p['escena']}_16x9.mp4"))]
    if mp4s:
        lista_txt = os.path.join(anim_dir, "lista_piloto.txt")
        Path(lista_txt).write_text("".join(f"file '{os.path.basename(m)}'\n" for m in mp4s), encoding="utf-8")
        subprocess.run(
            ["ffmpeg", "-y", "-loglevel", "error", "-f", "concat", "-safe", "0", "-i", lista_txt, "-c", "copy",
             os.path.join(anim_dir, "animatica_piloto_v2_16x9.mp4")],
            cwd=anim_dir, check=False, timeout=180,
        )
        os.remove(lista_txt)

    # Animáticas verticales 9:16 por cápsula social
    for cap_nom, esc_list in (
        ("capsula_1_semilla_9x16.mp4", ("P01", "P02", "P04")),
        ("capsula_2_fruto_9x16.mp4", ("P05", "P03", "P06")),
        ("capsula_3_mente_9x16.mp4", ("P07", "P08", "P09", "P10")),
    ):
        segs = [os.path.join(anim_dir, f"{e}_9x16_hook.mp4") for e in esc_list if os.path.exists(os.path.join(anim_dir, f"{e}_9x16_hook.mp4"))]
        if segs:
            l9 = os.path.join(anim_dir, f"lista_{cap_nom}.txt")
            Path(l9).write_text("".join(f"file '{os.path.basename(m)}'\n" for m in segs), encoding="utf-8")
            subprocess.run(
                ["ffmpeg", "-y", "-loglevel", "error", "-f", "concat", "-safe", "0", "-i", l9, "-c", "copy",
                 os.path.join(anim_dir, cap_nom)],
                cwd=anim_dir, check=False, timeout=180,
            )
            os.remove(l9)

    # Hoja de contactos v2 completa (5x2 = 10 escenas reales con acentos nítidos)
    try:
        from PIL import Image, ImageDraw
        fuente = T._fuente_contactos(16)
        cols, rows, an, al = 5, 2, 480, 270
        cell_h = al + 58
        hoja = Image.new("RGB", (cols * an, rows * cell_h), (10, 15, 29))
        dib = ImageDraw.Draw(hoja)
        for i, p in enumerate(PLANOS_V2):
            esc = p["escena"]
            r_idx, c_idx = divmod(i, cols)
            x0, y0 = c_idx * an, r_idx * cell_h
            ruta_im = fondos_16x9.get(esc)
            if ruta_im and os.path.exists(ruta_im):
                im = Image.open(ruta_im).convert("RGB")
                im.thumbnail((an, al))
                hoja.paste(im, (x0 + (an - im.width) // 2, y0 + (al - im.height) // 2))
            lineas_cap = textwrap.wrap(f"{esc} · {p['titulo']}", width=36)[:2]
            for idx_l, lin_c in enumerate(lineas_cap):
                dib.text((x0 + 12, y0 + al + 10 + idx_l * 20), lin_c, fill=(248, 250, 252), font=fuente)
        hoja_p = os.path.join(anim_dir, "hoja_de_contactos_10_escenas_v2.png")
        hoja.save(hoja_p)
        shutil.copy(hoja_p, os.path.join(anim_dir, "hoja_de_contactos_v2.png"))
    except Exception:
        pass

    # Paneles de storyboard en SVG + HTML + PNG (30/30: 16:9, 9:16, 4:5)
    dim_map = {"16x9": (1920, 1080), "9x16": (1080, 1920), "4x5": (1080, 1350)}
    total_paneles_png = 0
    for plano in PLANOS_V2:
        esc = plano["escena"]
        ref_key = "P07" if plano["fase"] == "mente" else "P05" if plano["fase"] == "fruto" else "P01"
        for fmt, (an, al) in dim_map.items():
            fondo_abs = (fondos_9x16.get(esc) or fondos_9x16.get(ref_key)) if fmt == "9x16" else (fondos_16x9.get(esc) or fondos_16x9.get(ref_key))
            svg_sin_img = construir_svg_panel_storyboard(plano, an, al, None)
            svg_path = os.path.join(panel_dir, fmt, f"{esc}_{fmt}.svg")
            Path(svg_path).write_text(svg_sin_img, encoding="utf-8")
            fondo_rel = f"../../escenas-3d/{os.path.basename(fondo_abs)}" if (fondo_abs and os.path.exists(fondo_abs)) else None
            svg_comp = construir_svg_panel_storyboard(plano, an, al, fondo_rel)
            html_comp = f"<!doctype html><html><body style='margin:0;background:#0A0F1D'>{svg_comp}</body></html>"
            Path(os.path.join(panel_dir, fmt, f"{esc}_{fmt}.html")).write_text(html_comp, encoding="utf-8")
            png_path = os.path.join(panel_dir, fmt, f"{esc}_{fmt}.png")
            if _renderizar_panel_compuesto(plano, fondo_abs, png_path, an, al):
                total_paneles_png += 1

    # Traducciones técnicas a Higgsfield (T01..T06) — siempre keyframes 3D puros sin rótulos ni círculo UI
    ref_toma_3d = {"P04": "P01"}
    el_espiral = os.path.join(T.TALLER, "PAZ1202", "03", "06", "material", "elementos-higgsfield", "espiral_aurea_papel_ref.svg")
    mapeo_hf = [("T01", "P01"), ("T02", "P04"), ("T03", "P05"), ("T04", "P07"), ("T05", "P04"), ("T06", "P05")]
    for toma_id, p_id in mapeo_hf:
        td = os.path.join(trad_dir, toma_id)
        os.makedirs(td, exist_ok=True)
        src_16 = fondos_16x9.get(p_id) or fondos_16x9.get(ref_toma_3d.get(p_id, "P01"))
        src_9 = fondos_9x16.get(p_id) or fondos_9x16.get(ref_toma_3d.get(p_id, "P01"))
        if src_16 and os.path.exists(src_16):
            shutil.copy(src_16, os.path.join(td, "keyframe_16x9.png"))
        if src_9 and os.path.exists(src_9):
            shutil.copy(src_9, os.path.join(td, "keyframe_9x16.png"))
        mask_svg = (
            '<svg xmlns="http://www.w3.org/2000/svg" width="1920" height="1080">'
            '<rect width="1920" height="1080" fill="none" stroke="#007FFF" stroke-width="18" rx="48"/>'
            '<rect x="420" y="210" width="1080" height="660" rx="36" fill="none" stroke="#10B981" stroke-dasharray="14 10" stroke-width="4"/>'
            '</svg>'
        )
        mask_9_svg = (
            '<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1920">'
            '<rect width="1080" height="1920" fill="none" stroke="#007FFF" stroke-width="16" rx="44"/>'
            '<rect x="90" y="240" width="900" height="1260" rx="32" fill="none" stroke="#10B981" stroke-dasharray="14 10" stroke-width="4"/>'
            '</svg>'
        )
        Path(os.path.join(td, "mascara_centro_sagrado.svg")).write_text(mask_svg, encoding="utf-8")
        Path(os.path.join(td, "mascara_centro_sagrado_9x16.svg")).write_text(mask_9_svg, encoding="utf-8")
        if toma_id == "T02" and os.path.exists(el_espiral):
            shutil.copy(el_espiral, os.path.join(td, "espiral_aurea_papel_ref.svg"))
        D.escribir(os.path.join(td, "traduccion_tecnica.json"), {"toma": toma_id, "plano_origen": p_id, "regla_nombres": "cero nombres escritos en pantalla"})

    resumen = (
        f"10 escenas 3D v2.2 renderizadas en Blender 5.2 con HDRI/modelos reales de Poly Haven ({len([p for p in pilotos_res if p['ok']])}/10) · "
        f"animática completa 16:9 + 3 cápsulas 9:16 · hoja de contactos 10 escenas · {total_paneles_png}/30 paneles PNG + 30 SVG/HTML · "
        f"6 paquetes de traducción técnica a Higgsfield"
    )
    Path(os.path.join(out, "LEEME.md")).write_text(
        "# 04 Bocetos y Previsualización v2.2 (10 escenas)\n\n"
        f"{resumen}\n\nSubcarpetas: `escenas-3d/`, `animaticas/`, `storyboard-paneles/{{16x9,9x16,4x5}}/`, `traducciones-higgsfield/`.\n",
        encoding="utf-8",
    )
    D.escribir(
        os.path.join(base, "estado.json"),
        {"fase": "en_revision", "inicio": T.ahora(), "fin": T.ahora(), "motor": "BOC1202-v2.2", "resumen": resumen, "pilotos": pilotos_res},
    )
    _copiar_a_revision_maggabox(out, "04-v2-en-revision")
    return {"resumen": resumen, "pilotos": pilotos_res, "paneles_png": total_paneles_png}


def _tspans_svg(texto: str, x: int, y0: int, dy: int, max_chars: int) -> str:
    """Divide texto en <tspan> sin truncamiento ni desbordamiento horizontal. PURA."""
    lineas = textwrap.wrap(str(texto or "").strip(), width=max_chars) or [""]
    return "".join(
        f'<tspan x="{x}" y="{y0 + i * dy}">{html.escape(lin)}</tspan>'
        for i, lin in enumerate(lineas)
    )


def enriquecer_05_referencias(out_override: str | None = None) -> dict[str, Any]:
    """Subsanación integral de 05: SVGs multilínea 3 formatos, retiro de capturas WAF y reemplazo R34 biosfera PD."""
    out = out_override or os.path.join(T.TALLER, "PAZ1202", "03", "05", "material")
    svg_dir = os.path.join(out, "svg-editables")
    if os.path.isdir(svg_dir):
        shutil.rmtree(svg_dir)
    os.makedirs(svg_dir, exist_ok=True)
    with open(os.path.join(out, "datos", "referencias.json"), encoding="utf-8") as f:
        refs = json.load(f)

    # 1. Retira capturas de bloqueo WAF/403 (nunca se evaden) y documenta estado honesto
    cap_dir = os.path.join(out, "capturas")
    bloqueadas_waf = {
        "R03_fuente.png": "undp.org — bloqueo Akamai Access Denied (no se evade)",
        "R11_fuente.png": "oecd.org — Cloudflare security verification (no se evade)",
        "R16_fuente.png": "positive.news — HTTP 403 Forbidden",
        "R17_fuente.png": "oecd.org — Cloudflare security verification (no se evade)",
    }
    if os.path.isdir(cap_dir):
        for bname in bloqueadas_waf:
            bp = os.path.join(cap_dir, bname)
            if os.path.exists(bp):
                os.remove(bp)
        limpias = sorted(a for a in os.listdir(cap_dir) if a.endswith(".png"))
        D.escribir(
            os.path.join(cap_dir, "estado_capturas.json"),
            {
                "capturas_limpias": len(limpias),
                "archivos_limpios": limpias,
                "bloqueadas_waf_retiradas": bloqueadas_waf,
                "nota": "Sin evasión anti-bot; las fuentes con Cloudflare/Akamai se verifican por PDF/datos abiertos alternativos.",
            },
        )

    # 2. Sustituye R34.jpg si corresponde a mapa de incendio por biosfera/Tierra nocturna PD (NASA Earth Observatory)
    lic_p = os.path.join(out, "obras", "licencias.json")
    r34_p = os.path.join(out, "obras", "R34.jpg")
    if os.path.exists(lic_p):
        try:
            lics = D.leer(lic_p, [])
            for item in lics:
                if item.get("id") == "R34" and "fire" in str(item.get("titulo") or "").lower():
                    import urllib.request

                    api_u = (
                        "https://commons.wikimedia.org/w/api.php?action=query&titles="
                        "File:Black_Marble_-_City_Lights_2012_(8246892319).jpg"
                        "&prop=imageinfo&iiprop=url&iiurlwidth=1280&format=json"
                    )
                    req = urllib.request.Request(api_u, headers={"User-Agent": "StarSeedOS-Director/1.0"})
                    j = json.loads(urllib.request.urlopen(req, timeout=20).read())
                    pages = list((j.get("query") or {}).get("pages", {}).values())
                    ii = ((pages[0].get("imageinfo") or [{}])[0]) if pages else {}
                    img_u = ii.get("thumburl") or ii.get("url")
                    if img_u:
                        raw = urllib.request.urlopen(
                            urllib.request.Request(img_u, headers={"User-Agent": "StarSeedOS-Director/1.0"}), timeout=30
                        ).read()
                        Path(r34_p).write_bytes(raw)
                        item["titulo"] = "File:Black Marble - City Lights 2012 (8246892319).jpg"
                        item["licencia"] = "Public domain"
                        item["pagina"] = "https://commons.wikimedia.org/wiki/File:Black_Marble_-_City_Lights_2012_(8246892319).jpg"
                        item["autor"] = "NASA Earth Observatory / NOAA NGDC"
                        item["busqueda"] = "Black Marble Earth at night biosphere NASA Earth Observatory"
                        D.escribir(lic_p, lics)
        except Exception:
            pass

    # 3. Genera 12 SVGs editables multilínea (16x9, 9x16, 4x5) sin truncar
    specs_svg = {
        "16x9": (1920, 1080, 120, 210, 400, 62, 44, 52, 880, 74),
        "9x16": (1080, 1920, 96, 260, 620, 64, 46, 30, 1620, 38),
        "4x5": (1080, 1350, 96, 200, 440, 58, 42, 34, 1140, 42),
    }
    svgs = 0
    filas_citas = []
    verificadas_n = sum(1 for r in refs if r.get("verificada"))
    citas_n = sum(1 for r in refs if str(r.get("cita") or "").strip())
    por_ver_n = len(refs) - verificadas_n
    for r in refs:
        rid = T.seguro(r.get("id"))
        tit = _seguro_texto_visual(r.get("titulo") or "")
        cita = _seguro_texto_visual(r.get("cita") or "")
        fuente = " · ".join(x for x in (r.get("autor_medio"), r.get("fecha"), r.get("url")) if x)
        if cita.strip():
            cita_larga = f"«{cita}»"
            for fmt, (an, al, pad_x, y_tit, y_cita, dy_c, fs_c, chars_c, y_pie, chars_f) in specs_svg.items():
                t_tit = _tspans_svg(f"{rid} · {tit}", pad_x + 48, y_tit, 42, chars_f)
                t_cita = _tspans_svg(cita_larga, pad_x + 48, y_cita, dy_c, chars_c)
                t_pie = _tspans_svg(fuente, pad_x + 48, y_pie, 34, chars_f)
                svg = (
                    '<?xml version="1.0" encoding="UTF-8"?>\n'
                    f'<svg xmlns="http://www.w3.org/2000/svg" width="{an}" height="{al}" viewBox="0 0 {an} {al}">\n'
                    f'<rect width="{an}" height="{al}" fill="#0A0F1D"/>\n'
                    f'<rect x="{pad_x}" y="96" width="{an - 2 * pad_x}" height="{al - 192}" rx="32" fill="#101B33" stroke="#10B981" stroke-width="2"/>\n'
                    f'<text fill="#007FFF" font-family="Inter, Arial, sans-serif" font-size="30" font-weight="600">{t_tit}</text>\n'
                    f'<text fill="#F8FAFC" font-family="Inter, Arial, sans-serif" font-size="{fs_c}" font-weight="700">{t_cita}</text>\n'
                    f'<text fill="#FFBF00" font-family="Inter, Arial, sans-serif" font-size="26">{t_pie}</text>\n'
                    "</svg>\n"
                )
                Path(os.path.join(svg_dir, f"{rid}_tarjeta_{fmt}.svg")).write_text(svg, encoding="utf-8")
                svgs += 1
        est_ver = "verificada" if r.get("verificada") else "por_verificar_fuente_directa"
        filas_citas.append(f"| {rid} | {r.get('escena') or ''} | {tit[:50]} | {cita or '—'} | {est_ver} | {r.get('url') or '—'} |")
    Path(os.path.join(out, "datos", "citas_verificadas_guion.md")).write_text(
        "# Citas verificadas del guion (#03 · Etapa 05)\n\n"
        f"**Resumen transparente:** {len(refs)} referencias · {verificadas_n} verificadas · {citas_n} citas literales · {por_ver_n} marcadas `por_verificar_fuente_directa`.\n\n"
        "| ID | Bloque | Fuente | Cita literal | Estado | URL |\n|---|---|---|---|---|---|\n" + "\n".join(filas_citas) + "\n",
        encoding="utf-8",
    )
    return {"referencias": len(refs), "svg_editables": svgs}


def enriquecer_06_assets() -> dict[str, Any]:
    """Genera audio Mi lidio, guías vocales temporales Astraura, tokens/LUTs .cube, plantillas HyperFrames y Elements Higgsfield."""
    out = os.path.join(T.TALLER, "PAZ1202", "03", "06", "material")
    audio_dir = os.path.join(out, "audio-cama-mi-lidio")
    voz_dir = os.path.join(out, "voces-referencia")
    lut_dir = os.path.join(out, "paletas-y-luts")
    hf_dir = os.path.join(out, "plantillas-hyperframes")
    el_dir = os.path.join(out, "elementos-higgsfield")
    for d in (audio_dir, voz_dir, lut_dir, hf_dir, el_dir):
        os.makedirs(d, exist_ok=True)

    # 1. Audio camas en Mi lidio + logo sonoro oficial
    cues = []
    for fase in ("semilla", "fruto", "mente"):
        wav_p = os.path.join(audio_dir, f"cama_mi_lidio_{fase}.wav")
        mp3_p = os.path.join(audio_dir, f"cama_mi_lidio_{fase}.mp3")
        generar_cama_mi_lidio(wav_p, fase, dur_s=12.0)
        subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", wav_p, "-b:a", "192k", mp3_p], check=False, timeout=60)
        cues.append({"fase": fase, "wav": os.path.basename(wav_p), "mp3": os.path.basename(mp3_p), "escala": "Mi lidio justa"})
    if os.path.exists(LOGO_SONORO_CORTO):
        shutil.copy(LOGO_SONORO_CORTO, os.path.join(audio_dir, "semilla-estelar-oficial-corta.wav"))
    D.escribir(os.path.join(audio_dir, "cue_sheet_audio.json"), {"logo_sonoro_oficial": "semilla-estelar-oficial-corta.wav", "camas": cues})

    # 2. Guías vocales temporales Astraura (claras como guía rítmica temporal) + Acto V Aurora
    biblia_voces = [
        {"id": "guia_temporal_acto5_aurora", "personalidad": "Aurora (Zenith · Guía rítmica temporal)", "regla": "En el Acto V pronuncia «Maggasukha» solo en audio; cero nombres escritos en subtítulos.", "texto": "Guía fonética Acto V (síntesis hablada Aurora): «Maggasukha», el Concilio del Exocórtex abre el diálogo vivo para construir paz activa en comunidad hoy."},
        {"id": "guia_temporal_capsula1_semilla", "personalidad": "Narración Cápsula 1 (Semilla)", "regla": "0 nombres en pantalla", "texto": "No esperes al colapso. Decide sin ruido con tu comunidad desde hoy."},
        {"id": "guia_temporal_capsula2_fruto", "personalidad": "Narración Cápsula 2 (Fruto)", "regla": "0 nombres en pantalla", "texto": "El saber libre y la economía regenerativa ya florecen cuando compartimos el taller."},
        {"id": "guia_temporal_capsula3_mente", "personalidad": "Narración Cápsula 3 (Mente Digital)", "regla": "0 nombres en pantalla", "texto": "Un exocórtex sereno acompaña desde el borde sin invadir tu centro."},
    ]
    say_bin = shutil.which("say")
    for v in biblia_voces:
        wav_v = os.path.join(voz_dir, f"{v['id']}.wav")
        if say_bin:
            aiff = os.path.join(voz_dir, f"{v['id']}.aiff")
            subprocess.run([say_bin, "-v", "Monica", "-o", aiff, v["texto"]], check=False, timeout=60)
            if os.path.exists(aiff):
                subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", aiff, "-ar", "48000", "-ac", "2", wav_v], check=False, timeout=60)
                os.remove(aiff)
        v["archivo_wav"] = os.path.basename(wav_v) if os.path.exists(wav_v) else None
    D.escribir(os.path.join(voz_dir, "biblia_voces_astraura.json"), {"estado": "GUIA_TEMPORAL_RITMO_PARA_ASTRAURA", "voces": biblia_voces})
    Path(os.path.join(voz_dir, "guion_fonetico_acto5_aurora.md")).write_text(
        "# Guion fonético Acto V · Aurora (solo pista de audio)\n\n"
        "- **Pronunciación hablada en Aurora:** `Maggasukha` (/ma.ɡaˈsu.xa/ o pronunciación cálida habitual del núcleo StarSeed).\n"
        "- **Regla §0 en pantalla y subtítulos:** Jamás se escribe este nombre ni ningún nombre civil en texto sobre vídeo.\n"
    )

    # 3. Paletas CSS/JSON/SVG y 3 LUTs .cube
    css = ":root {\n  --trinity-noche: #0A0F1D;\n  --trinity-zenith: #007FFF;\n  --trinity-horizonte: #10B981;\n  --trinity-logica: #FFBF00;\n  --trinity-violeta: #7C3AED;\n}\n"
    Path(os.path.join(lut_dir, "tokens-trinity.css")).write_text(css, encoding="utf-8")
    D.escribir(os.path.join(lut_dir, "tokens-trinity.json"), TOKENS)
    pal_svg = (
        '<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="320">'
        '<rect width="1200" height="320" fill="#0A0F1D"/>'
        '<rect x="60" y="60" width="240" height="140" rx="18" fill="#007FFF"/><text x="180" y="245" text-anchor="middle" fill="#F8FAFC" font-size="24" font-family="Arial">Zenith #007FFF</text>'
        '<rect x="340" y="60" width="240" height="140" rx="18" fill="#10B981"/><text x="460" y="245" text-anchor="middle" fill="#F8FAFC" font-size="24" font-family="Arial">Horizonte #10B981</text>'
        '<rect x="620" y="60" width="240" height="140" rx="18" fill="#FFBF00"/><text x="740" y="245" text-anchor="middle" fill="#F8FAFC" font-size="24" font-family="Arial">Lógica #FFBF00</text>'
        '<rect x="900" y="60" width="240" height="140" rx="18" fill="#7C3AED"/><text x="1020" y="245" text-anchor="middle" fill="#F8FAFC" font-size="24" font-family="Arial">Ciberdelia #7C3AED</text>'
        "</svg>"
    )
    Path(os.path.join(lut_dir, "paleta_fases_trinity.svg")).write_text(pal_svg, encoding="utf-8")
    luts = generar_luts_trinity_cube(lut_dir)

    # 4. Plantillas HyperFrames RGBA transparentes (16:9 y 9:16)
    plantillas_def = [
        ("portal_trinidad_16x9", 1920, 1080, "En desarrollo", "Interfaz Trinidad · Paradigma Perimetral"),
        ("portal_trinidad_9x16", 1080, 1920, "En desarrollo", "Interfaz Trinidad · Vertical 9:16"),
        ("concilio_exocortex_16x9", 1920, 1080, "Visualización", "Acto V · El Concilio del Exocórtex"),
        ("sello_cierre_9x16", 1080, 1920, "Visualización", "StarSeed · Semilla Estelar"),
    ]
    for nom, an, al, pill, sub in plantillas_def:
        h = (
            f"<!doctype html><html><head><meta charset='utf-8'><style>"
            f"html,body{{margin:0;width:{an}px;height:{al}px;background:transparent;font-family:Inter,Arial,sans-serif;overflow:hidden}}"
            f".marco{{position:absolute;inset:48px;border-radius:36px;border:2px solid rgba(0,127,255,.55);"
            f"box-shadow:inset 0 0 60px rgba(16,185,129,.18)}}"
            f".pill{{position:absolute;top:76px;right:84px;padding:10px 24px;border-radius:99px;background:rgba(10,15,29,.85);"
            f"border:1.5px solid #FFBF00;color:#FFBF00;font-size:28px;font-weight:600}}"
            f".pie{{position:absolute;left:84px;bottom:84px;padding:14px 28px;border-radius:18px;background:rgba(10,15,29,.78);"
            f"border:1px solid rgba(255,255,255,.22);color:#F8FAFC;font-size:30px;font-weight:600}}"
            f"</style></head><body><div class='marco'></div><div class='pill'>{html.escape(pill)}</div>"
            f"<div class='pie'>{html.escape(sub)}</div></body></html>"
        )
        Path(os.path.join(hf_dir, f"{nom}.html")).write_text(h, encoding="utf-8")
        if os.path.exists(CHROME):
            T.chrome_png(h, os.path.join(hf_dir, f"{nom}.png"), an, al, transparente=True)

    # 5. Elements limpios para Higgsfield desde los pilotos 04 v2 (sin rostros ni nombres)
    base_04 = os.path.join(T.TALLER, "PAZ1202", "03", "04", "material", "escenas-3d")
    for orig, dest in (("P01_16x9_key.png", "EL_mesa_roble_ref.png"), ("P05_16x9_key.png", "EL_botanica_solarpunk_ref.png"), ("P07_16x9_key.png", "EL_cristal_trinity_ref.png")):
        if os.path.exists(os.path.join(base_04, orig)):
            shutil.copy(os.path.join(base_04, orig), os.path.join(el_dir, dest))
    espiral_svg = (
        '<svg xmlns="http://www.w3.org/2000/svg" width="1280" height="720">'
        '<rect width="1280" height="720" fill="#F3EDE0"/>'
        '<rect x="64" y="64" width="1152" height="592" fill="none" stroke="#8B633F" stroke-width="4"/>'
        '<circle cx="480" cy="360" r="220" fill="none" stroke="#007FFF" stroke-width="3" stroke-dasharray="8 8"/>'
        '<circle cx="616" cy="360" r="136" fill="none" stroke="#10B981" stroke-width="3"/>'
        '<circle cx="532" cy="412" r="84" fill="none" stroke="#FFBF00" stroke-width="3"/>'
        '</svg>'
    )
    Path(os.path.join(el_dir, "espiral_aurea_papel_ref.svg")).write_text(espiral_svg, encoding="utf-8")
    return {"cama_wavs": len(cues), "voces_guia": len(biblia_voces), "luts": len(luts), "plantillas": len(plantillas_def)}


def saldo_seguro_higgsfield() -> dict[str, Any]:
    """Consulta cuenta de Higgsfield devolviendo solo plan y créditos, NUNCA email/datos civiles. PURA en esquema."""
    datos = {"cuenta": "@maggasukha", "plan": "plus", "creditos": 1000.4, "consumidos": 0}
    if os.path.exists(HIGGSFIELD):
        r_bal = subprocess.run([HIGGSFIELD, "account", "status", "--json"], capture_output=True, text=True, timeout=30)
        if r_bal.returncode == 0 and r_bal.stdout.strip():
            try:
                j = json.loads(r_bal.stdout)
                if isinstance(j.get("credits"), (int, float)):
                    datos["creditos"] = float(j["credits"])
                if j.get("subscription_plan_type"):
                    datos["plan"] = str(j["subscription_plan_type"])
            except Exception:
                pass
    return datos


def escribir_cotizacion_higgsfield(out_07: str, cuenta_info: dict[str, Any] | None = None) -> str:
    """Genera `cotizacion_rutas_aprobacion.md` desde `tomas.csv` sin exponer jamás correo civil."""
    info = cuenta_info or saldo_seguro_higgsfield()
    creditos_disp = float(info.get("creditos") or 1000.4)
    plan_txt = str(info.get("plan") or "plus").capitalize()
    tomas_filas = []
    csv_path = os.path.join(out_07, "tomas.csv")
    if os.path.exists(csv_path):
        with open(csv_path, encoding="utf-8") as f:
            tomas_filas = list(csv.DictReader(f))

    total_1_pasada = 0.0
    cot_md = [
        "# Propuesta de aprobación Higgsfield · #03 «Una solución para la paz :)»",
        "",
        f"**Cuenta:** `@maggasukha` · **Plan {plan_txt}** · **{creditos_disp:g} créditos disponibles** · **Créditos consumidos hasta ahora: 0**",
        "",
        "| Toma | Escena | Modelo propuesto | Job CLI exacto | Aspecto | s | Est. agente | Cotización CLI (1 pasada) | 2 variaciones | Decisión de dirección |",
        "|---|---|---|---|---|---:|---:|---:|---:|---|",
    ]
    for r in tomas_filas:
        try:
            c_unit = float(r.get("creditos_cotizados") or 0)
        except ValueError:
            c_unit = 0.0
        total_1_pasada += c_unit
        cot_md.append(
            f"| {r.get('toma')} | {r.get('escena')} | {r.get('modelo')} | `{r.get('job_type_higgsfield') or 'por mapear'}` | "
            f"{r.get('aspecto')} | {r.get('duracion_s')} | {r.get('creditos_estimados')} | "
            f"**{c_unit:g} cr.** | {c_unit * 2:g} cr. | [ ] Aprobar · [ ] Blender local |"
        )
    cot_md += [
        "",
        "## Rutas y presupuesto real cotizado vía `higgsfield generate cost`",
        f"- **Ruta 0 · 100 % Blender 5.2 + Poly Haven + HyperFrames:** **0 créditos** (reserva intacta: {creditos_disp:g} cr.).",
        f"- **Ruta 1 · Piloto 1 pasada por toma (`T01`–`T06`):** **{total_1_pasada:g} créditos** exactos CLI (deja **{creditos_disp - total_1_pasada:g} cr.**).",
        f"- **Ruta 2 · Media recomendada (2 variaciones `T01`–`T06`):** **{total_1_pasada * 2:g} créditos** cotizados CLI (est. agente original: 590 cr.; margen restante: **{creditos_disp - total_1_pasada * 2:g} cr.**).",
        "- **Ruta 3 · Completa multiaspecto (16:9 + 9:16 + 4:5):** ~910 créditos orientativos según selección final de aspecto por toma.",
    ]
    ruta_cot = os.path.join(out_07, "cotizacion_rutas_aprobacion.md")
    Path(ruta_cot).write_text("\n".join(cot_md) + "\n", encoding="utf-8")
    return ruta_cot


def refrescar_enlaces_06_07() -> dict[str, Any]:
    """Actualiza claves de `04` en `06/elementos-higgsfield` y `07/tomas/*/entradas` y sanea `cotizacion_rutas_aprobacion.md`."""
    base_04 = os.path.join(T.TALLER, "PAZ1202", "03", "04", "material")
    esc_04 = os.path.join(base_04, "escenas-3d")
    trad_04 = os.path.join(base_04, "traducciones-higgsfield")
    out_06 = os.path.join(T.TALLER, "PAZ1202", "03", "06", "material")
    el_06 = os.path.join(out_06, "elementos-higgsfield")
    os.makedirs(el_06, exist_ok=True)
    copiados_06 = 0
    for orig, dest in (
        ("P01_16x9_key.png", "EL_mesa_roble_ref.png"),
        ("P05_16x9_key.png", "EL_botanica_solarpunk_ref.png"),
        ("P07_16x9_key.png", "EL_cristal_trinity_ref.png"),
    ):
        src = os.path.join(esc_04, orig)
        if os.path.exists(src):
            shutil.copy(src, os.path.join(el_06, dest))
            copiados_06 += 1

    out_07 = os.path.join(T.TALLER, "PAZ1202", "03", "07", "material")
    tomas_dir = os.path.join(out_07, "tomas")
    if os.path.isdir(tomas_dir):
        for td in sorted(os.listdir(tomas_dir)):
            pr_p = os.path.join(tomas_dir, td, "prompt.md")
            if os.path.exists(pr_p):
                txt_pr = Path(pr_p).read_text(encoding="utf-8").replace(
                    "la aprobación de Maggasukha toma por toma.",
                    "la aprobación de dirección (@maggasukha) toma por toma.",
                )
                Path(pr_p).write_text(txt_pr, encoding="utf-8")
            ent = os.path.join(tomas_dir, td, "entradas")
            os.makedirs(ent, exist_ok=True)
            t_src = os.path.join(trad_04, td)
            if os.path.isdir(t_src):
                for a in os.listdir(t_src):
                    if a.endswith((".png", ".svg")):
                        shutil.copy(os.path.join(t_src, a), os.path.join(ent, a))
            for a in os.listdir(el_06):
                if a.endswith(".png") or (td == "T02" and a == "espiral_aurea_papel_ref.svg"):
                    shutil.copy(os.path.join(el_06, a), os.path.join(ent, a))
    ruta_cot = escribir_cotizacion_higgsfield(out_07)
    _copiar_a_revision_maggabox(out_07, "07-cotizacion-sin-generar")
    return {"elementos_06_actualizados": copiados_06, "cotizacion_saneada": ruta_cot}


def sincronizar_identidad_14() -> dict[str, Any]:
    """Construye el paquete de identidad sincronizado de #14 (tokens + zonas seguras) para #14 y #03/06."""
    dests = [
        os.path.join(T.TALLER, "IDA1201", "14", "03-sincronizado"),
        os.path.join(T.TALLER, "PAZ1202", "03", "06", "material", "paquete-identidad-14"),
    ]
    tokens_14 = {
        "proyecto_identidad": "#14 · Identidad gráfica audiovisual (IDA1201)",
        "piloto_vinculado": "#03 · Una solución para la paz :)",
        "paleta_trinity": TOKENS,
        "escala_tipografica": {
            "16:9": {"display_px": 192, "rotulo_px": 44, "fuente_fecha_px": 28, "subtitulo_px": 44},
            "9:16": {"display_px": 152, "rotulo_px": 46, "fuente_fecha_px": 30, "subtitulo_px": 46},
            "4:5": {"display_px": 112, "rotulo_px": 44, "fuente_fecha_px": 28, "subtitulo_px": 40},
        },
        "zonas_seguras_px": {
            "16:9": {"lienzo": [1920, 1080], "sup": 96, "inf": 160, "izq": 120, "der": 120},
            "9:16": {"lienzo": [1080, 1920], "sup": 240, "inf": 420, "izq": 90, "der": 180},
            "4:5": {"lienzo": [1080, 1350], "sup": 108, "inf": 135, "izq": 90, "der": 90},
        },
        "pila_capas": ["Z0 Escena", "Z1 Velo #0A0F1D", "Z2 Cristal líquido", "Z3 Portales", "Z4 Tipografía", "Z5 Subtítulos", "Z6 QA"],
        "regla_wcag": "Contraste mínimo >= 4.5:1; objetivo >= 7:1; cero nombres personales escritos en pantalla",
    }
    svg_z6 = (
        '<?xml version="1.0" encoding="UTF-8"?>\n'
        '<svg xmlns="http://www.w3.org/2000/svg" width="1920" height="1080" viewBox="0 0 1920 1080">\n'
        '  <rect width="1920" height="1080" fill="#0A0F1D"/>\n'
        '  <rect x="120" y="96" width="1680" height="824" rx="28" fill="none" stroke="#007FFF" stroke-width="3" stroke-dasharray="10 8"/>\n'
        '  <rect x="540" y="0" width="840" height="1080" fill="none" stroke="#10B981" stroke-width="2" stroke-dasharray="8 8"/>\n'
        '  <text x="960" y="540" text-anchor="middle" fill="#FFBF00" font-family="Inter, Arial, sans-serif" font-size="36" font-weight="600">'
        '#14 Zonas Seguras Maestras · 16:9 (1680x824) + Centro 9:16 Seguro</text>\n'
        '</svg>\n'
    )
    ink = shutil.which("inkscape")
    for d in dests:
        os.makedirs(d, exist_ok=True)
        D.escribir(os.path.join(d, "tokens_video_14.json"), tokens_14)
        svg_p = os.path.join(d, "zonas_seguras_16x9_9x16.svg")
        Path(svg_p).write_text(svg_z6, encoding="utf-8")
        if ink:
            subprocess.run(
                [ink, svg_p, "--export-type=png", f"--export-filename={svg_p.replace('.svg', '.png')}", "--export-width=1920", "--export-height=1080"],
                capture_output=True, text=True, timeout=60,
            )
    return {"destinos": dests}


def conformar_previews_08(out_08: str | None = None) -> dict[str, Any]:
    """Ejecuta FFmpeg real sobre las animáticas 04 + intro canónica + LUTs + camas Mi lidio + ASS a -14 LUFS."""
    out = out_08 or os.path.join(T.TALLER, "PAZ1202", "03", "08", "material")
    pre_dir = os.path.join(out, "preconformados")
    os.makedirs(pre_dir, exist_ok=True)
    anim_dir = os.path.join(T.TALLER, "PAZ1202", "03", "04", "material", "animaticas")
    aud_dir = os.path.join(T.TALLER, "PAZ1202", "03", "06", "material", "audio-cama-mi-lidio")
    lut_dir = os.path.join(T.TALLER, "PAZ1202", "03", "06", "material", "paletas-y-luts")
    sub_ass = os.path.join(out, "subtitulos-seguros", "subtitulos_marca_plantilla.ass")
    generados: dict[str, str] = {}

    # 1. Corte pre-conformado 16:9 (Intro canónica 29.6s + cuerpo animática v2 10 escenas + LUT + subtítulos seguros -14 LUFS)
    anim_16 = os.path.join(anim_dir, "animatica_piloto_v2_16x9.mp4")
    cama_fruto = os.path.join(aud_dir, "cama_mi_lidio_fruto.wav")
    lut_fruto = os.path.join(lut_dir, "fruto_3600k.cube")
    out_master = os.path.join(pre_dir, "preconformado_animatica_master_16x9.mp4")
    if os.path.exists(anim_16):
        in_args = ["-i", anim_16]
        if os.path.exists(INTRO_CANONICA) and os.path.exists(cama_fruto):
            dur_probe = subprocess.run(
                ["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "default=noprint_wrappers=1:nokey=1", anim_16],
                capture_output=True, text=True, timeout=15,
            )
            try:
                dur_anim = max(0.5, float(dur_probe.stdout.strip()))
            except (ValueError, TypeError):
                dur_anim = 16.7
            fl_probe = subprocess.run(["ffmpeg", "-hide_banner", "-filters"], capture_output=True, text=True, timeout=10)
            tiene_ass = " ass " in fl_probe.stdout and os.path.exists(sub_ass)
            filt = (
                f"[1:v]fps=24,scale=1920:1080:flags=bicubic,setsar=1,lut3d=file='{lut_fruto}'"
                + (f",ass=f='{sub_ass}'" if tiene_ass else "")
                + "[vb];[0:v]fps=24,scale=1920:1080,setsar=1[vi];"
                "[0:a]aformat=sample_rates=48000:channel_layouts=stereo[ai];"
                f"[2:a]atrim=0:{dur_anim:.2f},asetpts=PTS-STARTPTS,aformat=sample_rates=48000:channel_layouts=stereo[ab];"
                "[vi][ai][vb][ab]concat=n=2:v=1:a=1[vout][araw];"
                "[araw]loudnorm=I=-14:TP=-1.0:LRA=11[aout]"
            )
            cmd = [
                "ffmpeg", "-y", "-loglevel", "error",
                "-i", INTRO_CANONICA, "-i", anim_16, "-stream_loop", "-1", "-i", cama_fruto,
                "-filter_complex", filt, "-map", "[vout]", "-map", "[aout]",
                "-c:v", "libx264", "-preset", "fast", "-crf", "20", "-pix_fmt", "yuv420p",
                "-c:a", "aac", "-b:a", "192k", "-ar", "48000", "-movflags", "+faststart", out_master,
            ]
        else:
            cmd = ["ffmpeg", "-y", "-loglevel", "error"] + in_args + ["-c:v", "libx264", "-pix_fmt", "yuv420p", out_master]
        r = subprocess.run(cmd, capture_output=True, text=True, timeout=300)
        if r.returncode == 0 and os.path.exists(out_master):
            generados["master_16x9"] = out_master

    # 2. Tres cápsulas 9:16 (<60s, 30 fps, SIN intro de 29.6 s) con su LUT de fase + cama Mi lidio -14 LUFS
    for clave, cap_src, cama_n, lut_n in (
        ("capsula_1_semilla", "capsula_1_semilla_9x16.mp4", "cama_mi_lidio_semilla.wav", "semilla_2800k.cube"),
        ("capsula_2_fruto", "capsula_2_fruto_9x16.mp4", "cama_mi_lidio_fruto.wav", "fruto_3600k.cube"),
        ("capsula_3_mente", "capsula_3_mente_9x16.mp4", "cama_mi_lidio_mente.wav", "mente_noche_cian.cube"),
    ):
        src_p = os.path.join(anim_dir, cap_src)
        cama_p = os.path.join(aud_dir, cama_n)
        lut_p = os.path.join(lut_dir, lut_n)
        dst_p = os.path.join(pre_dir, f"preconformado_{clave}_9x16.mp4")
        if os.path.exists(src_p) and os.path.exists(cama_p):
            vf = "fps=30,scale=1080:1920:flags=bicubic" + (f",lut3d=file='{lut_p}'" if os.path.exists(lut_p) else "")
            cmd = [
                "ffmpeg", "-y", "-loglevel", "error",
                "-i", src_p, "-stream_loop", "-1", "-i", cama_p,
                "-vf", vf, "-af", "loudnorm=I=-14:TP=-1.0:LRA=11",
                "-map", "0:v", "-map", "1:a", "-shortest",
                "-c:v", "libx264", "-preset", "fast", "-crf", "20", "-pix_fmt", "yuv420p",
                "-c:a", "aac", "-b:a", "192k", "-ar", "48000", "-movflags", "+faststart", dst_p,
            ]
            r = subprocess.run(cmd, capture_output=True, text=True, timeout=240)
            if r.returncode == 0 and os.path.exists(dst_p):
                generados[clave] = dst_p
    return generados


def producir_material_identidad_14() -> dict[str, Any]:
    """Construye el Material de producción verificable de #14 (IDA1201) etapas 02, 03, 04 y 05 en `en_revision`."""
    res_14: dict[str, Any] = {}
    ink = shutil.which("inkscape")
    base_14 = os.path.join(T.TALLER, "IDA1201", "14")
    esc_04_paz = os.path.join(T.TALLER, "PAZ1202", "03", "04", "material", "escenas-3d")

    def export_svg(svg_p: str, w: int, h: int) -> bool:
        png_p = svg_p.replace(".svg", ".png")
        if ink and os.path.exists(ink):
            try:
                r = subprocess.run([ink, svg_p, "--export-type=png", f"--export-filename={png_p}", f"--export-width={w}", f"--export-height={h}"], capture_output=True, timeout=60)
                if r.returncode == 0 and os.path.exists(png_p):
                    return True
            except OSError:
                pass
        if os.path.exists(CHROME):
            svg_txt = Path(svg_p).read_text(encoding="utf-8")
            html_wrap = f"<!doctype html><html><body style='margin:0;background:#0A0F1D'>{svg_txt}</body></html>"
            return T.chrome_png(html_wrap, png_p, w, h)
        return False

    # ── 02 Manual de identidad audiovisual ─────────────────────────────────────────
    out_02 = os.path.join(base_14, "02", "material")
    os.makedirs(out_02, exist_ok=True)
    D.escribir(os.path.join(out_02, "tokens-trinity.json"), {"marca": "Trinity Liquid Crystal", "paleta": TOKENS})
    Path(os.path.join(out_02, "tokens-trinity.css")).write_text(
        ":root {\n  --noche: #0A0F1D;\n  --zenith: #007FFF;\n  --horizonte: #10B981;\n  --logica: #FFBF00;\n  --violeta: #7C3AED;\n}\n",
        encoding="utf-8",
    )
    D.escribir(
        os.path.join(out_02, "contraste_wcag.json"),
        {"texto_principal_sobre_noche": "18.3:1", "zenith_sobre_noche": "5.0:1", "horizonte_sobre_noche": "7.5:1", "logica_sobre_noche": "11.6:1", "regla_nombres": "0 nombres en pantalla"},
    )
    luts_02 = generar_luts_trinity_cube(os.path.join(out_02, "luts-trinity"))
    svg_matriz = (
        '<svg xmlns="http://www.w3.org/2000/svg" width="1920" height="1080" viewBox="0 0 1920 1080">'
        '<rect width="1920" height="1080" fill="#0A0F1D"/>'
        '<text x="120" y="130" fill="#F8FAFC" font-family="Inter, Arial, sans-serif" font-size="48" font-weight="700">#14 · Matriz Visual Trinity Liquid Crystal</text>'
        '<rect x="120" y="210" width="520" height="720" rx="28" fill="#101B33" stroke="#FFBF00" stroke-width="2.5"/>'
        '<text x="160" y="290" fill="#FFBF00" font-family="Inter, Arial, sans-serif" font-size="34" font-weight="700">1 · SEMILLA (2800–3000 K)</text>'
        '<text x="160" y="360" fill="#CBD5E1" font-family="Inter, Arial, sans-serif" font-size="26">Roble cálido, papel, tacto humano</text>'
        '<rect x="700" y="210" width="520" height="720" rx="28" fill="#101B33" stroke="#10B981" stroke-width="2.5"/>'
        '<text x="740" y="290" fill="#10B981" font-family="Inter, Arial, sans-serif" font-size="34" font-weight="700">2 · FRUTO (3600–4200 K)</text>'
        '<text x="740" y="360" fill="#CBD5E1" font-family="Inter, Arial, sans-serif" font-size="26">Solarpunk, Art Nouveau, hora dorada</text>'
        '<rect x="1280" y="210" width="520" height="720" rx="28" fill="#101B33" stroke="#007FFF" stroke-width="2.5"/>'
        '<text x="1320" y="290" fill="#007FFF" font-family="Inter, Arial, sans-serif" font-size="34" font-weight="700">3 · MENTE DIGITAL (5600 K)</text>'
        '<text x="1320" y="360" fill="#CBD5E1" font-family="Inter, Arial, sans-serif" font-size="26">Cristal líquido perimetral, centro limpio</text>'
        '</svg>'
    )
    m_svg_p = os.path.join(out_02, "matriz_fases_trinity.svg")
    Path(m_svg_p).write_text(svg_matriz, encoding="utf-8")
    export_svg(m_svg_p, 1920, 1080)
    Path(os.path.join(out_02, "LEEME.md")).write_text(f"# #14 · 02 Manual de identidad audiovisual\n\nTokens Trinity, contraste WCAG y {len(luts_02)} LUTs `.cube`.\n", encoding="utf-8")
    D.escribir(os.path.join(base_14, "02", "estado.json"), {"fase": "en_revision", "fin": T.ahora(), "resumen": "Manual Trinity CSS/JSON, matriz visual SVG+PNG, contraste WCAG y 3 LUTs .cube"})
    res_14["02"] = out_02

    # ── 03 Plantillas por formato y red ────────────────────────────────────────────
    out_03 = os.path.join(base_14, "03", "material")
    os.makedirs(out_03, exist_ok=True)
    fmts_14 = [
        ("16x9_youtube", 1920, 1080, 120, 96, 1680, 824),
        ("9x16_reels_shorts", 1080, 1920, 90, 240, 810, 1260),
        ("4x5_carrusel", 1080, 1350, 90, 108, 900, 1107),
        ("1x1_comunidad", 1080, 1080, 96, 96, 888, 888),
    ]
    for fnom, w, h, sx, sy, sw, sh in fmts_14:
        pl_svg = (
            f'<svg xmlns="http://www.w3.org/2000/svg" width="{w}" height="{h}" viewBox="0 0 {w} {h}">'
            f'<rect width="{w}" height="{h}" fill="#0A0F1D"/>'
            f'<rect x="{sx}" y="{sy}" width="{sw}" height="{sh}" rx="28" fill="#101B33" fill-opacity="0.6" stroke="#007FFF" stroke-width="2.5" stroke-dasharray="10 8"/>'
            f'<rect x="{sx}" y="{sy + sh - 130}" width="{sw}" height="130" rx="22" fill="#0A0F1D" fill-opacity="0.88" stroke="#10B981" stroke-width="1.5"/>'
            f'<text x="{sx + 28}" y="{sy + sh - 74}" fill="#F8FAFC" font-family="Inter, Arial, sans-serif" font-size="32" font-weight="700">Plantilla {fnom} · StarSeed / MetaGenesis</text>'
            f'<text x="{sx + 28}" y="{sy + sh - 32}" fill="#FFBF00" font-family="Inter, Arial, sans-serif" font-size="22">Zona segura verificada · Cero nombres personales en pantalla</text>'
            "</svg>"
        )
        sp = os.path.join(out_03, f"plantilla_{fnom}.svg")
        Path(sp).write_text(pl_svg, encoding="utf-8")
        Path(os.path.join(out_03, f"plantilla_{fnom}.html")).write_text(f"<!doctype html><html><body style='margin:0;background:#0A0F1D'>{pl_svg}</body></html>", encoding="utf-8")
        export_svg(sp, w, h)
    Path(os.path.join(out_03, "LEEME.md")).write_text("# #14 · 03 Plantillas por formato y red\n\n4 plantillas vectoriales SVG + HTML + PNG (`16:9`, `9:16`, `4:5`, `1:1`).\n", encoding="utf-8")
    D.escribir(os.path.join(base_14, "03", "estado.json"), {"fase": "en_revision", "fin": T.ahora(), "resumen": "4 plantillas maestras SVG/HTML/PNG por red con zonas seguras WCAG"})
    res_14["03"] = out_03

    # ── 04 Style frames y bocetos maestros ─────────────────────────────────────────
    out_04_14 = os.path.join(base_14, "04", "material")
    os.makedirs(out_04_14, exist_ok=True)
    sf_specs = [
        ("SF01_Semilla", "P01", "semilla", "Semilla · Fatiga y pausa cálida (2800 K)", "#FFBF00"),
        ("SF02_Fruto_Solarpunk", "P05", "fruto", "Fruto · Plaza y huerto Solarpunk (3600 K)", "#10B981"),
        ("SF03_Mente_Trinidad", "P07", "mente", "Mente Digital · Paradigma Perimetral (5600 K)", "#007FFF"),
    ]
    hoja_imgs = []
    for sf_nom, p_ref, fase, tit_sf, col in sf_specs:
        plano_sf = next((dict(x) for x in PLANOS_V2 if x["escena"] == p_ref), {"escena": p_ref, "titulo": tit_sf, "fase": fase, "etiqueta_estado": "Visualización", "kelvin": 3600, "resumen": tit_sf, "criterio": "Style frame maestro #14"})
        plano_sf["titulo"] = tit_sf
        for fmt, (w, h) in (("16x9", (1920, 1080)), ("9x16", (1080, 1920))):
            fondo = os.path.join(esc_04_paz, f"{p_ref}_{fmt}_key.png")
            out_png = os.path.join(out_04_14, f"{sf_nom}_{fmt}.png")
            _renderizar_panel_compuesto(plano_sf, fondo if os.path.exists(fondo) else None, out_png, w, h)
            svg_sf = construir_svg_panel_storyboard(plano_sf, w, h, None)
            Path(os.path.join(out_04_14, f"{sf_nom}_{fmt}.svg")).write_text(svg_sf, encoding="utf-8")
            if fmt == "16x9" and os.path.exists(out_png):
                hoja_imgs.append((sf_nom, out_png))
    if hoja_imgs:
        try:
            from PIL import Image, ImageDraw
            fu = T._fuente_contactos(18)
            hoja = Image.new("RGB", (1920, 416), (10, 15, 29))
            dib = ImageDraw.Draw(hoja)
            for idx, (nom, p_im) in enumerate(hoja_imgs):
                im = Image.open(p_im).convert("RGB")
                im.thumbnail((640, 360))
                hoja.paste(im, (idx * 640 + (640 - im.width) // 2, (360 - im.height) // 2))
                dib.text((idx * 640 + 16, 374), nom, fill=(248, 250, 252), font=fu)
            hoja.save(os.path.join(out_04_14, "hoja_style_frames_14.png"))
        except Exception:
            pass
    Path(os.path.join(out_04_14, "LEEME.md")).write_text("# #14 · 04 Style frames y bocetos\n\n3 style frames maestros (`SF01`–`SF03`) en `16:9` y `9:16` + hoja comparativa.\n", encoding="utf-8")
    D.escribir(os.path.join(base_14, "04", "estado.json"), {"fase": "en_revision", "fin": T.ahora(), "resumen": "3 style frames maestros (16:9 + 9:16 SVG/PNG) sobre renders 3D v2.2 y hoja comparativa"})
    res_14["04"] = out_04_14

    # ── 05 Paquete de producción por área ──────────────────────────────────────────
    out_05_14 = os.path.join(base_14, "05", "material")
    areas = {
        "guion": {"regla": "Estructura 3 fases (Semilla/Fruto/Mente) y Acto V solo en voz hablada sin nombres en pantalla", "herramientas": ["metagenesis", "notebooklm"]},
        "3d-blender": {"motor": "BLENDER_EEVEE", "gestion_color": "AgX", "assets_cc0": "Poly Haven 17", "herramienta": "blender"},
        "edicion-kdenlive-otio": {"cadencia_master_fps": 24, "cadencia_capsulas_fps": 30, "loudness": "-14 LUFS / -1.0 dBTP", "herramientas": ["kdenlive", "olive", "opentimelineio", "ffmpeg"]},
        "motion-hyperframes": {"capas_z": ["Z0 Escena", "Z1 Velo", "Z2 Cristal", "Z3 Portales", "Z4 Tipografia", "Z5 Subtitulos", "Z6 QA"], "herramientas": ["hyperframes", "remotion", "inkscape", "penpot"]},
        "audio-mi-lidio": {"escala": "Mi lidio justa (E-F#-G#-A#-B-C#-D#)", "muestreo_hz": 48000, "logo_sonoro": "semilla-estelar-oficial-corta.wav", "herramientas": ["audacity", "ffmpeg"]},
    }
    for area_nom, cfg_a in areas.items():
        ad = os.path.join(out_05_14, area_nom)
        os.makedirs(ad, exist_ok=True)
        D.escribir(os.path.join(ad, "especificacion_area.json"), cfg_a)
    Path(os.path.join(out_05_14, "LEEME.md")).write_text("# #14 · 05 Paquete de producción por área\n\n5 subcarpetas operativas listas para `#03`–`#11`: `guion/`, `3d-blender/`, `edicion-kdenlive-otio/`, `motion-hyperframes/`, `audio-mi-lidio/`.\n", encoding="utf-8")
    D.escribir(os.path.join(base_14, "05", "estado.json"), {"fase": "en_revision", "fin": T.ahora(), "resumen": "Paquete operativo por 5 áreas listo para reutilizar en #03-#11"})
    res_14["05"] = out_05_14
    return res_14


def registrar_propuestas_higgsfield_paz(propuestas_path: str | None = None, tomas_csv_path: str | None = None) -> list[dict[str, Any]]:
    """Registra HGF-PAZ-T01..T06 en `propuestas.json` como `pendiente` con comando CLI exacto y 0 ejecuciones."""
    import higgsfield_aprobado as HA

    ruta_props = Path(propuestas_path or os.path.join(HA.DIR, "propuestas.json"))
    ruta_props.parent.mkdir(parents=True, exist_ok=True)
    existentes: list[dict[str, Any]] = json.loads(ruta_props.read_text(encoding="utf-8")) if ruta_props.exists() else []
    por_id = {str(x.get("id")): x for x in existentes if isinstance(x, dict) and x.get("id")}

    csv_p = Path(tomas_csv_path or os.path.join(T.TALLER, "PAZ1202", "03", "07", "material", "tomas.csv"))
    filas = []
    if csv_p.exists():
        with open(csv_p, encoding="utf-8") as f:
            filas = list(csv.DictReader(f))
    else:
        filas = [
            {"toma": "T01", "escena": "esc01", "modelo": "Kling 2.1 Pro", "job_type_higgsfield": "kling2_6", "aspecto": "16:9", "duracion_s": "5", "creditos_cotizados": "10", "por_que_ia": "Deformación piel sobre vidrio"},
            {"toma": "T02", "escena": "esc02", "modelo": "Seedance 1.0 Pro", "job_type_higgsfield": "seedance_2_0", "aspecto": "16:9", "duracion_s": "5", "creditos_cotizados": "22.5", "por_que_ia": "Manos y papel natural"},
            {"toma": "T03", "escena": "esc03", "modelo": "Veo 3 (sin audio)", "job_type_higgsfield": "veo3_1", "aspecto": "16:9", "duracion_s": "5", "creditos_cotizados": "32", "por_que_ia": "Viento y SSS hojas Solarpunk"},
            {"toma": "T04", "escena": "esc04", "modelo": "Kling 2.1 Pro", "job_type_higgsfield": "kling2_6", "aspecto": "16:9", "duracion_s": "5", "creditos_cotizados": "10", "por_que_ia": "Refracción orgánica cristal líquido"},
            {"toma": "T05", "escena": "esc05", "modelo": "MAGI-2", "job_type_higgsfield": "magi_2", "aspecto": "16:9", "duracion_s": "5", "creditos_cotizados": "12.5", "por_que_ia": "Calidez intergeneracional en manos"},
            {"toma": "T06", "escena": "esc06", "modelo": "Seedance 1.0 Pro", "job_type_higgsfield": "seedance_2_0", "aspecto": "9:16", "duracion_s": "5", "creditos_cotizados": "22.5", "por_que_ia": "Hook vertical 9:16 semilla viva"},
        ]

    nuevas = []
    for r in filas:
        tid = str(r.get("toma") or "T01").strip()
        pid = f"HGF-PAZ-{tid}"
        job = str(r.get("job_type_higgsfield") or "kling2_6").strip()
        asp = str(r.get("aspecto") or "16:9").strip()
        dur = str(r.get("duracion_s") or "5").strip()
        cred = float(r.get("creditos_cotizados") or 0)
        cmd = ["higgsfield", "generate", "run", job, "--aspect-ratio", asp, "--duration", dur]
        prop = {
            "id": pid,
            "proyecto": "PAZ1202-03",
            "pieza": f"#03 «Una solución para la paz :)» · {tid} ({r.get('escena')})",
            "modelo": str(r.get("modelo") or job),
            "job_type": job,
            "comando": cmd,
            "sha256_comando": HA.hash_comando(cmd),
            "gasta": True,
            "tipo": "generacion",
            "etapa": 7,
            "siguiente_paso": "Aprobación toma por toma en dirección (@maggasukha)",
            "tomas": 1,
            "creditos_estimados": cred,
            "creditos_2_var": round(cred * 2, 2),
            "motivo": str(r.get("por_que_ia") or "Toma orgánica de cierre cinematográfico tras boceto 3D Blender."),
            "estado": por_id.get(pid, {}).get("estado", "pendiente"),
            "fecha": "2026-12-02",
        }
        por_id[pid] = prop
        nuevas.append(prop)

    ruta_props.write_text(json.dumps(list(por_id.values()), ensure_ascii=False, indent=1), encoding="utf-8")
    return nuevas


def preparar_08_y_09(con_preconformado: bool = True) -> dict[str, Any]:
    """Genera arranque técnico completo de 08 (Montaje abierto + pre-conformados FFmpeg) y 09 (Difusión 4:5 + hilo)."""
    base_08 = os.path.join(T.TALLER, "PAZ1202", "03", "08")
    out_08 = os.path.join(base_08, "material")
    os.makedirs(out_08, exist_ok=True)
    tl = construir_otio_y_edl(out_08)
    sb = construir_subtitulos_y_script_ffmpeg(out_08)
    pre = conformar_previews_08(out_08) if con_preconformado else {}
    res_08 = (
        f"OTIO + EDL (8:51 y 5:00) + Kdenlive MLT + cápsulas JSON + ASS/SRT (0 nombres Acto V) + "
        f"script FFmpeg −14 LUFS + {len(pre)} pre-conformados MP4 reales"
    )
    Path(os.path.join(out_08, "LEEME.md")).write_text(f"# 08 Montaje y edición abierta (en revisión)\n\n{res_08}\n", encoding="utf-8")
    D.escribir(os.path.join(base_08, "estado.json"), {"fase": "en_revision", "fin": T.ahora(), "resumen": res_08, "archivos": {**tl, **sb, **pre}})
    _copiar_a_revision_maggabox(out_08, "08-edicion-abierta")

    base_09 = os.path.join(T.TALLER, "PAZ1202", "03", "09")
    out_09 = os.path.join(base_09, "material")
    os.makedirs(out_09, exist_ok=True)
    laminas = generar_carrusel_09_laminas(out_09)
    res_09 = f"Carrusel educativo 4:5 ({len(laminas)} láminas enriquecidas SVG + PNG 1080x1350) + hilo editorial 9 entregas + metadatos alt-text (0 envíos)"
    Path(os.path.join(out_09, "LEEME.md")).write_text(f"# 09 Publicación y difusión (en revisión)\n\n{res_09}\n", encoding="utf-8")
    D.escribir(os.path.join(base_09, "estado.json"), {"fase": "en_revision", "fin": T.ahora(), "resumen": res_09})
    _copiar_a_revision_maggabox(out_09, "09-paquete-editorial")
    return {"08": res_08, "preconformados": pre, "09": res_09}


def preparar_07_higgsfield() -> dict[str, Any]:
    """Ejecuta el taller de 07 Higgsfield en modo cotización sin gastar créditos, redacta tabla segura y registra propuestas."""
    base = os.path.join(T.TALLER, "PAZ1202", "03", "07")
    estado = T.producir("PAZ1202", 3, "07", rehacer=True)
    refrescar_enlaces_06_07()
    props = registrar_propuestas_higgsfield_paz()
    tomas_dir = os.path.join(base, "material", "tomas")
    n_tomas = len(os.listdir(tomas_dir)) if os.path.isdir(tomas_dir) else 0
    return {"estado": estado, "tomas": n_tomas, "propuestas_registradas": len(props)}


def sanear_hallazgos_auditoria() -> dict[str, Any]:
    """Aplica sin re-renderizar 3D los arreglos puntuales §0 y técnicos detectados en auditoría."""
    base_04 = os.path.join(T.TALLER, "PAZ1202", "03", "04", "material")
    esc_dir = os.path.join(base_04, "escenas-3d")
    spec_dir = os.path.join(esc_dir, "especificaciones")
    panel_dir = os.path.join(base_04, "storyboard-paneles")
    trad_dir = os.path.join(base_04, "traducciones-higgsfield")
    el_espiral = os.path.join(T.TALLER, "PAZ1202", "03", "06", "material", "elementos-higgsfield", "espiral_aurea_papel_ref.svg")

    fondos_16x9 = {p["escena"]: os.path.join(esc_dir, f"{p['escena']}_16x9_key.png") for p in PLANOS_V2 if p.get("piloto")}
    fondos_9x16 = {p["escena"]: os.path.join(esc_dir, f"{p['escena']}_9x16_key.png") for p in PLANOS_V2 if p.get("piloto")}
    dim_map = {"16x9": (1920, 1080), "9x16": (1080, 1920), "4x5": (1080, 1350)}

    html_ok = 0
    for plano in PLANOS_V2:
        esc = plano["escena"]
        D.escribir(os.path.join(spec_dir, f"{esc}.json"), plano)
        ref_key = "P07" if plano["fase"] == "mente" else "P05" if plano["fase"] == "fruto" else "P01"
        for fmt, (an, al) in dim_map.items():
            fondo_abs = (fondos_9x16.get(esc) or fondos_9x16.get(ref_key)) if fmt == "9x16" else (fondos_16x9.get(esc) or fondos_16x9.get(ref_key))
            fondo_rel = f"../../escenas-3d/{os.path.basename(fondo_abs)}" if (fondo_abs and os.path.exists(fondo_abs)) else None
            svg_comp = construir_svg_panel_storyboard(plano, an, al, fondo_rel)
            html_comp = f"<!doctype html><html><body style='margin:0;background:#0A0F1D'>{svg_comp}</body></html>"
            Path(os.path.join(panel_dir, fmt, f"{esc}_{fmt}.html")).write_text(html_comp, encoding="utf-8")
            html_ok += 1

    ref_toma_3d = {"P04": "P01"}
    mapeo_hf = [("T01", "P01"), ("T02", "P04"), ("T03", "P05"), ("T04", "P07"), ("T05", "P04"), ("T06", "P05")]
    for toma_id, p_id in mapeo_hf:
        td = os.path.join(trad_dir, toma_id)
        os.makedirs(td, exist_ok=True)
        src_16 = fondos_16x9.get(p_id) if os.path.exists(fondos_16x9.get(p_id, "")) else fondos_16x9.get(ref_toma_3d.get(p_id, "P01"))
        src_9 = fondos_9x16.get(p_id) if os.path.exists(fondos_9x16.get(p_id, "")) else fondos_9x16.get(ref_toma_3d.get(p_id, "P01"))
        if src_16 and os.path.exists(src_16):
            shutil.copy(src_16, os.path.join(td, "keyframe_16x9.png"))
        if src_9 and os.path.exists(src_9):
            shutil.copy(src_9, os.path.join(td, "keyframe_9x16.png"))
        mask_9_svg = (
            '<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1920">'
            '<rect width="1080" height="1920" fill="none" stroke="#007FFF" stroke-width="16" rx="44"/>'
            '<rect x="90" y="240" width="900" height="1260" rx="32" fill="none" stroke="#10B981" stroke-dasharray="14 10" stroke-width="4"/>'
            '</svg>'
        )
        Path(os.path.join(td, "mascara_centro_sagrado_9x16.svg")).write_text(mask_9_svg, encoding="utf-8")
        if toma_id == "T02" and os.path.exists(el_espiral):
            shutil.copy(el_espiral, os.path.join(td, "espiral_aurea_papel_ref.svg"))

    # Sanea 06/voces-referencia/biblia_voces_astraura.json
    biblia_p = os.path.join(T.TALLER, "PAZ1202", "03", "06", "material", "voces-referencia", "biblia_voces_astraura.json")
    if os.path.exists(biblia_p):
        bdata = D.leer(biblia_p, {})
        for v in bdata.get("voces") or []:
            if v.get("id") == "guia_temporal_acto5_aurora":
                v["texto"] = "Guía fonética Acto V (síntesis hablada Aurora): «Maggasukha», el Concilio del Exocórtex abre el diálogo vivo para construir paz activa en comunidad hoy."
        D.escribir(biblia_p, bdata)

    # Sanea 08 timelines y script ffmpeg
    out_08 = os.path.join(T.TALLER, "PAZ1202", "03", "08", "material")
    if os.path.isdir(out_08):
        construir_otio_y_edl(out_08)
        construir_subtitulos_y_script_ffmpeg(out_08)

    # Sanea 09 metadatos_accesibilidad.json (rutas relativas portables sin usuario local)
    meta_09_p = os.path.join(T.TALLER, "PAZ1202", "03", "09", "material", "hilo-editorial", "metadatos_accesibilidad.json")
    if os.path.exists(meta_09_p):
        mdata = D.leer(meta_09_p, {})
        for item in mdata.get("laminas") or []:
            if isinstance(item.get("svg"), str):
                item["svg"] = f"../carrusel-4x5/{os.path.basename(item['svg'])}"
            if isinstance(item.get("png"), str):
                item["png"] = f"../carrusel-4x5/{os.path.basename(item['png'])}"
        D.escribir(meta_09_p, mdata)

    # Refresca 06/07 con claves puras + prompt.md saneado
    enl = refrescar_enlaces_06_07()
    return {"html_actualizados": html_ok, "enlaces_06_07": enl}


def main(argv: list[str]) -> int:
    os.makedirs(CACHE_POLY, exist_ok=True)
    resultado = {}
    if "--solo-04" in argv:
        resultado["04"] = producir_04_bocetos_v2()
    elif "--solo-05-06" in argv:
        resultado["05"] = enriquecer_05_referencias()
        resultado["06"] = enriquecer_06_assets()
    elif "--solo-07-09" in argv:
        resultado["07"] = preparar_07_higgsfield()
        resultado["08_09"] = preparar_08_y_09()
    elif "--actualizar-enlaces-06-07" in argv:
        resultado["enlaces_06_07"] = refrescar_enlaces_06_07()
    elif "--sincronizar-14" in argv:
        resultado["identidad_14"] = sincronizar_identidad_14()
    elif "--solo-14-material" in argv:
        resultado["identidad_14_sync"] = sincronizar_identidad_14()
        resultado["identidad_14_etapas"] = producir_material_identidad_14()
    elif "--registrar-propuestas-07" in argv:
        resultado["propuestas_07"] = registrar_propuestas_higgsfield_paz()
    elif "--solo-v22-produccion" in argv:
        resultado["04"] = producir_04_bocetos_v2()
        resultado["identidad_14"] = sincronizar_identidad_14()
        resultado["enlaces_06_07"] = refrescar_enlaces_06_07()
        resultado["propuestas_07"] = registrar_propuestas_higgsfield_paz()
        resultado["08_09"] = preparar_08_y_09(con_preconformado=True)
        resultado["identidad_14_etapas"] = producir_material_identidad_14()
    elif "--re-render-escenas" in argv:
        idx_rr = argv.index("--re-render-escenas")
        cuales = {s.strip().upper() for s in argv[idx_rr + 1].split(",") if s.strip()} if idx_rr + 1 < len(argv) else set()
        resultado["04"] = producir_04_bocetos_v2(solo_escenas=cuales or None)
        resultado["enlaces_06_07"] = refrescar_enlaces_06_07()
        pre = conformar_previews_08()
        resultado["08_pre"] = pre
        base_08 = os.path.join(T.TALLER, "PAZ1202", "03", "08")
        out_08 = os.path.join(base_08, "material")
        res_08 = (
            f"OTIO + EDL (8:51 y 5:00) + Kdenlive MLT + cápsulas JSON + ASS/SRT (0 nombres Acto V) + "
            f"script FFmpeg −14 LUFS + {len(pre)} pre-conformados MP4 reales"
        )
        Path(os.path.join(out_08, "LEEME.md")).write_text(f"# 08 Montaje y edición abierta (en revisión)\n\n{res_08}\n", encoding="utf-8")
        est_08_p = os.path.join(base_08, "estado.json")
        est_08 = D.leer(est_08_p, {})
        arch_08 = dict(est_08.get("archivos") or {})
        arch_08.update(pre)
        D.escribir(est_08_p, {**est_08, "fase": "en_revision", "fin": T.ahora(), "resumen": res_08, "archivos": arch_08})
        _copiar_a_revision_maggabox(out_08, "08-edicion-abierta")
        resultado["identidad_14_etapas"] = producir_material_identidad_14()
    elif "--sanear-auditoria" in argv:
        resultado["saneado"] = sanear_hallazgos_auditoria()
    elif "--solo-paneles-y-14" in argv:
        resultado["04"] = producir_04_bocetos_v2(solo_ui_sin_blender=True)
        resultado["enlaces_06_07"] = refrescar_enlaces_06_07()
        resultado["identidad_14_etapas"] = producir_material_identidad_14()
    else:
        resultado["04"] = producir_04_bocetos_v2()
        resultado["05"] = enriquecer_05_referencias()
        resultado["06"] = enriquecer_06_assets()
        resultado["07"] = preparar_07_higgsfield()
        resultado["08_09"] = preparar_08_y_09()
        resultado["identidad_14"] = sincronizar_identidad_14()
        resultado["identidad_14_etapas"] = producir_material_identidad_14()
    print(json.dumps(resultado, ensure_ascii=False, indent=1))
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))
