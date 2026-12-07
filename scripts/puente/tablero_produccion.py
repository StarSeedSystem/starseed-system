#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Tablero visual de producción StarSeed (CAN1130F).

Porta el `tablero.py` provisional del A1 al repo: agrupa los casos por lo que
necesitan de Maggasukha, pinta la barra de 6 fases y compone un HTML que se
captura con Chromium en dos pasadas. Las pruebas trabajan sobre el HTML, sin
navegador, sin red y sin Telegram.
"""
from __future__ import annotations

import base64
import html
import importlib
import json
import os
import re
import tempfile
from pathlib import Path
from typing import Any, Iterable

AQUI = Path(__file__).resolve().parent
REPO = AQUI.parent.parent

FASES = ["Idea", "Guion", "Storyboard", "Bocetos 3D", "Producción", "Entrega"]
GRUPOS = [
    ("decides", "Te toca decidir", "🎯"),
    ("trabajo", "En trabajo", "🛠"),
    ("espera", "En espera de tu pedido", "⏳"),
    ("listo", "Listo", "✅"),
]
ESTADOS_GRUPO: dict[str, str | None] = {
    "decides": "decides",
    "trabajo": "trabajo",
    "espera": "espera",
    "pausa": "espera",
    "listo": "listo",
    "descartado": None,
}
ESTADO_ETIQUETA = {
    "decides": "Te toca decidir",
    "trabajo": "En trabajo",
    "espera": "En espera",
    "pausa": "En pausa",
    "listo": "Listo",
    "descartado": "Descartado",
}
ESTADO_EMOJI = {
    "decides": "🎯",
    "trabajo": "🛠",
    "espera": "⏳",
    "pausa": "⏸",
    "listo": "✅",
}


def _texto(valor: Any) -> str:
    return valor if isinstance(valor, str) else ""


def _fase(valor: Any) -> int:
    try:
        numero = int(valor)
    except (TypeError, ValueError):
        return 0
    return max(0, min(len(FASES) - 1, numero))


def _estado(valor: Any) -> str:
    estado = _texto(valor).strip().lower()
    return estado if estado in ESTADO_ETIQUETA else "trabajo"


def normalizar_caso(crudo: Any) -> dict[str, Any] | None:
    """Caso seguro para pintar: campos conocidos, fase 0-5 y estado válido."""
    if not isinstance(crudo, dict):
        return None
    try:
        numero = int(crudo.get("id", crudo.get("numero", 0)))
    except (TypeError, ValueError):
        return None
    if numero <= 0:
        return None
    return {
        "id": numero,
        "nombre": _texto(crudo.get("nombre")) or "Caso %d" % numero,
        "tipo": _texto(crudo.get("tipo")),
        "fase": _fase(crudo.get("fase")),
        "estado": _estado(crudo.get("estado")),
        "hay": _texto(crudo.get("hay")),
        "falta": _texto(crudo.get("falta")),
        "enlace": _texto(crudo.get("enlace")),
        "mensaje_raiz": crudo.get("mensaje_raiz"),
        "historial": crudo.get("historial") if isinstance(crudo.get("historial"), list) else [],
    }


def normalizar_casos(crudos: Iterable[Any]) -> list[dict[str, Any]]:
    vistos = [normalizar_caso(c) for c in crudos or []]
    return sorted((c for c in vistos if c), key=lambda c: c["id"])


def agrupar(casos: Iterable[dict[str, Any]]) -> list[tuple[str, str, str, list[dict[str, Any]]]]:
    """Devuelve los cuatro grupos en orden, con sus casos ya normalizados."""
    por_grupo: dict[str, list[dict[str, Any]]] = {clave: [] for clave, _, _ in GRUPOS}
    for caso in normalizar_casos(casos):
        destino = ESTADOS_GRUPO.get(caso["estado"])
        if destino:
            por_grupo[destino].append(caso)
    return [(clave, titulo, icono, por_grupo[clave]) for clave, titulo, icono in GRUPOS]


def _e(valor: Any) -> str:
    return html.escape(_texto(valor), quote=True)


def _url_segura(valor: Any) -> str:
    url = _texto(valor).strip()
    if re.match(r"^https?://[^\s]+$", url, re.I):
        return _e(url)
    return ""


def barra_fases(fase: int) -> str:
    """Barra de 6 fases: completadas, la actual y las pendientes."""
    actual = _fase(fase)
    piezas = []
    for indice, nombre in enumerate(FASES):
        if indice < actual:
            clase, estado = "fase completada", "completada"
        elif indice == actual:
            clase, estado = "fase activa", "activa"
        else:
            clase, estado = "fase pendiente", "pendiente"
        piezas.append(
            '<span class="%s" data-fase="%d" data-estado="%s" title="%s"></span>'
            % (clase, indice, estado, _e(nombre))
        )
    etiqueta = "%d de %d · %s" % (actual + 1, len(FASES), FASES[actual])
    return (
        '<div class="barra" role="img" aria-label="Fase %s">%s</div>'
        '<p class="fase-texto">Fase %s</p>'
        % (_e(etiqueta), "".join(piezas), _e(etiqueta))
    )


def tarjeta_caso(caso: dict[str, Any]) -> str:
    """Una tarjeta de caso con fase, hay/falta, enlace e historial reciente."""
    estado = caso["estado"]
    enlace = _url_segura(caso.get("enlace"))
    filas = []
    if caso.get("hay"):
        filas.append('<p class="hay"><b>Hay:</b> %s</p>' % _e(caso["hay"]))
    if caso.get("falta"):
        filas.append('<p class="falta"><b>Falta:</b> %s</p>' % _e(caso["falta"]))
    if enlace:
        filas.append('<a class="enlace" href="%s" rel="noopener noreferrer">📄 Ver</a>' % enlace)
    historial = caso.get("historial") or []
    ultimos = []
    for evento in historial[-2:]:
        if not isinstance(evento, dict):
            continue
        que = _texto(evento.get("que"))
        cuando = _texto(evento.get("fecha"))
        if que:
            ultimos.append("<li>%s%s</li>" % (_e(cuando + " · ") if cuando else "", _e(que)))
    if ultimos:
        filas.append('<ul class="historial">%s</ul>' % "".join(ultimos))
    return (
        '<article class="caso" data-caso="%d" data-estado="%s" data-fase="%d">'
        '<header><span class="num">#%d</span><h3>%s</h3>'
        '<span class="estado">%s %s</span></header>%s%s</article>'
        % (
            caso["id"],
            _e(estado),
            caso["fase"],
            caso["id"],
            _e(caso["nombre"]),
            ESTADO_EMOJI.get(estado, "🛠"),
            _e(ESTADO_ETIQUETA.get(estado, estado)),
            barra_fases(caso["fase"]),
            "".join(filas),
        )
    )


def _grupos_html(casos: Iterable[dict[str, Any]]) -> str:
    secciones = []
    for clave, titulo, icono, lista in agrupar(casos):
        if lista:
            cuerpo = "".join(tarjeta_caso(c) for c in lista)
        else:
            cuerpo = '<p class="vacio">Nada por aquí ahora mismo.</p>'
        secciones.append(
            '<section class="grupo" data-grupo="%s">'
            '<h2>%s %s <span class="cuenta">%d</span></h2>'
            '<div class="rejilla">%s</div></section>'
            % (_e(clave), icono, _e(titulo), len(lista), cuerpo)
        )
    return "".join(secciones)


SIMBOLO_SVG = (
    '<svg class="simbolo" viewBox="0 0 120 120" role="img" aria-label="StarSeed">'
    '<circle cx="60" cy="60" r="16" fill="none" stroke="#00F0FF" stroke-width="2"/>'
    '<circle cx="60" cy="36" r="16" fill="none" stroke="#007FFF" stroke-width="2"/>'
    '<circle cx="81" cy="48" r="16" fill="none" stroke="#10B981" stroke-width="2"/>'
    '<circle cx="81" cy="72" r="16" fill="none" stroke="#FFBF00" stroke-width="2"/>'
    '<circle cx="60" cy="84" r="16" fill="none" stroke="#DC143C" stroke-width="2"/>'
    '<circle cx="39" cy="72" r="16" fill="none" stroke="#A855F7" stroke-width="2"/>'
    '<circle cx="39" cy="48" r="16" fill="none" stroke="#00F0FF" stroke-width="2"/>'
    "</svg>"
)

CSS_BASE = """
:root{--zenith:#007FFF;--horizonte:#10B981;--logica:#FFBF00;--ancla:#DC143C;
--noche:#0A0F1D;--cian:#00F0FF;--tinta:#F8FAFC;--tenue:#9FB3C8;--borde:rgba(255,255,255,.12)}
*{box-sizing:border-box;margin:0;padding:0}
html,body{background:var(--noche);color:var(--tinta);font-family:Inter,system-ui,sans-serif}
body{padding:34px 34px 55px}
.tablero{max-width:1440px;margin:0 auto}
.cabecera{display:flex;align-items:center;gap:21px;padding-bottom:21px;border-bottom:1px solid var(--borde)}
.cabecera .simbolo,.cabecera img{width:72px;height:72px;flex:0 0 auto}
.cabecera h1{font-family:Rajdhani,Inter,sans-serif;font-size:42px;font-weight:700;letter-spacing:.01em}
.cabecera p{color:var(--tenue);font-size:16px;margin-top:3px}
.cabecera .generado{margin-left:auto;color:var(--tenue);font-size:13px;text-align:right}
.grupo{margin-top:34px}
.grupo h2{font-family:Rajdhani,Inter,sans-serif;font-size:26px;font-weight:600;letter-spacing:.02em;
color:var(--tinta);display:flex;align-items:center;gap:8px}
.grupo .cuenta{margin-left:8px;border:1px solid var(--borde);border-radius:999px;padding:1px 9px;
font-size:13px;color:var(--tenue);font-family:Inter,sans-serif}
.rejilla{display:grid;grid-template-columns:repeat(auto-fill,minmax(320px,1fr));gap:21px;margin-top:13px}
.caso{background:linear-gradient(145deg,rgba(255,255,255,.055),rgba(255,255,255,.015));
border:1px solid var(--borde);border-radius:24px;padding:21px;display:flex;flex-direction:column;gap:13px}
.caso header{display:flex;align-items:baseline;gap:8px;flex-wrap:wrap}
.caso .num{font-family:Rajdhani,Inter,sans-serif;font-size:20px;font-weight:700;color:var(--cian)}
.caso h3{font-size:18px;font-weight:600;flex:1;min-width:0}
.caso .estado{font-size:12px;color:var(--tenue);border:1px solid var(--borde);border-radius:999px;padding:2px 9px}
.barra{display:grid;grid-template-columns:repeat(6,1fr);gap:5px;height:8px}
.fase{display:block;border-radius:999px;background:rgba(255,255,255,.12)}
.fase.completada{background:var(--horizonte)}
.fase.activa{background:var(--logica);box-shadow:0 0 13px rgba(255,191,0,.45)}
.fase.pendiente{background:rgba(255,255,255,.1)}
.fase-texto{font-size:13px;color:var(--tenue)}
.hay,.falta{font-size:14px;line-height:1.45;color:#D6E4F5}
.hay b{color:var(--horizonte)}.falta b{color:var(--logica)}
.enlace{align-self:flex-start;color:var(--noche);background:var(--cian);border-radius:999px;
padding:7px 15px;font-size:14px;font-weight:600;text-decoration:none}
.historial{list-style:none;font-size:12px;color:var(--tenue);display:flex;flex-direction:column;gap:3px}
.vacio{color:var(--tenue);font-size:14px;font-style:italic}
@media (max-width:430px){body{padding:21px 13px 34px}.cabecera h1{font-size:31px}
.rejilla{grid-template-columns:1fr}.cabecera .generado{display:none}}
"""


def generar_html(
    casos: Iterable[dict[str, Any]],
    *,
    titulo: str = "Producción StarSeed",
    subtitulo: str = "Lo que avanza, lo que espera y lo que te toca decidir.",
    fuentes_css: str = "",
    simbolo: str = "",
    generado: str = "",
) -> str:
    """HTML completo del tablero; puro y seguro para probar sin navegador."""
    marca = (
        '<img src="%s" alt="StarSeed" />' % _e(simbolo)
        if simbolo
        else SIMBOLO_SVG
    )
    pie = '<span class="generado">%s</span>' % _e(generado) if generado else ""
    return (
        "<!DOCTYPE html><html lang=\"es\"><head><meta charset=\"utf-8\">"
        "<meta name=\"viewport\" content=\"width=device-width, initial-scale=1\">"
        "<title>%s</title><style>%s%s</style></head><body>"
        "<main class=\"tablero\" data-testid=\"tablero-produccion\">"
        "<header class=\"cabecera\"><div class=\"marca\">%s</div><div>"
        "<h1>%s</h1><p>%s</p></div>%s</header>%s</main></body></html>"
        % (
            _e(titulo),
            fuentes_css or "",
            CSS_BASE,
            marca,
            _e(titulo),
            _e(subtitulo),
            pie,
            _grupos_html(casos),
        )
    )


RUTA_CASOS = Path.home() / ".starseed" / "peticiones" / "expedientes.json"
RUTA_CASOS_VIEJA = Path.home() / ".starseed" / "canal" / "expedientes.json"
FUENTES = [
    ("Inter", "100 900", AQUI.parent / "sociales" / "estudio" / "fuentes" / "Inter-400-700.woff2"),
    ("Rajdhani", "500", AQUI.parent / "sociales" / "estudio" / "fuentes" / "Rajdhani-500.woff2"),
    ("Rajdhani", "600", AQUI.parent / "sociales" / "estudio" / "fuentes" / "Rajdhani-600.woff2"),
    ("Rajdhani", "700", AQUI.parent / "sociales" / "estudio" / "fuentes" / "Rajdhani-700.woff2"),
]
SIMBOLO = REPO / "public" / "brand" / "starseed-simbolo-3d.webp"


def cargar_casos(ruta: str | os.PathLike[str] | None = None) -> list[dict[str, Any]]:
    """Lee los casos del expediente; si no está, devuelve una lista vacía."""
    candidatas = [Path(ruta)] if ruta else [RUTA_CASOS, RUTA_CASOS_VIEJA]
    for destino in candidatas:
        try:
            datos = json.loads(destino.read_text(encoding="utf-8"))
        except (OSError, ValueError):
            continue
        if isinstance(datos, dict):
            datos = datos.get("casos", [])
        if isinstance(datos, list):
            return normalizar_casos(datos)
    return []


def fuentes_incrustadas() -> str:
    """CSS con Inter y Rajdhani dentro del HTML (sin red ni archivos externos)."""
    reglas = []
    for familia, peso, ruta in FUENTES:
        try:
            crudo = ruta.read_bytes()
        except OSError:
            continue
        b64 = base64.b64encode(crudo).decode("ascii")
        reglas.append(
            "@font-face{font-family:'%s';font-style:normal;font-weight:%s;"
            "font-display:swap;src:url(data:font/woff2;base64,%s) format('woff2')}"
            % (familia, peso, b64)
        )
    return "".join(reglas)


def simbolo_incrustado() -> str:
    """Data URI del símbolo oficial; vacío si el archivo no está en este nodo."""
    try:
        crudo = SIMBOLO.read_bytes()
    except OSError:
        return ""
    return "data:image/webp;base64," + base64.b64encode(crudo).decode("ascii")


def construir_tablero(casos: Iterable[dict[str, Any]] | None = None, *, generado: str = "") -> str:
    """Tablero listo para capturar, con las fuentes y el símbolo del repo."""
    lista = list(casos) if casos is not None else cargar_casos()
    return generar_html(
        lista,
        fuentes_css=fuentes_incrustadas(),
        simbolo=simbolo_incrustado(),
        generado=generado,
    )


def capturar_png(html_texto: str, salida: str | os.PathLike[str], ancho: int = 1280) -> Path:
    """Captura el tablero con Chromium en dos pasadas: mide la altura y luego dispara."""
    try:
        sync_playwright = importlib.import_module("playwright.sync_api").sync_playwright
    except ImportError as exc:
        raise RuntimeError("falta playwright para capturar el tablero") from exc

    destino = Path(salida)
    destino.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(prefix="tablero-produccion-") as tmp:
        ruta = Path(tmp) / "tablero.html"
        ruta.write_text(html_texto, encoding="utf-8")
        with sync_playwright() as pw:
            navegador = pw.chromium.launch(args=["--no-sandbox", "--disable-gpu", "--hide-scrollbars"])
            pagina = navegador.new_page(viewport={"width": ancho, "height": 900}, device_scale_factor=2)
            pagina.goto(ruta.as_uri(), wait_until="load")
            pagina.wait_for_timeout(250)
            alto = int(pagina.evaluate("Math.ceil(document.documentElement.scrollHeight)"))
            pagina.set_viewport_size({"width": ancho, "height": max(900, alto)})
            pagina.wait_for_timeout(100)
            pagina.screenshot(path=str(destino), full_page=True)
            navegador.close()
    return destino


def main(argv: list[str] | None = None) -> int:
    import argparse

    parser = argparse.ArgumentParser(description="Tablero visual de producción StarSeed")
    parser.add_argument("--casos", help="ruta del expedientes.json (por defecto, el del A1)")
    parser.add_argument("--html", help="escribe el HTML del tablero en esta ruta")
    parser.add_argument("--png", help="captura el tablero en PNG con Chromium")
    args = parser.parse_args(argv)

    casos = cargar_casos(args.casos)
    if args.html:
        Path(args.html).write_text(construir_tablero(casos), encoding="utf-8")
    if args.png:
        capturar_png(construir_tablero(casos), args.png)
    if not args.html and not args.png:
        resumen = {clave: [c["id"] for c in lista] for clave, _, _, lista in agrupar(casos)}
        print(json.dumps(resumen, ensure_ascii=False, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
