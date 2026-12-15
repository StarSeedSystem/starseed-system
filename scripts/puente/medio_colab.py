#!/usr/bin/env python3
"""Google Colab como medio de PROCESO bajo demanda para MetaGenesis (2026-12-12, CD).

Colab NO es un trabajador permanente del enjambre: no se abre SSH ni túnel (el plan gratis lo prohíbe).
Es un medio para TRABAJOS SUELTOS: crear entorno -> abrir sesión -> ejecutar código -> recoger la salida ->
cerrar sesión y entorno (siempre). Usa el punto MCP alojado de Google (JSON-RPC sobre HTTP, `tools/call`):
  https://colaboratory.googleapis.com/mcp
Detalles y citas: architecture/colab-nodo-1212.md.

Credencial (siempre por NOMBRE; nunca se imprime ni se registra):
  · COLAB_ACCESS_TOKEN  — token de acceso con el permiso `colaboratory` (opcional, caduca en ~1 h)
  · o el archivo de credenciales por defecto de gcloud (ADC, tipo authorized_user):
    $GOOGLE_APPLICATION_CREDENTIALS o ~/.config/gcloud/application_default_credentials.json
  · COLAB_QUOTA_PROJECT — proyecto de cuota (o el `quota_project_id` del propio archivo ADC)

Transporte inyectable: `pedir(peticion: dict, cabeceras: dict) -> (codigo_http, texto)`.
CLI: python3 scripts/puente/medio_colab.py estado | trabajo --archivo X [--sin-gpu] [--tope S]
"""
from __future__ import annotations

import argparse
import json
import os
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
import uuid

PUNTO = "https://colaboratory.googleapis.com/mcp"
URL_DE_CANJE = "https://oauth2.googleapis.com/token"
NOMBRE_VARIABLE = "COLAB_ACCESS_TOKEN"
VAR_PROYECTO = "COLAB_QUOTA_PROJECT"
VAR_ADC = "GOOGLE_APPLICATION_CREDENTIALS"
RUTA_ADC = "~/.config/gcloud/application_default_credentials.json"
PERMISO_COLAB = "https://www.googleapis.com/auth/colaboratory"
TOPE_GRATIS_S = 12 * 3600
TOPE_DEFECTO_S = 1800
TIMEOUT_HTTP_S = 40

#: El único paso del dueño: iniciar sesión (navegador) con el permiso de Colab y dejar el proyecto de cuota.
COMANDO_DUENO = (
    "gcloud auth application-default login --scopes="
    "openid,https://www.googleapis.com/auth/cloud-platform,"
    "https://www.googleapis.com/auth/userinfo.email,"
    "https://www.googleapis.com/auth/colaboratory"
    ' && gcloud auth application-default set-quota-project "$(gcloud config get-value project)"'
    " && gcloud services enable colaboratory.googleapis.com"
)

#: Lo que el plan gratis prohíbe (SSH, escritorios remotos, túneles): se rechaza antes de tocar nada.
PATRONES_TUNEL = (
    (re.compile(r"ngrok", re.I), "ngrok"),
    (re.compile(r"cloudflared|trycloudflare", re.I), "cloudflared"),
    (re.compile(r"\bsshd?\b[^\n]*\s-R\b|\bssh\s+-R\b", re.I), "ssh -R"),
    (re.compile(r"\bsshd\b|openssh-server|colab[-_]?ssh", re.I), "sshd"),
    (re.compile(r"localtunnel|\blt\s+--port|serveo|localhost\.run", re.I), "localtunnel"),
)


class ErrorColab(Exception):
    """Fallo del medio. El texto ya viene limpio de secretos."""

    def __init__(self, texto: str, codigo: str = ""):
        super().__init__(texto)
        self.codigo = codigo


