#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Entorno de pruebas sin red: prepara el entorno para que NINGUNA prueba toque GitHub ni git push.

SEG1130G: defensa general tras el incidente del 30-11 donde una prueba lanzó 12 compilaciones
reales del canal de pruebas en una hora. Este módulo proporciona UNA función que prepara el
entorno de CUALQUIER ejecución de pruebas:

- GH_TOKEN y GITHUB_TOKEN vacíos
- GH_CONFIG_DIR apuntando a una carpeta vacía recién creada
- PATH que empieza por una carpeta con un `gh` falso que sale con error y la frase
  "gh bloqueado: las pruebas no tocan GitHub"
- GIT_TERMINAL_PROMPT=0 y un remoto imposible para `git push`

Uso:
    from sin_red_en_pruebas import entorno_sin_red
    env = entorno_sin_red()  # devuelve dict con el entorno preparado
    subprocess.run(["pytest", ...], env=env)

La función es idempotente: se puede llamar varias veces, cada vez crea una carpeta nueva
para GH_CONFIG_DIR y un binario falso nuevo en el PATH.
"""
import os
import tempfile
import shutil
import stat
import sys

# Frase que debe aparecer cuando se intenta usar gh en pruebas
FRASE_BLOQUEO = "gh bloqueado: las pruebas no tocan GitHub"

# Frase para git push
FRASE_GIT_PUSH = "git push bloqueado: las pruebas no tocan remotos"


def _crear_gh_falso(bin_dir: str) -> str:
    """Crea un ejecutable `gh` falso en bin_dir que siempre falla con FRASE_BLOQUEO."""
    gh_path = os.path.join(bin_dir, "gh")
    with open(gh_path, "w", encoding="utf-8") as f:
        f.write("#!/bin/sh\n")
        f.write(f'echo "{FRASE_BLOQUEO}" >&2\n')
        f.write("exit 1\n")
    os.chmod(gh_path, 0o755)
    return gh_path


def _resolver_git_real() -> str:
    """Ruta del git de verdad, saltándose las carpetas falsas que crea este módulo.

    Sin esto, una llamada anidada a `entorno_sin_red()` (una prueba que prepara el entorno
    dentro de otra prueba ya envuelta) resolvería como «git real» el `git` falso de fuera y el
    envoltorio acabaría llamándose a sí mismo."""
    for carpeta in os.environ.get("PATH", "").split(os.pathsep):
        if not carpeta or "bin-falso-pruebas-" in carpeta:
            continue
        candidato = os.path.join(carpeta, "git")
        if os.path.isfile(candidato) and os.access(candidato, os.X_OK):
            return candidato
    return shutil.which("git") or "/usr/bin/git"


def _crear_git_falso(bin_dir: str) -> str:
    """Crea un ejecutable `git` falso que bloquea push pero permite otros comandos."""
    git_path = os.path.join(bin_dir, "git")
    git_real = _resolver_git_real()
    with open(git_path, "w", encoding="utf-8") as f:
        f.write("#!/bin/sh\n")
        f.write('if [ "$1" = "push" ]; then\n')
        f.write(f'    echo "{FRASE_GIT_PUSH}" >&2\n')
        f.write("    exit 1\n")
        f.write("fi\n")
        f.write('exec "%s" "$@"\n' % git_real)
    os.chmod(git_path, 0o755)
    return git_path


def entorno_sin_red(extra_env: dict | None = None) -> dict:
    """Prepara y devuelve un diccionario de entorno que bloquea toda salida a GitHub y git push.

    Args:
        extra_env: Variables de entorno adicionales para incluir (se fusionan encima).

    Returns:
        dict: Entorno listo para pasar a subprocess.run(env=...).

    El entorno resultante tiene:
    - GH_TOKEN="" y GITHUB_TOKEN=""
    - GH_CONFIG_DIR=<carpeta vacía nueva>
    - PATH=<carpeta con gh falso>:<PATH original>
    - GIT_TERMINAL_PROMPT=0
    - STARSEED_EN_PRUEBAS=1 (para que en_pruebas() devuelva True)
    """
    # Carpeta temporal para GH_CONFIG_DIR (vacía, nueva cada vez)
    gh_config_dir = tempfile.mkdtemp(prefix="gh-config-pruebas-")

    # Carpeta para binarios falsos (nueva cada vez)
    bin_dir = tempfile.mkdtemp(prefix="bin-falso-pruebas-")

    # Crear gh falso
    _crear_gh_falso(bin_dir)

    # Crear git falso que bloquea push
    _crear_git_falso(bin_dir)

    # Construir el entorno
    env = dict(os.environ)
    env["GH_TOKEN"] = ""
    env["GITHUB_TOKEN"] = ""
    env["GH_CONFIG_DIR"] = gh_config_dir
    env["GIT_TERMINAL_PROMPT"] = "0"
    env["STARSEED_EN_PRUEBAS"] = "1"
    # PATH: nuestro bin_dir PRIMERO, luego el PATH original
    env["PATH"] = bin_dir + os.pathsep + env.get("PATH", "")

    # Fusionar extras si se pasan
    if extra_env:
        env.update(extra_env)

    # Guardar rutas de limpieza en el entorno para que el llamador pueda limpiar si quiere
    env["_SIN_RED_GH_CONFIG_DIR"] = gh_config_dir
    env["_SIN_RED_BIN_DIR"] = bin_dir

    return env


def limpiar_entorno_sin_red(env: dict) -> None:
    """Limpia las carpetas temporales creadas por entorno_sin_red().

    Args:
        env: El diccionario devuelto por entorno_sin_red().
    """
    for key in ("_SIN_RED_GH_CONFIG_DIR", "_SIN_RED_BIN_DIR"):
        path = env.get(key)
        if path and os.path.isdir(path):
            try:
                shutil.rmtree(path, ignore_errors=True)
            except Exception:
                pass


def en_pruebas() -> bool:
    """True si el proceso actual se está ejecutando dentro de una prueba automática.

    Esta es la versión común que deben usar todos los directores y módulos.
    Detecta pytest, unittest en ejecución, o la variable STARSEED_EN_PRUEBAS=1.

    `STARSEED_CHAT_EN_PRUEBAS=1` lo desactiva (una prueba que de verdad quiere escribir en el
    chat real). OJO: no basta `"unittest" in sys.modules`: `medidor_http_json.py` hace
    `import unittest.mock` al importarse (producción, `medidores_credito.py`) y cualquier
    servicio que lo trajera dejaría de publicar en silencio. Un runner de unittest registra su
    resultado en `unittest.signals._results` mientras ejecuta; eso sí distingue una prueba.
    """
    if os.environ.get("STARSEED_CHAT_EN_PRUEBAS") == "1":
        return False
    if os.environ.get("STARSEED_EN_PRUEBAS") == "1":
        return True
    if "pytest" in sys.modules:
        return True
    if "unittest" in sys.modules:
        senales = sys.modules.get("unittest.signals")
        if senales is not None and len(getattr(senales, "_results", ())) > 0:
            return True
        # Sin resultado registrado aún (carga de módulos de prueba) o prueba lanzada a mano.
        arg0 = sys.argv[0] if sys.argv else ""
        return "unittest" in arg0 or os.path.basename(arg0).startswith("test_")
    return False


# Para uso directo desde línea de órdenes: python3 -m sin_red_en_pruebas
# Imprime el entorno como exports de shell (para depuración)
if __name__ == "__main__":
    env = entorno_sin_red()
    for k, v in sorted(env.items()):
        if not k.startswith("_"):
            print(f'export {k}="{v}"')