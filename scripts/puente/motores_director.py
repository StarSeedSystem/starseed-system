# -*- coding: utf-8 -*-
"""Motores por línea de órdenes del Chat Director de Genesis.

Módulo puro salvo `correr`: construye órdenes para Claude (Mac), Hermes,
Antigravity (`agy`, con la sesión de Google de Alex) y Codex (ChatGPT) y
traduce sus salidas. Nunca guarda ni imprime claves.
"""

import contextlib
import json
import os
import re
import signal
import sqlite3
import subprocess
import sys
import threading
import time
from dataclasses import dataclass
from pathlib import Path
from typing import Callable, Optional

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import nivelador_claude  # noqa: E402

# CLA1126A: cerrojo y token para uso automático de claude
try:
    from claude_cerrojo import (
        cerrojo_claude_auto,
        preparar_env_claude,
        detectar_no_logueado,
        avisar_no_logueado,
        token_rechazado,
        marcar_token_invalido,
    )
except ImportError:
    # Fallback si no está disponible (ej. en tests sin el módulo)
    def cerrojo_claude_auto(*a, **k):
        from contextlib import nullcontext
        return nullcontext()
    def preparar_env_claude(env, ruta_env=None):
        return env
    def detectar_no_logueado(salida):
        return False
    def avisar_no_logueado(*a, **k):
        pass
    def token_rechazado(rc, salida):
        return False
    def marcar_token_invalido(*a, **k):
        pass

# GEM1119C: integración con flota Antigravity
try:
    from antigravity_flota import (
        obtener_modelo_para_papel,
        en_reserva,
        medir_tiempo_arranque_agy,
        proponer_reduccion_tokens_base,
        registrar_uso,
    )
except ImportError:
    # Fallback si no está disponible (ej. en tests sin el módulo)
    def obtener_modelo_para_papel(papel: str, modelo_actual: str | None = None):
        return "gemini-4-hydrogen-high", ["claude-opus-5-5-high", "hermes", "codex"]
    def en_reserva(modelo: str) -> bool:
        return False
    def medir_tiempo_arranque_agy(modelo: str, prompt: str = "OK"):
        return 0.0, 0
    def proponer_reduccion_tokens_base():
        return []
    def registrar_uso(modelo: str, duracion_seg: float, error_cuota: str | None = None):
        pass

MODELO_DIRECTOR = "claude-opus-5-5"
#: SES1121B · El presidente contesta por defecto con Sonnet (capacidad suficiente, coste medio)
#: y solo sube a Opus cuando el mensaje pide una decisión. Los permisos son los mismos:
#: `permisos_del_presidente()` se aplica a cualquier modelo de `orden_claude`.
MODELO_PRESIDENTE = "claude-sonnet-5-5"
#: Orden explícito por capacidad y coste. Primero Hermes con su sesión de dirección y sus
#: herramientas (cuota gratuita); después Claude Sonnet con los permisos del presidente;
#: Opus queda solo para decisiones, que es donde su coste se justifica.
ORDEN_MOTORES_PRESIDENTE = (
    {"motor": "hermes", "modelo": "hermes/predeterminado", "capacidad": "sesión de dirección con herramientas",
     "coste": "cuota gratuita", "papel": "primero"},
    {"motor": "claude", "modelo": "claude/" + MODELO_PRESIDENTE, "capacidad": "permisos del presidente",
     "coste": "medio", "papel": "segundo"},
    {"motor": "claude", "modelo": "claude/" + MODELO_DIRECTOR, "capacidad": "solo decisiones",
     "coste": "alto", "papel": "solo decisiones"},
)
#: GEM1118A · Antigravity CLI (`agy`) con la cuenta de Google de Alex: cuota de Antigravity,
#: sin clave de API ni plan de Claude. El modelo de plan es para mensajes largos o de plan.
MODELO_AGY = "gemini-4-neon-medium"  # 01-12: Antigravity retiró gemini-3.8-flash
MODELO_AGY_PLAN = "gemini-4-neon-medium"
#: Carpeta de trabajo para llamadas de DIRECCIÓN y PLAN a agy (solo lectura, no espacio de trabajo).
CARPETA_TRABAJO_AGY = os.path.expanduser("~/.starseed/agy-direccion/")

_CLAVES_PROHIBIDAS = ("ANTHROPIC_API_KEY", "ANTHROPIC_AUTH_TOKEN")


def entorno_sin_claves_api(env: dict) -> dict:
    """Copia el entorno quitando las claves de API de Anthropic.

    Con ellas, `claude` usa la clave de API sin saldo en vez del inicio de
    sesión de claude.ai («Credit balance is too low», 2026-10-04).
    """
    limpio = dict(env)
    for clave in _CLAVES_PROHIBIDAS:
        limpio.pop(clave, None)
    return limpio


#: (DIR1121E, 2026-11-21) Herramientas del servidor MCP `starseed-director` que la dirección puede usar: leer y
#: escribir el Chat Director y poner frenos a la publicación. `produccion_reanudar` NO: quitar un freno es de Alex.
MCP_DIRECTOR_PERMITIDAS = (
    "director_leer", "director_decir", "director_bandeja", "director_responder",
    "produccion_estado", "produccion_candidatos", "produccion_historial",
    "produccion_vetar", "produccion_pausar", "metagenesis_orden",
)

#: (DIR1121C, 2026-12-12) Permisos que ninguna limpieza puede quitar. La cuarentena 20261206-033651 los
#: quitaba («solo 8 permisos») y se descartó: `metagenesis_orden` es la puerta común de los tres canales
#: (ACC1121D) y frenar la publicación (`produccion_pausar`) es de la dirección.
PERMISOS_IRRENUNCIABLES = ("produccion_pausar", "metagenesis_orden")

#: Permisos que la dirección nunca recibe: quitar un freno de publicación es de Alex.
PERMISOS_VETADOS = ("produccion_reanudar",)


def faltas_de_permisos(permitidas, servidor) -> list:
    """PURA (DIR1121C). Lista legible de lo que rompe `permitidas` frente a las herramientas del
    servidor MCP (`servidor`: nombres). Vacía = coherente. Sirve de guardia antes de recortar permisos."""
    permitidas = tuple(permitidas)
    servidor = set(servidor)
    faltas = []
    for nombre in PERMISOS_IRRENUNCIABLES:
        if nombre not in permitidas:
            faltas.append("falta el permiso irrenunciable %s" % nombre)
    for nombre in PERMISOS_VETADOS:
        if nombre in permitidas:
            faltas.append("permiso vetado a la dirección: %s" % nombre)
    for nombre in permitidas:
        if nombre not in servidor:
            faltas.append("el servidor MCP no tiene la herramienta %s" % nombre)
    return faltas

#: Órdenes de MetaGenesis que la dirección puede ejecutar (prefijos exactos; lista CERRADA). Son las herramientas
#: propias del proyecto, con sus puertas y cerrojos dentro: canales, capacidad, nube, pruebas, relevo y lectura de git.
ORDENES_METAGENESIS = (
    "python3 scripts/puente/director_chat.py",
    "python3 scripts/puente/sincronizador_direccion.py publicar-canal",
    "python3 scripts/puente/buscar_capacidad.py",
    "python3 scripts/puente/repartir-a-nube.py",
    "python3 scripts/puente/nube-gh.py lanzar",
    "python3 scripts/puente/director_pruebas.py",
    # (DIR1125U) Alex, 25-11: el presidente conduce las pruebas. El conductor recoge los registros de los tres
    # aparatos (la Maggabox por SSH dentro, con su propósito fijo); `ssh` directo sigue vetado.
    "python3 scripts/puente/pruebas_malla.py",
    # (DIR1125AB) La pasada general de Alex (25-11) la lleva MetaGenesis: el presidente lanza, verifica y consolida
    # los Sueños profundos (analistas gratuitos por área × lente; nada de esto escribe código).
    "python3 scripts/puente/suenos.py",
    "python3 scripts/puente/antigravity_flota.py modelos",
    "python3 scripts/puente/antigravity_flota.py uso",
    "python3 scripts/puente/antigravity_flota.py papel",
    "python3 scripts/puente/archivar_worktrees.py",
    "starseed-relevo",
    "starseed-enjambre.py",
    "git status", "git log", "git diff", "git show", "git worktree list",
    "launchctl list",
    # (DIR1125U) Leer el CI (solo lectura): por qué se frenó la autopublicación o una compilación.
    "gh run list", "gh run view",
)

