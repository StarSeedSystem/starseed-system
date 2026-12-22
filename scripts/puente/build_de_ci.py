#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""(SUP1219C, 2026-12-19) La pantalla de la Mac, con el build que ya hace la CI de GitHub.

`ci.yml` hace `next build` con 8 GB de montón para cada candidato y cada publicación (unos 7 min) y sube `.next` como
artefacto `genesis-next-<sha>`. Aquí se busca el más nuevo que le sirva a esta máquina, se baja y se pone en su sitio
igual que un build propio. El A1 (12 GB en total, con el enjambre, Laya y Genesis dentro) ya no puede siempre con el
proyecto: el 19-12 un build suyo estuvo 84 min y murió con 4096 MB, con la pantalla 3 h vieja.

La idea era de octubre (IND1029), pero no funcionó nunca: la CI no subía nada (`.next` es una carpeta oculta y
upload-artifact@v4 las salta sin fallar) y la Mac le pedía a `gh` un campo que no existe y llegaba a esa línea tarde.

Los NEXT_PUBLIC_* que el navegador lleva dentro (Supabase) son variables del repo; los demás los lee el servidor de su
`.env` al arrancar, como siempre."""
import json
import os
import shutil
import subprocess
import sys
import time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

ARTEFACTO = "genesis-next-"
#: Ramas cuya CI compila lo mismo que sirve la Mac.
RAMAS = frozenset({"main", "produccion/candidato"})
CARPETA = os.path.expanduser("~/.starseed/build-ci")
#: Un run normal tarda ~25 min: pasado esto no se espera más por él.
CI_EN_MARCHA_S = 45 * 60
#: El build ocupa ~0,7 GB y el anterior se guarda hasta el cambio siguiente.
LIBRE_MIN_GB = 3.0
#: Lo que tiene que traer un `.next` entero.
PIEZAS = ("BUILD_ID", "build-manifest.json", "routes-manifest.json", "prerender-manifest.json",
          "required-server-files.json", "server", "static")
#: (A1C1222D) Lo que pidió de memoria el `next build` de la CI: {"pico_mb": N, "heap_mb": 8192}. Puede no venir.
PICO = "pico-memoria.json"


def momentos_de_main(reflog):
    """PURA. sha → cuándo (epoch) fue por última vez la cabeza de main en esta máquina.

    `reflog`: líneas «<sha> main@{<epoch>}» de `git reflog show --date=unix --format="%H %gd" main`."""
    salida = {}
    for linea in (reflog or "").splitlines():
        sha, _, resto = linea.strip().partition(" ")
        hora = resto.partition("@{")[2].rstrip("}")
        if len(sha) == 40 and hora.isdigit():
            salida[sha] = max(salida.get(sha, 0), int(hora))
    return salida


def candidatos(runs, momentos, t_build):
    """PURA. [(t, run)] de la CI con código más nuevo que el build de la Mac, del más nuevo al más viejo.

    `t` es cuándo ese commit era la cabeza de main AQUÍ: es la fecha que se le pone al build, y así lo que llegó
    después cuenta como «más nuevo que el build» y lo de antes no. Un commit que main nunca tuvo no vale."""
    utiles = []
    for r in runs or ():
        t = momentos.get(str(r.get("head_sha") or ""))
        if r.get("head_branch") in RAMAS and t is not None and (t_build is None or t > t_build):
            utiles.append((t, r))
    return sorted(utiles, key=lambda x: (x[0], str(x[1].get("created_at") or "")), reverse=True)


def en_marcha(run, ahora):
    """PURA. ¿Este run sigue corriendo y aún vale la pena esperarlo?"""
    if run.get("status") == "completed":
        return False
    try:
        import calendar
        creado = calendar.timegm(time.strptime(str(run.get("created_at")), "%Y-%m-%dT%H:%M:%SZ"))
    except ValueError:
        return False
    return ahora - creado < CI_EN_MARCHA_S


def faltan_piezas(carpeta):
    """Las piezas que le faltan a un `.next` bajado (lista vacía = entero)."""
    return [p for p in PIEZAS if not os.path.exists(os.path.join(carpeta, p))]


def pico_del_build(carpeta):
    """MB que llegó a ocupar el proceso mayor de `next build` en la CI, o None si no viene o no se entiende."""
    try:
        with open(os.path.join(carpeta, PICO), encoding="utf-8") as f:
            pico = json.load(f)["pico_mb"]
    except (OSError, ValueError, KeyError, TypeError):
        return None
    return pico if type(pico) is int and pico > 0 else None


class Medios(object):
    """Los efectos: git, gh y disco."""

    def __init__(self, raiz):
        self.raiz = raiz

    def _corre(self, orden, timeout):
        try:
            r = subprocess.run(orden, cwd=self.raiz, capture_output=True, text=True, timeout=timeout)
            return r.returncode, r.stdout, r.stderr
        except (OSError, subprocess.TimeoutExpired) as e:
            return 1, "", "%s" % type(e).__name__

    def _api(self, ruta):
        rc, salida, _ = self._corre(["gh", "api", "repos/{owner}/{repo}/" + ruta], 40)
        try:
            return json.loads(salida) if rc == 0 else {}
        except ValueError:
            return {}

    def reflog(self):
        return self._corre(["git", "reflog", "show", "--date=unix", "--format=%H %gd", "-n", "800", "main"], 30)[1]

    def runs(self):
        return self._api("actions/workflows/ci.yml/runs?per_page=12").get("workflow_runs") or []

    def tiene_artefacto(self, run, nombre):
        arts = self._api("actions/runs/%s/artifacts?per_page=50" % run.get("id")).get("artifacts") or []
        return any(a.get("name") == nombre and not a.get("expired") for a in arts)

    def bajar(self, run, nombre, destino):
        shutil.rmtree(destino, ignore_errors=True)
        os.makedirs(destino)
        rc, _, err = self._corre(["gh", "run", "download", str(run.get("id")), "-n", nombre, "-D", destino], 1500)
        return None if rc == 0 else (err.strip().splitlines() or ["gh no lo bajó"])[-1][:160]


#: sha de runs terminados que no dejaron build: no se vuelve a preguntar por ellos (el servicio vive días).
SIN_BUILD = set()


def traer(rm, ahora=None, medios=None, solo_sha=None):
    """Pone en la pantalla el build más nuevo de la CI. → (estado, detalle, datos)

    estado: «puesto» (Genesis ya sirve ese build), «esperar» (la CI lo está compilando), «nada» o «fallo».
    `rm`: el módulo reconstruir_mando. `solo_sha`: únicamente el build de ese commit. Nunca lanza."""
    if medios is None:
        import sin_red_en_pruebas
        if sin_red_en_pruebas.en_pruebas() or rm.copia_ajena():
            return "nada", "ni en pruebas ni desde otra copia del repo se toca la pantalla", None
    ahora = time.time() if ahora is None else ahora
    m = medios or Medios(rm.RAIZ)
    try:
        ns = rm.mtime_del_build()
        utiles = candidatos(m.runs(), momentos_de_main(m.reflog()), None if ns is None or solo_sha else ns / 1e9)
        if solo_sha:
            utiles = [(t, r) for t, r in utiles if r.get("head_sha") == solo_sha]
        espera = None
        for t, run in utiles[:5]:
            sha = run["head_sha"]
            if sha in SIN_BUILD:
                continue
            if not m.tiene_artefacto(run, ARTEFACTO + sha):
                if en_marcha(run, ahora):
                    espera = espera or sha
                elif run.get("status") == "completed":
                    SIN_BUILD.add(sha)
                continue
            libre = rm.espacio_libre_gb()
            if libre is not None and libre < LIBRE_MIN_GB:
                return "fallo", "el build de la CI (%s) está listo, pero solo quedan %.1f GB libres" % (sha[:10], libre), None
            return _poner(rm, m, t, run, sha)
        if espera:
            return "esperar", "la CI lo está compilando (%s)" % espera[:10], None
        return "nada", "la CI no tiene un build más nuevo", None
    except Exception as e:  # noqa: BLE001 — sin la CI se sigue como antes (A1 o Mac)
        return "fallo", "build de la CI: %s: %s" % (type(e).__name__, str(e)[:160]), None


def _poner(rm, m, t, run, sha):
    tmp = os.path.join(CARPETA, sha[:12])
    error = m.bajar(run, ARTEFACTO + sha, tmp)
    faltan = [] if error else faltan_piezas(tmp)
    if error or faltan:
        shutil.rmtree(tmp, ignore_errors=True)
        return "fallo", "el build de la CI (%s) no llegó entero: %s" % (sha[:10], error or "sin " + ", ".join(faltan)), None
    rm.devolver_cache()
    destino = os.path.join(rm.RAIZ, rm.DIST_BUILD)
    shutil.rmtree(destino, ignore_errors=True)
    shutil.move(tmp, destino)
    rm.marcar_listo(dist=rm.DIST_BUILD, inicio=t)
    build_id = rm.id_del_build(dist=rm.DIST_BUILD) or "?"
    # Sin `huella_construida`: la huella lleva las fechas de los archivos de aquí y este build no salió de ellos. Manda
    # la fecha del build (`cuantas_mas_nuevas`).
    pico = pico_del_build(destino)
    medido = {} if pico is None else {"pico_build_mb": pico}  # sin medida nueva se conserva la última
    rm._guardar(dict(rm._leer_estado(), estado="al-dia", ok=True, t=time.time(), error=None, por_memoria=False,
                     huella_construida=None, visto=time.strftime("%Y-%m-%d %H:%M:%S"), de_la_ci=sha, **medido))
    rm.reiniciar_mando()
    return "puesto", "build %s de la CI (commit %s)" % (build_id[:12], sha[:10]), (sha, build_id)
