# -*- coding: utf-8 -*-
"""Medidor de almacenamiento: revisión diaria y disparo por hechos.

Genera candidatos, mide crecimiento, anota en historial y actúa según la agenda.

Autor: Maggasukha · regla permanente (DIR1201A)
"""
from __future__ import annotations

import json
import os
import shutil
import subprocess
import sys
import time
from datetime import datetime
from typing import Any, Callable, Dict, List, Optional, Set, Tuple

RUTA_HISTORIAL = os.path.join(
    os.environ.get("STARSEED_ROOT", os.path.expanduser("~/Documents/starseed-os-main")),
    "starseed_memory_root", "almacenamiento", "historial.md"
)
RUTA_AGENDA = os.path.join(
    os.environ.get("SATREE_ROOT", os.path.expanduser("~/Documents/starseed-os-main")),
    "starseed_memory_root", "olas", "control-DIR1201A.json"
)
RUTA_ESTADO = os.path.expanduser("~/.starseed/almacenamiento-estado.json")

UMBRAL_LIBRE_GB = 10.0  # Disparador: menos de 10 GB libres
UMBRAL_CRECIMIENTO_GB = 2.0  # Disparador: crecimiento > 2 GB en un día
DISCO_AVISO_GB = 6.0
DISCO_CRITICO_GB = 3.0

MAC_ROOT = "/Users/alex/Documents/starseed-os-main" if os.name != "posix" else os.path.expanduser("~/Documents/starseed-os-main")
MAGGABOX_DESTINO = "~/StarSeed-almacen"


def _epoch_iso(valor: str) -> Optional[float]:
    """Convierte string ISO a epoch. PURE."""
    if not valor:
        return None
    try:
        return datetime.fromisoformat(valor.replace("Z", "+00:00")).timestamp()
    except ValueError:
        return None


def espacio_libre_gb(ruta: str = "/") -> Optional[float]:
    """PURA: GB libres en el disco. Inyectable para pruebas."""
    try:
        _, _, libre = shutil.disk_usage(ruta)
        return libre / (1024 ** 3)
    except OSError:
        return None


def espacio_total_gb(ruta: str = "/") -> Optional[float]:
    """PURA: GB totales en el disco. Inyectable para pruebas."""
    try:
        total, _, _ = shutil.disk_usage(ruta)
        return total / (1024 ** 3)
    except OSError:
        return None


def medir_crecimiento(ruta_estado: str = RUTA_ESTADO) -> Dict[str, Any]:
    """Mide el crecimiento de directorios clave desde la última medición."""
    estados = {}
    try:
        with open(ruta_estado, encoding="utf-8") as f:
            estados = json.load(f)
    except (OSError, ValueError):
        pass

    ahora = time.time()
    mediciones = estados.get("mediciones") or []

    def _tamano(path: str) -> int:
        try:
            r = subprocess.run(
                ["du", "-sk", path],
                capture_output=True, text=True, timeout=60
            )
            return int(r.stdout.split()[0]) * 1024 if r.stdout else 0
        except Exception:
            return 0

    dirs_clave = {
        "home": os.path.expanduser("~"),
        "library_application_support": os.path.expanduser("~/Library/Application Support"),
        "hermes": os.path.expanduser("~/.hermes"),
        "starseed": os.path.expanduser("~/.starseed"),
        "go": os.path.expanduser("~/go"),
    }

    resultados = {}
    for nombre, ruta in dirs_clave.items():
        tam_kb = _tamano(ruta)
        tam_gb = tam_kb / (1024 ** 2)
        if mediciones:
            anterior = None
            for m in reversed(mediciones[-10:]):
                if m.get("directorio") == nombre and m.get("tam_gb"):
                    anterior = m.get("tam_gb")
                    break
            crecimiento_gb = tam_gb - anterior if anterior else 0
            resultados[nombre] = {
                "tam_gb": round(tam_gb, 2),
                "crecimiento_gb": round(crecimiento_gb, 2),
                "path": ruta,
            }
        else:
            resultados[nombre] = {
                "tam_gb": round(tam_gb, 2),
                "crecimiento_gb": 0.0,
                "path": ruta,
            }

    registrar_medicion(resultados, ruta_estado)
    return resultados


