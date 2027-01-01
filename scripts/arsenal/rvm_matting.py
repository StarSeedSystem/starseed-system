#!/usr/bin/env python3
"""Rotoscopia sin pantalla verde con Robust Video Matting (ONNX, CPU o CoreML). ARS1205.

Uso:
  rvm_matting.py entrada.mp4 salida.mov [--fondo transparente|verde|#RRGGBB|imagen.png]
                 [--modelo rvm_mobilenetv3_fp32.onnx] [--ratio 0.25] [--max-lado 1280]

Salida transparente: ProRes 4444 con alfa (.mov). Otros fondos: H.264 (.mp4).
Modelo: PeterL1n/RobustVideoMatting v1.0.0 (GPL-3.0). Solo personas; para objetos usar otra vía.
"""
import argparse, os, re, subprocess, sys, json
import numpy as np

MODELOS = [os.path.expanduser("~/.starseed/arsenal/modelos/rvm/rvm_mobilenetv3_fp32.onnx"),
           os.path.expanduser("~/StarSeed-almacen/modelos/rvm/rvm_mobilenetv3_fp32.onnx")]

ORIGEN_MODELO = "https://github.com/PeterL1n/RobustVideoMatting/releases/tag/v1.0.0"


def error_modelo(ruta):
    """Motivo por el que no se puede usar el modelo, o None."""
    if os.path.isfile(ruta):
        return None
    return ("no existe el modelo RVM en %s; descarga rvm_mobilenetv3_fp32.onnx de %s y guárdalo ahí, "
            "o pasa otra ruta con --modelo" % (ruta, ORIGEN_MODELO))


def error_fondo(valor):
    """Motivo por el que --fondo no vale, o None."""
    if valor in ("transparente", "verde") or re.fullmatch(r"#[0-9a-fA-F]{6}", valor) or os.path.isfile(valor):
        return None
    return "--fondo «%s» no vale: usa transparente, verde, #RRGGBB o un archivo de imagen que exista" % valor


def sonda(ruta):
    out = subprocess.run(["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries",
                          "stream=width,height,r_frame_rate", "-of", "json", ruta],
                         capture_output=True, text=True, check=True).stdout
    s = json.loads(out)["streams"][0]
    n, d = s["r_frame_rate"].split("/")
    return int(s["width"]), int(s["height"]), float(n) / float(d)


def color_fondo(valor, w, h):
    if valor == "verde":
        return np.broadcast_to(np.array([0, 177, 64], np.float32) / 255, (h, w, 3))
    if valor.startswith("#") and len(valor) == 7:
        rgb = [int(valor[i:i + 2], 16) for i in (1, 3, 5)]
        return np.broadcast_to(np.array(rgb, np.float32) / 255, (h, w, 3))
    from PIL import Image
    return np.asarray(Image.open(valor).convert("RGB").resize((w, h)), np.float32) / 255


def main(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument("entrada"); ap.add_argument("salida")
    ap.add_argument("--fondo", default="transparente")
    ap.add_argument("--modelo", default=next((m for m in MODELOS if os.path.exists(m)), MODELOS[0]))
    ap.add_argument("--ratio", type=float, default=0.25, help="downsample_ratio de RVM (0.25 para 1080p, 0.4 para 720p)")
    ap.add_argument("--max-lado", type=int, default=1280)
    a = ap.parse_args(argv)
    error = error_fondo(a.fondo) or error_modelo(a.modelo)
    if error:
        ap.error(error)
    import onnxruntime as ort
    proveedores = [p for p in ("CoreMLExecutionProvider", "CPUExecutionProvider") if p in ort.get_available_providers()]
    ses = ort.InferenceSession(a.modelo, providers=proveedores)
    w0, h0, fps = sonda(a.entrada)
    esc = min(1.0, a.max_lado / max(w0, h0))
    w, h = int(w0 * esc) // 2 * 2, int(h0 * esc) // 2 * 2
    lee = subprocess.Popen(["ffmpeg", "-v", "error", "-i", a.entrada, "-vf", f"scale={w}:{h}", "-f", "rawvideo",
                            "-pix_fmt", "rgb24", "-"], stdout=subprocess.PIPE)
    transparente = a.fondo == "transparente"
    if transparente:
        cod = ["-c:v", "prores_ks", "-profile:v", "4444", "-pix_fmt", "yuva444p10le"]
        fmt_in = "rgba"
    else:
        cod = ["-c:v", "libx264", "-preset", "veryfast", "-crf", "18", "-pix_fmt", "yuv420p"]
        fmt_in = "rgb24"
        fondo = color_fondo(a.fondo, w, h)
    escribe = subprocess.Popen(["ffmpeg", "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", fmt_in, "-s", f"{w}x{h}",
                                "-r", str(fps), "-i", "-", "-i", a.entrada, "-map", "0:v", "-map", "1:a?", "-c:a", "copy",
                                *cod, a.salida], stdin=subprocess.PIPE)
    rec = [np.zeros((1, 1, 1, 1), np.float32)] * 4
    ratio = np.array([a.ratio], np.float32)
    n = 0
    while True:
        crudo = lee.stdout.read(w * h * 3)
        if len(crudo) < w * h * 3:
            break
        img = np.frombuffer(crudo, np.uint8).reshape(h, w, 3).astype(np.float32) / 255
        src = img.transpose(2, 0, 1)[None]
        fgr, pha, *rec = ses.run(None, {"src": src, "r1i": rec[0], "r2i": rec[1], "r3i": rec[2], "r4i": rec[3],
                                        "downsample_ratio": ratio})
        alfa = pha[0, 0][..., None]
        if transparente:
            frente = fgr[0].transpose(1, 2, 0)
            cuadro = np.concatenate([frente, alfa], axis=2)
        else:
            cuadro = fgr[0].transpose(1, 2, 0) * alfa + fondo * (1 - alfa)
        escribe.stdin.write((np.clip(cuadro, 0, 1) * 255).astype(np.uint8).tobytes())
        n += 1
    escribe.stdin.close(); escribe.wait(); lee.wait()
    print(json.dumps({"ok": escribe.returncode == 0, "cuadros": n, "salida": a.salida, "tam": [w, h],
                      "proveedor": proveedores[0]}, ensure_ascii=False))
    return 0 if escribe.returncode == 0 and n else 1


if __name__ == "__main__":
    sys.exit(main())
