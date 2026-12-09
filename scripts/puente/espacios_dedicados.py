#!/usr/bin/env python3
"""Espacios dedicados (ESP1205 · 2026-12-05): los directores reparten la máquina entre los trabajos.

Regla de Maggasukha (05-12 23:39): «los directores deben manejar la selección automática de herramientas y la
distribución de los recursos … haciendo espacios dedicados a desarrollos más laboriosos que sean necesarios y de
prioridad … pausar y reanudar los procesos y agentes para los espacios de tareas específicas que lo requieran, siempre
considerando todos los recursos de todos los contenedores sincronizados activos a través de MetaGenesis».

Lo medido esa noche: la mesa de bocetos de #03 llevaba seis horas sin poder arrancar. La Mac (8 GB) tenía la swap al
94 %, 270 tareas del enjambre en cola y sus trabajadores siempre ocupados: nunca iba a aparecer un hueco «natural».

Un ESPACIO es la petición de un director: «necesito una máquina para este trabajo». El gobernador de recursos
(launchd, cada 60 s) da una VUELTA:
  1. mide cada nodo candidato (mac, maggabox, a1): carga, presión de memoria, swap, RAM libre y procesos que estorban;
  2. si un nodo ya cumple los requisitos, lanza ahí el trabajo;
  3. si ninguno cumple y la petición lleva `espera_min` esperando, su nodo de casa CEDE: el gobernador deja de lanzar
     agentes nuevos (`retener_arranques` en gobernador.json). Lo que está en marcha TERMINA; nada se congela ni se
     mata (congelar con SIGSTOP no libera swap, y el desatascador mata como colgado a un trabajador congelado);
  4. cuando el nodo cumple, lanza; mientras el trabajo dura, sigue reteniendo; al acabar suelta y el enjambre se
     reanuda solo en la vuelta siguiente;
  5. si tras `ceder_max_min` no se pudo, suelta, aplaza una hora y reintenta (`reintentos`): nunca retiene para siempre.
Un gobernador muerto no frena nada: el orquestador ignora un gobernador.json de más de 15 minutos, y la retención
lleva fecha de caducidad (`retener_hasta`, 4 minutos) que el gobernador renueva en cada pasada.

CLI: espacios_dedicados.py pedir '<json>' | estado | cancelar <id> | vuelta | medir [nodos]
"""
from __future__ import annotations

import json
import os
import shlex
import signal
import subprocess
import sys
import time

try:
    import capacidades_nodos as CN
except Exception:
    CN = None

AQUI = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(os.path.dirname(AQUI))
DIR = os.environ.get("STARSEED_ESPACIOS") or os.path.expanduser("~/.starseed/espacios")
GOBERNADOR = os.path.expanduser("~/.starseed/gobernador.json")
MB = os.path.expanduser("~/.starseed/herramientas/mb.sh")
VIVOS = ("pendiente", "cediendo", "en_curso")
#: La retención caduca sola: el gobernador la renueva en cada pasada (60 s). Si el reparto desaparece (la cuarentena
#: del árbol apartó este archivo el 06-12 a las 00:11 y la marca se quedó puesta), el orquestador la ignora a los 4 min.
RETENCION_S = 240
NODOS = ("maggabox", "a1", "mac")
REQUISITOS = {"carga_max": 8.0, "presion_max": 2, "swap_max_pct": 90, "ram_libre_min_mb": 1500, "sin_procesos": ["Blender"]}
ORDEN_NODOS = ["maggabox", "a1", "mac"]
# Requisitos específicos para espacios de tipo render (más estrictos, sin Blender concurrente)
REQUISITOS_RENDER = {"carga_max": 6.0, "presion_max": 1, "swap_max_pct": 80, "ram_libre_min_mb": 2000, "sin_procesos": ["Blender"]}
PATH_TRABAJO = ":".join(os.path.expanduser(p) for p in (
    "~/.local/bin", "~/bin", "/opt/homebrew/bin", "/opt/homebrew/sbin", "/usr/local/bin", "/usr/bin", "/bin", "/usr/sbin", "/sbin"))


