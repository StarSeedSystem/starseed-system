#!/usr/bin/env python3
"""Revisor de almacenamiento: propone limpiezas, nunca las ejecuta."""

from __future__ import annotations

import fnmatch
import glob
import hashlib
import inspect
import json
import os
import shlex
import shutil
import re
import subprocess
import sys
import tempfile
import time
from typing import Callable, Dict, List, Optional, Tuple, Union

CACHES_EXACTOS: Tuple[str, ...] = ("go-build", "electron", "electron-builder")
Candidato = Dict[str, object]
ExisteFn = Callable[[str], bool]
TamanoFn = Callable[[str], int]
MtimeFn = Callable[[str], float]
ListarFn = Callable[[str], List[str]]


def _id_estable(ruta: str) -> str:
    return hashlib.sha1(ruta.encode("utf-8")).hexdigest()[:12]


def _ficha(ruta: str, gb: float, porque: str, regenerable: bool, otra_copia: Union[bool, str], accion: str) -> Candidato:
    return {
        "id": _id_estable(ruta),
        "ruta": ruta,
        "gb": round(gb, 2),
        "porque": porque,
        "regenerable": regenerable,
        "otra_copia": otra_copia,
        "accion": accion,
    }


def proponer_candidatos(
    home: str,
    raiz_repo: str,
    raiz_memoria: str,
    ahora: float,
    existe_fn: ExisteFn,
    tamano_fn: TamanoFn,
    mtime_fn: MtimeFn,
    listar_fn: ListarFn,
) -> List[Candidato]:
    candidatos: List[Candidato] = []

    def agregar(
        ruta: str,
        porque: str,
        accion: str = "borrar",
        regenerable: bool = True,
        otra_copia: Union[bool, str] = False,
        antiguedad_horas: float = 0,
    ) -> None:
        if not existe_fn(ruta):
            return
        if antiguedad_horas:
            try:
                if ahora - mtime_fn(ruta) <= antiguedad_horas * 3600:
                    return
            except OSError:
                return
        try:
            bytes_totales = tamano_fn(ruta)
        except (OSError, TypeError, ValueError):
            return
        if bytes_totales <= 0:
            return
        gb = bytes_totales / (1024 ** 3)
        candidatos.append(_ficha(ruta, gb, porque, regenerable, otra_copia, accion))

    caches = os.path.join(home, "Library", "Caches")
    nombres = set(CACHES_EXACTOS)
    try:
        for nombre in listar_fn(caches):
            if nombre.endswith("-updater") and os.path.basename(nombre) == nombre:
                nombres.add(nombre)
    except OSError:
        pass

    for nombre in sorted(nombres):
        agregar(
            os.path.join(caches, nombre),
            "Caché regenerable de herramientas",
        )

    for ruta, porque in (
        (os.path.join(raiz_repo, "native", "src-tauri", "target"), "Compilación nativa regenerable"),
        (os.path.join(raiz_repo, ".next-anterior"), "Compilación anterior regenerable"),
    ):
        agregar(ruta, porque)
    agregar(
        os.path.join(raiz_memoria, ".tmp.driveupload"), "Carga temporal de Drive de más de 24 h",
        antiguedad_horas=24,
    )
    agregar(
        os.path.join(raiz_memoria, "olas", "logs"),
        "Registros de olas de más de 7 días",
        accion="trasladar:maggabox",
        regenerable=False, otra_copia="maggabox",
        antiguedad_horas=7 * 24,
    )
    return candidatos


def ruta_permitida(ruta: str, home: str, raiz_repo: str, raiz_memoria: str) -> bool:
    caches = os.path.join(home, "Library", "Caches")
    exactas = {os.path.join(caches, nombre) for nombre in CACHES_EXACTOS}
    exactas.update((
        os.path.join(raiz_repo, "native", "src-tauri", "target"),
        os.path.join(raiz_repo, ".next-anterior"),
        os.path.join(raiz_memoria, ".tmp.driveupload"),
        os.path.join(raiz_memoria, "olas", "logs"),
    ))
    if ruta in exactas:
        return True
    padre, nombre = os.path.split(ruta)
    return padre == caches and nombre.endswith("-updater") and os.path.basename(nombre) == nombre


DIR_ESTADO = os.path.join(os.path.expanduser("~"), ".starseed")
RUTA_PROPUESTA, RUTA_APROBADAS = (os.path.join(DIR_ESTADO, "almacen-propuesta.json"), os.path.join(DIR_ESTADO, "almacen-aprobadas.json"))
RUTA_APLICADAS, RUTA_CAPACIDADES = (os.path.join(DIR_ESTADO, "almacen-aplicadas.jsonl"), os.path.join(DIR_ESTADO, "capacidades-nodos.json"))
UMBRAL_LIBRE, GB_MINIMO_AVISO = 0.15, 1.0

def debe_avisar(total_gb, medios, ahora, ultimo_aviso) -> bool:
    """PURA: una vez al día y solo si hay ≥ 1 GB o un medio bajo el 15 %."""
    if ultimo_aviso and ahora - ultimo_aviso < 24 * 3600:
        return False
    if total_gb >= GB_MINIMO_AVISO:
        return True
    for medio in medios:
        try:
            libre, total = float(str(medio.get("discoLibreGb") or 0)), float(str(medio.get("discoTotalGb") or 0))
        except (AttributeError, TypeError, ValueError):
            continue
        if total > 0 and libre / total < UMBRAL_LIBRE:
            return True
    return False

