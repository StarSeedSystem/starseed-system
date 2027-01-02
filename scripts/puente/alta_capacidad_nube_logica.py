# -*- coding: utf-8 -*-
"""Carril de alta capacidad en la nube · decisiones PURAS (Ola 1022C, ALT1022A).

`memory/orquestacion-economica.md` §0, «Carril de alta capacidad», peldaño 4a: Alex tiene un
crédito (250 $ el 2026-10-22) que SOLO gastan las sesiones de Claude Code en la nube
(`claude --model <m> --cloud <descripción>`). Medido ese día: dos sesiones lanzadas a mano desde
la Mac bajaron el crédito de 250 a 248 $ sin mover la semana del plan. Este módulo decide; el CLI
`alta-capacidad-nube.py` lanza, sigue y trae. Aquí no hay red, ni disco, ni reloj propio: `ahora`
entra como argumento (epoch en segundos) y todo se prueba en `test_alta_capacidad_nube_logica.py`.

Mientras una sesión trabaja, su tarea está `reasignada` con `medio: "claude-nube"` (ningún
reclamador toca ese medio). La sesión empuja `nube/cc-<AAAAMMDD>/ola/<ID>`, que `traer_nube.py`
reconoce por el sufijo `/ola/<ID>`.
"""
from __future__ import annotations

import json
import re
from datetime import datetime

import nivelador_claude
from revisor_bloqueadas_logica import en_alta_capacidad
from vigilante_logica import sucesora_integrada

MEDIO = "claude-nube"
ESTADO_PRESTADA = "reasignada"
#: Estados de una dependencia ya cumplida.
CUMPLIDAS = {"commit", "hecho", "integrada"}
#: Coste estimado por sesión, para el ritmo; el saldo real lo corrige `credito_claude_nube.py declarar`.
COSTE_USD = {"claude-opus-5-6": 3.0, "claude-opus-5-5": 3.0, "sonnet": 1.0}
MODELO_CAPAZ = nivelador_claude.MODELOS["opus"]
MODELO_ECONOMICO = "sonnet"

#: (2026-10-23, MEDIDO) El carril lanzó 284 sesiones en 21 h y el crédito bajó de 236 a 50 $.
#: Otros actores (traer_nube al recrear la tarea de reparación, el revisor, el orquestador con su
#: progreso en memoria) devolvían a «pendiente» lo que el carril marcaba «reasignada · claude-nube»;
#: `seguir` lo «olvidaba» y lo QUITABA del registro, así que la tarea volvía a ser candidata y el
#: gasto del día (sumado del registro podado) volvía a cero: las mismas 4 tareas cada 15 min.
#: Ahora cuenta un HISTORIAL que nunca se poda: una tarea no se relanza en `REPETIR_TRAS_H` horas
#: ni más de `MAX_LANZAMIENTOS_TAREA` veces, el día tiene un tope de lanzamientos y el gasto y el
#: saldo estimado salen del historial.
REPETIR_TRAS_H = 24
MAX_LANZAMIENTOS_TAREA = 2
MAX_LANZAMIENTOS_DIA = 6
#: (1103 · S) A `DIAS_AL_VENCER` días o menos del vencimiento, la reserva baja a `RESERVA_AL_VENCER`: el crédito que
#: vence no se guarda para nada. Medido el 03-11: 23 $ reales que vencen el 05-11 y el carril parado en «6 de 6 $».
DIAS_AL_VENCER = 3.0
RESERVA_AL_VENCER = 3.0
#: (1103 · U) Con el carril POTENCIADO por Alex (`potenciar_capacidad.py`): sesiones a la vez y lanzamientos del día.
MAX_VIVAS_POTENCIADO = 6
MAX_DIA_POTENCIADO = 24

_ANSI = re.compile(r"\x1b(?:\[[0-?]*[ -/]*[@-~]|\][^\x07]*(?:\x07|\x1b\\)|[@-Z\\-_])")
_VIEW = re.compile(r"View:\s*(https://claude\.ai/code/(session_[A-Za-z0-9]+))")
_TITULO = re.compile(r"Created cloud session:\s*(.+)")