def ruta_solicitudes(d=None):
    return os.path.join(d or DIR, "solicitudes.json")


def leer(d=None):
    try:
        with open(ruta_solicitudes(d), encoding="utf-8") as f:
            x = json.load(f)
        return x if isinstance(x, list) else []
    except (OSError, ValueError):
        return []


def guardar(lista, d=None):
    os.makedirs(d or DIR, exist_ok=True)
    tmp = ruta_solicitudes(d) + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(lista, f, ensure_ascii=False, indent=1)
    os.replace(tmp, ruta_solicitudes(d))


def _filtrar_nodos_por_capacidad(nodos_base, necesita):
    """Filtra y ordena nodos según el catálogo de capacidades. Devuelve (nodos_filtrados, motivo_sin_nodo)."""
    if not necesita or CN is None:
        return nodos_base, None
    try:
        caps = CN.capacidades_vigentes()
        candidatos = CN.filtrar_por_herramienta(caps, necesita)
        if not candidatos:
            cap_ejemplo = next(iter(caps.values())) if caps else None
            orden = cap_ejemplo.orden_instalacion(necesita[0]) if cap_ejemplo else "desconocido"
            return [], f"ningún nodo tiene {necesita[0]}; instale con: {orden}"
        return [c.nodo for c in candidatos], None
    except Exception:
        return nodos_base, None


def nueva(titulo, orden, pide="direccion", t=None, **kw):
    """PURA. Una petición de espacio con sus valores por defecto. `orden` es la línea de órdenes del trabajo; con
    `ordenes` ({nodo: orden}) cada nodo puede llevar la suya. `prioridad`: 1 urgente, 2 normal, 3 cuando se pueda.
    `nodos`: lista ordenada de nodos candidatos por preferencia (por defecto: maggabox, a1, mac).
    `tipo`: tipo de espacio ("render", "general", etc.). Para "render", usa REQUISITOS_RENDER y nodos ordenados por preferencia.
    `necesita`: lista de herramientas requeridas (ej. ["blender", "ffmpeg"]). Filtra nodos por catálogo de capacidades."""
    t = time.time() if t is None else t
    tipo = kw.get("tipo", "general")
    nodos_input = kw.get("nodos") or ORDEN_NODOS
    nodos_base = [n for n in (nodos_input if isinstance(nodos_input, list) else [nodos_input]) if n in ("maggabox", "a1", "mac")]
    if not nodos_base:
        nodos_base = ORDEN_NODOS
    if tipo == "render":
        nodos_base = ["maggabox", "a1", "mac"]
    necesita = kw.get("necesita") or []
    nodos, motivo_sin_nodo = _filtrar_nodos_por_capacidad(nodos_base, necesita)
    ordenes = kw.get("ordenes") or {}
    if not ordenes:
        ordenes = {n: orden for n in nodos}
    requisitos_base = REQUISITOS_RENDER if tipo == "render" else REQUISITOS
    s = {"id": kw.get("id") or "ESP-%s" % time.strftime("%m%d-%H%M%S", time.localtime(t)), "titulo": str(titulo).strip(),
            "tipo": tipo, "orden": orden, "ordenes": ordenes, "cwd": kw.get("cwd") or REPO, "pide": pide,
            "prioridad": int(kw.get("prioridad") or 2), "nodos": nodos,
            "requisitos": dict(requisitos_base, **(kw.get("requisitos") or {})),
            "espera_min": float(kw.get("espera_min", 15)), "ceder_max_min": float(kw.get("ceder_max_min", 90)),
            "duracion_max_min": float(kw.get("duracion_max_min", 90)), "reintentos": int(kw.get("reintentos", 3)),
            "retiene": bool(kw.get("retiene", True)), "estado": "pendiente", "creado": t, "espera_desde": t, "intentos": 0}
    if motivo_sin_nodo:
        s["estado"] = "sin_nodo"
        s["motivo"] = motivo_sin_nodo
    return s


