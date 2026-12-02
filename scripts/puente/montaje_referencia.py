#!/usr/bin/env python3
"""Montaje de referencia por bloques y cápsulas 9:16 para MetaGenesis (TPR1201C).

Arma con ffmpeg:
- Montaje de referencia 16:9 por bloque (con intro canónica si ≥ 60 s)
- Tres cápsulas 9:16 (una por fase: Semilla, Fruto, Mente Digital), ≤ 60 s cada una
Usa animáticas de 04, tarjetas/rótulos de 05 y línea de tiempo del guion (01).
Sin Higgsfield. Pruebas sin red.
"""
from __future__ import annotations

import json
import os
import subprocess
import sys
import tempfile
from dataclasses import dataclass
from pathlib import Path
from typing import Any

# ─────────────────────────────── constantes ───────────────────────────────

INTRO_CANONICA = {
    "archivo": "escena1-v4.mp4",
    "duracion_s": 29.6,
    "con_sonido": True,
    "descripcion": "Génesis del símbolo (aprobada 2026-10-25)",
}

USA_HIGGSFIELD = False

# Tokens de color Trinity para overlays si se necesitan
TRINITY = {
    "zenith": "#007FFF",
    "horizonte": "#10B981",
    "logica": "#FFBF00",
    "noche": "#0A0F1D",
}


# ─────────────────────────────── tipos ───────────────────────────────

@dataclass
class Bloque:
    id: str
    inicio_s: float
    fin_s: float
    escenas: list[str]
    fase: str = ""

    @property
    def duracion_s(self) -> float:
        return self.fin_s - self.inicio_s


@dataclass
class Capsula:
    id: str
    bloque_origen: str
    duracion_s: float
    aspecto: str = "9:16"
    fase: str = ""
    con_intro: bool = False


@dataclass
class PlanMontaje:
    montajes_16x9: list[dict[str, Any]]
    capsulas_9x16: list[dict[str, Any]]


# ─────────────────────────────── funciones puras ───────────────────────────────

def debe_llevar_intro(duracion_s: float) -> bool:
    """True si la pieza dura 60 s o más (lleva intro canónica de 29.6 s)."""
    return duracion_s >= 60.0


def bloques_desde_linea_tiempo(linea: list[dict[str, Any]]) -> list[Bloque]:
    """Convierte la línea de tiempo del guion en objetos Bloque."""
    bloques = []
    for item in linea:
        b = Bloque(
            id=str(item.get("bloque", "")),
            inicio_s=float(item.get("inicio_s", 0)),
            fin_s=float(item.get("fin_s", 0)),
            escenas=list(item.get("escenas", [])),
            fase=str(item.get("fase", "")),
        )
        bloques.append(b)
    return bloques


def capsulas_9x16_desde_bloques(bloques: list[Bloque], max_duracion_s: float = 60.0) -> list[Capsula]:
    """Genera tres cápsulas 9:16 (una por fase principal) desde los bloques."""
    # Mapear bloques a fases: Semilla, Fruto, Mente Digital
    fases_orden = ["semilla", "fruto", "mente"]
    capsulas = []
    for i, fase in enumerate(fases_orden):
        # Buscar bloques de esta fase
        bloques_fase = [b for b in bloques if b.fase.lower() == fase]
        if not bloques_fase:
            # Fallback: usar el bloque i-ésimo si existe
            bloques_fase = [bloques[i]] if i < len(bloques) else [bloques[-1]]
        duracion_total = sum(b.duracion_s for b in bloques_fase)
        duracion_capsula = min(duracion_total, max_duracion_s)
        capsulas.append(
            Capsula(
                id=f"capsula_{fase}",
                bloque_origen="+".join(b.id for b in bloques_fase),
                duracion_s=duracion_capsula,
                fase=fase,
                con_intro=debe_llevar_intro(duracion_capsula),
            )
        )
    return capsulas


def crear_lista_concat(archivos: list[str], dir_salida: str) -> str:
    """Crea archivo lista.txt para el concat demuxer de ffmpeg."""
    ruta = os.path.join(dir_salida, "lista_concat.txt")
    with open(ruta, "w", encoding="utf-8") as f:
        for a in archivos:
            f.write(f"file '{os.path.abspath(a)}'\n")
    return ruta


