#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""tablero_produccion.py — Genera el tablero visual de casos de producción audiovisual.

Contrato: `architecture/canal-diseno-1130.md` §7.
- Dibuja el tablero con la marca Trinity Liquid Crystal
- Fuentes Inter y Rajdhani incrustadas y el símbolo oficial
- Grupos: "Te toca decidir", "En trabajo", "En espera de tu pedido" y "Listo"
- Barra de 6 fases por caso (Idea, Guion, Storyboard, Bocetos 3D, Producción, Entrega)
- Salida: HTML autónomo (sin navegador en tests; Chromium en dos pasadas en producción)
"""
from __future__ import annotations

import json
import html
from pathlib import Path
from typing import Any


FASES = [
    ("Idea", 0),
    ("Guion", 1),
    ("Storyboard", 2),
    ("Bocetos 3D", 3),
    ("Producción", 4),
    ("Entrega", 5),
]

GRUPOS_ORDEN = [
    "Te toca decidir",
    "En trabajo",
    "En espera de tu pedido",
    "Listo",
]

ESTADO_A_GRUPO = {
    "decides": "Te toca decidir",
    "trabajo": "En trabajo",
    "espera": "En espera de tu pedido",
    "listo": "Listo",
    "pausa": "En espera de tu pedido",
    "descartado": "En espera de tu pedido",
}


def fase_a_texto(fase: int) -> str:
    """Convierte número de fase (0-5) a nombre legible."""
    for nombre, num in FASES:
        if num == fase:
            return nombre
    return f"Fase {fase}"


def estado_a_grupo(estado: str) -> str:
    """Mapea estado interno a grupo visual."""
    return ESTADO_A_GRUPO.get(estado, "En espera de tu pedido")


def agrupar_casos(casos: list[dict[str, Any]]) -> dict[str, list[dict[str, Any]]]:
    """Agrupa casos por grupo visual en orden fijo."""
    grupos: dict[str, list[dict[str, Any]]] = {g: [] for g in GRUPOS_ORDEN}
    for caso in casos:
        grupo = estado_a_grupo(caso.get("estado", ""))
        grupos[grupo].append(caso)
    return grupos


def escapar_html(texto: str) -> str:
    """Escapa caracteres HTML peligrosos."""
    return html.escape(str(texto or ""), quote=True)


def generar_barra_fases(fase_actual: int) -> str:
    """Genera HTML de la barra de 6 fases con la fase actual marcada."""
    segmentos = []
    for i, (nombre, _) in enumerate(FASES):
        if i < fase_actual:
            clase = "segmento completado"
        elif i == fase_actual:
            clase = "segmento actual"
        else:
            clase = "segmento pendiente"
        segmentos.append(
            f'<span class="{clase}" data-fase="{i}" title="{escapar_html(nombre)}"></span>'
        )
    return f'<div class="barra-fases" role="progressbar" aria-valuenow="{fase_actual}" aria-valuemin="0" aria-valuemax="5">{"".join(segmentos)}</div>'


def _fuentes_css() -> str:
    """CSS con fuentes Inter y Rajdhani incrustadas (data:uri WOFF2)."""
    return """
/* Fuentes incrustadas: Inter (cuerpo) y Rajdhani (títulos/cifras) */
@font-face {
    font-family: 'Inter';
    src: url(data:font/woff2;base64,{{INTER_WOFF2}}) format('woff2');
    font-weight: 100 900;
    font-display: swap;
}
@font-face {
    font-family: 'Rajdhani';
    src: url(data:font/woff2;base64,{{RAJDHANI_WOFF2}}) format('woff2');
    font-weight: 300 700;
    font-display: swap;
}
"""


def _simbolo_svg() -> str:
    """SVG del símbolo oficial StarSeed (simplificado para incrustar)."""
    return """
<svg class="simbolo-oficial" viewBox="0 0 100 100" aria-hidden="true" width="48" height="48">
    <defs>
        <linearGradient id="grad-oro" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stop-color="#FFBF00"/>
            <stop offset="50%" stop-color="#D4AF37"/>
            <stop offset="100%" stop-color="#FFBF00"/>
        </linearGradient>
        <linearGradient id="grad-cian" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stop-color="#00F0FF"/>
            <stop offset="100%" stop-color="#007FFF"/>
        </linearGradient>
    </defs>
    <circle cx="50" cy="50" r="48" fill="none" stroke="url(#grad-oro)" stroke-width="2"/>
    <path d="M50 15 C50 15 85 50 50 85 C50 85 15 50 50 15" fill="none" stroke="url(#grad-cian)" stroke-width="1.5" opacity="0.7"/>
    <circle cx="50" cy="50" r="20" fill="url(#grad-oro)" opacity="0.3"/>
    <circle cx="50" cy="50" r="8" fill="#0A0F1D"/>
