#!/usr/bin/env python3
"""Sonda de Cloudroom para el catálogo de medios del enjambre."""
from __future__ import annotations
import json, os, shutil, subprocess, sys, time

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
#: (CLR1205C) Tope extendido para reintento tras TimeoutExpired (Mac cargada).
TOPE_CLI_REINTENTO_S = int(os.environ.get("STARSEED_CLOUDROOM_TOPE_REINTENTO_S", "90") or 90)
#: (CLR1205C) Enfriamiento corto (5 min) cuando la Mac tarda, no cuando Cloudroom falla.
ENFRIAR_MAC_TARDA_S = 5 * 60


def interpretar(local, nube, hilos=None, hilos_lista=None, errores=()):
    """PURA: interpreta respuestas JSON y errores de `room-cli`.
    
    `hilos` puede ser el resultado de `thread count` (dict con count) o de `thread list`.
    `hilos_lista` es el resultado completo de `thread list --include-archived --include-hidden`."""
    capacidad = "100 agentes en la nube / 30 días (plan gratis)"
    motivo = next((str(e) for e in errores if e), "")
    if local is None and isinstance(nube, dict) and (nube.get("ready") or nube.get("account")):
        local = {}  # (1103) el estado local tardó, pero la cuenta en la nube contesta: el medio sirve
    if local is None:
        return medio("no_disponible", motivo or "app sin instalar", capacidad, "instala Cloudroom y vuelve a sondear")
    if not isinstance(local, dict):
        return medio("no_disponible", "respuesta inválida de room-cli status", capacidad)
    if nube is None:
        return medio("requiere_alex", motivo or "Cloudroom no contestó",
                     capacidad, "si la app pide sesión, inicia sesión en ella cuando quieras usarla")
    if not isinstance(nube, dict):
        return medio("no_disponible", "respuesta inválida de room-cli cloud status", capacidad)
    login = nube.get("authenticated", nube.get("logged_in", nube.get("signed_in")))
    login = bool(login or nube.get("user") or nube.get("account"))
    if not login:
        return medio("requiere_alex", "sin iniciar sesión en Cloudroom", capacidad, "inicia sesión en la app Cloudroom")
    
    # Contar hilos activos e idle
    activos = 0
    idle = 0
    if isinstance(hilos_lista, dict):
        hilos_data = hilos_lista.get("data", hilos_lista.get("threads", []))
        if isinstance(hilos_data, list):
            for h in hilos_data:
                if isinstance(h, dict):
                    estado = str(h.get("status") or h.get("state") or "").strip().lower().replace("-", "_").replace(" ", "_")
                    if estado in ("idle",):
                        idle += 1
                    elif estado in ("running", "working", "busy", "queued", "starting", "pending", "in_progress",
                                    "active", "thinking", "streaming"):
                        activos += 1
    elif isinstance(hilos, dict):
        activos = int(hilos.get("count", 0))
    
    # Extraer créditos de la nube si están disponibles
    creditos_usados = nube.get("creditsUsed") or nube.get("usedCredits") or nube.get("usage", {}).get("used")
    creditos_total = nube.get("creditsTotal") or nube.get("totalCredits") or nube.get("plan", {}).get("credits") or 1000
    creditos_libres = creditos_total - (creditos_usados or 0) if creditos_usados is not None else None
    
    partes = ["cuenta conectada"]
    if activos:
        partes.append("%d hilo(s) activo(s)" % activos)
    if idle:
        partes.append("%d hilo(s) idle reutilizable(s)" % idle)
    if creditos_usados is not None:
        partes.append("créditos: %d/%d usados" % (creditos_usados, creditos_total))
    
    detalle = " · ".join(partes)
    m = medio("usable", detalle, capacidad)
    m["hilos_activos"] = activos
    m["hilos_idle"] = idle
    if creditos_usados is not None:
        m["creditos_usados"] = creditos_usados
        m["creditos_total"] = creditos_total
        m["creditos_libres"] = creditos_libres
    return m

def medio(estado, detalle, capacidad, siguiente=""):
    return {"id": "cloudroom", "nombre": "Cloudroom", "estado": estado, "detalle": detalle,
            "capacidad": capacidad, "siguiente_paso": siguiente}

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
    else:
        m = medio("no_disponible", "app cerrada: la dirección la abre cuando haya trabajo que darle", CAPACIDAD)
    m["reposo"] = True
    return m


def decidir_uso(aplicar, elegibles, ahora, cr, uso=None):
    """¿Hay AHORA algo que darle o que seguirle? → {"abrir": bool, "motivo": str}. Nunca falla.

    Se abre solo si hay hilos abiertos que seguir, o si hay tareas que darle Y caben (sin pausa del
    medio, con cupo según el registro local, y sin que la última vez dijera que no cabía nada)."""
    try:
        registro = cr.leer_registro()
        if cr.abiertos(registro):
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
        if int(r.get("hoy") or 0) <= 0:
            return {"abrir": False, "motivo": str(r.get("motivo") or "sin cupo")}
        uso = leer_uso() if uso is None else uso
        try:
            hasta = float(uso.get("enfriar_hasta") or 0)
        except (TypeError, ValueError):
            hasta = 0.0
        if ahora < hasta:
            return {"abrir": False, "motivo": "%s · se vuelve a mirar a las %s" % (
                str(uso.get("enfriar_motivo") or "la última vez no cupo nada")[:140],
                time.strftime("%H:%M", time.localtime(hasta)))}
        return {"abrir": True, "motivo": "hay %d tarea(s) que darle" % n}
    except Exception as e:  # noqa: BLE001 — ante la duda, no se abre nada
        return {"abrir": False, "motivo": "no pude decidir (%s)" % type(e).__name__}


