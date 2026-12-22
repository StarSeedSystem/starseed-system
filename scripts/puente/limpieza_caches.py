"""Cachés y restos que la lista blanca de Genesis no ve (CNS1010C: 1,1 GB libres y «nada regenerable»).
`plan` decide (PURA), `aplicar` ejecuta lo inyectado y `recoger` mira la máquina. Ante la duda no se borra."""
import glob
import hashlib
import os
import re
import tempfile
import shutil
import subprocess
import time

LISTA_NEGRA = ("state.db", "state-snapshots", "respaldos", ".env", ".git", ".gguf", "CloudStorage",
               "starseed_memory_root", ".supabase")  # gana siempre: si la ruta contiene una, no se toca
CHROME, NPM = "/private/var/folders/*/*/X/com.google.Chrome.code_sign_clone/*", "/private/tmp/npm-cache-*/_cacache"
NPM_NUNCA, NPM_VIVOS = ("_npx", "_logs"), ("npm install", "npm ci", "npm i ")  # _npx: Desktop Commander
NPM_MINIMO_MB, GRADLE_LIBRE_GB, LOG_MAXIMO_MB, CONSERVA_BYTES = 500, 6.0, 50, 3_000_000
GRADLE = ("~/.gradle/caches", "~/.gradle/wrapper/dists", "~/.gradle/daemon")
# RAM1031B: los respaldos viejos de emergencia de Hermes viajan al Drive y SÓLO tras copia verificada
# (tamaño + sha256) se sueltan de la Mac; el más reciente y el state.db vivo jamás se tocan.
RESPALDO = "~/.hermes/state.db.pre-update-emergency-*.bak"
RESPALDO_PREFIJO, RESPALDO_SUFIXO = "state.db.pre-update-emergency-", ".bak"
DRIVE_RAIZ = "/Volumes/GoogleDrive/My Drive/StarSeed-respaldos-mac/hermes"
DRIVE_TOPE_S = 10  # el Drive a veces se cuelga («fts_read: Operation timed out»): ls con tope de 10 s
LOGS = ("~/.hermes/logs/*.log", "~/Documents/IA 1.58 bit/backend/bitnet-server.log")
VERSIONES = (("~/.local/share/claude/versions/*", "~/.local/bin/claude"),  # (versiones, enlace a la de uso)
             ("~/.codex/packages/standalone/releases/*", "~/.codex/packages/standalone/current"))
EJECUTABLE_CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"  # exacto: un ayudante no llega
_MES = {"Jan": 1, "Feb": 2, "Mar": 3, "Apr": 4, "May": 5, "Jun": 6,
        "Jul": 7, "Aug": 8, "Sep": 9, "Oct": 10, "Nov": 11, "Dec": 12}

#: (TMP1205B · a) carpeta de temporales de pruebas del usuario: «tmp» + 8 alfanuméricos o guion bajo
TEMP_PRUEBAS = re.compile(r"^tmp[a-z0-9_]{8}$")
#: Prefijos de archivos/carpetas que nuestras pruebas generan: contenido sintético, no datos reales
PREFIJOS_PRUEBAS = ("maggabox", "capas_privadas", "potenciar-pruebas", "cupo-codex", "memvid-origen")
#: Más de 12 h sin tocar: candidata a borrar
EDAD_PRUEBAS_S = 12 * 3600
#: Tamaño «redondo» en MiB (múltiplo entero de 2^20 bytes)
MIB = 1 << 20
#: (ALM1222B) Cada arranque de opencode deja una biblioteca de 4,8 MB en el temporal y nadie la borra: el 22-12
#: había 1 211. Solo ese nombre exacto (punto, 16 hexadecimales, ocho ceros) y con más de 6 h.
DYLIB_OPENCODE = re.compile(r"^\.[0-9a-f]{16}-0{8}\.dylib$")
EDAD_DYLIB_S = 6 * 3600
#: Temporal del usuario (respeta TMPDIR; es donde quedan las tmp* de las pruebas)
TEMP_USUARIO = tempfile.gettempdir()


# ── (TMP1205B · a) temporales de pruebas ───────────────────────────────────────


def _es_nombre_prueba(nombre):  # PURA
    return any(nombre.startswith(p) for p in PREFIJOS_PRUEBAS)