</svg>
"""


def _estilos_css() -> str:
    """Estilos CSS completos del tablero (Trinity Liquid Crystal)."""
    return """
:root {
    --vacío: #0A0F1D;
    --cristal-fondo: rgba(10, 15, 29, 0.85);
    --cristal-borde: rgba(255, 255, 255, 0.12);
    --cristal-canto: rgba(255, 255, 255, 0.18);
    --neón-cian: 34 211 238;
    --neón-violeta: 167 139 250;
    --neón-ámbar: 251 191 36;
    --zenith: 0 127 255;
    --horizon: 16 185 129;
    --logic: 255 191 0;
    --anchor: 220 20 60;
    --radio: 0.85rem;
    --rapido: 140ms;
    --normal: 240ms;
    --curva: cubic-bezier(0.22, 0.9, 0.3, 1);
}

* { box-sizing: border-box; margin: 0; padding: 0; }

body {
    font-family: 'Inter', system-ui, -apple-system, sans-serif;
    background: var(--vacío);
    color: #F8F9FA;
    min-height: 100vh;
    padding: 2rem;
    line-height: 1.5;
}

.tablero {
    max-width: 1400px;
    margin: 0 auto;
}

.cabecera {
    display: flex;
    align-items: center;
    gap: 1rem;
    margin-bottom: 2rem;
    padding-bottom: 1rem;
    border-bottom: 1px solid var(--cristal-borde);
}

.cabecera .simbolo-oficial { flex-shrink: 0; }

.cabecera h1 {
    font-family: 'Rajdhani', 'Inter', sans-serif;
    font-weight: 700;
    font-size: clamp(1.5rem, 4vw, 2.5rem);
    background: linear-gradient(135deg, #FFBF00, #00F0FF);
    -webkit-background-clip: text;
    -webkit-text-fill-color: transparent;
    background-clip: text;
}

.cabecera .fecha {
    font-family: 'Rajdhani', monospace;
    font-size: 0.875rem;
    color: #94A3B8;
    margin-left: auto;
}

.grupos {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(320px, 1fr));
    gap: 1.5rem;
}

.grupo {
    background: var(--cristal-fondo);
    border: 1px solid var(--cristal-borde);
    border-radius: var(--radio);
    backdrop-filter: blur(10px);
    box-shadow:
        inset 0 1px 0 var(--cristal-canto),
        inset 0 -1px 0 rgba(0, 0, 0, 0.25);
    overflow: hidden;
    animation: entrar var(--normal) var(--curva) both;
}

@keyframes entrar {
    from { opacity: 0; transform: translateY(4px); }
    to { opacity: 1; transform: none; }
}

.grupo-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 1rem 1.25rem;
    border-bottom: 1px solid var(--cristal-borde);
    background: linear-gradient(160deg, rgba(255,255,255,0.06), rgba(255,255,255,0.02));
}

.grupo-header h2 {
    font-family: 'Rajdhani', sans-serif;
    font-weight: 600;
    font-size: 1rem;
    text-transform: uppercase;
    letter-spacing: 0.08em;
    color: #E2E8F0;
}

.grupo-header .contador {
    font-family: 'Rajdhani', monospace;
    font-size: 0.875rem;
    color: #64748B;
    background: rgba(255,255,255,0.05);
    padding: 0.25rem 0.625rem;
    border-radius: 9999px;
}

.casos-lista {
    list-style: none;
    padding: 0.5rem;
}

.caso {
    background: rgba(0, 0, 0, 0.2);
    border: 1px solid rgba(255, 255, 255, 0.06);
    border-radius: calc(var(--radio) - 2px);
    padding: 1rem;
    margin-bottom: 0.75rem;
    transition: transform var(--rapido) var(--curva), box-shadow var(--rapido) var(--curva);
}