def aprobacion_valida(candidato_id, aprobadas, candidatos, home, raiz_repo, raiz_memoria) -> Optional[Candidato]:
    """PURA: solo si Alex lo aprobó y la ruta sigue en la lista cerrada."""
    if not any(a.get("id") == candidato_id and a.get("aprobado_por") == "alex" for a in aprobadas):
        return None
    for candidato in candidatos:
        if candidato.get("id") == candidato_id:
            ruta = str(candidato.get("ruta") or "")
            if str(candidato.get("accion") or "").startswith("trasladar:") and en_catalogo(ruta, home):
                return candidato
            return candidato if ruta_permitida(ruta, home, raiz_repo, raiz_memoria) else None
    return None

def borrado_seguro(candidato) -> bool:
    return bool(candidato.get("regenerable")) or bool(candidato.get("otra_copia"))


# ═══ Director de almacenamiento (ALM1201G) ══════════════════════════════════
# Política: caché regenerable se borra; dato pesado se traslada con huella comprobada
# antes de borrar; lo que está en uso se queda; los datos de la app de Claude, de
# Google/Chrome, las copias de Drive y los proyectos de Maggasukha solo se proponen o se informan.

UMBRAL_DISCO_BAJO_GB = 10.0
UMBRAL_CRECIMIENTO_GB_DIA = 2.0
VENTANA_HISTORIAL_S = 24 * 3600

REGLAS_CLASIFICACION: Tuple[Tuple[str, Tuple[str, ...]], ...] = (
    ("solo_informar", ("/Library/Application Support/Claude", "/Library/Application Support/Google",
                       "GoogleDrive-", "/.gemini")),
    ("dato_pesado", ("/state.db.pre-update-emergency-", "/starseed_memory_root/olas/logs")),
    ("en_uso", ("/Documents/IA 1.58 bit", "astraura-voice", "/.hermes/state.db")),
    ("cache_regenerable", ("/Library/Caches/", "cargo-target", "/.next/cache",
                           "/node_modules/.cache", "/go-build", "/electron")),
)


def clasificar(ruta: str) -> str:
    """PURA: qué hacer con una ruta según la política de almacenamiento."""
    texto = str(ruta)
    for categoria, marcas in REGLAS_CLASIFICACION:
        if any(marca in texto for marca in marcas):
            return categoria
    return "desconocido"


def crecimiento_dia(mediciones, ahora: float, ventana_s: float = VENTANA_HISTORIAL_S) -> float:
    """PURA: GB que creció el disco en la ventana (usado final − usado inicial)."""
    recientes = sorted(
        (m for m in mediciones or []
         if isinstance(m, dict) and "usado_gb" in m
         and 0 <= ahora - float(m.get("t") or 0) <= ventana_s),
        key=lambda m: float(m.get("t") or 0),
    )
    if len(recientes) < 2:
        return 0.0
    return round(float(recientes[-1]["usado_gb"]) - float(recientes[0]["usado_gb"]), 2)


def debe_actuar(libre_gb, crecimiento_gb_dia, umbral_libre: float = UMBRAL_DISCO_BAJO_GB,
                umbral_crecimiento: float = UMBRAL_CRECIMIENTO_GB_DIA) -> Tuple[bool, str]:
    """PURA: dispara la revisión si queda poco disco o si crece demasiado en un día."""
    if libre_gb is not None and float(libre_gb) < umbral_libre:
        return True, "quedan %.1f GB libres (menos de %g)" % (float(libre_gb), umbral_libre)
    if float(crecimiento_gb_dia or 0) > umbral_crecimiento:
        return True, "crece %.1f GB al día (más de %g)" % (float(crecimiento_gb_dia), umbral_crecimiento)
    return False, "disco estable y con espacio"


def director_almacenamiento(ahora, libre_gb, usado_gb, historial) -> Dict[str, object]:
    """PURA: añade la medición, mide el crecimiento y decide si hay que actuar."""
    mediciones = [dict(m) for m in (historial or []) if isinstance(m, dict)]
    mediciones.append({"t": ahora, "libre_gb": libre_gb, "usado_gb": usado_gb})
    mediciones = [m for m in mediciones if 0 <= ahora - float(m.get("t") or 0) <= VENTANA_HISTORIAL_S]
    mediciones.sort(key=lambda m: float(m.get("t") or 0))
    crecimiento = crecimiento_dia(mediciones, ahora)
    actuar, motivo = debe_actuar(libre_gb, crecimiento)
    return {"mediciones": mediciones, "crecimiento_gb": crecimiento, "actuar": actuar, "motivo": motivo}


def guardia_cargo(rutas) -> Dict[str, object]:
    """PURA: si hay compilaciones Rust en la Mac, frena y avisa (van al CI o a la nube)."""
    limpias = [str(r) for r in (rutas or []) if r]
    if not limpias:
        return {"frenar": False, "rutas": [], "aviso": ""}
    return {
        "frenar": True,
        "rutas": limpias,
        "aviso": ("Compilación Rust en la Mac: %s. Se frena: cargo se compila en el CI o en la nube."
                  % ", ".join(limpias[:5])),
    }


def detectar_cargo_target(home: str, existe_fn: ExisteFn = os.path.exists) -> List[str]:
    """Rutas típicas de cargo-target en la Mac (solo lectura)."""
    candidatos = (
        os.path.join(home, ".starseed", "cargo-target"),
        os.path.join(home, ".cargo", "target"),
        os.path.join(home, ".starseed", "cargo", "target"),
    )
    return [r for r in candidatos if existe_fn(r)]


