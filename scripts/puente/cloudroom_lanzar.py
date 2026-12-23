#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Cloudroom como contenedor en la nube de MetaGenesis: lanza tareas a hilos y sigue lo que entregan
(Ola 1024C, CRM1024E/Eb · contrato `architecture/cloudroom-servidor-agentes.md` §3–§5).

  cloudroom_lanzar.py lanzar --ids A,B [--seco] [--json]
  cloudroom_lanzar.py seguir [--seco] [--json]

`lanzar` abre por tarea un hilo de la nube (`room-cli thread spawn --machine cloud`) con el brief y
las puertas del enjambre, y deja la tarea `reasignada · cloudroom (<harness>/<modelo>)` (préstamo, no
traspaso). Los modelos (CRM1024J, `cloudroom_modelos`): solo los que la cuenta tiene EN LA NUBE
(`cloud status --json`, nunca uno inventado), repartidos en rueda entre opencode/pi gratis, Codex
(< 80 % de su cuota, la del enjambre) y Claude Code sonnet/haiku (semana < 30 %); si un spawn falla
por el modelo, la tarea prueba el siguiente sin gastarse. Ritmo (CAP1025C): lo que QUEDA del ciclo de 30 días
(100 hilos en el plan gratis) entre los días que faltan, hacia arriba y con `TOPE_DIA`
(`STARSEED_CLOUDROOM_TOPE_DIA`), un hilo cada 24 h ÷ ritmo y `MAX_VIVOS` hilos abiertos.
(CLR1201H) Los ids son los EXACTOS del catálogo y van los GRATIS del propio harness primero: uno de
otro proveedor («nvidia/…») necesita su clave en la nube y, sin ella, `thread spawn` contesta HTTP
400 (medido el 01-12: 50 hilos del ciclo sin usar). El mensaje del CLI se guarda COMPLETO en el
estado, no cortado: dice qué modelos acepta la nube y por qué se rechazó este.
`seguir` no se queda esperando (`thread list`, no `thread wait`): si el agente EMPUJÓ su rama
`nube/cr-<fecha>/ola/<ID>`, la tarea vuelve a `pendiente` y se lanza `traer_nube`, que la trae con sus
puertas (tsc, pruebas, revisión); si el hilo terminó sin rama, `environment diff-patch` se convierte
en un commit sobre la base del hilo y se sube como esa misma rama. Un hilo cuyo sandbox no tenía el
repo vuelve a `pendiente` como fallo del MEDIO (no gasta la tarea). Nunca integra en main.
El registro `~/.starseed/cloudroom-hilos.json` no se poda: de él salen el consumo y lo que no se
relanza. Decisiones PURAS probadas en `test_cloudroom_lanzar.py` (sin room-cli, sin red).
"""
from __future__ import annotations

import json
import math
import os
import re
import shutil
import subprocess
import sys
import tempfile
import time
import unicodedata
from datetime import datetime, timezone

DIRECTORIO = os.path.dirname(os.path.abspath(__file__))
if DIRECTORIO not in sys.path:
    sys.path.insert(0, DIRECTORIO)

import alta_capacidad_nube_logica as L  # noqa: E402  (brief y bloqueo por historial)
import cloudroom_creditos_dia as CD  # noqa: E402  (CLR1214A: tope de créditos por día)
import cloudroom_modelos as CM  # noqa: E402  (qué modelos de la nube caben y su rueda)
import prioridad_logica as P  # noqa: E402
import repartir_nube as RN  # noqa: E402
import traer_nube  # noqa: E402

MEDIO = "cloudroom"
MEDIO_LOCAL = "cloudroom-local"
REGISTRO = os.path.expanduser("~/.starseed/cloudroom-hilos.json")
#: (CLR1214A) Registro de los hilos que ejecutan SUEÑOS (`cloudroom_suenos.py`): aparte, porque `seguir()` de código
#: devolvería a «pendiente» las tareas prestadas que no encuentre en `REGISTRO`.
REGISTRO_SUENOS = os.path.expanduser("~/.starseed/cloudroom-suenos.json")
#: (SUP1215A) Los dos de arriba tal como se cargaron: ver `ruta_suenos()`.
_REGISTRO_DEFECTO, _REGISTRO_SUENOS_DEFECTO = REGISTRO, REGISTRO_SUENOS
CICLO_DIAS, DIA_S = 30, 86400
#: Hilos de la nube abiertos a la vez, como el carril de Claude en la nube.
MAX_VIVOS = 3
#: Una tarea no se relanza en 24 h ni más de 2 veces (la lección del carril de Claude, 23-10).
REPETIR_TRAS_H, MAX_POR_TAREA = 24, 2
#: Sin rama ni hilo terminado en 12 h, la tarea vuelve al enjambre.
GRACIA_H = 12
#: Un hilo «trabajando» SIN EMPEZAR (ni salida ni rama) devuelve su tarea en 2 h.
GRACIA_SIN_EMPEZAR_H = 2
#: Un hilo «terminado» recién abierto puede no haber empezado: el diff-patch espera 10 min.
MIN_PARCHE_S = 600
#: El agente trabaja solo en su sandbox: tiene que correr npm, tsc, pruebas y `git push` sin pedir permiso.
PERMISOS = "full"
#: (CLR1214A) Las máquinas propias (A1, Maggabox) solo tienen instalado `acp-opencode`: abrirles un hilo con un
#: proveedor y un modelo del catálogo de la NUBE (pi, codex…) fallaba. Se puede cambiar por entorno.
PROVEEDOR_MAQUINA = os.environ.get("STARSEED_CLOUDROOM_PROVEEDOR_MAQUINA") or "acp-opencode"
MODELO_MAQUINA = os.environ.get("STARSEED_CLOUDROOM_MODELO_MAQUINA") or ""
TRABAJANDO = frozenset({"running", "working", "busy", "queued", "starting", "pending", "in_progress",
                        "active", "thinking", "streaming"})
#: Final de un hilo cuyo sandbox no tenía el repo: cuenta para el cupo de la cuenta (el hilo se abrió)
#: pero no para la tarea (ni las 24 h ni `MAX_POR_TAREA`).
FALLO_MEDIO = "medio"
#: Dos fallos del medio seguidos paran los lanzamientos este tiempo: relanzar quemaría cupo en balde.
PAUSA_MEDIO_H = 12
#: El agente dice que su sandbox no tiene el proyecto (o git lo dice por él). Sin acentos ni mayúsculas.
SIN_REPO = re.compile(
    r"no es un repositorio( de)? git|not a git repository|"
    r"no hay (una |ninguna )?copia del (proyecto|repo|repositorio)|"
    r"(sandbox|entorno|carpeta|directorio)[^.\n]{0,40}\b(no tiene|no contiene|sin) (el |ningun |un )?(repo|repositorio|proyecto)\b|"
    r"no hay (ningun |un )?(repo|repositorio|proyecto) en (el|este) (sandbox|entorno)|"
    r"(does not|doesn't) (contain|have) (the|a) (repo|repository|project)")
#: Campos de `thread list --json` donde puede venir lo último que dijo el hilo («preview» no: puede ser el prompt).
CLAVES_FINAL = ("lastMessage", "last_message", "lastAssistantMessage", "last_assistant_message", "finalMessage",
                "final_message", "lastResponse", "result", "summary", "output", "error", "statusMessage", "status_message")
TERMINADO = frozenset({"idle", "completed", "complete", "done", "finished", "stopped", "succeeded",
                       "success", "failed", "error", "errored", "cancelled", "canceled", "archived", "exited"})

PLANTILLA = """Eres un agente de StarSeed OS en un hilo de la nube de Cloudroom: un sandbox con una COPIA del repo, no la Mac de Alex (aquí no hay Genesis, ni ~/.starseed, ni orquestador). Haces UNA tarea de la cola del enjambre, solo y sin preguntar: nadie contestará hasta que termines.

## Reglas
- Lee metagenesis.md y AGENTS.md (lo que afecta a escribir código y pruebas) y el contrato que nombre la tarea.
- Solo los archivos declarados ({ARCHIVOS}); si de verdad hace falta otro, lo mínimo, y lo dices.
- `npm ci` está permitido; NO añadas dependencias ni cambies package.json / package-lock.json.
- Puertas: `NODE_OPTIONS=--max-old-space-size=6144 npx tsc --noEmit --skipLibCheck -p .` antes (línea base) y al final (cero errores nuevos), y tus pruebas en verde (`npx vitest run <pruebas>` o `python3 -m pytest -q <pruebas>`). Si una prueba falla se arregla el código, no la prueba.
- Si main ya lo cubre, no lo dupliques: `NO APLICA: <motivo>` sin commit.
- Prohibido: push a main, desplegar, tocar secretos, vercel.json, .github/ o la CI, abrir pull requests y subir datos privados.

## Al terminar
1. Un solo commit con el asunto exacto `Ola {OLA} · Cloudroom · {ID}: {TITULO}`.
2. `git push origin HEAD:refs/heads/nube/cr-{FECHA}/ola/{ID}` (si no puedes empujar, deja el commit en tu entorno y no insistas: la dirección lo recoge).
3. La última línea es UNA de estas: `INTEGRABLE · rama <nombre> · tsc y pruebas en verde (<n>)` · `PENDIENTE-DE: <qué>` · `NO APLICA: <motivo>`.

## La tarea {ID}
Título: {TITULO}