def pedir(titulo, orden, d=None, **kw):
    """Lo que llaman los directores: deja la petición en la lista y devuelve su ficha. Si ya hay una petición viva con
    la misma orden, devuelve esa (nunca dos espacios para el mismo trabajo). Con `reposo_min`, si ese mismo trabajo falló o
    caducó hace menos de esos minutos, devuelve None."""
    sol = leer(d)
    reposo = float(kw.pop("reposo_min", 0) or 0) * 60
    for s in sol:
        if s.get("orden") != orden:
            continue
        if s.get("estado") in VIVOS:
            return s
        if reposo and s.get("estado") in ("fallido", "caducado") and time.time() - float(s.get("fin") or 0) < reposo:
            return None  # se intentó hace poco y no salió: quien pide no debe insistir en bucle
    s = nueva(titulo, orden, **kw)
    guardar(sol + [s], d)
    return s


def cumple(req, m):
    """PURA. ¿La medida `m` de un nodo cumple los requisitos? Devuelve (bool, motivo). Lo que no se pudo medir no
    cumple: sin dato no se lanza un trabajo pesado."""
    if not m or not m.get("alcanzable", True):
        return False, "nodo sin respuesta"
    if m.get("conversando"):
        return False, "hay una conversación con Astraura"
    if (req or {}).get("claude") and float(m.get("claude_descansa_min") or 0) > 0:  # LIM1206: va primero, no es falta de hueco
        return False, "Claude descansa %.0f min más por el límite de uso del plan" % float(m["claude_descansa_min"])
    # La presión de memoria solo la da macOS: en Linux no existe y no se exige. Lo demás, sin dato, no cumple.
    for clave, dato, peor, texto, obligatorio in (
            ("carga_max", "carga", lambda v, tope: v > tope, "carga %.1f en equivalente a 8 núcleos (máximo %s)", True),
            ("presion_max", "presion", lambda v, tope: v > tope, "presión de memoria %.0f (máximo %s)", False),
            ("swap_max_pct", "swap_pct", lambda v, tope: v > tope, "swap al %.0f %% (máximo %s %%)", True),
            ("ram_libre_min_mb", "ram_libre_mb", lambda v, tope: v < tope, "RAM libre %.0f MB (mínimo %s)", True)):
        tope = (req or {}).get(clave)
        if tope is None:
            continue
        v = m.get(dato)
        if v is not None and dato == "carga" and m.get("nucleos"):
            v = float(v) * 8.0 / float(m["nucleos"])  # carga equivalente a 8 núcleos: 4 en una máquina de 2 es 16
        if v is None:
            if obligatorio:
                return False, "%s sin medir" % dato
            continue
        if peor(float(v), float(tope)):
            return False, texto % (float(v), tope)
    estorban = [p for p in (req or {}).get("sin_procesos") or [] if p.lower() in [x.lower() for x in m.get("procesos") or []]]
    if estorban:
        return False, "%s abierto" % ", ".join(estorban)
    return True, "cumple"


