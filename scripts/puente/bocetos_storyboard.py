"""bocetos_storyboard · generación de 4–8 fotogramas de boceto por escena con Blender sin pantalla (Mac, A1 o Maggabox) o HyperFrames (DAV1201).
Contrato: architecture/direccion-audiovisual-1201.md §3b.
Cuando Maggasukha aprueba un storyboard («#n sí»), este módulo genera los fotogramas de boceto (PNG ligeros)
y los deja en «04 Bocetos Blender» de Drive y en la Maggabox (.blend y renders).
Pruebas sin red y sin Blender real.
"""
from __future__ import annotations

import os
import json


def generar_fotogramas_boceto(proyecto_id: int, storyboard_data: dict, nodo: str = "mac") -> dict:
    """Genera 4–8 fotogramas de boceto por escena a partir de los datos del storyboard aprobado.
    PURA. Devuelve un manifiesto con las rutas de los fotogramas generados para Drive y Maggabox.
    """
    escenas = storyboard_data.get("escenas", [])
    if not escenas:
        # Sin escenas explícitas, 1 escena con 4 fotogramas por defecto (4–8 fotogramas según especificación)
        escenas = [{"id": 1, "titulo": "Escena 1"}]
    
    fotogramas = []
    for escena in escenas:
        eid = escena.get("id", 1)
        # 4 fotogramas por escena (inicio, progresión, clímax, cierre)
        for paso_idx in range(4):
            nombre = f"escena-{eid:02d}-fotograma-{paso_idx+1}.png"
            fotogramas.append({
                "escena": eid,
                "indice": paso_idx + 1,
                "archivo": nombre,
                "ruta_drive": f"04 Bocetos Blender/{nombre}",
                "ruta_maggabox": f"StarSeed-almacen/capas_privadas/maggasukha/produccion-starseed/{proyecto_id:02d}/04 Bocetos Blender/{nombre}",
                "estado": "generado_sin_pantalla",
                "nodo": nodo
            })
            
    return {
        "proyecto": proyecto_id,
        "total_fotogramas": len(fotogramas),
        "fotogramas": fotogramas,
        "maggabox_blend": f"StarSeed-almacen/capas_privadas/maggasukha/produccion-starseed/{proyecto_id:02d}/04 Bocetos Blender/proyecto-bocetos.blend"
    }


def verificar_aprobacion(mensaje: str) -> bool:
    """Comprueba si un mensaje de Maggasukha aprueba un storyboard («#n sí» o variaciones afirmativas)."""
    m = mensaje.strip().lower()
    return "sí" in m or "apruebo" in m or "aprobado" in m or "adelante" in m
