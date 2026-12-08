#!/usr/bin/env python3
"""Render de previz con guardas (EQC1205b · 2026-12-05).

El 05-12 a las 17:42 dos Blender a la vez (uno huérfano de una sesión agotada) dejaron sin GPU al WindowServer de la Mac
(M1, 8 GB) y el sistema se reinició. Desde entonces NINGÚN agente lanza Blender directamente: solo este guardián.

Uso: render_previz.py <motor.py> <spec.json> <carpeta_salida> [--final] [--nodo auto|maggabox|a1|mac]
  · un solo Blender a la vez en toda la máquina (si hay otro, responde «ocupado» y no lanza nada);
  · no renderiza con menos del 18 % de memoria libre;
  · borrador (por defecto): solo el fotograma clave 16:9, tope de 4 minutos; --final: render completo, tope de 15;
  · Blender corre en su propio grupo de procesos y se cierra entero si se pasa del tope: nunca queda huérfano.
  · --nodo auto: delega en render_remoto.py, eligiendo maggabox, a1 o mac según disponibilidad;
  · --nodo <id>: usa el nodo especificado (maggabox, a1, mac).
Responde una línea JSON: {"ok", "modo", "segundos", "png", "error"}.
"""
import fcntl, glob, json, os, shutil, signal, subprocess, sys, tempfile, time

BLENDER = "/Applications/Blender.app/Contents/MacOS/Blender"
CACHE = os.path.expanduser("~/.starseed/produccion/taller/cache/polyhaven")
CERROJO = os.path.expanduser("~/.starseed/cerrojos/blender-previz.lock")
MEMORIA_MIN = 18
CARGA_MAX = 12.0  # carga media de 1 min: por encima, la Mac ya va justa y no se renderiza
TOPE = {"borrador": 240, "final": 900}
FORMATOS = ("16:9", "4:3", "1:1", "9:16", "4:5")
FORMATO_BORRADOR = "16:9"
TOPE_NODO = {"maggabox": 3600, "a1": 7200, "mac": 3600}  # tope del render en el nodo
MARGEN_NODO = 300  # margen para copiar el paquete y traer los fotogramas de vuelta

AQUI = os.path.dirname(os.path.abspath(__file__))

# Importar funciones de render_remoto para selección de nodo
try:
    sys.path.insert(0, AQUI)
    import render_remoto as RR
except Exception:
    RR = None


def memoria_libre(run=subprocess.run):
    try:
        t = run(["memory_pressure"], capture_output=True, text=True, timeout=20).stdout
        return int(t.rsplit("free percentage:", 1)[1].strip().rstrip("%"))
    except Exception:
        return None


def hay_blender(run=subprocess.run):
    return run(["pgrep", "-x", "Blender"], capture_output=True).returncode == 0


def puede(run=subprocess.run, carga_fn=None):
    """(True, None) o (False, motivo). PURA salvo por las dos sondas."""
    if hay_blender(run):
        return False, "ocupado: ya hay un Blender en marcha; espera a que termine y reintenta, no lances otro"
    try:
        carga = os.getloadavg()[0]
    except OSError:
        carga = 0.0
    if carga_fn is not None:
        carga = carga_fn()
    if carga > CARGA_MAX:
        return False, "la Mac está cargada (carga %.0f, máximo %.0f): espera unos minutos y reintenta" % (carga, CARGA_MAX)
    libre = memoria_libre(run)
    if libre is not None and libre < MEMORIA_MIN:
        return False, "memoria libre %d %% (mínimo %d %%): espera unos minutos y reintenta" % (libre, MEMORIA_MIN)
    return True, None


def leer_spec(spec_path: str) -> tuple[dict | None, str | None]:
    """(spec, None) o (None, motivo en español)."""
    if not os.path.isfile(spec_path):
        return None, "no encuentro el spec: %s" % spec_path
    try:
        with open(spec_path, encoding="utf-8") as f:
            spec = json.load(f)
    except (OSError, json.JSONDecodeError) as e:
        return None, "el spec no se puede leer: %s" % e
    if not isinstance(spec, dict):
        return None, "el spec debe ser un objeto JSON"
    return spec, None


