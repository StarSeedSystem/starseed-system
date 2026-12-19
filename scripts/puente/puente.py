#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Genesis desde cualquier IDE — Claude, Codex, Hermes, Antigravity.

Un solo mando para los cuatro entornos. No duplica estado: LEE Genesis vivo en
localhost:9002 y ESCRIBE órdenes en el mismo archivo de control que el orquestador
ya vigila cada 20 s. Quien lo ejecute —una terminal de Codex, el agente de Hermes,
el chat de Antigravity o esta sesión de Claude— ve y dirige exactamente lo mismo.

  starseed-puente estado                 # foto viva: olas, agentes, puertas, git
  starseed-puente agentes                # quién escribe AHORA y desde hace cuánto
  starseed-puente olas [n]               # últimas n olas con su recuento
  starseed-puente aprobar  <id> [...]    # desbloquea tareas en la puerta humana
  starseed-puente rechazar <id> [...]
  starseed-puente soltar   <id> [...]    # la quita de su escritor (una viva, no: el orquestador ya corta las colgadas)
  starseed-puente reasignar <id> <modelo>
  starseed-puente cola                   # qué cola corre y qué queda
  starseed-puente puertas                # tsc · vitest · build · sin publicar
  starseed-puente integrada <id> [...]   # avisa: esa tarea YA esta en main
  starseed-puente chats                  # cual es el chat PRINCIPAL de cada entorno
  starseed-puente chat <entorno>         # abre/retoma ese chat principal
  starseed-puente decir "<texto>"        # habla en el canal comun de los 4 entornos
  starseed-puente mensajes [n]           # las ultimas n cosas dichas
  starseed-puente escuchar               # sigue el canal EN VIVO (chat principal)
  starseed-puente briefing               # el texto para pegar en un chat nuevo
  starseed-puente publicar [nota]        # commit → puertas → push → verificación
  starseed-puente presidente "<texto>" [--motor auto|agy|hermes|claude|chatgpt|flota]
  starseed-puente registros <fuente> [--lineas 40]   # enjambre|cartero|hermes|genesis-chats|pruebas|capacidad
