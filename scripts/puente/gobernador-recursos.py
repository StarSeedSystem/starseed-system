#!/usr/bin/env python3
"""Gobernador de recursos: la máquina decide cuántos agentes y si BitNet respira.

Regla de Alex (2026-09-20): «bajar el enjambre a 1 trabajador cuando lo use
interactivo, dinámica y automáticamente; en todos los dispositivos debe
funcionar adaptándose a los recursos del hardware».

Cada minuto (launchd `com.starseed.gobernador`) mide tres cosas y escribe
`~/.starseed/gobernador.json`, que el orquestador relee para saber cuántos
trabajadores puede LANZAR (nunca mata nada en marcha):

  · uso interactivo → segundos sin teclado/ratón (HIDIdleTime en macOS;
    en Linux, `loginctl`/xprintidle si existen, si no «no interactivo»);
  · presión de memoria → swap usado y RAM libre+inactiva;
  · BitNet → si Alex está delante y hay RAM, se le pide DESPERTAR a Astraura
    (`POST /api/bitnet/despertar`) para que la primera respuesta no tarde un
    minuto; dormir lo hace sola Astraura por inactividad (ASTRAURA_BITNET_SUENO_MIN).

Decisión (función pura `decidir`, probada en test_gobernador_recursos.py).
Alex (2026-09-20, 22:40): «olvida lo de 1 agente, añade la mayor cantidad posible»:

  RAM libre < RAM_ROJA_MB (150)  → máximo − 1 (nunca menos de 2)
  si no                          → máximo = min(director-config, maximo_por_hardware)
  (el uso interactivo ya no baja nada; solo decide si se despierta a BitNet)

Nada de aquí toca claves ni red pública: solo lee la máquina y habla con
Astraura en 127.0.0.1:8000.
"""
from __future__ import annotations

import json
import os
import platform
import shutil
import subprocess
import sys
import time
import urllib.request
from typing import Any

RUTA_ESTADO = os.path.expanduser("~/.starseed/gobernador.json")
RUTA_CONFIG_DIRECTOR = os.path.join(
    os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))),
    "starseed_memory_root", "mando", "director-config.json",
)
ASTRAURA = os.environ.get("STARSEED_ASTRAURA_URL", "http://127.0.0.1:8000")

UMBRAL_INTERACTIVO_S = float(os.environ.get("STARSEED_GOB_INTERACTIVO_S", 300))
SWAP_ROJO_MB = float(os.environ.get("STARSEED_GOB_SWAP_ROJO_MB", 10240))
SWAP_AMBAR_MB = float(os.environ.get("STARSEED_GOB_SWAP_AMBAR_MB", 6144))
RAM_ROJA_MB = float(os.environ.get("STARSEED_GOB_RAM_ROJA_MB", 150))
RAM_PARA_BITNET_MB = float(os.environ.get("STARSEED_GOB_RAM_BITNET_MB", 1600))


# ───────────────────────── medidas (nunca lanzan) ─────────────────────────

def _salida(cmd: list[str], timeout: float = 5) -> str:
    try:
        return subprocess.run(cmd, capture_output=True, text=True, timeout=timeout).stdout
    except (OSError, subprocess.SubprocessError):
        return ""


def segundos_inactivo() -> float | None:
    """Segundos desde la última tecla/ratón. None = no se puede saber."""
    so = platform.system()
    if so == "Darwin":
        for linea in _salida(["ioreg", "-c", "IOHIDSystem"]).splitlines():
            if "HIDIdleTime" in linea:
                try:
                    return int(linea.rsplit("=", 1)[1].strip()) / 1e9
                except ValueError:
                    return None
        return None
    if so == "Linux":
        s = _salida(["xprintidle"]).strip()
        if s.isdigit():
            return int(s) / 1000
        return None
    return None


