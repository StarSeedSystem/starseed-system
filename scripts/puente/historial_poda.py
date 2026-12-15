import json
from pathlib import Path
from typing import Dict, List, Callable, Optional, Any

def plan_poda(
    indice: Dict[str, Any],
    ahora: float,
    dias_conservar: int = 180,
    minimo_partes: int = 12
) -> Dict[str, Any]:
    """Calcula un plan de poda basado en fecha y mínimo de partes."""
    # Ordenar partes por fecha (más recientes primero)
    # Suponiendo que indice["partes"] es una lista de dicts con "fecha" (float) y "id"
    partes = sorted(
        indice.get("partes", []),
        key=lambda x: x.get("fecha", 0),
        reverse=True
    )
    
    podar = []
    
    if not partes:
        return {"podar": [], "conservar": 0, "bytes_liberados": 0}

    # Conservar las N más recientes
    antiguas = partes[minimo_partes:]
    
    segundos_conservar = dias_conservar * 86400
    
    for p in antiguas:
        fecha = p.get("fecha")
        if fecha is None:
            continue
        # Corregir lógica de fecha: si la parte es MÁS VIEJA que ahora - segundos_conservar
        if (ahora - fecha) > segundos_conservar:
            podar.append({
                "id": p.get("id"),
                "ruta": p.get("ruta"),
                "bytes": p.get("bytes", 0),
                "motivo": "exceso de antigüedad y partes"
            })

    total_bytes = sum(item["bytes"] for item in podar)
    
    return {
        "podar": podar,
        "conservar": len(partes) - len(podar),
        "bytes_liberados": total_bytes
    }

def aplicar_poda(
    plan: Dict[str, Any],
    raiz: Path,
    aprobado_por_dueno: bool = False,
    borrar: Optional[Callable[[Path], None]] = None
) -> Dict[str, Any]:
    """Aplica la poda si está aprobada."""
    if not aprobado_por_dueno:
        return {"aplicado": False, "motivo": "falta la aprobación del dueño"}
    
    raiz_resuelta = raiz.resolve()
    
    if borrar is None:
        def borrar_default(ruta: Path) -> None:
            ruta_resuelta = ruta.resolve()
            if ruta_resuelta.is_relative_to(raiz_resuelta):
                ruta.unlink()
        borrar = borrar_default
    
    podadas = []
    bytes_liberados = 0
    
    for parte in plan.get("podar", []):
        ruta = Path(parte["ruta"])
        ruta_resuelta = ruta.resolve()
        if ruta_resuelta.is_relative_to(raiz_resuelta):
            try:
                borrar(ruta)
                podadas.append(parte["id"])
                bytes_liberados += parte["bytes"]
            except Exception:
                pass
    
    return {
        "aplicado": True,
        "podadas": len(podadas),
        "bytes_liberados": bytes_liberados
    }

