#!/usr/bin/env python3
"""Mapa rítmico de una pista con librosa para cortar el montaje al pulso. ARS1205.

Uso: ritmo_librosa.py pista.(wav|mp3|m4a) [--salida mapa.json] [--fps 24] [--secciones 6]

Devuelve JSON con: duración, tempo (BPM), pulsos (s), compases aprox. (cada 4 pulsos), ataques fuertes,
energía por segundo (0–1), secciones (cambios de estructura) y la rejilla de cortes en cuadros (--fps).
La rejilla la usan el paso 08 (montaje, EDL/OTIO), HyperFrames (data-start), Remotion/ShotCraft y Manim.
"""
import argparse, json, sys


def mapa(ruta, fps=24, secciones=6):
    import librosa
    import numpy as np
    y, sr = librosa.load(ruta, sr=22050, mono=True)
    dur = float(librosa.get_duration(y=y, sr=sr))
    tempo, cuadros_pulso = librosa.beat.beat_track(y=y, sr=sr, units="frames")
    pulsos = librosa.frames_to_time(cuadros_pulso, sr=sr)
    env = librosa.onset.onset_strength(y=y, sr=sr)
    ataques = librosa.onset.onset_detect(onset_envelope=env, sr=sr, units="time", backtrack=True)
    if len(ataques):
        fuerza = env[librosa.time_to_frames(ataques, sr=sr).clip(0, len(env) - 1)]
        umbral = float(np.percentile(fuerza, 75))
        fuertes = [round(float(t), 3) for t, f in zip(ataques, fuerza) if f >= umbral]
    else:
        fuertes = []
    rms = librosa.feature.rms(y=y)[0]
    t_rms = librosa.frames_to_time(range(len(rms)), sr=sr)
    energia = []
    for s in range(int(dur) + 1):
        sel = rms[(t_rms >= s) & (t_rms < s + 1)]
        energia.append(float(sel.mean()) if len(sel) else 0.0)
    tope = max(energia) or 1.0
    energia = [round(e / tope, 3) for e in energia]
    secc = []
    try:
        croma = librosa.feature.chroma_cqt(y=y, sr=sr)
        k = max(2, min(secciones, croma.shape[1] // 50))
        limites = librosa.segment.agglomerative(croma, k)
        secc = [round(float(t), 2) for t in librosa.frames_to_time(limites, sr=sr)]
    except Exception:
        pass
    pulsos_s = [round(float(t), 3) for t in pulsos]
    return {
        "pista": ruta, "duracion_s": round(dur, 3), "tempo_bpm": round(float(np.atleast_1d(tempo)[0]), 2),
        "pulsos_s": pulsos_s, "compases_s": pulsos_s[::4], "ataques_fuertes_s": fuertes,
        "energia_por_segundo": energia, "secciones_s": secc, "fps": fps,
        "rejilla_cortes_cuadros": [int(round(t * fps)) for t in pulsos_s[::4]],
    }


def main(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument("pista"); ap.add_argument("--salida"); ap.add_argument("--fps", type=int, default=24)
    ap.add_argument("--secciones", type=int, default=6)
    a = ap.parse_args(argv)
    m = mapa(a.pista, a.fps, a.secciones)
    texto = json.dumps(m, ensure_ascii=False)
    if a.salida:
        open(a.salida, "w").write(texto)
        print(json.dumps({"ok": True, "salida": a.salida, "tempo_bpm": m["tempo_bpm"], "pulsos": len(m["pulsos_s"])}))
    else:
        print(texto)
    return 0


if __name__ == "__main__":
    sys.exit(main())