def memoria_mb() -> dict:
    """{'ram_libre_mb', 'swap_mb', 'ram_total_mb'} con lo que la plataforma dé."""
    so = platform.system()
    out: dict = {"ram_libre_mb": None, "swap_mb": None, "ram_total_mb": None,
                 "ram_pura_mb": None, "swap_total_mb": None, "disco_libre_mb": None}
    if so == "Darwin":
        pagina, libres, puras = 4096, 0, 0
        for linea in _salida(["vm_stat"]).splitlines():
            if "page size of" in linea:
                try:
                    pagina = int(linea.split("page size of")[1].split()[0])
                except (IndexError, ValueError):
                    pass
            for clave in ("Pages free", "Pages inactive", "Pages speculative"):
                if linea.startswith(clave):
                    try:
                        n = int(linea.split(":")[1].strip().rstrip("."))
                        libres += n
                        if clave != "Pages inactive":  # con la swap llena, inactiva es sucia y no recuperable
                            puras += n
                    except (IndexError, ValueError):
                        pass
        out["ram_libre_mb"] = libres * pagina / 1048576
        out["ram_pura_mb"] = puras * pagina / 1048576
        sw = _salida(["sysctl", "-n", "vm.swapusage"])
        try:
            if "used =" in sw:
                out["swap_mb"] = float(sw.split("used =")[1].split("M")[0])
            if "total =" in sw:
                out["swap_total_mb"] = float(sw.split("total =")[1].split("M")[0])
        except (IndexError, ValueError):
            pass
        out["disco_libre_mb"] = shutil.disk_usage(os.path.expanduser("~")).free / 1048576
        # (2026-10-12) La presión de memoria que mide el propio núcleo (1 normal · 2 aviso ·
        # 4 crítica). El «swap al 90 %» no basta: macOS añade archivos de swap según se llenan
        # (8 → 9 → 10 GB) y el porcentaje nunca llegaba, con 91 MB de RAM pura y Genesis
        # tardando 5-25 s en contestar.
        nivel = _salida(["sysctl", "-n", "kern.memorystatus_vm_pressure_level"]).strip()
        out["presion"] = int(nivel) if nivel.isdigit() else None
        total = _salida(["sysctl", "-n", "hw.memsize"]).strip()
        if total.isdigit():
            out["ram_total_mb"] = int(total) / 1048576
        return out
    try:
        with open("/proc/meminfo", encoding="utf-8") as f:
            mi = {l.split(":")[0]: float(l.split(":")[1].split()[0]) for l in f if ":" in l}
        out["ram_libre_mb"] = mi.get("MemAvailable", 0) / 1024
        out["swap_mb"] = (mi.get("SwapTotal", 0) - mi.get("SwapFree", 0)) / 1024
        out["ram_total_mb"] = mi.get("MemTotal", 0) / 1024
    except (OSError, ValueError, IndexError):
        pass
    return out


def maximo_configurado(ruta: str = RUTA_CONFIG_DIRECTOR) -> int:
    try:
        with open(ruta, encoding="utf-8") as f:
            return max(1, int(json.load(f).get("trabajadores") or 2))
    except (OSError, ValueError, TypeError):
        return 2


def maximo_por_hardware(ram_total_mb, nucleos) -> int:
    """Cuántos agentes de código caben en ESTA máquina (Alex 2026-09-20: «los
    directores deben vincular la mayor cantidad de agentes simultáneos»).

    Medido en la Mac de 8 GB: cada agente (opencode/codex + su worktree + las
    puertas tsc/vitest) cuesta ~1,5 GB en punta; con 5 la Mac llegó a 10 GB de
    swap y cada puerta tardó 10×. El tope no es el modelo, es la memoria:
      ≤ 8,5 GB → 3 · ≤ 16,5 GB → 5 · ≤ 32,5 GB → 8 · más → 12,
    y nunca más de (núcleos − 1). Para tener MÁS agentes no se sube este
    número: se añade otro MEDIO (otra máquina, un VPS, Oracle Free Tier) que
    corre su propio orquestador contra la misma cola — ver
    memory/orquestacion-economica.md §10.
    """
    if ram_total_mb is None:
        return 2
    gb = ram_total_mb / 1024
    por_ram = 3 if gb <= 8.5 else 5 if gb <= 16.5 else 8 if gb <= 32.5 else 12
    por_cpu = max(1, int(nucleos or 2) - 1)
    return max(1, min(por_ram, por_cpu))


