#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""reaplicar_cuarentena · Reaplicación segura de parches de cuarentena.

Lee una carpeta de cuarentena (~/.starseed/cuarentena/<ts>/) con parche.patch
y MANIFIESTO.json, comprueba que cada archivo en HEAD tiene el mismo contenido
que cuando se apartó (comparando blob SHA), y solo entonces aplica el parche.

Si algún archivo cambió después de la cuarentena, NO se reaplica: se anota
"sustituido por un commit posterior <sha>" y se avisa en el canal Principal.
"""
import json
import os
import shutil
import subprocess
import sys
import time
from typing import Dict, List, Optional, Tuple

# Raíz del repo (tres carpetas arriba de scripts/puente/)
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

# Canal común de los cuatro entornos
CANAL = os.path.join(ROOT, "starseed_memory_root", "mando", "canal.jsonl")


def _git(*args, **kwargs) -> str:
    """Ejecuta git en ROOT y devuelve stdout."""
    return subprocess.run(["git", *args], cwd=ROOT, check=True,
                          capture_output=True, text=True, **kwargs).stdout


def _git_try(*args, **kwargs) -> Tuple[bool, str]:
    """Ejecuta git y devuelve (ok, stdout/stderr)."""
    try:
        out = subprocess.run(["git", *args], cwd=ROOT, check=True,
                             capture_output=True, text=True, **kwargs).stdout
        return True, out
    except subprocess.CalledProcessError as e:
        return False, e.stderr


def _leer_manifiesto(carpeta: str) -> Optional[Dict]:
    """Lee MANIFIESTO.json de la carpeta de cuarentena."""
    ruta = os.path.join(carpeta, "MANIFIESTO.json")
    if not os.path.exists(ruta):
        return None
    try:
        with open(ruta, encoding="utf-8") as f:
            return json.load(f)
    except Exception:
        return None


def _obtener_hash_blob(ruta: str, commit: str = "HEAD") -> Optional[str]:
    """Obtiene el blob SHA de un archivo en un commit (HEAD por defecto).
    
    Devuelve None si el archivo no existe en ese commit.
    """
    ok, salida = _git_try("ls-tree", commit, "--", ruta)
    if not ok or not salida.strip():
        return None
    # Salida: "100644 blob <sha>\t<ruta>"
    partes = salida.strip().split()
    if len(partes) >= 3 and partes[1] == "blob":
        return partes[2]
    return None


def _archivo_existe_en_commit(ruta: str, commit: str) -> bool:
    """True si el archivo existe en el commit dado."""
    return _obtener_hash_blob(ruta, commit) is not None


def _escribir_en_canal(texto: str, tipo: str = "aviso", quien: str = "reaplicar_cuarentena", tarea: str = "REA1130Q") -> None:
    """Escribe un mensaje en el canal Principal."""
    try:
        os.makedirs(os.path.dirname(CANAL), exist_ok=True)
        fila = {
            "t": time.strftime("%Y-%m-%d %H:%M:%S"),
            "epoch": time.time(),
            "quien": quien,
            "tipo": tipo,
            "texto": texto,
            "tarea": tarea,
        }
        with open(CANAL, "a", encoding="utf-8") as f:
            f.write(json.dumps(fila, ensure_ascii=False) + "\n")
    except Exception:
        pass  # Nunca fallar por el canal


def reaplicar_cuarentena(carpeta_cuarentena: str, forzar: bool = False) -> Dict:
    """Reaplica un parche de cuarentena de forma segura.
    
    Args:
        carpeta_cuarentena: Ruta a la carpeta de cuarentena (ej. ~/.starseed/cuarentena/20261129-220700/)
        forzar: Si True, aplica aunque haya archivos cambiados (peligroso, solo para pruebas)
    
    Returns:
        Dict con resultado: {"ok": bool, "aplicado": bool, "archivos_ok": [], "archivos_cambiados": [], "mensaje": str}
    """
    if not os.path.isdir(carpeta_cuarentena):
        return {"ok": False, "aplicado": False, "archivos_ok": [], "archivos_cambiados": [],
                "mensaje": f"Carpeta de cuarentena no existe: {carpeta_cuarentena}"}
    
    manifiesto = _leer_manifiesto(carpeta_cuarentena)
    if not manifiesto:
        return {"ok": False, "aplicado": False, "archivos_ok": [], "archivos_cambiados": [],
                "mensaje": "MANIFIESTO.json no encontrado o inválido"}
    
    parche_path = os.path.join(carpeta_cuarentena, "parche.patch")
    if not os.path.exists(parche_path):
        return {"ok": False, "aplicado": False, "archivos_ok": [], "archivos_cambiados": [],
                "mensaje": "parche.patch no encontrado"}
    
    # Leer el parche para saber qué archivos toca
    with open(parche_path, encoding="utf-8") as f:
        contenido_parche = f.read()
    
    # Leer archivos nuevos (untracked en la cuarentena)
    archivos_nuevos_path = os.path.join(carpeta_cuarentena, "archivos_nuevos.txt")
    archivos_nuevos = []
    if os.path.exists(archivos_nuevos_path):
        with open(archivos_nuevos_path, encoding="utf-8") as f:
            archivos_nuevos = [linea.strip() for linea in f.read().splitlines() if linea.strip()]
    
    if not contenido_parche.strip() and not archivos_nuevos:
        return {"ok": True, "aplicado": False, "archivos_ok": [], "archivos_cambiados": [],
                "mensaje": "Parche vacío y sin archivos nuevos, nada que reaplicar"}
    
    # Extraer archivos del parche (líneas +++ b/archivo)
    import re
    archivos_en_parche = []
    for linea in contenido_parche.splitlines():
        if linea.startswith("+++ b/"):
            archivo = linea[6:]  # quitar "+++ b/"
            if archivo != "/dev/null":  # archivo nuevo en el parche (eliminado y recreado)
                archivos_en_parche.append(archivo)
    
    # Commit HEAD en el momento de la cuarentena
    commit_cuarentena = manifiesto.get("commit_head", "").split()[0] if manifiesto.get("commit_head") else "HEAD"
    
    # Hashes guardados en el manifiesto (nuevo campo: hashes_blob)
    hashes_guardados = manifiesto.get("hashes_blob", {})
    
    # Si no hay hashes guardados (cuarentena antigua), intentar recuperarlos del commit de la cuarentena
    if not hashes_guardados:
        hashes_guardados = {}
        for archivo in archivos_en_parche:
            hash_blob = _obtener_hash_blob(archivo, commit_cuarentena)
            if hash_blob:
                hashes_guardados[archivo] = hash_blob
    
    # Comprobar cada archivo del parche: hash actual en HEAD vs hash guardado
    archivos_ok = []
    archivos_cambiados = []
    
    for archivo in archivos_en_parche:
        hash_guardado = hashes_guardados.get(archivo)
        if hash_guardado is None:
            # Archivo nuevo en el parche (no existía en la cuarentena)
            # Verificar que no existe en HEAD actual
            if _archivo_existe_en_commit(archivo, "HEAD"):
                archivos_cambiados.append({
                    "archivo": archivo,
                    "motivo": "archivo_nuevo_en_parche_pero_existe_en_head",
                    "sha_actual": _obtener_hash_blob(archivo, "HEAD")
                })
            else:
                archivos_ok.append(archivo)
            continue
        
        hash_actual = _obtener_hash_blob(archivo, "HEAD")
        if hash_actual == hash_guardado:
            archivos_ok.append(archivo)
        else:
            # El archivo cambió después de la cuarentena
            # Buscar el commit que lo cambió
            sha_info = "desconocido"
            if hash_actual:
                ok, log = _git_try("log", "--oneline", "-1", "--", archivo)
                if ok and log.strip():
                    sha_info = log.strip().split()[0]
            archivos_cambiados.append({
                "archivo": archivo,
                "motivo": "contenido_cambiado",
                "sha_guardado": hash_guardado[:12],
                "sha_actual": hash_actual[:12] if hash_actual else "eliminado",
                "commit_posterior": sha_info
            })
    
    # Si hay archivos cambiados y no se fuerza, no aplicar
    if archivos_cambiados and not forzar:
        detalles = []
        for ac in archivos_cambiados:
            if ac["motivo"] == "contenido_cambiado":
                detalles.append(f"{ac['archivo']}: sustituido por commit posterior {ac['commit_posterior']}")
            else:
                detalles.append(f"{ac['archivo']}: {ac['motivo']}")
        
        mensaje = f"REAPLICAR CUARENTENA BLOQUEADO: {len(archivos_cambiados)} archivo(s) cambiaron después de la cuarentena. " + "; ".join(detalles)
        _escribir_en_canal(mensaje, tipo="aviso")
        
        return {
            "ok": True,
            "aplicado": False,
            "archivos_ok": archivos_ok,
            "archivos_cambiados": archivos_cambiados,
            "mensaje": mensaje
        }
    
    # Aplicar el parche
    ok, salida = _git_try("apply", "--whitespace=nowarn", parche_path)
    if not ok:
        # Intentar con --3way para merges automáticos
        ok, salida = _git_try("apply", "--3way", "--whitespace=nowarn", parche_path)
    
    if not ok:
        mensaje = f"Error aplicando parche de cuarentena: {salida}"
        _escribir_en_canal(mensaje, tipo="error")
        return {"ok": False, "aplicado": False, "archivos_ok": [], "archivos_cambiados": archivos_cambiados,
                "mensaje": mensaje}
    
    # Copiar archivos nuevos (untracked en la cuarentena)
    for archivo in archivos_nuevos:
        origen = os.path.join(carpeta_cuarentena, archivo)
        destino = os.path.join(ROOT, archivo)
        if os.path.exists(origen):
            os.makedirs(os.path.dirname(destino), exist_ok=True)
            try:
                if os.path.isdir(origen):
                    shutil.copytree(origen, destino, symlinks=True, dirs_exist_ok=True)
                else:
                    shutil.copy2(origen, destino)
                archivos_ok.append(archivo)
            except OSError as e:
                archivos_cambiados.append({
                    "archivo": archivo,
                    "motivo": f"error_copiando_nuevo: {e}"
                })
        else:
            archivos_cambiados.append({
                "archivo": archivo,
                "motivo": "archivo_nuevo_no_en_cuarentena"
            })
    
    mensaje = f"REAPLICAR CUARENTENA OK: parche aplicado ({len(archivos_ok)} archivos)"
    if archivos_cambiados:
        mensaje += f" (forzado: {len(archivos_cambiados)} archivos con cambios posteriores)"
    _escribir_en_canal(mensaje, tipo="hecho")
    
    return {"ok": True, "aplicado": True, "archivos_ok": archivos_ok, "archivos_cambiados": archivos_cambiados,
            "mensaje": mensaje}


def main():
    if len(sys.argv) < 2:
        print("Uso: reaplicar_cuarentena.py <carpeta_cuarentena> [--forzar]")
        print("Ejemplo: reaplicar_cuarentena.py ~/.starseed/cuarentena/20261129-220700/")
        sys.exit(1)
    
    carpeta = sys.argv[1]
    forzar = "--forzar" in sys.argv
    
    resultado = reaplicar_cuarentena(carpeta, forzar=forzar)
    print(json.dumps(resultado, ensure_ascii=False, indent=2))
    sys.exit(0 if resultado["ok"] else 1)


if __name__ == "__main__":
    main()