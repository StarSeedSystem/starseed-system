#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""escritor_claude_plan.py · escritor Claude para tareas de planificación.

Integra `claude -p` como un escritor para tareas que requieren planeamiento:
- Generar planes de implementación
- Escribir documentación técnica  
- Analizar requisitos

Claude Code solo escribe con herramientas si:
1. La semana NO pasa del 85% de cupo (salvo que el dueño lo levante con `presupuesto_claude.py levantar`)
2. La sesión de 5 h está bajo el 90% de uso
3. No hay claves API de Anthropic en el entorno de la tarea

(SUP1128F, 28-11) La semana y la sesión salen de la lectura declarada (`~/.starseed/limites-claude.json`,
la de `limites_claude.py declarar`: el panel de claude.ai o el lector de `claude -p /usage`), que se
renueva sola si es vieja, y se miran EN VIVO (`claude_disponible_ahora`). Antes se buscaba «weekly» en
`claude auth status`, que no lo trae, y se miraba una vez al arrancar: el 27-11 el enjambre escribía
con claude/* con la semana al 97–98 %.

Modelo recomendado: sonnet para escribir, opus solo para fallos difíciles.
Modo «plan»: genera plan estructurado sin escribir código inmediato.
Modo «escribir»: escribe y pasa las mismas puertas (tsc → vitest → revisión).

Contrato: devuelve (rc, salida) como los otros escritores.
"""

from __future__ import annotations

import importlib.util
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import time
from datetime import datetime, timedelta, timezone
from typing import Optional

SEGUNDOS_ESCRITURA_CLAUDE = 1500
CODIGO_SIN_CAMBIOS = 0
CODIGO_FALLO = 1
CODIGO_TIMEOUT = 124

PISTAS_CUOTA = (
    "rate limit",
    "limit exceeded",
    "too many requests",
    "429",
    "quota",
    "daily limit",
    "credits exhausted",
)

PISTAS_SESION = (
    "not authenticated",
    "unauthorized",
    "invalid api key",
    "expired",
    "session",
    "login required",
)

PISTAS_CUPO_SEMANA = "semana pasada del 85%"
PISTAS_SESION_90 = "sesión del 90%"

# ── El freno del cupo (SUP1128F) ─────────────────────────────────────────────────────────────────
UMBRAL_SEMANA_PCT = 85.0
#: (2026-12-05, DIR1205G) Era 90. Con dos escritores Sonnet a la vez la sesión de 5 h pasó del 42 % al 100 %
#: en 45 min (13:18 → 14:04) y la dirección se quedó sin Claude hasta las 16:30: nadie dirigió ni reparó
#: en dos horas y media. El enjambre se para en el 60 %; el 40 % restante es para dirigir y para el dueño.
UMBRAL_SESION_PCT = 60.0
SEGUNDOS_CACHE_CUPO = 60
SEGUNDOS_CACHE_SESION_CLI = 30 * 60
SEGUNDOS_CACHE_SESION_CLI_FALLO = 5 * 60
MINUTOS_LECTURA_VIEJA = 60
SEGUNDOS_ENTRE_RENOVACIONES = 30 * 60


def _ruta_limites() -> str:
    """Se resuelve al llamar (no al importar): las pruebas y otros HOME pueden cambiarla."""
    return os.path.expanduser(os.environ.get("STARSEED_LIMITES_CLAUDE", "~/.starseed/limites-claude.json"))


def _ruta_anulacion() -> str:
    return os.path.expanduser(os.environ.get("STARSEED_PRESUPUESTO_ANULACION",
                                             "~/.starseed/presupuesto-claude-anulacion.json"))


def _fecha(texto) -> Optional[datetime]:
    """PURA. Fecha ISO → datetime con zona («Z» = UTC; sin zona, UTC). None si no se entiende."""
    if not texto or not isinstance(texto, str):
        return None
    try:
        f = datetime.fromisoformat(texto.strip().replace("Z", "+00:00"))
    except ValueError:
        return None
    return f if f.tzinfo else f.replace(tzinfo=timezone.utc)


def _leer_json(ruta: str) -> Optional[dict]:
    try:
        with open(ruta, encoding="utf-8") as f:
            d = json.load(f)
        return d if isinstance(d, dict) else None
    except (OSError, ValueError):
        return None


def leer_lecturas(ruta: Optional[str] = None) -> dict:
    """Las lecturas declaradas de los límites ({} si no hay archivo o no se entiende). Nunca lanza."""
    return _leer_json(ruta or _ruta_limites()) or {}


def leer_anulacion(ruta: Optional[str] = None) -> Optional[dict]:
    """La anulación fechada de `presupuesto_claude.py levantar` (None si no hay). Nunca lanza."""
    return _leer_json(ruta or _ruta_anulacion())


def _ultima_lectura(datos) -> dict:
    lecturas = datos.get("lecturas") if isinstance(datos, dict) else None
    for lec in reversed(lecturas if isinstance(lecturas, list) else []):
        if isinstance(lec, dict) and _fecha(lec.get("t")):
            return lec
    return {}


def pct_declarado(datos, campo: str, ahora: datetime) -> Optional[float]:
    """PURA. El % de `campo` («semana» o «sesion») en la última lectura declarada.

    0 si su reinicio ya pasó (la ventana se renovó); None si esa lectura no lo trae. Una lectura
    vieja vale como suelo: hasta el reinicio, el % solo sube."""
    lec = _ultima_lectura(datos)
    valor = lec.get(campo + "_pct")
    if valor is None or isinstance(valor, bool):
        return None
    try:
        pct = float(valor)
    except (TypeError, ValueError):
        return None
    reinicio = _fecha(lec.get(campo + "_reinicio"))
    if reinicio is not None and reinicio <= ahora:
        return 0.0
    return pct


def minutos_desde_lectura(datos, ahora: datetime) -> Optional[float]:
    """PURA. Minutos desde la última lectura declarada (None si no hay ninguna)."""
    t = _fecha(_ultima_lectura(datos).get("t"))
    return None if t is None else max(0.0, (ahora - t).total_seconds() / 60)


def anulacion_vigente(anulacion, ahora: datetime, reinicio_semana: Optional[datetime]) -> bool:
    """PURA. La regla de `presupuesto_claude.anulacion_vigente`: vale mientras «hasta» no pase y la
    semana que la originó siga siendo la actual."""
    if not isinstance(anulacion, dict):
        return False
    hasta = _fecha(anulacion.get("hasta"))
    if hasta is None or hasta <= ahora:
        return False
    if reinicio_semana is not None and reinicio_semana > hasta + timedelta(minutes=1):
        return False
    return True


#: (2026-12-05, DIR1205E) El ritmo de la semana. El 85 % solo decía «para cuando ya casi no queda»: la
#: semana del 28-11 los escritores del enjambre y las sesiones se la comieron entera el miércoles 03-12,
#: y hasta el sábado 05-12 a las 04:00 no hubo Claude para nadie — ni presidente, ni directores, ni
#: reparaciones: lo roto se quedó roto dos días. Ahora el enjambre tiene un tope que SUBE con los días:
#: RITMO_BASE_PCT recién reiniciada la semana y el 85 % de siempre desde RITMO_LIBRE_DIAS antes del
#: reinicio (ahí lo que quede ya no se puede guardar). Lo que el enjambre no gasta queda para dirigir.
RITMO_BASE_PCT = 20.0
RITMO_LIBRE_DIAS = 1.0
DIAS_SEMANA_CLAUDE = 7.0


def tope_semana_por_ritmo(reinicio: Optional[datetime], ahora: datetime) -> float:
    """PURA. Hasta qué % de la semana pueden llegar AHORA los escritores del enjambre.

    Línea recta de RITMO_BASE_PCT (al empezar la semana) a UMBRAL_SEMANA_PCT (RITMO_LIBRE_DIAS antes
    del reinicio). Sin fecha de reinicio o con ella ya pasada, el tope de siempre: no se frena a ciegas."""
    if reinicio is None:
        return UMBRAL_SEMANA_PCT
    quedan_dias = (reinicio - ahora).total_seconds() / 86400.0
    if quedan_dias <= RITMO_LIBRE_DIAS:
        return UMBRAL_SEMANA_PCT
    tramo = DIAS_SEMANA_CLAUDE - RITMO_LIBRE_DIAS
    avance = min(1.0, max(0.0, (DIAS_SEMANA_CLAUDE - quedan_dias) / tramo))
    return RITMO_BASE_PCT + (UMBRAL_SEMANA_PCT - RITMO_BASE_PCT) * avance


_NIVELADOR = {"mod": None, "mirado": False}
#: (NIV1222A) tid → especialista de Claude que escribe esa tarea (lo fija el orquestador).
_ESPECIALISTA = {}


def nivelador():
    """(NIV1222A) El módulo `scripts/puente/nivelador_claude.py`, o None si esta copia no lo encuentra."""
    if not _NIVELADOR["mirado"]:
        _NIVELADOR["mirado"] = True
        ruta = _ruta_puente("nivelador_claude.py")
        if ruta:
            try:
                spec = importlib.util.spec_from_file_location("nivelador_claude_escritor", ruta)
                mod = importlib.util.module_from_spec(spec)
                spec.loader.exec_module(mod)
                _NIVELADOR["mod"] = mod
            except Exception:  # noqa: BLE001 — sin nivelador, las reglas de siempre
                _NIVELADOR["mod"] = None
    return _NIVELADOR["mod"]


def nivel_actual():
    """Los ajustes del nivelador en este momento, o None (reglas de siempre)."""
    mod = nivelador()
    try:
        return mod.ajustes() if mod else None
    except Exception:  # noqa: BLE001
        return None


def veredicto_por_nivel(semana, sesion, ritmo: float, nivel: dict) -> tuple:
    """PURA. (puede, motivo) con el nivelador puesto: mandan los umbrales del nivel."""
    nombre = "nivel %s" % str(nivel.get("nombre") or "").lower()
    if not nivel.get("activo"):
        return False, "Claude está apagado en el nivelador"
    tope = min(nivel["semana"], ritmo) if nivel["ritmo"] else nivel["semana"]
    if semana is not None and semana >= tope:
        return False, "semana al %g %% (%s: hasta el %.0f %%)" % (semana, nombre, tope)
    if sesion is not None and sesion >= nivel["sesion"]:
        return False, "sesión de 5 h al %g %% (%s: hasta el %g %%)" % (sesion, nombre, nivel["sesion"])
    return True, "%s · semana %s · sesión %s" % (
        nombre, "sin lectura" if semana is None else "al %g %%" % semana,
        "sin lectura" if sesion is None else "al %g %%" % sesion)


def veredicto_cupo(datos, ahora: datetime, anulacion=None, nivel=None) -> tuple:
    """PURA. (puede, motivo) según la lectura declarada.

    No con la semana ≥ 85 % ni por encima del ritmo de la semana (`tope_semana_por_ritmo`), salvo la
    anulación vigente del dueño («gastar hasta el reinicio», que levanta las dos); ni con la sesión de
    5 h ≥ 90 % (deja margen al dueño y vuelve sola al renovarse la ventana; la anulación no la
    levanta). Sin lectura, sí: no se frena a ciegas. Con `nivel` (NIV1222A) mandan los umbrales del nivelador."""
    semana = pct_declarado(datos, "semana", ahora)
    sesion = pct_declarado(datos, "sesion", ahora)
    reinicio = _fecha(_ultima_lectura(datos).get("semana_reinicio"))
    ritmo = tope_semana_por_ritmo(reinicio, ahora)
    if nivel:
        return veredicto_por_nivel(semana, sesion, ritmo, nivel)
    if semana is not None and semana >= min(UMBRAL_SEMANA_PCT, ritmo):
        if anulacion_vigente(anulacion, ahora, reinicio):
            semana_txt = "semana al %g %%, límite levantado por el dueño hasta %s" % (semana, anulacion.get("hasta"))
        elif semana >= UMBRAL_SEMANA_PCT:
            return False, "semana al %g %% (freno en el %g %%)" % (semana, UMBRAL_SEMANA_PCT)
        else:
            return False, ("semana al %g %% y a esta altura el enjambre llega hasta el %.0f %% "
                           "(ritmo: que Claude dure toda la semana)" % (semana, ritmo))
    elif semana is None:
        semana_txt = "sin lectura declarada de la semana"
    else:
        semana_txt = "semana al %g %%" % semana
    if sesion is not None and sesion >= UMBRAL_SESION_PCT:
        return False, "sesión de 5 h al %g %% (freno en el %g %%)" % (sesion, UMBRAL_SESION_PCT)
    return True, semana_txt + ("" if sesion is None else ", sesión al %g %%" % sesion)


_ULTIMA_RENOVACION = {"t": 0.0}


def _ruta_puente(nombre: str) -> Optional[str]:
    """`scripts/puente/<nombre>`: el de STARSEED_ROOT, el de al lado (repo) o el main de la Mac."""
    candidatos = []
    if os.environ.get("STARSEED_ROOT"):
        candidatos.append(os.path.join(os.environ["STARSEED_ROOT"], "scripts", "puente", nombre))
    candidatos.append(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "puente", nombre))
    candidatos.append(os.path.expanduser("~/Documents/starseed-os-main/scripts/puente/%s" % nombre))
    for ruta in candidatos:
        if os.path.isfile(ruta):
            return os.path.abspath(ruta)
    return None


def _ruta_lector() -> Optional[str]:
    return _ruta_puente("lector_limites_claude.py")


def _lanzar_lector() -> bool:
    """Lanza en segundo plano el lector de `claude -p /usage` (orden local del CLI: no llama al modelo
    ni gasta cupo), que declara la lectura con `limites_claude.py declarar`. Sin claves de la API en el
    entorno (con ellas, el CLI no da los límites del plan). No espera."""
    ruta = _ruta_lector()
    if not ruta or not shutil.which("claude"):
        return False
    subprocess.Popen([sys.executable, ruta], cwd="/tmp", stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL,
                     stderr=subprocess.DEVNULL, start_new_session=True, env=entorno_claude())
    return True


def renovar_lectura_si_vieja(datos, ahora: datetime, lanzar=None, reloj=time.time) -> bool:
    """Con la lectura declarada de más de MINUTOS_LECTURA_VIEJA (o sin ninguna) lanza el lector, para que
    la mirada siguiente la vea fresca; como mucho una vez cada SEGUNDOS_ENTRE_RENOVACIONES. Nunca lanza."""
    hace = minutos_desde_lectura(datos, ahora)
    if hace is not None and hace <= MINUTOS_LECTURA_VIEJA:
        return False
    t = reloj()
    if _ULTIMA_RENOVACION["t"] and 0 <= t - _ULTIMA_RENOVACION["t"] < SEGUNDOS_ENTRE_RENOVACIONES:
        return False
    _ULTIMA_RENOVACION["t"] = t
    try:
        return bool((lanzar or _lanzar_lector)())
    except Exception:  # noqa: BLE001
        return False


def lector_limites_claude() -> dict:
    """La sesión del CLI (`claude auth status`).

    Devuelve: {"porcentaje_uso": float, "resta_horas": int, "valido": bool}
    Si falla, devuelve {"valido": False}. (SUP1128F) Esa salida NO trae el semanal: el cupo sale de la
    lectura declarada (`veredicto_cupo`); aquí solo se mira si hay sesión.
    """
    try:
        r = subprocess.run(
            ["claude", "auth", "status"],
            capture_output=True,
            text=True,
            timeout=10
        )
        # (SUP1128F) Hoy la salida es JSON y «loggedIn» manda: con la sesión cerrada antes salía «válido».
        try:
            estado = json.loads(r.stdout or "")
        except (TypeError, ValueError):
            estado = None
        if not (r.stdout or "").strip() and not (r.stderr or "").strip():
            return {"valido": False, "sin_respuesta": True}
        if isinstance(estado, dict) and "loggedIn" in estado:
            return {"porcentaje_uso": 0, "resta_horas": 0, "valido": bool(estado.get("loggedIn"))}
        salida = r.stdout + r.stderr
        # Check for session expiration messages
        if any(p in salida.lower() for p in PISTAS_SESION):
            return {"porcentaje_uso": 100, "resta_horas": 0, "valido": False}
        if "weekly" in salida.lower():
            porcentaje = 0
            for partida in salida.split():
                if "%" in partida:
                    try:
                        porcentaje = float(partida.replace("%", ""))
                    except ValueError:
                        pass
            return {
                "porcentaje_uso": porcentaje,
                "resta_horas": 0,
                "valido": porcentaje < 85
            }
        if "session" in salida.lower() and "90" in salida:
            return {
                "porcentaje_uso": 90,
                "resta_horas": 0,
                "valido": False
            }
        return {"porcentaje_uso": 0, "resta_horas": 0, "valido": True}
    except (subprocess.TimeoutExpired, OSError):
        # (CAP1222A) La máquina no llegó a contestar: eso no dice nada de la sesión.
        return {"valido": False, "sin_respuesta": True}
    except Exception:
        return {"valido": False}


def sesion_cli_valida(limite: dict) -> bool:
    """PURA (CAP1222A). Solo un «no» claro del CLI cierra la puerta.

    El 22-12, con la Mac sin memoria, `claude auth status` pasaba de los 10 s y eso se leía como «sin sesión»: de 16:29
    a 17:02 el carril de la nube no lanzó nada con el plan al 5 %. Sin respuesta se sigue; si de verdad no hubiera
    sesión, el propio `claude -p` lo dice y esa tarea pasa al siguiente escritor."""
    return bool(limite.get("valido", False) or limite.get("sin_respuesta"))


def claude_esta_disponible() -> bool:
    """¿Claude CLI está instalado y con sesión válida?

    Comprueba que:
    1. El binario `claude` existe en PATH
    2. La sesión está activa y con cupo suficiente
    """
    if not shutil.which("claude"):
        return False
    limite = lector_limites_claude()
    if not sesion_cli_valida(limite):
        return False
    # (SUP1128F) …y el cupo declarado: `claude auth status` no trae el semanal.
    puede, _ = veredicto_cupo(leer_lecturas(), datetime.now(timezone.utc), leer_anulacion(), nivel_actual())
    return puede


def orden_claude_plan(
    prompt: str,
    worktree: str,
    timeout_s: int = SEGUNDOS_ESCRITURA_CLAUDE,
    modelo: str = "sonnet"
) -> list[str]:
    """Construye la orden `claude -p` para planificar.

    Args:
        prompt: El prompt/planificación a ejecutar
        worktree: Directorio del worktree de la tarea
        timeout_s: Timeout en segundos
        modelo: Modelo a usar ('sonnet' o 'opus')

    Returns:
        Lista de argumentos para subprocess
    """
    clave_bin = shutil.which("claude") or os.path.expanduser("~/.local/bin/claude")
    # (DIR1126I) Sin «chat»: Claude Code no tiene ese subcomando; el modo no interactivo es `-p`.
    return [
        clave_bin,
        "-p",
        prompt,
        "--model", _id_modelo(modelo),
        "--output-format", "text",
        "--permission-mode", "plan",
        *_banderas(modelo),
    ]


def _id_modelo(modelo: str) -> str:
    mod = nivelador()
    return mod.id_modelo(modelo) if mod else modelo


def _banderas(modelo: str, especialista: Optional[str] = None) -> list:
    """(NIV1222A) Sin los conectores de la cuenta (pesaban 1,3 M de tokens: «Prompt is too long»), con el
    esfuerzo del modelo y la ficha del especialista."""
    mod = nivelador()
    if mod is None:
        return ["--strict-mcp-config", "--disable-slash-commands"]
    orden = mod.banderas_ligeras() + ["--effort", mod.ESFUERZO[mod.familia(modelo)]]
    ficha = (mod.POR_ID.get(especialista or "") or {}).get("ficha")
    return orden + (["--append-system-prompt", ficha] if ficha else [])


def fijar_especialista(tid: str, especialista: str) -> None:
    _ESPECIALISTA[tid] = especialista


def consultar_claude(prompt: str, modelo: str = "sonnet", timeout: int = 420) -> str:
    """(NIV1222A) Una respuesta de texto sin herramientas (revisión de un diff). "" si no puede o falla."""
    if not claude_disponible_ahora():
        return ""
    clave_bin = shutil.which("claude") or os.path.expanduser("~/.local/bin/claude")
    orden = [clave_bin, "-p", "--model", _id_modelo(modelo), "--output-format", "text", "--max-turns", "1",
             "--tools", "", *_banderas(modelo)]
    r = subprocess.run(orden, input=prompt, capture_output=True, text=True, errors="replace", timeout=timeout,
                       cwd=tempfile.gettempdir(), env=entorno_claude())
    ahora = datetime.now(timezone.utc)
    limite = limite_en_salida((r.stdout or "") + (r.stderr or ""), ahora)
    if limite:
        anotar_limite_alcanzado(limite, ahora)
        return ""
    return (r.stdout or "").strip() if r.returncode == 0 else ""


def orden_claude_escribir(
    prompt: str,
    worktree: str,
    timeout_s: int = SEGUNDOS_ESCRITURA_CLAUDE,
    modelo: str = "sonnet",
    especialista: Optional[str] = None
) -> list[str]:
    """Construye la orden de Claude Code para escribir en el worktree.

    (DIR1126I, 26-11) Antes era `claude exec -m … -s workspace-write -C …`, que es la sintaxis
    de `codex exec`: Claude Code no la entiende, cada intento moría en ~4 s sin tocar nada y la
    tarea acababa «sin cambios» (DIS1126A, ENJ1126B, NEU1126E-d1b…). Ahora: `claude -p` (no
    interactivo) con el prompt por stdin, el worktree como directorio de trabajo (cwd del
    proceso), edición de archivos aceptada y solo las herramientas que hacen falta. Nunca
    `--dangerously-skip-permissions`.
    """
    clave_bin = shutil.which("claude") or os.path.expanduser("~/.local/bin/claude")
    return [
        clave_bin,
        "-p",
        "--model", _id_modelo(modelo),
        "--output-format", "text",
        "--permission-mode", "acceptEdits",
        *_banderas(modelo, especialista),
        "--allowedTools",
        "Read,Edit,MultiEdit,Write,Glob,Grep,LS,"
        "Bash(npx vitest:*),Bash(bash scripts/enjambre/tsc-turno.sh:*),"
        "Bash(NODE_ENV=test npx vitest:*),Bash(git status:*),Bash(git diff:*),Bash(ls:*)",
    ]


def entorno_claude() -> dict:
    """(DIR1126I) El entorno del proceso sin claves de la API de Anthropic: Claude escribe con la
    sesión del plan (llavero o CLAUDE_CODE_OAUTH_TOKEN), nunca con una clave de pago."""
    env = dict(os.environ)
    for clave in ("ANTHROPIC_API_KEY", "ANTHROPIC_AUTH_TOKEN", "ANTHROPIC_BASE_URL"):
        env.pop(clave, None)
    return env


def es_error_cuota_claude(salida: str) -> bool:
    """¿El error es de cuota?"""
    bajo = (salida or "").lower()
    return any(p in bajo for p in PISTAS_CUOTA)


def es_error_sesion_claude(salida: str) -> bool:
    """¿El error es de sesión/cuenta?"""
    bajo = (salida or "").lower()
    return any(p in bajo for p in PISTAS_SESION)


def leer_salida_claude(salida: str, rc: int = 0) -> dict:
    """Parsea la salida de Claude CLI.

    Devuelve: {
        "texto": str,
        "tokens_entrada": int,
        "tokens_salida": int,
        "error": str|None,
        "sin_cambios": bool
    }
    """
    texto = (salida or "").strip()
    if rc == 0 and not texto:
        return {"texto": "", "tokens_entrada": 0, "tokens_salida": 0, "error": "respuesta vacía", "sin_cambios": False}

    if rc == 0:
        for pista in PISTAS_CUOTA:
            if pista in texto.lower():
                return {"texto": "", "tokens_entrada": 0, "tokens_salida": 0, "error": f"cuota: {pista}", "sin_cambios": False}

    if es_error_sesion_claude(texto):
        return {"texto": "", "tokens_entrada": 0, "tokens_salida": 0, "error": "sesión inválida", "sin_cambios": False}

    return {
        "texto": texto,
        "tokens_entrada": 0,
        "tokens_salida": 0,
        "error": None,
        "sin_cambios": False
    }


def es_modelo_claude(modelo: str) -> bool:
    """¿Este escritor se atiende con Claude CLI? Prefijo `claude/`."""
    return str(modelo or "").startswith("claude/")


def claude_sin_prefijo(modelo: str) -> str:
    """Quita el prefijo `claude/`."""
    nombre = str(modelo or "")
    if nombre.startswith("claude/"):
        nombre = nombre.split("/", 1)[1]
    return nombre or "sonnet"


ESCRITOR_CLAUDE_DISPONIBLE = claude_esta_disponible()  # al importar; en vivo: claude_disponible_ahora()
MODELOS_CLAUDE = ["claude/sonnet", "claude/opus"]

_CACHE_CUPO = {"t": None, "puede": False, "motivo": "sin mirar"}
_CACHE_SESION_CLI = {"t": None, "ok": False}


def claude_disponible_ahora(reloj=time.time) -> bool:
    """(SUP1128F) ¿Puede escribir Claude AHORA? Binario, sesión del CLI (cada 30 min; un fallo, cada 5) y
    cupo declarado (cada 60 s, con la lectura renovada en segundo plano si es vieja). Lo llaman
    `escribir_con_claude` y el orquestador en lugar de la constante del arranque. Nunca lanza."""
    t = reloj()
    if _CACHE_CUPO["t"] is not None and 0 <= t - _CACHE_CUPO["t"] < SEGUNDOS_CACHE_CUPO:
        return _CACHE_CUPO["puede"]
    try:
        if not shutil.which("claude"):
            puede, motivo = False, "sin el binario claude"
        else:
            s = _CACHE_SESION_CLI
            vence = SEGUNDOS_CACHE_SESION_CLI if s["ok"] else SEGUNDOS_CACHE_SESION_CLI_FALLO
            if s["t"] is None or not (0 <= t - s["t"] < vence):
                s["ok"], s["t"] = sesion_cli_valida(lector_limites_claude()), t
            if not s["ok"]:
                puede, motivo = False, "sin sesión en el CLI de Claude (claude auth status)"
            else:
                ahora = datetime.now(timezone.utc)
                datos = leer_lecturas()
                renovar_lectura_si_vieja(datos, ahora, reloj=reloj)
                puede, motivo = veredicto_cupo(datos, ahora, leer_anulacion(), nivel_actual())
    except Exception as e:  # noqa: BLE001
        puede, motivo = False, "no pude mirar el cupo de Claude: %s" % e
    _CACHE_CUPO.update(t=t, puede=puede, motivo=motivo)
    return puede


def motivo_cupo_claude() -> str:
    """El porqué de la última mirada de `claude_disponible_ahora` (para los avisos)."""
    return _CACHE_CUPO["motivo"]


# ── Cuando es el propio CLI quien dice que se acabó (DIR1205G) ───────────────────────────────────
#: (2026-12-05) A las 14:04 el CLI contestó «You've hit your 5-hour limit · resets 4:30pm
#: (America/Mexico_City)» y nadie lo apuntó: la última lectura (13:18) decía «sesión al 42 %», así que
#: cada tarea volvía a probar con Claude, salía «sin cambios», gastaba un intento y el revisor la partía
#: en trozos que empezaban de cero (VID1205B, CAT1205B, SIS1205C, COL1205B). El 42 % → 100 % tardó 45 min
#: y el lector solo mira cada 30. Ahora la respuesta del CLI ES la lectura: 100 % hasta la hora que dice.
CODIGO_NO_PUEDE = 126  # el orquestador lo entiende: este escritor no puede ahora, no se gasta intento
HORAS_VENTANA_SESION = 5
LARGO_MAX_AVISO_LIMITE = 400
_PATRON_LIMITE = re.compile(
    r"hit your\s+(?P<cual>5[- ]hour|session|weekly|week|usage|opus|sonnet)?\s*limit"
    r"(?:[^\n]*?resets?\s+(?:at\s+)?(?P<h>\d{1,2})(?::(?P<m>\d{2}))?\s*(?P<ap>am|pm)(?:\s*\((?P<zona>[^)]+)\))?)?",
    re.IGNORECASE,
)


def limite_en_salida(salida, ahora: datetime) -> Optional[dict]:
    """PURA. Si la salida del CLI dice que se alcanzó un límite: {"campo": "sesion"|"semana", "reinicio":
    datetime|None}. La hora «resets 4:30pm (Zona)» es la próxima vez que el reloj de esa zona marque eso."""
    texto = str(salida or "").strip()
    # El aviso del CLI es una línea suelta. Una respuesta larga que cite la frase (una tarea que trate
    # justo de esto) no es el aviso: no se apaga Claude por lo que escribió un agente.
    if len(texto) > LARGO_MAX_AVISO_LIMITE:
        return None
    m = _PATRON_LIMITE.search(texto)
    if not m:
        return None
    cual = (m.group("cual") or "").lower()
    campo = "semana" if cual.startswith("week") else "sesion"
    reinicio = None
    if m.group("h"):
        try:
            from zoneinfo import ZoneInfo

            zona = ZoneInfo(m.group("zona").strip()) if m.group("zona") else ahora.tzinfo or timezone.utc
            hora = int(m.group("h")) % 12 + (12 if m.group("ap").lower() == "pm" else 0)
            local = ahora.astimezone(zona)
            reinicio = local.replace(hour=hora, minute=int(m.group("m") or 0), second=0, microsecond=0)
            if reinicio <= local:
                reinicio += timedelta(days=1)
        except Exception:  # noqa: BLE001 — zona u hora que no se entienden: sin hora
            reinicio = None
    return {"campo": campo, "reinicio": reinicio}


def texto_limite(limite: dict) -> str:
    r = limite.get("reinicio")
    que = "límite de la semana" if limite.get("campo") == "semana" else "límite de la sesión de 5 h"
    return "%s alcanzado (lo dice el CLI)%s" % (que, " · vuelve a las %s" % r.strftime("%H:%M") if r else "")


def anotar_limite_alcanzado(limite: dict, ahora: datetime, ruta: Optional[str] = None) -> bool:
    """Apunta el límite como una lectura más (100 % hasta su reinicio) y olvida la mirada guardada, para
    que `claude_disponible_ahora` diga «no» desde ya. Conserva lo demás de la última lectura. Nunca lanza."""
    try:
        ruta = ruta or _ruta_limites()
        datos = leer_lecturas(ruta)
        previa = _ultima_lectura(datos)
        campo = "semana" if limite.get("campo") == "semana" else "sesion"
        reinicio = limite.get("reinicio")
        previo = _fecha(previa.get(campo + "_reinicio"))
        if campo == "semana" and previo is not None and previo > ahora:
            reinicio = previo  # el CLI solo da la hora; el DÍA del reinicio semanal lo sabe la lectura
        if reinicio is None:
            if previo is not None and previo > ahora:
                reinicio = previo
            elif campo == "sesion":
                reinicio = ahora + timedelta(hours=HORAS_VENTANA_SESION)
            else:
                reinicio = ahora + timedelta(days=1)
        lectura = {k: v for k, v in previa.items() if k not in ("t", "fuente")}
        lectura.update({"t": ahora.isoformat(), campo + "_pct": 100.0,
                        campo + "_reinicio": reinicio.isoformat(), "fuente": "cli"})
        lecturas = datos.get("lecturas") if isinstance(datos.get("lecturas"), list) else []
        datos = dict(datos, lecturas=(lecturas + [lectura])[-200:])
        os.makedirs(os.path.dirname(ruta), exist_ok=True)
        with open(ruta + ".tmp", "w", encoding="utf-8") as f:
            json.dump(datos, f, ensure_ascii=False, indent=1)
        os.replace(ruta + ".tmp", ruta)
        _CACHE_CUPO.update(t=None)
        return True
    except Exception:  # noqa: BLE001 — apuntar es de mejor esfuerzo; la escritura ya devolvió 126
        return False


def escribir_con_claude(
    prompt: str,
    modelo: str,
    cwd: str,
    log: str,
    timeout: int = SEGUNDOS_ESCRITURA_CLAUDE,
    tid: Optional[str] = None
) -> tuple[int, str]:
    """Ejecuta Claude CLI para escribir en el worktree.

    Args:
        prompt: El prompt a ejecutar
        modelo: Modelo con prefijo 'claude/'
        cwd: Worktree donde escribir
        log: Ruta del archivo de log
        timeout: Timeout en segundos
        tid: ID de la tarea (para tracking)

    Returns:
        (rc, salida) - rc 0 si éxito, 124 si timeout, 1 si fallo
    """
    if not claude_disponible_ahora():
        return CODIGO_FALLO, "Claude no escribe aquí: %s" % motivo_cupo_claude()

    modelo_limpio = claude_sin_prefijo(modelo)
    try:
        orden = orden_claude_escribir(prompt, cwd, timeout, modelo_limpio, _ESPECIALISTA.get(tid))
    except Exception:
        return CODIGO_FALLO, "error construyendo orden de Claude"

    desde = os.path.getsize(log) if os.path.exists(log) else 0
    ahora = time.strftime("%Y-%m-%d %H:%M:%S")
    with open(log, "a", encoding="utf-8") as f:
        f.write(f"\n$ {' '.join(orden)} · {ahora} · prompt ({len(prompt)} caracteres)\n")
        f.flush()
        rc = CODIGO_FALLO
        try:
            proc = subprocess.Popen(
                orden,
                cwd=cwd,
                stdin=subprocess.PIPE,
                stdout=subprocess.PIPE,
                stderr=subprocess.STDOUT,
                text=True,
                errors="replace",
                start_new_session=True,
                env=entorno_claude(),
            )
            try:
                # (DIR1126I) El prompt va por stdin (antes no se pasaba en absoluto).
                salida, _ = proc.communicate(input=prompt, timeout=timeout)
                rc = proc.returncode
            except subprocess.TimeoutExpired:
                try:
                    os.killpg(os.getpgid(proc.pid), 9)
                except Exception:
                    proc.kill()
                rc = CODIGO_TIMEOUT
                salida = "TIMEOUT"
        except Exception as e:
            rc = CODIGO_FALLO
            salida = str(e)

    # (DIR1126I) También cuando falla: sin la salida en el registro nadie veía por qué moría.
    with open(log, "a", encoding="utf-8") as f:
        f.write(salida or "")

    # (DIR1205G) «You've hit your 5-hour limit · resets 4:30pm»: no es un «sin cambios» de la tarea.
    limite = limite_en_salida(salida, datetime.now(timezone.utc))
    if limite:
        anotar_limite_alcanzado(limite, datetime.now(timezone.utc))
        return CODIGO_NO_PUEDE, "Claude no escribe aquí: %s" % texto_limite(limite)

    return rc, salida


def planificar_tarea(
    titulo: str,
    archivos: list[str],
    prompt_base: str,
    cwd: str,
    log: str,
    tid: Optional[str] = None
) -> tuple[int, str, dict]:
    """Genera un plan estructurado con Claude.

    Usa modo «plan»: genera plan sin escribir código inmediatamente.
    Devuelve (rc, texto_plan, metadata).
    """
    if not claude_disponible_ahora():
        return CODIGO_FALLO, "Claude no disponible: %s" % motivo_cupo_claude(), {"tipo": "sin_disponibilidad"}

    modelo = "sonnet"
    prompt_completo = (
        f"{prompt_base}\n\n"
        f"Tarea: {titulo}\n"
        f"Archivos requeridos: {', '.join(archivos) if archivos else 'Ninguno'}\n"
        f"\nGenera un plan estructurado con:\n"
        f"1. Análisis de requisitos\n"
        f"2. Arquitectura propuesta\n"
        f"3. Archivos a crear/modificar\n"
        f"4. Pasos de implementación\n"
    )

    # (SUP1128F) `escribir_con_claude` devuelve (rc, salida): desempaquetar tres valores reventaba.
    rc, salida = escribir_con_claude(
        prompt_completo, f"claude/{modelo}", cwd, log,
        timeout=SEGUNDOS_ESCRITURA_CLAUDE * 2, tid=tid
    )
    metadata = {}

    if rc == CODIGO_FALLO and es_error_cuota_claude(salida):
        metadata["error_cuota"] = True

    return rc, salida, metadata


__all__ = [
    "SEGUNDOS_ESCRITURA_CLAUDE",
    "CODIGO_SIN_CAMBIOS",
    "CODIGO_FALLO",
    "CODIGO_TIMEOUT",
    "lector_limites_claude",
    "claude_esta_disponible",
    "orden_claude_plan",
    "orden_claude_escribir",
    "es_error_cuota_claude",
    "es_error_sesion_claude",
    "leer_salida_claude",
    "es_modelo_claude",
    "claude_sin_prefijo",
    "ESCRITOR_CLAUDE_DISPONIBLE",
    "MODELOS_CLAUDE",
    "escribir_con_claude",
    "planificar_tarea",
    # (SUP1128F) el freno en vivo
    "UMBRAL_SEMANA_PCT",
    "UMBRAL_SESION_PCT",
    "RITMO_BASE_PCT",
    "RITMO_LIBRE_DIAS",
    "tope_semana_por_ritmo",
    "limite_en_salida",
    "anotar_limite_alcanzado",
    "CODIGO_NO_PUEDE",
    "leer_lecturas",
    "leer_anulacion",
    "pct_declarado",
    "minutos_desde_lectura",
    "anulacion_vigente",
    "veredicto_cupo",
    "renovar_lectura_si_vieja",
    "claude_disponible_ahora",
    "motivo_cupo_claude",
]