#!/usr/bin/env python3
"""Cada nodo Linux cuida su propio disco, sin depender de la Mac (LIM0101A).

POR QUÉ. El 27-12 el A1 se quedó al 100 %: OpenCode, abierto desde Cloudroom con la cuenta `ubuntu`, guardó en cada
mensaje una copia de los cambios de 2.149 archivos del repositorio (hasta 37 MB por mensaje; 11,6 de 12,6 GB en 61
conversaciones). La cuenta del enjambre no lo hacía y nadie miraba la otra. Y la única vigilancia corría en la Mac.

Corre en el nodo cada 30 min (`starseed-limpieza.timer`, como root; no necesita nada más del repositorio):

  1. PREVENIR, siempre: `"snapshot": false` en la configuración de OpenCode de cada cuenta que lo use. Si alguien lo
     puso en `true` a mano, se respeta y se dice.
  2. SIEMPRE: bibliotecas temporales que OpenCode deja en /tmp en cada arranque, de más de 6 h y sin nadie usándolas.
  3. CON POCO SITIO (< 15 % libre): solo cachés que se rehacen solas (npm, pip, go, paquetes de apt, registros viejos).
  4. HISTORIAL DE OPENCODE de más de 3 GB: se guarda un resumen comprobado (qué se pidió, qué contestó, modelo y
     tokens) y se quita el original. SOLO si `/etc/starseed/limpieza.json` dice `{"historial_opencode": true}`, que es
     la palabra de Maggasukha; sin eso, se propone. Nunca con OpenCode abierto.
  5. AVISAR por Telegram si aun así queda < 10 %, con lo que más ocupa, como mucho cada 6 h.

Todo lo demás (contenedores, modelos, datos, producciones) nunca se toca: se mide y se propone.

    limpieza_nodo.py [--simular]          # --simular: dice qué haría; no borra, no escribe y no avisa
    limpieza_nodo.py resumir <opencode.db> <salida.jsonl.gz>     # solo el resumen comprobado; no borra
"""
from __future__ import annotations

import glob
import gzip
import json
import os
import re
import shutil
import sqlite3
import subprocess
import sys
import time

GB = 1e9
BAJO, AVISO = 0.15, 0.10
HISTORIAL_MAX_GB = 3.0
EDAD_LIB_S, ENTRE_AVISOS_S = 6 * 3600, 6 * 3600
CONFIG = "/etc/starseed/limpieza.json"
ESTADO = "/var/lib/starseed/limpieza-nodo.json"
RESUMENES = "/var/lib/starseed/historial-opencode"
#: Solo ese nombre exacto: punto, 16 hexadecimales, ocho ceros.
LIB_OPENCODE = re.compile(r"^\.[0-9a-f]{16}-0{8}\.(so|node|dylib)$")
#: Carpetas de cada cuenta que se rehacen solas → programa que no puede estar en marcha.
CACHES = {".npm/_cacache": r"(^|[ /])np[mx]( |$|-cli)", ".cache/pip": r"(^|[ /])pip3?( |$)|-m pip ",
          ".cache/go-build": r"(^|[ /])go (build|run|test|install)"}
#: Solo se miden y se proponen.
PESADOS = ("/var/lib/containerd", "/var/lib/docker", "/var/lib/containers", "/srv", "/opt", "/var/log", "/tmp")
OPENCODE = r"(^|/)opencode(\.exe)?( |$)"


# ── Decisiones puras ─────────────────────────────────────────────────────────

def nivel(libre, total):
    """PURA. «bien» | «bajo» (< 15 %) | «aviso» (< 10 %). Sin medida, «bien»: ante la duda no se borra."""
    if not libre and not total or not total:
        return "bien"
    parte = libre / total
    return "aviso" if parte < AVISO else "bajo" if parte < BAJO else "bien"


def con_snapshot_apagado(texto):
    """PURA. (texto nuevo | None, motivo). None = no hay que escribir nada."""
    try:
        datos = json.loads(texto) if texto.strip() else {}
    except ValueError:
        return None, "ilegible"  # lleva comentarios o está roto: no se reescribe a ciegas
    if not isinstance(datos, dict):
        return None, "ilegible"
    if "snapshot" in datos:
        return None, "ya apagado" if datos["snapshot"] is False else "encendido a mano"
    return json.dumps({**datos, "snapshot": False}, ensure_ascii=False, indent=2) + "\n", "apagado ahora"


