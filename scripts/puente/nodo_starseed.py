# -*- coding: utf-8 -*-
"""Despliega y revisa el nodo StarSeed (almacén, neuronas virtuales, contenedores, nodos virtuales, IA) en el A1.

    python3 scripts/puente/nodo_starseed.py desplegar   # paquete → A1, entorno (sin imprimir), servicios, comprobación
    python3 scripts/puente/nodo_starseed.py estado      # salud, capacidad y servicios, sin direcciones ni llaves
    python3 scripts/puente/nodo_starseed.py alta        # datos para dar de alta el nodo en la base (solo la huella)
    python3 scripts/puente/nodo_starseed.py quitar      # servicios, contenedores y red fuera; los datos se quedan

Contrato: architecture/nodos-starseed-1224.md. La llave del nodo se crea aquí, se guarda en ~/.starseed/env y viaja por
la entrada estándar de SSH. La clave de servicio de la base NUNCA va al nodo.
"""
import argparse
import hashlib
import io
import json
import os
import secrets
import sys
import tarfile

DIR = os.path.dirname(os.path.abspath(__file__))
if DIR not in sys.path:
    sys.path.insert(0, DIR)
RAIZ = os.path.dirname(os.path.dirname(DIR))
SERVICIOS = os.path.join(RAIZ, "servicios")

import oracle_nodo as on  # noqa: E402
from puerta_datos import poner_en_env  # noqa: E402

NODO = "a1"
VAR_LLAVE = "NODO_STARSEED_A1_LLAVE"
#: Lo que ofrece el A1. Es poco a propósito: allí viven también la puerta de datos y las tareas de Genesis.
OFERTA = {"NODO_VCPU": "1", "NODO_RAM_MB": "1536", "NODO_DISCO_MB": "5120", "NODO_RESERVA_RAM_MB": "1200",
          "NODO_RESERVA_DISCO_MB": "10240"}


def contenido_env(env, host):
    """PURA. /etc/starseed/nodo-starseed.env del A1."""
    van = {
        "NODO_ID": NODO, "NODO_NOMBRE": "Nodo StarSeed A1", "NODO_PAIS": "México", "NODO_LLAVE": env[VAR_LLAVE],
        "NODO_HOST_PUBLICO": "nodo.%s" % host, "NODO_PUERTO": "8795",
        "SUPABASE_URL": env.get("NEXT_PUBLIC_SUPABASE_URL", ""), "SUPABASE_ANON_KEY": env.get("NEXT_PUBLIC_SUPABASE_ANON_KEY", ""),
        "NODO_IA_URL": "http://127.0.0.1:4483", "NODO_IA_MODELOS": "starseed/ligero,starseed/auto", **OFERTA,
    }
    for k, v in van.items():
        if not v or "\n" in v:
            raise ValueError("falta un valor para %s" % k)
    return "".join("%s=%s\n" % kv for kv in van.items())


def paquete_tgz():
    """Lo justo para el nodo: el servicio, las piezas que reutiliza de la puerta de datos y la imagen de las neuronas."""
    buf = io.BytesIO()
    fuera = lambda i: None if "node_modules" in i.name or "/test" in i.name else i  # noqa: E731
    with tarfile.open(fileobj=buf, mode="w:gz") as t:
        for c in ("bin", "src", "ejecutor", "deploy", "package.json"):
            t.add(os.path.join(SERVICIOS, "nodo-starseed", c), arcname="starseed-nodo/nodo-starseed/" + c)
        for f in ("jwt.mjs", "caddy.mjs", "config.mjs"):
            t.add(os.path.join(SERVICIOS, "puerta-datos", "src", f), arcname="starseed-nodo/puerta-datos/src/" + f)
        t.add(os.path.join(SERVICIOS, "nodo-starseed", "imagenes", "neurona", "Dockerfile"), arcname="starseed-nodo/imagen/Dockerfile")
        for c in ("nodo-encuentro", "estaciones-rele"):
            t.add(os.path.join(SERVICIOS, c), arcname="starseed-nodo/imagen/" + c, filter=fuera)
    return buf.getvalue()


def desplegar():
    host = on._host_https()
    if not host:
        return {"ok": False, "motivo": "sin A1 en ~/.starseed/oracle.json"}
    env = on._env_local()
    if not env.get(VAR_LLAVE):
        env[VAR_LLAVE] = secrets.token_hex(32)
        poner_en_env(VAR_LLAVE, env[VAR_LLAVE])
    rc, salida = on._ssh_bytes("rm -rf /tmp/starseed-nodo && tar xzf - -C /tmp && echo subido", paquete_tgz(), timeout=180)
    if rc != 0:
        return {"ok": False, "paso": "subir", "motivo": salida[-300:]}
    rc, salida = on.ssh("umask 077; f=$(mktemp) && cat > $f && sudo install -o root -g root -m 640 $f /etc/starseed/nodo-starseed.env; "
                        "r=$?; rm -f $f; exit $r", entrada=contenido_env(env, host), timeout=60)
    if rc != 0:
        return {"ok": False, "paso": "entorno", "motivo": salida[-300:]}
    rc, salida = on.ssh("sudo bash /tmp/starseed-nodo/nodo-starseed/deploy/instalar.sh /tmp/starseed-nodo 2>&1 | tail -n 14; "
                        "r=${PIPESTATUS[0]}; rm -rf /tmp/starseed-nodo; exit $r", timeout=1200)
    return {"ok": rc == 0, "registro": salida.strip().splitlines()[-14:]}


def estado():
    rc, salida = on.ssh("curl -fsS http://127.0.0.1:8795/v1/nodo; echo; systemctl is-active starseed-nodo starseed-nodo-ejecutor; "
                        "sudo docker ps -q --filter label=starseed.nodo=1 | wc -l", timeout=40)
    lineas = salida.strip().splitlines()
    try:
        f = json.loads(lineas[0])
    except (ValueError, IndexError):
        return {"ok": False, "motivo": "el nodo no responde", "servicios": lineas[-3:-1]}
    return {"ok": rc == 0, "version": f["version"], "oferta": f["oferta"], "libre": f["libre"], "ia": f["ia"],
            "servicios": lineas[1:3], "encendidos": int(lineas[3])}


def alta():
    llave = on._env_local().get(VAR_LLAVE, "")
    host = on._host_https()
    if not llave or not host:
        return {"ok": False, "motivo": "primero despliega el nodo"}
    return {"ok": True, "id": NODO, "huella": hashlib.sha256(llave.encode()).hexdigest(), "url": "https://nodo.%s" % host}


def quitar():
    rc, salida = on.ssh("sudo bash /opt/starseed/nodo-starseed/nodo-starseed/deploy/instalar.sh quitar", timeout=180)
    return {"ok": rc == 0, "registro": salida.strip().splitlines()[-3:]}


def main():
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("orden", choices=("desplegar", "estado", "alta", "quitar"))
    r = {"desplegar": desplegar, "estado": estado, "alta": alta, "quitar": quitar}[ap.parse_args().orden]()
    print(json.dumps(r, ensure_ascii=False, indent=1))
    return 0 if r["ok"] else 1


if __name__ == "__main__":
    sys.exit(main())
