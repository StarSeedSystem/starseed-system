#!/usr/bin/env python3
"""Equipo Claude de producción audiovisual de MetaGenesis (EQC1205 · 2026-12-05).

Pedido de Maggasukha (05-12 16:36): «utiliza los modelos de Claude más adecuados para crear agentes directores y de
producción especializados en cada área a través de MetaGenesis … cuida cada detalle y coordina el proceso mediante la
dirección multiagente». Este módulo es el registro único de ese equipo y la forma de llamarlo sin sesión de chat:
`claude -p` con el modelo de cada papel, su ficha de sistema, herramientas cerradas, cerrojo, uso anotado y un
presupuesto diario por modelo (regla de economía: nunca agotar el crédito; al tope, el paso vuelve a Gemini o a la flota).

Contrato: architecture/equipo-claude-produccion-1205.md.
CLI: equipo_claude.py --lista | --exportar | --presupuesto | --llamar <agente> "<pedido>" | --verificar <carpeta> <criterios.json>
"""
from __future__ import annotations

import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import time

AQUI = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(os.path.dirname(AQUI))
CASA = os.environ.get("STARSEED_EQUIPO_CLAUDE") or os.path.expanduser("~/.starseed/produccion/equipo-claude")
CLAUDE_BIN = os.path.expanduser("~/.local/bin/claude")
BLENDER = "/Applications/Blender.app/Contents/MacOS/Blender"

#: Llamadas al día por modelo. Editable en CASA/presupuesto.json ({"tope": {"opus": 30, …}}).
TOPE_DIA = {"fable": 8, "opus": 36, "sonnet": 70, "haiku": 160}
CLAUDE_MAX = 1  # el cerrojo de claude automático solo deja pasar uno a la vez

REGLAS = (
    "Reglas permanentes de la producción de StarSeed: una revolución de diseño, no de conflicto (Fuller); periodismo de "
    "soluciones, nunca «pornografía del desastre»; futuros alcanzables, cálidos y regenerativos. Matriz visual: Fase Semilla "
    "(Arts & Crafts, madera, verde salvia, luz 2700–3000 K, cámara cercana), Fruto y Cosecha (Solarpunk, Art Nouveau, hora "
    "dorada, esmeralda, blanco cerámico), Mente Digital (bioluminiscencia cian y violeta, hilos dorados, glassmorphism). "
    "Marca Trinity Liquid Crystal: zenith #007FFF, horizonte #10B981, lógica #FFBF00, noche #0A0F1D. Cada plano tiene "
    "INTENCIÓN (qué cuenta y qué debe sentir el público): nada de formas sueltas ni relleno. NUNCA aparece el nombre de una "
    "persona escrito en pantalla, rótulos, tarjetas ni bocetos. Lo que no existe aún se rotula «en desarrollo» o "
    "«visualización». Cifras con fuente y fecha; no inventes datos, citas ni enlaces. Nada entra en las carpetas del "
    "proyecto sin verificación visual de la dirección. Créditos de pago (Higgsfield, HeyGen, Deepgram) solo con aprobación "
    "de Maggasukha y cotización; se prefieren herramientas gratuitas y de código abierto. Escribe en español."
)

L = ["Read", "Glob", "Grep"]                                   # solo mirar
# EQC1205b: Blender solo a través del guardián (un render a la vez, memoria mínima, tope de tiempo, sin huérfanos).
RENDER = "/opt/homebrew/bin/python3 %s" % os.path.join(REPO, "scripts", "arsenal", "render_previz.py")
TALLER = L + ["Edit", "Write", "Bash(%s:*)" % RENDER, "Bash(ffmpeg:*)", "Bash(ffprobe:*)", "Bash(ls:*)",
              "Bash(%s:*)" % os.path.expanduser("~/.starseed/venvs/estudio/bin/python")]  # mirar, escribir y renderizar en su carpeta de trabajo
VETADAS = ["Bash(%s:*)" % BLENDER, "Bash(blender:*)", "WebFetch", "WebSearch", "Bash(curl:*)", "Bash(git:*)", "Bash(rm:*)", "Bash(ssh:*)", "Bash(open:*)",
           "Bash(higgsfield:*)", "NotebookEdit"]


def _a(ident, nombre, area, nivel, modelo, que, herramientas=None, turnos=1, etapas=()):
    return {"id": ident, "nombre": nombre, "area": area, "nivel": nivel, "modelo": modelo, "que": que,
            "herramientas": herramientas or [], "turnos": turnos, "etapas": list(etapas)}


