#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Órdenes de control sobre la cola de encargos: /encargos, /pausa, /sigue, /cancela.

Lógica pura, sin disco ni red.

Nuevo estado «pausada» — debe añadirse a los estados válidos al conectar (tarea CHG1214B).
Estados abiertos (no terminados, se listan en /encargos): nueva, en_curso, reintentar, esperando_sesion, pausada, en_direccion
Estados cerrados: hecha, fallida
"""
from __future__ import annotations

from typing import Any


ESTADOS_LISTABLES = {"nueva", "en_curso", "reintentar", "esperando_sesion", "pausada", "en_direccion"}
ESTADOS_CERRADOS = {"hecha", "fallida"}
TODOS_ESTADOS = ESTADOS_LISTABLES | ESTADOS_CERRADOS


def listar_encargos(cola: list[dict[str, Any]], limite: int = 8) -> str:
    """Devuelve texto con encargos NO terminados, más recientes primero.

    Una línea por encargo: «n. título (estado)»
    Título recortado a 60 caracteres.
    Vacío → «No tienes encargos abiertos.»
    """
    # Filtrar solo estados listables (no terminados)
    listables = [e for e in cola if e.get("estado") in ESTADOS_LISTABLES]
    if not listables:
        return "No tienes encargos abiertos."

    # Ordenar por recibida descendente (más reciente primero)
    listables.sort(key=lambda e: e.get("recibida", 0), reverse=True)

    # Limitar
    listables = listables[:limite]

    lineas = []
    for i, encargo in enumerate(listables, 1):
        titulo = str(encargo.get("texto") or encargo.get("titulo") or "").strip()
        if len(titulo) > 60:
            titulo = titulo[:60]
        estado = encargo.get("estado", "?")
        lineas.append(f"{i}. {titulo} ({estado})")

    return "\n".join(lineas)


def _resolver_referencia(cola: list[dict[str, Any]], referencia: str | None, orden: str | None = None) -> tuple[int | None, str]:
    """Resuelve la referencia a índice en la cola original.
    
    Busca en TODOS los encargos (no solo abiertos) para poder dar errores precisos.
    
    Args:
        orden: La orden que se va a aplicar ("pausa", "sigue", "cancela") para filtrar
               los estados válidos en la selección automática (cuando referencia=None).
    
    Returns:
        (índice en cola original, mensaje de error si hay)
    """
    if not cola:
        return None, "No hay encargos."

    # Determinar qué estados son válidos para esta orden en selección automática
    if orden == "cancela":
        # Para cancelar: solo estados listables EXCEPTO en_curso
        estados_validos_auto = ESTADOS_LISTABLES - {"en_curso"}
    elif orden == "pausa":
        # Para pausar: solo nueva, reintentar, esperando_sesion
        estados_validos_auto = {"nueva", "reintentar", "esperando_sesion"}
    elif orden == "sigue":
        # Para reanudar: solo pausada
        estados_validos_auto = {"pausada"}
    else:
        estados_validos_auto = ESTADOS_LISTABLES

    if referencia is None:
        # Primero intenta con estados válidos para la orden
        abiertos = [(i, e) for i, e in enumerate(cola) if e.get("estado") in estados_validos_auto]
        abiertos.sort(key=lambda x: x[1].get("recibida", 0), reverse=True)
        # Si no hay, cae a todos los listables (para dar error preciso en cambiar_estado)
        if not abiertos:
            abiertos = [(i, e) for i, e in enumerate(cola) if e.get("estado") in ESTADOS_LISTABLES]
            abiertos.sort(key=lambda x: x[1].get("recibida", 0), reverse=True)
        if not abiertos:
            return None, "No hay encargos abiertos."
        if len(abiertos) == 1:
            return abiertos[0][0], ""
        # Varios, pedir elegir
        lista = "\n".join(f"  {i}. {e.get('texto', '')[:50]} ({e.get('estado')})" for i, (_, e) in enumerate(abiertos, 1))
        return None, f"Dime cuál:\n{lista}"

    # Primero intentar como ID en TODA la cola (más preciso) - SIN filtrar por estado
    for i, e in enumerate(cola):
        if str(e.get("id")) == referencia:
            return i, ""

    # Luego intentar como índice de lista (1-based) sobre TODOS los encargos listables
    # (no filtrar por estados_validos_auto para permitir referenciar cualquiera por su número de lista)
    abiertos = [(i, e) for i, e in enumerate(cola) if e.get("estado") in ESTADOS_LISTABLES]
    abiertos.sort(key=lambda x: x[1].get("recibida", 0), reverse=True)
    try:
        idx_lista = int(referencia)
        if 1 <= idx_lista <= len(abiertos):
            return abiertos[idx_lista - 1][0], ""
        return None, f"Ese número no existe (1-{len(abiertos)})."
    except ValueError:
        pass

    return None, f"Encargo «{referencia}» no encontrado."


def cambiar_estado(cola: list[dict[str, Any]], orden: str, referencia: str | None) -> tuple[list[dict[str, Any]], str]:
    """Cambia el estado de un encargo según la orden.

    Ordenes: pausa, sigue, cancela
    Referencia: número de lista (1-based) o id; None = único abierto o pedir elegir.

    No muta la cola recibida: devuelve copia y mensaje.
    """
    # Validar orden
    if orden not in ("pausa", "sigue", "cancela"):
        return [dict(e) for e in cola], f"Orden «{orden}» no existe. Usa: pausa, sigue, cancela."

    # Copia profunda de la cola
    nueva_cola = [dict(e) for e in cola]

    # Resolver referencia
    idx, error = _resolver_referencia(cola, referencia, orden)
    if error:
        return nueva_cola, error
    if idx is None:
        return nueva_cola, error

    encargo = nueva_cola[idx]
    estado_actual = encargo.get("estado", "")

    # Aplicar reglas según orden
    if orden == "pausa":
        if estado_actual in ("nueva", "reintentar", "esperando_sesion"):
            encargo["estado"] = "pausada"
            return nueva_cola, f"Encargo pausado: {encargo.get('texto', '')[:60]}"
        if estado_actual == "en_curso":
            return nueva_cola, "Ese encargo ya está en marcha; no se puede pausar."
        if estado_actual == "pausada":
            return nueva_cola, "Ese encargo ya está pausado."
        if estado_actual in ESTADOS_CERRADOS:
            return nueva_cola, f"Ese encargo ya está {estado_actual}."
        return nueva_cola, f"Ese encargo está en estado «{estado_actual}» y no se puede pausar."

    if orden == "sigue":
        if estado_actual == "pausada":
            encargo["estado"] = "nueva"
            return nueva_cola, f"Encargo reanudado: {encargo.get('texto', '')[:60]}"
        if estado_actual in ESTADOS_CERRADOS:
            return nueva_cola, f"Ese encargo ya está {estado_actual}."
        if estado_actual == "en_curso":
            return nueva_cola, "Ese encargo ya está en marcha."
        return nueva_cola, "Solo se puede reanudar un encargo pausado."

    if orden == "cancela":
        if estado_actual == "en_curso":
            return nueva_cola, "Ese encargo ya está en marcha; no se puede cancelar."
        if estado_actual in ESTADOS_CERRADOS:
            return nueva_cola, f"Ese encargo ya está {estado_actual}."
        if estado_actual in ESTADOS_LISTABLES:
            encargo["estado"] = "fallida"
            encargo["motivo"] = "cancelada por ti"
            return nueva_cola, f"Encargo cancelado: {encargo.get('texto', '')[:60]}"
        return nueva_cola, f"Estado «{estado_actual}» no reconocido para cancelar."

    return nueva_cola, "Orden no implementada."
