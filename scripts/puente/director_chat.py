#!/usr/bin/env python3
"""Chat Director de Genesis: biblioteca y línea de órdenes (solo estándar)."""

import argparse
import collections
import contextlib
import fcntl
import json
import os
import re
import sys
import tempfile
import threading
import time
import uuid
from datetime import datetime, timezone
from pathlib import Path

#: El mismo orden que `CANALES` de `src/lib/mando/chat-director-tipos.ts`: una prueba de
#: cada lado (`test_director_presidente.py` y `chat-director-canales.test.ts`) falla si se separan.
CANALES = (
    "mando",
    "director-presidente",
    "claude-cowork",
    "claude-mac",
    "hermes",
    "telegram",
    "chatgpt",
    "antigravity",
    "ide",
    "terminal",
)
CANALES_BANDEJA = ("claude-cowork", "antigravity", "ide", "terminal")
ESTADOS_ENTREGA = ("pendiente", "entregado", "respondido", "fallo")
MAX_TEXTO = 20000
LECTURA_BYTES = 256 * 1024

_PATRONES = [
    re.compile(r"sk-[A-Za-z0-9_\-]{8,}"),
    re.compile(r"gh[pousr]_[A-Za-z0-9]{8,}"),
    re.compile(r"AIza[0-9A-Za-z_\-]{10,}"),
    re.compile(r"hf_[A-Za-z0-9]{8,}"),
    re.compile(r"gsk_[A-Za-z0-9_\-]{8,}"),
    re.compile(r"eyJ[A-Za-z0-9_\-]+\.[A-Za-z0-9_\-]+\.[A-Za-z0-9_\-]+"),
    re.compile(r"Bearer\s+[A-Za-z0-9_\-\.]{8,}", re.IGNORECASE),
    re.compile(r"https://[A-Za-z0-9\-\.]+\.trycloudflare\.com\S*"),
]


def _raiz(raiz=None):
    if raiz is not None:
        return Path(raiz)
    return Path(
        os.environ.get(
            "STARSEED_ROOT", str(Path.home() / "Documents" / "starseed-os-main")
        )
    )


def _directorio(raiz=None):
    return _raiz(raiz) / "starseed_memory_root" / "mando" / "director"


#: (2026-10-08) El Chat Director de Alex recibió «Flujo falló: f1 · Ejecución: e1 · Error: error»
#: (`flujos/test_servicio.py` llamaba a la `publicar` de verdad) y, medido en la carpeta real,
#: «Reparación automática · RM6» y «Eslabón roto reparado · CAMR1005Db → CAMR1005Dc» (las pruebas
#: de `desatascar.py` no parchean `publicar`): una prueba sin `raiz=` escribe en la carpeta REAL
#: (`~/Documents/starseed-os-main/…/director/`) porque `_raiz()` cae al valor por defecto. Aquí se
#: fijan, AL IMPORTAR, las carpetas reales: una prueba que redirige con `raiz=` o con
#: `STARSEED_ROOT` (después de importar) a una carpeta temporal sigue escribiendo; la que no
#: redirige no llega al chat de Alex. El canal común (`puente.decir`) tiene la misma guarda.
_DIRECTORIOS_REALES = tuple(
    {
        str(_directorio()),
        str(Path.home() / "Documents" / "starseed-os-main" / "starseed_memory_root" / "mando" / "director"),
    }
)

#: Caché en memoria para agrupación de avisos de directores idénticos (DIR1124A).
#: Clave: (raiz_norm, de, canal, texto) -> {id, agrupado, ultimo_texto, ultima_hora}
_ULTIMO_DIRECTOR = {}


def _normalizar_raiz(raiz):
    """Normaliza la raíz para usarla en claves de caché."""
    if raiz is None:
        return "default"
    return os.path.abspath(str(raiz))


def en_pruebas():
    """True si este proceso es una prueba (pytest o un runner de unittest en marcha).

    `STARSEED_CHAT_EN_PRUEBAS=1` lo desactiva (una prueba que de verdad quiere escribir en el
    chat real). OJO: no basta `"unittest" in sys.modules`: `medidor_http_json.py` hace
    `import unittest.mock` al importarse (producción, `medidores_credito.py`) y cualquier
    servicio que lo trajera dejaría de publicar en silencio. Un runner de unittest registra su
    resultado en `unittest.signals._results` mientras ejecuta; eso sí distingue una prueba.
    """
    import sin_red_en_pruebas as SIN_RED
    return SIN_RED.en_pruebas()


def _es_chat_real(ruta):
    """True si `ruta` cae dentro de la carpeta REAL del Chat Director (y no es temporal)."""
    destino = os.path.abspath(str(ruta))
    temporal = os.path.abspath(tempfile.gettempdir())
    if destino == temporal or destino.startswith(temporal + os.sep):
        return False
    return any(
        destino == real or destino.startswith(real + os.sep)
        for real in map(os.path.abspath, _DIRECTORIOS_REALES)
    )


def _chat(raiz=None):
    return _directorio(raiz) / "chat.jsonl"


def _bandejas(raiz=None):
    return _directorio(raiz) / "bandeja"


def tachar(texto):
    """Sustituye por «[oculto]» todo lo que parezca una clave."""
    for patron in _PATRONES:
        texto = patron.sub("[oculto]", texto)
    return texto


