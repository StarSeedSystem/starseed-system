#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""voces_referencia · Voces de referencia (temp track) del taller de producción (TPR1201A · 06 · voces).

Lee el manifiesto de «06 Assets» (lista `voces`: personalidad, texto, escena), fija para cada
personalidad de Astraura una RECETA DE VOZ CONSTANTE (timbre y carácter no cambian entre escenas)
y sintetiza la locución con los motores de voz del OS: el daemon local OmniVoice (`127.0.0.1:4500`)
primero y el daemon de Astraura (`127.0.0.1:4444`) como relevo. Deja WAV y MP3 por escena, la
biblia de voces, el guion de locución y las licencias registradas.

Regla del área: gratis primero (daemon local) y relevo automático; la nube solo si la dirección
la declara con `ASTRAURA_CLOUD_URL`. OmniVoice es
CC-BY-NC 4.0: sirve para temp track en canal sin monetizar; para un canal monetizado se declara y se
usa un motor comercial con su licencia. Las pruebas no tocan la red (se inyecta el sintetizador).

Uso:
    python3 voces_referencia.py --manifiesto <salida.json>
    python3 voces_referencia.py --generar <manifiesto.json> <salida>
    python3 voces_referencia.py --material <plan> <caso> <clave>
    python3 voces_referencia.py --autoprueba
