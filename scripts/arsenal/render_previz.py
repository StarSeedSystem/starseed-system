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


def delegar_a_remoto(nodo: str, motor: str, spec: str, salida: str, modo: str) -> tuple[bool, dict]:
    """Delega el render a render_remoto.py en el nodo especificado."""

    render_remoto_path = os.path.join(AQUI, "render_remoto.py")
    if not os.path.exists(render_remoto_path):
        return False, {"error": "render_remoto.py no encontrado", "ok": False}

    spec_path = os.path.abspath(os.path.expanduser(spec))
    motor_path = os.path.abspath(os.path.expanduser(motor))
    salida_path = os.path.abspath(os.path.expanduser(salida))

    orden = ["python3", render_remoto_path, nodo, salida_path, spec_path, "--formato", "16:9"]
    if modo == "final":
        orden.extend(["--formato", "final"])

    try:
        result = subprocess.run(orden, capture_output=True, text=True, timeout=3600, stdin=subprocess.DEVNULL)
        rc, out = result.returncode, result.stdout
        try:
            data = json.loads(out) if out.strip() else {}
        except json.JSONDecodeError:
            data = {"error": out[-500:], "ok": False}
        data["nodo_delega"] = nodo
        return data.get("ok", False), data
    except subprocess.TimeoutExpired:
        return False, {"error": "timeout en render_remoto.py", "ok": False}
    except Exception as e:
        return False, {"error": str(e), "ok": False}


def seleccionar_nodo_auto(motor_path: str, spec_path: str) -> tuple[str | None, str]:
    """Selecciona el mejor nodo disponible para render. Devuelve (nodo, mensaje)."""

    render_remoto_path = os.path.join(AQUI, "render_remoto.py")
    if not os.path.exists(render_remoto_path):
        return None, "render_remoto.py no encontrado"

    try:
        result = subprocess.run(
            ["python3", render_remoto_path, "maggabox", os.path.dirname(spec_path), spec_path, "--formato", "16:9"],
            capture_output=True, text=True, timeout=10
        )
        rc, out = result.returncode, result.stdout
        data = json.loads(out) if out.strip() else {}

        if data.get("ok"):
            return "maggabox", "seleccionado automáticamente"

        result2 = subprocess.run(
            ["python3", render_remoto_path, "a1", os.path.dirname(spec_path), spec_path, "--formato", "16:9"],
            capture_output=True, text=True, timeout=10
        )
        rc2, out2 = result2.returncode, result2.stdout
        data2 = json.loads(out2) if out2.strip() else {}

        if data2.get("ok"):
            return "a1", "seleccionado automáticamente"

        return None, data.get("error") or data2.get("error") or "ningún nodo disponible"
    except Exception as e:
        return None, str(e)

        return None, data.get("error") or data2.get("error") or "ningún nodo disponible"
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
        print(json.dumps({"ok": ok, "modo": modo, "segundos": info.get("segundos", 0),
                          "png": info.get("salida", [None])[-1] if info.get("salida") else None,
                          "nodo": info.get("nodo_delega"), "error": info.get("error")}, ensure_ascii=False))
        return 0 if ok else 1

    if nodo_arg in ("maggabox", "a1", "mac"):
        ok, info = delegar_a_remoto(nodo_arg, motor, spec, salida, modo)
        print(json.dumps({"ok": ok, "modo": modo, "segundos": info.get("segundos", 0),
                          "png": info.get("salida", [None])[-1] if info.get("salida") else None,
                          "nodo": info.get("nodo_delega"), "error": info.get("error")}, ensure_ascii=False))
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