def _ahora_iso():
    return datetime.now(timezone.utc).astimezone().isoformat()


_IDS_RECIENTES = collections.deque(maxlen=1000)
_CERROJO_IDS = threading.Lock()


def _nuevo_id():
    """`md-<ms>-<4 hex>` (formato que validan la web y el puente), sin repetir los recientes del proceso."""
    with _CERROJO_IDS:
        while True:
            nuevo = "md-%d-%s" % (int(time.time() * 1000), uuid.uuid4().hex[:4])
            if nuevo not in _IDS_RECIENTES:
                _IDS_RECIENTES.append(nuevo)
                return nuevo


_CERROJOS_LOCAL = threading.local()


@contextlib.contextmanager
def _cerrojo(ruta):
    """Cerrojo exclusivo entre procesos y hilos sobre `<archivo>.lock` (reentrante en el mismo hilo).

    Lo usan `publicar`/`entrega` (vía `_anadir`) y `rotar`: mientras rota nadie añade, y una
    línea añadida mientras tanto no se pierde.
    """
    ruta = Path(ruta)
    candado = ruta.with_name(ruta.name + ".lock")
    abiertos = getattr(_CERROJOS_LOCAL, "abiertos", None)
    if abiertos is None:
        abiertos = _CERROJOS_LOCAL.abiertos = {}
    clave = str(candado)
    if clave in abiertos:
        abiertos[clave][1] += 1
        try:
            yield
        finally:
            abiertos[clave][1] -= 1
        return
    candado.parent.mkdir(parents=True, exist_ok=True)
    fd = os.open(str(candado), os.O_RDWR | os.O_CREAT, 0o644)
    try:
        fcntl.flock(fd, fcntl.LOCK_EX)
        abiertos[clave] = [fd, 1]
        try:
            yield
        finally:
            abiertos.pop(clave, None)
            fcntl.flock(fd, fcntl.LOCK_UN)
    finally:
        os.close(fd)


def _anadir(ruta, registros, con_cerrojo=True):
    # (2026-10-08) Único punto por el que `publicar`, `entrega` y las bandejas escriben: una
    # prueba nunca añade nada al chat real de Alex (ver `_DIRECTORIOS_REALES`).
    if en_pruebas() and _es_chat_real(ruta):
        return
    ruta.parent.mkdir(parents=True, exist_ok=True)
    with (_cerrojo(ruta) if con_cerrojo else contextlib.nullcontext()):
        with open(ruta, "a", encoding="utf-8") as f:
            fcntl.flock(f, fcntl.LOCK_EX)
            try:
                for r in registros:
                    f.write(json.dumps(r, ensure_ascii=False) + "\n")
            finally:
                fcntl.flock(f, fcntl.LOCK_UN)


#: (DIR1212 AG3) Un aviso automático (rol sistema/director, tipo «aviso») con el mismo `de` y el
#: mismo comienzo de texto que otro de los últimos 30 min no añade línea: se cuenta aparte.
AVISO_REPETIDO_S = 30 * 60
AVISO_COMIENZO = 80
_TOPE_AVISOS_REPETIDOS = 300


def _es_automatico_sin_entrega(rol, tipo):
    """Lo que publica el sistema (rol «sistema», «director», «agente») no se entrega a
    ningún canal: solo el mensaje de una persona (rol «alex») gasta llamadas a Hermes/Claude."""
    return rol != "alex"


def _es_aviso_automatico(rol, tipo):
    return tipo == "aviso" and rol in ("sistema", "director")


def _ruta_avisos_repetidos(raiz=None):
    return _directorio(raiz) / "avisos-repetidos.json"


def _registrar_repetido(raiz, mensaje, ahora=None):
    """Si es repetido, suma al contador y devuelve el mensaje agrupado; si no, lo anota y da None.

    Se llama con el cerrojo del chat tomado. Nunca lanza: ante un archivo ilegible se publica.
    """
    ahora = time.time() if ahora is None else ahora
    ruta = _ruta_avisos_repetidos(raiz)
    try:
        try:
            datos = json.loads(ruta.read_text(encoding="utf-8"))
            if not isinstance(datos, dict):
                datos = {}
        except (OSError, ValueError):
            datos = {}
        clave = "%s|%s" % (mensaje["de"], mensaje["texto"][:AVISO_COMIENZO])
        previo = datos.get(clave)
        hora = datetime.fromtimestamp(ahora).strftime("%H:%M")
        if isinstance(previo, dict) and ahora - float(previo.get("t", 0)) < AVISO_REPETIDO_S:
            previo["n"] = int(previo.get("n", 1)) + 1
            previo["ultimo"] = _ahora_iso()
            repetido = {
                "id": previo["id"],
                "t": previo["ultimo"],
                "de": mensaje["de"],
                "rol": mensaje["rol"],
                "tipo": mensaje["tipo"],
                "texto": "×%d, último a las %s" % (previo["n"], hora),
                "canal": mensaje["canal"],
                "agrupado": previo["n"],
                "texto_original": mensaje["texto"],
            }
        else:
            datos[clave] = {"id": mensaje["id"], "t": ahora, "n": 1, "ultimo": mensaje["t"]}
            repetido = None
        if len(datos) > _TOPE_AVISOS_REPETIDOS:
            for k in sorted(datos, key=lambda c: float(datos[c].get("t", 0)))[: len(datos) - _TOPE_AVISOS_REPETIDOS]:
                datos.pop(k, None)
        ruta.parent.mkdir(parents=True, exist_ok=True)
        tmp = ruta.with_name(ruta.name + ".tmp")
        tmp.write_text(json.dumps(datos, ensure_ascii=False, indent=1), encoding="utf-8")
        os.replace(str(tmp), str(ruta))
        return repetido
    except Exception:  # noqa: BLE001 — contar repetidos nunca impide publicar
        return None


