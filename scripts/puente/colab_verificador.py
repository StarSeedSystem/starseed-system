#!/usr/bin/env python3
"""Verificador de main en Google Colab (2026-12-14).

Colab hace un TRABAJO SUELTO de verdad: clona el repo público, instala dependencias, corre la comprobación de
tipos completa (`tsc`) y las pruebas completas (`vitest`) del commit de main. La Mac de 8 GB no puede con
ninguna de las dos; el entorno de Colab sin GPU tiene 8 CPU y 50 GB de RAM.

Reglas: un solo trabajo por la API oficial (`medio_colab.trabajo`); sin SSH, sin túneles y sin trabajadores
permanentes. El código que viaja a Colab NO lleva credenciales (el repo es público y se clona sin ellas).

Archivos (en starseed_memory_root/salud/):
  · colab-verificacion.json — la última verificación
  · colab-trabajos.jsonl    — historial de trabajos
  · colab-verificador.lock  — cerrojo (un trabajo a la vez; caduca a las 2 h)

CLI: python3 scripts/puente/colab_verificador.py estado | debe-correr | ejecutar [--forzar] [--sha X]
"""
from __future__ import annotations

import argparse
import json
import os
import re
import subprocess
import sys
import time
from datetime import datetime, timezone

DIRECTORIO = os.path.dirname(os.path.abspath(__file__))
RAIZ = os.environ.get("STARSEED_ROOT") or os.path.dirname(os.path.dirname(DIRECTORIO))

REPO_URL = "https://github.com/StarSeedSystem/starseed-system.git"
ESPERA_ENTRE_TRABAJOS_S = 3 * 3600
CERROJO_CADUCA_S = 2 * 3600
TOPE_TRABAJO_S = 3600
MAX_PRIMEROS = 30
TIPO = "verificacion-main"
REGISTRO_LANZADOR = "/tmp/starseed-colab.log"

_RX_SHA = re.compile(r"^[0-9a-f]{7,40}$")

