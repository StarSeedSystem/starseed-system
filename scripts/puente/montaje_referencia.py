#!/usr/bin/env python3
"""Montaje de referencia por bloques y cápsulas 9:16 (TPR1201C · 01-12-2026).

Con las animáticas de 04, las tarjetas y rótulos de 05 y la línea de tiempo del guion aprobado (01),
arma con ffmpeg un montaje de referencia por bloque y las tres cápsulas 9:16, con la intro canónica
«Génesis del símbolo» delante en las piezas de ≥ 60 s. Sin Higgsfield. Pruebas sin red.
"""
from __future__ import annotations

import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Dict, cast


AQUI = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, AQUI)
import taller_produccion as TP
import director_audiovisual as D

# ─────────────────────────────── constantes ───────────────────────────────

INTRO_CANONICA = "escena1-v4.mp4"  # 29,6 s, 1920×1080, 30 fps, H.264/AAC
INTRO_DURACION_S = 29.6
UMBRAL_INTRO_S = 60.0  # piezas ≥ 60 s llevan la intro

# Tokens de marca (de memory/diseno/identidades.md)
MARCA = {"noche": "#0A0F1D", "zenith": "#007FFF", "horizonte": "#10B981", "logica": "#FFBF00"}

# ─────────────────────────────── tipos ───────────────────────────────


@dataclass
class BloqueMontaje:
    """Un bloque del montaje: secuencia de clips con su metadata."""
    id: str
    titulo: str
    clips: list[dict]  # cada clip: {ruta, inicio_s, fin_s, tipo, escena, formato}
    duracion_total_s: float
    formato: str  # "16:9" | "9:16"
    con_intro: bool


@dataclass
class Capsula:
    """Una cápsula 9:16 para redes (Shorts/Reels/TikTok)."""
    id: str
    titulo: str
    clips: list[dict]
    duracion_total_s: float
    con_intro: bool
    gancho_s: float  # primeros 1-3 s


# ─────────────────────────────── utilidades puras ───────────────────────────────


def leer_json(ruta: str) -> dict | list | None:
    """Lee JSON si existe, si no None. PURA."""
    try:
        with open(ruta, encoding="utf-8") as f:
            return json.load(f)
    except Exception:
        return None


def escribir_json(ruta: str, dato: Any) -> None:
    """Escribe JSON atómico. PURA (efecto colateral controlado)."""
    os.makedirs(os.path.dirname(ruta), exist_ok=True)
    with open(ruta + ".tmp", "w", encoding="utf-8") as f:
        json.dump(dato, f, ensure_ascii=False, indent=1)
    os.replace(ruta + ".tmp", ruta)


def duracion_video(ruta: str) -> float | None:
    """Duración en segundos de un vídeo con ffprobe. PURA (llama subprocess)."""
    try:
        r = subprocess.run(
            ["ffprobe", "-v", "error", "-show_entries", "format=duration",
             "-of", "default=noprint_wrappers=1:nokey=1", ruta],
            capture_output=True, text=True, timeout=30
        )
        if r.returncode == 0 and r.stdout.strip():
            return float(r.stdout.strip())
    except Exception:
        pass
    return None


def existe_archivo(ruta: str) -> bool:
    """Verifica que el archivo existe y tiene tamaño > 0. PURA."""
    return os.path.exists(ruta) and os.path.getsize(ruta) > 0


def _ffmpeg(args: list[str], timeout: int = 600) -> subprocess.CompletedProcess:
    """Ejecuta ffmpeg con loglevel error. PURA (llama subprocess)."""
    return subprocess.run(
        ["ffmpeg", "-y", "-loglevel", "error"] + args,
        capture_output=True, text=True, timeout=timeout
    )


def _ffprobe_stream_info(ruta: str) -> dict:
    """Info de streams (video/audio) con ffprobe. PURA."""
    try:
        r = subprocess.run(
            ["ffprobe", "-v", "error", "-show_entries",
             "stream=codec_type,width,height,r_frame_rate,duration,codec_name",
             "-of", "json", ruta],
            capture_output=True, text=True, timeout=30
        )
        if r.returncode == 0:
            return json.loads(r.stdout)
    except Exception:
        pass
    return {"streams": []}


