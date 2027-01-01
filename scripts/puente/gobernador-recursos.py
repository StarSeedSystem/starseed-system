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
  · presión de memoria → RAM libre (libre+inactiva), RAM pura (libre+especulativa,
    SIN la inactiva: con la swap llena esa es sucia y no se puede recuperar),
    swap usada y total, y disco libre;
  · BitNet → si Alex está delante y hay RAM, se le pide DESPERTAR a Astraura
    (`POST /api/bitnet/despertar`) para que la primera respuesta no tarde un
    minuto; dormir lo hace sola Astraura por inactividad (ASTRAURA_BITNET_SUENO_MIN).

Decisión (función pura `decidir`, probada en test_gobernador_recursos.py).
Alex (2026-09-20, 22:40): «olvida lo de 1 agente, añade la mayor cantidad posible»:

  RAM libre < RAM_ROJA_MB (150)                   → máximo − 1 (nunca menos de 2)
  swap ≥ 90 % del total y RAM pura < 400 MB       → máximo − 1
  presión del núcleo crítica (o en aviso con poca RAM pura) → máximo − 1
  disco libre < 2 GB (sin sitio para swap ni tsc) → máximo − 1
  si no                                          → máximo = min(director-config, maximo_por_hardware)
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
    """{'ram_libre_mb', 'ram_pura_mb', 'swap_mb', 'swap_total_mb', 'disco_libre_mb',
    'ram_total_mb', 'presion'} con lo que la plataforma dé."""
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
    # (MAC0101A, 01-01-2027) En la Mac de 8 GB, 3 trabajadores + las pruebas de publicación + los motores locales
    # la dejaron sin memoria y se reinició sola tres veces (31-12 15:37, 01-01 01:33 y 16:35). Con 8 GB, 2.
    por_ram = 2 if gb <= 8.5 else 5 if gb <= 16.5 else 8 if gb <= 32.5 else 12
    por_cpu = max(1, int(nucleos or 2) - 1)
    return max(1, min(por_ram, por_cpu))


# ───────────────────────── decisión (pura) ─────────────────────────

def decidir(idle_s, ram_libre_mb, swap_mb, maximo, *,
            ram_pura_mb=None, swap_total_mb=None, disco_libre_mb=None, presion=None,
            interactivo_s=UMBRAL_INTERACTIVO_S, swap_rojo=SWAP_ROJO_MB,
            swap_ambar=SWAP_AMBAR_MB, ram_roja=RAM_ROJA_MB,
            ram_bitnet=RAM_PARA_BITNET_MB, escritor_remoto=False, bitnet_a_demanda=False,
            recien_encendida=False) -> dict:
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
    # (MAC0101A) Recién encendida la máquina (o con BitNet «a demanda») no se despierta por tener a alguien al
    # teclado: despertarlo al iniciar sesión lo subía a memoria en plena avalancha de arranque.
    bitnet = ("despertar" if interactivo and ram >= ram_bitnet and not bitnet_a_demanda and not recien_encendida
              else "dejar")
    return {"trabajadores": n, "motivo": motivo, "interactivo": interactivo, "bitnet": bitnet}


def bitnet_a_demanda(entorno=None) -> bool:
    """(MAC0101A) `STARSEED_BITNET_A_DEMANDA=1`: el gobernador nunca despierta a BitNet; se carga cuando Astraura
    tiene que contestar (la primera respuesta tarda ~30 s más). Sin la variable, como antes."""
    entorno = os.environ if entorno is None else entorno
    return str(entorno.get("STARSEED_BITNET_A_DEMANDA", "")).strip().lower() in ("1", "si", "sí", "true")


#: Minutos tras el encendido en que no se despierta a BitNet (la avalancha de arranque).
RECIEN_ENCENDIDA_S = 600


def segundos_encendida(ahora=None):
    """Segundos desde el arranque del sistema, o None si no se sabe."""
    ahora = time.time() if ahora is None else ahora
    if platform.system() == "Darwin":
        try:
            return max(0.0, ahora - int(_salida(["sysctl", "-n", "kern.boottime"]).split("sec =")[1].split(",")[0]))
        except (IndexError, ValueError):
            return None
    try:
        with open("/proc/uptime", encoding="utf-8") as f:
            return float(f.read().split()[0])
    except (OSError, ValueError, IndexError):
        return None


#: Lo que delata unas pruebas de publicación en marcha: las del puente (unittest discover) y las del árbol de
#: pruebas de la autopublicación (tsc y vitest bajo ~/.starseed/produccion/arbol-pruebas).
SEÑALES_PUBLICACION = ("unittest discover -s scripts/puente", "/.starseed/produccion/arbol-pruebas/")


def pruebas_de_publicacion(ps_salida: str) -> bool:
    """PURA: ¿hay pruebas de publicación corriendo, según la salida de `ps -axo args=`?"""
    for linea in (ps_salida or "").splitlines():
        if "gobernador-recursos" in linea:
            continue
        if any(s in linea for s in SEÑALES_PUBLICACION):
            return True
    return False


def retener_por_publicacion(decision: dict, publicando: bool, ahora: float, retencion_s: float = 240) -> dict:
    """PURA (MAC0101A): mientras corren las pruebas de publicación no se LANZAN agentes nuevos; lo que está en
    marcha termina. Usa la misma marca que los espacios dedicados (`retener_arranques`, que caduca sola), así
    que un gobernador muerto nunca frena al enjambre. Un espacio dedicado que ya retiene no se toca."""
    if not publicando or decision.get("retener_arranques"):
        return decision
    return dict(decision, trabajadores=1, retener_arranques=True, retener_hasta=ahora + retencion_s,
                motivo="pruebas de publicación en marcha: no se lanzan agentes nuevos hasta que acaben")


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
                escritor_remoto=escritor_remoto, bitnet_a_demanda=bitnet_a_demanda(),
                recien_encendida=(segundos_encendida() or RECIEN_ENCENDIDA_S) < RECIEN_ENCENDIDA_S)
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
    # (ESP1205) Espacios dedicados: una vuelta del reparto entre los trabajos pesados de la dirección y el
    # enjambre. Si la Mac tiene un espacio vivo, se retienen los arranques (nada en marcha se interrumpe).
    try:
        aqui = os.path.dirname(os.path.abspath(__file__))
        if aqui not in sys.path:
            sys.path.insert(0, aqui)
        import espacios_dedicados as _esp
        d = _esp.pasar_por_gobernador(d, medidas)
    except Exception as e:  # noqa: BLE001  el reparto nunca rompe al gobernador
        d = dict(d, retener_arranques=False, retener_hasta=0, espacio=None)
        print("gobernador: espacios dedicados con error (%s: %s)" % (type(e).__name__, str(e)[:120]))
    # (MAC0101A) Las pruebas de publicación también piden la máquina para ellas solas.
    if str(os.environ.get("STARSEED_GOB_PAUSA_PUBLICACION", "1")).strip() != "0":
        try:
            d = retener_por_publicacion(d, pruebas_de_publicacion(_salida(["ps", "-axo", "args="])), time.time())
        except Exception as e:  # noqa: BLE001  nunca rompe al gobernador
            print("gobernador: no pude mirar las pruebas de publicación (%s)" % type(e).__name__)
    escribir_estado(d, medidas)
    print("gobernador: %d/%d trabajadores · %s · bitnet %s" % (d["trabajadores"], maximo, d["motivo"], d["bitnet"]))
    return 0


if __name__ == "__main__":
    sys.exit(main())
