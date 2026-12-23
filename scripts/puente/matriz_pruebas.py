# -*- coding: utf-8 -*-
"""LAB1220G · matriz de pruebas de la malla desde la topología que la Mac ya conoce.

Fuentes (todas locales, sin red):
  · aparatos de la cuenta: `aparatos-1128.json` (nombre e id de neurona de cada uno);
  · enlaces probados: las líneas `prueba-fin … resultado=ok … via=<carril>` de `enlaces.log` y lo que el catálogo
    tiene en «ok» saliendo de la Mac;
  · tabla de relevo: las líneas `tabla <vecina> releva alcanza=<neurona>(<carril>),…` que escribe el motor de relevo.

Genera la misma matriz que la app (`src/lib/banco-llamadas/generador-matriz.ts`, misma clave por prueba) pero solo
con origen en la Mac: las órdenes del banco (`prueba-mensaje|archivo|llamada|internet`) las ejecuta la app de la Mac.
Cada pareja × carril probado × relevo posible × carga (mensaje, archivo de 1 MB, llamada corta, internet si hay puerta);
lo nunca probado y lo que falló antes primero; topes de órdenes, bytes y frecuencia. Solo neuronas de la cuenta: otras
cuentas o nodos públicos no entran (no existe registro de consentimiento del dueño).

`lanzar` usa el buzón de siempre de `pruebas_malla.py` (una orden a la vez, espera el `.resultado.json`) y guarda cada
resultado en `matriz-historial.jsonl` con la versión de la app. Lógica pura y comprobable; el buzón se inyecta.
"""
from __future__ import annotations

import json
import re
import time
from pathlib import Path
from typing import Any

BYTES_ARCHIVO = 1_048_576
# BAN1222A · por Bluetooth o por relevo el archivo va a ~3 kB/s (21-12: 1 de 6 por relevo, el resto se quedó sin
# tiempo): en esas rutas se manda un archivo más pequeño y se espera según su tamaño.
BYTES_ARCHIVO_LENTO = 131_072
VELOCIDAD_LENTA_BPS = 2_000
DURACION_LLAMADA_S = 10
CARGAS = ("mensaje", "archivo", "llamada", "internet")
CARRILES = ("lan-tcp", "ble-gatt", "ble-l2cap", "wifi-direct", "wifi-aware", "cuenta")
# Carril de la tabla de relevo (`c` del anuncio) → carril que puede pedir una orden.
CARRIL_TABLA = {"ble": "ble-gatt", "local": "lan-tcp", "nativo": "lan-tcp", "cuenta": "cuenta"}
TOPE_ORDENES = 12
TOPE_BYTES = 16 * BYTES_ARCHIVO
REPETIR_OK_S = 24 * 3600
REPETIR_FALLO_S = 30 * 60
_PESO_PORQUE = {"fallo-antes": 0, "nunca-probada": 1, "sin-medir-antes": 2, "ok-antes": 3}
_PESO_CARGA = {"mensaje": 0, "archivo": 1, "llamada": 2, "internet": 3}
_RE_UUID = re.compile(r"^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$", re.I)
_RE_TABLA = re.compile(r"\btabla (\S+) (releva|no-releva) alcanza=(\S+)")
_RE_ALCANZA = re.compile(r"^(.+)\(([a-z]+)\)$")
# BAN1222E · el modo del enlace Bluetooth de la Mac con cada neurona (GATT o canal rápido L2CAP) cambia solo.
_RE_B_NEURONA = re.compile(r"(?:· (b\d+) · neurona|enlace=(b\d+) neurona=)\s*([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})", re.I)
_RE_B_L2CAP = re.compile(r"\s(?:ble l2cap-kbps|ble l2cap-prueba-ok|ble l2cap-listo) enlace=(b\d+)")
_RE_B_GATT = re.compile(r"\b(b\d+)\b.*canal rápido (?:cerrado|L2CAP cerrado)")
_RE_FIN_OK = re.compile(r"prueba-fin id=\S+ resultado=ok\b.*?\bdestino=([0-9a-f]{8})\b.*?\bvia=([a-z-]+)")


def ids_de_aparatos(cfg: dict[str, dict[str, Any]]) -> dict[str, str]:
    """Nombre, alias del aparato y prefijo de 8 hex → id (UUID en minúsculas). Solo los que tienen id."""
    out: dict[str, str] = {}
    for alias, a in cfg.items():
        n = str(a.get("neurona") or "").lower()
        if not _RE_UUID.match(n):
            continue
        out[alias] = n
        out[n[:8]] = n
        if a.get("nombre"):
            out[str(a["nombre"])] = n
    return out