def decidir(t, solicitudes, medidas, vida=None):
    """PURA. Una vuelta. `medidas` = {nodo: medida}; `vida` = {id: {"vivo": bool, "rc": int|None}} de las en curso.
    Devuelve (solicitudes nuevas, acciones [{"que": lanzar|cortar|avisar, "id", "nodo", "texto"}], retener {nodo: id})."""
    vida = vida or {}
    sol = [dict(s) for s in solicitudes]
    acc = []

    def aviso(s, texto, que="avisar", nodo=None):
        s["motivo"] = texto
        acc.append({"que": que, "id": s["id"], "nodo": nodo or s.get("nodo"), "texto": "%s: %s" % (s["titulo"], texto)})

    for s in sol:  # 1) las que corren: ¿acabaron o se pasaron de tiempo?
        if s["estado"] != "en_curso":
            continue
        v = vida.get(s["id"]) or {}
        if v and not v.get("vivo", True):
            s["estado"], s["fin"], s["rc"] = ("hecho" if v.get("rc") == 0 else "fallido"), t, v.get("rc")
            aviso(s, "terminó bien" if s["estado"] == "hecho" else "terminó con error (código %s)" % v.get("rc"))
        elif t - float(s.get("inicio") or t) > s["duracion_max_min"] * 60:
            s["estado"], s["fin"] = "fallido", t
            aviso(s, "superó los %d minutos de su espacio y se cerró" % s["duracion_max_min"], que="cortar")
    ocupados = {s.get("nodo") for s in sol if s["estado"] in ("cediendo", "en_curso")}
    for s in sol:  # 2) las que esperan con su nodo cediendo
        if s["estado"] != "cediendo":
            continue
        ok, motivo = cumple(s["requisitos"], medidas.get(s["nodo"]))
        if ok:
            s["estado"], s["inicio"] = "en_curso", t
            aviso(s, "arranca en %s" % s["nodo"], que="lanzar")
        elif "Claude descansa" in motivo:  # LIM1206: el nodo no cede por esto; se suelta y la petición espera
            s["estado"], s["motivo"] = "pendiente", "esperando (%s)" % motivo
            ocupados.discard(s["nodo"])
        elif t - float(s.get("cede_desde") or t) > s["ceder_max_min"] * 60:
            s["intentos"] = int(s.get("intentos") or 0) + 1
            ocupados.discard(s["nodo"])
            if s["intentos"] >= s["reintentos"]:
                s["estado"], s["fin"] = "caducado", t
                aviso(s, "no hubo hueco tras %d intentos (%s); se retira" % (s["intentos"], motivo))
            else:
                s["estado"], s["no_antes_de"], s["espera_desde"] = "pendiente", t + 3600, t + 3600
                aviso(s, "no hubo hueco en %d minutos (%s); se aplaza una hora" % (s["ceder_max_min"], motivo))
        else:
            s["motivo"] = "cediendo: %s" % motivo
    for s in sorted((x for x in sol if x["estado"] == "pendiente"), key=lambda x: (x["prioridad"], x["creado"])):  # 3) las pendientes
        if float(s.get("no_antes_de") or 0) > t:
            continue
        libres = [n for n in s["nodos"] if n not in ocupados]
        # Blocker: nunca dos Blender a la vez en un nodo (cerrojo por tipo render)
        if s.get("tipo") == "render":
            blender_ocupados = {s2.get("nodo") for s2 in sol if s2.get("tipo") == "render" and s2["estado"] in ("cediendo", "en_curso")}
            libres = [n for n in libres if n not in blender_ocupados]
        elegido, motivo, espera_claude = None, "sin nodo libre", False
        # Intenta nodos en orden de preferencia: primero los que vienen en s["nodos"], luego ORDEN_NODOS
        nodos_a_probar = list(s.get("nodos", [])) + [n for n in ORDEN_NODOS if n not in libres]
        for n in nodos_a_probar:
            if n not in libres:
                continue
            ok, motivo_n = cumple(s["requisitos"], medidas.get(n))
            if ok:
                elegido = n
                break
            motivo = "%s: %s" % (n, motivo_n)
            espera_claude = espera_claude or "Claude descansa" in motivo_n
            if n == nodos_a_probar[-1]:  # último nodo probado
                break  # salir del bucle para permitir ceder
        if elegido:
            s["estado"], s["nodo"], s["inicio"] = "en_curso", elegido, t
            ocupados.add(elegido)
            aviso(s, "arranca en %s" % elegido, que="lanzar", nodo=elegido)
        elif libres and not espera_claude and t - float(s.get("espera_desde") or s["creado"]) >= s["espera_min"] * 60:
            casa = libres[0]
            s["estado"], s["nodo"], s["cede_desde"] = "cediendo", casa, t
            ocupados.add(casa)
            aviso(s, "%s cede: no se lanzan agentes nuevos hasta que haya hueco (%s)" % (casa, motivo), nodo=casa)
        else:
            s["motivo"] = "esperando hueco (%s)" % motivo
    retener = {s["nodo"]: s["id"] for s in sol if s["estado"] in ("cediendo", "en_curso") and s.get("retiene", True)}
    return sol, acc, retener


