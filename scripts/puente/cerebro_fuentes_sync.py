#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""cerebro_fuentes_sync · la capa produccion-starseed como fuente del cerebro de la cuenta
(CER1201Sa) y almacén de la Biblioteca (PRO1130E). Sin red ni estado global: todo inyectable,
con pruebas sobre directorios temporales.

La capa de la Maggabox guarda el mismo árbol que Drive: categoría › #NN proyecto › etapa. Este
módulo recorre ese árbol y devuelve el manifiesto con el que el cerebro indexa la capa y la
Biblioteca la muestra; `sincronizar` lo escribe en `cerebro-fuentes.json` y `biblioteca.json`.
"""
import hashlib
import json
import os
import re

RUTA_CAPA = os.path.join("capas_privadas", "maggasukha", "produccion-starseed")
CEREBRO_FUENTES = "cerebro-fuentes.json"
BIBLIOTECA = "biblioteca.json"
FUENTE_ID = "produccion-starseed"
_METADATOS = ("capa.json", "LEEME.md")
_RE_NUMERO = re.compile(r"#\s*0*(\d{1,3})")


def ruta_capa(base):
    """La carpeta de la capa de producción dentro de una base (la Maggabox, por defecto)."""
    return os.path.join(base, RUTA_CAPA)


def numero_de(texto):
    """«#3» a partir de «#03 · Guion», «Proyecto 7» o «#3»; vacío si no hay número."""
    m = _RE_NUMERO.search(texto or "") or re.search(r"\b0*(\d{1,3})\b", texto or "")
    return "#%d" % int(m.group(1)) if m else ""


def _id_etapa(nombre):
    m = re.match(r"\s*(\d{1,2})", nombre or "")
    return m.group(1) if m else (nombre or "")


def _partes(rel):
    partes = [p for p in rel.replace("\\", "/").split("/") if p]
    return (partes[0] if len(partes) > 0 else "",
            partes[1] if len(partes) > 1 else "",
            partes[2] if len(partes) > 2 else "")


def _sha256(ruta):
    h = hashlib.sha256()
    try:
        with open(ruta, "rb") as f:
            for trozo in iter(lambda: f.read(65536), b""):
                h.update(trozo)
    except OSError:
        return ""
    return h.hexdigest()


def manifiesto(base):
    """El manifiesto de la capa: un registro por archivo con su categoría, proyecto, etapa,
    tamaño y sha256. La fuente y `capa.json` se excluyen porque son metadatos. PURA de la base."""
    raiz = ruta_capa(base)
    archivos = []
    for dirpath, dirnames, filenames in os.walk(raiz):
        dirnames.sort()
        for nombre in sorted(filenames):
            if nombre in _METADATOS:
                continue
            abs_ruta = os.path.join(dirpath, nombre)
            rel = os.path.relpath(abs_ruta, raiz).replace(os.sep, "/")
            categoria, proyecto, etapa = _partes(rel)
            try:
                tam = os.path.getsize(abs_ruta)
            except OSError:
                tam = 0
            archivos.append({"ruta": rel, "categoria": categoria,
                             "proyecto": numero_de(proyecto) or proyecto,
                             "etapa": etapa, "bytes": tam, "sha256": _sha256(abs_ruta)})
    return {"fuente": FUENTE_ID, "raiz": raiz, "archivos": archivos}


def como_fuente(fuentes, man):
    """El `cerebro-fuentes.json` con la capa registrada como fuente indexable del cerebro,
    sin duplicarla y sin perder las demás fuentes. PURA."""
    cfg = dict(fuentes) if isinstance(fuentes, dict) else {}
    lista = [f for f in (cfg.get("fuentes") or [])
             if isinstance(f, dict) and f.get("id") != FUENTE_ID]
    lista.append({"id": FUENTE_ID, "tipo": "capa", "cerebro": True, "ruta": man.get("raiz", ""),
                  "archivos": len(man.get("archivos") or []),
                  "indexar": ["categoria", "proyecto", "etapa"]})
    cfg["fuentes"] = lista
    return cfg


def casos_de(capa):
    """{#NN: {numero, nombre, categoria, estado, fase, ficha}} desde `capa.json`. PURA.

    Acepta `{categorias: [{nombre, proyectos: [...]}]}` y también `{proyectos: [...]}`.
    """
    fuera = {}
    if not isinstance(capa, dict):
        return fuera

    def _sumar(proyecto, nombre_categoria=""):
        if not isinstance(proyecto, dict):
            return
        numero = numero_de(proyecto.get("numero") or proyecto.get("id") or proyecto.get("nombre"))
        if not numero:
            return
        fuera[numero] = {"numero": numero, "nombre": proyecto.get("nombre") or "",
                         "categoria": nombre_categoria,
                         "estado": proyecto.get("estado") or "",
                         "fase": proyecto.get("fase"),
                         "ficha": proyecto.get("ficha") or ""}

    for categoria in capa.get("categorias") or []:
        if not isinstance(categoria, dict):
            continue
        nombre = categoria.get("nombre") or categoria.get("id") or ""
        for proyecto in categoria.get("proyectos") or []:
            _sumar(proyecto, nombre)
    for proyecto in capa.get("proyectos") or []:
        _sumar(proyecto)
    return fuera


