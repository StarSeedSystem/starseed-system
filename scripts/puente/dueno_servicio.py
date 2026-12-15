#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Dueño de servicio · núcleo puro con E/S inyectable (MIG1214A).

Decide qué nodo corre cada servicio programado:
- Un servicio corre en UN dueño a la vez
- Si el dueño calla (sin latido > silencio_min), lo toma el primer respaldo vivo
- La Mac es el respaldo final
- Servicios no declarados corren solo en 'mac'

Config: config/servicios-duenos.json
  {servicio: {dueno: 'mac'|'a1'|'maggabox', respaldo: [...], silencio_min: int, activo: bool}}

Latidos: JSON por servicio y nodo en directorio (escritura atómica tmp+replace).
Variable de entorno STARSEED_NODO para el nodo actual (por defecto 'mac').

CLI: python3 dueno_servicio.py decidir <servicio> imprime JSON.
"""
from __future__ import annotations

import argparse
import json
import os
import re
import sys
import tempfile
import time
from datetime import datetime
from pathlib import Path
from typing import Any


# Rutas por defecto
RAIZ_DEF = Path(__file__).parent.parent.parent
CONFIG_DEF = RAIZ_DEF / "config" / "servicios-duenos.json"
LATIDOS_DEF = RAIZ_DEF / "starseed_memory_root" / "latidos"
NODO_DEFECTO = "mac"


def _sanitizar_nombre(nombre: str, tipo: str) -> str:
    """Sanitiza servicio o nodo para prevenir path-traversal.
    
    Raises:
        ValueError: Si el nombre contiene caracteres prohibidos.
    """
    if not nombre:
        raise ValueError(f"{tipo} vacío")
    if ".." in nombre or "/" in nombre or "\\" in nombre:
        raise ValueError(f"{tipo} contiene caracteres de ruta prohibidos: {nombre}")
    if not re.match(r"^[a-zA-Z0-9_-]+$", nombre):
        raise ValueError(f"{tipo} contiene caracteres no válidos: {nombre}")
    return nombre


def _validar_respaldo(respaldo: Any) -> list[str]:
    """Valida que respaldo sea una lista de nodos válidos.
    
    Raises:
        ValueError: Si respaldo no es una lista o contiene nodos inválidos.
    """
    if not isinstance(respaldo, list):
        raise ValueError(f"respaldo debe ser una lista, recibido: {type(respaldo).__name__}")
    for r in respaldo:
        if not isinstance(r, str):
            raise ValueError(f"respaldo contiene nodo no string: {r}")
    return respaldo


def _validar_silencio_min(silencio_min: Any) -> int:
    """Valida y convierte silencio_min a entero.
    
    Raises:
        ValueError: Si silencio_min no es convertible a entero positivo.
    """
    try:
        valor = int(silencio_min)
        if valor < 0:
            raise ValueError("silencio_min debe ser no negativo")
        return valor
    except (TypeError, ValueError) as e:
        raise ValueError(f"silencio_min debe ser un número entero válido: {silencio_min}") from e


# ─────────────────────────────── Utilidades de E/S ───────────────────────────────

def _leer_json(ruta: Path | str, defecto=None):
    try:
        with open(ruta, encoding="utf-8") as f:
            return json.load(f)
    except (OSError, ValueError):
        return defecto


def _escribir_atomico(ruta: Path, datos):
    ruta.parent.mkdir(parents=True, exist_ok=True)
    fd, tmp = tempfile.mkstemp(dir=ruta.parent, prefix=".tmp_")
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as f:
            json.dump(datos, f, ensure_ascii=False, indent=1)
            f.write("\n")
        os.replace(tmp, ruta)
    except BaseException:
        if os.path.exists(tmp):
            os.unlink(tmp)
        raise


# ─────────────────────────────── Funciones puras públicas ───────────────────────────────

def leer_config(ruta: Path | str | None = None) -> dict[str, Any]:
    """Lee config/servicios-duenos.json. Devuelve dict vacío si no existe o es inválido."""
    return _leer_json(ruta or CONFIG_DEF, {})


def leer_latidos(ruta_dir: Path | str) -> dict[str, dict[str, float]]:
    """Lee todos los latidos del directorio. Devuelve {servicio: {nodo: timestamp}}."""
    ruta = Path(ruta_dir)
    if not ruta.exists():
        return {}
    latidos: dict[str, dict[str, float]] = {}
    for archivo in ruta.glob("*.json"):
        try:
            with open(archivo, encoding="utf-8") as f:
                data = json.load(f)
            servicio = data.get("servicio")
            nodo = data.get("nodo")
            ts = data.get("ts")
            if servicio and nodo and isinstance(ts, (int, float)):
                latidos.setdefault(servicio, {})[nodo] = float(ts)
        except (OSError, ValueError):
            continue
    return latidos


def latido(servicio: str, nodo: str, ruta_dir: Path | str) -> None:
    """Escribe un latido para servicio+nodo con timestamp actual (escritura atómica).
    
    Raises:
        ValueError: Si servicio o nodo contienen caracteres de ruta.
    """
    servicio = _sanitizar_nombre(servicio, "servicio")
    nodo = _sanitizar_nombre(nodo, "nodo")
    ruta = Path(ruta_dir)
    archivo = ruta / f"{servicio}__{nodo}.json"
    _escribir_atomico(archivo, {"servicio": servicio, "nodo": nodo, "ts": time.time()})


def decidir(
    servicio: str,
    nodo_actual: str,
    ahora: float,
    cfg: dict[str, Any],
    latidos_dir: Path | str | None = None,
) -> dict[str, Any]:
    """Decide si el nodo actual debe correr el servicio.

    Returns:
        {"corro": bool, "motivo": str}
    
    Raises:
        ValueError: Si la configuración tiene tipos inválidos (respaldo no lista, silencio_min no numérico).
    """
    # Servicio no declarado → solo mac
    if servicio not in cfg:
        if nodo_actual == "mac":
            return {"corro": True, "motivo": "servicio no declarado: corre solo en mac"}
        return {"corro": False, "motivo": "servicio no declarado: solo mac lo corre"}

    s_cfg = cfg[servicio]
    # Config inactiva → solo mac
    if not s_cfg.get("activo", True):
        if nodo_actual == "mac":
            return {"corro": True, "motivo": "config inactiva: corre solo en mac"}
        return {"corro": False, "motivo": "config inactiva: solo mac lo corre"}

    dueno = s_cfg.get("dueno", "mac")
    respaldo = _validar_respaldo(s_cfg.get("respaldo", []))
    silencio_min = _validar_silencio_min(s_cfg.get("silencio_min", 10))

    # Leer latidos
    latidos = leer_latidos(latidos_dir or LATIDOS_DEF)
    latidos_servicio = latidos.get(servicio, {})

    # ¿Está vivo el dueño?
    ts_dueno = latidos_servicio.get(dueno)
    dueno_vivo = ts_dueno is not None and (ahora - ts_dueno) < (silencio_min * 60)

    def _vivo(nodo: str) -> bool:
        ts = latidos_servicio.get(nodo)
        return ts is not None and (ahora - ts) < (silencio_min * 60)

    # (SUP1215B) El nodo que llama está vivo: lo dice que esté decidiendo. Su latido solo se escribe cuando
    # corre (director-nube escribe el suyo DESPUÉS de decidir que corre), así que exigirse un latido fresco
    # a sí mismo no se cumple nunca al arrancar. Medido el 15-12: desde las 21:24 del 14-12 la Mac (respaldo
    # del director de la nube, con el dueño «maggabox» sin latido) repetía «dueño maggabox callado, ningún
    # respaldo vivo (incluyéndome)» cada 240 s; nadie lanzó GitHub Actions ni devolvió las 50 tareas
    # «reasignada · nube» de runs ya terminados, y el enjambre se quedó sin trabajo. Lo de los DEMÁS nodos
    # sigue saliendo de sus latidos, y nunca corren dos a la vez con un latido fresco del otro.
    if nodo_actual == dueno:
        if dueno_vivo:
            return {"corro": True, "motivo": f"soy el dueño ({dueno}) y estoy vivo"}
        # Dueño callado: si un respaldo lo lleva (latido fresco), no se lo quito; si nadie lo lleva, vuelvo.
        llevan = [r for r in respaldo if r != nodo_actual and _vivo(r)]
        if llevan:
            return {"corro": False,
                    "motivo": f"soy el dueño ({dueno}) pero callé (> {silencio_min} min) y lo lleva el respaldo {llevan[0]}"}
        return {"corro": True,
                "motivo": f"soy el dueño ({dueno}): callé (> {silencio_min} min) y ningún respaldo lo lleva, vuelvo"}

    # Nodo actual es un respaldo
    if nodo_actual in respaldo:
        if dueno_vivo:
            return {"corro": False, "motivo": f"dueño {dueno} vivo, espero"}
        # Dueño callado: corro si soy el primer respaldo vivo (yo lo estoy: SUP1215B)
        for r in respaldo:
            if r == nodo_actual:
                return {"corro": True, "motivo": f"dueño {dueno} callado, soy primer respaldo vivo ({nodo_actual})"}
            if _vivo(r):
                return {"corro": False, "motivo": f"dueño {dueno} callado, pero respaldo {r} vivo antes que yo"}

    # Nodo actual no es ni dueño ni respaldo → solo mac si es mac
    if nodo_actual == "mac":
        if dueno_vivo:
            return {"corro": False, "motivo": f"dueño {dueno} vivo, mac espera"}
        # Dueño callado, mac es respaldo final
        for r in respaldo:
            ts_r = latidos_servicio.get(r)
            r_vivo = ts_r is not None and (ahora - ts_r) < (silencio_min * 60)
            if r_vivo:
                return {"corro": False, "motivo": f"respaldo {r} vivo, mac espera"}
        return {"corro": True, "motivo": "dueño y respaldos callados, mac corre como respaldo final"}

    return {"corro": False, "motivo": f"no soy dueño ({dueno}) ni respaldo ({respaldo})"}


# ─────────────────────────────── CLI ───────────────────────────────

def _parse_args(argv: list[str]) -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Dueño de servicio")
    sub = parser.add_subparsers(dest="comando", required=True)

    p_decidir = sub.add_parser("decidir", help="Decide si corro el servicio")
    p_decidir.add_argument("servicio", help="Nombre del servicio")
    p_decidir.add_argument("--config", help="Ruta a servicios-duenos.json")
    p_decidir.add_argument("--latidos-dir", help="Directorio de latidos")
    p_decidir.add_argument("--ahora", type=float, help="Timestamp actual (por defecto time.time())")
    p_decidir.add_argument("--nodo", help="Nodo actual (por defecto STARSEED_NODO o 'mac')")

    return parser.parse_args(argv)


def main(argv: list[str] | None = None, salida=None) -> int:
    argv = list(argv) if argv is not None else sys.argv[1:]
    if argv and (argv[0].endswith("dueno_servicio.py") or argv[0].startswith("-")):
        argv = argv[1:]
    salida = salida or sys.stdout

    args = _parse_args(argv)
    ahora = args.ahora or time.time()
    nodo = args.nodo or os.environ.get("STARSEED_NODO", NODO_DEFECTO)
    cfg = leer_config(args.config) if args.config else leer_config()
    latidos_dir = args.latidos_dir or LATIDOS_DEF

    if args.comando == "decidir":
        res = decidir(args.servicio, nodo, ahora, cfg, latidos_dir)
        salida.write(json.dumps(res, ensure_ascii=False))
        salida.write("\n")
        return 0 if res["corro"] else 1

    return 2


if __name__ == "__main__":
    sys.exit(main())