# ───────────────────────── efectos ─────────────────────────

ORDEN_MEDIR = ("export LC_ALL=C; cut -d' ' -f1 /proc/loadavg; free -m | awk '/^Mem:/{print $7} /^Swap:/{print $2\" \"$3}'; "
               "pgrep -x blender | wc -l; nproc")


def _sale(cmd, timeout=25):
    try:
        r = subprocess.run(cmd, capture_output=True, text=True, timeout=timeout, stdin=subprocess.DEVNULL)
        return r.returncode, r.stdout or ""
    except (OSError, subprocess.SubprocessError):
        return 1, ""


def remoto(nodo, orden, timeout=40):
    """Corre una orden corta en un nodo remoto. Devuelve (rc, salida); (1, "") si no hay camino."""
    if nodo == "maggabox":
        return _sale([MB, orden], timeout=timeout)
    if nodo == "a1":
        try:
            if AQUI not in sys.path:
                sys.path.insert(0, AQUI)
            import oracle_nodo as O
            rc, out = O.ssh(orden, timeout=timeout)
            return rc, out or ""
        except Exception:  # noqa: BLE001  un nodo caído nunca rompe la vuelta
            return 1, ""
    return 1, ""


def medir_mac(mem=None, gobernador=GOBERNADOR, ahora=None, vigilar=("Blender",)):
    """La Mac: carga de 1 min, memoria (la del gobernador, que ya la mide bien) y procesos que estorban."""
    ahora = time.time() if ahora is None else ahora
    m = {"nodo": "mac", "alcanzable": True, "procesos": [], "conversando": False, "nucleos": os.cpu_count() or 8}
    try:
        m["carga"] = os.getloadavg()[0]
    except OSError:
        m["carga"] = None
    g = mem
    if g is None:
        try:
            if ahora - os.path.getmtime(gobernador) <= 240:
                with open(gobernador, encoding="utf-8") as f:
                    g = json.load(f)
        except (OSError, ValueError):
            g = None
    if isinstance(g, dict):
        m["presion"], m["ram_libre_mb"] = g.get("presion"), g.get("ram_libre_mb")
        if g.get("swap_mb") is not None:
            m["swap_pct"] = 100.0 * float(g["swap_mb"]) / float(g["swap_total_mb"]) if g.get("swap_total_mb") else 0.0
    for p in vigilar:
        if _sale(["pgrep", "-x", p], timeout=10)[1].strip():
            m["procesos"].append(p)
    try:
        if AQUI not in sys.path:
            sys.path.insert(0, AQUI)
        import prioridad_conversacion as PC
        m["conversando"] = bool(PC.activa(PC.leer_concesion()))
    except Exception:  # noqa: BLE001
        pass
    try:  # LIM1206: ¿descansa el equipo Claude por el límite del plan?
        import equipo_claude as _EQ
        _hasta = _EQ.limite_hasta(ahora=ahora)
        m["claude_descansa_min"] = round((_hasta - ahora) / 60.0, 1) if _hasta else 0
    except Exception:  # noqa: BLE001
        pass
    return m


def medida_de_texto(nodo, out):
    """PURA. La salida de ORDEN_MEDIR (cinco líneas al final) convertida en medida.
    Robusto ante formatos de salida variables: valida longitud y tipos antes de acceder."""
    lineas = [x.strip() for x in (out or "").strip().splitlines() if x.strip()]
    if len(lineas) < 5:
        return {"nodo": nodo, "alcanzable": False, "procesos": [], "error": f"salida incompleta: {len(lineas)} líneas"}
    l = lineas[-5:]
    try:
        carga = float(l[0])
        ram = float(l[1])
        swap_parts = l[2].split()
        if len(swap_parts) < 2:
            raise ValueError("swap incompleto")
        st, su = float(swap_parts[0]), float(swap_parts[1])
        nb = int(l[3])
        nucleos = int(l[4])
    except (IndexError, ValueError) as e:
        return {"nodo": nodo, "alcanzable": False, "procesos": [], "error": f"parseo: {e}"}
    return {"nodo": nodo, "alcanzable": True, "carga": carga, "nucleos": nucleos, "ram_libre_mb": ram, "presion": None,
            "swap_pct": (100.0 * su / st) if st else 0.0, "procesos": ["Blender"] if nb else [], "conversando": False}


