#!/usr/bin/env python3
"""Sonda de Cloudroom para el catálogo de medios del enjambre."""
from __future__ import annotations
import json, os, re, shutil, subprocess, sys, time

def cli_path(env=None, which=shutil.which):
    env = env or os.environ
    ruta = env.get("CLOUDROOM_CLI")
    return ((ruta if ruta and os.path.isfile(ruta) else which(ruta) if ruta else "") or which("room-cli")
            or (os.path.expanduser("~/.local/bin/room-cli") if os.path.isfile(os.path.expanduser("~/.local/bin/room-cli")) else "")
            or cli_en_la_app())


#: (DIR1201M) Cloudroom 180 movió room-cli de node_modules/bb-app/host-daemon a node_modules/room-runtime/host-daemon
#: y el enlace ~/.local/bin/room-cli quedó roto: la sonda decía «app sin instalar» con la app instalada y 50 hilos libres.
APP_CLOUDROOM = "/Applications/Cloudroom.app/Contents/Resources/app.asar.unpacked/node_modules"


def cli_en_la_app(base=None, glob_fn=None):
    """Busca room-cli dentro de la app (cualquier paquete `*/host-daemon/dist/room-cli`); "" si no está."""
    import glob as _glob
    base = base or APP_CLOUDROOM
    candidatos = sorted((glob_fn or _glob.glob)(os.path.join(base, "*", "host-daemon", "dist", "room-cli")))
    return next((c for c in candidatos if os.path.isfile(c)), "")

#: (1103) Tope de cada orden de `room-cli`: `status` tarda 12 s con la Mac tranquila y más de 15 s con la Mac cargada.
TOPE_CLI_S = int(os.environ.get("STARSEED_CLOUDROOM_TOPE_S", "45") or 45)
#: Tope para reintento tras TimeoutExpired (doble del normal).
TOPE_CLI_REINTENTO_S = TOPE_CLI_S * 2
#: Enfriamiento tras timeout persistente de la Mac (5 min).
ENFRIAR_MAC_TARDO_S = 5 * 60
MOTIVO_MAC_TARDO = "la Mac tardó (timeout room-cli)"


def _contar_hilos_reutilizables(hilos):
    """PURA: cuenta hilos 'idle', 'completed', 'error' que se pueden reutilizar."""
    if not isinstance(hilos, dict):
        return 0, 0
    threads = hilos.get("threads") or hilos.get("data") or []
    reutilizables = 0
    ocupados = 0
    for h in threads:
        if not isinstance(h, dict):
            continue
        status = str(h.get("status") or "").strip().lower()
        if status in ("idle", "completed", "complete", "done", "finished", "error", "failed"):
            reutilizables += 1
        elif status in ("running", "working", "busy", "queued", "starting", "pending", "in_progress", "active"):
            ocupados += 1
    return reutilizables, ocupados


def _extraer_fecha_reset_429(error):
    """PURA: extrae la fecha de reset del mensaje 429 mensual («resets [on] 2026-12-24»); None si no la trae."""
    m = re.search(r"\bresets?\b[^\d\n]{0,20}(\d{4}-\d{2}-\d{2})", str(error or ""), re.I)
    return m.group(1) if m else None


#: (CLR1205C) «HTTP 429: You started 10 new cloud threads this month»: el tope de HILOS NUEVOS de la cuenta,
#: no el 429 de un modelo (ese se arregla con otro modelo; este no, y no se reintenta).
TOPE_HILOS_MES = re.compile(r"\bcloud threads?\b[^\n]{0,40}\bmonth", re.I)


def es_tope_mensual(error):
    """PURA (CLR1205C): ¿el error es el tope mensual de hilos nuevos de la nube?"""
    return bool(TOPE_HILOS_MES.search(str(error or "")))


def anotar_tope(uso, error, ahora):
    """PURA (CLR1205C): copia de `uso` con `tope_mensual_hasta`. Si el mensaje no trae la fecha (el medido el 05-12
    no la traía) se anota mañana, marcado como estimado: un solo intento al día en vez de uno por pasada."""
    uso = dict(uso) if isinstance(uso, dict) else {}
    fecha = _extraer_fecha_reset_429(error)
    if fecha:
        uso["tope_mensual_hasta"] = fecha
        uso.pop("tope_mensual_estimado", None)
    else:
        d = time.localtime(ahora)
        manana = time.mktime((d.tm_year, d.tm_mon, d.tm_mday + 1, 12, 0, 0, 0, 0, -1))
        uso["tope_mensual_hasta"] = time.strftime("%Y-%m-%d", time.localtime(manana))
        uso["tope_mensual_estimado"] = True
    return uso


def _tardo_la_mac(motivo):
    """PURA (CLR1205C): ¿lo que falló fue que `room-cli` no contestó a tiempo (la Mac cargada), y no Cloudroom?"""
    return "TimeoutExpired" in str(motivo or "") or "la Mac tardó" in str(motivo or "")


def _texto_creditos(nube, uso, ahora):
    """PURA (CLR1205C): « · créditos 151/1000 (849 libres)», de `cloud status` si los trae o de la última lectura de
    `room-cli usage` (`uso["creditos"]`) mientras su ciclo no se haya reiniciado; "" si no se sabe."""
    usados, total = (nube.get("creditsUsed"), nube.get("creditsTotal")) if isinstance(nube, dict) else (None, None)
    if usados is None or total is None:
        c = uso.get("creditos") if isinstance(uso.get("creditos"), dict) else {}
        try:
            import cloudroom_creditos_dia as CD
            fin = CD._fecha_reinicio(c.get("reinicia"))
            if ahora - float(c.get("t") or 0) > VIGENCIA_OK_S or (fin and fin.timestamp() <= ahora):
                return ""
        except (ImportError, TypeError, ValueError):
            return ""
        usados, total = c.get("usado"), c.get("limite")
    try:
        return " · créditos %d/%d (%d libres)" % (usados, total, max(0, total - usados))
    except TypeError:
        return ""