#: Nunca, ni aunque otra regla lo abriera: publicar o reescribir main, borrar, claves, el A1, parar servicios.
ORDENES_VETADAS = (
    "git push", "git reset", "git checkout", "git commit", "rm", "sudo", "curl", "ssh", "kill", "pkill",
    "launchctl kickstart", "launchctl bootout", "launchctl unload",
    "python3 scripts/puente/commit-seguro.py", "python3 scripts/puente/autopublicar.py",
    "python3 scripts/puente/oracle_nodo.py", "python3 scripts/puente/nube-gh.py secretos",
)


def permisos_del_presidente() -> tuple:
    """PURA (DIR1121E). (permitidas, vetadas) para `claude -p`. Antes solo leía (Read, Glob, Grep) y contestaba «no tengo
    terminal ni permiso de escritura en el Chat Director; se me denegó director_leer». En modo `-p` lo que no está
    permitido se deniega solo; las vetadas van además escritas por si un ajuste del usuario abriera más."""
    permitidas = ["Read,Glob,Grep"]
    permitidas += ["mcp__starseed-director__%s" % n for n in MCP_DIRECTOR_PERMITIDAS]
    permitidas += ["Bash(%s:*)" % o for o in ORDENES_METAGENESIS]
    vetadas = ["Edit,Write,NotebookEdit,WebFetch,WebSearch,Task", "mcp__starseed-director__produccion_reanudar"]
    vetadas += ["Bash(%s:*)" % o for o in ORDENES_VETADAS]
    return permitidas, vetadas


#: (ACC1121, 2026-11-22) El ÚNICO servidor MCP de la dirección. `claude -p` carga solo este
#: (`--strict-mcp-config`): con todos los MCP del usuario, un turno de rutina gastaba ~86 000
#: tokens de entrada por turno. Meta: menos de 25 000.
MCP_DIRECTOR = "starseed-director"
_MARCA_FICHA_PERMISOS = "Permisos de la dirección (idénticos en todos los motores):"


def ficha_permisos() -> str:
    """PURA (ACC1121). La misma ficha de permisos para todos los motores de la dirección.

    Claude la aplica además con `--allowedTools`/`--disallowedTools`; Hermes, `agy` y Codex no
    tienen esas banderas, así que la reciben escrita en el prompt. La puerta MCP y la lista
    cerrada son las mismas en los cuatro: no es consola libre, es MetaGenesis completo con sus
    puertas, y sigue vetado publicar fuera de ellas, las claves, el A1 y quitar una pausa.
    """
    return (
        _MARCA_FICHA_PERMISOS + "\n"
        "· Puerta MCP `%s` (solo esa): %s.\n"
        "· Órdenes de MetaGenesis permitidas (lista cerrada): %s.\n"
        "· Vetado: editar archivos, publicar o reescribir main, borrar, claves, el A1 y parar "
        "servicios; tampoco se quita una pausa de publicación (`produccion_reanudar`).\n"
    ) % (MCP_DIRECTOR, ", ".join(MCP_DIRECTOR_PERMITIDAS), ", ".join(ORDENES_METAGENESIS))


def prompt_con_permisos(prompt: str) -> str:
    """PURA (ACC1121). Antepone la ficha de permisos al prompt, sin duplicarla si ya la lleva."""
    if not prompt:
        return ficha_permisos()
    if _MARCA_FICHA_PERMISOS in prompt[:200]:
        return prompt
    return ficha_permisos() + "\n" + prompt


def prompt_con_ficha(canal: str, prompt: str) -> str:
    """PURA (DIR1121). Antepone la ficha única del canal, sin duplicarla si ya la lleva.

    Es la MISMA ficha que recibe cualquier otro medio (Hermes, Antigravity, Codex,
    Claude, cartero, Telegram, Astraura y el panel de MetaGenesis); aquí no se escribe
    una copia distinta.
    """
    import fichas_canales

    ficha = fichas_canales.texto_ficha(canal)
    if not prompt:
        return ficha
    if fichas_canales.MARCA in prompt[:400]:
        return prompt
    return ficha + "\n" + prompt


def mcp_config_director(raiz=None) -> dict:
    """PURA (ACC1121). Config MCP con la ÚNICA puerta de la dirección: `starseed-director`."""
    base = Path(raiz) if raiz else Path(__file__).resolve().parent
    return {
        "mcpServers": {
            MCP_DIRECTOR: {
                "command": sys.executable or "python3",
                "args": [str(base / "mcp_director.py")],
            }
        }
    }


def orden_claude(prompt: str, modelo: str = MODELO_DIRECTOR, sesion=None,
                 canal=None) -> list:
    permitidas, vetadas = permisos_del_presidente()
    sistema = ficha_permisos()
    if canal:
        import fichas_canales

        sistema += "\n" + fichas_canales.texto_ficha(canal)
    orden = [
        "claude",
        "-p",
        prompt,
        "--model",
        nivelador_claude.id_modelo(modelo),
        "--output-format",
        "json",
        "--max-turns",
        "12",
        *nivelador_claude.banderas_ligeras(),
        "--mcp-config",
        json.dumps(mcp_config_director(), ensure_ascii=False),
        # (ACC1121) La misma ficha que reciben Hermes, `agy` y Codex, aquí en el prompt de
        # sistema: no se duplica en el mensaje del usuario y el mensaje queda tal cual.
        # (DIR1121) Con `canal`, la ficha única del canal viaja también en ese prompt.
        "--append-system-prompt",
        sistema,
        "--allowedTools",
        *permitidas,
        "--disallowedTools",
        *vetadas,
    ]
    if sesion:
        orden += ["--resume", sesion]
    return orden


def _json_de_claude(salida):
    """PURA. El JSON de resultado, aunque `claude` escriba avisos antes o después (stderr va mezclado)."""
    for trozo in [salida, *reversed((salida or "").splitlines())]:
        try:
            datos = json.loads(trozo)
        except (ValueError, TypeError):
            continue
        if isinstance(datos, dict):
            return datos
    return None


def leer_claude(salida: str) -> dict:
    """Traduce el JSON de `claude --output-format json` a un dict común."""
    datos = _json_de_claude(salida)
    if datos is None:
        return {
            "texto": "",
            "sesion": None,
            "tokens_entrada": 0,
            "tokens_salida": 0,
            "coste": 0.0,
            "error": "salida de claude no es JSON válido",
        }
    uso = datos.get("usage") or {}
    return {
        "texto": datos.get("result") or "",
        "sesion": datos.get("session_id"),
        "tokens_entrada": uso.get("input_tokens") or 0,
        "tokens_salida": uso.get("output_tokens") or 0,
        "coste": datos.get("total_cost_usd") or 0.0,
        "error": datos.get("result") if datos.get("is_error") else None,
    }


DIRECCION = os.path.expanduser("~/.starseed/direccion-motor.json")


def direccion_motor(ruta=None) -> dict:
    """(2026-10-29, DIR1029A) Por dónde va la dirección: {'motor': 'hermes'|'claude', 'sesion': id|None}.
    STARSEED_DIRECCION_MOTOR manda sobre el archivo; sin nada, «claude» (lo de siempre)."""
    try:
        with open(ruta or DIRECCION, encoding="utf-8") as f:
            d = json.load(f) or {}
    except (OSError, ValueError):
        d = {}
    return {"motor": os.environ.get("STARSEED_DIRECCION_MOTOR") or d.get("motor") or "claude",
            "sesion": d.get("sesion") or None}


def orden_hermes(prompt: str, modelo=None, archivo_uso=None, sesion=None,
                 con_permisos=False, canal=None) -> list:
    # Con `sesion`, la respuesta sigue el hilo de esa sesión de Hermes («Dirección MetaGenesis»).
    # (ACC1121) `con_permisos=True` le da la MISMA ficha que a Claude: Hermes no tiene
    # `--allowedTools`, así que la puerta MCP y la lista cerrada van escritas en el prompt.
    # (DIR1121) `canal` añade la ficha única de ese canal, idéntica a la de los demás medios.
    if canal:
        prompt = prompt_con_ficha(canal, prompt)
    if con_permisos:
        prompt = prompt_con_permisos(prompt)
    orden = ["hermes"] + (["--resume", sesion] if sesion else []) + ["-z", prompt]
    if modelo and modelo != "predeterminado":
        orden += ["-m", modelo]
    if archivo_uso:
        orden += ["--usage-file", archivo_uso]
    return orden


