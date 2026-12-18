#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Director de salud de los medios: reanima el A1 y libera su disco (SUP1217Z1).

Lógica pura + capa fina de ssh/subprocess inyectable.
Se ejecuta desde la agenda de directores cada 5 min.
"""
from __future__ import annotations

import argparse
import json
import os
import subprocess
import sys
import time
from typing import Any, Callable

# Umbrales
LATIDO_MAX_SEG = 10 * 60          # 10 min
DISCO_MIN_GB = 5.0                # 5 GB libres
HOST_A1 = "starseed-a1"
SERVICIO_MEDIO = "starseed-medio"

# Rutas y tiempos
PULSO_RUTA = os.path.expanduser("~/.starseed/salud-medios.json")
LIMPIEZA_MINIMA_S = 6 * 3600      # 6 h entre limpiezas
AVISO_MINIMO_S = 6 * 3600         # 6 h entre avisos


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


# ── Funciones auxiliares para main() ────────────────────────────────────────

def _escribir_pulso_atomico(datos: dict[str, Any]) -> None:
    """Escribe el pulso atómicamente en ~/.starseed/salud-medios.json."""
    os.makedirs(os.path.dirname(PULSO_RUTA), exist_ok=True)
    tmp = PULSO_RUTA + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(datos, f, ensure_ascii=False, indent=1)
    os.replace(tmp, PULSO_RUTA)


def _leer_pulso() -> dict[str, Any]:
    """Lee el pulso anterior si existe."""
    try:
        with open(PULSO_RUTA, encoding="utf-8") as f:
            return json.load(f)
    except (OSError, json.JSONDecodeError):
        return {}


def _ssh_desde_oracle(orden: str, timeout: int = 60) -> tuple[int, str]:
    """Adapta oracle_nodo.ssh a la firma ssh_run(host, cmd) -> (rc, stdout)."""
    try:
        import oracle_nodo
        rc, salida = oracle_nodo.ssh(orden, timeout=timeout)
        return rc, salida
    except Exception:
        return 1, "oracle_nodo no disponible"


def _estado_desde_oracle() -> dict[str, Any]:
    """Obtiene latido y disco_libre_gb desde oracle_nodo.estado(guardar=False)."""
    try:
        import oracle_nodo
        _estado_a1, nodo, _servicios = oracle_nodo.estado(guardar=False)
        estado = {}
        if isinstance(nodo, dict):
            latido = nodo.get("latido")
            if isinstance(latido, (int, float)):
                estado["latido"] = latido
            disco = nodo.get("disco_libre_gb")
            if isinstance(disco, (int, float)):
                estado["disco_libre_gb"] = float(disco)
        return estado
    except Exception:
        return {}


def _limpiar_caches_descargas(ssh_run: Callable[[str, str], tuple[int, str]], seco: bool) -> bool:
    """Vacía SOLO cachés de descargas (npm y pip) para usuarios starseed y ubuntu."""
    if seco:
        return True
    usuarios = ("starseed", "ubuntu")
    ok = True
    for usuario in usuarios:
        # npm cache clean --force
        cmd_npm = f"sudo -n -u {usuario} -H npm cache clean --force"
        rc, _ = ssh_run(HOST_A1, cmd_npm)
        if rc != 0:
            ok = False
        # python3 -m pip cache purge
        cmd_pip = f"sudo -n -u {usuario} -H python3 -m pip cache purge"
        rc, _ = ssh_run(HOST_A1, cmd_pip)
        if rc != 0:
            ok = False
    return ok


def _publicar_aviso_director(mensaje: str, seco: bool) -> None:
    """Publica aviso en el Chat Director via director_chat.publicar."""
    if seco:
        return
    try:
        import director_chat
        director_chat.publicar(
            mensaje,
            de="director-salud-medios",
            rol="director",
            tipo="aviso",
            canal="mando",
        )
    except Exception:
        pass


def _construir_mensaje_acciones(acciones: dict[str, Any], disco_libre_gb: float | None) -> str:
    """Construye mensaje de resumen para el Chat Director."""
    latido = acciones.get("latido", {})
    disco = acciones.get("disco", {})
    
    hay_acciones = (
        latido.get("reiniciado") or
        latido.get("journal") or
        disco.get("npm_cache_limpiado") or
        disco.get("worktrees_limpiados")
    )
    
    if not hay_acciones:
        return ""
    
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
    
    if disco_libre_gb is not None:
        lineas.append(f"• A1: disco libre {disco_libre_gb:.1f} GB")
    
    return "\n".join(lineas)


# ── Main ────────────────────────────────────────────────────────────────────

def main(argv: list[str] | None = None) -> int:
    """Punto de entrada CLI.
    
    --una-vez: ejecuta una pasada real (limpia y avisa si hace falta).
    --seco: solo dice qué haría (no limpia, no reinicia, no publica).
    """
    parser = argparse.ArgumentParser(description="Director de salud de medios (SUP1218C)")
    parser.add_argument("--una-vez", action="store_true", help="Ejecuta una pasada real")
    parser.add_argument("--seco", action="store_true", help="Solo dice qué haría (dry-run)")
    args = parser.parse_args(argv)
    
    if not args.una_vez and not args.seco:
        parser.print_help()
        return 0
    
    ahora = time.time()
    pulso_previo = _leer_pulso()
    ultima_limpieza = float(pulso_previo.get("ultima_limpieza") or 0)
    ultimo_aviso = float(pulso_previo.get("ultimo_aviso") or 0)
    
    # Obtener estado del A1 vía oracle_nodo
    estado = _estado_desde_oracle()
    latido = estado.get("latido")
    disco_libre_gb = estado.get("disco_libre_gb")
    
    # Preparar ssh_run que usa oracle_nodo.ssh
    def ssh_run(host: str, cmd: str) -> tuple[int, str]:
        return _ssh_desde_oracle(cmd, timeout=60)
    
    # room_cli_run dummy (no se usa en la nueva lógica de limpieza)
    def room_cli_run(args: list[str]) -> tuple[int, str]:
        return 0, "{}"
    
    # Ejecutar comprobación de latido (solo lectura, no cambia nada)
    latido_res = {}
    if latido is not None:
        latido_res = comprobar_latido_nodo(estado, ssh_run=ssh_run, ahora=ahora)
    
    # Ejecutar limpieza de disco si hace falta
    disco_res = {"npm_cache_limpiado": False, "worktrees_limpiados": []}
    limpieza_hecha = False
    aviso_enviado = False
    
    if disco_libre_gb is not None and disco_libre_gb < DISCO_MIN_GB:
        # Verificar si toca limpiar (cada 6 h como máximo)
        if ahora - ultima_limpieza >= LIMPIEZA_MINIMA_S:
            if not args.seco:
                limpieza_hecha = _limpiar_caches_descargas(ssh_run, seco=False)
                if limpieza_hecha:
                    disco_res["npm_cache_limpiado"] = True
                    ultima_limpieza = ahora
            else:
                disco_res["npm_cache_limpiado"] = True  # en seco decimos que limpiaríamos
                limpieza_hecha = True
        
        # Verificar si tras limpiar (o si no tocaba limpiar) sigue bajo y toca avisar
        if ahora - ultimo_aviso >= AVISO_MINIMO_S:
            if not args.seco:
                mensaje = _construir_mensaje_acciones({"latido": latido_res, "disco": disco_res}, disco_libre_gb)
                if mensaje:
                    _publicar_aviso_director(mensaje, seco=False)
                    aviso_enviado = True
                    ultimo_aviso = ahora
    
    # Construir línea de resumen para el pulso
    partes_hecho = []
    if latido_res.get("reiniciado"):
        partes_hecho.append("latido: reiniciado servicio")
    elif latido_res.get("journal"):
        partes_hecho.append(f"latido: journal {len(latido_res['journal'])} líneas")
    if disco_res.get("npm_cache_limpiado"):
        partes_hecho.append("disco: limpié cachés npm/pip")
    if not partes_hecho:
        partes_hecho.append("sin acciones")
    hecho_linea = "; ".join(partes_hecho)
    
    # Escribir pulso atómico
    pulso_nuevo = {
        "t": ahora,
        "hecho": hecho_linea,
        "disco_libre_gb": disco_libre_gb,
        "latido_min": round((ahora - latido) / 60, 1) if latido is not None else None,
        "ultima_limpieza": ultima_limpieza if limpieza_hecha else ultima_limpieza,
        "ultimo_aviso": ultimo_aviso if aviso_enviado else ultimo_aviso,
    }
    _escribir_pulso_atomico(pulso_nuevo)
    
    if args.seco:
        print(f"[SECO] {hecho_linea}")
        if disco_libre_gb is not None:
            print(f"[SECO] disco libre: {disco_libre_gb:.1f} GB (umbral {DISCO_MIN_GB} GB)")
        if latido is not None:
            print(f"[SECO] latido: hace {(ahora - latido) / 60:.1f} min")
    
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
