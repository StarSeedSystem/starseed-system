#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""renovador-pasarelas · prueba cada pasarela con OCHO tokens y dice qué hacer.

    python3 scripts/puente/renovador-pasarelas.py            → informe en pantalla
    python3 scripts/puente/renovador-pasarelas.py --telegram → además te lo manda
    python3 scripts/puente/renovador-pasarelas.py --abrir    → abre en el navegador
                                                               SOLO lo que pide una persona

Por qué existe (2026-09-16). El enjambre pasó un día «trabajando» sin escribir una línea:
sin clave, las pasarelas no dan error, dan SILENCIO, y el silencio se parece a un agente
pensando. Ocho tokens y dos segundos bastan para distinguir «no tengo llave» de «estoy
pensando», y eso es lo que antes costaba un día de suscripción de ChatGPT.

Lo que este agente NO hace, y no es un descuido:
  · no crea cuentas,
  · no escribe ni guarda ninguna clave,
  · no rellena formularios ni resuelve verificaciones.
Cuando hace falta una persona, abre la página o te deja el enlace, y tú pegas la clave
nueva en `~/.hermes/.env`. Después vuelve a probar y te confirma si quedó viva.

Las decisiones viven en `pasarelas.py` (puro, con pruebas). Aquí solo hay red y efectos.
"""

import argparse
import json
import os
import subprocess
import sys
import time
import urllib.error
import urllib.request

DIRECTORIO = os.path.dirname(os.path.abspath(__file__))
if DIRECTORIO not in sys.path:
    sys.path.insert(0, DIRECTORIO)

import pasarelas as P

INFORME = os.path.expanduser("~/.starseed/pasarelas-informe.json")

# Una pasarela, un modelo barato con el que probarla y la variable donde vive su clave.
# NUNCA el valor: solo el NOMBRE de la variable.
SONDAS = [
    # La neurona local (Ollama) es una pasarela más: OpenAI-compatible, sin clave,
    # sin cupo y sin red. Va primera porque nada puede dejarla sin créditos.
    ("neurona", "http://127.0.0.1:11434/v1", None, "qwen2.5:0.5b"),
    ("openrouter", "https://openrouter.ai/api/v1", "OPENROUTER_API_KEY", "nex-agi/nex-n2.5-pro:free"),
    # (2026-09-19) kimi-k3 y deepseek-v4-flash-0731 se cuelgan en NIM sin emitir (40 s
    # sin respuesta); nemotron-3-super contestó en 0,7 s. La sonda mide lo que escribe.
    # (1103 · S) nemotron-3-super da 404 desde el 02-11 y el panel daba a NVIDIA por «modelo fuera»: minimax-m3.1-flash
    # contesta en 1 s y escribe con opencode.
    ("nvidia", "https://integrate.api.nvidia.com/v1", "NVIDIA_API_KEY", "minimaxai/minimax-m3.1-flash"),
    # Gemini directo por su endpoint OpenAI-compatible. Se sonda con flash-lite a
    # propósito: los modelos con razonamiento (3.6-flash) devuelven contenido VACÍO a
    # 16 tokens y saldrían «mudos» sin estarlo. Hermes y opencode usan gemini-3.6-flash.
    ("google", "https://generativelanguage.googleapis.com/v1beta/openai", "GEMINI_API_KEY", "gemini-3.5-flash-lite"),
    ("groq", "https://api.groq.com/openai/v1", "GROQ_API_KEY", "openai/gpt-oss-20b"),
    ("xkiro", "https://api.xkiro.com/v1", "XKIRO_API_KEY", "qwen/qwen3-coder-plus:free"),
    ("tokenrouter", "https://api.tokenrouter.com/v1", "TOKENROUTER_API_KEY", "z-ai/glm-5.3-free"),
    ("aihubmix", "https://aihubmix.com/v1", "AIHUBMIX_API_KEY", "gpt-4o-mini"),
    # OJO: se sonda con un modelo que apinex SÍ sirve. Con `gpt-4o-mini` devolvía
    # 404 y lo clasificábamos «modelo_fuera» — es decir, «el modelo ya no existe»,
    # cuando la verdad era «la pasarela entera está esperando tu fichaje diario».
    # Con el modelo correcto sale el mensaje real y el informe te da el enlace.
    ("apinex", "https://apinex.bond/v1", "STARSEED_PASARELA_APINEX_KEY", "free/glm-5.3-flash"),
    ("deepseek", "https://api.deepseek.com/v1", "DEEPSEEK_API_KEY", "deepseek-v4-pro"),
    ("xai", "https://api.x.ai/v1", "XAI_API_KEY", "grok-4.6"),
    # (2026-09-19) Hugging Face tenía clave (HF_TOKEN) y no estaba en la rotación.
    ("huggingface", "https://router.huggingface.co/v1", "HF_TOKEN", "Qwen/Qwen2.5-72B-Instruct"),
    # FreeLLMAPI local: reparte entre todo lo gratuito; su clave la crea Alex en :3001.
    ("freellmapi", "http://127.0.0.1:3001/v1", "FREELLMAPI_KEY", "auto"),
    # abliteration.ai: 10 000 peticiones/día gratis, saldo USD, clave ABLITERATION_API_KEY
    ("abliteration", "https://api.abliteration.ai/v1", "ABLITERATION_API_KEY", "abliterated-model"),
    # Antigravity (agy): CLI con cuenta Google, modelos Gemini/Claude/GPT-OSS, sin clave API
    # Se sonda via medios_disponibles.clasificar_agy, no por HTTP directo.
    ("antigravity", "local", None, "gemini-4-carbon-medium"),
    # Ollama del A1: modelo privado qwen 4B en Oracle A1, sin clave, red local
    ("ollama-a1", "local", None, "qwen2.5:4b"),
    # Codex: suscripción ChatGPT, se gestiona vía cupo_codex.py (marca agotado 3 h)
    ("codex", "local", None, "gpt-4o"),
    # OpenCode Zen: modelos gratuitos vía opencode (glm-5.3-flash, deepseek-v4.1-flash, minimax-m3.1-flash, big-pickle)
    ("opencode-zen", "local", None, "glm-5.3-flash-free"),
    # Experiential Labs: modelos de decisión gratis (Jev, Clef Flash) y chat en promoción
    ("explabs", "https://api.experientiallabs.ai/v1", "EXPLABS_API_KEY", "jev-latest"),
]

ARCHIVOS_DE_CLAVES = ("~/.hermes/.env", "~/.starseed/env")

# ── modelos de frontera (Amazon Ergo, etc.) ──────────────────────────────
# Solo rutas gratuitas. Las de pago se listan como desactivadas y nunca se usan.
RAIZ = os.environ.get("STARSEED_ROOT") or os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
MODELOS_FRONTERA = os.path.join(RAIZ, "config", "modelos-frontera.json")
ESTADO_FRONTERA = os.path.expanduser("~/.starseed/modelos-frontera-activos.json")
ID_ERGO = "ergo"


def cargar_frontera(ruta=MODELOS_FRONTERA):
    """Lee config/modelos-frontera.json. Sin archivo o JSON roto: {}."""
    try:
        with open(ruta, encoding="utf-8") as f:
            return json.load(f)
    except (OSError, ValueError):
        return {}


def entrada_frontera(frontera, id_modelo=ID_ERGO):
    """La entrada de un modelo de frontera, o {}."""
    return (frontera or {}).get("frontera", {}).get(id_modelo, {}) or {}


def rutas_candidatas(entrada):
    """Las pasaderas donde buscar el modelo, en el orden del config."""
    return list(entrada.get("rutas_candidatas") or [])


def _compilar_patron(patron):
    """PURA: '/ergo/i' → re.compile('ergo', re.I). Sin delimiters: busca la subcadena."""
    import re as _re

    p = str(patron or "")
    if p.startswith("/") and p.count("/") >= 2:
        cuerpo, _, banderas = p[1:].rpartition("/")
        flags = 0
        for b in banderas:
            if b == "i":
                flags |= _re.IGNORECASE
            elif b == "m":
                flags |= _re.MULTILINE
        return _re.compile(cuerpo, flags)
    return _re.compile(p, _re.I)


def fila_gratis(fila):
    """PURA: ¿una fila de /v1/models es gratuita? Precio 0 declarado o id que lo dice."""
    p = fila.get("pricing") or {}
    try:
        prompt = float(p.get("prompt", 1))
        completion = float(p.get("completion", 1))
    except (TypeError, ValueError):
        prompt = completion = 1
    if prompt == 0 and completion == 0:
        return True
    mid = str(fila.get("id") or "").lower()
    return (
        fila.get("free") is True
        or "free" in mid.replace(":", "/").replace("-", "/").replace("_", "/").split("/")
    )


def ruta_exige_free(ruta):
    """PURA: openrouter solo se usa con ids que acaban en :free (nunca paga)."""
    return str(ruta or "").lower() == "openrouter"


def ergo_en_catalogo(datos, entrada, ruta=""):
    """PURA: de una respuesta /v1/models, las entradas que coinciden con el patrón de Ergo.

    Devuelve [{id, gratis, contexto}] ordenadas: gratis primero, más contexto primero.
    openrouter solo vale con sufijo :free; todo lo demás de esa pasarela se descarta.
    """
    patron = _compilar_patron(entrada.get("ids_buscar") or "/ergo/i")
    filas = (
        datos
        if isinstance(datos, list)
        else (datos or {}).get("data") or (datos or {}).get("models") or []
    )
    fuera = []
    for m in filas:
        if not isinstance(m, dict):
            continue
        mid = str(m.get("id") or m.get("model") or m.get("name") or "").strip()
        if not mid or not patron.search(mid):
            continue
        if ruta_exige_free(ruta) and not mid.endswith(":free"):
            continue  # openrouter: solo :free, nunca paga
        gratis = fila_gratis(m)
        if ruta_exige_free(ruta) and gratis:
            gratis = mid.endswith(":free")
        try:
            contexto = int(m.get("context_length") or 0)
        except (TypeError, ValueError):
            contexto = 0
        fuera.append({"id": mid, "gratis": gratis, "contexto": contexto})
    fuera.sort(key=lambda e: (not e["gratis"], -e["contexto"], e["id"]))
    return fuera


def leer_estado_frontera(ruta=ESTADO_FRONTERA):
    """Lee el estado de frontera activo. Sin archivo: {}."""
    try:
        with open(ruta, encoding="utf-8") as f:
            return json.load(f)
    except (OSError, ValueError):
        return {}


def escribir_estado_frontera(estado, ruta=ESTADO_FRONTERA):
    """Escribe el estado de frontera de forma atómica. Nunca guarda claves."""
    try:
        os.makedirs(os.path.dirname(ruta), exist_ok=True)
        tmp = ruta + ".tmp"
        with open(tmp, "w", encoding="utf-8") as f:
            json.dump(estado, f, ensure_ascii=False, indent=1)
        os.replace(tmp, ruta)
    except OSError:
        pass


def registrar_ergo_activo(ruta_pasarela, modelo_id, entrada, estado_path=ESTADO_FRONTERA):
    """Marca a Ergo como escritora activa en la ruta gratuita.

    Devuelve True si es la primera vez que se activa (o cambió de ruta/modelo).
    """
    estado = leer_estado_frontera(estado_path)
    prev = estado.get(ID_ERGO, {})
    primera = (
        not prev.get("activo")
        or prev.get("ruta") != ruta_pasarela
        or prev.get("modelo") != modelo_id
    )
    estado[ID_ERGO] = {
        "activo": True,
        "ruta": ruta_pasarela,
        "modelo": modelo_id,
        "gratis": True,
        "capacidad": "alta",
        "simultaneos": int(entrada.get("simultaneos") or 2),
        "detectado_en": time.strftime("%Y-%m-%d %H:%M:%S"),
    }
    escribir_estado_frontera(estado, estado_path)
    return primera


def _import_director_chat():
    try:
        import director_chat as _DC

        return _DC
    except Exception:
        return None


def avisar_ergo_activo(ruta_pasarela, modelo_id, primera_vez=False, director_chat=None):
    """Avisa en el canal principal SOLO la primera vez que se detecta Ergo gratis."""
    if not primera_vez:
        return
    dc = director_chat or _import_director_chat()
    if dc is None:
        return
    try:
        dc.publicar(
            "Ergo (Amazon) detectado en ruta gratuita %s: %s. Escritor activo para tareas de "
            "capacidad alta (varios archivos, horizonte largo, mucho contexto). Solo ruta gratis; "
            "las de pago nunca se usan." % (ruta_pasarela, modelo_id),
            de="renovador-pasarelas",
            rol="director",
            tipo="informe",
            canal="mando",
        )
    except Exception:
        pass


def entorno_con_claves():
    """Lee los archivos de claves a un dict. No imprime ni guarda ningún valor.

    Se leen línea a línea, NO con `source`: así una línea con comillas mal puestas
    estropea como mucho su propia variable. Esa comilla nos costó un día entero.
    """
    fuera = dict(os.environ)
    for ruta in ARCHIVOS_DE_CLAVES:
        ruta = os.path.expanduser(ruta)
        if not os.path.exists(ruta):
            continue
        try:
            with open(ruta, encoding="utf-8", errors="replace") as f:
                for linea in f:
                    linea = linea.strip()
                    if not linea or linea.startswith("#") or "=" not in linea:
                        continue
                    nombre, _, valor = linea.partition("=")
                    nombre = nombre.strip()
                    if nombre.startswith("export "):
                        nombre = nombre[len("export "):].strip()
                    valor = valor.strip()
                    if len(valor) >= 2 and valor[0] == valor[-1] and valor[0] in "\"'":
                        valor = valor[1:-1]
                    if nombre and valor:
                        fuera[nombre] = valor
        except Exception:
            continue
    return fuera


def _medio_ollama_a1():
    """E/S mínima (DIR1121H): el estado del Ollama del A1 según medios_disponibles, leído de ~/.starseed/oracle.json."""
    import medios_disponibles as _md
    with open(os.path.expanduser("~/.starseed/oracle.json"), encoding="utf-8") as f:
        return _md.clasificar_ollama_a1(json.load(f), time.time())


def _sondear_explabs(url, clave, modelo, segundos=25):
    """DIR1121H (2026-11-22, medido). Experiential Labs se usa para DECISIONES (Jev): `jev-latest` contesta 400 a un chat
    («This model supports native decisions, not chat. POST /v1/systemone…»), eso se clasificaba como «caída» y le pedía a
    Alex «mira su panel» con la pasarela viva. Se sonda por su contrato real: una decisión mínima (coste 0)."""
    if not clave:
        return 401, "no hay clave en el entorno para esta pasarela", False
    cuerpo = json.dumps({"model": modelo, "state": "Sonda de salud de la pasarela.",
                         "questions": {"viva": {"type": "noul", "instructions": "¿Recibes esta sonda? Responde sí."}}}).encode("utf-8")
    peticion = urllib.request.Request(url.rstrip("/") + "/systemone", data=cuerpo, headers={
        "Authorization": "Bearer %s" % clave, "Content-Type": "application/json",
        "Accept": "application/json", "User-Agent": "starseed-renovador/1.0"})
    try:
        with urllib.request.urlopen(peticion, timeout=segundos) as r:
            texto = r.read().decode("utf-8", "replace")
            try:
                viva = isinstance(json.loads(texto).get("answers"), dict)
            except Exception:
                viva = False
            return r.status, texto[:400], viva
    except urllib.error.HTTPError as e:
        return e.code, e.read().decode("utf-8", "replace")[:400], False
    except Exception as e:
        return 0, "%s: %s" % (type(e).__name__, e), False


def sondear(url, clave, modelo, segundos=25, nombre=None):
    """Ocho tokens. Devuelve (http, cuerpo_recortado, hubo_tokens).

    Proveedores especiales (url="local") se manejan sin HTTP:
    - antigravity: usa CLI agy, se clasifica via medios_disponibles
    - ollama-a1: endpoint remoto en A1, sin clave
    - codex: se gestiona vía cupo_codex.py (marca agotado 3 h)
    - opencode-zen: modelos gratuitos vía opencode, sin clave
    - explabs: pasarela con clave EXPLABS_API_KEY
    """
    # Proveedores sin sonda HTTP estándar
    if url == "local":
        return _sondear_local(nombre, modelo, segundos)
    if nombre == "explabs":
        return _sondear_explabs(url, clave, modelo, segundos)

    if not clave and not url.startswith("http://127.0.0.1"):
        # Sin llave no es «lenta»: es exactamente el caso que hay que renovar.
        return 401, "no hay clave en el entorno para esta pasarela", False
    cuerpo = json.dumps({
        "model": modelo,
        "messages": [{"role": "user", "content": "di ok"}],
        "max_tokens": 16,
    }).encode("utf-8")
    # El User-Agent NO es decorativo: con el de urllib por defecto, groq, xkiro y apinex
    # devolvían 403 a los 0,2 s (Cloudflare) y el informe acusaba a las claves de estar
    # caducadas cuando estaban perfectas. Un agente que miente así es peor que ninguno.
    cabeceras = {"Authorization": "Bearer %s" % (clave or "local"),
                 "Content-Type": "application/json",
                 "Accept": "application/json",
                 "User-Agent": "starseed-renovador/1.0"}
    try:
        import openrouter as _orr
        cabeceras = _orr.cabeceras(url, cabeceras)    # (2026-09-20) atribución de app en OpenRouter
    except Exception:
        pass
    peticion = urllib.request.Request(
        url.rstrip("/") + "/chat/completions", data=cuerpo, headers=cabeceras)
    try:
        with urllib.request.urlopen(peticion, timeout=segundos) as r:
            texto = r.read().decode("utf-8", "replace")
            # Vale con que devuelva una respuesta formada. Exigir texto visible daba
            # falsos muertos: un modelo de razonamiento se gasta los ocho tokens
            # pensando y deja `content` vacío — pero la pasarela ha funcionado.
            try:
                d = json.loads(texto)
                opciones = d.get("choices") or []
                viva = bool(opciones) and not d.get("error")
            except Exception:
                viva = False
            return r.status, texto[:400], viva
    except urllib.error.HTTPError as e:
        try:
            return e.code, e.read().decode("utf-8", "replace")[:400], False
        except Exception:
            return e.code, "", False
    except Exception as e:
        # Incluye el silencio: conexión aceptada y ni un byte de vuelta.
        return 0, "%s: %s" % (type(e).__name__, e), False


def _sondear_local(nombre, modelo, segundos):
    """Sonda proveedores que no usan HTTP estándar."""
    import subprocess
    import time as _time

    if nombre == "antigravity":
        # DIR1121I (2026-11-22, medido): desde el 21-11 12:22 esta sonda contestaba «UnboundLocalError: cannot access
        # local variable 'os'» (26 pruebas seguidas): nunca ejecutó agy, y «te toca a ti» pedía «Antigravity: mira su
        # panel» con agy sano (23 modelos en 3 s). Además la ruta de reserva era la de un Linux (/home/alex) y cualquier
        # salida —también «Fetching available models...» sin sesión— contaba como viva.
        try:
            import re as _re
            import shutil
            binario = shutil.which("agy") or os.path.expanduser("~/.local/bin/agy")
            if not os.path.exists(binario):
                return 404, "agy no encontrado", False
            resultado = subprocess.run([binario, "models"], capture_output=True, text=True,
                                       timeout=max(int(segundos or 0), 60), stdin=subprocess.DEVNULL)
            lista = _re.findall(r"(?m)^[a-z0-9][a-z0-9.\-]*-(?:low|medium|high|xhigh)(?=\s|$)", resultado.stdout or "")
            if resultado.returncode == 0 and lista:
                return 200, "agy responde y lista modelos", True
            if resultado.returncode == 0:
                return 401, "agy sin sesión: no lista modelos (la sesión de Google la inicia Maggasukha con agy)", False
            return 503, "agy falló al listar modelos (rc=%s)" % resultado.returncode, False
        except subprocess.TimeoutExpired:
            return 0, "TimeoutError: timed out", False
        except Exception as e:
            return 0, "%s: %s" % (type(e).__name__, e), False

    if nombre == "ollama-a1":
        # DIR1121H (2026-11-22, medido): 10.0.0.1 es la red privada del A1; desde la Mac (192.168.0.x) no es el A1. Y como
        # la pasarela no lleva clave ni es localhost, `sondear` devolvía un 401 inventado → «renovar la clave», una acción
        # para Alex que no existe. El estado real lo da el A1 (medios_disponibles.clasificar_ollama_a1).
        try:
            m = _medio_ollama_a1() or {}
            estado_a1, detalle = str(m.get("estado") or ""), str(m.get("detalle") or "")
            if estado_a1 in ("listo", "usable"):
                return 200, "A1: %s" % (detalle or estado_a1), estado_a1 == "listo"
            return 503, "A1: %s" % (detalle or estado_a1 or "sin datos"), False
        except Exception as e:
            return 0, "%s: %s" % (type(e).__name__, e), False

    if nombre == "codex":
        # Codex: se gestiona vía cupo_codex.py; aquí solo verificamos si está marcado como agotado
        try:
            import cupo_codex
            marca = cupo_codex.leer()
            if cupo_codex.sigue_agotado(marca, _time.time()):
                return 429, marca.get("motivo", "cuota agotada"), False
            return 200, "codex disponible", True
        except Exception:
            # Si no se puede leer la marca, asumimos que está disponible
            return 200, "codex sin marca de agotamiento", True

    if nombre == "opencode-zen":
        # OpenCode Zen: modelos gratuitos sin clave, siempre disponibles si opencode está configurado
        # Verificar que opencode.json tiene los modelos zen
        try:
            # DIR1121I: aquí se volvía a importar `os` DENTRO de la función; eso lo hacía variable local de toda
            # ella y la rama de antigravity, que lo usa antes, reventaba con UnboundLocalError. Basta el del módulo.
            config_path = os.path.expanduser("~/.config/opencode/opencode.json")
            if os.path.exists(config_path):
                with open(config_path, encoding="utf-8") as f:
                    config = json.load(f)
                providers = config.get("provider", {})
                if "opencode" in providers or "zen" in str(config).lower():
                    return 200, "opencode-zen configurado", True
            return 404, "opencode-zen no configurado", False
        except Exception:
            return 200, "opencode-zen asumido disponible", True

    if nombre == "explabs":
        # Experiential Labs: pasarela con clave EXPLABS_API_KEY
        # Se sonda igual que las demás pero con su endpoint
        pass  # Se maneja en el flujo normal HTTP arriba

    return 404, "proveedor local desconocido: %s" % nombre, False


def pasada(segundos=25):
    entorno = entorno_con_claves()
    fuera = []
    for nombre, url, var, modelo in SONDAS:
        t0 = time.time()
        clave = entorno.get(var)
        http, cuerpo, tokens = sondear(url, clave, modelo, segundos, nombre=nombre)
        fila = {
            "clave": nombre,
            "modelo": modelo,
            "variable": var,                       # el NOMBRE, nunca el valor
            # DIR1121I: una pasarela SIN variable de clave (Ollama, agy, codex…) no «carece de clave»: no la usa.
            "tiene_clave": True if var is None else bool(clave),
            "http": http,
            "estado": P.clasificar(http, cuerpo, tokens, _consejero_jev()),
            "segundos": round(time.time() - t0, 1),
            "mensaje": "" if tokens else P.extraer_mensaje_error(cuerpo),
        }
        # (SES1122A, medido el 22-11) Un id retirado no condena a la pasarela: se pide su
        # catálogo y se repite UNA vez con un gratuito vigente. Si no hay candidato, la
        # medida original se queda tal cual; nunca se inventa un modelo.
        if fila["estado"] == P.MODELO_FUERA:
            vigente = _modelo_vigente(nombre, url, clave, modelo, segundos)
            if vigente:
                http, cuerpo, tokens = sondear(url, clave, vigente, segundos, nombre=nombre)
                fila["modelo_anterior"] = modelo
                fila["modelo"] = vigente
                fila["http"] = http
                fila["estado"] = P.clasificar(http, cuerpo, tokens, _consejero_jev())
                fila["segundos"] = round(time.time() - t0, 1)
                fila["mensaje"] = "" if tokens else P.extraer_mensaje_error(cuerpo)
        fuera.append(fila)
        if nombre == "openrouter" and fuera[-1]["estado"] in P.UTILIZABLES:
            ids = openrouter_gratuitos(_catalogo_openrouter())
            if ids:
                fuera[-1]["modelos_extra"] = ids
                try:
                    json.dump({"t": time.strftime("%Y-%m-%d %H:%M:%S"), "modelos": ids},
                              open(GRATUITOS_OPENROUTER, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
                except OSError:
                    pass

        if nombre == "google" and fuera[-1]["estado"] in P.UTILIZABLES:
            catalogo = _catalogo_gemini(clave, segundos)
            ids = modelos_gratis_gemini(catalogo)
            if ids:
                ids_str = [m["id"] for m in ids]
                fuera[-1]["modelos_extra"] = ids_str
                try:
                    GRATUITOS_GEMINI = os.path.expanduser("~/.starseed/gemini-gratuitos.json")
                    json.dump({"t": time.strftime("%Y-%m-%d %H:%M:%S"), "modelos": ids_str},
                              open(GRATUITOS_GEMINI, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
                except OSError:
                    pass

    # Frontera: en cada pasada, buscar Ergo en los catálogos de las pasaderas candidatas.
    # Cuando aparece una ruta GRATIS, se activa como escritora para tareas de capacidad «alta»,
    # respetando cuotas (sólo pasaderas que escriben). Las de pago nunca se activan.
    try:
        frontera = cargar_frontera()
        entrada = entrada_frontera(frontera, ID_ERGO)
        if entrada:
            rutas = {str(r).lower() for r in rutas_candidatas(entrada)}
            for nombre, url, var, _modelo in SONDAS:
                if str(nombre).lower() not in rutas or not str(url or "").startswith("http"):
                    continue
                clave = entorno.get(var)
                datos = _catalogo_pasarela(url, clave, segundos)
                if datos is None:
                    continue
                encontrados = ergo_en_catalogo(datos, entrada, ruta=nombre)
                gratis = [e for e in encontrados if e["gratis"]]
                if not gratis:
                    continue
                fila_estado = next(
                    (f for f in fuera if str(f.get("clave")).lower() == str(nombre).lower()),
                    None,
                )
                if fila_estado is None or fila_estado.get("estado") not in P.UTILIZABLES:
                    continue  # sin cupo, caída o sin clave: no se activa
                modelo_elegido = gratis[0]["id"]
                primera = registrar_ergo_activo(nombre, modelo_elegido, entrada)
                avisar_ergo_activo(nombre, modelo_elegido, primera)
                if primera:
                    fuera.append(
                        {
                            "clave": nombre,
                            "modelo": modelo_elegido,
                            "variable": var,
                            "tiene_clave": bool(clave),
                            "http": fila_estado.get("http") if fila_estado else 0,
                            "estado": P.ESCRIBE,
                            "segundos": 0.0,
                            "mensaje": "ergo en ruta gratuita: escritor activo para tareas de alta capacidad",
                        }
                    )
                break  # una sola ruta activa a la vez
    except Exception:
        pass
    return fuera


CATALOGO_OPENROUTER = "https://openrouter.ai/api/v1/models"
GRATUITOS_OPENROUTER = os.path.expanduser("~/.starseed/openrouter-gratuitos.json")


def openrouter_gratuitos(datos, n=10, contexto_min=32000):
    """Ids gratuitos (prompt y completion a 0) CON herramientas, los de más contexto primero.

    (2026-09-20) Alex recargó 10 $ en OpenRouter: eso desbloquea 1.000 peticiones diarias a
    sus modelos gratuitos, que cambian cada semana. Esta lista viaja en el informe como
    `modelos_extra` de la pasarela y `pasarelas.modelos_utiles` la mete en la rotación.
    Solo `:free`: un id de pago aquí gastaría el crédito de Alex sin que nadie lo pidiera."""
    fuera = []
    for m in (datos or {}).get("data") or []:
        p = m.get("pricing") or {}
        try:
            gratis = float(p.get("prompt") or 1) == 0 and float(p.get("completion") or 1) == 0
        except (TypeError, ValueError):
            gratis = False
        mid = str(m.get("id") or "")
        if not gratis or not mid.endswith(":free"):
            continue
        if "tools" not in (m.get("supported_parameters") or []):
            continue
        if int(m.get("context_length") or 0) < contexto_min:
            continue
        fuera.append((int(m.get("context_length") or 0), mid))
    return [mid for _, mid in sorted(fuera, reverse=True)[:n]]


def _catalogo_openrouter(segundos=20):
    try:
        with urllib.request.urlopen(urllib.request.Request(CATALOGO_OPENROUTER), timeout=segundos) as r:
            return json.load(r)
    except Exception:
        return None


CATALGO_GEMINI = "https://generativelanguage.googleapis.com/v1/models"


def modelos_gratis_gemini(datos, n=10, contexto_min=32000):
    """Los mejores modelos gratuitos de Gemini: flash antes que flash-lite; pro si es free.
    
    (AGY1201C-d1 Parte 1) Los modelos gratuitos de la API de Gemini van en modelos_extra
    de la pasarela google para que la flota capaz los use. Nunca modelos de pago.
    
    Reglas:
    - Precio 0 declarado (prompt=0, completion=0)
    - 'free' en el id (flash, flash-lite, pro si tiene free)
    - flash antes que flash-lite (el nombre contiene 'flash' pero no 'flash-lite')
    - mayor contexto primero entre modelos con mismo gratuito
    """
    filas = (datos or {}).get("data") or (datos or {}).get("models") or []
    gratuitos = []
    
    for m in filas:
        if not isinstance(m, dict):
            continue
        mid = str(m.get("id") or "").strip()
        if not mid or not mid.startswith("google/"):
            continue
        
        if not _modelo_es_gemini_gratuito(m, mid):
            continue
        
        try:
            contexto = int(m.get("context_length") or 0)
        except (TypeError, ValueError):
            contexto = 0
        
        gratuitos.append({"id": mid, "context_length": contexto})
    
    gratuitos.sort(key=lambda e: (
        _orden_prioridad_gemini(e["id"]),
        -e["context_length"],
        e["id"]
    ))
    return gratuitos[:n]


def _modelo_es_gemini_gratuito(fila, mid):
    """PURA: ¿este id de Gemini se puede usar sin pagar?"""
    p = fila.get("pricing") or {}
    try:
        if p and float(p.get("prompt") or 1) == 0 and float(p.get("completion") or 1) == 0:
            return True
    except (TypeError, ValueError):
        pass
    
    piezas = mid.lower().replace(":", "/").replace("-", "/").replace("_", "/").split("/")
    return "free" in piezas


def _orden_prioridad_gemini(mid):
    """Prioridad para ordenar modelos gratuitos de Gemini.
    
    flash > flash-lite > otros gratuitos
    Devuelve un número: menor = mejor prioridad.
    """
    mid_lower = mid.lower()
    if "flash" in mid_lower and "lite" not in mid_lower:
        return 0
    if "lite" in mid_lower:
        return 1
    return 2


def _catalogo_gemini(clave, segundos=20):
    """GET <url>/models de la API de Gemini. Devuelve el JSON o None.
    
    Usa el endpoint oficial de Google AI Studio, no el OpenAI-compatible.
    """
    if not clave:
        return None
    url = "%s?key=%s" % (CATALGO_GEMINI, clave)
    try:
        with urllib.request.urlopen(urllib.request.Request(url, headers={
            "Accept": "application/json",
            "User-Agent": "starseed-renovador/1.0"
        }), timeout=segundos) as r:
            return json.load(r)
    except Exception:
        return None


def _catalogo_pasarela(url, clave, segundos=20):
    """GET <url>/models con la clave de ESA pasarela. Devuelve el JSON o None.

    (SES1122A) Sirve para saber qué ids existen hoy cuando la sonda choca con uno retirado.
    La clave viaja en la cabecera, nunca se imprime ni se guarda."""
    cabeceras = {"Accept": "application/json", "User-Agent": "starseed-renovador/1.0"}
    if clave:
        cabeceras["Authorization"] = "Bearer %s" % clave
    try:
        import openrouter as _orr
        cabeceras = _orr.cabeceras(url, cabeceras)
    except Exception:
        pass
    peticion = urllib.request.Request(url.rstrip("/") + "/models", headers=cabeceras)
    try:
        with urllib.request.urlopen(peticion, timeout=segundos) as r:
            return json.load(r)
    except Exception:
        return None


def _modelo_vigente(nombre, url, clave, anterior, segundos=20):
    """El sustituto gratuito del modelo retirado, o "" si la pasarela no da catálogo.

    OpenRouter ya tiene su lector propio (`openrouter_gratuitos`); el resto usa la regla
    pura de `pasarelas.elegir_modelo_gratuito`. Las pasarelas locales no tienen catálogo
    HTTP que pedir y se quedan como están."""
    if not url or url == "local" or not str(url).startswith("http"):
        return ""
    datos = _catalogo_pasarela(url, clave, segundos)
    if datos is None:
        return ""
    if nombre == "openrouter":
        return (next((m for m in openrouter_gratuitos(datos) if m != anterior), "")
                or P.elegir_modelo_gratuito(datos, anterior))
    return P.elegir_modelo_gratuito(datos, anterior)


def _consejero_jev():
    """(2026-09-20) Jev clasifica el error que ninguna pista conoce; sin clave, None."""
    try:
        import jev

        if not jev.activo():
            return None

        def consejo(http, cuerpo, opciones):
            r = jev.elegir({"http": http, "cuerpo_de_error": cuerpo},
                           "¿Qué le pasa a esta pasarela de modelos según su respuesta de error?", opciones)
            return (r[0], r[2]) if r else None
        return consejo
    except Exception:
        return None


def racha_de_caida(anterior, nueva, ahora):
    """PURA: calcula racha de caídas para una pasarela.

    anterior: dict previo de la pasarela o None
    nueva: dict con al menos 'estado'
    ahora: str 'YYYY-MM-DD HH:MM'
    Devuelve dict con 'caidas_seguidas' y 'caida_desde'.
    """
    estado_nuevo = str(nueva.get('estado') or '')
    es_caida = estado_nuevo == P.CAIDA
    if not es_caida:
        return {'caidas_seguidas': 0, 'caida_desde': ''}
    # es caída
    anterior_estado = str(anterior.get('estado') or '') if anterior else ''
    caidas_prev = int(anterior.get('caidas_seguidas') or 0) if anterior else 0
    caida_desde_prev = anterior.get('caida_desde') if anterior else ''
    if anterior_estado == P.CAIDA and caidas_prev > 0 and caida_desde_prev:
        return {'caidas_seguidas': caidas_prev + 1, 'caida_desde': caida_desde_prev}
    return {'caidas_seguidas': 1, 'caida_desde': ahora}


def guardar(resultados):
    try:
        os.makedirs(os.path.dirname(INFORME), exist_ok=True)
        # leer informe anterior para la racha
        anterior_por_clave = {}
        try:
            with open(INFORME, encoding="utf-8") as f:
                informe_prev = json.load(f) or {}
                for p in informe_prev.get("pasarelas") or []:
                    clave = str(p.get("clave") or "")
                    if clave:
                        anterior_por_clave[clave] = p
        except Exception:
            informe_prev = {"pasarelas": []}
        ahora_str = time.strftime("%Y-%m-%d %H:%M")
        nuevos = []
        for r in resultados or []:
            clave = str(r.get("clave") or "")
            anterior = anterior_por_clave.get(clave)
            racha = racha_de_caida(anterior, r, ahora_str)
            r2 = dict(r)
            r2["caidas_seguidas"] = racha["caidas_seguidas"]
            r2["caida_desde"] = racha["caida_desde"]
            nuevos.append(r2)
        tmp = INFORME + ".tmp"
        with open(tmp, "w", encoding="utf-8") as f:
            json.dump({"t": time.strftime("%Y-%m-%d %H:%M:%S"), "pasarelas": nuevos},
                      f, ensure_ascii=False, indent=2)
        os.replace(tmp, INFORME)
    except Exception:
        pass


def abrir(enlaces):
    """Abre en el navegador SOLO lo que necesita a una persona delante."""
    for e in enlaces:
        try:
            subprocess.run(["open", e], timeout=15, capture_output=True)
        except Exception:
            pass
    return enlaces


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--telegram", action="store_true", help="manda el informe al chat")
    ap.add_argument("--abrir", action="store_true", help="abre las páginas que piden una persona")
    ap.add_argument("--segundos", type=int, default=25, help="margen por sonda")
    args = ap.parse_args()

    resultados = pasada(args.segundos)
    guardar(resultados)
    texto = P.informe(resultados)
    print(texto)

    pendientes = P.para_abrir(resultados)
    sin_clave = [r for r in resultados if not r["tiene_clave"]]
    if sin_clave:
        print("\nSin clave configurada (la creas tú; yo no abro cuentas):")
        for r in sin_clave:
            ficha = P.CATALOGO.get(r["clave"], {})
            print("   %-12s %s  → %s" % (r["clave"], r["variable"], ficha.get("enlace", "")))
            if ficha.get("enlace") and ficha["enlace"] not in pendientes:
                pendientes.append(ficha["enlace"])

    if args.abrir and pendientes:
        abrir(pendientes)
        print("\nAbiertas en el navegador: %d página(s)." % len(pendientes))
    elif pendientes:
        print("\nPáginas que piden tus manos (lánzalo con --abrir para abrirlas):")
        for e in pendientes:
            print("   %s" % e)

    if args.telegram:
        try:
            import desatascar
            extra = ("\n\nPara renovar:\n" + "\n".join(pendientes)) if pendientes else ""
            print("aviso enviado:" , desatascar.avisar_por_telegram(texto + extra))
        except Exception as e:
            print("no pude avisar por Telegram: %s" % type(e).__name__)

    vivas = [r for r in resultados if r["estado"] == P.ESCRIBE]
    return 0 if vivas else 1


if __name__ == "__main__":
    sys.exit(main())