def biblioteca(man, capa=None):
    """El índice de la Biblioteca: categorías → proyectos → etapas → archivos, con estado y
    fase del caso cuando `capa.json` los da. PURA."""
    casos = casos_de(capa) if capa is not None else {}
    categorias = []
    indice = {}
    for a in man.get("archivos") or []:
        cat = a.get("categoria") or "Sin categoría"
        if cat not in indice:
            indice[cat] = {}
            categorias.append(cat)
        proy = a.get("proyecto") or ""
        proyecto = indice[cat].setdefault(proy, {"numero": proy, "etapas": {}})
        etapa = a.get("etapa") or ""
        proyecto["etapas"].setdefault(etapa, {"id": _id_etapa(etapa), "nombre": etapa,
                                              "archivos": []})["archivos"].append(a["ruta"])
    salida = []
    for cat in categorias:
        proyectos = []
        for numero, proyecto in indice[cat].items():
            dato = casos.get(numero) or {}
            proyectos.append({"numero": numero,
                              "nombre": dato.get("nombre") or "",
                              "estado": dato.get("estado") or "",
                              "fase": dato.get("fase"),
                              "etapas": sorted(proyecto["etapas"].values(), key=lambda e: e["id"])})
        salida.append({"nombre": cat, "proyectos": proyectos})
    return {"fuente": FUENTE_ID, "categorias": salida}


def _leer_json(ruta, defecto):
    try:
        with open(ruta, encoding="utf-8") as f:
            return json.load(f)
    except (OSError, ValueError):
        return defecto


def _escribir_json(ruta, datos):
    os.makedirs(os.path.dirname(os.path.abspath(ruta)), exist_ok=True)
    with open(ruta, "w", encoding="utf-8") as f:
        json.dump(datos, f, ensure_ascii=False, indent=1, sort_keys=True)


def capa_de(base):
    """El `capa.json` de la capa (proyectos, estado y fase), o {} si no está."""
    return _leer_json(os.path.join(ruta_capa(base), "capa.json"), {})


def sincronizar(base=None, fuentes_path=None, biblioteca_path=None):
    """Recorre la capa y escribe el manifiesto del cerebro y el índice de la Biblioteca.
    `base` es la raíz de la Maggabox (por defecto el home); las rutas se pueden inyectar."""
    base = base or os.path.expanduser("~")
    man = manifiesto(base)
    capa = capa_de(base)
    fuentes_path = fuentes_path or os.path.join(base, CEREBRO_FUENTES)
    biblioteca_path = biblioteca_path or os.path.join(base, BIBLIOTECA)
    fuentes = como_fuente(_leer_json(fuentes_path, {}), man)
    bib = biblioteca(man, capa)
    _escribir_json(fuentes_path, fuentes)
    _escribir_json(biblioteca_path, bib)
    return {"manifiesto": man, "fuente": FUENTE_ID, "biblioteca": bib,
            "fuentes_path": fuentes_path, "biblioteca_path": biblioteca_path}


def main(argv=None, salida=None):
    """CLI: recorre la capa bajo `--base` y escribe la fuente del cerebro y la Biblioteca."""
    import argparse
    import sys

    salida = salida or sys.stdout
    ap = argparse.ArgumentParser(prog="cerebro_fuentes_sync.py", description=__doc__)
    ap.add_argument("--base", default=os.path.expanduser("~"), help="raíz del nodo (la Maggabox)")
    ap.add_argument("--fuentes", default=None, help="ruta del cerebro-fuentes.json")
    ap.add_argument("--biblioteca", default=None, help="ruta del biblioteca.json")
    ap.add_argument("--json", action="store_true")
    a = ap.parse_args(argv)
    r = sincronizar(a.base, a.fuentes, a.biblioteca)
    resumen = {"fuente": r["fuente"], "archivos": len(r["manifiesto"]["archivos"]),
               "categorias": len(r["biblioteca"]["categorias"]),
               "fuentes_path": r["fuentes_path"], "biblioteca_path": r["biblioteca_path"]}
    if a.json:
        salida.write(json.dumps(resumen, ensure_ascii=False) + "\n")
    else:
        salida.write("%s · %d archivos · %d categorías → %s\n" % (
            r["fuente"], resumen["archivos"], resumen["categorias"], r["biblioteca_path"]))
    return 0


if __name__ == "__main__":
    import sys
    sys.exit(main())
