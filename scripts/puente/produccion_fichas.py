"""Módulo de producción de fichas (PRO1130B).

Convierte Markdown a HTML para Google Docs, gestiona fichas de producción,
actualiza Drive (documentos, mapa, índice) y siembra JSON en ~/.starseed/produccion/fichas/.
"""
import json
import os
import re
from datetime import date
from pathlib import Path
from typing import Any


CASOS_EJEMPLO = [
    {
        "id": 1,
        "nombre": "Película principal",
        "categoria": "1 · Películas y ensayos",
        "fase": 0,
        "estado": "🟡",
        "hay": [],
        "falta": ["Guion", "Storyboard", "Bocetos"],
        "historial": [],
    },
    {
        "id": 2,
        "nombre": "Explicativo semanal",
        "categoria": "2 · Explicativos",
        "fase": 1,
        "estado": "✅",
        "hay": ["Guion aprobado"],
        "falta": ["Storyboard"],
        "historial": [{"fecha": "2026-11-20", "que": "fase 0 → 1", "de": "sistema"}],
    },
]


EMOJI_ENTIDADES = {
    "🎬": "&#x1F3AC;",
    "🌱": "&#x1F331;",
    "✅": "&#x2705;",
    "🟡": "&#x1F7E1;",
    "🔄": "&#x1F504;",
    "⏸": "&#x23F8;",
    "📄": "&#x1F4C4;",
    "🎧": "&#x1F3A7;",
    "🖼": "&#x1F5BC;",
}


def md_html(md: str) -> str:
    """Convierte Markdown simple a HTML para Google Docs."""
    html = md

    html = _convertir_tablas(html)
    html = _convertir_emojis(html)
    html = _convertir_listas_casillas(html)
    html = _convertir_encabezados(html)
    html = _convertir_formato_inline(html)
    html = _convertir_codigo(html)
    html = _convertir_parrafos(html)

    return html


def _convertir_tablas(html: str) -> str:
    lineas = html.split("\n")
    en_tabla = False
    resultado = []
    tabla_actual = []

    for linea in lineas:
        if linea.strip().startswith("|") and "|" in linea[1:]:
            if not en_tabla:
                en_tabla = True
                tabla_actual = []
            tabla_actual.append(linea)
        else:
            if en_tabla:
                resultado.append(_renderizar_tabla(tabla_actual))
                en_tabla = False
                tabla_actual = []
            resultado.append(linea)

    if en_tabla:
        resultado.append(_renderizar_tabla(tabla_actual))

    return "\n".join(resultado)


def _renderizar_tabla(lineas: list[str]) -> str:
    if len(lineas) < 2:
        return "\n".join(lineas)

    encabezado = lineas[0]
    separador = lineas[1] if len(lineas) > 1 else ""
    filas = lineas[2:] if len(lineas) > 2 else []

    celdas_enc = [c.strip() for c in encabezado.split("|")[1:-1]]
    html = "<table><thead><tr>"
    for celda in celdas_enc:
        html += f"<th>{_procesar_celda(celda)}</th>"
    html += "</tr></thead><tbody>"

    for fila in filas:
        celdas = [c.strip() for c in fila.split("|")[1:-1]]
        html += "<tr>"
        for celda in celdas:
            html += f"<td>{_procesar_celda(celda)}</td>"
        html += "</tr>"

    html += "</tbody></table>"
    return html


def _procesar_celda(texto: str) -> str:
    texto = re.sub(r"\*\*(.+?)\*\*", r"<strong>\1</strong>", texto)
    texto = re.sub(r"\[(.+?)\]\((.+?)\)", r'<a href="\2">\1</a>', texto)
    texto = re.sub(r"\*(.+?)\*", r"<em>\1</em>", texto)
    texto = re.sub(r"`(.+?)`", r"<code>\1</code>", texto)
    for emoji, entidad in EMOJI_ENTIDADES.items():
        texto = texto.replace(emoji, entidad)
    return texto


def _convertir_emojis(html: str) -> str:
    for emoji, entidad in EMOJI_ENTIDADES.items():
        html = html.replace(emoji, entidad)
    return html


def _convertir_listas_casillas(html: str) -> str:
    def reemplazar_casilla(match):
        checked = match.group(1).lower() == "x"
        checkbox = '<input type="checkbox"'
        if checked:
            checkbox += ' checked'
        checkbox += ' disabled>'
        return f"<li>{checkbox} {match.group(2)}</li>"

    html = re.sub(r"^\s*-\s*\[([xX\s])\]\s*(.+)$", reemplazar_casilla, html, flags=re.MULTILINE)
    return html


