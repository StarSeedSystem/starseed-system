#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Guardia de progreso.json: leer para escribir sin borrar, copias y reposición (SUP1207A, 2026-12-07).

POR QUÉ. El 06-12 a las 23:22 progreso.json pasó de 8 486 tareas a 3. Varios guiones leían con «si falla, {}» y
escribían encima solo lo suyo: bastó UNA lectura fallida mientras el orquestador se reiniciaba (dos escritores sin
cerrojo compartían `progreso.json.tmp`). Nadie lo vio: el enjambre dio por pendientes más de mil tareas ya hechas o
sustituidas, y la lista que se limpió esa noche era el resultado de la pérdida. Ya había pasado el 01-11 (SUP0111P).

QUÉ HACE
  · `leer_para_escribir(ruta)`: el progreso ENTERO o `ProgresoIlegible`. Nunca {} por una lectura fallida.
  · `escribir(ruta, datos)`: a un temporal propio y os.replace.
  · `vigilar()` (la autocuración, en cada pasada): una copia comprimida cada media hora en
    `~/.starseed/progreso-copias/` y, si de golpe faltan muchas tareas, las repone desde la última copia buena.

  python3 scripts/puente/guardia_progreso.py estado
  python3 scripts/puente/guardia_progreso.py restaurar COPIA [--respetar ID,ID] [--aplicar]   (sin --aplicar, en seco)
  python3 scripts/puente/guardia_progreso.py aceptar      (la bajada es a propósito: la copia de ahora manda)
