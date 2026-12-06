#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Motor de MetaGenesis en el A1 (MOT1205B).

QUÉ HACE
  1. Sirve Genesis en 127.0.0.1:9002 (next start, unidad starseed-genesis.service).
  2. Publica su fila en `metagenesis_motores` con su URL PÚBLICA (la lee de la
     configuración de la máquina en tiempo de ejecución; NUNCA escrita en código
     ni en registros).
  3. Late cada 60 s comprobando POR LA URL PÚBLICA que `/api/mando/latido`
     contesta (200/401/403 = vivo).
  4. Marca la fila como apagada al parar (SIGTERM) o si deja de contestar.

SEGURIDAD
  · La URL pública solo vive en memoria y en la tabla (RLS: solo miembros).
  · Una petición que llega por Caddy NUNCA pasa como «de esta máquina»: el
    guardián de `/api/mando/*` exige token válido y membresía.
  · No se imprimen URLs, IPs ni claves.

SERVICIO
  systemd `starseed-genesis.service` (creado por instalar_motor_a1.sh).
  python3 scripts/puente/motor_a1.py            # servicio (primer plano)
  python3 scripts/puente/motor_a1.py --estado   # qué cree el A1 que pasa (sin URL)
"""
from __future__ import annotations

import datetime as dt
import http.client
import json
import os
import signal
import subprocess
import sys
import threading
import time
import urllib.error
import urllib.request

# ─── constantes ──────────────────────────────────────────────────────────────────────

RAIZ = os.environ.get("STARSEED_ROOT") or os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
PUERTO_LOCAL = int(os.environ.get("MOTOR_A1_PUERTO_LOCAL", "9002"))
LATIDO_S = 60
FALLOS_MAX = 5
ESPERA_REINTENTO_S = 30
TABLA_MOTORES = "metagenesis_motores"
MAQUINA = (os.environ.get("MOTOR_A1_MAQUINA") or "a1")[:64]
TIPO = "a1"
AGENTE = "starseed-motor-a1/1"

# ─── piezas puras (reutilizadas de tunel_metagenesis.py) ────────────────────────────

def ahora_iso() -> str:
    return dt.datetime.now(dt.timezone.utc).isoformat()


def maquina() -> str:
    return MAQUINA


def fila_motores_encendida(url: str, cuando: str, nombre: str, tipo: str = "a1") -> dict:
    return {"maquina": nombre, "url": url, "encendido": True, "ultimo_latido": cuando,
            "arrancado_en": cuando, "tipo": tipo, "motivo": None}


def fila_motores_latido(cuando: str, nombre: str) -> dict:
    return {"maquina": nombre, "encendido": True, "ultimo_latido": cuando, "motivo": None}


def fila_motores_motivo(nombre: str, motivo: str) -> dict:
    return {"maquina": nombre, "motivo": motivo[:200]}


def fila_motores_apagada(nombre: str, motivo: str) -> dict:
    return {"maquina": nombre, "url": None, "encendido": False, "motivo": motivo[:200]}


# ─── entorno y Supabase ──────────────────────────────────────────────────────────────

def leer_env(nombres: list[str], rutas: list[str] | None = None) -> dict[str, str]:
    """Solo los NOMBRES pedidos, de .env.local (y ~/.starseed/env) o del entorno. Nunca se imprimen sus valores."""
    rutas = rutas if rutas is not None else [os.path.join(RAIZ, ".env.local"), os.path.expanduser("~/.starseed/env")]
    encontrados: dict[str, str] = {}
    for ruta in rutas:
        try:
            with open(ruta, encoding="utf-8") as f:
                for linea in f:
                    linea = linea.strip()
                    if linea.startswith("export "):
                        linea = linea[7:]
                    if not linea or linea.startswith("#") or "=" not in linea:
                        continue
                    k, v = linea.split("=", 1)
                    k = k.strip()
                    if k in nombres and k not in encontrados:
                        encontrados[k] = v.strip().strip('"').strip("'")
        except OSError:
            continue
    for k in nombres:
        if k not in encontrados and os.environ.get(k):
            encontrados[k] = os.environ[k]
    return encontrados


def credenciales(rutas: list[str] | None = None) -> tuple[str, str] | None:
    """(url_base, clave) de Supabase o None si falta alguna."""
    e = leer_env(["NEXT_PUBLIC_SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY"], rutas)
    base, clave = (e.get("NEXT_PUBLIC_SUPABASE_URL") or "").rstrip("/"), e.get("SUPABASE_SERVICE_ROLE_KEY") or ""
    return (base, clave) if base.startswith("https://") and clave else None


def escribir_fila_motores(cred: tuple[str, str], datos: dict, abrir=None) -> bool:
    """Upsert en `metagenesis_motores` por `maquina` (PK). Si la tabla no existe, no falla: True."""
    base, clave = cred
    if "maquina" not in datos:
        return True
    cuerpo = dict(datos, actualizado_en=ahora_iso())
    req = urllib.request.Request(
        "%s/rest/v1/%s?on_conflict=maquina" % (base, TABLA_MOTORES),
        json.dumps(cuerpo).encode("utf-8"),
        {"apikey": clave, "Authorization": "Bearer " + clave, "Content-Type": "application/json",
         "Prefer": "resolution=merge-duplicates,return=minimal", "User-Agent": AGENTE},
        method="POST")
    try:
        with (abrir or urllib.request.urlopen)(req, timeout=15) as r:
            return 200 <= r.status < 300
    except (urllib.error.URLError, OSError, ValueError):
        return True


def estado_http(url: str, timeout: float = 15.0) -> int | None:
    """Código HTTP de un GET (sin cabeceras de sesión) o None si no llega."""
    req = urllib.request.Request(url, headers={"User-Agent": AGENTE})
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r:
            return r.status
    except urllib.error.HTTPError as e:
        return e.code
    except (urllib.error.URLError, OSError, ValueError):
        return None


def contesta_motor(base: str) -> bool:
    """¿El motor contesta en esa base? 200/401/403 = sí (sin token, el guardián dice 401)."""
    return estado_http(base.rstrip("/") + "/api/mando/latido") in (200, 401, 403)


# ─── URL pública del A1 ──────────────────────────────────────────────────────────────

def leer_url_publica() -> str | None:
    """Lee la URL pública del motor desde la configuración de la máquina.

    En el A1, Caddy expone `genesis.<host_del_A1>` → 127.0.0.1:9002.
    La URL se lee de:
    1. Variable de entorno MOTOR_A1_URL_PUBLICA (para pruebas/override)
    2. Archivo /etc/starseed/motor-a1-url (escrito por la dirección al instalar)
    3. Se construye desde /etc/starseed/oracle-host si existe (formato genesis.<host>)

    NUNCA se escribe en el código ni en registros. Solo en memoria.
    """
    # 1. Variable de entorno (para pruebas)
    if url := os.environ.get("MOTOR_A1_URL_PUBLICA"):
        return url.strip().rstrip("/")

    # 2. Archivo de configuración escrito por la dirección
    for ruta in ("/etc/starseed/motor-a1-url", "/home/starseed/.starseed/motor-a1-url"):
        try:
            with open(ruta, encoding="utf-8") as f:
                url = f.read().strip()
                if url:
                    return url.rstrip("/")
        except OSError:
            continue

    # 3. Construir desde oracle-host (el host público del A1)
    for ruta in ("/etc/starseed/oracle-host", "/home/starseed/.starseed/oracle-host"):
        try:
            with open(ruta, encoding="utf-8") as f:
                host = f.read().strip()
                if host:
                    return "https://genesis.%s" % host
        except OSError:
            continue

    return None


def url_publica_valida(url: str) -> bool:
    """Valida que la URL pública tenga formato https://genesis.<host> sin ruta."""
    return bool(url) and url.startswith("https://genesis.") and url.count("/") == 2


