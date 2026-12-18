#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Configuración del medio Cloudroom para el catálogo de medios del enjambre.

(CL1119) Script de configuración y validación de Cloudroom como contenedor de agentes.
Proporciona funciones para:
- Validar la instalación de Cloudroom
- Configurar modelos disponibles en la nube
- Gestionar el cupo de agentes (100 cada 30 días en plan gratis)

Contrato: `architecture/cloudroom-servidor-agentes.md` §4.
"""
from __future__ import annotations

import json
import os
import re
import shutil
import subprocess
import sys
import time
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional, Tuple, Union

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

REGISTRO = os.path.expanduser("~/.starseed/cloudroom-hilos.json")
CUPO_GRATIS = 100
CICLO_DIAS = 30
MAX_HILOS_SIMULTANEOS = 3

CLI_PATH_DEFAULT = os.path.expanduser("~/.local/bin/room-cli")
APP_CLOUDROOM = "/Applications/Cloudroom.app"


def verificar_instalacion() -> Dict[str, Any]:
    """Verifica si Cloudroom está instalado y accesible.

    Devuelve un dict con:
    - instalado: bool
    - ruta_cli: str (vacío si no se encuentra)
    - app_abierta: bool (solo en macOS)
    - mensaje: str explicativo
    """
    resultado = {
        "instalado": False,
        "ruta_cli": "",
        "app_abierta": False,
        "mensaje": ""
    }

    ruta_cli = _encontrar_cli()
    if ruta_cli:
        resultado["ruta_cli"] = ruta_cli
        resultado["instalado"] = True

    if sys.platform == "darwin" and os.path.isdir(APP_CLOUDROOM):
        resultado["app_abierta"] = _esta_app_abierta()

    if not resultado["instalado"]:
        resultado["mensaje"] = "Cloudroom no está instalado o room-cli no está en el PATH"
    elif sys.platform == "darwin" and not resultado["app_abierta"]:
        resultado["mensaje"] = "Cloudroom instalado pero la app está cerrada"

    return resultado


def _encontrar_cli() -> str:
    """Busca room-cli en las rutas posibles."""
    # Variable de entorno personalizada
    cli_custom = os.environ.get("CLOUDROOM_CLI", "")
    if cli_custom and os.path.isfile(cli_custom):
        return cli_custom

    # Ruta por defecto (~/.local/bin/room-cli)
    ruta_local = os.path.expanduser("~/.local/bin/room-cli")
    for candidato in (CLI_PATH_DEFAULT, ruta_local):
        if candidato and os.path.isfile(candidato):
            return candidato

    # Búsqueda en PATH
    cli_en_path = shutil.which("room-cli")
    if cli_en_path:
        return cli_en_path

    # Dentro de la app (macOS)
    cli_en_app = _buscar_cli_en_app()
    if cli_en_app:
        return cli_en_app

    return ""


def _buscar_cli_en_app() -> str:
    """Busca room-cli dentro de Cloudroom.app en macOS."""
    if not os.path.isdir(APP_CLOUDROOM):
        return ""

    import glob
    patrones = (
        os.path.join(APP_CLOUDROOM, "Contents", "Resources", "app.asar.unpacked", "node_modules", "*", "host-daemon", "dist", "room-cli"),
        os.path.join(APP_CLOUDROOM, "*", "host-daemon", "dist", "room-cli"),
    )
    for patron in patrones:
        for c in sorted(glob.glob(patron)):
            if os.path.isfile(c):
                return c
    return ""


def _esta_app_abierta() -> bool:
    """Comprueba si Cloudroom está abierto (solo macOS)."""
    if sys.platform != "darwin":
        return True

    try:
        p = subprocess.run(
            ["osascript", "-e", 'application "Cloudroom" is running'],
            capture_output=True, text=True, timeout=10
        )
        return (p.stdout or "").strip().lower() != "false"
    except (OSError, subprocess.TimeoutExpired):
        return True


def leer_estado_cupo(ahora: Optional[float] = None) -> Tuple[int, int, int]:
    """Lee el estado actual del cupo de Cloudroom.

    Devuelve (usados, quedan, total) según el registro local.
    Si no hay registro, devuelve (0, 100, 100).
    El parámetro `ahora` permite inyectar el timestamp para testing.
    """
    try:
        with open(REGISTRO, encoding="utf-8") as f:
            datos = json.load(f)
    except (OSError, ValueError):
        return (0, CUPO_GRATIS, CUPO_GRATIS)

    if not isinstance(datos, list):
        return (0, CUPO_GRATIS, CUPO_GRATIS)

    ahora = ahora if ahora is not None else time.time()
    filtro_30d = [
        x for x in datos if isinstance(x, dict)
        and x.get("hilo") and x.get("t")
        and ahora - float(x.get("t", 0)) <= CICLO_DIAS * 86400
    ]

    usados = min(len(filtro_30d), CUPO_GRATIS)
    quedan = max(0, CUPO_GRATIS - usados)
    return (usados, quedan, CUPO_GRATIS)


def obtener_modelos_disponibles(clave_api: Optional[str] = None) -> List[str]:
    """Devuelve la lista de modelos disponibles en Cloudroom.

    Lee de la configuración local de Pi o devuelve modelos estándar.
    """
    ruta_config = _ruta_config_modelos()
    if ruta_config and os.path.isfile(ruta_config):
        try:
            with open(ruta_config, encoding="utf-8") as f:
                config = json.load(f)
            modelos = config.get("modelos", [])
            if isinstance(modelos, list):
                return [str(m).strip() for m in modelos if isinstance(m, str) and m.strip()]
        except (OSError, ValueError):
            pass

    return [
        "opencode/glm-5.3-flash-free",
        "opencode/deepseek-v4-1-flash-free",
        "opencode/minimax-m3-1-flash-free",
        "codex/gpt-6-luna",
    ]


def _ruta_config_modelos() -> str:
    """Devuelve la ruta al archivo de configuración de modelos de Pi."""
    return os.path.join(
        os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))),
        "config", "cloudroom-pi-modelos.json"
    )


def calcular_cupodia(quedan_total: int, dia_local: Optional[float] = None) -> Tuple[int, str]:
    """Calcula cuántos hilos pueden abrirse hoy.

    Basado en el ritmo del cupo: lo que queda del ciclo dividido entre los
    días que quedan, con tope diario.

    Devuelve (hoy_cupo, motivo).
    """
    ahora = dia_local if dia_local else time.time()
    medianoche_hoy = _medianoche(ahora)

    usados, _, total = leer_estado_cupo(ahora=ahora)
    quedan = total - usados

    if quedan <= 0:
        return (0, "sin cupo: el ciclo está completo")

    dias_restantes = max(1, CICLO_DIAS - (ahora - medianoche_hoy) / 86400)
    cupo_dia = quedan / dias_restantes

    hoy = min(MAX_HILOS_SIMULTANEOS, int(cupo_dia), quedan)
    motivo = f"caben {hoy} hilos hoy (quedan {quedan} del ciclo de 30 días, ≈{int(cupo_dia)} al día)"

    return (hoy, motivo)


def _medianoche(ahora: float) -> float:
    """Devuelve el timestamp del medianoche local (inicio del día)."""
    t = time.localtime(ahora)
    return time.mktime((t.tm_year, t.tm_mon, t.tm_mday, 0, 0, 0, 0, 0, -1))


def generar_brief(tarea_id: str, titulo: str, ola: str, prompt: str) -> str:
    """Genera el brief para un hilo de Cloudroom.

    Incluye instrucciones sobre tsc, pruebas y commit.
    """
    from cloudroom_lanzar import PLANTILLA, sin_ola

    brief = PLANTILLA.replace("{OLA}", sin_ola(ola) or ola)
    brief = brief.replace("{ID}", tarea_id)
    brief = brief.replace("{TITULO}", titulo or "")
    brief = brief.replace("{PROMPT}", prompt or "")

    fecha = time.strftime("%Y%m%d", time.localtime())
    brief = brief.replace("{fecha}", fecha)

    return brief


def validar_configuracion() -> Dict[str, Any]:
    """Valida la configuración completa de Cloudroom.

    Devuelve un dict con:
    - instalado: bool
    - conectado: bool (si hay cuenta en la nube)
    - cupo_30d: (usados, quedan, total)
    - modelos_disponibles: List[str]
    - modelo_recomendado: str
    - error: str (si hay algún problema)
    """
    estado = {
        "instalado": False,
        "conectado": False,
        "cupo_30d": (0, CUPO_GRATIS, CUPO_GRATIS),
        "modelos_disponibles": [],
        "modelo_recomendado": "",
        "error": ""
    }

    verificacion = verificar_instalacion()
    estado["instalado"] = verificacion["instalado"]

    if not estado["instalado"]:
        estado["error"] = "Cloudroom no está instalado"
        return estado

    ruta_cli = verificacion.get("ruta_cli") or ""
    if ruta_cli:
        try:
            p = subprocess.run([ruta_cli, "cloud", "status", "--json"], capture_output=True, text=True, timeout=5)
            if p.returncode == 0 and (p.stdout or "").strip():
                datos = json.loads(p.stdout)
                if isinstance(datos, dict) and bool(datos.get("ready") or datos.get("account") or datos.get("logged_in")):
                    estado["conectado"] = True
        except (OSError, subprocess.SubprocessError, ValueError):
            pass
        try:
            pm = subprocess.run([ruta_cli, "machine", "list", "--json"], capture_output=True, text=True, timeout=5)
            if pm.returncode == 0 and (pm.stdout or "").strip():
                maqs = json.loads(pm.stdout)
                if isinstance(maqs, list):
                    estado["maquinas_conectadas"] = [
                        str(m.get("name")) for m in maqs
                        if isinstance(m, dict) and m.get("name") and str(m.get("status") or "").lower() == "connected"
                    ]
                    if estado["maquinas_conectadas"]:
                        estado["conectado"] = True
        except (OSError, subprocess.SubprocessError, ValueError):
            pass

    estado["cupo_30d"] = leer_estado_cupo()
    estado["modelos_disponibles"] = obtener_modelos_disponibles()

    if estado["modelos_disponibles"]:
        estado["modelo_recomendado"] = estado["modelos_disponibles"][0]

    return estado


if __name__ == "__main__":
    import json

    resultado = validar_configuracion()
    print(json.dumps(resultado, ensure_ascii=False, indent=2))