# -*- coding: utf-8 -*-
<<<<<<< HEAD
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

MEDIO = "claude-nube"
ESTADO_PRESTADA = "reasignada"
#: Estados de una dependencia ya cumplida.
CUMPLIDAS = {"commit", "hecho", "integrada"}
#: Coste estimado por sesión, para el ritmo; el saldo real lo corrige `credito_claude_nube.py declarar`.
COSTE_USD = {"claude-opus-5-5": 3.0, "sonnet": 1.0}
MODELO_CAPAZ = "claude-opus-5-5"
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


def cupo_nube(credito, ahora, vivas, max_vivas=3, reserva_usd=10.0, potenciado=False):
    """(se puede lanzar, motivo, presupuesto de hoy en $).

    Presupuesto de hoy = (restante − reserva) / días que faltan hasta `vence` (mínimo 1 día)."""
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


def orden_cli(modelo, descripcion):
    """La orden exacta: `--cloud` toma un valor opcional, así que va la última con su descripción."""
    modelo = str(modelo or "").strip()
    if not modelo or modelo.startswith("-"):
        raise ValueError("modelo no válido: %r" % modelo)
    if not str(descripcion or "").strip():
        raise ValueError("la descripción de la sesión no puede ir vacía")
    return ["claude", "--model", modelo, "--cloud", descripcion]


def brief(plantilla, tarea, fecha):
    """Sustituye {ID}, {TITULO}, {FECHA}, {ARCHIVOS} y, la última, {PROMPT}: las llaves que traiga
    el prompt de la tarea no se tocan."""
    tarea = tarea if isinstance(tarea, dict) else {}
    archivos = tarea.get("archivos") or []
    if isinstance(archivos, str):
        archivos = [archivos]
    texto = str(plantilla or "")
    for clave, valor in (("{ID}", tarea.get("id") or ""), ("{TITULO}", tarea.get("titulo") or ""),
                         ("{FECHA}", fecha), ("{ARCHIVOS}", ", ".join(str(a) for a in archivos))):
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


def seguir(registro, ramas_remotas, progreso, ahora, gracia_h=8):
    """{tarea: «traer» | «devolver» | «esperar» | «olvidar»} por cada sesión abierta del registro."""
    salida = {}
    for s in abiertas(registro):
        tid = str(s["tarea"])
        if not _prestada(progreso, tid):
            salida[tid] = "olvidar"
        elif s.get("rama_pedida") in ramas_remotas:
            salida[tid] = "traer"
        elif ahora - float(s.get("t") or 0) > gracia_h * 3600:
            salida[tid] = "devolver"
        else:
            salida[tid] = "esperar"
    return salida


def sesiones_vivas(registro, progreso):
    return sum(1 for s in abiertas(registro) if _prestada(progreso, str(s["tarea"])))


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
    """Ids que NO se relanzan: lanzadas hace menos de `repetir_h` horas o ya `maximo` veces."""
    por_tarea = {}
    for h in _historial(historial):
        por_tarea.setdefault(str(h["tarea"]), []).append(_t(h))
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


def candidatas(colas, progreso, registro, historial=None, ahora=None):
    """Tareas que el carril puede tomar, en su orden: [(tarea, nombre de la cola)].

    `colas`: [(nombre, [tareas])] de la más reciente a la más vieja; la primera que tiene un id
    manda. Fuera: no pendientes, dependencias sin cumplir, privadas, las que ya están en el
    registro y las que el historial bloquea (`bloqueadas_por_historial`). Orden: `alta_capacidad`,
    ≥ 3 archivos, ya fallidas y, al final, antigüedad en su cola."""
    progreso = progreso if isinstance(progreso, dict) else {}
    vistas, en_registro, filas = set(), {str(s["tarea"]) for s in _sesiones(registro)}, []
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
            entrada = progreso.get(tid) if isinstance(progreso.get(tid), dict) else {}
            if (entrada.get("estado") or "pendiente") != "pendiente":
                continue
            if t.get("privada") or tid in en_registro:
                continue
            # (1103 · Z) Los sueños (`tipo: analisis`) son para los modelos gratuitos: nunca una sesión de Claude.
            if str(t.get("tipo") or "").strip().lower() == "analisis":
                continue
            depende = t.get("depende") or []
            if isinstance(depende, str):
                depende = [depende]
            if any((progreso.get(d) or {}).get("estado") not in CUMPLIDAS for d in depende):
                continue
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
=======
"""Lógica pura del carril de alta capacidad en la nube (ola 1022A).

Sin red, sin reloj propio y sin tocar disco: todo entra como argumento. Lo usa
`alta-capacidad-nube.py`.
"""
from __future__ import annotations

import re
from datetime import datetime, timezone

MAX_VIVAS, RESERVA_USD, GRACIA_H = 3, 10.0, 8.0
ANSI = re.compile(r"\x1b\[[0-9;?>=]*[A-Za-z]")
VIEW = re.compile(r"https://claude\.ai/code/(session_[A-Za-z0-9]+)")
TITULO = re.compile(r"Created cloud session:\s*([^\r\n]+)")