def publicar(
    texto,
    de,
    rol="director",
    tipo="informe",
    canal="mando",
    canales=None,
    modelo=None,
    responde_a=None,
    tarea=None,
    uso=None,
    raiz=None,
    sintesis=False,
    eleccion=None,
    solo_historial=False,
    canales_explicitos=False,
):
    """Publica un mensaje y deja copia en las bandejas que corresponda.

    (DIR1111G) `sintesis=True` marca la respuesta principal de un director (destaca en la
    pestaña «Dirección»); `eleccion` solo la pone el Director presidente: quién contestó y
    por qué. Los dos son opcionales: las líneas sin ellos se leen igual que siempre.

    (DIR1124A) Avisos de director idénticos (mismo `de`, `rol=director`, `tipo=informe`,
    `canal`, `texto`) no se vuelven a publicar: se agrupan devolviendo el mismo `id` con
    contador `agrupado` y texto «×N, último a las HH:MM».

    (DIR1212 AG3) Los avisos automáticos (rol «sistema», o tipo «aviso» de un director/agente) no
    llevan `canales` de entrega —solo el mensaje de una persona los lleva—, salvo
    `canales_explicitos=True` (la orden `publicar --a …` de la línea de órdenes). Un aviso (rol sistema/director, tipo «aviso»)
    repetido en 30 min no añade línea: ver `_registrar_repetido`.
    """
    if rol not in ("alex", "director", "agente", "sistema"):
        raise ValueError("rol no válido: %s" % rol)
    if canal not in CANALES:
        raise ValueError("canal no válido: %s" % canal)
    if not canales_explicitos and _es_automatico_sin_entrega(rol, tipo):
        canales = None

    # DIR1124A: Agrupación de avisos de directores idénticos
    texto_limpio = tachar(texto or "")[:MAX_TEXTO]
    raiz_norm = _normalizar_raiz(raiz)
    clave = (raiz_norm, de, canal, texto_limpio) if rol == "director" and tipo == "informe" else None
    if clave is not None:
        ahora_iso = _ahora_iso()
        hora_corta = datetime.fromisoformat(ahora_iso).strftime("%H:%M")
        previo = _ULTIMO_DIRECTOR.get(clave)
        if previo is not None:
            # Mismo aviso: incrementar contador y devolver mensaje actualizado (sin escribir en chat)
            nuevo_agrupado = previo["agrupado"] + 1
            mensaje_actualizado = {
                "id": previo["id"],
                "t": ahora_iso,
                "de": de,
                "rol": rol,
                "tipo": tipo,
                "texto": "×%d, último a las %s" % (nuevo_agrupado, hora_corta),
                "canal": canal,
                "agrupado": nuevo_agrupado,
                "texto_original": texto_limpio,
            }
            if canales:
                mensaje_actualizado["canales"] = list(canales)
            if modelo:
                mensaje_actualizado["modelo"] = modelo
            if responde_a:
                mensaje_actualizado["respondeA"] = responde_a
            if tarea:
                mensaje_actualizado["tarea"] = tarea
            if uso:
                mensaje_actualizado["uso"] = {
                    k: v
                    for k, v in uso.items()
                    if k in ("tokensEntrada", "tokensSalida", "segundos", "coste", "via")
                }
            if sintesis:
                mensaje_actualizado["sintesis"] = True
            if eleccion:
                mensaje_actualizado["eleccion"] = eleccion
            if solo_historial:
                mensaje_actualizado["solo_historial"] = True
            _ULTIMO_DIRECTOR[clave] = {
                "id": previo["id"],
                "agrupado": nuevo_agrupado,
                "ultimo_texto": mensaje_actualizado["texto"],
                "ultima_hora": ahora_iso,
            }
            return mensaje_actualizado
        # Primer aviso de este tipo: guardar en caché
        _ULTIMO_DIRECTOR[clave] = {"id": None, "agrupado": 1, "ultimo_texto": texto_limpio, "ultima_hora": None}

    mensaje = {
        "id": _nuevo_id(),
        "t": _ahora_iso(),
        "de": de,
        "rol": rol,
        "tipo": tipo,
        "texto": texto_limpio,
        "canal": canal,
    }
    # Actualizar caché con el id real asignado
    if clave is not None:
        _ULTIMO_DIRECTOR[clave]["id"] = mensaje["id"]

    if canales:
        mensaje["canales"] = list(canales)
    if modelo:
        mensaje["modelo"] = modelo
    if responde_a:
        mensaje["respondeA"] = responde_a
    if tarea:
        mensaje["tarea"] = tarea
    if uso:
        mensaje["uso"] = {
            k: v
            for k, v in uso.items()
            if k in ("tokensEntrada", "tokensSalida", "segundos", "coste", "via")
        }
    if sintesis:
        mensaje["sintesis"] = True
    if eleccion:
        mensaje["eleccion"] = eleccion
    if solo_historial:
        mensaje["solo_historial"] = True
    ruta_chat = _chat(raiz)
    vetado = en_pruebas() and _es_chat_real(ruta_chat)  # una prueba no toca la carpeta real (ni su cerrojo)
    with (contextlib.nullcontext() if vetado else _cerrojo(ruta_chat)):
        if _es_aviso_automatico(rol, tipo) and not vetado:
            repetido = _registrar_repetido(raiz, mensaje)
            if repetido is not None:
                return repetido
        entregas = []
        for destino in canales or []:
            if destino not in CANALES_BANDEJA:
                continue
            _anadir(_bandejas(raiz) / ("%s.jsonl" % destino), [mensaje], con_cerrojo=False)
            entregas.append(
                {
                    "tipo": "entrega",
                    "de_id": mensaje["id"],
                    "canal": destino,
                    "estado": "pendiente",
                    "t": _ahora_iso(),
                }
            )
        _anadir(ruta_chat, [mensaje] + entregas)
    if toca_la_puerta(raiz):
        # (IND1029H) Copia del feed al chat compartido; el archivo local manda y nunca lanza.
        publicar_en_puerta(mensaje)
    return mensaje


