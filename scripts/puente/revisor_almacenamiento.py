#!/usr/bin/env python3
"""Revisor de almacenamiento: propone limpiezas, nunca las ejecuta."""

from __future__ import annotations

import glob
import hashlib
import json
import os
import shutil
import subprocess
import sys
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
            return candidato if ruta_permitida(ruta, home, raiz_repo, raiz_memoria) else None
    return None

def borrado_seguro(candidato) -> bool:
    return bool(candidato.get("regenerable")) or bool(candidato.get("otra_copia"))


# ═══ Director de almacenamiento (ALM1201G) ══════════════════════════════════
# Política: caché regenerable se borra; dato pesado se traslada con huella comprobada
# antes de borrar; lo que está en uso se queda; los datos de la app de Claude, de
# Google/Chrome, las copias de Drive y los proyectos de Maggasukha solo se informan.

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

def proponer(ahora, home, raiz_repo, raiz_memoria, existe_fn, tamano_fn, mtime_fn, listar_fn,
             leer_fn, escribir_fn, publicar_fn) -> Dict[str, object]:
    candidatos = proponer_candidatos(home, raiz_repo, raiz_memoria, ahora, existe_fn, tamano_fn, mtime_fn, listar_fn)
    total_gb = round(sum(float(str(c["gb"])) for c in candidatos), 2)
    previa, capacidades = leer_fn(RUTA_PROPUESTA) or {}, leer_fn(RUTA_CAPACIDADES) or {}
    medios = capacidades.get("nodos") if isinstance(capacidades, dict) else []
    ultimo = float(str(previa.get("avisado_en") or 0)) if isinstance(previa, dict) else 0.0
    avisar = debe_avisar(total_gb, medios if isinstance(medios, list) else [], ahora, ultimo)
    escribir_fn(RUTA_PROPUESTA, {"generado_en": ahora, "total_gb": total_gb, "candidatos": candidatos,
                                 "avisado_en": ahora if avisar else ultimo})
    if avisar:
        lineas = ["Almacenamiento: %d propuestas, %.2f GB." % (len(candidatos), total_gb)]
        lineas += ["· %.2f GB · %s · %s" % (c["gb"], c["ruta"], c["accion"]) for c in candidatos[:8]]
        publicar_fn("\n".join(lineas + ["Nada se ejecuta sin la aprobación de Alex."]))
    return {"total_gb": total_gb, "candidatos": len(candidatos), "avisado": avisar}

def aplicar(candidato_id, ahora, home, raiz_repo, raiz_memoria, leer_fn, anotar_fn, borrar_fn, trasladar_fn) -> Dict[str, object]:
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
    elif borrado_seguro(candidato):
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
        res = proponer(time.time(), home, raiz_repo, raiz_memoria, os.path.exists, _tamano,
                       os.path.getmtime, os.listdir, _leer_json, _escribir_json, _publicar)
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
        import respaldo_maggabox as RM
        borrar = lambda r: shutil.rmtree(r) if os.path.isdir(r) else os.remove(r)
        res = aplicar(argv[1], time.time(), home, raiz_repo, raiz_memoria, _leer_json, _anotar_jsonl,
                      borrar, lambda r: RM._mover_a_pesados(r, RM.DEST_BASE, subprocess.run, False))
    print(json.dumps(res, ensure_ascii=False))
    return 0 if res.get("aplicado", True) else 1
if __name__ == "__main__":
    sys.exit(main())
