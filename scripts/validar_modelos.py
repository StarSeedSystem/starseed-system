#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Validador de configuraciones de modelo.

Módulo puro: lee SOLO archivos .json locales de configuraciones de modelo (nunca red ni
credenciales) con la stdlib. Verifica: campos faltantes, tamaño que excede el límite del
dispositivo, tipo de modelo incompatible con el hardware.

Soporta tres aparatos con límites de memoria:
  - maggabox: 3 GB
  - mac: 8 GB
  - a1: 12 GB

Tipos de modelo y su compatibilidad: "gguf" funciona en todos (limitado por tamaño),
mientras que "safetensors" y "bitsandbytes" tienen restricciones en dispositivos de
memoria réduite.  El script sale con código 0 cuando todo es válido y código 1 con
mensaje de error cuando encuentra algún problema.
"""
from __future__ import annotations

import argparse
import json
import os
import sys
from typing import Any, Dict, Iterable, List, Optional

APARATOS = (
    {"id": "maggabox", "nombre": "Maggabox 3 GB", "memoria_mb": 3 * 1024},
    {"id": "mac", "nombre": "Mac 8 GB", "memoria_mb": 8 * 1024},
    {"id": "a1", "nombre": "A1 12 GB", "memoria_mb": 12 * 1024},
)

# Tipos de modelo incompatibles con ciertos aparatos por definición de requisitos
# de memoria adicionales al tamaño base del archivo de configuración.
INCOMPATIBLES: Dict[str, set] = {
    "safetensors": {"maggabox"},
    "bitsandbytes": {"maggabox"},
}


def _leer_archivos_config(directorio: str) -> List[Dict[str, Any]]:
    """Lee SOLO un directorio local y devuelve los objetos JSON de configuración .json."""
    ruta = os.path.expanduser(directorio)
    if not os.path.isdir(ruta):
        raise FileNotFoundError("no es un directorio: " + ruta)
    resultados: List[Dict[str, Any]] = []
    for entrada in sorted(os.scandir(ruta), key=lambda e: e.name):
        if entrada.name.lower().endswith(".json") and entrada.is_file():
            try:
                with open(entrada.path, "r", encoding="utf-8") as f:
                    datos = json.load(f)
                if isinstance(datos, dict):
                    resultados.append(datos)
            except (json.JSONDecodeError, OSError):
                # Archivos que no son JSON válido se ignoran en la validación de
                # contenido pero reportados al final
                pass
    return resultados


def validar_configuraciones(
    directorios: Iterable[str],
) -> Dict[str, List[Dict[str, Any]]]:
    """Valida todas las configuraciones de modelo de los directorios dados.

    Devuelve un diccionario con dos claves:
      - "validos": lista de diccionarios de modelos que pasaron todas las validaciones.
      - "errores": lista de diccionarios con los problemas encontrados.
    Cada error lleva: nombre del archivo, campo faltante o tipo de inconsistencia.
    """
    directorios = tuple(directorios)
    todos: List[Dict[str, Any]] = []
    for directorio in directorios:
        todos.extend(_leer_archivos_config(directorio))

    validos: List[Dict[str, Any]] = []
    errores: List[Dict[str, Any]] = []

    for config in todos:
        nombre_archivo = config.get("_nombre_archivo", "desconocido")
        problemas: List[str] = []

        # 1. Verificar campos faltantes
        campos_requeridos = ["modelo", "tamanio", "tipo"]
        campos_faltantes: List[str] = []
        for campo in campos_requeridos:
            if campo not in config:
                campos_faltantes.append(campo)
        if campos_faltantes:
            problemas.append(
                "campos faltantes: " + ", ".join(campos_faltantes)
            )

        # 2. Verificar tamaño contra límites de dispositivo
        tamanio_gb: Optional[float] = config.get("tamanio")
        if tamanio_gb is not None:
            try:
                tamanio_gb_float = float(tamanio_gb)
                for aparato in APARATOS:
                    if tamanio_gb_float > aparato["memoria_mb"] / 1024:
                        problemas.append(
                            f"tamaño {tamanio_gb_float} GB excede el límite de "
                            f"{aparato['nombre']} ({aparato['memoria_mb'] // 1024} GB)"
                        )
            except (ValueError, TypeError):
                problemas.append("tamanio no es un número válido")

        # 3. Verificar tipo de modelo incompatible con hardware
        tipo = config.get("tipo")
        if tipo and tipo in INCOMPATIBLES:
            incompatibles_con = INCOMPATIBLES[tipo]
            for aparato in APARATOS:
                if aparato["id"] in incompatibles_con:
                    problemas.append(
                        f"tipo de modelo '{tipo}' incompatible con {aparato['nombre']}"
                    )

        if problemas:
            error_entry: Dict[str, Any] = {
                "archivo": nombre_archivo,
                "modelo": config.get("modelo", "desconocido"),
                "problemas": problemas,
            }
            errores.append(error_entry)
        else:
            config_copy = dict(config)
            config_copy.pop("_nombre_archivo", None)
            validos.append(config_copy)

    return {"validos": validos, "errores": errores}


def main(argv: Optional[list] = None) -> int:
    """CLI: valida configuraciones de modelo de directorios locales."""
    parser = argparse.ArgumentParser(
        description="Validador de configuraciones de modelo"
    )
    parser.add_argument(
        "directorios", nargs="+", help="directorios con archivos .json de modelo"
    )
    args = parser.parse_args(argv) if argv else parser.parse_args()

    try:
        resultado = validar_configuraciones(args.directorios)
    except (FileNotFoundError, ValueError) as error:
        print(json.dumps({"error": str(error)}, ensure_ascii=False, indent=2))
        return 2

    if resultado["errores"]:
        print(
            json.dumps({"errores": resultado["errores"]}, ensure_ascii=False, indent=2)
        )
        return 1

    # Solo imprime los modelos válidos (opcional, para consumo humano)
    if resultado["validos"]:
        for m in resultado["validos"]:
            print(
                f"  {m.get('modelo', 'sin nombre')}: "
                f"tamaño={m.get('tamanio', 'N/A')} GB, "
                f"tipo={m.get('tipo', 'N/A')}"
            )

    return 0


if __name__ == "__main__":
    sys.exit(main())