#!/usr/bin/env python3
"""Mapa rítmico de una pista con librosa para cortar el montaje al pulso. ARS1205.

Uso: ritmo_librosa.py pista.(wav|mp3|m4a) [--salida mapa.json] [--fps 24] [--secciones 6]
                        [--primer-tiempo SEGUNDOS]

Devuelve JSON con: duración, tempo (BPM), pulsos (s), compases aprox. (cada 4 pulsos, empezando en el desfase
0-3 con más fuerza de ataque o en --primer-tiempo), ataques fuertes,
energía por segundo (0–1), secciones (cambios de estructura) y la rejilla de cortes en cuadros (--fps).
La rejilla la usan el paso 08 (montaje, EDL/OTIO), HyperFrames (data-start), Remotion/ShotCraft y Manim.
"""
import argparse, json, sys


class SinPulsos(ValueError):
    """La pista no tiene pulsos detectables (silencio o ruido sin ritmo)."""


def elegir_desfase(fuerzas):
    """PURA. Desfase 0-3 cuyos pulsos (uno de cada 4) suenan más fuerte de media; en empate, el primero."""
    medias = []
    for d in range(min(4, len(fuerzas))):
        grupo = [float(f) for f in fuerzas[d::4]]
        medias.append(sum(grupo) / len(grupo))
    return medias.index(max(medias)) if medias else 0


def desfase_de_primer_tiempo(pulsos, segundos):
    """PURA. Desfase 0-3 que hace tiempo fuerte al pulso más cercano a `segundos`; fuera de los pulsos, extrapola."""
    n = len(pulsos)
    if n > 1 and not pulsos[0] <= segundos <= pulsos[-1]:
        periodo = (pulsos[-1] - pulsos[0]) / (n - 1)
        return int(round((segundos - pulsos[0]) / periodo)) % 4
    return min(range(n), key=lambda i: abs(pulsos[i] - segundos)) % 4


def mapa(ruta, fps=24, secciones=6, primer_tiempo=None):
    import librosa
    import numpy as np
    y, sr = librosa.load(ruta, sr=22050, mono=True)
    dur = float(librosa.get_duration(y=y, sr=sr))
    tempo, cuadros_pulso = librosa.beat.beat_track(y=y, sr=sr, units="frames", trim=False)
    if not len(cuadros_pulso):
        raise SinPulsos("no encontré pulsos en %s: ¿silencio o sonido sin ritmo?" % ruta)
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
    if primer_tiempo is None:
        desfase = elegir_desfase(env[cuadros_pulso.clip(0, len(env) - 1)])
    else:
        desfase = desfase_de_primer_tiempo(pulsos_s, primer_tiempo)
    compases = pulsos_s[desfase::4]
    return {
        "pista": ruta, "duracion_s": round(dur, 3), "tempo_bpm": round(float(np.atleast_1d(tempo)[0]), 2),
        "pulsos_s": pulsos_s, "compases_s": compases,
        "desfase_compas": desfase, "desfase_origen": "fuerza" if primer_tiempo is None else "manual", "ataques_fuertes_s": fuertes,
        "energia_por_segundo": energia, "secciones_s": secc, "fps": fps,
        "rejilla_cortes_cuadros": [int(round(t * fps)) for t in compases],
    }


def main(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument("pista"); ap.add_argument("--salida"); ap.add_argument("--fps", type=int, default=24)
    ap.add_argument("--secciones", type=int, default=6)
    ap.add_argument("--primer-tiempo", type=float, metavar="SEGUNDOS",
                    help="ancla a mano el tiempo fuerte; sin esto se elige por fuerza de ataque")
    a = ap.parse_args(argv)
    try:
        m = mapa(a.pista, a.fps, a.secciones, a.primer_tiempo)
    except SinPulsos as e:
        print("ritmo_librosa: %s" % e, file=sys.stderr)
        return 3
    texto = json.dumps(m, ensure_ascii=False)
    if a.salida:
        open(a.salida, "w").write(texto)
        print(json.dumps({"ok": True, "salida": a.salida, "tempo_bpm": m["tempo_bpm"], "pulsos": len(m["pulsos_s"])}))
    else:
        print(texto)
    return 0


if __name__ == "__main__":
    sys.exit(main())