def _vence_epoch(vence):
    """Epoch de una fecha ISO con zona, o None si falta, no se entiende o no lleva zona."""
    texto = str(vence or "").strip()
    if not texto:
        return None
    try:
        d = datetime.fromisoformat(texto.replace("Z", "+00:00"))
    except ValueError:
        return None
    if d.tzinfo is None:
        return None
    return d.timestamp()


#: Con el plan no hay dólares que repartir: el tope lo ponen las sesiones vivas y los lanzamientos del día.
PRESUPUESTO_PLAN = 1e9


def cupo_nube(credito, ahora, vivas, max_vivas=3, reserva_usd=10.0, potenciado=False, plan=False):
    """(se puede lanzar, motivo, presupuesto de hoy en $).

    Presupuesto de hoy = (restante − reserva) / días que faltan hasta `vence` (mínimo 1 día)."""
    if plan:
        # (NIV1222A) Sin crédito de nube, la sesión gasta el plan: el nivelador la permite y pone el tope de vivas.
        if vivas >= max_vivas:
            return False, "ya hay %d sesiones vivas (tope %d)" % (vivas, max_vivas), PRESUPUESTO_PLAN
        return True, "con el uso del plan: %d de %d vivas" % (vivas, max_vivas), PRESUPUESTO_PLAN
    credito = credito if isinstance(credito, dict) else {}
    vence = _vence_epoch(credito.get("vence"))
    if vence is None:
        return False, "el crédito no dice cuándo vence (o la fecha no lleva zona): no lanzo a ciegas", 0.0
    if vence <= ahora:
        return False, "el crédito de la nube venció (%s)" % credito.get("vence"), 0.0
    try:
        restante = float(credito.get("restante_usd") or 0)
    except (TypeError, ValueError):
        restante = 0.0
    if (vence - ahora) / 86400.0 <= DIAS_AL_VENCER:
        reserva_usd = min(reserva_usd, RESERVA_AL_VENCER)
    if restante <= reserva_usd:
        return False, "quedan %.2f $ y la reserva es %.2f $: no se gasta más" % (restante, reserva_usd), 0.0
    # (1103 · U) Potenciado por Alex: todo lo que queda por encima de la reserva vale para HOY.
    dias = 1.0 if potenciado else max(1.0, (vence - ahora) / 86400.0)
    hoy = round((restante - reserva_usd) / dias, 2)
    if vivas >= max_vivas:
        return False, "ya hay %d sesiones vivas (tope %d)" % (vivas, max_vivas), hoy
    return True, "hay cupo: %d de %d vivas, %.2f $ para hoy" % (vivas, max_vivas, hoy), hoy


def motivo_sin_sesion(texto):
    """(2026-11-02, SUP0211M) PURA: por qué el CLI no puede abrir sesiones en la nube, o None.

    Desde el 31-10 13:46 cada lanzamiento acababa en «Claude Code cloud sessions require
    authentication with a Claude.ai account» y `claude auth status` decía `loggedIn: false`. El
    carril seguía probando cuatro tareas cada 15 min (prestada → pendiente) y el crédito de sesiones
    en la nube, que vence el 05-11, se quedaba sin usar. Solo frena un «no» claro: si la salida no se
    entiende, se intenta como antes."""
    texto = str(texto or "")
    a, b = texto.find("{"), texto.rfind("}")
    if a < 0 or b < a:
        return None
    try:
        d = json.loads(texto[a:b + 1])
    except ValueError:
        return None
    if not isinstance(d, dict) or d.get("loggedIn") is not False:
        return None
    return ("el CLI de Claude no tiene sesión de claude.ai (`claude auth status`: loggedIn false, authMethod %s): "
            "hace falta `claude auth login` en la Mac" % (d.get("authMethod") or "?"))


def rama_pedida(tid, fecha_aaaammdd):
    return "nube/cc-%s/ola/%s" % (fecha_aaaammdd, tid)


def rama_parada(tid, ahora):
    """(CAP1222D) La rama con la que una sesión avisa de que no puede empezar. Una por lanzamiento, y fuera de `nube/`:
    ahí `traer_nube` la tomaría por trabajo; bajo `claude/` ni Vercel ni la CI la compilan."""
    return "claude/parada/cc-%d/%s" % (int(ahora), tid)


