#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Diagnóstico del reactivador: por qué no ha vuelto a correr desde las 11:08 (30-11).

Este script analiza las condiciones que desencadenan el reactivador y por qué
dejaron de cumplirse. Se ejecuta sin tocar el sistema (modo seco).
"""
from __future__ import annotations

import json
import os
import sys
import time

DIRECTORIO = os.path.dirname(os.path.abspath(__file__))
if DIRECTORIO not in sys.path:
    sys.path.insert(0, DIRECTORIO)

RAIZ = os.environ.get("STARSEED_ROOT") or os.path.dirname(os.path.dirname(DIRECTORIO))
INFORME = os.path.expanduser("~/.starseed/reactivador-ultimo.json")


def leer_ultimo_informe() -> dict:
    """Lee el último informe del reactivador."""
    try:
        with open(INFORME, "r", encoding="utf-8") as f:
            return json.load(f)
    except (OSError, ValueError):
        return {}


def diagnosticar_condiciones() -> dict:
    """Analiza las condiciones actuales que afectan el reactivador."""
    ahora = time.time()
    informe = leer_ultimo_informe()
    
    resultado = {
        "ahora": time.strftime("%Y-%m-%d %H:%M:%S", time.localtime(ahora)),
        "ultimo_informe": informe,
        "analisis": [],
    }
    
    # 1. Analizar el último informe
    if not informe:
        resultado["analisis"].append("⚠️ No se encontró informe anterior del reactivador")
        return resultado
    
    pasos = informe.get("pasos", [])
    origen = informe.get("origen", "desconocido")
    resumen = informe.get("resumen", "sin resumen")
    en_marcha = informe.get("enMarcha", False)
    segundos = informe.get("segundos", 0)
    
    resultado["analisis"].append({
        "campo": "Último informe",
        "valor": f"Origen: {origen}",
        "observacion": "El reactivador ya no se ha disparado automáticamente desde este parte."
    })
    
    # 2. Analizar cada paso
    for paso in pasos:
        estado = paso.get("estado", "desconocido")
        detalle = paso.get("detalle", "")
        resultado["analisis"].append({
            "campo": f"Paso: {paso.get('paso', 'desconocido')}",
            "estado": estado,
            "detalle": detalle[:100] if detalle else ""
        })
    
    # 3. Verificar disparadores del gobernador
    try:
        import agenda_directores as AD
        sched = AD.DirectorSchedule()
        resultado["disparadores_config"] = {}
        
        for tipo, cfg in AD.TIPOS_DIRECTOR.items():
            ritmo_s = cfg.get("ritmo_s", 0)
            disparadores = cfg.get("disparadores", [])
            resultado["disparadores_config"][tipo] = {
                "ritmo_s": ritmo_s,
                "ritmo_legible": AD._segundos_a_legible(ritmo_s),
                "disparadores": disparadores[:3],
            }
    except Exception as e:
        resultado["analisis"].append({
            "campo": "Carga agenda_directores",
            "error": str(e)
        })
    
    # 4. Analizar el archivo de agenda.json si existe
    agenda_path = os.path.expanduser("~/.starseed/agenda_directores.json")
    if os.path.exists(agenda_path):
        try:
            with open(agenda_path, "r", encoding="utf-8") as f:
                agenda = json.load(f)
            resultado["agenda_json"] = {
                "generado": agenda.get("generado"),
                "directores": list(agenda.get("directores", {}).keys()),
            }
        except Exception as e:
            resultado["analisis"].append({"campo": "Lectura agenda.json", "error": str(e)})
    else:
        resultado["agenda_json"] = {"existe": False, "mensaje": "No existe, usar valores por defecto"}
    
    # 5. Verificar estado de colas
    try:
        import asignar_huecos
        colas_estado = asignar_huecos.reunir() or {}
        listas = colas_estado.get("listas", [])
        pendientes = sum(1 for l in listas if l.get("estado") == "pendiente")
        en_curso = sum(1 for l in listas if l.get("estado") == "en_curso")
        resultado["colas"] = {
            "pendientes": pendientes,
            "en_curso": en_curso,
            "bloqueadas": pendientes if en_curso > 0 and pendientes > 0 else 0,
        }
    except Exception as e:
        resultado["colas"] = {"error": str(e)}
    
    return resultado


def diagnosticar_ritmos() -> dict:
    """Analiza los ritmos configurados y su parseo."""
    import agenda_directores as AD
    
    ritmos = {}
    for tipo, cfg in AD.TIPOS_DIRECTOR.items():
        try:
            ritmo_legible = cfg.get("ritmo_s")
            if isinstance(ritmo_legible, str):
                ritmo_s = AD.parsear_ritmo(ritmo_legible)
            else:
                ritmo_s = ritmo_legible
            if ritmo_s is not None:
                ritmos[tipo] = {
                    "original": ritmo_legible,
                    "parseado_s": ritmo_s,
                    "parseado_min": max(ritmo_s // 60, 0),
                    "parseado_h": max(ritmo_s // 3600, 0),
                    "ok": True
                }
            else:
                ritmos[tipo] = {
                    "original": ritmo_legible,
                    "error": "ritmo None",
                    "ok": False
                }
        except Exception as e:
            ritmos[tipo] = {
                "original": cfg.get("ritmo_s"),
                "error": str(e),
                "ok": False
            }
    
    return ritmos


def main(argv=None):
    """Ejecuta todos los diagnósticos."""
    print("=" * 60)
    print("DIAGNÓSTICO DEL REACTIVADOR DE DIRECTORES")
    print("=" * 60)
    
    # 1. Diagnóstico general
    diag = diagnosticar_condiciones()
    print(f"\nTimestamp: {diag['ahora']}")
    print(f"Último informe: {json.dumps(diag['ultimo_informe'], ensure_ascii=False, indent=2)[:500]}")
    
    print("\n--- ANÁLISIS ---")
    for a in diag.get("analisis", []):
        if "campo" in a:
            print(f"\n{a['campo']}:")
            print(f"  Estado: {a.get('estado', 'N/A')}")
            if a.get("detalle"):
                print(f"  Detalle: {a['detalle']}")
        else:
            print(f"  {a}")
    
    # 2. Ritmos
    print("\n--- RITMOS CONFIGURADOS ---")
    ritmos = diagnosticar_ritmos()
    for tipo, r in ritmos.items():
        if r.get("ok"):
            print(f"  {tipo}: {r['parseado_min']} min ({r['parseado_s']}s)")
        else:
            print(f"  {tipo}: ERROR - {r.get('error')}")
    
    # 3. Colas
    print("\n--- COLAS ---")
    colas = diag.get("colas", {})
    if "pendientes" in colas:
        print(f"  Pendientes: {colas['pendientes']}")
        print(f"  En curso: {colas['en_curso']}")
    else:
        print(f"  Error: {colas.get('error', 'desconocido')}")
    
    # 4. Agenda JSON
    print("\n--- ARCHIVO DE AGENDA ---")
    agenda = diag.get("agenda_json", {})
    if agenda.get("existe"):
        print(f"  Generado: {agenda.get('generado')}")
        print(f"  Tipos: {list(agenda.get('directores', {}).keys())}")
    else:
        print(f"  {agenda.get('mensaje', 'No existe')}")
    
    print("\n" + "=" * 60)
    print("DIAGNÓSTICO COMPLETO")
    print("=" * 60)
    
    # Guardar diagnóstico completo
    complete_path = os.path.expanduser("~/.starseed/diagnostico_reactivador.json")
    with open(complete_path, "w", encoding="utf-8") as f:
        json.dump(diag, f, ensure_ascii=False, indent=2)
    print(f"\nDiagnóstico guardado en: {complete_path}")
    
    return 0


if __name__ == "__main__":
    sys.exit(main())