def _tamano_redondo(tamano_bytes):  # PURA
    return tamano_bytes % MIB == 0


def _archivo_sintetico(nombre, tamano_bytes):  # PURA
    """Un archivo es sintético de pruebas si lleva un prefijo conocido o pesa un entero de MiB."""
    return _es_nombre_prueba(nombre) or _tamano_redondo(tamano_bytes)


def _contenido_sintetico(ruta, listar_fn, tamano_archivo_fn):  # PURA con inyectados
    """True si la carpeta está vacía o todo su árbol es sintético de pruebas.

    None si algo no se puede leer: ante la duda no se borra."""
    try:
        pila = [ruta]
        while pila:
            actual = pila.pop()
            try:
                entradas = listar_fn(actual)
            except OSError:
                return None
            for nombre in (entradas or []):
                hijo = os.path.join(actual, nombre)
                try:
                    es_dir = os.path.isdir(hijo)
                except OSError:
                    return None
                if es_dir:
                    pila.append(hijo)
                else:
                    try:
                        tam = tamano_archivo_fn(hijo)
                    except OSError:
                        return None
                    if tam is None or not _archivo_sintetico(nombre, tam):
                        return False
    except OSError:
        return None
    return True


def temporales_de_pruebas(candidatas, mtime_fn, ahora, proceso_vivo,
                          listar_fn, tamano_archivo_fn, tamano_mb):  # PURA con inyectados
    """Carpetas `tmp[a-z0-9_]{8}` del temporal del usuario, más de 12 h, sin nadie abierto y cuyo
    contenido está vacío o es sintético de pruebas → acciones «borrar». Devuelve cuánto liberan (mb)."""
    acciones = []
    referencia = ahora or 0.0
    for r in (candidatas or []):
        nombre = os.path.basename(str(r))
        if not TEMP_PRUEBAS.match(nombre):
            continue
        try:
            m = mtime_fn(r)
        except OSError:
            continue
        if m is None or referencia - m <= EDAD_PRUEBAS_S:
            continue
        if proceso_vivo(r):
            continue
        if _contenido_sintetico(r, listar_fn, tamano_archivo_fn) is not True:
            continue
        acciones.append({
            "accion": "borrar", "ruta": r,
            "mb": round(max(tamano_mb(r), 0.0), 1),
            "por_que": ("temporal de pruebas de más de 12 h (vacío o sintético de pruebas, "
                        "sin nadie abierto)"),
            "temporal_pruebas": True,
        })
    return acciones


def bibliotecas_de_opencode(candidatas, mtime_fn, ahora, tamano_mb):  # PURA con inyectados
    """(ALM1222B) Bibliotecas que opencode extrae en cada arranque, de más de 6 h → acciones «borrar».
    Un proceso que aún la tuviera cargada sigue funcionando: el sistema guarda el archivo hasta que lo suelta."""
    acciones = []
    for r in candidatas or []:
        if not DYLIB_OPENCODE.match(os.path.basename(str(r))):
            continue
        try:
            m = mtime_fn(r)
        except OSError:
            continue
        if m is None or ahora - m <= EDAD_DYLIB_S:
            continue
        acciones.append({"accion": "borrar", "ruta": r, "mb": round(max(tamano_mb(r), 0.0), 1),
                         "por_que": "biblioteca temporal de un arranque de opencode de hace más de 6 h"})
    return acciones


def carpetas_temporales(temp_usuario=None, comun="/private/tmp"):
    """Temporal del usuario y /private/tmp, con ruta real y sin repetir (las pruebas dejan restos en los dos)."""
    rutas = []
    for r in (temp_usuario or tempfile.gettempdir(), comun):
        real = os.path.realpath(r)
        if os.path.isdir(real) and real not in rutas:
            rutas.append(real)
    return rutas


def vetada(ruta):  # PURA: la lista negra, y nunca una ruta relativa ni con «..»
    r = str(ruta)
    return not r.startswith("/") or ".." in r.split("/") or any(n in r for n in LISTA_NEGRA)


