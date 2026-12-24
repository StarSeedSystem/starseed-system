#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""HRV1224 · Las herramientas gratuitas del vídeo del 22-12 que faltaban, instaladas en este nodo y listas para usar.

Contrato: architecture/herramientas-video-1224.md. Cada repo se trae en un commit fijo y revisado: subirlo de versión es
un cambio de este archivo, nunca algo que pasa solo. Nada aquí pide claves ni gasta créditos.

CLI: herramientas_1224.py estado | instalar [--sin-skills]
"""
from __future__ import annotations

import json
import os
import shutil
import subprocess
import sys
import time

RAIZ = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
VERSION_ESCANER = "2.14.0"
REPOS = {
    "mvanhorn/last30days-skill": "d95277f2d684b4004383158cd71772e82dfd5cdb",
    "cloudflare/security-audit-skill": "ff8913ca900023b4b50b7d0db54fb9c321d7d29f",
    "anthropics/skills": "719bc4d770751e89b8937629f83a2f87bcdef070",
}
SKILL_LAST30DAYS = os.path.join("skills", "last30days")
FICHAS = os.path.join(RAIZ, "config", "repos-libreria-1224.json")
SELECCION = os.path.join(RAIZ, "config", "skills-seleccion-1224.json")


def base_repos(casa=None):
    return os.path.join(casa or os.path.expanduser("~"), "StarSeed-almacen", "arsenal", "repos-1224")


def ruta_repo(repo, casa=None):
    return os.path.join(base_repos(casa), repo.replace("/", "__"))


def _correr(orden, tope=300):
    return subprocess.run(orden, capture_output=True, text=True, timeout=tope)


def _commit(ruta, correr):
    try:
        r = correr(["git", "-C", ruta, "rev-parse", "HEAD"])
    except (OSError, subprocess.SubprocessError):
        return ""
    return r.stdout.strip() if r.returncode == 0 else ""


def traer(repo, casa=None, correr=_correr):
    """Deja `repo` en su commit fijo y devuelve la ruta. Lanza RuntimeError con el motivo si no se pudo."""
    ruta, fijo = ruta_repo(repo, casa), REPOS[repo]
    if _commit(ruta, correr) == fijo:
        return ruta
    if not os.path.isdir(os.path.join(ruta, ".git")):
        os.makedirs(os.path.dirname(ruta), exist_ok=True)
        r = correr(["git", "clone", "-q", "--filter=blob:none", "--no-checkout", "https://github.com/%s.git" % repo, ruta])
        if r.returncode:
            raise RuntimeError("no se pudo clonar %s: %s" % (repo, (r.stderr or "").strip()[-160:]))
    else:
        correr(["git", "-C", ruta, "fetch", "-q", "origin"])
    r = correr(["git", "-C", ruta, "checkout", "-q", "--detach", fijo])
    if r.returncode or _commit(ruta, correr) != fijo:
        raise RuntimeError("%s no quedó en el commit %s" % (repo, fijo[:7]))
    return ruta


def python_nuevo(cual=shutil.which, propio=None):
    """Un Python 3.12 o posterior (lo piden last30days y SkillSpector), o None."""
    if (propio or sys.version_info[:2]) >= (3, 12):
        return sys.executable
    return next((r for r in (cual(n) for n in ("python3.13", "python3.12")) if r), None)


def ruta_escaner(casa=None):
    return os.path.join(casa or os.path.expanduser("~"), ".starseed", "venvs", "skillspector", "bin", "skillspector")


def instalar_escaner(casa=None, correr=_correr, cual=shutil.which):
    """SkillSpector en su propio entorno de Python. Devuelve la ruta del ejecutable."""
    ruta = ruta_escaner(casa)
    entorno = os.path.dirname(os.path.dirname(ruta))
    if os.path.exists(ruta) and VERSION_ESCANER in (correr([ruta, "--version"]).stdout or ""):
        return ruta
    py = python_nuevo(cual)
    if not py:
        raise RuntimeError("falta Python 3.12 o 3.13 en este nodo")
    for orden in ([py, "-m", "venv", entorno],
                  [os.path.join(entorno, "bin", "python"), "-m", "pip", "install", "-q", "skillspector==" + VERSION_ESCANER]):
        r = correr(orden, 900)
        if r.returncode:
            raise RuntimeError("no se pudo instalar SkillSpector: %s" % (r.stderr or "").strip()[-160:])
    return ruta


def enlazar_skills(casa=None):
    """Pone las skills de la tanda en Claude, Antigravity, Codex y Hermes, después de pasar el escáner."""
    import skills_1213 as S
    args = ["--aplicar", "--fichas", FICHAS, "--seleccion", SELECCION, "--candidatas", SELECCION,
            "--base", base_repos(casa), "--registro", os.path.join(base_repos(casa), "_clonado.jsonl")]
    return S.main(args + (["--casa", casa] if casa else []))


def estado(casa=None, correr=_correr):
    e = {repo: _commit(ruta_repo(repo, casa), correr) == fijo for repo, fijo in REPOS.items()}
    e["skillspector"] = os.path.exists(ruta_escaner(casa))
    return e


def instalar(casa=None, correr=_correr, skills=True):
    """Cada pieza por separado: si una falla, las demás siguen. Devuelve {pieza: «ok» o el motivo}."""
    pasos = [(repo, lambda repo=repo: traer(repo, casa, correr)) for repo in REPOS]
    pasos.append(("skillspector", lambda: instalar_escaner(casa, correr)))
    if skills:
        pasos.append(("skills en los agentes", lambda: enlazar_skills(casa)))
    dicho = {}
    for nombre, paso in pasos:
        try:
            r = paso()
            dicho[nombre] = "ok" if r not in (1, 2) else "falló: mira la salida de arriba"
        except Exception as e:  # noqa: BLE001 — se dice y se sigue con la siguiente
            dicho[nombre] = "falló: %s" % (str(e) or type(e).__name__)
    return dicho


def _ruta_estado(casa=None):
    return os.path.join(casa or os.path.expanduser("~"), ".starseed", "herramientas-1224.json")


def _firma():
    """Cambia al subir una versión: así cada máquina se pone al día sola."""
    return ",".join(sorted(REPOS.values())) + "," + VERSION_ESCANER


def _anotar(casa, ahora, bien):
    ruta = _ruta_estado(casa)
    os.makedirs(os.path.dirname(ruta), exist_ok=True)
    with open(ruta + ".tmp", "w", encoding="utf-8") as f:
        json.dump({"firma": _firma(), "t": ahora, "ok": bien}, f)
    os.replace(ruta + ".tmp", ruta)


def toca(ahora=None, casa=None):
    """¿Hay que instalar en esta máquina? Anota el intento: como mucho uno al día mientras algo falle."""
    ahora = ahora or time.time()
    try:
        with open(_ruta_estado(casa), encoding="utf-8") as f:
            e = json.load(f)
    except (OSError, ValueError):
        e = {}
    if e.get("firma") == _firma() and (e.get("ok") or ahora - float(e.get("t") or 0) < 86400):
        return False
    _anotar(casa, ahora, False)
    return True


def main(argv):
    if argv[:1] == ["instalar"]:
        r = instalar(skills="--sin-skills" not in argv)
        print(json.dumps(r, ensure_ascii=False, indent=1))
        bien = all(v == "ok" for v in r.values())
        if "--sin-skills" not in argv:
            _anotar(None, time.time(), bien)
        return 0 if bien else 1
    if argv[:1] == ["estado"]:
        print(json.dumps(estado(), ensure_ascii=False, indent=1))
        return 0
    print(__doc__)
    return 2


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