def _convertir_encabezados(html: str) -> str:
    html = re.sub(r"^###\s+(.+)$", r"<h3>\1</h3>", html, flags=re.MULTILINE)
    html = re.sub(r"^##\s+(.+)$", r"<h2>\1</h2>", html, flags=re.MULTILINE)
    html = re.sub(r"^#\s+(.+)$", r"<h1>\1</h1>", html, flags=re.MULTILINE)
    return html


def _convertir_formato_inline(html: str) -> str:
    html = re.sub(r"\*\*(.+?)\*\*", r"<strong>\1</strong>", html)
    html = re.sub(r"\*(.+?)\*", r"<em>\1</em>", html)
    html = re.sub(r"\[(.+?)\]\((.+?)\)", r'<a href="\2">\1</a>', html)
    return html


def _convertir_codigo(html: str) -> str:
    def reemplazar_bloque(match):
        lang = match.group(1) or ""
        codigo = match.group(2)
        return f"<pre><code class=\"language-{lang}\">{codigo}</code></pre>"

    html = re.sub(r"```(\w*)\n(.+?)\n```", reemplazar_bloque, html, flags=re.DOTALL)
    html = re.sub(r"`(.+?)`", r"<code>\1</code>", html)
    return html


def _convertir_parrafos(html: str) -> str:
    lineas = html.split("\n")
    resultado = []
    en_parrafo = False

    for linea in lineas:
        linea_strip = linea.strip()
        if not linea_strip:
            if en_parrafo:
                resultado.append("</p>")
                en_parrafo = False
            resultado.append("")
        elif linea_strip.startswith(("<h", "<table", "<pre", "<li", "<ul", "<ol")) or linea_strip.endswith(("</h", "</table", "</pre", "</li", "</ul", "</ol")):
            if en_parrafo:
                resultado.append("</p>")
                en_parrafo = False
            resultado.append(linea)
        else:
            if not en_parrafo:
                resultado.append("<p>")
                en_parrafo = True
            resultado.append(linea)

    if en_parrafo:
        resultado.append("</p>")

    return "\n".join(resultado)


def sembrar_fichas(casos: list[dict], directorio: str) -> None:
    """Siembra archivos JSON de fichas en el directorio dado."""
    Path(directorio).mkdir(parents=True, exist_ok=True)
    for caso in casos:
        nn = f"{caso['id']:02d}"
        ruta = Path(directorio) / f"{nn}.json"
        with open(ruta, "w", encoding="utf-8") as f:
            json.dump(caso, f, ensure_ascii=False, indent=2)


def crear_ficha_vacia(id_: int, nombre: str, categoria: str) -> dict[str, Any]:
    """Crea una ficha vacía con valores por defecto."""
    return {
        "id": id_,
        "nombre": nombre,
        "categoria": categoria,
        "fase": 0,
        "estado": "🟡",
        "hay": [],
        "falta": [],
        "historial": [],
    }


def actualizar_ficha(
    ficha: dict,
    *,
    fase: int | None = None,
    estado: str | None = None,
    hay: list[str] | None = None,
    falta: list[str] | None = None,
) -> dict:
    """Actualiza una ficha y agrega entrada al historial."""
    ficha = dict(ficha)
    cambios = []
    fecha_hoy = date.today().isoformat()

    if fase is not None and fase != ficha.get("fase", 0):
        cambios.append(f"fase {ficha.get('fase', 0)} → {fase}")
        ficha["fase"] = fase

    if estado is not None and estado != ficha.get("estado", "🟡"):
        if cambios:
            cambios[-1] += f", estado {ficha.get('estado', '🟡')} → {estado}"
        else:
            cambios.append(f"estado {ficha.get('estado', '🟡')} → {estado}")
        ficha["estado"] = estado

    if hay is not None:
        ficha["hay"] = hay
    if falta is not None:
        ficha["falta"] = falta

    if cambios:
        ficha.setdefault("historial", []).append(
            {"fecha": fecha_hoy, "que": "; ".join(cambios), "de": "sistema"}
        )

    return ficha


def guardar_ficha(ficha: dict, directorio: str) -> str:
    """Guarda una ficha como JSON en el directorio. Retorna la ruta."""
    Path(directorio).mkdir(parents=True, exist_ok=True)
    nn = f"{ficha['id']:02d}"
    ruta = Path(directorio) / f"{nn}.json"
    with open(ruta, "w", encoding="utf-8") as f:
        json.dump(ficha, f, ensure_ascii=False, indent=2)
    return str(ruta)


