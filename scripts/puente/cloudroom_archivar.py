# -*- coding: utf-8 -*-
"""Recoge las copias de trabajo que dejan los hilos de Cloudroom terminados (SUP1219J, 2026-12-19).

Cada hilo en una máquina propia deja allí un worktree de ~200 MB (más si instaló dependencias) y nadie lo recogía.
Medido el 19-12 a las 12:10: 49 copias de sueños ya entregados ocupaban 9,9 GB en el A1 y su disco había bajado a
3,1 GB libres de 96 (el 17-12 un disco lleno tumbó ese nodo dos horas y media); en la Maggabox había 121.

Lo que hace con cada hilo, en este orden:
  1. por ssh, en su máquina, guarda en `rescate/<hilo>` lo que tuviera sin commit o en un commit suelto. Cloudroom dice
     que al archivar «guarda el trabajo sin terminar», pero en el A1 (linux-arm64) no tiene lector de git: medido, al
     quitar el entorno la rama no llevaba el archivo nuevo. Sin esta confirmación no se quita nada;
  2. `thread archive` (se deshace con `thread unarchive`);
  3. `environment delete`: quita la carpeta ya. Solo con el 2, Cloudroom la guarda 3 días más, y a 25-50 hilos al día
     eso son 15-30 GB.

Solo hilos de los dos registros propios (código y sueños), con final anotado y parados desde hace `HORAS`; nunca los
que abre una persona, los de nube (se reutilizan: hay 10 nuevos al mes), los fijados ni los que esperan a alguien.

Uso: cloudroom_archivar.py [--seco] [--maximo N] [--horas H] [--maquina starseed-a1] [--json]
"""
from __future__ import annotations

import json
import os
import re
import shlex
import subprocess
import sys
import time

DIRECTORIO = os.path.dirname(os.path.abspath(__file__))
if DIRECTORIO not in sys.path:
    sys.path.insert(0, DIRECTORIO)

import cloudroom_lanzar as CL  # noqa: E402

#: Horas que un hilo lleva parado (y con final en el registro) antes de recoger su copia.
HORAS = float(os.environ.get("STARSEED_CLOUDROOM_ARCHIVAR_H") or 2)
#: Hilos por pasada: cada uno quita una carpeta de miles de archivos en una máquina pequeña.
POR_PASADA = int(os.environ.get("STARSEED_CLOUDROOM_ARCHIVAR_MAX") or 6)
#: Un hilo que no se deja recoger tantas veces se deja quieto (no bloquea a los demás).
MAX_INTENTOS = 3
#: `medio` de las filas que corren en una máquina propia: código y sueños.
MEDIOS_PROPIOS = frozenset({CL.MEDIO_LOCAL, "maquina"})
#: Solo se toca una carpeta que es de verdad la copia de ESE hilo.
RE_HILO = re.compile(r"^thr_[a-z0-9]{6,20}$")

#: Guarda en `refs/heads/rescate/<hilo>` lo que la copia tenga sin commit o en un commit suelto, sin tocar su rama ni
#: sus ganchos, y comprueba que el commit existe. Contesta SIN-CARPETA, LIMPIO o GUARDADO <sha>.
GUION_GUARDAR = r'''
set -u
w=%(ruta)s; h=%(hilo)s
[ -d "$w" ] || { echo SIN-CARPETA; exit 0; }
cd "$w" || exit 3
sucio=$(git status --porcelain --untracked-files=all) || exit 4
sueltos=$(git rev-list --count HEAD --not --branches --remotes) || exit 5
[ -z "$sucio" ] && [ "$sueltos" = 0 ] && { echo LIMPIO; exit 0; }
export GIT_AUTHOR_NAME=StarSeed GIT_AUTHOR_EMAIL=rescate@starseed.local
export GIT_COMMITTER_NAME=StarSeed GIT_COMMITTER_EMAIL=rescate@starseed.local
c=$(git rev-parse HEAD)
if [ -n "$sucio" ]; then
  git add -A || exit 6
  t=$(git write-tree) || exit 7
  c=$(git commit-tree "$t" -p HEAD -m "rescate: trabajo sin terminar del hilo $h de Cloudroom") || exit 8
fi
git update-ref "refs/heads/rescate/$h" "$c" || exit 9
[ "$(git rev-parse "refs/heads/rescate/$h")" = "$c" ] && git cat-file -e "$c^{tree}" || exit 10
echo "GUARDADO $c"
'''


