#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Lanza un programa como hijo de python3 para que herede el permiso de disco.

POR QUÉ EXISTE. macOS protege ~/Documents con TCC, y el permiso de «Acceso total
al disco» se concede POR BINARIO, no por carpeta. En esta Mac lo tiene
/opt/homebrew/bin/python3 — por eso el vigilante, el guardia y el director leen el
repo sin problema — pero NO lo tienen /bin/zsh ni /bin/bash. De ahí que launchd
dijera «can't open input file» sobre un guion que existe y tiene permisos: el
archivo se ve (ls funciona) pero no se puede LEER (head dice «Operation not
permitted»). Medido con una sonda de launchd antes de escribir esto.

El remedio: que el shell no sea el programa del servicio, sino un hijo de python3.
Comprobado en la misma sonda: un `/bin/zsh` lanzado con subprocess desde un python3
de launchd sí lee ~/Documents, y un `node` nieto también. Mover los guiones fuera de
~/Documents no habría servido, porque lo que hacen es justamente trabajar ahí dentro.

  python3 lanzador-tcc.py [--cwd DIR] [--env-file F] [--env K=V] [--pesado] [--nombre NOMBRE] -- programa args...

ARRANQUE ESCALONADO (SAL1219D). Si el sistema lleva < 10 min encendido, cada servicio
espera un retardo estable (crc32 del nombre → 0–240 s). Los marcados `--pesado`
esperan además a que la carga de 1 min baje de 8 (tope 6 min). Variable de entorno
`STARSEED_SALTAR_ARRANQUE_ESCALONADO=1` lo desactiva.
"""
import os
import signal
import subprocess
import sys
import time
import zlib
from typing import Optional

STARSEED_SALTAR_ARRANQUE_ESCALONADO = "STARSEED_SALTAR_ARRANQUE_ESCALONADO"


def calcular_retraso_estable(nombre: str) -> int:
    """Retardo determinista 0–240 s a partir del crc32 del nombre."""
    return zlib.crc32(nombre.encode()) % 241


def obtener_tiempo_arranque_sistema() -> Optional[int]:
    """Lee kern.boottime vía sysctl; devuelve epoch segundos o None si falla."""
    try:
        resultado = subprocess.run(
            ["sysctl", "kern.boottime"],
            capture_output=True,
            text=True,
            timeout=2,
        )
        if resultado.returncode != 0:
            return None
        salida = resultado.stdout.strip()
        # Formato: kern.boottime: { sec = 1703000000, usec = 123456 } ...
        import re
        m = re.search(r"sec\s*=\s*(\d+)", salida)
        if m:
            return int(m.group(1))
    except Exception:
        pass
    return None


def sistema_recien_arrancado(umbral_seg: int = 600) -> bool:
    """True si el sistema lleva menos de umbral_seg (defecto 10 min) encendido."""
    boot = obtener_tiempo_arranque_sistema()
    if boot is None:
        return False
    return (time.time() - boot) < umbral_seg


def esperar_carga_baja(umbral: float = 8.0, timeout_seg: int = 360) -> None:
    """Espera a que la carga de 1 min baje de umbral; lanza TimeoutError si pasa timeout_seg."""
    inicio = time.time()
    while True:
        try:
            carga_1min = os.getloadavg()[0]
        except Exception:
            carga_1min = 0.0
        if carga_1min < umbral:
            return
        if time.time() - inicio >= timeout_seg:
            raise TimeoutError(f"Carga no bajó de {umbral} en {timeout_seg} s")
        time.sleep(5)


def arranque_escalonado_activado() -> bool:
    """False si la variable de entorno STARSEED_SALTAR_ARRANQUE_ESCALONADO=1."""
    return os.environ.get(STARSEED_SALTAR_ARRANQUE_ESCALONADO) != "1"


def main() -> None:
    cwd, entorno, i = None, dict(os.environ), 1
    pesado = False
    nombre_servicio = None
    while i < len(sys.argv) and sys.argv[i] != "--":
        if sys.argv[i] == "--cwd":
            cwd = sys.argv[i + 1]
            i += 2
        elif sys.argv[i] == "--env-file":
            try:
                for linea in open(os.path.expanduser(sys.argv[i + 1])):
                    linea = linea.strip()
                    if not linea or linea.startswith("#") or "=" not in linea:
                        continue
                    if linea.startswith("export "):
                        linea = linea[7:]
                    k, v = linea.split("=", 1)
                    entorno[k.strip()] = v.strip().strip('"').strip("'")
            except IOError:
                pass
            i += 2
        elif sys.argv[i] == "--env":
            k, v = sys.argv[i + 1].split("=", 1)
            entorno[k] = v
            i += 2
        elif sys.argv[i] == "--pesado":
            pesado = True
            i += 1
        elif sys.argv[i] == "--nombre":
            nombre_servicio = sys.argv[i + 1]
            i += 2
        else:
            i += 1

    orden = sys.argv[i + 1:] if i < len(sys.argv) else []
    if not orden:
        sys.stderr.write(
            "uso: lanzador-tcc.py [--cwd D] [--env-file F] [--env K=V] "
            "[--pesado] [--nombre NOMBRE] -- programa args\n"
        )
        sys.exit(2)

    # Arranque escalonado (SAL1219D)
    if arranque_escalonado_activado() and sistema_recien_arrancado():
        if nombre_servicio:
            retraso = calcular_retraso_estable(nombre_servicio)
            if retraso > 0:
                time.sleep(retraso)
        if pesado:
            try:
                esperar_carga_baja()
            except TimeoutError:
                pass  # Continúa aunque no baje la carga

    hijo = subprocess.Popen(orden, cwd=cwd, env=entorno)

    def traspasar(num, _marco):
        """launchd para el servicio mandando SIGTERM: que le llegue también al hijo."""
        try:
            hijo.send_signal(num)
        except Exception:
            pass

    for s in (signal.SIGTERM, signal.SIGINT, signal.SIGHUP):
        signal.signal(s, traspasar)

    try:
        sys.exit(hijo.wait())
    except KeyboardInterrupt:
        hijo.terminate()
        sys.exit(hijo.wait())


if __name__ == "__main__":
    main()