"""
import contextlib
import fcntl
import gzip
import json
import os
import sys
import time

RAIZ = os.environ.get("STARSEED_ROOT") or os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
PROGRESO = os.path.join(RAIZ, "starseed_memory_root", "olas", "progreso.json")
CERROJO = os.path.expanduser("~/.starseed/cerrojos/progreso.lock")
CARPETA = os.path.expanduser("~/.starseed/progreso-copias")
#: Una copia como mucho cada media hora: las del último día y la última de cada uno de los 14 anteriores.
CADA_S = 1800
DIAS = 14
#: Es una pérdida si faltan de golpe al menos estas tareas Y queda menos de esta parte de la copia.
FALTAN_MIN, QUEDA_MAX = 200, 0.8
#: Estados que no vuelven solos a estar abiertos.
CERRADOS = frozenset({"commit", "sustituida", "rechazada", "descartada", "informe", "no_aplica", "no-aplica", "integrada"})


class ProgresoIlegible(TimeoutError):
    """progreso.json no se pudo leer entero: quien iba a escribir, no escribe. Hereda de TimeoutError (y de OSError),
    lo que ya capturan los que esperan el cerrojo del progreso."""


# ── leer y escribir ──────────────────────────────────────────────────────────────────────
@contextlib.contextmanager
def cerrojo(espera_s=60, ruta=None):
    """El flock del progreso (el mismo del orquestador, el reparto, el revisor y traer_nube), con espera acotada."""
    ruta = ruta or CERROJO
    os.makedirs(os.path.dirname(ruta), exist_ok=True)
    with open(ruta, "a") as f:
        t0 = time.time()
        while True:
            try:
                fcntl.flock(f, fcntl.LOCK_EX | fcntl.LOCK_NB)
                break
            except BlockingIOError:
                if time.time() - t0 >= espera_s:
                    raise TimeoutError("cerrojo %s ocupado" % ruta)
                time.sleep(0.25)
        try:
            yield
        finally:
            fcntl.flock(f, fcntl.LOCK_UN)


def _hubo_progreso(ruta, carpeta=None):
    """¿De ESTE progreso.json hay copias? Entonces que falte es un fallo, no un nodo recién instalado."""
    return os.path.realpath(ruta) == os.path.realpath(PROGRESO) and bool(copias(carpeta))


def leer_para_escribir(ruta, intentos=20, pausa_s=0.25):
    """progreso.json ENTERO; {} solo si no existe y nunca existió; si no, `ProgresoIlegible`.

    Es la lectura de quien va a ESCRIBIR después: con «si falla, {}» se borraba todo lo demás."""
    for i in range(max(1, intentos)):
        try:
            with open(ruta, encoding="utf-8") as f:
                datos = json.load(f)
            if isinstance(datos, dict):
                return datos
        except FileNotFoundError:
            if not _hubo_progreso(ruta):
                return {}
        except (OSError, ValueError):
            pass
        if i + 1 < intentos:
            time.sleep(pausa_s)
    raise ProgresoIlegible("%s no se pudo leer entero: no lo piso" % os.path.basename(ruta))


def escribir(ruta, datos):
    """A un temporal de este proceso y os.replace: nadie ve medio archivo ni pisa el temporal de otro."""
    tmp = "%s.tmp-%d" % (ruta, os.getpid())
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(datos, f, ensure_ascii=False, indent=1)
    os.replace(tmp, ruta)


def cambiar_si_siguen_igual(ruta, visto, cambiado, ids, espera_s=60):
    """(SUP1208E) Escribe SOLO las entradas `ids` de `cambiado`, sobre el progreso de AHORA y bajo el cerrojo, y solo las
    que en el disco siguen como en `visto` (lo que leyó quien decidió). → los ids escritos.

    Para quien lee, pregunta algo por la red y después escribe: volcar entera la foto leída al empezar deshacía lo que
    otros escribieron en ese rato. El 08-12, cada vuelta de la nube dejaba «pendiente» lo que se acababa de mandar, el
    mismo encargo viajaba en cuatro runs a la vez y lo recién cerrado se reabría."""
    with cerrojo(espera_s):
        todo = leer_para_escribir(ruta)
        tareas = todo["tareas"] if "tareas" in todo else todo
        hechas = [i for i in dict.fromkeys(ids) if i in cambiado and tareas.get(i) == visto.get(i)]
        for i in hechas:
            tareas[i] = cambiado[i]
        if hechas:
            escribir(ruta, todo)
    return hechas


# ── decidir (PURAS) ──────────────────────────────────────────────────────────────────────
def es_perdida(n_ahora, n_copia):
    """PURA. ¿Faltan de golpe demasiadas tareas respecto a la última copia buena?"""
    return n_copia - n_ahora >= FALTAN_MIN and n_ahora < n_copia * QUEDA_MAX


def fusionar(copia, ahora, respetar=()):
    """PURA → (fundido, cuenta). Lo que falta vuelve de la copia; lo que hay ahora manda, con dos excepciones:
    una tarea que la copia da por CERRADA no se queda abierta (se reabrió al perderse su estado) y un «commit» de la
    copia no baja a otra cosa. Los ids de `respetar` se quedan como están ahora."""
    cuenta = {"repuestas": 0, "recerradas": 0, "commits": 0}
    salida = {}
    for tid, v in copia.items():
        if not isinstance(v, dict):
            continue
        if tid not in ahora:
            cuenta["repuestas"] += 1
            if v.get("estado") == "en_curso":  # nadie la lleva ya: si alguien la lleva, la volverá a apuntar él
                v = dict(v, estado="pendiente", nota="repuesta tras perderse progreso.json (estaba en curso)")
        salida[tid] = v
    for tid, v in ahora.items():
        if not isinstance(v, dict):
            continue
        previo = salida.get(tid)
        if isinstance(previo, dict) and tid not in respetar:
            antes, hoy = previo.get("estado"), v.get("estado")
            if antes in CERRADOS and hoy not in CERRADOS:
                cuenta["recerradas"] += 1
                continue
            if antes == "commit" and hoy != "commit":
                cuenta["commits"] += 1
                continue
        salida[tid] = v
    return salida, cuenta


def copias_a_quitar(nombres, ahora):
    """PURA. De `progreso-AAAAMMDD-HHMMSS.json.gz`: se quedan las del último día y la última de cada uno de los
    `DIAS` anteriores (y siempre la más reciente). Lo que no se llame así no se toca."""
    fechas = {}
    for n in nombres:
        try:
            fechas[n] = time.mktime(time.strptime(n, "progreso-%Y%m%d-%H%M%S.json.gz"))
        except ValueError:
            continue
    if not fechas:
        return []
    ultima_del_dia = {}
    for n, t in fechas.items():
        dia = n[9:17]
        if dia not in ultima_del_dia or t > fechas[ultima_del_dia[dia]]:
            ultima_del_dia[dia] = n
    quedan = {n for n, t in fechas.items() if ahora - t <= 86400}
    quedan |= {n for n in ultima_del_dia.values() if ahora - fechas[n] <= DIAS * 86400}
    quedan.add(max(fechas, key=lambda n: fechas[n]))
    return sorted(set(fechas) - quedan)


# ── efectos ──────────────────────────────────────────────────────────────────────────────
def copias(carpeta=None):
    """Nombres de las copias, de la más vieja a la más nueva (el nombre lleva la fecha)."""
    try:
        return sorted(n for n in os.listdir(carpeta or CARPETA) if n.startswith("progreso-") and n.endswith(".json.gz"))
    except OSError:
        return []


def leer_copia(ruta):
    abrir = gzip.open if ruta.endswith(".gz") else open
    with abrir(ruta, "rt", encoding="utf-8") as f:
        datos = json.load(f)
    if not isinstance(datos, dict):
        raise ValueError("%s no es un progreso" % ruta)
    return datos


def _guardar_gz(carpeta, prefijo, datos, ahora):
    os.makedirs(carpeta, exist_ok=True)
    nombre = "%s-%s.json.gz" % (prefijo, time.strftime("%Y%m%d-%H%M%S", time.localtime(ahora)))
    tmp = os.path.join(carpeta, ".%s.tmp-%d" % (nombre, os.getpid()))
    with gzip.open(tmp, "wt", encoding="utf-8", compresslevel=6) as f:
        json.dump(datos, f, ensure_ascii=False)
    os.replace(tmp, os.path.join(carpeta, nombre))
    return nombre


def copiar(datos, carpeta=None, ahora=None):
    """Guarda una copia y retira las que sobran. → nombre."""
    carpeta, ahora = carpeta or CARPETA, time.time() if ahora is None else ahora
    nombre = _guardar_gz(carpeta, "progreso", datos, ahora)
    for viejo in copias_a_quitar(copias(carpeta), ahora):
        try:
            os.remove(os.path.join(carpeta, viejo))
        except OSError:
            pass
    return nombre


def reponer(copia, ruta=None, carpeta=None, ahora=None, respetar=(), espera_s=60):
    """Funde la copia con lo que hay AHORA, bajo el cerrojo. Lo que había queda en `carpeta/danado-…`. → cuenta."""
    ruta, carpeta = ruta or PROGRESO, carpeta or CARPETA
    ahora = time.time() if ahora is None else ahora
    with cerrojo(espera_s):
        try:
            actual = leer_para_escribir(ruta)
        except ProgresoIlegible:
            actual = {}  # roto o desaparecido: la copia es lo único que hay
        _guardar_gz(carpeta, "danado", actual, ahora)
        fundido, cuenta = fusionar(copia, actual, respetar)
        escribir(ruta, fundido)
    return dict(cuenta, antes=len(actual), despues=len(fundido))


def vigilar(ruta=None, carpeta=None, ahora=None, espera_s=60):
    """Una pasada. → frases de lo que hizo ([] si todo sigue igual). Puede lanzar OSError (quien la llama lo dice)."""
    ruta, carpeta = ruta or PROGRESO, carpeta or CARPETA
    ahora = time.time() if ahora is None else ahora
    nombres = copias(carpeta)
    ultima = None
    for nombre in reversed(nombres):  # una copia que no se deja leer no tapa a las demás
        try:
            ultima = (nombre, leer_copia(os.path.join(carpeta, nombre)))
            break
        except (OSError, ValueError, EOFError):
            continue
    try:
        actual = leer_para_escribir(ruta, intentos=8)
    except ProgresoIlegible:
        if not ultima:
            raise
        actual = {}
    if ultima and es_perdida(len(actual), len(ultima[1])):
        c = reponer(ultima[1], ruta, carpeta, ahora, espera_s=espera_s)
        return ["progreso.json bajó de %d a %d tareas de golpe: repuesto desde la copia %s (%d vuelven, %d se cierran "
                "otra vez)" % (len(ultima[1]), c["antes"], ultima[0], c["repuestas"], c["recerradas"])]
    if actual and (not nombres or ahora - time.mktime(
            time.strptime(nombres[-1], "progreso-%Y%m%d-%H%M%S.json.gz")) >= CADA_S):
        copiar(actual, carpeta, ahora)
    return []


def main(argv):
    orden = argv[0] if argv else "estado"
    if orden == "estado":
        nombres = copias()
        print("progreso.json: %d tareas · %d copias · última: %s" % (
            len(leer_para_escribir(PROGRESO)), len(nombres), nombres[-1] if nombres else "ninguna"))
        return 0
    if orden == "aceptar":
        print("copia nueva, que pasa a ser la buena: %s" % copiar(leer_para_escribir(PROGRESO)))
        return 0
    if orden == "restaurar" and len(argv) > 1:
        copia = leer_copia(os.path.expanduser(argv[1]))
        respetar = set()
        if "--respetar" in argv:
            respetar = {x for x in argv[argv.index("--respetar") + 1].split(",") if x}
        if "--aplicar" in argv:
            print(json.dumps(reponer(copia, respetar=respetar), ensure_ascii=False))
        else:
            actual = leer_para_escribir(PROGRESO)
            fundido, cuenta = fusionar(copia, actual, respetar)
            print("en seco: copia %d · ahora %d · quedarían %d · %s" % (len(copia), len(actual), len(fundido), cuenta))
        return 0
    print(__doc__)
    return 2


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