# ── credencial ───────────────────────────────────────────────────────────────
def _limpiar(texto, secretos=()) -> str:
    t = str(texto)
    for s in secretos:
        if s and len(s) >= 6:
            t = t.replace(s, "***")
    t = re.sub(r"(?i)(bearer\s+)[A-Za-z0-9._~+/=-]{8,}", r"\1***", t)
    t = re.sub(r"ya29\.[A-Za-z0-9._-]+", "***", t)
    t = re.sub(r"(?i)(refresh_token|client_secret|access_token)(\"?\s*[:=]\s*\"?)[^\s\",}]+", r"\1\2***", t)
    return t


def _leer_json_archivo(ruta: str):
    try:
        with open(os.path.expanduser(ruta), encoding="utf-8") as f:
            return json.load(f)
    except (OSError, ValueError):
        return None


def _refrescar_http(cuerpo: dict):
    data = urllib.parse.urlencode(cuerpo).encode()
    req = urllib.request.Request(URL_DE_CANJE, data=data, headers={"Content-Type": "application/x-www-form-urlencoded"})
    with urllib.request.urlopen(req, timeout=TIMEOUT_HTTP_S) as r:  # noqa: S310
        return json.loads(r.read().decode("utf-8", "replace"))


def credencial(env=None, leer_archivo=None, refrescar=None) -> dict:
    """Devuelve {token, proyecto, motivo}. Sin credencial usable: token '' y `motivo` en llano."""
    env = os.environ if env is None else env
    leer_archivo = leer_archivo or _leer_json_archivo
    refrescar = refrescar or _refrescar_http
    adc = None
    ruta = (env.get(VAR_ADC) or RUTA_ADC)
    try:
        adc = leer_archivo(ruta)
    except Exception:  # noqa: BLE001
        adc = None
    proyecto = (env.get(VAR_PROYECTO) or "").strip()
    if not proyecto and isinstance(adc, dict):
        proyecto = str(adc.get("quota_project_id") or "").strip()
    token = (env.get(NOMBRE_VARIABLE) or "").strip()
    if not token and isinstance(adc, dict) and adc.get("type") == "authorized_user" and adc.get("refresh_token"):
        try:
            r = refrescar({"client_id": adc.get("client_id", ""), "client_secret": adc.get("client_secret", ""),
                           "refresh_token": adc.get("refresh_token", ""), "grant_type": "refresh_token"})
            token = str((r or {}).get("access_token") or "")
        except Exception as e:  # noqa: BLE001
            return {"token": "", "proyecto": proyecto,
                    "motivo": "la sesión de Google no se pudo renovar (%s)" % type(e).__name__}
    if not token:
        return {"token": "", "proyecto": proyecto, "motivo": "no hay sesión de Google con permiso de Colab"}
    if not proyecto:
        return {"token": token, "proyecto": "", "motivo": "falta el proyecto de cuota (%s)" % VAR_PROYECTO}
    return {"token": token, "proyecto": proyecto, "motivo": ""}


# ── cliente MCP ──────────────────────────────────────────────────────────────
def _pedir_http(peticion: dict, cabeceras: dict):
    req = urllib.request.Request(PUNTO, data=json.dumps(peticion).encode(), headers=cabeceras, method="POST")
    try:
        with urllib.request.urlopen(req, timeout=TIMEOUT_HTTP_S + 650) as r:  # noqa: S310
            return r.status, r.read().decode("utf-8", "replace")
    except urllib.error.HTTPError as e:
        return e.code, e.read().decode("utf-8", "replace")


def _parsear(texto: str):
    """El punto puede contestar JSON o un flujo SSE (`data: {...}`)."""
    t = (texto or "").strip()
    try:
        return json.loads(t)
    except ValueError:
        pass
    ultimo = None
    for linea in t.splitlines():
        if linea.startswith("data:"):
            try:
                ultimo = json.loads(linea[5:].strip())
            except ValueError:
                continue
    if ultimo is None:
        raise ValueError("respuesta ilegible")
    return ultimo