def entrega(de_id, canal, estado, detalle=None, raiz=None):
    """Registra una entrega; manda el ÚLTIMO de cada (de_id, canal)."""
    if canal not in CANALES:
        raise ValueError("canal no válido: %s" % canal)
    if estado not in ESTADOS_ENTREGA:
        raise ValueError("estado no válido: %s" % estado)
    registro = {
        "tipo": "entrega",
        "de_id": de_id,
        "canal": canal,
        "estado": estado,
        "t": _ahora_iso(),
    }
    if detalle:
        registro["detalle"] = tachar(detalle)
    _anadir(_chat(raiz), [registro])
    return registro


def _epoch_de(registro):
    marca = registro.get("t", "")
    try:
        return datetime.fromisoformat(marca).timestamp() * 1000
    except (ValueError, TypeError):
        pass
    idm = registro.get("id") or registro.get("de_id") or ""
    try:
        return float(idm.split("-")[1])
    except (IndexError, ValueError):
        return 0.0


def _epoch_desde(desde):
    """Acepta epoch en ms, segundos o fecha ISO."""
    if desde is None:
        return None
    if isinstance(desde, (int, float)):
        return float(desde) if desde > 1e11 else float(desde) * 1000
    texto = str(desde).strip()
    try:
        valor = float(texto)
        return valor if valor > 1e11 else valor * 1000
    except ValueError:
        return datetime.fromisoformat(texto).timestamp() * 1000


def _leer_lineas(ruta, solo_cola=False):
    if not ruta.exists():
        return []
    if solo_cola and ruta.stat().st_size > LECTURA_BYTES:
        with open(ruta, "rb") as f:
            f.seek(-LECTURA_BYTES, os.SEEK_END)
            datos = f.read().decode("utf-8", "replace")
        lineas = datos.split("\n")[1:]
    else:
        lineas = ruta.read_text(encoding="utf-8").splitlines()
    registros = []
    for linea in lineas:
        linea = linea.strip()
        if not linea:
            continue
        try:
            registros.append(json.loads(linea))
        except json.JSONDecodeError:
            continue
    return registros


def leer(desde=None, limite=200, raiz=None):
    """Lee los últimos 256 KB del chat y devuelve lo posterior a `desde`."""
    registros = _leer_lineas(_chat(raiz), solo_cola=True)
    corte = _epoch_desde(desde)
    if corte is not None:
        registros = [r for r in registros if _epoch_de(r) > corte]
    registros.sort(key=_epoch_de)
    return registros[-limite:]


# ── Mensajes de persona de las últimas 24 h (DIR1212 AG3) ───────────────────────
# El chat principal se llena de avisos de directores (94 % de las últimas 3000 líneas): los
# 200 últimos registros ya no incluyen un mensaje de Maggasukha de hace un par de horas, y el
# rescate del Director presidente (ventana de 24 h) no lo ve. Esta lectura recorre el archivo
# DESDE EL FINAL, por bloques, hasta cubrir la ventana, y devuelve solo lo que importa para
# contestar: mensajes de rol «alex», sus `entrega` y los registros que los contestan.

VENTANA_PERSONA_S = 24 * 3600
TOPE_PERSONA_BYTES = 32 * 1024 * 1024
_BLOQUE_ATRAS = 1024 * 1024
_CACHE_PERSONA = {}


def _id_respondido(r):
    return r.get("responde_a") or r.get("respondeA")