# ── HER1111K · sesión de Hermes en pausa ──────────────────────────────────────────
# Cuando el gateway de Hermes muere a mitad de un turno, Hermes marca el turno perdido como
# «desconocido» y bloquea esa sesión hasta que una persona lo confirme. Cada mensaje posterior
# devuelve un aviso de pausa EN LUGAR de una respuesta (`hermes sessions discard --help`: con
# `--resume <id> -q` sale con código 3). Ese aviso no es una respuesta y nunca se publica como tal.
# Confirmar el turno perdido (`hermes sessions discard`) queda SIEMPRE en manos de una persona:
# aquí solo se reconoce la pausa y se compone el texto de la orden para decírsela a Alex.

CODIGO_PAUSA_HERMES = 3
#: Trozos del aviso (en minúsculas, apóstrofe recto). La redacción de Hermes puede cambiar:
#: basta con reconocer dos, o uno de los dos fuertes.
_PAUSA_FUERTES = ("hermes sessions discard", "this chat is paused")
_PAUSA_DEBILES = (
    "couldn't confirm how the last turn ended",
    "could not confirm how the last turn ended",
    "paused turn",
    "/discard",
    "your message was not sent",
    "won't re-run it by itself",
)
#: Un aviso de pausa es corto; una respuesta larga que lo mencione no lo es.
_PAUSA_MAX_CHARS = 1500
_ID_SESION = re.compile(r"hermes\s+sessions\s+discard\s+([A-Za-z0-9][A-Za-z0-9_\-]*)", re.IGNORECASE)
_ID_SESION_SUELTO = re.compile(r"\b(\d{8}_\d{6}_[0-9a-f]+)\b")
_FALLOS_HERMES = (
    "kept failing over",
    "every provider in the fallback chain",
    "invalid api key",
    "gateway connection failed",
    "gateway connection/read failed",
    "gateway starting:",
    "gateway unavailable",
    "gateway exited",
    "gateway event loop missed",
    "liveness probe",
    "exiting with code 75",
    "error: gateway",
    "no local fallback",
)

# ── SES1121B · la pasarela de Hermes se reinicia y corta el turno ──────────────────
# Medido el 21-11 en ~/.hermes/logs/gateway.log: «Gateway event loop missed 3 consecutive
# liveness probes… exiting with code 75» y 16 arranques en un día. La Mac de 8 GB no deja
# contestar a su propio vigilante. Cuando el cartero ve esa marca NO abre una sesión nueva
# sin contexto: reintenta la MISMA sesión con esperas cortas, y si aun así no vuelve, deja
# el mensaje pendiente para la pasada siguiente (con una pausa entre pasadas).
_PASARELA_REINICIO = (
    "gateway event loop missed",
    "consecutive liveness probes",
    "liveness probe",
    "exiting with code 75",
    "gateway starting",
    "gateway restart",
    "gateway is restarting",
    "restarting gateway",
    "pasarela reiniciando",
    "pasarela reiniciándose",
    "gateway reiniciando",
    "gateway reiniciándose",
)
_PASARELA_TOPE_CHARS = 800
INTENTOS_PASARELA = 4
ESPERAS_PASARELA_S = (2, 3, 5, 8)
ESPERA_ENTRE_PASADAS_PASARELA_S = 30


def es_pausa_hermes(rc, salida) -> bool:
    """PURA. ¿Lo que devolvió `hermes` es el aviso de sesión en pausa y no una respuesta?

    Por el código de salida (3 sin texto, o 3 con rastro del aviso) y por el texto (aunque el
    código sea 0, como se vio el 2026-11-11). Defensiva con la redacción: normaliza apóstrofes
    y mayúsculas, y solo mira salidas cortas.
    """
    texto = (salida or "").replace("\u2019", "'").replace("\u2018", "'").lower()
    fuertes = sum(1 for m in _PAUSA_FUERTES if m in texto)
    debiles = sum(1 for m in _PAUSA_DEBILES if m in texto)
    if rc == CODIGO_PAUSA_HERMES and (not texto.strip() or fuertes or debiles):
        return True
    if len(texto) > _PAUSA_MAX_CHARS:
        return False
    return fuertes >= 1 or debiles >= 2


def es_fallo_hermes(texto) -> bool:
    """PURA. «Ningún proveedor de la cadena contestó» o timeout: texto corto de error, no una respuesta."""
    bajo = (texto or "").lower()
    return len(bajo) < 600 and (any(m in bajo for m in _FALLOS_HERMES) or "[tiempo agotado]" in bajo)


def es_fallo_tiempo_agotado(texto) -> bool:
    """PURA. La salida contiene «[tiempo agotado]» (marca de _corren al matar por timeout).
    Igual que es_fallo_hermes: solo en salidas cortas (< 600 chars) para no confundir
    con una respuesta larga que mencione la frase por casualidad."""
    bajo = (texto or "").lower()
    return len(bajo) < 600 and "[tiempo agotado]" in bajo


def es_pasarela_reiniciando(texto, rc=None) -> bool:
    """PURA. ¿La salida de Hermes dice que su pasarela se está reiniciando?

    Medido el 21-11: «Gateway event loop missed 3 consecutive liveness probes… exiting with
    code 75». Es un fallo de la pasarela, no una respuesta ni una pausa de sesión. Solo se
    mira en salidas cortas: una respuesta larga que mencione «gateway» no lo es.
    """
    bajo = (texto or "").replace("\u2019", "'").replace("\u2018", "'").lower()
    if len(bajo) > _PASARELA_TOPE_CHARS:
        return False
    if rc == 75 and not bajo.strip():
        return True
    return any(m in bajo for m in _PASARELA_REINICIO)


def esperas_pasarela(intento, esperas=None) -> int:
    """PURA. Segundos de espera antes del reintento `intento` (1 = tras el primer fallo).

    Son cortas a propósito: la pasarela tarda segundos en volver y el mensaje no debe
    perderse ni abrir una sesión nueva sin contexto. La última espera se repite.
    """
    serie = tuple(esperas) if esperas else ESPERAS_PASARELA_S
    i = max(1, int(intento or 1)) - 1
    return serie[min(i, len(serie) - 1)]


def id_sesion_pausada(salida, por_defecto=None):
    """PURA. El id de sesión que nombra el aviso (`hermes sessions discard <id>`), o `por_defecto`."""
    texto = salida or ""
    for patron in (_ID_SESION, _ID_SESION_SUELTO):
        m = patron.search(texto)
        if m:
            return m.group(1)
    return por_defecto


def orden_reabrir_hermes(sesion) -> str:
    """PURA. La orden que REABRE la sesión, SOLO como texto para decírsela a Alex. No se ejecuta."""
    return "hermes sessions discard %s --yes" % sesion


def _registrar_pausa(crudo):
    try:
        import director_chat  # noqa: PLC0415 — mismo directorio

        crudo = director_chat.tachar(crudo)
    except Exception:  # noqa: BLE001 — el registro nunca rompe la entrega
        pass
    print("[hermes en pausa] salida cruda: %s" % crudo[:2000].replace("\n", " "), file=sys.stderr, flush=True)