def _epoch_iso(texto: str) -> float | None:
    """Epoch de una fecha ISO con zona; None si no se puede leer."""
    if not texto:
        return None
    try:
        dt = datetime.fromisoformat(str(texto).replace("Z", "+00:00"))
    except ValueError:
        return None
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return dt.timestamp()


def cupo_nube(credito: dict, ahora: float, vivas: int, max_vivas: int = MAX_VIVAS,
              reserva_usd: float = RESERVA_USD) -> tuple[bool, str, float]:
    """(se puede lanzar, motivo en español, presupuesto de hoy en $)."""
    credito = credito if isinstance(credito, dict) else {}
    vence = _epoch_iso(credito.get("vence") or "")
    if vence is None:
        return False, "falta el vencimiento del crédito de la nube", 0.0
    if vence <= float(ahora):
        return False, "el crédito de la nube venció el %s" % credito.get("vence"), 0.0
    restante = float(credito.get("restante_usd") or 0.0)
    if restante <= float(reserva_usd):
        return False, "el crédito restante (%.2f $) está por debajo de la reserva (%.2f $)" % (
            restante, float(reserva_usd)), 0.0
    if int(vivas) >= int(max_vivas):
        return False, "ya hay %d sesiones vivas (tope %d)" % (int(vivas), int(max_vivas)), 0.0
    dias = max(1.0, (vence - float(ahora)) / 86400.0)
    presupuesto = (restante - float(reserva_usd)) / dias
    return True, "hay cupo: %.2f $ para hoy" % presupuesto, presupuesto


def rama_pedida(tid: str, fecha_aaaammdd: str) -> str:
    return "nube/cc-%s/ola/%s" % (fecha_aaaammdd, tid)


def orden_cli(modelo: str, descripcion: str) -> list[str]:
    modelo = str(modelo or "")
    descripcion = str(descripcion or "")
    if not modelo or modelo.startswith("-"):
        raise ValueError("modelo no válido: %r" % modelo)
    if not descripcion.strip():
        raise ValueError("la descripción de la sesión no puede estar vacía")
    return ["claude", "--model", modelo, "--cloud", descripcion]


def brief(plantilla: str, tarea: dict, fecha: str) -> str:
    """Sustituye los marcadores del brief; el prompt va el último y conserva sus llaves."""
    tarea = tarea if isinstance(tarea, dict) else {}
    archivos = tarea.get("archivos") or []
    texto = (plantilla or "").replace("{ID}", str(tarea.get("id") or ""))
    texto = texto.replace("{TITULO}", str(tarea.get("titulo") or ""))
    texto = texto.replace("{FECHA}", str(fecha))
    texto = texto.replace("{ARCHIVOS}", ", ".join(str(a) for a in archivos))
    return texto.replace("{PROMPT}", str(tarea.get("prompt") or ""))


def sesion_de_salida(texto: str) -> dict | None:
    """Sesión creada según la salida del CLI; None si no hay línea «View:»."""
    limpio = ANSI.sub("", str(texto or "")).replace("\r", "\n")
    m = VIEW.search(limpio)
    if not m:
        return None
    sesion = m.group(1)
    t = TITULO.search(limpio)
    return {"sesion": sesion, "url": "https://claude.ai/code/" + sesion,
            "titulo": (t.group(1).strip() if t else "")}

def viva(progreso: dict, tid: str) -> bool:
    e = (progreso or {}).get(tid) if isinstance(progreso, dict) else None
    return isinstance(e, dict) and e.get("estado") == "reasignada" and e.get("medio") == "claude-nube"

def seguir(registro: dict, ramas_remotas: set[str], progreso: dict, ahora: float,
           gracia_h: float = GRACIA_H) -> dict[str, str]:
    """«traer» / «devolver» / «esperar» / «olvidar» por tarea del registro."""
    salida: dict[str, str] = {}
    sesiones = (registro or {}).get("sesiones") if isinstance(registro, dict) else None
    for s in sesiones or []:
        if not isinstance(s, dict) or not s.get("tarea"):
            continue
        tid = str(s["tarea"])
        if not viva(progreso, tid):
            salida[tid] = "olvidar"
            continue
        rama = s.get("rama_pedida") or ""
        if rama and rama in (ramas_remotas or set()):
            salida[tid] = "traer"
            continue
        t = s.get("t")
        if not isinstance(t, (int, float)):
            salida[tid] = "esperar"
            continue
        salida[tid] = "devolver" if (float(ahora) - float(t)) > float(gracia_h) * 3600.0 else "esperar"
    return salida

def sesiones_vivas(registro: dict, progreso: dict) -> int:
    sesiones = (registro or {}).get("sesiones") if isinstance(registro, dict) else None
    vistas = set()
    for s in sesiones or []:
        if isinstance(s, dict) and s.get("tarea") and viva(progreso, str(s["tarea"])):
            vistas.add(str(s["tarea"]))
    return len(vistas)
>>>>>>> da1e1e1af (salvavidas · ALT1022B: trabajo del agente antes de las puertas (tsc / vitest))