def _escanear_atras(ruta, corte_ms, tope_bytes):
    """Registros del archivo con tiempo >= `corte_ms`, leyendo del final por bloques.

    Devuelve (registros, tamaño leído hasta el final). Para al ver un bloque entero más viejo
    que el corte, al llegar al principio o al gastar `tope_bytes`.
    """
    registros = []
    with open(ruta, "rb") as f:
        f.seek(0, os.SEEK_END)
        tamano = f.tell()
        pos = tamano
        resto = b""  # inicio (posible línea cortada) del bloque ya leído
        leidos = 0
        while pos > 0 and leidos < tope_bytes:
            n = min(_BLOQUE_ATRAS, pos)
            pos -= n
            f.seek(pos)
            datos = f.read(n) + resto
            leidos += n
            if pos > 0:
                corte_linea = datos.find(b"\n")
                if corte_linea < 0:
                    resto = datos
                    continue
                resto, datos = datos[:corte_linea], datos[corte_linea + 1:]
            else:
                resto = b""
            todos_viejos = True
            hubo = False
            for linea in datos.split(b"\n"):
                linea = linea.strip()
                if not linea:
                    continue
                try:
                    r = json.loads(linea.decode("utf-8", "replace"))
                except ValueError:
                    continue
                if not isinstance(r, dict):
                    continue
                hubo = True
                if _epoch_de(r) >= corte_ms:
                    todos_viejos = False
                    registros.append(r)
            if hubo and todos_viejos:
                break
    return registros, tamano


def _filtrar_persona(registros, corte_ms):
    ids = {
        r["id"]
        for r in registros
        if r.get("rol") == "alex" and r.get("tipo") != "entrega" and r.get("id") and _epoch_de(r) >= corte_ms
    }
    sel = []
    for r in registros:
        if r.get("tipo") == "entrega":
            if r.get("de_id") in ids:
                sel.append(r)
        elif r.get("id") in ids or _id_respondido(r) in ids:
            sel.append(r)
    return sel


def mensajes_persona_recientes(raiz=None, ventana_s=VENTANA_PERSONA_S, tope_bytes=TOPE_PERSONA_BYTES, ahora=None):
    """Mensajes de persona (rol «alex») de las últimas `ventana_s`, con sus entregas y respuestas.

    Del más viejo al más nuevo. Cacheado por (archivo, tamaño, mtime): sin cambios no relee, y
    si el archivo solo creció lee únicamente lo añadido. Nunca lanza.
    """
    ruta = _chat(raiz)
    try:
        st = ruta.stat()
    except OSError:
        return []
    ahora = time.time() if ahora is None else ahora
    corte_ms = (ahora - ventana_s) * 1000.0
    clave = str(ruta)
    previo = _CACHE_PERSONA.get(clave)
    firma = (st.st_ino, st.st_size, st.st_mtime_ns)
    try:
        if previo and previo["firma"] == firma and previo["ventana"] == ventana_s:
            registros = previo["registros"]
        elif (previo and previo["ventana"] == ventana_s and previo["firma"][0] == st.st_ino
              and st.st_size > previo["firma"][1] and previo["fin_ok"]):
            # Solo creció: leer lo añadido desde el último salto de línea completo.
            with open(ruta, "rb") as f:
                f.seek(previo["fin_ok"])
                nuevo = f.read(st.st_size - previo["fin_ok"])
            ultimo_nl = nuevo.rfind(b"\n")
            completo = nuevo[: ultimo_nl + 1] if ultimo_nl >= 0 else b""
            registros = list(previo["registros"])
            for linea in completo.split(b"\n"):
                linea = linea.strip()
                if not linea:
                    continue
                try:
                    r = json.loads(linea.decode("utf-8", "replace"))
                except ValueError:
                    continue
                if isinstance(r, dict):
                    registros.append(r)
            _CACHE_PERSONA[clave] = {"firma": firma, "ventana": ventana_s, "registros": registros,
                                     "fin_ok": previo["fin_ok"] + len(completo)}
        else:
            registros, tamano = _escanear_atras(ruta, corte_ms, tope_bytes)
            registros.reverse()
            fin_ok = tamano
            with open(ruta, "rb") as f:  # ¿termina el archivo en salto de línea?
                if tamano:
                    f.seek(tamano - 1)
                    if f.read(1) != b"\n":
                        fin_ok = 0  # línea a medio escribir: sin lectura incremental, se relee entera
            _CACHE_PERSONA[clave] = {"firma": firma, "ventana": ventana_s, "registros": registros,
                                     "fin_ok": fin_ok}
        registros = [r for r in registros if _epoch_de(r) >= corte_ms]
        _CACHE_PERSONA[clave]["registros"] = registros
        sel = _filtrar_persona(registros, corte_ms)
        sel.sort(key=_epoch_de)
        return sel
    except Exception:  # noqa: BLE001 — la lectura extra nunca tumba la pasada del cartero
        _CACHE_PERSONA.pop(clave, None)
        return []


def fusionar_registros(base, extra):
    """`base` + lo de `extra` que no esté ya (por id, o por de_id/canal/estado/t en las entregas)."""
    vistos = set()
    for r in base:
        if r.get("tipo") == "entrega":
            vistos.add(("e", r.get("de_id"), r.get("canal"), r.get("estado"), r.get("t")))
        elif r.get("id"):
            vistos.add(("m", r["id"]))
    salida = list(base)
    for r in extra:
        if r.get("tipo") == "entrega":
            k = ("e", r.get("de_id"), r.get("canal"), r.get("estado"), r.get("t"))
        elif r.get("id"):
            k = ("m", r["id"])
        else:
            salida.append(r)
            continue
        if k not in vistos:
            vistos.add(k)
            salida.append(r)
    salida.sort(key=_epoch_de)
    return salida