def llamar(herramienta: str, argumentos: dict, pedir=None, cred: dict | None = None) -> dict:
    pedir = pedir or _pedir_http
    cred = cred or {"token": "", "proyecto": ""}
    token = cred.get("token") or ""
    cab = {"Content-Type": "application/json", "Accept": "application/json, text/event-stream"}
    if token:
        cab["Authorization"] = "Bearer " + token
    if cred.get("proyecto"):
        cab["x-goog-user-project"] = cred["proyecto"]
    cuerpo = {"jsonrpc": "2.0", "id": str(uuid.uuid4()), "method": "tools/call",
              "params": {"name": herramienta, "arguments": argumentos}}
    secretos = (token,)
    try:
        codigo, texto = pedir(cuerpo, cab)
    except Exception as e:  # noqa: BLE001
        raise ErrorColab("%s: %s" % (herramienta, _limpiar("%s %s" % (type(e).__name__, e), secretos))) from None
    try:
        r = _parsear(texto)
    except ValueError:
        raise ErrorColab("%s: respuesta ilegible (HTTP %s)" % (herramienta, codigo), "HTTP_%s" % codigo) from None
    err = r.get("error") if isinstance(r, dict) else None
    if err is None and isinstance(r, dict) and isinstance(r.get("result"), dict) and r["result"].get("isError"):
        err = {"message": _texto_de(r["result"])}
    if err is not None or (isinstance(codigo, int) and codigo >= 400):
        e = err if isinstance(err, dict) else {}
        estado = str(e.get("status") or "")
        msg = _limpiar(e.get("message") or "error", secretos)[:300]
        raise ErrorColab("%s: %s (HTTP %s)" % (herramienta, msg, codigo), estado or ("HTTP_%s" % codigo))
    res = r.get("result") if isinstance(r, dict) else None
    if not isinstance(res, dict):
        return {}
    if isinstance(res.get("structuredContent"), dict):
        return res["structuredContent"]
    t = _texto_de(res)
    try:
        v = json.loads(t)
        return v if isinstance(v, dict) else {"valor": v}
    except ValueError:
        return {"texto": t}


def _texto_de(res: dict) -> str:
    partes = [c.get("text", "") for c in (res.get("content") or []) if isinstance(c, dict) and c.get("type") == "text"]
    return "\n".join(partes)


# ── herramientas que usamos ──────────────────────────────────────────────────
def _nivel(texto) -> str:
    t = str(texto or "").upper()
    if "PLUS" in t:
        return "pro+"
    if "PRO" in t:
        return "pro"
    if "FREE" in t:
        return "free"
    return "desconocido"


def suscripcion(pedir=None, cred=None) -> str:
    """'free' | 'pro' | 'pro+' | 'desconocido'. (La salida de get_subscription no está documentada: se busca el nivel.)"""
    r = llamar("get_subscription", {}, pedir, cred)
    for v in list(r.values()) + [json.dumps(r)]:
        n = _nivel(v if isinstance(v, str) else "")
        if n != "desconocido":
            return n
    return "desconocido"


def _lista(r: dict, *claves) -> list:
    for k in claves:
        if isinstance(r.get(k), list):
            return r[k]
    for v in r.values():
        if isinstance(v, list):
            return v
    return []


def especificaciones(pedir=None, cred=None) -> list:
    return [x for x in _lista(llamar("list_runtime_specs", {}, pedir, cred), "runtimeSpecs", "specs") if isinstance(x, dict)]


def entornos(pedir=None, cred=None) -> list:
    return [x for x in _lista(llamar("list_runtimes", {}, pedir, cred), "runtimes") if isinstance(x, dict)]


def _elegible(spec: dict) -> bool:
    for k in ("eligible", "isEligible", "userEligible", "elegible"):
        if spec.get(k) is True:
            return True
    return False


def _texto_spec(spec: dict) -> str:
    return json.dumps(spec, sort_keys=True).upper()


def es_gpu(spec: dict) -> bool:
    t = _texto_spec(spec)
    return any(k in t for k in ("GPU", "T4", "L4", "A100", "H100", "V100")) and "TPU" not in str(spec.get("variant", "")).upper()


def _nombre_gpu(spec: dict) -> str:
    t = _texto_spec(spec)
    for k in ("T4", "L4", "A100", "H100", "V100"):
        if re.search(r"(?<![A-Z0-9])%s(?![A-Z0-9])" % k, t):
            return k
    return "GPU"