def parsear_tabla_relevo(lineas: list[str], ids: dict[str, str]) -> set[tuple[str, str, str]]:
    """(vecina que releva, neurona que alcanza, carril) según la última línea `tabla` de cada vecina."""
    ultima: dict[str, set[tuple[str, str, str]]] = {}
    for ln in lineas:
        m = _RE_TABLA.search(ln)
        if not m:
            continue
        vecina = ids.get(m.group(1))
        if not vecina:
            continue
        filas: set[tuple[str, str, str]] = set()
        if m.group(2) == "releva" and m.group(3) != "-":
            for item in m.group(3).split(","):
                mm = _RE_ALCANZA.match(item)
                destino = ids.get(mm.group(1)) if mm else None
                carril = CARRIL_TABLA.get(mm.group(2)) if mm else None
                if destino and carril and destino != vecina:
                    filas.add((vecina, destino, carril))
        ultima[vecina] = filas  # un anuncio nuevo sustituye entero al anterior
    return set().union(*ultima.values()) if ultima else set()


def parsear_modos_ble(lineas: list[str], ids: dict[str, str]) -> dict[str, str]:
    """BAN1222E · neurona → «ble-l2cap»/«ble-gatt» según lo ÚLTIMO que dijo la Mac de su enlace Bluetooth con ella.

    Solo las líneas de la propia Mac (no las espejadas de otras neuronas). Los números de enlace (b1, b2…) se reusan al
    reconectar: se recorre en orden y cada línea con neurona actualiza a quién es ese número ahora."""
    del ids  # la neurona sale del propio registro
    quien: dict[str, str] = {}
    modos: dict[str, str] = {}
    for ln in lineas:
        if " (Magga" in ln or "web (" in ln:
            continue
        for m in _RE_B_NEURONA.finditer(ln):
            quien[m.group(1) or m.group(2)] = m.group(3).lower()
        m = _RE_B_L2CAP.search(ln)
        if m and m.group(1) in quien:
            modos[quien[m.group(1)]] = "ble-l2cap"
            continue
        m = _RE_B_GATT.search(ln)
        if m and m.group(1) in quien:
            modos[quien[m.group(1)]] = "ble-gatt"
    return modos


def parsear_enlaces_probados(lineas: list[str], ids: dict[str, str]) -> set[tuple[str, str]]:
    """(destino, carril) que la Mac ya probó con éxito (líneas `prueba-fin … resultado=ok … via=`)."""
    out: set[tuple[str, str]] = set()
    for ln in lineas:
        m = _RE_FIN_OK.search(ln)
        if m and m.group(2) in CARRILES and ids.get(m.group(1)):
            out.add((ids[m.group(1)], m.group(2)))
    return out


def enlaces_del_catalogo(catalogo: dict[str, Any], cfg: dict[str, dict[str, Any]]) -> set[tuple[str, str]]:
    """(destino, carril) de las pruebas del catálogo en «ok» que salen de la Mac por un carril concreto."""
    out: set[tuple[str, str]] = set()
    for p in catalogo.get("pruebas", []):
        if p.get("estado") != "ok" or p.get("origen") != "mac" or p.get("carril") not in CARRILES:
            continue
        n = str(cfg.get(str(p.get("destino")), {}).get("neurona") or "").lower()
        if _RE_UUID.match(n):
            out.add((n, p["carril"]))
    return out


def clave(origen: str, destino: str, carril: str, relevo: str | None, carga: str) -> str:
    """La misma clave que `claveEntrada` de la app: así el historial de los dos lados se entiende."""
    return f"{origen.lower()}>{destino.lower()}|{carril}|{relevo.lower() if relevo else '-'}|{carga}"


def _porque(ultimo: dict[str, Any] | None) -> str:
    if not ultimo:
        return "nunca-probada"
    e = ultimo.get("estado")
    if e == "ok":
        return "ok-antes"
    if e in ("fallo", "rechazada", "sin-respuesta"):
        return "fallo-antes"
    return "sin-medir-antes"