def _texto_tope(uso, ahora):
    """PURA (CLR1205C): « · tope mensual hasta AAAA-MM-DD» solo mientras dura; "" si no hay o ya pasó."""
    hasta = str(uso.get("tope_mensual_hasta") or "").strip()[:10]
    if not hasta or hasta <= time.strftime("%Y-%m-%d", time.localtime(ahora)):
        return ""
    if uso.get("tope_mensual_estimado"):
        return " · tope mensual de hilos nuevos (sin fecha: se vuelve a probar el %s)" % hasta
    return " · tope mensual hasta %s" % hasta


def _nombres_maquinas_propias(maquinas):
    """PURA (CLR1212As): los NOMBRES de las máquinas propias conectadas (A1, Maggabox…): las remotas por
    `ssh` y `starseed-maggabox`. La Mac local (`darwin`/`local`) no cuenta: está en su tope y no se le da
    trabajo desde la nube. Acepta la lista de `room-cli machine list` o su envoltorio `{machines|data}`."""
    lista = (maquinas if isinstance(maquinas, list)
             else (maquinas or {}).get("machines", (maquinas or {}).get("data")) if isinstance(maquinas, dict) else [])
    propias = []
    for m in lista or []:
        if not isinstance(m, dict) or str(m.get("status") or "").strip().lower() != "connected":
            continue
        nombre = str(m.get("name") or m.get("id") or "").strip()
        if not nombre:
            continue
        proveedor = str(m.get("machineProviderId") or "").strip().lower()
        plataforma = str(m.get("platform") or "").strip().lower()
        if nombre == "starseed-maggabox" or (proveedor == "ssh" and plataforma != "darwin"):
            if nombre not in propias:
                propias.append(nombre)
    return sorted(propias)


def interpretar(local, nube, hilos=None, errores=(), maquinas=None, uso=None, extra=(None, None)):
    """Interpreta respuestas JSON y errores de `room-cli`. `uso`: lo recordado de Cloudroom (por defecto, su archivo).
    `extra`: (hilos reutilizables, máquinas propias) contados aparte: `thread count` solo trae el número de hilos.

    (CLR1212As) Los hilos reutilizables y las máquinas propias cuentan como capacidad: con el tope
    mensual de hilos nuevos agotado (429) o un fallo pasajero de `cloud status`, el medio sigue usable
    mientras haya dónde dar trabajo. La Mac local nunca se cuenta como propia."""
    capacidad = "100 agentes en la nube / 30 días (plan gratis)"
    motivo = next((str(e) for e in errores if e), "")
    if local is None and isinstance(nube, dict) and (nube.get("ready") or nube.get("account")):
        local = {}
    if local is None:
        return medio("no_disponible", motivo or "app sin instalar", capacidad, "instala Cloudroom y vuelve a sondear")
    if not isinstance(local, dict):
        return medio("no_disponible", "respuesta inválida de room-cli status", capacidad)

    # (CLR1205C) Si nube es None pero hay hilos reutilizables o máquinas propias, el medio sigue usable
    reutilizables, ocupados = _contar_hilos_reutilizables(hilos)
    activos = int((hilos or {}).get("count", 0)) if isinstance(hilos, dict) else 0
    propias = len(_nombres_maquinas_propias(maquinas))
    if extra[0] is not None:
        reutilizables = extra[0]
    if extra[1] is not None:
        propias = extra[1]

    if nube is None:
        # (CLR1212As) Sin nube nueva, pero con hilos ociosos o máquinas propias, el medio sirve.
        if not (reutilizables > 0 or propias):
            return medio("requiere_alex", motivo or "Cloudroom no contestó",
                         capacidad, "si la app pide sesión, inicia sesión en ella cuando quieras usarla")
    else:
        if not isinstance(nube, dict):
            return medio("no_disponible", "respuesta inválida de room-cli cloud status", capacidad)
        login = nube.get("authenticated", nube.get("logged_in", nube.get("signed_in")))
        login = bool(login or nube.get("user") or nube.get("account"))
        if not login:
            return medio("requiere_alex", "sin iniciar sesión en Cloudroom", capacidad, "inicia sesión en la app Cloudroom")

    uso = leer_uso() if uso is None else uso
    ahora = time.time()
    for e in errores:
        if es_tope_mensual(e):
            uso = anotar_tope(uso, e, ahora)
            break
    tareas_hoy = 0
    try:
        from cloudroom_lanzar import leer_registro as leer_registro_hilos
        registro = leer_registro_hilos()
        medianoche = time.mktime(time.localtime(ahora)[:3] + (0, 0, 0, 0, 0, -1))
        tareas_hoy = sum(1 for x in registro if isinstance(x, dict) and x.get("t", 0) >= medianoche)
    except Exception:
        pass
    tareas_str = " · %d tarea(s) hoy" % tareas_hoy if tareas_hoy else ""

    detalle = "cuenta conectada · %d hilo(s) abierto(s)" % activos
    if reutilizables:
        detalle += " · %d reutilizable(s)" % reutilizables
    if propias:
        detalle += " · %d máquina(s) propia(s)" % propias
    detalle += _texto_creditos(nube, uso, ahora) + _texto_tope(uso, ahora) + tareas_str

    return medio("usable", detalle, capacidad)