# ─────────────────────────────── búsqueda de materiales ───────────────────────────────


def buscar_intro_canonica(taller_base: str, plan_id: str, caso: int) -> str | None:
    """Busca la intro canónica en las carpetas de materiales conocidos. PURA."""
    candidatos = [
        os.path.join(taller_base, plan_id, f"{caso:02d}", "04", "material", "animaticas", INTRO_CANONICA),
        os.path.join(taller_base, plan_id, f"{caso:02d}", "05", "material", "tarjetas", INTRO_CANONICA),
        os.path.join(D.CASA, "..", "identidad", "intro", INTRO_CANONICA),  # starseed_memory_root/identidad/intro/
        os.path.expanduser(f"~/starseed_memory_root/identidad/intro/{INTRO_CANONICA}"),
    ]
    for c in candidatos:
        c = os.path.abspath(os.path.expanduser(c))
        if existe_archivo(c):
            return c
    return None


def recopilar_animaticas_04(taller_base: str, plan_id: str, caso: int) -> list[dict]:
    """Recopila animáticas MP4 de la etapa 04 (bocetos). PURA."""
    base = os.path.join(taller_base, plan_id, f"{caso:02d}", "04", "material", "animaticas")
    if not os.path.isdir(base):
        return []
    clips = []
    for f in sorted(os.listdir(base)):
        if f.endswith(".mp4"):
            ruta = os.path.join(base, f)
            dur = duracion_video(ruta)
            if dur:
                clips.append({
                    "ruta": ruta,
                    "nombre": f,
                    "duracion_s": dur,
                    "tipo": "animatica",
                    "escena": f.replace(".mp4", ""),
                    "formato": "9:16" if "9x16" in f or "vertical" in f else "16:9",
                })
    return clips


def recopilar_tarjetas_rotulos_05(taller_base: str, plan_id: str, caso: int) -> list[dict]:
    """Recopila tarjetas y rótulos PNG de la etapa 05 (referencias). PURA."""
    base_tarjetas = os.path.join(taller_base, plan_id, f"{caso:02d}", "05", "material", "tarjetas")
    base_rotulos = os.path.join(taller_base, plan_id, f"{caso:02d}", "05", "material", "rotulos")
    clips = []
    for base, tipo in [(base_tarjetas, "tarjeta"), (base_rotulos, "rotulo")]:
        if not os.path.isdir(base):
            continue
        for f in sorted(os.listdir(base)):
            if f.endswith(".png"):
                ruta = os.path.join(base, f)
                clips.append({
                    "ruta": ruta,
                    "nombre": f,
                    "tipo": tipo,
                    "escena": f.split("_")[0] if "_" in f else f.replace(".png", ""),
                    "formato": "16:9",  # tarjetas son 16:9, rótulos transparentes se adaptan
                })
    return clips


def leer_linea_tiempo_01(taller_base: str, plan_id: str, caso: int) -> list[dict]:
    """Lee la línea de tiempo / guion aprobado de la etapa 01. PURA."""
    # Buscar en varios formatos posibles
    candidatos = [
        os.path.join(taller_base, plan_id, f"{caso:02d}", "01", "material", "guion.json"),
        os.path.join(taller_base, plan_id, f"{caso:02d}", "01", "material", "linea_de_tiempo.json"),
        os.path.join(taller_base, plan_id, f"{caso:02d}", "01", "material", "datos", "guion.json"),
    ]
    for c in candidatos:
        data = leer_json(c)
        if not data:
            continue
        if isinstance(data, dict):
            d = cast(Dict[str, Any], data)
            if "bloques" in d:
                return list(d["bloques"])  # type: ignore[index]
            if "escenas" in d:
                return list(d["escenas"])  # type: ignore[index]
            if "linea_tiempo" in d:
                return list(d["linea_tiempo"])  # type: ignore[index]
        elif isinstance(data, list):
            return data
    # Fallback: estructura mínima desde el manifiesto de 01
    man = leer_json(os.path.join(taller_base, plan_id, f"{caso:02d}", "01", "manifiesto.json"))
    if man and "bloques" in man:
        return man["bloques"]
    return []


