#!/usr/bin/env python3
"""Taller de producción de MetaGenesis (TPR1201 · 01-12-2026).

Maggasukha (01-12 22:42): «los próximos pasos se desarrollaron en un documento del folder de cada paso; se aprueba que se
desarrolle el CONTENIDO de cada paso […] con los folders de la biblioteca del proyecto, que deben contener múltiples formatos
de archivo para cada caso de producción: bocetos animados con Blender, referencias literales de todo tipo con su formato
preparado para el vídeo, assets conseguidos y desarrollados con Blender y preparados para producción profesional con
Higgsfield…».

Los talleres de dirección escriben el PLAN de cada etapa (un Doc). Este taller lo convierte en MATERIAL:
  1. Un agente (Gemini 4 por Antigravity) extrae del Doc aprobado un MANIFIESTO estructurado (JSON, nunca código).
  2. Motores deterministas lo producen con herramientas reales de los medios de MetaGenesis:
     · 05 Referencias → tarjetas de cita (16:9, 9:16, 4:5) y rótulos con transparencia (Chrome sin pantalla, marca Trinity),
       capturas de cada fuente, obras de dominio público de Wikimedia Commons con su licencia, índice CSV/JSON/MD.
     · 06 Assets → HDRI, texturas y modelos de Poly Haven (CC0) descargados EN la Maggabox con licencias e inventario;
       tipografías con su licencia; lo que hay que grabar o licenciar queda en una lista honesta.
     · 04 Bocetos → escenas en Blender sin pantalla (bocetos_motor.py), animática MP4 por escena, fotogramas clave,
       hoja de contactos y .blend.
     · 07 Higgsfield → un paquete por toma (prompt, parámetros, imágenes de entrada de 04 y 05, créditos estimados). Nada se
       genera: lo aprueba Maggasukha toma por toma.
  3. Entrega en la carpeta del paso: «Material de producción» en Drive (lo ligero, por el A1) y en la Maggabox (todo).
  4. Publicación en el canal de diseño (audiovisual) con parte_avance.publicar.

Uso: taller_produccion.py <plan> <caso> <clave_etapa> [--rehacer]   ·   --pendientes (lo que el director aún no produjo)
"""
from __future__ import annotations

import argparse
import base64
import csv
import html
import io
import json
import os
import re
import shutil
import subprocess
import sys
import tarfile
import tempfile
import time
import urllib.parse
from pathlib import Path
import urllib.request

AQUI = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, AQUI)
import director_audiovisual as D  # noqa: E402

TALLER = os.path.join(D.CASA, "..", "taller")
TALLER = os.path.abspath(os.path.expanduser(os.environ.get("STARSEED_TALLER") or TALLER))
BLENDER = "/Applications/Blender.app/Contents/MacOS/Blender"
CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
FUENTES = os.path.expanduser("~/.starseed/herramientas/a1-guiones/canal")
MOTOR = os.path.join(AQUI, "bocetos_motor.py")
SUBCARPETA = "Material de producción"
UA = "StarSeed-MetaGenesis-taller/1.0 (produccion audiovisual; contacto via StarSeed)"
LIGERO_MB = 20
MAX_ESCENAS = 12
#: Qué produce cada etapa, por plan.
#: 02-12: «bocetos» (formas primitivas en Blender) retirado: no tenía sentido audiovisual. Vuelve con el motor v2 (BOC1202:
#: entornos y objetos reales, maniquíes, composición por capas y revisión visual de un director) cuando la dirección lo apruebe.
PRODUCTORES = {"PAZ1202": {"05": "referencias", "06": "assets", "07": "higgsfield", "08": "montaje"},
               "IDA1201": {"01": "referencias"}}
#: Nombres de personas que nunca salen en pantalla en el material (02-12: apareció «Maggasukha» en un boceto).
NOMBRES_PROHIBIDOS = ("maggasukha", "alex", "bordon", "bordón", "garrigos", "garrigós")
NOMBRES_CIVILES_PROHIBIDOS = ("alex", "bordon", "bordón", "garrigos", "garrigós")
_REGEX_CIVILES = re.compile(r"\b(?:alex|bordon|bord[oó]n|garrigos|garrig[oó]s)\b", re.I)
_REGEX_PANTALLA = re.compile(r"maggasukha|\b(?:alex|bordon|bord[oó]n|garrigos|garrig[oó]s)\b", re.I)
_TOKENS_TECNICOS_SEGUROS = re.compile(
    r"capas_privadas/maggasukha|@maggasukha|vox_acto5_aurora_[a-z0-9_]*maggasukha[a-z0-9_]*\.wav",
    re.I,
)
_EXCEPCION_VOZ_ACTO5 = re.compile(r"(?:pronuncia\w*|locuci[oó]n|s[ií]ntesis|acto\s*v|gu[ií]a\s+fon[eé]tica)", re.I)


def sin_nombres(texto):
    """¿El texto no nombra a ninguna persona de la lista? PURA."""
    t = str(texto or "").lower()
    return not any(n in t for n in NOMBRES_PROHIBIDOS)


def sin_nombres_entrega(ruta_relativa, texto):
    """Auditoría de entrega verificada (§0): cero nombres civiles siempre; cero nombres personales en pantalla;
    admite identificadores técnicos de ruta/cuenta (@maggasukha, capas_privadas/maggasukha) y la especificación
    de voz hablada de Aurora en Acto V únicamente en manifiestos técnicos y documentación interna. PURA."""
    raw = str(texto or "")
    rel = str(ruta_relativa or "").replace("\\", "/").lower()
    if _REGEX_CIVILES.search(raw):
        return False
    es_pantalla = rel.endswith((".html", ".svg", ".ass", ".srt")) or any(
        carpeta in rel
        for carpeta in (
            "tarjetas/",
            "rotulos/",
            "storyboard-paneles/",
            "carrusel-4x5/",
            "plantillas-hyperframes/",
            "escenas-3d/",
            "elementos-higgsfield/",
            "svg-editables/",
        )
    )
    if es_pantalla:
        return not _REGEX_PANTALLA.search(raw)
    es_manifiesto = rel.endswith(("leeme.md", "manifiesto.json", "pendientes.md", "contexto_fijo.json", "prompt.md", "parametros.json", "tomas.csv")) or any(
        k in rel for k in ("cotizacion", "voces-referencia/", "verificacion-directores/", "lineas-de-tiempo/", "guiones-ffmpeg/", "hilo-editorial/", "paquete-identidad")
    )
    if not es_manifiesto:
        return not _REGEX_PANTALLA.search(raw)
    for linea in raw.splitlines():
        limpia = _TOKENS_TECNICOS_SEGUROS.sub("", linea)
        if _EXCEPCION_VOZ_ACTO5.search(limpia):
            limpia = re.sub(r"\bmaggasukha\b", "", limpia, flags=re.I)
        if _REGEX_PANTALLA.search(limpia):
            return False
    return True
MARCA = {"noche": "#0A0F1D", "zenith": "#007FFF", "horizonte": "#10B981", "logica": "#FFBF00"}

ESQUEMAS = {
    "referencias": """{"referencias": [{"id": "R01", "tipo": "dato|noticia|estudio|informe|obra|arquitectura|pelicula|data-art|diseno|otro",
 "escena": "esc01 o bloque", "titulo": "nombre de la fuente u obra", "cita": "cita LITERAL copiada del documento (≤ 25 palabras) o ''",
 "autor_medio": "", "fecha": "", "url": "https://… (solo si aparece en el documento)", "uso": "tarjeta|rotulo|voz|referencia-visual",
 "busqueda_imagen": "término en inglés para buscar la obra en Wikimedia Commons si es de dominio público (pintura, arquitectura histórica…), o ''",
 "verificada": true|false}]}
Reglas: incluye TODAS las citas, datos, noticias y referencias de diseño del documento (hasta 40). No inventes citas ni URL:
copia lo que está en el documento; si no tiene cita literal, deja "cita" vacía.""",
    "assets": """{"polyhaven": [{"slug": "id exacto de Poly Haven si aparece (p. ej. 'kiara_1_dawn'), o un nombre descriptivo", "tipo": "hdris|textures|models",
 "res": "1k|2k", "escena": "esc01", "uso": "para qué"}],
 "tipografias": [{"familia": "", "licencia": "", "uso": ""}],
 "audio": [{"descripcion": "", "fuente_sugerida": "", "licencia": "", "escena": ""}],
 "capturas_os": [{"pantalla": "área real de StarSeed OS", "accion": "", "escena": ""}],
 "voces": [{"personalidad": "", "texto": "", "escena": ""}]}
Reglas: hasta 24 assets de Poly Haven (HDRI 2k, texturas y modelos 1k); todo lo demás como lista para conseguir o grabar.""",
    "bocetos": """{"escenas": [{"escena": "esc01", "titulo": "", "fase": "semilla|fruto|mente", "formato": "16:9|9:16", "duracion_s": 4-8,
 "fondo": "#hex", "camara": {"lente_mm": 24-85, "pos": [x,y,z], "mira": [x,y,z], "movimiento": "static|dolly_in|dolly_out|orbit|crane_up|pan|push", "f": 2.8},
 "luz": {"kelvin": 1900-10000, "intensidad": 0.5-2, "hdri": "slug de Poly Haven del inventario de 06 o null"},
 "elementos": [{"nombre": "", "tipo": "cubo|esfera|cilindro|cono|toro|anillo|plano|icosfera|domo|columna|texto", "texto": "solo si tipo texto",
   "pos": [x,y,z], "escala": [x,y,z], "rot": [grados x,y,z],
   "material": {"color": "#hex de la paleta", "metal": 0-1, "rugosidad": 0-1, "emision": 0-10, "vidrio": true|false, "alfa": 0-1},
   "anim": {"tipo": "girar|flotar|crecer|aparecer|latir", "inicio_s": 0, "fin_s": 4, "grados": 360} }]}]}
Reglas: entre 6 y 12 escenas clave (las más importantes de la película y de las cápsulas); unidades en metros, suelo en z=0,
cámara a 4–9 m de la mira; 4–20 elementos por escena que compongan la imagen del documento (Gaudí/Art Nouveau = arcos y
columnas orgánicas; Fábricas de Cristal = domos y cubos de vidrio; Mente Digital = icosferas emisivas cian y violeta);
paleta de la marca (noche #0A0F1D, zenith #007FFF, horizonte #10B981, lógica #FFBF00) y de cada fase.""",
    "higgsfield": """{"tomas": [{"toma": "T01", "escena": "esc01", "por_que_ia": "", "modelo": "", "modo": "text-to-video|image-to-video|first-last-frame|motion-control",
 "prompt_en": "", "negativo_en": "", "entradas": ["04:esc01", "05:R03"], "aspecto": "16:9|9:16|4:5", "duracion_s": 5,
 "creditos_estimados": 0, "ruta": "minima|media|completa"}],
 "contexto_fijo": {"estilo_en": "", "paleta": "", "elementos_reutilizables": [""]}, "total_creditos": {"minima": 0, "media": 0, "completa": 0}}
Reglas: solo las tomas que el documento propone para Higgsfield; nada se genera (es la preparación para aprobar).""",
    "capturas_os": """{"capturas_os": [{"pantalla": "nombre o ruta de la pantalla de StarSeed OS", "accion": "qué hacer antes de capturar",
 "escena": "esc01 o bloque", "espera_ms": 1500, "selector": "selector CSS opcional"}]}
Reglas: solo pantallas públicas o de sesión de prueba; sin datos privados; cada elemento produce PNG y vídeo WebM/MP4 1920×1080.""",
    "montaje": """{"bloques": [{"id": "B01", "titulo": "", "escenas": ["esc01"], "notas": ""}],
 "capsulas": [{"id": "C01", "titulo": "", "escenas": ["esc01"], "formato": "9:16", "duracion_objetivo_s": 30}]}
Reglas: bloques por la línea de tiempo del guion aprobado (01); exactamente 3 cápsulas 9:16; usa ids de escena de 04.""",
}


