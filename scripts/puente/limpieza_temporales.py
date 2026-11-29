# -*- coding: utf-8 -*-
"""Limpieza segura de las dos fugas propias en la carpeta temporal del usuario (MNT1128A, 29-11).

QUÉ FUGA Y QUIÉN LA CREA
· `go-build*` (2,4 GB el 28-11): el MCP `gke-oss` de Antigravity compila con
  `go run github.com/GoogleCloudPlatform/gke-mcp@latest` en CADA llamada; si la llamada se corta,
  el árbol de compilación se queda. No lo lanza el enjambre: es un servidor MCP de la sesión de
  Antigravity (`~/.gemini/antigravity/mcp_config.json`). La cura es quitarlo o usar una carpeta
  propia (ver `MCP_CONFIG_MINIMA.md`). Los `genkit mcp` huérfanos salen de la misma config
  (`npx` bajo `/tmp/npm-cache-*`); aquí no se mata ningún proceso ajeno.
· `<21 caracteres>/web/<hash>` (~37 MB): la salida de un `next build` cuyo build id acabó dentro
  de `os.tmpdir()`, una por publicación desde el 26-11. El enjambre compila en `.next-build`
  dentro del repo; esto es de un paso de publicación o de sus pruebas que no limpia.

Esta limpieza la usa la GUARDIA DE DISCO: borra SOLO esos dos patrones exactos, SOLO dentro de
`tempfile.gettempdir()`, SOLO lo que lleve más de `TEMP_EDAD_H` sin tocarse y NUNCA lo que un
proceso vivo tenga abierto o en su línea de órdenes. Ante cualquier duda, no borra.
"""
from __future__ import annotations

import json
import os
import shutil
import subprocess
import tempfile
import time

TEMP_EDAD_H = 6.0
NEXT_ID_LEN = 21
#: prefijos de otras cosas legítimas que viven en la carpeta temporal: jamás se tocan
NOMBRES_VETADOS = ("starseed", "hermes", "potenciar", "recogida", "captura", "cloudroom",
                   "cola-nube", "enj-a1", "opencode", "npm-cache", "npm-", "cruce-web",
                   "aprobador", "direccion-relevo", "genesis", "nube-", "sanador")


def tipo_temporal(nombre: str) -> str | None:
    """PURA. «go-build» | «next» | None. Solo nombres con la forma exacta de las dos fugas."""
    if nombre.startswith("go-build"):
        return "go-build"
    if (len(nombre) == NEXT_ID_LEN and nombre.isascii()
            and all(c.isalnum() or c in "-_" for c in nombre)
            and not any(v in nombre for v in NOMBRES_VETADOS)):
        return "next"
    return None


def elegir(candidatos, ahora: float, edad_h: float = TEMP_EDAD_H) -> list:
    """PURA. [(nombre, tipo, mtime, vivo)] → [nombre] que se pueden borrar.

    Las tres condiciones a la vez: patrón exacto (`tipo` no nulo), antigüedad (`mtime` ≤ ahora −
    `edad_h`) y ningún proceso vivo. Lo que no se puede fechar (`mtime` None) se queda."""
    limite = ahora - edad_h * 3600.0
    return sorted(n for n, tipo, mt, vivo in candidatos
                  if tipo and not vivo and mt is not None and mt <= limite)


def es_candidato(ruta: str) -> str | None:
    """Tipo si la entrada tiene la forma EXACTA de una fuga; nunca otra carpeta ni un archivo.
    Un id de 21 caracteres solo cuenta si dentro hay una carpeta `web/` (salida de Next)."""
    nombre = os.path.basename(ruta.rstrip(os.sep))
    tipo = tipo_temporal(nombre)
    if tipo is None or not os.path.isdir(ruta) or os.path.islink(ruta):
        return None
    if tipo == "next" and not os.path.isdir(os.path.join(ruta, "web")):
        return None
    return tipo


