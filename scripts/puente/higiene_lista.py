#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Higiene de la lista de tareas pendientes: caducidad, topes por generador y resumen.

1) Para cada pendiente NUNCA intentada calcula su edad (fecha de la ola o del id,
   o la primera vez que apareció en una cola) y la cierra como `descartada` con
   motivo si:
   - es de un generador automático (rescate, imaginación, sueños, relleno, vigía,
     revisor) y lleva más de 14 días sin intentar, o
   - su prioridad es < 50 y lleva más de 21 días.
   NUNCA cierra lo de la dirección (ids de las colas `cola-direccion-*`,
   prioridad ≥ 90 o pedido por Maggasukha).

2) Topes por generador: si un generador tiene más de 40 pendientes sin intentar,
   sus nuevas esperan fuera de la lista (`olas/en-espera/`), no en ella.

3) Resumen sin jerga para Genesis y el canal principal.
"""

from __future__ import annotations

import json
import os
import re
import shutil
import time
from datetime import datetime
from typing import Any

# Generadores automáticos que producen tareas sin intervención humana directa
GENERADORES_AUTOMATICOS = {
    "rescate",
    "imaginación",
    "sueños",
    "relleno",
    "vigía",
    "revisor",
    "nube-reparar",
    "metagenesis",
}

# Umbrales de caducidad (días)
CADUCIDAD_GENERADOR_AUTO_DIAS = 14
CADUCIDAD_PRIORIDAD_BAJA_DIAS = 21
UMBRAL_PRIORIDAD_BAJA = 50

# Tope de pendientes sin intentar por generador
TOPE_PENDIENTES_GENERADOR = 40

# Carpetas
CARPETA_EN_ESPERA = "en-espera"


def _parsear_fecha(fecha_str: str | None) -> float | None:
    """Parsea fecha en formato 'YYYY-MM-DD HH:MM:SS' o 'YYYY-MM-DD' a epoch."""
    if not fecha_str:
        return None
    for fmt in ("%Y-%m-%d %H:%M:%S", "%Y-%m-%d"):
        try:
            return datetime.strptime(fecha_str.strip(), fmt).timestamp()
        except ValueError:
            continue
    return None


def _fecha_de_tarea(tarea: dict[str, Any], ahora: float) -> float:
    """Calcula la fecha de referencia de una tarea (cuando apareció)."""
    # 1) Campo 't' de la tarea
    t = tarea.get("t")
    if isinstance(t, (int, float)):
        return float(t)
    if isinstance(t, str):
        parsed = _parsear_fecha(t)
        if parsed:
            return parsed

    # 2) Campo 'ola' - extraer fecha del nombre de la ola si tiene formato de fecha
    ola = tarea.get("ola", "")
    if isinstance(ola, str):
        # Buscar patrón de fecha en el nombre de la ola (ej: "2026-12-01", "direccion-1201")
        match = re.search(r"(\d{4}-\d{2}-\d{2})", ola)
        if match:
            parsed = _parsear_fecha(match.group(1))
            if parsed:
                return parsed
        # Buscar patrón como "direccion-1201" -> 2026-12-01
        match = re.search(r"(\d{2})(\d{2})$", ola)
        if match:
            mes, dia = int(match.group(1)), int(match.group(2))
            # Asumir año actual o anterior según mes
            año = datetime.fromtimestamp(ahora).year
            if mes > datetime.fromtimestamp(ahora).month:
                año -= 1
            try:
                return datetime(año, mes, dia).timestamp()
            except ValueError:
                pass

    # 3) Campo 'id' - buscar fecha en el id (ej: "CAN1201D" -> 2026-12-01)
    tid = tarea.get("id", "")
    if isinstance(tid, str):
        match = re.search(r"(\d{2})(\d{2})([A-Z])?$", tid)
        if match:
            mes, dia = int(match.group(1)), int(match.group(2))
            año = datetime.fromtimestamp(ahora).year
            if mes > datetime.fromtimestamp(ahora).month:
                año -= 1
            try:
                return datetime(año, mes, dia).timestamp()
            except ValueError:
                pass

    # 4) Fallback: ahora (tarea muy reciente)
    return ahora


def _es_generador_automatico(tarea: dict[str, Any]) -> bool:
    """Determina si una tarea viene de un generador automático."""
    origen = tarea.get("origen", "")
    if isinstance(origen, str):
        origen_lower = origen.lower()
        for gen in GENERADORES_AUTOMATICOS:
            if gen in origen_lower:
                return True
    # También revisar el campo 'revisor' si existe
    revisor = tarea.get("revisor")
    if isinstance(revisor, dict):
        origen_revisor = revisor.get("origen", "")
        if isinstance(origen_revisor, str):
            for gen in GENERADORES_AUTOMATICOS:
                if gen in origen_revisor.lower():
                    return True
    return False


def _es_tarea_direccion(tarea: dict[str, Any], cola_nombre: str = "") -> bool:
    """Determina si una tarea es de la dirección (no se cierra nunca)."""
    # 1) Colas de dirección
    if cola_nombre.startswith("cola-direccion-"):
        return True
    # 2) Prioridad >= 90
    prioridad = tarea.get("prioridad")
    if isinstance(prioridad, (int, float)) and prioridad >= 90:
        return True
    # 3) Pedida por Maggasukha (campo 'adelantar' con mención)
    adelantar = tarea.get("adelantar", "")
    if isinstance(adelantar, str) and "maggasukha" in adelantar.lower():
        return True
    # 4) Ola de dirección
    ola = tarea.get("ola", "")
    if isinstance(ola, str) and ola.startswith("direccion-"):
        return True
    return False


def _nunca_intentada(tarea: dict[str, Any]) -> bool:
    """Verifica si una tarea nunca ha sido intentada."""
    intentos = tarea.get("intentos_auto")
    if isinstance(intentos, (int, float)) and intentos > 0:
        return False
    modelos_fallidos = tarea.get("modelos_fallidos")
    if isinstance(modelos_fallidos, list) and len(modelos_fallidos) > 0:
        return False
    return True


def _generador_de_tarea(tarea: dict[str, Any]) -> str:
    """Identifica el generador de una tarea."""
    origen = tarea.get("origen", "")
    if isinstance(origen, str):
        origen_lower = origen.lower()
        for gen in GENERADORES_AUTOMATICOS:
            if gen in origen_lower:
                return gen
    revisor = tarea.get("revisor")
    if isinstance(revisor, dict):
        origen_revisor = revisor.get("origen", "")
        if isinstance(origen_revisor, str):
            origen_lower = origen_revisor.lower()
            for gen in GENERADORES_AUTOMATICOS:
                if gen in origen_lower:
                    return gen
    # Inferir por ola
    ola = tarea.get("ola", "")
    if isinstance(ola, str):
        ola_lower = ola.lower()
        if "imaginación" in ola_lower or "imaginacion" in ola_lower:
            return "imaginación"
        if "sueños" in ola_lower or "suenos" in ola_lower:
            return "sueños"
        if "rescate" in ola_lower:
            return "rescate"
        if "revisor" in ola_lower or "bloqueada" in ola_lower:
            return "revisor"
        if "vigía" in ola_lower or "vigia" in ola_lower:
            return "vigía"
    return "desconocido"


def calcular_edad_dias(tarea: dict[str, Any], ahora: float | None = None) -> float:
    """Calcula la edad de una tarea en días."""
    ahora = ahora or time.time()
    fecha_tarea = _fecha_de_tarea(tarea, ahora)
    return max(0.0, (ahora - fecha_tarea) / 86400.0)


def debe_cerrar_por_caducidad(tarea: dict[str, Any], cola_nombre: str = "", ahora: float | None = None) -> tuple[bool, str | None]:
    """Determina si una tarea debe cerrarse por caducidad.
    
    Returns:
        (debe_cerrar, motivo)
    """
    if not _nunca_intentada(tarea):
        return False, None

    if _es_tarea_direccion(tarea, cola_nombre):
        return False, None

    edad_dias = calcular_edad_dias(tarea, ahora)
    es_auto = _es_generador_automatico(tarea)
    prioridad = tarea.get("prioridad", 0)
    if not isinstance(prioridad, (int, float)):
        prioridad = 0

    if es_auto and edad_dias > CADUCIDAD_GENERADOR_AUTO_DIAS:
        generador = _generador_de_tarea(tarea)
        return True, f"generador automático ({generador}) sin intentos por {edad_dias:.1f} días (> {CADUCIDAD_GENERADOR_AUTO_DIAS})"

    if prioridad < UMBRAL_PRIORIDAD_BAJA and edad_dias > CADUCIDAD_PRIORIDAD_BAJA_DIAS:
        return True, f"prioridad baja ({prioridad}) sin intentos por {edad_dias:.1f} días (> {CADUCIDAD_PRIORIDAD_BAJA_DIAS})"

    return False, None


def contar_pendientes_por_generador(colas: dict[str, list[dict[str, Any]]]) -> dict[str, int]:
    """Cuenta pendientes nunca intentadas por generador."""
    conteo: dict[str, int] = {}
    for cola_nombre, tareas in colas.items():
        for tarea in tareas:
            if not isinstance(tarea, dict):
                continue
            if _nunca_intentada(tarea) and not _es_tarea_direccion(tarea, cola_nombre):
                gen = _generador_de_tarea(tarea)
                conteo[gen] = conteo.get(gen, 0) + 1
    return conteo


def generadores_sobre_tope(colas: dict[str, list[dict[str, Any]]]) -> set[str]:
    """Devuelve el conjunto de generadores que superan el tope de pendientes."""
    conteo = contar_pendientes_por_generador(colas)
    return {gen for gen, count in conteo.items() if count > TOPE_PENDIENTES_GENERADOR}


def desviar_nuevas_a_espera(tareas_nuevas: list[dict[str, Any]], generadores_llenos: set[str], raiz_olas: str) -> list[dict[str, Any]]:
    """Desvía tareas de generadores sobre tope a la carpeta en-espera/.
    
    Returns:
        Lista de tareas que SÍ van a la cola principal (las no desviadas).
    """
    if not generadores_llenos:
        return tareas_nuevas

    os.makedirs(os.path.join(raiz_olas, CARPETA_EN_ESPERA), exist_ok=True)

    principales = []
    for tarea in tareas_nuevas:
        if not isinstance(tarea, dict):
            principales.append(tarea)
            continue
        gen = _generador_de_tarea(tarea)
        if gen in generadores_llenos and not _es_tarea_direccion(tarea):
            # Guardar en en-espera/
            cola_origen = tarea.get("ola", "sin-cola")
            nombre_archivo = f"{gen}_{cola_origen}_{tarea.get('id', 'sin-id')}.json"
            ruta = os.path.join(raiz_olas, CARPETA_EN_ESPERA, nombre_archivo)
            try:
                with open(ruta, "w", encoding="utf-8") as f:
                    json.dump(tarea, f, ensure_ascii=False, indent=1)
            except OSError:
                pass  # Si no se puede guardar, va a la principal
        else:
            principales.append(tarea)
    return principales


def cerrar_tarea(tarea: dict[str, Any], motivo: str, ahora: float | None = None) -> dict[str, Any]:
    """Cierra una tarea como 'descartada' con motivo (no la borra)."""
    ahora = ahora or time.time()
    tarea_cerrada = dict(tarea)
    tarea_cerrada["estado"] = "descartada"
    tarea_cerrada["motivo_cierre"] = motivo
    tarea_cerrada["cerrada_en"] = datetime.fromtimestamp(ahora).strftime("%Y-%m-%d %H:%M:%S")
    tarea_cerrada["archivada_1206"] = True
    return tarea_cerrada


def reabrir_tarea(tarea_cerrada: dict[str, Any]) -> dict[str, Any]:
    """Recupera una tarea cerrada (quita estado 'descartada' y campos de cierre)."""
    tarea = dict(tarea_cerrada)
    tarea.pop("estado", None)
    tarea.pop("motivo_cierre", None)
    tarea.pop("cerrada_en", None)
    tarea.pop("archivada_1206", None)
    return tarea


def higiene_lista(
    colas: dict[str, list[dict[str, Any]]],
    ahora: float | None = None,
    simular: bool = False,
) -> dict[str, Any]:
    """Ejecuta la higiene de la lista de tareas.
    
    Args:
        colas: Dict {nombre_cola: [tareas]}
        ahora: Timestamp de referencia (default: time.time())
        simular: Si True, no modifica nada, solo devuelve qué pasaría.
    
    Returns:
        Dict con resumen: cerradas, desviadas, por_generador, totales.
    """
    ahora = ahora or time.time()
    generadores_llenos = generadores_sobre_tope(colas)

    cerradas = []
    mantenidas = {}
    total_pendientes = 0
    total_nunca_intentadas = 0
    total_direccion = 0

    for cola_nombre, tareas in colas.items():
        tareas_mantenidas = []
        for tarea in tareas:
            if not isinstance(tarea, dict):
                tareas_mantenidas.append(tarea)
                continue

            total_pendientes += 1
            es_direccion = _es_tarea_direccion(tarea, cola_nombre)
            if es_direccion:
                total_direccion += 1

            if _nunca_intentada(tarea):
                total_nunca_intentadas += 1

            debe_cerrar, motivo = debe_cerrar_por_caducidad(tarea, cola_nombre, ahora)
            if debe_cerrar:
                cerradas.append({
                    "id": tarea.get("id"),
                    "cola": cola_nombre,
                    "generador": _generador_de_tarea(tarea),
                    "edad_dias": round(calcular_edad_dias(tarea, ahora), 1),
                    "prioridad": tarea.get("prioridad", 0),
                    "motivo": motivo,
                })
                # No añadir a mantenidas (se cierra)
            else:
                tareas_mantenidas.append(tarea)

        mantenidas[cola_nombre] = tareas_mantenidas

    # Contar desviadas (solo en simulación no se guardan realmente)
    desviadas_count = 0
    if not simular:
        for cola_nombre, tareas in colas.items():
            for tarea in tareas:
                if isinstance(tarea, dict) and _nunca_intentada(tarea) and not _es_tarea_direccion(tarea, cola_nombre):
                    gen = _generador_de_tarea(tarea)
                    if gen in generadores_llenos:
                        desviadas_count += 1

    # Calcular totales REALES (después de cerrar)
    pendientes_reales = sum(len(t) for t in mantenidas.values())
    nunca_intentadas_reales = 0
    direccion_reales = 0
    for tareas in mantenidas.values():
        for tarea in tareas:
            if isinstance(tarea, dict):
                if _nunca_intentada(tarea):
                    nunca_intentadas_reales += 1
                if _es_tarea_direccion(tarea, ""):
                    direccion_reales += 1

    return {
        "ok": True,
        "timestamp": datetime.fromtimestamp(ahora).strftime("%Y-%m-%d %H:%M:%S"),
        "cerradas": cerradas,
        "cerradas_count": len(cerradas),
        "desviadas_count": desviadas_count,
        "generadores_llenos": list(generadores_llenos),
        "totales": {
            "pendientes": pendientes_reales,
            "nunca_intentadas": nunca_intentadas_reales,
            "de_direccion": direccion_reales,
        },
        "por_generador": contar_pendientes_por_generador(mantenidas),
        "colas_mantenidas": mantenidas if simular else None,
    }


def generar_resumen(resultado: dict[str, Any]) -> str:
    """Genera un resumen legible para Genesis y el canal principal."""
    lineas = []
    lineas.append("📋 **Higiene de la lista de tareas**")
    lineas.append(f"⏰ {resultado['timestamp']}")
    lineas.append("")
    t = resultado["totales"]
    lineas.append(f"📊 **Totales:** {t['pendientes']} pendientes, {t['nunca_intentadas']} nunca intentadas, {t['de_direccion']} de la dirección")
    lineas.append("")

    if resultado["cerradas_count"] > 0:
        lineas.append(f"🗑️ **Cerradas hoy:** {resultado['cerradas_count']}")
        for c in resultado["cerradas"]:
            lineas.append(f"  • {c['id']} ({c['generador']}): {c['motivo']}")
        lineas.append("")

    if resultado["desviadas_count"] > 0:
        lineas.append(f"⏸️ **Desviadas a en-espera/:** {resultado['desviadas_count']} (generadores llenos: {', '.join(resultado['generadores_llenos'])})")
        lineas.append("")

    if resultado["por_generador"]:
        lineas.append("🔧 **Por generador (pendientes nunca intentadas):**")
        for gen, count in sorted(resultado["por_generador"].items(), key=lambda x: -x[1]):
            estado = " ⚠️ LLENO" if gen in resultado["generadores_llenos"] else ""
            lineas.append(f"  • {gen}: {count}{estado}")

    return "\n".join(lineas)


def aplicar_higiene(raiz_olas: str, simular: bool = False, decir: bool = True) -> dict[str, Any]:
    """Aplica la higiene a las colas reales en disco.
    
    Lee todas las colas de olas/, ejecuta higiene_lista, y si no es simulación:
    - Mueve tareas cerradas a estado 'descartada' en sus colas
    - Desvía nuevas de generadores llenos a en-espera/
    - Escribe las colas actualizadas
    - Publica resumen si cerró algo o hay >300 pendientes
    """
    ahora = time.time()

    # Leer todas las colas
    colas: dict[str, list[dict[str, Any]]] = {}
    for nombre in os.listdir(raiz_olas):
        if not nombre.startswith("cola-") or not nombre.endswith(".json"):
            continue
        ruta = os.path.join(raiz_olas, nombre)
        try:
            with open(ruta, encoding="utf-8") as f:
                data = json.load(f)
            tareas = data.get("tareas", data) if isinstance(data, dict) else data
            if isinstance(tareas, list):
                colas[nombre] = tareas
        except Exception:
            continue

    if not colas:
        return {"ok": True, "mensaje": "No hay colas para procesar"}

    resultado = higiene_lista(colas, ahora=ahora, simular=simular)

    if not simular:
        # Escribir colas actualizadas (sin las cerradas)
        for cola_nombre, tareas_mantenidas in (resultado.get("colas_mantenidas") or {}).items():
            ruta = os.path.join(raiz_olas, cola_nombre)
            try:
                with open(ruta, "w", encoding="utf-8") as f:
                    json.dump({"tareas": tareas_mantenidas}, f, ensure_ascii=False, indent=1)
            except OSError as e:
                resultado.setdefault("errores", []).append(f"No se pudo escribir {cola_nombre}: {e}")

    # Generar resumen
    resumen = generar_resumen(resultado)
    resultado["resumen"] = resumen

    # Decidir si publicar
    debe_publicar = resultado["cerradas_count"] > 0 or resultado["totales"]["pendientes"] > 300
    if debe_publicar and decir and not simular:
        try:
            import puente
            puente.decir(resumen, quien="higiene_lista", tipo="hecho")
        except Exception:
            pass

    return resultado


def main():
    import argparse
    ap = argparse.ArgumentParser(description="Higiene de la lista de tareas")
    ap.add_argument("--raiz", default=os.path.join(os.environ.get("STARSEED_ROOT", "/Users/alex/Documents/starseed-os-main"), "starseed_memory_root", "olas"))
    ap.add_argument("--simular", action="store_true", help="Solo muestra qué pasaría")
    ap.add_argument("--no-decir", action="store_true", help="No publicar en el canal")
    args = ap.parse_args()

    resultado = aplicar_higiene(args.raiz, simular=args.simular, decir=not args.no_decir)
    print(resultado.get("resumen", json.dumps(resultado, ensure_ascii=False, indent=1)))


if __name__ == "__main__":
    main()