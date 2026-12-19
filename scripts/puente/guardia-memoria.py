#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Hace convivir al motor local de Astraura con el enjambre, en una Mac de 8 GB.

El problema, medido: `llama-server` de BitNet ocupa ~800 MB y no los suelta nunca.
Con el enjambre trabajando, la máquina se queda por debajo del umbral de 1400 MB y
los agentes se pasan la vida esperando: 38 avisos de «esperando memoria» en una sola
corrida. Y apagarlo a mano no es respuesta: cuando el enjambre para, Astraura
debería tener su motor otra vez.

Así que no se elige. Se turnan:

  · Si el orquestador está vivo Y queda poca memoria → SIGSTOP a llama-server;
    SIGKILL a tts-server (Metal fija su memoria wired: no se libera con SIGSTOP,
    medido: wired 3,9 -> 1,9 GB al matar, no al congelar; freeze solo retiene RAM).
    Vuelve con SIGCONT (BitNet) o se relanza (tts-server).
  · Si el orquestador para y hay holgura → SIGCONT. Astraura recupera su motor sola.
  · Con poca memoria y sin conversación (1031) → se pide a Astraura DORMIR su BitNet local
    antes que congelarlo: dormido suelta su RAM de verdad (mlock), congelado no.

Un proceso congelado por nosotros se anota, para no reanudar jamás uno que el dueño
hubiera parado él mismo.

  python3 scripts/puente/guardia-memoria.py