# ─────────────────────────────── construcción de montajes ───────────────────────────────


def construir_bloques_desde_guion(
    linea_tiempo: list[dict],
    animaticas: list[dict],
    tarjetas_rotulos: list[dict],
    intro_ruta: str | None,
) -> list[BloqueMontaje]:
    """Construye la lista de bloques de montaje a partir del guion y materiales disponibles. PURA."""
    bloques = []
    # Indexar animáticas por escena
    anim_por_escena = {a["escena"]: a for a in animaticas}
    tarjetas_por_escena = {}
    for t in tarjetas_rotulos:
        esc = t["escena"]
        tarjetas_por_escena.setdefault(esc, []).append(t)

    for i, bloque in enumerate(linea_tiempo):
        bid = bloque.get("id") or f"bloque_{i+1:02d}"
        titulo = bloque.get("titulo") or bloque.get("nombre") or f"Bloque {i+1}"
        escenas = bloque.get("escenas") or bloque.get("scenas") or [bid]
        duracion_estimada = float(bloque.get("duracion_s") or bloque.get("duracion") or 0)

        clips = []
        tiempo_acum = 0.0

        # Añadir tarjetas/rótulos de apertura del bloque si existen
        for t in tarjetas_por_escena.get(bid, []):
            clips.append({
                "ruta": t["ruta"],
                "inicio_s": tiempo_acum,
                "fin_s": tiempo_acum + 3.0,  # 3 s por tarjeta/rótulo
                "tipo": t["tipo"],
                "escena": bid,
                "formato": "16:9",
            })
            tiempo_acum += 3.0

        # Añadir animáticas de las escenas del bloque
        for esc in escenas:
            if esc in anim_por_escena:
                a = anim_por_escena[esc]
                clips.append({
                    "ruta": a["ruta"],
                    "inicio_s": tiempo_acum,
                    "fin_s": tiempo_acum + a["duracion_s"],
                    "tipo": "animatica",
                    "escena": esc,
                    "formato": a["formato"],
                })
                tiempo_acum += a["duracion_s"]
            else:
                # Placeholder: durar 4 s si no hay animática
                clips.append({
                    "ruta": None,
                    "inicio_s": tiempo_acum,
                    "fin_s": tiempo_acum + 4.0,
                    "tipo": "placeholder",
                    "escena": esc,
                    "formato": "16:9",
                })
                tiempo_acum += 4.0

        # Añadir tarjetas/rótulos de cierre del bloque
        for t in tarjetas_por_escena.get(f"{bid}_cierre", []):
            clips.append({
                "ruta": t["ruta"],
                "inicio_s": tiempo_acum,
                "fin_s": tiempo_acum + 3.0,
                "tipo": t["tipo"],
                "escena": bid,
                "formato": "16:9",
            })
            tiempo_acum += 3.0

        con_intro = tiempo_acum >= UMBRAL_INTRO_S and intro_ruta is not None
        if con_intro:
            tiempo_acum += INTRO_DURACION_S

        bloques.append(BloqueMontaje(
            id=bid,
            titulo=titulo,
            clips=clips,
            duracion_total_s=tiempo_acum,
            formato="16:9",  # montaje de referencia en 16:9
            con_intro=con_intro,
        ))

    return bloques