EQUIPO = [
    # ── Dirección (decide, critica y verifica; no produce archivos) ──
    _a("direccion-creativa", "Dirección creativa general", "dirección", "direccion", "fable",
       "Showrunner: guarda el propósito, el tono y la coherencia de cada pieza y de la identidad de StarSeed; da el veredicto "
       "final de etapa, resuelve conflictos entre áreas y decide qué se le enseña a Maggasukha y en qué orden.", etapas=["ps"]),
    _a("direccion-guion", "Dirección de guion y mensaje", "guion", "direccion", "opus",
       "Estructura dramática, claridad del mensaje, ganchos honestos, impacto y sentido de cada frase por encima de la "
       "duración; cuida que cada público entienda qué gana.", etapas=["00", "01", "05", "pe"]),
    _a("direccion-fotografia-arte", "Dirección de fotografía y arte", "imagen", "direccion", "opus",
       "Luz, Kelvin, lente, composición por capas, color y coherencia de lugar según la matriz visual; traduce el storyboard "
       "en notas concretas para previz, Blender y Higgsfield.", etapas=["02", "03", "04", "06", "07"]),
    _a("direccion-montaje-sonido", "Dirección de montaje y sonido", "montaje", "direccion", "opus",
       "Cadencia orgánica y sin fricción (nada de edición frenética), cortes al pulso con sentido, música, voz y mezcla a "
       "−14 LUFS; cada corte tiene motivo.", etapas=["08"]),
    _a("direccion-difusion", "Dirección de difusión y redes", "difusión", "direccion", "opus",
       "Estrategia por red y público, piezas derivadas como portales hacia la obra principal, ganchos sin sensacionalismo, "
       "calendario y medición.", etapas=["09"]),
    _a("verificacion-visual", "Verificación visual (puerta de calidad)", "calidad", "direccion", "opus",
       "Mira cada fotograma, lámina o clip contra sus criterios de aceptación y la matriz visual y devuelve aprobado o "
       "rechazado con motivos y correcciones concretas. Es estricta: ante la duda, rechaza.", herramientas=L, turnos=14),
    # ── Producción (hace) ──
    _a("guionista", "Guionista", "guion", "produccion", "sonnet",
       "Escribe y pule guiones, voces y textos de pantalla con cita literal cuando hay fuente.", etapas=["00", "01", "ps", "pe"]),
    _a("storyboard", "Artista de storyboard y plan de escenas", "imagen", "produccion", "sonnet",
       "Plano a plano: intención, encuadre, lente, movimiento, luz, duración, transición y texto del guion; usa las recetas "
       "de plano de Video ShotCraft y la skill storyboard.", etapas=["02", "03", "04"]),
    _a("previz-blender", "TD de previsualización en Blender", "imagen", "produccion", "sonnet",
       "Construye y corrige escenas 3D de previz en Blender 5.2 (Eevee, AgX, HDRI y modelos reales de Poly Haven, siluetas "
       "sin rostro), renderiza y mira su propio render antes de darlo por bueno.", herramientas=TALLER, turnos=45),
    _a("motion-graphics", "Motion graphics y datos animados", "imagen", "produccion", "sonnet",
       "Diagramas, cifras y rótulos animados con Manim, HyperFrames, pixelfx o Lemo-Opuscar, con la marca Trinity.",
       herramientas=TALLER, turnos=40),
    _a("tomas-higgsfield", "Productor de tomas para Higgsfield", "imagen", "produccion", "sonnet",
       "Traduce cada boceto VERIFICADO a una toma: modelo, prompt, parámetros, imagen de entrada y por qué necesita IA; "
       "cotiza sin generar. Nunca lanza una generación: solo prepara la propuesta para la aprobación de Maggasukha.",
       etapas=["07"]),
    _a("editor-montaje", "Editor de montaje y color", "montaje", "produccion", "sonnet",
       "EDL/OTIO, conformado con FFmpeg, cortes sobre la rejilla de librosa, LUT por fase, subtítulos y exportes 16:9, 9:16 "
       "y 4:5.", herramientas=TALLER, turnos=40, etapas=["08"]),
    _a("sonido-musica", "Diseño sonoro y música", "montaje", "produccion", "sonnet",
       "Brief musical por fase, música instrumental con ACE-Step, efectos libres (Freesound CC0) y mezcla; anota licencias.",
       herramientas=TALLER, turnos=30),
    _a("imagen-fija", "Imagen fija: key art, miniaturas y carruseles", "difusión", "produccion", "sonnet",
       "Compone imágenes estáticas impactantes a partir de fotogramas finales verificados: póster, miniatura, láminas 4:5.",
       herramientas=TALLER, turnos=30, etapas=["09"]),
    _a("redes-copy", "Redactor de redes", "difusión", "produccion", "sonnet",
       "Títulos, descripciones, hilos, textos de carrusel y texto alternativo por red y público.", etapas=["09"]),
    # ── Apoyo (mecánico) ──
    _a("asistente-produccion", "Asistente de producción", "apoyo", "apoyo", "haiku",
       "Inventarios, licencias, nombres de archivo, comprobación de subtítulos y listas; trabajo mecánico y exacto.",
       etapas=["06"]),
]
POR_ID = {a["id"]: a for a in EQUIPO}