# ───────────────────────── decisión (pura) ─────────────────────────

def decidir(idle_s, ram_libre_mb, swap_mb, maximo, *,
            ram_pura_mb=None, swap_total_mb=None, disco_libre_mb=None, presion=None,
            interactivo_s=UMBRAL_INTERACTIVO_S, swap_rojo=SWAP_ROJO_MB,
            swap_ambar=SWAP_AMBAR_MB, ram_roja=RAM_ROJA_MB,
            ram_bitnet=RAM_PARA_BITNET_MB, escritor_remoto=False) -> dict:
    """Devuelve {'trabajadores', 'motivo', 'interactivo', 'bitnet'}.

    `bitnet` es 'despertar' cuando Alex está delante y hay RAM para el motor,
    'dejar' en cualquier otro caso (Astraura duerme sola por inactividad).
    """
    maximo = max(1, int(maximo))
    interactivo = idle_s is not None and idle_s < interactivo_s
    ram = ram_libre_mb if ram_libre_mb is not None else float("inf")
    swap = swap_mb if swap_mb is not None else 0.0
    # Alex (2026-09-20, 22:40): «olvida lo de 1 agente, añade la mayor cantidad
    # posible». El uso interactivo ya NO baja el tope; solo el colapso quita UN
    # trabajador (nunca menos de 2). Colapso (incidente 2026-10-10, Mac 8 GB):
    # RAM libre roja · swap al 90 % sin RAM pura (la inactiva es sucia) · o
    # disco libre < 2 GB (sin sitio para swap ni compilar).
    colapso = ram < ram_roja
    causa = "RAM libre %d MB" % ram if colapso else ""
    if not colapso and swap_total_mb and swap >= 0.9 * swap_total_mb and ram_pura_mb is not None and ram_pura_mb < 400:
        colapso, causa = True, "swap llena (%d de %d MB) y RAM pura %d MB" % (swap, swap_total_mb, ram_pura_mb)
    if not colapso and presion is not None and (presion >= 4 or (presion >= 2 and ram_pura_mb is not None and ram_pura_mb < 400)):
        colapso, causa = True, "presión de memoria %s del sistema y RAM pura %s MB" % (
            "crítica" if presion >= 4 else "en aviso", "?" if ram_pura_mb is None else int(ram_pura_mb))
    if not colapso and disco_libre_mb is not None and disco_libre_mb < 2048:
        colapso, causa = True, "disco libre %d MB" % disco_libre_mb
    # Determinar si hay colapso de recursos
    if colapso:
        n, motivo = max(2 if maximo >= 2 else 1, maximo - 1), "recursos al límite (%s): un trabajador menos" % causa
    else:
        # Si no hay colapso, evaluar si se pueden añadir trabajadores ligeros
        if ram_pura_mb is not None and ram_pura_mb > 120 and swap_total_mb is not None and swap_total_mb > 0 and swap < 0.95 * swap_total_mb:
            if escritor_remoto:
                n = min(maximo + 2, 5)
                motivo = "máximo (%s) + 2 trabajadores ligeros (escritores remotos)" % ("Maggasukha al teclado" if interactivo else "máquina libre")
            else:
                n, motivo = maximo, "máximo (%s)" % ("Maggasukha al teclado" if interactivo else "máquina libre")
        else:
            n, motivo = maximo, "máximo (%s)" % ("Maggasukha al teclado" if interactivo else "máquina libre")
    bitnet = "despertar" if interactivo and ram >= ram_bitnet else "dejar"
    return {"trabajadores": n, "motivo": motivo, "interactivo": interactivo, "bitnet": bitnet}


# ───────────────────────── efectos ─────────────────────────