def registrar_medicion(mediciones: Dict[str, Any], ruta_estado: str = RUTA_ESTADO) -> None:
    """Registra una medición en el estado persistente."""
    try:
        estados = {}
        with open(ruta_estado, encoding="utf-8") as f:
            estados = json.load(f)
    except (OSError, ValueError):
        estados = {}

    ahora = time.time()
    nueva = {"timestamp": ahora, "mediciones": mediciones, "dispositivos": []}

    for nombre, m in mediciones.items():
        nueva["mediciones"].append({
            "directorio": nombre,
            "tam_gb": m.get("tam_gb"),
            "timestamp": ahora,
        })

    estados["mediciones"] = nueva["mediciones"][-100:]  # Mantener últimas 100
    estados["ultima_medicion"] = ahora
    estados["libre_gb"] = espacio_libre_gb()

    os.makedirs(os.path.dirname(ruta_estado), exist_ok=True)
    tmp = ruta_estado + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(estados, f, ensure_ascii=False, indent=1)
    os.replace(tmp, ruta_estado)


def anotar_historial(mensaje: str, historial: str = RUTA_HISTORIAL) -> None:
    """Añade una entrada al historial de almacenamiento."""
    ts = datetime.now().isoformat(timespec="seconds")
    try:
        os.makedirs(os.path.dirname(historial), exist_ok=True)
        with open(historial, "a", encoding="utf-8") as f:
            f.write(f"- {ts}: {mensaje}\n")
    except OSError:
        pass


def leer_agenda() -> Optional[Dict[str, Any]]:
    """Lee la agenda de directores para disparadores."""
    try:
        with open(RUTA_AGENDA, encoding="utf-8") as f:
            return json.load(f)
    except (OSError, ValueError):
        return None


def verificar_agenda_dispara(agenda: Dict[str, Any], ahora: float) -> Tuple[bool, str]:
    """Verifica si la agenda dispare por hechos. PURE."""
    if not agenda:
        return False, "sin agenda de directores"

    tareas = agenda.get("tareas") or []
    for tarea in tareas:
        if tarea.get("ola") != "DIR1201A":
            continue

        trigger = tarea.get("trigger") or ""
        titulo = tarea.get("titulo", "sin título")

        libre = espacio_libre_gb()

        if libre is not None:
            if libre < UMBRAL_LIBRE_GB:
                return True, f"{titulo}: disco con {libre:.1f} GB libres (< {UMBRAL_LIBRE_GB} GB)"

            if "crecimiento" in trigger.lower():
                mediciones = medir_crecimiento().get("home", {})
                if mediciones.get("crecimiento_gb", 0) > UMBRAL_CRECIMIENTO_GB:
                    return True, f"{titulo}: crecimiento de {mediciones.get('crecimiento_gb', 0)} GB/día (> {UMBRAL_CRECIMIENTO_GB} GB)"

        if "rust" in trigger.lower() or "cargo" in trigger.lower():
            cargo_target = os.path.expanduser("~/.starseed/cargo-target")
            if os.path.exists(cargo_target):
                return True, f"{titulo}: detectado cargo-target no permitido en la Mac"

    return False, "agenda no dispara"


def detectar_cargo_target(walk_fn=os.walk, existe_fn=os.path.exists) -> List[Dict[str, Any]]:
    """Detector de compilaciones Rust no autorizadas. PURE con funciones inyectables."""
    candidatos = []

    rutas_sospechosas = [
        os.path.expanduser("~/.starseed/cargo-target"),
        os.path.expanduser("~/cargo-target"),
    ]

    for ruta in rutas_sospechosas:
        if existe_fn(ruta):
            tam_gb = espacio_libre_gb(ruta) if ruta != "/" else espacio_libre_gb("/")
            tam_kb = 0
            try:
                r = subprocess.run(
                    ["du", "-sk", ruta],
                    capture_output=True, text=True, timeout=60
                )
                tam_kb = int(r.stdout.split()[0]) if r.stdout else 0
            except Exception:
                pass

            candidatos.append({
                "ruta": ruta,
                "tam_gb": round(tam_kb / (1024 ** 2), 2),
                "tipo": "cargo-target",
                "accion": "avisar_y_detener",
                "porque": "compilaciones de Rust prohibidas en la Mac"
            })

    return candidatos