def _lstart_a_epoch(texto):  # PURA
    """«Tue Oct 28 03:24:17 2026» (lstart de ps) → epoch LOCAL de ese arranque; None si no se entiende."""
    partes = texto.split()
    if len(partes) != 5 or partes[1] not in _MES:
        return None
    try:
        h, m, s = (int(x) for x in partes[3].split(":"))
        return time.mktime((int(partes[4]), _MES[partes[1]], int(partes[2]), h, m, s, 0, 0, -1))
    except (ValueError, OverflowError):
        return None


def inicio_chrome_de_ps(texto):  # PURA
    """Salida completa de `ps -axo pid=,lstart=,comm=` → (inicio, vivo).

    inicio = epoch del Chrome principal MÁS VIEJO (ejecutable exactamente EJECUTABLE_CHROME; los
    ayudantes, crashpad y el actualizador no llegan), None si no se leyó ninguna fecha. vivo = True
    solo si hay algún proceso con ese ejecutable; si el ps no salió (None) no se sabe: vivo=True,
    que es «ante la duda no se borra».
    """
    if texto is None:
        return None, True
    posibles = []
    for l in texto.splitlines():
        partes = l.split(None, 6)
        if len(partes) == 7 and partes[6] == EJECUTABLE_CHROME:
            posibles.append(" ".join(partes[1:6]))
    fechas = [f for f in (_lstart_a_epoch(p) for p in posibles) if f is not None]
    return (min(fechas), True) if fechas else (None, bool(posibles))


def clones_de_chrome_a_borrar(clones, inicio_chrome_mas_viejo):  # PURA
    """[(ruta, mtime)] de los clones de firma de Chrome y el arranque del Chrome principal más viejo
    → rutas que corresponden borrar. Sin Chrome vivo (None) van TODOS; con Chrome vivo, solo los de
    ANTES de su arranque −60 s (los suyos se conservan: los borrados suelen ser de matanzas nocturnas).
    Una ruta vetada nunca se devuelve."""
    limpios = [(r, m) for r, m in clones if not vetada(r)]
    if inicio_chrome_mas_viejo is None:
        return [r for r, _ in limpios]
    return [r for r, m in limpios if m < inicio_chrome_mas_viejo - 60]


def _con_fecha(rutas, mtime_fn):
    """[(ruta, mtime)]; una cosa cuya fecha no se pueda leer se omite (ante la duda no se borra)."""
    salida = []
    for r in rutas:
        try:
            f = mtime_fn(r)
        except OSError:
            continue
        if f is not None:
            salida.append((r, f))
    return salida


def mas_viejo(respaldos):  # PURA
    """[(ruta, mtime)] de los respaldos de emergencia → la ruta del MÁS VIEJO (esa viaja al Drive).
    Con uno solo no hay viaje: ese es, a la vez, «el más reciente», y el reciente nunca se toca."""
    if len(respaldos) < 2:
        return None
    return min(respaldos, key=lambda rm: rm[1])[0]


def respaldo_llevable(ruta):  # PURA: un .bak de emergencia ABSOLUTO SÍ puede viajar; nada más
    """El state.db vivo, sus -wal y cualquier otra cosa no cuadran. La LISTA_NEGRA sigue ganando
    para BORRAR (mirar `aplicar`); llevar al Drive es la única excepción, acotada a este patrón."""
    r = str(ruta)
    n = os.path.basename(r)
    return (r.startswith("/") and ".." not in r.split("/")
            and n.startswith(RESPALDO_PREFIJO) and n.endswith(RESPALDO_SUFIXO)
            and len(n) > len(RESPALDO_PREFIJO) + len(RESPALDO_SUFIXO))


def copia_verificada(origen, destino, tamano_fn, sha_fn):  # PURA con tamaño y sha inyectados
    """La copia del Drive vale solo si pesa EXACTO y huele (sha256) igual que el origen, y nada de 0
    bytes. Ante cualquier fallo (Drive dormido, lectura corta): False, y de la Mac no baja nada."""
    try:
        peso = tamano_fn(origen)
        return bool(peso) and peso == tamano_fn(destino) and str(sha_fn(origen)) == str(sha_fn(destino))
    except OSError:
        return False