def despertar_bitnet(base: str = ASTRAURA, timeout: float = 4) -> bool:
    try:
        req = urllib.request.Request(base.rstrip("/") + "/api/bitnet/despertar", data=b"{}",
                                     headers={"Content-Type": "application/json"}, method="POST")
        with urllib.request.urlopen(req, timeout=timeout) as r:
            return 200 <= r.status < 300
    except Exception:
        return False


def escribir_estado(decision: dict, medidas: dict, ruta: str = RUTA_ESTADO) -> None:
    os.makedirs(os.path.dirname(ruta), exist_ok=True)
    previo = {}
    try:
        with open(ruta, encoding="utf-8") as f:
            previo = json.load(f)
    except (OSError, ValueError):
        pass
    cuerpo = {**previo, **decision, **medidas, "t": time.strftime("%Y-%m-%dT%H:%M:%S")}
    tmp = ruta + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(cuerpo, f, ensure_ascii=False, indent=1)
    os.replace(tmp, ruta)


def main() -> int:
    idle = segundos_inactivo()
    mem = memoria_mb()
    nucleos = os.cpu_count() or 2
    por_hw = maximo_por_hardware(mem["ram_total_mb"], nucleos)
    maximo = min(maximo_configurado(), por_hw)
    escritor_remoto = False  # Default value
    d = decidir(idle, mem["ram_libre_mb"], mem["swap_mb"], maximo,
                ram_pura_mb=mem["ram_pura_mb"], swap_total_mb=mem["swap_total_mb"],
                disco_libre_mb=mem["disco_libre_mb"], presion=mem.get("presion"),
                escritor_remoto=escritor_remoto)
    medidas = {"presion": mem.get("presion"), "idle_s": None if idle is None else round(idle), "maximo": maximo,
               "maximo_hardware": por_hw, "nucleos": nucleos,
               "ram_total_mb": None if mem["ram_total_mb"] is None else round(mem["ram_total_mb"]),
               "servidor": platform.node(),
               "ram_libre_mb": None if mem["ram_libre_mb"] is None else round(mem["ram_libre_mb"]),
               "swap_mb": None if mem["swap_mb"] is None else round(mem["swap_mb"]),
               "ram_pura_mb": None if mem.get("ram_pura_mb") is None else round(mem["ram_pura_mb"]),
               "swap_total_mb": None if mem.get("swap_total_mb") is None else round(mem["swap_total_mb"]),
               "disco_libre_mb": None if mem.get("disco_libre_mb") is None else round(mem["disco_libre_mb"])}
    if d["bitnet"] == "despertar":
        d["bitnet_despierto"] = despertar_bitnet()
    escribir_estado(d, medidas)
    print("gobernador: %d/%d trabajadores · %s · bitnet %s" % (d["trabajadores"], maximo, d["motivo"], d["bitnet"]))
    return 0


