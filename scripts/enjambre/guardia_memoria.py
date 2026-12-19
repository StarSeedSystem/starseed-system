# -*- coding: utf-8 -*-
"""Guardia de memoria de las pruebas de Python que corre el enjambre (SUP1219M, 2026-12-19).

Medido ese día a las 12:44: la puerta de SAL1219B corrió una prueba que anulaba `time.sleep` con un Mock y dejaba el
reloj de verdad: 240 s dando vueltas y apuntando cada llamada. En 80 s ocupaba 7,1 GB (la Mac tiene 8), el intercambio
pasó de 6 a 10 GB y el disco perdió 2 GB. El plazo de la puerta (120 s) la cortaba, pero con la Mac ya ahogada, y cada
reintento lo repetía.

Aquí se mira cada pocos segundos lo que ocupa DE VERDAD el grupo de procesos de la prueba: en macOS la «huella» (incluye
lo comprimido y lo que ya está en el intercambio; la memoria residente decía 0,1–1 GB de esos 7), en Linux VmRSS + VmSwap.
Si pasa del tope, corta ESA orden (un hijo del enjambre, nunca otro proceso) y lo dice con su nombre.
"""
from __future__ import annotations

import ctypes
import os
import subprocess
import sys
import threading

#: Tope de una orden de pruebas de Python, con todos sus hijos. La pasada entera de scripts/puente no llega a 1 GB.
TOPE_GB = float(os.environ.get("STARSEED_TOPE_MEMORIA_PRUEBAS_GB") or 2.0)
CADA_S = 2.0
GB = 1024.0 ** 3


class _UsoV0(ctypes.Structure):
    """`struct rusage_info_v0` de <sys/resource.h> (macOS)."""
    _fields_ = [("uuid", ctypes.c_uint8 * 16)] + [(n, ctypes.c_uint64) for n in (
        "usuario", "sistema", "pkg_idle", "interrupciones", "pageins", "fijada", "residente", "huella", "inicio", "fin")]


def huella_bytes(pid):
    """Memoria de un proceso contando lo comprimido y lo intercambiado; 0 si ya no existe o no se puede leer."""
    try:
        if sys.platform == "darwin":
            uso = _UsoV0()
            lib = ctypes.CDLL("/usr/lib/libproc.dylib")
            return int(uso.huella) if lib.proc_pid_rusage(int(pid), 0, ctypes.byref(uso)) == 0 else 0
        with open("/proc/%d/status" % int(pid), encoding="ascii", errors="replace") as f:
            return sum(int(l.split()[1]) * 1024 for l in f if l.startswith(("VmRSS:", "VmSwap:")))
    except (OSError, ValueError, AttributeError, IndexError):
        return 0


def pids_del_grupo(pgid):
    """Los procesos del grupo `pgid`; al menos el jefe (cada orden del enjambre es jefa de su grupo)."""
    try:
        salida = subprocess.run(["ps", "-axo", "pid=,pgid="], capture_output=True, text=True, timeout=10).stdout
        pares = [l.split() for l in salida.splitlines()]
        return sorted({int(p[0]) for p in pares if len(p) == 2 and p[1] == str(pgid)} | {int(pgid)})
    except (OSError, ValueError, subprocess.SubprocessError):
        return [int(pgid)]


def es_prueba_de_python(cmd):
    """PURA: ¿la orden corre pruebas de Python (`-m unittest`, `-m pytest` o `pytest …`)?"""
    partes = [str(a) for a in cmd] if isinstance(cmd, (list, tuple)) else str(cmd or "").split()
    return any(os.path.basename(a) in ("unittest", "pytest") for a in partes[:8])


class VigiaMemoria:
    """Vigila un proceso (y su grupo) mientras dure el `with`. `disparo` = {"motivo", "gb"} si tuvo que cortar."""

    def __init__(self, pid, matar, tope_gb=None, cada_s=None, medir=huella_bytes, grupo=pids_del_grupo):
        self.pid, self.matar, self.cada_s = int(pid), matar, CADA_S if cada_s is None else cada_s
        self.tope_gb = TOPE_GB if tope_gb is None else float(tope_gb)
        self.medir, self.grupo, self.disparo, self.maximo_gb = medir, grupo, None, 0.0
        self._fin = threading.Event()
        self._hilo = threading.Thread(target=self._mirar, daemon=True, name="vigia-memoria")

    def comprobar(self):
        """Una mirada: True si se pasó del tope y cortó."""
        gb = sum(self.medir(p) for p in self.grupo(self.pid)) / GB
        self.maximo_gb = max(self.maximo_gb, gb)
        if gb <= self.tope_gb:
            return False
        self.disparo = {"gb": round(gb, 1), "motivo": "ocupaba %.1f GB de memoria (tope %.1f GB): suele ser un bucle que apunta "
                        "llamadas en un Mock (time.sleep anulado con el reloj de verdad)" % (gb, self.tope_gb)}
        self.matar()
        return True

    def _mirar(self):
        while not self._fin.wait(self.cada_s):
            try:
                if self.comprobar():
                    return
            except Exception:  # noqa: BLE001 — un fallo al medir no tumba la puerta
                pass

    def __enter__(self):
        if self.tope_gb > 0:
            self._hilo.start()
        return self

    def __exit__(self, *_exc):
        self._fin.set()
        return False
