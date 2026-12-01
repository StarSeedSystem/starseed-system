#!/usr/bin/env python3
"""Revisor de almacenamiento v2: proponer y aplicar limpiezas, traslados y rotaciones.

Política (DIR1201A):
- Caché regenerable → se borra
- Dato pesado no necesario en local → se traslada a Maggabox o Drive (con huella)
- Datos en uso → se quedan
- Solo se informa a Maggasukha → datos de Claude, Google, proyectos suyos

Disparo por hechos:
- Menos de 10 GB libres → activar limpieza urgente
- Más de 2 GB crecimiento en un día → proponer traslados
- Cargo-target detectado → avisar y frenar
"""
from __future__ import annotations

import hashlib
import json
import os
import shutil
import subprocess
import sys
import time
from datetime import datetime
from typing import Callable, Dict, List, Optional, Tuple, Union, Any

HOMBRE = os.path.expanduser("~")
DIR_ESTADO = os.path.join(HOMBRE, ".starseed")
RAIZ = os.environ.get("STARSEED_ROOT", os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
RAIZ_MEMORIA = os.path.join(RAIZ, "starseed_memory_root")

RUTA_HISTORIAL = os.path.join(RAIZ_MEMORIA, "almacen", "historial.jsonl")

# Umbrales
GB_LIBRE_AVISO = 10.0  # Menos de 10 GB libres -> aviso
GB_LIBRE_CRITICO = 3.0  # Menos de 3 GB -> acción urgente
CRECIMIENTO_DIARIO = 2.0  # Más de 2 GB/día -> proponer traslados

# Cachés regenerables (se pueden borrar)
REGENERABLES = [
    "go-build",
    "electron", 
    "electron-builder",
    "npm-cache",
    "playwright",
    "drivefs-logs",
    "olas-logs",
    "node-cache",
    "next-cache",
]

# Ruta prohibida: cargo-target (compilaciones Rust)
CARGO_TARGET_PROHIBIDO = os.path.join(RAIZ, "native", "src-tauri", "target")

# Histórico: ruta → última veces que se revisó/borró
HISTORIAL_KEY = "almacenamiento_v2"


def _id_estable(ruta: str) -> str:
    return hashlib.sha1(ruta.encode("utf-8")).hexdigest()[:12]


def _historial_leer() -> Dict[str, Any]:
    try:
        with open(RUTA_HISTORIAL, encoding="utf-8") as f:
            lineas = f.readlines()
            if not lineas:
                return {}
            return json.loads(lineas[-1])
    except (OSError, ValueError):
        return {}


def _historial_anotar(registro: Dict[str, Any]) -> None:
    os.makedirs(os.path.dirname(RUTA_HISTORIAL), exist_ok=True)
    with open(RUTA_HISTORIAL, "a", encoding="utf-8") as f:
        f.write(json.dumps({"timestamp": int(time.time()), "registro": registro}, ensure_ascii=False) + "\n")


def espacio_libre_gb(raiz: str = RAIZ) -> Optional[float]:
    """Devuelve el espacio libre en GB, o None si no se puede medir."""
    try:
        e = os.statvfs(raiz)
        return (e.f_bavail * e.f_frsize) / (1024 ** 3)
    except (OSError, AttributeError):
        return None


def tamanio_gb(ruta: str) -> float:
    """Tamaño de una ruta en GB."""
    try:
        salida = subprocess.run(["du", "-sk", ruta], capture_output=True, text=True, timeout=60)
        if salida.stdout:
            return int(salida.stdout.split()[0]) / 1024
    except (OSError, subprocess.SubprocessError, ValueError):
        pass
    return 0.0


def listar_cachés(home: str = HOMBRE) -> List[Dict[str, Any]]:
    """Lista los cachés regenerables encontrados."""
    cachés = []
    caches_dir = os.path.join(home, "Library", "Caches")
    
    for nombre in REGENERABLES:
        ruta = os.path.join(caches_dir, nombre)
        if os.path.exists(ruta):
            gb = tamanio_gb(ruta)
            if gb > 0.001:
                cachés.append({
                    "ruta": ruta,
                    "gb": round(gb, 3),
                    "porque": f"Caché regenerable: {nombre}",
                    "regenerable": True,
                    "accion": "borrar",
                })
    
    # Cachés de herramientas adicionales
    for nombre in os.listdir(caches_dir) if os.path.exists(caches_dir) else []:
        if nombre.endswith("-updater"):
            ruta = os.path.join(caches_dir, nombre)
            gb = tamanio_gb(ruta)
            if gb > 0.001:
                cachés.append({
                    "ruta": ruta,
                    "gb": round(gb, 3),
                    "porque": "Caché regenerable de herramientas",
                    "regenerable": True,
                    "accion": "borrar",
                })
    
    # Cachés del repositorio
    for ruta_rel, porque in [
        (os.path.join(RAIZ, "native", "src-tauri", "target"), "Compilación nativa regenerable"),
        (os.path.join(RAIZ, ".next-anterior"), "Compilación anterior regenerable"),
    ]:
        if os.path.exists(ruta_rel):
            gb = tamanio_gb(ruta_rel)
            if gb > 0.001:
                cachés.append({
                    "ruta": ruta_rel,
                    "gb": round(gb, 3),
                    "porque": porque,
                    "regenerable": True,
                    "accion": "borrar",
                })
    
    return cachés


def detectar_cargo_target(raiz: str = RAIZ) -> Optional[Dict[str, Any]]:
    """Detecta cargo-target y otras compilaciones Rust. La Mac NO debe compilar."""
    cargo_target = os.path.join(raiz, "native", "src-tauri", "target")
    
    if os.path.exists(cargo_target):
        edad_seg = time.time() - os.path.getmtime(cargo_target)
        return {
            "ruta": cargo_target,
            "gb": round(tamanio_gb(cargo_target), 2),
            "edad_horas": round(edad_seg / 3600, 1),
            "alerta": "cargo-target detectado: la Mac NO debe compilar con cargo",
        }
    return None


def listar_state_db(home: str = HOMBRE) -> List[Dict[str, Any]]:
    """Lista las copias de emergencia de Hermes y state.db."""
    resultados = []
    hermes_dir = os.path.join(home, ".hermes")
    
    if not os.path.exists(hermes_dir):
        return resultados
    
    # Buscar copias de backup
    for f in os.listdir(hermes_dir):
        if f.startswith("state.db.pre-update-emergency-") and f.endswith(".bak"):
            ruta = os.path.join(hermes_dir, f)
            resultados.append({
                "ruta": ruta,
                "gb": round(tamanio_gb(ruta), 3),
                "porque": "Copia de emergencia de Hermes",
                "regenerable": False,
                "accion": "trasladar:maggabox",
                "es_respaldo": True,
            })
    
    # state.db actual
    state_db = os.path.join(hermes_dir, "state.db")
    if os.path.exists(state_db):
        size = tamanio_gb(state_db)
        if size > 0.1:
            resultados.append({
                "ruta": state_db,
                "gb": round(size, 3),
                "porque": "state.db vivo (base de estado Hermes)",
                "regenerable": False,
                "accion": "informar",
                "es_activo": True,
            })
    
    return resultados


def hash_sha256(ruta: str) -> Optional[str]:
    """Calcula SHA256 de un archivo por trozos."""
    try:
        h = hashlib.sha256()
        with open(ruta, "rb") as f:
            for trozo in iter(lambda: f.read(1 << 20), b""):
                h.update(trozo)
        return h.hexdigest()
    except OSError:
        return None


def verificar_huella(origen: str, destino: str) -> bool:
    """Verifica que origen y destino tienen mismo tamaño y hash."""
    if not os.path.exists(origen) or not os.path.exists(destino):
        return False
    if abs(tamanio_gb(origen) - tamanio_gb(destino)) > 0.001:
        return False
    hash_origen = hash_sha256(origen)
    hash_destino = hash_sha256(destino)
    return hash_origen is not None and hash_destino is not None and hash_origen == hash_destino


def copia_verificada(ruta_origen: str, ruta_destino: str, avisar_fn = None) -> Dict[str, Any]:
    """Intenta copiar y verificar. Devuelve estado."""
    try:
        os.makedirs(os.path.dirname(ruta_destino), exist_ok=True)
        shutil.copy2(ruta_origen, ruta_destino)
        if verificar_huella(ruta_origen, ruta_destino):
            os.remove(ruta_origen)
            return {"verificado": True, "estado": "copiado y verificado", "destino": ruta_destino}
        else:
            os.remove(ruta_destino)
            return {"verificado": False, "estado": "huella no coincidió", "destino": None}
    except OSError as e:
        return {"verificado": False, "estado": str(e), "destino": None}


def proponer_candidatos(libre_gb: Optional[float] = None, home: str = HOMBRE) -> List[Dict[str, Any]]:
    """Propone candidatos de limpieza/traslado basado en el estado actual."""
    candidatos = []
    
    libre = libre_gb if libre_gb is not None else espacio_libre_gb()
    
    # 1. Cachés regenerables
    cachés = listar_cachés(home)
    candidatos.extend(cachés)
    
    # 2. Copias de emergencia de Hermes (trasladar a Maggabox)
    state_dbs = listar_state_db()
    for db in state_dbs:
        if db.get("es_respaldo"):
            db["accion"] = "trasladar:maggabox"
        candidatos.append(db)
    
    # 3. Registrar histórico de esta pasada
    _historial_anotar({
        "pasada": "propuesta",
        "libre_gb": libre,
        "candidatos_count": len(candidatos),
        "cachés_regenerables": len(cachés),
        "estado_dbs": len([d for d in state_dbs if not d.get("es_activo")]),
    })
    
    return candidatos


def filtrar_por_urgencia(candidatos: List[Dict[str, Any]], libre_gb: Optional[float]) -> Dict[str, List[Dict[str, Any]]]:
    """Filtra candidatos por urgencia según espacio libre del sistema."""
    if libre_gb is None:
        return {"urgente": [], "aviso": [], "normal": candidatos}
    
    if libre_gb < GB_LIBRE_CRITICO:
        return {"urgente": candidatos, "aviso": [], "normal": []}
    elif libre_gb < GB_LIBRE_AVISO:
        return {"urgente": [], "aviso": candidatos, "normal": []}
    else:
        return {"urgente": [], "aviso": [], "normal": candidatos}


def generar_plan(libre_gb: Optional[float] = None) -> Dict[str, Any]:
    """Genera un plan de acción completo."""
    libre = libre_gb if libre_gb is not None else espacio_libre_gb()
    candidatos = proponer_candidatos(libre)
    filtrado = filtrar_por_urgencia(candidatos, libre)
    
    # Detectar cargo-target (guardia)
    cargo_alerta = detectar_cargo_target()
    
    total_gb_limpieza = sum(c.get("gb", 0) for c in candidatos if c.get("regenerable"))
    total_gb_traslado = sum(c.get("gb", 0) for c in candidatos if not c.get("regenerable"))
    
    plan = {
        "timestamp": datetime.now().isoformat(),
        "libre_gb_actual": libre,
        "candidatos": candidatos,
        "filtrado": filtrado,
        "cargo_target_alerta": cargo_alerta,
        "total_gb_limpieza": round(total_gb_limpieza, 2),
        "total_gb_traslado": round(total_gb_traslado, 2),
        "acciones_sugeridas": [],
    }
    
    # Acciones sugeridas
    if cargo_alerta:
        plan["acciones_sugeridas"].append({
            "tipo": "alarma",
            "accion": "avisar",
            "detalle": cargo_alerta["alerta"],
            "ruta": cargo_alerta["ruta"],
        })
    
    if libre is not None:
        if libre < GB_LIBRE_CRITICO:
            plan["acciones_sugeridas"].append({
                "tipo": "urgencia",
                "accion": "limpiar",
                "detalle": "Espacio crítico, borrar cachés regenerables inmediatamente",
            })
        elif libre < GB_LIBRE_AVISO:
            plan["acciones_sugeridas"].append({
                "tipo": "aviso",
                "accion": "limpiar",
                "detalle": "Espacio bajo, limpiar cachés regenerables",
            })
    
    if candidatos:
        plan["acciones_sugeridas"].append({
            "tipo": "revision",
            "accion": "revisar_candidatos",
            "detalle": f"{len(candidatos)} archivos candidatos a limpiar/trasladar",
            "total_gb": total_gb_limpieza + total_gb_traslado,
        })
    
    return plan


def imprimir_plan(plan: Dict[str, Any]) -> str:
    """Formatea el plan para salida por consola o publicación."""
    lineas = []
    lineas.append(f"Revisor de almacenamiento v2 - {plan['timestamp']}")
    lineas.append(f"Espacio libre: {plan['libre_gb_actual']} GB")
    lineas.append(f"Candidatos: {len(plan.get('candidatos', []))} " +
                  f"(limpieza: {plan.get('total_gb_limpieza', 0)} GB, " +
                  f"traslado: {plan.get('total_gb_traslado', 0)} GB)")
    
    if plan.get("cargo_target_alerta"):
        ct = plan["cargo_target_alerta"]
        lineas.append(f"ALERTA: {ct['alerta']}")
        lineas.append(f"  Ruta: {ct['ruta']}")
        lineas.append(f"  Tamaño: {ct['gb']} GB")
    
    for acc in plan.get("acciones_sugeridas", []):
        lineas.append(f"→ {acc['tipo']}: {acc['detalle']}")
    
    for c in plan.get("candidatos", [])[:10]:
        lineas.append(f"  {c['gb']:.2f} GB - {c['porque']} [{c.get('accion', '?')}]")
    
    if len(plan.get("candidatos", [])) > 10:
        lineas.append(f"  ... y {len(plan['candidatos']) - 10} más")
    
    return "\n".join(lineas)


def main():
    """Punto de entrada principal."""
    import argparse
    
    parser = argparse.ArgumentParser(
        description="Revisor de almacenamiento v2",
        formatter_class=argparse.RawDescriptionHelpFormatter
    )
    parser.add_argument("accion", choices=["plan", "proponer", "detectar-cargo"],
                        help="Acción a realizar")
    parser.add_argument("--json", action="store_true", help="Salida en JSON")
    
    args = parser.parse_args()
    
    if args.accion == "plan":
        plan = generar_plan()
        if args.json:
            print(json.dumps(plan, ensure_ascii=False, indent=2))
        else:
            print(imprimir_plan(plan))
    elif args.accion == "proponer":
        candidatos = proponer_candidatos()
        if args.json:
            print(json.dumps(candidatos, ensure_ascii=False, indent=2))
        else:
            for c in candidatos[:10]:
                print(f"{c['gb']:.3f} GB - {c['ruta']} [{c['accion']}] - {c['porque']}")
    elif args.accion == "detectar-cargo":
        alerta = detectar_cargo_target()
        if alerta:
            print(json.dumps(alerta, ensure_ascii=False, indent=2))
        else:
            print("No se detectó cargo-target")
    
    return 0


if __name__ == "__main__":
    sys.exit(main())