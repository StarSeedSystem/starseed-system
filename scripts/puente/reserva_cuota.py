"""Módulo puro para calcular disponibilidad con reserva flota del 20%.

Regla de la flota: el 20% de cada cuota es reserva y nunca se gasta.
Solo biblioteca estándar, sin red ni credenciales.
"""
from typing import Dict, List, Tuple


def disponible(limite: float, usado: float, reserva: float = 0.20) -> float:
    """Calcula espacio disponible respetando la reserva del 20%.

    Args:
        limite: Cuota total asignada.
        usado: Espacio ya utilizado.
        reserva: Fracción reservada (default 0.20 = 20%).

    Returns:
        Disponible sin bajar de 0.

    Raises:
        ValueError: Si algún valor es negativo.
    """
    if limite < 0 or usado < 0 or reserva < 0:
        raise ValueError("Valores negativos no permitidos")
    cuota_reserva = limite * reserva
    disponible = limite - usado - cuota_reserva
    return max(0.0, disponible)


def puede_lanzar(limite: float, usado: float, coste_estimado: float, reserva: float = 0.20) -> Tuple[bool, str]:
    """Verifica si se puede lanzar un gasto estimado.

    Args:
        limite: Cuota total asignada.
        usado: Espacio ya utilizado.
        coste_estimado: Coste propuesto.
        reserva: Fracción reservada (default 0.20).

    Returns:
        Tupla (bool, motivo) con el resultado y razón en español.

    Raises:
        ValueError: Si algún valor es negativo.
    """
    if limite < 0 or usado < 0 or coste_estimado < 0 or reserva < 0:
        raise ValueError("Valores negativos no permitidos")
    disp = disponible(limite, usado, reserva)
    if coste_estimado <= disp:
        return True, "Se puede lanzar"
    return False, f"Coste {coste_estimado} excede disponible {disp:.2f}"


def resumen(papeles: Dict[str, Tuple[float, float]]) -> List[Dict]:
    """Genera resumen de disponibilidad para varios papeles.

    Args:
        papeles: Dict con clave=papel, valor=(limite, usado).

    Returns:
        Lista de dicts con limite, usado, disponible, porcentaje_usado, y aviso 'bajo' si <10%.

    Raises:
        ValueError: Si algún valor es negativo.
    """
    resultado = []
    for papel, (limite, usado) in papeles.items():
        if limite < 0 or usado < 0:
            raise ValueError(f"Valores negativos en papel '{papel}'")
        disp = disponible(limite, usado)
        porcentaje = (usado / limite * 100) if limite > 0 else 0.0
        aviso = "bajo" if disp < limite * 0.10 else None
        resultado.append({
            "papel": papel,
            "limite": limite,
            "usado": usado,
            "disponible": disp,
            "porcentaje_usado": porcentaje,
            "aviso": aviso
        })
    return resultado