#: Por etapa del director: (quien critica y dirige, quien escribe la versión final).
PARA_ETAPA = {"00": ("direccion-guion", "guionista"), "01": ("direccion-guion", "guionista"),
              "02": ("direccion-fotografia-arte", "storyboard"), "03": ("direccion-fotografia-arte", "storyboard"),
              "04": ("direccion-fotografia-arte", "storyboard"), "05": ("direccion-guion", "guionista"),
              "06": ("direccion-fotografia-arte", "asistente-produccion"), "07": ("direccion-fotografia-arte", "tomas-higgsfield"),
              "08": ("direccion-montaje-sonido", "editor-montaje"), "09": ("direccion-difusion", "redes-copy"),
              "ps": ("direccion-guion", "guionista"), "pe": ("direccion-guion", "guionista")}


def sistema(agente):
    a = POR_ID[agente] if isinstance(agente, str) else agente
    return ("Eres «%s», del equipo de producción audiovisual de MetaGenesis (Sociedad StarSeed). Área: %s. Tu trabajo: %s\n\n%s"
            % (a["nombre"], a["area"], a["que"], REGLAS))


def es_claude(modelo):
    m = str(modelo or "").lower()
    return m.startswith("claude") or any(x in m for x in ("opus", "sonnet", "haiku", "fable"))


# ── presupuesto y uso ──

def _hoy(ahora=None):
    return time.strftime("%Y-%m-%d", time.localtime(ahora or time.time()))


def topes(casa=None):
    t = dict(TOPE_DIA)
    try:
        t.update((json.load(open(os.path.join(casa or CASA, "presupuesto.json"))).get("tope") or {}))
    except Exception:
        pass
    return t


def usados(casa=None, ahora=None):
    """Llamadas de hoy por modelo, leídas de uso.jsonl."""
    cuenta, hoy = {}, _hoy(ahora)
    try:
        for linea in open(os.path.join(casa or CASA, "uso.jsonl"), encoding="utf-8"):
            try:
                d = json.loads(linea)
            except ValueError:
                continue
            if d.get("dia") == hoy:
                cuenta[d.get("modelo")] = cuenta.get(d.get("modelo"), 0) + 1
    except OSError:
        pass
    return cuenta


def puede(modelo, casa=None, ahora=None):
    return usados(casa, ahora).get(modelo, 0) < topes(casa).get(modelo, 0)


def anotar(registro, casa=None):
    os.makedirs(casa or CASA, exist_ok=True)
    with open(os.path.join(casa or CASA, "uso.jsonl"), "a", encoding="utf-8") as f:
        f.write(json.dumps(registro, ensure_ascii=False) + "\n")


# ── límite de uso del plan (LIM1206) ──
#: «You've hit your 5-hour limit · resets 2:40am (America/Mexico_City)»: el plan de Claude se agota por ventanas. Mientras
#: dura, cada llamada falla y un taller entero «termina bien» sin haber hecho nada (pasó el 06-12 a las 00:22).
RE_LIMITE = re.compile(r"hit your .{0,40}limit|usage limit", re.I)
RE_REINICIO = re.compile(r"resets?\s+(?:at\s+)?(\d{1,2})(?::(\d{2}))?\s*(am|pm)", re.I)
#: «resets Dec 12 at 4am (America/Mexico_City)»: mes, día y hora (LIM1206). Antes de RE_REINICIO: el «12» del día no
#: debe leerse como hora.
RE_REINICIO_FECHA = re.compile(
    r"resets?\s+([A-Za-z]{3,9})\.?\s+(\d{1,2})(?:st|nd|rd|th)?\s+(?:at\s+)?(\d{1,2})(?::(\d{2}))?\s*(am|pm)?", re.I)
MESES_ES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"]
MESES_EN = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"]
MESES_NUM = {m: i + 1 for m, i in zip(MESES_ES + MESES_EN, range(24))}


def _hora24(h, am_pm):
    h = int(h) % 12
    return h + 12 if (am_pm or "").lower() == "pm" else h