def hermes_con_pausa(ejecutar, prompt, prompt_fresco, sesion, registrar=None, resolver=None):
    """Llama a Hermes; si su sesión está en pausa, la resuelve o reintenta en una sesión nueva.

    `ejecutar(prompt, sesion) -> (rc, salida, uso)` lanza la orden. `prompt_fresco()` devuelve el
    prompt con el contexto del hilo para la sesión nueva (sin `--resume` no recuerda nada).

    `resolver(pausa) -> bool` (SES1121B) decide si el turno perdido se puede descartar solo. Si
    devuelve True, se reintenta la MISMA sesión con el mismo prompt, conservando el contexto; si
    devuelve False (o no hay resolver), se sigue el camino de siempre: sesión nueva.

    Devuelve {rc, salida, uso, pausa, fresca, descartada, recuperada}: `pausa` es None o
    {sesion, crudo}; `fresca` es True si hay respuesta válida de una sesión nueva; `descartada`
    es True si se descartó el turno perdido; `recuperada` es True si la misma sesión volvió a
    contestar tras el descarte. Si lo que queda es otro aviso de pausa, `salida` sale vacía y
    `rc` distinto de 0: quien llama sigue su camino de fallo.
    """
    registrar = registrar or _registrar_pausa
    rc, salida, uso = ejecutar(prompt, sesion)
    if not es_pausa_hermes(rc, salida):
        return {"rc": rc, "salida": salida, "uso": uso, "pausa": None,
                "fresca": False, "descartada": False, "recuperada": False}
    registrar(salida or "(sin texto, rc=%s)" % rc)
    pausa = {"sesion": id_sesion_pausada(salida, sesion), "crudo": (salida or "")[:2000]}
    if not sesion:
        # Ya era una conversación nueva y aun así avisa de pausa: no hay otra vía que probar.
        return {"rc": rc or 1, "salida": "", "uso": uso, "pausa": pausa,
                "fresca": False, "descartada": False, "recuperada": False}
    if resolver is not None and resolver(pausa):
        rc2, salida2, uso2 = ejecutar(prompt, sesion)
        if es_pausa_hermes(rc2, salida2):
            registrar(salida2 or "(sin texto, rc=%s)" % rc2)
            return {"rc": rc2 or 1, "salida": "", "uso": uso2, "pausa": pausa,
                    "fresca": False, "descartada": True, "recuperada": False}
        bien = rc2 == 0 and bool((salida2 or "").strip()) and not es_fallo_hermes(salida2)
        return {"rc": rc2, "salida": salida2 if bien else "", "uso": uso2, "pausa": pausa,
                "fresca": False, "descartada": True, "recuperada": bien}
    rc2, salida2, uso2 = ejecutar(prompt_fresco(), None)
    if es_pausa_hermes(rc2, salida2):
        registrar(salida2 or "(sin texto, rc=%s)" % rc2)
        return {"rc": rc2 or 1, "salida": "", "uso": uso2, "pausa": pausa,
                "fresca": False, "descartada": False, "recuperada": False}
    bien = rc2 == 0 and bool((salida2 or "").strip()) and not es_fallo_hermes(salida2)
    return {"rc": rc2, "salida": salida2, "uso": uso2, "pausa": pausa,
            "fresca": bien, "descartada": False, "recuperada": False}


def turnos_perdidos_hermes(sesion: str, db: str | None = None) -> int | None:
    """PURA. Cuenta turnos perdidos (status='unknown') de una sesión de Hermes en ~/.hermes/state.db.

    Abre la base de datos SOLO lectura con sqlite3.connect('file:<ruta>?mode=ro', uri=True, timeout=3).
    Devuelve el número de filas en session_admissions con target_session_id=sesion y status='unknown'.
    Si hay cualquier error (archivo no existe, tabla no existe, sqlite error, sesión no existe), devuelve None.
    """
    if not sesion:
        return None
    ruta_db = db or os.path.expanduser("~/.hermes/state.db")
    try:
        with sqlite3.connect(f"file:{ruta_db}?mode=ro", uri=True, timeout=3) as conn:
            conn.row_factory = sqlite3.Row
            cur = conn.execute(
                "SELECT COUNT(*) as n FROM session_admissions "
                "WHERE target_session_id = ? AND status = 'unknown'",
                (sesion,),
            )
            row = cur.fetchone()
            return row["n"] if row else 0
    except Exception:  # noqa: BLE001 — cualquier error devuelve None
        return None


def hermes_con_reinicio(ejecutar, prompt, sesion, esperar=None, registrar=None,
                        intentos=None):
    """Llama a Hermes y, si su pasarela se reinicia, reintenta la MISMA sesión con esperas cortas.

    No abre una sesión nueva sin contexto: el mismo prompt y el mismo `--resume` se repiten
    hasta `intentos` veces. Devuelve {rc, salida, uso, reinicio, intentos}: `reinicio` es True
    si se agotaron los intentos y la pasarela seguía reiniciándose (quien llama deja el mensaje
    pendiente, no lo marca como fallo). Un aviso de pausa no se reintenta aquí: lo resuelve
    `hermes_con_pausa`.
    """
    esperar = esperar or time.sleep
    registrar = registrar or _registrar_pausa
    tope = max(1, int(intentos or INTENTOS_PASARELA))
    rc, salida, uso = 1, "", {}
    for n in range(1, tope + 1):
        rc, salida, uso = ejecutar(prompt, sesion)
        if es_pausa_hermes(rc, salida):
            return {"rc": rc, "salida": salida, "uso": uso, "reinicio": False, "intentos": n}
        if not es_pasarela_reiniciando(salida, rc):
            return {"rc": rc, "salida": salida, "uso": uso, "reinicio": False, "intentos": n}
        registrar(salida or "(sin texto, rc=%s)" % rc)
        if n < tope:
            esperar(esperas_pasarela(n))
    # La salida de un reinicio de pasarela no es una respuesta: no se entrega nunca.
    return {"rc": rc, "salida": "", "uso": uso, "reinicio": True, "intentos": tope}


# ── SES1121B · pausa por reinicio de la pasarela: descartar solo si el turno era de lectura ──
_PAUSA_REINICIO = (
    "restarted mid-turn",
    "restart",
    "reinicia",
    "gateway",
    "pasarela",
    "liveness",
    "code 75",
)
_TIPOS_SOLO_LECTURA = ("uso", "informe", "resumen", "actualizacion", "actualización")
_MARCAS_SOLO_LECTURA = (
    "resumen periódico",
    "resumen periodico",
    "parte periódico",
    "parte periodico",
    "informe de uso",
)


def pausa_por_reinicio(pausa) -> bool:
    """PURA. ¿El aviso de pausa dice que vino de un reinicio de la pasarela?

    El aviso real de Hermes lo dice así: «Hermes couldn't confirm how the last turn ended
    (usually because it restarted mid-turn)». Si no hay esa marca, no se descarta nada solo.
    """
    crudo = (pausa or {}).get("crudo") if isinstance(pausa, dict) else ""
    bajo = (crudo or "").replace("\u2019", "'").replace("\u2018", "'").lower()
    return any(m in bajo for m in _PAUSA_REINICIO)


def es_turno_solo_lectura(registro) -> bool:
    """PURA. ¿El turno era de solo lectura? Un resumen periódico o un informe no escribe.

    Conservador a propósito: solo los tipos y las marcas explícitas de resumen cuentan. Ante la
    duda, el turno pudo escribir y se le pide a Alex; nunca se descarta solo.
    """
    if not isinstance(registro, dict):
        return False
    if (registro.get("tipo") or "").strip().lower() in _TIPOS_SOLO_LECTURA:
        return True
    texto = (registro.get("texto") or "").lower()
    return len(texto) < 4000 and any(m in texto for m in _MARCAS_SOLO_LECTURA)


#: RES0101A · encargos automáticos que solo leen y contestan (revisión de Opus, Imaginación): perder uno no pierde trabajo.
_INICIOS_SOLO_LECTURA = (
    "eres el director de starseed os (un sistema operativo social",
    "eres la imaginacion diaria",
)


def turno_hermes_solo_lectura(sesion, db=None):
    """Mira en Hermes QUÉ turno se perdió. True si todos eran encargos de solo lectura, False si alguno no,
    None si no se puede saber (sin base, sin turnos perdidos): entonces decide el registro del chat."""
    if not sesion:
        return None
    try:
        with sqlite3.connect("file:%s?mode=ro" % (db or os.path.expanduser("~/.hermes/state.db")),
                             uri=True, timeout=3) as conn:
            filas = conn.execute("SELECT payload_json FROM session_admissions "
                                 "WHERE target_session_id = ? AND status = 'unknown'", (sesion,)).fetchall()
        textos = [str(json.loads(f[0]).get("text") or "").strip().lower() for f in filas]
    except Exception:  # noqa: BLE001 — ante la duda no se descarta nada
        return None
    return all(t.startswith(_INICIOS_SOLO_LECTURA) for t in textos) if textos else None


def turno_perdido_solo_lectura(registros, mensaje_id=None, ultimo=None) -> bool:
    """PURA. ¿El último turno antes de `mensaje_id` era de solo lectura?

    `ultimo` es lo que el cartero anotó al entregar (`{id, solo_lectura}`). Si no lo hay, se
    mira el último registro de dirección anterior al mensaje actual.
    """
    if isinstance(ultimo, dict) and "solo_lectura" in ultimo:
        return bool(ultimo.get("solo_lectura"))
    candidatos = [
        r for r in (registros or [])
        if isinstance(r, dict) and r.get("id") != mensaje_id and r.get("tipo") != "entrega"
    ]
    if not candidatos:
        return False
    return es_turno_solo_lectura(candidatos[-1])