# ─────────────────────────────── utilidades ───────────────────────────────

def ahora():
    return time.strftime("%Y-%m-%d %H:%M")


def log(*a):
    D.log("taller", *a)


def json_de_texto(texto):
    """El primer objeto JSON de una respuesta (con ``` o texto alrededor, saltos de línea literales). PURA."""
    s = re.sub(r"^```(?:json)?\s*|\s*```$", "", str(texto or "").strip())
    i, j = s.find("{"), s.rfind("}")
    if i < 0 or j <= i:
        return None
    try:
        return json.loads(s[i:j + 1], strict=False)
    except ValueError:
        return None


def llamar_agy(prompt, modelo=D.AGY_INVESTIGA, timeout=900):
    """Texto de Antigravity (Gemini 4) en una carpeta vacía y en sandbox, como los talleres."""
    with tempfile.TemporaryDirectory(prefix="agy-taller-") as vacia:
        r = subprocess.run([D.AGY_BIN, "-p", prompt, "--model", modelo, "--sandbox", "--disable-slash-commands",
                            "--output-format", "json", "--print-timeout", "%ds" % timeout],
                           cwd=vacia, capture_output=True, text=True, timeout=timeout + 60, stdin=subprocess.DEVNULL)
    try:
        return json.loads(r.stdout or "{}").get("response") or ""
    except ValueError:
        return r.stdout or ""


def texto_etapa(plan_id, n, clave, tope=45000):
    """El texto final de una etapa (todas sus partes) del plan, o del plan base si en este no existe."""
    plan = next((p for p in D.PLANES_FIJOS if p["id"] == plan_id), {"id": plan_id})
    r, _ = D.resultado_de_etapa(plan, n, clave)
    return D.texto_de(r)[:tope] if r else ""


def seguro(nombre):
    return re.sub(r"[^A-Za-z0-9._-]+", "_", str(nombre or "x")).strip("_")[:80] or "x"


def bajar(url, destino=None, tope_mb=200, timeout=60):
    req = urllib.request.Request(url, headers={"User-Agent": UA})
    with urllib.request.urlopen(req, timeout=timeout) as r:
        datos = r.read(tope_mb * 1024 * 1024)
    if destino:
        os.makedirs(os.path.dirname(destino), exist_ok=True)
        with open(destino, "wb") as f:
            f.write(datos)
    return datos


def seleccionar_medio_bocetos(medios: dict) -> str | None:
    """Elige el mejor medio para renderizar bocetos: Mac > A1 (Oracle) > Maggabox.

    Prioridad:
    1. Mac: estado "listo" y tiene Blender (detalle menciona Blender)
    2. A1 (oracle): estado "listo" y nodo vivo (detalle menciona "nodo vivo" o "RUNNING")
    3. Maggabox: estado "listo" y tiene disco/CPU (detalle menciona CPU o GB libres)
    Devuelve el id del medio ("mac", "oracle", "maggabox") o None si ninguno sirve.
    """
    # 1. Mac
    mac = medios.get("mac")
    if mac and mac.get("estado") == "listo":
        detalle = str(mac.get("detalle") or "").lower()
        if "blender" in detalle:
            return "mac"

    # 2. A1 (oracle)
    oracle = medios.get("oracle")
    if oracle and oracle.get("estado") == "listo":
        detalle = str(oracle.get("detalle") or "").lower()
        if "nodo vivo" in detalle or "running" in detalle:
            return "oracle"

    # 3. Maggabox
    maggabox = medios.get("maggabox")
    if maggabox and maggabox.get("estado") == "listo":
        detalle = str(maggabox.get("detalle") or "").lower()
        if "cpu" in detalle or "gb libre" in detalle or "gb libres" in detalle:
            return "maggabox"

    return None


# ─────────────────────────────── 1. manifiesto ───────────────────────────────

def manifiesto(plan_id, n, clave, carpeta, rehacer=False):
    ruta = os.path.join(carpeta, "manifiesto.json")
    if os.path.exists(ruta) and not rehacer:
        with open(ruta, encoding="utf-8") as f:
            return json.load(f)
    tipo = PRODUCTORES[plan_id][clave]
    doc = texto_etapa(plan_id, n, clave)
    if not doc:
        raise RuntimeError("la etapa %s de %s aún no tiene versión final" % (clave, plan_id))
    extra = ""
    if tipo == "bocetos":
        extra = ("\n\n## Plan de escenas aprobado (03)\n" + texto_etapa(plan_id, n, "03", 12000) +
                 "\n\n## Inventario de assets (06)\n" + texto_etapa(plan_id, n, "06", 8000))
    if tipo == "higgsfield":
        extra = "\n\n## Bocetos (04)\n" + texto_etapa(plan_id, n, "04", 10000)
    if tipo == "montaje":
        extra = ("\n\n## Guion aprobado (01)\n" + texto_etapa(plan_id, n, "01", 12000)
                 + "\n\n## Bocetos (04)\n" + texto_etapa(plan_id, n, "04", 6000)
                 + "\n\n## Referencias (05)\n" + texto_etapa(plan_id, n, "05", 4000))
    prompt = ("Eres el jefe de producción de MetaGenesis (Sociedad StarSeed). Convierte el DOCUMENTO APROBADO de la etapa en un "
              "MANIFIESTO de producción en JSON con EXACTAMENTE este esquema (los motores del taller lo ejecutan tal cual):\n"
              + ESQUEMAS[tipo] + "\n\nDevuelve SOLO el JSON, sin texto alrededor ni bloques de código.\n\n## DOCUMENTO APROBADO\n"
              + doc + extra)
    for intento in (1, 2):
        man = json_de_texto(llamar_agy(prompt, D.AGY_INVESTIGA if intento == 1 else D.AGY_PLANIFICA))
        if man and validar(tipo, man):
            os.makedirs(carpeta, exist_ok=True)
            D.escribir(ruta, man)
            return man
        log("manifiesto sin el esquema, intento", intento, plan_id, n, clave)
    raise RuntimeError("Gemini no devolvió un manifiesto válido para %s %02d %s" % (plan_id, n, clave))


def validar(tipo, man):
    """¿El manifiesto trae lo mínimo para producir? PURA."""
    if not isinstance(man, dict):
        return False
    if tipo == "montaje":
        bloques = man.get("bloques")
        capsulas = man.get("capsulas")
        return (isinstance(bloques, list) and len(bloques) > 0
                and isinstance(capsulas, list) and len(capsulas) > 0
                and all(isinstance(x, dict) for x in bloques + capsulas))
    clave = {"referencias": "referencias", "assets": "polyhaven", "bocetos": "escenas",
             "higgsfield": "tomas", "capturas_os": "capturas_os"}.get(tipo)
    if not clave:
        return False
    lista = man.get(clave)
    return isinstance(lista, list) and len(lista) > 0 and all(isinstance(x, dict) for x in lista)


# ─────────────────────────────── 2a. referencias ───────────────────────────────

def html_tarjeta(ref, ancho, alto, rotulo=False):
    """HTML de una tarjeta de cita (o de un rótulo con fondo transparente) con la marca Trinity. PURA."""
    cita = html.escape(str(ref.get("cita") or ref.get("titulo") or ""))
    fuente = " · ".join(html.escape(str(x)) for x in (ref.get("autor_medio"), ref.get("fecha"),
                                                         urllib.parse.urlparse(str(ref.get("url") or "")).netloc) if x)
    corto = min(ancho, alto)
    fs = int(corto * (0.055 if len(cita) < 90 else 0.045 if len(cita) < 160 else 0.036))
    fuentes = ("@font-face{font-family:Inter;src:url('file://%s/Inter-latin.woff2')}"
               "@font-face{font-family:Rajdhani;font-weight:600;src:url('file://%s/Rajdhani-SemiBold.woff2')}" % (FUENTES, FUENTES))
    if rotulo:
        return ("<!doctype html><html><head><meta charset='utf-8'><style>%s html,body{margin:0;width:%dpx;height:%dpx;"
                "background:transparent;font-family:Inter}.barra{position:absolute;left:%dpx;bottom:%dpx;max-width:%dpx;"
                "padding:%dpx %dpx;border-radius:%dpx;background:rgba(10,15,29,.62);border:1px solid rgba(255,255,255,.18);"
                "backdrop-filter:blur(14px);color:#F2F7FF}.t{font-size:%dpx;font-weight:600}.f{font-family:Rajdhani;"
                "font-size:%dpx;color:#8FE3C3;letter-spacing:.06em;text-transform:uppercase;margin-top:6px}"
                ".l{height:4px;width:96px;border-radius:2px;background:linear-gradient(90deg,#007FFF,#10B981,#FFBF00);"
                "margin-bottom:12px}</style></head><body><div class='barra'><div class='l'></div><div class='t'>%s</div>"
                "<div class='f'>%s</div></div></body></html>"
                % (fuentes, ancho, alto, int(ancho * .06), int(alto * .09), int(ancho * .62), int(corto * .02),
                   int(corto * .03), int(corto * .015), int(corto * .032), int(corto * .022),
                   html.escape(str(ref.get("titulo") or "")[:90]), fuente))
    return ("<!doctype html><html><head><meta charset='utf-8'><style>%s html,body{margin:0;width:%dpx;height:%dpx;"
            "background:radial-gradient(120%% 90%% at 18%% 8%%,#12305a 0%%,#0A0F1D 58%%);color:#EEF4FF;font-family:Inter;"
            "overflow:hidden}.a{position:absolute;left:%dpx;top:%dpx;width:%dpx;height:6px;border-radius:3px;"
            "background:linear-gradient(90deg,#007FFF,#10B981,#FFBF00)}.m{position:absolute;inset:%dpx;display:flex;"
            "flex-direction:column;justify-content:center}.c{font-size:%dpx;line-height:1.24;font-weight:600;"
            "letter-spacing:-.01em}.c:before{content:'«';color:#10B981}.c:after{content:'»';color:#10B981}"
            ".f{margin-top:%dpx;font-family:Rajdhani;font-size:%dpx;color:#9FB3C8;letter-spacing:.05em;"
            "text-transform:uppercase}.s{position:absolute;right:%dpx;bottom:%dpx;width:%dpx;opacity:.85}"
            ".v{position:absolute;inset:%dpx;border-radius:%dpx;border:1px solid rgba(255,255,255,.08);"
            "background:linear-gradient(145deg,rgba(255,255,255,.05),rgba(255,255,255,.01))}</style></head><body>"
            "<div class='v'></div><div class='a'></div><div class='m'><div class='c'>%s</div><div class='f'>%s</div></div>"
            "<img class='s' src='file://%s/starseed-simbolo.png'></body></html>"
            % (fuentes, ancho, alto, int(corto * .09), int(corto * .09), int(corto * .16), int(corto * .12), fs,
               int(corto * .04), int(corto * .028), int(corto * .07), int(corto * .06), int(corto * .09),
               int(corto * .05), int(corto * .03), cita, fuente, FUENTES))


def chrome_png(fuente_html_o_url, salida, ancho, alto, transparente=False, espera_ms=1500, timeout=30):
    os.makedirs(os.path.dirname(os.path.abspath(salida)), exist_ok=True)  # Chrome no crea la carpeta (01-12: 0 tarjetas)
    with tempfile.TemporaryDirectory(prefix="tarjeta-") as tmp:
        if fuente_html_o_url.startswith("https://"):
            url = fuente_html_o_url
        else:
            ruta = os.path.join(tmp, "t.html")
            Path(ruta).write_text(fuente_html_o_url, encoding="utf-8")
            url = "file://" + ruta
        cmd = [CHROME, "--headless=new", "--disable-gpu", "--hide-scrollbars", "--force-device-scale-factor=1",
               "--allow-file-access-from-files", "--no-first-run", "--user-data-dir=" + os.path.join(tmp, "perfil"),
               "--window-size=%d,%d" % (ancho, alto), "--virtual-time-budget=%d" % espera_ms,
               "--screenshot=" + salida] + (["--default-background-color=00000000"] if transparente else []) + [url]
        r = subprocess.run(cmd, capture_output=True, text=True, timeout=timeout, stdin=subprocess.DEVNULL)
    return os.path.exists(salida) and os.path.getsize(salida) > 0


