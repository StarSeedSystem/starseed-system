#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""HGF1129H · Instala la CLI de Higgsfield en cualquier nodo de producción.

Absorbe ~/.starseed/herramientas/a1-guiones/hf-instalar-linux.sh y añade lo que
la ficha de la Biblioteca declara: verificación sha256 del binario oficial
(`hf_<v>_<os>_<arch>.tar.gz`, checksums.json del paquete npm), instalación en
~/.local/bin sin sudo, guardia de gasto como `higgsfield`, copia del mapa de
proyectos y de la cuenta (NUNCA credenciales) y la receta del túnel de login.

`plan()` es PURO: devuelve pasos con listas de argumentos, nunca shell.
`aplicar()` exige `--visto-bueno` y verifica cada sha256 antes de extraer o
instalar. Nada de red ni de créditos en las pruebas.
"""
import hashlib
import json
import os
import platform
import shutil
import subprocess
import sys
import tarfile
import tempfile

NPM_PAQUETE = "@higgsfield/cli"
VERSION = "1.2.2"
PUERTO_LOGIN = 8765
BIN_DIR = os.path.expanduser("~/.local/bin")
BINARIO = "higgsfield-cli"
GUARDIA = "higgsfield"
GUARDIA_FUENTE = os.path.join("deploy", "nodo", "higgsfield-guardia.sh")
ESTADO_DIR = os.path.expanduser("~/.starseed/produccion/higgsfield")
ARCHIVOS_ESTADO = ("proyectos.json", "cuenta.json")
CREDENCIALES = ("credencial", "credential", "token", "secret", "auth", "session", "cookie", "key")
URL_BASE_BINARIOS = "https://github.com/higgsfield-ai/cli/releases/download/v{v}/{artefacto}"

_SISTEMAS = {
    "darwin": "mac", "mac": "mac", "macos": "mac",
    "linux": "linux",
    "win32": "windows", "windows": "windows",
}
_ARQUITECTURAS = {
    "x86_64": "x64", "amd64": "x64", "x64": "x64",
    "aarch64": "arm64", "arm64": "arm64",
}


def resolver_plataforma(sistema, maquina):
    """Normaliza sistema/arquitectura a los tokens de los binarios oficiales."""
    os_token = _SISTEMAS.get(str(sistema or "").strip().lower())
    arch_token = _ARQUITECTURAS.get(str(maquina or "").strip().lower())
    if not os_token or not arch_token:
        return None
    return {"os": os_token, "arch": arch_token}


def nombre_artefacto(version, os_token, arch_token):
    """`hf_<v>_<os>_<arch>.tar.gz`, el nombre que aparece en checksums.json."""
    return "hf_%s_%s_%s.tar.gz" % (version, os_token, arch_token)


def sha_de_checksums(checksums, artefacto):
    """sha256 hexadecimal del artefacto, o None si falta o está mal formado."""
    valor = (checksums or {}).get(artefacto)
    if not isinstance(valor, str):
        return None
    valor = valor.strip().lower()
    if len(valor) != 64 or any(c not in "0123456789abcdef" for c in valor):
        return None
    return valor


def es_credencial(nombre):
    """True si el nombre parece credencial: nunca se copia fuera de su nodo."""
    base = os.path.basename(str(nombre or "")).lower()
    return any(pista in base for pista in CREDENCIALES)


def archivos_estado_a_copiar(nombres):
    """Solo el mapa de proyectos y la cuenta; cualquier credencial queda fuera."""
    disponibles = {os.path.basename(str(n)) for n in nombres}
    return [n for n in ARCHIVOS_ESTADO if n in disponibles and not es_credencial(n)]


def receta_login(puerto=PUERTO_LOGIN):
    """Paso de Maggasukha: la sesión se abre en su navegador, también en un nodo remoto."""
    return (
        "Inicio de sesión (lo hace Maggasukha, no el instalador):\n"
        "  1) En tu equipo: ssh -N -L %d:127.0.0.1:%d <nodo>\n"
        "  2) En el nodo (o aquí si es local): higgsfield auth login\n"
        "  3) Abre el navegador en http://127.0.0.1:%d y elige la cuenta de producción @maggasukha\n"
        "  4) higgsfield workspace set (elige el espacio de producción)\n"
        "La sesión queda en ~/.config/higgsfield del nodo (600); no se copian credenciales entre nodos."
        % (puerto, puerto, puerto)
    )


def plan(sistema, maquina, version=VERSION, estrategia="binario", checksums=None,
         repo=".", bin_dir=BIN_DIR, estado_origen=ESTADO_DIR, estado_destino=ESTADO_DIR,
         tmp_dir=None, base_url=None):
    """Plan puro de instalación. Nunca lanza nada; `aplicar()` lo ejecuta."""
    plataforma = resolver_plataforma(sistema, maquina)
    if not plataforma:
        return {
            "estado": "sin-soporte",
            "pasos": [],
            "motivo": "%s/%s sin binario oficial: usa Mac, Linux o Windows x64/arm64"
            % (sistema, maquina),
        }
    os_token, arch_token = plataforma["os"], plataforma["arch"]
    artefacto = nombre_artefacto(version, os_token, arch_token)
    tmp_dir = tmp_dir or tempfile.gettempdir()
    pasos = []

    if estrategia == "npm":
        pasos.append({
            "tipo": "npm",
            "args": ["npm", "install", "-g", "%s@%s" % (NPM_PAQUETE, version)],
        })
    else:
        sha = sha_de_checksums(checksums, artefacto)
        if not sha:
            return {
                "estado": "sin-checksum",
                "pasos": [],
                "motivo": "falta el sha256 de %s en checksums.json; no se instala a ciegas" % artefacto,
                "artefacto": artefacto,
            }
        plantilla = base_url or URL_BASE_BINARIOS
        url = plantilla.format(v=version, artefacto=artefacto)
        ruta = os.path.join(tmp_dir, artefacto)
        extraido = os.path.join(tmp_dir, "hf-%s" % version)
        pasos.append({"tipo": "descarga", "url": url, "ruta": ruta})
        pasos.append({"tipo": "verificar", "ruta": ruta, "sha256": sha})
        pasos.append({"tipo": "extraer", "ruta": ruta, "destino": extraido})
        pasos.append({
            "tipo": "instalar_binario",
            "desde": extraido,
            "destino": os.path.join(bin_dir, BINARIO),
        })

    pasos.append({
        "tipo": "instalar_guardia",
        "fuente": os.path.join(repo, GUARDIA_FUENTE),
        "destino": os.path.join(bin_dir, GUARDIA),
    })
    pasos.append({
        "tipo": "copiar_estado",
        "origen": estado_origen,
        "destino": estado_destino,
        "nombres": list(ARCHIVOS_ESTADO),
    })
    return {
        "estado": "ok",
        "pasos": pasos,
        "motivo": "ok",
        "estrategia": "npm" if estrategia == "npm" else "binario",
        "artefacto": artefacto if estrategia != "npm" else None,
        "login": receta_login(),
        "aviso": "Gastar créditos requiere la aprobación de Maggasukha; instalar no gasta.",
    }


def sha256_archivo(ruta):
    huella = hashlib.sha256()
    with open(ruta, "rb") as f:
        for trozo in iter(lambda: f.read(1 << 20), b""):
            huella.update(trozo)
    return huella.hexdigest()


def aplicar(el_plan, visto_bueno, ejecutor, sha=sha256_archivo):
    """Ejecuta el plan con visto bueno humano. Devuelve (ok, motivo)."""
    if not visto_bueno:
        return False, "falta --visto-bueno: no se instala nada"
    if el_plan.get("estado") != "ok":
        return False, el_plan.get("motivo", "plan no ejecutable")
    for paso in el_plan["pasos"]:
        if paso["tipo"] == "verificar":
            if sha(paso["ruta"]) != paso["sha256"]:
                return False, "SHA-256 distinto en %s: abortado antes de instalar" % paso["ruta"]
            continue
        if ejecutor(paso) != 0:
            return False, "falló el paso %s" % paso["tipo"]
    return True, "ok"


def _raiz_repo():
    return os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))


def _checksums_del_npm(version, tmp):
    """Lee checksums.json del tarball npm (solo red en la ejecución real)."""
    meta = subprocess.run(
        ["npm", "view", "%s@%s" % (NPM_PAQUETE, version), "dist.tarball", "--json"],
        capture_output=True, text=True, check=True,
    )
    tarball = json.loads(meta.stdout)
    paquete = os.path.join(tmp, "higgsfield-cli.tgz")
    subprocess.run(["curl", "-fsSL", "-o", paquete, tarball], check=True)
    with tarfile.open(paquete, "r:gz") as tf:
        for miembro in tf.getmembers():
            if os.path.basename(miembro.name) == "checksums.json":
                datos = tf.extractfile(miembro)
                return json.load(datos) if datos else {}
    return {}


def _extraer_seguro(ruta, destino):
    os.makedirs(destino, exist_ok=True)
    raiz = os.path.abspath(destino)
    with tarfile.open(ruta, "r:gz") as tf:
        for miembro in tf.getmembers():
            final = os.path.abspath(os.path.join(destino, miembro.name))
            if final != raiz and not final.startswith(raiz + os.sep):
                raise RuntimeError("el artefacto trae una ruta fuera del destino: %s" % miembro.name)
        tf.extractall(destino)


def _buscar_binario(directorio):
    for base, _, nombres in os.walk(directorio):
        for nombre in nombres:
            if nombre in (BINARIO, GUARDIA):
                return os.path.join(base, nombre)
    return None


def _ejecutar_real(paso):
    tipo = paso["tipo"]
    if tipo == "npm":
        return subprocess.run(paso["args"]).returncode
    if tipo == "descarga":
        return subprocess.run(["curl", "-fsSL", "-o", paso["ruta"], paso["url"]]).returncode
    if tipo == "extraer":
        _extraer_seguro(paso["ruta"], paso["destino"])
        return 0
    if tipo == "instalar_binario":
        origen = _buscar_binario(paso["desde"])
        if not origen:
            print("no encuentro el binario higgsfield-cli en el artefacto", file=sys.stderr)
            return 1
        os.makedirs(os.path.dirname(paso["destino"]), exist_ok=True)
        shutil.copy2(origen, paso["destino"])
        os.chmod(paso["destino"], 0o755)
        return 0
    if tipo == "instalar_guardia":
        if not os.path.isfile(paso["fuente"]):
            print("no encuentro la guardia en %s" % paso["fuente"], file=sys.stderr)
            return 1
        os.makedirs(os.path.dirname(paso["destino"]), exist_ok=True)
        shutil.copy2(paso["fuente"], paso["destino"])
        os.chmod(paso["destino"], 0o755)
        return 0
    if tipo == "copiar_estado":
        if not os.path.isdir(paso["origen"]):
            return 0
        nombres = archivos_estado_a_copiar(os.listdir(paso["origen"]))
        if nombres:
            os.makedirs(paso["destino"], exist_ok=True)
        for nombre in nombres:
            shutil.copy2(os.path.join(paso["origen"], nombre), os.path.join(paso["destino"], nombre))
        return 0
    return 1


def main(argv=None):
    args = set(sys.argv[1:] if argv is None else argv)
    estrategia = "npm" if "--npm" in args else "binario"
    sistema = platform.system()
    maquina = platform.machine()
    with tempfile.TemporaryDirectory() as tmp:
        checksums = None
        if estrategia == "binario":
            try:
                checksums = _checksums_del_npm(VERSION, tmp)
            except (OSError, ValueError, subprocess.SubprocessError) as e:
                print("no pude leer checksums.json del paquete npm: %s" % e, file=sys.stderr)
                print("usa --npm si el registro npm está disponible", file=sys.stderr)
                return 2
        el_plan = plan(sistema, maquina, estrategia=estrategia, checksums=checksums,
                       repo=_raiz_repo(), tmp_dir=tmp)
        if "--plan" in args:
            print(json.dumps(el_plan, ensure_ascii=False, indent=2))
            return 0
        if el_plan["estado"] != "ok":
            print(el_plan["motivo"], file=sys.stderr)
            return 1
        ok, motivo = aplicar(el_plan, "--visto-bueno" in args, _ejecutar_real)
        print(motivo)
        if ok:
            print(el_plan["login"])
            print(el_plan["aviso"])
        return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main())

