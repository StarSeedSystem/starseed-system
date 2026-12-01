#!/usr/bin/env python3
"""Revisor de almacenamiento integrado: limpieza y traslados según política DIR1201A.

Integra con la autocuración existente (autocuracion_mando.py) y añade:
- Detección de cargo-target (compilaciones Rust prohibidas en la Mac)
- Traslados de state.db a la Maggabox con huella verificada
- Rotación automática de copias de emergencia de Hermes

Este script se llama desde limpieza_mando.py o directamente.
"""
from __future__ import annotations

import json
import os
import shutil
import subprocess
import sys
import time
from typing import Any, Dict, List, Optional

# Importar el nuevo revisor v2
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import revisor_almacenamiento_v2 as R

RUTA_HISTORIAL = R.RUTA_HISTORIAL
GB_LIBRE_URGENTE = 3.0
GB_LIBRE_AVISO = 10.0


def anotar_historico(registro: Dict[str, Any]) -> None:
    """Añade al historial de almacenamiento."""
    import logging
    logging.basicConfig(level=logging.INFO)
    logger = logging.getLogger(__name__)
    
    try:
        R._historial_anotar(registro)
        logger.info(f"Anotado en historial: {registro.get('accion', 'sin acción')}")
    except Exception as e:
        logger.warning(f"No pude anotar en historial: {e}")


def revisar_estado(libre_gb: Optional[float] = None) -> Dict[str, Any]:
    """Revisa el estado actual del almacenamiento y devuelve un plan de acciones."""
    libre = libre_gb if libre_gb is not None else R.espacio_libre_gb()
    
    # 1. Verificar cargo-target
    cargo_alerta = R.detectar_cargo_target()
    if cargo_alerta:
        anotar_historico({
            "accion": "alerta_cargo_target",
            "ruta": cargo_alerta["ruta"],
            "gb": cargo_alerta["gb"],
            "edad_horas": cargo_alerta["edad_horas"],
        })
    
    # 2. Proponer candidatos
    candidatos = R.proponer_candidatos(libre)
    filtrado = R.filtrar_por_urgencia(candidatos, libre)
    
    # 3. Construir el plan
    plan = {
        "timestamp": time.strftime("%Y-%m-%d %H:%M:%S"),
        "libre_gb_actual": libre,
        "candidatos": candidatos,
        "cargo_target_alerta": cargo_alerta,
        "urgente": filtrado["urgente"],
        "aviso": filtrado["aviso"],
        "normal": filtrado["normal"],
    }
    
    # 4. Acciones sugeridas según la política
    acciones = []
    
    if cargo_alerta:
        acciones.append({
            "tipo": "alarma",
            "accion": "avisar",
            "detalle": cargo_alerta["alerta"],
            "ruta": cargo_alerta["ruta"],
        })
    
    if libre is not None:
        if libre < GB_LIBRE_URGENTE:
            acciones.append({
                "tipo": "urgencia",
                "accion": "limpiar",
                "detalle": f"Espacio crítico ({libre:.1f} GB), borrar cachés regenerables inmediatamente",
            })
        elif libre < GB_LIBRE_AVISO:
            acciones.append({
                "tipo": "aviso",
                "accion": "limpiar",
                "detalle": f"Espacio bajo ({libre:.1f} GB), limpiar cachés regenerables",
            })
    
    # Copias de emergencia de Hermes para trasladar
    state_dbs = [c for c in candidatos if c.get("es_respaldo")]
    if state_dbs:
        acciones.append({
            "tipo": "trasladar",
            "accion": "maggabox",
            "detalle": f"{len(state_dbs)} copia(s) de emergencia para trasladar a Maggabox",
            "candidatos": [c["ruta"] for c in state_dbs],
        })
    
    plan["acciones_sugeridas"] = acciones
    
    return plan


def aplicar_acciones(plan: Dict[str, Any], avisar_fn=None) -> Dict[str, Any]:
    """Aplica las acciones del plan. Devuelve lo que se hizo."""
    hechos = []
    errores = []
    
    # Limpiar cachés regenerables
    for candidato in plan.get("urgente", []) + plan.get("aviso", []):
        if candidato.get("regenerable") and candidato.get("accion") == "borrar":
            ruta = candidato.get("ruta")
            if ruta and os.path.exists(ruta):
                try:
                    if os.path.isdir(ruta) and not os.path.islink(ruta):
                        shutil.rmtree(ruta)
                    else:
                        os.remove(ruta)
                    hechos.append(f"Borré {ruta} ({candidato.get('gb')} GB)")
                    anotar_historico({
                        "accion": "borrar",
                        "ruta": ruta,
                        "gb": candidato.get("gb"),
                        "porque": candidato.get("porque"),
                    })
                except Exception as e:
                    errores.append(f"Error borrando {ruta}: {e}")
    
    # Trasladar copias de emergencia
    for candidato in plan.get("candidatos", []):
        if candidato.get("accion") == "trasladar:maggabox":
            ruta = candidato.get("ruta")
            if not ruta:
                continue
            
            destino = os.path.join("/srv/starseed-almacen", os.path.basename(ruta))
            copia_resultado = R.copia_verificada(ruta, destino, os.path.getsize, R.hash_sha256, None)
            
            if copia_resultado:
                hechos.append(f"Trasladé {ruta} a {destino} (verificado)")
                anotar_historico({
                    "accion": "trasladar",
                    "ruta_origen": ruta,
                    "ruta_destino": destino,
                    "gb": candidato.get("gb"),
                    "verificado": True,
                })
            else:
                errores.append(f"No pude trasladar {ruta}: huella no verificada")
    
    if avisar_fn and (hechos or errores):
        texto = "Almacenamiento: " + "; ".join(hechos[:5])
        if errores:
            texto += " | Errores: " + "; ".join(errores[:3])
        avisar_fn(texto)
    
    return {
        "hechos": hechos,
        "errores": errores,
        "candidatos_tratados": len(hechos) + len(errores),
    }


def main(argv: Optional[List[str]] = None) -> int:
    """Punto de entrada principal."""
    import argparse
    
    parser = argparse.ArgumentParser(
        description="Revisor de almacenamiento integrado (DIR1201A)",
        formatter_class=argparse.RawDescriptionHelpFormatter
    )
    parser.add_argument("accion", choices=["plan", "revisar", "cargo"], nargs="?", default="revisar",
                        help="Acción a realizar")
    parser.add_argument("--json", action="store_true", help="Salida en JSON")
    parser.add_argument("--avisar", action="store_true", help="Publicar al Chat Director")
    
    args = parser.parse_args(argv)
    
    if args.accion == "cargo":
        alerta = R.detectar_cargo_target()
        if alerta:
            print(json.dumps(alerta, ensure_ascii=False, indent=2))
            return 1
        else:
            print("No se detectó cargo-target")
            return 0
    
    plan = revisar_estado()
    
    if args.accion == "plan":
        if args.json:
            print(json.dumps(plan, ensure_ascii=False, indent=2))
        else:
            print(R.imprimir_plan(plan))
    else:  # revisar
        resultado = aplicar_acciones(plan)
        plan["resultado"] = resultado
        
        if args.json:
            print(json.dumps(plan, ensure_ascii=False, indent=2))
        else:
            print(f"Revisor de almacenamiento: {len(resultado['hechos'])} acciones, {len(resultado['errores'])} errores")
            for h in resultado["hechos"][:10]:
                print(f"  ✓ {h}")
    
    return 0


if __name__ == "__main__":
    sys.exit(main())