#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""CAT1130C · Catálogo de pruebas de la malla.

Módulo puro (solo stdlib). Lee el catálogo y provee:
- resumen por familia y por quién
- la SIGUIENTE prueba que se puede correr ahora (quien=orden, o quien=direccion cuando
  exista su orden del banco: prueba-mensaje, prueba-archivo, prueba-llamada de BAN1130M)
  dadas las neuronas vivas y parejas ya aceptadas
- anotar un resultado (estado, ultimo con fecha y versión de la app, ruta de la evidencia)
  escribiendo el JSON de forma atómica y sin perder lo que no toca.
"""
from __future__ import annotations

import json
import os
import tempfile
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

# ──────────────────────────────────────────────────────────────────────────────
# Rutas
# ──────────────────────────────────────────────────────────────────────────────
RAIZ_REPO = Path(__file__).resolve().parents[2]
MEMORIA_ROOT = RAIZ_REPO / "starseed_memory_root"
PRUEBAS_DIR = MEMORIA_ROOT / "pruebas"
CATALOGO_JSON = PRUEBAS_DIR / "catalogo-malla-1130.json"
APARATOS_JSON = PRUEBAS_DIR / "aparatos-1128.json"

# Quién puede lanzar órdenes automáticas sin manos
QUIEN_AUTO = {"orden", "direccion"}

# Estados válidos según la regla de honestidad
ESTADOS_VALIDOS = {"ok", "parcial", "fallo", "sin-dato", "pendiente", "pendiente-persona", "pendiente-aparato"}

# Familias del catálogo (orden canónico)
FAMILIAS_ORDEN = [
    "F1", "F2", "F3", "F4", "F5", "F6", "F7", "F8",
    "F9", "F10", "F11", "F12", "F13", "F14", "F15", "F16"
]

# ──────────────────────────────────────────────────────────────────────────────
# Tipos
# ──────────────────────────────────────────────────────────────────────────────
Prueba = dict[str, Any]
Catalogo = dict[str, Any]
ResumenFamilia = dict[str, dict[str, int]]
ResumenQuien = dict[str, int]
SiguientePrueba = dict[str, Any] | None


# ──────────────────────────────────────────────────────────────────────────────
# Carga del catálogo y aparatos
# ──────────────────────────────────────────────────────────────────────────────

def cargar_catalogo(ruta: Path | None = None) -> Catalogo:
    """Carga el catálogo desde el archivo JSON."""
    ruta = ruta or CATALOGO_JSON
    with ruta.open("r", encoding="utf-8") as f:
        return json.load(f)


def guardar_catalogo(catalogo: Catalogo, ruta: Path | None = None) -> None:
    """Guarda el catálogo de forma atómica (tmp + rename)."""
    ruta = ruta or CATALOGO_JSON
    ruta.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile(
        mode="w", encoding="utf-8", dir=ruta.parent, delete=False, suffix=".tmp"
    ) as tmp:
        json.dump(catalogo, tmp, ensure_ascii=False, indent=2)
        tmp.write("\n")
        tmp_path = Path(tmp.name)
    os.replace(tmp_path, ruta)


def _cargar_neuronas_aparatos(ruta: Path | None = None) -> dict[str, str]:
    """
    Carga el mapeo aparato_key -> neurona_id desde aparatos-1128.json.
    Devuelve dict vacío si el archivo no existe o no tiene la estructura esperada.
    """
    ruta = ruta or APARATOS_JSON
    try:
        datos = json.loads(ruta.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {}
    crudo = datos.get("aparatos") if isinstance(datos, dict) else None
    if not isinstance(crudo, dict):
        return {}
    mapa: dict[str, str] = {}
    for clave, valor in crudo.items():
        if isinstance(valor, dict):
            neurona = valor.get("neurona")
            if isinstance(neurona, str) and neurona:
                mapa[clave] = neurona.lower()
    return mapa


def _version_app_desde_catalogo(catalogo: Catalogo) -> str:
    """Obtiene la versión de la app desde el catálogo cargado."""
    v = catalogo.get("version_app")
    if v:
        return str(v)
    # Fallback: package.json
    try:
        pkg = json.loads((RAIZ_REPO / "package.json").read_text(encoding="utf-8"))
        return str(pkg.get("version", "desconocida"))
    except Exception:
        return "desconocida"


# ──────────────────────────────────────────────────────────────────────────────
# Resúmenes
# ──────────────────────────────────────────────────────────────────────────────

def resumen_por_familia(catalogo: Catalogo) -> ResumenFamilia:
    """Devuelve conteo de pruebas por familia y por quién."""
    resumen: ResumenFamilia = {f: {} for f in FAMILIAS_ORDEN}
    for prueba in catalogo.get("pruebas", []):
        familia = prueba.get("familia", "?")
        quien = prueba.get("quien", "?")
        if familia not in resumen:
            resumen[familia] = {}
        resumen[familia][quien] = resumen[familia].get(quien, 0) + 1
    # Ordenar familias según FAMILIAS_ORDEN
    return {f: resumen.get(f, {}) for f in FAMILIAS_ORDEN if f in resumen}


def resumen_por_quien(catalogo: Catalogo) -> ResumenQuien:
    """Devuelve conteo total de pruebas por quién."""
    resumen: ResumenQuien = {}
    for prueba in catalogo.get("pruebas", []):
        quien = prueba.get("quien", "?")
        resumen[quien] = resumen.get(quien, 0) + 1
    return resumen


def resumen_completo(catalogo: Catalogo) -> dict[str, Any]:
    """Devuelve ambos resúmenes juntos."""
    return {
        "por_familia": resumen_por_familia(catalogo),
        "por_quien": resumen_por_quien(catalogo),
        "total": catalogo.get("total", 0),
    }


# ──────────────────────────────────────────────────────────────────────────────
# Siguiente prueba ejecutable
# ──────────────────────────────────────────────────────────────────────────────

def _aparatos_vivos(
    catalogo: Catalogo,
    neuronas_vivas: set[str],
    neuronas_aparatos: dict[str, str] | None = None,
) -> set[str]:
    """
    Devuelve el conjunto de claves de aparatos (mac, maggabox, tableta, telefono)
    cuyas neuronas están vivas.

    Usa el mapeo de aparatos-1128.json (clave -> neurona_id) para saber
    qué neurona corresponde a cada aparato del catálogo.
    """
    neuronas_aparatos = neuronas_aparatos or _cargar_neuronas_aparatos()
    vivos: set[str] = set()
    for clave, neurona_id in neuronas_aparatos.items():
        if neurona_id in neuronas_vivas:
            vivos.add(clave)
    return vivos


def _pareja_aceptada(
    origen: str, destino: str, parejas_aceptadas: set[tuple[str, str]]
) -> bool:
    """Verifica si la pareja (origen, destino) ya fue aceptada (en cualquier dirección)."""
    return (origen, destino) in parejas_aceptadas or (destino, origen) in parejas_aceptadas


def _tiene_orden_banco(prueba: Prueba, ordenes_banco_disponibles: set[str]) -> bool:
    """Verifica si la prueba tiene su orden correspondiente en el banco BAN1130M."""
    if prueba.get("quien") != "direccion":
        return False
    # Las órdenes del banco para direccion son: prueba-mensaje, prueba-archivo, prueba-llamada
    # Mapeo por familia:
    familia = prueba.get("familia", "")
    if familia == "F2":
        return "prueba-mensaje" in ordenes_banco_disponibles
    if familia == "F3":
        return "prueba-archivo" in ordenes_banco_disponibles
    if familia == "F5":
        return "prueba-llamada" in ordenes_banco_disponibles
    return False


def siguiente_prueba(
    catalogo: Catalogo,
    neuronas_vivas: set[str] | None = None,
    parejas_aceptadas: set[tuple[str, str]] | None = None,
    ordenes_banco_disponibles: set[str] | None = None,
    neuronas_aparatos: dict[str, str] | None = None,
    aparatos_ruta: Path | None = None,
) -> SiguientePrueba:
    """
    Devuelve la siguiente prueba que se puede correr ahora mismo.

    Criterios:
    - quien=orden → siempre se puede (la malla elige sola)
    - quien=direccion → solo si su orden del banco existe (BAN1130M) Y la pareja está aceptada
    - quien=persona → NO se cuenta como ejecutable automáticamente (queda en pendiente-persona)
    - quien=falta-aparato → NO se cuenta (queda en pendiente-aparato, no es fallo)

    Además filtra por:
    - aparatos vivos (neuronas_vivas)
    - parejas ya aceptadas (parejas_aceptadas)
    - órdenes de banco disponibles (ordenes_banco_disponibles)
    """
    neuronas_vivas = neuronas_vivas or set()
    parejas_aceptadas = parejas_aceptadas or set()
    ordenes_banco_disponibles = ordenes_banco_disponibles or set()
    neuronas_aparatos = neuronas_aparatos or _cargar_neuronas_aparatos(aparatos_ruta)

    aparatos_vivos_set = _aparatos_vivos(catalogo, neuronas_vivas, neuronas_aparatos)

    for prueba in catalogo.get("pruebas", []):
        estado = prueba.get("estado", "pendiente")
        quien = prueba.get("quien", "?")
        origen = prueba.get("origen", "")
        destino = prueba.get("destino", "")

        # Solo pruebas pendientes
        if estado not in ("pendiente", "pendiente-persona", "pendiente-aparato"):
            continue

        # Filtrar por aparatos vivos
        if origen not in aparatos_vivos_set or destino not in aparatos_vivos_set:
            continue

        if quien == "orden":
            # La malla elige sola: siempre ejecutable si los dos aparatos están vivos
            return prueba

        if quien == "direccion":
            # Necesita: orden del banco disponible + pareja aceptada
            if _tiene_orden_banco(prueba, ordenes_banco_disponibles) and _pareja_aceptada(
                origen, destino, parejas_aceptadas
            ):
                return prueba
            continue

        # quien=persona o falta-aparato: no ejecutables automáticamente
        continue

    return None


# ──────────────────────────────────────────────────────────────────────────────
# Anotar resultado (regla de honestidad)
# ──────────────────────────────────────────────────────────────────────────────

def _version_app_actual(catalogo: Catalogo | None = None) -> str:
    """Obtiene la versión actual de la app desde el catálogo o package.json."""
    if catalogo is not None:
        return _version_app_desde_catalogo(catalogo)
    # Sin catálogo: intenta cargar el real
    try:
        cat = cargar_catalogo()
        return _version_app_desde_catalogo(cat)
    except Exception:
        pass
    # Fallback: package.json
    try:
        pkg = json.loads((RAIZ_REPO / "package.json").read_text(encoding="utf-8"))
        return str(pkg.get("version", "desconocida"))
    except Exception:
        return "desconocida"


def _fecha_ahora_iso() -> str:
    """Fecha actual en ISO 8601 UTC."""
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def _normalizar_estado(estado: str) -> str:
    """Normaliza el estado según la regla de honestidad."""
    estado = estado.lower().strip()
    # Mapeos de honestidad
    if estado in ("aceptada", "aceptado"):
        return "pendiente"  # aceptada ≠ ok
    if estado in ("ok", "pass", "pasó", "exito", "éxito"):
        return "ok"
    if estado in ("parcial", "partial"):
        return "parcial"
    if estado in ("fallo", "fail", "error", "failed"):
        return "fallo"
    if estado in ("sin-dato", "sin_dato", "sin dato", "no-data", "nodata"):
        return "sin-dato"
    if estado in ("pendiente-persona", "pendiente_persona", "persona"):
        return "pendiente-persona"
    if estado in ("pendiente-aparato", "pendiente_aparato", "falta-aparato", "falta_aparato"):
        return "pendiente-aparato"
    if estado in ("pendiente", "pending"):
        return "pendiente"
    return "pendiente"


def anotar_resultado(
    prueba_id: str,
    estado: str,
    nota: str | None = None,
    evidencia: str | None = None,
    version_app: str | None = None,
    catalogo: Catalogo | None = None,
    ruta_catalogo: Path | None = None,
) -> Catalogo:
    """
    Anota el resultado de una prueba en el catálogo de forma atómica.

    Reglas de honestidad:
    - Una prueba solo pasa a `ok` con la línea del aparato delante (evidencia)
    - `aceptada` no es `ok` → se normaliza a `pendiente`
    - Lo que necesita a la persona se queda en `pendiente-persona` con la frase exacta
    - Lo de `falta-aparato` no se cuenta como fallo → `pendiente-aparato`

    Args:
        prueba_id: ID de la prueba (ej. "F1-MBMX-auto")
        estado: estado crudo (se normaliza)
        nota: nota libre (para pendiente-persona: frase exacta de qué hacer y en qué aparato)
        evidencia: ruta relativa a la evidencia (archivo o carpeta)
        version_app: versión de la app (si None, se autodetecta del catálogo)
        catalogo: catálogo ya cargado (opcional, para evitar recarga)
        ruta_catalogo: ruta alternativa del catálogo

    Returns:
        El catálogo actualizado.
    """
    catalogo = catalogo or cargar_catalogo(ruta_catalogo)
    pruebas = catalogo.get("pruebas", [])

    estado_norm = _normalizar_estado(estado)
    version = version_app or _version_app_actual(catalogo)
    ahora = _fecha_ahora_iso()

    for prueba in pruebas:
        if prueba.get("id") == prueba_id:
            prueba["estado"] = estado_norm
            prueba["ultimo"] = f"{ahora.split('T')[0]} con la {version}"
            if nota:
                prueba["nota"] = nota
            if evidencia:
                prueba["evidencia"] = evidencia
            break
    else:
        raise ValueError(f"Prueba {prueba_id} no encontrada en el catálogo")

    guardar_catalogo(catalogo, ruta_catalogo)
    return catalogo


# ──────────────────────────────────────────────────────────────────────────────
# Utilidades de consulta
# ──────────────────────────────────────────────────────────────────────────────

def obtener_prueba(prueba_id: str, catalogo: Catalogo | None = None) -> Prueba | None:
    """Busca una prueba por ID."""
    catalogo = catalogo or cargar_catalogo()
    for prueba in catalogo.get("pruebas", []):
        if prueba.get("id") == prueba_id:
            return prueba
    return None


def pruebas_por_familia(familia: str, catalogo: Catalogo | None = None) -> list[Prueba]:
    """Filtra pruebas por familia."""
    catalogo = catalogo or cargar_catalogo()
    return [p for p in catalogo.get("pruebas", []) if p.get("familia") == familia]


def pruebas_por_quien(quien: str, catalogo: Catalogo | None = None) -> list[Prueba]:
    """Filtra pruebas por quién."""
    catalogo = catalogo or cargar_catalogo()
    return [p for p in catalogo.get("pruebas", []) if p.get("quien") == quien]


def pruebas_por_estado(estado: str, catalogo: Catalogo | None = None) -> list[Prueba]:
    """Filtra pruebas por estado (normalizado)."""
    catalogo = catalogo or cargar_catalogo()
    estado_norm = _normalizar_estado(estado)
    return [p for p in catalogo.get("pruebas", []) if p.get("estado") == estado_norm]


# ──────────────────────────────────────────────────────────────────────────────
# CLI (para uso directo)
# ──────────────────────────────────────────────────────────────────────────────

def _cli_resumen(args: Any) -> int:
    cat = cargar_catalogo()
    res = resumen_completo(cat)
    print(json.dumps(res, ensure_ascii=False, indent=2))
    return 0


def _cli_siguiente(args: Any) -> int:
    cat = cargar_catalogo()
    # Parámetros opcionales desde args
    neuronas_vivas = set(getattr(args, "neuronas_vivas", "").split(",")) if getattr(args, "neuronas_vivas", None) else set()
    parejas_aceptadas = set()
    if getattr(args, "parejas_aceptadas", None):
        for p in args.parejas_aceptadas.split(","):
            if "->" in p:
                o, d = p.split("->")
                parejas_aceptadas.add((o.strip(), d.strip()))
    ordenes_banco = set(getattr(args, "ordenes_banco", "").split(",")) if getattr(args, "ordenes_banco", None) else set()

    sig = siguiente_prueba(cat, neuronas_vivas, parejas_aceptadas, ordenes_banco)
    if sig:
        print(json.dumps(sig, ensure_ascii=False, indent=2))
        return 0
    print("No hay prueba ejecutable ahora mismo")
    return 1


def _cli_anotar(args: Any) -> int:
    try:
        anotar_resultado(
            prueba_id=args.id,
            estado=args.estado,
            nota=getattr(args, "nota", None),
            evidencia=getattr(args, "evidencia", None),
            version_app=getattr(args, "version", None),
        )
        print(f"Resultado anotado para {args.id}")
        return 0
    except ValueError as e:
        print(f"Error: {e}")
        return 1


def _cli_prueba(args: Any) -> int:
    cat = cargar_catalogo()
    p = obtener_prueba(args.id, cat)
    if p:
        print(json.dumps(p, ensure_ascii=False, indent=2))
        return 0
    print(f"Prueba {args.id} no encontrada")
    return 1


def main(argv: list[str] | None = None) -> int:
    import argparse

    parser = argparse.ArgumentParser(prog="catalogo_malla", description="Catálogo de pruebas de la malla")
    sub = parser.add_subparsers(dest="cmd", required=True)

    p_res = sub.add_parser("resumen", help="Resumen por familia y por quién")
    p_res.set_defaults(func=_cli_resumen)

    p_sig = sub.add_parser("siguiente", help="Siguiente prueba ejecutable")
    p_sig.add_argument("--neuronas-vivas", help="Lista de neuronas vivas separadas por comas")
    p_sig.add_argument("--parejas-aceptadas", help="Parejas aceptadas (formato origen->destino, separadas por comas)")
    p_sig.add_argument("--ordenes-banco", help="Órdenes de banco disponibles separadas por comas")
    p_sig.set_defaults(func=_cli_siguiente)

    p_anotar = sub.add_parser("anotar", help="Anotar resultado de una prueba")
    p_anotar.add_argument("id", help="ID de la prueba")
    p_anotar.add_argument("--estado", required=True, help="Estado (ok, parcial, fallo, sin-dato, pendiente-persona, pendiente-aparato, aceptada...)")
    p_anotar.add_argument("--nota", help="Nota libre")
    p_anotar.add_argument("--evidencia", help="Ruta de la evidencia")
    p_anotar.add_argument("--version", help="Versión de la app")
    p_anotar.set_defaults(func=_cli_anotar)

    p_prueba = sub.add_parser("prueba", help="Obtener una prueba por ID")
    p_prueba.add_argument("id", help="ID de la prueba")
    p_prueba.set_defaults(func=_cli_prueba)

    args = parser.parse_args(argv)
    return args.func(args)


if __name__ == "__main__":
    import sys
    sys.exit(main())