def validar_entrada(motor: str, spec: str) -> tuple[bool, str | None]:
    """(True, None) o (False, motivo). No gasta un nodo con una entrada rota."""
    if not os.path.isfile(motor):
        return False, "no encuentro el motor: %s" % motor
    datos, motivo = leer_spec(spec)
    if datos is None:
        return False, motivo
    return True, None


def motor_para_nodo(nodo: str, motor: str, remoto=None) -> str:
    """EEVEE no arranca sin pantalla ni GPU: si el nodo no confirma GPU, se renderiza en CYCLES."""
    if str(motor).upper() != "EEVEE":
        return motor
    fn = remoto if remoto is not None else (RR.remoto if RR else None)
    if fn is None:
        return "CYCLES"
    try:
        rc, out = fn(nodo, "test -e /dev/dri && echo gpu || echo cpu", timeout=8)
    except Exception:
        return "CYCLES"
    if rc == 0 and "gpu" in (out or "").lower():
        return motor
    return "CYCLES"


def preparar_paquete(motor: str, spec: str, destino: str, modo: str, motor_render: str | None = None) -> tuple[bool, dict]:
    """Copia motor, spec y escena a una carpeta paquete con rutas que el nodo entiende.

    Al nodo solo le llegan nombres: nada de rutas de la Mac (RRM1206A).
    """
    datos, motivo = leer_spec(spec)
    if datos is None:
        return False, {"error": motivo}
    os.makedirs(destino, exist_ok=True)
    shutil.copy2(motor, os.path.join(destino, "motor.py"))

    taller = os.path.dirname(os.path.abspath(spec))
    paquete = dict(datos)

    escena = str(datos.get("escena") or "")
    if escena:
        base = os.path.basename(escena)
        origen = escena if os.path.isfile(escena) else os.path.join(taller, base)
        if os.path.isfile(origen):
            shutil.copy2(origen, os.path.join(destino, base))
            paquete["escena"] = base
        else:
            # el motor puede construir la escena desde el spec: solo se quita la ruta de la Mac
            paquete["escena"] = base if "/" in escena else escena

    salida_spec = str(datos.get("salida") or "")
    if salida_spec.startswith("/"):
        paquete["salida"] = os.path.basename(salida_spec)

    paquete["modo"] = modo
    if motor_render:
        paquete["motor"] = motor_render
    if str(paquete.get("formato") or "") not in FORMATOS:
        paquete["formato"] = FORMATO_BORRADOR

    ruta_spec = os.path.join(destino, "spec.json")
    with open(ruta_spec, "w", encoding="utf-8") as f:
        json.dump(paquete, f, ensure_ascii=False, indent=2)
    return True, {"carpeta": destino, "spec": ruta_spec, "motor": os.path.join(destino, "motor.py"),
                  "escena": paquete.get("escena", "")}


def copiar_resultados_remotos(info: dict, salida_destino: str, carpetas_extra=()) -> list[str]:
    """Copia los fotogramas que devolvió el nodo a la carpeta pedida. Devuelve las rutas locales."""
    candidatos = []
    for frame in info.get("salida", []) or []:
        if frame and os.path.isfile(frame):
            candidatos.append(frame)
    for carpeta in carpetas_extra:
        for patron in ("salida", "."):
            for f in glob.glob(os.path.join(carpeta, patron, "**", "*.png"), recursive=True):
                if os.path.isfile(f):
                    candidatos.append(f)
    if not candidatos:
        return []
    os.makedirs(salida_destino, exist_ok=True)
    copiados = []
    for frame in sorted(set(candidatos)):
        dst = os.path.join(salida_destino, os.path.basename(frame))
        try:
            shutil.copy2(frame, dst)
            copiados.append(dst)
        except Exception:
            pass
    return copiados


def elegir_png_clave(pngs: list[str]) -> str | None:
    """El fotograma clave es el 16:9 del medio; si no hay, el más reciente."""
    if not pngs:
        return None
    clave = next((f for f in sorted(pngs) if "16x9" in os.path.basename(f) and "medio" in os.path.basename(f)), None)
    if clave:
        return clave
    try:
        return max(pngs, key=os.path.getmtime)
    except OSError:
        return pngs[-1]