def decidir_pausa(pausa, turno_solo_lectura: bool) -> dict:
    """PURA. {accion: «descartar»|«pedir_a_alex», motivo}.

    Solo se descarta sola una pausa que vino de un reinicio de la pasarela Y un turno de solo
    lectura. Cualquier otra pausa (o un turno que pudo escribir) se le pide a Alex con la orden
    para reabrirla: el sistema nunca decide por él cuando hay riesgo de perder trabajo.
    """
    if not isinstance(pausa, dict) or not pausa.get("sesion"):
        return {"accion": "pedir_a_alex", "motivo": "no hay una sesión identificada que descartar"}
    if not pausa_por_reinicio(pausa):
        return {"accion": "pedir_a_alex", "motivo": "la pausa no consta como reinicio de la pasarela"}
    if not turno_solo_lectura:
        return {"accion": "pedir_a_alex", "motivo": "el turno perdido pudo escribir"}
    return {"accion": "descartar", "motivo": "reinicio de la pasarela y turno de solo lectura"}


def descartar_sesion_hermes(sesion, ejecutar_orden=None, segundos=30) -> bool:
    """Descarta el turno perdido de una sesión de Hermes (solo cuando `decidir_pausa` lo autoriza).

    Es una orden de la CLI de Hermes; no lee credenciales ni archivos de sesión. Devuelve True
    si Hermes aceptó el descarte. La comprobación real es la llamada siguiente con el mismo
    `--resume`: si contesta, la sesión quedó sana y con su contexto.
    """
    if not sesion:
        return False
    ejecutar_orden = ejecutar_orden or correr
    try:
        rc, _ = ejecutar_orden(
            ["hermes", "sessions", "discard", str(sesion), "--yes"], segundos=segundos
        )
    except OSError:
        return False
    return rc == 0


# ── SES1121B · motores del presidente por capacidad y coste, y carga de la Mac ──────────
_DECISION_MARCAS = (
    "decide", "decisión", "decision", "elige", "rumbo", "aprueba", "rechaza",
    "prioriza", "qué hacemos", "que hacemos", "qué hago", "que hago",
)


def es_decision(texto) -> bool:
    """PURA. ¿El mensaje pide una decisión (y no una consulta o un resumen)?"""
    bajo = (texto or "").lower()
    return any(m in bajo for m in _DECISION_MARCAS)


def _claude_preside() -> bool:
    nivel = nivelador_claude.ajustes()
    return bool(nivel and nivel["activo"] and nivel["presidente"])


def modelo_presidente(es_decision_flag: bool = False) -> str:
    """Sonnet para lo normal; Opus cuando hay una decisión o el nivelador de potencia pone a Claude a presidir."""
    return MODELO_DIRECTOR if es_decision_flag or _claude_preside() else MODELO_PRESIDENTE


def orden_proveedores_presidente() -> list:
    """Orden de proveedores por capacidad y coste, sin duplicados.

    Hermes primero (sesión de dirección con herramientas, cuota gratuita), Claude después
    (Sonnet por defecto y Opus solo para decisiones), y el resto como respaldo.
    """
    orden = []
    for motor in ORDEN_MOTORES_PRESIDENTE:
        nombre = motor["motor"]
        if nombre not in orden:
            orden.append(nombre)
    for nombre in ("hermes", "claude", "agy", "chatgpt"):
        if nombre not in orden:
            orden.append(nombre)
    if _claude_preside():  # (NIV1222A) niveles alto y máximo: dirige Claude y Hermes queda de relevo
        orden = ["claude"] + [n for n in orden if n != "claude"]
    return orden


def texto_orden_motores() -> str:
    """PURA. La línea visible del orden: capacidad primero, coste después."""
    return (
        "Motores del presidente: Hermes con sesión y herramientas → Claude Sonnet con "
        "permisos_del_presidente() → Opus solo para decisiones."
    )


def texto_tabla_medio_sesion() -> str:
    """PURA. La tabla corta medio × sesión que va en el informe de uso."""
    return (
        "Medio × sesión: Hermes con sesión (contexto+herramientas, gratis) · Hermes nueva "
        "(contexto reconstruido, gratis) · Sonnet (permisos, medio) · Opus (decisiones, tope 40/día)."
    )


def recomendaciones_carga_mac() -> tuple:
    """PURA. Qué quitarle a la Mac de 8 GB para que la pasarela deje de reiniciarse.

    Coordina con AUT1121E (mover escritura a la nube) y ALM1121B (mover síntesis y archivado).
    """
    return (
        "Carga a quitar de la Mac: no ejecutar `next build` ni tsc/vitest con el enjambre vivo (8 GB).",
        "Carga a quitar de la Mac: bajar a 2-3 los agentes de escritura en paralelo; el resto a la nube (AUT1121E).",
        "Carga a quitar de la Mac: cerrar Antigravity/IDE pesados y `llama-server` de BitNet antes de las olas.",
        "Carga a quitar de la Mac: mover síntesis y archivado a ALM1121B; la pasarela de Hermes sola, sin builds.",
    )


def modelo_codex(pedido: str, ruta=None) -> str:
    """RES0101A · El modelo pedido si la cuenta de ChatGPT lo tiene; si no, el primero que Codex le ofrece.

    Con el plan gratuito `gpt-5-codex` da error 400. Sin la lista que Codex guarda, se deja el pedido."""
    try:
        with open(ruta or os.path.expanduser("~/.codex/models_cache.json"), encoding="utf-8") as f:
            modelos = json.load(f).get("models") or []
        ids = [m["slug"] for m in modelos if m.get("visibility") == "list" and m.get("slug")]
    except (OSError, ValueError, AttributeError, TypeError, KeyError):
        ids = []
    return pedido if pedido in ids or not ids else ids[0]


def orden_codex(modelo: str, raiz: str) -> list:
    """El prompt va por stdin («-» final)."""
    return [
        "codex",
        "exec",
        "-m",
        modelo,
        "-s",
        "read-only",
        "--skip-git-repo-check",
        "-C",
        raiz,
        "-",
    ]


def prompt_director(pregunta: str, historial: list, contexto: str) -> str:
    partes = [
        "Eres la dirección de Genesis de StarSeed OS. Responde en "
        "español, claro y breve.",
        "Reglas: no escribes código (lo escribe el enjambre tarea a tarea); "
        "propones olas, verificas puertas y decides rumbo; termina siempre "
        "con un informe de uso corto.",
    ]
    if contexto:
        partes.append("Contexto:\n" + contexto[:12000])
    if historial:
        lineas = []
        for turno in historial[-12:]:
            quien = "Maggasukha" if turno.get("rol") == "alex" else "Dirección"
            lineas.append(f"{quien}: {turno.get('texto', '')}")
        partes.append("Historial:\n" + "\n".join(lineas))
    partes.append("Pregunta de Maggasukha: " + pregunta)
    return "\n\n".join(partes)


#: DIR1111N · tiempos de las llamadas a proveedores. Lo que espera una persona: el Director presidente y
#: los intentos en sesión nueva no pasan de dos minutos (medido el 2026-11-11: una sesión nueva de Hermes
#: contesta en ~30-40 s cuando contesta; si no, se queda colgada hasta el tope, sea cual sea el contexto).
SEGUNDOS_PROVEEDOR_PRESIDENTE = 120
SEGUNDOS_SESION_FRESCA = 120
SEGUNDOS_AVISO_TELEGRAM = 60

# ── GEM1118A · Antigravity CLI (`agy`) como motor de la dirección ────────────────
# `agy` pide la entrada por terminal si no se le cierra: sin `stdin=DEVNULL` se queda colgado
# hasta que alguien escribe. `SIN_ENTRADA` es la marca para que `_correr` abra DEVNULL.
SEGUNDOS_AGY = SEGUNDOS_PROVEEDOR_PRESIDENTE + 15
#: Un prompt más largo que esto (o una revisión de plan) usa el modelo de plan.
TOPE_PROMPT_AGY = 6000
SIN_ENTRADA = object()

_AGY_FALLOS = (
    "quota", "rate limit", "ratelimit", "resource exhausted", "too many requests",
    "429", "402", "not logged in", "login required", "please log in", "unauthorized",
    "unauthenticated", "authentication", "session expired", "no session", "invalid api key",
    "api key", "permission denied", "insufficient", "credit", "billing",
    "tiempo agotado", "timed out", "timeout",
    "jetski: no output produced", "permission that headless mode cannot prompt",
    "auto-denied", "\"command\" permission",
)
_AGY_PERMISOS = (
    "jetski: no output produced",
    "permission that headless mode cannot prompt",
    "\"command\" permission",
    "auto-denied",
)
_AGY_TOPE_FALLO = 600