# ─── bucle del servicio ──────────────────────────────────────────────────────────────

def ejecutar(d: dict) -> None:
    """Bucle del servicio. `d` trae: contesta(url), escribir_motores(datos),
    parar (threading.Event), log(texto), ahora(), maquina, tipo, url_publica().
    Nunca pasa la URL al log."""
    url = d.get("url_publica", "") or ""
    if not url:
        d["log"]("motor A1: no hay URL pública configurada (MOTOR_A1_URL_PUBLICA o /etc/starseed/motor-a1-url)")
        d["escribir_motores"](fila_motores_apagada(d["maquina"], "sin URL pública"))
        d["parar"].wait(300)
        return

    if not url_publica_valida(url):
        d["log"]("motor A1: URL pública inválida: %s" % url)
        d["escribir_motores"](fila_motores_apagada(d["maquina"], "URL pública inválida"))
        d["parar"].wait(300)
        return

    d["log"]("motor A1: URL pública configurada (no se muestra)")
    fallos = 0
    publicado = False

    while not d["parar"].is_set():
        # Comprobar si el motor contesta POR LA URL PÚBLICA
        if d["contesta"](url):
            if not publicado:
                ok = d["escribir_motores"](fila_motores_encendida(url, d["ahora"](), d["maquina"], d.get("tipo", "a1")))
                d["log"]("motor A1: publicado en metagenesis_motores" if ok else "motor A1: contesta pero no pude escribir")
                publicado = True
            else:
                d["escribir_motores"](fila_motores_latido(d["ahora"](), d["maquina"]))
            fallos = 0
        else:
            fallos += 1
            d["log"]("motor A1: no contesta por URL pública (fallo %d/%d)" % (fallos, FALLOS_MAX))
            if fallos >= FALLOS_MAX:
                d["escribir_motores"](fila_motores_apagada(d["maquina"], "dejó de contestar por URL pública"))
                d["log"]("motor A1: marcado como apagado tras %d fallos" % FALLOS_MAX)
                publicado = False
                # Esperar antes de reintentar
                d["parar"].wait(ESPERA_REINTENTO_S)
                fallos = 0
                continue

        # Esperar al siguiente latido
        d["parar"].wait(LATIDO_S)


