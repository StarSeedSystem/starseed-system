#!/usr/bin/env python3
"""Quita los silencios de un vídeo o audio con auto-editor (REP2 · producción audiovisual).

Llama al programa por su línea de órdenes (github.com/WyattBlue/auto-editor, Unlicense). Escribe
siempre un archivo nuevo junto al original («nombre-sin-silencios.ext») y no instala nada.
Uso: quitar_silencios.py VIDEO [--margen 0.2] [--umbral 0.04]
"""
import argparse, json, os, re, shutil, subprocess, sys, tempfile

AUSENTE = (
    "auto-editor no está en este aparato y no se ha descargado nada. Ocupa entre 11 y 18 MB de "
    "descarga (unos 45 MB instalado). Para instalarlo aquí: pipx install auto-editor. Hay paquete "
    "para Linux reciente, Windows y Mac con chip Apple. Si aquí no cabe o no funciona, usa esta "
    "herramienta en otro aparato o servidor propio de tu red que lo tenga."
)


def buscar_programa():
    return shutil.which(os.environ.get("STARSEED_AUTO_EDITOR") or "auto-editor")


def _correr(args):
    return subprocess.run(args, capture_output=True, text=True, errors="replace", timeout=4 * 3600)


def duracion(programa, ruta, ejecutar=_correr):
    """Segundos que dura el archivo, o None si no se pudo medir."""
    try:
        datos = json.loads(ejecutar([programa, "info", ruta, "--json"]).stdout)
        return float(next(iter(datos.values()))["container"]["duration"])
    except (OSError, subprocess.SubprocessError, ValueError, KeyError, TypeError, StopIteration, AttributeError):
        return None


def _reservar(original):
    """Crea vacío el primer nombre libre; así nunca pisa un archivo que ya exista."""
    base, ext = os.path.splitext(original)
    n = 1
    while True:
        ruta = f"{base}-sin-silencios{'' if n == 1 else f'-{n}'}{ext}"
        try:
            with open(ruta, "x"):
                return ruta
        except FileExistsError:
            n += 1


def _fallo(mensaje):
    return {"ok": False, "mensaje": mensaje}


def quitar_silencios(video, margen=0.2, umbral=0.04, programa=None, ejecutar=_correr):
    original = os.path.abspath(video)  # absoluta: un nombre que empiece por «-» no pasa por opción
    if not os.path.isfile(original):
        return _fallo(f"No encuentro el archivo: {video}")
    if not os.path.splitext(original)[1]:
        return _fallo("El archivo no tiene extensión (.mp4, .mov, .wav…): no sé en qué formato guardar.")
    if not (0 <= margen <= 10 and 0 < umbral < 1):
        return _fallo("El margen va de 0 a 10 segundos y el umbral entre 0 y 1 (0.04 = 4 % de volumen).")
    programa = programa or buscar_programa()
    if not programa:
        return _fallo(AUSENTE)
    carpeta = os.path.dirname(original)
    if shutil.disk_usage(carpeta).free < os.path.getsize(original):
        return _fallo("No queda sitio junto al original para el archivo nuevo. Libera espacio o hazlo "
                      "en otro aparato o servidor propio de tu red.")
    try:
        with tempfile.TemporaryDirectory(prefix=".silencios-", dir=carpeta) as tmp:
            parcial = os.path.join(tmp, "salida" + os.path.splitext(original)[1])
            r = ejecutar([programa, original, "--margin", f"{margen}s",
                          "--edit", f"audio:threshold={umbral}",
                          "-o", parcial, "--no-open", "--progress", "none"])
            if r.returncode != 0 or not os.path.isfile(parcial) or not os.path.getsize(parcial):
                detalle = re.sub(r"\x1b\[[0-9;]*m", "", (r.stderr or "") + (r.stdout or "")).strip()[-400:]
                if "Timeline is empty" in detalle:
                    return _fallo("Con ese umbral todo cuenta como silencio. Prueba un umbral más bajo.")
                return _fallo("auto-editor no pudo con el archivo: " + (detalle or "no dio detalle"))
            antes = duracion(programa, original, ejecutar)
            despues = duracion(programa, parcial, ejecutar)
            destino = _reservar(original)
            os.replace(parcial, destino)
    except (OSError, subprocess.SubprocessError) as e:
        return _fallo(f"No se pudo terminar: {e}")
    def texto(s):
        return "no medido" if s is None else f"{s:.1f} s"
    return {"ok": True, "salida": destino, "antes_s": antes, "despues_s": despues,
            "mensaje": f"Listo: {destino} · antes {texto(antes)} · después {texto(despues)}. "
                       "El original no se ha tocado."}


def main(argv=None):
    p = argparse.ArgumentParser(description="Quita los silencios de un vídeo o audio (auto-editor).")
    p.add_argument("video")
    p.add_argument("--margen", type=float, default=0.2, help="segundos que se dejan alrededor del sonido")
    p.add_argument("--umbral", type=float, default=0.04, help="volumen (0-1) por debajo del cual es silencio")
    a = p.parse_args(argv)
    r = quitar_silencios(a.video, a.margen, a.umbral)
    print(r["mensaje"])
    # Que falte el programa no es un fallo: se explica y se sale bien.
    return 0 if r["ok"] or r["mensaje"] == AUSENTE else 1


if __name__ == "__main__":
    sys.exit(main())
