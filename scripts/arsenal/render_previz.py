#!/usr/bin/env python3
"""Render de previz con guardas (EQC1205b · 2026-12-05).

El 05-12 a las 17:42 dos Blender a la vez (uno huérfano de una sesión agotada) dejaron sin GPU al WindowServer de la Mac
(M1, 8 GB) y el sistema se reinició. Desde entonces NINGÚN agente lanza Blender directamente: solo este guardián.

Uso: render_previz.py <motor.py> <spec.json> <carpeta_salida> [--final]
  · un solo Blender a la vez en toda la máquina (si hay otro, responde «ocupado» y no lanza nada);
  · no renderiza con menos del 18 % de memoria libre;
  · borrador (por defecto): solo el fotograma clave 16:9, tope de 4 minutos; --final: render completo, tope de 15;
  · Blender corre en su propio grupo de procesos y se cierra entero si se pasa del tope: nunca queda huérfano.
Responde una línea JSON: {"ok", "modo", "segundos", "png", "error"}.
"""
import fcntl, glob, json, os, signal, subprocess, sys, time

BLENDER = "/Applications/Blender.app/Contents/MacOS/Blender"
CACHE = os.path.expanduser("~/.starseed/produccion/taller/cache/polyhaven")
CERROJO = os.path.expanduser("~/.starseed/cerrojos/blender-previz.lock")
MEMORIA_MIN = 18
CARGA_MAX = 12.0  # carga media de 1 min: por encima, la Mac ya va justa y no se renderiza
TOPE = {"borrador": 240, "final": 900}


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


def main(argv):
    if len(argv) < 3:
        print(json.dumps({"ok": False, "error": "uso: render_previz.py motor.py spec.json salida [--final]"}))
        return 2
    motor, spec, salida = (os.path.abspath(os.path.expanduser(a)) for a in argv[:3])
    modo = "final" if "--final" in argv else "borrador"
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