def delegar_a_remoto(nodo: str, motor: str, spec: str, salida: str, modo: str) -> tuple[bool, dict]:
    """Prepara el paquete, lo delega en render_remoto.py y trae los fotogramas de vuelta.

    El nodo recibe motor, spec y escena con nombres locales; al guardián le queda el PNG clave.
    """
    ok, motivo = validar_entrada(motor, spec)
    if not ok:
        return False, {"error": motivo, "ok": False}

    render_remoto_path = os.path.join(AQUI, "render_remoto.py")
    if not os.path.exists(render_remoto_path):
        return False, {"error": "render_remoto.py no encontrado", "ok": False}

    datos, _ = leer_spec(spec)
    datos = datos or {}
    motor_render = motor_para_nodo(nodo, str(datos.get("motor") or "CYCLES"))
    formato = str(datos.get("formato") or "")
    if formato not in FORMATOS:
        formato = FORMATO_BORRADOR

    tmp = tempfile.mkdtemp(prefix="previz-%s-" % nodo)
    try:
        ok, paquete = preparar_paquete(motor, spec, tmp, modo, motor_render=motor_render)
        if not ok:
            return False, {"error": paquete.get("error", "no se pudo preparar el paquete"), "ok": False}

        orden = ["python3", render_remoto_path, nodo, paquete["carpeta"], paquete["spec"], "--formato", formato]
        try:
            result = subprocess.run(orden, capture_output=True, text=True,
                                    timeout=TOPE_NODO.get(nodo, 3600) + MARGEN_NODO, stdin=subprocess.DEVNULL)
            out = result.stdout
        except subprocess.TimeoutExpired:
            return False, {"error": "timeout en render_remoto.py", "ok": False}
        except Exception as e:
            return False, {"error": str(e), "ok": False}

        try:
            data = json.loads(out) if out.strip() else {}
        except json.JSONDecodeError:
            data = {"error": out[-500:], "ok": False}
        data["nodo_delega"] = nodo
        if data.get("ok"):
            pngs = copiar_resultados_remotos(data, salida, (paquete["carpeta"],))
            data["png"] = elegir_png_clave(pngs)
            data["salida_local"] = pngs
            if not pngs:
                data["aviso"] = "el nodo terminó el render pero no llegó ningún fotograma"
        return bool(data.get("ok")), data
    finally:
        shutil.rmtree(tmp, ignore_errors=True)


def seleccionar_nodo_auto(motor_path: str, spec_path: str) -> tuple[str | None, str]:
    """Selecciona el mejor nodo disponible para render usando render_remoto.seleccionar_nodo.
    Devuelve (nodo, mensaje)."""
    if RR is None:
        return None, "render_remoto no disponible"

    try:
        with open(spec_path, encoding="utf-8") as f:
            spec = json.load(f)

        nodos_info = {}
        for nodo in ("maggabox", "a1", "mac"):
            if nodo == "mac":
                try:
                    carga = os.getloadavg()[0]
                    ram_libre = 4000
                    procesos = []
                    if os.path.exists("/Applications/Blender.app/Contents/MacOS/Blender"):
                        rc, out = subprocess.run(["pgrep", "-x", "Blender"], capture_output=True).returncode, ""
                        if rc == 0:
                            procesos = ["Blender"]
                    nodos_info[nodo] = {"alcanzable": True, "carga": carga, "ram_libre_mb": ram_libre, "procesos": procesos}
                except Exception:
                    nodos_info[nodo] = {"alcanzable": False}
            else:
                rc, out = RR.remoto(nodo, "echo test", timeout=5)
                if rc == 0:
                    ram_libre = 3000 if nodo == "maggabox" else 6000
                    nodos_info[nodo] = {"alcanzable": True, "ram_libre_mb": ram_libre, "procesos": []}
                else:
                    nodos_info[nodo] = {"alcanzable": False}

        elegido, motivo = RR.seleccionar_nodo(nodos_info, ram_min_mb=1500, preferir_maggabox=True)
        if elegido:
            return elegido, motivo
        return None, motivo
    except Exception as e:
        return None, str(e)


