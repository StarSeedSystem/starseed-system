#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Higiene de la lista de tareas: caducidad, topes por generador y porqué de cada pendiente.

Reglas:
- Cierra como `descartada` con motivo si:
  - Es de generador automático (rescate, imaginación, sueños, relleno, vigía, revisor)
    y lleva >14 días sin intentar
  - Prioridad <50 y lleva >21 días
- NUNCA cierra tareas de la dirección (colas `cola-direccion-*`, prioridad ≥90,
  o con `adelantar` de Maggasukha)
- Tope por generador: si un generador tiene >40 pendientes sin intentar,
  las nuevas esperan en `olas/en-espera/`
- Nada se borra: se marca `estado: "descartada"` con `motivo_descarte` y `archivada_1206: true`
- `reabrir_tarea` recupera una tarea descartada
"""

from __future__ import annotations

import json
import os
import re
import shutil
from datetime import datetime, timedelta
from pathlib import Path
from typing import Any

# Generadores automáticos conocidos (por palabras clave en ola/id)
GENERADORES_AUTO_PATRONES = {
    "rescate": ["rescate", "rama", "nube", "octubre"],
    "imaginacion": ["imaginación", "imaginacion", "entregable", "entregables"],
    "suenos": ["sueño", "sueno", "sueños", "suenos"],
    "relleno": ["capacidad-1002", "relleno", "capacidad 1002"],
    "vigia": ["vigía", "vigia", "resultados"],
    "revisor": ["revisor", "divide", "-d1", "-d2"],
}

# Colas de dirección conocidas
COLAS_DIRECCION_PATRONES = [r"^cola-direccion-"]

# Umbrales
DIAS_GENERADOR_AUTO = 14
DIAS_PRIORIDAD_BAJA = 21
PRIORIDAD_DIRECCION = 90
PRIORIDAD_BAJA = 50
MAX_PENDIENTES_GENERADOR = 40


def calcular_edad_tarea(tarea: dict[str, Any], ahora: datetime | None = None) -> int:
    """Calcula la edad en días de una tarea nunca intentada.

    Fuentes de fecha (en orden de preferencia):
    1. Campo 't' con timestamp ISO
    2. Campo 'ola' con fecha implícita (YYYY-MM-DD o similar)
    3. Campo 'id' con prefijo de fecha (ej: CAN1130A = 30 nov)
    4. 0 si no hay fecha conocida
    """
    ahora = ahora or datetime.now()

    # 1. Campo 't'
    t = tarea.get("t")
    if t:
        try:
            if isinstance(t, str):
                fecha = datetime.strptime(t, "%Y-%m-%d %H:%M:%S")
            else:
                fecha = datetime.fromtimestamp(float(t))
            return (ahora - fecha).days
        except (ValueError, TypeError):
            pass

    # 2. Campo 'ola' con fecha
    ola = tarea.get("ola", "")
    if isinstance(ola, str):
        # Buscar YYYY-MM-DD en la ola
        match = re.search(r"(\d{4}-\d{2}-\d{2})", ola)
        if match:
            try:
                fecha = datetime.strptime(match.group(1), "%Y-%m-%d")
                return (ahora - fecha).days
            except ValueError:
                pass

    # 3. Campo 'id' con prefijo tipo CAN1130, VID1130, etc. (MMDD)
    tid = str(tarea.get("id", ""))
    match = re.match(r"^[A-Z]{2,4}(\d{4})", tid)
    if match:
        mmdd = match.group(1)
        try:
            # Asumir año actual o anterior según mes
            mes = int(mmdd[:2])
            dia = int(mmdd[2:])
            año = ahora.year
            if mes > ahora.month or (mes == ahora.month and dia > ahora.day):
                año -= 1
            fecha = datetime(año, mes, dia)
            return (ahora - fecha).days
        except ValueError:
            pass

    return 0


def _prioridad(tarea: dict[str, Any], defecto: float | None = 100) -> float | None:
    """La prioridad como número. (2026-12-12, SUP1212B) Hay colas que la escriben como texto («80»,
    EJM1207G en cola-direccion-audiovisual.json y su copia del revisor): compararla con un número tiraba
    la higiene entera en cada pasada de la agenda («'<' not supported between instances of 'str' and 'int'»).
    Un texto con número cuenta como ese número; lo que no se entiende, como `defecto`."""
    p = tarea.get("prioridad", defecto)
    if isinstance(p, bool):
        return defecto
    if isinstance(p, (int, float)):
        return p
    try:
        return float(str(p).strip())
    except ValueError:
        return defecto


def es_generador_automatico(tarea: dict[str, Any]) -> bool:
    """Detecta si una tarea viene de un generador automático."""
    ola = str(tarea.get("ola", "")).lower()
    tid = str(tarea.get("id", "")).lower()

    # Revisor: tiene campo revisor con acción dividir
    revisor = tarea.get("revisor")
    if isinstance(revisor, dict) and revisor.get("accion") == "dividir":
        return True

    # Patrones en ola o id
    for generador, patrones in GENERADORES_AUTO_PATRONES.items():
        for patron in patrones:
            if patron in ola or patron in tid:
                return True

    return False


def es_tarea_direccion(
    tarea: dict[str, Any], colas_direccion_conocidas: set[str] | None = None
) -> bool:
    """Detecta si una tarea es de la dirección (no se cierra nunca)."""
    # 1. Prioridad >= 90
    prioridad = _prioridad(tarea, None)
    if prioridad is not None and prioridad >= PRIORIDAD_DIRECCION:
        return True

    # 2. Cola de dirección conocida. (2026-12-12, SUP1212E) También por el ARCHIVO en que está (`_cola_origen`, que
    #    pone la lectura): las tareas de cola-direccion-*.json no llevan «cola» y la primera pasada que no se cayó
    #    (12-12, 14:16) descartó tres de la dirección (ALC1125B-d2s-d2 y dos de cola-direccion-prioridad-1201).
    cola = str(tarea.get("cola") or tarea.get("_cola_origen") or "")
    if colas_direccion_conocidas and cola in colas_direccion_conocidas:
        return True
    for patron in COLAS_DIRECCION_PATRONES:
        if re.match(patron, cola):
            return True

    # 3. Campo adelantar con mención a Maggasukha
    adelantar = str(tarea.get("adelantar", ""))
    if "maggasukha" in adelantar.lower():
        return True

    return False


def TAREA_NUNCA_INTENTADA(tarea: dict[str, Any]) -> bool:
    """True si la tarea nunca se ha intentado (sin intentos_auto, modelos_fallidos, t_reasignada)."""
    if tarea.get("intentos_auto", 0) > 0:
        return False
    if tarea.get("modelos_fallidos"):
        return False
    if tarea.get("t_reasignada"):
        return False
    return True


def cerrar_tarea(tarea: dict[str, Any], motivo: str) -> dict[str, Any]:
    """Marca una tarea como descartada con motivo. No modifica el original."""
    cerrada = dict(tarea)
    cerrada["estado"] = "descartada"
    cerrada["motivo_descarte"] = motivo
    cerrada["archivada_1206"] = True
    return cerrada


def reabrir_tarea(tarea: dict[str, Any]) -> dict[str, Any]:
    """Recupera una tarea descartada quitando estado y motivo."""
    if tarea.get("estado") != "descartada":
        return dict(tarea)
    reabierta = dict(tarea)
    reabierta.pop("estado", None)
    reabierta.pop("motivo_descarte", None)
    reabierta.pop("archivada_1206", None)
    return reabierta


def filtrar_tareas_por_generador(
    tareas: list[dict[str, Any]],
    max_por_generador: int = MAX_PENDIENTES_GENERADOR,
    colas_direccion: set[str] | None = None,
) -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
    """Separa tareas en las que van a la lista y las que van a en-espera.

    Reglas:
    - Cuenta solo tareas nunca intentadas de generadores automáticos
    - Tareas de dirección no cuentan para el tope
    - Tareas ya intentadas no cuentan para el tope
    - Por generador (detectado por ola), máx max_por_generador en lista
    """
    # Contar pendientes nunca intentadas por generador (solo generadores auto)
    conteo_por_generador: dict[str, int] = {}

    for tarea in tareas:
        if not TAREA_NUNCA_INTENTADA(tarea):
            continue
        if es_tarea_direccion(tarea, colas_direccion):
            continue
        if not es_generador_automatico(tarea):
            continue

        generador = _detectar_generador(tarea)
        conteo_por_generador[generador] = conteo_por_generador.get(generador, 0) + 1

    # Segunda pasada: asignar a lista o en-espera
    en_lista = []
    en_espera = []
    usados_por_generador: dict[str, int] = {}

    for tarea in tareas:
        if not TAREA_NUNCA_INTENTADA(tarea):
            en_lista.append(tarea)
            continue
        if es_tarea_direccion(tarea, colas_direccion):
            en_lista.append(tarea)
            continue
        if not es_generador_automatico(tarea):
            en_lista.append(tarea)
            continue

        generador = _detectar_generador(tarea)
        usados = usados_por_generador.get(generador, 0)
        if usados < max_por_generador:
            en_lista.append(tarea)
            usados_por_generador[generador] = usados + 1
        else:
            en_espera.append(tarea)

    return en_lista, en_espera


def _detectar_generador(tarea: dict[str, Any]) -> str:
    """Devuelve el nombre corto del generador para una tarea."""
    ola = str(tarea.get("ola", "")).lower()
    tid = str(tarea.get("id", "")).lower()

    for generador, patrones in GENERADORES_AUTO_PATRONES.items():
        for patron in patrones:
            if patron in ola or patron in tid:
                return generador

    # Revisor
    revisor = tarea.get("revisor")
    if isinstance(revisor, dict) and revisor.get("accion") == "dividir":
        return "revisor"

    return "otro"


def generar_resumen(estadisticas: dict[str, Any]) -> str:
    """Genera un resumen legible para Genesis y el canal principal."""
    lineas = []

    total = estadisticas.get("total_pendientes", 0)
    nunca = estadisticas.get("nunca_intentadas", 0)
    cerradas = estadisticas.get("cerradas_hoy", 0)
    direccion = estadisticas.get("tareas_direccion", 0)
    en_espera = estadisticas.get("en_espera", 0)

    lineas.append(f"📋 Higiene de lista: {total} pendientes ({nunca} nunca intentadas)")
    if cerradas > 0:
        lineas.append(f"✅ {cerradas} cerradas hoy")
    if direccion > 0:
        lineas.append(f"🛡️ {direccion} de la dirección (intocables)")
    if en_espera > 0:
        lineas.append(f"⏳ {en_espera} en espera (tope generador)")

    por_generador = estadisticas.get("por_generador", {})
    if por_generador:
        partes = [f"{g}: {n}" for g, n in sorted(por_generador.items())]
        lineas.append("📊 Por generador: " + ", ".join(partes))

    motivos = estadisticas.get("motivos_cierre", {})
    if motivos:
        partes = []
        for motivo, n in sorted(motivos.items()):
            if "generador" in motivo:
                partes.append(f"generador automático >14d: {n}")
            elif "prioridad" in motivo:
                partes.append(f"prioridad <50 >21d: {n}")
            else:
                partes.append(f"{motivo}: {n}")
        lineas.append("🔍 Motivos: " + ", ".join(partes))

    return "\n".join(lineas)


def higiene_lista(
    raiz: str | None = None,
    simular: bool = False,
    max_por_generador: int = MAX_PENDIENTES_GENERADOR,
    ahora: datetime | None = None,
) -> tuple[list[dict[str, Any]], dict[str, Any]]:
    """Ejecuta la higiene de la lista de tareas.

    Args:
        raiz: Raíz del repo (por defecto STARSEED_ROOT o cwd)
        simular: Si True, no escribe cambios, solo devuelve qué se cerraría
        max_por_generador: Tope de pendientes nunca intentadas por generador
        ahora: Fecha/hora de referencia (para tests)

    Returns:
        (lista_cerradas, resumen_estadisticas)
    """
    raiz = raiz or os.environ.get("STARSEED_ROOT", os.getcwd())
    olas_dir = Path(raiz) / "starseed_memory_root" / "olas"
    en_espera_dir = olas_dir / "en-espera"

    if not olas_dir.exists():
        return [], {"total_pendientes": 0, "nunca_intentadas": 0, "cerradas_hoy": 0}

    ahora = ahora or datetime.now()
    colas_direccion = _obtener_colas_direccion(olas_dir)

    # Leer todas las colas
    todas_tareas: list[dict[str, Any]] = []
    colas_por_archivo: dict[str, list[dict[str, Any]]] = {}
    originales: dict[str, Any] = {}  # (SUP1212E) para escribir cada cola con la forma que tenía

    for archivo in sorted(olas_dir.glob("cola-*.json")):
        if archivo.name.startswith("cola-auto-") or archivo.name == "progreso.json":
            continue
        try:
            with open(archivo, encoding="utf-8") as f:
                data = json.load(f)
            tareas = data.get("tareas", data) if isinstance(data, dict) else data
            if isinstance(tareas, list):
                for t in tareas:
                    if isinstance(t, dict):
                        t["_cola_origen"] = archivo.name
                colas_por_archivo[archivo.name] = tareas
                originales[archivo.name] = data
                todas_tareas.extend(tareas)
        except Exception:
            continue

    # Estadísticas iniciales
    total_pendientes = len(todas_tareas)
    nunca_intentadas = sum(1 for t in todas_tareas if TAREA_NUNCA_INTENTADA(t))
    tareas_direccion = sum(1 for t in todas_tareas if es_tarea_direccion(t, colas_direccion))

    por_generador: dict[str, int] = {}
    for t in todas_tareas:
        if TAREA_NUNCA_INTENTADA(t) and not es_tarea_direccion(t, colas_direccion):
            gen = _detectar_generador(t)
            por_generador[gen] = por_generador.get(gen, 0) + 1

    # Aplicar tope por generador (mover a en-espera)
    en_espera_count = 0
    if not simular:
        en_espera_dir.mkdir(parents=True, exist_ok=True)

    for archivo_nombre, tareas in colas_por_archivo.items():
        en_lista, en_espera = filtrar_tareas_por_generador(
            tareas, max_por_generador, colas_direccion
        )
        en_espera_count += len(en_espera)

        if en_espera and not simular:
            # Escribir cola principal actualizada
            _escribir_cola_atomica(olas_dir / archivo_nombre, en_lista, originales.get(archivo_nombre))
            # Escribir/en-espera cola adicional
            en_espera_nombre = archivo_nombre.replace(".json", "-en-espera.json")
            _escribir_cola_atomica(en_espera_dir / en_espera_nombre, en_espera)

    # Cerrar tareas viejas
    cerradas = []
    motivos_cierre: dict[str, int] = {}

    for archivo_nombre, tareas in colas_por_archivo.items():
        tareas_actualizadas = []
        for tarea in tareas:
            if not TAREA_NUNCA_INTENTADA(tarea):
                tareas_actualizadas.append(tarea)
                continue

            if es_tarea_direccion(tarea, colas_direccion):
                tareas_actualizadas.append(tarea)
                continue

            edad = calcular_edad_tarea(tarea, ahora)
            generador_auto = es_generador_automatico(tarea)
            prioridad = _prioridad(tarea)

            debe_cerrar = False
            motivo = ""

            if generador_auto and edad > DIAS_GENERADOR_AUTO:
                debe_cerrar = True
                motivo = f"generador automático ({_detectar_generador(tarea)}) >{DIAS_GENERADOR_AUTO} días sin intentar"
                motivos_cierre["generador_auto_14d"] = motivos_cierre.get("generador_auto_14d", 0) + 1
            elif prioridad < PRIORIDAD_BAJA and edad > DIAS_PRIORIDAD_BAJA:
                debe_cerrar = True
                motivo = f"prioridad {prioridad} <{PRIORIDAD_BAJA} y >{DIAS_PRIORIDAD_BAJA} días sin intentar"
                motivos_cierre["prioridad_baja_21d"] = motivos_cierre.get("prioridad_baja_21d", 0) + 1

            if debe_cerrar:
                cerrada = cerrar_tarea(tarea, motivo)
                cerradas.append(cerrada)
                if not simular:
                    tareas_actualizadas.append(cerrada)
                else:
                    tareas_actualizadas.append(tarea)  # en simular no modificamos
            else:
                tareas_actualizadas.append(tarea)

        if not simular and tareas_actualizadas != tareas:
            _escribir_cola_atomica(olas_dir / archivo_nombre, tareas_actualizadas, originales.get(archivo_nombre))

    resumen = {
        "total_pendientes": total_pendientes,
        "nunca_intentadas": nunca_intentadas,
        "cerradas_hoy": len(cerradas),
        "tareas_direccion": tareas_direccion,
        "por_generador": por_generador,
        "motivos_cierre": motivos_cierre,
        "en_espera": en_espera_count,
    }

    return cerradas, resumen


def _obtener_colas_direccion(olas_dir: Path) -> set[str]:
    """Obtiene el conjunto de nombres de colas de dirección conocidas."""
    colas = set()
    for archivo in olas_dir.glob("cola-direccion-*.json"):
        colas.add(archivo.name)
    return colas


def _escribir_cola_atomica(ruta: Path, tareas: list[dict[str, Any]], original: Any = None) -> None:
    """Escribe una cola JSON de forma atómica. (SUP1212E) Si la cola era `{"ola": …, "tareas": […]}`, lo sigue
    siendo: antes se escribía la lista sola y se perdía el resto (`ola`, …)."""
    if isinstance(original, dict):
        tareas = {**original, "tareas": tareas}
    ruta.parent.mkdir(parents=True, exist_ok=True)
    tmp = ruta.with_suffix(".tmp")
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(tareas, f, ensure_ascii=False, indent=1)
    tmp.replace(ruta)


def main(argv: list[str] | None = None) -> int:
    import argparse
    ap = argparse.ArgumentParser(description="Higiene de lista de tareas (DIR1206E)")
    ap.add_argument("--raiz", help="Raíz del repo")
    ap.add_argument("--simular", action="store_true", help="Solo simula, no escribe")
    ap.add_argument("--max-generador", type=int, default=MAX_PENDIENTES_GENERADOR, help="Tope por generador")
    args = ap.parse_args(argv)

    cerradas, resumen = higiene_lista(args.raiz, args.simular, args.max_generador)
    print(generar_resumen(resumen))
    if cerradas:
        print(f"\nCerradas ({len(cerradas)}):")
        for t in cerradas:
            print(f"  - {t['id']}: {t['motivo_descarte']}")
    return 0


if __name__ == "__main__":
    import sys
    sys.exit(main())