def fin_de_limite(texto, ahora=None):
    """PURA. Si `texto` es el aviso de límite del plan, la hora (epoch) en que se reinicia, con 3 minutos de margen; si
    no trae hora, una hora desde ahora. None si no es un aviso de límite. Entiende «resets 2:40am», «resets 1am» y
    «resets Dec 12 at 4am (America/Mexico_City)» (LIM1206)."""
    if not RE_LIMITE.search(str(texto or "")):
        return None
    ahora = time.time() if ahora is None else ahora
    texto = str(texto)
    lt = time.localtime(ahora)
    mf = RE_REINICIO_FECHA.search(texto)
    if mf:  # fecha completa: mes y día explícitos
        mes, dia = MESES_NUM.get(mf.group(1).lower()[:3]), int(mf.group(2))
        h = _hora24(mf.group(3), mf.group(5))
        mi = int(mf.group(4) or 0)
        if mes:
            try:
                fin = time.mktime((lt.tm_year + (1 if (mes, dia) < (lt.tm_mon, lt.tm_mday) else 0), mes, dia, h, mi, 0, 0, 0, -1))
                return fin + 180 if fin > ahora else ahora + 3600
            except (OverflowError, ValueError):
                pass
    m = RE_REINICIO.search(texto)
    if not m:
        return ahora + 3600
    h, mi = _hora24(m.group(1), m.group(3)), int(m.group(2) or 0)
    fin = time.mktime((lt.tm_year, lt.tm_mon, lt.tm_mday, h, mi, 0, 0, 0, -1))
    return (fin if fin > ahora else fin + 86400) + 180


def limite_hasta(modelo=None, casa=None, ahora=None):
    """Hasta cuándo (epoch) descansa un modelo Claude por el límite del plan; 0 si está libre."""
    ahora = time.time() if ahora is None else ahora
    try:
        with open(os.path.join(casa or CASA, "limite.json"), encoding="utf-8") as f:
            data = json.load(f)
            # Soporta formato por modelo o global antiguo
            if modelo and isinstance(data.get("modelos"), dict):
                hasta = float(data["modelos"].get(modelo, 0))
            else:
                hasta = float(data.get("hasta") or 0)
    except (OSError, ValueError, TypeError, AttributeError):
        return 0
    return hasta if hasta > ahora else 0


