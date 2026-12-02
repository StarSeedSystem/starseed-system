"""MAT1201C · investigación web con citas literales verificadas para los talleres de diseño.

Para el INV de las etapas que un plan marca en «web» (PAZ1202 «05 Referencias», IDA1201 «01 Auditoría
y referencias»): Hermes `-z` con búsqueda web (flota gratuita), lectura de `~/.hermes/state.db` si
stdout llega vacío (SDP1111), verificación de cada cita (URL 200 + cita literal en la página) y JSON
estándar `starseed-imaginacion-agentes` (versión 1); parseo y verificación se reutilizan de `director_audiovisual`. Pruebas sin red: `ejecutar`, `bajar` y `db_path`.
"""
from __future__ import annotations

import os
import sqlite3
import subprocess
import tempfile
import time

FORMATO = "starseed-imaginacion-agentes"
DB_HERMES = os.path.expanduser("~/.hermes/state.db")
HERMES_BIN = os.path.expanduser("~/.local/bin/hermes")
TIMEOUT_S = 1500
INSTRUCCION_WEB = (
    "INVESTIGACIÓN WEB OBLIGATORIA: haz al menos 10 búsquedas web y lee las páginas. Cada dato, informe o "
    "noticia lleva su CITA LITERAL entre comillas (≤ 25 palabras, copiada tal cual de la página), el medio o "
    "autor, la fecha de publicación, la URL exacta y la fecha de consulta. Noticias de los últimos 12 meses. "
    "No inventes nada: si no lo encuentras, dilo.")
CIERRE_JSON = (
    "FORMATO DE LA RESPUESTA: SOLO JSON, sin texto alrededor ni bloques de código: "
    '{"propuestas": [{"titulo": "≤ 200 caracteres", "cuerpo": "Markdown ≤ 8000 caracteres"}, …]}. '
    "Referencias solo https. No edites archivos ni ejecutes herramientas: solo responde.")


def ultimo_id(db_path=None):
    """Id del último mensaje de `state.db` (para leer solo lo que escribe esta corrida). PURA salvo la lectura."""
    ruta = os.path.expanduser(db_path or DB_HERMES)
    if not os.path.exists(ruta):
        return 0
    try:
        con = sqlite3.connect("file:%s?mode=ro" % ruta, uri=True, timeout=2.0)
    except sqlite3.Error:
        return 0
    try:
        return int((con.execute("SELECT COALESCE(MAX(id), 0) FROM messages").fetchone() or [0])[0] or 0)
    except sqlite3.Error:
        return 0
    finally:
        con.close()


def leer_respuesta_state_db(db_path=None, desde_id=None):
    """La respuesta larga que `hermes -z` dejó fuera de stdout: mensajes assistant nuevos de `state.db`."""
    ruta = os.path.expanduser(db_path or DB_HERMES)
    if not os.path.exists(ruta):
        return ""
    try:
        con = sqlite3.connect("file:%s?mode=ro" % ruta, uri=True, timeout=2.0)
    except sqlite3.Error:
        return ""
    try:
        base = "role='assistant' AND content IS NOT NULL AND TRIM(content) <> ''"
        filtro, params = (" AND id > ?", [int(desde_id)]) if desde_id is not None else ("", [])
        fila = con.execute("SELECT session_id FROM messages WHERE %s%s ORDER BY id DESC LIMIT 1" % (base, filtro),
                           params).fetchone()
        if not fila:
            return ""
        filas = con.execute("SELECT content FROM messages WHERE session_id = ? AND %s%s ORDER BY id DESC LIMIT 10"
                            % (base, filtro), [fila[0]] + params).fetchall()
        return "\n".join(str(f[0]).strip() for f in reversed(filas) if str(f[0]).strip()).strip()
    except sqlite3.Error:
        return ""
    finally:
        con.close()


def ejecutar_hermes(prompt, binario=None, timeout=None):
    """`hermes -z` en una carpeta vacía (sin nada que editar); devuelve stdout o "" si no hubo texto."""
    with tempfile.TemporaryDirectory(prefix="hermes-dav-") as vacia:
        r = subprocess.run([binario or HERMES_BIN, "-z", prompt], cwd=vacia, capture_output=True, text=True,
                           timeout=timeout or TIMEOUT_S, stdin=subprocess.DEVNULL)
        return r.stdout or ""


def verificar_citas(texto, bajar=None, tope=20):
    """URL 200 + cita literal en la página → «verificada»; si no, «por verificar». `bajar` se inyecta."""
    import director_audiovisual as D
    return D.verificar_citas(texto, bajar=bajar, tope=tope)


def documento(tid, agente, contexto, propuestas, resumen, ahora=None):
    """El JSON estándar del paso (`starseed-imaginacion-agentes`, versión 1) con la verificación. PURA."""
    return {"formato": FORMATO, "version": 1, "fuente": "agentes", "agente": agente, "tarea": tid,
            "contexto": contexto or "", "modo": "libre",
            "generado": time.strftime("%Y-%m-%dT%H:%M:%S", time.localtime(ahora or time.time())),
            "modelo": "hermes/web", "motor": "hermes", "verificacion": resumen, "propuestas": propuestas}


def investigar(prompt, tid="", agente=None, contexto="", ejecutar=None, bajar=None, db_path=None, ahora=None):
    """Investiga con Hermes (o `ejecutar` inyectado), lee `state.db` si stdout vacío y devuelve el documento estándar."""
    import director_audiovisual as D
    completo = str(prompt or "").replace(CIERRE_JSON, "").rstrip() + "\n\n" + INSTRUCCION_WEB + "\n\n" + CIERRE_JSON
    desde, texto, error = ultimo_id(db_path), "", None
    try:
        texto = ((ejecutar(completo) if ejecutar else ejecutar_hermes(completo)) or "").strip()
    except Exception as e:  # noqa: BLE001
        error = "%s: %s" % (type(e).__name__, e)
    if not texto:
        texto = leer_respuesta_state_db(db_path, desde)
        error = None if texto else error
    if not texto:
        return {"ok": False, "error": error or "Hermes no devolvió texto", "texto": "",
                "propuestas": [], "doc": None, "verificacion": "", "filas": []}
    propuestas = D.propuestas_de_texto(texto)
    if not propuestas:
        return {"ok": False, "error": "sin el JSON de propuestas", "texto": texto,
                "propuestas": [], "doc": None, "verificacion": "", "filas": []}
    filas, resumen = verificar_citas("\n".join(p["cuerpo"] for p in propuestas), bajar=bajar)
    tabla = "\n".join("| %s | %s | %d/%d |" % (u, e, h, c) for u, e, h, c in filas)
    propuestas.append({"titulo": "Verificación de fuentes y citas (MetaGenesis)",
                       "cuerpo": ("%s.\n\n| URL | Estado | Citas halladas |\n|---|---|---|\n%s" % (resumen, tabla))[:8000]})
    doc = documento(tid, agente, contexto, propuestas, resumen, ahora=ahora)
    return {"ok": True, "error": None, "texto": texto, "propuestas": propuestas, "doc": doc,
            "verificacion": resumen, "filas": filas}
