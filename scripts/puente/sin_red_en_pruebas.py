#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Entorno de pruebas sin red (SEG1130G).

Tras el incidente del 30-11 —una prueba «de integración» lanzó doce compilaciones reales del
canal de pruebas en una hora— toda corrida de pruebas (unittest, pytest, vitest) debe ejecutarse
con este entorno: sin credenciales de GitHub, con un `gh` falso que falla y con `git push`
bloqueado. Así ninguna prueba automática puede tocar GitHub ni nada de fuera.

Una sola función, `entorno_sin_red(base)`, devuelve un entorno con:
- `GH_TOKEN` y `GITHUB_TOKEN` vacíos;
- `GH_CONFIG_DIR` apuntando a una carpeta vacía recién creada;
- un `PATH` que empieza por una carpeta con un `gh` falso que sale con error y la frase
  «gh bloqueado: las pruebas no tocan GitHub»;
- un `git` falso que bloquea `push` (los demás subcomandos pasan al git real);
- `GIT_TERMINAL_PROMPT=0`;
- (SUP1220A) un `claude` y un `room-cli` falsos que fallan al momento, con `CLOUDROOM_CLI` en el falso.

`es_orden_de_pruebas(orden)` dice si una orden es una corrida de pruebas (para no envolver
comandos que no lo son) y `en_pruebas()` es la versión común que usan los directores.
"""
import os
import sys
import tempfile

FRASE_BLOQUEO = "gh bloqueado: las pruebas no tocan GitHub"
FRASE_GIT_PUSH = "git push bloqueado: las pruebas no tocan remotos"
FRASE_CLI_REAL = "bloqueado en pruebas: no se llama a la herramienta real"
#: (SUP1220A) Herramientas locales que las pruebas no deben llamar de verdad: con la Mac ahogada cada
#: `claude auth status` o `room-cli …` real tardaba hasta su tope (5–30 s) y las pruebas del puente
#: pasaban de 45 min. Se ponen delante unos falsos que fallan al momento.
CLIS_TAPADOS = ("claude", "room-cli")
PREFIJO_BIN = "bin-falso-pruebas-"
PREFIJO_GH_CONFIG = "gh-config-pruebas-"
VAR_EN_PRUEBAS = "STARSEED_EN_PRUEBAS"
_CORREDORES = ("pytest", "vitest", "unittest", "py.test")
#: Lanzadores que ejecutan un corredor como argumento (`npx vitest`, `pnpm pytest`…).
_LANZADORES = ("npx", "pnpm", "yarn", "bun", "exec", "node")


def _escribir_ejecutable(ruta, lineas):
    """Escribe un guion de shell ejecutable con esas líneas."""
    with open(ruta, "w", encoding="utf-8") as f:
        f.write("#!/bin/sh\n")
        for linea in lineas:
            f.write(linea + "\n")
    os.chmod(ruta, 0o755)
    return ruta


def _git_real():
    """Ruta del git real, saltándose cualquier carpeta de binarios falsos de una corrida anterior."""
    for base in (os.environ.get("PATH") or "").split(os.pathsep):
        if not base or os.path.basename(base).startswith(PREFIJO_BIN):
            continue
        candidato = os.path.join(base, "git")
        if os.path.isfile(candidato) and os.access(candidato, os.X_OK):
            return candidato
    for candidato in ("/usr/bin/git", "/usr/local/bin/git", "/opt/homebrew/bin/git"):
        if os.path.isfile(candidato) and os.access(candidato, os.X_OK):
            return candidato
    return ""


def _crear_gh_falso(bin_dir):
    """Crea un `gh` falso que siempre falla con la frase de bloqueo."""
    return _escribir_ejecutable(
        os.path.join(bin_dir, "gh"),
        ['echo "%s" >&2' % FRASE_BLOQUEO, "exit 1"],
    )


def _crear_git_falso(bin_dir):
    """Crea un `git` falso que bloquea `push`; el resto pasa al git real. Sin git real, no crea nada."""
    real = _git_real()
    if not real:
        return ""
    return _escribir_ejecutable(
        os.path.join(bin_dir, "git"),
        [
            'if [ "$1" = "push" ]; then',
            '    echo "%s" >&2' % FRASE_GIT_PUSH,
            "    exit 1",
            "fi",
            'if { [ "$1" = "-C" ] || [ "$1" = "-c" ]; } && [ "$3" = "push" ]; then',
            '    echo "%s" >&2' % FRASE_GIT_PUSH,
            "    exit 1",
            "fi",
            'exec "%s" "$@"' % real,
        ],
    )


def _crear_clis_tapados(bin_dir):
    """(SUP1220A) `claude` y `room-cli` falsos que fallan al momento. → ruta del `room-cli` falso."""
    rutas = {}
    for nombre in CLIS_TAPADOS:
        rutas[nombre] = _escribir_ejecutable(
            os.path.join(bin_dir, nombre),
            ['echo "%s (%s)" >&2' % (FRASE_CLI_REAL, nombre), "exit 1"],
        )
    return rutas["room-cli"]


def entorno_sin_red(base=None):
    """Devuelve un entorno que bloquea GitHub y `git push` para una corrida de pruebas.

    `base` es el entorno de partida (por defecto, el del proceso actual). Se fusiona encima de
    él; el resultado lleva además dos claves privadas con las carpetas temporales creadas, para
    que `limpiar_entorno_sin_red` pueda quitarlas al acabar.
    """
    env = dict(os.environ if base is None else base)

    gh_config_dir = tempfile.mkdtemp(prefix=PREFIJO_GH_CONFIG)
    bin_dir = tempfile.mkdtemp(prefix=PREFIJO_BIN)
    _crear_gh_falso(bin_dir)
    _crear_git_falso(bin_dir)
    room_cli_falso = _crear_clis_tapados(bin_dir)

    env["GH_TOKEN"] = ""
    env["GITHUB_TOKEN"] = ""
    env["GH_CONFIG_DIR"] = gh_config_dir
    env["GIT_TERMINAL_PROMPT"] = "0"
    env["PATH"] = bin_dir + os.pathsep + env.get("PATH", "")
    # cloudroom_config y medio_cloudroom miran CLOUDROOM_CLI antes que ~/.local/bin/room-cli.
    env["CLOUDROOM_CLI"] = room_cli_falso
    env["_SIN_RED_GH_CONFIG_DIR"] = gh_config_dir
    env["_SIN_RED_BIN_DIR"] = bin_dir
    return env


def limpiar_entorno_sin_red(env):
    """Quita las carpetas temporales creadas por `entorno_sin_red`. Nunca lanza."""
    if not isinstance(env, dict):
        return
    for clave in ("_SIN_RED_GH_CONFIG_DIR", "_SIN_RED_BIN_DIR"):
        ruta = env.get(clave)
        if ruta and os.path.isdir(ruta):
            try:
                import shutil

                shutil.rmtree(ruta, ignore_errors=True)
            except Exception:  # noqa: BLE001 — limpiar no debe tumbar una prueba
                pass


def es_orden_de_pruebas(orden):
    """True si `orden` (lista o texto) es una corrida de pruebas de verdad.

    Mira la orden ejecutada, no el texto entero: un prompt de agente que mencione «pytest» no
    cuenta. Reconoce `pytest`/`vitest`/`unittest` como programa y `-m pytest|unittest`.
    """
    args = orden.split() if isinstance(orden, str) else [str(a) for a in orden]
    for i, arg in enumerate(args):
        base = os.path.basename(arg)
        if i == 0 and base in _CORREDORES:
            return True
        if base in _CORREDORES and i > 0 and os.path.basename(args[i - 1]) in _LANZADORES:
            return True
        if (arg == "-m" and i > 0 and i + 1 < len(args)
                and args[i + 1] in _CORREDORES
                and os.path.basename(args[i - 1]).startswith("python")):
            return True
    return False


def en_pruebas():
    """True si el proceso actual corre dentro de una prueba automática.

    `STARSEED_CHAT_EN_PRUEBAS=1` lo desactiva (una prueba que de verdad quiere escribir en el
    chat real) y `STARSEED_EN_PRUEBAS=1` lo fuerza. OJO: no basta `"unittest" in sys.modules`,
    porque `medidor_http_json.py` hace `import unittest.mock` al importarse (producción) y
    cualquier servicio que lo trajera dejaría de publicar en silencio. Un runner de unittest
    registra su resultado en `unittest.signals._results` mientras ejecuta; eso sí distingue una
    prueba.
    """
    if os.environ.get("STARSEED_CHAT_EN_PRUEBAS") == "1":
        return False
    if os.environ.get(VAR_EN_PRUEBAS) == "1":
        return True
    if "pytest" in sys.modules:
        return True
    if "unittest" in sys.modules:
        senales = sys.modules.get("unittest.signals")
        if senales is not None and len(getattr(senales, "_results", ())) > 0:
            return True
        arg0 = sys.argv[0] if sys.argv else ""
        return "unittest" in arg0 or os.path.basename(arg0).startswith("test_")
    return False


if __name__ == "__main__":
    for clave, valor in sorted(entorno_sin_red().items()):
        if not clave.startswith("_"):
            print('export %s="%s"' % (clave, valor))