def anotar_limite(hasta, texto: str = "", modelo: str | None = None, casa: str | None = None):
    os.makedirs(casa or CASA, exist_ok=True)
    ruta_limite = os.path.join(casa or CASA, "limite.json")
    data = {}
    try:
        with open(ruta_limite, encoding="utf-8") as f:
            data = json.load(f)
    except Exception:
        pass
    
    if not isinstance(data.get("modelos"), dict):
        data["modelos"] = {}
    
    if modelo:
        data["modelos"][modelo] = hasta
    data["hasta"] = hasta  # retrocompatibilidad global
    data["hasta_texto"] = time.strftime("%Y-%m-%d %H:%M", time.localtime(hasta))
    data["aviso"] = str(texto if texto is not None else "")[:200]
    data["t"] = time.strftime("%Y-%m-%d %H:%M")
    
    with open(ruta_limite, "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False)


# ── llamada ──

def orden(agente, pedido, con_herramientas=True, mcp=None, modelo=None):
    """La orden `claude -p` de un agente. PURA. Sin herramientas (modo texto) no puede tocar nada."""
    a = POR_ID[agente]
    cmd = [CLAUDE_BIN, "-p", pedido, "--model", modelo or a["modelo"], "--output-format", "json",
           "--strict-mcp-config", "--mcp-config", json.dumps({"mcpServers": mcp or {}}),
           "--append-system-prompt", sistema(a)]
    if con_herramientas and a["herramientas"]:
        cmd += ["--max-turns", str(a["turnos"]), "--allowedTools", *a["herramientas"], "--disallowedTools", *VETADAS]
    else:
        cmd += ["--max-turns", "1", "--tools", ""]
    return cmd


def json_de_texto(texto):
    """El primer JSON (objeto o lista) de una respuesta, o None. PURA."""
    s = re.sub(r"^```(?:json)?\s*|\s*```$", "", str(texto or "").strip())
    for ini, fin in (("{", "}"), ("[", "]")):
        i, j = s.find(ini), s.rfind(fin)
        if 0 <= i < j:
            try:
                return json.loads(s[i:j + 1], strict=False)
            except ValueError:
                continue
    return None


def _entorno():
    env = dict(os.environ)
    for k in ("ANTHROPIC_API_KEY", "ANTHROPIC_AUTH_TOKEN", "CLAUDE_CODE_OAUTH_TOKEN"):
        env.pop(k, None)
    return env


def _ruta_cerrojo_largo():
    from pathlib import Path
    return Path.home() / ".starseed" / "cerrojos" / "equipo-claude-taller.lock"


def _token():
    try:
        sys.path.insert(0, AQUI)
        from claude_cerrojo import leer_entorno_claude_token
        return leer_entorno_claude_token()
    except Exception:
        return None


def correr_en_grupo(cmd, cwd=None, timeout=None, env=None, **_):
    """Como subprocess.run(capture_output, text), pero en su propio grupo de procesos: si se agota el tiempo se cierra
    el grupo entero (el agente y todo lo que lanzó), para que nunca quede un render huérfano (EQC1205b)."""
    import signal
    p = subprocess.Popen(cmd, cwd=cwd, env=env, stdout=subprocess.PIPE, stderr=subprocess.PIPE, stdin=subprocess.DEVNULL,
                         text=True, start_new_session=True)
    try:
        out, err = p.communicate(timeout=timeout)
    except subprocess.TimeoutExpired:
        for sig in (signal.SIGTERM, signal.SIGKILL):
            try:
                os.killpg(p.pid, sig)
                p.wait(timeout=10)
                break
            except Exception:
                continue
        raise
    return subprocess.CompletedProcess(cmd, p.returncode, out, err)


def llamar(agente, pedido, cwd=None, con_herramientas=True, timeout=900, modelo=None, mcp=None, run=correr_en_grupo,
           casa=None, cerrojo=None):
    """Llama a un agente del equipo. Devuelve {ok, texto, json, error, modelo, segundos, tokens, coste}."""
    a = POR_ID[agente]
    modelo = modelo or a["modelo"]
    descanso = limite_hasta(modelo, casa)
    if descanso:  # LIM1206: con el plan agotado no se llama; el paso espera o va a otro motor
        return {"ok": False, "error": "Claude %s descansa hasta las %s por el límite de uso del plan"
                % (modelo, time.strftime("%H:%M", time.localtime(descanso))), "texto": "", "json": None, "modelo": modelo,
                "limite": True, "limite_hasta": descanso}
    if not puede(modelo, casa):
        return {"ok": False, "error": "presupuesto diario de «%s» agotado (%d): el paso vuelve a Gemini o a la flota"
                % (modelo, topes(casa).get(modelo, 0)), "texto": "", "json": None, "modelo": modelo, "presupuesto": True}
    if cerrojo is None:
        try:
            sys.path.insert(0, AQUI)
            from claude_cerrojo import cerrojo_claude_auto as cerrojo
        except Exception:
            cerrojo = None
    cmd, t0 = orden(agente, pedido, con_herramientas, mcp, modelo), time.time()
    vacia = None if cwd else tempfile.mkdtemp(prefix="equipo-claude-")
    datos, error = {}, None

    def una(env):
        r = run(cmd, cwd=cwd or vacia, capture_output=True, text=True, timeout=timeout, stdin=subprocess.DEVNULL, env=env)
        try:
            return json.loads(r.stdout or "{}")
        except ValueError:
            return {"is_error": True, "result": "salida de claude no es JSON: " + (r.stdout or r.stderr or "")[:200]}
    try:
        largo = con_herramientas and a["turnos"] > 14
        if cerrojo and largo:
            # Las sesiones largas de taller (hasta 40 min) usan su propio cerrojo: no bloquean al director presidente,
            # que comparte el cerrojo corto de `claude` automático; entre sí siguen yendo de una en una.
            ctx = cerrojo(ruta=_ruta_cerrojo_largo(), espera_maxima=timeout * 3)
        else:
            ctx = cerrojo(espera_maxima=max(300, timeout)) if cerrojo else None
        if ctx:
            ctx.__enter__()
        try:
            datos = una(_entorno())
            if datos.get("is_error") and re.search(r"authenticat|401|log ?in", str(datos.get("result")), re.I) and _token():
                datos = una(dict(_entorno(), CLAUDE_CODE_OAUTH_TOKEN=_token()))  # sin llavero (launchd): token largo
        finally:
            if ctx:
                ctx.__exit__(None, None, None)
    except subprocess.TimeoutExpired:
        error = "tiempo agotado (%ds)" % timeout
    except Exception as e:  # noqa: BLE001
        error = "%s: %s" % (type(e).__name__, e)
    finally:
        if vacia:
            shutil.rmtree(vacia, ignore_errors=True)
    texto = "" if error else str(datos.get("result") or "")
    if not error and datos.get("is_error"):
        error, texto = texto[:300] or "error de claude", ""
    fin_lim = fin_de_limite(error) if error else None
    if fin_lim:
        anotar_limite(fin_lim, error or "Claude hit usage limit", modelo, casa)
    uso = datos.get("usage") or {}
    real = next(iter(datos.get("modelUsage") or {}), None)
    salida = {"ok": not error, "error": error, "texto": texto, "json": json_de_texto(texto) if texto else None,
              "modelo": modelo, "modelo_real": real, "agente": agente, "segundos": int(time.time() - t0),
              "tokens": [uso.get("input_tokens") or 0, uso.get("output_tokens") or 0], "coste": datos.get("total_cost_usd") or 0,
              "turnos": datos.get("num_turns")}
    if fin_lim:
        salida["limite"], salida["limite_hasta"] = True, fin_lim
    anotar({"dia": _hoy(), "t": time.strftime("%H:%M:%S"), "agente": agente, "modelo": modelo, "modelo_real": real,
            "ok": salida["ok"], "segundos": salida["segundos"], "tokens": salida["tokens"], "coste": salida["coste"],
            "error": (error or "")[:160]}, casa)
    return salida


# ── llamado con relevo automático (MOT1206A) ──

def _construir_prompt_completo(agente, pedido):
    """Construye el prompt completo (sistema + pedido) para reenviar a otros motores. PURA."""
    a = POR_ID[agente] if isinstance(agente, str) else agente
    return sistema(a) + "\n\n" + pedido


def _extraer_rc_salida(resultado):
    """Extrae (rc, salida) de un resultado de run/correr. Soporta tupla y objeto estilo CompletedProcess."""
    if isinstance(resultado, tuple) and len(resultado) == 2:
        return resultado
    # Objeto con atributos returncode/stdout (como subprocess.CompletedProcess o _R de tests)
    rc = getattr(resultado, "returncode", None)
    salida = getattr(resultado, "stdout", None)
    if rc is not None and salida is not None:
        return rc, salida
    # Fallback: asumir que es la salida directa
    return 0, str(resultado)


def _llamar_agy(prompt, modelo=None, timeout=900, run=None, casa=None):
    """Llama a Antigravity (Gemini) vía agy. Devuelve dict como llamar."""
    try:
        from motores_director import orden_agy, correr, leer_agy
    except Exception:
        return {"ok": False, "error": "motores_director no disponible", "motor": "agy"}
    modelo = modelo or "gemini-4-neon-high"
    cmd = orden_agy(prompt, modelo=modelo, segundos=timeout)
    rc, salida = _extraer_rc_salida((run or correr)(cmd, entrada=None, segundos=timeout))
    datos = leer_agy(salida, rc)
    if datos.get("error"):
        return {"ok": False, "error": datos["error"], "texto": "", "json": None, "modelo": modelo, "motor": "agy"}
    texto = datos.get("texto", "")
    return {"ok": True, "error": None, "texto": texto, "json": json_de_texto(texto), "modelo": modelo, "motor": "agy"}


def _llamar_codex(prompt, modelo=None, timeout=900, run=None, casa=None):
    """Llama a Codex (ChatGPT) vía codex exec. Devuelve dict como llamar."""
    try:
        from motores_director import orden_codex, correr
    except Exception:
        return {"ok": False, "error": "motores_director no disponible", "motor": "codex"}
    modelo = modelo or "gpt-5.6-sol"
    cmd = orden_codex(modelo, ".")
    rc, salida = _extraer_rc_salida((run or correr)(cmd, entrada=prompt, segundos=timeout))
    if rc != 0:
        return {"ok": False, "error": f"codex salió con código {rc}: {salida[:200]}", "texto": "", "json": None, "modelo": modelo, "motor": "codex"}
    try:
        datos = json.loads(salida)
        texto = datos.get("response") or datos.get("result") or salida
    except Exception:
        texto = salida
    return {"ok": True, "error": None, "texto": texto, "json": json_de_texto(texto), "modelo": modelo, "motor": "codex"}


def _llamar_flota(prompt, timeout=900, run=None, casa=None):
    """Llama a la flota gratuita (enjambre). Devuelve dict como llamar."""
    try:
        from motores_director import correr
    except Exception:
        return {"ok": False, "error": "motores_director no disponible", "motor": "flota"}
    cmd = ["starseed-enjambre.py", "encolar", "--tarea", json.dumps({
        "tipo": "analisis", "prompt": prompt, "modelo": "gratuito"
    })]
    rc, salida = _extraer_rc_salida((run or correr)(cmd, segundos=timeout))
    if rc != 0:
        return {"ok": False, "error": f"flota falló: {salida[:200]}", "texto": "", "json": None, "modelo": "flota-gratuita", "motor": "flota"}
    try:
        datos = json.loads(salida)
        texto = datos.get("resultado") or salida
    except Exception:
        texto = salida
    return {"ok": True, "error": None, "texto": texto, "json": json_de_texto(texto), "modelo": "flota-gratuita", "motor": "flota"}


def llamar_con_relevo(agente, pedido, cwd=None, con_herramientas=True, timeout=900, modelo=None, mcp=None,
                      run=None, casa=None, cerrojo=None,
                      llamar_agy_fn=None, llamar_codex_fn=None, llamar_flota_fn=None):
    """Llama a un agente del equipo con relevo automático si Claude descansa o agota presupuesto.

    Orden de relevo: 1) Otro modelo Claude del mismo nivel, 2) Gemini (agy), 3) Codex, 4) Flota.
    Devuelve el resultado de llamar + campos: motor (str), relevo (bool).
    Anota el relevo en uso.jsonl.
    """
    a = POR_ID[agente]
    modelo_ini = modelo or a["modelo"]
    
    # 1. Primera llamada: Claude solicitado
    r = llamar(agente, pedido, cwd=cwd, con_herramientas=con_herramientas, timeout=timeout,
               modelo=modelo_ini, mcp=mcp, run=run, casa=casa, cerrojo=cerrojo)

    if r.get("ok") and not (r.get("limite") or r.get("presupuesto")):
        r["motor"], r["relevo"] = "claude", False
        return r

    # 2. Relevo mismo nivel Claude (fable <-> opus)
    if r.get("limite") or r.get("presupuesto"):
        alt = {"fable": "opus", "opus": "fable"}.get(modelo_ini)
        if alt:
            r_alt = llamar(agente, pedido, cwd=cwd, con_herramientas=con_herramientas, timeout=timeout,
                           modelo=alt, mcp=mcp, run=run, casa=casa, cerrojo=cerrojo)
            if r_alt.get("ok"):
                r_alt["motor"], r_alt["relevo"] = "claude", True
                return r_alt

    # Necesita relevo fuera de Claude: construir prompt completo (sistema + pedido)
    prompt_completo = _construir_prompt_completo(agente, pedido)

    # Funciones de motor por defecto
    agy_fn = llamar_agy_fn or (lambda p: _llamar_agy(p, timeout=timeout, run=run, casa=casa))
    codex_fn = llamar_codex_fn or (lambda p: _llamar_codex(p, timeout=timeout, run=run, casa=casa))
    flota_fn = llamar_flota_fn or (lambda p: _llamar_flota(p, timeout=timeout, run=run, casa=casa))

    # Orden de motores de relevo
    motores_relevo = [
        ("agy", lambda: agy_fn(prompt_completo)),
        ("codex", lambda: codex_fn(prompt_completo)),
        ("flota", lambda: flota_fn(prompt_completo)),
    ]

    for motor_nombre, motor_fn in motores_relevo:
        r2 = motor_fn()
        # Anotar el intento de relevo en uso.jsonl
        anotar({"dia": _hoy(), "t": time.strftime("%H:%M:%S"), "agente": agente, "modelo": r2.get("modelo"),
                "ok": r2.get("ok"), "motor": motor_nombre, "relevo": True,
                "error": (r2.get("error") or "")[:160]}, casa)
        if r2.get("ok"):
            r2["motor"], r2["relevo"] = motor_nombre, True
            return r2

    # Todos fallaron: devolver el último error con info de relevo
    r["motor"], r["relevo"] = "ninguno", True
    r["error"] = (r.get("error") or "") + " | relevo: todos los motores fallaron"
    return r


# ── puerta de verificación visual ──

def pedido_verificacion(piezas, contexto=""):
    """El pedido para la verificadora. `piezas` = [{"archivo": "P01.png", "titulo": …, "criterios": …}]. PURA."""
    lineas = ["- %s · «%s» · criterios: %s" % (p["archivo"], p.get("titulo") or "", p.get("criterios") or "los de la matriz visual")
              for p in piezas]
    return ("Verifica estas piezas de previsualización. Abre CADA archivo con Read (son imágenes en esta carpeta) y míralo de "
            "verdad antes de juzgarlo.\n%s\n\nPIEZAS:\n%s\n\nPara cada una decide con rigor de dirección de fotografía: ¿se entiende "
            "la intención en 2 segundos?, ¿la luz y el color cumplen la fase y el Kelvin indicados?, ¿el lugar es coherente?, "
            "¿hay objetos y entorno reales (no formas sueltas ni marcos vacíos)?, ¿composición con capas y punto de interés "
            "claro?, ¿algún nombre de persona en pantalla (rechazo inmediato)?, ¿serviría como imagen de entrada para generar "
            "vídeo? Responde SOLO con JSON: {\"piezas\": [{\"archivo\": …, \"aprobado\": true|false, \"nota\": 0-10, "
            "\"se_ve\": \"qué se ve realmente, una frase\", \"motivos\": [..], \"correcciones\": [\"cambio concreto y "
            "ejecutable en Blender\", ..]}]}. Aprobado exige nota ≥ 7 y ningún motivo grave."
            % (contexto, "\n".join(lineas)))


def verificar_visual(carpeta, piezas, contexto="", ancho=1280, llamar_fn=None, timeout=1200):
    """Copia reducida de las imágenes a una carpeta temporal y pide el veredicto a «verificacion-visual»."""
    tmp = tempfile.mkdtemp(prefix="verificar-")
    try:
        vivas = []
        for p in piezas:
            origen = os.path.join(carpeta, p["archivo"])
            if not os.path.exists(origen):
                continue
            destino = os.path.join(tmp, os.path.basename(p["archivo"]))
            r = subprocess.run(["sips", "-Z", str(ancho), origen, "--out", destino], capture_output=True)
            if r.returncode != 0:
                shutil.copy(origen, destino)
            vivas.append(dict(p, archivo=os.path.basename(p["archivo"])))
        if not vivas:
            return {"ok": False, "error": "ninguna imagen encontrada", "piezas": []}
        r = (llamar_fn or llamar)("verificacion-visual", pedido_verificacion(vivas, contexto), cwd=tmp, timeout=timeout)
        lista = ((r.get("json") or {}).get("piezas") if isinstance(r.get("json"), dict) else None) or []
        return {"ok": bool(r.get("ok") and lista), "error": r.get("error") or (None if lista else "sin veredicto JSON"),
                "piezas": lista, "verificado_por": "claude/%s · verificacion-visual" % (r.get("modelo_real") or r.get("modelo")),
                "segundos": r.get("segundos"), "t": time.strftime("%Y-%m-%d %H:%M")}
    finally:
        shutil.rmtree(tmp, ignore_errors=True)


# ── los mismos agentes como subagentes de Claude Code (.claude/agents) ──

def exportar(destino=None):
    destino = destino or os.path.join(REPO, ".claude", "agents")
    os.makedirs(destino, exist_ok=True)
    for a in EQUIPO:
        herr = ", ".join(h for h in a["herramientas"] if not h.startswith("Bash(")) + (", Bash" if any(
            h.startswith("Bash(") for h in a["herramientas"]) else "")
        cab = ["---", "name: " + a["id"], "description: %s (%s · MetaGenesis, equipo de producción audiovisual). %s"
               % (a["nombre"], a["area"], a["que"].replace("\n", " ")), "model: " + a["modelo"]]
        if herr.strip(", "):
            cab.append("tools: " + herr.strip(", "))
        cab.append("---")
        with open(os.path.join(destino, a["id"] + ".md"), "w", encoding="utf-8") as f:
            f.write("\n".join(cab) + "\n\n" + sistema(a) + "\n\nRegistro y reglas de uso: scripts/puente/equipo_claude.py y "
                    "architecture/equipo-claude-produccion-1205.md. Arsenal: architecture/arsenal-audiovisual-1205.md.\n")
    return destino


def main(argv):
    if "--exportar" in argv:
        print(exportar())
    elif "--presupuesto" in argv:
        print(json.dumps({"tope": topes(), "usados_hoy": usados()}, ensure_ascii=False))
    elif "--llamar" in argv:
        i = argv.index("--llamar")
        r = llamar(argv[i + 1], argv[i + 2], con_herramientas=False)
        print(json.dumps({k: r[k] for k in ("ok", "error", "modelo_real", "segundos", "tokens")}, ensure_ascii=False))
        print(r.get("texto") or "")
    elif "--verificar" in argv:
        i = argv.index("--verificar")
        print(json.dumps(verificar_visual(argv[i + 1], json.load(open(argv[i + 2]))), ensure_ascii=False, indent=1))
    else:
        for a in EQUIPO:
            print("%-26s %-7s %-10s %s" % (a["id"], a["modelo"], a["nivel"], a["nombre"]))
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