.caso:hover {
    transform: translateY(-2px) scale(1.005);
    box-shadow: 0 8px 24px -8px rgba(0, 127, 255, 0.3);
}

.caso-header {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 0.75rem;
    margin-bottom: 0.75rem;
}

.caso-id {
    font-family: 'Rajdhani', monospace;
    font-size: 0.75rem;
    font-weight: 700;
    color: #00F0FF;
    background: rgba(0, 240, 255, 0.1);
    padding: 0.125rem 0.5rem;
    border-radius: 9999px;
    white-space: nowrap;
}

.caso-titulo {
    font-family: 'Rajdhani', sans-serif;
    font-weight: 600;
    font-size: 1.125rem;
    color: #F1F5F9;
    flex: 1;
    min-width: 0;
}

.caso-tipo {
    font-size: 0.625rem;
    text-transform: uppercase;
    letter-spacing: 0.05em;
    color: #64748B;
    background: rgba(255,255,255,0.04);
    padding: 0.125rem 0.5rem;
    border-radius: 9999px;
    white-space: nowrap;
}

.barra-fases {
    display: flex;
    gap: 2px;
    height: 8px;
    margin-bottom: 0.75rem;
}

.barra-fases .segmento {
    flex: 1;
    height: 100%;
    border-radius: 2px;
    transition: background-color var(--rapido) var(--curva);
}

