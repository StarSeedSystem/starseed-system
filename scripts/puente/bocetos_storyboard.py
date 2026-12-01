"""
Gestión de bocetos de storyboard para proyectos audiovisuales StarSeed (DAV1201C).
Genera 4-8 fotogramas de boceto por escena aprobada usando Blender sin pantalla 
o HyperFrames, según disponibilidad (Mac, A1 o Maggabox, con texturas y HDRI de Poly Haven).

Regla: #n sí (aprobación de Maggasukha) → generar bocetos en "04 Bocetos Blender" de Drive.
Nada de Higgsfield sin aprobación explícita.
"""

from typing import List, Dict, Any, Optional
import json
import os
import time

ESTADO_APROBADO = "aprobado"
ESTADO_PENDIENTE = "pendiente"
ESTADO_ERROR = "error"

class BocetoConfig:
    """
    Configuración para generación de bocetos por escena.
    """
    def __init__(self, proyecto_id: str, escena_id: str, num_fotogramas: int = 6, 
                 directorio_drive: str = "04 Bocetos Blender"):
        self.proyecto_id = proyecto_id
        self.escena_id = escena_id
        self.num_fotogramas = min(max(num_fotogramas, 4), 8)
        self.directorio_drive = directorio_drive

class EscenaStoryboard:
    """
    Representa una escena del storyboard aprobada.
    """
    def __init__(self, numero: int, dibujo: str, duracion: float, 
                 descripcion: str, prompt_boceto: str = ""):
        self.numero = numero
        self.dibujo = dibujo
        self.duracion = duracion
        self.descripcion = descripcion
        self.prompt_boceto = prompt_boceto or descripcion[:500]

class GeneradorBocetos:
    """
    Gestiona la generación de bocetos para escenas de storyboard aprobadas.
    Usa Blender sin pantalla (Mac, A1 o Maggabox) o HyperFrames.
    """

    def __init__(self, carpeta_proyecto: str = ""):
        self.carpeta_proyecto = carpeta_proyecto
        self.bocetos_generados: List[Dict[str, Any]] = []
        self.directorio_drive = "04 Bocetos Blender"

    def verificar_aprobacion(self, mensaje: str) -> bool:
        """
        Verifica si el storyboard ha sido aprobado por Maggasukha.
        Regla: '#n sí' (número de storyboard, sí).
        """
        if not mensaje:
            return False
        mensaje_lower = mensaje.lower()
        return "#" in mensaje_lower and "sí" in mensaje_lower

    def generar_bocetos_escena(self, config: BocetoConfig, escena: EscenaStoryboard) -> Dict[str, Any]:
        """
        Genera los fotogramas de boceto para una escena específica.
        """
        return {
            "estado": ESTADO_PENDIENTE,
            "proyecto": config.proyecto_id,
            "escena": config.escena_id,
            "numero_escena": escena.numero,
            "fotogramas": [],
            "metadatos": {
                "num_fotogramas": config.num_fotogramas,
                "directorio_drive": config.directorio_drive,
                "timestamp": time.strftime("%Y-%m-%dT%H:%M:%S")
            }
        }

    def generar_proyecto(self, config: BocetoConfig, escenas: List[EscenaStoryboard]) -> Dict[str, Any]:
        """
        Genera bocetos para todas las escenas de un proyecto aprobado.
        """
        resultados = []
        for escena in escenas:
            resultado = self.generar_bocetos_escena(config, escena)
            resultados.append(resultado)
        
        self.bocetos_generados = resultados
        return {
            "estado": ESTADO_APROBADO,
            "proyecto": config.proyecto_id,
            "total_escenas": len(escenas),
            "escenas": resultados
        }

    def a_leer_drive(self, storyboard_aprobado_json: Dict[str, Any], carpeta_origen: str = "") -> List[EscenaStoryboard]:
        """
        Simula la lectura de un storyboard aprobado desde Drive.
        En pruebas sin red ni Blender real, devuelve los datos disponibles.
        """
        if not storyboard_aprobado_json:
            return []
        
        escenas_json = storyboard_aprobado_json.get("escenas", [])
        escenas: List[EscenaStoryboard] = []
        for e in escenas_json:
            escena = EscenaStoryboard(
                numero=int(e.get("numero", 0)),
                dibujo=str(e.get("dibujo", "")),
                duracion=float(e.get("duracion", 0.0)),
                descripcion=str(e.get("descripcion", "")),
                prompt_boceto=str(e.get("prompt_boceto", ""))
            )
            escenas.append(escena)
        return escenas

    def preparar_para_drive(self, resultado: Dict[str, Any]) -> str:
        """
        Prepara la estructura de carpetas y archivos para Drive.
        """
        return json.dumps(resultado, ensure_ascii=False, indent=2)

# Funciones de conveniencia
def crear_generador(carpeta_proyecto: str = "") -> GeneradorBocetos:
    return GeneradorBocetos(carpeta_proyecto)

def verificar_aprobacion_mensaje(mensaje: str) -> bool:
    """Verifica si un mensaje contiene aprobación de Maggasukha."""
    gen = GeneradorBocetos()
    return gen.verificar_aprobacion(mensaje)

def generar_bocetos_desde_storyboard(storyboard_json: Dict[str, Any], 
                                     proyecto_id: str, 
                                     num_fotogramas: int = 6,
                                     carpeta_drive: str = "04 Bocetos Blender") -> Dict[str, Any]:
    """
    Función principal: genera bocetos a partir de un storyboard aprobado.
    """
    generador = GeneradorBocetos()
    config = BocetoConfig(proyecto_id, storyboard_json.get("id", "desconocido"), 
                          num_fotogramas, carpeta_drive)
    
    if not storyboard_json.get("aprobado"):
        return {"estado": ESTADO_PENDIENTE, "error": "Storyboard no aprobado"}
    
    escenas = generador.a_leer_drive(storyboard_json)
    return generador.generar_proyecto(config, escenas)