def _num(valor):
    return float(valor) if isinstance(valor, (int, float)) and not isinstance(valor, bool) else 0.0


def parado_desde(filas, hilo):
    """PURA: cuándo acabó de verdad: lo último entre el final anotado y la última actividad del hilo (ms → s).
    Un hilo «olvidado» puede seguir trabajando un rato después de que el registro lo cerrara."""
    finales = [_num(f.get("t_final")) or _num(f.get("t")) for f in filas]
    actividad = _num(hilo.get("lastActivityAt")) or _num(hilo.get("updatedAt"))
    return max(finales + [actividad / 1000.0 if actividad > 1e11 else actividad])


def por_archivar(filas, hilos, ahora, horas=HORAS, maximo=POR_PASADA, maquina=""):
    """PURA: [(hilo, máquina)] de lo que se puede recoger ahora, primero lo que lleva más tiempo parado."""
    por_hilo = {}
    for f in filas or []:
        if isinstance(f, dict) and f.get("hilo"):
            por_hilo.setdefault(str(f["hilo"]), []).append(f)
    salida = []
    for hid, suyas in por_hilo.items():
        h = (hilos or {}).get(hid)
        if not RE_HILO.match(hid) or not isinstance(h, dict) or CL.estado_hilo(h) != "terminado":
            continue
        if not all(f.get("final") for f in suyas) or not all(f.get("medio") in MEDIOS_PROPIOS for f in suyas):
            continue
        maqs = {str(f.get("maquina") or "") for f in suyas}
        if len(maqs) != 1 or "" in maqs or (maquina and maquina not in maqs):
            continue
        if h.get("archivedAt") or h.get("archived") is True or h.get("deletedAt") or h.get("pinnedAt"):
            continue
        if h.get("environmentIsWorktree") is not True or h.get("hasPendingInteraction"):
            continue
        if str(h.get("queuedWork") or "none") != "none":
            continue
        if max(int(_num(f.get("archivar_intentos"))) for f in suyas) >= MAX_INTENTOS:
            continue
        desde = parado_desde(suyas, h)
        if ahora - desde < horas * 3600:
            continue
        salida.append((desde, hid, next(iter(maqs))))
    return [(hid, m) for _d, hid, m in sorted(salida)][:max(0, int(maximo))]


def ssh_de(maquina):
    """El ssh de una máquina propia: `f(guion) -> (código, salida)`; None si no se conoce."""
    if maquina == "starseed-a1":
        import oracle_nodo

        return lambda guion: oracle_nodo.ssh(guion, timeout=90)
    if maquina == "starseed-maggabox":
        import maggabox_medio

        return lambda guion: maggabox_medio._ssh_cmd(["bash -c " + shlex.quote(guion)], timeout=90)
    return None


def guardar_trabajo(hilo, ruta, ssh):
    """("limpio"|"guardado <sha>", "") si lo que hubiera en la copia está a salvo; ("", motivo) si no se sabe."""
    ruta = str(ruta or "")
    if not ruta:
        return "limpio", ""  # el hilo no llegó a tener copia (falló al prepararla)
    if "/worktrees/%s-" % hilo not in ruta or ".." in ruta.split("/"):
        return "", "la carpeta no es la copia de ese hilo"
    if ssh is None:
        return "", "no sé entrar en esa máquina para guardar su trabajo"
    try:
        rc, salida = ssh(GUION_GUARDAR % {"ruta": shlex.quote(ruta), "hilo": shlex.quote(hilo)})
    except Exception as e:  # noqa: BLE001 — sin ssh no se quita nada; se prueba en la próxima pasada
        return "", "ssh: %s" % type(e).__name__
    ultima = ((salida or "").strip().splitlines() or [""])[-1].strip()
    if rc == 0 and ultima in ("LIMPIO", "SIN-CARPETA"):
        return "limpio", ""
    m = re.match(r"^GUARDADO ([0-9a-f]{40,64})$", ultima)
    if rc == 0 and m:
        return "guardado %s" % m.group(1), ""
    return "", "no pude guardar su trabajo (código %s)" % rc