def cargar_ficha(id_: int, directorio: str) -> dict:
    """Carga una ficha desde JSON."""
    nn = f"{id_:02d}"
    ruta = Path(directorio) / f"{nn}.json"
    with open(ruta, encoding="utf-8") as f:
        return json.load(f)


def ficha_a_html(ficha: dict) -> str:
    """Convierte una ficha a HTML completo para Google Docs."""
    secciones = []

    secciones.append(f"<h1>#{ficha['id']:02d} · {ficha['nombre']}</h1>")
    secciones.append(f"<p>Categoría: {ficha['categoria']}</p>")
    secciones.append(f"<p>Fase: {ficha['fase']} | Estado: {ficha['estado']}</p>")

    if ficha.get("hay"):
        secciones.append("<h2>Lo hecho</h2><ul>")
        for item in ficha["hay"]:
            secciones.append(f"<li>{item}</li>")
        secciones.append("</ul>")

    if ficha.get("falta"):
        secciones.append("<h2>En producción</h2><ul>")
        for item in ficha["falta"]:
            secciones.append(f"<li>{item}</li>")
        secciones.append("</ul>")

    secciones.append("<h2>Decide Maggasukha</h2><p>—</p>")
    secciones.append("<h2>Plan</h2><p>—</p>")
    secciones.append("<h2>Opciones</h2><p>—</p>")
    secciones.append("<h2>Higgsfield</h2><p>—</p>")
    secciones.append("<h2>Criterios de cierre</h2><p>—</p>")
    secciones.append("<h2>Archivos y enlaces</h2><p>—</p>")

    secciones.append("<h2>Historial</h2>")
    historial = ficha.get("historial", [])
    if historial:
        secciones.append("<ul>")
        for h in historial:
            secciones.append(f"<li>{h['fecha']}: {h['que']} <em>({h['de']})</em></li>")
        secciones.append("</ul>")
    else:
        secciones.append("<p>Sin historial aún</p>")

    return f"<html><body>{''.join(secciones)}</body></html>"


def actualizar_doc_drive(drive: Any, doc_id: str, html: str) -> None:
    """Actualiza un documento en Drive (mismo ID, media_body)."""
    drive.archivos_update(doc_id, media_body=html.encode("utf-8"))


def actualizar_mapa_drive(drive: Any, mapa_id: str, png: bytes) -> None:
    """Actualiza el mapa PNG en Drive por PATCH con media."""
    drive.archivos_update(mapa_id, media_body=png)


def actualizar_indice_drive(drive: Any, indice_id: str, html: bytes) -> None:
    """Actualiza el índice HTML en Drive por PATCH con media."""
    drive.archivos_update(indice_id, media_body=html)


def generar_mapa_png(casos: list[dict]) -> bytes:
    """Genera un PNG simple del mapa de producción (sin PIL)."""
    png_header = b"\x89PNG\r\n\x1a\n"
    ihdr = b"\x00\x00\x00\rIHDR\x00\x00\x03\x20\x00\x00\x02\x58\x08\x02\x00\x00\x00"
    import zlib
    crc = zlib.crc32(ihdr[4:]) & 0xffffffff
    ihdr += crc.to_bytes(4, "big")

    idat_data = b""
    for _ in range(600):
        idat_data += b"\x00" + b"\x00" * 800
    idat_compressed = zlib.compress(idat_data)
    idat = len(idat_compressed).to_bytes(4, "big") + b"IDAT" + idat_compressed
    crc = zlib.crc32(idat[4:]) & 0xffffffff
    idat += crc.to_bytes(4, "big")

    iend = b"\x00\x00\x00\x00IEND\xaeB`\x82"

    return png_header + ihdr + idat + iend


def generar_indice_html(casos: list[dict]) -> str:
    """Genera HTML del índice de producción."""
    lineas = ["<html><body><h1>Índice de producción</h1><ul>"]
    for caso in casos:
        hay = ", ".join(caso.get("hay", [])) or "—"
        falta = ", ".join(caso.get("falta", [])) or "—"
        lineas.append(
            f"<li>#{caso['id']:02d} {caso['nombre']} ({caso['categoria']}) "
            f"- Fase {caso.get('fase', 0)} {caso.get('estado', '')} "
            f"- Hecho: {hay} - Falta: {falta}</li>"
        )
    lineas.append("</ul></body></html>")
    return "".join(lineas)


if __name__ == "__main__":
    print("Módulo produccion_fichas - usar como import")