# ── Rotación (DIR1212 AG3) ─────────────────────────────────────────────────────

def _ruta_de_canal(raiz, archivo):
    nombre = str(archivo or "chat")
    if nombre.endswith(".jsonl"):
        nombre = nombre[: -len(".jsonl")]
    if not re.fullmatch(r"[A-Za-z0-9_\-]+", nombre):
        raise ValueError("archivo no válido: %s" % archivo)
    return _directorio(raiz) / (nombre + ".jsonl"), nombre


def rotar(raiz=None, conservar=3000, archivo="chat", ahora=None, ventana_s=VENTANA_PERSONA_S):
    """Mueve todo menos las últimas `conservar` líneas a `archivo/<nombre>-AAAAMMDD-HHMMSS.jsonl`.

    Bajo el cerrojo de `publicar`. No pierde ni duplica líneas: cada línea (no vacía) queda en el
    archivo vivo o en el archivado. Se conservan además los mensajes de persona (rol «alex») de las
    últimas 24 h con sus entregas y respuestas, aunque queden fuera de las `conservar`. Sirve igual
    para `general`, `audiovisual` y `contactos`. Devuelve un dict, o None si no había nada que mover.
    """
    ruta, nombre = _ruta_de_canal(raiz, archivo)
    if en_pruebas() and _es_chat_real(ruta):
        return None
    conservar = max(0, int(conservar))
    ahora = time.time() if ahora is None else ahora
    corte_ms = (ahora - ventana_s) * 1000.0
    with _cerrojo(ruta):
        for _intento in range(5):
            if not ruta.exists():
                return None
            tam0 = ruta.stat().st_size
            crudo = ruta.read_bytes()
            lineas = [l for l in crudo.split(b"\n") if l.strip()]
            if len(lineas) <= conservar:
                return None
            corte = len(lineas) - conservar
            antiguas = lineas[:corte]
            parseadas = []
            for l in antiguas:
                try:
                    r = json.loads(l.decode("utf-8", "replace"))
                except ValueError:
                    r = None
                parseadas.append(r if isinstance(r, dict) else None)
            # Con la ventana completa: también cuentan las líneas conservadas (sus entregas/respuestas).
            ids = {
                r["id"] for r in parseadas
                if r and r.get("rol") == "alex" and r.get("tipo") != "entrega" and r.get("id")
                and _epoch_de(r) >= corte_ms
            }
            quedan_viejas, van = [], []
            for l, r in zip(antiguas, parseadas):
                guardar = False
                if r:
                    if r.get("tipo") == "entrega":
                        guardar = r.get("de_id") in ids
                    else:
                        guardar = r.get("id") in ids or _id_respondido(r) in ids
                (quedan_viejas if guardar else van).append(l)
            if not van:
                return None
            sello = datetime.fromtimestamp(ahora).strftime("%Y%m%d-%H%M%S")
            carpeta = ruta.parent / "archivo"
            carpeta.mkdir(parents=True, exist_ok=True)
            destino = carpeta / ("%s-%s.jsonl" % (nombre, sello))
            n = 1
            while destino.exists():
                n += 1
                destino = carpeta / ("%s-%s-%d.jsonl" % (nombre, sello, n))
            nuevo = b"\n".join(quedan_viejas + lineas[corte:]) + b"\n"
            tmp_arch = destino.with_name(destino.name + ".tmp")
            tmp_vivo = ruta.with_name(ruta.name + ".rot")
            with open(tmp_arch, "wb") as f:
                f.write(b"\n".join(van) + b"\n")
                f.flush()
                os.fsync(f.fileno())
            with open(tmp_vivo, "wb") as f:
                f.write(nuevo)
                f.flush()
                os.fsync(f.fileno())
            if ruta.stat().st_size != tam0:  # alguien añadió sin cerrojo (otro lenguaje): reintentar
                tmp_arch.unlink()
                tmp_vivo.unlink()
                continue
            os.replace(str(tmp_arch), str(destino))
            os.replace(str(tmp_vivo), str(ruta))
            _CACHE_PERSONA.pop(str(ruta), None)
            return {
                "archivo": str(destino),
                "archivadas": len(van),
                "conservadas": len(quedan_viejas) + conservar,
            }
    return None


def _ultimas_entregas(raiz=None):
    ultimas = {}
    for r in _leer_lineas(_chat(raiz)):
        if r.get("tipo") == "entrega":
            ultimas[(r.get("de_id"), r.get("canal"))] = r.get("estado")
    return ultimas


def bandeja(canal, solo_pendientes=True, raiz=None):
    """Mensajes copiados a la bandeja de un canal, pendientes por defecto."""
    mensajes = _leer_lineas(_bandejas(raiz) / ("%s.jsonl" % canal))
    if not solo_pendientes:
        return mensajes
    ultimas = _ultimas_entregas(raiz)
    return [m for m in mensajes if ultimas.get((m.get("id"), canal)) != "respondido"]


