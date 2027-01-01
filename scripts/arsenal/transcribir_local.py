#!/usr/bin/env python3
"""Transcripción local por palabra con whisper.cpp (ARS1205G).

Transcribe audio o vídeo en la Mac sin Deepgram: usa el binario whisper.cpp
(whisper-cli / main, brew whisper-cpp) y un modelo ggml guardado en
~/.starseed/arsenal/modelos/whisper. Si falta binario o modelo, lo indica
claramente y NO descarga nada.

Salida: JSON por palabra (inicio, fin, confianza) en formato compatible con
la respuesta de Deepgram que leen rough-cut/storyboard, y también SRT/VTT.
"""
from __future__ import annotations

import argparse
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
from typing import Any

MODELOS_ORDEN = ("small", "base")
DIR_MODELOS = os.path.expanduser("~/.starseed/arsenal/modelos/whisper")
BINARIOS = ("whisper-cli", "whisper-cpp", "main")
#: Silencio entre palabras a partir del cual empieza otra frase (utterance).
PAUSA_FRASE_S = 0.8


def _ts_a_segundos(ts: str) -> float:
    """Convierte 'HH:MM:SS,mmm' o 'HH:MM:SS.mmm' a segundos."""
    ts = ts.strip().replace(",", ".")
    h, m, resto = ts.split(":")
    return int(h) * 3600 + int(m) * 60 + float(resto)


