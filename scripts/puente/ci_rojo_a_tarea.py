"""CI en rojo → tarea de arreglo con el registro del fallo (SUP1128A).

El 28-11 la autopublicación quedó «bloqueado · CI en rojo» de las 10:43 a las 15:00 con 72 commits
sin publicar y nadie abrió una tarea. Este módulo lee el registro del run fallido (`gh run view
--log-failed`), extrae los fallos y escribe una cola con como mucho 3 tareas de arreglo.

PURO: `fallos_de_registro`, `tareas_de`, `clave`. EFECTOS: `una_pasada` (gh, disco, canal principal).
Aún NO está conectado a ningún servicio: se lanza a mano con `python3 scripts/puente/ci_rojo_a_tarea.py
--una-pasada`. Los arreglos pasan por la puerta de `puerta_arreglos.py` (no se cambia aquí).
"""
import argparse
import json
import os
import re
import subprocess
import sys
import time

AQUI = os.path.dirname(os.path.abspath(__file__))
HOME = os.path.expanduser("~/.starseed/produccion")
ESTADO = os.path.join(HOME, "autopublicar-estado.json")
MARCA = os.path.join(HOME, "ci-rojo-tareas.json")
OLAS = os.path.join(AQUI, "..", "..", "starseed_memory_root", "olas")
TOPE = 3
EXTRACTO = 1500
SELLO = re.compile(r"^\d{4}-\d\d-\d\dT[\d:.]+Z\s?")
CARGO_ERR = re.compile(r"^\s*error(\[E\d+\])?: (?P<m>.+)$")
CARGO_FLECHA = re.compile(r"^\s*--> (?P<a>[^\s:]+):(?P<l>\d+)")
VITEST = re.compile(r"^\s*FAIL\s+(?P<a>\S+\.\w+)")
VITEST_MSG = re.compile(r"^\s*(?:\w*Error|AssertionError)\b.*$")
TSC = re.compile(r"^(?P<a>[^\s(]+)\((?P<l>\d+),\d+\): error (?P<m>TS\d+: .+)$")
BUILD = re.compile(r"^\s*(Failed to compile|Module not found|Type error:)(?P<m>.*)$")
BUILD_ARCH = re.compile(r"^\./(?P<a>\S+\.\w+)(?::(?P<l>\d+))?")


def _partes(linea):
    """`trabajo \\t paso \\t sello texto` de `--log-failed`; sin tabuladores, todo es texto."""
    p = linea.split("\t", 2)
    if len(p) == 3:
        return p[0].strip(), p[1].strip(), SELLO.sub("", p[2]).rstrip()
    return "", "", SELLO.sub("", linea).rstrip()


def fallos_de_registro(texto):
    """→ [{trabajo, paso, tipo, archivo, linea, mensaje}] en el orden del registro."""
    fallos, cargo, vitest, build = [], None, None, False
    for crudo in (texto or "").splitlines():
        trabajo, paso, linea = _partes(crudo)
        ctx = {"trabajo": trabajo, "paso": paso}
        m = CARGO_FLECHA.match(linea)
        if m and cargo:
            fallos.append({**ctx, "tipo": "cargo", "archivo": m["a"], "linea": int(m["l"]), "mensaje": cargo})
            cargo = None
            continue
        m = CARGO_ERR.match(linea)
        if m and not m["m"].startswith("could not compile"):
            cargo = linea.strip()
            continue
        m = TSC.match(linea)
        if m:
            fallos.append({**ctx, "tipo": "tsc", "archivo": m["a"], "linea": int(m["l"]), "mensaje": m["m"]})
            continue
        m = VITEST.match(linea)
        if m:
            vitest = {**ctx, "tipo": "vitest", "archivo": m["a"], "linea": None, "mensaje": linea.strip()}
            fallos.append(vitest)
            continue
        if vitest and VITEST_MSG.match(linea):
            vitest["mensaje"] = linea.strip()
            vitest = None
            continue
        if BUILD.match(linea):
            build = True
            continue
        m = BUILD_ARCH.match(linea)
        if build and m:
            fallos.append({**ctx, "tipo": "build", "archivo": m["a"], "linea": int(m["l"] or 0) or None,
                           "mensaje": "fallo de next build"})
            build = False
    return fallos


