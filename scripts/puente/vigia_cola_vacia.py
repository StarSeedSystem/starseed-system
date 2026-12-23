# -*- coding: utf-8 -*-
"""POT1223F: avisa cuando se acaban las tareas, antes de que los agentes se queden parados.

El 23-12 quedaban 20 tareas abiertas de 1971 y nadie avisó. Aquí se cuentan las que un agente puede empezar ya (con
sus dependencias cumplidas) y se comparan con los agentes que caben. Solo mira y avisa: no crea tareas ni lanza nada.
Lo llama la autocuración (`autocuracion_mando.py`) en la Mac, que es donde viven las colas."""
from __future__ import annotations

import json
import os
import subprocess

import alta_capacidad_nube_logica as L
import asignar_huecos as AH
import contenedores_nube as CN
import repartir_nube as RN
from vigilante_logica import seleccionar_pendientes

ESTADO = "~/.starseed/cola-vacia.json"
REPETIR_S = 6 * 3600
POR_AGENTE = 2  # menos listas que esto por agente posible: nivel «baja»
OLVIDA_POR_AGENTE = 3  # con estas por agente la cola se rellenó de verdad y los avisos empiezan de cero


class SinMedida(RuntimeError):
    """Falló el medio (disco, git): no se sabe cuántas tareas quedan, que no es lo mismo que cero."""


def evaluar(abiertas_listas, agentes_posibles, ultimo_aviso, ahora):
    """PURA. {nivel, avisar, ultimo}. `ultimo_aviso`: {nivel: cuándo se avisó}; `ultimo` es el que hay que guardar.
    Cada nivel tiene su reloj de 6 h: así ir y venir entre 0 y 1 tareas no manda un aviso en cada pasada."""
    ultimo = dict(ultimo_aviso) if isinstance(ultimo_aviso, dict) else {}
    nivel = "vacia" if abiertas_listas <= 0 else "baja" if abiertas_listas < POR_AGENTE * agentes_posibles else ""
    if not nivel:
        rellena = abiertas_listas >= OLVIDA_POR_AGENTE * agentes_posibles
        return {"nivel": "", "avisar": False, "ultimo": {} if rellena else ultimo}
    t = ultimo.get(nivel)
    avisar = not (isinstance(t, (int, float)) and 0 <= ahora - t < REPETIR_S)
    return {"nivel": nivel, "avisar": avisar, "ultimo": dict(ultimo, **{nivel: ahora}) if avisar else ultimo}


def contar(colas, progreso, asuntos, nuevos):
    """PURA. Ids sin empezar: {listas, esperan, sin_publicar}. `asuntos`: commits de main; `nuevos`: los que GitHub aún
    no tiene (None = no se sabe). `sin_publicar` son listas cuya dependencia está en main pero sin publicar."""
    listas, esperan = [], []
    for t in seleccionar_pendientes(colas, progreso, asuntos):
        if AH._estado(progreso, str(t["id"])) != "en_curso":
            (esperan if RN.dependencias_pendientes(t, progreso, asuntos) else listas).append(str(t["id"]))
    depende = L.dependencias_de(colas)
    return {"listas": listas, "esperan": esperan, "sin_publicar": None if nuevos is None else [
        tid for tid in listas if L.faltan_en_github(depende.get(tid), progreso, nuevos, asuntos)]}


def texto(nivel, d):
    """PURA. El aviso para el Chat Director, con los números reales."""
    n, esperan, sin = len(d["listas"]), len(d["esperan"]), d["sin_publicar"]
    cabeza = ("No queda ninguna tarea lista" if nivel == "vacia" else
              "Quedan pocas tareas: %d %s" % (n, "tarea lista" if n == 1 else "tareas listas"))
    publicar = ("no pude mirar cuántas esperan a que se publique su dependencia" if sin is None else
                "%d %s a que se publique su dependencia" % (len(sin), "espera" if len(sin) == 1 else "esperan"))
    return "%s para %d agentes posibles. %d %s a otra tarea y %s. Hace falta preparar más tareas." % (
        cabeza, d["agentes"], esperan, "espera" if esperan == 1 else "esperan", publicar)


def _sin_publicar():
    """Asuntos de los commits de main que GitHub aún no tiene, o None si git no contesta."""
    orden = ["git", "log", "origin/main..main", "--format=%s"]
    try:
        return subprocess.run(orden, cwd=AH.RAIZ, capture_output=True, text=True, timeout=30, check=True).stdout.splitlines()
    except (OSError, subprocess.SubprocessError):
        return None


def agentes_posibles(ahora):
    """Los que caben: el tope de la Mac más el de los medios de fuera, según su última medición."""
    gobernador = AH._leer_json(AH.GOBERNADOR, None)
    if isinstance(gobernador, dict) and os.path.exists(AH.GOBERNADOR):
        gobernador["_mtime"] = os.path.getmtime(AH.GOBERNADOR)
    mac, _motivo = AH.tope_efectivo(AH.WORKERS_POR_DEFECTO, gobernador, ahora)
    return mac + int((CN.leer().get("resumen") or {}).get("agentes_tope") or 0)


def leer(ahora):
    """Lee colas, progreso y git. `SinMedida` si algo no se puede leer: jamás se confunde con «no queda nada»."""
    progreso, colas, asuntos = AH._leer_json(AH.PROGRESO, None), AH._colas_fuente(), AH._asuntos_git()
    if not (isinstance(progreso, dict) and progreso and colas and asuntos):
        raise SinMedida("no pude leer el progreso, las colas o los commits de main")
    return dict(contar(colas, progreso, asuntos, _sin_publicar()), agentes=agentes_posibles(ahora))


def _guardar(ruta, datos):
    os.makedirs(os.path.dirname(ruta), exist_ok=True)
    tmp = "%s.tmp-%d" % (ruta, os.getpid())
    try:
        with open(tmp, "w", encoding="utf-8") as f:
            json.dump(datos, f)
        os.replace(tmp, ruta)
    finally:
        if os.path.exists(tmp):
            os.remove(tmp)


def revisar(ahora, avisar_fn, leer_fn=leer, ruta=None):
    """Una pasada. Devuelve la línea para `hechos`. Guarda antes de avisar; si el aviso falla, lo deja sin anotar."""
    ruta = ruta or os.path.expanduser(ESTADO)
    previo = AH._leer_json(ruta, {})
    try:
        d = leer_fn(ahora)
        r = evaluar(len(d["listas"]), d["agentes"], previo, ahora)
        if r["ultimo"] != previo:
            _guardar(ruta, r["ultimo"])
    except (SinMedida, OSError) as e:
        return "tareas que quedan: sin medir o sin guardar (%s)" % e
    if r["avisar"]:
        try:
            avisar_fn(texto(r["nivel"], d))
        except Exception as e:  # noqa: BLE001 — el chat falló: la próxima pasada lo reintenta
            _guardar(ruta, previo)
            return "tareas que quedan: no pude avisar (%s)" % e
    return "tareas que quedan: %d listas para %d agentes" % (len(d["listas"]), d["agentes"])
