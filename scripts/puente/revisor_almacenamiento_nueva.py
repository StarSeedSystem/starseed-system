#!/usr/bin/env python3
"""Script principal de revisión de almacenamiento para DIR1201A.

Este script integra la política de almacenamiento de Maggasukha:
- Detección de cargo-target (compilaciones Rust prohibidas en Mac)
- Lista blanca de cachés regenerables
- Traslados a Maggabox con huella verificada
- Registro en historial

Se ejecuta periódicamente desde el orquestador o manualmente.
"""
from __future__ import annotations

import json
import os
import shutil
import subprocess
import sys
import time
from datetime import datetime
from typing import Any, Dict, List, Optional

# Añadir paths necesarios
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

# Importar funciones básicas del revisor v2 directamente
from revisor_almacenamiento_v2 import (
    espacio_libre_gb,
    detectar_cargo_target,
    listar_state_db,
    proponer_candidatos,
    filtrar_por_urgencia,
    generar_plan,
    imprimir_plan,
    hash_sha256,
    verificar_huella,
)

GB_LIBRE_URGENTE = 3.0
GB_LIBRE_AVISO = 10.0


def _escribir_historial(accion: str, datos: Dict[str, Any]) -> None:
    """Añade un registro al historial de almacenamiento."""
    historial_path = os.path.join(os.path.dirname(os.path.abspath(__file__)), 
                                   "..", "starseed_memory_root", "almacen", "historial.jsonl")
    historial_path = os.path.abspath(historial_path)
    
    os.makedirs(os.path.dirname(historial_path), exist_ok=True)
    
    registro = {
        "timestamp": int(time.time()),
        "accion": accion,
        **datos,
    }
    
    with open(historial_path, "a", encoding="utf-8") as f:
        f.write(json.dumps(registro, ensure_ascii=False) + "\n")


def revisar_almacenamiento(libre_gb: Optional[float] = None) -> Dict[str, Any]:
    """Revisa el estado del almacenamiento y devuelve un plan de acción."""
    libre = libre_gb if libre_gb is not None else espacio_libre_gb()
    
    # Detectar cargo-target (guardia)
    cargo_alerta = detectar_cargo_target()
    
    # Proponer candidatos
    candidatos = proponer_candidatos(libre)
    filtrado = filtrar_por_urgencia(candidatos, libre)
    
    # Construir plan
    plan = {
        "timestamp": datetime.now().isoformat(),
        "libre_gb_actual": libre,
        "candidatos": candidatos,
        "cargo_target_alerta": cargo_alerta,
        "urgente": filtrado["urgente"],
        "aviso": filtrado["aviso"],
        "normal": filtrado["normal"],
        "acciones_sugeridas": [],
    }
    
    # Determinar acciones según política
    acciones = []
    
    # 1. Alarma de cargo-target (guardia DIR1201A)
    if cargo_alerta:
        acciones.append({
            "tipo": "alarma_cargo_target",
            "accion": "avisar",
            "detalle": cargo_alerta["alerta"],
            "ruta": cargo_alerta["ruta"],
            "edad_horas": cargo_alerta["edad_horas"],
        })
    
    # 2. Limpiar cachés si hace falta
    if libre is not None:
        if libre < GB_LIBRE_URGENTE:
            acciones.append({
                "tipo": "limpieza_urgente",
                "accion": "borrar_cachés",
                "detalle": f"Espacio crítico ({libre:.1f} GB), borrar cachés regenerables inmediatamente",
            })
        elif libre < GB_LIBRE_AVISO:
            acciones.append({
                "tipo": "limpieza_aviso",
                "accion": "borrar_cachés",
                "detalle": f"Espacio bajo ({libre:.1f} GB), limpiar cachés regenerables",
            })
    
    # 3. Traslados a Maggabox para copias de emergencia
    for c in candidatos:
        if c.get("es_respaldo") and c.get("accion") == "trasladar:maggabox":
            ruta = c.get("ruta")
            if ruta:
                # Verificar y copiar con huella
                nombre = os.path.basename(ruta)
                destino = os.path.join("/srv/starseed-almacen", ".hermes", "respaldos", nombre)
                
                try:
                    # Crear directorio destino
                    os.makedirs(os.path.dirname(destino), exist_ok=True)
                    
                    # Copiar
                    shutil.copy2(ruta, destino)
                    
                    # Verificar huella SHA256 + tamaño
                    if verificar_huella(ruta, destino):
                        # Borrar origen solo si verificado
                        if os.path.isdir(ruta) and not os.path.islink(ruta):
                            shutil.rmtree(ruta)
                        else:
                            if os.path.exists(ruta):
                                os.remove(ruta)
                        
                        acciones.append({
                            "tipo": "trasladar_maggabox",
                            "accion": "copiar",
                            "detalle": f"Trasladé {nombre} a Maggabox (verificado)",
                            "gb": c.get("gb"),
                            "origen": ruta,
                            "destino": destino,
                        })
                        _escribir_historial("trasladar_maggabox", {
                            "ruta_origen": ruta,
                            "ruta_destino": destino,
                            "gb": c.get("gb"),
                            "verificado": True,
                        })
                    else:
                        # Borrar copia de verificación fallida
                        if os.path.exists(destino):
                            os.remove(destino)
                        acciones.append({
                            "tipo": "error",
                            "accion": "fallo_traslado",
                            "detalle": f"No se pudo verificar huella de {ruta}",
                        })
                except Exception as e:
                    acciones.append({
                        "tipo": "error",
                        "accion": "excepcion_traslado",
                        "detalle": f"Error trasladando {ruta}: {e}",
                    })
    
    plan["acciones_sugeridas"] = acciones
    
    return plan