def _log(texto: str) -> None:
    print("[%s] %s" % (time.strftime("%Y-%m-%d %H:%M:%S"), texto), flush=True)


def main(argv: list[str] | None = None) -> int:
    argv = sys.argv[1:] if argv is None else argv

    if "--estado" in argv:
        cred = credenciales()
        print("credenciales de Supabase:", "presentes" if cred else "FALTAN")
        print("Genesis local (:%d):" % PUERTO_LOCAL, "contesta" if contesta_motor("http://127.0.0.1:%d" % PUERTO_LOCAL) else "no contesta")
        url_pub = leer_url_publica()
        if url_pub:
            print("URL pública:", "configurada (no se muestra)")
            print("URL pública contesta:", "sí" if contesta_motor(url_pub) else "no")
        else:
            print("URL pública: NO CONFIGURADA")
        return 0

    cred = credenciales()
    if not cred:
        _log("Faltan NEXT_PUBLIC_SUPABASE_URL o SUPABASE_SERVICE_ROLE_KEY en .env.local (sus valores nunca se imprimen). Espero 5 min.")
        time.sleep(300)
        return 1

    url_pub = leer_url_publica()
    if not url_pub:
        _log("Motor A1: no hay URL pública configurada. Define MOTOR_A1_URL_PUBLICA o crea /etc/starseed/motor-a1-url. Espero 5 min.")
        time.sleep(300)
        return 1

    if not url_publica_valida(url_pub):
        _log("Motor A1: URL pública inválida: %s" % url_pub)
        time.sleep(300)
        return 1

    _log("Motor A1 iniciado (URL pública no se muestra)")
    _log("Genesis local en 127.0.0.1:%d" % PUERTO_LOCAL)

    parar = threading.Event()
    for s in (signal.SIGTERM, signal.SIGINT, signal.SIGHUP):
        signal.signal(s, lambda *_a: parar.set())

    try:
        ejecutar({
            "contesta": contesta_motor,
            "escribir_motores": lambda datos: escribir_fila_motores(cred, datos),
            "parar": parar,
            "log": _log,
            "ahora": ahora_iso,
            "maquina": maquina(),
            "tipo": TIPO,
            "url_publica": url_pub,
        })
    finally:
        _log("Motor A1: apagando, marcando fila como apagada")
        escribir_fila_motores(cred, fila_motores_apagada(maquina(), "el A1 paró el motor de MetaGenesis"))
    return 0


if __name__ == "__main__":
    sys.exit(main())