def commons(termino):
    """(url de la imagen, metadatos) de la primera obra de dominio público o con licencia libre de Wikimedia Commons."""
    q = urllib.parse.urlencode({"action": "query", "format": "json", "generator": "search", "gsrsearch": termino,
                                "gsrnamespace": 6, "gsrlimit": 8, "prop": "imageinfo", "iiprop": "url|extmetadata",
                                "iiurlwidth": 1600})
    d = json.loads(bajar("https://commons.wikimedia.org/w/api.php?" + q, tope_mb=5, timeout=30))
    for pg in sorted((d.get("query") or {}).get("pages", {}).values(), key=lambda x: x.get("index", 99)):
        info = (pg.get("imageinfo") or [{}])[0]
        meta = info.get("extmetadata") or {}
        lic = (meta.get("LicenseShortName") or {}).get("value", "")
        if not re.search(r"public domain|^pd|cc0|cc by", lic, re.I):
            continue
        if not re.search(r"\.(jpe?g|png|tif?f|webp)$", pg.get("title", ""), re.I):
            continue
        return info.get("thumburl") or info.get("url"), {
            "titulo": pg.get("title"), "licencia": lic, "pagina": info.get("descriptionurl"),
            "autor": re.sub(r"<[^>]+>", "", (meta.get("Artist") or {}).get("value", ""))[:200]}
    return None, None


def producir_referencias(man, out):
    refs = (man.get("referencias") or [])[:40]
    os.makedirs(os.path.join(out, "datos"), exist_ok=True)
    D.escribir(os.path.join(out, "datos", "referencias.json"), refs)
    campos = ["id", "tipo", "escena", "titulo", "cita", "autor_medio", "fecha", "url", "uso", "verificada"]
    with open(os.path.join(out, "datos", "referencias.csv"), "w", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, fieldnames=campos, extrasaction="ignore")
        w.writeheader()
        for r in refs:
            w.writerow(r)
    hechos = {"tarjetas": 0, "rotulos": 0, "capturas": 0, "obras": 0}
    obras_lic = []
    for r in refs:
        rid = seguro(r.get("id"))
        if str(r.get("cita") or "").strip():
            for etiqueta, (an, al) in (("16x9", (1920, 1080)), ("9x16", (1080, 1920)), ("4x5", (1080, 1350))):
                if chrome_png(html_tarjeta(r, an, al), os.path.join(out, "tarjetas", "%s_%s.png" % (rid, etiqueta)), an, al):
                    hechos["tarjetas"] += 1
        if r.get("titulo"):
            if chrome_png(html_tarjeta(r, 1920, 1080, rotulo=True), os.path.join(out, "rotulos", "%s_rotulo.png" % rid),
                          1920, 1080, transparente=True):
                hechos["rotulos"] += 1
        url = str(r.get("url") or "")
        if url.startswith("https://") and hechos["capturas"] < 20:
            try:
                if chrome_png(url, os.path.join(out, "capturas", "%s_fuente.png" % rid), 1440, 900, espera_ms=6000):
                    hechos["capturas"] += 1
            except Exception:
                pass
        termino = str(r.get("busqueda_imagen") or "").strip()
        if termino and hechos["obras"] < 20:
            try:
                img, meta = commons(termino)
                if img:
                    ext = os.path.splitext(urllib.parse.urlparse(img).path)[1] or ".jpg"
                    bajar(img, os.path.join(out, "obras", "%s%s" % (rid, ext)), tope_mb=15)
                    obras_lic.append(dict(meta, id=r.get("id"), archivo="%s%s" % (rid, ext), busqueda=termino))
                    hechos["obras"] += 1
            except Exception as e:  # noqa: BLE001
                log("commons", termino, str(e)[:120])
    if obras_lic:
        D.escribir(os.path.join(out, "obras", "licencias.json"), obras_lic)
    filas = ["| %s | %s | %s | %s | %s |" % (r.get("id"), r.get("escena") or "", (r.get("titulo") or "")[:60],
                                              ("«%s»" % r["cita"][:90]) if r.get("cita") else "—", r.get("url") or "—")
             for r in refs]
    resumen = ("%d referencias · %d tarjetas (16:9, 9:16, 4:5) · %d rótulos con transparencia · %d capturas de fuente · "
               "%d obras libres de Wikimedia Commons" % (len(refs), hechos["tarjetas"], hechos["rotulos"],
                                                          hechos["capturas"], hechos["obras"]))
    indice = ("# Referencias preparadas para el vídeo\n\n%s\n\nCarpetas: `tarjetas/` (cita literal con su fuente, lista para "
              "insertar), `rotulos/` (PNG con transparencia para superponer), `capturas/` (la fuente tal como está hoy), "
              "`obras/` (dominio público o licencia libre, ver `licencias.json`), `datos/` (CSV y JSON para el montaje).\n\n"
              "| Id | Escena | Fuente | Cita | URL |\n|---|---|---|---|---|\n%s\n" % (resumen, "\n".join(filas)))
    return resumen, indice


# ─────────────────────────────── 2b. assets (en la Maggabox) ───────────────────────────────

GUION_POLYHAVEN = r'''
import json, os, re, sys, urllib.request
UA = {"User-Agent": "StarSeed-MetaGenesis-taller/1.0"}
def get(u, t=60):
    return urllib.request.urlopen(urllib.request.Request(u, headers=UA), timeout=t).read()
pedidos, destino = json.loads(sys.argv[1]), sys.argv[2]
os.makedirs(destino, exist_ok=True)
catalogo = {}
def buscar(p):
    slug = re.sub(r"[^a-z0-9_]", "_", str(p.get("slug") or "").lower()).strip("_")
    try:
        get("https://api.polyhaven.com/info/" + slug, 20); return slug
    except Exception:
        pass
    tipo = p.get("tipo") or "hdris"
    if tipo not in catalogo:
        catalogo[tipo] = json.loads(get("https://api.polyhaven.com/assets?t=" + tipo))
    pal = set(re.findall(r"[a-z]{3,}", (str(p.get("slug")) + " " + str(p.get("uso") or "")).lower()))
    mejor = max(catalogo[tipo].items(), key=lambda kv: len(pal & set(re.findall(r"[a-z]{3,}", (kv[0] + " " + kv[1].get("name", "") + " " + " ".join(kv[1].get("tags", []))).lower()))), default=(None, None))
    return mejor[0]
hechos, lic = [], []
for p in pedidos[:24]:
    try:
        slug = buscar(p)
        if not slug: continue
        tipo, res = p.get("tipo") or "hdris", p.get("res") or ("2k" if p.get("tipo") == "hdris" else "1k")
        archivos = json.loads(get("https://api.polyhaven.com/files/" + slug))
        base = os.path.join(destino, tipo, slug); os.makedirs(base, exist_ok=True)
        bajados = []
        if tipo == "hdris":
            e = archivos["hdri"].get(res) or archivos["hdri"]["1k"]; e = e.get("hdr") or e.get("exr")
            open(os.path.join(base, "%s_%s.hdr" % (slug, res)), "wb").write(get(e["url"], 300)); bajados.append(e["url"])
        elif tipo == "textures":
            for mapa in ("Diffuse", "nor_gl", "Rough", "Displacement", "AO"):
                if mapa in archivos:
                    e = archivos[mapa].get(res) or archivos[mapa].get("1k"); e = e.get("jpg") or e.get("png")
                    nombre = os.path.basename(e["url"]); open(os.path.join(base, nombre), "wb").write(get(e["url"], 300)); bajados.append(e["url"])
        else:
            e = (archivos.get("blend") or {}).get(res) or (archivos.get("blend") or {}).get("1k")
            e = e and e.get("blend")
            if e:
                open(os.path.join(base, os.path.basename(e["url"])), "wb").write(get(e["url"], 300)); bajados.append(e["url"])
                for rel, inc in (e.get("include") or {}).items():
                    ruta = os.path.join(base, rel); os.makedirs(os.path.dirname(ruta), exist_ok=True)
                    open(ruta, "wb").write(get(inc["url"], 300))
        open(os.path.join(base, "miniatura.png"), "wb").write(get("https://cdn.polyhaven.com/asset_img/thumbs/%s.png?width=512" % slug))
        hechos.append({"pedido": p.get("slug"), "slug": slug, "tipo": tipo, "res": res, "escena": p.get("escena"), "uso": p.get("uso"),
                       "ruta": os.path.relpath(base, destino), "archivos": len(bajados)})
        lic.append({"slug": slug, "licencia": "CC0 1.0", "fuente": "https://polyhaven.com/a/" + slug})
    except Exception as ex:
        hechos.append({"pedido": p.get("slug"), "error": str(ex)[:120]})
json.dump(lic, open(os.path.join(destino, "licencias.json"), "w"), ensure_ascii=False, indent=1)
json.dump(hechos, open(os.path.join(destino, "inventario.json"), "w"), ensure_ascii=False, indent=1)
print(json.dumps({"ok": True, "hechos": hechos}, ensure_ascii=False))
'''


def ruta_maggabox(n, etapa, shell=True):
    """La carpeta del paso en la capa de la Maggabox. Con `shell`, con $HOME (dentro de comillas «~» no se expande)."""
    exp = D.leer(os.path.join(D.CANAL, "a1", "expedientes.json"), {"casos": []})
    c = next((x for x in exp.get("casos", []) if x["id"] == n), {})
    return "%s/StarSeed-almacen/capas_privadas/maggasukha/produccion-starseed/%s/#%02d · %s/%s/%s" % (
        "$HOME" if shell else "~", c.get("categoria", ""), n, c.get("nombre", ""), etapa, SUBCARPETA)


def mb(orden, entrada=None, timeout=1800, binario=False):
    r = subprocess.run([D.MB, orden], input=entrada, capture_output=True, timeout=timeout, text=not binario)
    return r.returncode, (r.stdout if not binario else r.stdout.decode("utf-8", "replace"))