def main() -> int:
    """Punto de entrada principal."""
    import argparse
    
    parser = argparse.ArgumentParser(
        description="Revisor de almacenamiento para DIR1201A",
        formatter_class=argparse.RawDescriptionHelpFormatter,
    )
    parser.add_argument("accion", choices=["plan", "aplicar", "cargo"], nargs="?", default="plan",
                        help="Acción a realizar")
    parser.add_argument("--avisar", action="store_true", help="Publicar al Chat Director")
    parser.add_argument("--json", action="store_true", help="Salida en JSON")
    
    args = parser.parse_args()
    
    if args.accion == "cargo":
        alerta = detectar_cargo_target()
        if alerta:
            if args.json:
                print(json.dumps(alerta, ensure_ascii=False, indent=2))
            else:
                print(f"ALERTA: {alerta['alerta']}")
                print(f"Ruta: {alerta['ruta']}")
                print(f"Tamaño: {alerta['gb']} GB")
                print(f"Edad: {alerta['edad_horas']} horas")
            return 1 if not args.json else 0
        else:
            print("No se detectó cargo-target")
            return 0
    
    # Revisar y generar plan
    plan = revisar_almacenamiento()
    
    if args.accion == "plan":
        if args.json:
            print(json.dumps(plan, ensure_ascii=False, indent=2))
        else:
            print(f"Plan de almacenamiento ({plan['libre_gb_actual']} GB libres)")
            print(f"Candidatos: {len(plan['candidatos'])}")
            print(f"Urgentes: {len(plan['urgente'])}")
            print(f"Avisos: {len(plan['aviso'])}")
            print(f"Normales: {len(plan['normal'])}")
            for acc in plan.get("acciones_sugeridas", [])[:5]:
                print(f"  → {acc['tipo']}: {acc['detalle']}")
        return 0
    
    # Aplicar plan
    resultado = {
        "hechos": [],
        "errores": [],
        "timestamp": datetime.now().isoformat(),
    }
    
    # Ejecutar acciones
    for accion in plan.get("acciones_sugeridas", []):
        tipo = accion.get("tipo")
        
        if tipo == "alarma_cargo_target":
            hechos = [f"ALERTA: {accion['detalle']}"]
            errores = []
            if args.avisar:
                pass  # Se publicaría al director
            resultado["hechos"] = hechos
            resultado["errores"] = errores
        
        elif tipo == "limpieza_urgente" or tipo == "limpieza_aviso":
            # Borrar cachés regenerables
            for c in plan.get("urgente", []) + plan.get("aviso", []):
                if c.get("regenerable"):
                    ruta = c.get("ruta")
                    if ruta and os.path.exists(ruta):
                        try:
                            if os.path.isdir(ruta) and not os.path.islink(ruta):
                                shutil.rmtree(ruta)
                            else:
                                if os.path.exists(ruta):
                                    os.remove(ruta)
                            hechos.append(f"Borró {ruta} ({c.get('gb')} GB)")
                            _escribir_historial("borrar", {
                                "ruta": ruta,
                                "gb": c.get("gb"),
                                "porque": c.get("porque"),
                            })
                        except Exception as e:
                            errores.append(f"Error borrando {ruta}: {e}")
            resultado["hechos"] = hechos
            resultado["errores"] = errores
        
        elif tipo == "trasladar_maggabox":
            ruta = accion.get("origen")
            destino = accion.get("destino")
            if ruta and destino and os.path.exists(ruta):
                try:
                    # Crear directorio destino
                    os.makedirs(os.path.dirname(destino), exist_ok=True)
                    
                    # Copiar
                    shutil.copy2(ruta, destino)
                    
                    # Verificar huella
                    if verificar_huella(ruta, destino):
                        # Borrar origen
                        if os.path.isdir(ruta) and not os.path.islink(ruta):
                            shutil.rmtree(ruta)
                        else:
                            if os.path.exists(ruta):
                                os.remove(ruta)
                        hechos.append(f"Trasladé {os.path.basename(ruta)} a Maggabox (verificado)")
                        _escribir_historial("trasladar_maggabox", {
                            "ruta_origen": ruta,
                            "ruta_destino": destino,
                            "gb": accion.get("gb"),
                            "verificado": True,
                        })
                    else:
                        if os.path.exists(destino):
                            os.remove(destino)
                        errores.append(f"Huella no verificó para {ruta}")
                except Exception as e:
                    errores.append(f"Error trasladando {ruta}: {e}")
            resultado["hechos"] = hechos
            resultado["errores"] = errores
    
    if args.json:
        print(json.dumps(resultado, ensure_ascii=False, indent=2))
    else:
        print(f"Resultados de la revisión:")
        print(f"  Hechos: {len(resultado['hechos'])}")
        for h in resultado['hechos'][:5]:
            print(f"    ✓ {h}")
        if resultado['errores']:
            print(f"  Errores: {len(resultado['errores'])}")
            for e in resultado['errores'][:3]:
                print(f"    ✗ {e}")
        else:
            print("  Sin errores")
    
    return 0


if __name__ == "__main__":
    sys.exit(main())