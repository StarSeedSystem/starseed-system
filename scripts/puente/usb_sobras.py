# -*- coding: utf-8 -*-
"""Revisión mensual de la USB StarSeed Viva (USV0101A): qué sobra, cuánto ocupa y si queda otra copia.

Contrato: architecture/usb-viva.md › «Revisión mensual». La usa usb_viva.py.

Sobra un archivo de la USB cuando su origen ya no lo tiene: se borró, se movió o se renombró en Google Drive o en
la carpeta de la que sale la copia, o es un modelo que salió de la lista. `revisar` solo mira. `aplicar` borra
únicamente los grupos que Maggasukha aprobó, y antes vuelve a comprobar cada archivo. Si un origen no se puede leer
entero, no se propone nada suyo: «no lo encuentro» no es «ya no existe».
"""
from __future__ import annotations

import hashlib
import json
import os
import shlex
import sqlite3
import unicodedata
from typing import Any, Callable, Dict, List, Optional, Set, Tuple

import usb_viva as U

LISTA = "sobras.json"
DECISIONES = "sobras-decisiones.json"
BORRADOS = "sobras-borrados.jsonl"
VISTOS_DRIVE = os.path.join(".starseed", "google-drive-vistos.json")
DIAS_LISTA_DRIVE = 3
DIAS_PARCIAL = 2
RAICES_DRIVE = ("7-Google-Drive", os.path.join("6-Boveda-cifrada", "google-drive"))
#: Lo que nunca se propone aunque su origen ya no esté.
INTOCABLE = ("8-Archivo-de-la-Mac/herramientas-en-uso", "8-Archivo-de-la-Mac/desde-mac", "9-Archivo-del-A1", ".starseed")
DE_MODELOS = (".gguf", ".tar.gz", ".zip", ".tmp")


def llave(ruta: str) -> str:
    """Dos nombres que el disco de la Mac trata como el mismo archivo (mayúsculas, acentos en dos piezas)."""
    return unicodedata.normalize("NFC", ruta).casefold()


def dentro(ruta: str, carpeta: str) -> bool:
    return llave(ruta) == llave(carpeta) or llave(ruta).startswith(llave(carpeta) + "/")


def archivos_de(base: str) -> List[str]:
    """Rutas relativas de sus archivos, sin lo que se regenera. Si una carpeta no se deja leer, falla: no se adivina."""
    def fallar(e: OSError) -> None:
        raise e
    salida = []
    for carpeta, dirs, nombres in os.walk(base, onerror=fallar):
        dirs[:] = [d for d in dirs if d not in U.REGENERABLE and not os.path.islink(os.path.join(carpeta, d))]
        salida += [os.path.relpath(os.path.join(carpeta, n), base) for n in nombres if n not in U.REGENERABLE]
    return salida


def archivos_del_origen(origen: str, orden: Callable[..., Any] = U.orden) -> Optional[List[str]]:
    """Lo que hay ahora en la carpeta de la que sale una copia, o None si no se puede saber entero."""
    if origen.startswith(("~", "/")):
        ruta = os.path.expanduser(origen)
        try:
            return archivos_de(ruta) if os.path.isdir(ruta) else None
        except OSError:
            return None
    nodo, _, ruta = origen.partition(":")
    try:
        r = orden(["ssh", "-o", "BatchMode=yes", "-o", "ConnectTimeout=10", nodo, "find %s ! -type d -printf '%%P\\0'" % shlex.quote(ruta)], 600)
    except Exception:  # noqa: BLE001 · el nodo no contesta: esta vez no se propone nada suyo
        return None
    return None if r.returncode else [x for x in r.stdout.split("\0") if x]


def _huellas(viva: str) -> Dict[Tuple[str, str], str]:
    ruta = os.path.join(viva, ".starseed", "huellas.sqlite3")
    if not os.path.exists(ruta):
        return {}
    db = sqlite3.connect(ruta)
    try:
        return {(v, r): sha for v, r, sha in db.execute("select v, r, sha from h where sha is not null and tam > 0")}
    except sqlite3.Error:
        return {}
    finally:
        db.close()