{PROMPT}
"""


# ── decisiones (puras) ──────────────────────────────────────────────────────────────────────────

def _filas(registro):
    return [x for x in (registro or []) if isinstance(x, dict) and x.get("tarea") and x.get("hilo")]


def _t(x):
    try:
        return float(x.get("t") or 0)
    except (TypeError, ValueError):
        return 0.0


def _lista(valor):
    return [valor] if isinstance(valor, str) else list(valor or [])


def abiertos(registro):
    """Los hilos del registro sin estado final («traida», «parche», «devuelta», «olvidada»)."""
    return [x for x in _filas(registro) if not x.get("final")]


#: (2026-10-25, CAP1025C) Tope de hilos de la nube por día (dos tandas de `MAX_VIVOS`), por si quedan muchos y
#: pocos días: nunca más de esto aunque el reparto dé más.
TOPE_DIA = int(os.environ.get("STARSEED_CLOUDROOM_TOPE_DIA") or 6)


def medianoche(ahora):
    """PURA salvo la zona horaria: el inicio del día local de `ahora` (el día del ritmo)."""
    t = time.localtime(ahora)
    return time.mktime((t.tm_year, t.tm_mon, t.tm_mday, 0, 0, 0, 0, 0, -1))


def ritmo(registro, ahora, total=100, usados_cuenta=0, fuente_uso="registro", max_vivos=MAX_VIVOS, tope_dia=TOPE_DIA, potenciado=False):
    """PURA. {"hoy", "quedan", "motivo", "por_dia", "fuente_uso"}: cuántos hilos caben AHORA sin agotar el ciclo.

    Cada hilo cuenta 30 días (ventana móvil); lo usado es lo mayor entre el registro y lo que diga la
    cuenta.

    (2026-10-25, CAP1025C) El cupo de HOY (el día local) = lo que quedaba al empezar el día ÷ días hasta que
    el hilo más viejo salga del ciclo (30 sin ninguno), hacia ARRIBA y con `tope_dia`, menos lo lanzado
    hoy. Antes: hacia abajo y restando las últimas 24 h, y el motivo enseñaba el ritmo del ciclo entero:
    con 47 hilos abiertos el 24-10 entre las 13 y las 19 h, el 25-10 a las 12:10 decía «sin cupo hoy: ya
    van 47 (ritmo 3,4 al día)» con 53 por usar, y después daba 1 al día (1,8 hacia abajo). Ahora: 53 en 29
    días → 2 al día desde hoy, y una ráfaga de ayer no deja parado el día de hoy. Con menos de uno al día,
    uno cada 1/ritmo días desde el último."""
    ventana = sorted(_t(x) for x in _filas(registro)
                     if x.get("gasto") != 0 and x.get("medio") != MEDIO_LOCAL and ahora - _t(x) < CICLO_DIAS * DIA_S)
    usados = max(len(ventana), int(usados_cuenta or 0))
    quedan = max(0, int(total) - usados)
    if quedan <= 0:
        return {"hoy": 0, "quedan": 0, "por_dia": 0.0, "fuente_uso": fuente_uso,
                "motivo": "sin cupo: %d de %d hilos de la nube usados en %d días" % (usados, total, CICLO_DIAS)}
    vivos = len([x for x in abiertos(registro) if x.get("medio") != MEDIO_LOCAL])
    hoy_ya = sum(1 for t in ventana if t >= medianoche(ahora))
    dias = max(1.0, (ventana[0] + CICLO_DIAS * DIA_S - ahora) / DIA_S) if ventana else float(CICLO_DIAS)
    crudo = (quedan + hoy_ya) / dias
    por_dia = float(min(int(tope_dia), int(math.ceil(crudo)))) if crudo >= 1 else crudo
    reparto = "quedan %d para %.0f día(s): %s, tope %d" % (
        quedan, dias, ("%d al día" % por_dia) if por_dia >= 1 else ("1 cada %.0f días" % (1 / por_dia)), int(tope_dia))
    if vivos >= max_vivos:
        return {"hoy": 0, "quedan": quedan, "por_dia": por_dia, "fuente_uso": fuente_uso,
                "motivo": "sin cupo ahora: %d hilos abiertos (tope %d)" % (vivos, max_vivos)}
    if potenciado:
        # (1103 · U) Potenciado por Alex: lo que queda del ciclo, sin reparto por día (el tope a la vez sigue).
        hoy = max(0, min(quedan, max_vivos - vivos))
        return {"hoy": hoy, "quedan": quedan, "por_dia": por_dia, "fuente_uso": fuente_uso, "potenciado": True,
                "motivo": "potenciado: caben %d ahora (quedan %d del ciclo, sin reparto por día)" % (hoy, quedan)}
    if por_dia >= 1:
        hoy = int(por_dia) - hoy_ya
    else:
        hoy = 1 if not hoy_ya and (not ventana or ahora - ventana[-1] >= DIA_S / por_dia) else 0
    hoy = max(0, min(hoy, quedan, max_vivos - vivos))
    motivo = ("caben %d (%s)" % (hoy, reparto)) if hoy else ("sin cupo hoy: ya van %d hoy (%s)" % (hoy_ya, reparto))
    return {"hoy": hoy, "quedan": quedan, "por_dia": por_dia, "fuente_uso": fuente_uso, "motivo": motivo}


def frena_el_ritmo(n_ids, r):
    """(1103 · U) PURA. ¿Lo que deja tareas fuera es el REPARTO por día del ciclo (que Alex puede potenciar) y no
    el tope de hilos a la vez del plan ni el ciclo agotado?"""
    if not n_ids or (r or {}).get("potenciado"):
        return False
    quedan, hoy = int((r or {}).get("quedan") or 0), int((r or {}).get("hoy") or 0)
    if quedan <= hoy or int(n_ids) <= hoy:
        return False
    return not str((r or {}).get("motivo") or "").startswith(("sin cupo ahora", "sin cupo:"))


def _potenciado():
    try:
        import potenciar_capacidad as PC

        return PC.activo("cloudroom")
    except Exception:  # noqa: BLE001 — sin el módulo, el ritmo de siempre
        return False


def _preguntar(r):
    try:
        import potenciar_capacidad as PC

        PC.anotar_pregunta("cloudroom", (r or {}).get("motivo") or "frena por su ritmo",
                           "hasta %d hilo(s) a la vez de los %d que quedan del ciclo de 30 días, sin reparto por día"
                           % (MAX_VIVOS, int((r or {}).get("quedan") or 0)))
    except Exception:  # noqa: BLE001
        pass


def no_relanzar(registro, ahora):
    """PURA: tareas con hilo abierto, lanzadas hace menos de 24 h o ya `MAX_POR_TAREA` veces. Un hilo
    que acabó por fallo del medio (`FALLO_MEDIO`) o que nunca arrancó (`sin_arrancar`) no cuenta: la tarea no tuvo
    su oportunidad."""
    contadas = [x for x in _filas(registro) if x.get("final") != FALLO_MEDIO and not x.get("sin_arrancar")]
    return (L.bloqueadas_por_historial(contadas, ahora, REPETIR_TRAS_H, MAX_POR_TAREA)
            | {str(x["tarea"]) for x in abiertos(registro)})


def pausa_por_medio(registro, ahora, horas=PAUSA_MEDIO_H):
    """PURA: por qué no se lanza nada ahora ("" si se lanza): los dos últimos hilos cerrados acabaron
    sin el repo en su sandbox hace menos de `horas`. Sin esta pausa, devolver sin gastar la tarea
    haría que la siguiente pasada la relanzara una y otra vez contra el mismo medio roto."""
    def t_final(x):
        try:
            return float(x.get("t_final") or x.get("t") or 0)
        except (TypeError, ValueError):
            return 0.0
    ultimas = sorted((x for x in _filas(registro) if x.get("final")), key=t_final)[-2:]
    if len(ultimas) < 2 or any(x.get("final") != FALLO_MEDIO for x in ultimas) or ahora - t_final(ultimas[-1]) >= horas * 3600:
        return ""
    return ("pausa: los 2 últimos hilos acabaron sin el repo en su sandbox (revisa el proyecto conectado en la app "
            "Cloudroom); vuelve a probar a las %s" % time.strftime("%H:%M", time.localtime(t_final(ultimas[-1]) + horas * 3600)))


def por_prioridad(ids, tareas, progreso, ahora):
    """PURA: `ids` en el orden de `prioridad_logica.ordenar` (lo que pidió Alex, la capacidad, lo que
    desbloquea…); las que esperan una dependencia sin cerrar, fuera: un hilo solo ve main."""
    lista = [tareas[i] for i in dict.fromkeys(str(x) for x in ids or ()) if isinstance(tareas.get(i), dict)]
    listas, _ = P.ordenar(lista, progreso if isinstance(progreso, dict) else {}, datetime.fromtimestamp(ahora))
    return [str(t["id"]) for t, _p, _r in listas]


def motivo_descarte(tid, tareas, progreso, fuera):
    """PURA (AG4). Por qué `seleccionar` deja fuera la tarea `tid` ("" si cabe): «ya lanzada» · «privada» ·
    «espera a X» (la primera dependencia sin cerrar) · «sin cola» (no está en ninguna cola) ·
    «estado <e>» (el reparto no la daría). `fuera` = `no_relanzar(registro, ahora)`."""
    progreso = progreso if isinstance(progreso, dict) else {}
    t = (tareas or {}).get(tid)
    e = progreso.get(tid) if isinstance(progreso.get(tid), dict) else {}
    if tid in fuera:
        return "ya lanzada"
    if not isinstance(t, dict):
        return "sin cola"
    if t.get("privada") or RN.es_privada(t):
        return "privada"
    for d in _lista(t.get("depende") or t.get("depende_de")):
        if not P.dependencia_cerrada(d, progreso):
            return "espera a %s" % d
    if e.get("estado") not in RN.ESTADOS_REPARTIBLES:
        return "estado %s" % (e.get("estado") or "sin estado")
    return ""


def descartes(ids, tareas, progreso, registro, ahora):
    """PURA (AG4): [(tid, razón)] de las tareas de `ids` que `seleccionar` descarta, en su orden."""
    fuera = no_relanzar(registro, ahora)
    salida = []
    for tid in dict.fromkeys(str(i) for i in ids or ()):
        razon = motivo_descarte(tid, tareas, progreso, fuera)
        if razon:
            salida.append((tid, razon))
    return salida


def texto_descartes(lista, maximo=4):
    """PURA (AG4): «A privada; B espera a X; C ya lanzada (y 2 más)» para el motivo de «0 lanzadas»."""
    partes = ["%s %s" % x for x in (lista or [])[:maximo]]
    if len(lista or []) > maximo:
        partes.append("y %d más" % (len(lista) - maximo))
    return "; ".join(partes)


def seleccionar(ids, tareas, progreso, registro, ahora, cupo):
    """PURA. Las tareas de `ids` (en su orden, hasta `cupo`) que se lanzan: el reparto las daría
    (estado repartible), no son privadas, sus dependencias están cerradas y no se relanzan."""
    progreso = progreso if isinstance(progreso, dict) else {}
    fuera, salida = no_relanzar(registro, ahora), []
    for tid in dict.fromkeys(str(i) for i in ids or ()):
        if len(salida) >= cupo or motivo_descarte(tid, tareas, progreso, fuera):
            continue
        salida.append(tareas[tid])
    return salida


# ── (AG4) tope mensual de hilos nuevos, hilos reutilizables y repo vinculado ────────────────────

#: Repo que el proyecto de la nube debe tener vinculado (hoy `StarSeedSystem/starseed-system`).
REPO_NUBE = "StarSeedSystem/starseed-system"
_CLAVES_REPOS = ("repos", "repositories", "repo", "repository", "fullname", "full_name", "slug", "url", "name")
#: Estados de un hilo que sí se puede reutilizar para una tarea nueva (no «error»: ese necesita mirarse).
REUTILIZABLE = frozenset({"idle", "completed", "complete", "done", "finished", "stopped", "succeeded", "success"})
TOPE_MENSUAL_429 = re.compile(r"\b429\b[^\n]{0,160}\bmonth|new cloud threads this month|resets?\s+\d{4}-\d{2}-\d{2}", re.I)


def repo_nube(env=None):
    return str((env or os.environ).get("STARSEED_CLOUDROOM_REPO") or REPO_NUBE).strip()


def _norma_repo(texto):
    t = str(texto or "").strip().lower()
    t = re.sub(r"^(https?://|git@)?(www\.)?github\.com[/:]", "", t)
    return re.sub(r"(\.git)?/*$", "", t)


def repos_de(datos):
    """PURA (AG4): (repos, lista_vista) de `datos` (salida JSON de `cloud repo add/list` o de `cloud status`):
    los textos bajo claves de repo (`repos`, `repositories`, `repo`, `fullName`, `url`…, a cualquier profundidad
    ≤ 5) y si había una lista `repos`/`repositories` (solo entonces su ausencia prueba que falta)."""
    hallados, visto = [], [False]

    def anda(v, dentro, prof):
        if prof > 5:
            return
        if isinstance(v, str):
            if dentro:
                hallados.append(_norma_repo(v))
        elif isinstance(v, list):
            for x in v:
                anda(x, dentro, prof + 1)
        elif isinstance(v, dict):
            for k, x in v.items():
                clave = str(k).lower()
                if clave in ("repos", "repositories") and isinstance(x, list):
                    visto[0] = True
                anda(x, dentro or clave in _CLAVES_REPOS, prof + 1)
    anda(datos, False, 0)
    return hallados, visto[0]


def repo_vinculado(datos, repo=None):
    """PURA (AG4): True si `datos` nombra el repo; False si trae la lista `repos` y no está; None si no se sabe.
    Una lista de repos vacía (`[]` suelta) también prueba que falta."""
    hallados, lista = repos_de(datos)
    if _norma_repo(repo or repo_nube()) in hallados:
        return True
    return False if (lista or datos == []) else None


def tope_mensual_vigente(uso, ahora):
    """PURA (AG4): la fecha «AAAA-MM-DD» hasta la que dura el tope mensual de hilos NUEVOS de la nube
    (`tope_mensual_hasta` de cloudroom-uso.json) si aún no llegó; "" si no hay o ya pasó."""
    hasta = str((uso or {}).get("tope_mensual_hasta") or "").strip()[:10]
    return hasta if hasta and hasta > time.strftime("%Y-%m-%d", time.localtime(ahora)) else ""


def es_hilo_de_nube(hilo):
    """PURA (DIR1212V): ¿el hilo vive en la nube de Cloudroom, y no en un equipo ni en la carpeta de un
    proyecto de un equipo? Los hilos de un equipo traen `environmentHostId` (o `machine`) y los que la
    persona abre sobre una carpeta suya, `environmentProviderId: project-checkout`."""
    if not isinstance(hilo, dict):
        return False
    if str(hilo.get("machine") or hilo.get("machineId") or "cloud").lower() not in ("", "cloud"):
        return False
    return not hilo.get("environmentHostId") and str(hilo.get("environmentProviderId") or "") != "project-checkout"


def ruta_suenos():
    """(SUP1215A) Ruta del registro de sueños, resuelta al llamar. Vive al lado del de hilos: si alguien movió
    `REGISTRO` y dejó `REGISTRO_SUENOS` como estaba (las pruebas que solo aíslan el de hilos), el de sueños se
    busca junto al nuevo `REGISTRO` y no se lee el de la Mac. Medido el 15-12: con un sueño vivo en la Maggabox,
    12 pruebas de reparto leían `~/.starseed/cloudroom-suenos.json`, veían la máquina llena y frenaban la
    autopublicación («pruebas del puente en rojo») mientras durara el sueño. En la Mac es el mismo archivo."""
    if REGISTRO_SUENOS == _REGISTRO_SUENOS_DEFECTO and REGISTRO != _REGISTRO_DEFECTO:
        return os.path.join(os.path.dirname(REGISTRO), os.path.basename(_REGISTRO_SUENOS_DEFECTO))
    return REGISTRO_SUENOS


def _filas_suenos():
    """(CLR1214A) Filas del registro de sueños (lista vacía si no existe o está roto)."""
    try:
        with open(ruta_suenos(), encoding="utf-8") as f:
            d = json.load(f)
    except (OSError, ValueError):
        return []
    return [x for x in d if isinstance(x, dict) and x.get("hilo")] if isinstance(d, list) else []


def hilos_idle(datos, registro):
    """PURA (AG4): ids de los hilos de la nube que se pueden reutilizar para otra tarea: ociosos
    (`REUTILIZABLE`), sin archivar y sin tarea abierta en el registro. Orden de la lista del CLI.

    (DIR1212V) SOLO los que abrió este lanzador (están en su registro, como hilo de nube) y siguen en la
    nube. El 12-12 devolvía 95 hilos ociosos y ninguno era nuestro: eran las conversaciones de la persona
    con Hermes, Claude Code y Codex en su Mac, y reutilizar uno es cambiarle el agente (`thread update`)
    y escribirle un encargo (`thread tell`). Un hilo que no abrimos nosotros no se toca nunca."""
    suenos = _filas_suenos()
    # (CLR1214A) Un hilo con un sueño sin recoger NO está libre aunque ya esté ocioso: se pisaría el resultado.
    ocupados = {str(x["hilo"]) for x in abiertos(registro)} | {str(x["hilo"]) for x in suenos if not x.get("final")}
    propios = ({str(x["hilo"]) for x in _filas(registro) if x.get("medio") != MEDIO_LOCAL}
               | {str(x["hilo"]) for x in suenos if x.get("medio") == "nube"})
    salida = []
    for hid, h in hilos_por_id(datos).items():
        estado = str(h.get("status") or h.get("state") or "").strip().lower().replace("-", "_")
        if (hid in propios and hid not in ocupados and estado in REUTILIZABLE
                and h.get("archived") is not True and not h.get("archivedAt") and not h.get("deletedAt")
                and es_hilo_de_nube(h)):
            salida.append(hid)
    return salida


def por_maquina(env=None):
    """PURA (CLR1214B): hilos a la vez en CADA máquina propia, contando código y sueños. Por defecto 1: un opencode
    gasta ~2,4 GB y la Maggabox tiene 3,9 GB. `STARSEED_CLOUDROOM_POR_MAQUINA`."""
    env = os.environ if env is None else env
    try:
        return max(0, int(str(env.get("STARSEED_CLOUDROOM_POR_MAQUINA") or "1").strip()))
    except ValueError:
        return 1


def ocupadas_maquina(nombre, registro):
    """PURA (CLR1214B): hilos abiertos en la máquina `nombre`: código (registro de hilos) + sueños (registro de sueños)."""
    codigo = sum(1 for x in abiertos(registro) if x.get("medio") == MEDIO_LOCAL and x.get("maquina") == nombre)
    suenos = sum(1 for x in _filas_suenos() if x.get("maquina") == nombre and not x.get("final"))
    return codigo + suenos


#: (SUP1219K) Hilos de código seguidos sin entregar nada para que una máquina propia descanse, y cuánto descansa.
FALLOS_PARA_DESCANSAR = int(os.environ.get("STARSEED_CLOUDROOM_FALLOS_DESCANSO") or 6)
DESCANSO_MAQUINA_H = float(os.environ.get("STARSEED_CLOUDROOM_DESCANSO_H") or 3)


def descanso_maquina(registro, nombre, ahora, fallos=None, horas=None):
    """PURA (SUP1219K): «la máquina descansa hasta las HH:MM…» si sus últimos hilos de CÓDIGO no entregaron nada; "" si no.

    Medido el 19-12: 37 hilos seguidos de la Maggabox (3,9 GB de memoria) acabaron en error («thread/start» sin
    respuesta) y cada préstamo le quitaba la tarea a los demás. Pasado el descanso entra UN hilo de prueba: si entrega,
    la racha se corta; si no, vuelve a descansar. Los sueños (solo lectura) no cuentan ni se frenan."""
    fallos, horas = FALLOS_PARA_DESCANSAR if fallos is None else fallos, DESCANSO_MAQUINA_H if horas is None else horas
    cerrados = sorted((x for x in _filas(registro) if x.get("maquina") == nombre and x.get("medio") == MEDIO_LOCAL and x.get("final")),
                      key=lambda x: float(x.get("t_final") or _t(x)))[-max(1, fallos):]
    if fallos <= 0 or len(cerrados) < fallos or any(x["final"] in ("traida", "parche") for x in cerrados):
        return ""
    hasta = float(cerrados[-1].get("t_final") or _t(cerrados[-1])) + horas * 3600
    if ahora >= hasta:
        return ""
    return "%s descansa hasta las %s: sus últimos %d hilos de código no entregaron nada" % (
        nombre, time.strftime("%H:%M", time.localtime(hasta)), fallos)


def max_hilos_codigo(ram_total_mb: int, mem_disponible_mb: int, swap_usado_mb: int) -> int:
    """PURA. Decide cuántos hilos de CÓDIGO puede tener una máquina propia según su RAM y presión.
    
    Reglas (orden de prioridad):
    1. Si MemAvailable < 1 GB o intercambio usado > 2 GB → 0 hilos de código
       (los sueños siguen funcionando normally, solo se frenan los hilos de código nuevos).
    2. Si RAM total < 6 GB → máximo 1 hilo de código.
    3. Caso normal → 2 hilos de código (según lógica existente de agentes ligeros).
    """
    # Primera regla: presión de memoria o swap → 0 hilos de código
    # los sueños no se ven afectados por esta función
    if mem_disponible_mb < 1 * 1024 or swap_usado_mb > 2 * 1024:
        return 0
    # Segunda regla: RAM total baja → máximo 1 hilo de código
    if ram_total_mb < 6 * 1024:
        return 1
    # Caso normal: se pueden tener 2 hilos de código
    return 2


def hueco_maquina(nombre, registro, env=None):
    """PURA (CLR1214B): cuántos hilos más caben en la máquina `nombre` (tope `por_maquina`, código + sueños)."""
    return max(0, por_maquina(env) - ocupadas_maquina(nombre, registro))


def modelos_opencode(env=None):
    """PURA (CLR1214B): modelos GRATIS del catálogo de opencode, en orden de preferencia (`STARSEED_CLOUDROOM_MODELOS_OPENCODE`
    separados por `|`; si no, `MODELO_MAQUINA` y `opencode/big-pickle`)."""
    env = os.environ if env is None else env
    crudo = env.get("STARSEED_CLOUDROOM_MODELOS_OPENCODE")
    lista = [x.strip() for x in str(crudo).split("|") if x.strip()] if crudo else []
    if not lista:
        lista = [x for x in (MODELO_MAQUINA, "opencode/big-pickle") if x]
    vistos = []
    for m in lista:
        if m not in vistos:
            vistos.append(m)
    return vistos


#: (CLR1217A) Las máquinas propias (Maggabox, A1) usan una RUEDA de modelos gratis de opencode. Medido el 17-12:
#: con solo el predeterminado («opencode/big-pickle») 52 de 72 hilos de la Maggabox en 72 h acabaron en
#: «Provider rate limit reached». Catálogo real: `room-cli provider models acp-opencode --machine starseed-maggabox`.
#: (SUP1218D) Quitado «opencode/tidepool-alpha-free»: opencode ya no lo ofrece.
MODELOS_MAQUINA_DEFECTO = (
    "opencode/deepseek-v4.1-flash-free", "opencode/big-pickle", "opencode/nemotron-3.5-lightning-free",
    "opencode/mimo-v2.6-flash-free", "opencode/flint-v1.1-free", "opencode/muse-ember-1.1-free",
    "opencode/hy4-flash-free", "opencode/subq-savant-1.4-free", "opencode/iceman-free",
    "opencode/nemotron-3.5-super-vl-free",
)
#: El modelo que el proveedor de opencode usa cuando no se pide ninguno.
MODELO_OPENCODE_PREDETERMINADO = "opencode/big-pickle"
#: Un modelo de máquina que cortó por cupo no se vuelve a pedir antes de esto.
ENFRIADO_S = 30 * 60
ENFRIADOS = os.path.expanduser("~/.starseed/cloudroom-enfriados.json")


def modelos_maquina(clave, env=None, enfriados=None, ahora=None, maximo=None):
    """PURA (CLR1217A): [(proveedor, modelo, por)] para un hilo en una máquina propia: modelos gratis de opencode
    (`STARSEED_CLOUDROOM_MODELOS_MAQUINA` separados por `|`; si no, `MODELO_MAQUINA` y la rueda por defecto), sin
    los enfriados (cupo en la última media hora, modelo rechazado 24 h; si están todos, la rueda entera), empezando
    en un punto que depende de `clave` para repartir las tareas entre modelos. Como mucho `maximo` (por defecto los de una tarea)."""
    import zlib

    env = os.environ if env is None else env
    crudo = env.get("STARSEED_CLOUDROOM_MODELOS_MAQUINA")
    lista = [x.strip() for x in str(crudo).split("|") if x.strip()] if crudo else []
    if not lista:
        lista = ([MODELO_MAQUINA] if MODELO_MAQUINA else []) + list(MODELOS_MAQUINA_DEFECTO)
    vistos = []
    for m in lista:
        if m not in vistos:
            vistos.append(m)
    ahora = time.time() if ahora is None else ahora
    enfriados = _enfriados_vigentes(enfriados or {}, ahora)
    frescos = [m for m in vistos if m not in enfriados]
    base = frescos or vistos
    k = zlib.crc32(str(clave).encode("utf-8")) % len(base)
    rueda = base[k:] + base[:k]
    return [(PROVEEDOR_MAQUINA, m, "máquina propia") for m in rueda[:(maximo or CM.MAX_MODELOS_POR_TAREA)]]


def leer_enfriados():
    """{modelo: {"t": float, "tipo": "cupo"|"modelo"}} de los modelos enfriados; {} si no hay archivo.
    Los de "cupo" expiran a los 30 min (ENFRIADO_S), los de "modelo" a las 24 h."""
    try:
        with open(ENFRIADOS, encoding="utf-8") as f:
            datos = json.load(f)
        if not isinstance(datos, dict):
            return {}
        salida = {}
        for k, v in datos.items():
            if isinstance(v, (int, float)):
                salida[str(k)] = {"t": float(v), "tipo": "cupo"}
            elif isinstance(v, dict) and isinstance(v.get("t"), (int, float)):
                salida[str(k)] = {"t": float(v["t"]), "tipo": str(v.get("tipo") or "cupo")}
        return salida
    except (OSError, ValueError, TypeError):
        return {}


def _enfriados_vigentes(enfriados, ahora, solo_tipo=None):
    """Filtra enfriados vigentes. `solo_tipo`: None = todos, "cupo" = solo cupo, "modelo" = solo modelo."""
    if not enfriados:
        return {}
    salida = {}
    for k, v in enfriados.items():
        t = v["t"] if isinstance(v, dict) else v
        tipo = v["tipo"] if isinstance(v, dict) else "cupo"
        if solo_tipo and tipo != solo_tipo:
            continue
        ttl = ENFRIADO_S if tipo == "cupo" else 24 * 3600
        if ahora - t < ttl:
            salida[k] = v
    return salida


def es_rechazo_de_modelo(error):
    """PURA (CLR1218A): ¿Cloudroom rechazó el MODELO al abrir el hilo? («HTTP 400: Model "opencode/x" is not …»)."""
    e = str(error or "")
    return "400" in e and 'Model "' in e


def enfriar(modelo, ahora=None, tipo="cupo"):
    """Anota que `modelo` (vacío = el predeterminado de opencode) se enfría. `tipo`: "cupo" (30 min) o "modelo" (24 h). Escritura atómica."""
    ahora = time.time() if ahora is None else ahora
    datos = leer_enfriados()
    datos[str(modelo or MODELO_OPENCODE_PREDETERMINADO)] = {"t": float(ahora), "tipo": tipo}
    datos = {k: v for k, v in datos.items() if ahora - (v["t"] if isinstance(v, dict) else v) < 24 * 3600}
    os.makedirs(os.path.dirname(ENFRIADOS) or ".", exist_ok=True)
    fd, tmp = tempfile.mkstemp(dir=os.path.dirname(ENFRIADOS) or ".", prefix=".enfriados-")
    with os.fdopen(fd, "w", encoding="utf-8") as f:
        json.dump(datos, f, ensure_ascii=False, indent=1)
    os.replace(tmp, ENFRIADOS)


def plan_reanudar_maquina(fila, enfriados, ahora, env=None):
    """PURA (CLR1217A): (proveedor, modelo) con el que reanudar un hilo de máquina propia cortado: otro modelo de la
    rueda que no sea el suyo ni esté enfriado; None si no queda ninguno."""
    actual = str(fila.get("modelo") or MODELO_OPENCODE_PREDETERMINADO)
    for h, m, _por in modelos_maquina(fila.get("tarea") or "", env=env, enfriados=enfriados, ahora=ahora, maximo=99):
        if m != actual:
            return h, m
    return None


_PROVEEDORES_DE_PAGO = ("claude", "anthropic", "codex", "openai", "chatgpt", "gpt")


def candidatos_reuso(info, intentos):
    """PURA (CLR1214B): (proveedor, modelo, por) a probar al reutilizar un hilo de la nube, SEGÚN SU PROVEEDOR.
    - opencode: solo modelos de opencode (el catálogo de pi/codex da HTTP 400).
    - claude-code / codex u otro de pago: nunca un modelo que gaste la cuenta de la persona; se intenta pasarlo a
      opencode (si la CLI no lo permite, el hilo no se reutiliza).
    - pi u otro desconocido: los candidatos habituales de la nube (`intentos`)."""
    prov = str((info or {}).get("providerId") or (info or {}).get("provider") or (info or {}).get("harness") or "").strip().lower()
    # (DIR1214 noche) El id real del proveedor en Cloudroom es «acp-opencode»: `--provider opencode` no existe y su
    # «catálogo» sale vacío («Choose a model offered by opencode»), medido el 14-12 en los «Security sweep» de la nube.
    harness_oc = PROVEEDOR_MAQUINA or "acp-opencode"
    if "opencode" in prov:
        return [(prov if prov.startswith("acp-") else harness_oc, m, "opencode") for m in modelos_opencode()]
    if prov and any(x in prov for x in _PROVEEDORES_DE_PAGO):
        return [(harness_oc, m, "opencode (de %s)" % prov) for m in modelos_opencode()]
    return list(intentos or [])


def reusar_modelo(run, cli, hilo, info, intentos, rechazados, errores, tid, maximo=None):
    """(CLR1214B) `thread update` del hilo `hilo` con un candidato de SU proveedor: si falla por el modelo, el siguiente
    candidato del mismo proveedor, sin repetir lo ya rechazado. (proveedor, modelo) si valió; None si no. `errores` recibe
    el motivo de cada fallo. Un fallo que no es del modelo (el hilo) corta: se prueba otro hilo."""
    import medio_cloudroom as MCR
    origen = str((info or {}).get("providerId") or (info or {}).get("provider") or (info or {}).get("harness") or "").strip().lower()
    cands = [c for c in candidatos_reuso(info, intentos) if (origen, c[0], c[1]) not in rechazados]
    for h, m, _por in cands[:(maximo or CM.MAX_MODELOS_POR_TAREA)]:
        ok = MCR.actualizar_hilo(run=run, cli=cli, hilo=hilo, harness=h, modelo=m)
        if ok["ok"]:
            return h, m
        errores.append("%s: no pude cambiar el modelo de %s (%s)" % (tid, hilo, ok["error"]))
        if not CM.fallo_de_modelo(ok["error"]):
            return None
        rechazados.add((origen, h, m))
    return None


def titulos_reutilizables(env=None):
    """PURA (CLR1214A): fragmentos de título (en minúsculas) de hilos de la nube que NO abrió este lanzador pero que
    la persona dejó en desuso y se pueden reutilizar: el «Security sweep» de un bucle antiguo, los «pi» pendientes
    desde el 05-12. `STARSEED_CLOUDROOM_REUSO_TITULOS` (separados por «|») sustituye la lista; vacío la apaga.
    (DIR1214 noche) Por defecto NINGUNO: medido el 14-12, los «Security sweep» NO son de la nube sino hilos de la Mac
    (entorno git-worktree en ~/.gui-cloudroom de la Mac) que nunca arrancaron por la carpeta 777; adoptarlos pone opencode
    a trabajar en la Mac. Teleportarlos a la nube cuenta como hilo nuevo (tope de 10 al mes, HTTP 409/429)."""
    env = os.environ if env is None else env
    crudo = env.get("STARSEED_CLOUDROOM_REUSO_TITULOS")
    if crudo is None:
        return ()
    return tuple(x.strip().lower() for x in str(crudo).split("|") if x.strip())


def hilos_reutilizables(datos, registro, titulos=None):
    """PURA (CLR1214A): como `hilos_idle`, y además al final los hilos de la nube en ERROR que abrió este lanzador, y
    los que la persona dejó con un título de `titulos_reutilizables` (en error o en espera desde hace > 6 h).
    Primero los ociosos y al final los de error: `thread update` + `thread tell` los devuelve a la vida sin abrir
    hilo nuevo (el cupo de hilos nuevos da HTTP 429 hasta fin de ciclo). Nunca uno trabajando ni archivado ni de un equipo."""
    ociosos = hilos_idle(datos, registro)
    vistos = set(ociosos)
    suenos = _filas_suenos()
    ocupados = {str(x["hilo"]) for x in abiertos(registro)} | {str(x["hilo"]) for x in suenos if not x.get("final")}
    propios = ({str(x["hilo"]) for x in _filas(registro) if x.get("medio") != MEDIO_LOCAL}
               | {str(x["hilo"]) for x in suenos if x.get("medio") == "nube"})
    titulos = titulos_reutilizables() if titulos is None else tuple(titulos)
    error, adoptados = [], []
    for hid, h in hilos_por_id(datos).items():
        if hid in vistos or hid in ocupados:
            continue
        if h.get("archived") is True or h.get("archivedAt") or h.get("deletedAt") or not es_hilo_de_nube(h):
            continue
        estado = str(h.get("status") or h.get("state") or "").strip().lower().replace("-", "_")
        titulo = str(h.get("title") or h.get("name") or "").lower()
        if hid in propios and estado == "error":
            error.append(hid)
        elif titulo and any(t in titulo for t in titulos) and estado in ("error", "pending"):
            adoptados.append(hid)
    return ociosos + error + adoptados


def mensaje_reuso(tarea, fecha):
    """PURA (AG4): el `thread tell` de un hilo reutilizado: tarea NUEVA, árbol limpio desde main, y el brief."""
    rama = rama_pedida(str(tarea.get("id")), fecha)
    return ("TAREA NUEVA en un hilo reutilizado: olvida lo que hacías antes. Empieza desde main actualizado "
            "(`git fetch origin && git checkout -B %s origin/main`, sin arrastrar cambios de la tarea anterior) "
            "y sigue las reglas de este encargo.\n\n%s" % (rama, brief(tarea, fecha)))


def sin_ola(valor):
    """PURA: «1019A · ADN…» de «Ola 1019A · ADN…»: la plantilla ya pone «Ola» delante (el asunto salía
    «Ola Ola 1019A …», medido en main el 2026-10-24)."""
    return re.sub(r"^\s*ola\s+", "", str(valor or ""), flags=re.I).strip()


def marca(modelo, ahora, harness="", maquina=""):
    """Los campos de progreso de una tarea prestada a un hilo de Cloudroom (la nota dice harness y modelo)."""
    etiqueta = "%s/%s" % (harness, modelo) if harness else modelo
    if maquina and maquina != "cloud":
        return {"estado": "reasignada", "medio": MEDIO_LOCAL, "maquina": maquina, "gasto": 0,
                "nota": "reasignada · %s en %s (%s)" % (MEDIO_LOCAL, maquina, etiqueta), "t": ahora}
    return {"estado": "reasignada", "medio": MEDIO, "nota": "reasignada · cloudroom (%s)" % etiqueta, "t": ahora}


def maquinas_conectadas(datos, permitir_mac=False):
    """PURA: nombres de máquinas persistentes conectadas en Cloudroom ordenadas por preferencia.
    Prioriza `starseed-maggabox`, luego otras máquinas `ssh` (ej. `starseed-a1`), y solo incluye
    máquinas locales (`darwin`) si `permitir_mac=True`."""
    lista = (datos if isinstance(datos, list)
             else (datos or {}).get("machines", (datos or {}).get("data", [])) if isinstance(datos, dict) else [])
    remotas, otras_ssh, locales = [], [], []
    for m in lista or []:
        if not isinstance(m, dict) or str(m.get("status") or "").lower() != "connected":
            continue
        nombre = str(m.get("name") or m.get("id") or "").strip()
        if not nombre:
            continue
        prov = str(m.get("machineProviderId") or "").lower()
        plat = str(m.get("platform") or "").lower()
        if nombre == "starseed-maggabox":
            remotas.append(nombre)
        elif prov == "ssh" and plat != "darwin":
            otras_ssh.append(nombre)
        elif permitir_mac:
            locales.append(nombre)
    return remotas + sorted(otras_ssh) + locales


def maquinas_solo_suenos(env=None):
    """PURA (CLR1217D): máquinas propias que solo reciben sueños, nunca código (`STARSEED_CLOUDROOM_SOLO_SUENOS`,
    separadas por comas; por defecto el A1)."""
    env = os.environ if env is None else env
    crudo = env.get("STARSEED_CLOUDROOM_SOLO_SUENOS")
    if crudo is None:
        crudo = "starseed-a1"
    return {x.strip() for x in str(crudo).split(",") if x.strip()}


def es_tarea_pequena(tarea, max_archivos=3):
    """PURA: ¿la tarea es pequeña (≤ `max_archivos` archivos) y no urgente?"""
    if not isinstance(tarea, dict):
        return False
    archivos = tarea.get("archivos") or []
    if not isinstance(archivos, list) or len(archivos) == 0 or len(archivos) > max_archivos:
        return False
    # No urgente: sin marca de urgencia ni importancia "critica"/"urgente"
    urgente = tarea.get("urgente") or tarea.get("prioridad") in ("critica", "urgente", "alta")
    if urgente:
        return False
    importancia = str(tarea.get("importancia") or "").lower()
    if importancia in ("critica", "urgente", "alta"):
        return False
    return True


def mac_tiene_hueco_y_guardia_ok(ahora=None):
    """PURA (salvo lectura de archivo): ¿el gobernador de la Mac tiene trabajador libre y la guardia de disco/memoria no está en rojo?
    Lee `~/.starseed/gobernador.json` y `scripts/enjambre/guardia_disco.py` si existe."""
    import os
    try:
        with open(os.path.expanduser("~/.starseed/gobernador.json"), encoding="utf-8") as f:
            gob = json.load(f)
    except (OSError, ValueError):
        return False, "sin gobernador.json"
    if not isinstance(gob, dict):
        return False, "gobernador inválido"
    # Gobernador vivo (escribe en los últimos 15 min)
    mtime = gob.get("_mtime")
    if mtime is not None:
        try:
            if ahora is None:
                ahora = time.time()
            if ahora - float(mtime) > 900:  # 15 min
                return False, "gobernador muerto (>15 min)"
        except (TypeError, ValueError):
            pass
    # Trabajadores libres
    tope = int(gob.get("trabajadores") or gob.get("maximo_hardware") or 3)
    vivos = int(gob.get("vivos") or 0)
    if vivos >= tope:
        return False, f"sin trabajadores libres ({vivos}/{tope})"
    # Guardia de disco (si existe el módulo)
    try:
        import importlib.util
        ruta = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "enjambre", "guardia_disco.py")
        spec = importlib.util.spec_from_file_location("guardia_disco_local", ruta)
        if spec is not None and spec.loader is not None:
            modulo = importlib.util.module_from_spec(spec)
            spec.loader.exec_module(modulo)
            estado = modulo.estado("/") or {}
            if estado.get("retiene_arranques"):
                return False, "guardia de disco activa (retiene arranques)"
    except Exception:
        pass  # Si no se puede leer, no se bloquea
    return True, ""


def app_cloudroom_abierta(run=subprocess.run):
    """¿Está abierta la app Cloudroom? (usa medio_cloudroom.app_abierta si disponible)."""
    try:
        import medio_cloudroom
        return medio_cloudroom.app_abierta(run)
    except Exception:
        # Fallback simple
        if sys.platform != "darwin":
            return True
        try:
            p = run(["osascript", "-e", 'application "Cloudroom" is running'], capture_output=True, text=True, timeout=10)
            return (p.stdout or "").strip().lower() != "false" if p.returncode == 0 else True
        except Exception:
            return True


def tarea_sobrevive_apagado(tarea):
    """PURA: ¿la tarea necesita sobrevivir al cierre del portátil? (marca `sobrevive_apagado` o `persistente`)."""
    if not isinstance(tarea, dict):
        return False
    return bool(tarea.get("sobrevive_apagado") or tarea.get("persistente"))


def motivo_medio(medio):
    """PURA: por qué no se puede usar el medio (vacío si se puede), en las palabras del parte."""
    medio = medio if isinstance(medio, dict) else {}
    estado, detalle = medio.get("estado"), str(medio.get("detalle") or "")
    if estado in ("usable", "listo"):
        return ""
    if estado == "requiere_alex":
        return "sin sesión (%s)" % (medio.get("siguiente_paso") or detalle or "inicia sesión en la app Cloudroom")
    if "la Mac tardó" in detalle:
        return detalle  # (CLR1205C) no es que Cloudroom no esté disponible: la Mac iba cargada
    return "app sin instalar" if "sin instalar" in detalle or not detalle else "no disponible (%s)" % detalle


def modelos_nube(estado):
    """PURA: [(harness, modelo)] de `cloud status --json` (harnesses[].models[].model), en su orden."""
    return [(h, m) for h, _d, modelos in CM.harnesses_nube(estado) for m in modelos]


def elegir_modelo(estado, preferido=""):
    """PURA: (harness, modelo) de los que la cuenta tiene EN LA NUBE; el `preferido`, solo si está.
    (`lanzar` ya no elige uno para todas: reparte con `cloudroom_modelos`.)"""
    pares = modelos_nube(estado)
    return CM.modelo_fijado(estado, preferido) or (pares[0] if pares else ("", ""))


def uso_cuenta(estado, ahora, run=None, cli=None):
    """(total, usados, fuente_uso) del ciclo según `cloud status` y, si falta, hilos de la nube.
    `fuente_uso`: "planUsage" | "hilos" | "registro". No es PURA si se pasan `run` y `cli`."""
    import medidor_cloudroom as M

    ahora_dt = datetime.fromtimestamp(ahora, timezone.utc)
    ventanas = M.interpretar(estado or {}, {}, [], ahora_dt)["ventanas"]
    v = next((x for x in ventanas if x.get("id") == "cloudroom_30d"), {})
    total = int(v.get("total") or M.CUPO_GRATIS)
    usados_plan = v.get("usado")

    if usados_plan is not None:
        return total, int(usados_plan), "planUsage"

    if run is not None and cli is not None:
        try:
            hilos_json, err = _json_cli(run, [cli, "thread", "list", "--json", "--include-archived", "--include-hidden"])
            if hilos_json is not None:
                hilos = hilos_json if isinstance(hilos_json, list) else hilos_json.get("threads", []) if isinstance(hilos_json, dict) else []
                hilos = [h for h in hilos if isinstance(h, dict)]
                ventanas2 = M.interpretar(estado or {}, {}, hilos, ahora_dt)["ventanas"]
                v2 = next((x for x in ventanas2 if x.get("id") == "cloudroom_30d"), {})
                usados_hilos = v2.get("usado")
                if usados_hilos is not None:
                    return total, int(usados_hilos), "hilos"
        except Exception:
            pass

    return total, 0, "registro"


def id_peticion(tid, n, k=0):
    """PURA (1106I): `--request-id` de room-cli: solo [A-Za-z0-9_-] y ≤ 64, o HTTP 400 y el hilo no se abre.
    Un id que ya cabe queda igual que antes (los reintentos siguen siendo idempotentes); si no, se limpia,
    se recorta y lleva 8 de un sha1 del id para no chocar con otra tarea."""
    import hashlib
    cola = "-%d" % n + ("-%d" % (k + 1) if k else "")
    tal_cual = "starseed-%s%s" % (tid, cola)
    if re.fullmatch(r"[A-Za-z0-9_-]{1,64}", tal_cual):
        return tal_cual
    s = unicodedata.normalize("NFKD", str(tid)).encode("ascii", "ignore").decode()
    s = re.sub(r"-{2,}", "-", re.sub(r"[^A-Za-z0-9_-]+", "-", s)).strip("-")
    huella = hashlib.sha1(str(tid).encode("utf-8")).hexdigest()[:8]
    return "starseed-%s-%s%s" % (s[:64 - len("starseed--") - len(huella) - len(cola)].rstrip("-"), huella, cola)


def rama_pedida(tid, fecha):
    return "nube/cr-%s/ola/%s" % (fecha, tid)


def brief(tarea, fecha):
    """PURA: el encargo del hilo: la plantilla con su asunto y su rama, y el prompt de la tarea."""
    return L.brief(PLANTILLA.replace("{OLA}", sin_ola(tarea.get("ola")) or fecha), tarea, fecha)


def orden_spawn(cli, tarea, texto, harness, modelo, peticion, proyecto="", maquina="cloud"):
    """PURA: `room-cli thread spawn` con sus flags reales (verificados en la Mac el 2026-10-24).
    `--request-id` hace idempotente un reintento: el mismo id no abre dos hilos.
    Con `maquina != 'cloud'`, usa la máquina persistente conectada con `--new-environment worktree` (0 créditos nube)."""
    destino = str(maquina or "cloud").strip() or "cloud"
    if not harness or (not modelo and destino == "cloud"):
        raise ValueError("sin modelo de la nube")
    titulo = ("%s · %s" % (tarea.get("id"), tarea.get("titulo") or "")).strip(" ·")[:90]
    orden = [cli, "thread", "spawn", "--machine", destino]
    if destino != "cloud":
        orden += ["--new-environment", "worktree"]
    orden += ["--base-branch", "main", "--provider", harness] + (["--model", modelo] if modelo else [])
    orden += ["--permission-mode", PERMISOS, "--title", titulo, "--request-id", peticion, "--json"]
    # (2026-10-24) Los modelos propios de Pi (NIM, xKiro) solo admiten el razonamiento «none» («supported: off»).
    if harness == "pi" and modelo in CM.pi_declarados():
        orden += ["--reasoning-level", "none"]
    return orden + (["--project", proyecto] if proyecto else []) + ["--prompt", texto]


def _campo(datos, claves, anidado):
    if not isinstance(datos, dict):
        return ""
    datos = datos.get("data", datos) if isinstance(datos.get("data"), dict) else datos
    sub = datos.get(anidado) if isinstance(datos.get(anidado), dict) else {}
    return str(next((datos[k] for k in claves if datos.get(k)), "") or sub.get("id") or "")


def id_hilo(datos):
    return _campo(datos, ("id", "threadId", "thread_id"), "thread")


def entorno_de(datos):
    return _campo(datos, ("environmentId", "environment_id"), "environment")


def hilos_por_id(datos):
    """PURA: {id: hilo} de `thread list --json` (lista, o {"threads"|"data": lista})."""
    if isinstance(datos, dict):
        datos = datos.get("data", datos)
    if isinstance(datos, dict):
        datos = datos.get("threads") or []
    return {id_hilo(h): h for h in datos if isinstance(h, dict) and id_hilo(h)} if isinstance(datos, list) else {}


def estado_hilo(hilo):
    """PURA: «trabajando» | «terminado» | «desconocido» (lo desconocido se trata como trabajando)."""
    if not isinstance(hilo, dict):
        return "desconocido"
    s = str(hilo.get("status") or hilo.get("state") or "").strip().lower().replace("-", "_").replace(" ", "_")
    if s in TERMINADO or hilo.get("archived") is True:
        return "terminado"
    return "trabajando" if s in TRABAJANDO else "desconocido"


def _normal(texto):
    """Minúsculas y sin acentos, para buscar frases del agente sin depender de cómo las escribió."""
    return "".join(c for c in unicodedata.normalize("NFKD", str(texto or "")) if not unicodedata.combining(c)).lower()


def sin_repo(texto):
    """PURA: el texto dice que el sandbox no tenía el repo («no es un repositorio Git», «no hay una
    copia del proyecto», «fatal: not a git repository»)."""
    return bool(texto) and bool(SIN_REPO.search(_normal(texto)))


def _textos(valor, prof=0):
    if isinstance(valor, str):
        return [valor]
    if prof >= 3:
        return []
    if isinstance(valor, dict):
        return [t for k in ("text", "content", "message", "body", "summary") for t in _textos(valor.get(k), prof + 1)]
    if isinstance(valor, list):
        return [t for v in valor[-3:] for t in _textos(v, prof + 1)]
    return []


def texto_final(hilo):
    """PURA: lo último que dijo el hilo según `thread list --json` (los campos de `CLAVES_FINAL` y el
    último de `messages`), como mucho 4.000 caracteres; "" si no trae nada."""
    if not isinstance(hilo, dict):
        return ""
    partes = [t for k in CLAVES_FINAL for t in _textos(hilo.get(k))]
    if isinstance(hilo.get("messages"), list) and hilo["messages"]:
        partes += _textos(hilo["messages"][-1])
    return "\n".join(partes)[-4000:]


def _prestada(progreso, tid):
    e = progreso.get(tid) if isinstance(progreso, dict) else None
    return isinstance(e, dict) and e.get("estado") == "reasignada" and e.get("medio") in (MEDIO, MEDIO_LOCAL)


def _libre(progreso, tid):
    """PURA (SUP1219J): nadie lleva la tarea ahora: se puede seguir con el hilo que ya trabaja en ella."""
    e = progreso.get(tid) if isinstance(progreso, dict) else None
    if not isinstance(e, dict):
        return False
    return e.get("estado") in RN.ESTADOS_REPARTIBLES and e.get("medio") in (None, "", MEDIO, MEDIO_LOCAL)


#: (CLR1205C) Causa de devolver un hilo que se quedó «pending» con el tope mensual agotado.
SIN_ARRANCAR = "en espera y con el tope mensual de hilos nuevos agotado"


def no_va_a_arrancar(fila, hilo):
    """PURA (CLR1205C): hilo NUEVO de la nube que sigue «pending». Con el tope mensual vigente no arrancará hasta el
    reinicio (medido el 05-12: 12 así, esperando en vano). Uno reutilizado o de una máquina propia no gasta ese tope."""
    if fila.get("medio") == MEDIO_LOCAL or fila.get("reusado") or not es_hilo_de_nube(hilo):
        return False
    if str(hilo.get("status") or hilo.get("state") or "").strip().lower() != "pending":
        return False
    import medio_cloudroom as MC
    dicho = texto_final(hilo)  # lo único que puede decir sin haber empezado es el propio 429 del tope
    return not dicho or MC.es_tope_mensual(dicho)


def decidir(fila, ramas, hilos, progreso, ahora, gracia_h=GRACIA_H, gracia_sin_empezar_h=GRACIA_SIN_EMPEZAR_H, tope=""):
    """PURA: qué hacer con un hilo abierto: «traer» | «parche» | «devolver» | «medio» | «esperar» | «olvidar».

    Devuelve tupla `(decision, causa)` donde `causa` es cadena explicando por qué se olvida
    (solo cuando decision es «olvidar»), o None para las demás decisiones."""
    tid = str(fila["tarea"])
    edad = ahora - _t(fila)
    hilo = hilos.get(str(fila["hilo"])) if hilos is not None else None
    if tope and edad >= MIN_PARCHE_S and no_va_a_arrancar(fila, hilo):
        return "devolver", SIN_ARRANCAR
    if not _prestada(progreso, tid):
        # (SUP1219J) De 140 hilos de código, 133 acabaron «olvidados» a los pocos minutos y ninguno entregó: el
        # orquestador de la Mac pisaba la marca del préstamo con su copia, aquí se daba la máquina por libre con el
        # agente dentro y entraba otro. La Maggabox (3,9 GB) llegó a tener tres opencode a la vez y los siguientes ni
        # arrancaban («JSON-RPC request timed out: thread/start»). Un hilo vivo ocupa su sitio hasta que acabe, y si
        # la tarea sigue libre, lo que entregue se aprovecha.
        if estado_hilo(hilo) == "trabajando" and edad <= gracia_h * 3600:
            return "esperar", None
        if hilo is None or not _libre(progreso, tid):
            return "olvidar", "tarea no prestada a Cloudroom"
    if ramas is None:
        return "esperar", None
    if fila.get("rama_pedida") in ramas or any(r.startswith("nube/cr-") and r.endswith("/ola/" + tid) for r in ramas):
        return "traer", None
    if hilos is not None and estado_hilo(hilo) == "terminado":
        medio_roto = sin_repo(texto_final(hilo))
        if int(fila.get("intentos_parche") or 0) >= 3:
            action = FALLO_MEDIO if medio_roto else "devolver"
            return action, None
        if edad >= MIN_PARCHE_S or medio_roto:
            return "parche", None
    if hilos is not None and estado_hilo(hilo) == "trabajando":
        sin_empezar = not texto_final(hilo)
        if sin_empezar:
            if edad > gracia_sin_empezar_h * 3600:
                return "devolver", "sin empezar tras 2 h"
            return "esperar", None
    decision = "devolver" if edad > gracia_h * 3600 else "esperar"
    return decision, None if decision != "olvidar" else "edad excedió gracia"


#: (CRM1024K, 2026-10-24) Un hilo que se paró porque el PROVEEDOR de su modelo cortó (429, saturado,
#: 5xx) o porque su modelo no existe para la cuenta (404/410, sin clave) no se da por perdido: se le
#: escribe otra vez (`thread tell`: el MISMO hilo, no gasta otro de los 100 del ciclo), con otro modelo
#: del mismo harness si hace falta. Medido: 15 hilos de Pi contra NIM a la vez → los 15 parados con 429.
MAX_REANUDAR = 3
#: Tras un corte por cupo, el mismo proveedor no se vuelve a probar en ese hilo antes de esto.
ESPERA_CUPO_S = 20 * 60
CORTE_CUPO = re.compile(r"\b429\b|too many requests|rate.?limit|overloaded|\b50[234]\b|service unavailable|quota", re.I)
CORTE_MODELO = re.compile(r"\b404\b[^\n]{0,160}\bnot found|\b410\b|end of life|model[^\n]{0,40}not found|"
                          r"no api key found|unknown model|invalid model|\b401\b", re.I)
_CABECERA_LOG = re.compile(r"^\s*── (.+?) ─*\s*$")


def secciones_log(texto):
    """PURA: [(cabecera, cuerpo)] del `thread log` en formato «minimal» («── Error ───» y lo que sigue)."""
    secciones = []
    for linea in (texto or "").splitlines():
        m = _CABECERA_LOG.match(linea)
        if m:
            secciones.append([m.group(1).strip(), []])
        elif secciones:
            secciones[-1][1].append(linea)
    return [(c, "\n".join(cuerpo).strip()) for c, cuerpo in secciones]


def corte_de(log):
    """PURA: «modelo» | «cupo» | "" según cómo ACABA el log del hilo: solo cuenta si lo último es un
    bloque de error (un 429 a mitad de un trabajo que luego siguió no es un corte)."""
    secciones = [x for x in secciones_log(log) if not x[0].lower().startswith("(showing")]
    if not secciones or "error" not in secciones[-1][0].lower():
        return ""
    cuerpo = secciones[-1][1]
    return "modelo" if CORTE_MODELO.search(cuerpo) else "cupo" if CORTE_CUPO.search(cuerpo) else ""


def instante_hilo(hilo, clave="updatedAt"):
    """PURA: segundos epoch de un campo de tiempo de `thread list` (ms, s o ISO); None sin dato."""
    v = hilo.get(clave) if isinstance(hilo, dict) else None
    if isinstance(v, (int, float)) and not isinstance(v, bool) and v > 0:
        return v / 1000.0 if v > 1e11 else float(v)
    if isinstance(v, str) and v:
        try:
            f = datetime.fromisoformat(v.replace("Z", "+00:00"))
        except ValueError:
            return None
        return (f if f.tzinfo else f.replace(tzinfo=timezone.utc)).timestamp()
    return None


def reanudable(accion, fila, corte, ahora, gracia_h=GRACIA_H):
    """PURA: ¿se reanuda en vez de traer el parche o devolverla? Solo un hilo terminado por un corte, con
    reanudaciones libres y dentro de la gracia (pasada, se devuelve como siempre)."""
    return (accion in ("parche", "devolver") and corte in ("cupo", "modelo")
            and int(fila.get("reanudaciones") or 0) < MAX_REANUDAR and ahora - _t(fila) <= gracia_h * 3600)


def plan_reanudar(fila, corte, candidatos, ocupados, topes, ahora, parado_t=None):
    """PURA: (harness, modelo) con el que reanudar, o None si ahora no se puede (sigue abierto).
    · corte «modelo»: otro modelo del mismo harness con hueco.
    · corte «cupo»: otro PROVEEDOR del mismo harness con hueco; si no hay, el mismo modelo cuando el hilo
      lleve `ESPERA_CUPO_S` parado, su proveedor tenga hueco y siga entre los candidatos."""
    h, m = fila.get("harness"), fila.get("modelo")
    actual = CM.proveedor_fila(fila)

    def prov(c):
        return CM.proveedor_fila({"harness": c[0], "modelo": c[1]})

    con_hueco = [c for c in candidatos or [] if c[0] == h and (not prov(c) or ocupados.get(prov(c), 0) < topes.get(prov(c), CM.SIMULTANEOS_DEFECTO))]
    if corte == "modelo":
        otro = next((c for c in con_hueco if c[1] != m), None)
        return (otro[0], otro[1]) if otro else None
    if corte == "cupo":
        otro = next((c for c in con_hueco if prov(c) != actual), None)
        if otro:
            return otro[0], otro[1]
        if parado_t is not None and ahora - parado_t >= ESPERA_CUPO_S and any(c[1] == m for c in con_hueco):
            return h, m
    return None


def mensaje_reanudar(fila, corte, modelo_nuevo=""):
    """PURA: lo que se le escribe al hilo para que siga (en el idioma y con las reglas del brief)."""
    motivo = ("su modelo no estaba disponible para esta cuenta" if corte == "modelo"
              else "el proveedor de su modelo cortó por cupo (429 o saturado)")
    return ("Continúa la tarea %s donde la dejaste: te detuviste porque %s.%s Si tu trabajo sigue en el "
            "sandbox, sigue tu plan sin empezar de cero; si se reinició y no está, hazla desde el principio. "
            "Termina con las reglas de tu primer mensaje: tsc y pruebas en verde, un solo commit, `git push "
            "origin HEAD:refs/heads/%s` y la última línea INTEGRABLE · PENDIENTE-DE · NO APLICA."
            % (fila.get("tarea"), motivo, (" Ahora usas otro modelo: %s." % modelo_nuevo) if modelo_nuevo else "",
               fila.get("rama_pedida") or "nube/cr-<fecha>/ola/%s" % fila.get("tarea")))


def orden_tell(cli, hilo, mensaje, modelo=""):
    """PURA: `room-cli thread tell` (en la nube, en cola). Con `modelo`, el hilo cambia de modelo."""
    return [cli, "thread", "tell", str(hilo), mensaje, "--json"] + (["--model", modelo] if modelo else [])


def huerfanas(progreso, registro, ahora, reserva_s=MIN_PARCHE_S):
    """PURA: `reasignada · cloudroom` sin hilo abierto en el registro (y no recién reservadas): nadie
    las devolvería nunca."""
    abiertas = {str(x["tarea"]) for x in abiertos(registro)}
    return sorted(tid for tid, v in (progreso or {}).items()
                  if _prestada(progreso, tid) and tid not in abiertas and ahora - _t(v) > reserva_s)


def extraer_parche(salida):
    """PURA: el parche de `environment diff-patch` (texto tal cual, o JSON con `patch`)."""
    texto = salida if isinstance(salida, str) else ""
    datos = None
    if texto.strip() and texto.lstrip()[0] in "[{":
        try:
            datos = json.loads(texto)
        except ValueError:
            datos = None
    if isinstance(datos, dict):
        datos = datos.get("data", datos)
    if isinstance(datos, dict):
        datos = [datos]
    if isinstance(datos, list):
        partes = [str(x.get("patch") or x.get("diff") or "") for x in datos if isinstance(x, dict)]
        return "".join(p if p.endswith("\n") else p + "\n" for p in partes if p.strip())
    return texto if "diff --git" in texto else ""


def ramas_de(ls_remote):
    """PURA: nombres de rama de la salida de `git ls-remote`."""
    return {p[1][len("refs/heads/"):].strip() for p in (l.split("\t") for l in (ls_remote or "").splitlines())
            if len(p) == 2 and p[1].startswith("refs/heads/")}


def ids_argumento(argv):
    valor = next((a.split("=", 1)[1] for a in argv if a.startswith("--ids=")), "")
    if not valor and "--ids" in argv:
        i = argv.index("--ids")
        valor = argv[i + 1] if i + 1 < len(argv) and not argv[i + 1].startswith("--") else ""
    return [x.strip() for x in valor.split(",") if x.strip()]


# ── la máquina ──────────────────────────────────────────────────────────────────────────────────

def leer_registro():
    try:
        with open(REGISTRO, encoding="utf-8") as f:
            d = json.load(f)
    except (OSError, ValueError):
        return []
    return d if isinstance(d, list) else []


def _leer_json(ruta, defecto):
    try:
        with open(ruta, encoding="utf-8") as f:
            return json.load(f)
    except (OSError, ValueError):
        return defecto


def nombres_nube(run, cli):
    """(CLR1201H) Los NOMBRES de las claves que la cuenta tiene en la nube (`cloud env list --json`,
    solo nombres); None si no se pudo leer (entonces no se filtra nada)."""
    lista, _err = _json_cli(run, [cli, "cloud", "env", "list", "--json"]) if cli else (None, "")
    return CM.nombres_env(lista)


def pi_disponibles(run, cli, nombres=None):
    """(CRM1024K) Los modelos de Pi declarados cuya clave está en la nube de Cloudroom (`cloud env
    list`, solo nombres). Un modelo sin su clave abre un hilo que muere con «No API key found»."""
    if nombres is None:
        nombres = nombres_nube(run, cli)
    return CM.pi_con_clave(CM.pi_declarados(), CM.claves_declaradas(), nombres)


def leer_fuentes():
    """(medidores, límites de Claude, salud de proveedores) del disco, para `cloudroom_modelos`. Lo
    que falte se lee vacío: Codex queda «sin lectura» (se usa) y Claude Code fuera (pide lectura fresca)."""
    return _leer_json(CM.MEDIDORES, {}), _leer_json(CM.LIMITES, {}), _leer_json(CM.SALUD, {})


def _registrar(cambiar):
    """Lee, cambia y guarda el registro con su cerrojo (lanzar y seguir pueden correr a la vez)."""
    with traer_nube._Cerrojo("cloudroom-hilos", 60):
        reg = leer_registro()
        cambiar(reg)
        os.makedirs(os.path.dirname(REGISTRO), exist_ok=True)
        tmp = "%s.tmp-%d" % (REGISTRO, os.getpid())
        with open(tmp, "w", encoding="utf-8") as f:
            json.dump(reg, f, ensure_ascii=False, indent=1)
        os.replace(tmp, REGISTRO)


def _devolver(cambios):
    """Aplica {tid: campos} SOLO a las que siguen prestadas a Cloudroom (otro actor pudo cogerlas)."""
    with traer_nube._Cerrojo("progreso", 60):
        p = traer_nube._progreso_para_escribir()  # (SUP1207A) con `_progreso()` una lectura fallida lo vaciaba entero
        tocadas = [tid for tid in cambios if _prestada(p, tid)]
        for tid in tocadas:
            p[tid] = dict(p[tid], **cambios[tid])
        if tocadas:
            traer_nube._escribir_json(traer_nube.PROGRESO, p)
    return tocadas


def _represtar(filas, ahora):
    """(SUP1219J) Vuelve a marcar el préstamo de las tareas que siguen LIBRES y tienen su hilo trabajando. → ids."""
    hechas = []
    with traer_nube._Cerrojo("progreso", 60):
        p = traer_nube._progreso_para_escribir()
        for f in filas:
            tid = str(f["tarea"])
            if _libre(p, tid):
                maquina = f.get("maquina") if f.get("medio") == MEDIO_LOCAL else ""
                p[tid] = dict(p[tid], **marca(f.get("modelo") or "predeterminado", ahora, f.get("harness") or "", maquina or ""))
                hechas.append(tid)
        if hechas:
            traer_nube._escribir_json(traer_nube.PROGRESO, p)
    return hechas


def avisar_a_la_tanda(por_id, olas=None, procesos=None, quien="cloudroom"):
    """(SUP1219J) Escribe {id: orden} en el control de la cola viva de la Mac que tenga cada tarea → ids avisados.
    Nunca lanza: sin el aviso, la próxima pasada de `seguir` vuelve a marcar el préstamo."""
    if not por_id:
        return []
    olas = olas or traer_nube.OLAS
    try:
        if procesos is None:
            procesos = subprocess.run(["ps", "-axo", "args="], capture_output=True, text=True, timeout=20).stdout
        t, ordenes = time.strftime("%Y-%m-%d %H:%M:%S"), {}
        for cola, ids in RN.colas_de_la_tanda_viva(procesos, olas):
            suyas = {tid: dict(por_id[tid], quien=quien, t=t) for tid in ids if tid in por_id}
            if suyas:
                ordenes[cola] = suyas
        return RN.soltar_en_la_mac(ordenes, olas)
    except Exception:  # noqa: BLE001
        return []


def soltar_de_la_tanda(prestamos, **kw):
    """(SUP1219J) «Estas las lleva un hilo»: {id: medio}. Es la orden «soltar» que ya usan GitHub y el A1; sin ella la
    Mac las seguía teniendo «pendiente» en memoria y al guardar borraba la marca del préstamo. Con `solo_si_libre`: si
    ya las está trabajando, no corta a nadie."""
    return avisar_a_la_tanda({tid: {"accion": "soltar", "donde": "Cloudroom", "medio": medio, "solo_si_libre": True}
                              for tid, medio in (prestamos or {}).items()}, **kw)


def reabrir_en_la_tanda(ids, motivo, **kw):
    """(SUP1219J) «Estas vuelven»: sin esta orden la Mac, que las soltó, no las retomaría hasta la tanda siguiente."""
    return avisar_a_la_tanda({str(tid): {"accion": "reabrir", "motivo": motivo} for tid in ids or ()}, **kw)


def _reutilizar_hilos_existentes(cli, registro, ahora, res):
    """PURA: busca hilos de nube terminados o en error y los prepara para reutilización.
    Devuelve True si hay hilos reutilizables, False si no.
    Actualiza `res` con los hilos disponibles y sus modelos."""
    if not cli:
        return False
    try:
        import subprocess
        p = subprocess.run([cli, "thread", "list", "--json", "--include-archived"],
                           capture_output=True, text=True, timeout=30)
        if p.returncode != 0:
            return False
        import json
        datos = json.loads(p.stdout or "null")
        hilos = hilos_por_id(datos)
        reutilizables = []
        for hilo_id, hilo in hilos.items():
            if estado_hilo(hilo) == "terminado":
                reutilizables.append({"hilo": hilo_id, "modelo": hilo.get("model"), "harness": hilo.get("provider")})
        if reutilizables:
            res["hilos_reutilizables"] = reutilizables
            return True
    except Exception:  # noqa: BLE001
        pass
    return False


def _es_lectura(orden):
    """PURA (CLR1205C): ¿la orden de room-cli solo lee? Solo esas se repiten: un `spawn` o un `tell` que tardó pudo llegar."""
    cuerpo = [str(x) for x in orden[1:4]]
    return cuerpo[1:2] in (["status"], ["list"], ["usage"]) or (cuerpo[:1] == ["cloud"] and cuerpo[2:] == ["list"])


def _json_cli(run, orden, timeout=30, maximo=200):
    """(JSON, error) de una orden de room-cli; nunca lanza. (CLR1205C) Si una LECTURA se pasa de tiempo (la Mac cargada)
    se repite una vez con el doble de plazo. `maximo` recorta el error (0 = el mensaje
    COMPLETO del CLI: el 400 de la nube se guarda entero en el estado, no en 200 caracteres)."""
    try:
        try:
            p = run(orden, cwd=traer_nube.RAIZ, capture_output=True, text=True, timeout=timeout)
        except subprocess.TimeoutExpired:
            if not _es_lectura(orden):
                raise
            p = run(orden, cwd=traer_nube.RAIZ, capture_output=True, text=True, timeout=timeout * 2)
        if p.returncode:
            error = ((p.stderr or p.stdout or "").strip().splitlines() or ["salió con %s" % p.returncode])[-1]
            return None, error[:maximo] if maximo else error
        return json.loads(p.stdout or "null"), ""
    except (OSError, subprocess.SubprocessError, ValueError) as e:
        return None, type(e).__name__


def _log_hilo(run, cli, hilo):
    """El último turno del log del hilo (formato «minimal»); "" si no se pudo leer."""
    try:
        p = run([cli, "thread", "log", str(hilo), "--limit", "1"], cwd=traer_nube.RAIZ, capture_output=True,
                text=True, timeout=60)
        return (p.stdout or "")[-6000:] if not p.returncode else ""
    except (OSError, subprocess.SubprocessError):
        return ""


def _reanudar(run, cli, fila, plan, mensaje):
    """(ok, error): escribe al hilo. Al cambiar de modelo la nube contesta 409 «model just changed»: el
    modelo ya cambió y el mensaje se manda otra vez, sin `--model`."""
    cambio = plan[1] if plan[1] != fila.get("modelo") else ""
    datos, err = _json_cli(run, orden_tell(cli, fila["hilo"], mensaje, cambio), timeout=90)
    if datos is None and cambio and re.search(r"409|model just changed", err or "", re.I):
        datos, err = _json_cli(run, orden_tell(cli, fila["hilo"], mensaje), timeout=90)
    return datos is not None, err


def proyecto_del_repo(proyectos, raiz):
    """PURA: id del proyecto de Cloudroom cuya fuente local es `raiz` («--project» es obligatorio en
    `thread spawn`; sin él cada lanzamiento fallaba: medido el 2026-10-24). "" si no hay ninguno.
    Vale para las máquinas PROPIAS; `--machine cloud` pide `proyecto_de_nube` (CLR1201N)."""
    lista = proyectos if isinstance(proyectos, list) else (proyectos or {}).get("projects", []) if isinstance(proyectos, dict) else []
    destino = os.path.realpath(raiz)
    for p in lista:
        if not isinstance(p, dict):
            continue
        for fuente in p.get("sources") or []:
            if isinstance(fuente, dict) and fuente.get("path") and os.path.realpath(str(fuente["path"])) == destino:
                return str(p.get("id") or "")
    return ""


#: (CLR1201N) La nube solo abre hilos en un proyecto cuya fuente es una carpeta en la nube. Medido el 01-12 (room-cli
#: v180): con el proyecto local de la Mac cada `thread spawn` moría con «HTTP 400: Cloud supports new … threads in a
#: cloud folder. Forks, scheduling and native machine targets are not supported.»
FALTA_PROYECTO_NUBE = "falta un proyecto de nube: créalo en Cloudroom desde el repo %s"
RECHAZO_PROYECTO = re.compile(r"threads in a cloud folder|native machine targets", re.I)
#: Campos (sin «_» ni «-», en minúsculas) con los que un proyecto o su fuente dicen dónde viven.
_CAMPOS_SITIO = frozenset({"type", "kind", "sourcetype", "location", "machine", "host", "hostid", "environmenthostid",
                           "environmentproviderid", "provider", "providerid", "target", "cloud", "iscloud"})


def _en_la_nube(d):
    """PURA: True/False si los campos de `d` dicen que vive (o no) en la nube; None si no lo dicen."""
    dicho = None
    for k, v in d.items():
        if re.sub(r"[_-]", "", str(k)).lower() not in _CAMPOS_SITIO or v in (None, ""):
            continue
        if v is True or (isinstance(v, str) and re.search(r"cloud(?!room)", v, re.I)):
            return True
        if v is False or (isinstance(v, str) and re.search(r"local|native|ssh|^host_|project-checkout", v, re.I)):
            dicho = False
    return dicho


def _fuentes(p):
    datos = p.get("data") if isinstance(p.get("data"), dict) else {}
    fuentes = p.get("sources") or datos.get("sources") or []
    return [f if isinstance(f, dict) else {"path": f} for f in fuentes if isinstance(f, (dict, str))] if isinstance(fuentes, list) else []


def es_proyecto_de_nube(p):
    """PURA (CLR1201N): ¿el proyecto tiene por fuente una carpeta en la nube? Mandan los campos que lo dicen (de la fuente
    y, si calla, del proyecto); sin ellos, solo una dirección remota (`https://`, `s3://`, `git@…`). Una ruta de disco
    sin más es la carpeta local de una máquina: ante la duda, no es de nube."""
    if not isinstance(p, dict):
        return False
    del_proyecto = _en_la_nube(p)
    fuentes = _fuentes(p)
    for f in fuentes:
        dicho = _en_la_nube(f)
        dicho = del_proyecto if dicho is None else dicho
        if dicho is None:
            sitio = str(f.get("path") or f.get("url") or f.get("repo") or "").strip()
            dicho = bool(re.match(r"(?!file:)[a-z][a-z0-9+.-]*://|git@", sitio, re.I))
        if dicho:
            return True
    return bool(del_proyecto) and not fuentes


def proyecto_de_nube(proyectos, repo=None):
    """PURA (CLR1201N): id del proyecto de NUBE para `--machine cloud`. Primero el que nombra nuestro repo; si ninguno lo
    nombra, el único de nube que haya (con varios no se adivina: el encargo iría a otro código). "" si la lista no
    trae ninguno que sirva; None si `proyectos` no es una lista de proyectos (no se sabe)."""
    lista = proyectos.get("projects") if isinstance(proyectos, dict) else proyectos
    if not isinstance(lista, list):
        return None
    completo = _norma_repo(repo or repo_nube())
    corto = completo.rsplit("/", 1)[-1]
    sin_decirlo = []
    for p in lista:
        if not es_proyecto_de_nube(p) or not p.get("id"):
            continue
        dichos = repos_de(p)[0] + [_norma_repo(f.get("path")) for f in _fuentes(p)]
        if any(d.rsplit("/", 1)[-1] == corto for d in dichos):
            return str(p["id"])
        if not any(re.match(r"[\w.-]+/[\w.-]+$", d) for d in dichos):  # «dueño/otro-repo»: es de otro código
            sin_decirlo.append(str(p["id"]))
    return sin_decirlo[0] if len(sin_decirlo) == 1 else ""


def proyectos_para(run, cli):
    """(CLR1201N) (proyecto local, proyecto de nube, motivo) de esta pasada. `STARSEED_CLOUDROOM_PROYECTO` manda en los
    dos. Con motivo no se abren hilos nuevos de nube: la lista no trae ninguno de nube o el CLI falló al darla (su
    mensaje, entero). Una respuesta vacía o con otra forma es una duda y, como en `repo_de_la_nube_ok`, no bloquea."""
    fijado = os.environ.get("STARSEED_CLOUDROOM_PROYECTO", "").strip()
    if fijado:
        return fijado, fijado, ""
    lista, err = _json_cli(run, [cli, "project", "list", "--json"], maximo=0)
    if err:
        return "", "", "no pude leer los proyectos de Cloudroom (%s)" % err
    nube = proyecto_de_nube(lista)
    return proyecto_del_repo(lista, traer_nube.RAIZ), nube or "", FALTA_PROYECTO_NUBE % repo_nube() if nube == "" else ""


def _git(run, args, timeout=120, **kw):
    p = run(["git", *args], cwd=traer_nube.RAIZ, capture_output=True, text=True, timeout=timeout, **kw)
    if p.returncode:
        raise RuntimeError("git %s: %s" % (args[0], (p.stderr or p.stdout or "?").strip()[-300:]))
    return (p.stdout or "").strip()


def motivo_cero(ids, tareas, progreso, registro, ahora, res, r):
    """PURA (AG4): el motivo de «0 lanzadas». Si el reparto dejó fuera tareas, dice POR CADA UNA cuál de las razones
    fue (privada · espera a X · ya lanzada · …) para que el medidor lo enseñe; si no, lo que de verdad pasó."""
    if not ids:
        return "0 lanzadas: no hay tareas cedibles para la nube"
    fuera = descartes(ids, tareas, progreso, registro, ahora)
    if fuera and len(fuera) >= len(set(str(i) for i in ids)):
        return "0 lanzadas: ninguna de las %d cedible(s) cabe (%s)" % (len(fuera), texto_descartes(fuera))
    if res.get("errores"):
        return "0 lanzadas: Cloudroom no abrió ningún hilo (%s)" % str(res["errores"][0])[:160]
    if fuera:
        return "0 lanzadas: %d de %d cedible(s) no caben (%s) y no hay hueco para el resto (%s)" % (
            len(fuera), len(set(str(i) for i in ids)), texto_descartes(fuera, 3), (r or {}).get("motivo") or "sin hueco")
    return "0 lanzadas: hay %d cedible(s) que caben pero no hay hueco ahora (%s)" % (
        len(set(str(i) for i in ids)), (r or {}).get("motivo") or "sin cupo")


def repo_de_la_nube_ok(run, cli, estado, uso, ahora, persistir=False, repo=None):
    """(AG4) Antes del PRIMER lanzamiento del día: ¿el proyecto de la nube tiene vinculado el repo? Mira primero lo que
    ya dice `cloud status` (la lista `repos`) y si no, `cloud repo list --json`; no cambia ningún ajuste de
    Cloudroom (nunca `repo add`). (True, "") si está o si no se pudo saber (no se bloquea por la duda);
    (False, motivo) si se sabe que falta: entonces no se abren hilos de nube nuevos y se dice."""
    repo = repo or repo_nube()
    hoy = time.strftime("%Y-%m-%d", time.localtime(ahora))
    if (uso or {}).get("repo_nube_ok") == hoy:
        return True, ""
    vinculado = repo_vinculado(estado, repo)
    if vinculado is None:
        datos, _e = _json_cli(run, [cli, "cloud", "repo", "list", "--json"], timeout=45)
        vinculado = repo_vinculado(datos, repo) if datos is not None else None
    if vinculado is False:
        return False, ("el proyecto de la nube no tiene vinculado el repo %s: vincúlalo en Cloudroom "
                       "(`room-cli cloud repo add %s`) y no se abren hilos de nube hasta entonces" % (repo, repo))
    if vinculado and persistir:
        import medio_cloudroom as MCR
        u = MCR.leer_uso()
        u["repo_nube_ok"] = hoy
        MCR.guardar_uso(u)
    return True, ""


def lanzar(ids, seco=False, priorizar=False, medio=None, ahora=None, run=subprocess.run, cli=None, maquina=None, uso=None):
    """Abre hilos de la nube (o en una máquina persistente conectada si el cupo mensual de nube es 0 o se
    indica `maquina`) para las tareas de `ids` que caben, cada una con su modelo de la rueda (`cloudroom_modelos`)."""
    ahora = time.time() if ahora is None else ahora
    res = {"lanzadas": [], "quedan": None, "hoy": 0, "motivo": "", "errores": [], "modelos": {}}
    if medio is None or cli is None:
        import medio_cloudroom

        # (DIR1129F) Una orden directa de lanzar SÍ es trabajo que darle: aquí la sonda puede abrir la app.
        medio = medio_cloudroom.sondear(run=run, hay_trabajo=bool(ids) and not seco) if medio is None else medio
        cli = medio_cloudroom.cli_path() if cli is None else cli
    res["motivo"] = motivo_medio(medio)
    if res["motivo"]:
        return res
    registro = leer_registro()
    maqs_cache = []

    def _maqs():
        if not maqs_cache:
            maqs_cache.append(_json_cli(run, [cli, "machine", "list", "--json"])[0])
        return maqs_cache[0]

    # (CLR1214A) La pausa del medio (dos hilos seguidos sin repo) es de la NUBE: las máquinas propias (A1, Maggabox)
    # tienen su propio checkout y no gastan créditos, así que siguen trabajando. Antes la pausa lo paraba todo.
    pausa = pausa_por_medio(registro, ahora)
    nube_bloqueada = bool(pausa)
    if pausa:
        if not maquinas_conectadas(_maqs(), permitir_mac=False):
            res["motivo"] = pausa
            return res
        res["pausa_nube"] = pausa
    nombres = nombres_nube(run, cli)  # (CLR1201H) una sola lectura: qué claves tiene la nube
    declarados = pi_disponibles(run, cli, nombres)
    estado, err = _json_cli(run, [cli, "cloud", "status", "--json"])
    evaluado = CM.evaluar_modelos(estado, *leer_fuentes(), ahora, declarados=declarados, nombres=nombres)
    candidatos = evaluado["candidatos"]
    fijo = CM.modelo_fijado(estado, os.environ.get("STARSEED_CLOUDROOM_MODELO", ""))
    fijo = (fijo[0], fijo[1], "fijado por STARSEED_CLOUDROOM_MODELO") if fijo else None
    if not candidatos and not fijo:
        # (CLR1214A) Sin modelos de nube sí hay trabajo posible en las máquinas propias: no se aborta.
        if not maquinas_conectadas(_maqs(), permitir_mac=False):
            descartes = CM.texto_descartes(evaluado["descartes"])
            res["motivo"] = ("sin modelos en la nube que quepan ahora (%s)" % descartes if descartes else
                             "sin modelos en la nube para esta cuenta (%s)" % (err or "conecta un agente en la app"))
            return res
        nube_bloqueada = True
        res["sin_modelos_nube"] = True
    pot = _potenciado()
    total, usados_cuenta, fuente_uso = uso_cuenta(estado, ahora, run, cli)
    r = ritmo(registro, ahora, total, usados_cuenta, fuente_uso, potenciado=pot)
    res.update(quedan=r["quedan"], hoy=r["hoy"])
    if frena_el_ritmo(len(ids or ()), r):
        _preguntar(r)

    # ── decisión de máquina: nube por defecto, local para tareas pequeñas si cabe ────────────────
    maquina_elegida = "cloud"
    cupo_nube = r["hoy"]
    cupo_local = 0
    maquina_local = ""
    es_local = False
    # Condiciones para modo local (se evalúan solo si hay cupo de nube y máquinas disponibles)
    app_abierta = False
    gov_ok = False

    # Verificar máquinas locales conectadas (A1, Maggabox, Mac si registrada)
    maqs_raw = _maqs()
    # (CLR1217D) El CÓDIGO no va a las máquinas «solo sueños» (el A1): cada hilo de código hace su `npm ci` (2 GB por
    # worktree) y el 17-12 llenó el disco del A1 (96 de 96 GB), lo dejó sin memoria (OOM y reinicio) y tumbó su medio
    # del enjambre. Los sueños (solo lectura, sin dependencias) sí van.
    solo_suenos = maquinas_solo_suenos()
    descansan = {m: d for m in maquinas_conectadas(maqs_raw, permitir_mac=False) for d in [descanso_maquina(registro, m, ahora)] if d}
    if maquina and maquina != "cloud":
        descansan = {}  # (SUP1219K) quien pide una máquina por su nombre la quiere probar ya
    disponibles = [m for m in maquinas_conectadas(maqs_raw, permitir_mac=True) if m not in solo_suenos and m not in descansan]
    # (AG4) Sin hilos NUEVOS de nube (cupo del día a 0, tope mensual de la cuenta o repo sin vincular) se
    # trabaja con lo que ya está abierto: hilos ociosos reutilizables y las máquinas PROPIAS (no la Mac, que
    # está en su tope). Antes: con `hoy == 0` todo iba a UNA máquina y sin ninguna no pasaba nada, y con
    # `hoy > 0` pero el tope mensual agotado cada `thread spawn` de la nube moría con HTTP 429.
    real = run is subprocess.run
    if uso is None:
        import medio_cloudroom as _MC
        uso = _MC.leer_uso()
    tope_mes = tope_mensual_vigente(uso, ahora)
    # (CLR1214A) Tope de créditos por día: cuántas tareas de NUBE caben hoy (None = no se sabe, sin freno).
    plan_cred, cred = CD.leer_plan(run=run, cli=cli, uso=uso, ahora=ahora)
    gastable = [plan_cred["tareas_hoy"] if plan_cred["ok"] else None]
    lanzadas_cred = [0]
    if plan_cred["ok"]:
        res["creditos"] = plan_cred["motivo"]
        if real and not seco:
            import medio_cloudroom as _MCC
            _u = _MCC.leer_uso()
            _u2 = CD.marcar_dia(_u, cred["usado"], ahora)
            if _u2 != _u:
                _MCC.guardar_uso(_u2)

    def _gasta(n):
        lanzadas_cred[0] += n
        if gastable[0] is not None:
            gastable[0] = max(0, gastable[0] - n)

    repo_ok, repo_motivo = True, ""
    if r["hoy"] > 0 and not tope_mes and not nube_bloqueada and not (maquina and maquina != "cloud"):
        repo_ok, repo_motivo = repo_de_la_nube_ok(run, cli, estado, uso, ahora, persistir=real and not seco)
    # (CLR1201N) Sin un proyecto de NUBE no se abre ningún hilo nuevo allí (HTTP 400 seguro); lo demás sigue.
    proyecto, proyecto_nube, falta_proyecto = proyectos_para(run, cli)
    if r["hoy"] <= 0 or tope_mes or nube_bloqueada or (maquina and maquina != "cloud"):
        falta_proyecto = ""  # de todos modos no se iba a abrir un hilo nuevo de nube: manda ese otro motivo
    if falta_proyecto:
        res["proyecto_nube"] = falta_proyecto
    sin_nube_nueva = r["hoy"] <= 0 or bool(tope_mes) or not repo_ok or nube_bloqueada or bool(falta_proyecto)
    if tope_mes:
        res["tope_mensual_hasta"] = tope_mes
    if repo_motivo:
        res["repo_nube"] = repo_motivo
    propias = [m for m in maquinas_conectadas(maqs_raw, permitir_mac=False) if m not in solo_suenos and m not in descansan]
    if descansan:
        res["descansan"] = descansan
    hilos_libres = []
    info_hilos = {}  # (CLR1214B) id → fila de `thread list`: de ahí sale el proveedor del hilo reutilizado
    if maquina and maquina != "cloud":
        # Máquina explícita pedida por el llamador
        maquina_elegida = maquina if (not disponibles or maquina in disponibles) else (disponibles[0] if disponibles else "cloud")
        es_local = maquina_elegida != "cloud"
    elif sin_nube_nueva:
        # (DIR1212Osobj) Con el repo SIN vincular, un hilo reutilizado volvería al mismo sandbox sin
        # repo (la causa raíz del 12-12: 13 hilos «olvidada»): no se reutilizan; solo máquinas propias.
        # `hilos_libres` ya nace antes del if/elif (línea superior): si `repo_ok` es False no se crea
        # aquí dentro, pero el `if not propias and not hilos_libres` de abajo y `_sin_hilos_nuevos`
        # lo leen fuera de la condición — sin esa inicialización sería UnboundLocalError (objeción
        # del revisor de DIR1212Os).
        if repo_ok and not nube_bloqueada:
            datos_hilos, _e = _json_cli(run, [cli, "thread", "list", "--json"], timeout=60, maximo=0)
            hilos_libres = hilos_reutilizables(datos_hilos, registro)
            info_hilos.update(hilos_por_id(datos_hilos))
            if hilos_libres:
                res["hilos_reutilizables"] = len(hilos_libres)
        if not propias and not hilos_libres and descansan:
            res["motivo"] = "; ".join(descansan.values())
            return res
        if not propias and not hilos_libres and falta_proyecto:
            res["motivo"] = "; ".join(x for x in (falta_proyecto, repo_motivo) if x)
            return res
        if not propias and not hilos_libres:
            res["motivo"] = (("sin hilos nuevos de nube (%s) y ni hilos ociosos ni máquinas propias conectadas"
                              % (repo_motivo or "tope mensual hasta %s" % tope_mes)) if (repo_motivo or tope_mes)
                             else r["motivo"])
            return res
    else:
        # Hay cupo nube: evaluar si algunas tareas prefieren local
        # Condiciones para modo local: app abierta, gobernador con hueco, guardia OK
        app_abierta = app_cloudroom_abierta(run)
        gov_ok, gov_motivo = mac_tiene_hueco_y_guardia_ok(ahora)
        if disponibles and app_abierta and gov_ok:
            cupo_local = hueco_maquina(disponibles[0], registro)
            if cupo_local > 0:
                maquina_local = disponibles[0]
                res["maquina_local"] = maquina_local
                res["cupo_local"] = cupo_local
                res["motivo_local"] = "disponible para tareas pequeñas"

    # Para máquinas explícitas o fallback sin cupo de nube, evaluar condiciones locales si hay máquinas
    if not es_local and disponibles and not sin_nube_nueva:
        if not app_abierta:
            app_abierta = app_cloudroom_abierta(run)
        if not gov_ok:
            gov_ok, _ = mac_tiene_hueco_y_guardia_ok(ahora)

    # ── seleccionar y lanzar: separar tareas locales y de nube ──────────────────────────────────
    tareas = {tid: t for tid, (_n, t) in traer_nube._colas_por_id().items()}
    with RN.CerrojoReparto():
        progreso = traer_nube._progreso()
        orden = por_prioridad(ids, tareas, progreso, ahora) if priorizar else ids
        # Dividir tareas:
        # - Si es_local=True (máquina explícita o fallback sin cupo nube): TODAS van a esa máquina local
        # - Si hay cupo nube y maquina_local: separar por tamaño/urgencia
        locales_ids, nube_ids = [], []
        if sin_nube_nueva and not es_local:
            # (AG4) Sin hilos nuevos de nube: primero hilos ociosos, luego máquinas propias (ver el despacho).
            nube_ids = [tid for tid in orden if isinstance(tareas.get(tid), dict)]
        elif es_local:
            # Máquina local explícita o fallback: todas las tareas van allí
            locales_ids = [tid for tid in orden if isinstance(tareas.get(tid), dict)]
            nube_ids = []
        else:
            # Hay cupo nube: evaluar tareas pequeñas para local
            for tid in orden:
                t = tareas.get(tid)
                if not isinstance(t, dict):
                    continue
                if (maquina_local and cupo_local > 0 and es_tarea_pequena(t)
                        and not tarea_sobrevive_apagado(t) and app_abierta and gov_ok):
                    locales_ids.append(tid)
                else:
                    nube_ids.append(tid)

    # Preparar variables para el lanzamiento (fuera del cerrojo)
    try:
        base = _git(run, ["rev-parse", "--verify", "-q", "origin/main^{commit}"])
    except (OSError, subprocess.SubprocessError, RuntimeError):
        base = ""
    fecha = time.strftime("%Y%m%d", time.localtime(ahora))
    rechazados = set()

    res["lanzadas"] = []
    res["modelos"] = {}
    res["errores"] = [falta_proyecto] if falta_proyecto else []  # sale en la línea del medio aunque se use otra máquina

    destino = {}  # tid -> "nube" | "local" | "reuso": por dónde salió cada tarea lanzada

    def _reusar(t, intentos, hilos, plan_t):
        """(AG4) Reutiliza un hilo ocioso para la tarea `t`: `thread update` (modelo) + `vm run` (solo Pi) +
        `thread tell` (el encargo). No gasta un hilo nuevo del ciclo. (hilo, (harness, modelo)) o ("", None)."""
        import medio_cloudroom as MCR
        tid = str(t["id"])
        for _ in range(2):  # un hilo roto no tumba la tarea: se prueba con otro
            if not hilos:
                break
            hilo = hilos.pop(0)
            hecho = reusar_modelo(run, cli, hilo, info_hilos.get(hilo), intentos, rechazados, res["errores"], tid)
            if not hecho:
                continue
            if hecho[0] == "pi" and hecho[1] in CM.pi_declarados():
                _json_cli(run, CM.orden_actualizar_models(hilo, CM.pi_declarados(), cli=cli), timeout=60, maximo=0)
            datos, err = _json_cli(run, orden_tell(cli, hilo, mensaje_reuso(t, fecha)), timeout=90, maximo=0)
            if datos is not None:
                return hilo, hecho
            res["errores"].append("%s: no pude escribir al hilo %s (%s)" % (tid, hilo, err or "sin respuesta"))
        return "", None

    # Función auxiliar para lanzar un grupo de tareas
    def _lanzar_grupo(ids_grupo, maquina_grupo, es_local_grupo, cupo_grupo, etiqueta_medio, reuso=None):
        if not ids_grupo or not maquina_grupo or cupo_grupo <= 0:
            return None
        if not es_local_grupo and gastable[0] is not None:
            cupo_grupo = min(cupo_grupo, gastable[0])
            if cupo_grupo <= 0:
                return "0 lanzadas: tope de créditos de hoy (%s)" % plan_cred["motivo"]
        with RN.CerrojoReparto():
            progreso = traer_nube._progreso()
            elegidas = seleccionar(ids_grupo, tareas, progreso, registro, ahora, cupo_grupo)
            if not elegidas:
                return None
            if es_local_grupo:
                # (CLR1214A) Una máquina propia solo tiene su proveedor local (acp-opencode), no el catálogo de la nube.
                # (CLR1217A) Con una rueda de modelos gratis de opencode, sin los enfriados por cupo.
                frios = leer_enfriados()
                ordenes = [modelos_maquina(t["id"], enfriados=frios, ahora=ahora) for t in elegidas]
            else:
                ordenes = CM.orden_por_tarea(len(elegidas), candidatos, CM.inicio_rueda(candidatos, registro), fijo)
                ordenes = CM.repartir_por_tope(ordenes, CM.vivos_por_proveedor(abiertos(registro)), CM.simultaneos_declarados())
            pares = [(t, o) for t, o in zip(elegidas, ordenes) if o]
            if not pares:
                # Proveedores en su tope: devolver motivo
                vivos_prov = CM.vivos_por_proveedor(abiertos(registro))
                topes = CM.simultaneos_declarados()
                for prov, count in vivos_prov.items():
                    if count >= topes.get(prov, CM.SIMULTANEOS_DEFECTO):
                        return ("0 lanzadas: los proveedores gratuitos están en su tope de hilos a la vez (%s) y "
                                "no queda otro modelo" % ", ".join("%s %d" % x for x in sorted(vivos_prov.items())))
                return "0 lanzadas: sin candidatos con capacidad"
            elegidas, ordenes = [t for t, _ in pares], [o for _, o in pares]
            if reuso is not None:
                elegidas, ordenes = elegidas[:len(reuso)], ordenes[:len(reuso)]  # un hilo ocioso por tarea
            plan = {str(t["id"]): o[0] for t, o in zip(elegidas, ordenes)}
            res["modelos"].update({tid: "%s/%s" % (c[0], c[1] or "predeterminado") for tid, c in plan.items()})
            if seco:
                if not es_local_grupo:
                    _gasta(len(plan))
                res["lanzadas"].extend(list(plan))
                for tid in plan:
                    destino[tid] = "reuso" if reuso is not None else ("local" if es_local_grupo else "nube")
                return None
            traer_nube._actualizar_progreso({tid: marca(c[1] or "predeterminado", ahora, c[0], maquina=maquina_grupo if es_local_grupo else "")
                                              for tid, c in plan.items()})

        # Lanzar realmente (fuera del cerrojo)
        for t, intentos in zip(elegidas, ordenes):
            tid = str(t["id"])
            if res.get("tope_mensual_detectado") and reuso is None and not es_local_grupo:
                # (AG4) Tope mensual agotado hace un momento: esta ya no abre hilo nuevo; vuelve y sale por reuso/propias.
                _devolver({tid: {"estado": "pendiente", "medio": "", "nota": "tope mensual de hilos nuevos de la nube"}})
                res["modelos"].pop(tid, None)
                continue
            n = sum(1 for x in _filas(registro) if str(x["tarea"]) == tid) + 1
            texto = brief(t, fecha)
            probar = [c for c in intentos if (c[0], c[1]) not in rechazados][:CM.MAX_MODELOS_POR_TAREA]
            datos, err, hilo, usado, fallidos = None, "" if probar else "la nube rechazó todos los modelos probados", "", None, []
            if reuso is not None:
                hilo, usado = _reusar(t, intentos, reuso, plan[tid])
                if not hilo:
                    _devolver({tid: {"estado": "pendiente", "medio": "", "nota": "Cloudroom no pudo reutilizar un hilo ocioso"}})
                    res["modelos"].pop(tid, None)
                    continue
                probar = []
                datos = {}
            for k, (h, m, _por) in enumerate(probar):
                peticion = id_peticion(tid, n, k)
                datos, err = _json_cli(run, orden_spawn(cli, t, texto, h, m, peticion,
                                                        proyecto if es_local_grupo else proyecto_nube, maquina=maquina_grupo),
                                       timeout=180, maximo=0)
                hilo = id_hilo(datos)
                if hilo:
                    usado = (h, m)
                    break
                if TOPE_MENSUAL_429.search(err or "") and not es_local_grupo:
                    # (AG4) El tope mensual de hilos nuevos se agotó: se anota y no se insiste con la nube.
                    # (CLR1205C) También si el mensaje no trae fecha: sin apuntarla, cada pasada volvía a chocar.
                    import medio_cloudroom as MCR
                    res["tope_mensual_detectado"] = MCR.anotar_tope({}, err, ahora)["tope_mensual_hasta"]
                    if real and not seco:
                        MCR.guardar_uso(MCR.anotar_tope(MCR.leer_uso(), err, ahora))
                    break
                if RECHAZO_PROYECTO.search(err or "") or not CM.fallo_de_modelo(err):  # el proyecto no lo arregla otro modelo
                    break
                rechazados.add((h, m))
                fallidos.append("%s/%s" % (h, m))
            if not hilo:
                probados = " (probados: %s)" % ", ".join(fallidos) if fallidos else ""
                _devolver({tid: {"estado": "pendiente", "medio": "", "nota": "Cloudroom no abrió el hilo: %s%s" % (err or "sin id", probados)}})
                res["errores"].append("%s: %s%s" % (tid, err or "spawn sin id de hilo", probados))
                res["modelos"].pop(tid, None)
                continue
            # usado está garantizado no-None aquí porque hilo es truthy
            assert usado is not None
            harness, modelo = usado
            if usado != tuple(plan[tid][:2]):
                _devolver({tid: {"nota": marca(modelo, ahora, harness, maquina=maquina_grupo if es_local_grupo else "")["nota"]}})
            res["modelos"][tid] = "%s/%s" % (usado[0], usado[1] or "predeterminado")
            fila = {"tarea": tid, "hilo": hilo, "entorno": entorno_de(datos), "t": ahora, "rama_pedida": rama_pedida(tid, fecha),
                    "base": base, "harness": harness, "modelo": modelo, "titulo": t.get("titulo") or "", "ola": t.get("ola") or fecha}
            if es_local_grupo:
                fila["medio"] = MEDIO_LOCAL
                fila["maquina"] = maquina_grupo
                fila["gasto"] = 0
            elif reuso is not None:
                fila["gasto"] = 0  # no abre un hilo nuevo: no cuenta contra el ciclo
                fila["reusado"] = True
            else:
                fila["gasto"] = 1  # hilo nuevo de nube: gasta 1 del ciclo mensual
            if fallidos:
                fila["modelos_rechazados"] = fallidos
            _registrar(lambda reg, fila=fila: reg.append(fila))
            registro.append(fila)  # (AG4) lo que ya lleva un hilo no se reparte otra vez en la misma pasada
            if run is subprocess.run:
                soltar_de_la_tanda({tid: fila.get("medio") or MEDIO})  # (SUP1219J) la Mac deja de tenerla por suya
            try:
                import enrutador_directores as _ENR  # noqa: PLC0415
                if run is subprocess.run:
                    _ENR.anunciar_cambio_ruta(
                        "cloudroom",
                        maquina_grupo if es_local_grupo else "cloudroom-nube",
                        f"{harness}/{modelo}",
                        256_000,
                        f"asignado a tarea {tid} ({etiqueta_medio})",
                    )
            except Exception:
                pass
            res["lanzadas"].append(tid)
            destino[tid] = "reuso" if reuso is not None else ("local" if es_local_grupo else "nube")
            if not es_local_grupo:
                _gasta(1)

    def _sin_hilos_nuevos(pendientes, motivo_previo=None):
        """(AG4) Sin hilos nuevos de nube: 1.º los hilos ociosos reutilizables (`thread update` + `thread tell`),
        2.º las máquinas propias (starseed-a1, starseed-maggabox…) con hilos locales sin gasto. Nunca la Mac."""
        motivo = motivo_previo
        if hilos_libres and pendientes:
            vivos_nube = sum(1 for x in abiertos(registro) if x.get("medio") != MEDIO_LOCAL)
            motivo = _lanzar_grupo(pendientes, "cloud", False, max(0, MAX_VIVOS - vivos_nube),
                                   "hilo reutilizado, sin gasto", reuso=hilos_libres) or motivo
        for nombre in propias:
            pendientes = [t for t in pendientes if t not in res["lanzadas"]]
            motivo = _lanzar_grupo(pendientes, nombre, True, hueco_maquina(nombre, registro), "sin gasto nube") or motivo
        return motivo

    # Determinar cupo y máquina para cada grupo
    motivo_grupo = None
    if es_local:
        # Máquina local pedida por el llamador: todas las tareas van a maquina_elegida
        cupo_local_grupo = hueco_maquina(maquina_elegida, registro)
        motivo_grupo = _lanzar_grupo(locales_ids, maquina_elegida, True, cupo_local_grupo, "sin gasto nube")
        for tid in res["lanzadas"]:
            destino.setdefault(tid, "local")
    elif sin_nube_nueva:
        motivo_grupo = _sin_hilos_nuevos(list(nube_ids))
    else:
        # Modo mixto: locales en maquina_local, nube en cloud
        if maquina_local and cupo_local > 0:
            motivo_grupo = _lanzar_grupo(locales_ids, maquina_local, True, cupo_local, "sin gasto nube")
        # Lanzar tareas de nube con el cupo restante
        cupo_nube_restante = max(0, cupo_nube - len([x for x in res["lanzadas"] if x in nube_ids]))
        motivo_nube = _lanzar_grupo(nube_ids, "cloud", False, cupo_nube_restante, "cuota nube")
        if motivo_nube and not motivo_grupo:
            motivo_grupo = motivo_nube
        if res.get("tope_mensual_detectado"):
            # El 429 mensual llegó con la nube: lo que falta sale por hilos ociosos y máquinas propias.
            # (DIR1212Osobj) Ni reabrir la duda del repo tras el 429 con la causa ya conocida sin repo.
            if repo_ok:
                datos_hilos, _e = _json_cli(run, [cli, "thread", "list", "--json"], timeout=60, maximo=0)
                hilos_libres[:] = hilos_reutilizables(datos_hilos, registro)
                info_hilos.update(hilos_por_id(datos_hilos))
            resto = [t for t in nube_ids if t not in res["lanzadas"]]
            motivo_grupo = _sin_hilos_nuevos(resto, motivo_grupo)

    # Aplicar motivo de proveedor si hay error de capacidad (tiene prioridad sobre mensaje genérico)
    if motivo_grupo and not res["motivo"]:
        res["motivo"] = motivo_grupo

    if not res["lanzadas"]:
        # Si ya hay motivo de proveedor, no sobrescribir
        if not res["motivo"] or not (res["motivo"].startswith("0 lanzadas: los proveedores")
                                     or res["motivo"].startswith("0 lanzadas: tope de créditos")):
            res["motivo"] = motivo_cero(ids, tareas, traer_nube._progreso(), registro, ahora, res, r)
        return res

    if seco:
        # Formato compatible con tests existentes: "en seco · A→modelo, B→modelo"
        if res["modelos"]:
            res["motivo"] = "en seco · %s" % ", ".join("%s→%s" % x for x in res["modelos"].items())
        else:
            res["motivo"] = "en seco (sin lanzamientos)"
        return res

    if lanzadas_cred[0] and real:
        import medio_cloudroom as _MCD
        _MCD.guardar_uso(CD.anotar_lanzados(_MCD.leer_uso(), lanzadas_cred[0], ahora))

    # Actualizar cupo restante de nube en el resultado
    if res["lanzadas"]:
        # Contar cuántas lanzadas fueron a nube NUEVA (los hilos reutilizados no gastan ciclo) y cuántas a máquinas propias
        nube_lanzadas = [tid for tid in res["lanzadas"] if destino.get(tid) == "nube"]
        local_lanzadas = [tid for tid in res["lanzadas"] if destino.get(tid) == "local"]
        reuso_lanzadas = [tid for tid in res["lanzadas"] if destino.get(tid) == "reuso"]
        res["quedan"] = max(0, r["quedan"] - len(nube_lanzadas))
        if reuso_lanzadas:
            res["reutilizadas"] = reuso_lanzadas
        # Para compatibilidad: maquina = local si hubo lanzadas locales, sino cloud
        if local_lanzadas:
            filas_locales = [x for x in registro if str(x.get("tarea")) in local_lanzadas and x.get("maquina")]
            res["maquina"] = (filas_locales[0]["maquina"] if filas_locales
                              else (maquina_elegida if es_local else (maquina_local or "cloud")))
            res["medio"] = MEDIO_LOCAL
        elif nube_lanzadas or reuso_lanzadas:
            res["maquina"] = "cloud"
            res["medio"] = MEDIO
    return res


def subir_parche(parche, base, rama, mensaje, run=subprocess.run):
    """Commit = árbol de `base` + `parche` en un índice temporal (no toca ninguna carpeta ni el índice
    de nadie) y push a `rama`, la que `traer_nube` ya sabe traer por sus puertas. Devuelve el sha."""
    carpeta = tempfile.mkdtemp(prefix="cloudroom-indice-")
    env = dict(os.environ, GIT_INDEX_FILE=os.path.join(carpeta, "index"))
    try:
        _git(run, ["read-tree", base], env=env)
        _git(run, ["apply", "--cached", "--whitespace=nowarn"], env=env, input=parche)
        sha = _git(run, ["commit-tree", _git(run, ["write-tree"], env=env), "-p", base, "-m", mensaje], env=env)
        _git(run, ["push", "-q", "origin", "%s:refs/heads/%s" % (sha, rama)], timeout=300)
        return sha
    finally:
        shutil.rmtree(carpeta, ignore_errors=True)


def _diff_files(cli, entorno, run):
    """Llama a `room-cli environment diff-files <entorno> --target all --merge-base-branch main --json`.
    Devuelve (lista_de_paths, error) donde lista_de_paths es [] si no hay cambios o error."""
    try:
        p = run([cli, "environment", "diff-files", str(entorno),
                 "--target", "all", "--merge-base-branch", "main", "--json"],
                cwd=traer_nube.RAIZ, capture_output=True, text=True, timeout=120)
        if p.returncode:
            return [], "diff-files: %s" % (p.stderr or "falló").strip()[-200:]
        texto = p.stdout or ""
        if not texto.strip():
            return [], "diff-files: salida vacía"
        try:
            datos = json.loads(texto)
        except ValueError:
            return [], "diff-files: salida no es JSON válido"
        if not isinstance(datos, dict):
            return [], "diff-files: formato inesperado"
        files = datos.get("files", [])
        if not isinstance(files, list):
            return [], "diff-files: 'files' no es una lista"
        paths = [str(f.get("path") or "") for f in files if isinstance(f, dict) and f.get("path")]
        return paths, ""
    except (OSError, subprocess.SubprocessError, RuntimeError) as e:
        return [], str(e)[-200:] or type(e).__name__


def _diff_patch(cli, entorno, paths, run):
    """Llama a `room-cli environment diff-patch <entorno> --target all --path <path>...`.
    Devuelve (parche, error, unavailable_info) donde unavailable_info es dict si outcome=unavailable."""
    try:
        orden = [cli, "environment", "diff-patch", str(entorno), "--target", "all"]
        for path in paths:
            orden += ["--path", path]
        p = run(orden, cwd=traer_nube.RAIZ, capture_output=True, text=True, timeout=120)
        if p.returncode:
            return "", "diff-patch: %s" % (p.stderr or "falló").strip()[-200:], None
        texto = p.stdout or ""
        # Verificar si es respuesta "unavailable" (A1 linux-arm64)
        if texto.strip():
            try:
                datos = json.loads(texto)
                if isinstance(datos, dict) and datos.get("outcome") == "unavailable":
                    failure = datos.get("failure", {})
                    if isinstance(failure, dict) and failure.get("workspacePath"):
                        return "", "unavailable", {"workspacePath": failure["workspacePath"], "message": failure.get("message", "")}
            except ValueError:
                pass  # no es JSON, es el parche en texto
        parche = extraer_parche(texto)
        return parche, "", None
    except (OSError, subprocess.SubprocessError, RuntimeError) as e:
        return "", str(e)[-200:] or type(e).__name__, None


def _parche_ssh_fallback(workspace_path, run):
    """Fallback por SSH: git -C <workspacePath> diff main...HEAD + git diff HEAD.
    Devuelve (parche_combinado, error)."""
    try:
        # diff main...HEAD (cambios confirmados vs main)
        p1 = run(["git", "-C", workspace_path, "diff", "main...HEAD"],
                 capture_output=True, text=True, timeout=60)
        if p1.returncode:
            return "", "git diff main...HEAD: %s" % (p1.stderr or "falló").strip()[-200:]
        parche1 = p1.stdout or ""
        # diff HEAD (cambios no confirmados)
        p2 = run(["git", "-C", workspace_path, "diff", "HEAD"],
                 capture_output=True, text=True, timeout=60)
        if p2.returncode:
            return "", "git diff HEAD: %s" % (p2.stderr or "falló").strip()[-200:]
        parche2 = p2.stdout or ""
        # Combinar: primero los commits, luego los cambios sueltos
        combinado = ""
        if parche1.strip():
            combinado += parche1 if parche1.endswith("\n") else parche1 + "\n"
        if parche2.strip():
            combinado += parche2 if parche2.endswith("\n") else parche2 + "\n"
        return combinado, ""
    except (OSError, subprocess.SubprocessError, RuntimeError) as e:
        return "", str(e)[-200:] or type(e).__name__


def _parche(fila, hilo, cli, run):
    """(«subido», sha) | («vacio», "") | («error», motivo) del diff-patch de un hilo terminado.
    Nuevo flujo: diff-files → diff-patch con --target/--path → fallback SSH si unavailable."""
    entorno = entorno_de(hilo) or fila.get("entorno") or fila["hilo"]
    # 1. Obtener lista de archivos cambiados con diff-files
    paths, err = _diff_files(cli, entorno, run)
    if err:
        return "error", "diff-files: %s" % err
    if not paths:
        return "vacio", ""
    # 2. Obtener parche con diff-patch
    parche, err, unavailable = _diff_patch(cli, entorno, paths, run)
    if unavailable:
        # 3. Fallback SSH si unavailable con workspacePath
        ws_path = unavailable.get("workspacePath")
        if ws_path:
            parche, err = _parche_ssh_fallback(ws_path, run)
            if err:
                return "error", "ssh fallback: %s" % err
        else:
            return "error", "diff-patch unavailable sin workspacePath"
    elif err:
        return "error", err
    if not parche:
        return "vacio", ""
    mensaje = ("Ola %s · Cloudroom · %s: %s\n\nTraído del hilo %s con `environment diff-patch` (el agente no "
               "empujó su rama); entra por las puertas de traer_nube." % (sin_ola(fila.get("ola")) or "cloudroom",
               fila["tarea"], fila.get("titulo") or "", fila["hilo"]))
    return "subido", subir_parche(parche, fila.get("base") or "origin/main", fila["rama_pedida"], mensaje, run)


def traer_en_fondo():
    """La misma pasada de traer de la autocuración (A1 primero y luego `traer_nube`), en segundo plano."""
    import autocuracion_mando

    return autocuracion_mando._traer_en_fondo()


def seguir(aplicar=True, ahora=None, run=subprocess.run, traer=traer_en_fondo, cli=None, soltar=None, reabrir=None, uso=None):
    """Mira los hilos abiertos y, con `aplicar`, trae, sube el diff-patch, devuelve u olvida.
    Devuelve {"acciones": {tid: acción}, "errores": [...]}. `soltar` y `reabrir`: avisos a la tanda viva (por defecto,
    solo con el room-cli de verdad: las pruebas no escriben en el control del orquestador). `uso`: lo recordado de la
    cuenta (el tope mensual); por defecto se lee solo con el room-cli de verdad."""
    ahora = time.time() if ahora is None else ahora
    soltar = soltar or (soltar_de_la_tanda if run is subprocess.run else (lambda _p: []))
    reabrir = reabrir or (reabrir_en_la_tanda if run is subprocess.run else (lambda _ids, _motivo: []))
    registro, progreso = leer_registro(), traer_nube._progreso()
    filas, huer = abiertos(registro), huerfanas(progreso, registro, ahora)
    res = {"acciones": {}, "errores": [], "olvidadas": 0, "creditos_olvidados": 0}
    if not filas and not huer:
        return res
    if not progreso:
        # (SUP1219J) Sin progreso.json (a medio escribir, o corriendo desde un worktree) todo parecería «no prestado».
        res["errores"].append("no pude leer el progreso: no decido nada sobre los hilos esta vez")
        return res
    try:
        ramas = ramas_de(_git(run, ["ls-remote", "origin", "refs/heads/nube/cr-*"], timeout=120))
    except (OSError, subprocess.SubprocessError, RuntimeError) as e:
        ramas = None
        res["errores"].append("no pude leer las ramas del remoto (%s)" % type(e).__name__)
    if cli is None:
        import medio_cloudroom

        cli = medio_cloudroom.cli_path()
    datos, err = _json_cli(run, [cli, "thread", "list", "--json", "--include-archived", "--include-hidden"]) if cli else (None, "app sin instalar")
    hilos = hilos_por_id(datos) if datos is not None else None
    if hilos is None and filas:
        res["errores"].append("no pude listar los hilos (%s)" % err)
    if uso is None and run is subprocess.run:
        import medio_cloudroom as _MCU
        uso = _MCU.leer_uso()
    tope = tope_mensual_vigente(uso, ahora)
    acciones_raw = {str(f["tarea"]): decidir(f, ramas, hilos, progreso, ahora, gracia_sin_empezar_h=GRACIA_SIN_EMPEZAR_H,
                                             tope=tope) for f in filas}
    acciones = {tid: a for tid, (a, _) in acciones_raw.items()}
    causas = {tid: c for tid, (_, c) in acciones_raw.items()}
    # (CRM1024K) Los parados por un corte del proveedor o de su modelo se reanudan, no se pierden.
    cortes = {}
    for f in filas:
        tid = str(f["tarea"])
        if hilos is not None and cli and estado_hilo(hilos.get(str(f["hilo"]))) == "terminado" and \
                reanudable(acciones[tid], f, "cupo", ahora):
            corte = corte_de(_log_hilo(run, cli, f["hilo"]))
            if reanudable(acciones[tid], f, corte, ahora):
                cortes[tid], acciones[tid] = corte, "reanudar"
                causas[tid] = None
    for tid in huer:
        acciones.setdefault(tid, "devolver")
    res["acciones"] = acciones
    if not aplicar:
        return res
    # (SUP1219J) El hilo trabaja y la tarea aparece libre: se perdió la marca. Se vuelve a poner y se avisa a la tanda.
    sin_marca = [f for f in filas if acciones[str(f["tarea"])] == "esperar" and _libre(progreso, str(f["tarea"]))
                 and estado_hilo((hilos or {}).get(str(f["hilo"]))) == "trabajando"]
    if sin_marca:
        otra_vez = set(_represtar(sin_marca, ahora))
        soltar({str(f["tarea"]): f.get("medio") or MEDIO for f in sin_marca if str(f["tarea"]) in otra_vez})
        res["represtadas"] = sorted(otra_vez)
    cambios, finales = {}, {}
    if cortes:
        nombres = nombres_nube(run, cli)
        declarados = pi_disponibles(run, cli, nombres)
        estado, _err = _json_cli(run, [cli, "cloud", "status", "--json"])
        candidatos = CM.evaluar_modelos(estado, *leer_fuentes(), ahora, declarados=declarados,
                                        nombres=nombres)["candidatos"]
        ocupados = CM.vivos_por_proveedor([f for f in filas if estado_hilo((hilos or {}).get(str(f["hilo"]))) != "terminado"])
        topes = CM.simultaneos_declarados()
        for f in filas:
            tid = str(f["tarea"])
            if tid not in cortes:
                continue
            if f.get("medio") == MEDIO_LOCAL:
                # (CLR1217A) Máquina propia: su modelo se enfría y sigue con otro de la rueda de opencode.
                if cortes[tid] == "cupo":
                    enfriar(f.get("modelo"), ahora)
                plan = plan_reanudar_maquina(f, leer_enfriados(), ahora)
            else:
                plan = plan_reanudar(f, cortes[tid], candidatos, ocupados, topes, ahora,
                                     instante_hilo((hilos or {}).get(str(f["hilo"]))))
            nuevo = plan[1] if plan and plan[1] != f.get("modelo") else ""
            ok, err = _reanudar(run, cli, f, plan, mensaje_reanudar(f, cortes[tid], nuevo)) if plan else (False, "")
            if not ok:
                acciones[tid] = "esperar"  # sigue abierto: la próxima pasada lo vuelve a mirar
                if err:
                    res["errores"].append("%s: no pude reanudar el hilo (%s)" % (tid, err))
                continue
            prov = CM.proveedor_fila({"harness": plan[0], "modelo": plan[1]})
            if prov:
                ocupados[prov] = ocupados.get(prov, 0) + 1
            finales[tid] = {"reanudaciones": int(f.get("reanudaciones") or 0) + 1, "t_reanudado": ahora,
                            "intentos_parche": 0, "harness": plan[0], "modelo": plan[1]}
            if nuevo:
                finales[tid]["modelos_previos"] = list(f.get("modelos_previos") or []) + [f.get("modelo")]
                _devolver({tid: {"nota": marca(plan[1], ahora, plan[0])["nota"]}})
    for f in filas:
        tid = str(f["tarea"])
        nota_medio = ("devuelta de Cloudroom por fallo del MEDIO: el sandbox del hilo %s no tenía el repo "
                      "(no gasta la tarea)" % f["hilo"])
        if acciones[tid] == "parche":
            hilo = (hilos or {}).get(str(f["hilo"]))
            resultado, dato = _parche(f, hilo, cli, run)
            if resultado != "subido" and (sin_repo(texto_final(hilo)) or (resultado == "error" and sin_repo(dato))):
                acciones[tid], nota = FALLO_MEDIO, nota_medio  # sin parche que salvar: el medio, no la tarea
            elif resultado == "error":
                res["errores"].append("%s: %s" % (tid, dato))
                acciones[tid] = "esperar"
                finales[tid] = {"intentos_parche": int(f.get("intentos_parche") or 0) + 1}
                continue
            else:
                acciones[tid] = "parche" if resultado == "subido" else "devolver"
                nota = ("traída de Cloudroom por diff-patch (%s)" % f["rama_pedida"]) if resultado == "subido" else "el hilo de Cloudroom terminó sin cambios"
        elif acciones[tid] == FALLO_MEDIO:
            nota = nota_medio
        elif acciones[tid] == "traer":
            nota = "traída de Cloudroom: el hilo empujó %s" % f["rama_pedida"]
        elif acciones[tid] == "devolver" and causas.get(tid) == SIN_ARRANCAR:
            nota = "devuelta de Cloudroom: el hilo %s no llegó a arrancar (tope mensual hasta %s; no gasta la tarea)" % (f["hilo"], tope)
        elif acciones[tid] == "devolver":
            nota = "devuelta de Cloudroom: sin rama tras %d h (hilo %s)" % ((ahora - _t(f)) // 3600, f["hilo"])
        elif acciones[tid] == "olvidar":
            finales[tid] = {"final": "olvidada", "t_final": ahora, "final_motivo": causas.get(tid, ""), "gasto": 1, "tarea": tid}
            res["olvidadas"] += 1
            res["creditos_olvidados"] += 1
            continue
        else:
            # Verificar si la tarea está marcada como olvida en el registro (sin depender de decidir())
            fila_registro = next((x for x in _filas(registro) if str(x.get("tarea")) == tid), None)
            if fila_registro and fila_registro.get("final") == "olvidada" and fila_registro.get("gasto") == 1:
                causa = fila_registro.get("final_motivo", "")
                acciones[tid] = "olvidar"
                finales[tid] = {"final": "olvidada", "t_final": ahora, "final_motivo": causa, "gasto": 1, "tarea": tid}
                res["olvidadas"] += 1
                res["creditos_olvidados"] += 1
            else:
                continue
        cambios[tid] = {"estado": "pendiente", "medio": "", "nota": nota}
        finales[tid] = {"final": {"traer": "traida", "parche": "parche", FALLO_MEDIO: FALLO_MEDIO}.get(acciones[tid], "devuelta"),
                        "t_final": ahora}
        if causas.get(tid) == SIN_ARRANCAR:
            finales[tid].update(sin_arrancar=True, gasto=0)
    for tid in huer:
        cambios.setdefault(tid, {"estado": "pendiente", "medio": "", "nota": "devuelta: prestada a Cloudroom sin hilo en el registro"})
    if cambios:
        devueltas = [tid for tid in _devolver(cambios) if acciones.get(tid) in ("devolver", FALLO_MEDIO)]
        if devueltas:
            reabrir(devueltas, "Cloudroom la devolvió sin entregar")
    # (CRM1024K) Lo que se vio del hilo en esta pasada: lo lee el medidor «Agentes» de Genesis para no
    # pintar «escribiendo» un hilo parado (basta de ilusiones).
    for f in filas:
        tid = str(f["tarea"])
        if hilos is not None and "final" not in finales.get(tid, {}):
            visto = "trabajando" if acciones[tid] == "reanudar" else estado_hilo(hilos.get(str(f["hilo"])))
            finales.setdefault(tid, {})["visto"] = {"estado": visto, "t": ahora, "corte": cortes.get(tid, "") if visto == "terminado" else ""}
    if finales:
        abiertos_ids = {(str(f["tarea"]), str(f["hilo"])) for f in filas}

        def cerrar(reg):
            for x in reg:
                if isinstance(x, dict) and (str(x.get("tarea")), str(x.get("hilo"))) in abiertos_ids:
                    x.update(finales.get(str(x["tarea"]), {}))
        _registrar(cerrar)
    if any(a in ("traer", "parche") for a in acciones.values()) and traer:
        traer()
    return res


def main(argv):
    uso = "uso: cloudroom_lanzar.py lanzar --ids A,B [--maquina NOMBRE] [--seco] [--json] | seguir [--seco] [--json]"
    if argv[:1] == ["lanzar"]:
        ids = ids_argumento(argv[1:])
        if not ids:
            raise SystemExit(uso)
        maq = None
        if "--maquina" in argv:
            im = argv.index("--maquina")
            if im + 1 < len(argv) and not argv[im + 1].startswith("--"):
                maq = argv[im + 1]
        r = lanzar(ids, seco="--seco" in argv, maquina=maq)
        texto = ("lanzadas: %s · quedan %s del ciclo" % (", ".join("%s (%s)" % (t, r["modelos"].get(t, "?")) for t in r["lanzadas"]),
                                                         r["quedan"])
                 if r["lanzadas"] else r["motivo"]) + "".join("\n· " + e for e in r["errores"])
    elif argv[:1] == ["seguir"]:
        r = seguir(aplicar="--seco" not in argv)
        texto = "\n".join(["%-9s %s" % (a, t) for t, a in sorted(r["acciones"].items())] + ["· " + e for e in r["errores"]])
    else:
        raise SystemExit(uso)
    print(json.dumps(r, ensure_ascii=False) if "--json" in argv else (texto or "nada que seguir"))
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