def medio(estado, detalle, capacidad, siguiente=""):
    return {"id":"cloudroom", "nombre":"Cloudroom", "estado":estado, "detalle":detalle,
            "capacidad":capacidad, "siguiente_paso":siguiente}

APP_CLOUDROOM = "/Applications/Cloudroom.app"
BIN_CLOUDROOM = APP_CLOUDROOM + "/Contents/MacOS/Cloudroom"
#: (DIR1129F) Lo que la dirección recuerda de su uso de Cloudroom: si la abrió ella, hasta cuándo no
#: merece la pena volver a mirar y cuándo contestó bien por última vez. Nunca claves ni datos de la cuenta.
ESTADO_USO = os.path.expanduser("~/.starseed/cloudroom-uso.json")
#: Tras una pasada en la que no cupo nada (sin modelos, sin cupo…), no se vuelve a abrir en este rato.
ENFRIAR_S = 60 * 60
#: Si lo que falta es que Maggasukha inicie sesión, abrirla cada hora no arregla nada.
ENFRIAR_SESION_S = 12 * 3600
#: La cuenta se da por buena, con la app cerrada, si contestó bien hace menos de esto.
VIGENCIA_OK_S = 7 * 86400
#: (ENT1129B) Sin ningún hilo activo durante este rato, la app que abrió la dirección se cierra.
OCIO_S = int(os.environ.get("STARSEED_CLOUDROOM_OCIO_S", "600") or 600)
CAPACIDAD = "100 agentes en la nube / 30 días (plan gratis)"


def leer_uso(ruta=None):
    try:
        with open(ruta or ESTADO_USO, encoding="utf-8") as f:
            d = json.load(f)
        return d if isinstance(d, dict) else {}
    except (OSError, ValueError):
        return {}


def leer_registro_hilos(ruta=None):
    """Lee el registro de hilos de Cloudroom (~/.starseed/cloudroom-hilos.json)."""
    try:
        import cloudroom_lanzar as CL
        ruta = ruta or CL.REGISTRO
        with open(ruta, encoding="utf-8") as f:
            d = json.load(f)
        return d if isinstance(d, list) else []
    except (OSError, ValueError, ImportError):
        return []


def guardar_uso(d, ruta=None):
    ruta = ruta or ESTADO_USO
    try:
        os.makedirs(os.path.dirname(ruta), exist_ok=True)
        tmp = "%s.%d.tmp" % (ruta, os.getpid())
        with open(tmp, "w", encoding="utf-8") as f:
            json.dump(d, f, ensure_ascii=False)
        os.replace(tmp, ruta)
        return True
    except OSError:
        return False


def app_abierta(run=subprocess.run):
    """¿Está abierta la app? Pregunta al sistema sin despertarla ni mandarle nada. Si no se puede
    saber (otro sistema, fallo), se supone que sí: la sonda sigue como siempre."""
    if sys.platform != "darwin" or not os.path.isdir(APP_CLOUDROOM):
        return True
    try:
        p = run(["osascript", "-e", 'application "Cloudroom" is running'], capture_output=True, text=True, timeout=10)
        return (p.stdout or "").strip().lower() != "false" if p.returncode == 0 else True
    except (OSError, subprocess.TimeoutExpired):
        return True


def abrir_app(run=subprocess.run, anotar=True, ahora=None):
    """(DIR1126K, 26-11) Si `room-cli` no contesta es casi siempre porque la app está cerrada: la
    dirección la abre ella misma en segundo plano (`open -g`, sin quitarle el foco) y vuelve a
    preguntar; nunca se le pide a él.

    (DIR1129F, 29-11) Maggasukha: «no tiene caso que MetaGenesis abra Cloudroom si no lo va a usar o si
    ya no tiene créditos y lo deje en segundo plano encendido gastando capacidad y memoria; no se debe
    abrir lo que no se usa». Ahora solo se llama cuando hay trabajo que darle (`decidir_uso`), queda
    anotado que la abrió la dirección y `tras_la_pasada` la cierra cuando ya no hace falta."""
    if sys.platform != "darwin" or not os.path.isdir(APP_CLOUDROOM):
        return False
    try:
        estaba = app_abierta(run)
        run(["open", "-g", "-a", "Cloudroom"], capture_output=True, text=True, timeout=20)
        if anotar and not estaba:  # si la tenía abierta él, no es nuestra: no se cierra después
            e = leer_uso()
            e["abierta_por_direccion"] = e["ultima_actividad"] = float(time.time() if ahora is None else ahora)
            guardar_uso(e)
        return True
    except (OSError, subprocess.TimeoutExpired):
        return False


def _pid_principal(run=subprocess.run):
    """El proceso principal de la app (el que no lleva argumentos), sin tocar ayudantes ni agentes."""
    try:
        p = run(["ps", "-axo", "pid=,args="], capture_output=True, text=True, timeout=10)
    except (OSError, subprocess.TimeoutExpired):
        return None
    for linea in (p.stdout or "").splitlines():
        pid, _, args = linea.strip().partition(" ")
        if args.strip() == BIN_CLOUDROOM and pid.isdigit():
            return int(pid)
    return None


