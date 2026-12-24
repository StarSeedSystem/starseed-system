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
from datetime import datetime

AQUI = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(os.path.dirname(AQUI))
sys.path.insert(0, AQUI)
import nivelador_claude  # noqa: E402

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
       "final de etapa, resuelve conflictos entre áreas y decide qué se le enseña a Maggasukha y en qué orden.", herramientas=L,
       etapas=["ps"]),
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
    """Tope diario por modelo, escalado por el nivelador de potencia; `presupuesto.json` manda sobre los dos."""
    nivel = nivelador_claude.ajustes()
    t = {m: nivelador_claude.tope(n, nivel) for m, n in TOPE_DIA.items()}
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
#: «You've hit your 5-hour limit · resets 2:40am (America/Mexico_City)» y, con fecha,
#: «You've hit your Fable limit · resets Dec 12 at 4am (America/Mexico_City)»: el plan de Claude se agota por ventanas.
#: Mientras dura, cada llamada falla y un taller entero «termina bien» sin haber hecho nada (pasó el 06-12 a las 00:22).
RE_LIMITE = re.compile(r"hit your .{0,40}limit|usage limit", re.I)
#: «resets Dec 12 at 4am (Zona)» · «resets 2:40am (Zona)» · «resets 4am»: mes y día opcionales, hora, am/pm y zona (LIM1206B).
RE_REINICIO = re.compile(
    r"resets?\s+(?:on\s+)?(?:(?P<mes>jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s+"
    r"(?P<dia>\d{1,2})(?:st|nd|rd|th)?\s*,?\s*)?(?:at\s+)?"
    r"(?P<hora>\d{1,2})(?::(?P<min>\d{2}))?\s*(?P<ampm>am|pm)?(?:\s*\((?P<zona>[A-Za-z_+-]+(?:/[A-Za-z_+-]+)?)\))?",
    re.I)
MESES = {"jan": 1, "feb": 2, "mar": 3, "apr": 4, "may": 5, "jun": 6,
         "jul": 7, "aug": 8, "sep": 9, "oct": 10, "nov": 11, "dec": 12}


def _epoch_de_reinicio(y, mo, d, h, mi, zona=None):
    """PURA-ish. epoch de esa fecha-hora en `zona` (IANA, por ZoneInfo); sin zona o sin tzdata, hora local."""
    if zona:
        try:
            from zoneinfo import ZoneInfo
            return datetime(y, mo, d, h, mi, tzinfo=ZoneInfo(zona)).timestamp()
        except Exception:  # noqa: BLE001 — zona desconocida o tzdata ausente: hora local
            pass
    return time.mktime((y, mo, d, h, mi, 0, 0, 0, -1))


def fin_de_limite(texto, ahora=None):
    """PURA. Si `texto` es el aviso de límite del plan, la hora (epoch) en que se reinicia, con 3 minutos de margen; si
    trae fecha («Dec 12 at 4am (America/Mexico_City)») la interpreta con su zona horaria; si no trae fecha, hoy a esa
    hora (o mañana si ya pasó); si no trae hora, una hora desde ahora. None si no es un aviso de límite."""
    if not RE_LIMITE.search(str(texto or "")):
        return None
    ahora = time.time() if ahora is None else ahora
    m = RE_REINICIO.search(str(texto))
    if not m:
        return ahora + 3600
    h = int(m.group("hora"))
    mi = int(m.group("min") or 0)
    ampm = (m.group("ampm") or "").lower()
    if ampm == "pm" and h < 12:
        h += 12
    elif ampm == "am" and h == 12:
        h = 0
    lt = time.localtime(ahora)
    if m.group("mes"):  # LIM1206B: reinicio con fecha («resets Dec 12 at 4am»), en su zona horaria
        fin = _epoch_de_reinicio(lt.tm_year, MESES[m.group("mes")[:3].lower()], int(m.group("dia")), h, mi, m.group("zona"))
        if fin <= ahora:  # la fecha ya pasó: es del año que viene
            fin = _epoch_de_reinicio(lt.tm_year + 1, MESES[m.group("mes")[:3].lower()], int(m.group("dia")), h, mi, m.group("zona"))
    else:  # solo hora: hoy a esa hora (hora local, como siempre); si ya pasó, mañana
        fin = time.mktime((lt.tm_year, lt.tm_mon, lt.tm_mday, h, mi, 0, 0, 0, -1))
        return (fin if fin > ahora else fin + 86400) + 180
    return fin + 180