def generar(
    *, origen: str, ids: dict[str, str], directos: set[tuple[str, str]], tabla: set[tuple[str, str, str]],
    puertas: set[str], historial: list[dict[str, Any]], ahora: float,
    max_ordenes: int = TOPE_ORDENES, max_bytes: int = TOPE_BYTES, modos_ble: dict[str, str] | None = None,
) -> dict[str, Any]:
    """La matriz con origen en la Mac. Determinista. `historial`: líneas {clave, estado, t (s)}; vale la más reciente."""
    origen = origen.lower()
    cuenta = sorted({v for v in ids.values() if v != origen})
    avisos = ["Las órdenes del banco salen de la Mac: esta matriz solo genera pruebas con origen en la Mac; "
              "las que salen de otra neurona se lanzan desde MetaGenesis › Red y nodos › Pruebas."]
    if not cuenta:
        avisos.append("No hay otras neuronas de la cuenta con id en aparatos-1128.json.")
    vecinas = {d for d, _ in directos} | {r for r, _, _ in tabla}  # quien anuncia su tabla es vecina directa
    ultimo: dict[str, dict[str, Any]] = {}
    for h in historial:
        k = h.get("clave")
        if isinstance(k, str) and (k not in ultimo or h.get("t", 0) >= ultimo[k].get("t", 0)):
            ultimo[k] = h

    candidatas: dict[str, dict[str, Any]] = {}

    def meter(destino: str, carril: str, relevo: str | None, vetar: bool, carga: str) -> None:
        k = clave(origen, destino, carril, relevo, carga)
        if k in candidatas:
            return
        candidatas[k] = {
            "clave": k, "origen": origen, "destino": destino, "carril": carril, "relevo": relevo, "vetar_directo": vetar,
            "carga": carga, "bytes": bytes_archivo(carril, relevo) if carga == "archivo" else 0,
            "duracion_s": DURACION_LLAMADA_S if carga == "llamada" else 0, "porque": _porque(ultimo.get(k)),
        }

    for d in cuenta:
        # BAN1222E · Bluetooth es UN enlace: se pide en el modo en que está ahora (el 22-12 «ble-gatt» daba
        # «carril-no-disponible» porque el enlace ya iba por L2CAP). Sin dato del modo, el que se probó.
        modo = (modos_ble or {}).get(d)
        carriles = sorted({(modo if modo and c in ("ble-gatt", "ble-l2cap") else c) for dd, c in directos if dd == d})
        for c in carriles:
            for carga in ("mensaje", "archivo"):
                meter(d, c, None, False, carga)
        relevos = sorted({r for r, dd, _ in tabla if dd == d and r in vecinas and r not in (origen, d)})
        for r in relevos:
            for carga in ("mensaje", "archivo"):
                meter(d, "auto", r, True, carga)
        if carriles or relevos:
            meter(d, "auto", None, False, "llamada")  # el banco aún no fuerza la ruta de una llamada
            if d in puertas:
                meter(d, "auto", None if carriles else relevos[0], False, "internet")
    if not puertas:
        avisos.append("Sin puertas a internet indicadas (--puertas): sin pruebas de internet.")

    omitidas: list[dict[str, str]] = []
    vivas: list[dict[str, Any]] = []
    for e in candidatas.values():
        u = ultimo.get(e["clave"])
        if u:
            edad = ahora - float(u.get("t", 0))
            if edad < (REPETIR_OK_S if u.get("estado") == "ok" else REPETIR_FALLO_S):
                omitidas.append({"clave": e["clave"], "motivo": "frecuencia"})
                continue
        vivas.append(e)
    vivas.sort(key=lambda e: (
        _PESO_PORQUE[e["porque"]],
        float(ultimo.get(e["clave"], {}).get("t", 0)) if e["porque"] == "ok-antes" else 0.0,
        e["relevo"] is not None and e["carga"] != "internet",
        _PESO_CARGA[e["carga"]],
        e["clave"],
    ))
    entradas: list[dict[str, Any]] = []
    total = 0
    for e in vivas:
        if len(entradas) >= max_ordenes:
            omitidas.append({"clave": e["clave"], "motivo": "tope-ordenes"})
            continue
        b = e["bytes"] if e["carga"] == "archivo" else 0
        if total + b > max_bytes:
            omitidas.append({"clave": e["clave"], "motivo": "tope-bytes"})
            continue
        total += b
        entradas.append(e)
    return {"entradas": entradas, "omitidas": omitidas, "bytes_totales": total, "avisos": avisos}


def bytes_archivo(carril: str, relevo: str | None) -> int:
    """BAN1222A · tamaño del archivo de prueba: pequeño por Bluetooth o por relevo, 1 MB por las demás rutas."""
    return BYTES_ARCHIVO_LENTO if relevo or carril.startswith("ble") else BYTES_ARCHIVO


def espera_de(e: dict[str, Any], espera_s: float) -> float:
    """BAN1222A · segundos que se espera el resultado: la base, la duración de la llamada o lo que tarda el archivo
    a la velocidad lenta (la app espera su acuse con el mismo margen: 90 s + bytes / 2 kB/s)."""
    if e["carga"] == "llamada":
        return espera_s + e["duracion_s"]
    if e["carga"] == "archivo":
        return max(espera_s, 90.0 + e["bytes"] / VELOCIDAD_LENTA_BPS) + 15.0
    return espera_s


