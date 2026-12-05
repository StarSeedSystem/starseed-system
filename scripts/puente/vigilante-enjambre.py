#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""El que hace que la orquestación sea AUTOMÁTICA de verdad.

Hasta hoy faltaba justo esto. El orquestador terminaba su cola, salía con éxito…
y ahí se quedaba. Genesis enseñaba «0 tareas en curso» con decenas de pendientes,
y no porque nada funcionara: porque nadie volvía a arrancarlo. La automatización
se apoyaba en que yo estuviera delante para relanzarlo a mano, y eso no es
automatización.

Este vigilante mira cada `INTERVALO_S` segundos:

  · ¿Hay un orquestador vivo?  Si sí, no toca nada.
  · Si no, ¿queda trabajo real?  Reúne las tareas pendientes de TODAS las colas,
    descarta las que ya están en `main` según progreso.json, escribe una cola nueva
    y lanza el orquestador con ella.
  · Si no queda trabajo, calla y espera. No inventa tareas.

Cada decisión se anuncia en el canal común, así que los cuatro entornos y el
Telegram se enteran de por qué arrancó o por qué está callado.

  python3 scripts/puente/vigilante-enjambre.py
"""

import datetime, importlib.util, json, os, re, shutil, subprocess, sys, time

DIRECTORIO = os.path.dirname(os.path.abspath(__file__))
if DIRECTORIO not in sys.path:
    sys.path.insert(0, DIRECTORIO)
from curacion_logica import (
    colgados_a_matar,
    clasificar_arbol_sucio,
    debe_reintentar_ya,
)
import curacion_logica
from vigilante_logica import (
    decidir_relanzamiento,
    aplicar_correcciones,
    es_motivo_de_arbol_sucio,
    ids_colisionados,
    es_cola_de_codigo,
    motivo_de_salida,
    reaperturas_de_la_tanda,
    seleccionar_pendientes,
    ultima_salida,
    ESTADOS_NO_AUTOMATICOS,
)
import cerrojos_git
import config_director
import higiene_colas
import higiene_worktrees

#: (2026-10-03) Cada hora, las copias `cola-auto-*` viejas y sus latidos salen de `olas/`
#: (se MUEVEN a colas-fuente/). Se habían juntado 727: Genesis las leía todas en cada
#: petición y su servidor murió por falta de memoria.
HIGIENE_CADA_S = int(os.environ.get("STARSEED_HIGIENE_S", "3600"))

RAIZ = os.environ.get("STARSEED_ROOT") or "/Users/alex/Documents/starseed-os-main"
OLAS = os.path.join(RAIZ, "starseed_memory_root", "olas")
INTERVALO_S = int(os.environ.get("STARSEED_VIGILANTE_S", "90"))
TRABAJADORES = os.environ.get("STARSEED_TRABAJADORES", "5")
# Un tope por tanda: una cola de noventa tareas es inmanejable y el orquestador
# se pasa la vida releyendo el progreso en vez de escribir.
TOPE = int(os.environ.get("STARSEED_TOPE_COLA", "20"))
REGISTRO = "/tmp/enjambre.log"
ESPERA_ARRANQUE_S = int(os.environ.get("STARSEED_ESPERA_ARRANQUE_S", "45"))
PAUSA_TRAS_FALLO_S = int(os.environ.get("STARSEED_PAUSA_FALLO_S", "600"))
# Un trabajador sin escribir NADA en este tiempo se da por colgado. Más largo
# que el COLGADO_S del orquestador (300 s) a propósito: el vigilante es la
# última instancia, no la primera, y una escritura larga legítima no debe
# pagar la duda.
COLGADO_S = int(os.environ.get("STARSEED_VIGILANTE_COLGADO_S", "1800"))
# Estorbos sin seguimiento se apartan aquí (NUNCA se borran): si alguien
# necesitaba uno, ahí sigue, con la fecha en que se movió.
APARTADO = os.path.join(OLAS, "_apartado")

_spec = importlib.util.spec_from_file_location(
    "puente", os.path.join(DIRECTORIO, "puente.py")
)
_p = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(_p)


def orquestador_vivo():
    """Cuenta SOLO procesos cuya orden EMPIEZA por un python.

    Un `grep` suelto cuenta como orquestador el TEXTO DEL PROMPT de un agente,
    porque ahí dentro aparece la ruta del script. Esa trampa ya nos hizo matar
    nuestro propio shell y ver orquestadores fantasma tres veces en un día."""
    try:
        salida = subprocess.run(
            ["ps", "-eo", "args"], capture_output=True, text=True, timeout=20
        ).stdout
    except Exception:
        return True  # ante la duda, no lanzar: dos orquestadores es peor
    import re

    patron = re.compile(r"^[^ ]*[Pp]ython[0-9.]* +-u +.*starseed-enjambre\.py")
    return any(patron.match(l) for l in salida.splitlines())


def barrer_cerrojos():
    """Quita los `index.lock` que dejó atrás un git muerto.

    Sin esto, un agente que muere a media escritura condena su tarea: cada
    intento posterior choca con el cerrojo y se gasta un reintento gratuito sin
    haber podido escribir una línea. Se avisa solo cuando se quita alguno; un
    barrido silencioso cada 90 s no es noticia.
    """
    try:
        salida = subprocess.run(
            ["ps", "-eo", "args"], capture_output=True, text=True, timeout=20
        ).stdout.splitlines()
    except Exception:
        return  # sin poder mirar los procesos no se toca ningún cerrojo
    rutas = cerrojos_git.cerrojos_huerfanos(
        os.path.join(RAIZ, ".git", "worktrees"), salida
    )
    quitados = cerrojos_git.quitar(rutas)
    if quitados:
        tareas = ", ".join(os.path.basename(os.path.dirname(r)) for r in quitados)
        _p.decir(
            "cerrojos de git huérfanos quitados en %s: sus tareas volvían a fallar "
            "en cada intento sin poder escribir nada" % tareas,
            "vigilante",
            "aviso",
        )


CORRECCIONES = os.path.join(OLAS, "progreso-correcciones.json")


def aplicar_correcciones_pendientes():
    """Con el orquestador parado, funde `progreso-correcciones.json` (lo deja el director:
    reencolar, descartar, cambiar medio) en progreso.json y retira el archivo. Con el
    orquestador vivo NO se toca: su copia en memoria pisaría el cambio (2026-09-20)."""
    if not os.path.exists(CORRECCIONES):
        return []
    if orquestador_vivo():
        return []  # con el orquestador vivo su copia en memoria pisaría el cambio: se espera
    try:
        correcciones = json.load(open(CORRECCIONES, encoding="utf-8"))
        ruta = os.path.join(OLAS, "progreso.json")
        try:
            prog = json.load(open(ruta, encoding="utf-8"))
        except Exception:
            prog = {}
        nuevo, aplicadas = aplicar_correcciones(prog, correcciones)
        if aplicadas:
            tmp = ruta + ".tmp"
            json.dump(
                nuevo, open(tmp, "w", encoding="utf-8"), ensure_ascii=False, indent=1
            )
            os.replace(tmp, ruta)
        os.replace(CORRECCIONES, CORRECCIONES + ".aplicado")
        if aplicadas:
            print(
                "correcciones aplicadas a progreso.json:",
                ", ".join(aplicadas),
                flush=True,
            )
        return aplicadas
    except Exception as e:  # noqa: BLE001
        print("correcciones: %s: %s" % (type(e).__name__, e), flush=True)
        return []


_AVISADAS = set()
def orden_reabrir(correccion):
    """PURA. La orden `reabrir` para la tanda viva a partir de la corrección del director.

    (2026-10-09) Lleva también el peldaño de la escalera: `intentos_auto` (para que el contador
    no se pierda al guardar la copia en memoria del orquestador) y el modelo del peldaño
    (`modelo_siguiente`, p. ej. Codex), que antes solo llegaba a una tanda NUEVA."""
    v = correccion if isinstance(correccion, dict) else {}
    orden = {
        "accion": "reabrir",
        "quien": "director",
        "motivo": str(v.get("nota") or "")[:160],
        "t": time.strftime("%Y-%m-%d %H:%M:%S"),
    }
    n = v.get("intentos_auto")
    if isinstance(n, int) and not isinstance(n, bool) and n >= 0:
        orden["intentos_auto"] = n
    if isinstance(v.get("modelo_siguiente"), str) and "/" in v["modelo_siguiente"]:
        orden["modelo"] = v["modelo_siguiente"]
    m = v.get("reintentos_medio")
    if isinstance(m, int) and not isinstance(m, bool) and m > 0:
        orden["reintentos_medio"] = m
    return orden


_REABIERTAS = set()  # ya se pidió `reabrir` en esta tanda (solo informativo desde 2026-10-10)
#: (2026-10-10) Lo ya pedido, POR PELDAÑO y en disco: un reinicio del vigilante no lo repite y
#: un peldaño nuevo de la escalera sí se pide (antes, un set en memoria lo bloqueaba para siempre).
REAPERTURAS_PEDIDAS = os.path.join(OLAS, "reaperturas-pedidas.json")


def _leer_reaperturas_pedidas():
    try:
        with open(REAPERTURAS_PEDIDAS, encoding="utf-8") as f:
            d = json.load(f)
        return d if isinstance(d, dict) else {}
    except Exception:
        return {}


def _guardar_reaperturas_pedidas(pedidas):
    try:
        # Solo lo de los últimos 3 días: el archivo no crece sin fin.
        limite = time.time() - 3 * 24 * 3600
        d = {k: v for k, v in (pedidas or {}).items()
             if isinstance(v, dict) and float(v.get("t") or 0) > limite}
        tmp = REAPERTURAS_PEDIDAS + ".tmp"
        with open(tmp, "w", encoding="utf-8") as f:
            json.dump(d, f, ensure_ascii=False, indent=1)
        os.replace(tmp, REAPERTURAS_PEDIDAS)
    except Exception as e:  # noqa: BLE001
        print("reaperturas pedidas: %s: %s" % (type(e).__name__, e), flush=True)


def cola_viva():
    """La cola que corre AHORA, leída de los argumentos del orquestador vivo.

    (2026-09-20) Antes se adivinaba por el latido más reciente y eso escribió seis
    tareas en `cola-auto-0913-193908.json`, una cola de hace una semana que ni
    siquiera existía ya. Los argumentos del proceso no se equivocan."""
    try:
        salida = subprocess.run(
            ["ps", "-axo", "args="], capture_output=True, text=True, timeout=20
        ).stdout
    except Exception:
        return None
    for linea in salida.splitlines():
        if "starseed-enjambre.py" not in linea or "grep" in linea:
            continue
        for trozo in linea.split():
            if trozo.endswith(".json") and os.path.basename(trozo).startswith("cola-"):
                ruta = (
                    trozo
                    if os.path.isabs(trozo)
                    else os.path.join(OLAS, os.path.basename(trozo))
                )
                return ruta if os.path.exists(ruta) else None
    return None


def alimentar_tanda_viva():
    """Con el orquestador VIVO: correcciones de tareas ajenas a la cola viva y pendientes
    nuevas añadidas a esa cola, para que ningún trabajador se quede parado esperando a
    que muera la tanda (2026-09-20). Devuelve los ids añadidos."""
    ruta = cola_viva()
    if not ruta:
        return []
    try:
        d = json.load(open(ruta, encoding="utf-8"))
    except Exception:
        return []
    lista = d if isinstance(d, list) else d.get("tareas") or []
    en_cola = {str(t.get("id")) for t in lista if isinstance(t, dict)}
    # 1) correcciones solo de tareas que NO están en la cola viva
    if os.path.exists(CORRECCIONES):
        try:
            correcciones = json.load(open(CORRECCIONES, encoding="utf-8"))
            ajenas = {k: v for k, v in correcciones.items() if k not in en_cola}
            if ajenas:
                ruta_p = os.path.join(OLAS, "progreso.json")
                prog = json.load(open(ruta_p, encoding="utf-8"))
                nuevo, aplicadas = aplicar_correcciones(prog, ajenas)
                if aplicadas:
                    tmp = ruta_p + ".tmp"
                    json.dump(
                        nuevo,
                        open(tmp, "w", encoding="utf-8"),
                        ensure_ascii=False,
                        indent=1,
                    )
                    os.replace(tmp, ruta_p)
                    restantes = {
                        k: v for k, v in correcciones.items() if k not in aplicadas
                    }
                    if restantes:
                        json.dump(
                            restantes,
                            open(CORRECCIONES, "w", encoding="utf-8"),
                            ensure_ascii=False,
                            indent=1,
                        )
                    else:
                        os.replace(CORRECCIONES, CORRECCIONES + ".aplicado")
                    print(
                        "correcciones aplicadas (fuera de la tanda viva):",
                        ", ".join(aplicadas),
                        flush=True,
                    )
        except Exception as e:  # noqa: BLE001
            print("correcciones (vivo): %s: %s" % (type(e).__name__, e), flush=True)
    # 1b) correcciones de tareas que SÍ están en la cola viva: orden de control `reabrir`
    #     (su estado en progreso.json no basta: manda la copia en memoria del orquestador).
    #     (2026-10-10) Una vez por PELDAÑO de la escalera, no una vez por tanda: ver
    #     `reaperturas_de_la_tanda` (PM1010F0Bc esperó 5 h su «2/8» con 28 tareas detrás).
    if os.path.exists(CORRECCIONES):
        try:
            correcciones = json.load(open(CORRECCIONES, encoding="utf-8"))
            try:
                prog_disco = json.load(open(os.path.join(OLAS, "progreso.json"), encoding="utf-8"))
            except Exception:
                prog_disco = {}
            tareas_cola = {str(t.get("id")): t for t in lista if isinstance(t, dict) and t.get("id")}
            pedidas = _leer_reaperturas_pedidas()
            a_pedir = reaperturas_de_la_tanda(
                correcciones, prog_disco, en_cola, pedidas, time.time(), tareas=tareas_cola
            )
            propias = {k: correcciones[k] for k in a_pedir}
            if propias:
                ruta_ctrl = os.path.join(OLAS, "control-" + os.path.basename(ruta))
                try:
                    ordenes = json.load(open(ruta_ctrl, encoding="utf-8"))
                except Exception:
                    ordenes = {}
                for tid, v in propias.items():
                    ordenes[tid] = orden_reabrir(v)
                tmp = ruta_ctrl + ".tmp"
                json.dump(
                    ordenes,
                    open(tmp, "w", encoding="utf-8"),
                    ensure_ascii=False,
                    indent=1,
                )
                os.replace(tmp, ruta_ctrl)
                # La corrección NO se borra: un orquestador anterior a `reabrir` se traga
                # la orden sin entenderla, y la tarea se perdería en silencio. Se queda
                # para aplicarse cuando la tanda muera (2026-09-20).
                _REABIERTAS.update(propias)
                ahora_s = time.time()
                for tid, clave in a_pedir.items():
                    pedidas[tid] = {"clave": clave, "t": ahora_s}
                _guardar_reaperturas_pedidas(pedidas)
                print(
                    "reabrir pedido en la tanda viva:",
                    ", ".join("%s (peldaño %s)" % (k, a_pedir[k]) for k in propias),
                    flush=True,
                )
        except Exception as e:  # noqa: BLE001
            print("reabrir (vivo): %s: %s" % (type(e).__name__, e), flush=True)

    # 2) pendientes nuevas → a la cola viva
    nuevas = [
        t for t in _pendientes_sin_correcciones() if str(t.get("id")) not in en_cola
    ]
    if not nuevas:
        return []
    lista.extend(nuevas)
    if isinstance(d, list):
        d = lista
    else:
        d["tareas"] = lista
    tmp = ruta + ".tmp"
    json.dump(d, open(tmp, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    os.replace(tmp, ruta)
    ids = [str(t.get("id")) for t in nuevas]
    print(
        "tanda viva alimentada (%s): %s" % (os.path.basename(ruta), ", ".join(ids)),
        flush=True,
    )
    return ids


def pendientes():
    """Trabajo real: sin copias `auto-*`, duplicados ni commits ya integrados."""
    aplicar_correcciones_pendientes()
    return _pendientes_sin_correcciones()


def _ids_de_cola(nombre, olas=OLAS):
    """Los ids de una cola de `olas/` (set vacío si no existe o está rota)."""
    try:
        with open(os.path.join(olas, nombre), encoding="utf-8") as f:
            d = json.load(f)
    except Exception:
        return set()
    lista = d if isinstance(d, list) else (d.get("tareas") if isinstance(d, dict) else None)
    if not isinstance(lista, list):
        return set()
    return {str(t.get("id")) for t in lista if isinstance(t, dict) and t.get("id")}


#: (COL1201D) Una cola-auto con menos de esta edad cuenta como «otra cola» viva: la
#: misma tarea no se reencola mientras su copia sea reciente (TRM1129Wd salió ~25 veces
#: en dos horas). Pasada la ventana, la cola-auto vieja ya no bloquea: su tanda murió
#: y el trabajo se recoge desde las colas fuente. El higiene mueve las de 24 h.
VENTANA_COLA_AUTO_S = int(os.environ.get("STARSEED_COLA_AUTO_VENTANA_S", str(6 * 3600)))

#: (COL1201D) Progreso terminal según el enunciado: no se vuelve a encolar jamás.
ESTADOS_TERMINALES = frozenset({"commit", "integrada", "sustituida", "rechazada"})


def filtrar_sin_duplicados(tareas, olas=OLAS, progreso=None, propias_excluida=None,
                           ahora=None, ventana_s=None):
    """PURA. Quita de `tareas` (COL1201D):

    1. las que ya viven en OTRA cola-auto reciente de `olas/` (excepto la propia que
       se está refundiendo: sus ids se conservan via la fusión de `lanzar`);
    2. las cuyo progreso es TERMINAL (commit, integrada, sustituida, rechazada) o
       cuyo id ya figura en los asuntos de main.

    Las colas fuente no cuentan: son la demanda original de donde salen las
    pendientes. Una cola-auto vieja (> ventana) ya no bloquea: su tanda murió."""
    ahora = time.time() if ahora is None else ahora
    ventana_s = VENTANA_COLA_AUTO_S if ventana_s is None else ventana_s
    propias = set(propias_excluida or ())
    vistos = {str(t.get("id")) for t in tareas if isinstance(t, dict) and t.get("id")}
    progreso = progreso if isinstance(progreso, dict) else {}
    duplicados = set()
    try:
        nombres = sorted(os.listdir(olas))
    except OSError:
        nombres = []
    for f in nombres:
        if f in propias or not f.startswith("cola-auto-") or not f.endswith(".json"):
            continue
        try:
            if ahora - os.path.getmtime(os.path.join(olas, f)) > ventana_s:
                continue  # cola-auto vieja: su tanda murió, no bloquea
        except OSError:
            continue
        duplicados |= _ids_de_cola(f, olas) & vistos
    salida = []
    for t in tareas:
        if not isinstance(t, dict) or not t.get("id"):
            continue
        tid = str(t["id"])
        e = progreso.get(tid)
        estado = e.get("estado") if isinstance(e, dict) else ""
        if estado in ESTADOS_TERMINALES or tid in duplicados:
            continue
        salida.append(t)
    return salida


def es_cola_archivable(nombre, olas=OLAS, progreso=None, asuntos=()):
    """PURA. ¿La cola-auto `nombre` puede moverse a archivo/?

    Solo colas-auto, legibles, con tareas TODAS terminales: estado terminal en
    progreso o id ya en asuntos de main (token entero). Una cola ilegible o vacía
    no se mueve (ante la duda se queda)."""
    if not nombre.startswith("cola-auto-") or not nombre.endswith(".json"):
        return False
    try:
        with open(os.path.join(olas, nombre), encoding="utf-8") as f:
            d = json.load(f)
    except Exception:
        return False
    lista = d if isinstance(d, list) else (d.get("tareas") if isinstance(d, dict) else None)
    if not isinstance(lista, list) or not lista:
        return False
    progreso = progreso if isinstance(progreso, dict) else {}
    for t in lista:
        if not isinstance(t, dict) or not t.get("id"):
            return False  # sin id no se sabe si terminó: se queda
        tid = str(t["id"])
        e = progreso.get(tid)
        estado = e.get("estado") if isinstance(e, dict) else ""
        if estado not in ESTADOS_NO_AUTOMATICOS and not ids_colisionados([t], asuntos):
            return False
    return True


def archivar_colas_auto(olas=OLAS, destino=None, progreso=None, asuntos=(), decir=None):
    """MUEVE (nunca borra) a `<olas>/archivo/` las cola-auto cuyas tareas son todas
    terminales. Devuelve los nombres movidos. Sin ejecutarlo sobre datos reales:
    las pruebas usan carpetas temporales."""
    avisar = decir or _p.decir
    destino = destino or os.path.join(olas, "archivo")
    nombres = [f for f in sorted(os.listdir(olas))
               if f.startswith("cola-auto-") and f.endswith(".json")]
    movidas = []
    for nombre in nombres:
        if not es_cola_archivable(nombre, olas, progreso, asuntos):
            continue
        try:
            os.makedirs(destino, exist_ok=True)
            os.replace(os.path.join(olas, nombre), os.path.join(destino, nombre))
            movidas.append(nombre)
        except OSError:
            continue
    if movidas:
        avisar(
            "archivadas %d colas-auto terminales a archivo/ (NO borradas): %s"
            % (len(movidas), ", ".join(movidas[:8]) + ("…" if len(movidas) > 8 else "")),
            "vigilante",
            "hecho",
        )
    return movidas


def _pendientes_sin_correcciones():
    try:
        prog = json.load(open(os.path.join(OLAS, "progreso.json"), encoding="utf-8"))
    except Exception:
        prog = {}
    try:
        asuntos = subprocess.run(
            ["git", "log", "main", "--format=%s"],
            cwd=RAIZ,
            capture_output=True,
            text=True,
            timeout=30,
        ).stdout.splitlines()
    except Exception:
        asuntos = []
    colas = []
    for f in sorted(os.listdir(OLAS), reverse=True):  # las colas nuevas primero
        if not es_cola_de_codigo(f):
            continue
        try:
            d = json.load(open(os.path.join(OLAS, f), encoding="utf-8"))
        except Exception:
            continue
        colas.append((f, d if isinstance(d, list) else d.get("tareas", [])))
    for nombre, tareas in colas:
        chocan = ids_colisionados(tareas, asuntos, prog)
        if chocan and not _AVISADAS.issuperset(chocan):
            _AVISADAS.update(chocan)
            print(
                "aviso: %s trae ids que otra ola ya integró (se saltan; renómbralos): %s"
                % (nombre, ", ".join(chocan)),
                flush=True,
            )
    # (2026-09-21) Aquí faltaba `ahora`, y costó DIEZ HORAS de Mac parada.
    # `seleccionar_pendientes` solo aplica el orden por importancia —y solo aparta
    # las tareas bloqueadas por dependencias abiertas— cuando se le pasa la hora;
    # sin ella devuelve la lista cruda. p318Jb declara `depende: [p318I]` y p318I
    # NO EXISTE: ni tarea, ni entrada en progreso, ni en ninguna cola. Así que el
    # vigilante lanzaba una ola cada tres minutos con esa única tarea imposible,
    # el orquestador no podía hacer nada y salía dejando dos commits de memoria.
    # 120 olas, 240 commits de ruido y cero trabajo entre las 04:00 y las 14:26.
    # Con la hora puesta, esa tarea cae en «bloqueadas», la lista queda vacía y
    # `decidir_relanzamiento` ya no relanza (n_pendientes <= 0). De paso entra el
    # orden por importancia que pidió Alex: primero lo que amplía capacidad.
    pendientes = seleccionar_pendientes(colas, prog, asuntos, ahora=datetime.datetime.now())
    # (COL1201D) Filtrar duplicados que ya viven en OTRA cola-auto reciente y los
    # estados terminales. La cola-auto del día se excluye: se refunde en `lanzar`.
    return filtrar_sin_duplicados(pendientes, olas=OLAS, progreso=prog,
                                  propias_excluida=_nombre_cola_auto())


def _leer_cola(ruta):
    """Lee una cola de `olas/`; devuelve lista de tareas o [] si está rota."""
    try:
        with open(ruta, encoding="utf-8") as f:
            d = json.load(f)
    except Exception:
        return []
    if isinstance(d, list):
        return d
    if isinstance(d, dict):
        return d.get("tareas", [])
    return []


def _nombre_cola_auto(olas=None, ahora=None):
    """UN solo archivo cola-auto por día (COL1201D): `cola-auto-MMDD-HHMMSS.json`
    con la hora del PRIMER arranque del día. Si ya existe (una tanda viva o del
    mismo día), se REUTILIZA: la nueva tanda la refunde en vez de crear la copia
    número N. La hora se congela la primera vez y se lee del nombre existente."""
    olas = olas or OLAS
    dia = time.strftime("%m%d", time.localtime(ahora or time.time()))
    try:
        previas = sorted(f for f in os.listdir(olas)
                         if f.startswith("cola-auto-%s-" % dia) and f.endswith(".json"))
    except OSError:
        previas = []
    return previas[-1] if previas else "cola-auto-%s.json" % time.strftime("%m%d-%H%M%S", time.localtime(ahora or time.time()))


def lanzar(tareas, trabajadores=None, olas=None):
    trabajadores = trabajadores or TRABAJADORES
    olas = olas or OLAS
    nombre = _nombre_cola_auto(olas=olas)
    ruta = os.path.join(olas, nombre)
    # (COL1201D) Una tanda nueva REFUNDE la cola del día: las tareas que siguen
    # vivas se reescriben y las terminales no vuelven (los ids ya vivos en OTRAS
    # colas ni entran). Se escribe atómico: nadie ve un archivo a medias.
    ya_hay = {str(t.get("id")): t for t in _leer_cola(ruta)
              if isinstance(t, dict) and t.get("id")}
    nuevas = [t for t in tareas if isinstance(t, dict) and t.get("id")
              and str(t["id"]) not in ya_hay]
    lista = list(ya_hay.values()) + nuevas
    tmp = ruta + ".tmp"
    json.dump(lista, open(tmp, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    os.replace(tmp, ruta)
    guion = os.path.join(RAIZ, "scripts", "puente", "lanzar-enjambre.sh")
    demonio = os.path.join(RAIZ, "scripts", "puente", "demonio.py")
    subprocess.run(
        [
            "python3",
            demonio,
            REGISTRO,
            RAIZ,
            "/bin/zsh",
            guion,
            os.path.join("starseed_memory_root", "olas", nombre),
            str(trabajadores),
        ],
        timeout=60,
    )
    return nombre


def comprobar_arranque():
    """Tras `lanzar` espera hasta ESPERA_ARRANQUE_S. Si el orquestador NO sigue
    vivo y el registro cerró con `__EXIT__=N` distinto de 0, devuelve el motivo;
    en cualquier otro caso, None (arrancó bien o aún no sabemos)."""
    limite = time.time() + ESPERA_ARRANQUE_S
    while time.time() < limite:
        if orquestador_vivo():
            return None
        time.sleep(3)
    try:
        with open(REGISTRO, encoding="utf-8", errors="replace") as f:
            lineas = f.read().splitlines()
    except OSError:
        return None
    codigo, motivo = ultima_salida(lineas)
    if codigo or orquestador_vivo():
        # (2026-10-25) El motivo lleva el detalle («· ajeno: ruta»): con solo la última línea el
        # vigilante no reconocía el árbol sucio y no llamaba a su cura (~29 h parado).
        return motivo_de_salida(lineas) or motivo or "salió con código %s sin dejar motivo" % codigo
    return None


def detalle_cambios_sin_commit():
    """Primeras filas del `git status --porcelain` para que el aviso diga qué
    ensucia `main` sin obligar a nadie a abrir una terminal."""
    try:
        salida = subprocess.run(
            ["git", "status", "--porcelain"],
            cwd=RAIZ,
            capture_output=True,
            text=True,
            timeout=15,
        ).stdout.splitlines()
    except Exception:
        return ""
    return "\n".join(salida[:5])[:300]


def _porcelain_lineas():
    """`git status --porcelain` en RAIZ, línea a línea y sin recortar."""
    try:
        salida = subprocess.run(
            ["git", "status", "--porcelain"],
            cwd=RAIZ,
            capture_output=True,
            text=True,
            timeout=15,
        ).stdout.splitlines()
    except Exception:
        return []
    return [l for l in salida if l.strip()]


def _segundos_etime(etexto):
    """`etime` de ps ([[DD-]HH:]MM:SS) → segundos; 0 si no se entiende."""
    try:
        dias, _, resto = etexto.partition("-")
        if not resto:
            dias, resto = "0", dias
        piezas = [int(x) for x in resto.split(":")]
        piezas = ([0] * (3 - len(piezas))) + piezas
        return int(dias) * 86400 + piezas[0] * 3600 + piezas[1] * 60 + piezas[2]
    except (ValueError, IndexError):
        return 0


_ID_WORKTREE = re.compile(r"^[A-Za-z0-9_-]+$")


def _base_worktrees():
    """La carpeta que contiene los worktrees del enjambre: STARSEED_WT si
    está puesta; si no, `starseed-wt` junto a RAIZ."""
    return os.environ.get("STARSEED_WT") or os.path.join(
        os.path.dirname(RAIZ), "starseed-wt"
    )


def _worktree_de_args(args, base=None):
    """La ruta absoluta del worktree dentro de la línea de órdenes, SOLO si es
    exactamente `<base>/<id>` (un nivel, id de [A-Za-z0-9_-]+). El prompt nombra
    su raíz, pero también puede nombrar `/`, `/Users` o un CloudStorage colgado:
    recorrerlos enteros atascaba al vigilante en un opendir del núcleo durante
    media hora (medido el 2026-10-04)."""
    base_real = os.path.realpath(base or _base_worktrees())
    for token in args.split():
        ruta = token.strip("`\"'.,:;")
        if not ruta.startswith("/"):
            continue
        ruta_real = os.path.realpath(ruta)
        if os.path.dirname(ruta_real) != base_real:
            continue
        ident = os.path.basename(ruta_real)
        if _ID_WORKTREE.match(ident) and os.path.isdir(ruta_real):
            return ruta_real
    return ""


_REBOSADAS = (".git", "node_modules", ".next", ".next-build", "venv", ".gitnexus")


def _ultimo_byte_de(ruta, pid=None, tope_s=5.0, tope_entradas=20000):
    """La mtime MÁS RECIENTE de todo lo que cuelga de `ruta`, recorrida
    recursivamente con tope de tiempo y de entradas (saltando .git,
    node_modules, .next, .next-build, venv y .gitnexus, y sin seguir enlaces),
    igual que `_firma_trabajo` del orquestador mide el trabajo real. La mtime
    del DIRECTORIO raíz no sirve: solo cambia al crear o borrar entradas en él,
    no al escribir dentro de subcarpetas, y fiarse de ella mataba trabajadores
    sanos que llevaban media hora editando `src/lib/x.ts` (objeción de revisión
    de 2026-09-14)."""
    try:
        if os.path.isfile(ruta):
            return os.path.getmtime(ruta)
    except OSError:
        return 0
    mas_reciente = 0.0
    limite = time.monotonic() + tope_s
    vistas = 0
    for base, carpetas, archivos in os.walk(ruta, followlinks=False):
        carpetas[:] = [c for c in carpetas if c not in _REBOSADAS]
        for nombre in carpetas + archivos:
            vistas += 1
            try:
                m = os.path.getmtime(os.path.join(base, nombre))
            except OSError:
                continue
            if m > mas_reciente:
                mas_reciente = m
        if vistas >= tope_entradas or time.monotonic() >= limite:
            break
    # Si tenemos PID, consultar lsof para no perder escrituras a archivos o logs abiertos
    if pid is not None:
        try:
            res = subprocess.run(
                ["lsof", "-p", str(pid)], capture_output=True, text=True, timeout=5
            )
            if res.returncode == 0:
                for linea in res.stdout.splitlines():
                    partes = linea.split()
                    if len(partes) >= 9:
                        f_path = partes[-1]
                        if os.path.exists(f_path) and not f_path.startswith("/dev"):
                            try:
                                m = os.path.getmtime(f_path)
                                if m > mas_reciente:
                                    mas_reciente = m
                            except OSError:
                                pass
        except Exception:
            pass
    return mas_reciente


def listar_trabajadores(ahora=None):
    """Los `opencode run` vivos, cada uno con pid, tarea (nombre del worktree),
    instante de arranque y `ultimo_byte` medido de verdad. Jamás con pkill ni
    grep del prompt: solo se miran líneas de `ps`."""
    ahora = ahora or time.time()
    try:
        salida = subprocess.run(
            ["ps", "-eo", "pid,etime,args"], capture_output=True, text=True, timeout=20
        ).stdout
    except Exception:
        return []  # sin lista fiable no se mata a nadie
    procesos = []
    for linea in salida.splitlines():
        partes = linea.split(None, 2)
        if len(partes) < 3 or not partes[0].isdigit():
            continue
        pid, args = int(partes[0]), partes[2]
        if "opencode" not in args or "run" not in args.split():
            continue
        trabajo = _worktree_de_args(args)
        procesos.append(
            {
                "pid": pid,
                "tarea": os.path.basename(trabajo) if trabajo else "?",
                "inicio": ahora - _segundos_etime(partes[1]),
                "ultimo_byte": _ultimo_byte_de(trabajo, pid=pid) if trabajo else 0,
                "propio": pid == os.getpid(),
            }
        )
    return procesos


def matar_colgados(decir=None):
    """Mata SOLO los trabajadores que `colgados_a_matar` marca, con kill por pid.

    `pkill -f` está prohibido aquí y para siempre: el texto del prompt de un
    agente cita el nombre de otros procesos y el patrón mata lo que no debe;
    ya nos llevamos por delante el propio vigilante una vez. Cada matanza se
    anuncia con UNA línea en el canal."""
    avisar = decir or _p.decir
    ahora = time.time()
    procesos = listar_trabajadores(ahora)
    por_pid = {p["pid"]: p for p in procesos}
    for pid in colgados_a_matar(procesos, ahora, COLGADO_S):
        p = por_pid.get(pid) or {}
        ultimo = p.get("ultimo_byte") or p.get("inicio") or ahora
        minutos = int((ahora - ultimo) // 60)
        try:
            subprocess.run(["kill", "-TERM", str(pid)], capture_output=True, timeout=10)
            time.sleep(5)
            try:
                os.kill(pid, 0)
            except ProcessLookupError:
                pass  # el TERM bastó: salió limpio
            else:
                # Verificar que el PID sigue siendo el proceso opencode esperado antes de kill -9 (evita reuso de PID)
                proc_args = ""
                try:
                    proc_args = subprocess.run(
                        ["ps", "-p", str(pid), "-o", "args="],
                        capture_output=True,
                        text=True,
                        timeout=5,
                    ).stdout
                except Exception:
                    pass
                if "opencode" in proc_args:
                    subprocess.run(
                        ["kill", "-9", str(pid)], capture_output=True, timeout=10
                    )
        except Exception as e:  # noqa: BLE001
            print("matar %s: %s: %s" % (pid, type(e).__name__, e), flush=True)
            continue
        avisar(
            "mato el trabajador de %s: %d min sin escribir un byte"
            % (p.get("tarea", "?"), minutos),
            "vigilante",
            "aviso",
        )


def curar_arbol_sucio(decir=None):
    """Clasifica lo que ensucia `main` y aparta el estorbo; el trabajo no se toca.

    Devuelve True si tras la cura el árbol queda limpio: el arranque puede
    reintentarse en la misma pasada. Devuelve False si queda trabajo real, y
    entonces se avisa con la lista de archivos, para que nadie vuelva a perder
    dos horas averiguando QUÉ bloqueaba el arranque."""
    avisar = decir or _p.decir
    grupos = clasificar_arbol_sucio(_porcelain_lineas())
    if grupos["estorbo"]:
        movidos = [
            ruta
            for ruta, _destino in curacion_logica.apartar_estorbo(
                RAIZ, grupos["estorbo"], destino_base=APARTADO
            )
        ]
        if movidos:
            avisar(
                "estorbo sin seguimiento apartado en _apartado/%s (NO borrado): %s"
                % (time.strftime("%Y%m%d"), ", ".join(movidos)),
                "vigilante",
                "aviso",
            )
    if grupos["trabajo"]:
        avisar(
            "cambios sin commit que bloquean el arranque (NO los toco; hay que "
            "decidir sobre ellos): %s" % ", ".join(grupos["trabajo"]),
            "vigilante",
            "fallo",
        )
        return False
    return not _porcelain_lineas()


def esperar_reintento(motivo):
    """Espera tras un fallo de arranque, pero DESPIERTA cada INTERVALO_S.

    Antes dormía PAUSA_TRAS_FALLO_S de una pieza: un árbol que se limpiaba al
    minuto seguía parado nueve más. Ahora cada despertar recalcula si la causa
    sigue (`git status` fresco si el motivo fue el árbol sucio) y
    `debe_reintentar_ya` decide. El techo duro es la pausa entera, así aunque
    la causa nunca desaparezca el vigilante no se queda dormido para siempre
    (objeción de revisión de 2026-09-14)."""
    inicio = time.time()
    while time.time() - inicio < PAUSA_TRAS_FALLO_S:
        causa_sigue = (
            bool(_porcelain_lineas())
            if es_motivo_de_arbol_sucio(motivo)
            else True
        )
        if debe_reintentar_ya(
            motivo, causa_sigue, time.time() - inicio, PAUSA_TRAS_FALLO_S
        ):
            return
        time.sleep(INTERVALO_S)


def _dirijo(lider_fn=None, ahora=None):
    """(OPS1031A) ¿Relanzo YO el orquestador? La misma regla que la autocuración y la
    autopublicación (IND1029Cb): `autocuracion_mando.decidir_lider` sobre el arriendo de
    dirección solo leído. Me abstengo SOLO si otra neurona tiene el arriendo vigente; sin
    puerta, sin arriendo, con él caducado o si algo falla, True: como hoy."""
    try:
        import autocuracion_mando

        if lider_fn is None:
            import lider_direccion

            lider_fn = lider_direccion.soy_lider
        dirijo, motivo = autocuracion_mando.decidir_lider(
            lider_fn(), time.time() if ahora is None else ahora
        )
    except Exception:  # noqa: BLE001 — como hoy: nadie se queda parado por la puerta
        return True
    if not dirijo:
        print("vigilante: %s: no relanzo el orquestador" % motivo, flush=True)
    return bool(dirijo)


def main():
    print(
        "Vigilante del enjambre · cada %ss · tope %d tareas por tanda"
        % (INTERVALO_S, TOPE)
    )
    _p.decir(
        "Vigilante del enjambre en marcha: si el orquestador termina o muere y queda "
        "trabajo, lo relanzo solo.",
        "vigilante",
        "hecho",
    )
    callado_desde = None
    pausa_avisada = 0.0
    higiene_hecha = 0.0
    while True:
        try:
            hay = orquestador_vivo()
            barrer_cerrojos()
            if time.time() - higiene_hecha >= HIGIENE_CADA_S:
                higiene_hecha = time.time()
                try:
                    movidas = higiene_colas.higiene(raiz=RAIZ)
                    if movidas:
                        print(
                            "higiene: %d archivos a colas-fuente/" % len(movidas),
                            flush=True,
                        )
                except Exception as e:  # noqa: BLE001
                    print("higiene: %s: %s" % (type(e).__name__, e), flush=True)
                # (COL1201D) Archivar colas-auto terminadas: no se vuelven a encolar IDs
                # que ya están integrados o con estado terminal
                try:
                    # Cargar progreso y asuntos de main dentro del bloque de higiene
                    prog_local = {}
                    try:
                        prog_local = json.load(open(os.path.join(OLAS, "progreso.json"), encoding="utf-8"))
                    except Exception:
                        pass
                    asuntos_local = []
                    try:
                        asuntos_local = subprocess.run(
                            ["git", "log", "main", "--format=%s"],
                            cwd=RAIZ,
                            capture_output=True,
                            text=True,
                            timeout=30,
                        ).stdout.splitlines()
                    except Exception:
                        pass
                    movidas = archivar_colas_auto(
                        olas=OLAS,
                        progreso=prog_local,
                        asuntos=asuntos_local
                    )
                except Exception as e:  # noqa: BLE001
                    print("archivar colas-auto: %s: %s" % (type(e).__name__, e), flush=True)
                try:
                    _wt = os.environ.get("STARSEED_WT") or os.path.join(
                        os.path.dirname(RAIZ), "starseed-wt"
                    )
                    podados = higiene_worktrees.podar(RAIZ, _wt)
                    if podados:
                        print(
                            "higiene: %d worktrees podados" % len(podados), flush=True
                        )
                    # (DIR1126C, 26-11) Con poco disco, los worktrees de tareas TERMINADAS que tienen
                    # restos sin guardar (la poda no los quita) se archivan en ramas archivo-wt/<tarea>
                    # y se podan: nada se pierde (`git switch archivo-wt/<tarea>` los recupera).
                    if shutil.disk_usage(RAIZ).free < 15 * 1024 ** 3:
                        import archivar_worktrees

                        archivar_worktrees.main(["--aplicar"])
                        print("higiene: poco disco: worktrees terminados archivados y podados", flush=True)
                        # (DIR1126F) Y los de intentos fallidos que volvieron a «pendiente», reasignados,
                        # rechazados o integrados: nadie los usa aquí y la tarea crea uno nuevo si vuelve.
                        liberados = archivar_worktrees.liberar_no_vivas()
                        if liberados:
                            print("higiene: poco disco: %d worktrees sin uso archivados y podados" % len(liberados), flush=True)
                except Exception as e:  # noqa: BLE001
                    print(
                        "higiene worktrees: %s: %s" % (type(e).__name__, e), flush=True
                    )
                # (DIR1125AF) Trabajo ajeno en main desde hace más de 15 min: a cuarentena con copia
                # verificada, parche, aviso en el canal Principal y tarea para reaplicarlo con pruebas.
                try:
                    import apartar_arbol_sucio

                    if apartar_arbol_sucio.apartar_si_lleva_tiempo():
                        print("cuarentena: trabajo ajeno de main apartado (ver ~/.starseed/cuarentena)", flush=True)
                except Exception as e:  # noqa: BLE001
                    print("cuarentena: %s: %s" % (type(e).__name__, e), flush=True)
            if hay:
                # (2026-10-08) Un orquestador VIVO sin ninguna tarea en marcha y con listas en
                # su cola (35 min así con JF2b): antes nadie lo veía, porque aquí solo se
                # relanza cuando NO hay orquestador. Si dura, se reinicia y se relanza ya.
                try:
                    import atasco_orquestador

                    cura = atasco_orquestador.curar()
                    if cura.get("accion") == "reiniciado":
                        print("atasco: %s" % cura.get("motivo"), flush=True)
                        hay = orquestador_vivo()
                except Exception as e:  # noqa: BLE001
                    print("atasco_orquestador: %s: %s" % (type(e).__name__, e), flush=True)
            if hay:
                try:
                    matar_colgados()
                except Exception as e:  # noqa: BLE001
                    print("matar_colgados: %s: %s" % (type(e).__name__, e), flush=True)
                try:
                    alimentar_tanda_viva()
                except Exception as e:  # noqa: BLE001
                    print(
                        "alimentar_tanda_viva: %s: %s" % (type(e).__name__, e),
                        flush=True,
                    )
            cola = [] if hay else pendientes()
            cfg, _avisos = config_director.cargar()
            relanzar, trabajadores, tope = decidir_relanzamiento(cfg, hay, len(cola))
            # (OPS1031A) Si dirige otra neurona, el orquestador lo relanza ella.
            cede = relanzar and not _dirijo()
            relanzar = relanzar and not cede
            if relanzar:
                callado_desde = None
                tanda = cola[:tope]
                nombre = lanzar(tanda, trabajadores)
                _p.decir(
                    "orquestador parado con %d pendientes → relanzo con %d en %s"
                    % (len(cola), len(tanda), nombre),
                    "vigilante",
                    "aviso",
                )
                motivo = comprobar_arranque()
                if motivo is not None:
                    aviso = (
                        "el orquestador se negó a arrancar y salió con "
                        "error: %s — NO lo reintento en 90s; espero %d min"
                        % (motivo, PAUSA_TRAS_FALLO_S // 60)
                    )
                    if es_motivo_de_arbol_sucio(motivo):
                        detalle = detalle_cambios_sin_commit()
                        if detalle:
                            aviso += "\nworking tree:\n" + detalle
                    _p.decir(aviso, "vigilante", "fallo")
                    if es_motivo_de_arbol_sucio(motivo):
                        # Si era SOLO estorbo, el árbol queda limpio ya mismo y el
                        # arranque se reintenta en la próxima pasada, no en 10 min.
                        if curar_arbol_sucio():
                            continue
                    esperar_reintento(motivo)
            elif cede:
                # Hay trabajo, pero lo lleva el líder: ni «callado» ni «sin trabajo».
                callado_desde = None
            elif cfg.get("pausado"):
                callado_desde = None
                ahora = time.time()
                if ahora - pausa_avisada >= 3600:
                    pausa_avisada = ahora
                    _p.decir(
                        "vigilante en pausa por ajuste de Genesis",
                        "vigilante",
                        "aviso",
                    )
            elif callado_desde is None:
                callado_desde = time.time()
                _p.decir(
                    "orquestador parado y NO queda trabajo pendiente: espero sin inventar tareas.",
                    "vigilante",
                    "mensaje",
                )
        except Exception as e:
            print("vigilante: %s: %s" % (type(e).__name__, e), flush=True)
        time.sleep(INTERVALO_S)


def modo_archivar(olas=None, raiz=None):
    """Modo `--archivar` (COL1201D): MUEVE a `<olas>/archivo/` las cola-auto cuyas
    tareas son todas terminales. Nunca borra. Devuelve los nombres movidos."""
    olas = olas or OLAS
    raiz = raiz or RAIZ
    prog = {}
    try:
        with open(os.path.join(olas, "progreso.json"), encoding="utf-8") as f:
            prog = json.load(f)
    except Exception:
        prog = {}
    try:
        asuntos = subprocess.run(
            ["git", "log", "main", "--format=%s"],
            cwd=raiz,
            capture_output=True,
            text=True,
            timeout=30,
        ).stdout.splitlines()
    except Exception:
        asuntos = []
    movidas = archivar_colas_auto(olas=olas, progreso=prog, asuntos=asuntos)
    print("archivadas %d colas-auto: %s" % (len(movidas), ", ".join(movidas) or "ninguna"))
    return movidas


if __name__ == "__main__":
    if "--archivar" in sys.argv:
        sys.exit(0 if modo_archivar() is not None else 1)
    sys.exit(main() or 0)
