#!/usr/bin/env python3
"""investigacion_web · Investigación web con citas literales verificadas (MAT1201C).

Para el INV de las etapas que un plan marca en «web» (PAZ1202 «05 Referencias»,
IDA1201 «01 Auditoría y referencias»), investiga con la flota gratuita (Hermes `hermes -z`
con búsqueda web) y devuelve el JSON estándar (`starseed-imaginacion-agentes/1`)
en la misma `salida` del paso.

Cada cita: texto literal (≤ 25 palabras), autor o medio, fecha de publicación, URL,
fecha de consulta. Verificación en el A1: la URL responde 200 y la cita aparece
en el texto de la página (comillas y espacios normalizados) → «verificada»; si no,
«por_verificar» / «url_viva_cita_por_verificar» / «por_verificar (CÓDIGO)».
Noticias de los últimos 12 meses. Sin inventar.

En el director: `WEB_DISPONIBLE = True` y el INV de esas etapas pasa por aquí
(no por el enjambre). Pruebas sin red; no rompe los ids ni las salidas de PRD1201.
"""
from __future__ import annotations

import html
import json
import os
import re
import subprocess
import sys
import tempfile
import time
from dataclasses import dataclass, field
from datetime import datetime
from typing import Callable, Optional

AQUI = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(os.path.dirname(AQUI))
sys.path.insert(0, AQUI)

HERMES_BIN = os.path.expanduser("~/.local/bin/hermes")
AGY_TIMEOUT_S = 900

INSTRUCCION_WEB = (
    "INVESTIGACIÓN WEB OBLIGATORIA: haz al menos 10 búsquedas web y lee las páginas. "
    "Cada dato, informe o noticia lleva su CITA LITERAL entre comillas (≤ 25 palabras, "
    "copiada tal cual de la página), el medio o autor, la fecha de publicación, "
    "la URL exacta y la fecha de consulta. Noticias de los últimos 12 meses. "
    "No inventes nada: si no lo encuentras, dilo."
)

CIERRE_JSON = (
    'FORMATO DE LA RESPUESTA: SOLO JSON, sin texto alrededor ni bloques de código: '
    '{"propuestas": [{"titulo": "≤ 200 caracteres", "cuerpo": "Markdown ≤ 8000 caracteres"}, …]}. '
    "Referencias solo https. No edites archivos ni ejecutes herramientas: solo responde."
)


@dataclass
class CitaLiteral:
    """Una cita literal con sus metadatos y estado de verificación."""
    texto: str
    medio: str
    fecha_publicacion: str
    url: str
    fecha_consulta: str
    estado: str = "por_verificar"

    def __post_init__(self):
        palabras = len(self.texto.split())
        if palabras > 25:
            raise ValueError(f"Cita tiene {palabras} palabras (máximo 25)")
        if not self.url.startswith("https://"):
            raise ValueError("URL debe ser https://")


@dataclass
class Propuesta:
    """Una propuesta en el formato starseed-imaginacion-agentes/1."""
    titulo: str
    cuerpo: str


@dataclass
class ResultadoInvestigacion:
    """Resultado completo de una investigación con verificación."""
    propuestas: list[Propuesta]
    verificacion: str
    modelo: str = "hermes/web"
    motor: str = "hermes"

    def a_documento(
        self,
        tarea: str,
        contexto: str,
        agente: str,
        modelo: str | None = None,
    ) -> dict:
        """Convierte a documento en formato starseed-imaginacion-agentes/1."""
        return {
            "formato": "starseed-imaginacion-agentes",
            "version": 1,
            "fuente": "agentes",
            "agente": agente,
            "tarea": tarea,
            "contexto": contexto or "",
            "modo": "libre",
            "generado": datetime.now().strftime("%Y-%m-%dT%H:%M:%S"),
            "modelo": modelo or self.modelo,
            "motor": self.motor,
            "verificacion": self.verificacion,
            "propuestas": [{"titulo": p.titulo, "cuerpo": p.cuerpo} for p in self.propuestas],
        }


def normalizar(texto: str) -> str:
    """Normaliza comillas, espacios y HTML para comparar cita con página."""
    if not texto:
        return ""
    t = html.unescape(str(texto))
    t = re.sub(r"<[^>]+>", " ", t)
    t = re.sub(r"[«»“”\"'‘’]", "", t)
    t = re.sub(r"\s+", " ", t)
    return t.strip().lower()


def cita_en_pagina(cita: str, pagina: str) -> bool:
    """True si la cita normalizada aparece en la página normalizada."""
    return normalizar(cita) in normalizar(pagina)


def estado_verificacion(codigo: int, cita_hallada: bool) -> str:
    """Estado de verificación según código HTTP y si la cita está en la página."""
    if codigo == 200:
        return "verificada" if cita_hallada else "url_viva_cita_por_verificar"
    return f"por_verificar ({codigo})"


def extraer_citas_con_url(texto: str) -> list[tuple[str, str]]:
    """Extrae pares (cita, url) de un texto: cita entre comillas y URL https en la misma línea."""
    lineas = str(texto or "").splitlines()
    pares = []
    for i, linea in enumerate(lineas):
        urls = re.findall(r"https://[^\s)\]>»\"']+", linea)
        if not urls:
            continue
        citas = re.findall(r"[«“\"]([^«»“”\"]{10,220})[»”\"]", linea)
        for url in urls:
            url = url.rstrip(".,;")
            for c in citas:
                if len(c.split()) <= 25:
                    pares.append((c.strip(), url))
    return pares


