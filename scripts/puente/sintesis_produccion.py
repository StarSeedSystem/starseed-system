#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Audiovisual y diseño: síntesis de producción diaria + inmersión rotativa (PRO1130C).

- Cada día, para cada caso que cambió, actualiza la ficha: lo hecho y el siguiente paso.
- Inmersión rotativa: un proyecto al día, empezando por el que lleva más tiempo sin revisar
  y saltando los ✅. Escribe en su ficha una sección «Análisis del 〈fecha〉» con:
  - el estado real comparado con el plan;
  - riesgos;
  - los 3 pasos siguientes con objetivo y resultado;
  - opciones y variaciones nuevas por faceta;
  - una propuesta concreta para el criterio de calidad más débil.
- Lo que ya está en el banco de ideas o en la ficha no se vuelve a proponer
  (deduplicación por hash del texto normalizado).
- Al chat solo va la tarjeta corta del resumen del día (CAN1130, ≤ 600 caracteres)
  con el botón «📄 Ficha de #n».
- Modelos gratuitos o NotebookLM. Si no hay modelo, la ficha se actualiza solo con
  los hechos y la tarjeta lo dice en una línea.
"""

from __future__ import annotations

import hashlib
import json
import os
import re
import unicodedata
from dataclasses import dataclass, field
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

# Rutas configurables para tests
_HOME_OVERRIDE: Optional[Path] = None


def _home() -> Path:
    return _HOME_OVERRIDE or Path.home()


def set_home_override(path: Optional[Path]) -> None:
    """Sobrescribe HOME para tests. None restaura el valor real."""
    global _HOME_OVERRIDE
    _HOME_OVERRIDE = path


def _ruta_fichas() -> Path:
    return _home() / ".starseed" / "produccion" / "fichas"


def _ruta_expedientes() -> Path:
    return _home() / ".starseed" / "peticiones" / "expedientes.json"


def _ruta_banco_ideas() -> Path:
    return _home() / ".starseed" / "peticiones" / "banco_ideas.json"

ETAPAS = [
    {"numero": 0, "nombre": "Ficha y plan", "carpeta": "00 Ficha y plan"},
    {"numero": 1, "nombre": "Guion", "carpeta": "01 Guion"},
    {"numero": 2, "nombre": "Storyboard", "carpeta": "02 Storyboard"},
    {"numero": 3, "nombre": "Plan de escenas", "carpeta": "03 Plan de escenas"},
    {"numero": 4, "nombre": "Bocetos Blender", "carpeta": "04 Bocetos Blender"},
    {"numero": 5, "nombre": "Referencias", "carpeta": "05 Referencias"},
    {"numero": 6, "nombre": "Assets", "carpeta": "06 Assets"},
    {"numero": 7, "nombre": "Higgsfield", "carpeta": "07 Higgsfield"},
    {"numero": 8, "nombre": "Montaje y finales", "carpeta": "08 Montaje y finales"},
    {"numero": 9, "nombre": "Publicación y difusión", "carpeta": "09 Publicación y difusión"},
]

FACETAS = ("guion", "imagen", "sonido", "formato", "difusion")

CALIDAD = [
    "Coherencia visual con identidad Trinity",
    "Respetar patrones de diseño (φ, Fibonacci, vesica piscis, flor de la vida, metatrón, sólidos platónicos, espiral áurea)",
    "Accesibilidad 4.5:1 contraste",
    "Calidad narrativa y claridad del mensaje",
    "Fidelidad al plan de escenas y storyboard",
    "Optimización de recursos y tiempo de render",
    "Consistencia de audio y mezcla",
    "Cumplimiento de formatos de entrega",
]


def _leer_json(ruta: Path) -> Optional[Dict[str, Any]]:
    try:
        with open(ruta, "r", encoding="utf-8") as f:
            return json.load(f)
    except (OSError, ValueError):
        return None


def _escribir_json(ruta: Path, datos: Dict[str, Any]) -> Path:
    ruta.parent.mkdir(parents=True, exist_ok=True)
    tmp = ruta.with_suffix(".tmp")
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(datos, f, ensure_ascii=False, indent=2)
    tmp.replace(ruta)
    return ruta


def _normalizar_texto(texto: str) -> str:
    """Normaliza para deduplicación: minúsculas, sin acentos, espacios simples."""
    base = unicodedata.normalize("NFKD", str(texto or ""))
    base = "".join(c for c in base if not unicodedata.combining(c))
    base = re.sub(r"[^a-z0-9]+", " ", base.lower())
    return " ".join(base.split())


def _hash_normalizado(texto: str) -> str:
    """Hash SHA256 truncado del texto normalizado."""
    return hashlib.sha256(_normalizar_texto(texto).encode()).hexdigest()[:16]


def _cargar_expedientes() -> List[Dict[str, Any]]:
    datos = _leer_json(_ruta_expedientes())
    if isinstance(datos, dict):
        return datos.get("casos", [])
    if isinstance(datos, list):
        return datos
    return []


def _cargar_banco_ideas() -> List[str]:
    datos = _leer_json(_ruta_banco_ideas())
    if isinstance(datos, dict):
        return datos.get("ideas", [])
    if isinstance(datos, list):
        return [str(x) for x in datos]  # type: ignore[return-value]
    return []


def _cargar_ficha(numero: int) -> Optional[Dict[str, Any]]:
    ruta = _ruta_fichas() / f"{numero:02d}.json"
    return _leer_json(ruta)


def _guardar_ficha(numero: int, datos: Dict[str, Any]) -> Path:
    ruta = _ruta_fichas() / f"{numero:02d}.json"
    return _escribir_json(ruta, datos)


def _casos_cambiados_hoy(fecha: str) -> List[Dict[str, Any]]:
    """Casos que tienen historial con fecha de hoy."""
    expedientes = _cargar_expedientes()
    cambiados = []
    for caso in expedientes:
        for hito in caso.get("historial", []):
            if isinstance(hito, dict) and str(hito.get("fecha", "")).startswith(fecha):
                cambiados.append(caso)
                break
    return cambiados


def _ultima_revision_ficha(ficha: Dict[str, Any]) -> Optional[str]:
    """Fecha de la última sección 'Análisis del' en la ficha."""
    for hito in reversed(ficha.get("historial", [])):
        if isinstance(hito, dict) and "Análisis del" in str(hito.get("que", "")):
            return str(hito.get("fecha", ""))[:10]
    return None


def _proyecto_para_inmersion(casos: List[Dict[str, Any]], fichas: Dict[int, Dict[str, Any]]) -> Optional[int]:
    """Elige el proyecto para inmersión: el que más tiempo lleva sin revisar, saltando ✅."""
    candidatos = []
    for caso in casos:
        numero = caso.get("id") or caso.get("numero")
        if not isinstance(numero, int):
            continue
        ficha = fichas.get(numero)
        if not ficha:
            continue
        estado = ficha.get("estado", "🔄")
        if estado == "✅":
            continue
        ultima = _ultima_revision_ficha(ficha)
        if ultima is None:
            # Nunca revisado: prioridad máxima
            candidatos.append((numero, "1970-01-01"))
        else:
            candidatos.append((numero, ultima))
    if not candidatos:
        return None
    # Ordenar por fecha más antigua primero
    candidatos.sort(key=lambda x: x[1])
    return candidatos[0][0]


def _comparar_estado_plan(ficha: Dict[str, Any]) -> str:
    """Compara el estado real con el plan de la ficha."""
    lineas = []
    fase_actual = ficha.get("fase", 0)
    estado = ficha.get("estado", "🔄")
    lineas.append(f"Fase actual: {fase_actual} ({ETAPAS[fase_actual]['nombre'] if fase_actual < len(ETAPAS) else '?'})")
    lineas.append(f"Estado: {estado}")
    lineas.append(f"Siguiente paso planificado: {ficha.get('siguiendo', 'No definido')}")
    historial = ficha.get("historial", [])
    if historial:
        ultimo = historial[-1]
        lineas.append(f"Último avance: {ultimo.get('que', '')} ({ultimo.get('fecha', '')[:10]})")
    return "\n".join(lineas)


def _identificar_riesgos(ficha: Dict[str, Any]) -> List[str]:
    """Identifica riesgos basados en el estado de la ficha."""
    riesgos = []
    fase = ficha.get("fase", 0)
    estado = ficha.get("estado", "🔄")
    historial = ficha.get("historial", [])

    if estado == "⏸":
        riesgos.append("Proyecto en pausa sin fecha de reanudación")
    if fase == 0 and len(historial) == 0:
        riesgos.append("Sin avances desde la creación de la ficha")
    if fase >= 3 and estado != "✅":
        # Verificar si hay avances recientes en fases avanzadas
        recientes = [h for h in historial if "202" in str(h.get("fecha", ""))]
        if not recientes:
            riesgos.append(f"Fase {fase} ({ETAPAS[fase]['nombre']}) sin avances recientes")
    if fase >= 7 and estado != "✅":
        riesgos.append("En producción Higgsfield sin aprobación confirmada del paquete")
    return riesgos


def _tres_pasos_siguientes(ficha: Dict[str, Any]) -> List[Dict[str, str]]:
    """Genera 3 pasos siguientes con objetivo y resultado esperado."""
    fase = ficha.get("fase", 0)
    pasos = []
    for i in range(fase, min(fase + 3, len(ETAPAS))):
        etapa = ETAPAS[i]
        pasos.append({
            "paso": f"{etapa['numero']}. {etapa['nombre']}",
            "objetivo": f"Completar {etapa['nombre'].lower()} según plan",
            "resultado": f"{etapa['carpeta']} entregado y validado",
        })
    return pasos[:3]


def _opciones_variaciones_nuevas(ficha: Dict[str, Any], banco_ideas: List[str]) -> Dict[str, List[str]]:
    """Genera opciones y variaciones nuevas por faceta, deduplicadas contra banco y ficha."""
    # Recopilar textos existentes para deduplicación
    existentes = set()
    for idea in banco_ideas:
        existentes.add(_hash_normalizado(idea))
    for hito in ficha.get("historial", []):
        if isinstance(hito, dict):
            existentes.add(_hash_normalizado(hito.get("que", "")))

    opciones = {f: [] for f in FACETAS}

    # Generar variaciones base por faceta (simplificado, en producción vendría de modelo)
    variaciones_base = {
        "guion": [
            "Enfoque narrativo en primera persona",
            "Estructura en tres actos con punto de inflexión",
            "Guion modular por escenas independientes",
        ],
        "imagen": [
            "Paleta Trinity Liquid Crystal (Azul Eléctrico, Lima Neón, Ámbar Solar, Carmesí Sistema)",
            "Composición con proporción áurea y espiral de Fibonacci",
            "Estilo Crystal Glass con capas de profundidad y refracción",
        ],
        "sonido": [
            "Banda sonora generativa con capas armónicas",
            "Efectos de sonido espacializados (binaural)",
            "Silencio activo como elemento narrativo",
        ],
        "formato": [
            "16:9 horizontal + 9:16 vertical simultáneo",
            "Versión corta 60s para Reels/Shorts/TikTok",
            "Formato inmersivo 180° para XR",
        ],
        "difusion": [
            "Estrategia fediverso-first con cross-posting",
            "Lanzamiento escalonado: comunidad → especialistas → público",
            "Colaboración con nodos Mesh para premiere distribuida",
        ],
    }

    for faceta, variaciones in variaciones_base.items():
        for v in variaciones:
            h = _hash_normalizado(v)
            if h not in existentes:
                opciones[faceta].append(v)
                existentes.add(h)

    return opciones


def _criterio_calidad_debil(ficha: Dict[str, Any]) -> Tuple[str, str]:
    """Identifica el criterio de calidad más débil y propone mejora concreta."""
    # Heurística simple: fase actual indica qué criterio es más crítico
    fase = ficha.get("fase", 0)
    mapa = {
        0: (0, "Definir propósito y alcance claros en la ficha"),
        1: (3, "Escribir guion con estructura clara y diálogos funcionales"),
        2: (3, "Storyboard que cubra todos los planos clave del guion"),
        3: (5, "Plan de escenas con lente, luz, movimiento y duración por plano"),
        4: (1, "Bocetos Blender con materiales y HDRI de Poly Haven"),
        5: (1, "Referencias visuales coherentes con identidad Trinity"),
        6: (6, "Assets organizados, licenciados y listos para producción"),
        7: (4, "Paquete Higgsfield aprobado antes de generar"),
        8: (7, "Montaje con etalonaje por fase y mezcla final"),
        9: (7, "Exportes 16:9 y 9:16 validados en dispositivos destino"),
    }
    idx, propuesta = mapa.get(fase, (0, "Revisar criterios de calidad base"))
    criterio = CALIDAD[idx] if idx < len(CALIDAD) else CALIDAD[0]
    return criterio, propuesta


def _generar_analisis_fecha(ficha: Dict[str, Any], fecha: str, banco_ideas: List[str],
                            usar_modelo: bool = False) -> str:
    """Genera la sección 'Análisis del 〈fecha〉' para la ficha."""
    secciones = []

    # 1. Estado real vs plan
    secciones.append("### Estado real comparado con el plan")
    secciones.append(_comparar_estado_plan(ficha))

    # 2. Riesgos
    secciones.append("\n### Riesgos")
    riesgos = _identificar_riesgos(ficha)
    if riesgos:
        for r in riesgos:
            secciones.append(f"- {r}")
    else:
        secciones.append("- Sin riesgos identificados hoy")

    # 3. 3 pasos siguientes
    secciones.append("\n### Próximos 3 pasos")
    for p in _tres_pasos_siguientes(ficha):
        secciones.append(f"- **{p['paso']}**: {p['objetivo']} → {p['resultado']}")

    # 4. Opciones y variaciones por faceta
    secciones.append("\n### Opciones y variaciones nuevas por faceta")
    opciones = _opciones_variaciones_nuevas(ficha, banco_ideas)
    for faceta, vars_ in opciones.items():
        if vars_:
            secciones.append(f"**{faceta.capitalize()}**:")
            for v in vars_[:3]:
                secciones.append(f"  - {v}")

    # 5. Criterio de calidad más débil
    secciones.append("\n### Criterio de calidad más débil")
    criterio, propuesta = _criterio_calidad_debil(ficha)
    secciones.append(f"- **Criterio**: {criterio}")
    secciones.append(f"- **Propuesta**: {propuesta}")

    # Nota sobre modelo
    if not usar_modelo:
        secciones.append("\n> *Actualizado solo con hechos (sin modelo disponible).*")

    return "\n".join(secciones)


def actualizar_fichas_cambiadas(fecha: str, usar_modelo: bool = False) -> Dict[str, Any]:
    """Actualiza las fichas de los casos que cambiaron hoy."""
    casos = _casos_cambiados_hoy(fecha)
    banco_ideas = _cargar_banco_ideas()
    resultados = {"actualizadas": [], "errores": []}

    for caso in casos:
        numero = caso.get("id") or caso.get("numero")
        if not isinstance(numero, int):
            continue
        ficha = _cargar_ficha(numero)
        if not ficha:
            resultados["errores"].append(f"Ficha #{numero} no encontrada")
            continue

        # Actualizar siguiente paso si hay historial nuevo en el caso
        historial_caso = caso.get("historial", [])
        if historial_caso:
            ultimo = historial_caso[-1]
            ficha["siguiendo"] = f"Revisar: {ultimo.get('que', 'avance reciente')}"

        # Añadir entrada de actualización diaria al historial
        ficha.setdefault("historial", []).append({
            "fecha": datetime.now(timezone.utc).isoformat(),
            "que": f"Actualización diaria: {caso.get('hay', 'avance')}",
            "de": "síntesis",
            "prueba": "auto"
        })

        _guardar_ficha(numero, ficha)
        resultados["actualizadas"].append(numero)

    return resultados


def inmersion_rotativa(fecha: str, usar_modelo: bool = False) -> Optional[Dict[str, Any]]:
    """Ejecuta la inmersión rotativa: un proyecto al día, el más antiguo sin revisar."""
    casos = _cargar_expedientes()
    if not casos:
        return None

    # Cargar todas las fichas
    fichas = {}
    for caso in casos:
        numero = caso.get("id") or caso.get("numero")
        if isinstance(numero, int):
            ficha = _cargar_ficha(numero)
            if ficha:
                fichas[numero] = ficha

    numero = _proyecto_para_inmersion(casos, fichas)
    if numero is None:
        return {"mensaje": "No hay proyectos elegibles para inmersión (todos ✅ o sin ficha)"}

    ficha = fichas[numero]
    banco_ideas = _cargar_banco_ideas()

    analisis = _generar_analisis_fecha(ficha, fecha, banco_ideas, usar_modelo)

    # Añadir a la ficha
    ficha.setdefault("analisis", {})[fecha] = analisis
    ficha.setdefault("historial", []).append({
        "fecha": datetime.now(timezone.utc).isoformat(),
        "que": f"Análisis del {fecha} (inmersión rotativa)",
        "de": "inmersión",
        "prueba": "auto"
    })

    _guardar_ficha(numero, ficha)

    return {
        "numero": numero,
        "nombre": ficha.get("nombre", f"Proyecto {numero}"),
        "analisis": analisis,
        "modelo_usado": usar_modelo,
    }


def _hash_en_ficha_o_banco(texto: str, ficha: Dict[str, Any], banco_ideas: List[str]) -> bool:
    """Verifica si el hash normalizado del texto ya existe en ficha o banco."""
    h = _hash_normalizado(texto)
    for idea in banco_ideas:
        if _hash_normalizado(idea) == h:
            return True
    for hito in ficha.get("historial", []):
        if isinstance(hito, dict) and _hash_normalizado(hito.get("que", "")) == h:
            return True
    for analisis_fecha in ficha.get("analisis", {}).values():
        if _hash_normalizado(analisis_fecha) == h:
            return True
    return False


def generar_tarjeta_resumen(fecha: str, inmersion: Optional[Dict[str, Any]],
                            fichas_actualizadas: List[int], usar_modelo: bool) -> Dict[str, Any]:
    """Genera la tarjeta corta del resumen del día (CAN1130, ≤ 600 chars) con botón '📄 Ficha de #n'."""
    from canal_mensajes import _para_html, _cortar

    partes = [f"☀️ <b>Resumen del día · {_para_html(fecha)}</b>"]

    if fichas_actualizadas:
        avances = "; ".join(f"#{n} actualizada" for n in fichas_actualizadas[:3])
        partes.append(f"<b>Avanzó:</b> {_para_html(avances)}")
    else:
        partes.append("<b>Avanzó:</b> nada nuevo en tus casos desde ayer")

    if inmersion:
        n = inmersion["numero"]
        nombre = inmersion["nombre"]
        partes.append(f"<b>Inmersión:</b> 📄 <b>Ficha de #{n} · {_para_html(nombre)}</b>")
        if not usar_modelo:
            partes.append("<i>Actualizada solo con hechos (sin modelo).</i>")
    else:
        partes.append("<b>Inmersión:</b> ninguna hoy")

    partes.append("<b>Te toca decidir:</b> revisa la ficha y responde")

    texto = "\n".join(partes)
    texto = _cortar(texto, 600)

    # Botón para abrir la ficha
    boton_numero = inmersion["numero"] if inmersion else (fichas_actualizadas[0] if fichas_actualizadas else 1)
    keyboard = [[
        {"text": f"📄 Ficha de #{boton_numero}", "callback_data": f"caso:{boton_numero}:ver"}
    ]]

    return {"texto": texto, "inline_keyboard": keyboard, "parse_mode": "HTML"}


def ciclo_diario(fecha: Optional[str] = None, usar_modelo: bool = False) -> Dict[str, Any]:
    """Ejecuta el ciclo diario completo: actualiza fichas + inmersión + tarjeta."""
    if fecha is None:
        fecha = datetime.now(timezone.utc).strftime("%Y-%m-%d")

    # 1. Actualizar fichas de casos cambiados
    actualizadas = actualizar_fichas_cambiadas(fecha, usar_modelo)

    # 2. Inmersión rotativa
    inmersion = inmersion_rotativa(fecha, usar_modelo)

    # 3. Generar tarjeta para el chat
    tarjeta = generar_tarjeta_resumen(
        fecha, inmersion, actualizadas["actualizadas"], usar_modelo
    )

    return {
        "fecha": fecha,
        "fichas_actualizadas": actualizadas["actualizadas"],
        "inmersion": inmersion,
        "tarjeta": tarjeta,
        "modelo_usado": usar_modelo,
        "errores": actualizadas["errores"],
    }


if __name__ == "__main__":
    import sys
    resultado = ciclo_diario()
    print(json.dumps(resultado, ensure_ascii=False, indent=2))