def producir_assets(man, out, n, etapa):
    destino = ruta_maggabox(n, etapa) + "/polyhaven"
    pedidos = json.dumps(man.get("polyhaven") or [], ensure_ascii=False)
    rc, salida = mb("mkdir -p \"%s\" && python3 - '%s' \"%s\"" % (destino, pedidos.replace("'", ""), destino),
                    entrada=GUION_POLYHAVEN, timeout=3600)
    linea = next((x for x in (salida or "").splitlines() if x.startswith("{")), "{}")
    hechos = json.loads(linea).get("hechos", []) if linea else []
    os.makedirs(os.path.join(out, "polyhaven"), exist_ok=True)
    D.escribir(os.path.join(out, "polyhaven", "inventario.json"), hechos)
    # Miniaturas a Drive (lo pesado se queda en la Maggabox)
    for h in hechos:
        if h.get("slug"):
            try:
                bajar("https://cdn.polyhaven.com/asset_img/thumbs/%s.png?width=512" % h["slug"],
                      os.path.join(out, "polyhaven", "miniaturas", "%s_%s.png" % (h["tipo"], h["slug"])), tope_mb=3)
            except Exception:
                pass
    tip = os.path.join(out, "tipografias")
    os.makedirs(tip, exist_ok=True)
    for f in ("Inter-latin.woff2", "Rajdhani-SemiBold.woff2", "Rajdhani-Bold.woff2"):
        if os.path.exists(os.path.join(FUENTES, f)):
            shutil.copy(os.path.join(FUENTES, f), tip)
    open(os.path.join(tip, "LICENCIAS.md"), "w").write("Inter y Rajdhani: SIL Open Font License 1.1 (Google Fonts).\n")
    pendientes = ["# Lo que hay que conseguir, grabar o licenciar (no se inventa)\n"]
    for titulo, clave, campos in (("Audio y música", "audio", ("descripcion", "fuente_sugerida", "licencia", "escena")),
                                  ("Capturas del OS real", "capturas_os", ("pantalla", "accion", "escena")),
                                  ("Voces (motor del OS y personalidades de Astraura)", "voces", ("personalidad", "texto", "escena")),
                                  ("Tipografías", "tipografias", ("familia", "licencia", "uso"))):
        filas = man.get(clave) or []
        pendientes.append("\n## %s (%d)\n" % (titulo, len(filas)))
        pendientes += ["- " + " · ".join(str(f.get(c) or "") for c in campos) for f in filas if isinstance(f, dict)]
    open(os.path.join(out, "pendientes.md"), "w", encoding="utf-8").write("\n".join(pendientes) + "\n")
    with open(os.path.join(out, "polyhaven", "inventario.csv"), "w", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, fieldnames=["slug", "tipo", "res", "escena", "uso", "ruta", "archivos", "pedido", "error"],
                           extrasaction="ignore")
        w.writeheader()
        for h in hechos:
            w.writerow(h)
    ok = [h for h in hechos if h.get("slug")]
    resumen = ("%d assets de Poly Haven (CC0) descargados en la Maggabox (%d HDRI, %d texturas, %d modelos) · "
               "tipografías con licencia · lista de audio, capturas y voces por conseguir" % (
                   len(ok), sum(h["tipo"] == "hdris" for h in ok), sum(h["tipo"] == "textures" for h in ok),
                   sum(h["tipo"] == "models" for h in ok)))
    indice = ("# Assets preparados\n\n%s\n\nEn la Maggabox: `%s` (HDRI 2k, texturas y modelos 1k con sus mapas). En Drive: "
              "miniaturas, inventario CSV/JSON, licencias y la lista honesta de lo que falta.\n\n| Slug | Tipo | Escena | Uso |\n"
              "|---|---|---|---|\n%s\n" % (resumen, destino.replace("$HOME", "~"), "\n".join(
                  "| %s | %s | %s | %s |" % (h["slug"], h["tipo"], h.get("escena") or "", (h.get("uso") or "")[:70]) for h in ok)))
    return resumen, indice


# ─────────────────────────────── 2c. bocetos (Blender) ───────────────────────────────

def hdri_local(slug):
    """El HDRI de 1k en la Mac para renderizar (pequeño, ~1–2 MB), o None."""
    if not slug:
        return None
    destino = os.path.join(TALLER, "cache", "hdri", "%s_1k.hdr" % seguro(slug))
    if os.path.exists(destino):
        return destino
    try:
        archivos = json.loads(bajar("https://api.polyhaven.com/files/%s" % urllib.parse.quote(str(slug)), tope_mb=2))
        bajar(archivos["hdri"]["1k"]["hdr"]["url"], destino, tope_mb=20)
        return destino
    except Exception:
        return None


def _fuente_contactos(tam=15):
    from PIL import ImageFont
    for ruta in (
        "/System/Library/Fonts/Supplemental/Arial.ttf",
        "/System/Library/Fonts/Helvetica.ttc",
        "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
    ):
        if os.path.exists(ruta):
            try:
                return ImageFont.truetype(ruta, tam)
            except Exception:
                continue
    return ImageFont.load_default()


def _fuente_contactos(tam=15):
    from PIL import ImageFont
    for ruta in (
        "/System/Library/Fonts/Supplemental/Arial.ttf",
        "/System/Library/Fonts/Helvetica.ttc",
        "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
    ):
        if os.path.exists(ruta):
            try:
                return ImageFont.truetype(ruta, tam)
            except Exception:
                continue
    return ImageFont.load_default()


