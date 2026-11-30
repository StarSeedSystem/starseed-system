#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Entorno de pruebas sin red: bloquea gh, git push y credenciales de GitHub.

Una sola función `entorno_sin_red()` que devuelve un dict con las variables de entorno
para que cualquier ejecución de pruebas (unittest, pytest, vitest) no pueda tocar GitHub.
"""
import os
import tempfile
import shutil
import stat


def _crear_gh_falso(bin_dir: str) -> str:
    """Crea un ejecutable `gh` falso que siempre falla con el mensaje de bloqueo."""
    gh_path = os.path.join(bin_dir, "gh")
    with open(gh_path, "w", encoding="utf-8") as f:
        f.write("#!/bin/sh\n")
        f.write('echo "gh bloqueado: las pruebas no tocan GitHub" >&2\n')
        f.write("exit 1\n")
    os.chmod(gh_path, 0o755)
    return gh_path


def _crear_git_falso(bin_dir: str) -> str:
    """Crea un ejecutable `git` falso que bloquea `push` y `fetch` remotos."""
    git_path = os.path.join(bin_dir, "git")
    with open(git_path, "w", encoding="utf-8") as f:
        f.write("#!/bin/sh\n")
        f.write("case \"$1\" in\n")
        f.write("  push|fetch|pull|clone|remote|ls-remote)\n")
        f.write('    echo "git $1 bloqueado: las pruebas no tocan remotos" >&2\n')
        f.write("    exit 1\n")
        f.write("    ;;\n")
        f.write("  *)\n")
        f.write("    exec /usr/bin/git \"$@\"\n")
        f.write("    ;;\n")
        f.write("esac\n")
    os.chmod(git_path, 0o755)
    return git_path


def entorno_sin_red() -> dict:
    """Devuelve un diccionario de variables de entorno que bloquea todo acceso a GitHub.

    - GH_TOKEN y GITHUB_TOKEN vacíos
    - GH_CONFIG_DIR apuntando a una carpeta vacía recién creada
    - PATH que empieza por una carpeta con `gh` falso y `git` falso (push/fetch bloqueados)
    - GIT_TERMINAL_PROMPT=0 para evitar prompts interactivos
    """
    # Carpeta temporal para binarios falsos
    bin_dir = tempfile.mkdtemp(prefix="sin-red-bin-")
    _crear_gh_falso(bin_dir)
    _crear_git_falso(bin_dir)

    # Carpeta vacía para GH_CONFIG_DIR
    config_dir = tempfile.mkdtemp(prefix="sin-red-gh-config-")

    # Construir PATH: nuestros binarios falsos PRIMERO, luego el PATH original
    path_original = os.environ.get("PATH", "")
    nuevo_path = bin_dir + os.pathsep + path_original

    return {
        "GH_TOKEN": "",
        "GITHUB_TOKEN": "",
        "GH_CONFIG_DIR": config_dir,
        "PATH": nuevo_path,
        "GIT_TERMINAL_PROMPT": "0",
        # Marcador para saber que este entorno está activo
        "STARSEED_SIN_RED": "1",
        # Guardar rutas para limpieza posterior (opcional, para tests que lo necesiten)
        "_SIN_RED_BIN_DIR": bin_dir,
        "_SIN_RED_CONFIG_DIR": config_dir,
    }


def limpiar_entorno_sin_red(env: dict) -> None:
    """Limpia las carpetas temporales creadas por `entorno_sin_red()`.

    Debe llamarse al terminar la ejecución de pruebas si se quiere evitar dejar basura.
    """
    for key in ("_SIN_RED_BIN_DIR", "_SIN_RED_CONFIG_DIR"):
        ruta = env.get(key)
        if ruta and os.path.isdir(ruta):
            shutil.rmtree(ruta, ignore_errors=True)


def en_pruebas() -> bool:
    """True si el entorno de pruebas sin red está activo."""
    return os.environ.get("STARSEED_SIN_RED") == "1"


if __name__ == "__main__":
    import json
    env = entorno_sin_red()
    # Imprimir solo las claves públicas (sin las rutas internas de limpieza)
    publicas = {k: v for k, v in env.items() if not k.startswith("_")}
    print(json.dumps(publicas, ensure_ascii=False, indent=2))