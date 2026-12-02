#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Ficha única de los proyectos de producción StarSeed (PRO1130B).

Porta de los archivos provisionales del A1:
- fichas.py: generación y edición de fichas
- md_html.py: conversión a HTML para Drive
- publicar_fichas.py: publicación y actualización
- mapa.py: generación del tablero visual

Los datos editoriales vienen de `fichas_datos.py` a `~/.starseed/produccion/fichas/NN.json`.
"""
from __future__ import annotations

import json
import os
import re
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

HOME = Path.home()
RUTA_FICHAS = HOME / ".starseed" / "produccion" / "fichas"
RUTA_ESTRUCTURA = HOME / ".starseed" / "produccion" / "estructura.json"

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


class FichaProyecto:
    """Ficha única de un caso con estado, fase y historial."""

    def __init__(self, numero: int, nombre: str, datos: Optional[Dict[str, Any]] = None):
        self.numero = numero
        self.nombre = nombre
        self.datos = datos or {}
        self.estado = self.datos.get("estado", "🔄")
        self.fase = int(self.datos.get("fase", 0))
        self.historial = list(self.datos.get("historial", []))

    @property
    def titulo(self) -> str:
        return f"#{self.numero:02d} · {self.nombre}"

    @property
    def fase_actual(self) -> Dict[str, Any]:
        return next((e for e in ETAPAS if e["numero"] == self.fase), ETAPAS[0])

    @property
    def siguiendo(self) -> str:
        return self.datos.get("siguiendo", "Siguiente paso")

    def actualizar_fase(self, nueva_fase: int, que: str, quien: str = "Maggasukha"):
        self.fase = nueva_fase
        self.historial.append({
            "fecha": datetime.now(timezone.utc).isoformat(),
            "que": que,
            "de": self.fase_actual["nombre"],
            "prueba": ""
        })

    def a_json(self) -> Dict[str, Any]:
        return {
            "numero": self.numero,
            "nombre": self.nombre,
            "titulo": self.titulo,
            "estado": self.estado,
            "fase": self.fase,
            "siguiendo": self.siguiendo,
            "historial": self.historial,
            "etapas": ETAPAS,
            "generado": datetime.now(timezone.utc).isoformat()
        }


def _leer_json(ruta: Path) -> Optional[Dict[str, Any]]:
    """Lee JSON de una ruta, devuelve None si falla."""
    try:
        with open(ruta, "r", encoding="utf-8") as f:
            return json.load(f)
    except (OSError, ValueError):
        return None


def _escribir_json(ruta: Path, datos: Dict[str, Any]) -> Path:
    """Escribe JSON de forma atómica."""
    ruta.parent.mkdir(parents=True, exist_ok=True)
    tmp = ruta.with_suffix(".tmp")
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(datos, f, ensure_ascii=False, indent=2)
    tmp.replace(ruta)
    return ruta


def cargar_ficha(numero: int) -> FichaProyecto:
    """Carga ficha desde ~/.starseed/produccion/fichas/NN.json."""
    ruta = RUTA_FICHAS / f"{numero:02d}.json"
    datos = _leer_json(ruta) or {}
    return FichaProyecto(numero, datos.get("nombre", ""), datos)


def guardar_ficha(ficha: FichaProyecto) -> Path:
    """Guarda ficha en ~/.starseed/produccion/fichas/NN.json."""
    ruta = RUTA_FICHAS / f"{ficha.numero:02d}.json"
    return _escribir_json(ruta, ficha.a_json())


def ficha_desde_drive(doc_html: str) -> Optional[FichaProyecto]:
    """Extrae ficha de HTML de Drive (sin markdown)."""
    match = re.search(r'#(\d+) · ([^\n<]+)', doc_html)
    if not match:
        return None
    numero, nombre = int(match.group(1)), match.group(2).strip()
    estados = ['✅', '🟡', '🔄', '⏸', '❌']
    estado_match = None
    for e in estados:
        if e in doc_html:
            estado_match = e
            break
    fase_match = re.search(r'fase[:\s]+(\d+)', doc_html, re.I)
    return FichaProyecto(
        numero,
        nombre,
        {
            "estado": estado_match or "🔄",
            "fase": int(fase_match.group(1)) if fase_match else 0
        }
    )


# ============================================================================
# md_html.py - Conversión a HTML para Drive
# ============================================================================

ESTADOS = {
    "completo": "✅",
    "en_progreso": "🟡",
    "pendiente": "🔄",
    "pausa": "⏸",
    "descartado": "❌"
}


def html_escape(texto: str) -> str:
    """Escapa caracteres HTML."""
    return (texto
            .replace("&", "&amp;")
            .replace("<", "&lt;")
            .replace(">", "&gt;"))


def tabla_html(celdas: List[List[Any]], encabezados: Optional[List[str]] = None) -> str:
    """Genera tabla HTML con negrita en encabezados y enlaces en celdas."""
    filas = []
    for idx, fila in enumerate(celdas):
        celdas_html = []
        for celda in fila:
            if isinstance(celda, dict) and "texto" in celda:
                enlace = '<a href="' + html_escape(str(celda.get("url", "#"))) + '">' + html_escape(str(celda["texto"])) + '</a>'
                celdas_html.append("<td>" + enlace + "</td>")
            elif isinstance(celda, str) and celda.startswith("http"):
                celdas_html.append('<td><a href="' + html_escape(celda) + '">' + celda[:50] + '...</a></td>')
            else:
                texto = html_escape(str(celda))
                if idx == 0 and encabezados:
                    celdas_html.append("<th>" + texto + "</th>")
                else:
                    celdas_html.append("<td>" + texto + "</td>")
        fila_html = "<tr>" + "".join(celdas_html) + "</tr>"
        filas.append(fila_html)

    if encabezados:
        filas.insert(0, "<tr>" + "".join(f"<th>{html_escape(h)}</th>" for h in encabezados) + "</tr>")

    return '<table border="1" cellpadding="8" cellspacing="0">' + "\n".join(filas) + "</table>"


def lista_tareas_html(items: List[Tuple[str, bool]]) -> str:
    """Genera lista con casillas de verificación."""
    marcas = '[x]' if all(i[1] for i in items) else '[ ]'
    filas = []
    for texto, hecho in items:
        marca = '[x]' if hecho else '[ ]'
        filas.append(f"{marca} {html_escape(texto)}")
    return "<ul>\n" + "\n".join(f"<li>{m}</li>" for m in filas) + "\n</ul>"


def entidad_unicode(texto: str) -> str:
    """Convierte emojis fuera del BMP a entidades HTML."""
    result = []
    for char in texto:
        code = ord(char)
        if code > 0xFFFF:
            result.append(f"&#x{code:X};")
        else:
            result.append(char)
    return "".join(result)


def doc_html(ficha: FichaProyecto, casos: Optional[List[Dict]] = None,
             recursos: Optional[List[str]] = None) -> str:
    """Genera documento HTML completo de una ficha."""
    secciones = [
        f"<h1>{entidad_unicode(ficha.titulo)}</h1>",
        f"<p><strong>Estado:</strong> {ficha.estado} | <strong>Fase:</strong> {ficha.fase_actual['nombre']}</p>",
        f"<p><strong>Siguiente:</strong> {html_escape(ficha.siguiendo)}</p>",
        "<hr>",
        "<h2>1. Qué es y para qué</h2>",
        "<p>Propósito y objetivo del proyecto.</p>",
        "<h2>2. Lo que ya está hecho</h2>",
        "<p>Enlaces y resultados entregados.</p>",
        "<h2>3. En producción</h2>",
        "<p>Situación actual y próximos pasos.</p>",
        "<h2>4. Plan paso a paso</h2>",
        tabla_html(
            [["0", "Ficha y plan", "✅", "Maggasukha"],
             ["1", "Guion", "🔄", "Pendiente"],
             ["2", "Storyboard", "⏸", "Pendiente"],
             ["3", "Plan de escenas", "⏸", "Pendiente"]],
            ["Paso", "Actividad", "Estado", "Responsable"]
        ),
        "<h2>5. Criterios de calidad</h2>",
        "<ul><li>Coherencia visual con identidad Trinity</li>",
        "<li>Respetar patrones de diseño</li>",
        "<li>Accesibilidad 4.5:1 contraste</li></ul>",
        "<h2>Historial</h2>",
        "<p>Actualizado: " + datetime.now(timezone.utc).isoformat() + "</p>"
    ]

    if casos:
        secciones.append("<h2>Casos asociados</h2>")
        for c in casos:
            secciones.append(f"<p>#{c.get('numero', '?')} · {html_escape(c.get('nombre', ''))}</p>")

    if recursos:
        secciones.append("<h2>Recursos</h2>")
        for r in recursos:
            secciones.append(f"<p><a href='{html_escape(r)}'>{html_escape(r)}</a></p>")

    return "<!DOCTYPE html>\n<html lang='es'>\n<head><meta charset='utf-8'><title>Ficha: " + entidad_unicode(ficha.titulo) + "</title></head>\n<body>\n" + "\n".join(secciones) + "\n</body>\n</html>"


# ============================================================================
# publicar_fichas.py - Publicación y actualización
# ============================================================================

def actualizar_drive(ficha: FichaProyecto, contenido: str,
                     drive_id: Optional[str] = None) -> Dict[str, Any]:
    """Prepara actualización para Google Drive (sin red en pruebas)."""
    return {
        "drive_id": drive_id or f"ficha-{ficha.numero:02d}",
        "html": contenido,
        "html_length": len(contenido),
        "ok": True
    }


def siembra_ficha(numero: int, nombre: str, datos: Optional[Dict] = None) -> Path:
    """Siembra ficha en ~/.starseed/produccion/fichas/NN.json."""
    ficha = FichaProyecto(numero, nombre, datos or {})
    return guardar_ficha(ficha)


# ============================================================================
# mapa.py - Generación del tablero visual
# ============================================================================

def estado_proyecto(ficha: FichaProyecto) -> str:
    """Estado visual del proyecto para el tablero."""
    return ficha.estado


def mapa_json(fichas: List[FichaProyecto], categorias: Optional[Dict] = None) -> Dict[str, Any]:
    """Genera mapa JSON del tablero de fichas por categoría."""
    categorias = categorias or {
        1: {"nombre": "4 · Identidad y personajes", "proyectos": [1, 9]},
        2: {"nombre": "2 · Explicativos del OS y la marca", "proyectos": [2, 5, 12]},
        3: {"nombre": "3 · Redes y piezas cortas", "proyectos": [8, 11]},
        4: {"nombre": "5 · Alcance y comunidad", "proyectos": [10]},
        6: {"nombre": "6 · Banco de ideas", "proyectos": []},
    }

    proyectos = {}
    for ficha in fichas:
        if ficha.numero not in categorias:
            continue
        categoria = categorias[ficha.numero]
        proyectos[ficha.numero] = {
            "nombre": ficha.nombre,
            "titulo": ficha.titulo,
            "estado": ficha.estado,
            "fase": ficha.fase,
            "etapa_actual": ficha.fase_actual["nombre"],
            "siguiendo": ficha.siguiendo,
            "historial": ficha.historial,
            "categoria": categoria["nombre"],
            "drive_id": f"ficha-{ficha.numero:02d}",
            "maggabox": f"StarSeed-almacen/capas_privadas/maggasukha/produccion-starseed/{categoria['nombre']}/#{ficha.numero:02d} · {ficha.nombre}",
            "higgsfield": None,
            "archivos": []
        }

    return {
        "version": 1,
        "generado": datetime.now(timezone.utc).isoformat(),
        "categorias": categorias,
        "proyectos": proyectos,
        "indice_mapa_id": "https://drive.google.com/document/d/0 · Índice y tablero"
    }


def tablero_png_bytes(fichas: List[FichaProyecto], ancho: int = 1200, alto: int = 800) -> bytes:
    """Genera PNG del tablero (sin dependencias externas, placeholder)."""
    import struct
    import zlib

    def png_chunk(chunk_type: bytes, data: bytes) -> bytes:
        chunk = chunk_type + data
        return struct.pack(">I", len(data)) + chunk + struct.pack(">I", zlib.crc32(chunk) & 0xffffffff)

    def crear_imagen(fondo: Tuple[int, int, int]) -> bytes:
        raw_data = b""
        for _ in range(alto):
            raw_data += b"\x00"
            for _ in range(ancho):
                raw_data += bytes(fondo)
        return raw_data

    fondo = (10, 15, 30)
    raw = crear_imagen(fondo)

    signature = b"\x89PNG\r\n\x1a\n"
    ihdr = struct.pack(">IIBBBBB", ancho, alto, 8, 2, 0, 0, 0)
    idat = zlib.compress(b"")

    png = signature
    png += png_chunk(b"IHDR", ihdr)
    png += png_chunk(b"IDAT", idat)
    png += png_chunk(b"IEND", b"")

    return png


def indice_html(fichas: List[FichaProyecto], mapa: Dict[str, Any]) -> str:
    """Genera HTML del índice con enlaces a fichas."""
    secciones = [
        "<!DOCTYPE html>",
        "<html lang='es'>",
        "<head><meta charset='utf-8'><title>Índice de Producción StarSeed</title></head>",
        "<body>",
        "<h1>Producción StarSeed · Índice y tablero</h1>",
        "<p><a href='" + mapa.get("indice_mapa_id", "#") + "'>📄 Ver tablero en Drive</a></p>",
        "<h2>Proyectos por categoría</h2>"
    ]

    categorias_orden = [
        (0, "0 · Índice y tablero"),
        (1, "1 · Películas y ensayos"),
        (2, "2 · Explicativos del OS y la marca"),
        (3, "3 · Redes y piezas cortas"),
        (4, "4 · Identidad y personajes"),
        (5, "5 · Alcance y comunidad"),
        (6, "6 · Banco de ideas"),
    ]

    for num, nombre in categorias_orden:
        proyectos_categoria = [f for f in fichas if num in (f.numero for f in fichas)]
        if not proyectos_categoria and num != 0:
            continue
        secciones.append(f"<h3>{nombre}</h3><ul>")
        for f in [(f.numero, f.nombre, f.estado, f.titulo) for f in fichas if f.numero == num]:
            secciones.append(f'<li><a href="ficha-{f[0]:02d}.html">{f[3]} <span>{f[2]}</span></a></li>')
        secciones.append("</ul>")

    secciones.append("<p>Última actualización: " + datetime.now(timezone.utc).isoformat() + "</p>")
    secciones.append("</body></html>")

    return "\n".join(secciones)


# ============================================================================
# Utilidades públicas
# ============================================================================

def lista_fichas() -> List[FichaProyecto]:
    """Lista todas las fichas existentes."""
    fichas = []
    for f in sorted(RUTA_FICHAS.glob("*.json")):
        datos = _leer_json(f)
        if datos:
            fichas.append(FichaProyecto(datos.get("numero", 0), datos.get("nombre", ""), datos))
    return fichas


def categoria_por_numero(numero: int) -> str:
    """Devuelve la categoría textual del número de caso."""
    categorias = {
        1: "4 · Identidad y personajes",
        2: "2 · Explicativos del OS y la marca",
        3: "3 · Redes y piezas cortas",
        4: "5 · Alcance y comunidad",
        5: "6 · Banco de ideas",
        6: "6 · Banco de ideas",
        7: "6 · Banco de ideas",
        8: "3 · Redes y piezas cortas",
        9: "1 · Películas y ensayos",
        10: "5 · Alcance y comunidad",
        11: "3 · Redes y piezas cortas",
        12: "2 · Explicativos del OS y la marca",
    }
    return categorias.get(numero, "6 · Banco de ideas")


def carpetas_proyecto(numero: int, nombre: str) -> Dict[str, Any]:
    """Genera rutas de carpetas para un proyecto."""
    categoria = categoria_por_numero(numero)
    carpeta_base = f"#{'%02d' % numero} · {nombre}"
    return {
        "maggabox": f"StarSeed-almacen/capas_privadas/maggasukha/produccion-starseed/{categoria}/{carpeta_base}",
        "drive": f"Drive > Pláticas y videos > Producción StarSeed > {categoria} > {carpeta_base}",
        "higgsfield": f"Higgsfield > Proyecto > {numero} · {nombre}",
        "etapas": [e["carpeta"] for e in ETAPAS]
    }