def plan(libre_gb, existe, tamano_mb, proceso_vivo, enlace_destino,
         clones=None, inicio_chrome_mas_viejo=None, respaldos=None, drive_vivo=None):
    """PURA. [{accion: "borrar"|"recortar"|"al_drive", ruta, mb, por_que}]. `existe(patron)` → rutas;
    `proceso_vivo(texto)` → ¿algún proceso lo nombra o tiene algo abierto bajo esa ruta?;
    `enlace_destino(e)` → ruta real o None. `clones` = [(ruta, mtime)] de los clones de firma de
    Chrome y `inicio_chrome_mas_viejo` = epoch (o None); con `clones` None no se sabe nada de ellos
    y no se toca ninguno. `respaldos` = [(ruta, mtime)] de los .bak de emergencia de Hermes; SOLO si
    además el Drive responde (`drive_vivo`) sale el paso «al_drive» con el MÁS VIEJO (la copia se
    verifica con tamaño y sha256 antes de soltar; ver `llevar_al_drive`); con `respaldos` None, nada."""
    acciones = []

    def poner(accion, ruta, mb, por_que):
        if not vetada(ruta) and all(a["ruta"] != ruta for a in acciones):
            acciones.append({"accion": accion, "ruta": ruta, "mb": round(max(mb, 0.0), 1), "por_que": por_que})
    if clones is not None:
        for r in clones_de_chrome_a_borrar(clones, inicio_chrome_mas_viejo):
            poner("borrar", r, tamano_mb(r), "clon de firma de Chrome anterior al Chrome vivo (clon APFS: libera quizá menos)")
    for r in existe(NPM) if not any(proceso_vivo(p) for p in NPM_VIVOS) else []:
        mb = 0.0 if any(n in r for n in NPM_NUNCA) else tamano_mb(r)
        if mb > NPM_MINIMO_MB:
            poner("borrar", r, mb, "caché de npm de más de %d MB (npm la rehace)" % NPM_MINIMO_MB)
    if libre_gb is not None and libre_gb < GRADLE_LIBRE_GB and not proceso_vivo("gradle"):
        for r in (r for p in GRADLE for r in existe(p)):
            poner("borrar", r, tamano_mb(r), "Gradle parado y menos de %g GB libres (se rehace)" % GRADLE_LIBRE_GB)
    for r, mb in ((r, tamano_mb(r)) for p in LOGS for r in existe(p)):
        if mb > LOG_MAXIMO_MB:
            poner("recortar", r, mb - CONSERVA_BYTES / 2 ** 20, "registro de %d MB: quedan sus últimos 3 MB" % mb)
    for patron, enlace in VERSIONES:
        destino, rs = enlace_destino(enlace), existe(patron)
        uso = [r for r in rs if destino and (destino == r or destino.startswith(r.rstrip("/") + "/"))]
        for r in rs if uso else []:  # sin saber cuál de ESTAS está en uso no se toca ninguna
            if r not in uso and not proceso_vivo(r):
                poner("borrar", r, tamano_mb(r), "versión vieja sin procesos (en uso: %s)" % os.path.basename(destino))
    # (TMP1205B · a) temporales de pruebas del usuario
    # (ALM1222B) Con rutas ABSOLUTAS: hasta el 22-12 iban solo los nombres, `vetada` rechaza toda ruta
    # relativa y la limpieza no borraba nada (1 807 carpetas del 19-12 seguían en /private/tmp).
    ahora = time.time()
    listar = lambda r: os.listdir(r) if os.path.isdir(r) else []
    tamano_archivo = lambda r: os.path.getsize(r) if os.path.isfile(r) else 0
    entradas = []
    for carpeta in carpetas_temporales():
        try:
            entradas += [os.path.join(carpeta, n) for n in os.listdir(carpeta)]
        except OSError:
            continue
    propias = [r for r in entradas if TEMP_PRUEBAS.match(os.path.basename(r))
               and os.path.isdir(r) and not os.path.islink(r)]
    tb_acciones = temporales_de_pruebas(
        propias, os.path.getmtime, ahora, proceso_vivo, listar, tamano_archivo, tamano_mb
    ) + bibliotecas_de_opencode(entradas, os.path.getmtime, ahora, lambda r: os.path.getsize(r) / MIB)
    for a in tb_acciones:
        poner(a["accion"], a["ruta"], a["mb"], a["por_que"])
    # el paso «al Drive»: borrarlos JAMÁS (lista negra), pero el viejo viaja con copia verificada;
    # por eso este paso no pasa por `poner` ni por `vetada` (el patrón se acota en respaldo_llevable)
    if respaldos is not None and drive_vivo:
        viejo = mas_viejo(respaldos)
        if respaldo_llevable(viejo or ""):
            mb = tamano_mb(viejo)
            if mb > 0 and all(a["ruta"] != viejo for a in acciones):
                acciones.append({"accion": "al_drive", "ruta": viejo, "mb": round(mb, 1),
                                 "por_que": "respaldo de emergencia viejo (2,2 GB): al Drive con copia "
                                            "verificada por tamaño y sha256 antes de soltar; el más reciente "
                                            "y el state.db vivo, nunca"})
    return acciones


