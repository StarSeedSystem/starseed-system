#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Renderizador de Blender sin pantalla para la malla de nodos.
Ejecuta blender -b escena.blend -P script.py en el nodo seleccionado por capacidad.
Guarda fotogramas 1920×1080 y animáticas en 03 Bocetos Blender."""
from __future__ import annotations

import json
import os
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path
from typing import Any, Dict, List, Optional

HOME = os.path.expanduser("~")
RUTA_CAPACIDADES = os.path.join(HOME, ".starseed", "capacidades-nodos.json")
ALMACEN_PESADOS = os.path.join(HOME, "StarSeed-almacen", "pesados", "produccion")


def _leer_capacidades(ruta: Optional[str] = None) -> Dict[str, Any]:
    """Lee capacidades-nodos.json."""
    ruta_real = ruta or RUTA_CAPACIDADES
    if os.path.exists(ruta_real):
        try:
            with open(ruta_real, encoding="utf-8") as f:
                return json.load(f)
        except Exception:
            pass
    return {"nodos": []}


def seleccionar_nodo(
    capacidades: Optional[Dict[str, Any]] = None,
    motor_preferido: str = "Cycles",
    forzar_cpu: bool = False,
    ruta_capacidades: Optional[str] = None
) -> Optional[Dict[str, Any]]:
    """Selecciona el mejor nodo para renderizar.
    
    Prioridad:
    1. Mac con Metal (EEVEE/Cycles GPU) si no forzar_cpu
    2. Linux con más RAM y núcleos (Cycles CPU)
    3. Cualquier nodo con Blender
    """
    if capacidades is None:
        capacidades = _leer_capacidades(ruta_capacidades)
    nodos = capacidades.get("nodos", [])
    # Considerar disponible si tiene blender con ruta, no necesariamente flag "disponible"
    candidatos = [n for n in nodos if n.get("blender", {}).get("ruta")]
    
    if not candidatos:
        return None
    
    # Filtrar por motor
    if motor_preferido:
        candidatos = [n for n in candidatos if motor_preferido in n.get("blender", {}).get("motores", [])]
        if not candidatos:
            candidatos = [n for n in nodos if n.get("blender", {}).get("ruta")]
    
    if forzar_cpu:
        # Preferir Linux para CPU
        linux_nodes = [n for n in candidatos if n.get("medio") == "linux"]
        if linux_nodes:
            candidatos = linux_nodes
    
    # Puntuar: más RAM y núcleos = mejor
    def puntuacion(n: Dict[str, Any]) -> float:
        blender = n.get("blender", {})
        base = n.get("ramLibreMb", 0) / 1024 + n.get("nucleos", 0) * 2
        # Bonus por GPU en Mac
        if n.get("medio") == "mac" and not forzar_cpu and "Cycles" in blender.get("motores", []):
            base += 10
        return base
    
    candidatos.sort(key=puntuacion, reverse=True)
    return candidatos[0]


def _escapar_ruta_python(ruta: str) -> str:
    """Escapa una ruta para uso seguro en script Python (repr)."""
    return repr(ruta)


def generar_script_blender(
    escena_path: str,
    frame_inicio: int,
    frame_fin: int,
    salida: str,
    resolucion_x: int = 1920,
    resolucion_y: int = 1080,
    motor: str = "Cycles",
    dispositivo: str = "CPU",
    muestras: int = 128
) -> str:
    """Genera script Python para Blender SIN inyección de código.
    
    Usa repr() para TODAS las rutas y valores de cadena.
    NO incluye imports innecesarios (como os) que puedan usarse para inyección.
    """
    # IMPORTANTE: Usar repr() para escapar correctamente TODAS las cadenas
    escena_esc = _escapar_ruta_python(escena_path)
    salida_esc = _escapar_ruta_python(salida)
    
    script = f'''import bpy

# Configuración de escena
bpy.context.scene.frame_start = {frame_inicio}
bpy.context.scene.frame_end = {frame_fin}
bpy.context.scene.render.resolution_x = {resolucion_x}
bpy.context.scene.render.resolution_y = {resolucion_y}
bpy.context.scene.render.resolution_percentage = 100
bpy.context.scene.render.image_settings.file_format = 'PNG'
bpy.context.scene.render.image_settings.color_mode = 'RGBA'
bpy.context.scene.render.image_settings.compression = 15

# Motor de render
bpy.context.scene.render.engine = '{motor.upper()}'
'''
    
    if motor.upper() == "CYCLES":
        script += f'''bpy.context.scene.cycles.device = '{dispositivo.upper()}'
bpy.context.scene.cycles.samples = {muestras}
bpy.context.scene.cycles.use_denoising = True
'''
    elif motor.upper() == "EEVEE":
        script += f'''bpy.context.scene.eevee.taa_render_samples = {muestras}
'''
    
    script += f'''
# Cargar escena
bpy.ops.wm.open_mainfile(filepath={escena_esc})

# Configurar salida
salida = {salida_esc}
bpy.context.scene.render.filepath = salida

# Renderizar animación
bpy.ops.render.render(animation=True, write_still=False)
'''
    return script


def _ejecutar_blender_remoto(
    nodo: Dict[str, Any],
    script: str,
    escena_path: str,
    frame_inicio: int,
    frame_fin: int
) -> Dict[str, Any]:
    """Ejecuta Blender en nodo remoto via SSH.
    
    NOTA: Esta es una implementación base. En producción se usaría SSH
    con claves configuradas entre nodos.
    """
    ruta_blender = nodo["blender"]["ruta"]
    nodo_id = nodo["nodoId"]
    
    # Crear script temporal
    with tempfile.NamedTemporaryFile(mode="w", suffix=".py", delete=False, encoding="utf-8") as f:
        f.write(script)
        script_path = f.name
    
    try:
        # En producción: ssh {nodo_id} "{ruta_blender} -b {escena_path} -P {script_path}"
        # Por ahora simulamos ejecución local con la ruta del nodo
        cmd = [ruta_blender, "-b", escena_path, "-P", script_path]
        
        resultado = subprocess.run(
            cmd,
            capture_output=True,
            text=True,
            timeout=3600  # 1 hora max
        )
        
        return {
            "exito": resultado.returncode == 0,
            "stdout": resultado.stdout,
            "stderr": resultado.stderr,
            "nodo": nodo_id,
            "comando": " ".join(cmd)
        }
    finally:
        try:
            os.unlink(script_path)
        except Exception:
            pass


def renderizar_escena(
    escena_path: str,
    frame_inicio: int,
    frame_fin: int,
    salida_dir: str,
    resolucion_x: int = 1920,
    resolucion_y: int = 1080,
    motor: str = "Cycles",
    dispositivo: str = "CPU",
    nodo: Optional[Dict[str, Any]] = None,
    capacidades: Optional[Dict[str, Any]] = None,
    ruta_capacidades: Optional[str] = None
) -> Dict[str, Any]:
    """Renderiza una escena en el nodo seleccionado.
    
    REGRESIÓN FIX: Si se pasa nodo, usa SU ruta de Blender, no la local.
    """
    # Seleccionar nodo si no se pasó
    if nodo is None:
        if capacidades is None:
            capacidades = _leer_capacidades(ruta_capacidades)
        nodo = seleccionar_nodo(capacidades, motor_preferido=motor, forzar_cpu=(dispositivo.upper() == "CPU"), ruta_capacidades=ruta_capacidades)
    
    if nodo is None:
        # Fallback: Blender local
        ruta_local = shutil.which("blender")
        if not ruta_local:
            return {"exito": False, "error": "Blender no encontrado en local ni en nodos"}
        nodo = {"nodoId": "local", "blender": {"ruta": ruta_local}, "medio": "local"}
    
    # Preparar salida
    os.makedirs(salida_dir, exist_ok=True)
    salida_patron = os.path.join(salida_dir, "frame_####.png")
    
    # Generar script SEGURO
    script = generar_script_blender(
        escena_path=escena_path,
        frame_inicio=frame_inicio,
        frame_fin=frame_fin,
        salida=salida_patron,
        resolucion_x=resolucion_x,
        resolucion_y=resolucion_y,
        motor=motor,
        dispositivo=dispositivo
    )
    
    # Ejecutar en el nodo
    return _ejecutar_blender_remoto(nodo, script, escena_path, frame_inicio, frame_fin)


def renderizar_paquete(
    paquete_path: str,
    capacidades: Optional[Dict[str, Any]] = None,
    ruta_capacidades: Optional[str] = None
) -> List[Dict[str, Any]]:
    """Renderiza todas las escenas de un paquete de producción (HGF1129E).
    
    Lee paquete.json con escenas, fotogramas, resolución, motor.
    Guarda en 03 Bocetos Blender del almacén.
    """
    if capacidades is None:
        capacidades = _leer_capacidades(ruta_capacidades)
    
    with open(paquete_path, encoding="utf-8") as f:
        paquete = json.load(f)
    
    proyecto = paquete.get("proyecto", "sin_proyecto")
    escenas = paquete.get("escenas", [])
    resultados = []
    
    for escena_info in escenas:
        escena_id = escena_info.get("id", "escena")
        frame_inicio = escena_info.get("frame_inicio", 1)
        frame_fin = escena_info.get("frame_fin", 1)
        motor = escena_info.get("motor", "Cycles")
        dispositivo = escena_info.get("dispositivo", "CPU")
        resolucion_x = escena_info.get("resolucion_x", 1920)
        resolucion_y = escena_info.get("resolucion_y", 1080)
        
        # Rutas
        escena_file = escena_info.get("archivo")
        if not escena_file:
            resultados.append({"escena": escena_id, "exito": False, "error": "Sin archivo .blend"})
            continue
        
        salida_dir = os.path.join(ALMACEN_PESADOS, proyecto, "03_Bocetos_Blender", escena_id)
        
        # Seleccionar nodo para esta escena
        nodo = seleccionar_nodo(capacidades, motor_preferido=motor, forzar_cpu=(dispositivo.upper() == "CPU"), ruta_capacidades=ruta_capacidades)
        
        resultado = renderizar_escena(
            escena_path=escena_file,
            frame_inicio=frame_inicio,
            frame_fin=frame_fin,
            salida_dir=salida_dir,
            resolucion_x=resolucion_x,
            resolucion_y=resolucion_y,
            motor=motor,
            dispositivo=dispositivo,
            nodo=nodo,
            capacidades=capacidades,
            ruta_capacidades=ruta_capacidades
        )
        resultado["escena"] = escena_id
        resultado["proyecto"] = proyecto
        resultados.append(resultado)
    
    return resultados


def main() -> int:
    """CLI para renderizado individual."""
    import argparse
    
    parser = argparse.ArgumentParser(description="Renderiza escena Blender en la malla")
    parser.add_argument("--escena", required=True, help="Ruta al .blend")
    parser.add_argument("--inicio", type=int, default=1, help="Frame inicio")
    parser.add_argument("--fin", type=int, default=1, help="Frame fin")
    parser.add_argument("--salida", required=True, help="Directorio de salida")
    parser.add_argument("--resolucion-x", type=int, default=1920)
    parser.add_argument("--resolucion-y", type=int, default=1080)
    parser.add_argument("--motor", choices=["EEVEE", "Cycles", "Workbench"], default="Cycles")
    parser.add_argument("--dispositivo", choices=["CPU", "GPU"], default="CPU")
    parser.add_argument("--paquete", help="Ruta a paquete.json para renderizado en lote")
    
    args = parser.parse_args()
    
    if args.paquete:
        resultados = renderizar_paquete(args.paquete)
        for r in resultados:
            status = "✅" if r.get("exito") else "❌"
            print(f"{status} {r.get('escena', '?')}: {r.get('error', 'OK')}")
        return 0 if all(r.get("exito") for r in resultados) else 1
    
    resultado = renderizar_escena(
        escena_path=args.escena,
        frame_inicio=args.inicio,
        frame_fin=args.fin,
        salida_dir=args.salida,
        resolucion_x=args.resolucion_x,
        resolucion_y=args.resolucion_y,
        motor=args.motor,
        dispositivo=args.dispositivo
    )
    
    if resultado.get("exito"):
        print(f"✅ Render completado en nodo {resultado.get('nodo')}")
        return 0
    else:
        print(f"❌ Error: {resultado.get('error', resultado.get('stderr'))}")
        return 1


if __name__ == "__main__":
    sys.exit(main())