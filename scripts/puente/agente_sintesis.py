#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Agente de síntesis diaria de producción audiovisual (SDP1111D).

Máquina de tres fases por día (recolectar→redactar→entregar) guardada en
starseed_memory_root/produccion-audiovisual/estado.json. Horas en
America/Mexico_City (00:30, 06:30, 07:54). Encola con encargar_por_flota en
olas/cola-suenos-sintesis.json, nunca lanza orquestador. Puntúa con
decidir.consultar('puntuar') y entrega con sintesis_telegram.enviar: primero
resumen 1500-3000 caracteres y luego síntesis completa. Guarda markdown en
starseed_memory_root/produccion-audiovisual/sintesis/AAAA-MM-DD.md con escritura
atómica. Una sola entrega al día. Cerrojo en ~/.starseed/cerrojos/.
CLI plan|ciclo|estado [--seco --json].

PET1112D (2026-11-12): la cola `cola-suenos-sintesis.json` no la escaneaba nadie — el
encargo va ahora por la vía de la flota que SÍ funciona (`encargar_por_flota` con
«tanda_viva» al orquestador vivo, como agente_referencias_diseno), los prompts de las
tareas salen dentro del tope de la flota (16000 del analista libre) y, si a las 07:54 no
hay texto, la flota gratuita redacta la síntesis en UN paso, se guarda, se sube a Drive
(carpeta «Síntesis diarias», alias alex-docs) y se envía: un día nunca queda sin síntesis.