def bibliotecas_sueltas(entradas, abiertos, ahora):
    """PURA. De [(ruta, mtime)], las que OpenCode dejó hace más de 6 h y nadie tiene abiertas."""
    return [r for r, m in entradas
            if LIB_OPENCODE.match(os.path.basename(r)) and ahora - m > EDAD_LIB_S and r not in abiertos]


def decidir_historial(bytes_db, permitido, abierto):
    """PURA. «nada» | «proponer» | «esperar» | «resumir»."""
    if bytes_db / GB < HISTORIAL_MAX_GB:
        return "nada"
    if permitido is not True:
        return "proponer"
    return "esperar" if abierto else "resumir"


# ── Lo que mira la máquina ───────────────────────────────────────────────────

def procesos():
    """Líneas de orden de todo lo que corre, sin esta pasada. None = no se pudo saber."""
    fuera = []
    try:
        for pid in os.listdir("/proc"):
            if pid.isdigit() and int(pid) != os.getpid():
                try:
                    with open("/proc/%s/cmdline" % pid, "rb") as f:
                        fuera.append(f.read().replace(b"\0", b" ").decode("utf-8", "replace").strip())
                except OSError:
                    pass
    except OSError:
        return None
    return fuera


def en_marcha(patron, lineas):
    """PURA. Sin saber qué corre, se da por en marcha."""
    return lineas is None or any(re.search(patron, x) for x in lineas)


def abiertos():
    """Archivos que algún proceso tiene abiertos o cargados en memoria."""
    fuera = set()
    for enlace in glob.glob("/proc/[0-9]*/fd/*"):
        try:
            fuera.add(os.readlink(enlace))
        except OSError:
            pass
    for mapa in glob.glob("/proc/[0-9]*/maps"):
        try:
            with open(mapa, encoding="utf-8", errors="replace") as f:
                fuera.update(x.split(None, 5)[5].strip() for x in f if "/" in x and len(x.split(None, 5)) == 6)
        except OSError:
            pass
    return fuera


def tamano(ruta):
    """Bytes reales en disco, sin salir de ese disco. 0 si no está o no dio tiempo."""
    try:
        r = subprocess.run(["du", "-sxB1", ruta], capture_output=True, text=True, timeout=120)
        return int(r.stdout.split()[0])
    except (OSError, ValueError, IndexError, subprocess.SubprocessError):
        return 0


def casas():
    return [c for c in ["/root", *sorted(glob.glob("/home/*"))] if os.path.isdir(c) and not os.path.islink(c)]


def _escribir(ruta, texto, como=None):
    """Atómico. `como`: archivo o carpeta de quien se copian el dueño y, si es archivo, los permisos."""
    tmp = ruta + ".limpieza.tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        f.write(texto)
    if como:
        s = os.stat(como)
        os.chown(tmp, s.st_uid, s.st_gid)
        os.chmod(tmp, s.st_mode & 0o777 if os.path.isfile(como) else 0o600)
    os.replace(tmp, ruta)


# ── Acciones ─────────────────────────────────────────────────────────────────

def prevenir(casa, simular=False):
    """Apaga las copias de OpenCode en esta cuenta, si lo usa. Devuelve el motivo o None si no lo usa."""
    if not os.path.isdir(os.path.join(casa, ".local/share/opencode")):
        return None
    carpeta = os.path.join(casa, ".config/opencode")
    rutas = [r for r in (os.path.join(carpeta, n) for n in ("opencode.jsonc", "opencode.json")) if os.path.isfile(r)]
    vistos = []
    for r in rutas:
        with open(r, encoding="utf-8") as f:
            vistos.append((r, *con_snapshot_apagado(f.read())))
    for _r, _t, motivo in vistos:
        if motivo in ("ya apagado", "encendido a mano"):
            return motivo
    for r, texto, motivo in vistos:
        if texto:
            if not simular:
                _escribir(r, texto, como=r)
            return motivo
    if vistos:
        return "ilegible"
    if not simular:
        os.makedirs(carpeta, exist_ok=True)
        s = os.stat(casa)
        for c in (os.path.dirname(carpeta), carpeta):
            os.chown(c, s.st_uid, s.st_gid)
        _escribir(os.path.join(carpeta, "opencode.json"), con_snapshot_apagado("")[0], como=casa)
    return "apagado ahora"


def _datos(texto):
    try:
        d = json.loads(texto)
        return d if isinstance(d, dict) else {}
    except (TypeError, ValueError):
        return {}