def cerrar_app(run=subprocess.run, esperar=time.sleep, matar=os.kill, carpetas=None, app_abierta_func=None):
    """Cierra la app con educación: se lo pide; y si en unos segundos sigue ahí, la señal normal de
    terminar a su proceso principal (nunca a la fuerza). Devuelve si quedó cerrada.
    
    `carpetas` es un dict opcional con claves: 'carpeta', 'agentes', 'apagados_dir' (para testing).
    `app_abierta_func` es una función para testear (cambia app_abierta con return_value=False)."""
    app_abierta = app_abierta_func or globals().get("app_abierta", lambda r: True)
    if sys.platform != "darwin" or not os.path.isdir(APP_CLOUDROOM):
        return False
    try:
        run(["osascript", "-e", 'tell application "Cloudroom" to quit'], capture_output=True, text=True, timeout=15)
    except (OSError, subprocess.TimeoutExpired):
        pass
    for _ in range(5):  # con la Mac cargada tarda más de 6 s en irse (medido el 29-11)
        esperar(2)
        if not app_abierta(run):
            return True
    pid = _pid_principal(run)
    if pid:
        try:
            matar(pid, 15)
        except OSError:
            pass  # ya se había ido entre la pregunta y la señal: se comprueba abajo
        for _ in range(3):
            esperar(2)
            if not app_abierta(run):
                return True
    return not app_abierta(run)


#: (DIR1129H) El ayudante que Cloudroom deja en el sistema («Independent localhost previews and Mac access»): un agente
#: de launchd con KeepAlive que sigue vivo con la app cerrada y se vuelve a instalar cada vez que la app arranca.
CARPETA_AYUDANTE = os.path.expanduser("~/.gui-cloudroom/cloudroom-preview")
PYTHON_CLOUDROOM = APP_CLOUDROOM + "/Contents/Resources/app.asar.unpacked/node_modules/bb-app/server/dist/assets/python/bin/python3"
ARCHIVO_ACCESO_MAC = os.path.expanduser("~/.gui-cloudroom/cloudroom-mac-access.json")
AGENTES_SISTEMA = os.path.expanduser("~/Library/LaunchAgents")
PREFIJO_AYUDANTE = "dev.cloudroom.preview."
#: Carpeta donde se guardan los plist de agentes apagados (nunca se borran)
APAGADOS_DIR = os.path.expanduser("~/.starseed/cloudroom-agentes-apagados/")


def nivel_acceso_mac(ruta=None):
    """El nivel de «Mac access» que guardó la app: cuánto pueden hacer en este Mac los agentes de la nube de
    Cloudroom (off, read-only, ask, full). None si no se puede leer."""
    try:
        with open(ruta or ARCHIVO_ACCESO_MAC, encoding="utf-8") as f:
            d = json.load(f)
        nivel = d.get("level", "full" if d.get("enabled") is True else "off") if isinstance(d, dict) else None
        return nivel if nivel in ("off", "read-only", "ask", "full") else None
    except (OSError, ValueError):
        return None


def ayudantes_instalados(carpeta=None):
    """Etiquetas de los ayudantes de Cloudroom que tienen su plist en LaunchAgents."""
    try:
        return sorted(n[:-6] for n in os.listdir(carpeta or AGENTES_SISTEMA)
                      if n.startswith(PREFIJO_AYUDANTE) and n.endswith(".plist"))
    except OSError:
        return []


def apagar_ayudante(run=subprocess.run, nivel=None, carpeta=None, python=None, agentes=None, apagados_dir=None):
    """(DIR1129H) Para el ayudante del sistema de Cloudroom cuando nadie lo usa. Devuelve lo que hizo:
    "parado", "no hay", "se queda (acceso al Mac: <nivel>)" o "no pude (<motivo>)". Nunca falla.

    Maggasukha, 29-11: «no se debe abrir lo que no se usa». MetaGenesis lanza hilos en la nube de Cloudroom que
    trabajan sobre una COPIA del repo y entregan por rama: no necesitan entrar en este Mac. Con el acceso al Mac
    apagado, el ayudante solo sirve para vistas previas que nadie mira; se le pide parar con la orden de la propia
    app (`client.py pause`: lo descarga de launchd y quita su plist). La app lo vuelve a instalar al abrirse.
    Si el acceso al Mac está encendido (lo encendió él en la barra lateral de Cloudroom), no se toca."""
    try:
        nivel = nivel_acceso_mac() if nivel is None else nivel
        if nivel != "off":
            return "se queda (acceso al Mac: %s)" % (nivel or "sin leer")
        carpeta = carpeta or CARPETA_AYUDANTE
        agentes = agentes or AGENTES_SISTEMA
        etiquetas = ayudantes_instalados(agentes)
        if not etiquetas:
            return "no hay"
        python, cliente = python or PYTHON_CLOUDROOM, os.path.join(carpeta, "client.py")
        if os.path.isfile(python) and os.path.isfile(cliente):
            p = run([python, "-B", "-E", "-s", cliente, "pause", carpeta], capture_output=True, text=True, timeout=40)
            if p.returncode == 0:
                return "parado"
        # Sin la orden de la app (o falló): se descarga de launchd; su plist se queda como estaba.
        uid, fallos = os.getuid(), 0
        for etiqueta in etiquetas:
            p = run(["launchctl", "bootout", "gui/%d/%s" % (uid, etiqueta)], capture_output=True, text=True, timeout=20)
            fallos += 1 if p.returncode not in (0, 3, 113) else 0  # 3 y 113: ya no estaba cargado
        # Mover los plist apagados a la carpeta de historial (nunca borrarlos)
        apagados_dir = apagados_dir or APAGADOS_DIR
        if fallos == 0 and etiquetas:
            os.makedirs(apagados_dir, exist_ok=True)
            for etiqueta in etiquetas:
                origen = os.path.join(agentes, etiqueta + ".plist")
                if os.path.isfile(origen):
                    destino = os.path.join(apagados_dir, "%s.plist" % etiqueta)
                    shutil.move(origen, destino)
        return "parado" if not fallos else "no pude (launchctl)"
    except (OSError, subprocess.TimeoutExpired) as e:
        return "no pude (%s)" % type(e).__name__


