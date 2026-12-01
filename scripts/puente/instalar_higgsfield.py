#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""HGF1129H · instala la CLI oficial de Higgsfield y su guardia en un nodo.

Absorbe `~/.starseed/herramientas/a1-guiones/hf-instalar-linux.sh`: descarga el
paquete npm, toma el sha256 del binario de checksums.json, lo verifica antes de
descomprimir, deja el binario en ~/.local/bin/higgsfield-cli (sin sudo) y la
guardia de deploy/nodo/higgsfield-guardia.sh como ~/.local/bin/higgsfield.
Copia proyectos.json y cuenta.json (NUNCA credenciales). El inicio de sesión es
un paso de Maggasukha con la receta del túnel (hf-login-remoto.sh).

`plan()` es PURO; `aplicar()` recibe las funciones de descarga/extracción para
poder probarse sin red. Nunca ejecuta una generación ni gasta créditos.
"""
import hashlib
import json
import os
import platform
import shutil
import sys
import tarfile
import tempfile

VERSION = "1.2.2"
NPM_PAQUETE = "@higgsfield/cli"
NPM_URL = "https://registry.npmjs.org/@higgsfield/cli/-/cli-%s.tgz"
BINARIO_URL = "https://github.com/higgsfield-ai/cli/releases/download/v{v}/hf_{v}_{os}_{arch}.tar.gz"
RAIZ = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
BINARIO = os.path.expanduser("~/.local/bin/higgsfield-cli")
REAL = os.path.expanduser("~/.local/bin/higgsfield.real")
GUARDIA = os.path.expanduser("~/.local/bin/higgsfield")
LOGIN = os.path.expanduser("~/.local/bin/hf-login-remoto.sh")
DATOS = os.path.expanduser("~/.starseed/produccion/higgsfield")
ORIGEN = os.path.expanduser("~/.starseed/herramientas/a1-guiones")
NOMBRES_DATOS = ("proyectos.json", "cuenta.json")
SISTEMAS = {"darwin": "macos", "macos": "macos", "mac": "macos",
            "linux": "linux", "windows": "windows", "win32": "windows"}
ARQUITECTURAS = {"x86_64": "x64", "amd64": "x64", "x64": "x64",
                 "aarch64": "arm64", "arm64": "arm64"}


def plataforma(sistema, maquina):
    """(os, arch) normalizados o None: el binario oficial usa macos/linux/windows y x64/arm64."""
    os_ = SISTEMAS.get(str(sistema or "").strip().lower())
    arch = ARQUITECTURAS.get(str(maquina or "").strip().lower())
    return (os_, arch) if os_ and arch else None


def nombre_binario(version, os_, arch):
    return "hf_%s_%s_%s.tar.gz" % (version, os_, arch)


def url_npm(version):
    return NPM_URL % version


def url_binario(version, os_, arch):
    return BINARIO_URL.format(v=version, os=os_, arch=arch)


def sha256_de(ruta):
    huella = hashlib.sha256()
    with open(ruta, "rb") as f:
        for bloque in iter(lambda: f.read(1 << 20), b""):
            huella.update(bloque)
    return huella.hexdigest()


def sha_de_checksums(datos, nombre):
    """Lee el sha256 del binario desde las formas habituales de checksums.json."""
    if isinstance(datos, list):
        for item in datos:
            if isinstance(item, dict) and nombre in (item.get("name"), item.get("file"), item.get("archivo")):
                for clave in ("sha256", "sha", "hash"):
                    if isinstance(item.get(clave), str):
                        return item[clave].lower()
        return ""
    if not isinstance(datos, dict):
        return ""
    valor = datos.get(nombre)
    if isinstance(valor, str):
        return valor.lower()
    if isinstance(valor, dict):
        for clave in ("sha256", "sha", "hash"):
            if isinstance(valor.get(clave), str):
                return valor[clave].lower()
    for clave in ("files", "checksums", "archivos", "hashes"):
        encontrado = sha_de_checksums(datos.get(clave), nombre)
        if encontrado:
            return encontrado
    return ""


def receta_login():
    return ("#!/usr/bin/env bash\n"
            "# Inicio de sesión de Higgsfield en un nodo (lo hace Maggasukha).\n"
            "set -euo pipefail\n"
            "PUERTO=\"${1:-8765}\"\n"
            "printf '1) En tu equipo abre el túnel:\n   ssh -L %s:127.0.0.1:%s <usuario>@<nodo>\n' \"$PUERTO\" \"$PUERTO\"\n"
            "printf '2) En el nodo inicia sesión:\n   higgsfield auth login\n'\n"
            "printf '3) Elige el workspace de producción:\n   higgsfield workspace set\n'\n")


def plan(sistema=None, maquina=None, version=VERSION, destino=None, real=None, guardia=None,
         login=None, datos=None, origen=None, repo=None):
    """Plan puro: qué se descarga, qué se verifica, qué se copia y qué hace Maggasukha."""
    sistema = sistema or platform.system()
    maquina = maquina or platform.machine()
    p = plataforma(sistema, maquina)
    if not p:
        return {"estado": "sin-soporte", "pasos": [],
                "motivo": "%s/%s sin binario oficial de Higgsfield CLI" % (sistema, maquina)}
    os_, arch = p
    binario = nombre_binario(version, os_, arch)
    destino = destino or BINARIO
    real = real or os.path.join(os.path.dirname(destino), "higgsfield.real")
    guardia = guardia or GUARDIA
    login = login or LOGIN
    datos = datos or DATOS
    origen = origen or ORIGEN
    repo = repo or RAIZ
    archivos = [
        {"origen": os.path.join(origen, "proyectos.json"),
         "destino": os.path.join(datos, "proyectos.json"), "modo": 0o644},
        {"origen": os.path.join(origen, "cuenta.json"),
         "destino": os.path.join(datos, "cuenta.json"), "modo": 0o600},
    ]
    return {
        "estado": "ok", "os": os_, "arch": arch, "version": version,
        "binario": binario, "login": login,
        "pasos": [
            {"tipo": "instalar-cli", "version": version, "binario": binario,
             "url_npm": url_npm(version), "url_binario": url_binario(version, os_, arch),
             "sha_de": "checksums.json del paquete npm %s@%s" % (NPM_PAQUETE, version),
             "destino": destino, "real": real},
            {"tipo": "copiar-guardia", "modo": 0o755,
             "origen": os.path.join(repo, "deploy", "nodo", "higgsfield-guardia.sh"),
             "destino": guardia},
            {"tipo": "copiar-datos", "archivos": archivos},
            {"tipo": "escribir-login", "ruta": login, "contenido": receta_login(), "modo": 0o755},
            {"tipo": "manual", "titulo": "Iniciar sesión (paso de Maggasukha)",
             "ordenes": ["higgsfield auth login", "higgsfield workspace set"],
             "tunel": "ssh -L 8765:127.0.0.1:8765 <usuario>@<nodo>",
             "receta": "hf-login-remoto.sh"},
        ],
    }


def _cargar_json(ruta):
    with open(ruta, encoding="utf-8") as f:
        return json.load(f)


def _buscar_archivo(raiz, nombre):
    for base, _, archivos in os.walk(raiz):
        if nombre in archivos:
            return os.path.join(base, nombre)
    return ""


def _buscar_ejecutable(raiz):
    preferidos = ("higgsfield", "higgsfield-cli", "hf")
    candidatos = []
    for base, _, archivos in os.walk(raiz):
        for nombre in archivos:
            ruta = os.path.join(base, nombre)
            if nombre.endswith((".json", ".txt", ".md")):
                continue
            if nombre in preferidos:
                return ruta
            candidatos.append(ruta)
    return candidatos[0] if candidatos else ""


def _copiar(origen, destino, modo=0o644):
    os.makedirs(os.path.dirname(destino) or ".", exist_ok=True)
    shutil.copyfile(origen, destino)
    os.chmod(destino, modo)


def _escribir(ruta, contenido, modo=0o644):
    os.makedirs(os.path.dirname(ruta) or ".", exist_ok=True)
    with open(ruta, "w", encoding="utf-8") as f:
        f.write(contenido)
    os.chmod(ruta, modo)


def extraer_tar(archivo, destino):
    """Extrae sin salir del destino (un tar.gz no puede escribir fuera)."""
    os.makedirs(destino, exist_ok=True)
    raiz = os.path.realpath(destino)
    with tarfile.open(archivo) as tf:
        for miembro in tf.getmembers():
            objetivo = os.path.realpath(os.path.join(destino, miembro.name))
            if objetivo != raiz and not objetivo.startswith(raiz + os.sep):
                raise ValueError("ruta insegura en el tar.gz: %s" % miembro.name)
        tf.extractall(destino)


def _instalar_cli(paso, tmp, descargar, sha, extraer, copiar, cargar_json):
    """npm → checksums.json → binario → sha256 → ~/.local/bin (sin sudo)."""
    npm_tgz = os.path.join(tmp, "cli-%s.tgz" % paso["version"])
    if descargar(paso["url_npm"], npm_tgz) != 0:
        return False, "no se pudo descargar el paquete npm %s" % NPM_PAQUETE
    npm_dir = os.path.join(tmp, "npm")
    extraer(npm_tgz, npm_dir)
    ruta_checksums = _buscar_archivo(npm_dir, "checksums.json")
    if not ruta_checksums:
        return False, "el paquete npm no trae checksums.json"
    esperado = sha_de_checksums(cargar_json(ruta_checksums), paso["binario"])
    if not esperado:
        return False, "checksums.json no trae el sha256 de %s" % paso["binario"]
    bin_tgz = os.path.join(tmp, paso["binario"])
    if descargar(paso["url_binario"], bin_tgz) != 0:
        return False, "no se pudo descargar %s" % paso["binario"]
    if sha(bin_tgz) != esperado:
        return False, "SHA-256 distinto en %s: abortado sin instalar" % paso["binario"]
    extraido = os.path.join(tmp, "bin")
    extraer(bin_tgz, extraido)
    origen = _buscar_ejecutable(extraido)
    if not origen:
        return False, "%s vino sin el binario de Higgsfield" % paso["binario"]
    copiar(origen, paso["destino"], 0o755)
    copiar(origen, paso["real"], 0o755)
    return True, ""


def _copiar_datos(paso, copiar, existe):
    """Solo proyectos.json y cuenta.json; las credenciales no entran nunca."""
    copiados = []
    for archivo in paso.get("archivos", []):
        origen, destino = archivo.get("origen"), archivo.get("destino")
        if not origen or not destino or not existe(origen):
            continue
        copiar(origen, destino, archivo.get("modo", 0o600))
        copiados.append(os.path.basename(destino))
    return copiados


def aplicar(el_plan, descargar, visto_bueno=True, sha=sha256_de, extraer=extraer_tar,
            copiar=_copiar, cargar_json=_cargar_json, escribir=_escribir, existe=os.path.isfile,
            tmp=None):
    """Ejecuta el plan con descarga inyectable. Sin `--visto-bueno` no toca nada."""
    if not visto_bueno:
        return False, "falta --visto-bueno: no se instala nada"
    if not isinstance(el_plan, dict) or el_plan.get("estado") != "ok":
        motivo = el_plan.get("motivo") if isinstance(el_plan, dict) else "plan inválido"
        return False, motivo or "plan inválido"
    propio = tmp is None
    tmp = tmp or tempfile.mkdtemp(prefix="hf-instalar-")
    try:
        for paso in el_plan.get("pasos", []):
            tipo = paso.get("tipo")
            if tipo == "instalar-cli":
                ok, motivo = _instalar_cli(paso, tmp, descargar, sha, extraer, copiar, cargar_json)
                if not ok:
                    return False, motivo
            elif tipo == "copiar-guardia":
                if not existe(paso["origen"]):
                    return False, "no encuentro la guardia en %s" % paso["origen"]
                copiar(paso["origen"], paso["destino"], paso.get("modo", 0o755))
            elif tipo == "copiar-datos":
                _copiar_datos(paso, copiar, existe)
            elif tipo == "escribir-login":
                escribir(paso["ruta"], paso["contenido"], paso.get("modo", 0o755))
        return True, "Higgsfield CLI instalado; falta el inicio de sesión de Maggasukha (hf-login-remoto.sh)."
    except Exception as e:  # una instalación a medias se dice, nunca se oculta
        return False, "no se pudo instalar: %s" % e
    finally:
        if propio:
            shutil.rmtree(tmp, ignore_errors=True)


def _descargar_real(url, ruta):
    import urllib.request
    os.makedirs(os.path.dirname(ruta) or ".", exist_ok=True)
    with urllib.request.urlopen(url, timeout=60) as respuesta, open(ruta, "wb") as salida:
        shutil.copyfileobj(respuesta, salida)
    return 0


def main(argv):
    args = list(argv or [])
    if "--aplicar" in args:
        el_plan = plan()
        ok, motivo = aplicar(el_plan, _descargar_real, visto_bueno="--visto-bueno" in args)
        print(motivo)
        return 0 if ok else 1
    print(json.dumps(plan(), ensure_ascii=False, indent=2))
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
