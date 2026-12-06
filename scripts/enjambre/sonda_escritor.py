# -*- coding: utf-8 -*-
"""¿Puede este escritor escribir AHORA? Una petición de 1 token antes de lanzar opencode.

(2026-10-06) Con la flota gratuita agotada, cada modelo se «colgaba» 5 minutos: opencode
reintenta en silencio los 429/402 del proveedor y no escribe ni un byte, el vigilante lo corta
por estancado a los 300 s y pasa al siguiente. Siete modelos agotados = 35 minutos por tarea
para acabar en «ningún proveedor llegó a intentarlo». Medido a las 14:47: OpenRouter con su
tope diario de modelos :free (429 «free-models-per-day»), xKiro con su cupo diario (429), Gemini
sin cuota (429), NIM con kimi-k3 sin contestar en 60 s y varios modelos retirados (410), Hugging
Face sin crédito mensual (402). Una sonda de 1 token lo sabe en un segundo.

Lo PURO (`clasificar`, `horas_hasta_medianoche_utc`, `destino`) tiene sus pruebas en
`test_sonda_escritor.py`. `sondear` hace la petición con un `abrir` inyectable.
"""
from __future__ import annotations

import json
import os
import re
import time
import urllib.error
import urllib.request

#: Un «responde» vale este tiempo: no se sondea antes de cada tarea, solo de vez en cuando.
OK_VALE_S = 600
#: Sin respuesta en este tiempo = no está para escribir ahora.
TIEMPO_S = 25
#: Proveedores que no se sondean así: codex va por su sesión y avisa él mismo de su límite.
SIN_SONDA = ("codex",)

#: (SUP1206B) La API de OpenCode Zen y dónde guarda opencode su clave (`opencode auth login`).
URL_ZEN = "https://opencode.ai/zen/v1"
RUTA_AUTH_OPENCODE = "~/.local/share/opencode/auth.json"
#: Un «vuelve en…» del proveedor (Retry-After) más corto que esto es ritmo, no cupo.
REINTENTO_LARGO_S = 1800

_DIARIO = re.compile(r"per[- ]day|today|daily|del d[ií]a|free-models-per-day|freeusagelimit")
_PAGO = re.compile(r"paid|premium|subscri|top up|wallet|deposit")
_CREDITO = re.compile(r"payment required|credits|recharge|insufficient|balance")
#: Sin saldo de la CUENTA (no del modelo): «depleted your monthly included credits».
_SIN_SALDO = re.compile(r"depleted|credits|recharge|insufficient")


def horas_hasta_medianoche_utc(ahora=None):
    """PURA: horas hasta las 00:00 UTC siguientes (ahí vuelven los cupos diarios), mínimo 0,25."""
    ahora = time.time() if ahora is None else ahora
    resto = 86400 - (int(ahora) % 86400)
    return max(0.25, round(resto / 3600.0, 2))


#: (2026-10-18) Los cupos diarios no vuelven todos a las 00:00 UTC: los de Google (Gemini) vuelven a
#: medianoche del Pacífico (ai.google.dev/gemini-api/docs/rate-limits) y son por PROYECTO, no por clave.
ZONA_CUPO_DIARIO = {"google": "America/Los_Angeles"}


def horas_hasta_medianoche(ahora=None, zona="UTC"):
    """PURA: horas hasta la próxima medianoche en `zona` (IANA), mínimo 0,25. Sin zoneinfo, UTC."""
    if zona == "UTC":
        return horas_hasta_medianoche_utc(ahora)
    try:
        from datetime import datetime, timedelta
        from zoneinfo import ZoneInfo
        ahora = time.time() if ahora is None else ahora
        local = datetime.fromtimestamp(ahora, ZoneInfo(zona))
        siguiente = (local + timedelta(days=1)).replace(hour=0, minute=0, second=0, microsecond=0)
        return max(0.25, round((siguiente.timestamp() - ahora) / 3600.0, 2))
    except Exception:
        return horas_hasta_medianoche_utc(ahora)