# ── Chat compartido por la puerta de datos (IND1029H) ──────────────────────────
# El feed vive en el archivo local, que sigue siendo la verdad. En producción, cada
# `publicar` deja (sin lanzar) una copia del mensaje en la puerta de datos del A1
# como latido de clase `metagenesis` con id `chat.<id del mensaje>`: la puerta guarda
# un latido por id, así que lo repetido no se duplica. El cartero del líder de
# dirección recoge con `recoger_puerta` los mensajes de OTRAS neuronas que aquí aún
# no están y los `incorpora` a este chat CON SU MISMO id (por eso no vuelven ni se
# vuelven a publicar a la puerta). Sin puerta no cambia nada.

CLASE_PUERTA = "metagenesis"
CHAT_TTL_S = 7200
_PREFIJO_CHAT_PUERTA = "chat."
_campos_puerta = ("id", "t", "de", "rol", "tipo", "texto", "canal", "canales", "modelo", "respondeA", "tarea",
                  "sintesis", "eleccion")

_la_puerta_instancia = None


def toca_la_puerta(raiz=None, pruebas=None):
    """PURA. ¿Un mensaje recién publicado debe dejar copia en la puerta? Solo en producción."""
    pruebas = en_pruebas() if pruebas is None else pruebas
    return raiz is None and not pruebas


def paquete_puerta(mensaje):
    """PURA. Copia de un mensaje del chat, lista para la puerta (sin entregas ni uso)."""
    return {c: mensaje[c] for c in _campos_puerta if c in mensaje}


def _la_puerta():
    """La `Puerta` del entorno; una instancia por proceso guarda su tasa de fallos."""
    global _la_puerta_instancia
    if _la_puerta_instancia is None:
        from puerta_datos_cliente import Puerta  # noqa: PLC0415 — mismo directorio
        _la_puerta_instancia = Puerta.desde_entorno(rol="enjambre")
    return _la_puerta_instancia


def publicar_en_puerta(mensaje, puerta=None):
    """Deja una copia del mensaje en la puerta si responde: «puerta»|«sin-puerta»|«fallo». Nunca lanza."""
    try:
        p = puerta if puerta is not None else _la_puerta()
        if not (p.configurada() and p.disponible()):
            return "sin-puerta"
        r = p.latido(
            CLASE_PUERTA,
            _PREFIJO_CHAT_PUERTA + str(mensaje["id"]),
            paquete_puerta(mensaje),
            respaldo=lambda _c: None,
        )
        ok = isinstance(r, dict) and r.get("via") == "puerta" and not r.get("error")
        return "puerta" if ok else "fallo"
    except Exception:  # noqa: BLE001
        return "fallo"


def mensajes_puerta(latidos):
    """PURA. Mensajes de chat desde los latidos de la puerta: únicos por id, del más viejo al más nuevo."""
    unicos = {}
    for l in latidos or []:
        if not (isinstance(l, dict) and str(l.get("id") or "").startswith(_PREFIJO_CHAT_PUERTA)):
            continue
        m = l.get("datos")
        if not (isinstance(m, dict) and m.get("id") and "texto" in m):
            continue
        m = dict(m)
        m["id"] = str(m["id"])
        previo = unicos.get(m["id"])
        if previo is None or _epoch_de(m) >= _epoch_de(previo):
            unicos[m["id"]] = m
    return sorted(unicos.values(), key=_epoch_de)


def mensajes_pendientes(mensajes, ids_locales):
    """PURA. Los cuyo id aún no está en el chat local (sin duplicar lo ya integrado)."""
    ids = set(ids_locales or ())
    return [m for m in mensajes if m.get("id") not in ids]


def _ids_locales(raiz=None, tope=1000):
    ids = [r["id"] for r in _leer_lineas(_chat(raiz)) if isinstance(r, dict) and r.get("id")]
    return set(ids[-tope:])


def recoger_puerta(puerta=None, raiz=None, pedir=None):
    """Para el cartero del líder: mensajes de otras neuronas pendientes aquí, o [].

    `pedir()` sustituye la lectura de la puerta (pruebas). Nunca lanza.
    """
    try:
        if pedir is not None:
            latidos = pedir()
        else:
            p = puerta if puerta is not None else _la_puerta()
            if not (p.configurada() and p.disponible()):
                return []
            estado, j = p._pedir(
                "GET", "/v1/latidos?clase=%s&vivos_s=%d" % (CLASE_PUERTA, CHAT_TTL_S)
            )
            if estado != 200:
                return []
            latidos = (j or {}).get("latidos")
        return mensajes_pendientes(mensajes_puerta(latidos), _ids_locales(raiz))
    except Exception:  # noqa: BLE001
        return []


def incorporar(mensajes, raiz=None):
    """Añade mensajes llegados por la puerta al chat local CON su id (para no re-recogerlos)."""
    if not mensajes:
        return []
    _anadir(_chat(raiz), [dict(m) for m in mensajes])
    return list(mensajes)


