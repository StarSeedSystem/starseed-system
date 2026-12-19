#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Director de salud de los medios: reanima el A1 y libera su disco (SUP1217Z1, SAL1219E).

Lógica pura + capa fina de ssh/subprocess inyectable.
Se ejecuta desde la agenda de directores cada 5 min.
"""
from __future__ import annotations

import json
import os
import time
from pathlib import Path
from typing import Any, Callable

# Umbrales
LATIDO_MAX_SEG = 10 * 60          # 10 min
DISCO_MIN_GB = 6.0                # 6 GB libres (era 3 GB, SAL1219E)
HOST_A1 = "starseed-a1"
SERVICIO_MEDIO = "starseed-medio"

# Carpetas a vigilar y su umbral de crecimiento crítico (GB/día)
CARPETAS_VIGILADAS = {
    "/home/starseed": 1.0,
    "/home/starseed/.local/share": 1.0,
    "/home/starseed/.starseed/peticiones": 1.0,
    "/home/ubuntu/.cloudroom-machines": 1.0,
    "/home/ubuntu/voz-prueba": 1.0,
}

# Carpetas PROTEGIDAS: nunca tocar
CARPETAS_PROTEGIDAS = {
    "/var/lib/containerd",
    "/home/starseed/models",
    "/home/starseed/modelos",
    "/home/ubuntu/models",
    "/home/ubuntu/modelos",
}

# Archivo de historial de tamaños
HISTORIAL_ARCHIVO = Path("/var/lib/starseed/salud_medios/historial_tamanos.json")
HISTORIAL_MAX_DIAS = 14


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


# ── Historial de tamaños de carpetas ───────────────────────────────────────────

class HistorialTamanos:
    """Registra tamaños de carpetas y calcula crecimiento diario."""

    _archivo_historial = HISTORIAL_ARCHIVO

    def __init__(self) -> None:
        self._datos: dict[str, list[dict[str, float]]] = {}
        self._cargar()

    def _cargar(self) -> None:
        try:
            path = Path(self._archivo_historial)
            if path.exists():
                with open(path, encoding="utf-8") as f:
                    self._datos = json.load(f)
        except (OSError, json.JSONDecodeError):
            self._datos = {}

    def _guardar(self) -> None:
        try:
            path = Path(self._archivo_historial)
            path.parent.mkdir(parents=True, exist_ok=True)
            with open(path, "w", encoding="utf-8") as f:
                json.dump(self._datos, f)
        except OSError:
            pass  # No bloquear si no se puede guardar

    def registrar(self, ruta: str, tamano_gb: float, timestamp: float | None = None) -> None:
        """Registra el tamaño de una carpeta en un momento dado."""
        timestamp = timestamp or time.time()
        if ruta not in self._datos:
            self._datos[ruta] = []
        self._datos[ruta].append({"tamano_gb": tamano_gb, "timestamp": timestamp})
        self._limpiar_antiguos(ruta, timestamp)
        self._guardar()

    def _limpiar_antiguos(self, ruta: str, ahora: float) -> None:
        """Elimina entradas de más de HISTORIAL_MAX_DIAS."""
        corte = ahora - HISTORIAL_MAX_DIAS * 86400
        if ruta in self._datos:
            self._datos[ruta] = [e for e in self._datos[ruta] if e["timestamp"] >= corte]

    def crecimiento_diario(self, ruta: str, ahora: float | None = None) -> float:
        """Calcula crecimiento en GB/día comparando con hace ~24h."""
        ahora = ahora or time.time()
        if ruta not in self._datos or len(self._datos[ruta]) < 2:
            return 0.0

        entradas = self._datos[ruta]
        # Buscar entrada más cercana a hace 24h
        objetivo = ahora - 86400
        entrada_anterior = min(entradas, key=lambda e: abs(e["timestamp"] - objetivo))
        entrada_actual = max(entradas, key=lambda e: e["timestamp"])

        if entrada_actual["timestamp"] <= entrada_anterior["timestamp"]:
            return 0.0

        delta_gb = entrada_actual["tamano_gb"] - entrada_anterior["tamano_gb"]
        delta_dias = (entrada_actual["timestamp"] - entrada_anterior["timestamp"]) / 86400
        if delta_dias <= 0:
            return 0.0

        return delta_gb / delta_dias

    def carpetas_crecimiento_critico(self, ahora: float | None = None) -> dict[str, float]:
        """Devuelve dict {ruta: crecimiento_gb_dia} para carpetas que superan su umbral."""
        ahora = ahora or time.time()
        resultado = {}
        for ruta, umbral in CARPETAS_VIGILADAS.items():
            crecimiento = self.crecimiento_diario(ruta, ahora)
            if crecimiento >= umbral:
                resultado[ruta] = crecimiento
        return resultado


# ── Capa de E/S inyectable ─────────────────────────────────────────────────────

# Reintentos SSH para tolerar fallos transitorios de red (SAL1219E)
SSH_MAX_REINTENTOS = 3
SSH_REINTENTO_ESPERA_SEG = 2

def _ssh(host: str, cmd: str, ssh_run: Callable[[str, str], Any]) -> Any:
    """Ejecuta comando SSH en el host dado con reintentos."""
    ultimo_error = None
    for intento in range(SSH_MAX_REINTENTOS):
        proc = ssh_run(host, cmd)
        if proc.returncode == 0:
            return proc
        ultimo_error = proc.stderr or f"returncode={proc.returncode}"
        if intento < SSH_MAX_REINTENTOS - 1:
            time.sleep(SSH_REINTENTO_ESPERA_SEG)
    # Todos los reintentos fallaron: devolver el último resultado con error
    class _FakeProc:
        returncode = -1
        stdout = ""
        stderr = f"SSH falló tras {SSH_MAX_REINTENTOS} intentos: {ultimo_error}"
    return _FakeProc()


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


def _es_ruta_protegida(ruta: str) -> bool:
    """Verifica si una ruta está protegida (nunca tocar)."""
    ruta_norm = os.path.normpath(ruta)
    for protegida in CARPETAS_PROTEGIDAS:
        if ruta_norm.startswith(os.path.normpath(protegida)):
            return True
    return False


def _obtener_tamano_carpeta_gb(ruta: str, ssh_run: Callable[[str, str], Any], errores: list[str] | None = None) -> float:
    """Obtiene el tamaño de una carpeta en GB via SSH (du -s)."""
    if _es_ruta_protegida(ruta):
        return 0.0
    cmd = f"du -s -BG {ruta} 2>/dev/null | cut -f1 | sed 's/G//'"
    proc = _ssh(HOST_A1, cmd, ssh_run)
    if proc.returncode == 0 and proc.stdout.strip().isdigit():
        return float(proc.stdout.strip())
    if errores is not None and proc.returncode != 0:
        errores.append(f"du_{os.path.basename(ruta)}: {proc.stderr or f'rc={proc.returncode}'}")
    return 0.0


def limpiar_disco_a1(
    estado: dict[str, Any],
    *,
    ssh_run: Callable[[str, str], Any],
    room_cli_run: Callable[[list[str]], Any],
    ahora: float | None = None,
) -> dict[str, Any]:
    """Limpia disco del A1 si está por debajo de 6 GB (SAL1219E).

    Orden de limpieza (solo cosas que se rehacen solas):
    1. pip cache purge
    2. npm cache clean --force
    3. journalctl --vacuum-size=150M
    4. .starseed/peticiones > 3 días → comprimir a .tar.zst (conservar 14 días)
    5. node_modules en worktrees de Cloudroom de hilos INACTIVOS

    NUNCA toca: containerd, modelos, datos.

    Devuelve dict con detalles de cada paso.
    """
    ahora = ahora or time.time()
    libre_gb = float(estado.get("disco_libre_gb", 100))

    resultado: dict[str, Any] = {
        "pip_cache_limpiado": False,
        "npm_cache_limpiado": False,
        "journal_vacuum": False,
        "peticiones_comprimidas": 0,
        "peticiones_borradas": 0,
        "zst_limpiados": 0,
        "worktrees_limpiados": [],
        "tamanos_antes": {},
        "tamanos_despues": {},
        "crecimiento_critico": {},
        "limpieza_ejecutada": False,
        "ssh_errores": [],
    }

    # SIEMPRE registrar tamaños y detectar crecimiento (para reporte)
    historial = HistorialTamanos()
    for ruta in CARPETAS_VIGILADAS:
        tamano = _obtener_tamano_carpeta_gb(ruta, ssh_run, resultado["ssh_errores"])
        if tamano > 0:
            historial.registrar(ruta, tamano, ahora)
            resultado["tamanos_antes"][ruta] = tamano

    # Detectar crecimiento crítico (> 1 GB/día)
    resultado["crecimiento_critico"] = historial.carpetas_crecimiento_critico(ahora)

    # Solo ejecutar limpieza si disco bajo
    if not _disco_es_bajo(libre_gb):
        return resultado

    resultado["limpieza_ejecutada"] = True

    def _ejecutar_ssh(cmd: str, clave: str) -> Any:
        """Ejecuta SSH y registra errores."""
        proc = _ssh(HOST_A1, cmd, ssh_run)
        if proc.returncode != 0:
            resultado["ssh_errores"].append(f"{clave}: {proc.stderr or f'rc={proc.returncode}'}")
        return proc

    # 1. Limpiar caché de pip (pip cache purge)
    cmd_pip = "pip cache purge"
    proc_pip = _ejecutar_ssh(cmd_pip, "pip_cache")
    if proc_pip.returncode == 0:
        resultado["pip_cache_limpiado"] = True

    # 2. Limpiar caché de npm
    cmd_npm = "npm cache clean --force"
    proc_npm = _ejecutar_ssh(cmd_npm, "npm_cache")
    if proc_npm.returncode == 0:
        resultado["npm_cache_limpiado"] = True

    # 3. Limitar journal a 150 MB
    cmd_journal = "journalctl --vacuum-size=150M"
    proc_j = _ejecutar_ssh(cmd_journal, "journal_vacuum")
    if proc_j.returncode == 0:
        resultado["journal_vacuum"] = True

    # 4. Comprimir y limpiar .starseed/peticiones > 3 días
    # 4a. Encontrar directorios de peticiones > 3 días
    cmd_find_pet = (
        "find /home/starseed/.starseed/peticiones -mindepth 1 -maxdepth 1 "
        "-type d -mtime +3 2>/dev/null"
    )
    proc_find = _ejecutar_ssh(cmd_find_pet, "find_peticiones")
    peticiones_antiguas = []
    if proc_find.returncode == 0 and proc_find.stdout.strip():
        peticiones_antiguas = [p for p in proc_find.stdout.strip().splitlines() if p]

    # 4b. Comprimir cada una a .tar.zst
    for pet in peticiones_antiguas:
        nombre_base = os.path.basename(pet)
        archivo_zst = f"/home/starseed/.starseed/peticiones/{nombre_base}.tar.zst"
        cmd_tar = f"tar --zstd -cf {archivo_zst} -C {os.path.dirname(pet)} {nombre_base} 2>/dev/null"
        proc_tar = _ejecutar_ssh(cmd_tar, f"tar_{nombre_base}")
        if proc_tar.returncode == 0:
            # Borrar el directorio original tras comprimir
            cmd_rm = f"rm -rf {pet}"
            proc_rm = _ejecutar_ssh(cmd_rm, f"rm_{nombre_base}")
            if proc_rm.returncode == 0:
                resultado["peticiones_comprimidas"] += 1
                resultado["peticiones_borradas"] += 1

    # 4c. Limpiar .tar.zst de más de 14 días
    cmd_find_zst = (
        "find /home/starseed/.starseed/peticiones -name '*.tar.zst' "
        "-type f -mtime +14 2>/dev/null"
    )
    proc_zst = _ejecutar_ssh(cmd_find_zst, "find_zst")
    if proc_zst.returncode == 0 and proc_zst.stdout.strip():
        zst_antiguos = [z for z in proc_zst.stdout.strip().splitlines() if z]
        for zst in zst_antiguos:
            cmd_rm_zst = f"rm -f {zst}"
            proc_rm_zst = _ejecutar_ssh(cmd_rm_zst, f"rm_zst_{os.path.basename(zst)}")
            if proc_rm_zst.returncode == 0:
                resultado["zst_limpiados"] += 1

    # 5. Listar hilos de Cloudroom
    proc_list = _room_cli(["thread", "list", "--json"], room_cli_run)
    hilos = []
    if proc_list.returncode == 0:
        try:
            data = json.loads(proc_list.stdout or "{}")
            hilos = data.get("threads") or data.get("data") or []
        except (json.JSONDecodeError, AttributeError):
            hilos = []

    # 6. Para cada hilo INACTIVO, borrar node_modules de su worktree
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
        proc_rm = _ejecutar_ssh(cmd_rm, f"worktree_{worktree_id}")
        if proc_rm.returncode == 0:
            resultado["worktrees_limpiados"].append(worktree_id)

    # Registrar tamaños después de limpiar
    for ruta in CARPETAS_VIGILADAS:
        tamano = _obtener_tamano_carpeta_gb(ruta, ssh_run, resultado["ssh_errores"])
        if tamano > 0:
            resultado["tamanos_despues"][ruta] = tamano

    return resultado


def publicar_chat_director(
    acciones: dict[str, Any],
    *,
    publicar: Callable[[str, str | None, str | None], None],
) -> None:
    """Publica resumen de acciones en el Chat Director.

    Solo publica si hubo alguna acción real o crecimiento crítico.
    """
    latido = acciones.get("latido", {})
    disco = acciones.get("disco", {})
    
    hay_acciones = (
        latido.get("reiniciado") or
        latido.get("journal") or
        disco.get("pip_cache_limpiado") or
        disco.get("npm_cache_limpiado") or
        disco.get("journal_vacuum") or
        disco.get("peticiones_comprimidas", 0) > 0 or
        disco.get("worktrees_limpiados") or
        disco.get("crecimiento_critico")
    )
    
    if not hay_acciones:
        return
    
    lineas = ["🩺 **Director de salud de medios**"]
    
    if latido.get("reiniciado"):
        lineas.append(f"• A1: servicio `{SERVICIO_MEDIO}` reiniciado (latido > 10 min)")
    elif latido.get("journal"):
        lineas.append(f"• A1: latido > 10 min, servicio activo · journal: {len(latido['journal'])} líneas")
    
    if disco.get("pip_cache_limpiado"):
        lineas.append("• A1: `pip cache purge` ejecutado")
    if disco.get("npm_cache_limpiado"):
        lineas.append("• A1: `npm cache clean --force` ejecutado")
    if disco.get("journal_vacuum"):
        lineas.append("• A1: journal limitado a 150 MB")
    
    pet_comp = disco.get("peticiones_comprimidas", 0)
    pet_borr = disco.get("peticiones_borradas", 0)
    if pet_comp > 0:
        lineas.append(f"• A1: {pet_comp} carpeta(s) de peticiones > 3 días comprimida(s) a .tar.zst ({pet_borr} borrada(s))")
    
    zst_limp = disco.get("zst_limpiados", 0)
    if zst_limp > 0:
        lineas.append(f"• A1: {zst_limp} archivo(s) .tar.zst > 14 días borrado(s)")
    
    wt = disco.get("worktrees_limpiados") or []
    if wt:
        lineas.append(f"• A1: `node_modules` borrados en {len(wt)} worktree(s) inactivo(s): {', '.join(wt)}")
    
    # Reportar crecimiento crítico
    crecimiento = disco.get("crecimiento_critico") or {}
    for ruta, gb_dia in crecimiento.items():
        nombre = os.path.basename(ruta) or ruta
        lineas.append(f"⚠️ A1: `{nombre}` crece {gb_dia:.1f} GB/día (>{CARPETAS_VIGILADAS.get(ruta, 1.0)} GB/día)")
    
    # Reportar errores SSH
    ssh_errores = disco.get("ssh_errores") or []
    if ssh_errores:
        lineas.append(f"❌ A1: {len(ssh_errores)} error(es) SSH — revisar journal")
        for err in ssh_errores[:3]:  # Máximo 3 errores en el mensaje
            lineas.append(f"  • {err}")
        if len(ssh_errores) > 3:
            lineas.append(f"  ... y {len(ssh_errores) - 3} más")
    
    mensaje = "\n".join(lineas)
    publicar(mensaje, de="director-salud-medios", tipo="hecho" if not ssh_errores else "aviso")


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
    disco_res = limpiar_disco_a1(estado, ssh_run=ssh_run, room_cli_run=room_cli_run, ahora=ahora)
    
    acciones = {"latido": latido_res, "disco": disco_res}
    publicar_chat_director(acciones, publicar=publicar)
    
    return acciones


if __name__ == "__main__":
    import types
    import subprocess
    import argparse
    import sys
    
    parser = argparse.ArgumentParser(description="Director de salud de los medios")
    parser.add_argument("--una-once", action="store_true", help="Ejecutar una sola vez")
    parser.add_argument("--seco", action="store_true", help="Modo seco: sin publicar en chat director")
    args = parser.parse_args()
    
    # Obtener estado desde oracle_nodo
    estado = {}
    try:
        from scripts.puente import oracle_nodo
        estado_a1, nodo, servicios = oracle_nodo.estado(guardar=False)
        latido = nodo.get("latido")
        disco_libre_gb = nodo.get("disco_libre_gb")
        if latido is None or disco_libre_gb is None:
            print("No se pudieron obtener latido o disco_libre_gb del nodo A1")
            sys.exit(1)
        estado["latido"] = latido
        estado["disco_libre_gb"] = disco_libre_gb
    except Exception as e:
        print(f"Error obteniendo estado del A1: {e}")
        sys.exit(1)
    
    def _ssh_oracle(host: str, cmd: str) -> tuple[int, str]:
        """Usa oracle_nodo.ssh: devuelve (rc, salida tachada sin IP)."""
        return oracle_nodo.ssh(cmd)
    
    def _room_cli_oracle(args: list[str]) -> any:
        """Ejecuta room-cli con los argumentos dados."""
        import subprocess
        try:
            proc = subprocess.run(
                ["room-cli", *args, "--json"],
                capture_output=True, text=True, timeout=60
            )
            class _RoomCliProc:
                returncode = proc.returncode
                stdout = proc.stdout or ""
                stderr = proc.stderr or ""
            return _RoomCliProc()
        except Exception:
            class _SinSsh:
                returncode = 1
                stdout = ""
                stderr = "room-cli error"
            return _SinSsh()
    
    def _publicar_oracle(msg: str, de: str | None = None, tipo: str | None = None) -> None:
        tipo_real = "hecho" if not args.seco else "aviso"
        print(f"[{de or 'director-salud-medios'}/{tipo_real}] {msg}")
    
    ejecutar_salud_medios(
        estado,
        ssh_run=_ssh_oracle,
        room_cli_run=_room_cli_oracle,
        publicar=_publicar_oracle,
    )
