#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Módulo PURO para la selección de puertas de publicación sincronizadas y autoenrutables.

Dado lo que cambió entre origin/main y el commit a publicar, y el estado de cada medio
(GitHub, A1, Mac), devuelve el ORDEN de puertas a intentar y, para la Mac, la lista de
pruebas por alcance (nunca la carpeta entera si la Mac está cargada).

Reglas:
(a) Vale el primer veredicto claro (verde o rojo) de cualquier puerta.
(b) Un medio que no contesta o se pasa de tiempo NO es rojo: se pasa al siguiente.
(c) Sin ningún veredicto no se publica y se dice qué puertas se probaron y por qué no dieron.
(d) Un rojo siempre frena, venga de donde venga.
(e) Si el commit ya tiene un verde anterior de esas pruebas para ese mismo sha, se reutiliza.
"""
from __future__ import annotations

import json
import os
import time
from dataclasses import dataclass, field
from typing import Any, Callable, Optional

# ─── tipos puros ──────────────────────────────────────────────────────────────


@dataclass(frozen=True)
class EstadoMedio:
    """Estado de un medio de pruebas."""

    nombre: str  # "github" | "a1" | "mac"
    disponible: bool  # True si responde y tiene memoria/capacidad
    razon_no_disponible: str = ""  # vacío si disponible=True
    veredicto_previo: Optional[dict] = None  # {"sha": ..., "verde": True, "t": ...} si hay verde previo


@dataclass(frozen=True)
class Cambios:
    """Lo que cambió entre origin/main y el commit a publicar."""

    archivos: tuple[str, ...]
    tiene_typescript: bool
    tiene_python: bool
    tiene_rust_nativo: bool
    patch_id: str  # git patch-id --stable del diff


@dataclass(frozen=True)
class OrdenPuertas:
    """Resultado: orden de puertas a intentar y pruebas por alcance para la Mac."""

    orden: tuple[str, ...]  # p.ej. ("github", "a1", "mac") o ("a1", "github")
    pruebas_mac_por_alcance: tuple[str, ...] = field(default_factory=tuple)
    veredicto_reutilizado: Optional[dict] = None  # {"medio": ..., "sha": ..., "verde": True}
    razon_orden: str = ""


# ─── funciones puras ──────────────────────────────────────────────────────────


def _tiene_verde_previo(estado_medio: EstadoMedio, sha: str) -> bool:
    """(e) ¿Hay un verde previo para este sha en este medio?"""
    if not estado_medio.veredicto_previo:
        return False
    v = estado_medio.veredicto_previo
    return bool(v.get("sha") == sha and v.get("verde") is True)


def _medio_disponible(estado: EstadoMedio) -> bool:
    """(b) Un medio disponible es el que responde y tiene capacidad."""
    return estado.disponible


def _filtrar_disponibles(medios: list[EstadoMedio]) -> list[EstadoMedio]:
    """Solo los medios disponibles, en el orden dado."""
    return [m for m in medios if _medio_disponible(m)]


def _orden_base_por_cambios(cambios: Cambios) -> list[str]:
    """Orden base de preferencia según lo que cambió.

    - Si hay TypeScript: GitHub (CI completa) > A1 > Mac
    - Si solo Python: A1 > GitHub > Mac
    - Si hay Rust nativo: GitHub (cargo check) > A1 > Mac
    - Por defecto: GitHub > A1 > Mac
    """
    if cambios.tiene_typescript:
        return ["github", "a1", "mac"]
    if cambios.tiene_rust_nativo:
        return ["github", "a1", "mac"]
    if cambios.tiene_python:
        return ["a1", "github", "mac"]
    return ["github", "a1", "mac"]


def _pruebas_mac_por_alcance(
    cambios: Cambios,
    existe: Callable[[str], bool],
    listar_pruebas: Optional[Callable[[], list[str]]] = None,
    leer_prueba: Optional[Callable[[str], Optional[str]]] = None,
) -> tuple[str, ...]:
    """Calcula las pruebas de la Mac por alcance (usando alcance_pruebas).

    Nunca devuelve la carpeta entera si la Mac está cargada: solo lo que toca el cambio.
    """
    from alcance_pruebas import (
        pruebas_a_sumar,
        pruebas_python_a_sumar,
        repartir_por_corredor,
    )

    extras_ts: tuple[str, ...] = ()
    extras_py_unittest: tuple[str, ...] = ()
    extras_py_pytest: tuple[str, ...] = ()

    if cambios.tiene_typescript and listar_pruebas and leer_prueba:
        try:
            # Usar la lógica existente de alcance_pruebas para TS
            from alcance_pruebas import BASE as BASE_TS
            ts_extras = pruebas_a_sumar(
                list(cambios.archivos),
                existe,
                base=BASE_TS,
                listar=listar_pruebas,
                leer=leer_prueba,
            )
            extras_ts = tuple(ts_extras)
        except Exception:
            extras_ts = ()

    if cambios.tiene_python:
        try:
            py_res = pruebas_python_a_sumar(
                list(cambios.archivos),
                listar=lambda c: [],  # se inyecta en tests
                leer=lambda r: "",  # se inyecta en tests
            )
            # Juntar unittest y pytest
            all_py: list[str] = []
            for carpeta, pruebas in py_res.get("por_carpeta", {}).items():
                all_py.extend(pruebas)
            for carpeta in py_res.get("completas", []):
                # Carpeta completa: no la sumamos aquí, la puerta lo decide
                pass
            # Repartir por corredor
            if leer_prueba:
                repartidas = repartir_por_corredor(all_py, leer_prueba)
                extras_py_unittest = tuple(repartidas.get("unittest", []))
                extras_py_pytest = tuple(repartidas.get("pytest", []))
            else:
                extras_py_unittest = tuple(all_py)
                extras_py_pytest = ()
        except Exception:
            extras_py_unittest = ()
            extras_py_pytest = ()

    # Combinar: TS + Python unittest + Python pytest
    resultado: list[str] = list(extras_ts)
    resultado.extend(extras_py_unittest)
    resultado.extend(extras_py_pytest)
    return tuple(resultado)


def seleccionar_puertas(
    cambios: Cambios,
    medios: list[EstadoMedio],
    sha: str,
    existe: Callable[[str], bool] = lambda _: True,
    listar_pruebas: Optional[Callable[[], list[str]]] = None,
    leer_prueba: Optional[Callable[[str], Optional[str]]] = None,
) -> OrdenPuertas:
    """Función principal: dado los cambios y el estado de los medios, devuelve el orden.

    Reglas aplicadas:
    (a) Primer veredicto claro (verde/rojo) de cualquier puerta vale.
    (b) Medio no disponible (no contesta/timeout) → NO es rojo, se pasa al siguiente.
    (c) Sin ningún veredicto → no se publica, se informa qué se probó y por qué no dio.
    (d) Rojo siempre frena.
    (e) Verde previo para mismo sha → se reutiliza.
    """
    # (e) Buscar verde previo en CUALQUIER medio (orden de preferencia: github, a1, mac)
    for medio in ["github", "a1", "mac"]:
        estado_medio = next((m for m in medios if m.nombre == medio), None)
        if estado_medio and _tiene_verde_previo(estado_medio, sha):
            return OrdenPuertas(
                orden=(medio,),
                veredicto_reutilizado={"medio": medio, "sha": sha, "verde": True},
                razon_orden=f"verde previo en {medio} para {sha[:8]}",
            )

    # Orden base por tipo de cambios
    orden_base = _orden_base_por_cambios(cambios)

    # Filtrar solo disponibles
    medios_dict = {m.nombre: m for m in medios}
    orden_disponibles = [m for m in orden_base if _medio_disponible(medios_dict.get(m, EstadoMedio(nombre=m, disponible=False)))]

    # Razones de no disponibles para el mensaje
    no_disponibles = [m for m in medios if not _medio_disponible(m)]
    razones_no_disp = [f"{m.nombre}: {m.razon_no_disponible}" for m in no_disponibles if m.razon_no_disponible]

    if not orden_disponibles:
        # (c) Nadie disponible
        probados = [m.nombre for m in no_disponibles]
        razon = f"sin veredicto: medios probados {probados} no disponibles"
        if razones_no_disp:
            razon += f" ({'; '.join(razones_no_disp)})"
        return OrdenPuertas(
            orden=(),
            razon_orden=razon,
        )

    # Calcular pruebas por alcance para la Mac si está en el orden
    pruebas_mac = ()
    if "mac" in orden_disponibles:
        pruebas_mac = _pruebas_mac_por_alcance(cambios, existe, listar_pruebas, leer_prueba)

    razon = f"orden por cambios: {', '.join(orden_base)}; disponibles: {', '.join(orden_disponibles)}"
    if razones_no_disp:
        razon += f"; no disponibles: {'; '.join(razones_no_disp)}"

    return OrdenPuertas(
        orden=tuple(orden_disponibles),
        pruebas_mac_por_alcance=pruebas_mac,
        razon_orden=razon,
    )


def veredicto_desde_resultado(
    medio: str,
    ok: Optional[bool],
    detalle: str,
    sha: str,
    ahora: float,
) -> dict:
    """Normaliza el resultado de una puerta a un veredicto estándar.

    Returns: {"medio": medio, "sha": sha, "ok": True|False|None, "t": ahora, "detalle": str}
    """
    return {
        "medio": medio,
        "sha": sha,
        "ok": ok,
        "t": ahora,
        "detalle": detalle,
    }


def evaluar_resultados(
    resultados: list[dict],  # lista de veredicto_desde_resultado
) -> tuple[Optional[dict], str]:
    """Evalúa una lista de resultados de puertas según las reglas (a)-(d).

    Returns: (veredicto_final, explicación)
    - veredicto_final: el dict del veredicto que decide (verde o rojo), o None si no hay ninguno claro
    - explicación: texto para el estado/aviso
    """
    for r in resultados:
        if r["ok"] is True:
            return r, f"verde en {r['medio']} ({r['detalle']})"
        if r["ok"] is False:
            return r, f"rojo en {r['medio']} ({r['detalle']}): frena la publicación"
        # ok is None → no veredicto (timeout/sin respuesta), se pasa al siguiente (regla b)

    # (c) Sin ningún veredicto claro (todos None o lista vacía)
    probados = [r["medio"] for r in resultados]
    return None, f"sin veredicto claro: puertas probadas {probados} (ninguna dio verde ni rojo definitivo)"


# ─── helpers para integración en autopublicar ────────────────────────────────


def _leer_veredictos_previos(ruta_estado: str) -> dict[str, dict]:
    """Lee los veredictos previos guardados en autopublicar-estado.json."""
    try:
        with open(ruta_estado, encoding="utf-8") as f:
            datos = json.load(f)
        return datos.get("veredictos_puertas", {}) if isinstance(datos, dict) else {}
    except Exception:
        return {}


def _guardar_veredicto(ruta_estado: str, medio: str, veredicto: dict) -> None:
    """Guarda un veredicto en autopublicar-estado.json."""
    try:
        with open(ruta_estado, encoding="utf-8") as f:
            datos = json.load(f)
    except Exception:
        datos = {}
    veredictos = datos.get("veredictos_puertas", {})
    veredictos[medio] = veredicto
    datos["veredictos_puertas"] = veredictos
    os.makedirs(os.path.dirname(ruta_estado), exist_ok=True)
    tmp = ruta_estado + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(datos, f, ensure_ascii=False, indent=1)
    os.replace(tmp, ruta_estado)


def construir_estado_medios(
    mac_cargada: bool,
    mac_memoria_mb: int,
    github_tiene_cupo: bool,
    github_contesta: bool,
    a1_responde: bool,
    a1_tiene_memoria: bool,
    a1_tiene_main_mac: bool,
) -> list[EstadoMedio]:
    """Construye la lista de EstadoMedio para los tres medios.

    Args:
        mac_cargada: True si la Mac tiene carga alta (load > umbral) o poca memoria.
        mac_memoria_mb: Memoria libre en MB en la Mac.
        github_tiene_cupo: True si GitHub Actions tiene cupo (jobs concurrentes < límite).
        github_contesta: True si la API de GitHub responde.
        a1_responde: True si el A1 responde al estado.
        a1_tiene_memoria: True si el A1 tiene memoria suficiente (> MINIMO_TSC_MB).
        a1_tiene_main_mac: True si el A1 ya tiene el main de la Mac.
    """
    medios = []

    # GitHub
    gh_disponible = github_contesta and github_tiene_cupo
    gh_razon = ""
    if not github_contesta:
        gh_razon = "GitHub no contesta"
    elif not github_tiene_cupo:
        gh_razon = "GitHub sin cupo (jobs concurrentes al límite)"
    medios.append(EstadoMedio(nombre="github", disponible=gh_disponible, razon_no_disponible=gh_razon))

    # A1
    a1_disponible = a1_responde and a1_tiene_memoria and a1_tiene_main_mac
    a1_razon = ""
    if not a1_responde:
        a1_razon = "A1 no responde"
    elif not a1_tiene_memoria:
        a1_razon = "A1 sin memoria suficiente para tsc"
    elif not a1_tiene_main_mac:
        a1_razon = "A1 no tiene el main de la Mac"
    medios.append(EstadoMedio(nombre="a1", disponible=a1_disponible, razon_no_disponible=a1_razon))

    # Mac
    mac_disponible = not mac_cargada and mac_memoria_mb >= 2000  # umbral arbitrario
    mac_razon = ""
    if mac_cargada:
        mac_razon = "Mac cargada (load alto)"
    elif mac_memoria_mb < 2000:
        mac_razon = f"Mac con poca memoria ({mac_memoria_mb} MB)"
    medios.append(EstadoMedio(nombre="mac", disponible=mac_disponible, razon_no_disponible=mac_razon))

    return medios


def extraer_cambios(
    diff_archivos: list[str],
    patch_id: str,
) -> Cambios:
    """Extrae información relevante del diff para decidir el orden."""
    tiene_ts = any(f.endswith((".ts", ".tsx")) for f in diff_archivos)
    tiene_py = any(f.startswith("scripts/") and f.endswith(".py") for f in diff_archivos)
    tiene_rust = any(f.startswith("native/src-tauri/") and f.endswith(".rs") for f in diff_archivos)
    return Cambios(
        archivos=tuple(diff_archivos),
        tiene_typescript=tiene_ts,
        tiene_python=tiene_py,
        tiene_rust_nativo=tiene_rust,
        patch_id=patch_id,
    )
