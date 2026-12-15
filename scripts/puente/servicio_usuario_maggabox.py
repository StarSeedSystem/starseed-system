#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Genera (y con --instalar instala) una unidad systemd de usuario para un servicio de StarSeed en la Maggabox.

La unidad se llama `starseed-<servicio>.service`, incluye Restart=always y
STARSEED_NODO=maggabox. Por defecto --seco (solo imprime la unidad).
"""
from __future__ import annotations

import argparse
import os
import subprocess
import sys
from io import TextIOBase
from pathlib import Path
from typing import Any


RAIZ_DEF = Path(__file__).parent.parent.parent
SYSTEMD_USER_DIR = Path.home() / ".config" / "systemd" / "user"


def _sanitizar_servicio(nombre: str) -> str:
    """Valida nombre de servicio: solo alfanumérico, guión y guión bajo."""
    if not nombre:
        raise ValueError("nombre de servicio vacío")
    if not all(c.isalnum() or c in "-_" for c in nombre):
        raise ValueError(f"nombre de servicio inválido: {nombre}")
    return nombre


def _validar_script(ruta: Path) -> Path:
    """Valida que el script existe y es ejecutable/legible."""
    if not ruta.exists():
        raise FileNotFoundError(f"script no encontrado: {ruta}")
    if not os.access(ruta, os.R_OK):
        raise PermissionError(f"script no legible: {ruta}")
    return ruta


def generar_unidad(
    servicio: str,
    script: Path,
    *,
    entorno: dict[str, str] | None = None,
    descripcion: str | None = None,
    despues: list[str] | None = None,
    requiere: list[str] | None = None,
) -> str:
    """Genera el contenido de la unidad systemd de usuario.

    Args:
        servicio: Nombre del servicio (ej. "director-nube").
        script: Ruta al script a ejecutar (ej. "scripts/puente/director-nube.py").
        entorno: Variables de entorno adicionales.
        descripcion: Descripción legible.
        despues: Unidades After=.
        requiere: Unidades Requires=.

    Returns:
        Contenido de la unidad como string.
    """
    servicio = _sanitizar_servicio(servicio)
    script = _validar_script(script)

    lineas = [
        "[Unit]",
        f"Description={descripcion or f'Servicio StarSeed {servicio}'}",
    ]
    if despues:
        lineas.append("After=" + " ".join(despues))
    if requiere:
        lineas.append("Requires=" + " ".join(requiere))

    lineas.extend([
        "",
        "[Service]",
        "Type=simple",
        f"ExecStart={sys.executable} {script}",
        "Restart=always",
        "RestartSec=10",
        "Environment=STARSEED_NODO=maggabox",
    ])

    # Entorno base + adicionales
    env_base = {
        "STARSEED_ROOT": str(RAIZ_DEF),
        "PYTHONPATH": str(RAIZ_DEF),
    }
    if entorno:
        env_base.update(entorno)

    for k, v in sorted(env_base.items()):
        lineas.append(f"Environment={k}={v}")

    lineas.extend([
        "",
        "[Install]",
        "WantedBy=default.target",
        "",
    ])

    return "\n".join(lineas)


def escribir_unidad(contenido: str, servicio: str, *, seco: bool = True, salida: TextIOBase | None = None) -> Path:
    """Escribe la unidad en el directorio systemd de usuario.

    Args:
        contenido: Contenido de la unidad.
        servicio: Nombre del servicio.
        seco: Si True, solo imprime y no escribe (por defecto True).
        salida: Stream de salida para modo seco (por defecto sys.stdout).

    Returns:
        Ruta donde se escribió (o se habría escrito).
    """
    servicio = _sanitizar_servicio(servicio)
    destino = SYSTEMD_USER_DIR / f"starseed-{servicio}.service"

    if seco:
        (salida or sys.stdout).write(contenido)
        (salida or sys.stdout).write("\n")
        return destino

    SYSTEMD_USER_DIR.mkdir(parents=True, exist_ok=True)
    destino.write_text(contenido, encoding="utf-8")
    return destino


def instalar_unidad(servicio: str) -> None:
    """Recarga systemd y habilita/arranca la unidad."""
    servicio = _sanitizar_servicio(servicio)
    subprocess.run(["systemctl", "--user", "daemon-reload"], check=True)
    subprocess.run(["systemctl", "--user", "enable", f"starseed-{servicio}.service"], check=True)
    subprocess.run(["systemctl", "--user", "start", f"starseed-{servicio}.service"], check=True)


def _parse_args(argv: list[str]) -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Genera unidad systemd de usuario para Maggabox")
    parser.add_argument("servicio", help="Nombre del servicio (ej. director-nube)")
    parser.add_argument("script", help="Ruta al script desde la raíz del repo (ej. scripts/puente/director-nube.py)")
    parser.add_argument("--descripcion", help="Descripción legible de la unidad")
    parser.add_argument("--despues", action="append", default=[], help="Unidad After= (repetible)")
    parser.add_argument("--requiere", action="append", default=[], help="Unidad Requires= (repetible)")
    parser.add_argument("--env", action="append", default=[], help="Variable de entorno KEY=VAL (repetible)")
    parser.add_argument("--seco", action="store_true", default=True, help="Solo imprime la unidad (por defecto)")
    parser.add_argument("--instalar", action="store_true", help="Instala y arranca la unidad (implica --no-seco)")
    parser.add_argument("--no-seco", action="store_false", dest="seco", help="Escribe la unidad en disco")

    return parser.parse_args(argv)


def main(argv: list[str] | None = None, salida: TextIOBase | None = None) -> int:
    argv = list(argv) if argv is not None else sys.argv[1:]
    args = _parse_args(argv)

    # --instalar implica --no-seco
    seco = args.seco and not args.instalar

    script_path = RAIZ_DEF / args.script
    entorno = {}
    for e in args.env:
        if "=" in e:
            k, v = e.split("=", 1)
            entorno[k] = v

    contenido = generar_unidad(
        servicio=args.servicio,
        script=script_path,
        entorno=entorno,
        descripcion=args.descripcion,
        despues=args.despues or None,
        requiere=args.requiere or None,
    )

    destino = escribir_unidad(contenido, args.servicio, seco=seco, salida=salida)
    if seco:
        (salida or sys.stderr).write(f"# Unidad generada (seco): {destino}\n")
        return 0

    (salida or sys.stderr).write(f"Unidad escrita en: {destino}\n")
    if args.instalar:
        try:
            instalar_unidad(args.servicio)
            (salida or sys.stderr).write(f"Unidad starseed-{args.servicio}.service instalada y arrancada\n")
        except subprocess.CalledProcessError as e:
            (salida or sys.stderr).write(f"Error instalando unidad: {e}\n")
            return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