def medir(nodos, mem=None):
    return {n: (medir_mac(mem) if n == "mac" else medida_de_texto(n, remoto(n, ORDEN_MEDIR)[1])) for n in nodos}


def _carpeta(s, d=None):
    p = os.path.join(d or DIR, s["id"])
    os.makedirs(p, exist_ok=True)
    return p


def lanzar(s, nodo, d=None):
    """Arranca el trabajo en su propio grupo de procesos (sobrevive al gobernador). Devuelve el pid o None."""
    orden = (s.get("ordenes") or {}).get(nodo) or s["orden"]
    if nodo == "mac":
        w = _carpeta(s, d)
        rc_f = os.path.join(w, "rc")
        try:
            os.remove(rc_f)
        except OSError:
            pass
        try:
            with open(os.path.join(w, "salida.log"), "ab") as log:
                p = subprocess.Popen(["/bin/sh", "-c", "( %s ); echo $? > %s" % (orden, shlex.quote(rc_f))],
                                     cwd=s.get("cwd") or REPO, env=dict(os.environ, PATH=PATH_TRABAJO, ESPACIO_ID=s["id"]),
                                     stdout=log, stderr=subprocess.STDOUT, stdin=subprocess.DEVNULL, start_new_session=True)
            return p.pid
        except OSError:
            return None
    w = "~/.starseed/espacios/%s" % s["id"]
    rc, out = remoto(nodo, "mkdir -p %s && cd %s && rm -f rc && (nohup sh -c %s > salida.log 2>&1 < /dev/null & echo $!)"
                     % (w, w, shlex.quote("( %s ); echo $? > rc" % orden)))
    ult = (out.strip().splitlines() or [""])[-1].strip()
    return int(ult) if ult.isdigit() else None


def vida_de(s, d=None):
    """{"vivo", "rc"} de un trabajo en curso. Un nodo remoto que no contesta se da por vivo (un corte de red no es un fallo)."""
    nodo, pid = s.get("nodo") or "mac", s.get("pid")
    if nodo == "mac":
        try:
            with open(os.path.join(d or DIR, s["id"], "rc"), encoding="utf-8") as f:
                return {"vivo": False, "rc": int(f.read().strip() or 1)}
        except (OSError, ValueError):
            pass
        try:
            os.kill(int(pid), 0)
            return {"vivo": True, "rc": None}
        except (OSError, TypeError, ValueError):
            return {"vivo": False, "rc": None}
    rc, out = remoto(nodo, "cd ~/.starseed/espacios/%s 2>/dev/null && (cat rc 2>/dev/null || (kill -0 %s 2>/dev/null && echo VIVO || echo MUERTO))"
                     % (s["id"], int(pid or 0)))
    ult = (out.strip().splitlines() or [""])[-1].strip()
    if ult.lstrip("-").isdigit():
        return {"vivo": False, "rc": int(ult)}
    return {"vivo": ult != "MUERTO", "rc": None}


def cortar(s):
    """Cierra SOLO el trabajo del espacio (su grupo de procesos), nunca otra cosa."""
    try:
        pid = int(s.get("pid") or 0)
    except (TypeError, ValueError):
        return
    if pid <= 1:
        return
    if (s.get("nodo") or "mac") == "mac":
        try:
            os.killpg(pid, signal.SIGTERM)
        except OSError:
            pass
    else:
        remoto(s["nodo"], "kill %d 2>/dev/null; true" % pid)