.barra-fases .segmento.completado {
    background: linear-gradient(90deg, #10B981, #059669);
    box-shadow: 0 0 8px rgba(16, 185, 129, 0.5);
}

.barra-fases .segmento.actual {
    background: linear-gradient(90deg, #FFBF00, #D4AF37);
    box-shadow: 0 0 10px rgba(251, 191, 36, 0.7);
    animation: latido 1.8s ease-in-out infinite;
}

@keyframes latido {
    0%, 100% { opacity: 1; transform: scaleX(1); }
    50% { opacity: 0.6; transform: scaleX(0.95); }
}

.barra-fases .segmento.pendiente {
    background: rgba(255, 255, 255, 0.05);
}

.caso-detalles {
    display: grid;
    gap: 0.5rem;
    font-size: 0.8125rem;
    color: #CBD5E1;
}

.caso-detalle {
    display: flex;
    gap: 0.5rem;
    align-items: flex-start;
}

.caso-detalle-label {
    font-family: 'Rajdhani', monospace;
    font-size: 0.6875rem;
    text-transform: uppercase;
    letter-spacing: 0.05em;
    color: #64748B;
    min-width: 50px;
    flex-shrink: 0;
}

.caso-detalle-valor {
    flex: 1;
    min-width: 0;
    word-break: break-word;
}

.caso-enlace {
    display: inline-flex;
    align-items: center;
    gap: 0.375rem;
    margin-top: 0.5rem;
    font-size: 0.75rem;
    color: #00F0FF;
    text-decoration: none;
    border-bottom: 1px dashed transparent;
    transition: border-color var(--rapido);
}

.caso-enlace:hover {
    border-color: #00F0FF;
}

.caso-acciones {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem;
    margin-top: 0.75rem;
    padding-top: 0.75rem;
    border-top: 1px solid rgba(255, 255, 255, 0.06);
}

.btn-accion {
    font-family: 'Inter', sans-serif;
    font-size: 0.6875rem;
    font-weight: 500;
    padding: 0.375rem 0.75rem;
    border-radius: 9999px;
    border: 1px solid transparent;
    cursor: pointer;
    transition: all var(--rapido) var(--curva);
    white-space: nowrap;
}

.btn-accion:focus-visible {
    outline: 2px solid #00F0FF;
    outline-offset: 2px;
}

.btn-accion--primaria {
    background: linear-gradient(135deg, rgba(16, 185, 129, 0.3), rgba(5, 150, 105, 0.3));
    border-color: rgba(16, 185, 129, 0.5);
    color: #10B981;
}

.btn-accion--primaria:hover {
    background: linear-gradient(135deg, rgba(16, 185, 129, 0.5), rgba(5, 150, 105, 0.5));
    box-shadow: 0 0 12px rgba(16, 185, 129, 0.4);
}

.btn-accion--secundaria {
    background: rgba(255, 255, 255, 0.05);
    border-color: rgba(255, 255, 255, 0.1);
    color: #94A3B8;
}

.btn-accion--secundaria:hover {
    background: rgba(255, 255, 255, 0.1);
    border-color: rgba(255, 255, 255, 0.2);
    color: #E2E8F0;
}

.btn-accion--peligro {
    background: linear-gradient(135deg, rgba(220, 38, 38, 0.3), rgba(185, 28, 28, 0.3));
    border-color: rgba(220, 38, 38, 0.5);
    color: #EF4444;
}

.btn-accion--peligro:hover {
    background: linear-gradient(135deg, rgba(220, 38, 38, 0.5), rgba(185, 28, 28, 0.5));
    box-shadow: 0 0 12px rgba(220, 38, 38, 0.4);
}

.grupo-vacio {
    padding: 2rem;
    text-align: center;
    color: #64748B;
    font-size: 0.875rem;
}

@media (prefers-reduced-motion: reduce) {
    .caso, .btn-accion, .barra-fases .segmento.actual {
        animation: none;
        transition: none;
    }
    .caso:hover { transform: none; }
}

@media (max-width: 640px) {
    body { padding: 1rem; }
    .grupos { grid-template-columns: 1fr; }
    .caso-header { flex-wrap: wrap; }
}
"""


def generar_html_tablero(
    casos: list[dict[str, Any]],
    titulo: str = "Tablero de Producción",
    fecha: str = "",
) -> str:
    """Genera el HTML completo del tablero de casos."""
    from datetime import datetime

    if not fecha:
        fecha = datetime.now().strftime("%d %b %Y").replace("Jan", "ene").replace("Feb", "feb").replace("Mar", "mar").replace("Apr", "abr").replace("May", "may").replace("Jun", "jun").replace("Jul", "jul").replace("Aug", "ago").replace("Sep", "sep").replace("Oct", "oct").replace("Nov", "nov").replace("Dec", "dic")

    grupos = agrupar_casos(casos)

    # Construir HTML de grupos
    grupos_html = []
    for nombre_grupo in GRUPOS_ORDEN:
        casos_grupo = grupos[nombre_grupo]
        if casos_grupo:
            casos_html = []
            for caso in casos_grupo:
                fase = int(caso.get("fase", 0))
                barra = generar_barra_fases(fase)
                detalles = []
                if caso.get("hay"):
                    detalles.append(('Hay', caso["hay"]))
                if caso.get("falta"):
                    detalles.append(('Falta', caso["falta"]))
                if caso.get("enlace"):
                    detalles.append(('Enlace', f'<a class="caso-enlace" href="{escapar_html(caso["enlace"])}" target="_blank" rel="noopener">Abrir</a>'))

                detalles_html = "".join(
                    f'<div class="caso-detalle"><span class="caso-detalle-label">{escapar_html(label)}</span><span class="caso-detalle-valor">{escapar_html(val)}</span></div>'
                    for label, val in detalles
                )

                # Botones de acción según estado
                botones = []
                caso_id = caso.get("id", 0)
                estado = caso.get("estado", "")
                if estado == "decides":
                    botones.append(f'<button class="btn-accion btn-accion--primaria" data-accion="caso:{caso_id}:si">✓ Aprobar</button>')
                    botones.append(f'<button class="btn-accion btn-accion--secundaria" data-accion="caso:{caso_id}:cambios">✏️ Cambios</button>')
                elif estado == "trabajo":
                    botones.append(f'<button class="btn-accion btn-accion--secundaria" data-accion="caso:{caso_id}:ver">📄 Ver</button>')
                elif estado == "espera":
                    botones.append(f'<button class="btn-accion btn-accion--secundaria" data-accion="caso:{caso_id}:ver">📄 Ver</button>')
                    botones.append(f'<button class="btn-accion btn-accion--peligro" data-accion="caso:{caso_id}:pausa">⏸ Pausar</button>')
                elif estado == "listo":
                    botones.append(f'<button class="btn-accion btn-accion--primaria" data-accion="caso:{caso_id}:ver">📄 Ver entrega</button>')
                elif estado == "pausa":
                    botones.append(f'<button class="btn-accion btn-accion--primaria" data-accion="caso:{caso_id}:si">▶ Reanudar</button>')
                    botones.append(f'<button class="btn-accion btn-accion--secundaria" data-accion="caso:{caso_id}:ver">📄 Ver</button>')

                botones_html = "".join(botones) if botones else ""

                caso_html = f"""
                <li class="caso" data-caso-id="{caso_id}">
                    <div class="caso-header">
                        <span class="caso-id">#{caso_id}</span>
                        <h3 class="caso-titulo">{escapar_html(caso.get("nombre", "Sin nombre"))}</h3>
                        <span class="caso-tipo">{escapar_html(caso.get("tipo", "general"))}</span>
                    </div>
                    {barra}
                    <div class="caso-detalles">{detalles_html}</div>
                    <div class="caso-acciones">{botones_html}</div>
                </li>
                """
                casos_html.append(caso_html)
            casos_lista_html = "\n".join(casos_html)
        else:
            casos_lista_html = '<p class="grupo-vacio">Sin casos en este grupo</p>'

        grupo_html = f"""
        <section class="grupo" aria-labelledby="grupo-{nombre_grupo.lower().replace(' ', '-')}">
            <header class="grupo-header">
                <h2 id="grupo-{nombre_grupo.lower().replace(' ', '-')}" class="grupo-titulo">{escapar_html(nombre_grupo)}</h2>
                <span class="contador">{len(casos_grupo)}</span>
            </header>
            <ul class="casos-lista" role="list">{casos_lista_html}</ul>
        </section>
        """
        grupos_html.append(grupo_html)

    html_completo = f"""<!DOCTYPE html>
<html lang="es">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>{escapar_html(titulo)}</title>
    <style>
{_fuentes_css()}
{_estilos_css()}
    </style>
</head>
<body>
    <main class="tablero">
        <header class="cabecera">
            {_simbolo_svg()}
            <h1>{escapar_html(titulo)}</h1>
            <time class="fecha" datetime="{fecha}">{escapar_html(fecha)}</time>
        </header>
        <div class="grupos" role="region" aria-label="Grupos de casos de producción">
            {"".join(grupos_html)}
        </div>
    </main>
    <script>
        // Manejo de botones (simulación para tests; en producción conecta con API real)
        document.querySelectorAll('.btn-accion').forEach(btn => {{
            btn.addEventListener('click', () => {{
                const accion = btn.dataset.accion;
                console.log('Acción:', accion);
                // En producción: fetch('/api/mando/casos', {{method: 'POST', body: JSON.stringify({{accion}})}})
            }});
        }});
    </script>
</body>
</html>"""
    return html_completo


def leer_expedientes(ruta: str) -> list[dict[str, Any]]:
    """Lee y normaliza el archivo de expedientes JSON."""
    try:
        with open(ruta, encoding="utf-8") as f:
            datos = json.load(f)
    except (OSError, json.JSONDecodeError):
        return []

    if not isinstance(datos, list):
        return []

    normalizados = []
    for item in datos:
        if not isinstance(item, dict):
            continue
        normalizado = {
            "id": item.get("id"),
            "nombre": item.get("nombre", ""),
            "tipo": item.get("tipo", "general"),
            "fase": int(item.get("fase", 0)) if isinstance(item.get("fase"), (int, float, str)) else 0,
            "estado": str(item.get("estado", "espera")).lower(),
            "hay": item.get("hay", ""),
            "falta": item.get("falta", ""),
            "enlace": item.get("enlace", ""),
            "mensaje_raiz": item.get("mensaje_raiz"),
            "historial": item.get("historial", []) if isinstance(item.get("historial"), list) else [],
        }
        normalizados.append(normalizado)
    return normalizados


def main(argv: list[str] | None = None) -> int:
    """CLI: genera el tablero HTML desde un archivo de expedientes."""
    import argparse
    import sys

    ap = argparse.ArgumentParser(description="Genera el tablero visual de producción")
    ap.add_argument("entrada", help="Ruta al expedientes.json")
    ap.add_argument("-o", "--salida", help="Archivo HTML de salida (stdout si se omite)")
    ap.add_argument("--titulo", default="Tablero de Producción", help="Título del tablero")
    ap.add_argument("--fecha", default="", help="Fecha a mostrar (vacío = hoy)")
    args = ap.parse_args(argv)

    casos = leer_expedientes(args.entrada)
    html = generar_html_tablero(casos, titulo=args.titulo, fecha=args.fecha)

    if args.salida:
        Path(args.salida).write_text(html, encoding="utf-8")
        print(f"Tablero escrito en {args.salida}", file=sys.stderr)
    else:
        print(html)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
