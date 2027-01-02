#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Arranque escalonado tras encender la Mac (MAC0101A, 01-01-2027).

La Mac de 8 GB se reinició sola tres veces (31-12 15:37, 01-01 01:33 y 16:35). Tras cada encendido launchd
arrancaba de golpe unos 40 servicios de MetaGenesis junto con los motores de IA, Cloudroom, Chrome y Drive:
a los 5 minutos la carga pasaba de 300 y la swap iba por 4 de 5 GB.

Este envoltorio lo pone launchd delante de los servicios que no hacen falta en el primer minuto. Solo espera
si la máquina acaba de encender: a cada servicio le toca su RANURA (INICIO_S + ranura × PASO_S segundos desde el
arranque del sistema), y mientras siga dentro de la ventana de arranque y la carga esté por encima de
CARGA_POR_NUCLEO × núcleos, espera un poco más (como mucho EXTRA_MAX_S). Después se convierte en el programa
con exec: mismo PID, mismo binario de python3 (conserva el «Acceso total al disco») y nada queda en medio.

Si launchd lo relanza más tarde (KeepAlive tras un fallo), el sistema ya lleva rato encendido y no espera nada.
`STARSEED_ESCALON=0` lo desactiva sin reinstalar nada.

  arranque_escalonado.py <ranura> -- <programa> [args...]
"""
import os
import subprocess
import sys
import time

INICIO_S = 60
PASO_S = 20
VENTANA_S = 15 * 60
CARGA_POR_NUCLEO = 6.0
EXTRA_MAX_S = 300
TRAMO_S = 15


def segundos_encendida(ahora=None):
    """Segundos desde el arranque del sistema, o None si no se puede saber."""
    ahora = time.time() if ahora is None else ahora
    if sys.platform == "darwin":
        try:
            out = subprocess.run(["sysctl", "-n", "kern.boottime"], capture_output=True, text=True, timeout=5).stdout
            sec = int(out.split("sec =")[1].split(",")[0])
            return max(0.0, ahora - sec)
        except (OSError, subprocess.SubprocessError, IndexError, ValueError):
            return None
    try:
        with open("/proc/uptime", encoding="utf-8") as f:
            return float(f.read().split()[0])
    except (OSError, ValueError, IndexError):
        return None


def espera_inicial(encendida_s, ranura, inicio=INICIO_S, paso=PASO_S):
    """PURA: segundos que hay que esperar ahora para llegar a la ranura. 0 si ya pasó o no se sabe."""
    if encendida_s is None:
        return 0.0
    return max(0.0, inicio + max(0, int(ranura)) * paso - encendida_s)


def seguir_esperando(encendida_s, carga, nucleos, esperado_extra, ventana=VENTANA_S,
                     carga_por_nucleo=CARGA_POR_NUCLEO, extra_max=EXTRA_MAX_S):
    """PURA: ¿otro tramo de espera? Solo recién encendida, con la carga alta y sin pasar del máximo extra."""
    if encendida_s is None or carga is None or encendida_s >= ventana or esperado_extra >= extra_max:
        return False
    return carga > carga_por_nucleo * max(1, int(nucleos or 1))


def activo(entorno=None):
    entorno = os.environ if entorno is None else entorno
    return str(entorno.get("STARSEED_ESCALON", "1")).strip() != "0"


def separar(argv):
    """['3', '--', 'prog', 'a'] → (3, ['prog', 'a']). Lanza ValueError si falta algo."""
    if "--" not in argv:
        raise ValueError("falta «--» antes del programa")
    i = argv.index("--")
    if i != 1 or len(argv) <= i + 1:
        raise ValueError("uso: arranque_escalonado.py <ranura> -- <programa> [args...]")
    return int(argv[0]), argv[i + 1:]


def main(argv=None, dormir=time.sleep, reloj=segundos_encendida, carga=None, ejecutar=os.execv):
    argv = sys.argv[1:] if argv is None else argv
    ranura, programa = separar(argv)
    if activo():
        espera = espera_inicial(reloj(), ranura)
        if espera > 0:
            print("arranque escalonado: ranura %d, espero %d s a que la Mac termine de encender" % (ranura, espera),
                  flush=True)
            dormir(espera)
        leer_carga = carga or (lambda: os.getloadavg()[0])
        extra = 0.0
        while seguir_esperando(reloj(), leer_carga(), os.cpu_count(), extra):
            dormir(TRAMO_S)
            extra += TRAMO_S
        if extra:
            print("arranque escalonado: %d s más por la carga" % extra, flush=True)
    ejecutar(programa[0], programa)


if __name__ == "__main__":
    main()