def es_respuesta_de_chat(cuerpo):
    """PURA: ¿el cuerpo de un 200 es una respuesta de chat (JSON con `choices`)?

    (2026-10-10, CAP1010) GitHub Models se retiró el 2026-07-30 y su API sigue contestando
    `200 text/plain «OK»` a CUALQUIER petición, con clave buena, mala o sin clave (medido desde
    la Mac y desde el contenedor). Una sonda que solo mira el código lo daría por escritor vivo
    y cada tarea perdería su intento contra un servicio que ya no existe."""
    try:
        d = json.loads(cuerpo)
    except (TypeError, ValueError):
        return False
    return isinstance(d, dict) and isinstance(d.get("choices"), list)


def segundos_de_reintento(cabeceras):
    """PURA: los segundos del «Retry-After» de una respuesta, o None (sin cabecera o con una fecha)."""
    try:
        valor = cabeceras.get("Retry-After") if cabeceras is not None else None
        s = int(str(valor).strip())
    except (AttributeError, TypeError, ValueError):
        return None
    return s if s > 0 else None


def clasificar(codigo, cuerpo, ahora=None, proveedor=None, reintento_s=None):
    """PURA. (apto, motivo, horas_sin_cupo, modelo_muerto).

    - 200 → apto. Con cuerpo, solo si es una respuesta de chat: un 200 que no lo es (el
      «OK» de un servicio retirado, la portada de un portal) es un proveedor que no escribe
      (24 h, como un sin crédito). Sin cuerpo leído se da por bueno, como siempre.
    - 404/410 o «does not exist» → el MODELO ya no existe: fuera de la rotación (no el proveedor).
    - 403 de «solo de pago/premium» → ese modelo no es gratis: fuera de la rotación.
    - 429 con tope diario → proveedor sin cupo hasta las 00:00 UTC; 429 suelto → 15 min. Si el proveedor
      dice cuándo vuelve (`reintento_s`, su «Retry-After») y es más de media hora, manda él (tope 24 h).
    - 402 o «sin crédito» → proveedor sin cupo 24 h.
    - 5xx o sin respuesta (codigo None) → 15 min.
    - Cualquier otro código → apto (que lo diga opencode: la sonda no debe frenar de más)."""
    c = (cuerpo or "").lower()
    if codigo == 200:
        if (cuerpo or "").strip() and not es_respuesta_de_chat(cuerpo):
            return False, "200 que no es de chat («%s»): servicio retirado o portal" % (cuerpo or "").strip()[:24], 24, False
        return True, "responde", 0, False
    if codigo == 403 and "freetiererror" in c:
        # (2026-10-22, ZEN1021B) OpenCode Zen gratis solo responde DENTRO de opencode: su API
        # devuelve 403 FreeTierError a cualquier sonda HTTP. No es falta de crédito.
        return True, "Zen gratis: solo dentro de opencode", 0, False
    if codigo in (404, 410) or "does not exist" in c or "has reached its end" in c:
        return False, "modelo retirado (%s)" % codigo, 0, True
    if codigo in (402, 403) and _PAGO.search(c) and not _SIN_SALDO.search(c):
        # «this model is only available with a subscription», «premium model»: es del MODELO.
        return False, "modelo solo de pago (%s)" % codigo, 0, True
    if codigo == 429:
        if reintento_s and reintento_s >= REINTENTO_LARGO_S:
            return False, "cupo del día agotado (429)", min(24.0, round(reintento_s / 3600.0, 2)), False
        if _DIARIO.search(c) or "quota" in c:
            zona = ZONA_CUPO_DIARIO.get(proveedor or "", "UTC")
            return False, "cupo del día agotado (429)", horas_hasta_medianoche(ahora, zona), False
        return False, "saturado (429)", 0.25, False
    if codigo == 402 or _CREDITO.search(c):
        return False, "sin crédito (%s)" % codigo, 24, False
    if codigo is None:
        return False, "no contesta en %d s" % TIEMPO_S, 0.25, False
    if isinstance(codigo, int) and codigo >= 500:
        return False, "error del proveedor (%s)" % codigo, 0.25, False
    return True, "código %s: lo intento igual" % codigo, 0, False


def clave_zen(entorno, ruta_auth=None):
    """La clave de OpenCode Zen: la del entorno o la que guardó `opencode auth login`. "" si no hay."""
    clave = str((entorno or {}).get("OPENCODE_API_KEY") or "").strip()
    if clave:
        return clave
    try:
        with open(os.path.expanduser(ruta_auth or RUTA_AUTH_OPENCODE), encoding="utf-8") as f:
            return str(((json.load(f) or {}).get("opencode") or {}).get("key") or "").strip()
    except (OSError, ValueError, AttributeError, TypeError):
        return ""