def revisar(
    ahora: Optional[float] = None,
    espacio_libre_fn: Callable[[], Optional[float]] = espacio_libre_gb,
    medir_crecimiento_fn: Callable[[], Dict[str, Any]] = medir_crecimiento,
    anotar_fn: Callable[[str], None] = anotar_historial,
    leer_agenda_fn: Callable[[], Optional[Dict[str, Any]]] = leer_agenda,
    guardia_rust_fn: Callable[[], List[Dict[str, Any]]] = detectar_cargo_target,
) -> Dict[str, Any]:
    """Revisión completa de almacenamiento. Devuelve estado y acciones."""
    ahora = ahora or time.time()

    libre = espacio_libre_fn() or 0.0
    total = espacio_total_gb() or 0.0
    usado = (total or 0) - libre

    mediciones = medir_crecimiento_fn()

    agenda = leer_agenda_fn()
    dispara, motivo = verificar_agenda_dispara(agenda or {}, ahora)

    cargo_target = guardia_rust_fn()

    candidatos = list(mediciones.values())

    estado = {
        "timestamp": datetime.now().isoformat(timespec="seconds"),
        "disco": {
            "libre_gb": round(libre, 2),
            "total_gb": round(total, 2),
            "usado_gb": round(usado, 2),
            "porcentaje_libre": round(libre / total * 100, 1) if total else 0,
        },
        "crecimiento": mediciones,
        "disparador": {
            "agenda": dispara,
            "motivo": motivo,
            "cargo_target": cargo_target,
        },
        "acciones_sugeridas": [],
    }

    if libre < DISCO_CRITICO_GB:
        estado["acciones_sugeridas"].append(
            "DISCO CRÍTICO: limpiar cachés regenerables inmediatamente"
        )

    if cargo_target:
        for c in cargo_target:
            estado["acciones_sugeridas"].append(
                f"ALERTA RUST: {c['ruta']} ({c['tam_gb']} GB) - {c['porque']}"
            )

    if dispara and not cargo_target:
        estado["acciones_sugeridas"].append(
            f"Ejecutar tarea DIR1201A: {motivo}"
        )

    anotar_fn(f"Revisión: {libre:.1f} GB libres, agenda dispara={dispara}")

    return estado


def main(argv: Optional[List[str]] = None) -> int:
    """CLI: revisar | medir | agenda | cargo-target."""
    args = sys.argv[1:] if argv is None else argv

    if not args:
        args = ["revisar"]

    if args[0] == "revisar":
        resultado = revisar()
        print(json.dumps(resultado, ensure_ascii=False, indent=2))
        return 0

    if args[0] == "medir":
        med = medir_crecimiento()
        print(json.dumps(med, ensure_ascii=False, indent=2))
        return 0

    if args[0] == "agenda":
        agenda = leer_agenda()
        if agenda:
            print(json.dumps(agenda, ensure_ascii=False, indent=2))
        else:
            print("Sin agenda de directores")
        dispara, motivo = verificar_agenda_dispara(agenda or {}, time.time())
        print(f"\nAgenda dispara: {dispara}")
        print(f"Motivo: {motivo}")
        return 0

    if args[0] == "cargo-target":
        resultados = detectar_cargo_target()
        print(json.dumps(resultados, ensure_ascii=False, indent=2))
        return 0

    print("Uso: medir_almacenamiento.py revisar | medir | agenda | cargo-target")
    return 2


if __name__ == "__main__":
    sys.exit(main())