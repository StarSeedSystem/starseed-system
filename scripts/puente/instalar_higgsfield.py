#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""HGF1129H · instala la CLI oficial de Higgsfield en un nodo de la malla.

Absorbe ~/.starseed/herramientas/a1-guiones/hf-instalar-linux.sh: descarga el
binario oficial, comprueba su sha256 contra checksums.json del paquete npm y lo
deja en ~/.local/bin/higgsfield-cli (0755, sin sudo). Instala la guardia de
deploy/nodo/higgsfield-guardia.sh como ~/.local/bin/higgsfield, copia
proyectos.json y cuenta.json (NUNCA credenciales) y deja el inicio de sesión
como paso de Maggasukha con la receta del túnel (hf-login-remoto.sh).

Pruebas sin red: python3 -m pytest scripts/puente/test_instalar_higgsfield.py
"""

import hashlib
import json
import os
import platform as _platform
import shutil
import sys
import tarfile
import tempfile
import urllib.request

VERSION = "1.2.2"
URL_RELEASES = "https://github.com/higgsfield-ai/cli/releases/download"
URL_CHECKSUMS = "https://unpkg.com/@higgsfield/cli@{version}/checksums.json"
GUARDIA = "deploy/nodo/higgsfield-guardia.sh"
PUERTO = 8765
DATOS = ("proyectos.json", "cuenta.json")
SO = {"darwin": "macos", "linux": "linux", "win32": "windows"}
ARCH = {"x86_64": "x64", "amd64": "x64", "aarch64": "arm64", "arm64": "arm64"}


def normalizar_plataforma(so, maquina):
    so = SO.get((so or "").lower(), (so or "").lower())
    arch = ARCH.get((maquina or "").lower(), (maquina or "").lower())
    if so not in ("macos", "linux", "windows") or arch not in ("x64", "arm64"):
        raise SystemExit("plataforma no soportada: %s/%s" % (so, arch))
    return so, arch


def nombre_binario(version, so, arch):
    return "hf_%s_%s_%s.tar.gz" % (version, so, arch)


def url_binario(version, so, arch):
    return "%s/v%s/%s" % (URL_RELEASES, version, nombre_binario(version, so, arch))


def url_checksums(version):
    return URL_CHECKSUMS.format(version=version)


def sha256_de_archivo(ruta):
    huella = hashlib.sha256()
    with open(ruta, "rb") as f:
        for trozo in iter(lambda: f.read(65536), b""):
            huella.update(trozo)
    return huella.hexdigest()


def _sha_en_valor(valor):
    if isinstance(valor, str):
        return valor.strip().lower() or None
    if isinstance(valor, dict):
        for clave in ("sha256", "sha", "hash", "integrity"):
            if isinstance(valor.get(clave), str):
                return valor[clave].strip().lower()
    return None


def sha_de_checksums(datos, nombre):
    if isinstance(datos, dict):
        if nombre in datos:
            return _sha_en_valor(datos[nombre])
        for contenedor in ("files", "checksums", "binaries"):
            if contenedor in datos:
                hallado = sha_de_checksums(datos[contenedor], nombre)
                if hallado:
                    return hallado
    if isinstance(datos, list):
        for item in datos:
            if isinstance(item, dict) and nombre in (
                item.get("name"), item.get("file"), item.get("filename")):
                return _sha_en_valor(item)
    return None


def extraer_binario(tar_path, destino):
    with tarfile.open(tar_path, "r:*") as tar:
        miembros = [m for m in tar.getmembers() if m.isfile()]
        elegido = next((m for m in miembros if os.path.basename(m.name) in
                        ("higgsfield", "higgsfield.exe")), None)
        if elegido is None and miembros:
            elegido = miembros[0]
        if elegido is None:
            raise SystemExit("el tar.gz no trae el binario de Higgsfield")
        os.makedirs(os.path.dirname(destino), exist_ok=True)
        origen = tar.extractfile(elegido)
        if origen is None:
            raise SystemExit("no se pudo extraer el binario de Higgsfield")
        with origen, open(destino, "wb") as salida:
            shutil.copyfileobj(origen, salida)
    os.chmod(destino, 0o755)
    return destino


def receta_tunel(host, usuario="", puerto=PUERTO):
    destino = "%s@%s" % (usuario, host) if usuario else host
    return "ssh -N -L %d:localhost:%d %s" % (puerto, puerto, destino)


def pasos_login(host, usuario="", puerto=PUERTO):
    return [
        "1) Túnel desde tu Mac: %s" % receta_tunel(host, usuario, puerto),
        "2) En el nodo: higgsfield auth login",
        "3) Abre http://127.0.0.1:%d/ en el navegador de tu Mac y completa el acceso." % puerto,
        "4) Fija el espacio de trabajo: higgsfield workspace set",
    ]


def copiar_datos(origen, destino):
    copiados = []
    if not origen or not os.path.isdir(origen):
        return copiados
    os.makedirs(destino, exist_ok=True)
    for nombre in DATOS:
        ruta = os.path.join(origen, nombre)
        if os.path.isfile(ruta):
            shutil.copyfile(ruta, os.path.join(destino, nombre))
            copiados.append(nombre)
    return copiados


def escribir_login_remoto(ruta, host, usuario="", puerto=PUERTO):
    os.makedirs(os.path.dirname(ruta), exist_ok=True)
    cuerpo = "#!/usr/bin/env bash\n# HGF1129H · inicio de sesión remoto de Higgsfield (paso de Maggasukha)\nset -euo pipefail\n"
    for paso in pasos_login(host, usuario, puerto):
        cuerpo += "echo %s\n" % json.dumps(paso)
    with open(ruta, "w", encoding="utf-8") as f:
        f.write(cuerpo)
    os.chmod(ruta, 0o755)
    return ruta


def _descargar(url, destino):
    with urllib.request.urlopen(url, timeout=60) as respuesta, open(destino, "wb") as salida:
        shutil.copyfileobj(respuesta, salida)


def instalar(version=VERSION, home=None, repo=None, so=None, arch=None, host=None,
             usuario="", desde=None, descargar=None, plan=False, log=print):
    home = os.path.expanduser(home or "~")
    repo = repo or os.environ.get("STARSEED_REPO") or os.getcwd()
    so, arch = normalizar_plataforma(so or _platform.system(), arch or _platform.machine())
    nombre = nombre_binario(version, so, arch)
    bin_dir = os.path.join(home, ".local", "bin")
    cli = os.path.join(bin_dir, "higgsfield-cli")
    guardia = os.path.join(bin_dir, "higgsfield")
    real = os.path.join(bin_dir, "higgsfield.real")
    datos_destino = os.path.join(home, ".starseed", "produccion", "higgsfield")
    origen_datos = desde or os.path.join(repo, "starseed_memory_root", "produccion", "higgsfield")
    login = "\n".join(pasos_login(host or "<nodo>", usuario))
    if plan:
        log("plan · %s · %s · guardia %s · datos %s" % (nombre, cli, guardia, datos_destino))
        return {"ok": True, "plan": True, "binario": cli, "guardia": guardia,
                "tunel": receta_tunel(host or "<nodo>", usuario), "login": login}
    descargar = descargar or _descargar
    with tempfile.TemporaryDirectory() as tmp:
        ruta_checks = os.path.join(tmp, "checksums.json")
        descargar(url_checksums(version), ruta_checks)
        with open(ruta_checks, encoding="utf-8") as f:
            esperado = sha_de_checksums(json.load(f), nombre)
        if not esperado:
            raise SystemExit("checksums.json no trae %s" % nombre)
        ruta_tar = os.path.join(tmp, nombre)
        descargar(url_binario(version, so, arch), ruta_tar)
        obtenido = sha256_de_archivo(ruta_tar)
        if obtenido != esperado:
            raise SystemExit("sha256 de %s no coincide (esperado %s, obtenido %s)"
                             % (nombre, esperado, obtenido))
        extraer_binario(ruta_tar, cli)
    origen_guardia = os.path.join(repo, GUARDIA)
    if not os.path.isfile(origen_guardia):
        raise SystemExit("falta la guardia en %s" % origen_guardia)
    os.makedirs(bin_dir, exist_ok=True)
    shutil.copyfile(origen_guardia, guardia)
    os.chmod(guardia, 0o755)
    if os.path.lexists(real):
        os.remove(real)
    os.symlink(cli, real)
    copiados = copiar_datos(origen_datos, datos_destino)
    ruta_login = escribir_login_remoto(
        os.path.join(bin_dir, "hf-login-remoto.sh"), host or "<nodo>", usuario)
    resultado = {
        "ok": True, "version": version, "so": so, "arch": arch,
        "binario": cli, "guardia": guardia, "datos": copiados,
        "login": login, "tunel": receta_tunel(host or "<nodo>", usuario),
        "receta": ruta_login,
        "aviso": "Inicio de sesión pendiente de Maggasukha; gastar créditos requiere su aprobación.",
    }
    log("higgsfield-cli %s instalado en %s · guardia %s · datos %s · login %s"
        % (version, cli, guardia, copiados, ruta_login))
    return resultado


def main(argv=None):
    import argparse
    p = argparse.ArgumentParser(description="Instala la CLI de Higgsfield y su guardia en un nodo.")
    p.add_argument("--version", default=VERSION)
    p.add_argument("--so")
    p.add_argument("--arch")
    p.add_argument("--home")
    p.add_argument("--repo")
    p.add_argument("--desde")
    p.add_argument("--host")
    p.add_argument("--usuario", default="")
    p.add_argument("--plan", action="store_true")
    a = p.parse_args(argv)
    instalar(version=a.version, home=a.home, repo=a.repo, so=a.so, arch=a.arch,
             host=a.host, usuario=a.usuario, desde=a.desde, plan=a.plan)
    return 0


if __name__ == "__main__":
    sys.exit(main())