def clave(sha, fallo):
    return "%s:%s:%s:%s" % (str(sha)[:8], fallo["tipo"], fallo["archivo"], fallo.get("linea") or 0)


def _prueba_de(archivo):
    m = re.match(r"^(?P<d>.*)/(?P<n>[^/]+)\.(?:ts|tsx)$", archivo)
    if m and ".test" not in archivo:
        return "%s/__tests__/%s.test.ts" % (m["d"], m["n"])
    return None


def tareas_de(fallos, sha, ahora):
    """Como mucho TOPE tareas, sin repetir clave, con el formato de las colas de `olas/`."""
    dia, vistas, tareas = time.strftime("%y%m%d", time.localtime(ahora)), set(), []
    for f in fallos:
        k = clave(sha, f)
        if k in vistas or len(tareas) >= TOPE:
            continue
        vistas.add(k)
        archivos = [a for a in (f["archivo"], _prueba_de(f["archivo"])) if a]
        extracto = ("[%s · %s] %s (%s:%s)" % (f["trabajo"], f["paso"], f["mensaje"], f["archivo"], f["linea"]))[:EXTRACTO]
        tareas.append({
            "id": "CIR%s%d" % (dia, len(tareas) + 1), "ola": "arreglos-ci", "prioridad": 99,
            "titulo": "CI en rojo (%s): %s" % (str(sha)[:8], f["archivo"]), "archivos": archivos, "depende": [],
            "prompt": "El CI de produccion/candidato (sha %s) falló en %s. Registro del fallo:\n%s\n"
                      "Arregla la causa; NUNCA borres pruebas, comandos ni permisos para que pase."
                      % (str(sha)[:8], f["tipo"], extracto)})
    return tareas


def _leer(ruta, defecto):
    try:
        with open(ruta, encoding="utf-8") as fh:
            return json.load(fh)
    except (OSError, ValueError):
        return defecto


def _gh(cmd):
    return subprocess.run(cmd, capture_output=True, text=True, timeout=120).stdout


def una_pasada(estado=ESTADO, marca=MARCA, olas=OLAS, ejecutar=_gh, ahora=None):
    """Una vez por sha: baja el registro, escribe la cola y avisa. Devuelve la ruta de la cola o None."""
    est, ahora = _leer(estado, {}), ahora or time.time()
    sha = str(est.get("sha") or "")
    if est.get("fase") != "bloqueado" or "CI en rojo" not in str(est.get("detalle") or "") or not sha:
        return None
    hechas = _leer(marca, {})
    if sha in hechas:
        return None
    runs = json.loads(ejecutar(["gh", "run", "list", "--branch", "produccion/candidato", "--json",
                                "databaseId,headSha,conclusion"]) or "[]")
    run = next((r for r in runs if str(r.get("headSha", "")).startswith(sha[:8]) and r.get("conclusion") == "failure"), None)
    if not run:
        return None
    tareas = tareas_de(fallos_de_registro(ejecutar(["gh", "run", "view", str(run["databaseId"]), "--log-failed"])), sha, ahora)
    if not tareas:
        return None
    ruta = os.path.join(olas, "cola-arreglos-ci-%s.json" % sha[:8])
    os.makedirs(olas, exist_ok=True)
    with open(ruta, "w", encoding="utf-8") as fh:
        json.dump({"ola": "arreglos-ci", "tareas": tareas}, fh, ensure_ascii=False, indent=1)
    hechas[sha] = [clave(sha, {"tipo": "x", "archivo": t["id"]}) for t in tareas]
    os.makedirs(os.path.dirname(marca) or ".", exist_ok=True)
    with open(marca, "w", encoding="utf-8") as fh:
        json.dump(hechas, fh)
    ejecutar([sys.executable, os.path.join(AQUI, "sincronizador_direccion.py"), "publicar-canal", "--canal", "principal",
              "--de", "director-produccion", "--origen", "mac", "--texto",
              "CI en rojo (%s): abrí %d tarea(s) de arreglo en %s" % (sha[:8], len(tareas), os.path.basename(ruta))])
    return ruta


if __name__ == "__main__":
    ap = argparse.ArgumentParser(prog="ci_rojo_a_tarea")
    ap.add_argument("--una-pasada", action="store_true", required=True)
    ap.parse_args()
    print(una_pasada() or "nada que hacer")