def destino(modelo, cfg_opencode, entorno, ruta_auth=None):
    """(url, clave, id_del_modelo) para sondear un escritor de opencode, o None si no se
    puede (sin bloque de proveedor, sin clave o proveedor sin sonda). La clave sale del
    `{env:VAR}` del bloque, como hace opencode; nunca se escribe en ningún sitio.

    (SUP1206B) OpenCode Zen viene de fábrica en opencode y no tiene bloque: el 06-12 su cupo gratis estaba
    agotado (429 FreeUsageLimitError, «vuelve en 6 h») y, sin sonda, cada modelo se colgaba 5 min por tarea."""
    prov, _, nombre = str(modelo or "").partition("/")
    if not prov or not nombre or prov in SIN_SONDA:
        return None
    if prov == "google":
        clave = entorno.get("GEMINI_API_KEY") or entorno.get("GOOGLE_API_KEY") or ""
        url = "https://generativelanguage.googleapis.com/v1beta/openai"
    elif prov == "opencode":
        clave, url = clave_zen(entorno, ruta_auth), URL_ZEN
    else:
        bloque = ((cfg_opencode or {}).get("provider") or {}).get(prov) or {}
        opciones = bloque.get("options") or {}
        url = opciones.get("baseURL") or ""
        bruta = str(opciones.get("apiKey") or "")
        m = re.fullmatch(r"\{env:([A-Za-z0-9_]+)\}", bruta)
        clave = entorno.get(m.group(1), "") if m else bruta
    if not url or not clave:
        return None
    return url.rstrip("/") + "/chat/completions", clave, nombre


def _abrir(req, timeout):
    return urllib.request.urlopen(req, timeout=timeout)


def sondear(modelo, cfg_opencode, entorno, abrir=_abrir, ahora=None):
    """(apto, motivo, horas_sin_cupo, modelo_muerto). Sin destino sondeable → apto (no frena)."""
    d = destino(modelo, cfg_opencode, entorno)
    if not d:
        return True, "sin sonda", 0, False
    url, clave, nombre = d
    cuerpo = json.dumps({"model": nombre, "messages": [{"role": "user", "content": "ok"}],
                         "max_tokens": 16, "temperature": 0}).encode()
    req = urllib.request.Request(url, data=cuerpo, headers={
        "Authorization": "Bearer " + clave, "Content-Type": "application/json",
        "User-Agent": "starseed-enjambre/2 (+starseed-os)"})
    try:
        with abrir(req, TIEMPO_S) as r:
            leer = getattr(r, "read", None)
            try:
                texto = leer(65536).decode("utf-8", "replace") if callable(leer) else ""
            except Exception:
                texto = ""
            return clasificar(getattr(r, "status", 200), texto, ahora, str(modelo or "").partition("/")[0])
    except urllib.error.HTTPError as e:
        try:
            texto = e.read().decode("utf-8", "replace")[:400]
        except Exception:
            texto = str(e)
        return clasificar(e.code, texto, ahora, str(modelo or "").partition("/")[0],
                          segundos_de_reintento(e.headers))
    except Exception:
        return clasificar(None, "", ahora, str(modelo or "").partition("/")[0])


class Memoria(object):
    """Lo que ya se sabe en esta corrida: OK recientes por proveedor y vetos con su fin."""

    def __init__(self):
        self.ok = {}       # proveedor -> epoch del último «responde»
        self.veto = {}     # modelo -> (epoch fin, motivo)

    def consultar(self, modelo, ahora=None):
        ahora = time.time() if ahora is None else ahora
        prov = str(modelo).split("/", 1)[0]
        fin, motivo = self.veto.get(modelo, (0, ""))
        if fin > ahora:
            return False, motivo
        if ahora - self.ok.get(prov, 0) < OK_VALE_S:
            return True, "respondió hace poco"
        return None, ""

    def anotar(self, modelo, apto, motivo, horas, ahora=None):
        ahora = time.time() if ahora is None else ahora
        prov = str(modelo).split("/", 1)[0]
        if apto:
            self.ok[prov] = ahora
            self.veto.pop(modelo, None)
        else:
            self.veto[modelo] = (ahora + max(horas, 0.25) * 3600, motivo)