def _bajar_url(url: str) -> tuple[int, str]:
    """Descarga una URL y devuelve (código, texto). Para pruebas se puede inyectar."""
    import urllib.request
    req = urllib.request.Request(
        url, headers={"User-Agent": "Mozilla/5.0 (StarSeed MetaGenesis verificador)"}
    )
    with urllib.request.urlopen(req, timeout=15) as r:
        return r.status, r.read(1_500_000).decode("utf-8", "replace")


def verificar_citas(
    texto: str,
    bajar: Callable[[str], tuple[int, str]] | None = None,
    tope: int = 20,
) -> tuple[list[tuple[str, str, int, int]], str]:
    """Verifica cada URL y cita del texto. Devuelve filas y resumen."""
    bajar = bajar or _bajar_url
    lineas = str(texto or "").splitlines()
    filas = []
    vistos = set()
    for i, linea in enumerate(lineas):
        for url in re.findall(r"https://[^\s)\]>»\"']+", linea):
            url = url.rstrip(".,;")
            if url in vistos or len(vistos) >= tope:
                continue
            vistos.add(url)
            cerca = " ".join(lineas[max(0, i - 1):i + 1])
            citas = [c for c in re.findall(r"[«“\"]([^«»“”\"]{10,220})[»”\"]", cerca)]
            try:
                codigo, pagina = bajar(url)
                pagina_norm = normalizar(pagina)
                halladas = sum(1 for c in citas if normalizar(c) and normalizar(c) in pagina_norm)
                estado = estado_verificacion(codigo, halladas > 0)
            except Exception as e:
                halladas, estado = 0, f"por_verificar ({type(e).__name__})"
            filas.append((url, estado, halladas, len(citas)))
    ok = sum(1 for f in filas if f[1] == "verificada")
    resumen = f"{ok} de {len(filas)} fuentes verificadas (URL viva y cita literal hallada en la página)"
    return filas, resumen


def investigar_con_hermes(prompt: str, tid: str) -> ResultadoInvestigacion:
    """Ejecuta `hermes -z` con el prompt y verifica las citas de la respuesta."""
    prompt_completo = prompt.rstrip() + "\n\n" + INSTRUCCION_WEB + "\n\n" + CIERRE_JSON
    error = None
    propuestas = []
    texto = ""
    with tempfile.TemporaryDirectory(prefix="hermes-inv-") as vacia:
        try:
            r = subprocess.run(
                [HERMES_BIN, "-z", prompt_completo],
                cwd=vacia,
                capture_output=True,
                text=True,
                timeout=AGY_TIMEOUT_S + 600,
                stdin=subprocess.DEVNULL,
            )
            texto = (r.stdout or "").strip()
            if not texto:
                error = f"Hermes no devolvió texto (código {r.returncode})"
        except subprocess.TimeoutExpired:
            error = "tiempo agotado"
        except Exception as e:
            error = f"{type(e).__name__}: {e}"

    if not error:
        propuestas = _propuestas_de_texto(texto)
        if not propuestas:
            error = "sin el JSON de propuestas"

    if not error:
        filas, resumen = verificar_citas("\n".join(p.cuerpo for p in propuestas))
        tabla = "\n".join(f"| {u} | {e} | {h}/{c} |" for u, e, h, c in filas)
        propuestas.append(Propuesta(
            titulo="Verificación de fuentes y citas (MetaGenesis)",
            cuerpo=f"{resumen}.\n\n| URL | Estado | Citas halladas |\n|---|---|---|\n{tabla}",
        ))
        return ResultadoInvestigacion(propuestas=propuestas, verificacion=resumen)

    # En caso de error, devuelve estructura mínima
    return ResultadoInvestigacion(
        propuestas=[Propuesta(titulo="Error", cuerpo=error or "Error desconocido")],
        verificacion="error",
    )


def _propuestas_de_texto(texto: str) -> list[Propuesta]:
    """Extrae propuestas del JSON de respuesta (puede venir entre ``` o con texto alrededor)."""
    s = str(texto or "").strip()
    s = re.sub(r"^```(?:json)?\s*|\s*```$", "", s)
    for ini, fin in (("{", "}"), ("[", "]")):
        i, j = s.find(ini), s.rfind(fin)
        if i < 0 or j <= i:
            continue
        try:
            d = json.loads(s[i:j + 1], strict=False)
        except ValueError:
            continue
        lista = d.get("propuestas") if isinstance(d, dict) else d
        if isinstance(lista, list):
            out = []
            for p in lista:
                if isinstance(p, dict) and str(p.get("cuerpo") or "").strip():
                    out.append(Propuesta(
                        titulo=str(p.get("titulo") or "")[:200],
                        cuerpo=str(p.get("cuerpo") or "")[:8000],
                    ))
            if out:
                return out
    return []


def guardar_resultado(
    resultado: ResultadoInvestigacion,
    ruta: str,
    tarea: str,
    contexto: str,
    agente: str,
    modelo: str,
) -> None:
    """Guarda el documento JSON en la ruta, creando directorios si hace falta."""
    os.makedirs(os.path.dirname(ruta), exist_ok=True)
    doc = resultado.a_documento(tarea, contexto, agente, modelo)
    with open(ruta + ".tmp", "w", encoding="utf-8") as f:
        json.dump(doc, f, ensure_ascii=False, indent=1)
    os.replace(ruta + ".tmp", ruta)


def main():
    """CLI: `python3 investigacion_web.py <prompt> <tid>` → escribe JSON en stdout."""
    if len(sys.argv) < 3:
        print("Uso: python3 investigacion_web.py <prompt> <tid>", file=sys.stderr)
        sys.exit(1)
    prompt, tid = sys.argv[1], sys.argv[2]
    res = investigar_con_hermes(prompt, tid)
    print(json.dumps(res.a_documento(tid, "", "investigador-audiovisual"), ensure_ascii=False))


if __name__ == "__main__":
    main()