def _segundos_a_srt(s: float) -> str:
    s = max(0.0, float(s))
    h = int(s // 3600)
    m = int((s % 3600) // 60)
    sec = int(s % 60)
    ms = int(round((s - int(s)) * 1000))
    if ms == 1000:
        sec += 1
        ms = 0
    return f"{h:02d}:{m:02d}:{sec:02d},{ms:03d}"


def _segundos_a_vtt(s: float) -> str:
    return _segundos_a_srt(s).replace(",", ".")


def palabras_desde_whisper(data: dict[str, Any]) -> list[dict[str, Any]]:
    """Extrae palabras con inicio/fin/confianza del JSON de whisper.cpp."""
    palabras: list[dict[str, Any]] = []
    for seg in data.get("transcription") or []:
        texto = (seg.get("text") or "").strip()
        if not texto or re.fullmatch(r"\[.*\]", texto):  # «[BLANK_AUDIO]» y similares no son palabras
            continue
        offsets = seg.get("offsets") or {}
        ts = seg.get("timestamps") or {}
        if "from" in offsets and "to" in offsets:
            inicio = float(offsets["from"]) / 1000.0
            fin = float(offsets["to"]) / 1000.0
        elif "from" in ts and "to" in ts:
            inicio = _ts_a_segundos(ts["from"])
            fin = _ts_a_segundos(ts["to"])
        else:
            continue
        conf = seg.get("confidence")
        if conf is None:
            # whisper.cpp no suele dar confianza por palabra: sin dato va null, no una inventada
            conf = seg.get("probability")
        palabras.append({
            "word": texto,
            "start": round(inicio, 3),
            "end": round(fin, 3),
            "confidence": None if conf is None else round(float(conf), 4),
            "punctuated_word": texto,
        })
    return palabras


def _confianza_media(palabras: list[dict[str, Any]]) -> float | None:
    """Media de las confianzas conocidas; None si no hay ninguna."""
    conocidas = [p["confidence"] for p in palabras if p.get("confidence") is not None]
    return round(sum(conocidas) / len(conocidas), 4) if conocidas else None


def frases(palabras: list[dict[str, Any]], pausa_s: float = PAUSA_FRASE_S) -> list[dict[str, Any]]:
    """Agrupa palabras en utterances: corta tras puntuación final o tras una pausa larga."""
    grupos: list[list[dict[str, Any]]] = []
    for p in palabras:
        previa = grupos[-1][-1] if grupos else None
        if (previa is None or p["start"] - previa["end"] >= pausa_s
                or re.search(r"[.?!…][\"'»”’)]*$", previa["word"])):
            grupos.append([])
        grupos[-1].append(p)
    return [{
        "start": g[0]["start"],
        "end": g[-1]["end"],
        "confidence": _confianza_media(g),
        "channel": 0,
        "transcript": " ".join(p["word"] for p in g),
        "words": g,
    } for g in grupos]


def formato_deepgram(palabras: list[dict[str, Any]], modelo: str = "") -> dict[str, Any]:
    """Empaqueta palabras en la forma que consumen rough-cut/storyboard (estilo Deepgram)."""
    transcript = " ".join(p["word"] for p in palabras).strip()
    return {
        "metadata": {"source": "whisper.cpp", "model": modelo, "transaction_key": "local"},
        "results": {
            "channels": [
                {
                    "alternatives": [
                        {
                            "transcript": transcript,
                            "confidence": _confianza_media(palabras),
                            "words": palabras,
                        }
                    ]
                }
            ],
            "utterances": frases(palabras),
        },
    }


def a_srt(palabras: list[dict[str, Any]]) -> str:
    lineas = []
    for i, p in enumerate(palabras, 1):
        lineas.append(str(i))
        lineas.append(f"{_segundos_a_srt(p['start'])} --> {_segundos_a_srt(p['end'])}")
        lineas.append(p["word"])
        lineas.append("")
    return "\n".join(lineas).strip() + ("\n" if lineas else "")


def a_vtt(palabras: list[dict[str, Any]]) -> str:
    lineas = ["WEBVTT", ""]
    for p in palabras:
        lineas.append(f"{_segundos_a_vtt(p['start'])} --> {_segundos_a_vtt(p['end'])}")
        lineas.append(p["word"])
        lineas.append("")
    return "\n".join(lineas).strip() + "\n"


def resolver_modelo(directorio: str = DIR_MODELOS, preferido: str = "small") -> dict[str, Any]:
    """Busca un modelo ggml en disco. No descarga nada."""
    orden = [preferido] + [m for m in MODELOS_ORDEN if m != preferido]
    for nombre in orden:
        for patron in (f"ggml-{nombre}.bin", f"ggml-{nombre}.gguf"):
            ruta = os.path.join(directorio, patron)
            if os.path.isfile(ruta) and os.path.getsize(ruta) > 0:
                return {"ok": True, "ruta": ruta, "nombre": nombre}
    return {
        "ok": False,
        "error": (
            f"No hay modelo whisper en {directorio} (busqué {', '.join(orden)}). "
            "Guarda un ggml-small.bin o ggml-base.bin ahí; no se descarga nada automáticamente."
        ),
        "directorio": directorio,
    }


def buscar_binario(nombre: str | None = None) -> str | None:
    if nombre:
        ruta = shutil.which(nombre)
        return ruta if ruta else (nombre if os.path.isfile(nombre) and os.access(nombre, os.X_OK) else None)
    for b in BINARIOS:
        ruta = shutil.which(b)
        if ruta:
            return ruta
    for base in ("/opt/homebrew/bin", "/usr/local/bin", os.path.expanduser("~/.local/bin"),
                 os.path.expanduser("~/.starseed/arsenal/whisper.cpp/build/bin")):  # compilado dentro del arsenal
        for b in BINARIOS:
            ruta = os.path.join(base, b)
            if os.path.isfile(ruta) and os.access(ruta, os.X_OK):
                return ruta
    return None


def _extraer_audio(entrada: str, wav: str) -> dict[str, Any]:
    ffmpeg = shutil.which("ffmpeg")
    if not ffmpeg:
        return {"ok": False, "error": "ffmpeg no está disponible para extraer audio"}
    cmd = [ffmpeg, "-y", "-i", entrada, "-ar", "16000", "-ac", "1", "-c:a", "pcm_s16le", wav]
    r = subprocess.run(cmd, capture_output=True, text=True)
    if r.returncode != 0:
        return {"ok": False, "error": (r.stderr or r.stdout)[-400:]}
    return {"ok": True, "ruta": wav}


def transcribir(
    entrada: str,
    dir_modelos: str = DIR_MODELOS,
    preferido: str = "small",
    binario: str | None = None,
    idioma: str = "es",
) -> dict[str, Any]:
    """Transcribe un audio/vídeo y devuelve JSON compatible con Deepgram + SRT/VTT."""
    if not os.path.isfile(entrada):
        return {"ok": False, "error": f"no existe el archivo de entrada: {entrada}"}
    binario_resuelto = buscar_binario(binario)
    if not binario_resuelto:
        return {
            "ok": False,
            "error": (
                "whisper.cpp no está instalado (no encontré whisper-cli/main). "
                "Instala con: brew install whisper-cpp"
            ),
        }
    modelo = resolver_modelo(dir_modelos, preferido)
    if not modelo["ok"]:
        return {"ok": False, "error": modelo["error"]}

    with tempfile.TemporaryDirectory() as tmp:
        wav = os.path.join(tmp, "audio.wav")
        ext = os.path.splitext(entrada)[1].lower()
        if ext == ".wav":
            # asegurar formato 16k mono: re-muestrear por seguridad
            audio = _extraer_audio(entrada, wav)
        else:
            audio = _extraer_audio(entrada, wav)
        if not audio["ok"]:
            return audio

        salida_base = os.path.join(tmp, "salida")
        cmd = [
            binario_resuelto,
            "-m", modelo["ruta"],
            "-f", audio["ruta"],
            "-oj",            # JSON
            "-ml", "1",       # un segmento por palabra…
            "-sow",           # …cortando por palabra y no por token
            "-l", idioma,     # sin -l whisper.cpp supone inglés
            "-of", salida_base,
        ]
        r = subprocess.run(cmd, capture_output=True, text=True)
        if r.returncode != 0:
            return {"ok": False, "error": (r.stderr or r.stdout)[-600:], "cmd": cmd[:3]}

        json_path = salida_base + ".json"
        if not os.path.isfile(json_path):
            # algunos builds nombran distinto
            candidatos = [p for p in os.listdir(tmp) if p.endswith(".json")]
            json_path = os.path.join(tmp, candidatos[0]) if candidatos else ""
        if not json_path or not os.path.isfile(json_path):
            return {"ok": False, "error": "whisper.cpp no generó JSON de salida"}

        data = json.load(open(json_path, encoding="utf-8"))
        palabras = palabras_desde_whisper(data)
        if not palabras:
            return {"ok": False, "error": "whisper.cpp no reconoció ninguna palabra (¿silencio, música o idioma "
                                          "equivocado? idioma usado: %s)" % idioma}
        deepgram = formato_deepgram(palabras, modelo=os.path.basename(modelo["ruta"]))
        return {
            "ok": True,
            "modelo": modelo["ruta"],
            "palabras": palabras,
            "deepgram": deepgram,
            "srt": a_srt(palabras),
            "vtt": a_vtt(palabras),
            "transcript": deepgram["results"]["channels"][0]["alternatives"][0]["transcript"],
        }


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description="Transcripción local por palabra (whisper.cpp), formato compatible Deepgram.")
    ap.add_argument("entrada", help="Audio o vídeo a transcribir")
    ap.add_argument("--modelo", default="small", help="Modelo preferido: small o base (default: small)")
    ap.add_argument("--dir-modelos", default=DIR_MODELOS, help="Directorio de modelos ggml")
    ap.add_argument("--binario", default=None, help="Ruta/nombre del binario whisper.cpp")
    ap.add_argument("--idioma", default="es", help="Código de idioma (es, en…) o «auto» para detectarlo (default: es)")
    ap.add_argument("--salida", default="", help="Ruta base de salida (escribe .json, .srt, .vtt)")
    ap.add_argument("--formato", choices=["deepgram", "palabras", "srt", "vtt"], default="deepgram")
    a = ap.parse_args(argv)

    res = transcribir(a.entrada, dir_modelos=a.dir_modelos, preferido=a.modelo, binario=a.binario, idioma=a.idioma)
    if not res["ok"]:
        sys.stdout.write(json.dumps(res, ensure_ascii=False) + "\n")
        return 1

    if a.salida:
        base = os.path.splitext(a.salida)[0] if a.salida.endswith((".json", ".srt", ".vtt")) else a.salida
        with open(base + ".json", "w", encoding="utf-8") as f:
            json.dump(res["deepgram"], f, ensure_ascii=False, indent=2)
        with open(base + ".srt", "w", encoding="utf-8") as f:
            f.write(res["srt"])
        with open(base + ".vtt", "w", encoding="utf-8") as f:
            f.write(res["vtt"])
        res["salidas"] = {"json": base + ".json", "srt": base + ".srt", "vtt": base + ".vtt"}

    if a.formato == "palabras":
        out = res["palabras"]
    elif a.formato == "srt":
        sys.stdout.write(res["srt"])
        return 0
    elif a.formato == "vtt":
        sys.stdout.write(res["vtt"])
        return 0
    else:
        out = res["deepgram"]
    sys.stdout.write(json.dumps(out, ensure_ascii=False) + "\n")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
