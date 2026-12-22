#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""reaplicar_cuarentena · Reaplicación segura de parches de cuarentena (REA1130Q).

Lee ~/.starseed/cuarentena/<ts>/ (parche.patch + MANIFIESTO.json) y, antes de
aplicar, comprueba que cada archivo sigue igual en HEAD que cuando se apartó.
Si un commit posterior lo cambió, NO se reaplica: se anota «sustituido por un
commit posterior <sha>» y se avisa en el canal. Nunca se aplica al revés.
"""
import fnmatch
import json
import os
import shutil
import subprocess
import sys
import time
from typing import Dict, List, Optional, Tuple


def _es_artefacto_render(ruta: str) -> bool:
    """True si la ruta coincide con el patrón de artefactos de prueba render_assets_*.tar.gz."""
    nombre = os.path.basename(ruta)
    return fnmatch.fnmatch(nombre, "render_assets_*.tar.gz")

# Raíz del repo (tres carpetas arriba de scripts/puente/)
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

# Canal común de los cuatro entornos
CANAL = os.path.join(ROOT, "starseed_memory_root", "mando", "canal.jsonl")


def _git_try(*args: str) -> Tuple[bool, str]:
    """Ejecuta git en ROOT y devuelve (ok, stdout o el error). Nunca lanza."""
    try:
        salida = subprocess.run(["git", *args], cwd=ROOT, check=True,
                                capture_output=True, text=True).stdout
        return True, salida
    except subprocess.CalledProcessError as e:
        return False, (e.stderr or e.stdout or "").strip()
    except OSError as e:
        return False, str(e)


def _blob_en_commit(ruta: str, commit: str) -> Optional[str]:
    """Blob SHA de `ruta` en `commit`; None si no existe ahí."""
    ok, salida = _git_try("rev-parse", "--verify", "--quiet", f"{commit}:{ruta}")
    return salida.strip() if ok and salida.strip() else None


def _commit_valido(ref: str) -> bool:
    """True si `ref` resuelve a un commit de este repositorio."""
    ok, _ = _git_try("rev-parse", "--verify", "--quiet", f"{ref}^{{commit}}")
    return ok


def _commit_base(manifiesto: Dict) -> Optional[str]:
    """El commit HEAD que había cuando se apartó (campo commit_head del manifiesto)."""
    texto = (manifiesto.get("commit_head") or "").strip()
    if not texto:
        return None
    sha = texto.split()[0]
    return sha if _commit_valido(sha) else None


def _leer_json(ruta: str) -> Optional[Dict]:
    """Lee un JSON; None si no existe o no es válido."""
    if not os.path.exists(ruta):
        return None
    try:
        with open(ruta, encoding="utf-8") as f:
            datos = json.load(f)
        return datos if isinstance(datos, dict) else None
    except (OSError, ValueError):
        return None


def _archivos_del_parche(texto: str) -> List[str]:
    """Rutas tocadas por el parche (cabeceras «--- a/…» y «+++ b/…»), sin duplicados."""
    vistos: List[str] = []
    for linea in texto.splitlines():
        for prefijo in ("--- a/", "+++ b/"):
            if not linea.startswith(prefijo):
                continue
            ruta = linea[len(prefijo):].strip()
            if ruta and ruta != "/dev/null" and ruta not in vistos:
                vistos.append(ruta)
    return vistos


def _leer_nuevos(carpeta: str) -> List[str]:
    """Archivos que en la cuarentena no tenían seguimiento (archivos_nuevos.txt)."""
    ruta = os.path.join(carpeta, "archivos_nuevos.txt")
    if not os.path.exists(ruta):
        return []
    with open(ruta, encoding="utf-8") as f:
        return [l.strip() for l in f.read().splitlines() if l.strip()]


def _avisar(texto: str, tipo: str = "aviso") -> None:
    """Escribe un aviso en el canal Principal; nunca falla por el canal."""
    try:
        os.makedirs(os.path.dirname(CANAL), exist_ok=True)
        fila = {
            "t": time.strftime("%Y-%m-%d %H:%M:%S"),
            "epoch": time.time(),
            "quien": "reaplicar_cuarentena",
            "tipo": tipo,
            "texto": texto,
            "tarea": "REA1130Q",
        }
        with open(CANAL, "a", encoding="utf-8") as f:
            f.write(json.dumps(fila, ensure_ascii=False) + "\n")
    except OSError:
        pass


def _commit_posterior(archivo: str, base: Optional[str]) -> str:
    """SHA del commit (después de `base`) que tocó `archivo` por última vez."""
    rango = f"{base}..HEAD" if base else "HEAD"
    ok, salida = _git_try("log", "-1", "--format=%H", rango, "--", archivo)
    return salida.strip() if ok and salida.strip() else ""


def _verificar(manifiesto: Dict, texto_parche: str,
               nuevos: List[str]) -> Tuple[List[str], List[Dict]]:
    """Compara la huella de cada archivo en HEAD con la que tenía al apartarse."""
    hashes = manifiesto.get("hashes_blob")
    hashes = hashes if isinstance(hashes, dict) else {}
    base = _commit_base(manifiesto)
    archivos = _archivos_del_parche(texto_parche)
    for ruta in nuevos:
        if ruta not in archivos:
            archivos.append(ruta)

    archivos_ok: List[str] = []
    cambiados: List[Dict] = []
    for ruta in archivos:
        if ruta in hashes:
            esperado = hashes[ruta]
        elif ruta in nuevos:
            esperado = None
        elif base:
            esperado = _blob_en_commit(ruta, base)
        else:
            cambiados.append({
                "archivo": ruta,
                "motivo": "sin_huella",
                "nota": "no se puede verificar: la cuarentena no guardó huella ni commit de origen",
            })
            continue
        actual = _blob_en_commit(ruta, "HEAD")
        if actual == esperado:
            archivos_ok.append(ruta)
            continue
        sha = _commit_posterior(ruta, base)
        cambiados.append({
            "archivo": ruta,
            "motivo": "contenido_cambiado",
            "sha_guardado": (esperado[:12] if esperado else "no existía"),
            "sha_actual": (actual[:12] if actual else "no existe"),
            "commit_posterior": sha,
            "nota": f"sustituido por un commit posterior {sha or 'desconocido'}",
        })
    return archivos_ok, cambiados


def _resultado(ok: bool, aplicado: bool, archivos_ok: List[str],
               cambiados: List[Dict], mensaje: str,
               no_aplica: bool = False, motivo_no_aplica: str = "") -> Dict:
    """Forma única del resultado de una reaplicación."""
    resultado = {
        "ok": ok,
        "aplicado": aplicado,
        "archivos_ok": archivos_ok,
        "archivos_cambiados": cambiados,
        "mensaje": mensaje,
    }
    if no_aplica:
        resultado["no_aplica"] = True
        resultado["motivo_no_aplica"] = motivo_no_aplica
    return resultado


def _copiar_nuevos(carpeta: str, nuevos: List[str], archivos_ok: List[str],
                   cambiados: List[Dict]) -> None:
    """Copia los archivos sin seguimiento que la cuarentena guardó junto al parche."""
    for ruta in nuevos:
        origen = os.path.join(carpeta, ruta)
        destino = os.path.join(ROOT, ruta)
        if not os.path.exists(origen):
            cambiados.append({"archivo": ruta, "motivo": "nuevo_sin_copia",
                              "nota": "la copia no está en la carpeta de cuarentena"})
            continue
        try:
            os.makedirs(os.path.dirname(destino) or ROOT, exist_ok=True)
            if os.path.isdir(origen):
                shutil.copytree(origen, destino, symlinks=True, dirs_exist_ok=True)
            else:
                shutil.copy2(origen, destino)
            if ruta not in archivos_ok:
                archivos_ok.append(ruta)
        except OSError as e:
            cambiados.append({"archivo": ruta, "motivo": "error_copiando", "nota": str(e)})


def reaplicar_cuarentena(carpeta: str) -> Dict:
    """Reaplica una cuarentena solo si HEAD conserva lo que se apartó.

    Nunca aplica en sentido inverso ni fuerza por encima de un commit posterior.
    """
    if not os.path.isdir(carpeta):
        return _resultado(False, False, [], [],
                          f"Carpeta de cuarentena no existe: {carpeta}")
    manifiesto = _leer_json(os.path.join(carpeta, "MANIFIESTO.json"))
    if manifiesto is None:
        return _resultado(False, False, [], [],
                          "MANIFIESTO.json no encontrado o inválido")
    parche_path = os.path.join(carpeta, "parche.patch")
    nuevos = _leer_nuevos(carpeta)
    if not os.path.exists(parche_path) and not nuevos:
        return _resultado(False, False, [], [], "parche.patch no encontrado")
    texto_parche = ""
    if os.path.exists(parche_path):
        with open(parche_path, encoding="utf-8") as f:
            texto_parche = f.read()
    if not texto_parche.strip() and not nuevos:
        return _resultado(True, False, [], [],
                          "Parche vacío y sin archivos nuevos, nada que reaplicar")

    archivos_ok, cambiados = _verificar(manifiesto, texto_parche, nuevos)

    # BLQ1220F: Detectar si todos los archivos son artefactos render_assets_*.tar.gz
    todos_los_archivos = archivos_ok + [c["archivo"] for c in cambiados]
    if todos_los_archivos and all(_es_artefacto_render(r) for r in todos_los_archivos):
        mensaje = "REAPLICAR CUARENTENA NO APLICA: todos los archivos son artefactos de prueba (render_assets_*.tar.gz)"
        _avisar(mensaje, "aviso")
        return _resultado(True, False, archivos_ok, cambiados, mensaje,
                          no_aplica=True, motivo_no_aplica="artefacto de prueba render_assets")

    # BLQ1220F: Si TODOS los archivos cambiaron por commit posterior, cerrar como no_aplica
    if cambiados and not archivos_ok:
        # Verificar que todos los cambios son "sustituido por un commit posterior"
        todos_sustituidos = all(
            c.get("motivo") == "contenido_cambiado" and "sustituido por un commit posterior" in c.get("nota", "")
            for c in cambiados
        )
        if todos_sustituidos:
            detalles = "; ".join(f"{c['archivo']}: {c['nota']}" for c in cambiados)
            mensaje = (f"REAPLICAR CUARENTENA NO APLICA: {len(cambiados)} archivo(s) "
                       f"fueron sustituidos por commits posteriores. {detalles}")
            _avisar(mensaje, "aviso")
            return _resultado(True, False, archivos_ok, cambiados, mensaje,
                              no_aplica=True, motivo_no_aplica="sustituido por un commit posterior")

    if cambiados:
        detalles = "; ".join(f"{c['archivo']}: {c['nota']}" for c in cambiados)
        mensaje = (f"REAPLICAR CUARENTENA BLOQUEADO: {len(cambiados)} archivo(s) "
                   f"cambiaron después de la cuarentena. {detalles}")
        _avisar(mensaje)
        return _resultado(True, False, archivos_ok, cambiados, mensaje)

    if texto_parche.strip():
        ok, salida = _git_try("apply", "--check", parche_path)
        if not ok:
            mensaje = f"Error comprobando parche de cuarentena: {salida}"
            _avisar(mensaje, "error")
            return _resultado(False, False, archivos_ok, cambiados, mensaje)
        # Solo en sentido directo: nunca «git apply -R».
        ok, salida = _git_try("apply", parche_path)
        if not ok:
            mensaje = f"Error aplicando parche de cuarentena: {salida}"
            _avisar(mensaje, "error")
            return _resultado(False, False, archivos_ok, cambiados, mensaje)

    _copiar_nuevos(carpeta, nuevos, archivos_ok, cambiados)
    mensaje = f"REAPLICAR CUARENTENA OK: parche aplicado ({len(archivos_ok)} archivos)"
    if cambiados:
        mensaje += f" con {len(cambiados)} archivo(s) sin copiar"
    _avisar(mensaje, "hecho")
    return _resultado(True, True, archivos_ok, cambiados, mensaje)


def main() -> None:
    if len(sys.argv) < 2:
        print("Uso: reaplicar_cuarentena.py <carpeta_cuarentena>")
        sys.exit(1)
    resultado = reaplicar_cuarentena(sys.argv[1])
    print(json.dumps(resultado, ensure_ascii=False, indent=2))
    sys.exit(0 if resultado["ok"] else 1)


if __name__ == "__main__":
    main()
