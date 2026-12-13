#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Registro único de versiones por capa (contrato-capas §4): `starseed_memory_root/mando/versiones-capas.jsonl`.

Una línea JSON por hecho, solo se añade, con cerrojo. Es estado de ejecución: no va a git. Aquí también vive la
petición `compilar` que la autopublicación deja en la lista (la misma cola que `director_pruebas.py pedir`)."""
import fcntl
import json
import os
import secrets
import subprocess
import sys
import time

DIRECTORIO = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, DIRECTORIO)

RAIZ = os.environ.get("STARSEED_ROOT") or os.path.dirname(os.path.dirname(DIRECTORIO))
RUTA_RELATIVA = "starseed_memory_root/mando/versiones-capas.jsonl"
CAPAS = ("datos", "interfaz", "sw", "servicios", "modelos", "nativa")
ESTADOS = ("aplicada", "en-lista", "esperando-aprobacion", "aprobada", "compilando", "publicada", "rechazada",
           "fallida")
CANALES = ("principal", "general", "audiovisual", "contactos")
MAX_CAMBIOS = 12
PETICIONES = "pruebas-peticiones"


def ruta_por_defecto(raiz=None):
    return os.path.join(raiz or RAIZ, *RUTA_RELATIVA.split("/"))


def _ahora_iso(ahora=None):
    return time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime(time.time() if ahora is None else ahora))


def fila(capa, medio, sha, **campos):
    """Una fila del registro, validada. Lanza ValueError si la capa, el estado o el canal no existen."""
    if capa not in CAPAS:
        raise ValueError("capa no válida: %r" % (capa,))
    estado = campos.pop("estado", "aplicada")
    if estado not in ESTADOS:
        raise ValueError("estado no válido: %r" % (estado,))
    canal = campos.pop("canal", "general")
    if canal not in CANALES:
        raise ValueError("canal no válido: %r" % (canal,))
    cambios = [str(c)[:200] for c in (campos.pop("cambios", None) or [])][:MAX_CAMBIOS]
    f = {
        "t": campos.pop("t", None) or _ahora_iso(),
        "capa": capa, "medio": str(medio or ""), "sha": str(sha or ""),
        "desde_sha": campos.pop("desde_sha", None), "n_commits": campos.pop("n_commits", None),
        "resumen": str(campos.pop("resumen", "") or "")[:300],
        "cambios": cambios, "estado": estado, "canal": canal,
        "tareas": [str(x) for x in (campos.pop("tareas", None) or [])][:40],
        "quien": str(campos.pop("quien", "autopublicacion") or "autopublicacion"),
    }
    f.update(campos)
    return f


def asegurar_ignorado(ruta=None, raiz=None):
    """Si git NO ignora el registro (es estado de ejecución), añade la línea mínima a `.gitignore`.
    Devuelve True si ya estaba ignorado o se arregló; nunca lanza."""
    raiz = raiz or RAIZ
    try:
        rel = os.path.relpath(ruta or ruta_por_defecto(raiz), raiz)
        r = subprocess.run(["git", "check-ignore", "-q", rel], cwd=raiz, capture_output=True, timeout=30)
        if r.returncode == 0:
            return True
        if r.returncode != 1:
            return False  # no es un repo o git falló: no se toca nada
        gi = os.path.join(raiz, ".gitignore")
        previo = ""
        if os.path.exists(gi):
            with open(gi, encoding="utf-8") as f:
                previo = f.read()
        if rel in previo.splitlines():
            return True
        with open(gi, "a", encoding="utf-8") as f:
            f.write(("" if not previo or previo.endswith("\n") else "\n") + rel + "\n")
        return True
    except Exception:  # noqa: BLE001
        return False


def registrar(filas, ruta=None):
    """Añade las filas (una línea JSON cada una) con cerrojo `flock` y una sola escritura. Devuelve cuántas."""
    filas = [f for f in (filas or []) if isinstance(f, dict)]
    if not filas:
        return 0
    por_defecto = ruta is None
    ruta = ruta or ruta_por_defecto()
    os.makedirs(os.path.dirname(ruta), exist_ok=True)
    if por_defecto:
        asegurar_ignorado(ruta)
    datos = "".join(json.dumps(f, ensure_ascii=False, separators=(",", ":")) + "\n" for f in filas).encode("utf-8")
    fd = os.open(ruta, os.O_WRONLY | os.O_APPEND | os.O_CREAT, 0o644)
    try:
        fcntl.flock(fd, fcntl.LOCK_EX)
        try:
            os.write(fd, datos)
            os.fsync(fd)
        finally:
            fcntl.flock(fd, fcntl.LOCK_UN)
    finally:
        os.close(fd)
    return len(filas)


def leer(limite=200, ruta=None):
    """Las últimas `limite` filas válidas, de la más antigua a la más reciente. Las líneas rotas se saltan."""
    ruta = ruta or ruta_por_defecto()
    salida = []
    try:
        with open(ruta, encoding="utf-8", errors="replace") as f:
            for linea in f:
                linea = linea.strip()
                if not linea:
                    continue
                try:
                    d = json.loads(linea)
                except ValueError:
                    continue
                if isinstance(d, dict):
                    salida.append(d)
    except OSError:
        return []
    return salida[-limite:] if limite else salida


def pedir_compilacion(carpeta_base, sha, cambios, importante=False, ahora=None, quien="director-produccion"):
    """Deja una petición `compilar` en la cola de `director_pruebas` (misma carpeta y forma que `pedir`), con los
    campos extra del contrato: origen, cambios, importante. NUNCA lleva `aprobada_por_dueno`: la aprueba
    Maggasukha. Devuelve el id de la petición."""
    import director_pruebas_logica as D
    ahora = time.time() if ahora is None else ahora
    pid = "pet-%d-%s" % (int(ahora), secrets.token_hex(2))
    crudo = {"formato": 1, "id": pid, "accion": "compilar", "quien": quien, "t": D.a_iso(ahora), "sha": sha}
    pet, motivo = D.validar_peticion(crudo, None, ahora)
    if pet is None:
        raise ValueError(motivo)
    pet = dict(pet)
    pet["origen"] = "autopublicacion"
    pet["cambios"] = [str(c)[:200] for c in (cambios or [])][:MAX_CAMBIOS]
    pet["importante"] = bool(importante)
    pet.pop("aprobada_por_dueno", None)
    ruta = os.path.join(carpeta_base, PETICIONES, pid + ".json")
    os.makedirs(os.path.dirname(ruta), exist_ok=True)
    tmp = ruta + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(pet, f, ensure_ascii=False, indent=2)
        f.write("\n")
    os.replace(tmp, ruta)
    return pid
