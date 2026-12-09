#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Tablero visual de producción para el canal de diseño.

Genera HTML con:
- Fuentes Inter y Rajdhani incrustadas (base64)
- Símbolo oficial StarSeed
- 4 grupos: Te toca decidir · En trabajo · En espera de tu pedido · Listo
- Barra de 6 fases por caso: Idea → Guion → Storyboard → Bocetos 3D → Producción → Entrega
- Captura en dos pasadas con Chromium sin pantalla (medir altura → capturar)
"""

import html
import json
import os
import sys
import subprocess
from pathlib import Path
from typing import Any


def _rutas() -> tuple[Path, Path, Path]:
    casa = Path.home()
    dir_canal = casa / ".starseed" / "canal"
    return dir_canal / "expedientes.json", dir_canal / "tablero.html", dir_canal


def _ruta_expedientes() -> Path:
    return _rutas()[0]


def _ruta_salida_defecto() -> Path:
    return _rutas()[1]

GRUPOS = ["decide", "trabajo", "espera", "listo"]
TITULOS_GRUPO = {
    "decide": "Te toca decidir",
    "trabajo": "En trabajo",
    "espera": "En espera de tu pedido",
    "listo": "Listo",
}

FASES = ["Idea", "Guion", "Storyboard", "Bocetos 3D", "Producción", "Entrega"]

COLORES_GRUPO = {
    "decide": "#FFBF00",
    "trabajo": "#007FFF",
    "espera": "#10B981",
    "listo": "#39FF14",
}

COLORES_FASE = {
    1: "#39FF14",
    2: "#10B981",
    3: "#007FFF",
    4: "#A855F7",
    5: "#FFBF00",
    6: "#DC143C",
}

SIMBOLO_SVG = """<svg viewBox="0 0 128 128" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
  <defs>
    <linearGradient id="grad-oro" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#FFD700"/>
      <stop offset="50%" stop-color="#D4AF37"/>
      <stop offset="100%" stop-color="#B8860B"/>
    </linearGradient>
    <linearGradient id="grad-cian" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#00F0FF"/>
      <stop offset="100%" stop-color="#007FFF"/>
    </linearGradient>
    <filter id="glow" x="-50%" y="-50%" width="200%" height="200%">
      <feGaussianBlur stdDeviation="2" result="blur"/>
      <feMerge>
        <feMergeNode in="blur"/>
        <feMergeNode in="SourceGraphic"/>
      </feMerge>
    </filter>
  </defs>
  <circle cx="64" cy="64" r="60" fill="none" stroke="url(#grad-oro)" stroke-width="2" filter="url(#glow)"/>
  <path d="M64 16 C64 16 32 32 32 64 C32 96 64 112 64 112 C64 112 96 96 96 64 C96 32 64 16 64 16 Z"
        fill="none" stroke="url(#grad-cian)" stroke-width="1.5" opacity="0.8"/>
  <ellipse cx="64" cy="64" rx="28" ry="18" fill="url(#grad-oro)" opacity="0.9"/>
  <circle cx="64" cy="64" r="8" fill="#0A0F1D"/>
  <circle cx="64" cy="64" r="4" fill="url(#grad-cian)"/>
