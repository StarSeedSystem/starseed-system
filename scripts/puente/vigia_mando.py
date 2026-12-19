# -*- coding: utf-8 -*-
"""Vigía del servidor del Mando: si deja de contestar, lo reinicia y lo cuenta (SAL1219B, 2026-12-19).

Esa madrugada la Mac se quedó sin memoria y `/api/mando/medidores` dejó de contestar: la app decía «No se pudo leer el
detalle» hasta que Maggasukha reinició a mano. Cada 3 min (agenda de directores) pide ese medidor con un tope de 20 s:
  · dos fallos seguidos (sin respuesta, 5xx o JSON roto) → `launchctl kickstart -k` del servicio del Mando;
  · contesta, pero el servidor ocupa más de 2,5 GB y nadie tiene una conexión abierta → el mismo reinicio;
  · nunca más de un reinicio cada 15 min, y un servidor que lleva menos de 5 min arrancando no cuenta como fallo
    (el reconstructor también lo reinicia al poner una versión nueva).
Solo toca ese servicio propio: no cierra Hermes, Cloudroom ni ninguna app. Un dato que no se pudo medir es None («no lo
sé») y con None no se reinicia por memoria.

Uso: vigia_mando.py revisar [--aplicar]      (sin --aplicar solo dice lo que haría)
"""
from __future__ import annotations

import argparse
import fcntl
import json
import os
import re
import subprocess
import sys
import time
import urllib.error
import urllib.request

DIRECTORIO = os.path.dirname(os.path.abspath(__file__))
URL = "http://127.0.0.1:9002/api/mando/medidores?clave=agentes"
PUERTO, SERVICIO, QUIEN = 9002, "com.starseed.mando", "vigia-mando"
ESTADO = os.path.expanduser("~/.starseed/vigia-mando.json")
TOPE_PETICION_S = 20
FALLOS_PARA_REINICIAR = 2
ESPERA_TRAS_REINICIO_S = 4 * 60
ENTRE_REINICIOS_S = 15 * 60
ARRANQUE_S = 5 * 60
#: De memoria de verdad (huella). Con la Mac ahogada la residente engaña: medido, 0,1 GB residentes y 1,7 de huella a los
#: 75 s de arrancar, que es lo normal; su montón tiene un tope de 3 GB.
MEMORIA_MAX_MB = 2560


# ── decisión (pura) ──────────────────────────────────────────────────────────