def registrar(acciones, medidas, d=None, avisar=None):
    """Deja cada suceso en sucesos.jsonl (fuera del repo) y avisa en el canal de diseño de lo que arranca o termina."""
    if not acciones:
        return
    os.makedirs(d or DIR, exist_ok=True)
    with open(os.path.join(d or DIR, "sucesos.jsonl"), "a", encoding="utf-8") as f:
        for a in acciones:
            f.write(json.dumps(dict(a, t=time.strftime("%Y-%m-%d %H:%M:%S"), medida=medidas.get(a.get("nodo"))), ensure_ascii=False) + "\n")
    try:
        if avisar is None:
            if AQUI not in sys.path:
                sys.path.insert(0, AQUI)
            import director_audiovisual as D
            avisar = lambda texto: D.publicar_entrega_en_metagenesis(texto, [], de="gobernador/espacios", contexto={"tipo": "espacio_dedicado"})  # noqa: E731
        for a in acciones:
            avisar("🧭 Espacio dedicado · %s" % a["texto"])
    except Exception:  # noqa: BLE001  el aviso nunca frena el reparto
        pass


def vuelta(d=None, mem=None, medir_fn=None, t=None, lanzar_fn=None, vida_fn=None, cortar_fn=None, avisar=None):
    """Una pasada completa: mide, decide, arranca o cierra, guarda y avisa. Devuelve {"retener", "acciones", "espacios"}."""
    t = time.time() if t is None else t
    sol = leer(d)
    vivas = [s for s in sol if s.get("estado") in VIVOS]
    if not vivas:
        return {"retener": {}, "acciones": [], "espacios": {}}
    vida = {s["id"]: (vida_fn or vida_de)(s, d) for s in vivas if s["estado"] == "en_curso"}
    nodos = sorted({n for s in vivas for n in (s["nodos"] if s["estado"] == "pendiente" else [s.get("nodo") or "mac"])})
    medidas = (medir_fn or medir)(nodos, mem)
    nuevas, acciones, retener = decidir(t, sol, medidas, vida)
    por_id = {s["id"]: s for s in nuevas}
    for a in acciones:
        s = por_id[a["id"]]
        if a["que"] == "lanzar":
            pid = (lanzar_fn or lanzar)(s, a["nodo"], d)
            if pid:
                s["pid"] = pid
            else:
                s["estado"], s["fin"], s["motivo"] = "fallido", t, "no se pudo arrancar en %s" % a["nodo"]
                a["texto"] = "%s: %s" % (s["titulo"], s["motivo"])
                if retener.get(a["nodo"]) == s["id"]:
                    retener.pop(a["nodo"])
        elif a["que"] == "cortar":
            (cortar_fn or cortar)(s)
    guardar(nuevas, d)
    registrar(acciones, medidas, d, avisar)
    return {"retener": retener, "acciones": acciones,
            "espacios": {s["id"]: {"titulo": s["titulo"], "estado": s["estado"], "nodo": s.get("nodo"), "motivo": s.get("motivo")}
                         for s in nuevas if s["estado"] in VIVOS}}


def pasar_por_gobernador(decision, medidas=None, d=None, vuelta_fn=None):
    """Lo llama gobernador-recursos.py en cada pasada: da la vuelta y, si la Mac tiene un espacio vivo que retiene,
    deja el gobernador reteniendo los arranques. Siempre escribe las dos claves, para que al soltar se borre la retención."""
    r = (vuelta_fn or vuelta)(d=d, mem=medidas)
    quien = r["retener"].get("mac")
    if quien:
        e = r["espacios"].get(quien) or {}
        return dict(decision, trabajadores=1, retener_arranques=True, retener_hasta=time.time() + RETENCION_S,
                    motivo="espacio dedicado a «%s» (%s): no se lanzan agentes nuevos" % (e.get("titulo") or quien, e.get("estado") or "vivo"),
                    espacio={"id": quien, "titulo": e.get("titulo"), "estado": e.get("estado")})
    return dict(decision, retener_arranques=False, retener_hasta=0, espacio=None)