def resumir(db, salida):
    """Guarda en `salida` (.jsonl.gz) una línea por conversación, y la relee para comprobarla.

    Devuelve {conversaciones, textos, bytes}; si no cuadra, borra la salida y lanza RuntimeError. No toca `db`."""
    c = sqlite3.connect("file:%s?mode=ro" % db, uri=True, timeout=10)
    try:
        roles = {}
        for mid, rol in c.execute("select id, json_extract(data,'$.role') from message"):
            roles[mid] = rol
        textos, total = {}, 0
        for sid, mid, t, dato in c.execute("select session_id, message_id, time_created, data from part"):
            d = _datos(dato)
            if d.get("type") == "text" and d.get("text"):
                textos.setdefault(sid, []).append((t, roles.get(mid), d["text"]))
                total += 1
        columnas = ("id", "title", "directory", "model", "agent", "tokens_input", "tokens_output",
                    "tokens_reasoning", "time_created", "time_updated")
        hay = {f[1] for f in c.execute("pragma table_info(session)")}
        columnas = [x for x in columnas if x in hay]
        sesiones = [dict(zip(columnas, f)) for f in
                    c.execute("select %s from session order by time_created" % ",".join(columnas))]
    finally:
        c.close()
    os.makedirs(os.path.dirname(os.path.abspath(salida)), exist_ok=True)
    viejo = os.umask(0o077)  # puede llevar texto privado: solo su dueño
    try:
        with gzip.open(salida, "wt", encoding="utf-8") as f:
            for s in sesiones:
                s["textos"] = [{"t": t, "rol": r, "texto": x}
                               for t, r, x in sorted(textos.get(s["id"], []), key=lambda p: p[0] or 0)]
                f.write(json.dumps(s, ensure_ascii=False) + "\n")
    finally:
        os.umask(viejo)
    leidas = con_texto = 0
    with gzip.open(salida, "rt", encoding="utf-8") as f:
        for linea in f:
            leidas, con_texto = leidas + 1, con_texto + len(json.loads(linea)["textos"])
    huerfanos = sum(len(v) for k, v in textos.items() if k not in {s["id"] for s in sesiones})
    if leidas != len(sesiones) or con_texto != total - huerfanos:
        os.unlink(salida)
        raise RuntimeError("el resumen no cuadra con el original: no se borra nada")
    return {"conversaciones": leidas, "textos": con_texto, "bytes": os.path.getsize(salida)}


def historial(casa, permitido, lineas, simular=False, resumenes=RESUMENES, ahora=None, abiertos_fn=abiertos):
    """Qué hacer con el historial de OpenCode de esta cuenta, y hacerlo si se puede."""
    db = os.path.join(casa, ".local/share/opencode/opencode.db")
    if not os.path.isfile(db) or os.path.islink(db):
        return None
    partes = [db + x for x in ("", "-wal", "-shm") if os.path.isfile(db + x)]
    peso = sum(os.path.getsize(r) for r in partes)
    hecho = {"ruta": db, "gb": round(peso / GB, 1), "accion": decidir_historial(peso, permitido,
                                                                               en_marcha(OPENCODE, lineas))}
    if hecho["accion"] != "resumir" or simular:
        return hecho
    sello = time.strftime("%Y%m%d-%H%M%S", time.gmtime(ahora or time.time()))
    salida = os.path.join(resumenes, "%s-%s.jsonl.gz" % (os.path.basename(casa), sello))
    try:
        hecho["resumen"] = {"ruta": salida, **resumir(db, salida)}
    except (OSError, sqlite3.Error, RuntimeError, ValueError) as e:
        return {**hecho, "accion": "fallo", "motivo": str(e)[:200]}
    if en_marcha(OPENCODE, procesos()) or set(partes) & abiertos_fn():  # alguien lo abrió mientras se resumía
        os.unlink(salida)
        return {**hecho, "accion": "esperar", "resumen": None}
    for r in partes:
        os.unlink(r)
    return hecho


def limpiar_caches(lineas, simular=False):
    """Cachés que se rehacen solas. Devuelve [(qué, bytes)]."""
    hecho = []
    for casa in casas():
        for rel, patron in CACHES.items():
            ruta = os.path.join(casa, rel)
            if os.path.isdir(ruta) and os.path.realpath(ruta) == ruta and not en_marcha(patron, lineas):
                peso = tamano(ruta)
                if peso > 50e6:
                    if not simular:
                        shutil.rmtree(ruta, ignore_errors=True)
                    hecho.append((ruta, peso))
    for que, ruta, orden in (("paquetes de apt ya instalados", "/var/cache/apt/archives", ["apt-get", "clean"]),
                             ("registros viejos del sistema", "/var/log/journal",
                              ["journalctl", "--vacuum-size=200M"])):
        antes = tamano(ruta)
        if antes > 250e6 and shutil.which(orden[0]):
            if not simular:
                subprocess.run(orden, capture_output=True, timeout=120)
            hecho.append((que, max(0, antes - (200e6 if simular else tamano(ruta)))))
    return hecho