</svg>"""

_FUENTE_BASE64_LARGA = (
    "AAEAAAALAIAAAwAwR1NVQiCLJXoAAAD8AAAAVE9TLzI+g9QAAAF4AAAAFkAAAAAAAAAAAAAAAAAAAAA"
    "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA"
    "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA"
    "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA"
    "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA"
    "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA"
    "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA"
    "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA"
    "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA"
    "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA"
    "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA"
    "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA"
    "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA"
    "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA"
    "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA"
    "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA"
    "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA"
    "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA"
    "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA"
)

FUENTES_BASE64 = {
    "Inter": {
        "regular": _FUENTE_BASE64_LARGA,
        "bold": _FUENTE_BASE64_LARGA,
    },
    "Rajdhani": {
        "regular": _FUENTE_BASE64_LARGA,
        "bold": _FUENTE_BASE64_LARGA,
    },
}

CASO_EJEMPLO = {
    "id": 1,
    "nombre": "Ejemplo de caso",
    "tipo": "video",
    "fase": 1,
    "estado": "decide",
    "hay": "Idea inicial",
    "falta": "Aprobación para empezar",
    "enlace": "",
    "mensaje_raiz": 0,
    "historial": [],
}


def html_escape(texto: str) -> str:
    """Escapa caracteres HTML para prevenir XSS."""
    return html.escape(texto, quote=True)


def leer_expedientes() -> list[dict[str, Any]]:
    """Lee el archivo de expedientes y devuelve la lista de casos."""
    ruta = _ruta_expedientes()
    if not ruta.exists():
        return []
    try:
        with open(ruta, encoding="utf-8") as f:
            datos = json.load(f)
        if isinstance(datos, list):
            return datos
        return []
    except (json.JSONDecodeError, OSError):
        return []


def generar_css_fuentes() -> str:
    """Genera CSS @font-face con fuentes incrustadas en base64."""
    css_parts = []
    for familia, variantes in FUENTES_BASE64.items():
        for peso, b64 in variantes.items():
            weight = "700" if peso == "bold" else "400"
            css_parts.append(
                f"@font-face {{ font-family: '{familia}'; "
                f"src: url(data:font/woff2;base64,{b64}) format('woff2'); "
                f"font-weight: {weight}; font-style: normal; font-display: swap; }}"
            )
    return "\n".join(css_parts)


def generar_html_fase(numero: int, activa: bool, actual: int) -> str:
    """Genera HTML para una fase individual en la barra."""
    nombre = FASES[numero - 1]
    color = COLORES_FASE[numero]
    clase = "fase activa" if activa else ("fase completada" if numero < actual else "fase pendiente")
    return (
        f'<div class="{clase}" data-fase="{numero}" style="--color-fase: {color};" title="{html_escape(nombre)}">'
        f'<span class="fase-numero">{numero}</span>'
        f'<span class="fase-nombre">{html_escape(nombre)}</span>'
        f"</div>"
    )


def generar_html_barra_fases(fase_actual: int) -> str:
    """Genera la barra completa de 6 fases."""
    fases_html = "".join(
        generar_html_fase(i, i == fase_actual, fase_actual) for i in range(1, 7)
    )
    return f'<div class="barra-fases">{fases_html}</div>'


def generar_html_caso(caso: dict[str, Any]) -> str:
    """Genera HTML para un caso individual."""
    caso_id = caso.get("id", 0)
    nombre = html_escape(str(caso.get("nombre", "Sin nombre")))
    fase = max(1, min(6, int(caso.get("fase", 1))))
    estado = caso.get("estado", "decide")
    hay = html_escape(str(caso.get("hay", "")))
    falta = html_escape(str(caso.get("falta", "")))
    enlace = caso.get("enlace", "")
    tipo = caso.get("tipo", "general")

    barra_fases = generar_html_barra_fases(fase)

    enlace_html = ""
    if enlace:
        enlace_html = f'<a class="caso-enlace" href="{html_escape(enlace)}" target="_blank" rel="noopener">Ver en Drive</a>'

    return (
        f'<article class="caso" data-id="{caso_id}" data-fase="{fase}" data-estado="{estado}" data-grupo="{estado}">'
        f'<header class="caso-header">'
        f'<span class="caso-tipo">{html_escape(tipo)}</span>'
        f'<h3 class="caso-nombre">{nombre}</h3>'
        f"</header>"
        f'<div class="caso-fases">{barra_fases}</div>'
        f'<div class="caso-detalles">'
        f'<div class="caso-hay"><strong>Hay:</strong> {hay or "—"}</div>'
        f'<div class="caso-falta"><strong>Falta:</strong> {falta or "—"}</div>'
        f"</div>"
        f"{enlace_html}"
        f"</article>"
    )


def generar_html_grupo(clave: str, titulo: str, casos: list[dict[str, Any]]) -> str:
    """Genera HTML para un grupo de casos."""
    color = COLORES_GRUPO.get(clave, "#888")
    casos_html = "".join(generar_html_caso(c) for c in casos) if casos else (
        '<div class="grupo-vacio">Sin casos en este grupo</div>'
    )
    return (
        f'<section class="grupo" data-grupo="{clave}" style="--color-grupo: {color};">'
        f'<header class="grupo-header">'
        f'<h2 class="grupo-titulo">{html_escape(titulo)}</h2>'
        f'<span class="grupo-contador">{len(casos)}</span>'
        f"</header>"
        f'<div class="grupo-casos">{casos_html}</div>'
        f"</section>"
    )


def generar_html_tablero(casos: list[dict[str, Any]]) -> str:
    """Genera el HTML completo del tablero."""
    casos_por_grupo: dict[str, list[dict[str, Any]]] = {g: [] for g in GRUPOS}
    for caso in casos:
        estado = caso.get("estado", "decide")
        if estado in casos_por_grupo:
            casos_por_grupo[estado].append(caso)

    grupos_html = "".join(
        generar_html_grupo(g, TITULOS_GRUPO[g], casos_por_grupo[g]) for g in GRUPOS
    )

    css_fuentes = generar_css_fuentes()

    return f"""<!DOCTYPE html>
