import time
from typing import Dict, Any

# Mock de fuentes de estado vivo
def get_nodos_estado() -> Dict[str, Any]:
    return {"nodos": [{"id": "nodo-1", "estado": "online", "version": "1.0.0"}]}

def get_canales_estado() -> Dict[str, Any]:
    return {"canales": [{"id": "CAN1201M", "estado": "activo"}]}

def get_proyectos_estado() -> Dict[str, Any]:
    return {"proyectos": [{"id": "RES1201C", "estado": "sincronizado"}]}

def get_versiones_estado() -> Dict[str, Any]:
    return {"versiones": [{"id": "v1", "estado": "producción", "lecciones": "evitar fallos"}]}

def get_permisos_estado() -> Dict[str, Any]:
    return {"permisos": {"nodo-1": ["lectura", "escritura"]}}

def generar_estado_vivo() -> Dict[str, Any]:
    return {
        "timestamp": time.time(),
        "nodos": get_nodos_estado(),
        "canales": get_canales_estado(),
        "proyectos": get_proyectos_estado(),
        "versiones": get_versiones_estado(),
        "permisos": get_permisos_estado()
    }