"""
from __future__ import annotations

import hashlib
import json
import os
import re
import shutil
import subprocess
import sys
import time
import unicodedata
import urllib.request
import wave

DAEMON_VOZ = "http://127.0.0.1:4500"          # OmniVoice crudo (nivel estudio/alta)
DAEMON_ASTRAURA = "http://127.0.0.1:4444"     # daemon de Astraura (pool de tts-server)
UA = "StarSeed-MetaGenesis-voces/1.0"
TALLER = os.path.abspath(os.path.expanduser(
    os.environ.get("STARSEED_TALLER") or os.path.join(os.path.expanduser("~/.starseed/produccion"), "taller")))
SUBCARPETA = "voces-referencia"
LICENCIA_LIBRE = "OmniVoice · CC-BY-NC 4.0 (canal sin monetizar). Para monetizar, motor comercial con licencia."
NIVEL_DEFECTO = "alta"
#: Los cuatro niveles del motor único «Voz StarSeed»; una referencia se sintetiza en el mejor
#: que el daemon local pueda sostener, con el MISMO timbre al degradar.
NIVELES = ("estudio", "alta", "ligera", "minima")
MOTOR = "Voz StarSeed"

#: Catálogo de recetas del OS (fuente: `src/lib/aurora/timbres-catalogo.ts`). Cada personalidad
#: hereda UNA receta fija; el timbre no cambia al cambiar de escena ni de nivel.
TIMBRES = {
    "fem-aurora": {"nombre": "Aurora", "genero": "femenina", "caracter": "Cálida, cercana y natural",
                   "voz": "ef_dora", "speed": 1.0, "instruct": "female, young adult, moderate pitch"},
    "fem-luna": {"nombre": "Luna", "genero": "femenina", "caracter": "Luminosa y expresiva",
                 "voz": "ef_dora", "speed": 1.14, "instruct": "female, young adult, high pitch"},
    "fem-vega": {"nombre": "Vega", "genero": "femenina", "caracter": "Profunda y envolvente",
                 "voz": "ef_dora", "speed": 0.86, "instruct": "female, middle-aged, low pitch"},
    "fem-iris": {"nombre": "Iris", "genero": "femenina", "caracter": "Ágil, viva y despierta",
                 "voz": "ef_dora", "speed": 1.28, "instruct": "female, teenager, very high pitch"},
    "masc-orion": {"nombre": "Orión", "genero": "masculina", "caracter": "Grave y sereno",
                   "voz": "em_alex", "speed": 0.94, "instruct": "male, middle-aged, low pitch"},
    "masc-atlas": {"nombre": "Atlas", "genero": "masculina", "caracter": "Rotundo y solemne",
                   "voz": "em_santa", "speed": 0.86, "instruct": "male, elderly, very low pitch"},
    "masc-hermes": {"nombre": "Hermes", "genero": "masculina", "caracter": "Cercano y conversacional",
                    "voz": "em_alex", "speed": 1.18, "instruct": "male, young adult, moderate pitch"},
    "masc-kepler": {"nombre": "Kepler", "genero": "masculina", "caracter": "Suave y reflexivo",
                    "voz": "em_santa", "speed": 1.02, "instruct": "male, middle-aged, moderate pitch"},
    "neu-zenit": {"nombre": "Zenit", "genero": "neutra", "caracter": "Equilibrado y claro",
                  "voz": "em_alex", "speed": 1.06, "instruct": "young adult, moderate pitch"},
    "neu-eco": {"nombre": "Eco", "genero": "neutra", "caracter": "Sereno, sin marca",
                "voz": "ef_dora", "speed": 0.92, "instruct": "middle-aged, low pitch, whisper"},
    "neu-nova": {"nombre": "Nova", "genero": "neutra", "caracter": "Brillante y despierto",
                 "voz": "em_alex", "speed": 1.22, "instruct": "teenager, high pitch"},
    "neu-solis": {"nombre": "Solis", "genero": "neutra", "caracter": "Amplio y calmado",
                  "voz": "em_santa", "speed": 1.1, "instruct": "elderly, very low pitch"},
}

#: Personalidades de Astraura / nombres del OS → receta del catálogo. La voz y el carácter de una
#: misma personalidad son SIEMPRE los mismos, escena tras escena.
ALIAS = {
    "aurora": "fem-aurora", "alita": "fem-aurora", "hermione": "fem-aurora",
    "mentora": "fem-vega", "mentora sabia": "fem-vega", "atenea": "fem-vega", "mnemosyne": "fem-vega",
    "complice": "fem-luna", "complice creativa": "fem-luna", "kallisti": "fem-luna", "luna": "fem-luna",
    "analista": "neu-zenit", "analista precisa": "neu-zenit", "astraura": "neu-zenit",
    "astraura prime": "neu-zenit", "zenit": "neu-zenit",
    "guardiana": "neu-eco", "guardiana serena": "neu-eco", "eco": "neu-eco",
    "exploradora": "neu-nova", "exploradora curiosa": "neu-nova", "nova": "neu-nova",
    "poeta": "fem-iris", "poeta ciberdelica": "fem-iris", "iris": "fem-iris",
    "orion": "masc-orion", "atlas": "masc-atlas", "hephaestus": "masc-atlas",
    "hermes": "masc-hermes", "kepler": "masc-kepler", "logos": "masc-kepler",
    "oneiros": "neu-solis", "solis": "neu-solis", "vega": "fem-vega",
}


def sin_acentos(texto):
    """Minúsculas, sin acentos y sin signos, para casar nombres. PURA."""
    plano = unicodedata.normalize("NFKD", str(texto or ""))
    plano = "".join(c for c in plano if not unicodedata.combining(c))
    return re.sub(r"[^a-z0-9]+", " ", plano.lower()).strip()


def seguro(nombre):
    """Nombre de archivo/carpeta seguro. PURA."""
    return re.sub(r"[^A-Za-z0-9._-]+", "_", str(nombre or "x")).strip("_")[:80] or "x"


def semilla(timbre_id):
    """Semilla estable (mismo timbre → mismo muestreo) sin depender de `hash()`. PURA."""
    return int(hashlib.sha1(str(timbre_id).encode("utf-8")).hexdigest()[:8], 16) % 2147483647


def receta_voz(personalidad):
    """Receta de voz CONSTANTE para una personalidad de Astraura. PURA.

    Acepta el id del timbre (`fem-aurora`), su nombre (`Aurora`) o el nombre de una personalidad
    del OS (`Mentora Sabia`, `Hermione`, `Guardiana Serena`…). Si no se reconoce, usa Zenit.
    """
    crudo = sin_acentos(personalidad)
    timbre_id = None
    if crudo in ALIAS:
        timbre_id = ALIAS[crudo]
    elif crudo.replace(" ", "-") in TIMBRES:
        timbre_id = crudo.replace(" ", "-")
    else:
        for clave, destino in ALIAS.items():
            if clave and clave in crudo:
                timbre_id = destino
                break
    timbre_id = timbre_id or "neu-zenit"
    t = TIMBRES[timbre_id]
    return {"timbre_id": timbre_id, "id": timbre_id, "nombre": t["nombre"], "genero": t["genero"],
            "caracter": t["caracter"], "voz": t["voz"], "speed": t["speed"], "instruct": t["instruct"],
            "seed": semilla(timbre_id), "nivel": NIVEL_DEFECTO, "motor": "OmniVoice (Voz StarSeed)"}


def licencia_para(monetizado=False):
    """Licencia registrada según el uso del canal. PURA.

    OmniVoice (CC-BY-NC 4.0) solo vale para temp track en canal sin monetizar; si el canal
    monetiza, se declara y se exige un motor comercial con su licencia.
    """
    if monetizado:
        return {"motor": "comercial (por elegir)", "licencia": "comercial",
                "uso": "canal monetizado",
                "texto": "OmniVoice es CC-BY-NC 4.0 y no cubre un canal monetizado: usar un motor "
                         "comercial (o una licencia comercial explícita) antes de publicar."}
    return {"motor": "OmniVoice (StarSeed OS)", "licencia": "CC-BY-NC 4.0", "uso": "canal sin monetizar",
            "texto": LICENCIA_LIBRE}


def es_wav(datos):
    """¿Los bytes son un WAV PCM válido? PURA."""
    if not datos or len(datos) < 44:
        return False
    return datos[:4] == b"RIFF" and datos[8:12] == b"WAVE" and b"data" in datos[:64]


def nombre_archivo(escena, timbre_id, indice=None):
    """Nombre estable y seguro para una locución: `<escena>_<timbre>` (con índice si se repite). PURA."""
    base = "%s_%s" % (seguro(escena or "esc01"), seguro(timbre_id or "neu-zenit"))
    return base + ("" if indice in (None, "") else "_%02d" % int(indice))


def _texto(valor):
    return str(valor or "").strip()


def voz_desde_manifiesto(man):
    """Normaliza la lista `voces` del manifiesto de 06 en entradas listas para sintetizar. PURA.

    Cada entrada conserva la personalidad pedida y añade la receta fija (timbre, carácter, voz,
    velocidad, instruct y semilla) y su escena. Se descartan las entradas sin texto. No inventa
    voces: un manifiesto sin `voces` devuelve `[]`.
    """
    crudas = []
    if isinstance(man, dict):
        if isinstance(man.get("voces"), list):
            crudas = man["voces"]
        elif isinstance(man.get("assets"), dict) and isinstance(man["assets"].get("voces"), list):
            crudas = man["assets"]["voces"]
    salida = []
    for i, v in enumerate(crudas):
        if not isinstance(v, dict):
            continue
        texto = _texto(v.get("texto") or v.get("text"))
        if not texto:
            continue
        persona = _texto(v.get("personalidad") or v.get("personaje") or v.get("voz") or v.get("timbre_id"))
        r = receta_voz(persona)
        entrada = dict(r)
        entrada.update({
            "id": _texto(v.get("id")) or "%s-%02d" % (r["timbre_id"], i + 1),
            "personalidad": persona or r["nombre"],
            "texto": texto,
            "escena": _texto(v.get("escena")) or "esc01",
            "nivel": _texto(v.get("nivel")) or r["nivel"],
            "uso": _texto(v.get("uso")) or "temp-track",
        })
        salida.append(entrada)
    return salida


def agrupar_por_escena(entradas):
    """Agrupa entradas por escena conservando el orden. PURA."""
    grupos = {}
    for e in entradas or []:
        grupos.setdefault(e.get("escena") or "esc01", []).append(e)
    return grupos


#: Alias de compatibilidad con los nombres usados por otras partes del taller y sus pruebas.
voces_desde_manifiesto = voz_desde_manifiesto
receta_para = receta_voz
licencia_registrada = licencia_para
agrupar_voces_por_escena = agrupar_por_escena


def crear_manifiesto_voces(plan_id="PAZ1201", n=3):
    """Manifiesto de ejemplo (biblia mínima) cuando aún no hay uno de 06. No sale a la red."""
    voces = [
        {"id": "voz-1", "personalidad": "Aurora", "escena": "esc01",
         "caracter": "cálida, luminosa y resolutiva (arquetipo Alita)",
         "texto": "No esperes al colapso. Decide sin ruido con tu comunidad desde hoy."},
        {"id": "voz-2", "personalidad": "Mentora Sabia", "escena": "esc02",
         "caracter": "serena, estructurada y paciente",
         "texto": "El saber libre y la economía regenerativa florecen cuando compartimos el taller."},
        {"id": "voz-3", "personalidad": "Analista Precisa", "escena": "esc03",
         "caracter": "neutra, exacta y transparente",
         "texto": "Un exocórtex sereno acompaña desde el borde sin invadir tu centro."},
    ]
    for v in voces:
        r = receta_voz(v["personalidad"])
        v.update({"timbre_id": r["timbre_id"], "nombre": r["nombre"], "nivel": r["nivel"],
                  "voz": r["voz"], "instruct": r["instruct"], "speed": r["speed"], "seed": r["seed"]})
    return {"voces": voces, "licencia": LICENCIA_LIBRE,
            "licencias": [licencia_para(False)],
            "fuente": "Astraura 1.58-bit · StarSeed OS", "plan": "%s · Caso %02d" % (plan_id, int(n))}


def _http(url, cuerpo=None, timeout=120, metodo=None):
    """POST/GET a un motor de voz (daemon local o nube declarada). Devuelve (bytes, content-type)."""
    datos = json.dumps(cuerpo).encode("utf-8") if cuerpo is not None else None
    req = urllib.request.Request(url, data=datos, method=metodo or ("POST" if datos else "GET"),
                                 headers={"Content-Type": "application/json", "User-Agent": UA})
    with urllib.request.urlopen(req, timeout=timeout) as r:  # noqa: S310 (solo 127.0.0.1)
        return r.read(), r.headers.get("Content-Type", "")


def _daemon_vivo(base=DAEMON_ASTRAURA, timeout=3):
    """¿Responde el daemon de voz? Nunca lanza: apagado = `False`.

    Sirve tanto el daemon de Astraura (`/status`, JSON) como el tts-server crudo
    (`/health`, texto): cualquier respuesta HTTP 2xx cuenta como vivo.
    """
    for ruta in ("/status", "/health"):
        try:
            datos, _ = _http(base.rstrip("/") + ruta, timeout=timeout, metodo="GET")
        except Exception:  # noqa: BLE001
            continue
        if datos is None:
            return False
        try:
            cuerpo = json.loads(datos.decode("utf-8", "replace") or "{}")
        except ValueError:
            return True
        if isinstance(cuerpo, dict) and cuerpo.get("ok") is False:
            continue
        return True
    return False


#: Nombre público (el histórico con guion bajo es la implementación y se puede parchear en pruebas).
daemon_vivo = _daemon_vivo


def motores_de_voz():
    """Cadena ordenada de motores: local gratis primero y la nube de Astraura al final. PURA.

    La nube solo entra si `ASTRAURA_CLOUD_URL` está declarada (nunca una URL inventada) y
    jamás durante las pruebas (`STARSEED_PRUEBAS=1`): así una prueba no sale a la red.
    """
    motores = [(DAEMON_VOZ, "omnivoice-4500"), (DAEMON_ASTRAURA, "astraura-4444")]
    nube = str(os.environ.get("ASTRAURA_CLOUD_URL") or "").strip().rstrip("/")
    if nube and os.environ.get("STARSEED_PRUEBAS") != "1":
        motores.append((nube, "astraura-nube"))
    return motores


def cuerpo_tts(entrada):
    """Cuerpo que entiende el daemon de Astraura y OmniVoice. PURA."""
    return {"text": entrada.get("texto") or "", "lang": "Spanish",
            "personality": entrada.get("timbre_id") or "neu-zenit",
            "instruct": entrada.get("instruct") or "", "speed": entrada.get("speed") or 1.0,
            "pitch": entrada.get("pitch") or 1.0, "seed": entrada.get("seed") or 0,
            "response_format": "wav"}


def _sintetizar_en(base, entrada, timeout=150):
    """Pide la locución a un daemon concreto y devuelve bytes WAV o `None`."""
    try:
        datos, tipo = _http(base.rstrip("/") + "/tts", cuerpo_tts(entrada), timeout=timeout)
    except Exception:  # noqa: BLE001
        return None
    if es_wav(datos):
        return datos
    if "wav" in str(tipo).lower() and datos[:4] == b"RIFF":
        return datos
    return None


def sintetizar(entrada, salida=None, sintetizador=None):
    """Sintetiza una entrada con el motor local (4500 → 4444). Devuelve estado, motor y bytes.

    `sintetizador(entrada, salida)` permite inyectar un motor de prueba que escribe el WAV; así las
    pruebas no tocan la red ni dependen de que el daemon esté vivo. Nunca lanza.
    """
    if sintetizador is not None:
        try:
            r = sintetizador(entrada, salida)
        except Exception as e:  # noqa: BLE001
            return {"estado": "error", "motor": "inyectado", "datos": None, "error": str(e)[:160]}
        datos = r if isinstance(r, (bytes, bytearray)) else None
        if datos is None and salida and os.path.exists(salida):
            with open(salida, "rb") as f:
                datos = f.read()
        valido = es_wav(datos)
        if valido and salida:
            os.makedirs(os.path.dirname(salida) or ".", exist_ok=True)
            with open(salida, "wb") as f:
                f.write(datos)
        return {"estado": "ok" if valido else "error", "motor": "inyectado",
                "datos": bytes(datos) if valido else None}
    for base, motor in motores_de_voz():
        if not _daemon_vivo(base):
            continue
        datos = _sintetizar_en(base, entrada)
        if datos:
            if salida:
                os.makedirs(os.path.dirname(salida) or ".", exist_ok=True)
                with open(salida, "wb") as f:
                    f.write(datos)
            return {"estado": "ok", "motor": motor, "datos": datos}
    return {"estado": "daemon_off", "motor": None, "datos": None}


def generar_audio(voz, salida, sintetizador=None):
    """Genera el WAV de una voz y devuelve `"ok"`, `"daemon_off"` o `"error"`."""
    r = sintetizar(voz, salida, sintetizador=sintetizador)
    return {"ok": "ok", "daemon_off": "daemon_off"}.get(r["estado"], "error")


def crear_wav_falso(voz, salida, segundos=0.25, sr=24000):
    """Escribe un WAV PCM de silencio válido (marcador honesto para pruebas o respaldo)."""
    os.makedirs(os.path.dirname(salida) or ".", exist_ok=True)
    with wave.open(salida, "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(sr)
        w.writeframes(b"\x00\x00" * int(sr * float(segundos)))
    return salida


def mp3_lado_a_wav(wav, mp3):
    """Convierte un WAV a MP3 con ffmpeg/lame si están; devuelve `True` si el MP3 existe."""
    if not os.path.exists(wav):
        return False
    os.makedirs(os.path.dirname(mp3) or ".", exist_ok=True)
    for cmd in (["ffmpeg", "-y", "-loglevel", "error", "-i", wav, "-b:a", "192k", mp3],
                ["lame", "--silent", "-b", "192", wav, mp3]):
        if not shutil.which(cmd[0]):
            continue
        try:
            subprocess.run(cmd, check=False, capture_output=True, timeout=120)
        except Exception:  # noqa: BLE001
            continue
        if os.path.exists(mp3) and os.path.getsize(mp3) > 0:
            return True
    return False


def _leer(ruta, defecto=None):
    try:
        with open(ruta, encoding="utf-8") as f:
            return json.load(f)
    except Exception:  # noqa: BLE001
        return defecto


def _escribir(ruta, datos):
    os.makedirs(os.path.dirname(ruta) or ".", exist_ok=True)
    with open(ruta + ".tmp", "w", encoding="utf-8") as f:
        json.dump(datos, f, ensure_ascii=False, indent=1)
    os.replace(ruta + ".tmp", ruta)


def _log(*a):
    if os.environ.get("STARSEED_PRUEBAS") == "1":
        return
    try:
        os.makedirs(os.path.join(TALLER, "logs"), exist_ok=True)
        with open(os.path.join(TALLER, "logs", "voces-referencia.log"), "a", encoding="utf-8") as f:
            f.write(time.strftime("%m-%d %H:%M:%S ") + " ".join(str(x) for x in a) + "\n")
    except Exception:  # noqa: BLE001
        pass


def biblia_de_voces(entradas):
    """Receta constante por timbre, con las personalidades que lo usan. PURA."""
    biblia = {}
    for e in entradas or []:
        clave = e.get("timbre_id") or "neu-zenit"
        if clave not in biblia:
            biblia[clave] = {k: e.get(k) for k in ("timbre_id", "nombre", "genero", "caracter", "voz",
                                                   "speed", "instruct", "seed", "nivel")}
            biblia[clave]["personalidades"] = []
        persona = e.get("personalidad") or e.get("nombre")
        if persona and persona not in biblia[clave]["personalidades"]:
            biblia[clave]["personalidades"].append(persona)
    return list(biblia.values())


def _licencia_md(lic, monetizado):
    return ("# Licencia de las voces de referencia\n\n"
            "**Motor:** %s\n\n**Licencia:** %s\n\n**Uso:** %s\n\n%s\n\n"
            "- OmniVoice (CC-BY-NC 4.0) solo cubre temp track en canal **sin monetizar**.\n"
            "- Si el canal se monetiza, hay que sustituir por un motor comercial con licencia; "
            "este paquete lo declara en `licencias.json`.\n"
            "- `monetizado`: %s\n" % (lic["motor"], lic["licencia"], lic["uso"], lic["texto"],
                                      "sí" if monetizado else "no"))


def _generar_material(man, salida, sintetizador=None, convertir=None, monetizado=False):
    """Produce WAV/MP3 por escena, biblia, guion y licencias. Devuelve el inventario."""
    entradas = voz_desde_manifiesto(man)
    lic = licencia_para(monetizado)
    os.makedirs(os.path.join(salida, "wav"), exist_ok=True)
    os.makedirs(os.path.join(salida, "mp3"), exist_ok=True)
    _escribir(os.path.join(salida, "manifiesto.json"),
              {"voces": entradas, "licencia": lic["texto"], "licencias": [lic],
               "fuente": (man or {}).get("fuente") or "Astraura 1.58-bit · StarSeed OS",
               "plan": (man or {}).get("plan") or ""})
    with open(os.path.join(salida, "licencia.md"), "w", encoding="utf-8") as f:
        f.write(_licencia_md(lic, monetizado))
    total_clave = {}
    for e in entradas:
        k = (e.get("escena"), e.get("timbre_id"))
        total_clave[k] = total_clave.get(k, 0) + 1
    vistos, hechos = {}, []
    for e in entradas:
        k = (e.get("escena"), e.get("timbre_id"))
        vistos[k] = vistos.get(k, 0) + 1
        base = nombre_archivo(e.get("escena"), e.get("timbre_id"),
                              vistos[k] if total_clave[k] > 1 else None)
        wav = os.path.join(salida, "wav", base + ".wav")
        mp3 = os.path.join(salida, "mp3", base + ".mp3")
        r = sintetizar(e, wav, sintetizador=sintetizador)
        hecho = {"id": e.get("id"), "escena": e.get("escena"), "personalidad": e.get("personalidad"),
                 "timbre_id": e.get("timbre_id"), "caracter": e.get("caracter"),
                 "texto": e.get("texto"), "wav": "wav/%s.wav" % base, "mp3": None,
                 "motor": r.get("motor"), "estado": r.get("estado")}
        if r.get("estado") == "ok":
            if convertir is not None:
                try:
                    hecho["mp3"] = "mp3/%s.mp3" % base if convertir(wav, mp3) else None
                except Exception:  # noqa: BLE001
                    hecho["mp3"] = None
            elif mp3_lado_a_wav(wav, mp3):
                hecho["mp3"] = "mp3/%s.mp3" % base
        else:
            hecho["estado"] = r.get("estado") or "error"
        hechos.append(hecho)
    biblia = biblia_de_voces(entradas)
    _escribir(os.path.join(salida, "biblia_voces_astraura.json"),
              {"estado": "VOCES_REFERENCIA_ASTRAURA", "licencia": lic, "voces": biblia})
    _escribir(os.path.join(salida, "licencias.json"),
              {"global": lic, "monetizado": bool(monetizado), "por_voz": hechos})
    _escribir(os.path.join(salida, "indice.json"),
              {"voces": len(entradas), "generadas": sum(h["estado"] == "ok" for h in hechos),
               "mp3": sum(bool(h["mp3"]) for h in hechos), "escenas": sorted({h["escena"] for h in hechos}),
               "por_voz": hechos})
    filas = ["| Escena | Personalidad | Timbre | Carácter | Texto | WAV | MP3 |",
             "|---|---|---|---|---|---|---|"]
    for h in hechos:
        filas.append("| %s | %s | %s | %s | %s | %s | %s |" % (
            h["escena"], h["personalidad"], h["timbre_id"], h["caracter"],
            (h["texto"] or "")[:90], h["wav"] if h["estado"] == "ok" else "—", h["mp3"] or "—"))
    with open(os.path.join(salida, "guion_locucion.md"), "w", encoding="utf-8") as f:
        f.write("# Guion de locución · voces de referencia\n\n%s\n\n%s\n" %
                ("Motor: %s · Licencia: %s" % (lic["motor"], lic["licencia"]), "\n".join(filas)))
    pendientes = ["# Voces de referencia pendientes", "",
                  "Motor: %s · Licencia: %s (%s)" % (lic["motor"], lic["licencia"], lic["uso"]), ""]
    for h in hechos:
        if h["estado"] != "ok":
            pendientes.append("- %s · %s: %s (el daemon no respondió o falló)" %
                              (h["escena"], h["personalidad"], h["texto"][:90]))
    if not any(h["estado"] != "ok" for h in hechos):
        pendientes.append("Nada pendiente: todas las locuciones se sintetizaron.")
    with open(os.path.join(salida, "pendientes.md"), "w", encoding="utf-8") as f:
        f.write("\n".join(pendientes) + "\n")
    return {"entradas": len(entradas), "generadas": sum(h["estado"] == "ok" for h in hechos),
            "mp3": sum(bool(h["mp3"]) for h in hechos), "escenas": sorted({h["escena"] for h in hechos}),
            "fallos": [h for h in hechos if h["estado"] != "ok"], "por_voz": hechos,
            "biblia": biblia, "licencia": lic}


def crear_material_voces(man, salida, sintetizador=None, convertir=None, monetizado=False, **_extra):
    """Crea el paquete de voces en `salida` (WAV, MP3, biblia, guion y licencias). Devuelve `True`."""
    _generar_material(man, salida, sintetizador=sintetizador, convertir=convertir, monetizado=monetizado)
    return True


def producir_voces(man, out, n=None, etapa=None, sintetizador=None, convertir=None, monetizado=False, **_extra):
    """Productor del taller: deja `out/voces-referencia/` y devuelve `(resumen, índice Markdown)`."""
    salida = os.path.join(out, SUBCARPETA)
    info = _generar_material(man, salida, sintetizador=sintetizador, convertir=convertir,
                             monetizado=monetizado)
    escenas = ", ".join(info["escenas"]) or "—"
    pend = (" · %d pendientes (motor apagado o fallo; ver `indice.json`)"
            % len(info["fallos"])) if info["fallos"] else ""
    resumen = "%d voces de referencia en %d escena(s) · %d WAV · %d MP3 · licencia %s%s" % (
        info["entradas"], len(info["escenas"]), info["generadas"], info["mp3"],
        info["licencia"]["licencia"], pend)
    filas = ["| Escena | Personalidad | Timbre | Carácter | WAV | MP3 |", "|---|---|---|---|---|---|"]
    for h in info["por_voz"]:
        filas.append("| %s | %s | %s | %s | %s | %s |" % (
            h["escena"], h["personalidad"], h["timbre_id"], h["caracter"],
            h["wav"] if h["estado"] == "ok" else "—", h["mp3"] or "—"))
    indice = ("# Voces de referencia (temp track)\n\n%s\n\n"
              "Escenas: %s. Motor: %s. Licencia: **%s** (%s).\n\n"
              "Carpetas: `wav/` (locución a 24 kHz), `mp3/` (para revisión y montaje), "
              "`biblia_voces_astraura.json` (voz y carácter CONSTANTES por personalidad), "
              "`guion_locucion.md` (texto y escena), `licencias.json` (licencia registrada por voz).\n\n"
              "%s\n" % (resumen, escenas, info["licencia"]["motor"], info["licencia"]["licencia"],
                        info["licencia"]["uso"], "\n".join(filas)))
    _log("voces", info["entradas"], info["generadas"], info["mp3"], "de", n, etapa)
    return resumen, indice


def _autoprueba():
    """Corre las pruebas embebidas del módulo (sin red). Devuelve 0 si todo pasa."""
    import unittest
    previo = os.environ.get("STARSEED_PRUEBAS")
    os.environ["STARSEED_PRUEBAS"] = "1"
    try:
        suite = unittest.defaultTestLoader.loadTestsFromTestCase(PruebasVocesReferencia)
        return 0 if unittest.TextTestRunner(verbosity=2).run(suite).wasSuccessful() else 1
    finally:
        if previo is None:
            os.environ.pop("STARSEED_PRUEBAS", None)
        else:
            os.environ["STARSEED_PRUEBAS"] = previo


def main(argv):
    if not argv or "--help" in argv or "-h" in argv:
        print(__doc__)
        return 0
    if "--autoprueba" in argv:
        return _autoprueba()
    if "--manifiesto" in argv:
        i = argv.index("--manifiesto")
        destino = argv[i + 1] if i + 1 < len(argv) else "manifiesto_voces.json"
        _escribir(destino, crear_manifiesto_voces("PAZ1201", 3))
        print("Manifiesto creado: %s" % destino)
        return 0
    if "--generar" in argv:
        i = argv.index("--generar")
        if i + 2 >= len(argv):
            print("Uso: --generar <manifiesto.json> <salida>")
            return 1
        man = _leer(argv[i + 1], {}) or {}
        crear_material_voces(man, argv[i + 2])
        print("Material creado: %s" % argv[i + 2])
        return 0
    if "--material" in argv:
        i = argv.index("--material")
        plan = argv[i + 1] if i + 1 < len(argv) else "PAZ1201"
        n = int(argv[i + 2] if i + 2 < len(argv) else "3")
        clave = argv[i + 3] if i + 3 < len(argv) else "06"
        man = crear_manifiesto_voces(plan, n)
        out = os.path.join(TALLER, plan, "%02d" % n, clave, "material")
        resumen, _ = producir_voces(man, out, n=n, etapa=clave)
        print("Material creado: %s · %s" % (os.path.join(out, SUBCARPETA), resumen))
        return 0
    print(__doc__)
    return 1


import unittest  # noqa: E402  (solo para las pruebas embebidas, sin red)


class PruebasVocesReferencia(unittest.TestCase):
    """Pruebas del motor de voces de referencia, todas sin red (sintetizador inyectado)."""

    def setUp(self):
        import tempfile
        self._tmp = tempfile.TemporaryDirectory()
        self.tmp = self._tmp.name

    def tearDown(self):
        self._tmp.cleanup()

    def test_receta_constante_por_personalidad(self):
        a, b = receta_voz("Aurora"), receta_voz("aurora")
        self.assertEqual(a["timbre_id"], "fem-aurora")
        self.assertEqual(a["seed"], b["seed"])
        self.assertEqual(a["caracter"], b["caracter"])
        self.assertIn("OmniVoice", a["motor"])
        self.assertEqual(receta_voz("Mentora Sabia")["timbre_id"], "fem-vega")
        self.assertEqual(receta_voz("desconocida")["timbre_id"], "neu-zenit")

    def test_manifiesto_ejemplo_tiene_timbre_y_caracter(self):
        man = crear_manifiesto_voces("PAZ1201", 3)
        self.assertIn("voces", man)
        self.assertTrue(man["voces"])
        self.assertIn("OmniVoice", man["licencia"])
        self.assertIn("CC-BY-NC", man["licencia"])
        v = man["voces"][0]
        for campo in ("id", "nombre", "caracter", "texto", "timbre_id"):
            self.assertIn(campo, v)

    def test_voz_desde_manifiesto_normaliza_y_descarta_vacias(self):
        man = {"voces": [
            {"personalidad": "Aurora", "texto": "Hola.", "escena": "esc02"},
            {"personalidad": "Orión", "texto": ""},
            {"personalidad": "Guardiana Serena", "texto": "Cuido."},
        ]}
        entradas = voz_desde_manifiesto(man)
        self.assertEqual(len(entradas), 2)
        self.assertEqual(entradas[0]["escena"], "esc02")
        self.assertEqual(entradas[0]["timbre_id"], "fem-aurora")
        self.assertEqual(entradas[1]["escena"], "esc01")
        self.assertEqual(voz_desde_manifiesto({}), [])

    def test_agrupar_por_escena(self):
        grupos = agrupar_por_escena([{"escena": "a"}, {"escena": "a"}, {"escena": "b"}])
        self.assertEqual(len(grupos["a"]), 2)
        self.assertEqual(len(grupos["b"]), 1)

    def test_licencia_segun_monetizacion(self):
        self.assertIn("CC-BY-NC", licencia_para(False)["licencia"])
        self.assertIn("comercial", licencia_para(True)["licencia"])
        self.assertNotIn("CC-BY-NC", licencia_para(True)["licencia"])

    def test_es_wav_y_crear_wav_falso(self):
        wav = os.path.join(self.tmp, "x.wav")
        crear_wav_falso({}, wav)
        with open(wav, "rb") as f:
            self.assertTrue(es_wav(f.read()))
        self.assertFalse(es_wav(b"no soy audio"))

    def test_generar_audio_con_motor_inyectado(self):
        def falso(entrada, salida):
            crear_wav_falso(entrada, salida)
        wav = os.path.join(self.tmp, "v.wav")
        self.assertEqual(generar_audio({"texto": "Hola"}, wav, sintetizador=falso), "ok")
        self.assertTrue(os.path.exists(wav))

    def test_sintetizar_contra_daemon_local(self):
        import http.server
        import threading
        import wave as _wave
        from unittest import mock

        class Manejador(http.server.BaseHTTPRequestHandler):
            def log_message(self, *_a):
                pass

            def do_GET(self):
                self.send_response(200)
                self.send_header("Content-Type", "application/json")
                self.end_headers()
                self.wfile.write(b'{"ok": true, "ready": true}')

            def do_POST(self):
                self.rfile.read(int(self.headers.get("Content-Length") or 0))
                self.send_response(200)
                self.send_header("Content-Type", "audio/wav")
                self.end_headers()
                self.wfile.write(_wav_silencio())

        def _wav_silencio():
            import io as _io
            bruto = _io.BytesIO()
            with _wave.open(bruto, "wb") as w:
                w.setnchannels(1)
                w.setsampwidth(2)
                w.setframerate(24000)
                w.writeframes(b"\x00\x00" * 2400)
            return bruto.getvalue()

        servidor = http.server.HTTPServer(("127.0.0.1", 0), Manejador)
        hilo = threading.Thread(target=servidor.serve_forever, daemon=True)
        hilo.start()
        try:
            url = "http://127.0.0.1:%d" % servidor.server_address[1]
            with mock.patch.object(sys.modules[__name__], "DAEMON_VOZ", url), \
                 mock.patch.object(sys.modules[__name__], "DAEMON_ASTRAURA", "http://127.0.0.1:9"), \
                 mock.patch.dict(os.environ, {"STARSEED_PRUEBAS": "1"}):
                r = sintetizar({"texto": "Hola", "timbre_id": "neu-zenit"})
            self.assertEqual(r["estado"], "ok")
            self.assertEqual(r["motor"], "omnivoice-4500")
            self.assertTrue(es_wav(r["datos"]))
        finally:
            servidor.shutdown()
            servidor.server_close()

    def test_producir_voces_sin_red(self):
        def falso(entrada, salida):
            crear_wav_falso(entrada, salida)

        def convertir(wav, mp3):
            with open(mp3, "wb") as f:
                f.write(b"ID3\x04\x00\x00marcador-de-prueba")
            return True
        man = {"voces": [
            {"personalidad": "Aurora", "texto": "Uno.", "escena": "esc01"},
            {"personalidad": "Aurora", "texto": "Dos.", "escena": "esc01"},
            {"personalidad": "Analista Precisa", "texto": "Tres.", "escena": "esc02"},
        ], "plan": "prueba"}
        resumen, indice = producir_voces(man, self.tmp, sintetizador=falso, convertir=convertir)
        base = os.path.join(self.tmp, SUBCARPETA)
        self.assertEqual(len([n for n in os.listdir(os.path.join(base, "wav")) if n.endswith(".wav")]), 3)
        self.assertEqual(len([n for n in os.listdir(os.path.join(base, "mp3")) if n.endswith(".mp3")]), 3)
        self.assertTrue(os.path.exists(os.path.join(base, "biblia_voces_astraura.json")))
        self.assertTrue(os.path.exists(os.path.join(base, "licencias.json")))
        self.assertIn("3 voces", resumen)
        self.assertIn("Licencia", indice)
        biblia = _leer(os.path.join(base, "biblia_voces_astraura.json"))
        self.assertEqual({v["timbre_id"] for v in biblia["voces"]}, {"fem-aurora", "neu-zenit"})


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