def orden_cli(modelo, descripcion):
    """La orden exacta: `--cloud` toma un valor opcional, así que va la última con su descripción."""
    modelo = str(modelo or "").strip()
    if not modelo or modelo.startswith("-"):
        raise ValueError("modelo no válido: %r" % modelo)
    if not str(descripcion or "").strip():
        raise ValueError("la descripción de la sesión no puede ir vacía")
    return ["claude", "--model", nivelador_claude.id_modelo(modelo), "--cloud", descripcion]


def brief(plantilla, tarea, fecha, parada=""):
    """Sustituye {ID}, {TITULO}, {FECHA}, {ARCHIVOS} y, la última, {PROMPT}: las llaves que traiga
    el prompt de la tarea no se tocan."""
    tarea = tarea if isinstance(tarea, dict) else {}
    archivos = tarea.get("archivos") or []
    if isinstance(archivos, str):
        archivos = [archivos]
    texto = str(plantilla or "")
    for clave, valor in (("{ID}", tarea.get("id") or ""), ("{TITULO}", tarea.get("titulo") or ""),
                         ("{FECHA}", fecha), ("{PARADA}", parada), ("{ARCHIVOS}", ", ".join(str(a) for a in archivos))):
        texto = texto.replace(clave, str(valor))
    return texto.replace("{PROMPT}", str(tarea.get("prompt") or ""))


def limpiar_terminal(texto):
    """Quita secuencias ANSI y retornos de carro de la salida de una pseudoterminal."""
    return _ANSI.sub("", str(texto or "")).replace("\r", "")


def sesion_de_salida(texto):
    """{"sesion", "url" (sin query), "titulo"} de la salida del CLI, o None si no hay `View:`."""
    limpio = limpiar_terminal(texto)
    m = _VIEW.search(limpio)
    if not m:
        return None
    t = _TITULO.search(limpio)
    return {"sesion": m.group(2), "url": m.group(1), "titulo": t.group(1).strip() if t else ""}


def _prestada(progreso, tid):
    e = progreso.get(tid) if isinstance(progreso, dict) else None
    return isinstance(e, dict) and e.get("estado") == ESTADO_PRESTADA and e.get("medio") == MEDIO


def _sesiones(registro):
    s = registro.get("sesiones") if isinstance(registro, dict) else None
    return [x for x in s if isinstance(x, dict) and x.get("tarea")] if isinstance(s, list) else []


def abiertas(registro):
    """Las sesiones del registro sin estado final (`traida`, `devuelta`)."""
    return [s for s in _sesiones(registro) if not s.get("final")]


def _marca_pisada(progreso, tid):
    """(CAP1222F) «pendiente» o «en_curso» si la tarea sigue abierta pero ha perdido la marca de este carril; si no, None.

    La tanda de la Mac guarda su copia en memoria y, hasta que atiende la orden de soltar, escribe encima «pendiente».
    El 22-12 así se olvidaron cinco sesiones que estaban trabajando: contaban 0 y otro medio podía repetir su tarea."""
    e = progreso.get(tid) if isinstance(progreso, dict) else None
    estado = e.get("estado") if isinstance(e, dict) else None
    return estado if estado in ("pendiente", "en_curso") else None


def seguir(registro, ramas_remotas, progreso, ahora, gracia_h=8):
    """{tarea: «traer» | «parada» | «devolver» | «esperar» | «reservar» | «olvidar»} por cada sesión abierta."""
    salida = {}
    for s in abiertas(registro):
        tid = str(s["tarea"])
        pisada = None if _prestada(progreso, tid) else _marca_pisada(progreso, tid)
        caducada = ahora - float(s.get("t") or 0) > gracia_h * 3600
        if not _prestada(progreso, tid) and (pisada is None or caducada):
            salida[tid] = "olvidar"
        elif pisada == "en_curso":
            salida[tid] = "esperar"  # la escribe otro medio: ni se corta ni se le quita
        elif s.get("rama_pedida") in ramas_remotas:
            salida[tid] = "traer"
        elif s.get("rama_parada") and s["rama_parada"] in ramas_remotas:
            salida[tid] = "parada"
        elif caducada:
            salida[tid] = "devolver"
        elif pisada:
            salida[tid] = "reservar"
        else:
            salida[tid] = "esperar"
    return salida