def gpus_elegibles(specs: list) -> list:
    """Las GPU que el plan permite ahora, la T4 primero (la que más holgura tiene en gratis)."""
    g = [s for s in specs if _elegible(s) and es_gpu(s)]
    return sorted(g, key=lambda s: (_nombre_gpu(s) != "T4", _texto_spec(s)))


def _spec_para_crear(spec: dict):
    for k in ("runtimeSpec", "spec", "name", "key"):
        if spec.get(k):
            return spec[k]
    return {k: v for k, v in spec.items() if k not in ("eligible", "isEligible", "userEligible", "elegible")}


def _horas_entorno(e: dict, ahora: float):
    t = e.get("createTime") or e.get("create_time") or e.get("startTime")
    if not isinstance(t, str):
        return None
    m = re.match(r"(\d{4})-(\d\d)-(\d\d)T(\d\d):(\d\d):(\d\d)", t)
    if not m:
        return None
    import calendar
    ini = calendar.timegm(tuple(int(x) for x in m.groups()) + (0, 0, 0))
    return max(0.0, (ahora - ini) / 3600.0)


# ── estado del medio (para medios_disponibles.py) ────────────────────────────
def _medio(estado, capacidad, detalle, siguiente=""):
    return {"id": "colab", "nombre": "Google Colab", "estado": estado, "capacidad": capacidad,
            "detalle": detalle, "siguiente_paso": siguiente}


CAPACIDAD_BASE = "trabajos sueltos · ≤12 h en gratis · GPU no garantizada"


def clasificar_colab(datos: dict | None, ahora: float) -> dict:
    """PURA. `datos` = {credencial: bool, motivo, suscripcion, specs, entornos, error}."""
    d = datos or {}
    if not d.get("credencial"):
        return _medio("requiere_alex", CAPACIDAD_BASE,
                      "sin sesión de Google para Colab (%s)" % (d.get("motivo") or "no iniciada"), COMANDO_DUENO)
    if d.get("error"):
        auth = d.get("error_auth")
        return _medio("requiere_alex" if auth else "no_disponible", CAPACIDAD_BASE,
                      "Colab no responde: %s" % d["error"], COMANDO_DUENO if auth else "reintentar más tarde")
    plan = d.get("suscripcion") or "desconocido"
    gpus = gpus_elegibles(d.get("specs") or [])
    ents = d.get("entornos") or []
    horas = [h for h in (_horas_entorno(e, ahora) for e in ents) if h is not None]
    gpu_txt = ("GPU elegible ahora: %s (no garantizada)" % _nombre_gpu(gpus[0])) if gpus else "sin GPU elegible ahora (solo CPU)"
    if ents:
        ent_txt = "%d entorno(s) abierto(s)%s" % (len(ents), (" · el más viejo lleva %.1f h" % max(horas)) if horas else "")
    else:
        ent_txt = "0 entornos abiertos"
    return _medio("usable", "plan %s · %s" % (plan, CAPACIDAD_BASE if plan in ("free", "desconocido") else "trabajos sueltos"),
                  "%s · %s" % (gpu_txt, ent_txt),
                  "python3 scripts/puente/medio_colab.py trabajo --archivo deploy/colab/modelo_local.py")


def leer_real(env=None, pedir=None, ahora=None, leer_archivo=None, refrescar=None) -> dict:
    cred = credencial(env, leer_archivo, refrescar)
    if not cred["token"] or not cred["proyecto"]:
        return {"credencial": False, "motivo": cred["motivo"]}
    datos = {"credencial": True}
    try:
        datos["suscripcion"] = suscripcion(pedir, cred)
        datos["specs"] = especificaciones(pedir, cred)
        datos["entornos"] = entornos(pedir, cred)
    except ErrorColab as e:
        datos["error"] = str(e)
        datos["error_auth"] = e.codigo in ("UNAUTHENTICATED", "PERMISSION_DENIED", "HTTP_401", "HTTP_403")
    return datos


