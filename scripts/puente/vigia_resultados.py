#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Vigía de resultados (SIS1205A): ¿el trabajo LLEGA a main?

Del 01 al 05-12 hubo ~800 intentos y casi nada entró, y ningún director lo vio: miraban si los servicios
estaban vivos. Aquí se mide lo que llega, se diagnostica con reglas cerradas, se actúa y, si hace falta
una mano, se le dice a Maggasukha. Todo puro salvo el bloque «medios reales» del final.

Orden: `python3 scripts/puente/vigia_resultados.py revisar [--aplicar]`.
"""
from __future__ import annotations

import hashlib
import json
import math
import os
import re
import subprocess
import sys
import time

QUIEN = "vigia-resultados"
PREFIJO = "VGR-"
FALLOS = ("fallo", "sin_cambios", "bloqueada", "verificacion_fallida", "conflicto")
ACTIVIDAD = ("inicio", "paso", "commit", "fallo", "sin_cambios", "reintento")
BLOQUEOS = ("poco disco", "disco casi lleno", "no arranco", "ruta de salida no permitida", "not logged in")
CERRADAS = ("commit", "integrada", "sustituida", "descartada", "rechazada", "no_aplica", "informe")
#: (SUP1206E) Sin cupo en ningún escritor no falla la tarea ni el código: falla el medio. El 06-12 «ningún proveedor
#: llegó a intentarlo» se leía como fallo del sistema: cada media hora apartaba las mismas veinte tareas (1166 veces
#: en un día), el director las reabría al momento y por el camino se cortaron nueve que estaban escribiendo.
SIN_ESCRITOR = ("ningún proveedor", "todos los proveedores", "todos caídos")
DEL_MEDIO = SIN_ESCRITOR + ("poco disco", "disco casi lleno")
#: Apartarlas aquí corta al que escribe (la Mac o la nube) o pisa una entrega que espera el visto bueno.
EN_MANOS = ("en_curso", "reasignada", "pendiente_aprobacion", "esperando_aprobacion")
REPETIR_AVISO_S = 6 * 3600
REAPARTAR_S = 6 * 3600
#: Un «sin cambios» en menos de esto no lo intentó nadie: el 06-12, sin cupo, quince tareas de la dirección acabaron
#: así seis veces cada una en 40 segundos y se apartaban por «mal planteadas».
INTENTO_MINIMO_S = 90
SIN_INTEGRAR_S = 3 * 3600


def _epoch(texto) -> float:
    try:
        return time.mktime(time.strptime(str(texto)[:19].replace("T", " "), "%Y-%m-%d %H:%M:%S"))
    except ValueError:
        return 0.0


def normalizar_motivo(texto) -> str:
    """PURA. El motivo sin números, hashes ni nombres de archivo, para poder contarlo."""
    t = str(texto or "").lower().split("\n")[0]
    t = re.sub(r"\S*[\\/]\S+|\S+\.(json|tsx?|py|log|md)\b", "…", t)
    t = re.sub(r"\b[0-9a-f]{7,40}\b|\d+([.,]\d+)?", "N", t)
    return re.sub(r"\s+", " ", t).strip()[:80]


def es_integracion(asunto: str) -> bool:
    a = str(asunto or "")
    return not a.startswith(("salvavidas", "chore(memoria)", "Merge "))


# ── medir ────────────────────────────────────────────────────────────────────────────────

def _ventana(eventos, commits, desde):
    dentro = [e for e in eventos if e["_t"] >= desde]
    motivos: dict = {}
    for e in dentro:
        texto = str(e.get("texto") or "")
        if e.get("tipo") not in FALLOS and not any(b in texto.lower() for b in BLOQUEOS):
            continue
        m = motivos.setdefault(normalizar_motivo(texto), {"n": 0, "tareas": {}, "lineas": []})
        m["n"] += 1
        tid = str(e.get("tarea") or "")
        if tid:
            m["tareas"][tid] = m["tareas"].get(tid, 0) + 1
        m["lineas"] = (m["lineas"] + ["%s %s %s" % (e.get("t"), tid, texto[:200])])[-3:]
    puertas = [e for e in dentro if "timeout" in str(e.get("texto") or "").lower() and e.get("tarea")
               and re.search(r"vitest|tsc|pytest|build|puerta|TIMEOUT \d", str(e.get("texto")))]
    return {"integradas": sum(1 for t, a in commits if t >= desde and es_integracion(a)),
            "arranques": sum(1 for e in dentro if e.get("tipo") == "inicio" and e.get("tarea")),
            "motivos": motivos,
            "timeouts": {str(e["tarea"]): "%s %s %s" % (e.get("t"), e["tarea"], str(e.get("texto"))[:200])
                         for e in puertas}}


def runs_desde(runs, desde):
    """PURA (FLU1217B): las tandas creadas desde `desde` (epoch); sin marca, todas. Una tanda sin fecha se queda."""
    if not desde:
        return list(runs or [])
    quedan = []
    for r in runs or []:
        c = str((r or {}).get("createdAt") or "")
        try:
            t = time.mktime(time.strptime(c[:19], "%Y-%m-%dT%H:%M:%S")) - time.timezone
        except ValueError:
            quedan.append(r)
            continue
        if t >= desde:
            quedan.append(r)
    return quedan


def runs_con_ramas(salida_ls_remote):
    """PURA (VIG1218A): ids de las tandas que dejaron trabajo en ramas `nube-ola/<run>/…` (salida de `git ls-remote`).

    El workflow marca en rojo «cero commits» si nada llega a `nube/<run>`, pero el trabajo de cada tarea se empuja a
    `nube-ola/<run>/ola/<id>` y `traer_nube` lo recupera: esa tanda produjo."""
    ids = set()
    for linea in str(salida_ls_remote or "").splitlines():
        _, _, ref = linea.partition("\t")
        m = re.match(r"refs/heads/nube-ola/(\d+)/", ref.strip())
        if m:
            ids.add(m.group(1))
    return ids


def anotar_ramas(runs, con_ramas):
    """PURA (VIG1218A): marca `dejo_ramas` en las tandas cuyo id está en `con_ramas`."""
    return [dict(r, dejo_ramas=str((r or {}).get("databaseId") or "") in con_ramas) for r in runs or []]


def marca_reanudada(ruta):
    """El epoch de la última reanudación a mano de la nube (campo `reanudada` del archivo de pausa), o None."""
    try:
        with open(ruta, encoding="utf-8") as f:
            v = json.load(f).get("reanudada")
        return float(v) if v else None
    except (OSError, ValueError, TypeError, AttributeError):
        return None


def reanudar_nube(motivo, ahora=None):
    """(FLU1217B) Quita la pausa de la nube y deja la marca para que las tandas de antes no la vuelvan a pausar."""
    import repartir_nube as RN
    import revisor_bloqueadas as RB

    ahora = time.time() if ahora is None else ahora
    RB._escribir(RN.PAUSA_NUBE, {"motivo": "reanudada a mano: %s" % motivo, "reanudada": ahora,
                                 "hasta": time.strftime("%Y-%m-%d %H:%M:%S", time.localtime(ahora - 1))})


def medir(eventos, commits, runs, ahora) -> dict:
    """PURA. `commits` = [(epoch, asunto)] de main; `runs` = tandas de la nube, la más nueva primero."""
    evs = sorted((dict(e, _t=_epoch(e.get("t"))) for e in eventos if isinstance(e, dict)), key=lambda e: e["_t"])
    dia = [e for e in evs if e["_t"] >= ahora - 86400]
    por_tarea: dict = {}
    empezo: dict = {}
    for e in dia:
        tid = str(e.get("tarea") or "")
        if tid and e.get("tipo") in ("inicio", "sin_cambios", "commit"):
            c = por_tarea.setdefault(tid, {"inicio": 0, "sin_cambios": 0, "commit": 0})
            if e["tipo"] == "inicio":
                empezo[tid] = e["_t"]
            elif e["tipo"] == "sin_cambios" and e["_t"] - empezo.get(tid, 0) < INTENTO_MINIMO_S:
                continue
            c[e["tipo"]] += 1
    # Parado: huecos de más de 10 min sin actividad en las últimas 6 h.
    desde = ahora - 6 * 3600
    marcas = [desde] + [e["_t"] for e in evs if e["_t"] >= desde and e.get("tipo") in ACTIVIDAD] + [ahora]
    parado = sum(b - a - 600 for a, b in zip(marcas, marcas[1:]) if b - a > 600)
    porques = [normalizar_motivo(e.get("texto")) for e in evs
               if e["_t"] >= desde and any(b in str(e.get("texto") or "").lower() for b in BLOQUEOS)]
    medianoche = time.mktime(time.localtime(ahora)[:3] + (0, 0, 0, 0, 0, -1))
    hoy = sum(1 for t, a in commits if t >= medianoche and es_integracion(a))
    arranques_hoy = sum(1 for e in dia if e["_t"] >= medianoche and e.get("tipo") == "inicio" and e.get("tarea"))
    ultimas = [r for r in runs if r.get("conclusion") in ("success", "failure")][:10]
    return {"h2": _ventana(evs, commits, ahora - 2 * 3600), "h6": _ventana(evs, commits, desde),
            "sin_cambios": sorted(t for t, c in por_tarea.items()
                                  if c["inicio"] >= 5 and c["sin_cambios"] >= 5 and not c["commit"]),
            # El workflow falla el job con «cero commits»: un run en rojo no entregó nada… salvo que dejara su
            # trabajo en ramas nube-ola (VIG1218A): eso se recupera y cuenta como producido.
            "nube_sin_commits": len(ultimas) >= 10 and all(r["conclusion"] == "failure" and not r.get("dejo_ramas")
                                                            for r in ultimas),
            "parado_min": int(parado // 60),
            "parado_por": max(set(porques), key=porques.count) if porques else "",
            "hoy": hoy, "arranques_hoy": arranques_hoy}


# ── diagnosticar ─────────────────────────────────────────────────────────────────────────

def _causa(tipo, motivo, tareas=(), lineas=(), mano=None):
    return {"tipo": tipo, "motivo": motivo, "tareas": sorted(tareas), "lineas": list(lineas)[:3], "mano": mano}


def diagnosticar(m, entorno) -> list:
    """PURA. Reglas cerradas, de la causa más concreta a la más general."""
    causas = []
    libre, umbral = entorno.get("disco_libre_gb"), entorno.get("disco_umbral_gb") or 10.0
    if libre is not None and libre < umbral:
        falta = int(math.ceil(umbral - libre))
        causas.append(_causa("disco", "poco disco: %.1f GB libres" % libre,
                             mano="libera espacio en el disco: faltan %d GB" % falta))
    if entorno.get("claude_sesion") is False:
        causas.append(_causa("sesion_claude", "la CLI de Claude no tiene sesión",
                             mano="inicia sesión de Claude en la terminal (claude auth login)"))
    sucio = entorno.get("sucio_main") or []
    if sucio:
        causas.append(_causa("main_sucio", "hay %d archivo(s) sin commit en la copia principal" % len(sucio),
                             lineas=sucio, mano="revisa la copia principal: hay trabajo sin commit (%s)"
                             % ", ".join(sucio[:3])))
    t = m["h6"]["timeouts"]
    if len(t) >= 3:
        causas.append(_causa("puerta_rota", "TIMEOUT de una puerta en %d tareas distintas" % len(t),
                             t, list(t.values())))
    for motivo, d in sorted(m["h2"]["motivos"].items(), key=lambda x: -x[1]["n"]):
        # El disco y los TIMEOUT ya tienen su regla propia.
        if d["n"] < 5 or (causas and ("disco" in motivo or "timeout" in motivo)):
            continue
        if any(s in motivo for s in SIN_ESCRITOR):
            if not any(c["tipo"] == "sin_escritor" for c in causas):
                causas.append(_causa("sin_escritor", "ningún escritor con cupo: %d intentos vacíos en 2 h" % d["n"],
                                     lineas=d["lineas"]))
            continue
        # Un motivo de UNA sola tarea es cosa de la tarea (regla de abajo), no del sistema.
        if len(d["tareas"]) == 1:
            continue
        causas.append(_causa("sistema", "«%s» %d veces en 2 h" % (motivo, d["n"]),
                             [x for x, n in d["tareas"].items() if n >= 2], d["lineas"]))
    if m["sin_cambios"]:
        causas.append(_causa("tarea_sin_cambios", "tarea mal planteada o sin escritor capaz: "
                             "5 o más arranques sin cambios", m["sin_cambios"]))
    if m["nube_sin_commits"]:
        causas.append(_causa("nube", "las últimas 10 tandas de la nube dieron 0 commits"))
    if not m["h6"]["integradas"] and m["h6"]["arranques"] >= 20:
        top = max(m["h6"]["motivos"].items(), key=lambda x: x[1]["n"], default=("", {"lineas": []}))
        causas.append(_causa("atasco_general", "0 integradas en 6 h con %d arranques%s" % (
            m["h6"]["arranques"], " (lo que más se repite: «%s»)" % top[0] if top[0] else ""),
            lineas=top[1]["lineas"]))
    return causas


# ── decidir ──────────────────────────────────────────────────────────────────────────────

def _tarea_arreglo(causa, entorno, ahora) -> dict:
    clave = hashlib.sha1((causa["tipo"] + causa["motivo"][:20]).encode()).hexdigest()[:6]
    tid = "%s%s-%s" % (PREFIJO, time.strftime("%m%d%H", time.localtime(ahora)), clave)
    evidencia = (causa["lineas"] or list(entorno.get("registro") or []))[:3]
    tarea = {
        "id": tid, "ola": "vigia-resultados", "titulo": "URGENTE · Arreglar: %s" % causa["motivo"][:90],
        "urgente": True, "importancia": "capacidad", "capacidad": "alta", "depende": [],
        "archivos": ["scripts/enjambre/starseed-enjambre.py"],
        "prompt": ("El trabajo del enjambre no llega a main. Causa: %s.\nTareas afectadas: %s.\nEvidencia:\n%s\n"
                   "Busca la raíz, escribe una prueba que la reproduzca y arréglala con el cambio mínimo."
                   % (causa["motivo"], ", ".join(causa["tareas"][:20]) or "varias",
                      "\n".join(evidencia) or "(sin líneas de registro)")),
    }
    if entorno.get("claude_sesion") and entorno.get("claude_cupo"):
        tarea["modelo"] = "claude/sonnet"
    return tarea


def decidir(m, causas, estado, entorno, ahora) -> dict:
    """PURA. Qué apartar, qué reabrir, qué arreglo encolar, si pausar la nube y qué avisar."""
    progreso = entorno.get("progreso") or {}

    def estado_de(tid):
        return str((progreso.get(tid) or {}).get("estado") or "")

    abierta = any(k.startswith(PREFIJO) and estado_de(k) not in CERRADAS + ("bloqueada",) for k in progreso)
    de_codigo = [c for c in causas if c["tipo"] in ("puerta_rota", "sistema", "atasco_general")
                 and not any(s in c["motivo"] for s in DEL_MEDIO)]
    arreglo = _tarea_arreglo(de_codigo[0], entorno, ahora) if de_codigo and not abierta else None
    if arreglo and estado_de(arreglo["id"]):
        arreglo = None  # ya se intentó esta hora
    apartar = {}
    # Quien la reabre (el revisor, el director o una persona) tiene seis horas para que salga.
    apartadas = {k: v for k, v in (estado.get("apartadas") or {}).items() if ahora - v < REAPARTAR_S}
    for c in causas:
        if c["tipo"] not in ("puerta_rota", "sistema", "tarea_sin_cambios"):
            continue
        for tid in c["tareas"]:
            if tid not in apartadas and not tid.startswith(PREFIJO) \
                    and estado_de(tid) not in CERRADAS + EN_MANOS + ("bloqueada",):
                vuelve_con = arreglo["id"] if arreglo and c["tipo"] != "tarea_sin_cambios" else None
                apartar.setdefault(tid, {"motivo": c["motivo"], "arreglo": vuelve_con})
    # Lo apartado por un fallo del sistema vuelve cuando su arreglo llega a main.
    reabrir = sorted(t for t, e in progreso.items()
                     if isinstance(e, dict) and e.get("apartada_por") == QUIEN and e.get("estado") == "bloqueada"
                     and e.get("arreglo") and estado_de(e["arreglo"]) in ("commit", "integrada"))
    pausar = ("las últimas 10 tandas dieron 0 commits: no lanzo más durante 6 h"
              if any(c["tipo"] == "nube" for c in causas) else None)

    ultima = entorno.get("ultima_integracion")
    sin_s = (ahora - ultima) if ultima else None
    hay_trabajo = bool(entorno.get("pendientes") or m["h6"]["arranques"])
    seco = bool(hay_trabajo and (sin_s is None or sin_s > SIN_INTEGRAR_S))
    manos = [c for c in causas if c["mano"]]
    claves = sorted(c["tipo"] for c in manos) + (["sin_integrar"] if seco else [])
    avisados = {k: v for k, v in (estado.get("avisados") or {}).items() if ahora - v < REPETIR_AVISO_S}
    aviso = None
    if any(k not in avisados for k in claves):
        hecho = (["puse la tarea de arreglo %s" % arreglo["id"]] if arreglo else []) + \
                (["aparté %d tarea(s) que fallaban igual" % len(apartar)] if apartar else []) + \
                (["pausé las tandas de la nube 6 h"] if pausar else [])
        if seco:
            pasa = "nada llega a main desde hace %s" % ("%d h" % (sin_s // 3600) if sin_s else "más de 3 días")
        else:
            pasa = manos[0]["motivo"]
        aviso = "URGENTE · Maggasukha: %s. Causa: %s. Ya hecho: %s. Necesito de ti: %s." % (
            pasa, causas[0]["motivo"] if causas else "sin causa clara en los registros",
            "; ".join(hecho) or "solo medir", "; ".join(c["mano"] for c in manos) or "nada por ahora")
        avisados.update({k: ahora for k in claves})
    return {"apartar": apartar, "reabrir": reabrir, "tarea_arreglo": arreglo, "pausar_nube": pausar,
            "aviso": aviso, "estado": {"avisados": avisados, "apartadas": dict(apartadas, **{t: ahora for t in apartar})}}


def pulso(m, causas) -> str:
    """PURA. La línea de Genesis."""
    llegan = min(100, round(100 * m["hoy"] / m["arranques_hoy"])) if m["arranques_hoy"] else 0
    return "Pulso de resultados: %d integradas hoy · %d %% de los intentos llegan · causa nº 1: %s" % (
        m["hoy"], llegan, causas[0]["motivo"] if causas else "ninguna")


def aplicar(d, medios) -> None:
    """Ejecuta la decisión con los medios dados. El arreglo va primero: lo apartado apunta a él."""
    if d["tarea_arreglo"]:
        medios["encolar"](d["tarea_arreglo"])
    if d["apartar"]:
        medios["apartar"](d["apartar"])
    if d["reabrir"]:
        medios["reabrir"](d["reabrir"])
    if d["pausar_nube"]:
        medios["pausar"](d["pausar_nube"])
    if d["aviso"]:
        medios["avisar"](d["aviso"])


# ── medios reales (solo desde la orden `revisar`) ────────────────────────────────────────

DIRECTORIO = os.path.dirname(os.path.abspath(__file__))
RAIZ = os.environ.get("STARSEED_ROOT") or os.path.dirname(os.path.dirname(DIRECTORIO))
OLAS = os.path.join(RAIZ, "starseed_memory_root", "olas")
ESTADO = os.path.expanduser("~/.starseed/vigia-resultados.json")
COLA = "cola-vigia-resultados.json"


def _sh(orden, timeout=60):
    try:
        return subprocess.run(orden, cwd=RAIZ, capture_output=True, text=True, timeout=timeout).stdout
    except (OSError, subprocess.SubprocessError):
        return ""


def _cola_de_lineas(ruta, tope=4 * 1024 * 1024):
    try:
        with open(ruta, "rb") as f:
            f.seek(max(0, os.path.getsize(ruta) - tope))
            return f.read().decode("utf-8", "replace").splitlines()
    except OSError:
        return []


def _json_o(texto, defecto):
    try:
        return json.loads(texto)
    except ValueError:
        return defecto


def _claude():
    """(sesión True/False/None, ¿queda cupo?) sin gastar créditos."""
    sesion = _json_o(_sh(["claude", "auth", "status"], 30), {}).get("loggedIn")
    try:
        import datetime

        import limites_claude as LC

        v = LC.estado(LC.leer(), datetime.datetime.now().astimezone())
        cupo = all((v.get(c) or {}).get("pct") is None or v[c]["pct"] < 98 for c in ("sesion", "semana"))
    except Exception:  # noqa: BLE001 — sin lectura de límites, decide la sesión
        cupo = True
    return sesion, cupo


def reunir(ahora):
    """(eventos, commits, runs, entorno) de esta máquina. Lo que no se puede medir queda en None."""
    import shutil

    import curacion_logica
    import revisor_bloqueadas as RB

    eventos = [_json_o(l, None) for l in _cola_de_lineas(os.path.join(OLAS, "eventos.jsonl"))]
    log = _sh(["git", "log", "main", "--since=3.days", "--format=%ct%x09%s"])
    commits = [(float(t), a) for t, _, a in (l.partition("\t") for l in log.splitlines()) if t]
    runs = _json_o(_sh(["gh", "run", "list", "--workflow", "enjambre-nube.yml", "--limit", "20",
                        "--json", "databaseId,conclusion,createdAt"]), [])
    import repartir_nube as RN

    runs = runs_desde(runs, marca_reanudada(RN.PAUSA_NUBE))  # (FLU1217B) lo de antes de reanudar no cuenta
    # (VIG1218A) Las tandas que dejaron ramas nube-ola produjeron aunque el workflow diga «cero commits».
    runs = anotar_ramas(runs, runs_con_ramas(_sh(["git", "ls-remote", "--heads", "origin", "refs/heads/nube-ola/*"],
                                                 timeout=90)))
    sesion, cupo = _claude()
    # El servicio corre en la copia principal: ahí lo que está sin commit es de alguien que no debía.
    sucio = curacion_logica.clasificar_arbol_sucio(_sh(["git", "status", "--porcelain"]).splitlines())
    foto = RB.reunir(ahora)
    progreso = foto.get("progreso") or {}
    reales = [t for t, a in commits if es_integracion(a)]
    umbral = _json_o(os.environ.get("STARSEED_VIGIA_DISCO_GB") or "10", 10)
    pendientes = sum(1 for t in foto.get("tareas") or {}
                     if str((progreso.get(t) or {}).get("estado") or "pendiente") == "pendiente")
    entorno = {"disco_libre_gb": shutil.disk_usage(RAIZ).free / 1024 ** 3, "disco_umbral_gb": float(umbral),
               "claude_sesion": sesion, "claude_cupo": cupo, "sucio_main": sucio.get("trabajo") or [],
               "pendientes": pendientes, "progreso": progreso,
               "ultima_integracion": max(reales) if reales else None,
               "registro": [l[:200] for l in _cola_de_lineas("/tmp/enjambre.log", 20000)
                            if re.search(r"fallo|TIMEOUT|no arranco|poco disco", l)][-3:]}
    return [e for e in eventos if e], commits, runs, entorno


def medios_reales():
    import director_chat
    import revisor_bloqueadas as RB

    def apartar(tareas):
        RB._cambiar_progreso({t: {"estado": "bloqueada", "apartada_por": QUIEN, "arreglo": d["arreglo"],
                                  "nota": "%s: apartada, %s" % (QUIEN, d["motivo"])} for t, d in tareas.items()})
        ahora_txt = time.strftime("%Y-%m-%d %H:%M:%S")
        RB._orden_control(RB._cola_viva(), {t: {"accion": "soltar", "donde": "apartada por el vigía de resultados",
                                                "quien": QUIEN, "t": ahora_txt} for t in tareas})

    def reabrir(ids):
        RB._cambiar_progreso({t: {"estado": "pendiente", "apartada_por": None, "arreglo": None,
                                  "nota": "%s: el arreglo ya está en main" % QUIEN} for t in ids})

    def encolar(tarea):
        ruta = os.path.join(OLAS, COLA)
        lista = RB._lista_de(RB._leer(ruta, []))
        if not any(isinstance(t, dict) and t.get("id") == tarea["id"] for t in lista):
            RB._escribir(ruta, lista + [dict(tarea, prompt=director_chat.tachar(tarea["prompt"]))])

    def pausar(motivo):
        import repartir_nube as RN

        if RN.nube_pausada():
            return  # una pausa vigente (puesta a mano) no se pisa
        hasta = time.strftime("%Y-%m-%d %H:%M:%S", time.localtime(time.time() + 6 * 3600))
        RB._escribir(RN.PAUSA_NUBE, {"motivo": motivo, "hasta": hasta})

    def avisar(texto):
        # El canal Principal ya llega a Telegram; «URGENTE» va al principio del texto.
        director_chat.publicar(texto, de="director-resultados", rol="director", tipo="aviso", canal="mando")

    return {"apartar": apartar, "reabrir": reabrir, "encolar": encolar, "pausar": pausar, "avisar": avisar}


def revisar(de_verdad=False, ahora=None) -> dict:
    ahora = time.time() if ahora is None else ahora
    eventos, commits, runs, entorno = reunir(ahora)
    m = medir(eventos, commits, runs, ahora)
    causas = diagnosticar(m, entorno)
    try:
        with open(ESTADO, encoding="utf-8") as f:
            antes = json.load(f)
    except (OSError, ValueError):
        antes = {}
    d = decidir(m, causas, antes, entorno, ahora)
    linea = pulso(m, causas)
    if de_verdad:
        aplicar(d, medios_reales())
        os.makedirs(os.path.dirname(ESTADO), exist_ok=True)
        with open(ESTADO + ".tmp", "w", encoding="utf-8") as f:
            json.dump(dict(d["estado"], pulso=linea, t=ahora), f, ensure_ascii=False)
        os.replace(ESTADO + ".tmp", ESTADO)
    return {"pulso": linea, "causas": [c["motivo"] for c in causas], "parado_min": m["parado_min"],
            "parado_por": m["parado_por"], "apartar": sorted(d["apartar"]), "reabrir": d["reabrir"],
            "arreglo": (d["tarea_arreglo"] or {}).get("id"), "pausar_nube": d["pausar_nube"], "aviso": d["aviso"]}


def ultimo_pulso(ruta=None) -> str:
    try:
        with open(ruta or ESTADO, encoding="utf-8") as f:
            return str(json.load(f).get("pulso") or "")
    except (OSError, ValueError):
        return ""


def main(argv=None) -> int:
    import argparse
    import fcntl

    ap = argparse.ArgumentParser(description="Vigía de resultados de MetaGenesis")
    ap.add_argument("orden", choices=["revisar"])
    ap.add_argument("--aplicar", action="store_true")
    args = ap.parse_args(argv)
    with open("/tmp/starseed-vigia-resultados.lock", "w") as cerrojo:
        try:
            fcntl.flock(cerrojo, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except OSError:
            return 0  # ya hay una pasada en marcha
        print(json.dumps(revisar(args.aplicar), ensure_ascii=False, indent=1))
    return 0


if __name__ == "__main__":
    sys.path.insert(0, DIRECTORIO)
    sys.exit(main())