def aplicar(acciones, borrar_fn, recortar_fn, llevar_fn=None):
    """Ejecuta el plan con las funciones dadas; una ruta que falla no para las demás. Devuelve SOLO lo hecho.
    «al_drive» sólo con `llevar_fn` (el copiado, inyectado) y solo sobre un .bak de emergencia absoluto;
    el resto de la lista negra sigue vetado con más motivo: BORRAR un respaldo no pasa nunca."""
    fns = {"borrar": borrar_fn, "recortar": recortar_fn, "al_drive": llevar_fn}

    def cabe(a):  # borrar/recortar fuera de la lista negra; «al_drive» SOLO sobre un .bak de emergencia
        accion, ruta = a.get("accion"), a.get("ruta", "")
        return (accion in fns and fns[accion] is not None
                and (respaldo_llevable(ruta) if accion == "al_drive" else not vetada(ruta)))

    hecho = []
    for a in (a for a in acciones if cabe(a)):
        try:
            fns[a["accion"]](a["ruta"])
            hecho.append(a)
        except Exception:
            continue
    return hecho


def resumen(hecho):
    """PURA. Una línea con los MB liberados y, para que quede anotado, cada ruta tocada."""
    def verbo(accion):
        return {"borrar": "borré", "al_drive": "llevé al Drive"}.get(accion, "recorté")
    cada = "; ".join("%s %s ≈%d MB" % (verbo(a["accion"]), a["ruta"], a["mb"]) for a in hecho[:12])
    if len(hecho) > 12:  # (ALM1222B) los temporales pueden ser cientos: el aviso no los nombra uno a uno
        cada += "; y %d más ≈%d MB" % (len(hecho) - 12, sum(a["mb"] for a in hecho[12:]))
    return "liberados ≈%d MB según du, fuera de la lista blanca de Genesis: %s" % (sum(a["mb"] for a in hecho), cada)


def borrar(ruta):
    if vetada(ruta):
        raise ValueError("en la lista negra: %s" % ruta)
    (shutil.rmtree if os.path.isdir(ruta) and not os.path.islink(ruta) else os.remove)(ruta)


def recortar(ruta, abrir=open, conservar=CONSERVA_BYTES):
    """Deja sus últimos `conservar` bytes EN SITIO (mismo inodo: quien escribe sigue). Devuelve lo quitado."""
    if vetada(ruta):
        raise ValueError("en la lista negra: %s" % ruta)
    with abrir(ruta, "r+b") as f:
        total = f.seek(0, os.SEEK_END)
        if total > conservar:
            f.seek(total - conservar)
            cola = f.read(conservar)
            f.seek(0)
            f.truncate(f.write(cola))
        return max(total - conservar, 0)


def _correr(orden, ok=(0,), tope_s=60):
    try:  # None = no se pudo saber (falta, se colgó o falló)
        r = subprocess.run(orden, capture_output=True, text=True, timeout=tope_s)
        return r.stdout if r.returncode in ok else None
    except (OSError, subprocess.SubprocessError):
        return None


def drive_responde(correr=_correr, raices=(DRIVE_RAIZ,)):  # PURA con `correr` inyectado
    """La raíz del Drive montada que se sabe LISTAR (ls con tope de 10 s en el real), o None: ante un
    Drive cogido («fts_read: Operation timed out») no viaja ningún respaldo ni se suelta ninguno."""
    for r in raices:
        if correr(["ls", r], ok=(0,), tope_s=DRIVE_TOPE_S) is not None:
            return r
    return None