def drive_visto(viva: str, ahora: float) -> Optional[Set[str]]:
    """Lo que Google Drive tenía en su último listado completo, o None si no lo hay o es viejo."""
    d = U.leer_json(os.path.join(viva, VISTOS_DRIVE)) or {}
    if not d.get("rutas") or ahora - float(d.get("t") or 0) > DIAS_LISTA_DRIVE * 86400:
        return None
    return {llave(r) for r in d["rutas"]}


def sobrantes(cfg: Dict[str, Any], viva: str, kit: str, ahora: float,
              del_origen: Callable[[str], Optional[List[str]]] = archivos_del_origen) -> Tuple[List[Dict[str, Any]], Dict[str, str]]:
    """[{v, rel, base, fuente}] de lo que sobra, y {fuente: nombre} de las que no se pudieron comprobar."""
    salida: List[Dict[str, Any]] = []
    sin_mirar: Dict[str, str] = {}

    def anadir(v: str, raiz: str, base: str, hay: List[str], quedan: Set[str], fuente: str) -> None:
        for r in hay:
            rel, nombre = os.path.join(base, r), os.path.basename(r)
            if llave(rel) in quedan or nombre.startswith("._") or nombre == "LEEME.txt" or U.es_secreto(nombre) or any(dentro(rel, i) for i in INTOCABLE):
                continue
            s = os.lstat(os.path.join(raiz, rel))
            if os.path.islink(os.path.join(raiz, rel)) or (nombre.endswith(".tmp") and ahora - s.st_mtime < DIAS_PARCIAL * 86400):
                continue
            salida.append({"v": v, "rel": rel, "base": base, "fuente": fuente, "bytes": s.st_size, "m": int(s.st_mtime)})

    vistos = drive_visto(viva, ahora)
    for base in RAICES_DRIVE:
        if os.path.isdir(os.path.join(viva, base)):
            if vistos is None:
                sin_mirar["drive"] = "Google Drive"
                break
            anadir("viva", viva, base, archivos_de(os.path.join(viva, base)), vistos, "drive")
    for c in cfg.get("carpetas") or []:
        destino = os.path.join(viva, c["destino"])
        if not os.path.isdir(destino):
            continue
        origen = del_origen(c["origen"])
        if not origen:  # ya no está, no contesta o está vacía: la copia se conserva
            sin_mirar["carpeta:" + c["id"]] = c["destino"]
            continue
        otros = [o["destino"] for o in cfg["carpetas"] if o is not c and dentro(o["destino"], c["destino"])]
        hay = [r for r in archivos_de(destino) if not any(dentro(os.path.join(c["destino"], r), o) for o in otros)]
        anadir("viva", viva, c["destino"], hay, {llave(os.path.join(c["destino"], r)) for r in origen}, "carpeta:" + c["id"])
    if kit:
        de_lista = {llave(os.path.join(m.get("carpeta") or "Modelos-de-IA", m["archivo"])) for m in cfg.get("modelos") or []}
        for base in sorted({m.get("carpeta") or "Modelos-de-IA" for m in cfg.get("modelos") or []}):
            if os.path.isdir(os.path.join(kit, base)):
                hay = [r for r in archivos_de(os.path.join(kit, base)) if r.lower().endswith(DE_MODELOS)]
                anadir("kit", kit, base, hay, de_lista, "modelos")
    if not os.path.ismount(viva) or (kit and not os.path.ismount(kit)):
        raise OSError("la USB se desconectó")
    return salida, sin_mirar