def tras_la_pasada(lanzado, cr, ahora, cerrar=None, ruta=None, apagar=None):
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
            uso["enfriar_hasta"] = ahora + (ENFRIAR_SESION_S if motivo.startswith("sin sesión") else ENFRIAR_S)
            uso["enfriar_motivo"] = motivo[:160]
        hecho = ""
        if uso.get("abierta_por_direccion"):
            if cr.abiertos(cr.leer_registro()) or lanzadas:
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


def _extraer_fecha_429_mensual(error):
    """PURA: si el error 429 contiene una fecha de expiración del tope mensual, la devuelve como epoch; None si no."""
    if not error:
        return None
    import re
    # Formatos esperados: "until 2026-12-24", "reset at 2026-12-24T00:00:00Z", "monthly limit resets 2026-12-24"
    for patron in [
        r"until\s+(\d{4}-\d{2}-\d{2})",
        r"reset\s+at\s+(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z?)",
        r"monthly\s+limit\s+resets?\s+(\d{4}-\d{2}-\d{2})",
        r"resets?\s+on\s+(\d{4}-\d{2}-\d{2})",
    ]:
        m = re.search(patron, str(error), re.I)
        if m:
            try:
                fecha_str = m.group(1).replace("T", " ").replace("Z", "")
                from datetime import datetime, timezone
                if "T" in m.group(1):
                    dt = datetime.fromisoformat(fecha_str.replace("Z", "+00:00"))
                else:
                    dt = datetime.strptime(fecha_str, "%Y-%m-%d").replace(tzinfo=timezone.utc)
                return dt.timestamp()
            except (ValueError, TypeError):
                pass
    return None


def _es_429_mensual(error):
    """PURA: ¿el error 429 es por tope mensual (no por rate limit momentáneo)?"""
    if not error:
        return False
    err = str(error).lower()
    return ("429" in err or "too many requests" in err) and (
        "monthly" in err or "month" in err or "new cloud threads" in err or "started 10" in err
    )