def plan_rotacion_respaldos(respaldos, conservar: int = 1) -> List[str]:
    """PURA: deja los `conservar` más recientes y devuelve los viejos a trasladar a la Maggabox."""
    ordenados = sorted(((str(r), float(m)) for r, m in (respaldos or [])), key=lambda rm: rm[1])
    if len(ordenados) <= conservar:
        return []
    return [r for r, _ in ordenados[: max(len(ordenados) - conservar, 0)]]


def respaldos_hermes(home: str, glob_fn=glob.glob, mtime_fn=os.path.getmtime) -> List[Tuple[str, float]]:
    """Copias de emergencia de Hermes con su fecha (solo lectura)."""
    patron = os.path.join(home, ".hermes", "state.db.pre-update-emergency-*.bak")
    resultado: List[Tuple[str, float]] = []
    for ruta in glob_fn(patron):
        try:
            resultado.append((ruta, float(mtime_fn(ruta))))
        except OSError:
            continue
    return resultado


def rotar_respaldos_hermes(home: str, trasladar_fn, glob_fn=glob.glob,
                           mtime_fn=os.path.getmtime) -> Dict[str, object]:
    """PURA con el traslado inyectado: conserva la copia más reciente y manda las viejas a la Maggabox."""
    a_mover = plan_rotacion_respaldos(respaldos_hermes(home, glob_fn, mtime_fn))
    movidos, errores = [], []
    for ruta in a_mover:
        try:
            resultado = trasladar_fn(ruta) or {}
        except Exception as error:  # noqa: BLE001 — un fallo no rompe el director
            errores.append({"ruta": ruta, "error": str(error)})
            continue
        if resultado.get("verificado"):
            movidos.append(ruta)
        else:
            errores.append({"ruta": ruta, "estado": resultado.get("estado", "sin_verificar")})
    return {"movidos": movidos, "errores": errores, "conservados": len(a_mover) == 0}


RUTA_HISTORIAL = os.path.join(DIR_ESTADO, "almacen-historial.jsonl")


def medir_disco(raiz: str = "/", statvfs_fn=os.statvfs) -> Tuple[float, float]:
    """(GB libres, GB usados) del disco; inyectable para pruebas."""
    datos = statvfs_fn(raiz)
    total = datos.f_blocks * datos.f_frsize
    libre = datos.f_bavail * datos.f_frsize
    return round(libre / (1024 ** 3), 2), round((total - libre) / (1024 ** 3), 2)


def leer_historial(ruta: str = RUTA_HISTORIAL) -> List[Dict[str, object]]:
    """Mediciones guardadas (una por línea). Un archivo roto no rompe el director."""
    filas: List[Dict[str, object]] = []
    try:
        with open(ruta, encoding="utf-8") as archivo:
            for linea in archivo:
                try:
                    dato = json.loads(linea)
                except ValueError:
                    continue
                if isinstance(dato, dict):
                    filas.append(dato)
    except OSError:
        pass
    return filas


def guardar_historial(mediciones, ruta: str = RUTA_HISTORIAL) -> None:
    """Reescribe el historial con la ventana vigente (atómico)."""
    os.makedirs(os.path.dirname(ruta), exist_ok=True)
    with open(ruta + ".tmp", "w", encoding="utf-8") as archivo:
        for medicion in mediciones or []:
            archivo.write(json.dumps(medicion, ensure_ascii=False) + "\n")
    os.replace(ruta + ".tmp", ruta)


def propuesta_compactar_state_db(tamano_gb, umbral_gb: float = 1.0) -> Dict[str, object]:
    """PURA: cómo compactar state.db sin perder historia (se ejecuta con la app parada)."""
    grande = float(tamano_gb) >= umbral_gb
    return {
        "compactar": grande,
        "metodo": 'sqlite3 state.db "VACUUM"' if grande else "nada",
        "margen_gb": round(max(float(tamano_gb) * 0.3, 0.0), 2),
        "detalle": ("Con la app parada: copia verificada, luego VACUUM; conserva toda la historia. "
                    "Si sigue creciendo, rota los eventos viejos a la Maggabox por fecha."
                    if grande else "state.db es pequeño: no hace falta compactar."),
    }

# ═══ Aviso ANTES del límite y a dónde trasladar cada cosa (ALM1222A) ═════════
# Maggasukha, 22-12: «cuando el almacenamiento se acerque al límite debes recordarme antes y los
# directores deben sugerir qué trasladar a la Maggabox, las USB o cualquier nodo disponible según el
# tipo de carpeta y archivo y su uso, para no mover lo importante en local». El enjambre deja de
# arrancar tareas por debajo de 6 GB: el primer aviso llega mucho antes, a los 15.

NIVELES: Tuple[Tuple[float, str], ...] = ((6.5, "parado"), (10.0, "bajo"), (15.0, "cerca"))
GRAVEDAD = {"bien": 0, "cerca": 1, "bajo": 2, "parado": 3}
REPETIR_AVISO_S = {"cerca": 24 * 3600, "bajo": 8 * 3600, "parado": 3 * 3600}
MARGEN_DESTINO_GB = 5.0  # lo que debe quedar libre en el destino después de trasladar
GB_MINIMO_TRASLADO = 0.1
DIA_S = 86400