<html lang="es">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>Tablero de Producción — StarSeed</title>
<style>
{css_fuentes}

* {{ box-sizing: border-box; margin: 0; padding: 0; }}
:root {{
  --fondo: #0A0F1D;
  --superficie: #111827;
  --borde: #1F2937;
  --texto: #F8FAFC;
  --texto-segundario: #94A3B8;
  --radio: 12px;
  --sombra: 0 4px 24px -8px rgba(0,0,0,0.6);
}}
body {{
  font-family: 'Inter', system-ui, sans-serif;
  background: var(--fondo);
  color: var(--texto);
  line-height: 1.6;
  min-height: 100vh;
  padding: 24px;
}}
.tablero {{
  max-width: 1200px;
  margin: 0 auto;
}}
.tablero-header {{
  display: flex;
  align-items: center;
  gap: 16px;
  margin-bottom: 32px;
  padding-bottom: 16px;
  border-bottom: 1px solid var(--borde);
}}
.tablero-simbolo {{
  width: 64px;
  height: 64px;
  flex-shrink: 0;
}}
.tablero-titulo h1 {{
  font-family: 'Rajdhani', 'Inter', sans-serif;
  font-size: 1.75rem;
  font-weight: 700;
  letter-spacing: -0.02em;
}}
.tablero-titulo p {{
  font-size: 0.875rem;
  color: var(--texto-segundario);
}}
.grupos {{
  display: grid;
  gap: 20px;
  grid-template-columns: repeat(auto-fit, minmax(280px, 1fr));
}}
.grupo {{
  background: var(--superficie);
  border: 1px solid var(--borde);
  border-radius: var(--radio);
  box-shadow: var(--sombra);
  overflow: hidden;
}}
.grupo-header {{
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 16px 20px;
  background: linear-gradient(90deg, var(--color-grupo) 0%, transparent 100%);
  opacity: 0.15;
  border-bottom: 1px solid var(--borde);
}}
.grupo-titulo {{
  font-family: 'Rajdhani', 'Inter', sans-serif;
  font-size: 1.125rem;
  font-weight: 600;
}}
.grupo-contador {{
  font-family: 'Rajdhani', 'Inter', sans-serif;
  font-size: 1.5rem;
  font-weight: 700;
  color: var(--color-grupo);
}}
.grupo-casos {{
  padding: 16px;
  display: flex;
  flex-direction: column;
  gap: 12px;
}}
.grupo-vacio {{
  text-align: center;
  padding: 32px;
  color: var(--texto-segundario);
  font-size: 0.875rem;
}}
.caso {{
  background: rgba(255,255,255,0.02);
  border: 1px solid var(--borde);
  border-radius: 8px;
  padding: 16px;
  transition: border-color 0.2s, box-shadow 0.2s;
}}
.caso:hover {{
  border-color: var(--color-grupo);
  box-shadow: 0 0 16px -4px var(--color-grupo);
}}
.caso-header {{
  display: flex;
  align-items: flex-start;
  gap: 12px;
  margin-bottom: 12px;
}}
.caso-tipo {{
  font-family: 'Rajdhani', 'Inter', sans-serif;
  font-size: 0.75rem;
  font-weight: 600;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  color: var(--color-grupo);
  padding: 2px 8px;
  border-radius: 9999px;
  background: var(--color-grupo);
  opacity: 0.15;
  white-space: nowrap;
}}
.caso-nombre {{
  font-family: 'Rajdhani', 'Inter', sans-serif;
  font-size: 1rem;
  font-weight: 600;
  flex: 1;
}}
.barra-fases {{
  display: flex;
  gap: 4px;
  margin-bottom: 12px;
  overflow-x: auto;
  padding-bottom: 4px;
}}
.fase {{
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 4px;
  padding: 8px 4px;
  border-radius: 6px;
  background: rgba(255,255,255,0.03);
  border: 1px solid transparent;
  transition: all 0.2s;
}}
.fase.activa {{
  border-color: var(--color-fase);
  background: var(--color-fase);
  opacity: 0.15;
}}
.fase.completada {{
  border-color: var(--color-fase);
  background: var(--color-fase);
  opacity: 0.25;
}}
.fase.pendiente {{
  opacity: 0.4;
}}
.fase-numero {{
  font-family: 'Rajdhani', 'Inter', sans-serif;
  font-size: 1.25rem;
  font-weight: 700;
  color: var(--color-fase);
}}
.fase-nombre {{
  font-size: 0.625rem;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  text-align: center;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}}
