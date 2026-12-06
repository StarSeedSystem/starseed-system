"""Puertas de publicación: lógica de selección de medios y alcance de pruebas.

Módulo PURO (sin red, sin dependencias externas).
Contrato: SCRIPT_PUERTAS_PUBLACION.md

Reglas de selección:
- (a) Vale el primer veredicto claro (verde o rojo) de cualquier puerta.
- (b) Un medio que no contesta o se pasa de tiempo NO es rojo: se pasa al siguiente.
- (c) Sin ningún veredicto no se publica y se dice qué puertas se probaron y por qué no dieron.
- (d) Un rojo siempre frena, venga de donde venga.
- (e) Si el commit ya tiene un verde anterior de esas mismas pruebas para ese mismo sha, se reutiliza.
"""
from typing import List, Dict, Any, Optional, Tuple
import re


def estado_valido(medio: Dict[str, Any]) -> bool:
    """UN medio está disponible si su estado es 'listo' o 'usable'."""
    if not isinstance(medio, dict):
        return False
    estado = str(medio.get("estado") or "")
    return estado in ("listo", "usable")


def veredicto_claro(medio: Dict[str, Any]) -> Optional[str]:
    """Devuelve 'verde', 'rojo' o None según el veredicto del medio.

    Un medio con veredicto 'rojo' tiene status == 'rojo' o conclusion rojo.
    Un medio con veredicto 'verde' tiene status ok.
    Cualquier otro caso devuelve None.
    """
    if not isinstance(medio, dict):
        return None
    if medio.get("status") == "rojo" or medio.get("conclusion") == "failure":
        return "rojo"
    if medio.get("status") == "verde":
        return "verde"
    if medio.get("status") in ("ok", "success"):
        return "verde"
    return None


def orden_puertas(medios: Dict[str, Any], sha: str, veredictos_previos: Dict[str, Any]) -> List[Dict[str, Any]]:
    """Devuelve el orden de puertas a intentar.

    Cada puerta es un dict con:
    - tipo: 'mac', 'github', 'a1'
    - nombre: descripción legible
    - alcance: 'todo' o 'alcance' (pruebas por alcance)
    - motivo: por qué se intenta o no
    """
    orden = []

    # Reutilizar veredicto previo si existe para este sha
    previo = veredictos_previos.get(sha) or {}

    # Prioridad: GitHub (CI) > A1 > Mac
    # Cada medio se evalúa según su estado actual
    medio_github = medios.get("github")
    medio_a1 = medios.get("a1")
    medio_mac = medios.get("mac")

    # GitHub: CI de GitHub Actions
    if medio_github:
        veredicto = veredicto_claro(medio_github)
        if veredicto:
            return [{"tipo": "github", "nombre": "GitHub Actions CI", "alcance": "todo",
                     "veredicto": veredicto, "motivo": f"CI {'verde' if veredicto == 'verde' else 'rojo'}"}]
        if estado_valido(medio_github):
            alcance = "alcance" if medio_github.get("carga_alta") else "todo"
            orden.append({"tipo": "github", "nombre": "GitHub Actions CI", "alcance": alcance,
                            "veredicto": None, "motivo": "CI disponible"})

    # A1: Oracle/A1 remote
    if medio_a1:
        veredicto = veredicto_claro(medio_a1)
        if veredicto:
            return [{"tipo": "a1", "nombre": "A1 (Oracle Cloud)", "alcance": "todo",
                     "veredicto": veredicto, "motivo": f"A1 {'verde' if veredicto == 'verde' else 'rojo'}"}]
        if estado_valido(medio_a1):
            alcance = "alcance" if medio_a1.get("carga_alta") else "todo"
            orden.append({"tipo": "a1", "nombre": "A1 (Oracle Cloud)", "alcance": alcance,
                            "veredicto": None, "motivo": "A1 disponible"})

    # Mac: esta máquina
    if medio_mac:
        veredicto = veredicto_claro(medio_mac)
        if veredicto:
            return [{"tipo": "mac", "nombre": "Esta Mac", "alcance": "todo",
                     "veredicto": veredicto, "motivo": f"Mac {'verde' if veredicto == 'verde' else 'rojo'}"}]
        if estado_valido(medio_mac):
            # La Mac cargada solo recibe pruebas por alcance
            alcance = "alcance" if medio_mac.get("carga_alta") or not medio_mac.get("memoria_libre", 0) > 2000 else "todo"
            orden.append({"tipo": "mac", "nombre": "Esta Mac", "alcance": alcance,
                            "veredicto": None, "motivo": "Mac disponible"})

    return orden


def pruebas_para(medio: str, alcance: str, cambios: List[str]) -> Dict[str, Any]:
    """Devuelve las pruebas a correr para un medio según el alcance.

    Returns:
        Dict con:
        - tipo: 'typescript', 'python', 'todo'
        - comandos: lista de comandos a ejecutar
        - alcance: 'aproximado' o 'completo' (para Mac cargada)
    """
    if medio == "mac" and alcance == "alcance":
        # Mac cargada: solo pruebas por alcance (usa alcance_pruebas.py)
        return {"tipo": "alcance", "comandos": ["npx tsc --noEmit", "tsc", "pytest"],
                "salvo_python": True, "salvo_vitest": True}

    # Otros medios: correr todo
    return {"tipo": "todo", "comandos": ["npx tsc --noEmit", "npx vitest run", "pytest scripts/puente scripts/enjambre"]}


def primer_veredicto(puertas: List[Dict[str, Any]]) -> Optional[Tuple[str, str]]:
    """Devuelve el primer veredicto claro (verde o rojo) si existe.

    Returns: (tipo_puerta, veredicto) o None si no hay veredicto claro.
    """
    for puerta in puertas:
        if puerta.get("veredicto") in ("verde", "rojo"):
            return (puerta["tipo"], puerta["veredicto"])
    return None


def frena_publicacion(veredicto_rojo: bool) -> bool:
    """Dice si la publicación debe frenarse por un veredicto rojo."""
    return bool(veredicto_rojo)


def sin_veredicto_claro(puertas: List[Dict[str, Any]]) -> str:
    """Genera el mensaje cuando no hay veredicto claro de ninguna puerta."""
    si_hubo = [p["nombre"] for p in puertas if p.get("veredicto") is not None]
    no_contesta = [p["nombre"] for p in puertas if p.get("veredicto") is None]

    partes = []
    if si_hubo:
        partes.append("se probaron: " + ", ".join(si_hubo))
    if no_contesta:
        partes.append("no contestaron: " + ", ".join(no_contesta))

    if partes:
        return "Sin veredicto claro (" + " | ".join(partes) + "): no se publica."
    return "Sin puertas disponibles: no se publica."