"""
import json, os, re, socket, subprocess, sys, tempfile, time, urllib.request

RAIZ = os.environ.get("STARSEED_ROOT") or "/Users/alex/Documents/starseed-os-main"
MANDO = os.environ.get("STARSEED_MANDO_URL") or "http://127.0.0.1:9002"
OLAS = os.path.join(RAIZ, "starseed_memory_root", "olas")


def api(ruta, espera=25, intentos=3):
    """Pregunta a Genesis, con paciencia y sin mentir.

    Esta Mac trabaja con el enjambre encima y a veces con `load` por encima de 13: una
    consulta que normalmente tarda 20 ms puede tardar segundos. Con un solo intento y 8 s
    de plazo, el CLI declaraba «Genesis APAGADO» con Genesis perfectamente vivo, y eso es
    justo lo que los cuatro chats repetían. Ahora reintenta y distingue las dos cosas:
    no responder a tiempo NO es estar apagado."""
    ultimo = None
    for i in range(intentos):
        try:
            with urllib.request.urlopen("%s/api/mando/%s" % (MANDO, ruta), timeout=espera) as r:
                return json.load(r)
        except Exception as e:
            ultimo = e
            if i + 1 < intentos:
                time.sleep(1.5)
    lento = isinstance(ultimo, (TimeoutError, socket.timeout)) or "timed out" in str(ultimo)
    return {"_error": "%s: %s" % (type(ultimo).__name__, ultimo), "_lento": lento}


def cola_viva():
    """La cola que corre ahora: la del latido más reciente en disco."""
    mejor, mt = None, 0
    try:
        for f in os.listdir(OLAS):
            if f.startswith("latidos-cola-") and f.endswith(".json"):
                p = os.path.join(OLAS, f)
                m = os.path.getmtime(p)
                if m > mt:
                    mejor, mt = f, m
    except Exception:
        pass
    if not mejor:
        return None, None, 0
    try:
        d = json.load(open(os.path.join(OLAS, mejor), encoding="utf-8"))
        return d.get("cola", ""), d, mt
    except Exception:
        return None, None, mt


def git(*args):
    try:
        return subprocess.run(["git", "-C", RAIZ] + list(args), capture_output=True,
                              text=True, timeout=20).stdout.strip()
    except Exception:
        return ""


# ── canal compartido: un solo hilo de mensajes para los cuatro entornos ──────
# Todo lo que se dice —resultados, avances, avisos, comentarios— va aquí, y aquí
# lo lee el chat principal de cada IDE. No hay un feed por entorno: hay UNO.
CANAL = os.path.join(RAIZ, "starseed_memory_root", "mando", "canal.jsonl")
#: (2026-10-08) El canal común también lo llenaban las pruebas: las que ejercitan
#: `director-orquestacion.py` y `desatascar.py` llegan a `decir()` sin parchearlo, y al canal que
#: leen los cuatro entornos y Telegram entraron líneas como «director: reparo tA (fallo_tsc)…»
#: (las ids tA…tE son de `test_director_prioridad.py`). Se guarda la ruta REAL al importar: una
#: prueba que apunta `CANAL` a una carpeta temporal sigue escribiendo; la que no, no llega al canal.
_CANAL_REAL = CANAL


def _en_pruebas():
    """True en una prueba (pytest o runner de unittest en marcha); `STARSEED_CHAT_EN_PRUEBAS=1` lo anula.

    Mismo criterio que `director_chat.en_pruebas`: no basta `"unittest" in sys.modules`, porque
    `medidor_http_json.py` importa `unittest.mock` en producción."""
    import sin_red_en_pruebas as SIN_RED
    return SIN_RED.en_pruebas()


def _canal_protegido():
    """True si ahora mismo escribir en `CANAL` ensuciaría el canal REAL desde una prueba."""
    destino = os.path.abspath(CANAL)
    temporal = os.path.abspath(tempfile.gettempdir())
    if destino == temporal or destino.startswith(temporal + os.sep):
        return False
    return destino == os.path.abspath(_CANAL_REAL) and _en_pruebas()


def _quien():
    return os.environ.get("STARSEED_QUIEN") or os.environ.get("STARSEED_IDE") or "puente"


def decir(texto, quien=None, tipo="mensaje", tarea=None):
    """Escribe una línea en el canal. Append puro: nadie pisa a nadie."""
    fila = {"t": time.strftime("%Y-%m-%d %H:%M:%S"), "epoch": time.time(),
            "quien": quien or _quien(), "tipo": tipo, "texto": texto}
    if tarea:
        fila["tarea"] = tarea
    if _canal_protegido():
        return fila  # una prueba no escribe en el canal real (ver `_CANAL_REAL`)
    os.makedirs(os.path.dirname(CANAL), exist_ok=True)
    with open(CANAL, "a", encoding="utf-8") as f:
        f.write(json.dumps(fila, ensure_ascii=False) + "\n")
    return fila


def _pinta(f):
    marca = {"error": "✗", "aviso": "!", "hecho": "✓", "mensaje": "·"}.get(f.get("tipo"), "·")
    tarea = (" [%s]" % f["tarea"]) if f.get("tarea") else ""
    return "%s %s %-16s%s %s" % (f.get("t", "")[11:], marca, f.get("quien", "?"), tarea, f.get("texto", ""))


def cmd_mensajes(n=30):
    try:
        lineas = open(CANAL, encoding="utf-8").read().splitlines()
    except Exception:
        print("Canal vacío. Escribe el primero:  starseed-puente decir \"hola\""); return
    for l in lineas[-int(n):]:
        try:
            print(_pinta(json.loads(l)))
        except Exception:
            pass


def cmd_escuchar():
    """Sigue el canal en vivo. Es lo que deja el chat principal de cada IDE
    sincronizado en tiempo real con lo que dicen los demás."""
    os.makedirs(os.path.dirname(CANAL), exist_ok=True)
    open(CANAL, "a", encoding="utf-8").close()
    print("Escuchando el canal (Ctrl-C para salir) — %s\n" % CANAL)
    with open(CANAL, encoding="utf-8") as f:
        for l in f.read().splitlines()[-15:]:
            try: print(_pinta(json.loads(l)))
            except Exception: pass
        f.seek(0, os.SEEK_END)
        while True:
            l = f.readline()
            if not l:
                time.sleep(1); continue
            try: print(_pinta(json.loads(l)), flush=True)
            except Exception: pass


# ── el chat PRINCIPAL de cada entorno ───────────────────────────────────────
# Al abrir un IDE aparecen muchos hilos de tarea y no se distingue cuál es el
# puesto de mando. Aquí está apuntado, con nombre fijo y con la orden exacta
# para volver a él. Los hilos de tarea se llaman «ola/<id> · …» y no se apuntan:
# el prefijo ya los separa.
# Vive en el REPOSITORIO, no en starseed_memory_root: esa carpeta no se versiona y muere
# con la maquina, y este registro tiene que viajar con el proyecto a cualquier entorno.
CHATS = os.path.join(RAIZ, "scripts", "puente", "chats.json")
_CHATS_LOCAL = os.path.join(RAIZ, "starseed_memory_root", "mando", "chats.json")


def _chats():
    """El del repositorio manda; el local solo si alguien lo puso a mano."""
    for ruta in (CHATS, _CHATS_LOCAL):
        try:
            return json.load(open(ruta, encoding="utf-8"))
        except Exception:
            continue
    return {}


def cmd_chats():
    d = _chats()
    if not d:
        print("No hay registro de chats en %s" % CHATS); return
    print("CHAT PRINCIPAL en cada entorno · se llama siempre «%s»" % d.get("nombre_canonico", ""))
    print("Los hilos de tarea llevan el prefijo «%s» y no se confunden con él.\n" % d.get("prefijo_tareas", "ola/"))
    for clave, e in (d.get("entornos") or {}).items():
        print("%-12s %s" % (clave, e.get("producto", "")))
        print("             proyecto: %s" % e.get("proyecto", "—"))
        print("             volver:   %s" % e.get("como_volver", "—"))
        if e.get("nota"):
            print("             nota:     %s" % e["nota"])
        print()


def cmd_chat(cual):
    e = (_chats().get("entornos") or {}).get(cual)
    if not e:
        print("No conozco «%s». Los que hay: %s" % (cual, ", ".join((_chats().get("entornos") or {}))))
        return 1
    orden = e.get("como_volver") or ""
    print("%s · %s" % (cual, e.get("producto", "")))
    if not orden or orden.startswith("Abre ") or orden.startswith("El bot"):
        print(orden or "sin orden registrada"); return 0
    print("→ %s\n" % orden)
    return subprocess.call(orden, shell=True)


CERROJO_PROGRESO = os.path.expanduser("~/.starseed/cerrojos/progreso.lock")


def leer_json_entero(ruta, intentos=20, pausa_s=0.25):
    """(SUP0111P) El JSON de `ruta`, {} si no existe, o None si no se pudo leer ENTERO. Antes una lectura
    a medias (el orquestador escribía progreso.json sin os.replace) contaba como {} y `integrada`
    escribía encima solo sus ids: 3.700 tareas borradas de un plumazo."""
    for i in range(max(1, intentos)):
        try:
            with open(ruta, encoding="utf-8") as f:
                datos = json.load(f)
            return datos if isinstance(datos, dict) else None
        except FileNotFoundError:
            return {}
        except Exception:
            if i + 1 < intentos:
                time.sleep(pausa_s)
    return None


def escribir_json_atomico(ruta, datos):
    """(SUP0111P) A un temporal y os.replace: quien lea nunca ve medio archivo."""
    tmp = "%s.tmp-%d" % (ruta, os.getpid())
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(datos, f, ensure_ascii=False, indent=1)
    os.replace(tmp, ruta)


def marcar_en_progreso(ruta, ids, fila, cerrojo=None):
    """(SUP0111P) Pone `fila` (con su hora) a cada id de progreso.json bajo el cerrojo de progreso (el
    mismo del orquestador). → nº de ids, o None si no se pudo leer entero (entonces no escribe)."""
    import fcntl
    cerrojo = cerrojo or CERROJO_PROGRESO
    os.makedirs(os.path.dirname(cerrojo), exist_ok=True)
    with open(cerrojo, "a") as c:
        fcntl.flock(c, fcntl.LOCK_EX)
        d = leer_json_entero(ruta)
        if d is None:
            return None
        for i in ids:
            d[i] = dict(fila, t=time.strftime("%Y-%m-%d %H:%M:%S"))
        escribir_json_atomico(ruta, d)
    return len(ids)


def commit_en_main(tid, sha=""):
    """(SUP1219G) El commit de main (abreviado) que trae esa tarea, o "" si no está.

    Con `sha`, tiene que ser un commit que main ya contiene. Sin él, uno de main que nombre la tarea entera (no
    «TRD1214A» dentro de «TRD1214Ab»)."""
    if sha:
        corto = git("rev-parse", "--verify", "--quiet", "%s^{commit}" % sha)
        return corto[:10] if corto and git("merge-base", corto, "main") == corto else ""
    patron = "(^|[^A-Za-z0-9_-])%s([^A-Za-z0-9_-]|$)" % re.sub(r"([.+*?()\[\]{}|^$\\])", r"\\\1", tid)
    return git("log", "-1", "--format=%h", "-E", "--grep=" + patron, "main")


def cmd_integrada(ids, sha=""):
    """Avisa al orquestador de que una tarea YA esta en main.

    Cuando un agente de un IDE escribe una tarea y la integramos por fuera, el
    orquestador no se entera: la vuelve a intentar, encuentra el codigo ya puesto,
    la anota «sin cambios» y con eso BLOQUEA a todas las que dependian de ella.
    Paso de verdad: 15 de 16 tareas de una cola ya estaban en main y el enjambre
    se quedo sin trabajo real creyendo que habia fallado.
    Regla: integrar por fuera y no decirlo aqui es dejar el enjambre a ciegas.

    (SUP1219G, 2026-12-19) Y al revés: decir que está sin que esté la pierde para siempre. Una pasada automática de
    Hermes «cerró» así, del 15 al 18-12, unas cuarenta tareas que habían fallado o esperaban decisión: el traductor de
    documentos, los subtítulos en vivo, el mando universal… con su trabajo escrito en la rama y nada en main. Ahora
    solo se marca lo que está en main de verdad."""
    ruta = os.path.join(OLAS, "progreso.json")
    commits = {tid: commit_en_main(tid, sha) for tid in ids}
    for tid in [t for t in ids if not commits[t]]:
        print("%s: no la marco. %s No hace falta hacer nada: si falló o espera decisión, el director y el revisor la "
              "retoman solos." % (tid, "Main no contiene el commit %s." % sha if sha else "Ningún commit de main la nombra."))
    ids = [t for t in ids if commits[t]]
    if not ids:
        return 1
    for tid in ids:
        fila = {"estado": "commit", "sha": commits[tid], "modelo": _quien(), "nota": "integrada en main desde un IDE"}
        if marcar_en_progreso(ruta, [tid], fila) is None:
            print("progreso.json no se pudo leer entero (alguien lo está escribiendo): no lo toco. "
                  "Repite la orden en un momento.")
            return 1
    decir("integradas en main: %s" % ", ".join(ids), None, "hecho")
    print("Marcadas como integradas: %s\nEl enjambre ya no las reintenta ni bloquea a sus dependientes."
          % ", ".join(ids))


def cmd_estado():
    e = api("estado")
    if "_error" in e:
        if e.get("_lento"):
            print("Genesis VIVO pero lento: no contestó en 25 s tras 3 intentos.")
            print("No está apagado; la máquina está saturada. Mira quién come CPU:")
            print("  ps -eo pid,%cpu,rss,comm -r | head -5")
        else:
            print("Genesis APAGADO (%s).\nLevántalo:  bash scripts/puente/arrancar-mando.sh" % e["_error"])
    else:
        c = e.get("cuentas") or {}
        u = c.get("ultimas") or {}
        print("OLA ARRIBA: %s" % c.get("ola", "—"))
        print("  integradas %s · en curso %s · esperando aprobación %s · fallidas %s · pendientes %s"
              % (c.get("integradas"), c.get("enCurso"), c.get("esperandoAprobacion"),
                 c.get("fallidas"), c.get("pendientes")))
        print("  en las últimas %s olas: en curso %s · pendientes %s · integradas %s"
              % (u.get("olas"), u.get("enCurso"), u.get("pendientes"), u.get("integradas")))
        print("AGENTES ESCRIBIENDO AHORA: %d" % len(e.get("latidos") or []))
    cola, lat, mt = cola_viva()
    if cola:
        print("COLA VIVA: %s (latido hace %ds)" % (cola, int(time.time() - mt)))
    print("GIT: %s · sin publicar: %s" % (git("log", "--oneline", "-1")[:80],
                                          git("rev-list", "--count", "origin/main..main")))
    sucio = git("status", "--porcelain")
    print("ÁRBOL: %s" % ("limpio" if not sucio else "%d archivos sin commitear" % len(sucio.splitlines())))


def cmd_agentes():
    cola, lat, mt = cola_viva()
    if not lat:
        print("Sin latido en disco: el orquestador no está corriendo.")
        return
    ahora = time.time()
    tareas = lat.get("tareas") or {}
    if not tareas:
        print("Latido sin tareas.")
        return
    print("%-8s %-16s %-30s %8s %8s %10s" % ("TAREA", "FASE", "MODELO", "LLEVA", "QUIETO", "BYTES"))
    for tid, v in sorted(tareas.items(), key=lambda x: -(x[1].get("avance") or 0)):
        print("%-8s %-16s %-30s %7.1fm %7.0fs %10d" % (
            tid, v.get("fase", ""), (v.get("modelo") or "")[:30],
            (ahora - v.get("desde", ahora)) / 60, ahora - v.get("avance", ahora), v.get("bytes", 0)))
    print("\n%s" % QUIEN_CORTA_LAS_COLGADAS)


def cmd_olas(n=6):
    e = api("estado")
    if "_error" in e:
        print("Genesis apagado."); return
    for o in (e.get("olas") or [])[: int(n)]:
        print("· %-70s total %s" % (str(o.get("id"))[:70], o.get("total")))


#: (SUP1111B) Estados en los que aprobar/rechazar ya no le llega a nadie: el orquestador solo atiende esas órdenes
#: para una tarea SUYA que todavía va a decidir, y una cerrada, prestada a otra máquina o parada nunca lee el control.
ESTADOS_SIN_DECISION = frozenset({"commit", "integrada", "hecho", "sustituida", "descartada", "rechazada",
                                  "duplicada", "no_aplica", "reasignada", "bloqueante", "bloqueada"})


def separar_ordenes_de_decision(ids, progreso):
    """PURA (SUP1111B): (validas, ignoradas) para aprobar/rechazar. `ignoradas`: [(id, motivo)] de las que ya no
    esperan decisión (motivo: su estado) o no están en progreso.json. Sin un dict, o con una entrada que no es un
    dict, la tarea vale (no se sabe: como antes). Sin repetidos y en el orden recibido; nunca lanza."""
    validas, ignoradas, vistos = [], [], set()
    for tid in ids or ():
        if tid in vistos:
            continue
        vistos.add(tid)
        if not isinstance(progreso, dict):
            validas.append(tid)
        elif tid not in progreso:
            ignoradas.append((tid, "no está en progreso.json"))
        elif isinstance(progreso[tid], dict) and progreso[tid].get("estado") in ESTADOS_SIN_DECISION:
            ignoradas.append((tid, progreso[tid].get("estado")))
        else:
            validas.append(tid)
    return validas, ignoradas


def _solo_las_que_esperan_decision(accion, ids, quien):
    """(SUP1111B) Las de `ids` que aún pueden recibir aprobar/rechazar; dice cuáles no y por qué (11-11: Hermes
    «cerró» así cinco tareas y ninguna cambió)."""
    progreso = leer_json_entero(os.path.join(OLAS, "progreso.json"))
    if not progreso:
        print("no pude leer progreso.json entero: escribo la orden sin comprobar el estado")
        return list(ids)
    validas, ignoradas = separar_ordenes_de_decision(ids, progreso)
    for tid, motivo in ignoradas:
        print("%s: «%s» — aprobar/rechazar solo llega a una tarea que el orquestador todavía va a decidir; "
              "no escribo la orden" % (tid, motivo))
    if ignoradas:
        decir("orden «%s» NO escrita para %s: ya no esperan decisión"
              % (accion, ", ".join(tid for tid, _ in ignoradas)), quien, "aviso")
    return validas


#: (SUP1219B) Lo que tiene que saber quien mire una tarea «quieta» (persona o agente).
QUIEN_CORTA_LAS_COLGADAS = (
    "Estar quieta no es estar colgada: un escritor gratuito puede pensar 5-15 min sin escribir un byte. El orquestador\n"
    "ya corta él solo la que se cuelga (15 min sin escribir si aún no tocó nada o su modelo es lento; 5 min después) y\n"
    "pasa al siguiente escritor. No hace falta hacer nada: soltar una tarea viva tira lo que lleva escrito.")
#: (SUP1219B) Un latido más viejo que esto ya no dice quién trabaja (el vigilante del orquestador lo escribe cada 20 s).
LATIDO_FRESCO_S = 180
#: (SUP1219B) Fases del latido en las que nadie trabaja ya en la tarea.
FASES_SIN_NADIE = frozenset({"", "hecho", "esperando aprobación"})


def separar_para_soltar(ids, latidos, conocidas, edad_latido_s):
    """PURA (SUP1219B): (sueltas, vivas, desconocidas) de una orden «soltar».

    `vivas`: las que el orquestador lleva ahora mismo, según un latido fresco. `desconocidas`: lo que no es una tarea
    (el 19-12 llegaron «--de», «hermes», «t», «cola»…); con `conocidas` None no se sabe y no se aparta ninguna."""
    sueltas, vivas, desconocidas = [], [], []
    fresco = edad_latido_s is not None and edad_latido_s <= LATIDO_FRESCO_S
    for tid in dict.fromkeys(ids or ()):
        fila = (latidos or {}).get(tid)
        fase = str((fila or {}).get("fase") or "") if isinstance(fila, dict) else ""
        if fresco and fase not in FASES_SIN_NADIE:
            vivas.append(tid)
        elif conocidas is not None and tid not in conocidas and not isinstance(fila, dict):
            desconocidas.append(tid)
        else:
            sueltas.append(tid)
    return sueltas, vivas, desconocidas


def cmd_soltar(args):
    """`soltar <id>…`. (SUP1219B, 2026-12-19) Una tarea VIVA no se suelta desde aquí.

    Una pasada automática de Hermes (cada 5 min) soltaba la que llevara más de 300 s sin bytes: 107 cortes en una
    noche, casi todos a escritores lentos a mitad de trabajo, y la tarea quedaba «en curso» sin nadie. Quien de verdad
    quiera cortar a un escritor vivo (una persona) añade `--forzar`: la tarea sigue con el siguiente."""
    ids, saltar = [], False
    for a in args:
        if saltar:
            saltar = False
        elif a == "--de":
            saltar = True  # «--de hermes»: quien lo pide, no una tarea
        elif not a.startswith("--"):
            ids.append(a)
    _, latido, mt = cola_viva()
    latidos = (latido or {}).get("tareas") or {}
    progreso = leer_json_entero(os.path.join(OLAS, "progreso.json"))
    sueltas, vivas, desconocidas = separar_para_soltar(
        ids, latidos, set(progreso) | set(latidos) if progreso else None, time.time() - mt if mt else None)
    if "--forzar" in args:
        sueltas, vivas = sueltas + vivas, []
    for tid in desconocidas:
        print("%s: no conozco esa tarea; no escribo la orden." % tid)
    for tid in vivas:
        v = latidos[tid]
        print("%s sigue viva (%s, %s): no la suelto." % (tid, v.get("fase"), v.get("modelo") or "sin modelo aún"))
    if vivas:
        print(QUIEN_CORTA_LAS_COLGADAS)
    if not sueltas:
        return 0
    return orden("soltar", sueltas, {"donde": "agentes-ia"})


def orden(accion, ids, extra=None):
    cola, _, _ = cola_viva()
    if not cola:
        print("No hay cola viva: no hay a quién dar la orden."); return 1
    quien = os.environ.get("STARSEED_IDE") or "ide"
    if accion in ("aprobar", "rechazar"):
        ids = _solo_las_que_esperan_decision(accion, ids, quien)
        if not ids:
            return 1
    # El orquestador construye el nombre con splitext(): «cola-310-…» SIN extension.
    # `cola_viva()` la devuelve CON ella, asi que hay que quitarsela o sale
    # «control-cola-310-….json.json», un archivo que nadie lee nunca. Estuvo asi desde el
    # primer dia: ninguna orden de aprobar, soltar o reasignar llego al vigilante.
    ruta = os.path.join(OLAS, "control-%s.json" % (cola[:-5] if cola.endswith(".json") else cola))
    d = leer_json_entero(ruta)  # (SUP0111P) una lectura a medias ya no tira las órdenes que había
    if d is None:
        print("%s no se pudo leer entero: no lo toco. Repite la orden en un momento." % os.path.basename(ruta))
        return 1
    for i in ids:
        d[i] = {"accion": accion, "quien": quien, "t": time.strftime("%Y-%m-%d %H:%M:%S")}
        if extra:
            d[i].update(extra)
    escribir_json_atomico(ruta, d)
    aviso = "orden «%s» → %s" % (accion, ", ".join(ids))
    if extra: aviso += " (%s)" % ", ".join("%s=%s" % kv for kv in extra.items())
    decir(aviso, quien, "aviso")
    print("Orden «%s» escrita para %s en %s.\nEl vigilante la recoge en menos de 20 s.\nAnunciada en el canal: la ven los cuatro entornos."
          % (accion, ", ".join(ids), os.path.basename(ruta)))
    return 0


def cmd_puertas():
    print("Puertas (ejecútalas TÚ, con el enjambre parado para el build):")
    print("  1  npx tsc --noEmit")
    print("  2  npx vitest run")
    print("  3  npx next build          ← nunca con el enjambre vivo: la Mac es de 8 GB")
    print("\nSin publicar ahora mismo: %s commits" % git("rev-list", "--count", "origin/main..main"))
    print("Regla: nada está hecho hasta que se ve en Genesis de la Mac.")


def cmd_briefing():
    p = os.path.join(RAIZ, "PUENTE-DE-MANDO.md")
    if not os.path.exists(p):
        print("Falta PUENTE-DE-MANDO.md. Genéralo:  python3 scripts/puente/sincronizar-ides.py")
        return
    sys.stdout.write(open(p, encoding="utf-8").read())


def cmd_publicar(nota=""):
    """Lanza la publicación completa: commit → puertas → push → verificación.

    python3 scripts/puente/publicar.py "nota opcional"

    Las puertas tardan 5-15 min. El proceso deja su estado en
    starseed_memory_root/mando/publicacion-estado.json para que Genesis lo siga en vivo.
    """
    publicar_py = os.path.join(os.path.dirname(__file__), "publicar.py")
    if not os.path.exists(publicar_py):
        print("No se encuentra scripts/puente/publicar.py")
        return 1
    import subprocess
    cmd = ["python3", publicar_py]
    if nota:
        cmd.append(nota)
    print("▸ Publicando%s…" % (" (" + nota + ")" if nota else ""))
    print("  Estado en vivo: starseed_memory_root/mando/publicacion-estado.json")
    try:
        return subprocess.run(cmd, cwd=RAIZ).returncode
    except KeyboardInterrupt:
        print("\nInterrumpido por el usuario")
        return 130
    except Exception as e:
        print("Error lanzando la publicación: %s" % e)
        return 1


def cmd_presidente(args):
    """Habla o consulta de forma 100 % headless con el Director presidente / motores desde terminal."""
    motor = "auto"
    rest = list(args)
    if "--motor" in rest:
        i = rest.index("--motor")
        if len(rest) > i + 1:
            motor = rest[i + 1].strip().lower()
            del rest[i:i + 2]
    if not rest or rest[0].startswith("--"):
        print('uso: starseed-puente presidente "<mensaje>" [--motor auto|agy|hermes|claude|chatgpt|flota]')
        return 1
    texto = " ".join(rest)
    sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
    import cartero_director  # noqa: PLC0415
    import director_chat  # noqa: PLC0415
    import director_presidente  # noqa: PLC0415
    import motores_director  # noqa: PLC0415

    prompt = director_presidente.prompt_presidente(texto, [], cartero_director._contexto())
    if motor == "flota":
        resp, mot, uso = director_presidente._llamar_flota_gratis(prompt, timeout=45)
        if not resp:
            print("flota sin respuesta: %s" % mot)
            return 1
        print("[%s/%s]\n%s" % (uso.get("provider"), uso.get("model"), resp))
        return 0
    if motor == "agy":
        resp, mot, uso = director_presidente._llamar_agy(prompt, motores_director.correr)
        print(resp or ("agy falló: %s" % mot))
        return 0 if resp else 1
    if motor == "hermes":
        resp, mot, uso = director_presidente._llamar_hermes(prompt, motores_director.correr)
        print(resp or ("hermes falló: %s" % mot))
        return 0 if resp else 1
    if motor == "claude":
        resp, mot, uso = director_presidente._llamar_claude(prompt, motores_director.correr)
        print(resp or ("claude falló: %s" % mot))
        return 0 if resp else 1
    if motor == "chatgpt":
        resp, mot, uso = director_presidente._llamar_chatgpt(prompt, motores_director.correr)
        print(resp or ("chatgpt falló: %s" % mot))
        return 0 if resp else 1

    # auto: encola y atiende inmediatamente en línea con cadena completa (incluida flota gratuita)
    msg = director_chat.publicar(texto, de="alex", rol="alex", tipo="mensaje",
                                 canal="mando", canales=["director-presidente"])
    estado = cartero_director.cargar_estado()
    res = director_presidente.atender(
        msg, estado, contexto=cartero_director._contexto(),
        tope_opus=cartero_director.TOPE_OPUS,
        sesion_hermes=motores_director.direccion_motor().get("sesion"),
    )
    cartero_director.guardar_estado(estado)
    if res == "respondido":
        ult = [r for r in director_chat.leer(limite=20) if r.get("respondeA") == msg["id"] and r.get("tipo") == "respuesta"]
        if ult:
            r = ult[-1]
            print("[%s]\n%s" % (r.get("modelo") or "director-presidente", r.get("texto") or ""))
            return 0
    print("Estado: %s (revisa MetaGenesis o ejecuta de nuevo cuando vuelva un motor)" % res)
    return 0 if res == "respondido" else 1


def cmd_registros(args):
    """Muestra las últimas líneas de los registros locales del sistema desde terminal."""
    mapa = {
        "enjambre": "/tmp/enjambre.log",
        "cartero": "/tmp/starseed-cartero.log",
        "hermes": os.path.expanduser("~/.hermes/logs/gateway.error.log"),
        "genesis-chats": "/tmp/starseed-genesis-chats.log",
        "pruebas": "/tmp/starseed-pruebas.log",
        "capacidad": "/tmp/starseed-capacidad.log",
        "tunel-a1": "/tmp/starseed-tunel-servicios-a1.log",
        "mando": "/tmp/starseed-mando.log",
    }
    if not args or args[0] not in mapa:
        print("Fuentes disponibles: " + ", ".join(sorted(mapa)))
        return 1
    n = 40
    if "--lineas" in args:
        i = args.index("--lineas")
        if len(args) > i + 1 and args[i + 1].isdigit():
            n = int(args[i + 1])
    ruta = mapa[args[0]]
    if not os.path.exists(ruta):
        print("Sin registro todavía: %s" % ruta)
        return 0
    with open(ruta, encoding="utf-8", errors="replace") as fh:
        for l in fh.read().splitlines()[-n:]:
            print(l)
    return 0


def main():
    a = sys.argv[1:] or ["estado"]
    c = a[0]
    if c == "estado": cmd_estado()
    elif c == "agentes": cmd_agentes()
    elif c == "olas": cmd_olas(a[1] if len(a) > 1 else 6)
    elif c == "cola":
        cola, _, mt = cola_viva()
        print(cola or "sin cola viva")
    elif c == "aprobar": return orden("aprobar", a[1:])
    elif c == "rechazar": return orden("rechazar", a[1:])
    elif c == "soltar": return cmd_soltar(a[1:])
    elif c == "reasignar":
        if len(a) < 3: print("uso: reasignar <id> <modelo>"); return 1
        return orden("reasignar", [a[1]], {"modelo": a[2]})
    elif c == "decir":
        if len(a) < 2: print('uso: decir "<texto>" [--de <quien>] [--tipo aviso|hecho|error] [--tarea <id>]'); return 1
        texto = a[1]
        de = a[a.index("--de") + 1] if "--de" in a else None
        tipo = a[a.index("--tipo") + 1] if "--tipo" in a else "mensaje"
        tarea = a[a.index("--tarea") + 1] if "--tarea" in a else None
        print(_pinta(decir(texto, de, tipo, tarea)))
    elif c == "mensajes": cmd_mensajes(a[1] if len(a) > 1 else 30)
    elif c == "escuchar": cmd_escuchar()
    elif c == "integrada":
        if len(a) < 2: print("uso: integrada <id> [<id>...] [--sha <sha>]"); return 1
        sha = a[a.index("--sha") + 1] if "--sha" in a else ""
        ids = [x for x in a[1:] if not x.startswith("--") and x != sha]
        cmd_integrada(ids, sha)
    elif c == "chats": cmd_chats()
    elif c == "chat":
        if len(a) < 2: cmd_chats(); return 0
        return cmd_chat(a[1])
    elif c == "puertas": cmd_puertas()
    elif c == "briefing": cmd_briefing()
    elif c == "publicar":
        nota = " ".join(a[1:]).strip()
        return cmd_publicar(nota)
    elif c == "presidente":
        return cmd_presidente(a[1:])
    elif c == "registros":
        return cmd_registros(a[1:])
    else:
        print(__doc__)
    return 0


if __name__ == "__main__":
    sys.exit(main() or 0)