def sesiones_vivas(registro, progreso):
    return sum(1 for s in abiertas(registro)
               if _prestada(progreso, str(s["tarea"])) or _marca_pisada(progreso, str(s["tarea"])))


def _num_archivos(tarea):
    a = tarea.get("archivos") or []
    return 1 if isinstance(a, str) else len(a)


def ya_fallo(tarea, entrada=None):
    """Falló con otros modelos: `intentos_auto` ≥ 2 o `modelos_fallidos` no vacío (tarea o progreso)."""
    for d in (tarea, entrada or {}):
        if not isinstance(d, dict):
            continue
        try:
            if int(d.get("intentos_auto") or 0) >= 2:
                return True
        except (TypeError, ValueError):
            pass
        if d.get("modelos_fallidos"):
            return True
    return False


def modelo_para(tarea, entrada=None):
    """Opus si es de alta capacidad, toca ≥ 3 archivos o ya falló con otros; si no, Sonnet."""
    tarea = tarea if isinstance(tarea, dict) else {}
    if tarea.get("alta_capacidad") or _num_archivos(tarea) >= 3 or ya_fallo(tarea, entrada):
        return MODELO_CAPAZ
    return MODELO_ECONOMICO


def coste_estimado(modelo):
    return COSTE_USD.get(modelo, COSTE_USD[MODELO_CAPAZ])


def _historial(historial):
    return [h for h in (historial or []) if isinstance(h, dict) and h.get("tarea")]


def _t(h):
    try:
        return float(h.get("t") or 0)
    except (TypeError, ValueError):
        return 0.0


def bloqueadas_por_historial(historial, ahora, repetir_h=REPETIR_TRAS_H, maximo=MAX_LANZAMIENTOS_TAREA):
    """Ids que NO se relanzan: lanzadas hace menos de `repetir_h` horas o ya `maximo` veces.

    (CAP1222D) El primer lanzamiento que acabó en parada (le faltaba una pieza y no escribió nada) no cuenta."""
    por_tarea, perdonadas = {}, set()
    for h in _historial(historial):
        tid = str(h["tarea"])
        por_tarea.setdefault(tid, [])
        if h.get("parada") and tid not in perdonadas:
            perdonadas.add(tid)
            continue
        por_tarea[tid].append(_t(h))
    return {tid for tid, ts in por_tarea.items()
            if len(ts) >= maximo or any(ahora - t < repetir_h * 3600 for t in ts)}


def gastado_desde(historial, desde):
    """Coste estimado de lo lanzado desde `desde` (epoch), según el historial."""
    return round(sum(float(h.get("coste_usd") or 0) for h in _historial(historial) if _t(h) >= desde), 2)


def lanzadas_desde(historial, desde):
    return sum(1 for h in _historial(historial) if _t(h) >= desde)


def restante_estimado(credito, historial):
    """Saldo declarado menos lo lanzado después de declararlo. El saldo real lo da claude.ai
    (`credito_claude_nube.py declarar`); entre dos lecturas, esto evita gastar a ciegas."""
    credito = credito if isinstance(credito, dict) else {}
    try:
        restante = float(credito.get("restante_usd") or 0)
    except (TypeError, ValueError):
        restante = 0.0
    desde = _vence_epoch(credito.get("declarado_en")) or 0.0
    return round(max(0.0, restante - gastado_desde(historial, desde)), 2)


def huerfanas(progreso, registro):
    """Tareas `reasignada · claude-nube` que ninguna sesión abierta del registro lleva: nadie las
    devolvería nunca (AV1011F pasó 21 h así, contando como agente «escribiendo»)."""
    abiertas_ = {str(s["tarea"]) for s in abiertas(registro)}
    return sorted(tid for tid in (progreso or {}) if _prestada(progreso, tid) and tid not in abiertas_)


