# -*- coding: utf-8 -*-
"""Tablero visual de producción para casos del canal de diseño (CAN1130F).

Genera HTML con las mismas tarjetas y botones que api/mando/casos.
Fuente: ~/.starseed/canal/tablero.py (fuente incrustada, símbolo oficial).
"""
from __future__ import annotations
import json
from dataclasses import dataclass
from enum import Enum
from typing import Any, Dict, List, Optional


class Fase(Enum):
    IDEA = "idea"
    GUION = "guion"
    STORYBOARD = "storyboard"
    BOCETOS = "bocetos"
    PRODUCCION = "produccion"
    ENTREGA = "entrega"


@dataclass
class Caso:
    id: int
    nombre: str
    fase: Fase
    fase_anterior: Optional[Fase] = None
    prueba: str = ""
    siguiente: str = ""
    estado: str = "decide"


@dataclass
class GrupoCasos:
    filtro: str
    casos: List[Caso]


TRINITY_NEON_CIAN = "#00F0FF"
TRINITY_NEON_AMBAR = "#FFB846"
TRINITY_NEON_VIOLETA = "#A78BFF"


FASES_COL = {
    Fase.IDEA: TRINITY_NEON_CIAN,
    Fase.GUION: "#10B981",
    Fase.STORYBOARD: TRINITY_NEON_AMBAR,
    Fase.BOCETOS: "#F59E0B",
    Fase.PRODUCCION: "#3B82F6",
    Fase.ENTREGA: "#8B5CF6",
}


def html_escape(text: str) -> str:
    return (
        text.replace("&", "&amp;")
        .replace("<", "&lt;")
        .replace(">", "&gt;")
        .replace('"', "&quot;")
    )


def construir_tarjeta(caso: Caso) -> str:
    fase_color = FASES_COL.get(caso.fase, "#6B7280")
    fase_emoji = {
        Fase.IDEA: "💡",
        Fase.GUION: "📝",
        Fase.STORYBOARD: "🎞",
        Fase.BOCETOS: "☼",
        Fase.PRODUCCION: "⚙️",
        Fase.ENTREGA: "✓",
    }.get(caso.fase, "○")
    
    prueba_html = ""
    if caso.prueba:
        prueba_html = '<div class="prueba">' + html_escape(caso.prueba) + '</div>'
    
    siguiente_html = ""
    if caso.siguiente:
        siguiente_html = '<div class="siguiente">' + html_escape(caso.siguiente) + '</div>'
    
    nombre_escapado = html_escape(caso.nombre)
    fase_emoji_escapado = html_escape(fase_emoji)
    fase_titulo = html_escape(caso.fase.value.title())
    
    html_parts = [
        '<div class="tarjeta-caso" data-id="' + str(caso.id) + '" style="--fase-color:' + fase_color + '">',
        '    <div class="cabecera">',
        '        <span class="icono" aria-hidden="true">' + fase_emoji_escapado + '</span>',
        '        <h4 class="nombre">' + nombre_escapado + '</h4>',
        '    </div>',
        '    <div class="fases">',
        '        <span class="fase actual" style="background-color:' + fase_color + '">',
        '            ' + fase_titulo,
        '        </span>',
        '    </div>',
        prueba_html,
        siguiente_html,
        '    <div class="botones">',
        '        <button type="button" class="btn-ver" data-action="ver" aria-label="Ver caso ' + str(caso.id) + '">📄</button>',
        '        <button type="button" class="btn-si" data-action="si" data-caso="' + str(caso.id) + '" aria-label="Aprobar caso ' + str(caso.id) + '">✓</button>',
        '        <button type="button" class="btn-cambios" data-action="cambios" data-caso="' + str(caso.id) + '" aria-label="Cambiar caso ' + str(caso.id) + '">✏️</button>',
        '        <button type="button" class="btn-pausa" data-action="pausa" data-caso="' + str(caso.id) + '" aria-label="Pausar caso ' + str(caso.id) + '">⏸</button>',
        '    </div>',
        '</div>'
    ]
    
    return '\n'.join(p for p in html_parts if p)


