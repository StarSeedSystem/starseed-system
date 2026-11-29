#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Los avisos de la dirección publicados sin la Mac entran en el registro del canal principal.

La rama huérfana `direccion/salida` guarda avisos `avisos/AAAAMMDDTHHMMSSZ-<id>.json`
(`{"canal":"principal","de":"director-presidente","texto":"…"}`). Un flujo de GitHub Actions
ya los manda a Telegram con el bot del canal principal. Este módulo NO reenvía nada: solo
deja cada aviso en el registro del canal de la Mac (`director/chat.jsonl`), con su mismo id
(el nombre del archivo) y su hora, para que Genesis lo enseñe al volver.

Llamarlo cada 5 minutos desde el cartero o el vigía, sin conectar todavía a ningún servicio:
    python3 scripts/puente/avisos_sin_mac.py --una-pasada
Es idempotente: marca lo visto en `~/.starseed/direccion/avisos-sin-mac-vistos.json` y no
duplica una entrada aunque se pierda esa marca. Sin red o sin la rama sale con 0 y lo dice.
"""
from __future__ import annotations

import argparse
import json
import os
import re
import subprocess
import sys
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Callable, Dict, Iterable, List, Optional, Set

AQUI = os.path.dirname(os.path.abspath(__file__))
if AQUI not in sys.path:
    sys.path.insert(0, AQUI)

import sincronizador_direccion as SD

RAIZ_REPO = Path(__file__).resolve().parents[2]
RAMA = "origin/direccion/salida"
PATRON = re.compile(r"^avisos/\d{8}T\d{6}Z-[a-z0-9-]{4,40}\.json$")
RUTA_VISTOS = "~/.starseed/direccion/avisos-sin-mac-vistos.json"
TOPE_TEXTO = 3500
CANAL = "principal"
AUTOR = "director-presidente"
ORIGEN = "github-sin-mac"


def nombre_valido(ruta: str) -> bool:
    """PURA. ¿La ruta es un aviso con el nombre canónico de la rama `direccion/salida`?"""
    return bool(PATRON.match(str(ruta or "")))


def leer_aviso(texto_json: str) -> Optional[Dict[str, str]]:
    """PURA. Valida el JSON de un aviso; devuelve el aviso normalizado o None."""
    try:
        crudo = json.loads(texto_json)
    except (TypeError, ValueError):
        return None
    if not isinstance(crudo, dict):
        return None
    texto = crudo.get("texto")
    if not isinstance(texto, str):
        return None
    texto = texto.strip()
    if not texto or len(texto) > TOPE_TEXTO:
        return None
    if crudo.get("canal") != CANAL or crudo.get("de") != AUTOR:
        return None
    return {"canal": CANAL, "de": AUTOR, "texto": texto}


def _fecha_de(nombre: str) -> Optional[datetime]:
    """PURA. Hora UTC del nombre `…/AAAAMMDDTHHMMSSZ-<id>.json`, o None si no encaja."""
    m = re.search(r"(\d{8}T\d{6})Z", str(nombre or ""))
    if not m:
        return None
    try:
        return datetime.strptime(m.group(1), "%Y%m%dT%H%M%S").replace(tzinfo=timezone.utc)
    except ValueError:
        return None


def pendientes(nombres: Iterable[str], vistos: Iterable[str]) -> List[str]:
    """PURA. Avisos válidos que aún no están vistos, del más antiguo al más nuevo."""
    ya = {str(v) for v in (vistos or [])}
    unicos: Dict[str, str] = {}
    for nombre in nombres or []:
        texto = str(nombre or "")
        if nombre_valido(texto) and texto not in ya:
            unicos.setdefault(texto, texto)
    tope = datetime.max.replace(tzinfo=timezone.utc)
    return sorted(unicos, key=lambda n: (_fecha_de(n) or tope, n))


def entrada_de_canal(nombre: str, aviso: Dict[str, str]) -> Dict[str, Any]:
    """PURA. Entrada para `director/chat.jsonl`: id = archivo, hora del nombre, origen sin Mac."""
    fecha = _fecha_de(nombre)
    return {
        "id": os.path.basename(str(nombre)),
        "t": fecha.isoformat() if fecha else "",
        "de": AUTOR,
        "rol": "director",
        "tipo": "aviso",
        "texto": str(aviso.get("texto") or ""),
        "canal": AUTOR,
        "origen": ORIGEN,
    }


def cargar_vistos(ruta: Optional[str] = None) -> Set[str]:
    """Lee la marca de avisos ya incorporados; si falta o está rota, devuelve el conjunto vacío."""
    objetivo = Path(os.path.expanduser(ruta or RUTA_VISTOS))
    try:
        crudo = json.loads(objetivo.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return set()
    if isinstance(crudo, dict):
        crudo = crudo.get("vistos")
    return {str(x) for x in crudo} if isinstance(crudo, list) else set()


def guardar_vistos(vistos: Iterable[str], ruta: Optional[str] = None) -> None:
    """Guarda la marca de forma atómica (temporal + `os.replace`)."""
    objetivo = Path(os.path.expanduser(ruta or RUTA_VISTOS))
    objetivo.parent.mkdir(parents=True, exist_ok=True)
    temporal = objetivo.with_suffix(objetivo.suffix + ".tmp")
    temporal.write_text(json.dumps({"vistos": sorted(set(vistos))}, ensure_ascii=False), encoding="utf-8")
    os.replace(temporal, objetivo)


def _correr_git(args: List[str], raiz: Optional[Path] = None) -> tuple:
    """Ejecuta `git -C <raiz> …` sin lanzar: devuelve (código, stdout)."""
    try:
        r = subprocess.run(["git", "-C", str(raiz or RAIZ_REPO)] + list(args),
                           capture_output=True, text=True, timeout=60, check=False)
        return r.returncode, r.stdout
    except (OSError, subprocess.SubprocessError):
        return 1, ""


def _ids_registro(ruta: Path) -> Set[str]:
    """Ids ya presentes en el registro del canal (para no duplicar aunque se pierda la marca).

    Acepta tanto el nombre del archivo como una ruta `avisos/…` que hubiera quedado de antes.
    """
    ids: Set[str] = set()
    for r in SD._leer_jsonl_canal(ruta, limite=100000):
        if not isinstance(r, dict):
            continue
        ident = str(r.get("id") or "")
        if ident:
            ids.add(ident)
            ids.add(os.path.basename(ident))
    return ids


def una_pasada(raiz: Optional[Path] = None, correr_fn: Optional[Callable[[List[str]], tuple]] = None,
               vistos_path: Optional[str] = None, salida: Callable[[str], None] = print) -> int:
    """Una pasada: fetch, lee la rama, añade al registro lo nuevo. Nunca lanza; sale con 0."""
    correr = correr_fn or (lambda args: _correr_git(args, raiz))
    try:
        codigo, _ = correr(["fetch", "origin", "direccion/salida"])
        if codigo != 0:
            salida("avisos-sin-mac: sin red o sin permiso para actualizar la rama; nada que hacer")
            return 0
        codigo, listado = correr(["ls-tree", "-r", "--name-only", RAMA, "avisos/"])
        if codigo != 0:
            salida("avisos-sin-mac: no existe %s; nada que hacer" % RAMA)
            return 0
        nombres = [linea.strip() for linea in str(listado or "").splitlines() if linea.strip()]
        vistos = cargar_vistos(vistos_path)
        pend = pendientes(nombres, vistos)
        if not pend:
            salida("avisos-sin-mac: sin avisos nuevos")
            return 0
        ids = _ids_registro(SD._archivo_canal_jsonl(CANAL, raiz=raiz))
        nuevos = 0
        for nombre in pend:
            codigo, texto = correr(["show", "%s:%s" % (RAMA, nombre)])
            if codigo != 0:
                salida("avisos-sin-mac: no pude leer %s; se reintenta en la próxima pasada" % nombre)
                continue
            aviso = leer_aviso(texto)
            if aviso is None:
                vistos.add(nombre)
                salida("avisos-sin-mac: %s no es un aviso válido; lo ignoro" % nombre)
                continue
            entrada = entrada_de_canal(nombre, aviso)
            if entrada["id"] not in ids:
                SD._escribir_jsonl_canal(CANAL, entrada, raiz=raiz)
                ids.add(entrada["id"])
                nuevos += 1
            vistos.add(nombre)
        guardar_vistos(vistos, vistos_path)
        salida("avisos-sin-mac: %d aviso(s) nuevo(s) en el registro del canal" % nuevos)
        return 0
    except Exception as e:  # noqa: BLE001 — el vigía no puede caerse por esto
        salida("avisos-sin-mac: no pude terminar la pasada (%s)" % type(e).__name__)
        return 0


def main(argv: Optional[List[str]] = None) -> int:
    """CLI: `--una-pasada` hace una sola pasada (cartero o vigía, cada 5 minutos)."""
    parser = argparse.ArgumentParser(description="Avisos de la dirección sin la Mac → registro del canal")
    parser.add_argument("--una-pasada", action="store_true",
                        help="hace una sola pasada (para el cartero o el vigía, cada 5 min)")
    args = parser.parse_args(argv)
    if args.una_pasada:
        return una_pasada()
    parser.print_help()
    return 0


if __name__ == "__main__":
    sys.exit(main())