"""

import importlib.util, json, os, re, signal, subprocess, sys, time
import urllib.request
import shutil

RAIZ = os.environ.get("STARSEED_ROOT") or "/Users/alex/Documents/starseed-os-main"
INTERVALO_S = int(os.environ.get("STARSEED_GUARDIA_S", "45"))
# El umbral del orquestador es 1400 MB. Congelamos por debajo de eso con margen,
# y solo devolvemos el motor cuando hay holgura de verdad, para no ir y venir.
CONGELAR_BAJO_MB = int(os.environ.get("STARSEED_CONGELAR_MB", "1600"))
REANUDAR_SOBRE_MB = int(os.environ.get("STARSEED_REANUDAR_MB", "2600"))
#: (2026-10-31) Sin enjambre, un motor congelado más de esto se reanuda aunque falte memoria:
#: congelado no suelta su RAM (mlock/wired) y nadie la está usando. BitNet pasó horas en «T».
REANUDAR_SIN_ENJAMBRE_MIN = float(os.environ.get("STARSEED_REANUDAR_SIN_ENJAMBRE_MIN", "15"))
MARCA = "/tmp/starseed-%s-congelado-por-el-guardia"  # un marcador por motor
# (1031 · 2026-10-31) Congelado no suelta su RAM (mlock/wired): solo dormida se libera. Con
# poca memoria y sin conversación se pide al gestor de Astraura que duerma a su BitNet
# (POST /api/bitnet/dormir, el mismo punto «Aliviar memoria» de Genesis); desperta solo con
# el próximo mensaje. Como mucho un intento cada SUENO_CADA_MIN y, en el ciclo del pedido,
# ni SIGSTOP ni SIGKILL al motor que el gestor está durmiendo.
URL_ASTRAURA = os.environ.get("STARSEED_ASTRAURA_URL") or "http://127.0.0.1:8000"
SUENO_CADA_MIN = float(os.environ.get("STARSEED_SUENO_CADA_MIN", "10"))
# Se compara el EJECUTABLE (`comm`), no la linea de ordenes. Un patron sobre los
# argumentos detecta como motor el propio shell que lo busca, porque su orden menciona
# el nombre — esa trampa ya nos hizo matar nuestro shell, contar orquestadores fantasma
# y creer que habia un puente de Telegram encendido cuando no habia ninguno. Y aqui
# ademas el binario vive en una ruta CON ESPACIOS, que rompe cualquier patron por campos.
# Motores pesados vigilados: BitNet (~800 MB) y la voz (`tts-server`, ~900 MB); el
# 2026-09-12 la Mac hizo kernel panic con voz + BitNet + build + enjambre a la vez.
MOTORES = ["llama-server", "tts-server"]
PATRON_ORQ = re.compile(r"^[^ ]*[Pp]ython[0-9.]* +-u +.*starseed-enjambre\.py")

_spec = importlib.util.spec_from_file_location(
    "puente", os.path.join(os.path.dirname(os.path.abspath(__file__)), "puente.py")
)
_p = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(_p)

# (2026-09-22) La conversación con Astraura manda: ver prioridad_conversacion.py. Mientras
# dura, este guardia NO congela la voz ni BitNet (los reanuda si estaban congelados) y es el
# enjambre el que cede la RAM. Congelarlos en plena conversación era lo que partía la voz y
# dejaba a BitNet dos días parado reteniendo su puerto.
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import prioridad_conversacion as _conv  # noqa: E402
import agentes_huerfanos as _huerf  # noqa: E402


def barrer_trabajadores_huerfanos():
    """(2026-09-23) Mata los `node (vitest N)` adoptados por init: su vitest ya murió y
    nadie leerá sus resultados, pero cada uno retiene ~2,2 GB. Cinco de ellos dejaron la
    Mac sin RAM y Genesis sin contestar. Devuelve los pids cortados."""
    try:
        s = subprocess.run(
            ["ps", "-eo", "pid=,ppid=,args="], capture_output=True, text=True, timeout=20
        ).stdout
    except Exception:
        return []
    filas = []
    for l in s.splitlines():
        partes = l.split(None, 2)
        if len(partes) == 3:
            filas.append(tuple(partes))
    cortados = []
    for pid in _huerf.trabajadores_huerfanos(filas):
        try:
            os.kill(pid, signal.SIGKILL)
            cortados.append(pid)
        except Exception:
            pass
    return cortados


def libres_mb():
    """Memoria realmente disponible: libre + inactiva (el sistema la reclama sola)."""
    try:
        s = subprocess.run(
            ["vm_stat"], capture_output=True, text=True, timeout=20
        ).stdout
        pagina = int(re.search(r"page size of (\d+)", s).group(1))

        def n(clave):
            m = re.search(clave + r":\s+(\d+)", s)
            return int(m.group(1)) * pagina if m else 0

        return (n("Pages free") + n("Pages inactive")) // (1024 * 1024)
    except Exception:
        # None, no un número gordo. Un centinela alto solo es prudente en UN sentido: no
        # congela, pero cumple `libres > REANUDAR_SOBRE_MB` y por tanto REANUDABA el motor
        # cuando `vm_stat` fallaba. «Ante la duda, no tocar nada» tiene que valer en los dos
        # sentidos, y un solo número no puede hacerlo. (2026-09-12)
        return None


def procesos():
    """({motor: {pid: estado}}, orquestador_vivo, ps_ok), solo de los motores vigilados.

    Antes habia UN solo motor y se miraba el ultimo de la lista de `ps`. El 2026-09-20
    la Mac tenia CINCO `llama-server` y el guardia vigilaba uno que no servia el puerto;
    el motor real quedo congelado cuatro horas. Ahora se guarda por nombre y por pid.
    """
    motores, orq, ps_ok = {m: {} for m in MOTORES}, True, False
    try:
        # `comm` es la ruta del ejecutable, sin argumentos: inmune al texto de un prompt.
        s = subprocess.run(
            ["ps", "-eo", "pid=,state=,comm="],
            capture_output=True,
            text=True,
            timeout=20,
        ).stdout
        ps_ok = True
    except Exception:
        return motores, True, False
    for l in s.splitlines():
        partes = l.split(None, 2)
        if len(partes) < 3:
            continue
        pid, estado, ejecutable = partes
        nombre = os.path.basename(ejecutable.strip())
        if nombre in motores:
            motores[nombre][int(pid)] = estado
    try:
        a = subprocess.run(
            ["ps", "-eo", "args="], capture_output=True, text=True, timeout=20
        ).stdout
        orq = any(PATRON_ORQ.match(l) for l in a.splitlines())
    except Exception:
        orq = True  # ante la duda, no reanudar nada
    return motores, orq, ps_ok


def ruta_marca(motor):
    return MARCA % motor


def leer_marca(motor):
    """Los pids de ESTE motor que congelo este guardia; conjunto vacio si no consta."""
    try:
        crudo = open(ruta_marca(motor), encoding="utf-8").read().split()
    except Exception:
        return set()
    return {int(t) for t in crudo if t.isdigit()}


def guardar_marca(motor, pids):
    if not pids:
        try:
            os.remove(ruta_marca(motor))
        except Exception:
            pass
        return
    with open(ruta_marca(motor), "w", encoding="utf-8") as f:
        f.write("\n".join(str(p) for p in sorted(pids)))


def presion_nucleo():
    """Nivel de presión de memoria del kernel (macOS): 1 = bajo, 2 = mediano, 3 = alto."""
    try:
        s = subprocess.run(
            ["sysctl", "-n", "kern.memorystatus_vm_pressure_level"],
            capture_output=True, text=True, timeout=5
        ).stdout
        return int(s.strip())
    except Exception:
        return None


def falta_memoria(libre_mb, presion):
    """PURA: ¿se está agotando la RAM? Vale lo medido (bajo el umbral del enjambre)
    o la presión del kernel (nivel 2 o más, aunque el medidor diga otra cosa).
    Sin medida y sin presión no se decide nada."""
    if presion is not None and presion >= 2:
        return True
    return libre_mb is not None and libre_mb < CONGELAR_BAJO_MB


def toca_pedir_sueno(hay_bitnet, conversando, libre_mb, presion, min_desde_ultimo):
    """PURA: ¿corresponde pedir a Astraura que duerma su BitNet local?

    Solo con el motor vivo y SIN conversación (la conversación manda sobre los
    motores, siempre), solo con falta de memoria, y como mucho un intento cada
    SUENO_CADA_MIN: machacar al gestor con culpa del guardia no es suyo.
    """
    if not hay_bitnet or conversando:
        return False
    if not falta_memoria(libre_mb, presion):
        return False
    return min_desde_ultimo is None or min_desde_ultimo >= SUENO_CADA_MIN


GRACIA_ARRANQUE_MIN = float(os.environ.get("STARSEED_GUARDIA_GRACIA_MIN", "10"))


def minutos_de_etime(texto):
    """PURA: «[[dd-]hh:]mm:ss» de `ps -o etime=` en minutos; None si no se entiende."""
    t = (texto or "").strip()
    try:
        dias, _, resto = t.rpartition("-")
        partes = [int(p) for p in resto.split(":")]
        while len(partes) < 3:
            partes.insert(0, 0)
        h, m, s = partes[-3:]
        return (int(dias or 0) * 1440) + h * 60 + m + s / 60.0
    except ValueError:
        return None


def sin_congelar_en_arranque(acciones, edades_min, gracia=None):
    """PURA: un motor cuyos procesos son TODOS más jóvenes que la gracia no entra en las acciones de congelar.
    `edades_min` = edad del más viejo de cada motor. Los jóvenes sueltos los aparta `pids_a_congelar`."""
    g = GRACIA_ARRANQUE_MIN if gracia is None else gracia
    return [(m, a) for (m, a) in acciones
            if not (a == "congelar" and edades_min.get(m) is not None and edades_min[m] < g)]


def pids_a_congelar(estados, edades, gracia=None):
    """PURA: los pids sueltos (no en T) que no están arrancando. Sin edad medida, se congela como siempre."""
    g = GRACIA_ARRANQUE_MIN if gracia is None else gracia
    return {p for p, e in (estados or {}).items()
            if "T" not in e and not ((edades or {}).get(p) is not None and edades[p] < g)}


def _edades(pids):
    """{pid: minutos vivo} de los procesos del motor (los que no se pueden medir no salen)."""
    edades = {}
    for pid in (pids or {}):
        try:
            r = subprocess.run(["ps", "-o", "etime=", "-p", str(pid)], capture_output=True, text=True, timeout=5)
        except Exception:
            continue
        e = minutos_de_etime(r.stdout)
        if e is not None:
            edades[pid] = e
    return edades


def sin_tocar_al_dormido(acciones, motor):
    """PURA: se le pidió dormir: este ciclo ni SIGSTOP ni SIGKILL para ese motor
    (el gestor está descargando o recolocando el modelo); devolverle la vida nunca sobra.
    """
    return [(m, a) for (m, a) in acciones if not (m == motor and a in ("congelar", "reevaluar"))]


def pedir_dormir_bitnet(url, min_inactivo_s=60, timeout=8):
    """POST /api/bitnet/dormir al gestor de Astraura (el gestor vive fuera del repo:
    aquí solo se le habla). Devuelve (ok, dormido); si no contestó, (False, False): el
    guardia mantiene el congelar de siempre y no insiste (el cooldown lo cubre
    `toca_pedir_sueno`). Nunca lanzar: un endpoint apagado no es un drama.
    """
    try:
        req = urllib.request.Request(
            url.rstrip("/") + "/api/bitnet/dormir",
            data=json.dumps({"min_inactivo_s": min_inactivo_s}).encode("utf-8"),
            headers={"Content-Type": "application/json"},
        )
        with urllib.request.urlopen(req, timeout=timeout) as r:
            j = json.loads(r.read().decode("utf-8") or "{}")
        return True, bool((j or {}).get("dormido"))
    except Exception:
        return False, False


def swap_pct():
    """Porcentaje aproximado de swap usada (macOS sysctl)."""
    try:
        s = subprocess.run(
            ["sysctl", "-n", "vm.swapusage"],
            capture_output=True,
            text=True,
            timeout=5
        ).stdout
        # Ejemplo: "x = 123456 / 9876543" (bytes usados / bytes totales)
        partes = s.split("/")
        if len(partes) == 2:
            usado = float(partes[0].strip().split()[0])
            total = float(partes[1].strip().split()[0])
            if total > 0:
                return round((usado / total) * 100, 1)
    except Exception:
        pass
    return 0.0


def leer_intercambio_gb():
    """Intercambio usado en GB (macOS sysctl vm.swapusage).

    Formato real: "total = 7168.00M  used = 6549.50M  free = 618.50M  (encrypted)"
    """
    try:
        s = subprocess.run(
            ["sysctl", "-n", "vm.swapusage"],
            capture_output=True,
            text=True,
            timeout=5
        ).stdout
        partes = s.split()
        for i, parte in enumerate(partes):
            if parte == "used" and i + 2 < len(partes) and partes[i + 1] == "=":
                valor_str = partes[i + 2]
                if valor_str.endswith("G"):
                    return float(valor_str.rstrip("G"))
                elif valor_str.endswith("M"):
                    return float(valor_str.rstrip("M")) / 1024
    except Exception:
        pass
    return 0.0


def leer_disco_libre_gb(ruta="/"):
    """Disco libre en GB (shutil.disk_usage)."""
    try:
        total, usado, libre = shutil.disk_usage(ruta)
        return round(libre / (1024 ** 3), 2)
    except Exception:
        pass
    return 0.0


# Umbrales para el criterio de intercambio/disco (SAL1219A)
INTERCAMBIO_NO_REANUDAR_GB = float(os.environ.get("STARSEED_INTERCAMBIO_NO_REANUDAR_GB", "3.0"))
DISCO_NO_REANUDAR_GB = float(os.environ.get("STARSEED_DISCO_NO_REANUDAR_GB", "8.0"))
INTERCAMBIO_REANUDAR_GB = float(os.environ.get("STARSEED_INTERCAMBIO_REANUDAR_GB", "1.5"))
DISCO_REANUDAR_GB = float(os.environ.get("STARSEED_DISCO_REANUDAR_GB", "10.0"))


def no_reanudar_por_recursos(intercambio_gb, disco_libre_gb):
    """PURA: ¿no reanudar motores por intercambio/disco crítico?

    Reglas (SAL1219A):
      - Intercambio > 3 GB O disco < 8 GB: no reanudar (aunque no haya enjambre)
      - Solo se reanuda cuando intercambio < 1.5 GB Y disco > 10 GB
    """
    if intercambio_gb > INTERCAMBIO_NO_REANUDAR_GB:
        return True
    if disco_libre_gb < DISCO_NO_REANUDAR_GB:
        return True
    return False


def puede_reanudar_por_recursos(intercambio_gb, disco_libre_gb):
    """PURA: ¿hay holgura suficiente para reanudar motores?"""
    return intercambio_gb < INTERCAMBIO_REANUDAR_GB and disco_libre_gb > DISCO_REANUDAR_GB


_ultimo_aviso_recursos = None


def debe_avisar_recursos():
    """PURA: ¿toca avisar al Chat Director? (máximo una vez por hora)."""
    global _ultimo_aviso_recursos
    ahora = time.time()
    if _ultimo_aviso_recursos is None:
        _ultimo_aviso_recursos = ahora
        return True
    if ahora - _ultimo_aviso_recursos >= 3600:  # 1 hora
        _ultimo_aviso_recursos = ahora
        return True
    return False


def congelado_min(motor):
    """Minutos que lleva congelado un motor (por mtime del archivo MARCA)."""
    try:
        mtime = os.stat(ruta_marca(motor)).st_mtime
        return (time.time() - mtime) / 60.0
    except Exception:
        return 0.0


def obtener_congelados(
    motores_dict, leer_marca_fn=leer_marca, guardar_marca_fn=guardar_marca
):
    """Devuelve los motores con al menos un PID en estado «T» en la marca.

    Un marcador solo vale si su pid sigue vivo Y parado («T»). Si el motor
    murió congelado y arrancó de nuevo, o su dueño lo reanudó a mano, el
    marcador es basura: dejarlo dejaría al motor nuevo marcado como
    «congelado» sin estarlo, no se le mandaría SIGCONT por no estar en «T»,
    y jamás volvería a congelarse. Se borra aquí, en cada ciclo.
    """
    congelados = set()
    for motor in MOTORES:
        marcados = leer_marca_fn(motor)
        if not marcados:
            continue
        parados = {p for p in marcados if "T" in motores_dict.get(motor, {}).get(p, "")}
        if parados:
            congelados.add(motor)
            if parados != marcados:
                guardar_marca_fn(motor, parados)
        else:
            guardar_marca_fn(motor, set())
    return congelados


def accion_para(motor, congelado_min, swap_pct):
    """Decisión pura por motor: congelar, matar o nada.

    Reglas (CNS1010): tts-server siempre se mata (SIGKILL, Metal no libera con SIGSTOP);
    llama-server se congela (SIGSTOP); si lleva congelado > 20 min y la swap usada
    es >= 80 %, también SIGKILL. Cualquier otro motor: nada.
    El docstring antiguo decía que Metal paginaba con SIGSTOP; es falso: la memoria
    fija (wired) no se libera aunque el proceso esté parado (medido: wired 3,9 -> 1,9 GB
    al matar los dos procesos, no al congelarlos).
    """
    if motor not in MOTORES:
        return "nada"
    if motor == "tts-server":
        return "matar"
    if motor == "llama-server":
        if congelado_min > 20 and swap_pct >= 80:
            return "matar"
        return "congelar"
    return "nada"


def decidir(orquestador_vivo, libre_mb, congelados, motores, conversando=False, presion=None,
            minutos=None, intercambio_gb=None, disco_libre_gb=None):
    """Que hacer, pura: lista de (motor, 'congelar'|'descongelar'|'reevaluar'|'matar').

    `congelados` son los motores que el guardia tiene marcados Y verificados como
    parados (estado «T») en este ciclo — nunca solo porque quede un archivo en /tmp.

    Reglas:
      · Sin medida de memoria (`libre_mb is None`) no se toca nada, en ningun sentido.
      · Enjambre vivo y menos de CONGELAR_BAJO_MB libres: se congela todo motor suelto.
      · Sin enjambre y mas de REANUDAR_SOBRE_MB libres: se reanuda lo congelado por
        nosotros. Entre ambos umbrales no se hace nada (histeresis): sin esa banda el
        motor iria y volveria en cada ciclo.
      · Un motor marcado cuyo proceso ya no esta parado («T») NO es `congelado`: no se
        le manda SIGCONT a un proceso vivo y el marcador se borra fuera, asi un motor
        nuevo con el mismo nombre vuelve a poder congelarse. Ver `main`.
      · Si hay presión de kernel (`presion >= 2`), se trata como si faltara memoria:
        un motor ya congelado pasa a «reevaluar» y uno suelto se congela con las mismas
        condiciones de bajo memoria.
      · (SAL1219A) Sin enjambre: si intercambio > 3 GB O disco < 8 GB → no reanuda;
        tts-server se mata, llama-server se reevalúa (pedir dormir). Solo se reanuda
        cuando intercambio < 1.5 GB Y disco > 10 GB.
    """
    acciones = []
    if conversando:
        # Con Alex hablando, los motores de la conversación no se tocan salvo para
        # devolverles la vida. Da igual cuánta memoria quede: la cede el enjambre.
        return [(m, "descongelar") for m in motores if m in congelados]
    if libre_mb is None:
        return acciones
    for motor in motores:  # orden estable = el de la lista viva
        if motor not in congelados:
            if orquestador_vivo and libre_mb < CONGELAR_BAJO_MB:
                acciones.append((motor, "congelar"))
        elif not orquestador_vivo:
            # Sin enjambre: criterio de intercambio/disco (SAL1219A)
            if intercambio_gb is not None and disco_libre_gb is not None:
                if no_reanudar_por_recursos(intercambio_gb, disco_libre_gb):
                    # Recursos críticos: no reanuda, mata tts, reevaluar llama
                    if motor == "tts-server":
                        acciones.append((motor, "matar"))
                    else:
                        acciones.append((motor, "reevaluar"))
                elif puede_reanudar_por_recursos(intercambio_gb, disco_libre_gb):
                    # Holgura real: reanuda
                    acciones.append((motor, "descongelar"))
                # En zona intermedia: no hace nada (histeresis)
            elif libre_mb > REANUDAR_SOBRE_MB:
                # Comportamiento original si no hay datos de intercambio/disco
                acciones.append((motor, "descongelar"))
            elif (minutos or {}).get(motor, 0) > REANUDAR_SIN_ENJAMBRE_MIN:
                # (2026-10-31) Sin enjambre no hay a quién darle la RAM, y congelado no la suelta.
                acciones.append((motor, "descongelar"))
        elif orquestador_vivo and libre_mb < CONGELAR_BAJO_MB:
            # (2026-10-11) Ya congelado y sigue faltando memoria: se REEVALÚA con
            # `accion_para`. Antes nunca se volvía a mirar un motor congelado, así que
            # la regla CNS1010 (tts-server siempre muerto; llama-server muerto tras
            # 20 min congelado con swap >= 80 %) no se cumplía nunca para los que ya
            # estaban parados: el tts-server pasó 13 h congelado reteniendo ~900 MB
            # con la swap al 95 % y el enjambre atascado.
            acciones.append((motor, "reevaluar"))
        elif presion is not None and presion >= 2:
            # Presión de kernel alta: trata como memoria baja.
            if motor not in congelados:
                acciones.append((motor, "congelar"))
            else:
                acciones.append((motor, "reevaluar"))
    return acciones


def main():
    print(
        "Guardia de memoria · vigilados: %s · congela bajo %d MB con el enjambre "
        "vivo, reanuda sobre %d MB"
        % (", ".join(MOTORES), CONGELAR_BAJO_MB, REANUDAR_SOBRE_MB)
    )
    _p.decir(
        "Guardia de memoria en marcha: los motores locales (%s) y el enjambre se "
        "turnan en vez de pelearse por la RAM." % ", ".join(MOTORES),
        "guardia",
        "hecho",
    )
    ultimo_sueno = None  # t del último intento de sueño pedido a Astraura, o None
    while True:
        try:
            cortados = barrer_trabajadores_huerfanos()
            if cortados:
                print("huérfanos de vitest cortados: %s" % cortados, flush=True)
                _p.decir(
                    "Cortados %d trabajadores de pruebas huérfanos (su vitest ya había muerto; "
                    "retenían ~2 GB cada uno)." % len(cortados),
                    "guardia",
                    "aviso",
                )
        except Exception as e:
            print("guardia huérfanos: %s: %s" % (type(e).__name__, e), flush=True)
        try:
            motores, orq, ps_ok = procesos()
            vivos = [m for m in MOTORES if motores[m]]

            congelados = obtener_congelados(motores) if ps_ok else set()

            conversando = _conv.activa(_conv.leer_concesion())
            libre = libres_mb()
            presion = presion_nucleo()
            intercambio_gb = leer_intercambio_gb()
            disco_libre_gb = leer_disco_libre_gb()
            acciones = decidir(orq, libre, congelados, vivos, conversando, presion,
                               {m: congelado_min(m) for m in congelados},
                               intercambio_gb, disco_libre_gb)
            # Aviso al Chat Director si recursos críticos (máx. 1/hora)
            if not orq and (intercambio_gb > INTERCAMBIO_NO_REANUDAR_GB or disco_libre_gb < DISCO_NO_REANUDAR_GB):
                if debe_avisar_recursos():
                    _p.decir(
                        "Recursos críticos sin enjambre: intercambio %.1f GB, disco libre %.1f GB. "
                        "Motores no se reanudan; tts-server se mata, BitNet se duerme."
                        % (intercambio_gb, disco_libre_gb),
                        "guardia",
                        "aviso",
                    )
            # (1102) Recién arrancado no se congela: un llama-server parado mientras carga el modelo queda a
            # medias y su gestor lo mata y lo recarga. Por pid: el de Ollama nace a menudo y no libra al viejo.
            edades = {m: _edades(motores[m]) for m in vivos}
            acciones = sin_congelar_en_arranque(
                acciones, {m: (max(e.values()) if e else None) for m, e in edades.items()})
            # (1031) El sueño del BitNet manda antes que congelarlo: congelado no suelta su
            # RAM (mlock), dormida sí. El cooldown del último intento se cuenta desde EL
            # INTENTO (éxito o fallo): ni machacar al gestor ni repetirlo en cada ciclo.
            desde_sueno = (
                None
                if ultimo_sueno is None
                else (time.time() - ultimo_sueno) / 60.0
            )
            if toca_pedir_sueno("llama-server" in vivos, conversando, libre, presion, desde_sueno):
                ultimo_sueno = time.time()
                ok_sueno, dormido = pedir_dormir_bitnet(URL_ASTRAURA)
                if ok_sueno:
                    acciones = sin_tocar_al_dormido(acciones, "llama-server")
                    _p.decir(
                        "Poca RAM libre y sin conversación: pedido a Astraura que "
                        "duerma su BitNet local · gestor dice: %s · desperta solo con el "
                        "próximo mensaje." % ("dormido" if dormido else "en uso, sigue"),
                        "guardia",
                        "aviso",
                    )
                else:
                    print(
                        "guardia: el gestor de Astraura no contó el sueño del BitNet; "
                        "se mantiene el congelar de siempre.",
                        flush=True,
                    )
            # El enjambre cede la RAM mientras dura la conversación y vuelve al acabar.
            if conversando or _conv.leer_marca():
                print("conversación: %s" % _conv.aplicar(), flush=True)

            for motor, accion in acciones:
                if accion == "matar":
                    # Sin enjambre y recursos críticos: matar tts-server, pedir dormir a BitNet
                    if motor == "tts-server":
                        parados = {p for p, e in motores[motor].items() if "T" in e}
                        hechos = set()
                        for pid in parados:
                            try:
                                os.kill(pid, signal.SIGKILL)
                                hechos.add(pid)
                            except Exception:
                                pass
                        guardar_marca(motor, leer_marca(motor) - hechos)
                        if hechos:
                            _p.decir(
                                "%s matado por recursos críticos (intercambio %.1f GB, disco %.1f GB): "
                                "pids %s. Se relanza a demanda." %
                                (motor, intercambio_gb, disco_libre_gb, ", ".join(map(str, sorted(hechos)))),
                                "guardia",
                                "aviso",
                            )
                    elif motor == "llama-server":
                        # Pedir dormir al gestor de Astraura
                        ok_sueno, dormido = pedir_dormir_bitnet(URL_ASTRAURA)
                        if ok_sueno:
                            _p.decir(
                                "BitNet pedido a dormir por recursos críticos (intercambio %.1f GB, disco %.1f GB). "
                                "Gestor dice: %s. Desperta con próximo mensaje."
                                % (intercambio_gb, disco_libre_gb, "dormido" if dormido else "en uso"),
                                "guardia",
                                "aviso",
                            )
                        else:
                            print(
                                "guardia: gestor Astraura no respondió al sueño de BitNet; "
                                "se mantiene congelado.",
                                flush=True,
                            )
                elif accion == "congelar":
                    # Decisión pura por motor: tts-server -> SIGKILL; llama-server ->
                    # SIGSTOP salvo que lleve >20 min congelado con swap >=80 %.
                    cong_min = congelado_min(motor)
                    swp = swap_pct()
                    sueltos = pids_a_congelar(motores[motor], edades.get(motor, {}))
                    hechos = set()
                    for pid in sueltos:
                        decision = accion_para(motor, cong_min, swp)
                        if decision == "matar":
                            try:
                                os.kill(pid, signal.SIGKILL)
                                hechos.add(pid)
                            except Exception:
                                pass
                            # Al matar, se borra el pid de la marca; si queda
                            # vacía se elimina el archivo.
                            marcados = leer_marca(motor)
                            marcados.discard(pid)
                            guardar_marca(motor, marcados)
                        elif decision == "congelar":
                            guardar_marca(motor, leer_marca(motor) | {pid})
                            try:
                                os.kill(pid, signal.SIGSTOP)
                            except Exception:
                                marcados = leer_marca(motor)
                                marcados.discard(pid)
                                guardar_marca(motor, marcados)
                                continue
                            hechos.add(pid)
                    msg = "matado" if hechos and motor == "tts-server" else "congelado"
                    if hechos:
                        _p.decir(
                            "%s %s (pids %s) con el enjambre trabajando. "
                            "Vuelve solo cuando pare y haya holgura (o se relanza)."
                            % (motor, msg, ", ".join(map(str, sorted(hechos)))),
                            "guardia",
                            "aviso",
                        )
                elif accion == "reevaluar":
                    # Congelado y aún sin memoria: si `accion_para` dice matar (tts-server
                    # siempre; llama-server tras 20 min con swap >= 80 %), SIGKILL a los
                    # parados. Quien lo usa lo relanza en la siguiente petición.
                    if accion_para(motor, congelado_min(motor), swap_pct()) == "matar":
                        parados = {p for p, e in motores[motor].items() if "T" in e}
                        hechos = set()
                        for pid in parados:
                            try:
                                os.kill(pid, signal.SIGKILL)
                                hechos.add(pid)
                            except Exception:
                                pass
                        guardar_marca(motor, leer_marca(motor) - hechos)
                        if hechos:
                            _p.decir(
                                "%s congelado y sin memoria libre: matado (pids %s) para "
                                "devolver su RAM; se relanza en la siguiente petición."
                                % (motor, ", ".join(map(str, sorted(hechos)))),
                                "guardia",
                                "aviso",
                            )
                elif accion == "descongelar":
                    for pid in leer_marca(motor):
                        try:
                            os.kill(pid, signal.SIGCONT)
                        except Exception:
                            pass
                    guardar_marca(motor, set())
                    _p.decir(
                        "%s reanudado: el enjambre paro y hay memoria de sobra."
                        % motor,
                        "guardia",
                        "hecho",
                    )
        except Exception as e:
            print("guardia: %s: %s" % (type(e).__name__, e), flush=True)
        # Se duerme a tramos de 5 s: si una conversación empieza o acaba, se reacciona ya
        # y no a los 45 s (la voz también avisa al empezar, pero esto es la red de abajo).
        antes = _conv.activa(_conv.leer_concesion())
        for _ in range(max(1, INTERVALO_S // 5)):
            time.sleep(5)
            if _conv.activa(_conv.leer_concesion()) != antes:
                break


if __name__ == "__main__":
    sys.exit(main() or 0)
