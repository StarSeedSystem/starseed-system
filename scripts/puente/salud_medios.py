#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Director de salud de los medios: reanima el A1 y libera su disco (SUP1217Z1).

Lógica pura + capa fina de ssh/subprocess inyectable.
Se ejecuta desde la agenda de directores cada 5 min.
"""
from __future__ import annotations

import json
import time
from typing import Any, Callable

# Umbrales
LATIDO_MAX_SEG = 10 * 60          # 10 min
DISCO_MIN_GB = 3.0                # 3 GB libres
HOST_A1 = "starseed-a1"
SERVICIO_MEDIO = "starseed-medio"


# ── Lógica pura ────────────────────────────────────────────────────────────────

def _latido_es_viejo(latido: float, ahora: float) -> bool:
    """True si el latido tiene más de LATIDO_MAX_SEG."""
    return (ahora - latido) > LATIDO_MAX_SEG


def _disco_es_bajo(libre_gb: float) -> bool:
    """True si hay menos de DISCO_MIN_GB libres."""
    return libre_gb < DISCO_MIN_GB


def _hilo_esta_activo(hilo: dict[str, Any]) -> bool:
    """True si el hilo está en estado activo (running/working/busy/queued/starting/pending/in_progress/active)."""
    status = str(hilo.get("status") or "").strip().lower()
    return status in (
        "running", "working", "busy", "queued", "starting",
        "pending", "in_progress", "active"
    )


def _worktree_id_desde_hilo(hilo: dict[str, Any]) -> str:
    """Extrae el id del worktree (empieza por el id del hilo)."""
    return str(hilo.get("id") or "")


# ── Capa de E/S inyectable ─────────────────────────────────────────────────────

def _ssh(host: str, cmd: str, ssh_run: Callable[[str, str], Any]) -> Any:
    """Ejecuta comando SSH en el host dado."""
    return ssh_run(host, cmd)


def _room_cli(args: list[str], room_cli_run: Callable[[list[str]], Any]) -> Any:
    """Ejecuta room-cli con los argumentos dados."""
    return room_cli_run(args)


# ── Comprobaciones principales ────────────────────────────────────────────────

def comprobar_latido_nodo(
    estado: dict[str, Any],
    *,
    ssh_run: Callable[[str, str], Any],
    ahora: float | None = None,
) -> dict[str, Any]:
    """Comprueba el latido del nodo A1 y reinicia el servicio si hace falta.

    Devuelve dict con: reiniciado (bool), journal (list[str]), motivo (str).
    """
    ahora = ahora or time.time()
    latido = estado.get("latido", 0)
    
    resultado = {"reiniciado": False, "journal": [], "motivo": ""}
    
    if not latido or not _latido_es_viejo(latido, ahora):
        resultado["motivo"] = "latido reciente"
        return resultado
    
    # Latido viejo: comprobar servicio
    cmd_status = f"systemctl is-active {SERVICIO_MEDIO}"
    proc = _ssh(HOST_A1, cmd_status, ssh_run)
    activo = (proc.returncode == 0 and (proc.stdout or "").strip() == "active")
    
    # Leer journal (últimas 5 líneas)
    cmd_journal = f"journalctl -u {SERVICIO_MEDIO} -n 5 --no-pager"
    proc_j = _ssh(HOST_A1, cmd_journal, ssh_run)
    journal_lines = (proc_j.stdout or "").strip().splitlines() if proc_j.returncode == 0 else []
    resultado["journal"] = journal_lines[-5:]
    
    if not activo:
        # Reiniciar servicio
        cmd_restart = f"sudo -n systemctl restart {SERVICIO_MEDIO}"
        proc_r = _ssh(HOST_A1, cmd_restart, ssh_run)
        if proc_r.returncode == 0:
            resultado["reiniciado"] = True
            resultado["motivo"] = "servicio inactivo → reiniciado"
        else:
            resultado["motivo"] = f"fallo al reiniciar: {proc_r.stderr or 'desconocido'}"
    else:
        resultado["motivo"] = "servicio activo, solo journal"
    
    return resultado


def limpiar_disco_a1(
    estado: dict[str, Any],
    *,
    ssh_run: Callable[[str, str], Any],
    room_cli_run: Callable[[list[str]], Any],
) -> dict[str, Any]:
    """Limpia disco del A1 si está por debajo de 3 GB.

    Solo borra cosas que se rehacen solas:
    - npm cache (npm cache clean --force)
    - node_modules dentro de worktrees de Cloudroom de hilos INACTIVOS

    Devuelve dict con: npm_cache_limpiado (bool), worktrees_limpiados (list[str]).
    """
    libre_gb = float(estado.get("disco_libre_gb", 100))
    
    resultado = {"npm_cache_limpiado": False, "worktrees_limpiados": []}
    
    if not _disco_es_bajo(libre_gb):
        return resultado
    
    # 1. Limpiar caché de npm
    cmd_npm = "npm cache clean --force"
    proc_npm = _ssh(HOST_A1, cmd_npm, ssh_run)
    if proc_npm.returncode == 0:
        resultado["npm_cache_limpiado"] = True
    
    # 2. Listar hilos de Cloudroom
    proc_list = _room_cli(["thread", "list", "--json"], room_cli_run)
    hilos = []
    if proc_list.returncode == 0:
        try:
            data = json.loads(proc_list.stdout or "{}")
            hilos = data.get("threads") or data.get("data") or []
        except (json.JSONDecodeError, AttributeError):
            hilos = []
    
    # 3. Para cada hilo INACTIVO, borrar node_modules de su worktree
    for hilo in hilos:
        if not isinstance(hilo, dict):
            continue
        if _hilo_esta_activo(hilo):
            continue  # No tocar worktrees de hilos activos
        
        worktree_id = _worktree_id_desde_hilo(hilo)
        if not worktree_id:
            continue
        
        # Verificar estado del hilo con room-cli thread show
        proc_show = _room_cli(["thread", "show", worktree_id, "--json"], room_cli_run)
        hilo_detalle = {}
        if proc_show.returncode == 0:
            try:
                hilo_detalle = json.loads(proc_show.stdout or "{}")
            except json.JSONDecodeError:
                pass
        
        # Doble verificación: si el hilo detalle dice que está activo, saltar
        if _hilo_esta_activo(hilo_detalle):
            continue
        
        # Borrar node_modules del worktree (la ruta empieza por el id del hilo)
        # Usamos find para localizar y borrar solo node_modules dentro de ese worktree
        cmd_rm = f"find /home/starseed/worktrees -maxdepth 3 -name 'node_modules' -path '*/{worktree_id}/*' -type d -exec rm -rf {{}} + 2>/dev/null || true"
        proc_rm = _ssh(HOST_A1, cmd_rm, ssh_run)
        if proc_rm.returncode == 0:
            resultado["worktrees_limpiados"].append(worktree_id)
    
    return resultado


def publicar_chat_director(
    acciones: dict[str, Any],
    *,
    publicar: Callable[[str, str | None, str | None], None],
) -> None:
    """Publica resumen de acciones en el Chat Director.

    Solo publica si hubo alguna acción real.
    """
    latido = acciones.get("latido", {})
    disco = acciones.get("disco", {})
    
    hay_acciones = (
        latido.get("reiniciado") or
        latido.get("journal") or
        disco.get("npm_cache_limpiado") or
        disco.get("worktrees_limpiados")
    )
    
    if not hay_acciones:
        return
    
    lineas = ["🩺 **Director de salud de medios**"]
    
    if latido.get("reiniciado"):
        lineas.append(f"• A1: servicio `{SERVICIO_MEDIO}` reiniciado (latido > 10 min)")
    elif latido.get("journal"):
        lineas.append(f"• A1: latido > 10 min, servicio activo · journal: {len(latido['journal'])} líneas")
    
    if disco.get("npm_cache_limpiado"):
        lineas.append("• A1: `npm cache clean --force` ejecutado")
    
    wt = disco.get("worktrees_limpiados") or []
    if wt:
        lineas.append(f"• A1: `node_modules` borrados en {len(wt)} worktree(s) inactivo(s): {', '.join(wt)}")
    
    mensaje = "\n".join(lineas)
    publicar(mensaje, de="director-salud-medios", tipo="hecho")


# ── Orquestador principal ────────────────────────────────────────────────────

def ejecutar_salud_medios(
    estado: dict[str, Any],
    *,
    ssh_run: Callable[[str, str], Any],
    room_cli_run: Callable[[list[str]], Any],
    publicar: Callable[[str, str | None, str | None], None],
    ahora: float | None = None,
) -> dict[str, Any]:
    """Ejecuta el ciclo completo de salud de medios.

    Devuelve dict con los resultados de ambas comprobaciones.
    """
    ahora = ahora or time.time()
    
    latido_res = comprobar_latido_nodo(estado, ssh_run=ssh_run, ahora=ahora)
    disco_res = limpiar_disco_a1(estado, ssh_run=ssh_run, room_cli_run=room_cli_run)
    
    acciones = {"latido": latido_res, "disco": disco_res}
    publicar_chat_director(acciones, publicar=publicar)
    
    return acciones


if __name__ == "__main__":
    # Modo standalone para pruebas manuales: usa subprocess real
    import subprocess
    
    def _ssh_real(host: str, cmd: str) -> subprocess.CompletedProcess:
        return subprocess.run(
            ["ssh", "-o", "BatchMode=yes", "-o", "ConnectTimeout=8", host, cmd],
            capture_output=True, text=True, timeout=30
        )
    
    def _room_cli_real(args: list[str]) -> subprocess.CompletedProcess:
        return subprocess.run(
            ["room-cli", *args, "--json"],
            capture_output=True, text=True, timeout=60
        )
    
    def _publicar_real(msg: str, de: str | None = None, tipo: str | None = None) -> None:
        print(f"[{de or '?'}/{tipo or '?'}] {msg}")
    
    estado = {}
    try:
        # Leer latido del archivo de estado del nodo
        with open("/var/lib/starseed/nodo/estado.json", encoding="utf-8") as f:
            nodo_estado = json.load(f)
        estado["latido"] = nodo_estado.get("latido", 0)
    except (OSError, json.JSONDecodeError):
        estado["latido"] = 0
    
    # Leer disco libre (df /home/starseed)
    try:
        df = subprocess.run(["df", "-BG", "/home/starseed"], capture_output=True, text=True, timeout=10)
        for linea in (df.stdout or "").splitlines()[1:]:
            partes = linea.split()
            if len(partes) >= 4 and partes[-1] == "/home/starseed":
                libre = partes[3].replace("G", "")
                estado["disco_libre_gb"] = float(libre)
                break
    except Exception:
        estado["disco_libre_gb"] = 100.0
    
    ejecutar_salud_medios(
        estado,
        ssh_run=_ssh_real,
        room_cli_run=_room_cli_real,
        publicar=_publicar_real,
    )