ALC1113G (2026-11-14): tres secciones nuevas — «GitHub y comunidad técnica» (proyectos del día,
qué aprender y propuestas para la Librería), «Alcance: contactos y mensajes para aprobar»
(borradores pendientes y /alcance) y «Promoción y canales»; datos de starseed_memory_root/alcance/.
"""
from __future__ import annotations
import argparse
import json
import os
import re
import sys
import time
import unicodedata
import urllib.request
from datetime import datetime, timedelta, timezone

DIRECTORIO = os.path.dirname(os.path.abspath(__file__))
if DIRECTORIO not in sys.path:
    sys.path.insert(0, DIRECTORIO)

import sintesis_fuentes as SF
import sintesis_tareas as ST
import sintesis_telegram as SG
import suenos as S
import alcance_recomendaciones as AR
import agente_alcance as AA

def _navegador_estado(raiz: str) -> dict:
    """Estado del navegador propio: sesiones vivas y última comprobación."""
    ruta_estado = os.path.expanduser("~/.starseed/navegador/estado.json")
    try:
        with open(ruta_estado, encoding="utf-8") as f:
            datos = json.load(f)
        sesiones = datos.get("sesiones", {})
        vivas = [nombre for nombre, datos in sesiones.items() if datos.get("estado") == "viva"]
        return {"ok": True, "vivas": vivas, "total": len(sesiones), "detalle": sesiones}
    except (OSError, ValueError):
        return {"ok": False, "vivas": [], "total": 0, "detalle": {}, "motivo": "sin_estado"}

RAIZ = os.environ.get("STARSEED_ROOT") or os.path.dirname(os.path.dirname(DIRECTORIO))
AGENTE = "sintesis-produccion"
REL_ESTADO = "starseed_memory_root/produccion-audiovisual/estado.json"
REL_OLAS = "starseed_memory_root/olas"
NOMBRE_COLA = "cola-suenos-sintesis.json"
REL_SINTESIS = "starseed_memory_root/produccion-audiovisual/sintesis"
CERROJO_DIR = os.path.expanduser("~/.starseed/cerrojos")
HORAS_RECOLECTAR = 0.5  # 00:30
HORAS_REDACTAR = 6.5    # 06:30
HORAS_ENTREGAR = 7.9    # 07:54
RESUMEN_MIN, RESUMEN_MAX = 1500, 3000
ZONA = "America/Mexico_City"
CADA_HORAS = 0.25  # el director llama cada 15 min
DIAS_COLA = 7  # lo propio de más días sale de la cola (lo caducado se re-encarga)
TOPE_PROMPT = 14000  # el analista libre de la flota topea el prompt en 16000 (analista.MAX_PROMPT_LIBRE)
TOPE_PREVIA = 4000   # texto a tope de cada síntesis previa dentro del contexto
TOPE_INFORME = 1500  # texto a tope de cada informe nuevo
TOPE_RESUMEN = 4000  # el resumen de actividad, si es dict grande, sale a tope
TOPE_SALIDA = 2500   # cada salida de análisis del día dentro del encargo de respaldo
CARPETA_DOC = "1PenzAWw1VWpSAMXa7ms2VRrEhJ5uFbmI"  # «Síntesis diarias» de Drive (alex-docs)

# CAN1130D: una síntesis = un mensaje (tablero + pie ☀️), como mucho 3 ideas nuevas y
# «Avanzó» solo con prueba de hoy. Al desplegar esto en el A1, la dirección retira el
# respaldo provisional con estas órdenes exactas:
ORDEN_RETIRAR_RESPALDO = (
    "systemctl --user disable --now starseed-sintesis-respaldo.timer",
    "systemctl --user disable --now starseed-sintesis-respaldo.service",
    "rm -f ~/.config/systemd/user/starseed-sintesis-respaldo.timer "
    "~/.config/systemd/user/starseed-sintesis-respaldo.service",
    "rm -f ~/.starseed/peticiones/sintesis_respaldo.sh",
    "mv ~/.starseed/peticiones/sintesis_hoy.py "
    "~/.starseed/peticiones/sintesis_hoy.py.retirado-1130",
    "systemctl --user daemon-reload",
)
MAX_IDEAS_DIA = 3
MESES_CORTOS = ("ene", "feb", "mar", "abr", "may", "jun",
                "jul", "ago", "sep", "oct", "nov", "dic")
PALABRAS_TEMA_VACIAS = {
    "para", "con", "por", "los", "las", "una", "uno", "del", "que", "como",
    "mas", "sus", "este", "esta", "desde", "entre", "sobre", "nuevo", "nueva",
}

# ALC1113G: secciones nuevas para la síntesis
SECCIONES_RESPALDO = ("Portada y rotación", "Noticias con fuente y fecha", "Actividad de Maggasukha",
                      "Referencias de diseño", "Ideas de vídeo y redes", "Guiones y storyboard",
                      "YouTube", "Mañana (la rotación del día siguiente)",
                      "GitHub y comunidad técnica", "Alcance: contactos y mensajes para aprobar",
                      "Promoción y canales")
CIFRAS_RESPALDO = (3000, 9000)

FECHA_RE = re.compile(r"^(\d{4}-\d{2}-\d{2})\.md$")

HGF_DIR = "starseed_memory_root/produccion/higgsfield"
HGF_PROYECTOS_OFICIALES = (
    "sistema-diseno", "recorrido-os", "paz", "manifiesto",
    "fase-semilla", "videos-4-5", "personajes", "redes"
)
HGF_MAX_PROPUESTAS_DIA = 2
HGF_MODELO_POR_DEFECTO = "magi_2"
# Un modelo premium solo se propone con un motivo escrito (§4).
HGF_MODELOS_PREMIUM = {"seedance_2_0", "seedance_2_5", "flux_3_video",
                       "cinema_studio_3_0", "cinema_studio_4_0"}


def _como_fecha(ahora=None):
    if ahora is None:
        return datetime.now(timezone.utc)
    if isinstance(ahora, datetime):
        return ahora.replace(tzinfo=timezone.utc) if ahora.tzinfo is None else ahora.astimezone(timezone.utc)
    if isinstance(ahora, (int, float)):
        return datetime.fromtimestamp(float(ahora), timezone.utc)
    try:
        d = datetime.fromisoformat(str(ahora).replace("Z", "+00:00"))
        return d.replace(tzinfo=timezone.utc) if d.tzinfo is None else d.astimezone(timezone.utc)
    except ValueError:
        return datetime.now(timezone.utc)


def _iso(ahora):
    return _como_fecha(ahora).strftime("%Y-%m-%dT%H:%M:%SZ")


def _fecha_cdmx(ahora):
    """Fecha en zona horaria de Ciudad de México."""
    try:
        import zoneinfo
        tz = zoneinfo.ZoneInfo(ZONA)
        return _como_fecha(ahora).astimezone(tz).date().isoformat()
    except Exception:
        return _como_fecha(ahora).date().isoformat()


def _hora_cdmx(ahora):
    """Hora decimal en zona horaria de Ciudad de México."""
    try:
        import zoneinfo
        tz = zoneinfo.ZoneInfo(ZONA)
        dt = _como_fecha(ahora).astimezone(tz)
        return dt.hour + dt.minute / 60.0
    except Exception:
        dt = _como_fecha(ahora)
        return dt.hour + dt.minute / 60.0


def _dentro(iso, ahora, horas=0):
    if not iso:
        return False
    try:
        t = _como_fecha(datetime.fromisoformat(str(iso).replace("Z", "+00:00")))
    except ValueError:
        return False
    return abs((_como_fecha(ahora) - t).total_seconds()) < timedelta(hours=horas).total_seconds()


def estado_vacio():
    return {"version": 1, "fecha": None, "fase": "recolectar", "ultimo_ciclo": None, "ciclos": 0,
            "entregada": False, "tareas_encoladas": {}, "sintesis_path": None, "puntuacion": None,
            "respaldo": False}


def _leer_json(ruta, defecto):
    try:
        with open(ruta, encoding="utf-8") as f:
            return json.load(f)
    except (OSError, ValueError):
        return defecto


def _escribir_json(ruta, datos):
    os.makedirs(os.path.dirname(ruta), exist_ok=True)
    tmp = f"{ruta}.{os.getpid()}.tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(datos, f, ensure_ascii=False, indent=1)
        f.write("\n")
    os.replace(tmp, ruta)


def _escribir_texto(ruta, texto):
    os.makedirs(os.path.dirname(ruta), exist_ok=True)
    tmp = f"{ruta}.{os.getpid()}.tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        f.write(texto)
    os.replace(tmp, ruta)


def _cerrojo(ruta=None, espera_s=60):
    import fcntl
    ruta = ruta or os.path.join(CERROJO_DIR, "sintesis.lock")
    os.makedirs(os.path.dirname(ruta), exist_ok=True)
    f = open(ruta, "a")
    tomado = False
    try:
        t0 = time.time()
        while True:
            try:
                fcntl.flock(f, fcntl.LOCK_EX | fcntl.LOCK_NB)
                tomado = True
                break
            except BlockingIOError:
                if time.time() - t0 > espera_s:
                    break
                time.sleep(0.5)
        yield tomado
    finally:
        if tomado:
            try:
                fcntl.flock(f, fcntl.LOCK_UN)
            except OSError:
                pass
        f.close()


def cargar_estado(raiz):
    ruta = os.path.join(raiz, REL_ESTADO)
    d = _leer_json(ruta, {}) or {}
    base = estado_vacio()
    base.update({k: v for k, v in d.items() if k in base})
    return base


def guardar_estado(raiz, estado):
    _escribir_json(os.path.join(raiz, REL_ESTADO), estado)


def _siguiente_n(estado, fecha):
    return int((estado.get("tareas_encoladas") or {}).get(fecha, 0)) + 1


def _fase_actual(ahora):
    """Determina la fase según la hora en CDMX."""
    h = _hora_cdmx(ahora)
    if h < HORAS_RECOLECTAR:
        return "recolectar"
    if h <= HORAS_REDACTAR:
        return "redactar"
    return "entregar"


def _debe_entregar(estado, ahora):
    """True si toca entregar (fase entregar y no entregada hoy)."""
    fecha = _fecha_cdmx(ahora)
    return _fase_actual(ahora) == "entregar" and not (estado.get("fecha") == fecha and estado.get("entregada"))


def _encoger_contexto(ctx, previa=TOPE_PREVIA, informe=TOPE_INFORME, resumen=TOPE_RESUMEN, imaginaciones=8):
    """El 2026-11-12 el contexto real hizo 821 KB (~117 KB por prompt): por encima del tope de la
    flota. Devuelve una copia con los textos a tope (no muta el original)."""
    fuera = dict(ctx or {})
    fuera["sintesis_previas"] = [dict(s, texto=str(s.get("texto") or "")[:previa])
                                 for s in (fuera.get("sintesis_previas") or [])]
    fuera["informes"] = [dict(i, texto=str(i.get("texto") or "")[:informe])
                         for i in (fuera.get("informes") or [])][:12]
    fuera["imaginacion"] = [{"agente": x.get("agente"), "ruta": x.get("ruta")}
                            for x in (fuera.get("imaginacion") or [])][:imaginaciones]
    actividad = fuera.get("resumen_actividad")
    if isinstance(actividad, (dict, list)) and len(json.dumps(actividad, ensure_ascii=False)) > resumen:
        fuera["resumen_actividad"] = json.dumps(actividad, ensure_ascii=False)[:resumen]
    return fuera


def _a_topes(tareas, tope=TOPE_PROMPT):
    """Último freno: ningún prompt sale del tope de la flota; si recorta, deja la instrucción final."""
    cierre = ("\n\n(Encargo recortado al tope de la flota.) Entrega el análisis en JSON: "
              "cada hallazgo con fuente, fecha y por qué importa.")
    for t in tareas or []:
        texto = str(t.get("prompt") or "")
        if len(texto) > tope:
            t["prompt"] = texto[:max(0, tope - len(cierre))] + cierre
    return tareas


def _generar_id_higgsfield(fecha: str, n: int) -> str:
    return "HGF%s%03d" % (fecha.replace("-", ""), n)


def _leer_propuestas_higgsfield(raiz: str) -> list:
    ruta = os.path.join(raiz, HGF_DIR, "propuestas.json")
    try:
        with open(ruta, encoding="utf-8") as f:
            datos = json.load(f)
        return datos if isinstance(datos, list) else datos.get("propuestas", [])
    except (OSError, ValueError):
        return []


def _prompt_de_propuesta_higgsfield(propuesta: dict) -> str:
    """PURA: el prompt real (`--prompt …`), venga el comando en lista o en cadena."""
    comando = (propuesta or {}).get("comando") or []
    partes = comando if isinstance(comando, (list, tuple)) else str(comando).split()
    for i, token in enumerate(partes):
        if str(token) == "--prompt" and i + 1 < len(partes):
            return " ".join(str(partes[i + 1]).split())
    return ""


def _clave_pieza_higgsfield(propuesta: dict) -> tuple:
    """PURA (SES1122C): misma pieza+modelo+prompt = la misma pieza, no una nueva."""
    p = propuesta or {}
    return (
        " ".join(str(p.get("pieza") or "pieza visual").split()),
        " ".join(str(p.get("modelo") or "seedance-2.0").split()),
        _prompt_de_propuesta_higgsfield(p),
    )


def _leer_aprobaciones_higgsfield(raiz: str) -> dict:
    ruta = os.path.join(raiz, HGF_DIR, "aprobaciones.json")
    try:
        with open(ruta, encoding="utf-8") as f:
            datos = json.load(f)
        return datos if isinstance(datos, dict) else {}
    except (OSError, ValueError):
        return {}


def _guardar_propuestas_higgsfield(raiz: str, propuestas: list):
    ruta = os.path.join(raiz, HGF_DIR, "propuestas.json")
    os.makedirs(os.path.dirname(ruta), exist_ok=True)
    tmp = f"{ruta}.{os.getpid()}.tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(propuestas, f, ensure_ascii=False, indent=1)
        f.write("\n")
    os.replace(tmp, ruta)


def _sustituir_propuestas_viejas(existentes: list, fecha: str) -> tuple[list, bool]:
    """PURA (HGF1129C): marca «sustituida» toda orden vieja con sintaxis inválida.

    No borra nada: las 15 propuestas de `generate <job_type>` (sin `create`) y
    créditos inventados se conservan con su motivo para que quede la historia.
    """
    import higgsfield_brief as hb

    cambiado = False
    for propuesta in existentes or []:
        if not isinstance(propuesta, dict):
            continue
        if str(propuesta.get("estado") or "").strip().lower() != "pendiente":
            continue
        if not propuesta.get("comando"):
            continue
        if hb.comando_es_create(propuesta.get("comando")):
            continue
        motivo = (
            "Sustituida: orden con sintaxis antigua (`generate <job_type>`, sin `create`) "
            "y créditos no cotizados. La sustituye una propuesta nueva con orden real y "
            "`generate cost`."
        )
        propuesta["motivo_anterior"] = propuesta.get("motivo", "")
        propuesta["motivo"] = motivo
        propuesta["motivo_sustitucion"] = motivo
        propuesta["estado"] = "sustituida"
        propuesta["sustituida_en"] = fecha
        cambiado = True
    return existentes or [], cambiado


def _rutas_paquete_higgsfield(raiz: str, clave: str) -> list[str]:
    """HGF1129C: dónde puede vivir el paquete HGF1129E de un proyecto."""
    return [
        os.path.join(raiz, HGF_DIR, "paquetes", "%s.json" % clave),
        os.path.join(raiz, HGF_DIR, "paquete.json"),
        os.path.expanduser("~/.starseed/produccion/paquetes/%s.json" % clave),
        os.path.expanduser("~/.starseed/produccion/higgsfield/paquete.json"),
    ]


def _leer_paquete_higgsfield(raiz: str, clave: str) -> dict:
    """Lee el paquete del proyecto; {} si no existe. Un paquete de otro proyecto no vale."""
    for ruta in _rutas_paquete_higgsfield(raiz, clave):
        try:
            with open(ruta, encoding="utf-8") as f:
                datos = json.load(f)
        except (OSError, ValueError):
            continue
        if not isinstance(datos, dict):
            continue
        if os.path.basename(ruta) == "paquete.json" and datos.get("clave") not in (None, clave):
            continue
        return datos
    return {}


def _plantillas_higgsfield() -> list[dict]:
    """PURA (HGF1129C): piezas del §4 con el modelo que toca por plano.

    Final por defecto: MAGI-2 `magi_2` 1080p desde el fotograma de Blender.
    Borrador 720p barato solo donde el movimiento aún es dudoso. Un modelo
    premium exigiría `premium_motivo` escrito en la plantilla.
    """
    return [
        {"proyecto": "sistema-diseno", "pieza": "plano final de referencia de marca",
         "job_type": "magi_2", "modelo": "magi_2", "tipo": "final",
         "prompt": "Cinematic brand reference animation, liquid crystal geometry, golden ratio composition, deep night palette, no logos or symbols",
         "duracion": 5, "resolucion": "1080p",
         "imagen": "03 Bocetos Blender/fotograma-inicio.png", "tomas": 1,
         "motivo": "Plano final de marca desde el fotograma de Blender; MAGI-2 1080p es el modelo por defecto del §4"},
        {"proyecto": "recorrido-os", "pieza": "borrador de movimiento del recorrido",
         "job_type": "seedance_2_0_mini", "modelo": "seedance_2_0_mini", "tipo": "borrador",
         "prompt": "StarSeed OS Nexus walkthrough, crystal liquid interface, slow camera move, organic transitions",
         "duracion": 5, "resolucion": "720p", "tomas": 1,
         "motivo": "El movimiento del recorrido aún es dudoso: primero un borrador barato 720p, no el plano final"},
        {"proyecto": "manifiesto", "pieza": "plano final de apertura del manifiesto",
         "job_type": "magi_2", "modelo": "magi_2", "tipo": "final",
         "prompt": "Manifesto opening sequence, Rajdhani typography and intentional motion, burnished gold on deep night, no wordmarks",
         "duracion": 8, "resolucion": "1080p",
         "imagen": "03 Bocetos Blender/fotograma-inicio.png", "tomas": 1,
         "motivo": "Apertura tipográfica final desde el boceto de Blender con MAGI-2 1080p"},
        {"proyecto": "fase-semilla", "pieza": "plano final del centro social piloto",
         "job_type": "magi_2", "modelo": "magi_2", "tipo": "final",
         "prompt": "Seed phase pilot social center, organic architecture, terracotta and living matter, warm community light",
         "duracion": 5, "resolucion": "1080p",
         "imagen": "03 Bocetos Blender/fotograma-inicio.png", "tomas": 1,
         "motivo": "Plano final del centro piloto desde el fotograma de Blender; MAGI-2 1080p"},
        {"proyecto": "paz", "pieza": "plano final de vesica piscis",
         "job_type": "magi_2", "modelo": "magi_2", "tipo": "final",
         "prompt": "Vesica piscis as universal language, flower of life growing into a consciousness network, burnished gold and horizon green on deep night",
         "duracion": 5, "resolucion": "1080p",
         "imagen": "03 Bocetos Blender/fotograma-inicio.png", "tomas": 1,
         "motivo": "Plano final de paz desde el fotograma de Blender; MAGI-2 1080p"},
        {"proyecto": "personajes", "pieza": "plano final de personajes icono",
         "job_type": "magi_2", "modelo": "magi_2", "tipo": "final",
         "prompt": "StarSeed character icons, liquid crystal orbs, palette by trait, organic reveal, centered composition",
         "duracion": 5, "resolucion": "1080p",
         "imagen": "03 Bocetos Blender/fotograma-inicio.png", "tomas": 1,
         "motivo": "Revelación final de personajes desde Blender; MAGI-2 1080p"},
        {"proyecto": "redes", "pieza": "short vertical final",
         "job_type": "magi_2", "modelo": "magi_2", "tipo": "final",
         "prompt": "Vertical 9:16 short, liquid crystal loop, hook in the first three seconds, subtle brand orbit, no wordmark",
         "duracion": 5, "resolucion": "1080p",
         "imagen": "03 Bocetos Blender/fotograma-inicio.png", "tomas": 1,
         "motivo": "Short vertical final desde el fotograma de Blender; MAGI-2 1080p"},
    ]


def _lanzar_higgsfield(argv: list) -> dict:
    """Solo `generate cost`: nunca lanza una generación."""
    import subprocess

    try:
        proceso = subprocess.run(argv, capture_output=True, text=True,
                                 stdin=subprocess.DEVNULL, timeout=60)
    except (OSError, subprocess.SubprocessError) as error:
        return {"codigo": 1, "stdout": "", "stderr": str(error)}
    return {"codigo": proceso.returncode, "stdout": proceso.stdout, "stderr": proceso.stderr}


def _cotizar_higgsfield(comando: list, lanzar=None) -> float | None:
    """Cotiza la orden con `generate cost`; None si no se puede (entonces no se propone)."""
    import higgsfield_brief as hb

    argv = hb.cotizacion_comando(comando)
    if not argv:
        return None
    try:
        resultado = (lanzar or _lanzar_higgsfield)(argv)
    except (OSError, ValueError):
        return None
    if isinstance(resultado, dict):
        try:
            if int(resultado.get("codigo") or 0) != 0:
                return None
        except (TypeError, ValueError):
            return None
        salida = resultado.get("stdout")
    else:
        salida = resultado
    return hb.credito_de_salida(salida)


def _propuesta_siguiente_paso(plantilla: dict, paso: dict, fecha: str) -> dict:
    """PURA: la propuesta que no gasta cuando el paquete no abre la puerta."""
    return {
        "proyecto": plantilla["proyecto"],
        "pieza": plantilla["pieza"],
        "modelo": "sin gasto",
        "comando": [],
        "gasta": False,
        "tipo": "flujo",
        "etapa": paso["etapa"],
        "siguiente_paso": paso["nombre"],
        "carpeta": paso["carpeta"],
        "tomas": 0,
        "creditos_estimados": 0,
        "motivo": ("El paquete no tiene aprobadas las etapas 1-5; toca «%s» (%s). "
                   "No gasta créditos." % (paso["nombre"], paso["carpeta"])),
        "estado": "pendiente",
        "fecha": fecha,
    }


def _creditos_texto(valor) -> str:
    """PURA: créditos legibles sin romper con floats cotizados (12,5)."""
    try:
        return "%g" % float(valor)
    except (TypeError, ValueError):
        return "—"


def _generar_propuestas_higgsfield(raiz: str, fecha: str, ahora=None, lanzar=None) -> list:
    """Genera hasta 2 propuestas de Higgsfield para proyectos oficiales.

    HGF1129C: deduplica por (proyecto, pieza, sha256 de la orden); usa la sintaxis
    real `generate create`; cotiza con `generate cost` (si no puede, no propone);
    y solo propone gasto si el paquete tiene aprobadas las etapas 1-5. Si no,
    propone el siguiente paso del flujo, que no gasta. `lanzar` es inyectable en
    pruebas: las órdenes `create` nunca se ejecutan aquí.
    """
    import higgsfield_brief as hb

    hoy = _fecha_cdmx(ahora) if ahora else _fecha_cdmx(None)
    if fecha != hoy:
        return []

    existentes = _leer_propuestas_higgsfield(raiz)
    existentes, sustituidas = _sustituir_propuestas_viejas(existentes, fecha)
    ids_existentes = {str(p.get("id")) for p in existentes if isinstance(p, dict)}
    claves = {hb.clave_orden(p) for p in existentes if isinstance(p, dict)}

    n = 1
    nuevas = []
    for plantilla in _plantillas_higgsfield():
        if len(nuevas) >= HGF_MAX_PROPUESTAS_DIA:
            break
        paquete = _leer_paquete_higgsfield(raiz, plantilla["proyecto"])
        propuesta = None
        if not hb.etapas_aprobadas_1_5(paquete):
            paso = hb.siguiente_paso_flujo(paquete)
            propuesta = _propuesta_siguiente_paso(plantilla, paso, fecha)
        else:
            if plantilla["modelo"] in HGF_MODELOS_PREMIUM and not plantilla.get("premium_motivo"):
                continue
            comando = hb.comando_create(
                plantilla["job_type"], plantilla["prompt"], plantilla["duracion"],
                plantilla.get("resolucion"), plantilla.get("imagen"))
            candidata = {"proyecto": plantilla["proyecto"], "pieza": plantilla["pieza"],
                         "comando": comando}
            if hb.clave_orden(candidata) in claves:
                continue
            creditos = _cotizar_higgsfield(comando, lanzar=lanzar)
            if creditos is None:
                continue
            propuesta = {
                "proyecto": plantilla["proyecto"],
                "pieza": plantilla["pieza"],
                "modelo": plantilla["modelo"],
                "comando": comando,
                "gasta": True,
                "tipo": plantilla.get("tipo", "final"),
                "tomas": int(plantilla.get("tomas") or 1),
                "creditos_estimados": creditos,
                "cotizado": True,
                "motivo": plantilla["motivo"],
                "estado": "pendiente",
                "fecha": fecha,
            }
            if plantilla.get("premium_motivo"):
                propuesta["premium_motivo"] = plantilla["premium_motivo"]

        if hb.clave_orden(propuesta) in claves:
            continue
        pid = _generar_id_higgsfield(fecha, n)
        while pid in ids_existentes:
            n += 1
            pid = _generar_id_higgsfield(fecha, n)
        propuesta["id"] = pid
        nuevas.append(propuesta)
        ids_existentes.add(pid)
        claves.add(hb.clave_orden(propuesta))
        n += 1

    if nuevas or sustituidas:
        _guardar_propuestas_higgsfield(raiz, existentes + nuevas)
    return nuevas


def _seccion_higgsfield(propuestas: list) -> str:
    """Genera la sección markdown 'Producción con Higgsfield' para la síntesis."""
    if not propuestas:
        return ""
    lineas = ["", "## Producción con Higgsfield", ""]
    for p in propuestas:
        lineas.append("### %s · %s" % (p["proyecto"], p["pieza"]))
        lineas.append("")
        lineas.append("- **Modelo:** %s" % p["modelo"])
        lineas.append("- **Tomas:** %d" % p["tomas"])
        if p.get("gasta") is False:
            lineas.append("- **Créditos estimados:** 0 (no gasta)")
            lineas.append("- **Siguiente paso:** %s (%s)" % (
                p.get("siguiente_paso") or "flujo", p.get("carpeta") or "paquete"))
        else:
            lineas.append("- **Créditos estimados:** %s (cotizados con `generate cost`)" % _creditos_texto(p["creditos_estimados"]))
        lineas.append("- **Motivo:** %s" % p["motivo"])
        lineas.append("- **Estado:** REQUIERE APROBACIÓN")
        lineas.append("- **Comando para aprobar:** `/higgsfield aprobar %s`" % p["id"])
        lineas.append("")
    return "\n".join(lineas)


def encargar_por_flota(raiz, tareas, ahora=None, vivos=None, apto=None, libre=None, fundir=None):
    """PET1112D: la vía que la flota SÍ toma (agente_referencias_diseno.encargar_por_flota):
    1. poda lo propio de más de DIAS_COLA que YA estaba en la cola y funde en
       olas/cola-suenos-sintesis.json (atómico); las tareas recién encargadas no se podan;
    2. con un orquestador VIVO apto y con análisis libre que arrancó después, las tareas van
       a su cola viva (la releerá al quedar un hueco);
    3. sin uno vivo, la cola queda lista (se lanza desde Genesis); nunca arranca un orquestador.
    `vivos`, `apto`, `libre` y `fundir` son inyectables (pruebas)."""
    import suenos as S
    momento = _como_fecha(ahora)
    r = S.rutas(raiz)
    ruta_cola = os.path.join(r["olas"], NOMBRE_COLA)
    previas = S._leer_json(ruta_cola, [])
    lista = previas if isinstance(previas, list) else (previas.get("tareas") or [] if isinstance(previas, dict) else [])
    limite = _iso(momento - timedelta(days=DIAS_COLA))

    def podar(ts):
        return [t for t in ts if isinstance(t, dict)
                and (t.get("agente") != AGENTE or str(t.get("creada") or "") >= limite)]

    fusion = fundir or S.fundir_tareas
    # La poda es solo de lo que YA estaba en la cola: lo recién encargado se funde tal cual.
    solo_previas = podar(lista)
    S._escribir_json(ruta_cola, fusion(solo_previas, tareas))
    fuera = {"ok": True, "cola": "%s/%s" % (REL_OLAS, NOMBRE_COLA), "tareas": [t["id"] for t in tareas]}
    if not tareas:
        return fuera.update(accion="nada", mensaje="Sin tareas que encargar.") or fuera
    vivos = S.orquestadores_vivos() if vivos is None else vivos
    apto_orq, mtime_orq = S.orquestador_instalado_apto() if apto is None else apto
    if libre is None:
        try:
            import agente_referencias_diseno as IR
            libre = IR.analista_libre_instalado()
        except Exception:
            libre = (False, 0.0)
    sabe_libre, mtime_libre = libre
    propio = [o for o in vivos if o.get("cola") == NOMBRE_COLA]
    otros = [o for o in vivos if o.get("cola") != NOMBRE_COLA]
    if not apto_orq or not sabe_libre:
        fuera.update(accion="cola_lista", motivo="sin_orquestador_apto" if not apto_orq else "sin_analisis_libre",
                     mensaje="Cola lista en %s: nada se mete en una cola viva." % fuera["cola"])
    elif propio:
        fuera.update(accion="releida", pid=propio[0].get("pid"),
                     mensaje="Un orquestador ya corre esta cola: la releerá al quedar un hueco.")
    elif otros and S.puede_sonar(otros[0], max(float(mtime_orq or 0), float(mtime_libre or 0))):
        o = otros[0]
        viva = os.path.join(r["olas"], o["cola"])
        prev = S._leer_json(viva, [])
        vl = prev if isinstance(prev, list) else (prev.get("tareas") or [] if isinstance(prev, dict) else [])
        fus = fusion(vl, tareas)
        S._escribir_json(viva, fus if isinstance(prev, list) else dict(prev, tareas=fus))
        fuera.update(accion="tanda_viva", pid=o.get("pid"), cola_viva=o["cola"],
                     mensaje="%d encargo(s) añadidos a la cola viva (%s), con el tope de análisis propio." % (len(tareas), o["cola"]))
    elif otros:
        fuera.update(accion="esperar", pid=otros[0].get("pid"), cola_viva=otros[0].get("cola"),
                     mensaje="El orquestador vivo arrancó antes del analista: la cola queda lista para cuando termine.")
    else:
        fuera.update(accion="cola_lista", motivo="sin_orquestador",
                     mensaje="No hay orquestador vivo: la cola queda lista en %s (se lanza desde Genesis)." % fuera["cola"])
    return fuera


def _recolectar(raiz, estado, ahora, encargar, jev, seco, home=None):
    """Fase 1: arma el contexto (a topes), genera las tareas y encarga por la vía de la flota."""
    fecha = _fecha_cdmx(ahora)
    ctx = _encoger_contexto(SF.contexto(raiz, hoy=fecha, ahora=ahora.timestamp(), casa=home))
    tareas = _a_topes(ST.generar_tareas_analisis(ctx, raiz, ahora=_iso(ahora)))
    if seco:
        return {"accion": "seco", "mensaje": "(seco) nada se escribe ni se encarga", "tareas": []}
    if not tareas:
        return {"accion": "nada", "mensaje": "Sin tareas de análisis hoy.", "tareas": []}
    try:
        encargo = (encargar or encargar_por_flota)(raiz, tareas, ahora=ahora)
    except Exception as e:
        return {"ok": False, "accion": "error", "mensaje": f"No se pudo encargar: {type(e).__name__}"}
    estado["tareas_encoladas"][fecha] = len(tareas)
    estado["encargo"] = encargo
    return {"accion": encargo.get("accion") or "cola_lista", "cola": encargo.get("cola"),
            "tareas": [t["id"] for t in tareas], "encargo": encargo,
            "mensaje": encargo.get("mensaje") or f"Cola de síntesis lista ({len(tareas)} tareas)."}


def _redactar(raiz, estado, ahora, jev, seco):
    """Fase 2: recoge salidas, funde en síntesis y pide revisión (inyectable en tests)."""
    # En implementación real, el director de autodesarrollo recoge salidas y encarga redacción+revisión.
    # Aquí solo marcamos que la fase avanza; la redacción real se hace via tareas encoladas.
    return {"accion": "esperando_salidas", "mensaje": "Esperando salidas de análisis para redactar."}


def _puntuar(estado_sintesis, jev):
    """Consulta a Jev para puntuar la calidad."""
    if jev is False:
        return {"respuesta": "medio", "p": None, "medio": "regla"}
    try:
        import decidir
        return decidir.consultar(
            "puntuar",
            {"sintesis": estado_sintesis},
            "¿La síntesis tiene todo dato con fuente y fecha, nada inventado y secciones completas?",
            niveles="bajo,medio,alto",
            regla="medio",
            quien=AGENTE,
        )
    except Exception:
        return {"respuesta": "medio", "p": None, "medio": "regla"}


def _resumen_1500_3000(texto):
    """Extrae un resumen de 1500-3000 caracteres."""
    if len(texto) <= RESUMEN_MAX:
        return texto
    # Busca corte en párrafo
    for i in range(RESUMEN_MIN, min(RESUMEN_MAX, len(texto))):
        if texto[i] == "\n":
            return texto[:i]
    return texto[:RESUMEN_MAX]


# ─── CAN1130D: progreso real, ideas nuevas y un solo mensaje ─────────────────

def _fecha_humana(fecha):
    """PURA: «2026-11-30» → «30 nov» (el pie del §4); si no es fecha, la deja igual."""
    try:
        dia = datetime.strptime(str(fecha)[:10], "%Y-%m-%d")
        return f"{dia.day} {MESES_CORTOS[dia.month - 1]}"
    except (ValueError, TypeError):
        return str(fecha or "")


def _misma_fecha(valor, fecha):
    """PURA: ¿el valor (ISO, fecha o texto) cae en la fecha AAAA-MM-DD pedida?"""
    if not valor or not fecha:
        return False
    hallada = re.search(r"(\d{4}-\d{2}-\d{2})", str(valor))
    return bool(hallada and hallada.group(1) == str(fecha)[:10])


def _normalizar_titulo(texto):
    """PURA: minúsculas, sin acentos ni signos, espacios simples (para no repetir ideas)."""
    base = unicodedata.normalize("NFKD", str(texto or ""))
    base = "".join(c for c in base if not unicodedata.combining(c))
    base = re.sub(r"[^a-z0-9]+", " ", base.lower())
    return " ".join(base.split())


def _tokens_tema(texto):
    """PURA: palabras con peso del título, sin vacías (similitud de tema sin modelo)."""
    return {p for p in _normalizar_titulo(texto).split()
            if (len(p) > 2 or p.isdigit()) and p not in PALABRAS_TEMA_VACIAS}


def _similitud_tema(a, b):
    """PURA: Jaccard de palabras con peso; 0 si alguno no tiene tema."""
    temas_a, temas_b = _tokens_tema(a), _tokens_tema(b)
    if not temas_a or not temas_b:
        return 0.0
    return len(temas_a & temas_b) / len(temas_a | temas_b)


def _titulo_idea(item):
    """PURA: el título de una idea venga como texto o como dict del agente."""
    if isinstance(item, str):
        return item.strip()
    if isinstance(item, dict):
        for clave in ("titulo", "título", "title", "idea", "nombre", "texto"):
            valor = item.get(clave)
            if isinstance(valor, str) and valor.strip():
                return valor.strip()
    return ""


def _extraer_ideas(datos):
    """PURA: títulos de ideas de un JSON de agente, del banco o de recomendaciones."""
    if isinstance(datos, dict):
        for clave in ("ideas", "propuestas", "recomendaciones", "hallazgos", "resultados"):
            if isinstance(datos.get(clave), list):
                return [x for x in (_titulo_idea(i) for i in datos[clave]) if x]
        return []
    if isinstance(datos, list):
        return [x for x in (_titulo_idea(i) for i in datos) if x]
    return []


def _recortar_titulo(texto):
    """PURA: corta el detalle («Vídeo 4: guion…») y deja el título de la idea."""
    limpio = re.sub(r"\*\*|__", "", str(texto or "")).strip()
    return re.split(r"\s+[—–-]\s+|:", limpio, maxsplit=1)[0].strip()


def _ideas_del_texto(texto):
    """PURA: viñetas de la sección «Ideas…» de la síntesis, ya sin el detalle."""
    en_ideas, fuera = False, []
    for linea in str(texto or "").splitlines():
        limpia = linea.strip()
        if limpia.startswith("#"):
            titulo = re.sub(r"^#{1,6}\s*", "", limpia)
            en_ideas = "idea" in titulo.lower()
            continue
        if not en_ideas:
            continue
        vineta = re.match(r"^[-*]\s+(.+)$", limpia)
        if vineta:
            titulo = _recortar_titulo(vineta.group(1))
            if titulo:
                fuera.append(titulo)
    return fuera


# ─── ALC1113G: Generación de las tres secciones nuevas ──────────────────────

def _leer_jsonl(ruta):
    """Lee un JSONL línea a línea; una línea rota no tumba el resto."""
    salida = []
    try:
        with open(ruta, encoding="utf-8") as f:
            for linea in f:
                linea = linea.strip()
                if not linea:
                    continue
                try:
                    salida.append(json.loads(linea))
                except ValueError:
                    continue
    except OSError:
        return []
    return salida


def _cargar_casos(home=None):
    """Los casos del canal (~/.starseed/peticiones/expedientes.json), o []."""
    base = home or os.path.expanduser("~")
    datos = _leer_json(os.path.join(base, ".starseed", "peticiones", "expedientes.json"), [])
    if isinstance(datos, dict):
        datos = datos.get("casos") or []
    return [c for c in datos if isinstance(c, dict)] if isinstance(datos, list) else []


def _banco_ideas(home=None):
    """Los títulos del banco de ideas (~/.starseed/peticiones/banco_ideas.json)."""
    base = home or os.path.expanduser("~")
    return _extraer_ideas(_leer_json(
        os.path.join(base, ".starseed", "peticiones", "banco_ideas.json"), []))


def _ideas_del_dia(raiz, fecha, home=None, texto=None):
    """Ideas de hoy: agente de ideas, recomendaciones del día o la sección «Ideas»."""
    candidatos = _extraer_ideas(_leer_json(os.path.join(
        raiz, "starseed_memory_root", "imaginacion", "agentes",
        "sintesis-%s-ideas.json" % fecha), []))
    for item in _leer_jsonl(os.path.join(raiz, "starseed_memory_root",
                                         "sintesis", "recomendaciones.jsonl")):
        if (isinstance(item, dict) and _misma_fecha(item.get("fecha"), fecha)
                and str(item.get("estado") or "propuesta") == "propuesta"):
            titulo = _titulo_idea(item)
            if titulo:
                candidatos.append(titulo)
    if not candidatos:
        candidatos = _ideas_del_texto(texto)
    return candidatos


def _avance_de_hoy(casos, fecha):
    """PURA: lo que cambió hoy con prueba en el historial del caso; si no, «nada nuevo»."""
    partes = []
    for caso in casos or []:
        for hito in caso.get("historial") or []:
            if not isinstance(hito, dict) or not _misma_fecha(hito.get("fecha"), fecha):
                continue
            que = " ".join(str(hito.get("que") or "").split())
            if not que:
                continue
            prueba = " ".join(str(hito.get("prueba") or "").split())
            partes.append("#%s %s%s" % (caso.get("id"), que,
                                        " (%s)" % prueba if prueba else ""))
            break
    return "; ".join(partes[:5]) if partes else "nada nuevo en tus casos desde ayer"


def _te_toca_decidir(casos):
    """PURA: los casos en estado «decides», con su número y nombre."""
    nombres = ["#%s %s" % (c.get("id"), c.get("nombre") or "")
               for c in casos or [] if c.get("estado") == "decides"]
    return ", ".join(n.strip() for n in nombres[:5]) if nombres else "nada"


def _deduplicar_ideas(candidatos, banco=(), casos=(), maximo=MAX_IDEAS_DIA):
    """PURA: hasta `maximo` ideas nuevas; fuera lo repetido por título o por tema."""
    defendidas = [t for t in (_titulo_idea(x) for x in banco or []) if t]
    defendidas += [str(c.get("nombre") or "") for c in casos or []
                   if isinstance(c, dict) and c.get("nombre")]
    normalizadas = {_normalizar_titulo(t) for t in defendidas}
    fuera = []
    for candidato in candidatos or []:
        titulo = _recortar_titulo(_titulo_idea(candidato))
        normal = _normalizar_titulo(titulo)
        if not normal or normal in normalizadas:
            continue
        if any(_similitud_tema(titulo, previa) >= 0.6 for previa in defendidas):
            continue
        fuera.append(titulo)
        defendidas.append(titulo)
        normalizadas.add(normal)
        if len(fuera) >= maximo:
            break
    return fuera


def _tarjeta_resumen(fecha, casos, ideas):
    """El pie ☀️ del §4 (texto y botones) por el mensajero único del canal."""
    import canal_mensajes as CM
    return CM.resumen_dia(_fecha_humana(fecha), _avance_de_hoy(casos, fecha),
                          _te_toca_decidir(casos), ideas)


def _tablero_png(casos, fecha, home=None):
    """Ruta del tablero si el módulo del repo (CAN1130F) o el provisional lo dejan listo."""
    base = home or os.path.expanduser("~")
    try:
        import tablero_produccion as T
        for nombre in ("generar_png", "dibujar", "renderizar"):
            funcion = getattr(T, nombre, None)
            if callable(funcion):
                ruta = funcion(casos, fecha, base)
                if ruta and os.path.exists(ruta):
                    return ruta
    except Exception:  # el tablero es opcional: si no está, va el pie solo
        pass
    for ruta in (os.path.join(base, ".starseed", "canal", "tablero-%s.png" % fecha),
                 os.path.join(base, ".starseed", "canal", "tablero.png")):
        if os.path.exists(ruta):
            return ruta
    return None


def _cargar_recomendaciones_dia(raiz, fecha):
    """Carga las recomendaciones de alcance_recomendaciones del día (propuesta-<fecha>.json)."""
    try:
        ruta = os.path.join(raiz, "starseed_memory_root", "alcance", "propuestas", f"propuesta-{fecha}.json")
        with open(ruta, encoding="utf-8") as f:
            data = json.load(f)
        return data.get("paquetes", []) if isinstance(data, dict) else []
    except (OSError, ValueError):
        return []


def _cargar_borradores_alcance(raiz, fecha):
    """Carga los borradores de alcance pendientes de aprobación del día (borradores-<fecha>.json)."""
    try:
        ruta = os.path.join(raiz, "starseed_memory_root", "alcance", "borradores", f"borradores-{fecha}.json")
        with open(ruta, encoding="utf-8") as f:
            data = json.load(f)
        lista = data if isinstance(data, list) else (data.get("borradores") or [])
        return [b for b in lista if isinstance(b, dict) and b.get("estado") == "esperando-aprobacion"]
    except (OSError, ValueError):
        return []


def _cargar_fichas_github_dia(raiz, fecha):
    """Carga las fichas de GitHub del día (alcance/github/<fecha>.json)."""
    try:
        ruta = os.path.join(raiz, "starseed_memory_root", "alcance", "github", f"{fecha}.json")
        with open(ruta, encoding="utf-8") as f:
            data = json.load(f)
        lista = data if isinstance(data, list) else (data.get("fichas") or [])
        return [f for f in lista if isinstance(f, dict)]
    except (OSError, ValueError):
        return []


def _seccion_github_comunidad_tecnica(raiz, fecha, max_proyectos=10):
    """Genera la sección 'GitHub y comunidad técnica': 5-10 proyectos del día con enlace, qué hacen,
    qué aprender/implementar en StarSeed OS (de alcance_recomendaciones) y propuestas para la Librería."""
    fichas = _cargar_fichas_github_dia(raiz, fecha)
    recomendaciones = _cargar_recomendaciones_dia(raiz, fecha)
    
    # Mapear recomendaciones por obj_id de ficha
    rec_por_ficha = {}
    for r in recomendaciones:
        obj_id = r.get("_ficha_obj_id") or r.get("obj_id")
        if obj_id:
            rec_por_ficha[obj_id] = r
    
    lineas = ["## GitHub y comunidad técnica", ""]
    count = 0
    for ficha in fichas:
        if count >= max_proyectos:
            break
        nombre = ficha.get("nombre_publico", "")
        que_hacen = ficha.get("que_hacen", "")
        enlace = f"https://github.com/{nombre}" if nombre and "/" in nombre else ""
        area = ficha.get("area_starseed", "")
        obj_id = ficha.get("obj_id", "")
        
        rec = rec_por_ficha.get(obj_id, {})
        que_adoptar = rec.get("que_adoptar", "")
        por_que = rec.get("por_que", "")
        esfuerzo = rec.get("esfuerzo", "")
        riesgo = rec.get("riesgo", "")
        licencia_compatible = rec.get("licencia_compatible", False)
        
        lineas.append(f"### {nombre}")
        if enlace:
            lineas.append(f"- **Enlace:** {enlace}")
        lineas.append(f"- **Qué hacen:** {que_hacen[:300]}")
        if area:
            lineas.append(f"- **Área StarSeed:** {area}")
        if que_adoptar:
            lineas.append(f"- **Qué adoptar/implementar:** {que_adoptar}")
        if por_que:
            lineas.append(f"- **Por qué:** {por_que}")
        if esfuerzo:
            lineas.append(f"- **Esfuerzo:** {esfuerzo} (S=pequeño, M=medio, L=grande)")
        if riesgo:
            lineas.append(f"- **Riesgo:** {riesgo}")
        if licencia_compatible is not None:
            lineas.append(f"- **Licencia compatible:** {'Sí' if licencia_compatible else 'No'}")
        lineas.append("")
        count += 1
    
    if count == 0:
        lineas.append("_Sin proyectos analizados hoy._")
        lineas.append("")
    
    # Propuestas para la Librería
    if recomendaciones:
        lineas.append("### Propuestas para la Librería (en esperando-aprobación)")
        lineas.append("")
        for r in recomendaciones[:5]:
            lineas.append(f"- **{r.get('que_adoptar', 'Sin título')}** ({r.get('area_sistema', 'otro')}) — "
                         f"Esfuerzo: {r.get('esfuerzo', '?')}, Riesgo: {r.get('riesgo', '?')}, "
                         f"Licencia compatible: {'Sí' if r.get('licencia_compatible') else 'No'}")
        lineas.append("")
    
    return "\n".join(lineas)


def _seccion_alcance_contactos(raiz, fecha):
    """Genera la sección 'Alcance: contactos y mensajes para aprobar': borradores pendientes
    con id, destinatario, canal y motivo, y cómo aprobarlos (/alcance)."""
    borradores = _cargar_borradores_alcance(raiz, fecha)
    
    lineas = ["## Alcance: contactos y mensajes para aprobar", ""]
    
    if not borradores:
        lineas.append("_Sin borradores pendientes de aprobación hoy._")
        lineas.append("")
        return "\n".join(lineas)
    
    lineas.append(f"Hay **{len(borradores)} borrador(es) pendientes** de aprobación (estado: `esperando-aprobacion`).")
    lineas.append("Para aprobarlos, usa el bot de Telegram @StarSeed_Design_bot con comando `/alcance` o")
    lineas.append("la sección **Acciones de Maggasukha** en Genesis (`/genesis?pestana=acciones`).")
    lineas.append("")
    lineas.append("| ID | Destinatario | Canal | Motivo |")
    lineas.append("|----|--------------|-------|--------|")
    
    for b in borradores:
        bid = b.get("id", "")
        dest = b.get("destinatario", "")
        canal_obj = b.get("canal", {})
        canal = canal_obj.get("medio", "desconocido") if isinstance(canal_obj, dict) else str(canal_obj)
        motivo = b.get("motivo", "")[:100]
        lineas.append(f"| {bid} | {dest} | {canal} | {motivo} |")
    
    lineas.append("")
    lineas.append("**Cómo aprobar:**")
    lineas.append("- En Telegram: `/alcance` → lista pendientes → `/aprobar <id>` o `/editar <id> <nuevo texto>` o `/rechazar <id>`")
    lineas.append("- En Genesis: sección **Acciones de Maggasukha** → ve el borrador completo → botón **Aprobar**")
    lineas.append("- La aprobación guarda el hash del texto, destinatario, canal y hora; cualquier cambio invalida la aprobación.")
    lineas.append("")
    
    return "\n".join(lineas)


def _seccion_promocion_canales(raiz, fecha):
    """Genera la sección 'Promoción y canales': recomendaciones para el repo, canales de StarSeed,
    sitios nuevos para presentar el sistema, y próximos pasos con piezas audiovisuales. Rotación diaria."""
    from datetime import date
    hoy = date.fromisoformat(fecha)
    dia_año = hoy.timetuple().tm_yday
    
    # Rotación diaria de áreas (7 áreas, rotan cada día)
    areas_rotacion = [
        "fediverso",
        "nostr", 
        "matrix",
        "red-mesh",
        "gobernanza",
        "ia-local",
        "solarpunk-regenerativa"
    ]
    area_hoy = areas_rotacion[dia_año % len(areas_rotacion)]
    
    lineas = ["## Promoción y canales", ""]
    lineas.append(f"### Rotación diaria: **{area_hoy}**")
    lineas.append("")
    
    # 1. Recomendaciones para el repo
    lineas.append("### Repositorio GitHub (StarSeedSystem/starseed-system)")
    lineas.append("- **README:** Añadir badge de versión, badges de estado (build, tests, licencia), sección 'Cómo contribuir' enlazando a CONTRIBUTING.md")
    lineas.append("- **CONTRIBUTING.md:** Crear con guía de primeros pasos, flujo de PR, estilo de código, tests, y cómo proponer features (issues + 'good first issue')")
    lineas.append("- **Good first issues:** Etiquetar 3-5 issues existentes como 'good first issue' y 'help wanted' por área rotativa")
    lineas.append("- **Discussions:** Activar categorías: 'Ideas', 'Preguntas', 'Show and tell', 'Anuncios'; fijar post de bienvenida")
    lineas.append("- **Topics:** Añadir topics relevantes: `decentralized-social`, `operating-system`, `p2p`, `mesh-network`, `local-first`, `democracy`, `cooperatives`, `solarpunk`")
    lineas.append("- **Roadmap:** Añadir `ROADMAP.md` con fases Semilla/Fruto/Cosecha y hitos técnicos; enlazar desde README")
    lineas.append("- **Vista previa social:** Configurar `og:image`, `twitter:card`, `description` en `next.config.ts` y metadata de la app")
    lineas.append("")
    
    # 2. Canales propios de StarSeed
    lineas.append("### Canales y páginas de StarSeed")
    lineas.append("- **YouTube (Sociedad StarSeed):** Publicar 1 short semanal rotando áreas (esta semana: {area}); "
                 "añadir capítulo 'Cómo funciona StarSeed OS' con timestamps; playlist 'Fases del OS'".format(area=area_hoy))
    lineas.append("- **Instagram (Sociedad StarSeed):** 3 posts/semana: 1 carrusel educativo (fase actual), 1 reels técnico (demo), "
                 "1 cita/filosofía (Tríada); stories con encuestas sobre gobernanza")
    lineas.append("- **Telegram (@StarSeed_Design_bot y canal):** Anunciar síntesis diaria en canal público; "
                 "botones de reacción en posts; encuesta semanal '¿Qué área explorar?'")
    lineas.append("- **Web (starseed-os.vercel.app):** Landing con hero animado (Trinity), demo interactivo del dock, "
                 "sección 'Únete a una Sangha' con mapa; métricas de adopción en /genesis")
    lineas.append("")
    
    # 3. Sitios nuevos según contexto (rotación por área)
    lineas.append(f"### Sitios nuevos para presentar el sistema (área: {area_hoy})")
    sitios_por_area = {
        "fediverso": [
            "Mastodon/Instance admin forums: publicar en #fediverse #activitypub con demo de federación",
            "Fediverse.to / Fedidb: añadir instancia StarSeed cuando haya servidor propio",
            "SocialHub / Fediverse.party: listar como proyecto de OS social descentralizado"
        ],
        "nostr": [
            "Nostr.dev / NIPs repo: proponer NIP para 'Social OS' con OS como relay",
            "Damus / Amethyst / Coracle: pedir review de integración Nostr en el OS",
            "Nostr band / plebdevs: anuncio en comunidades de desarrolladores Nostr"
        ],
        "matrix": [
            "Matrix.org / Element.io: propuesta de widget StarSeed en Element X",
            "Matrix rooms: #decentralized-web:matrix.org, #p2p:matrix.org — demo de salas sincronizadas",
            "MSC (Matrix Spec Changes): proponer MSC para 'Social OS capabilities'"
        ],
        "red-mesh": [
            "Meshtastic forum / Discord: caso de uso 'OS en malla LoRa', demo con Astraura mesh",
            "Reticulum / Yggdrasil / Briar dev chats: integración de transporte mesh en OS",
            "LoRaWAN / The Things Network: gateway comunitario para Sanghas"
        ],
        "gobernanza": [
            "Decidim / Consul / Loomio / Polis: importar propuestas de gobernanza como módulos OS",
            "Participedia / Civic Tech Field Guide: ficha de StarSeed OS como herramienta democrática",
            "GovTech / Open Government Partnership: caso de estudio de soberanía digital"
        ],
        "ia-local": [
            "LocalAI / Ollama / llama.cpp / GPT4All: plugin StarSeed para modelos locales",
            "Hugging Face Spaces: demo interactiva de Exocórtex (IA personal) en el OS",
            "AI Safety / Alignment forums: arquitectura de IA propiedad del usuario (no del sistema)"
        ],
        "solarpunk-regenerativa": [
            "Solarpunk Subreddit / Discord / Mastodon: 'OS para ecoaldeas y comunidades regenerativas'",
            "GEN (Global Ecovillage Network) / RIVE: piloto en 3 ecoaldeas con mesh + OS",
            "Permacomputing / Low-tech Magazine: alineación con computación frugal y soberana"
        ],
    }
    
    for sitio in sitios_por_area.get(area_hoy, []):
        lineas.append(f"- {sitio}")
    
    # Sitios transversales
    lineas.append("- **Show HN (Hacker News):** Submit cuando haya demo pública completa (título: 'Show HN: StarSeed OS – a decentralized social operating system')")
    lineas.append("- **dev.to:** Artículo técnico 'Building a decentralized social OS with Next.js, Supabase, and P2P mesh'")
    lineas.append("- **Product Hunt:** Launch cuando haya onboarding público (categoría: Developer Tools / Social)")
    lineas.append("- **Academia / Investigadores:** Paper en arXiv 'StarSeed: A Sovereign Social Operating System'; contacto con grupos de CSCW, HCI, P2P")
    lineas.append("- **Comunidades locales / Ecoaldeas:** Talleres presenciales 'Tu soberanía digital en 2 horas' con kit mesh + OS")
    lineas.append("")
    
    # 4. Próximos pasos con piezas audiovisuales
    lineas.append("### Próximos pasos y piezas audiovisuales")
    lineas.append("**Público general:**")
    lineas.append("- Video 1 (2 min): '¿Qué es StarSeed OS?' — animación Trinity + demo dock + 'Tu vida digital te pertenece'")
    lineas.append("- Video 2 (5 min): 'Cómo unirte a una Sangha' — mesh, gobernanza, economía ecológica; testimonios reales")
    lineas.append("- Infografía: 'Las 3 fases (Semilla → Fruto → Cosecha)' para redes sociales")
    lineas.append("- Podcast (15 min): Entrevista a Maggasukha sobre visión, con clips para Reels/Shorts")
    lineas.append("")
    lineas.append("**Público especializado (devs, investigadores, activistas):**")
    lineas.append("- Tech deep-dive (10 min): Arquitectura SOSD, Exocórtex, Mesh, Federation, Trinity UI")
    lineas.append("- Live coding (30 min): 'Crea tu primer agente en StarSeed OS' — plugin, tool-calling, memoria")
    lineas.append("- Paper + slides: 'Decentralized Social OS: Architecture & Governance' para conferencias (FOSDEM, LibrePlanet, CCC)")
    lineas.append("- Workshop materials: Repo `starseed-workshop` con ejercicios guiados (mesh chat, votación, agente IA)")
    lineas.append("")
    lineas.append("**Formatos y distribución:**")
    lineas.append("- **Posts:** 1 hilo Twitter/X + Mastodon + Bluesky + Nostr por pieza (adaptado a cada plataforma)")
    lineas.append("- **Comercial:** Newsletter 'StarSeed Weekly' (solo opt-in), caso de estudio para empresas/coops que quieran OS propio")
    lineas.append("- **Social:** Testimonios de usuarios, 'Día en la vida de una Sangha', métricas de adopción abiertas")
    lineas.append("- **Todos los formatos:** Video (MP4/WebM), Audio (MP3), Infografía (PNG/SVG), Slides (PDF/PPTX), Artículo (MD/HTML)")
    lineas.append("")
    
    return "\n".join(lineas)


SECCIONES_RESPALDO = ("Portada y rotación", "Noticias con fuente y fecha", "Actividad de Maggasukha",
                      "Referencias de diseño", "Ideas de vídeo y redes", "Guiones y storyboard",
                      "YouTube", "GitHub y comunidad técnica", "Alcance: contactos y mensajes para aprobar",
                      "Promoción y canales", "Mañana (la rotación del día siguiente)")
CIFRAS_RESPALDO = (3000, 9000)

# ALC1113G (§1 de architecture/alcance-github-1113.md): las tres secciones nuevas de la
# síntesis diaria. Datos del alcance en starseed_memory_root/alcance/ (privado); todo como
# recomendación: nada se publica ni se envía sin la aprobación de una persona.
REL_ALCANCE_GITHUB = "starseed_memory_root/alcance/github"
REL_ALCANCE_BORRADORES = "starseed_memory_root/alcance/borradores"
REL_ALCANCE_PROPUESTAS = "starseed_memory_root/alcance/propuestas"
SECCIONES_GITHUB_1113 = ("GitHub y comunidad técnica", "Alcance: contactos y mensajes para aprobar",
                         "Promoción y canales")
TOPE_PROYECTOS_GITHUB = 10
TOPE_BORRADORES_SECCION = 5
AREAS_PROMOCION = ("README y CONTRIBUTING", "good first issues", "Discussions y topics",
                   "roadmap y vista previa social")
CANALES_STARSEED = ("YouTube", "Instagram Sociedad StarSeed", "Telegram", "web")
SITIOS_NUEVOS = ("foros", "subreddits", "fediverso", "Nostr", "Matrix", "Discord", "Show HN",
                 "dev.to", "Product Hunt", "academia", "comunidades locales y ecoaldeas")


def _limpio(texto, tope):
    return " ".join(str(texto or "").split())[:max(0, tope)]


def _enlace_de(ficha):
    """El primer enlace https publicado de la ficha; «sin enlace publicado» si no tiene."""
    for f in (ficha or {}).get("fuentes") or []:
        url = str((f if isinstance(f, dict) else {}).get("url") or "")
        if url.startswith("https://"):
            return url
    nombre = str((ficha or {}).get("nombre_publico") or "")
    return "https://github.com/%s" % nombre if "/" in nombre else "sin enlace publicado"


def seccion_github(fichas, recomendaciones=(), propuestas=()):
    """Sección (1) «GitHub y comunidad técnica»: hasta 10 proyectos del día con enlace, qué
    hacen, qué aprender o implementar en StarSeed OS (de las recomendaciones) y las
    propuestas para la Librería. Pura; «» sin fichas del día."""
    lista = [f for f in fichas or [] if isinstance(f, dict)][:TOPE_PROYECTOS_GITHUB]
    if not lista:
        return ""
    recs = {str(r.get("_ficha_nombre") or ""): r for r in recomendaciones or [] if isinstance(r, dict)}
    lineas = ["## GitHub y comunidad técnica"]
    for f in lista:
        nombre = _limpio(f.get("nombre_publico") or f.get("obj_id"), 160) or "proyecto"
        rec = recs.get(nombre) or {}
        area = _limpio(rec.get("area_sistema") or f.get("area_starseed"), 60)
        aprender = _limpio(rec.get("que_adoptar") or f.get("que_hacen"), 220)
        lineas.append("- %s (%s) — %s. Qué aprender o implementar en StarSeed OS%s: %s" % (
            nombre, _enlace_de(f), _limpio(f.get("que_hacen"), 200),
            " (%s)" % area if area else "", aprender))
    ids = [str((p.get("id") or p.get("obj_id")) if isinstance(p, dict) else p)
           for p in propuestas or []]
    if any(ids):
        lineas.append("Propuestas para la Librería (solo en espera de aprobación; nada se instala solo): %s."
                      % ", ".join(i for i in ids if i))
    return "\n".join(lineas)


def seccion_alcance(borradores=()):
    """Sección (2) «Alcance: contactos y mensajes para aprobar»: los borradores pendientes
    (id, destinatario, canal y motivo) y cómo aprobarlos (/alcance). Pura; «» sin pendientes."""
    pendientes = [b for b in borradores or [] if isinstance(b, dict)
                  and str(b.get("estado") or "") == "esperando-aprobacion"][:TOPE_BORRADORES_SECCION]
    if not pendientes:
        return ""
    lineas = ["## Alcance: contactos y mensajes para aprobar"]
    for b in pendientes:
        lineas.append("- %s → %s, por %s. Motivo: %s" % (
            b.get("id"), b.get("destinatario"), b.get("canal"), _limpio(b.get("motivo"), 220)))
    lineas.append("Cómo aprobarlos: en persona, con /alcance en el bot (o en acciones-de-alex de Genesis); "
                  "cada mensaje, destinatario y canal se aprueba uno a uno y nada se envía solo.")
    return "\n".join(lineas)


def seccion_promocion(fecha=None):
    """Sección (3) «Promoción y canales»: recomendaciones para el repo, para cada canal y
    página de StarSeed, sitios nuevos según su contexto y próximos pasos; rotación diaria
    de lo destacado. Todo como recomendación: nada se publica sin aprobación."""
    try:
        dia = datetime.strptime(str(fecha or ""), "%Y-%m-%d").timetuple().tm_yday
    except ValueError:
        dia = 0
    destacado = AREAS_PROMOCION[dia % len(AREAS_PROMOCION)]
    lineas = ["## Promoción y canales",
              "Repo (hoy destacado: %s): README y CONTRIBUTING, good first issues, Discussions, topics, "
              "roadmap y vista previa social." % destacado,
              "Canales y páginas de StarSeed: %s." % ", ".join(CANALES_STARSEED),
              "Sitios nuevos según su contexto, respetando sus normas: %s." % ", ".join(SITIOS_NUEVOS),
              "Próximos pasos: piezas y mensajes audiovisuales para público general y especializado; "
              "posts y contenido comercial y social en todos los formatos.",
              "Todo son recomendaciones: nada se publica ni se envía sin la aprobación de una persona."]
    return "\n".join(lineas)


def secciones_alcance_github(fichas=(), recomendaciones=(), propuestas=(), borradores=(), fecha=None):
    """Las tres secciones nuevas (ALC1113G) juntas, como texto Markdown; las que no tienen
    datos se quedan fuera. Pura y sin red."""
    partes = [seccion_github(fichas, recomendaciones, propuestas), seccion_alcance(borradores),
              seccion_promocion(fecha)]
    return "\n\n".join(p for p in partes if p)


def _datos_alcance_del_dia(raiz, fecha, leer=None):
    """Las fichas, los borradores y la propuesta de alcance del día, para las secciones nuevas."""
    def leer_json(ruta):
        try:
            with open(ruta, encoding="utf-8") as f:
                return json.load(f)
        except (OSError, ValueError):
            return None
    leer = leer or leer_json
    fichas = leer(os.path.join(raiz, REL_ALCANCE_GITHUB, "%s.json" % fecha))
    borradores = leer(os.path.join(raiz, REL_ALCANCE_BORRADORES, "borradores-%s.json" % fecha))
    if isinstance(borradores, dict):
        borradores = borradores.get("borradores") or []
    propuesta = leer(os.path.join(raiz, REL_ALCANCE_PROPUESTAS, "propuesta-%s.json" % fecha))
    paquetes = (propuesta or {}).get("paquetes") or [] if isinstance(propuesta, dict) else []
    return {"fichas": fichas if isinstance(fichas, list) else [],
            "borradores": borradores if isinstance(borradores, list) else [],
            "propuestas": paquetes if isinstance(paquetes, list) else []}


def _prompt_respaldo(ctx, fecha, salidas=(), alcance_texto=None):
    """El encargo de UNA sola llamada (la prueba del 2026-11-11): la flota gratuita redacta
    la síntesis entera con las secciones del protocolo. Pura; cabe en el tope de la flota."""
    partes = ["Redacta la síntesis diaria de producción audiovisual de StarSeed del %s en Markdown "
              "(entre %d y %d caracteres)." % (fecha, CIFRAS_RESPALDO[0], CIFRAS_RESPALDO[1]),
              "Regla: %s" % ST.REGLA,
              "Secciones: %s" % "; ".join(SECCIONES_RESPALDO),
              "Rotación del día: %s" % json.dumps((ctx or {}).get("rotacion") or {}, ensure_ascii=False),
              "", "Contexto:", json.dumps(ctx or {}, ensure_ascii=False, separators=(",", ":")),
              "",
              "Instrucciones para las secciones nuevas (ALC1113G):",
              "1. 'GitHub y comunidad técnica': 5-10 proyectos analizados hoy (de alcance/github/<fecha>.json) con enlace, qué hacen, qué aprender/implementar en StarSeed OS (de alcance_recomendaciones) y propuestas para la Librería (propuesta-<fecha>.json).",
              "2. 'Alcance: contactos y mensajes para aprobar': borradores pendientes (borradores-<fecha>.json) con id, destinatario, canal, motivo y cómo aprobar (/alcance en Telegram o Acciones de Maggasukha en Genesis).",
              "3. 'Promoción y canales': recomendaciones repo (README, CONTRIBUTING, good first issues, Discussions, topics, roadmap, vista previa social); canales StarSeed (YouTube, Instagram, Telegram, web); sitios nuevos según rotación diaria (fediverso, Nostr, Matrix, mesh, gobernanza, IA local, solarpunk); próximos pasos con piezas audiovisuales para público general y especializado, posts y contenido comercial/social en todos los formatos.",
              "Rotación diaria por áreas del OS. Todo como RECOMENDACIÓN; nada se publica automáticamente.",
              ""]
    if salidas:
        partes += ["", "Salidas de análisis del día:", json.dumps(salidas, ensure_ascii=False, separators=(",", ":"))]
    if alcance_texto:
        partes += ["", "Datos de alcance del día (alimenta las secciones «%s», «%s» y «%s», tal cual y como "
                  "recomendación; nada se publica):" % SECCIONES_GITHUB_1113, str(alcance_texto)[:TOPE_SALIDA]]
    partes += ["", "Devuelve SOLO el texto de la síntesis en Markdown, sin texto alrededor."]
    return "\n".join(partes)[:TOPE_PROMPT]


def _salidas_del_dia(raiz, fecha, tope=TOPE_SALIDA, listar=None):
    """Las salidas que la flota dejó hoy (sintesis-<fecha>-<rama>.json), cada una a tope."""
    carpeta = os.path.join(raiz, SF.AGENTES)
    try:
        nombres = (listar or os.listdir)(carpeta)
    except OSError:
        return []
    salidas = []
    patron = re.compile(r"^sintesis-%s-.+\.json$" % re.escape(fecha))
    for nombre in sorted(nombres):
        if not patron.match(nombre):
            continue
        leido = SF._leer(os.path.join(carpeta, nombre), datos=True)
        if leido:
            salidas.append({"agente": nombre[:-5], "datos": json.dumps(leido[1], ensure_ascii=False)[:tope]})
    return salidas


def _clave_flota(nombres=("FREELLMAPI_KEY", "STARSEED_FLOTA_API_KEY")):
    """La clave de la flota gratuita por NOMBRE de variable, de ~/.starseed/env o ~/.hermes/.env.
    Nunca se imprime ni se registra."""
    import entorno as E
    for nombre in nombres:
        valor = os.environ.get(nombre) or E.leer_clave(nombre)
        if valor:
            return valor
    return None


MODELOS_REDACCION = (
    "gemini-1.5-flash-lite",
    "minimaxai/minimax-m3.1-flash",
    "nemotron-3.5-lightning",
)


def _redactar_con_modelo(prompt, clave, base, modelo, abrir):
    """Intenta un modelo específico. Devuelve texto o lanza excepción."""
    cuerpo = {"model": modelo, "stream": False, "temperature": 0.7, "max_tokens": 16000,
              "messages": [{"role": "user", "content": str(prompt)}]}
    peticion = urllib.request.Request(
        base + "/chat/completions",
        json.dumps(cuerpo).encode("utf-8"),
        {"Content-Type": "application/json", "Authorization": "Bearer %s" % clave},
    )
    with (abrir or urllib.request.urlopen)(peticion, timeout=600) as r:
        datos = json.load(r)
    contenido = (datos["choices"][0]["message"]["content"] or "").strip()
    if not contenido:
        raise ValueError("Respuesta vacía del modelo")
    return contenido


_NO_CLAVE = object()


def _redactar_flota(prompt, clave=_NO_CLAVE, base=None, modelo=None, abrir=None):
    """La flota gratuita en un solo paso: intenta modelos con nombre que funcionan hoy.

    Orden: gemini-flash-lite, NIM minimax-m3.1-flash, nemotron-3.5-lightning.
    Con espera y sin «auto». None si falta clave o ningún modelo contesta.
    """
    if not prompt:
        return None
    if clave is _NO_CLAVE:
        clave = _clave_flota()
    elif clave is None:
        return None
    if not clave:
        return None
    base = (base or os.environ.get("STARSEED_FLOTA_BASE_URL") or "http://127.0.0.1:3001/v1").rstrip("/")
    modelo_orden = (
        [modelo] if modelo else
        [os.environ.get("STARSEED_SINTESIS_MODELO")] if os.environ.get("STARSEED_SINTESIS_MODELO") else
        list(MODELOS_REDACCION)
    )
    for m in modelo_orden:
        if not m:
            continue
        try:
            return _redactar_con_modelo(prompt, clave, base, m, abrir)
        except Exception:
            continue
    return None


def _pedir_https(url, cuerpo):
    """POST JSON, la firma `pedir` de cuentas_google.token (renovar el access_token)."""
    peticion = urllib.request.Request(url, json.dumps(cuerpo).encode("utf-8"), {"Content-Type": "application/json"})
    with urllib.request.urlopen(peticion, timeout=60) as r:
        return json.load(r)


def _subir_doc(fecha, texto, pedir=None):
    """Sube el markdown como Doc de Google con el alias «alex-docs» (solo drive.file) en la
    carpeta «Síntesis diaria». Devuelve el id del Doc, o None: su fallo no bloquea la entrega."""
    if os.environ.get("STARSEED_PRUEBAS") == "1":
        return None
    try:
        import cuentas_google as CG
        acceso = CG.token("alex-docs", pedir or _pedir_https)
        if not acceso:
            return None
        borde = "starseed%d" % int(time.time() * 1000)
        meta = json.dumps({"name": "Síntesis diaria %s" % fecha,
                           "mimeType": "application/vnd.google-apps.document",
                           "parents": [CARPETA_DOC]}).encode("utf-8")
        borde_b = borde.encode("ascii")
        cuerpo = (b"--" + borde_b + b"\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n" + meta +
                  b"\r\n--" + borde_b + b"\r\nContent-Type: text/markdown; charset=UTF-8\r\n\r\n" +
                  str(texto).encode("utf-8") + b"\r\n--" + borde_b + b"--\r\n")
        peticion = urllib.request.Request(
            "https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart", data=cuerpo,
            headers={"Authorization": "Bearer %s" % acceso, "Content-Type": "multipart/related; boundary=%s" % borde})
        with urllib.request.urlopen(peticion, timeout=120) as r:
            return json.load(r).get("id")
    except Exception:
        return None


MIN_CARACTERES_SINTESIS = 3000


def _existe_sintesis_dia(raiz, fecha):
    """Verifica si ya existe una síntesis para la fecha dada."""
    ruta = os.path.join(raiz, REL_SINTESIS, f"{fecha}.md")
    return os.path.exists(ruta)


def _leer_sintesis_dia(raiz, fecha):
    """Lee la síntesis del día si existe."""
    ruta = os.path.join(raiz, REL_SINTESIS, f"{fecha}.md")
    try:
        with open(ruta, encoding="utf-8") as f:
            return f.read()
    except OSError:
        return None


def _es_sintesis_completa(texto):
    """Determina si una síntesis es la 'completa del respaldo' (tiene secciones del protocolo ALC1113G).
    No verifica longitud: esa regla es para CREAR nuevos documentos, no para detectar existentes."""
    if not texto:
        return False
    # La completa del respaldo tiene las secciones del protocolo ALC1113G
    secciones_esperadas = ("Portada y rotación", "Noticias con fuente y fecha", "Actividad de Maggasukha",
                           "Referencias de diseño", "Ideas de vídeo y redes", "Guiones y storyboard",
                           "YouTube", "Mañana")
    coincidencias = sum(1 for s in secciones_esperadas if s in texto)
    # Considerar completa si tiene al menos 4 secciones del protocolo
    return coincidencias >= 4


def _extraer_seccion_aportes_enjambre(texto):
    """Extrae solo la sección 'Aportes del enjambre' de una síntesis nativa."""
    # Buscar la sección "## Aportes del enjambre"
    match = re.search(r"(## Aportes del enjambre\b.*)", texto, re.DOTALL | re.IGNORECASE)
    if match:
        return match.group(1).strip()
    # Si no tiene la sección, devolver el texto completo (caso fallback)
    return texto.strip()


def _fusionar_con_existente(raiz, fecha, texto_nuevo, ahora):
    """Si existe síntesis completa del respaldo, añade 'Aportes del enjambre' al mismo documento."""
    existente = _leer_sintesis_dia(raiz, fecha)
    if existente and _es_sintesis_completa(existente):
        # Extraer solo la sección "Aportes del enjambre" del texto nuevo
        seccion_aportes = _extraer_seccion_aportes_enjambre(texto_nuevo)
        # Añadir al final del existente
        seccion_enjambre = f"\n\n{seccion_aportes}"
        texto_fusionado = existente + seccion_enjambre
        ruta_md = os.path.join(raiz, REL_SINTESIS, f"{fecha}.md")
        _escribir_texto(ruta_md, texto_fusionado)
        return {"fusionado": True, "ruta": ruta_md, "texto": texto_fusionado}
    return {"fusionado": False}


def _respaldo(raiz, estado, ahora, redactar=None, subir_drive=None, seco=False, salidas=None):
    """Respaldo de la entrega (PET1112D): si a las 07:54 de CDMX no hay texto, la flota gratuita
    redacta la síntesis en UN paso, se guarda, se sube a Drive y sale (el envío lo hace _entregar).
    Un día nunca queda sin síntesis. `redactar` y `subir_drive` son inyectables (pruebas sin red).
    Incluye la sección 'Producción con Higgsfield' con propuestas del día.
    PET1130C: Si ya existe síntesis completa del respaldo, añade 'Aportes del enjambre' al mismo documento.
    Documentos con menos de 3000 caracteres no se crean (excepto al fusionar con síntesis completa existente)."""
    fecha = _fecha_cdmx(ahora)
    if seco:
        return {"accion": "seco", "mensaje": "(seco) el respaldo no redacta ni envía", "respaldo": True}
    ctx = _encoger_contexto(SF.contexto(raiz, hoy=fecha, ahora=ahora.timestamp()))
    salidas = _salidas_del_dia(raiz, fecha) if salidas is None else salidas
    texto = (redactar or _redactar_flota)(_prompt_respaldo(ctx, fecha, salidas=salidas))
    texto_str = str(texto or "").strip()

    # PET1130C: Verificar si ya existe síntesis completa del respaldo ANTES de validar longitud
    existente = _leer_sintesis_dia(raiz, fecha)
    hay_sintesis_completa = existente and _es_sintesis_completa(existente)

    # Si no hay síntesis completa previa, exigir mínimo 3000 caracteres para nuevos documentos
    if not hay_sintesis_completa and (not texto_str or len(texto_str) < MIN_CARACTERES_SINTESIS):
        return {"ok": False, "accion": "sin_sintesis",
                "mensaje": f"La flota no devolvió texto suficiente (<{MIN_CARACTERES_SINTESIS} caracteres); el día queda sin síntesis."}

    lineas = str(texto).splitlines()
    if lineas and lineas[0].startswith("```"):
        lineas = lineas[1:]
    if lineas and lineas[-1].strip().startswith("```"):
        lineas = lineas[:-1]
    texto = "\n".join(lineas).strip()

    # Generar y registrar propuestas de Higgsfield para hoy
    propuestas_hgf = _generar_propuestas_higgsfield(raiz, fecha, ahora)
    if propuestas_hgf:
        texto += _seccion_higgsfield(propuestas_hgf)

    # PET1130C: Si hay síntesis completa, fusionar añadiendo "Aportes del enjambre"
    if hay_sintesis_completa:
        fusion = _fusionar_con_existente(raiz, fecha, texto, ahora)
        if fusion["fusionado"]:
            estado["respaldo"] = True
            try:
                doc = (subir_drive or _subir_doc)(fecha, fusion["texto"])
            except Exception:
                doc = None
            return {"ok": True, "accion": "respaldo_fusionado", "ruta": fusion["ruta"], "drive": bool(doc),
                    "caracteres": len(fusion["texto"]),
                    "mensaje": "Respaldo fusionado: añadida sección 'Aportes del enjambre' a síntesis existente."}

    ruta_md = os.path.join(raiz, REL_SINTESIS, f"{fecha}.md")
    _escribir_texto(ruta_md, texto)
    estado["respaldo"] = True
    try:
        doc = (subir_drive or _subir_doc)(fecha, texto)
    except Exception:
        doc = None
    return {"ok": True, "accion": "respaldo", "ruta": ruta_md, "drive": bool(doc), "caracteres": len(texto),
            "mensaje": "Respaldo: la flota redactó la síntesis en un paso (%s Drive)." % ("con" if doc else "sin")}


def _entregar(raiz, estado, ahora, enviar, jev, seco, redactar=None, subir_drive=None,
              asegurar_fuente=None, drive_doc_id=None, home=None, enviar_foto=None,
              tablero=None):
    """Fase 3: a las 07:54 sin texto, respaldo (la flota redacta en un paso); luego puntúa,
    guarda markdown, sube a Drive y envía UN mensaje: tablero + pie ☀️ con sus botones.
    Los formatos largos no se envían uno a uno: quedan en la carpeta del día."""
    fecha = _fecha_cdmx(ahora)
    ruta_md = os.path.join(raiz, REL_SINTESIS, f"{fecha}.md")
    if not os.path.exists(ruta_md):
        if _hora_cdmx(ahora) < HORAS_ENTREGAR:
            return {"ok": True, "accion": "esperando_redaccion",
                    "mensaje": "Sin texto todavía; el respaldo redacta a las 07:54."}
        respaldo = _respaldo(raiz, estado, ahora, redactar=redactar, subir_drive=subir_drive, seco=seco)
        if not respaldo.get("ok"):
            return respaldo
        ruta_md = respaldo["ruta"]
    with open(ruta_md, encoding="utf-8") as f:
        texto = f.read()
    if seco:
        return {"accion": "seco", "mensaje": "(seco) no se envía ni se marca entregada", "resumen": _resumen_1500_3000(texto)}

    # Subir a Drive y obtener el id (antes de enviar a Telegram)
    if not drive_doc_id:
        try:
            subidor = subir_drive or _subir_doc
            texto_limpio = texto
            lineas = texto.splitlines()
            if lineas and lineas[0].startswith("```"):
                lineas = lineas[1:]
            if lineas and lineas[-1].strip().startswith("```"):
                lineas = lineas[:-1]
            texto_limpio = "\n".join(lineas).strip() if lineas else texto
            drive_doc_id = subidor(fecha, texto_limpio)
        except Exception:
            drive_doc_id = None

    puntuacion = _puntuar({"texto": texto[:6000]}, jev)
    estado["puntuacion"] = puntuacion

    # Un solo mensaje: tablero (si está) y pie ☀️ con botones (CAN1130D).
    casos = _cargar_casos(home)
    ideas = _deduplicar_ideas(_ideas_del_dia(raiz, fecha, home, texto), _banco_ideas(home), casos)
    tarjeta = _tarjeta_resumen(fecha, casos, ideas)
    extra = {"botones": tarjeta.inline_keyboard, "parse_mode": tarjeta.parse_mode}
    ruta_tablero = (tablero or _tablero_png)(casos, fecha, home)
    if ruta_tablero and enviar_foto:
        r1 = enviar_foto(ruta_tablero, tarjeta.texto, **extra)
        if not r1.get("ok"):
            r1 = enviar(tarjeta.texto, **extra)
    else:
        r1 = enviar(tarjeta.texto, **extra)

    if r1.get("ok"):
        estado["entregada"] = True
        estado["sintesis_path"] = ruta_md

        # Añadir como fuente al cuaderno de NotebookLM (no bloquea si falla)
        nb_ok = False
        if asegurar_fuente and drive_doc_id:
            try:
                asegurar_fuente(drive_doc_id, f"Síntesis diaria {fecha}")
                nb_ok = True
            except Exception:
                pass

        return {"ok": True, "accion": "entregada", "resumen": tarjeta.texto, "puntuacion": puntuacion,
                "telegram": {"mensaje": r1}, "notebooklm_fuente": nb_ok}
    return {"ok": False, "accion": "error_envio", "resumen": r1}


def ciclo(raiz, ahora=None, encargar=None, jev=None, enviar=None, forzar=False, seco=False, home=None,
          redactar=None, subir_drive=None, asegurar_fuente=None, drive_doc_id=None,
          enviar_foto=None, tablero=None):
    """Un ciclo: decide fase, ejecuta y guarda estado. Todo inyectable; `seco` no escribe."""
    momento = _como_fecha(ahora)
    fecha = _fecha_cdmx(momento)
    estado = cargar_estado(raiz)
    jev = False if seco else jev
    # Reinicio diario
    if estado.get("fecha") != fecha:
        estado = estado_vacio()
        estado["fecha"] = fecha
    if not forzar and _dentro(estado.get("ultimo_ciclo"), momento, horas=CADA_HORAS):
        return {"ok": True, "agente": AGENTE, "fecha": fecha, "seco": seco, "toca": False,
                "motivo": f"ya hubo ciclo hace menos de {CADA_HORAS} h", "fase": estado.get("fase")}
    fase = _fase_actual(momento)
    estado["fase"] = fase
    if fase == "recolectar":
        res = _recolectar(raiz, estado, momento, encargar, jev, seco, home)
    elif fase == "redactar":
        res = _redactar(raiz, estado, momento, jev, seco)
    else:  # entregar
        if _debe_entregar(estado, momento):
            res = _entregar(raiz, estado, momento, enviar or SG.enviar, jev, seco,
                            redactar=redactar, subir_drive=subir_drive,
                            asegurar_fuente=asegurar_fuente, drive_doc_id=drive_doc_id,
                            home=home, enviar_foto=enviar_foto or SG.enviar_foto,
                            tablero=tablero)
        else:
            res = {"accion": "ya_entregada", "mensaje": "Síntesis ya entregada hoy."}
    if not seco:
        estado["ultimo_ciclo"] = _iso(momento)
        estado["ciclos"] = int(estado.get("ciclos") or 0) + 1
        guardar_estado(raiz, estado)
    return {"ok": True, "agente": AGENTE, "fecha": fecha, "seco": seco, "toca": True,
            "fase": fase, "resultado": res}


def _plan(raiz, ahora, home):
    ctx = SF.contexto(raiz, hoy=_fecha_cdmx(ahora), ahora=ahora.timestamp(), casa=home)
    tareas = ST.generar_tareas_analisis(ctx, raiz, ahora=_iso(ahora))
    return {"ok": True, "seco": True, "fecha": _fecha_cdmx(ahora), "fase": _fase_actual(ahora),
            "tareas": len(tareas), "detalle": [{"id": t["id"], "rama": t["rama"]} for t in tareas]}


def _estado(raiz):
    e = cargar_estado(raiz)
    return {"ok": True, "fecha": e.get("fecha"), "fase": e.get("fase"),
            "ultimo_ciclo": e.get("ultimo_ciclo"), "ciclos": e.get("ciclos"),
            "entregada": e.get("entregada"), "tareas_encoladas": e.get("tareas_encoladas"),
            "sintesis_path": e.get("sintesis_path"), "puntuacion": e.get("puntuacion"),
            "respaldo": e.get("respaldo")}


def _listar_sintesis_fecha(raiz, fecha):
    """Lista todos los archivos de síntesis para una fecha (incluye duplicados con sufijos).
    El archivo principal (sin sufijo) va primero."""
    carpeta = os.path.join(raiz, REL_SINTESIS)
    try:
        archivos = os.listdir(carpeta)
    except OSError:
        return []
    patron = re.compile(rf"^{re.escape(fecha)}(-\w+)?\.md$")
    coincidentes = [a for a in archivos if patron.match(a)]
    # Ordenar: primero el principal (sin sufijo), luego los demás alfabéticamente
    def orden_clave(nombre):
        if nombre == f"{fecha}.md":
            return (0, nombre)
        return (1, nombre)
    return sorted(coincidentes, key=orden_clave)


def _es_archivo_vacio_o_pequeno(ruta, min_chars=MIN_CARACTERES_SINTESIS):
    """Verifica si un archivo está vacío o tiene muy poco contenido."""
    try:
        with open(ruta, encoding="utf-8") as f:
            texto = f.read()
        return len(texto.strip()) < min_chars
    except OSError:
        return True


def _mover_a_duplicados(raiz, archivo_origen, motivo, registro_path):
    """Mueve un archivo a la carpeta Duplicados y registra el movimiento."""
    carpeta_duplicados = os.path.join(raiz, REL_SINTESIS, "Duplicados")
    os.makedirs(carpeta_duplicados, exist_ok=True)

    nombre = os.path.basename(archivo_origen)
    destino = os.path.join(carpeta_duplicados, nombre)

    # Si ya existe en duplicados, añadir timestamp
    if os.path.exists(destino):
        base, ext = os.path.splitext(nombre)
        timestamp = datetime.now(timezone.utc).strftime("%Y%m%d%H%M%S")
        destino = os.path.join(carpeta_duplicados, f"{base}-{timestamp}{ext}")

    os.rename(archivo_origen, destino)

    # Registrar en JSONL
    registro = {
        "archivo_original": archivo_origen,
        "archivo_nuevo": destino,
        "motivo": motivo,
        "fecha_movimiento": datetime.now(timezone.utc).isoformat().replace("+00:00", "Z"),
    }
    with open(registro_path, "a", encoding="utf-8") as f:
        f.write(json.dumps(registro, ensure_ascii=False) + "\n")

    return destino


def limpiar_duplicados_y_vacios(raiz, fecha):
    """PET1130C: Mueve duplicados y archivos vacíos/pequeños a subcarpeta 'Duplicados' con registro.
    No borra nada; solo mueve. Borrar requiere confirmación de Maggasukha."""
    archivos = _listar_sintesis_fecha(raiz, fecha)
    if len(archivos) <= 1:
        return {"movidos": 0, "duplicados": 0, "vacios": 0, "mensaje": "No hay duplicados ni vacíos."}

    carpeta_sintesis = os.path.join(raiz, REL_SINTESIS)
    carpeta_duplicados = os.path.join(carpeta_sintesis, "Duplicados")
    os.makedirs(carpeta_duplicados, exist_ok=True)
    registro_path = os.path.join(carpeta_duplicados, "registro.jsonl")

    # El primer archivo (sin sufijo o el más antiguo) se considera el original
    # Los demás son duplicados
    original = archivos[0]
    duplicados = archivos[1:]

    movidos = 0
    count_dup = 0
    count_vacios = 0

    # Mover duplicados
    for dup in duplicados:
        ruta_dup = os.path.join(carpeta_sintesis, dup)
        _mover_a_duplicados(raiz, ruta_dup, "duplicado", registro_path)
        movidos += 1
        count_dup += 1

    # Verificar si el original está vacío o muy pequeño
    ruta_original = os.path.join(carpeta_sintesis, original)
    if _es_archivo_vacio_o_pequeno(ruta_original):
        _mover_a_duplicados(raiz, ruta_original, "vacio", registro_path)
        movidos += 1
        count_vacios += 1

    return {"movidos": movidos, "duplicados": count_dup, "vacios": count_vacios,
            "mensaje": f"Movidos {movidos} archivos a Duplicados ({count_dup} duplicados, {count_vacios} vacíos)."}


def borrar_duplicado(ruta_archivo, confirmacion_maggasukha=False):
    """PET1130C: Borra un archivo de la carpeta Duplicados solo con confirmación de Maggasukha.
    `confirmacion_maggasukha` debe ser True explícitamente (palabra de Maggasukha)."""
    if not confirmacion_maggasukha:
        return {"borrado": False, "mensaje": "Requiere confirmación explícita de Maggasukha."}

    try:
        os.remove(ruta_archivo)
        return {"borrado": True, "mensaje": f"Archivo borrado: {ruta_archivo}"}
    except OSError as e:
        return {"borrado": False, "mensaje": f"Error al borrar: {e}"}


def parser():
    p = argparse.ArgumentParser(description="Agente de síntesis diaria de producción")
    p.add_argument("orden", choices=("plan", "ciclo", "estado", "navegador-estado"))
    p.add_argument("--raiz", default=RAIZ)
    p.add_argument("--home")
    p.add_argument("--seco", action="store_true")
    p.add_argument("--forzar", action="store_true")
    p.add_argument("--sin-jev", action="store_true")
    p.add_argument("--json", action="store_true")
    return p


def main(argv=None, salida=None):
    a = parser().parse_args(argv)
    ahora = _como_fecha(None)
    if a.orden == "plan":
        d = _plan(a.raiz, ahora, a.home)
    elif a.orden == "ciclo":
        d = ciclo(a.raiz, ahora, encargar=None, jev=False if a.sin_jev else None,
                  enviar=None, forzar=a.forzar, seco=a.seco, home=a.home)
    elif a.orden == "navegador-estado":
        d = _navegador_estado(a.raiz)
    else:
        d = _estado(a.raiz)
    salida = salida or sys.stdout
    if a.json:
        print(json.dumps(d, ensure_ascii=False, indent=1), file=salida)
    else:
        print(json.dumps(d, ensure_ascii=False), file=salida)
    return 0 if d.get("ok") else 1


if __name__ == "__main__":
    raise SystemExit(main())