def estado_medio(leer=None, ahora=None) -> dict:
    """El dict de medio de `medios_disponibles.py`. `leer()` devuelve los datos (inyectable en pruebas)."""
    ahora = time.time() if ahora is None else ahora
    try:
        datos = (leer or leer_real)()
    except Exception as e:  # noqa: BLE001
        datos = {"credencial": True, "error": _limpiar("%s" % type(e).__name__)}
    return clasificar_colab(datos, ahora)


# ── el trabajo suelto ────────────────────────────────────────────────────────
def revisar_codigo(codigo: str) -> str:
    """'' si el código puede ir; si no, el motivo en llano."""
    for rx, nombre in PATRONES_TUNEL:
        if rx.search(codigo or ""):
            return ("el código abre un túnel o un acceso remoto (%s); el plan gratis de Colab lo prohíbe "
                    "y MetaGenesis no lo hace" % nombre)
    return ""


def _id_entorno(r: dict) -> str:
    n = r.get("name") or (r.get("runtime") or {}).get("name") if isinstance(r.get("runtime"), dict) else r.get("name")
    return str(n or "")


def trabajo(codigo, gpu=True, tope_s=TOPE_DEFECTO_S, pedir=None, cred=None, exigir_gpu=False, reloj=None, env=None, ejecutor=None) -> dict:
    """Ciclo completo y SIEMPRE cierra lo que abre. -> {ok, salida, segundos, gpu, motivo}."""
    reloj = reloj or time.monotonic
    t0 = reloj()
    res = {"ok": False, "salida": "", "segundos": 0, "gpu": False, "motivo": ""}

    def fin(motivo):
        res["motivo"] = motivo
        res["segundos"] = int(max(0, reloj() - t0))
        return res

    m = revisar_codigo(codigo)
    if m:
        return fin(m)
    if not isinstance(tope_s, (int, float)) or tope_s <= 0:
        return fin("el tope de duración debe ser mayor que cero")
    cred = cred or credencial(env)
    if not cred.get("token") or not cred.get("proyecto"):
        return fin("falta la sesión de Google: %s. Paso único del dueño: %s" % (cred.get("motivo"), COMANDO_DUENO))
    entorno = ""
    sesion = ""
    try:
        plan = suscripcion(pedir, cred)
        if plan in ("free", "desconocido") and tope_s > TOPE_GRATIS_S:
            return fin("el plan %s de Colab dura como mucho 12 horas por entorno; el tope pedido es mayor" %
                       ("gratis" if plan == "free" else "sin confirmar"))
        specs = especificaciones(pedir, cred)
        candidatas = gpus_elegibles(specs) if gpu else []
        if gpu and not candidatas and exigir_gpu:
            return fin("no hay GPU elegible ahora en el plan %s y el trabajo la exige" % plan)
        cpu = [s for s in specs if _elegible(s) and not es_gpu(s) and "TPU" not in _texto_spec(s)]
        orden = [(s, True) for s in candidatas] + ([] if (gpu and exigir_gpu) else [(s, False) for s in cpu[:1]])
        if not orden:
            return fin("el plan %s no ofrece ningún entorno elegible ahora" % plan)
        antes = {_id_entorno(e) for e in entornos(pedir, cred)}
        ultimo_error = ""
        for spec, con_gpu in orden:
            try:
                r = llamar("create_runtime", {"requestId": str(uuid.uuid4()),
                                              "runtime": {"runtimeSpec": _spec_para_crear(spec)}}, pedir, cred)
                entorno = _id_entorno(r)
                res["gpu"] = con_gpu
                break
            except ErrorColab as e:
                ultimo_error = str(e)
                # Un create que falló a medias puede haber dejado entorno: se busca y se cierra.
                for nuevo in {_id_entorno(x) for x in _seguro(lambda: entornos(pedir, cred), [])} - antes - {""}:
                    _seguro(lambda n=nuevo: llamar("delete_runtime", {"name": n, "allowMissing": True}, pedir, cred), None)
        if not entorno:
            return fin("no se pudo crear el entorno: %s" % (ultimo_error or "sin nombre de entorno en la respuesta"))
        if gpu and not res["gpu"]:
            res["motivo"] = "corrió en CPU: no había GPU elegible ahora"
        s = llamar("create_session", {"parent": entorno, "sessionId": "mg-" + uuid.uuid4().hex[:8]}, pedir, cred)
        sesion = str(s.get("name") or "")
        if not sesion:
            raise ErrorColab("create_session: sin nombre de sesión en la respuesta")
        if ejecutor is not None:
            x = ejecutor(sesion)
        else:
            eid = str(uuid.uuid4())
            while True:
                try:
                    x = llamar("execute_code", {"session": sesion, "code": codigo, "executionId": eid}, pedir, cred)
                    break
                except ErrorColab as e:
                    if e.codigo != "DEADLINE_EXCEEDED" or reloj() - t0 >= tope_s:
                        raise
        err = x.get("executionError")
        res["salida"] = str(x.get("stdout") or "")
        if x.get("outputTruncated"):
            res["salida"] += "\n[salida recortada por Colab]"
        if err:
            res["salida"] += ("\n" if res["salida"] else "") + str(x.get("stderr") or "")[-2000:]
            return fin("el código falló dentro de Colab: %s" % _limpiar(json.dumps(err) if not isinstance(err, str) else err, (cred["token"],))[:300])
        res["ok"] = True
        if reloj() - t0 > tope_s:
            res["motivo"] = "terminó pero pasó del tope pedido (%d s)" % tope_s
        return fin(res["motivo"])
    except ErrorColab as e:
        return fin(str(e))
    except Exception as e:  # noqa: BLE001
        return fin(_limpiar("%s: %s" % (type(e).__name__, e), (cred.get("token"),))[:300])
    finally:
        if sesion:
            _seguro(lambda: llamar("delete_session", {"name": sesion}, pedir, cred), None)
        if entorno:
            try:
                llamar("delete_runtime", {"name": entorno, "allowMissing": True}, pedir, cred)
            except Exception:  # noqa: BLE001
                res["motivo"] = (res["motivo"] + " · " if res["motivo"] else "") + \
                    "NO pude cerrar el entorno %s: ciérralo a mano en Colab" % entorno
                res["segundos"] = int(max(0, reloj() - t0))


