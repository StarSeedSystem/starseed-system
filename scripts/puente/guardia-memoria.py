#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Hace convivir al motor local de Astraura con el enjambre, en una Mac de 8 GB.

El problema, medido: `llama-server` de BitNet ocupa ~800 MB y no los suelta nunca.
Con el enjambre trabajando, la máquina se queda por debajo del umbral de 1400 MB y
los agentes se pasan la vida esperando: 38 avisos de «esperando memoria» en una sola
corrida. Y apagarlo a mano no es respuesta: cuando el enjambre para, Astraura
debería tener su motor otra vez.

Así que no se elige. Se turnan:

  · Si el orquestador está vivo Y queda poca memoria → SIGSTOP a llama-server;
    SIGKILL a tts-server (Metal fija su memoria wired: no se libera con SIGSTOP,
    medido: wired 3,9 -> 1,9 GB al matar, no al congelar; freeze solo retiene RAM).
    Vuelve con SIGCONT (BitNet) o se relanza (tts-server).
  · Si el orquestador para y hay holgura → SIGCONT. Astraura recupera su motor sola.
  · Con poca memoria y sin conversación (1031) → se pide a Astraura DORMIR su BitNet local
    antes que congelarlo: dormido suelta su RAM de verdad (mlock), congelado no.

Un proceso congelado por nosotros se anota, para no reanudar jamás uno que el dueño
hubiera parado él mismo.

  python3 scripts/puente/guardia-memoria.py
