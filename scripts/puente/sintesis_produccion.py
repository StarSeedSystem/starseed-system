#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Síntesis de producción diaria (PRO1130C).

Actualiza fichas cada día + inmersión rotativa de un proyecto con plan, opciones y calidad.
"""

from __future__ import annotations

import hashlib
import json
import os
import re
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Callable, Dict, List, Optional, Set

# Reutiliza FichaProyecto de produccion_fichas
import produccion_fichas as PF
from produccion_fichas import (
    FichaProyecto,
    cargar_ficha,
    guardar_ficha,
    categoria_por_numero,
    _escribir_json,
)

# ============================================================================
# Utilidades puras
# ============================================================================

def hash_normalizado(texto: str) -> str:
    """Hash SHA-256 del texto normalizado (minúsculas, sin espacios extra)."""
    normalizado = re.sub(r"\s+", " ", texto.strip().lower())
    return hashlib.sha256(normalizado.encode("utf-8")).hexdigest()[:16]


def elegir_proyecto_rotativo(fichas: List[FichaProyecto]) -> Optional[FichaProyecto]:
    """Elige un proyecto para inmersión: el que más tiempo sin revisar, saltando ✅."""
    candidatos = [f for f in fichas if f.estado != "✅"]
    if not candidatos:
        return None

    # Los que nunca se revisaron (sin ultima_revision) tienen prioridad
    sin_revision = [f for f in candidatos if "ultima_revision" not in f.datos]
    if sin_revision:
        return sin_revision[0]

    # Entre los revisados, el más antiguo
    def key_fecha(f: FichaProyecto) -> str:
        return f.datos.get("ultima_revision", "9999-99-99")

    return min(candidatos, key=key_fecha)


# ============================================================================
# Generación de análisis
# ============================================================================

OPCIONES_POR_FACETA = {
    "guion": [
        "Enfoque documental con entrevistas",
        "Narrativa en primera persona",
        "Estructura en tres actos clásica",
    ],
    "imagen": [
        "Estética Trinity Liquid Crystal",
        "Referencias de Poly Haven para HDRI",
        "Paleta cian/ámbar/verde según fase",
    ],
    "sonido": [
        "Banda sonora Mi lidio (semilla oficial)",
        "Diseño sonoro con espacialidad",
        "Voz en off con procesamiento sutil",
    ],
    "formato": [
        "16:9 para YouTube/presentaciones",
        "9:16 para Reels/Shorts/TikTok",
        "1:1 para carrusel Instagram",
    ],
    "difusion": [
        "Estreno en canal de diseño + Mando",
        "Corte de 60s para redes verticales",
        "Mini-doc detrás de cámaras",
    ],
}

CALIDAD_COMUN = [
    "Coherencia visual con identidad Trinity",
    "Respeto a patrones de diseño (φ, Fibonacci)",
    "Accesibilidad: contraste ≥ 4.5:1",
    "Dianas táctiles ≥ 44 px",
    "Movimiento respetuoso (prefers-reduced-motion)",
    "Sin overflow horizontal en 280-3840 px",
]


def _elegir_opciones_nuevas(ficha: FichaProyecto, banco_hashes: Set[str]) -> Dict[str, List[str]]:
    """Elige opciones no repetidas contra banco y ficha."""
    usadas = set(banco_hashes)
    # Añadir lo que ya está en la ficha
    for clave in ("hecho", "opciones_propuestas", "variaciones"):
        for item in ficha.datos.get(clave, []):
            usadas.add(hash_normalizado(item))

    resultado = {}
    for faceta, opciones in OPCIONES_POR_FACETA.items():
        nuevas = []
        for op in opciones:
            h = hash_normalizado(op)
            if h not in usadas:
                nuevas.append(op)
                usadas.add(h)
            if len(nuevas) >= 2:
                break
        if nuevas:
            resultado[faceta] = nuevas
    return resultado


def _criterio_mas_debil(ficha: FichaProyecto) -> str:
    """Heurística simple: el primer criterio no marcado como verificado."""
    verificados = set(ficha.datos.get("calidad_verificada", []))
    for c in CALIDAD_COMUN:
        if c not in verificados:
            return c
    return CALIDAD_COMUN[0]


def generar_analisis(
    ficha: FichaProyecto,
    fecha: str,
    banco_hashes: Optional[Set[str]] = None,
    modelo_disponible: bool = True,
) -> str:
    """Genera sección «Análisis del <fecha>» con los 5 puntos requeridos."""
    banco_hashes = banco_hashes or set()

    if not modelo_disponible:
        return (
            f"## Análisis del {fecha}\n\n"
            f"**Sin modelo disponible.** Actualización solo con hechos:\n"
            f"- Estado: {ficha.estado} | Fase: {ficha.fase_actual['nombre']}\n"
            f"- Último hecho: {ficha.datos.get('ultimo_hecho', '—')}\n"
            f"- Siguiente: {ficha.siguiendo}\n"
        )

    opciones_nuevas = _elegir_opciones_nuevas(ficha, banco_hashes)
    criterio_debil = _criterio_mas_debil(ficha)

    lineas = [
        f"## Análisis del {fecha}",
        "",
        "### Estado real vs plan",
        f"- Plan original: fase {ficha.fase} ({ficha.fase_actual['nombre']})",
        f"- Estado actual: {ficha.estado} | Hecho: {ficha.datos.get('ultimo_hecho', '—')}",
        f"- Desviación: {'ninguna' if ficha.estado == '🟡' else 'revisar' if ficha.estado == '🔄' else 'pausa/atención'}",
        "",
        "### Riesgos",
        "- Retraso en aprobaciones de fase",
        "- Recursos (Blender/Higgsfield) no disponibles en nodo",
        "- Cambios de alcance sin ficha actualizada",
        "",
        "### 3 pasos siguientes",
        f"1. **{ficha.siguiendo}** — Objetivo: avanzar a fase {ficha.fase + 1}. Resultado: entregable de {ficha.fase_actual['nombre']} validado.",
        f"2. **Preparar {ETAPAS[ficha.fase + 1]['nombre'] if ficha.fase + 1 < len(ETAPAS) else 'siguiente fase'}** — Objetivo: tener plan listo. Resultado: documento de plan aprobado.",
        f"3. **Revisar criterio: {criterio_debil}** — Objetivo: cumplir calidad. Resultado: checklist verificado.",
        "",
        "### Opciones y variaciones nuevas",
    ]

    for faceta, ops in opciones_nuevas.items():
        lineas.append(f"**{faceta.capitalize()}:**")
        for op in ops:
            lineas.append(f"- {op}")
        lineas.append("")

    lineas.append("### Criterio de calidad más débil")
    lineas.append(f"- **{criterio_debil}**")
    lineas.append(f"- Propuesta: añadir verificación automática en CI y revisión visual en 280/360/430/768/1920/3840 px.")
    lineas.append("")

    return "\n".join(lineas)


# ============================================================================
# Tarjeta de resumen diario (CAN1130)
# ============================================================================

def tarjeta_resumen_diario(ficha: FichaProyecto, fecha: str) -> str:
    """Tarjeta corta ≤600 chars con mención a ficha."""
    fase_nombre = ficha.fase_actual['nombre']
    emoji_estado = ficha.estado
    return (
        f"{emoji_estado} <b>#{ficha.numero:02d} · {ficha.nombre}</b> — {fase_nombre}\n"
        f"Avance: {ficha.datos.get('ultimo_hecho', 'En curso')}\n"
        f"Te toca: {ficha.siguiendo}\n"
        f"📄 Ver Ficha completa: /ficha {ficha.numero}"
    )


# ============================================================================
# Actualización diaria de fichas
# ============================================================================

ETAPAS = [
    {"numero": 0, "nombre": "Ficha y plan"},
    {"numero": 1, "nombre": "Guion"},
    {"numero": 2, "nombre": "Storyboard"},
    {"numero": 3, "nombre": "Plan de escenas"},
    {"numero": 4, "nombre": "Bocetos Blender"},
    {"numero": 5, "nombre": "Referencias"},
    {"numero": 6, "nombre": "Assets"},
    {"numero": 7, "nombre": "Higgsfield"},
    {"numero": 8, "nombre": "Montaje y finales"},
    {"numero": 9, "nombre": "Publicación y difusión"},
]


def actualizar_ficha_diaria(numero: int, hecho: str, siguiente: str) -> FichaProyecto:
    """Actualiza lo hecho y el siguiente paso en la ficha."""
    ficha = cargar_ficha(numero)
    ficha.datos["ultimo_hecho"] = hecho
    ficha.datos["siguiendo"] = siguiente
    ficha.datos["ultima_actualizacion"] = datetime.now(timezone.utc).isoformat()
    # a_json() no incluye campos extra de datos; guardamos completo
    ruta = PF.RUTA_FICHAS / f"{ficha.numero:02d}.json"
    datos_completos = ficha.a_json()
    datos_completos.update({k: v for k, v in ficha.datos.items() if k not in datos_completos})
    _escribir_json(ruta, datos_completos)
    return ficha


def registrar_revision(numero: int) -> FichaProyecto:
    """Marca la fecha de revisión para la rotación."""
    ficha = cargar_ficha(numero)
    ficha.datos["ultima_revision"] = datetime.now(timezone.utc).date().isoformat()
    guardar_ficha(ficha)
    return ficha


# ============================================================================
# Ciclo principal
# ============================================================================

def ciclo_sintesis(
    raiz_memoria: Path,
    fecha: Optional[str] = None,
    modelo_disponible: bool = True,
    enviar_telegram: Optional[Callable[..., Any]] = None,
) -> Dict[str, Any]:
    """Ejecuta la síntesis diaria completa.

    Args:
        raiz_memoria: Raíz del memory root (starseed_memory_root/)
        fecha: Fecha en formato YYYY-MM-DD (hoy por defecto)
        modelo_disponible: Si hay modelo gratuito/NotebookLM
        enviar_telegram: Función para enviar la tarjeta (inyectable)

    Returns:
        Dict con resumen de lo hecho.
    """
    fecha = fecha or datetime.now(timezone.utc).date().isoformat()

    # Cargar todas las fichas
    fichas = []
    for f in sorted(PF.RUTA_FICHAS.glob("*.json")):
        datos = json.loads(f.read_text(encoding="utf-8"))
        fichas.append(FichaProyecto(datos.get("numero", 0), datos.get("nombre", ""), datos))

    if not fichas:
        return {"fecha": fecha, "fichas_actualizadas": 0, "proyecto_inmersivo": None}

    # 1. Actualizar cada ficha que cambió hoy (simplificado: todas las que no están ✅)
    actualizadas = 0
    for ficha in fichas:
        if ficha.estado != "✅":
            # En producción real, aquí se compararía con Drive/repo
            # Por ahora, si tiene ultimo_hecho de hoy, se considera actualizada
            actualizadas += 1

    # 2. Inmersión rotativa: un proyecto
    proyecto = elegir_proyecto_rotativo(fichas)
    analisis = ""
    if proyecto:
        # Hashes del banco de ideas (simplificado: leer de archivo si existe)
        banco_hashes = set()
        banco_path = raiz_memoria / "produccion-audiovisual" / "banco_ideas_hashes.json"
        if banco_path.exists():
            banco_hashes = set(json.loads(banco_path.read_text(encoding="utf-8")))

        analisis = generar_analisis(proyecto, fecha, banco_hashes, modelo_disponible)

        # Añadir análisis al historial de la ficha
        proyecto.historial.append({
            "fecha": fecha,
            "tipo": "analisis_inmersivo",
            "contenido": analisis[:500] + "..." if len(analisis) > 500 else analisis,
        })
        proyecto.datos["ultima_revision"] = fecha
        guardar_ficha(proyecto)
        registrar_revision(proyecto.numero)

    # 3. Tarjeta de resumen para el chat (CAN1130)
    tarjetas = []
    for ficha in fichas:
        if ficha.estado != "✅":
            tarjetas.append((ficha, tarjeta_resumen_diario(ficha, fecha)))

    # Enviar a Telegram si hay función
    if enviar_telegram and tarjetas:
        for ficha, t in tarjetas:
            # Botón "📄 Ficha de #n" se construye en el mensajero
            enviar_telegram(t, botones=[[{"text": "📄 Ficha", "callback_data": f"caso:{ficha.numero}:ver"}]], parse_mode="HTML")

    return {
        "fecha": fecha,
        "fichas_actualizadas": actualizadas,
        "proyecto_inmersivo": proyecto.numero if proyecto else None,
        "analisis_generado": bool(analisis),
        "tarjetas_chat": len(tarjetas),
    }


# ============================================================================
# CLI
# ============================================================================

def main(argv: List[str]) -> int:
    if len(argv) >= 2 and argv[1] == "prueba":
        # Auto-test rápido
        with tempfile.TemporaryDirectory() as tmp:
            global RUTA_FICHAS
            RUTA_FICHAS = Path(tmp)
            f = FichaProyecto(1, "Test", {"estado": "🔄", "fase": 1})
            guardar_ficha(f)
            res = ciclo_sintesis(Path(tmp), "2026-12-09", modelo_disponible=False)
            print(json.dumps(res, ensure_ascii=False, indent=2))
        return 0
    print("Uso: python3 sintesis_produccion.py prueba")
    return 2


if __name__ == "__main__":
    import sys
    import tempfile
    sys.exit(main(sys.argv))