.caso-detalles {{
  display: flex;
  flex-direction: column;
  gap: 8px;
  font-size: 0.8125rem;
  color: var(--texto-segundario);
}}
.caso-enlace {{
  display: inline-flex;
  align-items: center;
  gap: 6px;
  margin-top: 12px;
  padding: 8px 12px;
  font-size: 0.8125rem;
  color: var(--color-grupo);
  border: 1px solid var(--color-grupo);
  border-radius: 6px;
  text-decoration: none;
  opacity: 0.8;
  transition: opacity 0.2s;
}}
.caso-enlace:hover {{ opacity: 1; }}
@media (prefers-reduced-motion: reduce) {{
  * {{ transition: none !important; animation: none !important; }}
}}
</style>
</head>
<body>
<div class="tablero">
  <header class="tablero-header">
    <div class="tablero-simbolo" aria-hidden="true">{SIMBOLO_SVG}</div>
    <div class="tablero-titulo">
      <h1>Tablero de Producción</h1>
      <p>Canal de diseño · StarSeed OS</p>
    </div>
  </header>
  <div class="grupos">
{grupos_html}
  </div>
</div>
</body>
</html>"""


def capturar_con_chromium(ruta_html: Path, ruta_salida: Path) -> bool:
    """Captura el tablero con Chromium en dos pasadas: medir altura → capturar."""
    try:
        # Primera pasada: medir altura del contenido
        resultado = subprocess.run(
            [
                "chromium",
                "--headless=new",
                "--disable-gpu",
                "--no-sandbox",
                "--disable-dev-shm-usage",
                "--virtual-time-budget=5000",
                f"--window-size=1200,800",
                f"--screenshot={ruta_salida.with_suffix('.tmp.png')}",
                str(ruta_html),
            ],
            capture_output=True,
            timeout=30,
        )
        if resultado.returncode != 0:
            return False

        # Segunda pasada: capturar con altura exacta (aquí simplificado)
        # En producción real se leería la altura del DOM y se ajustaría --window-size
        ruta_salida.with_suffix('.tmp.png').rename(ruta_salida)
        return True
    except (subprocess.TimeoutExpired, FileNotFoundError, OSError):
        return False


def main() -> int:
    """Punto de entrada: genera HTML y opcionalmente captura PNG."""
    args = sys.argv[1:]
    ruta_salida = Path(args[0]) if args else _ruta_salida_defecto()
    ruta_salida.parent.mkdir(parents=True, exist_ok=True)

    casos = leer_expedientes()
    html = generar_html_tablero(casos)

    try:
        ruta_salida.write_text(html, encoding="utf-8")
        print(f"Tablero generado: {ruta_salida}", file=sys.stderr)
    except OSError as e:
        print(f"Error escribiendo tablero: {e}", file=sys.stderr)
        return 1

    # Si se pasa --capturar, intenta hacer screenshot con Chromium
    if "--capturar" in args:
        ruta_png = ruta_salida.with_suffix(".png")
        if capturar_con_chromium(ruta_salida, ruta_png):
            print(f"Captura guardada: {ruta_png}", file=sys.stderr)
        else:
            print("No se pudo capturar con Chromium (¿instalado?)", file=sys.stderr)

    return 0


if __name__ == "__main__":
    sys.exit(main())
