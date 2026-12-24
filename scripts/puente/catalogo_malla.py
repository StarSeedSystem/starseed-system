#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""CAT1205A · Catálogo completo de pruebas de la malla: resumen, siguiente, veredicto y anotación.

Lógica pura (solo stdlib). La única E/S es leer y escribir el JSON del catálogo.
"""
from __future__ import annotations

import collections
import fcntl
import json
import os
import re
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

CATALOGO_JSON = Path(__file__).resolve().parents[2] / "starseed_memory_root" / "pruebas" / "catalogo-malla-1130.json"
ESTADOS = ("pendiente", "pendiente-persona", "aceptada", "ok", "parcial", "fallo", "sin-dato")
# Carriles que la orden del banco acepta en `via` (src/lib/banco-llamadas/ordenes-malla.ts, VIAS).
VIAS = ("auto", "lan-tcp", "ble-gatt", "ble-l2cap", "wifi-direct", "wifi-aware", "cuenta", "rele")
ORDEN_POR_FAMILIA = {"F2": "prueba-mensaje", "F3": "prueba-archivo", "F4": "prueba-control", "F5": "prueba-llamada"}
# Las recoge la app de la Mac. Si salen de otra neurona, se la pide a ella con `desde` (PSP1224A): la Mac debe estar aceptada allí.
ORDENES_DE_LA_APP = ("prueba-mensaje", "prueba-archivo", "prueba-llamada")
# La app solo confirma estos dos carriles en las órdenes de la malla; el resto contesta «carril-no-disponible».
VIAS_CONFIRMADAS = ("auto", "cuenta")
BYTES_PRUEBA = 1_048_576
DURACION_MS = 15_000
FPS_MINIMO = 5.0
MOTIVOS_PERSONA = ("espera-permiso", "sin-permiso", "no-aceptado", "apagado")
MOTIVOS_SIN_MEDIR = ("carril-no-disponible", "ocupado", "duracion", "argumentos")
_RE_FIN = re.compile(r"prueba-fin id=(\S+) resultado=(\S+) motivo=(\S+)")


def cargar(ruta: Path | str = CATALOGO_JSON) -> dict[str, Any]:
    return json.loads(Path(ruta).read_text(encoding="utf-8"))


def buscar(catalogo: dict[str, Any], ident: str) -> dict[str, Any] | None:
    return next((p for p in catalogo.get("pruebas", []) if p.get("id") == ident), None)


def nombre(catalogo: dict[str, Any], aparato: str | None) -> str:
    return str((catalogo.get("aparatos", {}).get(aparato or "") or {}).get("nombre") or aparato or "?")


def resumen(catalogo: dict[str, Any]) -> dict[str, Any]:
    """Recuento por familia, por quién y por estado. Lo de «falta-aparato» nunca cuenta como fallo."""
    por_familia: dict[str, collections.Counter] = {}
    por_quien: collections.Counter = collections.Counter()
    por_estado: collections.Counter = collections.Counter()
    fallos = 0
    for p in catalogo.get("pruebas", []):
        por_familia.setdefault(p["familia"], collections.Counter())[p["quien"]] += 1
        por_quien[p["quien"]] += 1
        por_estado[p["estado"]] += 1
        fallos += p["estado"] == "fallo" and p["quien"] != "falta-aparato"
    return {"total": sum(por_quien.values()), "por_familia": {f: dict(c) for f, c in por_familia.items()},
            "por_quien": dict(por_quien), "por_estado": dict(por_estado), "fallos": fallos}


def orden_de(prueba: dict[str, Any]) -> dict[str, Any] | None:
    """La orden del banco que prueba esto, o None si hoy no hay ninguna que lo demuestre."""
    tipo = ORDEN_POR_FAMILIA.get(prueba.get("familia", ""))
    carril = prueba.get("carril")
    if not tipo or carril not in VIAS or not prueba.get("origen") or not prueba.get("destino"):
        return None
    orden: dict[str, Any] = {"tipo": tipo}
    if tipo == "prueba-archivo":
        orden["bytes"] = BYTES_PRUEBA
    if tipo in ("prueba-llamada", "prueba-control"):
        orden["duracion_ms"] = DURACION_MS
    if tipo == "prueba-control":
        orden["fuente"] = "auto"
    if carril != "auto":
        orden["via"] = carril
    return orden


def impedimento(prueba: dict[str, Any]) -> str | None:
    """Por qué la dirección no puede lanzar esta prueba desde la Mac (None: sí puede)."""
    orden = orden_de(prueba)
    if orden is None:
        return "no hay orden del banco que demuestre esta prueba"
    return None


def siguiente(catalogo: dict[str, Any], vivas: set[str], aceptadas: set[tuple[str, str]]) -> dict[str, Any] | None:
    """La siguiente prueba que se puede correr ahora mismo sin manos, o None.

    Primero las de quien=orden; después las de dirección con orden de mensaje, archivo o llamada.
    Dentro de cada grupo, antes los carriles que la app confirma.
    """
    candidatas: list[tuple[bool, bool, int, dict[str, Any]]] = []
    for i, p in enumerate(catalogo.get("pruebas", [])):
        if p.get("estado") != "pendiente" or impedimento(p):
            continue
        tipo = ORDEN_POR_FAMILIA[p["familia"]]
        if not (p["quien"] == "orden" or (p["quien"] == "direccion" and tipo in ORDENES_DE_LA_APP)):
            continue
        a, b = p["origen"], p["destino"]
        if not {"mac", a, b} <= vivas or (a, b) not in aceptadas:
            continue
        if tipo in ORDENES_DE_LA_APP and a != "mac" and ("mac", a) not in aceptadas:
            continue  # la Mac no puede pedírsela
        candidatas.append((p["quien"] != "orden", p["carril"] not in VIAS_CONFIRMADAS, i, p))
    return min(candidatas, key=lambda c: c[:3])[3] if candidatas else None


def parejas_aceptadas(catalogo: dict[str, Any]) -> set[tuple[str, str]]:
    """Parejas con prueba de que ya se aceptaron: un control o una llamada que abrió (ok o parcial)."""
    return {(p["origen"], p["destino"]) for p in catalogo.get("pruebas", [])
            if p.get("familia") in ("F4", "F5") and p.get("estado") in ("ok", "parcial") and p.get("destino")}


def linea_fin(lineas: list[str], tipo: str, orden_id: str, destino: str) -> str | None:
    """La línea `prueba-fin` de ESTA orden entre las líneas del aparato que la origina.

    Mensaje, archivo y llamada llevan el id de la orden. El control inventa otro id en el aparato:
    se casa por los 8 primeros caracteres del destino (las líneas ya vienen recortadas a la ventana).
    """
    for ln in reversed(lineas):
        m = _RE_FIN.search(ln)
        if not m:
            continue
        if tipo == "prueba-control":
            if f" destino={destino[:8]}" in ln:
                return ln
        elif m.group(1) == orden_id:
            return ln
    return None


def _campo(linea: str, clave: str) -> str | None:
    m = re.search(rf"(?:^|\s){re.escape(clave)}=(\S+)", linea)
    return m.group(1) if m else None


def veredicto(prueba: dict[str, Any], linea: str | None, aceptada: bool, motivo: str = "") -> tuple[str, str]:
    """(estado, nota). Solo la línea del aparato puede dar `ok`; «aceptada» no es `ok`."""
    m = _RE_FIN.search(linea or "")
    if not linea or not m:
        if motivo in MOTIVOS_PERSONA:
            return "pendiente-persona", motivo
        if aceptada:
            return "aceptada", "la app aceptó la orden; no llegó la línea final del aparato"
        return "sin-dato", f"no se pudo medir: {motivo or 'sin línea final del aparato'}"
    resultado, causa = m.group(2), m.group(3).removeprefix("fallo:")
    if causa in MOTIVOS_PERSONA:
        return "pendiente-persona", causa
    if causa in MOTIVOS_SIN_MEDIR or resultado not in ("ok", "fallo"):
        return "sin-dato", f"no se pudo medir: {causa}"
    if resultado == "fallo":
        return "fallo", causa
    familia, carril = prueba.get("familia"), prueba.get("carril")
    if familia == "F2":
        via = _campo(linea, "via")
        if carril != "auto" and via != carril:
            return "parcial", f"llegó, pero por {via or 'un camino sin anotar'} y no por {carril}"
        return "ok", f"llegó con acuse por {via or 'camino sin anotar'}"
    if familia == "F3":
        igual = _campo(linea, "huella-igual")
        if igual == "si":
            return "ok", "llegó entero: la misma huella en los dos aparatos"
        return "parcial", "se envió; no se midió la huella en el aparato que recibe"
    if familia == "F5":
        audio, video = _campo(linea, "audio"), _campo(linea, "video")
        # `aqui`/`alli`: lo midió cada lado. Las apps anteriores escribían audio=si sin medir nada.
        if audio == "si" and video == "si" and _campo(linea, "aqui") and _campo(linea, "alli"):
            return "ok", "llegaron sonido e imagen a los dos lados"
        if not _campo(linea, "aqui"):
            return "parcial", "la llamada abrió; esa versión de la app no mide el sonido ni la imagen"
        return "parcial", f"la llamada abrió; sonido: {audio or 'sin-medir'}, imagen: {video or 'sin-medir'}"
    if familia == "F4":
        try:
            fps = float(_campo(linea, "fps") or "")
        except ValueError:
            return "parcial", "abrió, sin medida de fluidez"
        return ("ok" if fps >= FPS_MINIMO else "parcial"), f"{fps:g} cuadros por segundo"
    return "sin-dato", "no hay regla para dar por buena esta familia"


def frase_persona(catalogo: dict[str, Any], prueba: dict[str, Any], motivo: str = "") -> str:
    """Qué hacer y en qué aparato, en una frase."""
    a, b = nombre(catalogo, prueba.get("origen")), nombre(catalogo, prueba.get("destino"))
    if motivo == "no-aceptado":
        return f"En {b}: acepta a {a} como controlador (compara el código de los dos)."
    if motivo in ("espera-permiso", "sin-permiso", "apagado"):
        return f"En {a} y {b}: enciende el permiso de control."
    donde = " y ".join(nombre(catalogo, x) for x in (prueba.get("origen"), prueba.get("destino")) if x) or "los aparatos"
    que = prueba.get("hace_falta") or f"sigue la prueba «{prueba.get('titulo')}» y mira la pantalla"
    return f"En {donde}: {que}."


def guardar(ruta: Path | str, catalogo: dict[str, Any]) -> None:
    """Escritura atómica (temporal + reemplazo), con el mismo formato que el generador."""
    ruta = Path(ruta)
    tmp = ruta.with_name(f"{ruta.name}.tmp-{os.getpid()}")
    tmp.write_text(json.dumps(catalogo, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    os.replace(tmp, ruta)


def anotar(ruta: Path | str, ident: str, estado: str, nota: str, *, version: str | None = None,
           evidencia: Path | str | None = None, fecha: str | None = None) -> dict[str, Any]:
    """Anota el resultado de una prueba sin tocar nada más. `ok` exige la línea del aparato en la evidencia."""
    if estado not in ESTADOS:
        raise ValueError(f"estado desconocido: {estado} (valen: {', '.join(ESTADOS)})")
    if estado == "ok":
        try:
            texto = Path(evidencia).read_text(encoding="utf-8", errors="replace") if evidencia else ""
        except OSError:
            texto = ""
        if not any(m.group(2) == "ok" for m in _RE_FIN.finditer(texto)):
            raise ValueError("«ok» exige --evidencia con la línea «prueba-fin … resultado=ok» del aparato")
    fecha = fecha or datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    ruta = Path(ruta)
    # Cerrojo en la carpeta (el archivo se reemplaza): leer, cambiar y escribir es un solo paso.
    cerrojo = os.open(ruta.parent, os.O_RDONLY)
    try:
        fcntl.flock(cerrojo, fcntl.LOCK_EX)
        catalogo = cargar(ruta)
        prueba = buscar(catalogo, ident)
        if prueba is None:
            raise KeyError(ident)
        cuando = f"{fecha[:10]} con la {version}" if version else f"{fecha[:10]}, versión de la app sin dato"
        prueba.update({"estado": estado, "ultimo": f"{nota} · {cuando}" if nota else cuando, "anotado": fecha})
        if evidencia:
            # Relativa a la carpeta del catálogo cuando está dentro: así vale en cualquier copia del repo.
            ev, base = Path(evidencia).resolve(), ruta.parent.resolve()
            prueba["evidencia"] = str(ev.relative_to(base) if ev.is_relative_to(base) else ev)
        else:
            prueba.pop("evidencia", None)
        guardar(ruta, catalogo)
    finally:
        os.close(cerrojo)
    return prueba


def conservar_resultados(nuevo: dict[str, Any], viejo: dict[str, Any]) -> dict[str, Any]:
    """Al regenerar, lo anotado se conserva por id; lo anotado de ids que ya no existen va a `retirados`."""
    anotadas = {p["id"]: p for p in [*viejo.get("retirados", []), *viejo.get("pruebas", [])] if "anotado" in p}
    for p in nuevo.get("pruebas", []):
        antes = anotadas.pop(p["id"], None)
        if antes:
            p.update({k: antes[k] for k in ("estado", "ultimo", "anotado", "evidencia") if k in antes})
    if anotadas:
        nuevo["retirados"] = list(anotadas.values())
    return nuevo