# ── el trabajo largo: arrancar en segundo plano y sondear ───────────────────
RUTA_TRABAJO = "/content/mg_trabajo.py"
RUTA_LOG = "/content/mg_trabajo.log"
RUTA_RESULTADO = "/content/mg_resultado.json"
MAX_FALLOS_SEGUIDOS = 5

_ARRANQUE = """import os, subprocess
os.makedirs('/content', exist_ok=True)
with open(%(trabajo)r, 'w', encoding='utf-8') as f:
    f.write(%(codigo)r)
p = subprocess.Popen(['python3', %(trabajo)r], cwd='/content', stdin=subprocess.DEVNULL,
                     stdout=open(%(log)r, 'w'), stderr=subprocess.STDOUT, start_new_session=True)
print(p.pid)
"""

_SONDEO = """import json, os, signal
pid = %(pid)d
def _vivo():
    try:
        return open('/proc/%%d/stat' %% pid).read().rsplit(')', 1)[1].split()[0] != 'Z'
    except OSError:
        return False
def _leer(ruta, cola=None):
    try:
        t = open(ruta, encoding='utf-8', errors='replace').read()
        return t[-cola:] if cola else t
    except OSError:
        return ''
matar = %(matar)s
if matar:
    try:
        os.killpg(pid, signal.SIGKILL)
    except OSError:
        pass
vivo = _vivo() and not matar
out = {'vivo': vivo}
if not vivo:
    out['resultado'] = _leer(%(resultado)r)
    out['log'] = _leer(%(log)r, 2000)
print(json.dumps(out))
"""


def _ultimo_json(texto: str):
    for linea in reversed((texto or "").strip().splitlines()):
        try:
            d = json.loads(linea.strip())
        except ValueError:
            continue
        return d
    return None