#: (patrón bajo ~ , tipo, días sin tocarse, cuántos de los más nuevos se quedan, por qué)
CATALOGO_TRASLADO: Tuple[Tuple[str, str, int, int, str], ...] = (
    ("Documents/starseed-os-main/starseed_memory_root/archivo/ramas-nube-*.bundle", "copia", 2, 1,
     "copia vieja de las ramas de la nube; la más nueva se queda"),
    ("Documents/StarSeed-respaldos", "copia", 14, 0, "respaldos que nadie abre desde hace semanas"),
    ("Documents/copias-antiguas-*", "copia", 14, 0, "copias antiguas"),
    (".starseed/cuarentena", "copia", 14, 0, "trabajo apartado hace semanas"),
    (".codex/sessions/*/*", "registro", 30, 0, "conversaciones viejas de Codex"),
    (".gui-cloudroom/logs", "registro", 7, 0, "registros de Cloudroom"),
    ("Documents/Videos y Presentaciones*", "medios", 21, 0, "vídeos y presentaciones sin abrir hace semanas"),
    ("Documents/carteles y presentaciones*", "medios", 21, 0, "carteles y presentaciones sin abrir hace semanas"),
    ("Documents/Invitación de Evento*", "medios", 21, 0, "material de un evento pasado"),
    ("Documents/hand-tracking-cursor", "proyecto", 30, 0, "proyecto parado"),
    ("Documents/Audiomorphic FULL", "proyecto", 30, 0, "proyecto parado"),
    ("Documents/StarSeed-Nexus", "proyecto", 30, 0, "proyecto parado"),
    ("Downloads/*.dmg", "instalador", 14, 0, "instalador ya usado"),
    ("Downloads/*.zip", "instalador", 14, 0, "descarga comprimida vieja"),
)
#: Dónde va cada tipo, por orden. La USB se desenchufa: solo recibe lo que ningún programa necesita.
DESTINOS_POR_TIPO: Dict[str, Tuple[str, ...]] = {
    "copia": ("maggabox", "usb"),
    "registro": ("maggabox", "usb"),
    "proyecto": ("maggabox", "usb"),
    "medios": ("usb", "maggabox"),
    "instalador": ("usb", "maggabox"),
}
SE_QUEDA = ("StarSeed OS y sus tareas abiertas, Astraura local (IA 1.58 bit y su voz), Hermes, Claude, "
            "Antigravity, Chrome y las herramientas que compilan las apps")


def nivel_disco(libre_gb) -> str:
    """PURA: «bien», «cerca» (< 15 GB), «bajo» (< 10) o «parado» (< 6,5: el enjambre no arranca tareas)."""
    if libre_gb is None:
        return "bien"
    for tope, nombre in NIVELES:
        if float(libre_gb) < tope:
            return nombre
    return "bien"


def toca_avisar_nivel(nivel: str, previo: str, ahora: float, ultimo: float) -> bool:
    """PURA: avisa al empeorar, y repite si sigue igual (más seguido cuanto más grave). Mejorar no avisa.

    Al bajar de gravedad se espera el plazo del nivel nuevo: el disco sube y baja 1–2 GB con el
    intercambio y sin esto cada cruce del umbral sería un aviso."""
    if GRAVEDAD.get(nivel, 0) == 0:
        return False
    if not ultimo:
        return True
    pasado = ahora - ultimo
    if GRAVEDAD[nivel] > GRAVEDAD.get(previo, 0):
        return pasado >= 3600 or GRAVEDAD.get(previo, 0) == 0 and pasado >= 6 * 3600
    return pasado >= REPETIR_AVISO_S[nivel]


def horas_hasta_parar(libre_gb, crecimiento_gb_dia, tope: float = NIVELES[0][0]) -> Optional[float]:
    """PURA: a este ritmo, cuántas horas quedan hasta que el enjambre se pare. None si no crece."""
    if libre_gb is None or float(crecimiento_gb_dia or 0) <= 0.2:
        return None
    return round(max(float(libre_gb) - tope, 0.0) / float(crecimiento_gb_dia) * 24, 1)


def elegir_destino(tipo: str, gb: float, destinos) -> Optional[Dict[str, object]]:
    """PURA: el primer destino conectado, en el orden que pide ese tipo, donde cabe y sobra margen."""
    for clase in DESTINOS_POR_TIPO.get(tipo, ()):
        validos = [d for d in destinos or [] if d.get("clase") == clase
                   and float(str(d.get("libre_gb") or 0)) - gb >= MARGEN_DESTINO_GB]
        if validos:
            return max(validos, key=lambda d: float(str(d.get("libre_gb") or 0)))
    return None


def quitar_los_nuevos(rutas, mtime_fn, conservar: int) -> List[str]:
    """PURA con la fecha inyectada: todas menos las `conservar` más recientes. Sin fecha, no se propone."""
    con_fecha = []
    for r in rutas:
        try:
            con_fecha.append((float(mtime_fn(r)), r))
        except OSError:
            continue
    con_fecha.sort(reverse=True)
    return [r for _, r in con_fecha[conservar:]]


def proponer_traslados(home, ahora, destinos, glob_fn, tamano_fn, mtime_fn, es_enlace_fn) -> List[Candidato]:
    """PURA con el disco inyectado: qué trasladar, a dónde y por qué. Lo reciente y los enlaces no salen."""
    libres = [dict(d) for d in destinos or []]
    fichas: List[Candidato] = []
    for patron, tipo, dias, conservar, porque in CATALOGO_TRASLADO:
        rutas = [r for r in glob_fn(os.path.join(home, patron)) if not es_enlace_fn(r)]
        for ruta in quitar_los_nuevos(rutas, mtime_fn, conservar):
            if ahora - float(mtime_fn(ruta)) < dias * DIA_S:
                continue
            gb = tamano_fn(ruta) / (1024 ** 3)
            if gb < GB_MINIMO_TRASLADO:
                continue
            destino = elegir_destino(tipo, gb, libres)
            if destino is None:
                continue
            destino["libre_gb"] = float(str(destino["libre_gb"])) - gb  # lo siguiente cuenta con menos sitio
            ficha = _ficha(ruta, gb, porque, False, str(destino["clase"]), "trasladar:%s" % destino["clase"])
            ficha.update(tipo=tipo, destino=destino["nombre"], destino_ruta=destino.get("ruta") or "")
            fichas.append(ficha)
    return sorted(fichas, key=lambda f: -float(str(f["gb"])))