def construir_capsulas_9x16(
    linea_tiempo: list[dict],
    animaticas: list[dict],
    tarjetas_rotulos: list[dict],
    intro_ruta: str | None,
) -> list[Capsula]:
    """Construye tres cápsulas 9:16 (≤ 60 s cada una) para Shorts/Reels/TikTok. PURA."""
    # Seleccionar las 3 escenas/bloques más representativos para cápsulas
    anim_por_escena = {a["escena"]: a for a in animaticas if a["formato"] == "9:16"}
    # Si no hay animáticas 9:16, usar las 16:9 y recortar/transformar
    if not anim_por_escena:
        anim_por_escena = {a["escena"]: a for a in animaticas}

    capsulas = []
    escenas_disponibles = list(anim_por_escena.keys())[:3]  # máximo 3 cápsulas

    for i, esc in enumerate(escenas_disponibles):
        a = anim_por_escena[esc]
        dur = a["duracion_s"]
        con_intro = dur >= UMBRAL_INTRO_S and intro_ruta is not None
        capsulas.append(Capsula(
            id=f"capsula_{i+1:02d}",
            titulo=f"Cápsula {i+1}: {esc}",
            clips=[{
                "ruta": a["ruta"],
                "inicio_s": 0,
                "fin_s": dur,
                "tipo": "animatica",
                "escena": esc,
                "formato": "9:16",
            }],
            duracion_total_s=dur + (INTRO_DURACION_S if con_intro else 0),
            con_intro=con_intro,
            gancho_s=min(3.0, dur * 0.3),
        ))

    # Si hay menos de 3 escenas, rellenar con placeholders
    while len(capsulas) < 3:
        i = len(capsulas)
        capsulas.append(Capsula(
            id=f"capsula_{i+1:02d}",
            titulo=f"Cápsula {i+1}: (por completar)",
            clips=[],
            duracion_total_s=0,
            con_intro=False,
            gancho_s=0,
        ))

    return capsulas


# ─────────────────────────────── generación de guiones ffmpeg ───────────────────────────────


def guion_ffmpeg_concat(clips: list[dict], salida: str, intro_ruta: str | None = None,
                         con_intro: bool = False, formato: str = "16:9") -> str:
    """Genera un script ffmpeg (filter_complex) para concatenar clips con transiciones suaves. PURA."""
    # Preparar inputs
    inputs = []
    filter_parts = []
    idx = 0

    # Intro canónica al principio si corresponde
    if con_intro and intro_ruta and existe_archivo(intro_ruta):
        inputs.append(f"-i \"{intro_ruta}\"")
        filter_parts.append(f"[{idx}:v]scale=1920:1080:force_original_aspect_ratio=decrease,pad=1920:1080:(ow-iw)/2:(oh-ih)/2,setsar=1[v{idx}]")
        idx += 1

    # Clips reales
    for clip in clips:
        if clip["ruta"] and existe_archivo(clip["ruta"]):
            inputs.append(f"-i \"{clip['ruta']}\"")
            if formato == "9:16":
                # Escalar a 1080x1920 manteniendo aspecto, pillarbox si hace falta
                filter_parts.append(f"[{idx}:v]scale=1080:1920:force_original_aspect_ratio=decrease,pad=1080:1920:(ow-iw)/2:(oh-ih)/2,setsar=1[v{idx}]")
            else:
                filter_parts.append(f"[{idx}:v]scale=1920:1080:force_original_aspect_ratio=decrease,pad=1920:1080:(ow-iw)/2:(oh-ih)/2,setsar=1[v{idx}]")
            idx += 1
        else:
            # Placeholder: generar color negro con texto
            color = "black"
            size = "1080x1920" if formato == "9:16" else "1920x1080"
            filter_parts.append(f"color=c={color}:s={size}:d={clip['fin_s'] - clip['inicio_s']}[v{idx}]")
            idx += 1

    # Concatenar
    if idx == 1:
        filter_parts.append("[v0]copy[vout]")
    else:
        concat_inputs = "".join(f"[v{i}]" for i in range(idx))
        filter_parts.append(f"{concat_inputs}concat=n={idx}:v=1:a=0[vout]")

    filter_complex = ";".join(filter_parts)
    cmd = f"ffmpeg -y -loglevel error {' '.join(inputs)} -filter_complex \"{filter_complex}\" -map \"[vout]\" -c:v libx264 -preset medium -crf 20 -pix_fmt yuv420p -movflags +faststart \"{salida}\""
    return cmd


def guion_ffmpeg_capsula(capsula: Capsula, salida: str, intro_ruta: str | None) -> str:
    """Genera script ffmpeg para una cápsula 9:16 con gancho fuerte al inicio. PURA."""
    clips = capsula.clips
    if not clips:
        # Placeholder: 60 s negro con marca
        return (f"ffmpeg -y -loglevel error -f lavfi -i color=c=black:s=1080x1920:d=60 "
                f"-vf \"drawtext=text='{capsula.titulo}':fontcolor=white:fontsize=48:x=(w-text_w)/2:y=(h-text_h)/2\" "
                f"-c:v libx264 -preset medium -crf 20 -pix_fmt yuv420p \"{salida}\"")

    return guion_ffmpeg_concat(clips, salida, intro_ruta, capsula.con_intro, "9:16")