def _dependencia_cumplida(tid, progreso, vistas):
    """PURA (NUB1222A). ¿`tid` está integrada, ella o una sucesora suya? La misma regla que el reparto y el vigilante.
    `vistas` guarda lo ya resuelto en la misma pasada: buscar la sucesora recorre el progreso entero (10 000 tareas)."""
    if tid not in vistas:
        entrada = progreso.get(tid)
        vistas[tid] = ((isinstance(entrada, dict) and entrada.get("estado") in CUMPLIDAS)
                       or sucesora_integrada(tid, progreso) is not None)
    return vistas[tid]


def dependencias_de(colas):
    """PURA (CAP1222D). {id: dependencias} sumando TODAS las colas donde sale la tarea. Las colas de relevo la copian
    con `depende: []`: mirando solo la más reciente, NEN1222E y FFL1222A salieron el 22-12 sin su pieza."""
    salida = {}
    for _nombre, tareas in colas:
        for t in tareas or []:
            if isinstance(t, dict) and t.get("id"):
                d = t.get("depende") or []
                salida.setdefault(str(t["id"]), set()).update(str(x) for x in ([d] if isinstance(d, str) else d))
    return salida


def faltan_en_github(depende, progreso, sin_publicar, en_main):
    """PURA (CAP1222D). Dependencias que una sesión en la nube no encontraría: clona el main de GitHub, no el de la Mac.
    `sin_publicar` y `en_main`: asuntos de los commits de la Mac que GitHub aún no tiene, y de todo el main de la Mac."""
    faltan = []
    for tid in sorted(depende or ()):
        busca = re.compile(r"(?<![A-Za-z0-9-])%s(?![A-Za-z0-9-])" % re.escape(tid)).search
        e = (progreso or {}).get(tid)
        de_la_nube = isinstance(e, dict) and e.get("medio") == "nube"
        if any(busca(a) for a in sin_publicar) or (de_la_nube and not any(busca(a) for a in en_main)):
            faltan.append(tid)
    return faltan


#: (NUB0102A) Colas que solo lanza una persona: la nube no las toma por su cuenta.
PREFIJO_PROPUESTA_SUENOS = "cola-suenos-propuesta-"


def candidatas(colas, progreso, registro, historial=None, ahora=None):
    """Tareas que el carril puede tomar, en su orden: [(tarea, nombre de la cola)].

    `colas`: [(nombre, [tareas])] de la más reciente a la más vieja; la primera que tiene un id
    manda. Entran las pendientes y las bloqueadas que el revisor dejó para este carril. Fuera: dependencias sin cumplir, privadas, las que ya están en el
    registro y las que el historial bloquea (`bloqueadas_por_historial`). Orden: `alta_capacidad`,
    ≥ 3 archivos, ya fallidas y, al final, antigüedad en su cola."""
    progreso = progreso if isinstance(progreso, dict) else {}
    # (CAP1222D) Una parada no hizo la tarea: que vuelva a salir lo decide el historial.
    en_registro = {str(s["tarea"]) for s in _sesiones(registro) if s.get("final") != "parada"}
    vistas, filas = set(), []
    dependencias, depende_de = {}, dependencias_de(colas)
    if historial is not None:
        en_registro |= bloqueadas_por_historial(historial, ahora if ahora is not None else 0.0)
    for nombre, tareas in colas:
        for pos, t in enumerate(tareas or []):
            if not isinstance(t, dict) or not t.get("id"):
                continue
            tid = str(t["id"])
            if tid in vistas:
                continue
            vistas.add(tid)
            entrada = progreso.get(tid) if isinstance(progreso, dict) and isinstance(progreso.get(tid), dict) else {}
            estado_entrada = entrada.get("estado") if isinstance(entrada, dict) else "pendiente"
            # (NUB1222B) «bloqueada · carril de alta capacidad» la dejó el revisor PARA este carril: nadie más la toma.
            capaz = estado_entrada == "bloqueada" and en_alta_capacidad(entrada)
            if (estado_entrada or "pendiente") != "pendiente" and not capaz:
                continue
            if t.get("privada") or tid in en_registro:
                continue
            # (NUB0102A, 02-01-2027) La propuesta de los sueños (`cola-suenos-propuesta-*`, tareas con
            # `aprobacion: true`) espera a que una persona la abra en el Diseñador de olas: el vigilante de la Mac
            # nunca la toma (`es_cola_de_codigo`), así que lo que la nube hiciera de ella no se integraba nunca.
            # El 01-01 se gastaron 23 sesiones de Claude en SP12311–SP123123 que quedaron «traída · pendiente».
            if t.get("aprobacion") is True or str(nombre).startswith(PREFIJO_PROPUESTA_SUENOS):
                continue
            # (1103 · Z) Los sueños (`tipo: analisis`) son para los modelos gratuitos: nunca una sesión de Claude.
            if str(t.get("tipo") or "").strip().lower() == "analisis":
                continue
            if any(not _dependencia_cumplida(d, progreso, dependencias) for d in depende_de[tid]):
                continue
            if capaz:
                t = dict(t, alta_capacidad=True)  # piden un escritor capaz: `modelo_para` les da Opus
            clave = (0 if t.get("alta_capacidad") else 1, 0 if _num_archivos(t) >= 3 else 1,
                     0 if ya_fallo(t, entrada) else 1, pos)
            filas.append((clave, t, nombre))
    filas.sort(key=lambda f: f[0])
    return [(t, nombre) for _, t, nombre in filas]