def en_catalogo(ruta: str, home: str) -> bool:
    """PURA: ¿la ruta es exactamente una de las que el catálogo permite trasladar?"""
    if ".." in str(ruta).split("/"):
        return False
    for patron, *_ in CATALOGO_TRASLADO:
        expresion = "[^/]*".join(re.escape(t) for t in os.path.join(home, patron).split("*"))
        if re.fullmatch(expresion, str(ruta)):
            return True
    return False


def nombre_claro(ruta) -> str:
    """PURA: el nombre de la carpeta o el archivo; si es solo un número (2026/09), con las de encima."""
    partes = str(ruta).rstrip("/").split("/")
    n = 1
    while n < len(partes) and partes[-n].isdigit():
        n += 1
    if n > 1:  # «sessions/2026/09» tampoco dice de quién: una más
        n += 1
    return "/".join(partes[-n:])


def texto_aviso(nivel, libre_gb, crecimiento_gb_dia, borrables, traslados, destinos) -> str:
    """PURA: el aviso, en palabras de todos los días."""
    cabeza = {
        "cerca": "La Mac se acerca al límite: quedan %.1f GB libres. Los agentes se paran por debajo de 6.",
        "bajo": "A la Mac le queda poco disco: %.1f GB libres. Los agentes se paran por debajo de 6.",
        "parado": "La Mac está casi llena: %.1f GB libres. Los agentes no arrancan tareas hasta tener más de 6,5.",
    }[nivel] % float(libre_gb)
    lineas = ["Almacenamiento · " + cabeza]
    horas = horas_hasta_parar(libre_gb, crecimiento_gb_dia)
    if horas is not None and nivel != "parado":
        lineas.append("Crece %.1f GB al día: a este ritmo se paran en unas %d horas." % (crecimiento_gb_dia, round(horas)))
    if traslados:
        lineas.append("Propongo trasladar:")
        lineas += ["· %.1f GB · %s → %s (%s)" % (t["gb"], nombre_claro(t["ruta"]), t["destino"], t["porque"])
                   for t in traslados[:8]]
    if borrables:
        lineas.append("Se puede borrar porque se rehace solo:")
        lineas += ["· %.1f GB · %s" % (c["gb"], nombre_claro(c["ruta"])) for c in borrables[:5]]
    if not traslados and not borrables:
        lineas.append("No encuentro nada que se pueda mover sin riesgo; hay que mirarlo a mano.")
    lineas.append("Sitio libre: %s." % (", ".join("%s %.0f GB" % (d["nombre"], float(str(d["libre_gb"])))
                                                  for d in destinos) or "ningún otro almacenamiento a la vista"))
    lineas.append("Se quedan en la Mac: %s." % SE_QUEDA)
    lineas.append("Nada se mueve ni se borra sin la aprobación de Maggasukha.")
    return "\n".join(lineas)


def destinos_disponibles(capacidades, volumenes_fn=None, libre_fn=None) -> List[Dict[str, object]]:
    """USB conectadas (volúmenes en los que se puede escribir) y la Maggabox, con lo que tienen libre."""
    volumenes_fn = volumenes_fn or (lambda: [os.path.join("/Volumes", n) for n in os.listdir("/Volumes")])
    libre_fn = libre_fn or _libre_volumen
    destinos: List[Dict[str, object]] = []
    try:
        volumenes = sorted(volumenes_fn())
    except OSError:
        volumenes = []
    for ruta in volumenes:
        # USV1223A: con la USB StarSeed Viva conectada, lo de la Mac va a su carpeta de archivo; ni al disco de
        # instaladores ni a la USB vieja, que ya se vació en ella.
        if os.path.basename(ruta) == "StarSeedKit" or (
                os.path.basename(ruta) == "StarSeed-USB" and any(os.path.basename(v) == "StarSeed-Viva" for v in volumenes)):
            continue
        libre = libre_fn(ruta)
        if libre is not None:
            destinos.append({"clase": "usb", "nombre": "USB %s" % os.path.basename(ruta), "ruta": ruta,
                             "libre_gb": libre})
    nodos = capacidades.get("nodos") if isinstance(capacidades, dict) else []
    for n in nodos if isinstance(nodos, list) else []:
        if isinstance(n, dict) and n.get("nodoId") == "maggabox" and float(n.get("discoLibreGb") or 0) > 0:
            destinos.append({"clase": "maggabox", "nombre": "Maggabox", "ruta": "", "libre_gb": float(n["discoLibreGb"])})
    return destinos


def _libre_volumen(ruta: str) -> Optional[float]:
    """GB libres de un volumen externo; None si es un enlace, el disco de la Mac, Google Drive o de solo lectura."""
    try:
        if (os.path.islink(ruta) or not os.path.ismount(ruta) or not os.access(ruta, os.W_OK)
                or "GoogleDrive" in ruta or os.stat(ruta).st_dev == os.stat(os.path.expanduser("~")).st_dev):
            return None
        return medir_disco(ruta)[0]
    except OSError:
        return None