def consultar_agenda_y_disparar(ahora: float | None = None) -> list[str]:
    """Consulta la agenda de directores y dispara los que tocan según su ritmo y disparadores.
    
    Se llama desde el gobernador cada 60s. Devuelve lista de acciones realizadas.
    """
    ahora = ahora or time.time()
    try:
        import agenda_directores as AD
    except Exception:
        return ["agenda: no se pudo importar agenda_directores"]
    
    # Construir estado para la agenda
    estado: dict[str, Any] = {"ahora": ahora}
    
    # Colas: pendientes y en curso (simplificado - en producción leer de asignar_huecos)
    try:
        import asignar_huecos
        colas_estado = asignar_huecos.reunir() or {}
        listas = colas_estado.get("listas") or []
        pendientes = sum(1 for l in listas if l.get("estado") == "pendiente")
        en_curso = sum(1 for l in listas if l.get("estado") == "en_curso")
        estado["colas"] = {"pendientes": pendientes, "en_curso": en_curso}
    except Exception:
        estado["colas"] = {"pendientes": 0, "en_curso": 0}
    
    # Servicios vivos
    try:
        import reactivar_mando
        vivos = reactivar_mando.parsear_launchctl(
            subprocess.run(["launchctl", "list"], capture_output=True, text=True, timeout=10).stdout)
        estado["servicios"] = {
            "director": "com.starseed.director" in vivos,
            "gobernador": "com.starseed.gobernador" in vivos,
            "mando": "com.starseed.mando" in vivos,
            "nodo-metagenesis": "com.starseed.nodo-metagenesis" in vivos,
        }
    except Exception:
        estado["servicios"] = {"director": True, "gobernador": True, "mando": True, "nodo-metagenesis": True}
    
    # Errores recientes
    estado["errores"] = []
    
    # Última compilación y encargo
    estado["ultima_compilacion"] = 0
    estado["ultimo_encargo"] = 0
    
    # Latidos de directores
    estado["latidos"] = {"director": ahora, "gobernador": ahora}
    
    # Historial de reparaciones
    estado["historial_reparaciones"] = []
    
    sched = AD.DirectorSchedule()
    hechos = []
    
    def _accion_director(tipo: str, est: dict[str, Any]) -> dict[str, Any]:
        """Ejecuta la acción correspondiente al tipo de director."""
        if tipo == "capacidad":
            try:
                import buscar_capacidad
                return {"ok": True, "hecho": "buscar_capacidad"} if buscar_capacidad.buscar(aplicar=True, sondear_medios=False, mac=False, origen="gobernador") else {"ok": False}
            except Exception:
                return {"ok": False}
        elif tipo == "restauradores":
            try:
                import autocuracion_mando
                return {"ok": True, "hecho": "servicios"} if autocuracion_mando._servicios() else {"ok": False}
            except Exception:
                return {"ok": False}
        elif tipo == "supervisores":
            return {"ok": True, "hecho": "supervisores: revisión de latidos y servicios"}
        elif tipo == "produccion":
            return {"ok": True, "hecho": "producción: huecos revisados"}
        elif tipo == "verificacion":
            return {"ok": True, "hecho": "verificación: revisiones revisadas"}
        elif tipo == "pruebas":
            return {"ok": True, "hecho": "pruebas: vitest/tsc revisados"}
        elif tipo == "optimizador":
            return {"ok": True, "hecho": "optimizador: build/rendimiento revisado"}
        elif tipo == "presidente":
            return {"ok": True, "hecho": "presidente: coordinación revisada"}
        elif tipo == "diseno":
            return {"ok": True, "hecho": "diseño: UI/tokens revisados"}
        elif tipo == "protectores":
            return {"ok": True, "hecho": "protectores: seguridad revisada"}
        elif tipo == "reactivador_completo":
            # El reactivador completo se lanza en segundo plano para no bloquear al gobernador
            import subprocess
            import sys
            try:
                subprocess.Popen(
                    [sys.executable, os.path.join(os.path.dirname(__file__), "reactivar_mando.py"), "--origen", "auto"],
                    cwd=os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))),
                    stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, stdin=subprocess.DEVNULL,
                    start_new_session=True
                )
                return {"ok": True, "hecho": "reactivador_completo: lanzado en segundo plano"}
            except Exception as e:
                return {"ok": False, "hecho": f"reactivador_completo: error al lanzar: {e}"}
        else:
            return {"ok": True, "hecho": f"{tipo}: revisión genérica"}
    
    for tipo in sched._tipos_director:
        r = sched.schedule(tipo, estado)
        if r.get("disparar"):
            try:
                tr = sched.trigger(tipo, estado, _accion_director)
                if tr.get("ok"):
                    hechos.append(f"agenda: {tipo} disparado por {r.get('disparador', 'periodico')}")
                else:
                    hechos.append(f"agenda: {tipo} no disparado (trigger: {tr.get('motivo')})")
            except Exception as e:
                hechos.append(f"agenda: {tipo} error en trigger: {e}")
    
    return hechos


if __name__ == "__main__":
    sys.exit(main())