def gastado_hoy(registro, inicio_dia):
    """Coste estimado de las sesiones lanzadas desde `inicio_dia` (epoch)."""
    return sum(float(s.get("coste_usd") or 0) for s in _sesiones(registro) if float(s.get("t") or 0) >= inicio_dia)


def elegir_auto(cands, vivas, max_vivas, presupuesto_hoy, gastado, maximo=None, lanzadas_hoy=0,
                max_dia=MAX_LANZAMIENTOS_DIA):
    """De las candidatas, las que caben: hasta llenar `max_vivas` sin pasar el presupuesto de hoy
    ni el tope de lanzamientos del día (`max_dia`, contando las `lanzadas_hoy`).

    Devuelve [(tarea, cola, modelo, coste)]."""
    huecos = max(0, max_vivas - vivas)
    huecos = min(huecos, max(0, int(max_dia) - int(lanzadas_hoy or 0)))
    if maximo is not None:
        huecos = min(huecos, max(0, int(maximo)))
    elegidas, gasto = [], float(gastado)
    for t, cola in cands:
        if len(elegidas) >= huecos:
            break
        modelo = modelo_para(t)
        coste = coste_estimado(modelo)
        if gasto + coste > presupuesto_hoy:
            continue  # una más barata detrás puede caber
        gasto += coste
        elegidas.append((t, cola, modelo, coste))
    return elegidas


def pregunta_ritmo(n_cands, vivas, tope, hoy, gastado, lanzadas_hoy, max_dia, disponible):
    """(1103 · U) PURA. (detalle, gasto) si lo que deja tareas fuera es el REPARTO por día del crédito —que Alex
    puede potenciar desde «Buscar más capacidad»— y no la falta de crédito ni el tope de sesiones a la vez; si no,
    None. `disponible`: lo que queda por encima de la reserva."""
    barata = COSTE_USD[MODELO_ECONOMICO]
    if int(n_cands) <= 0 or int(vivas) >= int(tope) or float(disponible) < barata:
        return None
    queda_hoy = max(0.0, float(hoy) - float(gastado))
    if not (int(lanzadas_hoy) >= int(max_dia) or queda_hoy < barata):
        return None
    detalle = ("va al ritmo del crédito: %.2f de %.2f $ de hoy y %d de %d lanzamientos; %d tarea(s) esperan"
               % (float(gastado), float(hoy), int(lanzadas_hoy), int(max_dia), int(n_cands)))
    gasto = ("hasta %.2f $ hoy (todo lo que queda por encima de la reserva), %d lanzamientos y %d sesiones a la vez"
             % (float(disponible), MAX_DIA_POTENCIADO, MAX_VIVAS_POTENCIADO))
    return detalle, gasto
