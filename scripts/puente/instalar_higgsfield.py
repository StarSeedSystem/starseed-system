#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""HGF1129H · instala la CLI oficial de Higgsfield en cualquier nodo.

Absorbe `hf-instalar-linux.sh`: descarga el binario `hf_<v>_<os>_<arch>.tar.gz`
del release oficial, comprueba su SHA-256 contra el `checksums.json` del paquete
npm `@higgsfield/cli`, lo deja en `~/.local/bin/higgsfield-cli` sin sudo e
instala la guardia v2 (`deploy/nodo/higgsfield-guardia.sh`) como
`~/.local/bin/higgsfield`. Copia `proyectos.json` y `cuenta.json` y NUNCA
credenciales: el inicio de sesión es de Maggasukha, con la receta del túnel.
`plan()` es puro; `aplicar()` recibe ejecutor y copias inyectables (pruebas sin red).
"""
from __future__ import annotations

import json
import os
import platform
import shutil
import sys
import tarfile

VERSION = "1.2.2"
REPO_GITHUB = "higgsfield-ai/cli"
PAQUETE_NPM = "@higgsfield/cli"
PUERTO_LOGIN = 8765
RAIZ = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
GUARDIA_ORIGEN = os.path.join(RAIZ, "deploy", "nodo", "higgsfield-guardia.sh")
DESTINO_BIN = os.path.expanduser(os.path.join("~", ".local", "bin"))
TRABAJO = os.path.expanduser(os.path.join("~", ".starseed", "herramientas", "higgsfield"))
DATOS = os.path.expanduser(os.path.join("~", ".starseed", "produccion", "higgsfield"))
FICHEROS_DATOS = ("proyectos.json", "cuenta.json")

SISTEMAS = {"linux": "linux", "darwin": "macos", "mac": "macos", "macos": "macos",
            "windows": "windows", "win32": "windows"}
ARQUITECTURAS = {"x86_64": "x64", "amd64": "x64", "x64": "x64",
                 "aarch64": "arm64", "arm64": "arm64"}


def plataforma(sistema=None, maquina=None):
    """Normaliza sistema/arquitectura a {os, arch}; None si no hay binario oficial."""
    sistema = (sistema or platform.system() or "").strip().lower()
    maquina = (maquina or platform.machine() or "").strip().lower()
    os_nombre = SISTEMAS.get(sistema)
    arch = ARQUITECTURAS.get(maquina)
    return {"os": os_nombre, "arch": arch} if os_nombre and arch else None


def nombre_artefacto(os_nombre, arch, version=VERSION):
    return "hf_%s_%s_%s.tar.gz" % (version, os_nombre, arch)


def url_artefacto(os_nombre, arch, version=VERSION):
    return "https://github.com/%s/releases/download/v%s/%s" % (
        REPO_GITHUB, version, nombre_artefacto(os_nombre, arch, version))


def sha256_de_checksums(datos, artefacto):
    """Saca el sha256 del artefacto de un checksums.json plano o anidado."""
    valor = datos.get(artefacto) if isinstance(datos, dict) else None
    for clave in ("files", "checksums", "sha256"):
        anidado = datos.get(clave) if isinstance(datos, dict) else None
        if valor is None and isinstance(anidado, dict):
            valor = anidado.get(artefacto)
    if not isinstance(valor, str) or len(valor) != 64 or any(c not in "0123456789abcdefABCDEF" for c in valor):
        raise ValueError("checksums.json no trae un sha256 válido para %s" % artefacto)
    return valor.lower()


def receta_login(puerto=PUERTO_LOGIN):
    return ("Inicio de sesión (paso de Maggasukha, nunca del instalador): en un nodo remoto ejecuta "
            "`bash hf-login-remoto.sh` para abrir el túnel al puerto %d y, en el navegador, "
            "`higgsfield auth login`; después `higgsfield workspace set`. "
            "Las credenciales quedan solo en este nodo, nunca en el repo." % puerto)


def leer_checksums_de_paquete(ruta):
    """Lee checksums.json de un .tgz npm local (`package/checksums.json`)."""
    try:
        with tarfile.open(ruta, "r:gz") as tf:
            nombres = [n for n in tf.getnames() if n.endswith("checksums.json")]
            if not nombres:
                raise ValueError("el paquete no trae checksums.json")
            elegido = sorted(nombres, key=lambda n: (not n.startswith("package/"), len(n)))[0]
            miembro = tf.extractfile(elegido)
            datos = json.loads(miembro.read().decode("utf-8")) if miembro else None
    except (OSError, tarfile.TarError, ValueError, json.JSONDecodeError) as error:
        raise ValueError("no pude leer checksums.json de %s: %s" % (ruta, error))
    if not isinstance(datos, dict):
        raise ValueError("checksums.json no es un objeto")
    return datos


def plan(sistema=None, maquina=None, version=VERSION, checksums=None, origen_datos=None,
         destino_bin=DESTINO_BIN, destino_datos=DATOS, guardia_origen=GUARDIA_ORIGEN, trabajo=TRABAJO):
    """Plan puro: pasos con argumentos en lista (nunca una cadena de shell)."""
    plataforma_ = plataforma(sistema, maquina)
    if plataforma_ is None:
        return {"estado": "sin-soporte", "pasos": [],
                "motivo": "sin binario oficial para %s/%s: npm o Windows/arm64 quedan pendientes"
                          % (sistema or platform.system(), maquina or platform.machine())}
    os_nombre, arch = plataforma_["os"], plataforma_["arch"]
    artefacto = nombre_artefacto(os_nombre, arch, version)
    if not checksums:
        return {"estado": "sin-checksums", "pasos": [],
                "motivo": "falta el checksums.json del paquete npm %s %s" % (PAQUETE_NPM, version)}
    try:
        huella = sha256_de_checksums(checksums, artefacto)
    except ValueError as error:
        return {"estado": "sin-checksums", "pasos": [], "motivo": str(error)}

    tgz = os.path.join(trabajo, artefacto)
    extraido = os.path.join(trabajo, "extraido")
    binario = os.path.join(destino_bin, "higgsfield-cli")
    real = os.path.join(destino_bin, "higgsfield.real")
    url = url_artefacto(os_nombre, arch, version)
    pasos = [
        {"capa": "cli", "tipo": "descarga", "ruta": tgz, "url": url,
         "args": ["curl", "-fsSL", "-o", tgz, url]},
        {"capa": "cli", "tipo": "verificar", "ruta": tgz, "sha256": huella,
         "origen": "checksums.json del paquete npm %s" % PAQUETE_NPM},
        {"capa": "cli", "tipo": "extraer", "ruta": tgz, "destino": extraido,
         "args": ["tar", "-xzf", tgz, "-C", extraido]},
        {"capa": "cli", "tipo": "instalar", "origen": os.path.join(extraido, "higgsfield"),
         "destino": binario, "modo": 0o755},
        {"capa": "cli", "tipo": "enlazar", "origen": binario, "destino": real},
        {"capa": "guardia", "tipo": "copiar", "origen": guardia_origen,
         "destino": os.path.join(destino_bin, "higgsfield"), "modo": 0o755},
    ]
    if origen_datos:
        pasos.append({"capa": "datos", "tipo": "copiar-datos", "origen": origen_datos,
                      "destino": destino_datos, "archivos": list(FICHEROS_DATOS)})
    pasos.append({"capa": "login", "tipo": "manual", "paso": "Maggasukha",
                  "receta": "hf-login-remoto.sh", "puerto": PUERTO_LOGIN,
                  "comandos": ["bash hf-login-remoto.sh", "higgsfield auth login",
                               "higgsfield workspace set"],
                  "nota": receta_login()})
    return {"estado": "ok", "pasos": pasos, "motivo": "ok", "artefacto": artefacto}


def copiar_datos(origen, destino, archivos=FICHEROS_DATOS):
    """Copia SOLO el mapa y la cuenta; cualquier credencial se ignora aunque la pidan."""
    copiados = []
    for nombre in archivos or ():
        base = os.path.basename(str(nombre))
        if base not in FICHEROS_DATOS:
            continue
        ruta = os.path.join(origen, base)
        if not os.path.isfile(ruta):
            continue
        os.makedirs(destino, exist_ok=True)
        salida = os.path.join(destino, base)
        shutil.copyfile(ruta, salida)
        os.chmod(salida, 0o600)
        copiados.append(base)
    return copiados


def sha256_de_archivo(ruta):
    import hashlib
    huella = hashlib.sha256()
    with open(ruta, "rb") as f:
        for bloque in iter(lambda: f.read(1 << 20), b""):
            huella.update(bloque)
    return huella.hexdigest()


def _copiar(origen, destino, modo=0o755):
    os.makedirs(os.path.dirname(destino), exist_ok=True)
    shutil.copyfile(origen, destino)
    os.chmod(destino, modo or 0o755)


def _enlazar(origen, destino):
    os.makedirs(os.path.dirname(destino), exist_ok=True)
    if os.path.lexists(destino):
        os.remove(destino)
    os.symlink(origen, destino)


def aplicar(el_plan, visto_bueno, ejecutor, sha=None, copiar=None, enlazar=None, copiar_datos=None):
    """Ejecuta el plan UNA vez; sin visto bueno no toca nada. Devuelve (ok, motivo)."""
    if not visto_bueno:
        return False, "falta --visto-bueno: no se instala nada"
    if el_plan.get("estado") != "ok":
        return False, el_plan.get("motivo") or "plan no válido"
    sha = sha or sha256_de_archivo
    copiar = copiar or _copiar
    enlazar = enlazar or _enlazar
    copiar_datos_ = copiar_datos if copiar_datos is not None else globals()["copiar_datos"]
    for paso in el_plan["pasos"]:
        tipo = paso["tipo"]
        if tipo == "verificar":
            if sha(paso["ruta"]) != paso["sha256"]:
                return False, "SHA-256 distinto en %s: abortado" % paso["ruta"]
        elif tipo in ("descarga", "extraer"):
            if ejecutor(paso) != 0:
                return False, "falló %s (%s)" % (paso["args"][0], paso["capa"])
        elif tipo in ("instalar", "copiar"):
            copiar(paso["origen"], paso["destino"], paso.get("modo"))
        elif tipo == "enlazar":
            enlazar(paso["origen"], paso["destino"])
        elif tipo == "copiar-datos":
            copiar_datos_(paso["origen"], paso["destino"], paso["archivos"])
        elif tipo != "manual":
            return False, "paso desconocido: %s" % tipo
    return True, "ok"


def _ejecutar_real(paso):
    import subprocess
    os.makedirs(os.path.dirname(paso["args"][-1]) if paso["tipo"] == "descarga" else TRABAJO,
                exist_ok=True)
    if paso["tipo"] == "extraer":
        os.makedirs(paso["destino"], exist_ok=True)
    return subprocess.run(paso["args"]).returncode


def _argumentos(argv):
    opciones = {"--sistema": None, "--maquina": None, "--checksums": None, "--paquete": None,
                "--origen-datos": None}
    for i, arg in enumerate(argv):
        if arg in opciones and i + 1 < len(argv):
            opciones[arg] = argv[i + 1]
    return opciones


def main(argv=None):
    argv = list(sys.argv[1:] if argv is None else argv)
    opciones = _argumentos(argv)
    checksums = None
    if opciones["--checksums"]:
        with open(opciones["--checksums"], encoding="utf-8") as f:
            checksums = json.load(f)
    elif opciones["--paquete"]:
        checksums = leer_checksums_de_paquete(opciones["--paquete"])
    el_plan = plan(sistema=opciones["--sistema"], maquina=opciones["--maquina"],
                   checksums=checksums, origen_datos=opciones["--origen-datos"])
    if "--aplicar" in argv:
        ok, motivo = aplicar(el_plan, "--visto-bueno" in argv, _ejecutar_real)
        print(motivo)
        return 0 if ok else 1
    print(json.dumps(el_plan, ensure_ascii=False, indent=2))
    return 0


if __name__ == "__main__":
    sys.exit(main())