"""

import importlib.util, json, os, re, signal, subprocess, sys, time
import urllib.request

RAIZ = os.environ.get("STARSEED_ROOT") or "/Users/alex/Documents/starseed-os-main"
INTERVALO_S = int(os.environ.get("STARSEED_GUARDIA_S", "45"))
CONGELAR_BAJO_MB = int(os.environ.get("STARSEED_CONGELAR_MB", "1600"))
REANUDAR_SOBRE_MB = int(os.environ.get("STARSEED_REANUDAR_MB", "2600"))
MARCA = "/tmp/starseed-%s-congelado-por-el-guardia"
URL_ASTRAURA = os.environ.get("STARSEED_ASTRAURA_URL") or "http://127.0.0.1:8000"
SUENO_CADA_MIN = float(os.environ.get("STARSEED_SUENO_CADA_MIN", "10"))
MOTORES = ["llama-server", "tts-server"]
PATRON_ORQ = re.compile(r"^[^ ]*[Pp]ython[0-9.]* +-u +.*starseed-enjambre\.py")

_spec = importlib.util.spec_from_file_location(
    "puente", os.path.join(os.path.dirname(os.path.abspath(__file__)), "puente.py")
)
_p = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(_p)

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import prioridad_conversacion as _conv  # noqa: E402
import agentes_huerfanos as _huerf  # noqa: E402


def barrer_trabajadores_huerfanos():
    """(2026-09-23) Mata los `node (vitest N)` adoptados por init: su vitest ya murió y
    nadie leerá sus resultados, pero cada uno retiene ~2,2 GB. Cinco de ellos dejaron la
    Mac sin RAM y Genesis sin contestar. Devuelve los pids cortados."""
    try:
        s = subprocess.run(
            ["ps", "-eo", "pid=,ppid=,args="], capture_output=True, text=True, timeout=20
        ).stdout
    except Exception:
        return []
    filas = []
    for l in s.splitlines():
        partes = l.split(None, 2)
        if len(partes) == 3:
            filas.append(tuple(partes))
    cortados = []
    for pid in _huerf.trabajadores_huerfanos(filas):
        try:
            os.kill(pid, signal.SIGKILL)
            cortados.append(pid)
        except Exception:
            pass
    return cortados


def libres_mb():
    """Memoria realmente disponible: libre + inactiva (el sistema la reclama sola)."""
    try:
        s = subprocess.run(
            ["vm_stat"], capture_output=True, text=True, timeout=20
        ).stdout
        pagina = int(re.search(r"page size of (\d+)", s).group(1))

        def n(clave):
            m = re.search(clave + r":\s+(\d+)", s)
            return int(m.group(1)) * pagina if m else 0

        return (n("Pages free") + n("Pages inactive")) // (1024 * 1024)
    except Exception:
        return None


def procesos():
    """({motor: {pid: estado}}, orquestador_vivo, ps_ok), solo de los motores vigilados."""
    motores, orq, ps_ok = {m: {} for m in MOTORES}, True, False
    try:
        s = subprocess.run(
            ["ps", "-eo", "pid=,state=,comm="],
            capture_output=True,
            text=True,
            timeout=20,
        ).stdout
        ps_ok = True
    except Exception:
        return motores, True, False
    for l in s.splitlines():
        partes = l.split(None, 2)
        if len(partes) < 3:
            continue
        pid, estado, ejecutable = partes
        nombre = os.path.basename(ejecutable.strip())
        if nombre in motores:
            motores[nombre][int(pid)] = estado
    try:
        a = subprocess.run(
            ["ps", "-eo", "args="], capture_output=True, text=True, timeout=20
        ).stdout
        orq = any(PATRON_ORQ.match(l) for l in a.splitlines())
    except Exception:
        orq = True
    return motores, orq, ps_ok


def ruta_marca(motor):
    return MARCA % motor


def leer_marca(motor):
    """Los pids de ESTE motor que congelo este guardia; conjunto vacio si no consta."""
    try:
        crudo = open(ruta_marca(motor), encoding="utf-8").read().split()
    except Exception:
        return set()
    return {int(t) for t in crudo if t.isdigit()}


def guardar_marca(motor, pids):
    if not pids:
        try:
            os.remove(ruta_marca(motor))
        except Exception:
            pass
        return
    with open(ruta_marca(motor), "w", encoding="utf-8") as f:
        f.write("\n".join(str(p) for p in sorted(pids)))


def swap_pct():
    """Porcentaje aproximado de swap usada (macOS sysctl)."""
    try:
        s = subprocess.run(
            ["sysctl", "-n", "vm.swapusage"],
            capture_output=True, text=True, timeout=5
        ).stdout
        partes = s.split("/")
        if len(partes) == 2:
            usado = float(partes[0].strip().split()[0])
            total = float(partes[1].strip().split()[0])
            if total > 0:
                return round((usado / total) * 100, 1)
    except Exception:
        pass
    return 0.0


def congelado_min(motor):
    """Minutos que lleva congelado un motor (por mtime del archivo MARCA)."""
    try:
        mtime = os.stat(ruta_marca(motor)).st_mtime
        return (time.time() - mtime) / 60.0
    except Exception:
        return 0.0


def obtener_congelados(
    motores_dict, leer_marca_fn=leer_marca, guardar_marca_fn=guardar_marca
):
    """Devuelve los motores con al menos un PID en estado 'T' en la marca."""
    congelados = set()
    for motor in MOTORES:
        marcados = leer_marca_fn(motor)
        if not marcados:
            continue
        parados = {p for p in marcados if "T" in motores_dict.get(motor, {}).get(p, "")}
        if parados:
            congelados.add(motor)
            if parados != marcados:
                guardar_marca_fn(motor, parados)
        else:
            guardar_marca_fn(motor, set())
    return congelados


def accion_para(motor, congelado_min, swap_pct):
    """Decisión pura por motor: congelar, matar o nada.

    Reglas (CNS1010): tts-server siempre se mata (SIGKILL, Metal no libera con SIGSTOP);
    llama-server se congela (SIGSTOP); si lleva congelado > 20 min y la swap usada
    es >= 80 %, también SIGKILL. Cualquier otro motor: nada.
    El docstring antiguo decía que Metal paginaba con SIGSTOP; es falso: la memoria
    fija (wired) no se libera aunque el proceso esté parado (medido: wired 3,9 -> 1,9 GB
    al matar los dos procesos, no al congelarlos).
    """
    if motor not in MOTORES:
        return "nada"
    if motor == "tts-server":
        return "matar"
    if motor == "llama-server":
        if congelado_min > 20 and swap_pct >= 80:
            return "matar"
        return "congelar"
    return "nada"


def decidir(orquestador_vivo, libre_mb, congelados, motores, conversando=False):
    """Que hacer, pura: lista de (motor, 'congelar'|'descongelar').

    `congelados` son los motores que el guardia tiene marcados Y verificados como
    parados (estado 'T') en este ciclo.

    Reglas:
      · Sin medida de memoria (`libre_mb is None`) no se toca nada, en ningun sentido.
      · Enjambre vivo y menos de CONGELAR_BAJO_MB libres: se congela todo motor suelto.
      · Sin enjambre y mas de REANUDAR_SOBRE_MB libres: se reanuda lo congelado por
        nosotros. Entre ambos umbrales no se hace nada (histeresis).
    """
    acciones = []
    if conversando:
        return [(m, "descongelar") for m in motores if m in congelados]
    if libre_mb is None:
        return acciones
    for motor in motores:
        if motor not in congelados:
            if orquestador_vivo and libre_mb < CONGELAR_BAJO_MB:
                acciones.append((motor, "congelar"))
        elif not orquestador_vivo and libre_mb > REANUDAR_SOBRE_MB:
            acciones.append((motor, "descongelar"))
    return acciones


def main():
    print(
        "Guardia de memoria · vigilados: %s · congela bajo %d MB con el enjambre "
        "vivo, reanuda sobre %d MB"
        % (", ".join(MOTORES), CONGELAR_BAJO_MB, REANUDAR_SOBRE_MB)
    )
    _p.decir(
        "Guardia de memoria en marcha: los motores locales (%s) y el enjambre se "
        "turnan en vez de pelearse por la RAM." % ", ".join(MOTORES),
        "guardia",
        "hecho",
    )
    while True:
        try:
            cortados = barrer_trabajadores_huerfanos()
            if cortados:
                print("huérfanos de vitest cortados: %s" % cortados, flush=True)
                _p.decir(
                    "Cortados %d trabajadores de pruebas huérfanos (su vitest ya había muerto; "
                    "retenían ~2 GB cada uno)." % len(cortados),
                    "guardia",
                    "aviso",
                )
        except Exception as e:
            print("guardia huérfanos: %s: %s" % (type(e).__name__, e), flush=True)
        try:
            motores, orq, ps_ok = procesos()
            vivos = [m for m in MOTORES if motores[m]]

            congelados = obtener_congelados(motores) if ps_ok else set()

            conversando = _conv.activa(_conv.leer_concesion())
            acciones = decidir(orq, libres_mb(), congelados, vivos, conversando)

            if conversando or _conv.leer_marca():
                print("conversación: %s" % _conv.aplicar(), flush=True)

            for motor, accion in acciones:
                if accion == "congelar":
                    cong_min = congelado_min(motor)
                    swp = swap_pct()
                    sueltos = {p for p, e in motores[motor].items() if "T" not in e}
                    hechos = set()
                    for pid in sueltos:
                        decision = accion_para(motor, cong_min, swp)
                        if decision == "matar":
                            try:
                                os.kill(pid, signal.SIGKILL)
                                hechos.add(pid)
                            except Exception:
                                pass
                            marcados = leer_marca(motor)
                            marcados.discard(pid)
                            guardar_marca(motor, marcados)
                        elif decision == "congelar":
                            guardar_marca(motor, leer_marca(motor) | {pid})
                            try:
                                os.kill(pid, signal.SIGSTOP)
                            except Exception:
                                marcados = leer_marca(motor)
                                marcados.discard(pid)
                                guardar_marca(motor, marcados)
                                continue
                            hechos.add(pid)
                    msg = "matado" if hechos and motor == "tts-server" else "congelado"
                    if hechos:
                        _p.decir(
                            "%s %s (pids %s) con el enjambre trabajando. "
                            "Vuelve solo cuando pare y haya holgura (o se relanza)."
                            % (motor, msg, ", ".join(map(str, sorted(hechos)))),
                            "guardia",
                            "aviso",
                        )
                else:
                    for pid in leer_marca(motor):
                        try:
                            os.kill(pid, signal.SIGCONT)
                        except Exception:
                            pass
                    guardar_marca(motor, set())
        except Exception as e:
            print("guardia: %s: %s" % (type(e).__name__, e), flush=True)
        antes = _conv.activa(_conv.leer_concesion())
        for _ in range(max(1, INTERVALO_S // 5)):
            time.sleep(5)
            if _conv.activa(_conv.leer_concesion()) != antes:
                break


if __name__ == "__main__":
    sys.exit(main() or 0)