# ─────────────────────────────── ejecución ───────────────────────────────


def ejecutar_guion_ffmpeg(guion: str, trabajo: str) -> bool:
    """Ejecuta un guion ffmpeg (string con el comando completo). Devuelve True si éxito."""
    try:
        # El guion ya incluye "ffmpeg ...", ejecutar con shell para el filter_complex
        r = subprocess.run(guion, shell=True, capture_output=True, text=True, timeout=1800)
        return r.returncode == 0 and existe_archivo(trabajo)
    except Exception as e:
        TP.log("ffmpeg error:", trabajo, str(e)[:200])
        return False


def producir_montaje_referencia(
    plan_id: str,
    caso: int,
    taller_base: str,
    out_base: str,
) -> tuple[str, str]:
    """Produce el montaje de referencia por bloques y las 3 cápsulas 9:16.

    Returns:
        (resumen, índice_markdown)
    """
    TP.log("montaje_referencia: inicio", plan_id, caso)

    # 1. Buscar intro canónica
    intro_ruta = buscar_intro_canonica(taller_base, plan_id, caso)
    if intro_ruta:
        TP.log("montaje_referencia: intro encontrada", intro_ruta)
    else:
        TP.log("montaje_referencia: AVISO - intro canónica NO encontrada")

    # 2. Recopilar materiales
    animaticas = recopilar_animaticas_04(taller_base, plan_id, caso)
    tarjetas_rotulos = recopilar_tarjetas_rotulos_05(taller_base, plan_id, caso)
    linea_tiempo = leer_linea_tiempo_01(taller_base, plan_id, caso)

    TP.log("montaje_referencia: materiales", len(animaticas), "animáticas,",
           len(tarjetas_rotulos), "tarjetas/rótulos,", len(linea_tiempo), "bloques en guion")

    # 3. Construir bloques y cápsulas
    bloques = construir_bloques_desde_guion(linea_tiempo, animaticas, tarjetas_rotulos, intro_ruta)
    capsulas = construir_capsulas_9x16(linea_tiempo, animaticas, tarjetas_rotulos, intro_ruta)

    # 4. Preparar carpetas de salida
    out_montaje = os.path.join(out_base, "montaje_referencia")
    out_capsulas = os.path.join(out_base, "capsulas_9x16")
    os.makedirs(out_montaje, exist_ok=True)
    os.makedirs(out_capsulas, exist_ok=True)

    # 5. Generar y ejecutar montaje por bloques (16:9)
    montajes_ok = 0
    for b in bloques:
        salida = os.path.join(out_montaje, f"{b.id}.mp4")
        guion = guion_ffmpeg_concat(b.clips, salida, intro_ruta, b.con_intro, "16:9")
        guion_path = os.path.join(out_montaje, f"{b.id}_ffmpeg.txt")
        Path(guion_path).write_text(guion, encoding="utf-8")
        if ejecutar_guion_ffmpeg(guion, salida):
            montajes_ok += 1
            TP.log("montaje_referencia: bloque OK", b.id, salida)
        else:
            TP.log("montaje_referencia: bloque FALLÓ", b.id)

    # 6. Generar y ejecutar 3 cápsulas 9:16
    capsulas_ok = 0
    for c in capsulas:
        salida = os.path.join(out_capsulas, f"{c.id}.mp4")
        guion = guion_ffmpeg_capsula(c, salida, intro_ruta)
        guion_path = os.path.join(out_capsulas, f"{c.id}_ffmpeg.txt")
        Path(guion_path).write_text(guion, encoding="utf-8")
        if ejecutar_guion_ffmpeg(guion, salida):
            capsulas_ok += 1
            TP.log("montaje_referencia: cápsula OK", c.id, salida)
        else:
            TP.log("montaje_referencia: cápsula FALLÓ", c.id)

    # 7. Montaje completo concatenado (todos los bloques en orden)
    todos_clips = []
    for b in bloques:
        todos_clips.extend(b.clips)
    montaje_completo = os.path.join(out_base, "montaje_completo_16x9.mp4")
    if todos_clips:
        guion = guion_ffmpeg_concat(todos_clips, montaje_completo, intro_ruta, False, "16:9")
        ejecutar_guion_ffmpeg(guion, montaje_completo)

    # 8. Guardar metadata
    metadata = {
        "plan_id": plan_id,
        "caso": caso,
        "intro_usada": intro_ruta,
        "bloques": [
            {"id": b.id, "titulo": b.titulo, "duracion_s": b.duracion_total_s,
             "formato": b.formato, "con_intro": b.con_intro, "clips": len(b.clips)}
            for b in bloques
        ],
        "capsulas": [
            {"id": c.id, "titulo": c.titulo, "duracion_s": c.duracion_total_s,
             "con_intro": c.con_intro, "gancho_s": c.gancho_s, "clips": len(c.clips)}
            for c in capsulas
        ],
        "materiales": {
            "animaticas": len(animaticas),
            "tarjetas_rotulos": len(tarjetas_rotulos),
            "bloques_guion": len(linea_tiempo),
        },
        "resultados": {
            "montajes_bloques_ok": montajes_ok,
            "montajes_bloques_total": len(bloques),
            "capsulas_ok": capsulas_ok,
            "capsulas_total": len(capsulas),
            "montaje_completo": existe_archivo(montaje_completo),
        },
    }
    escribir_json(os.path.join(out_base, "montaje_metadata.json"), metadata)

    # 9. Resumen e índice
    resumen = (f"Montaje de referencia: {montajes_ok}/{len(bloques)} bloques 16:9, "
               f"{capsulas_ok}/3 cápsulas 9:16, montaje completo 16:9. "
               f"Intro canónica: {'sí' if intro_ruta else 'no (AVISO)'}.")

    indice = f"""# Montaje de referencia y cápsulas 9:16

{resumen}

## Bloques (montaje de referencia 16:9)
| Bloque | Título | Duración | Clips | Intro |
|---|---|---|---|---|
{chr(10).join(f"| {b.id} | {b.titulo} | {b.duracion_total_s:.1f}s | {len(b.clips)} | {'sí' if b.con_intro else 'no'} |" for b in bloques)}

## Cápsulas 9:16 (Shorts/Reels/TikTok)
| Cápsula | Título | Duración | Gancho | Intro |
|---|---|---|---|---|
{chr(10).join(f"| {c.id} | {c.titulo} | {c.duracion_total_s:.1f}s | {c.gancho_s:.1f}s | {'sí' if c.con_intro else 'no'} |" for c in capsulas)}

## Materiales usados
- Animáticas de 04 (Blender): {len(animaticas)}
- Tarjetas y rótulos de 05 (Referencias): {len(tarjetas_rotulos)}
- Bloques del guion aprobado (01): {len(linea_tiempo)}
- Intro canónica «Génesis del símbolo»: {'encontrada y usada' if intro_ruta else 'NO ENCONTRADA — piezas ≥ 60 s sin intro'}

## Archivos generados
- `montaje_referencia/` — un MP4 por bloque + guiones ffmpeg
- `capsulas_9x16/` — 3 MP4 9:16 + guiones ffmpeg
- `montaje_completo_16x9.mp4` — concatenación de todos los bloques
- `montaje_metadata.json` — metadata completa para trazabilidad
"""

    return resumen, indice


# ─────────────────────────────── CLI ───────────────────────────────


def main(argv: list[str]) -> int:
    """Uso: montaje_referencia.py <plan_id> <caso> <taller_base> <out_base>"""
    if len(argv) < 4:
        print("Uso: montaje_referencia.py <plan_id> <caso> <taller_base> <out_base>", file=sys.stderr)
        return 1
    plan_id, caso_str, taller_base, out_base = argv[0], argv[1], argv[2], argv[3]
    try:
        caso = int(caso_str)
    except ValueError:
        print("caso debe ser un entero", file=sys.stderr)
        return 1

    resumen, indice = producir_montaje_referencia(plan_id, caso, taller_base, out_base)
    print(json.dumps({"resumen": resumen, "indice": indice}, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
