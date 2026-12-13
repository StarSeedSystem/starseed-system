#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Pruebas para el registro único de directores (DIR1212F).

Verifica que:
1. Cada plist de deploy/launchd/com.starseed.*.plist que lance un guion de scripts/puente
   está en el registro.
2. Cada guion del registro que es un archivo bajo scripts/puente/ existe.
3. El registro tiene la estructura esperada (nombre, guion, servicio, intervalo, archivos).
"""

import json
import os
import re
import subprocess
import sys
import xml.etree.ElementTree as ET
from pathlib import Path

# Añadir scripts/puente al path para importar el módulo
DIRECTORIO = Path(__file__).parent
if str(DIRECTORIO) not in sys.path:
    sys.path.insert(0, str(DIRECTORIO))

import registro_directores as RD  # noqa: E402


RAIZ = Path(__file__).resolve().parent.parent.parent
DEPLOY_LAUNCHD = RAIZ / "deploy" / "launchd"
SCRIPTS_PUENTE = RAIZ / "scripts" / "puente"
REGISTRO_PATH = SCRIPTS_PUENTE / "directores.json"


def _leer_plist(ruta: Path) -> dict:
    """Lee un plist (XML) y devuelve dict con Label y ProgramArguments."""
    try:
        tree = ET.parse(ruta)
        root = tree.getroot()
        # plist estructura: <dict><key>Label</key><string>...</string>...
        data = {}
        current_key = None
        for elem in root.iter():
            if elem.tag == "key":
                current_key = elem.text
            elif current_key and elem.tag in ("string", "array", "dict", "true", "false", "integer", "real"):
                if elem.tag == "array":
                    data[current_key] = [child.text for child in elem if child.tag == "string"]
                elif elem.tag in ("true", "false"):
                    data[current_key] = elem.tag == "true"
                elif elem.tag == "integer":
                    data[current_key] = int(elem.text or "0")
                elif elem.tag == "real":
                    data[current_key] = float(elem.text or "0")
                else:
                    data[current_key] = elem.text
                current_key = None
        return data
    except Exception:
        # Fallback: intentar con plutil si está disponible (macOS)
        try:
            resultado = subprocess.run(
                ["plutil", "-convert", "json", "-o", "-", str(ruta)],
                capture_output=True, text=True, timeout=10
            )
            if resultado.returncode == 0:
                return json.loads(resultado.stdout)
        except Exception:
            pass
        return {}


def test_registro_existe():
    """El archivo de registro existe."""
    assert REGISTRO_PATH.exists(), f"Falta {REGISTRO_PATH}"


def test_registro_es_json_valido():
    """El registro es JSON válido y tiene la estructura esperada."""
    with open(REGISTRO_PATH, encoding="utf-8") as f:
        datos = json.load(f)

    assert isinstance(datos, list), "El registro debe ser una lista"
    assert len(datos) > 0, "El registro no debe estar vacío"

    for entrada in datos:
        assert isinstance(entrada, dict), "Cada entrada debe ser un objeto"
        # Campos obligatorios
        assert "nombre" in entrada, "Falta 'nombre'"
        assert "guion" in entrada, "Falta 'guion'"
        assert "servicio" in entrada, "Falta 'servicio'"
        assert "intervalo" in entrada, "Falta 'intervalo'"
        assert "archivos" in entrada, "Falta 'archivos'"

        assert isinstance(entrada["nombre"], str) and entrada["nombre"], "nombre debe ser string no vacío"
        assert isinstance(entrada["guion"], str) and entrada["guion"], "guion debe ser string no vacío"
        assert isinstance(entrada["servicio"], str) and entrada["servicio"], "servicio debe ser string no vacío"
        assert isinstance(entrada["intervalo"], (str, int)), "intervalo debe ser string o int"
        assert isinstance(entrada["archivos"], list), "archivos debe ser una lista"


def test_cada_plist_de_deploy_launchd_en_registro():
    """Cada plist de deploy/launchd/com.starseed.*.plist que lance un guion de scripts/puente
    está en el registro."""
    plists = list(DEPLOY_LAUNCHD.glob("com.starseed.*.plist"))
    assert plists, "No hay plists en deploy/launchd/"

    with open(REGISTRO_PATH, encoding="utf-8") as f:
        registro = json.load(f)

    # Mapear servicio -> entrada del registro
    por_servicio = {e["servicio"]: e for e in registro}

    for plist in plists:
        plist_data = _leer_plist(plist)
        if not plist_data:
            continue

        args = plist_data.get("ProgramArguments", [])
        if not args:
            continue

        # Buscar el guion de scripts/puente en los argumentos
        guion_encontrado = None
        for arg in args:
            if isinstance(arg, str) and "scripts/puente/" in arg and arg.endswith(".py"):
                guion_encontrado = arg
                break

        if guion_encontrado:
            # El servicio debe estar en el registro
            etiqueta = plist_data.get("Label", plist.stem)
            assert etiqueta in por_servicio, (
                f"El servicio {etiqueta} (lanza {guion_encontrado}) no está en el registro"
            )
            # Verificar que el guion coincide
            entrada = por_servicio[etiqueta]
            assert entrada["guion"] in guion_encontrado or guion_encontrado.endswith(entrada["guion"]), (
                f"Guion mismatch para {etiqueta}: registro={entrada['guion']}, plist={guion_encontrado}"
            )


def test_cada_guion_del_registro_existe():
    """Cada guion referenciado en el registro que es un archivo (termina en .py, .mjs, .sh)
    existe en el sistema de archivos (ruta relativa a RAIZ)."""
    with open(REGISTRO_PATH, encoding="utf-8") as f:
        registro = json.load(f)

    for entrada in registro:
        guion = entrada["guion"]
        # Solo verificar existencia para guiones que son archivos (no comandos como "next start")
        if not (guion.endswith(".py") or guion.endswith(".mjs") or guion.endswith(".sh")):
            # Saltar comandos como "next start"
            continue

        # La ruta del guion es relativa a RAIZ
        ruta_guion = RAIZ / guion
        assert ruta_guion.exists(), f"Guion no existe: {ruta_guion} (entrada: {entrada['nombre']})"
        assert ruta_guion.is_file(), f"No es archivo: {ruta_guion}"


def test_servicios_del_instalador_en_registro():
    """Los servicios principales del instalador (instalar-servicios.py) que son directores
    están en el registro."""
    with open(REGISTRO_PATH, encoding="utf-8") as f:
        registro = json.load(f)

    por_servicio = {e["servicio"]: e for e in registro}

    # Servicios clave que deben estar (los "directores" propiamente dichos)
    servicios_esperados = {
        "com.starseed.vigilante",
        "com.starseed.director",
        "com.starseed.flujo",
        "com.starseed.vigia",
        "com.starseed.produccion",
        "com.starseed.pruebas",
        "com.starseed.revisor",
        "com.starseed.diseno",
        "com.starseed.cartero",
        "com.starseed.autodesarrollo",
        "com.starseed.respaldo-maggabox",
        "com.starseed.alivio-maggabox",
    }

    for servicio in servicios_esperados:
        assert servicio in por_servicio, f"Falta servicio esperado en el registro: {servicio}"


def test_intervalo_tiene_formato_valido():
    """El intervalo tiene un formato válido (segundos como int, o string descriptivo)."""
    with open(REGISTRO_PATH, encoding="utf-8") as f:
        registro = json.load(f)

    for entrada in registro:
        intervalo = entrada["intervalo"]
        if isinstance(intervalo, int):
            assert intervalo > 0, f"Intervalo debe ser positivo: {entrada['nombre']}"
        elif isinstance(intervalo, str):
            assert intervalo, f"Intervalo string vacío: {entrada['nombre']}"
        else:
            assert False, f"Intervalo tipo inválido: {type(intervalo)} en {entrada['nombre']}"


def test_archivos_son_lista_de_strings():
    """El campo archivos es una lista de strings."""
    with open(REGISTRO_PATH, encoding="utf-8") as f:
        registro = json.load(f)

    for entrada in registro:
        archivos = entrada["archivos"]
        assert isinstance(archivos, list), f"archivos no es lista en {entrada['nombre']}"
        for a in archivos:
            assert isinstance(a, str), f"Elemento de archivos no es string en {entrada['nombre']}"


if __name__ == "__main__":
    import pytest
    sys.exit(pytest.main([__file__, "-v"]))