def _sha256(ruta, abrir=open):  # REAL, por trozos de 1 MB: un respaldo de 2,2 GB no cabe en memoria
    h = hashlib.sha256()
    with abrir(ruta, "rb") as f:
        for trozo in iter(lambda: f.read(1 << 20), b""):
            h.update(trozo)
    return h.hexdigest()


def llevar_al_drive(ruta, raiz=None, copiar=shutil.copy2, tamano_fn=os.path.getsize, sha_fn=_sha256,
                    quitar=os.remove):
    """REAL (el copiado, inyectado en las pruebas). Copia `ruta` a «My Drive/StarSeed-respaldos-mac/
    hermes/», verifica tamaño y sha256 y SÓLO entonces la quita de la Mac. Devuelve el destino, o
    None si nada viaja (no es un .bak de emergencia, el Drive no responde o la copia no verificó)."""
    if not (respaldo_llevable(ruta) and (raiz := raiz or drive_responde())):
        return None
    destino = None
    try:
        destino = raiz + "/" + os.path.basename(ruta)
        copiar(ruta, destino)
        if copia_verificada(ruta, destino, tamano_fn, sha_fn):
            quitar(ruta)
            return destino
    except OSError:  # copia cortada o Drive que se duerme a mitad: nada sale de la Mac
        pass
    return None


def recoger(libre_gb, home=None, glob_fn=glob.glob, correr=_correr, es_enlace=os.path.islink,
            ruta_real=os.path.realpath, mtime_fn=os.path.getmtime, drive_fn=drive_responde):
    # lo que `plan` necesita, mirado aquí: plan(**recoger(libre))
    home = home or os.path.expanduser("~")
    ruta = lambda p: home + p[1:] if p.startswith("~") else p  # noqa: E731
    ps = correr(["ps", "axww", "-o", "command="]) or None
    inicio_ch, vivo_ch = inicio_chrome_de_ps(correr(["ps", "-axo", "pid=,lstart=,comm="]))
    lsof = [correr(["lsof", "-nP", "-Fn", "+D", ruta_real(os.path.dirname(ruta(p)))], ok=(0, 1)) for p, _ in VERSIONES]
    abiertos = None if None in lsof else [x[1:] for s in lsof for x in s.splitlines() if x.startswith("n")]

    def proceso_vivo(texto):  # sin saber qué corre, nada que dependa de ello se borra
        return ps is None or (abiertos is None and texto.startswith("/")) or texto in ps or any(
            p == texto or p.startswith(texto.rstrip("/") + "/") for p in abiertos or [])

    def tamano_mb(r):  # du sale con 1 si algo dentro no se puede leer, pero da el total
        partes = (correr(["du", "-sk", r], ok=(0, 1)) or "").split()
        return int(partes[0]) / 1024 if partes and partes[0].isdigit() else 0.0

    def existe(patron):  # rutas reales (como lsof y el enlace), pero nada que pase por un enlace simbólico:
        p = ruta(patron)  # ni la ruta lo es, ni su ruta real sale de la carpeta fija del patrón (sin resolver)
        fija = os.path.dirname(p[:min([p.index(c) for c in "*?[" if c in p] or [len(p)])]).rstrip("/")
        return sorted({ruta_real(x) for x in glob_fn(p) if not es_enlace(x) and ruta_real(x).startswith(fija + "/")})
    # los clones de firma: si no hay Chrome vivo (o leímos su arranque) se recogen con fecha; si
    # vive y no se sabe cuándo empezó, NO se recoge ninguno, que es «ante la duda no se borra».
    # (nunca `pgrep -l/-fl` ni `ps -E`: en macOS imprimen el entorno)
    clones = ([] if vivo_ch and inicio_ch is None
              else _con_fecha(existe(CHROME), mtime_fn))
    # los respaldos de emergencia de Hermes y si el Drive responde («persona a la vista» antes de viajar a la nube)
    respaldos = _con_fecha(existe(RESPALDO), mtime_fn)  # con fecha ilegible, ese respaldo no viaja
    return {"libre_gb": libre_gb, "existe": existe, "tamano_mb": tamano_mb, "proceso_vivo": proceso_vivo,
            "enlace_destino": lambda e: ruta_real(ruta(e)) if es_enlace(ruta(e)) else None,
            "clones": clones, "inicio_chrome_mas_viejo": inicio_ch,
            "respaldos": respaldos, "drive_vivo": bool(drive_fn())}
