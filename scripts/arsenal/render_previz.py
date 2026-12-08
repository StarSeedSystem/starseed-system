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
import fcntl, glob, json, os, signal, subprocess, sys, time

BLENDER = "/Applications/Blender.app/Contents/MacOS/Blender"
CACHE = os.path.expanduser("~/.starseed/produccion/taller/cache/polyhaven")
CERROJO = os.path.expanduser("~/.starseed/cerrojos/blender-previz.lock")
MEMORIA_MIN = 18
CARGA_MAX = 12.0  # carga media de 1 min: por encima, la Mac ya va justa y no se renderiza
TOPE = {"borrador": 240, "final": 900}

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


def _formatos_validos() -> tuple[str, ...]:
    """Relaciones de aspecto que acepta render_remoto; «final» NUNCA es un formato válido."""
    if RR is not None and getattr(RR, "FORMATOS_VALIDOS", None):
        return tuple(RR.FORMATOS_VALIDOS)
    return ("16:9", "4:3", "1:1", "9:16", "4:5")


def formato_para_remoto(spec_path: str) -> str:
    """Elige un formato real para render_remoto: el del spec si vale y, si no, 16:9.

    El modo borrador/final no es una relación de aspecto: viaja en el spec (frames y muestras),
    no en --formato. Antes se pasaba «final» y render_remoto lo rechazaba por inválido.
    """
    validos = _formatos_validos()
    candidatos = []
    try:
        with open(spec_path, encoding="utf-8") as f:
            candidatos.append(str(json.load(f).get("formato", "")))
    except Exception:
        pass
    candidatos.append("16:9")
    return next((c for c in candidatos if c in validos), "16:9")


def delegar_a_remoto(nodo: str, motor: str, spec: str, salida: str, modo: str) -> tuple[bool, dict]:
    """Delega el render a render_remoto.py en el nodo especificado.

    render_remoto busca el motor como <carpeta_taller>/motor.py, así que se le pasa la carpeta
    del motor (en la mesa el spec vive en specs/ y el motor un nivel arriba). Se le pasa también
    el tope de tiempo del modo para que el nodo no corra sin límite.
    """

    render_remoto_path = os.path.join(AQUI, "render_remoto.py")
    if not os.path.exists(render_remoto_path):
        return False, {"error": "render_remoto.py no encontrado", "ok": False}

    spec_path = os.path.abspath(os.path.expanduser(spec))
    motor_path = os.path.abspath(os.path.expanduser(motor))
    carpeta_taller = os.path.dirname(motor_path)
    formato = formato_para_remoto(spec_path)

    orden = ["python3", render_remoto_path, nodo, carpeta_taller, spec_path,
             "--formato", formato, "--tope", str(TOPE[modo])]

    try:
        result = subprocess.run(orden, capture_output=True, text=True, timeout=7200, stdin=subprocess.DEVNULL)
        out = result.stdout
        try:
            data = json.loads(out) if out.strip() else {}
        except json.JSONDecodeError:
            data = {"error": out[-500:], "ok": False}
        data["nodo_delega"] = nodo
        data["carpeta_taller"] = carpeta_taller
        return data.get("ok", False), data
    except subprocess.TimeoutExpired:
        return False, {"error": "timeout en render_remoto.py", "ok": False}
    except Exception as e:
        return False, {"error": str(e), "ok": False}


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


def copiar_resultados_remotos(info: dict, salida_destino: str, nodo: str | None = None,
                              carpeta_taller: str | None = None) -> list[str]:
    """Trae los fotogramas renderizados a la carpeta de salida pedida.

    render_remoto puede devolver rutas del nodo (p. ej. ~/salida/out_0001.png) que no existen en
    la Mac; por eso, cuando un PNG no está en local, se busca en <carpeta_taller>/salida y, si
    tampoco, se pide al nodo con render_remoto.traer_resultados. Devuelve las rutas locales.
    """
    import shutil
    frames = info.get("salida") or []
    if not frames:
        return []
    os.makedirs(salida_destino, exist_ok=True)
    copiados: list[str] = []
    pendientes: list[str] = []

    def _copiar(origen: str) -> None:
        destino = os.path.join(salida_destino, os.path.basename(origen))
        try:
            shutil.copy2(origen, destino)
            copiados.append(destino)
        except Exception:
            pass

    for frame in frames:
        if os.path.exists(frame):
            _copiar(frame)
        else:
            pendientes.append(frame)

    if carpeta_taller:
        for frame in list(pendientes):
            local = os.path.join(carpeta_taller, "salida", os.path.basename(frame))
            if os.path.exists(local):
                _copiar(local)
                pendientes.remove(frame)

    if pendientes and nodo and nodo != "mac" and RR is not None and hasattr(RR, "traer_resultados"):
        carpeta_remota = os.path.dirname(pendientes[0]) or "~/salida"
        try:
            traidos, _ = RR.traer_resultados(nodo, carpeta_remota, salida_destino)
            copiados.extend(traidos or [])
        except Exception:
            pass

    return copiados


def elegir_png(salida: str, info: dict) -> str | None:
    """PNG clave: el 16:9 «medio» si está en local; si no, el más reciente; si no, el del nodo."""
    pngs = glob.glob(os.path.join(salida, "**", "*.png"), recursive=True)
    if pngs:
        clave = next((f for f in sorted(pngs) if "16x9" in os.path.basename(f) and "medio" in os.path.basename(f)), None)
        return clave or max(pngs, key=os.path.getmtime)
    frames = info.get("salida") or []
    return frames[-1] if frames else None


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

    if nodo_arg in ("auto", "maggabox", "a1", "mac"):
        if nodo_arg == "auto":
            nodo_elegido, msg = seleccionar_nodo_auto(motor, spec)
            candidatos = [nodo_elegido] if nodo_elegido else []
            candidatos += [n for n in ("maggabox", "a1", "mac") if n != nodo_elegido]
        else:
            candidatos, msg = [nodo_arg], None

        ok, info = False, {"error": msg or "sin nodo disponible", "ok": False}
        for nodo in candidatos:
            ok, info = delegar_a_remoto(nodo, motor, spec, salida, modo)
            if ok:
                break
        if ok:
            copiar_resultados_remotos(info, salida, info.get("nodo_delega"), info.get("carpeta_taller"))
        print(json.dumps({"ok": ok, "modo": modo, "segundos": info.get("segundos", 0),
                          "png": elegir_png(salida, info), "nodo": info.get("nodo_delega"),
                          "error": info.get("error")}, ensure_ascii=False))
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
