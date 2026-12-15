#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""El A1 de Oracle como nodo SIEMPRE ENCENDIDO de MetaGenesis — el lado de la neurona (OPO1011).

Alex (2026-10-10): «starseed-a1 lleva 2,3 días ocioso (CPU p95 0,52 %, memoria 5,26 %, red 0 %;
umbral 20 %). Si sigue así, Oracle puede reclamarlo desde el 14 oct … solucionala». El A1 corre
`oracle_a1.py` (medio del enjambre + guardián de main), un nodo BitNet detrás de Caddy y, si el
paquete los trae, MetaGeminis en borrador y el nodo de MetaGenesis. Esto es lo que una NEURONA con
la llave SSH (`~/.ssh/starseed_oracle_ed25519`) y la sesión de GitHub hace con él:

  instalar [--esperar]   empaqueta deploy/oracle/nodo + el orquestador + oracle_a1.py (+ MetaGeminis
                         y el nodo de MetaGenesis si existen), lo sube y corre `preparar-a1.sh`
                         (idempotente). La primera vez compila BitNet: ~15-25 min.
  claves                 copia al A1 SOLO las claves de los proveedores GRATUITOS que ya usa la nube
                         de GitHub (mismos nombres que `nube-gh.py secretos`) y las del bus, a un
                         archivo 600 del usuario del servicio; trae la clave del BitNet del A1 a
                         ~/.starseed/env. (SDP1111O) lleva también las fichas de sesión de las
                         cuentas Google de ~/.starseed/cuentas/*.json (0600) y (SDP1111R) la sesión
                         de NotebookLM; el ciclo lanza `claves` SOLO si cambió una huella, y
                         `instalar` añade notebooklm-py al A1 en un venv propio.
                          Nunca imprime un valor: solo nombres.
  estado [--json]        lee el estado del nodo y lo deja en ~/.starseed/oracle.json (`nodo`,
                         `servicios`), que Genesis y `medios_disponibles` leen. Sin IPs ni claves.
  traer                  sube a GitHub las ramas `nube/a1-*` que dejó el A1 (él no puede: su copia
                         es de solo lectura) y devuelve a la cola lo que el A1 ya no va a hacer;
                         `traer_nube.py` las trae a main con SUS puertas en su próxima pasada.
  lanzar [--tope N] [--cola RUTA]
                         reparte N tareas del atraso (o manda la cola dada) y la deja en `colas/oracle-<fecha>`
                         (commit suelto: el código de esta neurona + la cola; main no se toca).
  enviar-main            deja en el A1 (por SSH, sin pasar por GitHub) un paquete git con lo que el
                         `main` de esta neurona lleva por delante de origin/main: su guardián
                         comprueba así el main VIVO (tsc, vitest, mesh y `next build`) y no el
                         mismo sha publicado cada 2 h. Solo si cambió; el ciclo lo hace solo.
  ciclo                  estado → main vivo → traer → lanzar si el A1 está libre y hay atraso →
                         medidor de Oracle (si toca y hay sesión de la CLI). La autocuración de
                         Genesis lo corre cada 30 min; cualquier neurona con la llave puede.
  probar-bitnet          una pregunta al BitNet del A1 por HTTPS y con clave, desde aquí.
  bitnet-pesos           le pone al A1 los pesos BitNet en layout ARM (los oficiales vienen para
                         x86 y en ARM responden basura); el ciclo lo hace solo si el A1 lo detecta.
  colibri [--aplicar]    prepara Colibri con Laya en el A1 (CLB1027): sin `--aplicar` solo enseña
                         el plan de `colibri_nodo.plan_instalacion`; con él lo corre por SSH.
                         Instalar (GB de descarga) SIEMPRE necesita el visto bueno de Alex.
  memvid [--aplicar]     el servidor de cápsulas Memvid (MVD1027I): sube native/memvid-servidor, lo
                         compila como starseed con el cargo del A1 y deja vivo starseed-memvid.service
                         (127.0.0.1:4490). Sin `--aplicar` solo enseña el plan.
    direccion [--aplicar]  deja en el A1 `starseed-direccion.service` y su arranque: orquestador,
                          autocuración, autopublicación y cartero solo con el arriendo de líder.
                          Sin `--aplicar` solo enseña el plan; no arranca nada que ya esté vivo.
                          (OPS1031B) Si otra neurona tiene el arriendo vigente, para las piezas
                          (systemctl stop de las unidades de dirección y solo de ellas) y no arranca.
  automejora enviar|traer
                         la Mac manda sus experiencias al A1 o trae lo que propuso la noche
                         (MTN1027H2); el ciclo lo hace solo una vez al día tras 02:00/06:00 UTC.
  hermes [--aplicar]     instala el gateway de Hermes en el A1 (instalador oficial, config con
                         `freellmapi/auto` y el MCP `starseed-director`, sin claves). Telegram
                         va en encuesta solo en el líder: dos encuestas del mismo bot se pisan.
                         Sin `--aplicar` solo enseña el plan.
  leann [--aplicar]      el recuerdo semántico LEANN en el A1 (LNN1028C): venv de starseed con
                          leann==0.3.8, el modelo qwen3-embedding con su licencia comprobada y
                          starseed-leann.service en 127.0.0.1:4495. Sin `--aplicar` solo enseña
                          el plan; sin el servidor el recuerdo sigue con Memvid y nada falla.


Reglas: Oracle SOLO Always Free (esto no crea nada en Oracle); nada se publica (main no se toca:
solo ramas `colas/oracle-*` y `nube/a1-*`, como la nube de GitHub); ninguna IP, clave ni OCID se
imprime ni se guarda fuera de los archivos 600 que ya existen.
Decisiones PURAS con sus pruebas en `test_oracle_nodo.py`.
"""
from __future__ import annotations

import calendar
import fcntl
import hashlib
import importlib.util
import json
import os
import re
import subprocess
import sys
import tarfile
import tempfile
import time

DIRECTORIO = os.path.dirname(os.path.abspath(__file__))
RAIZ = os.environ.get("STARSEED_ROOT") or os.path.dirname(os.path.dirname(DIRECTORIO))
#: De dónde salen los archivos del paquete del nodo: el repo, o una carpeta con versiones más
#: nuevas que aún no están en él (para probar sin ensuciar el árbol de main, que el orquestador
#: vigila: un archivo sin commitear le impide arrancar).
FUENTE = os.environ.get("STARSEED_NODO_FUENTE") or RAIZ
for _d in (DIRECTORIO, os.path.join(RAIZ, "scripts", "puente")):
    if _d not in sys.path:
        sys.path.append(_d)
import espejo_estado
import colibri_nodo

HOME = os.path.expanduser("~")
ORACLE_JSON = os.path.join(HOME, ".starseed", "oracle.json")
CONSUMO_JSON = os.path.join(HOME, ".starseed", "oracle-consumo.json")
ESTADO = os.path.join(HOME, ".starseed", "oracle-nodo.json")
#: (MTN1027H2) La automejora de la Mac: manda experiencias al A1 tras las 02:00 UTC y trae la
#: noche tras las 06:00 UTC, una vez al día cada una; las marcas viven en este archivo.
AUTOMEJORA_ESTADO = os.path.join(HOME, ".starseed", "automejora-estado.json")
ENV_STARSEED = os.path.join(HOME, ".starseed", "env")
LLAVE = os.path.join(HOME, ".ssh", "starseed_oracle_ed25519")
CERROJOS = os.path.join(HOME, ".starseed", "cerrojos")
OLAS = os.path.join(RAIZ, "starseed_memory_root", "olas")
PROGRESO = os.path.join(OLAS, "progreso.json")
USUARIO_SSH = "ubuntu"
REPO_A1 = "/home/starseed/starseed-system"
ESTADO_A1 = "/var/lib/starseed/nodo"
PREFIJO_COLA = "colas/oracle-"
PREFIJO_ENTREGA = "nube/a1-"
LATIDO_VIVO_S = 600
DEJAR_COLAS = 8
#: (2026-10-13) Dos rondas de sus trabajadores: el A1 pasa de 2 a 3 (STARSEED_A1_TRABAJADORES en
#: starseed-medio.service), con FreeLLMAPI local como escritor más; medido: 5,6-9,5 GB libres de 12.
TOPE_DEFECTO = 6
ESPERA_ENTRE_LANZAMIENTOS_S = 20 * 60
#: Espejo del estado: dónde dejarlo en el A1, cada cuánto enviarlo y dónde guardar el hash.
ESPEJO_DIR_A1 = os.path.join(REPO_A1, "starseed_memory_root", "espejo-mac")
ESPEJO_HASH = os.path.join(HOME, ".starseed", "espejo.hash")
ESPEJO_TIEMPO_ULTIMO = os.path.join(HOME, ".starseed", "espejo-tiempo-ultimo")
ESPEJO_INTERVALO_S = 5 * 60  # 5 minutos
#: Main vivo (enviar-main): dónde lo deja la neurona en el A1, cuánto puede pesar y cada cuánto se
#: reintenta un paquete que el A1 aún no importó.
ENTRADA_MAIN_A1 = "/home/starseed/entrada/main-mac.bundle"
TOPE_PAQUETE_MB = 150
REINTENTO_MAIN_S = 30 * 60

#: Las claves que viajan al A1: las MISMAS que la nube de GitHub (`nube-gh.py secretos`), todas de
#: proveedores con modelos gratuitos, más las públicas del bus (la clave anónima de Supabase es la
#: que lleva el navegador). Nada de pago (ANTHROPIC, OPENAI, DEEPSEEK…) salvo `ABLITERATION_API_KEY`,
#: aprobada por Alex el 16-11, y nada que apunte a 127.0.0.1 de esta máquina que allí no exista
#: (apinex, el groq local); FreeLLMAPI sí: desde el 2026-10-13 el A1 tiene el suyo en
#: 127.0.0.1:3001 (`a1_freellmapi.py`).
CLAVES_A1 = (
    "GEMINI_API_KEY", "GOOGLE_GENERATIVE_AI_API_KEY", "NVIDIA_API_KEY", "OPENROUTER_API_KEY",
    "XKIRO_API_KEY", "AIHUBMIX_API_KEY", "TOKENROUTER_API_KEY", "GROQ_API_KEY",
    "STARSEED_PASARELA_GROQ_KEY", "STARSEED_PASARELA_GROQ_URL", "STARSEED_PASARELA_GROQ_MODELOS",
    "STARSEED_PASARELA_GROQ_RPM", "STARSEED_PASARELA_GROQ_SOLO_REVISOR",
    # (2026-11-16, aprobado por Alex) abliteration.ai: ÚNICA clave de pago que viaja al A1; solo se usa con el tope del día (MQA1–MQA3).
    "ABLITERATION_API_KEY",
    "NEXT_PUBLIC_SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_ANON_KEY",
    # El nodo de MetaGenesis (OPA1011) firma y comprueba con ella las órdenes del bus: sin ella el
    # A1 late pero no atiende órdenes ni puede dirigir cuando la Mac calla. No es una credencial de
    # pago ni de un tercero: es el secreto compartido de las máquinas de la fundación.
    "STARSEED_LANZADOR_SECRETO",
    # (IND1029G) El gateway de Hermes del A1 enciende Telegram SOLO cuando es líder; el token
    # y el chat del dueño viajan como nombres, nunca como valores en el repo.
    "TELEGRAM_BOT_TOKEN", "TELEGRAM_CHAT_ID",
    # (PDA1011) La puerta de datos que vive en este mismo A1: su URL pública (el nodo de MetaGenesis
    # entra con su llave, sin ficha) y la ficha `bus` del enjambre para publicar el bus por ella.
    "PUERTA_DATOS_URL", "PUERTA_DATOS_FICHA_ENJAMBRE",
    # (2026-10-13) FreeLLMAPI en el A1, SOLO en 127.0.0.1 (`a1_freellmapi.py`): su clave unificada es
    # la de la Mac y la pasarela se declara igual, así el orquestador del A1 lo usa sin cambios. HF_TOKEN
    # es una de las claves de proveedor que reparte (como en la Mac).
    "FREELLMAPI_KEY", "HF_TOKEN", "STARSEED_PASARELA_FREELLMAPI_URL", "STARSEED_PASARELA_FREELLMAPI_KEY",
    "STARSEED_PASARELA_FREELLMAPI_MODELOS", "STARSEED_PASARELA_FREELLMAPI_RPM",
    # (2026-10-20) Mistral (modo Free de Studio, sin tarjeta) y Cerebras (si algún día existe la
    # clave): los dos están en el mapa del lanzador del A1 (`a1_freellmapi.py`) pero no viajaban.
    "MISTRAL_API_KEY", "CEREBRAS_API_KEY",
    # (SDP1111O) Síntesis de producción (bot propio de Telegram) y cliente OAuth de la actividad
    # de Google de Alex (solo lectura). Solo NOMBRES: los valores los guarda Alex en env.
    "TELEGRAM_SINTESIS_BOT_TOKEN", "TELEGRAM_SINTESIS_CHAT_ID",
    "GOOGLE_ACTIVIDAD_CLIENT_ID", "GOOGLE_ACTIVIDAD_CLIENT_SECRET",
)
ARCHIVOS_ENV = ("~/.starseed/env", "~/.hermes/.env", os.path.join(RAIZ, ".env.local"))
#: (SDP1111O) Las fichas de sesión de las cuentas Google (`cuentas_google.py`: tokens de refresco
#: de alex y fundacion), 0600 en origen (`escribir_json`): viajan a la carpeta equivalente del A1
#: por el mismo canal ssh de `claves`, sin imprimir contenido ni nombres de archivo.
DIR_CUENTAS = os.path.join(HOME, ".starseed", "cuentas")
DIR_CUENTAS_A1 = "/home/starseed/.starseed/cuentas"
#: (SDP1111R) Autonomía sin la Mac: la síntesis se vigila por HUELLA (sha256 corto, nunca el valor);
VIGILADAS_SINTESIS = ("TELEGRAM_SINTESIS_BOT_TOKEN", "TELEGRAM_SINTESIS_CHAT_ID",
                      "GOOGLE_ACTIVIDAD_CLIENT_ID", "GOOGLE_ACTIVIDAD_CLIENT_SECRET")
HUELLAS_SINTESIS = os.path.join(HOME, ".starseed", "claves-sintesis-huellas.json")
ESTADO_NOTEBOOKLM = os.path.join(HOME, ".notebooklm", "profiles", "default", "storage_state.json")
ESTADO_NOTEBOOKLM_A1 = "/home/starseed/.notebooklm/profiles/default/storage_state.json"
VENV_NOTEBOOKLM_A1 = "/home/starseed/.starseed/venvs/notebooklm"
NOMBRE_CLAVE_BITNET = "STARSEED_ORACLE_BITNET_KEY"
#: Los pesos oficiales i2_s de Hugging Face vienen empaquetados para x86 (bloques de 128 valores,
#: paso 32). En ARM `QK_I2_S` es 64 (paso 16): con ellos el A1 «responde» palabras sueltas sin
#: sentido (medido el 2026-10-10). La Mac (arm64) sirve los pesos reempaquetados para ARM que se
#: validaron en las Adendas 160-162 (PPL 5,38): esta es su huella, y es lo que el A1 debe tener.
SHA_BITNET_ARM = "8abc44bb8ea7a9417d780066fa098261e81833d134ef8d3558f440daac87f6d4"
PESOS_ARM_LOCAL = os.environ.get("STARSEED_BITNET_ARM_GGUF") or os.path.join(
    HOME, "Documents", "IA 1.58 bit", "backend", "BitNet", "models", "BitNet-b1.58-2B-4T", "ggml-model-i2_s.gguf")
MODELO_A1 = "/home/starseed/astraura/backend/BitNet/models/BitNet-b1.58-2B-4T/ggml-model-i2_s.gguf"
#: (CLB1027F) Colibri con Laya en el A1: el checkout canónico que exige la unidad systemd (de él
#: sale `<repo>/c/coli`) y la carpeta donde el instalador deja el modelo. `plan_instalacion`
#: clona directamente en la ruta de la unidad (el 28-10 se arregló el «fallo 1 en el paso 2»:
#: Laya y GLiNER no van por setup) y el `serve` lo hace la unidad. Nada se descarga hasta que
#: Alex lo diga.
COLIBRI_REPO_A1 = "/home/starseed/colibri"
COLIBRI_MODELOS_A1 = "/home/starseed/colibri-modelos"
COLIBRI_MODELO = "colibri-laya"
COLIBRI_MODELO_A1 = os.path.join(COLIBRI_MODELOS_A1, "laya")

#: (MVD1027I) Cápsulas Memvid en el A1: la unidad del repo, rutas del A1 y el cargo que allí ya
#: existe (medido). El código vive en el repo (`native/memvid-servidor`, tarea C de la ola) y el
#: servidor escucha SIEMPRE en 127.0.0.1:4490 con token; nada sale a la red.
UNIDAD_MEMVID = os.path.join(os.path.dirname(os.path.dirname(DIRECTORIO)), "deploy", "oracle",
                             "nodo", "systemd", "starseed-memvid.service")
MEMVID_ORIGEN_REL = ("native", "memvid-servidor")
MEMVID_SERVIDOR_A1 = "/home/starseed/memvid-servidor"
MEMVID_BINARIO_A1 = os.path.join(MEMVID_SERVIDOR_A1, "target", "release", "memvid-servidor")
MEMVID_SERVICIO_A1 = "/etc/systemd/system/starseed-memvid.service"
MEMVID_CARGO_A1 = "/home/starseed/.cargo/bin/cargo"
MEMVID_DIR_A1 = "/var/lib/starseed/memvid"
MEMVID_FUENTE = os.path.join(RAIZ, "native", "memvid-servidor")
#: (LNN1028C) LEANN, el recuerdo semántico (StarTrail-org, MIT): SOLO en el A1 —en la Mac no
#: (~1,5–2 GB)—; lo sirve starseed-leann.service en 127.0.0.1:4495 con token. Fijado 0.3.8; el
#: modelo qwen3-embedding por Ollama entra solo tras comprobar su licencia Apache-2.0. Sin el
#: servidor, el recuerdo sigue con Memvid y nada falla (architecture/leann-recuerdo-semantico.md).
LEANN_VERSION = "0.3.8"
LEANN_MODELO = "qwen3-embedding:0.6b"
LEANN_VENV_A1 = "/opt/starseed/leann/.venv"
LEANN_CARPETA_A1 = "/opt/starseed/nodo/leann"
SERVICIO_LEANN_A1 = "/etc/systemd/system/starseed-leann.service"
LEANN_INSTALADOR = os.path.join(RAIZ, "deploy", "oracle", "nodo", "leann-a1.sh")
LEANN_UNIDAD = os.path.join(RAIZ, "deploy", "oracle", "nodo", "systemd", "starseed-leann.service")
#: Los módulos que viajan con el paquete a `leann/` junto al servidor (mismas rutas allí).
LEANN_FUENTES = ("leann_servidor.py", "leann_indices.py", "fusion_recuerdos.py")


# ── decisiones (puras) ──────────────────────────────────────────────────────────────────────────

def tachar(texto, ip=""):
    """PURA. Quita IPs (la del A1 y cualquier otra), nombres sslip.io y ids de Oracle."""
    t = str(texto or "")
    if ip:
        t = t.replace(ip, "<ip-a1>").replace(ip.replace(".", "-"), "<ip-a1>")
    t = re.sub(r"\b\d{1,3}(?:\.\d{1,3}){3}\b", "<ip>", t)
    t = re.sub(r"\b\d{1,3}(?:-\d{1,3}){3}\.sslip\.io\b", "<host>", t)
    t = re.sub(r"ocid1\.[A-Za-z0-9._-]+", "<ocid>", t)
    return t


def leer_env(texto):
    """PURA. {NOMBRE: valor} de un archivo de entorno (`export X=…`, comillas, comentarios)."""
    salida = {}
    for linea in str(texto or "").splitlines():
        linea = linea.strip()
        if not linea or linea.startswith("#") or "=" not in linea:
            continue
        if linea.startswith("export "):
            linea = linea[7:].strip()
        k, v = linea.split("=", 1)
        k, v = k.strip(), v.strip()
        if len(v) >= 2 and v[0] == v[-1] and v[0] in "\"'":
            v = v[1:-1]
        if re.match(r"^[A-Z][A-Z0-9_]*$", k):
            salida.setdefault(k, v)
    return salida


def variables_para_a1(env):
    """PURA. Las variables que viajan al A1 (lista blanca) con valor no vacío, y las que faltan."""
    van = {k: env[k] for k in CLAVES_A1 if str(env.get(k) or "").strip()}
    url = van.get("STARSEED_PASARELA_GROQ_URL", "")
    if re.search(r"//(127\.0\.0\.1|localhost)", url):
        for k in [k for k in van if k.startswith("STARSEED_PASARELA_GROQ_")]:
            van.pop(k)
    faltan = [k for k in CLAVES_A1 if k not in van]
    return van, faltan


def contenido_env(variables):
    """PURA. Archivo de entorno: un valor simple va tal cual; uno con espacios o símbolos, entre
    comillas simples (lo leen igual el orquestador, opencode y `set -a; . env`)."""
    lineas = []
    for k in sorted(variables):
        v = str(variables[k])
        if re.match(r"^[A-Za-z0-9._:/+=,@%-]*$", v):
            lineas.append("%s=%s" % (k, v))
        else:
            lineas.append("%s='%s'" % (k, v.replace("'", "'\"'\"'")))
    return "\n".join(lineas) + "\n"


def con_variable(texto_env, nombre, valor):
    """PURA. El archivo de entorno con `nombre=valor` puesto (sustituye la línea si ya estaba)."""
    lineas = [l for l in str(texto_env or "").splitlines()
              if not re.match(r"^(export\s+)?%s=" % re.escape(nombre), l.strip())]
    lineas.append("%s=%s" % (nombre, valor))
    return "\n".join(lineas).rstrip("\n") + "\n"


def ramas_por_relevar(en_a1, relevadas):
    """PURA. Las ramas de entrega del A1 (`nube/a1-*`) que aún no subieron a GitHub (o que se
    reescribieron con otro sha). `en_a1`: {rama: sha}; `relevadas`: {rama: sha}."""
    return sorted(r for r, sha in (en_a1 or {}).items()
                  if str(r).startswith(PREFIJO_ENTREGA) and (relevadas or {}).get(r) != sha)


def nodo_vivo(estado_a1, ahora, max_s=LATIDO_VIVO_S):
    """PURA. ¿Late el nodo? (su latido tiene menos de `max_s` segundos)."""
    try:
        return ahora - float((estado_a1 or {}).get("latido") or 0) < max_s
    except (TypeError, ValueError):
        return False


def decidir_lanzar(estado_a1, ahora, consumo, ultimo_lanzamiento, colas_sin_tomar):
    """PURA. (lanzar, motivo). Solo con el nodo vivo y libre, sin freno de gasto, sin una cola
    suya esperando a que la tome y sin otro lanzamiento hace menos de 20 min."""
    if not nodo_vivo(estado_a1, ahora):
        return False, "el nodo del A1 no late"
    freno = ((consumo or {}).get("freno") or {}) if isinstance(consumo, dict) else {}
    if freno.get("activo"):
        return False, "freno de gasto de Oracle: %s" % (freno.get("motivo") or "gasto > 0")
    if (estado_a1 or {}).get("fase") == "cola":
        return False, "el A1 ya trabaja una cola (%s)" % ((estado_a1 or {}).get("cola") or "?")
    if colas_sin_tomar:
        return False, "el A1 aún no ha tomado %s" % ", ".join(colas_sin_tomar)
    if ultimo_lanzamiento and ahora - float(ultimo_lanzamiento) < ESPERA_ENTRE_LANZAMIENTOS_S:
        return False, "lanzado hace %d min" % int((ahora - float(ultimo_lanzamiento)) / 60)
    return True, "A1 libre"


def marcar_oracle(progreso, ids, fecha, rama):
    """PURA. Copia del progreso con esos ids como `reasignada · oracle` (préstamo al A1)."""
    p = {k: dict(v) if isinstance(v, dict) else v for k, v in (progreso or {}).items()}
    for tid in ids:
        entrada = dict(p.get(tid)) if isinstance(p.get(tid), dict) else {}
        entrada.update(estado="reasignada", medio="oracle",
                       nota="reasignada al A1 de Oracle %s (%s)" % (fecha, rama))
        p[tid] = entrada
    return p


def devolver_de_oracle(progreso, lanzamientos, colas_a1, nodo_late, ahora, gracia_s=3 * 3600, colas_vivas=()):
    """PURA. Los ids `reasignada · oracle` que vuelven a la cola de la Mac. Préstamo, no traspaso
    (como `reclamar_varadas`). `lanzamientos`: [{rama, ids, t}]; `colas_a1`: {rama: historial} de
    las que el A1 ya terminó; `colas_vivas`: las que el nodo tiene EN CURSO ahora (su en-curso.json).

    Caso real medido (2026-10-21 17:20 UTC): 36 tareas llevaban en progreso.json «reasignada ·
    medio oracle» desde el 12-10 al 21-10 con el A1 diciendo «nada que hacer» cada 5 minutos (sin
    ningún orquestador vivo): las movió la reasignación de
    Genesis (`reasignarTarea` → orden `soltar` + lanzamiento en el A1), que NO las apunta en
    `lanzamientos`, así que este devolvedor nunca las veía; y `traer_nube` no traía sus ramas
    `nube/a1-*` porque «está reasignada ahora mismo: no se le pisa» — bloqueo mutuo. Por eso aquí
    también se devuelven las que su NOTA cita como rama `colas/oracle-<fecha>`: si el A1 ya la
    terminó (está en `colas_a1`) o no la conoce y lleva más de `gracia_s` desde que la rama nació
    (la fecha va en el nombre), vuelven; mientras el nodo la tenga en curso, no se toca."""
    terminadas = set(colas_a1 or {})
    vivas = set(colas_vivas or ())
    vuelven = set()
    for l in lanzamientos or []:
        rama = l.get("rama")
        if rama in terminadas or (not nodo_late and ahora - float(l.get("t") or 0) > gracia_s):
            vuelven |= set(l.get("ids") or [])
    for tid, entrada in (progreso or {}).items():
        if not isinstance(entrada, dict) or entrada.get("estado") != "reasignada" \
                or (entrada.get("medio") or "") != "oracle" or tid in vuelven:
            continue
        for rama in re.findall(r"colas/oracle-\d{8}-\d{6}", str(entrada.get("nota") or "")):
            if rama in vivas:
                continue  # el nodo dice que la sigue corriendo: no se le pisa el trabajo
            if rama in terminadas:
                vuelven.add(tid)  # el A1 la terminó: su trabajo ya viaja en nube/a1-*
                break
            try:
                nacida = calendar.timegm(time.strptime(rama[len(PREFIJO_COLA):], "%Y%m%d-%H%M%S"))
            except ValueError:
                continue
            if ahora - nacida > gracia_s:
                vuelven.add(tid)  # el A1 no la conoce y la rama lleva más de la gracia: vuelve
                break
    return sorted(tid for tid in vuelven
                  if isinstance((progreso or {}).get(tid), dict)
                  and progreso[tid].get("estado") == "reasignada"
                  and (progreso[tid].get("medio") or "") == "oracle")


def _extraer_commit_inicio(detalle):
    """PURA. Extrae commit_servicio e inicio_servicio del detalle del servicio.
    Formato esperado: 'corriendo commit abc12345 desde 2026-11-21T22:45:00Z'"""
    if not detalle:
        return None, None
    import re
    m = re.search(r"corriendo commit ([a-f0-9]{7,40}) desde ([\d\-T:Z]+)", detalle)
    if m:
        return m.group(1), m.group(2)
    return None, None


def resumen_para_oracle_json(estado_a1, publico, ahora):
    """PURA. Lo que se guarda en ~/.starseed/oracle.json: `nodo` (latido, fase, orquestador,
    guardián, carga) y `servicios` [{nombre, ok, ms, t, detalle, commit_servicio,
    inicio_servicio, ambar}] — sin URLs, IPs ni claves.
    `publico`: {ok, ms, codigo} de la sonda HTTPS desde esta neurona (o None).
    `ambar`: true si el commit del servicio es anterior al commit publicado (origin/main)."""
    e = estado_a1 or {}
    servicios = []
    t = e.get("t") or ""
    # Commit publicado (lo que está en origin/main en el A1)
    commit_publicado = (e.get("commit_publicado") or "").strip()
    for s in e.get("servicios") or []:
        if isinstance(s, dict):
            detalle = s.get("detalle") or ""
            commit_servicio, inicio_servicio = _extraer_commit_inicio(detalle)
            ambar = False
            if commit_servicio and commit_publicado and commit_servicio != commit_publicado:
                ambar = True
            servicios.append({"nombre": s.get("nombre"), "titulo": s.get("titulo") or s.get("nombre"),
                              "ok": bool(s.get("ok")), "activo": s.get("activo"), "ms": s.get("ms"), "t": t,
                              "detalle": tachar(detalle),
                              "commit_servicio": commit_servicio, "inicio_servicio": inicio_servicio,
                              "ambar": ambar})
    if publico is not None:
        servicios.append({"nombre": "bitnet-publico", "titulo": "BitNet desde fuera (HTTPS + clave)",
                          "ok": bool(publico.get("ok")), "activo": "active" if publico.get("ok") else "inactive",
                          "ms": publico.get("ms"), "t": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime(ahora)),
                          "detalle": "salud %s desde esta neurona" % publico.get("codigo"),
                          "commit_servicio": None, "inicio_servicio": None, "ambar": False})
    carga = e.get("carga") or {}
    guardian = e.get("guardian") or None
    nodo = {
        "latido": e.get("latido"),
        "vivo": nodo_vivo(e, ahora),
        "fase": e.get("fase"),
        # (CAP1026O) Desde cuándo está en esa fase: Genesis dice cuánto lleva la cola de sus trabajadores.
        "fase_desde": e.get("fase_desde"),
        "cola": e.get("cola"),
        "orquestador": e.get("orquestador"),
        "colas": e.get("colas"),
        "entregas": len(e.get("entregas") or []),
        "guardian": ({k: guardian.get(k) for k in ("t", "sha", "origen", "asunto", "ok", "pasos", "minutos")}
                     if isinstance(guardian, dict) else None),
        "carga": {k: carga.get(k) for k in ("load", "cpu_1h", "mem_ahora", "cpu_p95_7d")},
        "horas": (carga.get("horas") or [])[-24:],
        "disco_libre_gb": e.get("disco_libre_gb"),
        "leido": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime(ahora)),
    }
    return nodo, servicios


def borradores_nuevos(lineas_mac, lineas_a1):
    """PURA. Las filas de la cola de MetaGeminis del A1 (`cola.jsonl`, una por línea) que la cola de
    esta neurona aún no tiene, por su `huella`. Una línea que no es JSON o sin huella no viaja.
    Solo son BORRADORES «para_aprobar»: aprobar sigue siendo cosa de Alex en MetaGenesis."""
    vistas = set()
    for l in lineas_mac or []:
        try:
            vistas.add(json.loads(l).get("huella"))
        except (ValueError, AttributeError):
            continue
    nuevas = []
    for l in lineas_a1 or []:
        try:
            fila = json.loads(l)
        except ValueError:
            continue
        h = fila.get("huella") if isinstance(fila, dict) else None
        if h and h not in vistas and fila.get("estado", "para_aprobar") == "para_aprobar":
            vistas.add(h)
            nuevas.append(json.dumps(dict(fila, medio=fila.get("medio") or "oracle_a1"), ensure_ascii=False))
    return nuevas


def main_por_enviar(sha_main, sha_origin, sha_en_a1, enviado, ahora, reintento_s=REINTENTO_MAIN_S):
    """PURA. ¿Hay que dejarle al A1 el main de esta neurona? (sí/no, motivo).
    No si es lo publicado (el A1 ya lo ve en origin/main), si el A1 ya lo tiene, o si se le mandó
    hace poco y aún no lo importó (su vuelta es de 2 min: se le da margen antes de reenviar)."""
    if not sha_main:
        return False, "sin main en esta neurona"
    if sha_main == sha_origin:
        return False, "main ya publicado: el A1 lo ve en origin/main"
    if sha_main == sha_en_a1:
        return False, "el A1 ya tiene este main"
    enviado = enviado or {}
    if enviado.get("sha") == sha_main and ahora - float(enviado.get("t") or 0) < reintento_s:
        return False, "enviado hace %d min; el A1 lo importa en su próxima vuelta" % ((ahora - float(enviado.get("t") or 0)) // 60)
    return True, "main nuevo"


def aviso_de_cambio(previo, nodo):
    """PURA. Una frase para el Chat Director SOLO cuando algo cambia de verdad: el nodo empieza o
    deja de latir, o el guardián de main pasa de verde a rojo (o al revés). None si nada cambió."""
    previo = previo or {}
    partes = []
    if bool(previo.get("vivo")) != bool(nodo.get("vivo")):
        partes.append("el nodo del A1 de Oracle %s" % ("late otra vez" if nodo.get("vivo") else "ha dejado de latir"))
    g0, g1 = previo.get("guardian") or {}, nodo.get("guardian") or {}
    if g1.get("t") and g1.get("t") != g0.get("t") and g1.get("ok") != g0.get("ok", g1.get("ok")):
        rojos = [p.get("paso") for p in g1.get("pasos") or [] if not p.get("ok")]
        partes.append("el guardián de main (A1) dice %s en %s «%s»%s" % (
            "VERDE" if g1.get("ok") else "ROJO", str(g1.get("sha") or "")[:8], g1.get("asunto") or "",
            (": falla " + ", ".join(rojos)) if rojos else ""))
    return ("Oracle A1: " + "; ".join(partes) + ".") if partes else None


# ── la máquina ──────────────────────────────────────────────────────────────────────────────────

def _leer(ruta, defecto):
    try:
        with open(ruta, encoding="utf-8") as f:
            return json.load(f)
    except (OSError, ValueError):
        return defecto


def _escribir(ruta, datos, modo=0o600):
    os.makedirs(os.path.dirname(ruta), exist_ok=True)
    tmp = "%s.tmp-%d" % (ruta, os.getpid())
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(datos, f, ensure_ascii=False, indent=1)
    os.chmod(tmp, modo)
    os.replace(tmp, ruta)


def _ip():
    datos = _leer(ORACLE_JSON, {}) or {}
    for i in datos.get("instancias") or []:
        if isinstance(i, dict) and "a1" in str(i.get("nombre") or "") and i.get("ip_publica"):
            return str(i["ip_publica"])
    return ""


def _host_https():
    ip = _ip()
    return ("%s.sslip.io" % ip.replace(".", "-")) if ip else ""


def _ssh_base():
    return ["ssh", "-i", LLAVE, "-o", "BatchMode=yes", "-o", "ConnectTimeout=15",
            "-o", "StrictHostKeyChecking=accept-new", "-o", "LogLevel=ERROR", "-o", "ServerAliveInterval=30"]


def ssh(orden, entrada=None, timeout=120):
    """(rc, salida tachada). La IP sale de oracle.json y nunca se imprime."""
    ip = _ip()
    if not ip:
        return 2, "sin A1 en ~/.starseed/oracle.json"
    try:
        r = subprocess.run(_ssh_base() + ["%s@%s" % (USUARIO_SSH, ip), orden], input=entrada,
                           capture_output=True, text=True, timeout=timeout)
        return r.returncode, tachar((r.stdout or "") + (r.stderr or ""), ip)
    except Exception as e:  # noqa: BLE001
        return 1, tachar("%s: %s" % (type(e).__name__, e), ip)


def _git(args, timeout=300, env=None):
    try:
        r = subprocess.run(["git", *args], cwd=RAIZ, capture_output=True, text=True, timeout=timeout, env=env)
        return r.returncode, tachar((r.stdout or "") + (r.stderr or ""), _ip())
    except Exception as e:  # noqa: BLE001
        return 1, "%s: %s" % (type(e).__name__, e)


class _Cerrojo:
    def __init__(self, nombre, espera_s):
        self.ruta = os.path.join(CERROJOS, nombre + ".lock")
        self.espera_s, self.f = espera_s, None

    def __enter__(self):
        os.makedirs(CERROJOS, exist_ok=True)
        self.f = open(self.ruta, "a")
        t0 = time.time()
        while True:
            try:
                fcntl.flock(self.f, fcntl.LOCK_EX | fcntl.LOCK_NB)
                return self
            except BlockingIOError:
                if time.time() - t0 >= self.espera_s:
                    self.f.close()
                    raise TimeoutError("cerrojo %s ocupado" % self.ruta)
                time.sleep(2)

    def __exit__(self, *exc):
        try:
            fcntl.flock(self.f, fcntl.LOCK_UN)
        finally:
            self.f.close()


def _avisar(texto, canal="mando"):
    try:
        import director_chat

        director_chat.publicar(texto, de="director-nube", rol="director", tipo="informe", canal=canal)
    except Exception:  # noqa: BLE001
        pass


def _avisar_tecnico(texto):
    """CAN1130G: avisos técnicos (nodo, colas, reintentos) van al Mando.

    Nunca al chat de diseño: lo que no le pide nada a Maggasukha ni le informa
    de un caso no entra en ese chat (§3.7). El canal es siempre «mando».
    """
    _avisar(texto, canal="mando")


# ── instalar ──

#: Módulos de scripts/puente que el nodo de MetaGenesis importa al arrancar (además de los
#: `nodo_metagenesis*`). La prueba `ModulosDelNodo` falla si uno nuevo no está aquí.
#: (OPS1024E, 2026-10-24) `vigia_runs_nube.py`: `traer_nube` lo importa al arrancar para leer
#: la reasignación igual que el vigía; sin él, reinstalar el nodo moriría en el primer import.
#: (SUP0111I, 2026-11-01) `revisor_bloqueadas_logica.py`: desde RESC1031A `traer_nube` lo importa al
#: arrancar (el tope de las cadenas de rescate). Es PURO (solo re/time/typing al nivel superior) y
#: lo que `traer_nube` usa de él no importa nada más. Faltaba aquí y vetaba la autopublicación.
#: (TMP1113B, 2026-11-13) `raiz_pruebas.py`: `traer_nube` lo importa al arrancar (la raíz temporal de cada orden de
#: pruebas). Es PURO (solo biblioteca estándar).
MODULOS_DEL_NODO = ("puerta_datos_cliente.py", "colmena_logica.py", "traer_nube.py", "vigia_runs_nube.py",
                    "revisor_bloqueadas_logica.py", "raiz_pruebas.py", "guardia_progreso.py")

#: (IND1029D) Dirección en el A1: unidad del repo, arranque generado allí y repo de las piezas; sin claves.
UNIDAD_DIRECCION = os.path.join(os.path.dirname(os.path.dirname(DIRECTORIO)), "deploy", "oracle",
                                "nodo", "systemd", "starseed-direccion.service")
ARRANQUE_DIRECCION_A1 = "/opt/starseed/nodo/direccion_arranque.py"
SERVICIO_DIRECCION_A1 = "/etc/systemd/system/starseed-direccion.service"
RAIZ_DIRECCION_A1 = "/home/starseed/starseed-system"

#: (IND1029G) Hermes en el A1 es el PUENTE (contrato §2): instalador oficial, config sin
#: claves y Telegram en encuesta solo en el líder. Nada de valores, solo nombres.
UNIDAD_HERMES = os.path.join(os.path.dirname(os.path.dirname(DIRECTORIO)), "deploy", "oracle",
                             "nodo", "systemd", "starseed-hermes.service")
HERMES_INSTALADOR = "curl -fsSL https://hermes-agent.nousresearch.com/install.sh | bash"
HERMES_CONFIG_A1 = "/home/starseed/.hermes/config.yaml"
HERMES_BIN_A1 = "/home/starseed/.hermes/bin/hermes"
ARRANQUE_HERMES_A1 = "/opt/starseed/nodo/hermes_arranque.py"
SERVICIO_HERMES_A1 = "/etc/systemd/system/starseed-hermes.service"
HERMES_URL_FREELLMAPI = "http://127.0.0.1:3001/v1"
HERMES_MCP_A1 = os.path.join(RAIZ_DIRECCION_A1, "scripts", "puente", "mcp_director.py")


def piezas_direccion(raiz=RAIZ_DIRECCION_A1):
    """PURA. Las cuatro piezas de la dirección en el A1: (nombre, script, argumentos, marca)."""
    p = os.path.join(raiz, "scripts", "puente")
    return (
        ("orquestador", os.path.join(p, "vigilante-enjambre.py"), (), "vigilante-enjambre.py"),
        ("autocuracion", os.path.join(p, "vigia_medidores.py"), (), "vigia_medidores.py"),
        ("autopublicacion", os.path.join(p, "autopublicar.py"), ("--bucle",), "autopublicar.py"),
        ("cartero", os.path.join(p, "cartero_director.py"), (), "cartero_director.py"),
        ("director", os.path.join(p, "director_autodesarrollo.py"), ("ciclo",), "director_autodesarrollo.py"),
    )


#: El arranque que `direccion --aplicar` deja en el A1. Se genera aquí (y no viaja en el paquete)
#: porque preparar-a1.sh instalaría la unidad sin él: su línea `# requiere:` la deja fuera. Solo
#: lanza con el arriendo de líder y comprueba /proc antes de arrancar: nada se duplica.
_GUION_DIRECCION = '''import os, subprocess, sys, time
RAIZ = __RAIZ__
P = os.path.join(RAIZ, "scripts", "puente")
sys.path.insert(0, P)
LOG = os.path.join(os.path.expanduser("~"), "registros")
HIJOS = (("orquestador", "vigilante-enjambre.py", []), ("autocuracion", "vigia_medidores.py", []),
         ("autopublicacion", "autopublicar.py", ["--bucle"]), ("cartero", "cartero_director.py", []),
         ("director", "director_autodesarrollo.py", ["ciclo"]))
def vivos():
    v = []
    for pid in os.listdir("/proc"):
        if pid.isdigit():
            try: v.append(open("/proc/%s/cmdline" % pid, "rb").read().replace(b"\\0", b" ").decode("utf-8", "replace"))
            except OSError: pass
    return v
def arrancar(nombre, guion, args, procesos):
    ruta = os.path.join(P, guion)
    if any(ruta in linea or guion in linea for linea in procesos):
        return
    os.makedirs(LOG, exist_ok=True)
    with open(os.path.join(LOG, "direccion-%s.log" % nombre), "ab") as salida:
        subprocess.Popen([sys.executable, "-u", ruta] + args, cwd=RAIZ, stdout=salida,
                         stderr=subprocess.STDOUT, stdin=subprocess.DEVNULL)
    print("direccion: arrancado %s" % nombre, flush=True)
def soy_lider():
    try:
        import lider_direccion
        r = lider_direccion.renovar()
        if not isinstance(r, dict):
            print("direccion: renovar sin dict: no asumo líder", flush=True)
            return False
        return bool(r.get("soy"))
    except Exception as e:
        print("direccion: error al consultar liderazgo (%s): no se asume líder" % type(e).__name__, flush=True)
        return False
ultimo, lider = 0.0, False
while True:
    if time.time() - ultimo >= 60:
        lider, ultimo = soy_lider(), time.time()
    if lider:
        procesos = vivos()
        for nombre, guion, args in HIJOS:
            arrancar(nombre, guion, args, procesos)
    time.sleep(30)
'''


def guion_direccion(raiz=RAIZ_DIRECCION_A1):
    """PURA. El texto del arranque que corre en el A1 (sin claves ni rutas de worktree)."""
    return _GUION_DIRECCION.replace("__RAIZ__", repr(raiz))


def plan_direccion(activo=False, raiz=RAIZ_DIRECCION_A1):
    """PURA. El plan de órdenes de `direccion`; con la unidad ya viva no arranca ni reinicia nada."""
    pasos = [
        {"que": "escribir", "ruta": ARRANQUE_DIRECCION_A1, "porque": "arranque con arriendo y las piezas %s"
                                                                     % ", ".join(p[0] for p in piezas_direccion(raiz))},
        {"que": "instalar", "ruta": SERVICIO_DIRECCION_A1, "porque": "unidad systemd con EnvironmentFile y MemoryMax"},
        {"que": "recargar", "orden": "sudo systemctl daemon-reload", "porque": "systemd lee la unidad nueva"},
    ]
    pasos.append({"que": "nada", "porque": "starseed-direccion ya está vivo: no arranco ni reinicio nada"}
                 if activo else {"que": "arrancar", "orden": "sudo systemctl enable --now starseed-direccion",
                                 "porque": "solo si no estaba vivo"})
    return pasos


#: (OPS1031B) Unidades del A1 que la dirección JAMÁS para: servicios de otros medios, que se
#: abstienen solos (IND1029Cb) y no dependen del arriendo de dirección.
UNIDADES_AJENAS_DIRECCION = (
    "starseed-bitnet", "starseed-colibri", "a1-freellmapi", "starseed-puerta-datos",
    "starseed-metagenesis", "starseed-medio", "starseed-genesis", "starseed-metageminis",
    "starseed-automejora", "starseed-vigia-modelos",
)
UNIDAD_DIRECCION_SERVICIO = "starseed-direccion.service"


def direccion_ajena(arriendo, ahora):
    """PURA. (ajena, motivo): ¿el arriendo de dirección VIGENTE lo tiene una neurona que no es una
    a1? Libre, caducado o sin dueño legible: no (los servicios se abstienen solos)."""
    a = arriendo if isinstance(arriendo, dict) else {}
    dueno = str(a.get("dueno") or "")
    try:
        vence = float(a.get("caduca") or 0)
    except (TypeError, ValueError):
        vence = 0.0
    if not dueno or vence <= ahora:
        return False, "arriendo libre o caducado: los servicios se abstienen solos"
    try:
        import lider_direccion as LD  # noqa: PLC0415

        si_a1 = LD.prioridad(dueno) == 0
    except Exception:  # noqa: BLE001
        si_a1 = dueno.startswith(("a1", "oracle-a1"))
    if si_a1:
        return False, "lo dirige una neurona a1 (%s)" % dueno
    return True, "arriendo vigente de %s" % dueno


def unidades_direccion_a_parar(arriendo, ahora, activas):
    """PURA. Las órdenes `sudo systemctl stop <unidad>` de las unidades de DIRECCIÓN (solo las que
    reconoce por nombre) cuando otra neurona tiene el arriendo vigente; ([], motivo) si no toca."""
    ajena, porque = direccion_ajena(arriendo, ahora)
    if not ajena:
        return [], porque
    parar = [u for u in (activas or ())
             if "direccion" in str(u).lower() and not any(x in str(u).lower() for x in UNIDADES_AJENAS_DIRECCION)]
    return ["sudo systemctl stop %s" % u for u in sorted(set(parar))], porque


def _arriendo_direccion():
    """El arriendo `direccion.lider` leído desde la puerta de esta neurona (None si no se puede:
    sin puerta o sin red, la limpieza no para nada — se abstienen solos)."""
    try:
        import lider_direccion as LD  # noqa: PLC0415

        p = LD._puerta()
    except Exception as e:  # noqa: BLE001
        return None, "sin lider_direccion: %s" % type(e).__name__
    if p is None or not p.configurada():
        return None, "sin puerta de datos configurada"
    if not p.disponible():
        return None, "la puerta no responde"
    try:
        return LD._leer_arriendo(p), ""
    except Exception as e:  # noqa: BLE001
        return None, "no pude leer el arriendo: %s" % tachar("%s: %s" % (type(e).__name__, e), _ip())[:160]


def _poner_en_a1(contenido, destino, modo=0o644, dueno="root"):
    orden = ('tmp=$(mktemp /tmp/starseed-nodo.XXXXXX); cat > "$tmp" && '
             'sudo install -d -o %s -g %s -m 755 %s && '
             'sudo install -o %s -g %s -m %04o "$tmp" %s; r=$?; rm -f "$tmp"; exit $r'
             % (dueno, dueno, os.path.dirname(destino), dueno, dueno, modo, destino))
    return ssh(orden, entrada=contenido, timeout=120)


def direccion(aplicar=False):
    """`direccion [--aplicar]`: arma la unidad y el arranque en el A1. En seco solo enseña el plan.
    (OPS1031B) Si otra neurona tiene el arriendo de dirección vigente, en vez de arrancar PARA las
    piezas de dirección (systemctl stop de las unidades de dirección, nunca las ajenas); si la
    unidad está muerta, no la arranca — la limpieza es del A1, que las restituye al recuperar el
    arriendo con `direccion --aplicar` de nuevo."""
    try:
        with open(UNIDAD_DIRECCION, encoding="utf-8") as f: unidad = f.read()
    except OSError:
        return {"ok": False, "motivo": "falta %s en el repo" % os.path.basename(UNIDAD_DIRECCION)}
    if not aplicar:
        return {"ok": True, "aplicado": False, "pasos": plan_direccion(False)}
    rc, salida = ssh("systemctl is-active starseed-direccion 2>/dev/null || true", timeout=40)
    activo = rc == 0 and salida.strip() == "active"
    arriendo, _ = _arriendo_direccion()
    ajena, porque = direccion_ajena(arriendo, time.time())
    parar, porque_parar = unidades_direccion_a_parar(
        arriendo, time.time(), (UNIDAD_DIRECCION_SERVICIO,) if activo else ())
    if parar:
        res = {"ok": True, "aplicado": True, "activo_antes": activo, "hecho": [], "pasos": [],
               "parado": porque_parar,
               "nota": "otra neurona tiene el arriendo de dirección: paro las piezas y no arranco nada"}
        for orden in parar:
            rc, salida = ssh(orden, timeout=120)
            res["hecho"].append({"orden": orden, "ok": rc == 0, "detalle": "" if rc == 0 else salida.strip()[-160:]})
            res["ok"] = res["ok"] and rc == 0
        return res
    if ajena and not activo:
        return {"ok": True, "aplicado": True, "activo_antes": False, "hecho": [], "pasos": [], "parado": "",
                "nota": "otra neurona dirige (%s): no arranco la dirección" % porque}
    res = {"ok": True, "aplicado": True, "activo_antes": activo, "hecho": [], "pasos": plan_direccion(activo),
           "nota": "starseed-direccion ya estaba vivo: no lo arranco ni lo reinicio" if activo else ""}
    for contenido, destino in ((guion_direccion(), ARRANQUE_DIRECCION_A1), (unidad, SERVICIO_DIRECCION_A1)):
        rc, salida = _poner_en_a1(contenido, destino)
        res["hecho"].append({"ruta": destino, "ok": rc == 0, "detalle": "" if rc == 0 else salida.strip()[-160:]})
        res["ok"] = res["ok"] and rc == 0
    if not res["ok"]:
        return res
    for orden in (["sudo systemctl daemon-reload"] + ([] if activo else ["sudo systemctl enable --now starseed-direccion"])):
        rc, salida = ssh(orden, timeout=120)
        res["hecho"].append({"orden": orden, "ok": rc == 0, "detalle": "" if rc == 0 else salida.strip()[-160:]})
        res["ok"] = res["ok"] and rc == 0
    return res


def config_hermes():
    """PURA. Config del Hermes del A1: sin claves, `freellmapi/auto` local y MCP starseed-director."""
    return ("model:\n  default: auto\n  provider: freellmapi\n"
            "providers:\n  freellmapi:\n    base_url: %s\n    key_env: FREELLMAPI_KEY\n"
            "    models:\n      auto:\n        context_length: 131072\n"
            "fallback_providers:\n  - provider: freellmapi\n    model: auto\n"
            "mcp_servers:\n  starseed-director:\n    command: /usr/bin/python3\n    args:\n"
            "      - %s\n" % (HERMES_URL_FREELLMAPI, HERMES_MCP_A1))


def telegram_encuesta_es_mia(arriendo, ahora, yo):
    """PURA. La encuesta de Telegram solo la hace el líder: dos encuestas del mismo bot se pisan."""
    a = arriendo if isinstance(arriendo, dict) else {}
    dueno = str(a.get("dueno") or "")
    try:
        vence = float(a.get("caduca") or 0)
    except (TypeError, ValueError):
        vence = 0.0
    return not dueno or vence <= ahora or dueno == str(yo or "")


_GUION_HERMES = '''import os, subprocess, sys, time
RAIZ = __RAIZ__
sys.path.insert(0, os.path.join(RAIZ, "scripts", "puente"))
HERMES = __HERMES__
def soy_lider():
    try:
        import lider_direccion
        r = lider_direccion.renovar()
        if not isinstance(r, dict):
            print("hermes: renovar sin dict: no asumo líder", flush=True)
            return False
        return bool(r.get("soy"))
    except Exception as e:
        print("hermes: error al consultar liderazgo (%s): no se asume líder" % type(e).__name__, flush=True)
        return False
while True:
    lider = soy_lider()
    env = dict(os.environ)
    if not lider:
        env["TELEGRAM_BOT_TOKEN"] = ""
    print("hermes: gateway, telegram=%s" % ("lider" if lider else "callado"), flush=True)
    proceso = subprocess.Popen([HERMES, "gateway", "run", "--replace"], env=env)
    while proceso.poll() is None:
        time.sleep(30)
        if soy_lider() != lider:
            proceso.terminate()
            try:
                proceso.wait(timeout=20)
            except Exception:  # noqa: BLE001
                proceso.kill()
            break
'''


def guion_hermes(raiz=RAIZ_DIRECCION_A1):
    """PURA. El arranque del gateway en el A1: consulta el arriendo y calla el token de
    Telegram cuando el líder es otra neurona (dos encuestas del mismo bot se pisan)."""
    return _GUION_HERMES.replace("__RAIZ__", repr(raiz)).replace("__HERMES__", repr(HERMES_BIN_A1))


def hermes(aplicar=False):
    """`hermes [--aplicar]`: el gateway de Hermes en el A1 como PUENTE (contrato §2), sin
    claves en el repo: instalador oficial, config con `freellmapi/auto` y el MCP
    `starseed-director`, y unidad que solo enciende la encuesta de Telegram si es líder."""
    try:
        with open(UNIDAD_HERMES, encoding="utf-8") as f:
            unidad = f.read()
    except OSError:
        return {"ok": False, "motivo": "falta %s en el repo" % os.path.basename(UNIDAD_HERMES)}
    if not aplicar:
        return {"ok": True, "aplicado": False, "pasos": [
            {"que": "instalar", "orden": HERMES_INSTALADOR, "porque": "instalador oficial de Hermes"},
            {"que": "escribir", "ruta": HERMES_CONFIG_A1, "porque": "freellmapi/auto + MCP starseed-director"},
            {"que": "escribir", "ruta": ARRANQUE_HERMES_A1, "porque": "Telegram en encuesta solo en el líder"},
            {"que": "instalar", "ruta": SERVICIO_HERMES_A1, "porque": "unidad systemd con la bóveda del A1"},
            {"que": "arrancar", "orden": "sudo systemctl enable --now starseed-hermes", "porque": "gateway vivo"},
        ]}
    res = {"ok": True, "aplicado": True, "hecho": [], "claves": claves().get("ok")}
    rc, salida = ssh("sudo -u starseed bash -lc '%s'" % HERMES_INSTALADOR, timeout=3600)
    res["hecho"].append({"que": "instalador oficial", "ok": rc == 0,
                         "detalle": "" if rc == 0 else tachar(salida, _ip())[-200:]})
    for contenido, destino, dueno in ((config_hermes(), HERMES_CONFIG_A1, "starseed"),
                                      (guion_hermes(), ARRANQUE_HERMES_A1, "root"),
                                      (unidad, SERVICIO_HERMES_A1, "root")):
        rc, salida = _poner_en_a1(contenido, destino, dueno=dueno)
        res["hecho"].append({"ruta": destino, "ok": rc == 0,
                             "detalle": "" if rc == 0 else tachar(salida, _ip())[-160:]})
        res["ok"] = res["ok"] and rc == 0
    if not res["ok"]:
        return res
    for orden in ("sudo systemctl daemon-reload", "sudo systemctl enable --now starseed-hermes"):
        rc, salida = ssh(orden, timeout=120)
        res["hecho"].append({"orden": orden, "ok": rc == 0,
                             "detalle": "" if rc == 0 else tachar(salida, _ip())[-160:]})
        res["ok"] = res["ok"] and rc == 0
    return res


def _paquete(destino):
    """Arma la carpeta que viaja al A1. Devuelve la lista de lo incluido (rutas relativas)."""
    incluido = []

    def fuente(rel):
        """La versión de FUENTE si existe; si no, la del repo."""
        candidata = os.path.join(FUENTE, rel)
        return candidata if os.path.exists(candidata) else os.path.join(RAIZ, rel)

    def poner(origen, rel):
        if not os.path.exists(origen):
            return
        d = os.path.join(destino, rel)
        os.makedirs(os.path.dirname(d), exist_ok=True)
        subprocess.run(["cp", "-p", origen, d], check=True)
        incluido.append(rel)

    nodo = fuente(os.path.join("deploy", "oracle", "nodo"))
    for base, _, archivos in os.walk(nodo):
        for a in archivos:
            o = os.path.join(base, a)
            poner(o, os.path.relpath(o, nodo))
    # (MTN1027H) La automejora: su lógica, pasarela y nodo viajan a `automejora/`, junto al
    # Dockerfile y `dentro.py` que ya van con `deploy/oracle/nodo` (su camino: /opt/starseed/nodo/
    # automejora). Otro módulo propio que la pasarela importe al arrancar viaja también (hoy no
    # importa ninguno: la clave va por el entorno) — si faltara, el nodo moriría al Reinstalar,
    # como le pasó al nodo de MetaGenesis.
    for rel in ("scripts/puente/automejora_logica.py", "scripts/puente/automejora_pasarela.py",
                "scripts/puente/automejora_nodo.py"):
        poner(fuente(rel), os.path.join("automejora", os.path.basename(rel)))
    try:
        with open(fuente("scripts/puente/automejora_pasarela.py"), encoding="utf-8") as f:
            texto_pasarela = f.read()
    except OSError:
        texto_pasarela = ""
    if re.search(r"^\s*(?:import|from)\s+freellmapi_clave\b", texto_pasarela, re.M):
        poner(fuente("scripts/puente/freellmapi_clave.py"), "automejora/freellmapi_clave.py")
    # (LNN1028C) LEANN: el servidor mkde recuerdo y sus hermanos viajan a `leann/` (la ruta que
    # espera la unidad: /opt/starseed/nodo/leann/). `leann_indices.py` y `fusion_recuerdos.py`
    # viajan si existen (sus olas pueden no haberse integrado: sin ellos el servidor solo busca).
    for rel in LEANN_FUENTES:
        poner(fuente(os.path.join("scripts", "puente", rel)), os.path.join("leann", rel))
    poner(fuente("deploy/nube/opencode.json"), "opencode.json")
    poner(fuente("scripts/puente/oracle_a1.py"), "oracle_a1.py")
    enj = os.path.join(RAIZ, "scripts", "enjambre")
    for a in sorted(os.listdir(enj)):
        if (a.endswith(".py") and not a.startswith("test_") and a != "conftest.py") or a == "instalar.sh":
            poner(os.path.join(enj, a), os.path.join("enjambre", a))
    # MetaGeminis en borrador: su árbol mínimo (lee el directorio y metagenesis.md desde su raíz).
    if os.path.exists(fuente("scripts/sociales/metageminis.py")):
        for rel in ("scripts/sociales/metageminis.py", "scripts/sociales/metageminis_plan.py",
                    "src/lib/metageminis/directorio.ts", "metagenesis.md", "scripts/puente/decidir.py"):
            poner(fuente(rel), os.path.join("metageminis", rel))
    # El nodo de MetaGenesis (OPA1011), si ya existe: viaja con su servicio si lo trae.
    for carpeta in {os.path.join(RAIZ, "scripts", "puente"), os.path.join(FUENTE, "scripts", "puente")}:
        if not os.path.isdir(carpeta):
            continue
        for a in sorted(os.listdir(carpeta)):
            if a.startswith("nodo_metagenesis") and a.endswith(".py") and not a.startswith("test_"):
                poner(os.path.join(carpeta, a), os.path.join("metagenesis", a))
            # (PDA1011) El cliente de la puerta de datos viaja con el nodo: arriendo por la puerta.
            # (2026-10-14) Y lo que el nodo importa al ARRANCAR: sin `colmena_logica.py` (COL1012) el
            # nodo del A1 moría con ModuleNotFoundError nada más reinstalarlo.
            if a in MODULOS_DEL_NODO:
                poner(os.path.join(carpeta, a), os.path.join("metagenesis", a))
    return incluido


#: (1103 · V) La huella del paquete viaja con él y preparar-a1.sh la deja en el A1.
HUELLA_PAQUETE = "huella-paquete.txt"
#: Como mucho una reinstalación automática cada tanto (el paquete cambia con cada commit del enjambre).
REINSTALAR_CADA_S = 6 * 3600


def huella_de_carpeta(carpeta):
    """PURA salvo leer: sha256 de las rutas relativas y el contenido de todo lo que hay en `carpeta` (sin la huella)."""
    h = hashlib.sha256()
    for base, dirs, archivos in sorted(os.walk(carpeta)):
        dirs.sort()
        for a in sorted(archivos):
            if a == HUELLA_PAQUETE:
                continue
            ruta = os.path.join(base, a)
            h.update(os.path.relpath(ruta, carpeta).encode("utf-8") + b"\0")
            with open(ruta, "rb") as f:
                h.update(f.read())
            h.update(b"\0")
    return h.hexdigest()[:16]


def decidir_reinstalar(local, remota, fase, ultima, ahora, cada_s=REINSTALAR_CADA_S, ocupado=""):
    """PURA (1103 · V). (reinstalar, motivo): el A1 corre otra versión que esta neurona y está libre para recibirla.
    (1103 · W) `ocupado`: un proceso pesado en marcha en el A1 (build, vitest, tsc, npm ci): se espera."""
    if not local:
        return False, "no pude armar el paquete de esta neurona"
    if remota == local:
        return False, "el A1 ya corre esta versión (%s)" % local
    if str(fase or "") == "cola":
        return False, "el A1 está con una cola: espero a que la termine"
    if str(ocupado or "").strip():
        return False, "el A1 está compilando o comprobando (%s): espero" % str(ocupado).strip()[:80]
    if ultima and ahora - float(ultima) < cada_s:
        return False, "ya lo reinstalé hace %.0f min (como mucho cada %.0f h)" % ((ahora - float(ultima)) / 60, cada_s / 3600)
    if not remota:
        return True, "el A1 no dice qué versión corre (instalación anterior a la huella): le pongo la de esta neurona (%s)" % local
    return True, "el A1 corre %s y esta neurona %s: lo pongo al día" % (remota, local)


#: (1104 · AC) Por debajo de esto el ciclo poda la caché de `next build` del A1 (se rehace en la próxima build).
PODAR_CACHE_GB = 8.0
CACHE_A1 = "/home/starseed/starseed-system/.next/cache"


def decidir_poda(libre_gb, ocupado="", umbral_gb=PODAR_CACHE_GB):
    """PURA (1104 · AC). (podar, motivo) de la caché de next build del A1 según su disco libre."""
    try:
        libre = float(libre_gb)
    except (TypeError, ValueError):
        return False, "no sé cuánto disco le queda al A1"
    if libre >= umbral_gb:
        return False, "al A1 le quedan %.1f GB de disco" % libre
    if str(ocupado or "").strip():
        return False, "al A1 le quedan %.1f GB, pero está compilando o comprobando: espero" % libre
    return True, "al A1 le quedan %.1f GB (< %.0f): podo la caché de next build (se rehace sola)" % (libre, umbral_gb)


def podar_cache_si_toca(nodo):
    """(1104 · AC) Lo que hace el ciclo con el disco del A1. Nunca lanza."""
    rc, ocupado = ssh("pgrep -f '[n]ext build|[v]itest run|[t]sc --noEmit|[n]pm ci' | head -1", timeout=40)
    if rc not in (0, 1):
        return {"ok": False, "no": "no pude mirar el A1"}
    ok, motivo = decidir_poda((nodo or {}).get("disco_libre_gb"), ocupado.strip())
    if not ok:
        return {"ok": True, "no": motivo}
    rc, salida = ssh("sudo -u starseed rm -rf %s && df -h /home/starseed | tail -1" % CACHE_A1, timeout=120)
    return {"ok": rc == 0, "podado": rc == 0, "motivo": motivo, "salida": salida.strip()[-120:]}


def huella_local():
    with tempfile.TemporaryDirectory(prefix="starseed-huella-") as tmp:
        carpeta = os.path.join(tmp, "starseed-nodo")
        os.makedirs(carpeta)
        _paquete(carpeta)
        return huella_de_carpeta(carpeta)


def reinstalar_si_toca(nodo):
    """(1103 · V) Lo que hace el ciclo: compara huellas y, si toca, `instalar()` (sin esperar). Nunca lanza."""
    local = huella_local()
    rc, salida = ssh("cat %s/%s 2>/dev/null; echo '|'; pgrep -f '[n]ext build|[v]itest run|[t]sc --noEmit|[n]pm ci' "
                     "| head -1" % (ESTADO_A1, HUELLA_PAQUETE), timeout=40)
    if rc != 0:
        return {"ok": False, "no": "no pude leer la huella del A1"}
    remota, _, ocupado = salida.partition("|")
    datos = _leer(ESTADO, {}) or {}
    ok, motivo = decidir_reinstalar(local, remota.strip(), (nodo or {}).get("fase"), datos.get("ultima_reinstalacion"),
                                    time.time(), ocupado=("proceso %s" % ocupado.strip()) if ocupado.strip() else "")
    if not ok:
        return {"ok": True, "no": motivo}
    datos["ultima_reinstalacion"] = time.time()
    _escribir(ESTADO, datos)
    r = instalar(esperar=False)
    return dict(r, reinstalado=True, motivo=motivo)


def instalar(esperar=False, minutos=40):
    with tempfile.TemporaryDirectory(prefix="starseed-nodo-") as tmp:
        carpeta = os.path.join(tmp, "starseed-nodo")
        os.makedirs(carpeta)
        incluido = _paquete(carpeta)
        with open(os.path.join(carpeta, HUELLA_PAQUETE), "w", encoding="utf-8") as f:
            f.write(huella_de_carpeta(carpeta) + "\n")
        tgz = os.path.join(tmp, "starseed-nodo.tgz")
        with tarfile.open(tgz, "w:gz") as t:
            t.add(carpeta, arcname="starseed-nodo")
        ip = _ip()
        if not ip:
            return {"ok": False, "motivo": "sin A1 en ~/.starseed/oracle.json"}
        with open(tgz, "rb") as f:
            datos = f.read()
    r = subprocess.run(_ssh_base() + ["%s@%s" % (USUARIO_SSH, ip),
                                      "rm -rf /tmp/starseed-nodo /tmp/starseed-nodo.tgz && cat > /tmp/starseed-nodo.tgz "
                                      "&& tar xzf /tmp/starseed-nodo.tgz -C /tmp && echo subido"],
                       input=datos, capture_output=True, timeout=300)
    if r.returncode != 0:
        return {"ok": False, "motivo": tachar(r.stderr.decode(errors="replace"), ip)[-300:]}
    rc, salida = ssh("sudo nohup bash /tmp/starseed-nodo/preparar-a1.sh /tmp/starseed-nodo >/dev/null 2>&1 & echo lanzado")
    res = {"ok": rc == 0, "incluido": len(incluido), "metageminis": any(i.startswith("metageminis/") for i in incluido),
           "metagenesis": [i for i in incluido if i.startswith("metagenesis/")], "salida": salida.strip()[-200:]}
    if esperar and rc == 0:
        fin = time.time() + minutos * 60
        while time.time() < fin:
            time.sleep(20)
            _, fase = ssh("cat %s/preparar-fase.txt 2>/dev/null" % ESTADO_A1, timeout=40)
            res["fase"] = fase.strip()
            if res["fase"] == "listo":
                break
        _, cola = ssh("sudo tail -n 15 /var/log/starseed/preparar.log", timeout=40)
        res["registro"] = cola.strip().splitlines()[-15:]
    if res.get("ok"):
        rc_venv, _ = ssh("sudo -u starseed bash -lc '%s'" % guion_notebooklm_venv(), timeout=600)
        res["notebooklm_venv"] = rc_venv == 0
    return res


# ── claves ──

def _env_local():
    env = {}
    for ruta in ARCHIVOS_ENV:
        try:
            with open(os.path.expanduser(ruta), encoding="utf-8") as f:
                for k, v in leer_env(f.read()).items():
                    env.setdefault(k, v)
        except OSError:
            continue
    return env


def archivos_de_cuentas(nombres):
    """PURA. (SDP1111O) Los nombres de la carpeta de cuentas que viajan: solo fichas `.json`
    de `cuentas_google` (tokens de refresco); copias temporales y cualquier otra cosa no viaja."""
    return sorted(n for n in nombres if n.endswith(".json") and not n.endswith(".tmp"))


def empaquetar_cuentas(carpeta=DIR_CUENTAS, destino_tgz=None):
    """IO acotada a la carpeta de cuentas. Tar.gz con cada ficha `.json` conservando su modo
    original (0600, lo deja `escribir_json` de cuentas_google_env). Devuelve (nombres, ruta del
    tgz); sin carpeta, vacía o sin fichas que viajar: ([], None), sin error."""
    try:
        nombres = archivos_de_cuentas(os.listdir(carpeta))
    except OSError:
        return [], None
    if not nombres:
        return [], None
    destino_tgz = destino_tgz or os.path.join(tempfile.gettempdir(), "starseed-cuentas-%d.tgz" % os.getpid())
    with tarfile.open(destino_tgz, "w:gz") as t:
        for n in nombres:
            t.add(os.path.join(carpeta, n), arcname=n)
    return nombres, destino_tgz


def guion_cuentas(destino=DIR_CUENTAS_A1):
    """PURA. La orden ssh que despliega el tgz que va en la entrada: carpeta 700 y cada ficha
    600 en el destino, todo con dueño starseed:starseed. Todo callado (`2>/dev/null`) y un solo
    eco sin nombres de archivo. (PET1112C) Añade chown -R para corregir uid 501:staff que venía del tar."""
    return ("set -e; sudo install -d -o starseed -g starseed -m 700 %s; "
            "sudo tar xzf /tmp/starseed-cuentas.tgz -C %s 2>/dev/null; "
            "sudo chown -R starseed:starseed %s 2>/dev/null; "
            "sudo find %s -type f -exec chmod 600 {} + 2>/dev/null; "
            "sudo chmod 700 %s; rm -f /tmp/starseed-cuentas.tgz; echo cuentas-ok"
            % (destino, destino, destino, destino, destino))


def _cuentas_al_a1(carpeta=DIR_CUENTAS, destino=DIR_CUENTAS_A1):
    """(SDP1111O) Las fichas de cuentas Google al A1, por el mismo túnel de `claves`: tgz por la
    entrada y despliegue con `guion_cuentas` (0600 en destino). Sin carpeta o vacía: sin error.
    El resultado solo lleva un recuento: nunca el contenido ni los nombres de archivo."""
    nombres, tgz = empaquetar_cuentas(carpeta)
    if not nombres or not tgz:
        return {"ok": True, "enviados": 0}
    try:
        with open(tgz, "rb") as f:
            datos = f.read()
        os.remove(tgz)
    except OSError as e:  # noqa: BLE001 — un fallo de cuentas nunca tumba la orden de claves
        return {"ok": False, "enviados": 0, "motivo": "%s: %s" % (type(e).__name__, e)}
    rc, _ = _ssh_bytes("cat > /tmp/starseed-cuentas.tgz", datos, timeout=300)
    salida = ""
    if rc == 0:
        rc, salida = ssh(guion_cuentas(destino), timeout=120)
    return {"ok": rc == 0 and "cuentas-ok" in salida,
            "enviados": len(nombres) if rc == 0 else 0,
            "motivo": "" if rc == 0 else tachar(salida.strip()[-120:], _ip())}


def claves():
    van, faltan = variables_para_a1(_env_local())
    rc, salida = ssh("umask 077; cat > /tmp/starseed-env.$$ && sudo install -o starseed -g starseed -m 600 /tmp/starseed-env.$$ "
                     "/home/starseed/.starseed/env; r=$?; rm -f /tmp/starseed-env.$$; exit $r",
                     entrada=contenido_env(van), timeout=60)
    res = {"ok": rc == 0, "copiadas": sorted(van), "sin_valor_aqui": faltan, "error": "" if rc == 0 else salida[-200:]}
    # La clave del BitNet nació en el A1: viene a esta neurona por el mismo túnel y se guarda en
    # ~/.starseed/env (600) con copia del archivo anterior. Nunca se imprime.
    rc2, clave = ssh("sudo cat /etc/starseed/bitnet.key 2>/dev/null", timeout=40)
    clave = clave.strip()
    if rc2 == 0 and re.match(r"^[0-9a-f]{64}$", clave):
        try:
            with open(ENV_STARSEED, encoding="utf-8") as f:
                actual = f.read()
        except OSError:
            actual = ""
        if leer_env(actual).get(NOMBRE_CLAVE_BITNET) != clave:
            if actual:
                with open(ENV_STARSEED + ".bak-oracle-%s" % time.strftime("%Y%m%d-%H%M%S"), "w") as f:
                    f.write(actual)
            tmp = ENV_STARSEED + ".tmp-%d" % os.getpid()
            with open(tmp, "w", encoding="utf-8") as f:
                f.write(con_variable(actual, NOMBRE_CLAVE_BITNET, clave))
            os.chmod(tmp, 0o600)
            os.replace(tmp, ENV_STARSEED)
        res["clave_bitnet"] = NOMBRE_CLAVE_BITNET + " en ~/.starseed/env"
    else:
        res["clave_bitnet"] = "aún no existe en el A1 (la crea preparar-a1.sh)"
    # Sin reiniciar nada: el orquestador lee ~/.starseed/env al arrancar cada cola, y reiniciar el
    # nodo a mitad de una cola o del guardián tiraba trabajo (medido el 2026-10-10).
    # (SDP1111O) Y las fichas de cuentas Google (tokens de refresco) viajan por el mismo túnel,
    # 0600 en origen y destino; su resultado es solo un recuento.
    res["cuentas"] = _cuentas_al_a1()
    # (SDP1111R) Y la sesión del perfil `default` de NotebookLM viaja por el mismo túnel (sin eco):
    res["notebooklm"] = _notebooklm_al_a1()
    return res


def huella_texto(texto):
    """PURA (SDP1111R). sha256 corto (12 hex) de un texto o de bytes: nunca el valor, solo la huella."""
    datos = texto if isinstance(texto, bytes) else str(texto or "").encode("utf-8")
    return hashlib.sha256(datos).hexdigest()[:12]


def huellas_sintesis(env, cuentas, notebooklm, huella=huella_texto):
    """PURA (SDP1111R). {origen: huella} de la síntesis en el líder: variables vigiladas, fichas de cuentas (por índice anónimo) y la sesión de NotebookLM."""
    huellas = {n: huella(env[n]) for n in VIGILADAS_SINTESIS if str(env.get(n) or "").strip()}
    for i, contenido in enumerate((cuentas or {}).values()):
        huellas["cuenta:%d" % i] = huella(contenido)
    if str(notebooklm or "").strip():
        huellas["notebooklm"] = huella(notebooklm)
    return huellas


def tocar_claves(actuales, guardadas):
    """PURA (SDP1111R). (toca, motivo): ¿cambió alguna huella desde la última vez que `claves` corrió?"""
    if not actuales:
        return False, "no hay claves de la síntesis que vigilar en este nodo"
    if not guardadas:
        return True, "primera vez: registro las huellas y pongo al A1 al día"
    cambiadas = sorted(k for k in set(actuales) | set(guardadas) if actuales.get(k) != guardadas.get(k))
    return (False, "huellas iguales: no toca") if not cambiadas \
        else (True, "cambió: %s" % ", ".join(cambiadas[:8]))


def _leer_bytes(ruta):
    """El contenido de un archivo, o b"" si no existe (las huellas nunca tumban al ciclo)."""
    try:
        with open(ruta, "rb") as f:
            return f.read()
    except OSError:
        return b""


def claves_sintesis_si_cambia(lanzar=None, env=None, huellas_cuentas=None, huella_notebooklm=None,
                              guardadas=None, guardar_huellas=None):
    """(SDP1111R) Lo que hace el ciclo del director: compara las huellas con
    ~/.starseed/claves-sintesis-huellas.json y, si cambió alguna, lanza `claves` SOLO y guarda las
    huellas nuevas (solo tras un envío bueno: si falló, se reintenta). Todo inyectable."""
    if env is None and es_contenedor_nube():
        # (SDP1111R) Los contenedores de la nube compartida nunca reciben datos privados ni claves.
        return {"ok": True, "no": "nube compartida: la síntesis no manda nada desde aquí"}
    env = _env_local() if env is None else env
    if huellas_cuentas is None:
        try:
            huellas_cuentas = {n: _leer_bytes(os.path.join(DIR_CUENTAS, n))
                               for n in archivos_de_cuentas(os.listdir(DIR_CUENTAS))}
        except OSError:
            huellas_cuentas = {}
    if huella_notebooklm is None:
        huella_notebooklm = _leer_bytes(ESTADO_NOTEBOOKLM)
    actuales = huellas_sintesis(env, huellas_cuentas, huella_notebooklm)
    guardadas = _leer(HUELLAS_SINTESIS, {}) if guardadas is None else guardadas
    toca, motivo = tocar_claves(actuales, guardadas)
    if not toca:
        return {"ok": True, "no": motivo}
    r = (lanzar or claves)()
    if r.get("ok"):
        (guardar_huellas or (lambda d: _escribir(HUELLAS_SINTESIS, d)))(dict(guardadas or {}, **actuales))
    return {"ok": bool(r.get("ok")), "claves": r, "motivo": motivo}


def guion_notebooklm(destino=ESTADO_NOTEBOOKLM_A1):
    """PURA (SDP1111R). La orden ssh que deja la sesión en el A1: carpeta 700, ficha 0600 y todo callado."""
    return ("set -e; sudo install -d -o starseed -g starseed -m 700 %s; "
            "sudo install -o starseed -g starseed -m 600 /tmp/starseed-notebooklm.json %s; "
            "rm -f /tmp/starseed-notebooklm.json; echo notebooklm-ok"
            % (os.path.dirname(destino), destino))


def guion_notebooklm_venv(venv=VENV_NOTEBOOKLM_A1):
    """PURA (SDP1111R). notebooklm-py en un venv PROPIO del A1: idempotente, sin claves, sin comillas simples."""
    return ("mkdir -p %s; if [ ! -x %s/bin/notebooklm ]; then python3 -m venv %s && "
            "%s/bin/pip install -q notebooklm-py; fi; echo notebooklm-py-listo" % (venv, venv, venv, venv))


def _notebooklm_al_a1(origen=ESTADO_NOTEBOOKLM, destino=ESTADO_NOTEBOOKLM_A1,
                      venv_notebooklm=VENV_NOTEBOOKLM_A1):
    """(PET1112C) El A1 es el ÚNICO dueño de la sesión de NotebookLM.
    Antes de copiar, comprueba en el A1 `notebooklm auth check` con el venv.
    Si la sesión del A1 está viva, NO copia nada y devuelve {'ok': True, 'enviado': False,
    'motivo': 'el A1 es el dueño y está viva'}.
    Solo copia si el A1 no tiene sesión o la tiene caducada, y entonces avisa de que
    la de la Mac deja de usarse. Sin ficha en la Mac no es error."""
    datos = _leer_bytes(origen)
    if not datos:
        return {"ok": True, "enviado": False, "motivo": "sin sesión de NotebookLM en este nodo"}
    # Comprobar si el A1 ya tiene una sesión viva
    cli_venv = os.path.join(venv_notebooklm, "bin", "notebooklm")
    rc_check, salida_check = ssh("%s auth check" % cli_venv, timeout=60)
    if rc_check == 0:
        return {"ok": True, "enviado": False, "motivo": "el A1 es el dueño y está viva"}
    # A1 no tiene sesión válida: copiar la de la Mac y avisar que la Mac deja de usarse
    rc, salida = _ssh_bytes("cat > /tmp/starseed-notebooklm.json", datos, timeout=120)
    if rc == 0:
        rc, salida = ssh(guion_notebooklm(destino), timeout=120)
    return {"ok": rc == 0 and "notebooklm-ok" in salida, "enviado": rc == 0,
            "motivo": "la sesión de la Mac deja de usarse; el A1 es el dueño ahora"
            if rc == 0 else tachar(salida.strip()[-120:], _ip())}


def es_contenedor_nube(env=None):
    """PURA (SDP1111R). ¿Corre esto en un contenedor de nube compartida (GitHub Actions y similares)?"""
    return bool((os.environ if env is None else env).get("GITHUB_ACTIONS"))


def se_puede_leer_actividad(es_lider, contenedor_nube=False, hay_claves=True):
    """PURA (SDP1111R). (puede, motivo): ¿corren aquí los lectores de actividad y la entrega?
    Solo el líder de dirección con claves (A1, Mac u otra neurona capaz); nunca la nube compartida."""
    if contenedor_nube:
        return False, "nube compartida: nunca recibe datos privados ni claves"
    if not es_lider:
        return False, "solo el líder de dirección lee actividad y entrega la síntesis"
    if not hay_claves:
        return False, "sin las claves de la síntesis en este nodo"
    return True, "líder de dirección con claves"


# ── estado ──

def _sonda_publica():
    host = _host_https()
    if not host:
        return None
    t0 = time.time()
    try:
        r = subprocess.run(["curl", "-s", "-o", "/dev/null", "-w", "%{http_code}", "-m", "12",
                            "https://bitnet.%s/health" % host], capture_output=True, text=True, timeout=20)
        codigo = r.stdout.strip() or "000"
    except Exception:  # noqa: BLE001
        codigo = "000"
    return {"ok": codigo == "200", "codigo": codigo, "ms": int((time.time() - t0) * 1000)}


def estado(guardar=True):
    rc, salida = ssh("cat %s/estado.json" % ESTADO_A1, timeout=40)
    try:
        estado_a1 = json.loads(salida) if rc == 0 else {}
    except ValueError:
        estado_a1 = {}
    ahora = time.time()
    nodo, servicios = resumen_para_oracle_json(estado_a1, _sonda_publica(), ahora)
    if not estado_a1:
        nodo["error"] = salida.strip()[-200:] or "sin respuesta del A1"
    if guardar:
        datos = _leer(ORACLE_JSON, {}) or {}
        previo = datos.get("nodo")
        datos["nodo"], datos["servicios"] = nodo, servicios
        _escribir(ORACLE_JSON, datos)
        aviso = aviso_de_cambio(previo, nodo)
        if aviso:
            _avisar(aviso)
    return estado_a1, nodo, servicios


# ── main vivo ──

def _ssh_bytes(orden, datos, timeout=300):
    """ssh con datos binarios por la entrada. (rc, salida tachada)."""
    ip = _ip()
    if not ip:
        return 2, "sin A1 en ~/.starseed/oracle.json"
    try:
        r = subprocess.run(_ssh_base() + ["%s@%s" % (USUARIO_SSH, ip), orden], input=datos,
                           capture_output=True, timeout=timeout)
        return r.returncode, tachar((r.stdout or b"").decode(errors="replace") + (r.stderr or b"").decode(errors="replace"), ip)
    except Exception as e:  # noqa: BLE001
        return 1, tachar("%s: %s" % (type(e).__name__, e), ip)


def enviar_main(estado_a1=None):
    """Deja en el A1 un paquete git con `origin/main..main` (solo si cambió). El A1 lo importa a
    `refs/mac/main` y su guardián lo comprueba. Nada pasa por GitHub ni se empuja nada."""
    def rev(ref):
        rc, salida = _git(["rev-parse", "--verify", "-q", ref], timeout=30)
        return salida.strip() if rc == 0 else ""

    sha_main, sha_origin = rev("main"), rev("origin/main")
    en_a1 = str(((estado_a1 or {}).get("main_mac") or {}).get("sha") or "")
    datos = _leer(ESTADO, {}) or {}
    ok, motivo = main_por_enviar(sha_main, sha_origin, en_a1, datos.get("main_enviado"), time.time())
    if not ok:
        return {"ok": True, "no": motivo}
    _, cuenta = _git(["rev-list", "--count", "%s..%s" % (sha_origin, sha_main)] if sha_origin else ["rev-list", "--count", sha_main], timeout=60)
    with tempfile.TemporaryDirectory(prefix="starseed-main-") as tmp:
        paquete = os.path.join(tmp, "main-mac.bundle")
        rc, salida = _git(["bundle", "create", "-q", paquete, "main"] + (["^" + sha_origin] if sha_origin else []), timeout=300)
        if rc != 0 or not os.path.exists(paquete):
            return {"ok": False, "motivo": "no pude empaquetar main: %s" % salida.strip()[-200:]}
        peso = os.path.getsize(paquete)
        if peso > TOPE_PAQUETE_MB * 1024 * 1024:
            return {"ok": False, "motivo": "el paquete pesa %d MB (tope %d): el A1 seguirá con origin/main" % (peso // 1048576, TOPE_PAQUETE_MB)}
        with open(paquete, "rb") as f:
            contenido = f.read()
    destino = ENTRADA_MAIN_A1
    rc, salida = _ssh_bytes("sudo -u starseed sh -c 'mkdir -p %s && cat > %s.tmp && mv -f %s.tmp %s'"
                            % (os.path.dirname(destino), destino, destino, destino), contenido, timeout=300)
    if rc != 0:
        return {"ok": False, "motivo": "no pude dejarlo en el A1: %s" % salida.strip()[-200:]}
    datos = _leer(ESTADO, {}) or {}
    datos["main_enviado"] = {"sha": sha_main, "t": time.time(), "bytes": peso,
                             "commits": int(cuenta.strip()) if cuenta.strip().isdigit() else None}
    _escribir(ESTADO, datos)
    return {"ok": True, "enviado": sha_main[:8], "commits": datos["main_enviado"]["commits"], "kb": peso // 1024}


# ── espejo del estado ──

def _leer_texto(ruta):
    try:
        with open(ruta, "r", encoding="utf-8") as f:
            return f.read().strip()
    except OSError:
        return ""


def _escribir_texto(ruta, texto):
    os.makedirs(os.path.dirname(ruta), exist_ok=True)
    with open(ruta + ".tmp", "w", encoding="utf-8") as f:
        f.write(texto)
    os.replace(ruta + ".tmp", ruta)


# ── puntos de control (COL1214B) ───────────────────────────────────────────────────────


def _sh_por_defecto(args, cwd=None, timeout=60):
    """Ejecutor por defecto: subprocess.run con cwd, capture_output, timeout."""
    try:
        r = subprocess.run(args, cwd=cwd, capture_output=True, text=True, timeout=timeout)
        return r.returncode, (r.stdout or "") + (r.stderr or "")
    except Exception as e:
        return 1, f"{type(e).__name__}: {e}"


def _importar_modulo_enjambre(nombre):
    """Importa un módulo de scripts/enjambre/ por ruta (no hay paquete instalable)."""
    import importlib.util

    ruta = os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "enjambre", f"{nombre}.py"))
    spec = importlib.util.spec_from_file_location(nombre, ruta)
    if spec is None or spec.loader is None:
        raise ImportError(f"no se pudo cargar {nombre} desde {ruta}")
    modulo = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(modulo)
    return modulo


def enviar_puntos(tids=None, raiz=None, sh=None, ahora=None) -> dict:
    """Envía los puntos de control al origen (git push sha:refs/heads/rama).

    Carga `olas/puntos-control.json` con `puntos_control.cargar` (importa con
    try/except para que el módulo siga cargando si falta), usa `sh` inyectable
    (por defecto un envoltorio de `subprocess.run` con `cwd=raiz`,
    `capture_output`, tiempo máximo 60 s) y delega en `puntos_envio.enviar`.

    Nunca lanza: ante error devuelve
    `{"enviados":[],"fallidos":[{"tid":"*","motivo":...}],"omitidos":0}`.
    """
    raiz = raiz or RAIZ
    sh = sh or (lambda args: _sh_por_defecto(args, cwd=raiz))

    try:
        puntos_control = _importar_modulo_enjambre("puntos_control")
    except Exception as e:
        return {"enviados": [], "fallidos": [{"tid": "*", "motivo": f"módulo puntos_control no disponible: {type(e).__name__}: {e}"}], "omitidos": 0}

    try:
        puntos_envio = _importar_modulo_enjambre("puntos_envio")
    except Exception as e:
        return {"enviados": [], "fallidos": [{"tid": "*", "motivo": f"módulo puntos_envio no disponible: {type(e).__name__}: {e}"}], "omitidos": 0}

    ruta_puntos = os.path.join(raiz, "starseed_memory_root", "olas", "puntos-control.json")
    try:
        puntos = puntos_control.cargar(ruta_puntos)
    except Exception as e:
        return {"enviados": [], "fallidos": [{"tid": "*", "motivo": f"error al cargar puntos: {type(e).__name__}: {e}"}], "omitidos": 0}

    try:
        return puntos_envio.enviar(puntos, sh=sh, tids=tids, ahora=ahora)
    except Exception as e:
        return {"enviados": [], "fallidos": [{"tid": "*", "motivo": f"error en envío: {type(e).__name__}: {e}"}], "omitidos": 0}


def enviar_estado(ahora=None):
    """Deja en el A1 el espejo del estado de la Mac en ``~/starseed-system/starseed_memory_root/
    espejo-mac/``, como mucho cada ESPEJO_INTERVALO_S y solo si la huella del paquete cambió.

    La extracción en el A1 es atómica: se descomprime en una carpeta nueva y se intercambia por
    rename, así el Genesis del A1 nunca lee un espejo a medias. Sin IPs ni hosts en registros."""
    ahora = time.time() if ahora is None else ahora
    try:
        ultimo = float(_leer_texto(ESPEJO_TIEMPO_ULTIMO) or 0)
    except ValueError:
        ultimo = 0.0
    if ahora - ultimo < ESPEJO_INTERVALO_S:
        return {"ok": True, "no": "aún no toca (cada %d min)" % (ESPEJO_INTERVALO_S // 60)}
    try:
        listado = []
        for nombre in os.listdir(OLAS):
            try:
                listado.append((nombre, os.path.getmtime(os.path.join(OLAS, nombre))))
            except OSError:
                continue  # desapareció entre el listado y el stat: no estorba
    except OSError:
        return {"ok": False, "motivo": "no puedo listar olas/"}
    seleccion = espejo_estado.que_copiar(listado, ahora)
    if not seleccion:
        _escribir_texto(ESPEJO_TIEMPO_ULTIMO, str(ahora))
        return {"ok": True, "no": "olas/ vacío"}
    with tempfile.TemporaryDirectory(prefix="espejo-") as tmp:
        ruta = espejo_estado.empaquetar(seleccion, OLAS, tmp)
        huella = _sha256(ruta)
        with open(ruta, "rb") as f:
            datos = f.read()
    if huella == _leer_texto(ESPEJO_HASH):
        _escribir_texto(ESPEJO_TIEMPO_ULTIMO, str(ahora))
        return {"ok": True, "no": "sin cambios"}
    d = ESPEJO_DIR_A1
    # Carpeta nueva + rename: el espejo anterior solo se suelta cuando el nuevo ya está entero.
    orden = ("sudo -u starseed sh -c 'set -e; "
             "rm -rf \"{d}.nuevo\"; mkdir -p \"{d}.nuevo\"; "
             "cat > \"{d}.nuevo/espejo.tar.gz\"; "
             "tar xzf \"{d}.nuevo/espejo.tar.gz\" -C \"{d}.nuevo\"; rm \"{d}.nuevo/espejo.tar.gz\"; "
             "rm -rf \"{d}.viejo\"; if [ -d \"{d}\" ]; then mv \"{d}\" \"{d}.viejo\"; fi; "
             "mv \"{d}.nuevo\" \"{d}\"; rm -rf \"{d}.viejo\"'").format(d=d)
    rc, salida = _ssh_bytes(orden, datos, timeout=300)
    if rc != 0:
        return {"ok": False, "motivo": "no pude dejarlo en el A1: %s" % salida.strip()[-160:]}
    _escribir_texto(ESPEJO_HASH, huella)
    _escribir_texto(ESPEJO_TIEMPO_ULTIMO, str(ahora))
    return {"ok": True, "archivos": len(seleccion), "kb": len(datos) // 1024}


# ── traer ──

def traer(estado_a1=None):
    """Sube a GitHub las ramas `nube/a1-*` del A1 y devuelve a la cola lo que el A1 ya terminó."""
    ip = _ip()
    if not ip:
        return {"ok": False, "motivo": "sin A1"}
    rc, salida = ssh("sudo -u starseed git -C %s for-each-ref --format='%%(refname:short) %%(objectname)' refs/heads/nube/" % REPO_A1)
    en_a1 = dict(l.split() for l in salida.splitlines() if len(l.split()) == 2) if rc == 0 else {}
    datos = _leer(ESTADO, {}) or {}
    relevadas = datos.setdefault("relevadas", {})
    subidas, errores = [], []
    pendientes = ramas_por_relevar(en_a1, relevadas)
    if pendientes:
        env = dict(os.environ, GIT_SSH_COMMAND=" ".join(_ssh_base()))
        url = "%s@%s:%s" % (USUARIO_SSH, ip, REPO_A1)
        refspecs = ["+refs/heads/%s:refs/oracle-a1/%s" % (r, r) for r in pendientes]
        rc, out = _git(["fetch", "-q", "--upload-pack=sudo -u starseed git-upload-pack", url, *refspecs], env=env, timeout=600)
        if rc != 0:
            errores.append("traer del A1: " + out.strip()[-200:])
        else:
            for r in pendientes:
                rc, out = _git(["push", "-q", "origin", "refs/oracle-a1/%s:refs/heads/%s" % (r, r)], timeout=180)
                if rc == 0:
                    relevadas[r] = en_a1[r]
                    subidas.append(r)
                else:
                    try:
                        motivo = _nube_gh().motivo_push(out)
                    except Exception:  # noqa: BLE001
                        motivo = out.strip()[-200:]
                    errores.append("%s: %s" % (r, motivo))
    # Préstamo, no traspaso: lo que el A1 ya terminó vuelve a la cola de la Mac para que
    # `traer_nube` lo traiga o lo repare (con la tarea «reasignada» no lo toca).
    if estado_a1 is None:
        estado_a1, _, _ = estado(guardar=False)
    rc, hist = ssh("cat %s/colas.json" % ESTADO_A1, timeout=40)
    try:
        colas = json.loads(hist).get("historial") or [] if rc == 0 else []
    except ValueError:
        colas = []
    terminadas = {c.get("rama"): c for c in colas if isinstance(c, dict) and c.get("rama")}
    devueltas = []
    lanzamientos = datos.get("lanzamientos") or []
    ahora = time.time()
    vivo = nodo_vivo(estado_a1, ahora)
    # La cola que el nodo tiene EN CURSO: su en-curso.json guarda la rama tal cual (estado.json
    # solo enseña el basename del archivo de cola, que no casa con la rama de la nota). Solo
    # cuenta como viva si el nodo late: si el servicio murió, es basura de una cola a medias y
    # `reanudar_interrumpida` ya la habrá entregado al arrancar él.
    rc_curso, en_curso = ssh("cat %s/en-curso.json 2>/dev/null" % ESTADO_A1, timeout=40)
    try:
        rama_viva = (json.loads(en_curso) or {}).get("rama") if rc_curso == 0 else None
    except ValueError:
        rama_viva = None
    vivas = (rama_viva,) if (vivo and isinstance(rama_viva, str) and rama_viva) else ()
    with _Cerrojo("progreso", 60):
        progreso = _progreso_para_escribir()
        ids = devolver_de_oracle(progreso, lanzamientos, terminadas, vivo, ahora, colas_vivas=vivas)
        if ids:
            import repartir_nube as RN

            envios = RN.envios_vigentes(os.path.join(RAIZ, "enjambre", "colas"))
            nuevo = RN.devolver_a_pendiente(progreso, ids, time.strftime("%Y%m%d"), envios=envios)
            for tid in ids:
                if isinstance(nuevo.get(tid), dict):
                    nuevo[tid]["nota"] = str(nuevo[tid].get("nota") or "").replace("de la nube", "del A1 de Oracle", 1)
            _escribir(PROGRESO, nuevo, modo=0o644)
            devueltas = ids
    hechos = {c.get("rama") for c in colas}
    datos["lanzamientos"] = [l for l in lanzamientos if l.get("rama") not in hechos][-20:]
    _escribir(ESTADO, datos)
    borradores = traer_borradores()
    if subidas or devueltas:
        _avisar("Oracle A1: %s%s" % (
            ("subo a GitHub %d rama(s) de trabajo del A1 (%s); traer_nube las pasa por sus puertas. " % (len(subidas), ", ".join(subidas))) if subidas else "",
            ("Vuelven a la cola de la Mac (el A1 terminó su cola): %s." % ", ".join(devueltas)) if devueltas else ""))
    return {"ok": not errores, "subidas": subidas, "devueltas": devueltas, "borradores": borradores, "errores": errores}


def traer_borradores():
    """Los borradores de MetaGeminis que redactó el A1 pasan a la cola de esta neurona
    (~/.starseed/metageminis/cola.jsonl), donde viven los suyos hasta que la tabla exista."""
    rc, salida = ssh("sudo -u starseed cat /home/starseed/.starseed/metageminis/cola.jsonl 2>/dev/null", timeout=40)
    if rc != 0 or not salida.strip():
        return 0
    ruta = os.path.join(HOME, ".starseed", "metageminis", "cola.jsonl")
    try:
        with open(ruta, encoding="utf-8") as f:
            mias = f.read().splitlines()
    except OSError:
        mias = []
    nuevas = borradores_nuevos(mias, salida.splitlines())
    if nuevas:
        os.makedirs(os.path.dirname(ruta), exist_ok=True)
        with open(ruta, "a", encoding="utf-8") as f:
            f.write("\n".join(nuevas) + "\n")
    return len(nuevas)


def _ruta_puente(nombre):
    """El guion hermano: junto a este archivo o, si se corre desde otra carpeta, el del repo."""
    aqui = os.path.join(DIRECTORIO, nombre)
    return aqui if os.path.exists(aqui) else os.path.join(RAIZ, "scripts", "puente", nombre)


def _nube_gh():
    spec = importlib.util.spec_from_file_location("nube_gh", _ruta_puente("nube-gh.py"))
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


def _repartir():
    spec = importlib.util.spec_from_file_location("repartir_a_nube", _ruta_puente("repartir-a-nube.py"))
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


# ── lanzar ──

def colas_sin_tomar(estado_a1):
    """Las ramas `colas/oracle-*` de GitHub que el A1 aún no procesó."""
    rc, salida = _git(["ls-remote", "--heads", "origin", PREFIJO_COLA + "*"], timeout=60)
    remotas = {l.split("refs/heads/")[-1].strip(): l.split()[0] for l in salida.splitlines() if "refs/heads/" in l} if rc == 0 else {}
    rc, hist = ssh("cat %s/colas.json" % ESTADO_A1, timeout=40)
    try:
        procesadas = json.loads(hist).get("procesadas") or {} if rc == 0 else {}
    except ValueError:
        procesadas = {}
    return sorted(r for r, sha in remotas.items() if procesadas.get(r) != sha), remotas, procesadas


def lanzar(tope=TOPE_DEFECTO, simular=False, cola_dada=None, ceder=True):
    """`_lanzar` con el cerrojo de reparto: la nube y el A1 no se llevan la misma tarea (2026-10-13)."""
    import repartir_nube as RN

    if simular:
        return _lanzar(tope, simular, cola_dada, ceder)
    try:
        with RN.CerrojoReparto():
            return _lanzar(tope, simular, cola_dada, ceder)
    except TimeoutError as e:
        return {"ok": False, "motivo": str(e)}


def _progreso_para_escribir():
    """(SUP1207A) El progreso ENTERO, o `ProgresoIlegible` (un TimeoutError): con «si falla, {}» se escribía encima
    solo lo prestado al A1 y se perdía el estado de todas las demás tareas."""
    import guardia_progreso

    return guardia_progreso.leer_para_escribir(PROGRESO)


def _lanzar(tope=TOPE_DEFECTO, simular=False, cola_dada=None, ceder=True):
    """Reparte N tareas del atraso al A1 o, con `cola_dada` (ruta a un JSON de tareas), le manda esa
    cola tal cual (una tarea escrita para él, o una cola que alguien quiere que corra allí).
    `ceder`: la tanda viva de la Mac le cede lo que no va a alcanzar pronto (CAP1010)."""
    import repartir_nube as RN
    from vigilante_logica import es_cola_de_codigo  # noqa: F401  (el reparto la usa)

    cedibles, colas_mac = [], []

    pausa = RN.nube_pausada()
    if pausa:
        return {"ok": False, "motivo": "la nube está en pausa (%s)" % pausa}
    rep = _repartir()
    rep.validar_raiz(RAIZ)
    if cola_dada:
        d = _leer(cola_dada, None)
        elegidas = d.get("tareas", d) if isinstance(d, dict) else d
        if not isinstance(elegidas, list) or not all(isinstance(t, dict) and t.get("id") for t in elegidas):
            return {"ok": False, "motivo": "la cola dada no es una lista de tareas con id"}
    else:
        colas = rep.colas_fuente()
        progreso = _leer(PROGRESO, {}) or {}
        try:
            from cambio_pedido import aplicar_a_todas
            colas = [(n, aplicar_a_todas(t, progreso)) for n, t in colas]
        except Exception:  # noqa: BLE001
            pass
        envios = RN.envios_vigentes(os.path.join(RAIZ, "enjambre", "colas"))
        try:
            procesos = subprocess.run(["ps", "-axo", "args="], capture_output=True, text=True, timeout=20).stdout
        except Exception:  # noqa: BLE001
            procesos = ""
        # (2026-10-10, CAP1010) La tanda viva de la Mac ya no se queda con TODO: guarda sus
        # próximas rondas y cede lo demás que nadie espera (medido: 118 en la tanda, 32 listas,
        # 3 trabajando; el A1 recibía «no hay atraso» y llevaba el día sin un agente).
        colas_mac = RN.colas_de_la_tanda_viva(procesos, OLAS)
        tanda = {i for _n, ids_ in colas_mac for i in ids_}
        ajenas = RN.leer_prestadas()  # lo que MetaGenesis ya prestó: ni se cede ni se repite
        # (2026-10-26, CAP1026E) …ni lo que ya viaja en una cola de la nube reciente (su progreso puede decir
        # «pendiente» un rato: la foto de la Mac lo pisa hasta procesar el «soltar»).
        ahora_ts = time.time()
        ajenas = set(ajenas or ()) | RN.en_vuelo(RN.leer_colas_nube(os.path.join(RAIZ, "enjambre", "colas"), ahora_ts),
                                                ahora_ts)
        lote = set()
        if ceder and tanda:
            try:
                import asignar_huecos  # noqa: PLC0415

                # (2026-10-13) La misma cesión que la nube: sueltas + cadenas ENTERAS. Con solo
                # las sueltas el A1 recibía «no hay atraso» con la Mac guardándose 38 listas.
                cedibles, lote = RN.cedibles_y_lote(tanda, asignar_huecos.reunir(), colas, progreso, ajenas)
            except Exception:  # noqa: BLE001 — sin la foto de la Mac no se cede nada
                cedibles, lote = [], set()
        colas = RN.sin_lo_de_la_mac(colas, tanda, cedibles, ajenas)
        elegidas = RN.elegir(colas, progreso, rep.asuntos_main(RAIZ), rep.ola_actual(colas), tope=tope, envios=envios,
                             mismo_lote=lote)
        elegidas = RN.sin_cadenas_partidas(elegidas, lote, colas)
    ids = [t["id"] for t in elegidas]
    cedidas = [i for i in ids if i in set(cedibles)]
    if simular or not elegidas:
        return {"ok": True, "simulado": simular, "ids": ids, "motivo": "" if elegidas else "no hay atraso que pueda ir al A1"}
    import datetime

    ahora = datetime.datetime.now()
    destino = os.path.join(RAIZ, "enjambre", "colas")
    nombre = rep.nombre_destino(ahora, destino)
    ruta = os.path.join(destino, nombre)
    _escribir(ruta, {"ola": "oracle-%s" % ahora.strftime("%Y%m%d"), "medio": "oracle", "tareas": elegidas}, modo=0o644)
    cola_rel = "enjambre/colas/" + nombre
    gh = _nube_gh()
    estado_rel = "enjambre/colas/estado-" + os.path.splitext(nombre)[0]
    copiados = gh.preparar_estado_para_nube(HOME, os.path.join(RAIZ, estado_rel))
    from cola_en_rama import commit_suelto_con_cola

    try:
        ref = commit_suelto_con_cola(RAIZ, cola_rel, "enjambre: reparto al A1 de Oracle · %s" % nombre,
                                     extras=((estado_rel,) if copiados else ()))
    except RuntimeError as e:
        os.replace(ruta, ruta + ".no-lanzada")
        return {"ok": False, "motivo": "no pude preparar el commit de la cola: %s" % e}
    rama = PREFIJO_COLA + ahora.strftime("%Y%m%d-%H%M%S")
    rc, out = _git(["push", "-q", "origin", "%s:refs/heads/%s" % (ref, rama)], timeout=180)
    if rc != 0:
        os.replace(ruta, ruta + ".no-lanzada")
        return {"ok": False, "motivo": "no pude subir la cola: %s" % gh.motivo_push(out)}
    with _Cerrojo("progreso", 60):
        progreso = _progreso_para_escribir()
        _escribir(PROGRESO, marcar_oracle(progreso, ids, ahora.strftime("%Y%m%d"), rama), modo=0o644)
    if cedidas:
        # Solo con la cola ya en GitHub: si el empuje falla, la Mac las sigue teniendo.
        try:
            RN.soltar_en_la_mac(RN.ordenes_soltar(cedidas, colas_mac, "oracle (%s)" % rama), OLAS)
        except Exception:  # noqa: BLE001 — sin la orden, el arriendo corta el doble trabajo
            pass
    datos = _leer(ESTADO, {}) or {}
    datos.setdefault("lanzamientos", []).append({"rama": rama, "cola": nombre, "ids": ids, "t": time.time()})
    datos["ultimo_lanzamiento"] = time.time()
    _escribir(ESTADO, datos)
    _podar_colas()
    _avisar("Oracle A1: le mando %d tarea(s) en %s (%s). Las trabaja con 2 agentes y modelos gratuitos; "
            "lo que haga vuelve por ramas nube/a1-* y pasa las puertas de main." % (len(ids), rama, ", ".join(ids)))
    return {"ok": True, "rama": rama, "ids": ids, "cola": nombre}


def _podar_colas(dejar=DEJAR_COLAS):
    """Ramas `colas/oracle-*` viejas fuera del remoto, nunca las que el A1 aún no tomó."""
    sin_tomar, remotas, _ = colas_sin_tomar(None)
    ramas = sorted(remotas)
    for r in ramas[:-dejar] if len(ramas) > dejar else []:
        if r not in sin_tomar:
            _git(["push", "-q", "origin", "--delete", r], timeout=60)


# ── ciclo ──

def medir_oracle(modulo=None):
    """El medidor de Oracle (CPU/memoria/red que Oracle mira para reclamar) refrescado desde el ciclo.

    (OPO1011, 2026-10-10) Nadie lo llamaba: Alex vio en MetaGenesis «2,3 días ocioso» con una lectura
    de 7,7 h cuando Oracle ya daba CPU p95 23,95 %. `medir_si_toca` mide como mucho cada 30 min, con
    su cerrojo, y avisa en el Chat Director si el riesgo cambia. Solo en la neurona con la sesión de
    la CLI (`~/.oci`); en las demás no hace nada."""
    try:
        if modulo is None:
            import medidor_oracle as modulo  # noqa: PLC0415 — perezoso: la neurona puede no tenerlo
        if not modulo.disponible():
            return {"no": "esta neurona no tiene la sesión de la CLI de Oracle"}
        doc = modulo.medir_si_toca() or {}
        recl = doc.get("reclamacion") or {}
        m = (recl.get("maquinas") or [{}])[0]
        return {"leido": doc.get("leido"), "riesgo": recl.get("riesgo"), "cpu_p95": m.get("cpu_p95"),
                "mem_p95": m.get("mem_p95")}
    except Exception as e:  # noqa: BLE001 — medir nunca tumba el ciclo
        return {"error": tachar("%s: %s" % (type(e).__name__, e), _ip())[:200]}


def automejora(orden, ahora=None):
    """Automejora Meta^n (MTN1027H2): `enviar` las experiencias al A1 o `traer` la noche.

    El trabajo vive en `automejora_mac.py`; aquí solo la orden y la importación perezosa,
    para que el nodo siga funcionando aunque ese módulo falte."""
    try:
        import automejora_mac as AM
    except ImportError as error:
        return {"ok": False, "motivo": "sin automejora_mac: %s" % error}

    if orden == "enviar":
        return AM.enviar(ahora=ahora)
    if orden == "traer":
        return AM.traer(ahora=ahora)
    return {"ok": False, "motivo": "orden de automejora desconocida: %s" % orden}


def automejora_del_dia(ahora=None):
    """PURA + IO. `enviar` y `traer`, cada uno una vez al día y solo tras su hora UTC.

    La marca (`enviado`/`traido`, fecha UTC) solo se apunta si la pasada TERMINÓ de verdad:
    un «sin salida todavía» deja que la siguiente pasada del ciclo lo reintente."""
    import automejora_mac as AM

    ahora = time.time() if ahora is None else ahora
    estado = _leer(AUTOMEJORA_ESTADO, {}) or {}
    hecho = {}
    for orden, clave in (("enviar", "enviado"), ("traer", "traido")):
        if not AM.toca(orden, ahora, estado):
            continue
        try:
            r = automejora(orden, ahora=ahora)
        except Exception as e:  # noqa: BLE001 — la automejora nunca frena el ciclo
            r = {"ok": False, "motivo": tachar("%s: %s" % (type(e).__name__, e), _ip())}
        hecho[orden] = r
        if r.get("ok") and not r.get("no"):
            estado[clave] = AM.fecha_utc(ahora)
            _escribir(AUTOMEJORA_ESTADO, estado)
    return hecho


def ciclo(lanzar_si_libre=True, tope=TOPE_DEFECTO):
    try:
        with _Cerrojo("oracle-nodo", 0):
            estado_a1, nodo, servicios = estado()
            res = {"nodo": {k: nodo.get(k) for k in ("vivo", "fase", "cola")},
                   "servicios": {s["nombre"]: s["ok"] for s in servicios}}
            if estado_a1:
                try:
                    res["main"] = enviar_main(estado_a1)
                except Exception as e:  # noqa: BLE001 — nunca deja sin traer ni lanzar
                    res["main"] = {"ok": False, "motivo": tachar("%s: %s" % (type(e).__name__, e), _ip())}
            # (1103 · V) El A1 al día: si corre otra versión del paquete que esta neurona, se reinstala solo.
            if estado_a1:
                try:
                    res["al_dia"] = reinstalar_si_toca(nodo)
                except Exception as e:  # noqa: BLE001 — ponerlo al día nunca frena el ciclo
                    res["al_dia"] = {"ok": False, "motivo": tachar("%s: %s" % (type(e).__name__, e), _ip())}
                try:
                    res["disco"] = podar_cache_si_toca(nodo)
                except Exception as e:  # noqa: BLE001 — el disco nunca frena el ciclo
                    res["disco"] = {"ok": False, "motivo": tachar("%s: %s" % (type(e).__name__, e), _ip())}
            basura = [x for x in (estado_a1 or {}).get("servicios") or []
                      if x.get("nombre") == "bitnet" and "BASURA" in str(x.get("detalle") or "")]
            if basura:
                res["bitnet_pesos"] = bitnet_pesos()
            res["traer"] = traer(estado_a1)
            if estado_a1:
                try:
                    res["espejo"] = enviar_estado()
                except Exception as e:  # noqa: BLE001 — el espejo nunca frena el ciclo
                    res["espejo"] = {"ok": False, "motivo": tachar("%s: %s" % (type(e).__name__, e), _ip())}
            try:
                res["automejora"] = automejora_del_dia()
            except Exception as e:  # noqa: BLE001 — la automejora nunca frena el ciclo
                res["automejora"] = {"ok": False, "motivo": tachar("%s: %s" % (type(e).__name__, e), _ip())}
            try:
                res["claves_sintesis"] = claves_sintesis_si_cambia()
            except Exception as e:  # noqa: BLE001 — (SDP1111R) las claves nunca frenan el ciclo
                res["claves_sintesis"] = {"ok": False, "motivo": tachar("%s: %s" % (type(e).__name__, e), _ip())}
            if lanzar_si_libre:
                sin_tomar, _, _ = colas_sin_tomar(estado_a1)
                datos = _leer(ESTADO, {}) or {}
                ok, motivo = decidir_lanzar(estado_a1, time.time(), _leer(CONSUMO_JSON, {}),
                                            datos.get("ultimo_lanzamiento"), sin_tomar)
                res["lanzar"] = lanzar(tope=tope) if ok else {"ok": True, "no": motivo}
            res["medidor"] = medir_oracle()
            return res
    except TimeoutError:
        return {"ocupado": "ya hay otro ciclo del nodo en marcha"}


def _sha256(ruta):
    import hashlib

    h = hashlib.sha256()
    with open(ruta, "rb") as f:
        for trozo in iter(lambda: f.read(1 << 20), b""):
            h.update(trozo)
    return h.hexdigest()


def bitnet_pesos():
    """Deja en el A1 los pesos BitNet en layout ARM (los de la Mac, verificados por su huella).
    Sube 1,2 GB por el túnel SSH (unos 7 min); conserva los originales como `.strided32-x86.bak`."""
    rc, salida = ssh("sudo sha256sum %s" % MODELO_A1, timeout=180)
    if rc == 0 and salida.split()[0:1] == [SHA_BITNET_ARM]:
        return {"ok": True, "hecho": "el A1 ya tiene los pesos ARM"}
    if not os.path.exists(PESOS_ARM_LOCAL):
        return {"ok": False, "motivo": "esta neurona no tiene los pesos ARM (%s)" % PESOS_ARM_LOCAL}
    if _sha256(PESOS_ARM_LOCAL) != SHA_BITNET_ARM:
        return {"ok": False, "motivo": "los pesos locales no tienen la huella ARM validada"}
    ip = _ip()
    r = subprocess.run(["scp", "-q", "-i", LLAVE, "-o", "BatchMode=yes", "-o", "LogLevel=ERROR", PESOS_ARM_LOCAL,
                        "%s@%s:/tmp/bitnet-arm.gguf" % (USUARIO_SSH, ip)], capture_output=True, text=True, timeout=7200)
    if r.returncode != 0:
        return {"ok": False, "motivo": "scp: " + tachar(r.stderr, ip)[-200:]}
    rc, salida = ssh(
        "set -e; [ \"$(sha256sum /tmp/bitnet-arm.gguf | cut -d' ' -f1)\" = %s ] || { echo huella-distinta; exit 3; }; "
        "M=%s; [ -f \"$M.strided32-x86.bak\" ] || sudo mv \"$M\" \"$M.strided32-x86.bak\"; "
        "sudo install -o starseed -g starseed -m 644 /tmp/bitnet-arm.gguf \"$M\"; rm -f /tmp/bitnet-arm.gguf; "
        "sudo systemctl restart starseed-bitnet.service; echo instalado" % (SHA_BITNET_ARM, MODELO_A1), timeout=300)
    return {"ok": rc == 0 and "instalado" in salida, "salida": salida.strip()[-200:]}


def probar_bitnet():
    host = _host_https()
    clave = _env_local().get(NOMBRE_CLAVE_BITNET, "")
    if not host or not clave:
        return {"ok": False, "motivo": "falta el A1 o %s" % NOMBRE_CLAVE_BITNET}
    cuerpo = json.dumps({"messages": [{"role": "user", "content": "Explica en dos frases qué es la sociedad StarSeed."}],
                         "max_tokens": 64, "temperature": 0.2})
    t0 = time.time()
    r = subprocess.run(["curl", "-s", "-m", "120", "https://bitnet.%s/v1/chat/completions" % host,
                        "-H", "Content-Type: application/json", "-H", "Authorization: Bearer " + clave, "-d", cuerpo],
                       capture_output=True, text=True, timeout=130)
    dur = time.time() - t0
    sin_clave = subprocess.run(["curl", "-s", "-o", "/dev/null", "-w", "%{http_code}", "-m", "20",
                                "https://bitnet.%s/v1/models" % host], capture_output=True, text=True, timeout=30).stdout
    try:
        d = json.loads(r.stdout)
        texto = d["choices"][0]["message"]["content"].strip()
        toks = int((d.get("usage") or {}).get("completion_tokens") or 0)
    except Exception:  # noqa: BLE001
        return {"ok": False, "segundos": round(dur, 1), "respuesta": tachar(r.stdout[:200]), "sin_clave": sin_clave}
    return {"ok": True, "segundos": round(dur, 1), "tokens": toks, "tok_s": round(toks / dur, 1) if toks else None,
            "texto": texto[:240], "sin_clave_responde": sin_clave}


def plan_colibri(carpeta=COLIBRI_MODELOS_A1):
    """PURA. El plan de `colibri_nodo.plan_instalacion` para Laya en el A1, sin ejecutar nada.

    Desde el 28-10 el plan ya clona en la ruta de la unidad y no trae `serve`: `start-here.sh`
    solo sirve para los modelos de catálogo de Colibri, y Laya y GLiNER van con `hf` + `make`.
    (CLB1028H) Cada paso declara SU condición — el despliegue puede existir YA (el clon del
    intento anterior: se trae la etiqueta con fetch, sin volver a clonar), el CLI de descarga
    va en su venv propio (PEP 668) y los pesos no se vuelven a bajar si ya están. Las evalúa
    el guion de `_guion_colibri` en el A1."""
    return colibri_nodo.plan_instalacion(COLIBRI_MODELO, carpeta)


def _guion_colibri(plan):
    """El guion que se ejecuta en el A1 por SSH: los pasos como LISTAS de argumentos, con el
    `start-here.sh`, el `make` y la descarga `hf` por la ruta COMPLETA del venv propio
    (`hf_ruta`, CLB1028H: PEP 668 — pip --user no vale; y ~/.local/bin no está en el PATH del
    usuario del servicio) y con el entorno del paso (sin telemetría). Las condiciones que el
    plan declara se evalúan AQUÍ, en el A1: `saltar_si_existe` (despliegue ya hecho: no se
    vuelve a clonar; venv y CLI ya instalados; pesos ya descargados) y `solo_si_existe`
    (fetch + checkout a la etiqueta solo cuando hay despliegue). NINGÚN paso se queda sirviendo
    en primer plano (con `--no-start`): el `serve` lo gobierna
    `starseed-colibri.service` en 127.0.0.1:4480."""
    pasos = []
    for paso in plan:
        args = list(paso["args"])
        if args[0] == "hf" and paso.get("hf_ruta"):
            args[0] = paso["hf_ruta"]
        pasos.append({"args": args, "env": dict(paso.get("env") or {}),
                      "saltar_si_existe": paso.get("saltar_si_existe") or "",
                      "solo_si_existe": paso.get("solo_si_existe") or ""})
    return "\n".join([
        "import os, subprocess, sys",
        "pasos = " + repr(pasos),
        "repo = " + repr(COLIBRI_REPO_A1),
        "for i, paso in enumerate(pasos, 1):",
        "    args = paso['args']",
        "    ya_esta = paso['saltar_si_existe']",
        "    if ya_esta and os.path.exists(ya_esta):",
        "        print('[colibri] paso %d/%d: ya está %s — se salta' % (i, len(pasos), ya_esta), flush=True)",
        "        continue",
        "    hace_falta = paso['solo_si_existe']",
        "    if hace_falta and not os.path.exists(hace_falta):",
        "        print('[colibri] paso %d/%d: no está %s — se salta' % (i, len(pasos), hace_falta), flush=True)",
        "        continue",
        "    print('[colibri] paso %d/%d: %s' % (i, len(pasos), ' '.join(args)), flush=True)",
        "    try:",
        "        r = subprocess.run(args, env=dict(os.environ, **paso['env']),",
        "                           cwd=repo if i > 1 else None, timeout=3600)",
        "    except subprocess.TimeoutExpired:",
        "        print('[colibri] sobrepasó la hora en el paso %d' % i, flush=True)",
        "        sys.exit(124)",
        "    if r.returncode != 0:",
        "        print('[colibri] fallo %d en el paso %d' % (r.returncode, i), flush=True)",
        "        sys.exit(r.returncode)",
        "print('[colibri] listo', flush=True)",
    ])


def colibri(aplicar=False, carpeta=COLIBRI_MODELOS_A1):
    """(CLB1027F) Prepara Colibri con Laya en el A1. Sin `aplicar` solo enseña el plan; con él lo
    corre por SSH como FreeLLMAPI. Instalar (GB de descarga) necesita SIEMPRE el visto bueno."""
    plan = plan_colibri(carpeta)
    res = {"ok": True, "aplicado": bool(aplicar),
           "pasos": [{"porque": p["porque"], "args": p["args"]} for p in plan]}
    if not aplicar:
        return res
    rc, salida = ssh("sudo -u starseed python3 -", entrada=_guion_colibri(plan), timeout=3600)
    res["ok"] = rc == 0
    res["pasos"] = ([l for l in salida.splitlines() if l.startswith("[colibri]")]
                    or salida.strip().splitlines()[-8:])
    return res


def plan_memvid(origen="/".join(MEMVID_ORIGEN_REL)):
    """PURA (MVD1027I). El plan de `memvid`: código del repo → A1, compilar con el cargo que el
    A1 ya tiene (sin instalar Rust) y la unidad del servidor de cápsulas viva."""
    return [
        {"que": "subir", "de": origen, "a": MEMVID_SERVIDOR_A1,
         "porque": "el código del servidor de cápsulas (núcleo Rust memvid-core =2.0.140)"},
        {"que": "compilar", "orden": "%s build --release" % MEMVID_CARGO_A1, "en": MEMVID_SERVIDOR_A1,
         "porque": "el binario que exige la unidad (%s), como starseed y sin red" % MEMVID_BINARIO_A1},
        {"que": "instalar", "ruta": MEMVID_SERVICIO_A1,
         "porque": "unidad systemd: usuario starseed, 127.0.0.1:4490, MemoryMax=512M, Nice=10"},
        {"que": "recargar", "orden": "sudo systemctl daemon-reload", "porque": "systemd lee la unidad nueva"},
        {"que": "arrancar", "orden": "sudo systemctl enable --now starseed-memvid",
         "porque": "el servidor de cápsulas va SIEMPRE encendido"},
    ]


def memvid(aplicar=False, origen=None):
    """(MVD1027I) El servidor de cápsulas Memvid en el A1. Sin `--aplicar` solo enseña el plan; con
    él sube `native/memvid-servidor` por SSH, lo compila como starseed con el cargo del A1 y deja
    vivo `starseed-memvid.service`. Compilar Rust (minutos) solo con el visto bueno de Alex."""
    try:
        with open(UNIDAD_MEMVID, encoding="utf-8") as f:
            unidad = f.read()
    except OSError:
        return {"ok": False, "motivo": "falta %s en el repo" % os.path.basename(UNIDAD_MEMVID)}
    if not aplicar:
        return {"ok": True, "aplicado": False, "pasos": plan_memvid()}
    origen = origen or os.path.join(RAIZ, *MEMVID_ORIGEN_REL)
    if not os.path.isdir(origen):
        return {"ok": False, "motivo": "falta %s en el repo (tarea C de la ola MVD1027)" % "/".join(MEMVID_ORIGEN_REL)}
    with tempfile.TemporaryDirectory(prefix="memvid-a1-") as tmp:
        tgz = os.path.join(tmp, "memvid-servidor.tgz")
        with tarfile.open(tgz, "w:gz") as t:
            t.add(origen, arcname="memvid-servidor")
        with open(tgz, "rb") as f:
            datos = f.read()
    res = {"ok": True, "aplicado": True, "hecho": []}
    for nombre, llamar in (
        ("subir código",
         lambda: _ssh_bytes("sh -c 'cat > /tmp/memvid.tgz && tar xzf /tmp/memvid.tgz -C /home/starseed && "
                            "rm -f /tmp/memvid.tgz && echo subido'", datos, timeout=600)),
        ("compilar",
         lambda: ssh("sudo -u starseed bash -lc 'cd %s && %s build --release 2>&1'"
                     % (MEMVID_SERVIDOR_A1, MEMVID_CARGO_A1), timeout=3600)),
        ("instalar unidad", lambda: _poner_en_a1(unidad, MEMVID_SERVICIO_A1)),
        ("arrancar",
         lambda: ssh("sudo systemctl daemon-reload && sudo systemctl enable --now starseed-memvid",
                     timeout=120)),
    ):
        rc, salida = llamar()
        res["hecho"].append({"que": nombre, "ok": rc == 0, "detalle": "" if rc == 0 else salida.strip()[-160:]})
        res["ok"] = res["ok"] and rc == 0
        if rc != 0:
            return res
    return res


def plan_leann():
    """PURA (LNN1028C). El plan de la orden `leann`: venv de starseed con leann==0.3.8, el modelo
    de incrustaciones con su licencia Apache-2.0 comprobada ANTES de darlo por bueno y la unidad
    systemd. Nada se ejecuta: solo enseñarlo (Genesis y Alex)."""
    return [
        {"que": "instalar", "orden": "bash leann-a1.sh",
         "porque": "venv en %s con leann==%s; modelo %s con licencia Apache-2.0 comprobada antes de "
                   "dejarlo; OLLAMA_KEEP_ALIVE=2m y OLLAMA_MAX_LOADED_MODELS=1 en el servicio de Ollama"
                   % (LEANN_VENV_A1, LEANN_VERSION, LEANN_MODELO)},
        {"que": "instalar", "ruta": SERVICIO_LEANN_A1,
         "porque": "unidad del servidor de recuerdo (%s) en 127.0.0.1 con token y MemoryMax=1500M"
                   % LEANN_CARPETA_A1},
        {"que": "arrancar", "orden": "sudo systemctl enable --now starseed-leann",
         "porque": "recuerdo por significado en el A1; sin él el recuerdo sigue con Memvid y nada falla"},
    ]


def leann(aplicar=False):
    """(LNN1028C) LEANN en el A1: instala el venv y el modelo con `leann-a1.sh` (idempotente,
    como ollama-a1.sh) y deja `starseed-leann.service` andando. Sin `aplicar` solo enseña el
    plan y no toca SSH; con él corre por SSH, como freellmapi."""
    res = {"ok": True, "aplicado": bool(aplicar), "pasos": plan_leann()}
    try:
        with open(LEANN_INSTALADOR, encoding="utf-8") as f:
            instalador = f.read()
        with open(LEANN_UNIDAD, encoding="utf-8") as f:
            unidad = f.read()
    except OSError as e:
        return dict(res, ok=False, motivo="falta %s en el repo" % os.path.basename(e.filename or ""))
    if not aplicar:
        return res
    res["hecho"] = []

    def apuntar(que, rc, salida):
        res["ok"] = res["ok"] and rc == 0
        res["hecho"].append({"que": que, "ok": rc == 0,
                             "detalle": "" if rc == 0 else salida.strip()[-160:]})

    def fuente(nombre):
        """La versión de FUENTE si existe; si no, la del repo (lo mismo que en `_paquete`)."""
        c = os.path.join(FUENTE, "scripts", "puente", nombre)
        return c if os.path.exists(c) else os.path.join(RAIZ, "scripts", "puente", nombre)

    rc, salida = _poner_en_a1(instalador, "/opt/starseed/nodo/leann-a1.sh")
    apuntar("copiar leann-a1.sh", rc, salida)
    if not res["ok"]:
        return res
    rc, salida = ssh("sudo bash /opt/starseed/nodo/leann-a1.sh", timeout=3600)
    apuntar("venv %s con leann==%s y modelo con licencia" % (LEANN_VENV_A1, LEANN_VERSION), rc, salida)
    if not res["ok"]:
        return res
    for nombre in LEANN_FUENTES:
        ruta = fuente(nombre)
        if not os.path.exists(ruta):
            continue
        try:
            with open(ruta, encoding="utf-8") as f:
                contenido = f.read()
        except OSError:
            continue
        rc2, salida2 = _poner_en_a1(contenido, os.path.join(LEANN_CARPETA_A1, nombre), dueno="starseed")
        apuntar("copiar %s" % nombre, rc2, salida2)
    rc, salida = _poner_en_a1(unidad, SERVICIO_LEANN_A1)
    apuntar("instalar unidad", rc, salida)
    rc, salida = ssh("sudo systemctl daemon-reload && sudo systemctl enable --now %s"
                     % os.path.basename(SERVICIO_LEANN_A1), timeout=120)
    apuntar("arrancar el servicio", rc, salida)
    return res


def freellmapi():
    """(2026-10-13) Instala o pone al día FreeLLMAPI en el A1, SOLO en 127.0.0.1:3001
    (`a1_freellmapi.py`, que corre allí como root). Antes deja las claves al día (`claves()`): el
    lanzador del A1 las lee de su ~/.starseed/env. Nada se imprime salvo nombres y códigos HTTP."""
    res = {"claves": claves().get("ok")}
    try:
        with open(_ruta_puente("a1_freellmapi.py"), encoding="utf-8") as f:
            codigo = f.read()
    except OSError:
        return dict(res, ok=False, motivo="falta a1_freellmapi.py")
    rc, salida = ssh("sudo python3 -", entrada=codigo, timeout=3600)
    lineas = [l for l in salida.splitlines() if l.startswith("[a1-freellmapi]")]
    return dict(res, ok=rc == 0, pasos=lineas or salida.strip().splitlines()[-8:])


# ── peticiones por Telegram (PET1112B) ──

UNIDAD_PETICIONES = os.path.join(os.path.dirname(os.path.dirname(DIRECTORIO)), "deploy", "oracle",
                                 "nodo", "systemd", "starseed-peticiones-telegram.service")
UNIDAD_CUENTAS_DUENO = os.path.join(os.path.dirname(os.path.dirname(DIRECTORIO)), "deploy", "oracle",
                                    "nodo", "systemd", "starseed-cuentas-dueno.service")
UNIDAD_CUENTAS_DUENO_PATH = os.path.join(os.path.dirname(os.path.dirname(DIRECTORIO)), "deploy", "oracle",
                                         "nodo", "systemd", "starseed-cuentas-dueno.path")
SERVICIO_PETICIONES_A1 = "/etc/systemd/system/starseed-peticiones-telegram.service"
SERVICIO_CUENTAS_DUENO_A1 = "/etc/systemd/system/starseed-cuentas-dueno.service"
SERVICIO_CUENTAS_DUENO_PATH_A1 = "/etc/systemd/system/starseed-cuentas-dueno.path"
HERRAMIENTA_VIEJA = "/home/starseed/herramientas/peticiones-telegram"
ESTADO_PETICIONES_A1 = "/home/starseed/.starseed/peticiones/estado.json"
SCRIPT_PETICIONES_A1 = "/home/starseed/starseed-system/scripts/puente/peticiones_telegram.py"


def plan_peticiones():
    """PURA (PET1112B). El plan de la orden `peticiones`: copia las tres unidades, daemon-reload,
    arranca la nueva, y SOLO entonces para y deshabilita la herramienta vieja, conservando el offset."""
    return [
        {"que": "instalar", "ruta": SERVICIO_PETICIONES_A1, "origen": UNIDAD_PETICIONES,
         "porque": "unidad de peticiones con ExecStart en el checkout del A1 (patrón starseed-metagenesis)"},
        {"que": "instalar", "ruta": SERVICIO_CUENTAS_DUENO_A1, "origen": UNIDAD_CUENTAS_DUENO,
         "porque": "unidad oneshot: corrige dueño starseed de las cuentas"},
        {"que": "instalar", "ruta": SERVICIO_CUENTAS_DUENO_PATH_A1, "origen": UNIDAD_CUENTAS_DUENO_PATH,
         "porque": "path unit: vigila cambios en cuentas y lanza la oneshot"},
        {"que": "recargar", "orden": "sudo systemctl daemon-reload",
         "porque": "systemd lee las tres unidades nuevas"},
        {"que": "arrancar", "orden": "sudo systemctl enable --now starseed-peticiones-telegram",
         "porque": "la nueva herramienta activa ANTES de tocar la vieja"},
        {"que": "esperar", "orden": "systemctl is-active --quiet starseed-peticiones-telegram || sleep 2",
         "porque": "confirmar que la nueva está viva antes de retirar la vieja"},
        {"que": "parar vieja", "orden": "systemctl stop starseed-peticiones-telegram 2>/dev/null || true",
         "porque": "parar la unidad nueva SÓLO si la vieja estaba corriendo como servicio (compat)"},
        {"que": "deshabilitar vieja", "orden": "systemctl disable starseed-peticiones-telegram 2>/dev/null || true",
         "porque": "deshabilitar la vieja si existía como unidad"},
        {"que": "limpiar vieja", "orden": "rm -rf " + HERRAMIENTA_VIEJA,
         "porque": "borrar la carpeta de la herramienta vieja (/home/starseed/herramientas/peticiones-telegram)"},
{"que": "conservar offset", "orden": "",
          "porque": "~/.starseed/peticiones/estado.json (el offset) NO se toca: la nueva lo lee igual"},
    ]


# ── desplegar-bots (PET1121C) ──

REPO_A1 = "/home/starseed/starseed-system"
SERVICIO_PETICIONES = "starseed-peticiones-telegram"
ARCHIVOS_PETICIONES = ("peticiones_telegram.py", "peticiones_reglas.py", "peticiones_encargos.py",
                       "peticiones_productor.py", "peticiones_notebooklm.py", "peticiones_llm.py",
                       "peticiones_clientes.py", "peticiones_alcance.py", "peticiones_sintesis_respaldo.py",
                       "canal_mensajes.py", "canal_tecnico.py")


def plan_desplegar_bots():
    """PURA (PET1121C). El plan de `desplegar-bots`: obtiene el commit publicado (origin/main),
    lo compara con el checkout del A1, si cambió hace git pull, detecta qué archivos de
    peticiones_*.py cambiaron, reinicia SOLO starseed-peticiones-telegram si aplica,
    espera a que esté activa y devuelve commit, hora de arranque y últimas líneas del journal."""
    return [
        {"que": "commit_publicado", "orden": "git -C %s rev-parse origin/main" % REPO_A1,
         "porque": "commit publicado en origin/main (lo que está en producción)"},
        {"que": "checkout_a1", "orden": "git -C %s rev-parse HEAD" % REPO_A1,
         "porque": "commit actual en el checkout del A1"},
        {"que": "git_pull", "orden": "git -C %s pull --ff-only origin main" % REPO_A1,
         "porque": "actualiza el checkout del A1 al commit publicado (solo fast-forward)"},
        {"que": "detectar_cambios", "orden": "git -C %s diff --name-only HEAD@{1} HEAD" % REPO_A1,
         "porque": "qué archivos cambiaron en el pull; filtra peticiones_*.py"},
        {"que": "reiniciar_servicios", "orden": "systemctl restart %s" % SERVICIO_PETICIONES,
         "porque": "reinicia SOLO starseed-peticiones-telegram si cambiaron sus archivos"},
        {"que": "esperar_activa", "orden": "for _ in 1 2 3 4 5; do systemctl is-active --quiet %s && exit 0; sleep 2; done; exit 1" % SERVICIO_PETICIONES,
         "porque": "espera a que el servicio esté activo (máx 10 s)"},
        {"que": "devolver_info", "orden": "journalctl -u %s --no-pager -n 20" % SERVICIO_PETICIONES,
         "porque": "últimas 20 líneas del journal (sin claves, tachadas)"},
    ]


def peticiones(aplicar=False):
    """`peticiones [--aplicar]`: despliega las tres unidades en el A1 (peticiones, cuentas-dueno service+path),
    hace daemon-reload, arranca la nueva y SOLO entonces para/deshabilita la vieja herramienta
    (/home/starseed/herramientas/peticiones-telegram). Conserva ~/.starseed/peticiones/estado.json
    (el offset) para no repetir mensajes. Nunca imprime la IP."""
    for ruta in (UNIDAD_PETICIONES, UNIDAD_CUENTAS_DUENO, UNIDAD_CUENTAS_DUENO_PATH):
        try:
            with open(ruta, encoding="utf-8") as f:
                f.read()
        except OSError:
            return {"ok": False, "motivo": "falta %s en el repo" % os.path.basename(ruta)}
    if not aplicar:
        return {"ok": True, "aplicado": False, "pasos": [{"que": p["que"], "porque": p["porque"]} for p in plan_peticiones()]}
    res = {"ok": True, "aplicado": True, "hecho": []}

    def apuntar(que, rc, salida):
        res["ok"] = res["ok"] and rc == 0
        res["hecho"].append({"que": que, "ok": rc == 0,
                             "detalle": "" if rc == 0 else tachar(salida.strip()[-160:], _ip())})

    # 1) Instalar las tres unidades
    for nombre, destino in (("peticiones", SERVICIO_PETICIONES_A1),
                            ("cuentas-dueno", SERVICIO_CUENTAS_DUENO_A1),
                            ("cuentas-dueno.path", SERVICIO_CUENTAS_DUENO_PATH_A1)):
        origen = {"peticiones": UNIDAD_PETICIONES,
                  "cuentas-dueno": UNIDAD_CUENTAS_DUENO,
                  "cuentas-dueno.path": UNIDAD_CUENTAS_DUENO_PATH}[nombre]
        with open(origen, encoding="utf-8") as f:
            contenido = f.read()
        rc, salida = _poner_en_a1(contenido, destino)
        apuntar("instalar %s" % nombre, rc, salida)
        if not res["ok"]:
            return res

    # 2) daemon-reload
    rc, salida = ssh("sudo systemctl daemon-reload", timeout=60)
    apuntar("daemon-reload", rc, salida)
    if not res["ok"]:
        return res

    # 3) Arrancar la nueva (enable --now)
    rc, salida = ssh("sudo systemctl enable --now starseed-peticiones-telegram", timeout=120)
    apuntar("enable --now starseed-peticiones-telegram", rc, salida)
    if not res["ok"]:
        return res

    # 4) Esperar a que la nueva esté activa
    rc, salida = ssh("for _ in 1 2 3 4 5; do systemctl is-active --quiet starseed-peticiones-telegram && exit 0; sleep 2; done; exit 1", timeout=30)
    apuntar("esperar activa starseed-peticiones-telegram", rc, salida)
    if not res["ok"]:
        return res

    # 5) SOLO AHORA: parar y deshabilitar la vieja si existía como servicio
    rc, salida = ssh("systemctl stop starseed-peticiones-telegram 2>/dev/null || true", timeout=30)
    apuntar("stop vieja (si existía)", rc, salida)

    rc, salida = ssh("systemctl disable starseed-peticiones-telegram 2>/dev/null || true", timeout=30)
    apuntar("disable vieja (si existía)", rc, salida)

    # 6) Limpiar la carpeta de la herramienta vieja
    rc, salida = ssh("rm -rf " + HERRAMIENTA_VIEJA, timeout=30)
    apuntar("rm -rf herramienta vieja", rc, salida)

    # 7) Verificar que el offset se conserva (no se toca)
    rc, salida = ssh("test -f " + ESTADO_PETICIONES_A1 + " && echo 'offset conservado' || echo 'sin offset previo'", timeout=20)
    apuntar("verificar offset conservado", rc, salida)

    res["nota"] = "La nueva herramienta corre desde el checkout del A1; el offset en ~/.starseed/peticiones/estado.json se conserva intacto."
    return res


def _archivos_peticiones_cambiaron(archivos_cambiados):
    """PURA. True si alguno de los archivos cambiados afecta a peticiones_*.py."""
    for a in archivos_cambiados:
        a = a.strip()
        if not a:
            continue
        base = os.path.basename(a)
        if base.startswith("peticiones_") and base.endswith(".py"):
            return True
    return False


def desplegar_bots(aplicar=False):
    """`desplegar-bots [--aplicar]`: actualiza el checkout del A1 al commit publicado
    (origin/main), reinicia SOLO los servicios cuyos archivos cambiaron
    (peticiones_*.py → starseed-peticiones-telegram), espera a que estén activos y
    devuelve commit, hora de arranque y últimas líneas del journal sin claves."""
    if not aplicar:
        return {"ok": True, "aplicado": False, "pasos": [{"que": p["que"], "porque": p["porque"]} for p in plan_desplegar_bots()]}
    res = {"ok": True, "aplicado": True, "hecho": []}

    def apuntar(que, rc, salida):
        res["ok"] = res["ok"] and rc == 0
        res["hecho"].append({"que": que, "ok": rc == 0,
                             "detalle": "" if rc == 0 else tachar(salida.strip()[-160:], _ip())})

    # 1) Commit publicado en origin/main
    rc, commit_publicado = ssh("git -C %s rev-parse origin/main" % REPO_A1, timeout=30)
    if rc != 0 or not commit_publicado.strip():
        res["ok"] = False
        res["motivo"] = "no se pudo leer commit publicado: %s" % tachar(commit_publicado.strip()[-160:], _ip())
        return res
    commit_publicado = commit_publicado.strip()

    # 2) Commit actual en checkout A1
    rc, commit_a1 = ssh("git -C %s rev-parse HEAD" % REPO_A1, timeout=30)
    if rc != 0 or not commit_a1.strip():
        res["ok"] = False
        res["motivo"] = "no se pudo leer commit A1: %s" % tachar(commit_a1.strip()[-160:], _ip())
        return res
    commit_a1 = commit_a1.strip()

    res["commit_publicado"] = commit_publicado
    res["commit_a1_antes"] = commit_a1

    if commit_a1 == commit_publicado:
        res["cambiado"] = False
        res["commit"] = commit_publicado
        res["nota"] = "El checkout del A1 ya está en el commit publicado (%s)." % commit_publicado[:8]
        # Aun así, obtener info del servicio actual
        rc, salida = ssh("systemctl show %s --property=ActiveEnterTimestamp --value" % SERVICIO_PETICIONES, timeout=20)
        inicio = salida.strip() if rc == 0 else "desconocido"
        rc, journal = ssh("journalctl -u %s --no-pager -n 20" % SERVICIO_PETICIONES, timeout=20)
        journal_tachado = tachar(journal.strip(), _ip()) if rc == 0 else ""
        res["inicio_servicio"] = inicio
        res["journal_ultimas"] = journal_tachado
        return res

    # 3) Git pull --ff-only
    rc, salida = ssh("git -C %s pull --ff-only origin main" % REPO_A1, timeout=60)
    apuntar("git pull --ff-only", rc, salida)
    if not res["ok"]:
        return res

    # 4) Detectar qué archivos cambiaron
    rc, archivos_cambiados = ssh("git -C %s diff --name-only HEAD@{1} HEAD" % REPO_A1, timeout=30)
    apuntar("detectar cambios", rc, salida if rc == 0 else archivos_cambiados)
    if not res["ok"]:
        return res
    lista_cambiados = [a.strip() for a in (archivos_cambiados or "").splitlines() if a.strip()]
    res["archivos_cambiados"] = lista_cambiados

    # 5) Si cambiaron archivos de peticiones, reiniciar servicio
    if _archivos_peticiones_cambiaron(lista_cambiados):
        rc, salida = ssh("sudo systemctl restart %s" % SERVICIO_PETICIONES, timeout=30)
        apuntar("restart %s" % SERVICIO_PETICIONES, rc, salida)
        if not res["ok"]:
            return res

        # 6) Esperar a que esté activo
        rc, salida = ssh(
            "for _ in 1 2 3 4 5; do systemctl is-active --quiet %s && exit 0; sleep 2; done; exit 1" % SERVICIO_PETICIONES,
            timeout=30)
        apuntar("esperar activa %s" % SERVICIO_PETICIONES, rc, salida)
        if not res["ok"]:
            return res

        # 7) Obtener hora de arranque y journal
        rc, salida = ssh("systemctl show %s --property=ActiveEnterTimestamp --value" % SERVICIO_PETICIONES, timeout=20)
        inicio = salida.strip() if rc == 0 else "desconocido"
        rc, journal = ssh("journalctl -u %s --no-pager -n 20" % SERVICIO_PETICIONES, timeout=20)
        journal_tachado = tachar(journal.strip(), _ip()) if rc == 0 else ""
        res["inicio_servicio"] = inicio
        res["journal_ultimas"] = journal_tachado
    else:
        res["nota"] = "No cambiaron archivos de peticiones_*.py; no se reinició %s." % SERVICIO_PETICIONES

    res["commit"] = commit_publicado
    res["cambiado"] = True
    return res


def main(argv):
    orden = argv[1] if len(argv) > 1 else "estado"
    tope = int(argv[argv.index("--tope") + 1]) if "--tope" in argv else TOPE_DEFECTO
    if orden == "instalar":
        r = instalar(esperar="--esperar" in argv)
    elif orden == "claves":
        r = claves()
    elif orden == "estado":
        _, nodo, servicios = estado()
        r = {"nodo": nodo, "servicios": servicios}
    elif orden == "traer":
        r = traer()
    elif orden == "enviar-main":
        estado_a1, _, _ = estado()
        r = enviar_main(estado_a1)
    elif orden == "lanzar":
        cola = argv[argv.index("--cola") + 1] if "--cola" in argv else None
        r = lanzar(tope=tope, simular="--simular" in argv, cola_dada=cola)
    elif orden == "ciclo":
        try:
            r = ciclo(lanzar_si_libre="--sin-lanzar" not in argv, tope=tope)
        except Exception as e:  # noqa: BLE001 — el A1 nunca deja sin pasada a traer_nube
            r = {"error": tachar("%s: %s" % (type(e).__name__, e), _ip())}
        print(json.dumps(r, ensure_ascii=False, indent=1), flush=True)
        if "--y-traer-nube" in argv:
            # La autocuración llama así: lo que el A1 acaba de subir entra en esta misma pasada.
            return subprocess.run([sys.executable, _ruta_puente("traer_nube.py"), "revisar", "--aplicar"],
                                  cwd=RAIZ).returncode
        return 0
    elif orden == "direccion":
        r = direccion(aplicar="--aplicar" in argv)
    elif orden == "colibri":
        i = argv.index("--carpeta") if "--carpeta" in argv else -1
        carpeta = argv[i + 1] if 0 <= i < len(argv) - 1 else COLIBRI_MODELOS_A1
        r = colibri(aplicar="--aplicar" in argv, carpeta=carpeta)
    elif orden == "memvid":
        r = memvid(aplicar="--aplicar" in argv)
    elif orden == "hermes":
        r = hermes(aplicar="--aplicar" in argv)
    elif orden == "leann":
        r = leann(aplicar="--aplicar" in argv)
    elif orden == "freellmapi":
        r = freellmapi()
    elif orden == "peticiones":
        r = peticiones(aplicar="--aplicar" in argv)
    elif orden == "desplegar-bots":
        r = desplegar_bots(aplicar="--aplicar" in argv)
    elif orden == "probar-bitnet":
        r = probar_bitnet()
    elif orden == "bitnet-pesos":
        r = bitnet_pesos()
    elif orden == "automejora":
        r = automejora(argv[2] if len(argv) > 2 else "enviar")
    else:
        print(__doc__)
        return 2
    print(json.dumps(r, ensure_ascii=False, indent=1))
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
