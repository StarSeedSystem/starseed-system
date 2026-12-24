#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Guardia de la copia principal (PUE1205A, 2026-12-05).

Un `vitest.config.ts` recortado y sin commit dejó 43 h las pruebas sin correr, y once rutas sin
seguimiento escritas en main impedían arrancar el orquestador. Esta guardia:
- restaura los archivos protegidos de la raíz que tienen cambios sin commit (antes guarda copia);
- APARTA (mueve, nunca borra) las rutas sin seguimiento ajenas;
- avisa con UNA línea en el canal principal.

Solo actúa en la copia principal (nunca en un worktree), nunca con una operación de git a medias
y solo sobre lo que lleva un rato quieto. Orden: `python3 scripts/puente/guardia_config_raiz.py revisar`.
"""
import fnmatch
import json
import os
import shutil
import subprocess
import sys
import time

import arbol_de_trabajo

PROTEGIDOS = (
    "vitest.config.ts",
    "vitest.native.config.ts",
    "tsconfig.json",
    "package.json",
    "next.config.ts",
    "src/middleware.ts",
    ".github/workflows/*",
)
# Carpetas sin seguimiento que son del propio sistema: no se apartan.
CARPETAS_PROPIAS = ("starseed_memory_root/", ".transfer/", "enjambre/colas/")
EDAD_MINIMA_S = 600  # lo recién escrito puede ser un trabajo legítimo en curso
A_MEDIAS = ("index.lock", "MERGE_HEAD", "CHERRY_PICK_HEAD", "REVERT_HEAD", "rebase-merge", "rebase-apply")
DESTINO = os.path.join("~", ".starseed", "huerfanos-wt")


def es_protegido(ruta):
    """PURA. ¿Es configuración de la raíz que nadie puede dejar cambiada sin commit?"""
    return any(fnmatch.fnmatchcase(ruta, patron) for patron in PROTEGIDOS)


def planear(cambios):
    """PURA. De [(estado, ruta)] de `git status` a {'restaurar': [...], 'apartar': [...]}.

    Sin seguimiento (`??`) o recién añadido (`A`) no existe en HEAD: se aparta. Lo demás solo se
    toca si es un archivo protegido; el código con seguimiento es trabajo de alguien."""
    plan = {"restaurar": [], "apartar": []}
    for estado, ruta in cambios:
        if ruta.startswith(CARPETAS_PROPIAS) or ruta in arbol_de_trabajo.PROPIAS:
            continue
        if estado == "??" or (estado[0] == "A" and es_protegido(ruta)):
            plan["apartar"].append(ruta)
        elif es_protegido(ruta):
            plan["restaurar"].append(ruta)
    return plan


def _git(raiz, *args):
    return subprocess.run(["git", "-C", raiz, *args], capture_output=True, text=True, check=True,
                          timeout=60).stdout


def _cambios(raiz):
    """[(estado, ruta)] sin renombrados (salen como borrado + alta) y sin comillas (`-z`)."""
    salida = _git(raiz, "status", "--porcelain", "-z", "-uall", "--no-renames")
    return [(e[:2], e[3:]) for e in salida.split("\0") if len(e) > 3]


def _quieto(raiz, ruta, ahora):
    """¿Lleva EDAD_MINIMA_S sin cambiar? De lo borrado se mira la carpeta que lo contenía."""
    camino = os.path.join(raiz, ruta)
    while not os.path.lexists(camino):
        camino = os.path.dirname(camino)
    return ahora - os.lstat(camino).st_mtime >= EDAD_MINIMA_S


def _carpeta_nueva(base, ahora):
    """Crea una carpeta main-<fecha> dentro de base (huerfanos-wt)."""
    nombre_base = os.path.join(base, "main-" + time.strftime("%Y%m%d", time.localtime(ahora)))
    carpeta, n = nombre_base, 0
    while os.path.lexists(carpeta):
        n += 1
        carpeta = "%s.%d" % (nombre_base, n)
    os.makedirs(carpeta, mode=0o700)
    return carpeta


def _restaurar(raiz, ruta, carpeta):
    """Copia primero (si falla, no se restaura) y vuelve a HEAD, también lo ya preparado."""
    origen = os.path.join(raiz, ruta)
    if os.path.lexists(origen):
        copia = os.path.join(carpeta, ruta)
        os.makedirs(os.path.dirname(copia), exist_ok=True)
        shutil.copy2(origen, copia, follow_symlinks=False)
    _git(raiz, "checkout", "-q", "HEAD", "--", ruta)


def _apartar(raiz, estado, ruta, carpeta):
    destino = os.path.join(carpeta, ruta.rstrip("/"))
    os.makedirs(os.path.dirname(destino), exist_ok=True)
    if estado[0] == "A":
        _git(raiz, "reset", "-q", "HEAD", "--", ruta)
    shutil.move(os.path.join(raiz, ruta.rstrip("/")), destino)


def _quien(raiz):
    """Editores con la copia principal abierta (pista, no prueba de quién escribió)."""
    return ["%s (pid %s)" % (p["editor"], p["pid"])
            for p in arbol_de_trabajo.identificar_editores_main(raiz) if p.get("editor")]


def _avisar(texto):
    """Una línea en el canal principal (Chat Director)."""
    import director_chat
    director_chat.publicar(texto, de="director-autocuracion", rol="director", tipo="aviso")


def _linea(informe):
    partes = []
    for clave, verbo in (("restaurados", "restaurado"), ("apartados", "apartado"),
                         ("fallos", "sin poder tocar")):
        rutas = informe[clave]
        if rutas:
            resto = " y %d más" % (len(rutas) - 4) if len(rutas) > 4 else ""
            partes.append("%s: %s%s" % (verbo, ", ".join(rutas[:4]), resto))
    quien = ", ".join(informe["quien"][:3]) or "no se puede saber"
    texto = "Guardia de la copia principal · %s · copia en %s · con la copia abierta: %s" % (
        " · ".join(partes), informe["carpeta"], quien)
    return " ".join(texto.split())


def en_prueba_sobre_repo_real(raiz):
    """CAL1224 · Una prueba que corre la autocuración no puede apartar el trabajo sin guardar de quien la lanza: el 24-12
    pasó, y 35 archivos salieron del repositorio a mitad de la tarea. Las pruebas usan su propio repo temporal."""
    aqui = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
    return bool(os.environ.get("PYTEST_CURRENT_TEST")) and os.path.realpath(raiz) == os.path.realpath(aqui)


def revisar(raiz=None, destino=None, ahora=None, avisar_fn=_avisar, quien_fn=_quien, aplicar=True):
    """Restaura lo protegido, aparta lo ajeno y avisa. Devuelve un informe; nunca borra.
    Si `aplicar=False`, solo simula (dry-run) y no toca nada."""
    raiz = os.path.abspath(raiz or os.environ.get("STARSEED_ROOT") or arbol_de_trabajo.RAIZ)
    ahora = time.time() if ahora is None else ahora
    informe = {"restaurados": [], "apartados": [], "fallos": [], "quien": [],
               "carpeta": None, "motivo": "", "aplicar": aplicar}
    if en_prueba_sobre_repo_real(raiz):
        informe["motivo"] = "prueba sobre la copia de verdad: no toco nada"
        return informe
    gitdir = os.path.join(raiz, ".git")
    if not os.path.isdir(gitdir):
        informe["motivo"] = "no es la copia principal: no toco nada"
        return informe
    if any(os.path.exists(os.path.join(gitdir, n)) for n in A_MEDIAS):
        informe["motivo"] = "hay una operación de git a medias: espero a la próxima pasada"
        return informe
    cambios = _cambios(raiz)
    estados = {ruta: estado for estado, ruta in cambios}
    plan = {k: [r for r in v if _quieto(raiz, r, ahora)] for k, v in planear(cambios).items()}
    if not (plan["restaurar"] or plan["apartar"]):
        return informe
    informe["quien"] = quien_fn(raiz)  # antes de tocar nada
    if aplicar:
        informe["carpeta"] = _carpeta_nueva(os.path.expanduser(destino or DESTINO), ahora)
        for clave, lista in (("restaurar", "restaurados"), ("apartar", "apartados")):
            for ruta in plan[clave]:
                try:
                    if clave == "restaurar":
                        _restaurar(raiz, ruta, informe["carpeta"])
                    else:
                        _apartar(raiz, estados[ruta], ruta, informe["carpeta"])
                    informe[lista].append(ruta)
                except (OSError, subprocess.SubprocessError):
                    informe["fallos"].append(ruta)
        try:
            avisar_fn(_linea(informe))
        except Exception as error:  # el aviso nunca deshace la cura
            informe["motivo"] = "no pude avisar: %s" % type(error).__name__
    else:
        # Dry-run: no crear carpeta, solo informar qué haría
        informe["carpeta"] = None
        informe["restaurados"] = plan["restaurar"]
        informe["apartados"] = plan["apartar"]
    return informe


def main(argv):
    if not argv or argv[0] != "revisar":
        print("uso: guardia_config_raiz.py revisar [--aplicar]", file=sys.stderr)
        return 2
    aplicar = "--aplicar" in argv
    informe = revisar(aplicar=aplicar)
    print(json.dumps(informe, ensure_ascii=False))
    return 1 if informe["fallos"] else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
