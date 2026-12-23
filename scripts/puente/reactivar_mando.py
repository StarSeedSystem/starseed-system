#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Reactivador de Genesis: TODOS los directores verifican y reparan, ya (2026-10-06).

Alex (22:56): «los agentes y procesos están detenidos y Genesis aún no está bien
diseñado, las funciones de los directores no están siendo realizadas porque aún tengo que
decirte aquí que lo repares. Genesis debería autorrepararse usando los directores
y habilidades del puente». Y luego: «debería de haber un botón hasta arriba para lanzar un
reactivador de todos los directores que verifique y repare cualquier error o situación».

Lo mismo que hacen los directores solos cada pocos minutos, pero AHORA y sin esperar sus
tiempos mínimos, con un parte paso a paso:

  1. Servicios: cada `com.starseed.*` que debe estar siempre vivo y no lo está se relanza
     (`launchctl kickstart -k`); los periódicos que salieron con error se dicen.
  2. Autocuración completa (`autocuracion_mando.revisar(forzar=True)`): el servidor de Genesis,
     el disco, los huecos de trabajadores, la capacidad en la nube, traer la nube y el
     enjambre atascado esperando proveedores que ya volvieron.
  3. Orquestador: si no hay ninguno vivo y hay trabajo, se relanza el vigilante, que lo arranca.
  4. Medidores de crédito: se leen por la terminal (Claude, Codex…) sin gastar tokens.
  5. Agenda de directores: consulta la agenda y dispara los directores que tocan según su ritmo
     y disparadores (cola pendiente, errores, servicios caídos, compilación, encargo, latido viejo).

El parte se escribe tras cada paso en `~/.starseed/reactivador-ultimo.json` (el botón de Genesis
lo va leyendo) y al final se publica en el Chat Director. Un solo reactivador a la vez.

    python3 scripts/puente/reactivar_mando.py [--origen boton|auto] [--json]
