#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Verifica los modelos Bonsai disponibles en la neurona actual (TC1201).

Solo lecturas locales: el catálogo `config/capas-astraura.json`, las carpetas de
modelos de esta máquina y la memoria del sistema. Ni red, ni credenciales, ni git.
Responde en JSON por stdout: qué Bonsai hay en disco, cuánto ocupa y si cabe en
la RAM de esta neurona.
"""
from __future__ import annotations

import argparse
import json
import math
import os
import platform
import re
import sys
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

RAIZ = Path(__file__).resolve().parent.parent.parent
CATALOGO = RAIZ / "config" / "capas-astraura.json"
HOME = Path.home()
RAICES_DEFECTO = (HOME / "StarSeed-almacen" / "modelos", HOME / "modelos",
                  HOME / ".starseed" / "modelos", RAIZ / "modelos")
EXT_MODELO = (".gguf", ".mlx", ".safetensors")
PROF_MAX, LIMITE_ARCHIVOS = 3, 20000


def es_bonsai(nombre: str) -> bool:
    """PURA. ¿El nombre habla de Bonsai (Ternary Bonsai incluido)?"""
    return bool(re.search(r"bonsai", str(nombre or ""), re.I))


def es_modelo(nombre: str) -> bool:
    """PURA. ¿Es el nombre el de un archivo de modelo?"""
    return str(nombre or "").lower().endswith(EXT_MODELO)


def familia_de(nombre: str) -> str:
    """PURA. «ternary» o «bonsai» según el nombre; vacío si no se sabe."""
    n = str(nombre or "").lower()
    if "ternary" in n:
        return "ternary"
    if "bonsai" in n:
        return "bonsai"
    return ""


def normaliza(texto: str) -> str:
    """PURA. Sin separadores y en minúsculas, para comparar nombres."""
    return re.sub(r"[^a-z0-9]+", "", str(texto or "").lower())


def token_param(parametros: str) -> str:
    """PURA. «4 B» → «4b»; «1.7 B» → «17b»."""
    digitos = re.sub(r"[^0-9]", "", str(parametros or ""))
    return (digitos + "b") if digitos else ""


def ram_estimada_mb(disco_mb: float) -> int:
    """PURA. RAM mínima estimada: ceil((disco × 1,5 + 1024) / 512) × 512."""
    return int(math.ceil((float(disco_mb) * 1.5 + 1024) / 512) * 512)


def _leer_meminfo() -> str:
    """El texto de /proc/meminfo (vacío si esta neurona no lo tiene)."""
    try:
        with open("/proc/meminfo", encoding="utf-8") as f:
            return f.read()
    except OSError:
        return ""


def memoria_disponible_mb(meminfo: str, respaldo_mb: float = 0.0) -> float:
    """PURA. RAM libre en MB: MemAvailable de /proc/meminfo o el respaldo."""
    m = re.search(r"^MemAvailable:\s+(\d+)\s*kB", str(meminfo or ""), re.M)
    if m:
        return round(int(m.group(1)) / 1024, 1)
    return round(float(respaldo_mb), 1)


def memoria_total_mb() -> float:
    """RAM total en MB según el sistema (sysconf; 0,0 si no se puede leer)."""
    try:
        return round(os.sysconf("SC_PHYS_PAGES") * os.sysconf("SC_PAGE_SIZE") / 1024 / 1024, 1)
    except (AttributeError, ValueError, OSError):
        return 0.0


def memoria_libre_sysconf_mb() -> float:
    """Páginas libres según sysconf (respaldo donde no hay /proc/meminfo)."""
    try:
        return round(os.sysconf("SC_AVPHYS_PAGES") * os.sysconf("SC_PAGE_SIZE") / 1024 / 1024, 1)
    except (AttributeError, ValueError, OSError):
        return 0.0


def tamano_mb(ruta: Path) -> float:
    """MB que ocupa un archivo o una carpeta de modelo (suma de lo que hay dentro)."""
    try:
        if ruta.is_file():
            return round(ruta.stat().st_size / 1024 / 1024, 1)
        total = 0
        for parte in Path(ruta).rglob("*"):
            if parte.is_file():
                total += parte.stat().st_size
        return round(total / 1024 / 1024, 1)
    except OSError:
        return 0.0


def _ficha(ruta: Path, tipo: str) -> Dict[str, Any]:
    """La ficha de un modelo encontrado en disco."""
    return {"ruta": str(ruta), "nombre": ruta.name, "tipo": tipo,
            "formato": ruta.suffix.lower().lstrip(".") or "carpeta",
            "disco_mb": tamano_mb(ruta), "familia": familia_de(str(ruta))}


def escanear(raiz: Path) -> List[Dict[str, Any]]:
    """Lee una carpeta y devuelve los modelos Bonsai que hay dentro."""
    raiz = Path(raiz).expanduser()
    hallados: List[Dict[str, Any]] = []
    if not raiz.is_dir():
        return hallados
    vistos = 0
    for dirpath, dirnames, filenames in os.walk(raiz, topdown=True):
        prof = len(Path(dirpath).relative_to(raiz).parts)
        dirnames[:] = [d for d in sorted(dirnames) if not d.startswith(".")]
        for carpeta in list(dirnames):
            if es_bonsai(carpeta):
                hallados.append(_ficha(Path(dirpath) / carpeta, "carpeta"))
                dirnames.remove(carpeta)
        if prof >= PROF_MAX:
            dirnames[:] = []
        for nombre in sorted(filenames):
            vistos += 1
            if vistos > LIMITE_ARCHIVOS:
                return hallados
            if es_modelo(nombre) and es_bonsai(nombre):
                hallados.append(_ficha(Path(dirpath) / nombre, "archivo"))
    return hallados


def leer_catalogo(ruta: Path = CATALOGO) -> List[Dict[str, Any]]:
    """Las capas Bonsai del catálogo local (id, familia, RAM mínima y disco)."""
    try:
        datos = json.loads(Path(ruta).read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return []
    capas = datos.get("capas") if isinstance(datos, dict) else None
    if not isinstance(capas, list):
        return []
    salida: List[Dict[str, Any]] = []
    for capa in capas:
        if not isinstance(capa, dict):
            continue
        texto = "%s %s %s" % (capa.get("id", ""), capa.get("familia", ""), capa.get("modelo", ""))
        if not es_bonsai(texto):
            continue
        salida.append({
            "id": capa.get("id"),
            "nombre": capa.get("modelo") or capa.get("id"),
            "familia": familia_de(texto) or "bonsai",
            "formato": str(capa.get("formato") or ""),
            "parametros": str(capa.get("parametros") or ""),
            "archivo": str(capa.get("archivo") or ""),
            "estado": str(capa.get("estado") or ""),
            "capa": str(capa.get("capa") or ""),
            "disco_mb": float(capa.get("disco_mb") or 0.0),
            "ram_min_mb": int(capa.get("ram_min_mb") or 0),
        })
    return salida


def _puntaje(capa: Dict[str, Any], hall: Dict[str, Any]) -> int:
    """PURA. Mayor = mejor pareja entre una capa del catálogo y un archivo."""
    nombre, ruta = normaliza(hall["nombre"]), normaliza(hall["ruta"])
    archivo, ident = normaliza(capa.get("archivo") or ""), normaliza(capa.get("id") or "")
    if archivo and (archivo in nombre or archivo in ruta):
        return 100
    if ident and ident in ruta:
        return 80
    if capa.get("formato") and hall.get("formato") and capa["formato"] != hall["formato"]:
        return 0
    fam_capa, fam_hall = capa.get("familia", ""), hall.get("familia", "")
    if fam_hall == "ternary" and fam_capa != "ternary":
        return 0
    token = token_param(capa.get("parametros") or "")
    if not token or token not in ruta:
        return 0
    return 60 if fam_capa == fam_hall else 40


def emparejar(catalogo: List[Dict[str, Any]], hallados: List[Dict[str, Any]]) -> Dict[str, Dict[str, Any]]:
    """Une cada capa del catálogo con el modelo encontrado en disco (mejor pareja)."""
    pares: Dict[str, Dict[str, Any]] = {}
    for capa in catalogo:
        mejor, mejor_puntaje = None, 0
        for hall in hallados:
            puntaje = _puntaje(capa, hall)
            if puntaje > mejor_puntaje:
                mejor, mejor_puntaje = hall, puntaje
        if mejor is not None:
            pares[capa["id"]] = mejor
    return pares


def decidir_carga(disponible: bool, ram_min_mb: int, ram_disponible_mb: float,
                  ram_total_mb: float) -> Tuple[bool, str]:
    """PURA. ¿Se puede cargar este Bonsai en esta neurona ahora mismo?"""
    if not disponible:
        return False, "no está instalado en esta neurona"
    if ram_total_mb and ram_total_mb < ram_min_mb:
        return False, ("la RAM total (%.0f MB) no alcanza los %.0f MB mínimos"
                       % (ram_total_mb, ram_min_mb))
    if ram_disponible_mb > 0 and ram_disponible_mb < ram_min_mb:
        return False, ("la RAM libre (%.0f MB) no alcanza los %.0f MB mínimos"
                       % (ram_disponible_mb, ram_min_mb))
    if ram_disponible_mb > 0:
        return True, ("cabe: %.0f MB libres para %.0f MB mínimos"
                      % (ram_disponible_mb, ram_min_mb))
    return True, "cabe por RAM total; no se pudo leer la RAM libre"


def _modelo(capa: Dict[str, Any], hall: Optional[Dict[str, Any]], ram_disponible_mb: float,
            ram_total_mb: float) -> Dict[str, Any]:
    """La ficha de un modelo del catálogo con su disponibilidad y su veredicto."""
    disco = hall["disco_mb"] if hall else capa["disco_mb"]
    ram_min = capa["ram_min_mb"] or ram_estimada_mb(disco)
    cargable, motivo = decidir_carga(hall is not None, ram_min, ram_disponible_mb, ram_total_mb)
    return {"id": capa["id"], "nombre": capa["nombre"], "familia": capa["familia"],
            "formato": capa["formato"], "parametros": capa["parametros"],
            "capa": capa["capa"], "estado_catalogo": capa["estado"],
            "disponible": hall is not None, "ruta": hall["ruta"] if hall else None,
            "disco_mb": disco, "ram_min_mb": ram_min,
            "cargable": cargable, "motivo": motivo}


def informe(catalogo: List[Dict[str, Any]], hallados: List[Dict[str, Any]], ram_total_mb: float,
            ram_disponible_mb: float, raices: List[Path]) -> Dict[str, Any]:
    """El informe completo: qué Bonsai hay, cuánto ocupa y si se puede cargar."""
    pares = emparejar(catalogo, hallados)
    modelos = [_modelo(capa, pares.get(capa["id"]), ram_disponible_mb, ram_total_mb)
               for capa in catalogo]
    emparejados = {m["ruta"] for m in modelos if m["ruta"]}
    for hall in hallados:
        if hall["ruta"] in emparejados:
            continue
        ram_min = ram_estimada_mb(hall["disco_mb"])
        cargable, motivo = decidir_carga(True, ram_min, ram_disponible_mb, ram_total_mb)
        modelos.append({"id": "local:" + hall["nombre"], "nombre": hall["nombre"],
                        "familia": hall["familia"], "formato": hall["formato"],
                        "parametros": "", "capa": "", "estado_catalogo": "fuera del catálogo",
                        "disponible": True, "ruta": hall["ruta"], "disco_mb": hall["disco_mb"],
                        "ram_min_mb": ram_min, "cargable": cargable, "motivo": motivo})
    disponibles = [m for m in modelos if m["disponible"]]
    cargables = [m for m in modelos if m["cargable"]]
    return {"generado": datetime.now(timezone.utc).isoformat(),
            "neurona": {"maquina": platform.node(), "sistema": platform.system(),
                        "arquitectura": platform.machine(), "cpu_logicos": os.cpu_count() or 0,
                        "ram_total_mb": ram_total_mb, "ram_disponible_mb": ram_disponible_mb,
                        "fuente_ram": "/proc/meminfo" if _leer_meminfo() else "sysconf"},
            "raices": [str(r) for r in raices],
            "modelos": modelos,
            "resumen": {"total": len(modelos), "disponibles": len(disponibles),
                        "cargables": len(cargables), "no_cargables": len(modelos) - len(cargables)}}


def main(argv: Optional[List[str]] = None) -> int:
    parser = argparse.ArgumentParser(description="Verifica los modelos Bonsai de esta neurona")
    parser.add_argument("--ruta", action="append", default=[],
                        help="carpeta de modelos extra (repetible)")
    args = parser.parse_args(argv)
    raices: List[Path] = []
    for ruta in list(args.ruta) + [str(r) for r in RAICES_DEFECTO]:
        expandida = Path(ruta).expanduser()
        if expandida not in raices:
            raices.append(expandida)
    hallados: Dict[str, Dict[str, Any]] = {}
    for raiz in raices:
        for hall in escanear(raiz):
            hallados.setdefault(hall["ruta"], hall)
    ram_total = memoria_total_mb()
    ram_disponible = memoria_disponible_mb(_leer_meminfo(), memoria_libre_sysconf_mb())
    datos = informe(leer_catalogo(), list(hallados.values()), ram_total, ram_disponible, raices)
    print(json.dumps(datos, ensure_ascii=False, indent=2))
    return 0


if __name__ == "__main__":
    sys.exit(main())