def _mtime_arbol(ruta: str, tope: int = 20000) -> float:
    """La fecha más reciente de cualquier archivo de dentro: una carpeta en uso no parece vieja.
    Si hay demasiados archivos para mirarlos, cuenta como recién tocada (ante la duda, se queda)."""
    if not os.path.isdir(ruta):
        return os.path.getmtime(ruta)
    ultimo, vistos = 0.0, 0
    for base, carpetas, archivos in os.walk(ruta):
        carpetas[:] = [c for c in carpetas if c not in ("node_modules", ".git")]
        for nombre in archivos:
            if nombre == ".DS_Store":
                continue
            vistos += 1
            if vistos > tope:
                return time.time()
            try:
                ultimo = max(ultimo, os.lstat(os.path.join(base, nombre)).st_mtime)
            except OSError:
                continue
    return ultimo or os.path.getmtime(ruta)


def _huellas(raiz: str) -> Dict[str, str]:
    """{ruta relativa: sha256, o destino si es un enlace} de un archivo o de todo un árbol."""
    def de(ruta: str) -> str:
        if os.path.islink(ruta):
            return "-> " + os.readlink(ruta)
        h = hashlib.sha256()
        with open(ruta, "rb") as f:
            for trozo in iter(lambda: f.read(1 << 20), b""):
                h.update(trozo)
        return h.hexdigest()

    if not os.path.isdir(raiz) or os.path.islink(raiz):
        return {"": de(raiz)}
    salida: Dict[str, str] = {}
    for base, carpetas, archivos in os.walk(raiz):
        for nombre in archivos + [c for c in carpetas if os.path.islink(os.path.join(base, c))]:
            ruta = os.path.join(base, nombre)
            salida[os.path.relpath(ruta, raiz)] = de(ruta)
    return salida


def mover_a_usb(origen: str, volumen: str, home: str) -> Dict[str, object]:
    """Copia a la USB, compara la huella de CADA archivo y solo entonces quita el original."""
    archivo = "8-Archivo-de-la-Mac" if os.path.basename(volumen) == "StarSeed-Viva" else ""
    destino = os.path.join(volumen, archivo, "desde-mac", os.path.relpath(origen, home))
    if not os.path.ismount(volumen):
        return {"estado": "la USB no está conectada", "verificado": False}
    if os.path.lexists(destino):
        return {"estado": "ya existe en la USB: %s" % destino, "verificado": False}
    try:
        os.makedirs(os.path.dirname(destino), exist_ok=True)
        if os.path.isdir(origen):
            shutil.copytree(origen, destino, symlinks=True)
        else:
            shutil.copy2(origen, destino)
        if _huellas(origen) != _huellas(destino):
            return {"estado": "la copia no coincide", "verificado": False}
        shutil.rmtree(origen) if os.path.isdir(origen) else os.remove(origen)
    except (OSError, shutil.Error) as error:
        return {"estado": "error: %s" % str(error)[:200], "verificado": False}
    return {"estado": "movido a %s" % destino, "verificado": True}


def _es_secreto(relativa: str) -> bool:
    """Claves y secretos no salen de la Mac: basta con que una parte de la ruta lo parezca."""
    import respaldo_maggabox as RM
    patrones = [p for p in RM.excluir_secretos() if "/" not in p]
    return any(fnmatch.fnmatch(parte.lower(), p) for parte in relativa.split(os.sep) for p in patrones)


def mover_a_maggabox(origen: str, home: str, remoto: Optional[List[str]] = None, base: str = "") -> Dict[str, object]:
    """Copia a la Maggabox, compara la huella de CADA archivo y quita solo lo comprobado.

    Los archivos con pinta de secreto ni se copian ni se borran: se quedan en su sitio. (El traslado de
    respaldo_maggabox compara `du` de APFS con el de ext4, que no coinciden, y por eso nunca daba por buena la copia.)
    """
    import respaldo_maggabox as RM
    remoto, base = remoto or RM.SSH_BASE, base or RM.DEST_BASE
    padre, nombre = os.path.split(origen.rstrip("/"))
    rel_padre = os.path.relpath(padre, home)
    if rel_padre.startswith(".."):
        return {"estado": "fuera de la carpeta personal", "verificado": False}
    carpeta = os.path.join(base, "pesados", "desde-mac", rel_padre)
    comillas = "~/" + shlex.quote(carpeta[2:]) if carpeta.startswith("~/") else shlex.quote(carpeta)
    destino = os.path.join(carpeta, nombre)

    def ordenar(orden: str, entrada: bytes = b"") -> "subprocess.CompletedProcess[bytes]":
        return subprocess.run(remoto + [orden], input=entrada, capture_output=True, timeout=900)

    entradas = [nombre]
    if os.path.isdir(origen) and not os.path.islink(origen):
        for raiz, carpetas, archivos in os.walk(origen):
            entradas += [os.path.relpath(os.path.join(raiz, n), padre) for n in carpetas + archivos]
    dentro = [e for e in entradas if not _es_secreto(os.path.relpath(e, nombre))]
    try:
        if ordenar("mkdir -p %s && test ! -e %s/%s" % (comillas, comillas, shlex.quote(nombre))).returncode != 0:
            return {"estado": "no responde la Maggabox o ya existe %s" % destino, "verificado": False}
        with tempfile.NamedTemporaryFile() as lista:
            lista.write(b"".join(os.fsencode(e) + b"\0" for e in dentro))
            lista.flush()
            empaquetar = subprocess.Popen(["tar", "-C", padre, "--no-recursion", "--null", "-cf", "-", "-T", lista.name],
                                          stdout=subprocess.PIPE, env=dict(os.environ, COPYFILE_DISABLE="1"))
            recibir = subprocess.run(remoto + ["tar -C %s -xf -" % comillas], stdin=empaquetar.stdout,
                                     capture_output=True, timeout=1800)
            empaquetar.stdout.close()
            if empaquetar.wait() != 0 or recibir.returncode != 0:
                return {"estado": "error al copiar: %s" % recibir.stderr.decode("utf-8", "replace")[:200],
                        "verificado": False}
        programa = "import hashlib, json, os\nfrom typing import Dict\n%s\nprint(json.dumps(_huellas(os.path.expanduser(%r))))\n" % (
            inspect.getsource(_huellas), destino)
        copia = json.loads(ordenar("python3 -", programa.encode("utf-8")).stdout or b"null")
        locales = {r: h for r, h in _huellas(origen).items() if not _es_secreto(r)}
        if not locales or copia != locales:
            return {"estado": "la copia no coincide", "verificado": False}
        for relativa in locales:
            os.remove(os.path.join(origen, relativa) if relativa else origen)
        quedan = 0
        if os.path.isdir(origen):
            for raiz, _carpetas, archivos in os.walk(origen, topdown=False):
                quedan += len(archivos)
                if not os.listdir(raiz):
                    os.rmdir(raiz)
    except (OSError, ValueError, subprocess.SubprocessError) as error:
        return {"estado": "error: %s" % str(error)[:200], "verificado": False}
    resto = " (se quedan en la Mac %d con pinta de clave)" % quedan if quedan else ""
    return {"estado": "movido a la Maggabox: %s%s" % (destino, resto), "verificado": True}