#: RES0101C: sin terminal, `agy` niega toda herramienta MCP y la respuesta sale vacía. Se le deja SOLO leer los
#: canales, y solo en la sesión que lanza la dirección (`--settings` no se guarda en su configuración).
AJUSTES_AGY_LECTURA = json.dumps(
    {"permissions": {"allow": ["mcp(starseed-director/canal_leer)", "mcp(starseed-director/leer_canal)"]}})


def orden_agy(prompt: str, modelo=None, segundos=None, con_permisos=True,
              canal=None, conversacion=None) -> list:
    """La orden de `agy` con la sesión de Google de Alex (100 % headless sin GUI).

    `--mode plan` (nunca `--dangerously-skip-permissions`): la dirección propone, no toca el repo.
    (ACC1121) `con_permisos` (encendido) le da la MISMA ficha que a Claude: `agy` no tiene
    `--allowedTools`, así que la puerta MCP y la lista cerrada van escritas en el prompt.
    (DIR1121) `canal` añade la ficha única del canal, la misma que en los demás medios.
    """
    if canal:
        prompt = prompt_con_ficha(canal, prompt)
    if con_permisos:
        prompt = prompt_con_permisos(prompt)
    segundos = int(segundos or SEGUNDOS_AGY)
    # DIR1201D: `conversacion` continúa el chat de Antigravity del canal (p. ej. el 28bb41f9 del
    # principal) para que el medio Antigravity IDE vea lo mismo que Hermes, Telegram y MetaGenesis.
    extra = ["--conversation", str(conversacion)] if conversacion else []
    return [
        "agy",
        *extra,
        "-p",
        prompt,
        "--model",
        modelo or MODELO_AGY,
        "--mode",
        "plan",
        "--settings",
        AJUSTES_AGY_LECTURA,
        "--disable-slash-commands",
        "--print-timeout",
        "%ds" % segundos,
        "--output-format",
        "json",
    ]


def _extraer_json_agy(crudo: str):
    """Intenta parsear `crudo` como dict JSON incluso si hay líneas de stderr delante del objeto raíz."""
    if not crudo:
        return None
    try:
        leido = json.loads(crudo)
        return leido if isinstance(leido, dict) else None
    except (TypeError, ValueError):
        pass
    decodificador = json.JSONDecoder()
    # Priorizar `{` al inicio de línea (del último al primero) para no capturar subobjetos como `usage`.
    inicio_linea = [i for i, ch in enumerate(crudo) if ch == "{" and (i == 0 or crudo[i - 1] in "\r\n")]
    otros = [i for i, ch in enumerate(crudo) if ch == "{" and i not in inicio_linea][::-1][:8]
    claves_raiz = ("response", "result", "text", "output", "content", "error", "errorMessage", "error_message", "status", "conversation_id")
    respaldo = None
    for idx in list(reversed(inicio_linea))[:8] + otros:
        try:
            obj, _ = decodificador.raw_decode(crudo[idx:])
            if not isinstance(obj, dict):
                continue
            if any(k in obj for k in claves_raiz):
                return obj
            if respaldo is None:
                respaldo = obj
        except ValueError:
            continue
    return respaldo


def _texto_agy(datos) -> str:
    if not isinstance(datos, dict):
        return ""
    for clave in ("response", "result", "text", "output", "content"):
        valor = datos.get(clave)
        if isinstance(valor, str) and valor.strip():
            return valor.strip()
    return ""


def _error_agy(datos) -> str:
    if not isinstance(datos, dict):
        return ""
    for clave in ("error", "errorMessage", "error_message"):
        valor = datos.get(clave)
        if isinstance(valor, dict):
            valor = valor.get("message") or valor.get("type")
        if valor:
            return str(valor).strip()
    if datos.get("is_error") or datos.get("success") is False:
        return str(datos.get("message") or datos.get("response") or "agy devolvió un error").strip()
    if str(datos.get("status") or "").lower() in ("error", "failed", "failure"):
        return str(datos.get("message") or "agy devolvió un error").strip()
    return ""


def _uso_agy(datos):
    uso = datos.get("usage") if isinstance(datos, dict) else None
    uso = uso if isinstance(uso, dict) else {}

    def entero(*claves):
        for clave in claves:
            valor = uso.get(clave)
            if isinstance(valor, (int, float)):
                return int(valor)
        return 0

    return entero("input_tokens", "prompt_tokens"), entero("output_tokens", "completion_tokens")


def leer_agy(salida, rc=0) -> dict:
    """PURA. Traduce la salida de `agy` (JSON, stderr+JSON o texto) al dict común del Director.

    Respuesta vacía, permiso headless denegado, código distinto de 0, «[tiempo agotado]», cuota
    o sesión caída cuentan como fallo: `texto` sale vacío y `error` dice el motivo, para que el
    Director pase al motor siguiente y nunca publique un error o JSON crudo como respuesta.
    """
    crudo = (salida or "").strip()
    datos = _extraer_json_agy(crudo)

    error = _error_agy(datos)
    texto = _texto_agy(datos) if datos is not None else crudo
    modelo = datos.get("model") if isinstance(datos, dict) else None
    tokens_entrada, tokens_salida = _uso_agy(datos)

    bajo = crudo.lower()
    if "[tiempo agotado]" in bajo:
        error = error or "tiempo agotado"
    elif rc != 0 and not error:
        error = "agy salió con código %s" % rc
    if not error and not texto and any(p in bajo for p in _AGY_PERMISOS):
        error = "agy headless pidió permiso de comando no interactivo y no produjo respuesta"
    if not error and not texto:
        error = "respuesta vacía de agy"
    if not error and any(p in bajo for p in _AGY_PERMISOS) and len(crudo) < 2000 and not texto:
        error = "agy headless sin salida por permiso denegado"
    if not error and len(texto) < _AGY_TOPE_FALLO and any(m in texto.lower() for m in _AGY_FALLOS):
        error = texto
    return {
        "texto": "" if error else texto,
        "modelo": modelo,
        "tokens_entrada": tokens_entrada,
        "tokens_salida": tokens_salida,
        "error": error or None,
    }


#: DIR1111N · gancho opcional: un `callable` que devuelve un gestor de contexto. El cartero lo usa para
#: soltar el cerrojo de su estado mientras dura la llamada bloqueante (nadie espera detrás de un proveedor).
SOLTAR_DURANTE_LLAMADA = None

#: CLA1126A · control de aviso único "Not logged in" por proceso.
_AVISO_NO_LOGUEADO_ENVIADO = False


def _es_claude_automatico(orden) -> bool:
    """True si la orden es un uso AUTOMÁTICO de `claude` (no interactivo)."""
    if not orden or not isinstance(orden, (list, tuple)):
        return False
    return orden[0] == "claude" and "-p" in orden


def _reset_aviso_no_logueado() -> None:
    """Reinicia el estado del aviso (para tests)."""
    global _AVISO_NO_LOGUEADO_ENVIADO
    _AVISO_NO_LOGUEADO_ENVIADO = False


def _marcar_aviso_no_logueado_enviado() -> None:
    global _AVISO_NO_LOGUEADO_ENVIADO
    _AVISO_NO_LOGUEADO_ENVIADO = True


def _aviso_no_logueado_ya_enviado() -> bool:
    return _AVISO_NO_LOGUEADO_ENVIADO


def correr(orden, entrada=None, segundos=300, env=None, cwd=None, canal_decir=None, tarea_id=None):
    """Ejecuta la orden en su propio grupo de procesos.

    Devuelve (rc, salida); al agotar el tiempo mata el grupo completo.

    Para uso AUTOMÁTICO de `claude` (con `-p`):
    - Adquiere el cerrojo flock (solo uno a la vez)
    - Usa CLAUDE_CODE_OAUTH_TOKEN de ~/.starseed/env si existe
    - Si sale "Not logged in", envía UN solo aviso al canal Principal (vía canal_decir)
    """
    gancho = SOLTAR_DURANTE_LLAMADA

    if _es_claude_automatico(orden):
        # Uso automático de claude: cerrojo + token + aviso único
        env_preparado = preparar_env_claude(env or os.environ)
        if entrada is None:
            entrada = SIN_ENTRADA  # sin esto espera a la entrada heredada y mezcla un aviso en la respuesta
        with cerrojo_claude_auto():
            with (gancho() if gancho else contextlib.nullcontext()):
                rc, salida = _correr(orden, entrada, segundos, env_preparado, cwd)
                token = env_preparado.get("CLAUDE_CODE_OAUTH_TOKEN")
                if token and token_rechazado(rc, salida):
                    # RES0101A: el token guardado ya no vale; se prueba con la sesión de la Mac (llavero).
                    sin_token = {k: v for k, v in env_preparado.items() if k != "CLAUDE_CODE_OAUTH_TOKEN"}
                    rc2, salida2 = _correr(orden, entrada, segundos, sin_token, cwd)
                    if rc2 == 0:
                        marcar_token_invalido(token)
                    rc, salida = rc2, salida2
            if (detectar_no_logueado(salida) or token_rechazado(rc, salida)) and not _aviso_no_logueado_ya_enviado():
                if canal_decir:
                    avisar_no_logueado(canal_decir, tarea_id)
                _marcar_aviso_no_logueado_enviado()
            return rc, salida
    else:
        # Otros comandos: comportamiento original
        with (gancho() if gancho else contextlib.nullcontext()):
            return _correr(orden, entrada, segundos, env, cwd)