#: Lo que corre DENTRO de Colab. `__SHA__` se sustituye por el sha ya validado (solo hex).
PLANTILLA_COLAB = r'''
import json, os, re, subprocess, time

SHA = __SHA__
URL = __URL__
MAX = __MAX__
t_inicio = time.time()
res = {"sha": SHA, "tsc": None, "vitest": None, "pasos": {}, "error": ""}


def correr(nombre, cmd, tope, env_extra=None, cwd=None):
    t0 = time.time()
    entorno = dict(os.environ)
    entorno.update(env_extra or {})
    try:
        p = subprocess.run(cmd, cwd=cwd, env=entorno, capture_output=True, text=True, timeout=tope)
        rc, salida = p.returncode, (p.stdout or "") + "\n" + (p.stderr or "")
    except subprocess.TimeoutExpired as e:
        rc, salida = -9, "tope de %d s superado" % tope
    res["pasos"][nombre] = {"segundos": round(time.time() - t0, 1), "codigo": rc}
    return rc, salida


def terminar():
    res["segundos"] = round(time.time() - t_inicio, 1)
    texto = json.dumps(res, ensure_ascii=False)
    os.makedirs("/content", exist_ok=True)
    with open("/content/mg_resultado.json", "w", encoding="utf-8") as f:
        f.write(texto)
    print(texto)


rc, sal = correr("clonar", ["git", "clone", "--quiet", URL, "repo"], 600)
if rc != 0:
    res["error"] = "no pude clonar el repo: " + sal.strip()[-200:]
    terminar()
    raise SystemExit(0)
rc, sal = correr("checkout", ["git", "checkout", "--quiet", SHA], 120, cwd="repo")
if rc != 0:
    res["error"] = "no existe el commit " + SHA[:7] + " en el repo público: " + sal.strip()[-200:]
    terminar()
    raise SystemExit(0)
rc, sal = correr("instalar", ["npm", "ci", "--ignore-scripts", "--no-audit", "--no-fund"], 900, cwd="repo")
if rc != 0:
    res["error"] = "npm ci falló: " + sal.strip()[-300:]
    terminar()
    raise SystemExit(0)

rc, sal = correr("tsc", ["npx", "tsc", "--noEmit", "-p", "tsconfig.json"], 1200,
                 {"NODE_OPTIONS": "--max-old-space-size=16384"}, cwd="repo")
if rc == -9:
    res["tsc"] = {"errores": None, "primeros": [], "nota": sal.strip()}
else:
    errores = []
    for linea in sal.splitlines():
        m = re.match(r"^(.+?)\((\d+),\d+\): error (TS\d+)", linea.strip())
        if m:
            errores.append("%s(%s): %s" % (m.group(1), m.group(2), m.group(3)))
    res["tsc"] = {"errores": len(errores), "primeros": errores[:MAX]}

rc, sal = correr("vitest", ["npx", "vitest", "run", "--reporter=json", "--outputFile=/tmp/vitest.json"], 1200,
                 {"NODE_ENV": "test"}, cwd="repo")
try:
    with open("/tmp/vitest.json", encoding="utf-8") as f:
        v = json.load(f)
    primeros = []
    for arch in v.get("testResults", []):
        nombre_arch = str(arch.get("name", "")).split("/repo/")[-1]
        for t in arch.get("assertionResults", []):
            if t.get("status") == "failed":
                primeros.append("%s :: %s" % (nombre_arch, t.get("fullName") or t.get("title")))
        if arch.get("status") == "failed" and not arch.get("assertionResults"):
            primeros.append("%s :: no pudo cargarse" % nombre_arch)
    res["vitest"] = {"archivos": len(v.get("testResults", [])), "pasan": int(v.get("numPassedTests", 0)),
                     "fallan": int(v.get("numFailedTests", 0)), "primeros": primeros[:MAX]}
except Exception as e:
    res["vitest"] = {"archivos": 0, "pasan": 0, "fallan": None, "primeros": [],
                     "nota": "sin informe de vitest (%s)" % (sal.strip()[-200:] or type(e).__name__)}
terminar()
'''


def codigo_trabajo(sha: str) -> str:
    """Texto Python que corre DENTRO de Colab para verificar `sha`."""
    sha = str(sha or "").strip().lower()
    if not _RX_SHA.match(sha):
        raise ValueError("sha no válido")
    return (PLANTILLA_COLAB.replace("__SHA__", json.dumps(sha)).replace("__URL__", json.dumps(REPO_URL))
            .replace("__MAX__", str(MAX_PRIMEROS)))


# ── archivos ─────────────────────────────────────────────────────────────────
def _salud(raiz=None) -> str:
    return os.path.join(raiz or RAIZ, "starseed_memory_root", "salud")


def ruta_verificacion(raiz=None) -> str:
    return os.path.join(_salud(raiz), "colab-verificacion.json")


def ruta_trabajos(raiz=None) -> str:
    return os.path.join(_salud(raiz), "colab-trabajos.jsonl")


def ruta_cerrojo(raiz=None) -> str:
    return os.path.join(_salud(raiz), "colab-verificador.lock")