def reposo(ahora=None, uso=None):
    """PURA (con `uso` dado): el medio cuando la app está cerrada y no hay nada que darle. Si la cuenta
    contestó bien hace poco, sigue contando como usable: se abrirá sola cuando haya trabajo."""
    ahora = time.time() if ahora is None else ahora
    uso = leer_uso() if uso is None else uso
    try:
        hace = ahora - float(uso.get("ultimo_ok") or 0)
    except (TypeError, ValueError):
        hace = float("inf")
    if 0 <= hace < VIGENCIA_OK_S:
        cuando = "hace %d h" % (hace // 3600) if hace >= 3600 else "hace un momento"
        m = medio("usable", "en reposo: app cerrada, se abre sola cuando haya trabajo que darle (cuenta comprobada %s)" % cuando,
                  CAPACIDAD)
        # (CLR1205C) Con la app cerrada el panel sigue diciendo lo último que se supo: hilos, créditos y tope.
        if uso.get("reutilizables"):
            m["detalle"] += " · %d reutilizable(s)" % int(uso["reutilizables"])
        m["detalle"] += _texto_creditos(None, uso, ahora) + _texto_tope(uso, ahora)
    else:
        m = medio("no_disponible", "app cerrada: la dirección la abre cuando haya trabajo que darle", CAPACIDAD)
    m["reposo"] = True
    return m


def decidir_uso(aplicar, elegibles, ahora, cr, uso=None, abiertos_extra=0):
    """¿Hay AHORA algo que darle o que seguirle? → {"abrir": bool, "motivo": str}. Nunca falla.

    Se abre solo si hay hilos abiertos que seguir, o si hay tareas que darle Y caben (sin pausa del
    medio, con cupo según el registro local, y sin que la última vez dijera que no cabía nada).

    (CLR1212As) Aunque el ritmo diario diga «sin cupo», si la última sonda dejó hilos reutilizables
    o máquinas propias conectadas, hay dónde darle trabajo: se abre igual."""
    try:
        registro = cr.leer_registro()
        if cr.abiertos(registro) or int(abiertos_extra or 0) > 0:  # (CLR1214A) también los hilos de sueños
            return {"abrir": bool(aplicar), "motivo": "hay hilos abiertos que seguir"}
        if not aplicar:
            return {"abrir": False, "motivo": "solo comprobando"}
        n = len(list(elegibles or []))
        if not n:
            return {"abrir": False, "motivo": "no hay tareas que darle"}
        pausa = cr.pausa_por_medio(registro, ahora)
        if pausa:
            return {"abrir": False, "motivo": pausa}
        r = cr.ritmo(registro, ahora, potenciado=cr._potenciado())
        uso = leer_uso() if uso is None else uso
        if not isinstance(uso, dict):
            uso = {}
        if int(r.get("hoy") or 0) <= 0:
            # (CLR1212As) Aunque el ritmo diario diga «sin cupo», si la última sonda dejó hilos ociosos
            # reutilizables o máquinas propias conectadas, hay dónde darle trabajo: se abre igual.
            if not (int(uso.get("reutilizables") or 0) > 0 or int(uso.get("maquinas_propias") or 0) > 0):
                return {"abrir": False, "motivo": str(r.get("motivo") or "sin cupo")}
        try:
            hasta = float(uso.get("enfriar_hasta") or 0)
        except (TypeError, ValueError):
            hasta = 0.0
        if ahora < hasta:
            return {"abrir": False, "motivo": "%s · se vuelve a mirar a las %s" % (
                str(uso.get("enfriar_motivo") or "la última vez no cupo nada")[:320],
                time.strftime("%H:%M", time.localtime(hasta)))}
        return {"abrir": True, "motivo": "hay %d tarea(s) que darle" % n}
    except Exception as e:  # noqa: BLE001 — ante la duda, no se abre nada
        return {"abrir": False, "motivo": "no pude decidir (%s)" % type(e).__name__}


def _cero_por_las_tareas(motivo):
    """PURA (CLR1212As): ¿el «0 lanzadas» fue porque las tareas no caben (privadas, dependencias o ya
    lanzadas) y no por el medio? Entonces no se enfría: en la próxima pasada puede haber otras que sí."""
    m = str(motivo or "").strip().lower()
    return m.startswith("no hay tareas cedibles") or ("ninguna de las" in m and "cedible(s) cabe" in m)


def tras_la_pasada(lanzado, cr, ahora, cerrar=None, ruta=None, apagar=None, abiertos_extra=0):
    """Después de usarla: si no cupo nada, no se vuelve a abrir en un rato; y si la abrió la dirección
    y no queda ningún hilo que seguir, se cierra. Devuelve lo que hizo ("cerrada", "abierta", "")."""
    try:
        uso = leer_uso(ruta)
        lanzado = lanzado if isinstance(lanzado, dict) else {}
        lanzadas, motivo = list(lanzado.get("lanzadas") or []), str(lanzado.get("motivo") or "")
        if lanzadas:
            uso.pop("enfriar_hasta", None)
            uso.pop("enfriar_motivo", None)
        elif motivo:
            # (CLR1212As) «0 lanzadas» porque las tareas no caben no es culpa del medio: no se enfría.
            if _cero_por_las_tareas(motivo):
                uso.pop("enfriar_hasta", None)
                uso.pop("enfriar_motivo", None)
            elif _tardo_la_mac(motivo):
                # (CLR1205C) La sonda ya enfriaba 5 min, pero esto lo pisaba con 1 h y «no disponible (…)».
                uso["enfriar_hasta"] = ahora + ENFRIAR_MAC_TARDO_S
                uso["enfriar_motivo"] = MOTIVO_MAC_TARDO
            else:
                uso["enfriar_hasta"] = ahora + (ENFRIAR_SESION_S if motivo.startswith("sin sesión") else ENFRIAR_S)
                uso["enfriar_motivo"] = motivo[:320]
        hecho = ""
        if uso.get("abierta_por_direccion"):
            if cr.abiertos(cr.leer_registro()) or lanzadas or int(abiertos_extra or 0) > 0 or os.environ.get("STARSEED_CLOUDROOM_NO_CERRAR"):
                uso["ultima_actividad"] = ahora  # con hilos que seguir, el reloj del ocio vuelve a cero
                hecho = "abierta"
            else:
                try:
                    desde = float(uso.get("ultima_actividad") or uso["abierta_por_direccion"])
                except (TypeError, ValueError):
                    desde = ahora
                if ahora - desde < OCIO_S:
                    hecho = "abierta"
                elif (cerrar or cerrar_app)():
                    uso.pop("abierta_por_direccion", None)
                    uso.pop("ultima_actividad", None)
                    hecho = "cerrada"
                    # DIR1129H: y con la app, el ayudante del sistema que deja encendido (si nadie pidió acceso al Mac).
                    # Con un `cerrar` de prueba y sin `apagar`, no se toca el ayudante de verdad.
                    uso["ayudante"] = (apagar or (apagar_ayudante if cerrar is None else (lambda: "")))()
        guardar_uso(uso, ruta)
        return hecho
    except Exception:  # noqa: BLE001
        return ""


def _lectura_extra(pedir, ahora):
    """(CLR1214A) Lo que la sonda tampoco veía: (reutilizables, máquinas propias, créditos). `thread count` solo
    trae contadores (sin lista), así que `reutilizables` salía siempre 0, y `machine list` solo se pedía tras un 429
    de la sonda (el 429 llega al abrir el hilo): `decidir_uso` no tenía datos para abrir con el ritmo del día a 0.
    Solo lectura, nada de lo que devuelve sale de la Mac (solo cantidades)."""
    import cloudroom_creditos_1208 as CC
    from datetime import datetime, timezone
    reutilizables, propias, creditos = None, None, None
    try:
        import cloudroom_lanzar as CL
        lista, _e = pedir(["thread", "list"], timeout=60)
        if lista is not None:
            reutilizables = len(CL.hilos_reutilizables(lista, CL.leer_registro()))
    except Exception:  # noqa: BLE001
        pass
    maquinas, _e = pedir(["machine", "list"])
    if maquinas is not None:
        propias = len(_nombres_maquinas_propias(maquinas))
    usage, _e = pedir(["usage"])
    if isinstance(usage, dict):
        usage = usage.get("data", usage) if isinstance(usage.get("data"), dict) else usage
        c = CC.leer_creditos(usage, {}, [], datetime.fromtimestamp(ahora, timezone.utc))
        if c.get("ok"):
            creditos = {"t": ahora, "usado": c["usado"], "limite": c["limite"], "restante": c["restante"],
                        "reinicia": c["reinicia"]}
    return reutilizables, propias, creditos


def sondear(run=subprocess.run, env=None, abrir=None, esperar=time.sleep, hay_trabajo=False, abierta=None,
            leer_extra=None):
    """Pregunta a `room-cli` cómo está el medio.

    (DIR1129F) Una sonda no abre nada: con la app cerrada y sin trabajo que darle devuelve `reposo()`
    sin ejecutar ni una orden. Solo con `hay_trabajo` (lo decide `decidir_uso`) abre la app y repregunta.

    (CLR1205C) TimeoutExpired de room-cli con la Mac cargada: se reintenta una vez con más plazo
    (TOPE_CLI_REINTENTO_S). Si persiste, se enfría 5 min diciendo «la Mac tardó», no «no disponible».
    429 de tope mensual: se anota la fecha de reset y, si hay hilos reutilizables, el medio sigue usable."""
    ruta = cli_path(env)
    if not ruta:
        return interpretar(None, None, errores=("app sin instalar",))
    real = run is subprocess.run
    abierta = abierta or (app_abierta if real else (lambda: True))
    if not hay_trabajo and abrir is None and not abierta():
        if real:  # si la cerró él (o ya la cerramos), la marca de «la abrió la dirección» ya no vale
            uso = leer_uso()
            if uso.pop("abierta_por_direccion", None) is not None:
                uso.pop("ultima_actividad", None)
                guardar_uso(uso)
        return reposo()
    
    def pedir(args, timeout=TOPE_CLI_S):
        try:
            p = run([ruta, *args, "--json"], capture_output=True, text=True, timeout=timeout)
            return json.loads(p.stdout) if p.returncode == 0 else None, (p.stderr or "comando fallido").strip()
        except FileNotFoundError:
            return None, "app sin instalar"
        except (OSError, subprocess.TimeoutExpired, ValueError) as e:
            return None, type(e).__name__
    
    # Primer intento con timeout normal
    local, e1 = pedir(["status"]); nube, e2 = pedir(["cloud", "status"])
    
    # Solo con la orden real y con trabajo que darle (o si se pide expresamente): las pruebas con un
    # `run` falso no abren nada, y una sonda de rutina tampoco.
    # Solo intentamos abrir la app si `local is None` (app no corriendo). Si `local`_OK pero `nube` falla
    # (429, timeout), la app SÍ está corriendo: no la abrimos de nuevo.
    abrir = abrir or (abrir_app if real and hay_trabajo else (lambda _run: False))
    # (CLR1205C) Con la app abierta, un TimeoutExpired es la Mac cargada: no se reabre (serían hasta 9 min de esperas),
    # se va directo al reintento con más plazo.
    lenta = any("TimeoutExpired" in str(e) for e in (e1, e2) if e) and abierta()
    if local is None and not lenta and abrir(run):
        for _ in range(6):  # hasta ~30 s a que la app arranque
            esperar(5)
            local, e1 = pedir(["status"]); nube, e2 = pedir(["cloud", "status"])
            if nube is not None and local is not None:
                break
    
    # (CLR1205C) Reintento único si hubo TimeoutExpired en la primera pasada
    timeout_ocurrio = any("TimeoutExpired" in str(e) for e in (e1, e2) if e)
    if timeout_ocurrio:
        # Reintentar una vez con el doble de timeout
        local, e1 = pedir(["status"], timeout=TOPE_CLI_REINTENTO_S)
        nube, e2 = pedir(["cloud", "status"], timeout=TOPE_CLI_REINTENTO_S)
        timeout_ocurrio = any("TimeoutExpired" in str(e) for e in (e1, e2) if e)
    
    hilos, _ = pedir(["thread", "count"])
    # (CLR1212As) Con el tope mensual agotado y sin hilos ociosos, mirar si hay máquinas propias
    # (starseed-a1, starseed-maggabox): con ellas el medio sigue usable aunque la nube no dé hilos.
    reutilizables, _ocupados = _contar_hilos_reutilizables(hilos)
    error_tope = next((e for e in (e1, e2) if es_tope_mensual(e)), "")
    maquinas = None
    if error_tope and reutilizables == 0:
        maquinas, _em = pedir(["machine", "list"])
    m = interpretar(local, nube, hilos, (e1, e2), maquinas)

    # (CLR1205C) Si persiste timeout tras reintento, enfriar 5 min con motivo "la Mac tardó" (si lo que sí contestó
    # basta para trabajar, el medio sigue usable)
    if timeout_ocurrio and m.get("estado") != "usable":
        if real:
            uso = leer_uso()
            uso["enfriar_hasta"] = time.time() + ENFRIAR_MAC_TARDO_S
            uso["enfriar_motivo"] = MOTIVO_MAC_TARDO
            guardar_uso(uso)
        return medio("no_disponible", MOTIVO_MAC_TARDO, CAPACIDAD)

    # (CLR1205C) El 429 mensual se apunta con la fecha hasta la que dura
    if error_tope and real:
        guardar_uso(anotar_tope(leer_uso(), error_tope, time.time()))
    
    extra = (None, None, None)
    if leer_extra and m.get("estado") == "usable":  # (CLR1214A) opt-in: lo pide `buscar_capacidad.cloudroom`
        extra = _lectura_extra(pedir, time.time())
        # (CLR1205C) Y el panel dice eso mismo: `thread count` no trae la lista y salía «0 reutilizables» siempre.
        visto = leer_uso()
        if extra[2] is not None:
            visto["creditos"] = extra[2]
        m = interpretar(local, nube, hilos, (e1, e2), maquinas, uso=visto, extra=extra[:2])
    if real and m.get("estado") == "usable":
        uso = leer_uso()
        uso["ultimo_ok"] = time.time()
        # (CLR1212As) Lo que la sonda acaba de ver: `decidir_uso` lo usa para abrir aunque el ritmo dé 0.
        uso["reutilizables"] = reutilizables if extra[0] is None else extra[0]
        if maquinas is not None:
            uso["maquinas_propias"] = len(_nombres_maquinas_propias(maquinas))
        if extra[1] is not None:
            uso["maquinas_propias"] = extra[1]
        if extra[2] is not None:
            # (CLR1214A) créditos reales y línea base del día para el tope diario
            import cloudroom_creditos_dia as CD
            uso["creditos"] = extra[2]
            uso = CD.marcar_dia(uso, extra[2]["usado"], extra[2]["t"])
        guardar_uso(uso)
    # (CLR1201Rs) Con la orden por defecto (la sonda de verdad, sin `run` inyectado),
    # anotar qué claves hay REALMENTE en la nube (solo nombres): sin
    # GEMINI_API_KEY/GROQ_API_KEY/AIHUBMIX_API_KEY/TOKENROUTER_API_KEY, los modelos
    # de esos proveedores no caben (HTTP 400 o Pi «No API key found»). Es
    # informativo y nunca tumba la sonda; con un `run` inyectado no se ejecuta
    # ninguna orden más de las suyas (las pruebas cuentan las llamadas).
    if run is subprocess.run and env is None:
        try:
            nombres = claves_nube()
        except Exception:  # noqa: BLE001 — anotar las claves nunca tumba la sonda
            nombres = None
        if nombres is not None:
            uso = leer_uso()
            uso["claves_nube"] = nombres
            uso["claves_reales_nube"] = [n for n in nombres if n in CLAVES_REALES_NUBE]
            guardar_uso(uso)
    return m

if __name__ == "__main__":
    print(json.dumps(sondear(), ensure_ascii=False))


def clasificar_error_cloudroom(error):
    """PURA: clasifica errores de Cloudroom en tipo y motivo.
    Tipos: 'tope_mensual' | 'retirado' | 'cupo' | 'clave' | 'transitorio' | 'otro'
    Devuelve dict con: tipo, motivo, reintentar (bool)
    """
    if not error:
        return {"tipo": "otro", "motivo": "", "reintentar": False}
    
    if es_tope_mensual(error):  # (CLR1205C) ni otro intento ni otro modelo abren un hilo nuevo hasta el reinicio
        return {"tipo": "tope_mensual", "motivo": "tope mensual de hilos nuevos de la nube", "reintentar": False}

    err_str = str(error).lower()

    def http(*codigos):
        # (CLR1201Rs) Código HTTP como palabra entera: «1500 tokens» o un id «x-4040» no son un 500 ni un 404.
        return any(re.search(r"(?<![\w.])%s(?![\w.])" % c, err_str) for c in codigos)

    # Sin clave primero: «No API key found» nunca es un modelo retirado.
    if "no api key" in err_str or "missing or malformed api key" in err_str:
        return {"tipo": "clave", "motivo": "clave de API no encontrada", "reintentar": False}

    if http("404") or "model_retired" in err_str or "not found" in err_str:
        return {"tipo": "retirado", "motivo": "modelo retirado", "reintentar": True}

    if http("410") or "end of life" in err_str or "fin de vida" in err_str:
        return {"tipo": "retirado", "motivo": "modelo de fin de vida (410)", "reintentar": True}

    if http("429") or "too many requests" in err_str or "rate limit" in err_str:
        return {"tipo": "cupo", "motivo": "cupo agotado (429)", "reintentar": True}

    # (CLR1201Rs) HTTP 500 transitorio de `thread update`: se reintenta una vez a los 5 s.
    # Un timeout de la CLI es del medio, no del modelo.
    if http("500", "502", "503") or "timeoutexpired" in err_str:
        return {"tipo": "transitorio", "motivo": "error transitorio del servidor (5xx)",
                "reintentar": True}
    return {"tipo": "otro", "motivo": str(error), "reintentar": False}


#: (CLR1201Rs) Las claves que REALMENTE están en la nube (medido el 01-12 con
#: `room-cli cloud env list`, solo nombres). GEMINI/GROQ/AIHUBMIX/TOKENROUTER
#: solo aparecían en el texto del script de setup: sin su clave, Pi dice
#: «No API key found for gemini». Nunca se suben claves sin que las añada Maggasukha.
CLAVES_REALES_NUBE = ("NVIDIA_API_KEY", "XKIRO_API_KEY", "DEEPAPI_API_KEY")


def nombres_claves_nube(lista_env):
    """PURA: los NOMBRES de `cloud env list --json` ({"variables": [{"name"}]}); None si no se pudo leer."""
    d = lista_env.get("data", lista_env) if isinstance(lista_env, dict) else None
    if not isinstance(d, dict) or not isinstance(d.get("variables"), list):
        return None
    return sorted({str(v.get("name")) for v in d["variables"] if isinstance(v, dict) and v.get("name")})


def claves_nube(run=subprocess.run, cli=None, timeout=TOPE_CLI_S):
    """(CLR1201Rs) Los NOMBRES de las claves que la cuenta tiene en la nube
    (`cloud env list --json`, solo nombres); None si no se pudo leer. Nunca imprime
    valores: la nube solo devuelve nombres. La llama la sonda de verdad (sin `run`
    inyectado); con un doble pasaría a ser una orden más que las pruebas no esperan."""
    try:
        p = run([cli or cli_path(), "cloud", "env", "list", "--json"],
                capture_output=True, text=True, timeout=timeout)
        if p.returncode != 0:
            return None
        return nombres_claves_nube(json.loads(p.stdout or "null"))
    except (OSError, subprocess.TimeoutExpired, subprocess.SubprocessError, ValueError):
        return None


def actualizar_hilo(run=subprocess.run, cli=None, hilo="", harness="pi", modelo="",
                    esperar=time.sleep, timeout=TOPE_CLI_S):
    """(CLR1201Rs) `room-cli thread update HILO --provider H --model M`: cambia el modelo de un
    hilo reutilizado. Un HTTP 500 es transitorio (medido el 01-12): se reintenta UNA vez a los 5 s.
    Devuelve {"ok": bool, "error": str, "intentos": n}. Nunca lanza."""
    orden = [cli or cli_path(), "thread", "update", str(hilo),
             "--provider", harness, "--model", modelo, "--json"]
    ultimo_error = ""
    for intento in (1, 2):
        try:
            p = run(orden, capture_output=True, text=True, timeout=timeout * intento)  # el segundo, con más plazo
        except (OSError, subprocess.TimeoutExpired, subprocess.SubprocessError) as e:
            ultimo_error = type(e).__name__
            if intento == 1 and clasificar_error_cloudroom(ultimo_error)["tipo"] == "transitorio":
                esperar(5)
                continue
            return {"ok": False, "error": ultimo_error, "intentos": intento}
        if p.returncode == 0:
            return {"ok": True, "error": "", "intentos": intento}
        ultimo_error = ((p.stderr or p.stdout or "").strip().splitlines() or ["salió con %s" % p.returncode])[-1]
        if intento == 1 and clasificar_error_cloudroom(ultimo_error)["reintentar"] \
                and clasificar_error_cloudroom(ultimo_error)["tipo"] == "transitorio":
            esperar(5)
            continue
        return {"ok": False, "error": ultimo_error, "intentos": intento}
    return {"ok": False, "error": ultimo_error, "intentos": 2}