def _correr(orden, entrada, segundos, env, cwd):
    if entrada is SIN_ENTRADA:  # GEM1118A: `agy` espera si hereda la entrada; DEVNULL lo cierra.
        entrada, stdin = None, subprocess.DEVNULL
    else:
        stdin = subprocess.PIPE if entrada is not None else None
    proc = subprocess.Popen(
        orden,
        stdin=stdin,
        stdout=subprocess.PIPE,
        stderr=subprocess.STDOUT,
        env=env,
        cwd=cwd,
        start_new_session=True,
        text=True,
    )
    try:
        salida, _ = proc.communicate(input=entrada, timeout=segundos)
        return proc.returncode, salida or ""
    except subprocess.TimeoutExpired:
        try:
            os.killpg(os.getpgid(proc.pid), signal.SIGKILL)
        except (ProcessLookupError, PermissionError):
            pass
        try:
            # DIR1111N: un nieto que conserve la tubería no debe colgar al cartero tras matar el grupo.
            salida, _ = proc.communicate(timeout=10)
        except subprocess.TimeoutExpired:
            salida = ""
        return -9, (salida or "") + "\n[tiempo agotado]"


# ════════════════════════════════════════════════════════════════════════════
# GEM1119C · Antigravity para dirección: planes, revisiones, decisiones largas
# ════════════════════════════════════════════════════════════════════════════

PAPEL_DIRECCION = "director_presidente"
# Tiempo para trabajo en segundo plano (sin tope de 120 s del chat): 10 min por defecto
SEGUNDOS_AGY_FONDO = 600


@dataclass
class ResultadoAgyFondo:
    """Resultado de una llamada a agy en segundo plano."""
    texto: str
    modelo: str
    tokens_entrada: int
    tokens_salida: int
    duracion_seg: float
    error: str | None = None
    en_reserva: bool = False
    fallback_usado: str | None = None


def _aviso_inicio_agy(papel: str, modelo: str, callback: Callable[[str], None] | None = None) -> None:
    """Envía aviso al chat de que empieza el trabajo en segundo plano con agy."""
    msg = f"[agy · {papel}] Iniciando con {modelo} (trabajo en segundo plano, sin tope de 120 s)…"
    if callback:
        callback(msg)
    else:
        print(msg, file=sys.stderr, flush=True)


def _aviso_fin_agy(papel: str, modelo: str, ok: bool, duracion: float, tokens_entrada: int,
                   callback: Callable[[str], None] | None = None) -> None:
    """Envía aviso al chat de que terminó el trabajo en segundo plano."""
    estado = "completado" if ok else "falló"
    msg = (f"[agy · {papel}] {estado} con {modelo} en {duracion:.1f}s "
           f"({tokens_entrada} tokens entrada)")
    if callback:
        callback(msg)
    else:
        print(msg, file=sys.stderr, flush=True)


def correr_agy_fondo(
    prompt: str,
    papel: str = PAPEL_DIRECCION,
    callback_aviso: Callable[[str], None] | None = None,
    segundos: int = SEGUNDOS_AGY_FONDO,
) -> ResultadoAgyFondo:
    """Ejecuta `agy` en segundo plano para tareas largas de la dirección.

    Flujo:
    1. Obtiene el modelo para el papel (con reserva del 20 %).
    2. Si el modelo principal está en reserva o falla, usa alternativas (agy → Hermes → Codex).
    3. Mide tiempo de arranque y tokens de base.
    4. Registra uso en el medidor (~/.starseed/antigravity-uso.json).
    5. Devuelve resultado estructurado con aviso de inicio/fin vía callback.

    Args:
        prompt: Prompt completo para la tarea (plan, revisión, informe, decisión).
        papel: Papel que define el modelo (default: "director_presidente").
        callback_aviso: Función para enviar avisos al chat (recibe str).
        segundos: Timeout para la llamada (default 600s = 10 min).

    Returns:
        ResultadoAgyFondo con texto, modelo, tokens, duración, error y fallback usado.
    """
    # 1. Modelo principal y alternativas para el papel
    modelo_principal, alternativas = obtener_modelo_para_papel(papel)
    en_reserva_principal = en_reserva(modelo_principal)

    # Si el principal está en reserva, la primera alternativa ya fue puesta al frente por obtener_modelo_para_papel
    modelos_a_probar = [modelo_principal] + alternativas

    # 2. Aviso de inicio
    _aviso_inicio_agy(papel, modelos_a_probar[0], callback_aviso)

    # 3. Probar modelos en orden (agy → Hermes → Codex)
    for i, modelo in enumerate(modelos_a_probar):
        es_agy = not modelo.startswith(("hermes", "codex", "nim/", "xkiro/", "openrouter", "aihubmix", "llm7"))
        inicio = time.perf_counter()
        error_cuota: str | None = None
        fallback_usado = None if i == 0 else modelo

        try:
            if es_agy:
                # Llamada a agy con stdin=DEVNULL, modo plan, timeout extendido
                # Usa CARPETA_TRABAJO_AGY como cwd: solo lectura, no espacio de trabajo
                orden = orden_agy(prompt, modelo=modelo, segundos=segundos)
                rc, salida = correr(orden, entrada=SIN_ENTRADA, segundos=segundos, cwd=CARPETA_TRABAJO_AGY)
                datos = leer_agy(salida, rc)
                texto = datos.get("texto", "")
                tokens_entrada = datos.get("tokens_entrada", 0)
                tokens_salida = datos.get("tokens_salida", 0)
                error = datos.get("error")
                if error and any(p in error.lower() for p in ("quota", "rate limit", "429", "402", "credit", "billing")):
                    error_cuota = error
            elif modelo == "hermes":
                # Fallback a Hermes
                orden = orden_hermes(prompt)
                rc, salida = correr(orden, entrada=SIN_ENTRADA, segundos=segundos, cwd=Path.cwd())
                # Hermes no devuelve JSON estructurado; parseo simple
                texto = salida.strip() if rc == 0 else ""
                tokens_entrada = 0
                tokens_salida = 0
                error = None if rc == 0 and texto else (salida.strip() or "hermes falló")
            elif modelo == "codex":
                # Fallback a Codex
                orden = orden_codex("gpt-4o", CARPETA_TRABAJO_AGY)
                rc, salida = correr(orden, entrada=prompt, segundos=segundos, cwd=CARPETA_TRABAJO_AGY)
                texto = salida.strip() if rc == 0 else ""
                tokens_entrada = 0
                tokens_salida = 0
                error = None if rc == 0 and texto else (salida.strip() or "codex falló")
            else:
                # Otros proveedores (nim, xkiro, etc.) - no implementados aquí
                continue

            duracion = time.perf_counter() - inicio

            # 4. Registrar uso si es agy
            if es_agy:
                registrar_uso(modelo, duracion, error_cuota)

            # 5. Éxito
            if texto and not error:
                _aviso_fin_agy(papel, modelo, True, duracion, tokens_entrada, callback_aviso)
                return ResultadoAgyFondo(
                    texto=texto,
                    modelo=modelo,
                    tokens_entrada=tokens_entrada,
                    tokens_salida=tokens_salida,
                    duracion_seg=duracion,
                    error=None,
                    en_reserva=en_reserva_principal,
                    fallback_usado=fallback_usado,
                )
            else:
                # Fallo de este modelo, continuar con el siguiente
                if error_cuota:
                    _aviso_fin_agy(papel, modelo, False, duracion, tokens_entrada, callback_aviso)
                continue

        except Exception as e:
            duracion = time.perf_counter() - inicio
            if es_agy:
                registrar_uso(modelo, duracion, str(e))
            continue

    # 6. Todos fallaron
    _aviso_fin_agy(papel, modelos_a_probar[0], False, 0, 0, callback_aviso)
    return ResultadoAgyFondo(
        texto="",
        modelo=modelos_a_probar[0],
        tokens_entrada=0,
        tokens_salida=0,
        duracion_seg=0,
        error="Todos los modelos fallaron o están en reserva",
        en_reserva=en_reserva_principal,
        fallback_usado="ninguno",
    )