def _iso(t: float) -> str:
    return datetime.fromtimestamp(t, timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def leer_verificacion(raiz=None):
    try:
        with open(ruta_verificacion(raiz), encoding="utf-8") as f:
            d = json.load(f)
        return d if isinstance(d, dict) else None
    except (OSError, ValueError):
        return None


def leer_trabajos(raiz=None) -> list:
    out = []
    try:
        with open(ruta_trabajos(raiz), encoding="utf-8") as f:
            for linea in f:
                try:
                    d = json.loads(linea)
                except ValueError:
                    continue
                if isinstance(d, dict):
                    out.append(d)
    except OSError:
        pass
    return out


def guardar_verificacion(datos: dict, raiz=None) -> None:
    """Escritura atómica: archivo temporal + replace."""
    ruta = ruta_verificacion(raiz)
    os.makedirs(os.path.dirname(ruta), exist_ok=True)
    tmp = "%s.%d.tmp" % (ruta, os.getpid())
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(datos, f, ensure_ascii=False, indent=1)
    os.replace(tmp, ruta)


def anotar_trabajo(entrada: dict, raiz=None) -> None:
    ruta = ruta_trabajos(raiz)
    os.makedirs(os.path.dirname(ruta), exist_ok=True)
    with open(ruta, "a", encoding="utf-8") as f:
        f.write(json.dumps(entrada, ensure_ascii=False) + "\n")


# ── cerrojo ──────────────────────────────────────────────────────────────────
def cerrojo_activo(raiz=None, ahora=None) -> bool:
    ahora = time.time() if ahora is None else ahora
    try:
        return ahora - os.path.getmtime(ruta_cerrojo(raiz)) < CERROJO_CADUCA_S
    except OSError:
        return False


def tomar_cerrojo(raiz=None, ahora=None) -> bool:
    """True si lo tomó. Uno vivo (< 2 h) lo impide; uno caducado se reemplaza."""
    ahora = time.time() if ahora is None else ahora
    ruta = ruta_cerrojo(raiz)
    os.makedirs(os.path.dirname(ruta), exist_ok=True)
    if os.path.exists(ruta):
        if cerrojo_activo(raiz, ahora):
            return False
        try:
            os.remove(ruta)
        except OSError:
            return False
    try:
        fd = os.open(ruta, os.O_CREAT | os.O_EXCL | os.O_WRONLY)
    except OSError:
        return False
    with os.fdopen(fd, "w") as f:
        f.write("%d %s\n" % (os.getpid(), _iso(ahora)))
    return True


def soltar_cerrojo(raiz=None) -> None:
    try:
        os.remove(ruta_cerrojo(raiz))
    except OSError:
        pass


# ── decidir ──────────────────────────────────────────────────────────────────
def sha_de_main(raiz=None) -> str:
    """Sha de origin/main en la raíz del repo; '' si no se puede leer."""
    try:
        p = subprocess.run(["git", "rev-parse", "origin/main"], cwd=raiz or RAIZ, capture_output=True, text=True,
                           timeout=15, stdin=subprocess.DEVNULL)
        s = p.stdout.strip().lower()
        return s if p.returncode == 0 and _RX_SHA.match(s) else ""
    except Exception:  # noqa: BLE001
        return ""


def debe_correr(sha=None, forzar=False, raiz=None, ahora=None, leer_sha=None) -> tuple:
    """-> (bool, motivo en llano). `forzar` salta el sha repetido y la espera, nunca el cerrojo."""
    ahora = time.time() if ahora is None else ahora
    sha = (sha or (leer_sha or sha_de_main)(raiz) or "").strip().lower()
    if not sha:
        return False, "no pude leer el commit de origin/main"
    if cerrojo_activo(raiz, ahora):
        return False, "ya hay un trabajo de Colab en marcha (cerrojo de menos de 2 h)"
    if forzar:
        return True, "forzado para %s" % sha[:7]
    previa = leer_verificacion(raiz)
    if previa and str(previa.get("sha", "")).startswith(sha[:7]) and isinstance(previa.get("tsc"), dict):
        return False, "main %s ya está verificado" % sha[:7]
    ultimos = [t.get("t") for t in leer_trabajos(raiz) if t.get("tipo") == TIPO and isinstance(t.get("t"), (int, float))]
    if ultimos and ahora - max(ultimos) < ESPERA_ENTRE_TRABAJOS_S:
        mins = int((ahora - max(ultimos)) / 60)
        return False, "el último trabajo empezó hace %d min (espera mínima 3 h)" % mins
    return True, "main %s sin verificar" % sha[:7]


# ── ejecutar ─────────────────────────────────────────────────────────────────
def interpretar_salida(salida: str):
    """Última línea de la salida que sea un JSON con la forma del verificador, o None."""
    for linea in reversed((salida or "").strip().splitlines()):
        linea = linea.strip()
        if not linea.startswith("{"):
            continue
        try:
            d = json.loads(linea)
        except ValueError:
            continue
        if isinstance(d, dict) and "tsc" in d and "vitest" in d:
            return d
    return None


def _resumen(d: dict, key: str, campos: tuple) -> dict:
    x = d.get(key) if isinstance(d.get(key), dict) else None
    if x is None:
        return {c: None for c in campos} | {"primeros": []}
    out = {c: x.get(c) for c in campos}
    out["primeros"] = [str(p) for p in (x.get("primeros") or [])][:MAX_PRIMEROS]
    return out


def construir_resultado(sha: str, inicio: float, trabajo_res: dict, datos: dict | None) -> dict:
    segundos = int(trabajo_res.get("segundos") or 0)
    r = {"sha": sha, "cuando": _iso(inicio), "segundos": segundos, "ok": False,
         "tsc": {"errores": None, "primeros": []},
         "vitest": {"archivos": None, "pasan": None, "fallan": None, "primeros": []}, "motivo": ""}
    if not trabajo_res.get("ok"):
        r["motivo"] = "Colab no completó el trabajo: %s" % (trabajo_res.get("motivo") or "sin motivo")
        return r
    if datos is None:
        r["motivo"] = "Colab respondió sin el resultado esperado"
        return r
    r["tsc"] = _resumen(datos, "tsc", ("errores",))
    r["vitest"] = _resumen(datos, "vitest", ("archivos", "pasan", "fallan"))
    if datos.get("error"):
        r["motivo"] = str(datos["error"])[:300]
        return r
    e, f = r["tsc"]["errores"], r["vitest"]["fallan"]
    if e is None or f is None:
        r["motivo"] = "faltó medir %s" % ("tsc" if e is None else "vitest")
    elif e or f:
        r["motivo"] = "%d error(es) de tipos y %d prueba(s) que fallan" % (e, f)
    else:
        r["ok"] = True
    return r


def ejecutar(sha=None, forzar=False, raiz=None, ahora=None, correr_trabajo=None, leer_sha=None) -> dict:
    """Un trabajo suelto en Colab. Nunca lanza: los fallos quedan como ok:false con motivo."""
    inicio = time.time() if ahora is None else ahora
    sha = (sha or (leer_sha or sha_de_main)(raiz) or "").strip().lower()
    base = {"sha": sha, "cuando": _iso(inicio), "segundos": 0, "ok": False,
            "tsc": {"errores": None, "primeros": []},
            "vitest": {"archivos": None, "pasan": None, "fallan": None, "primeros": []}, "motivo": ""}
    try:
        if not _RX_SHA.match(sha):
            base["motivo"] = "no hay un commit válido que verificar"
            return base
        if not forzar:
            quiere, motivo = debe_correr(sha, False, raiz, inicio, leer_sha)
            if not quiere:
                base["motivo"] = "no corrió: %s" % motivo
                return base
        if not tomar_cerrojo(raiz, inicio):
            base["motivo"] = "no corrió: ya hay un trabajo de Colab en marcha"
            return base
        try:
            if correr_trabajo is None:
                import medio_colab
                correr_trabajo = medio_colab.trabajo_largo
            try:
                tr = correr_trabajo(codigo_trabajo(sha), gpu=False, tope_s=TOPE_TRABAJO_S)
            except Exception as e:  # noqa: BLE001
                tr = {"ok": False, "salida": "", "segundos": 0, "motivo": "%s" % type(e).__name__}
            res = construir_resultado(sha, inicio, tr if isinstance(tr, dict) else {}, interpretar_salida(
                (tr or {}).get("salida", "") if isinstance(tr, dict) else ""))
            guardar_verificacion(res, raiz)
            anotar_trabajo({"tipo": TIPO, "sha": sha, "cuando": res["cuando"], "t": inicio,
                            "segundos": res["segundos"], "ok": res["ok"]}, raiz)
            return res
        finally:
            soltar_cerrojo(raiz)
    except Exception as e:  # noqa: BLE001
        base["motivo"] = "fallo interno del verificador (%s)" % type(e).__name__
        return base


# ── texto corto para los medidores ───────────────────────────────────────────
def hace(segundos: float) -> str:
    s = max(0, int(segundos))
    if s < 3600:
        return "hace %d min" % max(1, s // 60)
    if s < 86400:
        return "hace %d h" % (s // 3600)
    return "hace %d d" % (s // 86400)


def _epoca(texto) -> float | None:
    try:
        return datetime.strptime(str(texto), "%Y-%m-%dT%H:%M:%SZ").replace(tzinfo=timezone.utc).timestamp()
    except ValueError:
        return None


def texto_ultima(raiz=None, ahora=None) -> str:
    ahora = time.time() if ahora is None else ahora
    v = leer_verificacion(raiz)
    if not v or not v.get("sha"):
        return "sin verificar todavía"
    cuando = _epoca(v.get("cuando"))
    cuando_txt = hace(ahora - cuando) if cuando else "sin fecha"
    tsc, vit = v.get("tsc") or {}, v.get("vitest") or {}
    if tsc.get("errores") is None or vit.get("fallan") is None:
        return "main %s · no se pudo verificar (%s) · %s" % (str(v["sha"])[:7], (v.get("motivo") or "sin motivo")[:80], cuando_txt)
    total = int(vit.get("pasan") or 0) + int(vit.get("fallan") or 0)
    return "main %s · tsc %d · vitest %d/%d · %s" % (str(v["sha"])[:7], tsc["errores"], vit.get("pasan") or 0, total, cuando_txt)


def trabajos_de_hoy(raiz=None, ahora=None) -> int:
    ahora = time.time() if ahora is None else ahora
    dia = datetime.fromtimestamp(ahora).date()
    return sum(1 for t in leer_trabajos(raiz)
               if isinstance(t.get("t"), (int, float)) and datetime.fromtimestamp(t["t"]).date() == dia)


# ── lanzar desde el director de flujo ────────────────────────────────────────
def lanzar_en_segundo_plano(raiz=None, popen=None) -> int:
    """Arranca `ejecutar` desacoplado (sesión propia) y vuelve ya; devuelve el pid."""
    popen = popen or subprocess.Popen
    log = open(REGISTRO_LANZADOR, "ab")
    try:
        p = popen([sys.executable, os.path.join(DIRECTORIO, "colab_verificador.py"), "ejecutar"],
                  cwd=raiz or RAIZ, stdin=subprocess.DEVNULL, stdout=log, stderr=log, start_new_session=True)
    finally:
        log.close()
    return getattr(p, "pid", 0)


def _main(argv=None) -> int:
    p = argparse.ArgumentParser(description="Verificador de main en Google Colab")
    sub = p.add_subparsers(dest="cmd", required=True)
    sub.add_parser("estado")
    sub.add_parser("debe-correr")
    e = sub.add_parser("ejecutar")
    e.add_argument("--forzar", action="store_true")
    e.add_argument("--sha")
    a = p.parse_args(argv)
    if a.cmd == "estado":
        print(json.dumps(leer_verificacion() or {"motivo": "sin verificar todavía"}, ensure_ascii=False, indent=1))
        return 0
    if a.cmd == "debe-correr":
        si, motivo = debe_correr()
        print("%s · %s" % ("sí" if si else "no", motivo))
        return 0
    r = ejecutar(sha=a.sha, forzar=a.forzar)
    print(json.dumps(r, ensure_ascii=False, indent=1))
    return 0 if r["ok"] else 1


if __name__ == "__main__":
    sys.exit(_main())