def _grupo(clave: Tuple[str, str, bool], archivos: List[Dict[str, Any]]) -> Dict[str, Any]:
    fuente, carpeta, repetido = clave
    archivos.sort(key=lambda a: (-a["bytes"], a["rel"]))
    # El identificador sale de los archivos exactos: aprobar una lista no vale para otra distinta.
    ident = hashlib.sha256(json.dumps([fuente, repetido, sorted([a["v"], a["rel"], a["bytes"], a["m"]] for a in archivos)], ensure_ascii=False).encode()).hexdigest()[:16]
    motivo = ("Ya no están en la lista de modelos" if fuente == "modelos" else
              "Ya no están en ese sitio de Google Drive: se borraron, se movieron o cambiaron de nombre" if fuente == "drive" else
              "Ya no están en la carpeta de la que sale la copia")
    return {"id": ident, "fuente": fuente, "carpeta": carpeta, "motivo": motivo, "otra_copia": repetido,
            "bytes": sum(a["bytes"] for a in archivos), "n": len(archivos),
            "archivos": [{k: a[k] for k in ("v", "rel", "bytes", "m", "igual") if k in a} for a in archivos]}


def revisar(cfg: Dict[str, Any], viva: str, kit: str, ahora: float,
            del_origen: Callable[[str], Optional[List[str]]] = archivos_del_origen) -> Dict[str, Any]:
    """La lista para decidir. No borra ni cambia nada."""
    fuera, sin_mirar = sobrantes(cfg, viva, kit, ahora, del_origen)
    huellas, sobra = _huellas(viva), {(a["v"], a["rel"]) for a in fuera}
    por_sha: Dict[str, str] = {}
    for (v, rel), sha in huellas.items():
        if (v, rel) not in sobra and os.path.isfile(os.path.join(viva if v == "viva" else kit, rel)):
            por_sha.setdefault(sha, v + "/" + rel)
    grupos: Dict[Tuple[str, str, bool], List[Dict[str, Any]]] = {}
    for a in fuera:
        igual = por_sha.get(huellas.get((a["v"], a["rel"]), ""))
        if igual:
            a["igual"] = igual
        partes = os.path.relpath(a["rel"], a["base"]).split("/")
        carpeta = "/".join([a["v"], a["base"]] + (partes[:-1][:2] if a["fuente"] == "drive" else partes[:-1][:1]))
        grupos.setdefault((a["fuente"], carpeta, bool(igual)), []).append(a)
    lista = sorted((_grupo(k, v) for k, v in grupos.items()), key=lambda g: -g["bytes"])
    return {"t": ahora, "sin_mirar": sorted(sin_mirar.values()), "grupos": lista}


def decidir(local: str, ident: str, decision: str, ahora: float) -> bool:
    """Anota lo que dijo Maggasukha sobre un grupo: «borrar», «conservar» o «nada» (se arrepintió)."""
    if decision not in ("borrar", "conservar", "nada") or not any(g["id"] == ident for g in (U.leer_json(os.path.join(local, LISTA)) or {}).get("grupos", [])):
        return False
    ruta = os.path.join(local, DECISIONES)
    d = U.leer_json(ruta, {}) or {}
    d.pop(ident, None)
    if decision != "nada":
        d[ident] = {"decision": decision, "t": ahora}
    U.escribir_json(ruta, d)
    return True


def pendientes(local: str) -> List[Dict[str, Any]]:
    """Los grupos de la última revisión sobre los que falta decidir."""
    d = U.leer_json(os.path.join(local, DECISIONES), {}) or {}
    return [g for g in (U.leer_json(os.path.join(local, LISTA)) or {}).get("grupos", []) if g["id"] not in d]