def medir_y_proponer_optimizacion_agy(modelo: str = "gemini-3.8-flash-low") -> dict:
    """Mide tiempo de arranque y tokens base de agy y propone optimizaciones.

    Returns:
        dict con 'tiempo_arranque_seg', 'tokens_base_estimados', 'propuestas'
    """
    tiempo, tokens = medir_tiempo_arranque_agy(modelo)
    propuestas = proponer_reduccion_tokens_base()
    return {
        "modelo": modelo,
        "tiempo_arranque_seg": round(tiempo, 2),
        "tokens_base_estimados": tokens,
        "propuestas": propuestas,
    }


def obtener_modelo_direccion() -> tuple[str, list[str]]:
    """Obtiene el modelo principal y alternativas para el papel 'director_presidente'.

    Returns:
        (modelo_principal, lista_alternativas)
    """
    return obtener_modelo_para_papel(PAPEL_DIRECCION)


# ════════════════════════════════════════════════════════════════════════════
# MOT1206A · Llamada con relevo automático a motores del director
# ════════════════════════════════════════════════════════════════════════════

try:
    import equipo_claude as EQ
except Exception:
    EQ = None

try:
    import antigravity_flota as AF
except Exception:
    AF = None

USO_JSONL = os.path.expanduser("~/.starseed/produccion/equipo-claude/uso.jsonl")


def _sistema_agente(agente: str) -> str:
    """Obtiene el prompt de sistema de un agente del equipo Claude. PURA."""
    if EQ and agente in EQ.POR_ID:
        return EQ.sistema(agente)
    return f"Eres un agente especializado: {agente}. Responde en español, claro y profesional."


def _construir_prompt_completo(agente: str, pedido: str) -> str:
    """Construye el prompt completo (sistema del agente + pedido). PURA."""
    return _sistema_agente(agente) + "\n\n" + pedido


def _hoy(ahora=None) -> str:
    return time.strftime("%Y-%m-%d", time.localtime(ahora or time.time()))


def _anotar_uso(registro: dict, casa=None) -> None:
    """Anota uso en uso.jsonl del equipo Claude. `casa` puede ser directorio o archivo."""
    if casa and os.path.isdir(casa):
        ruta = os.path.join(casa, "uso.jsonl")
    else:
        ruta = casa or USO_JSONL
    os.makedirs(os.path.dirname(ruta), exist_ok=True)
    with open(ruta, "a", encoding="utf-8") as f:
        f.write(json.dumps(registro, ensure_ascii=False) + "\n")


def _llamar_agy(prompt: str, modelo=None, timeout=900, run=None, casa=None) -> dict:
    """Llama a Antigravity (Gemini) vía agy. Devuelve dict estilo equipo_claude."""
    modelo = modelo or "gemini-4-neon-high"
    cmd = orden_agy(prompt, modelo=modelo, segundos=timeout)
    rc, salida = _extraer_rc_salida((run or correr)(cmd, entrada=None, segundos=timeout, cwd=CARPETA_TRABAJO_AGY))
    datos = leer_agy(salida, rc)
    if datos.get("error"):
        return {"ok": False, "error": datos["error"], "texto": "", "json": None, "modelo": modelo, "motor": "agy"}
    texto = datos.get("texto", "")
    return {"ok": True, "error": None, "texto": texto, "json": json_de_texto(texto), "modelo": modelo, "motor": "agy"}


def _llamar_codex(prompt: str, modelo=None, timeout=900, run=None, casa=None) -> dict:
    """Llama a Codex (ChatGPT) vía codex exec. Devuelve dict estilo equipo_claude."""
    try:
        import cupo_codex as CC
        modelo = CC.modelo_vigente(modelo or "gpt-5.6-sol") or (modelo or "gpt-5.6-sol")
    except Exception:
        modelo = modelo or "gpt-5.6-sol"
    cmd = orden_codex(modelo, CARPETA_TRABAJO_AGY)
    rc, salida = _extraer_rc_salida((run or correr)(cmd, entrada=prompt, segundos=timeout, cwd=CARPETA_TRABAJO_AGY))
    if rc != 0:
        return {"ok": False, "error": f"codex salió con código {rc}: {salida[:200]}", "texto": "", "json": None, "modelo": modelo, "motor": "codex"}
    try:
        datos = json.loads(salida)
        texto = datos.get("response") or datos.get("result") or salida
    except Exception:
        texto = salida
    return {"ok": True, "error": None, "texto": texto, "json": json_de_texto(texto), "modelo": modelo, "motor": "codex"}


def _llamar_flota(prompt: str, timeout=900, run=None, casa=None) -> dict:
    """Llama a la flota gratuita (enjambre). Devuelve dict estilo equipo_claude."""
    cmd = ["starseed-enjambre.py", "encolar", "--tarea", json.dumps({
        "tipo": "analisis", "prompt": prompt, "modelo": "gratuito"
    })]
    rc, salida = _extraer_rc_salida((run or correr)(cmd, segundos=timeout, cwd=Path.cwd()))
    if rc != 0:
        return {"ok": False, "error": f"flota falló: {salida[:200]}", "texto": "", "json": None, "modelo": "flota-gratuita", "motor": "flota"}
    try:
        datos = json.loads(salida)
        texto = datos.get("resultado") or salida
    except Exception:
        texto = salida
    return {"ok": True, "error": None, "texto": texto, "json": json_de_texto(texto), "modelo": "flota-gratuita", "motor": "flota"}


def llamar_con_relevo(
    agente: str,
    pedido: str,
    cwd=None,
    con_herramientas=True,
    timeout=900,
    modelo=None,
    mcp=None,
    run=None,
    casa=None,
    cerrojo=None,
    llamar_agy_fn=None,
    llamar_codex_fn=None,
    llamar_flota_fn=None,
) -> dict:
    """Llama a un agente con relevo automático a motores del director si Claude no está disponible.

    Uso típico: cuando `equipo_claude.llamar` devuelve `limite: True` o `presupuesto: True`.

    Orden de relevo (por coste): 1) Gemini vía Antigravity (agy), 2) Codex si tiene crédito, 3) Flota gratuita.
    Devuelve el resultado + campos: motor (str), relevo (bool).
    Anota el relevo en uso.jsonl.
    """
    prompt_completo = _construir_prompt_completo(agente, pedido)

    agy_fn = llamar_agy_fn or (lambda p: _llamar_agy(p, timeout=timeout, run=run, casa=casa))
    codex_fn = llamar_codex_fn or (lambda p: _llamar_codex(p, timeout=timeout, run=run, casa=casa))
    flota_fn = llamar_flota_fn or (lambda p: _llamar_flota(p, timeout=timeout, run=run, casa=casa))

    motores_relevo = [
        ("agy", lambda: agy_fn(prompt_completo)),
        ("codex", lambda: codex_fn(prompt_completo)),
        ("flota", lambda: flota_fn(prompt_completo)),
    ]

    for motor_nombre, motor_fn in motores_relevo:
        r = motor_fn()
        _anotar_uso({
            "dia": _hoy(), "t": time.strftime("%H:%M:%S"), "agente": agente, "modelo": r.get("modelo"),
            "ok": r.get("ok"), "motor": motor_nombre, "relevo": True,
            "error": (r.get("error") or "")[:160]
        }, casa)
        if r.get("ok"):
            r["motor"], r["relevo"] = motor_nombre, True
            return r

    return {"ok": False, "error": "Todos los motores de relevo fallaron", "texto": "", "json": None,
            "modelo": "ninguno", "motor": "ninguno", "relevo": True}


# Para compatibilidad con código existente que usa MODELO_AGY / MODELO_AGY_PLAN
def modelo_agy_para_prompt(prompt: str) -> str:
    """Selecciona el modelo agy según la longitud del prompt (compatibilidad)."""
    if len(prompt) > TOPE_PROMPT_AGY:
        return MODELO_AGY_PLAN
    return MODELO_AGY
