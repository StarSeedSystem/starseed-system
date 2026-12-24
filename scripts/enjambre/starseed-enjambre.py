#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""starseed-enjambre · orquestador PARALELO del enjambre libre de StarSeed OS (v2, Ola 227)

  python3 ~/.local/bin/starseed-enjambre.py cola.json [--workers 3] [--solo ID,ID] [--sin-revision] [--aprobacion] [--integrar-bloqueantes]

Qué hace (todo gratis: opencode → NVIDIA NIM para escribir; OpenRouter/NIM/Gemini para revisar):
  · N trabajadores en paralelo, cada uno en su propio `git worktree` (rama ola/<id>) → nadie pisa a nadie.
  · Puertas por tarea: tsc (una a la vez, la Mac tiene 8 GB) → reparación automática → vitest → revisión
    cruzada por OTRO proveedor → commit en la rama → integración en main (rebase + ff), serializada.
  · Conflicto al integrar = reintento limpio de la tarea sobre el main nuevo (una vez).
  · Cupos por proveedor (req/min) y semáforo de concurrencia para no pasar los límites gratuitos.
  · Supervisor: eventos → bitácora local (olas/eventos.jsonl) + bus Supabase (relevo_eventos) +
    `hermes send` para lo importante + `starseed-relevo nota`. Verificador final: tsc + vitest en main.
  · `depende: ["ID"]` en una tarea la hace esperar a esas tareas Y exigir que se integraron
    (si una terminó sin commit, la dependiente queda «bloqueada»; con `depende_opcional` solo avisa).
  · Un modelo solo se retira si el CATÁLOGO del proveedor confirma que ya no existe
    (`debe_retirar`): las pistas «does not exist» de la salida de las herramientas no cuentan.
Estado: olas/progreso.json + progreso.md (mismo formato de siempre) + logs/<id>.log + revisiones.md

Tiempos configurables:
  · STARSEED_ESCRITURA_S — tope de una llamada de escritura de cualquiera de los motores.
  · STARSEED_LATIDO_MEDIO_MAX_S / STARSEED_ARRIENDO_S — salud del medio y lease de la tarea.
  · STARSEED_COLGADO_S — sin crecer en bytes reales del worktree se considera colgado (300 s).
"""

import datetime, hashlib, json, os, re, subprocess, sys, threading, time, urllib.request, urllib.error, shutil, collections, importlib
import signal
import tempfile
import contextlib, fcntl


def donde_sin_declarar(plataforma=None):
    """PURA. Dónde corre un orquestador al que nadie le dijo dónde: macOS es «mac» y el resto, «nube».

    (2026-12-05, DIR1205D) Sin STARSEED_DONDE todo el orquestador leía «nube». Una cola lanzada en la Mac
    con `demonio.py` (las de la dirección, las de los directores) se creía la nube: `_en_la_mac()` daba
    False, las puertas tsc de fuera (GitHub y el A1) no se usaban y el tsc entero corría en la Mac de
    8 GB con 9 GB de swap. MAL1205A (el encaminamiento de la malla, 934 líneas) murió así: «tsc no
    terminó (sin memoria)», con sus eventos firmados «donde: nube». La nube, el A1 y la Maggabox son
    Linux y sus lanzadores sí declaran dónde corren (`lanzador.py`, `oracle_a1.py`, el nodo)."""
    return "mac" if (plataforma or sys.platform) == "darwin" else "nube"


def declarar_donde(entorno=None, plataforma=None):
    """Deja STARSEED_DONDE puesto si nadie lo declaró y devuelve el vigente. Lo declarado siempre manda."""
    entorno = os.environ if entorno is None else entorno
    actual = (entorno.get("STARSEED_DONDE") or "").strip()
    if not actual:
        actual = donde_sin_declarar(plataforma)
        entorno["STARSEED_DONDE"] = actual
    return actual


# Solo al correr de verdad (no al importarlo las pruebas) y ANTES de cualquier lectura de STARSEED_DONDE
# de este archivo: las constantes de más abajo (`_INSTANCIA`, `_SERVIDOR`) la leen al cargar.
if __name__ == "__main__":
    declarar_donde()

# La decisión de salud, vencimiento y reparto vive fuera para poder probarla sin lanzar una ola.

_MTIMES_MODULOS = {"comprobar_en_a1": 0.0, "comprobar_en_github": 0.0}
DIRECTORIO_ENJAMBRE = os.path.dirname(os.path.abspath(__file__))
if DIRECTORIO_ENJAMBRE not in sys.path:
    sys.path.insert(0, DIRECTORIO_ENJAMBRE)
from medios import (
    area_de_tarea,
    ficha_ide,
    tope_de_silencio,
    normalizar_medios,
    medios_para_la_foto,
    podar_medios,
    registrar_resultado,
    renovar_arriendo,
    repartir,
    vencer_arriendos,
    ordenar_medios,
    _es_modelo_lento,
)

# Qué pasarelas caben para un prompt de este tamaño. Fuera del archivo para poder probar la
# aritmética sin lanzar una ola; ver el porqué en limite_proveedor.py.
import limite_proveedor as _limite_proveedor

# Mensajes de Maggasukha a un agente en marcha (2026-09-20): ver mensajes_agente.py.
import mensajes_agente as _mensajes
# (Ola 1018L · L) Tarjeta de habilidad de Matt Pocock al final del prompt del escritor.
import habilidades_enjambre as _habilidades_enjambre
# (ENT1129A) NODE_ENV=production no llega a npm/npx y node_modules se repara si faltan vitest/tsc.
import entorno_node as _entorno_node
from clasificar_fallo_motor import clasificar
from puerta_degenerados import archivos_degenerados, secretos_en_cambios
from proveedor_anthropic import cabeceras_api as cabeceras_anthropic
from proveedor_anthropic import escalon as escalon_anthropic, ordenar_por_precio

# (2026-09-29) Sueños profundos: las tareas `tipo: "analisis"` LEEN código y escriben un
# informe (analista.py: map → reduce → contraste con la flota gratuita). Sin worktree, sin
# tsc, sin integrar. Si el módulo faltara, el orquestador arranca igual y esas tareas fallan
# con un motivo claro en vez de caer en el camino de escritura.
try:
    import analista as _analista
except Exception:  # pragma: no cover — instalación sin el módulo
    _analista = None

# ── Escritor Antigravity (agy) ────────────────────────────────────────────────
# Antigravity CLI puede escribir con modelos gratuitos de Google (Gemini) y
# Claude. Se integra como un escritor más del enjambre: los modelos con prefijo
# `antigravity/` o `agy/` se escriben con la CLI de Antigravity.
try:
    import escritor_agy as _escritor_agy

    MODELOS_ANTIGRAVITY_DISPONIBLES = _escritor_agy.MODELOS_AGY
except Exception:  # pragma: no cover — instalación sin el módulo o sin agy
    _escritor_agy = None

    MODELOS_ANTIGRAVITY_DISPONIBLES = []

# ── Escritor Claude Plan (claude -p) ─────────────────────────────────────────────
# Escritor especializado en tareas de planificación y documentación.
# Solo se usa cuando el cupo semanal de Claude está por debajo del 85%.
# Modelo recomendado: sonnet para escribir, opus solo para fallos difíciles.
# Se importa explícitamente desde scripts/enjambre/ (la copia buena con `claude -p`
# y --allowedTools actualizados), no desde scripts/puente/ (la copia vieja que usa
# `claude exec -m … -s workspace-write -C` que Claude Code no entiende).
try:
    import importlib.util
    import os
    DIRECTORIO_ENJAMBRE = os.path.dirname(os.path.abspath(__file__))
    RUTA_ESCRITOR_ENJAMBRE = os.path.join(DIRECTORIO_ENJAMBRE, "escritor_claude_plan.py")
    if os.path.exists(RUTA_ESCRITOR_ENJAMBRE):
        spec = importlib.util.spec_from_file_location(
            "escritor_claude_plan_enjambre", RUTA_ESCRITOR_ENJAMBRE
        )
        if spec is not None and spec.loader is not None:
            mod = importlib.util.module_from_spec(spec)
            spec.loader.exec_module(mod)
            _escritor_claude = mod
        else:
            raise ImportError("no se pudo crear spec")
    else:
        raise ImportError("no existe scripts/enjambre/escritor_claude_plan.py")

    MODELOS_CLAUDE_DISPONIBLES = _escritor_claude.MODELOS_CLAUDE
    CLAUDE_DISPONIBLE = _escritor_claude.claude_esta_disponible()
except Exception:  # pragma: no cover — instalación sin el módulo
    _escritor_claude = None

    MODELOS_CLAUDE_DISPONIBLES = []
    CLAUDE_DISPONIBLE = False

# (COL1012D) Puntos de control: cada 5 min el trabajo a medias de cada agente deja de
# vivir solo en el disco de esta máquina (contrato: architecture/colmena-relevo-contenedores.md).
try:
    import puntos_control as _puntos_control
except Exception:  # pragma: no cover — sin el módulo, el orquestador funciona como antes
    _puntos_control = None

# GUA1113A · Guardia del disco: tope del núcleo y vigía del worktree para los agentes, nada grande ni
# generado en los commits y un freno por espacio libre. Sin el módulo el orquestador arranca igual.
try:
    import guardia_disco as _gd

    DiscoDesbocado = _gd.DiscoDesbocado
except Exception:  # pragma: no cover — instalación sin el módulo
    _gd = None

    class DiscoDesbocado(RuntimeError):
        """Marcador: sin guardia_disco nadie la lanza."""



# El MISMO archivo corre en la Mac de Maggasukha y en el contenedor de Cowork: sin variables de
# entorno, adivina el repositorio por dónde exista (Mac: ~/Documents/starseed-os-main;
# nube: ~/starseed-system) y coloca los worktrees al lado.
def _raiz_por_defecto():
    for c in (
        "~/Documents/starseed-os-main",
        "~/starseed-system",
        "/home/claude/starseed-system",
    ):
        if os.path.isdir(os.path.expanduser(c)):
            return os.path.expanduser(c)
    return os.path.expanduser("~/starseed-system")


ROOT = os.environ.get("STARSEED_ROOT") or _raiz_por_defecto()
MEM = os.path.join(ROOT, "starseed_memory_root")
OLAS = os.path.join(MEM, "olas")
LOGS = os.path.join(OLAS, "logs")
WT_BASE = os.environ.get("STARSEED_WT") or (
    os.path.expanduser("~/Documents/starseed-wt")
    if "/Documents/" in ROOT
    else os.path.join(os.path.dirname(ROOT), "starseed-wt")
)
PROG_JSON = os.path.join(OLAS, "progreso.json")
PROG_MD = os.path.join(OLAS, "progreso.md")
REVIS = os.path.join(OLAS, "revisiones.md")
EVENTOS = os.path.join(OLAS, "eventos.jsonl")
#: (COL1012D) dónde se anota el último punto de control de cada tarea ({tid: {rama, sha, t}}).
RUTA_PUNTOS = os.path.join(OLAS, "puntos-control.json")
RELEVO = os.path.expanduser("~/.local/bin/starseed-relevo")
SUPABASE_URL = "https://pqzdpmedcsgcedkvndzl.supabase.co"


def _node_del_repo():
    """PATH con el Node que pide el repo delante, o None si no hay ninguno instalado.

    POR QUÉ (2026-09-14). `package.json` declara `engines: 22.x` y `.nvmrc` dice 22, pero el
    primer `node` del PATH de la Mac es v20.17. Los shells NO interactivos no cargan nvm, así
    que las puertas corrían con 20.17 — y jsdom y su cadena de CSS exigen >= 20.19. Resultado:
    `vitest` resumía «1734 passed» y salía con código 1, y NUEVE archivos de pruebas de
    componentes no llegaban ni a cargarse. Cinco días con 65 pruebas sin ejecutar y la puerta
    de publicación en rojo por algo que no era el código.

    No se clava una versión aquí: se lee `.nvmrc` y se coge la más alta instalada de esa serie.
    Si no hay ninguna, se devuelve None y todo sigue como antes — esto nunca puede impedir que
    el enjambre arranque en una máquina sin nvm.
    """
    try:
        with open(os.path.join(ROOT, ".nvmrc"), encoding="utf-8") as f:
            serie = f.read().strip()
    except Exception:
        serie = "22"
    mayor = serie.lstrip("v").split(".")[0]
    base = os.path.expanduser("~/.nvm/versions/node")
    try:
        candidatas = [d for d in os.listdir(base) if d.startswith("v%s." % mayor)]
    except OSError:
        return None

    def clave(v):
        try:
            return tuple(int(x) for x in v.lstrip("v").split("."))
        except ValueError:
            return (0,)

    for v in sorted(candidatas, key=clave, reverse=True):
        binario = os.path.join(base, v, "bin")
        if os.path.exists(os.path.join(binario, "node")):
            return binario + os.pathsep + os.environ.get("PATH", "")
    return None


def heap_tsc_mb(node_options, defecto=2560):
    """PURA. El montón de tsc lo marca el MEDIO: el `NODE_OPTIONS` con que se lanzó el orquestador
    (la nube 6144, el A1 4096) y, si no dice nada o dice menos, el de la Mac (2560).

    (2026-10-14, medido en el run 38611110290) `ENV_TSC` era 2560 en todos los medios y pisaba el
    `NODE_OPTIONS` del job: en la nube (runner de 16 GB) el tsc de la puerta moría por memoria con
    2560 y con 3584, dos de cada tres tareas salían «tsc no terminó (sin memoria)», gastaban su
    envío a la nube y acababan «agotadas»: la nube se quedó sin nada que coger."""
    m = re.search(r"--max-old-space-size[= ](\d+)", node_options or "")
    return max(defecto, int(m.group(1))) if m else defecto


#: Lo que se pide en el reintento por memoria: nunca menos de 3584 ni menos que el del medio.
TSC_HEAP_MB = heap_tsc_mb(os.environ.get("NODE_OPTIONS"))
_PATH_NODE = _node_del_repo()


def env_tsc():
    """Devuelve el env para tsc/vitest con el heap actual (respeta mocks de TSC_HEAP_MB en tests)."""
    e = {"NODE_ENV": "development", "NODE_OPTIONS": "--max-old-space-size=%d" % TSC_HEAP_MB}
    if _PATH_NODE:
        e["PATH"] = _PATH_NODE
    return e


# PRI01 · prioridad de tareas en la cola ──────────────────────────────────────
def prioridad_de_tarea(t):
    """PURA: devuelve la prioridad de una tarea como float.
    - `prioridad` (número) si existe y es número.
    - 100.0 si `urgente` es verdadero o el título empieza por «URGENTE».
    - 0.0 en cualquier otro caso. Nunca lanza."""
    try:
        p = t.get("prioridad")
        if isinstance(p, (int, float)) and not isinstance(p, bool):
            return float(p)
    except Exception:
        pass
    if t.get("urgente") is True:
        return 100.0
    titulo = str(t.get("titulo") or "").strip()
    if titulo.upper().startswith("URGENTE"):
        return 100.0
    return 0.0


def ordenar_pendientes(tareas):
    """PURA: devuelve las mismas tareas ordenadas por prioridad (mayor a menor),
    y a igualdad EN EL ORDEN EN QUE VENÍAN (orden estable). No quita ni añade ninguna."""
    if not isinstance(tareas, list):
        return tareas
    # enumerate para mantener el orden original como desempate estable
    enumeradas = list(enumerate(tareas))
    enumeradas.sort(key=lambda par: (-prioridad_de_tarea(par[1]), par[0]))
    return [t for _, t in enumeradas]


# PRI01: falta enganchar en main() donde se elige la siguiente tarea pendiente
# (el bucle itera `pendientes.items()`; se debe ordenar la vista antes de iterar)

# ESCRITORES: solo NIM (opencode con aihubmix/tokenrouter devuelve «sin cambios» en segundos, sin
# editar archivos; esos dos se quedan de REVISORES, donde sí funcionan por HTTP directo).
# ⚠️ Verificados contra GET /v1/models el 2026-09-04: gpt-oss-120b devolvía 410 (fin de vida el
# 2026-09-03) y qwen3-coder-480b ya no existe en el catálogo. Si un modelo desaparece, opencode
# falla y la tarea se marca «sin cambios» sin motivo aparente: revalida esta lista antes de una ola.
MODELOS = [
    # (2026-09-16) PRIMERO lo que está VERIFICADO escribiendo hoy. El 16/09 el enjambre
    # pasó un día entero rotando entre pasarelas mudas mientras OpenRouter —con clave
    # válida en ~/.hermes/.env y 18 modelos gratuitos con herramientas— NI SIQUIERA
    # ESTABA EN ESTA LISTA, y Groq —con clave válida en ~/.starseed/env— tampoco.
    # Toda la escritura acabó cayendo en la suscripción de ChatGPT hasta agotarla.
    # `north-mini-code` es el que se probó escribiendo de verdad (creó un archivo con
    # una llamada de herramienta), no solo contestando a un chat: son cosas distintas.
    # (2026-09-19, 17:30) Gemini DIRECTO (Google AI Studio, GEMINI_API_KEY): opencode
    # CREÓ hola.txt con `google/gemini-3.6-flash` en 15 s (/tmp/prueba-escritor2). Es
    # el único gratuito de hoy que escribe con herramientas y 1M de contexto, así que
    # va el primero. opencode lee la clave de GOOGLE_GENERATIVE_AI_API_KEY (alias de
    # GEMINI_API_KEY en ~/.starseed/env). Tiene cupo diario: al 429 el renovador lo
    # aparta («google» en el informe) y la rotación sigue sola.
    "google/gemini-3.6-flash",
    # (2026-10-10, CAP1010) NIM MEDIDO HOY con opencode 1.18.33 en el A1 (edición real de un
    # archivo, no un chat). Con orden corta: nemotron-3-super ESCRIBE (60 s), glm-5.3 (76 s) y
    # gpt-oss-20b (52 s); deepseek-v4.1-flash no terminó en 300 s. Con contexto de tamaño real
    # (metagenesis.md, ~14k tokens, leído por la herramienta): nemotron-3-super ESCRIBE (23 s) y
    # glm-5.3 (56 s); gpt-oss-20b contestó en 9 s SIN editar → no entra. Por chat de 16 tokens
    # desde la Mac: nemotron 0,7 s · glm-5.3 1,2 s · kimi-k3 44,9 s (la sonda de 25 s lo da por
    # «no contesta»: saturado en NIM, no la Mac — gpt-oss-20b contesta en 0,6 s).
    # ⚠️ El id de nemotron era «nvidia/nemotron-3-super-120b-a12b» SIN la organización: NIM lo
    # llama «nvidia/nemotron-3-super-120b-a12b», así que en opencode es
    # «nvidia/nvidia/nemotron-…». `validar_modelos` lo sacaba en CADA arranque como «retirado
    # del catálogo» (run 38070585964) y la nube se quedaba sin su escritor más rápido.
    # Fuera: deepseek-v4-pro-0813 (ya no está en el catálogo) y deepseek-v4-flash-0731 (410:
    # fin de vida el 2026-09-21). Los que escriben hoy van delante; kimi-k3 conserva su mérito
    # en la Mac (`orden_por_merito`), pero la nube no tiene progreso.json y arranca con este
    # orden tal cual (rota entre los tres primeros).
    # (2026-11-03, 1103 · S) NIM cambió su catálogo: kimi-k3 y glm-5.3 ya no están y nemotron-3-super se lista pero
    # da 404. Medido con opencode en la Mac (archivo creado con la herramienta Write): nemotron-3-ultra-550b-a55b
    # ESCRIBE en 47 s y minimax-m3.1-flash ESCRIBE en 161 s. glm-5.3-flash y deepseek-v4.1-flash no contestan en 40 s.
    "nvidia/nvidia/nemotron-3-ultra-550b-a55b",
    "nvidia/minimaxai/minimax-m3.1-flash",
    "nvidia/nvidia/nemotron-3-super-120b-a12b",
    "nvidia/z-ai/glm-5.3",
    "nvidia/moonshotai/kimi-k3",
    # (2026-09-16, 19:45) Grok entra con clave propia de Maggasukha y VERIFICADO escribiendo:
    # el renovador lo sondeó con dieciséis tokens y respondió. Es de pago, así que va
    # detrás de lo gratuito que funcione, pero delante de lo que está mudo.
    "xai/grok-4.6",
    "xai/grok-build-0.1",
    "openrouter/cohere/north-mini-code:free",
    "openrouter/nvidia/nemotron-3-super-120b-a12b:free",
    "openrouter/google/gemma-4-31b-it:free",
    "openrouter/thinkingmachines/inkling:free",
    "openrouter/nex-agi/nex-n2.5-pro:free",
    # (2026-09-20, 06:20) Groq NO escribe: su tramo gratuito limita 8000 TPM (gpt-oss-120b)
    # y 7000 ITPM (qwen3.8-27b) y nuestros prompts de escritura pesan 19-22k tokens →
    # «Request too large» a los 0 s en todos. Sigue de REVISOR (prompts cortos).
    # (2026-10-10, CAP1010) Vuelto a medir con opencode real en el A1: qwen3.8-27b «Request
    # too large … ITPM: Limit 7000, Requested 7498» CON EL PROMPT MÍNIMO (el sistema de opencode
    # ya pasa de 7000), y gpt-oss-120b «property 'reasoning_content' is unsupported» (opencode
    # devuelve el razonamiento en el historial y Groq lo rechaza). Sigue de revisor.
    # (2026-10-10, CAP1010) APINEX FUERA DE LA ROTACIÓN: sus `free/*` contestan 402 «Free 10M
    # tokens used. Buy a subscription» y los demás «available only with a subscription»
    # (medido desde la Mac, 15:10). No es un cupo que vuelva a medianoche: es el regalo de
    # 10M tokens gastado. Vuelve solo si Maggasukha compra suscripción (no se hace sin su palabra).
    # (2026-09-09, latido :52) llm7 es el UNICO proveedor que escribe SIN NINGUNA CLAVE.
    # Va primero: sin el arriba, una tarea gasta sus DOS intentos en pasarelas que sin
    # clave rechazan la generacion en ~4 s. Con claves, modelos_para rota como siempre.
    "llm7/minimax-m2.7",
    # xKiro primero: 40 modelos gratis con tool-calling y 5M tokens/día, y opencode SÍ edita
    # archivos con ellos (probado en vivo el 2026-09-04 con qwen3-coder-plus y minimax-m3;
    # aihubmix y tokenrouter fallaban justo aquí). Alterna proveedor para repartir la carga.
    "xkiro/qwen/qwen3-coder-plus:free",
    "xkiro/minimax/minimax-m3:free",
    # (2026-10-10, CAP1010) TOKENROUTER FUERA: glm-5.3-free contesta 503 «No available channel
    # … model_not_found» (desde el 2026-10-06) y su ÚNICO modelo `:free` que queda
    # (nemotron-3-nano-omni-30b-a3b-reasoning:free) da 403 «credit limit insufficient: $0».
    # No hay nada gratis que opencode pueda usar ahí.
    "xkiro/qwen/qwen3.8-max:free",
    "xkiro/deepseek/deepseek-v4-pro",
    "xkiro/mistralai/devstral-medium",
    # llm7/gpt-oss también escribió en la prueba, pero con calidad baja: solo entra en la
    # rotación de una tarea si TODOS sus archivos son Markdown (ver apto_para_tarea).
    "llm7/gpt-oss",
    # Claude Plan: escritor especializado en tareas de planificación.
    # Solo se usa cuando el cupo semanal está < 85% (lector_limites_claude).
    # Modelo recomendado: sonnet para escribir, opus solo para fallos difíciles.
    "claude/sonnet",
    "claude/opus",
]

# (2026-10-21) OpenCode Zen: modelos GRATIS del propio opencode (Maggasukha cargó su clave con
# `opencode auth login`). Solo los gratuitos («-free» y big-pickle): los demás modelos de Zen
# (claude-*, gpt-*, gemini-*) son de pago y NUNCA entran aquí. Y solo donde hay clave de Zen: sin
# ella opencode falla y la tarea gastaría el intento.
#
# (2026-12-12, HERMES-ZEN-1212) glm-5.3-flash-free y minimax-m3.1-flash-free SE RETIRARON: opencode
# ya no los tiene en su catálogo y contestan «Model not found: opencode/…» al instante. Como la lista
# es estática, cada tarea que llegaba a Zen gastaba 2 intentos y ~2-3 min en ellos antes de llegar a
# uno vivo (medido en vivo el 12-12: «ProviderModelNotFoundError» en el log de DIR1212N). La lista se
# comprobó contra el catálogo REAL de la máquina (`opencode models`): de los 4 antiguos solo siguen
# vivos deepseek-v4.1-flash-free y big-pickle; se añaden los gratuitos que sí lista hoy el catálogo
# (nemotron-3.5-lightning-free es el verificado en starseed_memory_root/metodologia-ia.md).
# Para volver a comprobar: `opencode models | grep '^opencode/' | grep -E 'free|big-pickle'`.
MODELOS_ZEN_GRATIS = [
    "opencode/deepseek-v4.1-flash-free",
    "opencode/nemotron-3.5-lightning-free",
    "opencode/big-pickle",
    "opencode/flint-v1.1-free",
    "opencode/muse-ember-1.1-free",
]


ARCHIVOS_CLAVE_ZEN = ("~/.starseed/env", "~/.hermes/.env")


def hay_clave_zen(entorno=None, ruta_auth=None, archivos=None):
    """¿Puede opencode usar OpenCode Zen en esta máquina? Clave en el entorno (OPENCODE_API_KEY), en
    los archivos de entorno de la máquina (el A1 y la nube la tienen ahí) o proveedor «opencode» en
    el auth.json de opencode (la Mac, tras `opencode auth login`). Solo mira si existe."""
    entorno = os.environ if entorno is None else entorno
    if str(entorno.get("OPENCODE_API_KEY") or "").strip():
        return True
    for archivo in (ARCHIVOS_CLAVE_ZEN if archivos is None else archivos):
        try:
            with open(os.path.expanduser(archivo), encoding="utf-8") as f:
                if any(re.match(r"\s*(export\s+)?OPENCODE_API_KEY\s*=\s*\S", l) for l in f):
                    return True
        except OSError:
            pass
    ruta = ruta_auth or os.path.expanduser("~/.local/share/opencode/auth.json")
    try:
        with open(ruta, encoding="utf-8") as f:
            return "opencode" in (json.load(f) or {})
    except (OSError, ValueError, TypeError):
        return False


def con_zen(modelos, hay_clave, tras=1):
    """PURA. La rotación con los gratuitos de Zen detrás de los `tras` primeros (Gemini directo va
    delante), sin repetir ninguno. Sin clave, la lista tal cual."""
    if not hay_clave:
        return list(modelos)
    nuevos = [m for m in MODELOS_ZEN_GRATIS if m not in modelos]
    return list(modelos[:tras]) + nuevos + list(modelos[tras:])


MODELOS[:] = con_zen(MODELOS, hay_clave_zen())

# (2026-09-08, Ola 296 · CX2) ESCRITORES DE COSTE CERO: Codex CLI escribe contra la suscripción
# Pro de ChatGPT de Maggasukha (`~/.codex/auth.json` con `auth_mode: chatgpt`), NO contra créditos de la
# API (esa cuenta está a cero: 429 `insufficient_quota`). Por eso van los PRIMEROS de la rotación
# cuando la máquina los tiene: son gratis y de calidad alta.
# Verificado en la Mac el 2026-09-09 con `codex exec -m …`: `gpt-5.6-sol` responde. Los modelos
# `gpt-5.2-codex` y `gpt-5.1-codex` NO se ponen aquí a propósito: con cuenta de ChatGPT devuelven
# «400 · not supported when using Codex with a ChatGPT account» y solo quemarían intentos.
try:
    _rp3 = os.path.join(ROOT, "scripts", "puente")
    if _rp3 not in sys.path:
        sys.path.insert(0, _rp3)
    import cupo_codex as _cupo_codex
except Exception:  # sin el módulo, se comporta como antes

    class _cupo_codex(object):  # noqa: N801
        @staticmethod
        def puede_escribir():
            return True

        @staticmethod
        def agotado_en(salida):
            return False

        @staticmethod
        def sin_modelo_en(salida):
            return False

        HORAS_SIN_MODELO = 24

        @staticmethod
        def anotar(motivo="", horas=3.0):
            return 0

        @staticmethod
        def modelo_vigente(pedido):
            return str(pedido or "").split("/", 1)[-1]


MODELOS_CODEX = ["codex/gpt-5.6-sol"]
RUTA_CODEX_AUTH = os.path.expanduser("~/.codex/auth.json")


def codex_disponible() -> bool:
    """¿Puede ESTA máquina escribir con Codex? (2026-09-08, Ola 296 · CX2)

    Dos condiciones a la vez: que el binario `codex` exista (solo está en la Mac) y que la sesión
    guardada sea la de ChatGPT, que es la que va contra la suscripción. Del archivo de sesión se
    mira ÚNICAMENTE `auth_mode`: los `tokens` no se copian a ninguna variable, ni se registran en
    eventos ni en logs. Cualquier problema al leerlo (no existe, JSON roto, permisos) = no
    disponible, nunca una excepción que tumbe el arranque.

    (2026-09-16) El interruptor pasa de OPT-IN a OPT-OUT, y no es un capricho. La condición
    era `STARSEED_CODEX_ESCRITOR == "1"`, y esa variable NO estaba puesta en ningún sitio
    permanente: ni en los plist de launchd, ni en `~/.starseed/env`, ni en el lanzamiento
    de Genesis. Solo aparecía en estas dos comprobaciones y en una prueba que la simula. Es
    decir: desde la ola 296, que construyó esto y lo dejó verificado, TODOS los
    orquestadores han arrancado con Codex apagado. La capacidad de escritura de coste cero
    que da la suscripción de ChatGPT llevaba ahí, viva, sin que nadie la usara — comprobado
    hoy: `codex exec -m gpt-5.6-sol` responde en 6.235 tokens y no toca créditos de API.

    Las condiciones de verdad ya estaban debajo y son las buenas: que el binario exista y
    que la sesión guardada sea la de ChatGPT. Si esas dos se cumplen, Codex puede escribir.
    `STARSEED_CODEX_ESCRITOR=0` lo apaga a mano cuando haga falta."""
    # (2026-09-17) Y ADEMÁS: si la suscripción se agotó hace poco, no se intenta.
    # Esta tarde cinco tareas seguidas volvieron `sin_cambios` con «You've hit your
    # usage limit» en el log — CU3b, RS3b, RS1p y las dos del Dream. El dato se sabía
    # desde la primera; lo que faltaba era guardárselo. Codex vive en
    # `pasarelas.SIEMPRE`, así que el filtro que aparta a las pasarelas medidas como
    # mudas no lo mira nunca, y cada tarea volvía a elegirlo.
    try:
        if not _cupo_codex.puede_escribir():
            return False
    except Exception as e:
        # (2026-10-03, SP092916) Un fallo al leer el cupo NO es cupo disponible: el
        # `pass` anterior repetía el bug de las cinco tareas `sin_cambios`. Se
        # registra y se asume sin cupo (prudente).
        try:
            evento(
                "aviso", "", "cupo_codex.puede_escribir falló, asumo sin cupo: %s" % e
            )
        except Exception:
            pass
        return False
    if os.environ.get("STARSEED_CODEX_ESCRITOR", "1").strip().lower() in (
        "0",
        "no",
        "false",
    ):
        return False
    if not ruta_codex():
        return False
    try:
        with open(RUTA_CODEX_AUTH, encoding="utf-8") as f:
            datos = json.load(f)
        return isinstance(datos, dict) and datos.get("auth_mode") == "chatgpt"
    except Exception:
        return False


class ConjuntoCaduco(set):
    """Un `set` cuyos miembros CADUCAN (2026-10-06, autocuración del enjambre).

    Maggasukha: «los agentes y procesos están detenidos… Genesis debería
    autorrepararse». Medido esa noche: un orquestador vivo desde las 18:10 tenía a las
    22:55 a sus tres trabajadores «esperando proveedor» con apinex, freellmapi y Google
    respondiendo a la sonda. MUERTOS vivía para toda la corrida: un cuelgue o un 429 de
    las 19:00 seguía vetando el modelo a las 23:00, y la espera solo miraba a los
    apartados de ESA tarea. Ahora cada veto dura `horas` (por defecto
    STARSEED_MUERTOS_TTL_MIN, 45 min) y al caducar el modelo vuelve a pasar por la sonda
    de 1 token antes de escribir: si sigue mal, se vuelve a apartar en un segundo.

    Mismo interfaz que `set` para quien lo usa (`in`, `add`, `discard`, iterar, `len`).
    """

    def __init__(self, ttl_s=None, reloj=time.time):
        super().__init__()
        self._ttl_s = float(
            ttl_s
            if ttl_s is not None
            else 60 * int(os.environ.get("STARSEED_MUERTOS_TTL_MIN", "45") or 45)
        )
        self._hasta = {}
        self._reloj = reloj

    def add(self, elemento, horas=None):
        dura = self._ttl_s if horas is None else float(horas) * 3600
        fin = self._reloj() + max(0.0, dura)
        # Un veto nuevo nunca ACORTA uno más largo que ya estuviera puesto.
        self._hasta[elemento] = max(fin, self._hasta.get(elemento, 0.0))
        super().add(elemento)

    def _purgar(self):
        ahora_ = self._reloj()
        for e in [e for e, fin in list(self._hasta.items()) if fin <= ahora_]:
            self._hasta.pop(e, None)
            super().discard(e)

    def __contains__(self, elemento):
        fin = self._hasta.get(elemento)
        if fin is not None and fin <= self._reloj():
            self._hasta.pop(elemento, None)
            super().discard(elemento)
            return False
        return super().__contains__(elemento)

    def __iter__(self):
        self._purgar()
        return iter(list(super().__iter__()))

    def __len__(self):
        self._purgar()
        return super().__len__()

    def discard(self, elemento):
        self._hasta.pop(elemento, None)
        super().discard(elemento)

    def remove(self, elemento):
        self._hasta.pop(elemento, None)
        super().remove(elemento)

    def clear(self):
        self._hasta.clear()
        super().clear()

    def caduca(self, elemento):
        """Epoch en que vuelve a contar el modelo (None si no está vetado)."""
        return self._hasta.get(elemento) if elemento in self else None


MUERTOS = ConjuntoCaduco()  # modelos vetados en esta corrida; cada veto caduca (ver arriba)
PROCESOS = {}  # tarea -> Popen de opencode en marcha (para poder cortarlo)
CORTADOS = set()  # tareas cuyo opencode ha matado el vigilante: no cuentan como intento
PROCESOS_LOCK = threading.Lock()
# BASES del salvavidas: registro de commits de protección por tarea. Se protege
# con PROCESOS_LOCK porque varios hilos pueden escribir notas simultáneamente.
BASES: dict[str, dict] = {}
FIN = threading.Event()  # lo levanta main() al terminar, para parar al vigilante

# Pistas de que ha fallado el PROVEEDOR, no el modelo: un «sin cambios» por esto es falso.
PISTAS_PROVEEDOR = (
    "end of life",
    "no longer available",
    '"status":410',
    "gone:",
    "unauthorized",
    "too many requests",
    "rate limit",
    "model not found",
    "does not exist",
    "ai_apicallerror",
    "econnrefused",
    "fetch failed",
    "internal server error",
    "database is locked",
    # (2026-09-20) Dos fallos a los 0 s que contaban como «sin cambios» del modelo:
    "has invalid value",  # cabecera rechazada por el fetch de opencode (X-Title no ASCII)
    "request too large",  # cupo de tokens/minuto del proveedor menor que el prompt (Groq)
    # (2026-12-20, BLQ1220B) NVIDIA nemotron estuvo 'DEGRADED' y sus cortes 'stream interrupted'
    # contaban como fallos del MODELO en lugar de del proveedor. Se añaden como pistas de
    # proveedor: solo cuentan en líneas de error de la API, no en transcripciones normales.
    "degraded",
    "stream interrupted",
)  # SQLite de opencode ocupada por otro agente: no es culpa del modelo
PISTAS_DEFUNCION = (
    "end of life",
    "no longer available",
    "model not found",
    "does not exist",
)


def fallo_de_proveedor(salida):
    """¿La salida indica un fallo del proveedor, no el modelo?

    Válido solo si la pista aparece en una línea de error de la API:
    - Empieza por "Error", "AI_APICallError", '{"error"' o lleva "HTTP Error"
    - No cuenta si aparece en la transcripción de herramientas del agente.

    Devuelve la pista encontrada, o None si no es un fallo del proveedor.
    """
    salida_str = salida or ""
    # Eliminar códigos ANSI para búsqueda coherente
    salida_limpia = re.sub(r"(?:\x1b)?\[[0-9;]*m", "", salida_str)
    lb_sin_ansi = salida_limpia.lower()
    lineas = [re.sub(r"(?:\x1b)?\[[0-9;]*m", "", l).strip() for l in salida_str.splitlines() if l.strip()]
    
    # Buscar pistas nuevas ("degraded", "stream interrupted") solo en líneas de error API
    for linea in lineas:
        lb = linea.lower()
        # Usar la versión sin ANSI para startswith
        linea_sin_ansi = re.sub(r"(?:\x1b)?\[[0-9;]*m", "", linea)
        es_error_api = (
            linea_sin_ansi.startswith(("Error", "AI_APICallError", '{"error"'))
            or "HTTP Error" in linea_sin_ansi
        )
        if es_error_api:
            for pista in ("degraded", "stream interrupted"):
                if pista in lb:
                    return pista
    
    # Buscar pistas existentes en toda la salida (retrocompatibilidad)
    # Pero excluir "degraded" y "stream interrupted" ya que ya se manejaron arriba
    for pista in PISTAS_PROVEEDOR:
        if pista in ("degraded", "stream interrupted"):
            continue  # ya se manejaron en la búsqueda anterior
        if pista in lb_sin_ansi:
            return pista
    return None


#: (2026-10-03) apinex pasó modelos «free/» a suscripción: opencode contesta
#: «Error: This model is currently available only with a subscription» en 1-2 s, el intento
#: contaba como «sin cambios» del modelo (uno de los 5 de la tarea) y Jev lo volvía a elegir
#: para reintentar en otras tareas (CC1003A, LP1003 y SP092916 en diez minutos).
PISTAS_DE_PAGO = (
    "available only with a subscription",
    "buy a subscription",
    "requires a subscription",
    "subscription required",
    "requires a paid plan",
)
_ANSI = re.compile(r"(?:\x1b)?\[[0-9;]*m")


def exige_pago(salida):
    """PURA: la línea de error de la API si el proveedor exige pagar por ESTE modelo, o "".

    Solo cuenta en una línea de error de la API (como `debe_retirar`): la salida de una
    herramienta del agente puede hablar de suscripciones sin que el modelo pida nada. Los
    colores ANSI de opencode van delante de «Error:» y se quitan antes de mirar."""
    for linea in (salida or "").splitlines():
        l = _ANSI.sub("", linea).strip()
        bajo = l.lower()
        if any(p in bajo for p in PISTAS_DE_PAGO) and (
            l.startswith(("Error", "AI_APICallError", '{"error"')) or "HTTP Error" in l
        ):
            return l[:160]
    return ""


CATALOGOS = {
    "nvidia": (
        "https://integrate.api.nvidia.com/v1/models",
        ("NVIDIA_API_KEY", "NVIDIA_SHARED_KEY"),
    ),
    "xkiro": ("https://api.xkiro.com/v1/models", ("XKIRO_API_KEY",)),
    "apinex": ("https://apinex.bond/v1/models", ("STARSEED_PASARELA_APINEX_KEY",)),
    "anthropic": ("https://api.anthropic.com/v1/models", ("ANTHROPIC_API_KEY",)),
}


def apartar_si_pide_pago(tid, modelo, salida):
    """Si el proveedor pide suscripción para `modelo`: fuera de la rotación de esta corrida
    (MUERTOS), anotado como fallido en la tarea (baja su mérito) y SIN gastar intento.
    Devuelve True si lo apartó."""
    linea = exige_pago(salida)
    if not linea:
        return False
    MUERTOS.add(modelo, horas=HORAS_PAGO)
    try:
        _anotar_fallido(tid, modelo)
    except Exception:
        pass
    evento(
        "proveedor",
        tid,
        "%s pide suscripción de pago (%s) → fuera de la rotación, sin gastar intento"
        % (modelo, linea[:100]),
    )
    # (2026-10-04) Con DOS modelos del mismo proveedor pidiendo pago, el proveedor entero
    # sale HORAS_PAGO horas para TODAS las olas (archivo de salud compartido): esa noche
    # CDA1004 y CDF1004 gastaron sus intentos en seis modelos de apinex seguidos.
    prov = proveedor_de(modelo)
    PIDEN_PAGO.setdefault(prov, set()).add(modelo)
    if len(PIDEN_PAGO[prov]) >= 2 and not sin_cupo(prov):
        try:
            marcar_sin_cupo(
                prov,
                "%d modelos piden suscripción de pago" % len(PIDEN_PAGO[prov]),
                HORAS_PAGO,
            )
        except Exception:
            pass
        evento(
            "proveedor_caido",
            tid,
            "%s: %d modelos piden suscripción → fuera %d h para todas las olas"
            % (prov, len(PIDEN_PAGO[prov]), HORAS_PAGO),
        )
    return True


#: Modelos que han pedido pago en esta corrida, por proveedor (ver apartar_si_pide_pago).
PIDEN_PAGO = {}
HORAS_PAGO = int(os.environ.get("STARSEED_HORAS_PAGO", "6"))


# ── apartado por cuelgues repetidos (2026-10-04, Ola 1004C) ─────────────────
# gemini-3.6-flash se colgó 45 veces en dos días sin escribir ni una: cada cuelgue
# costaba ~300 s y la siguiente tarea lo volvía a elegir, porque MUERTOS vive solo en
# memoria y el orquestador se relanza a menudo. La racha de cuelgues se guarda en
# disco y a la COLGADOS_MAX seguida el modelo sale de la rotación HORAS_COLGADO horas.
COLGADOS_MAX = int(os.environ.get("STARSEED_COLGADOS_MAX", "5"))
HORAS_COLGADO = int(os.environ.get("STARSEED_HORAS_COLGADO", "6"))
ARCHIVO_COLGADOS = os.path.expanduser("~/.starseed/colgados.json")


def contar_colgado(datos, modelo, ahora):
    """PURA: suma un cuelgue seguido sin escribir a `datos[modelo]`. Si el último
    cuelgue tiene más de 24 h, la racha está fría y la cuenta empieza de 1."""
    ent = datos.get(modelo) or {}
    seguidos = int(ent.get("seguidos") or 0)
    ultimo = float(ent.get("ultimo") or 0)
    if ahora - ultimo > 24 * 3600:
        seguidos = 0
    datos[modelo] = {"seguidos": seguidos + 1, "ultimo": ahora}
    return datos


def anotar_escritura(datos, modelo):
    """PURA: un éxito de escritura rompe la racha de cuelgues del modelo."""
    ent = datos.get(modelo) or {}
    datos[modelo] = {"seguidos": 0, "ultimo": float(ent.get("ultimo") or 0)}
    return datos


def _colgados_leer():
    try:
        d = json.load(open(ARCHIVO_COLGADOS, encoding="utf-8"))
        return d if isinstance(d, dict) else {}
    except Exception:
        return {}


def _colgados_guardar(d):
    try:
        os.makedirs(os.path.dirname(ARCHIVO_COLGADOS), exist_ok=True)
        tmp = ARCHIVO_COLGADOS + ".tmp"
        with open(tmp, "w", encoding="utf-8") as f:
            json.dump(d, f, ensure_ascii=False, indent=1)
        os.replace(tmp, ARCHIVO_COLGADOS)
    except Exception:
        pass


def apartar_si_se_cuelga(tid, modelo):
    """El vigilante cortó a `modelo` por no escribir: cuenta la racha (persistente) y,
    a la COLGADOS_MAX seguida, fuera de la rotación. Con DOS modelos distintos del
    mismo proveedor ya en racha, el proveedor entero sale HORAS_COLGADO horas.
    Devuelve True si apartó el modelo. Nunca lanza."""
    try:
        datos = contar_colgado(_colgados_leer(), modelo, time.time())
        _colgados_guardar(datos)
    except Exception:
        return False
    if int((datos.get(modelo) or {}).get("seguidos") or 0) < COLGADOS_MAX:
        return False
    MUERTOS.add(modelo, horas=HORAS_COLGADO)
    evento(
        "proveedor",
        tid,
        "%s se colgó %d veces seguidas sin escribir → fuera de la rotación"
        % (modelo, COLGADOS_MAX),
    )
    prov = proveedor_de(modelo)
    en_racha = [
        m
        for m, e in datos.items()
        if proveedor_de(m) == prov
        and int((e or {}).get("seguidos") or 0) >= COLGADOS_MAX
    ]
    if len(en_racha) >= 2 and not sin_cupo(prov):
        try:
            marcar_sin_cupo(
                prov,
                "modelos colgados sin escribir: " + ", ".join(en_racha)[:150],
                HORAS_COLGADO,
            )
        except Exception:
            pass
        evento(
            "proveedor_caido",
            tid,
            "%s: %d modelos colgados sin escribir → fuera %d h para todas las olas"
            % (prov, len(en_racha), HORAS_COLGADO),
        )
    return True


def anotar_escritura_ok(modelo):
    """El modelo escribió con éxito: rompe su racha de cuelgues en el archivo."""
    try:
        _colgados_guardar(anotar_escritura(_colgados_leer(), modelo))
    except Exception:
        pass


def apartar_colgados_al_arrancar():
    """Al construir la rotación: los modelos con racha viva (seguidos >= COLGADOS_MAX
    y último cuelgue dentro de HORAS_COLGADO) entran directamente en MUERTOS."""
    limite = time.time() - HORAS_COLGADO * 3600
    for m, e in _colgados_leer().items():
        try:
            if (
                int((e or {}).get("seguidos") or 0) >= COLGADOS_MAX
                and float((e or {}).get("ultimo") or 0) > limite
            ):
                # Lo que le queda a su racha, no el veto corto por defecto.
                resto_h = (float((e or {}).get("ultimo") or 0) - limite) / 3600
                MUERTOS.add(m, horas=max(0.25, resto_h))
        except Exception:
            pass


_CATALOGOS_CACHE = {}  # proveedor -> (epoch, set de ids o None si falló la consulta)
_ANTHROPIC_ORDENADOS = []


def _cabeceras_api(prov, key, contenido=False):
    if prov == "anthropic":
        return cabeceras_anthropic(key, contenido)
    cabeceras = {
        "Authorization": "Bearer " + key,
        "User-Agent": "starseed-enjambre/2 (+starseed-os)",
    }
    if contenido:
        cabeceras["Content-Type"] = "application/json"
    return cabeceras


def catalogo_proveedor(prov):
    """Catálogo vivo del proveedor (conjunto de ids de modelo), cacheado 10 minutos
    (2026-09-07, Ola 261). Lo consultan validar_modelos() y debe_retirar(); el caché evita
    una petición HTTP por cada sospecha de defunción. Devuelve None si el proveedor no
    tiene catálogo conocido (tokenrouter, llm7), si no hay clave o si la consulta falló."""
    global _ANTHROPIC_ORDENADOS
    if prov not in CATALOGOS:
        return None
    ts, datos = _CATALOGOS_CACHE.get(prov, (0, None))
    if time.time() - ts < 600:
        return datos
    url, claves = CATALOGOS[prov]
    key = next(
        (
            ENV.get(k) or os.environ.get(k)
            for k in claves
            if ENV.get(k) or os.environ.get(k)
        ),
        None,
    )
    datos = None
    if key:
        try:
            req = urllib.request.Request(url, headers=_cabeceras_api(prov, key))
            lista = json.loads(urllib.request.urlopen(req, timeout=30).read()).get(
                "data", []
            )
            if prov == "anthropic":
                _ANTHROPIC_ORDENADOS = ordenar_por_precio(lista)
            datos = {m["id"] for m in lista}
        except Exception:
            datos = None
    _CATALOGOS_CACHE[prov] = (time.time(), datos)
    return datos


def debe_retirar(modelo, salida, catalogo=None):
    """Decide, de forma PURA, si un modelo sale de la rotación al ver una pista de defunción
    (2026-09-07, Ola 261). Devuelve (retirar: bool, motivo: str).

    Antes la pista «does not exist» se buscaba en TODA la salida de opencode, incluida la
    salida de las herramientas que el agente ejecuta: en la Ola 264 un `git show main:…`
    respondió «fatal: path … does not exist in 'main'» y el orquestador retiró dos modelos
    de NIM que seguían vivos en el catálogo. Por eso ahora:
      · Si hay catálogo (nvidia, xkiro), manda él: solo se retira si ya NO está en él.
      · Si NO hay catálogo (tokenrouter, llm7), la pista solo cuenta cuando aparece en una
        línea de error de la API (empieza por `Error`/`AI_APICallError`/`{"error"` o lleva
        «HTTP Error»), nunca dentro de la salida de una herramienta del agente."""
    pista = next((p for p in PISTAS_DEFUNCION if p in (salida or "").lower()), None)
    if not pista:
        return False, ""
    prov = proveedor_de(modelo)
    if catalogo is not None:
        if modelo.split("/", 1)[1] in catalogo:
            return False, "%s sigue en el catálogo de %s" % (modelo, prov)
        return True, "%s ya no está en el catálogo de %s (pista: %s)" % (
            modelo,
            prov,
            pista,
        )
    # Sin catálogo de referencia: solo valen las líneas de error reales de la API.
    for linea in (salida or "").splitlines():
        # (SUP1206B) opencode pinta «Error:» en rojo: con los códigos de color delante no empezaba por
        # «Error» y dos modelos retirados de Zen (glm-5.3-flash-free, minimax-m3.1-flash-free) se
        # intentaban en cada tarea.
        l = re.sub(r"\x1b\[[0-9;]*m", "", linea).strip()
        if pista in l.lower() and (
            l.startswith(("Error", "AI_APICallError", '{"error"')) or "HTTP Error" in l
        ):
            return True, "línea de error de la API: " + l[:120]
    return (
        False,
        "la pista «%s» no salió de una línea de error de la API (salida de una herramienta)"
        % pista,
    )


#: La lista COMPLETA de escritores, antes de apartar por estado de pasarela.
#: Existe porque el filtro era destructivo: `MODELOS[:] = utiles` borraba los
#: apartados y ya no había manera de que volvieran sin reiniciar el orquestador.
MODELOS_TODOS = []
#: Sello del último informe de pasarelas aplicado a la rotación.
ROTACION = {"sello": ""}
RUTA_ROTACION_OPTIMIZADA = os.path.expanduser(
    "~/.starseed/rotacion-optimizada.json"
)
_ROTACION_OPTIMIZADA_CACHE = {"ruta": "", "leida": None, "datos": {}}


def _instante_rotacion(valor):
    """Convierte epoch, datetime o ISO a epoch; None indica un dato roto."""
    if isinstance(valor, (int, float)) and not isinstance(valor, bool):
        return float(valor)
    if isinstance(valor, datetime.datetime):
        return valor.timestamp()
    if not isinstance(valor, str) or not valor.strip():
        return None
    try:
        texto = valor.strip().replace("Z", "+00:00")
        return datetime.datetime.fromisoformat(texto).timestamp()
    except (ValueError, OverflowError):
        return None


def aplicar_rotacion_optimizada(base, datos, ahora):
    """PURA: aplica una rotación vigente sin mutar la lista recibida."""
    if not isinstance(base, list) or not isinstance(datos, dict):
        return base
    claves = ("delante", "detras", "probar")
    if any(
        not isinstance(datos.get(clave), list)
        or any(not isinstance(m, str) for m in datos.get(clave, []))
        for clave in claves
    ):
        return base
    caduca = _instante_rotacion(datos.get("caduca"))
    instante = _instante_rotacion(ahora)
    if caduca is None or instante is None or caduca <= instante:
        return base

    def unicos(modelos):
        salida = []
        for modelo in modelos:
            if modelo not in salida:
                salida.append(modelo)
        return salida

    delante = unicos([m for m in datos["delante"] if m in base])
    detras = unicos([m for m in datos["detras"] if m in base and m not in delante])
    probar = unicos(
        [m for m in datos["probar"] if m not in delante and m not in detras]
    )
    movidos = delante + probar + detras
    centro = [m for m in base if m not in movidos]
    return delante + centro + probar + detras


def anteponer_modelo_pedido(base, pedido):
    """El modelo pedido expresamente conserva la precedencia absoluta."""
    if not isinstance(pedido, str) or not pedido:
        return base
    return [pedido] + [modelo for modelo in base if modelo != pedido]


def leer_rotacion_optimizada(instante=None):
    """Lee la perilla del optimizador como mucho una vez cada 60 segundos."""
    instante = time.time() if instante is None else float(instante)
    cache = _ROTACION_OPTIMIZADA_CACHE
    if (
        cache["ruta"] == RUTA_ROTACION_OPTIMIZADA
        and cache["leida"] is not None
        and instante - cache["leida"] < 60
    ):
        return cache["datos"]
    try:
        with open(RUTA_ROTACION_OPTIMIZADA, encoding="utf-8") as archivo:
            datos = json.load(archivo)
    except (OSError, ValueError):
        datos = {}
    cache.update(ruta=RUTA_ROTACION_OPTIMIZADA, leida=instante, datos=datos)
    return datos


def refrescar_rotacion():
    """Relee el informe de pasarelas y RECALCULA la rotación si hay uno nuevo.

    (2026-09-16, 22:30) Maggasukha fichó en apinex y sus ocho modelos gratis
    revivieron… y el enjambre siguió gastando la suscripción de ChatGPT, porque
    la rotación solo se calculaba al arrancar y el orquestador llevaba una hora
    en marcha. Reiniciarlo para que se enterara habría tirado el trabajo en
    curso. Ahora entra tan barato como sale, cada minuto, sin tocar a nadie.

    Devuelve (entran, salen) para que quien llame pueda anunciarlo."""
    if not MODELOS_TODOS:
        return [], []
    try:
        ruta_puente = os.path.join(ROOT, "scripts", "puente")
        if ruta_puente not in sys.path:
            sys.path.insert(0, ruta_puente)
        import pasarelas as _pasarelas

        with open(
            os.path.expanduser("~/.starseed/pasarelas-informe.json"), encoding="utf-8"
        ) as f:
            informe = json.load(f)
        sello = _pasarelas.sello(informe)
        if not sello or sello == ROTACION.get("sello"):
            return [], []
        utiles, _ = _pasarelas.modelos_utiles(MODELOS_TODOS, informe)
        if not utiles:
            return [], []  # nunca dejar la rotación vacía por un informe raro
        entran, salen = _pasarelas.cambio_de_rotacion(MODELOS, utiles)
        ROTACION["sello"] = sello
        if entran or salen:
            MODELOS[:] = utiles
            partes = []
            if entran:
                partes.append(
                    "vuelven " + ", ".join(m.split("/", 1)[1] for m in entran)
                )
            if salen:
                partes.append("salen " + ", ".join(m.split("/", 1)[1] for m in salen))
            evento(
                "aviso",
                "",
                "rotación al día (%s): %s" % (sello[11:16], " · ".join(partes))[:400],
            )
        return entran, salen
    except Exception:
        return [], []


def barrer_agentes_huerfanos():
    """Mata a los agentes que escriben para un orquestador que ya no existe.

    (2026-09-16, 23:00) Cada reinicio del orquestador —y el vigilante lo
    relanza solo si se cae— dejaba procesos `codex exec` adoptados por init,
    escribiendo tan tranquilos. Medido tras el tercer reinicio de la noche:

        pid=45192  ppid=1  20:03  codex exec -m gpt-5.6-sol …
        pid=75186  ppid=1  01:31  codex exec -m gpt-5.6-sol …

    Veinte minutos de la suscripción de ChatGPT para NADIE: su orquestador
    estaba muerto, así que su trabajo no lo iba a recoger, commitear ni pasar
    por las puertas nadie. No era un descuido puntual, era una fuga abierta.

    Solo se tocan los que no cuelgan de un orquestador VIVO; los del de al lado,
    si alguna vez lo hubiera, se respetan.
    """
    try:
        ruta_puente = os.path.join(ROOT, "scripts", "puente")
        if ruta_puente not in sys.path:
            sys.path.insert(0, ruta_puente)
        import agentes_huerfanos as _huerf

        salida = subprocess.run(
            ["ps", "-eo", "pid,ppid,args"], capture_output=True, text=True, timeout=20
        ).stdout
        filas = []
        for linea in salida.splitlines()[1:]:
            partes = linea.split(None, 2)
            if len(partes) == 3:
                filas.append((partes[0], partes[1], partes[2]))
        vivos = [
            int(pid)
            for pid, _, args in filas
            if "starseed-enjambre.py" in args and " -u " in args
        ]
        perdidos = _huerf.huerfanos(filas, vivos)
        if not perdidos:
            return
        for pid in perdidos:
            try:
                os.kill(pid, signal.SIGTERM)
            except OSError:
                pass
        evento(
            "aviso",
            "",
            "agentes huérfanos de un orquestador muerto, apagados: "
            + _huerf.resumen(filas, perdidos),
        )
    except Exception:
        pass


def validar_modelos():
    """Antes de empezar, comprueba qué modelos existen de verdad en el catálogo de NIM.
    Un modelo retirado hace que opencode falle y la tarea se marque «sin cambios» sin
    haber sido intentada nunca: eso ya pasó con gpt-oss-120b y qwen3-coder-480b."""
    fuera = []
    for proveedor, (url, claves) in CATALOGOS.items():
        # Sin clave del proveedor no hay consulta posible: se salta en silencio, como siempre.
        if not any(ENV.get(k) or os.environ.get(k) for k in claves):
            continue
        vivos = catalogo_proveedor(
            proveedor
        )  # misma consulta cacheada que usa debe_retirar()
        if vivos is None:
            evento(
                "aviso",
                "",
                "no pude validar el catálogo de %s: sigo con su lista tal cual"
                % proveedor,
            )
            continue
        fuera += [
            m
            for m in MODELOS
            if m.startswith(proveedor + "/") and m.split("/", 1)[1] not in vivos
        ]
    for m in fuera:
        MUERTOS.add(m)
        MODELOS.remove(m)
    # (2026-10-04, Ola 1004C) Modelos con racha viva de cuelgues sin escribir (en
    # ~/.starseed/colgados.json) entran directamente en MUERTOS: la rotación filtra
    # por MUERTOS al construir `base` para cada tarea.
    try:
        apartar_colgados_al_arrancar()
    except Exception:
        pass
    if fuera:
        evento(
            "aviso",
            "",
            "modelos retirados del catálogo, fuera de la rotación: " + ", ".join(fuera),
        )
    # (2026-09-08, Ola 296 · CX2) Codex al FRENTE de la rotación, y solo donde existe: escribe con
    # la suscripción Pro de Maggasukha (coste cero, calidad alta), así que debe intentarse antes de gastar
    # cupo de los proveedores gratuitos. En la nube `codex_disponible()` es False y ni aparecen.
    codex_dentro = []
    if codex_disponible():
        codex_dentro = [m for m in MODELOS_CODEX if m not in MODELOS]
        MODELOS[:0] = codex_dentro
    # (2026-12-01, DIR1201F) Maggasukha: «usa los demás modelos disponibles». Antigravity (agy) solo escribía
    # si la tarea lo pedía por nombre; ahora entra en la rotación general justo detrás de Codex: escribe con
    # la cuota de Antigravity de su cuenta de Google (Gemini 4, sin créditos de API) y `escritor_agy` aparta
    # el modelo que se quede sin cuota. Desde el 01-12 tiene permiso de escritura SOLO en starseed-wt.
    agy_dentro = []
    try:
        if _escritor_agy is not None and _escritor_agy.agy_disponible():
            agy_dentro = [m for m in MODELOS_ANTIGRAVITY_DISPONIBLES
                          if m not in MODELOS and not str(m).startswith("agy/claude")]
            MODELOS[len(codex_dentro):len(codex_dentro)] = agy_dentro
    except Exception:
        agy_dentro = []
    # (2026-09-16) Fuera los modelos de pasarelas que la puerta ACABA de medir como
    # mudas. La rotación reparte entre proveedores para no machacar a ninguno, y eso
    # está bien salvo cuando ya sabemos que uno no escribe: entonces repartir es
    # regalarle cinco minutos a cada tarea. Maggasukha vio agentes «escribiendo» veinte
    # minutos con pasarelas que esa misma mañana habían devuelto 429.
    try:
        ruta_puente = os.path.join(ROOT, "scripts", "puente")
        if ruta_puente not in sys.path:
            sys.path.insert(0, ruta_puente)
        import pasarelas as _pasarelas

        with open(
            os.path.expanduser("~/.starseed/pasarelas-informe.json"), encoding="utf-8"
        ) as f:
            _informe = json.load(f)
        MODELOS_TODOS[:] = list(MODELOS)  # la lista completa NO se pierde nunca
        _utiles, _apartados = _pasarelas.modelos_utiles(MODELOS_TODOS, _informe)
        ROTACION["sello"] = _pasarelas.sello(_informe)
        if _apartados:
            MODELOS[:] = _utiles
            evento(
                "aviso",
                "",
                "aparto por estado de la pasarela: "
                + ", ".join("%s (%s)" % (m.split("/", 1)[1], e) for m, e in _apartados)[
                    :400
                ],
            )
    except Exception:
        pass
    if not MODELOS:
        evento("fallo", "", "ningún modelo escritor sigue vivo — no arranco")
        sys.exit(3)
    evento(
        "arranque",
        "",
        "escritores del catálogo: %s · Codex autorizado para escritura (cupo limitado): %d · Antigravity: %d"
        % (", ".join(m.split("/", 1)[1] for m in MODELOS), len(codex_dentro), len(agy_dentro)),
    )


SALUD_JSON = os.path.expanduser("~/.starseed/salud-proveedores.json")
SONDEO_S = int(os.environ.get("STARSEED_SONDEO_S", "60"))
# Modelo barato con el que se comprueba que el proveedor GENERA, no solo que su catálogo
# responde: el 2026-09-04 xKiro servía /models en 0,5 s mientras devolvía 429 en todas las
# generaciones, y el panel lo daba por vivo mientras tres tareas se colgaban.
SONDAS = {
    "xkiro": ("minimax/minimax-m2.7-highspeed:free", ("XKIRO_API_KEY",)),
    # (2026-10-10, CAP1010) Antes kimi-k3: tarda ~45 s en 16 tokens y la sonda de generación
    # (40 s) daba a NIM entero por caído («todos los proveedores útiles están caídos (llm7,
    # nim)», run 38070585964) mientras nemotron contestaba en 0,7 s.
    # (1103 · S) nemotron-3-super da 404 desde el 02-11; minimax-m3.1-flash contesta en 1 s (nemotron-3-ultra razona
    # y a 16 tokens sale vacío: no sirve de sonda).
    "nim": ("minimaxai/minimax-m3.1-flash", ("NVIDIA_API_KEY", "NVIDIA_SHARED_KEY")),
    "aihubmix": ("coding-glm-5.3-free", ("AIHUBMIX_API_KEY",)),
    "tokenrouter": ("z-ai/glm-5.3-free", ("TOKENROUTER_API_KEY",)),
    "openrouter": ("nvidia/nemotron-3-super-120b-a12b:free", ("OPENROUTER_API_KEY",)),
    "llm7": ("gpt-oss", ("LLM7_SIN_CLAVE",)),  # sin clave: la variable es un marcador
    "freetheai": ("gpt-oss-120b", ("FREETHEAI_API_KEY",)),
    "apinex": ("free/gemini-3.8-flash", ("STARSEED_PASARELA_APINEX_KEY",)),
    "anthropic": ("", ("ANTHROPIC_API_KEY",)),
}
USO_REAL = {}  # proveedor -> (momento, salió bien) del último trabajo de verdad
FRESCO_S = 120  # si hay noticia real más nueva que esto, no hace falta sondear
# (2026-09-07, Ola 271, P9D) La sonda de CADA ciclo pasa a ser un GET a `/models` (SONDA LIGERA):
# la generación real de prueba quemaba el cupo diario de los proveedores gratis (OpenRouter :free
# ≈ 50/día, aihubmix 10 sin recarga) sin aportar nada que el catálogo no diga. La generación real
# solo se hace con `forzar=True`, y como máximo una vez cada SONDA_GENERACION_S por proveedor.
SONDA_GENERACION_S = int(os.environ.get("SONDA_GENERACION_S", str(30 * 60)))
_ULTIMA_GENERACION = {}  # proveedor -> momento de la última generación real de prueba
# URL del catálogo `/models` de cada proveedor para la sonda ligera (un GET no consume cupo).
MODELS_URLS = {
    "xkiro": "https://api.xkiro.com/v1/models",
    "nim": "https://integrate.api.nvidia.com/v1/models",
    "aihubmix": "https://aihubmix.com/v1/models",
    "tokenrouter": "https://api.tokenrouter.com/v1/models",
    "openrouter": "https://openrouter.ai/api/v1/models",
    "llm7": "https://api.llm7.io/v1/models",
    "freetheai": "https://api.freetheai.xyz/v1/models",
    "apinex": "https://apinex.bond/v1/models",
    "anthropic": "https://api.anthropic.com/v1/models",
}
# (2026-09-07, Ola 271, P9D) Una racha de 429 (límite por minuto o cupo diario) agota la clave
# 1 hora y la sonda la vuelve a probar; solo un 402 o un aviso de cupo explícito la agotan 24 h.
HORAS_AGOTAR = {"429": 1, "402": 24, "cuota": 24}


def _gravedad_tipo(tipo):
    """(2026-09-07, Ola 271, P9E, Tarea 3) Nivel de gravedad de un motivo de agotamiento:
    un 429 (atasco de ritmo, 1 h) es menos grave que un 402/cuota (fin de cuota, 24 h). La
    deduplicación del aviso compara estos niveles, no los segundos del `hasta`."""
    return 2 if tipo in ("402", "cuota") else 1


def _claves_agotadas_futuras(prov):
    """Entradas de `claves_agotadas` con `hasta` futuro (mapping huella → entrada). Las vencidas
    ya no cuentan: se ignora el agotamiento pasado (2026-09-07, Ola 271, P9D)."""
    agotadas = (_salud().get(prov) or {}).get("claves_agotadas") or {}
    out = {}
    for huella, ent in agotadas.items():
        hasta = ent.get("hasta") or ""
        try:
            if time.strptime(hasta, "%Y-%m-%d %H:%M:%S") > time.localtime():
                out[huella] = ent
        except Exception:
            pass
    return out


def registrar_uso(prov, ok):
    """El tráfico real es el mejor sondeo: cada llamada que funciona o falla cuenta como
    señal de salud, y así el supervisor no gasta cuota preguntando lo que ya sabe."""
    USO_REAL[prov] = (time.time(), ok)


PREFIJO_PROVEEDOR = {"nvidia": "nim"}  # los modelos de NIM se escriben nvidia/…


def proveedor_de(modelo):
    p = modelo.split("/", 1)[0]
    return PREFIJO_PROVEEDOR.get(p, p)


def _salud():
    try:
        return json.load(open(SALUD_JSON, encoding="utf-8"))
    except Exception:
        return {}


def _salud_guardar(d):
    os.makedirs(os.path.dirname(SALUD_JSON), exist_ok=True)
    try:
        with cerrojo("salud", espera_aviso=9999):
            json.dump(
                d, open(SALUD_JSON, "w", encoding="utf-8"), ensure_ascii=False, indent=1
            )
    except Exception:
        pass


def proveedor_vivo(prov):
    """Lo escribe el supervisor y lo leen TODAS las olas: si un proveedor está caído,
    ninguna tarea de ninguna ola pierde el tiempo intentándolo."""
    e = _salud().get(prov)
    return True if not e else e.get("estado") != "caido"


# ── memoria de cupo de los revisores (2026-09-06, Ola 261) ─────────────────
# El 06-09 xkiro contestó 429 y aihubmix su aviso de cuota en TODAS las revisiones del día:
# se intentaban una y otra vez en orden fijo y cada tarea perdía 5-12 minutos antes de llegar
# a un revisor que respondiera. Desde esta ola el archivo de salud también recuerda quién se
# quedó sin cuota (24 h) y quiénn recibió 429 hace poco (enfriamiento de 10 min), y esos
# proveedores se saltan sin intentarlos.
REVISOR_ULTIMO_OK = ""  # «proveedor/modelo» del último revisor que sí respondió: va primero la próxima vez


def marcar_sin_cupo(prov, motivo, horas=24):
    """Anota en la entrada del proveedor que se quedó SIN cupo hasta dentro de `horas`.
    Respeta el resto de campos (estado, desde, ultimo_429…): solo toca los suyos."""
    d = _salud()
    e = d.get(prov) or {}
    e["sin_cupo_hasta"] = time.strftime(
        "%Y-%m-%d %H:%M:%S", time.localtime(time.time() + horas * 3600)
    )
    e["motivo"] = str(motivo or "")[:200]
    d[prov] = e
    _salud_guardar(d)


def quitar_sin_cupo(prov):
    """Quita la marca de «sin cupo» del proveedor (2026-09-07, Ola 271, P9D). La usa la sonda
    ligera cuando un proveedor cuyas claves estaban agotadas solo por 429 vuelve a responder:
    se libera el `sin_cupo_hasta` y su motivo. Respeta el resto de campos (estado, ultimo_429…)."""
    d = _salud()
    e = d.get(prov) or {}
    if "sin_cupo_hasta" in e or "motivo" in e:
        e.pop("sin_cupo_hasta", None)
        e.pop("motivo", None)
        d[prov] = e
        _salud_guardar(d)


def sin_cupo(prov) -> bool:
    """True si la cuota del proveedor consta agotada aún (fecha futura)."""
    hasta = (_salud().get(prov) or {}).get("sin_cupo_hasta") or ""
    if not hasta:
        return False
    try:
        return time.strptime(hasta, "%Y-%m-%d %H:%M:%S") > time.localtime()
    except Exception:
        return False


def marcar_429(prov):
    """429 NO es fin de cuota, es ritmo: se anota la hora y el proveedor se enfría 10 min."""
    d = _salud()
    e = d.get(prov) or {}
    e["ultimo_429"] = ahora()
    d[prov] = e
    _salud_guardar(d)


def enfriandose(prov) -> bool:
    """True si el proveedor recibió un 429 hace menos de 10 minutos."""
    ultimo = (_salud().get(prov) or {}).get("ultimo_429") or ""
    if not ultimo:
        return False
    try:
        return (
            time.time() - time.mktime(time.strptime(ultimo, "%Y-%m-%d %H:%M:%S")) < 600
        )
    except Exception:
        return False


def _clasificar_fallo_cupo(prov, exc):
    """Clasifica el fallo de una llamada a un proveedor y deja la memoria de cupo al día:
    402 / aviso de cuota / «quota» / «daily limit» → sin cupo 24 h; 429 → enfriamiento.
    Se llama desde llamar_llm y sondear, que es TODA llamada que el orquestador hace, así
    el recuerdo no depende de quién capturó la excepción."""
    m = str(exc or "")
    ml = m.lower()
    if "429" in m:
        marcar_429(prov)
    elif "402" in m or any(
        k in ml
        for k in ("quota", "cuota", "daily limit", "rate limit exceeded for today")
    ):
        marcar_sin_cupo(prov, ml)


def _revisor_ultimo_ok():
    """El último revisor que respondió: primero la variable de esta ola, luego la del
    archivo de salud (así el recuerdo sobrevive a reinicios del orquestador)."""
    if REVISOR_ULTIMO_OK:
        return REVISOR_ULTIMO_OK
    d = _salud()
    return (
        d.get("ultimo_revisor_ok")
        if isinstance(d.get("ultimo_revisor_ok"), str)
        else ""
    )


def candidatos_revision():
    """Orden de provisión: los de REVISORES vivos, con cupo y no enfriándose, y el último
    que respondió SIEMPRE primero. Devuelve (candidatos, saltados_humanos); si todos están
    excluidos, devuelve la lista completa — nunca nos quedamos sin revisor."""
    orden = list(REVISORES)  # NO se cambia el orden base, solo el arranque
    ultimo = _revisor_ultimo_ok()
    i = next((j for j, r in enumerate(orden) if "%s/%s" % r == ultimo), None)
    if i is not None:
        orden = [orden[i]] + orden[:i] + orden[i + 1 :]
    d = _salud()
    candidatos, saltados = [], []
    for prov, modelo in orden:
        e = d.get(prov) or {}
        if not proveedor_vivo(prov):
            saltados.append("%s (caído)" % prov)
        elif sin_cupo(prov):
            saltados.append(
                "%s (sin cupo hasta %s)" % (prov, e.get("sin_cupo_hasta") or "¿?")
            )
        elif enfriandose(prov):
            try:
                minutos = int(
                    (
                        time.time()
                        - time.mktime(
                            time.strptime(e.get("ultimo_429", ""), "%Y-%m-%d %H:%M:%S")
                        )
                    )
                    / 60
                )
            except Exception:
                minutos = 0
            saltados.append("%s (429 hace %d min)" % (prov, minutos))
        else:
            candidatos.append((prov, modelo))
    return (candidatos or orden), saltados  # sin candidatos limpios: todos, como antes


def _revisor_respondio(prov, modelo):
    """Anota el último revisor que sí contestó: en esta ola (global) y en el archivo de
    salud (útil para las Oläs siguientes y para Genesis)."""
    global REVISOR_ULTIMO_OK
    REVISOR_ULTIMO_OK = "%s/%s" % (prov, modelo)
    try:
        d = _salud()
        d["ultimo_revisor_ok"] = REVISOR_ULTIMO_OK
        _salud_guardar(d)
    except Exception:
        pass


def revalidar_proveedor(prov):
    """Para un modelo pedido EXPRESAMENTE (cola o Genesis): si su proveedor consta «caído» pero
    el dato es viejo (>10 min: el supervisor de esta máquina llevaba tiempo sin mirar), se
    sondea ahora mismo en vez de reenrutar a ciegas. El 2026-09-05 P2 pidió minimax por
    xkiro y se fue a NIM porque el archivo de salud de la Mac decía «caído» de otro día."""
    d = _salud()
    e = d.get(prov)
    if not e or e.get("estado") != "caido":
        return True
    try:
        edad = time.time() - time.mktime(
            time.strptime(e.get("t", ""), "%Y-%m-%d %H:%M:%S")
        )
    except Exception:
        edad = 1e9
    if edad < 600:
        return False
    vivo = sondear(prov, forzar=True) if prov in SONDAS else None
    if vivo:
        d[prov] = {"estado": "vivo", "t": ahora(), "desde": ahora()}
        _salud_guardar(d)
        return True
    return False


def _clave_sonda(prov):
    """Clave para la sonda de un proveedor (2026-09-07, Ola 271, P9D). Devuelve un item de
    clave (`{var, medio, valor, huella}`) o None. Regla de la Tarea 2: si TODAS las claves
    están agotadas por 402/cuota, devuelve None para que el llamador NO sondee hasta su `hasta`;
    si lo están SOLO por 429 (temporal), devuelve la primera clave cruda (la agotada) para seguir
    probando, porque un 200 debe liberar ese agotamiento."""
    kay = None if prov in PASARELAS else clave_activa(prov)
    if kay:
        return kay
    if prov in PASARELAS:
        return None
    futuras = _claves_agotadas_futuras(prov)
    if any((f.get("tipo") or "cuota") != "429" for f in futuras.values()):
        return None  # 402/cuota vigente: no sondear hasta su hasta
    crudas = _claves_crudas(prov)
    return crudas[0] if crudas else None


def _liberar_429(prov):
    """(2026-09-07, Ola 271, P9D, Tarea 2) Tras un 200 de la sonda, libera las claves agotadas
    SOLO por 429 (las 402/cuota aguantan su `hasta`), quita `sin_cupo_hasta` y avisa
    `proveedor_recuperado`. Devuelve True si liberó algo."""
    d = _salud()
    e = d.get(prov) or {}
    agotadas = e.get("claves_agotadas") or {}
    limpiadas = [
        h for h, ent in agotadas.items() if (ent.get("tipo") or "cuota") == "429"
    ]
    if not limpiadas:
        return False
    for h in limpiadas:
        agotadas.pop(h, None)
    e["claves_agotadas"] = agotadas
    d[prov] = e
    _salud_guardar(d)
    quitar_sin_cupo(prov)
    evento(
        "proveedor_recuperado",
        "",
        "%s responde sin cuota: claves agotadas por 429 liberadas" % prov,
    )
    return True


def _sonda_ligera(prov, claves, kay):
    """GET a `/models` con la clave activa (2026-09-07, Ola 271, P9D, Tarea 4): no consume cupo de
    generación. 200 → catálogo accesible (NO libera cupos: listar no es generar); 401/403 → clave inválida (agotar 24 h,
    «clave rechazada»); 402 → agotar 24 h; resto (5xx/timeout/red) → caído."""
    url = MODELS_URLS.get(prov) or (
        PASARELAS[prov]["url"].rstrip("/chat/completions") + "/models"
        if prov in PASARELAS
        else None
    )
    if not url:
        return _sonda_generacion(
            prov, claves, kay
        )  # sin catálogo: caer a generación real
    key = (
        PASARELAS[prov]["key"]
        if prov in PASARELAS
        else (
            (kay or {}).get("valor")
            or next(
                (
                    ENV.get(k) or os.environ.get(k)
                    for k in claves
                    if ENV.get(k) or os.environ.get(k)
                ),
                None,
            )
            or (ENV.get("LLM7_API_KEY") or "sin-clave" if prov == "llm7" else None)
        )
    )
    req = urllib.request.Request(url, headers=_cabeceras_api(prov, key))
    huella = (kay or {}).get("huella")
    try:
        with urllib.request.urlopen(req, timeout=40) as r:
            # NO se libera aquí ningún 429: listar el catálogo demuestra que la
            # clave es VÁLIDA, no que quede cupo para generar. OpenRouter contesta
            # 200 en `/models` todo el día mientras rechaza cada generación con 429.
            # La liberación vive en `_sonda_generacion`, que es la única prueba real.
            return True
    except urllib.error.HTTPError as e:
        if e.code in (401, 403):
            if huella:
                agotar_clave(
                    prov, huella, "sonda: clave rechazada (%d)" % e.code, tipo="cuota"
                )
            else:
                marcar_sin_cupo(prov, "sonda: clave rechazada (%d)" % e.code, 24)
        elif e.code == 402:
            if huella:
                agotar_clave(prov, huella, "sonda: HTTP 402", tipo="402")
            else:
                marcar_sin_cupo(prov, "sonda: HTTP 402", 24)
        else:
            _clasificar_fallo_cupo(prov, e)
    except Exception as e:
        # (2026-09-07, Ola 271, P9E, Tarea 2) Nada de tragar la excepción en silencio: se anota
        # el motivo real (sin la clave) en el log y en la memoria de uso, para que el proveedor
        # conste caído con causa y la sonda no devuelva «muerto» sin explicación.
        USO_REAL[prov] = (time.time(), False)
        print(
            "sonda ligera %s: %s: %s" % (prov, type(e).__name__, str(e)[:200]),
            flush=True,
        )
    return False


def _sonda_generacion(prov, claves, kay):
    """Generación real de prueba (2026-09-07, Ola 271, P9D): solo con `forzar=True` y como máximo
    una vez cada SONDA_GENERACION_S por proveedor. Comprueba que el proveedor ACEPTA y CONTESTA
    una generación; distingue el motivo del fallo (402/cuota/429) para agotar con las horas justas."""
    if prov == "anthropic":
        catalogo_proveedor(prov)
        modelo = escalon_anthropic(1, _ANTHROPIC_ORDENADOS)
        if modelo is None:
            return False
    else:
        modelo = SONDAS[prov][0]
    url = {
        "xkiro": "https://api.xkiro.com/v1/chat/completions",
        "nim": "https://integrate.api.nvidia.com/v1/chat/completions",
        "aihubmix": "https://aihubmix.com/v1/chat/completions",
        "tokenrouter": "https://api.tokenrouter.com/v1/chat/completions",
        "openrouter": "https://openrouter.ai/api/v1/chat/completions",
        "llm7": "https://api.llm7.io/v1/chat/completions",
        "freetheai": "https://api.freetheai.xyz/v1/chat/completions",
        "anthropic": "https://api.anthropic.com/v1/messages",
        **{n: p["url"] for n, p in PASARELAS.items()},
    }[prov]
    key = (
        PASARELAS[prov]["key"]
        if prov in PASARELAS
        else (
            (kay or {}).get("valor")
            or next(
                (
                    ENV.get(k) or os.environ.get(k)
                    for k in claves
                    if ENV.get(k) or os.environ.get(k)
                ),
                None,
            )
            or (ENV.get("LLM7_API_KEY") or "sin-clave" if prov == "llm7" else None)
        )
    )
    huella = (kay or {}).get("huella")
    cuerpo = {
        "model": modelo,
        "messages": [{"role": "user", "content": "ok"}],
        "max_tokens": 4,
    }
    try:
        req = urllib.request.Request(
            url,
            data=json.dumps(cuerpo).encode(),
            headers=_cabeceras_api(prov, key, contenido=True),
        )
        with urllib.request.urlopen(req, timeout=40) as r:
            vivo = 200 <= r.status < 300
            if vivo:
                try:
                    cuerpo_r = json.loads(r.read().decode("utf-8", "ignore"))
                    contenido = (
                        "".join(b.get("text", "") for b in cuerpo_r.get("content", []))
                        if prov == "anthropic"
                        else (
                            (cuerpo_r.get("choices") or [{}])[0].get("message") or {}
                        ).get("content")
                        or ""
                    )
                    if es_aviso_de_cuota(contenido):
                        vivo = False  # 200 con aviso de cuota = agotado, no vivo
                        if huella:
                            agotar_clave(
                                prov, huella, "sonda: " + contenido[:90], tipo="cuota"
                            )
                        else:
                            marcar_sin_cupo(prov, "sonda: " + contenido[:90], 24)
                except Exception:
                    pass
    except Exception as e:
        vivo = False
        m = str(e or "")
        if huella and "402" in m:
            agotar_clave(prov, huella, "sonda: HTTP 402", tipo="402")
        elif huella and "429" in m and _registrar_429_clave(huella):
            agotar_clave(prov, huella, "sonda: tres 429 en 10 min", tipo="429")
        else:
            _clasificar_fallo_cupo(prov, e)
    # (2026-09-16) Una GENERACIÓN que sale bien es la única prueba de que hay cupo,
    # y hasta hoy no servía de nada: `_liberar_429` existía, tenía su prueba desde la
    # Ola 271… y no lo llamaba NADIE. Era código muerto. Resultado: una pasarela que
    # daba un 429 y se reponía a los cinco minutos seguía apartada la hora entera,
    # aunque el enjambre acabara de escribir con ella. Capacidad gratis tirada, y
    # ningún «proveedor_recuperado» en Genesis en todo ese tiempo.
    # Las 402/cuota NO se tocan: esas aguantan sus 24 h.
    if vivo:
        _liberar_429(prov)
    return vivo


def sondear(prov, forzar=False):
    modelo, claves = SONDAS[prov]
    if (
        prov != "llm7"
        and prov not in PASARELAS
        and not any(ENV.get(k) or os.environ.get(k) for k in claves)
    ):
        return None  # sin clave: ni vivo ni caído, simplemente no se usa
    if not forzar:
        visto = USO_REAL.get(prov)
        if visto and time.time() - visto[0] < FRESCO_S:
            return visto[1]  # acaba de trabajar de verdad: esa es la respuesta
    kay = _clave_sonda(prov)
    if kay is None and prov not in PASARELAS:
        # (2026-09-07, Ola 271, P9D, Tarea 2) claves TODAS agotadas por 402/cuota: no sondear
        # hasta que venza su `hasta`. Se devuelve None (ni vivo ni caído: solo se salta el ciclo).
        return None
    if forzar and time.time() - _ULTIMA_GENERACION.get(prov, 0) >= SONDA_GENERACION_S:
        _ULTIMA_GENERACION[prov] = time.time()
        vivo = _sonda_generacion(prov, claves, kay)
    else:
        vivo = _sonda_ligera(prov, claves, kay)
    registrar_uso(prov, vivo)
    return vivo


def supervisor_proveedores():
    """Comprueba EN VIVO que cada proveedor responde. Dos fallos seguidos y sus modelos
    salen de la rotación al instante, con aviso; cuando vuelve, se reincorpora solo.
    Nadie espera a una comprobación programada para enterarse."""
    fallos = {}
    # El estado que manda para AVISAR es el de este supervisor (memoria), no el del archivo:
    # el 2026-09-04 el archivo se leía «caído» varias vueltas seguidas y el bus recibió cuatro
    # «nim vuelve a responder» en cuatro minutos. El archivo es para que lo LEAN las demás olas.
    visto = {}
    while not FIN.is_set():
        d = _salud()
        for prov in SONDAS:
            if FIN.is_set():
                return
            en_disco = (d.get(prov) or {}).get("estado", "vivo")
            antes = visto.get(prov, en_disco)
            ok = sondear(prov, forzar=(antes == "caido" or en_disco == "caido"))
            if ok is None:
                continue
            desde = (
                (d.get(prov) or {}).get("desde")
                or (d.get(prov) or {}).get("t")
                or ahora()
            )
            if ok:
                fallos[prov] = 0
                if antes == "caido":
                    evento(
                        "proveedor_recuperado",
                        "",
                        "%s vuelve a responder → sus modelos regresan a la rotación"
                        % prov,
                    )
                    desde = ahora()
                elif en_disco == "caido":
                    desde = ahora()
                e = (
                    d.get(prov) or {}
                )  # se fusiona, no se pisa: conserva sin_cupo_hasta / ultimo_429 (Ola 261)
                e.update({"estado": "vivo", "t": ahora(), "desde": desde})
                d[prov] = e
                visto[prov] = "vivo"
            else:
                fallos[prov] = fallos.get(prov, 0) + 1
                if fallos[prov] >= 3 and antes != "caido":
                    e = d.get(prov) or {}
                    e.update({"estado": "caido", "t": ahora(), "desde": ahora()})
                    d[prov] = e
                    visto[prov] = "caido"
                    evento(
                        "proveedor_caido",
                        "",
                        "%s no responde a TRES sondeos seguidos → fuera de la rotación en TODAS las olas"
                        % prov,
                    )
                elif antes == "caido" or en_disco == "caido":
                    e = d.get(prov) or {}
                    e.update(
                        {"estado": "caido", "t": ahora(), "desde": desde}
                    )  # sigue caído: solo se anota la hora del sondeo
                    d[prov] = e
                    visto[prov] = "caido"
        # (2026-09-07, Ola 271, P9B) Cada ciclo del supervisor deja también el estado de las
        # CLAVES de cada proveedor (var/medio/huella/agotada_hasta, jamás valores) para el
        # Genesis y para que las demás olas vean qué clave toca sin recontar los archivos.
        try:
            d["claves"] = estado_claves()
        except Exception:
            pass
        _salud_guardar(d)
        FIN.wait(SONDEO_S)


# (2026-09-08, Ola 286 · G3) Pasarelas cuyo adaptador de opencode rechaza el FORMATO que
# envía el cliente (caso real: Groq y su `reasoning_content`). Fallan al instante en CUANTO
# se les asigna una tarea de escritura, pero SÍ funcionan como REVISORES (llamada directa a
# `/chat/completions`). Mientras una pasarela esté aquí, sus modelos no se devuelven como
# ESCRITORES (así no se reintenta en balde), pero siguen intactos como revisores.
PASARELAS_SOLO_REVISOR = set()


def error_de_formato(texto):
    """¿Este texto es un rechazo por FORMATO de la petición (no por cuota ni por ritmo)?
    (2026-09-08, Ola 286 · G3) Pura: True si `texto` contiene (sin distinguir mayúsculas)
    `is unsupported`, `must be satisfied`, `invalid_request_error` o `unsupported_value`;
    False en cualquier otro caso —en particular `Too Many Requests` y `rate limit`, que son
    de cupo y NO deben marcar la pasarela como incompatible con el formato de opencode."""
    b = (texto or "").lower()
    return any(
        p in b
        for p in (
            "is unsupported",
            "must be satisfied",
            "invalid_request_error",
            "unsupported_value",
            # (2026-09-27) Un prompt que no cabe en el TPM del tramo gratuito no cabrá en el
            # siguiente intento tampoco: es de tamaño, no de cupo que se recupere.
            "request too large",
        )
    )


def escritores_de_pasarelas():
    """Escritores extra que NO están en la lista fija: los modelos de las pasarelas declaradas
    por entorno (`STARSEED_PASARELA_<NOMBRE>_MODELOS`) y, SOLO con FREETHEAI_API_KEY, los
    escritores gratuitos de FreeTheAi. Devuelve `"<prov>/<modelo>"`; van al FINAL de la
    rotación para no tocar el orden probado de los de siempre (2026-09-08, Ola 286 · G1).
    (G3) Una pasarela en `PASARELAS_SOLO_REVISOR` NO aporta escritores: rechaza el formato
    de opencode y sus modelos solo se reintentarían en balde; deja intactos los revisores."""
    out = []
    for prov, p in PASARELAS.items():
        if prov in PASARELAS_SOLO_REVISOR:
            continue
        for mo in p.get("modelos") or []:
            out.append("%s/%s" % (prov, mo))
    if _freetheai_activo():
        for mo in FREETHEAI_MODELOS["escritores"]:
            out.append("freetheai/%s" % mo)
    return out


# (2026-09-08, Ola 296 · CX2) «codex» se suma aquí porque tampoco necesita clave de API: su
# sesión vive en ~/.codex/auth.json. Así, en una máquina SIN ninguna clave, `modelos_para`
# pone delante los escritores que de verdad pueden escribir — y codex antes que llm7, porque
# `libres` respeta el orden de MODELOS y validar_modelos() lo deja en cabeza.
PROVEEDORES_SIN_CLAVE = ("codex", "llm7")  # generan sin clave de API de pago


def hay_alguna_clave():
    """¿Tiene esta maquina la clave de ALGUN proveedor de pago/cupo? (2026-09-09)

    El marcador LLM7_SIN_CLAVE no cuenta: es un nombre de variable ficticio para que llm7
    encaje en la tabla de SONDAS, no una credencial."""
    try:
        for _, (_, variables) in SONDAS.items():
            for v in variables:
                if v == "LLM7_SIN_CLAVE":
                    continue
                if os.environ.get(v):
                    return True
    except Exception:
        pass
    return bool(escritores_de_pasarelas())


# ── Rotación por MÉRITO (2026-10-03) ──────────────────────────────────────────────────
#: Medido en progreso.json (736 tareas): kimi-k3 de NIM integró 115 con 9 fallos, gemini
#: 3.6 flash 57/10, codex 39/4… y apinex 2/1 tras 313 eventos de intentos. La rotación por
#: hash del id ponía a la cabeza, una de cada tres veces, un modelo que casi nunca escribe,
#: y cada intento fallido cuesta 12-25 min de la tarea. Ahora manda la tasa de acierto
#: suavizada; la carga se reparte solo entre los MEJORES (cabeza), y lo de pago no entra.
MERITO_CABEZA = int(os.environ.get("STARSEED_MERITO_CABEZA", "3") or 3)
#: Proveedores que cobran por token con la tarjeta de Maggasukha: fuera de la rotación salvo
#: STARSEED_PAGO=1. (codex va por suscripción y cupo, no por token: se queda.)
PROVEEDORES_DE_PAGO = ("xai", "deepseek", "anthropic", "openai", "abliteration")

# MOD1116: pasarela abliteration.ai
def abliteration_permitida(entorno=None, leer_estado=None, ahora=None, tope_dia=None):
    """¿Está permitido usar abliteration.ai en este entorno?

    Requisitos:
    - STARSEED_ABLITERATION=1
    - Créditos dentro del margen (saldo >= margen_min)
    - No alcanzado el tope del día
    - Estado leído hace <= 6 h (frescura por defecto)

    Parámetros inyectables para testing:
    - entorno: dict con variables de entorno (por defecto: os.environ)
    - leer_estado: estado de créditos como dict
    - ahora: timestamp ISO para comparar frescura
    - tope_dia: tope máximo de gasto diario en USD (por defecto: 100)
    """
    env = entorno or os.environ
    if env.get("STARSEED_ABLITERATION") != "1":
        return False
    tope = float(tope_dia) if tope_dia is not None else float(env.get("STARSEED_ABLITERATION_TOPE_DIARIO", "100") or 100)
    margen_min = float(env.get("STARSEED_ABLITERATION_MARGEN_MIN", "0.5") or 0.5)
    frescura_s = int(env.get("STARSEED_ABLITERATION_FRESCURA_S", "21600") or 21600)
    try:
        ruta_puente = os.path.join(ROOT, "scripts", "puente")
        if ruta_puente not in sys.path:
            sys.path.insert(0, ruta_puente)
        import abliteration_creditos as _ablit_cred
        estado = leer_estado
        if estado is None:
            ruta_estado = os.path.expanduser("~/.starseed/abliteration-uso.json")
            try:
                with open(ruta_estado, encoding="utf-8") as f:
                    estado = json.load(f)
            except Exception:
                estado = {}
        if ahora is None:
            ahora = ahora()
        ok, _ = _ablit_cred.permitido(estado, ahora, tope, margen_min, frescura_s)
        return ok
    except Exception:
        return False
_ESTADOS_MAL = (
    "sin_cambios",
    "fallo",
    "fallo_tsc",
    "fallo_tests",
    "bloqueada",
    "rechazada",
)


def merito_escritores(progreso):
    """PURA: {modelo: [aciertos, fallos]} a partir de progreso.json. Un acierto es una tarea
    integrada por ese modelo; un fallo, una tarea que terminó mal con él o cada vez que
    figura en `modelos_fallidos` (lo intentó y no sirvió, aunque luego otro la sacara)."""
    m = {}
    for v in (progreso or {}).values():
        if not isinstance(v, dict):
            continue
        modelo = v.get("modelo")
        if isinstance(modelo, str) and "/" in modelo:
            par = m.setdefault(modelo, [0, 0])
            if v.get("estado") in ("commit", "integrada"):
                par[0] += 1
            elif v.get("estado") in _ESTADOS_MAL:
                par[1] += 1
        for f in v.get("modelos_fallidos") or []:
            if isinstance(f, str) and "/" in f:
                m.setdefault(f, [0, 0])[1] += 1
    return m


#: Lo que vale un escritor sin historia: por detrás de los probados que escriben, por delante
#: de los que fallan casi siempre. Así un modelo nuevo tiene su oportunidad sin encabezar.
MERITO_SIN_HISTORIA = 0.3


def cota_wilson(aciertos, intentos, z=1.96):
    """PURA: cota inferior de Wilson de la tasa de acierto. Con pocas muestras es prudente:
    2 de 2 no gana a 57 de 88 (medido: con la tasa suavizada simple llm7, 2/2, encabezaba)."""
    if intentos <= 0:
        return None
    p = aciertos / float(intentos)
    z2 = z * z
    centro = p + z2 / (2.0 * intentos)
    margen = z * ((p * (1 - p) / intentos + z2 / (4.0 * intentos * intentos)) ** 0.5)
    return max(0.0, (centro - margen) / (1 + z2 / intentos))


def orden_por_merito(modelos, progreso, tid, cabeza=None):
    """PURA: los modelos por la cota inferior de Wilson de su tasa de acierto (un intento
    fallido cuenta, aunque luego otro modelo sacara la tarea); uno sin historia vale
    MERITO_SIN_HISTORIA. Los `cabeza` mejores rotan según el id de la tarea para repartir la
    carga; el resto va por mérito. Empates: el orden de MODELOS (guarda las notas humanas)."""
    cabeza = MERITO_CABEZA if cabeza is None else cabeza
    tabla = merito_escritores(progreso)
    pos = {m: i for i, m in enumerate(modelos)}

    def tasa(mo):
        ok, mal = tabla.get(mo, (0, 0))
        cota = cota_wilson(ok, ok + mal)
        return MERITO_SIN_HISTORIA if cota is None else cota

    ordenados = sorted(modelos, key=lambda mo: (-tasa(mo), pos[mo]))
    n = max(1, min(int(cabeza or 1), len(ordenados))) if ordenados else 0
    if n <= 1:
        return ordenados
    i = sum(ord(c) for c in str(tid)) % n
    top = ordenados[:n]
    return top[i:] + top[:i] + ordenados[n:]


def sin_pago(modelos):
    """Quita los proveedores que cobran por token, salvo `STARSEED_PAGO=1`."""
    if os.environ.get("STARSEED_PAGO", "").strip() == "1":
        return list(modelos)
    # Filtrado: quitamos proveedores de pago, pero abliteration usa su propia var
    resultado = []
    for m in modelos:
        prov = proveedor_de(m)
        if prov not in PROVEEDORES_DE_PAGO:
            resultado.append(m)
        elif prov == "abliteration" and abliteration_permitida():
            # abliteration entra si su permiso está activo (aunque no haya pago)
            resultado.append(m)
        # si es abliteration y no tiene permiso: se descarta (no se incluye)
    return resultado


def modelos_para(tid):
    """Ordena los escritores por MÉRITO medido (ver `orden_por_merito`) y reparte la carga
    entre los mejores. Los escritores de pasarelas (y FreeTheAi si hay clave) van siempre
    al final; los de pago, fuera salvo STARSEED_PAGO=1."""
    try:
        progreso = PROG
    except NameError:
        progreso = {}
    rotados = (
        sin_pago(orden_por_merito(list(MODELOS), progreso, tid))
        + escritores_de_pasarelas()
    )
    if not hay_alguna_clave():
        # En orden de MODELOS, no en el rotado: llm7/gpt-oss solo sirve para Markdown,
        # asi que minimax-m2.7 debe ir SIEMPRE delante de el.
        libres = [
            m
            for m in MODELOS
            if m in rotados and proveedor_de(m) in PROVEEDORES_SIN_CLAVE
        ]
        if libres:
            rotados = libres + [m for m in rotados if m not in libres]
    return rotados


def apto_para_tarea(modelo, t):
    """¿Puede este modelo escribir ESTA tarea? (2026-09-06, Ola 261)

    Dos motivos para excluirlo, ninguno es «el modelo es malo»:
      · llm7/gpt-oss escribió de verdad en la prueba pero con calidad baja: solo es apto
        si TODOS los archivos pedidos son Markdown (documentación); para código no sirve.
      · Un proveedor con cupo agotado hoy (sin_cupo) o enfriándose tras un 429 reciente
        no debe recibir una escritura nueva: se reintentaría en balde y se gastaría el
        tiempo de la tarea. La misma memoria de la Ola 261 que ya usan los revisores.
    """
    if modelo.split("/", 1)[1] == "gpt-oss" and modelo.startswith("llm7/"):
        archivos = [str(a) for a in (t.get("archivos") or [])]
        if not archivos or not all(a.strip().endswith(".md") for a in archivos):
            return False
    prov = proveedor_de(modelo)
    if sin_cupo(prov) or enfriandose(prov):
        return False
    return True


#: Nota de espera ya anunciada por tarea, para no repetir el aviso cada 20 s.
ESPERANDO = {}

try:
    _rp = os.path.join(ROOT, "scripts", "puente")
    if _rp not in sys.path:
        sys.path.insert(0, _rp)
    import espera_de_dependencias as _espera_dep
except Exception:  # sin el módulo, se comporta como antes: bloquear siempre

    class _espera_dep(object):  # noqa: N801
        @staticmethod
        def veredicto(estados, hay_alguien_trabajando=True):
            return "sigue" if all(e in ("commit",) for e in estados) else "bloqueo"

        @staticmethod
        def motivo(ids, estados, v):
            return "dependencia no integrada: " + ", ".join(
                 "%s (%s)" % (i, e) for i, e in zip(ids, estados) if e != "commit"
             )


def estados_de_dependencias(ids, prog=None, tareas=None, para=None):
    """Los estados con los que espera `para`: los de la CADENA de cada dependencia (SUP0311F).

    (03-11) XR1010AL esperaba a XR1010G-d3, «sustituida» porque su encargo entró en main con
    XR1010G-d3b. El revisor de bloqueadas sigue la cadena y la reabría; aquí se miraba el id
    suelto y se volvía a quedar «esperando a que se integre: XR1010G-d3 (sustituida)». Ahora los
    dos usan la misma regla (`espera_de_dependencias.estado_efectivo`). Sin ella, como antes."""
    prog = PROG if prog is None else prog
    tareas = TAREAS_POR_ID if tareas is None else tareas
    efectivo = getattr(_espera_dep, "estado_efectivo", None)
    salida = []
    for d in list(ids or []):
        if efectivo is not None:
            try:
                est = efectivo(d, prog, tareas=tareas, para=para)
                # (BLQ1220C) «No aplica» = su propósito ya estaba en main: quien la espera puede seguir.
                salida.append("integrada" if est in ("no_aplica", "no-aplica") else est)
                continue
            except Exception:  # noqa: BLE001 — una cadena rara nunca para la tanda
                pass
        entrada = prog.get(d) if isinstance(prog, dict) else None
        salida.append(entrada.get("estado") if isinstance(entrada, dict) else None)
    return salida


try:
    _rp = os.path.join(ROOT, "scripts", "puente")
    if _rp not in sys.path:
        sys.path.insert(0, _rp)
    import jev_enrutado as _jev_enrutado
    from jev_eleccion import activo_por_entorno, medio_final as _medio_final
except Exception:  # sin el módulo, se comporta como antes: usar orden determinista
    class _jev_enrutado(object):  # noqa: N801
        @staticmethod
        def elegir_medio(tarea, candidatos, historial, jev=None):
            if not candidatos:
                return "", "orden determinista"
            if len(candidatos) == 1:
                return candidatos[0], "orden determinista"
            return candidatos[0], "orden determinista"
    def _medio_final(plan, jev_elegido, sanos_libres, cola_de, cola_actual, activo):
        return plan, "plan"
    def activo_por_entorno(e):
        return False

def dependencias_ok(t):
    """¿Están INTEGRADAS las dependencias duras de esta tarea? (2026-09-07, Ola 261)

    Antes el planificador solo esperaba a que la dependencia TERMINARA (estado final
    cualquiera): G3 declaraba `depende: ["G1", "J1"]`, J1 terminó «sin_cambios» (nunca se
    integró) y G3 se ejecutó igual, buscando un archivo que no existía en main. Ahora una
    dependencia cuenta solo en estado «commit». Devuelve (ok, [descripción de las malas]).
    Las dependencias que aún no tienen estado (no han terminado) aquí no bloquean: eso lo
    decide el planificador esperando; y las de `depende_opcional` nunca bloquean."""
    malas = []
    for d in t.get("depende") or []:
        est = PROG.get(d, {}).get("estado")
        if est is not None and est != "commit":
            malas.append("%s (%s)" % (d, est))
    return (not malas, malas)


# (2026-09-08, Ola 286 · G1) FreeTheAi (github.com/Free-The-Ai/free-ai) publica 80 modelos en
# https://api.freetheai.xyz/v1 con la clave FREETHEAI_API_KEY (solo la saca Maggasukha: alta por Discord
# + check-in diario). Los mejores gratuitos verificados en su catálogo. Entran en la flota SOLO si
# la clave está presente: sin ella, ni sus escritores ni sus revisores aparecen (ver _cargar_freetheai).
FREETHEAI_MODELOS = {
    "escritores": [
        "opc/deepseek-v4-flash-free",
        "min/minimax-m3",
        "glm/glm-5.2",
        "glm/glm-5-turbo",
        "opc/north-mini-code-free",
    ],
    "revisores": ["kai/nemotron-3-ultra-free", "bbl/gemini-3.5-flash", "glm/glm-4.6"],
}

# revisores: (proveedor, modelo) — cada uno con su cupo; se prueba en orden.
# FreeTheAi se añade dinámicamente al final (solo con FREETHEAI_API_KEY); la entrada estática
# vieja `("freetheai", "gpt-oss-120b")` se retiró: su modelo era inventado y era incondicional.
REVISORES = [
    ("xkiro", "qwen/qwen3.7-plus:free"),
    (
        "xkiro",
        "minimax/minimax-m2.7-highspeed:free",
    ),  # se prueban en orden; los gratuitos de terceros primero, NIM se reserva para escribir
    (
        "llm7",
        "minimax-m2.7",
    ),  # sin clave, 10 req/min (itsfree.ai, 2026-09-05); con LLM7_API_KEY: deepseek-v4-flash, glm-5.3-flash…
    ("aihubmix", "coding-glm-5.3-free"),
    ("tokenrouter", "z-ai/glm-5.3-free"),
    ("aihubmix", "gemini-3.7-flash-free"),
    ("nim", "moonshotai/kimi-k3"),
    ("openrouter", "nvidia/nemotron-3-super-120b-a12b:free"),
    ("gemini", "gemini-2.5-flash-lite"),
]
CUPOS_RPM = {
    "nim": 30,
    "openrouter": 15,
    "gemini": 12,
    "aihubmix": 20,
    "tokenrouter": 15,
    "xkiro": 25,
    "llm7": 8,
    "freetheai": 8,
    "antigravity": 3,
    "codex": 1,
    "opencode": 4,  # (IMG1205A) Zen en el análisis libre, vía `opencode run`
}
# (2026-09-14) Cuántos modelos llega a PROBAR una tarea antes de rendirse.
# Estaba clavado en 2. Con 6 proveedores vivos y ~15 escritores en la rotación, una
# tarea gastaba dos intentos en el mismo sitio, salía «sin cambios» y esperaba a la
# siguiente tanda —media hora— para probar otros dos. Ocho tareas llevaban así todo
# el día. Maggasukha: «incluso si falla algún modelo para el enrutamiento» el sistema tiene
# que seguir solo. Ahora sigue rotando, y además CRUZA proveedores: no gasta más de
# TOPE_POR_PROVEEDOR intentos seguidos en la misma pasarela.
TOPE_INTENTOS_ESCRITURA = int(os.environ.get("STARSEED_INTENTOS_ESCRITURA", "5"))
TOPE_POR_PROVEEDOR = int(os.environ.get("STARSEED_INTENTOS_POR_PROVEEDOR", "2"))
# (VGR-120712) Cuántas reparaciones tsc se intentan antes de rendirse.
# El tsc encuentra errores → reparación → tsc → si quedan errores, otra reparación...
# Por defecto 3 (inicial + 2 reparaciones), configurable por variable de entorno.
TOPE_REPARACIONES_TSC = int(os.environ.get("STARSEED_REPARACIONES_TSC", "3"))

CONCURRENCIA_OPENCODE = int(
    os.environ.get("STARSEED_CONCURRENCIA", "8")
)  # techo; el freno real es la memoria


# ── utilidades ──────────────────────────────────────────────────────────────
def ahora():
    return time.strftime("%Y-%m-%d %H:%M:%S")


def valor_env(crudo):
    """PURA: el valor de una línea `CLAVE=valor` tal como lo vería el shell al hacer `. archivo`.

    (2026-10-10, CAP1010) El workflow de la nube escribe ~/.starseed/env con `printf '%s=%q'`, y
    el %q de bash escapa las COMAS: STARSEED_PASARELA_GROQ_MODELOS llegaba como
    «openai/gpt-oss-120b\\,qwen/…». El shell lo deshace; este lector solo quitaba comillas, y al
    partir por comas cada modelo de Groq salía con una barra al final → 404 «modelo retirado» en
    CADA run desde el 2026-10-04 (run 38070585964). Entre comillas se deja tal cual; sin
    comillas, `\\x` vale `x`, como en el shell."""
    v = str(crudo or "").strip()
    if len(v) >= 2 and v[0] == v[-1] and v[0] in "\"'":
        return v[1:-1]
    v = v.strip('"').strip("'")
    return re.sub(r"\\(.)", r"\1", v) if "\\" in v else v


def leer_env(*rutas):
    env = {}
    for r in rutas:
        try:
            with open(os.path.expanduser(r), encoding="utf-8") as fh:
                lineas = fh.readlines()
            for l in lineas:
                l = l.strip()
                if l and not l.startswith("#") and "=" in l:
                    k, _, v = l.partition("=")
                    env[k.strip()] = valor_env(v)
        except Exception:
            pass
    return env


ENV = leer_env(os.path.join(ROOT, ".env.local"), "~/.hermes/.env", "~/.starseed/env")


# ── FreeTheAi: solo entra si Maggasukha trae la clave (2026-09-08, Ola 286 · G1) ─────
# La API de freetheai.xyz responde «missing api key» hasta que exista FREETHEAI_API_KEY
# (alta por Discord + check-in diario, solo Maggasukha la saca). Mientras no esté, ni sus
# escritores ni sus revisores deben aparecer en las listas ni romper la rotación.
def _freetheai_activo():
    """¿Hay clave de FreeTheAi en este medio (entorno del proceso o archivos de env)?"""
    return bool(ENV.get("FREETHEAI_API_KEY") or os.environ.get("FREETHEAI_API_KEY"))


def freetheai_revisores():
    """Revisores de FreeTheAi activos ahora: la lista de modelos SOLO con la clave puesta."""
    return (
        [("freetheai", mo) for mo in FREETHEAI_MODELOS["revisores"]]
        if _freetheai_activo()
        else []
    )


def _cargar_freetheai():
    """Mete los revisores y el cupo de FreeTheAi en la flota SOLO con la clave. Idempotente:
    no duplica entradas si se vuelve a llamar."""
    if not _freetheai_activo():
        return
    for mo in FREETHEAI_MODELOS["revisores"]:
        if ("freetheai", mo) not in REVISORES:
            REVISORES.append(("freetheai", mo))
    CUPOS_RPM["freetheai"] = 8


_cargar_freetheai()

# ── capa de claves por medio (2026-09-07, Ola 271, P9) ────────────────────
# Pedido de Maggasukha: «si se terminan los recursos de una API debes conseguir una del mismo
# proveedor de algún otro medio». Cada proveedor puede tener VARIAS claves repartidas
# entre los archivos de entorno de cada medio (el .env.local del repo, el de Hermes, el
# de ~/.starseed y los de las otras copias del repo en la Mac y la nube), con la
# convención de sufijos `NOMBRE`, `NOMBRE_2` … `NOMBRE_9`. Cuando una se agota (402,
# aviso de cuota o tres 429 seguidos en 10 min) se rota a la siguiente SIN parar.
# Los valores JAMÁS se escriben en logs, eventos ni JSON: solo el nombre de la variable,
# el medio (nombre corto del archivo) y una huella sha256 corta para distinguirlas.
CLAVES_POR_PROVEEDOR = {
    "nvidia": ["NVIDIA_API_KEY", "NVIDIA_SHARED_KEY"],
    "xkiro": ["XKIRO_API_KEY"],
    "aihubmix": ["AIHUBMIX_API_KEY"],
    "tokenrouter": ["TOKENROUTER_API_KEY"],
    "openrouter": ["OPENROUTER_API_KEY", "OPENROUTER_SHARED_KEY"],
    "gemini": ["GEMINI_API_KEY", "GOOGLE_API_KEY", "NEXT_PUBLIC_GOOGLE_API_KEY"],
    "llm7": ["LLM7_API_KEY"],
    "freetheai": ["FREETHEAI_API_KEY"],
    "anthropic": ["ANTHROPIC_API_KEY"],
    "abliteration": ["ABLITERATION_API_KEY"],
}
# En la flota el proveedor de NVIDIA se llama «nim», pero sus variables son NVIDIA_*.
_ALIAS_CLAVES = {"nim": "nvidia"}
# Archivos de entorno que se recorren POR SEPARADO (el último ya no pisa a los demás:
# cada medio conserva sus propias claves). Solo nombres de ruta; los valores nunca
# salen de estos archivos (viven con permisos 600).
RUTAS_ENV_CLAVES = [
    ("env.local-os", os.path.join(ROOT, ".env.local")),
    ("hermes", "~/.hermes/.env"),
    ("starseed", "~/.starseed/env"),
    ("env.local-mac", "~/Documents/starseed-os-main/.env.local"),
    ("env.local-nube", "~/starseed-system/.env.local"),
]


def _prov_claves(prov):
    """Normaliza el nombre del proveedor al del mapa de claves (nim → nvidia)."""
    return _ALIAS_CLAVES.get(prov, prov)


def _nombres_clave(prov):
    """Nombres de variable de un proveedor, con sus sufijos _2…_9 detrás de cada uno."""
    for base in CLAVES_POR_PROVEEDOR.get(_prov_claves(prov), []):
        yield base
        for n in range(2, 10):
            yield "%s_%d" % (base, n)


def _huella_clave(valor):
    """Identificador público de una clave: 8 hex de su sha256. Sirve para anotar en el
    JSON de salud QUÉ clave se agotó sin escribir jamás el valor."""
    return hashlib.sha256(valor.encode("utf-8", "ignore")).hexdigest()[:8]


def _leer_env_ruta(ruta):
    """Parsea UN archivo de entorno (igual que leer_env pero de una sola ruta)."""
    return leer_env(ruta)


def _claves_crudas(prov):
    """Todas las claves disponibles de un proveedor, en el orden de los archivos (y del
    entorno del proceso al final), deduplicadas por VALOR. Cada item:
    {var, medio, valor, huella}. Los duplicados exactos no cuentan como clave extra."""
    vistas = set()
    out = []
    for medio, ruta in RUTAS_ENV_CLAVES:
        for nombre in _nombres_clave(prov):
            v = _leer_env_ruta(ruta).get(nombre)
            if v and v not in vistas:
                vistas.add(v)
                out.append(
                    {
                        "var": nombre,
                        "medio": medio,
                        "valor": v,
                        "huella": _huella_clave(v),
                    }
                )
    for nombre in _nombres_clave(prov):  # el proceso también es un medio
        v = os.environ.get(nombre)
        if v and v not in vistas:
            vistas.add(v)
            out.append(
                {
                    "var": nombre,
                    "medio": "proceso",
                    "valor": v,
                    "huella": _huella_clave(v),
                }
            )
    return out


def _clave_agotada_hasta(prov, huella):
    """Fecha (texto) hasta la que esta clave consta agotada, o None si está vigente."""
    ent = ((_salud().get(prov) or {}).get("claves_agotadas") or {}).get(huella)
    hasta = (ent or {}).get("hasta") or ""
    if not hasta:
        return None
    try:  # agotamiento viejo ya no cuenta
        return (
            hasta
            if time.strptime(hasta, "%Y-%m-%d %H:%M:%S") > time.localtime()
            else None
        )
    except Exception:
        return None


def claves_de(prov):
    """Claves del proveedor, NO agotadas primero (en el orden de los archivos) y las
    agotadas al final, por si no queda otra que reintentarlas tras su enfriamiento."""
    crudas = _claves_crudas(prov)
    vivas = [c for c in crudas if not _clave_agotada_hasta(prov, c["huella"])]
    gastadas = [c for c in crudas if _clave_agotada_hasta(prov, c["huella"])]
    return vivas + gastadas


def clave_activa(prov):
    """La clave que toca usar AHORA: la primera cuya huella no está en claves_agotadas.
    None si no hay ninguna o todas están agotadas."""
    for c in _claves_crudas(prov):
        if not _clave_agotada_hasta(prov, c["huella"]):
            return c
    return None


def agotar_clave(prov, huella, motivo, tipo="cuota"):
    """Marca una clave concreta como agotada (402, aviso de cuota o racha de 429) y deja
    el relevo ya señalado. Solo cuando NO queda ninguna llama a marcar_sin_cupo: el
    pedido de Maggasukha es gastar TODAS las claves del proveedor antes de darlo por caído.

    (2026-09-07, Ola 271, P9D) `tipo` ∈ {"429", "402", "cuota"} decide las HORAS de agotamiento
    (429 → 1 h; 402/cuota → 24 h) y se guarda en la entrada para que la sonda sepa de un vistazo
    cuáles puede volver a probar. Aviso único: si la huella YA consta agotada con un `hasta`
    futuro igual o más lejano, no se reescribe ni se emite evento; solo un motivo MÁS grave
    (402/cuota sobre 429, cuyo plazo es mayor) alarga la fecha y avisa una vez más."""
    horas = HORAS_AGOTAR.get(tipo, 24)
    claves = _claves_crudas(prov)
    cual = next(
        (c for c in claves if c["huella"] == huella),
        {"var": "¿?", "medio": "¿?", "huella": huella},
    )
    d = _salud()
    e = d.get(prov) or {}
    agotadas = e.get("claves_agotadas") or {}
    hasta_epoch = time.time() + horas * 3600
    hasta_txt = time.strftime("%Y-%m-%d %H:%M:%S", time.localtime(hasta_epoch))
    prev = agotadas.get(huella) or {}
    try:  # plazo ya vigente igual o más lejano: no repetir
        prev_epoch = time.mktime(
            time.strptime(prev.get("hasta") or "", "%Y-%m-%d %H:%M:%S")
        )
    except Exception:
        prev_epoch = 0
    # (2026-09-07, Ola 271, P9E, Tarea 3) La deduplicación NO se decide por los segundos del
    # `hasta` (cada llamada recalcula `ahora + horas` y un 429 milisegundos después siempre
    # daba un `hasta_epoch` un poco mayor → se reescribía y avisaba de nuevo). Se decide por la
    # GRAVEDAD del motivo: una huella ya agotada sigue vigente y solo se re-anuncia cuando el
    # nuevo tipo es más grave (402/cuota sobre 429). Un 429 repetido no mueve nada.
    if prev_epoch >= time.time() and _gravedad_tipo(tipo) <= _gravedad_tipo(
        prev.get("tipo") or "cuota"
    ):
        return
    agotadas[huella] = {
        "hasta": hasta_txt,
        "motivo": str(motivo or "")[:140],
        "var": cual["var"],
        "medio": cual["medio"],
        "tipo": tipo,
    }
    e["claves_agotadas"] = agotadas
    d[prov] = e
    _salud_guardar(d)
    siguiente = clave_activa(prov)
    hasta_hhmm = hasta_txt[11:16]  # «HH:MM» local para el aviso y Genesis
    if siguiente:
        evento(
            "aviso",
            "",
            "clave %s (%s) de %s agotada: %s → paso a %s (%s), hasta %s"
            % (
                cual["var"],
                cual["medio"],
                prov,
                str(motivo)[:80],
                siguiente["var"],
                siguiente["medio"],
                hasta_hhmm,
            ),
        )
    else:
        evento(
            "aviso",
            "",
            "clave %s (%s) de %s agotada: %s → paso a ninguna; sin claves de este proveedor, hasta %s"
            % (cual["var"], cual["medio"], prov, str(motivo)[:80], hasta_hhmm),
        )
        marcar_sin_cupo(
            prov, motivo, horas
        )  # todas agotadas: ahora sí, proveedor sin cupo


def estado_claves():
    """Resumen para Genesis y el JSON de salud (Ola 271, Tarea 3). Por proveedor: sus
    claves con var/medio/huella/agotada_hasta, cuál está activa y el sin_cupo del
    proveedor. NUNCA incluye valores: solo nombres de variable y huellas."""
    d = _salud()
    out = {}
    for prov in CLAVES_POR_PROVEEDOR:
        activa = clave_activa(prov)
        out[prov] = {
            "claves": [
                {
                    "var": c["var"],
                    "medio": c["medio"],
                    "huella": c["huella"],
                    "agotada_hasta": _clave_agotada_hasta(prov, c["huella"]),
                }
                for c in _claves_crudas(prov)
            ],
            "activa": (activa or {}).get("var"),
            "sin_cupo_hasta": (d.get(prov) or {}).get("sin_cupo_hasta"),
        }
    return out


def _clave_para(prov):
    """(2026-09-07, Ola 271, P9B) Puente entre la capa de claves y los consumidores
    antiguos: devuelve `clave_activa(prov)` si la capa conoce claves de este proveedor
    (entrada en CLAVES_POR_PROVEEDOR) y alguna está viva; en caso contrario None, para
    que el llamador caiga a la lógica heredada de `ENV.get(...)`. Así llamar_llm, las
    sondas y los catálogos rotan claves SIN tocar a los proveedores sin capa (pasarelas,
    llm7 sin token)."""
    if _prov_claves(prov) not in CLAVES_POR_PROVEEDOR:
        return None
    return clave_activa(prov)


RACHA_429 = {}  # huella -> deque de momentos de 429; 3 en 10 min = clave agotada


def _registrar_429_clave(huella):
    """Cuenta 429 POR CLAVE (no por proveedor): una clave con tres 429 seguidos en 10
    minutos se considera agotada y se rota; el resto del proveedor sigue disponible."""
    q = RACHA_429.setdefault(huella, collections.deque())
    t = time.time()
    while q and t - q[0] > 600:
        q.popleft()
    q.append(t)
    return len(q) >= 3


def variable_de_pasarela(prov):
    """(2026-09-08, Ola 286 · G2) Nombre de la variable de entorno que guarda la clave
    de una pasarela declarada por entorno (groq, freellmapi…) o de FreeTheAi, para
    exportarla al proceso hijo y para el `{env:…}` del bloque de opencode. Pasarela →
    su campo `var` (STARSEED_PASARELA_<NOMBRE>_KEY); freetheai → FREETHEAI_API_KEY.
    Devuelve "" si el proveedor no es una pasarela ni FreeTheAi. Jamás el VALOR."""
    if prov in PASARELAS:
        return PASARELAS[prov].get("var") or "STARSEED_PASARELA_%s_KEY" % prov.upper()
    if prov == "freetheai":
        return "FREETHEAI_API_KEY"
    return ""


def _sync_opencode_clave(modelo):
    """(Tarea 2, escritores) opencode lee sus claves de «{env:VAR}» en
    ~/.config/opencode/opencode.json: si la clave ACTIVA del proveedor ya no es esa,
    se reescribe solo el nombre de la variable (nunca el valor) y se exporta en el
    entorno del proceso hijo. Devuelve el dict extra de entorno para entorno_hijo."""
    prov = modelo.split("/", 1)[0]
    # (2026-09-08, Ola 286 · G2) Las pasarelas por entorno (groq…) y FreeTheAi NO pasan por
    # la capa CLAVES_POR_PROVEEDOR: su clave vive en la variable que su propio bloque de
    # opencode lee con {env:…}. Hasta aquí `clave_activa` devolvía None, el hijo recibía un
    # entorno vacío y opencode fallaba con «Invalid API Key». Se exporta esa variable con su
    # valor desde ENV/os.environ; el JSON conserva {env:VAR}, jamás el valor.
    var = variable_de_pasarela(prov)
    if var:
        if prov in PASARELAS and PASARELAS[prov].get("key") == "sin-clave":
            return {}  # pasarela declarada «sin-clave»: nada que exportar
        valor = ENV.get(var) or os.environ.get(var)
        return {var: valor} if valor else {}
    kay = clave_activa(prov)
    if not kay:
        return {}
    extra = {kay["var"]: kay["valor"]}  # el hijo la necesita en su entorno
    try:
        cfg = json.load(open(RUTA_OPENCODE_CFG, encoding="utf-8"))
        bloque = (cfg.get("provider") or {}).get(prov)
        api = ((bloque or {}).get("options") or {}).get("apiKey") or ""
        m = re.fullmatch(r"\{env:([A-Z0-9_]+)\}", api.strip())
        if m and m.group(1) != kay["var"]:
            bloque["options"]["apiKey"] = (
                "{env:%s}" % kay["var"]
            )  # solo el NOMBRE cambia
            with cerrojo("opencode-cfg", espera_aviso=9999):
                json.dump(
                    cfg,
                    open(RUTA_OPENCODE_CFG, "w", encoding="utf-8"),
                    ensure_ascii=False,
                    indent=2,
                )
            evento(
                "aviso",
                "",
                "opencode pasa a usar %s (%s) para %s: la anterior estaba agotada"
                % (kay["var"], kay["medio"], prov),
            )
    except Exception:
        pass  # sin config o proveedor nativo: el entorno extra ya basta
    return extra


# ── pasarelas OpenAI-compatibles declaradas por entorno (2026-09-05) ───────────
# Cualquier enrutador gratuito entra en la flota SIN tocar código —freellmapi en local
# (github.com/tashfeenahmed/freellmapi: 29 proveedores gratis tras un solo bearer, ~40 MB),
# NavyAI, una pasarela propia…— con cuatro variables en ~/.starseed/env (chmod 600):
#   STARSEED_PASARELA_<NOMBRE>_URL=http://127.0.0.1:3001/v1   base OpenAI-compatible (sin /chat/…)
#   STARSEED_PASARELA_<NOMBRE>_KEY=…                          bearer («sin-clave» si no exige)
#   STARSEED_PASARELA_<NOMBRE>_MODELOS=auto:fast,auto:smart   revisores en orden; el 1.º es la sonda
#   STARSEED_PASARELA_<NOMBRE>_RPM=20                         cupo por minuto (10 si falta)
# El proveedor se llama <nombre> en minúsculas (p. ej. freellmapi/auto:fast). Entra como REVISOR
# (los escritores siguen siendo los que opencode sabe usar) y el supervisor lo sondea como a los demás.
PASARELAS = {}


def _cargar_pasarelas():
    fuentes = dict(os.environ)
    fuentes.update(ENV)
    for k, v in list(fuentes.items()):
        m = re.match(r"^STARSEED_PASARELA_([A-Z0-9]+)_URL$", k)
        if not m or not v:
            continue
        nombre, pref = m.group(1).lower(), "STARSEED_PASARELA_" + m.group(1)
        g = lambda s, d=None: fuentes.get(pref + s) or d
        modelos = [x.strip() for x in (g("_MODELOS", "") or "").split(",") if x.strip()]
        try:
            rpm = int(g("_RPM", "15"))  # (2026-09-08, Ola 286 · G1) 15 si falta el cupo
        except ValueError:
            rpm = 15
        # `base` (para opencode) y `var` (nombre de la variable de la clave, jamás su valor)
        # se guardan para que `plantilla_opencode` construya el bloque del escritor sin claves.
        # Si STARSEED_PASARELA_<NOMBRE>_VAR existe, toma el nombre de OTRA variable de entorno
        # donde vive la clave (p. ej. ANTHROPIC_API_KEY). Así una pasarela reutiliza una clave
        # ya presente sin duplicarla: el VALOR jamás se escribe en los archivos.
        var_name = g("_VAR") or pref + "_KEY"
        key_value = fuentes.get(var_name) if g("_VAR") else (g("_KEY") or "sin-clave")
        PASARELAS[nombre] = {
            "url": v.rstrip("/") + "/chat/completions",
            "base": v.rstrip("/"),
            "key": key_value,
            "var": var_name,
            "modelos": modelos,
            "rpm": rpm,
        }
        CUPOS_RPM[nombre] = rpm
        # (2026-09-27) STARSEED_PASARELA_<N>_SOLO_REVISOR=1: la pasarela revisa pero NO escribe.
        # Groq: su tramo gratuito limita 8000 TPM y un prompt de escritura pesa ~22k tokens, así
        # que cada tarea quemaba un intento en «Request too large» antes de pasar al siguiente.
        if (g("_SOLO_REVISOR", "") or "").strip().lower() in ("1", "si", "sí", "true"):
            PASARELAS_SOLO_REVISOR.add(nombre)
        if modelos:
            SONDAS[nombre] = (modelos[0], (pref + "_URL",))
            # (2026-09-08, Ola 286 · G1) Groq entra como ESCRITOR además de revisor: su
            # gpt-oss-120b (el más rápido de la flota) va en SEGUNDA posición de revisores,
            # tras xkiro, SOLO si la pasarela está declarada con ese modelo. Sin clave no hay
            # pasarela, así que no se rompe nada.
            if (
                nombre == "groq"
                and "openai/gpt-oss-120b" in modelos
                and ("groq", "openai/gpt-oss-120b") not in REVISORES
            ):
                REVISORES.insert(1, ("groq", "openai/gpt-oss-120b"))
            for mo in modelos:
                if (nombre, mo) not in REVISORES:
                    REVISORES.append((nombre, mo))


_cargar_pasarelas()
RUTAS_BIN = [
    os.path.expanduser(x)
    for x in (
        "~/.npm-global/bin",
        "~/.opencode/bin",
        "/opt/homebrew/bin",
        "~/.local/bin",
        "/usr/local/bin",
        "~/.bun/bin",
        "~/.hermes/bin",
    )
]


def _bin(nombre):
    for d in RUTAS_BIN:
        c = os.path.join(d, nombre)
        if os.path.exists(c):
            return c
    return shutil.which(nombre) or nombre


OPENCODE = _bin("opencode")
HERMES = _bin("hermes")
ANON = ENV.get("NEXT_PUBLIC_SUPABASE_ANON_KEY", "")
# (2026-09-25) La URL del bus sale del mismo sitio que su clave: con la URL escrita a mano,
# cambiar de proyecto de Supabase dejaba URL de uno y clave de otro (401 en cada latido).
SUPABASE_URL = (ENV.get("NEXT_PUBLIC_SUPABASE_URL") or SUPABASE_URL).rstrip("/")


def entorno_hijo(extra=None):
    """Entorno para CUALQUIER proceso hijo: PATH con los binarios y las claves.
    Vive aparte de sh() porque opencode se lanza con Popen y también las necesita
    (saltárselo fue justo lo que provocó los «Unauthorized» de la ola 232)."""
    # ENT1129A: con NODE_ENV=production npm PODA typescript/vitest de node_modules (compartido
    # por todos los worktrees). Ningún hijo lo hereda.
    e = _entorno_node.sanear_env(os.environ)
    e.update(extra or {})
    e = _entorno_node.sanear_env(e)
    e["PATH"] = ":".join(RUTAS_BIN) + ":" + e.get("PATH", "")
    # Claves para opencode y revisores: salen de .env.local / ~/.hermes/.env /
    # ~/.starseed/env, nunca del repo ni de los logs.
    #
    # (2026-09-16) Esta lista ESTABA ESCRITA A MANO y se olvidaba de GROQ_API_KEY y de
    # STARSEED_PASARELA_APINEX_KEY: por muy bien configurado que estuviera Groq y por muy
    # válida que fuese su clave, NUNCA llegaba a opencode, y sus modelos fallaban en
    # silencio. Añadir un proveedor exigía acordarse de tocar además esta lista, y nadie
    # se acuerda. Ahora se DEDUCE de la propia configuración de opencode: si un proveedor
    # pide `{env:LO_QUE_SEA}`, esa variable viaja al hijo. Las de abajo son las que no
    # viven en esa configuración (revisores por HTTP directo) y los alias históricos.
    for k in _claves_que_viajan():
        v = ENV.get(k)
        if v and not e.get(k):
            e[k] = v
    for k, alt in (
        ("NVIDIA_API_KEY", "NVIDIA_SHARED_KEY"),
        ("OPENROUTER_API_KEY", "OPENROUTER_SHARED_KEY"),
        ("GEMINI_API_KEY", "GOOGLE_API_KEY"),
    ):
        v = ENV.get(k) or ENV.get(alt)
        if v and not e.get(k):
            e[k] = v
    return e


# CLAVE_GIT_NO_PUSH: (0711, 2026-11-07) Un worktree comparte las referencias con el main vivo:
# un `git push origin main` desde un agente publicaba main saltándose las puertas de la
# autopublicación. Los vetos de bash de opencode se saltan con `bash -c`, `timeout` o `git -C`,
# así que se corta por otro lado: git reescribe toda URL de GitHub (`insteadOf`) hacia un remoto
# inexexistente y el `git push` del agente muere al instante (rc 128); `git fetch` no cambia.
CLAVE_GIT_NO_PUSH = "url.nopush.pushInsteadOf"
URLS_GITHUB_NO_PUSH = ("https://github.com/", "git@github.com:", "ssh://git@github.com/")


def entorno_sin_push(env):
    """PURA: dict NUEVO con lo de `env` más tres entradas git que desactivan push a GitHub.

    Se usa SOLO donde se lanza un agente (opencode y Codex), no en `entorno_hijo` ni en
    `sh()`: el orquestador empuja él mismo las ramas `comprobar/…` de la puerta tsc y eso
    debe seguir igual. Las entradas previas de GIT_CONFIG se conservan al final.
    """
    e = dict(env)
    try:
        total = int(e.get("GIT_CONFIG_COUNT", ""))
    except ValueError:
        total = 0
    total = max(total, 0)
    for i, url in enumerate(URLS_GITHUB_NO_PUSH):
        indice = total + i
        e["GIT_CONFIG_KEY_%d" % indice] = CLAVE_GIT_NO_PUSH
        e["GIT_CONFIG_VALUE_%d" % indice] = url
    e["GIT_CONFIG_COUNT"] = str(total + len(URLS_GITHUB_NO_PUSH))
    return e


def con_git_global_desechable(env, origen=None, carpeta=None):
    """(DIR1206G) dict NUEVO con `GIT_CONFIG_GLOBAL` en una COPIA del ~/.gitconfig de esta máquina.

    El 06-12 un agente, siguiendo una sugerencia de la revisión, ejecutó `git config --global
    url.nopush.pushInsteadOf https://github.com/`: desde ese momento nada de la Mac podía subir a GitHub (ni la
    autopublicación, ni las colas de la nube, ni la puerta de tipos). Con la copia, lo que un agente escriba con
    `--global` no llega al de verdad. Si no se puede copiar, el entorno va como estaba."""
    e = dict(env)
    origen = origen or os.path.expanduser("~/.gitconfig")
    carpeta = carpeta or os.path.join(tempfile.gettempdir(), "starseed-git-agentes-%d" % os.getuid())
    try:
        os.makedirs(carpeta, mode=0o700, exist_ok=True)
        datos = b""
        if os.path.exists(origen):
            with open(origen, "rb") as f:
                datos = f.read()
        fd, destino = tempfile.mkstemp(prefix="gitconfig-", dir=carpeta)
        with os.fdopen(fd, "wb") as f:
            f.write(datos)
    except OSError:
        return e
    e["GIT_CONFIG_GLOBAL"] = destino
    try:  # las copias de agentes que ya acabaron (más de un día) se retiran solas
        for n in os.listdir(carpeta):
            vieja = os.path.join(carpeta, n)
            if n.startswith("gitconfig-") and time.time() - os.path.getmtime(vieja) > 86400:
                os.remove(vieja)
    except OSError:
        pass
    return e


def entorno_papel(env, papel):
    """(LIB1213E) Copia del entorno con OPENCODE_CONFIG en ~/.starseed/opencode-papeles/<papel>.json
    si ese archivo existe; si no existe, devuelve el entorno igual. Nunca modifica el dict original."""
    e = dict(env)
    ruta = os.path.join(os.path.expanduser("~/.starseed/opencode-papeles"), papel + ".json")
    if os.path.exists(ruta):
        e["OPENCODE_CONFIG"] = ruta
    return e


_CLAVES_EXTRA = (
    # No viven en opencode.json: revisores por HTTP directo, avisos y alias históricos.
    "GROQ_API_KEY",
    "STARSEED_PASARELA_GROQ_KEY",
    "STARSEED_PASARELA_APINEX_KEY",
    "GEMINI_API_KEY",
    "GOOGLE_API_KEY",
    "DEEPSEEK_API_KEY",
    "DEEPSEEK_BASE_URL",
    "XAI_API_KEY",
    # (2026-10-21) OpenCode Zen: opencode la lee del entorno en el A1 y en la nube (en la Mac
    # basta su auth.json). Sin esto, la de ~/.starseed/env no llegaba al hijo.
    "OPENCODE_API_KEY",
    "HF_TOKEN",
    "TELEGRAM_BOT_TOKEN",
    "TELEGRAM_CHAT_ID",
)
_CLAVES_CACHE = None


def _claves_que_viajan():
    """Nombres de variable que hay que pasarle a los hijos. Se calcula una vez."""
    global _CLAVES_CACHE
    if _CLAVES_CACHE is not None:
        return _CLAVES_CACHE
    nombres = list(_CLAVES_EXTRA)
    try:
        ruta_puente = os.path.join(ROOT, "scripts", "puente")
        if ruta_puente not in sys.path:
            sys.path.insert(0, ruta_puente)
        import claves_de_opencode

        for cfg in (
            os.path.expanduser("~/.config/opencode/opencode.json"),
            os.path.join(ROOT, "opencode.json"),
        ):
            if not os.path.isfile(cfg):
                continue
            with open(cfg, encoding="utf-8") as f:
                nombres = claves_de_opencode.variables_necesarias(json.load(f), nombres)
    except Exception:
        pass
    _CLAVES_CACHE = nombres
    return nombres


# ── GUA1113A · guardia del disco (ver guardia_disco.py) ─────────────────────────────
def _en_worktree(cwd):
    """¿`cwd` está dentro de la carpeta de worktrees de las tareas? (no el main ni otros repos)"""
    try:
        base = os.path.realpath(WT_BASE)
        ruta = os.path.realpath(cwd or "")
        return ruta != base and ruta.startswith(base + os.sep)
    except Exception:
        return False


def _con_tope_de_disco(cmd):
    """La orden del agente con `RLIMIT_FSIZE` heredable por todo su árbol (incluso los nietos que
    se van a otra sesión, que `matar_grupo` no alcanza). Sin el módulo, la orden tal cual."""
    if _gd is None:
        return cmd
    try:
        return _gd.envolver_con_limite(cmd)
    except Exception:
        return cmd


def _vigia_de_disco(cwd, proceso, tid):
    """Arranca el vigía del worktree para este agente. None si no aplica o no se pudo."""
    if _gd is None or not _en_worktree(cwd):
        return None
    try:
        v = _gd.VigiaArbol(cwd, matar=lambda: matar_grupo(proceso), tid=tid or os.path.basename(cwd))
        v.__enter__()
        return v
    except Exception:
        return None


def _vigia_de_memoria(cmd, proceso):
    """(SUP1219M) Vigila lo que ocupan las pruebas de Python: una de SAL1219B llegó a 7 GB en 80 s. None si no aplica."""
    try:
        import guardia_memoria as _gm

        if not _gm.es_prueba_de_python(cmd):
            return None
        return _gm.VigiaMemoria(proceso.pid, matar=lambda: matar_grupo(proceso)).__enter__()
    except Exception:  # noqa: BLE001 — sin guardia, la puerta corre como siempre
        return None


def _cerrar_vigia(vigia):
    if vigia is not None:
        try:
            vigia.__exit__(None, None, None)
        except Exception:
            pass


def _fallar_si_desbocado(vigia, tid):
    """Si el vigía cortó al agente, la tarea falla con la razón en claro (la recoge ejecutar_seguro)."""
    d = getattr(vigia, "disparo", None)
    if d:
        evento("fallo", tid or "", "guardia de disco: " + d["motivo"])
        raise DiscoDesbocado(d["motivo"])


def _filtrar_commit(cwd, tid, env=None):
    """Justo después de cada `git add -A` del enjambre: fuera del índice lo grande y lo generado."""
    if _gd is None:
        return []
    try:
        return _gd.filtrar_indice(
            sh, cwd, env=env, tid=tid or "", avisar=lambda t: evento("aviso", tid or "", t)
        )
    except Exception:
        return []


def _avisar_disco(texto):
    evento("aviso", "", texto)


def disco_retiene_arranques():
    """¿Hay poco disco? Entonces no empieza ninguna tarea nueva (se reanuda sola)."""
    if _gd is None:
        return False
    try:
        return _gd.FRENO.retiene_arranques(_avisar_disco)
    except Exception:
        return False


_ULTIMO_AVISO_DISCO = {"t": 0.0}
_WORKERS_TANDA = {"n": 0}
#: (SUP1206B) Con el disco justo, la vuelta de 3 s del orquestador liberaba worktrees en CADA vuelta (progreso.json
#: de 3 MB y la lista de procesos) y repetía el mismo aviso: 329 líneas en 20 min el 06-12.
LIBERAR_POR_DISCO_CADA_S = 60
AVISO_WORKTREE_CADA_S = 3600
_ULTIMA_LIBERACION = {"t": 0.0}
_AVISOS_WORKTREE = {}


def _decir_worktree(mensaje, ahora_s=None):
    """El aviso de una carpeta que no se puede podar, una vez por hora (no en cada vuelta)."""
    ahora_s = time.time() if ahora_s is None else ahora_s
    if ahora_s - _AVISOS_WORKTREE.get(mensaje, float("-inf")) < AVISO_WORKTREE_CADA_S:
        return
    _AVISOS_WORKTREE[mensaje] = ahora_s
    evento("aviso", "", "worktrees: " + mensaje)


def liberar_por_disco(ahora_s=None):
    """Libera worktrees en espera porque el disco retiene los arranques: como mucho una vez por minuto."""
    ahora_s = time.time() if ahora_s is None else ahora_s
    if ahora_s - _ULTIMA_LIBERACION["t"] < LIBERAR_POR_DISCO_CADA_S:
        return []
    _ULTIMA_LIBERACION["t"] = ahora_s
    return liberar_worktrees(min_edad_s=60)


def liberar_worktrees(solo=None, min_edad_s=60, con_tope=False):
    """ENJ1126B: archiva (rama `archivo-wt/<tarea>`) y poda worktrees de tareas SIN proceso ni
    latido vivo. Nada se borra sin rama de archivo; si algo falla, se conserva. → podados."""
    try:
        ruta_puente = os.path.join(ROOT, "scripts", "puente")
        if ruta_puente not in sys.path:
            sys.path.insert(0, ruta_puente)
        import archivar_worktrees as _aw

        _aw.RAIZ, _aw.WT = ROOT, WT_BASE
        podados = _aw.liberar_no_vivas(
            min_edad_s=min_edad_s,
            decir=_decir_worktree,
            solo=solo,
            trabajadores=tope_trabajadores_wt() if con_tope else None,
            espera_s=30,
        )
    except Exception as e:
        evento("aviso", "", "worktrees: no pude liberar (%s)" % str(e)[:120])
        return []
    if podados:
        evento("aviso", "", "worktrees: %d liberados (archivados en archivo-wt/)" % len(podados))
    return podados


def tope_trabajadores_wt():
    """Trabajadores de esta tanda, para el tope (trabajadores + 2) de worktrees no activos."""
    return int(_WORKERS_TANDA.get("n") or os.environ.get("STARSEED_WORKERS", "3") or 3)


def aviso_disco_sin_espacio():
    """Una sola vez por hora, en el canal Principal: el tope de disco sigue reteniendo."""
    ahora = time.time()
    if ahora - _ULTIMO_AVISO_DISCO["t"] < 3600:
        return
    _ULTIMO_AVISO_DISCO["t"] = ahora
    try:
        ruta_puente = os.path.join(ROOT, "scripts", "puente")
        if ruta_puente not in sys.path:
            sys.path.insert(0, ruta_puente)
        import puente

        puente.decir(
            "El disco sigue justo aunque se liberaron los worktrees de tareas en espera: "
            "el enjambre no arranca tareas nuevas hasta que haya espacio.",
            quien="enjambre",
            tipo="aviso",
        )
    except Exception:
        pass


def esperar_disco_pesado():
    """Con menos del umbral crítico no EMPIEZA ninguna puerta pesada. → segundos esperados."""
    if _gd is None:
        return 0
    try:
        return _gd.FRENO.esperar_pesado(_avisar_disco)
    except Exception:
        return 0


def matar_grupo(proceso):
    """Mata el grupo de procesos entero de `proceso` (él y todos sus descendientes que no
    se hayan ido a otro grupo). Nunca lanza. Si el grupo ya no existe, mata al proceso.

    Todos los hijos del enjambre se lanzan con `start_new_session=True`, así que su grupo
    es su propio pid: si el jefe ya murió (`getpgid` falla) se mata el grupo por ese número,
    que sigue vivo mientras quede un nieto dentro."""
    if proceso is None:
        return
    try:
        os.killpg(os.getpgid(proceso.pid), signal.SIGKILL)
        return
    except (ProcessLookupError, PermissionError, OSError):
        pass
    recoger_grupo(proceso)
    try:
        proceso.kill()
    except Exception:
        pass


def recoger_grupo(proceso):
    """Mata lo que quede del grupo de un hijo YA TERMINADO (pgid == su pid). Nunca lanza.

    (2026-10-03) opencode acababa bien y su LSP —un `tsserver` de ~2 GB y su
    `typingsInstaller`— quedaba adoptado por init en el mismo grupo: tras el reinicio de la
    Mac, 2 GB huérfanos del worktree de CC1003A con el swap en 6,9 GB. `matar_grupo` solo
    corría al cortar por tiempo; al terminar bien nadie recogía a los nietos."""
    if proceso is None:
        return
    try:
        os.killpg(proceso.pid, signal.SIGKILL)
    except (ProcessLookupError, PermissionError, OSError):
        pass


def _reintentar_index_lock(ejecutar):
    """Repite hasta 60 veces, separadas por 1 s, solo ante el error index.lock."""
    for intento in range(61):
        rc, salida = ejecutar()
        if rc == 0 or "index.lock" not in salida or intento == 60:
            return rc, salida
        time.sleep(1)


_ORDEN_DE_PRUEBAS = re.compile(r"(^|[\s/])(pytest|vitest|unittest)(\s|$)")


def _raiz_para_pruebas(cmd, e):
    """TMP1113B: si `cmd` es una corrida de pruebas, crea su raíz temporal propia, la pone en el entorno `e`
    (TMPDIR/TEMP/TMP) y la devuelve; si no, o si el módulo no está, None. Nunca lanza."""
    try:
        texto = cmd if isinstance(cmd, str) else " ".join(str(x) for x in cmd)
        if not _ORDEN_DE_PRUEBAS.search(texto):
            return None
        ruta_puente = os.path.join(ROOT, "scripts", "puente")
        if ruta_puente not in sys.path:
            sys.path.insert(0, ruta_puente)
        import raiz_pruebas as _rp

        if e.get(_rp.VAR_RAIZ) and os.path.isdir(e[_rp.VAR_RAIZ]):
            return None  # ya hay una raíz del padre: la quitará él
        raiz = _rp.crear(e.get("TMPDIR") if e.get("TMPDIR") and os.path.isdir(e["TMPDIR"]) else None)
        e.update(_rp.entorno_con_raiz({}, raiz))
        return raiz
    except Exception:  # noqa: BLE001 — sin raíz propia la corrida sigue como antes; no es motivo para no probar
        return None


def _quitar_raiz_pruebas(raiz):
    """TMP1113B: quita la raíz que creó `_raiz_para_pruebas` (solo esa, solo con el prefijo del módulo)."""
    if not raiz:
        return
    try:
        import raiz_pruebas as _rp

        _rp.quitar(raiz)
    except Exception:  # noqa: BLE001
        pass


def _entorno_sin_red_pruebas(cmd, e):
    """SEG1130G: si `cmd` es una corrida de pruebas, envuelve `e` para que no toque GitHub ni haga
    `git push`. Devuelve el entorno nuevo o None si no era una prueba. Nunca lanza."""
    try:
        ruta_puente = os.path.join(ROOT, "scripts", "puente")
        if ruta_puente not in sys.path:
            sys.path.insert(0, ruta_puente)
        import sin_red_en_pruebas as SIN_RED

        if not SIN_RED.es_orden_de_pruebas(cmd):
            return None
        return SIN_RED.entorno_sin_red(e)
    except Exception:  # noqa: BLE001 — sin el módulo, la corrida sigue como antes
        return None


def _limpiar_entorno_sin_red(env):
    """SEG1130G: quita las carpetas temporales del entorno sin red. Nunca lanza."""
    try:
        import sin_red_en_pruebas as SIN_RED

        SIN_RED.limpiar_entorno_sin_red(env)
    except Exception:  # noqa: BLE001
        pass


def sh(cmd, cwd=ROOT, timeout=120, env=None, log=None):
    """Corre una orden y devuelve (código, salida). Con tiempo agotado → 124.

    (2026-09-23) La orden va en su PROPIO grupo de procesos y, si se agota el tiempo, se
    mata el grupo entero. Antes `subprocess.run(timeout=…)` mataba solo al hijo directo
    (`sh`/`npx`): vitest y sus trabajadores quedaban adoptados por init. Cinco
    `node (vitest N)` de ~2,2 GB cada uno, huérfanos 49 minutos, dejaron la Mac sin RAM
    y Genesis sin contestar."""
    e = entorno_hijo(env)
    # SEG1130G: toda corrida de pruebas (pytest, unittest, vitest) corre sin credenciales de
    # GitHub, con un `gh` falso y con `git push` bloqueado. Se limpia al acabar.
    env_sin_red = _entorno_sin_red_pruebas(cmd, e)
    if env_sin_red is not None:
        e = env_sin_red
    # GUA1113A: las puertas que corren en un worktree (tsc, vitest, las pruebas que escribió el
    # agente) también heredan el tope del núcleo y las vigila el worktree entero.
    _en_wt = _en_worktree(cwd) and timeout >= 60
    # TMP1113B: una orden de pruebas (pytest, unittest, vitest) corre con una raíz temporal propia, quitada al acabar
    # (también si se corta por tiempo). Nada más cambia: el resto de órdenes no pasa por aquí.
    raiz_pruebas = _raiz_para_pruebas(cmd, e)
    def ejecutar():
        p = None
        vigia = None
        vigia_mem = None
        try:
            p = subprocess.Popen(
                _con_tope_de_disco(cmd) if _en_wt else cmd,
                cwd=cwd,
                shell=isinstance(cmd, str) and not _en_wt,
                stdout=subprocess.PIPE,
                stderr=subprocess.PIPE,
                text=True,
                errors="replace",  # SUP1114C: un binario (git show de un MP3) no tumba la tarea
                env=e,
                start_new_session=True,
            )
            if _en_wt:
                vigia = _vigia_de_disco(cwd, p, os.path.basename(cwd))
            vigia_mem = _vigia_de_memoria(cmd, p)
            try:
                stdout, stderr = p.communicate(timeout=timeout)
            finally:
                _cerrar_vigia(vigia)
                _cerrar_vigia(vigia_mem)
            out = (stdout or "") + (stderr or "")
            if getattr(vigia_mem, "disparo", None):
                out = "MEMORIA-TAREA la prueba %s\n%s" % (vigia_mem.disparo["motivo"], out[-4000:])
            if getattr(vigia, "disparo", None):
                out += "\nGUARDIA DE DISCO: " + vigia.disparo["motivo"]
        except subprocess.TimeoutExpired:
            matar_grupo(p)
            try:
                stdout, _ = p.communicate(timeout=10)
            except Exception:
                stdout = ""
            p = None
            out = "TIMEOUT %ss\n%s" % (timeout, (stdout or "")[-2000:])
        return (p.returncode if p else 124), out

    orden = cmd if isinstance(cmd, (list, tuple)) else cmd.strip().split()
    git_main = (
        bool(orden) and orden[0] == "git"
        and os.path.realpath(cwd or ROOT) == os.path.realpath(ROOT)
    )
    try:
        rc, out = _reintentar_index_lock(ejecutar) if git_main else ejecutar()
    finally:
        _quitar_raiz_pruebas(raiz_pruebas)  # TMP1113B
        if env_sin_red is not None:  # SEG1130G
            _limpiar_entorno_sin_red(env_sin_red)
    if log:
        with open(log, "a", encoding="utf-8") as f:
            f.write(
                "\n$ %s\n%s\n"
                % (cmd if isinstance(cmd, str) else " ".join(cmd), out[-20000:])
            )
    return rc, out


class Cupo:
    """Limitador req/min por proveedor (ventana deslizante)."""

    def __init__(self, rpm):
        self.rpm = rpm
        self.ts = collections.deque()
        self.lock = threading.Lock()

    def esperar(self):
        while True:
            with self.lock:
                t = time.time()
                while self.ts and t - self.ts[0] > 60:
                    self.ts.popleft()
                if len(self.ts) < self.rpm:
                    self.ts.append(t)
                    return
                espera = 60 - (t - self.ts[0]) + 0.2
            time.sleep(max(0.2, espera))


FACTOR_CUPO = float(os.environ.get("STARSEED_CUPO_FACTOR", "1"))
CUPOS = {k: Cupo(max(2, int(v * FACTOR_CUPO))) for k, v in CUPOS_RPM.items()}
SEM_OPENCODE = threading.Semaphore(CONCURRENCIA_OPENCODE)
SEM_PESADO = threading.Semaphore(1)  # tsc / vitest: uno a la vez (RAM)
LOCK_INTEGRAR = threading.Lock()  # integración en main serializada
# (2026-09-29) RLock y no Lock: `set_estado` toca PROG DENTRO del cerrojo y luego llama a
# `guardar_prog`, que vuelve a tomarlo. Con cinco sueños en paralelo, tocar PROG fuera del
# cerrojo mientras otro hilo lo volcaba a disco daba «dictionary changed size during
# iteration» y un sueño bueno acababa en fallo (SA092910, 2026-09-29).
LOCK_ESTADO = threading.RLock()


# ── cerrojos ENTRE PROCESOS (varias olas a la vez sobre el mismo repo) ──────
CERROJOS = os.path.expanduser("~/.starseed/cerrojos")
os.makedirs(CERROJOS, exist_ok=True)


PESADO_MAX_EDAD_S = 30 * 60  # cerrojo pesado más viejo que esto = huérfano
PESADO_ESPERA_S = 20 * 60  # espera máxima por el turno de tsc
PESADO_REINTENTO_S = 2


def _dueno_pesado(ruta):
    """Lee el `dueno` del cerrojo-directorio pesado → (pid, epoch); (None, 0) si falta."""
    try:
        with open(os.path.join(ruta, "dueno"), encoding="utf-8") as f:
            partes = f.read().split()
        return (int(partes[0]), float(partes[1])) if len(partes) >= 2 else (None, 0)
    except Exception:
        return (None, 0)


def _pid_vivo(pid):
    try:
        if pid is None:
            return False
        os.kill(pid, 0)
        return True
    except OSError:
        return False
    except Exception:
        return True


def _limpiar_pesado_huerfano(ruta):
    """Borra un `pesado.lock` cuyo dueño ya no vive o que tiene más de 30 min.
    Sin esta limpieza, un orquestador (o tsc-turno.sh) matado a la fuerza dejaba el
    cerrojo puesto y TODAS las olas se bloqueaban hasta limpiarlo a mano (2026-09-07,
    Ola 261 — fallo real del intento anterior)."""
    if not os.path.isdir(ruta):
        return False
    pid, epoch = _dueno_pesado(ruta)
    motivo = None
    if pid is None:
        motivo = "dueño ilegible"
    elif not _pid_vivo(pid):
        motivo = "dueño muerto (pid %s)" % pid
    elif epoch and (time.time() - epoch) > PESADO_MAX_EDAD_S:
        motivo = "más de 30 min de antigüedad (pid %s)" % pid
    if not motivo:
        return False
    try:
        evento("aviso", "", "cerrojo huérfano eliminado: %s" % motivo)
    except Exception:
        pass
    shutil.rmtree(ruta, ignore_errors=True)
    return True


def es_archivo_basura(ruta):
    """Lo que nunca es trabajo de una tarea: notas del director y copias/temporales del agente."""
    r = (ruta or "").strip()
    if not r:
        return False
    return (
        r.endswith((".backup", ".bak", ".tmp", ".orig", ".rej", "~"))
        or os.path.basename(r) == _mensajes.ARCHIVO_WORKTREE
    )


def rebase_saltando_basura(wt, tid, timeout=300):
    """`git rebase main` que resuelve solo los conflictos en archivos basura (los quita y
    sigue). Devuelve (rc, salida). Si aparece un conflicto en un archivo real, aborta y
    devuelve rc != 0: ese sí es de la tarea (2026-09-20: JV3, NE3-3 y RS3c repitieron
    la tarea entera por MENSAJES-DEL-DIRECTOR.md)."""
    rc, out = sh(["git", "rebase", "main"], cwd=wt, timeout=timeout)
    vueltas = 0
    while rc != 0 and vueltas < 12:
        vueltas += 1
        rc_u, en_conflicto = sh(
            ["git", "diff", "--name-only", "--diff-filter=U"], cwd=wt, timeout=30
        )
        rutas = [r for r in (en_conflicto or "").splitlines() if r.strip()]
        if rc_u != 0 or not rutas or not all(es_archivo_basura(r) for r in rutas):
            sh(["git", "rebase", "--abort"], cwd=wt, timeout=60)
            return rc, out
        for r in rutas:
            sh(["git", "rm", "-q", "-f", "--cached", "--", r], cwd=wt, timeout=30)
            try:
                os.remove(os.path.join(wt, r))
            except OSError:
                pass
        evento(
            "aviso",
            tid,
            "rebase: conflicto solo en %s → fuera del commit y sigo"
            % ", ".join(os.path.basename(r) for r in rutas),
        )
        rc, out = sh("GIT_EDITOR=true git rebase --continue", cwd=wt, timeout=timeout)
    if rc != 0:
        sh(["git", "rebase", "--abort"], cwd=wt, timeout=60)
    return rc, out


def esperar_ronda_aparatos():
    """(RON1112C) Con una «ronda de aparatos» (scripts/puente/ronda.py) no EMPIEZA ningún tsc ni vitest: espera aquí, ANTES
    de contar el plazo del turno y antes de que el sh() de la puerta arranque su reloj. Lo que ya corre no se toca.
    → segundos esperados. Sin ronda.py o con un fallo, deja pasar."""
    try:
        # Sólo se busca bajo ROOT (nunca en sys.path): sin ronda.py ahí, no hay ronda que esperar.
        ruta = os.path.join(ROOT, "scripts", "puente", "ronda.py")
        if not os.path.isfile(ruta):
            return 0
        import importlib.util

        espec = importlib.util.spec_from_file_location("ronda_aparatos_de_root", ruta)
        modulo = importlib.util.module_from_spec(espec)
        espec.loader.exec_module(modulo)
        return modulo.esperar("una puerta del enjambre", avisar=lambda t, seg: print(t, flush=True)) or 0
    except Exception:
        return 0


@contextlib.contextmanager
def cerrojo_pesado():
    """Cerrojo de tsc ENTRE PROCESOS como DIRECTORIO atómico con `dueno` (pid + epoch):
    el mismo formato que usa `scripts/enjambre/tsc-turno.sh`, para que agentes y
    orquestadores compitan por un único turno. Se libera siempre en `finally` y solo
    si el dueño sigue siendo este proceso (2026-09-07, Ola 261, P6b)."""
    ruta = os.path.join(CERROJOS, "pesado.lock")
    if os.path.isfile(ruta):
        try:
            os.remove(ruta)  # formato antiguo (flock sobre archivo): fuera
        except Exception:
            pass
    t0 = time.time()
    while True:
        if esperar_ronda_aparatos():
            t0 = time.time()  # (RON1112C) esperar una ronda no gasta el plazo del turno
        if esperar_disco_pesado():
            t0 = time.time()  # (GUA1113A) con poco disco no empieza ninguna puerta pesada
        _limpiar_pesado_huerfano(ruta)
        try:
            os.mkdir(ruta)
            break
        except FileExistsError:
            pass
        except Exception:
            break
        if time.time() - t0 > PESADO_ESPERA_S:
            # Espera agotada (el dueño no soltó): fuerza el turno, igual que el script.
            shutil.rmtree(ruta, ignore_errors=True)
            try:
                os.mkdir(ruta)
            except Exception:
                pass
            break
        time.sleep(PESADO_REINTENTO_S)
    with open(os.path.join(ruta, "dueno"), "w", encoding="utf-8") as f:
        f.write("%d %d" % (os.getpid(), time.time()))
    try:
        yield
    finally:
        pid, _ = _dueno_pesado(ruta)
        if pid == os.getpid():
            shutil.rmtree(ruta, ignore_errors=True)


@contextlib.contextmanager
def _cerrojo_flock(nombre, espera_aviso=60):
    """Cerrojo de archivo: serializa entre TODOS los orquestadores vivos."""
    ruta = os.path.join(CERROJOS, nombre + ".lock")
    f = open(ruta, "w")
    t0 = time.time()
    while True:
        try:
            fcntl.flock(f, fcntl.LOCK_EX | fcntl.LOCK_NB)
            break
        except BlockingIOError:
            if time.time() - t0 > espera_aviso:
                t0 = time.time()
            time.sleep(2)
    try:
        yield
    finally:
        try:
            fcntl.flock(f, fcntl.LOCK_UN)
            f.close()
        except Exception:
            pass


@contextlib.contextmanager
def cerrojo(nombre, espera_aviso=60):
    """Punto único de entrada. El cerrojo «pesado» (tsc/vitest) es un directorio con
    `dueno` compartido con tsc-turno.sh; el resto sigue siendo un flock de archivo."""
    if nombre == "pesado":
        with cerrojo_pesado():
            yield
    else:
        with _cerrojo_flock(nombre, espera_aviso=espera_aviso):
            yield


# ── eventos (supervisor) ────────────────────────────────────────────────────
# Cada evento lleva una CATEGORÍA gruesa además de su tipo fino, para que Genesis pueda agruparlos: escritura, verificación, revisión, integración, supervisión,
# proveedor, ola. Lo pidió Maggasukha: «cada proceso debe ser etiquetado por tipo».
CATEGORIA_DE = {
    "inicio": "escritura",
    "aviso": "escritura",
    "sin_cambios": "escritura",
    "no_aplica": "escritura",
    "reenrutado": "escritura",
    "estancado": "supervision",
    "latido": "supervision",
    "proveedor": "proveedor",
    "proveedor_caido": "proveedor",
    "proveedor_recuperado": "proveedor",
    "verificando": "verificacion",
    "verificado": "verificacion",
    "verificacion_fallida": "verificacion",
    "bloqueante": "revision",
    "commit": "integracion",
    "conflicto": "integracion",
    "reintento": "integracion",
    "fallo": "integracion",
    "arranque": "ola",
    "cola_terminada": "ola",
    "informe": "ola",
    "paso": "paso",
    "reasignado": "supervision",
    "reasignada": "supervision",
    "esperando_aprobacion": "aprobacion",
    "aprobacion": "aprobacion",
    "rechazada": "aprobacion",
    "pendiente_aprobacion": "aprobacion",
}
PASOS_DIR = os.path.join(OLAS, "pasos")


def paso(tid, nombre, **datos):
    """Registro de los datos importantes de CADA paso de una tarea, en olas/pasos/<id>.jsonl:
    qué modelo escribió y cuánto tardó, cuántos errores de tsc había antes y después de la
    reparación, si pasaron los tests, quién revisó y qué dijo, con qué sha se integró."""
    fila = {"t": ahora(), "tarea": tid, "paso": nombre, **datos}
    try:
        os.makedirs(PASOS_DIR, exist_ok=True)
        with open(os.path.join(PASOS_DIR, tid + ".jsonl"), "a", encoding="utf-8") as f:
            f.write(json.dumps(fila, ensure_ascii=False) + "\n")
    except Exception:
        pass
    evento(
        "paso",
        tid,
        "%s · %s"
        % (nombre, ", ".join("%s=%s" % (k, str(v)[:40]) for k, v in datos.items())),
        datos,
    )


def _cadena_padres():
    """Nombres y líneas de comando de los procesos padre (hasta 6 niveles), sin lanzar nunca."""
    salida = []
    pid = os.getppid()
    for _ in range(6):
        if pid <= 1:
            break
        try:
            r = subprocess.run(
                ["ps", "-o", "ppid=,command=", "-p", str(pid)],
                capture_output=True,
                text=True,
                timeout=3,
            )
            linea = r.stdout.strip()
            if not linea:
                break
            ppid, cmd = linea.split(None, 1) if " " in linea else (linea, "")
            salida.append(cmd)
            pid = int(ppid)
        except Exception:
            break
    return salida


def _manejador_senal(signum, frame):
    """Manejador de SIGTERM/SIGINT: escribe evento 'terminado_por_senal' y sale.

    Registra el PID, la señal recibida y el árbol de procesos (ps -eo pid,ppid,etime,args)
    con claves tachadas antes de terminar.
    """
    nombre_senal = signal.Signals(signum).name if hasattr(signal, "Signals") else str(signum)
    pid = os.getpid()

    # Obtener árbol de procesos completo
    arbol_ps = ""
    try:
        r = subprocess.run(
            ["ps", "-eo", "pid,ppid,etime,args"],
            capture_output=True,
            text=True,
            timeout=5,
        )
        arbol_ps = r.stdout
    except Exception:
        arbol_ps = "no se pudo obtener"

    # Tachar claves del árbol (valores de variables *_KEY del entorno)
    try:
        valores = []
        for k, v in ENV.items():
            if k.endswith("_KEY") and v and len(v) >= 8:
                valores.append(v.encode())
        for k, v in os.environ.items():
            if k.endswith("_KEY") and v and len(v) >= 8:
                valores.append(v.encode())
        arbol_bytes = arbol_ps.encode()
        for val in valores:
            arbol_bytes = arbol_bytes.replace(val, b"***")
        arbol_ps = arbol_bytes.decode(errors="replace")
    except Exception:
        pass

    # Escribir evento directamente (evitar llamadas bloqueantes de evento())
    try:
        fila = {
            "t": ahora(),
            "quien": "enjambre",
            "tipo": "terminado_por_senal",
            "tarea": "",
            "texto": "Orquestador terminado por %s (PID %d)" % (nombre_senal, pid),
            "categoria": "fallo",
            "donde": os.environ.get("STARSEED_DONDE", "nube"),
            "datos": {
                "pid": pid,
                "senal": nombre_senal,
                "arbol_procesos": arbol_ps,
            },
        }
        with open(EVENTOS, "a", encoding="utf-8") as f:
            f.write(json.dumps(fila, ensure_ascii=False) + "\n")
    except Exception:
        pass

    FIN.set()
    sys.exit(128 + signum)


def _registrar_manejadores_senal():
    """Registra manejadores para SIGTERM y SIGINT."""
    try:
        signal.signal(signal.SIGTERM, _manejador_senal)
        signal.signal(signal.SIGINT, _manejador_senal)
        print(f"[enjambre] Manejadores de señal registrados (PID={os.getpid()})", flush=True)
    except Exception as e:
        print(f"[enjambre] Error registrando manejadores: {e}", flush=True)


def medio_de_lanzamiento():
    """DESDE DÓNDE se están usando las APIs: quién lanzó este orquestador. Lo pidió Maggasukha:
    «cada agente debe decir su servidor de desarrollo: hermes, claude, la terminal…».
    Orden: STARSEED_MEDIO explícito (mando, lanzador, cron…) → cadena de procesos padre →
    variables del entorno de cada medio → «terminal» si hay una consola humana."""
    explicito = (os.environ.get("STARSEED_MEDIO") or "").strip()
    if explicito:
        return explicito[:32]
    if os.environ.get("CLAUDECODE") or os.environ.get("CLAUDE_CODE_ENTRYPOINT"):
        return "claude"
    # Solo el EJECUTABLE de cada padre (primera palabra), no la línea entera: una orden de
    # Claude que mencione «hermes» en su texto no convierte el lanzamiento en «hermes».
    ejecutables = [c.split()[0].lower() if c.split() else "" for c in _cadena_padres()]
    if any("hermes" in e or e.endswith("/hermes") for e in ejecutables) or any(
        "hermes_cli" in c or "hermes-agent" in c for c in _cadena_padres()
    ):
        return "hermes"
    if any(e.endswith("/claude") or e == "claude" for e in ejecutables):
        return "claude"
    if any("opencode" in e for e in ejecutables):
        return "opencode"
    if os.environ.get("STARSEED_DONDE", "") == "nube":
        return "claude"  # el contenedor de Cowork solo lo pilota Claude
    if any(
        e.endswith("/cron") or e == "cron" or e == "launchd" or e.endswith("/launchd")
        for e in ejecutables
    ):
        return "cron"
    if (
        os.environ.get("TERM_PROGRAM")
        or os.environ.get("SSH_TTY")
        or sys.stdin.isatty()
    ):
        return "terminal"
    return "desconocido"


MEDIO = medio_de_lanzamiento()

IMPORTANTES = {
    "fallo",
    "conflicto",
    "bloqueante",
    "verificado",
    "verificacion_fallida",
    "cola_terminada",
    "esperando_aprobacion",
    "arranque",
    "reintento",
    "proveedor_caido",
    "proveedor_recuperado",
    "estancado",
}

# (SB1004B) Eventos remotos al bus de Supabase (`relevo_eventos`): solo los
# importantes (y los adicionales del contrato) van al bus; `latido` como mucho
# cada 10 min; `STARSEED_EVENTOS_REMOTOS=todos` restaura el comportamiento
# anterior (todo va). Ver `test_evento_remoto.py` y memoria del área.
LATIDO_REMOTO_S = 600
#: Lo IMPORTANTE va al bus salvo `estancado` (frecuente y local: así lo fija el contrato
#: y su prueba), más los cambios de estado de una tarea.
TIPOS_BUS = (set(IMPORTANTES) - {"estancado"}) | {
    "commit", "rechazada", "inicio", "aprobacion", "detenida", "no_aplica",
}


def debe_ir_al_bus(tipo, ahora, ultimo_latido_remoto):
    """PURA: ¿este evento debe ir al bus remoto (`relevo_eventos`) y a Hermes?

    - `STARSEED_EVENTOS_REMOTOS=todos` en el entorno → todo va (comportamiento
      anterior; escrito en el comentario).
    - `tipos` de `TIPOS_BUS` → sí; `latido` solo si pasaron >= 600 s desde el
      último latido remoto; todo lo demás (`paso`, `aviso`, `estancado`,
      `reenrutado`, `reasignado`, `sin_cambios`, `verificando`…) queda local.
    """
    if os.environ.get("STARSEED_EVENTOS_REMOTOS", "").strip().lower() == "todos":
        return True
    if tipo == "latido":
        try:
            def _a_float(ts):
                if isinstance(ts, (int, float)):
                    return float(ts)
                if isinstance(ts, str) and len(ts) >= 19:
                    return time.mktime(time.strptime(ts[:19], "%Y-%m-%d %H:%M:%S"))
                return float(ts)
            return (_a_float(ahora) - _a_float(ultimo_latido_remoto)) >= LATIDO_REMOTO_S
        except (TypeError, ValueError, Exception):
            return False
    return tipo in TIPOS_BUS


ULTIMO_LATIDO_REMOTO = 0.0

#: (PDA1011) Tipos que el bus NO replica desde la puerta de datos (servicios/puerta-datos/src/bus.mjs
#: SILENCIOSOS): los lee Genesis de la otra máquina directamente en Supabase, así que siguen yendo allí.
TIPOS_SOLO_SUPABASE = {"latido", "tunel", "mg_latido", "mg_foto", "mg_colas"}
_PUERTA_BUS = []


def _puerta_bus():
    """(PDA1011) Cliente de la puerta de datos del A1 (ficha `enjambre`) o None.

    Interruptor: `STARSEED_BUS_PUERTA=apagada` → todo a Supabase como antes. Sin `PUERTA_DATOS_URL` o
    sin `PUERTA_DATOS_FICHA_ENJAMBRE` (entorno o ~/.starseed/env) equivale a apagada."""
    if os.environ.get("STARSEED_BUS_PUERTA", "auto").strip().lower() in ("apagada", "off", "0", "no"):
        return None
    if not _PUERTA_BUS:
        p = None
        try:
            for d in (os.path.join(ROOT, "scripts", "puente"), DIRECTORIO_ENJAMBRE):
                if os.path.exists(os.path.join(d, "puerta_datos_cliente.py")) and d not in sys.path:
                    sys.path.append(d)
            from puerta_datos_cliente import Puerta
            p = Puerta.desde_entorno(rol="enjambre")
            p = p if p.configurada() else None
        except Exception:
            p = None
        _PUERTA_BUS.append(p)
    return _PUERTA_BUS[0]


def publicar_en_bus(cuerpo):
    """Un evento al bus: por la puerta de datos si está (Supabase lo recibe por lotes, ≤ 5 min) y,
    si no responde, directo a Supabase como siempre. Nunca lanza. → "puerta" · "supabase" · "fallo"."""
    p = _puerta_bus() if cuerpo.get("tipo") not in TIPOS_SOLO_SUPABASE else None
    if p is not None:
        try:
            r = p.publicar_evento(cuerpo.get("quien") or "enjambre", cuerpo.get("tipo"), cuerpo.get("texto") or "",
                                  tarea=cuerpo.get("tarea"), datos=cuerpo.get("datos"),
                                  respaldo=lambda _ev: _publicar_supabase(cuerpo))
            if r.get("via") in ("puerta", "supabase") and not r.get("error"):
                return r["via"]
        except Exception:
            pass
    try:
        _publicar_supabase(cuerpo)
        return "supabase"
    except Exception:
        return "fallo"


def _publicar_supabase(cuerpo):
    req = urllib.request.Request(
        SUPABASE_URL + "/rest/v1/relevo_eventos",
        data=json.dumps(cuerpo, ensure_ascii=False).encode(),
        method="POST",
        headers={
            "apikey": ANON,
            "Authorization": "Bearer " + ANON,
            "Content-Type": "application/json",
            "Prefer": "return=minimal",
        },
    )
    urllib.request.urlopen(req, timeout=10).read()
    return True


def evento(tipo, tarea, texto, datos=None):
    fila = {
        "t": ahora(),
        "quien": "enjambre",
        "tipo": tipo,
        "tarea": tarea,
        "texto": texto[:1500],
        "categoria": CATEGORIA_DE.get(tipo, "otro"),
        "donde": os.environ.get("STARSEED_DONDE", "nube"),
    }
    try:
        with open(EVENTOS, "a", encoding="utf-8") as f:
            f.write(json.dumps(fila, ensure_ascii=False) + "\n")
    except Exception:
        pass
    print(
        "[%s] %s %s · %s" % (fila["t"][11:], tipo, tarea or "-", texto[:160]),
        flush=True,
    )
    global ULTIMO_LATIDO_REMOTO
    # (revisión del supervisor) Se compara en segundos de reloj: `fila["t"]` es un texto
    # «AAAA-MM-DD HH:MM:SS» y `float()` sobre él fallaba siempre, así que el último latido
    # remoto se quedaba en 0 y TODOS los latidos seguían yendo a Supabase.
    _ahora_s = time.time()
    va_al_bus = debe_ir_al_bus(tipo, _ahora_s, ULTIMO_LATIDO_REMOTO)
    if va_al_bus and tipo == "latido":
        ULTIMO_LATIDO_REMOTO = _ahora_s
    if ANON and va_al_bus:
        # La tabla no tiene columna de categoría: va dentro de `datos` para no migrar nada.
        # (PDA1011) Por la puerta de datos del A1 si está; si no, a Supabase como siempre.
        publicar_en_bus(
            {
                "t": fila["t"],
                "quien": fila["quien"],
                "tipo": tipo,
                "tarea": tarea,
                "texto": fila["texto"],
                "datos": {
                    **(datos or {}),
                    "categoria": fila["categoria"],
                    "donde": fila["donde"],
                    "medio": MEDIO,
                },
            }
        )
    # (revisión del supervisor) Hermes/Telegram solo para lo IMPORTANTE, como antes: con
    # `va_al_bus` le llegarían también cada commit, inicio, aprobación y un latido cada 10 min.
    if va_al_bus and tipo in IMPORTANTES:
        try:
            subprocess.run(
                [
                    HERMES,
                    "send",
                    "-q",
                    "StarSeed enjambre · %s %s: %s" % (tipo, tarea or "", texto[:300]),
                ],
                timeout=40,
                capture_output=True,
            )
        except Exception:
            pass


def relevo_nota(texto):
    try:
        subprocess.run(
            [RELEVO, "nota", "--de", "enjambre", texto[:900]],
            timeout=30,
            capture_output=True,
        )
    except Exception:
        pass


# ── estado / progreso ───────────────────────────────────────────────────────
def _leer_prog_del_disco(intentos=8, pausa_s=0.25):
    """(SUP0111N) progreso.json del disco, {} si aún no existe, o None si no se pudo leer ENTERO:
    otros procesos lo escriben sin os.replace y una lectura a mitad de escritura no es JSON."""
    for i in range(max(1, intentos)):
        try:
            with open(PROG_JSON, encoding="utf-8") as f:
                datos = json.load(f)
            return datos if isinstance(datos, dict) else None
        except FileNotFoundError:
            return {}
        except Exception:
            if i + 1 < intentos:
                time.sleep(pausa_s)
    return None


def _escribir_atomico(ruta, texto):
    """(SUP0111N) Escribe a un temporal y lo pone con os.replace: quien lea nunca ve medio archivo."""
    tmp = "%s.tmp-%d-%d" % (ruta, os.getpid(), threading.get_ident())
    with open(tmp, "w", encoding="utf-8") as f:
        f.write(texto)
    os.replace(tmp, ruta)


def cargar_prog():
    datos = _leer_prog_del_disco()
    if not isinstance(datos, dict):
        return {}
    # Si algún valor no es dict, retornar {} y anotar
    if any(not isinstance(v, dict) for v in datos.values()):
        _anotar_entradas_no_dict(datos)
        return {}
    _anotar_entradas_no_dict(datos)
    return datos


MIAS = set()  # tareas que ESTE orquestador gobierna (las de su cola/--solo)


def _anotar_entradas_no_dict(prog):
    """Marca una sola vez en el registro si hay entradas no-dict en prog."""
    if not isinstance(prog, dict):
        return
    no_dict = [tid for tid, val in prog.items() if not isinstance(val, dict)]
    if no_dict and not getattr(_anotar_entradas_no_dict, "_ya_anotado", False):
        _anotar_entradas_no_dict._ya_anotado = True
        try:
            with open(PROG_JSON, encoding="utf-8") as f:
                disco = json.load(f)
            if isinstance(disco, dict):
                lineas = []
                for tid in no_dict:
                    val = disco.get(tid, "")
                    if not isinstance(val, dict):
                        lineas.append(f"- Tarea {tid}: entrada no-detectable (tipo {type(val).__name__})")
                if lineas:
                    md_path = PROG_MD.replace(".md", ".extra.md")
                    with open(md_path, "a", encoding="utf-8") as f:
                        f.write("\n## Entradas no-dict detectadas en progreso.json\n")
                        for l in lineas:
                            f.write(l + "\n")
        except Exception:
            pass


def guardar_prog(prog):
    with LOCK_ESTADO, cerrojo("progreso"):
        # Otra ola puede haber escrito mientras tanto: se funde en vez de pisar. Y de las tareas
        # que NO son de este orquestador manda SIEMPRE el disco: el 2026-09-04 un orquestador
        # viejo pisaba una y otra vez el «commit» de VZ2 con su «fallo» en memoria.
        # (SUP0111N, 2026-11-01) Sin el disco ENTERO no se escribe: una lectura a medias caía en
        # `except: pass` y se volcaba la copia de memoria encima de lo que otros habían escrito
        # (RTESP1011Bb volvió a «bloqueada» tras marcarse «sustituida»); la memoria se guarda en
        # el próximo guardado que lea bien. Si la fusión no cambia nada, no se reescribe: el 01-11
        # este orquestador volcaba 1,2 MB cada 3-6 s (220 «soltar» de tareas ajenas, donde manda el
        # disco) y Drive subía cada versión. Y se escribe con os.replace, nunca a medias.
        disco = _leer_prog_del_disco()
        if disco is None:
            print("[%s] progreso.json no se pudo leer entero: no lo piso con la copia de memoria"
                  % ahora()[11:19], flush=True)
            return False
        fundido = fusionar_progreso(prog, disco, MIAS, globals().get("SOLTADAS") or ())
        prog.clear()
        prog.update(fundido)
        if fundido == disco:
            return False
        # Filtrar entradas no-dict antes de escribir (no deben aparecer en el reporte)
        prog_filtrado = {tid: val for tid, val in prog.items() if isinstance(val, dict)}
        _escribir_atomico(PROG_JSON, json.dumps(prog_filtrado, ensure_ascii=False, indent=1))
        lines = [
            "# Progreso de las olas (enjambre gratuito)",
            "",
            "Actualizado: " + ahora()[:16],
            "",
        ]
        for tid, t in prog_filtrado.items():
            lines.append(
                "- **%s** · %s · %s · %ss · %s"
                % (
                    tid,
                    t.get("estado"),
                    t.get("modelo", ""),
                    t.get("segundos", 0),
                    t.get("nota", ""),
                )
            )
        _escribir_atomico(PROG_MD, "\n".join(lines) + "\n")
        return True


PROG = cargar_prog()

# Estados que nunca puede deshacer una corrida vieja. Si Genesis o un IDE ya
# registró una integración/rechazo mientras este proceso conservaba una copia
# anterior en memoria, la verdad persistida manda (2026-09-10 · Puente).
PROGRESO_IRREVERSIBLE = {"commit", "bloqueante", "sustituida", "rechazada"}

#: (PRM1119B-d3) Un rechazo MECÁNICO de las puertas no es una decisión de la dirección: el
#: revisor lo reescribe como «tarea:alcance». La misma regla que usa el revisor se aplica aquí
#: para que una reapertura no se pierda al fundir progresos ni se aparte como «ya cerró otra ola».
_RECHAZO_MECANICO = re.compile(r"no toc[óo]\s+NINGUNO|rechazo mecánico de las puertas", re.I)


def es_rechazo_mecanico(valor):
    """¿Es esta entrada de progreso un rechazo mecánico (no tocó archivos), no una decisión? PURA."""
    if not isinstance(valor, dict) or valor.get("estado") != "rechazada":
        return False
    return bool(_RECHAZO_MECANICO.search(str(valor.get("nota") or "")))


#: (1106) Cerradas sin código que integrar: descartada, o «no aplica» (su propósito ya estaba en main).
CERRADAS_SIN_CODIGO = frozenset({"descartada", "no_aplica", "no-aplica"})

_CERRADAS_DISCO = {"t": 0.0, "ids": frozenset()}


def _leer_estado_disco(tid):
    try:
        with open(PROG_JSON, encoding="utf-8") as f:
            return str((json.load(f).get(tid) or {}).get("estado") or "")
    except Exception:
        return ""


def cerradas_en_disco(cada_s=30, ruta=None):
    """Ids que `progreso.json` da por cerrados para siempre (integrada, sustituida…).

    (2026-10-06) Una tanda arrancada a las 18:10 volvió a escribir a las 22:55 LC1007A, que
    la nube ya había integrado a las 21:55: la copia en memoria no se entera de lo que
    cierran otros (traer_nube, Genesis, la dirección). Se relee el disco como mucho cada
    `cada_s` segundos. Nunca lanza."""
    ahora_ = time.time()
    if ahora_ - _CERRADAS_DISCO["t"] >= cada_s:
        _CERRADAS_DISCO["t"] = ahora_
        try:
            with open(ruta or PROG_JSON, encoding="utf-8") as f:
                disco = json.load(f)
            if isinstance(disco, dict):
                _CERRADAS_DISCO["ids"] = frozenset(
                    k
                    for k, v in disco.items()
                    if isinstance(v, dict)
                    # (SUP1207A) Un análisis en «informe» también está hecho: el 07-12 la tanda llevaba 545 que
                    # otra corrida ya había entregado.
                    and v.get("estado") in (PROGRESO_IRREVERSIBLE | CERRADAS_SIN_CODIGO | {"informe"})
                    and not es_rechazo_mecanico(v)
                )
        except Exception:
            pass
    return _CERRADAS_DISCO["ids"]


def _recien_soltada(en_memoria, en_disco):
    """PURA (SUP1219B): ¿la acaba de soltar ESTE orquestador y el disco aún tiene su propio «en_curso» de antes?

    Sin esto, la marca «reasignada» no llegaba nunca al disco: «en memoria reasignada → manda el disco» devolvía la
    tarea al «en_curso» que este mismo proceso escribió al empezarla, y se quedaba así para siempre, sin nadie
    (19-12: nueve tareas, hasta 6 h). Si la lleva ya otro medio, su «en_curso» es más nuevo y manda el disco."""
    return (en_disco.get("estado") == "en_curso"
            and str(en_memoria.get("t") or "") > str(en_disco.get("t") or ""))


def fusionar_progreso(memoria, disco, propias, soltadas=()):
    """Funde dos fotos sin permitir que una tarea cerrada vuelva a `en_curso`.

    (2026-10-23) Una tarea propia que en memoria está `reasignada` la lleva OTRO medio: este
    orquestador no la trabaja, así que lo que dice el disco es más nuevo. Sin esto, AV1011F y
    SP092936 (prestadas al carril de Claude en la nube cuando entraron en la tanda) volvían a
    «reasignada» en cada guardado aunque el carril ya las hubiera devuelto a `pendiente`, y
    traer_nube no traía sus ramas («la tarea está reasignada ahora mismo»).

    `soltadas` (SUP1219J): las que este proceso soltó a otro medio. Tras la primera fusión su copia en memoria puede
    volver a decir `pendiente` (era lo que había en el disco al soltarla), pero ya no son suyas: manda el disco. Sin
    esto borraba una y otra vez la marca del préstamo de Cloudroom."""
    salida = dict(memoria)
    for tid, valor in disco.items():
        if not isinstance(valor, dict):
            continue
        estado = valor.get("estado") if isinstance(valor, dict) else ""
        en_memoria = salida.get(tid)
        prestada = (isinstance(en_memoria, dict)
                    and (en_memoria.get("estado") == "reasignada" or tid in (soltadas or ()))
                    and not _recien_soltada(en_memoria, valor))
        # (AF26FCCD1 + RST06c) Un rechazo mecánico no es irreversible en una tarea MÍA: si no,
        # `guardar_prog` revertía a «rechazada» el «pendiente» de la reapertura. En una ajena
        # manda el disco, como siempre: otro medio la cerró y este orquestador no la reabre.
        reapertura_propia = tid in (propias or ()) and es_rechazo_mecanico(valor)
        cerrada = (
            estado in (PROGRESO_IRREVERSIBLE | CERRADAS_SIN_CODIGO)
            and not reapertura_propia
        )
        if (
            tid not in salida
            or (propias and tid not in propias)
            or cerrada
            or prestada
        ):
            salida[tid] = valor
    # Anotar si el disco tenía entradas no-dict
    _anotar_entradas_no_dict(disco)
    return salida


def set_estado(tid, **kw):
    if "t" not in kw:
        kw["t"] = time.strftime("%Y-%m-%d %H:%M:%S")
    with LOCK_ESTADO:
        PROG.setdefault(tid, {}).update(kw)
        guardar_prog(PROG)


# ── revisión cruzada por otro proveedor ─────────────────────────────────────
# (2026-09-29) Proveedores que aceptan «respuesta en JSON» (response_format / responseMimeType).
# Si alguno lo rechaza con 400/422, se aprende al vuelo y no se le vuelve a pedir.
MODO_JSON = {"groq", "openrouter", "gemini", "nim"}
_SIN_MODO_JSON = set()


def _peticion_antigravity(modelo, prompt, max_tokens, modo_json, timeout):
    """Llama a Antigravity CLI (`agy`) para generar texto.
    
    Usa: `agy -p <prompt> --model <modelo> --mode plan --sandbox --output-format json`
    en carpeta temporal vacía. Extrae el texto del campo `response` del JSON de salida.
    
    Devuelve (texto, agota, motivo) compatible con _peticion.
    """
    import tempfile
    import subprocess
    import json as _json
    import os
    
    # Obtener el modelo sin prefijo agy/ o antigravity/
    modelo_agy = modelo
    if modelo_agy.startswith("antigravity/"):
        modelo_agy = modelo_agy.split("/", 1)[1]
    elif modelo_agy.startswith("agy/"):
        modelo_agy = modelo_agy.split("/", 1)[1]
    
    # Verificar que agy está disponible
    if _escritor_agy is None or not _escritor_agy.agy_disponible():
        raise RuntimeError("Antigravity no disponible: agy no instalado o sin sesión de Google")
    
    # Verificar cupo via antigravity_flota y escritor_agy
    try:
        import antigravity_flota as _agy_flota
        if _agy_flota.en_reserva(modelo_agy):
            raise RuntimeError(f"Antigravity modelo {modelo_agy} en reserva (cuota)")
    except ImportError:
        pass  # Si no se puede importar, seguimos
    except RuntimeError:
        raise
    except Exception:
        pass
    
    # Verificar cupo via escritor_agy (pausado por cuota)
    try:
        if _escritor_agy.modelo_pausado(modelo_agy):
            raise RuntimeError(f"Antigravity modelo {modelo_agy} pausado por cuota")
    except RuntimeError:
        raise
    except Exception:
        pass
    
    with tempfile.TemporaryDirectory() as tmpdir:
        cmd = [
            _escritor_agy.shutil.which("agy") or os.path.expanduser("~/.local/bin/agy"),
            "-p", prompt,
            "--model", modelo_agy,
            "--mode", "plan",
            "--sandbox",
            "--output-format", "json",
            "--print-timeout", f"{timeout}s",
        ]
        try:
            result = subprocess.run(
                cmd,
                cwd=tmpdir,
                capture_output=True,
                text=True,
                timeout=timeout,
                stdin=subprocess.DEVNULL,
                env={**os.environ, "STARSEED_IDE": "enjambre"},
            )
        except subprocess.TimeoutExpired:
            return "", True, "tiempo"
        except Exception as e:
            raise RuntimeError(f"Error ejecutando agy: {e}")
    
    if result.returncode != 0:
        stderr = (result.stderr or "").lower()
        stdout = (result.stdout or "").lower()
        salida = stderr + stdout
        # Detectar cuota
        if any(p in salida for p in ("quota", "cuota", "rate limit", "429", "402", "resource exhausted", "too many requests", "insufficient", "limit exceeded", "daily limit")):
            # Pausar modelo en escritor_agy
            try:
                _escritor_agy.pausar_modelo_por_cuota(modelo_agy)
            except Exception:
                pass
            return "", True, "cuota"
        raise RuntimeError(f"agy falló (rc={result.returncode}): {result.stderr[:200]}")
    
    # Parsear salida JSON
    try:
        datos = _json.loads(result.stdout.strip())
        texto = datos.get("response") or datos.get("result") or datos.get("text") or datos.get("output") or datos.get("content") or datos.get("message") or ""
        if isinstance(texto, dict):
            for k in ("content", "text", "output"):
                if isinstance(texto.get(k), str) and texto[k].strip():
                    texto = texto[k]
                    break
        if not texto:
            raise RuntimeError("Respuesta vacía de agy")
        # Registrar uso exitoso
        try:
            uso = datos.get("usage") or {}
            tokens_in = int(uso.get("input_tokens", uso.get("prompt_tokens", 0)))
            tokens_out = int(uso.get("output_tokens", uso.get("completion_tokens", 0)))
            _escritor_agy.registrar_uso(modelo_agy, tokens_in, tokens_out)
        except Exception:
            pass
        return texto, False, ""
    except _json.JSONDecodeError:
        # Si no es JSON, devolver stdout como texto
        texto = (result.stdout or "").strip()
        if not texto:
            raise RuntimeError("Respuesta vacía de agy")
        return texto, False, ""


def _peticion_codex(modelo, prompt, max_tokens, modo_json, timeout):
    """Llama a Codex CLI (`codex exec`) para generar texto.
    
    Usa: `codex exec -s read-only --ephemeral --skip-git-repo-check -C <vacía> -o <archivo>`
    El prompt se pasa por stdin.
    
    Devuelve (texto, agota, motivo) compatible con _peticion.
    """
    import tempfile
    import subprocess
    import os
    import shutil
    
    # Obtener el modelo sin prefijo codex/
    modelo_codex = modelo
    if modelo_codex.startswith("codex/"):
        modelo_codex = modelo_codex.split("/", 1)[1]
    
    # Verificar que codex está disponible y tiene cupo
    if not codex_disponible():
        raise RuntimeError("Codex no disponible: sin binario, sin sesión ChatGPT o cupo agotado")
    
    # Usar modelo vigente según cupo_codex
    try:
        modelo_vigente = _cupo_codex.modelo_vigente(modelo_codex)
    except Exception:
        modelo_vigente = modelo_codex
    
    codex_bin = shutil.which("codex") or os.path.expanduser("~/.local/bin/codex")
    if not os.path.exists(codex_bin):
        raise RuntimeError("Codex no encontrado en PATH")
    
    with tempfile.TemporaryDirectory() as tmpdir:
        output_file = os.path.join(tmpdir, "output.txt")
        cmd = [
            codex_bin,
            "exec",
            "-m", modelo_vigente,
            "-s", "read-only",
            "--ephemeral",
            "--skip-git-repo-check",
            "-C", tmpdir,
            "-o", output_file,
        ]
        try:
            result = subprocess.run(
                cmd,
                input=prompt,
                cwd=tmpdir,
                capture_output=True,
                text=True,
                timeout=timeout,
                env={**os.environ, "STARSEED_IDE": "enjambre"},
            )
        except subprocess.TimeoutExpired:
            return "", True, "tiempo"
        except Exception as e:
            raise RuntimeError(f"Error ejecutando codex: {e}")
    
    if result.returncode != 0:
        stderr = (result.stderr or "").lower()
        stdout = (result.stdout or "").lower()
        salida = stderr + stdout
        # Detectar cuota
        if any(p in salida for p in ("usage limit", "rate limit exceeded", "quota exceeded", "upgrade to pro", "insufficient_quota")):
            try:
                _cupo_codex.anotar(motivo=salida[:160])
            except Exception:
                pass
            return "", True, "cuota"
        # Detectar modelo no soportado
        if any(p in salida for p in ("not supported when using codex with a chatgpt account", "model_not_found")):
            return "", True, "sin_modelo"
        raise RuntimeError(f"codex falló (rc={result.returncode}): {result.stderr[:200]}")
    
    # Leer archivo de salida
    try:
        with open(output_file, encoding="utf-8") as f:
            texto = f.read().strip()
    except Exception:
        # Fallback a stdout
        texto = (result.stdout or "").strip()
    
    if not texto:
        raise RuntimeError("Respuesta vacía de codex")
    
    return texto, False, ""


def llamar_llm(
    proveedor, modelo, prompt, timeout=120, max_tokens=2500, json_mode=False
):
    """Una llamada de chat con ROTACIÓN DE CLAVE integrada (2026-09-07, Ola 271, P9B):

    la clave sale de la capa por medio (`clave_activa`); ante HTTP 402, contenido que sea
    aviso de cuota o el tercer 429 de la misma huella en 10 min se agota ESA clave
    (`agotar_clave`) y se reintenta UNA sola vez con la siguiente; solo cuando no queda
    ninguna, `agotar_clave` marca el proveedor entero como sin cupo. Los proveedores sin
    capa de claves (pasarelas, llm7 sin token) siguen el camino heredado de `ENV.get`.
    Los valores de clave jamás se escriben: solo nombres de variable y medios.

    `max_tokens` (2026-09-29): la síntesis de un sueño profundo devuelve un JSON de hasta
    diez hallazgos con propuesta y no cabe en 2500; los revisores siguen con 2500.
    `json_mode` (2026-09-29): pide la respuesta en JSON a quien sabe darla (MODO_JSON)."""
    max_tokens = max(256, min(8000, int(max_tokens or 2500)))
    modo_json = [
        bool(json_mode) and proveedor in MODO_JSON and proveedor not in _SIN_MODO_JSON
    ]
    if proveedor not in CUPOS:
        # Un proveedor sin cupo declarado (p. ej. una pasarela que no está en esta máquina)
        # no se llama: sin esto era un KeyError que se contaba como fallo del modelo.
        raise RuntimeError(
            "sin clave %s (sin cupo declarado en esta máquina)" % proveedor
        )
    CUPOS[proveedor].esperar()

    def _peticion(kay):
        """Hace la petición con la clave `kay` (item de clave_activa o None). Devuelve
        (texto, agota, motivo): `agota` dice si el fallo (o el contenido) manda agotar ESTA
        clave, y `motivo` ∈ {"402", "429", "cuota", ""} distingue la RAZÓN para que
        `agotar_clave` aplique las horas justas (2026-09-07, Ola 271, P9D, Tarea 1):
        429 → 1 h; 402 y aviso de cuota → 24 h."""
        key = (kay or {}).get("valor")
        if proveedor == "gemini":
            key = (
                key
                or ENV.get("GEMINI_API_KEY")
                or ENV.get("GOOGLE_API_KEY")
                or ENV.get("NEXT_PUBLIC_GOOGLE_API_KEY")
            )
            if not key:
                raise RuntimeError("sin clave gemini")
            url = (
                "https://generativelanguage.googleapis.com/v1beta/models/%s:generateContent?key=%s"
                % (modelo, key)
            )
            cuerpo = {
                "contents": [{"parts": [{"text": prompt}]}],
                "generationConfig": {
                    "temperature": 0.2,
                    "maxOutputTokens": min(max_tokens, 8000)
                    if max_tokens != 2500
                    else 1200,
                },
            }
            if modo_json[0]:
                cuerpo["generationConfig"]["responseMimeType"] = "application/json"
            req = urllib.request.Request(
                url,
                data=json.dumps(cuerpo).encode(),
                headers={"Content-Type": "application/json"},
            )
            try:
                d = json.loads(urllib.request.urlopen(req, timeout=timeout).read())
            except urllib.error.HTTPError as e:
                # 429/402 de Gemini también alimentan la memoria de cupo; con clave conocida,
                # la huella decide si toca agotarla (3 × 429 en 10 min) o rotarla (402).
                m = str(e or "")
                if kay:
                    hu = kay["huella"]
                    if "402" in m:
                        return "", True, "402"
                    if "429" in m:
                        if _registrar_429_clave(hu):
                            return "", True, "429"
                        marcar_429(proveedor)
                    else:
                        _clasificar_fallo_cupo(proveedor, e)
                else:
                    _clasificar_fallo_cupo(proveedor, e)
                raise
            return (
                "".join(
                    p.get("text", "") for p in d["candidates"][0]["content"]["parts"]
                ),
                False,
                "",
            )
        modelo_real = modelo
        if proveedor == "antigravity":
            return _peticion_antigravity(modelo, prompt, max_tokens, modo_json[0], timeout)
        if proveedor == "codex":
            return _peticion_codex(modelo, prompt, max_tokens, modo_json[0], timeout)
        if proveedor == "xkiro":
            key = key or ENV.get("XKIRO_API_KEY")
            url = "https://api.xkiro.com/v1/chat/completions"
        elif proveedor == "aihubmix":
            key = key or ENV.get("AIHUBMIX_API_KEY")
            url = "https://aihubmix.com/v1/chat/completions"
        elif proveedor == "tokenrouter":
            # OJO: la base buena es .com (la .io exige claves `tr_` y rechaza estas).
            key = key or ENV.get("TOKENROUTER_API_KEY")
            url = "https://api.tokenrouter.com/v1/chat/completions"
        elif proveedor == "openrouter":
            key = key or ENV.get("OPENROUTER_API_KEY")
            url = "https://openrouter.ai/api/v1/chat/completions"
        elif proveedor == "llm7":
            # (2026-09-05, itsfree.ai) LLM7.io: OpenAI-compatible SIN clave, 10 req/min (40 con
            # token LLM7_API_KEY). Revisor de respaldo; sus nombres «claude/gpt-6» son etiquetas
            # de reventa: se usan solo modelos honestos (gpt-oss, deepseek-v4-flash, glm-5.3-flash…).
            key = key or ENV.get("LLM7_API_KEY") or "sin-clave"
            url = "https://api.llm7.io/v1/chat/completions"
            if not key or key == "sin-clave":
                key = "sin-clave"
                if modelo_real not in ("gpt-oss", "minimax-m2.7"):
                    modelo_real = "minimax-m2.7"  # sin token solo sirven estos dos (probado el 2026-09-05)
        elif proveedor == "freetheai":
            # (2026-09-05, github.com/Free-The-Ai/free-ai) Pasarela gratuita OpenAI-compatible, 60+
            # modelos, clave por Discord (/signup + /checkin diario), 10-35 req/min, 250/día.
            key = key or ENV.get("FREETHEAI_API_KEY")
            url = "https://api.freetheai.xyz/v1/chat/completions"
        elif proveedor in PASARELAS:
            key = PASARELAS[proveedor]["key"]
            url = PASARELAS[proveedor]["url"]
        else:
            key = key or ENV.get("NVIDIA_API_KEY") or ENV.get("NVIDIA_SHARED_KEY")
            url = "https://integrate.api.nvidia.com/v1/chat/completions"
        if not key:
            raise RuntimeError("sin clave " + proveedor)
        # 2500 y no 1200: los revisores «pensantes» (glm-5.3, qwen3.7) gastan el presupuesto en razonar
        # y devolvían el contenido vacío (tokenrouter con max_tokens=20 devolvía "" y finish=length).
        # (2026-09-08, Ola 286 · G1) openai/gpt-oss-120b de groq también es de razonamiento: el mismo
        # techo de 2500 (≥ 512) le basta para no devolver contenido recortado.
        cuerpo = {
            "model": modelo_real,
            "messages": [{"role": "user", "content": prompt}],
            "temperature": 0.2,
            "max_tokens": max_tokens,
        }
        # Sin User-Agent propio, el Cloudflare de xKiro devuelve 403 al urllib de Python.
        cabeceras = {
            "Content-Type": "application/json",
            "Authorization": "Bearer " + key,
            "User-Agent": "starseed-enjambre/2 (+starseed-os)",
        }
        # (2026-09-20) En OpenRouter: atribución de app y, para los `:free`, preferencias de
        # enrutamiento (proveedores con herramientas, el más rápido, respaldo, middle-out).
        try:
            import openrouter as _orr

            cabeceras = _orr.cabeceras(url, cabeceras)
            cuerpo = _orr.cuerpo(
                url, cuerpo, con_herramientas=False
            )  # el revisor no usa tools
        except Exception:
            pass
        if modo_json[0]:
            cuerpo["response_format"] = {"type": "json_object"}
        req = urllib.request.Request(
            url, data=json.dumps(cuerpo).encode(), headers=cabeceras
        )
        try:
            d = json.loads(urllib.request.urlopen(req, timeout=timeout).read())
        except Exception as e:
            USO_REAL[proveedor] = (time.time(), False)
            m = str(e or "")
            if kay:
                if "402" in m:
                    return "", True, "402"  # 402: esta clave no paga más
                if "429" in m:
                    if _registrar_429_clave(kay["huella"]):
                        return "", True, "429"  # 3 × 429 en 10 min: clave ahogada
                    marcar_429(proveedor)
                elif any(
                    k in m.lower()
                    for k in (
                        "quota",
                        "cuota",
                        "daily limit",
                        "rate limit exceeded for today",
                    )
                ):
                    return "", True, "cuota"  # límite diario explícito en el error
                else:
                    _clasificar_fallo_cupo(proveedor, e)
            else:
                _clasificar_fallo_cupo(
                    proveedor, e
                )  # 402/cuota → 24 h sin intentarlo; 429 → 10 min de enfriamiento
            raise
        txt = d["choices"][0]["message"]["content"] or ""
        txt = re.sub(r" thinking.*? response", "", txt, flags=re.S).strip()
        return txt, False, ""

    kay = _clave_para(proveedor)
    try:
        txt, agota, motivo = _peticion(kay)
    except urllib.error.HTTPError as e:
        if not (modo_json[0] and getattr(e, "code", 0) in (400, 422)):
            raise
        # No sabe responder en modo JSON: se aprende para futuras tareas y se propaga
        # el fallo para que el Llamador intente el siguiente proveedor.
        # NO se reintenta sin JSON mode (devolvería texto plano que falla validación).
        _SIN_MODO_JSON.add(proveedor)
        raise
    if agota and kay:
        agotar_clave(
            proveedor,
            kay["huella"],
            "llamada: límite de la clave",
            tipo=(motivo or "cuota"),
        )
        kay2 = clave_activa(proveedor)
        if kay2:
            # Reintento ÚNICO con la siguiente clave del mismo proveedor (nunca el valor, solo var/medio).
            evento(
                "reenrutado",
                "",
                "clave %s (%s) agotada → %s (%s)"
                % (kay["var"], kay["medio"], kay2["var"], kay2["medio"]),
            )
            txt, agota2, motivo2 = _peticion(kay2)
            if agota2:
                # La clave de relevo también pide cuota en su misma primera llamada: se
                # agota también y se aborta. Devolver "" aquí cuenta como respuesta válida
                # y el revisor archivaría basura (2026-09-07, Ola 271, P9C).
                agotar_clave(
                    proveedor,
                    kay2["huella"],
                    "relevo también agotado",
                    tipo=(motivo2 or "cuota"),
                )
                USO_REAL[proveedor] = (time.time(), False)
                raise RuntimeError(
                    "sin claves útiles en %s: límite de la clave de relevo (%s)"
                    % (proveedor, kay2["var"])
                )
        else:
            # (2026-09-07, Ola 271, P9C) BUG corregido: agotar_clave ya marcó sin_cupo al
            # agotar la última clave; seguir con txt="" y devolverlo como respuesta válida
            # hacía pasar un fracaso del proveedor por éxito. Ahora se lanza, con el nombre
            # de la variable (jamás el valor) para que quede constancia en el log.
            USO_REAL[proveedor] = (time.time(), False)
            raise RuntimeError(
                "sin claves útiles en %s tras agotar %s (límite de la clave)"
                % (proveedor, kay["var"])
            )
    # Algunos proveedores devuelven 200 con un AVISO DE CUOTA como si fuera la respuesta (aihubmix
    # el 2026-09-04: «accounts that have not been recharged can only try 10 times»). Seis commits
    # se integraron con esa frase archivada como «revisión ok». Eso es un fallo del proveedor.
    if es_aviso_de_cuota(txt):
        USO_REAL[proveedor] = (time.time(), False)
        if kay:
            agotar_clave(
                proveedor, kay["huella"], "contenido: " + txt[:80]
            )  # agota la clave; sin más claves, marca sin cupo ella misma
            kay2 = clave_activa(proveedor)
            if kay2:
                evento(
                    "reenrutado",
                    "",
                    "clave %s (%s) agotada → %s (%s)"
                    % (kay["var"], kay["medio"], kay2["var"], kay2["medio"]),
                )
                txt, _, _ = _peticion(kay2)
                if not es_aviso_de_cuota(txt):
                    USO_REAL[proveedor] = (time.time(), True)
                    return txt
        else:
            marcar_sin_cupo(
                proveedor, txt[:160]
            )  # aviso de cuota en el contenido: 24 h sin intentarlo
        raise RuntimeError("cuota agotada en %s: %s" % (proveedor, txt[:90]))
    USO_REAL[proveedor] = (time.time(), True)
    return txt


AVISOS_CUOTA = (
    "prevent abuse of free resources",
    "have not been recharged",
    "free quota",
    "reached today's free-model token quota",
    "insufficient balance",
    "insufficient_quota",
    "quota exceeded",
    "exceeded your current quota",
    "rate limit exceeded",
    "credits exhausted",
    # (2026-09-14, ola 323) Apinex condiciona su tramo gratuito a un fichaje DIARIO en su web:
    # «Daily check-in required to use free models. Please visit .../airdrop?tab=quests». No es
    # un fallo del modelo ni del prompt: mientras Maggasukha no fiche, TODOS los modelos de apinex
    # contestan lo mismo. Sin reconocerlo como aviso de cuota, la rotación se gastaba tres de
    # sus seis intentos llamando uno por uno a modelos que ya sabíamos que dirían que no.
    "daily check-in required",
    "check in to use free models",
)


def es_aviso_de_cuota(texto):
    """¿El «contenido» es en realidad un aviso de cuota/saldo del proveedor?"""
    t = (texto or "")[:400].lower()
    return len(t) < 400 and any(a in t for a in AVISOS_CUOTA)


def confirmar_bloqueo(tid, titulo, motivo, diff):
    """Tres de tres bloqueos de la Ola 233-234 eran falsos: el revisor no veía un archivo
    hermano, o inventaba una colisión de claves que el índice ya impedía. Antes de parar una
    tarea que YA pasó tsc y vitest, se pide una segunda opinión a OTRO proveedor, centrada en
    el defecto concreto. Si el segundo no lo ve, el bloqueo se degrada a aviso."""
    prompt = (
        "Un primer revisor ha marcado como BLOQUEANTE este cambio de StarSeed OS («%s») por este motivo:\n\n%s\n\n"
        "El commit YA pasó `tsc --noEmit` y `vitest` en la máquina, y el diff que ves es de UN commit: "
        "los archivos que importa y no aparecen aquí ya existen en main, creados por otra tarea de la misma ola.\n\n"
        "Pregunta única: ¿ese defecto concreto existe DE VERDAD en el código mostrado?\n"
        "Responde en la PRIMERA línea solo con SI o NO, y debajo una frase de justificación. "
        "Responde NO si el motivo es no poder ver un archivo, no poder verificar algo, el diff truncado "
        "o una suposición sobre código que no se muestra.\n\n%s"
    ) % (titulo, motivo[:600], diff[:12000])
    candidatos, saltados = (
        candidatos_revision()
    )  # sin caídos, sin cupo agotado ni enfriándose (Ola 261)
    if saltados:
        evento("aviso", tid, "revisores saltados: %s" % ", ".join(saltados))
    for prov, modelo in candidatos:
        try:
            r = llamar_llm(prov, modelo, prompt, timeout=90).strip()
            if not r:
                continue
            _revisor_respondio(prov, modelo)
            primera = r.splitlines()[0].strip().lower()
            return (
                ("%s/%s" % (prov, modelo)),
                r,
                primera.startswith(("si", "sí", "yes")),
            )
        except Exception:
            continue
    return "", "", True  # si nadie contesta, se respeta el bloqueo


try:
    _rp2 = os.path.join(ROOT, "scripts", "puente")
    if _rp2 not in sys.path:
        sys.path.insert(0, _rp2)
    import analisis_aprobacion as _analisis
    import resolucion_automatica as _resol
except Exception:
    _analisis = None
    _resol = None


def _ajustes_del_mando():
    """Los ajustes que Maggasukha toca desde Genesis (~/.starseed/enjambre.json)."""
    try:
        with open(
            os.path.expanduser("~/.starseed/enjambre.json"), encoding="utf-8"
        ) as f:
            d = json.load(f)
        return d if isinstance(d, dict) else {}
    except Exception:
        return {}  # sin archivo, valores por defecto: la resolución va encendida


def _resolver_sola(tid, ficha, wt):
    """¿Aprueban el director y los verificadores esta rama sin molestar a Maggasukha?

    Devuelve True solo si SÍ. Cualquier fallo —módulo ausente, modelo mudo,
    veredicto ilegible— devuelve False, que es «que lo mire Maggasukha»: el camino
    seguro es siempre el de siempre.
    """
    if _resol is None or _analisis is None:
        return False
    ajustes = _ajustes_del_mando()
    if not _resol.encendida(ajustes):
        return False
    if not _resol.verificadores_conformes(ficha):
        accion, motivo = _resol.decidir(
            ajustes, ficha, None, _analisis.puede_aprobar_solo
        )
        evento("aprobacion", tid, _resol.nota(accion, motivo))
        return False
    try:
        _, diff = sh(["git", "diff", "main...HEAD"], cwd=wt, timeout=90)
        salida = revisar(
            tid,
            "ANÁLISIS DE APROBACIÓN · " + str(ficha.get("titulo") or tid),
            _analisis.construir_prompt(ficha, diff or "", ""),
        )
        veredicto = _analisis.leer_veredicto(salida or "")
    except Exception:
        return False
    accion, motivo = _resol.decidir(
        ajustes,
        ficha,
        veredicto,
        _analisis.puede_aprobar_solo,
        _consejero_jev_aprobacion(),
    )
    evento("aprobacion", tid, _resol.nota(accion, motivo))
    return accion == "aprobar"


def _consejero_jev_aprobacion():
    """(2026-09-20) Jev solo VETA la aprobación sola (ver resolucion_automatica.decidir).

    Una decisión tipada de $0,00002 y medio segundo, con la ficha y el veredicto del
    director como estado. Sin clave, sin red o apagado (STARSEED_JEV=0): None, y la
    regla de siempre decide sola."""
    try:
        import jev as _jev

        if not _jev.activo():
            return None

        def consejo(ficha, veredicto):
            estado = {
                "tarea": {
                    k: ficha.get(k)
                    for k in ("id", "titulo", "archivos", "faltan", "revisor")
                    if ficha.get(k) is not None
                },
                "veredicto_del_director": veredicto,
            }
            return _jev.si_no(
                estado,
                "¿Puede integrarse esta tarea en main sin que la revise una persona, "
                "dado el veredicto del director y la conformidad de los verificadores?",
            )

        return consejo
    except Exception:
        return None


def revisar(tid, titulo, diff, impacto="", alcance=""):
    comun = _contexto_agente(
        "revisor", max_chars=900, excluir=("area", "herramientas", "protocolo")
    )
    prompt = (
        (comun + "\n\n" if comun else "")
        + (
            (
                "Eres revisor senior de StarSeed OS (Next.js 15, React 19, TypeScript estricto, Supabase). Revisa este diff de la tarea «%s». "
                "Responde en español, máximo 220 palabras, con: **Riesgos reales** (numerados, solo los que de verdad rompan algo o abran un agujero), "
                "**Probar a mano en localhost** (3-4 pasos concretos) y **Seguimiento:** «no» si se puede fusionar tal cual, o «sí, bloqueante — <qué>» "
                "si NO debe fusionarse sin corregir. Sé exigente pero justo: estilo o nombres no son bloqueantes.\n\n"
                "IMPORTANTE sobre el formato: el diff puede llegar TRUNCADO, ves UN SOLO commit y no el "
                "repositorio entero. Los archivos que este commit importa y no aparecen aquí YA EXISTEN en "
                "main: los creó otra tarea de la misma ola, y el commit no habría llegado a ti sin compilar. "
                "NO marques «bloqueante» por falta de contexto, por no poder confirmar que compila o por pedir el diff completo: "
                "el commit ya pasó tsc y vitest antes de llegarte. Marca «bloqueante» SOLO por un defecto que veas en el código mostrado "
                "y que rompa el comportamiento, la seguridad o los datos. Si tu duda es de contexto, dila como riesgo y pon «Seguimiento: no».\n\n"
                + (
                    "RADIO DE IMPACTO según el grafo del código (GitNexus): %s\nMira con más cuidado los flujos listados: son los que este diff toca.\n\n"
                    % impacto
                    if impacto
                    else ""
                )
                # Puerta de alcance (Ola 259, E2): si la pasada de compleción no bastó, el
                # revisor lo sabe y decide si el enunciado exigía de verdad esos archivos.
                + (
                    "ALCANCE: %s. Si el enunciado exigía esos cambios, marca BLOQUEANTE y di qué falta.\n\n"
                    % alcance
                    if alcance
                    else ""
                )
                + "```diff\n%s\n```"
            )
            % (titulo, diff[:22000])
        )
    )
    t_claude = time.time()
    quien, texto = _revisar_con_claude(tid, prompt, len(diff) > 12000)
    if texto:
        return quien, texto, {"segundos": int(time.time() - t_claude), "intentos": 1}
    # Solo se intentan revisores vivos, con cupo y atemperados; el último que respondió va
    # primero. El 2026-09-06 xkiro (429) y aihubmix (cuota) se intentaban en cada revisión
    # y cada tarea perdía 5-12 minutos antes de llegar a un revisor que respondiera.
    candidatos, saltados = candidatos_revision()
    if saltados:
        evento("aviso", tid, "revisores saltados: %s" % ", ".join(saltados))
    # (2026-09-30) Sin «último que respondió», Jev elige quién revisa primero (zona de duda).
    _ce = _consejo_enjambre()
    if _ce is not None:
        candidatos, _nota_rev = _ce.ordenar_revisores(
            candidatos, _revisor_ultimo_ok(), _consultar_jev(), titulo
        )
        if _nota_rev:
            evento("aviso", tid, _nota_rev)
    intentos = 0
    for prov, modelo in candidatos:
        t_llamada = time.time()
        try:
            # 240 s: los revisores pensantes (glm-5.3 en tokenrouter) tardan más de 2 min con un
            # diff grande y se perdían por «read operation timed out», cayendo hasta Gemini.
            intentos += 1
            txt = llamar_llm(prov, modelo, prompt, timeout=240)
            if txt.strip():
                _revisor_respondio(prov, modelo)
                return (
                    prov + "/" + modelo,
                    txt.strip(),
                    {"segundos": int(time.time() - t_llamada), "intentos": intentos},
                )
        except Exception as e:
            evento("aviso", tid, "revisor %s no disponible: %s" % (prov, str(e)[:120]))
    return "", "", {"segundos": 0, "intentos": intentos}


# ── trabajador ──────────────────────────────────────────────────────────────

# ── paralelismo elástico: tantos agentes como quepan en memoria ─────────────
MEMORIA_MINIMA_MB = int(os.environ.get("STARSEED_MEM_MIN_MB", "200"))


def memoria_libre_mb():
    """Memoria realmente disponible. En Linux la da /proc/meminfo (MemAvailable); en macOS
    hay que sumar páginas libres e inactivas con vm_stat. El enjambre corre en las dos."""
    try:
        with open("/proc/meminfo", encoding="utf-8") as f:
            for linea in f:
                if linea.startswith("MemAvailable:"):
                    return int(int(linea.split()[1]) / 1024)
    except Exception:
        pass
    try:
        salida = subprocess.run(
            ["vm_stat"], capture_output=True, text=True, timeout=10
        ).stdout
        pagina, libres, inactivas = 4096, 0, 0
        for linea in salida.splitlines():
            if "page size of" in linea:
                pagina = int(linea.split("page size of")[1].split("bytes")[0].strip())
            if linea.startswith("Pages free:"):
                libres = int(linea.split(":")[1].strip().rstrip("."))
            if linea.startswith("Pages inactive:"):
                inactivas = int(linea.split(":")[1].strip().rstrip("."))
        return int((libres + inactivas) * pagina / 1048576)
    except Exception:
        return 99999


ESPERA_MEM_S = int(os.environ.get("STARSEED_ESPERA_MEM_S", "300"))


def esperar_memoria(tid, maximo_s=None):
    """No arranca un agente nuevo si la Mac va justa; espera a que se libere."""
    # Antes esperaba hasta 15 minutos: una tarea podía estar un cuarto de hora sin hacer
    # nada por RAM. Ahora espera 5 y arranca igual; el vigilante la corta si no escribe.
    maximo_s = maximo_s or ESPERA_MEM_S
    t0 = time.time()
    avisado = False
    while time.time() - t0 < maximo_s:
        libre = memoria_libre_mb()
        if libre >= MEMORIA_MINIMA_MB:
            return True
        if not avisado:
            evento(
                "aviso",
                tid,
                "esperando memoria (%d MB libres, umbral %d MB)"
                % (libre, MEMORIA_MINIMA_MB),
            )
            avisado = True
        try:
            latir(tid, "esperando-memoria", libre_mb=libre)
        except Exception:
            pass
        time.sleep(20)
    return True  # tras la espera máxima, se arranca igualmente


_ULTIMO_ARRANQUE_OPENCODE = 0.0
_LOCK_ARRANQUE_OPENCODE = threading.Lock()


def opencode(prompt, modelo, cwd, log, timeout=1500, tid=None):
    """Vuelca la salida AL VUELO en el log (con capture_output el archivo solo crecía al
    final, así que era imposible saber si el agente avanzaba). Queda registrado en
    PROCESOS para que el vigilante pueda cortarlo si se queda parado."""
    with SEM_OPENCODE:
        esperar_memoria(tid or os.path.basename(cwd))
        # Al salir de la espera hay que volver a marcar la fase real: si no, el latido
        # se queda diciendo «esperando-memoria» mientras el modelo ya está escribiendo.
        if tid:
            try:
                latir(tid, "escribiendo", modelo=modelo)
            except Exception:
                pass
        desde = os.path.getsize(log) if os.path.exists(log) else 0
        # Dos opencode arrancando en el mismo segundo se pelean por su SQLite («database is
        # locked», 05-09 X1): se escalonan los arranques al menos 4 s.
        global _ULTIMO_ARRANQUE_OPENCODE
        with _LOCK_ARRANQUE_OPENCODE:
            hueco = 4 - (time.time() - _ULTIMO_ARRANQUE_OPENCODE)
            if hueco > 0:
                time.sleep(hueco)
            _ULTIMO_ARRANQUE_OPENCODE = time.time()
        with open(log, "a", encoding="utf-8") as f:
            f.write("\n$ opencode run --model %s · %s\n" % (modelo, ahora()))
            f.flush()
            p = subprocess.Popen(
                _con_tope_de_disco([OPENCODE, "run", prompt, "--model", modelo, "--dir", cwd]),
                cwd=cwd,
                stdout=f,
                stderr=subprocess.STDOUT,
                # (2026-09-07, Ola 271, P9B) la clave ACTIVA del proveedor se
                # pasa al hijo y, si cambió, actualiza «{env:VAR}» de opencode.
                # (2026-11-07, 0711) el agente NO puede empujar a GitHub (ni sus hijos):
                # su worktree comparte referencias con el main vivo y un push saltaría
                # las puertas de la autopublicación. El orquestador (sh()) sí empuja.
                # (DIR1206G) …ni escribir el git GLOBAL de la máquina: lleva una copia suya.
                env=con_git_global_desechable(entorno_sin_push(entorno_papel(entorno_hijo(_sync_opencode_clave(modelo)), "escritor"))),
                # (2026-09-23) Grupo propio: al cortarlo se va con sus hijos (tsserver
                # de ~2 GB incluido) en vez de dejarlos huérfanos. Ver `matar_grupo`.
                start_new_session=True,
            )
        if tid:
            with PROCESOS_LOCK:
                PROCESOS[tid] = p
        # GUA1113A: el vigía corta al agente si el worktree se desboca (ver guardia_disco.py).
        vigia = _vigia_de_disco(cwd, p, tid)
        try:
            rc = p.wait(timeout=timeout)
        except subprocess.TimeoutExpired:
            try:
                matar_grupo(p)
            except Exception:
                pass
            rc = 124
        finally:
            _cerrar_vigia(vigia)
            # Termine como termine, el LSP del motor (tsserver ~2 GB) no le sobrevive.
            recoger_grupo(p)
            if tid:
                with PROCESOS_LOCK:
                    PROCESOS.pop(tid, None)
        _fallar_si_desbocado(vigia, tid)
        try:
            with open(log, encoding="utf-8", errors="replace") as f:
                f.seek(desde)
                salida = f.read()
        except Exception:
            salida = ""
        return rc, salida


# ── MOTOR DE ESCRITURA ALTERNATIVO: Codex CLI (2026-09-08, Ola 296 · CX1) ────
# opencode era el único motor de escritura. Codex CLI escribe igual de bien y, con la sesión de
# ChatGPT de Maggasukha, sin gastar créditos de API. Entra como SEGUNDO motor, no como sustituto: los
# modelos con prefijo `codex/` se escriben con `codex exec` y todos los demás siguen por opencode.
def es_modelo_codex(modelo: str) -> bool:
    """PURA: ¿este escritor se atiende con Codex CLI? El prefijo `codex/` es la única marca."""
    return str(modelo or "").startswith("codex/")


def ruta_codex() -> str:
    """Ruta del binario `codex`, o None si esta máquina no lo tiene (la nube no lo tiene).

    Se busca con `shutil.which` —lo que parchean los tests— pero sobre el MISMO PATH que recibe
    el hijo (`RUTAS_BIN` + PATH): lanzado desde launchd o cron el PATH heredado puede no traer
    `~/.local/bin`, que es justo donde vive `codex` en la Mac."""
    try:
        return shutil.which(
            "codex", path=":".join(RUTAS_BIN) + ":" + os.environ.get("PATH", "")
        )
    except TypeError:
        return shutil.which("codex")


def comando_codex(modelo: str, cwd: str) -> list:
    """PURA: argumentos de `codex exec` para escribir `modelo` dentro de `cwd`.

    El prompt NO viaja aquí: los enunciados del enjambre pasan de 6.000 caracteres y no caben en
    una línea de orden (E2BIG), así que se le pasa por stdin. `-s workspace-write` limita la
    escritura al worktree y `-C` fija la raíz. `-m` va SIEMPRE porque la configuración local
    puede apuntar a un modelo no admitido por la sesión de ChatGPT.

    SIN `--approve-for-me` (2026-09-16). Estaba, y era incompatible con `-s`:

        error: the argument '--sandbox <SANDBOX_MODE>' cannot be used with '--approve-for-me'

    La orden ni siquiera llegaba a arrancar: moría en el análisis de argumentos. Es el error
    que quedó en el registro de zW8 el 09-09 y que no volvió a verse porque justo después el
    interruptor `STARSEED_CODEX_ESCRITOR` dejó a Codex apagado del todo. Dos averías tapando
    la misma capacidad: la primera lo rompía, la segunda lo escondía.

    No hace falta ninguna de las dos banderas juntas: `codex exec` ya arranca con
    `approval: never` por defecto, comprobado en esta máquina con codex-cli 0.154.0. Se queda
    `-s workspace-write` porque dice explícitamente hasta dónde puede escribir, y eso sí
    queremos declararlo."""
    nombre = str(modelo or "")
    if nombre.startswith("codex/"):
        nombre = nombre.split("/", 1)[1]
    return [
        "codex",
        "exec",
        "-m",
        nombre,
        "-s",
        "workspace-write",
        "--skip-git-repo-check",
        "-C",
        cwd,
    ]


# Salida sintética cuando `codex` no está en la máquina. Lleva «AI_APICallError» a propósito:
# `fallo_de_proveedor` la reconoce como avería del PROVEEDOR (no del modelo), de modo que la
# rotación pasa al siguiente escritor SIN gastar uno de los dos intentos de la tarea.
SALIDA_CODEX_NO_DISPONIBLE = (
    "AI_APICallError: codex no está instalado en esta máquina (no hay binario `codex` en el PATH).\n"
    "Los escritores `codex/` solo existen en la Mac de Maggasukha; aquí se salta y sigue la rotación."
)

# Coletilla que se añade al final del prompt: `codex exec` termina con un resumen hablado y sin
# esto algunos modelos «explican» el cambio en vez de escribirlo, y la tarea acaba «sin cambios».
CIERRE_CODEX = "Cuando termines, no expliques nada: deja los cambios escritos en disco."


def escribir_con_codex(prompt, modelo, cwd, log, timeout=1500, tid=None):
    """Mismo contrato que `opencode(...)`: devuelve (rc, salida) y respeta el mismo cerrojo de
    concurrencia (SEM_OPENCODE), la espera de memoria, el escalonado de arranques, el volcado del
    log AL VUELO y el registro en PROCESOS para que el vigilante pueda cortarlo.

    Lo único distinto es el proceso: `codex exec` con el prompt por stdin (ver `comando_codex`)."""
    # La misma puerta que `codex_disponible()`, y por el mismo motivo: opt-out, no opt-in.
    # Tenerla duplicada aquí con otra condición es lo que permitía que las dos se
    # desincronizaran sin que nadie lo notara.
    if not codex_disponible():
        return 126, (
            "Codex no escribe aquí: apagado a mano (STARSEED_CODEX_ESCRITOR=0), "
            "sin binario o sin sesión de ChatGPT"
        )
    if not ruta_codex():
        # (CX1·5) codex solo está en la Mac: en la nube esto no es un fallo de la tarea, es un
        # escritor que aquí no existe. Se devuelve lo mismo que un proveedor caído.
        evento("aviso", tid or "", "codex no está en esta máquina: se salta")
        return 127, SALIDA_CODEX_NO_DISPONIBLE
    with SEM_OPENCODE:
        esperar_memoria(tid or os.path.basename(cwd))
        # Igual que en opencode: al salir de la espera hay que volver a marcar la fase real.
        if tid:
            try:
                latir(tid, "escribiendo", modelo=modelo)
            except Exception:
                pass
        desde = os.path.getsize(log) if os.path.exists(log) else 0
        # Mismo escalonado de 4 s que opencode: dos agentes arrancando en el mismo segundo se
        # pelean por los SQLite de `~/.codex` («database is locked»).
        global _ULTIMO_ARRANQUE_OPENCODE
        with _LOCK_ARRANQUE_OPENCODE:
            hueco = 4 - (time.time() - _ULTIMO_ARRANQUE_OPENCODE)
            if hueco > 0:
                time.sleep(hueco)
            _ULTIMO_ARRANQUE_OPENCODE = time.time()
        # (2026-11-05) La cuenta de ChatGPT puede retirar un modelo (gpt-5.6-sol el 04-11): se pide el
        # mejor que la CLI lista como admitido hoy (cupo_codex.modelo_vigente), sin pagar nada aparte.
        cmd = comando_codex(_cupo_codex.modelo_vigente(modelo), cwd)
        texto = (prompt or "").rstrip() + "\n\n" + CIERRE_CODEX + "\n"
        with open(log, "a", encoding="utf-8") as f:
            # El prompt NO se vuelca al log (son miles de líneas): solo la orden y su tamaño.
            f.write(
                "\n$ %s · %s · prompt por stdin (%d caracteres)\n"
                % (" ".join(cmd), ahora(), len(texto))
            )
            f.flush()
            p = subprocess.Popen(
                _con_tope_de_disco(cmd),
                cwd=cwd,
                stdin=subprocess.PIPE,
                stdout=f,
                stderr=subprocess.STDOUT,
                # (2026-11-07, 0711) mismo bloqueo de push que opencode: ver `entorno_sin_push`.
                env=con_git_global_desechable(entorno_sin_push(entorno_hijo())),  # (DIR1206G) y su copia del git global
                start_new_session=True,  # (2026-09-23) ver `matar_grupo`
            )
        try:
            p.stdin.write(texto.encode("utf-8"))
            p.stdin.flush()
        except Exception:
            pass
        finally:
            # Cerrar stdin es OBLIGATORIO: `codex exec` lee hasta EOF y sin esto se queda esperando.
            try:
                p.stdin.close()
            except Exception:
                pass
        if tid:
            with PROCESOS_LOCK:
                PROCESOS[tid] = p
        # GUA1113A: el vigía corta al agente si el worktree se desboca (ver guardia_disco.py).
        vigia = _vigia_de_disco(cwd, p, tid)
        try:
            rc = p.wait(timeout=timeout)
        except subprocess.TimeoutExpired:
            try:
                matar_grupo(p)
            except Exception:
                pass
            rc = 124
        finally:
            _cerrar_vigia(vigia)
            # Termine como termine, el LSP del motor (tsserver ~2 GB) no le sobrevive.
            recoger_grupo(p)
            if tid:
                with PROCESOS_LOCK:
                    PROCESOS.pop(tid, None)
        _fallar_si_desbocado(vigia, tid)
        try:
            with open(log, encoding="utf-8", errors="replace") as f:
                f.seek(desde)
                salida = f.read()
        except Exception:
            salida = ""
        return rc, salida


def es_modelo_antigravity(modelo: str) -> bool:
    """PURA: ¿este escritor se atiende con Antigravity CLI? Prefijo `antigravity/` o `agy/`."""
    n = str(modelo or "")
    return n.startswith("antigravity/") or n.startswith("agy/")


def escribir_con_antigravity(prompt, modelo, cwd, log, timeout=1800, tid=None):
    """Ejecuta `agy` para escribir en el worktree. Contrato igual que `opencode`/`codex`.

    Devuelve (rc, salida). Registra uso en medidor si éxito.
    Requiere que `escritor_agy` esté disponible (agy instalado y con sesión válida).
    """
    if _escritor_agy is None:
        return 126, (
            "Antigravity no escribe aquí: módulo escritor_agy no disponible "
            "(agy no está instalado o sin sesión válida)"
        )
    if not _escritor_agy.agy_disponible():
        return 126, (
            "Antigravity no escribe aquí: agy no está instalado o sin sesión de Google"
        )
    # Usar el modelo con prefijo agy/ internamente (el medidor lo lleva por aquí)
    modelo_agy = _escritor_agy.modelo_agy_sin_prefijo(modelo)
    modelo_con_prefijo = f"agy/{modelo_agy}"
    return _escritor_agy.escribir_con_agy(
        prompt, modelo_con_prefijo, cwd, log, timeout=timeout, tid=tid
    )


def es_modelo_claude(modelo: str) -> bool:
    """PURA: ¿este escritor se atiende con Claude CLI? Prefijo `claude/`."""
    n = str(modelo or "")
    return n.startswith("claude/")


def claude_disponible_ahora():
    """(SUP1128F, 28-11) ¿Puede escribir Claude AHORA? Lo decide el escritor en vivo: sesión del CLI cada
    30 min, y semana < 85 % y sesión < 90 % de la lectura declarada cada 60 s. Antes era CLAUDE_DISPONIBLE,
    calculado una vez al arrancar con un lector que nunca veía el semanal: el 27-11 el enjambre escribía
    con claude/* con la semana al 97–98 %. Con el escritor viejo (sin la función) manda la constante."""
    mirar = getattr(_escritor_claude, "claude_disponible_ahora", None)
    if mirar is None:
        return bool(CLAUDE_DISPONIBLE)
    try:
        return bool(mirar())
    except Exception:  # noqa: BLE001 — sin saber el cupo, Claude no escribe
        return False


def _anteponer_especialista(tid, t, base, fallidos):
    """(NIV1222A) El orden de escritores según el nivelador de Claude. Sin nivel o con cualquier fallo, `base`."""
    try:
        nivel = _escritor_claude.nivel_actual()
        if not nivel:
            return base
        niv = _escritor_claude.nivelador()
        if nivel["activo"] and not claude_disponible_ahora():
            return base
        orden = niv.anteponer_claude(base, t, nivel, fallidos)
        especialista = niv.especialista_para(t)
        _escritor_claude.fijar_especialista(tid, especialista["id"])
        if orden and orden[0].startswith("claude/") and orden[:1] != list(base)[:1]:
            evento("aviso", tid, "potencia de Claude (%s): escribe «%s» con %s"
                   % (nivel["nombre"].lower(), especialista["nombre"], orden[0].split("/")[-1]))
        return orden
    except Exception as e:  # noqa: BLE001 — el nivelador nunca para una tarea
        print("nivelador de Claude: %s" % str(e)[:160])
        return base


def _revisar_con_claude(tid, prompt, compleja):
    """(NIV1222A) (modelo, texto) de la revisión con Claude si el nivel la pide; ("", "") si no toca o no puede."""
    try:
        nivel = _escritor_claude.nivel_actual()
        if not (nivel and nivel["activo"] and nivel["revisor"]):
            return "", ""
        modelo = "opus" if compleja else "sonnet"
        texto = _escritor_claude.consultar_claude(prompt, modelo)
        return ("claude/" + modelo, texto) if texto else ("", "")
    except Exception as e:  # noqa: BLE001 — sigue la lista de revisores de siempre
        evento("aviso", tid, "revisor Claude no disponible: %s" % str(e)[:120])
        return "", ""


def escribir_con_claude_func(prompt, modelo, cwd, log, timeout=1500, tid=None):
    """Ejecuta Claude CLI (claude -p) para escribir en el worktree.

    Solo se usa cuando el cupo semanal de Claude está bajo el 85% (mirado en vivo, SUP1128F).
    Devuelve (rc, salida). Contrato igual que opencode/codex.
    """
    if _escritor_claude is None:
        return 126, (
            "Claude no escribe aquí: módulo escritor_claude_plan no disponible"
        )
    if not claude_disponible_ahora():
        motivo = getattr(_escritor_claude, "motivo_cupo_claude", None)
        return 126, (
            "Claude no escribe aquí: %s"
            % (motivo() if callable(motivo) else "no disponible o cupo semanal ≥ 85%")
        )
    return _escritor_claude.escribir_con_claude(
        prompt, modelo, cwd, log, timeout=timeout, tid=tid
    )


def escribir(prompt, modelo, cwd, log, timeout=1500, tid=None):
    """ÚNICA puerta de escritura del enjambre (2026-09-08, Ola 296 · CX1): elige motor por el
    prefijo del modelo y deja el resto del flujo (tsc → tests → revisión → integración) intacto.
    Todo lo que antes llamaba a `opencode(...)` para ESCRIBIR llama ahora aquí."""
    if tid:
        # El lease sigue al motor real: si Codex cae y la rotación pasa a Opencode, la tarea no
        # queda falsamente ocupando al medio desconectado y otro director puede recuperarla.
        if not mover_arriendo_al_modelo(tid, modelo):
            raise ArriendoPerdido("el arriendo de %s ya pertenece a otro medio" % tid)
    if es_modelo_codex(modelo):
        resultado = escribir_con_codex(
            prompt, modelo, cwd, log, timeout=timeout, tid=tid
        )
    elif es_modelo_antigravity(modelo):
        resultado = escribir_con_antigravity(
            prompt, modelo, cwd, log, timeout=timeout, tid=tid
        )
    elif es_modelo_claude(modelo):
        resultado = escribir_con_claude_func(
            prompt, modelo, cwd, log, timeout=timeout, tid=tid
        )
    else:
        resultado = opencode(prompt, modelo, cwd, log, timeout=timeout, tid=tid)
    if tid and not arriendo_es_local(tid):
        # Un arriendo AUSENTE (venció sin que nadie lo tomara) no es «de otro medio»:
        # el trabajo está en este worktree y se retoma. Solo se pierde si otro medio
        # lo tiene de verdad (2026-09-20, 06:10; antes AG-3 y DV1 tiraron su escritura).
        if arriendo_de_otro(tid) or not mover_arriendo_al_modelo(tid, modelo):
            raise ArriendoPerdido("otro medio recuperó %s durante la escritura" % tid)
        evento(
            "aviso",
            tid,
            "arriendo vencido sin dueño durante la escritura → retomado por este medio",
        )
    return resultado


def repo_es_python(cwd):
    """Puertas por tipo de repo (2026-09-06): el orquestador también trabaja sobre repos
    Python (astraura, backend 1.58). Sin `tsconfig.json` no hay tsc/vitest que valgan."""
    return not os.path.exists(os.path.join(cwd, "tsconfig.json"))


def _en_la_mac():
    """(2026-11-02, SUP0211L) ¿Corre este orquestador en la Mac? Las puertas tsc de fuera (GitHub y el A1)
    solo se usan desde ella. Genesis (`lanzarAqui` de colas.ts y suenos.ts) lo lanza con STARSEED_MEDIO=mando
    y STARSEED_DONDE=mac; `lanzar-enjambre.sh`, con los dos en «mac». Mirando solo MEDIO == "mac", ninguna
    tanda lanzada desde Genesis usó nunca esas puertas: en la tanda de sueños del 31-10 hubo 173 fallos
    «tsc no terminó» en la Mac (8 GB), con el A1 ocioso y GitHub sin usar. La nube lleva DONDE=nube (y también
    MEDIO=mando) y el A1, DONDE=oracle; y se pide macOS por si alguien copia DONDE=mac a otra máquina."""
    if os.environ.get("STARSEED_MEDIO") == "mac":
        return True
    return os.environ.get("STARSEED_DONDE") == "mac" and sys.platform == "darwin"


def hay_que_recargar(visto, ahora):
    if visto is None or ahora is None:
        return False
    return ahora > visto


def _comprobar_en_a1():
    if not _en_la_mac():
        return None
    ruta = os.path.join(ROOT, "scripts", "puente")
    archivo = os.path.join(ruta, "comprobar_en_a1.py")
    mtime_ahora = os.path.getmtime(archivo) if os.path.exists(archivo) else None

    global _MTIMES_MODULOS
    if hay_que_recargar(_MTIMES_MODULOS["comprobar_en_a1"], mtime_ahora):
        try:
            import importlib

            # (SUP0811H) Recarga o primera importación: en ambos casos el módulo queda en
            # sys.modules y de ahí se saca la función, sin `.get` sobre el módulo
            # (AttributeError en cada arranque).
            if ruta not in sys.path:
                sys.path.insert(0, ruta)
            if "comprobar_en_a1" in sys.modules:
                importlib.reload(sys.modules["comprobar_en_a1"])
            else:
                importlib.import_module("comprobar_en_a1")
            modulo = sys.modules.get("comprobar_en_a1")
            _MTIMES_MODULOS["comprobar_en_a1"] = mtime_ahora
            return getattr(modulo, "comprobar")
        except Exception as e:
            evento("aviso", "", "fallo al recargar comprobar_en_a1: %s" % str(e)[:100])
            # Si falla la recarga, volver a importar la forma normal
            from comprobar_en_a1 import comprobar
            _MTIMES_MODULOS["comprobar_en_a1"] = mtime_ahora
            return comprobar
    else:
        from comprobar_en_a1 import comprobar
        return comprobar


#: (2026-10-27, CAP1026P) Lo que la puerta tsc de la Mac espera el veredicto de GitHub antes de caer al A1 o a la
#: Mac. Un runner (4 vCPU, 16 GB) tarda ~8-12 min con el checkout y `npm ci`; la Mac llevaba 20-30 min por tsc.
TSC_GITHUB_ESPERA_S = int(os.environ.get("STARSEED_TSC_GITHUB_ESPERA_S", "1500"))


def _comprobar_en_github():
    """(CAP1026P) La puerta tsc en GitHub Actions (`comprobar_en_github.esperar_tsc`), o None si no aplica.
    Solo en la Mac (`_en_la_mac`; la nube y el A1 compilan donde tienen memoria) y con
    STARSEED_COMPROBAR_GITHUB ≠ 0."""
    if not _en_la_mac() or os.environ.get("STARSEED_COMPROBAR_GITHUB", "1") == "0":
        return None
    ruta = os.path.join(ROOT, "scripts", "puente")
    if not os.path.isfile(os.path.join(ruta, "comprobar_en_github.py")):
        return None
    if ruta not in sys.path:
        sys.path.insert(0, ruta)
    import comprobar_en_github as G

    return lambda base, cambiados, cwd: G.esperar_tsc(base, cambiados, cwd, TSC_GITHUB_ESPERA_S)


def _entrada_github(base_sha, cwd):
    """Lee la entrada del estado de GitHub para esta base y árbol."""
    try:
        ruta = os.path.join(ROOT, "scripts", "puente")
        if ruta not in sys.path:
            sys.path.insert(0, ruta)
        import comprobar_en_github as G
        rc, arbol = G._git(cwd, ["rev-parse", "HEAD^{tree}"], timeout=30)
        if rc != 0:
            return None
        estado = G._leer()
        return estado.get(G.clave_de(str(base_sha).strip(), arbol.strip()))
    except Exception:
        return None


def _esperar_pruebas_github(cwd, tid, log, esperar_s=1800):
    """(DIR1205B) Si hay un run de GitHub para ESTE mismo árbol (de la puerta tsc),
    espera a que terminen los pasos de pruebas y devuelve el veredicto por paso.
    Devuelve: {"tsc": ..., "pruebas TS": ..., "pruebas del puente": ...} o None si no hay run.
    """
    if not _en_la_mac() or os.environ.get("STARSEED_COMPROBAR_GITHUB", "1") == "0":
        return None
    verde = _VERDE_GITHUB.get(os.path.realpath(cwd))
    if not verde or not isinstance(verde, dict):
        return None
    base_gh = verde.get("base_gh")
    arbol = verde.get("arbol")
    if not base_gh or not arbol:
        return None
    # Verificar que el árbol actual coincide
    arbol_actual, fallo = _foto_del_arbol(cwd, tid)
    if fallo or arbol_actual != arbol:
        return None
    try:
        ruta = os.path.join(ROOT, "scripts", "puente")
        if ruta not in sys.path:
            sys.path.insert(0, ruta)
        import comprobar_en_github as G
        # Obtener los archivos cambiados
        rc, base = sh(["git", "rev-parse", "main"], cwd=cwd, timeout=30)
        base = base.strip() if rc == 0 else ""
        _, nombres = sh(["git", "diff", "--name-only", base_gh, "HEAD"], cwd=cwd, timeout=60)
        cambiados = [l.strip() for l in nombres.splitlines() if l.strip()]
        veredictos = G.esperar_pruebas(base_gh, cambiados, cwd, esperar_s)
        return veredictos
    except Exception as e:
        evento("aviso", tid, "puerta pruebas: GitHub no disponible (%s)" % str(e)[:120])
        return None


def errores_de_a1(detalle):
    """PURA: el detalle del A1 en líneas «error TS», el formato que la reparación automática espera."""
    lineas = [l.strip() for l in str(detalle or "").splitlines() if "error TS" in l]
    if not lineas:
        # tsc rojo sin líneas reconocibles: el texto entero, para que el aviso diga algo.
        lineas = [str(detalle or "el A1 dio rojo sin detalle")[:600]]
    return lineas


def _copiar_indice(cwd, destino):
    """(SUP0411A) Copia el índice del worktree del agente a `destino` (la foto lo usa de partida). False si
    no se pudo: entonces la foto parte de `read-tree HEAD`, como antes."""
    try:
        rc, ruta = sh(["git", "rev-parse", "--git-path", "index"], cwd=cwd, timeout=30)
        ruta = ruta.strip()
        if rc != 0 or not ruta:
            return False
        if not os.path.isabs(ruta):
            ruta = os.path.join(cwd, ruta)
        shutil.copyfile(ruta, destino)
        return True
    except (OSError, ValueError):
        return False


def _sin_foto(tid, paso, rc):
    """(SUP0411A) La foto del árbol no se pudo hacer: se dice (antes la puerta caía callada al tsc de la Mac)."""
    evento("aviso", tid, "puerta tsc: sin foto del árbol (%s, rc=%s) → tsc en la Mac" % (paso, rc))
    return None


#: (SUP0411C) {worktree: {arbol, base_gh, detalle, run_id}} del último verde de GitHub en la puerta tsc.
#: GitHub pasa tsc Y `vitest related` de los .ts/.tsx cambiados sobre ESE árbol (comprobar-nube.yml):
#: si después vitest no termina en la Mac, ese verde vale para el mismo árbol (`_vitest_con_github`).
#: DIR1205B: también guardamos base_gh y run_id para que las puertas de pruebas (vitest, python) puedan
#: esperar el veredicto de LOS MISMOS pasos en el MISMO run de GitHub. Cualquier puerta tsc nueva
#: del worktree lo borra antes de empezar.
_VERDE_GITHUB = {}


def _foto_del_arbol(cwd, tid):
    """(SUP0411A, SUP0411C) El árbol del worktree TAL COMO ESTÁ, con lo sin commitear, hecho con un índice aparte
    (no toca el del agente) que nace copiado del suyo. (árbol, None), o (None, (paso, rc)) si un paso falla."""
    indice = os.path.join(tempfile.gettempdir(), "enj-a1-idx-%s-%d" % (tid, os.getpid()))
    env = dict(os.environ, GIT_INDEX_FILE=indice)
    try:
        # (SUP0411A) El índice de la foto nace copiado del del agente, con sus datos de stat: `git add -A`
        # solo vuelve a leer lo que cambió. Con `read-tree HEAD` nacía sin ellos y git rehasheaba los
        # ~8 300 archivos del worktree (104 MB); con la Mac a carga 50 eso no cabía en 120 s.
        if not _copiar_indice(cwd, indice):
            rc, _ = sh(["git", "read-tree", "HEAD"], cwd=cwd, timeout=120, env=env)
            if rc != 0:
                return None, ("git read-tree", rc)
        # (SUP0411A) Antes no se miraba su código: cortado por el plazo, la foto salía a medias (HEAD
        # y parte de los cambios) y GitHub o el A1 daban su veredicto sobre otro árbol.
        rc, _ = sh(["git", "add", "-A"], cwd=cwd, timeout=300, env=env)
        if rc != 0:
            return None, ("git add -A", rc)
        _filtrar_commit(cwd, tid, env=env)  # GUA1113A
        rc, arbol = sh(["git", "write-tree"], cwd=cwd, timeout=60, env=env)
        arbol = (arbol or "").strip()
        if rc != 0 or not arbol:
            return None, ("git write-tree", rc)
        return arbol, None
    finally:
        with contextlib.suppress(OSError):
            os.remove(indice)


def tsc_en_a1(cwd, log=None, comprobar=None, en_github=None):
    """Puerta tsc fuera de la Mac: primero GitHub Actions (CAP1026P), luego el A1. Devuelve (rc, errores) si
    uno de los dos dio verde o rojo y None si hay que compilar aquí (no es la Mac, ninguno responde o están
    ocupados: fallo del medio, no de la tarea). `comprobar` y `en_github` son inyectables para las pruebas."""
    try:
        comprobar = comprobar or _comprobar_en_a1()
    except Exception:  # noqa: BLE001 — sin el módulo se comprueba en local
        comprobar = None
    try:
        en_github = en_github or _comprobar_en_github()
    except Exception:  # noqa: BLE001 — sin el módulo, como antes
        en_github = None
    if comprobar is None and en_github is None:
        return None
    tid = os.path.basename(cwd.rstrip("/"))
    # (SUP0411C) Un verde de GitHub de una puerta anterior ya no dice nada del árbol de ahora.
    _VERDE_GITHUB.pop(os.path.realpath(cwd), None)
    inicio = time.time()
    snap = None
    try:
        rc, base = sh(["git", "rev-parse", "main"], cwd=cwd, timeout=30)
        base = base.strip()
        if rc != 0 or not base:
            return None
        # El worktree llega a esta puerta SIN commitear (el commit va después de tsc): el A1 solo ve
        # commits, así que se hace una foto del árbol (índice aparte: no toca el del agente) en un
        # worktree desacoplado y temporal.
        arbol, fallo = _foto_del_arbol(cwd, tid)
        if fallo:
            return _sin_foto(tid, *fallo)
        rc, snap = sh(["git", "commit-tree", arbol, "-p", "HEAD", "-m", "snapshot tsc A1"], cwd=cwd, timeout=60)
        snap = snap.strip()
        if rc != 0 or not snap:
            return _sin_foto(tid, "git commit-tree", rc)
        _, nombres = sh(["git", "diff", "--name-only", base, snap], cwd=cwd, timeout=60)
        cambiados = [l.strip() for l in nombres.splitlines() if l.strip()]
        tmp = tempfile.mkdtemp(prefix="enj-a1-")
        # (SUP0411A) Sin checkout: GitHub y el A1 solo leen commits (rev-parse, diff, push, bundle). El
        # checkout entero pasó de los 120 s con la Mac a carga 50 (03-11, 17:48 y 22:56): MVD1027H-d2
        # cayó callada al tsc de la Mac (2 × 900 s) y salió «tsc no terminó».
        rc, _ = sh(["git", "worktree", "add", "--detach", "--no-checkout", tmp, snap], cwd=cwd, timeout=120)
        if rc != 0:
            # Cortado a medias, git deja su registro «locked: initializing»: fuera, con su carpeta.
            sh(["git", "worktree", "remove", "--force", "--force", tmp], cwd=cwd, timeout=60)
            shutil.rmtree(tmp, ignore_errors=True)
            return _sin_foto(tid, "git worktree add", rc)
        try:
            if en_github is not None:
                inicio_gh = time.time()
                # La base que va en el nombre de la rama ha de estar en la historia que se sube: si main
                # avanzó después del rebase de la tarea, la de la tarea (merge-base), no la de ahora.
                rc_mb, mb = sh(["git", "merge-base", base, snap], cwd=cwd, timeout=60)
                base_gh = mb.strip() if rc_mb == 0 and mb.strip() else base
                try:
                    gh = en_github(base_gh, cambiados, tmp)
                except Exception as e:  # noqa: BLE001 — GitHub nunca tumba la puerta
                    gh = None
                    evento("aviso", tid, "puerta tsc: GitHub no disponible (%s)" % str(e)[:120])
                if gh is not None:
                    ok_gh, detalle_gh = gh
                    evento("aviso", tid, "puerta tsc: GitHub (%.0f s) %s · %s" % (
                        time.time() - inicio_gh, "en verde" if ok_gh else "en rojo", str(detalle_gh)[:160]))
                    if ok_gh:
                        # Obtener el run_id del estado guardado en comprobar_en_github
                        e = _entrada_github(base_gh, tmp)
                        run_id = e.get("run") if e else None
                        _VERDE_GITHUB[os.path.realpath(cwd)] = {
                            "arbol": arbol,
                            "base_gh": base_gh,
                            "detalle": str(detalle_gh)[:160],
                            "run_id": run_id,
                        }
                    return (0, []) if ok_gh else (1, errores_de_a1(detalle_gh))
                evento("aviso", tid, "puerta tsc: GitHub sin veredicto en %.0f s → A1 o Mac" % (time.time() - inicio_gh))
            if comprobar is None:
                return None
            ok, detalle, del_medio = comprobar(base, [snap], cambiados, timeout=900, cwd=tmp)
        finally:
            sh(["git", "worktree", "remove", "--force", tmp], cwd=cwd, timeout=60)
            shutil.rmtree(tmp, ignore_errors=True)
    except Exception as e:  # noqa: BLE001 — cualquier fallo de la ruta remota: tsc local como hoy
        evento("aviso", tid, "puerta tsc: A1 no disponible (%s) → tsc en la Mac" % str(e)[:120])
        return None
    seg = time.time() - inicio
    if del_medio:
        evento("aviso", tid, "puerta tsc: Mac (%.0f s; A1: %s)" % (seg, str(detalle)[:160]))
        return None
    evento("aviso", tid, "puerta tsc: A1 (%.0f s) %s" % (seg, "en verde" if ok else "en rojo"))
    return (0, []) if ok else (1, errores_de_a1(detalle))


_UNSET = object()


def _tsc_una_vez(cwd, log, env=None):
    """Ejecuta tsc UNA vez (sin reintento por memoria, sin reparaciones). Usado por tsc() y tsc_con_reparaciones().
    
    Si se pasa `env`, se usa ese entorno en lugar del generado por `env_tsc()` (útil para reintentos con más memoria)."""
    if repo_es_python(cwd):
        rc0, cambiados = sh(
            "git diff --name-only main...HEAD; git diff --name-only",
            cwd=cwd,
            timeout=60,
        )
        pys = sorted(
            {
                l.strip()
                for l in cambiados.splitlines()
                if l.strip().endswith(".py")
                and os.path.exists(os.path.join(cwd, l.strip()))
            }
        )
        if not pys:
            return 0, [], None
        with SEM_PESADO, cerrojo("pesado"):
            rc, out = sh(
                ["python3", "-m", "py_compile"] + pys, cwd=cwd, timeout=300, log=log
            )
        errores = [l for l in out.splitlines() if l.strip()] if rc != 0 else []
        return rc, errores, None
    if os.path.exists(os.path.join(cwd, "tsconfig.json")):
        archivos = archivos_cambiados_tsc(cwd)
        if archivos is not None and not diff_necesita_tsc(archivos):
            nota_tsc_log(log, "tsc no hace falta: el diff no toca TypeScript")
            return 0, [], None
    remoto = tsc_en_a1(cwd, log)
    if remoto is not None:
        return remoto[0], remoto[1], None
    if env is None:
        env = env_tsc()
    with SEM_PESADO, cerrojo("pesado"):
        rc, out = sh(
            "npx tsc --noEmit --skipLibCheck",
            cwd=cwd,
            timeout=900,
            env=env,
            log=log,
        )
    errores = [l for l in out.splitlines() if "error TS" in l]
    motivo = tsc_sin_terminar(rc, out, errores)
    return rc, errores, motivo


def tsc(cwd, log, reintentar_memoria=True, modelo=_UNSET, tid=_UNSET):
    """Ejecuta tsc con reintento por memoria (6144 MB si hace falta).
    Si se pasan explícitamente `modelo` y `tid` (no None), delega en tsc_con_reparaciones."""
    if modelo is not _UNSET and tid is not _UNSET and modelo is not None and tid is not None:
        return tsc_con_reparaciones(cwd, log, modelo, tid)

    env = env_tsc()
    for intento in range(2):
        rc, errs, motivo = _tsc_una_vez(cwd, log, env=env)
        if not motivo:
            return rc, errs
        if intento == 0:
            if reintentar_memoria and "memoria" in motivo:
                env = dict(env_tsc(), NODE_OPTIONS="--max-old-space-size=%d" % max(6144, TSC_HEAP_MB))
            time.sleep(30)
    return rc, [
        "%s (%s): la puerta no da el visto bueno sin un tsc completo"
        % (TSC_SIN_TERMINAR, motivo)
    ]


def tsc_con_reparaciones(cwd, log, modelo, tid):
    """Ejecuta tsc y repara errores de TypeScript hasta TOPE_REPARACIONES_TSC intentos totales.

    Flujo: tsc → si hay errores TS (no tsc_roto) → escribir reparación → tsc → repetir.
    Devuelve (rc, errores_finales). Si tsc muere por memoria/tiempo, no repara y devuelve el error.
    Si escribir falla (rc != 0), no cuenta como reparación y se para.
    """
    rc, errs, motivo = _tsc_una_vez(cwd, log)
    tsc_roto = motivo is not None

    for intento in range(1, TOPE_REPARACIONES_TSC):
        if not (errs and not tsc_roto):
            break
        prompt = "Corrige SOLO estos errores de TypeScript sin cambiar el comportamiento ni tocar otros archivos:\n" + "\n".join(errs[:40])
        rc_esc, _ = escribir(prompt, modelo, cwd, log, timeout=900, tid=tid)
        if rc_esc != 0:
            # Escribir falló: no cuenta como reparación, para el bucle
            evento("aviso", tid or "", "escribir falló en reparación tsc (rc=%s) → sin más intentos" % rc_esc)
            break
        rc, errs, motivo = _tsc_una_vez(cwd, log)
        tsc_roto = motivo is not None

    # Si tsc no listó errores TS pero murió (OOM, tiempo, aborto), reportarlo igual
    if motivo is not None and not errs:
        errs = [TSC_SIN_TERMINAR]

    return rc, errs


#: (2026-10-04) Un tsc que MUERE no es un tsc limpio. La puerta contaba las líneas «error TS»
#: y, si tsc reventaba por memoria («JavaScript heap out of memory», heap 2560 MB con la Mac en
#: swap), no había ninguna: «0 errores». Así entró CC1003F con 4 errores de tipos en su prueba.
TSC_SIN_TERMINAR = "tsc no terminó"


def nota_fallo_tsc(errs, tsc_roto, reparacion_intentada, rc_esc, tid):
    """PURA (FLU1217B): (nota, mensaje) de una puerta tsc que no pasó. Un tsc que no terminó dice su motivo
    (no culpa al modelo); una escritura fallida dice su rc; una reparación que no bastó, cuántos errores quedan."""
    if tsc_roto:
        nota = str(errs[0])[:150]
        mensaje = nota
    elif not reparacion_intentada:
        nota = "modelo no pudo escribir la reparación tsc (rc=%s)" % rc_esc
        mensaje = nota
    else:
        nota = "%d errores tsc" % len(errs)
        mensaje = "tsc sigue con %d errores" % len(errs)
    return nota, mensaje + "; rama ola/%s conservada" % tid


def tsc_sin_terminar(rc, salida, errores):
    """PURA: el motivo si tsc acabó mal SIN listar errores (memoria, tiempo, aborto), o None."""
    if rc == 0 or errores:
        return None
    s = salida or ""
    if "heap out of memory" in s or "Allocation failed" in s:
        return "sin memoria"
    if s.startswith("TIMEOUT"):
        return "se pasó de tiempo"
    if "Abort trap" in s or "Killed" in s:
        return "abortado"
    return "salió con rc=%s sin listar errores" % rc


#: (2026-10-21, TSC1021A) Lo que tsc puede mirar: extensiones compilables, las configs de
#: compilación y todo el árbol bajo src/ y types/.
EXT_TSC = {".ts", ".tsx", ".mts", ".cts", ".js", ".jsx", ".mjs", ".cjs"}
NOMBRES_TSC = {"package.json", "package-lock.json", "next-env.d.ts"}


def diff_necesita_tsc(archivos):
    """PURA · (2026-10-21, TSC1021A): True si el diff toca algo que tsc puede compilar, o con duda.

    Caso medido (Mac de 8 GB, swap al 94 %, presión 2): tres tareas esperaban 5, 30 y 49 min el
    turno de un tsc completo y en 3 h no se integró nada; una (VAR1021A) solo tocaba .py de
    scripts/puente/, y ese tsc no podía dar rojo — cada worktree se pone al día con main y main
    está en verde. Ante la menor duda (git falló, lista vacía) devuelve True: se prefiere un
    tsc de más a integrar algo sin compilar."""
    lista = [("" if a is None else str(a)).strip().replace("\\", "/") for a in (archivos or [])]
    lista = [a for a in lista if a]
    if not lista:
        return True
    for ruta in lista:
        b = ruta.rsplit("/", 1)[-1].lower()
        partes = ruta.rstrip("/").lower().split("/")
        if "src" in partes or "types" in partes:
            return True
        if b in NOMBRES_TSC or (b.startswith("tsconfig") and b.endswith(".json")):
            return True
        if os.path.splitext(b)[1] in EXT_TSC:
            return True
    return False


def archivos_cambiados_tsc(cwd):
    """El diff de la tarea (commits sobre main + lo tocado sin commit), o None ante la menor
    duda (git falla, lista vacía): con duda se corre tsc como hoy (TSC1021A)."""
    try:
        rc, cambiados = sh(
            "git diff --name-only main...HEAD; git diff --name-only",
            cwd=cwd,
            timeout=60,
        )
    except Exception:  # noqa: BLE001 — sin diff claro, tsc como hoy
        return None
    nombres = [l.strip() for l in str(cambiados or "").splitlines() if l.strip()]
    if rc != 0 or not nombres:
        return None
    return nombres


def nota_tsc_log(log, texto):
    """Anota la decisión de la puerta en el log de la tarea (aquí `log` es la ruta del archivo)."""
    if not log:
        return
    try:
        with open(log, "a", encoding="utf-8") as f:
            f.write("\n$ %s\n" % texto)
    except OSError:
        pass


def _colas_vivas_para_cableado():
    """Las tareas de las colas vivas (`olas/cola-*.json`) y las de esta tanda. Nunca lanza."""
    salida = [list(TAREAS_POR_ID.values())]
    try:
        for nombre in sorted(os.listdir(OLAS)):
            if not (nombre.startswith("cola-") and nombre.endswith(".json")):
                continue
            try:
                d = json.load(open(os.path.join(OLAS, nombre), encoding="utf-8"))
            except Exception:
                continue
            lista = d if isinstance(d, list) else (d or {}).get("tareas") or [] if isinstance(d, dict) else []
            salida.append([x for x in lista if isinstance(x, dict)])
    except Exception:
        pass
    return salida


def _progreso_para_cableado():
    try:
        d = json.load(open(os.path.join(OLAS, "progreso.json"), encoding="utf-8"))
        return d if isinstance(d, dict) else {}
    except Exception:
        return {}


def _puerta_cableado(tid, t, wt, log, modelo_ok):
    """Lo que la tarea exporta nuevo, ¿lo llama alguien?

    (2026-09-16) PR2 añadió `avanceCombinado()` a medidores.ts con sus pruebas en verde,
    pasó tsc, pasó la revisión y se integró en main… y nadie la llamaba. El medidor siguió
    mintiendo y a Maggasukha se le dijo que estaba arreglado. Integrado no es aplicado, y las
    otras puertas no pueden verlo: alcance cuenta archivos tocados, tsc compila y las
    pruebas prueban la función suelta. Las tres pasan perfectamente.

    Si aparecen huérfanos se le da UNA pasada de compleción al mismo motor que escribió,
    igual que hace la puerta de alcance. No tumba la tarea: avisa y deja constancia.
    """
    try:
        ruta_puente = os.path.join(ROOT, "scripts", "puente")
        if ruta_puente not in sys.path:
            sys.path.insert(0, ruta_puente)
        import cableado_ts

        _, diff = sh("git diff main", cwd=wt, timeout=60, log=log)
        nombres = cableado_ts.exportados_nuevos(diff)
        if not nombres:
            return
        usos = {}
        for n in nombres:
            _, salida = sh(
                ["grep", "-rl", "--include=*.ts", "--include=*.tsx", n, "src"],
                cwd=wt,
                timeout=60,
                log=log,
            )
            usos[n] = [l.strip() for l in (salida or "").splitlines() if l.strip()]
        propias = [r for r in (t.get("archivos") or [])]
        huerfanos = cableado_ts.sin_cablear(nombres, usos, propias)
        if huerfanos:
            # (2026-10-13) Si otras tareas abiertas dependen de esta, conectarlo es trabajo
            # SUYO (olas escritas de abajo arriba por contrato): no se pide al mismo modelo que
            # toque archivos fuera de su lista. Ver cableado_ts.dependientes_abiertos.
            despues = cableado_ts.dependientes_abiertos(tid, _colas_vivas_para_cableado(), _progreso_para_cableado())
            if despues:
                paso(tid, "cableado", exporta=len(nombres), sin_usar=",".join(huerfanos)[:200],
                     lo_cablean=",".join(despues)[:200])
                return
        paso(tid, "cableado", exporta=len(nombres), sin_usar=",".join(huerfanos)[:200])
        if not huerfanos:
            return
        evento(
            "aviso", tid, "INTEGRADO PERO NO APLICADO: " + cableado_ts.aviso(huerfanos)
        )
        latir(tid, "completando", modelo=modelo_ok)
        escribir(
            cableado_ts.aviso(huerfanos)
            + "\n\nNo escribas nada nuevo: solo conecta lo que ya existe en el sitio donde "
            "debía usarse, según el enunciado original.\n\nEnunciado original:\n%s"
            % t.get("prompt", ""),
            modelo_ok,
            wt,
            log,
            timeout=ESCRITURA_S,
            tid=tid,
        )
    except Exception as e:
        evento("aviso", tid, "no pude comprobar el cableado: %s" % type(e).__name__)


def _es_archivo_de_prueba(ruta):
    """PURA. ¿Es una prueba de TypeScript o de Python?"""
    nombre = ruta.rsplit("/", 1)[-1]
    if nombre.endswith((".test.ts", ".test.tsx")):
        return True
    return nombre.endswith(".py") and (nombre.startswith("test_") or nombre.endswith("_test.py"))


def _la_prueba_usa(texto, ruta):
    """PURA. ¿El texto de una prueba nombra o importa el archivo `ruta`?"""
    nombre = ruta.rsplit("/", 1)[-1]
    tronco, punto, extension = nombre.rpartition(".")
    if not punto:
        return False
    # Nombre entero: `enjambre.py` no casa dentro de `starseed-enjambre.py`.
    if re.search(r"(?<![\w.-])%s(?![\w-])" % re.escape(nombre), texto):
        return True
    if extension == "py":
        patron = r"(?m)^\s*(?:import|from)\s+%s\b" % re.escape(tronco)
    elif extension in ("ts", "tsx"):
        patron = r"""(?:from\s+|import\(\s*)["'][^"']*/%s["']""" % re.escape(tronco)
    else:
        return False
    return re.search(patron, texto) is not None


def archivos_declarados_sin_tocar(declarados, tocados, leer=None):
    """Los archivos que la tarea PROMETIO tocar y no aparecen en su trabajo.

    (2026-09-20) NE1b decia en su encargo, con todas las letras, «esta tarea NO reescribe
    el modulo: lo LEE ENTERO y lo CABLEA», y nombraba tres archivos: la ruta nueva, la
    pastilla de Genesis y su prueba. Entrego otra cosa —reescribio el modulo que ya
    existia— y se integro con «revision ok». La revision no fallo: lee el diff que le dan
    y no sabe que se habia pedido. Un agente que no toca NI UNO de los archivos que el
    mismo encargo declara no ha hecho la tarea, y eso se comprueba con `git`, sin
    preguntarle a ningun modelo y sin gastar un centimo.

    (SUP1129A, 29-11) Un declarado puede ser una CARPETA escrita sin «/» final: la cola
    pedia `scripts/puente` (MNT1128A), `src/lib/malla` (NFC1126E-d2) o `src/app/api/spotify`
    (NFC1126Ms). Se cumple con cualquier archivo tocado dentro. Antes se comparaba la cadena
    exacta, y la puerta tumbaba con «no toco NINGUNO» trabajo hecho dentro de la carpeta
    (MNT1128A toco siete archivos de scripts/puente); el revisor la reabria y volvia a caer,
    con Claude Opus y Sonnet entre los intentos.

    (22-12) Si TODO lo declarado son pruebas y ninguna se tocó, también cumple arreglar el código
    que esas pruebas usan: «esta prueba falla» se arregla casi siempre en el código, no en la
    prueba (A717E2E26b y AF3015D14b). `leer(ruta) -> texto` lo pone quien llama; sin él no hay excepción.
    """
    if not declarados:
        return []
    limpios = {str(t).strip().lstrip("./") for t in tocados if str(t).strip()}

    def _tocado(d):
        if d in limpios:
            return True
        carpeta = d.rstrip("/") + "/"
        return any(t.startswith(carpeta) for t in limpios)

    pedidos = [d for d in (str(x).strip().lstrip("./") for x in declarados) if d]
    faltan = [d for d in pedidos if not _tocado(d)]
    solo_pruebas_sin_tocar = faltan == pedidos and all(map(_es_archivo_de_prueba, pedidos))
    if leer and faltan and solo_pruebas_sin_tocar:
        codigo = [t for t in limpios if not _es_archivo_de_prueba(t)]
        textos = [leer(d) for d in pedidos]
        if any(_la_prueba_usa(texto, t) for texto in textos for t in codigo):
            return []
    return faltan


def _leer_del_worktree(wt):
    """Devuelve `leer(ruta) -> texto` sobre el worktree; "" si no se puede leer."""

    def leer(ruta):
        try:
            with open(os.path.join(wt, ruta), "r", encoding="utf-8", errors="replace") as f:
                return f.read()
        except OSError:
            return ""

    return leer


def _tocados_por_la_tarea(cwd, log=None):
    """Qué archivos ha tocado esta tarea, estén commiteados o no.

    OJO (2026-09-16): `git diff --name-only main...HEAD` por sí solo devuelve
    VACÍO en la puerta, porque en ese momento el agente aún no ha commiteado
    nada — el commit va después de tsc y de los tests. Por eso hay que mirar
    también el árbol de trabajo y lo que no está bajo seguimiento. La puerta de
    pytest del enjambre llevaba desde el 07/09 preguntándolo así y por eso casi
    nunca se disparaba.
    OJO (2026-11-12): `git diff --name-only main` comparaba con el main VIVO
    (que se mueve en cada integración), así que listaba lo que main ganó después
    de la bifurcación. Cambiado a `git diff --name-only HEAD` (lo no commiteado
    de la tarea; lo commiteado ya sale con main...HEAD y lo nuevo sin seguimiento
    con ls-files --others).
    """
    vistos = []
    for orden in (
        "git diff --name-only main...HEAD",
        "git diff --name-only HEAD",
        "git ls-files --others --exclude-standard",
    ):
        try:
            _, salida = sh(orden, cwd=cwd, log=log)
        except Exception:
            continue
        vistos += [(l or "").strip() for l in (salida or "").splitlines()]
    fuera = []
    for ruta in vistos:
        if ruta and ruta not in fuera:
            fuera.append(ruta)
    return fuera


def _pruebas_a_sumar(alcance, cwd, tocados):
    """Ayudante que llama a alcance.pruebas_a_sumar con listar/leer para importadoras TS.

    `existe`: ruta -> bool (archivo en cwd).
    `listar()`: archivos de prueba git-tracked bajo src/ que acaban en alcance.SUFIJOS_PRUEBA (plazo 30 s).
    `leer(ruta)`: texto del archivo (utf-8, errors="replace") o None.
    Si el módulo es viejo y da TypeError por listar/leer, cae a la llamada original.
    """
    existe = lambda r: os.path.isfile(os.path.join(cwd, r))

    def listar():
        try:
            env = os.environ.copy()
            env["GIT_CONFIG_GLOBAL"] = "/dev/null"
            proc = subprocess.run(
                ["git", "-C", cwd, "ls-files", "-z", "--", "src"],
                capture_output=True,
                text=True,
                timeout=30,
                env=env,
            )
            if proc.returncode != 0:
                return []
            archivos = [a for a in proc.stdout.split("\0") if a]
            sufijos = getattr(alcance, "SUFIJOS_PRUEBA", (".test.ts", ".test.tsx", ".spec.ts", ".spec.tsx"))
            return [a for a in archivos if a.endswith(sufijos)]
        except Exception:
            return []

    def leer(ruta):
        try:
            with open(os.path.join(cwd, ruta), "r", encoding="utf-8", errors="replace") as f:
                return f.read()
        except Exception:
            return None

    try:
        return alcance.pruebas_a_sumar(tocados, existe, listar=listar, leer=leer)
    except TypeError:
        return alcance.pruebas_a_sumar(tocados, existe)


def _orden_de_vitest(cwd, tocados):
    """El comando de la puerta de pruebas para esta tarea.

    La decisión vive en `scripts/puente/alcance_pruebas.py` (puro y con pruebas).
    Si no se puede importar, se cae al comando de siempre: peor cobertura, nunca
    un falso rojo.
    """
    try:
        ruta_puente = os.path.join(ROOT, "scripts", "puente")
        if ruta_puente not in sys.path:
            sys.path.insert(0, ruta_puente)
        import alcance_pruebas

        extras = _pruebas_a_sumar(alcance_pruebas, cwd, tocados)
        return alcance_pruebas.orden_vitest(extras)
    except Exception:
        return "npx vitest run src/lib/__tests__"


#: (SUP0411C) Un vitest que se pasa de su plazo no es un vitest en rojo: es la Mac sin aire. La nota lleva
#: «no terminó» y `revisor_bloqueadas_logica.clase_de_fallo` la lee como «medio:tiempo» (no gasta intento).
VITEST_SIN_TERMINAR = "vitest no terminó"


def vitest_sin_terminar(rc, salida):
    """PURA (SUP0411C): ¿la puerta de vitest acabó por el plazo (`sh` → 124 y «TIMEOUT …») sin veredicto?

    (04-11, medido) Con la Mac a carga 50–60 `npx vitest run src/lib/__tests__ …` (123 archivos) daba
    «TIMEOUT 600s» en CADA tarea. La puerta lo tomaba por pruebas en rojo: pedía al modelo «corregir» unas
    pruebas que no fallaban (900 s más), repetía los 600 s y cerraba «vitest sigue fallando». En 9 h el
    orquestador no integró nada (MTN1027L2d, RTVZF1015Tc, MVD1027Fb, MTN1027Cb-d3…)."""
    return rc != 0 and str(salida or "").startswith("TIMEOUT")


def _parar_si_vitest_sin_terminar(tid, rc, salida, modelo, t0, tras_reparacion=False):
    """(SUP0411C) Como con tsc: un vitest que no terminó no se «repara» escribiendo código. Si es el caso, deja
    la tarea en «fallo_tests» con su motivo («no terminó»: medio:tiempo para el revisor, que la devuelve sin
    gastar intento), conserva rama y worktree y devuelve True. Si no, no toca nada y devuelve False."""
    if not vitest_sin_terminar(rc, salida):
        return False
    nota = "%s (%s%s): la Mac no da abasto, no es un fallo de la tarea" % (
        VITEST_SIN_TERMINAR, str(salida or "").splitlines()[0][:40], ", tras la reparación" if tras_reparacion else "")
    paso(tid, "tests", resultado="sin_terminar", reparacion=bool(tras_reparacion))
    set_estado(tid, estado="fallo_tests", modelo=modelo, segundos=int(time.time() - t0),
               nota=nota + " (rama conservada)")
    evento("fallo", tid, nota + "; rama ola/%s conservada" % tid)
    limpiar_worktree(tid, borrar_rama=False)
    return True


def _parar_si_tsc_tras_reparar(tid, wt, log, modelo, t0):
    """(SUP1206B) Las pruebas se repararon escribiendo código DESPUÉS de la puerta tsc: se vuelve a pasar.

    El 06-12 MOT1205A tenía tsc en verde (07:04), vitest falló, la reparación metió un TS2322 en
    `conexion.ts` y se integró así (07:08): la CI y la puerta tsc de todas las tareas, en rojo 4 h y media.
    Con errores, una sola reparación (y vitest otra vez, que no la rompa). Si la reparación no tocó nada que
    compile, cuesta un segundo: el diff sin TypeScript no pasa por tsc y GitHub reutiliza el run del mismo árbol.
    Devuelve True si la tarea se para aquí (estado y evento ya puestos; rama conservada)."""
    rc, errs = tsc(wt, log)
    antes = len(errs)
    roto = bool(errs) and str(errs[0]).startswith(TSC_SIN_TERMINAR)
    if errs and not roto:
        evento("aviso", tid, "la reparación de las pruebas dejó %d errores tsc → reparación" % antes)
        latir(tid, "escribiendo", modelo=modelo)
        escribir(
            "Al arreglar las pruebas han quedado estos errores de TypeScript. Corrígelos sin cambiar lo que "
            "comprueban las pruebas ni tocar otros archivos:\n" + "\n".join(errs[:40]),
            modelo, wt, log, timeout=900, tid=tid,
        )
        rc, errs = tsc(wt, log)
        roto = bool(errs) and str(errs[0]).startswith(TSC_SIN_TERMINAR)
        if not errs:
            latir(tid, "tests", modelo=modelo)
            rc, vout = vitest(wt, log)
            if _parar_si_vitest_sin_terminar(tid, rc, vout, modelo, t0, tras_reparacion=True):
                return True
            if rc != 0:
                paso(tid, "tests", resultado="falla", reparacion=True)
                set_estado(tid, estado="fallo_tests", modelo=modelo, segundos=int(time.time() - t0),
                           nota="vitest falla (rama conservada)", fallo_lineas=lineas_de_fallo(vout))
                evento("fallo", tid, "vitest sigue fallando; rama ola/%s conservada" % tid)
                limpiar_worktree(tid, borrar_rama=False)
                return True
    paso(tid, "tsc", errores_antes=antes, errores_despues=len(errs), reparado=bool(antes and not errs), tras="pruebas")
    if not errs:
        return False
    if not roto:
        _anotar_fallido(tid, modelo)
    nota = errs[0][:150] if roto else "%d errores tsc tras reparar las pruebas" % len(errs)
    set_estado(tid, estado="fallo_tsc", modelo=modelo, segundos=int(time.time() - t0),
               nota="%s (rama ola/%s conservada)" % (nota, tid), fallo_lineas=[str(x)[:300] for x in errs[:20]])
    evento("fallo", tid, "%s; rama ola/%s conservada" % (nota, tid))
    limpiar_worktree(tid, borrar_rama=False)
    return True


#: (SUP0411C) Lo que `vitest related` de GitHub (comprobar-nube.yml, paso «pruebas TS») cubre: los .ts/.tsx de
#: src/. Lo de scripts/ (.py) lo cubren aquí las puertas de Python, que siguen corriendo después.
def cubre_github(tocados):
    """PURA (SUP0411C): ¿todo lo que tocó la tarea lo cubre el verde de GitHub (tsc + vitest related de los
    .ts/.tsx de src/)? Un JSON, un .md, una hoja de estilos o package.json pueden romper pruebas que los leen
    sin importarlos (colas-1025.test.ts leía las colas): con ellos, no."""
    tocados = [str(t or "").strip() for t in (tocados or []) if str(t or "").strip()]
    if not tocados:
        return False
    return all((t.startswith("src/") and t.endswith((".ts", ".tsx"))) or (t.startswith("scripts/") and t.endswith(".py"))
               for t in tocados)


def _vitest_con_github(cwd, tocados, log):
    """(SUP0411C + DIR1205B) Tras un vitest que no terminó: si hay un run de GitHub para ESTE mismo árbol
    (de la puerta tsc), espera su veredicto en el paso «pruebas TS». Verde → solo guardas locales.
    Rojo → rojo con detalle. Sin veredicto → None (cae a la lógica antigua de `_VERDE_GITHUB`).
    """
    tid = os.path.basename(cwd.rstrip("/"))
    # Primero intentar con la nueva función que espera el veredicto de GitHub
    veredictos = _esperar_pruebas_github(cwd, tid, log)
    if veredictos is not None:
        estado_ts = veredictos.get("pruebas TS", "no_verdict")
        if estado_ts == "success":
            extras = []
            try:
                ruta_puente = os.path.join(ROOT, "scripts", "puente")
                if ruta_puente not in sys.path:
                    sys.path.insert(0, ruta_puente)
                import alcance_pruebas
                extras = _pruebas_a_sumar(alcance_pruebas, cwd, tocados)
            except Exception:
                extras = [g for g in ("src/lib/genesis/__tests__/sin-node-en-cliente.test.ts",
                                      "src/lib/mando/__tests__/sin-node-en-cliente.test.ts")
                          if os.path.isfile(os.path.join(cwd, g))]
            if extras:
                rc, out = sh(["npx", "vitest", "run"] + list(extras), cwd=cwd, timeout=600, env=env_tsc(), log=log)
                if rc != 0:
                    return rc, out
            evento("aviso", tid, "puerta vitest: GitHub en verde (pruebas TS) → solo guardas locales (%d)" % len(extras))
            return 0, "vitest: GitHub en verde para este árbol (pruebas TS); aquí %d guardas en verde" % len(extras)
        elif isinstance(estado_ts, dict) and estado_ts.get("estado") == "failure":
            detalle = estado_ts.get("detalle", "")
            evento("aviso", tid, "puerta vitest: GitHub en rojo (pruebas TS) · %s" % str(detalle)[:160])
            return 1, "vitest: GitHub en rojo (pruebas TS): %s" % detalle
        elif estado_ts == "failure":
            evento("aviso", tid, "puerta vitest: GitHub en rojo (pruebas TS)")
            return 1, "vitest: GitHub en rojo (pruebas TS)"
        # Si es "skipped", "no_verdict" u otro → caemos a la lógica antigua

    # Fallback: lógica antigua con _VERDE_GITHUB (solo tsc + vitest related del tsc gate)
    verde = _VERDE_GITHUB.get(os.path.realpath(cwd))
    if not verde or not isinstance(verde, dict) or not cubre_github([t for t in (tocados or []) if not es_archivo_basura(t)]):
        return None
    arbol_gh = verde.get("arbol")
    detalle = verde.get("detalle", "")
    arbol, fallo = _foto_del_arbol(cwd, tid)
    if fallo or arbol != arbol_gh:
        return None
    extras = []
    try:
        ruta_puente = os.path.join(ROOT, "scripts", "puente")
        if ruta_puente not in sys.path:
            sys.path.insert(0, ruta_puente)
        import alcance_pruebas
        extras = _pruebas_a_sumar(alcance_pruebas, cwd, tocados)
    except Exception:
        extras = [g for g in ("src/lib/genesis/__tests__/sin-node-en-cliente.test.ts",
                              "src/lib/mando/__tests__/sin-node-en-cliente.test.ts")
                  if os.path.isfile(os.path.join(cwd, g))]
    if extras:
        rc, out = sh(["npx", "vitest", "run"] + list(extras), cwd=cwd, timeout=600, env=env_tsc(), log=log)
        if rc != 0:
            return rc, out
    evento("aviso", tid, "puerta vitest: la Mac no terminó src/lib/__tests__ en 600 s; GitHub pasó tsc y vitest "
           "related de este mismo árbol (%s) y aquí pasan %d más → vale" % (detalle[:100], len(extras)))
    return 0, "vitest: GitHub en verde para este árbol (%s); aquí %d en verde" % (detalle[:100], len(extras))


def vitest(cwd, log):
    if repo_es_python(cwd):
        # pytest solo si el repo trae carpeta de tests propia (no las de terceros en BitNet/).
        candidatos = [
            d
            for d in ("tests", "backend/tests", "backend/app/tests")
            if os.path.isdir(os.path.join(cwd, d))
        ]
        if not candidatos or not shutil.which("pytest"):
            return 0, "sin tests de pytest en este repo"
        with SEM_PESADO, cerrojo("pesado"):
            rc, out = sh(
                ["python3", "-m", "pytest", "-q", "-x"] + candidatos,
                cwd=cwd,
                timeout=600,
                log=log,
            )
        return rc, out
    # (DIR1205B) Primero: si hay un run de GitHub para ESTE mismo árbol (de la puerta tsc),
    # espera su veredicto en el paso «pruebas TS». Verde → no corremos nada pesado aquí
    # (salvo las guardas que GitHub no ve, ya calculadas por `_pruebas_a_sumar`).
    # Rojo → es rojo con el detalle de GitHub. Sin veredicto → caemos a la Mac como hoy.
    tid = os.path.basename(cwd.rstrip("/"))
    veredictos = _esperar_pruebas_github(cwd, tid, log)
    if veredictos is not None:
        estado_ts = veredictos.get("pruebas TS", "no_verdict")
        if estado_ts == "success":
            # Verde en GitHub: solo corremos las guardas que GitHub no ve
            tocados = _tocados_por_la_tarea(cwd, log)
            extras = []
            try:
                ruta_puente = os.path.join(ROOT, "scripts", "puente")
                if ruta_puente not in sys.path:
                    sys.path.insert(0, ruta_puente)
                import alcance_pruebas
                extras = _pruebas_a_sumar(alcance_pruebas, cwd, tocados)
            except Exception:
                extras = [g for g in ("src/lib/genesis/__tests__/sin-node-en-cliente.test.ts",
                                      "src/lib/mando/__tests__/sin-node-en-cliente.test.ts")
                          if os.path.isfile(os.path.join(cwd, g))]
            if extras:
                rc, out = sh(["npx", "vitest", "run"] + list(extras), cwd=cwd, timeout=600, env=env_tsc(), log=log)
                if rc != 0:
                    return rc, out
            evento("aviso", tid, "puerta vitest: GitHub (%.0f s) en verde → solo guardas locales (%d)" % (0, len(extras)))
            return 0, "vitest: GitHub en verde para este árbol; aquí %d guardas en verde" % len(extras)
        elif isinstance(estado_ts, dict) and estado_ts.get("estado") == "failure":
            detalle = estado_ts.get("detalle", "")
            evento("aviso", tid, "puerta vitest: GitHub en rojo · %s" % str(detalle)[:160])
            return 1, "vitest: GitHub en rojo (pruebas TS): %s" % detalle
        elif estado_ts == "failure":
            # Fallo sin detalle estructurado
            evento("aviso", tid, "puerta vitest: GitHub en rojo (pruebas TS)")
            return 1, "vitest: GitHub en rojo (pruebas TS)"
        # Si es "skipped", "no_verdict" u otro → caemos a la Mac
    # (2026-09-16) La puerta corría SOLO `src/lib/__tests__`: 87 archivos de 164.
    # PS8 integró `src/lib/network/culture-discovery.test.ts` en rojo y esa prueba
    # bloqueó quince horas de publicaciones sin que ninguna puerta lo dijera. Ahora
    # una tarea pasa también por las pruebas que ella misma toca.
    tocados = _tocados_por_la_tarea(cwd, log)
    orden = _orden_de_vitest(cwd, tocados)
    with SEM_PESADO, cerrojo("pesado"):
        # Timeout dinámico: 600s base + 0.5s por archivo de test (máx 1200s)
        # Fix VGR-121802: 180-181s era insuficiente → 300s/600s
        # Fix VGR-121815: 300-600s sigue siendo insuficiente en Mac 8GB carga extrema → 600s/1200s
        n_tests = len([f for f in tocados if f.endswith(".test.ts") or f.endswith(".test.tsx")])
        if n_tests == 0:
            n_tests = len([f for f in tocados if "test" in f.lower() and f.endswith(".ts")])
        vitest_timeout = min(1200, 600 + n_tests // 2)
        rc, out = sh(
            orden,
            cwd=cwd,
            timeout=vitest_timeout,
            env=env_tsc(),
            log=log,
        )
        # (SUP0411C) Sin terminar no es rojo: el verde de GitHub de este mismo árbol, si lo hay; si no, se
        # devuelve tal cual («TIMEOUT …») y quien llama no lo «repara» (`vitest_sin_terminar`).
        if vitest_sin_terminar(rc, out):
            con_github = _vitest_con_github(cwd, tocados, log)
            if con_github is None or vitest_sin_terminar(*con_github):
                return rc, out
            rc, out = con_github
        # (2026-09-07, Ola 271, P9C) Si la ola tocó scripts del enjambre, sus tests de
        # pytest también son puerta: P9B se integró (77f7bca) con dos fallos vivos en
        # scripts/enjambre porque aquí solo corría vitest. Se suma el rc: cualquier fallo
        # (vitest o pytest) tumba la puerta.
        # Misma lista que la de arriba: preguntarlo con `main...HEAD` a secas daba
        # vacío aquí (el commit va después de las puertas), así que esta puerta
        # casi nunca llegaba a dispararse.
        # (2026-12-05, DIR1205B) AQUÍ YA NO SE CORRE PYTHON. Desde el 20-09 esta puerta lanzaba, además de
        # vitest, `unittest discover` sobre TODO scripts/puente (y pytest sobre todo scripts/enjambre) con
        # 600 s. La carpeta del puente pasó de 208 a 616 archivos de prueba y ya no termina en ese plazo en
        # la Mac: del 01 al 05-12, 43 de las 59 tareas que tocaron scripts/puente murieron aquí con
        # «TIMEOUT 600s», se le pedía al escritor «arreglar vitest» con ese texto, y acababan en «vitest
        # sigue fallando» sin que su cambio tuviera culpa. Eran justo las de directores, capacidad,
        # autocuración y puertas: el sistema no podía integrar sus propios arreglos.
        # Python tiene su puerta propia inmediatamente después (`_puerta_python`): las pruebas hermanas y
        # las importadoras de lo tocado, con su corredor y un plazo que cabe.
        return rc, out


#: Lo que dice la puerta de Python cuando faltan los medios para correr unas pruebas (no es un fallo de la
#: tarea): `revisor_bloqueadas_logica.clase_de_fallo` lo lee como «medio:dependencias» y no gasta intento.
PREFIJO_SIN_PYTEST = "sin pytest instalado"


def _primera_linea_error(salida):
    """Extrae la primera línea relevante de error de la salida de unittest de Python."""
    if not salida:
        return "error en tests de python"
    lineas = [l.strip() for l in (salida or "").splitlines() if l.strip()]
    if not lineas:
        return "error en tests de python"
    # (2026-10-20, AV1011G-d1) `sh()` escribe «TIMEOUT 120s» cuando agota el plazo. Antes se
    # saltaba esa línea y se devolvía la primera con «Error:» de las pruebas de OTRAS tareas
    # que habían llegado a imprimir («director/orden-tareas: OSError: disco lleno»): la nota
    # culpaba a la tarea de un ruido ajeno y el revisor la clasificaba como `tarea:otro`.
    # Con la palabra TIMEOUT delante, `clase_de_fallo` la lee como fallo del MEDIO (tiempo).
    #
    # (2026-10-20, AV1011G-d1, revisor) …pero SOLO si se agotó la carpeta ENTERA (la suite grande,
    # que sí depende de lo cargada que esté la máquina). Si se agotaron las pruebas de la propia
    # tarea —que tardan segundos— lo normal es un bucle o una espera sin plazo DE LA TAREA: llamarlo
    # «del medio» la reintentaba sin gastar intento, una y otra vez. `_puerta_python` marca ese caso
    # con «TIMEOUT-TAREA» y aquí se dice como lo que es: fallo de la tarea (clase tarea:pruebas).
    for l in lineas:
        if l.startswith("MEMORIA-TAREA "):  # (SUP1219M) la cortó la guardia de memoria: es de la tarea, como un bucle
            return l[len("MEMORIA-TAREA "):][:120]
        if l.startswith("TIMEOUT-TAREA "):
            partes = l.split(" ", 2)
            plazo = partes[1] if len(partes) > 1 else ""
            pruebas = [os.path.basename(x) for x in (partes[2].split() if len(partes) > 2 else [])]
            nombres = ", ".join(pruebas[:2]) + (" y %d más" % (len(pruebas) - 2) if len(pruebas) > 2 else "")
            return ("las pruebas de la tarea (%s) siguen sin acabar a los %s: fallo de la tarea, no del medio" % (nombres or "?", plazo))[:120]
    # (2026-10-20, AV1011G-d1, revisor) Las líneas «TIMEOUT …» y las de FAIL/ERROR se leen EN ORDEN, no
    # unas antes que otras: si la pasada por alcance falla de verdad (FAIL) y la de la carpeta entera
    # agota los 600 s, la nota decía «TIMEOUT 600s… no es un fallo de la tarea» y el revisor la
    # reintentaba sin gastar intento, tapando el fallo real. `_puerta_python` pone delante la salida
    # de las pasadas que fallaron de verdad (ver `_orden_de_salidas`); dentro de una pasada que se
    # agotó, «TIMEOUT» va ANTES que el ruido que alcanzó a imprimir (lo escribe así `sh`).
    for l in lineas:
        if l.startswith("TIMEOUT "):
            return ("%s: las pruebas de Python no terminaron a tiempo (tiempo agotado, no es un fallo de la tarea)" % l)[:120]
        if l.startswith(PREFIJO_SIN_PYTEST):
            return l[:120]
        if any(
            l.startswith(p)
            for p in (
                "FAIL:",
                "FAILED ",  # resumen de pytest: «FAILED ruta::prueba - motivo» (antes salía «==== FAILURES ====»)
                "ERROR:",
                "SyntaxError:",
                "ImportError:",
                "ModuleNotFoundError:",
                "AssertionError:",
            )
        ):
            return l[:120]
    for l in lineas:
        if l.startswith("Traceback"):
            return l[:120]
    for l in lineas:
        if "Error:" in l or "FAIL" in l or "FAILED" in l:
            return l[:120]
    return lineas[0][:120]


def orden_de_pruebas(directorio, python_bin="python3", archivos=None, raiz=None, corredor="unittest",
                     pythonpath_previo=None):
    """PURA: con qué se prueba cada directorio. Cada uno con SU corredor, no con el de al lado.

    (2026-09-22, MEDIDO) Aquí se iba a la basura el trabajo de la nube entera. Esta puerta
    corría `unittest discover` sobre `scripts/enjambre`, y ahí viven pruebas escritas para
    PYTEST —`test_revisores.py` usa `@pytest.fixture(autouse=True)`—. unittest no ejecuta
    fixtures de pytest, así que `self.salud` no existía y saltaban siete errores:

        AttributeError: 'CandidatosTest' object has no attribute 'salud'
        ERROR: test_excluye_agotados_y_enfriandose (test_revisores.CandidatosTest…)

    Con pytest ese mismo archivo da 10 passed. Resultado: CUALQUIER tarea que tocara algo
    de `scripts/enjambre/` moría en su puerta por una prueba que en la Mac estaba verde, sin
    que tuviera nada que ver con lo que había hecho. Medido el 22-09: las cinco tareas de la
    cola de la nube de las 10:03 —TK1c, c313_QW4, c313_QW6, RM3, RM4— con el MISMO
    `fallo_tests`, y ocho runs de la nube «success» de 45 minutos que dejaron dos commits.

    (2026-10-20, AV1011G-d1) Con `archivos` solo corren esas pruebas (la puerta por alcance, ver
    `alcance_pruebas.pruebas_python_a_sumar`); sin ellas, la carpeta entera como siempre. Dos
    cosas MEDIDAS del modo «por archivo»:

    - `python -m unittest scripts/puente/test_x.py` NO mete la carpeta del test en sys.path (el
      `discover -s <carpeta>` de siempre sí). De las 52 pruebas de scripts/puente que hacen
      `import modulo` sin tocar sys.path, 29 daban ModuleNotFoundError: un rojo falso que le
      tiraba la tarea al revisor. Por eso la orden lleva `PYTHONPATH=<carpeta>` (absoluto si se
      da `raiz`: una prueba que hace chdir no lo pierde; sumado a `pythonpath_previo`, el PYTHONPATH
      con el que correrá el hijo —quien llama lo toma de `entorno_hijo()`—: aquí no se lee el entorno).
    - Una prueba con funciones `def test_…` sueltas (pytest) bajo unittest da «Ran 0 tests … OK»:
      un verde que no comprobó nada. Con `corredor="pytest"` (lo decide
      `alcance_pruebas.necesita_pytest`) corre con pytest, que ejecuta también las TestCase.
    """
    if str(directorio).rstrip("/").endswith("scripts/enjambre"):
        return [python_bin, "-m", "pytest", *(archivos or [directorio]), "-q"]
    if archivos:
        carpeta = os.path.join(raiz, directorio) if raiz else directorio
        ruta = carpeta + os.pathsep + pythonpath_previo if pythonpath_previo else carpeta
        modulo = ["pytest", "-q"] if corredor == "pytest" else ["unittest", "-q"]
        return ["env", "PYTHONPATH=" + ruta, python_bin, "-m", *modulo, *archivos]
    return [
        python_bin,
        "-m",
        "unittest",
        "discover",
        "-s",
        directorio,
        "-p",
        "test_*.py",
    ]


#: Plazos de la puerta de Python (2026-10-20, AV1011G-d1). Las pruebas que la tarea toca caben de
#: sobra en 120 s; una carpeta ENTERA no: scripts/puente son 2813 pruebas y tardan ~370 s
#: (medido). El plazo de 120 s sobre la carpeta entera era lo que dejaba sin salida a toda tarea
#: de Python (rc=124 «TIMEOUT 120s» con un cambio de una línea).
#: Fix VGR-121802: 120s → 900s carpeta entera, 1200s máx
#: Fix VGR-121815: 900s/1200s insuficiente en Mac 8GB carga extrema (TIMEOUT 900s observado AF3015D14) → 1800s/2400s
PLAZO_PUERTA_PY_S = 120
PLAZO_PUERTA_PY_COMPLETA_S = 1800
SEGUNDOS_POR_PRUEBA_PY = 40
PLAZO_PUERTA_PY_MAX_S = 2400
#: Límite de archivos de prueba para correr la carpeta entera (DIR1205B): si hay más,
#: corren solo las pruebas de alcance (hermanas + importadoras directas) con plazo proporcional.
TOPE_CARPETA_ENTERA_ARCHIVOS = 150


def plazo_por_alcance(n_archivos):
    """PURA: plazo de una orden por alcance. Hasta 3 archivos, los 120 s de siempre (y un TIMEOUT ahí
    sigue siendo culpa de la tarea); con más, 40 s por archivo y como mucho 900 s (ahí es del medio)."""
    try:
        n = int(n_archivos or 0)
    except (TypeError, ValueError):
        n = 0
    return max(PLAZO_PUERTA_PY_S, min(PLAZO_PUERTA_PY_MAX_S, SEGUNDOS_POR_PRUEBA_PY * n))


def _ordenes_puerta_python(wt, py_tocados, python_bin):
    """Qué correr en la puerta de Python y con qué plazo: [(orden, plazo_s)].

    La decisión vive en `scripts/puente/alcance_pruebas.pruebas_python_a_sumar` (puro y con
    pruebas): la prueba hermana de cada .py tocado y las que lo importan; la carpeta entera solo
    si lo tocado lo importan muchas pruebas (p. ej. este orquestador). Un .py sin ninguna prueba
    solo se comprueba que compila (y la salida lo dice: no se finge una cobertura que no hay).
    Si no se puede importar el módulo de alcance, se cae a las carpetas enteras de siempre, pero
    con plazo de carpeta entera: peor cobertura de tiempo, nunca un falso rojo por TIMEOUT.

    Cada orden por alcance lleva `PYTHONPATH=<carpeta>` (absoluto, sobre el worktree) y su corredor:
    unittest, o pytest para las pruebas de funciones sueltas (ver `orden_de_pruebas`). Medido el
    2026-10-20 sobre los 208 archivos de prueba de Python del repo, cada uno con su orden real:
    todos en verde salvo lo que dependía del disco de quien los corría.
    """

    def carpetas_enteras():
        dirs = ["scripts/puente"]
        if any(r.startswith("scripts/enjambre/") for r in py_tocados):
            dirs.append("scripts/enjambre")
        return [(orden_de_pruebas(d, python_bin), PLAZO_PUERTA_PY_COMPLETA_S) for d in dirs]

    def listar(carpeta):
        try:
            return os.listdir(os.path.join(wt, carpeta))
        except OSError:
            return []

    def leer(ruta):
        try:
            with open(os.path.join(wt, ruta), encoding="utf-8", errors="replace") as f:
                return f.read()
        except OSError:
            return ""

    try:
        # El orquestador corre desde la raíz del repo o desde una copia (~/.local/bin): se busca
        # el módulo en la raíz y, si no, al lado de este archivo.
        for ruta_puente in (
            os.path.join(ROOT, "scripts", "puente"),
            os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "puente"),
        ):
            if os.path.isfile(os.path.join(ruta_puente, "alcance_pruebas.py")):
                if ruta_puente not in sys.path:
                    sys.path.insert(0, ruta_puente)
                break
        import alcance_pruebas

        plan = alcance_pruebas.pruebas_python_a_sumar(py_tocados, listar, leer)
        # Cada archivo de prueba con SU corredor (unittest o pytest): ver `orden_de_pruebas`.
        reparto = {
            carpeta: (
                {"unittest": [], "pytest": list(pruebas)}  # scripts/enjambre es todo pytest
                if carpeta.rstrip("/").endswith("scripts/enjambre")
                else alcance_pruebas.repartir_por_corredor(pruebas, leer)
            )
            for carpeta, pruebas in plan["por_carpeta"].items()
        }
    except Exception:
        return carpetas_enteras()

    previo = entorno_hijo().get("PYTHONPATH")  # el del hijo que ejecutará la orden (`sh` usa `entorno_hijo`)
    ordenes = []
    # DIR1205B: la carpeta entera solo si cabe en su plazo (ver TOPE_CARPETA_ENTERA_ARCHIVOS); si no, las
    # hermanas e importadoras directas de lo tocado, que `plan["por_carpeta"]` ya trae.
    enteras = [
        c for c in plan["completas"]
        if sum(1 for n in listar(c) if alcance_pruebas.es_prueba_py(n)) <= TOPE_CARPETA_ENTERA_ARCHIVOS
    ]
    for carpeta in enteras:
        ordenes.append((orden_de_pruebas(carpeta, python_bin), PLAZO_PUERTA_PY_COMPLETA_S))
    for carpeta in plan["por_carpeta"]:
        if carpeta in enteras:
            continue
        for corredor in ("unittest", "pytest"):
            if reparto[carpeta][corredor]:
                ordenes.append((
                    orden_de_pruebas(carpeta, python_bin, reparto[carpeta][corredor], raiz=wt, corredor=corredor,
                                     pythonpath_previo=previo),
                    plazo_por_alcance(len(reparto[carpeta][corredor])),
                ))
    if plan["sin_prueba"]:
        # ast.parse no escribe nada en el árbol de trabajo (py_compile deja .pyc).
        comprobar = (
            "import ast, sys\n"
            "for f in sys.argv[1:]:\n"
            "    ast.parse(open(f, encoding='utf-8').read(), f)\n"
            "print('sin pruebas propias: solo se comprobo que compilan:', ', '.join(sys.argv[1:]))"
        )
        ordenes.append(([python_bin, "-c", comprobar] + plan["sin_prueba"], PLAZO_PUERTA_PY_S))
    return ordenes


def _juzgar_pasada_python(orden, plazo, rc, out):
    """PURA (2026-10-20, AV1011G-d1, revisor): lo que `sh` dijo de UNA pasada de la puerta, dicho
    como lo que es. Devuelve (rc, salida).

    Si se agotó el plazo de las pruebas DE LA TAREA (`PLAZO_PUERTA_PY_S`): tardan segundos, así que
    es casi siempre un bucle o una espera sin plazo de la tarea. Se marca «TIMEOUT-TAREA» para que
    `_primera_linea_error` lo diga como fallo de la tarea; si lo tratara como del medio, el
    revisor la reintentaría sin gastar intento, sin fin. Solo el plazo de la carpeta ENTERA
    (`PLAZO_PUERTA_PY_COMPLETA_S`) sigue siendo un fallo del medio.

    A propósito NO se tumba un «Ran 0 tests … OK» de unittest: hay pruebas-guion que comprueban al
    importarse y salen con `sys.exit(1)` si algo falla (scripts/puente/test_telegram_puente.py: 16
    comprobaciones, 0 «tests»). El verde vacío de verdad —funciones `def test_…` bajo unittest— se
    evita antes, eligiendo pytest para esos archivos (`alcance_pruebas.necesita_pytest`).

    Desde Python 3.12, ese mismo «Ran 0 tests» sale con rc 5 y «NO TESTS RAN» (la Mac va con 3.14;
    el contenedor, con 3.11 y rc 0). Un guion que falla sale con `sys.exit(1)` al importarse, o sea
    rc 1: el rc 5 de unittest solo dice «no hubo métodos test_», así que vale lo mismo que en 3.11.
    El rc 5 de PYTEST («no tests collected») NO se toca: ahí sí es un verde vacío.
    """
    pruebas = [a for a in orden if str(a).endswith(".py")]
    if rc == 124 and plazo == PLAZO_PUERTA_PY_S and out.startswith("TIMEOUT "):
        resto = out.split("\n", 1)[1] if "\n" in out else ""
        return rc, "TIMEOUT-TAREA %ss %s\n%s" % (plazo, " ".join(pruebas), resto)
    if rc == 5 and not _usa_pytest(orden) and "unittest" in [str(a) for a in orden] \
            and "Ran 0 tests" in out and "NO TESTS RAN" in out:
        return 0, out
    return rc, out


def _usa_pytest(orden):
    """PURA: ¿esta orden de la puerta corre sus pruebas con pytest (`python -m pytest …`)?"""
    orden = [str(a) for a in orden]
    return "-m" in orden[:-1] and orden[orden.index("-m") + 1] == "pytest"


def _hay_pytest(python_bin):
    """¿Puede ESTE python importar pytest? Se pregunta al intérprete que va a correr las pruebas
    (`python_bin`), no al del orquestador. La puerta de vitest hace lo mismo con `shutil.which`."""
    try:
        r = subprocess.run([python_bin, "-c", "import pytest"], capture_output=True, timeout=30,
                           env=entorno_hijo())
        return r.returncode == 0
    except Exception:
        return False


def _nota_sin_pytest(orden):
    """PURA: la salida de una orden de pytest que no se pudo correr. Empieza por PREFIJO_SIN_PYTEST (lo
    reconoce `_primera_linea_error` y `clase_de_fallo` la lee como fallo del MEDIO: falta algo en esta
    máquina, no es un fallo de la tarea) y dice cuántas pruebas se quedaron sin correr."""
    pruebas = [str(a) for a in orden if str(a).endswith(".py") or str(a).rstrip("/").endswith("scripts/enjambre")]
    nombres = [os.path.basename(x.rstrip("/")) for x in pruebas]
    return "%s: no se pudieron correr %d pruebas (%s): falta pytest en este medio, no es un fallo de la tarea" % (
        PREFIJO_SIN_PYTEST, len(pruebas), ", ".join(nombres[:2]) + (" y %d más" % (len(nombres) - 2) if len(nombres) > 2 else ""))


def _orden_de_salidas(resultados):
    """PURA: [(rc, salida)] de las pasadas → salidas en el orden en que se leerá la nota del fallo.
    Primero lo que falló DE VERDAD (rc≠0 y no se agotó el plazo ni faltó un medio), luego lo que no
    se pudo saber por el medio (TIMEOUT, sin pytest) y al final lo que salió bien. El orden de
    llegada se conserva dentro de cada grupo. Sin esto, un TIMEOUT de la carpeta entera tapaba el
    FAIL real de las pruebas de la tarea."""

    def grupo(r):
        rc, out = r
        if rc == 0:
            return 2
        return 1 if (out.startswith("TIMEOUT") or out.startswith(PREFIJO_SIN_PYTEST)) else 0

    return [out for _, out in sorted(resultados, key=grupo)]


def _puerta_python(wt, tid=None, log=None):
    """Tercera puerta condicional (p321Jc): pruebas de Python de lo que la tarea tocó.

    - Si entre los archivos que la tarea cambió hay algún .py, corre SUS pruebas (la hermana de
      cada módulo y las que lo importan, en su carpeta: scripts/puente, scripts/enjambre,
      scripts/protomolecula, servicios/…; ver `_ordenes_puerta_python`). La carpeta entera solo
      si lo tocado lo importan muchas pruebas. Con pytest para scripts/enjambre y unittest para el
      resto (`orden_de_pruebas`, que es donde está la razón y el destrozo que causaba).
    - (2026-10-20, AV1011G-d1) Antes corría SIEMPRE `unittest discover -s scripts/puente` con 120 s:
      la carpeta tarda ~370 s, así que ninguna tarea de Python pasaba y la nota era ruido ajeno.
    - (2026-10-20, AV1011G-d1, revisor) Si una orden necesita pytest y este python no lo tiene, NO
      se corre ni se da por buena: la salida dice «sin pytest instalado: no se pudieron correr N
      pruebas» y la puerta queda en rojo, pero como fallo del MEDIO (no gasta intento de la tarea).
      Antes la nota era «No module named pytest», que se leía como fallo de la tarea.
    - (DIR1205B) Primero: si hay un run de GitHub para ESTE mismo árbol (de la puerta tsc),
      espera su veredicto en el paso «pruebas del puente». Verde → no corremos nada pesado aquí.
      Rojo → es rojo con el detalle de GitHub. Sin veredicto → caemos a la Mac como hoy.
    - Se ejecuta sobre el worktree de la tarea (wt).
    - Si python3 no existe o la suite no se puede lanzar, avisa en el canal y no bloquea.
    """
    tocados = _tocados_por_la_tarea(wt, log)
    py_tocados = [f for f in tocados if f.endswith(".py")]
    py_tocados = [f for f in py_tocados if os.path.isfile(os.path.join(wt, f))]
    if not py_tocados:
        return 0, ""

    # (DIR1205B) Verificar si hay veredicto de GitHub para este árbol
    tid_str = tid or os.path.basename(wt.rstrip("/"))
    veredictos = _esperar_pruebas_github(wt, tid_str, log)
    if veredictos is not None:
        estado_py = veredictos.get("pruebas del puente", "no_verdict")
        if estado_py == "success":
            evento("aviso", tid_str, "puerta python: GitHub en verde → no se corren pruebas locales")
            return 0, "python: GitHub en verde para este árbol (pruebas del puente)"
        elif isinstance(estado_py, dict) and estado_py.get("estado") == "failure":
            detalle = estado_py.get("detalle", "")
            evento("aviso", tid_str, "puerta python: GitHub en rojo · %s" % str(detalle)[:160])
            return 1, "python: GitHub en rojo (pruebas del puente): %s" % detalle
        elif estado_py == "failure":
            evento("aviso", tid_str, "puerta python: GitHub en rojo (pruebas del puente)")
            return 1, "python: GitHub en rojo (pruebas del puente)"
        # Si es "skipped", "no_verdict" u otro → caemos a la Mac

    resultados = []
    python_bin = shutil.which("python3") or "python3"
    ordenes = _ordenes_puerta_python(wt, py_tocados, python_bin)
    sin_pytest = any(_usa_pytest(o) for o, _ in ordenes) and not _hay_pytest(python_bin)

    for orden, plazo in ordenes:
        if sin_pytest and _usa_pytest(orden):
            resultados.append((1, _nota_sin_pytest(orden)))
            continue
        try:
            rc, out = sh(orden, cwd=wt, timeout=plazo, log=log)
            rc, out = _juzgar_pasada_python(orden, plazo, rc, out or "")
            resultados.append((rc, out or ""))
        except Exception as e:
            msg = "puerta python no se pudo lanzar (%s): %s" % (" ".join(map(str, orden))[:80], e)
            try:
                evento("aviso", tid or "", msg)
            except Exception:
                pass
            if log:
                try:
                    log(msg)
                except Exception:
                    pass
            return 0, msg

    rc_total = next((rc for rc, _ in resultados if rc != 0), 0)
    return rc_total, "\n".join(_orden_de_salidas(resultados))


def _reparar_puerta_python(tid, wt, log, modelo, salida):
    """(SUP1219D) Las pruebas de Python en rojo también tienen UNA reparación con el error delante, como vitest.

    Sin ella el rojo cerraba la tarea y, al reabrirla el director, «la rama ya lleva trabajo previo; salto a tsc» la
    traía otra vez a esta puerta sin que nadie escribiera: el 19-12 A503DDFBB y AAB6258D0 repitieron el mismo FAIL una
    y otra vez (hasta 8 reintentos gratis) con la publicación parada. Un rojo del MEDIO (no acabó a tiempo, no hay
    pytest) no se arregla escribiendo: se devuelve igual. → (rc, salida) de la puerta después de reparar."""
    nota = _primera_linea_error(salida)
    if nota.startswith(("TIMEOUT ", PREFIJO_SIN_PYTEST)):
        return 1, salida
    evento("aviso", tid, "pruebas de Python en rojo → reparación (%s)" % nota)
    latir(tid, "escribiendo", modelo=modelo)
    escribir(
        "Estas pruebas de Python fallan con tus cambios en el worktree. Corrige el código (o la prueba, si el cambio de "
        "comportamiento es el pedido) sin tocar otros archivos. Arregla TODAS las que fallan, no solo la primera:\n"
        + (salida or "")[-4000:],
        modelo, wt, log, timeout=900, tid=tid,
    )
    latir(tid, "tests", modelo=modelo)
    rc, salida = _puerta_python(wt, tid, log)
    paso(tid, "tests-python", resultado="ok" if rc == 0 else "falla", reparacion=True)
    return rc, salida


def _puerta_rust(wt, tid=None, log=None):
    """Puerta Rust (ENJ1126A): nada que toque native/ entra en main sin cargo check en verde.

    - Si entre los archivos que la tarea cambió hay alguno bajo native/, corre `cargo check`
      sobre el crate correspondiente. Si hay errores, la puerta falla y la tarea no se integra.
    - (2026-11-26) Si no toca native/, la puerta pasa automáticamente (no hay Rust que revisar).
    - (2026-11-26) En la Mac, si el cambio toca native/ y no hay sello de cargo check en verde
      desde la nube (sha con cargo check aprobado), la tarea vuelve a la nube con el motivo.
    - El worktree `wt` ya debe tener el main de antes + los cherry-picks aplicados.
    """
    tocados = _tocados_por_la_tarea(wt, log)
    native_tocados = [f for f in tocados if f.startswith("native/")]
    if not native_tocados:
        return 0, ""
    # Ejecutar cargo check en el worktree
    import shutil
    cargo_check = shutil.which("cargo") or "cargo"
    # Usar el heap de tsc para no morir de memoria en la Mac
    memoria = "--max-old-space-size=%d" % TSC_HEAP_MB
    result = subprocess.run(
        [cargo_check, "check", "--no-default-features", "--target", "linux"]
        + ([memoria] if memoria else []),
        capture_output=True, text=True, timeout=300,
        cwd=wt,
        env={**os.environ, "RUSTFLAGS": "--edition 2021"},
    )
    rc = result.returncode
    out = (result.stdout or "") + (result.stderr or "")
    if rc != 0:
        detalle = out or "cargo check falló sin mensaje"
        return 1, ("cargo check: " + detalle[-800:] if detalle else "cargo check falló")
    return 0, "cargo check en verde"


def _norma_ruta(ruta):
    """Normaliza una ruta para comparar (2026-09-07, Ola 261, P8): quita espacios y comillas
    de git, y deja './a.ts' como 'a.ts' (os.path.normpath). Los pedidos de la cola pueden
    venir con './' inicial, pero git nunca escribe rutas así: sin normalizar, el mismo
    archivo salía a la vez como faltante y como extra."""
    ruta = (ruta or "").strip().strip('"')
    if not ruta:
        return ""
    return os.path.normpath(ruta)


def alcance_tarea(t, wt):
    """Puerta de alcance (2026-09-06, Ola 259, E2): compara los archivos que la tarea pedía
    tocar (`t["archivos"]`) con los tocados de verdad en el worktree (commits sobre main +
    cambios sin commit). El 2026-09-06 se integraron DOS tareas a medias sin que el revisor
    se diera cuenta (V8/255 y N2/258). Función pura: solo recibe `wt` y lanza git a mano,
    para poder probarla desde un repo temporal sin montar el orquestador entero.
    Un pedido que ya existía y no cambió cuenta como faltante: no sabemos si debía cambiar
    y el modelo lo aclarará. `extra` ordenado para que el resultado sea determinista.
    (2026-09-07, Ola 261, P8) `-uall` + normalización: git status lista una carpeta nueva
    sin rastrear como «?? carpeta/» y los archivos pedidos dentro de ella contaban como
    faltantes aunque existieran (falso positivo que frenó a AP1 pidiendo visto bueno);
    además un pedido terminado en «/» es una carpeta: se cumple si se tocó algo dentro."""
    pedidos, carpetas, orden = [], [], []
    for crudo in t.get("archivos") or []:
        texto = str(crudo).strip()
        es_carpeta = texto.endswith("/")
        norma = _norma_ruta(texto)
        if not norma:
            continue
        orden.append(norma)
        # Se guarda por separado porque la forma de cumplir es distinta: una carpeta se
        # cumple con cualquier archivo dentro; un archivo, tocándolo (o cayendo en la carpeta).
        (carpetas if es_carpeta else pedidos).append(norma)
    tocados = []

    def _git(*args):
        p = subprocess.run(
            ["git"] + list(args), cwd=wt, capture_output=True, text=True, timeout=60
        )
        return p.stdout or ""

    for l in _git("diff", "--name-only", "main...HEAD").splitlines():
        r = _norma_ruta(l)
        if r:
            tocados.append(r)
    # --porcelain -uall cuenta lo que aún no tiene commit y lista CADA archivo sin rastrear
    # (no la carpeta que los contiene). En renombrados «XY vieja -> nueva» se queda con nueva.
    for l in _git("status", "--porcelain", "-uall").splitlines():
        ruta = l[3:] if len(l) > 3 else ""
        if " -> " in ruta:
            ruta = ruta.split(" -> ")[-1]
        r = _norma_ruta(ruta)
        if r:
            tocados.append(r)
    tocados = sorted(set(tocados))

    def _en_carpeta_pedida(ruta):
        return any(ruta == c or ruta.startswith(c + "/") for c in carpetas)

    # (SUP1129A, 29-11) Un pedido sin «/» final también puede ser una carpeta (`src/lib/malla`,
    # `scripts/puente`): se cumple si se tocó algo dentro, y lo de dentro no cuenta como extra.
    # Antes salía «TAREA INCOMPLETA: faltan src/lib/malla» en cada intento de NFC1126E-d2.
    def _dentro_de_un_pedido(ruta):
        return any(ruta.startswith(p + "/") for p in pedidos)

    # Un pedido de archivo falta si no está tocado, ni cae dentro de una carpeta pedida, ni
    # tiene nada tocado dentro (era una carpeta).
    faltan = [
        p
        for p in pedidos
        if p not in tocados
        and not _en_carpeta_pedida(p)
        and not any(t.startswith(p + "/") for t in tocados)
    ]
    # Una carpeta pedida falta si ningún tocado vive dentro de ella.
    faltan += [
        c for c in carpetas if not any(t == c or t.startswith(c + "/") for t in tocados)
    ]
    # extra: tocados fuera de todo lo pedido (archivo o carpeta), en orden determinista.
    pedidos_todos = set(pedidos) | set(carpetas)
    extra = [
        t
        for t in tocados
        if t not in pedidos_todos and not _en_carpeta_pedida(t) and not _dentro_de_un_pedido(t)
    ]
    return {"pedidos": orden, "tocados": tocados, "faltan": faltan, "extra": extra}


#: (SUP0411D) Plazo de `git worktree add` (antes 120 s). Si aun así se corta, `_completar_add_cortado` sigue.
WORKTREE_ADD_S = int(os.environ.get("STARSEED_WORKTREE_ADD_S", "600"))


def _add_cortado(wt):
    """(SUP0411D) ¿Su registro sigue «locked» con motivo «initializing»? Es lo que deja un `git worktree add`
    cortado (el plazo de `sh` mata a git a mitad del checkout): la carpeta a medias y sin índice. El 04-11
    MVD1027F-d3b tenía 3 025 de 8 289 archivos y un índice de 65 bytes, y `worktree()` la daba por buena:
    la tarea corría tsc y vitest sobre un árbol al que le faltaba casi todo."""
    rc, gd = sh(["git", "rev-parse", "--git-dir"], cwd=wt, timeout=30)
    gd = (gd or "").strip()
    if rc != 0 or not gd:
        return False
    if not os.path.isabs(gd):
        gd = os.path.join(wt, gd)
    try:
        with open(os.path.join(gd, "locked"), encoding="utf-8") as f:
            return f.read().strip() == "initializing"
    except OSError:
        return False


def _completar_add_cortado(tid, wt):
    """(SUP0411D) Termina un `worktree add` cortado SIN pisar nada. Si al índice le faltan entradas de HEAD, se
    rehace desde HEAD (no toca archivos); luego `checkout-index` escribe SOLO los que faltan (sin -f no pisa
    los que ya están, aunque el agente los haya cambiado) y se quita el bloqueo. Su rc no vale de veredicto
    («already exists» sale ≠ 0): lo que cuenta es que `ls-files --deleted` quede vacío. Si el plazo vuelve a
    cortar, RuntimeError («worktree: …», medio:worktree) y la vuelta siguiente sigue donde quedó."""
    # Los textos dicen «no se pudo preparar worktree»: `clase_de_fallo` los lee como medio:worktree.
    rc_i, en_indice = sh(["git", "ls-files"], cwd=wt, timeout=120)
    rc_h, en_head = sh(["git", "ls-tree", "-r", "--name-only", "HEAD"], cwd=wt, timeout=120)
    if rc_i != 0 or rc_h != 0:
        raise RuntimeError("no se pudo preparar worktree (add cortado: no pude leer su índice); "
                           "rama y archivos conservados")
    if set(en_head.splitlines()) - set(en_indice.splitlines()):
        rc, _ = sh(["git", "read-tree", "HEAD"], cwd=wt, timeout=300)
        if rc != 0:
            raise RuntimeError("no se pudo preparar worktree (add cortado: no pude rehacer su índice, rc=%s); "
                               "rama y archivos conservados" % rc)
    sh(["git", "checkout-index", "-a", "-q", "-u"], cwd=wt, timeout=WORKTREE_ADD_S)
    rc, faltan = sh(["git", "ls-files", "--deleted"], cwd=wt, timeout=120)
    faltan = [l for l in (faltan or "").splitlines() if l.strip()]
    if rc != 0 or faltan:
        raise RuntimeError("no se pudo preparar worktree (add cortado: aún faltan %s archivo(s), sigue en la "
                           "próxima vuelta); rama y archivos conservados" % (len(faltan) if rc == 0 else "?"))
    sh(["git", "worktree", "unlock", wt], cwd=ROOT, timeout=60)
    evento("aviso", tid, "worktree: el «add» anterior quedó cortado; terminado sin pisar nada")


def _primera_linea(salida):
    """La respuesta de `git rev-parse`/`symbolic-ref`: sh() pega stderr DETRÁS de stdout, así que un aviso de
    git (rc 0) no puede contar como parte de la ruta o de la rama."""
    return next((l.strip() for l in str(salida or "").splitlines() if l.strip()), "")


def _apartar_sin_registro(tid, wt):
    """Si `.git/worktrees/<…>` de NUESTRO repo ya no existe (registro podado), la carpeta queda huérfana y la
    tarea fallaba para siempre. Se MUEVE (nunca se borra) a `_sin_registro/` para rehacerla desde su rama."""
    try:
        with open(os.path.join(wt, ".git"), encoding="utf-8") as f:
            linea = f.read().strip()
    except (OSError, UnicodeDecodeError):
        return False
    if not linea.startswith("gitdir:"):
        return False
    admin = os.path.realpath(os.path.join(wt, linea[len("gitdir:"):].strip()))
    rc, comun = sh(["git", "rev-parse", "--git-common-dir"], cwd=ROOT, timeout=30)
    if rc or not _primera_linea(comun):
        return False
    registros = os.path.realpath(os.path.join(ROOT, _primera_linea(comun), "worktrees"))
    if os.path.dirname(admin) != registros or os.path.lexists(admin):
        return False
    base = os.path.join(os.path.dirname(wt), "_sin_registro")
    os.makedirs(base, exist_ok=True)
    destino = os.path.join(base, "%s-%d" % (tid, time.time_ns()))
    os.rename(wt, destino)
    evento("aviso", tid, "worktree sin registro en git: carpeta apartada en %s; se rehace desde su rama" % destino)
    return True


def worktree(tid):
    """Reutiliza trabajo válido; nunca destruye cambios para preparar una tarea."""
    if not isinstance(tid, str) or not re.fullmatch(r"[A-Za-z0-9_-]+", tid):
        raise RuntimeError("identificador de tarea inválido")
    wt = os.path.join(os.path.realpath(WT_BASE), tid)
    if os.path.islink(wt):
        raise RuntimeError("worktree enlazado: se conserva sin usarlo")
    os.makedirs(WT_BASE, exist_ok=True)
    rama = "ola/" + tid
    if os.path.isfile(os.path.join(wt, ".git")):
        _apartar_sin_registro(tid, wt)
    if os.path.lexists(wt):
        if not os.path.isfile(os.path.join(wt, ".git")):
            raise RuntimeError(
                "directorio sin worktree Git: conservado para recuperación"
            )
        rc, cima = sh(["git", "rev-parse", "--show-toplevel"], cwd=wt, timeout=30)
        if rc == 124:  # (VGR-122408) Mac cargada: un plazo agotado no dice nada del worktree
            rc, cima = sh(["git", "rev-parse", "--show-toplevel"], cwd=wt, timeout=180)
        if rc or os.path.realpath(_primera_linea(cima)) != wt:
            raise RuntimeError("raíz Git no verificada: worktree conservado (rc=%s: %s)"
                               % (rc, " ".join(str(cima).split())[:100]))
        comunes = []
        for base in (ROOT, wt):
            rc, comun = sh(
                ["git", "rev-parse", "--git-common-dir"], cwd=base, timeout=30
            )
            if rc or not comun.strip():
                raise RuntimeError(
                    "repositorio común no verificado: worktree conservado"
                )
            comunes.append(os.path.realpath(os.path.join(base, _primera_linea(comun))))
        rc, actual = sh(["git", "symbolic-ref", "--short", "HEAD"], cwd=wt, timeout=30)
        if comunes[0] != comunes[1] or rc or _primera_linea(actual) != rama:
            raise RuntimeError("repositorio o rama ajenos: worktree conservado")
        # (SUP0411D) Un `worktree add` cortado deja la carpeta a medias: se termina antes de usarla.
        if _add_cortado(wt):
            _completar_add_cortado(tid, wt)
    else:
        rc, _ = sh(
            ["git", "show-ref", "--verify", "--quiet", "refs/heads/" + rama],
            cwd=ROOT,
            timeout=30,
        )
        if rc not in (0, 1):
            raise RuntimeError("no se pudo verificar la rama: no se crea worktree")
        orden = (
            ["git", "worktree", "add", wt, rama]
            if rc == 0
            else ["git", "worktree", "add", "-b", rama, wt, "HEAD"]
        )
        # (SUP0411D) 120 s no daban para sacar los ~8 300 archivos con la Mac a carga 50–60 (MVD1027F-d3,
        # MVD1027F-d3b, IMG1102Db y LNN1028I2 quedaron «locked: initializing»). Más plazo y, si aun así se
        # corta, se termina aquí mismo lo que quedó (cada vuelta avanza; no se empieza de cero).
        rc, out = sh(orden, cwd=ROOT, timeout=WORKTREE_ADD_S)
        if rc != 0 and os.path.isfile(os.path.join(wt, ".git")) and _add_cortado(wt):
            _completar_add_cortado(tid, wt)
        elif rc != 0:
            raise RuntimeError(
                "no se pudo preparar worktree; rama y archivos conservados"
            )
    for enlace in ("node_modules", ".env.local"):
        src, dst = os.path.join(ROOT, enlace), os.path.join(wt, enlace)
        if os.path.exists(src) and not os.path.lexists(dst):
            os.symlink(src, dst)
    return wt


# ── SIS1205B: una sucesora continúa la rama de su madre ─────────────────────
_LINEA_DE_FALLO = re.compile(r"(error TS\d+|AssertionError|\b\w*Error:|^\s*[×✗✕❯]\s|\bFAIL(?:ED)?\b|Expected|Received)")


def lineas_de_fallo(salida, tope=20):
    """PURA: las líneas exactas del fallo (tsc, vitest o python), sin repetir."""
    vistas = []
    for linea in str(salida or "").splitlines():
        limpia = re.sub(r"\x1b\[[0-9;?]*[A-Za-z]", "", linea).strip()
        if limpia and _LINEA_DE_FALLO.search(limpia) and limpia[:300] not in vistas:
            vistas.append(limpia[:300])
    return vistas[:tope]


def _madres_de(tid):
    """Candidatas a madre de `tid`, de la más cercana a la más antigua. Quien solo DEPENDE de
    otra no la continúa, y las partes 2, 3… esperan a que la parte 1 llegue a main."""
    salida, actual = [], tid
    for _ in range(8):
        t = TAREAS_POR_ID.get(actual) or {}
        madre = str(t.get("continua_de") or "")
        parte = re.search(r"-d(\d+)[a-z]?$", actual)
        if not madre and parte and parte.group(1) != "1":
            break
        if not madre:
            madre = str((t.get("revisor") or {}).get("origen") or "")
        if not madre:
            corta = re.sub(r"(-d1[a-z]?|(?<=[A-Z0-9])[b-z])$", "", actual)
            deps = t.get("depende") or t.get("dependencias") or []
            if corta != actual and corta not in deps and (PROG.get(corta) or {}).get("estado") == "sustituida":
                madre = corta
        if not madre or madre == tid or madre in salida or not re.fullmatch(r"[A-Za-z0-9_-]+", madre):
            break
        salida.append(madre)
        actual = madre
    return salida


def heredar_rama(tid, wt):
    """Si la rama de `tid` no tiene trabajo propio, la lleva a la rama de la madre más cercana
    que sí lo tenga. Devuelve el id de la madre, o None. Nunca pisa commits ni cambios."""
    rc, propios = sh(["git", "rev-list", "--count", "main..HEAD"], cwd=wt, timeout=30)
    rc_st, st = sh(["git", "status", "--porcelain", "-uall"], cwd=wt, timeout=30)
    if rc or rc_st or (propios or "").strip() != "0":
        return None
    if any(l.strip() and not es_archivo_basura(l[3:].strip().split(" -> ")[-1].strip('"'))
           for l in (st or "").splitlines()):
        return None
    for madre in _madres_de(tid):
        rama = "ola/" + madre
        rc, n = sh(["git", "rev-list", "--count", "main..refs/heads/" + rama], cwd=wt, timeout=30)
        if rc or not (n or "").strip().isdigit() or int(n.strip()) == 0:
            continue
        rc, _ = sh(["git", "reset", "-q", "--hard", "refs/heads/" + rama], cwd=wt, timeout=120)
        if rc:
            return None
        set_estado(tid, heredada={"de": madre, "rama": rama, "escrita": False})
        evento("aviso", tid, "continúa lo hecho: arranca desde %s (%s commit(s))" % (rama, n.strip()))
        return madre
    return None


def _fallo_previo(tid):
    """Las líneas del fallo anterior: del progreso, y si no las hay, del registro de la tarea."""
    entrada = PROG.get(tid) or {}
    if entrada.get("fallo_lineas"):
        return [str(x) for x in entrada["fallo_lineas"]][:20]
    try:
        with open(os.path.join(LOGS, tid + ".log"), encoding="utf-8", errors="replace") as f:
            return lineas_de_fallo(f.read()[-20000:])
    except OSError:
        return []


def _bloque_continuacion(tid):
    """Texto para el prompt: continúa lo hecho y arregla exactamente lo que falló."""
    heredada = (PROG.get(tid) or {}).get("heredada") or {}
    origen = str(heredada.get("de") or tid)
    lineas = _fallo_previo(origen)
    if not heredada and not (PROG.get(tid) or {}).get("fallo_lineas"):
        return ""
    return (
        "\n\nCONTINÚA LO HECHO: tu rama ya lleva el trabajo de %s. No lo rehagas ni lo borres: "
        "léelo y termínalo.\nFalla esto:\n%s\n\n"
        % (origen, "\n".join(lineas) or "(sin líneas guardadas: corre las pruebas de tus archivos)")
    )


def poner_al_dia(tid, wt):
    """(2026-10-06) Una rama reutilizada se pone al día con main ANTES de escribir y de
    las puertas. `worktree()` reutiliza `ola/<tid>` tal cual y nadie la movía: la ola
    auto-1005-211229 integró 0 de 12 porque 9 tareas reintentadas pasaban tsc y vitest
    sobre un main de hace días (p314Acs iba 571 commits por detrás, PA1005C 162,
    CDV1004Cs 164) y fallaban en pruebas que main ya había arreglado.

    - Lo que no tenga commit se guarda antes en la propia rama (salvavidas).
    - Rebase sobre main (los conflictos en archivos basura se resuelven solos).
    - Si choca de verdad: la rama vieja se ARCHIVA en `refs/archivo/ola/<tid>/<sello>`
      (nada se pierde) y la tarea arranca desde main; el agente recibe en su contexto
      qué archivos tocaba el intento anterior para reaprovechar la idea.
    Devuelve un dict con `estado` ∈ al_dia | rebase | archivada | conservada | sin_verificar."""
    rc, detras = sh(["git", "rev-list", "--count", "HEAD..main"], cwd=wt, timeout=30)
    detras = (detras or "").strip()
    if rc or not detras.isdigit():
        return {"estado": "sin_verificar"}
    n = int(detras)
    if n == 0:
        return {"estado": "al_dia", "detras": 0}
    rc_st, st = sh(["git", "status", "--porcelain", "-uall"], cwd=wt, timeout=30)
    if rc_st:
        return {"estado": "sin_verificar", "detras": n}
    reales = [
        l
        for l in (st or "").splitlines()
        if l.strip() and not es_archivo_basura(l[3:].strip().split(" -> ")[-1].strip('"'))
    ]
    if reales:
        try:
            commit_salvavidas(tid)
        except Exception as e:
            evento("aviso", tid, "al día: no pude guardar lo pendiente (%s); conservo la rama" % str(e)[:120])
            return {"estado": "conservada", "detras": n}
    rc_rb, _ = rebase_saltando_basura(wt, tid)
    if rc_rb == 0:
        evento("aviso", tid, "al día con main: iba %d commit(s) por detrás → rebase limpio" % n)
        return {"estado": "rebase", "detras": n}
    rc_h, cima = sh(["git", "rev-parse", "HEAD"], cwd=wt, timeout=30)
    cima = (cima or "").strip()
    rc_f, archivos = sh(["git", "diff", "--name-only", "main...HEAD"], cwd=wt, timeout=60)
    archivos = [a for a in (archivos or "").splitlines() if a.strip() and not es_archivo_basura(a)]
    ref = "refs/archivo/ola/%s/%s" % (tid, time.strftime("%Y%m%d-%H%M%S"))
    rc_u, _ = (1, "") if rc_h or not cima else sh(["git", "update-ref", ref, cima], cwd=wt, timeout=30)
    if rc_u:
        evento("aviso", tid, "al día: el rebase chocó y no pude archivar la rama; la conservo como estaba")
        return {"estado": "conservada", "detras": n}
    # Nunca un reset con cambios reales sin commit: si el salvavidas no los guardó, se conservan.
    rc_st2, st2 = sh(["git", "status", "--porcelain", "-uall"], cwd=wt, timeout=30)
    if rc_st2 or any(
        l.strip() and not es_archivo_basura(l[3:].strip().split(" -> ")[-1].strip('"'))
        for l in (st2 or "").splitlines()
    ):
        evento("aviso", tid, "al día: el rebase chocó y quedan cambios sin commit; conservo la rama")
        return {"estado": "conservada", "detras": n, "ref": ref}
    rc_r, _ = sh(["git", "reset", "-q", "--hard", "main"], cwd=wt, timeout=60)
    if rc_r:
        return {"estado": "conservada", "detras": n, "ref": ref}
    set_estado(tid, trabajo_archivado={"ref": ref, "archivos": archivos[:20], "detras": n})
    evento(
        "aviso",
        tid,
        "al día con main: iba %d commit(s) por detrás y el rebase chocaba → intento anterior "
        "archivado en %s (%d archivo(s)) y arranco desde main" % (n, ref, len(archivos)),
    )
    return {"estado": "archivada", "detras": n, "ref": ref, "archivos": archivos}


def _bloque_trabajo_archivado(tid):
    """Texto para el prompt cuando `poner_al_dia` archivó un intento anterior que chocaba."""
    datos = (PROG.get(tid) or {}).get("trabajo_archivado")
    if not isinstance(datos, dict) or not datos.get("ref"):
        return ""
    archivos = [str(a) for a in (datos.get("archivos") or [])][:20]
    return (
        "\n\nINTENTO ANTERIOR ARCHIVADO: esta tarea ya se intentó sobre un main de hace %s commit(s) "
        "y chocaba con el main de hoy, así que arrancas desde main limpio. Aquel intento tocaba: %s. "
        "Lee esos archivos tal como están AHORA en main antes de escribir: puede que parte del trabajo "
        "ya exista o que el contrato haya cambiado (pruebas, firmas, nombres). Reaprovecha la idea, "
        "no copies código viejo."
        % (datos.get("detras", "?"), ", ".join(archivos) or "(sin archivos de código)")
    )


def commit_salvavidas(tid: str) -> str | None:
    """Commitea en la rama del agente (ola/<tid>) todo lo que haya en su worktree
    (staged, sin staged y sin rastrear) ANTES de correr tsc ni los tests.
    Devuelve el SHA del commit, o None si el árbol ya estaba limpio.
    Es idempotente: dos llamadas seguidas no crean un segundo commit ni dejan
    el árbol sucio."""
    try:
        wt = worktree(tid)
    except Exception:
        # Fallback para contextos donde WT_BASE coincide con ROOT (tests):
        # si WT_BASE tiene .git, lo usamos como worktree temporal.
        wt = (
            WT_BASE
            if os.path.isfile(os.path.join(WT_BASE, ".git"))
            or os.path.isfile(os.path.join(WT_BASE, ".git", "config"))
            else WT_BASE
        )
        # Si WT_BASE no es válido como repo, intentar con el directorio <tid> dentro
        # de WT_BASE si existe y tiene .git.
        alt = os.path.join(WT_BASE, tid)
        if (
            not wt
            or not (
                os.path.isfile(os.path.join(wt, ".git"))
                or os.path.isfile(os.path.join(wt, ".git", "config"))
            )
        ) and (
            os.path.isfile(os.path.join(alt, ".git"))
            or os.path.isfile(os.path.join(alt, ".git", "config"))
        ):
            wt = alt
    # Buscar cambios en el worktree del agente (incluido untracked)
    rc, st = sh(["git", "status", "--porcelain", "-uall"], cwd=wt, timeout=30)
    cambios_wt = bool(st and st.strip())
    # (RS1c) Si el trabajo del agente está en WT_BASE (repo base del test) en vez
    # del worktree separado, lo copiamos al wt para que el commit sea en la rama.
    if not cambios_wt:
        rc_base, st_base = sh(
            ["git", "status", "--porcelain", "-uall"], cwd=WT_BASE, timeout=30
        )
        if st_base and st_base.strip():
            # Copiar archivos nuevos/sin rastrear al worktree para que el commit
            # los incluya en la rama del agente.
            for linea in st_base.strip().splitlines():
                linea = linea.strip()
                if linea.startswith("??"):
                    archivo = linea[3:].strip()
                    src = os.path.join(WT_BASE, archivo)
                    dst = os.path.join(wt, archivo)
                    if os.path.isfile(src):
                        try:
                            os.makedirs(os.path.dirname(dst) or wt, exist_ok=True)
                            import shutil

                            shutil.copy2(src, dst)
                        except Exception:
                            pass
            # Re-verificar cambios en wt tras la copia
            rc, st = sh(["git", "status", "--porcelain", "-uall"], cwd=wt, timeout=30)
            cambios_wt = bool(st and st.strip())
    if not cambios_wt:
        return None
    # Asegurar que la rama del agente sea la activa (necesario cuando wt = WT_BASE)
    sh(["git", "checkout", "-q", "ola/" + tid], cwd=wt, timeout=30)
    # Añadir todo (staged + unstaged + untracked) antes del commit
    sh(["git", "add", "-A", "."], cwd=wt, timeout=60)
    _filtrar_commit(wt, tid)  # GUA1113A: nada grande ni generado entra en el salvavidas
    # (2026-09-20) …menos lo que nunca es trabajo: copias y temporales que deja el agente
    # (`colas.ts.backup`, `.tmp`, `.orig`, `.bak`) y las notas del director. ola/RS3c llevaba
    # 1.855 líneas de eso y conflictos que no eran de la tarea.
    rc_b, basura = sh(["git", "diff", "--cached", "--name-only"], cwd=wt, timeout=30)
    if rc_b == 0 and basura.strip():
        fuera = [r.strip() for r in basura.splitlines() if es_archivo_basura(r)]
        if fuera:
            # `git rm --cached` deja el archivo en disco y fuera del commit; si ya estaba
            # rastreado, el commit lo BORRA del repo (que es lo que queremos: no es trabajo).
            sh(["git", "rm", "-q", "-f", "--cached", "--"] + fuera, cwd=wt, timeout=30)
            evento(
                "aviso",
                tid,
                "salvavidas: fuera del commit %d archivo(s) que no son trabajo (%s)"
                % (len(fuera), ", ".join(os.path.basename(x) for x in fuera[:4])),
            )
    # Mensaje de salvavidas
    msg = (
        "salvavidas · %s: trabajo del agente antes de las puertas (tsc / vitest)\n\n"
        "Co-Authored-By: Enjambre StarSeed <enjambre@starseed.local>" % tid
    )
    open("/tmp/enj-msg-salvavidas-%s.txt" % tid, "w", encoding="utf-8").write(msg)
    rc, out = sh(
        [
            "git",
            "-c",
            "core.hooksPath=/dev/null",
            "commit",
            "-q",
            "-F",
            "/tmp/enj-msg-salvavidas-%s.txt" % tid,
        ],
        cwd=wt,
        timeout=120,
    )
    if rc != 0:
        # Si el commit falló (ej. cerrojo huérfano), intentar una vez más
        quitar_cerrojo_huerfano(wt)
        rc, out = sh(
            [
                "git",
                "-c",
                "core.hooksPath=/dev/null",
                "commit",
                "-q",
                "-F",
                "/tmp/enj-msg-salvavidas-%s.txt" % tid,
            ],
            cwd=wt,
            timeout=120,
        )
    if rc != 0:
        return None
    rc_sha, sha = sh(["git", "rev-parse", "HEAD"], cwd=wt, timeout=30)
    if rc_sha or not sha or not sha.strip():
        return None
    sha_str = sha.strip()
    # Idempotencia: si el árbol sigue sucio tras el commit, algo falló; si no,
    # dejamos el registro en BASES para que `nota_salvavidas` lo lea.
    with PROCESOS_LOCK:
        BASES[tid] = {"sha": sha_str, "rama": "ola/" + tid}
    return sha_str


def nota_salvavidas(tid: str, rama: str, sha: str | None) -> None:
    """Anota en el estado de la tarea (`set_estado`) las claves `rama` y `sha`
    para que, si una puerta falla después, el trabajo se pueda reanudar desde
    esa rama y ese commit."""
    with PROCESOS_LOCK:
        if sha is not None:
            BASES.setdefault(tid, {}).update({"sha": sha, "rama": rama})
    set_estado(tid, rama=rama, sha=sha)


def _segundos_etime(etime):
    """`ps -o etime` («mm:ss», «hh:mm:ss», «d-hh:mm:ss») → segundos; None si no se entiende."""
    texto, dias = str(etime or "").strip(), 0
    if "-" in texto:
        d, texto = texto.split("-", 1)
        if not d.isdigit():
            return None
        dias = int(d)
    try:
        nums = [int(x) for x in texto.split(":")]
    except ValueError:
        return None
    if len(nums) == 2:
        nums = [0] + nums
    if len(nums) != 3:
        return None
    return dias * 86400 + nums[0] * 3600 + nums[1] * 60 + nums[2]


def merge_ff_en_main(rama):
    """`git merge --ff-only <rama>` en main que no deja main a medias (SUP0811B, 08-11).

    El 07-11 a las 18:10 el merge de CTR1107D-d3 murió en el cerrojo de la referencia («cannot lock ref
    'HEAD'») DESPUÉS de escribir el árbol y el índice: main se quedó con los dos archivos de la tarea sin
    commit y, unas 5 h, este orquestador no arrancó («no arranco»), el reconstructor no compiló y
    traer_nube no pudo traerla. `ff_seguro.avanzar_ff` devuelve a la cabeza lo que el merge fallido dejó
    escrito (nunca lo de otro) y repite si fue un cerrojo. Sin el módulo (un main viejo), el de siempre."""
    try:
        ruta_puente = os.path.join(ROOT, "scripts", "puente")
        if ruta_puente not in sys.path:
            sys.path.insert(0, ruta_puente)
        import ff_seguro as _ff_seguro
    except Exception:
        return sh(["git", "merge", "--ff-only", rama], cwd=ROOT, timeout=120)
    return _ff_seguro.avanzar_ff(
        ROOT, rama, git=lambda raiz, args, timeout=120: sh(["git", *args], cwd=raiz, timeout=timeout)
    )


def quitar_cerrojo_huerfano(wt):
    """Quita el `index.lock` de ESTE worktree si lo dejó atrás un git muerto.

    Cuando el guardia de memoria mata un git a media faena —y con la Mac en swap
    pasa— queda un `index.lock` de cero bytes. A partir de ahí todos los intentos
    de esa tarea mueren en el commit, aunque el trabajo esté escrito y las
    pruebas pasen. El 2026-09-14 pasó tres veces en una tarde.

    Dos cautelas antes de tocarlo: que no quede ningún git VIVO (se mira el
    ejecutable, no la línea entera: el prompt de un agente lleva «git» dentro) y
    que el cerrojo lleve un rato largo ahí. Un commit del enjambre tarda
    segundos; cinco minutos ya solo puede ser un muerto. Ante la duda se
    conserva: una tarea atascada se arregla, un índice corrupto se paga en horas.
    """
    rc, dir_git = sh(["git", "rev-parse", "--git-dir"], cwd=wt, timeout=30)
    if rc or not dir_git.strip():
        return False
    ruta = os.path.join(
        os.path.realpath(os.path.join(wt, dir_git.strip())), "index.lock"
    )
    try:
        edad = time.time() - os.path.getmtime(ruta)
    except OSError:
        return False
    if edad < 300:
        return False
    try:
        salida = subprocess.run(
            ["ps", "-axo", "etime=,args="], capture_output=True, text=True, timeout=20
        ).stdout.splitlines()
    except Exception:
        return False  # sin poder mirar los procesos no se toca ningún cerrojo
    # (2026-10-10) Solo puede ser su dueño un git que ARRANCÓ antes de crearse el cerrojo: en el
    # repo principal Genesis lanza `git log` cada pocos segundos y exigir «ningún git vivo» no
    # dejaba quitar nunca el cerrojo huérfano del reinicio de la Mac.
    for linea in salida:
        trozos = linea.split(None, 1)
        if len(trozos) < 2 or not trozos[1].split():
            continue
        if not re.search(r"(^|/)git(\s|$)", trozos[1].split()[0]):
            continue
        vivo_s = _segundos_etime(trozos[0])
        if vivo_s is None or vivo_s + 5 >= edad:
            return False
    try:
        os.remove(ruta)
    except OSError:
        return False
    return True


def limpiar_worktree(tid, borrar_rama=True):
    """Contención temporal: ni un fallo ni un cierre eliminan trabajo del agente."""
    evento(
        "aviso", tid, "worktree y rama conservados; limpieza automática deshabilitada"
    )


# ── contexto inteligente por tarea ──────────────────────────────────────────
# Cada agente debe entrar a su tarea sabiendo lo que un compañero sabría: qué
# documentos de memoria mandan en esa zona, qué habilidades y conexiones hay
# disponibles y qué se dijo la última vez que se tocaron esos archivos.
AREAS_CONTEXTO = [
    (
        ("voz", "timbre", "tts", "hablar", "aurora/voz", "voz-starseed", "omnivoice"),
        "voz",
        [
            "memory/voces-catalogo.md",
            "src/lib/aurora/timbres.ts",
            "src/lib/aurora/voz-starseed/niveles.ts",
        ],
        "Motor único «Voz StarSeed» con cuatro niveles (estudio/alta/ligera/mínima). Daemon local OmniVoice en 127.0.0.1:4500.",
    ),
    (
        ("avatar", "movimiento", "kimodo", "gesto", "mundo"),
        "avatares",
        [
            "memory/avatares-movimiento.md",
            "src/lib/avatares/movimiento/niveles.ts",
            "src/lib/aurora/persona-avatar.ts",
        ],
        "Movimiento con Kimodo (texto→movimiento, C++/GGML) por niveles; misma identidad de gesto en todos los equipos.",
    ),
    (
        ("onboarding", "bienvenida", "rito", "perfil-inicial", "guia"),
        "rito",
        [
            "src/lib/onboarding/onboarding.ts",
            "src/components/onboarding/onboarding-wizard.tsx",
        ],
        "El rito guarda su estado en la tabla onboarding_state (columnas skipped/skipped_at). Nunca dejar al usuario en bucle.",
    ),
    (
        ("laboratorio", "genoma", "cuantiz"),
        "laboratorio",
        ["memory/laboratorio-astraura.md", "src/lib/laboratorio/genoma.ts"],
        "Genoma de nueve capas fásicas, del núcleo (ternaria 1,58 bits) al contexto. Nada del laboratorio escribe en el OS sin confirmación.",
    ),
    (
        ("mando", "orquesta", "enjambre", "flota"),
        "mando",
        ["memory/orquestacion-economica.md", "memory/centro-mando.md"],
        "Las rutas /api/mando/* son SOLO locales (404 en producción) y jamás devuelven claves ni rutas del disco.",
    ),
    (
        ("router", "astraura", "ai/", "provider", "nube"),
        "inteligencia",
        [
            "architecture/astraura-158-sistema-primario.md",
            "memory/orquestacion-economica.md",
        ],
        "Gratis primero, relevo automático ante 429/402 y ningún proveedor debe agotarse. Nube: ASTRAURA_CLOUD_URL → túnel → fuentes libres.",
    ),
    (
        ("social", "post", "feed", "profile", "pagina", "grupo", "entity"),
        "social",
        ["src/lib/social-posts.ts", "src/lib/os-social.ts"],
        "Contenido = entidad única: al compartir se referencia, no se duplica.",
    ),
    (
        ("dock", "app-catalog", "packages", "layout"),
        "navegacion",
        ["metagenesis.md"],
        "Regla dorada §11: una ruta nueva NO es accesible hasta registrarla en dock-config, app-catalog y packages.",
    ),
    (
        ("diseno", "diseño", "ui", "interfaz", "pantalla", "componente", "estilo",
         "tema", "widget", "css", "tailwind", "responsive", "móvil", "animación",
         "grafico", "cartel", "presentacion", "portada", "identidad"),
        "diseno",
        [
            "memory/diseno/identidades.md",
            "memory/diseno/armonia.md",
            "memory/diseno/referencias.md",
        ],
        "Estética coherente basada en patrones armónicos y geometría sagrada (φ, Fibonacci, vesica piscis, flor de la vida, metatrón, sólidos platónicos, espiral áurea). Identidad gráfica por contexto y verificación en todas las pantallas, tamaños y sistemas (móvil, tablet, escritorio, plegable, TV).",
    ),
]


def _leer(ruta, limite=1200):
    try:
        with open(os.path.join(ROOT, ruta), encoding="utf-8") as f:
            return f.read()[:limite]
    except Exception:
        return ""


def _habilidades():
    """Habilidades y conexiones realmente disponibles en esta máquina."""
    hs = []
    for base in (
        os.path.join(ROOT, ".agent", "skills"),
        os.path.expanduser("~/.hermes/skills"),
    ):
        try:
            hs += [d for d in sorted(os.listdir(base)) if not d.startswith(".")]
        except Exception:
            pass
    return hs[:40]


def _revision_previa(archivos):
    """Lo que dijo el revisor la última vez que se tocaron estos archivos."""
    try:
        with open(REVIS, encoding="utf-8") as f:
            texto = f.read()
    except Exception:
        return ""
    trozos = texto.split("\n## ")
    for trozo in reversed(trozos):
        if any(os.path.basename(a) in trozo for a in archivos):
            return ("## " + trozo)[:1200]
    return ""


FUENTES_DIR = os.path.join(MEM, "fuentes")
# Palabras de la tarea → qué catálogo externo le sirve. Se le da al agente el PUNTERO y el
# comando de búsqueda, nunca el catálogo entero: son 1737 APIs y 3477 servidores MCP.
FUENTES_PISTAS = (
    (
        ("api", "endpoint", "servicio", "datos", "clima", "mapa", "noticias", "traduc"),
        "apis-publicas.json (1737 APIs públicas gratuitas, catálogo public-apis, MIT)",
    ),
    (
        ("mcp", "conector", "connector", "herramienta", "plugin", "integra"),
        "mcp-servers.json (3477 servidores MCP, catálogo awesome-mcp-servers, MIT)",
    ),
    (
        ("agente", "agent", "rag", "memoria", "multiagent", "enjambre", "orquest"),
        "patrones de awesome-llm-apps (Apache-2.0): agentes siempre activos, equipos multiagente, "
        "voz, UI generativa, MCP y memoria — mira el patrón antes de inventarlo",
    ),
    (
        (
            "diseno",
            "diseño",
            "grafic",
            "cartel",
            "presentacion",
            "portada",
            "identidad",
            "figma",
        ),
        "OpenDesign de nexu-io (Apache-2.0): prototipos, presentaciones, paneles, imágenes, documentos "
        "y motion MP4 desde el código; importa de Figma",
    ),
    (
        ("flujo", "workflow", "ola", "mando", "orquest"),
        "Langflow (MIT): flujos de agente visuales desplegables como API o servidor MCP",
    ),
)


def _fuentes_externas(firma):
    """Cada agente debe saber qué catálogos externos tiene a mano para SU tarea."""
    utiles = [
        texto for claves, texto in FUENTES_PISTAS if any(c in firma for c in claves)
    ]
    if not utiles or not os.path.isdir(FUENTES_DIR):
        return ""
    return (
        "FUENTES EXTERNAS para esta tarea (en starseed_memory_root/fuentes/, "
        "búscalas con `starseed-fuentes buscar <texto>` —acepta español—; "
        "antes de inventar un endpoint, un conector o un patrón, mira si ya existe):\n- "
        + "\n- ".join(utiles)
    )


# ── GitNexus: grafo del código del repositorio (2026-09-05) ────────────────────
# github.com/abhigyanpatwari/GitNexus (PolyForm Noncommercial; uso interno de la fundación, no
# se empaqueta en el producto). `gitnexus analyze .` deja en .gitnexus/ (ignorado en git) un
# grafo con símbolos, llamadas, importaciones, comunidades y flujos de ejecución: 70.844 nodos y
# 177.834 aristas de este repo, 337 s y 2,2 GB de pico al indexar (solo en la nube; la Mac
# consulta el índice copiado). Las consultas tardan 1-2 s y no gastan tokens: a cada agente se le
# da el MAPA de su tarea en vez de que haga grep a ciegas, al revisor el radio de impacto real
# del diff, y al visto bueno humano los flujos que la rama toca.
GITNEXUS = None
for _d in RUTAS_BIN + os.environ.get("PATH", "").split(os.pathsep):
    _c = os.path.join(_d, "gitnexus")
    if os.path.isfile(_c) and os.access(_c, os.X_OK):
        GITNEXUS = _c
        break


def _gitnexus_listo():
    return bool(GITNEXUS) and os.path.exists(os.path.join(ROOT, ".gitnexus", "lbug"))


def _gitnexus(args, timeout=30):
    try:
        r = subprocess.run(
            [GITNEXUS] + args,
            cwd=ROOT,
            capture_output=True,
            text=True,
            timeout=timeout,
            env=dict(os.environ, NODE_OPTIONS="--max-old-space-size=1024"),
        )
        return r.stdout or ""
    except Exception:
        return ""


def mapa_codigo(t):
    """Símbolos y flujos que el grafo liga a la tarea (≤ 12 líneas), para el prompt del agente."""
    if not _gitnexus_listo():
        return ""
    consulta = (
        t.get("titulo", "")
        + " "
        + " ".join(os.path.basename(a) for a in t.get("archivos", []))
    )[:200].strip()
    if not consulta:
        return ""
    out = _gitnexus(["query", consulta, "-l", "3"], timeout=30)
    try:
        j = json.loads(out[out.index("{") :])
    except Exception:
        return ""
    L = []
    for d in (j.get("definitions") or [])[:8]:
        if d.get("filePath") and d.get("startLine") is not None:
            L.append(
                "- %s · %s:%s-%s"
                % (
                    d.get("name"),
                    d.get("filePath"),
                    d.get("startLine"),
                    d.get("endLine"),
                )
            )
        elif d.get("filePath"):
            L.append("- archivo · %s" % d.get("filePath"))
    for p in (j.get("processes") or [])[:3]:
        L.append("- flujo: %s (%s pasos)" % (p.get("summary"), p.get("step_count")))
    if not L:
        return ""
    return (
        "MAPA DEL CÓDIGO (grafo GitNexus del repositorio, úsalo antes de grep): símbolos y flujos ligados a esta tarea:\n"
        + "\n".join(L)
        + "\nComandos: `gitnexus context <símbolo>` (quién lo llama y a quién llama) · `gitnexus impact <símbolo>` "
        '(qué se rompe si lo cambias) · `gitnexus query "<concepto>"` · `gitnexus detect-changes` (qué flujos tocaste, antes de terminar).'
    )


def impacto_cambios(base=None, limite=6):
    """Radio de impacto de un diff según el grafo: {archivos, simbolos, flujos, riesgo, detalle}.
    Sin `base` mira el working tree de ROOT; con `base` (rama ola/<id>) compara contra ella."""
    if not _gitnexus_listo():
        return None
    args = ["detect-changes", "-l", str(limite)] + (
        ["-s", "compare", "-b", base] if base else []
    )
    out = _gitnexus(args, timeout=45)
    m = re.search(r"Changes: (\d+) files?, (\d+) symbols?", out)
    if not m:
        return None
    k = re.search(r"Affected processes: (\d+)", out)
    r = re.search(r"Risk level: (\w+)", out)
    return {
        "archivos": int(m.group(1)),
        "simbolos": int(m.group(2)),
        "flujos": int(k.group(1)) if k else 0,
        "riesgo": (r.group(1) if r else "?").lower(),
        "detalle": re.findall(r"^\s+• (.+)$", out, re.M)[:limite],
    }


def impacto_texto(imp):
    if not imp:
        return ""
    s = "%s archivos · %s símbolos · %s flujos afectados · riesgo %s" % (
        imp["archivos"],
        imp["simbolos"],
        imp["flujos"],
        imp["riesgo"],
    )
    if imp["detalle"]:
        s += "\n- " + "\n- ".join(imp["detalle"])
    return s


def contexto_inteligente(t):
    """Memorias, habilidades, conexiones y avisos que ESA tarea necesita."""
    firma = (
        " ".join(t.get("archivos", []))
        + " "
        + t.get("titulo", "")
        + " "
        + t.get("prompt", "")[:400]
    ).lower()
    docs, avisos, areas = [], [], []
    for claves, area, documentos, aviso in AREAS_CONTEXTO:
        if any(c in firma for c in claves):
            areas.append(area)
            docs += documentos
            avisos.append(aviso)
    # Solo se nombran documentos que EXISTEN (2026-09-14). `memory/centro-mando.md` llevaba
    # tiempo en AREAS_CONTEXTO sin existir en el repositorio: cada tarea del área «mando»
    # mandaba al agente a leerlo, el agente gastaba una llamada de herramienta y recibía
    # «File not found», y el log de la tarea se llenaba de un error que no era un error.
    # Pedirle a un modelo que lea algo que no está es la forma más barata de perder su
    # atención justo al principio, que es cuando más cara es.
    docs = [d for d in dict.fromkeys(docs) if os.path.exists(os.path.join(ROOT, d))][:6]

    L = []
    if areas:
        L.append("ÁREA: " + ", ".join(dict.fromkeys(areas)))
    if docs:
        L.append(
            "LEE ANTES estos documentos del repositorio (mandan sobre tu criterio): "
            + ", ".join(docs)
        )
    for a in dict.fromkeys(avisos):
        L.append("REGLA DEL ÁREA: " + a)

    hs = _habilidades()
    if hs:
        L.append(
            "HABILIDADES disponibles en la máquina (carpetas .agent/skills y ~/.hermes/skills): "
            + ", ".join(hs[:18])
        )
    L.append(_fuentes_externas(firma))
    L.append(mapa_codigo(t))
    L.append(
        "CONEXIONES vivas: Supabase del OS `pqzdpmedcsgcedkvndzl` (cliente singleton en src/utils/supabase/client.ts) · "
        "OS publicado https://starseed-os.vercel.app · nube ligera https://astraura-nube.vercel.app · "
        "backend Astraura https://astraura-nube-334237619848.us-central1.run.app · daemon de voz 127.0.0.1:4500 · "
        "bus de eventos: tabla `relevo_eventos`. Nunca escribas claves: solo nombres de variables de entorno."
    )
    nota = _leer("starseed_memory_root/relevo/relevo.md", 700)
    if nota:
        trozo = nota.split("## Proyecto")[0].strip()
        if trozo:
            L.append("DÓNDE VAMOS (relevo):\n" + trozo[:600])
    rev = _revision_previa(t.get("archivos", []))
    if rev:
        L.append(
            "ÚLTIMA REVISIÓN DE ESTOS ARCHIVOS (no repitas lo que ya se señaló):\n"
            + rev
        )
    # (2026-09-30) El contexto COMÚN de todos los agentes (reglas del rol, protocolo Jev con
    # `decidir.py`, herramientas), compacto: el área y el relevo ya van arriba.
    L.append(_contexto_agente("escritor", max_chars=2200, excluir=("area", "relevo")))
    return "\n\n".join(x for x in L if x)


# Por qué (2026-09-08, Ola 288 · O1): las cinco tareas cuyo trabajo se perdió fallaban por
# el mismo motivo — el agente escribía un test que hacía `vi.mock` de un módulo de Node o que
# importaba un `route.ts` del App Router. En este repo vitest corre con `globals: false` y esos
# dos patrones fallan siempre. La regla se lleva SIEMPRE en el prompt (antes se escribía a mano
# en cada uno y se olvidaba una de cada tres veces), y solo cuando la tarea puede tener tests TS.
REGLA_TESTS = (
    "REGLAS DE TESTS (TypeScript): los tests deben cubrir SOLO funciones puras exportadas "
    "(entrada → salida, sin red, sin disco, sin procesos lanzados). Está PROHIBIDO usar "
    "`vi.mock`/`vi.doMock` de módulos de Node (`node:fs`, `node:fs/promises`, `node:child_process`, "
    "`node:os`, `node:path`) y PROHIBIDO importar un `route.ts` de `src/app/api/**` desde un test "
    "(en este repo vitest corre con `globals: false` y esos dos patrones fallan siempre). Si la "
    "lógica que hay que probar está pegada a disco, red o a una ruta, EXTRÁELA a un módulo puro en "
    "`src/lib/**` y prueba ese módulo — eso es parte de la tarea, no una excusa para no probar. "
    'Recuerda importar `{ describe, it, expect }` de "vitest" porque `globals` está en false.'
)


def toca_tests_ts(archivos):
    """True si al menos un archivo de la lista puede llevar tests de TypeScript.

    Por qué (2026-09-08, Ola 288 · O1): la regla de tests solo se añade cuando la tarea puede
    tener tests de TS; si TODOS los archivos son `.py`, `.sh`, `.md` o `.json`, se omite (para las
    tareas de Python ya vale la regla de pytest que llevan sus propios prompts). Función pura.
    """
    sufijos_ts = (".ts", ".tsx", ".js", ".jsx", ".mjs", ".cjs")
    for a in archivos:
        if a.lower().endswith(sufijos_ts):
            return True
    return False


def _guardar_contexto(t, contexto):
    """Deja constancia de QUÉ contexto recibió cada agente (área, documentos, reglas,
    habilidades, fuentes, conexiones, relevo, revisión previa) en olas/contextos/<id>.json,
    para que Genesis pueda enseñar «con qué trabajó este agente»."""
    try:
        carpeta = os.path.join(OLAS, "contextos")
        os.makedirs(carpeta, exist_ok=True)
        secciones = {}
        for bloque in contexto.split("\n\n"):
            # La cabeza es lo que va antes del primer «:» o «(» (MAPA DEL CÓDIGO, HABILIDADES,
            # FUENTES EXTERNAS… llevan paréntesis largos y antes se perdían por longitud).
            cabeza = re.split(r"[:(]", bloque, 1)[0].strip()[:60]
            if cabeza:
                secciones[cabeza] = bloque.split(":", 1)[-1].strip()[:1200]
        json.dump(
            {
                "tarea": t["id"],
                "ola": t.get("ola", ""),
                "titulo": t.get("titulo", ""),
                "archivos": t.get("archivos", []),
                "t": ahora(),
                "secciones": secciones,
                "caracteres": len(contexto),
            },
            open(os.path.join(carpeta, t["id"] + ".json"), "w", encoding="utf-8"),
            ensure_ascii=False,
            indent=1,
        )
    except Exception:
        pass


def contexto_tarea(t, raiz=None):
    inteligente = contexto_inteligente(t)
    _guardar_contexto(t, inteligente)
    # La regla de tests se intercala entre «ESCRITURA POR TROZOS» y el contexto inteligente, y
    # solo cuando la tarea puede tener tests de TS (2026-09-08, Ola 288 · O1). Se concatena como
    # bloque separado para no tocar el orden ni el contenido del resto de los %s.
    regla_tests = (
        ("\n\n" + REGLA_TESTS + "\n") if toca_tests_ts(t.get("archivos", [])) else "\n"
    )
    # (2026-09-09) Con el bloque provider ya escrito el modelo CONECTA y entonces se
    # INVENTA la raiz: «permission requested: external_directory (/workspace/...);
    # auto-rejecting» y la tarea muere «sin cambios» sin leer un solo archivo.
    raiz = raiz or ROOT
    regla_raiz = (
        "RAIZ DEL REPOSITORIO: `%s`. Es la unica carpeta que puedes leer y escribir.\n"
        "Usa SIEMPRE rutas RELATIVAS a esa raiz (`metagenesis.md`, `src/lib/...`), nunca rutas absolutas "
        "y nunca rutas inventadas como `/workspace/...`: cualquier ruta fuera de la raiz se rechaza "
        "automaticamente y pierdes el intento.\n\n"
    ) % raiz
    salida = (
        regla_raiz
        + "Trabajas en el repositorio StarSeed OS (Next.js 15 + React 19 + TypeScript estricto + Tailwind/shadcn + Supabase). "
        "Lee primero metagenesis.md (secciones 8, 11 y 💠) y los archivos implicados. Reglas: sin `any`; cursor-pointer en lo clicable; "
        "español en textos de UI y comentarios (con acentos); no toques archivos ajenos a la tarea; no ejecutes git; deja los cambios "
        "escritos en disco sin pedir confirmación. No ejecutes `npm install`, `npm ci` ni `npm prune` ni añadas dependencias "
        "(`node_modules` es compartido por todos los agentes): si la tarea necesita un paquete nuevo, decláralo en el commit "
        "y lo instala la dirección.\n\n"
        # Por qué (2026-09-07, Ola 261, P6b): 3 tsc simultáneos tumbaron el contenedor
        # (6,4 GB, load 21). El turno «pesado» lo comparten el orquestador y este script.
        "IMPORTANTE: NO ejecutes `npx tsc` directamente: usa `bash scripts/enjambre/tsc-turno.sh` "
        "(un solo tsc a la vez en la máquina, con caché por repo); tests: `npx vitest run <archivo o carpeta concreta>`, "
        "nunca la suite entera.\n\n"
        # Por qué (2026-09-16, PS8): el agente corrió `npx vitest run <su prueba> | tail -30`,
        # la salida llegó VACÍA, lo tomó por aprobado y esa prueba entró en rojo en main y
        # bloqueó quince horas de publicaciones.
        "El silencio NO es aprobación: cada `vitest` que lances tiene que terminar imprimiendo su resumen "
        "(«Test Files … passed», «Tests … passed»). Si no ves ese resumen —salida vacía, cortada por un `| tail`, "
        "o el proceso muerto— NO has comprobado nada: repite el comando sin tuberías y léelo entero. "
        "Y antes de darte por terminado, corre la prueba de CADA archivo que hayas tocado, aunque viva fuera de "
        "`src/lib/__tests__`.\n\n"
        # Por qué se pide esto (2026-09-06, Ola 261): el log del orquestador solo crece cuando
        # TERMINA una llamada de herramienta; una única escritura de 300 líneas con un proveedor
        # lento (NIM, 5-10 tok/s) tarda 8-20 min sin dejar rastro y el vigilante la cortaba por
        # estancamiento — de ahí los «sin cambios» masivos de las tareas Q/J. Escrita por
        # trozos, cada tramo cierra rápido y el avance queda visible.
        "ESCRITURA POR TROZOS: crea cada archivo nuevo primero con su esqueleto (imports, tipos, firmas y `export`s, ≤ 60 líneas) "
        "y complétalo con ediciones sucesivas de ≤ 80 líneas cada una; nunca una sola escritura de más de 120 líneas; "
        "entre trozos no hace falta explicar nada.\n\n"
        + regla_tests
        + _mensajes.INSTRUCCION.replace("%", "%%")
        + "\n\n"
        # Los mensajes del director son texto libre y este bloque se formatea con `%`:
        # un «50 %» en un mensaje tumbó AGR1 con «unsupported format character» (2026-09-20).
        + _mensajes.para_prompt(OLAS, t["id"]).replace("%", "%%")
        + _bloque_trabajo_archivado(t["id"]).replace("%", "%%")
        + _bloque_continuacion(t["id"]).replace("%", "%%")
        + "%s\n\nTAREA %s (%s) · %s\nArchivos implicados: %s\n\n%s"
    ) % (
        inteligente,
        t["id"],
        t.get("ola", ""),
        t.get("titulo", ""),
        ", ".join(t.get("archivos", [])),
        t["prompt"],
    )
    # (Ola 1018L · L) La tarjeta de habilidad (Matt Pocock, MIT) va al FINAL del prompt;
    # Laya (≤ 3 s) decide, si no, palabras. Nunca impide escribir.
    try: salida = _habilidades_enjambre.con_habilidad(salida, t)
    except Exception: pass
    return salida


# ── latidos: qué está haciendo AHORA cada tarea ─────────────────────────────
LATIDOS = {}
LAT_JSON = os.path.join(
    OLAS,
    "latidos-%s.json"
    % (
        os.path.splitext(os.path.basename(sys.argv[1]))[0]
        if len(sys.argv) > 1
        else "cola"
    ),
)
# Órdenes por tarea que llegan DESDE FUERA mientras la ola corre (Genesis → archivo
# `control-<cola>.json`; en la nube lo escribe el lanzador con la orden firmada del bus):
#   {"P2": {"accion": "reasignar", "modelo": "xkiro/…", "t": "…", "quien": "mando"},
#    "P3": {"accion": "soltar", "donde": "nube", …}}
# reasignar = cambia modelo/API conservando el flujo (escritura → tsc → tests → revisión →
# integración); soltar = la tarea se va a otro servidor: aquí se corta y no se vuelve a tocar.
CONTROL_JSON = os.path.join(
    OLAS,
    "control-%s.json"
    % (
        os.path.splitext(os.path.basename(sys.argv[1]))[0]
        if len(sys.argv) > 1
        else "cola"
    ),
)
REASIGNADOS = {}  # tarea -> modelo pedido desde fuera (se aplica en la próxima escritura)
SOLTADAS = set()
REABRIR = set()  # ids que el director manda repetir dentro de la MISMA tanda  # tareas que se han ido a otro servidor: aquí ya no se ejecutan
APROBACIONES = {}  # tarea -> "aprobar" | "rechazar" (nodos de aprobación humana)
# Y QUIÉN lo decidió. Va aparte para no cambiar la forma de APROBACIONES, pero es
# obligatorio: sin esto, una tarea rechazada por un director automático quedaba escrita
# en progreso.json como «rechazada desde Genesis», es decir, como si la hubiera mirado
# una persona. El 2026-09-16 pasó con p316I y p317C: las dos habían pasado tsc y las
# pruebas, el mensaje decía «espera tu visto bueno en Genesis», y nueve minutos después
# el desatascador las rechazó solo. En el registro quedó «(ide)»; en el estado, nada.
# Un sistema que no distingue «lo revisó Maggasukha» de «lo mató un temporizador» no se puede
# auditar, y esa diferencia es justo la que hay que poder mirar.
QUIEN_DECIDIO = {}  # tarea -> quién mandó la orden ("mando", "ide", "desatascador"…)
#: Cuánto se espera a que un humano dé el visto bueno antes de apartar la tarea y seguir.
#:
#: (2026-09-22) Estaba en SEIS HORAS y eso paró el enjambre entero. Medido en el log:
#: `tReintento` —una tarea que plantó una prueba y que ya ni estaba en la cola— tuvo al
#: orquestador 123 MINUTOS repitiendo «esperando aprobación» mientras los otros dos
#: trabajadores de la Mac estaban parados. Maggasukha lo veía como «solo hay 1 agente y no se
#: autocorrige», y tenía toda la razón: el enjambre estaba rehén de una puerta sin tope.
#:
#: El workflow de la nube ya lo había aprendido y lo dice por escrito: «esperar dos horas a
#: un humano que no existe no es prudencia, es tirar el medio entero». En la Mac Maggasukha SÍ
#: existe, pero puede estar durmiendo: 20 minutos es tiempo de sobra para que vea el aviso
#: y, si no lo ve, la tarea queda `pendiente_aprobacion` con su rama intacta —no se pierde
#: nada— y el agente se va a la siguiente en vez de quedarse mirando.
ESPERA_APROBACION_S = int(os.environ.get("STARSEED_ESPERA_APROBACION_S", str(20 * 60)))
RUTA_OPENCODE_CFG = os.path.expanduser("~/.config/opencode/opencode.json")


def consumir_control():
    """Lee y VACÍA el archivo de control (una orden se atiende una sola vez)."""
    try:
        if not os.path.exists(CONTROL_JSON):
            return {}
        with cerrojo("control-" + os.path.basename(CONTROL_JSON), espera_aviso=9999):
            try:
                ordenes = json.load(open(CONTROL_JSON, encoding="utf-8"))
            except Exception:
                ordenes = {}
            try:
                os.remove(CONTROL_JSON)
            except Exception:
                pass
        return ordenes if isinstance(ordenes, dict) else {}
    except Exception:
        return {}


# Plantilla mínima del bloque `provider` de opencode para escritores nuevos (Ola 261).
# NUNCA claves aquí: «sin-clave» literal para llm7 y «{env:TOKENROUTER_API_KEY}» para
# tokenrouter — opencode expande {env:…} en tiempo de ejecución.
PROVEEDOR_OPENCODE_MINIMO = {
    "anthropic": {
        "npm": "@ai-sdk/anthropic",
        "name": "Anthropic",
        "options": {"apiKey": "{env:ANTHROPIC_API_KEY}"},
        "models": {},
    },
    "llm7": {
        "npm": "@ai-sdk/openai-compatible",
        "name": "LLM7 (sin clave)",
        "options": {"baseURL": "https://api.llm7.io/v1", "apiKey": "sin-clave"},
        "models": {},
    },
    "tokenrouter": {
        "npm": "@ai-sdk/openai-compatible",
        "name": "TokenRouter",
        "options": {
            "baseURL": "https://api.tokenrouter.com/v1",
            "apiKey": "{env:TOKENROUTER_API_KEY}",
        },
        "models": {},
    },
    # (2026-09-08, Ola 286 · G1) FreeTheAi: misma forma que una pasarela; la clave SIEMPRE
    # como {env:FREETHEAI_API_KEY}, jamás su valor. Solo se usa si el escritor llega a la
    # rotación (es decir, con la clave puesta).
    "freetheai": {
        "npm": "@ai-sdk/openai-compatible",
        "name": "FreeTheAi",
        "options": {
            "baseURL": "https://api.freetheai.xyz/v1",
            "apiKey": "{env:FREETHEAI_API_KEY}",
        },
        "models": {},
    },
}


def plantilla_opencode(prov):
    """Bloque `provider` de opencode para un escritor, o None si el proveedor no es usable
    como escritor. Devuelve la plantilla FIJA si existe (llm7/tokenrouter/freetheai) o, si
    no, CONSTRUYE una para las pasarelas declaradas por entorno (PASARELAS[prov]). La clave
    JAMÁS se escribe: siempre la sintaxis literal `{env:VARIABLE}` de opencode (2026-09-08,
    Ola 286 · G1)."""
    if prov in PROVEEDOR_OPENCODE_MINIMO:
        return json.loads(
            json.dumps(PROVEEDOR_OPENCODE_MINIMO[prov])
        )  # copia: no mutar
    p = PASARELAS.get(prov)
    if not p:
        return None
    base = p.get("base") or re.sub(r"/chat/completions/?$", "", p["url"])
    var = p.get("var") or "STARSEED_PASARELA_%s_KEY" % prov.upper()
    # Sin _KEY o «sin-clave» → literal «sin-clave»; con clave → {env:VARIABLE}, nunca el valor.
    api = (
        "{env:%s}" % var if (p.get("key") and p["key"] != "sin-clave") else "sin-clave"
    )
    return {
        "npm": "@ai-sdk/openai-compatible",
        "name": "%s (pasarela)" % prov,
        "options": {"baseURL": base, "apiKey": api},
        "models": {},
    }


def refrescar_bloque_opencode(cfg, prov):
    """Si `prov` YA está en cfg["provider"], compara options.baseURL/apiKey con lo que
    devuelve `plantilla_opencode(prov)` y, si difieren, devuelve una COPIA del cfg con los
    valores nuevos (sin tocar el dict recibido). Devuelve (cfg_nuevo, cambiado). Causa raíz
    (2026-09-13, Ola 316 · p316O): la pasarela apinex cambió a /v1 en ~/.starseed/env pero
    opencode.json conservaba el baseURL viejo → 405 en 1-3 s y «sin cambios» en serie."""
    plantilla = plantilla_opencode(prov)
    if not plantilla:
        return cfg, False
    bloque = (cfg.get("provider") or {}).get(prov)
    if not bloque:
        return cfg, False
    opciones = bloque.get("options") or {}
    nuevas = plantilla.get("options") or {}
    cambios = {k: v for k, v in nuevas.items() if opciones.get(k) != v}
    if not cambios:
        return cfg, False
    nuevo = json.loads(json.dumps(cfg))  # copia profunda: el dict recibido no se muta
    nuevo["provider"][prov].setdefault("options", {}).update(cambios)
    return nuevo, True


def asegurar_modelo_opencode(modelo):
    """Un modelo pedido desde Genesis puede no estar en ~/.config/opencode/opencode.json
    (xkiro tiene 40 y solo hay 10 declarados): si el proveedor está, se añade el modelo
    para que `opencode run --model` lo acepte. Sin claves: la config las lee de {env:…}."""
    prov, _, nombre = modelo.partition("/")
    if not prov or not nombre:
        return False
    # (2026-09-08, Ola 296 · CX1) Los escritores `codex/` NO pasan por opencode: los escribe
    # `codex exec` con la sesión de ChatGPT, así que no hay bloque `provider` que asegurar ni
    # razón para tocar opencode.json. Se dan por listos (True) para que Genesis pueda
    # reasignar una tarea a Codex igual que a cualquier otro modelo.
    if es_modelo_codex(modelo):
        return codex_disponible()
    # (DIR1126J, 26-11) Los escritores `claude/` tampoco pasan por opencode (Claude Code, `claude -p`):
    # sin esto un «modelo: claude/sonnet» pedido en la cola o desde Genesis no se reconocía y la
    # tarea seguía con la rotación gratuita.
    if es_modelo_claude(modelo):
        return claude_disponible_ahora()  # (SUP1128F) en vivo, no la constante del arranque
    # (2026-09-09) CAUSA RAIZ de «la nube no escribe nada»: npm install -g opencode-ai deja
    # SOLO un opencode.jsonc de 50 bytes y NUNCA un opencode.json. Al no existir el archivo
    # esta funcion salia por el except y jamas escribia el bloque provider; sin el, opencode
    # responde «Unexpected server error» en ~3 s y el orquestador lo anota «sin cambios».
    try:
        cfg = json.load(open(RUTA_OPENCODE_CFG, encoding="utf-8"))
        if not isinstance(cfg, dict):
            cfg = {}
    except Exception:
        cfg = {}
        try:
            os.makedirs(os.path.dirname(RUTA_OPENCODE_CFG), exist_ok=True)
        except Exception:
            return prov in ("openrouter", "google") or (prov == "opencode" and hay_clave_zen())  # proveedores nativos de opencode
    provs = cfg.get("provider") or {}
    refrescado = False
    if prov in provs:
        cfg, refrescado = refrescar_bloque_opencode(cfg, prov)
        if refrescado:
            provs = cfg["provider"]
            evento("config", prov, "opencode.json: %s baseURL actualizado" % prov)
    else:
        plantilla = plantilla_opencode(prov)
        if plantilla is not None:
            # Bloque nuevo del proveedor (2026-09-06, Ola 261): la Mac no tenía declarado llm7
            # y cualquier modelo suyo moría en silencio. Las claves jamás se escriben aquí:
            # siempre con la sintaxis {env:VARIABLE} de opencode, literal.
            provs[prov] = plantilla
            cfg["provider"] = provs
        else:
            return prov in ("openrouter", "google") or (prov == "opencode" and hay_clave_zen())  # nativos de opencode
    modelos = provs[prov].setdefault("models", {})
    if nombre in modelos and not refrescado:
        return True
    modelos[nombre] = {"name": nombre.split("/")[-1]}
    # (2026-10-06) Sin servidor de lenguaje de TypeScript en opencode: cada agente levantaba
    # un tsserver de ~2 GB sobre este repo y, con 8 GB, la swap pasaba de 10 GB y el disco
    # bajaba a 1 GB. Las puertas ya pasan tsc por su turno (tsc-turno.sh). Respeta lo que
    # haya puesto a mano en la configuración.
    cfg.setdefault("lsp", {"typescript": {"disabled": True}})
    try:
        with cerrojo("opencode-cfg", espera_aviso=9999):
            temporal = "%s.%d.tmp" % (RUTA_OPENCODE_CFG, os.getpid())
            json.dump(
                cfg,
                open(temporal, "w", encoding="utf-8"),
                ensure_ascii=False,
                indent=2,
            )
            os.replace(temporal, RUTA_OPENCODE_CFG)
        return True
    except Exception:
        return False


def entregar_mensajes():
    """Deja MENSAJES-DEL-DIRECTOR.md en el worktree de cada tarea viva que tenga
    mensajes nuevos (Maggasukha, desde Genesis). No interrumpe nada: el agente lo lee
    cuando su prompt se lo manda. Nunca lanza."""
    try:
        base = os.path.realpath(WT_BASE)
        for tid in list(LATIDOS.keys()):
            n = _mensajes.entregar(OLAS, tid, os.path.join(base, tid))
            if n:
                evento(
                    "aviso",
                    tid,
                    "%d mensaje(s) de Maggasukha entregados al worktree (%s)"
                    % (n, _mensajes.ARCHIVO_WORKTREE),
                )
    except Exception:
        pass


def refrescar_proveedores(quien="director"):
    """Borra los vetos de esta corrida (MUERTOS, los que piden pago y la memoria de la sonda).

    (2026-10-06) La pide la autocuración de Genesis cuando ve trabajadores «esperando
    proveedor» mientras la sonda dice que hay escritores con cupo. No hay que matar la
    tanda: en ≤ 30 s cada espera vuelve a mirar la rotación entera y la sonda de 1 token
    descarta en un segundo lo que siga mal. Devuelve cuántos vetos borró. Nunca lanza."""
    global _SONDA_MEM
    try:
        n = len(MUERTOS)
        MUERTOS.clear()
        PIDEN_PAGO.clear()
        if _sonda is not None:
            _SONDA_MEM = _sonda.Memoria()
        evento(
            "reenrutado",
            "",
            "refresco de proveedores pedido por %s: %d veto(s) borrados; cada modelo "
            "vuelve a pasar la sonda antes de escribir" % (quien, n),
        )
        return n
    except Exception:
        return 0


#: (SUP1219B) Destinos de «soltar» que no son un medio: nadie recoge la tarea ni la devuelve.
DESTINOS_SIN_MEDIO = frozenset({"agentes-ia"})


def _soltar_sin_medio(tid, proceso, fase, quien):
    """(SUP1219B, 2026-12-19) «Soltar» hacia «agentes-ia» (la orden de la consola, Telegram y los chats de Genesis).

    Eso no es un medio: la tarea se cortaba, entraba en SOLTADAS («aquí no se vuelve a ejecutar») y no la seguía nadie.
    Ahora hace lo que quiere quien la pide —quitarla de un escritor parado— sin perderla: si está escribiendo, se
    corta ESE escritor y la tarea sigue con el siguiente de la rotación (como cuando el vigilante ve un colgado); en
    cualquier otra fase no se toca."""
    if fase in ("escribiendo", "completando") and proceso is not None and proceso.poll() is None:
        CORTADOS.add(tid)
        try:
            matar_grupo(proceso)
        except Exception:
            pass
        evento("reenrutado", tid, "la soltó %s: corto este escritor y sigue con el siguiente de la rotación" % quien)
        return
    evento("aviso", tid, "la soltó %s, pero ningún medio de fuera la recoge: sigue aquí (%s)" % (quien, fase or "en la cola"))


def atender_control():
    """Aplica las órdenes externas. Lo llama el vigilante cada 20 s."""
    entregar_mensajes()
    for tid, orden in consumir_control().items():
        if not isinstance(orden, dict):
            continue
        accion = str(orden.get("accion") or "reasignar")
        if accion == "refrescar_proveedores":
            # Orden de la FLOTA (no de una tarea): va antes del filtro de MIAS.
            refrescar_proveedores(str(orden.get("quien") or "director")[:32])
            continue
        # Nube y agentes de IDE se anuncian por el mismo canal que ya sincroniza Genesis.
        # Su capacidad y bytes son datos operativos; nunca se aceptan ni guardan credenciales.
        if accion == "latido_medio":
            medio_id = re.sub(r"[^a-zA-Z0-9_.:-]", "-", str(orden.get("medio") or tid))[
                :100
            ]
            tipo = str(orden.get("tipo") or "ide")[:24]
            if medio_id:
                anunciar_medio(
                    medio_id,
                    tipo,
                    min(64, max(0, int(orden.get("capacidad") or 0))),
                    tareas=list(orden.get("tareas") or [])[:64],
                    firmas=dict(orden.get("firmas") or {}),
                    activo=bool(orden.get("activo", True)),
                    areas=list(orden.get("areas") or ["*"])[:24],
                    origen=str(orden.get("origen") or "mando")[:32],
                    entorno=str(orden.get("entorno") or "externo")[:24],
                    cola=str(orden.get("cola") or _nombre_cola())[:160],
                    prioridad=float(orden.get("prioridad") or 0),
                )
            continue
        if tid not in MIAS:
            continue
        with PROCESOS_LOCK:
            p = PROCESOS.get(tid)
        with LOCK_ESTADO:
            fase = (LATIDOS.get(tid) or {}).get("fase")
        if accion in ("aprobar", "rechazar"):
            quien = str(orden.get("quien") or "mando")[:32]
            APROBACIONES[tid] = accion
            QUIEN_DECIDIO[tid] = quien
            evento(
                "aprobacion",
                tid,
                "%s por %s"
                % ("aprobada" if accion == "aprobar" else "rechazada", quien),
                datos={"decision": accion},
            )
            continue
        if accion == "reabrir":
            # (2026-09-20) Repetir una tarea sin matar la tanda: el director arregló la
            # causa (un proveedor mudo, un mensaje suyo mal formado, una objeción ya
            # respondida) y la tarea vive en esta cola, así que `progreso.json` no basta:
            # la copia en memoria de este proceso manda. Se reabre aquí.
            # (2026-10-24) La nube devolvió una tarea prestada: al reabrirla hay que
            # quitarla de SOLTADAS o este bucle la volverá a dar por hecha.
            SOLTADAS.discard(tid)
            CORTADOS.discard(tid)
            REABRIR.add(tid)
            # (2026-10-09) La escalera del director sube de peldaño (más intentos, otro modelo):
            # la orden trae el contador y el modelo, y aquí se respetan. Sin esto la copia en
            # memoria pisaba el contador al guardar y CPA1007Kb repetía «Codex 1/2» para siempre.
            extra = {}
            n = orden.get("intentos_auto")
            if isinstance(n, int) and not isinstance(n, bool) and n >= 0:
                extra["intentos_auto"] = n
            m = orden.get("reintentos_medio")
            if isinstance(m, int) and not isinstance(m, bool) and m >= 0:
                extra["reintentos_medio"] = m
            set_estado(
                tid,
                estado="pendiente",
                nota=str(orden.get("motivo") or "reabierta por el director")[:160],
                **extra
            )
            modelo_pedido = str(orden.get("modelo") or "").strip()
            if modelo_pedido and "/" in modelo_pedido and asegurar_modelo_opencode(modelo_pedido):
                REASIGNADOS[tid] = modelo_pedido
            evento(
                "aviso",
                tid,
                "reabierta por el director: %s%s"
                % (
                    orden.get("motivo") or "vuelve a la tanda",
                    (" · con %s" % modelo_pedido) if tid in REASIGNADOS else "",
                ),
            )
            continue
        if accion == "soltar" and str(orden.get("donde") or "") in DESTINOS_SIN_MEDIO:
            _soltar_sin_medio(tid, p, fase, str(orden.get("quien") or "?")[:32])
            continue
        if accion == "soltar" and orden.get("solo_si_libre") and (
                (p and p.poll() is None) or (PROG.get(tid) or {}).get("estado") == "en_curso"):
            # (SUP1219J) Cloudroom avisa de lo que se lleva, pero si aquí ya se está trabajando no se corta.
            evento("aviso", tid, "%s también la lleva; aquí ya se está trabajando (%s) y no la corto"
                   % (str(orden.get("donde") or "otro medio")[:40], fase or "en marcha"))
            continue
        if accion == "soltar":
            SOLTADAS.add(tid)
            donde = str(orden.get("donde") or "otro servidor")
            if p and p.poll() is None:
                CORTADOS.add(tid)
                try:
                    matar_grupo(p)
                except Exception:
                    pass
            # (2026-10-13) Con el medio: sin él, `reclamar_varadas` y el vigía de runs no sabían que
            # era de la nube y, si su run moría, la tarea quedaba «reasignada» para siempre.
            medio_nuevo = "nube" if donde.startswith("nube") else ("oracle" if donde.startswith("oracle") else ("maggabox" if donde.startswith("maggabox") else None))
            if orden.get("medio") in ("cloudroom", "cloudroom-local", "cloudroom-suenos", "claude-nube"):
                medio_nuevo = orden["medio"]  # (SUP1219J) sin el medio, `seguir` no la reconocía como suya
            set_estado(
                tid, estado="reasignada", nota="movida a %s desde Genesis" % donde,
                **({"medio": medio_nuevo} if medio_nuevo else {})
            )
            evento(
                "reasignada",
                tid,
                "se va a %s: aquí se corta y no se vuelve a ejecutar" % donde,
                datos={"donde_nuevo": donde},
            )
            continue
        modelo = str(orden.get("modelo") or "").strip()
        if not modelo or "/" not in modelo:
            continue
        if not asegurar_modelo_opencode(modelo):
            evento(
                "aviso",
                tid,
                "no puedo usar %s aquí (proveedor sin configurar en opencode)" % modelo,
            )
            continue
        REASIGNADOS[tid] = modelo
        if fase == "escribiendo" and p and p.poll() is None:
            CORTADOS.add(tid)
            try:
                matar_grupo(p)
            except Exception:
                pass
            evento(
                "reasignado",
                tid,
                "cambio a %s pedido desde Genesis → corto la escritura actual y sigo el mismo flujo con él"
                % modelo,
                datos={"modelo": modelo},
            )
        elif fase in (None, "hecho"):
            evento(
                "reasignado",
                tid,
                "empezará con %s (pedido desde Genesis)" % modelo,
                datos={"modelo": modelo},
            )
        else:
            evento(
                "reasignado",
                tid,
                "anotado %s: se usará en la próxima escritura (ahora está en %s)"
                % (modelo, fase),
                datos={"modelo": modelo},
            )


# Se conservan los dos nombres históricos para no romper entornos antiguos; la decisión nueva
# y honesta usa STARSEED_COLGADO_S y mide cambios del worktree, no conversación en el log.
ARRANQUE_S = int(os.environ.get("STARSEED_ARRANQUE_S", "120"))
ESPERA_429_S = int(
    os.environ.get("STARSEED_ESPERA_429_S", "75")
)  # 429: esperar y reintentar el mismo modelo
ESPERA_PROVEEDOR_S = int(
    os.environ.get("STARSEED_ESPERA_PROVEEDOR_S", "2700")
)  # todo caído: esperar hasta 45 min (Mac); en nube se usa NUBE_ESPERA_PROVEEDOR_S
# NUB1218B: en la nube, si en 5 min ningún escritor tiene cupo, la tarea vuelve a la cola
NUBE_ESPERA_PROVEEDOR_S = int(os.environ.get("STARSEED_NUBE_ESPERA_PROVEEDOR_S", "300"))
# Tope de UNA llamada de escritura de opencode (2026-09-06, Ola 261): NIM iba a 5-10 tok/s y
# un archivo de 300 líneas tardaba 8-20 min; el corte fijo de 1500 s mataba escrituras largas
# legítimas. Ahora se configura y también sirve de base al umbral de estancamiento.
ESCRITURA_S = int(os.environ.get("STARSEED_ESCRITURA_S", "1500"))
ESTANCADO_S = int(
    os.environ.get("STARSEED_ESTANCADO_S", str(max(900, ESCRITURA_S // 2)))
)  # sin escribir nada = parada; nunca menos que media escritura
LATIDO_S = int(
    os.environ.get("STARSEED_LATIDO_S", "120")
)  # cada cuánto se publica al bus

# ── Registro compartido de medios y arriendos (2026-09-09) ─────────────────
# Cada motor publica SU latido. Un segundo orquestador puede ver morir al primero, vencer sus
# arriendos y retomar la tarea en el mismo worktree; el JSON no contiene claves ni sus valores.
MEDIOS_JSON = os.path.join(OLAS, "medios.json")
# (ENJ1129A) Poda del registro: los medios sin arriendo y sin latido en 7 días se van; como
# mucho una pasada por hora bajo el mismo cerrojo, con una copia previa la primera vez.
COPIA_ANTES_DE_PODAR = MEDIOS_JSON + ".antes-de-podar"
PODA_MAX_EDAD_S = int(os.environ.get("STARSEED_PODA_MEDIOS_S", str(7 * 24 * 3600)))
PODA_CADA_S = int(os.environ.get("STARSEED_PODA_CADA_S", "3600"))
LATIDO_MEDIO_MAX_S = int(os.environ.get("STARSEED_LATIDO_MEDIO_MAX_S", "90"))
ARRIENDO_S = int(os.environ.get("STARSEED_ARRIENDO_S", "120"))
COLGADO_S = int(
    os.environ.get("STARSEED_COLGADO_S", os.environ.get("STARSEED_ESTANCADO_S", "300"))
)
# Silencio que se consiente ANTES de la primera escritura, mientras el agente se orienta
# (leer AGENTS.md, mirar el árbol, buscar dónde encaja lo que se le pide). Ver el porqué
# medido en `tope_de_silencio` de medios.py.
ORIENTACION_S = int(os.environ.get("STARSEED_ORIENTACION_S", "900"))
_INSTANCIA = re.sub(
    r"[^a-zA-Z0-9_.:-]",
    "-",
    "%s:%s:%s" % (os.environ.get("STARSEED_DONDE", "nube"), MEDIO, os.getpid()),
)
MEDIOS_LOCALES = {
    "opencode": "opencode:" + _INSTANCIA,
    "codex": "codex:" + _INSTANCIA,
}
try:
    import socket as _socket

    _SERVIDOR = _socket.gethostname()
except Exception:
    _SERVIDOR = os.environ.get("STARSEED_DONDE", "nube")
MEDIO_POR_TAREA = {}
REANUDAR_AUTO = set()
ARRENDADAS_EXTERNAS = set()
TAREAS_POR_ID = {}
CAPACIDADES_MEDIOS = {"opencode": 0, "codex": 0}


class ArriendoPerdido(RuntimeError):
    """La tarea ya pertenece a otro medio; este trabajador debe soltarla sin limpiar."""


def _nombre_cola():
    nombre = os.path.basename(sys.argv[1]) if len(sys.argv) > 1 else "cola"
    return os.path.splitext(nombre)[0]


def _leer_medios():
    try:
        datos = json.load(open(MEDIOS_JSON, encoding="utf-8"))
        return datos if isinstance(datos, dict) else {}
    except Exception:
        return {}


def _podar_registro(datos, instante):
    """Una poda por hora del registro de medios, bajo el cerrojo de `_cambiar_medios`."""
    try:
        ultima = float(datos.get("poda") or 0)
    except (TypeError, ValueError):
        ultima = 0.0
    if instante - ultima < PODA_CADA_S:
        return 0
    if not os.path.exists(COPIA_ANTES_DE_PODAR) and os.path.exists(MEDIOS_JSON):
        try:
            shutil.copy2(MEDIOS_JSON, COPIA_ANTES_DE_PODAR)
        except OSError:
            pass
    quitados = podar_medios(datos, instante, PODA_MAX_EDAD_S)
    datos["poda"] = instante
    return quitados


def _cambiar_medios(cambio):
    """Actualiza el registro bajo cerrojo y reemplazo atómico: ninguna ola pisa a otra."""
    os.makedirs(OLAS, exist_ok=True)
    with cerrojo("registro-medios", espera_aviso=9999):
        datos = _leer_medios()
        datos.setdefault("version", 1)
        datos.setdefault("medios", {})
        datos.setdefault("arriendos", {})
        datos.setdefault("historial", {})
        instante = time.time()
        _podar_registro(datos, instante)
        resultado = cambio(datos)
        datos["actualizado"] = time.time()
        temporal = "%s.%d.tmp" % (MEDIOS_JSON, os.getpid())
        with open(temporal, "w", encoding="utf-8") as f:
            json.dump(datos, f, ensure_ascii=False, indent=1)
        os.replace(temporal, MEDIOS_JSON)
        return resultado, datos


def _firma_trabajo(tid):
    """Firma y bytes de archivos realmente cambiados; la charla del modelo no cuenta."""
    wt = os.path.join(WT_BASE, tid)
    if not os.path.isdir(wt):
        return "", 0
    rc, salida = sh(["git", "status", "--porcelain", "-z"], cwd=wt, timeout=20)
    if rc != 0:
        return "", 0
    rutas = []
    partes = salida.split("\0")
    i = 0
    while i < len(partes):
        entrada = partes[i]
        i += 1
        if not entrada:
            continue
        estado = entrada[:2]
        ruta = entrada[3:] if len(entrada) > 3 else ""
        if "R" in estado or "C" in estado:
            if i < len(partes):
                ruta = partes[i] or ruta
                i += 1
        if ruta:
            rutas.append(ruta)
    detalles = []
    total = 0
    for relativa in sorted(set(rutas)):
        absoluta = os.path.join(wt, relativa)
        if os.path.isdir(absoluta):
            for base, carpetas, archivos in os.walk(absoluta):
                carpetas[:] = [c for c in carpetas if c not in (".git", "node_modules")]
                for nombre in archivos:
                    hija = os.path.join(base, nombre)
                    try:
                        stat = os.stat(hija)
                        relativa_hija = os.path.relpath(hija, wt)
                        total += stat.st_size
                        detalles.append((relativa_hija, stat.st_size, stat.st_mtime_ns))
                    except OSError:
                        pass
            continue
        try:
            stat = os.stat(absoluta)
            total += stat.st_size
            detalles.append((relativa, stat.st_size, stat.st_mtime_ns))
        except OSError:
            detalles.append((relativa, -1, 0))
    firma = hashlib.sha256(repr(detalles).encode("utf-8")).hexdigest()
    return firma, total


def _datos_tareas_del_medio(medio_id):
    tareas = sorted(
        tid
        for tid, dueño in MEDIO_POR_TAREA.items()
        if dueño == medio_id
        and (LATIDOS.get(tid) or {}).get("fase") not in (None, "hecho")
    )
    firmas = {}
    for tid in tareas:
        firmas[tid] = int((LATIDOS.get(tid) or {}).get("bytes_trabajo", 0) or 0)
    return tareas, firmas


def anunciar_medio(
    medio_id,
    tipo,
    capacidad,
    tareas=None,
    firmas=None,
    activo=True,
    areas=None,
    origen=None,
    entorno=None,
    cola=None,
    prioridad=0,
    ahora_s=None,
):
    """Publica un latido propio y renueva solo los arriendos que este medio trabaja."""
    instante = time.time() if ahora_s is None else ahora_s
    tareas = list(tareas or [])
    firmas_limpias = {}
    for tid, valor in dict(firmas or {}).items():
        try:
            firmas_limpias[str(tid)] = max(0, int(valor))
        except (TypeError, ValueError):
            continue
    firmas = firmas_limpias

    def cambio(datos):
        previo = datos["medios"].get(medio_id) or {}
        anteriores = previo.get("firmas") or {}
        avanzo = set(anteriores) != set(firmas) or any(
            valor > int(anteriores.get(tid, -1)) for tid, valor in firmas.items()
        )
        avance = (
            instante if avanzo or not tareas else float(previo.get("avance", instante))
        )
        datos["medios"][medio_id] = {
            "id": medio_id,
            "tipo": tipo,
            "motor": tipo,
            "origen": origen or MEDIO,
            "entorno": entorno or os.environ.get("STARSEED_DONDE", "nube"),
            "activo": bool(activo),
            "perfil": "%s:%s:%s"
            % (
                tipo,
                entorno or os.environ.get("STARSEED_DONDE", "nube"),
                origen or MEDIO,
            ),
            "cola": cola if cola is not None else _nombre_cola(),
            "prioridad": float(prioridad),
            "capacidad": max(0, int(capacidad)),
            "carga": len(tareas),
            "tareas": tareas,
            "firmas": firmas,
            "bytes": sum(firmas.values()),
            "latido": instante,
            "avance": avance,
            "areas": list(areas or ["*"]),
        }
        for tid in tareas:
            arriendo = datos["arriendos"].get(tid)
            if arriendo and arriendo.get("medio") == medio_id:
                datos["arriendos"][tid] = renovar_arriendo(
                    arriendo, instante, ARRIENDO_S, os.path.join(WT_BASE, tid)
                )
        return datos["medios"][medio_id]

    return _cambiar_medios(cambio)[0]


def anunciar_medios_locales():
    """Da un latido separado a Opencode y Codex, aunque compartan el director."""
    for tipo, medio_id in MEDIOS_LOCALES.items():
        tareas, firmas = _datos_tareas_del_medio(medio_id)
        disponible = tipo != "codex" or codex_disponible()
        anunciar_medio(
            medio_id,
            tipo,
            CAPACIDADES_MEDIOS[tipo],
            tareas,
            firmas,
            activo=disponible,
            origen=MEDIO,
            prioridad=15 if tipo == "codex" else 0,
        )


def desconectar_medios_locales():
    """Un cierre limpio no obliga a los demás directores a esperar el plazo del latido."""
    for tipo, medio_id in MEDIOS_LOCALES.items():
        anunciar_medio(
            medio_id,
            tipo,
            CAPACIDADES_MEDIOS[tipo],
            activo=False,
            origen=MEDIO,
            prioridad=15 if tipo == "codex" else 0,
        )


def reservar_tarea(tarea):
    """Toma atómicamente una tarea o respeta el arriendo sano de otra instancia."""
    instante = time.time()
    tarea_id = tarea["id"]
    cola_actual = _nombre_cola()

    def cambio(datos):
        anteriores = dict(datos["arriendos"])
        vigentes, vencidos = vencer_arriendos(
            anteriores, datos["medios"], instante, LATIDO_MEDIO_MAX_S, COLGADO_S
        )
        # (2026-09-20, 06:10) Un medio LOCAL «colgado» (300 s sin bytes nuevos en NINGUNA
        # de sus tareas: tres tareas rotando modelos que no escribían) hacía vencer los
        # arriendos de TODAS sus tareas vivas; AG-3 y DV1 perdieron el suyo mientras
        # escribían y acabaron «reasignada» sin que nadie las recuperara. Las tareas que
        # ESTE proceso tiene vivas conservan su arriendo: si de verdad están atascadas,
        # el vigilante de tareas las corta por «estancado», que es su sitio.
        for tid_vivo in list(vencidos):
            previo_vivo = anteriores.get(tid_vivo) or {}
            if previo_vivo.get("medio") in MEDIOS_LOCALES.values() and (
                LATIDOS.get(tid_vivo) or {}
            ).get("fase") not in (None, "hecho"):
                vigentes[tid_vivo] = renovar_arriendo(previo_vivo, instante, ARRIENDO_S)
                vencidos.remove(tid_vivo)
        datos["arriendos"] = vigentes
        if tarea_id in vigentes:
            return vigentes[tarea_id]
        aptos = {
            medio_id: medio
            for medio_id, medio in datos["medios"].items()
            if (medio.get("cola") or cola_actual) == cola_actual
        }
        para_plan = dict(tarea)
        previo = anteriores.get(tarea_id) or {}
        wt_previo = str(previo.get("worktree") or "")
        para_plan["worktree"] = (
            wt_previo if os.path.isdir(wt_previo) else os.path.join(WT_BASE, tarea_id)
        )
        para_plan["reanudar"] = tarea_id in vencidos
        # (2026-10-08) JF2b cambió `repartir` por `ordenar_medios` sobre el registro CRUDO, que
        # no lleva `estado` ni `libres` (los calcula `normalizar_medios`): devolvía [] SIEMPRE y
        # ninguna tarea conseguía arriendo. Desde que se instaló (16:01) el orquestador no
        # empezó ni una tarea con 3 listas y 3 trabajadores libres, latiendo «sin tareas
        # activas». Se vuelve a `repartir`, que normaliza, cuenta la ocupación real y respeta
        # los arriendos vivos; Jev solo deja escrito el porqué (sobre los medios normalizados).
        plan = repartir(
            [para_plan],
            aptos,
            vigentes,
            datos["historial"],
            instante,
            ARRIENDO_S,
            LATIDO_MEDIO_MAX_S,
            COLGADO_S,
        )
        datos["arriendos"] = plan["arriendos"]
        arriendo = datos["arriendos"].get(tarea_id)
        if arriendo is not None:
            try:
                sanos = normalizar_medios(aptos, instante, LATIDO_MEDIO_MAX_S, COLGADO_S)
                orden = ordenar_medios(tarea, sanos, datos["historial"])
                medio_jev, motivo_jev = _jev_enrutado.elegir_medio(tarea, orden, datos["historial"], jev=None)
                if activo_por_entorno(os.environ):
                    sanos_libres = [mid for mid, medio in sanos.items() if medio.get("libres", 0) > 0]
                    cola_de = {mid: m.get("cola", "") for mid, m in aptos.items()}
                    medio_f, motivo = _medio_final(
                        arriendo["medio"], medio_jev, sanos_libres,
                        cola_de, cola_actual, True
                    )
                    arriendo["medio"], arriendo["motivo"] = medio_f, motivo
                else:
                    arriendo["motivo"] = motivo_jev
            except Exception:  # el porqué es informativo: nunca frena el reparto
                pass
        return arriendo

    arriendo = _cambiar_medios(cambio)[0]
    if not arriendo or arriendo.get("medio") not in MEDIOS_LOCALES.values():
        if arriendo:
            ARRENDADAS_EXTERNAS.add(tarea_id)
        return None
    ARRENDADAS_EXTERNAS.discard(tarea_id)
    MEDIO_POR_TAREA[tarea_id] = arriendo["medio"]
    if arriendo.get("reanudar"):
        REANUDAR_AUTO.add(tarea_id)
    return arriendo


def mover_arriendo_al_modelo(tid, modelo):
    """Sincroniza el lease con el motor real cuando una escritura cambia de proveedor."""
    tipo = "codex" if es_modelo_codex(modelo) else "opencode"
    medio_id = MEDIOS_LOCALES[tipo]
    instante = time.time()

    def cambio(datos):
        actual = datos["arriendos"].get(tid) or {"tarea": tid, "desde": instante}
        dueño = actual.get("medio")
        if dueño and dueño not in MEDIOS_LOCALES.values():
            return False
        actual.update(
            {
                "medio": medio_id,
                "area": area_de_tarea(TAREAS_POR_ID.get(tid, {})),
                "worktree": os.path.join(WT_BASE, tid),
            }
        )
        datos["arriendos"][tid] = renovar_arriendo(actual, instante, ARRIENDO_S)
        # Un intento nuevo dispone de sus propios 300 s; no hereda la quietud del modelo caído.
        if medio_id in datos["medios"]:
            datos["medios"][medio_id]["avance"] = instante
        return True

    movido = _cambiar_medios(cambio)[0]
    if not movido:
        return False
    MEDIO_POR_TAREA[tid] = medio_id
    return True


def cerrar_arriendo(tid, exito, segundos):
    """Libera capacidad y aprende del resultado solo si el lease aún era nuestro."""
    medio_id = MEDIO_POR_TAREA.pop(tid, None)
    REANUDAR_AUTO.discard(tid)
    if not medio_id:
        return

    def cambio(datos):
        arriendo = datos["arriendos"].get(tid) or {}
        if arriendo.get("medio") == medio_id:
            datos["arriendos"].pop(tid, None)
            perfil = (datos["medios"].get(medio_id) or {}).get("perfil") or medio_id
            datos["historial"] = registrar_resultado(
                datos["historial"],
                perfil,
                arriendo.get("area") or "general",
                exito,
                segundos,
            )

    _cambiar_medios(cambio)


def arriendo_es_local(tid):
    """Comprueba propiedad, no solo plazo: otro medio pudo recuperar la tarea colgada."""
    arriendo = (_leer_medios().get("arriendos") or {}).get(tid) or {}
    return arriendo.get("medio") in MEDIOS_LOCALES.values()


def arriendo_de_otro(tid):
    """True solo si OTRO medio (no local) tiene el arriendo; ausente no es «de otro»."""
    arriendo = (_leer_medios().get("arriendos") or {}).get(tid) or {}
    dueño = arriendo.get("medio")
    return bool(dueño) and dueño not in MEDIOS_LOCALES.values()


def priorizar_modelos_del_arriendo(tid, modelos):
    """El reparto elige el motor; dentro de él se conserva la rotación de proveedores."""
    medio_id = MEDIO_POR_TAREA.get(tid, "")
    quiere_codex = medio_id.startswith("codex:")
    preferidos = [m for m in modelos if es_modelo_codex(m) == quiere_codex]
    return preferidos + [m for m in modelos if m not in preferidos]


def _foto_latidos():
    """Copia de LATIDOS hecha con copias de C (atómicas bajo el GIL): volcar el dict vivo
    mientras otro hilo late daba «dictionary changed size during iteration»."""
    return {tid: dict(d) for tid, d in list(LATIDOS.items())}


def _volcar_latidos():
    try:
        foto = _foto_latidos()
        with cerrojo("latidos-" + os.path.basename(LAT_JSON), espera_aviso=9999):
            json.dump(
                {
                    "t": ahora(),
                    "cola": os.path.basename(sys.argv[1]) if len(sys.argv) > 1 else "",
                    "medio": MEDIO,
                    "donde": os.environ.get("STARSEED_DONDE", "nube"),
                    "tareas": foto,
                },
                open(LAT_JSON, "w", encoding="utf-8"),
                ensure_ascii=False,
                indent=1,
            )
    except Exception:
        pass


def latir(tid, fase, **kw):
    """Marca en qué fase está una tarea. Cambiar de fase reinicia el reloj de estancamiento."""
    with LOCK_ESTADO:
        d = LATIDOS.setdefault(tid, {})
        if d.get("fase") != fase:
            try:
                base = os.path.getsize(os.path.join(LOGS, tid + ".log"))
            except Exception:
                base = 0
            firma_trabajo, _ = _firma_trabajo(tid)
            # `base` es el tamaño al empezar la fase: sin él no se distingue «escribió algo»
            # de «el log ya venía lleno de una ola anterior».
            d["desde"] = time.time()
            d["avance"] = time.time()
            d["bytes"] = base
            d["base"] = base
            d["firma_trabajo"] = firma_trabajo
            d["bytes_trabajo"] = 0
        d["fase"] = fase
        d["t"] = ahora()
        d.update(kw)
    _volcar_latidos()


# Ventana de contexto por modelo (del catálogo de cada proveedor, 2026-09-04). Aproximada.
CONTEXTO_DE = {
    "moonshotai/kimi-k3": 262144,
    "deepseek-ai/deepseek-v4-flash-0731": 131072,
    "deepseek-ai/deepseek-v4-pro-0813": 131072,
    "qwen/qwen3-coder-plus:free": 1048576,
    "minimax/minimax-m3:free": 1000000,
    "qwen/qwen3.8-max:free": 1000000,
    "deepseek/deepseek-v4-pro": 1048576,
    "mistralai/devstral-medium": 256000,
}
RUTA_OPENCODE_DB = os.path.expanduser("~/.local/share/opencode/opencode.db")


def tokens_por_tarea():
    """Tokens REALES que ha gastado cada tarea, leídos de la base de opencode: cada corrida es
    una `session` cuyo `directory` es el worktree de la tarea, y cada mensaje del asistente
    trae {input, output, reasoning, cache}. Nada de estimar por bytes."""
    fuera = {}
    try:
        import sqlite3

        c = sqlite3.connect("file:%s?mode=ro" % RUTA_OPENCODE_DB, uri=True, timeout=2)
        dirs = {
            sid: (d or "") for sid, d in c.execute("select id, directory from session")
        }
        for sid, data in c.execute("select session_id, data from message"):
            wt = dirs.get(sid, "")
            if WT_BASE not in wt:
                continue
            tid = wt.rstrip("/").rsplit("/", 1)[-1]
            try:
                d = json.loads(data)
            except Exception:
                continue
            if d.get("role") != "assistant":
                continue
            tk = d.get("tokens") or {}
            e = fuera.setdefault(
                tid,
                {
                    "entrada": 0,
                    "salida": 0,
                    "razonamiento": 0,
                    "cacheLeida": 0,
                    "llamadas": 0,
                    "modelos": {},
                },
            )
            e["entrada"] += int(tk.get("input") or 0)
            e["salida"] += int(tk.get("output") or 0)
            e["razonamiento"] += int(tk.get("reasoning") or 0)
            e["cacheLeida"] += int((tk.get("cache") or {}).get("read") or 0)
            e["llamadas"] += 1
            m = "%s/%s" % (d.get("providerID", "?"), d.get("modelID", "?"))
            e["modelos"][m] = (
                e["modelos"].get(m, 0)
                + int(tk.get("input") or 0)
                + int(tk.get("output") or 0)
            )
        c.close()
    except Exception:
        pass
    return fuera


def foto_enjambre(vivas_txt):
    """La foto completa que viaja en cada latido al bus: lo que ve Genesis de
    CUALQUIER máquina, no solo de la que tiene los archivos delante."""
    ahora_s = time.time()
    tokens = tokens_por_tarea()
    tareas = []
    for tid, d in list(LATIDOS.items()):
        if d.get("fase") in (None, "hecho"):
            continue
        modelo = d.get("modelo") or ""
        try:
            bytes_log = os.path.getsize(os.path.join(LOGS, tid + ".log"))
        except Exception:
            bytes_log = 0
        tk = tokens.get(tid) or (
            d.get("tokens") if isinstance(d.get("tokens"), dict) else {}
        )
        tareas.append(
            {
                "id": tid,
                "fase": d.get("fase"),
                **(
                    {"tipo": "analisis", "subfase": str(d.get("subfase") or "")[:80]}
                    if d.get("tipo") == "analisis"
                    else {}
                ),
                "modelo": modelo,
                "proveedor": proveedor_de(modelo) if modelo else "",
                "ventana": CONTEXTO_DE.get(
                    modelo.split("/", 1)[1] if "/" in modelo else modelo
                ),
                "minutos": int((ahora_s - d.get("desde", ahora_s)) / 60),
                "quietoS": int(ahora_s - d.get("avance", ahora_s)),
                "bytesLog": bytes_log,
                "bytesTrabajo": int(d.get("bytes_trabajo", 0) or 0),
                "tokens": tk,
                "intento": d.get("intento", 1),
                "medio": MEDIO,
            }
        )
    salud = _salud()
    registro = _leer_medios()
    medios_vivos = normalizar_medios(
        registro.get("medios") or {}, ahora_s, LATIDO_MEDIO_MAX_S, COLGADO_S
    )
    # (ENJ1129A) Al bus solo van los medios que sirven: los vivos, los arrendados y las
    # caídas de la última hora. Antes viajaban los 2.388 del registro y eso llenó Supabase.
    foto_medios = medios_para_la_foto(
        medios_vivos, registro.get("arriendos") or {}, ahora_s
    )
    # (2026-09-20) Maggasukha: «en cada agente, los datos del servidor de IDE desde donde trabaja,
    # si está en línea, sus alternativas por si ese servidor cae, y el enlace a su proceso en
    # tiempo real». El arriendo de la tarea dice QUÉ medio la tiene (motor:origen:entorno:pid);
    # el registro de medios dice cuáles más están vivos y podrían seguirla (el arriendo caduca
    # a los ARRIENDO_S y otro medio vivo la toma: ese es el traslado automático).
    for t in tareas:
        try:
            t.update(
                ficha_ide(
                    t["id"],
                    registro,
                    medios_vivos,
                    ahora_s,
                    servidor=_SERVIDOR,
                    ruta_log=os.path.join(
                        "starseed_memory_root", "olas", "logs", t["id"] + ".log"
                    ),
                )
            )
        except Exception:
            pass  # la ficha de IDE nunca tumba el latido
    return {
        "cola": os.path.basename(sys.argv[1]) if len(sys.argv) > 1 else "",
        "donde": os.environ.get("STARSEED_DONDE", "nube"),
        "medio": MEDIO,
        "tareas": tareas,
        # «completando» pinta como «escribiendo» en Genesis: es una escritura de alcance.
        # «analizando» (2026-09-29): un sueño profundo también es un agente trabajando.
        "agentesActivos": len(
            [
                t
                for t in tareas
                if t["fase"] in ("escribiendo", "completando", "analizando")
            ]
        ),
        "proveedores": {
            p: {
                "estado": (salud.get(p) or {}).get("estado", "vivo"),
                "llamadasMin": len(CUPOS[p].ts),
                "rpm": CUPOS[p].rpm,
            }
            for p in CUPOS
        },
        "medios": foto_medios["medios"],
        "mediosOmitidos": foto_medios["mediosOmitidos"],
        "arriendos": list((registro.get("arriendos") or {}).values()),
        "memoriaMb": memoria_libre_mb(),
        "integradas": sum(
            1 for v in list(PROG.values()) if v.get("estado") == "commit"
        ),
        "resumen": vivas_txt,
    }


def segundos_de_etime(texto):
    """`etime` de ps (`[[dd-]hh:]mm:ss`) a segundos; None si no se entiende.

    Por qué no `etimes`: el ps de macOS no tiene esa palabra (imprime «keyword not
    found» y deja la fila sin el número), mientras `etime` existe en macOS y Linux.
    La conversión va aparte y pura para poder probarla sin tocar procesos (SUP0211R)."""
    if not isinstance(texto, str):
        return None
    t = texto.strip()
    dias = 0
    if "-" in t:
        dias_txt, _, t = t.partition("-")
        if not dias_txt.isdigit():
            return None
        dias = int(dias_txt)
    partes = t.split(":")
    if len(partes) not in (2, 3) or not all(
        p.isdigit() and p.isascii() for p in partes
    ):
        return None
    nums = [int(p) for p in partes]
    hh = nums[0] if len(nums) == 3 else 0
    mm, ss = nums[-2], nums[-1]
    if mm >= 60 or ss >= 60:
        return None
    return dias * 86400 + hh * 3600 + mm * 60 + ss


def _barrer_tsc_huerfanos():
    """Cada 60 s: mata `node …/bin/tsc` huérfanos (padre muerto o > 20 min) y limpia un
    `pesado.lock` con dueño muerto (2026-09-07, Ola 261, P6b). Por qué: un opencode
    cortado por el vigilante puede dejar su `npx tsc` colgado comiendo 3-5 GB y
    bloqueando el turno del resto de la máquina."""
    try:
        p = subprocess.run(
            ["ps", "-eo", "pid,ppid,etime,args"],
            capture_output=True,
            text=True,
            timeout=15,
        )
        ahora_pid = os.getpid()
        for linea in (p.stdout or "").splitlines():
            if "bin/tsc" not in linea and not linea.strip().endswith(" tsc"):
                continue
            partes = linea.split(None, 3)
            if len(partes) < 4:
                continue
            try:
                pid, ppid = int(partes[0]), int(partes[1])
            except ValueError:
                continue
            # `etime` en vez de `etimes`: macOS no tiene la segunda forma. Una fila sin
            # tiempo claro (columna ausente, «keyword not found») no se toca.
            etime_s = segundos_de_etime(partes[2])
            if etime_s is None:
                continue
            if pid == ahora_pid:
                continue
            if not _pid_vivo(ppid) or etime_s > 20 * 60:
                try:
                    evento(
                        "aviso",
                        "",
                        "tsc huérfano eliminado (pid %d, %d min)"
                        % (pid, etime_s // 60),
                    )
                    os.kill(pid, signal.SIGKILL)
                except Exception:
                    pass
    except Exception:
        pass
    try:
        if _limpiar_pesado_huerfano(os.path.join(CERROJOS, "pesado.lock")):
            pass  # la propia limpieza ya anota el aviso
    except Exception:
        pass


def revisar_puntos_control(ahora: float) -> None:
    """COL1012D: un punto de control cada 5 min por tarea con trabajo a medias. La decisión
    (+300 s, fase de escritura, hay cambios) la da puntos_control/colmena_logica;
    `guardar` es el commit_salvavidas que ya existe (sin tocar su mensaje) + `anotar`."""
    if _puntos_control is None:
        return
    puntos = _puntos_control.cargar(RUTA_PUNTOS)
    tareas = []
    for tid, d in list(LATIDOS.items()):
        # Las fases de escritura salen de colmena_logica (una sola fuente): «escribiendo» y «completando».
        if d.get("fase") not in _puntos_control.colmena.FASES_CON_TRABAJO:
            continue
        try:
            wt = worktree(tid)
        except Exception:
            continue
        tareas.append({"id": tid, "fase": d.get("fase"), "worktree": wt,
                        "punto": puntos.get(tid) or {}})

    def guardar(tid: str) -> None:
        sha = commit_salvavidas(tid)
        _puntos_control.anotar(RUTA_PUNTOS, tid, "ola/" + tid, sha, time.time())

    _puntos_control.revisar(tareas, ahora, guardar, sh=sh)


def vigilante():
    """Comprueba CADA 20 s que las tareas activas avanzan de verdad, en vez de descubrir
    al final que una nunca arrancó. Solo cuentan bytes escritos en el worktree: si pasan
    COLGADO_S sin cambios, corta el motor y el bucle pasa al siguiente medio."""
    ultimo_bus = 0.0
    ultimo_barrido = 0.0
    while not FIN.is_set():
        FIN.wait(20)
        t_ciclo = time.time()
        if t_ciclo - ultimo_barrido >= 60:
            ultimo_barrido = t_ciclo
            try:
                _barrer_tsc_huerfanos()
            except Exception:
                pass
            try:
                refrescar_rotacion()  # una pasarela que revive vuelve sola
            except Exception:
                pass
        try:
            atender_control()
        except Exception:
            pass
        try:
            # (SIS1205B) Un escritor que vuelve recupera sus tareas; se mira cada 5 min.
            if time.time() - _VUELTA["t"] >= 300:
                _VUELTA["t"] = time.time()
                vigilar_vuelta()
        except Exception as e:  # noqa: BLE001 — reponer nunca tumba el vigilante
            print("vigilar_vuelta: %s" % str(e)[:120], flush=True)
        try:
            anunciar_medios_locales()
        except Exception:
            pass
        t = time.time()
        vivas = []
        for tid, d in list(LATIDOS.items()):
            fase = d.get("fase")
            if fase in (None, "hecho"):
                continue
            try:
                bytes_log = os.path.getsize(os.path.join(LOGS, tid + ".log"))
            except Exception:
                bytes_log = 0
            if bytes_log > d.get("bytes", 0):
                d["bytes"] = bytes_log
                # El registro creciendo significa que el agente sigue hablando: está
                # verificando, leyendo o pensando el archivo siguiente. No es lo mismo que
                # escribir, pero desde luego no es estar colgado.
                d["avance_log"] = t
            firma_trabajo, bytes_trabajo = _firma_trabajo(tid)
            if firma_trabajo and firma_trabajo != d.get("firma_trabajo"):
                d["firma_trabajo"] = firma_trabajo
                d["bytes_trabajo"] = int(d.get("bytes_trabajo", 0)) + max(
                    1, bytes_trabajo
                )
                d["avance"] = t
            quieto = int(t - d.get("avance", t))
            vivas.append(
                "%s %s%s %dm"
                % (
                    tid,
                    fase,
                    "/" + (d.get("modelo") or "").split("/")[-1]
                    if d.get("modelo")
                    else "",
                    int((t - d.get("desde", t)) / 60),
                )
            )
            # «completando» (puerta de alcance, Ola 259) es escritura: mismo trato por si se
            # cuelga y misma pintura en Genesis (cuenta como agente escribiendo).
            # Antes de la PRIMERA escritura se consiente más silencio: el agente está
            # leyendo AGENTS.md y mirando el repositorio porque es lo que le pedimos, y a
            # 5-10 tok/s eso no cabe en cinco minutos. Ver `tope_de_silencio` en medios.py
            # para el caso medido que motivó esto (Kimi K3 cortado a los 5 min 17 s
            # habiendo hecho solo lecturas). Una vez ha tocado el worktree, el tope corto
            # vuelve a ser el bueno: ahí sí, cinco minutos parado es estar colgado.
            # ¿Ha dicho algo hace poco, aunque no haya escrito? Medio tope corto de
            # margen basta para distinguir «verificando» de «colgado».
            # EST1217A: pasar el modelo para que tope_de_silencio aplique tope largo a modelos lentos.
            log_fresco = (t - d.get("avance_log", 0)) < max(60, COLGADO_S / 2)
            modelo = d.get("modelo")
            tope_silencio = tope_de_silencio(
                d.get("bytes_trabajo", 0), COLGADO_S, ORIENTACION_S, log_fresco, modelo=modelo
            )
            if fase in ("escribiendo", "completando") and quieto > tope_silencio:
                with PROCESOS_LOCK:
                    p = PROCESOS.get(tid)
                d["avance"] = t
                # EST1217A: si es modelo lento y ya escribió (bytes_trabajo > 0), no matamos:
                # pasamos a fase "completando" para que vaya a puertas (tsc/vitest/revisión).
                if p and p.poll() is None:
                    if _es_modelo_lento(modelo) and d.get("bytes_trabajo", 0) > 0:
                        evento(
                            "estancado",
                            tid,
                            "%d s sin crecer en bytes con %s (tope %d s, modelo lento con trabajo): paso a puertas sin reorganizar"
                            % (quieto, modelo, tope_silencio),
                        )
                        # Transición a fase "completando" para activar puertas; no cuenta como corte.
                        latir(tid, "completando", modelo=modelo)
                    else:
                        evento(
                            "estancado",
                            tid,
                            "%d s sin crecer en bytes con %s (tope %d s, %s): medio COLGADO → vence su arriendo y reorganizo"
                            % (
                                quieto,
                                d.get("modelo", "?"),
                                tope_silencio,
                                "aún no había escrito nada"
                                if not d.get("bytes_trabajo")
                                else "ya había escrito",
                            ),
                        )
                        CORTADOS.add(tid)
                        try:
                            matar_grupo(p)
                        except Exception:
                            pass
        _volcar_latidos()
        try:
            revisar_puntos_control(time.time())
        except Exception:
            pass
        if t - ultimo_bus >= LATIDO_S:
            ultimo_bus = t
            hechas = sum(1 for v in list(PROG.values()) if v.get("estado") == "commit")
            texto_latido = "%s · %d integradas" % (
                " | ".join(vivas) or "sin tareas activas",
                hechas,
            )
            try:
                evento(
                    "latido", "", texto_latido, datos=foto_enjambre(" | ".join(vivas))
                )
            except Exception:
                evento("latido", "", texto_latido)


def _siguiente_cruzando_proveedor(pendientes, por_proveedor):
    """Saca el siguiente modelo prefiriendo un proveedor poco usado en esta tarea.

    Sin esto, la rotación gastaba los intentos en la misma pasarela (dos groq
    seguidos el 2026-09-14) y la tarea moría sin haber tocado las otras cinco que
    estaban vivas. Si todos los candidatos ya pasaron del tope, se coge el primero:
    más vale intentarlo otra vez que rendirse.
    """
    if not pendientes:
        return None
    for i, m in enumerate(pendientes):
        if por_proveedor.get(proveedor_de(m), 0) < TOPE_POR_PROVEEDOR:
            return pendientes.pop(i)
    return pendientes.pop(0)


try:
    import sonda_escritor as _sonda
except Exception:  # sin el módulo, se escribe como antes (opencode dirá lo que pase)
    _sonda = None
_SONDA_MEM = _sonda.Memoria() if _sonda else None


def escritor_listo(modelo):
    """(apto, motivo) · sonda de 1 token ANTES de lanzar opencode (2026-10-06, sonda_escritor.py).

    Con la flota agotada, opencode reintentaba en silencio los 429/402 y cada modelo se
    «colgaba» 5 min hasta que el vigilante lo cortaba: siete modelos = 35 min por tarea para
    acabar en «ningún proveedor llegó a intentarlo». La sonda lo sabe en un segundo: un modelo
    retirado o solo de pago sale de la rotación; un cupo diario agotado marca al proveedor
    sin cupo hasta las 00:00 UTC (lo leen todas las olas); lo demás se veta unos minutos.
    Un «responde» vale 10 min por proveedor. `STARSEED_SONDA_ESCRITOR=0` la apaga. Nunca lanza."""
    if _sonda is None or os.environ.get("STARSEED_SONDA_ESCRITOR") == "0":
        return True, ""
    try:
        sabido, motivo = _SONDA_MEM.consultar(modelo)
        if sabido is not None:
            return sabido, motivo
        try:
            cfg = json.load(open(RUTA_OPENCODE_CFG, encoding="utf-8"))
        except Exception:
            cfg = {}
        entorno = dict(os.environ)
        entorno.update({k: v for k, v in (ENV or {}).items() if v})
        apto, motivo, horas, muerto = _sonda.sondear(modelo, cfg, entorno)
        _SONDA_MEM.anotar(modelo, apto, motivo, horas)
        if not apto:
            if muerto:
                # Retirado o solo de pago: no vuelve en minutos, pero se re-sondea cada 6 h.
                MUERTOS.add(modelo, horas=6)
            elif horas >= 1:
                marcar_sin_cupo(proveedor_de(modelo), "sonda de escritura: " + motivo, horas=horas)
        return apto, motivo
    except Exception:
        return True, ""


def _anotar_fallido(tid, modelo):
    """Deja constancia en progreso.json de qué modelo NO funcionó en esta tarea, para que un
    reintento —en esta ola o en otra— no vuelva a empezar por él."""
    prev = list(PROG.get(tid, {}).get("modelos_fallidos") or [])
    if modelo not in prev:
        set_estado(tid, modelos_fallidos=(prev + [modelo])[-6:])


def reaccionar_al_fallo(tid, modelo, salida, segundos, pendientes):
    """Reacciona a infraestructura solo tras confirmar que el motor no dejó un diff."""
    clase = clasificar(salida, segundos)
    if clase == "ok":
        return clase
    extracto = " ".join((salida or "").split())[:140] or "sin detalle"
    prov = proveedor_de(modelo)
    if clase == "red":
        set_estado(tid, estado="interrumpida", nota="red caída: " + extracto)
        evento("aviso", tid, "red caída: " + extracto)
        FIN.wait(60)
        limpiar_worktree(tid)
    elif clase == "pasarela":
        marcar_sin_cupo(prov, "pasarela: " + extracto, horas=0.25)
        pendientes[:] = [m for m in pendientes if proveedor_de(m) != prov]
        evento("reenrutado", tid, "%s apartado 15 min: %s" % (prov, extracto))
    elif clase == "cuota":
        kay = _clave_para(prov)
        agotar_clave(
            prov,
            kay["huella"],
            extracto,
            tipo=(
                "429" if "429" in extracto else "402" if "402" in extracto else "cuota"
            ),
        ) if kay else marcar_sin_cupo(prov, extracto, 1 if "429" in extracto else 24)
        pendientes[:] = [m for m in pendientes if proveedor_de(m) != prov]
        evento("reenrutado", tid, "%s apartado por cuota: %s" % (prov, extracto))
    return clase


# ── SIS1205B: «no disponible» no es un fallo del modelo ─────────────────────
_NO_DISPONIBLE = re.compile(
    r"not logged in|please run /login|authentication_error|invalid.api.key|usage limit|"
    r"hit your .{0,20}limit|\b401\b.{0,20}unauthorized|(?:error|http|status).{0,20}\b401\b", re.I)
#: Estados que ya no se van a escribir: sus modelos fallidos no se tocan.
_SIN_REPONER = frozenset({"commit", "hecho", "integrada", "sustituida", "rechazada", "descartada",
                          "no_aplica", "no-aplica", "informe"})
#: Orden de los escritores capaces cuando el fijado no puede escribir.
_PREFIJOS_CAPACES = ("claude/", "codex/")
_VUELTA = {"t": 0.0}  # última vez que se miró si algún escritor volvió


def no_disponible(rc, salida, segundos):
    """PURA: ¿el escritor no estaba (sin sesión, sin cupo, apagado, 401/402/429, rc 126 o salida
    vacía en < 20 s)? Entonces no gasta intento ni entra en `modelos_fallidos`."""
    texto = str(salida or "").strip()
    if rc == 126 or (not texto and segundos < 20):
        return True
    if segundos >= 120:
        return False
    return clasificar(texto, segundos) == "cuota" or bool(
        _NO_DISPONIBLE.search("\n".join(texto.splitlines()[-8:])))


def proveedor_disponible_para_escribir(prov):
    if prov == "claude":
        return claude_disponible_ahora()
    if prov == "codex":
        return codex_disponible() and not sin_cupo(prov)
    return proveedor_vivo(prov) and not sin_cupo(prov)


#: Escritores de cuenta: no tienen sonda HTTP, así que para el resto del código siempre «responden».
_ESCRITORES_DE_CUENTA = ("claude", "codex")


def puede_retomar(modelo):
    """(SUP1206B) ¿Ha vuelto de verdad este escritor? A Claude y a Codex se les pregunta si pueden escribir.

    El 06-12, con Claude frenado por el ritmo de la semana, «claude ha vuelto → retomo la tarea» salió 590
    veces en 11 h: la espera de 45 min duraba 0 s, las tres rondas se gastaban en diez segundos y 85 intentos
    acabaron en «ningún proveedor llegó a intentarlo»."""
    prov = proveedor_de(modelo)
    return prov not in _ESCRITORES_DE_CUENTA or bool(proveedor_disponible_para_escribir(prov))


def orden_si_fijado_no_disponible(base, pedido, disponible):
    """PURA: (orden, modelo fijado). Si el fijado no está, manda el siguiente escritor capaz."""
    if not pedido or disponible(pedido):
        return list(base), pedido
    resto = [m for m in base if m != pedido]
    capaces = [m for m in resto if m.startswith(_PREFIJOS_CAPACES) and disponible(m)]
    return capaces + [m for m in resto if m not in capaces], None


def reponer_modelos(proveedores, simular=False):
    """Quita de `modelos_fallidos` (tareas abiertas) los modelos de `proveedores`, repone
    `modelo_siguiente` y descuenta sus intentos. Devuelve cuántas tareas repuso."""
    proveedores = set(proveedores)
    with LOCK_ESTADO, cerrojo("progreso"):
        disco = _leer_prog_del_disco()
        if not disco or not proveedores:
            return 0
        repuestas = 0
        for tid, e in disco.items():
            if not isinstance(e, dict) or e.get("estado") in _SIN_REPONER:
                continue
            fallidos = list(e.get("modelos_fallidos") or [])
            vueltos = [m for m in fallidos if proveedor_de(m) in proveedores]
            if not vueltos:
                continue
            repuestas += 1
            if simular:
                continue
            cambios = {"modelos_fallidos": [m for m in fallidos if m not in vueltos]}
            if not e.get("modelo_siguiente"):
                cambios["modelo_siguiente"] = sorted(
                    vueltos, key=lambda m: not m.startswith(_PREFIJOS_CAPACES))[0]
                cambios["modelo_repuesto"] = True
            if isinstance(e.get("intentos_auto"), int):
                cambios["intentos_auto"] = max(0, e["intentos_auto"] - len(vueltos))
            e.update(cambios)
            # La copia en memoria queda al día; si aún no tenía la tarea, la toma del disco.
            PROG.setdefault(tid, dict(e)).update(cambios)
        if repuestas and not simular:
            _escribir_atomico(PROG_JSON, json.dumps(disco, ensure_ascii=False, indent=1))
        return repuestas


def _proveedores_fallidos():
    return {proveedor_de(m) for e in (_leer_prog_del_disco() or {}).values() if isinstance(e, dict)
            for m in e.get("modelos_fallidos") or [] if "/" in str(m)}


def vigilar_vuelta(disponible=None):
    """Repone al PASAR un proveedor de no disponible a disponible (estado guardado en OLAS)."""
    disponible = disponible or proveedor_disponible_para_escribir
    ruta = os.path.join(OLAS, "disponibilidad-escritores.json")
    try:
        with open(ruta, encoding="utf-8") as f:
            antes = json.load(f)
    except (OSError, ValueError):
        antes = {}
    ahora_ = dict(antes)
    for prov in _proveedores_fallidos() | set(antes):
        ahora_[prov] = bool(disponible(prov))
    vueltos = {p for p, v in ahora_.items() if v and antes.get(p) is False}
    n = reponer_modelos(vueltos) if vueltos else 0
    if ahora_ != antes:
        _escribir_atomico(ruta, json.dumps(ahora_))
    if n:
        evento("aviso", "", "%s ha vuelto: %d tarea(s) con sus modelos repuestos" % (", ".join(sorted(vueltos)), n))
    return n


def orden_reponer_modelos(argv):
    """`--reponer-modelos [--simular]`: repone lo de todo proveedor que esté disponible ahora."""
    disponibles = {p for p in _proveedores_fallidos() if proveedor_disponible_para_escribir(p)}
    n = reponer_modelos(disponibles, simular="--simular" in argv)
    print("%s %d tarea(s) hoy %s (proveedores disponibles: %s)" % (
        "se repondrían" if "--simular" in argv else "repuestas", n, ahora()[:10],
        ", ".join(sorted(disponibles)) or "ninguno"))
    return n


def debe_pedir_visto_bueno(bloqueante_confirmado, faltan, aprobacion_pedida, argv):
    """(2026-09-06, Ola 261, P4 / BLQ1220D) Decide si la rama pide visto bueno humano antes de integrar.

    Un bloqueo CONFIRMADO por segunda opinión o un alcance incompleto NO se integran solos
    (antes de esta ola, un bloqueo confirmado como B2 o Q1 se fusionaba igual en main): la rama
    queda lista y pasa al flujo `esperando_aprobacion`. Un bloqueo SIN confirmar (sin segunda
    opinión de OTRO proveedor) NO pide visto bueno por sí solo. La bandera `--integrar-bloqueantes`
    recupera el comportamiento antiguo para cuando Maggasukha decide forzarlo a mano.
    Devuelve (True, motivo) o (False, ""). Función pura: la testea test_bloqueo.py.
    """
    if "--integrar-bloqueantes" in (argv or []):
        return False, ""
    if bloqueante_confirmado:
        return True, "revisión bloqueante confirmada"
    if faltan:
        return True, "alcance incompleto: faltan %s" % ", ".join(list(faltan)[:8])
    if aprobacion_pedida:
        return (
            True,
            "pedido por la cola (--aprobacion / STARSEED_APROBACION / aprobacion en la tarea)",
        )
    return False, ""


def _paso_local(tid, nombre, **datos):
    """Como `paso`, pero SOLO al archivo local `olas/pasos/<id>.jsonl` (la ficha de la tarea
    en Genesis lo lee): los pasos de un sueño no viajan al bus, que debe llevar pocos
    eventos y gruesos (contrato de consumo, memory/orquestacion-economica.md §15)."""
    try:
        os.makedirs(PASOS_DIR, exist_ok=True)
        with open(os.path.join(PASOS_DIR, tid + ".jsonl"), "a", encoding="utf-8") as f:
            f.write(
                json.dumps(
                    {"t": ahora(), "tarea": tid, "paso": nombre, **datos},
                    ensure_ascii=False,
                )
                + "\n"
            )
    except Exception:
        pass


def _proveedor_disponible(prov):
    """Lo mismo que mira el revisor: vivo, con cupo y sin 429 reciente."""
    return proveedor_vivo(prov) and not sin_cupo(prov) and not enfriandose(prov)


RUTA_INFORME_PASARELAS = os.path.expanduser("~/.starseed/pasarelas-informe.json")
_FLOTA_AN = {"t": 0.0, "roles": None, "renovando": False, "renovado": 0.0}
_LOCK_FLOTA = threading.Lock()


def _flota_analisis(forzar=False):
    """(2026-09-29) La flota de los sueños, VIVA: lo que el informe de pasarelas da por vivo
    (la «puerta de pasarelas» del arranque la escribe), la rotación de escritores ya filtrada
    por ese informe, los revisores y las sondas. Se recalcula cada 3 min (o al pedirlo)."""
    with _LOCK_FLOTA:
        if not forzar and _FLOTA_AN["roles"] and time.time() - _FLOTA_AN["t"] < 180:
            return _FLOTA_AN["roles"]
    try:
        refrescar_rotacion()
    except Exception:
        pass
    try:
        with open(RUTA_INFORME_PASARELAS, encoding="utf-8") as f:
            informe = json.load(f)
    except Exception:
        informe = {}
    roles = _analista.flota_desde(
        # (IMG1205A) La misma rotación viva que los escritores, con Zen y Antigravity.
        escritores_para_analisis(
            [m for m in list(MODELOS) + list(MODELOS_TODOS) + escritores_de_pasarelas()
             if m not in MUERTOS]),
        list(REVISORES),
        informe,
        dict(SONDAS),
        set(CUPOS) - (set() if hay_clave_zen() else {"opencode"}),
        base=_analista.flota_fija()["mapa"],
    )
    with _LOCK_FLOTA:
        _FLOTA_AN.update(t=time.time(), roles=roles)
    return roles


def _cupo_libre(prov):
    """¿Le queda hueco en su cupo por minuto AHORA? (sin reservarlo)."""
    c = CUPOS.get(prov)
    if c is None:
        return False
    with c.lock:
        t = time.time()
        while c.ts and t - c.ts[0] > 60:
            c.ts.popleft()
        return len(c.ts) < c.rpm


def _renovar_pasarelas_si_viejo(maximo_s=15 * 60, cada_s=10 * 60):
    """Si el informe de pasarelas tiene más de 15 min, lo renueva EN SEGUNDO PLANO (16 tokens
    por pasarela, como la puerta del arranque). Como mucho una vez cada 10 min."""
    try:
        viejo = time.time() - os.path.getmtime(RUTA_INFORME_PASARELAS) > maximo_s
    except OSError:
        viejo = True
    with _LOCK_FLOTA:
        if (
            not viejo
            or _FLOTA_AN["renovando"]
            or time.time() - _FLOTA_AN["renovado"] < cada_s
        ):
            return False
        _FLOTA_AN["renovando"] = True
        _FLOTA_AN["renovado"] = time.time()
    guion = os.path.join(ROOT, "scripts", "puente", "renovador-pasarelas.py")

    def correr():
        try:
            subprocess.run(
                [sys.executable, guion, "--segundos", "20"],
                cwd=ROOT,
                capture_output=True,
                timeout=240,
            )
        except Exception:
            pass
        finally:
            with _LOCK_FLOTA:
                _FLOTA_AN["renovando"] = False
                _FLOTA_AN["t"] = 0.0  # la próxima petición relee la flota

    if os.path.isfile(guion):
        threading.Thread(target=correr, daemon=True).start()
        return True
    with _LOCK_FLOTA:
        _FLOTA_AN["renovando"] = False
    return False


def _refrescar_flota():
    _renovar_pasarelas_si_viejo()
    return _flota_analisis(forzar=True)


def _contexto_agente(rol, area=None, tarea="", max_chars=6000, excluir=()):
    """(2026-09-30) El contexto COMÚN de los agentes (`scripts/puente/contexto_agente.py`):
    reglas permanentes del rol, protocolo Jev, herramientas y área. "" si no está."""
    try:
        import contexto_agente as _ctx

        return _ctx.texto(
            rol, area, tarea, max_chars, raiz=ROOT, excluir=tuple(excluir)
        )
    except Exception:
        return ""


def _decidir():
    """La puerta común de decisión (`scripts/puente/decidir.py`), o None si no está."""
    try:
        import decidir as _dec

        return _dec
    except Exception:
        return None


def _consejo_enjambre():
    """(2026-09-30) Jev en la zona de duda del enjambre de código (`consejo_enjambre.py`)."""
    try:
        import consejo_enjambre as _ce

        return _ce
    except Exception:
        return None


def _consultar_jev():
    dec = _decidir()
    return dec.consultar if dec is not None else None


def _consejo_jev_analisis():
    """(2026-09-30) Jev de consejero para UN sueño: triaje de observaciones y elección de
    modelo, sobre decidir.py (BitNet local → Laya → OpenRouter con techo). None sin él."""
    if _analista is None or not hasattr(_analista, "ConsejoJev"):
        return None
    dec = _decidir()
    if dec is None:
        return None

    def elegir(estado, pregunta, opciones, regla=None, quien=None, dominio=""):
        # Camino caliente (antes de una llamada a la flota): no se espera detrás de un lote de
        # triaje de otro sueño más de 3 s; si Jev está ocupado, manda el turno.
        return dec.consultar(
            "elegir",
            estado,
            pregunta,
            opciones=opciones,
            regla=regla,
            quien=quien,
            dominio=dominio,
            espera_turno=3.0,
        )

    return _analista.ConsejoJev(
        lote=dec.consultar_lote,
        elegir=elegir,
        confirmar=dec.confirmar,
        estado=_analista.JEV_SESION,
    )


# ── (IMG1205A) análisis: salida propia, flota de escritores, espera y reparación ──
ANALISIS_ENFRIAR_S = 10 * 60  # enfriamiento cuando no hay ningún proveedor
ANALISIS_VUELTAS = 6  # tras esto la tarea queda pendiente para otra tanda, nunca «fallo»
_CUPO_ZEN = threading.Semaphore(2)
_CAUSAS_ATASCO = ("ruta de salida no permitida", "ya es de otra tarea",
                  "muertos, sin clave o sin cuota", "sin proveedores")


def corregir_salida_analisis(t, raiz, otras=()):
    """La tarea con una `salida` plana, permitida y que nadie más usa (solo lee disco).
    Se corrige siempre a ruta plana única: starseed_memory_root/imaginacion/agentes/<id-normalizado>.json.
    Nunca se respeta la salida de la tarea madre para derivadas (evita «la salida ya es de otra tarea»)."""
    if _analista is None or not _analista.es_analisis_libre(t):
        return t
    tid = str(t.get("id") or "")
    destino = _analista.ruta_salida_segura(raiz, t.get("salida"))
    if destino is not None:
        previa = _analista._salida_previa(destino[0], t)[0]
        es_derivada = _analista._familia_de_tarea(tid) != tid
        compartida = es_derivada and any(
            o.get("id") != tid and o.get("salida") == t.get("salida") for o in otras)
        # Si es derivada, nunca permitimos que se quede con la salida de la madre:
        # cada tarea debe tener su propia ruta plana única.
        if es_derivada and previa == "propia":
            destino = None
        elif previa == "propia" or (previa == "nada" and not compartida):
            return t
    nombre = _analista._nombre_seguro(tid)
    if len(nombre) > 150:
        nombre = nombre[:130] + "-" + hashlib.sha1(tid.encode("utf-8")).hexdigest()[:12]
    carpeta = _analista.CARPETA_AGENTES.replace(os.sep, "/")
    return dict(t, salida="%s/%s.json" % (carpeta, nombre))


def escritores_para_analisis(modelos):
    """PURA. La rotación de escritores con los nombres que entiende el analista: `agy/` es
    antigravity y de OpenCode Zen entran solo los gratuitos."""
    fuera = []
    for m in modelos:
        if m.startswith("agy/"):
            m = "antigravity/" + m[4:]
        if m.startswith("opencode/") and m not in MODELOS_ZEN_GRATIS:
            continue
        fuera.append(m)
    return fuera


def _texto_por_opencode(modelo, prompt, timeout):
    """Texto de un modelo que solo opencode sabe llamar (Zen), como los escritores, pero en
    una carpeta temporal vacía: nunca en el repositorio."""
    with _CUPO_ZEN, tempfile.TemporaryDirectory() as carpeta:
        p = subprocess.Popen(
            [OPENCODE, "run", prompt, "--model", modelo, "--dir", carpeta],
            cwd=carpeta, stdin=subprocess.DEVNULL, stdout=subprocess.PIPE,
            stderr=subprocess.PIPE, text=True, errors="replace",
            env=entorno_sin_push(entorno_papel(entorno_hijo(_sync_opencode_clave(modelo)), "revisor")),
            start_new_session=True,
        )
        try:
            salida, error = p.communicate(timeout=timeout)
        except subprocess.TimeoutExpired:
            matar_grupo(p)
            p.communicate()
            raise RuntimeError("timeout de opencode con %s" % modelo)
        finally:
            recoger_grupo(p)
    salida = re.sub(r"\x1b\[[0-9;]*m", "", salida or "").strip()
    if p.returncode != 0 or not salida:
        raise RuntimeError("opencode %s rc=%s: %s" % (modelo, p.returncode, (error or "")[-300:]))
    return salida


def llamar_llm_analisis(proveedor, modelo, prompt, timeout=120, max_tokens=2500, json_mode=False):
    if proveedor == "opencode":
        CUPOS["opencode"].esperar()
        return _texto_por_opencode("opencode/" + modelo, prompt, timeout)
    return llamar_llm(proveedor, modelo, prompt, timeout=timeout,
                      max_tokens=max_tokens, json_mode=json_mode)


def atascadas_de_analisis(prog, dia):
    """PURA. Análisis que fallaron el día `dia` (AAAA-MM-DD) por ruta, salida ajena o falta
    de proveedores."""
    return sorted(
        tid for tid, v in prog.items()
        if isinstance(v, dict) and v.get("estado") == "fallo" and v.get("tipo") == "analisis"
        and str(v.get("t") or "").startswith(dia)
        and any(c in str(v.get("nota") or "") for c in _CAUSAS_ATASCO))


def reparar_analisis(dia=None, simular=False):
    """`--reparar`: devuelve a «pendiente» las atascadas; la ruta se corrige al ejecutarlas."""
    ids = atascadas_de_analisis(PROG, dia or time.strftime("%Y-%m-%d"))
    if not simular:
        for tid in ids:
            set_estado(tid, estado="pendiente", nota="reparada (IMG1205A): lista para reintentar")
    return ids


def _ejecutar_analisis(t):
    """(2026-09-29) Rama de los sueños profundos: todo lo hace `analista.ejecutar`, con las
    herramientas de ESTE orquestador (llamar_llm con cupos y rotación de claves, salud de
    proveedores, latidos, progreso). Sin worktree, sin tsc, sin vitest, sin integración."""
    tid = t["id"]
    os.makedirs(LOGS, exist_ok=True)
    ruta_log = os.path.join(LOGS, tid + ".log")

    def registrar(texto):
        # El registro crece con cada llamada: el vigilante lo ve y Genesis también.
        try:
            with open(ruta_log, "a", encoding="utf-8") as f:
                f.write("[%s] %s\n" % (ahora()[11:], texto))
        except Exception:
            pass

    if _analista is None:
        set_estado(
            tid,
            estado="fallo",
            nota="falta analista.py junto al orquestador (instalar.sh)",
        )
        evento(
            "fallo",
            tid,
            "tarea de análisis sin analista.py instalado: bash scripts/enjambre/instalar.sh",
        )
        return None
    # (IMG1205A) La salida se corrige ANTES: una derivada nunca falla por la ruta heredada.
    t = corregir_salida_analisis(t, ROOT, list(TAREAS_POR_ID.values()))
    if (_analista.es_analisis_libre(t) and not str(t.get("prompt") or "").strip()
            and not isinstance(t.get("propuesta"), dict)):
        # Mal formada de origen: reintentarla daría lo mismo. Se aparta para el revisor.
        nota = "apartada: sin encargo (falta «prompt»); hay que corregir la cola, no reintentar"
        set_estado(tid, estado="bloqueada", nota=nota, tipo="analisis")
        evento("aviso", tid, nota)
        return None

    for vuelta in range(1, ANALISIS_VUELTAS + 1):
        sin_nadie, fallos = [], []

        def avisar(tipo, tarea, texto, *resto):
            if tipo == "fallo" and "sin proveedores" in texto:
                sin_nadie.append(texto)
                tipo = "aviso"
            evento(tipo, tarea, texto, *resto)

        def anotar(tarea, **kw):
            # Un «fallo» se retiene: si fue por falta de proveedor, no llega a publicarse.
            if kw.get("estado") == "fallo":
                fallos.append((tarea, kw))
            else:
                set_estado(tarea, **kw)

        resultado = _analista.ejecutar(
            t,
            llamar_llm_analisis,
            evento=avisar,
            set_estado=anotar,
            latir=latir,
            disponible=_proveedor_disponible,
            raiz=ROOT,
            dir_profundo=os.path.join(MEM, "dream", "profundo"),
            log=registrar,
            paso_local=_paso_local,
            es_aviso_de_cuota=es_aviso_de_cuota,
            marcar_sin_cupo=marcar_sin_cupo,
            espera_429_s=ESPERA_429_S,
            espera_proveedor_s=ESPERA_PROVEEDOR_S,
            flota=_flota_analisis,
            cupo_libre=_cupo_libre,
            refrescar=_refrescar_flota,
            # Tras un enfriamiento se empieza sin los vetos de la vuelta anterior.
            salud=_analista.SaludFlota() if vuelta > 1 else None,
            consejo=_consejo_jev_analisis(),
            # (IMG1024E) El analista puede pedir quitar más secciones (p. ej. «salida» al reimaginar).
            contexto=lambda excluir=(), **kw: _contexto_agente(
                excluir=("herramientas",) + tuple(excluir or ()), **kw
            ),
        )
        if not sin_nadie:
            for tarea, kw in fallos:
                set_estado(tarea, **kw)
            return resultado
        if vuelta < ANALISIS_VUELTAS:
            nota = "sin proveedores: espero %d min (vuelta %d de %d)" % (
                ANALISIS_ENFRIAR_S // 60, vuelta, ANALISIS_VUELTAS)
            registrar(nota)
            set_estado(tid, estado="en_curso", nota=nota, tipo="analisis")
            for _ in range(ANALISIS_ENFRIAR_S // 50):
                latir(tid, "analizando", subfase="esperando proveedor", tipo="analisis")
                time.sleep(50)
    set_estado(tid, estado="pendiente", tipo="analisis",
               nota="sin proveedores tras %d vueltas: queda para otra tanda" % ANALISIS_VUELTAS)
    return None


def revision_bloqueante(rev):
    """¿La revisión bloquea? Manda su ÚLTIMA aparición de «seguimiento» (SUP0711E, 2026-11-07).

    Los revisores gratuitos que razonan en voz alta (freellmapi/auto) devuelven el razonamiento
    entero, que repite la regla del enunciado («Bloqueante SOLO por un defecto visible…»): con la
    regla antigua, la palabra suelta contaba como bloqueo aunque la respuesta final dijera
    «Seguimiento: no». Aquí se decide por lo que sigue a la última «seguimiento»: si empieza por
    «no» → False; si por «sí»/«si» → True. Si no la trae, o no empieza por ninguna de las dos, se
    usa la regla de la palabra sobre ese texto (o sobre todo el texto si no hay ninguna).
    Función pura: la testea test_revision_bloqueante_1107.py.
    """
    texto = rev or ""
    bajo = texto.lower()
    pos = bajo.rfind("seguimiento")
    if pos < 0:
        return "bloqueante" in bajo and "no bloqueante" not in bajo
    cola = bajo[pos + len("seguimiento"):]
    limpio = cola.lstrip("*: \t\n\r")
    if re.match(r"no\b", limpio):
        return False
    if re.match(r"s[ií]\b", limpio):
        return True
    return "bloqueante" in cola and "no bloqueante" not in cola


def _extraer_objecion(rev):
    """Extrae la objeción del revisor: lo que sigue a 'sí, bloqueante —' (o 'si, bloqueante -'),
    recortado a 400 caracteres. Devuelve None si no hay objeción extraíble.
    Función pura: la testea test_revision_objecion_1220.py.
    """
    texto = rev or ""
    bajo = texto.lower()
    pos = bajo.rfind("seguimiento")
    if pos < 0:
        return None
    cola = bajo[pos + len("seguimiento"):]
    limpio = cola.lstrip("*: \t\n\r")
    # Busca "sí, bloqueante —" o "si, bloqueante -" (raya em o guión normal)
    match = re.match(r"s[ií]\s*,\s*bloqueante\s*[—-]\s*(.+)", limpio, re.DOTALL)
    if not match:
        return None
    objecion = match.group(1).strip()
    if not objecion:
        return None
    return objecion[:400]


def _cerrar_si_no_aplica(tid, rc, salida, modelo, wt, log, t0):
    """(BLQ1220C) ¿El agente terminó bien, no tocó nada y su respuesta final es «NO APLICA: <motivo>»? Entonces la
    tarea se cierra aquí como `no_aplica` y devuelve True.

    Antes esa salida se tiraba: si los archivos declarados ya existían en main, la tarea iba a las puertas y acababa
    «rechazada: no toco NINGUNO de los N archivos», y de ahí salía otra sucesora (18 en MNU1217Js, GEN1217As y
    GUI1217As). La regla vive en `desatascar.cierre_no_aplica`; sin ella, todo sigue como antes."""
    if rc != 0:
        return False
    try:
        import desatascar as _desatascar

        if not _desatascar.motivo_no_aplica(salida):
            return False
        # Cuenta también lo que la rama ya traía de un intento anterior: eso va a las puertas.
        motivo = _desatascar.cierre_no_aplica(salida, _tocados_por_la_tarea(wt, log))
    except Exception:  # noqa: BLE001 — sin la regla a mano, el camino normal
        return False
    if not motivo:
        return False
    set_estado(
        tid,
        estado="no_aplica",
        modelo=modelo,
        segundos=int(time.time() - t0),
        nota="NO APLICA: " + motivo,
    )
    evento("no_aplica", tid, "%s: NO APLICA: %s" % (modelo, motivo))
    limpiar_worktree(tid)
    return True


def ejecutar(t, intento=1):
    # Sueños profundos: leer y escribir un informe, nunca tocar el repositorio.
    if str(t.get("tipo") or "").strip().lower() == "analisis":
        return _ejecutar_analisis(t)
    tid = t["id"]
    t0 = time.time()
    os.makedirs(LOGS, exist_ok=True)
    log = os.path.join(LOGS, tid + ".log")
    set_estado(
        tid, estado="en_curso", modelo="", segundos=0, nota="intento %d" % intento
    )
    evento("inicio", tid, t.get("titulo", ""))
    # Un lease recuperado equivale a --reanudar: si el medio murió con cambios, se conservan y
    # se continúa por las puertas. Sin cambios reales se crea un worktree limpio como siempre.
    reanudada = False
    try:
        wt = worktree(tid)
    except Exception as e:
        set_estado(tid, estado="fallo", nota=str(e)[:200])
        evento("fallo", tid, "worktree: " + str(e)[:200])
        return
    # (SIS1205B) Una sucesora sin trabajo propio arranca desde la rama de su madre.
    try:
        heredar_rama(tid, wt)
    except Exception as e:
        evento("aviso", tid, "no pude heredar la rama de la madre (%s)" % str(e)[:120])
    # (2026-10-06) Una rama reutilizada se pone al día con main antes de decidir nada:
    # las puertas sobre un main de hace días fallan en pruebas que ya están arregladas.
    try:
        poner_al_dia(tid, wt)
    except Exception as e:
        evento("aviso", tid, "al día con main: no se pudo comprobar (%s)" % str(e)[:120])
    # (2026-09-20, 07:55) Trabajo previo, SIEMPRE (no solo con --reanudar): cambios sin
    # commitear que no sean basura, o commits del salvavidas por delante de main con diff
    # real. Con trabajo previo y sin mensajes del director sin leer → a las puertas; con
    # mensajes sin leer → se escribe primero (MD2b se saltó la objeción del revisor porque
    # el único «cambio» era MENSAJES-DEL-DIRECTOR.md; AG-3 gastó 5 intentos viendo el
    # trabajo ya hecho).
    rc_prev, st_prev = sh(["git", "status", "--porcelain"], cwd=wt, timeout=30)
    if rc_prev and ("--reanudar" in sys.argv or tid in REANUDAR_AUTO):
        set_estado(tid, estado="fallo", nota="status Git falló; worktree conservado")
        evento(
            "fallo",
            tid,
            "no se puede verificar el trabajo previo; no se ejecutan puertas",
        )
        return
    sucios = (
        [
            l
            for l in (st_prev or "").splitlines()
            if l.strip()
            and not es_archivo_basura(l[3:].strip().split(" -> ")[-1].strip('"'))
        ]
        if rc_prev == 0
        else []
    )
    rc_ad, adelante = sh(
        ["git", "rev-list", "--count", "main..HEAD"], cwd=wt, timeout=30
    )
    rc_df, difstat_prev = sh(
        ["git", "diff", "--stat", "main...HEAD"], cwd=wt, timeout=60
    )
    con_commits = (
        rc_ad == 0
        and (adelante or "").strip().isdigit()
        and int(adelante.strip()) > 0
        and rc_df == 0
        and bool((difstat_prev or "").strip())
    )
    sin_leer = _mensajes.pendientes(_mensajes.leer(OLAS, tid), "leido")
    if (sucios or con_commits) and sin_leer:
        evento(
            "aviso",
            tid,
            "trabajo previo en la rama, pero hay %d mensaje(s) del director sin leer: escribo primero"
            % len(sin_leer),
        )
    elif ((PROG.get(tid) or {}).get("heredada") or {}).get("escrita") is False:
        # (SIS1205B) El trabajo heredado es el que fallaba: se escribe antes de ir a las puertas.
        evento("aviso", tid, "trabajo heredado que aún falla: escribo primero")
    elif sucios:
        reanudada = True
        evento(
            "aviso",
            tid,
            "reanudada: el worktree ya tenía %d archivo(s) cambiado(s); salto a tsc"
            % len(sucios),
        )
    elif con_commits:
        reanudada = True
        evento(
            "aviso",
            tid,
            "reanudada: la rama ya lleva %s commit(s) con trabajo previo (%s); salto a tsc"
            % (
                adelante.strip(),
                (difstat_prev.strip().splitlines() or ["?"])[-1].strip()[:80],
            ),
        )
    fallidos = list(PROG.get(tid, {}).get("modelos_fallidos") or [])
    base = [
        m
        for m in modelos_para(tid)
        if m not in MUERTOS
        and proveedor_vivo(proveedor_de(m))
        and apto_para_tarea(m, t)
    ]
    base = priorizar_modelos_del_arriendo(tid, base)
    instante_rotacion = time.time()
    datos_rotacion = leer_rotacion_optimizada(instante_rotacion)
    if isinstance(datos_rotacion, dict) and isinstance(
        datos_rotacion.get("probar"), list
    ):
        # La función de orden es pura: la aptitud y la salud viva se resuelven aquí.
        datos_rotacion = dict(datos_rotacion)
        datos_rotacion["probar"] = [
            m
            for m in datos_rotacion["probar"]
            if isinstance(m, str)
            and "/" in m
            and m not in MUERTOS
            and proveedor_vivo(proveedor_de(m))
            and apto_para_tarea(m, t)
        ]
    base = aplicar_rotacion_optimizada(base, datos_rotacion, instante_rotacion)
    if fallidos:
        # Los que ya se colgaron o no tocaron nada en esta tarea, al final de la cola.
        base = [m for m in base if m not in fallidos] + [
            m for m in base if m in fallidos
        ]
        evento(
            "aviso",
            tid,
            "empiezo por otro modelo: %s ya falló aquí antes"
            % ", ".join(x.split("/")[-1] for x in fallidos[:3]),
        )
    # (2026-09-30) Zona de duda tras un fallo previo: entre los sanos, Jev elige cuál va
    # primero; el orden de arriba es la regla y el respaldo (consejo_enjambre.py).
    _ce = _consejo_enjambre()
    if _ce is not None and fallidos and tid not in REASIGNADOS:
        base, _nota_jev, _ = _ce.ordenar_escritores(t, base, fallidos, _consultar_jev())
        if _nota_jev:
            evento("reenrutado", tid, _nota_jev)
    probados_sin_cambios, salidas_sin_cambios = [], []
    nota_sin_cambios = ""
    exp_sin_cambios = None
    # Los modelos de proveedores caídos NO se descartan: se apartan y se espera a que vuelvan.
    # (El 2026-09-04, VZ2: xkiro sin cuota diaria y nim con «too many requests» → la tarea se
    # dio por fallida en 2 segundos sin que ningún modelo llegara a intentarlo.)
    apartados = [
        m
        for m in modelos_para(tid)
        if m not in MUERTOS
        and apto_para_tarea(m, t)
        and not proveedor_vivo(proveedor_de(m))
    ]
    if tid in REASIGNADOS:
        t = dict(t)
        t["modelo"] = REASIGNADOS.pop(tid)
    elif (PROG.get(tid) or {}).get("modelo_repuesto"):
        # (SIS1205B) Su proveedor volvió: vuelve a ser el primero, una vez.
        t = dict(t, modelo=PROG[tid].get("modelo_siguiente") or t.get("modelo"))
        set_estado(tid, modelo_repuesto=False, modelo_siguiente=None)
    # (NIV1222A) El nivelador de potencia pone delante al especialista de Claude con su modelo.
    base = _anteponer_especialista(tid, t, base, fallidos)
    # (SIS1205B) Fijada a un escritor que no está: no espera, va el siguiente capaz.
    # Al fijado de una pasarela se le revalida la salud antes de darlo por ausente.
    base, pedido = orden_si_fijado_no_disponible(
        base, t.get("modelo"),
        lambda m: revalidar_proveedor(proveedor_de(m))
        if m == t.get("modelo") and not m.startswith(_PREFIJOS_CAPACES)
        else proveedor_disponible_para_escribir(proveedor_de(m)))
    if t.get("modelo") and not pedido:
        evento("reenrutado", tid, "%s no está disponible → siguiente escritor capaz" % t["modelo"])
        t = dict(t, modelo=None)
    if t.get("modelo"):
        # Modelo pedido expresamente: que conste en el latido y que su proveedor se revalide
        # antes de apartarlo por un dato de salud viejo.
        asegurar_modelo_opencode(t["modelo"])
        if revalidar_proveedor(proveedor_de(t["modelo"])):
            apartados = [m for m in apartados if m != t["modelo"]]
        elif t["modelo"] not in apartados:
            apartados.append(t["modelo"])
    modelos = anteponer_modelo_pedido(base, t.get("modelo"))
    # Los escritores de la rotación también deben EXISTIR en opencode.json (Ola 261: llm7 no
    # estaba declarado en la Mac y sus modelos morían en silencio dentro de la rotación).
    for m in modelos:
        asegurar_modelo_opencode(m)
    cambios = reanudada
    modelo_ok = (PROG.get(tid, {}).get("modelo") or modelos[0]) if reanudada else ""
    intentos_reales = 0
    ultimo_fallo = ""
    saturados = {}  # modelo -> veces que el proveedor contestó 429 (se reintenta tras esperar)
    por_proveedor = {}  # proveedor -> intentos ya gastados en él (para cruzar pasarelas)
    ronda = 0
    pendientes = [] if reanudada else list(modelos)
    no_caben = set()  # modelos descartados por tamaño: no «vuelven» nunca (ver abajo)
    # No gastar intentos donde el intento no puede salir bien (2026-09-14, ola 323). Dos de
    # los seis modelos de p323A, p323E y p323G se fueron en Groq, que en su tramo gratuito
    # admite 7-8 mil tokens de entrada cuando el prompt de una tarea de esta casa ronda los
    # veinte mil: «Request too large ... Limit 8000, Requested 19596». Eso no es un fallo
    # transitorio que merezca reintento, es una imposibilidad que se conoce ANTES de llamar.
    if pendientes:
        try:
            _tokens = _limite_proveedor.estimar_tokens(contexto_tarea(t))
            pendientes, _apartados_tam = _limite_proveedor.filtrar_por_tamano(
                pendientes, _tokens
            )
            no_caben.update(_m for _m, _ in _apartados_tam)
            for _m, _motivo in _apartados_tam:
                # OJO: NO van a `apartados`. Esa lista es para modelos que esperan a que su
                # proveedor vuelva, y el segundo bucle los reintenta en cuanto revive. Un
                # modelo que no cabe por tamaño no «vuelve» nunca: reintentarlo sería gastar
                # otra vez el intento que acabamos de ahorrar.
                evento("reenrutado", tid, "no intento %s: %s" % (_m, _motivo))
        except Exception as _e:
            # Medir no puede impedir trabajar: si algo falla aquí, se intenta con todos.
            print("limite_proveedor: %s: %s" % (type(_e).__name__, _e), flush=True)
    while pendientes and not cambios and intentos_reales < TOPE_INTENTOS_ESCRITURA:
        modelo = _siguiente_cruzando_proveedor(pendientes, por_proveedor)
        if not proveedor_vivo(proveedor_de(modelo)):
            if modelo not in apartados:
                apartados.append(modelo)
            evento(
                "reenrutado",
                tid,
                "%s está caído ahora mismo → lo aparto y sigo con otro proveedor"
                % proveedor_de(modelo),
            )
            continue
        _apto, _motivo_sonda = escritor_listo(modelo)
        if not _apto:
            if modelo not in apartados and modelo not in MUERTOS:
                apartados.append(modelo)
            evento(
                "reenrutado",
                tid,
                "%s no puede escribir ahora (%s) → lo aparto sin gastar intento"
                % (modelo, _motivo_sonda),
            )
            continue
        latir(tid, "escribiendo", modelo=modelo, intento=intento)
        t_modelo = time.time()
        rc, out = escribir(
            contexto_tarea(t, wt), modelo, wt, log, timeout=ESCRITURA_S, tid=tid
        )
        if tid in SOLTADAS:
            limpiar_worktree(tid)
            return
        # (2026-12-01, DIR1201H) rc 126 = este escritor NO PUEDE escribir aquí/ahora (Claude con la semana
        # ≥ 85 %, Codex o agy sin instalar o sin sesión). No es un «sin cambios» de la tarea: antes contaba
        # como intento y, con Codex y Claude al frente, una tarea gastaba sus intentos en 9 s, acababa
        # «sin_cambios» y el revisor la partía en trozos que fallaban igual (APR1201R-d1b, GEN1201Vb,
        # COL1201D-d1b, BON1201B-d2, CAN1201Dc-d1-d1b). Se aparta sin gastar intento y sigue la rotación.
        if rc == 126:
            _motivo126 = (str(out or "").strip().splitlines() or ["no disponible"])[0][:140]
            evento("reenrutado", tid, "%s no puede escribir ahora (%s) → lo aparto sin gastar intento"
                   % (modelo, _motivo126))
            continue
        if tid in CORTADOS and tid in REASIGNADOS:
            # Lo cortó Genesis para cambiar de modelo/API: lo que dejó a medias el modelo
            # anterior se descarta (estaba escribiendo cuando se le cortó), el nuevo va
            # primero y el flujo sigue igual (tsc → tests → revisión → integración).
            CORTADOS.discard(tid)
            nuevo = REASIGNADOS.pop(tid)
            sh("git checkout -q -- . && git clean -fdq .", cwd=wt, timeout=60)
            revalidar_proveedor(proveedor_de(nuevo))
            pendientes = [nuevo] + [m for m in pendientes if m != nuevo]
            latir(tid, "escribiendo", modelo=nuevo, intento=intento)
            continue
        _, st = sh(["git", "status", "--porcelain"], cwd=wt, timeout=30)
        if st.strip():
            cambios = True
            modelo_ok = modelo
            try:
                escrito_kb = int(os.path.getsize(log) / 1024)
            except Exception:
                escrito_kb = 0
            paso(
                tid,
                "escritura",
                modelo=modelo,
                segundos=int(time.time() - t0),
                archivos_cambiados=len(st.strip().splitlines()),
                log_kb=escrito_kb,
            )
            anotar_escritura_ok(modelo)
            break
        if tid in CORTADOS:
            # Lo cortó el vigilante por no escribir: el modelo no ha decidido «no hay nada que
            # hacer», se ha colgado. Eso NO puede gastar uno de los dos intentos de la tarea.
            CORTADOS.discard(tid)
            _anotar_fallido(tid, modelo)
            try:
                apartar_si_se_cuelga(tid, modelo)
            except Exception:
                pass
            evento(
                "reenrutado",
                tid,
                "%s se colgó y fue cortado → siguiente modelo, sin gastar intento"
                % modelo,
            )
            continue
        if _cerrar_si_no_aplica(tid, rc, out, modelo, wt, log, t0):
            return
        # La cuenta de ChatGPT no admite el modelo de Codex (400 «model_not_found», desde el
        # 2026-10-23): no es cuota ni culpa de la tarea. Fuera de la rotación 24 h, y el
        # intento NO cuenta, como con una pasarela caída (DEC1028C).
        if modelo in MODELOS_CODEX and _cupo_codex.sin_modelo_en(out):
            try:
                minutos = _cupo_codex.anotar(
                    "cuenta de ChatGPT sin Codex para %s" % modelo,
                    horas=_cupo_codex.HORAS_SIN_MODELO,
                )
            except Exception:
                minutos = 0
            for _m in list(MODELOS_CODEX):
                for _lista in (MODELOS, pendientes, apartados):
                    while _m in _lista:
                        _lista.remove(_m)
            evento(
                "proveedor_caido",
                tid,
                "Codex: la cuenta de ChatGPT no admite %s (model_not_found) → fuera de "
                "la rotación %d min, sin gastar intento" % (modelo, minutos),
            )
            continue
        reaccion = reaccionar_al_fallo(tid, modelo, out, time.time() - t0, pendientes)
        if reaccion == "red":
            return
        if reaccion in ("pasarela", "cuota"):
            continue
        # Agotamiento de la suscripción de ChatGPT: se anota para que las tareas
        # siguientes no repitan la espera, y Codex sale de la rotación de esta ola.
        if modelo in MODELOS_CODEX and _cupo_codex.agotado_en(out):
            try:
                # (SUP0511F) Hasta la hora que da la CLI («try again at Nov 22nd, 2026 7:45 PM»), no 3 h:
                # cada vuelta antes de tiempo le costaba un intento a una tarea.
                _horas_cuota = getattr(_cupo_codex, "horas_de_cuota", None)
                minutos = _cupo_codex.anotar(
                    "escritura: cuota de ChatGPT agotada",
                    horas=_horas_cuota(out, time.time()) if _horas_cuota else 3.0,
                )
            except Exception:
                minutos = 0
            for _m in list(MODELOS_CODEX):
                if _m in MODELOS:
                    MODELOS.remove(_m)
            evento(
                "proveedor_caido",
                tid,
                "Codex sin cuota de ChatGPT: fuera de la rotación %d min "
                "(las demás tareas ya no lo intentan)" % minutos,
            )
        if apartar_si_pide_pago(tid, modelo, out):
            continue
        pista = fallo_de_proveedor(out)
        # (2026-09-08, Ola 286 · G3) Rechazo por FORMATO de opencode: el proveedor acepta la
        # llamada como revisor (HTTP directo) pero su adaptador reenvía un campo que rechaza
        # (Groq y `reasoning_content`). Se marca la pasarela como «solo revisor» y se salta al
        # siguiente PROVEEDOR sin gastar intento: reintentar el mismo modelo sería en balde.
        if error_de_formato(out) and proveedor_de(modelo) in PASARELAS:
            prov = proveedor_de(modelo)
            PASARELAS_SOLO_REVISOR.add(prov)
            evento(
                "aviso",
                tid,
                "%s rechaza el formato de opencode: pasa a solo revisor en esta ejecución"
                % prov,
            )
            continue
        if pista:
            # El proveedor falló: esto NO es «el modelo no vio nada que hacer», así que
            # no gasta intento. Si el modelo está retirado, fuera de la rotación entera.
            ultimo_fallo = pista
            if any(x in pista for x in PISTAS_DEFUNCION):
                # Una pista de defunción ya NO retira por sí sola: la pudo soltar la salida
                # de una herramienta del agente (Ola 264: «git show main:… does not exist»).
                # debe_retirar() lo confirma contra el catálogo del proveedor.
                retirar, motivo = debe_retirar(
                    modelo, out, catalogo_proveedor(proveedor_de(modelo))
                )
                if retirar:
                    MUERTOS.add(modelo, horas=12)
                    evento(
                        "proveedor",
                        tid,
                        "%s retirado (%s) → fuera de la rotación" % (modelo, motivo),
                    )
                else:
                    evento(
                        "aviso",
                        tid,
                        "pista de defunción falsa (venía de la salida de una herramienta): %s"
                        % motivo,
                    )
            elif (
                any(
                    x in pista
                    for x in ("too many requests", "rate limit", "database is locked")
                )
                and saturados.get(modelo, 0) < 2
            ):
                # Saturación pasajera (429, o la base de opencode ocupada por otro agente): no es
                # motivo para quemar la lista entera en segundos. Se espera y se vuelve a intentar
                # el MISMO modelo; a la tercera, siguiente.
                saturados[modelo] = saturados.get(modelo, 0) + 1
                espera = 8 if "database is locked" in pista else ESPERA_429_S
                latir(tid, "esperando cupo", modelo=modelo, intento=intento)
                evento(
                    "aviso",
                    tid,
                    "%s: %s → espero %ds y lo reintento (%d/2)"
                    % (
                        modelo,
                        "base de opencode ocupada" if espera == 8 else "saturado (429)",
                        espera,
                        saturados[modelo],
                    ),
                )
                FIN.wait(espera)
                pendientes.insert(0, modelo)
            else:
                # (2026-09-08, Ola 286 · G3) Si el proveedor es una pasarela y rechaza el FORMATO
                # de opencode, deja de gastar intentos como ESCRITOR pero sigue de revisor: se
                # marca aquí y los modelos que le quedan se saltan sin reintentarlo.
                prov = proveedor_de(modelo)
                if error_de_formato(pista) and prov in PASARELAS:
                    if prov not in PASARELAS_SOLO_REVISOR:
                        PASARELAS_SOLO_REVISOR.add(prov)
                        evento(
                            "aviso",
                            tid,
                            "%s rechaza el formato de opencode: pasa a solo revisor en esta ejecución"
                            % prov,
                        )
                evento(
                    "proveedor",
                    tid,
                    "%s falló por el proveedor (%s) → siguiente modelo"
                    % (modelo, pista),
                )
            continue
        if no_disponible(rc, out, time.time() - t_modelo):
            apartados.append(modelo)
            evento("reenrutado", tid, "%s no estaba disponible → sin gastar intento" % modelo)
            continue
        intentos_reales += 1
        por_proveedor[proveedor_de(modelo)] = (
            por_proveedor.get(proveedor_de(modelo), 0) + 1
        )
        _anotar_fallido(tid, modelo)
        evento(
            "aviso",
            tid,
            "sin cambios con %s (%d/%d) → sigo con otro proveedor"
            % (modelo, intentos_reales, TOPE_INTENTOS_ESCRITURA),
        )
        # (2026-09-30) ¿Otro intento sería en balde? Tras 2 sin cambios de proveedores
        # distintos, Jev puede aceptar «sin cambios» ya (p ≥ 0,85); si calla, se sigue.
        probados_sin_cambios.append(modelo)
        salidas_sin_cambios.append((out or "")[-600:])
        if _ce is not None and pendientes and intentos_reales < TOPE_INTENTOS_ESCRITURA:
            _parar, _nota_parar, exp_sin_cambios = _ce.parar_sin_cambios(
                t,
                intentos_reales,
                probados_sin_cambios,
                pendientes,
                salidas_sin_cambios,
                _consultar_jev(),
            )
            if _parar:
                nota_sin_cambios = _nota_parar
                evento("aviso", tid, _nota_parar)
                break
    # Sin cambios y SIN ningún intento real porque todo estaba caído/saturado: esperar a que
    # vuelva algún proveedor (hasta ESPERA_PROVEEDOR_S) en vez de dar la tarea por perdida.
    # NUB1218B: en la nube, timeout de 5 min (NUBE_ESPERA_PROVEEDOR_S) y la tarea vuelve a la cola.
    en_nube = os.environ.get("STARSEED_DONDE") == "nube"
    espera_proveedor_s = NUBE_ESPERA_PROVEEDOR_S if en_nube else ESPERA_PROVEEDOR_S
    max_rondas = 1 if en_nube else 3
    t_espera_total = time.time()
    
    while (
        not cambios
        and intentos_reales == 0
        and apartados
        and ronda < max_rondas
        and not FIN.is_set()
    ):
        ronda += 1
        latir(tid, "esperando proveedor", modelo="-", intento=intento)
        evento(
            "aviso",
            tid,
            "todos los proveedores útiles están caídos (%s) → espero hasta %d min a que vuelva alguno (ronda %d/%d)"
            % (
                ", ".join(sorted({proveedor_de(m) for m in apartados})),
                espera_proveedor_s // 60,
                ronda,
                max_rondas,
            ),
        )
        t_esp = time.time()
        vueltos = []
        while time.time() - t_esp < espera_proveedor_s and not FIN.is_set():
            # (2026-10-06) Se mira TODA la rotación, no solo los apartados de esta tarea:
            # un proveedor que estaba vetado (MUERTOS) cuando arrancó la tarea nunca entraba
            # en `apartados`, y al volver nadie lo veía. Los vetos ahora caducan y una orden
            # `refrescar_proveedores` del director los borra: aquí se nota en ≤ 30 s.
            candidatos = list(
                dict.fromkeys(
                    apartados + [m for m in modelos_para(tid) if m not in no_caben]
                )
            )
            vueltos = []
            for m in candidatos:
                if (
                    m not in MUERTOS
                    and proveedor_vivo(proveedor_de(m))
                    and apto_para_tarea(m, t)
                    and puede_retomar(m)
                    and escritor_listo(m)[0]
                ):
                    vueltos.append(m)
                    if len(vueltos) >= 3:  # con tres sanos basta; sondear más cuesta tiempo
                        break
            if vueltos:
                break
            FIN.wait(30)
        
        # NUB1218B: en la nube, si se agotó el tiempo total de espera, devolver tarea a la cola
        if en_nube and time.time() - t_espera_total >= NUBE_ESPERA_PROVEEDOR_S:
            proveedores_caidos = sorted({proveedor_de(m) for m in apartados})
            motivo = "nube: %d s sin proveedores disponibles (%s)" % (
                NUBE_ESPERA_PROVEEDOR_S, ", ".join(proveedores_caidos)
            )
            evento("aviso", tid, motivo)
            set_estado(tid, estado="fallo", modelo="-", segundos=int(time.time() - t0),
                       nota=motivo + " — la tarea vuelve a la cola")
            limpiar_worktree(tid, borrar_rama=False)
            return
        
        if not vueltos:
            break
        evento(
            "reenrutado",
            tid,
            "%s ha vuelto → retomo la tarea con %s"
            % (proveedor_de(vueltos[0]), vueltos[0]),
        )
        apartados = [m for m in apartados if m not in vueltos]
        pendientes = vueltos
        saturados = {}
        # misma lógica de escritura, segunda vuelta
        while pendientes and not cambios and intentos_reales < TOPE_INTENTOS_ESCRITURA:
            modelo = _siguiente_cruzando_proveedor(pendientes, por_proveedor)
            if not proveedor_vivo(proveedor_de(modelo)):
                apartados.append(modelo)
                continue
            if not escritor_listo(modelo)[0]:
                if modelo not in MUERTOS:
                    apartados.append(modelo)
                continue
            latir(tid, "escribiendo", modelo=modelo, intento=intento)
            t_modelo = time.time()
            rc, out = escribir(
                contexto_tarea(t, wt), modelo, wt, log, timeout=ESCRITURA_S, tid=tid
            )
            if tid in SOLTADAS:
                limpiar_worktree(tid)
                return
            if tid in CORTADOS and tid in REASIGNADOS:
                CORTADOS.discard(tid)
                nuevo = REASIGNADOS.pop(tid)
                sh("git checkout -q -- . && git clean -fdq .", cwd=wt, timeout=60)
                revalidar_proveedor(proveedor_de(nuevo))
                pendientes = [nuevo] + [m for m in pendientes if m != nuevo]
                latir(tid, "escribiendo", modelo=nuevo, intento=intento)
                continue
            _, st = sh(["git", "status", "--porcelain"], cwd=wt, timeout=30)
            if st.strip():
                cambios = True
                modelo_ok = modelo
                try:
                    escrito_kb = int(os.path.getsize(log) / 1024)
                except Exception:
                    escrito_kb = 0
                paso(
                    tid,
                    "escritura",
                    modelo=modelo,
                    segundos=int(time.time() - t0),
                    archivos_cambiados=len(st.strip().splitlines()),
                    log_kb=escrito_kb,
                )
                anotar_escritura_ok(modelo)
                break
            if tid in CORTADOS:
                CORTADOS.discard(tid)
                _anotar_fallido(tid, modelo)
                try:
                    apartar_si_se_cuelga(tid, modelo)
                except Exception:
                    pass
                evento(
                    "reenrutado",
                    tid,
                    "%s se colgó y fue cortado → siguiente modelo, sin gastar intento"
                    % modelo,
                )
                continue
            if _cerrar_si_no_aplica(tid, rc, out, modelo, wt, log, t0):
                return
            reaccion = reaccionar_al_fallo(
                tid, modelo, out, time.time() - t0, pendientes
            )
            if reaccion == "red":
                return
            if reaccion in ("pasarela", "cuota"):
                continue
            if apartar_si_pide_pago(tid, modelo, out):
                continue
            pista = fallo_de_proveedor(out)
            if error_de_formato(out) and proveedor_de(modelo) in PASARELAS:
                # (2026-09-08, Ola 286 · G3) Igual que en la primera pasada: pasarela que
                # rechaza el formato de opencode → solo revisor, sin gastar intento.
                prov = proveedor_de(modelo)
                PASARELAS_SOLO_REVISOR.add(prov)
                evento(
                    "aviso",
                    tid,
                    "%s rechaza el formato de opencode: pasa a solo revisor en esta ejecución"
                    % prov,
                )
                continue
            if pista:
                ultimo_fallo = pista
                if any(x in pista for x in PISTAS_DEFUNCION):
                    # Misma confirmación que en la primera pasada: no retirar por una pista
                    # que venía de la salida de una herramienta.
                    retirar, motivo = debe_retirar(
                        modelo, out, catalogo_proveedor(proveedor_de(modelo))
                    )
                    if retirar:
                        MUERTOS.add(modelo, horas=12)
                    else:
                        evento(
                            "aviso",
                            tid,
                            "pista de defunción falsa (venía de la salida de una herramienta): %s"
                            % motivo,
                        )
                elif (
                    any(
                        x in pista
                        for x in (
                            "too many requests",
                            "rate limit",
                            "database is locked",
                        )
                    )
                    and saturados.get(modelo, 0) < 2
                ):
                    saturados[modelo] = saturados.get(modelo, 0) + 1
                    latir(tid, "esperando cupo", modelo=modelo, intento=intento)
                    FIN.wait(8 if "database is locked" in pista else ESPERA_429_S)
                    pendientes.insert(0, modelo)
                else:
                    apartados.append(modelo)
                # (2026-09-08, Ola 286 · G3) Mismo trato que en la primera pasada: si la
                # pasarela rechaza el formato de opencode, solo revisor para lo que resta.
                prov = proveedor_de(modelo)
                if error_de_formato(pista) and prov in PASARELAS:
                    if prov not in PASARELAS_SOLO_REVISOR:
                        PASARELAS_SOLO_REVISOR.add(prov)
                        evento(
                            "aviso",
                            tid,
                            "%s rechaza el formato de opencode: pasa a solo revisor en esta ejecución"
                            % prov,
                        )
                evento(
                    "proveedor", tid, "%s falló por el proveedor (%s)" % (modelo, pista)
                )
                continue
            if no_disponible(rc, out, time.time() - t_modelo):
                apartados.append(modelo)
                evento("reenrutado", tid, "%s no estaba disponible → sin gastar intento" % modelo)
                continue
            intentos_reales += 1
            por_proveedor[proveedor_de(modelo)] = (
                por_proveedor.get(proveedor_de(modelo), 0) + 1
            )
            _anotar_fallido(tid, modelo)
            evento(
                "aviso",
                tid,
                "sin cambios con %s (%d/%d) → sigo con otro proveedor"
                % (modelo, intentos_reales, TOPE_INTENTOS_ESCRITURA),
            )
    if not cambios and intentos_reales == 0 and (ultimo_fallo or apartados):
        set_estado(
            tid,
            estado="fallo",
            modelo="-",
            segundos=int(time.time() - t0),
            nota="ningún proveedor respondió (%s)"
            % (ultimo_fallo or "todos caídos")[:60],
        )
        evento(
            "fallo",
            tid,
            "ningún proveedor llegó a intentarlo (%s) — la tarea sigue SIN hacer; relánzala con --solo %s"
            % ((ultimo_fallo or "todos caídos")[:80], tid),
        )
        limpiar_worktree(tid)
        return
    if tid in SOLTADAS:
        limpiar_worktree(tid, borrar_rama=False)
        return
    # (Ola 339 · RS1c) Salvavidas: commitear en la rama del agente ANTES de las
    # puertas (tsc / vitest / revisión). Así una puerta en rojo deja la tarea
    # reparable en vez de tirar el trabajo.
    if cambios:
        sha_salvavidas = commit_salvavidas(tid)
        nota_salvavidas(tid, "ola/" + tid, sha_salvavidas)
        # (SIS1205B) El revisor no parte una tarea con trabajo; la heredada ya tiene escritor.
        marcas = {"trabajo_en_rama": True}
        if (PROG.get(tid) or {}).get("heredada"):
            marcas["heredada"] = dict(PROG[tid]["heredada"], escrita=True)
        set_estado(tid, **marcas)
    if not cambios:
        # (2026-09-20, 06:50) Ningún modelo tocó archivos, pero la rama ya puede llevar el
        # trabajo de un intento anterior commiteado por el salvavidas (AG-3: 3 archivos,
        # +217, con prueba). Los modelos lo ven hecho y no cambian nada: eso NO es «sin
        # cambios», es «ya está»: va a las puertas como cualquier escritura.
        rc_ad, adelante = sh(
            ["git", "rev-list", "--count", "main..HEAD"], cwd=wt, timeout=30
        )
        rc_df, difstat = sh(
            ["git", "diff", "--stat", "main...HEAD"], cwd=wt, timeout=60
        )
        if (
            rc_ad == 0
            and (adelante or "").strip().isdigit()
            and int(adelante.strip()) > 0
            and rc_df == 0
            and (difstat or "").strip()
        ):
            cambios = True
            if not modelo_ok:
                modelo_ok = PROG.get(tid, {}).get("modelo") or (
                    modelos[0] if modelos else "-"
                )
            evento(
                "aviso",
                tid,
                "ningún modelo tocó archivos, pero la rama ya lleva %s commit(s) con trabajo "
                "previo (%s): salto a las puertas con ese trabajo"
                % (
                    adelante.strip(),
                    (difstat.strip().splitlines() or ["?"])[-1].strip()[:80],
                ),
            )
    # Verificación adicional: si git status no detecta cambios pero _tocados_por_la_tarea
    # detecta archivos declarados, el modelo SÍ tocó archivos (caso edge: contenido idéntico a main
    # o reintento donde el trabajo ya está en commits previos sin que el salvavidas cuente).
    if not cambios and t.get("archivos"):
        tocados = _tocados_por_la_tarea(wt, log)
        declarados = set(str(a).strip().lstrip("./") for a in (t.get("archivos") or []))
        if declarados & set(tocados):
            # El modelo tocó al menos un archivo declarado: no es "sin_cambios"
            cambios = True
            if not modelo_ok:
                modelo_ok = PROG.get(tid, {}).get("modelo") or (
                    modelos[0] if modelos else "-"
                )
            evento(
                "aviso",
                tid,
                "git status no detecta cambios pero _tocados_por_la_tarea ve archivos declarados (%s): continuo a puertas"
                % ", ".join(sorted(declarados & set(tocados)))[:100],
            )
    # Verificación para REAPLICAR: si los archivos declarados YA EXISTEN en HEAD (main ya los tiene),
    # el trabajo está hecho aunque el modelo no toque nada. No es "sin_cambios".
    if not cambios and t.get("archivos"):
        declarados = [str(a).strip().lstrip("./") for a in (t.get("archivos") or [])]
        existentes = []
        for decl in declarados:
            rc, out = sh(["git", "ls-files", "--", decl], cwd=wt, timeout=30)
            if rc == 0 and out.strip():
                existentes.append(decl)
        if existentes and len(existentes) == len(declarados):
            # Todos los archivos declarados están en HEAD: trabajo ya integrado
            cambios = True
            if not modelo_ok:
                modelo_ok = PROG.get(tid, {}).get("modelo") or (
                    modelos[0] if modelos else "-"
                )
            evento(
                "aviso",
                tid,
                "archivos declarados ya existen en HEAD (%s): trabajo ya integrado, continuo a puertas"
                % ", ".join(existentes)[:100],
            )
    if not cambios:
        set_estado(
            tid,
            estado="sin_cambios",
            modelo="-",
            segundos=int(time.time() - t0),
            nota=nota_sin_cambios,
            **(
                {"jev_experiencia": exp_sin_cambios}
                if nota_sin_cambios and exp_sin_cambios
                else {}
            ),
        )
        evento("sin_cambios", tid, "ningún modelo tocó archivos")
        limpiar_worktree(tid)
        return
    # ── puerta de alcance (2026-09-06, Ola 259, E2): la escritura no vale si deja archivos ─
    # pedidos sin tocar. Si faltan, UNA pasada de compleción con el mismo modelo; si aun así
    # siguen faltando, aviso «TAREA INCOMPLETA» y el revisor lo recibe explicado (`alcance_txt`).
    alcance_txt = ""
    medida = {"pedidos": [], "tocados": [], "faltan": [], "extra": []}
    if t.get("archivos"):
        medida = alcance_tarea(t, wt)
        hubo_pasada = False
        if medida["faltan"]:
            hubo_pasada = True
            latir(tid, "completando", modelo=modelo_ok)
            # (2026-09-08, Ola 296 · CX1) La pasada de compleción usa el MISMO motor que escribió
            # (`escribir` enruta por el prefijo del modelo): si escribió Codex, completa Codex.
            escribir(
                "Tu tarea pedía tocar estos archivos y no los has tocado: %s.\n"
                "Complétalos ahora siguiendo el enunciado original (te lo repito abajo). "
                "Si de verdad alguno no hace falta tocarlo, escribe en tu respuesta una línea "
                "`SIN TOCAR <ruta>: <motivo>` por cada uno.\n\nEnunciado original:\n%s"
                % (", ".join(medida["faltan"]), t.get("prompt", "")),
                modelo_ok,
                wt,
                log,
                timeout=ESCRITURA_S,
                tid=tid,
            )
            medida = alcance_tarea(t, wt)
        paso(
            tid,
            "alcance",
            pedidos=len(medida["pedidos"]),
            tocados=len(medida["tocados"]),
            faltan=",".join(medida["faltan"])[:300],
            completado=bool(hubo_pasada),
        )
        if medida["faltan"]:
            alcance_txt = "la tarea pedía tocar %d archivos y el diff no toca: %s" % (
                len(medida["pedidos"]),
                ", ".join(medida["faltan"]),
            )
            evento(
                "aviso",
                tid,
                "TAREA INCOMPLETA: faltan %s" % ", ".join(medida["faltan"]),
            )
    # puerta de cableado (2026-09-16): integrado no es aplicado
    _puerta_cableado(tid, t, wt, log, modelo_ok)
    # ENT1129A: comprobar node_modules antes de las puertas (tsc/vitest)
    # Los worktrees comparten node_modules por enlace simbólico; si algo ejecutó
    # `npm install` con NODE_ENV=production, npm poda las devDependencies y
    # vitest/tsc dejan de existir para todos. Reparar sin red (--offline).
    reparacion = _entorno_node.reparar(ROOT)
    if reparacion is not None:
        evento("aviso", tid, "node_modules reparado: faltaban %s (ok=%s)" % (", ".join(reparacion["faltaban"]), reparacion["ok"]))
    # puerta tsc + reparación
    latir(tid, "tsc", modelo=modelo_ok)
    rc, errs = tsc(wt, log)
    errores_antes = len(errs)
    # Un tsc que no terminó no se «repara» escribiendo código: se para con su motivo.
    tsc_roto = bool(errs) and str(errs[0]).startswith(TSC_SIN_TERMINAR)
    # Bucle de reparaciones tsc: hasta TOPE_REPARACIONES_TSC intentos totales
    # (1 inicial + TOPE_REPARACIONES_TSC - 1 reparaciones)
    # (FLU1217B) Si tsc no terminó el bucle sale sin escribir: rc_esc tiene que existir igual.
    rc_esc = None
    reparacion_intentada = False
    for intento_tsc in range(1, TOPE_REPARACIONES_TSC):
        if not (errs and not tsc_roto):
            break
        evento("aviso", tid, "%d errores tsc → reparación (intento %d/%d)" % (len(errs), intento_tsc, TOPE_REPARACIONES_TSC - 1))
        latir(tid, "escribiendo", modelo=modelo_ok)
        rc_esc, _ = escribir(
            "Corrige SOLO estos errores de TypeScript sin cambiar el comportamiento ni tocar otros archivos:\n"
            + "\n".join(errs[:40]),
            modelo_ok,
            wt,
            log,
            timeout=900,
            tid=tid,
        )
        if rc_esc != 0:
            # Escribir falló: no cuenta como reparación, para el bucle
            evento("aviso", tid, "escribir falló en reparación tsc (rc=%s) → sin más intentos" % rc_esc)
            break
        reparacion_intentada = True
        rc, errs = tsc(wt, log)
        tsc_roto = bool(errs) and str(errs[0]).startswith(TSC_SIN_TERMINAR)
    paso(
        tid,
        "tsc",
        errores_antes=errores_antes,
        errores_despues=len(errs),
        reparado=bool(errores_antes and not errs),
    )
    if errs:
        if not tsc_roto:
            _anotar_fallido(tid, modelo_ok)
        nota_fallo, mensaje_fallo = nota_fallo_tsc(errs, tsc_roto, reparacion_intentada, rc_esc, tid)
        set_estado(
            tid,
            estado="fallo_tsc",
            modelo=modelo_ok,
            segundos=int(time.time() - t0),
            nota=nota_fallo + " (rama ola/%s conservada)" % tid,
            fallo_lineas=[str(x)[:300] for x in errs[:20]],
        )
        evento(
            "fallo",
            tid,
            mensaje_fallo,
        )
        limpiar_worktree(tid, borrar_rama=False)
        return
    latir(tid, "tests", modelo=modelo_ok)
    rc, vout = vitest(wt, log)
    if rc == 0:
        paso(tid, "tests", resultado="ok", reparacion=False)
    if _parar_si_vitest_sin_terminar(tid, rc, vout, modelo_ok, t0):
        return
    if rc != 0:
        evento("aviso", tid, "vitest falló → reparación")
        latir(tid, "escribiendo", modelo=modelo_ok)
        escribir(
            "Estos tests de vitest fallan tras tus cambios; corrige el código (o el test si el cambio de comportamiento es el pedido):\n"
            + vout[-4000:],
            modelo_ok,
            wt,
            log,
            timeout=900,
            tid=tid,
        )
        rc, vout = vitest(wt, log)
        # (SUP0411C) Si la vuelta tras la reparación no terminó, no hay veredicto: «no terminó» (medio:tiempo).
        if _parar_si_vitest_sin_terminar(tid, rc, vout, modelo_ok, t0, tras_reparacion=True):
            return
        paso(tid, "tests", resultado="ok" if rc == 0 else "falla", reparacion=True)
        if rc != 0:
            set_estado(
                tid,
                estado="fallo_tests",
                modelo=modelo_ok,
                segundos=int(time.time() - t0),
                nota="vitest falla (rama conservada)",
                fallo_lineas=lineas_de_fallo(vout),
            )
            evento("fallo", tid, "vitest sigue fallando; rama ola/%s conservada" % tid)
            limpiar_worktree(tid, borrar_rama=False)
            return
        # (SUP1206B) La reparación cambió código que tsc ya había dado por bueno: otra vez.
        if _parar_si_tsc_tras_reparar(tid, wt, log, modelo_ok, t0):
            return

    # Puerta condicional Python (p321Jc)
    rc_py, out_py = _puerta_python(wt, tid, log)
    if rc_py != 0:
        rc_py, out_py = _reparar_puerta_python(tid, wt, log, modelo_ok, out_py)
        # (SUP1206B) Como tras reparar vitest: si la reparación tocó algo que compila, tsc otra vez.
        if rc_py == 0 and _parar_si_tsc_tras_reparar(tid, wt, log, modelo_ok, t0):
            return
    if rc_py != 0:
        linea_err = _primera_linea_error(out_py)
        set_estado(
            tid,
            estado="fallo_tests",
            modelo=modelo_ok,
            segundos=int(time.time() - t0),
            nota=linea_err,
            fallo_lineas=lineas_de_fallo(out_py),
        )
        evento(
            "fallo",
            tid,
            "tests python fallan: %s; rama ola/%s conservada" % (linea_err, tid),
        )
        limpiar_worktree(tid, borrar_rama=False)
        return
    # ¿Hizo la tarea que se le pidio, o hizo otra? (2026-09-20)
    declarados = t.get("archivos") or []
    faltan = archivos_declarados_sin_tocar(
        declarados, _tocados_por_la_tarea(wt, log), _leer_del_worktree(wt)
    )
    if declarados and len(faltan) == len(declarados):
        set_estado(
            tid,
            estado="rechazada",
            modelo=modelo_ok,
            segundos=int(time.time() - t0),
            nota="no toco NINGUNO de los %d archivos que declaraba (rama ola/%s conservada)"
            % (len(declarados), tid),
        )
        evento(
            "fallo",
            tid,
            "no toco ninguno de los archivos declarados (%s); rama ola/%s conservada"
            % (", ".join(declarados)[:160], tid),
        )
        _mensajes.anotar(
            OLAS,
            tid,
            "Tu trabajo no toco NINGUNO de los archivos que el encargo declara: %s. "
            "Puede que hayas resuelto otra cosa, o la misma en otro sitio, pero el encargo "
            "nombra esos archivos por una razon. Vuelve a leerlo entero y hazlo AHI. Si de "
            "verdad crees que van en otro sitio, dilo en el commit y explica por que."
            % ", ".join(declarados),
            de="director",
        )
        limpiar_worktree(tid, borrar_rama=False)
        return

    # commit en la rama
    quitar_cerrojo_huerfano(wt)
    sh(
        "git add -A . && git reset -q -- starseed_memory_root 2>/dev/null; true",
        cwd=wt,
        timeout=60,
    )
    _filtrar_commit(wt, tid)  # GUA1113A: ni el commit de la rama lleva lo grande o generado
    rc_deg, out_deg = sh(["git", "diff", "--cached", "--name-only"], cwd=wt, timeout=30)
    nombres_deg = set(out_deg.splitlines()) if rc_deg == 0 else set()
    # (2026-09-21) El salvavidas commitea ANTES que esta puerta, asi que el indice
    # llega vacio casi siempre y la puerta no evaluaba nada: justo el camino donde
    # aparecen los archivos truncados. Ahora se mira tambien lo que la rama cambia
    # sobre main, que es donde vive el trabajo rescatado por el salvavidas.
    rc_br, out_br = sh(
        ["git", "diff", "--name-only", "main...HEAD"], cwd=wt, timeout=30
    )
    if rc_br == 0:
        nombres_deg |= set(out_br.splitlines())
    nombres_sec = {n.strip() for n in nombres_deg if n.strip()}
    nombres_deg = {
        n.strip()
        for n in nombres_deg
        if n.strip() and not n.strip().startswith("starseed_memory_root/")
    }
    if nombres_deg:
        cambios_deg = []
        for r_deg in sorted(nombres_deg):
            p_deg = os.path.join(wt, r_deg)
            desp_deg = (
                open(p_deg, "r", encoding="utf-8", errors="replace").read()
                if os.path.isfile(p_deg)
                else ""
            )
            rc_s, out_s = sh(["git", "show", "main:" + r_deg], cwd=wt, timeout=30)
            if rc_s != 0:
                rc_s, out_s = sh(["git", "show", "HEAD:" + r_deg], cwd=wt, timeout=30)
            ant_deg = out_s if rc_s == 0 else ""
            cambios_deg.append((r_deg, ant_deg, desp_deg))
        razones_deg = archivos_degenerados(cambios_deg)
        if razones_deg:
            nota_deg = ("degenerado: " + "; ".join(razones_deg))[:200]
            set_estado(
                tid,
                estado="fallo",
                modelo=modelo_ok,
                segundos=int(time.time() - t0),
                nota=nota_deg,
            )
            evento(
                "fallo",
                tid,
                "archivos degenerados rechazados: " + "; ".join(razones_deg),
            )
            limpiar_worktree(tid, borrar_rama=False)
            return

    # Puerta de secretos: escanea los mismos cambios (incluyendo starseed_memory_root/)
    # en busca de cadenas con forma de clave.
    if nombres_sec:
        cambios_sec = []
        for r_sec in sorted(nombres_sec):
            p_sec = os.path.join(wt, r_sec)
            desp_sec = (
                open(p_sec, "r", encoding="utf-8", errors="replace").read()
                if os.path.isfile(p_sec)
                else ""
            )
            rc_s, out_s = sh(["git", "show", "main:" + r_sec], cwd=wt, timeout=30)
            if rc_s != 0:
                rc_s, out_s = sh(["git", "show", "HEAD:" + r_sec], cwd=wt, timeout=30)
            ant_sec = out_s if rc_s == 0 else ""
            cambios_sec.append((r_sec, ant_sec, desp_sec))

        escanear = None
        try:
            ruta_puente = os.path.join(ROOT, "scripts", "puente")
            if ruta_puente not in sys.path:
                sys.path.insert(0, ruta_puente)
            import produccion_puertas as _pp
            escanear = _pp.escanear_secretos
        except Exception:
            escanear = None

        razones_sec = secretos_en_cambios(cambios_sec, escanear)
        if razones_sec:
            nota_sec = ("posible secreto: " + "; ".join(razones_sec))[:200]
            set_estado(
                tid,
                estado="fallo",
                modelo=modelo_ok,
                segundos=int(time.time() - t0),
                nota=nota_sec,
            )
            evento(
                "fallo",
                tid,
                "cadenas con forma de clave rechazadas (el análisis de la autopublicación las frena para todos): "
                + "; ".join(razones_sec)
                + ". Si es una clave de prueba, parte el literal ('ghp_' + '…') o usa un valor de marcador (de-prueba, xxxx).",
            )
            limpiar_worktree(tid, borrar_rama=False)
            return

    msg = (
        "%s · %s: %s\n\nEnjambre libre v2 (opencode · %s). Archivos: %s\n\nCo-Authored-By: Enjambre StarSeed <enjambre@starseed.local>"
        % (
            t.get("ola", "Ola"),
            tid,
            t.get("titulo", ""),
            modelo_ok,
            ", ".join(t.get("archivos", []))[:300],
        )
    )
    open("/tmp/enj-msg-%s.txt" % tid, "w", encoding="utf-8").write(msg)
    rc, out = sh(
        "git -c core.hooksPath=/dev/null commit -q -F /tmp/enj-msg-%s.txt" % tid,
        cwd=wt,
        timeout=120,
    )
    # Si lo que falló fue el cerrojo, el trabajo está bien y sería absurdo tirarlo:
    # se quita el cerrojo huérfano y se reintenta UNA vez. Sin esto, la tarea se
    # marca «fallo», el vigilante no relanza los «fallo», y quince minutos de
    # escritura, tsc y pruebas se pierden por un archivo de cero bytes.
    if rc != 0 and "index.lock" in (out or ""):
        if quitar_cerrojo_huerfano(wt):
            evento("aviso", tid, "cerrojo de git huérfano quitado; reintento el commit")
            rc, out = sh(
                "git -c core.hooksPath=/dev/null commit -q -F /tmp/enj-msg-%s.txt"
                % tid,
                cwd=wt,
                timeout=120,
            )
    # (2026-09-21, 00:55) «nothing to commit» NO es un fallo cuando el salvavidas ya
    # dejó el trabajo commiteado antes de las puertas: si tsc y tests no tocaron nada,
    # el commit final no tiene qué añadir y la rama YA lleva el trabajo. Siete tareas
    # (HW-1, CC1, RS3c, DV1, TM1, AG-2, AG-4) se marcaron «fallo» con las puertas en
    # verde por esto. Se comprueba que la rama vaya por delante de main y se sigue.
    if rc != 0 and (
        "nothing to commit" in (out or "") or "working tree clean" in (out or "")
    ):
        rc_ad, adelante = sh(
            ["git", "rev-list", "--count", "main..HEAD"], cwd=wt, timeout=30
        )
        if (
            rc_ad == 0
            and (adelante or "0").strip().isdigit()
            and int(adelante.strip()) > 0
        ):
            # Un commit vacío con el título de la tarea: así main y Genesis ven
            # «345 · NE3-1: …» y no solo «salvavidas · …» (2026-09-21, 01:55).
            rc, out = sh(
                "git -c core.hooksPath=/dev/null commit -q --allow-empty -F /tmp/enj-msg-%s.txt"
                % tid,
                cwd=wt,
                timeout=120,
            )
            evento(
                "aviso",
                tid,
                "commit final sin cambios: el salvavidas ya guardó el trabajo (%s commit(s) por delante de main); sigo a revisión"
                % adelante.strip(),
            )
            rc = 0
    if rc != 0:
        set_estado(
            tid,
            estado="fallo",
            modelo=modelo_ok,
            segundos=int(time.time() - t0),
            nota="commit: " + out[-120:],
        )
        evento("fallo", tid, "commit falló: " + out[-200:])
        limpiar_worktree(tid, borrar_rama=False)
        return
    # revisión cruzada. El diff es el de TODA la rama (main...HEAD): con el salvavidas
    # el trabajo puede ir en commits anteriores y el último ser el vacío con título;
    # `HEAD~1` dejó al revisor sin diff y bloqueó HW-2 (2026-09-20, 05:55).
    latir(tid, "revision", modelo=modelo_ok)
    _, diff = sh(["git", "diff", "main...HEAD", "--stat", "-p"], cwd=wt, timeout=60)
    impacto = impacto_cambios(
        "ola/" + tid
    )  # grafo GitNexus: qué flujos toca la rama (None si no hay índice)
    if impacto:
        paso(
            tid,
            "impacto",
            **{k: v for k, v in impacto.items() if k != "detalle"},
            detalle=" | ".join(impacto["detalle"]),
        )
    revisor, rev, meta_rev = (
        ("", "", {})
        if "--sin-revision" in sys.argv
        else revisar(
            tid, t.get("titulo", ""), diff, impacto_texto(impacto), alcance=alcance_txt
        )
    )
    bloqueante = revision_bloqueante(rev)
    # (PUE1127A) Un «arreglo de compilación» no puede borrar código, comandos ni pruebas para
    # compilar (AB6CDD5AA, 27-11). Solo se evalúan esas tareas; la rama se conserva.
    try:
        import puerta_arreglos as _pa

        _va = _pa.veredicto(diff) if _pa.es_arreglo_de_compilacion(t) else {"ok": True}
    except Exception:
        _va = {"ok": True}  # sin el módulo, todo sigue como antes
    if not _va["ok"]:
        nota_pa = "puerta de arreglos: " + "; ".join(_va["motivos"])
        set_estado(tid, estado="rechazada", modelo=modelo_ok, segundos=int(time.time() - t0), nota=nota_pa)
        evento("rechazada", tid, nota_pa + "; rama ola/%s conservada" % tid)
        limpiar_worktree(tid, borrar_rama=False)
        return
    # Al revisor se le pide expresamente que NO bloquee por no ver el diff entero, y aun así lo
    # hace (Ola 233, C7: «el diff está truncado» sobre un commit que había pasado tsc y vitest).
    # Si el MOTIVO del bloqueo es solo eso, se degrada a aviso: el corte del diff es nuestro.
    objecion = None
    bloqueante_confirmado = False
    if bloqueante:
        motivo = rev.lower().rsplit("seguimiento", 1)[-1][:400]
        objecion = _extraer_objecion(rev)
        excusas = (
            "truncad",
            "cortad",
            "incompleto",
            "no puedo verificar",
            "falta de contexto",
            "no veo el",
            "no se muestra",
            "diff parcial",
        )
        defectos = (
            "null",
            "undefined",
            "fuga",
            "inyec",
            "xss",
            "clave",
            "token",
            "borra",
            "pérdida de datos",
            "perdida de datos",
            "bucle infinito",
            "condición de carrera",
        )
        if any(x in motivo for x in excusas) and not any(x in motivo for x in defectos):
            bloqueante = False
            evento(
                "aviso",
                tid,
                "revisión marcada bloqueante SOLO por no ver el diff entero → degradada a aviso "
                "(el commit ya pasó tsc y vitest)",
            )
        else:
            segundo, dictamen, confirma = confirmar_bloqueo(
                tid, t.get("titulo", ""), motivo, diff
            )
            if segundo and not confirma:
                bloqueante = False
                evento(
                    "aviso",
                    tid,
                    "bloqueo NO confirmado por %s → degradado a aviso: %s"
                    % (segundo, dictamen[:160]),
                )
                rev += "\n\n**Segunda opinión (%s): el bloqueo no se sostiene.** %s" % (
                    segundo,
                    dictamen[:400],
                )
            elif segundo and confirma:
                bloqueante_confirmado = True
                evento(
                    "aviso",
                    tid,
                    "bloqueo CONFIRMADO por %s: %s" % (segundo, dictamen[:160]),
                )
                rev += "\n\n**Segunda opinión (%s): el bloqueo se confirma.** %s" % (
                    segundo,
                    dictamen[:400],
                )
            else:
                # Sin segunda opinión: el bloqueo queda "sin confirmar"
                bloqueante_confirmado = False
    paso(
        tid,
        "revision",
        revisor=revisor or "ninguno",
        bloqueante=bloqueante,
        bloqueante_confirmado=bloqueante_confirmado,
        objecion=objecion,
        caracteres=len(rev or ""),
        segundos=meta_rev.get("segundos", 0),
        intentos=meta_rev.get("intentos", 0),
    )  # Ola 261: quién respondió, cuánto tardó y cuántos se probaron
    if rev:
        with cerrojo("revisiones"), open(REVIS, "a", encoding="utf-8") as f:
            f.write(
                "\n## %s · %s · %s: %s\n**Revisión (%s)**\n\n%s\n"
                % (
                    ahora()[:16],
                    t.get("ola", ""),
                    tid,
                    t.get("titulo", ""),
                    revisor,
                    rev,
                )
            )
    # ── Nodo de aprobación humana (patrón Flowise «human in the loop») ─────────────────
    # Con `--aprobacion`, `STARSEED_APROBACION=1` o `"aprobacion": true` en la tarea, NADA se
    # integra en main sin el visto bueno de Maggasukha: la rama queda lista, Genesis la enseña con su
    # diff y sus comprobaciones, y la orden `aprobar`/`rechazar` llega por el archivo de control
    # (Mac) o por el bus firmado (nube). Si nadie decide en ESPERA_APROBACION_S, la rama se
    # conserva y la tarea queda «pendiente_aprobacion» (se integra a mano o relanzando --solo).
    # (2026-09-06, Ola 261, P4) Y desde la Ola 261 tampoco se integra un bloqueo confirmado ni
    # un alcance incompleto aunque la cola no pidiera aprobación: pasan por el mismo visto
    # bueno. `--integrar-bloqueantes` recupera el comportamiento antiguo si se fuerza a mano.
    # (BLQ1220D) Solo un bloqueo CONFIRMADO por segunda opinión cuenta como confirmado.
    aprobacion_pedida = (
        "--aprobacion" in sys.argv
        or os.environ.get("STARSEED_APROBACION") == "1"
        or bool(t.get("aprobacion"))
    )
    pedir_vb, motivo_vb = debe_pedir_visto_bueno(
        bloqueante_confirmado, medida.get("faltan", []), aprobacion_pedida, sys.argv
    )
    if pedir_vb:
        _, sha_rama = sh(["git", "rev-parse", "--short", "HEAD"], cwd=wt, timeout=30)
        _, stat = sh(["git", "diff", "main...HEAD", "--stat"], cwd=wt, timeout=60)
        resumen_rev = (rev or "").strip().replace("\n", " ")[:400]
        # El veredicto y el MOTIVO van en campos propios, no solo en la prosa de `nota`
        # (2026-09-12). `nota` decía «revisión ok» con solo que el revisor hubiese contestado
        # algo, y el director de orquestación decidía aprobar sola la rama buscando esa
        # subcadena: una puerta levantada por ALCANCE INCOMPLETO se abría igual a los 10
        # minutos. `revisor` dice qué pasó con el revisor —"respondio" no es "aprobó"— y
        # `motivo_vb` conserva POR QUÉ se pidió el visto bueno, que es lo que hay que respetar.
        if bloqueante and not bloqueante_confirmado:
            revisor_dice = "bloqueante_sin_confirmar"
        else:
            revisor_dice = "bloqueante" if bloqueante else ("respondio" if rev else "sin_revisor")
        set_estado(
            tid,
            estado="esperando_aprobacion",
            modelo=modelo_ok,
            segundos=int(time.time() - t0),
            revisor=revisor_dice,
            motivo_vb=motivo_vb,
            objecion=objecion,
            bloqueante_confirmado=bloqueante_confirmado,
            faltan=[str(x) for x in list(medida.get("faltan", []))[:8]],
            nota="rama ola/%s (%s) lista · revisión %s"
            % (
                tid,
                sha_rama.strip(),
                "bloqueante_sin_confirmar" if (bloqueante and not bloqueante_confirmado)
                else ("bloqueante" if bloqueante else ("ok" if rev else "sin revisor")),
            ),
        )
        latir(tid, "esperando aprobación", modelo=modelo_ok)
        # `motivo` (Ola 261, P4): por qué pide visto bueno — cola, bloqueo confirmado o alcance
        # incompleto. Genesis lo enseña junto al resto de campos (rama, sha, diffstat, revisión,
        # bloqueante, modelo, impacto), que se mantienen idénticos al flujo ya existente.
        estado_rev = (
            "bloqueante_sin_confirmar" if (bloqueante and not bloqueante_confirmado)
            else ("bloqueante" if bloqueante else ("ok" if rev else "sin revisor"))
        )
        evento(
            "esperando_aprobacion",
            tid,
            "rama ola/%s lista (%s): tsc 0 · tests ok · revisión %s. Espera tu visto bueno en Genesis. Motivo: %s."
            % (
                tid,
                sha_rama.strip(),
                estado_rev,
                motivo_vb,
            ),
            datos={
                "rama": "ola/" + tid,
                "sha": sha_rama.strip(),
                "diffstat": stat[-1500:],
                "revision": resumen_rev,
                "bloqueante": bloqueante,
                "bloqueante_confirmado": bloqueante_confirmado,
                "objecion": objecion,
                "modelo": modelo_ok,
                "impacto": impacto,
                "motivo": motivo_vb,
            },
        )
        # RESOLUCIÓN AUTOMÁTICA (2026-09-16, pedida por Maggasukha). Antes de ponerse a
        # esperar seis horas, el director mira el diff y los verificadores dicen
        # si tenían pegas. Solo se aprueba sola una rama LIMPIA: revisión no
        # bloqueante, alcance completo y veredicto «aprobar» con confianza alta.
        # Cualquier duda, espera a Maggasukha. Rechazar sola no está contemplado:
        # tirar trabajo es decisión suya, no de un automatismo.
        # El interruptor vive en ~/.starseed/enjambre.json y viene encendido.
        _auto = _resolver_sola(
            tid,
            ficha={
                "bloqueante": bloqueante,
                "bloqueante_confirmado": bloqueante_confirmado,
                "objecion": objecion,
                "revisor": revisor_dice,
                "faltan": list(medida.get("faltan", [])),
                "id": tid,
                "titulo": t.get("titulo", ""),
                "rama": "ola/" + tid,
                "sha": sha_rama.strip(),
                "modelo": modelo_ok,
                "motivo_vb": motivo_vb,
            },
            wt=wt,
        )
        if _auto:
            APROBACIONES[tid] = "aprobar"
            QUIEN_DECIDIO[tid] = _resol.QUIEN

        t_esp = time.time()
        decision = None
        while time.time() - t_esp < ESPERA_APROBACION_S and not FIN.is_set():
            decision = APROBACIONES.pop(tid, None)
            if decision or tid in SOLTADAS:
                break
            FIN.wait(10)
        if tid in SOLTADAS:
            limpiar_worktree(tid, borrar_rama=False)
            return
        if decision == "rechazar":
            quien = QUIEN_DECIDIO.pop(tid, "mando")
            # «desde Genesis» solo si vino de Genesis. Si lo decidió un director
            # automático, se dice su nombre: el que lea esto mañana tiene que poder
            # distinguir una decisión de Maggasukha de un temporizador.
            de_quien = (
                "rechazada desde Genesis"
                if quien == "mando"
                else "rechazada automáticamente por %s (sin revisión humana)" % quien
            )
            set_estado(
                tid,
                estado="rechazada",
                modelo=modelo_ok,
                segundos=int(time.time() - t0),
                quien_decidio=quien,
                nota="%s; rama ola/%s conservada" % (de_quien, tid),
            )
            evento("rechazada", tid, "%s; rama ola/%s conservada" % (de_quien, tid))
            limpiar_worktree(tid, borrar_rama=False)
            return
        if decision != "aprobar":
            set_estado(
                tid,
                estado="pendiente_aprobacion",
                modelo=modelo_ok,
                segundos=int(time.time() - t0),
                nota="sin decisión en %d h; rama ola/%s conservada"
                % (ESPERA_APROBACION_S // 3600, tid),
            )
            evento(
                "pendiente_aprobacion",
                tid,
                "nadie decidió en %d h: rama ola/%s conservada, sin integrar"
                % (ESPERA_APROBACION_S // 3600, tid),
            )
            limpiar_worktree(tid, borrar_rama=False)
            return
    # integración en main (serializada): rebase sobre main y ff
    latir(tid, "integrando", modelo=modelo_ok)
    # ⚠️ El reintento tras un conflicto se lanza FUERA del cerrojo: la Ola 240 (VZ6, 00:13) se
    # quedó «integrando» para siempre porque `ejecutar(intento=2)` se llamaba dentro del
    # `with LOCK_INTEGRAR` y volvía a pedir el mismo cerrojo (no reentrante) → bloqueo eterno.
    reintentar = False
    with LOCK_INTEGRAR, cerrojo("integrar"):
        rc, out = rebase_saltando_basura(wt, tid)
        if rc != 0:
            if intento == 1:
                # (2026-09-20, 14:10) Repetir «sobre el main actual» de verdad: la rama
                # con los commits viejos se guarda como ola/<id>-antes y ola/<id> vuelve a
                # main; el agente recibe el diff de su intento como punto de partida.
                # Antes la rama se conservaba tal cual y el intento 2 volvía a chocar.
                sh(
                    ["git", "branch", "-f", "ola/%s-antes" % tid, "ola/" + tid],
                    cwd=ROOT,
                    timeout=30,
                )
                sh(["git", "reset", "-q", "--hard", "main"], cwd=wt, timeout=60)
                rc_c, en_conf = sh(
                    ["git", "diff", "--name-only", "main...ola/%s-antes" % tid],
                    cwd=ROOT,
                    timeout=30,
                )
                try:
                    _mensajes.anotar(
                        OLAS,
                        tid,
                        "CONFLICTO CON MAIN al integrar tu intento anterior (%s). Ese intento está en la rama "
                        "`ola/%s-antes` (`git diff main...ola/%s-antes` lo enseña entero; tocaba: %s). Tu worktree "
                        "parte AHORA del main actual: vuelve a aplicar ese trabajo A MANO sobre los archivos tal como "
                        "están hoy en main, conservando lo que otras tareas ya integraron ahí. No hagas merge, "
                        "cherry-pick ni rebase de esa rama; no reformatees líneas que no sean tuyas."
                        % (
                            time.strftime("%H:%M"),
                            tid,
                            tid,
                            ", ".join((en_conf or "").split()[:6]) or "?",
                        ),
                        de="orquestador",
                    )
                except Exception:
                    pass
            limpiar_worktree(tid, borrar_rama=False)
            if intento == 1:
                set_estado(
                    tid,
                    estado="conflicto",
                    modelo=modelo_ok,
                    segundos=int(time.time() - t0),
                    nota="reintento sobre main nuevo (intento anterior en ola/%s-antes)"
                    % tid,
                )
                evento(
                    "reintento",
                    tid,
                    "conflicto al integrar → se repite la tarea sobre el main actual",
                )
                reintentar = True
            else:
                set_estado(
                    tid,
                    estado="conflicto",
                    modelo=modelo_ok,
                    segundos=int(time.time() - t0),
                    nota="rama ola/%s conservada" % tid,
                )
                evento(
                    "conflicto",
                    tid,
                    "conflicto persistente; rama ola/%s conservada" % tid,
                )
                return
        else:
            _, sha = sh(["git", "rev-parse", "--short", "HEAD"], cwd=wt, timeout=30)
            rc, out = merge_ff_en_main("ola/" + tid)
            # (2026-10-10) Un `index.lock` huérfano del repo principal (el reinicio de la Mac
            # dejó uno) tiraba integraciones YA revisadas: se quita si es huérfano y se reintenta
            # una vez, igual que en el commit del worktree.
            if rc != 0 and "index.lock" in (out or "") and quitar_cerrojo_huerfano(ROOT):
                evento("aviso", tid, "cerrojo de git huérfano del repo principal quitado; reintento el merge")
                rc, out = merge_ff_en_main("ola/" + tid)
            if rc != 0:
                set_estado(
                    tid,
                    estado="conflicto",
                    modelo=modelo_ok,
                    segundos=int(time.time() - t0),
                    nota="ff falló: " + out[-100:],
                )
                evento("conflicto", tid, "merge ff falló: " + out[-200:])
                limpiar_worktree(tid, borrar_rama=False)
                return
    if reintentar:
        return ejecutar(t, intento=2)
    limpiar_worktree(tid)
    paso(
        tid,
        "integracion",
        sha=sha.strip(),
        resultado="ff",
        intento=intento,
        segundos_total=int(time.time() - t0),
    )
    # (2026-09-06, Ola 261, P4) Si llega aquí con bloqueante=True es porque alguien aprobó en el
    # Genesis o porque se forzó con `--integrar-bloqueantes`: el evento es `commit` (se integró) y
    # la nota lo dice, en vez de publicar «bloqueante» sobre un commit ya dentro de main.
    if bloqueante:
        detalle = (
            "integrado con --integrar-bloqueantes"
            if "--integrar-bloqueantes" in sys.argv
            else "bloqueo revisado y aprobado en Genesis"
        )
        nota = "%s · revisión bloqueante (%s)" % (sha.strip(), detalle)
    else:
        nota = "%s · revisión %s" % (sha.strip(), "ok" if rev else "sin revisor")
    set_estado(
        tid,
        estado="commit",
        modelo=modelo_ok,
        segundos=int(time.time() - t0),
        nota=nota,
        # (2026-11-15, DR1115-1) Al integrar se cierra la puerta: `revisor` y
        # `motivo_vb` son de la puerta que se acaba de pasar. Dejarlos puestos
        # dejaba a la tarea con «bloqueante» DESPUÉS de estar en main, y el
        # desatascador la volvía a arrastrar una y otra vez (DR1115-1 llegó a
        # tres intentos de reparación sobre un código ya integrado).
        revisor="respondio" if bloqueante else ("ok" if rev else "sin_revisor"),
        motivo_vb="",
    )
    evento("commit", tid, "%s integrado en main (%s)" % (sha.strip(), nota))


def ejecutar_seguro(t):
    """Un trabajador nunca muere en silencio: excepción → fallo + evento + limpieza."""
    inicio = time.time()
    perdido = False
    try:
        ejecutar(t)
    except DiscoDesbocado as e:
        # GUA1113A: el agente escribió demasiado y se le cortó. La tarea falla con la razón en claro;
        # el worktree se conserva (sin el archivo desbocado) para que una persona lo mire.
        set_estado(t["id"], estado="fallo", nota=("disco: " + str(e))[:300])
        evento("fallo", t["id"], "parada por tamaño: " + str(e)[:400])
    except ArriendoPerdido as e:
        perdido = True
        evento(
            "reasignada",
            t["id"],
            str(e) + "; conservo su worktree para que continúe allí",
        )
    except Exception as e:
        set_estado(t["id"], estado="fallo", nota=("excepción: " + str(e))[:200])
        evento("fallo", t["id"], "excepción: " + str(e)[:300])
        try:
            limpiar_worktree(t["id"], borrar_rama=False)
        except Exception:
            pass
    finally:
        estado_final = PROG.get(t["id"], {}).get("estado")
        if not perdido:
            try:
                cerrar_arriendo(
                    t["id"], estado_final in ("commit", "informe", "no_aplica"), time.time() - inicio
                )
            except Exception:
                pass
        else:
            MEDIO_POR_TAREA.pop(t["id"], None)
        latir(t["id"], "hecho")
        # ENJ1126B: un intento que acaba sin commit y vuelve a la cola suelta su worktree
        # (con rama de archivo si tenía cambios) y se respeta el tope (trabajadores + 2).
        try:
            if estado_final in ("pendiente", "reasignada", "rechazada"):
                liberar_worktrees(solo={t["id"]}, min_edad_s=0)
                liberar_worktrees(min_edad_s=60, con_tope=True)
        except Exception:
            pass
        # (COL1012D) Integrada o cerrada: su punto de control ya no hace falta.
        try:
            if _puntos_control is not None:
                _puntos_control.quitar(RUTA_PUNTOS, t["id"])
        except Exception:
            pass


# ── orden de la cola vigente (tarea p321G) ──────────────────────────────────
# LÍMITES INNEGOCIABLES (regla de Maggasukha):
#   · NO se toca ninguna tarea ya en marcha. Nada de matar ni reiniciar
#     trabajadores por prioridad: tirar trabajo hecho sale más caro que esperar.
#   · Sigue habiendo UN orquestador: esto no añade procesos ni hilos.
#   · Si al releer la cola una tarea ya no está, simplemente no se coge; si
#     aparece una nueva, entra por su sitio en el orden.
# El punto: cuando un trabajador queda libre, la siguiente tarea se elige por el
# orden de la cola VIGENTE, no por la foto del arranque.


RUTA_GOBERNADOR = os.path.expanduser("~/.starseed/gobernador.json")
_GOBERNADOR = {"mtime": 0.0, "tope": None, "leido": 0.0, "avisado": None}


def tope_gobernador(workers, ruta=RUTA_GOBERNADOR, ahora=None, frescura_s=900):
    """Tope VIVO de trabajadores que fija el gobernador de recursos
    (`scripts/puente/gobernador-recursos.py`, launchd cada minuto).

    Maggasukha (2026-09-20): «bajar el enjambre a 1 trabajador cuando lo use
    interactivo, dinámica y automáticamente». `--workers` sigue siendo el
    máximo; el archivo `~/.starseed/gobernador.json` {"trabajadores": N}
    solo puede BAJARLO. Se relee como mucho cada 20 s y por mtime; si el
    archivo falta, está roto o lleva más de `frescura_s` sin escribirse
    (gobernador muerto), vale `workers`: un gobernador caído nunca frena la
    ola. Nada en marcha se interrumpe: el tope solo decide si se LANZA otro.
    """
    ahora = time.time() if ahora is None else ahora
    if ahora - _GOBERNADOR["leido"] < 20 and _GOBERNADOR["tope"] is not None:
        return min(workers, _GOBERNADOR["tope"])
    _GOBERNADOR["leido"] = ahora
    try:
        st = os.stat(ruta)
        if ahora - st.st_mtime > frescura_s:
            _GOBERNADOR["tope"] = workers
            return workers
        if st.st_mtime != _GOBERNADOR["mtime"]:
            with open(ruta, encoding="utf-8") as f:
                g = json.load(f)
            n = int(g.get("trabajadores") or workers)
            _GOBERNADOR["mtime"] = st.st_mtime
            # (ESP1205) Espacio dedicado: el gobernador retiene los arranques mientras un trabajo pesado
            # de la dirección usa la máquina (`scripts/puente/espacios_dedicados.py`). Lo que está en
            # marcha termina; solo no se LANZA nada nuevo. Sin la marca, el tope nunca baja de 1.
            # La marca caduca sola (`retener_hasta`): si quien la puso desaparece, no retiene para siempre.
            try:
                retiene = g.get("retener_arranques") is True and float(g.get("retener_hasta") or 0) > ahora
            except (TypeError, ValueError):
                retiene = False
            _GOBERNADOR["tope"] = 0 if retiene else max(1, n)
    except (OSError, ValueError, TypeError, AttributeError):
        _GOBERNADOR["tope"] = workers
    tope = min(workers, _GOBERNADOR["tope"])
    if tope != _GOBERNADOR["avisado"]:
        _GOBERNADOR["avisado"] = tope
        print(
            "[gobernador] tope vivo de trabajadores: %d (máximo %d)" % (tope, workers),
            flush=True,
        )
    return tope


def releer_cola_si_cambio(ruta, estado):
    """Relee el archivo de cola solo si su mtime cambió.

    `estado` es un dict mutable {"mtime": float|None, "tareas": {id: tarea},
    "orden": [ids]} que esta función actualiza en el sitio. Devuelve (estado,
    releida): `releida` es True solo cuando el archivo se abrió de verdad
    (mtime distinto). Si el archivo no existe o no parsea, NO se toca nada:
    una cola ilegible un instante no debe vaciar la tanda en marcha.
    """
    try:
        mtime = os.path.getmtime(ruta)
    except OSError:
        return estado, False
    if mtime == estado.get("mtime"):
        return estado, False
    try:
        with open(ruta, encoding="utf-8") as f:
            cruda = json.load(f)
        lista = cruda if isinstance(cruda, list) else cruda.get("tareas") or []
        tareas = [t for t in lista if isinstance(t, dict) and t.get("id")]
    except (OSError, ValueError, AttributeError):
        return estado, False
    estado["mtime"] = mtime
    try:
        from cambio_pedido import aplicar_a_todas as _aplicar_cambios

        tareas = _aplicar_cambios(tareas, PROG)
    except ImportError:
        pass
    estado["tareas"] = {t["id"]: t for t in tareas}
    estado["orden"] = [t["id"] for t in tareas]
    return estado, True


def fusionar_cola(pendientes, estado_cola, ocupadas):
    """Fusiona `pendientes` con la cola vigente, respetando su orden.

    Pura (sin disco, red ni procesos): toda la entrada llega por parámetros.
    - `pendientes`: dict {id: tarea} aún no arrancado; se modifica en el sitio.
    - `estado_cola`: salida de `releer_cola_si_cambio` (tareas + orden vigentes).
    - `ocupadas`: ids en marcha o terminados — NUNCA vuelven a pendientes.

    Devuelve los ids NUEVOS que entran a la tanda (para registrarlos en
    TAREAS_POR_ID y MIAS en main()). Las que ya no están en la cola simplemente
    se retiran; las nuevas se insertan en su posición del orden vigente.
    """
    vigente = estado_cola.get("tareas", {})
    retiradas_nuevas = []
    nuevas = {}
    for tid, tarea in vigente.items():
        if tid in pendientes:
            nuevas[tid] = pendientes[tid]
        elif tid not in ocupadas:
            nuevas[tid] = tarea
            retiradas_nuevas.append(tid)
    orden = {tid: i for i, tid in enumerate(estado_cola.get("orden", []))}
    pendientes.clear()
    for tid in sorted(nuevas, key=lambda x: (orden.get(x, len(orden)), x)):
        pendientes[tid] = nuevas[tid]
    return retiradas_nuevas


def _hay_con_quien_escribir():
    """¿Alguna pasarela devuelve tokens ahora mismo?

    Usa el renovador (`scripts/puente/renovador-pasarelas.py`), que prueba cada una
    con dieciséis tokens. Se le da un margen corto: esto es una puerta de arranque,
    no un diagnóstico. Si no se puede ejecutar, se deja pasar — un fallo de la puerta
    no debe impedir trabajar; lo que no puede pasar es arrancar SABIENDO que no hay
    nadie escribiendo.

    Se puede saltar con STARSEED_SIN_PUERTA_PASARELAS=1 (para pruebas).
    """
    if os.environ.get("STARSEED_SIN_PUERTA_PASARELAS", "").strip() in (
        "1",
        "si",
        "true",
    ):
        return True
    guion = os.path.join(ROOT, "scripts", "puente", "renovador-pasarelas.py")
    if not os.path.isfile(guion):
        return True
    try:
        r = subprocess.run(
            [sys.executable, guion, "--segundos", "20"],
            cwd=ROOT,
            capture_output=True,
            text=True,
            timeout=240,
        )
    except Exception:
        return True
    salida = (r.stdout or "") + (r.stderr or "")
    for linea in salida.splitlines():
        if linea.startswith("OK "):
            print("puerta de pasarelas: %s" % linea.strip()[:120])
    # El renovador sale 0 cuando al menos una escribe, 1 cuando ninguna.
    if r.returncode == 1:
        # Pero codex/antigravity/claude escriben en local sin pasarela HTTP:
        # si están disponibles, el enjambre DEBE arrancar igual.
        if codex_disponible():
            return True
        if _escritor_agy is not None and _escritor_agy.agy_disponible():
            return True
        if claude_disponible_ahora():
            return True
        print(salida.strip()[:1500])
        return False
    return True


def _reparto_del_arbol(sucio):
    """(propias, estorbo, ajenas) del `git status --porcelain` que acabo de leer.

    La decisión vive en `scripts/puente/arbol_de_trabajo.py` (puro y con pruebas) y la regla de
    qué es ESTORBO en `scripts/puente/curacion_logica.py`, la misma que usan el vigilante y el
    director de desatasco. (2026-10-25, ENJ1025A) Un `informe_analisis.md` suelto en la raíz
    contó como «ajeno» y paró el enjambre ~29 h: ahora es estorbo y se aparta.
    Si no puedo importarlo, todo cuenta como ajeno: el guardia vuelve a ser el de antes, que es
    el lado seguro del error.
    """
    try:
        ruta_puente = os.path.join(ROOT, "scripts", "puente")
        if ruta_puente not in sys.path:
            sys.path.insert(0, ruta_puente)
        import arbol_de_trabajo

        return arbol_de_trabajo.clasificar(sucio)
    except Exception:
        return [], [], [l[3:].strip() for l in sucio.splitlines() if l.strip()]


def _apartar_estorbo_del_arbol(estorbo):
    """Aparta (NUNCA borra) el estorbo de `main` a `olas/_apartado/AAAAMMDD/`. Devuelve las rutas
    que movió; vacío si no pudo (entonces el guardia se planta como antes)."""
    try:
        ruta_puente = os.path.join(ROOT, "scripts", "puente")
        if ruta_puente not in sys.path:
            sys.path.insert(0, ruta_puente)
        import curacion_logica

        return [
            ruta
            for ruta, _destino in curacion_logica.apartar_estorbo(
                ROOT, estorbo, destino_base=os.path.join(OLAS, "_apartado")
            )
        ]
    except Exception:
        return []


def _recoger_lo_nuestro(rutas):
    """Commitea las rutas del propio enjambre. True solo si el árbol queda limpio.

    Con rutas explícitas y sin hooks, como hace el director de aprendizaje: aquí
    no se arrastra nada de nadie. Reintenta una vez porque el fallo del 16/09 fue
    un choque de índice con el commit de la ola, no un error de verdad.
    """
    if not rutas:
        return False
    for marca in ("rebase-merge", "rebase-apply", "MERGE_HEAD", "CHERRY_PICK_HEAD"):
        if os.path.exists(os.path.join(ROOT, ".git", marca)):
            return False
    mensaje = "chore(memoria): recojo la contabilidad del enjambre antes de arrancar"
    for intento in range(2):
        try:
            sh(["git", "add", "--"] + list(rutas), timeout=60)
            sh(
                [
                    "git",
                    "-c",
                    "core.hooksPath=/dev/null",
                    "commit",
                    "-q",
                    "-m",
                    mensaje,
                    "--",
                ]
                + list(rutas),
                timeout=120,
            )
        except Exception:
            pass
        _, queda = sh(["git", "status", "--porcelain"], timeout=30)
        if not queda.strip():
            return True
        if intento == 0:
            time.sleep(3)
    return False


def _guardia_del_arbol(sucio):
    """El guardia de `main`: None si se puede arrancar, 2 si NO (y dice por qué en la salida).

    · Trabajo AJENO sin commit → si lleva >15 min y no hay integración en curso, lo pone en
      cuarentena (~/.starseed/cuarentena/) y arranca (DIR1121C). Si no, no arranca.
    · Solo ESTORBO (un informe suelto, una copia `.new`, una cola `.no-lanzada`) → se aparta a
      `olas/_apartado/AAAAMMDD/` y se arranca. (2026-10-25, ENJ1025A) Un `informe_analisis.md`
      paró el enjambre de la Mac ~29 h.
    · Solo la contabilidad del PROPIO enjambre → la commitea y sigue.
    """
    mias, estorbo, ajenas = _reparto_del_arbol(sucio)
    if ajenas:
        # DIR1121C: intentar poner en cuarentena si son cambios antiguos sin cerrojo integrar
        try:
            ruta_puente = os.path.join(ROOT, "scripts", "puente")
            if ruta_puente not in sys.path:
                sys.path.insert(0, ruta_puente)
            import apartar_arbol_sucio
            # La cuarentena trabaja sobre el repo de SU archivo: solo vale si es este `ROOT`.
            mismo_repo = os.path.realpath(apartar_arbol_sucio.ROOT) == os.path.realpath(ROOT)
            if mismo_repo and apartar_arbol_sucio.apartar_si_lleva_tiempo():
                print("main puesto en cuarentena por cambios ajenos >15 min; árbol limpio, arranco")
                return None
        except Exception:
            pass  # Si falla la cuarentena, seguimos con la lógica original
        print(
            "working tree de main con cambios sin commit: %d archivos — no arranco"
            % len(ajenas)
        )
        for ruta in ajenas[:10]:
            print("  ajeno: %s" % ruta)
        return 2
    # (2026-10-25, ENJ1025A) Si TODO lo ajeno es estorbo (un informe suelto en la raíz, una
    # copia `.new`, una cola `.no-lanzada`), se aparta a `olas/_apartado/AAAAMMDD/` (nunca se
    # borra) y se arranca. Un `informe_analisis.md` paró el enjambre de la Mac ~29 h.
    hubo_estorbo = bool(estorbo)
    if estorbo:
        movidos = _apartar_estorbo_del_arbol(estorbo)
        print(
            "aparto %d estorbo(s) sin seguimiento a olas/_apartado/ (NO se borran): %s"
            % (len(movidos), ", ".join(movidos[:10]))
        )
        _, sucio = sh(["git", "status", "--porcelain"], cwd=ROOT, timeout=30)
        mias, estorbo, ajenas = _reparto_del_arbol(sucio)
        if estorbo or ajenas:
            print(
                "working tree de main con cambios sin commit: %d archivos — no arranco"
                % len(estorbo + ajenas)
            )
            for ruta in (ajenas + estorbo)[:10]:
                print("  ajeno: %s" % ruta)
            return 2
    # Solo está sucio por lo que escribe el propio enjambre (la memoria de
    # aprendizaje que deja el director al cerrar la ola). El 16/09 eso paró
    # el enjambre diez horas. Lo recojo y sigo: el guardia protege el trabajo
    # ajeno, no la contabilidad propia.
    if mias or not hubo_estorbo:
        if _recoger_lo_nuestro(mias):
            print("recogí mi propia contabilidad y sigo: %s" % ", ".join(mias))
        else:
            print(
                "no pude commitear mi propia contabilidad (%s) — no arranco"
                % ", ".join(mias)
            )
            return 2
    return None


# Estados con los que una tarea ya no vuelve a la tanda. `informe` (2026-09-29) es el cierre
# de un sueño profundo (tarea de análisis): terminó bien SIN código que integrar, y nunca debe
# contarse como «sin_cambios» ni como fallo.
ESTADOS_TERMINADOS = (
    "commit",
    "sin_cambios",
    "fallo",
    "fallo_tsc",
    "fallo_tests",
    "conflicto",
    "reasignada",
    "rechazada",
    "pendiente_aprobacion",
    "bloqueada",
    "informe",
    "no_aplica",  # (BLQ1220C) cerrada sin código: su propósito ya estaba en main
)


def _es_analisis(t):
    return (
        isinstance(t, dict) and str(t.get("tipo") or "").strip().lower() == "analisis"
    )


_TOPE_AN = {"leido": 0.0, "tope": None}


def tope_de_analisis(tareas, codigo_esperando=0, presion=False):
    """Cuántos sueños (tareas de análisis) a la vez. Solo HTTP: no comparten el tope de los
    agentes de código ni el del gobernador, pero la RAM libre sí los recorta (< 400 MB → la
    mitad). Se recalcula como mucho cada 20 s (memoria_libre_mb lanza vm_stat en la Mac)."""
    ahora_s = time.time()
    if _TOPE_AN["tope"] is not None and ahora_s - _TOPE_AN["leido"] < 20:
        return _ceder_al_trabajo(_TOPE_AN["tope"], codigo_esperando, presion)
    env = os.environ.get("STARSEED_TOPE_ANALISIS")
    if _analista is not None:
        tope = _analista.tope_analisis(tareas, env, memoria_libre_mb())
    else:
        tope = 1
    _TOPE_AN.update(leido=ahora_s, tope=tope)
    return _ceder_al_trabajo(tope, codigo_esperando, presion)


def _suenos_con_trabajo_ajuste():
    """(1103 · O) «Sueños a la vez con trabajo esperando» de Genesis › Director › Ajustes; la variable de entorno manda."""
    env = os.environ.get("STARSEED_SUENOS_CON_TRABAJO")
    if env not in (None, ""):
        return env
    try:
        with open(os.path.join(MEM, "mando", "director-config.json"), encoding="utf-8") as f:
            v = json.load(f).get("suenos_con_trabajo")
        return str(max(0, min(12, int(v)))) if isinstance(v, int) and not isinstance(v, bool) else None
    except (OSError, ValueError, AttributeError):
        return None


def _ceder_al_trabajo(tope, codigo_esperando, presion):
    """(1103) Los sueños ceden al trabajo (`analista.ceder_al_trabajo`); sin el módulo, como antes."""
    if _analista is None or not hasattr(_analista, "ceder_al_trabajo"):
        return tope
    return _analista.ceder_al_trabajo(tope, codigo_esperando, presion, _suenos_con_trabajo_ajuste())


def reparar_node_modules():
    """(ENT1129A) Antes de cada tanda: si faltan node_modules/.bin/vitest o tsc, repara sin red y avisa."""
    r = _entorno_node.reparar(ROOT)
    if r:
        evento(
            "aviso", "",
            "node_modules reparado" if r["ok"] else "node_modules sin herramientas y la reparación falló",
            {"faltaban": r["faltaban"], "ok": r["ok"], "salida": r["salida"]},
        )
    return r


# ── un orquestador por tarea ────────────────────────────────────────────────
def _leer_procesos():
    try:
        return subprocess.run(["ps", "-axo", "pid=,ppid=,args="], capture_output=True, text=True, timeout=20).stdout
    except Exception:  # noqa: BLE001 — sin `ps` se arranca como siempre
        return ""


def colas_de_otros(procesos, yo, mi_padre):
    """PURA: [(pid, ruta de la cola)] de los demás orquestadores vivos. Mi padre no cuenta: `demonio.py` me lanza con mi
    misma orden en sus argumentos."""
    salida = []
    for linea in (procesos or "").splitlines():
        p = linea.split(None, 2)
        if len(p) < 3 or not p[0].isdigit() or int(p[0]) in (yo, mi_padre) or "demonio.py" in p[2]:
            continue
        trozos = p[2].split()
        i = next((k for k, x in enumerate(trozos[:6]) if os.path.basename(x) == "starseed-enjambre.py"), None)
        if i is not None and "python" in os.path.basename(trozos[0]).lower() and i + 1 < len(trozos) and trozos[i + 1].endswith(".json"):
            salida.append((int(p[0]), trozos[i + 1]))
    return salida


def _ids_de_la_cola(ruta):
    try:
        with open(ruta if os.path.isabs(ruta) else os.path.join(ROOT, ruta), encoding="utf-8") as f:
            d = json.load(f)
        return {str(t["id"]) for t in (d if isinstance(d, list) else d.get("tareas") or []) if isinstance(t, dict) and t.get("id")}
    except (OSError, ValueError, AttributeError):
        return set()


def sin_lo_de_otro_orquestador(tareas, procesos=_leer_procesos, ids_de=_ids_de_la_cola, espera_s=60, dormir=time.sleep):
    """(SUP1219P, 2026-12-19) (tareas que quedan, motivo para no arrancar o "").

    Un trabajo programado de Hermes arranca a ratos `cola-311-puente-verificable.json` a mano. El 19-12 a las 13:20 eran dos
    orquestadores en la Mac de 8 GB con 31 de sus 50 tareas repetidas: dos memorias que se pisan el progreso y hasta cinco
    escritores de más. Lo que ya gobierna otro orquestador vivo se queda con él; si es la mayoría, este no arranca. Al
    relevarlo (el viejo aún cerrando) se espera hasta un minuto antes de decidir."""
    mias = {str(t["id"]) for t in tareas}
    yo, padre, esperado = os.getpid(), os.getppid(), 0
    while True:
        otros = [(pid, ids_de(cola) & mias, cola) for pid, cola in colas_de_otros(procesos(), yo, padre)]
        otros = [x for x in otros if x[1]]
        if not otros or esperado >= espera_s:
            break
        dormir(5)
        esperado += 5
    suyas = set().union(*(x[1] for x in otros)) if otros else set()
    if not suyas:
        return tareas, ""
    quien = ", ".join("%s (PID %d)" % (os.path.basename(c), pid) for pid, _ids, c in otros)
    if 2 * len(suyas) >= len(mias):
        return [], "no arranco: %d de mis %d tareas ya las lleva otro orquestador vivo: %s" % (len(suyas), len(mias), quien)
    print("[enjambre] %d tareas se quedan con el otro orquestador: %s" % (len(suyas), quien), flush=True)
    return [t for t in tareas if str(t["id"]) not in suyas], ""


# ── director ────────────────────────────────────────────────────────────────
def main():
    print(f"[enjambre] main() started (PID={os.getpid()})", flush=True)
    if len(sys.argv) < 2:
        print(__doc__)
        sys.exit(1)
    if sys.argv[1] == "--reparar":
        simular = "--simular" in sys.argv
        ids = reparar_analisis(simular=simular)
        print("%d análisis atascados hoy %s: %s" % (
            len(ids), "(simulación)" if simular else "devueltos a pendiente", ", ".join(ids) or "—"))
        return
    if "--reponer-modelos" in sys.argv:
        orden_reponer_modelos(sys.argv)
        return
    cola = json.load(open(sys.argv[1], encoding="utf-8"))
    cola = cola if isinstance(cola, list) else cola.get("tareas") or []
    workers = (
        int(sys.argv[sys.argv.index("--workers") + 1])
        if "--workers" in sys.argv
        else int(sys.argv[sys.argv.index("--trabajadores") + 1])  # (SUP1219P) quien lo pedía así recibía 5
        if "--trabajadores" in sys.argv
        else int(os.environ.get("STARSEED_WORKERS", "5"))
    )
    _WORKERS_TANDA["n"] = workers
    solo = (
        set(sys.argv[sys.argv.index("--solo") + 1].split(","))
        if "--solo" in sys.argv
        else None
    )
    tareas = [t for t in cola if (not solo or t["id"] in solo)]
    if not solo and "--aunque-haya-otro" not in sys.argv:
        tareas, motivo = sin_lo_de_otro_orquestador(tareas)
        if motivo:
            print("[enjambre] " + motivo, flush=True)
            sys.exit(6)
    # Crear directorios ANTES de registrar manejadores de señal para que el
    # manejador pueda escribir el evento de terminación aunque la señal
    # llegue durante la inicialización.
    os.makedirs(OLAS, exist_ok=True)
    os.makedirs(LOGS, exist_ok=True)
    # Registrar manejadores de señal LO MÁS PRONTO POSIBLE para capturar SIGTERM
    # durante la inicialización (antes de validar pasarelas, git, etc.).
    _registrar_manejadores_senal()
    # (2026-09-23) El cambio pedido desde el Puente llega al agente (cambio_pedido.py):
    # sin esto, «Reintentar con un cambio» relanzaba el MISMO prompt.
    try:
        from cambio_pedido import aplicar_a_todas as _aplicar_cambios

        tareas = _aplicar_cambios(tareas, PROG)
    except ImportError:
        pass
    solo_analisis = bool(tareas) and all(_es_analisis(t) for t in tareas)
    _, sucio = sh(["git", "status", "--porcelain"], timeout=30)
    if sucio.strip() and solo_analisis:
        # Los sueños solo LEEN el repositorio: un árbol con cambios de Maggasukha no les estorba y
        # no hay nada que recoger ni que integrar.
        print(
            "árbol de main con cambios, pero la cola es solo de análisis: sigo sin tocarlo"
        )
    elif sucio.strip():
        codigo_guardia = _guardia_del_arbol(sucio)
        if codigo_guardia:
            sys.exit(codigo_guardia)
    # (2026-09-16) PUERTA DE PASARELAS. El 16/09 el enjambre arrancó y estuvo un día
    # «trabajando» sin escribir una línea: las claves no se cargaban y las pasarelas
    # devolvían silencio, que se parece a un agente pensando. Arrancar sin una sola
    # pasarela que escriba no es trabajar: es gastar tiempo y empujar todo hacia el
    # proveedor de pago. Dieciséis tokens por pasarela bastan para saberlo.
    if not _hay_con_quien_escribir():
        print(
            "ninguna pasarela escribe ahora mismo — no arranco. "
            "Mira: python3 scripts/puente/renovador-pasarelas.py"
        )
        sys.exit(3)
    reparar_node_modules()
    barrer_agentes_huerfanos()
    validar_modelos()
    recovery_despues_de_error()
    TAREAS_POR_ID.update({t["id"]: t for t in tareas})
    CAPACIDADES_MEDIOS["opencode"] = min(
        workers,
        max(1, int(os.environ.get("STARSEED_CAPACIDAD_OPENCODE", str(workers)))),
    )
    CAPACIDADES_MEDIOS["codex"] = min(
        workers, max(1, int(os.environ.get("STARSEED_CAPACIDAD_CODEX", str(workers))))
    )
    anunciar_medios_locales()
    threading.Thread(target=vigilante, daemon=True).start()
    threading.Thread(target=supervisor_proveedores, daemon=True).start()
    # La cola entera viaja en el bus: Genesis de la OTRA máquina no tiene este
    # archivo (starseed_memory_root/ no se versiona) y sin esto la ola de la nube no aparecía.
    evento(
        "arranque",
        "",
        "%d tareas · %d trabajadores · medios sincronizados (lease %ds, colgado %ds) · %s · lanzado desde %s"
        % (
            len(tareas),
            workers,
            ARRIENDO_S,
            COLGADO_S,
            os.path.basename(sys.argv[1]),
            MEDIO,
        ),
        datos={
            "cola": os.path.basename(sys.argv[1]).replace(".json", ""),
            "workers": workers,
            "tareas": [
                {
                    "id": t["id"],
                    "ola": t.get("ola", ""),
                    "titulo": t.get("titulo", "")[:200],
                    "depende": list(t.get("depende") or t.get("dependencias") or []),
                    "archivos": []
                    if _es_analisis(t)
                    else list(t.get("archivos") or [])[:12],
                    # El prompt también viaja: así la OTRA máquina puede relanzar o corregir la
                    # cola desde su Diseñador de olas sin tener el archivo. Los sueños no: su
                    # plan se rehace con `suenos.py` y 84 prompts serían tráfico sin uso (§15).
                    "prompt": "" if _es_analisis(t) else (t.get("prompt") or "")[:6000],
                    **({"modelo": t["modelo"]} if t.get("modelo") else {}),
                    **(
                        {
                            "tipo": "analisis",
                            "area": t.get("area", ""),
                            "lente": t.get("lente", ""),
                        }
                        if _es_analisis(t)
                        else {}
                    ),
                }
                for t in cola
            ],
        },
    )
    relevo_nota(
        "enjambre v2 arranca: %d tareas, %d trabajadores (%s)"
        % (len(tareas), workers, os.path.basename(sys.argv[1]))
    )
    MIAS.update(t["id"] for t in tareas)
    pendientes = {t["id"]: t for t in tareas}
    hechas = set()
    activos = {}
    # Foto inicial de la cola vigente: a partir de aquí, cada vez que quede un
    # trabajador libre se compara el mtime del archivo y, solo si cambió, se
    # relee y se reordena `pendientes`. Con `--solo` la tanda es manual y no se
    # relee: sería confuso que entraran tareas que Maggasukha no pidió.
    estado_cola = None
    if solo is None:
        estado_cola = {
            "mtime": None,
            "tareas": {},
            "orden": [],
        }
        releer_cola_si_cambio(sys.argv[1], estado_cola)

    def terminado(tid):
        return PROG.get(tid, {}).get("estado") in ESTADOS_TERMINADOS

    while pendientes or activos:
        for tid in list(activos):
            if not activos[tid].is_alive():
                activos.pop(tid)
                hechas.add(tid)
        # Tope vivo del gobernador de recursos (Maggasukha 2026-09-20): con la Mac en
        # uso interactivo o ahogada de RAM, solo baja cuántos se LANZAN.
        tope = tope_gobernador(workers)
        # (2026-09-29) Los sueños (tipo analisis) llevan su PROPIO tope: solo HTTP, sin
        # worktree ni puertas, así que no ocupan los huecos de los agentes de código.
        n_analisis = sum(1 for x in activos if _es_analisis(TAREAS_POR_ID.get(x)))
        n_codigo = len(activos) - n_analisis
        # (1103) Con el código lleno y tareas de código esperando, o el gobernador por debajo de su máximo, los sueños
        # ceden: como mucho uno a la vez (`analista.ceder_al_trabajo`).
        codigo_esperando = (
            sum(1 for x in pendientes.values() if not _es_analisis(x)) if n_codigo >= tope else 0
        )
        tope_an = (
            tope_de_analisis(list(TAREAS_POR_ID.values()), codigo_esperando, tope < workers)
            if any(_es_analisis(x) for x in pendientes.values())
            else 0
        )
        # Solo se consulta la cola cuando hay un trabajador libre y toca elegir.
        # Si cambió, se fusiona sin tocar lo que ya corre; si no, ni se abre.
        if estado_cola is not None and (
            n_codigo < tope or n_analisis < max(1, tope_an)
        ):
            estado_cola, releida = releer_cola_si_cambio(sys.argv[1], estado_cola)
            if releida:
                ocupadas = set(activos) | hechas
                nuevas = fusionar_cola(pendientes, estado_cola, ocupadas)
                for tid in nuevas:
                    # Registro mínimo para que el resto del bucle y Genesis la
                    # reconozcan igual que a las del arranque.
                    TAREAS_POR_ID[tid] = estado_cola["tareas"][tid]
                    MIAS.add(tid)
                    evento(
                        "aviso",
                        tid,
                        "entró a la tanda al releer la cola (ocupa su sitio "
                        "en el orden vigente; nada en marcha se interrumpe)",
                    )
        # Reaperturas pedidas por el director (orden de control `reabrir`).
        for tid in list(REABRIR):
            REABRIR.discard(tid)
            if tid in activos:
                continue
            tarea = TAREAS_POR_ID.get(tid) or (estado_cola or {}).get("tareas", {}).get(
                tid
            )
            if not tarea:
                evento(
                    "aviso", tid, "no puedo reabrirla: no está en la cola de esta tanda"
                )
                continue
            # (2026-10-10) La versión VIGENTE de la cola manda (el revisor de bloqueadas pudo
            # soltar una dependencia o recablearla) y la reabierta recupera SU sitio en el orden
            # de la cola: antes iba al final, y las raíces que desbloqueaban 25-29 tareas de la
            # Protomolécula esperaron horas detrás de hojas sueltas.
            vigente = (estado_cola or {}).get("tareas", {}).get(tid)
            if vigente:
                tarea = vigente
                TAREAS_POR_ID[tid] = vigente
            hechas.discard(tid)
            pendientes[tid] = tarea
            if estado_cola and estado_cola.get("orden"):
                _pos = {x: i for i, x in enumerate(estado_cola["orden"])}
                _orden = sorted(pendientes, key=lambda x: (_pos.get(x, len(_pos)), x))
                pendientes_ordenados = {x: pendientes[x] for x in _orden}
                pendientes.clear()
                pendientes.update(pendientes_ordenados)
            MIAS.add(tid)
            evento(
                "aviso",
                tid,
                "vuelve a la tanda (reabierta); se repartirá en cuanto haya un trabajador libre",
            )

        # GUA1113A: con poco disco no arranca ninguna tarea nueva (se reanuda sola al liberarse).
        _disco_retiene = disco_retiene_arranques()
        if _disco_retiene:
            # ENJ1126B: antes de quedarse esperando, se liberan los worktrees de tareas en
            # espera (sin proceso ni latido): su espacio era justo lo que frenaba a esas tareas.
            liberar_por_disco()
            _disco_retiene = disco_retiene_arranques()
            if _disco_retiene:
                aviso_disco_sin_espacio()
        # PRI01: ordenar pendientes por prioridad (mayor primero), estable por orden de llegada
        _pendientes_ordenados = (
            []
            if _disco_retiene
            else [(tid, pendientes[tid]) for tid in [t["id"] for t in ordenar_pendientes(list(pendientes.values()))]]
        )
        for tid, t in _pendientes_ordenados:
            if tid in SOLTADAS:
                pendientes.pop(tid)
                hechas.add(tid)
                continue
            if tid in cerradas_en_disco():
                pendientes.pop(tid)
                hechas.add(tid)
                evento(
                    "aviso",
                    tid,
                    "otra ola ya la cerró (%s según progreso.json) → no la repito"
                    % (_leer_estado_disco(tid) or "cerrada"),
                )
                continue
            if _es_analisis(t):
                # Un sueño: sin dependencias, sin arriendo (el analista se reclama él mismo
                # la tarea en dream/profundo/<fecha>/.reclamos, así dos orquestadores no la
                # repiten) y con su tope aparte.
                if n_analisis >= tope_an:
                    continue
                th = threading.Thread(target=ejecutar_seguro, args=(t,), daemon=True)
                th.start()
                activos[tid] = th
                pendientes.pop(tid)
                n_analisis += 1
                continue
            if n_codigo >= tope:
                continue
            deps = list(t.get("depende") or []) + list(t.get("depende_opcional") or [])
            if not all(
                d in hechas or (d not in pendientes and d not in activos) for d in deps
            ):
                continue
            # Terminadas no basta: tienen que estar INTEGRADAS (Ola 264: G3 corrió con J1
            # «sin_cambios» y buscó un archivo que nunca llegó a main). Solo se bloquea por
            # las dependencias duras; las opcionales (`depende_opcional`) solo avisan.
            # (2026-09-16, 22:45) ESPERAR NO ES RENDIRSE. Aquí antes había un
            # `pendientes.pop(tid)` + `hechas.add(tid)`: la tarea se daba por
            # TERMINADA por tener una dependencia que aún no estaba integrada, y
            # `hechas` es el conjunto de las que ya no se vuelven a mirar. Bastaba
            # que una dependencia fuera un minuto más lenta para matar a la que la
            # esperaba, aunque se integrara justo después. Medido esta noche: SA3,
            # ID2, CU2 y CU3 seguían «bloqueadas» con SA1, SA2, ID1 y CU1 ya en
            # `commit` — cuatro tareas listas y nadie que las cogiera, mientras el
            # enjambre se quedaba sin trabajo TENIENDO trabajo.
            # Ahora se distingue: si la dependencia sigue viva es una espera y la
            # tarea se queda en la cola; si está muerta (rechazada, bloqueante) o
            # ya no trabaja nadie, entonces sí es bloqueo. Ver
            # scripts/puente/espera_de_dependencias.py.
            _ids_dep = list(t.get("depende") or [])
            # (SUP0311F) El estado de la CADENA de cada dependencia, como el revisor de bloqueadas.
            _est_dep = estados_de_dependencias(_ids_dep, para=tid)
            _v = _espera_dep.veredicto(_est_dep, hay_alguien_trabajando=bool(activos))
            if _v == "espera":
                nota = _espera_dep.motivo(_ids_dep, _est_dep, _v)
                if ESPERANDO.get(tid) != nota:  # se avisa al cambiar, no cada vuelta
                    ESPERANDO[tid] = nota
                    set_estado(
                        tid, estado="bloqueada", modelo="-", segundos=0, nota=nota
                    )
                    evento("bloqueada", tid, nota)
                continue  # SE QUEDA en pendientes
            if _v == "bloqueo":
                nota = _espera_dep.motivo(_ids_dep, _est_dep, _v)
                set_estado(tid, estado="bloqueada", modelo="-", segundos=0, nota=nota)
                evento("bloqueada", tid, nota)
                pendientes.pop(tid)
                hechas.add(tid)
                continue
            ESPERANDO.pop(tid, None)
            opcionales_malas = [
                "%s (%s)" % (d, PROG.get(d, {}).get("estado"))
                for d in (t.get("depende_opcional") or [])
                if PROG.get(d, {}).get("estado") not in (None, "commit")
            ]
            if opcionales_malas:
                evento(
                    "aviso",
                    tid,
                    "dependencia opcional no integrada (sigo igual): "
                    + ", ".join(opcionales_malas),
                )
            arriendo = reservar_tarea(t)
            if not arriendo:
                if tid in ARRENDADAS_EXTERNAS and terminado(tid):
                    pendientes.pop(tid)
                    hechas.add(tid)
                continue
            evento(
                "reasignado",
                tid,
                "arriendo tomado por %s hasta +%ds%s"
                % (
                    arriendo["medio"],
                    ARRIENDO_S,
                    " · reanudo el worktree existente"
                    if arriendo.get("reanudar")
                    else "",
                ),
                datos={
                    "medio": arriendo["medio"],
                    "vence": arriendo.get("vence"),
                    "area": arriendo.get("area"),
                    "reanudar": bool(arriendo.get("reanudar")),
                },
            )
            th = threading.Thread(target=ejecutar_seguro, args=(t,), daemon=True)
            th.start()
            activos[tid] = th
            pendientes.pop(tid)
            n_codigo += 1
        time.sleep(3)
    FIN.set()
    # verificación final en main — salvo que la tanda solo haya LEÍDO (sueños profundos):
    # tsc + vitest en la Mac de 8 GB por nada es el tipo de verde que no hizo nada (§12.1).
    solo_analisis = bool(TAREAS_POR_ID) and all(
        _es_analisis(x) for x in TAREAS_POR_ID.values()
    )
    if solo_analisis:
        errs, rcv = [], 0
    else:
        evento("verificando", "", "tsc + vitest sobre main")
        log = os.path.join(LOGS, "verificacion-final.log")
        rc, errs = tsc(ROOT, log)
        rcv, vout = vitest(ROOT, log)
    est = {tid: PROG.get(tid, {}).get("estado") for tid in [t["id"] for t in tareas]}
    resumen = " · ".join("%s=%s" % (k, v) for k, v in est.items())
    bloqueadas = {
        k: PROG.get(k, {}).get("nota", "") for k, v in est.items() if v == "bloqueada"
    }
    if bloqueadas:
        # Las bloqueadas se listan APARTE del resumen: no fallaron, nunca se ejecutaron
        # porque su dependencia no llegó a integrarse (2026-09-07, Ola 261).
        resumen += " · BLOQUEADAS(no ejecutadas): " + " | ".join(
            "%s (%s)" % (k, v)[:150] for k, v in bloqueadas.items()
        )
    if solo_analisis:
        informes = sum(1 for v in est.values() if v == "informe")
        evento(
            "informe",
            "",
            "sueños profundos: %d de %d informes escritos (sin código que verificar) · %s"
            % (informes, len(est), resumen[:600]),
        )
    elif not errs and rcv == 0:
        evento(
            "verificado", "", "main en verde: tsc 0 errores · vitest ok · " + resumen
        )
    else:
        evento(
            "verificacion_fallida",
            "",
            "tsc %d errores · vitest rc %s · %s" % (len(errs), rcv, resumen),
        )
    _, head = sh(["git", "rev-parse", "--short", "HEAD"], timeout=30)
    nombre_cola = (os.path.basename(sys.argv[1]) if len(sys.argv) > 1 else "").replace(
        ".json", ""
    )
    evento(
        "cola_terminada",
        "",
        "HEAD %s · %s" % (head.strip(), resumen),
        datos={"cola": nombre_cola},
    )
    # Último latido, ya sin tareas vivas: si no, Genesis de la otra máquina seguía viendo
    # «P2 escribiendo» hasta 4 min después de terminar (el latido anterior seguía en ventana).
    for d in list(LATIDOS.values()):
        d["fase"] = "hecho"
    _volcar_latidos()
    try:
        evento(
            "latido",
            "",
            "cola terminada · sin tareas activas · %d integradas"
            % sum(1 for v in list(PROG.values()) if v.get("estado") == "commit"),
            datos=foto_enjambre(""),
        )
    except Exception:
        pass
    # UN mismo informe de cierre para todos: archivo del relevo + bus + Hermes.
    # Claude usa ese texto tal cual en su respuesta, así Maggasukha lee lo mismo aquí y allá.
    try:
        subprocess.run(
            [os.path.expanduser("~/.local/bin/starseed-informe-ola"), sys.argv[1]],
            timeout=180,
        )
    except Exception:
        pass
    # Y el aprendizaje, que es otra cosa: el informe dice CÓMO fue esta ola y se
    # lee una vez; esto dice QUÉ APRENDIMOS y se escribe en `memory/`, que es lo
    # que cada agente carga al empezar la siguiente. Sin este paso, la misma
    # causa nos tumbaba media ola cinco días seguidos sin que nadie lo notara.
    try:
        subprocess.run(
            [
                sys.executable,
                os.path.join(ROOT, "scripts", "puente", "director_aprendizaje.py"),
                sys.argv[1],
            ],
            cwd=ROOT,
            timeout=120,
        )
    except Exception:
        pass
    # (2026-09-16) Y se releva el workflow a TODOS los entornos: Claude, Hermes, Codex,
    # Cursor, VS Code, Antigravity. El documento llevaba cinco días sin regenerarse y cada
    # IDE trabajaba con un estado de hace una semana y sin el método — así es como uno
    # «arregló» una prueba moviéndola y otro integró una función que nadie llamaba.
    try:
        subprocess.run(
            [
                sys.executable,
                os.path.join(ROOT, "scripts", "puente", "sincronizar-ides.py"),
            ],
            cwd=ROOT,
            timeout=120,
            capture_output=True,
        )
    except Exception:
        pass
    # (2026-09-16) Y se lee el Dream. Hermes lleva desde el 6 de septiembre escribiendo
    # un informe cada mañana y NADIE los había abierto: nueve informes. El primero que se
    # leyó traía un token de GitHub incrustado en el remoto de un repo — un riesgo real
    # escrito y sin ver durante días. Lo accionable se encola; el resto queda en el canal.
    try:
        subprocess.run(
            [
                sys.executable,
                os.path.join(ROOT, "scripts", "puente", "director_dream.py"),
                "--tope",
                "2",
            ],
            cwd=ROOT,
            timeout=120,
            capture_output=True,
        )
    except Exception:
        pass
    # (2026-09-18) Drive como servidor de almacenamiento principal: al cerrar cada
    # ola se espeja la memoria real de esta neurona (starseed_memory_root, memory,
    # contextos) a ~/Library/CloudStorage/GoogleDrive-*/My Drive/StarSeed_Memory_Root/neurona-<host>/
    # con INDICE.md, para que otro ordenador/móvil/IDE se ponga al día sin esta máquina delante.
    try:
        # (2026-09-20, DV1) 300 s no alcanzan cuando el espejo copia una memoria entera
        # recien crecida: se cortaba a la mitad y NADIE se enteraba («except: pass»).
        # Ahora 900 s y el resultado queda escrito como evento, que es lo que lee Genesis.
        res_espejo = subprocess.run(
            [
                sys.executable,
                os.path.join(ROOT, "scripts", "puente", "espejo-drive.py"),
            ],
            cwd=ROOT,
            timeout=900,
            capture_output=True,
            text=True,
        )
        salida_espejo = " ".join(
            ((res_espejo.stdout or "") + " " + (res_espejo.stderr or "")).split()
        )
        evento("aviso", "", "espejo en Drive: " + (salida_espejo or "completado")[:300])
    except Exception as e:  # noqa: BLE001
        evento(
            "aviso",
            "",
            "espejo en Drive: fallo - %s: %s" % (type(e).__name__, str(e)[:120]),
        )
    try:
        desconectar_medios_locales()
    except Exception:
        pass


# ── recovery automático de proveedores (2026-09-18) ──────────────────────
# Si algún proveedor falló durante la ola (3 sondeos seguidos → caído, o agotamiento
# de cuota/429 que aún no se liberó), se invoca el fallover de Hermes para que la
# siguiente ola empiece con un proveedor vivo y no se quede callado. Usa la misma
# lógica del supervisor_proveedores() pero orientada a la ola actual.
def recovery_despues_de_error():
    """Revisa la salud de proveedores tras la ola y fuerza fallback si hace falta."""
    try:
        salud = _salud()  # ya lee SALUD_JSON y devuelve dict o {}
    except Exception:
        salud = {}

    # Revisar cada proveedor que falló (3 sondeos caídos → estado "caido" en salud).
    # Salud mezcla claves de proveedor (dict con 'estado') con metadatos/claves, así
    # que solo iteramos entradas que sean dict y tengan campo 'estado'.
    try:
        datos_salud = json.load(open(SALUD_JSON, encoding="utf-8"))
    except Exception:
        datos_salud = {}
    for prov, e in datos_salud.items() if isinstance(datos_salud, dict) else []:
        if not isinstance(e, dict) or "estado" not in e:
            continue
        fallos_recientes = e.get("fallos_seguidos", 0)
        if fallos_recientes >= 3 and e.get("estado") == "caido":
            # Forzar sondeo inmediato para ver si ya reaccionó el supervisor
            vivo = sondear(prov, forzar=True)
            if vivo:
                # Proveedor recuperado: anotar y continuar
                e["estado"] = "vivo"
                e["t"] = ahora()
                e["desde"] = ahora()
                salud[prov] = e
                _salud_guardar(salud)
                evento(
                    "proveedor_recuperado",
                    "",
                    "%s volvió a responder tras fallo de ola → reincorporado a la rotación"
                    % prov,
                )
            else:
                # Sigue caído: emitir aviso y el siguiente ciclo del supervisor
                # se encargará de rotar modelos; pero para esta ola forzamos el salto
                # al siguiente proveedor en la lista MODELOS.
                evento(
                    "proveedor_caido",
                    "",
                    "%s aún caído después del fallo de ola → se activará fallback Hermes"
                    % prov,
                )
                # Marcar para que el próximo modelo de la rotación sea distinto
                if prov in MODELOS:
                    MODELOS.remove(prov)
                    evento(
                        "aviso",
                        "",
                        "Forzando rotación de modelo tras error: %s quitado de la lista actual (%d restantes)"
                        % (prov, len(MODELOS)),
                    )

    # Si hay un modelo marcado como MUERTOS, también lo quitamos de la rotación actual
    for m in list(MUERTOS):
        if m in MODELOS:
            MODELOS.remove(m)
            evento(
                "aviso",
                "",
                "Modelo retirado de la rotación por defunción: %s (%d restantes)"
                % (m, len(MODELOS)),
            )


if __name__ == "__main__":
    main()