def orden_banco(e: dict[str, Any], ident: str, *, ahora_ms: int, vida_s: float) -> dict[str, Any]:
    """La orden del banco de siempre para una entrada (misma forma que valida `leerOrdenMalla` en la app)."""
    base: dict[str, Any] = {"v": 1, "id": ident, "origen": e["origen"], "caduca_ms": int(ahora_ms + vida_s * 1000)}
    if e["carga"] == "internet":
        # La URL la elige la app de su lista cerrada: la orden nunca trae una URL libre.
        return {**base, "tipo": "prueba-internet", "puerta": e["destino"], "destino": e["destino"],
                **({"relevo": e["relevo"]} if e["relevo"] else {})}
    base["destino"] = e["destino"]
    if e["carga"] == "llamada":
        return {**base, "tipo": "prueba-llamada", "duracion_ms": int(e["duracion_s"]) * 1000}
    if e["relevo"]:
        base.update({"via": "rele", "relevo": e["relevo"], **({"vetar": ["directo"]} if e["vetar_directo"] else {})})
    elif e["carril"] != "auto":
        base["via"] = e["carril"]
    if e["carga"] == "archivo":
        return {**base, "tipo": "prueba-archivo", "bytes": int(e["bytes"])}
    return {**base, "tipo": "prueba-mensaje"}


def leer_historial(ruta: Path) -> list[dict[str, Any]]:
    try:
        texto = ruta.read_text(encoding="utf-8")
    except OSError:
        return []
    out = []
    for ln in texto.splitlines():
        try:
            d = json.loads(ln)
        except ValueError:
            continue
        if isinstance(d, dict) and isinstance(d.get("clave"), str):
            out.append(d)
    return out


def lanzar(
    entradas: list[dict[str, Any]], buzon: Any, *, historial: Path, espera_s: float, version: str,
    espera_buzon_s: float | None = None, margen_s: float = 20.0,
) -> list[dict[str, Any]]:
    """Lanza las entradas UNA A UNA por el buzón del banco (`buzon` = el módulo pruebas_malla) y anota cada resultado.

    Si el buzón está ocupado por otra orden (una ronda en marcha), para y no lanza nada más.
    """
    regs: list[dict[str, Any]] = []
    sello = format(int(time.time()), "x")
    for i, e in enumerate(entradas):
        libre, _ = buzon.esperar_buzon_libre(espera_buzon_s if espera_buzon_s is not None else buzon.ESPERA_BUZON_S)
        if not libre:
            break
        espera = espera_de(e, espera_s)
        orden = orden_banco(e, f"LAB-G-{sello}-{i}", ahora_ms=int(time.time() * 1000), vida_s=espera + margen_s)
        resultado = buzon._dejar_en_buzon(orden)
        datos = buzon._esperar_resultado(resultado, espera, buzon._mtime_o_ahora(buzon.BANCO_DIR / "orden.json"))
        if datos is None:
            buzon._retirar_orden(orden["id"])
            estado, motivo = "sin-respuesta", "sin-respuesta-de-la-app"
        else:
            estado = "ok" if datos.get("ok") else "fallo"
            motivo = str(datos.get("motivo") or ("ok" if estado == "ok" else "fallo"))[:120]
        reg = {"clave": e["clave"], "orden": orden["id"], "t": time.time(), "version": version, "estado": estado, "motivo": motivo,
               "tipo": orden["tipo"], "destino": e["destino"][:8], "carril": e["carril"],
               "relevo": e["relevo"][:8] if e["relevo"] else None}
        regs.append(reg)
        historial.parent.mkdir(parents=True, exist_ok=True)
        with historial.open("a", encoding="utf-8") as f:
            f.write(json.dumps(reg, ensure_ascii=False) + "\n")
    return regs


def leer_fallos(ruta: Path) -> dict[str, Any] | None:
    """El resumen de fallos que deja la app (`fallos-matriz.json`), o None si no hay."""
    try:
        d = json.loads(ruta.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None
    return d if isinstance(d, dict) and isinstance(d.get("fallos"), list) else None


def texto_fallos(resumen: dict[str, Any] | None, nombres: dict[str, str]) -> str:
    """En palabras, para MetaGenesis: solo fallos, con nombres de aparato (ids de 8 hex → nombre)."""
    if not resumen:
        return "Sin resumen de fallos de la matriz (la app aún no dejó fallos-matriz.json)."
    n = lambda x: nombres.get(str(x), str(x))  # noqa: E731
    fallos = resumen["fallos"]
    cab = f"Matriz de pruebas · versión {resumen.get('version', '?')}: {len(fallos)} fallo(s) de {resumen.get('total', '?')} pruebas."
    filas = [
        f"- {n(f['origen'])} → {n(f['destino'])} · {f['carga']} · {f['carril']}"
        + (f" por {n(f['relevo'])}" if f.get("relevo") else "") + f" · {f['estado']}: {f['motivo']}"
        for f in fallos
    ]
    return "\n".join([cab, *filas])
