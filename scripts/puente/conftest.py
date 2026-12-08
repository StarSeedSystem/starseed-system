"""Configuración de pytest para scripts/puente (COL1012Md-d1).

POR QUÉ existe: esta carpeta tiene `__init__.py`, así que pytest (modo de importación «prepend») sube
hasta la primera carpeta SIN `__init__.py` y mete en `sys.path` `scripts/`, no `scripts/puente/`. Los
módulos del puente se importan unos a otros por nombre simple (`import produccion_puentes`), y con
`python3 -m unittest discover -s scripts/puente` eso funciona porque unittest sí añade la carpeta de
inicio. Con pytest, cada prueba que no hiciera su propio `sys.path.insert` moría en la recogida con
`ModuleNotFoundError` (medido el 2026-10-20: 29 de los 188 `test_*.py`).

Eso importa más de lo que parece: `traer_nube._puertas` corre `python -m pytest` sobre la prueba
hermana de cada `.py` que toca una rama de la nube, así que un fallo de RECOGIDA (no de una aserción)
hacía caer la puerta de tareas correctas y las dejaba «bloqueadas» sin que nadie hubiera roto nada.

Aquí se hace lo que unittest hace solo: la carpeta de este archivo pasa a `sys.path`, una sola vez y
sin duplicar. No cambia ninguna prueba que ya hiciera su `sys.path.insert` (el lugar nuevo queda detrás de
los suyos, o delante con el mismo valor: da igual, es la misma carpeta).
"""
import os
import sys

import pytest

_CARPETA = os.path.dirname(os.path.abspath(__file__))

if _CARPETA not in sys.path:
    sys.path.insert(0, _CARPETA)

# SIN1114: ninguna prueba del puente sale a la red. Se instala ANTES de importar cualquier módulo,
# para que lo que se importe ya vea la guardia, y fija STARSEED_PRUEBAS=1 para toda la sesión: las
# pruebas de la guardia lo restauran con monkeypatch y nunca lo quitan. Solo pasa localhost.
import guardia_pruebas as _guardia_pruebas  # noqa: E402
_guardia_pruebas.instalar_sesion()

# TMP1113B: cada corrida es dueña de UNA raíz temporal (`raiz_pruebas.py`) y la quita al salir (pase, falle o se
# interrumpe). Va ANTES de cualquier `mkdtemp` de este archivo para que todo caiga dentro.
import raiz_pruebas as _raiz_pruebas  # noqa: E402

_raiz_pruebas.abrir()

# TMP1113B: la recogida de worktrees (registro y marca de permiso) jamás escribe en el ~/.starseed real desde pytest.
os.environ["STARSEED_REGISTRO_WORKTREES"] = os.path.join(os.environ["TMPDIR"], "recogida-worktrees.jsonl")
os.environ["STARSEED_PERMISO_WORKTREES"] = os.path.join(os.environ["TMPDIR"], "recogida-worktrees.permitida")

# (1103 · U) Las pruebas nunca leen ni escriben las preguntas de «Potenciar» de verdad: Genesis se las enseña a Alex.
import tempfile as _tempfile  # noqa: E402

os.environ["STARSEED_POTENCIAR_RUTA"] = os.path.join(_tempfile.mkdtemp(prefix="potenciar-pruebas-"), "potenciar.json")
os.environ.pop("STARSEED_POTENCIAR", None)


# (TMP1205B · c) guardia: ninguna prueba del puente deja más de 50 MB reales en el temporal.
# Mide bloques en disco (no el tamaño aparente), así un archivo disperso (`truncate`) apenas cuenta
# y las pruebas que escriben ≥ 20 MB usan tamaños simulados sin llenar el disco.
_UMBRAL_TEMPORAL_MB = 50


def _tamano_real_arbol(ruta):
    total = 0
    try:
        for base, _dirs, archivos in os.walk(ruta):
            for nombre in archivos:
                try:
                    total += os.stat(os.path.join(base, nombre)).st_blocks * 512
                except OSError:
                    pass
    except OSError:
        pass
    return total


@pytest.fixture(autouse=True)
def _guardia_temporal_pruebas():
    """Falla si una prueba deja más de 50 MB reales en el temporal al terminar."""
    raiz = os.environ.get("TMPDIR") or _tempfile.gettempdir()
    antes = _tamano_real_arbol(raiz) if os.path.isdir(raiz) else 0
    yield
    despues = _tamano_real_arbol(raiz) if os.path.isdir(raiz) else 0
    crecido = despues - antes
    if crecido > _UMBRAL_TEMPORAL_MB * 1024 * 1024:
        raise AssertionError(
            "la prueba dejó %d MB en el temporal %s (límite %d MB)"
            % (crecido // (1024 * 1024), raiz, _UMBRAL_TEMPORAL_MB))