def canal_de_director(de):
    """PURA (DIR1111G). Canal propio de un director de conversación, o None.

    Igual que `canalDeDirector` de `chat-director-tipos.ts`: así un informe publicado con
    `--de hermes` se ve «desde Hermes» y no «desde este chat».
    """
    q = (de or "").lower()
    if q in ("director-presidente", "hermes", "claude-mac", "antigravity"):
        return q
    if q in ("chatgpt", "codex"):
        return "chatgpt"
    if q.startswith("claude"):
        return "claude-cowork"
    return None


def _formatear(registro):
    crudo_t = registro.get("t", "")
    if isinstance(crudo_t, (int, float)):
        ep = float(crudo_t)
        hora = datetime.fromtimestamp(ep / 1000.0 if ep > 1e11 else ep).strftime("%H:%M")
    else:
        try:
            hora = datetime.fromisoformat(str(crudo_t)).strftime("%H:%M")
        except (ValueError, TypeError):
            hora = "??:??"
    modelo = " (%s)" % registro["modelo"] if registro.get("modelo") else ""
    if registro.get("tipo") == "entrega":
        return "%s entrega %s → %s: %s" % (
            hora,
            registro.get("de_id"),
            registro.get("canal"),
            registro.get("estado"),
        )
    texto = (registro.get("texto") or "").replace("\n", " ")
    marca = " ★síntesis" if registro.get("sintesis") else ""
    return "%s %s [%s]%s%s: %s" % (
        hora,
        registro.get("de"),
        registro.get("rol"),
        modelo,
        marca,
        texto,
    )


def _principal(argv=None):
    p = argparse.ArgumentParser(
        prog="director_chat", description="Chat Director de Genesis"
    )
    sub = p.add_subparsers(dest="orden", required=True)
    s = sub.add_parser("leer", help="leer el chat")
    s.add_argument("-n", type=int, default=20, metavar="N")
    s.add_argument("--desde", default=None)
    s = sub.add_parser("decir", help="Maggasukha dice algo")
    s.add_argument("texto")
    s.add_argument("--de", default="alex")
    s.add_argument("--a", default=None)
    s.add_argument("--modelo", default=None)
    s = sub.add_parser("publicar", help="publicar un informe")
    s.add_argument("texto", nargs="?", default=None)
    s.add_argument("--de", default="claude-cowork")
    s.add_argument("--tipo", default="informe")
    s.add_argument("--canal", default=None, choices=CANALES,
                   help="de dónde viene (por defecto, el canal propio de --de si lo tiene)")
    s.add_argument("--modelo", default=None)
    s.add_argument("--archivo", default=None)
    s.add_argument("--a", default=None)
    # (DIR1111G) La respuesta final de un director de fuera de Genesis (Hermes, Claude…).
    s.add_argument("--sintesis", action="store_true",
                   help="marca la respuesta principal: destaca en la pestaña Dirección")
    s.add_argument("--responde-a", dest="responde_a", default=None,
                   help="id del mensaje al que contesta (md-…)")
    s = sub.add_parser("rotar", help="archivar lo antiguo del chat (conserva lo reciente y lo de la persona)")
    s.add_argument("--archivo", default="chat", help="chat, general, audiovisual o contactos")
    s.add_argument("--conservar", type=int, default=3000, metavar="N")
    s = sub.add_parser("bandeja", help="ver la bandeja de un canal")
    s.add_argument("canal", choices=CANALES_BANDEJA)
    s.add_argument("--todas", action="store_true")
    s = sub.add_parser("entrega", help="marcar el estado de una entrega")
    s.add_argument("id")
    s.add_argument("canal")
    s.add_argument("estado", choices=ESTADOS_ENTREGA)
    args = p.parse_args(argv)
    if args.orden == "leer":
        for r in leer(desde=args.desde, limite=args.n):
            print(_formatear(r))
    elif args.orden == "decir":
        destinos = args.a.split(",") if args.a else None
        m = publicar(
            args.texto,
            de=args.de,
            rol="alex",
            tipo="mensaje",
            canal="terminal",
            canales=destinos,
            modelo=args.modelo,
        )
        print("Publicado como %s" % m["id"])
    elif args.orden == "publicar":
        if args.archivo:
            texto = Path(args.archivo).read_text(encoding="utf-8")
        elif args.texto is not None:
            texto = args.texto
        else:
            p.error("publicar necesita un texto o --archivo")
        destinos = args.a.split(",") if args.a else None
        m = publicar(
            texto,
            de=args.de,
            rol="director",
            tipo=args.tipo,
            canal=args.canal or canal_de_director(args.de) or "mando",
            modelo=args.modelo,
            canales=destinos,
            responde_a=args.responde_a,
            sintesis=args.sintesis,
            canales_explicitos=bool(destinos),
        )
        print("Publicado como %s" % m["id"])
    elif args.orden == "rotar":
        r = rotar(conservar=args.conservar, archivo=args.archivo)
        if r is None:
            print("Nada que archivar")
        else:
            print("Archivadas %d líneas en %s (quedan %d)" % (r["archivadas"], r["archivo"], r["conservadas"]))
    elif args.orden == "bandeja":
        for m in bandeja(args.canal, solo_pendientes=not args.todas):
            print(_formatear(m))
    elif args.orden == "entrega":
        r = entrega(args.id, args.canal, args.estado)
        print("Entrega %s marcada como %s" % (r["de_id"], r["estado"]))


if __name__ == "__main__":
    _principal()