def main(argv):
    if len(argv) < 3:
        print(json.dumps({"ok": False, "error": "uso: render_previz.py <motor.py> <spec.json> <salida> [--final] [--nodo auto|maggabox|a1|mac]"}))
        return 2

    motor, spec, salida = (os.path.abspath(os.path.expanduser(a)) for a in argv[:3])
    modo = "final" if "--final" in argv else "borrador"

    nodo_arg = None
    if "--nodo" in argv:
        idx = argv.index("--nodo")
        if idx + 1 < len(argv):
            nodo_arg = argv[idx + 1]

    if nodo_arg == "auto":
        ok, info = delegar_a_remoto("maggabox", motor, spec, salida, modo)
        if not ok:
            nodo_elegido, msg = seleccionar_nodo_auto(motor, spec)
            if nodo_elegido:
                ok, info = delegar_a_remoto(nodo_elegido, motor, spec, salida, modo)
            else:
                info = {"error": msg, "ok": False}
                ok = False
        if ok:
            copiar_resultados_remotos(info, salida)
        png = info.get("salida", [None])[-1] if info.get("salida") else None
        print(json.dumps({"ok": ok, "modo": modo, "segundos": info.get("segundos", 0),
                          "png": png, "nodo": info.get("nodo_delega"), "error": info.get("error")}, ensure_ascii=False))
        return 0 if ok else 1

    if nodo_arg in ("maggabox", "a1", "mac"):
        ok, info = delegar_a_remoto(nodo_arg, motor, spec, salida, modo)
        if ok:
            copiar_resultados_remotos(info, salida)
        png = info.get("salida", [None])[-1] if info.get("salida") else None
        print(json.dumps({"ok": ok, "modo": modo, "segundos": info.get("segundos", 0),
                          "png": png, "nodo": info.get("nodo_delega"), "error": info.get("error")}, ensure_ascii=False))
        return 0 if ok else 1

    os.makedirs(os.path.dirname(CERROJO), exist_ok=True)
    with open(CERROJO, "w") as c:
        try:
            fcntl.flock(c, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except OSError:
            print(json.dumps({"ok": False, "error": "ocupado: otro render de previz en curso; espera y reintenta"}, ensure_ascii=False))
            return 3
        ok, motivo = puede()
        if not ok:
            print(json.dumps({"ok": False, "error": motivo}, ensure_ascii=False))
            return 3
        os.makedirs(salida, exist_ok=True)
        t0, error = time.time(), None
        env = dict(os.environ, STARSEED_PREVIZ_MODO=modo)
        with open(os.path.join(salida, "render.log"), "a") as registro:
            p = subprocess.Popen([BLENDER, "-b", "--factory-startup", "-P", motor, "--", spec, salida, CACHE], env=env,
                                 stdout=registro, stderr=subprocess.STDOUT, stdin=subprocess.DEVNULL, start_new_session=True)
            try:
                rc = p.wait(timeout=TOPE[modo])
                if rc != 0:
                    error = "Blender salió con código %d (mira %s/render.log)" % (rc, salida)
            except subprocess.TimeoutExpired:
                try:
                    os.killpg(p.pid, signal.SIGTERM)
                    p.wait(timeout=15)
                except Exception:
                    try:
                        os.killpg(p.pid, signal.SIGKILL)
                    except Exception:
                        pass
                error = "tope de %d s superado: render cerrado; simplifica la escena (menos volumetría, menos objetos)" % TOPE[modo]
        pngs = [f for f in glob.glob(os.path.join(salida, "**", "*.png"), recursive=True) if os.path.getmtime(f) >= t0 - 1]
        png = max(pngs, key=os.path.getmtime) if pngs else None
        clave = next((f for f in sorted(pngs) if "16x9" in os.path.basename(f) and "medio" in os.path.basename(f)), png)
        if not error and not clave:
            error = "Blender terminó sin dejar ningún PNG (mira %s/render.log)" % salida
        print(json.dumps({"ok": not error, "modo": modo, "segundos": int(time.time() - t0), "png": clave, "error": error},
                         ensure_ascii=False))
        return 0 if not error else 1


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