def _filtro_escala(aspecto: str) -> str:
    """Filtro de escala para el aspecto indicado."""
    if aspecto == "9:16":
        return "scale=1080:1920:force_original_aspect_ratio=decrease,pad=1080:1920:(ow-iw)/2:(oh-ih)/2:color=0x0A0F1D"
    if aspecto == "16:9":
        return "scale=1920:1080:force_original_aspect_ratio=decrease,pad=1920:1080:(ow-iw)/2:(oh-ih)/2:color=0x0A0F1D"
    if aspecto == "4:5":
        return "scale=1080:1350:force_original_aspect_ratio=decrease,pad=1080:1350:(ow-iw)/2:(oh-ih)/2:color=0x0A0F1D"
    return "scale=1920:1080"


def comando_ffmpeg_concat(
    archivos: list[str],
    salida: str,
    aspecto: str = "16:9",
    con_intro: bool = False,
    intro_path: str | None = None,
) -> list[str]:
    """Comando ffmpeg para concatenar vídeos con filtro de escala y padding."""
    # Preparar lista de entradas
    entradas = []
    if con_intro and intro_path and os.path.exists(intro_path):
        entradas.append(intro_path)
    entradas.extend(archivos)

    # Usar filter_complex para escalar cada entrada y concatenar
    n = len(entradas)
    filtros = []
    for i in range(n):
        filtros.append(f"[{i}:v]{_filtro_escala(aspecto)}[v{i}]")
    filtros.append("".join(f"[v{i}]" for i in range(n)) + f"concat=n={n}:v=1:a=1[outv]")
    filtro_complejo = ";".join(filtros)

    cmd = [
        "ffmpeg",
        "-y",
        "-loglevel",
        "error",
    ]
    for e in entradas:
        cmd.extend(["-i", e])
    cmd.extend(
        [
            "-filter_complex",
            filtro_complejo,
            "-map",
            "[outv]",
            "-map",
            "0:a?" if con_intro and intro_path else "a?",
            "-c:v",
            "libx264",
            "-preset",
            "medium",
            "-crf",
            "20",
            "-pix_fmt",
            "yuv420p",
            "-movflags",
            "+faststart",
            "-c:a",
            "aac",
            "-b:a",
            "320k",
            "-ar",
            "48000",
            salida,
        ]
    )
    return cmd


def ejecutar_ffmpeg_concat(
    archivos: list[str],
    salida: str,
    aspecto: str = "16:9",
    con_intro: bool = False,
    intro_path: str | None = None,
) -> None:
    """Ejecuta ffmpeg para concatenar y escalar. Lanza RuntimeError si falla."""
    cmd = comando_ffmpeg_concat(archivos, salida, aspecto, con_intro, intro_path)
    r = subprocess.run(cmd, capture_output=True, text=True, timeout=600)
    if r.returncode != 0:
        raise RuntimeError(f"ffmpeg falló ({r.returncode}): {r.stderr[-500:]}")


# ─────────────────────────────── lógica de montaje ───────────────────────────────

def _buscar_animaticas(base_taller: str, escenas: list[str]) -> list[str]:
    """Busca archivos MP4 de animáticas para las escenas dadas."""
    animaticas_dir = os.path.join(base_taller, "04", "material", "animaticas")
    encontrados = []
    for esc in escenas:
        ruta = os.path.join(animaticas_dir, f"{esc}.mp4")
        if os.path.exists(ruta):
            encontrados.append(ruta)
    return encontrados


def _buscar_intro(base_taller: str) -> str | None:
    """Busca la intro canónica en la carpeta de identidad."""
    # Primero en la carpeta del taller (08 Montaje)
    rutas_posibles = [
        os.path.join(base_taller, "..", "identidad", "intro", "escena1-v4.mp4"),
        os.path.join(base_taller, "08", "material", "intro", "escena1-v4.mp4"),
        os.path.expanduser("~/starseed_memory_root/identidad/intro/escena1-v4.mp4"),
    ]
    for r in rutas_posibles:
        r = os.path.abspath(os.path.expanduser(r))
        if os.path.exists(r):
            return r
    return None