def limite_hasta(casa=None, modelo=None, ahora=None):
    """Hasta cuándo (epoch) descansa un modelo por el límite del plan; 0 si está libre.
    - Si `modelo` es None (predeterminado), devuelve el primer modelo que siga descansando
      (compatibilidad con llamadas `limite_hasta(casa)`).
    - Si `modelo` se da, devuelve el límite específico de ese modelo (LIM1206B)."""
    ahora = time.time() if ahora is None else ahora
    try:
        with open(os.path.join(casa or CASA, "limite.json"), encoding="utf-8") as f:
            data = json.load(f)
    except (OSError, ValueError, TypeError, AttributeError):
        return 0
    if not isinstance(data, dict):
        return 0
    if modelo is None:  # sin modelo: ¿algún modelo sigue descansando? (LIM1206 compat)
        for m in ("fable", "opus", "sonnet", "haiku"):
            if float(data.get(m) or 0) > ahora:
                return float(data[m])
        return 0
    return float(data.get(modelo) or 0) if float(data.get(modelo) or 0) > ahora else 0


def anotar_limite(hasta, texto="", modelo=None, casa=None):
    """Guarda el límite POR MODELO (LIM1206): fable, opus, sonnet o haiku; cada uno descansa solo lo suyo."""
    os.makedirs(casa or CASA, exist_ok=True)
    ruta = os.path.join(casa or CASA, "limite.json")
    try:
        with open(ruta, encoding="utf-8") as f:
            data = json.load(f)
    except (OSError, ValueError):
        data = {}
    if not isinstance(data, dict):
        data = {}
    m = modelo or "claude"
    data[m] = hasta
    data[m + "_hasta_texto"] = time.strftime("%Y-%m-%d %H:%M", time.localtime(hasta))
    data[m + "_aviso"] = str(texto)[:200]
    data["t"] = time.strftime("%Y-%m-%d %H:%M")
    with open(ruta, "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False)


# ── llamada ──

def orden(agente, pedido, con_herramientas=True, mcp=None, modelo=None):
    """La orden `claude -p` de un agente. PURA. Sin herramientas (modo texto) no puede tocar nada."""
    a = POR_ID[agente]
    cmd = [CLAUDE_BIN, "-p", pedido, "--model", nivelador_claude.id_modelo(modelo or a["modelo"]), "--output-format", "json",
           "--strict-mcp-config", "--disable-slash-commands", "--mcp-config", json.dumps({"mcpServers": mcp or {}}),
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


def llamar(agente, pedido, cwd=None, con_herramientas=True, timeout=900, modelo=None, mcp=None, run=None,
           casa=None, cerrojo=None):
    """Llama a un agente del equipo. Devuelve {ok, texto, json, error, modelo, segundos, tokens, coste}."""
    a = POR_ID[agente]
    modelo = modelo or a["modelo"]

    # 1. Verificar límite (ANTES de ejecutar; LIM1206B: límite por modelo)
    descanso = limite_hasta(casa=casa, modelo=modelo)
    if descanso:
        return {"ok": False, "error": "Modelo «%s» descansa hasta las %s por el límite de uso del plan"
                % (modelo, time.strftime("%H:%M", time.localtime(descanso))), "texto": "", "json": None,
                "modelo": modelo, "limite": True, "limite_hasta": descanso}

    # 2. Verificar presupuesto
    if not puede(modelo, casa):
        return {"ok": False, "error": "presupuesto diario de «%s» agotado (%d): el paso vuelve a Gemini o a la flota"
                % (modelo, topes(casa).get(modelo, 0)), "texto": "", "json": None, "modelo": modelo, "presupuesto": True}
    
    if run is None:
        run = correr_en_grupo
        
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
        anotar_limite(fin_lim, error or "", modelo, casa)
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


def otro_modelo_de_nivel(agente, modelo):
    """PURA. Otro modelo Claude del mismo nivel que `agente`, para el relevo interno (LIM1206B: fable → opus).
    None si el nivel no tiene otro modelo (producción solo sonnet, apoyo solo haiku)."""
    a = POR_ID[agente] if isinstance(agente, str) else agente
    otros = sorted({x["modelo"] for x in EQUIPO if x["nivel"] == a["nivel"] and x["modelo"] != modelo})
    return otros[0] if otros else None


def llamar_con_relevo(agente, pedido, cwd=None, con_herramientas=True, timeout=900, modelo=None, mcp=None,
                      run=None, casa=None, cerrojo=None,
                      llamar_agy_fn=None, llamar_codex_fn=None, llamar_flota_fn=None, solo_claude=False):
    """Llama a un agente del equipo con relevo automático si Claude descansa o agota presupuesto.

    `solo_claude`: para lo que exige abrir archivos de la carpeta (mirar imágenes, renderizar). Los motores de relevo
    solo reciben texto, así que juzgarían sin ver: aquí no se releva fuera de Claude y el fallo se devuelve tal cual.

    Orden de relevo: 0) LIM1206B: si el modelo descansa por límite, OTRO Claude del mismo nivel (fable → opus);
    1) Gemini vía Antigravity (agy), 2) Codex si tiene crédito, 3) Flota gratuita.
    Devuelve el resultado de llamar + campos: motor (str), relevo (bool).
    Anota el relevo en uso.jsonl.
    """
    # 1. Primera llamada: Claude
    r = llamar(agente, pedido, cwd=cwd, con_herramientas=con_herramientas, timeout=timeout,
               modelo=modelo, mcp=mcp, run=run, casa=casa, cerrojo=cerrojo)

    if r.get("ok"):
        r["motor"], r["relevo"] = "claude", False
        return r

    # 2. LIM1206B: si el modelo pedido descansa, probar otro Claude del mismo nivel antes de salir de casa
    if r.get("limite"):
        alterno = otro_modelo_de_nivel(agente, r.get("modelo") or modelo)
        if alterno:
            r2 = llamar(agente, pedido, cwd=cwd, con_herramientas=con_herramientas, timeout=timeout,
                        modelo=alterno, mcp=mcp, run=run, casa=casa, cerrojo=cerrojo)
            if r2.get("ok"):
                r2["motor"], r2["relevo"] = "claude", True
                return r2

    if solo_claude:
        r["motor"], r["relevo"] = "claude", False
        return r

    # Necesita relevo: construir prompt completo (sistema + pedido)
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

NOTA_MINIMA = 7

# CAL1224 · lo que delata una pieza hecha «a máquina», escrito para poder comprobarlo mirando el fotograma
SENALES_GENERICO = (
    "brillo, partículas, haces de luz o degradado sin una fuente ni un motivo en la escena",
    "todo centrado y simétrico sin que la idea lo pida, sin primer término ni jerarquía",
    "elementos hermanos clonados (tarjetas, hojas, personas o edificios iguales) donde debería haber variedad",
    "vidrio o interfaz flotando sin nada reconocible detrás y sin función",
    "color de otra fase o un acento que no significa nada",
    "anatomía, manos, objetos o textos deformados",
    "podría ser de cualquier marca: nada en el plano cuenta la idea concreta de este guion",
)


def pedido_verificacion(piezas, contexto="", referencias=()):
    """El pedido para la verificadora. `piezas` = [{"archivo": "P01.png", "titulo": …, "criterios": …}]. PURA."""
    lineas = ["- %s · «%s» · criterios: %s" % (p["archivo"], p.get("titulo") or "", p.get("criterios") or "los de la matriz visual")
              for p in piezas]
    return ("Verifica estas piezas de previsualización. Abre CADA archivo con Read (son imágenes en esta carpeta) y míralo de "
            "verdad antes de juzgarlo.\n%s\n\nPIEZAS:\n%s\n\nPara cada una decide con rigor de dirección de fotografía: ¿se entiende "
            "la intención en 2 segundos?, ¿la luz y el color cumplen la fase y el Kelvin indicados?, ¿el lugar es coherente?, "
            "¿hay objetos y entorno reales (no formas sueltas ni marcos vacíos)?, ¿composición con capas y punto de interés "
            "claro?, ¿algún nombre de persona en pantalla (rechazo inmediato)?, ¿serviría como imagen de entrada para generar "
            "vídeo?\n\nSEÑALES DE PIEZA GENÉRICA (di cuáles ves y dónde):\n%s\n%s\nResponde SOLO con JSON: {\"piezas\": "
            "[{\"archivo\": …, \"aprobado\": true|false, \"nota\": 0-10, "
            "\"se_ve\": \"qué se ve realmente, una frase\", \"motivos\": [..], \"graves\": [\"motivo que impide usarla; "
            "vacío si no hay\", ..], \"genericas\": [\"señal y dónde\", ..], \"correcciones\": [\"cambio concreto y "
            "ejecutable en Blender\", ..]}]}. Aprobado exige nota ≥ %d, ningún motivo grave y menos de dos señales genéricas."
            % (contexto, "\n".join(lineas), "\n".join("- " + s for s in SENALES_GENERICO),
               ("\nCONTINUIDAD: abre también %s (plano ya aprobado, no lo juzgues) y comprueba que luz, paleta, escala y objetos "
                "que se repiten encajan con él; una ruptura sin motivo en el guion es grave.\n" % ", ".join(referencias))
               if referencias else "", NOTA_MINIMA))


def veredicto_firme(pieza):
    """PURA. Aplica en código lo que el pedido exige: sin nota legible, con nota baja o con motivos graves no hay aprobado.
    Devuelve la pieza con `aprobado` booleano y, si se corrige a la modelo, el porqué en `motivos`."""
    p = dict(pieza)
    nota = p.get("nota")
    numero = isinstance(nota, (int, float)) and not isinstance(nota, bool)
    frenos = []
    if not numero:
        frenos.append("el veredicto no trae una nota numérica")
    elif not NOTA_MINIMA <= nota <= 10:
        frenos.append("nota %s: hace falta un %d como mínimo" % (nota, NOTA_MINIMA))
    for clave, tope in (("graves", 1), ("genericas", 2)):
        v = p.get(clave) or []
        v = v if isinstance(v, list) else [v]
        if len(v) >= tope:
            frenos.append("%s: %s" % ("motivos graves" if clave == "graves" else "señales genéricas", "; ".join(map(str, v))))
    if p.get("aprobado") is True and frenos:
        previos = p.get("motivos") or []
        p["motivos"] = (previos if isinstance(previos, list) else [previos]) + frenos
    p["aprobado"] = p.get("aprobado") is True and not frenos
    return p


def verificar_visual(carpeta, piezas, contexto="", ancho=1280, llamar_fn=None, timeout=1200, referencias=()):
    """Copia reducida de las imágenes a una carpeta temporal y pide el veredicto a «verificacion-visual»."""
    tmp = tempfile.mkdtemp(prefix="verificar-")
    try:
        def reducir(origen, nombre):
            destino = os.path.join(tmp, nombre)
            try:
                rc = subprocess.run(["sips", "-Z", str(ancho), origen, "--out", destino], capture_output=True).returncode
            except OSError:  # sips solo existe en macOS
                rc = 1
            if rc != 0:
                shutil.copy(origen, destino)
        vivas = []
        for p in piezas:
            origen = os.path.join(carpeta, p["archivo"])
            if not os.path.exists(origen):
                continue
            reducir(origen, os.path.basename(p["archivo"]))
            vivas.append(dict(p, archivo=os.path.basename(p["archivo"])))
        if not vivas:
            return {"ok": False, "error": "ninguna imagen encontrada", "piezas": []}
        refs = []
        for i, ruta in enumerate(referencias or (), 1):
            if os.path.isfile(ruta):
                refs.append("referencia-%d%s" % (i, os.path.splitext(ruta)[1]))
                reducir(ruta, refs[-1])
        r = (llamar_fn or llamar)("verificacion-visual", pedido_verificacion(vivas, contexto, refs), cwd=tmp, timeout=timeout)
        crudas = (r.get("json") or {}).get("piezas") if isinstance(r.get("json"), dict) else None
        # solo cuentan los veredictos de lo que se pidió mirar, por su nombre de archivo
        pedidas = {p["archivo"] for p in vivas}
        lista = [veredicto_firme(p) for p in (crudas if isinstance(crudas, list) else [])
                 if isinstance(p, dict) and os.path.basename(str(p.get("archivo") or "")) in pedidas]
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