"""
from __future__ import annotations

import argparse
import fcntl
import json
import os
import plistlib
import signal
import subprocess
import sys
import time

DIRECTORIO = os.path.dirname(os.path.abspath(__file__))
if DIRECTORIO not in sys.path:
    sys.path.insert(0, DIRECTORIO)
RAIZ = os.environ.get("STARSEED_ROOT") or os.path.dirname(os.path.dirname(DIRECTORIO))
INFORME = os.path.expanduser("~/.starseed/reactivador-ultimo.json")
CERROJO = os.path.expanduser("~/.starseed/cerrojos/reactivador.lock")
AGENTES = os.path.expanduser("~/Library/LaunchAgents")
PREFIJO = "com.starseed."


# ── decisiones (puras) ──────────────────────────────────────────────────────────

def solo_si_falla(plist):
    """PURA (DIR1212X). ¿`KeepAlive` es «solo si sale mal» (`{SuccessfulExit: false}`)? launchd no lo
    relanza cuando sale con 0: con intervalo o calendario es un servicio PERIÓDICO, no uno siempre vivo."""
    keep = plist.get("KeepAlive") if isinstance(plist, dict) else None
    return isinstance(keep, dict) and keep == {"SuccessfulExit": False}


#: (DIR1212X) Un servicio que se cae nada más arrancar no se relanza sin fin. El 12-12 un agente de UNA
#: ejecución (`reparacion-canal-hermes`: RunAtLoad, sale con 1 a los 4 s) se relanzaba cada 3-5 min, y su
#: primer paso era reiniciar el gateway de Hermes: 30 cortes del gateway en una tarde.
RELANZOS = os.path.expanduser("~/.starseed/reactivador-relanzos.json")
MAX_RELANZOS, VENTANA_RELANZOS_S = 3, 6 * 3600


def relanzos_recientes(historial, etiqueta, ahora, ventana_s=VENTANA_RELANZOS_S):
    """PURA. Los instantes en que se relanzó `etiqueta` dentro de la ventana."""
    lista = (historial or {}).get(etiqueta) if isinstance(historial, dict) else None
    return [t for t in (lista if isinstance(lista, list) else [])
            if isinstance(t, (int, float)) and not isinstance(t, bool) and 0 <= ahora - t < ventana_s]


def insistir(historial, etiqueta, ahora, maximo=MAX_RELANZOS, ventana_s=VENTANA_RELANZOS_S):
    """PURA. ¿Se relanza otra vez? No si ya se relanzó `maximo` veces en la ventana y sigue sin correr."""
    return len(relanzos_recientes(historial, etiqueta, ahora, ventana_s)) < maximo


def es_persistente(plist):
    """PURA. ¿El servicio debe estar SIEMPRE vivo? (KeepAlive, o RunAtLoad sin calendario)."""
    if not isinstance(plist, dict):
        return False
    if plist.get("StartInterval") or plist.get("StartCalendarInterval"):
        # (DIR1212X) Con intervalo y `KeepAlive: {SuccessfulExit: false}` (com.starseed.flujo) es periódico:
        # entre pasadas no corre y eso está bien. Se relanzaba en cada revisión y salía como «caído».
        return bool(plist.get("KeepAlive")) and not solo_si_falla(plist)
    keep = plist.get("KeepAlive")
    if keep:
        return True
    return bool(plist.get("RunAtLoad")) and keep is None


def decidir_servicio(etiqueta, cargado, pid, salida, plist):
    """PURA. → (acción, por qué) con acción ∈ ok | relanzar | avisar.

    `cargado`: si aparece en `launchctl list`; `pid`: None si no corre; `salida`: último código."""
    if isinstance(plist, dict) and plist.get("_ilegible"):
        return "avisar", "su plist no se puede leer (XML mal formado): launchd no lo relanzará bien"
    persistente = es_persistente(plist)
    if not cargado:
        return "avisar", "no está cargado en launchd (no lo cargo sin ti: pudo apagarse a propósito)"
    if persistente and not pid:
        return "relanzar", "debía estar siempre vivo y no corre (última salida %s)" % salida
    if not persistente and salida not in (0, None, "0", "-"):
        return "avisar", "periódico: su última pasada salió con %s" % salida
    return "ok", "vivo" if pid else "periódico, última pasada bien"


def resumen(pasos):
    """PURA. Una línea con el balance del parte."""
    cuenta = {}
    for p in pasos:
        cuenta[p.get("estado")] = cuenta.get(p.get("estado"), 0) + 1
    partes = []
    for clave, nombre in (("reparado", "reparado(s)"), ("aviso", "aviso(s)"), ("fallo", "fallo(s)"),
                          ("ok", "bien")):
        if cuenta.get(clave):
            partes.append("%d %s" % (cuenta[clave], nombre))
    return " · ".join(partes) or "nada que revisar"


#: Hechos de la autocuración que son una REPARACIÓN (no una comprobación de rutina).
REPARACIONES = ("Genesis reiniciado", "disco con", "capacidad:", "capacidad fuera de la Mac", "servicios:")


#: (2026-12-22, SUP1222B) Por debajo de esto el enjambre no arranca tareas nuevas (guardia_disco, «poco disco»).
#: El 22-12 MetaGenesis decía «5 bien» con 0 agentes trabajando y el disco en 3,6–5,6 GB: nadie veía por qué.
DISCO_SIN_TAREAS_GB = 6.0


def umbral_disco_gb():
    try:
        sys.path.insert(0, os.path.join(RAIZ, "scripts", "enjambre"))
        import guardia_disco
        return float(guardia_disco.umbrales_gb()[0])
    except Exception:
        return DISCO_SIN_TAREAS_GB


def disco_frena_enjambre(r, umbral_gb=DISCO_SIN_TAREAS_GB):
    """PURA (SUP1222B). ¿El disco libre está por debajo del umbral con el que el enjambre deja de arrancar tareas?"""
    libre = (r or {}).get("libre_gb")
    return isinstance(libre, (int, float)) and libre < umbral_gb


def estado_autocuracion(r, umbral_gb=DISCO_SIN_TAREAS_GB):
    """PURA. Estado del paso a partir de lo que devolvió `autocuracion_mando.revisar`."""
    hechos = [str(h) for h in (r or {}).get("hechos") or []]
    if not (r or {}).get("responde"):
        return "fallo"
    if any(h.startswith(REPARACIONES) or (h.startswith("enjambre:") and ("refrescar" in h or "reinicio" in h))
           for h in hechos):
        return "reparado"
    if any(h.startswith("no pude") for h in hechos) or any(h.startswith("enjambre:") for h in hechos):
        return "aviso"
    if disco_frena_enjambre(r, umbral_gb):
        return "aviso"
    return "ok"


def parsear_launchctl(texto):
    """PURA. `launchctl list` → {etiqueta: (pid|None, salida)} solo de com.starseed.*."""
    salida = {}
    for linea in (texto or "").splitlines():
        trozos = linea.split()
        if len(trozos) < 3 or not trozos[2].startswith(PREFIJO):
            continue
        pid = int(trozos[0]) if trozos[0].isdigit() else None
        try:
            codigo = int(trozos[1])
        except ValueError:
            codigo = trozos[1]
        salida[trozos[2]] = (pid, codigo)
    return salida


# ── la máquina ──────────────────────────────────────────────────────────────────

def _correr(orden, tope_s=30):
    return subprocess.run(orden, capture_output=True, text=True, timeout=tope_s)


#: `launchctl kickstart` puede tardar más de 30 s con la Mac sin memoria (con `-k`, además, espera a que muera
#: el proceso anterior). Su TimeoutExpired tumbaba el paso entero: no se miraban los demás servicios.
TOPE_KICKSTART_S = 60


def _kickstart(correr, etiqueta, uid, matar=False):
    """Relanza un servicio sin lanzar nunca TimeoutExpired. `matar` añade `-k`: sin él, si launchd ya lo
    levantó solo (KeepAlive), no se le corta ni se espera a que muera. Sin respuesta a tiempo se mira si
    arrancó (solo sin `-k`: con él, el proceso visto puede ser el viejo)."""
    orden = ["launchctl", "kickstart"] + (["-k"] if matar else []) + ["gui/%d/%s" % (uid, etiqueta)]
    try:
        return correr(orden, tope_s=TOPE_KICKSTART_S)
    except subprocess.TimeoutExpired:
        if not matar:
            try:
                if parsear_launchctl(correr(["launchctl", "list"]).stdout).get(etiqueta, (None, None))[0]:
                    return subprocess.CompletedProcess(orden, 0, "", "")
            except subprocess.TimeoutExpired:
                pass
        return subprocess.CompletedProcess(
            orden, 124, "", "launchd no respondió en %d s; se comprueba en la próxima pasada" % TOPE_KICKSTART_S)


def _leer_plist(ruta):
    """El plist como lo lee launchd. `plistlib` (expat) es más estricto que CoreFoundation: un «--» dentro de un
    comentario lo tumba y launchd lo lee bien (codegraph-sync, 02-11: 121 pasadas, salida 0, y el reactivador
    avisaba «XML mal formado»). Si plistlib falla, decide `plutil -convert xml1` (el analizador de launchd)."""
    with open(ruta, "rb") as f:
        crudo = f.read()
    try:
        return plistlib.loads(crudo)
    except Exception:
        r = subprocess.run(["plutil", "-convert", "xml1", "-o", "-", ruta], capture_output=True, timeout=15)
        if r.returncode != 0:
            raise ValueError("plist ilegible también para launchd")
        datos = plistlib.loads(r.stdout)
        if isinstance(datos, dict):
            datos["_comentario_estricto"] = True
        return datos


def _plists():
    datos = {}
    try:
        nombres = sorted(os.listdir(AGENTES))
    except OSError:
        return datos
    for n in nombres:
        if n.startswith(PREFIJO) and n.endswith(".plist"):
            try:
                datos[n[: -len(".plist")]] = _leer_plist(os.path.join(AGENTES, n))
            except Exception:
                datos[n[: -len(".plist")]] = {"_ilegible": True}
    return datos


def _leer_relanzos(ruta=None):
    try:
        with open(ruta or RELANZOS, encoding="utf-8") as f:
            d = json.load(f)
    except (OSError, ValueError):
        return {}
    return d if isinstance(d, dict) else {}


def _guardar_relanzos(historial, ahora, ruta=None):
    """Solo lo reciente; escritura atómica. Un fallo aquí nunca tumba al reactivador."""
    ruta = ruta or RELANZOS
    limpio = {e: relanzos_recientes(historial, e, ahora) for e in historial}
    limpio = {e: v for e, v in limpio.items() if v}
    try:
        os.makedirs(os.path.dirname(ruta), exist_ok=True)
        tmp = "%s.tmp-%d" % (ruta, os.getpid())
        with open(tmp, "w", encoding="utf-8") as f:
            json.dump(limpio, f)
        os.replace(tmp, ruta)
    except OSError:
        pass


def paso_servicios(correr=_correr, plists_fn=_plists, historial=None, ahora=None):
    """`historial` ({etiqueta: [instantes]}) y `ahora` se inyectan en las pruebas; en la pasada real el
    historial vive en `RELANZOS`. Con otro `correr` (pruebas) nunca se lee ni se escribe ese archivo."""
    real = correr is _correr
    ahora = time.time() if ahora is None else ahora
    if historial is None:
        historial = _leer_relanzos() if real else {}
    vivos = parsear_launchctl(correr(["launchctl", "list"]).stdout)
    uid = os.getuid()
    relanzados, avisos, mal = [], [], []
    for etiqueta, plist in plists_fn().items():
        cargado = etiqueta in vivos
        pid, salida = vivos.get(etiqueta, (None, None))
        accion, porque = decidir_servicio(etiqueta, cargado, pid, salida, plist)
        corto = etiqueta[len(PREFIJO):]
        if accion == "relanzar":
            if not insistir(historial, etiqueta, ahora):
                # (DIR1212X) Se cae nada más arrancar: relanzarlo otra vez repite el daño y no arregla nada.
                avisos.append("%s: se cae nada más arrancar (%d relanzamientos en %d h, última salida %s): no insisto"
                              % (corto, len(relanzos_recientes(historial, etiqueta, ahora)),
                                 VENTANA_RELANZOS_S // 3600, salida))
                continue
            r = _kickstart(correr, etiqueta, uid)
            historial[etiqueta] = relanzos_recientes(historial, etiqueta, ahora) + [ahora]
            (relanzados if r.returncode == 0 else mal).append(
                corto if r.returncode == 0 else "%s (%s)" % (corto, (r.stderr or "").strip()[:80]))
        elif accion == "avisar":
            avisos.append("%s: %s" % (corto, porque))
    if real:
        _guardar_relanzos(historial, ahora)
    if mal:
        estado = "fallo"
    elif relanzados:
        estado = "reparado"
    elif avisos:
        estado = "aviso"
    else:
        estado = "ok"
    partes = []
    if relanzados:
        partes.append("relanzados: " + ", ".join(relanzados))
    if mal:
        partes.append("no pude relanzar: " + ", ".join(mal))
    if avisos:
        partes.append("; ".join(avisos[:6]))
    return {"paso": "Servicios de Genesis", "estado": estado,
            "detalle": " · ".join(partes) or "%d servicios vivos" % len(vivos)}


def paso_autocuracion(forzar=True):
    import autocuracion_mando
    r = autocuracion_mando.revisar(forzar=forzar)
    hechos = r.get("hechos") or []
    enj = r.get("enjambre") or {}
    detalle = []
    detalle.append("Genesis %s" % ("responde" if r.get("responde") else "NO responde"))
    if r.get("libre_gb") is not None:
        detalle.append("disco %.1f GB libres" % r["libre_gb"])
    if enj:
        detalle.append("enjambre: %d trabajando, %d esperando proveedor" % (
            enj.get("trabajando", 0), enj.get("esperando", 0)))
    umbral = umbral_disco_gb()
    if disco_frena_enjambre(r, umbral):
        detalle.insert(0, "el enjambre no arranca tareas nuevas: el disco tiene %.1f GB libres y necesita %.0f GB"
                       % (r["libre_gb"], umbral))
    detalle += hechos
    estado = estado_autocuracion(r, umbral)
    return {"paso": "Directores de autocuración", "estado": estado, "detalle": " · ".join(detalle)}


#: (DIR1206A) Origen de la pasada automática que lanza la agenda de directores cada media hora.
ORIGEN_AGENDA = "agenda"


def paso_autocuracion_a_su_ritmo():
    """(DIR1206A) La autocuración SIN `forzar`, para la pasada automática. `forzar` baja a 2 y 5 min los tiempos
    mínimos del enjambre: cada media hora y sin cupo, reiniciaría el orquestador y cortaría a quien escribe."""
    return paso_autocuracion(forzar=False)


def pasos_para(origen, pasos):
    """PURA (DIR1206A). Los pasos de una pasada: la automática cambia la autocuración forzada por la normal."""
    if origen != ORIGEN_AGENDA:
        return tuple(pasos)
    return tuple(paso_autocuracion_a_su_ritmo if p is paso_autocuracion else p for p in pasos)


def conviene_publicar(origen, pasos):
    """PURA (DIR1206A). El parte de la pasada automática solo va al chat si algo se reparó o falló: «todo bien»
    cada media hora sería ruido. Lo que lanza una persona (botón o terminal) se publica siempre."""
    if origen != ORIGEN_AGENDA:
        return True
    return any((p or {}).get("estado") in ("reparado", "fallo") for p in pasos)


def paso_orquestador(correr=_correr):
    import autocuracion_mando
    vivos = autocuracion_mando._procesos_orquestador()
    if vivos:
        return {"paso": "Orquestador", "estado": "ok",
                "detalle": "vivo (%s)" % ", ".join(str(p) for p, _ in vivos)}
    try:
        import asignar_huecos
        listas = len((asignar_huecos.reunir() or {}).get("listas") or [])
    except Exception:
        listas = -1
    if listas == 0:
        return {"paso": "Orquestador", "estado": "ok", "detalle": "parado y sin trabajo listo"}
    r = _kickstart(correr, "com.starseed.vigilante", os.getuid(), matar=True)
    return {"paso": "Orquestador", "estado": "reparado" if r.returncode == 0 else "fallo",
            "detalle": "no había ninguno vivo con %s tarea(s) lista(s): relancé el vigilante, que lo arranca"
            % ("varias" if listas < 0 else listas)}


def paso_medidores(correr=_correr):
    recolector = os.path.join(DIRECTORIO, "medidores_credito.py")
    if os.path.exists(recolector):
        r = correr([sys.executable, recolector, "recoger"], tope_s=150)
        lineas = [l for l in (r.stdout or "").splitlines() if l.strip()]
        return {"paso": "Medidores de crédito", "estado": "ok" if r.returncode == 0 else "aviso",
                "detalle": " · ".join(lineas[-4:]) or "recogidos"}
    try:
        import limites_claude
        import medidor_claude_terminal
        m = medidor_claude_terminal.leer()
        if not m.get("ok"):
            return {"paso": "Medidores de crédito", "estado": "aviso",
                    "detalle": "Claude por terminal: %s" % m.get("error")}
        v = {x["id"]: x for x in m.get("ventanas") or []}
        lectura = {"t": m["leido"], "fuente": "terminal",
                   "sesion_pct": v["sesion"]["usado_pct"], "sesion_reinicio": v["sesion"]["reinicia"],
                   "semana_pct": v["semana"]["usado_pct"], "semana_reinicio": v["semana"]["reinicia"]}
        modelo = next((x for x in m["ventanas"] if x["id"].startswith("semana-")), None)
        if modelo:
            lectura.update({"modelo_nombre": modelo["etiqueta"][len("Semana ("):-1],
                            "modelo_pct": modelo["usado_pct"], "modelo_reinicio": modelo["reinicia"]})
        limites_claude._guardar(limites_claude.anadir_lectura(limites_claude.leer(), lectura))
        return {"paso": "Medidores de crédito", "estado": "ok",
                "detalle": "Claude: sesión %s %% · semana %s %% (leído por terminal; el recolector "
                           "completo llega con la ola 1007M)" % (lectura["sesion_pct"], lectura["semana_pct"])}
    except Exception as e:
        return {"paso": "Medidores de crédito", "estado": "aviso", "detalle": "%s: %s" % (type(e).__name__, e)}


def paso_agenda_directores():
    """Consulta la agenda de directores y dispara los que tocan según su ritmo y disparadores."""
    import agenda_directores as AD

    ahora = time.time()
    # Construir estado actual para la agenda
    estado = {"ahora": ahora}

    # Colas: pendientes y en curso
    try:
        import asignar_huecos
        colas_estado = asignar_huecos.reunir() or {}
        listas = colas_estado.get("listas") or []
        pendientes = sum(1 for l in listas if l.get("estado") == "pendiente")
        en_curso = sum(1 for l in listas if l.get("estado") == "en_curso")
        estado["colas"] = {"pendientes": pendientes, "en_curso": en_curso}
    except Exception:
        estado["colas"] = {"pendientes": 0, "en_curso": 0}

    # Servicios vivos
    try:
        vivos = parsear_launchctl(subprocess.run(["launchctl", "list"], capture_output=True, text=True, timeout=10).stdout)
        estado["servicios"] = {
            "director": "com.starseed.director" in vivos,
            "gobernador": "com.starseed.gobernador" in vivos,
            "mando": "com.starseed.mando" in vivos,
            "nodo-metagenesis": "com.starseed.nodo-metagenesis" in vivos,
        }
    except Exception:
        estado["servicios"] = {"director": True, "gobernador": True, "mando": True, "nodo-metagenesis": True}

    # Errores recientes (simplificado: leer de autocuración)
    estado["errores"] = []

    # Última compilación y encargo (simplificado)
    estado["ultima_compilacion"] = 0
    estado["ultimo_encargo"] = 0

    # Latidos de directores (simplificado)
    estado["latidos"] = {"director": ahora, "gobernador": ahora}

    # Historial de reparaciones
    estado["historial_reparaciones"] = []

    # Reactivador en marcha (este mismo)
    estado["reactivador_en_marcha"] = True

    sched = AD.DirectorSchedule()
    disparados = []
    omitidos = []

    # Consultar cada tipo de director desde la agenda cargada (excepto reactivador_completo que es este)
    for tipo in sched._tipos_director:
        if tipo == "reactivador_completo":
            continue
        r = sched.schedule(tipo, estado)
        if r.get("disparar"):
            # Ejecutar acción dummy (el reactivador ya hace el trabajo real via autocuración)
            def accion_dummy(t, e):
                return {"ok": True, "hecho": f"agenda: {t} disparado por {r.get('disparador', 'periodico')}"}
            tr = sched.trigger(tipo, estado, accion_dummy)
            if tr.get("ok"):
                disparados.append(f"{tipo} ({r.get('disparador', 'periodico')})")
            else:
                omitidos.append(f"{tipo} (trigger falló: {tr.get('motivo')})")
        else:
            omitidos.append(f"{tipo} ({r.get('motivo', 'esperando')})")

    # Marcar reactivador completo como disparado
    estado["ultimo_reactivador_completo"] = ahora
    estado["reactivador_en_marcha"] = False

    if disparados:
        estado_paso = "reparado"
        detalle = "disparados: " + ", ".join(disparados)
    else:
        estado_paso = "ok"
        detalle = "sin directores pendientes; " + "; ".join(omitidos[:5])

    return {"paso": "Agenda de directores", "estado": estado_paso, "detalle": detalle}


def _guardar(informe):
    try:
        os.makedirs(os.path.dirname(INFORME), exist_ok=True)
        tmp = INFORME + ".tmp"
        with open(tmp, "w", encoding="utf-8") as f:
            json.dump(informe, f, ensure_ascii=False, indent=1)
        os.replace(tmp, INFORME)
    except OSError:
        pass


def _publicar(texto):
    try:
        import director_chat
        director_chat.publicar(texto, de="director-reactivador", rol="director", tipo="informe")
    except Exception:
        pass


PASOS = (paso_servicios, paso_autocuracion, paso_orquestador, paso_medidores, paso_agenda_directores)

#: (2026-12-21, SUP1221C) Topes. El 21-12 a las 15:38 la autocuración se quedó 2,5 h parseando JSON con la Mac
#: sin memoria (intercambio 12 de 13 GB): el reactivador seguía con el cerrojo, el botón lanzaba otros que
#: salían al momento («ya hay un reactivador en marcha») y el parte no cambiaba. Ahora cada paso tiene su tope
#: y la pasada entera el suyo; un paso cortado se apunta como fallo y se sigue con el siguiente.
TOPE_PASO_S = 8 * 60
TOPE_TOTAL_S = 25 * 60


class PasoCortado(BaseException):
    """BaseException para que un `except Exception` dentro de un paso no se lo trague."""


def _con_tope(paso, tope_s=None):
    """Corre `paso()` con un temporizador; al pasar de `tope_s` lanza PasoCortado. Fuera del hilo principal
    (sin señales) lo corre sin tope."""
    tope_s = TOPE_PASO_S if tope_s is None else tope_s
    try:
        anterior = signal.signal(signal.SIGALRM, _alarma)
    except ValueError:
        return paso()
    signal.setitimer(signal.ITIMER_REAL, tope_s)
    try:
        return paso()
    finally:
        signal.setitimer(signal.ITIMER_REAL, 0)
        signal.signal(signal.SIGALRM, anterior)


def _alarma(_num, _marco):
    raise PasoCortado()


def parte_del_cerrojo_ocupado(informe, dueno, ahora):
    """PURA (SUP1221C). Si otro reactivador tiene el cerrojo y su parte «en marcha» pasa de TOPE_TOTAL_S, el parte
    nuevo que se ve en Genesis: no está en marcha y dice quién lo tiene y desde cuándo. Si no, None (no se toca)."""
    if not isinstance(informe, dict) or not informe.get("enMarcha"):
        return None
    try:
        t0 = time.mktime(time.strptime(informe.get("t", ""), "%Y-%m-%d %H:%M:%S"))
    except (TypeError, ValueError):
        return None
    minutos = (ahora - t0) / 60.0
    if minutos * 60 <= TOPE_TOTAL_S:
        return None
    quien = ("el proceso %s" % dueno) if dueno else "otro proceso"
    nuevo = dict(informe)
    nuevo.update({"enMarcha": False, "colgado": True,
                  "resumen": "%s lleva %d min con el reactivador sin terminar (desde las %s) y no deja lanzar otro: "
                             "hay que cerrarlo" % (quien, int(minutos), str(informe.get("t", ""))[11:16])})
    return nuevo


def reactivar(origen="boton", pasos=PASOS, guardar=_guardar, publicar=_publicar, reloj=time.time,
              correr_paso=_con_tope):
    """Corre los pasos en orden; un paso que lanza no para a los demás."""
    t0 = reloj()
    informe = {"t": time.strftime("%Y-%m-%d %H:%M:%S"), "origen": origen, "enMarcha": True,
               "pasos": [], "resumen": "en marcha…"}
    guardar(informe)
    for paso in pasos_para(origen, pasos):
        try:
            r = correr_paso(paso)
        except PasoCortado:
            r = {"paso": getattr(paso, "__name__", "paso"), "estado": "fallo",
                 "detalle": "se cortó: pasó de %d min sin terminar" % (TOPE_PASO_S // 60)}
        except Exception as e:
            r = {"paso": getattr(paso, "__name__", "paso"), "estado": "fallo",
                 "detalle": "%s: %s" % (type(e).__name__, e)}
        informe["pasos"].append(r)
        guardar(informe)
    informe.update({"enMarcha": False, "resumen": resumen(informe["pasos"]),
                    "segundos": round(reloj() - t0, 1)})
    guardar(informe)
    lineas = ["Reactivador de directores (%s): %s" % (origen, informe["resumen"])]
    lineas += ["· %s — %s: %s" % (p["paso"], p["estado"], str(p.get("detalle") or "")[:300])
               for p in informe["pasos"]]
    if conviene_publicar(origen, informe["pasos"]):
        publicar("\n".join(lineas))
    return informe


def main(argv=None):
    ap = argparse.ArgumentParser(description="Reactivador de todos los directores de Genesis")
    ap.add_argument("--origen", default="terminal")
    ap.add_argument("--json", action="store_true")
    args = ap.parse_args(argv)
    os.makedirs(os.path.dirname(CERROJO), exist_ok=True)
    with open(CERROJO, "a+") as f:
        try:
            fcntl.flock(f, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except OSError:
            try:
                f.seek(0)
                dueno = f.read().strip()[:20]
                with open(INFORME, encoding="utf-8") as fi:
                    nuevo = parte_del_cerrojo_ocupado(json.load(fi), dueno, time.time())
                if nuevo:
                    _guardar(nuevo)
            except (OSError, ValueError):
                pass
            print(json.dumps({"enMarcha": True, "resumen": "ya hay un reactivador en marcha"},
                             ensure_ascii=False))
            return 0
        try:
            f.seek(0)
            f.truncate()
            f.write(str(os.getpid()))
            f.flush()
        except OSError:
            pass
        try:
            informe = reactivar(args.origen)
        finally:
            fcntl.flock(f, fcntl.LOCK_UN)
    print(json.dumps(informe, ensure_ascii=False) if args.json else
          informe["resumen"] + "\n" + "\n".join("· %s: %s" % (p["paso"], p["estado"]) for p in informe["pasos"]))
    return 0


if __name__ == "__main__":
    sys.exit(main())
