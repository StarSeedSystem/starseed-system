"""Validación de binarios ELF y AppImage para StarSeed OS (LNX1130R)."""
import os
import subprocess
import sys
import tempfile
from pathlib import Path
from typing import List, Tuple


MAGIC_ELF = b"\x7fELF"


def es_elf(ruta: Path) -> bool:
    """Verifica si un archivo es un binario ELF comprobando sus 4 primeros bytes."""
    try:
        with open(ruta, "rb") as f:
            return f.read(4) == MAGIC_ELF
    except (OSError, IOError):
        return False


def validar_binarios_elf(rutas: List[Path]) -> Tuple[bool, List[str]]:
    """Valida que todos los archivos dados sean binarios ELF.

    Returns:
        Tupla (éxito, lista_de_errores)
    """
    errores = []
    for ruta in rutas:
        if not ruta.exists():
            errores.append(f"No existe: {ruta}")
            continue
        if not es_elf(ruta):
            errores.append(f"No es ELF: {ruta}")
    return len(errores) == 0, errores


def extraer_apprun_wrapped(appimage: Path, destino: Path) -> Tuple[bool, str]:
    """Extrae AppRun.wrapped del AppImage usando --appimage-extract.

    Returns:
        Tupla (éxito, mensaje_o_ruta_del_extraído)
    """
    try:
        resultado = subprocess.run(
            [str(appimage), "--appimage-extract", "usr/bin/AppRun.wrapped"],
            cwd=destino,
            capture_output=True,
            text=True,
            timeout=60,
        )
        if resultado.returncode != 0:
            return False, f"Falló extracción: {resultado.stderr.strip()}"
        apprun = destino / "squashfs-root" / "usr" / "bin" / "AppRun.wrapped"
        if not apprun.exists():
            return False, "AppRun.wrapped no encontrado tras extracción"
        return True, str(apprun)
    except subprocess.TimeoutExpired:
        return False, "Timeout extrayendo AppImage"
    except (OSError, IOError) as e:
        return False, f"Error extrayendo: {e}"


def validar_appimage(appimage: Path) -> Tuple[bool, List[str]]:
    """Valida que un AppImage contenga un AppRun.wrapped ELF válido.

    Returns:
        Tupla (éxito, lista_de_errores)
    """
    errores = []

    if not appimage.exists():
        return False, [f"AppImage no existe: {appimage}"]

    if not es_elf(appimage):
        errores.append(f"AppImage no es ELF: {appimage}")
        return False, errores

    with tempfile.TemporaryDirectory() as tmpdir:
        tmp_path = Path(tmpdir)
        ok, msg = extraer_apprun_wrapped(appimage, tmp_path)
        if not ok:
            errores.append(msg)
            return False, errores

        apprun_path = Path(msg)
        if not es_elf(apprun_path):
            errores.append(f"AppRun.wrapped no es ELF: {apprun_path}")
            return False, errores

    return True, []


def buscar_herramientas_empaquetado(cache_dir: Path) -> List[Path]:
    """Busca las herramientas de empaquetado (linuxdeploy, AppRun, plugins, appimagetool) en el directorio de caché."""
    herramientas = []
    patrones = [
        "**/linuxdeploy*",
        "**/AppRun*",
        "**/appimagetool*",
        "**/linuxdeploy-plugin-gstreamer*",
        "**/linuxdeploy-plugin-gtk*",
    ]
    for patron in patrones:
        herramientas.extend(cache_dir.glob(patron))
    return [h for h in herramientas if h.is_file()]


def validar_cache_herramientas(cache_dir: Path) -> Tuple[bool, List[str]]:
    """Valida que las herramientas en caché sean ELF. Descarta las que no lo sean."""
    errores = []
    herramientas = buscar_herramientas_empaquetado(cache_dir)
    for herramienta in herramientas:
        if not es_elf(herramienta):
            errores.append(f"Herramienta en caché no es ELF (se descartará): {herramienta}")
            try:
                herramienta.unlink()
            except OSError:
                pass
    return len(errores) == 0, errores


def main() -> int:
    """Punto de entrada CLI para validar un AppImage."""
    if len(sys.argv) < 2:
        print("Uso: python validar_elf.py <ruta-appimage> [--cache-dir <dir>]")
        return 1

    appimage_path = Path(sys.argv[1])
    cache_dir = None
    if "--cache-dir" in sys.argv:
        idx = sys.argv.index("--cache-dir")
        if idx + 1 < len(sys.argv):
            cache_dir = Path(sys.argv[idx + 1])

    ok, errores = validar_appimage(appimage_path)
    if cache_dir and cache_dir.exists():
        cache_ok, cache_errores = validar_cache_herramientas(cache_dir)
        errores.extend(cache_errores)
        ok = ok and cache_ok

    if errores:
        for e in errores:
            print(f"ERROR: {e}", file=sys.stderr)
        return 1

    print("OK: AppImage y herramientas válidas")
    return 0


if __name__ == "__main__":
    sys.exit(main())