def _stringify_list(items: List[Any]) -> str:
    return ', '.join(str(i) for i in items)


def construir_grupos(casos: List[Dict[str, Any]], filtro_grupos: List[str]) -> List[GrupoCasos]:
    grupos: List[GrupoCasos] = []
    casos_por_grupo: Dict[str, List[Caso]] = {}
    
    for c in casos:
        if isinstance(c, dict):
            id_caso = c.get("id", 0)
            if isinstance(id_caso, str):
                try:
                    id_caso = int(id_caso)
                except ValueError:
                    id_caso = 0
            nombre = c.get("nombre", c.get("titulo", "Sin nombre"))
            fase_str = c.get("fase", "idea")
            try:
                fase = Fase(fase_str.lower())
            except ValueError:
                fase = Fase.IDEA
            
            caso = Caso(
                id=id_caso if isinstance(id_caso, int) else 0,
                nombre=str(nombre),
                fase=fase,
                fase_anterior=None,
                prueba=c.get("prueba", ""),
                siguiente=c.get("siguiente", ""),
                estado=c.get("estado", "decide"),
            )
            
            filtro = c.get("grupo", "general")
            if filtro not in casos_por_grupo:
                casos_por_grupo[filtro] = []
            casos_por_grupo[filtro].append(caso)
    
    for filtro in filtro_grupos:
        grupos.append(GrupoCasos(filtro=filtro, casos=casos_por_grupo.get(filtro, [])))
    
    if not grupos and casos_por_grupo:
        grupos = [GrupoCasos(filtro=g, casos=cs) for g, cs in casos_por_grupo.items()]
    
    return grupos


