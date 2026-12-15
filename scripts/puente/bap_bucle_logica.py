"""Máquina de estados pura del bucle BAP (BAP1127S · §7). Sin disco, sin red, sin reloj propio.

ESTADOS: tupla con los 10 estados del bucle.
siguiente_paso(estado, entorno) -> dict: transición pura, sin mutar la entrada.
"""

from __future__ import annotations

from typing import Any


ESTADOS = (
    "espera-candidata",
    "promoviendo",
    "actualizando",
    "precondiciones",
    "probando",
    "evaluando",
    "verde",
    "analizando",
    "esperando-integracion",
    "parado",
)


def siguiente_paso(estado: dict[str, Any], entorno: dict[str, Any]) -> dict[str, Any]:
    """Calcula el siguiente paso del bucle BAP.

    Args:
        estado: {"fase", "iteracion", "huellas": [str], "candidata": str|None, "veredicto": "verde"|"rojo"|None}
        entorno: {"precondiciones_ok": bool, "aparato_actualizado": bool, "hay_candidata": bool,
                  "integrada": bool, "parar": bool, "huella_fallo": str|None}

    Returns:
        {"fase": nueva, "accion": str, "motivo": str, "iteracion": n, "huellas": [...]}
    """
    fase = estado.get("fase", "")
    iteracion = int(estado.get("iteracion", 0))
    huellas = list(estado.get("huellas", []))
    veredicto = estado.get("veredicto")

    # Parada por el dueño tiene prioridad absoluta
    if entorno.get("parar"):
        return {
            "fase": "parado",
            "accion": "parar",
            "motivo": "Detenido por el dueño.",
            "iteracion": iteracion,
            "huellas": huellas,
        }

    # Fase desconocida
    if fase not in ESTADOS:
        return {
            "fase": "parado",
            "accion": "parar",
            "motivo": "Estado no reconocido.",
            "iteracion": iteracion,
            "huellas": huellas,
        }

    # Transiciones
    if fase == "espera-candidata":
        if entorno.get("hay_candidata"):
            return {
                "fase": "promoviendo",
                "accion": "promover",
                "motivo": "Hay candidata nueva para promover.",
                "iteracion": iteracion,
                "huellas": huellas,
            }
        return {
            "fase": "espera-candidata",
            "accion": "esperar",
            "motivo": "Sin candidata nueva.",
            "iteracion": iteracion,
            "huellas": huellas,
        }

    if fase == "promoviendo":
        return {
            "fase": "actualizando",
            "accion": "actualizar",
            "motivo": "Promoción completada, actualizando aparatos.",
            "iteracion": iteracion,
            "huellas": huellas,
        }

    if fase == "actualizando":
        if entorno.get("aparato_actualizado"):
            return {
                "fase": "precondiciones",
                "accion": "verificar_precondiciones",
                "motivo": "Aparatos actualizados, verificando precondiciones.",
                "iteracion": iteracion,
                "huellas": huellas,
            }
        return {
            "fase": "actualizando",
            "accion": "esperar_actualizacion",
            "motivo": "Esperando que los aparatos se actualicen.",
            "iteracion": iteracion,
            "huellas": huellas,
        }

    if fase == "precondiciones":
        if entorno.get("precondiciones_ok"):
            return {
                "fase": "probando",
                "accion": "lanzar_pruebas",
                "motivo": "Precondiciones cumplidas, lanzando ronda de pruebas.",
                "iteracion": iteracion,
                "huellas": huellas,
            }
        return {
            "fase": "precondiciones",
            "accion": "esperar_precondiciones",
            "motivo": "Precondiciones no cumplidas.",
            "iteracion": iteracion,
            "huellas": huellas,
        }

    if fase == "probando":
        return {
            "fase": "evaluando",
            "accion": "evaluar",
            "motivo": "Pruebas lanzadas, evaluando resultados.",
            "iteracion": iteracion,
            "huellas": huellas,
        }

    if fase == "evaluando":
        if veredicto == "verde":
            return {
                "fase": "verde",
                "accion": "verde",
                "motivo": "Todas las pruebas en verde.",
                "iteracion": iteracion,
                "huellas": huellas,
            }
        # veredicto rojo o None -> analizando
        return {
            "fase": "analizando",
            "accion": "analizar",
            "motivo": "Hay fallos o regresiones, analizando.",
            "iteracion": iteracion,
            "huellas": huellas,
        }

    if fase == "verde":
        # NUNCA aprueba: la aprobación es solo de Maggasukha
        return {
            "fase": "esperando-integracion",
            "accion": "esperar_integracion",
            "motivo": "Versión candidata verde, esperando integración manual.",
            "iteracion": iteracion,
            "huellas": huellas,
        }

    if fase == "analizando":
        # Tope de 8 iteraciones
        if iteracion >= 8:
            return {
                "fase": "parado",
                "accion": "parar",
                "motivo": "Se llegó al tope de 8 intentos.",
                "iteracion": iteracion,
                "huellas": huellas,
            }
        # Huella repetida 3 veces
        if len(huellas) >= 3 and huellas[-1] == huellas[-2] == huellas[-3]:
            return {
                "fase": "parado",
                "accion": "parar",
                "motivo": "El mismo fallo se repitió 3 veces.",
                "iteracion": iteracion,
                "huellas": huellas,
            }
        # Registrar huella de fallo y volver a actualizando con iteración + 1
        huella_fallo = entorno.get("huella_fallo")
        nuevas_huellas = huellas + ([huella_fallo] if huella_fallo else [])
        return {
            "fase": "actualizando",
            "accion": "reintentar",
            "motivo": "Fallo analizado, reintentando con iteración incrementada.",
            "iteracion": iteracion + 1,
            "huellas": nuevas_huellas,
        }

    if fase == "esperando-integracion":
        if entorno.get("integrada"):
            return {
                "fase": "espera-candidata",
                "accion": "reiniciar",
                "motivo": "Integración completada, volviendo a esperar candidata.",
                "iteracion": 0,
                "huellas": [],
            }
        return {
            "fase": "esperando-integracion",
            "accion": "esperar_integracion",
            "motivo": "Esperando que se integre la versión candidata.",
            "iteracion": iteracion,
            "huellas": huellas,
        }

    if fase == "parado":
        return {
            "fase": "parado",
            "accion": "parado",
            "motivo": "Bucle detenido.",
            "iteracion": iteracion,
            "huellas": huellas,
        }

    # Fallback (no debería llegar aquí por la comprobación inicial)
    return {
        "fase": "parado",
        "accion": "parar",
        "motivo": "Estado no reconocido.",
        "iteracion": iteracion,
        "huellas": huellas,
    }