def planificar_montaje(
    base_taller: str,
    linea_tiempo: list[dict[str, Any]],
    intro_path: str | None = None,
    salida_base: str | None = None,
) -> PlanMontaje:
    """Planifica el montaje completo: montajes 16:9 por bloque + 3 cápsulas 9:16."""
    if intro_path is None:
        intro_path = _buscar_intro(base_taller)

    bloques = bloques_desde_linea_tiempo(linea_tiempo)
    capsulas = capsulas_9x16_desde_bloques(bloques)

    if salida_base is None:
        salida_base = os.path.join(base_taller, "08", "material")
    os.makedirs(salida_base, exist_ok=True)

    montajes_16x9 = []
    for b in bloques:
        archivos = _buscar_animaticas(base_taller, b.escenas)
        con_intro = debe_llevar_intro(b.duracion_s)
        salida = os.path.join(salida_base, f"montaje_ref_{b.id}_16x9.mp4")
        montajes_16x9.append(
            {
                "bloque": b.id,
                "fase": b.fase,
                "duracion_s": b.duracion_s,
                "archivos_entrada": archivos,
                "salida": salida,
                "aspecto": "16:9",
                "con_intro": con_intro,
                "intro_path": intro_path if con_intro else None,
            }
        )

    capsulas_9x16 = []
    for c in capsulas:
        # Para las cápsulas, usar las animáticas de los bloques de origen
        bloques_ids = c.bloque_origen.split("+")
        bloques_capsula = [b for b in bloques if b.id in bloques_ids]
        archivos = []
        for bc in bloques_capsula:
            archivos.extend(_buscar_animaticas(base_taller, bc.escenas))
        # Limitar duración de la cápsula (tomar primeros archivos hasta cubrir duración)
        salida = os.path.join(salida_base, f"capsula_{c.fase}_9x16.mp4")
        capsulas_9x16.append(
            {
                "id": c.id,
                "fase": c.fase,
                "duracion_s": c.duracion_s,
                "archivos_entrada": archivos,
                "salida": salida,
                "aspecto": "9:16",
                "con_intro": c.con_intro,
                "intro_path": intro_path if c.con_intro else None,
            }
        )

    return PlanMontaje(montajes_16x9=montajes_16x9, capsulas_9x16=capsulas_9x16)


def ejecutar_plan(plan: PlanMontaje, dry_run: bool = False) -> dict[str, Any]:
    """Ejecuta el plan de montaje con ffmpeg (o simula si dry_run)."""
    resultados = {"montajes_16x9": [], "capsulas_9x16": [], "errores": []}

    for m in plan.montajes_16x9:
        try:
            if not m["archivos_entrada"]:
                raise RuntimeError(f"Bloque {m['bloque']}: no hay animáticas")
            if not dry_run:
                ejecutar_ffmpeg_concat(
                    m["archivos_entrada"],
                    m["salida"],
                    aspecto=m["aspecto"],
                    con_intro=m["con_intro"],
                    intro_path=m["intro_path"],
                )
            resultados["montajes_16x9"].append({"bloque": m["bloque"], "salida": m["salida"], "ok": True})
        except Exception as e:
            resultados["errores"].append(f"Montaje {m['bloque']}: {e}")
            resultados["montajes_16x9"].append({"bloque": m["bloque"], "ok": False, "error": str(e)})

    for c in plan.capsulas_9x16:
        try:
            if not c["archivos_entrada"]:
                raise RuntimeError(f"Cápsula {c['id']}: no hay animáticas")
            if not dry_run:
                ejecutar_ffmpeg_concat(
                    c["archivos_entrada"],
                    c["salida"],
                    aspecto=c["aspecto"],
                    con_intro=c["con_intro"],
                    intro_path=c["intro_path"],
                )
            resultados["capsulas_9x16"].append({"id": c["id"], "salida": c["salida"], "ok": True})
        except Exception as e:
            resultados["errores"].append(f"Cápsula {c['id']}: {e}")
            resultados["capsulas_9x16"].append({"id": c["id"], "ok": False, "error": str(e)})

    return resultados


# ─────────────────────────────── CLI ───────────────────────────────

def main(argv: list[str] | None = None) -> int:
    argv = argv or sys.argv[1:]
    if not argv:
        print("Uso: montaje_referencia.py <base_taller> <linea_tiempo.json> [--intro <ruta>] [--salida <dir>] [--dry-run]")
        return 1

    base_taller = argv[0]
    linea_tiempo_path = argv[1]

    intro_path = None
    salida_base = None
    dry_run = False

    i = 2
    while i < len(argv):
        if argv[i] == "--intro":
            intro_path = argv[i + 1]
            i += 2
        elif argv[i] == "--salida":
            salida_base = argv[i + 1]
            i += 2
        elif argv[i] == "--dry-run":
            dry_run = True
            i += 1
        else:
            i += 1

    with open(linea_tiempo_path, encoding="utf-8") as f:
        linea_tiempo = json.load(f)

    plan = planificar_montaje(base_taller, linea_tiempo, intro_path, salida_base)
    res = ejecutar_plan(plan, dry_run=dry_run)

    print(json.dumps(res, ensure_ascii=False, indent=1))
    return 0 if not res["errores"] else 1


if __name__ == "__main__":
    sys.exit(main())