def en_uso(ruta: str, correr=subprocess.run) -> bool:
    """¿Un proceso vivo la tiene abierta o la nombra? Ante cualquier duda, True (no se borra).

    Se mira con `ps` (línea de órdenes) y `lsof +D` (archivos abiertos). Nada de `pgrep -f`:
    en macOS imprime el entorno y aquí no hace falta."""
    try:
        r = correr(["ps", "axww", "-o", "command="], capture_output=True, text=True, timeout=15)
        if r.returncode != 0:
            return True
        if ruta in (r.stdout or ""):
            return True
    except Exception:
        return True
    try:
        r = correr(["lsof", "-nP", "-F", "n", "+D", ruta], capture_output=True, text=True, timeout=20)
        if r.returncode == 0 and (r.stdout or "").strip():
            return True
    except Exception:
        return True
    return False


def recoger(base: str, usar=en_uso) -> list:
    """Mira SOLO dentro de `base` y devuelve [(nombre, tipo, mtime, vivo)] de las formas exactas."""
    salida = []
    try:
        nombres = sorted(os.listdir(base))
    except OSError:
        return salida
    for nombre in nombres:
        ruta = os.path.join(base, nombre)
        tipo = es_candidato(ruta)
        if not tipo:
            continue
        try:
            mt = os.path.getmtime(ruta)
        except OSError:
            mt = None
        salida.append((nombre, tipo, mt, usar(ruta)))
    return salida


def _como_persona(n: int) -> str:
    return "%.1f GB" % (n / 1024 ** 3) if n >= 1024 ** 3 else "%.0f MB" % (n / 1024 ** 2)


def _ruta_estado(ruta_estado: str | None = None) -> str:
    if ruta_estado:
        return ruta_estado
    base = os.environ.get("STARSEED_DISCO_DIR") or os.path.expanduser("~/.starseed")
    return os.environ.get("STARSEED_DISCO_ESTADO") or os.path.join(base, "disco-enjambre.json")


def _anotar(res: dict, ruta_estado: str | None = None) -> None:
    """Deja escrito cuánto se liberó en el estado que lee Genesis. Nunca lanza."""
    ruta = _ruta_estado(ruta_estado)
    try:
        previo = {}
        try:
            with open(ruta, encoding="utf-8") as f:
                previo = json.load(f)
            if not isinstance(previo, dict):
                previo = {}
        except Exception:
            previo = {}
        previo["limpieza_temporales"] = {
            "cuando": time.strftime("%Y-%m-%d %H:%M:%S", time.localtime()),
            "borrados": res["borrados"], "liberado_bytes": res["liberado_bytes"],
        }
        os.makedirs(os.path.dirname(ruta), exist_ok=True)
        tmp = "%s.%d.tmp" % (ruta, os.getpid())
        with open(tmp, "w", encoding="utf-8") as f:
            json.dump(previo, f, ensure_ascii=False, indent=1)
        os.replace(tmp, ruta)
    except Exception:
        pass


def limpiar(base: str | None = None, ahora: float | None = None, edad_h: float = TEMP_EDAD_H,
            usar=en_uso, avisar=None, ruta_estado: str | None = None,
            borrar=shutil.rmtree) -> dict:
    """Borra los temporales de las dos fugas que cumplen las tres condiciones. Nunca lanza.

    → {"base", "borrados": [nombre], "liberado_bytes", "candidatos", "respetados"}. Si borró algo,
    lo anota en `disco-enjambre.json` (`limpieza_temporales`) y avisa por el canal que le pasen."""
    base = base or tempfile.gettempdir()
    ahora = time.time() if ahora is None else ahora
    try:
        antes = shutil.disk_usage(base).free
    except OSError:
        antes = 0
    cands = recoger(base, usar)
    elegidos = elegir(cands, ahora, edad_h)
    borrados = []
    for nombre in elegidos:
        try:
            borrar(os.path.join(base, nombre))
            borrados.append(nombre)
        except OSError:
            continue
    try:
        despues = shutil.disk_usage(base).free
    except OSError:
        despues = antes
    res = {"base": base, "borrados": borrados, "liberado_bytes": max(0, despues - antes),
           "candidatos": len(cands), "respetados": len(cands) - len(borrados)}
    if borrados:
        _anotar(res, ruta_estado)
        if avisar:
            try:
                tipos = sorted({t for n, t, _m, _v in cands if n in borrados})
                avisar("guardia de disco: limpié %d temporales propios (%s) y liberé %s"
                       % (len(borrados), ", ".join(tipos), _como_persona(res["liberado_bytes"])))
            except Exception:
                pass
    return res