def _producir_bocetos_local(man, out):
    """Ejecuta bocetos localmente en la Mac (Blender nativo)."""
    from PIL import Image, ImageDraw
    escenas = (man.get("escenas") or [])[:MAX_ESCENAS]
    for e in escenas:
        e["elementos"] = [x for x in (e.get("elementos") or []) if sin_nombres(x.get("texto"))]
    os.makedirs(os.path.join(out, "animaticas"), exist_ok=True)
    hechos, miniaturas = [], []
    for e in escenas:
        nombre = seguro(e.get("escena") or "esc%02d" % (len(hechos) + 1))
        tmp = tempfile.mkdtemp(prefix="boceto-", dir=TALLER)
        try:
            spec = os.path.join(tmp, "escena.json")
            D.escribir(spec, e)
            hdri = hdri_local((e.get("luz") or {}).get("hdri"))
            r = subprocess.run([BLENDER, "-b", "--factory-startup", "-P", MOTOR, "--", spec, tmp, hdri or ""],
                               capture_output=True, text=True, timeout=1500)
            cuadros = sorted(x for x in os.listdir(os.path.join(tmp, "cuadros")) if x.endswith(".png")) \
                if os.path.isdir(os.path.join(tmp, "cuadros")) else []
            if not cuadros:
                hechos.append({"escena": nombre, "error": (r.stderr or r.stdout or "")[-300:]})
                continue
            fps = int(e.get("fps") or 24)
            mp4 = os.path.join(out, "animaticas", "%s.mp4" % nombre)
            subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-framerate", str(fps), "-i",
                            os.path.join(tmp, "cuadros", "c_%04d.png"), "-c:v", "libx264", "-pix_fmt", "yuv420p",
                            "-crf", "20", "-movflags", "+faststart", mp4], check=False, timeout=600)
            claves = os.path.join(out, "fotogramas", nombre)
            os.makedirs(claves, exist_ok=True)
            for etiqueta, idx in (("inicio", 0), ("medio", len(cuadros) // 2), ("final", len(cuadros) - 1)):
                shutil.copy(os.path.join(tmp, "cuadros", cuadros[idx]), os.path.join(claves, "%s_%s.png" % (nombre, etiqueta)))
            miniaturas.append((nombre, e.get("titulo") or "", os.path.join(claves, "%s_medio.png" % nombre)))
            blend_dir = os.path.join(out, "blend")
            os.makedirs(blend_dir, exist_ok=True)
            if os.path.exists(os.path.join(tmp, "escena.blend")):
                shutil.copy(os.path.join(tmp, "escena.blend"), os.path.join(blend_dir, "%s.blend" % nombre))
            shutil.copy(spec, os.path.join(blend_dir, "%s.json" % nombre))
            info = D.leer(os.path.join(tmp, "informe.json"), {})
            hechos.append(dict(info, escena=nombre, titulo=e.get("titulo"), formato=e.get("formato"), mp4=os.path.basename(mp4)))
        finally:
            shutil.rmtree(tmp, ignore_errors=True)
    return hechos, miniaturas


def _producir_bocetos_remoto(man, out, medio):
    """Ejecuta bocetos en un medio remoto (A1 o Maggabox) vía SSH."""
    # Prepara el manifiesto y lo envía al medio remoto
    manifiesto_json = json.dumps(man, ensure_ascii=False)
    # Escapar para shell
    manifiesto_escaped = manifiesto_json.replace('"', '\\"').replace("'", "\\'")
    # El script remoto usa bocetos_motor.py que ya existe en el medio
    script_remoto = (
        "import json,sys,subprocess,tempfile,os,shutil;"
        "man=json.loads(sys.argv[1]);"
        "out=sys.argv[2];"
        "motor=os.path.join(os.path.dirname(__file__), 'bocetos_motor.py');"
        "blender='/usr/bin/blender';"
        "for e in man.get('escenas', [])[:12]:"
        "  nombre=e.get('escena','esc');"
        "  tmp=tempfile.mkdtemp(prefix='boceto-');"
        "  spec=os.path.join(tmp,'escena.json');"
        "  open(spec,'w').write(json.dumps(e));"
        "  r=subprocess.run([blender,'-b','--factory-startup','-P',motor,'--',spec,tmp,''],"
        "    capture_output=True,text=True,timeout=1500);"
        "  if r.returncode==0:"
        "    cuadros=sorted([f for f in os.listdir(os.path.join(tmp,'cuadros')) if f.endswith('.png')])"
        "      if os.path.isdir(os.path.join(tmp,'cuadros')) else [];"
        "    if cuadros:"
        "      fps=int(e.get('fps') or 24);"
        "      mp4=os.path.join(out,'animaticas','{}.mp4'.format(nombre));"
        "      os.makedirs(os.path.dirname(mp4),exist_ok=True);"
        "      subprocess.run(['ffmpeg','-y','-loglevel','error','-framerate',str(fps),'-i',"
        "        os.path.join(tmp,'cuadros','c_%04d.png'),'-c:v','libx264','-pix_fmt','yuv420p',"
        "        '-crf','20','-movflags','+faststart',mp4],check=False,timeout=600);"
        "      claves=os.path.join(out,'fotogramas',nombre);"
        "      os.makedirs(claves,exist_ok=True);"
        "      for et,idx in [('inicio',0),('medio',len(cuadros)//2),('final',len(cuadros)-1)]:"
        "        shutil.copy(os.path.join(tmp,'cuadros',cuadros[idx]),"
        "          os.path.join(claves,'{}_{}.png'.format(nombre,et)));"
        "      if os.path.exists(os.path.join(tmp,'escena.blend')):"
        "        blend_dir=os.path.join(out,'blend'); os.makedirs(blend_dir,exist_ok=True);"
        "        shutil.copy(os.path.join(tmp,'escena.blend'),os.path.join(blend_dir,'{}.blend'.format(nombre)));"
        "        shutil.copy(spec,os.path.join(blend_dir,'{}.json'.format(nombre)));"
        "      info=json.loads(open(os.path.join(tmp,'informe.json')).read()) if os.path.exists(os.path.join(tmp,'informe.json')) else {};"
        "      print(json.dumps(dict(info,escena=nombre,titulo=e.get('titulo'),formato=e.get('formato'),mp4=os.path.basename(mp4))));"
        "  shutil.rmtree(tmp,ignore_errors=True)"
    )
    comando = "mkdir -p \"{}\" && python3 -c \"{}\" \"{}\" \"{}\"".format(out, script_remoto, manifiesto_escaped, out)
    
    rc, salida = mb(comando, timeout=7200)
    hechos = []
    if rc == 0:
        for line in salida.strip().splitlines():
            try:
                hechos.append(json.loads(line))
            except json.JSONDecodeError:
                pass
    miniaturas = [(h["escena"], h.get("titulo", ""), os.path.join(out, "fotogramas", h["escena"], "{}_medio.png".format(h["escena"]))) for h in hechos if h.get("escena")]
    return hechos, miniaturas


def producir_bocetos(man, out, medio="mac"):
    """Produce bocetos en el medio especificado: 'mac', 'oracle' (A1) o 'maggabox'."""
    if medio == "mac":
        hechos, miniaturas = _producir_bocetos_local(man, out)
    elif medio in ("oracle", "maggabox"):
        hechos, miniaturas = _producir_bocetos_remoto(man, out, medio)
    else:
        raise ValueError("medio no soportado: %s" % medio)
    
    # Procesamiento común: hoja de contactos, montaje, índice
    from PIL import Image, ImageDraw
    if miniaturas:
        cols, an, al = 4, 480, 270
        filas = (len(miniaturas) + cols - 1) // cols
        hoja = Image.new("RGB", (cols * an, filas * (al + 36)), (10, 15, 29))
        dib = ImageDraw.Draw(hoja)
        fuente = _fuente_contactos(15)
        for i, (nom, tit, ruta) in enumerate(miniaturas):
            try:
                im = Image.open(ruta).convert("RGB")
                im.thumbnail((an, al))
                x, y = (i % cols) * an, (i // cols) * (al + 36)
                hoja.paste(im, (x + (an - im.width) // 2, y))
                dib.text((x + 8, y + al + 8), ("%s · %s" % (nom, tit))[:60], fill=(210, 225, 240), font=fuente)
            except Exception:
                pass
        hoja.save(os.path.join(out, "hoja_de_contactos.png"))
<<<<<<< HEAD
    os.makedirs(out, exist_ok=True)
    os.makedirs(os.path.join(out, "animaticas"), exist_ok=True)
    lista = os.path.join(out, "animaticas", "lista.txt")
    horizontales = [h for h in hechos if h.get("mp4") and h.get("formato") != "9:16"]
    with open(lista, "w", encoding="utf-8") as f:
        f.write("".join("file '%s'\n" % h["mp4"] for h in horizontales))
    if horizontales:
        subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-f", "concat", "-safe", "0", "-i", lista, "-c", "copy",
                        os.path.join(out, "animatica_completa_16x9.mp4")], cwd=os.path.join(out, "animaticas"),
                       check=False, timeout=600)
    os.remove(lista)
=======
        os.makedirs(os.path.join(out, "animaticas"), exist_ok=True)
        lista = os.path.join(out, "animaticas", "lista.txt")
        horizontales = [h for h in hechos if h.get("mp4") and h.get("formato") != "9:16"]
        os.makedirs(os.path.dirname(lista), exist_ok=True)
        with open(lista, "w") as f:
            f.write("".join("file '%s'\n" % h["mp4"] for h in horizontales))
        if horizontales:
            subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-f", "concat", "-safe", "0", "-i", lista, "-c", "copy",
                            os.path.join(out, "animatica_completa_16x9.mp4")], cwd=os.path.join(out, "animaticas"),
                           check=False, timeout=600)
        os.remove(lista)
>>>>>>> 9515c3823 (direccion-1129 · BAT1129S-d2: La batería de pruebas no mezcla el resultado de una orden con la siguiente y avisa antes qué parejas de aparatos faltan por aceptarse (parte 2 de 2))
    D.escribir(os.path.join(out, "bocetos.json"), hechos)
    ok = [h for h in hechos if h.get("mp4")]
    resumen = ("%d de %d escenas en Blender %s: animática MP4 por escena%s, 3 fotogramas clave por escena, hoja de contactos "
               "y .blend con su especificación" % (len(ok), len(man.get("escenas") or []), (ok[0].get("blender") if ok else ""),
                                                   " y montaje 16:9 completo" if any(h.get("formato") != "9:16" for h in ok) else ""))
    indice = ("# Bocetos animados en Blender\n\n%s\n\n| Escena | Título | Formato | Fotogramas | Motor | Segundos de render |\n"
              "|---|---|---|---|---|---|\n%s\n\nLos .blend y las especificaciones JSON están en `blend/` (Maggabox); se "
              "abren en Blender para seguir el trabajo con assets de 06.\n" % (resumen, "\n".join(
                  "| %s | %s | %s | %s | %s | %s |" % (h["escena"], (h.get("titulo") or "")[:50], h.get("formato") or "16:9",
                                                       h.get("fotogramas"), h.get("motor"), h.get("segundos")) for h in ok)))
    return resumen, indice


# ─────────────────────────────── 2d. paquetes de Higgsfield ───────────────────────────────

HIGGSFIELD = os.path.expanduser("~/.local/bin/higgsfield")


def emparejar_modelo(nombre, catalogo):
    """El job_type del catálogo de vídeo de Higgsfield que mejor casa con el modelo que propone el agente. PURA."""
    pal = set(re.findall(r"[a-z0-9]+", str(nombre or "").lower())) - {"higgsfield", "video", "model"}
    letras = {w for w in pal if not w.isdigit()}
    if not letras or not catalogo:
        return None

    def nota(m):  # una palabra en común vale más que cualquier número (01-12: «MAGI-2» casaba con Seedance 2.0 por el «2»)
        texto = set(re.findall(r"[a-z0-9]+", (m.get("job_type", "") + " " + m.get("display_name", "")).lower()))
        return 10 * len(letras & texto) + len((pal - letras) & texto)
    mejor = max(catalogo, key=nota)
    return mejor.get("job_type") if nota(mejor) >= 10 else None


def cotizar(tomas):
    """Coste EXACTO de cada toma con `higgsfield generate cost` (estima sin crear trabajos ni subir imágenes)."""
    if not os.path.exists(HIGGSFIELD):
        return {}
    try:
        cat = json.loads(subprocess.run([HIGGSFIELD, "model", "list", "--video", "--json"], capture_output=True, text=True,
                                        timeout=60).stdout or "[]")
    except Exception:
        return {}
    fuera = {}
    for t in tomas:
        job = emparejar_modelo(t.get("modelo"), cat)
        if not job:
            fuera[t.get("toma")] = {"estado": "modelo sin equivalente en el catálogo", "propuesto": t.get("modelo")}
            continue
        prompt = str(t.get("prompt_en") or "")[:1500]
        intentos = [["--prompt", prompt, "--duration", str(t.get("duration_s") or t.get("duracion_s") or 5)], ["--prompt", prompt]]
        for extra in intentos:
            r = subprocess.run([HIGGSFIELD, "generate", "cost", job] + extra + ["--json"], capture_output=True, text=True,
                               timeout=90)
            d = json_de_texto(r.stdout) or {}
            creditos = next((d[k] for k in ("credits", "cost", "total_credits", "price") if isinstance(d.get(k), (int, float))), None)
            if creditos is not None:
                fuera[t.get("toma")] = {"estado": "cotizado", "job_type": job, "creditos": creditos}
                break
        else:
            fuera[t.get("toma")] = {"estado": "cotización pendiente", "job_type": job, "detalle": (r.stderr or r.stdout)[-200:]}
    return fuera


def producir_higgsfield(man, out, plan_id, n):
    tomas = (man.get("tomas") or [])[:40]
    cotizaciones = cotizar(tomas)
    for t in tomas:
        c = cotizaciones.get(t.get("toma")) or {}
        if c.get("estado") == "cotizado":
            t["creditos_cotizados"], t["job_type_higgsfield"] = c["creditos"], c["job_type"]
        t["cotizacion"] = c.get("estado", "sin cotizar")
    base4 = os.path.join(TALLER, plan_id, "%02d" % n, "04", "material")
    base5 = os.path.join(TALLER, plan_id, "%02d" % n, "05", "material")
    for t in tomas:
        carpeta = os.path.join(out, "tomas", seguro(t.get("toma")))
        os.makedirs(os.path.join(carpeta, "entradas"), exist_ok=True)
        open(os.path.join(carpeta, "prompt.md"), "w", encoding="utf-8").write(
            "# %s · %s\n\n**Por qué IA:** %s\n\n**Modelo:** %s · **Modo:** %s · **Aspecto:** %s · **Duración:** %s s · "
            "**Créditos estimados:** %s · **Ruta:** %s\n\n## Prompt\n\n%s\n\n## Negativo\n\n%s\n\n> Nada se genera sin la "
            "aprobación de dirección (@maggasukha) toma por toma. La dirección cotiza el coste exacto antes de pedirla.\n" % (
                t.get("toma"), t.get("escena"), t.get("por_que_ia"), t.get("modelo"), t.get("modo"), t.get("aspecto"),
                t.get("duracion_s"), t.get("creditos_estimados"), t.get("ruta"), t.get("prompt_en"), t.get("negativo_en")))
        D.escribir(os.path.join(carpeta, "parametros.json"), t)
        for ent in t.get("entradas") or []:
            etapa, _, ident = str(ent).partition(":")
            if etapa == "04":
                origen = os.path.join(base4, "fotogramas", seguro(ident))
                if os.path.isdir(origen):
                    for f in os.listdir(origen):
                        shutil.copy(os.path.join(origen, f), os.path.join(carpeta, "entradas", f))
            elif etapa == "05":
                for sub in ("obras", "tarjetas"):
                    d = os.path.join(base5, sub)
                    for f in (os.listdir(d) if os.path.isdir(d) else []):
                        if f.startswith(seguro(ident) + "_") or f.startswith(seguro(ident) + "."):
                            shutil.copy(os.path.join(d, f), os.path.join(carpeta, "entradas", f))
    D.escribir(os.path.join(out, "contexto_fijo.json"), man.get("contexto_fijo") or {})
    with open(os.path.join(out, "tomas.csv"), "w", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, fieldnames=["toma", "escena", "modelo", "job_type_higgsfield", "modo", "aspecto", "duracion_s",
                                          "creditos_estimados", "creditos_cotizados", "cotizacion", "ruta", "por_que_ia"],
                           extrasaction="ignore")
        w.writeheader()
        for t in tomas:
            w.writerow(t)
    tot = man.get("total_creditos") or {}
    cotizadas = [t for t in tomas if t.get("creditos_cotizados") is not None]
    resumen = ("%d tomas preparadas para Higgsfield (prompt, parámetros e imágenes de entrada de 04 y 05); %d cotizadas con "
               "la CLI de Higgsfield (%s créditos en total, sin generar nada); estimación del agente: ruta mínima %s, media %s, "
               "completa %s." % (len(tomas), len(cotizadas), sum(t["creditos_cotizados"] for t in cotizadas), tot.get("minima"),
                                 tot.get("media"), tot.get("completa")))
    indice = ("# Preparación de Higgsfield\n\n%s\n\n| Toma | Escena | Modelo | Modo | Aspecto | s | Créditos | Ruta |\n"
              "|---|---|---|---|---|---|---|---|\n%s\n" % (resumen, "\n".join(
                  "| %s | %s | %s | %s | %s | %s | %s | %s |" % (t.get("toma"), t.get("escena"), t.get("modelo"), t.get("modo"),
                                                               t.get("aspecto"), t.get("duracion_s"), t.get("creditos_estimados"),
                                                               t.get("ruta")) for t in tomas)))
    return resumen, indice


# ─────────────────────────────── publicar con parte_avance ───────────────────────────────

def ubicaciones_agRUPADAS(enlaces, out=None):
    """Construye ubicaciones agrupadas por carpeta (Biblioteca y Drive) para parte_avance.publicar."""
    bibliotecas = []
    drives = []
    for k, v in enlaces.items():
        if v is None:
            continue
        enlace = str(v) or ""
        if not enlace or enlace == "-":
            continue
        if enlace.startswith(("/", "http")):
            medio = "Biblioteca" if "library?" in enlace or enlace.startswith("/library") else "Drive"
            ubicacion = {"medio": medio, "enlace": enlace, "que": k}
            if medio == "Biblioteca":
                bibliotecas.append(ubicacion)
            else:
                drives.append(ubicacion)
    return bibliotecas, drives


def entrega_como_parte(n, etapa, resumen, enlaces, out, plan_id, que_es, contexto, proposito, datos_tecnicos):
    """Publica una entrega usando parte_avance.publicar con estructura estandarizada."""
    import parte_avance as PA
    bibliotecas, drives = ubicaciones_agRUPADAS(enlaces, out)
    
    ubicaciones = bibliotecas + drives
    
    parte = {
        "proyecto": "#%02d" % n,
        "paso": etapa,
        "parte": "Material verificado multiformato",
        "estado": "verificado",
        "que_es": que_es,
        "contexto": contexto,
        "proposito": proposito,
        "datos_tecnicos": datos_tecnicos,
        "ubicaciones": ubicaciones,
    }
    
    try:
        r = PA.publicar(parte, de="taller-produccion")
        return r
    except Exception as e:
        log("publicar parte:", str(e)[:200])
        return {"ok": False, "error": str(e)}


# ─────────────────────────────── 2e. capturas reales de StarSeed OS ───────────────────────────────

_CAPTURAS_OS_JS = r"""
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');
const WIDTH = 1920, HEIGHT = 1080;
function seguro(nombre) {
  return String(nombre || 'captura').normalize('NFKD').replace(/[^\w.\-]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 80) || 'captura';
}
function rutasPantallas() {
  return {
    'Dashboard principal': '/dashboard', 'Network feed': '/network', 'Hub de comunidades': '/hub',
    'Biblioteca': '/library', 'Perfil de usuario': '/profile/test-user', 'Agentes IA': '/agent',
    'Red Mesh 3D': '/red-mesh', 'Trinity Dock': '/dashboard', 'Conexiones': '/conexiones',
    'Configuracion': '/agent?tab=settings',
  };
}
function resolverDestino(captura, mapa) {
  const p = String(captura.pantalla || '').trim();
  if (!p) return '/';
  if (p.startsWith('http://') || p.startsWith('https://') || p.startsWith('/')) return p;
  return mapa[p] || '/' + seguro(p).toLowerCase().replace(/_/g, '-');
}
async function capturarUna(page, captura, idx, out, baseUrl, mapa) {
  const escena = seguro(captura.escena || `esc${String(idx + 1).padStart(2, '0')}`);
  const nombre = seguro(captura.pantalla || `pantalla-${idx + 1}`);
  const archivo = `${escena}_${nombre}.png`;
  const destino = resolverDestino(captura, mapa);
  const url = destino.startsWith('http') ? destino : new URL(destino, baseUrl).toString();
  const espera = Math.max(0, Math.min(Number(captura.espera_ms) || 1500, 15000));
  try {
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 30000 });
    await page.waitForTimeout(espera);
    if (captura.selector) {
      const loc = page.locator(String(captura.selector)).first();
      if (await loc.count()) await loc.scrollIntoViewIfNeeded().catch(() => {});
    }
    const rutaPng = path.join(out, 'screenshots', archivo);
    fs.mkdirSync(path.dirname(rutaPng), { recursive: true });
    await page.screenshot({ path: rutaPng, fullPage: false });
    return { pantalla: captura.pantalla, accion: captura.accion || '', escena: captura.escena || '',
      archivo: path.posix.join('screenshots', archivo), url, estado: 'exitoso' };
  } catch (error) {
    return { pantalla: captura.pantalla, accion: captura.accion || '', escena: captura.escena || '',
      archivo: null, url, estado: 'error', error: String(error && error.message || error).slice(0, 300) };
  }
}
async function main() {
  const argIdx = process.argv.indexOf('--json');
  const payload = argIdx >= 0 ? JSON.parse(process.argv[argIdx + 1] || '{}') : {};
  const capturas = Array.isArray(payload.capturas) ? payload.capturas : [];
  const out = path.resolve(String(payload.out || 'capturas-os'));
  const baseUrl = String(payload.base_url || 'https://starseed-os.vercel.app');
  fs.mkdirSync(path.join(out, 'screenshots'), { recursive: true });
  fs.mkdirSync(path.join(out, 'videos'), { recursive: true });
  let browser;
  const resultados = [];
  try {
    browser = await chromium.launch({ headless: true });
    const context = await browser.newContext({
      viewport: { width: WIDTH, height: HEIGHT },
      recordVideo: { dir: path.join(out, 'videos'), size: { width: WIDTH, height: HEIGHT } },
    });
    const page = await context.newPage();
    const mapa = rutasPantallas();
    for (let i = 0; i < capturas.length; i++) resultados.push(await capturarUna(page, capturas[i] || {}, i, out, baseUrl, mapa));
    await context.close();
  } catch (error) {
    if (resultados.length === 0) for (const c of capturas)
      resultados.push({ pantalla: c.pantalla, accion: c.accion || '', escena: c.escena || '', archivo: null, estado: 'error', error: String(error && error.message || error).slice(0, 300) });
  } finally {
    if (browser) await browser.close().catch(() => {});
  }
  const resumen = { total: resultados.length, exitosos: resultados.filter(r => r.estado === 'exitoso').length, errores: resultados.filter(r => r.estado === 'error').length, capturas: resultados, salida: out };
  fs.writeFileSync(path.join(out, 'resumen.json'), JSON.stringify(resumen, null, 2));
  process.stdout.write(JSON.stringify(resumen) + '\n');
}
main().catch(err => { process.stdout.write(JSON.stringify({ total: 0, exitosos: 0, errores: 1, capturas: [], salida: '', error: String(err) }) + '\n'); process.exit(1); });
"""


def _ejecutar_capturas_os(capturas, out, base_url="https://starseed-os.vercel.app"):
    """Ejecuta Playwright (Node) para capturar pantallas reales. Devuelve resumen dict."""
    os.makedirs(out, exist_ok=True)
    payload = json.dumps({"capturas": capturas, "out": out, "base_url": base_url}, ensure_ascii=False)
    fd, script = tempfile.mkstemp(prefix=".capturas_os_", suffix=".js", dir=AQUI)
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as f:
            f.write(_CAPTURAS_OS_JS)
        try:
            r = subprocess.run(["node", script, "--json", payload], capture_output=True, text=True, timeout=900,
                               cwd=os.path.abspath(os.path.join(AQUI, "..", "..")))
            linea = next((x for x in (r.stdout or "").splitlines() if x.strip().startswith("{")), "")
            if linea:
                d = json.loads(linea)
                if isinstance(d, dict):
                    d.setdefault("salida", out)
                    return d
        except Exception as e:  # noqa: BLE001
            log("capturas_os", str(e)[:200])
    finally:
        try:
            os.remove(script)
        except OSError:
            pass
    return {"total": len(capturas), "exitosos": 0, "errores": len(capturas),
            "capturas": [{"pantalla": c.get("pantalla"), "accion": c.get("accion"), "escena": c.get("escena"),
                          "archivo": None, "estado": "error", "error": "no se pudo ejecutar la captura"}
                         for c in capturas], "salida": out}


INTRO_DURACION_S = 29.6
INTRO_MIN_DURACION_S = 60.0


def _duracion_video(ruta: str) -> float:
    """Duración en segundos de un vídeo con ffprobe; 0.0 si no se puede leer."""
    if not ruta or not os.path.exists(ruta):
        return 0.0
    r = subprocess.run(
        ["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "default=nw=1:nk=1", ruta],
        capture_output=True, text=True, timeout=30, check=False,
    )
    try:
        return float((r.stdout or "").strip())
    except (TypeError, ValueError):
        return 0.0


def buscar_intro_canonica(taller_base: str | None = None) -> str | None:
    """Ruta local de la intro canónica «Génesis del símbolo» si existe. No descarga."""
    base = os.path.abspath(taller_base or TALLER)
    candidatos = [
        os.path.join(base, "intro", "genesis_del_simbolo.mp4"),
        os.path.join(base, "intro", "intro_genesis_simbolo.mp4"),
        os.path.join(base, "00", "genesis_del_simbolo.mp4"),
        os.path.join(base, "genesis_del_simbolo.mp4"),
    ]
    env = os.environ.get("STARSEED_INTRO_CANONICA")
    if env:
        candidatos.insert(0, os.path.expanduser(env))
    for ruta in candidatos:
        if os.path.exists(ruta) and os.path.getsize(ruta) > 0:
            return ruta
    return None


def _materiales_por_escena(taller_base: str, plan_id: str, n: int) -> dict:
    """Índice escena->material disponible (animáticas 04, tarjetas 05)."""
    base = os.path.join(os.path.abspath(taller_base), plan_id, "%02d" % n)
    mats = {}
    anim = os.path.join(base, "04", "material", "animaticas")
    if os.path.isdir(anim):
        for nombre in os.listdir(anim):
            if nombre.lower().endswith(".mp4") and nombre.startswith("esc"):
                esc = os.path.splitext(nombre)[0]
                ruta = os.path.join(anim, nombre)
                mats.setdefault(esc, {})["mp4"] = ruta
                mats[esc]["duracion_s"] = _duracion_video(ruta)
    bocetos = os.path.join(base, "04", "material", "bocetos.json")
    if os.path.exists(bocetos):
        for h in D.leer(bocetos, []):
            if not isinstance(h, dict):
                continue
            esc = str(h.get("escena") or "")
            if not esc:
                continue
            mats.setdefault(esc, {})
            mp4 = h.get("mp4")
            if mp4 and os.path.exists(os.path.join(anim, os.path.basename(str(mp4)))):
                mats[esc]["mp4"] = os.path.join(anim, os.path.basename(str(mp4)))
            if h.get("formato"):
                mats[esc]["formato"] = h["formato"]
    tarjetas = os.path.join(base, "05", "material", "tarjetas")
    if os.path.isdir(tarjetas):
        for nombre in os.listdir(tarjetas):
            ruta = os.path.join(tarjetas, nombre)
            clave = os.path.splitext(nombre)[0]
            mats.setdefault(clave, {})["tarjeta"] = ruta
            m = re.match(r"(esc\d+)", nombre, re.I)
            if m:
                mats.setdefault(m.group(1).lower(), {}).setdefault("tarjetas", []).append(ruta)
    return mats


def plan_montaje(man: dict, materiales: dict, intro: str | None = None, intro_duracion_s: float = INTRO_DURACION_S) -> dict:
    """Plan determinista de montaje por bloques y cápsulas 9:16. PURA respecto a entradas."""
    bloques_out = []
    for b in (man.get("bloques") or []):
        if not isinstance(b, dict):
            continue
        escenas = [str(e) for e in (b.get("escenas") or []) if str(e)]
        items = []
        dur = 0.0
        for esc in escenas:
            m = materiales.get(esc) or {}
            d = float(m.get("duracion_s") or 0.0)
            items.append({"escena": esc, "mp4": m.get("mp4"), "duracion_s": d})
            dur += d
        con_intro = bool(intro) and dur >= INTRO_MIN_DURACION_S
        bloques_out.append({
            "id": str(b.get("id") or "B00"),
            "titulo": str(b.get("titulo") or ""),
            "escenas": escenas,
            "items": items,
            "duracion_s": round(dur, 3),
            "duracion_total_s": round(dur + (intro_duracion_s if con_intro else 0.0), 3),
            "con_intro": con_intro,
            "formato": "16:9",
        })
    caps_out = []
    for c in (man.get("capsulas") or []):
        if not isinstance(c, dict):
            continue
        escenas = [str(e) for e in (c.get("escenas") or []) if str(e)]
        items = []
        dur = 0.0
        for esc in escenas:
            m = materiales.get(esc) or {}
            d = float(m.get("duracion_s") or 0.0)
            items.append({"escena": esc, "mp4": m.get("mp4"), "duracion_s": d})
            dur += d
        con_intro = bool(intro) and dur >= INTRO_MIN_DURACION_S
        caps_out.append({
            "id": str(c.get("id") or "C00"),
            "titulo": str(c.get("titulo") or ""),
            "escenas": escenas,
            "items": items,
            "duracion_s": round(dur, 3),
            "duracion_total_s": round(dur + (intro_duracion_s if con_intro else 0.0), 3),
            "con_intro": con_intro,
            "formato": str(c.get("formato") or "9:16"),
            "duracion_objetivo_s": c.get("duracion_objetivo_s"),
        })
    return {"bloques": bloques_out, "capsulas": caps_out, "intro": intro, "intro_duracion_s": intro_duracion_s}


def _ffmpeg_concat(entradas: list, salida: str, cwd: str | None = None) -> bool:
    """Concatena MP4s con ffmpeg concat demuxer (copia de stream)."""
    existentes = [e for e in entradas if e and os.path.exists(e)]
    if not existentes:
        return False
    os.makedirs(os.path.dirname(os.path.abspath(salida)), exist_ok=True)
    if len(existentes) == 1:
        shutil.copy2(existentes[0], salida)
        return os.path.exists(salida)
    fd, lista = tempfile.mkstemp(prefix="concat-", suffix=".txt")
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as f:
            for ruta in existentes:
                f.write("file '%s'\n" % ruta.replace("'", "'\\''"))
        r = subprocess.run(
            ["ffmpeg", "-y", "-loglevel", "error", "-f", "concat", "-safe", "0", "-i", lista, "-c", "copy", salida],
            cwd=cwd, capture_output=True, text=True, timeout=1200, check=False,
        )
        return r.returncode == 0 and os.path.exists(salida) and os.path.getsize(salida) > 0
    finally:
        try:
            os.remove(lista)
        except OSError:
            pass


def _ffmpeg_vertical(origen: str, salida: str) -> bool:
    """Versión 9:16 por recorte centrado; copia audio si existe."""
    if not origen or not os.path.exists(origen):
        return False
    os.makedirs(os.path.dirname(os.path.abspath(salida)), exist_ok=True)
    vf = "scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920"
    r = subprocess.run(
        ["ffmpeg", "-y", "-loglevel", "error", "-i", origen, "-vf", vf, "-c:v", "libx264", "-preset", "veryfast",
         "-crf", "23", "-pix_fmt", "yuv420p", "-c:a", "aac", "-movflags", "+faststart", salida],
        capture_output=True, text=True, timeout=1200, check=False,
    )
    return r.returncode == 0 and os.path.exists(salida) and os.path.getsize(salida) > 0


def _intro_para_formato(intro: str, formato: str, trabajo_dir: str) -> str | None:
    """Devuelve intro en el formato pedido (genera versión vertical si hace falta)."""
    if not intro or not os.path.exists(intro):
        return None
    if formato != "9:16":
        return intro
    salida = os.path.join(trabajo_dir, "_intro_9x16.mp4")
    if os.path.exists(salida) and os.path.getsize(salida) > 0:
        return salida
    return salida if _ffmpeg_vertical(intro, salida) else None


def producir_montaje(man: dict, out: str, plan_id: str, n: int, taller_base: str | None = None) -> tuple:
    """Montaje de referencia por bloque y 3 cápsulas 9:16. Sin Higgsfield, sin red."""
    base = os.path.abspath(taller_base or TALLER)
    os.makedirs(out, exist_ok=True)
    materiales = _materiales_por_escena(base, plan_id, n)
    intro = buscar_intro_canonica(base)
    plan = plan_montaje(man, materiales, intro=intro, intro_duracion_s=INTRO_DURACION_S)

    bloques_dir = os.path.join(out, "bloques")
    caps_dir = os.path.join(out, "capsulas")
    os.makedirs(bloques_dir, exist_ok=True)
    os.makedirs(caps_dir, exist_ok=True)

    hechos_bloques = []
    for b in plan["bloques"]:
        entradas = [it["mp4"] for it in b["items"] if it.get("mp4")]
        nombre = seguro("%s_%s" % (b["id"], b["titulo"] or "bloque"))
        salida_base = os.path.join(bloques_dir, nombre + "_16x9.mp4")
        ok = _ffmpeg_concat(entradas, salida_base)
        salida_final = salida_base
        if ok and b["con_intro"] and intro:
            con_intro = os.path.join(bloques_dir, nombre + "_16x9_intro.mp4")
            if _ffmpeg_concat([intro, salida_base], con_intro):
                salida_final = con_intro
        hechos_bloques.append({**b, "mp4": salida_final if ok else None, "ok": ok})

    hechos_caps = []
    for c in plan["capsulas"]:
        entradas = [it["mp4"] for it in c["items"] if it.get("mp4")]
        nombre = seguro("%s_%s" % (c["id"], c["titulo"] or "capsula"))
        base_16x9 = os.path.join(caps_dir, nombre + "_base_16x9.mp4")
        ok_base = _ffmpeg_concat(entradas, base_16x9)
        salida_9x16 = os.path.join(caps_dir, nombre + "_9x16.mp4")
        ok = False
        if ok_base:
            ok = _ffmpeg_vertical(base_16x9, salida_9x16)
            if ok and c["con_intro"] and intro:
                intro_v = _intro_para_formato(intro, "9:16", caps_dir)
                if intro_v:
                    con_intro = os.path.join(caps_dir, nombre + "_9x16_intro.mp4")
                    if _ffmpeg_concat([intro_v, salida_9x16], con_intro):
                        salida_9x16 = con_intro
        hechos_caps.append({**c, "mp4": salida_9x16 if ok else None, "base_16x9": base_16x9 if ok_base else None, "ok": ok})

    resultado = {
        "plan": plan,
        "bloques": hechos_bloques,
        "capsulas": hechos_caps,
        "intro": intro,
        "sin_higgsfield": True,
    }
    D.escribir(os.path.join(out, "montaje.json"), resultado)

    lineas = [
        "# Montaje de referencia",
        "",
        "Montaje de referencia por bloques y cápsulas 9:16. Sin Higgsfield. La intro canónica «Génesis del símbolo» se antepone solo en piezas de 60 s o más.",
        "",
        "## Bloques",
        "| Bloque | Título | Escenas | Duración (s) | Intro | Salida |",
        "|---|---|---|---:|---|---|",
    ]
    for b in hechos_bloques:
        lineas.append("| %s | %s | %s | %.1f | %s | %s |" % (
            b["id"], (b.get("titulo") or "").replace("|", " "), ", ".join(b.get("escenas") or []),
            float(b.get("duracion_s") or 0), "sí" if b.get("con_intro") else "no",
            os.path.basename(b["mp4"]) if b.get("mp4") else "pendiente"))
    lineas += [
        "",
        "## Cápsulas 9:16",
        "| Cápsula | Título | Escenas | Duración (s) | Intro | Salida |",
        "|---|---|---|---:|---|---|",
    ]
    for c in hechos_caps:
        lineas.append("| %s | %s | %s | %.1f | %s | %s |" % (
            c["id"], (c.get("titulo") or "").replace("|", " "), ", ".join(c.get("escenas") or []),
            float(c.get("duracion_s") or 0), "sí" if c.get("con_intro") else "no",
            os.path.basename(c["mp4"]) if c.get("mp4") else "pendiente"))
    lineas += ["", "## Materiales", "- Animáticas 04 y tarjetas/rótulos 05 usados como referencia.", "- Sin generación Higgsfield."]
    indice = "\n".join(lineas) + "\n"
    resumen = ("%d bloques y %d cápsulas 9:16 montadas (referencia, sin Higgsfield)%s." % (
        sum(1 for b in hechos_bloques if b.get("ok")), sum(1 for c in hechos_caps if c.get("ok")),
        "; intro canónica antepuesta en piezas ≥ 60 s" if intro else "; intro canónica no encontrada (se omitió)"))
    return resumen, indice


def producir_capturas_os(man, out, base_url="https://starseed-os.vercel.app"):
    """Graba pantallas reales de StarSeed OS con Playwright: PNG y vídeo por captura."""
    capturas = [c for c in (man.get("capturas_os") or []) if isinstance(c, dict)][:40]
    os.makedirs(out, exist_ok=True)
    D.escribir(os.path.join(out, "capturas_os.json"), capturas)
    if not capturas:
        resumen = "0 capturas de StarSeed OS (manifiesto vacío)."
        indice = "# Capturas de StarSeed OS\n\n%s\n" % resumen
        D.escribir(os.path.join(out, "resumen.json"), {"total": 0, "exitosos": 0, "errores": 0, "capturas": [], "salida": out})
        return resumen, indice
    resultado = _ejecutar_capturas_os(capturas, out, base_url=base_url)
    D.escribir(os.path.join(out, "resumen.json"), resultado)
    filas = []
    for c in resultado.get("capturas", []):
        filas.append("| %s | %s | %s | %s | %s |" % (
            c.get("escena") or "", (c.get("pantalla") or "")[:50], (c.get("accion") or "")[:50],
            c.get("archivo") or "—", c.get("estado") or "—"))
    total = int(resultado.get("total", len(capturas)))
    ok = int(resultado.get("exitosos", 0))
    err = int(resultado.get("errores", max(0, total - ok)))
    resumen = ("%d capturas de StarSeed OS (%d exitosas, %d con error), PNG y vídeo 1920×1080 en %s."
               % (total, ok, err, out))
    indice = ("# Capturas reales de StarSeed OS\n\n%s\n\n"
              "| Escena | Pantalla | Acción | Archivo | Estado |\n|---|---|---|---|---|\n%s\n"
              % (resumen, "\n".join(filas)))
    return resumen, indice


# ─────────────────────────────── 3. entrega ───────────────────────────────

def ligeros(out):
    for raiz, _, archivos in os.walk(out):
        for a in archivos:
            ruta = os.path.join(raiz, a)
            if os.path.getsize(ruta) <= LIGERO_MB * 1024 * 1024 and not a.endswith(".blend"):
                yield ruta


def tar_b64(out, rutas):
    buf = io.BytesIO()
    with tarfile.open(fileobj=buf, mode="w:gz") as tf:
        for r in rutas:
            tf.add(r, arcname=os.path.relpath(r, out))
    return base64.b64encode(buf.getvalue()).decode()


def _rel_capa_etapa(n, etapa):
    exp = D.leer(os.path.join(D.CANAL, "a1", "expedientes.json"), {"casos": []})
    c = next((x for x in exp.get("casos", []) if x["id"] == n), {})
    return ("%s/#%02d · %s/%s/%s" % (c.get("categoria", ""), n, c.get("nombre", ""), D.carpeta_de(etapa), SUBCARPETA)).strip("/")


def entregar(out, n, etapa, plan_id, resumen, indice):
    # Maggabox: todo
    buf = io.BytesIO()
    with tarfile.open(fileobj=buf, mode="w") as tf:
        tf.add(out, arcname=".")
    destino = ruta_maggabox(n, etapa)
    r = subprocess.run([D.MB, "mkdir -p \"%s\" && tar xf - -C \"%s\"" % (destino, destino)], input=buf.getvalue(),
                       capture_output=True, timeout=1800)
    en_mb = r.returncode == 0
    # Drive: lo ligero, por lotes de ~18 MB, por el A1
    lote, tam, drive = [], 0, {"carpeta": ""}
    rutas = sorted(ligeros(out))
    md = "%s\n\n**En Biblioteca (Maggabox):** %s\n\n**En la Maggabox:** `%s`%s\n\n%s" % (
        resumen, url_bib, ruta_maggabox(n, etapa, shell=False), "\n\n**Copia en Drive:** %s" % drive.get("carpeta") if drive.get("carpeta") else "", indice)
    for i, ruta in enumerate(rutas):
        lote.append(ruta)
        tam += os.path.getsize(ruta)
        if tam > 18 * 1024 * 1024 or i == len(rutas) - 1:
            res = D.a1("python3 prd1201_a1.py subir_archivos %d %s" % (n, D._arg(D.carpeta_de(etapa))), 
                       entrada=tar_b64(out, lote), timeout=1800,
                       titulo="subir_archivos", contenido=md, cliente_drive=None)
            drive = res if res.get("ok") else drive
            lote, tam = [], 0
    rel_capa = _rel_capa_etapa(n, etapa)
    url_bib = D.enlace_biblioteca_capa(rel_capa)
    doc = D.a1("python3 prd1201_a1.py publicar %d %s %s %s %s" % (n, D._arg(etapa), D._arg(titulo), D._arg(D.carpeta_de(etapa)), D._arg("MAT-" + plan_id)), entrada=md, timeout=300)
    return {"maggabox": en_mb, "rel_capa": rel_capa, "biblioteca": url_bib, "drive": drive.get("carpeta"), "doc": doc.get("enlace")}


def _adjuntos_taller(out, enlaces):
    rel_capa = enlaces.get("rel_capa") or ""
    drive_url = enlaces.get("drive") or enlaces.get("doc") or ""
    salida = []
    for raiz, _, archivos in os.walk(out):
        for a in sorted(archivos):
            ruta = os.path.join(raiz, a)
            rel_arch = os.path.relpath(ruta, out).replace(os.sep, "/")
            ruta_capa = ("%s/%s" % (rel_capa, rel_arch)).strip("/")
            ext = os.path.splitext(a.lower())[1]
            fmt = {
                ".md": "markdown",
                ".json": "json",
                ".csv": "csv",
                ".png": "imagen",
                ".jpg": "imagen",
                ".svg": "vector-svg",
                ".mp4": "video",
                ".wav": "audio",
                ".mp3": "audio",
                ".otio": "timeline",
                ".edl": "timeline",
                ".kdenlive": "timeline",
                ".cube": "lut",
                ".html": "hyperframes-html",
                ".blend": "blender-3d",
            }.get(ext, "archivo")
            categoria, herramientas = D.categoria_y_herramientas_archivo(rel_arch, fmt)
            salida.append({
                "nombre": rel_arch,
                "formato": fmt,
                "categoria_media": categoria,
                "tamano": os.path.getsize(ruta),
                "ruta_capa": ruta_capa,
                "url_biblioteca": D.enlace_biblioteca_capa(rel_capa, rel_arch),
                "url_visor": "/biblioteca/visor?ruta=%s" % urllib.parse.quote(ruta_capa, safe=""),
                "url_preview": "/api/mando/canal-preview?archivo=%s" % urllib.parse.quote(ruta_capa, safe=""),
                "url_drive": drive_url,
                "herramientas_abiertas": herramientas,
                "version": "verificada",
            })
            if len(salida) >= 18:
                return salida
    return salida


def avisar(n, etapa, resumen, enlaces, out=None):
    url_bib = enlaces.get("biblioteca") or ""
    adjuntos = _adjuntos_taller(out, enlaces) if out and os.path.isdir(out) else []
    texto_mg = (
        "📦 MetaGenesis · material verificado — #%d · %s\n%s\n"
        "📂 Biblioteca (Maggabox): %s\n"
        "☁️ Copia en Drive: %s · 📄 Índice: %s"
        % (n, etapa, resumen, url_bib or "(Maggabox)", enlaces.get("drive") or "—", enlaces.get("doc") or "—")
    )
    contexto = {
        "proyecto": "#%02d" % n,
        "paso": etapa,
        "parte": "Material verificado multiformato",
        "estado": "verificado",
        "resumen": str(resumen or "")[:220],
    }
    nodos_sync = [
        {"nodo": "Mac taller", "estado": "sincronizado", "detalle": "Generación y QA locales"},
        {"nodo": "Maggabox", "estado": "sincronizado" if enlaces.get("maggabox") else "pendiente", "detalle": "Capa produccion-starseed"},
        {"nodo": "Oracle A1", "estado": "sincronizado", "detalle": "Índice Drive + puente @StarSeed_Design_bot"},
        {"nodo": "Google Drive", "estado": "respaldo" if enlaces.get("drive") else "pendiente", "detalle": "Copia externa de respaldo"},
        {"nodo": "Neuronas StarSeed", "estado": "sincronizado", "detalle": "Audiovisual y diseño · estado compartido"},
    ]
    capa_permisos = {
        "capa": "produccion-starseed",
        "visibilidad": "privada",
        "acceso": "lectura_escritura",
        "propietario": "@maggasukha",
        "ruta_raiz": str(enlaces.get("rel_capa") or ""),
    }
    try:
        D.publicar_entrega_en_metagenesis(
            texto_mg,
            adjuntos,
            de="taller-produccion",
            contexto=contexto,
            nodos_sync=nodos_sync,
            capa_permisos=capa_permisos,
        )
    except Exception as e_mg:  # noqa: BLE001
        log("metagenesis taller:", str(e_mg)[:120])
    html_txt = ("<b>📦 MetaGenesis · material verificado</b>\n\n#%d · %s\n%s\n\nEn Biblioteca (Maggabox) y copia en Drive («%s»)."
                % (n, html.escape(etapa), html.escape(resumen), SUBCARPETA))
    botones = [[t, u] for t, u in (("📄 Índice", enlaces.get("doc")), ("📁 Copia Drive", enlaces.get("drive"))) if u]
    import oracle_nodo as O
    O.ssh("cat > /tmp/taller-botones.json && sudo chown starseed /tmp/taller-botones.json", entrada=json.dumps(botones), timeout=60)
    return D.a1("python3 prd1201_a1.py avisar /tmp/taller-botones.json", entrada=html_txt, timeout=60)


# ─────────────────────────────── principal ───────────────────────────────

def producir(plan_id, n, clave, rehacer=False, nuevo_manifiesto=False):
    plan = next(p for p in D.PLANES_FIJOS if p["id"] == plan_id)
    etapa = D.nombre_etapa(n, clave)
    base = os.path.join(TALLER, plan_id, "%02d" % n, clave)
    estado_ruta = os.path.join(base, "estado.json")
    estado = D.leer(estado_ruta, {})
    if estado.get("fase") == "entregado" and not rehacer:
        return estado
    os.makedirs(base, exist_ok=True)
    t0 = time.time()
    estado.update({"fase": "manifiesto", "inicio": ahora(), "pid": os.getpid()})
    D.escribir(estado_ruta, estado)
    try:
        man = manifiesto(plan_id, n, clave, base, nuevo_manifiesto)
        out = os.path.join(base, "material")
        if rehacer and os.path.isdir(out):
            shutil.rmtree(out)
        os.makedirs(out, exist_ok=True)
        tipo = PRODUCTORES[plan_id][clave]
        estado["fase"] = "produciendo"
        D.escribir(estado_ruta, estado)
        if tipo == "referencias":
            resumen, indice = producir_referencias(man, out)
        elif tipo == "assets":
            resumen, indice = producir_assets(man, out, n, etapa)
        elif tipo == "bocetos":
            resumen, indice = producir_bocetos(man, out)
        elif tipo == "capturas_os":
            resumen, indice = producir_capturas_os(man, out)
        elif tipo == "montaje":
            resumen, indice = producir_montaje(man, out, plan_id, n)
        else:
            resumen, indice = producir_higgsfield(man, out, plan_id, n)
        D.escribir(os.path.join(out, "manifiesto.json"), man)
        Path(os.path.join(out, "LEEME.md")).write_text(indice, encoding="utf-8")
        # 02-12: NADA se entrega ni se avisa sin la verificación de un director principal de diseño: queda en revisión
        # (TALLER/<plan>/<nn>/<etapa>/material) y se entrega con `--entregar <director>` cuando esté verificado.
        estado.update({"fase": "en_revision", "fin": ahora(), "segundos": int(time.time() - t0), "resumen": resumen})
        D.escribir(estado_ruta, estado)
        log("en revisión", plan_id, n, clave, resumen[:160])
        return estado
        enlaces = entregar(out, n, etapa, plan_id, resumen, indice)  # noqa: F821 (solo con --entregar)
        # En la Mac solo quedan los ligeros (la Mac va justa de disco): lo pesado vive en la Maggabox
        for raiz, _, archivos in os.walk(out):
            for a in archivos:
                if a.endswith(".blend") or os.path.getsize(os.path.join(raiz, a)) > LIGERO_MB * 1024 * 1024:
                    os.remove(os.path.join(raiz, a))
        estado.update({"fase": "entregado", "fin": ahora(), "segundos": int(time.time() - t0), "resumen": resumen,
                       "enlaces": enlaces})
        log("entregado", plan_id, n, clave, resumen[:160])
    except Exception as e:  # noqa: BLE001
        estado.update({"fase": "fallo", "error": "%s: %s" % (type(e).__name__, str(e)[:300]), "fin": ahora(),
                       "intentos": estado.get("intentos", 0) + 1})
        log("fallo", plan_id, n, clave, estado["error"])
    estado.pop("pid", None)
    D.escribir(estado_ruta, estado)
    return estado


def pendientes():
    """[(plan, caso, clave)] con la etapa terminada y sin material entregado (para el director)."""
    fuera = []
    for plan_id, prods in PRODUCTORES.items():
        plan = next((p for p in D.PLANES_FIJOS if p["id"] == plan_id), None)
        if not plan:
            continue
        for n in plan["casos"]:
            for clave in prods:
                etapa = D.nombre_etapa(n, clave)
                if not D.resultado(plan_id, n, etapa, D.pasos(etapa)[-1]):
                    continue
                if plan_id == "PAZ1202" and clave == "07" and not (
                        os.path.exists(os.path.join(TALLER, plan_id, "%02d" % n, "04", "estado.json"))
                        or os.path.isdir(os.path.join(TALLER, plan_id, "%02d" % n, "04", "material", "traducciones-higgsfield"))):
                    continue  # 07 usa los fotogramas de 04
                if clave == "08" and not os.path.isdir(os.path.join(TALLER, plan_id, "%02d" % n, "04", "material")):
                    continue  # 08 monta sobre animáticas de 04
                e = D.leer(os.path.join(TALLER, plan_id, "%02d" % n, clave, "estado.json"), {})
                if e.get("fase") in ("entregado",) or (e.get("fase") in ("manifiesto", "produciendo") and D._pid_vivo(e.get("pid"))):
                    continue
                if e.get("fase") == "fallo" and e.get("intentos", 0) >= 2:
                    continue
                fuera.append((plan_id, n, clave))
    return fuera


def entregar_verificado(plan_id, n, clave, director):
    """Entrega lo que un director principal de diseño verificó (nombre del director y fecha quedan en el estado)."""
    etapa = D.nombre_etapa(n, clave)
    base = os.path.join(TALLER, plan_id, "%02d" % n, clave)
    estado = D.leer(os.path.join(base, "estado.json"), {})
    if estado.get("fase") != "en_revision":
        raise RuntimeError("no está en revisión: %s" % estado.get("fase"))
    out = os.path.join(base, "material")
    for raiz, _, archivos in os.walk(out):
        for a in archivos:
            ruta = os.path.join(raiz, a)
            rel_arch = os.path.relpath(ruta, out).replace(os.sep, "/")
            if a.endswith((".md", ".csv", ".json", ".html", ".svg", ".ass", ".srt", ".otio", ".edl")):
                txt = Path(ruta).read_text(encoding="utf-8", errors="ignore")
                if not sin_nombres_entrega(rel_arch, txt):
                    raise RuntimeError("%s nombra a una persona: no se entrega" % rel_arch)
    indice = Path(os.path.join(out, "LEEME.md")).read_text(encoding="utf-8") if os.path.exists(os.path.join(out, "LEEME.md")) else ""
    enlaces = entregar(out, n, etapa, plan_id, estado.get("resumen", ""), indice)
    
    plan = next((p for p in D.PLANES_FIJOS if p["id"] == plan_id), {})
    nombres = {c["id"]: c.get("nombre", "") for c in D.leer(os.path.join(D.CANAL, "a1", "expedientes.json"), {"casos": []}).get("casos", [])}
    nombre_proyecto = nombres.get(n, "#%02d" % n)
    
    resumen = estado.get("resumen", "")
    que_es = "%s de %s · %s" % (etapa, nombre_proyecto, plan_id)
    contexto = "Material verificado multiformato tras revisión de dirección principal: %s" % director
    proposito = "Entrega de producción audiovisual para integración en MetaGenesis y difusión en redes."
    datos_tecnicos = []
    if n:
        datos_tecnicos.append("Proyecto #%02d" % n)
        datos_tecnicos.append("Etapa: %s" % etapa)
        datos_tecnicos.append("Verificado por: %s" % director)
    datos_tecnicos.append("Formato: multiformato (MP4, PNG, JSON, CSV, MD, SVG)")
    
    entrega_como_parte(n, etapa, resumen, enlaces, out, plan_id, que_es, contexto, proposito, datos_tecnicos)
    estado.update({"fase": "entregado", "verificado_por": director, "entregado": ahora(), "enlaces": enlaces})
    D.escribir(os.path.join(base, "estado.json"), estado)
    return estado


def main(argv):
    if "--entregar" in argv:
        i = argv.index("--entregar")
        e = entregar_verificado(argv[0], int(argv[1]), argv[2], argv[i + 1])
        print(json.dumps({k: e.get(k) for k in ("fase", "verificado_por", "enlaces")}, ensure_ascii=False))
        return 0
    if "--pendientes" in argv:
        print(json.dumps(pendientes()))
        return 0
    plan_id, n, clave = argv[0], int(argv[1]), argv[2]
    e = producir(plan_id, n, clave, rehacer="--rehacer" in argv, nuevo_manifiesto="--nuevo-manifiesto" in argv)
    print(json.dumps({k: e.get(k) for k in ("fase", "resumen", "enlaces", "error")}, ensure_ascii=False))
    return 0 if e.get("fase") == "entregado" else 1


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