def sondear(run=subprocess.run, env=None, abrir=None, esperar=time.sleep, hay_trabajo=False, abierta=None):
    """Pregunta a `room-cli` cómo está el medio.

    (DIR1129F) Una sonda no abre nada: con la app cerrada y sin trabajo que darle devuelve `reposo()`
    sin ejecutar ni una orden. Solo con `hay_trabajo` (lo decide `decidir_uso`) abre la app y repregunta.
    (CLR1205C) Maneja TimeoutExpired de la Mac cargada: reintenta una vez con tope extendido y, si sigue,
    enfría 5 min diciendo «la Mac tardó». Registra tope mensual 429 y hilos idle reutilizables."""
    ruta = cli_path(env)
    if not ruta:
        return interpretar(None, None, errores=("app sin instalar",))
    real = run is subprocess.run
    abierta = abierta or (app_abierta if real else (lambda: True))
    if not hay_trabajo and abrir is None and not abierta():
        if real:
            uso = leer_uso()
            if uso.pop("abierta_por_direccion", None) is not None:
                uso.pop("ultima_actividad", None)
                guardar_uso(uso)
        return reposo()
    
    uso = leer_uso()
    ahora = time.time()
    # Verificar si hay tope mensual 429 activo
    hasta_429 = float(uso.get("tope_mensual_hasta") or 0)
    if ahora < hasta_429:
        m = medio("usable", "tope mensual de hilos nuevos agotado (hasta %s) · %d hilo(s) idle reutilizable(s)" % (
            time.strftime("%d/%m %H:%M", time.localtime(hasta_429)),
            int(uso.get("hilos_idle", 0)) or 0),
            CAPACIDAD)
        m["tope_mensual_hasta"] = hasta_429
        m["hilos_idle"] = int(uso.get("hilos_idle", 0)) or 0
        return m
    
    def pedir(args, tope=TOPE_CLI_S):
        try:
            p = run([ruta, *args, "--json"], capture_output=True, text=True, timeout=tope)
            return json.loads(p.stdout) if p.returncode == 0 else None, (p.stderr or "comando fallido").strip()
        except FileNotFoundError:
            return None, "app sin instalar"
        except subprocess.TimeoutExpired:
            return None, "TimeoutExpired"
        except (OSError, ValueError) as e:
            return None, type(e).__name__
    
    def pedir_con_reintento(args):
        """Ejecuta la orden; si da TimeoutExpired, reintenta una vez con tope extendido."""
        datos, err = pedir(args)
        if err == "TimeoutExpired":
            datos, err = pedir(args, tope=TOPE_CLI_REINTENTO_S)
        return datos, err
    
    local, e1 = pedir_con_reintento(["status"])
    nube, e2 = pedir_con_reintento(["cloud", "status"])
    
    # Si hubo TimeoutExtendido en el reintento, enfriar 5 min con mensaje específico
    if e1 == "TimeoutExpired" or e2 == "TimeoutExpired":
        uso["enfriar_hasta"] = ahora + ENFRIAR_MAC_TARDA_S
        uso["enfriar_motivo"] = "la Mac tardó (room-cli timeout)"
        guardar_uso(uso)
        return medio("no_disponible", "la Mac tardó (room-cli timeout); se vuelve a sondear en 5 min", CAPACIDAD,
                     "espera 5 min y vuelve a sondear")
    
    # Solo con la orden real y con trabajo que darle (o si se pide expresamente): las pruebas con un
    # `run` falso no abren nada, y una sonda de rutina tampoco.
    abrir = abrir or (abrir_app if real and hay_trabajo else (lambda _run: False))
    if (nube is None or local is None) and abrir(run):
        for _ in range(6):  # hasta ~30 s a que la app arranque
            esperar(5)
            local, e1 = pedir_con_reintento(["status"])
            nube, e2 = pedir_con_reintento(["cloud", "status"])
            if nube is not None and local is not None:
                break
    
    # Obtener lista de hilos para detectar idle
    hilos_lista, e3 = pedir_con_reintento(["thread", "list", "--include-archived", "--include-hidden"])
    hilos_count, _ = pedir_con_reintento(["thread", "count"])
    
    # Detectar 429 mensual en cloud status
    if _es_429_mensual(e2):
        hasta = _extraer_fecha_429_mensual(e2) or (ahora + 30 * 86400)  # por defecto 30 días
        uso["tope_mensual_hasta"] = hasta
        uso["tope_mensual_motivo"] = str(e2)[:200]
        guardar_uso(uso)
        # Contar hilos idle de la lista
        hilos_idle = 0
        if isinstance(hilos_lista, dict):
            hilos_data = hilos_lista.get("data", hilos_lista.get("threads", []))
            if isinstance(hilos_data, list):
                for h in hilos_data:
                    if isinstance(h, dict):
                        estado = str(h.get("status") or h.get("state") or "").strip().lower().replace("-", "_").replace(" ", "_")
                        if estado in ("idle", "completed", "complete", "done", "finished", "stopped", "succeeded", "success"):
                            hilos_idle += 1
        uso["hilos_idle"] = hilos_idle
        guardar_uso(uso)
        return medio("usable", "tope mensual de hilos nuevos agotado (hasta %s) · %d hilo(s) idle reutilizable(s)" % (
            time.strftime("%d/%m %H:%M", time.localtime(hasta)), hilos_idle), CAPACIDAD)
    
    m = interpretar(local, nube, hilos_count, hilos_lista, (e1, e2, e3))
    if real and m.get("estado") == "usable":
        uso["ultimo_ok"] = time.time()
        # Actualizar contador de hilos idle
        idle = 0
        if isinstance(hilos_lista, dict):
            hilos_data = hilos_lista.get("data", hilos_lista.get("threads", []))
            if isinstance(hilos_data, list):
                idle = sum(1 for h in hilos_data if isinstance(h, dict) and str(h.get("status") or "").strip().lower() in ("idle",))
        uso["hilos_idle"] = idle
        guardar_uso(uso)
    return m

if __name__ == "__main__":
    print(json.dumps(sondear(), ensure_ascii=False))


def clasificar_error_cloudroom(error):
    """PURA: clasifica errores de Cloudroom en tipo y motivo.
    Tipos: 'retirado' | 'cupo' | 'cupo_mensual' | 'clave' | 'otro'
    Devuelve dict con: tipo, motivo, reintentar (bool)
    """
    if not error:
        return {"tipo": "otro", "motivo": "", "reintentar": False}
    
    err_str = str(error).lower()
    
    if "404" in err_str or "model_retired" in err_str or "not found" in err_str:
        return {"tipo": "retirado", "motivo": "modelo retirado", "reintentar": True}
    
    if "410" in err_str or "end of life" in err_str or "fin de vida" in err_str:
        return {"tipo": "retirado", "motivo": "modelo de fin de vida (410)", "reintentar": True}
    
    # Distinguir 429 mensual (no reintentar) de 429 rate limit (reintentar)
    if "429" in err_str or "too many requests" in err_str or "rate limit" in err_str:
        if "monthly" in err_str or "month" in err_str or "new cloud threads" in err_str or "started 10" in err_str:
            return {"tipo": "cupo_mensual", "motivo": "tope mensual de hilos nuevos agotado (429)", "reintentar": False}
        return {"tipo": "cupo", "motivo": "cupo agotado (429)", "reintentar": True}
    
    if "no api key" in err_str or "missing or malformed api key" in err_str:
        return {"tipo": "clave", "motivo": "clave de API no encontrada", "reintentar": False}
    
    return {"tipo": "otro", "motivo": str(error), "reintentar": False}