def proponer(ahora, home, raiz_repo, raiz_memoria, existe_fn, tamano_fn, mtime_fn, listar_fn,
             leer_fn, escribir_fn, publicar_fn, disco=None, traslados_fn=None) -> Dict[str, object]:
    """Escribe la propuesta y avisa si toca. Con `disco` = {libre_gb, crecimiento_gb} (lo normal en la
    Mac) manda el nivel del disco (ALM1222A); sin él queda la regla antigua, una vez al día."""
    candidatos = proponer_candidatos(home, raiz_repo, raiz_memoria, ahora, existe_fn, tamano_fn, mtime_fn, listar_fn)
    total_gb = round(sum(float(str(c["gb"])) for c in candidatos), 2)
    previa, capacidades = leer_fn(RUTA_PROPUESTA) or {}, leer_fn(RUTA_CAPACIDADES) or {}
    medios = capacidades.get("nodos") if isinstance(capacidades, dict) else []
    ultimo = float(str(previa.get("avisado_en") or 0)) if isinstance(previa, dict) else 0.0
    if disco is not None:
        return _proponer_por_nivel(ahora, disco, candidatos, total_gb, previa, capacidades, traslados_fn,
                                   ultimo, escribir_fn, publicar_fn)
    avisar = debe_avisar(total_gb, medios if isinstance(medios, list) else [], ahora, ultimo)
    escribir_fn(RUTA_PROPUESTA, {"generado_en": ahora, "total_gb": total_gb, "candidatos": candidatos,
                                 "avisado_en": ahora if avisar else ultimo})
    if avisar:
        lineas = ["Almacenamiento: %d propuestas, %.2f GB." % (len(candidatos), total_gb)]
        lineas += ["· %.2f GB · %s · %s" % (c["gb"], c["ruta"], c["accion"]) for c in candidatos[:8]]
        publicar_fn("\n".join(lineas + ["Nada se ejecuta sin la aprobación de Alex."]))
    return {"total_gb": total_gb, "candidatos": len(candidatos), "avisado": avisar}


def _proponer_por_nivel(ahora, disco, candidatos, total_gb, previa, capacidades, traslados_fn, ultimo,
                        escribir_fn, publicar_fn) -> Dict[str, object]:
    libre, crecimiento = disco.get("libre_gb"), float(disco.get("crecimiento_gb") or 0)
    nivel = nivel_disco(libre)
    destinos = destinos_disponibles(capacidades) if traslados_fn is None else traslados_fn("destinos")
    traslados = [] if nivel == "bien" or traslados_fn is None else traslados_fn(destinos)
    previo = str(previa.get("nivel") or "bien") if isinstance(previa, dict) else "bien"
    avisar = toca_avisar_nivel(nivel, previo, ahora, ultimo)
    escribir_fn(RUTA_PROPUESTA, {
        "generado_en": ahora, "nivel": nivel if avisar or GRAVEDAD[nivel] <= GRAVEDAD.get(previo, 0) else previo,
        "libre_gb": libre, "crecimiento_gb": crecimiento, "total_gb": total_gb,
        "candidatos": candidatos + traslados, "destinos": destinos, "avisado_en": ahora if avisar else ultimo})
    if avisar:
        publicar_fn(texto_aviso(nivel, libre, crecimiento, [c for c in candidatos if c["accion"] == "borrar"],
                                traslados, destinos))
    return {"nivel": nivel, "libre_gb": libre, "total_gb": total_gb, "candidatos": len(candidatos),
            "traslados": len(traslados), "avisado": avisar}


