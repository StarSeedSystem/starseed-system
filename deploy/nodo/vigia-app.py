#!/usr/bin/env python3
"""Abre StarSeed OS en un nodo Linux y la reabre si se cae; si la cierra una persona, la deja cerrada (VIG0101A).

    vigia-app.py <app> [argumentos…]

Ocupa el sitio de la app en el arranque automático y en el menú (los pone `instalar-vigia-app.sh`).
  · Salida 0 («Salir del todo», o ya había otra abierta) o SIGTERM/SIGINT/SIGHUP (apagado, `kill`) → no se reabre.
  · Otra señal (sin memoria, fallo del motor web) o salida distinta de 0 → se reabre.
  · Al actualizarse, la app abre otra copia y sale con 0: esa copia pasa a ser la vigilada. El vigía adopta a los
    procesos huérfanos (PR_SET_CHILD_SUBREAPER) y así conoce también cómo acaba ella.
  · Si cae 5 veces en 10 minutos, espera 10 antes de volver a probar. Sin pantalla, termina.
Solo biblioteca estándar. Registro: ~/.starseed/vigia-app.log
"""
import ctypes
import os
import signal
import socket
import subprocess
import sys
import time

PROCESO = "starseed-native"
REGISTRO = os.path.expanduser("~/.starseed/vigia-app.log")
VENTANA_S, TOPE, DESCANSO_S = 600, 5, 600
ESPERA_COPIA_S = float(os.environ.get("VIGIA_ESPERA_COPIA_S", "60"))
ESPERA_REABRIR_S = float(os.environ.get("VIGIA_ESPERA_REABRIR_S", "5"))
DE_PERSONA = {signal.SIGTERM, signal.SIGINT, signal.SIGHUP}


def se_cayo(codigo):
    """PURA. `codigo` como lo da subprocess: negativo = señal."""
    return codigo != 0 and -codigo not in DE_PERSONA


def espera(caidas, ahora):
    """PURA. Segundos hasta reabrir, con los instantes de las caídas (la última incluida)."""
    recientes = [t for t in caidas if ahora - t < VENTANA_S]
    return DESCANSO_S if len(recientes) >= TOPE else ESPERA_REABRIR_S


def anotar(texto):
    try:
        os.makedirs(os.path.dirname(REGISTRO), exist_ok=True)
        if os.path.exists(REGISTRO) and os.path.getsize(REGISTRO) > 256 * 1024:
            os.replace(REGISTRO, REGISTRO + ".1")
        with open(REGISTRO, "a", encoding="utf-8") as f:
            f.write("%s · %s\n" % (time.strftime("%Y-%m-%d %H:%M:%S"), texto))
    except OSError:
        pass


def copia_hija():
    """pid de otra copia de la app que cuelga de este vigía, o None."""
    for pid in filter(str.isdigit, os.listdir("/proc")):
        try:
            with open("/proc/%s/stat" % pid) as f:
                nombre, resto = f.read().split("(", 1)[1].rsplit(")", 1)
        except (OSError, IndexError, ValueError):
            continue
        estado, padre = resto.split()[:2]
        if nombre == PROCESO and estado != "Z" and int(padre) == os.getpid():
            return int(pid)
    return None


def esperar_a(pid):
    """Espera a `pid` y recoge de paso a los demás huérfanos. Devuelve su código."""
    while True:
        otro, estado = os.waitpid(-1, 0)
        if otro == pid:
            return os.waitstatus_to_exitcode(estado)


def recoger():
    try:
        while os.waitpid(-1, os.WNOHANG)[0]:
            pass
    except ChildProcessError:
        pass


def sucesora():
    """La copia que abrió la app al actualizarse. Espera mientras quede algún hijo que pueda serlo."""
    fin = time.monotonic() + ESPERA_COPIA_S
    while time.monotonic() < fin:
        pid = copia_hija()
        if pid:
            return pid
        try:
            os.waitpid(-1, os.WNOHANG)
        except ChildProcessError:
            return None  # no queda nadie: se cerró del todo
        time.sleep(0.5)
    return copia_hija()


def hay_pantalla():
    d = os.environ.get("DISPLAY", "")
    if not d.startswith(":"):
        return True  # Wayland u otra: no se sabe, se intenta
    try:
        with socket.socket(socket.AF_UNIX) as s:
            s.settimeout(5)
            s.connect("/tmp/.X11-unix/X" + d[1:].split(".")[0])
        return True
    except OSError:
        return False


def vigilar(orden):
    ctypes.CDLL(None, use_errno=True).prctl(36, 1, 0, 0, 0)  # PR_SET_CHILD_SUBREAPER
    caidas = []
    while True:
        pid = subprocess.Popen(orden).pid
        anotar("abierta (pid %d)" % pid)
        while True:
            codigo = esperar_a(pid)
            if codigo != 0:
                break
            pid = sucesora()
            if not pid:
                anotar("cerrada con normalidad: no se reabre")
                return 0
            anotar("se reinició sola (pid %d)" % pid)
        if not se_cayo(codigo):
            anotar("cerrada con la señal %d: no se reabre" % -codigo)
            return 0
        caidas.append(time.monotonic())
        pausa = espera(caidas, caidas[-1])
        anotar("se cayó (%s): se reabre en %d s" % ("señal %d" % -codigo if codigo < 0 else "salida %d" % codigo, pausa))
        time.sleep(pausa)
        recoger()
        if not hay_pantalla():
            anotar("ya no hay pantalla: el vigía termina")
            return 0


if __name__ == "__main__":
    if len(sys.argv) < 2:
        sys.exit(__doc__)
    sys.exit(vigilar(sys.argv[1:]))
