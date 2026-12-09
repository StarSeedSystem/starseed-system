#!/usr/bin/env python3
"""Render de previz con guardas (EQC1205b · 2026-12-05).

El 05-12 a las 17:42 dos Blender a la vez (uno huérfano de una sesión agotada) dejaron sin GPU al WindowServer de la Mac
(M1, 8 GB) y el sistema se reinició. Desde entonces NINGÚN agente lanza Blender directamente: solo este guardián.

Uso: render_previz.py <motor.py> <spec.json> <carpeta_salida> [--final] [--nodo auto|maggabox|a1|mac]
  · un solo Blender a la vez en toda la máquina (si hay otro, responde «ocupado» y no lanza nada);
  · no renderiza con menos del 18 % de memoria libre;
  · borrador (por defecto): solo el fotograma clave 16:9, tope de 4 minutos; --final: render completo, tope de 15;
  · Blender corre en su propio grupo de procesos y se cierra entero si se pasa del tope: nunca queda huérfano.
  · --nodo auto: elige maggabox, a1 o mac según disponibilidad;
  · --nodo <id>: usa el nodo especificado (maggabox, a1, mac).
  · En la Maggabox y el A1 el render viaja por tar a ~/StarSeed-almacen/taller/<escena>/, corre
    con un solo Blender bajo flock, timeout -k 20 y nice -n 10, deja estado.json y vuelve en PNG;
    sin pantalla ni GPU (EEVEE no arranca) se fuerza CYCLES en CPU.
Responde una línea JSON: {"ok", "modo", "segundos", "png", "error"}.
"""
import fcntl, glob, json, os, shutil, signal, subprocess, sys, tarfile, tempfile, time

BLENDER = "/Applications/Blender.app/Contents/MacOS/Blender"
CACHE = os.path.expanduser("~/.starseed/produccion/taller/cache/polyhaven")
CERROJO = os.path.expanduser("~/.starseed/cerrojos/blender-previz.lock")
MEMORIA_MIN = 18
CARGA_MAX = 12.0  # carga media de 1 min: por encima, la Mac ya va justa y no se renderiza
TOPE = {"borrador": 240, "final": 900}

# Render remoto (RRM1206): el patrón que ya funcionó en el Taller Holográfico el 06-12.
TALLER_REMOTO = "StarSeed-almacen/taller"
BLENDER_REMOTO = "StarSeed-almacen/arsenal/blender/blender"
NODOS_REMOTOS = ("maggabox", "a1")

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


def escena_de_spec(spec_path: str) -> str:
    """Nombre de escena seguro (solo letras, cifras, guion y raya) leído del spec."""
    try:
        with open(spec_path, encoding="utf-8") as f:
            datos = json.load(f)
    except Exception:
        datos = {}
    nombre = os.path.basename(str(datos.get("escena") or os.path.splitext(spec_path)[0]))
    if nombre.lower().endswith(".blend"):
        nombre = nombre[:-6]
    limpio = "".join(c for c in nombre if c.isalnum() or c in "-_")
    return limpio or "escena"


def spec_para_nodo(spec: dict, nodo: str) -> dict:
    """Copia el spec y, en nodos sin pantalla ni GPU, fuerza CYCLES en CPU (EEVEE no arranca)."""
    datos = dict(spec)
    if nodo in NODOS_REMOTOS:
        datos["motor"] = "CYCLES"
        datos["dispositivo"] = "CPU"
    return datos


def orden_remota(escena: str, tope: int) -> str:
    """Orden shell del nodo: extrae el tar, un Blender bajo flock y deja estado.json."""
    base = "~/%s/%s" % (TALLER_REMOTO, escena)
    return ("cd {base} && tar xzf assets.tgz && rm -f assets.tgz && "
            "flock -x blender.lock timeout -k 20 {tope} nice -n 10 "
            "~/{blender} -b -P motor.py -- spec.json "
            "> render.log 2>&1; rc=$?; printf '{{\"codigo\": %s}}\\n' \"$rc\" > estado.json; exit $rc"
            ).format(base=base, tope=int(tope), blender=BLENDER_REMOTO)