def aplicar(cfg: Dict[str, Any], viva: str, kit: str, local: str, ahora: float,
            del_origen: Callable[[str], Optional[List[str]]] = archivos_del_origen) -> Optional[Dict[str, Any]]:
    """Borra los grupos aprobados. Cada archivo debe seguir igual y seguir sobrando; si no, se queda."""
    ruta_d, ruta_l = os.path.join(local, DECISIONES), os.path.join(local, LISTA)
    decisiones, lista = U.leer_json(ruta_d, {}) or {}, U.leer_json(ruta_l) or {}
    aprobados = [g for g in lista.get("grupos", []) if (decisiones.get(g["id"]) or {}).get("decision") == "borrar"]
    if not aprobados:
        return None
    fuera, sin_mirar = sobrantes(cfg, viva, kit, ahora, del_origen)
    actuales = {(a["v"], a["rel"]): a for a in fuera}
    aprobados = [g for g in aprobados if g["fuente"] not in sin_mirar]  # los demás esperan a que se pueda comprobar
    if not aprobados:
        return None
    borrados, bytes_, quedan = 0, 0, 0
    with open(os.path.join(local, BORRADOS), "a", encoding="utf-8") as registro:
        for g in aprobados:
            for a in g["archivos"]:
                raiz = viva if a["v"] == "viva" else kit
                ahora_es, ruta = actuales.get((a["v"], a["rel"])), os.path.join(raiz, a["rel"])
                real = os.path.realpath(ruta)
                if not ahora_es or (ahora_es["bytes"], ahora_es["m"]) != (a["bytes"], a["m"]) or not real.startswith(os.path.realpath(raiz) + os.sep):
                    quedan += 1
                    continue
                if a.get("igual") and not _sigue_la_otra(a, ruta, viva, kit, actuales):
                    quedan += 1
                    continue
                os.remove(ruta)
                registro.write(json.dumps({"t": int(ahora), "grupo": g["id"], "ruta": a["v"] + "/" + a["rel"], "bytes": a["bytes"], "igual": a.get("igual")}, ensure_ascii=False) + "\n")
                borrados, bytes_ = borrados + 1, bytes_ + a["bytes"]
                _quitar_vacias(os.path.dirname(ruta), os.path.join(raiz, ahora_es["base"]))
            decisiones.pop(g["id"], None)
    hechos = {g["id"] for g in aprobados}
    lista["grupos"] = [g for g in lista["grupos"] if g["id"] not in hechos]
    lista["borrado"] = {"t": ahora, "n": borrados, "bytes": bytes_, "quedan": quedan}
    U.escribir_json(ruta_l, lista)
    U.escribir_json(ruta_d, decisiones)
    return lista["borrado"]


def _sigue_la_otra(a: Dict[str, Any], ruta: str, viva: str, kit: str, actuales: Dict[Tuple[str, str], Any]) -> bool:
    """Se aprobó porque había otra copia igual: se releen las dos antes de quitar esta."""
    v, _, rel = a["igual"].partition("/")
    otra = os.path.join(viva if v == "viva" else kit, rel)
    try:
        return (v, rel) not in actuales and not os.path.samefile(otra, ruta) and U.huella(otra) == U.huella(ruta)
    except OSError:
        return False


def _quitar_vacias(carpeta: str, tope: str) -> None:
    while carpeta.startswith(tope + os.sep):
        try:
            os.rmdir(carpeta)
        except OSError:
            return
        carpeta = os.path.dirname(carpeta)


def texto(local: str, ahora: float) -> str:
    """La lista en palabras, para la terminal."""
    lista, decisiones = U.leer_json(os.path.join(local, LISTA)), U.leer_json(os.path.join(local, DECISIONES), {}) or {}
    if not lista:
        return "Todavía no se ha hecho ninguna revisión."
    lineas = ["Revisión de hace %.0f días." % ((ahora - float(lista["t"])) / 86400)]
    for g in lista["grupos"]:
        d = (decisiones.get(g["id"]) or {}).get("decision")
        lineas.append("- %s · %s · %d archivos · %.2f GB · %s%s" % (g["id"], g["carpeta"], g["n"], g["bytes"] / U.GB,
                      "hay otra copia igual en la USB" if g["otra_copia"] else "sin otra copia en la USB", " · decidido: " + d if d else ""))
    if not lista["grupos"]:
        lineas.append("No sobra nada.")
    if lista.get("sin_mirar"):
        lineas.append("Sin comprobar esta vez (no se propone nada suyo): " + ", ".join(lista["sin_mirar"]))
    return "\n".join(lineas)