def aplicar(candidato_id, ahora, home, raiz_repo, raiz_memoria, leer_fn, anotar_fn, borrar_fn, trasladar_fn,
            usb_fn=None) -> Dict[str, object]:
    propuesta = leer_fn(RUTA_PROPUESTA) or {}
    datos = leer_fn(RUTA_APROBADAS)
    if isinstance(datos, dict):
        datos = datos.get("aprobadas") or datos.get("aprobaciones") or []
    aprobadas = [a for a in datos if isinstance(a, dict)] if isinstance(datos, list) else []
    candidato = aprobacion_valida(candidato_id, aprobadas, propuesta.get("candidatos") or [], home, raiz_repo, raiz_memoria)
    if candidato is None:
        return {"aplicado": False, "motivo": "sin aprobación de Alex o ruta fuera de la lista cerrada"}
    if candidato.get("accion") == "trasladar:maggabox":
        resultado = trasladar_fn(str(candidato.get("ruta")))
        hecho, detalle = bool(resultado.get("verificado")), str(resultado.get("estado"))
    elif candidato.get("accion") == "trasladar:usb":
        resultado = (usb_fn or mover_a_usb)(str(candidato.get("ruta")), str(candidato.get("destino_ruta") or ""), home)
        hecho, detalle = bool(resultado.get("verificado")), str(resultado.get("estado"))
    elif candidato.get("accion") == "borrar" and borrado_seguro(candidato):
        borrar_fn(str(candidato.get("ruta")))
        hecho, detalle = True, "borrado"
    else:
        hecho, detalle = False, "borrado sin red de seguridad"
    if hecho:
        anotar_fn(RUTA_APLICADAS, {"en": ahora, "id": candidato_id, "ruta": candidato.get("ruta"),
                                   "accion": candidato.get("accion"), "gb": candidato.get("gb"), "detalle": detalle})
    return {"aplicado": hecho, "id": candidato_id, "detalle": detalle}

def _leer_json(ruta: str) -> object:
    try:
        with open(ruta, encoding="utf-8") as archivo: return json.load(archivo)
    except (OSError, ValueError):
        return None

def _escribir_json(ruta: str, datos: object) -> None:
    os.makedirs(os.path.dirname(ruta), exist_ok=True)
    with open(ruta + ".tmp", "w", encoding="utf-8") as archivo: json.dump(datos, archivo, ensure_ascii=False, indent=1)
    os.replace(ruta + ".tmp", ruta)

def _anotar_jsonl(ruta: str, linea: Dict[str, object]) -> None:
    os.makedirs(os.path.dirname(ruta), exist_ok=True)
    with open(ruta, "a", encoding="utf-8") as archivo:
        archivo.write(json.dumps(linea, ensure_ascii=False) + "\n")

def _tamano(ruta: str) -> int:
    salida = subprocess.run(["du", "-sk", ruta], capture_output=True, text=True)
    return int(salida.stdout.split()[0]) * 1024 if salida.stdout else 0

def _publicar(texto: str) -> None:
    argv = [sys.executable, os.path.join(os.path.dirname(os.path.abspath(__file__)), "sincronizador_direccion.py"), "publicar-canal", "--canal", "principal", "--de", "Revisor de almacenamiento", "--origen", "metagenesis", "--texto", texto]
    subprocess.run(argv, check=False)

def main(argv: Optional[List[str]] = None) -> int:
    argv = sys.argv[1:] if argv is None else argv
    ordenes = ("proponer", "aplicar", "director", "guardia-cargo", "rotar-respaldos")
    if not argv or argv[0] not in ordenes or (argv[0] == "aplicar" and len(argv) < 2):
        print("uso: revisor_almacenamiento.py %s [<id>]" % "|".join(ordenes)); return 2
    home, raiz_repo = os.path.expanduser("~"), os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
    raiz_memoria = os.path.join(raiz_repo, "starseed_memory_root")
    if argv[0] == "proponer":
        ahora, (libre_gb, usado_gb) = time.time(), medir_disco(home)
        medida = director_almacenamiento(ahora, libre_gb, usado_gb, leer_historial())

        def traslados(que):
            if que == "destinos":
                return destinos_disponibles(_leer_json(RUTA_CAPACIDADES) or {})
            return proponer_traslados(home, ahora, que, glob.glob, _tamano, _mtime_arbol, os.path.islink)

        res = proponer(ahora, home, raiz_repo, raiz_memoria, os.path.exists, _tamano,
                       os.path.getmtime, os.listdir, _leer_json, _escribir_json, _publicar,
                       disco={"libre_gb": libre_gb, "crecimiento_gb": medida["crecimiento_gb"]},
                       traslados_fn=traslados)
    elif argv[0] == "director":
        libre_gb, usado_gb = medir_disco("/")
        res = director_almacenamiento(time.time(), libre_gb, usado_gb, leer_historial())
        guardar_historial(res["mediciones"])
        res["guardia_cargo"] = guardia_cargo(detectar_cargo_target(home))
    elif argv[0] == "guardia-cargo":
        res = guardia_cargo(detectar_cargo_target(home))
    elif argv[0] == "rotar-respaldos":
        import respaldo_maggabox as RM
        res = rotar_respaldos_hermes(
            home, lambda r: RM._mover_a_pesados(r, RM.DEST_BASE, subprocess.run, False))
    else:
        borrar = lambda r: shutil.rmtree(r) if os.path.isdir(r) else os.remove(r)
        res = aplicar(argv[1], time.time(), home, raiz_repo, raiz_memoria, _leer_json, _anotar_jsonl,
                      borrar, lambda r: mover_a_maggabox(r, home))
    print(json.dumps(res, ensure_ascii=False))
    return 0 if res.get("aplicado", True) else 1
if __name__ == "__main__":
    sys.exit(main())