def trabajo_largo(codigo, gpu=False, tope_s=3600, sondeo_s=60, pedir=None, cred=None, reloj=None, dormir=None,
                  env=None, exigir_gpu=False) -> dict:
    """Como `trabajo`, pero en dos fases: arranca el código en segundo plano dentro de Colab y lo sondea con
    llamadas cortas (una sola `execute_code` larga la corta el punto MCP con 502). Siempre cierra lo que abre.
    El código del trabajo debe escribir su resultado final también en /content/mg_resultado.json."""
    reloj = reloj or time.monotonic
    dormir = dormir or time.sleep
    cred = cred or credencial(env)

    def ejecutor(sesion):
        t0 = reloj()
        r = llamar("execute_code", {"session": sesion, "executionId": str(uuid.uuid4()), "code": _ARRANQUE % {
            "trabajo": RUTA_TRABAJO, "codigo": codigo, "log": RUTA_LOG}}, pedir, cred)
        try:
            pid = int(str(r.get("stdout") or "").strip().splitlines()[-1])
        except (ValueError, IndexError):
            raise ErrorColab("no se pudo arrancar el trabajo en Colab: sin pid en la respuesta") from None
        fallos = 0
        matar = False
        while True:
            if not matar:
                dormir(sondeo_s)
                matar = reloj() - t0 >= tope_s
            try:
                x = llamar("execute_code", {"session": sesion, "executionId": str(uuid.uuid4()), "code": _SONDEO % {
                    "pid": pid, "matar": "True" if matar else "False", "resultado": RUTA_RESULTADO,
                    "log": RUTA_LOG}}, pedir, cred)
                d = _ultimo_json(str(x.get("stdout") or ""))
                if not isinstance(d, dict) or "vivo" not in d:
                    raise ErrorColab("sondeo: respuesta sin estado")
                fallos = 0
            except ErrorColab as e:
                fallos += 1
                if fallos >= MAX_FALLOS_SEGUIDOS:
                    raise ErrorColab("el sondeo falló %d veces seguidas: %s" % (fallos, e)) from None
                if matar and fallos >= 2:
                    raise ErrorColab("pasó del tope y no pude matar el proceso: %s" % e) from None
                continue
            if d["vivo"]:
                continue
            resultado = str(d.get("resultado") or "").strip()
            log = str(d.get("log") or "")
            if matar:
                return {"stdout": resultado, "stderr": log,
                        "executionError": "pasó del tope de %d s y se detuvo el proceso" % tope_s}
            if not resultado:
                return {"stdout": "", "stderr": log, "executionError": "el proceso terminó sin escribir resultado"}
            return {"stdout": resultado}

    return trabajo(codigo, gpu=gpu, tope_s=tope_s, pedir=pedir, cred=cred, exigir_gpu=exigir_gpu, reloj=reloj,
                   env=env, ejecutor=ejecutor)


def _seguro(f, defecto):
    try:
        return f()
    except Exception:  # noqa: BLE001
        return defecto


def _main(argv=None) -> int:
    p = argparse.ArgumentParser(description="Colab como medio de proceso bajo demanda")
    sub = p.add_subparsers(dest="cmd", required=True)
    sub.add_parser("estado")
    t = sub.add_parser("trabajo")
    t.add_argument("--archivo", required=True)
    t.add_argument("--sin-gpu", action="store_true")
    t.add_argument("--exigir-gpu", action="store_true")
    t.add_argument("--tope", type=int, default=TOPE_DEFECTO_S)
    a = p.parse_args(argv)
    if a.cmd == "estado":
        print(json.dumps(estado_medio(), ensure_ascii=False, indent=2))
        return 0
    with open(a.archivo, encoding="utf-8") as f:
        codigo = f.read()
    r = trabajo(codigo, gpu=not a.sin_gpu, tope_s=a.tope, exigir_gpu=a.exigir_gpu)
    print(json.dumps(r, ensure_ascii=False, indent=2))
    return 0 if r["ok"] else 1


if __name__ == "__main__":
    sys.exit(_main())