def empaquetar_para_nodo(motor: str, spec: str, escena: str, nodo: str) -> str:
    """Copia motor, spec (con el motor forzado) y recursos en un tar local para el nodo."""
    staging = tempfile.mkdtemp(prefix="starseed-previz-")
    shutil.copy2(motor, os.path.join(staging, "motor.py"))
    with open(spec, encoding="utf-8") as f:
        datos = json.load(f)
    datos = spec_para_nodo(datos, nodo)
    with open(os.path.join(staging, "spec.json"), "w", encoding="utf-8") as f:
        json.dump(datos, f, ensure_ascii=False)
    origen = os.path.dirname(spec)
    for campo in ("escena", "archivos", "recursos"):
        valor = datos.get(campo)
        for c in (valor if isinstance(valor, list) else [valor]):
            if not c or not isinstance(c, str):
                continue
            ruta = c if os.path.isabs(c) else os.path.join(origen, c)
            if os.path.isfile(ruta):
                shutil.copy2(ruta, os.path.join(staging, os.path.basename(ruta)))
    tar = os.path.join(staging, "assets.tgz")
    with tarfile.open(tar, "w:gz") as t:
        for nombre in os.listdir(staging):
            if nombre != "assets.tgz":
                t.add(os.path.join(staging, nombre), arcname=nombre)
    return tar


def formato_para_remoto(spec_path: str) -> str:
    """Relación de aspecto real del spec; 16:9 si no trae una válida. «final» nunca es formato."""
    validos = getattr(RR, "FORMATOS_VALIDOS", None) or ("16:9", "4:3", "1:1", "9:16", "4:5")
    try:
        with open(spec_path, encoding="utf-8") as f:
            candidato = str(json.load(f).get("formato") or "")
        if candidato in validos:
            return candidato
    except Exception:
        pass
    return "16:9"


def delegar_a_remoto(nodo: str, motor: str, spec: str, salida: str, modo: str) -> tuple[bool, dict]:
    """Delega el render a render_remoto.py (ruta de la Mac y del A1).

    render_remoto busca el motor como <carpeta_taller>/motor.py, así que la carpeta es la del
    motor (en la mesa el spec vive en specs/). El modo borrador/final no es formato de aspecto.
    """

    render_remoto_path = os.path.join(AQUI, "render_remoto.py")
    if not os.path.exists(render_remoto_path):
        return False, {"error": "render_remoto.py no encontrado", "ok": False}

    spec_path = os.path.abspath(os.path.expanduser(spec))
    motor_path = os.path.abspath(os.path.expanduser(motor))
    carpeta_taller = os.path.dirname(motor_path)
    formato = formato_para_remoto(spec_path)

    orden = ["python3", render_remoto_path, nodo, carpeta_taller, spec_path, "--formato", formato]

    try:
        result = subprocess.run(orden, capture_output=True, text=True, timeout=7200, stdin=subprocess.DEVNULL)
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


def _mb_sh() -> str:
    return os.path.expanduser("~/.starseed/herramientas/mb.sh")


def _enviar_tar(nodo: str, escena: str, tar: str, run=None) -> tuple[bool, str]:
    """Copia el tar al nodo por el mismo canal que ya usa el puente (mb.sh / oracle_nodo)."""
    run = run or subprocess.run
    base = "~/%s/%s" % (TALLER_REMOTO, escena)
    orden = "mkdir -p %s && cat > %s/assets.tgz" % (base, base)
    try:
        with open(tar, "rb") as f:
            datos = f.read()
        if nodo == "maggabox":
            mb = _mb_sh()
            if not os.path.exists(mb):
                return False, "mb.sh no existe"
            r = run([mb, "sh", "-c", orden], input=datos, capture_output=True, timeout=600)
            return r.returncode == 0, "" if r.returncode == 0 else "no se pudo copiar el tar a la Maggabox"
        if nodo == "a1":
            sys.path.insert(0, AQUI)
            import importlib
            O = importlib.import_module("oracle_nodo")
            rc, _ = O._ssh_bytes(orden, datos, timeout=600)
            return rc == 0, "" if rc == 0 else "no se pudo copiar el tar al A1"
        return False, "nodo remoto desconocido: %s" % nodo
    except Exception as e:
        return False, str(e)


def _ejecutar_render(nodo: str, escena: str, tope: int, run=None) -> tuple[bool, str]:
    """Lanza el render en el nodo con un solo Blender (flock, timeout y nice)."""
    run = run or subprocess.run
    orden = orden_remota(escena, tope)
    try:
        if nodo == "maggabox":
            mb = _mb_sh()
            if not os.path.exists(mb):
                return False, "mb.sh no existe"
            r = run([mb, orden], capture_output=True, text=True, timeout=tope + 120)
            return r.returncode == 0, (r.stdout or "") + (r.stderr or "")
        if nodo == "a1":
            if RR is None:
                return False, "render_remoto no disponible"
            rc, out = RR.remoto(nodo, orden, timeout=tope + 120)
            return rc == 0, out or ""
        return False, "nodo remoto desconocido: %s" % nodo
    except subprocess.TimeoutExpired:
        return False, "timeout ejecutando el render en %s" % nodo
    except Exception as e:
        return False, str(e)


