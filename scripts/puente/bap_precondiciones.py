#!/usr/bin/env python3
"""Módulo para evaluar las precondiciones antes de una ronda de pruebas."""


def evaluar_precondiciones(datos: dict, ahora: float) -> dict:
    """Evalúa las precondiciones de la malla antes de lanzar una ronda."""
    faltas = []
    
    # 1. Disco libre (≥ 10 GB)
    disco = datos.get("disco_libre_bytes")
    if disco is None or disco < 10 * 1024**3:
        faltas.append({
            "codigo": "disco",
            "texto": "Hace falta al menos 10 GB libres."
        })
    
    # 2. Ronda en curso
    if datos.get("ronda_en_curso"):
        faltas.append({
            "codigo": "ronda",
            "texto": "Ya hay otra ronda en marcha."
        })
    
    # 3. Dispositivos listos
    dispositivos_listos = []
    plataformas_listas = set()
    
    for dev in datos.get("dispositivos", []):
        censo_t = dev.get("censo_t")
        diagnostico = dev.get("diagnostico")
        capa = dev.get("capa")
        build = dev.get("build")
        
        # Un dispositivo está listo si censo < 120s, diagnóstico True, y capa == build (no nulos)
        if (censo_t is not None and (ahora - censo_t) < 120 and
            diagnostico is True and
            capa is not None and build is not None and capa == build):
            
            dispositivos_listos.append(dev["id"])
            plataformas_listas.add(dev["plataforma"])
            
    # 4. Plataformas mínimas
    faltas_plataforma = []
    for plat in datos.get("plataformas_minimas", []):
        if plat not in plataformas_listas:
            faltas_plataforma.append(plat)
    
    if faltas_plataforma:
        faltas.append({
            "codigo": "plataforma",
            "texto": f"Falta un dispositivo listo de {', '.join(faltas_plataforma)}."
        })

            
    return {
        "ok": len(faltas) == 0,
        "faltas": faltas,
        "dispositivos_listos": dispositivos_listos
    }
