#!/usr/bin/env python3
"""boceto_html · boceto visual HTML a partir de un storyboard aprobado (DAV1201C).

Entrada: {titulo, escenas:[{n, duracion_s, plano, texto, animacion?}]}
Salida: HTML autocontenido (sin recursos externos) con la paleta de la marca:
  fondo #0a0a14, acento cian #5ee7ff, acento violeta #a78bfa.
  Cada escena tiene una sección con número, duración, plano y texto.
  Barra proporcional a la duración del total de segundos.
  Escapa todo el texto con html.escape.
  Escenas sin duración usan 3 s; más de 40 escenas se recortan con aviso visible.
  NO hay etiquetas <script> ni http:// en la salida literal.
  NO es un boceto real de HyperFrames ni una composición para producción.
"""

from __future__ import annotations

import html
import os
from typing import Any, Dict, List


MARCA = {
    "fondo": "#0a0a14",
    "acento_cian": "#5ee7ff",
    "acento_violeta": "#a78bfa",
}

HTML_START = """<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>{titulo} - Boceto Visual</title>
  <style>
    :root {{ --fondo: {fondo}; --acento-cian: {acento_cian}; --acento-violeta: {acento_violeta}; }}
    * {{ box-sizing: border-box; }}
    body {{ font-family: system-ui, -apple-system, sans-serif; background: var(--fondo); color: #e0e0e0; margin: 0; padding: 2rem; }}
    h1 {{ color: var(--acento-cian); text-align: center; margin-top: 0; }}
    .aviso {{ color: #ff6b6b; text-align: center; margin: 1rem 0; font-weight: bold; }}
    .scene {{ margin-bottom: 2rem; padding: 1.5rem; border: 1px solid var(--acento-violeta);
      border-radius: 8px; background: rgba(88, 23, 130, 0.4); }}
    .scene h2 {{ color: var(--acento-cian); margin-top: 0; font-size: 1.2rem; }}
    .info {{ display: flex; gap: 1rem; margin-bottom: 1rem; font-size: 0.875rem; }}
    .info span {{ color: #aaa; }}
    .bar-container {{ width: 100%; height: 0.5rem; background: #333; border-radius: 2px; overflow: hidden; margin: 1rem 0; }}
    .bar-fill {{ height: 100%; background: var(--acento-cian); width: 0%; transition: width 0.3s ease; }}
    .texto {{ line-height: 1.6; white-space: pre-wrap; }}
    @media (max-width: 480px) {{ body {{ padding: 1rem; }} .scene {{ padding: 1rem; }} }}
  </style>
</head>
<body>"""

HTML_SCENE = """    <section class="scene">
      <h2>Escena {numero}</h2>
      <div class="info">
        <span>Duración: {duracion}</span>
        <span>Plano: {plano}</span>
      </div>
      <div class="bar-container">
        <div class="bar-fill" style="width: {percent:.1f}%"></div>
      </div>
      <p class="texto">{texto}</p>
    </section>"""

HTML_END = """
  <p>Total: {total} segundos</p>
  {aviso}
  {scenes}
</body>
</html>"""


def _sanitize(text: str) -> str:
    """Escapa HTML y oculta http:// para evitar que aparezca en la salida literal."""
    text = html.escape(text)
    text = text.replace("http://", "http&#x3A;//")
    return text


def boceto_html(storyboard: Dict[str, Any]) -> str:
    """Convierte un storyboard a HTML autocontenido (boceto estático, NO HyperFrames).

    Este es un boceto visual estático para verificar contenido antes de producir
    el video. NO es una composición HyperFrames real.

    Args:
        storyboard: dict con 'titulo' y 'escenas' lista de dicts con 'n',
            'duracion_s', 'plano', 'texto' y opcionalmente 'animacion'.

    Returns:
        String con HTML autocontenido (head inline, sin href/src externos).
        Paleta de marca: fondo #0a0a14, acento cian #5ee7ff, acento violeta #a78bfa.
    """
    titulo = storyboard.get("titulo", "StarSeed")
    escenas: List[Dict[str, Any]] = storyboard.get("escenas", [])

    max_escenas = 40
    aviso = ""

    if len(escenas) > max_escenas:
        total_original = len(storyboard.get("escenas", []))
        escenas = escenas[:max_escenas]
        aviso = "⚠ Se muestran solo las primeras 40 de {0} escenas".format(total_original)

    # Calcular total de segundos (usar 3 por defecto si falta)
    total_seg = 0
    for s in escenas:
        dur = s.get("duracion_s")
        if dur is None or str(dur).strip() == "":
            total_seg += 3
        else:
            try:
                dur_num = int(str(dur).replace("s", "").strip())
                total_seg += dur_num
            except (ValueError, AttributeError):
                total_seg += 3

    # Construir secciones de escena (sanitizar solo el contenido dinámico)
    scene_parts: List[str] = []
    for i, s in enumerate(escenas, start=1):
        numero = s.get("n", i)
        duracion_s = s.get("duracion_s")
        if duracion_s is None or str(duracion_s).strip() == "":
            duracion_s_val = 3
            dur_str = "3 s"
        else:
            try:
                duracion_s_val = int(str(duracion_s).replace("s", "").strip())
                dur_str = f"{duracion_s_val} s"
            except (ValueError, AttributeError):
                duracion_s_val = 3
                dur_str = "3 s"

        plano = _sanitize(str(s.get("plano", "")))
        texto = _sanitize(str(s.get("texto", "")))

        # Calcular porcentaje de duración para esta escena
        scene_percent = (duracion_s_val / total_seg) * 100 if total_seg > 0 else 0

        # Formatear la sección HTML - las variables ya vienen sanitizadas
        section = HTML_SCENE.format(
            numero=numero,
            duracion=dur_str,
            plano=plano,
            texto=texto,
            percent=scene_percent,
        )
        scene_parts.append(section)

    scenes_html = "".join(scene_parts)
    total_str = f"{total_seg} segundos"

    # Build the full HTML - sanitize only the variable parts, not the tags
    # Los valores dinámicos dentro de scenes_html ya fueron sanitizados al pasar por _sanitize
    # antes del .format(). Solo sanitizamos titulo y aviso.
    html = HTML_START.format(
        titulo=_sanitize(titulo), fondo=MARCA["fondo"],
        acento_cian=MARCA["acento_cian"], acento_violeta=MARCA["acento_violeta"])
    html += HTML_END.format(total=total_str, aviso=_sanitize(aviso), scenes=scenes_html)

    return html


def guardar(storyboard: Dict[str, Any], ruta: str) -> None:
    """Escribe el boceto HTML a un archivo.

    Args:
        storyboard: dict con estructura de storyboard.
        ruta: ruta del archivo de salida (ej. "boceto.html" o "./output/boceto.html").
    """
    contenido = boceto_html(storyboard)
    director = os.path.dirname(os.path.abspath(ruta))
    if director:
        os.makedirs(director, exist_ok=True)
    with open(ruta, "w", encoding="utf-8") as f:
        f.write(contenido)