def _traer_resultados(nodo: str, escena: str, salida: str, run=None) -> tuple[list[str], str | None]:
    """Trae PNG, estado.json y registro del nodo a la carpeta de salida local."""
    run = run or subprocess.run
    base = "~/%s/%s" % (TALLER_REMOTO, escena)
    os.makedirs(salida, exist_ok=True)
    try:
        if nodo == "maggabox":
            mb = _mb_sh()
            empaquetar = ("cd %s && tar -cf - $(find . -name '*.png' 2>/dev/null) "
                          "estado.json render.log 2>/dev/null") % base
            r = run([mb, "sh", "-c", empaquetar], capture_output=True, timeout=900)
            if r.returncode != 0 or not r.stdout:
                return [], "no se pudieron traer los fotogramas de la Maggabox"
            x = run(["tar", "-xf", "-", "-C", salida], input=r.stdout, capture_output=True, timeout=900)
            if x.returncode != 0:
                return [], "no se pudo descomprimir lo traído"
        elif nodo == "a1":
            if RR is None:
                return [], "render_remoto no disponible"
            traidos, error = RR.traer_resultados(nodo, base, salida)
            if error:
                return [], error
        else:
            return [], "nodo remoto desconocido: %s" % nodo
    except Exception as e:
        return [], str(e)
    pngs = sorted(glob.glob(os.path.join(salida, "**", "*.png"), recursive=True), key=os.path.getmtime)
    return pngs, None


def render_en_nodo(nodo: str, motor: str, spec: str, salida: str, modo: str,
                   run=None, traer=None) -> tuple[bool, dict]:
    """Render remoto completo: empaqueta, copia, ejecuta bajo guardas y trae los PNG."""
    run = run or subprocess.run
    motor = os.path.abspath(os.path.expanduser(motor))
    spec = os.path.abspath(os.path.expanduser(spec))
    if not os.path.exists(motor):
        return False, {"ok": False, "error": "motor no existe: %s" % motor, "nodo_delega": nodo}
    escena = escena_de_spec(spec)
    t0 = time.time()
    try:
        tar = empaquetar_para_nodo(motor, spec, escena, nodo)
    except Exception as e:
        return False, {"ok": False, "error": "no se pudo empaquetar: %s" % e, "nodo_delega": nodo}
    try:
        ok, msg = _enviar_tar(nodo, escena, tar, run)
        if not ok:
            return False, {"ok": False, "error": msg, "nodo_delega": nodo, "segundos": int(time.time() - t0)}
        ok, texto = _ejecutar_render(nodo, escena, TOPE[modo], run)
        if not ok:
            return False, {"ok": False, "error": "render remoto falló: %s" % texto[-500:],
                           "nodo_delega": nodo, "segundos": int(time.time() - t0)}
        pngs, error = (traer or _traer_resultados)(nodo, escena, salida, run)
        if error:
            return False, {"ok": False, "error": error, "nodo_delega": nodo, "segundos": int(time.time() - t0)}
        png = next((f for f in sorted(pngs) if "16x9" in os.path.basename(f) and "medio" in os.path.basename(f)), None)
        png = png or (max(pngs, key=os.path.getmtime) if pngs else None)
        if not png:
            return False, {"ok": False, "error": "el render remoto no dejó ningún PNG", "nodo_delega": nodo,
                           "segundos": int(time.time() - t0)}
        return True, {"ok": True, "salida": pngs, "png": png, "nodo_delega": nodo,
                      "segundos": int(time.time() - t0)}
    finally:
        shutil.rmtree(os.path.dirname(tar), ignore_errors=True)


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


def copiar_resultados_remotos(info: dict, salida_destino: str) -> None:
    """Copia los frames renderizados del directorio local de render_remoto a la carpeta de salida solicitada."""
    import shutil
    frames = info.get("salida", [])
    if not frames:
        return
    os.makedirs(salida_destino, exist_ok=True)
    for frame in frames:
        if os.path.exists(frame):
            dst = os.path.join(salida_destino, os.path.basename(frame))
            try:
                shutil.copy2(frame, dst)
            except Exception:
                pass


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
            candidatos = ([nodo_elegido] if nodo_elegido else []) + \
                [n for n in ("maggabox", "a1", "mac") if n != nodo_elegido]
        else:
            candidatos, msg = [nodo_arg], None

        ok, info = False, {"error": msg or "sin nodo disponible", "ok": False}
        for nodo in candidatos:
            if nodo in NODOS_REMOTOS:
                ok, info = render_en_nodo(nodo, motor, spec, salida, modo)
            else:
                ok, info = delegar_a_remoto(nodo, motor, spec, salida, modo)
                if ok:
                    copiar_resultados_remotos(info, salida)
            if ok:
                break
        png = info.get("png") or (info.get("salida", [None])[-1] if info.get("salida") else None)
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