def recoger(hilo, info, ssh, run, cli):
    """Guarda, archiva y quita la copia de UN hilo. (estado del trabajo, error)."""
    trabajo, motivo = guardar_trabajo(hilo, (info or {}).get("environmentPath"), ssh)
    if motivo:
        return "", motivo
    _d, err = CL._json_cli(run, [cli, "thread", "archive", hilo, "--json"], timeout=90, maximo=0)
    if err:
        return trabajo, "no se dejó archivar: %s" % err
    entorno = str((info or {}).get("environmentId") or "")
    if entorno:
        _d, err = CL._json_cli(run, [cli, "environment", "delete", entorno, "--json"], timeout=90, maximo=0)
        if err:
            return trabajo, "archivado, pero su copia sigue en la máquina: %s" % err
    return trabajo, ""


def _anotar(registrar, hechos, fallidos, ahora):
    def cambiar(reg):
        for x in reg:
            hid = str(x.get("hilo")) if isinstance(x, dict) else ""
            if hid in hechos:
                x["archivado"] = ahora
                if hechos[hid].startswith("guardado "):
                    x["rescate"] = hechos[hid].split(" ", 1)[1]
            elif hid in fallidos:
                x["archivar_intentos"] = int(_num(x.get("archivar_intentos"))) + 1
                x["archivar_error"] = fallidos[hid]
    registrar(cambiar)


def pasada(aplicar=True, ahora=None, run=subprocess.run, cli=None, horas=HORAS, maximo=POR_PASADA, maquina="", ssh=None):
    """Recoge lo que toca. {"archivados": [...], "candidatos": [...], "guardados": {hilo: sha}, "errores": [...]}.
    `ssh`: f(máquina) → f(guion) → (código, salida); por defecto `ssh_de`. Un hilo roto no para a los demás."""
    import cloudroom_suenos as CS

    ahora = time.time() if ahora is None else ahora
    res = {"archivados": [], "candidatos": [], "guardados": {}, "errores": []}
    codigo, suenos = CL.leer_registro(), CS.leer_registro()
    filas = [x for x in list(codigo) + list(suenos) if isinstance(x, dict)]
    if not any(f.get("final") and not f.get("archivado") for f in filas):
        return res
    if cli is None:
        import medio_cloudroom

        cli = medio_cloudroom.cli_path()
    if not cli:
        return res
    datos, err = CL._json_cli(run, [cli, "thread", "list", "--json"], timeout=60, maximo=0)
    if datos is None:
        res["errores"].append("no pude leer los hilos (%s)" % (err or "sin respuesta"))
        return res
    hilos = CL.hilos_por_id(datos)
    pares = por_archivar(filas, hilos, ahora, horas, maximo, maquina)
    res["candidatos"] = [h for h, _m in pares]
    if not aplicar or not pares:
        return res
    hechos, fallidos, entradas = {}, {}, {}
    for hid, maq in pares:
        if maq not in entradas:
            entradas[maq] = (ssh or ssh_de)(maq)
        trabajo, motivo = recoger(hid, hilos.get(hid), entradas[maq], run, cli)
        if motivo:
            fallidos[hid] = motivo[:200]
            res["errores"].append("%s: %s" % (hid, fallidos[hid]))
            continue
        hechos[hid] = trabajo
        res["archivados"].append(hid)
        if trabajo.startswith("guardado "):
            res["guardados"][hid] = trabajo.split(" ", 1)[1]
    for registrar, suyas in ((CL._registrar, codigo), (CS._registrar, suenos)):
        if any(str(x.get("hilo")) in hechos or str(x.get("hilo")) in fallidos for x in suyas if isinstance(x, dict)):
            _anotar(registrar, hechos, fallidos, ahora)
    return res


def texto(res):
    """PURA: «recogidas 3 copias de hilos terminados», o "" si no hubo nada."""
    n = len((res or {}).get("archivados") or [])
    return "" if not n else "recogida%s %d copia%s de hilos terminados" % ("" if n == 1 else "s", n, "" if n == 1 else "s")


def main(argv):
    def valor(opcion, defecto):
        return argv[argv.index(opcion) + 1] if opcion in argv and argv.index(opcion) + 1 < len(argv) else defecto

    r = pasada(aplicar="--seco" not in argv, horas=float(valor("--horas", HORAS)), maximo=int(valor("--maximo", POR_PASADA)),
               maquina=str(valor("--maquina", "")))
    if "--json" in argv:
        print(json.dumps(r, ensure_ascii=False))
    else:
        print((("recogería: %s" % ", ".join(r["candidatos"])) if "--seco" in argv and r["candidatos"] else texto(r) or "nada que recoger")
              + "".join("\n· " + e for e in r["errores"]))
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
