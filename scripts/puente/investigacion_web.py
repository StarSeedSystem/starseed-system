#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Investigación web con citas literales verificadas (MAT1201C).

Para el INV de las etapas que un plan marca en «web» (PAZ1201 «05 Referencias»,
IDA1201 «01 Auditoría y referencias»): Hermes busca en la web con la flota gratuita,
se exige cita literal de ≤ 25 palabras con medio, fecha de publicación, URL y fecha
de consulta, y se verifica que la URL responde 200 y la cita aparece en la página.

La salida es el JSON estándar `starseed-imaginacion-agentes/1` en la `salida` del paso.
Las pruebas corren sin red: `bajar` y el proceso se inyectan; además, cuando `hermes -z`
devuelve vacío (respuestas largas), se lee la última respuesta de `~/.hermes/state.db`
(lección de SDP1111).
"""
from __future__ import annotations

import html
import json
import os
import re
import sqlite3
import subprocess
import tempfile
import time

FORMATO = "starseed-imaginacion-agentes"
VERSION = 1
FORMATO_SALIDA = FORMATO + "/1"
MAX_PALABRAS_CITA = 25
TOP_TIMEOUT_S = 1500
DB_HERMES = os.path.expanduser("~/.hermes/state.db")
HERMES_BIN = os.path.expanduser("~/.local/bin/hermes")
USER_AGENT = "Mozilla/5.0 (StarSeed MetaGenesis verificador)"
URL_RE = re.compile(r"https://[^\s)\]>»\"']+")
CITA_RE = re.compile(r"[«“\"]([^«»“”\"]{12,320})[»”\"]")

INSTRUCCION_WEB = (
    "INVESTIGACIÓN WEB OBLIGATORIA: haz al menos 10 búsquedas web y lee las páginas. Cada dato, informe o "
    "noticia lleva su CITA LITERAL entre comillas (≤ 25 palabras, copiada tal cual de la página), el medio o "
    "autor, la fecha de publicación, la URL exacta y la fecha de consulta. Noticias de los últimos 12 meses. "
    "No inventes nada: si no lo encuentras, dilo."
)
CIERRE_JSON = (
    "FORMATO DE LA RESPUESTA: SOLO JSON, sin texto alrededor ni bloques de código: "
    '{"propuestas": [{"titulo": "≤ 200 caracteres", "cuerpo": "Markdown ≤ 8000 caracteres"}, …]}. '
    "Referencias solo https. No edites archivos ni ejecutes herramientas: solo responde."
)


def normalizar(texto):
    """Comillas, espacios y mayúsculas normalizados para comparar cita y página. PURA."""
    limpio = re.sub(r"[«»“”\"'‘’]", "", str(texto or ""))
    return re.sub(r"\s+", " ", limpio).strip().lower()


def _palabras(texto):
    return len(str(texto or "").split())


def citas_literales(texto):
    """Citas entre comillas de ≤ MAX_PALABRAS_CITA palabras, sin repetir. PURA."""
    fuera = []
    for cita in CITA_RE.findall(str(texto or "")):
        cita = re.sub(r"\s+", " ", cita).strip()
        if cita and _palabras(cita) <= MAX_PALABRAS_CITA and cita not in fuera:
            fuera.append(cita)
    return fuera


def _medio_de(texto):
    """Medio o autor aproximado junto a la cita (tras un guion largo o un punto medio). PURA."""
    coincidencia = re.search(r"[—–·]\s*([^—–·|]{2,80}?)(?:\s*[—–|,]|\s+20\d{2}\b|$)", str(texto or ""))
    return coincidencia.group(1).strip() if coincidencia else ""


def _fecha_de(texto):
    """Fecha de publicación detectada junto a la cita (ISO o dd/mm/aaaa). PURA."""
    coincidencia = (re.search(r"\b(20\d{2}-\d{2}-\d{2})\b", str(texto or ""))
                    or re.search(r"\b(\d{1,2}/\d{1,2}/20\d{2})\b", str(texto or "")))
    return coincidencia.group(1) if coincidencia else ""


def _bajar_http(url):
    """Descarga una URL (solo se usa en producción; las pruebas inyectan `bajar`)."""
    import urllib.request
    peticion = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    with urllib.request.urlopen(peticion, timeout=15) as respuesta:
        return respuesta.status, respuesta.read(1_500_000).decode("utf-8", "replace")


def _texto_pagina(pagina):
    return normalizar(html.unescape(re.sub(r"<[^>]+>", " ", str(pagina or ""))))


def _cercas(texto, tope=20):
    """[(url, cerca)] de cada https, con la línea anterior y la propia (como en el director). PURA."""
    lineas = str(texto or "").splitlines()
    vistas, fuera = set(), []
    for i, linea in enumerate(lineas):
        for url in URL_RE.findall(linea):
            url = url.rstrip(".,;")
            if url in vistas or len(vistas) >= tope:
                continue
            vistas.add(url)
            fuera.append((url, " ".join(lineas[max(0, i - 1):i + 1])))
    return fuera


def fuentes_de_texto(texto, filas=None, ahora=None):
    """Fuentes estructuradas (cita, medio, fecha, URL, fecha de consulta, estado) sin tocar la red. PURA."""
    fecha_consulta = time.strftime("%Y-%m-%d", time.localtime(ahora or time.time()))
    estados = {u: e for u, e, _h, _c in (filas or [])}
    fuentes = []
    for url, cerca in _cercas(texto):
        citas = citas_literales(cerca)
        fuentes.append({
            "url": url,
            "medio": _medio_de(cerca),
            "fecha_publicacion": _fecha_de(cerca),
            "fecha_consulta": fecha_consulta,
            "estado": estados.get(url, "por verificar"),
            "citas": citas,
        })
    return fuentes


def analizar(texto, bajar=None, tope=20, ahora=None):
    """Verifica cada URL https y sus citas cercanas. Devuelve (filas, fuentes, resumen).

    `bajar(url) -> (código, texto)` se inyecta en las pruebas: sin red."""
    bajar = bajar or _bajar_http
    fecha_consulta = time.strftime("%Y-%m-%d", time.localtime(ahora or time.time()))
    filas, fuentes = [], []
    for url, cerca in _cercas(texto, tope=tope):
        citas = citas_literales(cerca)
        halladas = []
        try:
            codigo, pagina = bajar(url)
        except Exception as e:  # noqa: BLE001 — una URL caída no tumba la investigación
            estado = "por verificar (%s)" % type(e).__name__
        else:
            pagina_n = _texto_pagina(pagina)
            halladas = [c for c in citas if normalizar(c) and normalizar(c) in pagina_n]
            if codigo != 200:
                estado = "por verificar (%s)" % codigo
            elif citas and len(halladas) == len(citas):
                estado = "verificada"
            elif citas:
                estado = "url viva, cita por verificar"
            else:
                estado = "url viva, sin cita literal"
        filas.append((url, estado, len(halladas), len(citas)))
        fuentes.append({
            "url": url,
            "medio": _medio_de(cerca),
            "fecha_publicacion": _fecha_de(cerca),
            "fecha_consulta": fecha_consulta,
            "estado": estado,
            "citas": [{"texto": c, "hallada": c in halladas} for c in citas],
        })
    ok = sum(1 for f in filas if f[1] == "verificada")
    resumen = "%d de %d fuentes verificadas (URL viva y cita literal hallada en la página)" % (ok, len(filas))
    return filas, fuentes, resumen


def verificar_citas(texto, bajar=None, tope=20):
    """Compatibilidad con el director: (filas, resumen)."""
    filas, _fuentes, resumen = analizar(texto, bajar=bajar, tope=tope)
    return filas, resumen


def leer_respuesta_hermes(db_path=None, limite=20):
    """Última respuesta del asistente en `~/.hermes/state.db` (solo lectura), o "".

    `hermes -z` a veces no imprime respuestas largas; el contenido sí queda en la base
    (lección de SDP1111)."""
    ruta = os.path.expanduser(db_path or DB_HERMES)
    if not os.path.exists(ruta):
        return ""
    try:
        con = sqlite3.connect("file:%s?mode=ro" % ruta, uri=True, timeout=2.0)
    except sqlite3.Error:
        return ""
    try:
        columnas = {str(r[1]) for r in con.execute("PRAGMA table_info(messages)").fetchall()}
        if not {"role", "content"}.issubset(columnas):
            return ""
        filas = con.execute("SELECT role, content FROM messages ORDER BY id DESC LIMIT ?", (limite,)).fetchall()
    except sqlite3.Error:
        return ""
    finally:
        con.close()
    for rol, contenido in filas:
        if str(rol or "").lower() not in ("user", "human", "usuario") and str(contenido or "").strip():
            return str(contenido)
    return ""


def propuestas_de_texto(texto):
    """Propuestas de una respuesta de Hermes (JSON, quizá entre ``` o con texto alrededor), o []. PURA."""
    s = str(texto or "").strip()
    s = re.sub(r"^```(?:json)?\s*|\s*```$", "", s)
    for inicio, fin in (("{", "}"), ("[", "]")):
        i, j = s.find(inicio), s.rfind(fin)
        if i < 0 or j <= i:
            continue
        try:
            datos = json.loads(s[i:j + 1], strict=False)
        except ValueError:
            continue
        lista = datos.get("propuestas") if isinstance(datos, dict) else datos
        if isinstance(lista, list):
            fuera = [{"titulo": str(p.get("titulo") or "")[:200], "cuerpo": str(p.get("cuerpo") or "")[:8000]}
                     for p in lista if isinstance(p, dict) and str(p.get("cuerpo") or "").strip()]
            if fuera:
                return fuera
    if len(s) >= 800 and not s.lstrip().startswith(("{", "[")):
        partes = [p.strip() for p in re.split(r"\n(?=#{1,3} )", "\n" + s) if p.strip()]
        fuera = []
        for parte in partes[:5]:
            lineas = parte.splitlines()
            titulo = lineas[0].lstrip("# ").strip() if lineas[0].startswith("#") else "Propuesta"
            fuera.append({"titulo": titulo[:200], "cuerpo": parte[:8000]})
        return fuera
    return []


def documento(trabajo, propuestas, filas, fuentes, resumen, generado=None):
    """JSON estándar del paso, con la tabla de verificación como última propuesta. PURA."""
    tabla = "\n".join("| %s | %s | %d/%d |" % (u, e, h, c) for u, e, h, c in filas)
    cuerpo = ("%s.\n\n| URL | Estado | Citas halladas |\n|---|---|---|\n%s" % (resumen, tabla))[:8000]
    propuestas = list(propuestas) + [{"titulo": "Verificación de fuentes y citas (MetaGenesis)", "cuerpo": cuerpo}]
    return {
        "formato": FORMATO, "version": VERSION, "fuente": "agentes", "agente": trabajo.get("agente"),
        "tarea": trabajo.get("tid") or trabajo.get("tarea"), "contexto": trabajo.get("contexto") or "",
        "modo": "libre", "generado": generado or time.strftime("%Y-%m-%dT%H:%M:%S"),
        "modelo": "hermes/web", "motor": "hermes", "verificacion": resumen, "fuentes": fuentes,
        "propuestas": propuestas,
    }


def _escribir(ruta, datos):
    os.makedirs(os.path.dirname(ruta) or ".", exist_ok=True)
    temporal = ruta + ".tmp"
    with open(temporal, "w", encoding="utf-8") as f:
        json.dump(datos, f, ensure_ascii=False, indent=2)
    os.replace(temporal, ruta)


def _leer(ruta, defecto=None):
    try:
        with open(ruta, encoding="utf-8") as f:
            return json.load(f)
    except (OSError, ValueError):
        return defecto


def trabajo(ruta, tarea_trabajo, repo, run=None, verificar=None, hermes_bin=None, instruccion=None, cierre=None,
            log=None, escribir=None, leer=None, timeout=None, db_path=None):
    """Trabajador: `hermes -z` con búsqueda web, verificación de citas y JSON estándar del paso.

    Todo lo externo se inyecta (`run`, `verificar`), así las pruebas no tocan la red ni procesos."""
    run = run or subprocess.run
    verificar = verificar or verificar_citas
    hermes_bin = hermes_bin or HERMES_BIN
    instruccion = INSTRUCCION_WEB if instruccion is None else instruccion
    cierre = CIERRE_JSON if cierre is None else cierre
    escribir = escribir or _escribir
    leer = leer or _leer
    log = log or (lambda *a, **k: None)
    timeout = timeout or TOP_TIMEOUT_S
    t0, error, propuestas, texto = time.time(), None, [], ""
    prompt = tarea_trabajo["prompt"].replace(cierre, "").rstrip() + "\n\n" + instruccion + "\n\n" + cierre
    with tempfile.TemporaryDirectory(prefix="hermes-inv-") as vacia:
        try:
            r = run([hermes_bin, "-z", prompt], cwd=vacia, capture_output=True, text=True,
                    timeout=timeout, stdin=subprocess.DEVNULL)
            texto = (getattr(r, "stdout", "") or "").strip()
            if not texto:
                texto = leer_respuesta_hermes(db_path).strip()
            if not texto:
                error = "Hermes no devolvió texto (código %s)" % getattr(r, "returncode", "?")
        except subprocess.TimeoutExpired:
            error = "tiempo agotado"
        except Exception as e:  # noqa: BLE001
            error = "%s: %s" % (type(e).__name__, e)
    if texto:
        with open(ruta[:-5] + ".respuesta.txt", "w", encoding="utf-8") as f:
            f.write(texto)
    if not error:
        propuestas = propuestas_de_texto(texto)
        if not propuestas:
            error = "sin el JSON de propuestas"
    if not error:
        cuerpo = "\n".join(p["cuerpo"] for p in propuestas)
        filas, resumen = verificar(cuerpo)
        fuentes = fuentes_de_texto(cuerpo, filas)
        destino = os.path.join(repo, tarea_trabajo["salida"])
        os.makedirs(os.path.dirname(destino) or ".", exist_ok=True)
        escribir(destino, documento(tarea_trabajo, propuestas, filas, fuentes, resumen))
    tarea_trabajo.update({"estado": "fallo" if error else "informe", "error": error,
                          "segundos": int(time.time() - t0), "propuestas": len(propuestas)})
    tarea_trabajo.pop("prompt", None)
    escribir(ruta, tarea_trabajo)
    log("hermes", tarea_trabajo.get("tid"), "fallo" if error else "informe",
        error or "%d propuesta(s)" % len(propuestas), "%ds" % tarea_trabajo["segundos"])
    return 0 if not error else 1
