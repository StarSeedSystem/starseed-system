#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""USB viva de StarSeed (USV1223A): respaldos que se ponen al día solos al conectar la memoria.

Contrato: architecture/usb-viva.md. Qué guarda y cada cuánto: config/usb-viva.json.

  usb_viva.py pasada            hace los trabajos que tocan (lo lanza launchd al conectar y cada 30 min)
  usb_viva.py ahora <trabajo>…  hace esos trabajos aunque no toquen
  usb_viva.py estado            dice si está conectada y cómo va cada trabajo
  usb_viva.py vincular <correo> crea su cerebro en esa cuenta de StarSeed y lo anota en la USB
  usb_viva.py sobras            lista lo que sobra según la última revisión mensual; no borra
  usb_viva.py sobras borrar|conservar|nada <id>   anota la decisión de Maggasukha (solo con su palabra)
  usb_viva.py preguntar "…"     un modelo ligero guardado en la propia USB explica el estado

Reglas: la USB se reconoce por el identificador de su volumen, nunca por el nombre; si no está,
no es un fallo; nada se borra en el origen; nada se da por copiado sin comparar su huella; los
secretos solo viajan dentro de archivos cifrados; el modelo explica, nunca decide.
Solo biblioteca estándar: puede correr en cualquier Mac.
"""
from __future__ import annotations

import datetime as dt
import fcntl
import fnmatch
import hashlib
import json
import os
import plistlib
import shutil
import sqlite3
import subprocess
import sys
import tempfile
import time
import unicodedata
import urllib.error
import urllib.parse
import urllib.request
import uuid
from typing import Any, Callable, Dict, Iterable, List, Optional, Tuple

AQUI = os.path.dirname(os.path.abspath(__file__))
CODIGO = os.path.dirname(os.path.dirname(AQUI))
REPO = os.environ.get("STARSEED_ROOT") or CODIGO  # el checkout con la memoria y .env.local
HOME = os.path.expanduser("~")
CONFIG = os.path.join(CODIGO, "config", "usb-viva.json")
DIR_LOCAL = os.path.join(HOME, ".starseed", "usb-viva")
ESTADO_LOCAL = os.path.join(DIR_LOCAL, "estado.json")
INDICE_LOCAL = os.path.join(DIR_LOCAL, "indice.json")
MANIFIESTO = os.path.join(".starseed", "almacen.json")
GB = 1024 ** 3
ORDEN = ("guias", "repos", "codigo", "instaladores", "memoria", "estado", "base", "modelos", "drive", "carpetas", "verificar", "revision")
NOMBRES = {"guias": "Guías", "repos": "Repositorios de GitHub", "codigo": "Código de los programas", "instaladores": "Instaladores",
           "memoria": "Memoria de MetaGenesis", "estado": "Ajustes cifrados", "base": "Base de datos cifrada", "carpetas": "Carpetas de trabajo",
           "modelos": "Modelos de IA", "drive": "Google Drive", "verificar": "Comprobación de archivos",
           "revision": "Revisión de lo que sobra"}
TOPE_TRABAJO_S = 45 * 60
DIAS_SIN_CONECTAR = 7
REPETIR_AVISO_S = 24 * 3600
REPETIR_ESPACIO_S = 7 * 24 * 3600
PANTALLA = "https://starseed-os.vercel.app/almacenes/usb"
POCO_ESPACIO = "A la USB StarSeed Viva le queda poco espacio"
#: Lo que se reconstruye solo: no se copia en ninguna carpeta.
REGENERABLE = ("node_modules", ".next", ".next-anterior", ".turbo", ".gitnexus", "venv", ".venv", "__pycache__",
               ".gradle", "target", ".DS_Store", ".git", "dist-electron")
#: Lo que nunca va sin cifrar.
SECRETOS = (".env", ".env.*", "*.pem", "*.p12", "*.jks", "*.keystore", "*.key", "id_rsa*", "id_ed25519*", "auth.json",
            "credentials*.json", ".credentials.json", "client_secret*.json", "storage_state*", "*.mobileprovision")
NO_SECRETOS = (".env.example",)
EXPORTAR = {
    "application/vnd.google-apps.document": ("application/vnd.openxmlformats-officedocument.wordprocessingml.document", ".docx"),
    "application/vnd.google-apps.spreadsheet": ("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", ".xlsx"),
    "application/vnd.google-apps.presentation": ("application/vnd.openxmlformats-officedocument.presentationml.presentation", ".pptx"),
    "application/vnd.google-apps.drawing": ("application/pdf", ".pdf"),
}
CARPETA_DRIVE = "application/vnd.google-apps.folder"


class Desconectada(Exception):
    """La memoria se desenchufó a mitad de un trabajo: se retoma la próxima vez."""


# ── Piezas puras ─────────────────────────────────────────────────────────────

def es_secreto(nombre: str) -> bool:
    n = nombre.lower()
    return n not in NO_SECRETOS and any(fnmatch.fnmatch(n, p) for p in SECRETOS)


def tocan(estado: Dict[str, Any], cada_horas: Dict[str, float], ahora: float) -> List[str]:
    """Los trabajos que tocan. Uno que falló o quedó a medias se reintenta a la media hora."""
    salida = []
    for nombre in ORDEN:
        if nombre not in cada_horas:
            continue
        previo = (estado.get("trabajos") or {}).get(nombre) or {}
        if previo.get("resultado") != "bien":
            espera = 25 * 60 if previo.get("resultado") else 0
        else:
            espera = float(cada_horas[nombre]) * 3600 - 120
        if ahora - float(previo.get("t") or 0) >= espera:
            salida.append(nombre)
    return salida


def elegir_versiones(publicaciones: Iterable[Dict[str, Any]], cuantas: int, siempre: Iterable[str]) -> List[Dict[str, Any]]:
    """Las `cuantas` publicaciones con número más recientes y las etiquetas fijas. Sin borradores ni vacías."""
    fijas = set(siempre)
    validas = [p for p in publicaciones if not p.get("draft") and p.get("assets")]
    numeradas = [p for p in validas if p.get("tag_name") not in fijas and any(c.isdigit() for c in str(p.get("tag_name")))]
    numeradas.sort(key=lambda p: str(p.get("published_at") or ""), reverse=True)
    return numeradas[:cuantas] + [p for p in validas if p.get("tag_name") in fijas]


def sistema_de(nombre: str) -> str:
    """En qué sistema se instala un archivo, para la guía que acompaña a los instaladores."""
    n = nombre.lower()
    if n.endswith((".sig", ".blockmap", ".yml", ".json", ".sha256", ".txt")):
        return "archivo de comprobación (no se abre)"
    for fin, texto in ((".dmg", "Mac"), (".pkg", "Mac"), (".apk", "Android"), (".aab", "tienda de Android"), (".ipa", "iPhone y iPad"),
                       (".exe", "Windows"), (".msi", "Windows"), (".appimage", "Linux (cualquiera)"), (".deb", "Linux (Debian y Ubuntu)"),
                       (".rpm", "Linux (Fedora)"), (".flatpak", "Linux (Flatpak)"), (".app.tar.gz", "Mac (actualización automática)")):
        if n.endswith(fin):
            return texto
    if "mac" in n or "darwin" in n:
        return "Mac"
    if "win" in n:
        return "Windows"
    if "linux" in n:
        return "Linux"
    return "todos o uso técnico"


def nombre_seguro(nombre: str) -> str:
    """Un nombre de Google Drive válido en cualquier sistema."""
    limpio = "".join("-" if c in '/\\:*?"<>|' or ord(c) < 32 else c for c in nombre).strip().rstrip(".")
    return limpio[:180] or "sin nombre"


def motivo_de_aviso(estado: Dict[str, Any], ahora: float) -> Optional[str]:
    """Lo que Maggasukha debe saber, en una frase, o None. Una sola causa: la más grave."""
    trabajos = estado.get("trabajos") or {}
    danados = (trabajos.get("verificar") or {}).get("danados") or []
    if danados:
        return "La USB StarSeed Viva tiene %d archivo(s) que ya no coinciden con su huella (por ejemplo «%s»). Conviene no fiarse de ella y revisarla." % (len(danados), danados[0])
    ultima = float(estado.get("ultima_conexion") or 0)
    if ultima and ahora - ultima > DIAS_SIN_CONECTAR * 86400:
        return "La USB StarSeed Viva lleva %d días sin conectarse: conéctala a la Mac un rato y se pondrá al día sola." % int((ahora - ultima) // 86400)
    malos = [n for n, t in trabajos.items() if int(t.get("fallos_seguidos") or 0) >= 4]
    if malos:
        return "La USB StarSeed Viva no consigue actualizar: %s. Motivo del primero: %s" % (", ".join(malos), str(trabajos[malos[0]].get("detalle"))[:200])
    if queda_poco(estado):
        sobra = float((estado.get("sobras") or {}).get("bytes") or 0) / GB
        que = "La última revisión encontró %.1f GB que podrían sobrar: decide qué se borra en %s" % (sobra, PANTALLA) if sobra >= 0.1 else "La última revisión no encontró nada que sobre: conviene pasar algo a otro sitio."
        return "%s: %.1f GB libres. %s" % (POCO_ESPACIO, float(estado["volumenes"]["viva"]["libre_gb"]), que)
    return None


def queda_poco(estado: Dict[str, Any]) -> bool:
    viva = (estado.get("volumenes") or {}).get("viva") or {}
    return float(viva.get("libre_gb") or 0) < float(viva.get("avisar_gb") or 0)


def resumen(estado: Dict[str, Any], ahora: float) -> str:
    """El estado en líneas que se entienden sin saber nada más."""
    lineas = ["Conectada ahora." if estado.get("conectada") else "No está conectada."]
    for v in (estado.get("volumenes") or {}).values():
        lineas.append("%s: %.1f GB libres de %.1f GB." % (v["nombre"], v["libre_gb"], v["total_gb"]))
    for nombre in ORDEN:
        t = (estado.get("trabajos") or {}).get(nombre)
        if not t:
            lineas.append("- %s: todavía no se ha hecho." % NOMBRES[nombre])
        else:
            lineas.append("- %s: %s, hace %.1f h. %s" % (NOMBRES[nombre], t.get("resultado"), (ahora - float(t.get("t") or ahora)) / 3600, t.get("detalle") or ""))
    return "\n".join(lineas)


# ── Entrada y salida ─────────────────────────────────────────────────────────

def leer_json(ruta: str, defecto: Any = None) -> Any:
    try:
        with open(ruta, encoding="utf-8") as f:
            return json.load(f)
    except (OSError, ValueError):
        return defecto


def escribir(ruta: str, texto: str) -> None:
    os.makedirs(os.path.dirname(ruta), exist_ok=True)
    with open(ruta + ".tmp", "w", encoding="utf-8") as f:
        f.write(texto)
    os.replace(ruta + ".tmp", ruta)


def escribir_json(ruta: str, datos: Any) -> None:
    escribir(ruta, json.dumps(datos, ensure_ascii=False, indent=1) + "\n")


def orden(argv: List[str], tope: float = 1800, **mas: Any) -> "subprocess.CompletedProcess[str]":
    entorno = dict(os.environ, GIT_TERMINAL_PROMPT="0", LC_ALL="en_US.UTF-8")
    return subprocess.run(argv, capture_output=True, text=True, timeout=tope, env=entorno, **mas)


def exigir(r: "subprocess.CompletedProcess[str]", que: str) -> str:
    if r.returncode:
        raise RuntimeError("%s: %s" % (que, (r.stderr or r.stdout or "").strip()[-300:]))
    return r.stdout


def uuid_de(ruta: str) -> str:
    try:
        r = subprocess.run(["diskutil", "info", "-plist", ruta], capture_output=True, timeout=30)
        return str(plistlib.loads(r.stdout).get("VolumeUUID") or "")
    except (OSError, ValueError, subprocess.SubprocessError, plistlib.InvalidFileException):
        return ""


def esta_cifrado(ruta: str) -> Optional[bool]:
    try:
        r = subprocess.run(["diskutil", "info", "-plist", ruta], capture_output=True, timeout=30)
        valor = plistlib.loads(r.stdout).get("FileVault")
        return valor if isinstance(valor, bool) else None
    except (OSError, ValueError, subprocess.SubprocessError, plistlib.InvalidFileException):
        return None


def listar(rutas: Dict[str, str], ahora: float) -> Tuple[Dict[str, Any], Dict[str, Dict[str, int]]]:
    """El árbol de la USB (para verlo y buscar en él aunque no esté conectada) y cuánto ocupa cada carpeta principal.

    Solo nombres, tamaños y fechas, y se queda en la Mac. Lo lee `src/lib/usb-viva/servidor.ts`."""
    carpetas: Dict[str, Any] = {}
    uso: Dict[str, Dict[str, int]] = {}
    for clave, raiz in rutas.items():
        for base, dirs, archivos in os.walk(raiz):
            dirs[:] = sorted(d for d in dirs if not d.startswith(".") and not os.path.islink(os.path.join(base, d)))
            rel = os.path.relpath(base, raiz)
            ruta = clave if rel == "." else clave + "/" + rel
            fichas = []
            for n in sorted(archivos):
                if n.startswith(".") and not es_secreto(n):
                    continue
                try:
                    s = os.lstat(os.path.join(base, n))
                except OSError:
                    continue
                fichas.append([n, s.st_size, int(s.st_mtime)])
            carpetas[ruta] = {"d": list(dirs), "f": fichas}
            if rel != ".":
                u = uso.setdefault("/".join(ruta.split("/")[:2]), {"bytes": 0, "archivos": 0})
                u["bytes"] += sum(f[1] for f in fichas)
                u["archivos"] += len(fichas)
    return {"t": int(ahora), "carpetas": carpetas}, uso


def guardar_lista(rutas: Dict[str, str], estado: Dict[str, Any]) -> None:
    lista, uso = listar(rutas, time.time())
    if not all(os.path.ismount(r) for r in rutas.values()):
        return  # se desenchufó a mitad: vale la lista anterior
    escribir(INDICE_LOCAL, json.dumps(lista, ensure_ascii=False, separators=(",", ":")))
    estado["uso"] = uso


def localizar(volumenes: Dict[str, Dict[str, Any]], raiz: str = "/Volumes", uuid_fn: Callable[[str], str] = uuid_de,
              montado: Callable[[str], bool] = os.path.ismount) -> Dict[str, str]:
    """{clave: ruta} de los volúmenes de la USB que están montados, por identificador."""
    salida: Dict[str, str] = {}
    try:
        rutas = [os.path.join(raiz, n) for n in sorted(os.listdir(raiz)) if not n.startswith(".")]
    except OSError:
        return salida
    for ruta in rutas:
        if os.path.islink(ruta) or not montado(ruta):
            continue
        ident = uuid_fn(ruta).upper()
        for clave, v in volumenes.items():
            if ident and ident == str(v.get("uuid")).upper():
                salida[clave] = ruta
    return salida


def clave_del_llavero() -> str:
    """La contraseña de la bóveda, que puso Maggasukha. Solo está en el llavero: nunca en la memoria, el repo ni un registro."""
    r = subprocess.run(["security", "find-generic-password", "-w", "-s", "starseed-respaldo-claves"],
                       capture_output=True, text=True, timeout=30)
    return r.stdout.rstrip("\n")


def abrir_cerrados(volumenes: Dict[str, Dict[str, Any]], rutas: Dict[str, str], clave_fn: Callable[[], str] = clave_del_llavero,
                   ejecutar: Callable[..., Any] = subprocess.run) -> bool:
    """Abre con el llavero los volúmenes cifrados que están conectados y cerrados. True si abrió alguno."""
    abiertos = False
    for clave, v in volumenes.items():
        if clave in rutas or not v.get("cifrado"):
            continue
        try:
            r = ejecutar(["diskutil", "info", "-plist", str(v["uuid"])], capture_output=True, timeout=30)
            if not plistlib.loads(r.stdout).get("Locked"):
                continue
            secreto = clave_fn()
            if not secreto:
                print("usb-viva: %s está cerrada y el llavero no da la contraseña" % v["nombre"])
                continue
            # La contraseña va por la entrada estándar: como argumento se vería en la lista de procesos.
            r = ejecutar(["diskutil", "apfs", "unlockVolume", str(v["uuid"]), "-user", "disk", "-stdinpassphrase"],
                         input=secreto.encode(), capture_output=True, timeout=120)
            abiertos = abiertos or r.returncode == 0
            print("usb-viva: %s %s" % (v["nombre"], "abierta con el llavero" if r.returncode == 0 else "no se abre con la contraseña del llavero"))
        except (OSError, ValueError, subprocess.SubprocessError, plistlib.InvalidFileException):
            continue
    return abiertos


def conectados(volumenes: Dict[str, Dict[str, Any]]) -> Dict[str, str]:
    """Los volúmenes de la USB listos para usarse; si uno está cerrado, lo abre primero."""
    rutas = localizar(volumenes)
    return localizar(volumenes) if abrir_cerrados(volumenes, rutas) else rutas


def huella(ruta: str, algoritmo: str = "sha256") -> str:
    h = hashlib.new(algoritmo)
    with open(ruta, "rb") as f:
        for trozo in iter(lambda: f.read(1 << 20), b""):
            h.update(trozo)
    return h.hexdigest()


def cifrar_flujo(leer: Callable[[int], bytes], destino: str, clave: str) -> Tuple[str, int]:
    """Cifra lo que da `leer` sin dejar nunca una copia en claro en disco, y comprueba que se puede abrir."""
    os.makedirs(os.path.dirname(destino), exist_ok=True)
    h, total = hashlib.sha256(), 0

    def gpg(extra: List[str], **tubos: Any) -> "subprocess.Popen[bytes]":
        lectura, escritura = os.pipe()
        os.write(escritura, clave.encode() + b"\n")
        os.close(escritura)
        try:
            return subprocess.Popen(["gpg", "--batch", "--yes", "--quiet", "--pinentry-mode", "loopback",
                                     "--passphrase-fd", str(lectura)] + extra, pass_fds=(lectura,), **tubos)
        finally:
            os.close(lectura)

    parcial = destino + ".tmp"
    # Sin `--s2k-count`, gpg le pide el número de vueltas a gpg-agent y sale con error si no arranca. Va el máximo.
    p = gpg(["--symmetric", "--cipher-algo", "AES256", "--s2k-count", "65011712", "--output", parcial], stdin=subprocess.PIPE)
    assert p.stdin is not None
    while True:
        trozo = leer(1 << 20)
        if not trozo:
            break
        h.update(trozo)
        total += len(trozo)
        p.stdin.write(trozo)
    p.stdin.close()
    if p.wait():
        raise RuntimeError("gpg no pudo cifrar")
    vuelta = hashlib.sha256()
    d = gpg(["--decrypt", parcial], stdout=subprocess.PIPE)
    assert d.stdout is not None
    for trozo in iter(lambda: d.stdout.read(1 << 20), b""):
        vuelta.update(trozo)
    if d.wait() or vuelta.digest() != h.digest():
        os.remove(parcial)
        raise RuntimeError("el archivo cifrado no se abre igual que el original")
    os.replace(parcial, destino)
    return h.hexdigest(), total


class Contexto:
    """Lo que necesita cada trabajo: la configuración, dónde está cada volumen y cuánto tiempo queda."""

    def __init__(self, cfg: Dict[str, Any], rutas: Dict[str, str]) -> None:
        self.cfg, self.viva, self.kit = cfg, rutas["viva"], rutas.get("kit", "")
        self.fin = time.time() + TOPE_TRABAJO_S
        self._clave: Optional[str] = None

    def queda_tiempo(self) -> bool:
        return time.time() < self.fin

    def comprobar(self, clave: str = "viva", hacen_falta: float = 0) -> None:
        ruta = self.viva if clave == "viva" else self.kit
        if not ruta or not os.path.ismount(ruta):
            raise Desconectada()
        libre = shutil.disk_usage(ruta).free / GB
        minimo = float(self.cfg["volumenes"][clave]["minimo_libre_gb"])
        if libre - hacen_falta / GB < minimo:
            raise RuntimeError("no cabe: quedan %.1f GB en %s y se reservan %.0f" % (libre, os.path.basename(ruta), minimo))

    def clave(self) -> str:
        if self._clave is None:
            self._clave = clave_del_llavero()
        if not self._clave:
            raise RuntimeError("no se pudo leer del llavero la contraseña de la bóveda")
        return self._clave


# ── Trabajos ─────────────────────────────────────────────────────────────────

def _repos(ctx: Contexto) -> List[Dict[str, Any]]:
    """Todos los repositorios de las cuentas, con su carpeta. Si GitHub no responde, los que ya están en la USB."""
    propios = {p["repo"]: p for p in ctx.cfg["programas"]}
    salida: Dict[str, Dict[str, Any]] = {}
    cuentas = {c.lower() for c in ctx.cfg["cuentas_github"]}
    # Las tres rutas se suman: la pública de una cuenta no enseña sus repositorios privados.
    vias = ["user/repos?affiliation=owner,collaborator,organization_member&"]
    for cuenta in ctx.cfg["cuentas_github"]:
        vias += ["orgs/%s/repos?" % cuenta, "users/%s/repos?" % cuenta]
    for via in vias:
        for pagina in range(1, 6):
            r = orden(["gh", "api", "%sper_page=100&page=%d" % (via, pagina)], 60)
            lote: Any = json.loads(r.stdout) if r.returncode == 0 else []
            for x in lote:
                if x["owner"]["login"].lower() not in cuentas:
                    continue
                p = propios.get(x["full_name"], {})
                salida[x["full_name"]] = {
                    "repo": x["full_name"], "rama": x.get("default_branch") or "main", "local": p.get("local"), "programa": bool(p),
                    "carpeta": p.get("carpeta") or os.path.join("4-Otros-proyectos", x["name"])}
            if len(lote) < 100:
                break
    if not salida:
        raise RuntimeError("GitHub no dio la lista de repositorios")
    faltan = sorted(set(propios) - set(salida))
    if faltan:
        raise RuntimeError("no aparece en GitHub: %s (¿cambió de dueño o de nombre?)" % ", ".join(faltan))
    escribir_json(os.path.join(ctx.viva, ".starseed", "repositorios.json"), sorted(salida.values(), key=lambda x: x["repo"]))
    return list(salida.values())


def trabajo_repos(ctx: Contexto) -> str:
    """Historial completo de cada repositorio. Las ramas borradas en GitHub se conservan aquí."""
    nuevos, fallos = 0, []
    repos = _repos(ctx)
    for x in sorted(repos, key=lambda y: not y["programa"]):
        ctx.comprobar()
        espejo = os.path.join(ctx.viva, x["carpeta"], "repositorio.git")
        try:
            if not os.path.isdir(os.path.join(espejo, "objects")):
                exigir(orden(["git", "init", "--bare", "-q", espejo]), "crear")
                nuevos += 1
            git = ["git", "-C", espejo, "-c", "gc.auto=0", "-c", "credential.helper=!gh auth git-credential"]
            exigir(orden(git + ["fetch", "-q", "--no-prune", "https://github.com/%s.git" % x["repo"],
                                "+refs/heads/*:refs/heads/*", "+refs/tags/*:refs/tags/*"], TOPE_TRABAJO_S), x["repo"])
            orden(git + ["symbolic-ref", "HEAD", "refs/heads/" + x["rama"]])
            local = os.path.expanduser(x.get("local") or "")
            if local and os.path.isdir(local):  # también lo confirmado en la Mac que aún no se publicó
                exigir(orden(git + ["fetch", "-q", "--no-prune", "--no-tags", local, "+refs/heads/*:refs/mac/heads/*"], TOPE_TRABAJO_S),
                       x["repo"] + " (Mac)")
                _sin_confirmar(local, os.path.join(ctx.viva, x["carpeta"], "sin-confirmar"))
        except (RuntimeError, subprocess.TimeoutExpired) as e:
            vacio = "couldn't find remote ref" in str(e)
            if not vacio:
                fallos.append("%s (%s)" % (x["repo"], str(e)[-120:]))
    if fallos:
        raise RuntimeError("%d de %d sin actualizar: %s" % (len(fallos), len(repos), "; ".join(fallos[:3])))
    return "%d repositorios al día%s" % (len(repos), ", %d nuevos" % nuevos if nuevos else "")


def _sin_confirmar(local: str, destino: str) -> None:
    """Los cambios que alguien tiene a medias en la Mac, como un parche por día (los últimos 7)."""
    r = orden(["git", "-C", local, "diff", "HEAD", "--binary"], 300)
    if r.returncode or not r.stdout.strip():
        return
    escribir(os.path.join(destino, "%s.patch" % dt.date.today().isoformat()), r.stdout)
    for viejo in sorted(n for n in os.listdir(destino) if n.endswith(".patch"))[:-7]:
        os.remove(os.path.join(destino, viejo))


def trabajo_codigo(ctx: Contexto) -> str:
    """El código de la última versión publicada, en un ZIP que se abre en cualquier sistema."""
    hechos = []
    for p in ctx.cfg["programas"]:
        ctx.comprobar("kit")
        espejo = os.path.join(ctx.viva, p["carpeta"], "repositorio.git")
        sha = exigir(orden(["git", "-C", espejo, "rev-parse", "HEAD"]), p["nombre"]).strip()
        carpeta = os.path.join(ctx.kit, "Codigo")
        os.makedirs(carpeta, exist_ok=True)
        nombre = "%s-codigo-%s.zip" % (p["nombre"], sha[:10])
        if not os.path.exists(os.path.join(carpeta, nombre)):
            parcial = os.path.join(carpeta, nombre + ".tmp")
            exigir(orden(["git", "-C", espejo, "archive", "--format=zip", "--prefix=%s/" % p["nombre"], "-o", parcial, sha]), p["nombre"])
            exigir(orden(["unzip", "-tqq", parcial]), "comprobar " + nombre)
            os.replace(parcial, os.path.join(carpeta, nombre))
            for viejo in os.listdir(carpeta):
                if viejo.startswith(p["nombre"] + "-codigo-") and viejo != nombre:
                    os.remove(os.path.join(carpeta, viejo))
            hechos.append(p["nombre"])
    return "código nuevo de " + ", ".join(hechos) if hechos else "sin cambios"


def trabajo_instaladores(ctx: Contexto) -> str:
    """Los instaladores publicados de cada programa, todos los formatos, comprobados con la huella de GitHub."""
    bajados, pendientes = 0, 0
    for p in ctx.cfg["programas"]:
        pubs = json.loads(exigir(orden(["gh", "api", "repos/%s/releases?per_page=40" % p["repo"]], 90), p["repo"]))
        elegidas = elegir_versiones(pubs, int(p["versiones"]), p["siempre"])
        base = os.path.join(ctx.kit, "Instaladores", p["nombre"])
        completas = True
        for pub in elegidas:
            carpeta = os.path.join(base, nombre_seguro(pub["tag_name"]))
            os.makedirs(carpeta, exist_ok=True)
            ficha_ruta = os.path.join(carpeta, "contenido.json")
            ficha = leer_json(ficha_ruta, {}) or {}
            for a in pub["assets"]:
                destino = os.path.join(carpeta, nombre_seguro(a["name"]))
                marca = a.get("digest") or a.get("updated_at")
                if ficha.get(a["name"]) == marca and os.path.exists(destino) and os.path.getsize(destino) == a["size"]:
                    continue
                if not ctx.queda_tiempo():
                    pendientes += 1
                    completas = False
                    continue
                ctx.comprobar("kit", a["size"])
                with open(destino + ".tmp", "wb") as f:
                    r = subprocess.run(["gh", "api", "-H", "Accept: application/octet-stream",
                                        "repos/%s/releases/assets/%d" % (p["repo"], a["id"])], stdout=f, stderr=subprocess.PIPE, timeout=TOPE_TRABAJO_S)
                esperado = str(a.get("digest") or "")
                if r.returncode or os.path.getsize(destino + ".tmp") != a["size"] or (
                        esperado.startswith("sha256:") and huella(destino + ".tmp") != esperado[7:]):
                    os.remove(destino + ".tmp")
                    raise RuntimeError("%s llegó dañado" % a["name"])
                os.replace(destino + ".tmp", destino)
                ficha[a["name"]] = marca
                escribir_json(ficha_ruta, ficha)
                bajados += 1
            vigentes = {nombre_seguro(a["name"]) for a in pub["assets"]} | {"contenido.json", "LEEME.txt"}
            if completas:  # un canal que se reemplaza (canal-pruebas) no acumula lo viejo
                for viejo in os.listdir(carpeta):
                    if viejo not in vigentes and not viejo.startswith("."):
                        os.remove(os.path.join(carpeta, viejo))
            escribir(os.path.join(carpeta, "LEEME.txt"), _guia_version(p["nombre"], pub))
        if completas and elegidas:
            quedan = {nombre_seguro(e["tag_name"]) for e in elegidas}
            for viejo in os.listdir(base):
                if os.path.isdir(os.path.join(base, viejo)) and viejo not in quedan:
                    shutil.rmtree(os.path.join(base, viejo))
    if pendientes:
        raise RuntimeError("faltan %d instaladores: sigue en la próxima pasada (bajados %d)" % (pendientes, bajados))
    return "%d archivos nuevos" % bajados if bajados else "al día"


def _guia_version(programa: str, pub: Dict[str, Any]) -> str:
    lineas = ["%s · %s" % (programa, pub.get("name") or pub["tag_name"]), "Publicada: %s" % str(pub.get("published_at"))[:10], "",
              "Abre el archivo de tu sistema:", ""]
    for a in sorted(pub["assets"], key=lambda x: (sistema_de(x["name"]).startswith("archivo"), sistema_de(x["name"]), x["name"])):
        lineas.append("  %-42s %s (%.0f MB)" % (sistema_de(a["name"]), a["name"], a["size"] / 1e6))
    return "\n".join(lineas) + "\n"


def _rsync(origen: str, destino: str, borrar: bool = False) -> str:
    """Copia lo que cambió. Sin `borrar`, lo que se quita en el origen se conserva en la USB."""
    os.makedirs(destino, exist_ok=True)
    argv = ["rsync", "-rlt", "--modify-window=2"] + (["--delete"] if borrar else [])
    for patron in NO_SECRETOS:
        argv += ["--include", patron]
    for patron in REGENERABLE + SECRETOS:
        argv += ["--exclude", patron]
    r = orden(argv + ["-e", "ssh -o BatchMode=yes -o ConnectTimeout=60", origen.rstrip("/") + "/", destino + "/"], TOPE_TRABAJO_S)
    if r.returncode in (23, 24):  # un archivo desapareció o no se dejó leer mientras se copiaba: el resto está
        return "con algún archivo en uso sin copiar"
    exigir(r, os.path.basename(origen))
    return ""


def trabajo_memoria(ctx: Contexto) -> str:
    """La memoria de MetaGenesis, con una versión por día (14 días y 8 semanas) que casi no ocupa."""
    import maggabit_clones as MC
    ctx.comprobar()
    base = os.path.join(ctx.viva, "5-MetaGenesis")
    nota = _rsync(os.path.join(REPO, "starseed_memory_root"), os.path.join(base, "memoria"), borrar=True)
    versiones = os.path.join(base, "memoria-por-dia")
    os.makedirs(versiones, exist_ok=True)
    plan = MC.plan(dt.date.today(), os.listdir(versiones))
    if plan["crear"]:
        exigir(orden(["cp", "-cR", os.path.join(base, "memoria"), os.path.join(versiones, plan["crear"])], TOPE_TRABAJO_S), "versión del día")
    for viejo in plan["podar"]:
        shutil.rmtree(os.path.join(versiones, viejo))
    return "memoria al día" + (" (%s)" % nota if nota else "")


def trabajo_carpetas(ctx: Contexto) -> str:
    fallos, lentas, hechas = [], [], 0
    for c in ctx.cfg["carpetas"]:
        ctx.comprobar()
        origen = c["origen"]
        remoto = not origen.startswith(("~", "/"))
        origen = origen if remoto else os.path.expanduser(origen)
        if not remoto and not os.path.isdir(origen):
            continue  # ya no está en la Mac: la copia de la USB se conserva
        if not ctx.queda_tiempo():
            lentas.append(c["id"])
            continue
        try:
            _rsync(origen, os.path.join(ctx.viva, c["destino"]))
            hechas += 1
        except subprocess.TimeoutExpired:
            lentas.append(c["id"])
        except RuntimeError as e:
            fallos.append(str(e)[-160:])
    if fallos:
        raise RuntimeError("%d carpetas bien; %s" % (hechas, "; ".join(fallos[:3])))
    if lentas:
        raise RuntimeError("%d carpetas al día; sigue en la próxima pasada con %s" % (hechas, ", ".join(lentas)))
    return "%d carpetas al día" % hechas


def _rotar(carpeta: str, prefijo: str, conservar: int) -> None:
    for viejo in sorted(n for n in os.listdir(carpeta) if n.startswith(prefijo) and n.endswith(".gpg"))[:-conservar]:
        os.remove(os.path.join(carpeta, viejo))


def trabajo_estado(ctx: Contexto) -> str:
    """Los ajustes de MetaGenesis, Hermes y los servicios de la Mac: llevan claves, así que van cifrados."""
    ctx.comprobar()
    e = ctx.cfg["estado_cifrado"]
    carpeta = os.path.join(ctx.viva, "6-Boveda-cifrada", "ajustes-de-la-mac")
    argv = ["tar", "-czf", "-", "-C", HOME]
    for x in e["excluir"]:
        argv += ["--exclude", x]
    argv += [r for r in e["rutas"] if os.path.lexists(os.path.join(HOME, r))]
    p = subprocess.Popen(argv, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL)
    assert p.stdout is not None
    _, total = cifrar_flujo(p.stdout.read, os.path.join(carpeta, "ajustes-%s.tar.gz.gpg" % dt.date.today().isoformat()), ctx.clave())
    codigo = p.wait()
    if codigo not in (0, 1) or total < 1000:  # 1: algún archivo cambió mientras se leía
        raise RuntimeError("tar terminó con %s" % codigo)
    _rotar(carpeta, "ajustes-", int(e["conservar"]))
    return "%.0f MB cifrados y comprobados" % (total / 1e6)


def entorno_pg(url: str) -> Dict[str, str]:
    """La dirección de la base en variables de entorno: por argumentos se vería en la lista de procesos."""
    u = urllib.parse.urlparse(url)
    partes = {"PGHOST": u.hostname or "", "PGPORT": str(u.port or 5432), "PGUSER": urllib.parse.unquote(u.username or ""),
              "PGPASSWORD": urllib.parse.unquote(u.password or ""), "PGDATABASE": u.path.lstrip("/") or "postgres"}
    if not partes["PGHOST"] or not partes["PGPASSWORD"]:
        raise RuntimeError("SUPABASE_DB_URL no tiene servidor o contraseña")
    return {**partes, "PGSSLMODE": "require", "PGCONNECT_TIMEOUT": "20"}


def trabajo_base(ctx: Contexto) -> str:
    """La base de datos de StarSeed OS, cifrada. Una vez por semana: cada volcado gasta tráfico del plan gratuito."""
    ctx.comprobar()
    entorno = dict(os.environ)
    with open(os.path.join(REPO, ".env.local"), encoding="utf-8") as f:
        for linea in f:
            nombre, _, valor = linea.strip().partition("=")
            if nombre.replace("export ", "") in ("SUPABASE_DB_URL", "STARSEED_SUPABASE_DB_URL") and valor:
                entorno.update(entorno_pg(valor.strip("\"'")))
    if "PGHOST" not in entorno:
        raise RuntimeError("falta SUPABASE_DB_URL en .env.local")
    entorno["PGOPTIONS"] = "-c default_transaction_read_only=on"
    pg = next((r for r in ("/opt/homebrew/opt/libpq@18/bin/pg_dump", "/opt/homebrew/opt/libpq/bin/pg_dump") if os.path.exists(r)), "pg_dump")
    p = subprocess.Popen([pg, "-Fc", "--no-owner", "--no-privileges"], stdout=subprocess.PIPE, stderr=subprocess.PIPE, env=entorno)
    assert p.stdout is not None and p.stderr is not None
    carpeta = os.path.join(ctx.viva, "6-Boveda-cifrada", "base-de-datos")
    destino = os.path.join(carpeta, "starseed-os-%s.dump.gpg" % dt.date.today().isoformat())
    _, total = cifrar_flujo(p.stdout.read, destino, ctx.clave())
    error = p.stderr.read().decode("utf-8", "replace")
    if p.wait() or total < 10000:
        os.remove(destino)
        raise RuntimeError("pg_dump: " + error.replace(entorno["PGPASSWORD"], "***").strip()[-200:])
    _rotar(carpeta, "starseed-os-", 6)
    return "%.0f MB cifrados y comprobados" % (total / 1e6)


class Drive:
    """Google Drive por su API, en solo lectura: así no se llena el disco de la Mac con lo descargado."""

    def __init__(self, cuenta: str) -> None:
        self.cuenta = cuenta

    def abrir(self, camino: str, **parametros: Any) -> Any:
        import cuentas_google as CG
        import cuentas_google_env as CGE
        ficha = CG.token(self.cuenta, CGE.pedir_http)
        if not ficha:
            raise RuntimeError("la sesión de Google «%s» ha caducado" % self.cuenta)
        url = "https://www.googleapis.com/drive/v3/files" + camino + "?" + urllib.parse.urlencode(parametros)
        for intento in range(4):
            try:
                return urllib.request.urlopen(urllib.request.Request(url, headers={"Authorization": "Bearer " + ficha}), timeout=90)
            except urllib.error.HTTPError as e:
                if e.code not in (429, 500, 502, 503) or intento == 3:
                    raise
            time.sleep(2 ** intento * 3)

    def hijos(self, carpeta: str) -> List[Dict[str, Any]]:
        q = "'%s' in parents and trashed=false" % carpeta
        salida, pagina = [], ""
        while True:
            with self.abrir("", q=q, pageSize=1000, fields="nextPageToken,files(id,name,mimeType,size,md5Checksum,modifiedTime)",
                            **({"pageToken": pagina} if pagina else {})) as r:
                d = json.load(r)
            salida += d.get("files", [])
            pagina = d.get("nextPageToken") or ""
            if not pagina:
                return salida


def mismo_nombre(a: str, b: str) -> bool:
    """Drive guarda algunos acentos en dos piezas (o + tilde): se ven iguales y para el ordenador no lo son."""
    return unicodedata.normalize("NFC", a).strip() == unicodedata.normalize("NFC", b).strip()


def trabajo_drive(ctx: Contexto) -> str:
    """Las carpetas de los proyectos en Google Drive. Los documentos de Google salen como Word, Excel y PowerPoint."""
    ruta_mapa = os.path.join(ctx.viva, ".starseed", "google-drive.json")
    mapa: Dict[str, Any] = leer_json(ruta_mapa, {}) or {}
    copiados, omitidos, quedan = 0, 0, False
    vistos: Dict[str, str] = {}
    try:
        for d in ctx.cfg["drive"]:
            api = Drive(d["cuenta"])
            raiz = "root"
            for parte in d["ruta"].split("/"):
                hallado = [a for a in api.hijos(raiz) if a["mimeType"] == CARPETA_DRIVE and mismo_nombre(a["name"], parte)]
                if not hallado:
                    raise RuntimeError("no encuentro «%s» en Google Drive" % d["ruta"])
                raiz = hallado[0]["id"]
            pila = [(raiz, nombre_seguro(d["ruta"]))]
            while pila:
                carpeta, rel = pila.pop()
                usados: Dict[str, int] = {}
                for a in sorted(api.hijos(carpeta), key=lambda x: x["id"]):
                    if not ctx.queda_tiempo():
                        quedan = True
                        break
                    if a["mimeType"] == CARPETA_DRIVE:
                        if a["name"] in REGENERABLE:  # ni se recorre: un node_modules son miles de carpetas
                            continue
                        pila.append((a["id"], os.path.join(rel, nombre_seguro(a["name"]))))
                        continue
                    exporta = EXPORTAR.get(a["mimeType"])
                    if a["mimeType"].startswith("application/vnd.google-apps") and not exporta:
                        omitidos += 1
                        continue
                    nombre = nombre_seguro(a["name"]) + (exporta[1] if exporta else "")
                    if nombre in REGENERABLE:
                        continue
                    usados[nombre.lower()] = usados.get(nombre.lower(), 0) + 1
                    if usados[nombre.lower()] > 1:  # Drive deja repetir nombres; un disco no
                        tronco, fin = os.path.splitext(nombre)
                        nombre = "%s (%s)%s" % (tronco, a["id"][:6], fin)
                    cifra = bool(d.get("cifrar")) or es_secreto(a["name"])
                    base = os.path.join("6-Boveda-cifrada", "google-drive") if cifra else "7-Google-Drive"
                    destino_rel = os.path.join(base, rel, nombre + (".gpg" if cifra else ""))
                    marca = [a.get("md5Checksum") or a["modifiedTime"], destino_rel]
                    vistos[a["id"]] = destino_rel
                    destino = os.path.join(ctx.viva, destino_rel)
                    if mapa.get(a["id"]) == marca and os.path.exists(destino):
                        continue
                    ctx.comprobar("viva", int(a.get("size") or 0))
                    if not _bajar_de_drive(api, a, exporta, destino, ctx.clave() if cifra else ""):
                        omitidos += 1
                        continue
                    mapa[a["id"]] = marca
                    copiados += 1
                    if copiados % 100 == 0:
                        escribir_json(ruta_mapa, mapa)
                if quedan:
                    break
            if quedan:
                break
    finally:
        if os.path.ismount(ctx.viva):
            escribir_json(ruta_mapa, mapa)
    if quedan:
        raise RuntimeError("sigue en la próxima pasada (%d copiados en esta, %d en total)" % (copiados, len(mapa)))
    # Se recorrió todo: esto es lo que hay en Drive. La revisión mensual lo compara con lo que hay en la USB.
    escribir_json(os.path.join(ctx.viva, ".starseed", "google-drive-vistos.json"), {"t": time.time(), "rutas": sorted(vistos.values())})
    mapa = {i: m for i, m in mapa.items() if i in vistos}
    escribir_json(ruta_mapa, mapa)
    return "%d archivos en total, %d nuevos%s" % (len(mapa), copiados, ", %d que Google no deja descargar" % omitidos if omitidos else "")


def _bajar_de_drive(api: Drive, a: Dict[str, Any], exporta: Optional[Tuple[str, str]], destino: str, clave: str) -> bool:
    os.makedirs(os.path.dirname(destino), exist_ok=True)
    try:
        r = api.abrir("/%s/export" % a["id"], mimeType=exporta[0]) if exporta else api.abrir("/" + a["id"], alt="media")
    except urllib.error.HTTPError as e:
        if e.code in (403, 404):  # demasiado grande para exportar, o su dueño no deja descargarlo
            return False
        raise
    h = hashlib.md5()
    with r:
        def leer(n: int) -> bytes:
            trozo = r.read(n)
            h.update(trozo)
            return trozo
        if clave:
            cifrar_flujo(leer, destino, clave)
        else:
            with open(destino + ".tmp", "wb") as f:
                for trozo in iter(lambda: leer(1 << 20), b""):
                    f.write(trozo)
    if a.get("md5Checksum") and h.hexdigest() != a["md5Checksum"]:
        os.remove(destino if clave else destino + ".tmp")
        raise RuntimeError("«%s» llegó dañado de Google Drive" % a["name"])
    if not clave:
        os.replace(destino + ".tmp", destino)
    return True


def trabajo_modelos(ctx: Contexto) -> str:
    """Los modelos ligeros de la lista, comprobados con su huella. Nunca se actualizan solos a otra versión."""
    nuevos, malos = 0, []
    for m in ctx.cfg["modelos"]:
        destino = os.path.join(ctx.kit, m.get("carpeta") or "Modelos-de-IA", m["archivo"])
        if os.path.exists(destino) and os.path.getsize(destino) == m["bytes"]:
            continue
        ctx.comprobar("kit", m["bytes"])
        os.makedirs(os.path.dirname(destino), exist_ok=True)
        parcial = destino + ".tmp"
        if m.get("nodo"):
            exigir(orden(["rsync", "-t", "--partial", "-e", "ssh -o BatchMode=yes -o ConnectTimeout=60", m["nodo"], parcial], TOPE_TRABAJO_S * 2), m["archivo"])
        else:
            exigir(orden(["curl", "-fsSL", "--retry", "3", "-C", "-", "-o", parcial, m["url"]], TOPE_TRABAJO_S * 2), m["archivo"])
        if huella(parcial) != m["sha256"]:
            os.remove(parcial)  # la próxima pasada lo baja entero otra vez
            malos.append(m["archivo"])
            continue
        if m.get("extraer_en"):
            _extraer(parcial, m["archivo"], os.path.join(ctx.kit, m["extraer_en"]))
        os.replace(parcial, destino)
        nuevos += 1
    if malos:
        raise RuntimeError("llegaron dañados: " + ", ".join(malos))
    return "%d modelos%s" % (len(ctx.cfg["modelos"]), ", %d nuevos" % nuevos if nuevos else ", al día")


def _extraer(paquete: str, nombre: str, destino: str) -> None:
    """Abre un motor ya comprobado. exFAT no admite enlaces: donde los hay se copia el archivo de verdad."""
    with tempfile.TemporaryDirectory(prefix="usb-viva-") as tmp:
        shutil.unpack_archive(paquete, tmp, "zip" if nombre.endswith(".zip") else "gztar")
        dentro = os.listdir(tmp)
        origen = os.path.join(tmp, dentro[0]) if len(dentro) == 1 and os.path.isdir(os.path.join(tmp, dentro[0])) else tmp
        shutil.rmtree(destino, ignore_errors=True)
        shutil.copytree(origen, destino, symlinks=False, copy_function=shutil.copyfile)


def trabajo_guias(ctx: Contexto) -> str:
    """Los LEEME de cada carpeta, desde docs/usb-viva/, y la ficha de almacén que lee StarSeed OS."""
    n = 0
    origen = os.path.join(CODIGO, "docs", "usb-viva")
    for clave, raiz in (("viva", ctx.viva), ("kit", ctx.kit)):
        base = os.path.join(origen, clave)
        for carpeta, _, archivos in os.walk(base):
            for nombre in archivos:
                rel = os.path.relpath(os.path.join(carpeta, nombre), base)
                with open(os.path.join(carpeta, nombre), encoding="utf-8") as f:
                    texto = f.read()
                destino = os.path.join(raiz, rel)
                try:
                    with open(destino, encoding="utf-8") as f:
                        igual = f.read() == texto
                except OSError:
                    igual = False
                if not igual:
                    escribir(destino, texto)
                    if nombre.endswith((".command", ".sh")):
                        os.chmod(destino, 0o755)
                    n += 1
    return "%d guías escritas" % n if n else "al día"


def trabajo_verificar(ctx: Contexto) -> str:
    """Vuelve a leer lo guardado y lo compara con su huella. Empieza por lo que lleva más tiempo sin mirarse."""
    ctx.comprobar()
    db = sqlite3.connect(os.path.join(ctx.viva, ".starseed", "huellas.sqlite3"))
    db.execute("create table if not exists h (v text, r text, tam integer, m integer, sha text, visto real, primary key (v, r))")
    fin, danados, leidos, anotados = time.time() + 25 * 60, [], 0, 0
    presentes = set()
    try:
        for v, raiz in (("viva", ctx.viva), ("kit", ctx.kit)):
            for carpeta, dirs, archivos in os.walk(raiz):
                dirs[:] = [d for d in dirs if not (carpeta == raiz and d.startswith(".")) and d != "memoria-por-dia"]
                for nombre in archivos:
                    ruta = os.path.join(carpeta, nombre)
                    if nombre in (".DS_Store",) or nombre.startswith("._") or nombre.endswith((".tmp", ".lock")) or os.path.islink(ruta):
                        continue
                    s, rel = os.stat(ruta), os.path.relpath(ruta, raiz)
                    presentes.add((v, rel))
                    fila = db.execute("select tam, m from h where v=? and r=?", (v, rel)).fetchone()
                    if fila is None or fila[0] != s.st_size or abs(fila[1] - int(s.st_mtime)) > 2:
                        db.execute("insert or replace into h values (?,?,?,?,null,0)", (v, rel, s.st_size, int(s.st_mtime)))
        for v, rel in db.execute("select v, r from h").fetchall():
            if (v, rel) not in presentes:
                db.execute("delete from h where v=? and r=?", (v, rel))
        db.commit()
        for v, rel, tam, sha in db.execute("select v, r, tam, sha from h order by visto, tam desc").fetchall():
            if time.time() > fin:
                break
            ruta = os.path.join(ctx.viva if v == "viva" else ctx.kit, rel)
            try:
                nueva = huella(ruta)
            except FileNotFoundError:
                continue
            except OSError:
                if not os.path.ismount(ctx.viva):
                    raise Desconectada()
                danados.append(rel)
                continue
            leidos += tam
            if sha is None:
                anotados += 1
            elif sha != nueva:
                danados.append(rel)
                continue
            db.execute("update h set sha=?, visto=? where v=? and r=?", (nueva, time.time(), v, rel))
        db.commit()
        total, sin = db.execute("select count(*), sum(sha is null) from h").fetchone()
    finally:
        db.close()
    if danados:
        error = RuntimeError("%d archivos no coinciden con su huella: %s" % (len(danados), ", ".join(danados[:3])))
        error.danados = danados[:50]  # type: ignore[attr-defined]
        raise error
    return "%.1f GB releídos sin daños; %d de %d archivos con huella" % (leidos / GB, total - (sin or 0), total)


def trabajo_revision(ctx: Contexto) -> str:
    """Una vez al mes: lista lo que sobra y cuánto ocupa. No borra nada (architecture/usb-viva.md)."""
    import usb_sobras as SO
    if ctx.cfg.get("drive") and SO.drive_visto(ctx.viva, time.time()) is None:
        raise RuntimeError("espera la lista completa de Google Drive; sigue en la próxima pasada")
    lista = SO.revisar(ctx.cfg, ctx.viva, ctx.kit, time.time())
    escribir_json(os.path.join(DIR_LOCAL, SO.LISTA), lista)
    nota = "; sin comprobar: " + ", ".join(lista["sin_mirar"]) if lista["sin_mirar"] else ""
    return "%d archivos podrían sobrar, %.1f GB%s" % (sum(g["n"] for g in lista["grupos"]), sum(g["bytes"] for g in lista["grupos"]) / GB, nota)


TRABAJOS: Dict[str, Callable[[Contexto], str]] = {n: globals()["trabajo_" + n] for n in ORDEN}


# ── La pasada ────────────────────────────────────────────────────────────────

def medir(cfg: Dict[str, Any], rutas: Dict[str, str]) -> Dict[str, Any]:
    salida = {}
    for clave, ruta in rutas.items():
        u = shutil.disk_usage(ruta)
        salida[clave] = {"nombre": cfg["volumenes"][clave]["nombre"], "ruta": ruta, "libre_gb": round(u.free / GB, 1), "total_gb": round(u.total / GB, 1), "cifrado": esta_cifrado(ruta),
                         "avisar_gb": cfg["volumenes"][clave].get("avisar_libre_gb") or 0}
    return salida


def avisar(estado: Dict[str, Any], ahora: float, publicar: Optional[Callable[[str], Any]] = None) -> Optional[str]:
    """Un aviso al canal Principal, como mucho uno al día por la misma causa."""
    texto = motivo_de_aviso(estado, ahora)
    previo = estado.get("aviso") or {}
    if not texto:
        estado["aviso"] = {}
        return None
    causa = texto[:45]
    if previo.get("causa") == causa and ahora - float(previo.get("t") or 0) < (REPETIR_ESPACIO_S if texto.startswith(POCO_ESPACIO) else REPETIR_AVISO_S):
        return None
    if publicar is None:
        from aviso_capa import avisar as publicar  # type: ignore[no-redef]
    publicar(texto)  # type: ignore[misc]
    estado["aviso"] = {"causa": causa, "t": ahora}
    return texto


def avisar_revision(estado: Dict[str, Any], publicar: Optional[Callable[[str], Any]] = None) -> Optional[str]:
    """Una sola vez por revisión, y solo si hay algo que decidir."""
    s = estado.get("sobras") or {}
    if not s.get("grupos") or s.get("avisado"):
        return None
    if publicar is None:
        from aviso_capa import avisar as publicar  # type: ignore[no-redef]
    texto = ("Revisión de la USB StarSeed Viva: %d archivos podrían sobrar y ocupan %.1f GB. No se ha borrado nada. "
             "Mira la lista y decide qué se borra en %s" % (s["n"], float(s["bytes"]) / GB, PANTALLA))
    publicar(texto)  # type: ignore[misc]
    s["avisado"] = True
    return texto


def resumen_sobras() -> Dict[str, Any]:
    """Lo que falta por decidir, para los avisos."""
    import usb_sobras as SO
    grupos = SO.pendientes(DIR_LOCAL)
    return {"grupos": len(grupos), "n": sum(g["n"] for g in grupos), "bytes": sum(g["bytes"] for g in grupos)}


# ── El cerebro de la cuenta ──────────────────────────────────────────────────

def id_cerebro(uuid_volumen: str) -> str:
    """El mismo volumen es siempre el mismo cerebro, se conecte donde se conecte."""
    return str(uuid.uuid5(uuid.NAMESPACE_URL, "starseed-almacen:" + uuid_volumen.upper()))


def _supabase(metodo: str, ruta: str, cuerpo: Any = None, extra: str = "") -> Any:
    entorno: Dict[str, str] = {}
    with open(os.path.join(REPO, ".env.local"), encoding="utf-8") as f:
        for linea in f:
            nombre, _, valor = linea.strip().partition("=")
            entorno[nombre.replace("export ", "")] = valor.strip("\"'")
    llave = entorno["SUPABASE_SERVICE_ROLE_KEY"]
    cabeceras = {"apikey": llave, "Authorization": "Bearer " + llave, "Content-Type": "application/json"}
    if extra:
        cabeceras["Prefer"] = extra
    pet = urllib.request.Request(entorno["NEXT_PUBLIC_SUPABASE_URL"].rstrip("/") + ruta, method=metodo, headers=cabeceras,
                                 data=None if cuerpo is None else json.dumps(cuerpo).encode())
    with urllib.request.urlopen(pet, timeout=20) as r:
        datos = r.read()
    return json.loads(datos) if datos else None


def ficha_cerebro(cfg: Dict[str, Any], estado: Dict[str, Any], ahora: float) -> Dict[str, Any]:
    """Lo que StarSeed OS enseña de esta memoria en la cuenta. Sin rutas de la Mac ni datos de claves."""
    vol, trabajos = estado.get("volumenes") or {}, estado.get("trabajos") or {}
    viva, kit = vol.get("viva") or {}, vol.get("kit") or {}
    carpetas = []
    for c in cfg["cerebro"]["carpetas"]:
        hechos = [trabajos.get(t) or {} for t in c["trabajos"]]
        fallos = [h for h in hechos if h.get("resultado") == "falló"]
        bien = [float(h["ultimo_bien"]) for h in hechos if h.get("ultimo_bien")]
        carpetas.append({"ruta": c["ruta"], "que": c["que"], "tambienEn": c["tambien_en"],
                         "estado": "archivo" if not hechos else "fallo" if fallos else "al-dia" if len(bien) == len(hechos) else "pendiente",
                         "ultimaCopiaMs": int(min(bien) * 1000) if bien else None})
    return {"version": 1, "idVolumen": cfg["volumenes"]["viva"]["uuid"], "nombre": "USB StarSeed Viva", "tipo": "extraible",
            "modalidad": "respaldo-vivo", "enLinea": bool(estado.get("conectada")), "neurona": "Mac de Maggasukha",
            "actualizadoMs": int(ahora * 1000), "ultimaConexionMs": int(float(estado.get("ultima_conexion") or 0) * 1000),
            "totalBytes": int(float(viva.get("total_gb") or 0) * GB), "libreBytes": int(float(viva.get("libre_gb") or 0) * GB),
            "kitTotalBytes": int(float(kit.get("total_gb") or 0) * GB), "kitLibreBytes": int(float(kit.get("libre_gb") or 0) * GB),
            "haciendo": estado.get("haciendo"), "carpetas": carpetas}


def sincronizar_cerebro(cfg: Dict[str, Any], estado: Dict[str, Any], ahora: float, pedir: Callable[..., Any] = _supabase) -> Dict[str, Any]:
    """Escribe la ficha en el cerebro de la cuenta y devuelve lo que la persona eligió allí (pausar, copiar ahora)."""
    if not estado.get("cuenta"):
        return {}
    ruta = "/rest/v1/brains?id=eq." + id_cerebro(cfg["volumenes"]["viva"]["uuid"])
    filas = pedir("GET", ruta + "&select=config")
    if not filas:  # lo borró de su cuenta: no se vuelve a crear sin «vincular»
        estado["cuenta"] = None
        return {}
    config = filas[0].get("config") or {}
    pedir("PATCH", ruta, {"config": {**config, "almacen": ficha_cerebro(cfg, estado, ahora)},
                          "updated_at": dt.datetime.now(dt.timezone.utc).isoformat()}, "return=minimal")
    prefs = config.get("almacenPreferencias")
    return prefs if isinstance(prefs, dict) else {}


def _con_la_cuenta(cfg: Dict[str, Any], estado: Dict[str, Any]) -> Dict[str, Any]:
    """Sin internet la copia sigue igual: la cuenta se pone al día en la próxima pasada."""
    try:
        return sincronizar_cerebro(cfg, estado, time.time())
    except (OSError, KeyError, ValueError) as e:
        print("usb-viva: la cuenta no respondió (%s); sigo" % type(e).__name__)
        return {}


def tomar_turno() -> Any:
    """Una sola pasada a la vez: el estado se guarda entero. El turno se suelta al terminar el proceso."""
    os.makedirs(DIR_LOCAL, exist_ok=True)
    cerrojo = open(os.path.join(DIR_LOCAL, "pasada.lock"), "w")
    try:
        fcntl.flock(cerrojo, fcntl.LOCK_EX | fcntl.LOCK_NB)
        return cerrojo
    except OSError:
        print("usb-viva: ya hay una pasada en marcha")
        return None


def vincular(correo: str) -> int:
    """Crea el cerebro de esta memoria en la cuenta y lo anota en la ficha de la propia USB."""
    cerrojo = tomar_turno()
    if cerrojo is None:
        return 1
    cfg, estado = leer_json(CONFIG), leer_json(ESTADO_LOCAL, {}) or {}
    personas = _supabase("GET", "/auth/v1/admin/users?per_page=1000")["users"]
    dueno = next((p["id"] for p in personas if (p.get("email") or "").lower() == correo.lower()), None)
    if not dueno:
        print("usb-viva: no hay ninguna cuenta con ese correo")
        return 1
    rutas = conectados(cfg["volumenes"])
    if "viva" not in rutas:
        print("usb-viva: no está conectada")
        return 1
    uid_vol = cfg["volumenes"]["viva"]["uuid"]
    cerebro = id_cerebro(uid_vol)
    if not _supabase("GET", "/rest/v1/brains?id=eq." + cerebro + "&select=id"):
        _supabase("POST", "/rest/v1/brains", {
            "id": cerebro, "owner": dueno, "name": "USB StarSeed Viva", "scope": "account", "description": cfg["cerebro"]["descripcion"],
            "config": {}, "includes": {}, "servers": [{"id": "usb-viva", "kind": "local", "name": "USB StarSeed Viva",
                                                       "notes": "Memoria externa conectada a la Mac. Se reconoce por su identificador."}]}, "return=minimal")
    otros = [f["id"] for f in _supabase("GET", "/rest/v1/brains?owner=eq." + dueno + "&select=id") if f["id"] != cerebro]
    estado.update(cuenta=dueno, conectada="kit" in rutas, volumenes=medir(cfg, rutas))
    sincronizar_cerebro(cfg, estado, time.time())
    escribir_json(ESTADO_LOCAL, estado)
    ruta = os.path.join(rutas["viva"], MANIFIESTO)
    ficha = leer_json(ruta, {}) or {}
    ficha.update(cerebros=[cerebro] + otros, partes={c["ruta"]: cerebro for c in cfg["cerebro"]["carpetas"]},
                 fechaActualizacion=dt.datetime.now(dt.timezone.utc).isoformat())
    escribir_json(ruta, ficha)
    print("usb-viva: vinculada como cerebro %s" % cerebro)
    return 0


def pasada(forzados: Optional[List[str]] = None) -> int:
    cfg = leer_json(CONFIG)
    if not cfg:
        print("usb-viva: no se puede leer %s" % CONFIG)
        return 1
    cerrojo = tomar_turno()
    if cerrojo is None:
        return 0
    estado = leer_json(ESTADO_LOCAL, {}) or {}
    rutas = conectados(cfg["volumenes"])
    estado["conectada"] = "viva" in rutas and "kit" in rutas
    if not estado["conectada"]:
        if not estado.get("cuenta_sabe_que_falta"):
            _con_la_cuenta(cfg, estado)
            estado["cuenta_sabe_que_falta"] = True
        avisar(estado, time.time())
        escribir_json(ESTADO_LOCAL, estado)
        print("usb-viva: no está conectada")
        return 0
    if not os.path.exists(os.path.join(rutas["viva"], MANIFIESTO)):
        print("usb-viva: falta la ficha %s; no escribo en una memoria sin identificar" % MANIFIESTO)
        return 1
    estado["ultima_conexion"] = time.time()
    estado["cuenta_sabe_que_falta"] = False
    os.nice(10)
    prefs = _con_la_cuenta(cfg, estado)
    lista = forzados or tocan(estado, cfg["cada_horas"], time.time())
    if not forzados and prefs.get("pausado"):
        lista = []
        print("usb-viva: en pausa desde StarSeed OS")
    elif not forzados and float(prefs.get("pedirAhoraMs") or 0) > float(estado.get("pedido_atendido_ms") or 0):
        lista = list(ORDEN)
        estado["pedido_atendido_ms"] = float(prefs["pedirAhoraMs"])
    estado["volumenes"] = medir(cfg, rutas)
    if not prefs.get("pausado") and "revision" not in lista and queda_poco(estado) and time.time() - float(((estado.get("trabajos") or {}).get("revision") or {}).get("t") or 0) > 7 * 86400:
        lista = lista + ["revision"]  # falta sitio: no se espera al mes
    borrado = _borrar_lo_aprobado(cfg, rutas)
    codigo = 0
    for nombre in lista:
        ctx, inicio = Contexto(cfg, rutas), time.time()
        estado.update(haciendo=nombre, volumenes=medir(cfg, rutas))
        escribir_json(ESTADO_LOCAL, estado)
        previo = (estado.setdefault("trabajos", {})).get(nombre) or {}
        ficha: Dict[str, Any] = {}
        try:
            ficha = {"resultado": "bien", "detalle": TRABAJOS[nombre](ctx), "fallos_seguidos": 0}
        except Exception as e:  # noqa: BLE001 · un trabajo que falla no detiene a los demás
            if isinstance(e, Desconectada) or not os.path.ismount(rutas["viva"]):
                estado["conectada"] = False
                print("usb-viva: se desconectó durante «%s»; sigue cuando vuelva" % nombre)
                break
            pausa = "próxima pasada" in str(e)
            ficha = {"resultado": "sigue" if pausa else "falló", "detalle": str(e)[:400],
                     "fallos_seguidos": 0 if pausa else int(previo.get("fallos_seguidos") or 0) + 1}
            if getattr(e, "danados", None):
                ficha["danados"] = e.danados  # type: ignore[attr-defined]
            codigo = codigo or (0 if pausa else 1)
        ficha.update(t=time.time(), segundos=round(time.time() - inicio), ultimo_bien=time.time() if ficha["resultado"] == "bien" else previo.get("ultimo_bien"))
        estado["trabajos"][nombre] = ficha
        print("%s · %s · %s · %d s · %s" % (time.strftime("%Y-%m-%d %H:%M"), nombre, ficha["resultado"], ficha["segundos"], ficha["detalle"]), flush=True)
        escribir_json(ESTADO_LOCAL, estado)
    estado.pop("haciendo", None)
    if estado["conectada"]:
        estado["volumenes"] = medir(cfg, rutas)
        if lista or borrado or not os.path.exists(INDICE_LOCAL):
            guardar_lista(rutas, estado)
    if lista:
        _con_la_cuenta(cfg, estado)
    if estado["conectada"]:
        escribir_json(os.path.join(rutas["viva"], ".starseed", "estado.json"), estado)
        escribir(os.path.join(rutas["viva"], "ESTADO.txt"), "Actualizado: %s\n\n%s\n" % (time.strftime("%Y-%m-%d %H:%M"), resumen(estado, time.time())))
    previas = estado.get("sobras") or {}
    revisada = ((estado.get("trabajos") or {}).get("revision") or {}).get("ultimo_bien")
    estado["sobras"] = dict(resumen_sobras(), revisada=revisada, avisado=previas.get("avisado") if previas.get("revisada") == revisada else False)
    avisar_revision(estado)
    avisar(estado, time.time())
    escribir_json(ESTADO_LOCAL, estado)
    return codigo


def _borrar_lo_aprobado(cfg: Dict[str, Any], rutas: Dict[str, str]) -> bool:
    """Lo que Maggasukha aprobó en la pantalla. Un fallo aquí no detiene las copias: lo aprobado espera a la próxima."""
    import usb_sobras as SO
    try:
        b = SO.aplicar(cfg, rutas["viva"], rutas["kit"], DIR_LOCAL, time.time())
    except OSError as e:
        print("usb-viva: no se pudo borrar lo aprobado (%s); se reintenta" % type(e).__name__)
        return False
    if b:
        print("usb-viva: borrados %d archivos aprobados (%.2f GB); %d se quedan porque cambiaron" % (b["n"], b["bytes"] / GB, b["quedan"]), flush=True)
    return bool(b)


def preguntar(pregunta: str) -> int:
    """El modelo ligero de la USB explica el estado. No tiene herramientas: no puede cambiar nada."""
    cfg = leer_json(CONFIG) or {}
    rutas = conectados(cfg["volumenes"])
    modelo = next((m for m in cfg["modelos"] if m.get("para_preguntar")), None)
    if "kit" not in rutas or not modelo:
        print("La USB no está conectada o no tiene modelo.")
        return 1
    motor = next((r for r in (os.path.join(rutas["kit"], "Motor-de-IA", "mac", "llama-completion"), shutil.which("llama-completion") or "", "/opt/homebrew/bin/llama-completion") if r and os.path.exists(r)), None)
    if not motor:
        print("Falta llama.cpp en esta máquina.")
        return 1
    contexto = resumen(leer_json(ESTADO_LOCAL, {}) or {}, time.time())
    texto = ("<|im_start|>system\nExplicas el estado de una memoria USB de respaldo. Responde en español, en tres frases como mucho. "
             "«bien» es hecho, «sigue» es a medias, «falló» hay que mirarlo. Los GB libres son espacio vacío, no algo por copiar. Datos:\n%s<|im_end|>\n<|im_start|>user\n%s<|im_end|>\n<|im_start|>assistant\n<think>\n\n</think>\n\n" % (contexto, pregunta))
    r = subprocess.run([motor, "-m", os.path.join(rutas["kit"], "Modelos-de-IA", modelo["archivo"]), "-p", texto, "-n", "220", "-c", "4096",
                        "--temp", "0.2", "--no-display-prompt", "-no-cnv"], capture_output=True, text=True, stdin=subprocess.DEVNULL, timeout=600)
    print("Datos comprobados:\n%s\n\nExplicación del modelo de la USB (puede equivocarse):" % contexto)
    print(r.stdout.replace("[end of text]", "").strip() or r.stderr[-400:])
    return r.returncode


def main(argv: Optional[List[str]] = None) -> int:
    args = list(sys.argv[1:] if argv is None else argv)
    accion = args[0] if args else "estado"
    if accion == "lista":  # solo rehace la lista para ver y buscar
        rutas = conectados((leer_json(CONFIG) or {})["volumenes"])
        cerrojo = tomar_turno() if len(rutas) == 2 else None
        if cerrojo is None:
            print("usb-viva: no está conectada o hay una pasada en marcha")
            return 1
        estado = leer_json(ESTADO_LOCAL, {}) or {}
        guardar_lista(rutas, estado)
        escribir_json(ESTADO_LOCAL, estado)
        return 0
    if accion == "pasada":
        return pasada()
    if accion == "ahora":
        malos = [a for a in args[1:] if a not in TRABAJOS]
        if malos or not args[1:]:
            print("Trabajos: %s" % ", ".join(ORDEN))
            return 2
        return pasada(args[1:])
    if accion == "preguntar" and args[1:]:
        return preguntar(" ".join(args[1:]))
    if accion == "sobras":
        import usb_sobras as SO
        if len(args) == 3 and not SO.decidir(DIR_LOCAL, args[2], args[1], time.time()):
            print("usb-viva: no conozco esa decisión o ese grupo ya no está en la lista")
            return 1
        print(SO.texto(DIR_LOCAL, time.time()))
        return 0
    if accion == "vincular" and len(args) == 2:
        return vincular(args[1])
    if accion == "estado":
        print(resumen(leer_json(ESTADO_LOCAL, {}) or {}, time.time()))
        return 0
    print(__doc__)
    return 2


if __name__ == "__main__":
    sys.exit(main())
