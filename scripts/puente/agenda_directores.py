#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Agenda propia de los directores de MetaGenesis (DIR1201A · 2026-11-30).

DIAGNÓSTICO QUE ABRE ESTA TAREA. El reactivador completo (`reactivar_mando.py`) dejó de
correr desde las 11:08 del 30-11. No estaba roto: no lo llamaba nadie. Sus tres entradas eran
el botón de Genesis, la autocuración (que solo ejecutaba `paso_servicios`, no el reactivador
entero) y `nodo_metagenesis.py`, cuya única condición para la acción `reactivar` es «hay un
guardián caído» o «hay listas, ningún orquestador y 10 min así». Desde las 11:08 los servicios
estuvieron vivos y el enjambre tuvo trabajo: la alarma que lo dispara dejó de cumplirse y,
como no tenía agenda propia, nada lo volvió a lanzar. «Auto» no era una programación: era una
alarma. Esta agenda le da a cada director su ritmo y sus disparadores, y al reactivador
completo una pasada periódica aunque no haya ninguna alarma.

Módulo PURO de decisión: sin red, sin credenciales y sin lanzar servicios. El reloj entra
siempre como argumento (`ahora`) para poder probarlo con un reloj simulado. Lo consulta la
autocuración (cada pasada, ~2 min; el gobernador de directores corre cada 60 s) y lanza solo
lo que toca, con enfriamiento y un único reactivador a la vez.
"""
from __future__ import annotations

import json
import os

RUTA = os.path.expanduser("~/.starseed/agenda-directores.json")

#: Cada tipo de director con su ritmo base (s) y los hechos que lo despiertan antes de tiempo.
#: `trabajo` dice qué comprobador/reparador se lanza cuando toca (el lanzador vive fuera).
DIRECTORES = {
    "presidente": {"ritmo_s": 3600, "disparadores": ("servicio_caido", "latido_viejo"), "trabajo": "reactivador"},
    "produccion": {"ritmo_s": 900, "disparadores": ("cola_pendiente_sin_curso", "compilacion_terminada"), "trabajo": "capacidad"},
    "pruebas": {"ritmo_s": 1800, "disparadores": ("error", "compilacion_terminada"), "trabajo": "bloqueadas"},
    "verificacion": {"ritmo_s": 1800, "disparadores": ("encargo_integrado", "error"), "trabajo": "bloqueadas"},
    "diseno": {"ritmo_s": 3600, "disparadores": ("encargo_integrado",), "trabajo": "reactivador"},
    "optimizador": {"ritmo_s": 7200, "disparadores": ("cola_pendiente_sin_curso",), "trabajo": "capacidad"},
    "capacidad": {"ritmo_s": 1800, "disparadores": ("cola_pendiente_sin_curso", "latido_viejo"), "trabajo": "capacidad"},
    "supervisores": {"ritmo_s": 300, "disparadores": ("servicio_caido", "latido_viejo"), "trabajo": "reactivador"},
    "restauradores": {"ritmo_s": 600, "disparadores": ("servicio_caido", "error"), "trabajo": "reactivador"},
    "protectores": {"ritmo_s": 900, "disparadores": ("error", "latido_viejo"), "trabajo": "reactivador"},
}

#: Un disparador por hecho no puede repetirse antes de esto (el ritmo del director manda al reloj).
ENFRIAMIENTO_S = 300
#: El reactivador completo también corre solo cada hora, aunque no haya ninguna alarma.
REACTIVADOR_CADA_S = 3600
#: Con una alarma (servicio caído) se adelanta, pero nunca en bucle.
REACTIVADOR_ALARMA_S = 600
#: Un «en curso» más viejo que esto es un proceso que murió: no bloquea la agenda.
TOPE_EN_CURSO_S = 10 * 60
#: Un latido más viejo que esto despierta a los supervisores.
LATIDO_VIEJO_S = 600
HISTORIAL_MAX = 400
AprendizajeMIN = 3


def _num(valor, defecto=0.0):
    try:
        return float(valor)
    except (TypeError, ValueError):
        return defecto


def _hubo(hechos, nombre):
    """Un hecho vale por su presencia: `True`, un número > 0 o una lista no vacía."""
    valor = (hechos or {}).get(nombre)
    if isinstance(valor, (list, tuple, set, dict)):
        return len(valor) > 0
    if isinstance(valor, str):
        return bool(valor.strip())
    if isinstance(valor, (int, float)):
        return valor > 0
    return bool(valor)


def disparadores_activos(nombre, hechos):
    """PURA. Motivos legibles por los que ese director debe mirar YA (lista vacía = nada)."""
    cfg = DIRECTORES.get(nombre)
    if not cfg:
        return []
    motivos = []
    lista = (hechos or {}).get("servicios_caidos") or []
    pendientes = int(_num((hechos or {}).get("pendientes")))
    en_curso = int(_num((hechos or {}).get("en_curso")))
    errores = int(_num((hechos or {}).get("errores")))
    latido = (hechos or {}).get("latido_viejo_s")
    for disparador in cfg["disparadores"]:
        if disparador == "servicio_caido" and (lista or _hubo(hechos, "servicio_caido")):
            motivos.append("servicio(s) caído(s): %s" % (", ".join(map(str, lista)) if lista else "hay uno"))
        elif disparador == "cola_pendiente_sin_curso" and (pendientes > 0 and en_curso == 0):
            motivos.append("%d pendiente(s) y 0 en curso" % pendientes)
        elif disparador == "error" and (errores > 0 or _hubo(hechos, "error")):
            motivos.append("%d error(es) sin cerrar" % errores if errores else "hay un error")
        elif disparador == "compilacion_terminada" and _hubo(hechos, "compilacion_terminada"):
            motivos.append("compilación terminada: toca recoger el resultado")
        elif disparador == "encargo_integrado" and _hubo(hechos, "encargos_integrados"):
            motivos.append("encargo(s) integrado(s): toca verificar su efecto")
        elif disparador == "latido_viejo" and (latido is not None and _num(latido) >= LATIDO_VIEJO_S):
            motivos.append("latido viejo: %d min sin señal" % (int(_num(latido)) // 60))
    return motivos


def _normalizar_causa(texto):
    return " ".join(str(texto or "").strip().lower().split())[:160]


def aprendizaje(historial, minimo=AprendizajeMIN):
    """PURA. De las reparaciones repetidas: qué comprobaciones adelantar y qué encargo de fondo.

    `historial` es una lista de `{director, causa, arreglo, t}`. Si la misma causa se repite
    `minimo` veces, (1) su director pasa a mirar mucho antes y (2) se propone un encargo con el
    arreglo de fondo para que el enjambre lo cierre, en vez de repararlo otra vez.
    """
    grupos = {}
    for h in historial or []:
        causa = _normalizar_causa((h or {}).get("causa"))
        director = str((h or {}).get("director") or "").strip()
        if not causa or not director:
            continue
        g = grupos.setdefault((director, causa), {"veces": 0, "arreglo": "", "ultima": 0.0})
        g["veces"] += 1
        g["ultima"] = max(g["ultima"], _num((h or {}).get("t")))
        if (h or {}).get("arreglo"):
            g["arreglo"] = str(h["arreglo"])[:240]
    adelantar, encargos, causas = {}, [], {}
    for (director, causa), g in sorted(grupos.items()):
        causas[causa] = max(causas.get(causa, 0), g["veces"])
        if g["veces"] < minimo:
            continue
        base = int(DIRECTORES.get(director, {}).get("ritmo_s") or 1800)
        adelantar[director] = min(adelantar.get(director, base), max(60, base // 4))
        encargos.append({"director": director, "causa": causa, "veces": g["veces"],
                         "arreglo": g["arreglo"], "ultima": g["ultima"]})
    return {"causas": causas, "adelantar": adelantar, "encargos": encargos}


def _ultimo(estado, clave):
    """La última vez que esa clave se hizo de verdad (el hecho manda; la actividad es el respaldo)."""
    estado = estado or {}
    t = (estado.get("hecho") or {}).get(clave)
    if not t and str(clave).startswith("director:"):
        t = ((estado.get("actividad") or {}).get(str(clave).split(":", 1)[-1]) or {}).get("t")
    return _num(t)


def en_curso_vigente(estado, ahora):
    """PURA. ¿Hay una pasada de la agenda aún viva? Un «en curso» caducado no bloquea."""
    en_curso = (estado or {}).get("en_curso") or {}
    t = _num(en_curso.get("t"))
    return bool(en_curso and t and 0 <= ahora - t < TOPE_EN_CURSO_S)


def enfriado(estado, clave, ahora, espera_s):
    """PURA. ¿Todavía no toca repetir esta clave? (reloj simulado: `ahora` manda)."""
    return (ahora - _ultimo(estado, clave)) < espera_s


def planificar(estado, hechos, ahora, aprendiz=None):
    """PURA. Lo que toca lanzar AHORA: el reactivador completo si su hora/alarma llega, y cada
    director por su ritmo o por sus hechos. Con enfriamiento y una sola pasada a la vez."""
    if en_curso_vigente(estado, ahora):
        return []
    aprendiz = aprendiz or {}
    adelantar = aprendiz.get("adelantar") or {}
    plan = []

    # 1 · Reactivador completo: periódico aunque no haya alarmas + alarma de servicio caído.
    ultimo_reactivador = _ultimo(estado, "reactivador:completo")
    en_marcha = bool((hechos or {}).get("reactivador_en_marcha"))
    if not en_marcha and ahora - ultimo_reactivador >= REACTIVADOR_CADA_S:
        plan.append({"tipo": "reactivador", "clave": "reactivador:completo", "director": "presidente",
                     "trabajo": "reactivador", "espera_s": REACTIVADOR_CADA_S,
                     "motivo": "programado: el reactivador completo corre solo cada %d min" % (REACTIVADOR_CADA_S // 60)})
    elif not en_marcha and _hubo(hechos, "servicios_caidos") and ahora - ultimo_reactivador >= REACTIVADOR_ALARMA_S:
        plan.append({"tipo": "reactivador", "clave": "reactivador:completo", "director": "presidente",
                     "trabajo": "reactivador", "espera_s": REACTIVADOR_ALARMA_S,
                     "motivo": "alarma: %s" % (", ".join(map(str, hechos.get("servicios_caidos"))) or "servicio caído")})

    # 2 · Cada director con su ritmo propio (acortado si su causa se repite) y sus hechos.
    for nombre in sorted(DIRECTORES):
        cfg = DIRECTORES[nombre]
        clave = "director:%s" % nombre
        ritmo = int(adelantar.get(nombre, cfg["ritmo_s"]))
        motivos = disparadores_activos(nombre, hechos)
        por_reloj = ahora - _ultimo(estado, clave) >= ritmo
        if motivos and not enfriado(estado, clave, ahora, min(ENFRIAMIENTO_S, max(60, ritmo))):
            motivo = "; ".join(motivos)
            if nombre in adelantar:
                motivo += " (causa repetida: miro cada %d min en vez de %d)" % (ritmo // 60, cfg["ritmo_s"] // 60)
            plan.append({"tipo": "director", "clave": clave, "director": nombre,
                         "trabajo": cfg["trabajo"], "espera_s": min(ENFRIAMIENTO_S, max(60, ritmo)),
                         "motivo": motivo})
        elif por_reloj:
            plan.append({"tipo": "director", "clave": clave, "director": nombre,
                         "trabajo": cfg["trabajo"], "espera_s": ritmo,
                         "motivo": "programado: cada %d min" % (ritmo // 60)})
    orden = {"reactivador": 0, "reactivador:completo": 0}
    plan.sort(key=lambda a: (orden.get(a["clave"], 1), a["clave"]))
    return plan


def marcar_en_curso(estado, clave, ahora):
    """PURA. Copia del estado con la pasada en marcha (para no lanzar dos)."""
    nuevo = {**(estado or {}), "en_curso": {"clave": clave, "t": ahora}}
    return nuevo


def soltar(estado):
    """PURA. Copia del estado sin la marca de en curso."""
    nuevo = dict(estado or {})
    nuevo.pop("en_curso", None)
    return nuevo


def registrar(estado, clave, ahora, causa="", arreglo="", resultado="ok"):
    """PURA. Anota la actividad real de un director y la reparación en el historial.

    `actividad` es lo que mide el medidor honesto: la última vez que ese director hizo algo de
    verdad (no «la última vez que alguien pulsó un botón»).
    """
    nuevo = dict(estado or {})
    hecho = dict(nuevo.get("hecho") or {})
    hecho[clave] = ahora
    nuevo["hecho"] = hecho
    director = "presidente" if clave == "reactivador:completo" else clave.split(":", 1)[-1]
    actividad = dict(nuevo.get("actividad") or {})
    actividad[director] = {"t": ahora, "causa": str(causa or ""), "arreglo": str(arreglo or ""),
                           "resultado": str(resultado or "ok")}
    nuevo["actividad"] = actividad
    historial = list(nuevo.get("historial") or [])
    if causa or arreglo:
        historial.append({"t": ahora, "clave": clave, "director": director,
                          "causa": str(causa or ""), "arreglo": str(arreglo or ""), "resultado": str(resultado or "ok")})
    nuevo["historial"] = historial[-HISTORIAL_MAX:]
    nuevo.pop("en_curso", None)
    return nuevo


def _proxima(ultima, ritmo, ahora):
    return (ultima + ritmo) if ultima else ahora


def medidor(estado, ahora, aprendiz=None):
    """PURA. Medidor honesto: por director, su última ACTIVIDAD REAL y su PRÓXIMA PROGRAMADA.

    No se llama «última activación»: ese rótulo medía el último parte del reactivador, no el
    trabajo de cada director. Aquí cada fila dice qué director trabajó, cuándo y cuándo vuelve.
    """
    aprendiz = aprendiz or {}
    adelantar = aprendiz.get("adelantar") or {}
    filas = []
    for nombre in sorted(DIRECTORES):
        cfg = DIRECTORES[nombre]
        act = ((estado or {}).get("actividad") or {}).get(nombre) or {}
        ultima = _num(act.get("t")) or None
        ritmo = int(adelantar.get(nombre, cfg["ritmo_s"]))
        proxima = _proxima(ultima, ritmo, ahora) if ultima else ahora
        filas.append({"director": nombre, "ultima_actividad": ultima,
                      "hace_s": int(ahora - ultima) if ultima else None,
                      "proxima_programada": proxima, "en_s": int(proxima - ahora),
                      "causa": act.get("causa") or "", "arreglo": act.get("arreglo") or "",
                      "estado": "toca ahora" if proxima <= ahora else "programado"})
    ultimo_reactivador = _ultimo(estado, "reactivador:completo") or None
    return {"generado": ahora, "directores": filas,
            "reactivador_completo": {
                "ultima_pasada": ultimo_reactivador,
                "hace_s": int(ahora - ultimo_reactivador) if ultimo_reactivador else None,
                "proxima_programada": _proxima(ultimo_reactivador, REACTIVADOR_CADA_S, ahora),
                "es_boton_de_emergencia": True}}


def causas_repetidas(estado, minimo=AprendizajeMIN):
    """PURA. Encargos de fondo propuestos por causas que ya se repitieron."""
    return aprendizaje((estado or {}).get("historial") or [], minimo)["encargos"]


def resumen_plan(plan):
    """PURA. Una línea para el parte y el Chat Director."""
    if not plan:
        return "nada que lanzar: todo programado"
    return "%d acción(es): %s" % (len(plan), "; ".join("%s (%s)" % (a["clave"], a["motivo"][:80]) for a in plan[:6]))


# ── disco (el lanzador vive en autocuracion_mando; aquí solo se guarda el estado) ──────────────

def cargar(ruta=RUTA):
    try:
        with open(ruta, encoding="utf-8") as f:
            datos = json.load(f)
        return datos if isinstance(datos, dict) else {}
    except (OSError, ValueError):
        return {}


def guardar(estado, ruta=RUTA):
    try:
        os.makedirs(os.path.dirname(ruta), exist_ok=True)
        tmp = ruta + ".tmp"
        with open(tmp, "w", encoding="utf-8") as f:
            json.dump(estado, f, ensure_ascii=False, indent=1)
        os.replace(tmp, ruta)
        return True
    except OSError:
        return False
