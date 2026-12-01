#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""reaplicar_cuarentena · Reaplicar sin deshacer commits posteriores (REA1130Q).

El 29-11 se apartó a cuarentena `starseed_memory_root/pruebas/aparatos-1128.json`
con la neurona de Maggaphone a null. El 29-11 a las 22:07 un commit puso el id.
El 30-11 la tarea REAPLICAR copió la copia vieja y volvió a dejar la neurona a
null. Por eso, antes de reaplicar cada archivo se compara su contenido en HEAD
con la huella que se guardó al apartarlo: si un commit posterior lo cambió, NO
se reaplica; se anota «sustituido por un commit posterior <sha>» y se avisa en
el canal. Nunca se aplica en sentido inverso (HEAD nunca se sobrescribe a ciegas).

Uso: python3 scripts/puente/reaplicar_cuarentena.py <carpeta-cuarentena> [--raiz R]
"""
import hashlib
import json
import os
import shutil
import subprocess
import sys
import time
from typing import Optional

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))


def huella(contenido: bytes) -> str:
    """Huella SHA-256 del contenido de un archivo."""
    return hashlib.sha256(contenido).hexdigest()


def contenido_en_ref(raiz: str, ref: str, ruta: str):
    """Bytes del archivo `ruta` en la referencia git `ref`, o None si no existe."""
    try:
        salida = subprocess.run(["git", "show", "%s:%s" % (ref, ruta)], cwd=raiz,
                                capture_output=True)
    except OSError:
        return None
    return salida.stdout if salida.returncode == 0 else None


def huella_en_head(raiz: str, ruta: str):
    """Huella del contenido de `ruta` en HEAD (None si no está versionado)."""
    contenido = contenido_en_ref(raiz, "HEAD", ruta)
    return None if contenido is None else huella(contenido)


def sha_ultimo_commit(raiz: str, ruta: str) -> str:
    """SHA corto del último commit que tocó `ruta` (para el aviso)."""
    try:
        salida = subprocess.run(["git", "log", "-1", "--format=%h", "--", ruta],
                                cwd=raiz, capture_output=True, text=True)
    except OSError:
        return "?"
    return salida.stdout.strip() or "?"


def leer_manifiesto(carpeta: str) -> dict:
    """Lee MANIFIESTO.json de la carpeta de cuarentena."""
    with open(os.path.join(carpeta, "MANIFIESTO.json"), encoding="utf-8") as f:
        return json.load(f)


def _canal_por_defecto(raiz: str) -> str:
    return os.path.join(raiz, "starseed_memory_root", "mando", "canal.jsonl")


def _avisar(canal: str, texto: str, carpeta: str) -> None:
    """Añade un aviso al canal común (nunca falla por el canal)."""
    try:
        os.makedirs(os.path.dirname(canal), exist_ok=True)
        fila = {
            "t": time.strftime("%Y-%m-%d %H:%M:%S"),
            "epoch": time.time(),
            "quien": "reaplicar_cuarentena",
            "tipo": "aviso",
            "texto": texto,
            "tarea": "REA1130Q",
            "cuarentena": carpeta,
        }
        with open(canal, "a", encoding="utf-8") as f:
            f.write(json.dumps(fila, ensure_ascii=False) + "\n")
    except Exception:
        pass


def _huella_esperada(entrada: dict, manifiesto: dict, raiz: str):
    """(huella, verificable) del contenido que tenía el archivo al apartarlo."""
    if "huella_head" in entrada:
        return entrada["huella_head"], True
    # Cuarentenas anteriores a REA1130Q: se deduce del commit_head del manifiesto.
    commit = (manifiesto.get("commit_head") or "").strip().split(" ")[0]
    if len(commit) >= 7 and all(c in "0123456789abcdef" for c in commit.lower()):
        contenido = contenido_en_ref(raiz, commit, entrada.get("ruta", ""))
        return (None if contenido is None else huella(contenido)), True
    return None, False


def decidir(entrada: dict, manifiesto: dict, raiz: str) -> dict:
    """¿Se puede reaplicar este archivo sin deshacer un commit posterior? Solo lee git."""
    ruta = entrada.get("ruta", "")
    esperada, verificable = _huella_esperada(entrada, manifiesto, raiz)
    if not verificable:
        return {"ruta": ruta, "estado": "sin_huella"}
    if huella_en_head(raiz, ruta) != esperada:
        sha = sha_ultimo_commit(raiz, ruta)
        return {"ruta": ruta, "estado": "sustituido", "sha": sha,
                "nota": "sustituido por un commit posterior %s" % sha}
    return {"ruta": ruta, "estado": "reaplicable"}


def reaplicar(carpeta: str, raiz: Optional[str] = None,
              canal: Optional[str] = None) -> dict:
    """Reaplica los archivos de una cuarentena solo si HEAD no cambió desde entonces."""
    manifiesto = leer_manifiesto(carpeta)
    raiz = raiz or manifiesto.get("raiz_repo") or ROOT
    canal = canal or _canal_por_defecto(raiz)
    reaplicados, sustituidos, omitidos = [], [], []
    for entrada in manifiesto.get("archivos", []):
        ruta = entrada.get("ruta", "")
        if not ruta:
            continue
        decision = decidir(entrada, manifiesto, raiz)
        if decision["estado"] == "sustituido":
            sustituidos.append(decision)
            _avisar(canal, "cuarentena %s: %s no se reaplica, sustituido por un commit "
                    "posterior %s" % (carpeta, ruta, decision["sha"]), carpeta)
            continue
        if decision["estado"] != "reaplicable":
            omitidos.append(decision)
            _avisar(canal, "cuarentena %s: %s no se reaplica, sin huella verificable "
                    "(cuarentena anterior)" % (carpeta, ruta), carpeta)
            continue
        origen = os.path.join(carpeta, ruta)
        if not os.path.exists(origen) or os.path.isdir(origen):
            omitidos.append({"ruta": ruta, "estado": "sin_copia"})
            continue
        destino = os.path.join(raiz, ruta)
        os.makedirs(os.path.dirname(destino) or raiz, exist_ok=True)
        shutil.copy2(origen, destino)
        reaplicados.append(ruta)
    resultado = {"reaplicados": reaplicados, "sustituidos": sustituidos, "omitidos": omitidos}
    # Deja constancia en la propia cuarentena de qué se reaplicó y qué no.
    try:
        with open(os.path.join(carpeta, "REAPLICACION.json"), "w", encoding="utf-8") as f:
            json.dump(resultado, f, ensure_ascii=False, indent=2)
    except OSError:
        pass
    return resultado


def main(argv=None) -> int:
    """CLI: `reaplicar_cuarentena.py <carpeta> [--raiz R] [--canal C]`."""
    argv = list(sys.argv[1:] if argv is None else argv)
    if not argv:
        print("uso: reaplicar_cuarentena.py <carpeta-cuarentena> [--raiz R] [--canal C]")
        return 2
    carpeta = argv.pop(0)
    raiz = canal = None
    while argv:
        clave = argv.pop(0)
        valor = argv.pop(0) if argv else ""
        if clave == "--raiz":
            raiz = valor
        elif clave == "--canal":
            canal = valor
    resultado = reaplicar(carpeta, raiz=raiz, canal=canal)
    print("reaplicados: %s" % (", ".join(resultado["reaplicados"]) or "ninguno"))
    for d in resultado["sustituidos"]:
        print("sustituido por un commit posterior %s: %s" % (d["sha"], d["ruta"]))
    for d in resultado["omitidos"]:
        print("omitido (%s): %s" % (d["estado"], d["ruta"]))
    return 0


if __name__ == "__main__":
    sys.exit(main())