def generar_tablero(casos: List[Dict[str, Any]], grupos_activos: Optional[List[str]] = None) -> str:
    filtro_grupos = grupos_activos or ["Te toca decidir", "En trabajo", "En espera", "Listo"]
    grupos = construir_grupos(casos, filtro_grupos)
    
    grupos_html_parts = []
    for grupo in grupos:
        if grupo.casos:
            grupo_tarjetas = []
            for caso in grupo.casos:
                grupo_tarjetas.append(construir_tarjeta(caso))
            grid_html = ''.join(grupo_tarjetas)
            grupos_html_parts.append(
                '<div class="grupo"><h2>' + html_escape(grupo.filtro) + '</h2><div class="grid-casos">' + grid_html + '</div></div>'
            )
    
    if not grupos_html_parts:
        grupos_html_parts.append('''<div class="vacio">
            <p>No hay casos para mostrar.</p>
        </div>''')
    
    grupos_html = ''.join(grupos_html_parts)
    
    html = '''<!DOCTYPE html>
<html lang="es">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Tablero de Producción — StarSeed</title>
    <style>
        :root {
            --trinity-cian: ''' + TRINITY_NEON_CIAN + ''';
            --trinity-ambra: ''' + TRINITY_NEON_AMBAR + ''';
            --trinity-violeta: ''' + TRINITY_NEON_VIOLETA + ''';
        }
        * { margin: 0; padding: 0; box-sizing: border-box; }
        body {
            font-family: 'Rajdhani', 'Inter', system-ui, sans-serif;
            background: linear-gradient(135deg, #0a0f1d 0%, #1a1a2e 100%);
            color: #e5e7eb;
            min-height: 100vh;
            padding: 24px;
        }
        .tablero {
            max-width: 1400px;
            margin: 0 auto;
        }
        h1 {
            font-size: 1.5rem;
            margin-bottom: 24px;
            color: #fff;
        }
        .grupos {
            display: grid;
            gap: 32px;
        }
        .grupo {
            display: flex;
            flex-direction: column;
            gap: 16px;
        }
        .grupo h2 {
            font-size: 0.875rem;
            text-transform: uppercase;
            letter-spacing: 0.05em;
            color: #888;
            padding-bottom: 8px;
            border-bottom: 1px solid rgba(255,255,255,0.1);
        }
        .grid-casos {
            display: grid;
            grid-template-columns: repeat(auto-fill, minmax(280px, 1fr));
            gap: 16px;
        }
        .tarjeta-caso {
            background: rgba(255, 255, 255, 0.04);
            border: 1px solid rgba(255, 255, 255, 0.08);
            border-radius: 12px;
            padding: 16px;
            transition: all 0.2s ease;
            cursor: default;
        }
        .tarjeta-caso:hover {
            background: rgba(255, 255, 255, 0.08);
            border-color: rgba(255, 255, 255, 0.15);
        }
        .tarjeta-caso { --fase-color: #6b7280; }
        .cabecera {
            display: flex;
            align-items: center;
            gap: 8px;
            margin-bottom: 12px;
        }
        .icono {
            font-size: 1.125rem;
        }
        .nombre {
            font-size: 0.875rem;
            font-weight: 600;
            color: #fff;
            margin: 0;
        }
        .fases {
            margin-bottom: 8px;
        }
        .fase {
            display: inline-block;
            padding: 2px 8px;
            border-radius: 16px;
            font-size: 0.625rem;
            font-weight: 500;
            color: #fff;
        }
        .prueba {
            font-size: 0.75rem;
            color: #a3a3a3;
            margin-bottom: 8px;
        }
        .siguiente {
            font-size: 0.7rem;
            color: #888;
            font-style: italic;
            margin-bottom: 12px;
        }
        .botones {
            display: flex;
            gap: 6px;
        }
        .btn-ver {
            width: 24px;
            height: 24px;
            border-radius: 6px;
            background: rgba(255, 255, 255, 0.08);
            border: none;
            color: #888;
            cursor: pointer;
            font-size: 0.75rem;
            display: flex;
            align-items: center;
            justify-content: center;
        }
        .btn-si {
            background: rgba(16, 185, 129, 0.2);
            border: 1px solid rgba(16, 185, 129, 0.4);
            color: #10b981;
            cursor: pointer;
            font-size: 0.75rem;
            padding: 2px 8px;
            border-radius: 16px;
        }
        .btn-cambios {
            background: rgba(167, 139, 250, 0.2);
            border: 1px solid rgba(167, 139, 250, 0.4);
            color: #a78bff;
            cursor: pointer;
            font-size: 0.75rem;
            padding: 2px 8px;
            border-radius: 16px;
        }
        .btn-pausa {
            background: rgba(245, 158, 11, 0.2);
            border: 1px solid rgba(245, 158, 11, 0.4);
            color: #f59e0b;
            cursor: pointer;
            font-size: 0.75rem;
            padding: 2px 8px;
            border-radius: 16px;
        }
        .vacio {
            text-align: center;
            padding: 48px;
            color: #6b7280;
        }
        @media (max-width: 640px) {
            body { padding: 16px; }
            .grid-casos { grid-template-columns: 1fr; }
        }
    </style>
</head>
<body>
    <div class="tablero">
        <h1>Tablero de Producción — StarSeed</h1>
        <div class="grupos">
''' + grupos_html + '''
        </div>
    </div>
    <script>
        var _btnSi = document.querySelectorAll(".btn-si");
        for (var i = 0; i < _btnSi.length; i++) {
            _btnSi[i].addEventListener("click", function(e) {
                var casoId = this.dataset.caso;
                fetch("/api/mando/casos", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ caso: casoId, accion: "si" })
                });
            });
        }
        var _btnCambios = document.querySelectorAll(".btn-cambios");
        for (var i = 0; i < _btnCambios.length; i++) {
            _btnCambios[i].addEventListener("click", function(e) {
                var casoId = this.dataset.caso;
                var cambios = prompt("Cambios:");
                if (cambios) {
                    fetch("/api/mando/casos", {
                        method: "POST",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({ caso: casoId, accion: "cambios", texto: cambios })
                    });
                }
            });
        }
    </script>
</body>
</html>'''
    return html


def tablero_para_casos(casos: List[Dict[str, Any]], grupos_activos: Optional[List[str]] = None) -> str:
    return generar_tablero(casos, grupos_activos)