#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""HGF1129H · Instalador de la CLI oficial de Higgsfield para nodos.

Absorbe `~/.starseed/herramientas/a1-guiones/hf-instalar-linux.sh`: descarga el
archivo oficial, comprueba su SHA-256 contra `checksums.json` del paquete npm
`@higgsfield/cli`, extrae el binario y lo deja en `~/.local/bin/higgsfield-cli`
(0755, sin sudo). Instala la guardia `deploy/nodo/higgsfield-guardia.sh` como
`~/.local/bin/higgsfield`, copia `proyectos.json` y `cuenta.json` (NUNCA
credenciales) y deja el inicio de sesión como paso de Maggasukha con la receta
del túnel (`hf-login-remoto.sh`). Nunca ejecuta `generate create`.

El núcleo es inyectable: `instalar(descargar=..., sha=..., extraer=...)` permite
probarlo sin red ni créditos.
"""
from __future__ import annotations

import hashlib
import json
import os
import platform
import shutil
import sys
import tarfile
import tempfile
import urllib.request
from pathlib import Path

VERSION = "1.2.2"
NPM = "@higgsfield/cli"
RELEASES = "https://github.com/higgsfield-ai/cli/releases/download"
PUERTO_LOGIN = 8765

RAIZ = Path(__file__).resolve().parents[2]
GUARDIA_FUENTE = RAIZ / "deploy" / "nodo" / "higgsfield-guardia.sh"

HOME = Path.home()
BIN_DIR = HOME / ".local" / "bin"
BINARIO = BIN_DIR / "higgsfield-cli"
# La guardia busca el binario real en ~/.local/bin/higgsfield.real; este enlace
# la conecta con el nombre que pide esta tarea (~/.local/bin/higgsfield-cli).
ENLACE_REAL = BIN_DIR / "higgsfield.real"
GUARDIA = BIN_DIR / "higgsfield"
RECETA = BIN_DIR / "hf-login-remoto.sh"
DATOS = HOME / ".starseed" / "produccion" / "higgsfield"

RECETA_TUNEL = """#!/usr/bin/env bash
# Inicio de sesión de Higgsfield en un nodo remoto (paso de Maggasukha).
# Uso: hf-login-remoto.sh <usuario>@<nodo>
set -euo pipefail
NODO="${1:?uso: hf-login-remoto.sh <usuario>@<nodo>}"
PUERTO="${HIGGSFIELD_LOGIN_PUERTO:-__PUERTO__}"
printf 'En el nodo: higgsfield auth login\\n'
printf 'Abre en tu navegador: http://127.0.0.1:%s\\n' "$PUERTO"
exec ssh -N -L "${PUERTO}:127.0.0.1:${PUERTO}" "$NODO"
"""

PERMITIDOS = ("proyectos.json", "cuenta.json")
PROHIBIDOS = frozenset({
    "credenciales.json", "credentials.json", "auth.json", "token.json",
    "session.json", "sesion.json", ".env",
})

SHA256 = {
    "hf_1.2.2_darwin_amd64.tar.gz": "55c006d1198724efc5e612f71f7650209ab0a72ba50caed7528e4c99e639c96d",
    "hf_1.2.2_darwin_arm64.tar.gz": "daef55b69b48d75f63f94e71379d66da737782a58a70be30441c9aa8213d8297",
    "hf_1.2.2_linux_amd64.tar.gz": "6a642f61f409a00d724de3079c1a7a25777eb1e49a2e0c3814e8a6ea3f49bb51",
    "hf_1.2.2_linux_arm64.tar.gz": "8f38897cccf31d517566a0a8b698e0955328d03b7755cac6ff4e050b9828ec79",
    "hf_1.2.2_windows_amd64.tar.gz": "c759ad937b5c3d84b59e66448799235ea60232191fd526aee1c202f0e47a83ff",
    "hf_1.2.2_windows_arm64.tar.gz": "f5dd5daa0b21d1fdcd6616519b4a3cd53f0425909fffba26541d09ba1d5542ab",
}


def _normalizar_sistema(sistema):
    """macOS, Linux y Windows con sus nombres de release (darwin/linux/windows)."""
    tabla = {"darwin": "darwin", "mac": "darwin", "macos": "darwin",
             "linux": "linux", "win32": "windows", "windows": "windows"}
    valor = str(sistema or "").strip().lower()
    if valor not in tabla:
        raise ValueError("sistema no soportado: %s (mac, linux o windows)" % sistema)
    return tabla[valor]


def _normalizar_arch(arch):
    """x64 se publica como amd64; arm64/aarch64 comparten archivo."""
    tabla = {"x64": "amd64", "amd64": "amd64", "x86_64": "amd64",
             "arm64": "arm64", "aarch64": "arm64"}
    valor = str(arch or "").strip().lower()
    if valor not in tabla:
        raise ValueError("arquitectura no soportada: %s (x64 o arm64)" % arch)
    return tabla[valor]


def archivo_de(version=VERSION, sistema=None, arch=None):
    """`hf_<v>_<os>_<arch>.tar.gz`, el nombre que publica el release oficial."""
    so = _normalizar_sistema(sistema or platform.system())
    ar = _normalizar_arch(arch or platform.machine())
    return "hf_%s_%s_%s.tar.gz" % (version, so, ar)


def url_de(version, archivo):
    return "%s/v%s/%s" % (RELEASES, version, archivo)


def sha_esperado(archivo):
    if archivo not in SHA256:
        raise ValueError("sin sha256 conocido para %s: actualiza checksums.json" % archivo)
    return SHA256[archivo]


def sha256_de(ruta):
    huella = hashlib.sha256()
    with open(ruta, "rb") as f:
        for trozo in iter(lambda: f.read(1 << 20), b""):
            huella.update(trozo)
    return huella.hexdigest()


def verificar(ruta, esperado, sha=None):
    """La descarga solo vale si su SHA-256 coincide con checksums.json."""
    return (sha or sha256_de)(str(ruta)).lower() == str(esperado).lower()


def receta_login(puerto=PUERTO_LOGIN):
    """Paso de Maggasukha: inicio de sesión por navegador o túnel, nunca automático."""
    return (
        "Inicio de sesión (paso de Maggasukha; ningún agente lo hace):\n"
        "  1. En el nodo: higgsfield auth login\n"
        "  2. Si el nodo no tiene navegador, desde tu Mac: "
        "ssh -N -L %d:127.0.0.1:%d <usuario>@<nodo>\n"
        "  3. Abre http://127.0.0.1:%d en tu navegador y completa el inicio de sesión.\n"
        "  4. higgsfield workspace set\n"
        "Receta de referencia: hf-login-remoto.sh. Las credenciales se quedan en el nodo: nunca se copian."
    ) % (puerto, puerto, puerto)


def escribir_receta(destino=None, puerto=PUERTO_LOGIN):
    """Deja `hf-login-remoto.sh` con el túnel; no inicia sesión ni toca credenciales."""
    destino = Path(destino or RECETA)
    destino.parent.mkdir(parents=True, exist_ok=True)
    destino.write_text(RECETA_TUNEL.replace("__PUERTO__", str(puerto)), encoding="utf-8")
    os.chmod(destino, 0o755)
    return destino


def copiar_datos(origen, destino):
    """Copia SOLO proyectos.json y cuenta.json; ninguna credencial puede colarse."""
    origen, destino = Path(origen), Path(destino)
    if origen.resolve() == destino.resolve():
        return [n for n in PERMITIDOS if (origen / n).is_file()]
    destino.mkdir(parents=True, exist_ok=True)
    copiados = []
    for nombre in PERMITIDOS:
        if nombre in PROHIBIDOS:
            continue
        fuente = origen / nombre
        if not fuente.is_file():
            continue
        shutil.copyfile(fuente, destino / nombre)
        os.chmod(destino / nombre, 0o600)
        copiados.append(nombre)
    return copiados


def extraer_binario(archivo, destino):
    """Saca `hf` (o `hf.exe`) del tar.gz sin rutas de escape y lo deja ejecutable."""
    destino = Path(destino)
    destino.parent.mkdir(parents=True, exist_ok=True)
    with tarfile.open(archivo, "r:gz") as tar:
        for miembro in tar.getmembers():
            if not miembro.isfile() or os.path.basename(miembro.name) not in ("hf", "hf.exe"):
                continue
            fuente = tar.extractfile(miembro)
            if fuente is None:
                continue
            with open(destino, "wb") as salida:
                shutil.copyfileobj(fuente, salida)
            os.chmod(destino, 0o755)
            return destino
    raise SystemExit("el archivo %s no trae el binario hf" % archivo)


def enlazar_real(binario, enlace):
    """Deja `higgsfield.real` apuntando al binario para que la guardia lo encuentre."""
    binario, enlace = Path(binario), Path(enlace)
    try:
        if enlace.is_symlink() or enlace.exists():
            enlace.unlink()
        enlace.symlink_to(binario)
    except (OSError, NotImplementedError):
        shutil.copyfile(binario, enlace)
        os.chmod(enlace, 0o755)
    return enlace


def instalar_guardia(fuente, destino):
    fuente, destino = Path(fuente), Path(destino)
    if not fuente.is_file():
        raise SystemExit("no encuentro la guardia en %s" % fuente)
    destino.parent.mkdir(parents=True, exist_ok=True)
    shutil.copyfile(fuente, destino)
    os.chmod(destino, 0o755)
    return destino


def _descargar(url, destino):
    destino = Path(destino)
    destino.parent.mkdir(parents=True, exist_ok=True)
    with urllib.request.urlopen(url, timeout=120) as respuesta, open(destino, "wb") as salida:
        shutil.copyfileobj(respuesta, salida)


def plan(version=VERSION, sistema=None, arch=None):
    archivo = archivo_de(version, sistema, arch)
    return {
        "version": version,
        "archivo": archivo,
        "url": url_de(version, archivo),
        "sha256": sha_esperado(archivo),
        "binario": str(BINARIO),
        "enlace_real": str(ENLACE_REAL),
        "guardia": str(GUARDIA),
        "receta_login": str(RECETA),
        "datos": {"origen": str(DATOS), "copia": list(PERMITIDOS)},
        "login": receta_login(),
    }


def instalar(version=VERSION, sistema=None, arch=None, binario=None, enlace_real=None,
             guardia=None, receta=None, guardia_fuente=None, datos_origen=None,
             datos_destino=None, descargar=None, sha=None, extraer=None, copiar=None,
             solo_plan=False):
    """Descarga, verifica y deja binario + guardia + receta + datos; sin sudo ni credenciales."""
    binario = Path(binario or BINARIO)
    enlace_real = Path(enlace_real or binario.parent / ENLACE_REAL.name)
    guardia = Path(guardia or GUARDIA)
    receta = Path(receta or binario.parent / RECETA.name)
    datos_origen = Path(datos_origen or DATOS)
    datos_destino = Path(datos_destino or DATOS)
    el_plan = plan(version, sistema, arch)
    el_plan.update({
        "binario": str(binario),
        "enlace_real": str(enlace_real),
        "guardia": str(guardia),
        "receta_login": str(receta),
    })
    if solo_plan:
        return el_plan

    archivo = el_plan["archivo"]
    with tempfile.TemporaryDirectory() as tmp:
        ruta = os.path.join(tmp, archivo)
        (descargar or _descargar)(el_plan["url"], ruta)
        if not verificar(ruta, el_plan["sha256"], sha):
            raise SystemExit("sha256 de %s no coincide con checksums.json: no se instala" % archivo)
        (extraer or extraer_binario)(ruta, str(binario))

    enlazar_real(binario, enlace_real)
    instalar_guardia(guardia_fuente or GUARDIA_FUENTE, guardia)
    escribir_receta(receta)
    copiados = (copiar or copiar_datos)(datos_origen, datos_destino)
    el_plan.update({"datos_copiados": copiados, "login": receta_login()})
    return el_plan


def main(argv=None):
    args = list(sys.argv[1:] if argv is None else argv)
    opciones = {"--version": VERSION, "--sistema": None, "--arch": None,
                "--datos-origen": None, "--datos-destino": None, "--receta": None}
    for i, arg in enumerate(args):
        if arg in opciones and i + 1 < len(args):
            opciones[arg] = args[i + 1]
    try:
        resultado = instalar(
            version=opciones["--version"], sistema=opciones["--sistema"],
            arch=opciones["--arch"], datos_origen=opciones["--datos-origen"],
            datos_destino=opciones["--datos-destino"], receta=opciones["--receta"],
            solo_plan="--plan" in args,
        )
    except (SystemExit, ValueError, OSError) as error:
        print("error: %s" % error, file=sys.stderr)
        return 1
    print(json.dumps(resultado, ensure_ascii=False, indent=2))
    return 0


if __name__ == "__main__":
    sys.exit(main())