def decidir(contesta, error, servidor, fallos, ultimo_reinicio, ahora):
    """PURA: (acción «reiniciar»|«nada», motivo, fallos que quedan apuntados).

    `servidor`: {"edad_s", "mb", "conexiones"}; cada dato puede ser None (no se pudo medir)."""
    hace = ahora - float(ultimo_reinicio or 0)
    espera = "" if hace >= ENTRE_REINICIOS_S else "ya lo reinicié hace %d min (como mucho uno cada %d)" % (hace // 60, ENTRE_REINICIOS_S // 60)
    if contesta:
        mb = servidor.get("mb")
        if mb is None or mb <= MEMORIA_MAX_MB:
            return "nada", "contesta", 0
        if servidor.get("conexiones") is not False:
            return "nada", "contesta; ocupa %.1f GB, pero hay alguien usándolo" % (mb / 1024.0), 0
        if espera:
            return "nada", "contesta; ocupa %.1f GB, pero %s" % (mb / 1024.0, espera), 0
        return "reiniciar", "ocupaba %.1f GB y nadie lo estaba usando" % (mb / 1024.0), 0
    edad = servidor.get("edad_s")
    if edad is not None and edad < ARRANQUE_S:
        return "nada", "está arrancando (lleva %d s)" % edad, fallos
    fallos += 1
    if fallos < FALLOS_PARA_REINICIAR:
        return "nada", "no contesta (%s): %d de %d" % (error, fallos, FALLOS_PARA_REINICIAR), fallos
    if espera:
        return "nada", "sigue sin contestar (%s) y %s" % (error, espera), fallos
    return "reiniciar", "%d comprobaciones seguidas sin contestar bien (%s)" % (fallos, error), 0


def segundos_de_etime(texto):
    """PURA: «[[dd-]hh:]mm:ss» de `ps -o etime=` → segundos, o None."""
    m = re.match(r"^\s*(?:(?:(\d+)-)?(\d+):)?(\d+):(\d+)\s*$", str(texto or ""))
    if not m:
        return None
    d, h, mi, s = (int(x or 0) for x in m.groups())
    return ((d * 24 + h) * 60 + mi) * 60 + s


# ── medios (lo único que toca la máquina) ────────────────────────────────────

def _orden(args, tope=10):
    try:
        r = subprocess.run(args, capture_output=True, text=True, timeout=tope)
        return r.returncode, (r.stdout or "").strip(), (r.stderr or "").strip()
    except (OSError, subprocess.SubprocessError) as e:
        return 1, "", type(e).__name__


class Medios:
    def contesta(self, tope=TOPE_PETICION_S):
        """(True, "") si el Mando contesta; un 4xx también cuenta: el servidor está vivo."""
        try:
            with urllib.request.urlopen(urllib.request.Request(URL, headers={"Accept": "application/json"}), timeout=tope) as r:
                json.loads(r.read().decode("utf-8", "replace") or "{}")
            return True, ""
        except urllib.error.HTTPError as e:
            return (True, "") if e.code < 500 else (False, "HTTP %d" % e.code)
        except ValueError:
            return False, "respuesta que no es JSON"
        except Exception as e:  # noqa: BLE001 — URLError, timeout, conexión cortada…
            return False, "sin respuesta: %s" % type(getattr(e, "reason", None) or e).__name__

    def servidor(self):
        """Edad, memoria de verdad (con lo comprimido) y conexiones abiertas del servidor del puerto 9002."""
        dato = {"edad_s": None, "mb": None, "conexiones": None}
        rc, pids, _ = _orden(["lsof", "-nP", "-iTCP:%d" % PUERTO, "-sTCP:LISTEN", "-t"])
        pid = pids.split()[0] if rc == 0 and pids.split() else ""
        if pid:
            try:
                sys.path.insert(0, os.path.join(os.path.dirname(DIRECTORIO), "enjambre"))
                import guardia_memoria

                dato["mb"] = round(guardia_memoria.huella_bytes(int(pid)) / 1048576.0) or None
            except Exception:  # noqa: BLE001
                pass
            rc, abiertas, mal = _orden(["lsof", "-nP", "-iTCP:%d" % PUERTO, "-sTCP:ESTABLISHED", "-t"])
            dato["conexiones"] = bool(abiertas) if rc in (0, 1) and not mal else None
        else:  # nadie escucha: puede estar arrancando; la edad la da el servicio
            m = re.search(r"^\s*pid = (\d+)", _orden(["launchctl", "print", "gui/%d/%s" % (os.getuid(), SERVICIO)])[1], re.M)
            pid = m.group(1) if m else ""
        if pid:
            dato["edad_s"] = segundos_de_etime(_orden(["ps", "-o", "etime=", "-p", pid])[1])
        return dato

    def reiniciar(self):
        rc, _out, mal = _orden(["launchctl", "kickstart", "-k", "gui/%d/%s" % (os.getuid(), SERVICIO)], tope=60)
        return "" if rc == 0 else (mal or "launchctl salió con %d" % rc)[:160]

    def intercambio(self):
        m = re.search(r"used = ([\d.]+)M", _orden(["sysctl", "-n", "vm.swapusage"])[1])
        return "%.1f GB" % (float(m.group(1)) / 1024) if m else "no lo sé"

    def avisar(self, texto):
        sys.path.insert(0, DIRECTORIO)
        import director_chat

        director_chat.publicar(texto, de=QUIEN, rol="director", tipo="aviso")


def esperar(medios, tope_s=ESPERA_TRAS_REINICIO_S, reloj=time.monotonic, dormir=time.sleep):
    """Segundos que tardó en volver a contestar, o None si no lo hizo en `tope_s`."""
    inicio = reloj()
    while reloj() - inicio < tope_s:
        if medios.contesta(tope=10)[0]:
            return int(reloj() - inicio)
        dormir(5)
    return None


# ── una pasada ───────────────────────────────────────────────────────────────

def _leer(ruta):
    try:
        with open(ruta, encoding="utf-8") as f:
            d = json.load(f)
        return d if isinstance(d, dict) else {}
    except (OSError, ValueError):
        return {}


def revisar(aplicar=False, medios=None, ahora=None, ruta=None, espera=esperar):
    """Una comprobación. Sin `aplicar` no reinicia, no avisa y no apunta nada."""
    medios, ahora, ruta = medios or Medios(), time.time() if ahora is None else ahora, ruta or ESTADO
    est = _leer(ruta)
    contesta, error = medios.contesta()
    servidor = medios.servidor()
    accion, motivo, fallos = decidir(contesta, error, servidor, int(est.get("fallos") or 0), est.get("ultimo_reinicio"), ahora)
    res = {"accion": accion, "motivo": motivo, "fallos": fallos, "servidor": servidor}
    if not aplicar:
        return res
    est.update(fallos=fallos, t=ahora, resultado=motivo)
    if accion == "reiniciar":
        antes = medios.intercambio()
        mal = medios.reiniciar()
        est["ultimo_reinicio"] = ahora  # aunque falle: no se insiste cada 3 min
        tardo = None if mal else espera(medios)
        final = ("launchctl no pudo: %s" % mal) if mal else (
            "contesta otra vez a los %d s" % tardo if tardo is not None else "a los 4 min sigue sin contestar")
        est["resultado"] = res["motivo"] = "reiniciado: %s · %s" % (motivo, final)
        try:
            medios.avisar("Reinicié el servidor del Mando: %s. Intercambio en ese momento: %s. Ahora %s." % (motivo, antes, final))
        except Exception:  # noqa: BLE001 — sin chat, el reinicio vale igual
            pass
    os.makedirs(os.path.dirname(ruta) or ".", exist_ok=True)
    tmp = "%s.tmp-%d" % (ruta, os.getpid())
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(est, f, ensure_ascii=False)
    os.replace(tmp, ruta)
    return res


def main(argv=None):
    ap = argparse.ArgumentParser(description="Vigía del servidor del Mando")
    ap.add_argument("orden", choices=["revisar"])
    ap.add_argument("--aplicar", action="store_true", help="reinicia y avisa de verdad")
    args = ap.parse_args(argv)
    os.makedirs(os.path.dirname(ESTADO), exist_ok=True)
    with open(ESTADO + ".lock", "w") as cerrojo:
        try:
            fcntl.flock(cerrojo, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except OSError:
            print("ya hay una comprobación en marcha")
            return 0
        print(json.dumps(revisar(args.aplicar), ensure_ascii=False))
    return 0


if __name__ == "__main__":
    sys.exit(main())