def estado_json(d=None):
    """Devuelve el estado completo de espacios, nodos y límites de Claude como JSON."""
    sol = leer(d)
    vivas = [s for s in sol if s.get("estado") in VIVOS]
    
    # Medir nodos
    nodos = sorted({n for s in vivas for n in (s["nodos"] if s["estado"] == "pendiente" else [s.get("nodo") or "mac"])})
    if not nodos:
        nodos = list(NODOS)
    medidas = medir(nodos)
    
    # Leer límite de Claude (equipo-claude)
    limite_claude = None
    try:
        import equipo_claude as _EQ
        ahora = time.time()
        hasta = _EQ.limite_hasta(ahora=ahora)
        limite_claude = {
            "hasta": hasta,
            "texto": _EQ.fin_de_limite(ahora=ahora) if hasta else None,
        }
    except Exception:
        pass
    
    # Leer límites-claude.json (sesión, semana, Fable)
    limites_claude = None
    try:
        ruta = os.path.expanduser("~/.starseed/limites-claude.json")
        with open(ruta, encoding="utf-8") as f:
            limites_claude = json.load(f)
    except (OSError, ValueError):
        pass
    
    # Leer gobernador.json
    gobernador = None
    try:
        with open(GOBERNADOR, encoding="utf-8") as f:
            gobernador = json.load(f)
    except (OSError, ValueError):
        pass
    
    return {
        "espacios": sol,
        "nodos": {n: medidas.get(n) for n in NODOS + ("cloudroom",) if n in medidas or n == "cloudroom"},
        "limite_claude": limite_claude,
        "limites_claude": limites_claude,
        "gobernador": gobernador,
    }


def prioridad(id, nueva_prioridad, d=None):
    """Cambia la prioridad de un espacio vivo. Devuelve (ok, mensaje)."""
    if not 1 <= nueva_prioridad <= 3:
        return False, "Prioridad debe ser 1, 2 o 3"
    sol = leer(d)
    for s in sol:
        if s["id"] == id and s["estado"] in VIVOS:
            s["prioridad"] = nueva_prioridad
            guardar(sol, d)
            return True, f"Prioridad cambiada a {nueva_prioridad}"
    return False, "Espacio no encontrado o no está vivo"


def main(argv):
    orden = argv[0] if argv else "estado"
    if orden == "pedir":
        datos = json.loads(argv[1])
        s = pedir(datos.pop("titulo"), datos.pop("orden"), **datos)
        if s is None:
            print(json.dumps({"ok": False, "motivo": "reposo: se intentó hace poco y no salió"}, ensure_ascii=False))
        else:
            print(json.dumps({"ok": True, "id": s["id"], "estado": s["estado"]}, ensure_ascii=False))
    elif orden == "cancelar":
        sol = leer()
        for s in sol:
            if s["id"] == argv[1] and s["estado"] in VIVOS:
                if s["estado"] == "en_curso":
                    cortar(s)
                s["estado"], s["fin"], s["motivo"] = "cancelado", time.time(), "cancelado a mano"
        guardar(sol)
        print(json.dumps({"ok": True, "id": argv[1]}, ensure_ascii=False))
    elif orden == "prioridad":
        if len(argv) < 3:
            print(json.dumps({"ok": False, "motivo": "Uso: prioridad <id> <1|2|3>"}, ensure_ascii=False))
            return 1
        ok, msg = prioridad(argv[1], int(argv[2]))
        print(json.dumps({"ok": ok, "mensaje": msg}, ensure_ascii=False))
        return 0 if ok else 1
    elif orden == "vuelta":
        print(json.dumps(vuelta(), ensure_ascii=False))
    elif orden == "medir":
        print(json.dumps(medir(argv[1].split(",") if len(argv) > 1 else list(NODOS)), ensure_ascii=False))
    elif orden == "estado" and len(argv) > 1 and argv[1] == "--json":
        print(json.dumps(estado_json(), ensure_ascii=False))
    else:
        for s in leer()[-12:]:
            print("%s · %s · %s · nodo %s · %s" % (s["id"], s["estado"], s["titulo"], s.get("nodo") or "/".join(s["nodos"]), s.get("motivo") or ""))
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