def avisar(texto):
    """Telegram con el módulo del repositorio de este nodo, si lo tiene. False si no se pudo."""
    for raiz in ("/home/starseed/starseed-system", "/home/starseed/starseed-os-main"):
        if os.path.isfile(raiz + "/scripts/puente/entorno.py"):
            sys.path.insert(0, raiz + "/scripts/puente")
            try:
                from pathlib import Path

                import entorno
                r = entorno.enviar_telegram(texto, Path("/home/starseed/.starseed/env"))
                return bool(r.get("ok") if isinstance(r, dict) else r)
            except Exception:  # noqa: BLE001 — avisar nunca rompe la limpieza
                return False
    return False


def texto_aviso(nodo, libre, total, pesados, historiales):
    """PURA."""
    lineas = ["- %s: %.1f GB" % (r, b / GB) for r, b in pesados[:5]]
    lineas += ["- historial de OpenCode (%s): %.1f GB" % (h["ruta"], h["gb"]) for h in historiales
               if h["accion"] in ("proponer", "esperar")]
    return ("Al nodo %s le quedan %.1f GB de %.0f después de limpiar lo que se rehace solo. Lo que más ocupa, "
            "que no borro sin tu palabra:\n%s" % (nodo, libre / GB, total / GB, "\n".join(lineas)))


def _leer(ruta):
    try:
        with open(ruta, encoding="utf-8") as f:
            return _datos(f.read())
    except OSError:
        return {}


def pasada(simular=False, ahora=None):
    ahora = ahora or time.time()
    estado, lineas = _leer(ESTADO), procesos()
    permitido = _leer(CONFIG).get("historial_opencode")
    res = {"cuando": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime(ahora)), "simulado": simular, "limpiado": [],
           "opencode": {c: m for c in casas() if (m := prevenir(c, simular))}}
    entradas = []
    for r in glob.glob("/tmp/.*"):
        try:
            if os.path.isfile(r) and not os.path.islink(r):
                entradas.append((r, os.path.getmtime(r), os.path.getsize(r)))
        except OSError:
            pass
    sueltas = set(bibliotecas_sueltas([e[:2] for e in entradas], abiertos(), ahora))
    if sueltas:
        if not simular:
            for r in sueltas:
                os.unlink(r)
        res["limpiado"].append(("%d bibliotecas temporales de OpenCode" % len(sueltas),
                                sum(b for r, _m, b in entradas if r in sueltas)))
    res["historial"] = [h for c in casas() if (h := historial(c, permitido, lineas, simular, ahora=ahora))]
    disco = shutil.disk_usage("/")
    if nivel(disco.free, disco.total) != "bien":
        res["limpiado"] += limpiar_caches(lineas, simular)
        disco = shutil.disk_usage("/")
    res.update(libre_gb=round(disco.free / GB, 1), total_gb=round(disco.total / GB, 1),
               nivel=nivel(disco.free, disco.total), avisado=estado.get("avisado"))
    if res["nivel"] == "aviso":
        res["pesados"] = sorted(((r, tamano(r)) for r in PESADOS if os.path.isdir(r)), key=lambda x: -x[1])
        if not simular and not 0 <= ahora - float(estado.get("avisado") or 0) < ENTRE_AVISOS_S:
            texto = texto_aviso(os.uname().nodename, disco.free, disco.total, res["pesados"], res["historial"])
            res["avisado"] = ahora if avisar(texto) else None
    if not simular:
        os.makedirs(os.path.dirname(ESTADO), exist_ok=True)
        _escribir(ESTADO, json.dumps(res, ensure_ascii=False, indent=1))
        os.chmod(ESTADO, 0o644)
    return res


def main(argv=None):
    argv = list(sys.argv[1:] if argv is None else argv)
    if argv[:1] == ["resumir"] and len(argv) == 3:
        res = resumir(argv[1], argv[2])
    else:
        res = pasada(simular="--simular" in argv)
    print(json.dumps(res, ensure_ascii=False, indent=1))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
